'use strict';
/*
 * Sélection des appartements proposés au prospect.
 * 1. Candidats : lots actifs, zone éligible, secteur demandé.
 * 2. Pré-filtre bancaire rapide (taux d'endettement HCSF), puis simulation Jeanbrun 2027 complète (moteur v10.7).
 * 3. Retenus : endettement ≤ 35 % et effort d'épargne ≤ effort indiqué, lui-même plafonné (490 €/mois par défaut).
 *    Une simulation dont l'effort mensuel moyen ressort négatif (loyers et économie d'impôt supérieurs aux charges)
 *    n'est pas proposée : elle tient à un loyer au plafond qui peut dépasser le loyer réel du marché.
 * 4. Classement : du plus petit au plus grand effort ; à effort égal, le meilleur enrichissement net d'abord.
 * 5. Au plus 3 lots par programme, pour varier la liste.
 */
const J = require('./jeanbrun2027');

function validerSaisie(s, hyp = J.H) {
  const err = [];
  const n = (k, min, max) => { const v = +s[k]; if (!isFinite(v) || v < min || v > max) err.push(k); return v; };
  const effortDemande = n('effortMensuel', 0, 100000);
  const saisie = {
    revenusNetsAnnuels: n('revenusNetsAnnuels', 12000, 2000000),
    revenuImposable: s.revenuImposable ? n('revenuImposable', 5000, 2000000) : null,
    couple: s.couple === true || s.couple === '1' || s.couple === 'true',
    enfants: n('enfants', 0, 10),
    apport: n('apport', 0, 3000000),
    effortMensuel: Math.min(effortDemande, hyp.selection.effortMax),
    effortPlafonne: effortDemande > hyp.selection.effortMax,
    creditsEnCours: s.creditsEnCours ? n('creditsEnCours', 0, 50000) : 0,
    localisation: s.localisation && typeof s.localisation === 'object' ? {
      type: ['france', 'departement', 'commune'].includes(s.localisation.type) ? s.localisation.type : 'france',
      code: s.localisation.code ? String(s.localisation.code).slice(0, 3) : null,
      insee: s.localisation.insee ? String(s.localisation.insee).slice(0, 5) : null,
      rayonKm: +s.localisation.rayonKm || 20,
      libelle: s.localisation.libelle ? String(s.localisation.libelle).slice(0, 80) : null
    } : { type: 'france' }
  };
  return { saisie, erreurs: err };
}

function selectionner(saisie, candidats, hyp = J.H) {
  const S = hyp.selection;
  const profil = J.profilFiscal(saisie, hyp);
  const plafond = Math.min(Math.max(0, +saisie.effortMensuel || 0), S.effortMax);
  const diag = { candidats: candidats.length, horsCapacite: 0, simules: 0, horsEffort: 0, effortNegatif: 0 };

  // 1. pré-filtre bancaire ; s'il reste trop de lots, on simule d'abord les moins exigeants
  let liste = [];
  for (const lot of candidats) {
    const pf = J.prefiltreBancaire(lot, saisie, profil, hyp);
    if (!pf.ok) { diag.horsCapacite++; continue; }
    liste.push({ lot, pf });
  }
  if (liste.length > S.maxSimulations) liste = liste.sort((a, b) => a.pf.effortBrut - b.pf.effortBrut).slice(0, S.maxSimulations);

  // 2. simulation complète et filtre sur l'effort
  const retenus = [];
  for (const { lot } of liste) {
    let sim;
    try { sim = J.simulerLot(lot, saisie, profil, hyp); } catch { continue; }
    diag.simules++;
    if (!sim.endettementOk) { diag.horsCapacite++; continue; }
    if (sim.effortMensuel > plafond + 0.5) { diag.horsEffort++; continue; }
    if (sim.effortMensuel < 0) { diag.effortNegatif++; continue; }
    retenus.push({ lot, sim });
  }

  // 3. du plus petit au plus grand effort, 3 lots par programme au plus
  retenus.sort((a, b) => a.sim.effortMensuel - b.sim.effortMensuel || b.sim.enrichissementNet - a.sim.enrichissementNet);
  const parProg = new Map();
  const choix = retenus.filter(x => {
    const n = parProg.get(x.lot.programme_id) || 0;
    if (n >= S.maxParProgramme) return false;
    parProg.set(x.lot.programme_id, n + 1);
    return true;
  });

  let conseil = null;
  if (choix.length < S.nombreAffiche) {
    if (!diag.candidats) conseil = 'Aucun programme collecté dans ce secteur pour le moment : élargissez la zone de recherche.';
    else if (diag.horsCapacite >= diag.candidats * 0.8) conseil = "La plupart des appartements dépassent le taux d'endettement de 35 % : un apport plus élevé ouvrirait davantage de possibilités.";
    else if (plafond < S.effortMax) conseil = `Peu d'appartements restent sous ${Math.round(plafond)} € par mois : un effort un peu plus élevé, ou un apport plus important, élargirait la liste.`;
    else conseil = 'Peu d’appartements restent sous ce plafond d’effort : un apport plus important ou un secteur plus large élargirait la liste.';
  }

  return {
    profil: { tmi: profil.tmi, impot: profil.impot, parts: profil.parts, revenuImposable: Math.round(profil.revenu) },
    lots: choix.slice(0, S.maxResultats).map(x => ({ lot: x.lot, sim: x.sim })),
    total: choix.length, plafond, conseil, diagnostic: diag
  };
}

const imagesDe = l => {
  if (Array.isArray(l.images)) return l.images.slice(0, 6);
  try { const a = JSON.parse(l.images || '[]'); if (a.length) return a.slice(0, 6); } catch { /* colonne vide */ }
  return l.image ? [l.image] : [];
};

/* Carte publique d'un lot (ce que voit le prospect) */
function carte(x, rechercheId, nomsPromoteurs = {}) {
  const l = x.lot, s = x.sim;
  return {
    id: l.id,
    promoteur: nomsPromoteurs[l.promoteur_id] || l.promoteur_id,
    programme: l.programme, ville: l.ville, codePostal: l.code_postal, departement: l.departement, zone: l.zone,
    image: l.image, images: imagesDe(l), livraison: l.livraison, grilleDu: l.grille || null,
    typologie: l.typologie, pieces: l.pieces, surface: l.surface, annexes: l.annexes, etage: l.etage, ref: l.ref, typePrix: l.type_prix,
    prixTTC20: s.prixTTC20, prixCible: s.prixCible, economieTVA: s.economieTVA,
    effortMensuel: s.effortMensuel, economieImpot: s.economieImpot, economieImpotAn: s.economieImpotAn,
    loyer: s.loyer, amortissementAnnuel: s.amortissementAnnuel, mensualite: s.mensualite, emprunt: s.emprunt,
    fraisNotaire: s.fraisNotaire, apport: s.apport, enrichissementNet: s.enrichissementNet, valeurRevente: s.valeurRevente,
    endettement: Math.round(s.endettement * 1000) / 10, rendementBrut: Math.round(s.rendementBrut * 1000) / 10,
    lien: `/go/${rechercheId}/${l.id}`
  };
}

module.exports = { validerSaisie, selectionner, carte };
