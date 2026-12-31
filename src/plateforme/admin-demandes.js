'use strict';
/* Page d'administration « Demandes des sites satellites » (servie par la fonction admin, à /admin/demandes) */

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Demandes des sites satellites · Jeanbrun Relance</title>
<link rel="stylesheet" href="/assets/style.css">
<style>
  table.t { width: 100%; border-collapse: collapse; background: #fff; font-size: 14px; margin: 14px 0 24px; }
  .t th, .t td { padding: 8px 10px; border-bottom: 1px solid var(--trait); text-align: left; white-space: nowrap; }
  .t th { font-size: 12.5px; color: var(--gris); }
  .t tr[data-id] { cursor: pointer; } .t tr[data-id]:hover td { background: var(--ciel-2); }
  .ok { color: var(--vert); font-weight: 700; } .attente { color: var(--gris); }
  .barre { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; margin: 12px 0; }
  pre#detail { white-space: pre-wrap; background: #fff; border: 1px solid var(--trait); padding: 14px; border-radius: 6px; font-size: 13.5px; }
  .defile { overflow-x: auto; }
</style>
</head>
<body>
<header class="conteneur entete" style="padding:18px 0"><a href="/admin" style="font-weight:800;color:var(--marine);text-decoration:none">Jeanbrun Relance · administration</a><nav><a href="/admin/clics">Clics vers les promoteurs</a><a href="/admin/rp">Résidence principale</a><a href="/admin/demandes.csv">Exporter les demandes vérifiées (CSV)</a></nav></header>
<main class="conteneur page">
  <h1>Demandes des sites satellites</h1>
  <p style="color:var(--gris);max-width:760px">Demandes de rappel du Prêt immobilier en clair et de Tout le neuf. Une demande est « vérifiée » quand le visiteur a saisi les deux codes reçus par e-mail et par SMS : elle vous est alors envoyée par e-mail. Les demandes non vérifiées sont supprimées après 30 jours. Cliquez sur une ligne pour voir le détail.</p>
  <div class="barre"><label>Site <select id="site"><option value="">Tous</option></select></label><label><input type="checkbox" id="verifiees" checked> Vérifiées seulement</label><span id="compte"></span></div>
  <div class="defile"><table class="t" id="liste"></table></div>
  <pre id="detail" hidden></pre>
</main>
<script src="/admin/demandes.js"></script>
</body>
</html>
`;

const js = `(function () {
  var tout = [];
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var eur = function (n) { return n ? Math.round(n).toLocaleString('fr-FR') + ' €' : ''; };
  function afficher() {
    var site = document.getElementById('site').value, v = document.getElementById('verifiees').checked;
    var l = tout.filter(function (d) { return (!site || d.site === site) && (!v || d.statut !== 'a_verifier'); });
    document.getElementById('compte').textContent = l.length + ' demande' + (l.length > 1 ? 's' : '');
    document.getElementById('liste').innerHTML = '<thead><tr><th>Date</th><th>Site</th><th>Statut</th><th>Nom</th><th>Téléphone</th><th>E-mail</th><th>Projet</th><th>Prix</th><th>Partenaires</th></tr></thead><tbody>' +
      l.map(function (d) { return '<tr data-id="' + esc(d.id) + '"><td>' + new Date(d.creeLe).toLocaleString('fr-FR') + '</td><td>' + esc(d.site) + '</td><td class="' + (d.statut === 'a_verifier' ? 'attente' : 'ok') + '">' + (d.statut === 'a_verifier' ? 'Non vérifiée' : 'Vérifiée') + '</td><td>' + esc(d.prenom + ' ' + d.nom) + '</td><td>' + esc(d.telephone) + '</td><td>' + esc(d.email) + '</td><td>' + esc(d.usage) + '</td><td>' + eur(d.prix) + '</td><td>' + (d.partenaires ? 'oui' : 'non') + '</td></tr>'; }).join('') + '</tbody>';
  }
  fetch('/admin/api/demandes').then(function (r) { return r.json(); }).then(function (l) {
    tout = l;
    var sites = Array.from(new Set(l.map(function (d) { return d.site; })));
    document.getElementById('site').insertAdjacentHTML('beforeend', sites.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join(''));
    afficher();
  });
  document.getElementById('site').addEventListener('change', afficher);
  document.getElementById('verifiees').addEventListener('change', afficher);
  document.getElementById('liste').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-id]'); if (!tr) return;
    fetch('/admin/api/demandes/' + encodeURIComponent(tr.dataset.id)).then(function (r) { return r.text(); }).then(function (t) { var p = document.getElementById('detail'); p.textContent = t; p.hidden = false; p.scrollIntoView({ behavior: 'smooth' }); });
  });
})();
`;

module.exports = { html, js };
