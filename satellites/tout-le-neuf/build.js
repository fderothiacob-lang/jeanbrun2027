'use strict';
/*
 * Construit le site « Tout le neuf » : logements neufs de tous les promoteurs, avantages du neuf, simulateur de
 * financement et actualités.
 *   node satellites/tout-le-neuf/build.js            →  dist/site-tout-le-neuf/ et dist/tout-le-neuf-netlify.zip
 *   node satellites/tout-le-neuf/build.js --apercu   →  dist/tout-le-neuf-apercu/ en plus : même site avec des programmes
 *                                                       de démonstration (fictifs) et les actualités en pages fixes
 * Les pages lisent l'offre et les taux sur l'API de Jeanbrun Relance (NEUF_API, par défaut https://www.jeanbrun-relance.fr) :
 * /api/rp/offre (offre complète, sans limite de prix ni de typologie) et /api/rp/parametres (console /admin/rp).
 * Adresse publique du site : NEUF_URL (voir site.js). Les clics vers les promoteurs passent par /go/rp/<lot>?o=tout-le-neuf.
 */
const fs = require('fs'), path = require('path');
const S = require('./site');
const { pageLogements, pagePourquoi, pageFinancer } = require('./pages');
const racine = path.join(__dirname, '..', '..');
const R = p => fs.readFileSync(path.join(racine, p), 'utf8');
const Q = p => fs.readFileSync(path.join(__dirname, p), 'utf8');

// moteur de financement et départements, en un script pour le navigateur
const moteur = () => `(function () {
  const defs = {${Object.entries({ financement: R('src/engine/primo-accession.js'), departements: R('src/lib/departements.js') }).map(([k, src]) => `\n${JSON.stringify(k)}: function (module, exports, require) {\n${src}\n}`).join(',')}};
  const cache = {};
  function req(k) { if (cache[k]) return cache[k].exports; const m = { exports: {} }; cache[k] = m; defs[k](m, m.exports, req); return m.exports; }
  window.TN = Object.assign(window.TN || {}, { F: req('financement'), DEP: req('departements'), API: ${JSON.stringify(S.api)} });
})();
`;
const css = () => Q('neuf.css').replace(/@POLICES@/g, '../polices');
// bandeau cookies de la mesure d'audience, aux couleurs du site
const BANDEAU = `.bandeau-cookies{position:fixed;z-index:2147483000;left:12px;right:12px;bottom:12px;max-width:760px;margin:0 auto;box-sizing:border-box;display:flex;align-items:center;gap:12px 18px;padding:12px 16px;background:#092E27;color:#fff;border-radius:10px;border:1px solid rgba(255,255,255,.2);box-shadow:0 8px 28px rgba(9,46,39,.35);font:14px/1.45 'Schibsted Grotesk',system-ui,sans-serif}
.bandeau-cookies[hidden]{display:none}.bandeau-cookies p{margin:0;flex:1 1 auto}.bandeau-cookies a{color:#D6F26B;text-decoration:underline}
.bandeau-cookies-actions{display:flex;gap:10px;flex:0 0 auto}
.bandeau-cookies .bc-bouton{min-width:104px;min-height:40px;padding:8px 16px;border:0;border-radius:6px;background:#D6F26B;color:#092E27;font:700 14px/1.2 'Schibsted Grotesk',system-ui,sans-serif;cursor:pointer}
.bandeau-cookies .bc-bouton:hover{background:#BFDC4C}.bandeau-cookies .bc-bouton:focus-visible{outline:3px solid #fff;outline-offset:2px}
body.avec-bandeau-cookies{padding-bottom:96px}
@media (max-width:640px){body.avec-bandeau-cookies{padding-bottom:150px}.bandeau-cookies{left:8px;right:8px;bottom:8px;flex-direction:column;align-items:stretch;gap:8px;padding:10px 12px;font-size:13px;max-height:40vh;overflow-y:auto}.bandeau-cookies-actions .bc-bouton{flex:1 1 0;min-height:38px}}`;

const PAGES = [['', pageLogements, ''], ['pourquoi-le-neuf/', pagePourquoi, '../'], ['financer/', pageFinancer, '../']];
const donnees = (base, apercu) => `<script>window.TN = { BASE: ${JSON.stringify(base)}${apercu ? ", INDEX: 'index.html'" : ''} };</script>${apercu ? `\n<script src="${base}assets/demo.js"></script>` : ''}`;
const pages = apercu => PAGES.map(([chemin, f, base]) => ({ chemin, html: f(base).replace('<!--@DONNEES@-->', () => donnees(base, apercu)) }));
const fichiers = () => ({
  'assets/neuf.css': css(),
  'assets/style.css': css() + '\n' + BANDEAU,  // feuille des pages d'actualités (scripts/articles.js), avec contenu.css
  'assets/moteur.js': moteur(),
  'assets/commun.js': Q('commun.js'),
  'assets/logements.js': Q('logements.js'),
  'assets/financer.js': Q('financer.js')
});

