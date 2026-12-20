'use strict';
process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const { ouvrir } = require('../src/db');
const { selectionner, validerSaisie } = require('../src/engine/selection');
const { chargerCandidats } = require('../src/engine/candidats-sqlite');

test.before(() => {
  ouvrir();
  // la démo est insérée dans la base en mémoire de ce processus
  process.argv.push('--demo-en-memoire');
  require('../scripts/seed-demo.js');
});

const CAS = [
  { revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000, effortMensuel: 490 },
  { revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 25000, effortMensuel: 350 },
  { revenusNetsAnnuels: 52000, couple: false, enfants: 0, apport: 10000, effortMensuel: 250 },
  { revenusNetsAnnuels: 160000, couple: true, enfants: 1, apport: 60000, effortMensuel: 600 },
  { revenusNetsAnnuels: 70000, couple: true, enfants: 0, apport: 0, effortMensuel: 400, localisation: { type: 'departement', code: '69' } }
];

for (const c of CAS) {
  test(`règles de sélection respectées : ${JSON.stringify(c)}`, () => {
    const { saisie, erreurs } = validerSaisie(c);
    assert.deepStrictEqual(erreurs, []);
    const sel = selectionner(saisie, chargerCandidats(saisie.localisation));
    const plafond = Math.min(c.effortMensuel, 490);
    const progs = new Map();
    let precedent = -Infinity;
    for (const x of sel.lots) {
      assert.ok(x.sim.effortMensuel <= plafond + 0.5, 'effort sous le plafond (490 € au plus)');
      assert.ok(x.sim.effortMensuel >= precedent, 'liste triée du plus petit au plus grand effort');
      precedent = x.sim.effortMensuel;
      assert.ok(x.sim.endettement <= 0.35 + 1e-9, 'endettement HCSF');
      progs.set(x.lot.programme_id, (progs.get(x.lot.programme_id) || 0) + 1);
      if (saisie.localisation.type === 'departement') assert.strictEqual(x.lot.departement, saisie.localisation.code);
    }
    assert.ok([...progs.values()].every(n => n <= 3), '3 lots par programme au plus');
  });
}

test('au moins 20 appartements proposés quand l’offre le permet', () => {
  const { saisie } = validerSaisie({ revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000, effortMensuel: 490 });
  const sel = selectionner(saisie, chargerCandidats(saisie.localisation));
  assert.ok(sel.lots.length >= 20, `${sel.lots.length} lots`);
});

test('effort demandé au-delà de 490 € ramené au plafond', () => {
  const { saisie } = validerSaisie({ revenusNetsAnnuels: 120000, couple: true, enfants: 0, apport: 0, effortMensuel: 900 });
  assert.strictEqual(saisie.effortMensuel, 490); assert.strictEqual(saisie.effortPlafonne, true);
  const sel = selectionner(saisie, chargerCandidats(saisie.localisation));
  assert.ok(sel.lots.every(x => x.sim.effortMensuel <= 490.5));
});

test('saisie invalide refusée', () => {
  const { erreurs } = validerSaisie({ revenusNetsAnnuels: 3000, couple: true, enfants: 0, apport: 0, effortMensuel: -5 });
  assert.ok(erreurs.includes('revenusNetsAnnuels') && erreurs.includes('effortMensuel'));
});

test('simulation à effort mensuel moyen négatif jamais proposée', () => {
  const J = require('../src/engine/jeanbrun2027');
  const { saisie } = validerSaisie({ revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000, effortMensuel: 490 });
  const base = chargerCandidats(saisie.localisation);
  // copies à prix très bas (loyer au plafond supérieur aux charges) : effort négatif
  const bradés = base.slice(0, 8).map((l, i) => ({ ...l, id: `brade-${i}`, programme_id: `brade-${i}`, prix_affiche: Math.round(+l.prix_affiche * 0.35), prixAffiche: undefined }));
  const profil = J.profilFiscal(saisie);
  assert.ok(bradés.some(l => J.simulerLot(l, saisie, profil).effortMensuel < 0), 'le jeu de test contient des efforts négatifs');
  const sel = selectionner(saisie, [...bradés, ...base]);
  assert.ok(sel.diagnostic.effortNegatif > 0);
  assert.ok(sel.lots.length > 0);
  assert.ok(sel.lots.every(x => x.sim.effortMensuel >= 0), 'aucun effort négatif dans la liste');
});
