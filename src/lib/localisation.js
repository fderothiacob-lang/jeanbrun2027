'use strict';
/*
 * Commune des programmes dont la page ne donne ni code postal ni ville lisible (1 973 logements sans ville au
 * 1er janvier 2027 : Sogeprom, Sedelka, Créer Promotion, Polimmo…). Passe faite après la collecte, sur la base :
 *  1. coordonnées publiées par la page : commune qui contient le point (geo.api.gouv.fr, réponse gardée en base) ;
 *  2. sinon, nom de commune écrit dans l'adresse de la page (« /calvados/mondeville-2/ », « /programme-immobilier/toulouse/ »)
 *     ou dans le nom du programme (« Le Samara à Maubeuge », « PRALOGNAN LA VANOISE »).
 *
 * Lecture prudente, une commune fausse valant moins qu'une commune absente :
 *  - un dossier de l'adresse qui porte exactement le nom d'une commune, un nom précédé de « à » ou un nom d'au moins deux
 *    mots pleins (« Saint-Maur-des-Fossés ») sont des indices sûrs ;
 *  - un mot seul pris dans le nom du programme ou dans le dernier dossier de l'adresse (« L'escale », « Villa des Landes »)
 *    n'est retenu que si le département concorde : département écrit dans l'adresse (« val-de-marne-94 », « /78/ »,
 *    « /calvados/ », « 34-beziers »), coordonnées proches, ou département d'un autre programme du promoteur ;
 *  - un nom porté par plusieurs communes est départagé de la même façon, sinon il n'est pas retenu.
 */
const { ouvrir, maintenant } = require('../db');
const { normaliser, communeParCode, haversineKm } = require('./geo');
const DEPARTEMENTS = require('./departements');

const compact = s => normaliser(s).replace(/ /g, '');
const DEP_PAR_NOM = new Map(Object.entries(DEPARTEMENTS).map(([c, n]) => [compact(n), c]));
const CODE_DEP = /^(?:\d{2}|2a|2b|97\d)$/i;
const MOTS_VIDES = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'en', 'sur', 'sous', 'et', 'au', 'aux', 'a', 'lez', 'les']);
// noms de communes trop courants dans les noms de programmes pour être retenus seuls, même avec un département concordant
const MOTS_COURANTS = new Set(['bois', 'mont', 'port', 'cours', 'landes', 'jardin', 'escales', 'marches', 'mer', 'vue', 'lac', 'parc',
  'orange', 'belvedere', 'bellevue', 'villes', 'village', 'centre', 'fontaine', 'source', 'rivage', 'castel', 'bastide', 'clos', 'val']);

function communesParNom() {
  const index = new Map();
  for (const c of ouvrir().prepare('SELECT * FROM communes').all()) {
    const k = compact(c.nom); const l = index.get(k); l ? l.push(c) : index.set(k, [c]);
  }
  return index;
}

function chemin(url) { try { return decodeURIComponent(new URL(url).pathname); } catch { return ''; } }

/* Départements écrits dans l'adresse de la page ou entre parenthèses dans le nom */
function departementsIndiques(url, nom) {
  const deps = new Set();
  for (const brut of chemin(url).toLowerCase().split('/').filter(Boolean)) {
    const s = brut.replace(/\.html?$/, '');
    if (CODE_DEP.test(s)) deps.add(s.toUpperCase());
    const suffixe = s.match(/^(.+)-(\d{2}|2a|2b|97\d)$/);                 // « val-de-marne-94 », « isere-38 »
    if (suffixe && DEP_PAR_NOM.get(compact(suffixe[1])) === suffixe[2].toUpperCase().padStart(2, '0')) deps.add(suffixe[2].toUpperCase());
    const prefixe = s.match(/^(\d{2}|2a|2b)-[a-z]/);                        // « 34-beziers-… »
    if (prefixe) deps.add(prefixe[1].toUpperCase());
    const d = DEP_PAR_NOM.get(compact(s)); if (d) deps.add(d);             // « /calvados/ »
  }
  for (const m of String(nom || '').matchAll(/\((\d{2}|2A|2B|97\d)\)/g)) deps.add(m[1]);
  return deps;
}

/* Noms de communes possibles, du plus sûr au moins sûr */
function candidats(url, nom) {
  const c = [];
  const dossiers = chemin(url).split('/').filter(Boolean).map(s => s.replace(/\.html?$/i, '').replace(/(?:-\d+)+$/, '').replace(/^(?:\d{2}|2a|2b)-(?=[a-z])/i, ''));
  // dossiers de l'adresse, sauf le dernier (le programme lui-même) : nom entier
  dossiers.slice(0, -1).forEach(s => { if (s) c.push({ cle: compact(s), sur: true, long: s.length, origine: 'adresse' }); });
  // dernier dossier et nom du programme : suites de 1 à 6 mots
  const textes = [[dossiers[dossiers.length - 1] || '', 'programme'], [String(nom || ''), 'nom']];
  for (const [texte, origine] of textes) {
    const mots = normaliser(texte).split(' ').filter(Boolean);
    for (let i = 0; i < mots.length; i++) for (let n = Math.min(6, mots.length - i); n >= 1; n--) {
      const g = mots.slice(i, i + n), pleins = g.filter(m => !MOTS_VIDES.has(m)).length;
      const apresA = i > 0 && mots[i - 1] === 'a';
      c.push({ cle: g.join(''), sur: apresA || pleins >= 2, long: g.join(' ').length, origine, mot: pleins <= 1 ? g.find(m => !MOTS_VIDES.has(m)) || g[0] : null });
    }
  }
  return c.sort((a, b) => (b.sur - a.sur) || (b.long - a.long) || ((a.origine === 'adresse') - (b.origine === 'adresse')) * -1);
}

