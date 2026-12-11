/*
 * Moteur de calcul repris À L'IDENTIQUE du fichier « Simulateurs_Jeanbrun_v10_7.html »
 * (lignes 681 à 1405 : barèmes au 8 octobre 2026, IR, crédit, frais de notaire, Jeanbrun, plus-value…).
 *
 * NE PAS MODIFIER CE FICHIER À LA MAIN : il doit rester identique au simulateur de référence.
 * Pour mettre à jour : extraire le bloc « Moteur de calcul » de la nouvelle version du simulateur,
 * le coller sous ce commentaire, puis mettre à jour l'empreinte dans test/moteur.test.js.
 * Les hypothèses propres au site (Jeanbrun 2027) vivent dans config/hypotheses.js et src/engine/jeanbrun2027.js.
 */
/* ---- DÉBUT DU BLOC COPIÉ ---- */
/* ===== Moteur de calcul — barèmes en vigueur au 8 octobre 2026 ===== */
const B = {
  ir: {
    tranches: [[11600, 0], [29579, 0.11], [84577, 0.30], [181917, 0.41], [Infinity, 0.45]],
    demiPart: 1807,
    decote: { seulSeuil: 1982, seulBase: 897, coupleSeuil: 3277, coupleBase: 1483, taux: 0.4525 }
  },
  ps: { foncier: 0.172, bic: 0.186 },
  deficit: { plafond: 10700, plafondEnergie: 21400 },
  loyers: {
    inter:      { Abis: 19.71, A: 14.64, B1: 11.80, B2: 10.26, C: 10.26 },
    social:     { Abis: 13.68, A: 10.17, B1: 8.20,  B2: 7.12,  C: 7.12 },
    tresSocial: { Abis: 10.93, A: 8.12,  B1: 6.55,  B2: 5.69,  C: 5.69 }
  },
  jeanbrun: {
    inter:      { taux: 0.035, plafond: 8000,  label: 'Intermédiaire' },
    social:     { taux: 0.045, plafond: 10000, label: 'Social' },
    tresSocial: { taux: 0.055, plafond: 12000, label: 'Très social' },
    assiette: 0.8, duree: 9
  },
  pv: { ir: 0.19, ps: 0.172, forfaitFrais: 0.075, forfaitTravaux: 0.15 },
  notaire: { tpfNeuf: 0.00715, dmtoMajore: 0.063185, dmtoReduit: 0.058067, csi: 0.001, debours: 1200, lots: 40, hlm: false },
  /* Émoluments du notaire : 1re vente de logements neufs, selon le nombre de logements du permis de construire (taux par tranche d'assiette) */
  emol: {
    standard: [3.870, 1.596, 1.064, 0.799],
    libre: [[10, '1 à 10 logements', [3.870, 1.596, 1.064, 0.799]], [24, '11 à 24 logements', [3.096, 1.277, 0.851, 0.639]], [99, '25 à 99 logements', [2.580, 1.064, 0.709, 0.532]], [249, '100 à 249 logements', [1.935, 0.798, 0.532, 0.399]], [499, '250 à 499 logements', [1.548, 0.639, 0.426, 0.319]], [Infinity, '500 logements et plus', [1.290, 0.532, 0.355, 0.266]]],
    hlm: [[100, "Jusqu'à 100 logements", [2.322, 0.957, 0.639, 0.479]], [249, '101 à 249 logements', [1.935, 0.799, 0.532, 0.399]], [499, '250 à 499 logements', [1.548, 0.639, 0.426, 0.319]], [Infinity, '500 logements et plus', [1.290, 0.532, 0.355, 0.266]]]
  },
  ptz: {
    ress: {
      A:  [49000, 73500, 88200, 102900, 117600, 132300, 147000, 161700],
      B1: [34500, 51750, 62100, 72450, 82800, 93150, 103500, 113850],
      B2: [31500, 47250, 56700, 66150, 75600, 85050, 94500, 103950],
      C:  [28500, 42750, 51300, 59850, 68400, 76950, 85500, 94050]
    },
    op: {
      A:  [150000, 225000, 270000, 315000, 360000],
      B1: [135000, 202500, 243000, 283500, 324000],
      B2: [110000, 165000, 198000, 231000, 264000],
      C:  [100000, 150000, 180000, 210000, 240000]
    },
    coef: [1, 1.5, 1.8, 2.1, 2.4, 2.7, 3.0, 3.3],
    seuils: { A: [25000, 31000, 37000], B1: [21500, 26000, 30000], B2: [18000, 22500, 27000], C: [15000, 19500, 24000] },
    quotite: { collectif: [0.5, 0.4, 0.4, 0.2], maison: [0.3, 0.2, 0.2, 0.1] },
    differe: [10, 8, 2, 0],
    duree: [25, 20, 15, 10]
  },
  psla: {
    ress: {
      A:  { base: [38844, 58057, 76105, 90863, 108107, 121650], plus: 13557 },
      B1: { base: [38844, 58057, 69786, 83594, 98956, 111359], plus: 12408 },
      B2: { base: [33771, 45100, 54235, 65476, 77023, 86805], plus: 9683 }
    },
    prixM2HT: { Abis: 5837, A: 4423, B1: 3542, B2: 3269, C: 2857 }
  },
  malraux: { plafond: 400000, report: 3 },
  mh: { report: 6 },
  microBIC: { abatt: 0.5, seuil: 83600 },
  lmnp: { dureeBati: 30, dureeMobilier: 7 }
};

const ZONES = [['Abis', 'A bis'], ['A', 'A'], ['B1', 'B1'], ['B2', 'B2'], ['C', 'C']];
const zoneLabel = z => (ZONES.find(x => x[0] === z) || [z, z])[1];
const ptzZone = z => (z === 'Abis' ? 'A' : z);
const pslaZone = z => (z === 'Abis' || z === 'A') ? 'A' : (z === 'B1' ? 'B1' : 'B2');
const clampN = (n, max) => Math.min(Math.max(Math.round(n) || 1, 1), max) - 1;

