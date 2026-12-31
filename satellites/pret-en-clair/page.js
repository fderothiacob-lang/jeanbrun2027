'use strict';
/* Gabarit de la page d'accueil de « Prêt en clair » : simulateur, tunnel de demande, règles des banques, FAQ. */
const S = require('./site');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const suivi = u => `${u}?utm_source=${S.cle}&amp;utm_medium=satellite&amp;utm_campaign=galaxie`;
const LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="6" y="15" width="12" height="3.2" rx="1.6" fill="#12B5A5"/></svg>';

const FAQ = [
  ['Quel salaire faut-il pour emprunter 200 000 € ?', 'Sur 25 ans à 3,5 % hors assurance, avec une assurance de 0,3 % par an, la mensualité d\'un prêt de 200 000 € approche 1 050 €. Avec un taux d\'endettement de 35 %, il faut donc environ 3 000 € de revenus nets par mois pour le foyer, sans autre crédit en cours. Le simulateur fait le calcul avec vos chiffres.'],
  ['Faut-il un apport pour obtenir un prêt immobilier ?', 'La loi n\'impose pas d\'apport, mais les banques demandent souvent qu\'il couvre au moins les frais de notaire et de garantie. Un apport plus élevé améliore le dossier et le taux obtenu. Le PTZ et le prêt Action Logement, quand vous y avez droit, réduisent la part à emprunter auprès de la banque.'],
  ['Le PTZ est-il compté dans la simulation ?', 'Oui, pour l\'achat d\'une résidence principale neuve : le simulateur calcule votre tranche de revenus, le montant du PTZ et son différé de remboursement, PTZ parentalité compris. Dans l\'ancien, le PTZ dépend de conditions de travaux et de zone : il n\'est pas simulé.'],
  ['Comment la banque compte-t-elle les loyers d\'un investissement locatif ?', 'La plupart des banques ajoutent 70 % des loyers attendus à vos revenus pour calculer le taux d\'endettement. Les 30 % restants couvrent la vacance, les charges et les impayés. Certaines utilisent d\'autres méthodes : le résultat peut varier d\'une banque à l\'autre.'],
  ['La simulation m\'engage-t-elle ?', 'Non. Elle est indicative et ne constitue pas une offre de prêt. Seule l\'offre écrite d\'une banque vous engage, et vous disposez alors d\'un délai de réflexion de dix jours avant de pouvoir l\'accepter.'],
  ['Qui me rappelle si je fais une demande ?', 'Un conseiller en financement, au créneau que vous choisissez. Il reprend votre simulation et vos réponses, fait le point sur votre dossier et sur la suite. La demande est gratuite et sans engagement. Vos coordonnées ne sont transmises à un partenaire que si vous l\'acceptez.']
];

function page(base) {
  const titre = 'Simulation de prêt immobilier 2027 : capacité d\'emprunt, mensualité, PTZ';
  const description = 'Combien pouvez-vous emprunter ? Capacité d\'emprunt, mensualité, PTZ, frais de notaire et coût du crédit, pour habiter ou investir, avec les règles des banques en 2027.';
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebApplication', name: S.nom, url: `${S.url}/`, applicationCategory: 'FinanceApplication', operatingSystem: 'Tous', inLanguage: 'fr-FR', offers: { '@type': 'Offer', price: 0, priceCurrency: 'EUR' } },
    { '@type': 'FAQPage', mainEntity: FAQ.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) }] };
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
<meta property="og:url" content="${S.url}/">
<meta property="og:locale" content="fr_FR">
<meta name="theme-color" content="${S.theme}">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%234F3FD1'/%3E%3Cpath d='M7 16l9-7 9 7' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3Crect x='9' y='20' width='14' height='4' rx='2' fill='%2312B5A5'/%3E%3C/svg%3E">
<link rel="preload" href="${base}polices/manrope-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${base}assets/pret.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<a class="evitement" href="#simulateur">Aller au simulateur</a>
<header class="entete"><div class="conteneur entete-in">
  <a class="marque" href="${base || './'}" aria-label="${S.nom}, accueil"><span class="logo">${LOGO}</span><span class="mot">${S.nom}<small>${S.sous}</small></span></a>
  <nav aria-label="Sections"><a href="#simulateur" aria-current="page">Simulateur</a><a href="#regles">Règles des banques</a><a href="#questions">Questions</a><a href="${base}actualites/">Actualités</a></nav>
</div></header>
<main>
<section class="tete"><div class="conteneur">
  <h1>Combien pouvez-vous emprunter ?</h1>
  <p class="chapo">Capacité d'emprunt, mensualité, PTZ et coût du crédit en temps réel, avec les règles appliquées par les banques en 2027. Pour habiter ou pour investir.</p>
