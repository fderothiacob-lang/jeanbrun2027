/* Prêt en clair : simulateur (résidence principale ou investissement locatif). Moteur : src/engine/primo-accession.js,
   taux et frais de la console /admin/rp de Jeanbrun Relance. Le dernier calcul est gardé dans PC.simulation pour le tunnel. */
(function () {
  'use strict';
  const PC = window.PC, F = PC.F;
  const $ = s => document.querySelector(s);
  const nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
  const eur = n => nb(n) + '\u00a0€';
  const pct = n => String(Math.round(n * 10) / 10).replace('.', ',') + '\u00a0%';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nombre = v => { const n = Number(String(v ?? '').replace(/[^\d,.]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const ZONES = { Abis: 'A bis', A: 'A', B1: 'B1', B2: 'B2', C: 'C' };
  const FRAIS_ANCIEN = 7.5, PART_LOYERS = 0.7;
  PC.u = { $, nb, eur, pct, esc, nombre };
  let params = F.normaliserParametres({}), rfrManuel = false, n = 0;

  const usage = () => document.querySelector('input[name="usage"]:checked').value;
  const etat = () => document.querySelector('input[name="etat"]:checked').value;

  function lire() {
    const locatif = usage() === 'locatif', neuf = etat() === 'neuf', primo = $('#primo').checked;
    const revenus = nombre($('#revenus').value), loyer = locatif ? nombre($('#loyer').value) : 0;
    const P = F.normaliserParametres({
      ...params, taux: nombre($('#taux').value) || params.taux, duree: +$('#duree').value || params.duree, assurance: nombre($('#assurance').value),
      fraisNotaire: neuf ? params.fraisNotaire : FRAIS_ANCIEN, ptz: params.ptz && neuf && !locatif,
      actionLogement: { ...params.actionLogement, actif: params.actionLogement.actif && neuf && !locatif }
    });
    const saisie = {
      netMensuel: revenus + loyer * PART_LOYERS, apport: nombre($('#apport').value), autresCredits: nombre($('#credits').value),
      personnes: +$('#personnes').value, rfr: rfrManuel ? nombre($('#rfr').value) : null,
      primo: !locatif && primo, parentalite: !locatif && !primo && $('#parent').checked, salariePrive: !locatif && $('#al').checked
    };
    return { locatif, neuf, revenus, loyer, prix: nombre($('#prix').value), zone: $('#zone').value, P, saisie };
  }

  const ligne = (l, m, c = '') => `<tr class="${c}"><td>${l}</td><td class="m">${eur(m)}</td></tr>`;

  function calculer() {
    const x = lire(), P = x.P, s = x.saisie;
    for (const el of document.querySelectorAll('.si-rp')) el.classList.toggle('cache', x.locatif);
    for (const el of document.querySelectorAll('.si-locatif')) el.classList.toggle('cache', !x.locatif);
    $('#case-parent').classList.toggle('cache', x.locatif || $('#primo').checked);
    $('#case-al').classList.toggle('cache', x.locatif || !x.neuf || !params.actionLogement.actif);
    if (!rfrManuel) $('#rfr').value = x.revenus ? nb(F.rfrParDefaut(x.revenus)) : '';
    if (!x.revenus) { $('#resultats').innerHTML = `<div class="verdict"><p class="etiquette">Votre budget maximum</p><p class="grand" style="font-size:30px">Commencez par vos revenus</p><p>Indiquez les revenus nets du foyer : votre capacité d'emprunt s'affiche aussitôt. Ajoutez le prix d'un logement pour voir la mensualité et le plan de financement.</p></div>`; PC.simulation = null; $('#barre-mobile').classList.add('cache'); return; }

    const typologie = 'T3', capacite = F.capacite(s, P, x.zone, typologie);
    const plan = x.prix ? F.planFinancement({ prix: x.prix, zone: x.zone, typologie }, s, P, { echeancier: true }) : null;
    const maxi = P.endettementMax, effort = plan ? plan.tauxEffort ?? 0 : 0;
    const k = ++n;

    let html;
    if (!plan) {
      html = `<div class="verdict"><p class="etiquette">Votre budget maximum</p><p class="grand">${eur(capacite)}</p><p>Prix d'un logement ${x.neuf ? 'neuf' : 'ancien'} que vous pouvez financer en zone ${ZONES[x.zone]}, frais de notaire compris, avec ${eur(s.apport)} d'apport et un taux d'endettement de ${pct(maxi)}${x.locatif ? ', loyers comptés à 70 %' : ''}.</p></div>`;
    } else if (plan.sansPret) {
      html = `<div class="verdict"><p class="etiquette">Votre simulation</p><p class="grand">Aucun prêt nécessaire</p><p>Votre apport couvre le prix et les frais.</p></div>`;
    } else {
      html = `<div class="verdict${plan.finançable ? '' : ' trop'}">
  <p class="etiquette">${plan.finançable ? 'Votre mensualité' : 'Au-dessus du plafond des banques'}</p>
  <p class="grand">${eur(plan.mensualite)} <small>par mois, assurance comprise</small></p>
  <p>Taux d'endettement de ${pct(effort)}${x.locatif ? ' (70 % des loyers ajoutés à vos revenus)' : ''}, ${plan.finançable ? `sous le plafond de ${pct(maxi)} appliqué par les banques.` : `au-dessus du plafond de ${pct(maxi)} : augmentez l'apport, allongez la durée ou visez un prix plus bas.`}</p>
  <div class="jauge" role="img" aria-label="Taux d'endettement ${pct(effort)} sur ${pct(maxi)} maximum"><i style="width:${Math.min(100, effort / 50 * 100)}%"></i><b style="left:${maxi / 50 * 100}%"></b></div>
</div>
<div class="chiffres">
  <div><span>Montant emprunté</span><strong>${eur(plan.totalEmprunte)}</strong></div>
  <div><span>Coût du crédit</span><strong>${eur(plan.coutCredit)}</strong></div>
  <div><span>Budget maximum</span><strong>${eur(capacite)}</strong></div>
</div>`;
    }
    html += `<div class="appel"><div><strong>Faites étudier votre financement</strong><p>Un conseiller reprend votre simulation, vérifie votre dossier et vous rappelle au créneau de votre choix. Gratuit et sans engagement.</p></div><button class="bouton turquoise" type="button" data-tunnel>Être rappelé</button></div>`;

    if (plan && !plan.sansPret) {
      const ptzTxt = plan.ptz ? `PTZ de ${eur(plan.ptz)} (tranche ${plan.ptzInfo.tranche}${plan.ptzInfo.parentalite ? ', PTZ parentalité' : ''}) : ${plan.ptzDiffere ? `${nb(plan.ptzDiffere)} ans de différé puis ` : ''}${nb(plan.ptzRemboursement)} ans de remboursement.`
        : x.locatif ? 'Pas de PTZ pour un investissement locatif.' : !x.neuf ? 'Dans l\'ancien, le PTZ et le prêt Action Logement dépendent de conditions (travaux, zone, âge) : ils ne sont pas simulés ici.' : `Pas de PTZ : ${esc((m => m.charAt(0).toLowerCase() + m.slice(1))(plan.ptzInfo.motif || 'Non éligible'))}.`;
      html += `<section class="bloc"><h3>Plan de financement</h3><div class="deux">
  <table><thead><tr><th>Coût de l'achat</th><th class="m">Montant</th></tr></thead><tbody>
    ${ligne('Prix du logement', plan.prix)}${ligne(`Frais de notaire (${pct(P.fraisNotaire)}, ${x.neuf ? 'neuf' : 'ancien'})`, plan.fraisNotaire)}${plan.fraisDossier ? ligne('Frais de dossier', plan.fraisDossier) : ''}${plan.caution ? ligne(`Caution (${pct(P.caution)})`, plan.caution) : ''}
    ${ligne('Total', plan.prix + plan.fraisNotaire + plan.fraisDossier + plan.caution, 'total')}</tbody></table>
  <table><thead><tr><th>Financement</th><th class="m">Montant</th></tr></thead><tbody>
    ${ligne('Apport', plan.apport)}${plan.ptz ? ligne('Prêt à taux zéro', plan.ptz) : ''}${plan.actionLogement ? ligne(`Prêt Action Logement (${pct(P.actionLogement.taux)})`, plan.actionLogement) : ''}${plan.principal ? ligne(`Prêt principal, ${pct(P.taux)} sur ${P.duree} ans`, plan.principal) : ''}
    ${ligne('Total', plan.apport + plan.ptz + plan.actionLogement + plan.principal, 'total')}</tbody></table>
</div><p class="note">${ptzTxt}</p></section>`;
      if (x.locatif && x.loyer) {
        const cash = x.loyer - plan.mensualite;
        html += `<section class="bloc"><h3>Loyers et mensualité</h3><table><tbody>
  ${ligne('Loyer mensuel attendu', x.loyer)}${ligne('Mensualité du prêt, assurance comprise', plan.mensualite)}
  <tr class="total"><td>${cash >= 0 ? 'Excédent mensuel avant charges et impôts' : 'Effort mensuel avant charges et impôts'}</td><td class="m">${eur(Math.abs(cash))}</td></tr></tbody></table>
<p class="note">Rendement brut de ${pct(x.loyer * 12 / x.prix * 100)} par an. Charges de copropriété, taxe foncière, vacance et impôts sont à ajouter : <a href="https://www.jeanbrun-relance.fr/?utm_source=pret-en-clair&amp;utm_medium=satellite&amp;utm_campaign=galaxie">Jeanbrun Relance</a> calcule l'effort d'épargne réel d'un investissement neuf, fiscalité comprise.</p></section>`;
      }
      html += `<section class="bloc"><h3>Coût du crédit</h3><table><tbody>
  ${plan.mensualiteDebut !== plan.mensualite ? ligne('Mensualité la première année', plan.mensualiteDebut) : ''}${ligne('Dont assurance emprunteur, par mois', plan.assuranceMois)}${ligne('Intérêts sur toute la durée', plan.interets)}${ligne('Assurance sur toute la durée', plan.assuranceTotale)}${plan.caution ? ligne('Caution', plan.caution) : ''}${plan.fraisDossier ? ligne('Frais de dossier', plan.fraisDossier) : ''}
  ${ligne('Coût total du crédit', plan.coutCredit, 'total')}</tbody></table></section>`;
      if (plan.echeancier) html += `<section class="bloc"><details class="plie"><summary>Tableau d'amortissement, année par année</summary><div class="echeancier"><table><thead><tr><th>Année</th><th class="m">Remboursé</th><th class="m">Intérêts</th><th class="m">Assurance</th><th class="m">Reste dû</th></tr></thead><tbody>${plan.echeancier.map(a => `<tr><td>${a.annee}</td><td class="m">${eur(a.verse)}</td><td class="m">${eur(a.interets)}</td><td class="m">${eur(a.assurance)}</td><td class="m">${eur(a.crd)}</td></tr>`).join('')}</tbody></table></div></details></section>`;
    }
    html += `<p class="mention"><b>Un crédit vous engage et doit être remboursé. Vérifiez vos capacités de remboursement avant de vous engager.</b> Simulation indicative, qui ne constitue pas une offre de prêt : taux de ${pct(P.taux)} hors assurance, assurance de ${pct(P.assurance)} par an du capital, frais de notaire de ${pct(P.fraisNotaire)}, taux d'endettement maximal de ${pct(maxi)} (règle du Haut Conseil de stabilité financière).</p>`;
    $('#resultats').innerHTML = html;
    // rappel du résultat en bas d'écran sur mobile, avec le bouton de demande
    $('#bm-label').textContent = plan && !plan.sansPret ? 'Votre mensualité' : 'Votre budget maximum';
    $('#bm-valeur').textContent = plan && !plan.sansPret ? `${eur(plan.mensualite)} par mois` : eur(capacite);
    $('#barre-mobile').classList.remove('cache');

    PC.simulation = {
      usage: x.locatif ? 'Investissement locatif' : 'Résidence principale', etat: x.neuf ? 'Neuf' : 'Ancien', prix: x.prix || null, zone: ZONES[x.zone], apport: s.apport,
      revenus: x.revenus, loyer: x.locatif ? x.loyer : null, personnes: s.personnes, credits: s.autresCredits, duree: P.duree, taux: P.taux,
      mensualite: plan && !plan.sansPret ? plan.mensualite : null, endettement: plan && !plan.sansPret ? Math.round(effort * 10) / 10 : null, capacite,
      ptz: plan && plan.ptz ? plan.ptz : null, actionLogement: plan && plan.actionLogement ? plan.actionLogement : null, principal: plan && plan.principal ? plan.principal : null
    };
    if (k !== n) return;
  }

  async function demarrer() {
    try { const r = await fetch(PC.API + '/api/rp/parametres', { headers: { accept: 'application/json' } }); if (r.ok) params = F.normaliserParametres((await r.json()).parametres || {}); } catch (e) { /* taux par défaut */ }
    $('#taux').value = String(params.taux).replace('.', ',');
    if (![...$('#duree').options].some(o => +o.value === params.duree)) $('#duree').insertAdjacentHTML('beforeend', `<option value="${params.duree}">${params.duree} ans</option>`);
    $('#duree').value = String(params.duree);
    $('#assurance').value = String(params.assurance).replace('.', ',');
    calculer();
  }
  $('#formulaire').addEventListener('input', e => { if (e.target.id === 'rfr') rfrManuel = !!e.target.value; calculer(); });
  $('#formulaire').addEventListener('change', calculer);
  $('#formulaire').addEventListener('submit', e => e.preventDefault());
  for (const el of document.querySelectorAll('.euros input')) el.addEventListener('blur', () => { const v = nombre(el.value); el.value = v ? nb(v) : ''; });
  PC.calculer = calculer;
  demarrer();
})();
