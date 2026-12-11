'use strict';
/* Insère (ou supprime avec --purger) les données de démonstration fictives */
require('dotenv').config();
const { ouvrir, transaction, maintenant } = require('../src/db');
const { normaliser } = require('../src/lib/geo');
const { enregistrerProgramme, enregistrerLots } = require('../src/scraper/persistance');
const { COMMUNES, PROGRAMMES } = require('../config/demo');

const BASE = (process.env.DEMO_URL || 'http://localhost:8888').replace(/\/$/, '');
const slug = s => normaliser(s).replace(/ /g, '-');

function purger() {
  const d = ouvrir();
  d.prepare("DELETE FROM lots WHERE programme_id IN (SELECT id FROM programmes WHERE promoteur_id LIKE 'demo-%')").run();
  const n = d.prepare("DELETE FROM programmes WHERE promoteur_id LIKE 'demo-%'").run().changes;
  console.log(`${n} programmes de démonstration supprimés.`);
}

// générateur pseudo-aléatoire déterministe : la démo est identique à chaque installation
function alea(graine) { let s = graine >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function lotsDemo(prixM2, n, rnd) {
  const TYPES = [['T1', 22, 30, 1.12, 0], ['T2', 38, 48, 1.04, 6], ['T3', 58, 68, 1.0, 9], ['T4', 75, 88, 0.97, 12]];
  const lots = [];
  for (let k = 0; k < n; k++) {
    const [typo, smin, smax, coef, ann] = TYPES[Math.min(3, Math.floor(rnd() * 4.2))];
    const surface = Math.round((smin + rnd() * (smax - smin)) * 10) / 10;
    const etage = Math.floor(rnd() * 6);
    const prix = Math.round(prixM2 * coef * (1 + etage * 0.012) * (0.95 + rnd() * 0.1) * surface / 500) * 500;
    lots.push({ ref: `${String.fromCharCode(65 + (k % 3))}${etage}${String(k + 1).padStart(2, '0')}`, typologie: typo, pieces: +typo[1], surface, annexes: ann ? Math.round(ann * (0.6 + rnd() * 0.8)) : null, etage, prixAffiche: prix, tvaAffichee: 0.2, typePrix: 'lot', url: null });
  }
  return lots;
}

function semer() {
  transaction(d => {
    const st = d.prepare(`INSERT INTO communes (code_insee, nom, nom_norm, codes_postaux, departement, zone, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(code_insee) DO UPDATE SET zone = COALESCE(communes.zone, excluded.zone), lat = COALESCE(communes.lat, excluded.lat), lng = COALESCE(communes.lng, excluded.lng)`);
    for (const [c, nom, cps, dep, zone, lat, lng] of COMMUNES) st.run(c, nom, normaliser(nom), cps, dep, zone, lat, lng);
  });
  const quand = maintenant();
  let nLots = 0;
  PROGRAMMES.forEach(([prom, nom, insee, cp, prixM2, livraison, nb], i) => {
    const rnd = alea(1000 + i * 97);
    const p = enregistrerProgramme(prom, { url: `${BASE}/demo-promoteur.html?programme=${slug(nom)}`, nom, codeInsee: insee, codePostal: cp, livraison, nbLogements: nb }, quand);
    nLots += enregistrerLots(p, lotsDemo(prixM2, 6 + Math.floor(rnd() * 5), rnd), quand).ok;
  });
  console.log(`Démo : ${PROGRAMMES.length} programmes fictifs et ${nLots} lots insérés.`);
}

ouvrir();
if (process.argv.includes('--purger')) purger(); else { purger(); semer(); }
