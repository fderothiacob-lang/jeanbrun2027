'use strict';
/*
 * Publie l'offre collectée (base SQLite de la collecte) dans Netlify Blobs, au format compact lu par les fonctions.
 * Utilisé par GitHub Actions après chaque collecte. Le site n'est pas redéployé : il lit la nouvelle offre
 * dans les cinq minutes.
 *
 *   node scripts/exporter-offre.js              publication (NETLIFY_SITE_ID et NETLIFY_AUTH_TOKEN requis)
 *   STOCKAGE=fichiers node scripts/exporter-offre.js   écrit dans data/blobs/ pour le serveur de développement
 *   --forcer                                    publie même si l'offre a fortement baissé
 *   --avec-demo                                 inclut les programmes fictifs de démonstration (jamais en production)
 *
 * Collecte découpée (un passage GitHub par promoteur) :
 *   --fragment <fichier>     écrit l'offre et le bilan de la base du passage (DB_PATH) dans un fichier
 *   --fusionner <dossier>    rassemble les fragments du dossier et publie ; un promoteur sans fragment garde
 *                            son offre déjà publiée tant qu'elle a moins de FRAICHEUR_JOURS (config/collecte.js)
 */
require('dotenv').config();
const { ouvrir } = require('../src/db');
const { magasin } = require('../src/plateforme/stockage');
const { PROMOTEURS } = require('../config/promoteurs');
const COLLECTE = require('../config/collecte');
const { PROMOTEURS_DEMO } = require('../config/demo');
const { dansPerimetre } = require('../src/scraper/persistance');

const fs = require('fs');
const path = require('path');
const SEUIL_BAISSE = 0.6;

function imagesDe(p) {
  try { const v = JSON.parse(p.images || 'null'); if (Array.isArray(v) && v.length) return v.slice(0, 8); } catch { /* colonne vide */ }
  return p.image ? [p.image] : [];
}

// une offre non revue depuis plus de FRAICHEUR_JOURS n'est plus publiée (prix et disponibilités périmés) : avec une
// collecte tous les trois jours, une collecte manquée est tolérée, pas deux (config/collecte.js) ;
// pour un promoteur alimenté par une grille de prix, la date de la grille compte, avec sa propre durée de validité
const FRAICHEUR_JOURS = COLLECTE.FRAICHEUR_JOURS;
const parId = id => PROMOTEURS.find(p => p.id === id);
const validite = id => { const p = parId(id); return p && p.flux ? (p.flux.validiteJours || 15) : FRAICHEUR_JOURS; };
const limiteDe = id => new Date(Date.now() - validite(id) * 864e5).toISOString();
const estFlux = id => !!(parId(id) && parId(id).flux);

/* Offre Jeanbrun (par défaut) : lots du périmètre (config/hypotheses.js), hors programmes en accession aidée et hors
   prix réservés à l'occupant. Offre résidence principale (rp: true) : tous les lots collectés, quels que soient la TVA
   et la typologie ; programme [15] = accession aidée (BRS, PSLA…), lot [12] = prix à TVA réduite publié à côté du prix
   à TVA 20 %, [13] = son taux, [14] = prix réservé à l'acquéreur occupant, [15] = maison. */
function construire({ demo = false, rp = false } = {}) {
  const d = ouvrir();
  const plusLongue = new Date(Date.now() - Math.max(FRAICHEUR_JOURS, ...PROMOTEURS.map(p => validite(p.id))) * 864e5).toISOString();
  const programmes = d.prepare(`SELECT * FROM programmes WHERE actif = 1 AND last_seen >= ? ${demo ? '' : "AND promoteur_id NOT LIKE 'demo-%'"} ORDER BY id`).all(plusLongue)
    .filter(p => p.last_seen >= limiteDe(p.promoteur_id) && (rp || !p.accession));
  const index = new Map(programmes.map((p, i) => [p.id, i]));
  const lots = d.prepare(`SELECT l.*, p.promoteur_id FROM lots l JOIN programmes p ON p.id = l.programme_id WHERE l.actif = 1 AND p.actif = 1 AND l.last_seen >= ? ${demo ? '' : "AND p.promoteur_id NOT LIKE 'demo-%'"} ORDER BY l.id`).all(plusLongue)
    .filter(l => l.last_seen >= limiteDe(l.promoteur_id));
  const noms = Object.fromEntries(PROMOTEURS.map(p => [p.id, p.nom]));
  if (demo) Object.assign(noms, PROMOTEURS_DEMO);
  return {
    version: 1,
    maj: new Date().toISOString(),
    promoteurs: noms,
    // [14] : date de la grille de prix, pour les promoteurs alimentés par une grille (affichée sous le prix)
    programmes: programmes.map(p => [p.id, p.promoteur_id, p.nom, p.url, p.ville, p.code_postal, p.code_insee, p.departement, p.zone, p.lat, p.lng, imagesDe(p), p.livraison, p.last_seen, estFlux(p.promoteur_id) ? p.last_seen.slice(0, 10) : null, ...(rp ? [p.accession ? 1 : 0] : [])]),
    lots: lots.filter(l => index.has(l.programme_id) && (rp || (!l.occupant && l.nature !== 'maison' && dansPerimetre({ typologie: l.typologie, pieces: l.pieces, surface: l.surface }, l.prix_ttc20))))
      .map(l => [l.id, index.get(l.programme_id), l.ref, l.typologie, l.pieces, l.surface, l.annexes, l.etage, l.prix_affiche, l.tva_affichee, l.type_prix, l.url,
        ...(rp ? [l.prix_reduit || null, l.tva_reduite || null, l.occupant ? 1 : 0, l.nature === 'maison' ? 1 : 0] : [])])
  };
}

