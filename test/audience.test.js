'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
process.env.STOCKAGE = 'fichiers'; process.env.STOCKAGE_DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-'));
const { lireAudience } = require('../src/plateforme/audience');
const T = Date.parse('2027-01-10T12:00:00Z');
const L = (dims, n) => ({ dimensionValues: dims.map(value => ({ value })), metricValues: [{ value: String(n) }] });
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
test('audience : sans clé, le widget sait que tout reste à configurer', async () => {
  delete process.env.GA_COMPTE_SERVICE;
  const a = await lireAudience({ maintenant: T, appel: () => { throw new Error('aucun appel attendu'); } });
  assert.strictEqual(a.etat, 'a_configurer'); assert.strictEqual(a.sites.length, 3); assert.strictEqual(a.jours.at(-1), '2027-01-10');
});
test('audience : refus de Google sans fuite de détail, puis chiffres par site, puis cache', async () => {
  process.env.GA_COMPTE_SERVICE = JSON.stringify({ client_email: 'x@y.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  let n = 0;
  const appel = ko => async (u, o) => {
    n++;
    if (u.includes('oauth2')) { const [h, c, s] = o.body.get('assertion').split('.'); assert.ok(crypto.createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, s, 'base64url')); return Response.json({ access_token: 'j' }); }
    assert.match(u, /properties\/571088747:batchRunReports$/); assert.strictEqual(JSON.parse(o.body).requests.length, 4);
    if (ko) return new Response('interdit pour x@y', { status: 403 });
    return Response.json({ reports: [
      { rows: [L(['20270110', 'www.jeanbrun-relance.fr'], 5), L(['20270110', 'jeanbrun-relance.fr'], 1), L(['20270109', 'www.primoaccedant.com'], 3)] },
      { rows: [L(['www.jeanbrun-relance.fr', 'semaine'], 40), L(['www.jeanbrun-relance.fr', 'avant'], 20), L(['www.lmnp-locationnue.fr', 'semaine'], 7)] },
      { rows: [L(['www.jeanbrun-relance.fr'], 12)] },
      { rows: [L(['www.primoaccedant.com', '/actualites/', 'Liste'], 50), L(['www.primoaccedant.com', '/actualites/vefa', 'Acheter sur plan'], 9), L(['www.autre.com', '/actualites/x', 'X'], 9)] }] });
  };
  const ko = await lireAudience({ maintenant: T, appel: appel(true) });
  assert.strictEqual(ko.etat, 'erreur'); assert.ok(!JSON.stringify(ko).includes('gserviceaccount'));
  const a = await lireAudience({ maintenant: T, appel: appel(false) }), s = Object.fromEntries(a.sites.map(x => [x.id, x]));
  assert.deepStrictEqual([a.etat, s['jeanbrun-relance'].jours.at(-1), s['jeanbrun-relance'].semaine, s['jeanbrun-relance'].avant, s['jeanbrun-relance'].google, s['lmnp-locationnue'].semaine], ['ok', 6, 40, 20, 12, 7]);
  assert.deepStrictEqual(a.articles, [{ site: 'primoaccedant', titre: 'Acheter sur plan', url: 'https://www.primoaccedant.com/actualites/vefa', vues: 9 }]);
  const avant = n; await lireAudience({ maintenant: T + 60e3, appel: appel(false) }); assert.strictEqual(n, avant);
});
