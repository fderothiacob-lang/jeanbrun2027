'use strict';
/*
 * Construit le site « Prêt en clair » : simulateur de prêt immobilier (résidence principale ou investissement locatif)
 * et demande de rappel vérifiée par e-mail et SMS.
 *   node satellites/pret-en-clair/build.js            →  dist/site-pret-en-clair/ et dist/pret-en-clair-netlify.zip
 *   node satellites/pret-en-clair/build.js --apercu   →  dist/pret-en-clair-apercu/ en plus : tunnel simulé (aucune donnée
 *                                                       envoyée, code 123456) et actualités en pages fixes
 * Taux et frais : console /admin/rp de Jeanbrun Relance (/api/rp/parametres). Demandes : /api/demandes du même site,
 * envoyées par e-mail (DEMANDES_EMAIL, sinon LEADS_EMAIL) et visibles dans /admin/demandes.
 */
const fs = require('fs'), path = require('path');
const S = require('./site');
const { page } = require('./page');
const { avecIndex, actualitesFixes } = require('../apercu');
const racine = path.join(__dirname, '..', '..');
const R = p => fs.readFileSync(path.join(racine, p), 'utf8');
const Q = p => fs.readFileSync(path.join(__dirname, p), 'utf8');

const moteur = () => `(function () {
  const module = { exports: {} };
  (function (module, exports) {
${R('src/engine/primo-accession.js')}
  })(module, module.exports);
  window.PC = Object.assign(window.PC || {}, { F: module.exports, API: ${JSON.stringify(S.api)} });
})();
`;
const BANDEAU = `.bandeau-cookies{position:fixed;z-index:2147483000;left:12px;right:12px;bottom:12px;max-width:760px;margin:0 auto;box-sizing:border-box;display:flex;align-items:center;gap:12px 18px;padding:12px 16px;background:#17133F;color:#fff;border-radius:14px;border:1px solid rgba(255,255,255,.2);box-shadow:0 8px 28px rgba(23,19,63,.35);font:14px/1.45 'Manrope',system-ui,sans-serif}
.bandeau-cookies[hidden]{display:none}.bandeau-cookies p{margin:0;flex:1 1 auto}.bandeau-cookies a{color:#7FE3D8;text-decoration:underline}
.bandeau-cookies-actions{display:flex;gap:10px;flex:0 0 auto}
.bandeau-cookies .bc-bouton{min-width:104px;min-height:40px;padding:8px 16px;border:0;border-radius:999px;background:#12B5A5;color:#17133F;font:800 14px/1.2 'Manrope',system-ui,sans-serif;cursor:pointer}
.bandeau-cookies .bc-bouton:hover{background:#0FA394}.bandeau-cookies .bc-bouton:focus-visible{outline:3px solid #fff;outline-offset:2px}
body.avec-bandeau-cookies{padding-bottom:96px}
@media (max-width:640px){body.avec-bandeau-cookies{padding-bottom:150px}.bandeau-cookies{left:8px;right:8px;bottom:8px;flex-direction:column;align-items:stretch;gap:8px;padding:10px 12px;font-size:13px;max-height:40vh;overflow-y:auto}.bandeau-cookies-actions .bc-bouton{flex:1 1 0;min-height:38px}}`;
// en-tête des pages d'actualités (scripts/articles.js) : logo en SVG
const ARTICLES = `\n.page-contenu .entete-in{min-height:68px}\n.page-contenu .entete nav{display:flex}\n@media (max-width:900px){.page-contenu .entete-in{flex-wrap:wrap;row-gap:6px;padding-top:12px;padding-bottom:8px}.page-contenu .entete nav{width:100%;overflow-x:auto;margin-left:-8px}}\n@media (max-width:700px){.page-contenu .entete nav a{padding:6px 8px;font-size:14px}}`;

const donnees = apercu => `<script>window.PC = { CLE: ${JSON.stringify(S.cle)}${apercu ? ', DEMO: true' : ''} };</script>`;
const html = apercu => page('').replace('<!--@DONNEES@-->', () => donnees(apercu));
const fichiers = () => ({
  'assets/pret.css': Q('pret.css'),
  'assets/style.css': Q('pret.css') + ARTICLES + '\n' + BANDEAU,
  'assets/moteur.js': moteur(),
  'assets/simulateur.js': Q('simulateur.js'),
  'assets/tunnel.js': Q('tunnel.js')
});

function apercu() {
  const sortie = path.join(racine, 'dist', 'pret-en-clair-apercu');
  fs.rmSync(sortie, { recursive: true, force: true });
  const ecrire = (f, s) => { const p = path.join(sortie, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
  ecrire('index.html', avecIndex(html(true)));
  for (const [f, s] of Object.entries(fichiers())) ecrire(f, s);
  ecrire('assets/contenu.css', R('public/assets/contenu.css'));
  fs.cpSync(path.join(__dirname, 'polices'), path.join(sortie, 'polices'), { recursive: true });
  const n = actualitesFixes(S.cle, sortie);
  console.log(`dist/pret-en-clair-apercu/ : aperçu (tunnel simulé) et ${n} actualité(s)`);
}

if (require.main === module) {
  require('../emballer')({
    pages: [{ chemin: '', html: html(false) }], cle: S.cle, url: S.url, archive: 'pret-en-clair-netlify.zip',
    fichiers: fichiers(), polices: { source: path.join(__dirname, 'polices'), cible: 'polices' }, bandeau: BANDEAU
  });
  if (process.argv.includes('--apercu')) apercu();
}
module.exports = { html, fichiers };
