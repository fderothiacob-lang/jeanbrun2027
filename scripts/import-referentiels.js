'use strict';
/*
 * Import des référentiels publics (à lancer à l'installation puis après chaque révision du zonage) :
 *  1. communes, codes postaux et coordonnées : API Découpage administratif (geo.api.gouv.fr)
 *  2. zonage ABC : jeu de données officiel « Liste des communes selon le zonage ABC » (data.gouv.fr)
 *
 * Usage :
 *   node scripts/import-referentiels.js                      → télécharge les deux référentiels
 *   node scripts/import-referentiels.js --zonage fichier.csv  → zonage depuis un fichier local
 *   node scripts/import-referentiels.js --communes fichier.json --zonage fichier.csv (hors ligne)
 */
require('dotenv').config();
const fs = require('fs');
const { ouvrir, transaction } = require('../src/db');
const { normaliser, communeParente } = require('../src/lib/geo');

const ZONAGE_DATASET = process.env.ZONAGE_DATASET_ID || '656715871172d08f8f680063';
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

async function telecharger(url, binaire = false) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Jeanbrun2027/1.0 (import referentiels)' } });
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return binaire ? Buffer.from(await r.arrayBuffer()) : r.json();
}

function decoder(buf) {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3).toString('utf8');
  const utf8 = buf.toString('utf8');
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}

function lireCSV(texte) {
  const lignes = texte.split(/\r?\n/).filter(l => l.trim());
  const sep = [';', ',', '\t'].sort((a, b) => lignes[0].split(b).length - lignes[0].split(a).length)[0];
  const decouper = l => {
    const out = []; let cur = '', q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === sep && !q) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map(x => x.trim());
  };
  return { entetes: decouper(lignes[0]), lignes: lignes.slice(1).map(decouper) };
}

const zoneNormalisee = z => {
  const s = String(z || '').replace(/\s+/g, '').toUpperCase();
  return { ABIS: 'Abis', 'A BIS': 'Abis', A: 'A', B1: 'B1', B2: 'B2', C: 'C' }[s] || null;
};

async function importerCommunes() {
  const fichier = arg('--communes');
  const data = fichier ? JSON.parse(fs.readFileSync(fichier, 'utf8'))
    : await telecharger('https://geo.api.gouv.fr/communes?fields=code,nom,codesPostaux,codeDepartement,centre&format=json&geometry=centre');
  const n = transaction(d => {
    const st = d.prepare(`INSERT INTO communes (code_insee, nom, nom_norm, codes_postaux, departement, lat, lng)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(code_insee) DO UPDATE SET nom=excluded.nom, nom_norm=excluded.nom_norm, codes_postaux=excluded.codes_postaux,
        departement=excluded.departement, lat=excluded.lat, lng=excluded.lng`);
    for (const c of data) {
      const [lng, lat] = (c.centre && c.centre.coordinates) || [null, null];
      st.run(c.code, c.nom, normaliser(c.nom), (c.codesPostaux || []).join(','), c.codeDepartement || null, lat, lng);
    }
    return data.length;
  });
  console.log(`Communes importées : ${n}`);
}

async function importerZonage() {
  let buf, source;
  const fichier = arg('--zonage');
  if (fichier) { buf = fs.readFileSync(fichier); source = fichier; }
  else if (process.env.ZONAGE_CSV_URL) { buf = await telecharger(process.env.ZONAGE_CSV_URL, true); source = process.env.ZONAGE_CSV_URL; }
  else {
    const ds = await telecharger(`https://www.data.gouv.fr/api/1/datasets/${ZONAGE_DATASET}/`);
    // la liste complète des communes est la plus grosse ressource CSV du jeu de données
    const res = ds.resources.filter(r => /csv/i.test(r.format || r.url)).sort((a, b) => (b.filesize || 0) - (a.filesize || 0))[0];
    if (!res) throw new Error('Aucune ressource CSV dans le jeu de données du zonage ABC');
    buf = await telecharger(res.url, true); source = `${res.title} (${res.last_modified})`;
  }
  const { entetes, lignes } = lireCSV(decoder(buf));
  const iCode = entetes.findIndex(h => /codgeo|insee|code.?commune|^code$|^com$/i.test(h));
  const iZone = entetes.findIndex(h => /zon/i.test(h));
  if (iCode < 0 || iZone < 0) throw new Error(`Colonnes introuvables dans le zonage (en-têtes : ${entetes.join(' | ')})`);
  let ok = 0, inconnues = 0;
  transaction(d => {
    const st = d.prepare('UPDATE communes SET zone = ? WHERE code_insee = ?');
    for (const l of lignes) {
      const code = String(l[iCode] || '').padStart(5, '0'), zone = zoneNormalisee(l[iZone]);
      if (!zone) continue;
      const r = st.run(zone, code);
      if (!r.changes) { const p = communeParente(code); if (p !== code) st.run(zone, p); else inconnues++; }
      else ok++;
    }
  });
  const sansZone = ouvrir().prepare('SELECT COUNT(*) n FROM communes WHERE zone IS NULL').get().n;
  console.log(`Zonage ABC importé depuis ${source} : ${ok} communes classées, ${inconnues} codes inconnus, ${sansZone} communes sans zone.`);
}

(async () => {
  ouvrir();
  if (!process.argv.includes('--zonage-seul')) await importerCommunes();
  await importerZonage();
})().catch(e => { console.error('Import impossible :', e.message); process.exit(1); });
