'use strict';
/*
 * Lecture d'une grille de prix ou d'un flux de stock fourni par un promoteur : Excel (.xlsx), CSV ou XML.
 * Module autonome, sans dépendance ni base de données : il sert à la collecte (GitHub Actions) et à la page
 * d'administration (aperçu immédiat au dépôt d'un fichier).
 *
 *   lireFichier(buffer, nomFichier) → { format, feuille, entetes, lignes: [{ en-tête: valeur }] }
 *   interpreter(lignes, { site })   → { programmes: [{ nom, ville, codePostal, url, livraison, lots }],
 *                                       ignorees: [{ ligne, motif }], colonnes: { champ: en-tête }, inconnues: [en-têtes] }
 *   analyser(buffer, nomFichier, { site }) → les deux à la fois, plus un résumé chiffré
 *
 * Les colonnes sont reconnues par leur intitulé, quel que soit l'ordre (« Prix TTC », « Prix TVA 20 % »,
 * « N° de lot », « Surface habitable (m²) », « Lien de la fiche »…). Les lignes vendues, réservées ou optionnées,
 * et les biens qui ne sont pas des appartements (maisons, parkings, commerces), sont écartés.
 */
const zlib = require('zlib');

/* ---------- utilitaires ---------- */
const ENTITES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const entites = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENTITES[e.toLowerCase()]);
const sansAccents = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
// intitulé de colonne ramené à des lettres et chiffres : « N° de lot » → « ndelot », « Prix TVA 5,5 % » → « prixtva55 »
const cle = s => sansAccents(s).toLowerCase().replace(/°/g, '').replace(/[^a-z0-9]/g, '');
const espaces = s => String(s ?? '').replace(/[\s  ]+/g, ' ').trim();

/* ---------- Excel (.xlsx : archive zip de fichiers XML) ---------- */
function lireZip(buf) {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("Fichier Excel illisible : l'archive est incomplète ou endommagée.");
  const n = buf.readUInt16LE(fin + 10);
  const fichiers = new Map();
  let p = buf.readUInt32LE(fin + 16);
  for (let k = 0; k < n && buf.readUInt32LE(p) === 0x02014b50; k++) {
    const lNom = buf.readUInt16LE(p + 28), lExtra = buf.readUInt16LE(p + 30), lCom = buf.readUInt16LE(p + 32);
    fichiers.set(buf.toString('utf8', p + 46, p + 46 + lNom), { methode: buf.readUInt16LE(p + 10), taille: buf.readUInt32LE(p + 20), local: buf.readUInt32LE(p + 42) });
    p += 46 + lNom + lExtra + lCom;
  }
  return nom => {
    const f = fichiers.get(nom);
    if (!f) return null;
    const debut = f.local + 30 + buf.readUInt16LE(f.local + 26) + buf.readUInt16LE(f.local + 28);
    const donnees = buf.subarray(debut, debut + f.taille);
    return (f.methode === 8 ? zlib.inflateRawSync(donnees) : donnees).toString('utf8');
  };
}

const balise = nom => `<(?:\\w+:)?${nom}\\b`;
const fermeture = nom => `<\\/(?:\\w+:)?${nom}>`;
const textes = xml => [...xml.matchAll(new RegExp(`${balise('t')}[^>]*>([\\s\\S]*?)${fermeture('t')}`, 'g'))].map(m => entites(m[1])).join('');
const colonne = lettres => [...lettres].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

