'use strict';
/* Identité du site « Le prêt immobilier en clair » (simulation de prêt immobilier et demandes de rappel), partagée par la construction
 * du site, les actualités (scripts/articles.js) et le service des demandes (src/plateforme/demandes.js).
 * Adresse publique : variable PRET_URL, à fixer quand le nom de domaine sera choisi. */
module.exports = {
  cle: 'pret-en-clair',
  nom: 'Le prêt immobilier en clair',
  sous: 'Capacité d\'emprunt et mensualités',
  url: (process.env.PRET_URL || 'https://www.pret-en-clair.fr').replace(/\/$/, ''),
  // adresse du site sur Netlify, admise par le service des demandes tant que le nom de domaine n'est pas branché
  netlify: ['https://lepret-immobilier-en-clair.netlify.app'],
  api: (process.env.PRET_API || 'https://www.jeanbrun-relance.fr').replace(/\/$/, ''),
  theme: '#4F3FD1',
  galaxie: [
    [require('../tout-le-neuf/site').url + '/', 'Tout le neuf', 'Tous les logements neufs en vente chez les promoteurs, relevés tous les trois jours.'],
    ['https://www.primoaccedant.com/', 'Mon premier appartement neuf', 'Primo-accédant : votre PTZ, votre budget et les logements neufs que vous pouvez financer.'],
    ['https://www.jeanbrun-relance.fr/', 'Jeanbrun Relance', 'Investir dans le neuf avec la TVA à 10 % : l\'effort d\'épargne de chaque appartement.'],
    ['https://www.lmnp-locationnue.fr/', 'Meublé ou nu', 'Location meublée ou location nue : le comparateur chiffré avec les règles 2027.']
  ]
};
