(function () {
  'use strict';
  const PN = window.PN, F = PN.F, DEP = PN.DEP, API = PN.API;
  const $ = s => document.querySelector(s);
  const nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
  const eur = n => nb(n) + '\u00a0€';
  const pct = n => String(Math.round(n * 10) / 10).replace('.', ',') + '\u00a0%';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nombre = v => { const n = Number(String(v || '').replace(/[^\d,.]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bst\b/g, 'saint').replace(/[^a-z0-9]+/g, ' ').trim();
  const ZONES = [['A', 'Zone A et A bis', 'grandes agglomérations'], ['B1', 'Zone B1', 'grandes villes'], ['B2', 'Zone B2', 'villes moyennes'], ['C', 'Zone C', 'reste du territoire']];
  const TYPOS = [['tous', 'Tous'], ['T1', 'Studio, T1'], ['T2', 'T2'], ['T3', 'T3'], ['T4', 'T4'], ['T5', 'T5 et +']];
  const PAR_PAGE = 24;

  let offre = null, params = F.normaliserParametres({}), bareme = F.BAREME_PTZ, lieux = new Map();
  let resultats = [], affiches = PAR_PAGE, typo = 'tous', rfrManuel = false, calcule = false;

  /* ---------- offre ---------- */
  function typoDe(l) {
    const t = String(l.typologie || '').toUpperCase();
    const p = l.pieces != null ? +l.pieces : /STUDIO/.test(t) ? 1 : +((t.match(/T\s*(\d)/) || [])[1]) || null;
    if (!p) return null;
    return p <= 1 ? 'T1' : p >= 5 ? 'T5' : 'T' + p;
  }
  function deplier(o) {
    const progs = (o.programmes || []).map(p => ({ nom: p[0], promoteur: (o.promoteurs || {})[p[1]] || '', ville: p[2], cp: p[3], dep: p[4], zone: p[5], lat: p[6], lng: p[7], image: p[8], livraison: p[9], accession: !!p[10], url: p[11] }));
    const lots = (o.lots || []).map(l => {
      const p = progs[l[1]];
      const lot = { id: l[0], p, typologie: l[2], pieces: l[3], surface: l[4], etage: l[5], prix: l[6], tva: l[7], prixReduit: l[8], tvaReduite: l[9], occupant: !!l[10], url: l[11], annexes: l[12] || null, maison: !!l[13] };
      lot.typo = typoDe(lot);
      lot.nbPieces = lot.pieces != null ? +lot.pieces : lot.typo ? (lot.typo === 'T5' ? 5 : +lot.typo.slice(1)) : null;
      return lot;
    }).filter(l => l.p && l.prix > 0);
    return { maj: o.maj, source: o.source, progs, lots };
  }
  function construireLieux() {
    lieux = new Map();
    const communes = new Map(), deps = new Map();
    for (const p of offre.progs) {
      if (!p.ville) continue;
      const k = norm(p.ville) + '|' + (p.dep || '');
      const c = communes.get(k) || { type: 'commune', ville: p.ville, dep: p.dep, lat: 0, lng: 0, n: 0 };
      if (p.lat != null && p.lng != null) { c.lat += +p.lat; c.lng += +p.lng; c.n++; }
      communes.set(k, c);
      if (p.dep) deps.set(p.dep, { type: 'dep', code: p.dep });
    }
    for (const c of communes.values()) {
      if (c.n) { c.lat /= c.n; c.lng /= c.n; } else { c.lat = c.lng = null; }
      lieux.set(`${c.ville}${c.dep ? ` (${c.dep})` : ''}`, c);
    }
    for (const d of deps.values()) lieux.set(`${DEP[d.code] || 'Département'} (${d.code})`, d);
    const tri = [...lieux.keys()].sort((a, b) => a.localeCompare(b, 'fr'));
    $('#lieux').innerHTML = tri.map(k => `<option value="${esc(k)}"></option>`).join('');
  }
  function trouverLieu(texte) {
    const t = String(texte || '').trim();
    if (!t) return null;
    if (lieux.has(t)) return lieux.get(t);
    const n = norm(t);
    const code = t.toUpperCase().replace(/\s/g, '');
    if (/^(\d{2,3}|2A|2B)$/.test(code)) for (const v of lieux.values()) if (v.type === 'dep' && v.code === code) return v;
    let trouve = null;
    for (const [k, v] of lieux) { const nk = norm(k); if (nk === n || nk.startsWith(n + ' ')) return v; if (!trouve && nk.startsWith(n)) trouve = v; }
    return trouve;
  }
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  function dansLieu(l, lieu, rayon) {
    if (!lieu) return true;
    if (lieu.type === 'dep') return l.p.dep === lieu.code;
    if (lieu.lat != null && l.p.lat != null) return km(lieu.lat, lieu.lng, +l.p.lat, +l.p.lng) <= rayon;
    return norm(l.p.ville) === norm(lieu.ville) && l.p.dep === lieu.dep;
  }

  /* ---------- critères du projet ---------- */
  function criteres() {
    const type = (document.querySelector('input[name="type"]:checked') || {}).value || 'tous';
    return { type, pieces: +$('#pieces').value || 0, surface: nombre($('#surface').value), prixMax: nombre($('#prixmax').value) };
  }
  function correspond(l, c) {
    if (c.type === 'maison' && !l.maison) return false;
    if (c.type === 'appartement' && l.maison) return false;
    if (c.pieces && !(l.nbPieces >= c.pieces)) return false;
    if (c.surface && !(+l.surface >= c.surface)) return false;
    return true;
  }

  /* ---------- saisie ---------- */
  function saisie() {
    const net = nombre($('#net').value);
    return {
      netMensuel: net, apport: nombre($('#apport').value), personnes: +$('#personnes').value, primo: $('#primo').checked,
      parentalite: !$('#primo').checked && $('#parent').checked,
      rfr: rfrManuel && $('#rfr').value.trim() ? nombre($('#rfr').value) : F.rfrParDefaut(net),
      salariePrive: params.actionLogement.actif && $('#al').checked, autresCredits: nombre($('#credits').value)
    };
  }
  function formater(input) { const v = nombre(input.value); input.value = v ? nb(v) : ''; }
  function majRFR() { if (!rfrManuel) { const v = F.rfrParDefaut(nombre($('#net').value)); $('#rfr').value = v ? nb(v) : ''; } }

  /* ---------- budget ---------- */
  function zoneDuLieu(lots) {
    const n = {};
    for (const l of lots) { const z = F.zonePTZ(l.p.zone); if (z) n[z] = (n[z] || 0) + 1; }
    return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || null;
  }
  function afficherBudget(s, zoneLieu, lieuTexte, lieuDep, maison) {
    const typ = maison ? 'Maison' : 'T3';
    const caps = ZONES.map(([z]) => {
      const cap = F.capacite(s, params, z, typ);
      return { z, cap, plan: cap ? F.planFinancement({ prix: cap, zone: z, typologie: typ }, s, params) : null };
    });
    $('#zones').innerHTML = caps.map((c, i) => `<div class="zone${c.z === zoneLieu ? ' active' : ''}"><span class="z">${ZONES[i][1]}</span><span class="d">${ZONES[i][2]}</span><span class="v">${c.cap ? eur(c.cap) : '—'}</span><span class="p">${!c.plan ? 'Budget non finançable' : c.plan.ptz ? `dont PTZ ${eur(c.plan.ptz)}` : params.ptz ? 'sans PTZ' : 'PTZ non intégré'}</span></div>`).join('');
    const ref = caps.find(c => c.z === (zoneLieu || 'B1'));
    const p = ref && ref.plan;
    $('#budget-titre').textContent = ref && ref.cap ? `Jusqu'à ${eur(ref.cap)}${zoneLieu ? '' : ' en zone B1'}` : 'Aucun budget finançable';
    let texte = `Avec ${eur(s.netMensuel)} nets par mois${s.apport ? ` et ${eur(s.apport)} d'apport` : ' sans apport'}, au taux d'endettement de ${pct(params.endettementMax)}`;
    texte += zoneLieu && lieuTexte ? (lieuDep ? `, pour un logement dans le secteur choisi (surtout en zone ${zoneLieu}).` : `, pour un logement à ${esc(lieuTexte)} (zone ${zoneLieu}).`) : '.';
    if (p && p.ptzInfo) texte += p.ptz ? ` Vous êtes en tranche ${p.ptzInfo.tranche} du PTZ${p.ptzInfo.parentalite ? ' parentalité' : ''} : ${Math.round(p.ptzInfo.quotite * 100)}\u00a0% du coût de l'opération, différé de ${p.ptzDiffere} ans.` : p.ptzInfo.motif ? ` PTZ : ${p.ptzInfo.motif.charAt(0).toLowerCase() + p.ptzInfo.motif.slice(1)}.` : '';
    $('#budget-texte').innerHTML = texte;
    $('#zones-note').textContent = `Budget maximal pour ${maison ? 'une maison neuve' : 'un appartement neuf'}, frais de notaire (${String(params.fraisNotaire).replace('.', ',')} %), frais de dossier et caution compris, prêt principal sur ${params.duree} ans à ${String(params.taux).replace('.', ',')} %.`;
  }

  /* ---------- liste ---------- */
  function calculer() {
    const s = saisie();
    if (!s.netMensuel) { $('#net').focus(); $('#net').setAttribute('aria-invalid', 'true'); return; }
    $('#net').removeAttribute('aria-invalid');
    const lieu = offre ? trouverLieu($('#lieu').value) : null;
    const rayon = +$('#rayon').value;
    const reduit = $('#reduit').checked;
    const c = criteres();
    const lots = offre ? offre.lots.filter(l => dansLieu(l, lieu, rayon) && correspond(l, c)) : [];
    const lieuTexte = lieu ? (lieu.type === 'dep' ? `${DEP[lieu.code] || lieu.code}` : lieu.ville) : '';
    afficherBudget(s, lieu ? zoneDuLieu(lots) : null, lieuTexte, !!lieu && lieu.type === 'dep', c.type === 'maison');
    const entrees = lots.map(l => {
      const r = reduit && !!l.prixReduit;
      return { prix: r ? l.prixReduit : l.prix, zone: l.p.zone, typologie: l.typologie, maison: l.maison, aide: r || l.occupant || l.p.accession || (+l.tva > 0 && +l.tva < 0.1), l, reduit: r };
    }).filter(e => !c.prixMax || e.prix <= c.prixMax);
    resultats = F.financerLots(entrees, s, params).map(r => ({ e: r.lot, plan: r.plan }));
    resultats.criteres = c; resultats.lieu = lieu; resultats.lieuTexte = $('#lieu').value.trim() && !lieu ? $('#lieu').value.trim() : '';
    affiches = PAR_PAGE; calcule = true;
    $('#budget').classList.remove('cache'); $('#logements').classList.remove('cache');
    afficherListe();
  }
  const TRIS = {
    mensualite: (a, b) => a.plan.mensualite - b.plan.mensualite,
    prix: (a, b) => a.e.prix - b.e.prix,
    surface: (a, b) => (b.e.l.surface || 0) - (a.e.l.surface || 0),
    effort: (a, b) => (a.plan.tauxEffort ?? 999) - (b.plan.tauxEffort ?? 999)
  };
  // « 153 logements neufs (149 appartements, 4 maisons) », « 4 maisons neuves », « 24 appartements neufs »
  function libelleNature() {
    const n = resultats.length, m = resultats.filter(r => r.e.l.maison).length, a = n - m, s = k => (k > 1 ? 's' : '');
    if (m && !a) return `${nb(m)} maison${s(m)} neuve${s(m)}`;
    if (a && !m) return `${nb(a)} appartement${s(a)} neuf${s(a)}`;
    return `${nb(n)} logement${s(n)} neuf${s(n)}${m && a ? ` (${nb(a)} appartement${s(a)}, ${nb(m)} maison${s(m)})` : ''}`;
  }
  function afficherListe() {
    if (!calcule) return;
    const seulement = $('#financables').checked;
    const parTypo = resultats.filter(r => typo === 'tous' || r.e.l.typo === typo);
    const visibles = parTypo.filter(r => !seulement || r.plan.finançable);
    const tri = TRIS[$('#tri').value] || TRIS.mensualite;
    visibles.sort((a, b) => (b.plan.finançable - a.plan.finançable) || tri(a, b));
    const nFin = resultats.filter(r => r.plan.finançable).length;
    const ou = resultats.lieu ? (resultats.lieu.type === 'dep' ? `dans le département ${esc(resultats.lieu.code)}${DEP[resultats.lieu.code] ? ` (${esc(DEP[resultats.lieu.code])})` : ''}` : `à ${esc(resultats.lieu.ville)} et dans un rayon de ${$('#rayon').value}\u00a0km`) : 'en France';
    $('#compte').innerHTML = !offre ? 'Les logements ne sont pas disponibles pour le moment.' : resultats.lieuTexte ? `Aucun lieu ne correspond à « ${esc(resultats.lieuTexte)} » : logements de toute la France.` :
      `${libelleNature()} ${ou}, dont <b>${nb(nFin)}</b> finançable${nFin > 1 ? 's' : ''} avec votre plan.`;
    const compte = t => resultats.filter(r => t === 'tous' || r.e.l.typo === t).filter(r => !seulement || r.plan.finançable).length;
    $('#typos').innerHTML = TYPOS.map(([k, lib]) => { const n = compte(k); return k !== 'tous' && !n && typo !== k ? '' : `<button type="button" data-typo="${k}" aria-pressed="${typo === k}">${lib} · ${nb(n)}</button>`; }).join('');
    $('#opt-reduit').classList.toggle('cache', !resultats.some(r => r.e.l.prixReduit));
    const zone = $('#lots');
    if (!visibles.length) {
      zone.innerHTML = `<div class="vide" style="grid-column:1/-1">${!offre ? 'Les logements n\u2019ont pas pu être chargés. Votre budget ci-dessus reste valable ; réessayez dans un instant.' : seulement && parTypo.length ? 'Aucun logement de ce secteur n\u2019entre dans votre budget. Élargissez le rayon, ajoutez de l\u2019apport ou décochez « Seulement ceux que je peux financer » pour voir l\u2019effort nécessaire.' : 'Aucun logement neuf ne correspond à ces critères dans ce secteur pour le moment. Élargissez le rayon, cherchez par département ou assouplissez le type de bien, le nombre de pièces ou la surface.'}</div>`;
      $('#plus').classList.add('cache');
      return;
    }
    zone.innerHTML = visibles.slice(0, affiches).map(carte).join('');
    $('#plus').classList.toggle('cache', visibles.length <= affiches);
    $('#plus').textContent = `Afficher plus de logements (${nb(visibles.length - affiches)} autres)`;
  }

  function badges(e) {
    const l = e.l, b = [];
    const tva = +l.tva;
    if (e.reduit) b.push(`<span class="badge reduit">TVA ${pct(l.tvaReduite * 100)} · sous conditions de ressources</span>`);
    else if (tva && tva < 0.1) b.push(`<span class="badge reduit">TVA ${pct(tva * 100)} · sous conditions de ressources</span>`);
    else if (tva === 0.1) b.push('<span class="badge">TVA 10\u00a0%</span>');
    if (l.occupant || l.p.accession) b.push('<span class="badge aide">Accession aidée (BRS, PSLA) · plafonds de ressources</span>');
    if (!e.reduit && l.prixReduit) b.push(`<span class="badge reduit">Aussi ${eur(l.prixReduit)} en TVA ${pct(l.tvaReduite * 100)}, sous conditions</span>`);
    if (!F.zonePTZ(l.p.zone)) b.push('<span class="badge">Zone non renseignée : PTZ au barème zone C</span>');
    return b.length ? `<div class="badges">${b.join('')}</div>` : '';
  }
  const etage = e => e == null ? '' : +e === 0 ? 'rez-de-chaussée' : `${e}${+e === 1 ? 'er' : 'e'} étage`;
  function carte(r) {
    const { e, plan } = r, l = e.l, p = l.p;
    const typoTxt = (l.maison ? 'Maison ' : '') + (l.typo ? (l.typo === 'T5' && l.nbPieces > 5 ? 'T' + l.nbPieces : l.typo) : l.maison ? '' : 'Logement');
    const carac = [`<b>${esc(typoTxt.trim())}</b>`, l.surface ? `${String(l.surface).replace('.', ',')}\u00a0m²` : '', l.maison ? '' : etage(l.etage), l.annexes ? `extérieur ${String(l.annexes).replace('.', ',')}\u00a0m²` : ''].filter(Boolean).join(' · ');
    const total = plan.apport + plan.ptz + plan.actionLogement + plan.principal || 1;
    const seg = [['var(--ap)', plan.apport, 'Apport'], ['var(--ptz)', plan.ptz, 'PTZ'], ['var(--al)', plan.actionLogement, 'Action Logement'], ['var(--pp)', plan.principal, `Prêt principal, ${params.duree} ans`]].filter(s => s[1] > 0);
    const effort = plan.tauxEffort ?? 0, trop = !plan.finançable;
    const lien = PN.DEMO_ACTIF ? '#logements' : `${API}/go/rp/${encodeURIComponent(l.id)}`;
    const ptz = plan.ptzInfo || {};
    return `<article class="carte${trop ? ' horsbudget' : ''}">
  ${p.image && !PN.DEMO_ACTIF ? `<div class="visuel"><img loading="lazy" decoding="async" src="${esc(p.image)}" alt=""></div>` : ''}
  <div class="carte-corps">
    <div class="entete-lot">
      <p class="lieu">${esc(p.ville || '')}${p.cp ? ` (${esc(p.cp)})` : p.dep ? ` (${esc(p.dep)})` : ''}${p.promoteur ? ` · ${esc(p.promoteur)}` : ''}</p>
      <h3>${esc(p.nom || 'Programme neuf')}</h3>
      <p class="carac">${carac}</p>
      ${p.livraison ? `<p class="livraison">Livraison ${esc(p.livraison)}</p>` : ''}
    </div>
    ${badges(e)}
    <div class="prix"><span>Prix${e.reduit ? ' TVA réduite' : ''}</span><b>${eur(e.prix)}</b></div>
    <div class="mensualite"><span class="m">${eur(plan.mensualite)}<small>/ mois</small></span><span class="t">prêts et assurance<br>sur ${Math.max(params.duree, plan.ptz ? plan.ptzDiffere + plan.ptzRemboursement : 0)} ans</span></div>
    <div class="effort"><div class="jauge${trop ? ' trop' : ''}"><i style="width:${Math.min(100, effort / 50 * 100).toFixed(1)}%"></i><b style="left:${(params.endettementMax / 50 * 100).toFixed(1)}%" title="Maximum ${pct(params.endettementMax)}"></b></div>
      <p><span>Endettement${trop ? ` (maximum ${pct(params.endettementMax)})` : ''}</span><strong class="${trop ? 'trop' : ''}">${plan.tauxEffort == null ? '—' : pct(effort)}</strong></p></div>
    <div class="plan"><div class="barre-plan" aria-hidden="true">${seg.map(s => `<i style="width:${(s[1] / total * 100).toFixed(2)}%;background:${s[0]}"></i>`).join('')}</div>
      <div class="legende">${seg.map(s => `<span style="--c:${s[0]}">${s[2]}</span><em>${eur(s[1])}</em>`).join('')}</div></div>
    <details class="detail"><summary>Détail du plan de financement</summary><dl>
      <dt>Frais de notaire</dt><dd>${eur(plan.fraisNotaire)}</dd>
      ${plan.fraisDossier ? `<dt>Frais de dossier</dt><dd>${eur(plan.fraisDossier)}</dd>` : ''}
      ${plan.caution ? `<dt>Cautionnement</dt><dd>${eur(plan.caution)}</dd>` : ''}
      <dt>Apport utilisé</dt><dd>${eur(plan.apport)}</dd>
      <dt>PTZ${ptz.eligible ? ` (tranche ${ptz.tranche}, zone ${ptz.zone})` : ''}</dt><dd>${plan.ptz ? eur(plan.ptz) : '—'}</dd>
      ${plan.ptz ? `<dt>PTZ : différé, puis remboursement</dt><dd>${plan.ptzDiffere} + ${plan.ptzRemboursement} ans</dd>` : ''}
      ${!plan.ptz && ptz.motif ? `<dt style="grid-column:1/-1;font-size:12.5px">${esc(ptz.motif)}</dt>` : ''}
      ${plan.actionLogement ? `<dt>Prêt Action Logement (${String(params.actionLogement.taux).replace('.', ',')} %)</dt><dd>${eur(plan.actionLogement)}</dd>` : ''}
      <dt>Prêt principal (${String(params.taux).replace('.', ',')} %, ${params.duree} ans)</dt><dd>${eur(plan.principal)}</dd>
      <dt>dont assurance par mois</dt><dd>${eur(plan.assuranceMois)}</dd>
      ${plan.mensualiteDebut !== plan.mensualite ? `<dt>Mensualité la première année</dt><dd>${eur(plan.mensualiteDebut)}</dd>` : ''}
      <dt>Coût total du crédit</dt><dd>${eur(plan.coutCredit)}</dd>
    </dl></details>
    <div class="voir"><a class="bouton petit second" href="${lien}"${PN.DEMO_ACTIF ? '' : ' target="_blank" rel="noopener nofollow"'}>Voir chez le promoteur</a></div>
  </div>
</article>`;
  }

  /* ---------- explications ---------- */
  function afficherExplications() {
    const B = bareme, z = ['A', 'B1', 'B2', 'C'];
    $('#tab-tranches').innerHTML = `<table class="tableau"><tr><th>Tranche</th>${z.map(x => `<th>${x}</th>`).join('')}<th>Quotité</th></tr>` +
      [0, 1, 2, 3].map(t => `<tr><td>${t + 1}</td>${z.map(x => `<td>≤ ${nb(B.tranches[x][t])}</td>`).join('')}<td>${Math.round(B.quotites.collectif[t] * 100)}\u00a0%</td></tr>`).join('') + '</table>';
    $('#tab-plafonds').innerHTML = `<table class="tableau"><tr><th>Foyer</th>${z.map(x => `<th>${x}</th>`).join('')}</tr>` +
      [1, 2, 3, 4, 5].map(n => `<tr><td>${n}${n === 5 ? ' et +' : ''} pers.</td>${z.map(x => `<td>${nb(B.operation[x] * B.coefOperation[n - 1])}</td>`).join('')}</tr>`).join('') +
      `</table><p style="margin-top:10px;font-size:13.5px">Remboursement : tranche 1, ${B.differe[0]} ans de différé puis ${B.remboursement[0]} ans ; tranche 2, ${B.differe[1]} + ${B.remboursement[1]} ans ; tranche 3, ${B.differe[2]} + ${B.remboursement[2]} ans ; tranche 4, ${B.remboursement[3]} ans sans différé. Maison individuelle neuve : quotités de 30, 20, 20 et 10 %.</p>`;
    const P = params, al = P.actionLogement, v = x => String(x).replace('.', ',');
    const maj = offre && offre.maj ? new Date(offre.maj).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
    $('#methode-texte').innerHTML = [
      `<b>Prêt principal.</b> ${P.duree} ans au taux de ${v(P.taux)} % hors assurance, lissé avec le PTZ : la mensualité totale reste constante quand le PTZ commence à être remboursé, comme le proposent les banques.`,
      `<b>Assurance et garantie.</b> Assurance emprunteur de ${v(P.assurance)} % par an du capital emprunté sur tous les prêts ; cautionnement de ${v(P.caution)} % du prêt principal et du PTZ ; frais de dossier de ${eur(P.fraisDossier)}. Ces frais sont financés dans le plan.`,
      `<b>Frais de notaire.</b> ${v(P.fraisNotaire)} % du prix, le taux réduit des logements neufs.`,
      `<b>Endettement.</b> Mensualités de tous les prêts, assurance comprise, et crédits en cours, divisées par le salaire net mensuel du foyer : ${v(P.endettementMax)} % au plus, la règle du Haut Conseil de stabilité financière. Les banques étudient aussi le reste à vivre et la stabilité des revenus.`,
      `<b>PTZ.</b> ${esc(B.libelle)}, logement neuf sur tout le territoire. La loi de finances pour 2027 (loi n° 2026-1330 du 30 décembre 2026) le prolonge jusqu'au 31 décembre 2030 sans changer ce barème. Revenu fiscal de référence de l'année N-2 estimé à 90 % du salaire net annuel si vous ne le saisissez pas. Réservé aux primo-accédants pour leur résidence principale et, depuis 2027, aux parents déjà propriétaires qui attendent un enfant ou ont un enfant de moins de 3 ans à la date de l'offre de prêt (PTZ parentalité) : décochez « Primo-accédant » puis cochez la case enfant. Les justificatifs du PTZ parentalité seront fixés par arrêté ; votre banque vous dira quand elle le propose.`,
      al.actif ? `<b>Prêt Action Logement.</b> Jusqu'à ${eur(al.montant)} et ${v(al.quotite)} % du coût de l'opération, à ${v(al.taux)} % sur ${al.duree} ans, pour les salariés d'entreprises privées de 10 salariés et plus, sous conditions de ressources et sous réserve d'accord d'Action Logement.` : '<b>Prêt Action Logement.</b> Non intégré pour le moment.',
      '<b>Prix et TVA.</b> Tous les logements relevés chez les promoteurs, quels que soient la typologie et le taux de TVA. Les prix à TVA réduite (5,5 % ou 7 %) sont réservés aux ménages sous plafonds de ressources, dans certains quartiers ; en bail réel solidaire (BRS), une redevance foncière mensuelle s\u2019ajoute et n\u2019est pas comprise dans la mensualité.',
      `<b>Données.</b> Prix publiés par les promoteurs sur leurs sites, relevés tous les trois jours par Jeanbrun Relance${maj ? `, dernière mise à jour le ${maj}` : ''}. Seul le promoteur confirme le prix et la disponibilité d'un logement.`
    ].map(t => `<p>${t}</p>`).join('');
    $('#duree-pp').textContent = P.duree; $('#puce-taux').textContent = P.duree;
    $('#case-al').classList.toggle('cache', !al.actif);
  }

  /* ---------- événements ---------- */
  $('#f').addEventListener('submit', ev => { ev.preventDefault(); calculer(); $('#budget').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); });
  for (const id of ['#net', '#apport', '#credits', '#rfr']) $(id).addEventListener('blur', e => formater(e.target));
  $('#net').addEventListener('input', majRFR);
  $('#rfr').addEventListener('input', () => { rfrManuel = !!$('#rfr').value.trim(); $('#rfr-note').textContent = rfrManuel ? 'Montant saisi : celui de votre avis d\u2019imposition N-2.' : 'Estimé : salaire net × 12 × 0,9. Modifiable.'; if (!rfrManuel) majRFR(); });
  $('#typos').addEventListener('click', e => { const b = e.target.closest('button[data-typo]'); if (!b) return; typo = b.dataset.typo; affiches = PAR_PAGE; afficherListe(); });
  for (const id of ['#financables', '#tri']) $(id).addEventListener('change', () => { affiches = PAR_PAGE; afficherListe(); });
  $('#reduit').addEventListener('change', () => calculer());
  const majParent = () => $('#case-parent').classList.toggle('cache', $('#primo').checked);
  $('#primo').addEventListener('change', majParent); majParent();
  for (const id of ['#lieu', '#rayon', '#personnes', '#primo', '#parent', '#al', '#pieces', '#surface', '#prixmax']) $(id).addEventListener('change', () => { if (calcule) calculer(); });
  document.querySelectorAll('input[name="type"]').forEach(r => r.addEventListener('change', () => { if (calcule) calculer(); }));
  for (const id of ['#surface', '#prixmax']) $(id).addEventListener('blur', e => formater(e.target));
  $('#plus').addEventListener('click', () => { affiches += PAR_PAGE; afficherListe(); });
  document.addEventListener('error', e => { const i = e.target; if (i && i.tagName === 'IMG') { if (i.parentNode) i.parentNode.classList.add('sans-image'); i.remove(); } }, true);

  // lien avec paramètres : ?net=3500&apport=20000&personnes=2&lieu=Caen (14)&type=maison&pieces=3&surface=60&prixmax=280000
  function depuisAdresse() {
    const q = new URLSearchParams(location.search);
    if (q.get('net')) $('#net').value = nb(nombre(q.get('net')));
    if (q.get('apport')) $('#apport').value = nb(nombre(q.get('apport')));
    if (q.get('personnes')) $('#personnes').value = String(Math.min(8, Math.max(1, +q.get('personnes') || 2)));
    if (q.get('lieu')) $('#lieu').value = q.get('lieu');
    const t = q.get('type'); if (t === 'maison' || t === 'appartement') document.querySelector(`input[name="type"][value="${t}"]`).checked = true;
    if (q.get('pieces')) $('#pieces').value = String(Math.min(5, Math.max(0, parseInt(q.get('pieces'), 10) || 0)));
    if (q.get('surface')) $('#surface').value = nb(nombre(q.get('surface')));
    if (q.get('prixmax')) $('#prixmax').value = nb(nombre(q.get('prixmax')));
    majRFR();
    return !!q.get('net');
  }

  /* ---------- chargement ---------- */
  const bouton = $('#f button[type=submit]'), libelle = bouton.textContent;
  bouton.disabled = true; bouton.textContent = 'Chargement des logements…';
  const lire = chemin => fetch(API + chemin, { headers: { accept: 'application/json' } }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  Promise.all([lire('/api/rp/offre'), lire('/api/rp/parametres')])
    .then(([o, p]) => { offre = deplier(o); params = F.normaliserParametres(p.parametres || {}); if (p.bareme) bareme = p.bareme; })
    .catch(() => {
      if (PN.DEMO) {
        PN.DEMO_ACTIF = true; offre = deplier(PN.DEMO);
        $('#bandeau').classList.add('demo');
        $('#bandeau').innerHTML = '<div class="conteneur"><p>Aperçu avec des programmes de démonstration (fictifs). En ligne, la page lit l\u2019offre réelle des promoteurs, relevée tous les trois jours par Jeanbrun Relance.</p></div>';
      }
    })
    .finally(() => {
      if (offre) construireLieux();
      afficherExplications();
      bouton.disabled = false; bouton.textContent = libelle;
      if (depuisAdresse()) calculer();
    });
})();