/* ---------- Impôt sur le revenu ---------- */
function partsIR(couple, enfants) {
  let p = couple ? 2 : 1;
  for (let k = 1; k <= (enfants || 0); k++) p += k <= 2 ? 0.5 : 1;
  return p;
}
function bareme(qf) {
  let impot = 0, prev = 0, tmi = 0;
  const detail = [];
  for (const [lim, t] of B.ir.tranches) {
    const part = Math.max(0, Math.min(qf, lim) - prev);
    if (qf > prev) tmi = t;
    detail.push({ de: prev, a: lim, taux: t, base: part, impot: part * t });
    impot += part * t;
    prev = lim;
  }
  return { impot, tmi, detail };
}
function impotRevenu(R, couple, parts) {
  R = Math.max(0, R || 0);
  const base = couple ? 2 : 1;
  const a = bareme(R / parts);
  let brut = a.impot * parts, tmi = a.tmi, plafonne = false, detail = a.detail.map(d => ({ ...d, impot: d.impot * parts }));
  if (parts > base) {
    const b = bareme(R / base);
    const brutBase = b.impot * base;
    const maxAv = (parts - base) * 2 * B.ir.demiPart;
    if (brutBase - brut > maxAv) {
      brut = brutBase - maxAv; plafonne = true; tmi = b.tmi;
      detail = b.detail.map(d => ({ ...d, impot: d.impot * base }));
    }
  }
  const d = B.ir.decote;
  const seuil = couple ? d.coupleSeuil : d.seulSeuil, bd = couple ? d.coupleBase : d.seulBase;
  let decote = 0;
  if (brut < seuil) decote = Math.min(brut, Math.max(0, bd - d.taux * brut));
  const net = Math.round(Math.max(0, brut - decote));
  return { brut, decote, net, tmi, plafonne, parts, taux: R > 0 ? net / R : 0, detail };
}
const irNet = (R, profil) => impotRevenu(R, profil.couple, partsIR(profil.couple, profil.enfants)).net;

/* ---------- Crédit ---------- */
function pmt(P, taux, ans) {
  const n = Math.round(ans * 12), i = taux / 12;
  if (P <= 0 || n <= 0) return 0;
  return i === 0 ? P / n : P * i / (1 - Math.pow(1 + i, -n));
}
function echeancier(P, taux, ans) {
  const i = taux / 12, m = pmt(P, taux, ans);
  let crd = P;
  const years = [];
  for (let y = 0; y < ans; y++) {
    let int = 0, cap = 0;
    for (let k = 0; k < 12; k++) {
      const ii = crd * i, c = m - ii;
      int += ii; cap += c; crd -= c;
    }
    years.push({ interets: int, capital: cap, crd: Math.max(0, crd) });
  }
  return { mensualite: m, years, coutInterets: years.reduce((s, y) => s + y.interets, 0) };
}
const interetsAnnee = (ech, y) => (ech.years[y - 1] ? ech.years[y - 1].interets : 0);

/* Lissage prêt principal + PTZ : mensualité totale constante sur la durée du prêt principal */
function planFinancement(P, taux, ans, ptz) {
  const N = Math.round(ans * 12), i = taux / 12;
  if (!ptz || !ptz.montant) {
    const m = pmt(P, taux, ans);
    return { lisse: false, mensualite: m, mensualiteMax: m, ptzMensuel: 0, coutInterets: m * N - P, phases: [{ de: 1, a: ans, m }] };
  }
  const rembM = (ptz.duree - ptz.differe) * 12, ptzM = ptz.montant / rembM;
  const ptzAt = t => (t > ptz.differe * 12 && t <= ptz.duree * 12) ? ptzM : 0;
  const base = pmt(P, taux, ans);
  if (ptz.duree <= ans && P > 0) {
    let pv = 0;
    for (let t = 1; t <= N; t++) pv += ptzAt(t) / Math.pow(1 + i, t);
    const af = i === 0 ? N : (1 - Math.pow(1 + i, -N)) / i;
    const M = (P + pv) / af;
    let ok = true;
    for (let t = 1; t <= N; t++) if (M - ptzAt(t) < 0) { ok = false; break; }
    if (ok) return { lisse: true, mensualite: M, mensualiteMax: M, ptzMensuel: ptzM, coutInterets: M * N - P - ptz.montant, phases: [{ de: 1, a: ans, m: M }] };
  }
  // Sans lissage : phases successives
  const bounds = [...new Set([0, ptz.differe, ptz.duree, ans].filter(x => x <= Math.max(ans, ptz.duree)))].sort((a, b) => a - b);
  const phases = [];
  for (let k = 0; k < bounds.length - 1; k++) {
    const de = bounds[k] + 1, a = bounds[k + 1];
    const mid = (bounds[k] * 12) + 1;
    const m = (mid <= N ? base : 0) + ptzAt(mid);
    if (m > 0) phases.push({ de, a, m });
  }
  const mMax = Math.max(...phases.map(p => p.m));
  return { lisse: false, mensualite: phases[0] ? phases[0].m : base, mensualiteMax: mMax, ptzMensuel: ptzM, coutInterets: base * N - P, phases };
}

/* ---------- Frais de notaire ---------- */
function emolumentsHT(p, rates = B.emol.standard) {
  const r = rates.map(x => x / 100);
  return r[0] * Math.min(p, 6500)
    + r[1] * Math.max(0, Math.min(p, 17000) - 6500)
    + r[2] * Math.max(0, Math.min(p, 60000) - 17000)
    + r[3] * Math.max(0, p - 60000);
}
function trancheLogements(lots, hlm) {
  const g = hlm ? B.emol.hlm : B.emol.libre;
  const n = Math.max(1, Math.round(lots || 1));
  const t = g.find(x => n <= x[0]) || g[g.length - 1];
  return { max: t[0], label: t[1], rates: t[2], grille: g };
}
function fraisNotaire(prix, type, opts = {}) {
  prix = Math.max(0, prix || 0);
  if (!prix) return { droits: 0, emol: 0, csi: 0, debours: 0, total: 0, tranche: null };
  const tva = opts.tva ?? 0.2;
  const tranche = type === 'neuf' ? trancheLogements(opts.lots ?? B.notaire.lots, opts.hlm ?? B.notaire.hlm) : null;
  const emol = emolumentsHT(prix, tranche ? tranche.rates : B.emol.standard) * 1.2;
  const csi = Math.max(15, prix * B.notaire.csi);
  const debours = opts.debours ?? B.notaire.debours;
  const droits = type === 'neuf'
    ? B.notaire.tpfNeuf * prix / (1 + tva)
    : prix * (opts.dmto === 'reduit' ? B.notaire.dmtoReduit : B.notaire.dmtoMajore);
  return { droits, emol, csi, debours, total: droits + emol + csi + debours, tranche };
}

