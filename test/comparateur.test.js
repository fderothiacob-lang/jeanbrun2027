'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../satellites/meuble-ou-nu/comparateur');
const E = require('../src/engine/simulateur-v10_7');

test('comparateur : la projection Jeanbrun reprend exactement le moteur du site', () => {
  const s = C.normaliser({ loyerNu: 5000, vacanceNu: 0, assurance: 0, detention: 9 });
  const pr = C.profil(s);
  const j = C.simuler('jeanbrun', s, pr, 9);
  const v = { prix: s.prix / 1.1 * 1.2, tva: 0.1, surface: s.surface, annexes: 0, zone: s.zone, niveau: 'inter10', tauxMode: 'legal', plafondMode: '10000', loyer: 0, tf: s.taxeFonciere, charges: s.charges, gestion: s.gestionNu, indexation: s.indexation, detention: 9, valo: s.valorisation, prixRevente: 0, forfaitTravaux: true, apport: s.apport, taux: s.taux, duree: s.duree, fraisOfferts: false, autresRF: 0 };
  const r = E.calcJeanbrun(v, { revenu: pr.revenu, couple: pr.couple, enfants: pr.enfants });
  assert.strictEqual(Math.round(j.effortMensuel * 100), Math.round(r.effortMoy * 100));
  assert.strictEqual(Math.round(j.tresoRevente), Math.round(r.cession - r.crd - r.pv.sans.total));
});

test('comparateur : LMNP 2027, amortissement des locaux plafonné à 2,5 % et sans report', () => {
  const c = C.comparer({ apport: 220000, revenus: 140000, detention: 20, regimeMeuble: 'reel' });
  const base = (c.lmnp.prix + c.lmnp.fn) * 0.85;
  assert.ok(Math.abs(c.lmnp.amortissementLocaux - base * 0.025) < 1);
  assert.ok(c.lmnpAvant.amortissementLocaux > c.lmnp.amortissementLocaux);
  assert.ok(c.lmnpAvant.enrichissement > c.lmnp.enrichissement);
  assert.ok(c.lmnp.amortissementsReintegres > 0 && c.lmnp.impotPV > 0);
});

test('comparateur : micro-foncier et micro-BIC appliquent 30 % et 50 % d\'abattement', () => {
  const s = C.normaliser({}), pr = C.profil(s);
  const nu = C.simuler('nu-micro', s, pr, 1), m = C.simuler('lmnp-micro', s, pr, 1);
  assert.ok(Math.abs(nu.annees[0].taxable - nu.annees[0].recettes * 0.7) < 0.01);
  assert.ok(Math.abs(m.annees[0].taxable - m.annees[0].recettes * 0.5) < 0.01);
});
