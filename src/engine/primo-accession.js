'use strict';
/*
 * Plan de financement d'une résidence principale neuve, pour un primo-accédant :
 * prêt à taux zéro (PTZ), prêt Action Logement, prêt principal, assurance emprunteur, cautionnement, frais de
 * notaire et frais de dossier ; taux d'endettement au sens du HCSF (assurance comprise, 35 % au plus).
 *
 * Règles retenues (état au 31/12/2026) :
 * - PTZ, offres émises depuis le 1er avril 2025 (ANIL, service-public.fr), barème inchangé par la loi de finances
 *   pour 2027 (loi n° 2026-1330 du 30/12/2026, JO du 31/12/2026), qui prolonge le PTZ jusqu'au 31/12/2030 et
 *   l'ouvre aux parents déjà propriétaires d'un enfant à naître ou de moins de 3 ans à la date de l'offre
 *   (PTZ parentalité, à nouveau pour chaque enfant ; justificatifs fixés par arrêté) : logement neuf sur tout le territoire ; ressources retenues
 *   = le plus élevé du revenu fiscal de référence N-2 et du coût de l'opération divisé par 9 ; tranche = ressources
 *   / coefficient familial ; quotité 50/40/40/20 % (logement collectif) ou 30/20/20/10 % (maison individuelle) du
 *   coût de l'opération plafonné ; différé 10/8/2/0 ans puis remboursement sur 15/12/13/10 ans ; le PTZ ne dépasse
 *   pas le montant des autres prêts.
 * - Prêt Action Logement (accession) : 30 000 € au plus, 40 % du coût de l'opération au plus, taux 1 % hors
 *   assurance, 25 ans au plus ; réservé aux salariés d'entreprises du secteur privé (10 salariés et plus), sous
 *   conditions de ressources et sous réserve d'accord d'Action Logement.
 * - Prêt principal lissé avec le PTZ (mensualité totale constante tant que c'est possible), comme le proposent
 *   les banques. Cautionnement en pourcentage des prêts bancaires (prêt principal et PTZ), financé dans le plan.
 * Les taux, l'assurance, le cautionnement et les frais sont réglés dans la console d'administration.
 */

const PARAMETRES_DEFAUT = {
  taux: 3.9,            // prêt principal, % par an hors assurance (moyenne du marché sur 25 ans, décembre 2026)
  duree: 25,            // ans
  assurance: 0.3,       // % par an du capital emprunté, pour le foyer (tous les prêts)
  caution: 1.3,         // % des prêts bancaires (prêt principal et PTZ)
  fraisDossier: 1000,   // €
  fraisNotaire: 2.5,    // % du prix (logement neuf)
  endettementMax: 35,   // % des revenus nets (HCSF)
  ptz: true,
  actionLogement: { actif: true, montant: 30000, taux: 1, duree: 25, quotite: 40 },
  majLe: null
};

const BAREME_PTZ = {
  libelle: 'Barème des offres émises depuis le 1er avril 2025',
  // ressources / coefficient familial : plafond de chaque tranche (zone A bis comptée en A)
  tranches: { A: [25000, 31000, 37000, 49000], B1: [21500, 26000, 30000, 34500], B2: [18000, 22500, 27000, 31500], C: [15000, 19500, 24000, 28500] },
  coefRessources: [1, 1.5, 1.8, 2.1, 2.4, 2.7, 3, 3.3], // 1 à 8 personnes et plus
  operation: { A: 150000, B1: 135000, B2: 110000, C: 100000 }, // coût de l'opération retenu pour 1 personne
  coefOperation: [1, 1.5, 1.8, 2.1, 2.4],                     // 1 à 5 personnes et plus
  quotites: { collectif: [0.5, 0.4, 0.4, 0.2], individuel: [0.3, 0.2, 0.2, 0.1] },
  differe: [10, 8, 2, 0],          // ans
  remboursement: [15, 12, 13, 10]  // ans, après le différé
};

const borne = (v, min, max, defaut) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defaut; };
const arrondi = (v, p = 2) => Math.round(v * 10 ** p) / 10 ** p;

