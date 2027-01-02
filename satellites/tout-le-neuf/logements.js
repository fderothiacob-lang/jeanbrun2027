/* Tout le neuf : page Logements. Recherche dans l'offre complète des promoteurs (lieu, type, pièces, budget, surface,
   promoteur), tri neutre choisi par le visiteur, aucune mise en avant. */
(function () {
  'use strict';
  const TN = window.TN, U = TN.u, { $, esc, eur, nb, pct, nombre } = U;
  const PAR_PAGE = 30;
  let offre = null, lieux = new Map(), resultats = [], affiches = PAR_PAGE;

  const nomPromoteur = p => p.promoteur || String(p.promoteurId || '').replace(/^demo-/, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const prixM2 = l => l.surface ? l.prix / l.surface : null;
  const etage = e => e == null || e === '' ? null : +e === 0 ? 'Rez-de-chaussée' : `${e}${+e === 1 ? 'er' : 'e'} étage`;
  const pieces = l => l.maison ? `Maison ${l.nbPieces ? l.nbPieces + ' pièces' : ''}`.trim() : l.nbPieces === 1 ? 'Studio ou 1 pièce' : l.nbPieces ? `${l.nbPieces} pièces` : (l.typologie || 'Logement');
  const tauxTVA = t => t ? pct(t * 100) : null;
  // tri de la date de livraison (« 2e trimestre 2028 », « 2028 », « Livré »)
  const cleLivraison = s => { const t = String(s || ''); if (/livr|imm[ée]diat|disponible/i.test(t)) return 0; const a = +(t.match(/20\d\d/) || [])[0] || 9999; const q = +(t.match(/([1-4])(?:er|e|è)/) || [])[1] || (/semestre/i.test(t) ? 2 : 4); return a * 10 + q; };

  /* ---------- visuel : perspective du promoteur quand la collecte en fournit une, sinon façade dessinée ---------- */
  const graine = t => { let h = 2166136261; for (const c of String(t)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  function facade(nom) {
    let s = graine(nom); const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const sol = 104, etages = 3 + Math.floor(r() * 4), cols = 3 + Math.floor(r() * 3), hE = 13, lC = 15;
    const lB = cols * lC + 12, x0 = Math.round(80 - lB / 2 + (r() - 0.5) * 24), y0 = sol - etages * hE - 8;
    const allume = Math.floor(r() * etages * cols), attique = r() > 0.4, aile = r() > 0.45;
    // fond et sol débordent du cadre : le dessin reste entier quel que soit le format de la vignette
    let o = `<svg viewBox="0 0 160 120" aria-hidden="true" preserveAspectRatio="xMidYMax meet"><rect x="-480" y="-200" width="1120" height="320" fill="#E3EFEA"/>`;
    o += `<circle cx="${Math.round(118 + r() * 24)}" cy="${Math.round(22 + r() * 10)}" r="9" fill="#F3FBD6"/>`;
    if (aile) { const ax = x0 + lB - 4, ah = Math.round(etages * hE * 0.6); o += `<rect x="${ax}" y="${sol - ah}" width="${28}" height="${ah}" fill="#F3F6F4" stroke="#13594B" stroke-width="1.2"/>`; for (let k = 0; k < Math.floor(ah / hE) - 1; k++) o += `<rect x="${ax + 9}" y="${sol - ah + 6 + k * hE}" width="9" height="7" rx="1" fill="#9FC3B5"/>`; }
    o += `<rect x="${x0}" y="${y0}" width="${lB}" height="${sol - y0}" fill="#fff" stroke="#13594B" stroke-width="1.4"/>`;
    if (attique) o += `<rect x="${x0 + lC}" y="${y0 - 10}" width="${lB - 2 * lC}" height="10" fill="#fff" stroke="#13594B" stroke-width="1.4"/>`;
    for (let e = 0; e < etages; e++) for (let c = 0; c < cols; c++) {
      const x = x0 + 7 + c * lC + 2, y = sol - 8 - (e + 1) * hE + 3, n = e * cols + c;
      o += `<rect x="${x}" y="${y}" width="${lC - 5}" height="8" rx="1" fill="${n === allume ? '#D6F26B' : '#13594B'}" opacity="${n === allume ? 1 : 0.82}"/>`;
    }
    o += `<rect x="${x0 + lB / 2 - 5}" y="${sol - 9}" width="10" height="9" fill="#13594B"/>`;
    for (const tx of [x0 - 14, x0 + lB + (aile ? 38 : 14)]) if (tx > 8 && tx < 152 && r() > 0.25) o += `<line x1="${tx}" y1="${sol}" x2="${tx}" y2="${sol - 12}" stroke="#13594B" stroke-width="1.4"/><circle cx="${tx}" cy="${sol - 18}" r="8" fill="#9FC3B5"/>`;
    return o + `<rect x="-480" y="${sol}" width="1120" height="${120 - sol}" fill="#D5DED9"/><path d="M-480 ${sol}H640" stroke="#BFDC4C" stroke-width="2"/></svg>`;
  }
  const visuel = p => `<div class="visuel">${facade(p.nom || p.ville || 'programme')}${p.image && !TN.DEMO_ACTIF ? `<img src="${esc(p.image)}" alt="${esc(p.nom || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</div>`;

  /* ---------- critères ---------- */
  function criteres() {
    return {
      lieu: $('#lieu').value.trim(), rayon: +$('#rayon').value || 0,
      type: $('#type').value, pieces: +$('#pieces').value || 0,
      prixMax: nombre($('#prixmax').value), surfaceMin: nombre($('#surface').value),
      promoteur: $('#promoteur').value, tri: $('#tri').value
    };
  }
  function versAdresse(c) {
    const q = new URLSearchParams();
    if (c.lieu) q.set('lieu', c.lieu); if (c.lieu && c.rayon) q.set('rayon', c.rayon);
    if (c.type !== 'tous') q.set('type', c.type); if (c.pieces) q.set('pieces', c.pieces);
    if (c.prixMax) q.set('prix', c.prixMax); if (c.surfaceMin) q.set('surface', c.surfaceMin);
    if (c.promoteur) q.set('promoteur', c.promoteur); if (c.tri !== 'prix') q.set('tri', c.tri);
    const s = q.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
  }
  function depuisAdresse() {
    const q = new URLSearchParams(location.search), mettre = (id, v) => { if (v != null && v !== '') $(id).value = v; };
    mettre('#lieu', q.get('lieu')); mettre('#rayon', q.get('rayon')); mettre('#type', q.get('type')); mettre('#pieces', q.get('pieces'));
    if (q.get('prix')) $('#prixmax').value = nb(nombre(q.get('prix'))); mettre('#surface', q.get('surface'));
    mettre('#promoteur', q.get('promoteur')); mettre('#tri', q.get('tri'));
  }

  function correspond(l, c, lieu) {
    if (c.type === 'appartement' && l.maison) return false;
    if (c.type === 'maison' && !l.maison) return false;
    if (c.pieces && (l.nbPieces == null || (c.pieces === 5 ? l.nbPieces < 5 : l.nbPieces !== c.pieces))) return false;
    if (c.prixMax && l.prix > c.prixMax && !(l.prixReduit && l.prixReduit <= c.prixMax)) return false;
    if (c.surfaceMin && !(l.surface >= c.surfaceMin)) return false;
    if (c.promoteur && l.p.promoteurId !== c.promoteur) return false;
    return TN.dansLieu(l.p, lieu, c.rayon);
  }
  const TRIS = {
    prix: (a, b) => a.prix - b.prix,
    'prix-desc': (a, b) => b.prix - a.prix,
    m2: (a, b) => (prixM2(a) ?? 1e9) - (prixM2(b) ?? 1e9),
    surface: (a, b) => (b.surface || 0) - (a.surface || 0),
    livraison: (a, b) => cleLivraison(a.p.livraison) - cleLivraison(b.p.livraison) || a.prix - b.prix
  };

  function chercher(maj = true) {
    const c = criteres(), lieu = TN.trouverLieu(lieux, c.lieu);
    $('#lieu-inconnu').classList.toggle('cache', !c.lieu || !!lieu);
    $('#rayon').disabled = !lieu || lieu.type !== 'commune';
    resultats = offre.lots.filter(l => correspond(l, c, lieu)).sort(TRIS[c.tri] || TRIS.prix);
    affiches = PAR_PAGE;
    if (maj) versAdresse(c);
    afficher(c, lieu);
  }

  /* ---------- affichage ---------- */
  function ligne(l) {
    const p = l.p, m2 = prixM2(l), e = etage(l.etage);
    const infos = [
      ['Surface', l.surface ? `${String(l.surface).replace('.', ',')}\u00a0m²` : 'Non communiquée'],
      ['Étage', l.maison ? 'Maison individuelle' : e || 'Non communiqué'],
      ['Livraison', p.livraison || 'Non communiquée'],
      ['Extérieur', l.annexes ? (typeof l.annexes === 'number' ? `${String(l.annexes).replace('.', ',')}\u00a0m²` : esc(l.annexes)) : 'Aucun indiqué']
    ];
    const etiq = [];
    // prix TTC : seule une TVA autre que 20 % est signalée
    if (l.tva && Math.abs(l.tva - 0.2) > 1e-6) etiq.push(`<span class="etiquette${l.tva < 0.1 ? ' tva' : ''}">TVA ${tauxTVA(l.tva)}</span>`);
    if (l.prixReduit && l.tvaReduite) etiq.push(`<span class="etiquette tva">Aussi ${eur(l.prixReduit)} en TVA ${tauxTVA(l.tvaReduite)}, sous conditions</span>`);
    if (l.occupant || p.accession) etiq.push('<span class="etiquette aide">Accession aidée, sous plafonds de ressources</span>');
    const lien = TN.DEMO_ACTIF ? '#logements' : `${TN.API}/go/rp/${encodeURIComponent(l.id)}?o=tout-le-neuf`;
    const financer = `${TN.BASE}financer/${TN.INDEX || ''}?` + new URLSearchParams({ prix: l.prix, zone: p.zone || '', commune: `${p.ville || ''}${p.dep ? ` (${p.dep})` : ''}`, ...(l.maison ? { maison: 1 } : {}), ...(l.tva && l.tva < 0.1 ? { tva: l.tva } : {}) });
    return `<li class="ligne">
  ${visuel(p)}
  <div>
    <p class="ou">${esc(p.ville || '')}${p.dep ? ` (${esc(p.dep)})` : ''}</p>
    <h3>${esc(pieces(l))}, ${esc(p.nom || 'Programme neuf')}</h3>
    <p class="promoteur">${esc(nomPromoteur(p))}</p>
    ${etiq.length ? `<div class="etiquettes">${etiq.join('')}</div>` : ''}
  </div>
  <dl>${infos.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  <div class="prix"><strong>${eur(l.prix)}</strong>${m2 ? `<span>${eur(m2)} le m²</span>` : ''}</div>
  <div class="actions">
    <a class="bouton petit" href="${lien}"${TN.DEMO_ACTIF ? '' : ' target="_blank" rel="noopener nofollow"'}>Voir chez ${esc(nomPromoteur(p))}</a>
    <a class="bouton petit clair" href="${esc(financer)}">Financer ce logement</a>
  </div>
</li>`;
  }
  function afficher(c, lieu) {
    const progs = new Set(resultats.map(l => l.p.i)), proms = new Set(resultats.map(l => l.p.promoteurId));
    const ou = lieu ? (lieu.type === 'dep' ? ` dans le département ${esc(TN.DEP[lieu.code] || lieu.code)}` : ` ${c.rayon ? `à ${c.rayon} km autour de` : 'à'} ${esc(lieu.ville)}`) : ' en France';
    $('#titre-res').innerHTML = resultats.length
      ? `${nb(resultats.length)} logement${resultats.length > 1 ? 's' : ''} neuf${resultats.length > 1 ? 's' : ''}${ou}`
      : `Aucun logement${ou} avec ces critères`;
    $('#detail-res').textContent = resultats.length ? `${nb(progs.size)} programme${progs.size > 1 ? 's' : ''} de ${nb(proms.size)} promoteur${proms.size > 1 ? 's' : ''}, classés selon le tri choisi.` : '';
    $('#liste').innerHTML = resultats.length
      ? resultats.slice(0, affiches).map(ligne).join('')
      : `<li class="vide">Élargissez la recherche : augmentez le rayon, le budget ou retirez un critère. L'offre est relevée tous les trois jours : revenez bientôt si votre ville n'a pas encore de programme.</li>`;
    const reste = resultats.length - affiches;
    $('#plus').classList.toggle('cache', reste <= 0);
    $('#plus button').textContent = `Afficher ${nb(Math.min(PAR_PAGE, reste))} logements de plus (${nb(reste)} restants)`;
  }

  function remplirPromoteurs() {
    const n = new Map();
    for (const l of offre.lots) n.set(l.p.promoteurId, { nom: nomPromoteur(l.p), n: (n.get(l.p.promoteurId)?.n || 0) + 1 });
    const tri = [...n.entries()].sort((a, b) => a[1].nom.localeCompare(b[1].nom, 'fr'));
    $('#promoteur').insertAdjacentHTML('beforeend', tri.map(([id, v]) => `<option value="${esc(id)}">${esc(v.nom)} (${nb(v.n)})</option>`).join(''));
    return n.size;
  }

  async function demarrer() {
    try { offre = await TN.offre(); }
    catch (e) { $('#liste').innerHTML = '<li class="etat">L\'offre des promoteurs est momentanément indisponible. Réessayez dans quelques minutes.</li>'; return; }
    lieux = TN.lieux(offre);
    TN.datalist($('#lieux'), lieux);
    const nbProm = remplirPromoteurs(), nbProgs = new Set(offre.lots.map(l => l.p.i)).size;
    $('#n-lots').textContent = nb(offre.lots.length);
    $('#n-progs').textContent = nb(nbProgs);
    $('#n-prom').textContent = nb(nbProm);
    if (offre.maj) $('#maj').textContent = `Offre relevée le ${new Date(offre.maj).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} sur les sites des promoteurs.`;
    if (TN.DEMO_ACTIF) $('#maj').textContent = 'Aperçu avec des programmes de démonstration (fictifs). En ligne, la page lit l\'offre réelle des promoteurs, relevée tous les trois jours.';
    depuisAdresse();
    chercher(false);
  }

  $('#recherche').addEventListener('submit', e => { e.preventDefault(); chercher(); $('#resultats').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  for (const id of ['#type', '#pieces', '#tri', '#promoteur', '#rayon']) $(id).addEventListener('change', () => offre && chercher());
  $('#lieu').addEventListener('change', () => offre && chercher());
  $('#prixmax').addEventListener('blur', e => { const v = nombre(e.target.value); e.target.value = v ? nb(v) : ''; });
  $('#plus button').addEventListener('click', () => { affiches += PAR_PAGE; afficher(criteres(), TN.trouverLieu(lieux, criteres().lieu)); });
  demarrer();
})();
