'use strict';
/* Site résidence principale / primo-accession : plan de financement (PTZ, Action Logement, prêt principal),
   offre complète sans restriction de TVA ni de typologie, API publique et console d'administration */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
Object.assign(process.env, {
  STOCKAGE: 'fichiers', STOCKAGE_DOSSIER: fs.mkdtempSync(path.join(os.tmpdir(), 'jb-rp-')), DB_PATH: ':memory:',
  NODE_ENV: 'test', ADMIN_PASSWORD: 'mdp-test', APP_SECRET: 'secret-test-0123456789abcdef0123456789'
});
const F = require('../src/engine/primo-accession');
const S = { netMensuel: 4000, apport: 20000, personnes: 2, primo: true, salariePrive: true };

test('PTZ : tranche, quotité, plafond de l\'opération, primo-accession et plafond de ressources', () => {
  assert.strictEqual(F.rfrParDefaut(4000), 43200, 'RFR N-2 par défaut = net mensuel × 12 × 0,9');
  // 43 200 / 1,5 = 28 800 → tranche 3 en B1 (≤ 30 000), quotité 40 % ; plafond 2 personnes B1 : 202 500 €
  let p = F.calculerPTZ({ rfr: 43200, personnes: 2, zone: 'B1', cout: 256250 });
  assert.deepStrictEqual([p.eligible, p.tranche, p.quotite, p.plafondOperation, p.montant, p.differeMois, p.remboursementMois], [true, 3, 0.4, 202500, 81000, 24, 156]);
  // coût / 9 retenu quand il dépasse le RFR ; zone A bis comptée en A ; maison individuelle : quotité réduite
  p = F.calculerPTZ({ rfr: 10000, personnes: 1, zone: 'A bis', cout: 270000 });
  assert.deepStrictEqual([p.zone, p.ressources, p.tranche, p.montant], ['A', 30000, 2, 60000]);
  assert.strictEqual(F.calculerPTZ({ rfr: 10000, personnes: 1, zone: 'B2', cout: 120000, individuel: true }).quotite, 0.3);
  // plan d'une maison : quotité du PTZ réduite (20 % au lieu de 40 % en tranche 3), sauf en accession aidée
  const maison = F.planFinancement({ prix: 200000, zone: 'B2', maison: true }, { netMensuel: 1500, personnes: 1 });
  const aidee = F.planFinancement({ prix: 200000, zone: 'B2', maison: true, aide: true }, { netMensuel: 1500, personnes: 1 });
  assert.deepStrictEqual([maison.ptzInfo.tranche, maison.ptzInfo.quotite, aidee.ptzInfo.quotite], [3, 0.2, 0.4]);
  assert.strictEqual(F.calculerPTZ({ rfr: 43200, personnes: 2, zone: 'C', cout: 200000 }).eligible, false, 'au-dessus de 42 750 € en zone C');
  assert.strictEqual(F.calculerPTZ({ rfr: 20000, personnes: 2, zone: 'B1', cout: 200000, primo: false }).montant, 0);
  assert.strictEqual(F.calculerPTZ({ rfr: 20000, personnes: 2, zone: null, cout: 200000 }).zone, 'C', 'zone inconnue : barème le moins favorable');
});

test('PTZ parentalité (loi de finances 2027) : parents déjà propriétaires, enfant à naître ou de moins de 3 ans', () => {
  const base = { rfr: 50000, personnes: 3, zone: 'A', cout: 389500, primo: false };
  const sans = F.calculerPTZ(base);
  assert.strictEqual(sans.eligible, false);
  assert.match(sans.motif, /parentalité/);
  const avec = F.calculerPTZ({ ...base, parentalite: true });
  assert.deepStrictEqual([avec.eligible, avec.parentalite, avec.tranche, avec.montant, avec.differeMois / 12], [true, true, 2, 108000, 8]);
  assert.strictEqual(F.calculerPTZ({ ...base, primo: true }).parentalite, false);
  // mêmes plafonds de ressources que le PTZ des primo-accédants
  assert.strictEqual(F.calculerPTZ({ ...base, rfr: 95000, parentalite: true }).eligible, false);
  const s = F.normaliserSaisie({ netMensuel: 5000, personnes: 3, primo: false, parentalite: true });
  assert.strictEqual(s.parentalite, true);
  const plan = F.planFinancement({ prix: 380000, zone: 'A', typologie: 'T4' }, { ...s, apport: 30000 });
  assert.ok(plan.ptz > 0 && plan.ptzInfo.parentalite);
  assert.strictEqual(F.planFinancement({ prix: 380000, zone: 'A', typologie: 'T4' }, { ...s, apport: 30000, parentalite: false, _normalisee: false }).ptz, 0);
});

