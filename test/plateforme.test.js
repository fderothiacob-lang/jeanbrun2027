'use strict';
/* Parcours complet sur les fonctions de l'API, stockage en fichiers temporaires et offre de démonstration */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
Object.assign(process.env, {
  STOCKAGE: 'fichiers', STOCKAGE_DOSSIER: fs.mkdtempSync(path.join(os.tmpdir(), 'jb-plateforme-')), DB_PATH: ':memory:',
  NODE_ENV: 'test', AFFICHER_CODES: '1', EMAIL_VERIF_DNS: '0', EMAIL_PROVIDER: 'console', SMS_PROVIDER: 'console',
  ADMIN_PASSWORD: 'mdp-test', APP_SECRET: 'secret-test-0123456789abcdef0123456789'
});
const journal = console.log; console.log = () => {};

const api = require('../src/plateforme/api');
const { magasin } = require('../src/plateforme/stockage');
const { viderCache } = require('../src/plateforme/offre');
const B = 'https://www.jeanbrun2027.com';
const post = (chemin, corps) => new Request(B + chemin, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) });
const lire = async r => ({ statut: r.status, data: await r.json() });

test.before(async () => {
  require('../scripts/seed-demo.js');
  await require('../scripts/exporter-offre.js').publier({ demo: true, forcer: true });
  viderCache();
});
test.after(() => { console.log = journal; });

test('offre publiée, autocomplétion et recherche triée par effort croissant', async () => {
  const meta = await lire(await api.meta(new Request(B + '/api/meta')));
  assert.ok(meta.data.offre.lots > 50);
  const lieux = await lire(await api.localisations(new Request(B + '/api/localisations?q=caen')));
  assert.strictEqual(lieux.data[0].libelle, 'Caen (14)');
  const r = await lire(await api.recherche(post('/api/recherche', { revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000, effortMensuel: 900 })));
  assert.strictEqual(r.statut, 200);
  assert.strictEqual(r.data.plafond, 490, 'effort plafonné à 490 €');
  assert.strictEqual(r.data.effortPlafonne, true);
  assert.ok(r.data.lots.length >= 20);
  const efforts = r.data.lots.map(l => l.effortMensuel);
  assert.deepStrictEqual(efforts, [...efforts].sort((a, b) => a - b));
  assert.ok(efforts.every(e => e <= 490.5));
  const invalide = await lire(await api.recherche(post('/api/recherche', { revenusNetsAnnuels: 10, effortMensuel: 'x' })));
  assert.strictEqual(invalide.statut, 400);
});

test('redirection uniquement vers une adresse de l’offre, avec UTM', async () => {
  const r = await lire(await api.recherche(post('/api/recherche', { revenusNetsAnnuels: 60000, couple: false, enfants: 0, apport: 10000, effortMensuel: 300 })));
  const [, , rid, lotId] = r.data.lots[0].lien.split('/');
  const go = await api.go(new Request(B + r.data.lots[0].lien), { params: { rid, lotId } });
  assert.strictEqual(go.status, 302);
  assert.match(go.headers.get('location'), /utm_source=jeanbrun2027/);
  const inconnu = await api.go(new Request(B + '/go/x/y'), { params: { rid: 'x', lotId: 'https://pirate.example' } });
  assert.strictEqual(new URL(inconnu.headers.get('location')).host, 'www.jeanbrun2027.com');
});

test('tunnel : contrôles, double vérification, transmission, étude signée, administration', async () => {
  const r = await lire(await api.recherche(post('/api/recherche', { revenusNetsAnnuels: 85000, couple: true, enfants: 1, apport: 20000, effortMensuel: 490 })));
  const rid = r.data.rechercheId, ids = r.data.lots.slice(0, 2).map(l => l.id);
  const robot = await lire(await api.leadsCreer(post('/api/leads', { rechercheId: rid, site: 'spam' })));
  assert.strictEqual(robot.statut, 400);
  const mauvais = await lire(await api.leadsCreer(post('/api/leads', { rechercheId: rid, prenom: 'X', nom: 'Martin', email: 'a@yopmail.com', telephone: '0102030405', consentRgpd: true })));
  assert.ok(mauvais.data.champs.prenom && mauvais.data.champs.email && mauvais.data.champs.telephone);
  const cree = await lire(await api.leadsCreer(post('/api/leads', { rechercheId: rid, prenom: 'claire', nom: 'martin', email: 'claire.martin@orange.fr', telephone: '06 47 82 19 53', consentRgpd: true, lotsInteret: [...ids, 'intrus'], creneau: 'soir' })));
  assert.strictEqual(cree.statut, 200, JSON.stringify(cree.data));
  const { leadId, codesDemo } = cree.data;
  const ctx = { params: { id: leadId } };
  assert.strictEqual((await api.leadsVerifier(post('/', { canal: 'sms', code: '000000' }), ctx)).status, 400);
  assert.strictEqual((await lire(await api.leadsVerifier(post('/', { canal: 'email', code: codesDemo.email }), ctx))).data.complet, false);
  const fin = await lire(await api.leadsVerifier(post('/', { canal: 'sms', code: codesDemo.sms }), ctx));
  assert.strictEqual(fin.data.complet, true);
  const lead = await magasin('leads').lire(leadId);
  assert.strictEqual(lead.statut, 'transmis');
  assert.strictEqual(await magasin('attente').lire(leadId), null, 'retirée des demandes en attente');
  assert.deepStrictEqual(lead.lots.map(l => l.id), ids, 'lots figés, intrus écarté');
  const t = new URL(B + fin.data.etude).searchParams.get('t');
  const etude = await lire(await api.etude(new Request(`${B}/api/etude/${leadId}?t=${t}`), ctx));
  assert.strictEqual(etude.data.lots.length, 2);
  assert.ok(etude.data.lots[0].detail.economieImpot > 0 || etude.data.lots[0].detail.economieImpot === 0);
  assert.strictEqual((await api.etude(new Request(`${B}/api/etude/${leadId}?t=${'0'.repeat(32)}`), ctx)).status, 403);

  const auth = { authorization: 'Basic ' + Buffer.from('admin:mdp-test').toString('base64') };
  assert.strictEqual((await api.admin(new Request(B + '/admin'))).status, 401);
  const stats = await lire(await api.admin(new Request(B + '/admin/api/stats?jours=7', { headers: auth })));
  assert.ok(stats.data.tunnel.transmises >= 1 && stats.data.tunnel.recherches >= 3);
  const csv = await (await api.admin(new Request(B + '/admin/leads.csv', { headers: auth }))).text();
  assert.match(csv, /claire\.martin@orange\.fr/);
});

