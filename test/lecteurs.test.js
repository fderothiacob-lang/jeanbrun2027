'use strict';
/* Lecteurs propres aux promoteurs, testés sur des extraits relevés par le diagnostic de leurs sites (décembre 2026) */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { extrairePage } = require('../src/scraper/extraction');
const F = n => fs.readFileSync(path.join(__dirname, 'fixtures/lecteurs', n), 'utf8');

test('Procivis : lots listés « Appartement de 69,23 m² à 337 000 € - Réf. 003 »', () => {
  const r = extrairePage(F('procivis.html'), 'https://www.procivis.fr/acheter/programmes-neuf/occitanie/gard/uzes/tjvcejfw/1gjfbb46', { promoteur: { id: 'procivis' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.ok(r.lots.length >= 2);
  const l = r.lots.find(x => x.ref === '003');
  assert.deepStrictEqual([l.surface, l.prixAffiche, l.tvaAffichee], [69.23, 337000, 0.2]);
  assert.match(l.url, /^https:\/\/www\.procivis\.fr\/acheter\//);
});

test('Emerige : prix à TVA 20 % retenu, maisons écartées', () => {
  const r = extrairePage(F('emerige.html'), 'https://www.emerige.com/ile-de-france/92/neuilly-sur-seine/collection-pierret/', { promoteur: { id: 'emerige' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.strictEqual(r.lots.length, 1);
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].prixAffiche, r.lots[0].tvaAffichee, r.lots[0].etage], ['B302', 'T2', 41.1, 282474, 0.2, 3]);
});

test('Pichet : prix « à partir de » par typologie, avec la plus petite surface', () => {
  const r = extrairePage(F('pichet.html'), 'https://www.pichet.fr/programme-neuf/programme-immobilier-neuf-lormont-connexion-hestia', { promoteur: { id: 'pichet' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.deepStrictEqual(r.lots.map(l => [l.ref, l.typologie, l.surface, l.prixAffiche, l.typePrix]), [[null, 'T3', 61, 155805, 'a_partir_de'], ['B05', 'T4', 92, 230609, 'a_partir_de']]);
});

test('BNP Paribas Immobilier : grille de prix par lot, ville et département du titre', () => {
  const r = extrairePage(F('bnp.html'), 'https://logement.bnpparibas.fr/logement-neuf/central-view', { promoteur: { id: 'bnp-paribas-immobilier' } });
  assert.strictEqual(r.origine, 'lecteur');
  assert.strictEqual(r.lots.length, 30);
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].etage, r.lots[0].prixAffiche, r.lots[0].tvaAffichee], ['C0134', 'T3', 71.8, 1, 349000, 0.2]);
  assert.deepStrictEqual([r.programme.nom, r.programme.ville, r.programme.departementIndice], ['Central View', 'Nanterre', '92']);
});

test('Demathieu Bard : lignes data-numero, prix à TVA 20 %, ville et code postal de l’en-tête', () => {
  const r = extrairePage(F('demathieu.html'), 'https://demathieu-bard-immobilier.com/programme/la-hora-lyon-2eme-arrondissement-appartement-neuf/', { promoteur: { id: 'demathieu-bard-immobilier' } });
  assert.strictEqual(r.lots.length, 63);
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].annexes, r.lots[0].etage, r.lots[0].prixAffiche], ['3-A.4.1', 'T1', 38.1, 6.4, 4, 260000]);
  assert.deepStrictEqual([r.programme.nom, r.programme.codePostal], ['LA HORA', '69002']);
});

test('Icade : une carte par lot, prix à TVA 20 % retenu quand deux taux sont affichés', () => {
  const r = extrairePage(F('icade.html'), 'https://www.icade-immobilier.com/programmes-immobiliers-neufs-montmagny/althea,p32148', { promoteur: { id: 'icade' } });
  assert.strictEqual(r.lots.length, 26);
  assert.ok(r.lots.every(l => l.tvaAffichee === 0.2 && l.surface > 20));
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].etage, r.lots[0].prixAffiche], ['2001', 'T1', 32.37, 0, 194000]);
});

test('Vinci Immobilier : API des lots, seuls les appartements libres au prix du marché', () => {
  const json = [{ url: 'https://www.vinci-immobilier.com/api/offres/lotsV4/batch?site=v4&refProgs=TEST', data: JSON.parse(F('vinci.json')) }];
  const r = extrairePage('<html><body><h1>Mosaik</h1></body></html>', 'https://www.vinci-immobilier.com/trouver-son-logement/mosaik-116023', { promoteur: { id: 'vinci-immobilier' }, jsonIntercepte: json });
  assert.strictEqual(r.lots.length, 1, 'prix maîtrisé, réservé, maison, parking et résidence gérée écartés');
  assert.deepStrictEqual([r.lots[0].ref, r.lots[0].typologie, r.lots[0].surface, r.lots[0].annexes, r.lots[0].etage, r.lots[0].prixAffiche, r.lots[0].tvaAffichee], ['A203', 'T2', 42.5, 6.2, 2, 231000, 0.2]);
});

test('Exclusion des programmes BRS et PSLA', () => {
  const { programmeAccession } = require('../src/scraper/persistance');
  assert.strictEqual(programmeAccession({ nom: 'Résidence Garibaldi BRS' }), true);
  assert.strictEqual(programmeAccession({ nom: 'Les Jardins' }, 'https://x.fr/logement-neuf-psla-angers'), true);
  assert.strictEqual(programmeAccession({ nom: 'Les Venelles du Landy' }, 'https://www.eiffage-immobilier.fr/logement-neuf-st-denis-les-venelles-du-landy'), false);
});