/* ---------- PTZ ---------- */
function calcPTZ({ zone, n, rfr, cout, type = 'collectif', primo = true }) {
  const z = ptzZone(zone);
  const i8 = clampN(n, 8), i5 = clampN(n, 5);
  const revenu = Math.max(rfr || 0, (cout || 0) / 9);
  const plafond = B.ptz.ress[z][i8];
  const qf = revenu / B.ptz.coef[i8];
  const s = B.ptz.seuils[z];
  const tranche = qf <= s[0] ? 1 : qf <= s[1] ? 2 : qf <= s[2] ? 3 : 4;
  const plafOp = B.ptz.op[z][i5];
  const base = Math.min(cout || 0, plafOp);
  const quotite = B.ptz.quotite[type][tranche - 1];
  const sousPlafond = revenu <= plafond;
  const eligible = !!primo && sousPlafond;
  return {
    eligible, sousPlafond, primo: !!primo, revenu, plafond, qf, tranche, plafOp, base, quotite,
    montant: eligible ? Math.round(base * quotite) : 0,
    differe: B.ptz.differe[tranche - 1], duree: B.ptz.duree[tranche - 1],
    revenuPlancher: (cout || 0) / 9 > (rfr || 0)
  };
}

/* ---------- Plafonds accession sociale (PSLA / BRS / TVA 5,5 %) ---------- */
function plafondPSLA(zone, n) {
  const t = B.psla.ress[pslaZone(zone)];
  n = Math.max(1, Math.round(n) || 1);
  return n <= 6 ? t.base[n - 1] : t.base[5] + (n - 6) * t.plus;
}

/* ---------- Loyer plafond (Jeanbrun / LLI) ---------- */
function surfaceUtile(hab, annexes) { return (hab || 0) + Math.min((annexes || 0) / 2, 8); }
function loyerPlafond(zone, niveau, su) {
  const coef = niveau === 'inter' ? Math.min(1.2, 0.7 + 19 / su) : 1;
  const m2 = B.loyers[niveau][zone];
  return { m2, coef, mensuel: su > 0 ? m2 * coef * su : 0 };
}

/* ---------- Revenus fonciers : résultat annuel avec déficit ---------- */
function resultatFoncier({ recettes, interets, autresCharges, plafond }) {
  const A = recettes - interets;
  let taxable = 0, imputable = 0, report = 0;
  if (A >= 0) {
    const res = A - autresCharges;
    if (res >= 0) taxable = res;
    else { const def = -res; imputable = Math.min(def, plafond); report = def - imputable; }
  } else {
    imputable = Math.min(autresCharges, plafond);
    report = -A + (autresCharges - imputable);
  }
  return { taxable, imputable, report, resultat: recettes - interets - autresCharges };
}

/* ---------- Jeanbrun (statut du bailleur privé, neuf) ---------- */
function calcJeanbrun(v, profil) {
  const lli = !!v.lli;
  const tva = lli ? 0.1 : ([0.2, 0.1, 0.055].includes(+v.tva) ? +v.tva : 0.2);
  const tvaReduite = tva < 0.2;
  const ht = v.prix / 1.2;
  const prix = tvaReduite ? ht * (1 + tva) : v.prix;
  const H = Math.min(30, Math.max(9, Math.round(v.detention || 9)));
  const su = surfaceUtile(v.surface, v.annexes);
  const libre = v.niveau === 'libre';
  const maj10 = v.niveau === 'inter10';
  const lp0 = loyerPlafond(v.zone, libre || maj10 ? 'inter' : v.niveau, su);
  const lp = maj10 ? { ...lp0, m2: lp0.m2 * 1.1, mensuel: lp0.mensuel * 1.1, maj: 0.1 } : lp0;
  const loyer = v.loyer > 0 ? v.loyer : Math.floor(lp.mensuel);
  const fn = v.fraisOfferts ? 0 : fraisNotaire(prix, 'neuf', { tva }).total;
  const emprunt = Math.max(0, prix + fn - v.apport);
  const ech = echeancier(emprunt, v.taux / 100, v.duree);
  const pN = libre ? { ...B.jeanbrun.inter, label: 'Libre' } : maj10 ? { ...B.jeanbrun.inter, label: 'Intermédiaire LLI + 10 %' } : B.jeanbrun[v.niveau];
  const tMode = v.tauxMode || 'legal';
  const taux = tMode === 'legal' ? pN.taux : tMode === 'perso' ? Math.max(0, v.tauxPerso || 0) / 100 : Number(tMode) / 100;
  const pB = { ...pN, taux, tauxLegal: pN.taux, tauxChoisi: tMode !== 'legal' && Math.abs(taux - pN.taux) > 1e-9 };
  const mode = v.plafondMode || 'legal';
  const plafond = mode === 'legal' ? pB.plafond : mode === 'aucun' ? Infinity : mode === 'perso' ? Math.max(0, v.plafondPerso || 0) : Number(mode);
  const p = { ...pB, plafond, plafondLegal: pB.plafond, mode, choisi: mode !== 'legal' && plafond !== pB.plafond };
  const amortTheo = p.taux * B.jeanbrun.assiette * prix;
  const amort = Math.min(amortTheo, p.plafond);
  const baseAmort = B.jeanbrun.assiette * prix;
  const autresRF = Math.max(0, v.autresRF || 0);
  const taxeSans = irNet(profil.revenu + autresRF, profil) + autresRF * B.ps.foncier;
  let tfEco = 0;

  function run(avecAmort) {
    let report = 0, cumul = 0;
    const rows = [];
    for (let y = 1; y <= H; y++) {
      const g = Math.pow(1 + (v.indexation || 0) / 100, y - 1);
      const tfNeutre = lli && y <= 20;
      const tfAn = tfNeutre ? 0 : v.tf;
      if (avecAmort && tfNeutre) tfEco += v.tf * g;
      const loyers = loyer * 12 * g;
      const gestion = loyers * Math.max(0, v.gestion || 0) / 100;
      const charges = (tfAn + v.charges) * g + gestion;
      const interets = interetsAnnee(ech, y);
      const am = avecAmort ? Math.max(0, Math.min(amort, baseAmort - cumul)) : 0;
      cumul += am;
      const r = resultatFoncier({ recettes: loyers + autresRF, interets, autresCharges: charges + am, plafond: B.deficit.plafond });
      let taxable = r.taxable;
      const use = Math.min(report, taxable);
      taxable -= use;
      report = report - use + r.report;
      const taxe = irNet(profil.revenu + taxable - r.imputable, profil) + taxable * B.ps.foncier;
      const impact = taxe - taxeSans; // < 0 = économie
      const credit = y <= v.duree ? ech.mensualite * 12 : 0;
      const effort = credit + charges - loyers + impact;
      rows.push({ y, loyers, gestion, interets, charges, amort: am, resultat: r.resultat, imputable: r.imputable, report, impact, credit, effort });
    }
    return rows;
  }
  const rows = run(true), sans = run(false);
  const eco = -rows.reduce((s, r) => s + r.impact, 0);
  const ecoSans = -sans.reduce((s, r) => s + r.impact, 0);
  const effortMoy = rows.reduce((s, r) => s + r.effort, 0) / (12 * rows.length);
  const ecoTVA = tvaReduite ? v.prix - prix : 0;
  const amortCumul = rows.reduce((s, r) => s + r.amort, 0);
  const valo = (v.valo || 0) / 100;
  const cession = v.prixRevente > 0 ? v.prixRevente : v.prix * Math.pow(1 + valo, H);
  const fraisReels = fn, fraisForfait = B.pv.forfaitFrais * prix;
  const fraisAcq = Math.max(fraisReels, fraisForfait);
  const travaux = v.forfaitTravaux && H > 5 ? B.pv.forfaitTravaux * prix : 0;
  const pv = impotPV({ cession, prixAcq: prix, frais: fraisAcq, travaux, amortCumul, annees: H });
  const crd = H <= v.duree && ech.years[H - 1] ? ech.years[H - 1].crd : 0;
  const complTVAsortie = lli && H < 15 ? ht * 0.1 : 0;
  const tresoRevente = cession - crd - pv.avec.total - complTVAsortie;
  const effortCumul = rows.reduce((s, r) => s + r.effort, 0);
  const gainNet = tresoRevente - v.apport - effortCumul;
  return {
    cessionAuto: !(v.prixRevente > 0), H, baseAmort, baseEpuisee: amortCumul >= baseAmort - 0.5, cession, fraisAcq, fraisReels, fraisForfait, travaux, pv, crd, complTVAsortie, tresoRevente, effortCumul, gainNet, apport: v.apport,
    lli, tva, tvaReduite, ht, prix, ecoTVA, tfEco, complementTVA: lli ? ht * 0.1 : 0, avantage: ecoTVA + tfEco + eco,
    su, lp, loyer, loyerAuto: !(v.loyer > 0), depasse: loyer > lp.mensuel + 0.5, libre, maj10, ecartLoyer: lp.mensuel > 0 ? loyer / lp.mensuel - 1 : 0,
    fn, emprunt, mensualite: ech.mensualite, amortTheo, amort, plafonne: amortTheo > p.plafond + 0.5, p,
    rows, eco, gain: eco - ecoSans, effortMoy, amortCumul, reportFin: rows[rows.length - 1].report,
    tmi: impotRevenu(profil.revenu, profil.couple, partsIR(profil.couple, profil.enfants)).tmi,
    rendementBrut: loyer * 12 / prix
  };
}

