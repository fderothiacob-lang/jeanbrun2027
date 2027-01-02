'use strict';
/*
 * Articles quotidiens des trois sites, publiés sans redéploiement.
 *   articles/<site>/<slug>.html : un commentaire JSON (métadonnées) puis le corps de l'article.
 *   node scripts/articles.js --verifier   contrôle les articles
 *   node scripts/articles.js              contrôle, met en page et enregistre les pages dans le stockage du site
 *                                         (Netlify Blobs avec NETLIFY_SITE_ID et NETLIFY_AUTH_TOKEN ; data/blobs/ en local)
 * netlify/functions/articles.mjs les sert sur /actualites/. Les satellites relaient cette adresse (_redirects).
 * Un article daté d'un jour futur attend sa date. Pour en retirer un, supprimer son fichier.
 */
const fs = require('fs'), path = require('path');
const { createHash } = require('crypto');
const R = path.join(__dirname, '..');
const lire = p => fs.readFileSync(path.join(R, p), 'utf8');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const dateFr = d => { const [a, m, j] = d.split('-').map(Number); return `${j === 1 ? '1er' : j} ${MOIS[m - 1]} ${a}`; };
const JB = 'https://www.jeanbrun-relance.fr';
const NEUF = require('../satellites/tout-le-neuf/site');
const PRET = require('../satellites/pret-en-clair/site');

const SITES = {
  'jeanbrun-relance': { url: JB, nom: 'Jeanbrun Relance', accroche: 'Fiscalité, financement et transmission de l\'investissement locatif neuf.',
    cta: ['Combien vous coûterait chaque appartement ?', 'Le simulateur calcule votre effort d\'épargne mensuel pour les appartements neufs des principaux promoteurs, TVA à 10 % comprise.', '/#recherche', 'Calculer mon effort d\'épargne'] },
  'primoaccedant': { url: 'https://www.primoaccedant.com', nom: 'Mon premier appartement neuf', sous: 'Résidence principale neuve et PTZ', logo: '1<sup>er</sup>', 
    accroche: 'PTZ, financement, achat sur plan : les réponses aux questions des primo-accédants.',
    cta: ['Quel logement neuf pouvez-vous financer ?', 'Indiquez vos revenus et votre apport : le simulateur calcule votre PTZ et votre budget, puis les applique aux logements neufs en vente.', '/#outil', 'Calculer mon budget'], menu: [['/#outil', 'Mon budget'], ['/#ptz', 'Le PTZ']] },
  'lmnp-locationnue': { url: 'https://www.lmnp-locationnue.fr', nom: 'Meublé ou nu', sous: 'Comparateur LMNP et location nue', logo: 'M<sup>N</sup>', 
    accroche: 'LMNP, location nue, baux et plus-value : comprendre avant de choisir.',
    cta: ['Meublé ou nu : et avec vos chiffres ?', 'Le comparateur applique les règles 2027 à votre logement : impôts, effort d\'épargne et enrichissement net à la revente.', '/#outil', 'Comparer les deux régimes'], menu: [['/#outil', 'Comparateur'], ['/#regles', 'Les règles 2027']] },
  [NEUF.cle]: { url: NEUF.url, nom: NEUF.nom, sous: NEUF.sous, logo: 'n', theme: NEUF.theme,
    accroche: 'Prix, aides, garanties, financement : l\'actualité de l\'achat d\'un logement neuf, sans parti pris.',
    cta: ['Quels logements neufs sont en vente près de chez vous ?', 'Tous les appartements et maisons neufs des promoteurs, relevés tous les trois jours et classés selon vos critères.', '/#resultats', 'Chercher un logement neuf'],
    menu: [['/', 'Logements'], ['/pourquoi-le-neuf/', 'Pourquoi le neuf'], ['/financer/', 'Financer']] },
  [PRET.cle]: { url: PRET.url, nom: PRET.nom, sous: PRET.sous, theme: PRET.theme,
    logo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 5l8 6.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="6" y="15" width="12" height="3.2" rx="1.6" fill="#12B5A5"/></svg>',
    accroche: 'Taux, capacité d\'emprunt, PTZ, assurance : comprendre son prêt immobilier avant de le demander.',
    cta: ['Combien pouvez-vous emprunter ?', 'Capacité d\'emprunt, mensualité, PTZ et coût du crédit en temps réel, avec les règles des banques en 2027.', '/#simulateur', 'Simuler mon prêt'],
    menu: [['/#simulateur', 'Simulateur'], ['/#regles', 'Règles des banques']] }
};

