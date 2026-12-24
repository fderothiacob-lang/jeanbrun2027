'use strict';
/* Lecture des lots candidats dans la base SQLite de collecte (robot, tests, démonstration) */
const J = require('./jeanbrun2027');
const { ouvrir } = require('../db');
const { haversineKm, communeParCode } = require('../lib/geo');

const COLONNES = `l.id, l.programme_id, l.ref, l.typologie, l.pieces, l.surface, l.annexes, l.etage, l.prix_affiche, l.tva_affichee,
      l.type_prix, l.prix_ttc20, l.prix_cible, l.url AS lot_url,
      p.nom AS programme, p.url AS programme_url, p.ville, p.code_postal, p.departement, p.zone, p.lat, p.lng, p.image, p.images, p.livraison, p.promoteur_id`;

function chargerCandidats(localisation = { type: 'france' }, hyp = J.H) {
  const d = ouvrir();
  const zones = hyp.zonesEligibles.map(() => '?').join(',');
  let sql = `SELECT ${COLONNES} FROM lots l JOIN programmes p ON p.id = l.programme_id
    WHERE l.actif = 1 AND p.actif = 1 AND l.perimetre = 1 AND p.accession = 0 AND p.zone IN (${zones})`;
  const params = [...hyp.zonesEligibles];
  if (localisation.type === 'departement' && localisation.code) { sql += ' AND p.departement = ?'; params.push(String(localisation.code)); }
  let lots = d.prepare(sql).all(...params).map(r => ({ ...r }));
  if (localisation.type === 'commune' && localisation.insee) {
    const c = communeParCode(localisation.insee);
    const rayon = Math.min(60, Math.max(5, +localisation.rayonKm || 20));
    if (c && c.lat != null) lots = lots.filter(l => l.lat != null && haversineKm(c, l) <= rayon);
    else if (c) lots = lots.filter(l => l.departement === c.departement);
  }
  return lots;
}

/* Lots d'une recherche passée, actifs ou non (pour l'étude détaillée et le dossier du conseiller) */
function chargerLotsParIds(ids) {
  if (!ids.length) return [];
  const rows = ouvrir().prepare(`SELECT ${COLONNES} FROM lots l JOIN programmes p ON p.id = l.programme_id WHERE l.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  const parId = new Map(rows.map(r => [r.id, { ...r }]));
  return ids.map(id => parId.get(id)).filter(Boolean);
}

module.exports = { chargerCandidats, chargerLotsParIds, COLONNES };
