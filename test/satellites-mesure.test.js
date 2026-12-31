'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { JSDOM } = require('jsdom');
const R = path.join(__dirname, '..');
test('satellites : Google Analytics chargé seulement après « Accepter », refus et retrait possibles', () => {
  for (const [s, d] of [['primo-neuf', 'primoaccedant'], ['meuble-ou-nu', 'lmnp-locationnue']]) {
    execFileSync(process.execPath, [path.join(R, 'satellites', s, 'build.js')], { stdio: 'ignore' });
    const dossier = path.join(R, 'dist', `site-${d}`), js = fs.readFileSync(path.join(dossier, 'assets/mesure.js'), 'utf8');
    assert.ok(fs.readFileSync(path.join(dossier, 'index.html'), 'utf8').includes('<script src="/assets/mesure.js"></script>'));
    const ouvrir = () => { const w = new JSDOM('<body><main><input id="x"></main><a href="#" data-gerer-cookies>Gérer</a></body>', { url: `https://www.${d}.test/`, runScripts: 'outside-only' }).window; w.eval(js); w.document.dispatchEvent(new w.Event('DOMContentLoaded')); return w; };
    const google = w => w.document.querySelectorAll('script[src*="googletagmanager"]').length;
    let w = ouvrir(); assert.strictEqual(google(w), 0);
    w.document.querySelector('[data-choix=non]').click(); assert.strictEqual(google(w), 0);
    w.document.querySelector('[data-gerer-cookies]').click(); assert.strictEqual(w.document.querySelector('.bandeau-cookies').hidden, false);
    w.document.querySelector('[data-choix=oui]').click(); assert.strictEqual(google(w), 1);
    w.document.querySelector('#x').dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.ok(w.dataLayer.some(a => a[1] === 'simulateur_utilise'));
  }
});