/* ---------- Plus-value immobilière des particuliers ---------- */
function abattementsPV(n) {
  n = Math.floor(n);
  const ir = n < 6 ? 0 : n <= 21 ? (n - 5) * 0.06 : 1;
  const ps = n < 6 ? 0 : n <= 21 ? (n - 5) * 0.0165 : n === 22 ? 0.28 : n < 30 ? Math.min(1, 0.28 + (n - 22) * 0.09) : 1;
  return { ir: Math.min(1, ir), ps: Math.min(1, ps) };
}
function surtaxePV(pv) {
  if (pv <= 50000) return 0;
  if (pv <= 60000) return 0.02 * pv - (60000 - pv) / 20;
  if (pv <= 100000) return 0.02 * pv;
  if (pv <= 110000) return 0.03 * pv - (110000 - pv) / 10;
  if (pv <= 150000) return 0.03 * pv;
  if (pv <= 160000) return 0.04 * pv - (160000 - pv) * 0.15;
  if (pv <= 200000) return 0.04 * pv;
  if (pv <= 210000) return 0.05 * pv - (210000 - pv) * 0.20;
  if (pv <= 250000) return 0.05 * pv;
  if (pv <= 260000) return 0.06 * pv - (260000 - pv) * 0.25;
  return 0.06 * pv;
}
function impotPV({ cession, prixAcq, frais, travaux, amortCumul, annees }) {
  const ab = abattementsPV(annees);
  const acqSans = prixAcq + frais + travaux;
  const acq = acqSans - amortCumul;
  const calc = base => {
    const brute = Math.max(0, cession - base);
    const netIR = brute * (1 - ab.ir), netPS = brute * (1 - ab.ps);
    const ir = netIR * B.pv.ir, ps = netPS * B.pv.ps, sur = surtaxePV(netIR);
    return { brute, netIR, netPS, ir, ps, sur, total: ir + ps + sur };
  };
  return { ab, acqSans, acq, avec: calc(acq), sans: calc(acqSans) };
}