test('échéancier annuel : capital remboursé, intérêts cohérents avec le coût du crédit', () => {
  for (const saisie of [
    { netMensuel: 4000, apport: 20000, personnes: 2, salariePrive: true },
    { netMensuel: 9000, apport: 60000, personnes: 3, primo: false },
    { netMensuel: 3000, apport: 15000, personnes: 1 }]) {
    const p = F.planFinancement({ prix: 250000, zone: 'B1', typologie: 'T3' }, saisie, F.PARAMETRES_DEFAUT, { echeancier: true });
    const e = p.echeancier, emprunte = p.principal + p.ptz + p.actionLogement;
    assert.ok(e.length >= 25, 'au moins la durée du prêt principal');
    assert.ok(e[e.length - 1].crd <= 2, 'tout est remboursé');
    const verse = e.reduce((s, a) => s + a.verse, 0), interets = e.reduce((s, a) => s + a.interets, 0);
    assert.ok(Math.abs(verse - interets - emprunte) < 30, `versé ${verse} = capital ${emprunte} + intérêts ${interets}`);
    assert.ok(Math.abs(interets - p.interets) / p.interets < 0.01, `intérêts ${interets} / ${p.interets}`);
    assert.ok(Math.abs(e.reduce((s, a) => s + a.assurance, 0) - p.assuranceTotale) < 30);
  }
  assert.strictEqual(F.planFinancement({ prix: 250000, zone: 'B1' }, { netMensuel: 4000, apport: 20000 }).echeancier, undefined);
});

test('plan de financement : Action Logement, cautionnement, lissage avec le PTZ, endettement', () => {
  const p = F.planFinancement({ prix: 250000, zone: 'B1', typologie: 'T3' }, S);
  assert.deepStrictEqual([p.fraisNotaire, p.ptz, p.actionLogement], [6250, 81000, 30000]);
  // besoin 256 250 + 1 000 − 20 000 = 237 250 ; prêts bancaires = (237 250 − 30 000) / (1 − 1,3 %)
  assert.strictEqual(p.principal + p.ptz, Math.round(207250 / 0.987));
  assert.strictEqual(p.caution, Math.round(0.013 * (p.principal + p.ptz)));
  assert.ok(p.lisse, 'prêt principal lissé avec le PTZ');
  assert.strictEqual(p.mensualite, p.mensualiteDebut, 'mensualité constante');
  assert.strictEqual(p.tauxEffort, Math.round(p.mensualite / 4000 * 1000) / 10);
  assert.ok(p.finançable);
  // lissage : valeur actuelle des échéances du prêt principal = capital emprunté
  const r = 0.039 / 12, M = p.mensualite - p.assuranceMois - F.mensualite(30000, 1, 300), q = 81000 / 156;
  let va = 0; for (let t = 1; t <= 300; t++) va += (M - (t > 24 && t <= 180 ? q : 0)) / (1 + r) ** t;
  assert.ok(Math.abs(va - p.principal) < 300, `VA ${Math.round(va)} ≠ ${p.principal}`);
  // Action Logement : 40 % du coût au plus ; réservé aux salariés du privé ; désactivable dans l'administration
  assert.strictEqual(F.planFinancement({ prix: 60000, zone: 'C' }, S).actionLogement, Math.round(61500 * 0.4));
  assert.strictEqual(F.planFinancement({ prix: 250000, zone: 'B1' }, { ...S, salariePrive: false }).actionLogement, 0);
  assert.strictEqual(F.planFinancement({ prix: 250000, zone: 'B1' }, S, { actionLogement: { actif: false } }).actionLogement, 0);
  // PTZ jamais supérieur aux autres prêts ; apport qui couvre tout : aucun prêt
  const gros = F.planFinancement({ prix: 250000, zone: 'A' }, { ...S, apport: 150000 });
  assert.ok(gros.ptz <= gros.principal + gros.actionLogement, `${gros.ptz} > ${gros.principal} + ${gros.actionLogement}`);
  const cash = F.planFinancement({ prix: 150000, zone: 'B2' }, { netMensuel: 2000, apport: 200000, personnes: 1 });
  assert.deepStrictEqual([cash.sansPret, cash.mensualite, cash.totalEmprunte], [true, 0, 0]);
  // budget maximal : finançable juste en dessous, pas au-dessus ; plus élevé avec le PTZ qu'en non primo-accédant
  const cap = F.capacite(S, undefined, 'B1');
  assert.ok(F.planFinancement({ prix: cap, zone: 'B1' }, S).finançable && !F.planFinancement({ prix: cap + 5000, zone: 'B1' }, S).finançable);
  assert.ok(cap > F.capacite({ ...S, primo: false }, undefined, 'B1'));
});

