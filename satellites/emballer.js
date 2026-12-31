'use strict';
/* Archive Netlify d'un satellite : page d'accueil, styles des articles, robots, sitemap et relais de /actualites/
 * vers le site principal, qui garde les articles (scripts/articles.js). Les articles paraissent sans nouveau dépôt. */
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const R = path.join(__dirname, '..');
/* Mesure d'audience des satellites, tirée de public/assets/mesure.js : même propriété Google Analytics (les sites s'y
 * distinguent par leur nom d'hôte) et même bandeau, mais rien n'est chargé depuis Google avant « Accepter ». */
function mesure() {
  let s = fs.readFileSync(path.join(R, 'public/assets/mesure.js'), 'utf8');
  const r = (a, b) => { if (s.split(a).length !== 2) throw new Error(`mesure.js a changé, passage introuvable : ${a}`); s = s.replace(a, () => b); };
  r("  var s = document.createElement('script');", "  var charge = false;\n  function charger() {\n  if (charge) return;\n  charge = true;\n  var s = document.createElement('script');");
  r("allow_ad_personalization_signals: false });", "allow_ad_personalization_signals: false });\n  }\n  if (accepte) charger();");
  r("      accepte = true;\n      gtag('consent', 'update', { analytics_storage: 'granted' });", "      accepte = true;\n      gtag('consent', 'update', { analytics_storage: 'granted' });\n      charger();");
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

module.exports = function emballer({ html, cle, url, archive }) {
  const d = path.join(R, 'dist', `site-${cle}`), zip = path.join(R, 'dist', archive);
  const ecrire = (f, s) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
  fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(zip, { force: true });
  const page = html.replace(/(<meta name="description"[^>]*>)/, m => `${m}\n<link rel="canonical" href="${url}/">\n<script src="/assets/mesure.js"></script>\n<style>${styleBandeau()}</style>`)
    .replace(/<div class="pied-legal">/, m => m + BAS);
  if (!page.includes(`href="${url}/"`) || !page.includes('data-gerer-cookies')) throw new Error('balise canonical ou lien cookies non inséré');
  ecrire('index.html', page);
  for (const f of ['style.css', 'contenu.css']) ecrire(`assets/${f}`, fs.readFileSync(path.join(R, 'public/assets', f)));
  ecrire('assets/mesure.js', mesure());
  fs.cpSync(path.join(R, 'public/fonts'), path.join(d, 'fonts'), { recursive: true });
  ecrire('_redirects', `/actualites https://www.jeanbrun-relance.fr/api/articles/${cle}/ 200\n/actualites/* https://www.jeanbrun-relance.fr/api/articles/${cle}/:splat 200\n`);
  ecrire('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${url}/sitemap.xml\nSitemap: ${url}/actualites/sitemap.xml\n`);
  ecrire('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${url}/</loc></url>\n</urlset>\n`);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: d });
  console.log(`dist/${archive}`);
};
