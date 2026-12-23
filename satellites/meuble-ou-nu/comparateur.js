'use strict';
/*
 * Comparateur « Meublé ou nu » : LMNP (loi de finances 2027) / location nue / projection Jeanbrun Relance.
 * Les trois scénarios partagent les mêmes hypothèses (prix, financement, charges, horizon) et les briques du
 * moteur du site (barème de l'impôt, déficit foncier, frais de notaire, plus-value, plafonds de loyer).
 *
 * Règles retenues (état au 23/12/2026) :
 * - Location nue : micro-foncier (abattement 30 %, recettes ≤ 15 000 €) ou réel (charges, intérêts, déficit
 *   imputable sur le revenu global jusqu'à 10 700 €, le reste reporté) ; prélèvements sociaux 17,2 %.
 * - LMNP : micro-BIC (abattement 50 %, recettes ≤ 83 600 €) ou réel ; loi de finances 2027 adoptée le 18/12/2026
 *   (non promulguée) : amortissement des locaux plafonné à 2,5 % par an et 10 000 € par foyer, amortissement
 *   non déduit perdu (plus de report) ; mobilier amorti sur 7 ans ; prélèvements sociaux 18,6 % ; à la revente,
 *   amortissements des locaux déduits réintégrés dans la plus-value (depuis 2025).
 * - Jeanbrun Relance (hypothèses du site jeanbrun-relance.fr) : logement neuf à TVA 10 %, loyer ≤ plafond
 *   intermédiaire + 10 %, amortissement 3,5 % de 80 % du prix plafonné à 10 000 €, amortissements non réintégrés
 *   dans la plus-value, engagement de 9 ans.
 */
const E = require('./moteur');
const H = require('../../config/hypotheses');

const REGLES = {
  microFoncier: { abatt: 0.30, seuil: 15000 },
  microBIC: { abatt: 0.50, seuil: E.B.microBIC.seuil },
  ps: { foncier: E.B.ps.foncier, bic: E.B.ps.bic },
  lmnp2027: { taux: 0.025, plafond: 10000, report: false },
  lmnpAvant: { taux: 1 / E.B.lmnp.dureeBati, plafond: Infinity, report: true },
  dureeMobilier: E.B.lmnp.dureeMobilier,
  jeanbrun: { taux: E.B.jeanbrun.inter.taux, assiette: E.B.jeanbrun.assiette, plafond: H.plafondAmortissement || E.B.jeanbrun.inter.plafond, majLoyer: 0.10, tva: H.tva, engagement: E.B.jeanbrun.duree },
  coefImposable: H.revenus.coefNetVersImposable
};

const DEFAUT = {
  revenus: 75000, imposable: 0, couple: true, enfants: 1,
  typeBien: 'neuf', prix: 220000, travaux: 0, surface: 45, zone: 'B1', mobilier: 6000, terrain: 15,
  loyerNu: 720, loyerMeuble: 830, vacanceNu: 2, vacanceMeuble: 4,
  taxeFonciere: 800, charges: 650, gestionNu: 7, gestionMeuble: 10, compta: 600, cfe: 250, entretienMobilier: 300,
  apport: 10000, taux: 3.4, duree: 25, assurance: 0.30,
  detention: 15, indexation: 1, valorisation: 1,
  regimeNu: 'auto', regimeMeuble: 'auto'
};

const num = (x, d = 0) => (Number.isFinite(+x) ? +x : d);
function normaliser(s0) {
  const s = { ...DEFAUT, ...(s0 || {}) };
  for (const k of Object.keys(DEFAUT)) if (typeof DEFAUT[k] === 'number') s[k] = Math.max(0, num(s[k], DEFAUT[k]));
  s.couple = s.couple === true || s.couple === 'true' || s.couple === 1 || s.couple === '1';
  s.enfants = Math.min(10, Math.round(s.enfants));
  s.typeBien = s.typeBien === 'ancien' ? 'ancien' : 'neuf';
  s.zone = ['Abis', 'A', 'B1', 'B2', 'C'].includes(s.zone) ? s.zone : 'B1';
  s.detention = Math.min(30, Math.max(1, Math.round(s.detention)));
  s.duree = Math.min(30, Math.max(1, Math.round(s.duree)));
  s.terrain = Math.min(80, s.terrain);
  s.surface = Math.max(9, s.surface);
  for (const k of ['regimeNu', 'regimeMeuble']) s[k] = ['auto', 'micro', 'reel'].includes(s[k]) ? s[k] : 'auto';
  return s;
}

