'use strict';
/* Identité du site « Tout le neuf », partagée par la construction du site (build.js) et les actualités (scripts/articles.js).
 * Adresse publique : www.mon-appartement-neuf.com (variable NEUF_URL pour en changer). */
module.exports = {
  cle: 'tout-le-neuf',
  nom: 'Tout le neuf',
  sous: 'Tous les logements neufs en vente',
  url: (process.env.NEUF_URL || 'https://www.mon-appartement-neuf.com').replace(/\/$/, ''),
  // adresse du site sur Netlify, admise par le service des demandes
  netlify: ['https://mon-appartement-neufcom.netlify.app'],
  api: (process.env.NEUF_API || 'https://www.jeanbrun-relance.fr').replace(/\/$/, ''),
  theme: '#13594B',
  // les autres sites du réseau, avec le suivi des visites venues de Tout le neuf
  galaxie: [
    ['https://www.jeanbrun-relance.fr/', 'Jeanbrun Relance', 'Investir dans le neuf avec la TVA à 10 % et l\'amortissement Jeanbrun : l\'effort d\'épargne de chaque appartement.'],
    ['https://www.primoaccedant.com/', 'Mon premier appartement neuf', 'Primo-accédant : votre PTZ, votre budget et les logements neufs que vous pouvez financer.'],
    ['https://www.lmnp-locationnue.fr/', 'Meublé ou nu', 'Location meublée ou location nue : le comparateur chiffré avec les règles 2027.']
  ]
};
