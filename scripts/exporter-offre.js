'use strict';
/*
 * Publie l'offre collectée (base SQLite de la collecte) dans Netlify Blobs, au format compact lu par les fonctions.
 * Utilisé par GitHub Actions après la collecte de la nuit. Le site n'est pas redéployé : il lit la nouvelle offre
 * dans les cinq minutes.
 *
 *   node scripts/exporter-offre.js              publication (NETLIFY_SITE_ID et NETLIFY_AUTH_TOKEN requis)
 *   STOCKAGE=fichiers node scripts/exporter-offre.js   écrit dans data/blobs/ pour le serveur de développement
 *   --forcer                                    publie même si l'offre a fortement baissé
 *   --avec-demo                                 inclut les programmes fictifs de démonstration (jamais en production)
 */
require('dotenv').config();
const { ouvrir } = require('../src/db');
const { magasin } = require('../src/plateforme/stockage');
const { PROMOTEURS } = require('../config/promoteurs');
const { PROMOTEURS_DEMO } = require('../config/demo');
const { dansPerimetre } = require('../src/scraper/persistance');

const SEUIL_BAISSE = 0.6;

function imagesDe(p) {
  try { const v = JSON.parse(p.images || 'null'); if (Array.isArray(v) && v.length) return v.slice(0, 8); } catch { /* colonne vide */ }
  return p.image ? [p.image] : [];
}

// une offre non revue depuis plus de 3 jours n'est plus publiée (prix et disponibilités périmés)
const FRAICHEUR_JOURS = 3;

function construire({ demo = false } = {}) {
  const d = ouvrir();
  const limite = new Date(Date.now() - FRAICHEUR_JOURS * 864e5).toISOString();
  const programmes = d.prepare(`SELECT * FROM programmes WHERE actif = 1 AND last_seen >= ? ${demo ? '' : "AND promoteur_id NOT LIKE 'demo-%'"} ORDER BY id`).all(limite);
  const index = new Map(programmes.map((p, i) => [p.id, i]));
  const lots = d.prepare(`SELECT l.* FROM lots l JOIN programmes p ON p.id = l.programme_id WHERE l.actif = 1 AND p.actif = 1 AND l.last_seen >= ? ${demo ? '' : "AND p.promoteur_id NOT LIKE 'demo-%'"} ORDER BY l.id`).all(limite);
  const noms = Object.fromEntries(PROMOTEURS.map(p => [p.id, p.nom]));
  if (demo) Object.assign(noms, PROMOTEURS_DEMO);
  return {
    version: 1,
    maj: new Date().toISOString(),
    promoteurs: noms,
    programmes: programmes.map(p => [p.id, p.promoteur_id, p.nom, p.url, p.ville, p.code_postal, p.code_insee, p.departement, p.zone, p.lat, p.lng, imagesDe(p), p.livraison]),
    lots: lots.filter(l => index.has(l.programme_id) && dansPerimetre({ typologie: l.typologie, pieces: l.pieces, surface: l.surface }, l.prix_ttc20)).map(l => [l.id, index.get(l.programme_id), l.ref, l.typologie, l.pieces, l.surface, l.annexes, l.etage, l.prix_affiche, l.tva_affichee, l.type_prix, l.url])
  };
}

function rapport() {
  const d = ouvrir();
  const promoteurs = PROMOTEURS.map(p => {
    const c = d.prepare('SELECT * FROM collectes WHERE promoteur_id = ? ORDER BY id DESC LIMIT 1').get(p.id);
    return c ? { promoteur: p.id, statut: c.statut, pages: c.pages, programmes: c.programmes, lots: c.lots, erreurs: c.erreurs, message: c.message, debut: c.debut, fin: c.fin } : { promoteur: p.id, statut: 'jamais', pages: 0 };
  });
  return { date: new Date().toISOString(), promoteurs };
}

async function publier({ demo = false, forcer = false } = {}) {
  const offre = construire({ demo });
  const m = magasin('offre');
  const precedente = await m.lire('courante');
  const avant = precedente?.lots?.length || 0, apres = offre.lots.length;
  console.log(`Offre : ${offre.programmes.length} programmes, ${apres} lots (publication précédente : ${avant} lots).`);
  if (avant >= 50 && apres < avant * (1 - SEUIL_BAISSE) && !forcer) {
    console.error(`Publication bloquée : l'offre passerait de ${avant} à ${apres} lots (baisse de plus de ${SEUIL_BAISSE * 100} %). Vérifiez la collecte, puis relancez avec --forcer si la baisse est réelle.`);
    await m.ecrire('rapport', { ...rapport(), bloque: { avant, apres } });
    return { publie: false, avant, apres };
  }
  if (precedente) await m.ecrire('precedente', precedente);
  await m.ecrire('courante', offre);
  await m.ecrire('rapport', rapport());
  console.log('Offre publiée.');
  return { publie: true, avant, apres };
}

if (require.main === module) {
  const args = new Set(process.argv.slice(2));
  publier({ demo: args.has('--avec-demo'), forcer: args.has('--forcer') })
    .then(r => process.exit(r.publie ? 0 : 2))
    .catch(e => { console.error(e); process.exit(1); });
}

module.exports = { construire, rapport, publier };