/* Paramètres de la console d'administration, ramenés à des valeurs plausibles */
function normaliserParametres(p = {}) {
  const D = PARAMETRES_DEFAUT, al = p.actionLogement || {};
  return {
    taux: arrondi(borne(p.taux, 0, 10, D.taux), 3),
    duree: Math.round(borne(p.duree, 10, 27, D.duree)),
    assurance: arrondi(borne(p.assurance, 0, 1.5, D.assurance), 3),
    caution: arrondi(borne(p.caution, 0, 3, D.caution), 3),
    fraisDossier: Math.round(borne(p.fraisDossier, 0, 5000, D.fraisDossier)),
    fraisNotaire: arrondi(borne(p.fraisNotaire, 0, 10, D.fraisNotaire), 2),
    endettementMax: arrondi(borne(p.endettementMax, 20, 50, D.endettementMax), 1),
    ptz: p.ptz === undefined ? D.ptz : !!p.ptz,
    actionLogement: {
      actif: al.actif === undefined ? D.actionLogement.actif : !!al.actif,
      montant: Math.round(borne(al.montant, 0, 40000, D.actionLogement.montant)),
      taux: arrondi(borne(al.taux, 0, 5, D.actionLogement.taux), 3),
      duree: Math.round(borne(al.duree, 1, 25, D.actionLogement.duree)),
      quotite: arrondi(borne(al.quotite, 0, 100, D.actionLogement.quotite), 1)
    },
    majLe: typeof p.majLe === 'string' ? p.majLe.slice(0, 30) : null
  };
}

/* Saisie du visiteur. RFR N-2 par défaut : salaire net mensuel du foyer × 12 × 0,9 */
const rfrParDefaut = netMensuel => Math.round(Math.max(0, +netMensuel || 0) * 12 * 0.9);
function normaliserSaisie(s = {}) {
  const netMensuel = Math.round(borne(s.netMensuel, 0, 100000, 0));
  const rfr = s.rfr === '' || s.rfr == null ? null : borne(s.rfr, 0, 2e6, null);
  return {
    netMensuel,
    apport: Math.round(borne(s.apport, 0, 5e6, 0)),
    personnes: Math.round(borne(s.personnes, 1, 8, 1)),
    primo: s.primo === undefined ? true : !!s.primo,
    parentalite: !!s.parentalite, // enfant à naître ou de moins de 3 ans : PTZ même sans primo-accession
    rfr: rfr == null ? rfrParDefaut(netMensuel) : Math.round(rfr),
    rfrSaisi: rfr != null,
    salariePrive: !!s.salariePrive,
    autresCredits: Math.round(borne(s.autresCredits, 0, 50000, 0))
  };
}

function zonePTZ(zone) {
  const z = String(zone || '').toUpperCase().replace(/\s+/g, '');
  if (z === 'A' || z === 'ABIS') return 'A';
  if (z === 'B1' || z === 'B2' || z === 'C') return z;
  return null;
}

/* PTZ d'une opération. cout : prix + frais de notaire (coût total de l'opération) */
function calculerPTZ({ rfr, personnes, zone, cout, individuel = false, primo = true, parentalite = false }, B = BAREME_PTZ) {
  const z = zonePTZ(zone) || 'C'; // zone inconnue : barème le moins favorable
  const n = Math.min(8, Math.max(1, personnes | 0 || 1));
  const ressources = Math.max(+rfr || 0, cout / 9);
  const coef = B.coefRessources[n - 1];
  const base = { zone: z, zoneConnue: !!zonePTZ(zone), ressources: Math.round(ressources), coef, plafondRessources: Math.round(B.tranches[z][3] * coef) };
  if (!primo && !parentalite) return { ...base, eligible: false, motif: 'Réservé aux primo-accédants et aux parents d\u2019un enfant à naître ou de moins de 3 ans (PTZ parentalité)', montant: 0 };
  const tranche = B.tranches[z].findIndex(s => ressources / coef <= s);
  if (tranche < 0) return { ...base, eligible: false, motif: `Ressources au-dessus du plafond (${base.plafondRessources.toLocaleString('fr-FR')} € en zone ${z} pour ${n} personne${n > 1 ? 's' : ''})`, montant: 0 };
  const plafondOperation = B.operation[z] * B.coefOperation[Math.min(n, 5) - 1];
  const quotite = B.quotites[individuel ? 'individuel' : 'collectif'][tranche];
  return {
    ...base, eligible: true, parentalite: !primo, tranche: tranche + 1, quotite, plafondOperation,
    montant: Math.round(quotite * Math.min(cout, plafondOperation)),
    differeMois: B.differe[tranche] * 12, remboursementMois: B.remboursement[tranche] * 12
  };
}

const facteur = (r, n) => n <= 0 ? 0 : r === 0 ? n : (1 - (1 + r) ** -n) / r; // valeur actuelle de 1 € par mois
const mensualite = (capital, tauxAnnuel, mois) => capital <= 0 || mois <= 0 ? 0 : capital / facteur(tauxAnnuel / 100 / 12, mois);

