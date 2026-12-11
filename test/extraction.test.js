'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const X = require('../src/scraper/extraction');
const lire = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('lots dans __NEXT_DATA__ : vendus et parkings écartés, prix TVA 20 % préféré', () => {
  const r = X.extrairePage(lire('programme-next.html'), 'https://demo.test/p/lac');
  assert.strictEqual(r.lots.length, 3);
  assert.ok(!r.lots.some(l => l.ref === 'B001'));
  const t4 = r.lots.find(l => l.ref === 'B305');
  assert.strictEqual(t4.prixAffiche, 405000); assert.strictEqual(t4.tvaAffichee, 0.2);
  assert.strictEqual(r.programme.codePostal, '33300');
  assert.strictEqual(r.programme.livraison, '4e trimestre 2027');
});

test('lots en JSON-LD schema.org (Apartment + Offer)', () => {
  const r = X.extrairePage(lire('programme-jsonld.html'), 'https://demo.test/p/belvedere');
  assert.strictEqual(r.lots.length, 2);
  assert.deepStrictEqual(r.lots.map(l => l.prixAffiche).sort(), [264900, 355000]);
  assert.strictEqual(r.programme.ville, 'Lyon');
});

test('grille de prix HTML', () => {
  const r = X.extrairePage(lire('programme-tableau.html'), 'https://demo.test/villa-marine');
  assert.strictEqual(r.lots.length, 2);
  assert.strictEqual(r.lots[0].annexes, 7);
  assert.strictEqual(r.lots[0].url, 'https://demo.test/villa-marine/lot-101');
  assert.strictEqual(r.programme.codePostal, '83000');
});

test('analyse des prix, surfaces et typologies', () => {
  assert.strictEqual(X.parsePrix('249 900 €'), 249900);
  assert.strictEqual(X.parsePrix('À partir de 189.000€ TTC'), 189000);
  assert.strictEqual(X.parsePrix('312 k€'), 312000);
  assert.strictEqual(X.parseSurface('45,30 m²'), 45.3);
  assert.deepStrictEqual(X.parseTypologie('Studio'), { typologie: 'T1', pieces: 1 });
  assert.deepStrictEqual(X.parseTypologie('3 pièces'), { typologie: 'T3', pieces: 3 });
  assert.strictEqual(X.parseEtage('RDC'), 0);
});

test('perspectives du programme : galerie, Open Graph et JSON ; logos, plans et autres programmes écartés', () => {
  const r = X.extrairePage(lire('programme-next.html'), 'https://demo.test/programmes/lac');
  const im = r.programme.images;
  assert.strictEqual(r.programme.image, 'https://demo.test/img/lac.jpg', 'le visuel Open Graph choisi par le promoteur en premier');
  assert.ok(im.includes('https://demo.test/medias/jardins-du-lac/perspective-aerienne-2400.jpg'), 'lien plein écran de la galerie');
  assert.ok(im.includes('https://demo.test/medias/jardins-du-lac/vue-jardin-1600x1000.jpg'), 'plus grande image du srcset');
  assert.ok(im.includes('https://cdn.demo.test/jardins-du-lac/perspective-entree.webp'), 'visuel des données JSON');
  assert.ok(!im.some(u => /logo|plan|picto|autre|footer|480\.jpg|600x400/.test(u)), 'aucun logo, plan, pictogramme, vignette ou visuel d’un autre programme');
});