function profil(s) {
  const revenu = s.imposable > 0 ? s.imposable : s.revenus * REGLES.coefImposable;
  const parts = E.partsIR(s.couple, s.enfants);
  const ir = E.impotRevenu(revenu, s.couple, parts);
  return { revenu, couple: s.couple, enfants: s.enfants, parts, impot: ir.net, tmi: ir.tmi };
}

/* Taux de rendement interne (annuel) d'une suite de flux, par dichotomie ; null si non défini */
function tri(flux) {
  const van = r => flux.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
  let a = -0.99, b = 1;
  let fa = van(a), fb = van(b);
  if (!(fa * fb < 0)) return null;
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2, fm = van(m);
    if (Math.abs(fm) < 1e-7) return m;
    if (fa * fm < 0) { b = m; fb = fm; } else { a = m; fa = fm; }
  }
  return (a + b) / 2;
}

/*
 * Simulation d'un scénario sur n années (revente à la fin de l'année n).
 * mode : 'nu-micro' | 'nu-reel' | 'lmnp-micro' | 'lmnp-reel' | 'lmnp-reel-avant' | 'jeanbrun'
 */
function simuler(mode, s, pr, n) {
  const jb = mode === 'jeanbrun', lmnp = mode.startsWith('lmnp'), nu = mode.startsWith('nu');
  const R = REGLES;
  // prix payé, frais de notaire, coût de l'opération
  const prix = s.prix;
  const tvaJB = R.jeanbrun.tva;
  const fn = jb ? E.fraisNotaire(prix, 'neuf', { tva: tvaJB }).total : E.fraisNotaire(prix, s.typeBien, { tva: 0.2 }).total;
  const travaux = jb ? 0 : s.travaux;
  const mobilier = lmnp ? s.mobilier : 0;
  const cout = prix + fn + travaux + mobilier;
  const apport = Math.min(s.apport, cout);
  const emprunt = Math.max(0, cout - apport);
  const ech = E.echeancier(emprunt, s.taux / 100, s.duree);
  const assuranceAn = emprunt * s.assurance / 100;
  // loyer
  let loyer = lmnp ? s.loyerMeuble : s.loyerNu, plafond = null;
  if (jb) {
    const su = E.surfaceUtile(s.surface, 0);
    plafond = E.loyerPlafond(s.zone, 'inter', su).mensuel * (1 + R.jeanbrun.majLoyer);
    loyer = Math.min(s.loyerNu, Math.floor(plafond));
  }
  const vacance = Math.min(52, lmnp ? s.vacanceMeuble : s.vacanceNu) / 52;
  const gestion = (lmnp ? s.gestionMeuble : s.gestionNu) / 100;
  // amortissements
  const baseBati = (prix + fn + travaux) * (1 - s.terrain / 100);
  const regleL = mode === 'lmnp-reel-avant' ? R.lmnpAvant : R.lmnp2027;
  const amBati = mode === 'lmnp-reel' || mode === 'lmnp-reel-avant' ? Math.min(baseBati * Math.min(regleL.taux, 1 / E.B.lmnp.dureeBati), regleL.plafond) : 0;
  const amMob = mode === 'lmnp-reel' || mode === 'lmnp-reel-avant' ? mobilier / R.dureeMobilier : 0;
  const baseJB = R.jeanbrun.assiette * prix;
  const amJB = jb ? Math.min(R.jeanbrun.taux * baseJB, R.jeanbrun.plafond) : 0;

  const irBase = E.irNet(pr.revenu, pr);
  let reportFoncier = 0, defBIC = 0, ard = 0, cumulBati = 0, cumulMob = 0, cumulJB = 0, batiDeduit = 0;
  const annees = [];
  for (let y = 1; y <= n; y++) {
    const g = Math.pow(1 + s.indexation / 100, y - 1);
    const recettes = loyer * 12 * g * (1 - vacance);
    let charges = (s.taxeFonciere + s.charges) * g + gestion * recettes;
    if (lmnp) charges += (s.compta + s.entretienMobilier + (y > 1 ? s.cfe : 0)) * g;
    const interets = y <= s.duree && ech.years[y - 1] ? ech.years[y - 1].interets : 0;
    const assurance = y <= s.duree ? assuranceAn : 0;
    const credit = y <= s.duree ? ech.mensualite * 12 + assurance : 0;
    let taxable = 0, imputable = 0, ps = 0, amort = 0;

    if (mode === 'nu-micro') {
      taxable = recettes * (1 - R.microFoncier.abatt); ps = R.ps.foncier;
    } else if (nu || jb) {
      // régime réel des revenus fonciers (travaux de l'ancien déduits la première année)
      let am = 0;
      if (jb) { am = Math.max(0, Math.min(amJB, baseJB - cumulJB)); cumulJB += am; amort = am; }
      const r = E.resultatFoncier({ recettes, interets: interets + assurance, autresCharges: charges + am + (y === 1 ? travaux : 0), plafond: E.B.deficit.plafond });
      taxable = r.taxable;
      const use = Math.min(reportFoncier, taxable);
      taxable -= use;
      reportFoncier = reportFoncier - use + r.report;
      imputable = r.imputable; ps = R.ps.foncier;
    } else if (mode === 'lmnp-micro') {
      taxable = recettes * (1 - R.microBIC.abatt); ps = R.ps.bic;
    } else {
      // LMNP au réel : l'amortissement ne peut ni créer ni augmenter un déficit
      ps = R.ps.bic;
      const aB = Math.max(0, Math.min(amBati, baseBati - cumulBati)), aM = y <= R.dureeMobilier ? amMob : 0;
      const amAn = aB + aM;
      let res = recettes - charges - interets - assurance;
      let used = 0;
      if (res < 0) { defBIC += -res; if (regleL.report) ard += amAn; }
      else {
        const d = Math.min(res, defBIC); defBIC -= d; res -= d;
        const dispo = amAn + (regleL.report ? ard : 0);
        used = Math.min(res, dispo);
        if (regleL.report) ard = dispo - used;
        taxable = res - used;
      }
      // part des locaux dans l'amortissement déduit (réintégrée dans la plus-value)
      const partBati = amAn > 0 ? aB / amAn : 0;
      batiDeduit += used * (regleL.report ? (amBati / (amBati + amMob || 1)) : partBati);
      cumulBati += aB; cumulMob += aM; amort = used;
    }
    const impot = E.irNet(pr.revenu + taxable - imputable, pr) - irBase + taxable * ps;
    const tresorerie = recettes - charges - credit - impot;
    annees.push({ y, recettes, charges, interets, assurance, credit, amort, taxable, imputable, impot, tresorerie });
  }

  // revente à la fin de l'année n
  const baseValeur = jb ? prix / (1 + tvaJB) * 1.2 : prix + travaux; // un logement acheté à TVA réduite se revend au prix du marché (TVA 20 %)
  const cession = baseValeur * Math.pow(1 + s.valorisation / 100, n);
  const fraisAcq = Math.max(fn, E.B.pv.forfaitFrais * prix);
  const travauxPV = n > 5 ? E.B.pv.forfaitTravaux * prix : 0;
  const pv = E.impotPV({ cession, prixAcq: prix, frais: fraisAcq, travaux: travauxPV, amortCumul: lmnp ? batiDeduit : 0, annees: n });
  const impotPV = (lmnp && batiDeduit > 0) ? pv.avec.total : pv.sans.total;
  const crd = n <= s.duree && ech.years[n - 1] ? ech.years[n - 1].crd : (n > s.duree ? 0 : emprunt);
  const tresoRevente = cession - crd - impotPV;
  const sumT = annees.reduce((a, x) => a + x.tresorerie, 0);
  const impots = annees.reduce((a, x) => a + x.impot, 0);
  const enrichissement = sumT + tresoRevente - apport;
  const flux = [-apport, ...annees.map((x, i) => x.tresorerie + (i === n - 1 ? tresoRevente : 0))];
  return {
    mode, n, prix, fn, cout, apport, emprunt, mensualite: ech.mensualite, assuranceMensuelle: assuranceAn / 12,
    loyer, plafond, amortissementAnnuel: jb ? amJB : amBati + amMob, amortissementLocaux: jb ? amJB : amBati,
    annees, impots, effortMensuel: -sumT / (12 * n), tresorerieCumulee: sumT,
    cession, crd, impotPV, amortissementsReintegres: lmnp ? batiDeduit : 0, tresoRevente, enrichissement, tri: tri(flux)
  };
}

