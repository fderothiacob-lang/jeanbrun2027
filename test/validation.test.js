'use strict';
process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const V = require('../src/lib/validation');

test('noms et prénoms', () => {
  assert.strictEqual(V.validerNom('jean-pierre').valeur, 'Jean-Pierre');
  assert.strictEqual(V.validerNom('de la fontaine').valeur, 'de la Fontaine');
  for (const faux of ['test', 'A', 'x1', 'aaaa', 'Bcdfgh', 'Jean2']) assert.strictEqual(V.validerNom(faux).ok, false, faux);
});

test('e-mails : syntaxe, coquilles, adresses jetables', async () => {
  assert.strictEqual((await V.validerEmail('Claire.Martin@Orange.fr', { verifierDNS: false })).valeur, 'claire.martin@orange.fr');
  const c = await V.validerEmail('claire@gmial.com', { verifierDNS: false });
  assert.strictEqual(c.ok, false); assert.strictEqual(c.suggestion, 'claire@gmail.com');
  assert.strictEqual((await V.validerEmail('x@yopmail.com', { verifierDNS: false })).ok, false);
  assert.strictEqual((await V.validerEmail('pas-une-adresse', { verifierDNS: false })).ok, false);
});

test('mobiles : français uniquement, pas de fixe', () => {
  assert.strictEqual(V.validerMobile('06 61 23 45 78').valeur, '+33661234578');
  assert.strictEqual(V.validerMobile('+33 7 81 23 45 67').ok, true);
  assert.strictEqual(V.validerMobile('01 45 67 89 00').ok, false);
  assert.strictEqual(V.validerMobile('06 66 66 66 66').ok, false);
  assert.strictEqual(V.validerMobile('+44 7911 123456').ok, false);
});