function lireXlsx(buf) {
  const lire = lireZip(buf);
  const partages = [];
  const ss = lire('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(new RegExp(`${balise('si')}[^>]*?(?:\\/>|>([\\s\\S]*?)${fermeture('si')})`, 'g'))) partages.push(textes(m[1] || ''));
  const classeur = lire('xl/workbook.xml') || '';
  const liens = lire('xl/_rels/workbook.xml.rels') || '';
  const feuilles = [...classeur.matchAll(new RegExp(`${balise('sheet')}([^>]*)>`, 'g'))].map(m => ({
    nom: entites((m[1].match(/\bname="([^"]*)"/) || [])[1] || ''),
    cache: /\bstate="(hidden|veryHidden)"/.test(m[1]),
    rid: (m[1].match(/\br:id="([^"]*)"/) || m[1].match(/\bid="([^"]*)"/i) || [])[1]
  }));
  const cible = rid => {
    const r = liens.match(new RegExp(`<Relationship\\b[^>]*\\bId="${rid}"[^>]*>`));
    const t = r && (r[0].match(/\bTarget="([^"]*)"/) || [])[1];
    return t ? (t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '')) : null;
  };
  // feuille des lots : celle dont le nom l'évoque, sinon la première feuille visible
  const visibles = feuilles.filter(f => !f.cache && !/consigne|exemple|aide|notice|liste|parametre/i.test(sansAccents(f.nom)));
  const choisie = visibles.find(f => /lot|grille|stock|prix|offre/i.test(f.nom)) || visibles[0] || feuilles[0];
  const xml = choisie ? lire(cible(choisie.rid) || '') : lire('xl/worksheets/sheet1.xml');
  if (!xml) throw new Error('Fichier Excel illisible : aucune feuille de données trouvée.');
  const matrice = [];
  for (const r of xml.matchAll(new RegExp(`${balise('row')}[^>]*?(?:\\/>|>([\\s\\S]*?)${fermeture('row')})`, 'g'))) {
    const cellules = [];
    for (const c of (r[1] || '').matchAll(new RegExp(`${balise('c')}([^>]*?)(?:\\/>|>([\\s\\S]*?)${fermeture('c')})`, 'g'))) {
      const attr = c[1], corps = c[2] || '';
      const ref = (attr.match(/\br="([A-Z]+)\d+"/) || [])[1];
      const type = (attr.match(/\bt="(\w+)"/) || [])[1];
      const v = (corps.match(new RegExp(`${balise('v')}[^>]*>([\\s\\S]*?)${fermeture('v')}`)) || [])[1];
      let val = null;
      if (type === 's') val = partages[+v] ?? null;
      else if (type === 'inlineStr') val = textes(corps);
      else if (type === 'str' || type === 'e') val = v != null ? entites(v) : null;
      else if (type === 'b') val = v === '1';
      else if (v != null && v !== '') val = +v;
      cellules[ref ? colonne(ref) : cellules.length] = val;
    }
    matrice.push(cellules);
  }
  return { feuille: choisie ? choisie.nom : null, matrice };
}

/* ---------- CSV ---------- */
function lireCsv(texte) {
  texte = texte.replace(/^﻿/, '');
  const debut = texte.split(/\r?\n/).slice(0, 5).join('\n');
  const sep = [';', '\t', ',', '|'].map(s => [s, debut.split(s).length - 1]).sort((a, b) => b[1] - a[1])[0][0];
  const matrice = [];
  let ligne = [], champ = '', guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (guillemets) {
      if (c === '"') { if (texte[i + 1] === '"') { champ += '"'; i++; } else guillemets = false; } else champ += c;
    } else if (c === '"' && champ === '') guillemets = true;
    else if (c === sep) { ligne.push(champ); champ = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && texte[i + 1] === '\n') i++; ligne.push(champ); matrice.push(ligne); ligne = []; champ = ''; }
    else champ += c;
  }
  if (champ !== '' || ligne.length) { ligne.push(champ); matrice.push(ligne); }
  return matrice;
}