/* Plan de financement d'un lot. lot : { prix, zone, typologie } */
function planFinancement(lot, saisieBrute, parametres = PARAMETRES_DEFAUT, options = {}) {
  const s = saisieBrute && saisieBrute._normalisee ? saisieBrute : normaliserSaisie(saisieBrute);
  const P = parametres._normalises ? parametres : normaliserParametres(parametres);
  const prix = Math.round(+lot.prix || 0);
  // maison individuelle neuve : quotités du PTZ réduites, sauf en accession aidée ou à TVA réduite (barème du collectif)
  const individuel = (lot.maison === true || /maison|villa|individuel/i.test(String(lot.typologie || ''))) && !lot.aide;
  const fraisNotaire = Math.round(prix * P.fraisNotaire / 100);
  const cout = prix + fraisNotaire;
  const besoin = cout + P.fraisDossier - s.apport; // à financer par les prêts (hors cautionnement)

  const ptzCalc = P.ptz ? calculerPTZ({ rfr: s.rfr, personnes: s.personnes, zone: lot.zone, cout, individuel, primo: s.primo, parentalite: s.parentalite })
    : { eligible: false, motif: 'PTZ non proposé', montant: 0, zone: zonePTZ(lot.zone) || 'C', zoneConnue: !!zonePTZ(lot.zone) };
  const AL = P.actionLogement;
  const alMax = AL.actif && s.salariePrive ? Math.min(AL.montant, Math.round(cout * AL.quotite / 100)) : 0;

  let al = 0, ptz = 0, principal = 0, caution = 0;
  if (besoin > 0) {
    al = Math.min(alMax, besoin);
    const reste = besoin - al;
    if (reste > 0) {
      const c = P.caution / 100;
      const bancaire = reste / (1 - c);                                  // prêt principal + PTZ, cautionnement compris
      ptz = Math.min(ptzCalc.montant, Math.floor((bancaire + al) / 2)); // PTZ ≤ montant des autres prêts
      principal = Math.round(bancaire - ptz);
      caution = Math.round(c * (principal + ptz));
    }
  }

  // échéancier mensuel : prêt principal lissé avec le PTZ sur la durée du prêt principal
  const n = P.duree * 12, r = P.taux / 100 / 12;
  const d = ptz ? ptzCalc.differeMois : 0, N = ptz ? ptzCalc.remboursementMois : 0;
  const q = ptz ? ptz / N : 0; // échéance du PTZ pendant son remboursement
  const dans = Math.max(0, Math.min(d + N, n) - Math.min(d, n)); // mois de remboursement du PTZ pendant le prêt principal
  let M = principal > 0 ? (principal + q * (facteur(r, Math.min(d + N, n)) - facteur(r, Math.min(d, n)))) / facteur(r, n) : 0;
  let lisse = ptz > 0 && principal > 0 && M >= q;
  let echeancePrincipal;
  if (!lisse) { echeancePrincipal = mensualite(principal, P.taux, n); M = echeancePrincipal; }
  const alMois = AL.duree * 12, alEcheance = mensualite(al, AL.taux, alMois);
  const assuranceMois = (principal + ptz + al) * P.assurance / 100 / 12;
  const assurancePar = { principal: principal * P.assurance / 1200, ptz: ptz * P.assurance / 1200, al: al * P.assurance / 1200 };
  const finPTZ = d + N;
  // mensualité totale (prêts + assurance) au mois t
  const totalMois = t => {
    let m = 0;
    if (t <= n) m += lisse ? M : echeancePrincipal + (ptz && t > d && t <= finPTZ ? q : 0) + assurancePar.principal;
    if (lisse && t <= n) m += assurancePar.principal;
    if (ptz && t > n && t > d && t <= finPTZ) m += q; // PTZ remboursé au-delà du prêt principal
    if (ptz && t <= finPTZ) m += assurancePar.ptz;
    if (al && t <= alMois) m += alEcheance + assurancePar.al;
    return m;
  };
  const fin = Math.max(n, finPTZ, al ? alMois : 0);
  const reperes = new Set([1, d + 1, finPTZ + 1, n + 1, alMois + 1].filter(t => t >= 1 && t <= fin));
  let mensualiteMax = 0; for (const t of reperes) mensualiteMax = Math.max(mensualiteMax, totalMois(t));
  if (!principal && !ptz && !al) mensualiteMax = 0;
  const mensualiteDebut = totalMois(1);

  const totalPrincipalPaye = lisse ? M * n - q * dans : echeancePrincipal * n;
  const interets = Math.max(0, totalPrincipalPaye - principal) + Math.max(0, alEcheance * alMois - al);
  const assuranceTotale = assurancePar.principal * n + assurancePar.ptz * finPTZ + assurancePar.al * (al ? alMois : 0);
  const fraisDossier = besoin > 0 ? P.fraisDossier : 0;
  const coutCredit = Math.round(interets + assuranceTotale + caution + fraisDossier);
  const tauxEffort = s.netMensuel > 0 ? (mensualiteMax + s.autresCredits) / s.netMensuel * 100 : Infinity;
  const apportUtilise = Math.min(s.apport, cout + P.fraisDossier);

  // échéancier annuel (option) : sommes versées, intérêts, assurance et capital restant dû de tous les prêts
  let echeancier;
  if (options.echeancier && (principal || ptz || al)) {
    echeancier = [];
    const rAL = AL.taux / 100 / 12;
    let crdP = principal, crdZ = ptz, crdA = al, an = null;
    for (let t = 1; t <= fin; t++) {
      if (!an || (t - 1) % 12 === 0) { an = { annee: Math.ceil(t / 12), verse: 0, interets: 0, assurance: 0, crd: 0 }; echeancier.push(an); }
      if (t <= n && crdP > 0) {
        const pTZ = ptz && t > d && t <= finPTZ ? q : 0;
        const paye = Math.min(lisse ? M - pTZ : echeancePrincipal, crdP * (1 + r));
        an.interets += crdP * r; crdP = Math.max(0, crdP * (1 + r) - paye); an.verse += paye;
      }
      if (ptz && t > d && t <= finPTZ) { const v = Math.min(q, crdZ); crdZ -= v; an.verse += v; }
      if (al && t <= alMois && crdA > 0) {
        const v = Math.min(alEcheance, crdA * (1 + rAL)); an.interets += crdA * rAL; crdA = Math.max(0, crdA * (1 + rAL) - v); an.verse += v;
      }
      an.assurance += (t <= n ? assurancePar.principal : 0) + (ptz && t <= finPTZ ? assurancePar.ptz : 0) + (al && t <= alMois ? assurancePar.al : 0);
      an.crd = crdP + crdZ + crdA;
    }
    for (const a of echeancier) for (const k of ['verse', 'interets', 'assurance', 'crd']) a[k] = Math.round(a[k]);
  }

  return {
    prix, fraisNotaire, cout, fraisDossier, caution, apport: apportUtilise, echeancier,
    ptz: Math.round(ptz), ptzInfo: ptzCalc, actionLogement: Math.round(al), principal,
    totalEmprunte: Math.round(principal + ptz + al),
    mensualite: Math.round(mensualiteMax), mensualiteDebut: Math.round(mensualiteDebut), assuranceMois: Math.round(assuranceMois),
    lisse, ptzDiffere: d / 12, ptzRemboursement: N / 12,
    coutCredit, interets: Math.round(interets), assuranceTotale: Math.round(assuranceTotale),
    tauxEffort: Number.isFinite(tauxEffort) ? arrondi(tauxEffort, 1) : null,
    finançable: Number.isFinite(tauxEffort) && tauxEffort <= P.endettementMax + 1e-9,
    sansPret: besoin <= 0
  };
}

