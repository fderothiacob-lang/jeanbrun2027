'use strict';
/*
 * Construit le site « Meublé ou nu » en une seule page autonome :
 *   node satellites/meuble-ou-nu/build.js  →  dist/meuble-ou-nu/index.html
 * La page embarque le moteur du site (copie conforme du simulateur v10.7), les hypothèses Jeanbrun Relance,
 * le comparateur et les deux polices (Spectral, Inter), sans aucun appel extérieur.
 */
const fs = require('fs');
const path = require('path');
const racine = path.join(__dirname, '..', '..');
const R = p => fs.readFileSync(path.join(racine, p), 'utf8');
const Q = p => fs.readFileSync(path.join(__dirname, p), 'utf8');
const { AJOUT } = require('./moteur');

const POLICES = process.env.POLICES || '/home/claude/polices/node_modules';
const b64 = f => fs.readFileSync(path.join(POLICES, f)).toString('base64');
const polices = [
  `@font-face{font-family:Spectral;font-style:normal;font-weight:500;font-display:swap;src:url(data:font/woff2;base64,${b64('@fontsource/spectral/files/spectral-latin-500-normal.woff2')}) format('woff2')}`,
  `@font-face{font-family:Spectral;font-style:normal;font-weight:600;font-display:swap;src:url(data:font/woff2;base64,${b64('@fontsource/spectral/files/spectral-latin-600-normal.woff2')}) format('woff2')}`,
  `@font-face{font-family:'Inter Variable';font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${b64('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')}) format('woff2-variations')}`
].join('\n');

const modules = {
  hyp: R('config/hypotheses.js'),
  moteur: R('src/engine/simulateur-v10_7.js') + AJOUT,
  comparateur: Q('comparateur.js')
};
const carte = { '../../config/hypotheses': 'hyp', './moteur': 'moteur' };
const bundle = `(function () {
  const defs = {${Object.entries(modules).map(([k, src]) => `\n${JSON.stringify(k)}: function (module, exports, require) {\n${src}\n}`).join(',')}};
  const carte = ${JSON.stringify(carte)}, cache = {};
  function req(n) { const k = carte[n] || n; if (cache[k]) return cache[k].exports; const m = { exports: {} }; cache[k] = m; defs[k](m, m.exports, req); return m.exports; }
  window.MN = { C: req('comparateur') };
})();`;

let html = Q('page.html').replace('/*@POLICES@*/', () => polices)
  .replace('<!--@SCRIPTS@-->', () => `<script>${bundle}</script>\n<script>${Q('app.js')}</script>`);
const sortie = path.join(racine, 'dist', 'meuble-ou-nu');
fs.mkdirSync(sortie, { recursive: true });
fs.writeFileSync(path.join(sortie, 'index.html'), html);
console.log(`dist/meuble-ou-nu/index.html : ${Math.round(html.length / 1024)} Ko`);