function rapport(ids = null) {
  const d = ouvrir();
  const promoteurs = PROMOTEURS.filter(p => !ids || ids.includes(p.id)).map(p => {
    const c = d.prepare('SELECT * FROM collectes WHERE promoteur_id = ? ORDER BY id DESC LIMIT 1').get(p.id);
    return c ? { promoteur: p.id, statut: c.statut, pages: c.pages, programmes: c.programmes, lots: c.lots, erreurs: c.erreurs, message: c.message, debut: c.debut, fin: c.fin } : { promoteur: p.id, statut: 'jamais', pages: 0 };
  });
  return { date: new Date().toISOString(), promoteurs };
}

/* ---------- collecte découpée ---------- */
function fragment(fichier) {
  const d = ouvrir();
  const ids = d.prepare('SELECT DISTINCT promoteur_id AS id FROM collectes').all().map(r => r.id);
  const contenu = { version: 1, date: new Date().toISOString(), promoteurs: ids, offre: construire(), offreRP: construire({ rp: true }), rapport: rapport(ids).promoteurs };
  fs.mkdirSync(path.dirname(path.resolve(fichier)), { recursive: true });
  fs.writeFileSync(fichier, JSON.stringify(contenu));
  console.log(`Fragment ${ids.join(', ') || '(vide)'} : ${contenu.offre.programmes.length} programmes, ${contenu.offre.lots.length} lots → ${fichier}`);
  return contenu;
}

function ajouter(cible, offre, garderProgramme = () => true) {
  const index = new Map();
  offre.programmes.forEach((p, i) => { if (garderProgramme(p)) { index.set(i, cible.programmes.length); cible.programmes.push(p); } });
  for (const l of offre.lots) if (index.has(l[1])) cible.lots.push([l[0], index.get(l[1]), ...l.slice(2)]);
}

/* Une même page programme lue pour deux promoteurs (Urbat, filiale de Vinci Immobilier, renvoie vers les pages de
   vinci-immobilier.com) : on ne garde que le promoteur dont le site publie la page, pour ne pas montrer deux fois les
   mêmes logements. */
const hote = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function dedoublonner(offre) {
  const parUrl = new Map();
  offre.programmes.forEach((p, i) => { const k = String(p[3] || '').split('#')[0].replace(/\/$/, ''); if (k) parUrl.set(k, [...(parUrl.get(k) || []), i]); });
  const retires = new Set();
  for (const [url, idx] of parUrl) {
    if (idx.length < 2) continue;
    const chez = idx.find(i => hote(parId(offre.programmes[i][1])?.site) === hote(url));
    const garde = chez ?? idx[0];
    idx.filter(i => i !== garde).forEach(i => retires.add(i));
  }
  if (!retires.size) return offre;
  const nouvel = new Map();
  offre.programmes = offre.programmes.filter((p, i) => { if (retires.has(i)) return false; nouvel.set(i, nouvel.size); return true; });
  offre.lots = offre.lots.filter(l => nouvel.has(l[1])).map(l => [l[0], nouvel.get(l[1]), ...l.slice(2)]);
  return offre;
}

/* champ : « offre » (Jeanbrun) ou « offreRP » (résidence principale). Un fragment d'avant le site résidence principale
   n'a pas d'offreRP : ses promoteurs gardent l'offre résidence principale déjà publiée (même règle de fraîcheur). */
