'use strict';
/* Commune des programmes dont la page ne la donne pas : coordonnées, adresse de la page, nom du programme */
process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const { ouvrir } = require('../src/db');
const { normaliser } = require('../src/lib/geo');
const { completerCommunes, departementsIndiques } = require('../src/lib/localisation');

const COMMUNES = [
  ['94068', "Saint-Maur-des-Fossés", '94100,94210', '94', 45, 48.80, 2.49],
  ['33550', "Villenave-d'Ornon", '33140', '33', 45, 44.78, -0.57],
  ['73034', 'Beaufort', '73270', '73', 45, 45.72, 6.57],
  ['39043', 'Beaufort', '39190', '39', 45, 46.58, 5.43],
  ['17200', 'Landes', '17380', '17', 45, 46.00, -0.78],
  ['59392', 'Maubeuge', '59600', '59', 45, 50.28, 3.97],
  ['76351', 'Le Havre', '76600,76610,76620', '76', 45, 49.49, 0.11],
  ['14474', "Pont-l'Évêque", '14130', '14', 45, 49.29, 0.18],
  ['60506', "Pont-l'Évêque", '60400', '60', 45, 49.57, 2.98],
  ['14715', 'Trouville-sur-Mer', '14360', '14', 45, 49.37, 0.08],
  ['04077', "L'Escale", '04160', '04', 45, 44.08, 6.02],
  ['34032', 'Béziers', '34500', '34', 45, 43.34, 3.22]
];

test.before(() => {
  const d = ouvrir();
  const st = d.prepare('INSERT INTO communes (code_insee, nom, nom_norm, codes_postaux, departement, zone, lat, lng) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const [c, nom, cps, dep, , lat, lng] of COMMUNES) st.run(c, nom, normaliser(nom), cps, dep, 'B1', lat, lng);
  const prog = d.prepare("INSERT INTO programmes (id, promoteur_id, nom, url, lat, lng, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, 'x', 'x')");
  [
    ['geo', 'sully', 'BEAUFORT', 'https://sully.test/programme/495-loree/', 45.72, 6.57],
    ['havre', 'sedelka', 'LE CLOS ADÈLE', 'https://sedelka.test/programmes/normandie/seine-maritime/le-havre/le-clos-adele', null, null],
    ['ornon', 'afc', 'Les Ornes du Lac', 'https://afc.test/programme-immobilier/villenave-dornon/les-ornes-du-lac/', null, null],
    ['stmaur', 'mdh', 'Villa Christina', 'https://mdh.test/nos-programmes-neufs/val-de-marne-94/saint-maur-des-fosses/villa-christina-saint-maur-des-fosses-23781.html', null, null],
    ['samara', 'creer', 'Le Samara à Maubeuge', 'https://creer.test/programmes-villes/le-samara/', null, null],
    ['beaufort-seul', 'inconnu', 'BEAUFORT', 'https://inconnu.test/programme/12-x/', null, null],
    ['landes', 'erisma', 'Villa des Landes', 'https://erisma.test/programme-erisma/villa-des-landes/', null, null],
    ['escale', 'kapalia', "L'escale", 'https://kapalia.test/programmes/lescale/', null, null],
    ['trouville', 'terralia', 'Résidence', 'https://terralia.test/property/une-residence-a-trouville-sur-mer/', null, null],
    ['pontleveque', 'terralia', 'Les Rives', 'https://terralia.test/property/une-residence-de-prestige-a-pont-leveque/', null, null],
    ['beziers', 'angelotti', 'AMBRE 2', 'https://angelotti.test/programme-neuf/34-beziers-amb-ambre-2.html', null, null]
  ].forEach(p => prog.run(...p));
});

test('départements écrits dans l’adresse de la page', () => {
  assert.deepStrictEqual([...departementsIndiques('https://x.fr/a/val-de-marne-94/saint-maur/p.html')], ['94']);
  assert.deepStrictEqual([...departementsIndiques('https://x.fr/programmes/normandie/calvados/epron/le-domaine')], ['14']);
  assert.deepStrictEqual([...departementsIndiques('https://x.fr/ile-de-france/78/poissy/le-clos/')], ['78']);
  assert.deepStrictEqual([...departementsIndiques('https://x.fr/programmes/residence-horizon-27/')], []);
});

test('commune retrouvée par les coordonnées, l’adresse ou le nom ; indices faibles ou ambigus écartés', async () => {
  const appels = [];
  const chercher = async u => { appels.push(u); return { ok: true, json: async () => (/lat=45\.72/.test(u) ? [{ code: '73034' }] : []) }; };
  const journal = { log: () => {}, warn: () => {} };
  const bilan = await completerCommunes({ chercher, journal });
  const ville = id => ({ ...ouvrir().prepare('SELECT ville, departement, code_postal FROM programmes WHERE id = ?').get(id) });
  assert.deepStrictEqual(ville('geo'), { ville: 'Beaufort', departement: '73', code_postal: '73270' });
  assert.strictEqual(ville('havre').ville, 'Le Havre');
  assert.strictEqual(ville('ornon').ville, "Villenave-d'Ornon");
  assert.strictEqual(ville('stmaur').ville, 'Saint-Maur-des-Fossés');
  assert.strictEqual(ville('samara').ville, 'Maubeuge');
  assert.strictEqual(ville('trouville').ville, 'Trouville-sur-Mer');
  assert.deepStrictEqual(ville('pontleveque'), { ville: "Pont-l'Évêque", departement: '14', code_postal: '14130' }, 'homonyme départagé par l’autre programme du promoteur');
  assert.strictEqual(ville('beziers').ville, 'Béziers');
  for (const id of ['beaufort-seul', 'landes', 'escale']) assert.strictEqual(ville(id).ville, null, id);
  assert.strictEqual(bilan.parPoint, 1);
  assert.strictEqual(bilan.restants.length, 3);
  // réponse gardée : pas de nouvelle question pour le même point
  ouvrir().prepare("UPDATE programmes SET code_insee = NULL, ville = NULL WHERE id = 'geo'").run();
  await completerCommunes({ ids: ['sully'], chercher, journal });
  assert.strictEqual(appels.length, 1);
  assert.strictEqual(ville('geo').ville, 'Beaufort');
});