function charger(site) {
  const d = path.join(R, 'articles', site);
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter(f => f.endsWith('.html')).map(f => {
    const s = fs.readFileSync(path.join(d, f), 'utf8'), m = s.match(/^<!--(\{[\s\S]*?\})-->\s*/);
    if (!m) throw new Error(`${site}/${f} : métadonnées absentes`);
    return { ...JSON.parse(m[1]), slug: f.replace(/\.html$/, ''), corps: s.slice(m[0].length), site };
  }).sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

function verifier(tous) {
  const err = [], vus = new Map();
  for (const a of tous) {
    const e = t => err.push(`${a.site}/${a.slug} : ${t}`);
    for (const k of ['date', 'titre', 'description', 'h1', 'court', 'resume', 'requete']) if (!a[k]) e(`champ ${k} manquant`);
    if (!/^[a-z0-9-]+$/.test(a.slug)) e('adresse invalide');
    if (!/^\d{4}-\d\d-\d\d$/.test(a.date || '')) e('date invalide');
    if ((a.titre || '').length > 62) e(`titre trop long (${a.titre.length})`);
    if ((a.description || '').length > 175) e(`description trop longue (${a.description.length})`);
    if (a.averifier) e('champ averifier interdit ici (dépôt public)');
    if (!(a.sources || []).length) e('aucune source');
    if ((a.faq || []).length < 3) e('moins de 3 questions');
    if (!a.corps.includes('<!--cta-->')) e('emplacement du bouton absent');
    if (/<h1|<script|\son\w+=|style=/i.test(a.corps)) e('balise interdite dans le corps');
    for (const l of [...(a.sources || []).map(x => x[1]), ...(a.lire || []).map(x => x[0])]) if (!/^(https:\/\/|\/)/.test(l)) e(`lien invalide ${l}`);
    for (const t of ['table', 'ul', 'ol', 'p', 'li', 'h2', 'strong', 'div']) {
      const o = (a.corps.match(new RegExp(`<${t}[ >]`, 'g')) || []).length, f = (a.corps.match(new RegExp(`</${t}>`, 'g')) || []).length;
      if (o !== f) e(`balise ${t} mal fermée (${o}/${f})`);
    }
    const mots = a.corps.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
    if (mots < 600) e(`trop court (${mots} mots)`);
    const r = (a.requete || '').toLowerCase();
    if (vus.has(r)) e(`même requête que ${vus.get(r)}`); vus.set(r, `${a.site}/${a.slug}`);
  }
  return err;
}

// libellés de colonnes repris sur mobile (contenu.css affiche chaque ligne en fiche)
const tableaux = h => h.replace(/<table>([\s\S]*?)<\/table>/g, (_, t) => {
  const th = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => m[1].replace(/<[^>]+>/g, ''));
  return `<div class="tableau"><table>${t.replace(/<tr>([\s\S]*?)<\/tr>/g, (x, l) => { let i = 0; return `<tr>${l.replace(/<td/g, () => `<td data-label="${esc(th[i++] || '')}"`)}</tr>`; })}</table></div>`;
});
const cta = c => `<aside class="cta-simu"><p class="cta-titre">${esc(c[0])}</p><p>${esc(c[1])}</p><a class="bouton" href="${c[2]}">${esc(c[3])}</a><p class="cta-note">Gratuit et sans inscription.</p></aside>`;
const suivi = (l, site) => l.startsWith(JB) && site !== 'jeanbrun-relance' ? `${l}?utm_source=${site}&amp;utm_medium=satellite&amp;utm_campaign=articles` : esc(l);
const cartes = l => `<ul class="cartes">${l.map(x => `<li><a href="${x[0]}"><strong>${esc(x[1])}</strong><span>${esc(x[2])}</span></a></li>`).join('')}</ul>`;