</div></section>

<section class="conteneur simu" id="simulateur">
  <form class="formulaire" id="formulaire" novalidate aria-label="Simulation de prêt immobilier">
    <div class="segment" role="radiogroup" aria-label="Projet"><label><input type="radio" name="usage" value="rp" checked><span>Pour y habiter</span></label><label><input type="radio" name="usage" value="locatif"><span>Pour louer</span></label></div>
    <div class="grille">
      <label class="champ"><span>Revenus nets mensuels</span><span class="euros"><input id="revenus" inputmode="numeric" placeholder="4 000"></span><small>Avant impôt, tout le foyer</small></label>
      <label class="champ"><span>Apport</span><span class="euros"><input id="apport" inputmode="numeric" placeholder="20 000"></span></label>
      <label class="champ"><span>Prix du logement</span><span class="euros"><input id="prix" inputmode="numeric" placeholder="Facultatif"></span><small>Vide : votre budget maximum</small></label>
      <label class="champ"><span>Crédits en cours</span><span class="euros"><input id="credits" inputmode="numeric" placeholder="0"></span><small>Mensualités</small></label>
      <label class="champ si-locatif cache"><span>Loyer mensuel attendu</span><span class="euros"><input id="loyer" inputmode="numeric" placeholder="750"></span><small>Hors charges</small></label>
      <div class="champ large"><span>Logement</span><div class="segment" role="radiogroup" aria-label="Logement neuf ou ancien"><label><input type="radio" name="etat" value="neuf" checked><span>Neuf</span></label><label><input type="radio" name="etat" value="ancien"><span>Ancien</span></label></div></div>
      <label class="champ"><span>Zone du logement</span><select id="zone"><option value="Abis">A bis</option><option value="A">A</option><option value="B1" selected>B1</option><option value="B2">B2</option><option value="C">C</option></select><small>A bis : Paris et proche banlieue. A : grandes agglomérations. B1 : grandes villes.</small></label>
      <label class="champ si-rp"><span>Personnes dans le foyer</span><select id="personnes"><option value="1">1 personne</option><option value="2" selected>2 personnes</option><option value="3">3 personnes</option><option value="4">4 personnes</option><option value="5">5 personnes</option><option value="6">6 et plus</option></select></label>
      <label class="champ large si-rp"><span>Revenu fiscal de référence N-2</span><span class="euros"><input id="rfr" inputmode="numeric"></span><small>Pour le PTZ. Estimé à 90 % du salaire net annuel, modifiable.</small></label>
      <label class="case si-rp"><input type="checkbox" id="primo" checked><span><b>Primo-accédant</b> : pas propriétaire de ma résidence principale depuis deux ans.</span></label>
      <label class="case cache" id="case-parent"><input type="checkbox" id="parent"><span><b>Enfant à naître ou de moins de 3 ans</b> : PTZ parentalité, ouvert aux parents déjà propriétaires.</span></label>
      <label class="case" id="case-al"><input type="checkbox" id="al"><span><b>Salarié d'une entreprise privée</b> de 10 salariés et plus (prêt Action Logement).</span></label>
      <p class="sous-titre large">Le prêt</p>
      <label class="champ"><span>Durée</span><select id="duree"><option value="15">15 ans</option><option value="20">20 ans</option><option value="25">25 ans</option></select></label>
      <label class="champ"><span>Taux, hors assurance</span><span class="pc"><input id="taux" inputmode="decimal"></span></label>
      <label class="champ large"><span>Assurance emprunteur</span><span class="pc"><input id="assurance" inputmode="decimal"></span><small>Par an, en pourcentage du capital emprunté. Taux du marché proposés par défaut.</small></label>
    </div>
  </form>
  <div class="resultats" id="resultats" aria-live="polite"><div class="verdict"><p class="etiquette">Votre simulation</p><p class="grand">Chargement…</p></div></div>
</section>

