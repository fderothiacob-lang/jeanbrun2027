/* Meublé ou nu : formulaire, calcul (window.MN.C) et rendu des résultats */
{
  const C = window.MN.C;
  const $ = id => document.getElementById(id);
  const NF0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  const NF1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
  const nb = x => NF0.format(Math.round(x || 0)).replace(/\u202f/g, '\u00a0').replace('-', '−');
  const eur = x => nb(x) + '\u00a0€';
  const eurS = x => (x > 0 ? '+' : '') + eur(x);
  const pct = x => (x == null ? '–' : NF1.format(Math.round(x * 1000) / 10).replace('-', '−') + '\u00a0%');
  const CLE = 'meuble-ou-nu-v1';
  const ENTIERS = ['revenus', 'imposable', 'prix', 'surface', 'travaux', 'mobilier', 'loyerNu', 'loyerMeuble', 'apport', 'duree', 'taxeFonciere', 'charges', 'compta', 'cfe', 'entretienMobilier'];
  const DECIMAUX = ['vacanceNu', 'vacanceMeuble', 'taux', 'assurance', 'gestionNu', 'gestionMeuble', 'terrain', 'indexation', 'valorisation'];
  const LISTES = ['zone', 'regimeNu', 'regimeMeuble'];
  const D = C.DEFAUT;
  const lireNombre = v => { const n = parseFloat(String(v).replace(/\s|\u00a0|\u202f/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

  /* ---------- Formulaire ---------- */
  function ecrire(s) {
    ENTIERS.forEach(k => { $(k).value = k === 'imposable' && !s[k] ? '' : nb(s[k]); });
    DECIMAUX.forEach(k => { $(k).value = NF1.format(s[k]); });
    LISTES.forEach(k => { $(k).value = s[k]; });
    $('enfants').value = String(s.enfants);
    $(s.couple ? 'couple-oui' : 'couple-non').checked = true;
    $(s.typeBien === 'ancien' ? 'type-ancien' : 'type-neuf').checked = true;
    $('detention').value = s.detention; $('detention-v').value = s.detention;
  }
  function lire() {
    const s = {};
    ENTIERS.forEach(k => { s[k] = lireNombre($(k).value); });
    DECIMAUX.forEach(k => { s[k] = lireNombre($(k).value); });
    LISTES.forEach(k => { s[k] = $(k).value; });
    s.enfants = lireNombre($('enfants').value);
    s.couple = $('couple-oui').checked;
    s.typeBien = $('type-ancien').checked ? 'ancien' : 'neuf';
    s.detention = +$('detention').value;
    return s;
  }
  function memo(s) { try { localStorage.setItem(CLE, JSON.stringify(s)); } catch { /* stockage indisponible */ } }
  function souvenir() { try { return JSON.parse(localStorage.getItem(CLE) || 'null'); } catch { return null; } }

  const f = $('f');
  ENTIERS.forEach(k => {
    const el = $(k);
    el.addEventListener('input', () => {
      const fin = el.value.length - (el.selectionStart ?? el.value.length);
      const n = el.value.replace(/[^\d]/g, '').slice(0, 9);
      el.value = n ? nb(+n) : '';
      try { el.setSelectionRange(el.value.length - fin, el.value.length - fin); } catch { /* champ non sélectionnable */ }
    });
  });
  document.querySelectorAll('.compteur button').forEach(b => b.addEventListener('click', () => {
    $('enfants').value = String(Math.max(0, Math.min(10, lireNombre($('enfants').value) + +b.dataset.pas)));
    planifier();
  }));
  $('detention').addEventListener('input', () => { $('detention-v').value = $('detention').value; });
  f.addEventListener('input', planifier);
  f.addEventListener('change', planifier);
  f.addEventListener('submit', e => e.preventDefault());
  $('exemple').addEventListener('click', () => { ecrire(D); try { localStorage.removeItem(CLE); } catch { /* rien */ } calculer(); });

  let minuteur = 0;
  function planifier() { clearTimeout(minuteur); minuteur = setTimeout(calculer, 120); }

  /* ---------- Rendu ---------- */
  let dernier = null, onglet = 'nu';
  const NOMS = { nu: 'location nue', lmnp: 'meublé', jeanbrun: 'Jeanbrun Relance' };

  function calculer() {
    const s = lire();
    $('champ-travaux').classList.toggle('cache', s.typeBien !== 'ancien');
    const c = C.comparer(s);
    dernier = c;
    memo(s);
    const exemple = JSON.stringify(C.normaliser(s)) === JSON.stringify(C.normaliser(D));
    $('exemple-note').textContent = exemple ? 'Chiffres d\'exemple : remplacez-les par les vôtres.' : '';
    rendreVerdict(c); rendreBarres(c); rendreSynthese(c); rendreEffet2027(c); dessiner(); rendreJB(c); rendreAnnees();
  }

  function rendreVerdict(c) {
    const a = c.nu.enrichissement, b = c.lmnp.enrichissement, d = Math.abs(a - b);
    const gagnant = a >= b ? '<span class="nu">la location nue</span>' : '<span class="meu">le meublé</span>';
    $('verdict').innerHTML = d < 500
      ? `Sur ${c.n} ans, location nue et meublé se valent à moins de 500 € près.`
      : `Sur ${c.n} ans, ${gagnant} vous enrichit de ${eur(d)} de plus.`;
    const tmi = Math.round(c.profil.tmi * 100);
    $('sous').textContent = `Taux marginal d'imposition du foyer : ${tmi} %. Régimes retenus : ${c.nu.libelle.replace('Location nue, ', '')} pour le nu, ${c.lmnp.libelle.replace('LMNP, ', '')} pour le meublé.`;
  }

  function rendreBarres(c) {
    const items = [
      ['nu', 'Location nue', c.nu.libelle.replace('Location nue, ', ''), c.nu.enrichissement],
      ['meu', 'Meublé (LMNP)', c.lmnp.libelle.replace('LMNP, ', ''), c.lmnp.enrichissement],
      ['jb', 'Jeanbrun Relance', `neuf, loyer plafonné, sur ${c.nJeanbrun} ans`, c.jeanbrun.enrichissement]
    ];
    const max = Math.max(1, ...items.map(x => Math.abs(x[3])));
    $('barres').innerHTML = items.map(([k, nom, sous, v]) => `<div class="barre ${k}"><span class="nom">${nom}<small>${sous}</small></span><span class="val">${eur(v)}</span><span class="piste"><i style="${v >= 0 ? 'left:0' : 'right:0'};width:${Math.max(0.5, Math.abs(v) / max * 100).toFixed(1)}%"></i></span></div>`).join('')
      + `<p class="note-ex">Enrichissement net : ce qui vous reste à la revente, moins votre apport et tous vos efforts d'épargne.</p>`;
  }

  function rendreSynthese(c) {
    const col = [c.nu, c.lmnp, c.jeanbrun];
    const ligne = (titre, fn) => `<tr><td>${titre}</td>${col.map(x => `<td>${fn(x)}</td>`).join('')}</tr>`;
    $('synthese').querySelector('tbody').innerHTML = [
      ligne('Loyer de départ, par mois', x => `${eur(x.loyer)}${x.plafond ? `<small class="garder">plafond ${eur(x.plafond)}</small>` : ''}`),
      ligne('Effort d\'épargne moyen, par mois', x => eur(x.effortMensuel)),
      ligne(`Impôts sur les loyers, sur ${c.n} ans`, x => `${eurS(x.impots)}${x.impots < 0 ? '<small class="garder">économie</small>' : ''}`),
      ligne('Impôt de plus-value', x => `${eur(x.impotPV)}${x.amortissementsReintegres > 0 ? `<small>dont ${eur(x.amortissementsReintegres)} d'amortissements réintégrés</small>` : ''}`),
      ligne('Rendement annuel de l\'apport et des efforts', x => pct(x.tri))
    ].join('');
  }

  function rendreEffet2027(c) {
    const el = $('effet2027');
    if (!c.lmnpAvant) { el.textContent = c.lmnp.mode === 'lmnp-micro' ? 'Au micro-BIC, le meublé n\'est pas touché par le plafonnement de l\'amortissement de la loi de finances 2027.' : ''; return; }
    const d = c.lmnpAvant.enrichissement - c.lmnp.enrichissement;
    el.textContent = Math.abs(d) < 50
      ? `Avec vos chiffres, le plafonnement de l'amortissement par la loi de finances 2027 ne change rien : l'amortissement déductible (${eur(c.lmnp.amortissementAnnuel)} par an au plus) dépasse déjà ce que les loyers permettent de déduire.`
      : `La loi de finances 2027 coûte ${eur(d)} au meublé sur ${c.n} ans : amortissement des locaux limité à 2,5 % par an (${eur(c.lmnp.amortissementLocaux)} au lieu de ${eur(c.lmnpAvant.amortissementLocaux)}) et amortissement non déduit perdu.`;
  }

  /* Courbes : enrichissement net selon l'année de revente */
  const svg = $('courbe');
  function dessiner() {
    if (!dernier) return;
    const c = dernier, W = svg.clientWidth || 600, Hh = svg.clientHeight || 280;
    const series = [['nu', 'Nu', c.courbes.nu, 1], ['meu', 'Meublé', c.courbes.lmnp, 1], ['jb', 'Jeanbrun', c.courbes.jeanbrun, 9]];
    const vals = series.flatMap(([, , v, de]) => v.slice(de - 1)).concat(0);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pas = [1000, 2000, 5000, 10000, 20000, 25000, 50000, 100000, 200000].find(p => (hi - lo) / p <= 5) || 500000;
    lo = Math.floor(lo / pas) * pas; hi = Math.ceil(hi / pas) * pas; if (hi === lo) hi = lo + pas;
    const g = { l: 64, r: 86, t: 12, b: 30 };
    const x = a => g.l + (a - 1) / 29 * (W - g.l - g.r), y = v => g.t + (hi - v) / (hi - lo) * (Hh - g.t - g.b);
    let h = '';
    for (let v = lo; v <= hi + 1; v += pas) h += `<line x1="${g.l}" x2="${W - g.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--rule)" ${v === 0 ? 'stroke-width="1.6" stroke="var(--ink2)"' : ''}/><text x="${g.l - 8}" y="${y(v) + 4}" text-anchor="end">${nb(v / 1000)} k€</text>`;
    const etroit = W < 560;
    for (const a of etroit ? [1, 10, 20, 30] : [1, 5, 10, 15, 20, 25, 30]) h += `<text x="${x(a)}" y="${Hh - 8}" text-anchor="middle">${a}${etroit && a < 30 ? '' : a > 1 ? ' ans' : ' an'}</text>`;
    h += `<line x1="${x(c.n)}" x2="${x(c.n)}" y1="${g.t}" y2="${Hh - g.b}" stroke="var(--ink)" stroke-dasharray="3 4"/>`;
    const fins = [];
    for (const [k, nom, v, de] of series) {
      const pts = v.map((val, i) => [i + 1, val]).filter(([a]) => a >= de);
      h += `<polyline fill="none" stroke="var(--${k})" stroke-width="2.6" stroke-linejoin="round" points="${pts.map(([a, val]) => `${x(a).toFixed(1)},${y(val).toFixed(1)}`).join(' ')}"/>`;
      const sel = v[c.n - 1];
      if (c.n >= de) h += `<circle cx="${x(c.n)}" cy="${y(sel)}" r="4.5" fill="var(--${k})" stroke="var(--bg)" stroke-width="2"/>`;
      fins.push({ k, nom, y: y(v[29]) });
    }
    fins.sort((a, b) => a.y - b.y);
    for (let i = 1; i < fins.length; i++) if (fins[i].y - fins[i - 1].y < 16) fins[i].y = fins[i - 1].y + 16;
    for (const e of fins) h += `<text class="lab" x="${W - g.r + 8}" y="${e.y + 4}" style="fill:${e.k === 'jb' ? 'var(--marine)' : `var(--${e.k})`}">${e.nom}</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${Hh}`);
    svg.innerHTML = h;
    svg.setAttribute('aria-label', `Enrichissement net si l'on revend après 1 à 30 ans. À ${c.n} ans : nu ${eur(c.courbes.nu[c.n - 1])}, meublé ${eur(c.courbes.lmnp[c.n - 1])}, Jeanbrun ${c.n >= 9 ? eur(c.courbes.jeanbrun[c.n - 1]) : 'non applicable avant 9 ans'}.`);
  }
  const ro = new ResizeObserver(dessiner); ro.observe(svg);
  const vu = new IntersectionObserver(e => { $('mini').classList.toggle('cache', e.some(x => x.isIntersecting)); }, { threshold: 0 });
  vu.observe($('barres'));

  /* Jeanbrun Relance : projection et lien vers le site */
  function rendreJB(c) {
    const j = c.jeanbrun, s = c.saisie;
    const meilleur = c.nu.enrichissement >= c.lmnp.enrichissement ? c.nu : c.lmnp;
    const ecart = j.enrichissement - meilleur.enrichissement;
    $('jb-texte').textContent = `Un logement neuf de ${eur(s.prix)} (TVA à 10 % comprise) en zone ${s.zone === 'Abis' ? 'A bis' : s.zone}, loué nu ${eur(j.loyer)} par mois, au plus bas du loyer saisi et du plafond, avec le même apport et le même crédit, sur ${c.nJeanbrun} ans${c.nJeanbrun > c.n ? ' (durée minimale de l\'engagement)' : ''}.`;
    $('jb-chiffres').innerHTML = [
      ['Effort d\'épargne', eur(j.effortMensuel), 'par mois en moyenne'],
      ['Économie d\'impôt', eur(Math.max(0, -j.impots)), `sur ${j.n} ans, avec ${eur(j.amortissementAnnuel)} d'amortissement par an`],
      ['Enrichissement net', eur(j.enrichissement), `à la revente après ${j.n} ans`, true],
      ['Par rapport au ' + (meilleur === c.nu ? 'nu' : 'meublé'), eurS(ecart), ecart >= 0 ? 'en faveur du Jeanbrun' : 'en faveur du ' + (meilleur === c.nu ? 'nu' : 'meublé'), ecart >= 0]
    ].map(([dt, dd, sm, or]) => `<div><dt>${dt}</dt><dd${or ? ' class="or"' : ''}>${dd}<small>${sm}</small></dd></div>`).join('');
    const effort = Math.max(50, Math.min(490, Math.ceil(Math.max(0, j.effortMensuel) / 10) * 10));
    const q = new URLSearchParams({ revenus: Math.round(s.revenus), couple: s.couple ? '1' : '0', enfants: s.enfants, apport: Math.round(s.apport), effort, lancer: '1', utm_source: 'meuble-ou-nu', utm_medium: 'satellite', utm_campaign: 'comparateur-lmnp', utm_content: 'projection-jeanbrun' });
    if (s.imposable > 0) q.set('imposable', Math.round(s.imposable));
    $('cta').href = `https://www.jeanbrun-relance.fr/?${q}#recherche`;
    $('cta').textContent = 'Voir nos propositions d\'appartements neufs à partir de 50\u00a0€ par mois';
    // bas de page : toute la sélection, du plus petit au plus grand effort, avec le profil saisi
    const qb = new URLSearchParams(q); qb.set('effort', '490'); qb.set('utm_content', 'bas-de-page');
    $('cta-bas').href = `https://www.jeanbrun-relance.fr/?${qb}#recherche`;
    $('jb-conditions').innerHTML = `Recherche lancée sur jeanbrun-relance.fr avec vos revenus, votre foyer et votre apport, parmi les appartements neufs collectés tous les trois jours chez les promoteurs. Conditions : loyer plafonné, locataire sous plafond de ressources, 9 ans de location.`;
    $('mini').innerHTML = `<span>À ${c.n} ans :</span><b class="nu">Nu ${eur(c.nu.enrichissement)}</b><b class="meu">Meublé ${eur(c.lmnp.enrichissement)}</b><b class="jb">Jeanbrun ${eur(j.enrichissement)}</b>`;
  }

  /* Tableau année par année */
  document.querySelectorAll('#onglets button').forEach(b => b.addEventListener('click', () => {
    onglet = b.dataset.k;
    document.querySelectorAll('#onglets button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    rendreAnnees();
  }));
  function rendreAnnees() {
    if (!dernier) return;
    const r = dernier[onglet];
    const tot = k => r.annees.reduce((a, x) => a + x[k], 0);
    const cl = v => (v < -0.5 ? ' class="neg"' : '');
    $('annees').innerHTML = `<caption class="cache">${r.libelle}</caption><thead><tr><th scope="col">Année</th><th scope="col">Loyers</th><th scope="col">Charges</th><th scope="col">Crédit et assurance</th><th scope="col">Dont intérêts</th><th scope="col">${onglet === 'nu' ? 'Déficit imputé' : 'Amortissement déduit'}</th><th scope="col">Impôt en plus</th><th scope="col">Trésorerie</th></tr></thead><tbody>`
      + r.annees.map(a => `<tr><td>${a.y}</td><td>${nb(a.recettes)}</td><td>${nb(a.charges)}</td><td>${nb(a.credit)}</td><td>${nb(a.interets)}</td><td>${nb(onglet === 'nu' ? a.imputable : a.amort)}</td><td${cl(-a.impot)}>${nb(a.impot)}</td><td${cl(a.tresorerie)}>${nb(a.tresorerie)}</td></tr>`).join('')
      + `</tbody><tfoot><tr><td>Total</td><td>${nb(tot('recettes'))}</td><td>${nb(tot('charges'))}</td><td>${nb(tot('credit'))}</td><td>${nb(tot('interets'))}</td><td>${nb(onglet === 'nu' ? tot('imputable') : tot('amort'))}</td><td>${nb(tot('impot'))}</td><td>${nb(tot('tresorerie'))}</td></tr><tr><td colspan="8" style="text-align:left;font-weight:400;color:var(--ink2)">${r.libelle}. Revente après ${r.n} ans : ${eur(r.cession)}, capital restant dû ${eur(r.crd)}, impôt de plus-value ${eur(r.impotPV)}. Montants en euros.</td></tr></tfoot>`;
  }

  /* ---------- Démarrage ---------- */
  ecrire({ ...D, ...(souvenir() || {}) });
  calculer();
}
