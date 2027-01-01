'use strict';
/* Archive Netlify d'un satellite : page d'accueil, styles des articles, robots, sitemap et relais de /actualites/
 * vers le site principal, qui garde les articles (scripts/articles.js). Les articles paraissent sans nouveau dépôt. */
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const R = path.join(__dirname, '..');
/* Mesure d'audience des satellites, tirée de public/assets/mesure.js : même propriété Google Analytics, un flux par site (FLUX) et même bandeau, mais rien n'est chargé depuis Google avant « Accepter ». */
const FLUX = { primoaccedant: 'G-L1BZVZVY4E', 'lmnp-locationnue': 'G-ZV4WXDMPVQ', 'tout-le-neuf': 'G-JSSB2EHKCN' };
/* Fichier de validation Search Console (compte de l'éditeur) : à garder en ligne, sinon Google retire l'accès. */
const VALIDATION = 'google225312b013e5896d.html';
function mesure(cle) {
  let s = fs.readFileSync(path.join(R, 'public/assets/mesure.js'), 'utf8');
  const r = (a, b) => { if (s.split(a).length !== 2) throw new Error(`mesure.js a changé, passage introuvable : ${a}`); s = s.replace(a, () => b); };
  r("  var s = document.createElement('script');", "  var charge = false;\n  function charger() {\n  if (charge) return;\n  charge = true;\n  var s = document.createElement('script');");
  r("allow_ad_personalization_signals: false });", "allow_ad_personalization_signals: false });\n  }\n  if (accepte) charger();");
  r("      accepte = true;\n      gtag('consent', 'update', { analytics_storage: 'granted' });", "      accepte = true;\n      gtag('consent', 'update', { analytics_storage: 'granted' });\n      charger();");
  if (FLUX[cle]) r("var ID = 'G-8FL23CXGCV';", `var ID = '${FLUX[cle]}';`);
  r('pour améliorer le simulateur', 'pour améliorer ce site');
  r('href="/confidentialite#cookies"', 'href="https://www.jeanbrun-relance.fr/confidentialite#cookies"');
  r("    suivreClics();\n", `    suivreClics();
    // première utilisation du simulateur, puis clics des articles vers le simulateur
    var utilise = false;
    document.addEventListener('change', function (e) {
      if (utilise || !accepte || !e.target.closest('main, section, form')) return;
      utilise = true; window.mesure('simulateur_utilise');
    });
    document.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.cta-simu .bouton')) window.mesure('clic_article_vers_simulateur', { article: location.pathname.slice(0, 100) });
    });
`);
  return s;
}
const styleBandeau = () => {
  const s = fs.readFileSync(path.join(R, 'public/assets/style.css'), 'utf8'), i = s.indexOf('.bandeau-cookies {');
  if (i < 0) throw new Error('styles du bandeau introuvables');
  return s.slice(i);
};
const BAS = `<p><a href="https://www.jeanbrun-relance.fr/mentions-legales">Mentions légales</a> · <a href="https://www.jeanbrun-relance.fr/confidentialite">Confidentialité</a> · <a href="#gerer-cookies" data-gerer-cookies>Gérer les cookies</a></p>`;

/* Options (sites à plusieurs pages, comme Tout le neuf) :
 *   pages   : [{ chemin: '' | 'financer/' | …, html }] au lieu de html (page d'accueil seule)
 *   fichiers: { 'assets/style.css': contenu, … } ajoutés ou remplaçant les fichiers par défaut
 *   polices : dossier copié tel quel dans le site, { source, cible } (par défaut public/fonts → fonts)
 *   bandeau : styles du bandeau cookies (par défaut ceux de Jeanbrun Relance) */
module.exports = function emballer({ html, pages, cle, url, archive, fichiers = {}, polices, bandeau }) {
  const d = path.join(R, 'dist', `site-${cle}`), zip = path.join(R, 'dist', archive);
  const ecrire = (f, s) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
  fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(zip, { force: true });
  const styleCookies = bandeau || styleBandeau();
  for (const { chemin, html: h } of pages || [{ chemin: '', html }]) {
    const page = h.replace(/(<meta name="description"[^>]*>)/, m => `${m}\n<link rel="canonical" href="${url}/${chemin}">\n<script src="/assets/mesure.js"></script>\n<style>${styleCookies}</style>`)
      .replace(/<div class="pied-legal">/, m => m + BAS);
    if (!page.includes(`href="${url}/${chemin}"`) || !page.includes('data-gerer-cookies')) throw new Error(`${chemin || 'accueil'} : balise canonical ou lien cookies non inséré`);
    ecrire(`${chemin}index.html`, page);
  }
  for (const f of ['style.css', 'contenu.css']) if (!fichiers[`assets/${f}`]) ecrire(`assets/${f}`, fs.readFileSync(path.join(R, 'public/assets', f)));
  for (const [f, contenu] of Object.entries(fichiers)) ecrire(f, contenu);
  ecrire('assets/mesure.js', mesure(cle));
  if (FLUX[cle]) ecrire(VALIDATION, `google-site-verification: ${VALIDATION}\n`);
  const P = polices || { source: path.join(R, 'public/fonts'), cible: 'fonts' };
  fs.cpSync(P.source, path.join(d, P.cible), { recursive: true });
  ecrire('_redirects', `/actualites https://www.jeanbrun-relance.fr/api/articles/${cle}/ 200\n/actualites/* https://www.jeanbrun-relance.fr/api/articles/${cle}/:splat 200\n`);
  ecrire('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${url}/sitemap.xml\nSitemap: ${url}/actualites/sitemap.xml\n`);
  ecrire('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${(pages || [{ chemin: '' }]).map(p => `  <url><loc>${url}/${p.chemin}</loc></url>\n`).join('')}</urlset>\n`);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: d });
  console.log(`dist/${archive}`);
};