<section class="section lavande" id="regles"><div class="conteneur">
  <h2>Les règles des banques en 2027</h2>
  <p class="intro">Depuis 2022, toutes les banques appliquent les mêmes normes, fixées par le Haut Conseil de stabilité financière. Elles sont maintenues en 2026.</p>
  <ul class="regles">
    <li><p class="valeur">35&nbsp;%</p><h3>Taux d'endettement maximal</h3><p>Vos mensualités de crédit, assurance comprise, ne doivent pas dépasser 35 % de vos revenus nets avant impôt.</p></li>
    <li><p class="valeur">25&nbsp;ans</p><h3>Durée maximale</h3><p>Jusqu'à 27 ans quand l'entrée dans le logement est décalée, par exemple pour un achat sur plan : deux ans de différé, puis 25 ans de remboursement.</p></li>
    <li><p class="valeur">20&nbsp;%</p><h3>Des dérogations possibles</h3><p>Chaque banque peut sortir de ces règles pour une part de ses prêts, en priorité pour les résidences principales et les primo-accédants.</p></li>
  </ul>
  <div class="texte-deux">
    <div><h3>Ce que la banque regarde aussi</h3><p>Le taux d'endettement ne suffit pas : la banque étudie la stabilité de vos revenus, votre reste à vivre après les mensualités, la tenue de vos comptes et votre apport. Elle demande souvent que l'apport couvre au moins les frais de notaire et de garantie.</p></div>
    <div><h3>De la simulation à l'offre de prêt</h3><p>Une fois votre dossier accepté, la banque vous envoie une offre écrite, valable au moins 30 jours. Vous ne pouvez pas l'accepter avant un délai de réflexion de dix jours. L'achat est signé sous condition d'obtention du prêt : si le prêt est refusé, la vente est annulée.</p></div>
  </div>
</div></section>

<section class="section"><div class="conteneur">
  <h2>Neuf ou ancien, habiter ou louer : ce qui change pour le prêt</h2>
  <div class="texte-deux">
    <div><h3>Dans le neuf</h3><p>Les frais de notaire tournent autour de 2 à 3 % du prix, contre 7 à 8 % dans l'ancien. Le PTZ est ouvert partout en France, et le prêt peut durer jusqu'à 27 ans quand l'entrée dans le logement est décalée. Pendant la construction, les fonds sont versés par étapes : vous ne payez des intérêts que sur les sommes débloquées.</p><p><a href="${suivi(require('../tout-le-neuf/site').url + '/')}">Voir les logements neufs en vente</a></p></div>
    <div><h3>Pour un investissement locatif</h3><p>La banque ajoute en général 70 % des loyers attendus à vos revenus pour calculer le taux d'endettement. Le PTZ et le prêt Action Logement sont réservés à la résidence principale. Dans le neuf, la TVA à 10 % et l'amortissement Jeanbrun réduisent le prix et l'impôt.</p><p><a href="${suivi('https://www.jeanbrun-relance.fr/')}">Calculer l'effort d'épargne d'un investissement neuf</a></p></div>
  </div>
</div></section>

<section class="section lavande" id="questions"><div class="conteneur">
  <h2>Questions fréquentes</h2>
  <div class="faq">${FAQ.map(([q, r]) => `<details><summary>${esc(q)}</summary><p>${esc(r)}</p></details>`).join('')}</div>
</div></section>

<section class="section"><div class="conteneur">
  <h2>Les autres sites du réseau</h2>
  <ul class="galaxie">${S.galaxie.map(([u, n, d]) => `<li><a href="${suivi(u)}"><strong>${esc(n)}</strong>${esc(d)}</a></li>`).join('')}</ul>
</div></section>
</main>

