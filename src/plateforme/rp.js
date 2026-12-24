'use strict';
/*
 * Site « résidence principale / primo-accession » (satellite) : offre complète et paramètres de financement.
 *   GET /api/rp/offre        tous les lots collectés, sans restriction de TVA ni de typologie (format compact)
 *   GET /api/rp/parametres   taux, assurance, cautionnement, prêt Action Logement… réglés dans l'administration
 * Lus par la page du satellite depuis un autre domaine : réponses publiques, en lecture seule, avec CORS. La
 * variable RP_ORIGINES (domaines séparés par des virgules) restreint les sites autorisés ; sans elle, tous le sont.
 *
 * Offre : magasin « offre », clé « rp » (publiée par la collecte de la nuit) ; tant qu'elle n'existe pas, l'offre
 * Jeanbrun (clé « courante ») sert de repli.
 * Format : { maj, source, promoteurs: { id: nom },
 *   programmes: [[nom, promoteurId, ville, cp, departement, zone, lat, lng, image, livraison, accession, url]],
 *   lots: [[id, indexProgramme, typologie, pieces, surface, etage, prix, tva, prixReduit, tvaReduite, occupant, url, annexes, maison]] }
 */
const F = require('../engine/primo-accession');
const { magasin } = require('./stockage');
const { codePostalProgramme } = require('./corrections-offre');

const DUREE_CACHE_MS = 5 * 60 * 1000;
let enCache = null, chargeLe = 0;

function compacter(brut, source) {
  const programmes = [], index = new Map();
  (brut.programmes || []).forEach((p, i) => {
    index.set(i, programmes.length);
    const cp = codePostalProgramme({ programme_url: p[3], promoteur_id: p[1], code_postal: p[5], departement: p[7] });
    programmes.push([p[2], p[1], p[4], cp, p[7], p[8], p[9], p[10], (p[11] || [])[0] || null, p[12] || null, p[15] ? 1 : 0, p[3]]);
  });
  const lots = [];
  for (const l of brut.lots || []) {
    if (!index.has(l[1]) || !(+l[8] > 0)) continue;
    lots.push([l[0], index.get(l[1]), l[3] || null, l[4] ?? null, l[5], l[7] ?? null, l[8], l[9], l[12] || null, l[13] || null, l[14] ? 1 : 0, l[11] || null, l[6] || null, l[15] ? 1 : 0]);
  }
  return { maj: brut.maj || null, source, promoteurs: brut.promoteurs || {}, programmes, lots };
}

async function chargerOffreRP({ forcer = false } = {}) {
  if (!forcer && enCache && Date.now() - chargeLe < DUREE_CACHE_MS) return enCache;
  const m = magasin('offre');
  const rp = await m.lire('rp').catch(() => null);
  const brut = rp && rp.lots && rp.lots.length ? rp : await m.lire('courante').catch(() => null);
  enCache = compacter(brut || {}, brut === rp ? 'rp' : 'jeanbrun');
  chargeLe = Date.now();
  return enCache;
}
function viderCacheRP() { enCache = null; }

async function lireParametres() {
  const p = await magasin('reglages').lire('rp').catch(() => null);
  return F.normaliserParametres(p || {});
}
async function ecrireParametres(p) {
  const n = F.normaliserParametres({ ...p, majLe: new Date().toISOString() });
  await magasin('reglages').ecrire('rp', n);
  return n;
}

/* Lot de l'offre résidence principale, au format attendu par la redirection /go (clics comptés) */
async function lotRP(id) {
  const m = magasin('offre');
  const brut = (await m.lire('rp').catch(() => null)) || {};
  const l = (brut.lots || []).find(x => x[0] === id);
  if (!l) return null;
  const p = brut.programmes[l[1]];
  if (!p) return null;
  return {
    id: l[0], programme_id: p[0], promoteur_id: p[1], programme: p[2], programme_url: p[3], ville: p[4], code_postal: p[5],
    ref: l[2], typologie: l[3], surface: l[5], prix_affiche: l[8], tva_affichee: l[9], lot_url: l[11] || null
  };
}

function entetesCORS(req) {
  const origine = req.headers.get('origin');
  const autorisees = String(process.env.RP_ORIGINES || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
  const permis = !autorisees.length ? '*' : origine && autorisees.includes(origine) ? origine : null;
  return permis ? { 'access-control-allow-origin': permis, 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-max-age': '86400', vary: 'Origin' } : { vary: 'Origin' };
}

module.exports = { chargerOffreRP, viderCacheRP, lireParametres, ecrireParametres, lotRP, entetesCORS, compacter };
