/*
 * Promoteurs collectés chaque nuit.
 * ---------------------------------
 * Chaque entrée décrit comment trouver les pages programmes d'un site. Les réglages par défaut
 * (DEFAUTS) conviennent à la plupart des sites : découverte par les sitemaps déclarés dans robots.txt,
 * extraction des lots dans les données JSON de la page, rendu navigateur si nécessaire.
 *
 * CALIBRAGE (à faire une fois par promoteur, puis à chaque refonte de son site) :
 *   npm run scrape:test -- decouvrir <id>          → sitemaps, motifs d'URL les plus fréquents, exemples retenus
 *   npm run scrape:test -- page <id> <url> [--rendu] → ce que l'extracteur trouve sur une page programme
 * puis ajuster `inclure` / `exclure` / `listes` / `rendu` / `selecteurs` ci-dessous.
 *
 * `calibre: false` signale une configuration non encore vérifiée sur le site réel.
 */
const DEFAUTS = {
  actif: true,
  calibre: false,
  // motifs (expressions régulières) des URL de pages programmes, testés sur le chemin de l'URL
  inclure: ['programme', 'residence', 'immobilier-neuf', 'logement-neuf', 'appartement-neuf', 'neuf/'],
  exclure: ['actualit', 'blog', 'conseil', 'guide', 'faq', 'presse', 'recrutement', 'carriere', 'mentions', 'contact',
    'cookies', 'confidentialit', 'investir-', 'simulat', 'glossaire', 'lexique', '\\.(pdf|jpg|png)$', 'plan-du-site', '/tag/', 'page/\\d+$',
    'actu', 'decrypte', 'votre-service', 'comment-', 'pourquoi-', 'residence-secondaire', 'achetez-un-logement-neuf$', '/\\dp-a-'],
  listes: [],            // pages « tous nos programmes » à parcourir si les sitemaps ne suffisent pas
  rendu: 'auto',         // 'auto' : navigateur sans tête si la page statique ne contient aucun lot ; true : toujours ; false : jamais
  selecteurs: null,      // repli HTML : { lot, prix, surface, typologie, etage, ref, lien }
  perspectives: true,    // afficher les perspectives du promoteur (depuis son serveur) ; false = illustration schématique
  maxProgrammes: 400,
  delaiMs: 2500          // pause minimale entre deux requêtes sur le même site
};

const PROMOTEURS = [
  { id: 'nexity', nom: 'Nexity', site: 'https://www.nexity.fr' },
  { id: 'bouygues-immobilier', nom: 'Bouygues Immobilier', site: 'https://www.bouygues-immobilier.com', delaiMs: 4000 }, // réponses 503 à 2,5 s
  { id: 'cogedim', nom: 'Cogedim (Altarea)', site: 'https://www.cogedim.com' },
  { id: 'kaufman-broad', nom: 'Kaufman & Broad', site: 'https://www.kaufmanbroad.fr' },
  { id: 'vinci-immobilier', nom: 'Vinci Immobilier', site: 'https://www.vinci-immobilier.com' },
  { id: 'icade', nom: 'Icade', site: 'https://www.icade-immobilier.com' },
  { id: 'eiffage-immobilier', nom: 'Eiffage Immobilier', site: 'https://www.eiffage-immobilier.fr' },
  { id: 'ogic', nom: 'Ogic', site: 'https://www.ogic.fr' },
  { id: 'pichet', nom: 'Pichet', site: 'https://www.pichet.fr' },
  { id: 'les-nouveaux-constructeurs', nom: 'Les Nouveaux Constructeurs', site: 'https://www.lesnouveauxconstructeurs.fr' },
  { id: 'marignan', nom: 'Marignan', site: 'https://www.marignan-immobilier.com' },
  { id: 'promogim', nom: 'Promogim', site: 'https://www.promogim.fr' },
  { id: 'emerige', nom: 'Emerige', site: 'https://www.emerige.com' },
  { id: 'quartus', nom: 'Quartus', site: 'https://www.quartus-residentiel.fr' }
  // Pour ajouter un promoteur : { id: 'mon-id', nom: 'Nom affiché', site: 'https://…' } puis calibrer.
].map(p => ({ ...DEFAUTS, ...p }));

module.exports = { PROMOTEURS, DEFAUTS };