function pageArticle(a, S, tous) {
  const url = `${S.url}/actualites/${a.slug}`, org = { '@type': 'Organization', name: S.nom, url: `${S.url}/` };
  // les deux articles précédents : la page ne change pas à chaque nouvelle parution
  const n = tous.findIndex(x => x.slug === a.slug), autres = tous.slice(n + 1, n + 3).map(x => [`/actualites/${x.slug}`, x.court, x.resume]);
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BreadcrumbList', itemListElement: [['Accueil', '/'], ['Actualités', '/actualites/'], [a.court, `/actualites/${a.slug}`]].map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: S.url + x[1] })) },
    { '@type': 'Article', headline: a.h1, description: a.description, datePublished: a.date, dateModified: a.maj || a.date, inLanguage: 'fr-FR', mainEntityOfPage: url, author: org, publisher: org },
    { '@type': 'FAQPage', mainEntity: a.faq.map(q => ({ '@type': 'Question', name: q[0], acceptedAnswer: { '@type': 'Answer', text: q[1] } })) }] };
  return { url, titre: a.titre, description: a.description, type: 'article', ld, date: a.date, principal: `
    <nav class="ariane" aria-label="Fil d'Ariane"><ol><li><a href="/">Accueil</a></li><li><a href="/actualites/">Actualités</a></li><li aria-current="page">${esc(a.court)}</li></ol></nav>
    <article class="texte">
      <h1>${esc(a.h1)}</h1>
      <p class="maj">Publié le <time datetime="${a.date}">${dateFr(a.date)}</time>${a.maj ? `, mis à jour le ${dateFr(a.maj)}` : ''}</p>
${tableaux(a.corps).replace('<!--cta-->', cta(S.cta))}
      <section class="faq" aria-labelledby="faq-t"><h2 id="faq-t">Questions fréquentes</h2>${a.faq.map(q => `<h3>${esc(q[0])}</h3><p>${esc(q[1])}</p>`).join('')}</section>
      <h2>À lire aussi</h2>${cartes([...(a.lire || []).map(x => [suivi(x[0], a.site), x[1], x[2]]), ...autres])}
      <section class="sources"><h2>Sources</h2><ul>${a.sources.map(s => `<li><a href="${esc(s[1])}" rel="noopener" target="_blank">${esc(s[0])}</a></li>`).join('')}</ul></section>
      <p class="note">Article d'information, qui ne remplace pas l'avis d'un notaire, d'un expert-comptable ou d'un conseiller en gestion de patrimoine. Les exemples chiffrés sont indicatifs.</p>
    </article>` };
}
function pageListe(S, tous) {
  return { url: `${S.url}/actualites/`, titre: `Actualités et guides | ${S.nom}`, description: S.accroche, type: 'website', ld: null, principal: `
    <nav class="ariane" aria-label="Fil d'Ariane"><ol><li><a href="/">Accueil</a></li><li aria-current="page">Actualités</li></ol></nav>
    <div class="texte"><h1>Actualités et guides</h1><p>${esc(S.accroche)}</p>${cartes(tous.map(a => [`/actualites/${a.slug}`, a.court, `${a.resume} ${dateFr(a.date)}.`]))}</div>` };
}

const tete = p => `<title>${esc(p.titre)}</title>
<meta name="description" content="${esc(p.description)}">
<link rel="canonical" href="${p.url}">
<meta property="og:title" content="${esc(p.titre)}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:type" content="${p.type}">
<meta property="og:url" content="${p.url}">${p.date ? `\n<meta property="article:published_time" content="${p.date}">` : ''}`;
const ldJson = p => p.ld ? `<script type="application/ld+json">${JSON.stringify(p.ld).replace(/</g, '\\u003c')}</script>` : '';