/* ---------- aperçu : programmes de démonstration et actualités en pages fixes ---------- */
function demo() {
  process.env.DB_PATH = ':memory:';
  const journal = console.log; console.log = () => {};
  try {
    require(path.join(racine, 'scripts/seed-demo.js'));
    const { construire } = require(path.join(racine, 'scripts/exporter-offre.js'));
    const { compacter } = require(path.join(racine, 'src/plateforme/rp.js'));
    const o = compacter(construire({ demo: true, rp: true }), 'demo');
    for (const p of o.programmes) if (!o.promoteurs[p[1]]) o.promoteurs[p[1]] = String(p[1]).replace(/^demo-/, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    // quelques logements en TVA réduite et des maisons, pour montrer tous les cas dans l'aperçu
    o.lots.filter((l, i) => i % 9 === 0).forEach(l => { l[8] = Math.round(l[6] / 1.2 * 1.055 / 100) * 100; l[9] = 0.055; });
    const ref = o.programmes.find(p => p[5] === 'B2') || o.programmes[0];
    const i = o.programmes.length;
    o.programmes.push(['Les Jardins du Verger', ref[1], ref[2], ref[3], ref[4], ref[5], ref[6], ref[7], null, '4e trimestre 2027', 0, ref[11]]);
    [['T3', 3, 78.5, 249000, 120], ['T4', 4, 92.1, 289000, 210], ['T5', 5, 112.3, 349000, 260]].forEach(([t, n, m2, prix, jardin], k) =>
      o.lots.push([`demo-maison-${k + 1}`, i, t, n, m2, 0, prix, 0.2, null, null, 0, null, jardin, 1]));
    o.maj = new Date().toISOString();
    return o;
  } finally { console.log = journal; }
}
function actualitesFixes(sortie) {
  const A = require(path.join(racine, 'scripts/articles.js'));
  const tous = A.charger(S.cle);
  if (!tous.length) return 0;
  const p = A.rendre(S.cle, tous);
  // liens absolus du site rendus relatifs (aperçu servi sans le relais /actualites/ du site en ligne)
  const relatif = (h, pre) => h.replace(/(href|src)="\/(?!\/)([^"]*)"/g, (_, a, u) => {
    const [chemin, ancre = ''] = u.split('#');
    const c = /^actualites\/[a-z0-9-]+$/.test(chemin) ? chemin + '/' : chemin;
    return `${a}="${pre}${c}${ancre ? '#' + ancre : ''}"`;
  }).replace('/assets/mesure.js', `${pre}assets/vide.js`);
  fs.mkdirSync(path.join(sortie, 'actualites'), { recursive: true });
  fs.writeFileSync(path.join(sortie, 'actualites/index.html'), avecIndex(relatif(p.index, '../')));
  for (const a of tous) {
    fs.mkdirSync(path.join(sortie, 'actualites', a.slug), { recursive: true });
    fs.writeFileSync(path.join(sortie, 'actualites', a.slug, 'index.html'), avecIndex(relatif(p[a.slug], '../../')));
  }
  return tous.length;
}
// aperçu servi sans réécriture d'adresse : les liens vers un dossier visent son index.html
const avecIndex = h => h.replace(/(href)="((?!https?:|\/|#|mailto:|data:)[^"?#]*\/|\.\/)((?:[?#][^"]*)?)"/g, (_, a, u, q) => `${a}="${u === './' ? '' : u}index.html${q}"`);
function apercu() {
  const sortie = path.join(racine, 'dist', 'tout-le-neuf-apercu');
  fs.rmSync(sortie, { recursive: true, force: true });
  const ecrire = (f, s) => { const p = path.join(sortie, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
  for (const { chemin, html } of pages(true)) ecrire(`${chemin}index.html`, avecIndex(html));
  for (const [f, s] of Object.entries(fichiers())) ecrire(f, s);
  ecrire('assets/contenu.css', R('public/assets/contenu.css'));
  ecrire('assets/vide.js', '');
  ecrire('assets/demo.js', `window.TN = Object.assign(window.TN || {}, { DEMO: ${JSON.stringify(demo()).replace(/</g, '\\u003c')} });`);
  fs.cpSync(path.join(__dirname, 'polices'), path.join(sortie, 'polices'), { recursive: true });
  const n = actualitesFixes(sortie);
  console.log(`dist/tout-le-neuf-apercu/ : aperçu avec programmes de démonstration et ${n} actualité(s)`);
}

if (require.main === module) {
  require('../emballer')({
    pages: pages(false), cle: S.cle, url: S.url, archive: 'tout-le-neuf-netlify.zip',
    fichiers: fichiers(), polices: { source: path.join(__dirname, 'polices'), cible: 'polices' }, bandeau: BANDEAU
  });
  if (process.argv.includes('--apercu')) apercu();
}
module.exports = { pages, fichiers };