const LIBELLES = {
  'nu-micro': 'Location nue, micro-foncier', 'nu-reel': 'Location nue, régime réel',
  'lmnp-micro': 'LMNP, micro-BIC', 'lmnp-reel': 'LMNP, régime réel (loi de finances 2027)', 'lmnp-reel-avant': 'LMNP, régime réel (règles 2026)',
  jeanbrun: 'Jeanbrun Relance (neuf, location nue)'
};

/* Meilleur régime sur l'horizon choisi, parmi ceux qui sont possibles */
function meilleur(modes, s, pr, n) {
  const res = modes.map(m => simuler(m, s, pr, n)).filter(r => {
    if (r.mode === 'nu-micro') return r.annees.every(a => a.recettes <= REGLES.microFoncier.seuil);
    if (r.mode === 'lmnp-micro') return r.annees.every(a => a.recettes <= REGLES.microBIC.seuil);
    return true;
  });
  return res.sort((a, b) => b.enrichissement - a.enrichissement)[0];
}

function comparer(saisie) {
  const s = normaliser(saisie), pr = profil(s), n = s.detention;
  const modesNu = s.regimeNu === 'auto' ? ['nu-micro', 'nu-reel'] : [s.regimeNu === 'micro' ? 'nu-micro' : 'nu-reel'];
  const modesM = s.regimeMeuble === 'auto' ? ['lmnp-micro', 'lmnp-reel'] : [s.regimeMeuble === 'micro' ? 'lmnp-micro' : 'lmnp-reel'];
  const nu = meilleur(modesNu, s, pr, n) || simuler('nu-reel', s, pr, n);
  const lmnp = meilleur(modesM, s, pr, n) || simuler('lmnp-reel', s, pr, n);
  // le même régime LMNP avec les règles 2026, pour mesurer l'effet de la loi de finances 2027
  const lmnpAvant = lmnp.mode === 'lmnp-reel' ? simuler('lmnp-reel-avant', s, pr, n) : null;
  const nJB = Math.max(n, REGLES.jeanbrun.engagement);
  const jeanbrun = simuler('jeanbrun', s, pr, nJB);
  // enrichissement si l'on revend à la fin de chaque année (courbes)
  const courbe = mode => Array.from({ length: 30 }, (_, i) => simuler(mode, s, pr, i + 1).enrichissement);
  return {
    saisie: s, profil: pr, n, nJeanbrun: nJB,
    nu: { ...nu, libelle: LIBELLES[nu.mode] }, lmnp: { ...lmnp, libelle: LIBELLES[lmnp.mode] },
    lmnpAvant: lmnpAvant && { ...lmnpAvant, libelle: LIBELLES['lmnp-reel-avant'] },
    jeanbrun: { ...jeanbrun, libelle: LIBELLES.jeanbrun },
    courbes: { nu: courbe(nu.mode), lmnp: courbe(lmnp.mode), jeanbrun: courbe('jeanbrun') }
  };
}

module.exports = { comparer, simuler, normaliser, profil, tri, DEFAUT, REGLES, LIBELLES };
