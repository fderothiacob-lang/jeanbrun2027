'use strict';
/* Archive Netlify d'un satellite : page d'accueil, styles des articles, robots, sitemap et relais de /actualites/
 * vers le site principal, qui garde les articles (scripts/articles.js). Les articles paraissent sans nouveau dépôt. */
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const R = path.join(__dirname, '..');
module.exports = function emballer({ html, cle, url, archive }) {
  const d = path.join(R, 'dist', `site-${cle}`), zip = path.join(R, 'dist', archive);
  const ecrire = (f, s) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
  fs.rmSync(d, { recursive: true, force: true }); fs.rmSync(zip, { force: true });
  const page = html.replace(/(<meta name="description"[^>]*>)/, m => `${m}\n<link rel="canonical" href="${url}/">`);
  if (!page.includes(`href="${url}/"`)) throw new Error('balise canonical non insérée');
  ecrire('index.html', page);
  for (const f of ['style.css', 'contenu.css']) ecrire(`assets/${f}`, fs.readFileSync(path.join(R, 'public/assets', f)));
  fs.cpSync(path.join(R, 'public/fonts'), path.join(d, 'fonts'), { recursive: true });
  ecrire('_redirects', `/actualites https://www.jeanbrun-relance.fr/api/articles/${cle}/ 200\n/actualites/* https://www.jeanbrun-relance.fr/api/articles/${cle}/:splat 200\n`);
  ecrire('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${url}/sitemap.xml\nSitemap: ${url}/actualites/sitemap.xml\n`);
  ecrire('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${url}/</loc></url>\n</urlset>\n`);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: d });
  console.log(`dist/${archive}`);
};
