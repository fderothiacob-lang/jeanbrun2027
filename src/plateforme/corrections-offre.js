/* Corrections de l'offre des promoteurs, appliquées au chargement de l'offre (src/plateforme/offre.js, deplier).
   Assemblé dans netlify/lib/api.cjs par scripts/construire-fonctions.js.

   Code postal : la collecte BNP Paribas Immobilier reprenait le code postal du siège du promoteur
   (92650 Boulogne-Billancourt Cedex, données structurées de la page) pour 53 programmes au lieu de celui de l'adresse du programme.
   Codes postaux relevés le 16 décembre 2026 dans la rubrique « L'adresse » de chaque page programme.
   La commune, le code INSEE, le département et les coordonnées de ces programmes étaient déjà justes. */
"use strict";

const CODES_POSTAUX = {
  "https://logement.bnpparibas.fr/logement-neuf/constellation": "74100", // Constellation, Ambilly
  "https://logement.bnpparibas.fr/logement-neuf/naos": "74100", // Naos, Ambilly
  "https://logement.bnpparibas.fr/logement-neuf/infinity": "93300", // Infinity, Aubervilliers
  "https://logement.bnpparibas.fr/logement-neuf/brazza-lib": "33100", // Brazza Lib, Bordeaux
  "https://logement.bnpparibas.fr/logement-neuf/estuaire": "33100", // Estuaire, Bordeaux
  "https://logement.bnpparibas.fr/logement-neuf/tribequa": "33200", // Tribequa, Bordeaux
  "https://logement.bnpparibas.fr/logement-neuf/les-jardins-de-capelle": "33130", // Les Jardins de Capelle, Bègles
  "https://logement.bnpparibas.fr/logement-neuf/belrives": "94600", // Bel'Rives, Choisy-le-Roi
  "https://logement.bnpparibas.fr/logement-neuf/magnetic": "94600", // Magnetic, Choisy-le-Roi
  "https://logement.bnpparibas.fr/logement-neuf/esprit-bastide": "83310", // Esprit Bastide, Cogolin
  "https://logement.bnpparibas.fr/logement-neuf/les-pavillons-de-flore": "69960", // Les Pavillons de Flore, Corbas
  "https://logement.bnpparibas.fr/logement-neuf/lescale": "95240", // L'Escale, Cormeilles-en-Parisis
  "https://logement.bnpparibas.fr/logement-neuf/la-marina": "95240", // La Marina, Cormeilles-en-Parisis
  "https://logement.bnpparibas.fr/logement-neuf/ducea": "21000", // Ducéa, Dijon
  "https://logement.bnpparibas.fr/logement-neuf/horizon-parc": "74210", // Horizon Parc, Doussard
  "https://logement.bnpparibas.fr/logement-neuf/entracte": "69150", // Entracte, Décines-Charpieu
  "https://logement.bnpparibas.fr/logement-neuf/esprit-153": "93150", // Esprit 153, Le Blanc-Mesnil
  "https://logement.bnpparibas.fr/logement-neuf/insula": "59000", // Insula, Lille
  "https://logement.bnpparibas.fr/logement-neuf/cinetik": "69008", // Cinetik, Lyon
  "https://logement.bnpparibas.fr/logement-neuf/le-soho": "69007", // Le Soho, Lyon
  "https://logement.bnpparibas.fr/logement-neuf/resonances": "69007", // Résonances, Lyon
  "https://logement.bnpparibas.fr/logement-neuf/wellcome-neo-7": "69007", // WELLCOME NEO 7, Lyon
  "https://logement.bnpparibas.fr/logement-neuf/wellcome-nest": "69007", // WELLCOME NEST, Lyon
  "https://logement.bnpparibas.fr/logement-neuf/premier-art": "94700", // Premier Art, Maisons-Alfort
  "https://logement.bnpparibas.fr/logement-neuf/hallegria": "69780", // Hallegria, Mions
  "https://logement.bnpparibas.fr/logement-neuf/le-1930": "93360", // Le 1930, Neuilly-Plaisance
  "https://logement.bnpparibas.fr/logement-neuf/la-dolce": "06300", // La Dolce Via, Nice
  "https://logement.bnpparibas.fr/logement-neuf/la-dolce-2": "06300", // La Dolce Via 2, Nice
  "https://logement.bnpparibas.fr/logement-neuf/le-12-park": "75012", // Le 12 Park, Paris
  "https://logement.bnpparibas.fr/logement-neuf/inspiration-1": "69140", // Inspiration 1, Rillieux-la-Pape
  "https://logement.bnpparibas.fr/logement-neuf/nouvelr": "69140", // Nouvel'R, Rillieux-la-Pape
  "https://logement.bnpparibas.fr/logement-neuf/boklair": "93110", // BOKLAIR, Rosny-sous-Bois
  "https://logement.bnpparibas.fr/logement-neuf/lumiflore": "69230", // Lumiflore, Saint-Genis-Laval
  "https://logement.bnpparibas.fr/logement-neuf/valona": "69230", // Valona, Saint-Genis-Laval
  "https://logement.bnpparibas.fr/logement-neuf/le-village-des-rosiers": "93400", // Le village des Rosiers, Saint-Ouen-sur-Seine
  "https://logement.bnpparibas.fr/logement-neuf/axe-vallee": "74200", // Axé Vallée, Thonon-les-Bains
  "https://logement.bnpparibas.fr/logement-neuf/bel-air": "06270", // Bel Air, Villeneuve-Loubet
  "https://logement.bnpparibas.fr/logement-neuf/link": "69100", // Link, Villeurbanne
  "https://logement.bnpparibas.fr/logement-neuf/lumina": "69100", // Lumina, Villeurbanne
  "https://logement.bnpparibas.fr/logement-neuf/envol": "78140", // Envol, Vélizy-Villacoublay
  // Hauts-de-Seine : même erreur, invisible au contrôle par département
  "https://logement.bnpparibas.fr/logement-neuf/green-line": "92220", // Green Line, Bagneux
  "https://logement.bnpparibas.fr/logement-neuf/omathurins-athome": "92220", // O'Mathurins At'Home, Bagneux
  "https://logement.bnpparibas.fr/logement-neuf/bellevie": "92100", // Bellevie, Boulogne-Billancourt
  "https://logement.bnpparibas.fr/logement-neuf/highlife": "92100", // Highlife, Boulogne-Billancourt
  "https://logement.bnpparibas.fr/logement-neuf/highlife-2": "92100", // Highlife 2, Boulogne-Billancourt
  "https://logement.bnpparibas.fr/logement-neuf/63-perrotin": "92320", // 63 Perrotin, Châtillon
  "https://logement.bnpparibas.fr/logement-neuf/panorama-beaurivage-bagatelle": "92140", // Panorama Beaurivage Bagatelle, Clamart
  "https://logement.bnpparibas.fr/logement-neuf/panorama-beaurivage-les-baigneuses": "92140", // Panorama Beaurivage Les Baigneuses, Clamart
  "https://logement.bnpparibas.fr/logement-neuf/panorama-beaurivage-montsouris": "92140", // Panorama Beaurivage Montsouris, Clamart
  "https://logement.bnpparibas.fr/logement-neuf/panorama-beaurivage-tuileries": "92140", // Panorama Beaurivage Tuileries, Clamart
  "https://logement.bnpparibas.fr/logement-neuf/rythmes": "92110", // Rythmes, Clichy-la-Garenne
  "https://logement.bnpparibas.fr/logement-neuf/central-view": "92000", // Central View, Nanterre
  "https://logement.bnpparibas.fr/logement-neuf/origami": "92500", // Origami, Rueil-Malmaison
};

// Code postal du siège de certains promoteurs : jamais celui d'un programme
const SIEGES = { "bnp-paribas-immobilier": "92650" };

const dep2 = (dep) => (dep === "2A" || dep === "2B" ? "20" : String(dep || "").slice(0, 2));
// Code postal cohérent avec le département (97x/98x : 3 chiffres)
function codePostalCoherent(cp, dep) {
  if (!/^\d{5}$/.test(String(cp || "")) || !dep) return true;
  const d = String(dep);
  return d.length === 3 ? String(cp).startsWith(d) : String(cp).startsWith(dep2(d));
}

// Programme déplié { programme_url, promoteur_id, code_postal, departement } → code postal corrigé
function codePostalProgramme(p) {
  const fixe = CODES_POSTAUX[p.programme_url];
  if (fixe) return fixe;
  if (p.promoteur_id && SIEGES[p.promoteur_id] === p.code_postal) return null;
  // code postal d'un autre département (siège du promoteur, par exemple) : on ne l'affiche pas
  return codePostalCoherent(p.code_postal, p.departement) ? p.code_postal : null;
}

module.exports = { CODES_POSTAUX, SIEGES, codePostalCoherent, codePostalProgramme };