/* ---------- XML (flux de multidiffusion, exports de logiciels de commercialisation) ---------- */
function arbreXml(xml) {
  const racine = { nom: '#', attrs: {}, enfants: [], texte: '' };
  const pile = [racine];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const m of xml.matchAll(re)) {
    const haut = pile[pile.length - 1];
    if (m[1] != null) haut.texte += m[1];
    else if (m[6] != null) haut.texte += entites(m[6]);
    else if (m[3]) {
      const nom = m[3].replace(/^[\w.-]+:/, '');
      if (m[2]) { if (pile.length > 1) pile.pop(); continue; }
      const attrs = {};
      for (const a of (m[4] || '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1].replace(/^[\w.-]+:/, '')] = entites(a[2] ?? a[3]);
      const el = { nom, attrs, enfants: [], texte: '', parent: haut };
      haut.enfants.push(el);
      if (!m[5]) pile.push(el);
    }
  }
  return racine;
}
const feuilleXml = el => !el.enfants.length;
// champs simples d'un élément : ses attributs et ses enfants sans descendance
function champsXml(el) {
  const o = { ...el.attrs };
  for (const e of el.enfants) if (feuilleXml(e) && o[e.nom] == null) o[e.nom] = espaces(e.texte);
  return o;
}
function lireXml(texte) {
  const racine = arbreXml(texte);
  // l'élément « lot » est celui qui se répète et porte au moins trois champs reconnus (prix, surface, typologie…)
  const parNom = new Map();
  (function parcourir(el) { for (const e of el.enfants) { if (!feuilleXml(e)) { (parNom.get(e.nom) || parNom.set(e.nom, []).get(e.nom)).push(e); parcourir(e); } } })(racine);
  let meilleur = null;
  for (const [nom, els] of parNom) {
    const score = new Set(Object.keys(champsXml(els[0])).map(champDe).filter(Boolean)).size;
    if (score >= 3 && els.length >= 1 && (!meilleur || score > meilleur.score || (score === meilleur.score && els.length > meilleur.els.length))) meilleur = { nom, els, score };
  }
  if (!meilleur) throw new Error('Flux XML non reconnu : aucun élément ne porte de prix, de surface et de typologie.');
  // intitulés qui changent de sens selon l'élément : « nom » du programme, « reference » du programme ≠ du lot
  const GENERIQUES = new Set(['nom', 'name', 'libelle', 'titre', 'title', 'id', 'code', 'reference', 'ref']);
  const lignes = meilleur.els.map(el => {
    const o = champsXml(el);
    // champs du programme (éléments englobants) : « ville », « url », ou « programme nom » pour un intitulé générique
    for (let a = el.parent; a && a.nom !== '#'; a = a.parent) {
      for (const [k, v] of Object.entries(champsXml(a))) {
        const k2 = GENERIQUES.has(cle(k)) ? `${a.nom} ${k}` : k;
        if (o[k2] == null) o[k2] = v;
      }
    }
    return o;
  });
  return { feuille: meilleur.nom, lignes };
}

/* ---------- reconnaissance des colonnes ---------- */
const CHAMPS = [
  ['statut', /^(statut|etat|disponibilite|dispo|situation)/],
  ['tva', /^(taux)?(de)?tva$|^tauxtva|^tauxdetva/],
  ['url', /^(lien|url|link|adresseweb|adresseinternet|fiche|pageweb)/],
  ['codePostal', /^(cp|codepostal|postal|zip)/],
  ['ville', /^(ville|commune|localite|city)/],
  ['livraison', /^(date)?(de)?(livraison|achevement)/],
  ['nature', /^(nature|typedebien|typedelogement|typebien|categorie|naturedubien|naturedulot)$/],
  ['annexes', /^(surface|sup|superficie)(exterieure|ext|annexe|annexes|terrasse|balcon|jardin|loggia)|^(exterieur|exterieurs|balcon|terrasse|jardin|loggia)/],
  ['surface', /^(surface|superficie|shab|sh$|sup$|m2$)/],
  ['etage', /^(etage|niveau|floor)/],
  ['ref', /^((n|no|num|numero)(de|du)?lot|lot(n|no|num|numero|ref|reference)?|ref(erence)?(du)?(lot)?|numero|id(du)?lot)$/],
  ['typologie', /^(typologie|typo|type|typedelot|typelot|nb(de)?pieces|nombre(de)?pieces|pieces|nbp)$/],
  ['prix', /^prix|^tarif|^montant/],
  ['programme', /^(nom)?(du|de|la)?(programme|residence|operation|projet|immeuble)(nom|libelle|titre|name|title)?$/]
];
function champDe(entete) {
  const k = cle(entete);
  if (!k) return null;
  for (const [champ, re] of CHAMPS) if (re.test(k)) return champ;
  return null;
}
// taux de TVA indiqué dans l'intitulé d'une colonne de prix
function tvaDeColonne(k) {
  if (/ht$|horstaxe|horstaxes/.test(k)) return 'ht';
  if (/(tva|taux)(a)?20|20$|tvapleine|tvanormale|ttc20/.test(k)) return 0.2;
  if (/55|tvareduite|reduite/.test(k)) return 0.055;
  if (/(tva|taux)(a)?10|ttc10/.test(k)) return 0.1;
  if (/(tva|taux)(a)?7/.test(k)) return 0.07;
  return null;
}

/* ---------- lecture des valeurs ---------- */
function nombre(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v).replace(/[\s  €]/g, '').replace(/eur(os?)?$/i, '');
  const m = s.match(/-?[\d.,]+/);
  if (!m) return null;
  s = m[0];
  // « 175 000,50 » / « 175.000,50 » (français), « 175,000.50 » (anglais), « 175.000 » et « 175,000 » (milliers)
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}
function taux(v) {
  const n = nombre(v);
  if (n == null) return null;
  const t = n > 1 ? n / 100 : n;
  return [0.2, 0.1, 0.085, 0.07, 0.055, 0.021].find(x => Math.abs(x - t) < 0.002) ?? null;
}
function typologie(v) {
  if (v == null || v === '') return { typologie: null, pieces: null };
  if (typeof v === 'number') return v >= 1 && v <= 8 ? { typologie: `T${Math.round(v)}`, pieces: Math.round(v) } : { typologie: null, pieces: null };
  const s = sansAccents(espaces(v)).toLowerCase();
  if (/studio|studette/.test(s)) return { typologie: 'T1', pieces: 1 };
  const m = s.match(/\b[tf]\s?(\d)\b/) || s.match(/(\d)\s*(?:pieces?|p\b|pces?)/) || s.match(/^(\d)$/);
  return m ? { typologie: `T${m[1]}`, pieces: +m[1] } : { typologie: null, pieces: null };
}
function etage(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Math.round(v);
  const s = sansAccents(espaces(v)).toLowerCase();
  if (/^(rdc|rez|r\s*\+?\s*0\b)/.test(s)) return 0;
  const m = s.match(/r\s*\+\s*(\d{1,2})/) || s.match(/^(\d{1,2})/) || s.match(/(\d{1,2})\s*(?:e|er|eme|ieme)\b/);
  return m ? +m[1] : null;
}
function codePostal(v) {
  if (v == null || v === '') return null;
  const s = typeof v === 'number' ? String(Math.round(v)).padStart(5, '0') : (espaces(v).match(/\b\d{5}\b/) || espaces(v).match(/^\d{4}$/) || [])[0];
  return s ? s.padStart(5, '0') : null;
}
// date Excel (nombre de jours depuis 1900) ou texte libre → « 3e trimestre 2028 »
function livraison(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && v > 30000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5);
    const t = Math.floor(d.getUTCMonth() / 3) + 1;
    return `${t === 1 ? '1er' : t + 'e'} trimestre ${d.getUTCFullYear()}`;
  }
  return espaces(v).slice(0, 60) || null;
}
const lien = v => { const s = espaces(v); return /^https?:\/\/\S+$/i.test(s) ? s : null; };
const slug = s => sansAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const INDISPONIBLE = /vendu|r[eé]serv|option|bloqu|indispo|acte|sign[eé]|pr[eé]-?r[eé]serv/i;
const PAS_APPARTEMENT = /parking|stationnement|box|garage|cave|cellier|commerce|local|bureau|terrain/i;
// maisons : gardées avec nature « maison » (site résidence principale), écartées de l'offre Jeanbrun à l'export
const MAISON = /maison|villa|pavillon/i;

