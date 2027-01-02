/*
 * Promoteurs collectés tous les trois jours (config/collecte.js).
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

/* Promoteurs du réseau (reseau: true) : sites plus petits, collectés par passages groupés de quelques sites pour que la collecte
   de nuit tienne dans le temps imparti. La répartition ne dépend que de l'identifiant : ajouter un promoteur ne déplace pas
   les autres (ni l'historique de leurs prix, gardé par passage). */
const NB_PASSAGES = 16;
const RESEAU = { maxProgrammes: 120 };
function passageReseau(id) {
  let h = 2166136261;
  for (const c of id) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return `reseau-${String(h % NB_PASSAGES + 1).padStart(2, '0')}`;
}

/* Motifs des promoteurs listés mais non collectés (actif: false) */
const HORS = {
  lmnp: 'location meublée (LMNP, résidences gérées) : hors du dispositif Jeanbrun, qui porte sur la location nue',
  ancien: "réhabilitation de l'ancien (Malraux, monuments historiques, déficit foncier) : hors du simulateur, qui porte sur le neuf",
  nue: 'nue-propriété : hors du dispositif Jeanbrun',
  revente: 'revente de logements déjà livrés : hors du simulateur',
  distributeur: 'commercialisateur ou plateforme pour conseillers : ses lots sont ceux des promoteurs',
  agence: 'agence immobilière sans programme neuf propre en ligne',
  patrimoine: 'gestion de patrimoine ou investissement : pas de lots neufs à vendre en ligne',
  aTrouver: 'site officiel non trouvé, en construction ou homonyme : adresse à compléter puis diagnostic'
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
  // ajoutés à la collecte le 23/12/2026, un passage chacun
  { id: 'ogic', nom: 'Ogic', site: 'https://www.ogic.fr' },
  // Quartus : 38 pages programme dans le plan du site ; lots lus dans le HTML par un lecteur dédié (src/scraper/lecteurs.js)
  { id: 'quartus', nom: 'Quartus', site: 'https://quartus-residentiel.fr', motifProgramme: '^/programme-immobilier-neuf/[^/]+/?$', rendu: false, calibre: true },
  // hors de la liste
  { id: 'promogim', nom: 'Promogim', site: 'https://www.promogim.fr', actif: false },
  // Promoteurs ajoutés le 23/12/2026 : collectés par passages groupés (reseau: true, voir NB_PASSAGES), avec les réglages
  // par défaut ; à calibrer au vu des premières collectes (npm run scrape:test -- decouvrir <id>).
  { id: '3j-promotion', nom: '3J Promotion', site: 'https://3j-promotion.fr', reseau: true },
  { id: '6eme-sens-immobilier', nom: '6ème Sens Immobilier', site: 'https://www.6emesensimmobilier.com', reseau: true },
  { id: 'acv-immoneuf', nom: 'ACV Immoneuf', site: 'https://www.acv-immoneuf.fr', reseau: true },
  { id: 'aedifim', nom: 'Aedifim', site: 'https://www.aedifim-immobilier.fr', reseau: true },
  { id: 'aegefim-promotion', nom: 'Ægefim Promotion', site: 'https://www.aegefim.fr', reseau: true },
  { id: 'afc-promotion', nom: 'AFC Promotion', site: 'https://afc-promotion.fr', reseau: true },
  { id: 'agarim', nom: 'Agarim', site: 'https://agarim.com', reseau: true },
  { id: 'aigo-promotion', nom: 'Aigo Promotion', site: 'https://www.aigopromotion.com', reseau: true },
  { id: 'aj-promotion', nom: 'AJ Promotion', site: 'https://www.ajpromotion.com', reseau: true },
  { id: 'akera', nom: 'Akera', site: 'https://akera.fr', reseau: true },
  { id: 'alpine-lodges', nom: 'Alpine Lodges', site: 'https://alpine-lodges.fr', reseau: true },
  { id: 'amecie', nom: 'Amecie', site: 'https://www.amecie.fr', reseau: true },
  { id: 'angelotti', nom: 'Angelotti', site: 'https://www.angelotti.fr', reseau: true },
  { id: 'anosta', nom: 'Anosta', site: 'https://www.anosta.fr', reseau: true },
  { id: 'aquipierre-developpement', nom: 'Aquipierre Développement', site: 'https://www.aquipierre.com', reseau: true },
  { id: 'barraine-immo', nom: 'Barraine Immo', site: 'https://www.barraine-immo.com', reseau: true },
  { id: 'bati-armor', nom: 'Bati-Armor', site: 'https://www.batiarmor.fr', reseau: true },
  { id: 'bati-lyon', nom: 'Bati-Lyon', site: 'https://www.batilyonpromotion.fr', reseau: true },
  { id: 'bati-nantes', nom: 'Bati-Nantes', site: 'https://www.batinantes.fr', reseau: true },
  { id: 'bati-paris', nom: 'Bati-Paris', site: 'https://www.batiparis.fr', reseau: true },
  { id: 'becarre', nom: 'Becarre', site: 'https://www.becarre.com', reseau: true },
  { id: 'belin-promotion', nom: 'Belin Promotion', site: 'https://www.belinpromotion.com', reseau: true },
  { id: 'bourget-habitat', nom: 'Bourget Habitat', site: 'https://bourget-habitat.fr', reseau: true },
  { id: 'calima-developpement', nom: 'Calima Développement', site: 'https://calima-immo.fr', reseau: true },
  { id: 'care-promotion', nom: 'Care Promotion', site: 'https://care-promotion.fr', reseau: true },
  { id: 'carrere', nom: 'Carrere', site: 'https://www.carrere-promotion.com', reseau: true },
  { id: 'casa-nova-patrimoine', nom: 'Casa Nova Patrimoine', site: 'https://casa-nova.fr', reseau: true },
  { id: 'cis-promotion', nom: 'CIS Promotion', site: 'https://www.cis-promotion.com', reseau: true },
  { id: 'cisn', nom: 'CISN', site: 'https://cisn-immobilier.fr', reseau: true },
  { id: 'cifp', nom: 'Civinova (CIFP)', site: 'https://www.civinova.fr', reseau: true },
  { id: 'coffim', nom: 'Coffim', site: 'https://www.coffim.fr', reseau: true },
  { id: 'corim', nom: 'Corim', site: 'https://www.corim-promotion.com', reseau: true },
  { id: 'creer-promotion', nom: 'Créer Promotion', site: 'https://creerpromotion.com', reseau: true },
  { id: 'd4-promotion', nom: 'D4 Promotion', site: 'https://www.d4-promotion.fr', reseau: true },
  { id: 'desimo', nom: 'Desimo', site: 'https://www.desimo.fr', reseau: true },
  { id: 'diagonale', nom: 'Diagonale', site: 'https://diagonale.fr', reseau: true },
  { id: 'eclisse-promotion', nom: 'Eclisse Promotion', site: 'https://www.eclisse-promotion.fr', reseau: true },
  { id: 'edifim', nom: 'Edifim', site: 'https://edifim.fr', reseau: true },
  { id: 'eliasun', nom: 'Eliasun', site: 'http://www.eliasun.com', reseau: true },
  { id: 'enoma', nom: 'Enoma', site: 'https://www.enoma-residentiel.fr', reseau: true },
  { id: 'equilis', nom: 'Equilis', site: 'https://www.equilis.be', reseau: true },
  { id: 'erisma', nom: 'Erisma', site: 'https://erisma.fr', reseau: true },
  { id: 'espace-2-promotion', nom: 'Espace 2 Promotion', site: 'https://groupe-espace2.fr', reseau: true },
  { id: 'euro-immobilia-promotion', nom: 'Euro Immobilia Promotion', site: 'https://www.euro-immobilia.fr', reseau: true },
  { id: 'european-homes', nom: 'European Homes', site: 'https://e-h.fr', reseau: true },
  { id: 'eurotim', nom: 'Eurotim', site: 'https://eurotim.fr', reseau: true },
  { id: 'fair-promotion', nom: 'Fair Promotion', site: 'https://fair-promotion.fr', reseau: true },
  { id: 'fayat-immobilier', nom: 'Fayat Immobilier', site: 'https://www.fayat-immobilier.fr', reseau: true },
  { id: 'fei', nom: 'FEI (France Europe Immobilier)', site: 'http://www.fei.fr', reseau: true },
  { id: 'foncim', nom: 'Foncim', site: 'https://foncim.fr', reseau: true },
  { id: 'fonta', nom: 'Fonta', site: 'https://www.fonta.fr', reseau: true },
  { id: 'fontanel-promotion', nom: 'Fontanel Promotion', site: 'https://www.fontanelpromotion.com', reseau: true },
  { id: 'gbi', nom: 'GBI Promotion', site: 'https://gbi-promotion.com', reseau: true },
  { id: 'gerancimo', nom: 'Gérancimo', site: 'https://www.gerancimo.fr', reseau: true },
  { id: 'ggl-groupe', nom: 'GGL Groupe', site: 'https://www.ggl-groupe.com', reseau: true },
  { id: 'gilles-trignat-residences', nom: 'Gilles Trignat Résidences', site: 'https://www.trignat.fr', reseau: true },
  { id: 'grand-paris-groupe', nom: 'Grand Paris Groupe', site: 'https://www.grandparis.com', reseau: true },
  { id: 'greencity-immobilier', nom: 'GreenCity Immobilier', site: 'https://www.greencityimmobilier.fr', reseau: true },
  { id: 'groupe-aic', nom: 'Groupe AIC', site: 'https://groupe-aic.fr', reseau: true },
  { id: 'groupe-confiance', nom: 'Groupe Confiance', site: 'https://groupeconfiance.fr', reseau: true },
  { id: 'groupe-duval', nom: 'Groupe Duval', site: 'https://www.groupeduval.com', reseau: true },
  { id: 'groupe-familia', nom: 'Groupe Familia', site: 'https://groupefamilia.fr', reseau: true },
  { id: 'groupe-flot', nom: 'Groupe Flot', site: 'https://www.groupeflot.fr', reseau: true },
  { id: 'groupe-nova', nom: 'Groupe Nova', site: 'https://groupe-nova.fr', reseau: true },
  { id: 'habitat-particulier-commercialisation', nom: 'Habitat Particulier', site: 'https://www.habitat-particulier.com', reseau: true },
  { id: 'haranam', nom: 'Haranam', site: 'https://www.haranam.fr', reseau: true },
  { id: 'hibana', nom: 'Hibana', site: 'https://hibana.fr', reseau: true },
  { id: 'immobiliere-idf', nom: 'Immobilière IDF', site: 'https://www.immobiliereidf.fr', reseau: true },
  { id: 'infineo-immobilier', nom: 'Infinéo Immobilier', site: 'https://www.infineo-immobilier.fr', reseau: true },
  { id: 'kapalia', nom: 'Kapalia', site: 'https://www.kapalia.fr', reseau: true },
  { id: 'katrimmo', nom: 'Katrimmo', site: 'https://katrimmo.com', reseau: true },
  { id: 'kermarrec-promotion', nom: 'Kermarrec Promotion', site: 'https://www.kermarrec-promotion.fr', reseau: true },
  { id: 'legendre-immobilier', nom: 'Legendre Immobilier', site: 'https://www.legendre-immobilier.com', reseau: true },
  { id: 'les-pierres-de-l-atlantique', nom: 'Les Pierres de l\'Atlantique', site: 'https://lespierresdelatlantique.fr', reseau: true },
  { id: 'les-senioriales', nom: 'Les Senioriales (Pierre & Sens)', site: 'https://www.senioriales.com', reseau: true },
  { id: 'les-villages-d-or', nom: 'Les Villages d\'Or', site: 'https://www.les-villages-dor.com', reseau: true },
  { id: 'linea', nom: 'Linéa', site: 'https://linea-construction.fr', reseau: true },
  { id: 'livinx', nom: 'Livinx', site: 'https://www.livinx.com', reseau: true },
  { id: 'loftwood', nom: 'LoftWood', site: 'https://loftwood.fr', reseau: true },
  { id: 'loger-habitat', nom: 'Loger Habitat', site: 'https://www.loger-habitat.fr', reseau: true },
  { id: 'logih', nom: 'LogiH', site: 'https://logih.polylogis.immo', reseau: true },
  { id: 'lp-promotion', nom: 'LP Promotion', site: 'https://www.lp-promotion.com', reseau: true },
  { id: 'mdh-promotion', nom: 'MDH Promotion', site: 'https://www.mdh-promotion.com', reseau: true, lecteurSeul: true, motifProgramme: '^/nos-programmes-neufs/[^/]+/[^/]+/[^/]+-\\d+\\.html$' },
  { id: 'mj-developpement', nom: 'MJ Développement', site: 'https://www.mj-developpement.com', reseau: true },
  { id: 'naca-immobilier', nom: 'Naca Immobilier', site: 'https://www.naca-immobilier.com', reseau: true },
  { id: 'neolieux', nom: 'Neolieux', site: 'https://www.neolieux.fr', reseau: true },
  { id: 'noaho', nom: 'Noaho', site: 'https://www.noaho.fr', reseau: true },
  { id: 'nouvel-habitat', nom: 'Nouvel Habitat', site: 'https://nouvelhabitat-immobilier-neuf.fr', reseau: true },
  { id: 'oceanic', nom: 'Oceanic', site: 'https://www.groupeoceanic.fr', reseau: true },
  { id: 'odea', nom: 'Odéa', site: 'https://www.odea-groupe.com', reseau: true },
  { id: 'p2i', nom: 'P2i', site: 'https://www.p2i.fr', reseau: true },
  { id: 'pierre-promotion', nom: 'Pierre Promotion', site: 'https://www.pierrepromotion.com', reseau: true },
  { id: 'pierreval', nom: 'Pierreval', site: 'https://www.pierreval.com', reseau: true },
  { id: 'polimmo', nom: 'Polimmo', site: 'https://www.polimmo.fr', reseau: true },
  { id: 'poly-cites', nom: 'Poly-Cités', site: 'https://polycites.com', reseau: true },
  { id: 'princip', nom: 'Princip', site: 'https://princip.fr', reseau: true },
  { id: 'promeo', nom: 'Promeo', site: 'https://promeo.fr', reseau: true },
  { id: 'promomidi', nom: 'Promomidi', site: 'https://promomidi.com', reseau: true },
  { id: 'qualytim', nom: 'Qualytim', site: 'https://www.qualytim.fr', reseau: true },
  { id: 'redman', nom: 'Redman', site: 'https://redman.fr', reseau: true },
  { id: 'sacif', nom: 'Sacif', site: 'https://www.sacif.fr', reseau: true },
  { id: 'safilaf', nom: 'Safilaf', site: 'https://www.safilaf.com', reseau: true },
  { id: 'sagec', nom: 'Sagec', site: 'https://www.sagec.fr', reseau: true },
  { id: 'saint-agne', nom: 'Saint Agne', site: 'https://www.saint-agne.com', reseau: true },
  { id: 'sdls-invest', nom: 'SDLS Invest', site: 'https://sdlsinvest.fr', reseau: true },
  { id: 'secib', nom: 'Secib', site: 'https://secib-immobilier.com', reseau: true },
  { id: 'sedelka', nom: 'Sedelka', site: 'https://www.sedelka.fr', reseau: true },
  { id: 'seger', nom: 'SEGER', site: 'https://www.seger.fr', reseau: true },
  { id: 'seixo', nom: 'Seixo', site: 'https://www.seixo-habitat.fr', reseau: true },
  { id: 'sencity', nom: 'Sencity', site: 'https://sencity.fr', reseau: true },
  { id: 'sepimo', nom: 'Sepimo', site: 'https://sepimo.fr', reseau: true },
  { id: 'serpi', nom: 'Serpi', site: 'https://serpi-promotion.fr', reseau: true },
  { id: 'sl-fonciere', nom: 'SL Foncière', site: 'https://www.slfonciere.com', reseau: true },
  { id: 'spirit', nom: 'Spirit', site: 'https://www.spirit.net', reseau: true },
  { id: 'sporting-promotion', nom: 'Sporting Promotion', site: 'https://www.sporting-promotion.fr', reseau: true },
  { id: 'stoa-promotion', nom: 'STOA Promotion', site: 'https://www.stoa.fr', reseau: true },
  { id: 'sully-promotion', nom: 'Sully Promotion', site: 'https://sully-immobilier.fr', reseau: true },
  { id: 'terralia-immobilier', nom: 'Terralia Immobilier', site: 'https://terralia-immobilier.fr', reseau: true },
  { id: 'thomas-et-piron', nom: 'Thomas & Piron', site: 'https://www.thomas-piron.fr', reseau: true },
  { id: 'tk-promotion', nom: 'TK Promotion', site: 'https://www.tkpromotion.fr', reseau: true },
  { id: 'tradi-art-immobilier', nom: 'Tradi-Art Immobilier', site: 'https://tradi-art.fr', reseau: true },
  { id: 'trianon-residences', nom: 'Trianon Résidences', site: 'https://www.trianon-residences.fr', reseau: true },
  // pages programmes hébergées chez Vinci Immobilier : lecteur de Vinci seul (la lecture générique y prenait le prix hors taxes
  // pour le prix TTC) ; une page déjà collectée pour Vinci n'est publiée qu'une fois (scripts/exporter-offre.js)
  { id: 'urbat', nom: 'Urbat', site: 'https://www.urbat.com', reseau: true, lecteurSeul: true },
  { id: 'utei', nom: 'UTEI', site: 'https://www.utei.fr', reseau: true },
  { id: 'vealis', nom: 'Véalis', site: 'https://www.vealis.com', reseau: true },
  { id: 'verrecchia', nom: 'Verrecchia', site: 'https://www.verrecchia.com', reseau: true },
  { id: 'villes-et-villages-creations', nom: 'Villes et Villages Créations', site: 'https://www.villes-villages.com', reseau: true },
  { id: 'vs-consortium', nom: 'VS Consortium', site: 'https://www.vsconsortium.com', reseau: true },
  { id: 'wemo', nom: 'Wemo', site: 'https://www.wemoneuf.fr', reseau: true },
  // site existant mais qui refuse notre robot
  { id: 'constructa', nom: 'Constructa', site: 'https://www.groupe-constructa.com', reseau: true, collecte: false, motif: 'refus du robot (HTTP 403)' },
  { id: 'groupe-gambetta', nom: 'Groupe Gambetta', site: 'https://www.groupegambetta.fr', reseau: true, collecte: false, motif: 'refus du robot (HTTP 403)' },
  { id: 'nacarat', nom: 'Nacarat', site: 'https://www.nacarat.com', reseau: true, collecte: false, motif: 'refus du robot (HTTP 403)' },
  // listés mais non collectés (motifs dans HORS, plus haut)
  { id: 'acumen-patrimoine', nom: 'Acumen Patrimoine', site: 'https://www.acumenpatrimoine.fr', actif: false, motif: HORS.lmnp },
  { id: 'arcalia', nom: 'Arcalia', site: 'https://www.arcalia-immobilier.fr', actif: false, motif: HORS.lmnp },
  { id: 'attentif-lmnp', nom: 'Attentif Lmnp', site: 'https://www.attentifimmo-lmnp.com', actif: false, motif: HORS.lmnp },
  { id: 'cap-etudes', nom: 'Cap Études', site: 'https://www.cap-etudes.com', actif: false, motif: HORS.lmnp },
  { id: 'celavi-pierre', nom: 'CELAVi Pierre', site: 'https://www.celavipierre.fr', actif: false, motif: HORS.lmnp },
  { id: 'domidep', nom: 'Domidep', site: null, actif: false, motif: HORS.lmnp },
  { id: 'fidexi', nom: 'Fidexi', site: null, actif: false, motif: HORS.lmnp },
  { id: 'la-centrale-du-lmnp', nom: 'La Centrale du Lmnp', site: 'https://www.lacentraledulmnp.fr', actif: false, motif: HORS.lmnp },
  { id: 'la-reference-pierre', nom: 'La Référence Pierre', site: 'https://www.lareferencepierre.fr', actif: false, motif: HORS.lmnp },
  { id: 'pierre-loyers-conseil', nom: 'Pierre Loyers Conseil', site: 'https://www.pierre-loyers.fr', actif: false, motif: HORS.lmnp },
  { id: 'revenu-pierre', nom: 'Revenu Pierre', site: 'https://www.revenupierre.com', actif: false, motif: HORS.lmnp },
  { id: 'serenya', nom: 'Serenya', site: 'https://www.serenya.fr', actif: false, motif: HORS.lmnp },
  { id: 'terresens', nom: 'Terrésens', site: 'https://www.terresens.com', actif: false, motif: HORS.lmnp },
  { id: 'villa-des-lumieres', nom: 'Villa des Lumières', site: 'https://www.villadeslumieres.fr', actif: false, motif: HORS.lmnp },
  { id: 'adicia-groupe', nom: 'Adicia Groupe', site: 'https://adicia-groupe.fr', actif: false, motif: HORS.ancien },
  { id: 'beauregard', nom: 'Beauregard', site: 'https://beauregard-immobilier.fr', actif: false, motif: HORS.ancien },
  { id: 'bellevue-promotion', nom: 'Bellevue Promotion', site: 'https://bellevuepromotion.fr', actif: false, motif: HORS.ancien },
  { id: 'caractere-groupe', nom: 'Caractère Groupe', site: 'https://caractere-groupe.com', actif: false, motif: HORS.ancien },
  { id: 'colosseum-invest', nom: 'Colosseum Invest', site: 'https://colosseum-invest.fr', actif: false, motif: HORS.ancien },
  { id: 'crenn-et-odeau', nom: 'Crenn & Odeau', site: 'https://www.crenn-odeau.fr', actif: false, motif: HORS.ancien },
  { id: 'francois-1er', nom: 'François 1er', site: 'https://francois1er.com', actif: false, motif: HORS.ancien },
  { id: 'groupe-cir', nom: 'Groupe CIR', site: 'https://www.groupecir.com', actif: false, motif: HORS.ancien },
  { id: 'groupe-crequy', nom: 'Groupe Créquy', site: 'https://www.groupecrequy.fr', actif: false, motif: HORS.ancien },
  { id: 'groupe-fl', nom: 'Groupe FL', site: 'https://www.groupefl.com', actif: false, motif: HORS.ancien },
  { id: 'histoire-et-patrimoine', nom: 'Histoire & Patrimoine', site: 'https://www.histoire-patrimoine.fr', actif: false, motif: HORS.ancien },
  { id: 'horizon-patrimmonial', nom: 'Horizon Patrimmonial', site: 'https://www.horizon-patrimmonial.fr', actif: false, motif: HORS.ancien },
  { id: 'jacquet-investissement', nom: 'Jacquet Investissement', site: 'https://jacquet-investissement.fr', actif: false, motif: HORS.ancien },
  { id: 'jehan-ango', nom: 'Jehan Ango', site: 'https://www.groupejehanango-immobilier.fr', actif: false, motif: HORS.ancien },
  { id: 'la-petite-tomette', nom: 'La Petite Tomette', site: 'https://lapetitetomette.com', actif: false, motif: HORS.ancien },
  { id: 'lidr-solution', nom: 'Lidr Solution', site: 'https://www.lidr-solution.com', actif: false, motif: HORS.ancien },
  { id: 'maciflore', nom: 'Maciflore', site: 'https://www.groupe-maciflore.fr', actif: false, motif: HORS.ancien },
  { id: 'merimee-promotion', nom: 'Mérimée Promotion', site: 'https://merimee-promotion.fr', actif: false, motif: HORS.ancien },
  { id: 'neoheritage', nom: 'Neoheritage', site: 'https://www.neoheritage.fr', actif: false, motif: HORS.ancien },
  { id: 'nouveau-siecle', nom: 'Nouveau Siècle', site: 'https://www.nouveau-siecle.com', actif: false, motif: HORS.ancien },
  { id: 'nouvel-edifice', nom: 'Nouvel Edifice', site: 'https://www.nouvel-edifice.fr', actif: false, motif: HORS.ancien },
  { id: 'pi-r-phi', nom: 'Pi-R-Phi', site: 'https://pirphi.fr', actif: false, motif: HORS.ancien },
  { id: 'smart-investissement', nom: 'Smart Investissement', site: 'https://smart-investissement.fr', actif: false, motif: HORS.ancien },
  { id: 'perl', nom: 'Perl', site: 'https://www.perl.fr', actif: false, motif: HORS.nue },
  { id: 'pierre-revente', nom: 'Pierre Revente', site: null, actif: false, motif: HORS.revente },
  { id: 'acans-france', nom: 'Acans France', site: 'https://acans.com', actif: false, motif: HORS.distributeur },
  { id: 'concilio-immobilier', nom: 'Concilio Immobilier', site: 'https://www.concilio-immobilier.com', actif: false, motif: HORS.distributeur },
  { id: 'consultim', nom: 'Consultim', site: 'https://consultim.com', actif: false, motif: HORS.distributeur },
  { id: 'e-mocom', nom: 'E-mocom', site: 'https://e-mocom.fr', actif: false, motif: HORS.distributeur },
  { id: 'emersons-partenaires', nom: 'Emerson\'s Partenaires', site: 'https://www.emersons.fr', actif: false, motif: HORS.distributeur },
  { id: 'greenliving', nom: 'Greenliving', site: 'https://www.greenliving.fr', actif: false, motif: HORS.distributeur },
  { id: 'inovefa', nom: 'Inovefa', site: 'https://inovefa.com', actif: false, motif: HORS.distributeur },
  { id: 'iselection', nom: 'iSelection', site: 'https://www.iselection.com', actif: false, motif: HORS.distributeur },
  { id: 'le-kiosque-immobilier', nom: 'LE Kiosque Immobilier', site: 'https://lekiosqueimmobilier.fr', actif: false, motif: HORS.distributeur },
  { id: 'les-commercialisateurs-idf', nom: 'Les Commercialisateurs IDF', site: null, actif: false, motif: HORS.distributeur },
  { id: 'marine-patrimoine', nom: 'Marine Patrimoine', site: 'https://www.marine-patrimoine.fr', actif: false, motif: HORS.distributeur },
  { id: 'mci-invest', nom: 'MCI Invest', site: 'https://www.mci-invest.com', actif: false, motif: HORS.distributeur },
  { id: 'optissimmo', nom: 'Optissimmo', site: 'https://optissimmo.com', actif: false, motif: HORS.distributeur },
  { id: 'ozimmo', nom: 'Ozimmo', site: 'https://ozimmo.fr', actif: false, motif: HORS.distributeur },
  { id: 'primavefa', nom: 'Primavefa', site: 'https://primavefa.fr', actif: false, motif: HORS.distributeur },
  { id: 'promouvoir-conseil', nom: 'Promouvoir Conseil', site: 'https://www.promouvoir-conseil.fr', actif: false, motif: HORS.distributeur },
  { id: 'sigla-neuf', nom: 'Sigla Neuf', site: 'https://www.siglaneuf.fr', actif: false, motif: HORS.distributeur },
  { id: 'tamarins', nom: 'Tamarins', site: 'https://www.tamarins-commercialisation.com', actif: false, motif: HORS.distributeur },
  { id: 'tmtl', nom: 'TMTL', site: null, actif: false, motif: HORS.distributeur },
  { id: 'valority-partners', nom: 'Valority Partners', site: null, actif: false, motif: HORS.distributeur },
  { id: 'we-are-immo', nom: 'WE ARE Immo', site: 'https://weareimmo.com', actif: false, motif: HORS.distributeur },
  { id: 'lelievre-immobilier', nom: 'Lelièvre Immobilier', site: 'https://www.lelievre-immobilier.fr', actif: false, motif: HORS.agence },
  { id: 'beyond-green-is-blue', nom: 'Beyond Green Is Blue', site: null, actif: false, motif: HORS.patrimoine },
  { id: 'catella', nom: 'Catella', site: 'https://www.catella.com', actif: false, motif: HORS.patrimoine },
  { id: 'icm-investissement', nom: 'ICM (Investissement Clés en Main)', site: null, actif: false, motif: HORS.patrimoine },
  { id: 'la-financiere-vauban', nom: 'La Financière Vauban', site: null, actif: false, motif: HORS.patrimoine },
  { id: 'montecristo-capital', nom: 'Montecristo Capital', site: null, actif: false, motif: HORS.patrimoine },
  { id: 'accueil-immo', nom: 'Accueil Immo', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'aeven', nom: 'Aeven', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'gcc-promotion', nom: 'GCC Promotion', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'general-foy-investissement', nom: 'Général Foy Investissement', site: null, candidats: ['https://www.generalfoy.com'], actif: false, motif: HORS.aTrouver },
  { id: 'groupe-spag', nom: 'Groupe SPAG', site: null, candidats: ['https://www.groupespag.fr'], actif: false, motif: HORS.aTrouver },
  { id: 'kacius', nom: 'Kacius', site: null, candidats: ['https://www.kacius.com'], actif: false, motif: HORS.aTrouver },
  { id: 'les-demeures-des-sablieres', nom: 'Les Demeures des Sablières', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'les-hermines', nom: 'Les Hermines', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'meridia', nom: 'Meridia', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'oceanis', nom: 'Oceanis', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'okare', nom: 'Okaré', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'possidonia', nom: 'Possidonia', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'promethee', nom: 'Prométhée', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'reed', nom: 'Reed', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'renaissances', nom: 'Renaissances', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'sm-promotion', nom: 'SM Promotion', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'smart-house-immobilier', nom: 'Smart House Immobilier', site: null, candidats: ['https://www.smarthouse-immobilier.fr'], actif: false, motif: HORS.aTrouver },
  { id: 'thomas-sa', nom: 'Thomas SA', site: null, candidats: ['https://www.thomas-immobilier.fr'], actif: false, motif: HORS.aTrouver },
  { id: 'voisin-immobilier', nom: 'Voisin Immobilier', site: null, actif: false, motif: HORS.aTrouver },
  { id: 'wagram-residences', nom: 'Wagram Résidences', site: null, actif: false, motif: HORS.aTrouver },
  // Pour ajouter un promoteur : { id: 'mon-id', nom: 'Nom affiché', site: 'https://…', reseau: true }, puis lancer son diagnostic.
].map(p => ({ ...DEFAUTS, ...(p.reseau ? RESEAU : {}), ...p }))
  .map(p => ({ ...p, passage: p.passage || (p.reseau ? passageReseau(p.id) : p.id) }));

module.exports = { PROMOTEURS, DEFAUTS, NB_PASSAGES };
