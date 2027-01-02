'use strict';
/*
 * Offre courante : produite par la collecte (GitHub Actions, tous les trois jours) et publiée dans Netlify Blobs
 * (magasin « offre », clé « courante »). Format compact pour limiter la taille :
 *   { version, maj, promoteurs: { id: nom },
 *     programmes: [[id, promoteurId, nom, url, ville, cp, insee, dep, zone, lat, lng, images[], livraison, vu, grille]],
 *     (grille : date de la grille de prix pour un promoteur alimenté par une grille, sinon null)
 *     lots: [[id, indexProgramme, ref, typologie, pieces, surface, annexes, etage, prix, tva, typePrix, url]] }
 * Les fonctions gardent l'offre dépliée en mémoire quelques minutes.
 */
const { magasin } = require('./stockage');
const J = require('../engine/jeanbrun2027');
const { codePostalProgramme } = require('./corrections-offre');

const DUREE_CACHE_MS = 5 * 60 * 1000;
let enCache = null, chargeLe = 0;

function deplier(brut) {
  const programmes = (brut.programmes || []).map(p => ({
    id: p[0], promoteur_id: p[1], programme: p[2], programme_url: p[3], ville: p[4], code_postal: p[5], code_insee: p[6],
    departement: p[7], zone: p[8], lat: p[9], lng: p[10], images: p[11] || [], image: (p[11] || [])[0] || null, livraison: p[12],
    grille: p[14] || null
  }));
  // corrections de la collecte (code postal du siège du promoteur au lieu de celui du programme)
  for (const p of programmes) p.code_postal = codePostalProgramme(p);
  const lots = (brut.lots || []).map(l => {
    const p = programmes[l[1]];
    const prix = J.normaliserPrix(l[8], l[9]);
    return {
      id: l[0], programme_id: p.id, ref: l[2], typologie: l[3], pieces: l[4], surface: l[5], annexes: l[6], etage: l[7],
      prix_affiche: l[8], tva_affichee: l[9], type_prix: l[10] || 'lot', lot_url: l[11] || null,
      prix_ttc20: Math.round(prix.ttc20), prix_cible: Math.round(prix.cible),
      programme: p.programme, programme_url: p.programme_url, ville: p.ville, code_postal: p.code_postal, departement: p.departement,
      zone: p.zone, lat: p.lat, lng: p.lng, image: p.image, images: p.images, livraison: p.livraison, grille: p.grille, promoteur_id: p.promoteur_id, code_insee: p.code_insee
    };
  });
  const parId = new Map(lots.map(l => [l.id, l]));
  // lieux proposés à l'autocomplétion : communes et départements où il y a une offre
  const communes = new Map();
  for (const p of programmes) {
    if (!p.code_insee) continue;
    const c = communes.get(p.code_insee) || { insee: p.code_insee, nom: p.ville, departement: p.departement, lat: 0, lng: 0, n: 0, programmes: 0 };
    if (p.lat != null) { c.lat += p.lat; c.lng += p.lng; c.n++; }
    c.programmes++;
    communes.set(p.code_insee, c);
  }
  for (const c of communes.values()) { if (c.n) { c.lat /= c.n; c.lng /= c.n; } else { c.lat = c.lng = null; } }
  return { maj: brut.maj || null, promoteurs: brut.promoteurs || {}, programmes, lots, parId, communes };
}

async function chargerOffre({ forcer = false } = {}) {
  if (!forcer && enCache && Date.now() - chargeLe < DUREE_CACHE_MS) return enCache;
  const brut = await magasin('offre').lire('courante');
  enCache = deplier(brut || {});
  chargeLe = Date.now();
  return enCache;
}
function viderCache() { enCache = null; }

function haversineKm(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function candidats(offre, localisation = { type: 'france' }, hyp = J.H) {
  const zones = new Set(hyp.zonesEligibles);
  let lots = offre.lots.filter(l => zones.has(l.zone));
  if (localisation.type === 'departement' && localisation.code) lots = lots.filter(l => l.departement === String(localisation.code));
  if (localisation.type === 'commune' && localisation.insee) {
    const c = offre.communes.get(String(localisation.insee));
    const rayon = Math.min(60, Math.max(5, +localisation.rayonKm || 20));
    if (c && c.lat != null) lots = lots.filter(l => l.code_insee === c.insee || (l.lat != null && haversineKm(c, l) <= rayon));
    else lots = lots.filter(l => l.code_insee === String(localisation.insee));
  }
  return lots;
}

const lotsParIds = (offre, ids) => ids.map(id => offre.parId.get(id)).filter(Boolean);

module.exports = { chargerOffre, viderCache, deplier, candidats, lotsParIds, haversineKm };