/* Budget maximal (prix du logement) pour une zone, au taux d'endettement maximal */
function capacite(saisie, parametres = PARAMETRES_DEFAUT, zone = 'B1', typologie = 'T3') {
  const s = normaliserSaisie(saisie), P = normaliserParametres(parametres);
  s._normalisee = true; P._normalises = true;
  if (!s.netMensuel) return 0;
  let bas = 0, haut = 3e6;
  if (planFinancement({ prix: haut, zone, typologie }, s, P).finançable) return haut;
  for (let i = 0; i < 40; i++) {
    const m = (bas + haut) / 2;
    if (planFinancement({ prix: m, zone, typologie }, s, P).finançable) bas = m; else haut = m;
  }
  return Math.floor(bas / 1000) * 1000;
}

/* Plan de financement de chaque lot (une seule normalisation pour toute la liste) */
function financerLots(lots, saisie, parametres = PARAMETRES_DEFAUT) {
  const s = normaliserSaisie(saisie), P = normaliserParametres(parametres);
  s._normalisee = true; P._normalises = true;
  return lots.map(l => ({ lot: l, plan: planFinancement(l, s, P) }));
}

module.exports = { PARAMETRES_DEFAUT, BAREME_PTZ, normaliserParametres, normaliserSaisie, rfrParDefaut, zonePTZ, calculerPTZ, planFinancement, capacite, financerLots, mensualite };
