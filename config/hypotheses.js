/*
 * Hypothèses de calcul du site Jeanbrun2027.com
 * ------------------------------------------------
 * Tout ce qui dépend du texte final de la loi de finances 2027 est ici, et seulement ici.
 *
 * État au 11 décembre 2026 : le gouvernement a proposé une TVA à 10 % pour les logements Jeanbrun
 * acquis en VEFA en 2027-2028 (catégorie « logements locatifs Relance ») ; le Sénat a voté 5,5 %
 * et relevé de 10 % les plafonds de loyer intermédiaire. Le texte repasse à l'Assemblée nationale.
 * → Si le taux final est 5,5 %, remplacer tva: 0.10 par tva: 0.055 (le moteur gère les deux).
 */
module.exports = {
  libelle: 'Jeanbrun 2027',
  sousTitre: 'TVA à 10 %, loyer intermédiaire majoré de 10 %, engagement de 9 ans',

  // Taux de TVA appliqué au prix HT publié par le promoteur (prix TTC 20 % / 1,2 × (1 + tva))
  tva: 0.10,

  // Niveau de loyer du simulateur : 'inter10' = plafond intermédiaire LLI + 10 % (taux d'amortissement légal 3,5 %)
  niveau: 'inter10',

  // Plafond annuel de l'amortissement déductible, en € (le simulateur v10.7 applique 8 000 € au niveau intermédiaire).
  // null = plafond légal du simulateur.
  plafondAmortissement: 10000,

  // Revente : les amortissements déduits ne sont pas réintégrés dans le calcul de la plus-value
  // (true = réintégration, comme le simulateur v10.7 par défaut).
  plusValue: { reintegrerAmortissements: false },

  // Durée de détention (et d'engagement) simulée
  detention: 9,

  // Périmètre de l'offre collectée : studios, T1, T2 et T3, jusqu'à 300 000 € TTC (prix à TVA 20 %, celui que publient les promoteurs).
  // Les autres lots ne sont ni enregistrés ni proposés.
  perimetre: { piecesMax: 3, prixMaxTTC: 300000 },

  // Zones éligibles. Le Jeanbrun s'applique sur tout le territoire ; si la loi 2027 réserve la TVA réduite
  // aux zones tendues, restreindre ici (ex. ['Abis', 'A', 'B1']).
  zonesEligibles: ['Abis', 'A', 'B1', 'B2', 'C'],

  // Financement retenu pour la simulation et le contrôle bancaire
  financement: {
    taux: 3.4,               // % — taux nominal du crédit (valeur par défaut du simulateur v10.7)
    duree: 25,               // ans
    assuranceHCSF: 0.30,     // % par an du capital, utilisée UNIQUEMENT pour le taux d'endettement
    endettementMax: 0.35,    // norme HCSF
    partLoyersRetenue: 0.70, // part des loyers retenue par les banques
    effortInclutAssurance: false // false = effort identique au simulateur (hors assurance emprunteur)
  },

  // Charges estimées par lot (valeurs du simulateur ramenées au m² : 900 €/an de TF et 750 €/an de charges pour 50 m²)
  charges: {
    taxeFonciereParM2: 18,   // €/m² habitable/an
    chargesParM2: 15,        // €/m² habitable/an, non récupérables (copropriété, assurance PNO)
    gestionPct: 10,          // % des loyers
    indexation: 1,           // % par an (loyers et charges)
    valorisation: 1,         // % par an (valeur de revente, sur le prix TVA 20 %)
    forfaitTravaux: true,    // forfait de 15 % à la revente (après 5 ans)
    fraisNotaireOfferts: false,
    annexesParDefaut: 0      // m² d'annexes quand le promoteur ne les publie pas
  },

  // Passage de la rémunération nette annuelle (avant impôt) au revenu net imposable :
  // net imposable ≈ net × 1,035 (CSG non déductible et CRDS), puis abattement de 10 % → ≈ 0,93
  revenus: { coefNetVersImposable: 0.93 },

  // Sélection des lots présentés au prospect
  selection: {
    effortMax: 490,        // plafond de la recherche, en € par mois : aucun lot au-delà n'est proposé
    effortParDefaut: 250,  // valeur proposée dans le formulaire (avec couple, 1 enfant, 75 000 € de revenus, 5 000 € d'apport : public/index.html)
    nombreAffiche: 20,     // lots affichés d'emblée ; le prospect peut en afficher 20 de plus à chaque clic
    maxResultats: 80,      // lots renvoyés par recherche au plus
    maxParProgramme: 3,    // pour varier la liste quand un programme compte beaucoup de lots proches
    maxEtude: 6,           // appartements au plus dans l'étude détaillée
    maxSimulations: 4000   // garde-fou de performance
  }
};