/* ---------- matrice (Excel, CSV) → lignes nommées ---------- */
function versLignes(matrice) {
  // ligne d'en-tête : la première (parmi les 20 premières) où au moins trois intitulés sont reconnus
  let iEntete = -1, entete = null;
  for (let i = 0; i < Math.min(20, matrice.length); i++) {
    const r = (matrice[i] || []).map(c => (c == null ? '' : String(c)));
    if (new Set(r.map(champDe).filter(Boolean)).size >= 3) { iEntete = i; entete = r; break; }
  }
  if (iEntete < 0) throw new Error("Ligne d'en-tête introuvable : il faut au moins les colonnes Programme, Surface, Prix (et de préférence Typologie, Ville, Code postal).");
  const lignes = [];
  for (let i = iEntete + 1; i < matrice.length; i++) {
    const r = matrice[i] || [];
    if (!r.some(c => c != null && String(c).trim() !== '')) continue;
    const o = { _ligne: i + 1 };
    entete.forEach((h, j) => { if (h) o[h] = r[j] ?? null; });
    lignes.push(o);
  }
  return { entetes: entete.filter(Boolean), lignes };
}

function lireFichier(buf, nomFichier = '') {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  const ext = (String(nomFichier).toLowerCase().match(/\.(\w+)$/) || [])[1];
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) {
    const { feuille, matrice } = lireXlsx(buf);
    return { format: 'xlsx', feuille, ...versLignes(matrice) };
  }
  if (ext === 'xls') throw new Error('Ancien format Excel (.xls) : enregistrez le fichier au format .xlsx ou .csv.');
  let texte = buf.toString('utf8');
  if (texte.includes('�')) texte = buf.toString('latin1'); // CSV enregistré par Excel en Windows-1252
  texte = texte.replace(/^﻿/, '');
  if (/^\s*</.test(texte)) {
    const { feuille, lignes } = lireXml(texte);
    return { format: 'xml', feuille, entetes: null, lignes: lignes.map((l, i) => ({ _ligne: i + 1, ...l })) };
  }
  return { format: 'csv', feuille: null, ...versLignes(lireCsv(texte)) };
}