test('paramètres d\'administration ramenés à des valeurs plausibles', () => {
  const p = F.normaliserParametres({ taux: 42, duree: 40, assurance: -1, ptz: false, actionLogement: { montant: 99999, actif: false } });
  assert.deepStrictEqual([p.taux, p.duree, p.assurance, p.ptz, p.actionLogement.montant, p.actionLogement.actif, p.actionLogement.taux], [10, 27, 0, false, 40000, false, 1]);
});

test('collecte : lots hors périmètre Jeanbrun, prix occupant et accession aidée gardés pour la résidence principale', () => {
  const { enregistrerProgramme, enregistrerLots } = require('../src/scraper/persistance');
  const ex = require('../scripts/exporter-offre.js');
  const quand = new Date().toISOString();
  const libre = enregistrerProgramme('quartus', { nom: 'Les Jardins', url: 'https://www.groupe-quartus.com/programme/jardins', ville: 'Caen', codePostal: '14000' }, quand);
  const r = enregistrerLots(libre, [
    { ref: 'A01', typologie: 'T2', pieces: 2, surface: 45, prixAffiche: 210000, tvaAffichee: 0.2 },
    { ref: 'A02', typologie: 'T5', pieces: 5, surface: 110, prixAffiche: 520000, tvaAffichee: 0.2 },
    { ref: 'A03', typologie: 'T3', pieces: 3, surface: 65, prixAffiche: 280000, tvaAffichee: 0.2, prixReduit: 254300, tvaReduite: 0.055 },
    { ref: 'A04', typologie: 'T3', pieces: 3, surface: 64, prixAffiche: 190000, tvaAffichee: 0.055, occupant: true },
    { ref: 'M01', typologie: 'T4', pieces: 4, surface: 92, prixAffiche: 289000, tvaAffichee: 0.2, nature: 'maison' }
  ], quand);
  assert.deepStrictEqual([r.ok, r.tous, r.horsPerimetre], [2, 5, 3]);
  const brs = enregistrerProgramme('quartus', { nom: 'Le Clos BRS', url: 'https://www.groupe-quartus.com/programme/clos-brs', ville: 'Caen', codePostal: '14000', accession: true }, quand);
  assert.strictEqual(enregistrerLots(brs, [{ ref: 'B01', typologie: 'T2', pieces: 2, surface: 44, prixAffiche: 150000, tvaAffichee: 0.055 }], quand).ok, 0);

  const jb = ex.construire(), rp = ex.construire({ rp: true });
  assert.deepStrictEqual(jb.lots.map(l => l[2]).sort(), ['A01', 'A03'], 'offre Jeanbrun inchangée');
  assert.ok(jb.programmes.every(p => p.length === 15), 'format Jeanbrun inchangé');
  assert.deepStrictEqual(rp.lots.map(l => l[2]).sort(), ['A01', 'A02', 'A03', 'A04', 'B01', 'M01']);
  const parRef = Object.fromEntries(rp.lots.map(l => [l[2], l]));
  assert.deepStrictEqual(parRef.A03.slice(12), [254300, 0.055, 0, 0]);
  assert.strictEqual(parRef.M01[15], 1, 'maison : site résidence principale seulement');
  assert.strictEqual(parRef.A04[14], 1, 'prix réservé à l\'occupant');
  assert.strictEqual(rp.programmes[parRef.B01[1]][15], 1, 'programme en accession aidée');

  // fusion : un fragment d'avant le site résidence principale (sans offreRP) garde l'offre déjà publiée
  const frag = { promoteurs: ['quartus'], offre: jb, offreRP: rp, rapport: [] };
  assert.strictEqual(ex.fusionner([frag], null, { champ: 'offreRP' }).offre.lots.length, 6);
  const ancien = { promoteurs: ['quartus'], offre: jb, rapport: [] };
  const precedente = { ...rp, programmes: rp.programmes.map(p => { const c = [...p]; c[13] = new Date().toISOString(); return c; }) };
  assert.strictEqual(ex.fusionner([ancien], precedente, { champ: 'offreRP' }).offre.lots.length, 6);
});

