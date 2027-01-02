'use strict';
/* Grilles de prix et flux fournis par les promoteurs (Excel, CSV, XML) : lecture, import en base, publication */
process.env.DB_PATH = ':memory:';
process.env.STOCKAGE = 'fichiers';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.STOCKAGE_DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-flux-'));
const { analyser, nombre, taux, typologie, etage, codePostal, livraison } = require('../src/scraper/flux-lecture');
const F = n => fs.readFileSync(path.join(__dirname, 'fixtures/flux', n));
const SITE = { site: 'https://www.lnc.fr' };
const resume = a => a.programmes.map(p => [p.nom, p.codePostal, p.lots.map(l => [l.ref, l.typologie, l.surface, l.etage, l.prixAffiche, l.tvaAffichee])]);

test('valeurs : nombres français et anglais, TVA, typologies, étages, codes postaux, livraison', () => {
  assert.deepStrictEqual(['175 000 €', '175.000', '175,000', '175 000,50', '43,24', 43.24, '1.250.000', '175000.5', '', null].map(nombre),
    [175000, 175000, 175000, 175000.5, 43.24, 43.24, 1250000, 175000.5, null, null]);
  assert.deepStrictEqual(['20 %', 0.2, '5,5 %', 5.5, 10, '7%', 'x'].map(taux), [0.2, 0.2, 0.055, 0.055, 0.1, 0.07, null]);
  assert.deepStrictEqual(['Studio', 'T2', '2 pièces', 'F3', 3, 'T2 bis'].map(v => typologie(v).typologie), ['T1', 'T2', 'T2', 'T3', 'T3', 'T2']);
  assert.deepStrictEqual(['RDC', 'R+2', '1er', '3e étage', 4, ''].map(etage), [0, 2, 1, 3, 4, null]);
  assert.deepStrictEqual([6000, '06000', '92100', 'Nice 06000', ''].map(codePostal), ['06000', '06000', '92100', '06000', null]);
  assert.strictEqual(livraison(46966), '3e trimestre 2028'); // date Excel du 15/08/2028
});

test('modèle Excel rempli : colonnes reconnues, lots indisponibles ou incomplets écartés', () => {
  const a = analyser(F('grille-remplie.xlsx'), 'grille.xlsx', SITE);
  assert.strictEqual(a.format, 'xlsx');
  assert.strictEqual(a.feuille, 'Lots');
  assert.deepStrictEqual(a.manquantes, []);
  assert.deepStrictEqual(resume(a), [
    ['Les Jardins de la Seine', '92100', [['B204', 'T2', 43.24, 2, 249000, 0.2], ['B001', 'T1', 21.5, 0, 145000, 0.2]]],
    ['Arborescence', '34000', [['A12', 'T2', 41, 1, 198000, 0.055]]],
    ['Riviera Garden', '06000', [['C01', 'T1', 30, 0, 165000, 0.2]]]
  ]);
  assert.deepStrictEqual(a.ignorees.map(x => x.motif), ['lot réservé', 'prix manquant', 'surface manquante']);
  assert.strictEqual(a.programmes[0].url, 'https://www.lnc.fr/programme/les-jardins-de-la-seine');
  assert.strictEqual(a.programmes[1].url, 'https://www.lnc.fr/#arborescence-34000', 'sans lien : site du promoteur');
  assert.strictEqual(a.programmes[0].livraison, '3e trimestre 2028');
});

test('CSV Windows-1252 avec ligne de titre : prix à TVA 20 % préféré, maison gardée à part, lots optionnés écartés', () => {
  const a = analyser(F('grille-latin1.csv'), 'grille.csv', SITE);
  assert.strictEqual(a.format, 'csv');
  assert.deepStrictEqual(resume(a), [['Clos des Érables', '69003', [['E21', 'T2', 45.1, 2, 231000, 0.2], ['E22', 'T1', 24.3, 1, 152000, 0.2], ['M1', 'T4', 90, null, 420000, 0.2]]]]);
  assert.deepStrictEqual(a.programmes[0].lots.map(l => l.nature || 'appartement'), ['appartement', 'appartement', 'maison']);
  assert.deepStrictEqual(a.ignorees.map(x => x.motif), ['lot optionné']);
  assert.deepStrictEqual(a.inconnues, ['Commentaire']);
});

