/* Jeanbrun2027.com — page d'accueil : formulaire, liste des appartements triés par effort, tunnel de rappel */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const NF0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const NF = { format: x => NF0.format(x).replace(/\u202f/g, '\u00a0') };
  const eur = x => NF.format(Math.round(x || 0)).replace('-', '−') + '\u00a0€';
  const pct = x => `${Math.round((x || 0) * 100)} %`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nombre = s => { const n = parseInt(String(s || '').replace(/[^\d]/g, ''), 10); return isFinite(n) ? n : 0; };

  /* ---------- Accès à l'API (remplaçable par window.JB_API pour la démonstration hors ligne) ---------- */
  const appel = async (url, corps) => {
    try {
      const r = await fetch(url, corps ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) } : {});
      const data = await r.json().catch(() => ({}));
      return { ok: r.ok, statut: r.status, data };
    } catch { return { ok: false, statut: 0, data: { erreur: 'Connexion impossible. Vérifiez votre réseau et réessayez.' } }; }
  };
  const API = window.JB_API || {
    meta: () => appel('/api/meta'),
    lieux: q => appel('/api/localisations?q=' + encodeURIComponent(q)),
    rechercher: b => appel('/api/recherche', b),
    creerLead: b => appel('/api/leads', b),
    verifier: (id, canal, code) => appel(`/api/leads/${id}/verifier`, { canal, code }),
    renvoyer: (id, canal) => appel(`/api/leads/${id}/renvoyer`, { canal })
  };

  /* ---------- Provenance (campagnes) ---------- */
  try {
    const q = new URLSearchParams(location.search), utm = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid'].forEach(k => { if (q.get(k)) utm[k] = q.get(k); });
    if (Object.keys(utm).length) sessionStorage.setItem('jb-utm', JSON.stringify(utm));
  } catch { /* stockage indisponible */ }
  const utm = () => { try { return JSON.parse(sessionStorage.getItem('jb-utm') || 'null'); } catch { return null; } };

  /* ---------- Formulaire ---------- */
  let EFFORT_MAX = 490, NB_AFFICHE = 20, MAX_ETUDE = 6;
  const effort = $('#effort'), curseur = $('#effort-curseur');

  ['revenus', 'apport', 'effort', 'imposable', 'credits'].forEach(id => {
    const el = $('#' + id);
    el.addEventListener('input', () => {
      const pos = el.value.length - el.selectionStart;
      const n = el.value.replace(/[^\d]/g, '').slice(0, 8);
      el.value = n ? NF.format(+n) : '';
      try { el.setSelectionRange(el.value.length - pos, el.value.length - pos); } catch { /* champ non sélectionnable */ }
      el.closest('.champ')?.classList.remove('invalide');
      const m = el.closest('.champ')?.querySelector('.msg'); if (m) m.textContent = '';
    });
  });
  effort.addEventListener('input', () => { curseur.value = Math.min(EFFORT_MAX, nombre(effort.value)); });
  effort.addEventListener('blur', () => {
    const v = nombre(effort.value);
    if (v > EFFORT_MAX) { effort.value = NF.format(EFFORT_MAX); curseur.value = EFFORT_MAX; }
  });
  curseur.addEventListener('input', () => { effort.value = NF.format(+curseur.value); effort.closest('.champ').classList.remove('invalide'); });

  const enfants = $('#enfants');
  document.querySelectorAll('.compteur button').forEach(b => b.addEventListener('click', () => {
    enfants.value = Math.max(0, Math.min(10, nombre(enfants.value) + +b.dataset.pas));
  }));
  enfants.addEventListener('input', () => { enfants.value = String(Math.min(10, nombre(enfants.value))); });

  $('#ouvrir-affiner').addEventListener('click', e => {
    const box = $('#affiner'); box.hidden = !box.hidden;
    e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
    if (!box.hidden) $('#imposable').focus();
  });

  /* ---------- Localisation : autocomplétion ---------- */
  let localisation = { type: 'france' }, suggestions = [], actif = -1, minuteur = 0;
  const lieu = $('#lieu'), liste = $('#lieux');
  function afficherSuggestions() {
    liste.innerHTML = suggestions.map((s, i) => `<li role="option" id="lieu-${i}" aria-selected="${i === actif}" data-i="${i}"><span>${esc(s.libelle)}</span>${s.programmes ? `<small>${s.programmes} programme${s.programmes > 1 ? 's' : ''}</small>` : ''}</li>`).join('');
    liste.hidden = !suggestions.length;
    lieu.setAttribute('aria-expanded', String(!liste.hidden));
    lieu.setAttribute('aria-activedescendant', actif >= 0 ? `lieu-${actif}` : '');
  }
  function choisir(i) {
    const s = suggestions[i]; if (!s) return;
    localisation = s.type === 'france' ? { type: 'france' } : { ...s, rayonKm: 20 };
    lieu.value = s.type === 'france' ? '' : (s.type === 'commune' ? `${s.libelle.replace(/ \(\w+\)$/, '')} et 20 km autour` : s.libelle);
    suggestions = []; afficherSuggestions();
  }
  lieu.addEventListener('input', () => {
    localisation = { type: 'france' };
    clearTimeout(minuteur);
    const q = lieu.value.trim();
    if (q.length < 2) { suggestions = []; afficherSuggestions(); return; }
    minuteur = setTimeout(async () => {
      const r = await API.lieux(q);
      suggestions = [{ type: 'france', libelle: 'Partout en France' }, ...((r.ok && Array.isArray(r.data)) ? r.data : [])];
      actif = suggestions.length > 1 ? 1 : 0; afficherSuggestions();
    }, 180);
  });
  lieu.addEventListener('keydown', e => {
    if (liste.hidden) return;
    if (e.key === 'ArrowDown') { actif = Math.min(suggestions.length - 1, actif + 1); afficherSuggestions(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { actif = Math.max(0, actif - 1); afficherSuggestions(); e.preventDefault(); }
    else if (e.key === 'Enter') { choisir(actif); e.preventDefault(); }
    else if (e.key === 'Escape') { suggestions = []; afficherSuggestions(); }
  });
  liste.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li) { e.preventDefault(); choisir(+li.dataset.i); } });
  lieu.addEventListener('blur', () => setTimeout(() => { suggestions = []; afficherSuggestions(); }, 120));

  /* Critères pré-remplis depuis un outil de la galaxie (comparateur meublé ou nu) :
     /?revenus=75000&couple=1&enfants=1&apport=10000&effort=300&imposable=…&lancer=1 */
  try {
    const q = new URLSearchParams(location.search);
    const entier = (k, max) => { const n = parseInt(String(q.get(k) || '').replace(/[^\d]/g, ''), 10); return Number.isFinite(n) ? Math.min(n, max) : null; };
    const poser = (id, n) => { const el = $('#' + id); if (el && n != null) { el.value = NF.format(n); el.dispatchEvent(new Event('input', { bubbles: true })); } };
    poser('revenus', entier('revenus', 99999999));
    poser('apport', entier('apport', 99999999));
    const eff = entier('effort', EFFORT_MAX);
    if (eff != null) { poser('effort', Math.max(50, eff)); curseur.value = Math.max(50, eff); }
    const imp = entier('imposable', 99999999);
    if (imp) { poser('imposable', imp); $('#affiner').hidden = false; $('#ouvrir-affiner').setAttribute('aria-expanded', 'true'); }
    const enf = entier('enfants', 10);
    if (enf != null) enfants.value = String(enf);
    if (q.get('couple') === '0' || q.get('couple') === '1') { const r = document.querySelector(`input[name="couple"][value="${q.get('couple')}"]`); if (r) r.checked = true; }
    if (q.get('lancer') === '1' && q.get('revenus')) setTimeout(() => $('#recherche').requestSubmit(), 0);
  } catch { /* paramètres illisibles : formulaire par défaut */ }

  /* Ville pré-remplie depuis une page ville : /?ville=Lyon */
  try {
    const params = new URLSearchParams(location.search);
    const villeDemandee = (params.get('ville') || '').trim().slice(0, 60);
    const depDemande = /^(\d{2,3}|2[AB])$/i.test(params.get('dep') || '') ? params.get('dep').toUpperCase() : '';
    if (villeDemandee.length >= 2) {
      const norme = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
      const libre = () => localisation.type === 'france' && !lieu.value;
      const appliquer = s => { if (s && libre()) { suggestions = [s]; choisir(0); return true; } return false; };
      (async () => {
        // 1. la commune elle-même, si des programmes y sont publiés
        const r = await API.lieux(villeDemandee);
        const cible = norme(villeDemandee);
        const commune = r.ok && Array.isArray(r.data) ? r.data.find(x => x.type === 'commune' && norme(x.libelle.replace(/ \(\w+\)$/, '')) === cible) : null;
        if (appliquer(commune) || !depDemande) return;
        // 2. sinon, son département
        const d = await API.lieux(depDemande);
        appliquer(d.ok && Array.isArray(d.data) ? d.data.find(x => x.type === 'departement' && x.code === depDemande) : null);
      })();
    }
  } catch { /* paramètre illisible : recherche partout en France */ }

  /* ---------- Offre disponible et réglages ---------- */
  let meta = null;
  API.meta().then(r => {
    if (!r.ok) return;
    meta = r.data;
    const h = meta.hypotheses || {};
    if (h.effortMax) {
      EFFORT_MAX = h.effortMax; NB_AFFICHE = h.nombreAffiche || NB_AFFICHE; MAX_ETUDE = h.maxEtude || MAX_ETUDE;
      curseur.max = EFFORT_MAX; document.querySelectorAll('.effort-max').forEach(x => { x.textContent = NF.format(EFFORT_MAX); });
      if (nombre(effort.value) > EFFORT_MAX) { effort.value = NF.format(EFFORT_MAX); curseur.value = EFFORT_MAX; }
    }
    const o = meta.offre || {};
    if (o.lots) {
      const bandeau = $('#chiffres');
      if (bandeau) {
        bandeau.querySelectorAll('[data-chiffre]').forEach(d => {
          const v = o[d.dataset.chiffre];
          d.textContent = typeof v === 'number' ? NF.format(v) : '–';
          if (typeof v !== 'number') d.parentElement.hidden = true;
        });
        bandeau.hidden = false;
      }
      const maj = o.maj ? new Date(o.maj).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : null;
      $('#offre').textContent = `Sélection parmi ${NF.format(o.lots)} appartements neufs de ${o.promoteurs} promoteurs${maj ? `, mis à jour le ${maj}` : ''}.`;
    }
  });

  /* ---------- Recherche ---------- */
  let derniere = null, filtre = 'tous', affiches = 0;
  const choisis = new Set();
  function erreurChampForm(id, msg) {
    const c = document.querySelector(`#recherche [data-champ="${id}"]`); if (!c) return;
    c.classList.toggle('invalide', !!msg);
    const m = c.querySelector('.msg'); if (m) m.textContent = msg || '';
  }
  $('#recherche').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#erreur-form'); err.hidden = true;
    const saisie = {
      revenusNetsAnnuels: nombre($('#revenus').value), couple: (document.querySelector('[name=couple]:checked') || {}).value === '1',
      enfants: nombre(enfants.value), apport: nombre($('#apport').value), effortMensuel: Math.min(EFFORT_MAX, nombre(effort.value)),
      revenuImposable: nombre($('#imposable').value) || null, creditsEnCours: nombre($('#credits').value) || 0,
      localisation, utm: utm()
    };
    const fautes = [];
    if (saisie.revenusNetsAnnuels < 12000) fautes.push(['revenus', 'Indiquez les revenus nets annuels du foyer (12 000 € au moins).']);
    if (saisie.effortMensuel < 50) fautes.push(['effort', `Indiquez un effort mensuel entre 50 € et ${NF.format(EFFORT_MAX)} €.`]);
    ['revenus', 'apport', 'effort'].forEach(c => erreurChampForm(c, ''));
    if (fautes.length) { fautes.forEach(([c, m]) => erreurChampForm(c, m)); $('#' + fautes[0][0]).focus(); return; }
    const b = $('#lancer'); b.disabled = true; b.textContent = 'Recherche en cours…';
    const r = await API.rechercher(saisie);
    b.disabled = false; b.textContent = 'Afficher les appartements';
    if (!r.ok) { err.textContent = r.data.erreur || 'La recherche a échoué. Réessayez dans un instant.'; err.hidden = false; return; }
    derniere = { ...r.data, saisie };
    NB_AFFICHE = r.data.nombreAffiche || NB_AFFICHE; MAX_ETUDE = r.data.maxEtude || MAX_ETUDE;
    filtre = 'tous'; choisis.clear();
    afficherResultats(true);
    // mesure d'audience (si consentement) : ville et budget arrondi à 10 000 €, aucune donnée personnelle
    if (window.mesure) {
      const prix = (r.data.lots || []).map(c => c.prixCible).filter(x => x > 0).sort((x, y) => x - y);
      const ev = { ville: localisation.type === 'france' ? 'France entière' : String(localisation.libelle || '').replace(/ \(\w+\)$/, '') };
      if (prix.length) ev.budget = Math.round(prix[Math.floor(prix.length / 2)] / 10000) * 10000;
      window.mesure('simulation_lancee', ev);
    }
  });

  const typoDe = c => (c.pieces >= 4 ? 'T4+' : c.typologie || 'autre');
  const LIBELLES = { tous: 'Tous', T1: 'Studios', T2: 'T2', T3: 'T3', 'T4+': 'T4 et plus' };
  function ligneLot(c) {
    const p = [];
    if (c.typologie) p.push(c.typologie === 'T1' ? 'Studio' : c.typologie);
    p.push(`${String(c.surface).replace('.', ',')} m²`);
    if (c.etage != null) p.push(c.etage === 0 ? 'rez-de-chaussée' : `${c.etage}${c.etage === 1 ? 'er' : 'e'} étage`);
    if (c.annexes) p.push(`${String(c.annexes).replace('.', ',')} m² d'extérieur`);
    return p.join(', ');
  }

  const nomPromoteur = c => c.promoteur.replace(/ \(.*\)$/, '');
  const schema = c => (window.facadeSVG ? window.facadeSVG(c.programme) : '');
  function visuelHTML(c) {
    const imgs = c.images || [];
    if (!imgs.length) return `<div class="vignette" aria-hidden="true">${schema(c)}</div>`;
    return `<button type="button" class="vignette" data-galerie="${esc(c.id)}" aria-label="Voir ${imgs.length > 1 ? `les ${imgs.length} perspectives` : 'la perspective'} de ${esc(c.programme)}">
      <img src="${esc(imgs[0])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="420" height="262">${imgs.length > 1 ? `<span class="nb">${imgs.length} visuels</span>` : ''}</button>`;
  }
  // visuel du promoteur indisponible (lien mort, protection anti-hotlink) : élévation schématique à la place
  function surveillerVisuels(racine) {
    racine.querySelectorAll('.vignette img').forEach(img => {
      const repli = () => {
        const b = img.closest('.vignette'), c = derniere && derniere.lots.find(x => x.id === b.dataset.galerie);
        if (c) c.images = (c.images || []).filter(u => u !== img.getAttribute('src'));
        if (c && c.images.length) { img.src = c.images[0]; return; }
        const d = document.createElement('div'); d.className = 'vignette'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = c ? schema(c) : '';
        b.replaceWith(d);
      };
      if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) repli(); else img.addEventListener('error', repli, { once: true });
    });
  }

  function ligneHTML(c) {
    const coche = choisis.has(c.id);
    return `<article class="ligne${coche ? ' choisie' : ''}" data-id="${esc(c.id)}">
      ${visuelHTML(c)}
      <div class="info">
        <p class="qui">${esc(c.promoteur)}${c.livraison ? `, livraison ${esc(c.livraison)}` : ''}</p>
        <h3>${esc(c.programme)}</h3>
        <p class="lot">${esc(c.ville)}${c.codePostal ? ` (${esc(c.codePostal)})` : ''} : ${esc(ligneLot(c))}</p>
      </div>
      <div class="prix-c">
        <span class="montant">${c.typePrix === 'a_partir_de' ? 'dès ' : ''}${eur(c.prixCible)}<span class="badge-tva">TVA 10 %</span></span>
        <span class="detail"><span class="insec"><s>${eur(c.prixTTC20)}</s> à TVA 20 %</span>${c.grilleDu ? `<br><span class="grille">Prix de la grille du ${esc(new Date(c.grilleDu + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))}</span>` : ''}</span>
      </div>
      <div class="effort-c">
        <span class="montant">${eur(c.effortMensuel)} par mois</span>
        <span class="detail"><span class="gain">${eur(c.economieImpot)}</span> d'impôt en moins sur 9 ans<br>Loyer de ${eur(c.loyer)} par mois</span>
      </div>
      <div class="actions-c">
        <a class="bouton secondaire petit" href="${esc(c.lien)}" target="_blank" rel="noopener" aria-label="Voir le programme ${esc(c.programme)} chez ${esc(nomPromoteur(c))}">Voir le programme</a>
        <label class="choisir"><input type="checkbox" value="${esc(c.id)}"${coche ? ' checked' : ''}> Ajouter à mon étude</label>
      </div>
    </article>`;
  }

  const visibles = () => derniere.lots.filter(c => filtre === 'tous' || typoDe(c) === filtre);

  function afficherListe(reinitialiser) {
    const v = visibles();
    if (reinitialiser) affiches = Math.min(NB_AFFICHE, v.length);
    $('#liste').innerHTML = v.length ? v.slice(0, affiches).map(ligneHTML).join('') : `<div class="vide"><p>${esc(derniere.conseil || 'Aucun appartement ne correspond à ces critères. Modifiez votre recherche pour élargir la liste.')}</p></div>`;
    $('#compte').textContent = v.length ? `${affiches} appartement${affiches > 1 ? 's' : ''} affiché${affiches > 1 ? 's' : ''} sur ${v.length}` : '';
    surveillerVisuels($('#liste'));
    const reste = v.length - affiches;
    $('#afficher-plus').hidden = reste <= 0;
    $('#afficher-plus').textContent = `Afficher ${Math.min(NB_AFFICHE, reste)} appartement${Math.min(NB_AFFICHE, reste) > 1 ? 's' : ''} de plus`;
  }

  function majBarre() {
    const n = choisis.size;
    $('#barre-texte').textContent = n
      ? `${n} appartement${n > 1 ? 's' : ''} choisi${n > 1 ? 's' : ''} pour votre étude détaillée${n >= MAX_ETUDE ? ` (${MAX_ETUDE} au plus)` : ''}.`
      : `Cochez jusqu'à ${MAX_ETUDE} appartements pour recevoir leur étude détaillée et l'appel d'un conseiller.`;
  }

  function afficherResultats(defiler) {
    const d = derniere, s = d.saisie, n = d.lots.length;
    $('#res-titre').textContent = n
      ? `${NF.format(d.total || n)} appartement${n > 1 ? 's' : ''} sous ${eur(s.effortMensuel)} d'effort par mois`
      : `Aucun appartement sous ${eur(s.effortMensuel)} d'effort par mois pour le moment`;
    $('#res-sous').textContent = n ? "Classés du plus petit au plus grand effort d'épargne, après loyers et économie d'impôt." : '';
    $('#profil').innerHTML = [
      `Tranche marginale <b>${pct(d.profil.tmi)}</b>`,
      `Impôt actuel estimé <b>${eur(d.profil.impot)}</b>`,
      `Parts fiscales <b>${String(d.profil.parts).replace('.', ',')}</b>`
    ].map(x => `<li>${x}</li>`).join('');
    const notes = [];
    if (d.effortPlafonne) notes.push(`La recherche est limitée à un effort de ${eur(EFFORT_MAX)} par mois.`);
    if (d.total > n) notes.push(`Les ${n} premiers appartements sont listés.`);
    if (d.conseil && n) notes.push(d.conseil);
    if (d.profil.tmi <= 0.11) notes.push("Avec une tranche marginale à 11 % ou moins, l'économie d'impôt reste modeste : le conseiller pourra vous orienter vers d'autres solutions.");
    $('#note-res').hidden = !notes.length; $('#note-res').textContent = notes.join(' ');
    const comptes = {};
    d.lots.forEach(c => { const t = typoDe(c); comptes[t] = (comptes[t] || 0) + 1; });
    const cles = ['tous', 'T1', 'T2', 'T3', 'T4+'].filter(k => k === 'tous' || comptes[k]);
    $('#filtres').innerHTML = n > 1 ? cles.map(k => `<button type="button" data-filtre="${k}" aria-pressed="${k === filtre}">${LIBELLES[k]} <small>${k === 'tous' ? n : comptes[k]}</small></button>`).join('') : '';
    afficherListe(true);
    majBarre();
    $('#barre-etude').hidden = !n; $('#etude-cta').hidden = !n;
    $('.entetes-liste').hidden = !n;
    const res = $('#resultats'); res.hidden = false;
    if (defiler) {
      res.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      res.focus({ preventScroll: true });
    }
  }

  $('#filtres').addEventListener('click', e => {
    const b = e.target.closest('[data-filtre]'); if (!b) return;
    filtre = b.dataset.filtre;
    document.querySelectorAll('#filtres button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    afficherListe(true);
  });
  $('#afficher-plus').addEventListener('click', () => {
    const avant = affiches;
    affiches = Math.min(visibles().length, affiches + NB_AFFICHE);
    afficherListe(false);
    const premiere = document.querySelectorAll('#liste .ligne')[avant];
    if (premiere) premiere.querySelector('a, input').focus({ preventScroll: true });
  });
  $('#liste').addEventListener('change', e => {
    const cb = e.target.closest('.choisir input'); if (!cb) return;
    if (cb.checked && choisis.size >= MAX_ETUDE) { cb.checked = false; $('#barre-texte').textContent = `L'étude détaillée porte sur ${MAX_ETUDE} appartements au plus : décochez-en un pour en ajouter un autre.`; return; }
    cb.checked ? choisis.add(cb.value) : choisis.delete(cb.value);
    cb.closest('.ligne').classList.toggle('choisie', cb.checked);
    majBarre();
  });

  /* ---------- Galerie des perspectives ---------- */
  const galerie = $('#galerie'), defile = $('#defile');
  let galIndex = 0, galNb = 0;
  function allerA(i, doux = true) {
    galIndex = Math.max(0, Math.min(galNb - 1, i));
    const f = defile.children[galIndex];
    if (f) defile.scrollTo({ left: f.offsetLeft, behavior: doux && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
    majGalerie();
  }
  function majGalerie() {
    $('#gal-compte').textContent = galNb > 1 ? `${galIndex + 1} sur ${galNb}` : '';
    $('#gal-prec').disabled = galIndex === 0; $('#gal-suiv').disabled = galIndex >= galNb - 1;
    $('#gal-prec').hidden = $('#gal-suiv').hidden = galNb < 2;
    [...$('#miniatures').children].forEach((b, i) => b.setAttribute('aria-current', String(i === galIndex)));
  }
  function ouvrirGalerie(id) {
    const c = derniere && derniere.lots.find(x => x.id === id); if (!c || !(c.images || []).length) return;
    galNb = c.images.length; galIndex = 0;
    $('#galerie-titre').textContent = c.programme;
    $('#galerie-sous').textContent = `${nomPromoteur(c)}, ${c.ville}${c.livraison ? `, livraison ${c.livraison}` : ''}`;
    defile.innerHTML = c.images.map((u, i) => `<figure><img src="${esc(u)}" alt="${esc(`${c.illustration ? 'Illustration' : 'Perspective'} ${i + 1} du programme ${c.programme}`)}" referrerpolicy="no-referrer" ${i ? 'loading="lazy"' : ''}></figure>`).join('');
    $('#miniatures').innerHTML = galNb > 1 ? c.images.map((u, i) => `<button type="button" data-i="${i}" aria-label="Perspective ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('') : '';
    $('#gal-credit').textContent = c.illustration
      ? 'Illustration de démonstration : programme fictif. Sur le site réel, ce sont les perspectives publiées par le promoteur.'
      : `Visuels non contractuels, propriété de ${nomPromoteur(c)}, affichés depuis son site.`;
    $('#gal-lien').href = c.lien; $('#gal-lien').textContent = `Voir le programme chez ${nomPromoteur(c)}`;
    galerie.showModal();
    allerA(0, false);
    defile.focus({ preventScroll: true });
  }
  $('#liste').addEventListener('click', e => { const b = e.target.closest('[data-galerie]'); if (b) ouvrirGalerie(b.dataset.galerie); });
  $('#gal-prec').addEventListener('click', () => allerA(galIndex - 1));
  $('#gal-suiv').addEventListener('click', () => allerA(galIndex + 1));
  $('#miniatures').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) allerA(+b.dataset.i); });
  $('#fermer-galerie').addEventListener('click', () => galerie.close());
  galerie.addEventListener('click', e => { if (e.target === galerie) galerie.close(); });
  galerie.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { allerA(galIndex + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { allerA(galIndex - 1); e.preventDefault(); }
  });
  let galMinuteur = 0;
  defile.addEventListener('scroll', () => {
    clearTimeout(galMinuteur);
    galMinuteur = setTimeout(() => { const i = Math.round(defile.scrollLeft / Math.max(1, defile.clientWidth)); if (i !== galIndex) { galIndex = i; majGalerie(); } }, 80);
  });

  /* ---------- Tunnel : étude détaillée et rappel ---------- */
  const dlg = $('#tunnel');
  let lead = null, tDebut = 0, turnstileCharge = false;
  const ETAPES = ['#etape-1', '#etape-2', '#etape-3'];
  function etape(n) {
    ETAPES.forEach((id, i) => { $(id).hidden = i !== n - 1; });
    $('#confirmation').hidden = n !== 4;
    [...$('#etapes').children].forEach((li, i) => { li.className = i < n - 1 ? 'faite' : i === n - 1 ? 'active' : ''; });
    $('#etapes').hidden = n === 4;
    const cible = n === 4 ? $('#conf-etude') : $(ETAPES[n - 1]).querySelector('input:not([type=radio]):not([type=checkbox]):not([tabindex="-1"]), button[type=submit]');
    // fenêtre déjà ouverte : focus immédiat (un focus différé pourrait détourner une saisie en cours)
    if (dlg.open) { if (cible) cible.focus(); } else setTimeout(() => cible && cible.focus(), 30);
    if (n === 2) { tDebut = Date.now(); chargerTurnstile(); }
  }
  function chargerTurnstile() {
    if (turnstileCharge || !meta || !meta.turnstileSiteKey) return;
    turnstileCharge = true;
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; sc.async = true;
    $('#turnstile').innerHTML = `<div class="cf-turnstile" data-sitekey="${esc(meta.turnstileSiteKey)}" data-language="fr"></div>`;
    document.head.appendChild(sc);
  }
  function ouvrirTunnel() {
    if (!derniere || !derniere.lots.length) return;
    // les appartements cochés dans la liste, sinon les 4 premiers ; complétés par les suivants pour pouvoir changer d'avis
    const coches = derniere.lots.filter(c => choisis.has(c.id));
    const preCoches = new Set((coches.length ? coches : derniere.lots.slice(0, 4)).map(c => c.id));
    const proposes = [...coches, ...derniere.lots.filter(c => !choisis.has(c.id)).slice(0, Math.max(0, 10 - coches.length))];
    $('#lots-choix').innerHTML = proposes.map(c => `<label class="case"><input type="checkbox" name="lot" value="${esc(c.id)}"${preCoches.has(c.id) ? ' checked' : ''}><span>${esc(c.programme)}, ${esc(c.ville)}<small>${esc(ligneLot(c))}, ${eur(c.prixCible)} à TVA 10 %, effort ${eur(c.effortMensuel)} par mois</small></span></label>`).join('');
    $('#msg-lots').textContent = '';
    if (lead && lead.complet) etape(4); else etape(lead ? 3 : 1);
    dlg.showModal();
  }
  $('#ouvrir-tunnel').addEventListener('click', ouvrirTunnel);
  $('#ouvrir-tunnel-2').addEventListener('click', ouvrirTunnel);
  $('#fermer-tunnel').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.querySelectorAll('[data-retour]').forEach(b => b.addEventListener('click', () => etape(+b.dataset.retour)));

  $('#etape-1').addEventListener('submit', e => {
    e.preventDefault();
    const n = document.querySelectorAll('[name=lot]:checked').length;
    if (!n) { $('#msg-lots').textContent = 'Cochez au moins un appartement.'; return; }
    if (n > MAX_ETUDE) { $('#msg-lots').textContent = `Cochez ${MAX_ETUDE} appartements au plus.`; return; }
    etape(2);
  });

  const champ = n => document.querySelector(`#etape-2 [data-champ="${n}"]`);
  function erreurChamp(n, msg) {
    const c = champ(n); if (!c) return;
    c.classList.toggle('invalide', !!msg);
    const m = c.querySelector('.msg'); if (m) m.textContent = msg || '';
  }
  const REGLES = {
    prenom: v => /^\p{L}[\p{L}'’\- ]*\p{L}$/u.test(v.trim()) && v.trim().length >= 2 ? '' : 'Indiquez votre prénom (lettres uniquement).',
    nom: v => /^\p{L}[\p{L}'’\- ]*\p{L}$/u.test(v.trim()) && v.trim().length >= 2 ? '' : 'Indiquez votre nom (lettres uniquement).',
    email: v => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.trim()) ? '' : 'Indiquez une adresse e-mail valide.',
    telephone: v => /^(?:(?:\+|00)33\s?|0)[67](?:[\s.-]?\d{2}){4}$/.test(v.trim()) || /^(?:\+|00)(?:590|594|596|262|269|508)/.test(v.replace(/\s/g, '')) ? '' : 'Indiquez un numéro de mobile (06 ou 07).'
  };
  Object.keys(REGLES).forEach(n => $('#' + n).addEventListener('blur', e => { if (e.target.value) erreurChamp(n, REGLES[n](e.target.value)); }));

  $('#etape-2').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#erreur-2'); err.hidden = true;
    let ok = true;
    for (const n of Object.keys(REGLES)) { const m = REGLES[n]($('#' + n).value); erreurChamp(n, m); if (m) ok = false; }
    const cm = $('#consent').checked ? '' : 'Cochez cette case pour être rappelé(e).';
    champ('consentRgpd').querySelector('.msg').textContent = cm;
    if (!ok || cm) { const f = document.querySelector('#etape-2 .invalide input'); (f || $('#consent')).focus(); return; }
    const corps = {
      rechercheId: derniere.rechercheId, prenom: $('#prenom').value, nom: $('#nom').value, email: $('#email').value, telephone: $('#telephone').value,
      creneau: $('#creneau').value, objectif: (document.querySelector('[name=objectif]:checked') || {}).value, horizon: (document.querySelector('[name=horizon]:checked') || {}).value,
      lotsInteret: [...document.querySelectorAll('[name=lot]:checked')].map(x => x.value),
      consentRgpd: true, consentPartenaires: $('#consent-partenaires').checked, site: $('#site').value, tDebut,
      turnstile: (document.querySelector('[name="cf-turnstile-response"]') || {}).value
    };
    const b = $('#envoyer-coordonnees'); b.disabled = true; b.textContent = 'Envoi des codes…';
    const r = await API.creerLead(corps);
    b.disabled = false; b.textContent = 'Recevoir mes codes';
    if (!r.ok) {
      Object.entries(r.data.champs || {}).forEach(([n, m]) => n === 'consentRgpd' ? (champ('consentRgpd').querySelector('.msg').textContent = m) : erreurChamp(n, m));
      if (r.data.suggestion) {
        const m = champ('email').querySelector('.msg');
        m.innerHTML = `${esc(r.data.champs.email)} <button type="button" class="lien-discret" id="corriger-email">Corriger</button>`;
        $('#corriger-email').onclick = () => { $('#email').value = r.data.suggestion; erreurChamp('email', ''); };
      }
      if (!r.data.champs) { err.textContent = r.data.erreur || 'Envoi impossible. Réessayez dans un instant.'; err.hidden = false; }
      return;
    }
    lead = { id: r.data.leadId, email: false, sms: false, complet: false };
    if (window.mesure) window.mesure('contact', { formulaire: 'etude_rappel' });
    $('#cible-email').textContent = r.data.emailMasque;
    $('#cible-tel').textContent = r.data.telAffichage || r.data.telMasque;
    if (r.data.codesDemo) { $('#demo-code').hidden = false; $('#demo-code').textContent = `Démonstration : aucun message n'est envoyé. Code e-mail ${r.data.codesDemo.email}, code SMS ${r.data.codesDemo.sms}.`; }
    ['#code-email', '#code-sms'].forEach(id => { $(id).classList.remove('ok'); $(id).querySelector('.etat').textContent = ''; $(id).querySelector('.msg').textContent = ''; $(id).querySelector('input').value = ''; $(id).querySelector('input').disabled = false; });
    etape(3);
  });

  async function verifier(canal, input) {
    const bloc = input.closest('.code');
    const v = input.value.replace(/\D/g, '');
    input.value = v;
    if (v.length !== 6 || !lead) return;
    input.disabled = true; bloc.querySelector('.etat').textContent = 'Vérification…';
    const r = await API.verifier(lead.id, canal, v);
    if (!r.ok) { input.disabled = false; bloc.querySelector('.etat').textContent = ''; bloc.querySelector('.msg').textContent = r.data.erreur || 'Code incorrect.'; input.select(); return; }
    bloc.querySelector('.msg').textContent = '';
    bloc.classList.add('ok'); bloc.querySelector('.etat').textContent = canal === 'sms' ? 'Mobile vérifié' : 'E-mail vérifié';
    Object.assign(lead, { email: r.data.email, sms: r.data.sms, complet: r.data.complet, etude: r.data.etude });
    if (r.data.complet) {
      const cr = $('#creneau');
      $('#conf-titre').textContent = `C'est noté, ${$('#prenom').value.trim()}.`;
      $('#conf-texte').textContent = `Un conseiller vous appellera ${cr.value === 'indifferent' ? 'très rapidement' : cr.options[cr.selectedIndex].text.toLowerCase()} au ${$('#telephone').value}. Votre étude détaillée est déjà prête.`;
      $('#conf-etude').href = r.data.etude || '#';
      setTimeout(() => etape(4), 500);
    } else {
      const autre = canal === 'sms' ? '#code-e' : '#code-s';
      if (!$(autre).disabled) $(autre).focus();
    }
  }
  $('#code-e').addEventListener('input', e => verifier('email', e.target));
  $('#code-s').addEventListener('input', e => verifier('sms', e.target));
  $('#etape-3').addEventListener('submit', e => e.preventDefault());
  document.querySelectorAll('[data-renvoyer]').forEach(b => b.addEventListener('click', async () => {
    if (!lead) return;
    const canal = b.dataset.renvoyer, bloc = b.closest('.code');
    b.disabled = true;
    const r = await API.renvoyer(lead.id, canal);
    bloc.querySelector('.msg').textContent = r.ok ? '' : (r.data.erreur || 'Envoi impossible.');
    bloc.querySelector('.etat').textContent = r.ok ? 'Nouveau code envoyé' : '';
    let reste = r.ok ? 60 : (r.data.attente || 5);
    const t0 = b.textContent;
    const tic = setInterval(() => { reste--; b.textContent = reste > 0 ? `Renvoyer dans ${reste} s` : t0; if (reste <= 0) { clearInterval(tic); b.disabled = false; } }, 1000);
  }));
})();
