'use strict';
/* Gabarits des pages de « Tout le neuf » : Logements (accueil), Pourquoi le neuf, Financer. Les actualités viennent du
 * système d'articles commun aux sites (scripts/articles.js), relayé sur /actualites/. */
const S = require('./site');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ld = o => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': o }).replace(/</g, '\\u003c')}</script>`;
const faqLd = faq => ({ '@type': 'FAQPage', mainEntity: faq.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r.replace(/<[^>]+>/g, '') } })) });
const faqHtml = faq => `<div class="faq-liste">${faq.map(([q, r]) => `<details><summary>${esc(q)}</summary><p>${r}</p></details>`).join('')}</div>`;
const suivi = u => `${u}?utm_source=tout-le-neuf&amp;utm_medium=satellite&amp;utm_campaign=galaxie`;

const EMBLEME = `<svg class="embleme" viewBox="0 0 252 252" role="img" aria-label="${S.nom}">
  <rect x="12" y="12" width="240" height="240" rx="44" fill="#D6F26B"/>
  <rect width="240" height="240" rx="44" fill="#13594B"/>
  <path d="M56 188V72h46v14c10-10 24-16 40-16 26 0 42 18 42 46v72h-46v-66c0-12-8-18-18-18s-18 8-18 20v64z" fill="#F3F6F4"/>
  <g fill="#13594B"><rect x="64" y="88" width="12" height="14" rx="2"/><rect x="82" y="88" width="12" height="14" rx="2"/><rect x="64" y="110" width="12" height="14" rx="2"/><rect x="82" y="110" width="12" height="14" rx="2"/><rect x="64" y="132" width="12" height="14" rx="2"/><rect x="82" y="132" width="12" height="14" rx="2"/><rect x="64" y="154" width="12" height="14" rx="2"/><rect x="82" y="154" width="12" height="14" rx="2"/><rect x="164" y="126" width="12" height="14" rx="2"/><rect x="146" y="148" width="12" height="14" rx="2"/><rect x="164" y="148" width="12" height="14" rx="2"/></g>
  <rect x="146" y="126" width="12" height="14" rx="2" fill="#D6F26B"/>
  <path d="M146 188v-12a6 6 0 0 1 12 0v12z" fill="#D6F26B"/>
  <path d="M44 196h152" stroke="#D6F26B" stroke-width="6" stroke-linecap="round"/>
  <path d="M196 34c2.2 12 6 15.8 18 18-12 2.2-15.8 6-18 18-2.2-12-6-15.8-18-18 12-2.2 15.8-6 18-18z" fill="#D6F26B"/>
</svg>`;

const ONGLETS = [['', 'Logements'], ['pourquoi-le-neuf/', 'Pourquoi le neuf'], ['financer/', 'Financer'], ['actualites/', 'Actualités']];