/* ---------- LMNP au réel vs micro-BIC ---------- */
function calcLMNP(v, profil) {
  const fn = v.fraisOfferts ? 0 : fraisNotaire(v.prix, 'neuf').total;
  const emprunt = Math.max(0, v.prix + v.mobilier + fn - v.apport);
  const ech = echeancier(emprunt, v.taux / 100, v.duree);
  const baseBati = (v.prix + fn) * (1 - v.terrain / 100);
  const amBati = baseBati / B.lmnp.dureeBati;
  const amMob = v.mobilier / B.lmnp.dureeMobilier;
  const H = v.horizon || 20;
  const irBase = irNet(profil.revenu, profil);
  let defStock = 0, ardStock = 0, amortDeduits = 0;
  const rows = [];
  for (let y = 1; y <= H; y++) {
    const g = Math.pow(1 + (v.indexation || 0) / 100, y - 1);
    const recettes = v.loyer * 12 * g;
    const interets = interetsAnnee(ech, y);
    const charges = (v.tf + v.charges + v.compta) * g;
    const amortAn = (y <= B.lmnp.dureeBati ? amBati : 0) + (y <= B.lmnp.dureeMobilier ? amMob : 0);
    let res = recettes - charges - interets, taxable = 0, used = 0;
    if (res < 0) { defStock += -res; ardStock += amortAn; }
    else {
      const d = Math.min(res, defStock); defStock -= d; res -= d;
      const avail = amortAn + ardStock; used = Math.min(res, avail); ardStock = avail - used;
      taxable = res - used;
    }
    amortDeduits += used;
    const taxeReel = irNet(profil.revenu + taxable, profil) - irBase + taxable * B.ps.bic;
    const microBase = recettes <= B.microBIC.seuil ? recettes * (1 - B.microBIC.abatt) : recettes;
    const taxeMicro = irNet(profil.revenu + microBase, profil) - irBase + microBase * B.ps.bic;
    const credit = y <= v.duree ? ech.mensualite * 12 : 0;
    const cash = recettes - charges - credit - taxeReel;
    rows.push({ y, recettes, interets, charges, amortAn, used, taxable, taxeReel, taxeMicro, credit, cash, ard: ardStock });
  }
  const sum = k => rows.reduce((s, r) => s + r[k], 0);
  const anneesSansImpot = rows.filter(r => r.taxeReel <= 0.5).length;
  return {
    fn, emprunt, mensualite: ech.mensualite, amBati, amMob, baseBati, rows,
    taxeReel: sum('taxeReel'), taxeMicro: sum('taxeMicro'), anneesSansImpot,
    cashMoy: sum('cash') / (12 * H), amortDeduits, ardFin: ardStock,
    rendementBrut: v.loyer * 12 / (v.prix + v.mobilier), H
  };
}

/* ---------- LLI : vente en bloc à un investisseur institutionnel ---------- */
function calcLLI(v) {
  const su = v.su;
  const lp = loyerPlafond(v.zone, 'inter', su);
  const loyer = v.loyer > 0 ? v.loyer : Math.floor(lp.mensuel);
  const ttc10 = v.prixHT * 1.10, ttc20 = v.prixHT * 1.20;
  const nb = Math.max(1, Math.round(v.nb));
  const loyerAn = loyer * 12 * nb;
  const invest = ttc10 * nb;
  const brut = loyerAn / invest;
  const net = loyerAn * (1 - v.chargesPct / 100) / invest;
  return {
    su, lp, loyer, loyerAuto: !(v.loyer > 0), depasse: loyer > lp.mensuel + 0.5, nb,
    ttc10, ttc20, ecoUnit: ttc20 - ttc10, ecoTotal: (ttc20 - ttc10) * nb, invest, loyerAn, brut, net,
    prixM2TTC: su > 0 ? ttc10 / su : 0
  };
}

/* ---------- Prêts complémentaires et lissage multi-prêts ---------- */
const PRET_NATURES = [['al', 'Prêt Action Logement', 'Action Logement'], ['employeur', 'Prêt employeur', 'Prêt employeur'], ['pel', 'Prêt épargne logement', 'Épargne logement'], ['pas', "Prêt d'accession sociale", 'PAS'], ['collectivite', "Prêt d'une collectivité", 'Collectivité'], ['familial', 'Prêt familial', 'Prêt familial'], ['autre', 'Autre prêt', 'Autre prêt']];
const GARANTIES = [['caution', 'Caution Crédit Logement'], ['hypotheque', 'Hypothèque'], ['ppd', 'Privilège de prêteur de deniers (PPD)'], ['aucune', 'Sans garantie']];
const GAR_COURT = { caution: 'Caution Crédit Logement', hypotheque: 'Hypothèque', ppd: 'PPD', aucune: 'Sans garantie' };
/* Caution Crédit Logement (estimation, barème Classic) : commission non restituée
   + participation au fonds mutuel de garantie (FMG), restituée en grande partie en fin de prêt sans incident. */
const CAUTION_CL = { fixe: 350, commission: 0.0012, fmg: 0.0098, restitution: 0.725 };
const tauxGarantie = pct => Math.min(0.2, Math.max(0, pct || 0) / 100);
function coutGarantie(type, montant, pct) {
  const z = { initial: 0, commission: 0, fmg: 0, restit: 0, net: 0 };
  if (!(montant > 0) || type === 'aucune') return z;
  if (type === 'caution') {
    const commission = CAUTION_CL.fixe + CAUTION_CL.commission * montant, fmg = CAUTION_CL.fmg * montant, restit = fmg * CAUTION_CL.restitution;
    return { initial: commission + fmg, commission, fmg, restit, net: commission + fmg - restit };
  }
  const c = montant * tauxGarantie(pct);
  return { ...z, initial: c, net: c };
}
const paramsGarantie = (type, pct) => type === 'aucune' ? { fixe: 0, taux: 0 }
  : type === 'caution' ? { fixe: CAUTION_CL.fixe, taux: CAUTION_CL.commission + CAUTION_CL.fmg } : { fixe: 0, taux: tauxGarantie(pct) };
const optRow = (opts, k) => opts.find(o => o[0] === k) || opts[opts.length - 1];

/* Lissage : mensualité totale, assurances comprises, constante sur la durée du prêt bancaire.
   PTZ et prêts complémentaires gardent leurs échéances ; le prêt bancaire absorbe les variations. */
