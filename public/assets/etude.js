/* Étude détaillée : projection sur 9 ans, financement et revente pour chaque appartement retenu */
(function () {
  'use strict';
  const NF0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const NF = { format: x => NF0.format(x).replace(/\u202f/g, '\u00a0') };
  const eur = x => NF.format(Math.round(x || 0)).replace('-', '−') + '\u00a0€';
  const pct = (x, d = 0) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format((x || 0) * 100).replace(/\u202f/g, '\u00a0') + '\u00a0%';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const zone = document.getElementById('etude');
  document.getElementById('imprimer').addEventListener('click', () => window.print());

  const q = new URLSearchParams(location.search);
  const charger = window.JB_API && window.JB_API.etude ? window.JB_API.etude(q.get('d'), q.get('t'))
    : fetch(`/api/etude/${encodeURIComponent(q.get('d') || '')}?t=${encodeURIComponent(q.get('t') || '')}`).then(async r => ({ ok: r.ok, data: await r.json().catch(() => ({})) }));

  const kv = rows => `<dl>${rows.map(([k, v, tot]) => `<div${tot ? ' class="total"' : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const ligneLot = c => [c.typologie === 'T1' ? 'Studio' : c.typologie, `${String(c.surface).replace('.', ',')} m²`, c.etage != null ? (c.etage === 0 ? 'rez-de-chaussée' : `${c.etage}${c.etage === 1 ? 'er' : 'e'} étage`) : null, c.annexes ? `${String(c.annexes).replace('.', ',')} m² d'extérieur` : null].filter(Boolean).join(', ');

  function lot(x, h) {
    const c = x.carte, d = x.detail, pv = d.plusValue;
    const lignes = d.annees.map(a => `<tr><td>${a.annee}</td><td>${eur(a.loyers)}</td><td>${eur(a.interets)}</td><td>${eur(a.gestion + a.autresCharges)}</td><td>${eur(a.amortissement)}</td><td>${eur(a.resultatFoncier)}</td><td>${a.impot <= 0 ? '−' : '+'}${eur(Math.abs(a.impot))}</td><td>${eur(a.effortMensuel)}</td></tr>`).join('');
    const imgs = c.images || [];
    const visuel = imgs.length
      ? `<div class="etude-visuel"><img src="${esc(imgs[0])}" alt="${esc(`${c.illustration ? 'Illustration' : 'Perspective'} du programme ${c.programme}`)}" referrerpolicy="no-referrer" data-schema="${esc(c.programme)}"></div>`
        + (imgs.length > 1 ? `<div class="etude-miniatures no-print">${imgs.map((u, i) => `<button type="button" data-visuel="${esc(u)}" aria-pressed="${i === 0}" aria-label="Perspective ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>` : '')
        + `<p class="credit-visuel">${c.illustration ? 'Illustration de démonstration : programme fictif.' : `Visuels non contractuels, propriété de ${esc(c.promoteur)}.`}</p>`
      : (window.facadeSVG ? `<div class="etude-visuel" aria-hidden="true">${window.facadeSVG(c.programme)}</div>` : '');
    return `<section class="etude-lot">
      ${visuel}
      <h2>${esc(c.programme)}</h2>
      <p class="sous">${esc(c.promoteur)}, ${esc(c.ville)}${c.codePostal ? ` (${esc(c.codePostal)})` : ''} : ${esc(ligneLot(c))}${c.livraison ? `, livraison ${esc(c.livraison)}` : ''}</p>
      <dl class="cles">
        <div><dt>Prix à TVA ${pct(h.tva)} (au lieu de ${eur(d.prixTTC20)})</dt><dd>${eur(d.prixCible)}</dd></div>
        <div><dt>Effort d'épargne moyen</dt><dd>${eur(d.effortMensuel)} / mois</dd></div>
        <div class="positif"><dt>Économie d'impôt sur ${d.detention} ans</dt><dd>${eur(d.economieImpot)}</dd></div>
        <div class="positif"><dt>Enrichissement net à ${d.detention} ans</dt><dd>${eur(d.enrichissementNet)}</dd></div>
      </dl>
      <div class="tableau"><table>
        <caption class="visuellement-cache">Projection annuelle</caption>
        <thead><tr><th>Année</th><th>Loyers</th><th>Intérêts</th><th>Charges et gestion</th><th>Amortissement</th><th>Résultat foncier</th><th>Impôt</th><th>Effort / mois</th></tr></thead>
        <tbody>${lignes}</tbody></table></div>
      <div class="bilan">
        <div><h3>Plan de financement</h3>${kv([
          ['Prix à TVA 10 %', eur(d.prixCible)], ['Frais de notaire estimés', eur(d.fraisNotaire)], ['Apport', '−' + eur(d.apport)],
          ['Montant emprunté', eur(d.emprunt), true], [`Mensualité sur ${d.hypotheses.duree} ans à ${String(d.hypotheses.taux).replace('.', ',')} %`, eur(d.mensualite)],
          ['Loyer plafond (intermédiaire + 10 %)', `${eur(d.loyer)} / mois`], ["Taux d'endettement estimé", pct(d.endettement, 1)],
          ['Amortissement déductible', `${eur(d.amortissementAnnuel)} / an`]
        ])}</div>
        <div><h3>Revente après ${d.detention} ans</h3>${kv([
          ['Valeur de revente estimée', eur(d.valeurRevente)], ['Capital restant dû', '−' + eur(d.capitalRestantDu)],
          [pv.reintegration ? `Impôt sur la plus-value (dont ${eur(pv.impotAvecReintegration - pv.impotSansReintegration)} dus à la réintégration des amortissements)` : 'Impôt sur la plus-value (amortissements non réintégrés)', '−' + eur(d.impotPlusValue)],
          ['Trésorerie nette de revente', eur(d.tresorerieRevente), true], ['Apport et effort cumulés', '−' + eur(d.apport + Math.max(0, d.effortCumul))],
          ['Enrichissement net', eur(d.enrichissementNet), true]
        ])}</div>
      </div>
      <p class="aide" style="font-size:13.5px;color:var(--gris);margin-top:16px">Hypothèses : taxe foncière ${eur(d.hypotheses.taxeFonciere)} et charges non récupérables ${eur(d.hypotheses.charges)} par an, gestion locative ${d.hypotheses.gestion} % des loyers, revalorisation ${d.hypotheses.indexation} % par an, valeur de revente calculée sur le prix à TVA 20 % revalorisé de ${d.hypotheses.valorisation} % par an. Assurance emprunteur non comprise dans l'effort.</p>
    </section>`;
  }

  charger.then(r => {
    if (!r.ok) { zone.innerHTML = `<article><h1>Étude indisponible</h1><p>${esc(r.data.erreur || 'Ce lien ne permet pas d’afficher une étude.')} <a href="/">Relancer une simulation</a>.</p></article>`; return; }
    const e = r.data;
    document.title = `Étude de ${e.prenom} · Jeanbrun Relance`;
    zone.innerHTML = `<article style="max-width:none">
      <h1>Votre étude Jeanbrun Relance, ${esc(e.prenom)}</h1>
      <p>Un conseiller vous appellera ${esc(e.creneau || 'rapidement')} au ${esc(e.telephone)}. Pour un foyer ${e.saisie.couple ? 'marié ou pacsé' : 'd’une personne'}${e.saisie.enfants ? ` avec ${e.saisie.enfants} enfant${e.saisie.enfants > 1 ? 's' : ''}` : ''}, ${eur(e.saisie.revenusNetsAnnuels)} nets par an, ${eur(e.saisie.apport)} d'apport et ${eur(e.saisie.effortMensuel)} d'épargne mensuelle : tranche marginale ${pct(e.profil.tmi)}, impôt actuel estimé ${eur(e.profil.impot)}.</p>
      ${e.lots.map(x => lot(x, e.hypotheses)).join('')}
    </article>`;
    // miniatures : changent le visuel principal ; visuel indisponible : élévation schématique
    zone.addEventListener('click', ev => {
      const b = ev.target.closest('[data-visuel]'); if (!b) return;
      const sec = b.closest('.etude-lot');
      sec.querySelector('.etude-visuel img').src = b.dataset.visuel;
      sec.querySelectorAll('[data-visuel]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    });
    zone.querySelectorAll('.etude-visuel img').forEach(img => img.addEventListener('error', () => {
      if (window.facadeSVG) img.parentElement.innerHTML = window.facadeSVG(img.dataset.schema || '');
    }, { once: true }));
  }).catch(() => { zone.innerHTML = '<p>Chargement impossible. Réessayez dans un instant.</p>'; });
})();
