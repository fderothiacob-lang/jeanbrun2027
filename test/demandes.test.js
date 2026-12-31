'use strict';
/* Demandes de rappel des sites satellites : origine, contrôle des champs, double vérification, administration */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
Object.assign(process.env, {
  STOCKAGE: 'fichiers', STOCKAGE_DOSSIER: fs.mkdtempSync(path.join(os.tmpdir(), 'jb-demandes-')), DB_PATH: ':memory:',
  NODE_ENV: 'test', AFFICHER_CODES: '1', EMAIL_VERIF_DNS: '0', EMAIL_PROVIDER: 'console', SMS_PROVIDER: 'console',
  ADMIN_PASSWORD: 'mdp-test', APP_SECRET: 'secret-test-0123456789abcdef0123456789', LEADS_EMAIL: 'equipe@example.com'
});
const journal = console.log; console.log = () => {};
const api = require('../src/plateforme/api');
const PRET = require('../satellites/pret-en-clair/site');
const B = 'https://www.jeanbrun-relance.fr';
const req = (chemin, corps, origine = PRET.url, methode = 'POST') => new Request(B + chemin, { method: methode, headers: { 'content-type': 'application/json', ...(origine ? { origin: origine } : {}) }, body: methode === 'POST' ? JSON.stringify(corps) : undefined });
const lire = async r => ({ statut: r.status, data: await r.json(), cors: r.headers.get('access-control-allow-origin') });
test.after(() => { console.log = journal; });

const valide = { cle: PRET.cle, prenom: 'claire', nom: 'martin', email: 'claire.martin@orange.fr', telephone: '06 47 82 19 53', consentement: true, creneau: 'soir',
  projet: { usage: 'Résidence principale', etat: 'Neuf', prix: 250000, apport: 20000, mensualite: 1012.4, inconnu: { pas: 'objet' }, 'cle-invalide': 1 }, utm: { utm_source: 'google', autre: 'x' } };

test('demandes : origine, préflight, contrôle des champs et robots', async () => {
  const pre = await api.demandes(req('/api/demandes', null, PRET.url, 'OPTIONS'));
  assert.strictEqual(pre.status, 204); assert.strictEqual(pre.headers.get('access-control-allow-origin'), PRET.url);
  const netlify = 'https://lepret-immobilier-en-clair.netlify.app';
  assert.strictEqual((await api.demandes(req('/api/demandes', null, netlify, 'OPTIONS'))).headers.get('access-control-allow-origin'), netlify);
  assert.strictEqual((await lire(await api.demandes(req('/api/demandes', valide, 'https://intrus.example')))).statut, 403);
  assert.strictEqual((await lire(await api.demandes(req('/api/demandes', { ...valide, url_site: 'spam' })))).statut, 400);
  assert.strictEqual((await lire(await api.demandes(req('/api/demandes', { ...valide, cle: 'inconnu' })))).statut, 400);
  const mauvais = await lire(await api.demandes(req('/api/demandes', { ...valide, prenom: 'X', telephone: '0102030405', consentement: false })));
  assert.strictEqual(mauvais.statut, 400);
  assert.deepStrictEqual(Object.keys(mauvais.data.champs).sort(), ['consentement', 'prenom', 'telephone']);
});

test('demandes : création, deux codes, notification et administration', async () => {
  const cree = await lire(await api.demandes(req('/api/demandes', valide)));
  assert.strictEqual(cree.statut, 200, JSON.stringify(cree.data)); assert.strictEqual(cree.cors, PRET.url);
  const { demandeId, codesDemo } = cree.data;
  assert.ok(demandeId && codesDemo.email && codesDemo.sms);
  const faux = await lire(await api.demandes(req(`/api/demandes/${demandeId}/verifier`, { canal: 'email', code: '000000' === codesDemo.email ? '111111' : '000000' })));
  assert.strictEqual(faux.statut, 400);
  assert.strictEqual((await lire(await api.demandes(req(`/api/demandes/${demandeId}/verifier`, { canal: 'email', code: codesDemo.email })))).data.complet, false);
  const fin = await lire(await api.demandes(req(`/api/demandes/${demandeId}/verifier`, { canal: 'sms', code: codesDemo.sms })));
  assert.deepStrictEqual(fin.data, { email: true, sms: true, complet: true });

  const auth = { authorization: 'Basic ' + Buffer.from('admin:mdp-test').toString('base64') };
  const l = await (await api.admin(new Request(B + '/admin/api/demandes', { headers: auth }))).json();
  assert.strictEqual(l.length, 1); assert.deepStrictEqual([l[0].site, l[0].statut, l[0].prix], ['Le prêt immobilier en clair', 'verifiee', 250000]);
  const fiche = await (await api.admin(new Request(B + `/admin/api/demandes/${demandeId}`, { headers: auth }))).text();
  assert.match(fiche, /Demande vérifiée/); assert.match(fiche, /Prix du logement : 250 000 €/); assert.match(fiche, /Claire Martin/);
  assert.doesNotMatch(fiche, /inconnu|cle-invalide/); assert.match(fiche, /utm_source=google/); assert.doesNotMatch(fiche, /autre=x/);
  const csv = await (await api.admin(new Request(B + '/admin/demandes.csv', { headers: auth }))).text();
  assert.match(csv, /Le prêt immobilier en clair/); assert.match(csv, /Mensualité simulée/);
  assert.match(await (await api.admin(new Request(B + '/admin/demandes', { headers: auth }))).text(), /Demandes des sites satellites/);
  assert.strictEqual((await api.admin(new Request(B + '/admin/api/demandes'))).status, 401);
});