function planMulti(P, taux, ans, aMain, sec) {
  const N = P > 0 ? Math.round(ans * 12) : 0, i = taux / 12;
  const end = Math.max(N, ...sec.map(s => s.end), 1);
  const S = t => sec.reduce((x, s) => x + s.pay(t) + s.assu(t), 0);
  const base = pmt(P, taux, ans);
  let lisse = false, partiel = false, reason = '', longer = [], T = 0;
  let main = t => (t <= N ? base : 0);
  if (P > 0 && sec.length) {
    longer = sec.filter(s => s.end > N).map(s => s.label);
    if (longer.length) reason = 'duree';
    else {
      let pv = 0;
      for (let t = 1; t <= N; t++) pv += S(t) / Math.pow(1 + i, t);
      const af = i === 0 ? N : (1 - Math.pow(1 + i, -N)) / i;
      T = aMain + (P + pv) / af;
      let ok = true;
      for (let t = 1; t <= N; t++) if (T - aMain - S(t) < -0.005) { ok = false; break; }
      if (ok) { lisse = true; main = t => (t <= N ? Math.max(0, T - aMain - S(t)) : 0); }
      else reason = 'echeances';
    }
    if (!lisse) {
      /* Lissage partiel : le prêt bancaire paie T − assurance − S(t), avec une échéance plancher à 0 €.
         T est fixé pour que la valeur actuelle des échéances bancaires rembourse exactement P :
         le prêt bancaire est amorti pendant le différé du PTZ, puis son échéance descend jusqu'à 0 €
         quand les autres prêts dépassent seuls la mensualité cible. */
      const Ss = Array.from({ length: N }, (_, k) => S(k + 1)), df = Array.from({ length: N }, (_, k) => Math.pow(1 + i, -(k + 1)));
      const pvMain = x => Ss.reduce((acc, sv, k) => acc + Math.max(0, x - aMain - sv) * df[k], 0);
      const af = i === 0 ? N : (1 - Math.pow(1 + i, -N)) / i;
      let lo = aMain, hi = aMain + Math.max(0, ...Ss) + P / af + 1;
      for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (pvMain(m) < P) lo = m; else hi = m; }
      T = (lo + hi) / 2; partiel = true;
      main = t => (t <= N ? Math.max(0, T - aMain - Ss[t - 1]) : 0);
    }
  }
  const months = [];
  for (let t = 1; t <= end; t++) {
    const m = { t, main: main(t), sec: sec.map(s => s.pay(t)) };
    m.assu = (t <= N ? aMain : 0) + sec.reduce((x, s) => x + s.assu(t), 0);
    m.total = m.main + m.sec.reduce((a, b) => a + b, 0) + m.assu;
    months.push(m);
  }
  const key = m => [m.main, ...m.sec, m.assu].map(x => Math.round(x * 100)).join('|');
  const phases = [];
  months.forEach(m => {
    const last = phases[phases.length - 1], k = key(m);
    if (last && last.key === k) last.a = m.t;
    else phases.push({ key: k, de: m.t, a: m.t, main: m.main, sec: m.sec, assu: m.assu, total: m.total });
  });
  const years = [];
  for (let y = 0; y * 12 < end; y++) {
    const sl = months.slice(y * 12, y * 12 + 12), avg = f => sl.reduce((s, m) => s + f(m), 0) / 12;
    years.push({ y: y + 1, main: avg(m => m.main), sec: sec.map((_, k) => avg(m => m.sec[k])), assu: avg(m => m.assu) });
  }
  return {
    lisse, partiel, reason, longer, T, N, end, years, months,
    phases: phases.filter(p => p.total > 0.005),
    interetsMain: Math.max(0, months.reduce((s, m) => s + m.main, 0) - P),
    assuTotal: months.reduce((s, m) => s + m.assu, 0),
    mensualite: months[0].total, mensualiteMax: Math.max(...months.map(m => m.total))
  };
}

/* ---------- Achat résidence principale + PTZ ---------- */
function calcRP(v) {
  const fn = v.fraisOfferts ? 0 : fraisNotaire(v.prix, 'neuf', { tva: 0.2 }).total;
  const ptz = calcPTZ({ zone: v.zone, n: v.n, rfr: v.rfr, cout: v.prix, type: v.type, primo: v.primo });
  const compl = [1, 2].filter(k => v['pc' + k] && v[`pc${k}Montant`] > 0 && v[`pc${k}Duree`] > 0).map(k => {
    const montant = v[`pc${k}Montant`], taux = Math.max(0, v[`pc${k}Taux`]) / 100, duree = v[`pc${k}Duree`], n = Math.round(duree * 12);
    const nat = optRow(PRET_NATURES, v[`pc${k}Nature`]), gar = optRow(GARANTIES, v[`pc${k}Gar`]);
    const assuTaux = Math.max(0, v[`pc${k}Assu`]) / 100;
    const mensualite = pmt(montant, taux, duree), assuM = montant * assuTaux / 12;
    const g = coutGarantie(gar[0], montant, v[`pc${k}GarCout`]);
    return {
      k, nature: nat[1], label: nat[1], short: nat[2], montant, taux, duree, n, mensualite, assuTaux, assuM,
      garType: gar[0], garLabel: GAR_COURT[gar[0]], g, garantie: g.initial, interets: Math.max(0, mensualite * n - montant), cls: k === 1 ? 's4' : 's5'
    };
  });
  if (compl.length === 2 && compl[0].nature === compl[1].nature) compl.forEach(c => { c.label += ` ${c.k}`; c.short += ` ${c.k}`; });
  compl.forEach(c => { c.coutTotal = c.interets + c.assuM * c.n + c.g.net; });
  const garType = v.gar || 'caution', ptzGarType = v.ptzGar || 'caution';
  const gPtz = coutGarantie(ptzGarType, ptz.montant, v.ptzGarCout);
  const totalCompl = compl.reduce((s, c) => s + c.montant, 0);
  const base = v.prix + fn + gPtz.initial + compl.reduce((s, c) => s + c.g.initial, 0);
  const reste = base - v.apport - ptz.montant - totalCompl;
  /* le prêt bancaire finance aussi sa propre garantie : P = reste + garantie(P) */
  const pg = paramsGarantie(garType, v.garCout);
  const pret = reste > 0 ? (reste + pg.fixe) / (1 - pg.taux) : 0;
  const gMain = coutGarantie(garType, pret, v.garCout);
  const garanties = gMain.initial + gPtz.initial + compl.reduce((s, c) => s + c.g.initial, 0);
  const restitutions = gMain.restit + gPtz.restit + compl.reduce((s, c) => s + c.g.restit, 0);
  const besoin = base + gMain.initial;
  const excedent = Math.max(0, -reste);
  const assuRate = Math.max(0, v.assu) / 100;
  const sec = [];
  if (ptz.montant) {
    const rembM = (ptz.duree - ptz.differe) * 12, ptzM = ptz.montant / rembM, aP = ptz.montant * assuRate / 12;
    sec.push({ key: 'ptz', label: 'PTZ', short: 'PTZ', cls: 's1', pay: t => (t > ptz.differe * 12 && t <= ptz.duree * 12 ? ptzM : 0), assu: t => (t <= ptz.duree * 12 ? aP : 0), end: ptz.duree * 12 });
  }
  compl.forEach(c => sec.push({ key: 'pc' + c.k, label: c.label, short: c.short, cls: c.cls, pay: t => (t <= c.n ? c.mensualite : 0), assu: t => (t <= c.n ? c.assuM : 0), end: c.n }));
  const plan = planMulti(pret, v.taux / 100, v.duree, pret * assuRate / 12, sec);
  const interets = plan.interetsMain + compl.reduce((s, c) => s + c.interets, 0);
  const coutCredit = interets + plan.assuTotal + garanties - restitutions;
  const totalMax = plan.mensualiteMax;
  const endettement = v.revenus > 0 ? (totalMax + (v.credits || 0)) / v.revenus : 0;
  return {
    fn, ptz, compl, sec, garanties, restitutions, garType, ptzGarType, gMain, gPtz, totalCompl, besoin, pret, excedent, plan, interets, coutCredit,
    totalMois: plan.mensualite, totalMax, endettement, apport: Math.max(0, Math.min(v.apport, besoin - ptz.montant - totalCompl))
  };
}