// Jeanbrun Relance : l'en-tête et le pied d'une page existante, contenu remplacé
function habillageJeanbrun() {
  const m = lire('public/rentabilite/ptz-2027.html');
  const remplacer = (s, re, v) => { if (!re.test(s)) throw new Error(`modèle Jeanbrun : ${re} introuvable`); return s.replace(re, () => v); };
  return p => {
    let h = remplacer(m, /<title>[\s\S]*?<\/title>/, '@TETE@').replace(/<meta name="description"[^>]*>\n?|<link rel="canonical"[^>]*>\n?|<meta property="og:(title|description|type|url)"[^>]*>\n?|<meta property="article:published_time"[^>]*>\n?/g, '');
    h = remplacer(h, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, ldJson(p));
    h = remplacer(h, /<main class="contenu">[\s\S]*?<\/main>/, `<main class="contenu"><div class="conteneur contenu-in">${p.principal}</div></main>`);
    return h.replace('@TETE@', () => tete(p));
  };
}
const habillageSatellite = S => p => `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${tete(p)}
<meta property="og:locale" content="fr_FR">
<meta name="theme-color" content="${S.theme || '#0A2540'}">
<link rel="stylesheet" href="/assets/style.css">
<link rel="stylesheet" href="/assets/contenu.css">
<script src="/assets/mesure.js"></script>
${ldJson(p)}
</head>
<body class="page-contenu">
<header class="entete"><div class="conteneur entete-in">
  <a class="marque" href="/" aria-label="${esc(S.nom)}, accueil"><span class="logo" aria-hidden="true">${S.logo}</span><span class="mot">${esc(S.nom)}<small>${esc(S.sous)}</small></span></a>
  <nav aria-label="Sections">${[...S.menu, ['/actualites/', 'Actualités']].map(x => `<a href="${x[0]}"${x[0] === '/actualites/' ? ' aria-current="page"' : ''}>${x[1]}</a>`).join(' ')}</nav>
</div></header>
<main class="contenu"><div class="conteneur contenu-in">${p.principal}</div></main>
<footer class="pied"><div class="conteneur"><div class="pied-legal">
<p>${esc(S.nom)}, un site de la galaxie <a href="${JB}/">Jeanbrun Relance</a>. <a href="${JB}/mentions-legales">Mentions légales</a> · <a href="${JB}/confidentialite">Confidentialité</a> · <a href="#gerer-cookies" data-gerer-cookies>Gérer les cookies</a></p>
</div></div></footer>
</body>
</html>
`;

const urls = (S, tous) => [[`${S.url}/actualites/`, tous[0].date], ...tous.map(a => [`${S.url}/actualites/${a.slug}`, a.maj || a.date])].map(x => `  <url><loc>${x[0]}</loc><lastmod>${x[1]}</lastmod></url>\n`).join('');

// { index, sitemap, <slug> } → contenu complet de chaque page
function rendre(site, tous) {
  const S = SITES[site], habiller = site === 'jeanbrun-relance' ? habillageJeanbrun() : habillageSatellite(S);
  const pages = { index: habiller(pageListe(S, tous)), 'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls(S, tous)}</urlset>\n` };
  for (const a of tous) pages[a.slug] = habiller(pageArticle(a, S, tous));
  return pages;
}

async function publier(site, tous) {
  const m = require('../src/plateforme/stockage').magasin('articles');
  const pages = rendre(site, tous), avant = (await m.lire(`${site}__manifeste`)) || {}, apres = {};
  const retires = Object.keys(avant).filter(k => !(k in pages));
  if (retires.length > 5 && !process.argv.includes('--forcer')) throw new Error(`${site} : ${retires.length} pages disparaîtraient, publication bloquée (--forcer pour confirmer)`);
  let n = 0;
  for (const [k, corps] of Object.entries(pages)) {
    apres[k] = createHash('sha256').update(corps).digest('hex').slice(0, 16);
    if (avant[k] === apres[k]) continue;
    await m.ecrire(`${site}__${k}`, { corps }); n++;
  }
  await m.ecrire(`${site}__manifeste`, apres);
  for (const k of retires) await m.supprimer(`${site}__${k}`);
  console.log(`${site} : ${tous.length} article(s), ${n} page(s) mises à jour, ${retires.length} retirée(s)`);
}

module.exports = { SITES, charger, verifier, rendre, publier };

if (require.main === module) (async () => {
  const parSite = Object.fromEntries(Object.keys(SITES).map(s => [s, charger(s)]));
  const err = verifier(Object.values(parSite).flat());
  if (err.length) { console.error(err.join('\n')); process.exit(1); }
  console.log('Articles valides :', Object.entries(parSite).map(([s, l]) => `${s} ${l.length}`).join(', '));
  if (process.argv.includes('--verifier')) return;
  const jour = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date()).slice(0, 10);
  for (const [s, l] of Object.entries(parSite)) { const parus = l.filter(a => a.date <= jour); if (parus.length) await publier(s, parus); else console.log(`${s} : rien à paraître au ${jour}`); }
})().catch(e => { console.error(e.message); process.exit(1); });
