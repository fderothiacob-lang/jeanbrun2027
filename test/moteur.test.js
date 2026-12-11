'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const crypto = require('crypto');
const J = require('../src/engine/jeanbrun2027');

test('le moteur est la copie conforme du simulateur v10.7 (lignes 681 à 1405)', () => {
  const src = fs.readFileSync(require.resolve('../src/engine/simulateur-v10_7'), 'utf8');
  const debut = '/* ---- DÉBUT DU BLOC COPIÉ ---- */\n', fin = '/* ---- FIN DU BLOC COPIÉ ---- */';
  const bloc = src.slice(src.indexOf(debut) + debut.length, src.indexOf(fin));
  assert.strictEqual(crypto.createHash('sha256').update(bloc).digest('hex'), '4b67130924ac01e0df8f40d53bd2ad5b23849fa9c65dfa442ea62ff42ff9d031');
});

test('prix ramené à TVA 10 % depuis le prix public TVA 20 %', () => {
  const p = J.normaliserPrix(300000, 0.2);
  assert.strictEqual(Math.round(p.cible), 275000);
  assert.strictEqual(Math.round(J.normaliserPrix(263750, 0.055).cible), 275000);
});

// réglages du simulateur v10.7 (plafond légal de 8 000 €, réintégration des amortissements dans la plus-value)
const HYP_V107 = { ...J.H, plafondAmortissement: null, plusValue: { reintegrerAmortissements: true } };
const LOT_REF = { prixAffiche: 250000, tvaAffichee: 0.2, surface: 50, annexes: 6, zone: 'A' };
const SAISIE_REF = { revenuImposable: 95000, couple: true, enfants: 1, apport: 20000 };

test('valeurs de référence identiques au simulateur HTML (contrôle de parité du 11/12/2026)', () => {
  const s = J.simulerLot(LOT_REF, SAISIE_REF, J.profilFiscal(SAISIE_REF, HYP_V107), HYP_V107);
  assert.strictEqual(Math.round(s.economieImpot), 11719);
  assert.strictEqual(Math.round(s.effortMensuel), 248);
  assert.strictEqual(Math.round(s.amortissementAnnuel), 6417);
  assert.strictEqual(Math.round(s.loyerPlafond), 903);
  assert.strictEqual(Math.round(s.enrichissementNet), 54573);
  assert.strictEqual(Math.round(s.tresorerieRevente), 101343);
});

test('profil fiscal : parts et tranche marginale', () => {
  const p = J.profilFiscal({ revenusNetsAnnuels: 85000, couple: true, enfants: 2 });
  assert.strictEqual(p.parts, 3);
  assert.strictEqual(p.tmi, 0.3);
});

test('hypothèses du site : plafond d’amortissement 10 000 €, plus-value sans réintégration', () => {
  const ref = J.simulerLot(LOT_REF, SAISIE_REF, J.profilFiscal(SAISIE_REF, HYP_V107), HYP_V107, { detail: true });
  const s = J.simulerLot(LOT_REF, SAISIE_REF, J.profilFiscal(SAISIE_REF), J.H, { detail: true });
  assert.strictEqual(s.plafondAmortissement, 10000);
  assert.strictEqual(s.plusValue.reintegration, false);
  assert.strictEqual(s.plusValue.amortissementsReintegres, 0);
  assert.strictEqual(s.impotPlusValue, ref.plusValue.impotSansReintegration);
  // sans réintégration, l'impôt de plus-value baisse d'autant que la trésorerie de revente augmente
  assert.ok(Math.abs((s.tresorerieRevente - ref.tresorerieRevente) - (ref.impotPlusValue - s.impotPlusValue)) <= 1);
  assert.ok(s.enrichissementNet > ref.enrichissementNet);
  // un lot cher : l'amortissement dépasse 8 000 € et reste sous 10 000 €
  const cher = J.simulerLot({ prixAffiche: 380000, tvaAffichee: 0.2, surface: 75, annexes: 8, zone: 'Abis' }, SAISIE_REF);
  const cherRef = J.simulerLot({ prixAffiche: 380000, tvaAffichee: 0.2, surface: 75, annexes: 8, zone: 'Abis' }, SAISIE_REF, undefined, HYP_V107);
  assert.strictEqual(cherRef.amortissementAnnuel, 8000);
  assert.ok(cher.amortissementAnnuel > 8000 && cher.amortissementAnnuel <= 10000, String(cher.amortissementAnnuel));
});