/* Optimisation proposée sous la mensualité (Achat RP + PTZ) */
function optimRP(v, r) {
  const pl = r.plan, cur = r.totalMax, dMax = 27, d0 = Math.floor(v.duree);
  const run = o => calcRP({ ...v, ...o });
  const banque = d => d > 25 ? " ; au-delà de 25 ans, possible jusqu'à 27 ans dans le neuf avec différé, selon la banque" : '';
  if (r.pret > 0 && r.sec.length && !pl.lisse) {
    for (let d = d0 + 1; d <= dMax; d++) {
      const x = run({ duree: d });
      if (x.plan.lisse && x.totalMax < cur - 1) return `Optimisation : un prêt bancaire sur ${d} ans permettrait un lissage parfait à ${eurM(x.totalMax)} constants, contre ${eurM(cur)} au palier le plus haut aujourd'hui, et un endettement de ${pct(x.endettement)}${banque(d)}.`;
    }
    for (const c of r.compl) {
      if (c.duree <= v.duree) continue;
      const x = run({ [`pc${c.k}Duree`]: v.duree });
      if (x.plan.lisse && x.totalMax < cur - 1) return `Optimisation : ramener ${c.label} à ${num(v.duree, 1)} ans permettrait un lissage parfait à ${eurM(x.totalMax)} constants, contre ${eurM(cur)} au palier le plus haut aujourd'hui.`;
    }
    if (!pl.partiel) return `Optimisation : pas de lissage parfait possible jusqu'à 27 ans. Réduire un prêt complémentaire ou augmenter l'apport abaisserait le palier le plus haut (${eurM(cur)}).`;
  }
  if (v.revenus > 0 && r.endettement > 0.35) {
    for (let d = d0 + 1; d <= dMax; d++) {
      const x = run({ duree: d });
      if (x.endettement <= 0.35) return `Optimisation : sur ${d} ans, la mensualité descendrait à ${eurM(x.totalMax)} et l'endettement à ${pct(x.endettement)}, sous la norme de 35 %${banque(d)}.`;
    }
    return `Optimisation : même sur 27 ans, l'endettement dépasse 35 %. Il faudrait ramener la mensualité à ${eurM(Math.max(0, 0.35 * v.revenus - (v.credits || 0)))} : apport plus élevé, prix plus bas ou prêt complémentaire plus long.`;
  }
  if (r.pret > 0 && v.duree < 25) {
    const x = run({ duree: 25 });
    if (x.totalMax < cur - 1) return `Optimisation : sur 25 ans, la mensualité descendrait à ${eurM(x.totalMax)} (${eurM(cur - x.totalMax)} de moins), pour un coût du crédit de ${eur(x.coutCredit)} au lieu de ${eur(r.coutCredit)}.`;
  }
  if (v.revenus > 0) {
    const marge = 0.35 * v.revenus - (v.credits || 0) - cur;
    if (marge > 1) return `Plan optimisé${pl.lisse ? ' : mensualité constante' : ''}. Marge de ${eurM(marge)} avant 35 % d'endettement, pour un logement plus cher ou un prêt plus court.`;
  }
  return '';
}

/* ---------- BRS ---------- */
function calcBRS(v) {
  const prixBRS = v.prixBRSm2 * v.su, prixLibre = v.prixLibreM2 * v.su;
  const plafRess = plafondPSLA(v.zone, v.n);
  const ressOk = v.rfr <= plafRess;
  const prixHTm2 = v.prixBRSm2 / 1.055;
  const plafPrix = B.psla.prixM2HT[v.zone];
  const prixOk = prixHTm2 <= plafPrix + 0.5;
  const redevance = v.redevance * v.su;
  function fin(prix, tva) {
    const fn = fraisNotaire(prix, 'neuf', { tva }).total;
    const ptz = v.avecPTZ ? calcPTZ({ zone: v.zone, n: v.n, rfr: v.rfr, cout: prix, type: 'collectif', primo: true }) : { montant: 0 };
    const pret = Math.max(0, prix + fn - v.apport - ptz.montant);
    const plan = planFinancement(pret, v.taux / 100, v.duree, ptz.montant ? ptz : null);
    const assu = (pret + ptz.montant) * (v.assu / 100) / 12;
    return { prix, fn, ptz, pret, plan, assu, mensuel: plan.mensualiteMax + assu };
  }
  const brs = fin(prixBRS, 0.055), libre = fin(prixLibre, 0.2);
  const totalBRS = brs.mensuel + redevance;
  return {
    prixBRS, prixLibre, eco: prixLibre - prixBRS, decote: prixLibre > 0 ? 1 - prixBRS / prixLibre : 0,
    plafRess, ressOk, prixHTm2, plafPrix, prixOk, redevance, brs, libre, totalBRS,
    ecoMensuelle: libre.mensuel - totalBRS,
    endettement: v.revenus > 0 ? totalBRS / v.revenus : 0
  };
}

/* ---------- TVA 5,5 % en QPV / ANRU ---------- */
function calcTVA55(v) {
  const ttc20 = v.prixHT * 1.2, ttc55 = v.prixHT * 1.055;
  const plafRess = plafondPSLA(v.zone, v.n);
  const plafPrix = B.psla.prixM2HT[v.zone] * v.su;
  return {
    ttc20, ttc55, eco: ttc20 - ttc55, plafRess, ressOk: v.rfr <= plafRess,
    plafPrix, prixOk: v.prixHT <= plafPrix + 0.5, prixM2HT: v.su > 0 ? v.prixHT / v.su : 0,
    fn20: fraisNotaire(ttc20, 'neuf', { tva: 0.2 }).total, fn55: fraisNotaire(ttc55, 'neuf', { tva: 0.055 }).total
  };
}

