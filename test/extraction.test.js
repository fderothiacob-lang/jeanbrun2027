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

test('typologie donnée par le titre du tableau ou par le lien du lot ; nom « Programme neuf Ville ; Nom »', () => {
  const entete = '<thead><tr><th>N°</th><th>Surface</th><th>Étage</th><th>Prix</th></tr></thead>';
  const ligne = (ref, surf, prix, lien = '') => `<tr><td>${ref}</td><td>${surf} m²</td><td>1</td><td>${prix} €${lien}</td></tr>`;
  const html = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Programme neuf Brive-la-Gaillarde ; L&rsquo;Écrin"}</script></head><body>
    <div class="accordeon"><div class="tete"><span>Appartements 2 pièces</span> <span>de 38 m² à 42 m²</span> <span>à partir de 157 000 €</span></div>
      <div class="corps"><table>${entete}<tbody>${ligne('A01', 39, '163 000')}${ligne('A02', 41, '171 000', ' <a href="/programme/ecrin#plans">plan</a>')}</tbody></table></div></div>
    <h3 id="titre-maisons">Maisons 3 pièces (2 disponibles)</h3>
    <div aria-labelledby="titre-maisons"><div><table>${entete}<tbody>${ligne('B01', 68, '289 000')}</tbody></table></div></div>
    <p>Nos appartements du 2 au 4 pièces</p>
    <table>${entete}<tbody>${ligne('C01', 55, '240 000', ' <a href="/lots/lot-c01-t3">plan</a>')}${ligne('C02', 80, '330 000')}</tbody></table>
  </body></html>`;
  const r = X.extrairePage(html, 'https://demo.test/programme/ecrin');
  const par = Object.fromEntries(r.lots.map(l => [l.ref, l]));
  assert.deepStrictEqual(['A01', 'A02', 'B01', 'C01', 'C02'].map(k => par[k].pieces), [2, 2, 3, 3, null]);
  assert.strictEqual(par.B01.nature, 'maison');
  assert.strictEqual(par.A01.nature, undefined);
  assert.deepStrictEqual([r.programme.nom, r.programme.ville], ['L’Écrin', 'Brive-la-Gaillarde']);
  assert.strictEqual(X.programmeDepuisPage(require('cheerio').load('<title>Villa Marine - Promoteur Test</title>'), 'https://demo.test/v', []).nom, 'Villa Marine');
});
