'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.STOCKAGE = 'fichiers';
process.env.STOCKAGE_DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-codes-'));
const { creerCode, verifierCode } = require('../src/plateforme/codes');

test('code à usage unique : bon code, mauvais code, tentatives limitées, renvoi espacé', async () => {
  const c = await creerCode('20261211-L1', 'sms');
  assert.ok(c.ok && /^\d{6}$/.test(c.code));
  assert.strictEqual((await creerCode('20261211-L1', 'sms')).ok, false, 'renvoi trop rapproché refusé');
  assert.strictEqual((await verifierCode('20261211-L1', 'sms', '000000')).ok, false);
  assert.strictEqual((await verifierCode('20261211-L1', 'sms', c.code)).ok, true);
  assert.strictEqual((await verifierCode('20261211-L1', 'sms', c.code)).deja, true, 'code déjà validé');
  const c2 = await creerCode('20261211-L2', 'email');
  for (let k = 0; k < 5; k++) await verifierCode('20261211-L2', 'email', '111111');
  assert.strictEqual((await verifierCode('20261211-L2', 'email', c2.code)).ok, false, 'bloqué après 5 erreurs');
  assert.strictEqual((await verifierCode('20261211-L3', 'email', '123456')).ok, false, 'aucun code en attente');
});
