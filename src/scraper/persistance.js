'use strict';
/* Normalisation (prix en TVA cible, zonage) et enregistrement des programmes et des lots */
const crypto = require('crypto');
const { ouvrir, maintenant } = require('../db');
const { resoudreCommune, departementDepuisCP } = require('../lib/geo');
const { normaliserPrix, H } = require('../engine/jeanbrun2027');
const { FRAICHEUR_JOURS } = require('../../config/collecte');

const hash = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 16);

/* Valeurs acceptées par SQLite : les objets extraits des pages (adresse JSON-LD, etc.) sont ramenés à du texte */
function scalaire(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string') return v.trim().slice(0, 500) || null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Array.isArray(v)) return scalaire(v.map(scalaire).filter(Boolean).join(', '));
  if (typeof v === 'object') {
    const a = [v.streetAddress, v.postalCode, v.addressLocality].filter(x => typeof x === 'string' && x.trim());
    if (a.length) return a.join(' ').slice(0, 500);
    if (typeof v.name === 'string') return v.name.slice(0, 500);
    return null;
  }
  return String(v).slice(0, 500);
}
const nettoyer = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, scalaire(v)]));

function enregistrerProgramme(promoteurId, p, quand = maintenant(), { perspectives = true } = {}) {
  const d = ouvrir();
  const commune = resoudreCommune({ codeInsee: p.codeInsee, codePostal: p.codePostal, ville: p.ville, departement: p.departementIndice });
  const id = hash(p.url);
  const ligne = {
    id, promoteur_id: promoteurId, nom: p.nom, url: p.url,
    ville: commune ? commune.nom : p.ville, code_postal: p.codePostal || null,
    code_insee: commune ? commune.code_insee : null,
    departement: commune ? commune.departement : (departementDepuisCP(p.codePostal) || p.departementIndice || null),
    zone: commune ? commune.zone : null, adresse: p.adresse || null,
    lat: p.lat || (commune && commune.lat) || null, lng: p.lng || (commune && commune.lng) || null,
    image: perspectives ? (p.image || null) : null, images: perspectives && p.images && p.images.length ? JSON.stringify(p.images.slice(0, 8)) : null, livraison: p.livraison || null, nb_logements: p.nbLogements || null, accession: p.accession ? 1 : 0, quand
  };
  d.prepare(`INSERT INTO programmes (id, promoteur_id, nom, url, ville, code_postal, code_insee, departement, zone, adresse, lat, lng, image, images, livraison, nb_logements, accession, first_seen, last_seen, actif)
    VALUES (:id, :promoteur_id, :nom, :url, :ville, :code_postal, :code_insee, :departement, :zone, :adresse, :lat, :lng, :image, :images, :livraison, :nb_logements, :accession, :quand, :quand, 1)
    ON CONFLICT(id) DO UPDATE SET nom=excluded.nom, ville=excluded.ville, code_postal=excluded.code_postal, code_insee=excluded.code_insee,
      departement=excluded.departement, zone=excluded.zone, adresse=excluded.adresse, lat=excluded.lat, lng=excluded.lng,
      image=COALESCE(excluded.image, programmes.image), images=COALESCE(excluded.images, programmes.images), livraison=COALESCE(excluded.livraison, programmes.livraison),
      nb_logements=COALESCE(excluded.nb_logements, programmes.nb_logements), accession=excluded.accession, last_seen=excluded.last_seen, actif=1`).run(nettoyer(ligne));
  // promoteur qui ne souhaite pas voir ses visuels repris : on efface ceux déjà enregistrés
  if (!perspectives) d.prepare('UPDATE programmes SET image = NULL, images = NULL WHERE id = ?').run(id);
  return { ...ligne, accession: !!ligne.accession };
}

/* Contrôles de vraisemblance : un lot aberrant est écarté plutôt que proposé à un prospect */
function lotValide(l) {
  if (!(l.surface >= 9 && l.surface <= 250)) return 'surface hors bornes';
  if (!(l.prixAffiche >= 40000 && l.prixAffiche <= 5e6)) return 'prix hors bornes';
  const m2 = l.prixAffiche / l.surface;
  if (m2 < 1500 || m2 > 30000) return `prix au m² invraisemblable (${Math.round(m2)} €/m²)`;
  return null;
}

/* Programmes réservés à la résidence principale (BRS, PSLA, accession sociale ou à prix maîtrisé) : hors investissement locatif */
const MOTIF_ACCESSION = /(^|[^a-z])(brs|psla)([^a-z]|$)|bail[- ]r[ée]el[- ](et[- ])?solidaire|accession[- ](sociale|aid[ée]e|ma[iî]tris[ée]e)|prix[- ]ma[iî]tris/i;
// p.accession : signalé par un lecteur dédié qui a trouvé la mention dans la description du programme
function programmeAccession(p, url = '') { return p.accession === true || MOTIF_ACCESSION.test(`${url} ${p.nom || ''} ${p.url || ''}`); }

/* TVA à 5,5 % ou 7 % : taux réservés à la résidence principale (BRS, PSLA, accession sociale ou en QPV) */
const tvaReduiteOccupant = t => +t > 0 && +t < 0.1;

