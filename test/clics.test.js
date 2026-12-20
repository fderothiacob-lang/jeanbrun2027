'use strict';
/* Clics vers les promoteurs : enregistrement à la redirection, comptage et exports de l'administration */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
Object.assign(process.env, {
  STOCKAGE: 'fichiers', STOCKAGE_DOSSIER: fs.mkdtempSync(path.join(os.tmpdir(), 'jb-clics-')), DB_PATH: ':memory:',
  NODE_ENV: 'test', ADMIN_PASSWORD: 'mdp-test', APP_SECRET: 'secret-test-0123456789abcdef0123456789'
});
const journal = console.log; console.log = () => {};
const api = require('../src/plateforme/api');
const { magasin } = require('../src/plateforme/stockage');
const { viderCache } = require('../src/plateforme/offre');
const CLICS = require('../src/plateforme/clics');
const B = 'https://www.jeanbrun2027.com';
const NAV = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const auth = { authorization: 'Basic ' + Buffer.from('admin:mdp-test').toString('base64') };
const admin = async chemin => api.admin(new Request(B + chemin, { headers: auth }));

test.before(async () => {
  require('../scripts/seed-demo.js');
  await require('../scripts/exporter-offre.js').publier({ demo: true, forcer: true });
  viderCache();
});
test.after(() => { console.log = journal; });

const clic = (lien, ip, ua = NAV, entetes = {}) => {
  const [, , rid, lotId] = new URL(B + lien).pathname.split('/');
  return api.go(new Request(B + lien, { headers: { 'user-agent': ua, ...entetes } }), { params: { rid, lotId }, ip });
};

test('clés : format actuel et ancien format, période par défaut', () => {
  const k = CLICS.cleClic({ date: new Date('2026-12-16T08:31:22Z'), promoteurId: 'vinci-immobilier', programmeId: 'abc123', visiteur: 'v1', robot: true });
  assert.match(k, /^20261216-083122-[0-9a-f]{6}_vinci-immobilier_abc123_v1_r$/);
  assert.deepStrictEqual((({ jour, heure, promoteur, programme, visiteur, robot, ancien }) => ({ jour, heure, promoteur, programme, visiteur, robot, ancien }))(CLICS.lireCle(k)),
    { jour: '2026-12-16', heure: '08:31:22', promoteur: 'vinci-immobilier', programme: 'abc123', visiteur: 'v1', robot: true, ancien: false });
  const a = CLICS.lireCle('20261211-123456ab-c12_icade');
  assert.deepStrictEqual([a.jour, a.heure, a.promoteur, a.ancien], ['2026-12-11', null, 'icade', true]);
  assert.deepStrictEqual(CLICS.periode(null, null, new Date('2026-12-16T10:00:00Z')), { du: '2026-12-01', au: '2026-12-16', jours: 16 });
  assert.deepStrictEqual(CLICS.periode('2026-12-31', '2026-12-01'), { du: '2026-12-01', au: '2026-12-31', jours: 31 });
});