/* ---------- lignes nommées → programmes et lots ---------- */
function interpreter(lignes, { site = null, entetes = null } = {}) {
  entetes = entetes || [...new Set(lignes.flatMap(l => Object.keys(l)).filter(k => k !== '_ligne'))];
  const colonnes = {}, prix = [], inconnues = [];
  for (const h of entetes) {
    const c = champDe(h);
    if (!c) { inconnues.push(h); continue; }
    if (c === 'prix') { prix.push({ entete: h, tva: tvaDeColonne(cle(h)), aPartirDe: /apartirde|partirde|des$/.test(cle(h)) }); continue; }
    if (!colonnes[c]) colonnes[c] = h;
  }
  if (prix.length) colonnes.prix = prix.map(p => p.entete).join(' / ');
  const ordrePrix = [...prix.filter(p => p.tva === 0.2), ...prix.filter(p => p.tva == null), ...prix.filter(p => typeof p.tva === 'number' && p.tva !== 0.2), ...prix.filter(p => p.tva === 'ht')];
  const val = (l, champ) => (colonnes[champ] ? l[colonnes[champ]] : null);

  const programmes = new Map(), ignorees = [];
  for (const l of lignes) {
    const ignorer = motif => ignorees.push({ ligne: l._ligne, motif });
    const statut = espaces(val(l, 'statut'));
    if (statut && INDISPONIBLE.test(statut)) { ignorer(`lot ${statut.toLowerCase()}`); continue; }
    const nature = espaces(val(l, 'nature'));
    const typoBrute = val(l, 'typologie');
    if (PAS_APPARTEMENT.test(nature) || (typeof typoBrute === 'string' && PAS_APPARTEMENT.test(typoBrute))) { ignorer(`pas un logement (${nature || typoBrute})`); continue; }
    const maison = MAISON.test(nature) || (typeof typoBrute === 'string' && MAISON.test(typoBrute));
    const nom = espaces(val(l, 'programme')) || null;
    const ville = espaces(val(l, 'ville')) || null;
    const cp = codePostal(val(l, 'codePostal'));
    const url = lien(val(l, 'url'));
    if (!nom && !url) { ignorer('programme non renseigné'); continue; }
    if (!ville && !cp) { ignorer('ville et code postal manquants'); continue; }
    const surface = nombre(val(l, 'surface'));
    if (!surface) { ignorer('surface manquante'); continue; }
    let p = null;
    for (const c of ordrePrix) {
      const n = nombre(l[c.entete]);
      if (!n) continue;
      if (c.tva === 'ht') p = { prix: Math.round(n * 1.2), tva: 0.2, aPartirDe: c.aPartirDe };
      else p = { prix: n, tva: typeof c.tva === 'number' ? c.tva : (taux(val(l, 'tva')) ?? 0.2), aPartirDe: c.aPartirDe };
      break;
    }
    if (!p) { ignorer('prix manquant'); continue; }
    const t = typologie(typoBrute);
    const clef = url || `${slug(nom)}|${cp || slug(ville)}`;
    if (!programmes.has(clef)) {
      programmes.set(clef, {
        nom: nom || null, ville, codePostal: cp,
        // sans lien fourni, le visiteur est dirigé vers le site du promoteur
        url: url || (site ? `${site.replace(/\/$/, '')}/#${slug(`${nom} ${cp || ville}`)}` : null),
        livraison: livraison(val(l, 'livraison')), lots: []
      });
    }
    const prog = programmes.get(clef);
    if (!prog.livraison) prog.livraison = livraison(val(l, 'livraison'));
    const ref = val(l, 'ref');
    prog.lots.push({
      ref: ref == null || ref === '' ? null : espaces(typeof ref === 'number' ? String(ref) : ref).slice(0, 40),
      typologie: t.typologie, pieces: t.pieces, surface: Math.round(surface * 100) / 100,
      annexes: nombre(val(l, 'annexes')) || null, etage: etage(val(l, 'etage')),
      prixAffiche: Math.round(p.prix), tvaAffichee: p.tva, typePrix: p.aPartirDe ? 'a_partir_de' : 'lot', url: null, _ligne: l._ligne, ...(maison ? { nature: 'maison' } : {})
    });
  }
  return { programmes: [...programmes.values()], ignorees, colonnes, inconnues };
}

function analyser(buf, nomFichier, options = {}) {
  const t = lireFichier(buf, nomFichier);
  const r = interpreter(t.lignes, { ...options, entetes: t.entetes });
  const manquantes = ['programme', 'ville', 'codePostal', 'typologie', 'surface', 'prix'].filter(c => !r.colonnes[c] && !(c === 'programme' && r.colonnes.url) && !(c === 'ville' && r.colonnes.codePostal) && !(c === 'codePostal' && r.colonnes.ville));
  return {
    format: t.format, feuille: t.feuille, ...r, manquantes,
    resume: { lignes: t.lignes.length, programmes: r.programmes.length, lots: r.programmes.reduce((n, p) => n + p.lots.length, 0), ignorees: r.ignorees.length }
  };
}

module.exports = { lireFichier, interpreter, analyser, champDe, nombre, taux, typologie, etage, codePostal, livraison };