<div class="barre-mobile cache" id="barre-mobile"><div><span id="bm-label"></span><strong id="bm-valeur"></strong></div><button class="bouton turquoise" type="button" data-tunnel>Être rappelé</button></div>
<dialog class="tunnel" id="tunnel" aria-labelledby="tunnel-titre">
  <div class="tunnel-tete"><p id="tunnel-etape">Étape 1 sur 3</p><button class="fermer" type="button" id="tunnel-fermer" aria-label="Fermer">×</button></div>
  <div class="progression"><i id="tunnel-barre" style="width:33%"></i></div>
  <form class="etape" id="form-projet" data-etape="1">
    <h2 id="tunnel-titre">Votre projet</h2>
    <p class="intro">Un conseiller reprend votre simulation et vous rappelle. Deux questions pour préparer l'appel.</p>
    <dl class="recap" id="recap"></dl>
    <label class="champ"><span>Où en êtes-vous ?</span><select id="avancement"><option>Je cherche un logement</option><option>J'ai trouvé un logement</option><option>Compromis ou contrat de réservation signé</option><option>Je me renseigne</option></select></label>
    <label class="champ"><span>Votre situation professionnelle</span><select id="situation"><option>Salarié en CDI</option><option>Fonctionnaire</option><option>Indépendant, profession libérale</option><option>Salarié en CDD ou intérim</option><option>Retraité</option><option>Autre situation</option></select></label>
    <button class="bouton" type="submit">Continuer</button>
  </form>
  <form class="etape cache" id="form-coord" data-etape="2" novalidate>
    <h2>Vos coordonnées</h2>
    <p class="intro">Vous recevrez un code par e-mail et un code par SMS pour confirmer la demande.</p>
    <div class="grille">
      <label class="champ"><span>Prénom</span><input name="prenom" autocomplete="given-name" required></label>
      <label class="champ"><span>Nom</span><input name="nom" autocomplete="family-name" required></label>
      <label class="champ large"><span>E-mail</span><input type="email" name="email" autocomplete="email" required></label>
      <label class="champ"><span>Mobile</span><input type="tel" name="telephone" autocomplete="tel" placeholder="06 12 34 56 78" required></label>
      <label class="champ"><span>Être rappelé</span><select name="creneau" id="t-creneau"><option value="indifferent">Dès que possible</option><option value="matin">En matinée</option><option value="midi">Entre 12 h et 14 h</option><option value="apresmidi">L'après-midi</option><option value="soir">En fin de journée</option></select></label>
      <label class="champ large"><span>Message (facultatif)</span><textarea name="message" maxlength="600"></textarea></label>
      <label class="piege" aria-hidden="true">Site web <input name="url_site" tabindex="-1" autocomplete="off"></label>
      <label class="case"><input type="checkbox" name="consentement"><span><b>J'accepte</b> que mes données soient utilisées pour étudier mon projet et être rappelé(e) à son sujet.</span></label>
      <label class="case"><input type="checkbox" name="partenaires"><span>J'accepte aussi que mes coordonnées et mon projet soient transmis à un partenaire (courtier ou banque) pour recevoir des propositions. Facultatif.</span></label>
    </div>
    <p class="message erreur cache" id="msg-coord" role="alert"></p>
    <button class="bouton" type="submit">Recevoir mes codes</button>
    <p class="rgpd">Vos données servent uniquement à traiter votre demande. Les demandes non confirmées sont effacées après 30 jours, les autres conservées au plus trois ans. Vous pouvez demander à les consulter, les corriger ou les effacer : voir la politique de confidentialité en bas de page. <button class="lien" type="button" id="retour-projet">Revenir au projet</button></p>
  </form>
  <div class="etape cache" data-etape="3">
    <h2>Confirmez vos coordonnées</h2>
    <p class="intro">Saisissez les deux codes à 6 chiffres que nous venons d'envoyer. Ils expirent dans 10 minutes.</p>
    <div class="code"><label class="champ"><span>Code reçu par e-mail à <span id="dest-email"></span></span><input id="code-email" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label><span class="etat" id="ok-email" aria-live="polite"></span></div>
    <button class="lien" type="button" data-renvoyer="email">Renvoyer le code</button>
    <div class="code"><label class="champ"><span>Code reçu par SMS au <span id="dest-sms"></span></span><input id="code-sms" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label><span class="etat" id="ok-sms" aria-live="polite"></span></div>
    <button class="lien" type="button" data-renvoyer="sms">Renvoyer le code</button>
    <p class="message cache" id="msg-codes" role="status"></p>
    <p class="rgpd">Pas reçu ? Vérifiez vos courriers indésirables. <button class="lien" type="button" id="changer-coord">Corriger mes coordonnées</button></p>
  </div>
  <div class="etape merci cache" data-etape="4">
    <div class="pastille" aria-hidden="true"><svg width="30" height="30" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#0B7268" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
    <h2>Demande envoyée</h2>
    <p class="intro">Merci. Un conseiller vous rappelle <span id="merci-creneau">dès que possible</span> avec votre simulation. Un e-mail de confirmation vient de vous être envoyé.</p>
    <button class="bouton clair" type="button" id="merci-fermer">Revenir à la simulation</button>
  </div>
</dialog>

<footer class="pied"><div class="conteneur">
  <div class="pied-grille">
    <div><strong>${S.nom}</strong><p>Simulateur indépendant de prêt immobilier. ${S.nom} n'est ni une banque ni un établissement de crédit : les simulations sont indicatives et ne constituent pas une offre de prêt. Un crédit vous engage et doit être remboursé. Vérifiez vos capacités de remboursement avant de vous engager.</p></div>
    <div><strong>Le site</strong><ul><li><a href="#simulateur">Simulateur</a></li><li><a href="#regles">Règles des banques</a></li><li><a href="#questions">Questions fréquentes</a></li><li><a href="${base}actualites/">Actualités</a></li></ul></div>
    <div><strong>Le réseau</strong><ul>${S.galaxie.map(([u, n]) => `<li><a href="${suivi(u)}">${esc(n)}</a></li>`).join('')}</ul></div>
  </div>
  <div class="pied-legal"><p>Sources des règles : Haut Conseil de stabilité financière (décision du 29 septembre 2021, maintenue), Service-public.fr.</p></div>
</div></footer>
<!--@DONNEES@-->
<script src="${base}assets/moteur.js"></script>
<script src="${base}assets/simulateur.js"></script>
<script src="${base}assets/tunnel.js"></script>
</body>
</html>
`;
}
module.exports = { page, FAQ };