test('comptage : contacts uniques, robots écartés, origine, anciens clics, exports', async () => {
  const lire = async r => r.json();
  const r1 = await lire(await api.recherche(new Request(B + '/api/recherche', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revenusNetsAnnuels: 75000, couple: true, enfants: 1, apport: 5000, effortMensuel: 490 }) })));
  const [a, b] = r1.lots;
  const autre = r1.lots.find(l => l.promoteur !== a.promoteur) || b;
  // visiteur 1 : trois clics sur le même lot le même jour (1 contact), puis un autre programme (1 contact)
  for (let i = 0; i < 3; i++) assert.strictEqual((await clic(a.lien, '10.0.0.1')).status, 302);
  await clic(autre.lien, '10.0.0.1');
  // visiteur 2 : depuis l'étude détaillée
  await clic(a.lien + '?o=etude', '10.0.0.2');
  // robots et préchargement : redirigés mais non comptés
  await clic(a.lien, '10.0.0.3', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
  await clic(a.lien, '10.0.0.4', NAV, { 'sec-purpose': 'prefetch' });
  await clic(a.lien, '10.0.0.5', '');
  // un clic enregistré avant le nouveau format
  const aujourdhui = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const lotA = new URL(B + a.lien).pathname.split('/')[3];
  await magasin('clics').ecrire(`${aujourdhui}-1a2b3c4d-5e6_${a.promoteurId || (await require('../src/plateforme/offre').chargerOffre()).parId.get(lotA).promoteur_id}`, { rechercheId: 'x', lotId: lotA, ip: 'ancienvisiteur0000' });

  const s = await (await admin('/admin/api/clics')).json();
  assert.deepStrictEqual([s.totaux.clics, s.totaux.contacts, s.totaux.visiteurs, s.totaux.robotsEcartes], [6, 4, 3, 3]);
  assert.strictEqual(s.parPromoteur.reduce((t, p) => t + p.contacts, 0), 4);
  assert.ok(s.parProgramme.every(g => g.nom && g.ville), 'programmes nommés');
  assert.ok(s.promoteurs.length >= 1);

  // contenu d'un clic : détail du lot et origine
  const contenus = await Promise.all((await magasin('clics').lister('')).map(k => magasin('clics').lire(k)));
  assert.ok(contenus.some(c => c.origine === 'etude'));
  assert.ok(contenus.filter(c => c.t).every(c => c.programme && c.prix > 0 && c.surface > 0 && c.cible.startsWith('http')));
  assert.ok(await magasin('clics-programmes').lire(contenus.find(c => c.programmeId).programmeId), 'registre des programmes cliqués');

  // filtre par promoteur
  const unSeul = await (await admin('/admin/api/clics?promoteur=' + s.parPromoteur[0].promoteur)).json();
  assert.deepStrictEqual([unSeul.parPromoteur.length, unSeul.totaux.contacts], [1, s.parPromoteur[0].contacts]);

  // exports CSV
  const brut = Buffer.from(await (await admin('/admin/clics.csv?type=recap')).arrayBuffer());
  assert.deepStrictEqual([...brut.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'BOM UTF-8 pour Excel');
  const recap = brut.toString('utf8');
  assert.match(recap, /"Clics vers les promoteurs du /);
  assert.match(recap, /"Total";"6";"4";"3"/);
  const detail = await (await admin('/admin/clics.csv?type=detail')).text();
  const lignes = detail.trim().split('\r\n');
  assert.strictEqual(lignes.length, 1 + 6, 'une ligne par clic, robots exclus');
  assert.strictEqual(lignes.filter(l => /;"oui";"non";/.test(l)).length, 4, '4 contacts uniques');
  assert.ok(lignes.some(l => l.includes('Étude détaillée')));
  const avecRobots = (await (await admin('/admin/clics.csv?type=detail&robots=1')).text()).trim().split('\r\n');
  assert.strictEqual(avecRobots.length, 1 + 9);

  // page et tableau de bord
  const page = await admin('/admin/clics');
  assert.match(await page.text(), /Clics vers les promoteurs/);
  const tableau = await (await admin('/admin/api/stats?jours=30')).json();
  assert.strictEqual(tableau.tunnel.clics, 6, 'tableau de bord : robots non comptés');
  assert.strictEqual((await api.admin(new Request(B + '/admin/api/clics'))).status, 401);
});

test('trafic : chiffres agrégés par jour, sans donnée personnelle, robots écartés', async () => {
  const B2 = 'https://www.jeanbrun2027.com';
  const lire = async r => r.json();
  const profil = { revenusNetsAnnuels: 75000, couple: true, enfants: 1, apport: 5000, effortMensuel: 490 };
  const chercher = utm => api.recherche(new Request(B2 + '/api/recherche', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...profil, utm }) }));
  const avant = await lire(await api.trafic(new Request(B2 + '/api/trafic')));
  const r1 = await lire(await chercher({ utm_campaign: 'lot-du-jour' }));
  await chercher(null); await chercher(null);
  await clic(`/go/${r1.rechercheId}/${r1.lots[0].id}`, '203.0.113.50');
  await clic(`/go/${r1.rechercheId}/${r1.lots[0].id}`, '203.0.113.51', 'Googlebot/2.1 (+http://www.google.com/bot.html)');
  const rep = await api.trafic(new Request(B2 + '/api/trafic'));
  assert.match(rep.headers.get('cache-control'), /public/);
  const t = await lire(rep);
  assert.strictEqual(t.jours.length, 14);
  const [a, b] = [avant.jours.at(-1), t.jours.at(-1)];
  assert.deepStrictEqual([b.visiteurs - a.visiteurs, b.simulations - a.simulations, b.clics - a.clics], [1, 2, 1]);
  assert.deepStrictEqual(Object.keys(b).sort(), ['clics', 'demandes', 'jour', 'simulations', 'visiteurs']);
  assert.ok(!JSON.stringify(t).includes('203.0.113'), 'aucune adresse ni identifiant');
});