/* ---------- Capacité d'emprunt ---------- */
function calcCapacite(v) {
  const revenus = v.revenus + 0.7 * (v.locatifs || 0);
  const mMax = Math.max(0, v.endettement / 100 * revenus - (v.credits || 0));
  const i = v.taux / 100 / 12, n = v.duree * 12;
  const f = i === 0 ? 1 / n : i / (1 - Math.pow(1 + i, -n));
  const fa = v.assu / 100 / 12;
  const capital = mMax / (f + fa);
  const budget = capital + v.apport;
  let prix = budget / 1.05;
  for (let k = 0; k < 40; k++) prix = budget - fraisNotaire(prix, v.type, { dmto: 'majore' }).total;
  prix = Math.max(0, prix);
  const fn = fraisNotaire(prix, v.type).total;
  const mensualite = capital * f, assurance = capital * fa;
  const resteVivre = revenus - mMax - (v.credits || 0);
  const dureeMax = v.type === 'neuf' ? 27 : 25;
  return { revenus, mMax, capital, budget, prix, fn, mensualite, assurance, resteVivre, dureeMax, depasseDuree: v.duree > dureeMax, coutInterets: mensualite * n - capital };
}

/* ---------- Mensualités ---------- */
function calcMensualites(v) {
  const ech = echeancier(v.montant, v.taux / 100, v.duree);
  const assu = v.montant * v.assu / 100 / 12;
  return { ...ech, assu, total: ech.mensualite + assu, coutAssu: assu * v.duree * 12, coutTotal: ech.coutInterets + assu * v.duree * 12 };
}

/* ---------- Déficit foncier ---------- */
function calcDeficit(v, profil) {
  const plafond = v.energie ? B.deficit.plafondEnergie : B.deficit.plafond;
  const base = irNet(profil.revenu, profil);
  const rows = [];
  let report = 0, reportSans = 0, ecoTotal = 0;
  for (let y = 1; y <= 5; y++) {
    const travaux = y === 1 ? v.travaux : 0;
    const recettes = v.loyers + (v.autresRF || 0);
    const r = resultatFoncier({ recettes, interets: v.interets, autresCharges: v.charges + travaux, plafond });
    let taxable = r.taxable; const use = Math.min(report, taxable); taxable -= use; report = report - use + r.report;
    const taxe = irNet(profil.revenu + taxable - r.imputable, profil) - base + taxable * B.ps.foncier;
    const s = resultatFoncier({ recettes, interets: v.interets, autresCharges: v.charges, plafond });
    let taxableS = s.taxable; const useS = Math.min(reportSans, taxableS); taxableS -= useS; reportSans = reportSans - useS + s.report;
    const taxeSans = irNet(profil.revenu + taxableS - s.imputable, profil) - base + taxableS * B.ps.foncier;
    const eco = taxeSans - taxe; ecoTotal += eco;
    rows.push({ y, travaux, resultat: r.resultat, imputable: r.imputable, report, taxe, taxeSans, eco });
  }
  return { plafond, rows, ecoTotal, deficit1: Math.max(0, -rows[0].resultat), imputable1: rows[0].imputable, report1: rows[0].report, coutNet: v.travaux - ecoTotal };
}

/* ---------- Malraux ---------- */
function calcMalraux(v, profil) {
  const n = Math.min(4, Math.max(1, Math.round(v.annees)));
  const T = irNet(profil.revenu, profil);
  let cap = B.malraux.plafond;
  const pool = []; const rows = [];
  let total = 0, impute = 0;
  for (let y = 1; y <= n + B.malraux.report; y++) {
    const trav = y <= n ? v.travaux / n : 0;
    const elig = Math.min(trav, cap); cap -= elig;
    const red = elig * v.taux / 100; total += red;
    if (red > 0) pool.push({ y, amt: red });
    for (let k = pool.length - 1; k >= 0; k--) if (pool[k].y < y - B.malraux.report) pool.splice(k, 1);
    let dispo = T, used = 0;
    for (const p of pool) { const u = Math.min(dispo, p.amt); p.amt -= u; dispo -= u; used += u; }
    impute += used;
    const reste = pool.reduce((s, p) => s + p.amt, 0);
    rows.push({ y, trav, elig, red, used, reste, impot: T - used });
    if (y > n && reste <= 0.5) break;
  }
  const perdu = total - impute;
  const coutNet = v.prixTotal - impute;
  return { T, rows, total, impute, perdu, coutNet, horsPlafond: v.travaux > B.malraux.plafond, prixNetM2: v.surface > 0 ? coutNet / v.surface : 0 };
}

/* ---------- Monuments historiques ---------- */
function calcMH(v, profil) {
  const n = Math.min(4, Math.max(1, Math.round(v.annees)));
  const T = irNet(profil.revenu, profil);
  const rows = [];
  let stock = [], eco = 0;
  for (let y = 1; y <= n + B.mh.report; y++) {
    const ded = y <= n ? v.travaux / n * v.tauxDed / 100 : 0;
    stock = stock.filter(s => s.y >= y - B.mh.report);
    let revenu = profil.revenu, used = 0;
    const d0 = Math.min(revenu, ded); revenu -= d0; used += d0;
    if (ded > d0) stock.push({ y, amt: ded - d0 });
    for (const s of stock) { if (s.y === y) continue; const u = Math.min(revenu, s.amt); s.amt -= u; revenu -= u; used += u; }
    stock = stock.filter(s => s.amt > 0.5);
    const impot = irNet(revenu, profil);
    rows.push({ y, ded, used, impot, eco: T - impot, report: stock.reduce((a, s) => a + s.amt, 0) });
    eco += T - impot;
    if (y > n && !stock.length) break;
  }
  return { T, rows, eco, coutNet: v.travaux - eco, taux: v.travaux > 0 ? eco / v.travaux : 0 };
}

if (typeof module !== 'undefined') module.exports = { B, partsIR, impotRevenu, irNet, pmt, echeancier, planFinancement, fraisNotaire, calcPTZ, plafondPSLA, loyerPlafond, surfaceUtile, calcJeanbrun, calcLMNP, calcLLI, calcRP, calcBRS, calcTVA55, calcCapacite, calcMensualites, calcDeficit, calcMalraux, calcMH };
/* ---- FIN DU BLOC COPIÉ ---- */