test('API publique (CORS) et console d\'administration', async () => {
  const api = require('../src/plateforme/api');
  const RP = require('../src/plateforme/rp');
  const ex = require('../scripts/exporter-offre.js');
  const { magasin } = require('../src/plateforme/stockage');
  await magasin('offre').ecrire('courante', ex.construire());
  const B = 'https://www.jeanbrun-relance.fr';
  // sans offre résidence principale publiée : l'offre Jeanbrun sert de repli
  RP.viderCacheRP();
  let o = await (await api.rp(new Request(B + '/api/rp/offre'))).json();
  assert.deepStrictEqual([o.source, o.lots.length], ['jeanbrun', 2]);
  await ex.enregistrerRP(ex.construire({ rp: true }));
  RP.viderCacheRP();
  const rep = await api.rp(new Request(B + '/api/rp/offre', { headers: { origin: 'https://www.primo-neuf.fr' } }));
  assert.strictEqual(rep.headers.get('access-control-allow-origin'), '*');
  o = await rep.json();
  assert.deepStrictEqual([o.source, o.lots.length, o.programmes[0].length, o.lots[0].length], ['rp', 6, 12, 14]);
  assert.deepStrictEqual(o.lots.filter(l => l[13] === 1).map(l => [l[2], l[4]]), [['T4', 92]], 'maison repérée');
  process.env.RP_ORIGINES = 'https://www.primo-neuf.fr';
  assert.strictEqual((await api.rp(new Request(B + '/api/rp/parametres', { headers: { origin: 'https://autre.fr' } }))).headers.get('access-control-allow-origin'), null);
  assert.strictEqual((await api.rp(new Request(B + '/api/rp/parametres', { headers: { origin: 'https://www.primo-neuf.fr' } }))).headers.get('access-control-allow-origin'), 'https://www.primo-neuf.fr');
  delete process.env.RP_ORIGINES;

  const auth = { authorization: 'Basic ' + Buffer.from('admin:mdp-test').toString('base64') };
  assert.strictEqual((await api.admin(new Request(B + '/admin/rp'))).status, 401);
  assert.match(await (await api.admin(new Request(B + '/admin/rp', { headers: auth }))).text(), /paramètres de financement/);
  let e = await (await api.admin(new Request(B + '/admin/api/rp', { headers: auth }))).json();
  assert.deepStrictEqual([e.parametres.taux, e.offre.source, e.offre.lots], [3.9, 'rp', 6]);
  e = await (await api.admin(new Request(B + '/admin/api/rp', { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ ...e.parametres, taux: 3.5, actionLogement: { ...e.parametres.actionLogement, actif: false } }) }))).json();
  assert.deepStrictEqual([e.parametres.taux, e.parametres.actionLogement.actif, e.exemple.actionLogement], [3.5, false, 0]);
  const pub = await (await api.rp(new Request(B + '/api/rp/parametres'))).json();
  assert.deepStrictEqual([pub.parametres.taux, !!pub.parametres.majLe, pub.bareme.quotites.collectif], [3.5, true, [0.5, 0.4, 0.4, 0.2]]);

  // clic vers le promoteur depuis le site résidence principale : lot hors offre Jeanbrun retrouvé et compté
  const lotT5 = o.lots.find(l => l[2] === 'T5');
  const go = await api.go(new Request(B + '/go/rp/' + lotT5[0]), { params: { rid: 'rp', lotId: lotT5[0] } });
  assert.strictEqual(go.status, 302);
  assert.match(go.headers.get('location'), /groupe-quartus\.com\/programme\/jardins.*utm_campaign=residence-principale/);
  // même lot depuis le site Tout le neuf : origine et campagne propres
  const go2 = await api.go(new Request(B + '/go/rp/' + lotT5[0] + '?o=tout-le-neuf'), { params: { rid: 'rp', lotId: lotT5[0] } });
  assert.match(go2.headers.get('location'), /utm_campaign=tout-le-neuf/);
});

