'use strict';
/*
 * Couche « Jeanbrun 2027 » au-dessus du moteur v10.7.
 * Toutes les formules viennent du simulateur (calcJeanbrun, fraisNotaire, loyerPlafond…) :
 * ce fichier ne fait que préparer les entrées (prix, charges, profil) et résumer les sorties.
 */
const E = require('./simulateur-v10_7');
const H = require('../../config/hypotheses');

const arrondi = (x, d = 0) => { const k = 10 ** d; return Math.round((x || 0) * k) / k; };

/* ---------- Prix ---------- */
// Tout prix publié est ramené au HT, puis exprimé à TVA 20 % (entrée du moteur) et au taux cible.
function normaliserPrix(prixAffiche, tvaAffichee = 0.2, hyp = H) {
  // taux publiés : 20 %, 10 %, 7 %, 5,5 % ; outre-mer : 8,5 % et 2,1 %
  const tva = [0.2, 0.1, 0.085, 0.07, 0.055, 0.021].includes(+tvaAffichee) ? +tvaAffichee : 0.2;
  const ht = prixAffiche / (1 + tva);
  return { ht, ttc20: ht * 1.2, cible: ht * (1 + hyp.tva), tvaSource: tva };
}

/* ---------- Profil fiscal du prospect ---------- */
function profilFiscal(saisie, hyp = H) {
  const netAnnuel = Math.max(0, +saisie.revenusNetsAnnuels || 0);
  const revenuImposable = saisie.revenuImposable > 0 ? +saisie.revenuImposable : netAnnuel * hyp.revenus.coefNetVersImposable;
  const couple = !!saisie.couple;
  const enfants = Math.max(0, Math.min(10, Math.round(+saisie.enfants || 0)));
  const parts = E.partsIR(couple, enfants);
  const ir = E.impotRevenu(revenuImposable, couple, parts);
  return {
    revenu: revenuImposable, couple, enfants, parts,
    netAnnuel, netMensuel: netAnnuel / 12,
    impot: ir.net, tmi: ir.tmi, tauxMoyen: ir.taux
  };
}

/* ---------- Entrées du simulateur pour un lot ---------- */
function entreesSimulateur(lot, saisie, hyp = H) {
  const c = hyp.charges, f = hyp.financement;
  const surface = +lot.surface;
  const prix = normaliserPrix(lot.prixAffiche ?? lot.prix_affiche, lot.tvaAffichee ?? lot.tva_affichee, hyp);
  // l'apport ne peut pas dépasser le coût total (prix TVA cible + frais de notaire)
  const fn = c.fraisNotaireOfferts ? 0 : E.fraisNotaire(prix.cible, 'neuf', { tva: hyp.tva }).total;
  const apport = Math.max(0, Math.min(+saisie.apport || 0, prix.cible + fn));
  return {
    prix: prix.ttc20,                 // le moteur attend le prix catalogue à TVA 20 % et recalcule au taux choisi
    tva: hyp.tva, lli: false,         // Jeanbrun « classique » à TVA réduite (pas de montage LLI en SCI)
    surface, annexes: lot.annexes != null ? +lot.annexes : c.annexesParDefaut,
    zone: lot.zone, niveau: hyp.niveau,
    tauxMode: 'legal', plafondMode: hyp.plafondAmortissement > 0 ? String(hyp.plafondAmortissement) : 'legal',
    loyer: 0,                          // 0 = loyer plafond calculé par le moteur
    tf: Math.round(c.taxeFonciereParM2 * surface), charges: Math.round(c.chargesParM2 * surface),
    gestion: c.gestionPct, indexation: c.indexation,
    detention: hyp.detention, valo: c.valorisation, prixRevente: 0, forfaitTravaux: c.forfaitTravaux,
    apport, taux: f.taux, duree: f.duree, fraisOfferts: c.fraisNotaireOfferts, autresRF: 0
  };
}

