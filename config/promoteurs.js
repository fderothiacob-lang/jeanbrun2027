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
 *
 * `flux: { validiteJours }` : offre lue dans une grille de prix déposée dans l'administration du site, ou dans un
 * flux dont l'adresse est dans le secret GitHub FLUX_URLS (src/scraper/flux.js), et non sur le site du promoteur.
 * `reessai: 'lundi'` : site retenté chaque lundi (une seule fois, sans insister) tant qu'aucune grille n'est disponible.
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
  // Liste de lancement (décembre 2026). candidats : adresses à essayer lors du diagnostic quand le site n'est pas certain.
  { id: 'nexity', nom: 'Nexity', site: 'https://www.nexity.fr', collecte: false, motif: 'refus du robot (HTTP 403)' },
  { id: 'cogedim', nom: 'Cogedim', site: 'https://www.cogedim.com', sitemap: false, maxListes: 500, listes: ['https://www.cogedim.com/ile-de-france/', 'https://www.cogedim.com/auvergne-rhone-alpes/', 'https://www.cogedim.com/bourgogne-franche-comte/', 'https://www.cogedim.com/bretagne/', 'https://www.cogedim.com/centre-val-de-loire/', 'https://www.cogedim.com/grand-est/', 'https://www.cogedim.com/hauts-de-france/', 'https://www.cogedim.com/normandie/', 'https://www.cogedim.com/nouvelle-aquitaine/', 'https://www.cogedim.com/occitanie/', 'https://www.cogedim.com/pays-de-la-loire/', 'https://www.cogedim.com/provence-alpes-cote-d-azur/'], suivre: '^/(ile-de-france|auvergne-rhone-alpes|bourgogne-franche-comte|bretagne|centre-val-de-loire|grand-est|hauts-de-france|normandie|nouvelle-aquitaine|occitanie|pays-de-la-loire|provence-alpes-cote-d-azur)/[a-z0-9-]+-(\\d{2}|2a|2b)/([a-z0-9-]+/)?$', motifProgramme: '^/(ile-de-france|auvergne-rhone-alpes|bourgogne-franche-comte|bretagne|centre-val-de-loire|grand-est|hauts-de-france|normandie|nouvelle-aquitaine|occitanie|pays-de-la-loire|provence-alpes-cote-d-azur)/.+-\\d{3,6}-\\d{2,6}\\.html$' }, // régions → départements → villes → fiches (lots lus dans le JSON-LD)
  { id: 'bouygues-immobilier', nom: 'Bouygues Immobilier', site: 'https://www.bouygues-immobilier.com', delaiMs: 6000, maxProgrammes: 150, motifProgramme: '^/programme-neuf-[^/]+/ref/\\d+/?$', collecte: false, motif: 'le site coupe nos connexions depuis le 15/12/2026 : nouvel essai dans quelques jours, plus lentement' },
  { id: 'procivis', nom: 'Procivis', site: 'https://www.procivis.fr', motifProgramme: '^/acheter/programmes-neuf/[^/]+/[^/]+/[^/]+/[a-z0-9]+/[a-z0-9]+/?$', cleProgramme: '^/acheter/programmes-neuf/[^/]+/[^/]+/[^/]+/([a-z0-9]+)/' }, // une page par lot : une seule par programme
  { id: 'icade', nom: 'Icade', site: 'https://www.icade-immobilier.com', motifProgramme: '^/programmes-immobiliers?-neufs?-[^/]+/[^/]+,p\\d+/?$' }, // lecteur dédié (cartes .block-lot)
  { id: 'kaufman-broad', nom: 'Kaufman & Broad', site: 'https://www.kaufmanbroad.fr', collecte: false, motif: 'refus du robot (HTTP 403)' },
  { id: 'les-nouveaux-constructeurs', nom: 'Les Nouveaux Constructeurs', site: 'https://www.lnc.fr', candidats: ['https://www.lnc.fr', 'https://lnc.fr', 'https://www.lesnouveauxconstructeurs.fr'], collecte: false, motif: 'le site ne répond pas à nos serveurs de collecte (délai dépassé)', flux: { validiteJours: 15 }, reessai: 'lundi' }, // offre par grille de prix ou flux fourni par LNC ; site retenté le lundi tant qu'il n'y en a pas
  { id: 'marignan', nom: 'Marignan', site: 'https://www.marignan-immobilier.com', motifProgramme: '^/habiter/programmes-neufs/[^/]+-\\d{5}/?$' },
  { id: 'vinci-immobilier', nom: 'Vinci Immobilier', lecteurSeul: true, site: 'https://www.vinci-immobilier.com', motifProgramme: '^/trouver-son-logement/[^/]+-\\d+/?$' },
  { id: 'bnp-paribas-immobilier', nom: 'BNP Paribas Immobilier', site: 'https://logement.bnpparibas.fr', sitemap: false, listes: ['https://logement.bnpparibas.fr/logement-neuf?page=0', 'https://logement.bnpparibas.fr/'], motifProgramme: '^/logement-neuf/(?:[a-z-]+/[a-z0-9-]+-\\d{2,3}/[a-z0-9-]+-\\d{5}/)?(?!region-|politique|cookies|nos-partenaires|index-parite|conditions|bareme|mentions|plan-du-site|recherche|ile-de-france|auvergne-rhone-alpes|bourgogne-franche-comte|bretagne|centre-val-de-loire|grand-est|hauts-de-france|normandie|nouvelle-aquitaine|occitanie|pays-de-la-loire|provence-alpes-cote-d-azur)[a-z0-9-]+/?$' }, // plan du site périmé (404) : pages liste seulement
  { id: 'adim', nom: 'Adim', site: 'https://www.adim.fr', collecte: false, motif: 'vente en bloc aux professionnels, pas de lots à vendre aux particuliers sur son site' },
  { id: 'pichet', nom: 'Pichet', site: 'https://www.pichet.fr', motifProgramme: '^/programme-neuf/programme-(immobilier-)?neuf-[^/]+/?$' },
  { id: 'linkcity', nom: 'Linkcity', site: 'https://www.linkcity.com', collecte: false, motif: 'site vitrine de projets, sans lots ni prix' },
  { id: 'eiffage-immobilier', nom: 'Eiffage Immobilier', site: 'https://www.eiffage-immobilier.fr', motifProgramme: '^/logement-neuf-[^/]+/?$' },
  { id: 'credit-agricole-immobilier', nom: 'Crédit Agricole Immobilier', site: 'https://www.ca-immobilier.fr', sitemap: false, motifProgramme: '^/programmes/achat-neuf/[^/]+/[^/]+/?$', listes: ['https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r11/Ile-de-france', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r24/Centre-val-de-loire', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r27/Bourgogne-franche-comte', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r28/Normandie', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r32/Hauts-de-france', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r44/Grand-est', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r52/Pays-de-la-loire', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r53/Bretagne', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r75/Nouvelle-aquitaine', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r76/Occitanie', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r84/Auvergne-rhone-alpes', 'https://www.ca-immobilier.fr/achat/achat-neuf/appartement/r93/Provence-alpes-cote-d-azur'] },
  { id: 'emerige', nom: 'Emerige', site: 'https://www.emerige.com', motifProgramme: '^/[a-z-]+/\\d{2,3}/[^/]+/[^/]+/?$' },
  { id: 'sogeprom', nom: 'Sogeprom', site: 'https://www.sogeprom.fr', listes: ['https://www.sogeprom.fr/residences/'], motifProgramme: '^/residences/[^/]+/[^/]+/?$' },
  { id: 'demathieu-bard-immobilier', nom: 'Demathieu Bard Immobilier', site: 'https://demathieu-bard-immobilier.com', listes: ['https://demathieu-bard-immobilier.com/nos-programmes/'], motifProgramme: '^/programme/[^/]+/?$' },
  { id: 'ga-smart-building', nom: 'GA Smart Building', site: 'https://www.ga-smartbuilding.com', collecte: false, motif: 'connexion refusée par le site, activité surtout tertiaire', candidats: ['https://www.ga-smartbuilding.com', 'https://www.groupe-ga.com'] },
  // hors de la liste de lancement
  { id: 'ogic', nom: 'Ogic', site: 'https://www.ogic.fr', actif: false },
  { id: 'promogim', nom: 'Promogim', site: 'https://www.promogim.fr', actif: false },
  { id: 'quartus', nom: 'Quartus', site: 'https://www.quartus-residentiel.fr', actif: false }
  // Pour ajouter un promoteur : { id: 'mon-id', nom: 'Nom affiché', site: 'https://…' }, puis lancer son diagnostic.
].map(p => ({ ...DEFAUTS, ...p }));

module.exports = { PROMOTEURS, DEFAUTS };