/* Périmètre de l'offre (config/hypotheses.js) : nombre de pièces et prix TTC à TVA 20 % */
function dansPerimetre(lot, prixTTC20, hyp = H) {
  const p = hyp.perimetre;
  if (!p) return true;
  const typo = String(lot.typologie || '').toUpperCase();
  const pieces = lot.pieces != null ? +lot.pieces : /STUDIO/.test(typo) ? 1 : (typo.match(/T\s*(\d)/) || [])[1] != null ? +typo.match(/T\s*(\d)/)[1] : null;
  if (pieces != null && pieces > p.piecesMax) return false;
  if (pieces == null && +lot.surface > 80) return false; // typologie inconnue : au-delà de 80 m², c'est au moins un T4
  return !(p.prixMaxTTC && prixTTC20 > p.prixMaxTTC + 0.5);
}

function enregistrerLots(programme, lots, quand = maintenant()) {
  const d = ouvrir();
  let ok = 0, tous = 0, horsPerimetre = 0; const rejets = [];
  const st = d.prepare(`INSERT INTO lots (id, programme_id, ref, typologie, pieces, surface, annexes, etage, prix_affiche, tva_affichee, type_prix, prix_ht, prix_ttc20, prix_cible, prix_precedent, url, prix_reduit, tva_reduite, occupant, perimetre, nature, first_seen, last_seen, actif)
    VALUES (:id, :programme_id, :ref, :typologie, :pieces, :surface, :annexes, :etage, :prix_affiche, :tva_affichee, :type_prix, :prix_ht, :prix_ttc20, :prix_cible, NULL, :url, :prix_reduit, :tva_reduite, :occupant, :perimetre, :nature, :quand, :quand, 1)
    ON CONFLICT(id) DO UPDATE SET typologie=excluded.typologie, pieces=excluded.pieces, surface=excluded.surface, annexes=excluded.annexes, etage=excluded.etage,
      prix_precedent=CASE WHEN lots.prix_affiche <> excluded.prix_affiche THEN lots.prix_affiche ELSE lots.prix_precedent END,
      prix_affiche=excluded.prix_affiche, tva_affichee=excluded.tva_affichee, type_prix=excluded.type_prix,
      prix_ht=excluded.prix_ht, prix_ttc20=excluded.prix_ttc20, prix_cible=excluded.prix_cible, url=COALESCE(excluded.url, lots.url), prix_reduit=excluded.prix_reduit, tva_reduite=excluded.tva_reduite, occupant=excluded.occupant, perimetre=excluded.perimetre, nature=excluded.nature, last_seen=excluded.last_seen, actif=1`);
  for (const l of lots) {
    const motif = lotValide(l);
    if (motif) { rejets.push({ lot: l, motif }); continue; }
    const p = normaliserPrix(l.prixAffiche, l.tvaAffichee, H);
    // hors périmètre Jeanbrun (typologie, prix) ou réservé à l'occupant : gardé pour le site résidence principale,
    // écarté de l'offre Jeanbrun à l'export
    const maison = l.nature === 'maison';
    const perimetre = dansPerimetre(l, p.ttc20) && !l.occupant && !programme.accession && !maison;
    if (!perimetre) horsPerimetre++; else ok++;
    tous++;
    const id = hash(programme.id + '|' + (l.ref ? `ref:${l.ref}` : `${l.typologie}|${l.surface}|${l.etage}|${l.typePrix}`));
    st.run(nettoyer({
      id, programme_id: programme.id, ref: l.ref, typologie: l.typologie, pieces: l.pieces, surface: l.surface, annexes: l.annexes,
      etage: l.etage, prix_affiche: l.prixAffiche, tva_affichee: p.tvaSource, type_prix: l.typePrix || 'lot',
      prix_ht: Math.round(p.ht), prix_ttc20: Math.round(p.ttc20), prix_cible: Math.round(p.cible), url: l.url,
      prix_reduit: l.prixReduit || null, tva_reduite: l.tvaReduite || null, occupant: l.occupant ? 1 : 0, perimetre: perimetre ? 1 : 0, nature: maison ? 'maison' : 'appartement', quand
    }));
  }
  // lots du programme absents de cette collecte : retirés de l'offre (vendus ou retirés par le promoteur)
  d.prepare('UPDATE lots SET actif = 0 WHERE programme_id = ? AND last_seen < ?').run(programme.id, quand);
  return { ok, tous, rejets, horsPerimetre };
}

/* Fin de collecte d'un promoteur : programmes non revus depuis N jours (FRAICHEUR_JOURS, config/collecte.js) → inactifs */
function retirerProgrammesAbsents(promoteurId, jours = FRAICHEUR_JOURS, { avant = null } = {}) {
  const d = ouvrir();
  // avant : date de début de la collecte, pour retirer tout ce qu'elle n'a pas revu
  const limite = avant || new Date(Date.now() - jours * 864e5).toISOString();
  const r = d.prepare('UPDATE programmes SET actif = 0 WHERE promoteur_id = ? AND last_seen < ? AND actif = 1').run(promoteurId, limite);
  d.prepare('UPDATE lots SET actif = 0 WHERE programme_id IN (SELECT id FROM programmes WHERE actif = 0)').run();
  return r.changes;
}

module.exports = { enregistrerProgramme, enregistrerLots, retirerProgrammesAbsents, lotValide, hash, dansPerimetre, programmeAccession, tvaReduiteOccupant };
