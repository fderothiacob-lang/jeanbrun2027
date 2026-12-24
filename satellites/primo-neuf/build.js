'use strict';
/*
 * Construit le site « Mon premier appartement neuf » (résidence principale neuve, primo-accession) en une page autonome :
 *   node satellites/primo-neuf/build.js            →  dist/primo-neuf/index.html et dist/mon-premier-appartement-neuf-netlify.zip
 *   node satellites/primo-neuf/build.js --apercu   →  dist/primo-neuf/apercu.html en plus, avec des programmes de
 *                                                     démonstration (fictifs) utilisés si l'API ne répond pas
 * La page embarque le moteur de financement (src/engine/primo-accession.js), la liste des départements et la police
 * du site (Plus Jakarta Sans). Elle lit l'offre et les paramètres de financement sur l'API de Jeanbrun Relance :
 *   PN_API=https://www.jeanbrun-relance.fr (par défaut)  →  /api/rp/offre et /api/rp/parametres
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const racine = path.join(__dirname, '..', '..');
const R = p => fs.readFileSync(path.join(racine, p), 'utf8');
const Q = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const API = (process.env.PN_API || 'https://www.jeanbrun-relance.fr').replace(/\/$/, '');

const POLICES = path.join(racine, 'public', 'fonts');
const b64 = f => fs.readFileSync(path.join(POLICES, f)).toString('base64');
const polices = [400, 600, 700, 800].map(w => `@font-face{font-family:'Plus Jakarta Sans';font-style:normal;font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64(`plus-jakarta-sans-latin-${w}-normal.woff2`)}) format('woff2')}`).join('\n');

function demo() {
  // base en mémoire avec les programmes de démonstration (config/demo.js), offre complète comme la collecte la publie
  process.env.DB_PATH = ':memory:';
  const journal = console.log; console.log = () => {};
  try {
    require(path.join(racine, 'scripts/seed-demo.js'));
    const { construire } = require(path.join(racine, 'scripts/exporter-offre.js'));
    const { compacter } = require(path.join(racine, 'src/plateforme/rp.js'));
    const o = compacter(construire({ demo: true, rp: true }), 'demo');
    // quelques maisons fictives, pour montrer le critère « Maison » dans l'aperçu
    const ref = o.programmes.find(p => p[5] === 'B2') || o.programmes.find(p => p[5] === 'B1') || o.programmes[0];
    if (ref) {
      const i = o.programmes.length;
      o.programmes.push(['Les Jardins du Verger', ref[1], ref[2], ref[3], ref[4], ref[5], ref[6], ref[7], null, '4e trimestre 2027', 0, ref[11]]);
      [['T3', 3, 78.5, 249000], ['T4', 4, 92.1, 289000], ['T4', 4, 96.4, 299000], ['T5', 5, 112.3, 349000]].forEach(([t, n, m2, prix], k) =>
        o.lots.push([`demo-maison-${k + 1}`, i, t, n, m2, null, prix, 0.2, null, null, 0, null, null, 1]));
    }
    return o;
  } finally { console.log = journal; }
}

function page({ apercu = false } = {}) {
  const modules = { financement: R('src/engine/primo-accession.js'), departements: R('src/lib/departements.js') };
  const bundle = `(function () {
  const defs = {${Object.entries(modules).map(([k, src]) => `\n${JSON.stringify(k)}: function (module, exports, require) {\n${src}\n}`).join(',')}};
  const cache = {};
  function req(k) { if (cache[k]) return cache[k].exports; const m = { exports: {} }; cache[k] = m; defs[k](m, m.exports, req); return m.exports; }
  window.PN = { F: req('financement'), DEP: req('departements'), API: ${JSON.stringify(API)}${apercu ? `, DEMO: ${JSON.stringify(demo()).replace(/</g, '\\u003c')}` : ''} };
})();`;
  return Q('page.html').replace('/*@POLICES@*/', () => polices)
    .replace('<!--@SCRIPTS@-->', () => `<script>${bundle}</script>\n<script>${Q('app.js')}</script>`);
}

const sortie = path.join(racine, 'dist', 'primo-neuf');
fs.mkdirSync(sortie, { recursive: true });
const html = page();
fs.writeFileSync(path.join(sortie, 'index.html'), html);
console.log(`dist/primo-neuf/index.html : ${Math.round(html.length / 1024)} Ko (API ${API})`);
if (process.argv.includes('--apercu')) {
  const a = page({ apercu: true });
  fs.writeFileSync(path.join(sortie, 'apercu.html'), a);
  console.log(`dist/primo-neuf/apercu.html : ${Math.round(a.length / 1024)} Ko (avec programmes de démonstration)`);
}
// archive à déposer dans l'onglet Deploys d'un site Netlify
const zip = path.join(racine, 'dist', 'mon-premier-appartement-neuf-netlify.zip');
fs.rmSync(zip, { force: true });
execFileSync('zip', ['-j', '-q', zip, path.join(sortie, 'index.html')]);
console.log('dist/mon-premier-appartement-neuf-netlify.zip');
