/* Tout le neuf : outils communs aux pages (offre des promoteurs, lieux, formats). window.TN est préparé par build.js. */
(function () {
  'use strict';
  const TN = window.TN;
  const nb = n => Math.round(n).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
  const U = TN.u = {
    $: s => document.querySelector(s),
    $$: s => [...document.querySelectorAll(s)],
    nb,
    eur: n => nb(n) + '\u00a0€',
    pct: n => String(Math.round(n * 10) / 10).replace('.', ',') + '\u00a0%',
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    nombre: v => { const n = Number(String(v ?? '').replace(/[^\d,.]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; },
    norm: s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bst\b/g, 'saint').replace(/[^a-z0-9]+/g, ' ').trim()
  };

  const lire = chemin => fetch(TN.API + chemin, { headers: { accept: 'application/json' } }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });

  function typoDe(l) {
    const t = String(l.typologie || '').toUpperCase();
    const p = l.pieces != null ? +l.pieces : /STUDIO/.test(t) ? 1 : +((t.match(/T\s*(\d)/) || [])[1]) || null;
    return p ? Math.min(5, Math.max(1, p)) : null;
  }
  // offre compacte de l'API (/api/rp/offre) dépliée en objets
  function deplier(o) {
    const promoteurs = o.promoteurs || {};
    const progs = (o.programmes || []).map((p, i) => ({ i, nom: p[0], promoteurId: p[1], promoteur: promoteurs[p[1]] || '', ville: p[2], cp: p[3], dep: p[4], zone: p[5], lat: p[6], lng: p[7], image: p[8] || null, livraison: p[9], accession: !!p[10], url: p[11] }));
    const lots = [];
    for (const l of o.lots || []) {
      const p = progs[l[1]];
      if (!p || !(+l[6] > 0)) continue;
      const lot = { id: l[0], p, typologie: l[2], pieces: l[3], surface: +l[4] || null, etage: l[5], prix: +l[6], tva: +l[7] || null, prixReduit: +l[8] || null, tvaReduite: +l[9] || null, occupant: !!l[10], url: l[11], annexes: l[12] || null, maison: !!l[13] };
      lot.nbPieces = typoDe(lot);
      lots.push(lot);
    }
    return { maj: o.maj, progs, lots };
  }
  TN.offre = async () => {
    try { return deplier(await lire('/api/rp/offre')); }
    catch (e) { if (TN.DEMO) { TN.DEMO_ACTIF = true; return deplier(TN.DEMO); } throw e; }
  };
  TN.parametres = async () => {
    try { const r = await lire('/api/rp/parametres'); return TN.F.normaliserParametres(r.parametres || {}); }
    catch (e) { return TN.F.normaliserParametres({}); }
  };

  /* ---------- lieux : communes et départements présents dans l'offre ---------- */
  TN.lieux = function (offre) {
    const lieux = new Map(), communes = new Map(), deps = new Set();
    for (const p of offre.progs) {
      if (!p.ville) continue;
      const k = U.norm(p.ville) + '|' + (p.dep || '');
      const c = communes.get(k) || { type: 'commune', ville: p.ville, dep: p.dep, zone: p.zone, lat: 0, lng: 0, n: 0 };
      if (p.lat != null && p.lng != null) { c.lat += +p.lat; c.lng += +p.lng; c.n++; }
      if (!c.zone && p.zone) c.zone = p.zone;
      communes.set(k, c);
      if (p.dep) deps.add(p.dep);
    }
    for (const c of communes.values()) {
      if (c.n) { c.lat /= c.n; c.lng /= c.n; } else { c.lat = c.lng = null; }
      lieux.set(`${c.ville}${c.dep ? ` (${c.dep})` : ''}`, c);
    }
    for (const d of deps) lieux.set(`${TN.DEP[d] || 'Département'} (${d})`, { type: 'dep', code: d });
    return lieux;
  };
  TN.trouverLieu = function (lieux, texte) {
    const t = String(texte || '').trim();
    if (!t) return null;
    if (lieux.has(t)) return lieux.get(t);
    const n = U.norm(t), code = t.toUpperCase().replace(/\s/g, '');
    if (/^(\d{2,3}|2A|2B)$/.test(code)) for (const v of lieux.values()) if (v.type === 'dep' && v.code === code) return v;
    let trouve = null;
    for (const [k, v] of lieux) { const nk = U.norm(k); if (nk === n || nk.startsWith(n + ' ')) return v; if (!trouve && nk.startsWith(n)) trouve = v; }
    return trouve;
  };
  const km = (a, b, c, d) => { const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  TN.dansLieu = function (p, lieu, rayon) {
    if (!lieu) return true;
    if (lieu.type === 'dep') return p.dep === lieu.code;
    if (rayon > 0 && lieu.lat != null && p.lat != null) return km(lieu.lat, lieu.lng, +p.lat, +p.lng) <= rayon;
    return U.norm(p.ville) === U.norm(lieu.ville) && p.dep === lieu.dep;
  };
  TN.datalist = (el, lieux) => { el.innerHTML = [...lieux.keys()].sort((a, b) => a.localeCompare(b, 'fr')).map(k => `<option value="${U.esc(k)}"></option>`).join(''); };
})();