function tete({ titre, description, chemin, base, graphe }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${S.url}/${chemin}">
<meta property="og:locale" content="fr_FR">
<meta name="theme-color" content="${S.theme}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2313594B'/%3E%3Ctext x='16' y='23' font-family='Arial' font-weight='700' font-size='21' text-anchor='middle' fill='%23D6F26B'%3En%3C/text%3E%3C/svg%3E">
<link rel="preload" href="${base}polices/schibsted-grotesk-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}assets/neuf.css">
${ld(graphe)}
</head>
<body>
<a class="evitement" href="#contenu">Aller au contenu</a>`;
}
function entete(actif, base) {
  return `<header class="entete"><div class="conteneur entete-in">
  <a class="marque" href="${base || './'}" aria-label="${S.nom}, accueil"><span class="logo" aria-hidden="true">n</span><span class="mot">${S.nom}<small>${S.sous}</small></span></a>
  <nav aria-label="Sections du site">${ONGLETS.map(([c, n]) => `<a href="${base + c || './'}"${c === actif ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
</div></header>`;
}
function pied(base) {
  return `<footer class="pied"><div class="conteneur">
  <div class="pied-grille">
    <div><strong>${S.nom}</strong><p>Les logements neufs en vente chez les promoteurs, relevés tous les trois jours sur leurs sites et présentés sans classement payant. Les prix et disponibilités sont ceux affichés par chaque promoteur, qui reste seul à faire foi.</p></div>
    <div><strong>Le site</strong><ul>${ONGLETS.map(([c, n]) => `<li><a href="${base + c || './'}">${n}</a></li>`).join('')}</ul></div>
    <div><strong>Le réseau</strong><ul>${S.galaxie.map(([u, n]) => `<li><a href="${suivi(u)}">${esc(n)}</a></li>`).join('')}</ul></div>
  </div>
  <div class="pied-legal"><p>Informations générales, qui ne remplacent pas le conseil d'un notaire, d'un courtier ou d'un conseiller en gestion de patrimoine.</p></div>
</div></footer>`;
}
const scripts = (base, page) => `<!--@DONNEES@-->
<script src="${base}assets/moteur.js"></script>
<script src="${base}assets/commun.js"></script>
<script src="${base}assets/${page}.js"></script>
</body>
</html>
`;

/* ---------------------------------------------------------------- Logements (accueil) */
const FAQ_ACCUEIL = [
  ['D\'où viennent les logements affichés ?', 'Ils sont relevés tous les trois jours sur les sites internet des promoteurs : programme, adresse, typologie, surface, étage, prix et date de livraison, tels que le promoteur les publie. Un logement vendu disparaît à la collecte suivante.'],
  ['Les promoteurs paient-ils pour être mieux placés ?', 'Non. L\'ordre d\'affichage dépend uniquement du tri que vous choisissez : prix, prix au mètre carré, surface ou date de livraison. Aucun programme n\'est mis en avant.'],
  ['Tous les promoteurs sont-ils présents ?', 'L\'offre couvre les promoteurs dont les sites peuvent être relevés automatiquement. Quelques-uns bloquent cette collecte : leurs logements n\'apparaissent pas tant que ce blocage dure. Le nombre de promoteurs présents est affiché en haut de la page.'],
  ['Les prix comprennent-ils la TVA ?', 'Oui, ce sont des prix TTC. La TVA est de 20 % dans le cas général. Certains logements sont aussi proposés en TVA réduite à 5,5 % dans les quartiers en rénovation urbaine, sous conditions de ressources : le prix réduit est alors indiqué à côté.'],
  ['Comment réserver un logement ?', 'Directement auprès du promoteur : le bouton « Voir chez » ouvre la page du programme sur son site, où vous trouverez les plans, la notice descriptive et le contact commercial.']
];
function pageLogements(base) {
  return tete({
    titre: 'Tout le neuf : tous les logements neufs en vente, tous promoteurs',
    description: 'Appartements et maisons neufs en vente chez les promoteurs, relevés tous les trois jours : recherchez par ville, budget, pièces et surface, comparez sans classement payant.',
    chemin: '', base,
    graphe: [{ '@type': 'WebSite', name: S.nom, url: `${S.url}/`, inLanguage: 'fr-FR', description: S.sous }, faqLd(FAQ_ACCUEIL)]
  }) + entete('', base) + `
<main id="contenu">
<section class="tete">
  <div class="conteneur">
    <div class="tete-haut"><div>
    <h1>Tous les promoteurs,<br> un seul site.</h1>
    <p class="compte"><b class="chiffre" id="n-lots">…</b> appartements et maisons neufs dans <b class="chiffre" id="n-progs">…</b> programmes de <b class="chiffre" id="n-prom">…</b> promoteurs, relevés cette nuit sur leurs sites. Classés selon vos critères, jamais selon qui paie.</p>
    </div>${EMBLEME}</div>
    <form class="recherche" id="recherche" role="search" aria-label="Rechercher un logement neuf">
      <div class="champ lieu"><span>Ville, code postal ou département</span>
        <div class="lieu-ligne"><input id="lieu" list="lieux" autocomplete="off" placeholder="Lyon, 33, Nantes…" aria-describedby="lieu-inconnu"><select id="rayon" aria-label="Rayon autour de la ville"><option value="0">Ville seule</option><option value="5">5 km</option><option value="10" selected>10 km</option><option value="20">20 km</option><option value="40">40 km</option></select></div>
        <small id="lieu-inconnu" class="cache">Aucun programme dans ce lieu pour l'instant : essayez une ville proche.</small>
        <datalist id="lieux"></datalist></div>
      <label class="champ"><span>Type</span><select id="type"><option value="tous">Tous</option><option value="appartement">Appartement</option><option value="maison">Maison</option></select></label>
      <label class="champ"><span>Pièces</span><select id="pieces"><option value="0">Toutes</option><option value="1">Studio, 1 pièce</option><option value="2">2 pièces</option><option value="3">3 pièces</option><option value="4">4 pièces</option><option value="5">5 pièces et plus</option></select></label>
      <label class="champ"><span>Budget maximum</span><span class="euros"><input id="prixmax" inputmode="numeric" placeholder="Sans limite"></span></label>
      <label class="champ"><span>Surface minimum</span><select id="surface"><option value="0">Toutes</option><option value="25">25 m²</option><option value="40">40 m²</option><option value="55">55 m²</option><option value="70">70 m²</option><option value="85">85 m²</option><option value="100">100 m²</option></select></label>
      <button class="bouton" type="submit">Rechercher</button>
    </form>
    <div class="recherche-plus"><label class="champ"><span>Promoteur</span><select id="promoteur"><option value="">Tous les promoteurs</option></select></label><p id="maj" class="source"></p></div>
  </div>
</section>

<section class="conteneur" id="resultats" aria-live="polite">
  <div class="barre-resultats">
    <div><h2 id="titre-res">Chargement de l'offre…</h2><p id="detail-res"></p></div>
    <label class="tri">Trier par <select id="tri"><option value="prix">Prix croissant</option><option value="prix-desc">Prix décroissant</option><option value="m2">Prix au m² le plus bas</option><option value="surface">Surface la plus grande</option><option value="livraison">Livraison la plus proche</option></select></label>
  </div>
  <ul class="liste" id="liste"><li class="etat">Chargement des logements…</li></ul>
  <div class="plus cache" id="plus"><button class="bouton clair" type="button">Afficher plus</button></div>
  <p class="source">Prix TTC et informations publiés par chaque promoteur. Vérifiez la disponibilité et les conditions auprès de lui avant de réserver.</p>
</section>

<section class="section brume">
  <div class="conteneur">
    <h2>Pourquoi acheter un logement neuf</h2>
    <p class="intro">Des garanties que l'ancien n'offre pas, des aides réservées au neuf et des frais d'achat plus bas. Avec, aussi, des points à surveiller.</p>
    <ul class="quatre">
      <li><h3>Dix ans de garanties</h3><p>Parfait achèvement, bon fonctionnement, décennale et assurance dommages-ouvrage protègent l'acheteur après la livraison.</p><a href="${base}pourquoi-le-neuf/#garanties">Les garanties du neuf</a></li>
      <li><h3>Des aides réservées au neuf</h3><p>PTZ prolongé jusqu'en 2030, TVA à 5,5 % dans certains quartiers, prêt Action Logement, TVA à 10 % pour les investisseurs.</p><a href="${base}pourquoi-le-neuf/#aides">Les aides à l'achat</a></li>
      <li><h3>Des frais d'achat réduits</h3><p>Frais de notaire autour de 2 à 3 % du prix au lieu de 7 à 8 % dans l'ancien, et taxe foncière allégée les deux premières années.</p><a href="${base}pourquoi-le-neuf/#frais">Les frais d'achat</a></li>
      <li><h3>Les normes les plus récentes</h3><p>RE2020 : un logement mieux isolé, moins de dépenses d'énergie et aucun risque d'interdiction de louer pour cause de mauvais DPE.</p><a href="${base}pourquoi-le-neuf/#normes">Normes et confort</a></li>
    </ul>
  </div>
</section>

<section class="section">
  <div class="conteneur">
    <h2>Comment fonctionne ${S.nom}</h2>
    <div class="methode">
      <p><b>Une offre relevée tous les trois jours.</b> Un robot lit les sites des promoteurs et en extrait chaque logement disponible : programme, ville, typologie, surface, étage, prix et livraison. Les logements vendus disparaissent à la collecte suivante.</p>
      <p><b>Aucun classement payant.</b> Les résultats sont classés selon le tri que vous choisissez. Aucun promoteur ne peut acheter une meilleure place ni un affichage plus visible.</p>
      <p><b>Des prix comparables.</b> Tous les prix sont TTC. Quand un promoteur propose aussi un prix en TVA réduite, sous conditions de ressources, les deux sont affichés.</p>
      <p><b>Le promoteur fait foi.</b> Pour réserver, vous passez directement par le site du promoteur. Les informations peuvent avoir changé depuis la dernière collecte : vérifiez-les auprès de lui.</p>
    </div>
  </div>
</section>

<section class="section brume">
  <div class="conteneur">
    <h2>Les autres sites du réseau</h2>
    <p class="intro">Trois outils spécialisés, alimentés par la même offre de logements neufs.</p>
    <ul class="galaxie">${S.galaxie.map(([u, n, d]) => `<li><a href="${suivi(u)}"><strong>${esc(n)}</strong>${esc(d)}</a></li>`).join('')}</ul>
  </div>
</section>

<section class="section">
  <div class="conteneur">
    <h2>Questions fréquentes</h2>
    ${faqHtml(FAQ_ACCUEIL)}
  </div>
</section>
</main>
` + pied(base) + scripts(base, 'logements');
}

/* ---------------------------------------------------------------- Pourquoi le neuf */
const FAQ_NEUF = [
  ['Le neuf est-il vraiment plus cher que l\'ancien ?', 'Au mètre carré, oui en général : le prix comprend la TVA, un terrain récent et des normes de construction exigeantes. L\'écart se réduit quand on ajoute les frais de notaire plus bas, les travaux évités, les aides réservées au neuf et des factures d\'énergie plus faibles.'],
  ['Que se passe-t-il si le promoteur fait faillite pendant la construction ?', 'Dans une vente sur plan, le promoteur doit fournir une garantie financière d\'achèvement : une banque ou un assureur finance la fin des travaux. Votre logement est donc terminé, même si le promoteur disparaît.'],
  ['Peut-on cumuler le PTZ et la TVA à 5,5 % ?', 'Oui. Les deux aides se cumulent si vous respectez les conditions de chacune : plafonds de ressources du PTZ d\'un côté, plafonds de ressources et de prix de la TVA réduite de l\'autre.'],
  ['Combien de temps entre la réservation et la remise des clés ?', 'Cela dépend de l\'avancement du chantier au moment de la réservation : de quelques mois pour un programme presque terminé à deux ans ou plus pour un programme qui démarre. La date prévue figure dans le contrat, avec les cas où elle peut être repoussée.'],
  ['Combien verse-t-on avant d\'avoir les clés ?', 'Le paiement suit l\'avancement des travaux : au plus 35 % du prix à l\'achèvement des fondations, 70 % à la mise hors d\'eau, 95 % à l\'achèvement. Le solde est versé à la livraison.']
];
function pagePourquoi(base) {
  const titre = 'Acheter un logement neuf : garanties, aides et frais réduits';
  const description = 'Garanties décennale et d\'achèvement, PTZ, TVA à 5,5 %, frais de notaire réduits, RE2020 : tous les avantages du neuf en 2027, et les points à surveiller.';
  const S_ = [['garanties', 'Les garanties'], ['aides', 'Les aides à l\'achat'], ['frais', 'Des frais réduits'], ['normes', 'Normes et confort'], ['vigilance', 'Les points de vigilance'], ['questions', 'Questions fréquentes']];
  return tete({
    titre, description, chemin: 'pourquoi-le-neuf/', base,
    graphe: [{ '@type': 'Article', headline: titre, description, inLanguage: 'fr-FR', dateModified: '2026-12-31', mainEntityOfPage: `${S.url}/pourquoi-le-neuf/`, author: { '@type': 'Organization', name: S.nom }, publisher: { '@type': 'Organization', name: S.nom } }, faqLd(FAQ_NEUF)]
  }) + entete('pourquoi-le-neuf/', base) + `
<main id="contenu">
<section class="tete-page"><div class="conteneur">
  <h1>Pourquoi acheter un logement neuf</h1>
  <p>Garanties, aides, frais et normes : ce que le neuf apporte vraiment par rapport à l'ancien, à jour de la loi de finances pour 2027. Et ce qu'il faut surveiller avant de signer.</p>
</div></section>
<div class="conteneur doc">
  <nav class="sommaire" aria-label="Sommaire"><p>Sommaire</p><ol>${S_.map(([a, n]) => `<li><a href="#${a}">${n}</a></li>`).join('')}</ol></nav>
  <div class="redaction">

<section id="garanties">
  <h2>Des garanties qui protègent l'acheteur pendant dix ans</h2>
  <p class="chapo">Un logement ancien s'achète en l'état. Un logement neuf arrive avec plusieurs garanties légales, qui couvrent les défauts de construction pendant dix ans après la livraison.</p>
  <table>
    <thead><tr><th>Garantie</th><th>Durée</th><th>Ce qu'elle couvre</th></tr></thead>
    <tbody>
      <tr><td>Parfait achèvement</td><td>1 an après la réception</td><td>Tous les défauts signalés à la réception ou pendant l'année qui suit, quelle que soit leur importance.</td></tr>
      <tr><td>Bon fonctionnement (biennale)</td><td>2 ans</td><td>Les équipements qui se démontent sans abîmer le bâtiment : volets, robinetterie, radiateurs, portes intérieures.</td></tr>
      <tr><td>Décennale</td><td>10 ans</td><td>Les dommages qui menacent la solidité de l'immeuble ou le rendent impropre à l'habitation : fissures graves, infiltrations, défaut d'étanchéité.</td></tr>
      <tr><td>Assurance dommages-ouvrage</td><td>10 ans</td><td>Souscrite par le promoteur, elle paie les réparations qui relèvent de la décennale sans attendre qu'un tribunal désigne le responsable.</td></tr>
      <tr><td>Garantie financière d'achèvement</td><td>Jusqu'à la livraison</td><td>Dans une vente sur plan, une banque ou un assureur finance la fin du chantier si le promoteur fait défaut.</td></tr>
    </tbody>
  </table>
  <h3>Un paiement qui suit le chantier</h3>
  <p>Acheter sur plan (en vente en l'état futur d'achèvement, ou VEFA) ne veut pas dire payer d'avance. La loi plafonne les sommes appelées à chaque étape :</p>
  <div class="echelle"><div><strong>35 %</strong>à l'achèvement des fondations</div><div><strong>70 %</strong>à la mise hors d'eau</div><div><strong>95 %</strong>à l'achèvement</div><div><strong>100 %</strong>le solde, à la livraison</div></div>
  <p>À la réservation, le dépôt de garantie est lui aussi plafonné : 5 % du prix si la vente doit être signée dans l'année, 2 % si elle l'est dans les deux ans, rien au-delà. Il est versé sur un compte bloqué et vous est rendu dans les cas prévus par la loi, par exemple si votre prêt est refusé. Après la signature du contrat de réservation, vous disposez enfin de dix jours pour changer d'avis, sans motif ni pénalité.</p>
</section>

<section id="aides">
  <h2>Des aides réservées au neuf</h2>
  <p class="chapo">Plusieurs aides à l'achat de la résidence principale ne concernent que le neuf, ou y sont plus généreuses. Elles se cumulent souvent entre elles.</p>
  <h3>Le prêt à taux zéro, prolongé jusqu'en 2030</h3>
  <p>Le PTZ finance sans intérêts jusqu'à 50 % du coût d'un appartement neuf (30 % pour une maison individuelle), selon vos revenus, la taille du foyer et la zone. Dans le neuf, il est ouvert partout en France. La loi de finances pour 2027 le prolonge jusqu'au 31 décembre 2030 et l'ouvre aux parents déjà propriétaires qui attendent un enfant ou élèvent un enfant de moins de 3 ans.</p>
  <p>Le calcul est fait pour vous dans l'onglet <a href="${base}financer/">Financer</a>, et sur <a href="${suivi('https://www.primoaccedant.com/')}">Mon premier appartement neuf</a> pour les primo-accédants.</p>
  <h3>La TVA à 5,5 % dans les quartiers en renouvellement urbain</h3>
  <p>Un logement neuf acheté pour en faire sa résidence principale dans un quartier prioritaire de la politique de la ville (QPV) ou une zone de rénovation urbaine (ANRU), ou à proximité immédiate, peut bénéficier d'une TVA à 5,5 % au lieu de 20 %. Il faut respecter des plafonds de ressources, alignés depuis février 2026 sur ceux de la location-accession (PSLA), et des plafonds de prix.</p>
  <div class="a-retenir"><p><b>Ce que cela représente :</b> un logement affiché 300 000 € avec une TVA à 20 % revient à 263 750 € avec une TVA à 5,5 %, soit 36 250 € de moins. Les logements concernés portent la mention « TVA 5,5 % » dans les résultats de recherche.</p></div>
  <h3>Le prêt Action Logement</h3>
  <p>Les salariés des entreprises privées d'au moins 10 salariés peuvent emprunter jusqu'à 30 000 € à 1 % pour acheter leur résidence principale neuve, sous conditions fixées par Action Logement. Ce prêt s'ajoute au PTZ et au prêt bancaire.</p>
  <h3>Le bail réel solidaire</h3>
  <p>Dans un programme en bail réel solidaire (BRS), vous achetez le logement mais pas le terrain, qui reste la propriété d'un organisme de foncier solidaire contre une redevance mensuelle. Le prix est nettement plus bas que celui du marché, avec une TVA à 5,5 %, pour des ménages sous plafonds de ressources. Depuis le 1<sup>er</sup> janvier 2027, les acheteurs successifs d'un logement en BRS peuvent eux aussi obtenir un PTZ.</p>
  <h3>Pour les investisseurs : TVA à 10 % et amortissement</h3>
  <p>Pour les actes signés entre le 1<sup>er</sup> janvier 2027 et le 31 décembre 2028, un particulier qui achète un appartement neuf pour le louer nu pendant au moins 9 ans paie une TVA à 10 % au lieu de 20 %. Il peut en plus amortir chaque année une part du prix avec le statut de bailleur privé, dit dispositif Jeanbrun. Le détail et l'effort d'épargne de chaque appartement sont sur <a href="${suivi('https://www.jeanbrun-relance.fr/')}">Jeanbrun Relance</a>.</p>
</section>

<section id="frais">
  <h2>Des frais d'achat et des charges plus légers</h2>
  <h3>Des frais de notaire autour de 2 à 3 %</h3>
  <p>Quand vous achetez à un promoteur, la taxe perçue sur la vente est de 0,715 % du prix, contre plus de 5 % dans l'ancien. Les frais de notaire tournent donc autour de 2 à 3 % du prix dans le neuf, contre 7 à 8 % dans l'ancien. Pour un logement de 250 000 €, la différence dépasse 10 000 €. Le prix du neuf comprend en revanche la TVA, ce qui explique une partie de l'écart de prix au mètre carré.</p>
  <h3>Deux ans d'exonération de taxe foncière</h3>
  <p>Les constructions neuves à usage d'habitation sont exonérées de taxe foncière pendant les deux années qui suivent leur achèvement. La commune ou l'intercommunalité peut toutefois réduire cette exonération (de 40 à 90 %) ou la supprimer : renseignez-vous auprès de la mairie. Pour en bénéficier, le bien doit être déclaré dans les 90 jours qui suivent la fin des travaux. La taxe d'enlèvement des ordures ménagères reste due.</p>
  <h3>Pas de gros travaux avant longtemps</h3>
  <p>Toiture, façade, chaudière, fenêtres, installation électrique : tout est neuf et couvert par les garanties. Les premières années, la copropriété n'a ni ravalement ni remise aux normes à financer, et vous n'avez pas de travaux de rénovation à prévoir dans votre logement.</p>
</section>

<section id="normes">
  <h2>Les normes de construction les plus récentes</h2>
  <h3>La réglementation environnementale RE2020</h3>
  <p>Depuis le 1<sup>er</sup> janvier 2022, les logements neufs respectent la RE2020. Elle impose une conception qui limite les besoins de chauffage, une consommation d'énergie basse, un meilleur confort pendant les fortes chaleurs et une empreinte carbone réduite. Ses exigences sur le carbone se renforcent par étapes : 2025, 2028 et 2031.</p>
  <h3>Un DPE qui ne fermera pas la porte à la location</h3>
  <p>Un logement neuf obtient le plus souvent la classe A ou B au diagnostic de performance énergétique. Il n'est donc pas concerné par le calendrier qui interdit progressivement de louer les logements les moins bien classés : G depuis 2025, F en 2028, E en 2034.</p>
  <h3>Accessibilité et équipements</h3>
  <p>Les immeubles neufs respectent des règles d'accessibilité : une partie des logements est accessible dès la livraison, les autres doivent pouvoir le devenir par des travaux simples. Ils sont aussi conçus pour la fibre optique, et leurs parkings sont pré-équipés pour la recharge des véhicules électriques.</p>
</section>

<section id="vigilance">
  <h2>Les points de vigilance</h2>
  <p class="chapo">Le neuf a aussi ses contraintes. Les connaître avant de réserver évite les mauvaises surprises.</p>
  <ul>
    <li><b>Un prix au mètre carré plus élevé.</b> À emplacement comparable, le neuf coûte plus cher que l'ancien. Cet écart, la « prime du neuf », s'efface en partie avec les années : en cas de revente rapide, vous ne le retrouverez pas forcément.</li>
    <li><b>Un délai avant d'emménager.</b> Selon l'avancement du chantier, comptez de quelques mois à deux ans ou plus. Si vous êtes locataire, prévoyez de payer votre loyer en même temps que les premiers appels de fonds ou les intérêts du prêt.</li>
    <li><b>Des retards possibles.</b> Le contrat fixe une date de livraison, mais aussi des causes qui permettent de la repousser (intempéries, défaillance d'une entreprise). Lisez ces clauses et vérifiez si des pénalités de retard sont prévues.</li>
    <li><b>Acheter sur plan.</b> Lisez la notice descriptive (matériaux, équipements), vérifiez l'orientation, l'étage, le vis-à-vis et ce qui est inclus : cuisine équipée, parking, cave sont souvent vendus en plus.</li>
    <li><b>La livraison se prépare.</b> Notez toutes les réserves sur le procès-verbal le jour de la remise des clés. Vous disposez ensuite d'un mois pour signaler par lettre recommandée les défauts visibles que vous n'auriez pas vus.</li>
  </ul>
  <div class="vigilance"><p>Les informations affichées sur ${S.nom} viennent des sites des promoteurs. Avant de réserver, demandez toujours au promoteur le plan du logement, la notice descriptive, la date de livraison prévue et le budget prévisionnel de la copropriété.</p></div>
</section>

<section id="questions">
  <h2>Questions fréquentes</h2>
  ${faqHtml(FAQ_NEUF)}
</section>

<p class="sources">Sources : <a href="https://www.service-public.gouv.fr/particuliers/vosdroits/F39743" rel="noopener">Service-public.fr, vente en l'état futur d'achèvement</a> ; <a href="https://www.service-public.gouv.fr/particuliers/vosdroits/F10871" rel="noopener">Service-public.fr, prêt à taux zéro</a> ; <a href="https://www.anil.org/aj-accession-sociale-psla-zones-anru-plafonds-2026/" rel="noopener">ANIL, TVA réduite en zones ANRU et QPV</a> ; <a href="https://www.impots.gouv.fr/particulier/questions/jai-fait-construire-une-maison-puis-je-beneficier-dune-exoneration-de-la-0" rel="noopener">impots.gouv.fr, exonération de taxe foncière</a> ; <a href="https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000055398620" rel="noopener">Légifrance, loi de finances pour 2027</a>. Mis à jour le 31 décembre 2026.</p>
  </div>
</div>
</main>
` + pied(base) + `
</body>
</html>
`;
}

/* ---------------------------------------------------------------- Financer */
function pageFinancer(base) {
  const titre = 'Simulateur de financement d\'un logement neuf : PTZ, prêts, mensualités';
  return tete({
    titre, description: 'Calculez le plan de financement complet d\'un logement neuf : PTZ 2027, prêt Action Logement, prêt principal, mensualités, coût du crédit, budget maximum et échéancier.',
    chemin: 'financer/', base,
    graphe: [{ '@type': 'WebApplication', name: `Simulateur de financement ${S.nom}`, url: `${S.url}/financer/`, applicationCategory: 'FinanceApplication', operatingSystem: 'Tous', inLanguage: 'fr-FR', offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' } }]
  }) + entete('financer/', base) + `
<main id="contenu">
<section class="tete-page"><div class="conteneur">
  <h1>Financer un logement neuf</h1>
  <p>Le plan de financement complet, avec les aides réservées au neuf : prêt à taux zéro, prêt Action Logement, prêt principal lissé, mensualités, coût du crédit et budget maximum. Le calcul se met à jour à chaque saisie.</p>
</div></section>
<div class="conteneur simu">
  <form class="formulaire" id="formulaire" novalidate>
    <fieldset><legend>Le logement</legend>
      <label class="champ large"><span>Prix du logement</span><span class="euros"><input id="prix" inputmode="numeric" placeholder="250 000"></span><small id="tva-note"></small></label>
      <div class="champ large"><span>Type de logement</span><div class="segment" role="radiogroup" aria-label="Type de logement"><label><input type="radio" name="nature" value="appartement" checked><span>Appartement</span></label><label><input type="radio" name="nature" id="nature-maison" value="maison"><span>Maison</span></label></div></div>
      <label class="champ"><span>Commune</span><input id="commune" list="communes" autocomplete="off" placeholder="Facultatif"><datalist id="communes"></datalist></label>
      <label class="champ"><span>Zone</span><select id="zone"><option value="Abis">A bis</option><option value="A">A</option><option value="B1" selected>B1</option><option value="B2">B2</option><option value="C">C</option></select><small id="zone-note"></small></label>
      <label class="case"><input type="checkbox" id="tva55"><span><b>Recalculer ce prix en TVA 5,5 %</b> : logement en quartier prioritaire ou en zone ANRU, sous plafonds de ressources et de prix. <span id="prix-converti"></span></span></label>
    </fieldset>
    <fieldset><legend>Votre foyer</legend>
      <label class="champ"><span>Revenus nets mensuels</span><span class="euros"><input id="net" inputmode="numeric" placeholder="4 000"></span><small>Avant impôt, tout le foyer</small></label>
      <label class="champ"><span>Personnes dans le foyer</span><select id="personnes"><option value="1">1 personne</option><option value="2" selected>2 personnes</option><option value="3">3 personnes</option><option value="4">4 personnes</option><option value="5">5 personnes</option><option value="6">6 personnes et plus</option></select></label>
      <label class="champ"><span>Apport</span><span class="euros"><input id="apport" inputmode="numeric" placeholder="20 000"></span></label>
      <label class="champ"><span>Crédits en cours</span><span class="euros"><input id="credits" inputmode="numeric" placeholder="0"></span><small>Mensualités</small></label>
      <label class="champ large"><span>Revenu fiscal de référence N-2</span><span class="euros"><input id="rfr" inputmode="numeric"></span><small>Estimé à 90 % du salaire net annuel. Modifiable.</small></label>
      <label class="case"><input type="checkbox" id="primo" checked><span><b>Primo-accédant</b> : je n'ai pas été propriétaire de ma résidence principale au cours des deux dernières années.</span></label>
      <label class="case cache" id="case-parent"><input type="checkbox" id="parent"><span><b>Nous attendons un enfant ou avons un enfant de moins de 3 ans</b> : le PTZ parentalité est ouvert aux parents déjà propriétaires.</span></label>
      <label class="case" id="case-al"><input type="checkbox" id="al"><span><b>Salarié d'une entreprise privée</b> de 10 salariés et plus (prêt Action Logement).</span></label>
    </fieldset>
    <fieldset><legend>Le prêt</legend>
      <label class="champ"><span>Taux du prêt principal</span><input id="taux" inputmode="decimal"><small>% par an, hors assurance</small></label>
      <label class="champ"><span>Durée</span><select id="duree"><option value="15">15 ans</option><option value="20">20 ans</option><option value="25">25 ans</option></select></label>
      <label class="champ large"><span>Assurance emprunteur</span><input id="assurance" inputmode="decimal"><small>% du capital par an, pour le foyer. Taux de marché proposés par défaut.</small></label>
    </fieldset>
  </form>
  <div class="resultat" id="resultat" aria-live="polite"><div class="verdict non"><p class="grand">Votre plan de financement</p><p>Chargement des taux du moment…</p></div></div>
</div>
</main>
` + pied(base) + scripts(base, 'financer');
}

module.exports = { pageLogements, pagePourquoi, pageFinancer };