/* Commune désignée par le texte de la page, ou null */
function communeDepuisTexte({ url, nom, lat, lng }, { index, depsPromoteur = new Set() }) {
  const indices = departementsIndiques(url, nom);
  const proche = c => lat && lng && c.lat && c.lng ? haversineKm({ lat, lng }, { lat: c.lat, lng: c.lng }) : null;
  for (const k of candidats(url, nom)) {
    let liste = index.get(k.cle);
    if (!liste || !liste.length) continue;
    if (!k.sur && (k.mot && (k.mot.length < 4 || MOTS_COURANTS.has(k.mot)))) continue;
    if (indices.size) { liste = liste.filter(c => indices.has(c.departement)); if (!liste.length) continue; }
    const preuve = c => indices.has(c.departement) || (proche(c) != null && proche(c) < 30) || depsPromoteur.has(c.departement);
    if (!k.sur) { liste = liste.filter(preuve); if (!liste.length) continue; }
    if (liste.length > 1) {
      const d = liste.map(c => [c, proche(c)]).filter(([, km]) => km != null && km < 50).sort((a, b) => a[1] - b[1]);
      if (d.length) liste = [d[0][0]];
      else { const p = liste.filter(c => depsPromoteur.has(c.departement)); if (p.length === 1) liste = p; }
    }
    if (liste.length === 1) return liste[0];
  }
  return null;
}

/* Commune qui contient le point (geo.api.gouv.fr), gardée en base ; null si le point n'est dans aucune commune */
async function communeAuPoint(lat, lng, chercher) {
  if (!(Math.abs(lat) > 0.01 && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  const d = ouvrir(), cle = `${(+lat).toFixed(4)},${(+lng).toFixed(4)}`;
  const deja = d.prepare('SELECT code_insee FROM communes_points WHERE cle = ?').get(cle);
  if (deja) return deja.code_insee ? communeParCode(deja.code_insee) : null;
  const r = await chercher(`https://geo.api.gouv.fr/communes?lat=${(+lat).toFixed(6)}&lon=${(+lng).toFixed(6)}&fields=code&format=json`, { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`geo.api.gouv.fr : statut ${r.status}`);
  const l = await r.json();
  const code = Array.isArray(l) && l[0] && l[0].code ? String(l[0].code) : null;
  d.prepare('INSERT OR REPLACE INTO communes_points (cle, code_insee, quand) VALUES (?, ?, ?)').run(cle, code, maintenant());
  return code ? communeParCode(code) : null;
}

function enregistrer(d, p, c) {
  const cps = String(c.codes_postaux || '').split(',').filter(Boolean);
  d.prepare(`UPDATE programmes SET ville = ?, code_insee = ?, departement = ?, zone = ?, code_postal = COALESCE(code_postal, ?),
    lat = COALESCE(lat, ?), lng = COALESCE(lng, ?) WHERE id = ?`)
    .run(c.nom, c.code_insee, c.departement, c.zone ?? null, cps.length === 1 ? cps[0] : null, c.lat ?? null, c.lng ?? null, p.id);
}

/* Passe sur les programmes actifs sans commune (des promoteurs `ids`, ou de tous) */
async function completerCommunes({ ids = null, journal = console, chercher = globalThis.fetch } = {}) {
  const d = ouvrir();
  const filtre = ids && ids.length ? ` AND promoteur_id IN (${ids.map(() => '?').join(',')})` : '';
  const progs = d.prepare(`SELECT id, promoteur_id, nom, url, lat, lng FROM programmes WHERE actif = 1 AND code_insee IS NULL${filtre}`).all(...(ids || []));
  const bilan = { aTraiter: progs.length, parPoint: 0, parTexte: 0, restants: [] };
  if (!progs.length) return bilan;
  const index = communesParNom();
  const depsDe = id => new Set(d.prepare('SELECT DISTINCT departement FROM programmes WHERE actif = 1 AND promoteur_id = ? AND code_insee IS NOT NULL AND departement IS NOT NULL').all(id).map(r => r.departement));
  let echecs = 0;
  const restants = [];
  for (const p of progs) {
    let c = null;
    if (p.lat && p.lng && echecs < 3) {
      try { c = await communeAuPoint(p.lat, p.lng, chercher); echecs = 0; if (c) bilan.parPoint++; }
      catch (e) { if (++echecs === 3) journal.warn(`[localisation] geo.api.gouv.fr ne répond pas (${e.message}) : communes lues dans le texte seulement`); }
    }
    if (!c) { c = communeDepuisTexte(p, { index, depsPromoteur: depsDe(p.promoteur_id) }); if (c) bilan.parTexte++; }
    if (c) enregistrer(d, p, c); else restants.push(p);
  }
  // second tour : un programme situé au premier tour donne son département aux homonymes du même promoteur
  for (const p of restants) {
    const c = communeDepuisTexte(p, { index, depsPromoteur: depsDe(p.promoteur_id) });
    if (c) { enregistrer(d, p, c); bilan.parTexte++; } else bilan.restants.push(p);
  }
  journal.log(`[localisation] ${bilan.aTraiter} programmes sans commune : ${bilan.parPoint} situés par leurs coordonnées, ${bilan.parTexte} par leur adresse ou leur nom, ${bilan.restants.length} sans commune`
    + (bilan.restants.length ? ` (${bilan.restants.slice(0, 6).map(p => p.url).join(', ')}${bilan.restants.length > 6 ? '…' : ''})` : ''));
  return bilan;
}

module.exports = { completerCommunes, communeDepuisTexte, departementsIndiques, candidats };