/* ---------- Simulation d'un lot ---------- */
function simulerLot(lot, saisie, profil = profilFiscal(saisie), hyp = H, { detail = false } = {}) {
  const v = entreesSimulateur(lot, saisie, hyp);
  const r = E.calcJeanbrun(v, { revenu: profil.revenu, couple: profil.couple, enfants: profil.enfants });
  const f = hyp.financement;
  const assuranceMensuelle = r.emprunt * (f.assuranceHCSF / 100) / 12;
  const effort = r.effortMoy + (f.effortInclutAssurance ? assuranceMensuelle : 0);
  const revenusBanque = profil.netMensuel + f.partLoyersRetenue * r.loyer;
  const endettement = revenusBanque > 0 ? (r.mensualite + assuranceMensuelle + (+saisie.creditsEnCours || 0)) / revenusBanque : Infinity;
  // plus-value : avec ou sans réintégration des amortissements déduits, selon les hypothèses
  const reintegrer = !hyp.plusValue || hyp.plusValue.reintegrerAmortissements !== false;
  const pvRetenue = reintegrer ? r.pv.avec : r.pv.sans;
  const tresoRevente = r.cession - r.crd - pvRetenue.total - r.complTVAsortie;
  const gainNet = tresoRevente - v.apport - r.effortCumul;
  const investi = v.apport + Math.max(0, r.effortCumul);
  const out = {
    prixTTC20: arrondi(v.prix), prixCible: arrondi(r.prix), prixHT: arrondi(r.ht), economieTVA: arrondi(r.ecoTVA),
    tva: r.tva, zone: v.zone, surfaceUtile: arrondi(r.su, 1),
    loyer: arrondi(r.loyer), loyerPlafond: arrondi(r.lp.mensuel), loyerM2: arrondi(r.lp.m2, 2),
    fraisNotaire: arrondi(r.fn), apport: arrondi(v.apport), emprunt: arrondi(r.emprunt),
    mensualite: arrondi(r.mensualite), assuranceMensuelle: arrondi(assuranceMensuelle),
    amortissementAnnuel: arrondi(r.amort), amortissementPlafonne: r.plafonne, plafondAmortissement: arrondi(r.p.plafond),
    effortMensuel: arrondi(effort), effortCumul: arrondi(r.effortCumul),
    economieImpot: arrondi(r.eco), economieImpotAn: arrondi(r.eco / r.rows.length),
    tresorerieRevente: arrondi(tresoRevente), enrichissementNet: arrondi(gainNet),
    valeurRevente: arrondi(r.cession), impotPlusValue: arrondi(pvRetenue.total), capitalRestantDu: arrondi(r.crd),
    rendementBrut: r.rendementBrut, endettement, endettementOk: endettement <= f.endettementMax + 1e-9,
    rendementEffort: investi > 0 ? gainNet / investi : 0,
    tmi: r.tmi, detention: r.H
  };
  if (detail) {
    out.annees = r.rows.map(x => ({
      annee: x.y, loyers: arrondi(x.loyers), interets: arrondi(x.interets), gestion: arrondi(x.gestion),
      autresCharges: arrondi(x.charges - x.gestion), amortissement: arrondi(x.amort), resultatFoncier: arrondi(x.resultat),
      impot: arrondi(x.impact), effortMensuel: arrondi(x.effort / 12)
    }));
    out.plusValue = {
      reintegration: reintegrer,
      prixAcquisitionCorrige: arrondi(reintegrer ? r.pv.acq : r.pv.acqSans), plusValueBrute: arrondi(pvRetenue.brute),
      abattementIR: r.pv.ab.ir, abattementPS: r.pv.ab.ps, impotAvecReintegration: arrondi(r.pv.avec.total),
      impotSansReintegration: arrondi(r.pv.sans.total), amortissementsReintegres: arrondi(reintegrer ? r.amortCumul : 0),
      amortissementsDeduits: arrondi(r.amortCumul)
    };
    out.hypotheses = { taux: v.taux, duree: v.duree, taxeFonciere: v.tf, charges: v.charges, gestion: v.gestion, indexation: v.indexation, valorisation: v.valo };
  }
  return out;
}

/* Contrôle rapide (sans simulation fiscale complète) pour écarter les lots hors capacité bancaire */
function prefiltreBancaire(lot, saisie, profil, hyp = H) {
  const f = hyp.financement, c = hyp.charges;
  const prix = normaliserPrix(lot.prixAffiche ?? lot.prix_affiche, lot.tvaAffichee ?? lot.tva_affichee, hyp);
  const fn = c.fraisNotaireOfferts ? 0 : prix.cible * 0.025; // ordre de grandeur des frais dans le neuf
  const emprunt = Math.max(0, prix.cible + fn - (+saisie.apport || 0));
  const mens = E.pmt(emprunt, f.taux / 100, f.duree) + emprunt * (f.assuranceHCSF / 100) / 12;
  const su = E.surfaceUtile(+lot.surface, lot.annexes != null ? +lot.annexes : c.annexesParDefaut);
  const lp = E.loyerPlafond(lot.zone, 'inter', su).mensuel * (hyp.niveau === 'inter10' ? 1.1 : 1);
  const rev = profil.netMensuel + f.partLoyersRetenue * lp;
  const endettement = rev > 0 ? (mens + (+saisie.creditsEnCours || 0)) / rev : Infinity;
  // effort grossier avant impôt, pour ordonner les candidats quand il y en a trop
  const effortBrut = mens + (c.taxeFonciereParM2 + c.chargesParM2) * lot.surface / 12 + lp * (c.gestionPct / 100) - lp;
  return { ok: endettement <= f.endettementMax * 1.03, endettement, effortBrut, prixCible: prix.cible };
}

module.exports = { H, E, normaliserPrix, profilFiscal, entreesSimulateur, simulerLot, prefiltreBancaire, arrondi };