test('flux XML imbriqué : champs du programme hérités par ses lots', () => {
  const a = analyser(F('flux.xml'), 'flux.xml', SITE);
  assert.strictEqual(a.format, 'xml');
  assert.deepStrictEqual(resume(a), [
    ['Les Terrasses du Port', '13002', [['T-101', 'T2', 44.5, 1, 212000, 0.2], ['T-201', 'T1', 28, 2, 139000, 0.2]]],
    ['Cap Lumière & Mer', '06000', [['N-1', 'T2', 40, 0, 255000, 0.2]]]
  ]);
  assert.strictEqual(a.programmes[0].url, 'https://www.lnc.fr/programme/terrasses-du-port');
  assert.deepStrictEqual(a.ignorees.map(x => x.motif), ['lot vendu']);
});

test('fichiers refusés avec un message clair', () => {
  assert.throws(() => analyser(Buffer.from('a;b\n1;2\n'), 'x.csv'), /en-tête introuvable/);
  assert.throws(() => analyser(Buffer.from('PK\u0003\u0004 abîmé'), 'x.xlsx'), /Excel illisible/);
  assert.throws(() => analyser(Buffer.from('<a><b>1</b></a>'), 'x.xml'), /XML non reconnu/);
  const vide = analyser(F('modele-vide.xlsx'), 'modele.xlsx', SITE);
  assert.deepStrictEqual([vide.resume.lots, vide.manquantes.length, Object.keys(vide.colonnes).length], [0, 0, 13]);
});

test('import en base et publication : date de la grille, validité de 15 jours, lots retirés', async () => {
  const { ouvrir } = require('../src/db');
  ouvrir();
  process.argv.push('--demo-en-memoire');
  require('../scripts/seed-demo.js'); // communes de test (zonage)
  const { PROMOTEURS } = require('../config/promoteurs');
  const lnc = PROMOTEURS.find(p => p.id === 'les-nouveaux-constructeurs');
  assert.ok(lnc.flux, 'LNC alimenté par une grille');
  const { collecterFlux } = require('../src/scraper/flux');
  const ex = require('../scripts/exporter-offre.js');
  const silence = { log() {}, warn() {}, error() {} };
  const jour = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const progsLnc = () => ex.construire().programmes.filter(p => p[1] === lnc.id);

  // grille du jour : 3 programmes, 4 lots ; la date de la grille accompagne chaque programme
  let r = await collecterFlux(lnc, { journal: silence, source: { contenu: F('grille-remplie.xlsx'), nomFichier: 'grille.xlsx', dateGrille: jour(0), origine: 'grille déposée' } });
  assert.strictEqual(r.statut, 'ok');
  assert.deepStrictEqual([r.programmes, r.lots], [3, 4], 'le lot à TVA 5,5 % est gardé, recalculé depuis le hors taxes');
  assert.ok(progsLnc().every(p => p[14] === jour(0) && p[8]), 'date de grille et zone renseignées');
  const o = ex.construire();
  assert.strictEqual(o.lots.filter(l => o.programmes[l[1]][1] === lnc.id).length, 4);

  // grille de 10 jours : toujours publiée (validité 15 jours, au lieu de 3 pour un site lu chaque nuit)
  r = await collecterFlux(lnc, { journal: silence, source: { contenu: F('grille-remplie.xlsx'), nomFichier: 'grille.xlsx', dateGrille: jour(10), origine: 'grille déposée' } });
  assert.strictEqual(r.statut, 'ok');
  assert.strictEqual(progsLnc().length, 3);

  // nouvelle grille sans Arborescence ni Riviera Garden : ces programmes sont retirés
  r = await collecterFlux(lnc, { journal: silence, source: { contenu: F('grille-latin1.csv'), nomFichier: 'grille.csv', dateGrille: jour(0), origine: 'grille déposée' } });
  assert.deepStrictEqual(progsLnc().map(p => p[2]), ['Clos des Érables']);

  // grille de 20 jours : non publiée
  r = await collecterFlux(lnc, { journal: silence, source: { contenu: F('grille-latin1.csv'), nomFichier: 'grille.csv', dateGrille: jour(20), origine: 'grille déposée' } });
  assert.strictEqual(r.statut, 'perime');
  assert.strictEqual(progsLnc().length, 0);

  // grille retirée de l'administration : plus rien de publié
  r = await collecterFlux(lnc, { journal: silence });
  assert.strictEqual(r.statut, 'en_attente');
  assert.strictEqual(progsLnc().length, 0);
});