function fusionner(fragments, precedente, { champ = 'offre' } = {}) {
  const offre = { version: 1, maj: new Date().toISOString(), promoteurs: Object.fromEntries(PROMOTEURS.map(p => [p.id, p.nom])), programmes: [], lots: [] };
  const couverts = new Set();
  // un promoteur dont le site a refusé le robot ou dont la collecte a échoué, sans aucun programme dans le fragment,
  // n'est pas couvert par ce fragment : son offre déjà publiée reste reprise tant qu'elle est fraîche
  for (const f of fragments) {
    if (!f[champ]) continue;
    ajouter(offre, f[champ]);
    const presents = new Set(f[champ].programmes.map(p => p[1]));
    for (const id of f.promoteurs) {
      const r = (f.rapport || []).find(x => x.promoteur === id);
      if (presents.has(id) || !r || !['refus', 'echec'].includes(r.statut)) couverts.add(id);
    }
  }
  // promoteurs sans fragment ce jour (passage en échec) : on garde leur offre publiée si elle a moins de FRAICHEUR_JOURS
  // (grille de prix : tant qu'elle est valide)
  const repris = new Set();
  if (precedente && precedente.programmes) {
    ajouter(offre, precedente, p => !couverts.has(p[1]) && p[13] && p[13] >= limiteDe(p[1]) && (repris.add(p[1]), true));
  }
  dedoublonner(offre);
  const promoteurs = PROMOTEURS.map(p => {
    const r = fragments.flatMap(f => f.rapport).find(x => x.promoteur === p.id);
    if (r) return r;
    if (p.actif && p.collecte === false) return { promoteur: p.id, statut: 'non_collecte', message: p.motif || null, pages: 0 };
    return { promoteur: p.id, statut: repris.has(p.id) ? 'repris' : (p.actif ? 'absent' : 'inactif'), pages: 0 };
  });
  return { offre, rapport: { date: new Date().toISOString(), promoteurs }, repris: [...repris] };
}

async function enregistrer(offre, rapportCourant, { forcer = false } = {}) {
  const m = magasin('offre');
  const precedente = await m.lire('courante');
  const avant = precedente?.lots?.length || 0, apres = offre.lots.length;
  console.log(`Offre : ${offre.programmes.length} programmes, ${apres} lots (publication précédente : ${avant} lots).`);
  if (avant >= 50 && apres < avant * (1 - SEUIL_BAISSE) && !forcer) {
    console.error(`Publication bloquée : l'offre passerait de ${avant} à ${apres} lots (baisse de plus de ${SEUIL_BAISSE * 100} %). Vérifiez la collecte, puis relancez avec --forcer si la baisse est réelle.`);
    await m.ecrire('rapport', { ...rapportCourant, bloque: { avant, apres } });
    return { publie: false, avant, apres };
  }
  if (precedente) await m.ecrire('precedente', precedente);
  await m.ecrire('courante', offre);
  await m.ecrire('rapport', rapportCourant);
  console.log('Offre publiée.');
  return { publie: true, avant, apres };
}

async function publierFragments(dossier, { forcer = false } = {}) {
  const fichiers = fs.existsSync(dossier) ? fs.readdirSync(dossier).filter(f => f.endsWith('.json')) : [];
  const fragments = fichiers.map(f => JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8')));
  console.log(`${fragments.length} fragments : ${fragments.map(f => `${f.promoteurs.join('+') || '?'} (${f.offre.lots.length} lots)`).join(', ')}`);
  const precedente = await magasin('offre').lire('courante');
  const { offre, rapport: r, repris } = fusionner(fragments, precedente);
  if (repris.length) console.log(`Offre déjà publiée conservée (moins de ${FRAICHEUR_JOURS} jours) pour : ${repris.join(', ')}`);
  const res = await enregistrer(offre, r, { forcer });
  // offre résidence principale : publiée après l'offre Jeanbrun, sans jamais la bloquer
  try {
    const m = magasin('offre');
    const { offre: offreRP } = fusionner(fragments, await m.lire('rp'), { champ: 'offreRP' });
    await enregistrerRP(offreRP, { forcer });
  } catch (e) { console.error(`Offre résidence principale non publiée : ${e.message}`); }
  return res;
}

/* Offre résidence principale (magasin « offre », clé « rp ») : lue par le site primo-accession */
async function enregistrerRP(offre, { forcer = false } = {}) {
  const m = magasin('offre');
  const avant = (await m.lire('rp'))?.lots?.length || 0, apres = offre.lots.length;
  console.log(`Offre résidence principale : ${offre.programmes.length} programmes, ${apres} lots (publication précédente : ${avant} lots).`);
  if (avant >= 50 && apres < avant * (1 - SEUIL_BAISSE) && !forcer) {
    console.error(`Offre résidence principale non publiée : elle passerait de ${avant} à ${apres} lots.`);
    return { publie: false, avant, apres };
  }
  await m.ecrire('rp', offre);
  return { publie: true, avant, apres };
}

async function publier({ demo = false, forcer = false } = {}) {
  const res = await enregistrer(construire({ demo }), rapport(), { forcer });
  try { await enregistrerRP(construire({ demo, rp: true }), { forcer }); } catch (e) { console.error(`Offre résidence principale non publiée : ${e.message}`); }
  return res;
}

if (require.main === module) {
  const argv = process.argv.slice(2), args = new Set(argv);
  const valeur = o => argv[argv.indexOf(o) + 1];
  const tache = args.has('--fragment') ? Promise.resolve(fragment(valeur('--fragment'))).then(() => ({ publie: true }))
    : args.has('--fusionner') ? publierFragments(valeur('--fusionner'), { forcer: args.has('--forcer') })
    : publier({ demo: args.has('--avec-demo'), forcer: args.has('--forcer') });
  tache.then(r => process.exit(r.publie ? 0 : 2)).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { construire, rapport, publier, fragment, fusionner, publierFragments, enregistrerRP };
