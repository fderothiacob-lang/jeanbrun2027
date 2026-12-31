/* Tout le neuf : onglet Financer. Plan de financement complet d'un logement neuf (PTZ, prêt Action Logement, prêt
   principal lissé), mensualités, coût du crédit, capacité d'achat, frais d'achat neuf et ancien, échéancier annuel.
   Moteur : src/engine/primo-accession.js (le même que le site Mon premier appartement neuf). */
(function () {
  'use strict';
  const TN = window.TN, F = TN.F, U = TN.u, { $, $$, esc, eur, nb, pct, nombre } = U;
  const ZONES = { Abis: 'A bis', A: 'A', B1: 'B1', B2: 'B2', C: 'C' };
  let params = F.normaliserParametres({}), lieux = new Map(), rfrManuel = false, calculEnCours = 0;

  const champEuros = id => nombre($(id).value);
  const formaterEuros = el => { const v = nombre(el.value); el.value = v ? nb(v) : ''; };

  function saisie() {
    const primo = $('#primo').checked;
    return {
      netMensuel: champEuros('#net'), apport: champEuros('#apport'), autresCredits: champEuros('#credits'),
      personnes: +$('#personnes').value, rfr: rfrManuel ? champEuros('#rfr') : null,
      primo, parentalite: !primo && $('#parent').checked, salariePrive: $('#al').checked
    };
  }
  function logement() {
    const maison = $('input[name="nature"]:checked').value === 'maison';
    const prixSaisi = champEuros('#prix'), tva55 = $('#tva55').checked;
    const prix = tva55 ? Math.round(prixSaisi / 1.2 * 1.055) : prixSaisi;
    return { prix, prixSaisi, tva55, zone: $('#zone').value, maison, typologie: maison ? 'maison' : 'T3', aide: tva55 };
  }
  function parametresVisiteur() {
    return F.normaliserParametres({ ...params, taux: nombre($('#taux').value) || params.taux, duree: +$('#duree').value || params.duree, assurance: nombre($('#assurance').value) });
  }

  /* ---------- résultats ---------- */
  function ligne(libelle, montant, classe = '') { return `<tr class="${classe}"><td>${libelle}</td><td class="n">${eur(montant)}</td></tr>`; }

  function calculer() {
    const s = saisie(), lot = logement(), P = parametresVisiteur();
    $('#case-parent').classList.toggle('cache', s.primo);
    if (!rfrManuel) $('#rfr').value = s.netMensuel ? nb(F.rfrParDefaut(s.netMensuel)) : '';
    $('#prix-converti').textContent = lot.tva55 && lot.prixSaisi ? `Prix en TVA 5,5 % : ${eur(lot.prix)}` : '';
    if (!lot.prix || !s.netMensuel) { $('#resultat').innerHTML = '<div class="verdict non"><p class="grand">Votre plan de financement</p><p>Indiquez le prix du logement et les revenus nets du foyer : le calcul se fait à chaque saisie.</p></div>'; return; }

    const p = F.planFinancement(lot, s, P, { echeancier: true });
    const maxi = P.endettementMax, effort = p.tauxEffort ?? 0;
    const n = ++calculEnCours;
    const zoneTxt = ZONES[lot.zone] || lot.zone;

    const verdict = p.sansPret
      ? `<div class="verdict"><p class="grand">Aucun prêt nécessaire</p><p>Votre apport couvre le prix, les frais de notaire et les frais de dossier.</p></div>`
      : `<div class="verdict${p.finançable ? '' : ' non'}">
  <p class="grand">${eur(p.mensualite)} <small>par mois, assurance comprise</small></p>
  <p>${p.finançable ? `Taux d'endettement de ${pct(effort)}, sous le plafond de ${pct(maxi)} appliqué par les banques.` : `Taux d'endettement de ${pct(effort)} : au-dessus du plafond de ${pct(maxi)} appliqué par les banques. Augmentez l'apport, allongez la durée ou visez un prix plus bas.`}</p>
  <div class="jauge${p.finançable ? '' : ' trop'}" role="img" aria-label="Taux d'endettement ${pct(effort)} sur ${pct(maxi)} maximum"><i style="width:${Math.min(100, effort / 50 * 100)}%"></i><b style="left:${maxi / 50 * 100}%"></b></div>
</div>`;

    const ptzTxt = p.ptz ? `${eur(p.ptz)}, tranche ${p.ptzInfo.tranche}${p.ptzInfo.parentalite ? ' (PTZ parentalité)' : ''} : ${p.ptzDiffere ? `${nb(p.ptzDiffere)} ans de différé puis ` : ''}${nb(p.ptzRemboursement)} ans de remboursement`
      : `Pas de PTZ : ${esc((m => m.charAt(0).toLowerCase() + m.slice(1))(p.ptzInfo.motif || 'Non éligible'))}`;
    const plan = `<section class="bloc-res"><h2>Plan de financement</h2>
<div class="deux-col">
  <table><thead><tr><th>Ce que coûte l'achat</th><th class="n">Montant</th></tr></thead><tbody>
    ${ligne(lot.tva55 ? 'Prix du logement (TVA 5,5 %)' : 'Prix du logement', p.prix)}
    ${ligne(`Frais de notaire (${pct(P.fraisNotaire)} dans le neuf)`, p.fraisNotaire)}
    ${p.fraisDossier ? ligne('Frais de dossier bancaire', p.fraisDossier) : ''}
    ${p.caution ? ligne(`Caution du prêt (${pct(P.caution)})`, p.caution) : ''}
    ${ligne('Total', p.prix + p.fraisNotaire + p.fraisDossier + p.caution, 'total')}
  </tbody></table>
  <table><thead><tr><th>Comment le financer</th><th class="n">Montant</th></tr></thead><tbody>
    ${ligne('Apport personnel', p.apport)}
    ${p.ptz ? ligne('Prêt à taux zéro (PTZ)', p.ptz) : ''}
    ${p.actionLogement ? ligne(`Prêt Action Logement à ${pct(P.actionLogement.taux)}`, p.actionLogement) : ''}
    ${p.principal ? ligne(`Prêt principal à ${pct(P.taux)} sur ${P.duree} ans`, p.principal) : ''}
    ${ligne('Total', p.apport + p.ptz + p.actionLogement + p.principal, 'total')}
  </tbody></table>
</div>
<p class="note">${ptzTxt}.${s.salariePrive && !p.actionLogement && P.actionLogement.actif ? ' Prêt Action Logement non utilisé : votre apport suffit.' : ''}${!s.salariePrive && P.actionLogement.actif ? ' Salarié d\'une entreprise privée de 10 salariés et plus ? Cochez la case : le prêt Action Logement peut s\'ajouter.' : ''}</p>
</section>`;

    const credit = p.sansPret ? '' : `<section class="bloc-res"><h2>Mensualités et coût du crédit</h2>
<table><tbody>
  ${p.mensualiteDebut !== p.mensualite ? ligne('Mensualité la première année', p.mensualiteDebut) + ligne('Mensualité la plus élevée', p.mensualite) : ligne('Mensualité', p.mensualite)}
  ${ligne('Dont assurance emprunteur', p.assuranceMois)}
  ${ligne('Intérêts', p.interets)}
  ${ligne('Assurance sur toute la durée', p.assuranceTotale)}
  ${p.caution ? ligne('Caution', p.caution) : ''}
  ${p.fraisDossier ? ligne('Frais de dossier', p.fraisDossier) : ''}
  ${ligne('Coût total du crédit', p.coutCredit, 'total')}
</tbody></table>
<p class="note">${p.lisse ? 'Le prêt principal est lissé avec le PTZ : la mensualité reste stable même quand le PTZ commence à être remboursé. ' : ''}Mensualités hors frais de garantie, assurance calculée sur le capital emprunté à ${pct(P.assurance)} par an.</p>
</section>`;

    const frais = Math.round(p.prix * 0.07), frais8 = Math.round(p.prix * 0.08);
    const neufAncien = `<section class="bloc-res"><h2>Frais d'achat : neuf ou ancien</h2>
<div class="compare"><div><span>Neuf, frais de notaire</span><strong>${eur(p.fraisNotaire)}</strong></div><div><span>Ancien au même prix, environ</span><strong>${eur(frais)} à ${eur(frais8)}</strong></div></div>
<p class="note">Dans le neuf acheté à un promoteur, la taxe de publicité foncière est de 0,715 % au lieu de plus de 5 % dans l'ancien : les frais de notaire tournent autour de 2 à 3 % du prix, contre 7 à 8 %. Le prix du neuf comprend en revanche la TVA.</p>
</section>`;

    const ech = p.echeancier ? `<section class="bloc-res"><details class="plie"><summary>Échéancier année par année</summary>
<div class="echeancier"><table><thead><tr><th>Année</th><th class="n">Remboursé</th><th class="n">Dont intérêts</th><th class="n">Assurance</th><th class="n">Reste dû</th></tr></thead><tbody>
${p.echeancier.map(a => `<tr><td>${a.annee}</td><td class="n">${eur(a.verse)}</td><td class="n">${eur(a.interets)}</td><td class="n">${eur(a.assurance)}</td><td class="n">${eur(a.crd)}</td></tr>`).join('')}
</tbody></table></div></details></section>` : '';

    $('#resultat').innerHTML = verdict + plan + credit + `<section class="bloc-res" id="capacite"><h2>Votre budget maximum en zone ${esc(zoneTxt)}</h2><p class="note">Calcul en cours…</p></section>` + neufAncien + ech + hypotheses(P);

    // capacité d'achat : recherche du prix maximal finançable (calcul plus long, fait après l'affichage)
    setTimeout(() => {
      if (n !== calculEnCours) return;
      const cap = F.capacite(s, P, lot.zone, lot.typologie);
      const commune = $('#commune').value.trim();
      const lien = `${TN.BASE}${TN.INDEX || ''}?` + new URLSearchParams({ prix: cap, ...(commune ? { lieu: commune, rayon: 15 } : {}), ...(lot.maison ? { type: 'maison' } : {}) }) + '#resultats';
      $('#capacite').innerHTML = cap
        ? `<h2>Votre budget maximum en zone ${esc(zoneTxt)}</h2><div class="compare"><div><span>Prix maximum finançable</span><strong>${eur(cap)}</strong></div><div><span>Apport pris en compte</span><strong>${eur(s.apport)}</strong></div></div>
<p class="note">Prix maximal d'un ${lot.maison ? 'maison' : 'appartement'} neuf en zone ${esc(zoneTxt)}, frais de notaire compris, pour rester sous le taux d'endettement de ${pct(P.endettementMax)}. <a href="${esc(lien)}">Voir les logements neufs jusqu'à ${eur(cap)}</a></p>`
        : `<h2>Votre budget maximum</h2><p class="note">Avec ces revenus et ces crédits en cours, aucun prêt ne respecte le taux d'endettement de ${pct(P.endettementMax)}.</p>`;
    }, 30);
  }

  function hypotheses(P) {
    const maj = P.majLe ? ` Taux et frais mis à jour le ${new Date(P.majLe).toLocaleDateString('fr-FR')}.` : '';
    return `<section class="bloc-res"><h2>Hypothèses du calcul</h2>
<p class="note">PTZ : ${esc(F.BAREME_PTZ.libelle)}, prolongé jusqu'au 31 décembre 2030 par la loi de finances pour 2027, ouvert aux primo-accédants et, depuis 2027, aux parents d'un enfant à naître ou de moins de 3 ans (PTZ parentalité). Revenu fiscal de référence N-2 estimé à 90 % du salaire net annuel si vous ne le saisissez pas. Prêt Action Logement : jusqu'à ${eur(P.actionLogement.montant)} à ${pct(P.actionLogement.taux)} sur ${P.actionLogement.duree} ans, pour les salariés des entreprises privées d'au moins 10 salariés, dans la limite de ${pct(P.actionLogement.quotite)} du coût. Taux d'endettement maximal de ${pct(P.endettementMax)}, assurance comprise (règle du Haut Conseil de stabilité financière).${maj} Simulation indicative : seule l'offre de prêt de votre banque vous engage.</p>
</section>`;
  }

  /* ---------- démarrage ---------- */
  function depuisAdresse() {
    const q = new URLSearchParams(location.search);
    if (q.get('prix')) $('#prix').value = nb(nombre(q.get('prix')));
    if (q.get('zone') && ZONES[q.get('zone')]) $('#zone').value = q.get('zone');
    if (q.get('commune')) $('#commune').value = q.get('commune');
    if (q.get('maison') === '1') $('#nature-maison').checked = true;
    // prix déjà en TVA réduite : rien à convertir, mention seulement
    if (q.get('tva')) $('#tva-note').textContent = `Prix affiché par le promoteur en TVA ${pct(+q.get('tva') * 100)} (sous conditions de ressources).`;
  }
  function majZoneDepuisCommune() {
    const l = TN.trouverLieu(lieux, $('#commune').value);
    if (l && l.type === 'commune' && l.zone && ZONES[l.zone]) { $('#zone').value = l.zone; $('#zone-note').textContent = `Zone ${ZONES[l.zone]} pour ${l.ville}.`; }
    else $('#zone-note').textContent = '';
  }

  async function demarrer() {
    depuisAdresse();
    params = await TN.parametres();
    $('#taux').value = String(params.taux).replace('.', ',');
    if (![...$('#duree').options].some(o => +o.value === params.duree)) $('#duree').insertAdjacentHTML('beforeend', `<option value="${params.duree}">${params.duree} ans</option>`);
    $('#duree').value = String(params.duree);
    $('#assurance').value = String(params.assurance).replace('.', ',');
    $('#case-al').classList.toggle('cache', !params.actionLogement.actif);
    calculer();
    try { lieux = TN.lieux(await TN.offre()); TN.datalist($('#communes'), lieux); majZoneDepuisCommune(); } catch (e) { /* communes facultatives */ }
  }

  $('#formulaire').addEventListener('input', e => { if (e.target.id === 'rfr') rfrManuel = !!e.target.value; calculer(); });
  $('#formulaire').addEventListener('change', e => { if (e.target.id === 'commune') { majZoneDepuisCommune(); calculer(); } });
  $('#formulaire').addEventListener('submit', e => e.preventDefault());
  for (const el of $$('.euros input')) el.addEventListener('blur', () => formaterEuros(el));
  demarrer();
})();