test('administration : vérification, dépôt, liste et retrait d’une grille ; modèle téléchargeable', async () => {
  process.env.ADMIN_PASSWORD = 'mot-de-passe-de-test';
  const api = require('../src/plateforme/api');
  const auth = { authorization: 'Basic ' + Buffer.from('admin:mot-de-passe-de-test').toString('base64') };
  const appel = (chemin, methode = 'GET', corps) => api.admin(new Request('http://localhost' + chemin, { method: methode, headers: { ...auth, 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined }));
  const contenu = F('grille-remplie.xlsx').toString('base64');
  const id = 'les-nouveaux-constructeurs';

  let r = await appel('/admin/api/flux', 'POST', { promoteur: id, dateGrille: '2026-12-10', nomFichier: 'grille.xlsx', contenu, apercuSeulement: true });
  let j = await r.json();
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual([j.enregistre, j.apercu.resume.lots, j.apercu.ignorees.length], [false, 4, 3]);
  assert.strictEqual((await (await appel('/admin/api/flux')).json()).find(f => f.id === id).depot, null, 'vérification : rien d’enregistré');

  r = await appel('/admin/api/flux', 'POST', { promoteur: id, dateGrille: '2026-12-10', nomFichier: 'grille.xlsx', contenu });
  j = await r.json();
  assert.deepStrictEqual([j.enregistre, j.dateGrille], [true, '2026-12-10']);
  const depot = (await (await appel('/admin/api/flux')).json()).find(f => f.id === id).depot;
  assert.deepStrictEqual([depot.nomFichier, depot.dateGrille, depot.resume.lots], ['grille.xlsx', '2026-12-10', 4]);
  // la collecte relit la grille déposée
  const { chargerSource } = require('../src/scraper/flux');
  const src = await chargerSource({ id });
  assert.deepStrictEqual([src.nomFichier, src.dateGrille, src.contenu.equals(F('grille-remplie.xlsx'))], ['grille.xlsx', '2026-12-10', true]);

  r = await appel('/admin/api/flux', 'POST', { promoteur: id, nomFichier: 'vide.xlsx', contenu: F('modele-vide.xlsx').toString('base64') });
  assert.strictEqual(r.status, 400, 'grille sans lot refusée');
  r = await appel('/admin/api/flux', 'POST', { promoteur: 'cogedim', nomFichier: 'g.xlsx', contenu });
  assert.strictEqual(r.status, 400, 'promoteur non alimenté par une grille');

  assert.strictEqual((await appel('/admin/api/flux/' + id, 'DELETE')).status, 200);
  assert.strictEqual(await chargerSource({ id }), null);

  r = await appel('/admin/modele-grille-prix.xlsx');
  assert.strictEqual(r.status, 200);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(F('modele-vide.xlsx')));
  assert.strictEqual((await api.admin(new Request('http://localhost/admin/api/flux'))).status, 401, 'authentification requise');
});
