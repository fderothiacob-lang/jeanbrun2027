'use strict';
/* Page d'administration « Clics vers les promoteurs » (servie par la fonction admin, à /admin/clics) */

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Clics vers les promoteurs · Jeanbrun Relance</title>
<link rel="stylesheet" href="/assets/style.css">
<style>
  .kpi { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; margin: 18px 0 8px; }
  .kpi div { background: #fff; border: 1px solid var(--trait); border-radius: 6px; padding: 14px 16px; }
  .kpi div.principal { border-color: var(--marine); box-shadow: inset 0 0 0 1px var(--marine); }
  .kpi b { display: block; font: 700 28px/1.1 var(--police); color: var(--texte); }
  .kpi span { font-size: 13.5px; color: var(--gris); }
  .note { font-size: 13.5px; color: var(--gris); margin: 0 0 28px; max-width: 900px; }
  table.t { width: 100%; border-collapse: collapse; background: #fff; font-size: 14px; margin-bottom: 30px; }
  .t th, .t td { padding: 8px 10px; border-bottom: 1px solid var(--trait); text-align: left; white-space: nowrap; }
  .t th { font-size: 12.5px; color: var(--gris); }
  .t td.n, .t th.n { text-align: right; font-variant-numeric: tabular-nums; }
  .t tfoot td { font-weight: 700; border-top: 2px solid var(--trait); }
  .barre { display: flex; gap: 12px; align-items: end; flex-wrap: wrap; margin: 6px 0 14px; }
  .barre label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 600; color: var(--texte-2); }
  .barre input, .barre select { font: inherit; font-size: 14.5px; padding: 8px 10px; border: 1px solid var(--trait); border-radius: 6px; background: #fff; }
  .raccourcis { display: flex; gap: 6px; flex-wrap: wrap; }
  .raccourcis button { font: inherit; font-size: 13.5px; padding: 7px 11px; border: 1px solid var(--trait); border-radius: 999px; background: #fff; cursor: pointer; color: var(--texte-2); }
  .raccourcis button[aria-pressed="true"] { border-color: var(--marine); color: var(--marine); font-weight: 700; }
  .jauge { display: inline-block; height: 8px; border-radius: 4px; background: var(--marine); vertical-align: middle; min-width: 2px; }
  .exports { display: flex; gap: 10px; flex-wrap: wrap; margin: 0 0 26px; }
  .vide { background: #fff; border: 1px dashed var(--trait); border-radius: 6px; padding: 18px; color: var(--gris); }
  @media (max-width: 800px) { .kpi { grid-template-columns: repeat(2, minmax(0, 1fr)); } .defile { overflow-x: auto; } }
</style>
</head>
<body>
<header class="conteneur entete" style="padding:18px 0"><a href="/admin" style="font-weight:800;color:var(--marine);text-decoration:none">Jeanbrun Relance · administration</a><nav><a href="/admin">Tableau de bord</a><a href="/admin/leads.csv">Exporter les demandes (CSV)</a></nav></header>
<main class="conteneur page">
  <h1>Clics vers les promoteurs</h1>
  <form class="barre" id="filtres">
    <label>Du <input type="date" id="du" required></label>
    <label>Au <input type="date" id="au" required></label>
    <label>Promoteur <select id="promoteur"><option value="">Tous les promoteurs</option></select></label>
    <div class="raccourcis" role="group" aria-label="Périodes">
      <button type="button" data-periode="mois">Ce mois-ci</button>
      <button type="button" data-periode="mois-1">Mois dernier</button>
      <button type="button" data-periode="30">30 derniers jours</button>
      <button type="button" data-periode="annee">Depuis le 1er janvier</button>
    </div>
    <button class="bouton petit" type="submit">Afficher</button>
  </form>
  <div class="kpi" id="kpi"></div>
  <p class="note" id="note"></p>
  <div class="exports">
    <a class="bouton secondaire petit" id="csv-recap" href="#">Exporter le récapitulatif (CSV)</a>
    <a class="bouton secondaire petit" id="csv-detail" href="#">Exporter le détail des clics (CSV)</a>
  </div>
  <h2>Par promoteur</h2>
  <div class="defile"><table class="t" id="t-promoteurs"></table></div>
  <h2 id="titre-periode">Par jour</h2>
  <div class="defile"><table class="t" id="t-periode"></table></div>
  <h2>Par programme</h2>
  <div class="defile"><table class="t" id="t-programmes"></table></div>
</main>
<script src="/admin/clics.js"></script>
</body>
</html>`;

const js = `(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NF = new Intl.NumberFormat('fr-FR');
  const n = x => NF.format(x || 0);
  const jourFr = j => j ? new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR') : '–';
  const iso = d => d.toISOString().slice(0, 10);
  const params = () => new URLSearchParams({ du: $('#du').value, au: $('#au').value, ...($('#promoteur').value ? { promoteur: $('#promoteur').value } : {}) });

  function periode(code) {
    const auj = new Date(), a = auj.getUTCFullYear(), m = auj.getUTCMonth();
    if (code === 'mois') return [new Date(Date.UTC(a, m, 1)), auj];
    if (code === 'mois-1') return [new Date(Date.UTC(a, m - 1, 1)), new Date(Date.UTC(a, m, 0))];
    if (code === '30') return [new Date(auj.getTime() - 29 * 864e5), auj];
    return [new Date(Date.UTC(a, 0, 1)), auj];
  }
  function choisirPeriode(code) {
    const [d, f] = periode(code);
    $('#du').value = iso(d); $('#au').value = iso(f);
    document.querySelectorAll('[data-periode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.periode === code)));
  }

  async function charger() {
    const r = await fetch('/admin/api/clics?' + params());
    const s = await r.json();
    if (!r.ok) { $('#note').textContent = s.erreur || 'Chargement impossible.'; return; }
    if (!$('#promoteur').dataset.rempli) {
      $('#promoteur').insertAdjacentHTML('beforeend', s.promoteurs.map(p => \`<option value="\${esc(p.id)}">\${esc(p.nom)}</option>\`).join(''));
      $('#promoteur').dataset.rempli = '1';
      if (s.promoteur) $('#promoteur').value = s.promoteur;
    }
    const t = s.totaux;
    $('#kpi').innerHTML = [
      [t.contacts, 'contacts uniques vers les promoteurs', true], [t.clics, 'clics au total'], [t.visiteurs, 'visiteurs uniques'],
      [t.promoteurs, 'promoteurs concernés'], [t.programmes, 'programmes concernés']
    ].map(([v, l, p]) => \`<div\${p ? ' class="principal"' : ''}><b>\${n(v)}</b><span>\${l}</span></div>\`).join('');
    $('#note').textContent = \`Du \${jourFr(s.du)} au \${jourFr(s.au)}. Un contact unique = un visiteur vers un programme, un jour donné : un visiteur qui clique plusieurs fois sur le même programme dans la journée ne compte qu'une fois. \`
      + (t.robotsEcartes ? \`\${n(t.robotsEcartes)} clics de robots ou de préchargement ont été écartés.\` : 'Les clics des robots sont écartés.');
    const q = params().toString();
    $('#csv-recap').href = '/admin/clics.csv?type=recap&' + q;
    $('#csv-detail').href = '/admin/clics.csv?type=detail&' + q;

    const vide = '<tr><td class="vide">Aucun clic sur cette période.</td></tr>';
    const maxP = Math.max(1, ...s.parPromoteur.map(p => p.contacts));
    $('#t-promoteurs').innerHTML = s.parPromoteur.length ? '<thead><tr><th>Promoteur</th><th class="n">Contacts uniques</th><th></th><th class="n">Clics</th><th class="n">Visiteurs uniques</th><th class="n">Programmes</th><th class="n">Part des contacts</th><th></th></tr></thead><tbody>'
      + s.parPromoteur.map(p => \`<tr><td>\${esc(p.nom)}</td><td class="n">\${n(p.contacts)}</td><td><span class="jauge" style="width:\${Math.round(120 * p.contacts / maxP)}px"></span></td><td class="n">\${n(p.clics)}</td><td class="n">\${n(p.visiteurs)}</td><td class="n">\${n(p.programmes)}</td><td class="n">\${String(p.part).replace('.', ',')} %</td><td>\${s.promoteur ? '' : \`<button class="lien-discret" data-promoteur="\${esc(p.promoteur)}">Détail</button>\`}</td></tr>\`).join('')
      + \`</tbody><tfoot><tr><td>Total</td><td class="n">\${n(t.contacts)}</td><td></td><td class="n">\${n(t.clics)}</td><td class="n">\${n(t.visiteurs)}</td><td class="n">\${n(t.programmes)}</td><td class="n">100 %</td><td></td></tr></tfoot>\` : vide;

    $('#titre-periode').textContent = s.parMois ? 'Par mois' : 'Par jour';
    const maxJ = Math.max(1, ...s.parPeriode.map(j => j.contacts));
    $('#t-periode').innerHTML = s.parPeriode.length ? \`<thead><tr><th>\${s.parMois ? 'Mois' : 'Jour'}</th><th class="n">Contacts uniques</th><th></th><th class="n">Clics</th></tr></thead><tbody>\`
      + s.parPeriode.slice().reverse().map(j => \`<tr><td>\${s.parMois ? esc(new Date(j.periode + '-15T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })) : jourFr(j.periode)}</td><td class="n">\${n(j.contacts)}</td><td><span class="jauge" style="width:\${Math.round(160 * j.contacts / maxJ)}px"></span></td><td class="n">\${n(j.clics)}</td></tr>\`).join('') + '</tbody>' : vide;

    $('#t-programmes').innerHTML = s.parProgramme.length ? '<thead><tr><th>Promoteur</th><th>Programme</th><th>Ville</th><th class="n">Contacts uniques</th><th class="n">Clics</th><th>Dernier clic</th></tr></thead><tbody>'
      + s.parProgramme.slice(0, 200).map(g => \`<tr><td>\${esc(g.nomPromoteur)}</td><td>\${esc(g.nom || '(programme retiré)')}</td><td>\${esc(g.ville || '')}\${g.codePostal ? ' (' + esc(g.codePostal) + ')' : ''}</td><td class="n">\${n(g.contacts)}</td><td class="n">\${n(g.clics)}</td><td>\${g.dernier ? jourFr(g.dernier.slice(0, 10)) : '–'}</td></tr>\`).join('')
      + '</tbody>' + (s.parProgramme.length > 200 ? \`<caption style="caption-side:bottom;text-align:left;padding-top:6px;font-size:13px;color:var(--gris)">200 premiers programmes sur \${n(s.parProgramme.length)} : la liste complète est dans l'export récapitulatif.</caption>\` : '') : vide;
  }

  document.querySelectorAll('[data-periode]').forEach(b => b.addEventListener('click', () => { choisirPeriode(b.dataset.periode); charger(); }));
  ['#du', '#au'].forEach(s => $(s).addEventListener('change', () => document.querySelectorAll('[data-periode]').forEach(b => b.setAttribute('aria-pressed', 'false'))));
  $('#filtres').addEventListener('submit', e => { e.preventDefault(); charger(); });
  $('#promoteur').addEventListener('change', charger);
  $('#t-promoteurs').addEventListener('click', e => { const b = e.target.closest('[data-promoteur]'); if (b) { $('#promoteur').value = b.dataset.promoteur; charger(); } });
  choisirPeriode('mois');
  charger();
})();`;

module.exports = { html, js };