test('offre : une page programme lue pour deux promoteurs n’est publiée qu’une fois, chez celui qui l’héberge', () => {
  const ex = require('../scripts/exporter-offre.js');
  const maintenant = new Date().toISOString();
  const prog = (id, prom, url) => [id, prom, 'Nova', url, 'Montpellier', '34000', '34172', '34', 'A', null, null, [], null, maintenant, null];
  const lot = (id, i, prix) => [id, i, 'T2', 2, 45, 1, prix, 0.2];
  const url = 'https://www.vinci-immobilier.com/trouver-son-logement/nova-137311';
  const vinci = { promoteurs: ['vinci-immobilier'], offre: { programmes: [prog('v1', 'vinci-immobilier', url)], lots: [lot('a', 0, 379000)] }, rapport: [] };
  const urbat = { promoteurs: ['urbat'], offre: { programmes: [prog('u1', 'urbat', url + '#lots'), prog('u2', 'urbat', 'https://www.urbat.com/programme/tilia')], lots: [lot('b', 0, 315833.33), lot('c', 1, 181250)] }, rapport: [] };
  const r = ex.fusionner([urbat, vinci], null).offre;
  assert.deepStrictEqual(r.programmes.map(p => [p[0], p[1]]), [['u2', 'urbat'], ['v1', 'vinci-immobilier']]);
  assert.deepStrictEqual(r.lots.map(l => [l[0], r.programmes[l[1]][0]]), [['c', 'u2'], ['a', 'v1']]);
  assert.strictEqual(require('../src/scraper/lecteurs').LECTEURS.urbat, require('../src/scraper/lecteurs').LECTEURS['vinci-immobilier']);
});

test('offre : une collecte refusée par le site ne retire pas l’offre encore fraîche du promoteur', () => {
  const ex = require('../scripts/exporter-offre.js');
  const maintenant = new Date().toISOString();
  const prog = (id, prom) => [id, prom, 'Résidence', `https://${prom}.test/${id}`, 'Lyon', '69003', '69123', '69', 'A', null, null, [], null, maintenant, null];
  const precedente = { programmes: [prog('c1', 'cogedim'), prog('v1', 'vide-promo')], lots: [['x', 0, 'T2', 2, 45, 1, 250000, 0.2], ['y', 1, 'T3', 3, 60, 1, 300000, 0.2]] };
  const fragment = { promoteurs: ['cogedim', 'vide-promo'], offre: { programmes: [], lots: [] },
    rapport: [{ promoteur: 'cogedim', statut: 'refus' }, { promoteur: 'vide-promo', statut: 'vide' }] };
  const r = ex.fusionner([fragment], precedente);
  assert.deepStrictEqual(r.offre.programmes.map(p => p[0]), ['c1'], 'refus : offre de la veille reprise ; site vide : plus rien');
  assert.deepStrictEqual(r.repris, ['cogedim']);
});