test('garde-fou : publication bloquée si l’offre s’effondre', async () => {
  const m = magasin('offre');
  const courante = await m.lire('courante');
  await m.ecrire('courante', { ...courante, lots: [...courante.lots, ...courante.lots, ...courante.lots] });
  const { ouvrir } = require('../src/db');
  ouvrir().prepare("UPDATE lots SET actif = 0 WHERE rowid % 4 != 0").run();
  const r = await require('../scripts/exporter-offre.js').publier({ demo: true });
  assert.strictEqual(r.publie, false);
});

test('purge : demandes non vérifiées anciennes supprimées', async () => {
  const leads = magasin('leads');
  await leads.ecrire('20200101-ancien', { id: '20200101-ancien', statut: 'a_verifier' });
  await magasin('attente').ecrire('20200101-ancien', 1);
  const recent = (await leads.lister('')).find(k => k.startsWith('2026'));
  await api.purge();
  assert.strictEqual(await leads.lire('20200101-ancien'), null);
  assert.strictEqual(await magasin('attente').lire('20200101-ancien'), null);
  assert.ok(recent && await leads.lire(recent), 'demande récente conservée');
});

test('collecte découpée : fragments rassemblés, promoteur absent repris s’il a moins de 3 jours', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const ex = require('../scripts/exporter-offre.js');
  const offre = ex.construire({ demo: true });
  const parPromoteur = id => {
    const progs = offre.programmes.map((p, i) => [p, i]).filter(([p]) => p[1] === id);
    const idx = new Map(progs.map(([, i], k) => [i, k]));
    return { programmes: progs.map(([p]) => p), lots: offre.lots.filter(l => idx.has(l[1])).map(l => [l[0], idx.get(l[1]), ...l.slice(2)]) };
  };
  const ids = [...new Set(offre.programmes.map(p => p[1]))];
  assert.ok(ids.length >= 2);
  const [a, b] = ids;
  const fa = { promoteurs: [a], offre: parPromoteur(a), rapport: [{ promoteur: a, statut: 'ok' }] };
  const vieux = parPromoteur(b);
  const precedente = { programmes: vieux.programmes.map(p => { const q = [...p]; q[13] = new Date().toISOString(); return q; }), lots: vieux.lots };
  const r = ex.fusionner([fa], precedente);
  assert.strictEqual(r.offre.lots.length, fa.offre.lots.length + vieux.lots.length);
  assert.deepStrictEqual(r.repris, [b]);
  // chaque lot pointe vers un programme du bon promoteur
  for (const l of r.offre.lots) assert.ok(r.offre.programmes[l[1]]);
  // un lot repris à TVA 5,5 % (prix réservé à l'acquéreur occupant) n'est pas republié
  const avecReduite = { programmes: precedente.programmes, lots: [...vieux.lots, [...vieux.lots[0].slice(0, 9), 0.055, ...vieux.lots[0].slice(10)]] };
  avecReduite.lots[avecReduite.lots.length - 1][0] = 'lot-tva-reduite';
  assert.ok(!ex.fusionner([fa], avecReduite).offre.lots.some(l => l[0] === 'lot-tva-reduite'));
  const perime = { programmes: vieux.programmes.map(p => { const q = [...p]; q[13] = '2020-01-01T00:00:00.000Z'; return q; }), lots: vieux.lots };
  assert.strictEqual(ex.fusionner([fa], perime).offre.lots.length, fa.offre.lots.length, 'offre de plus de 3 jours non reprise');
  // aller-retour par fichiers
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-frag-'));
  fs.writeFileSync(path.join(dossier, `${a}.json`), JSON.stringify(fa));
  const res = await ex.publierFragments(dossier, { forcer: true });
  assert.strictEqual(res.publie, true);
});
