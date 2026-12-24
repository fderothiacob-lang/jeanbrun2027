'use strict';
/* Page d'administration « Résidence principale » (servie par la fonction admin, à /admin/rp) : paramètres de
   financement du site primo-accession (taux, assurance, cautionnement, prêt Action Logement…) */

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Résidence principale · Jeanbrun Relance</title>
<link rel="stylesheet" href="/assets/style.css">
<style>
  .grille { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; margin: 18px 0 24px; }
  fieldset { background: #fff; border: 1px solid var(--trait); border-radius: 8px; padding: 16px 18px 18px; margin: 0; }
  legend { font-weight: 800; color: var(--marine); padding: 0 6px; }
  .champ { display: grid; grid-template-columns: 1fr 130px; gap: 10px; align-items: center; margin: 10px 0; font-size: 14.5px; }
  .champ span small { display: block; color: var(--gris); font-size: 12.5px; }
  .champ input[type=number] { font: inherit; font-size: 15px; padding: 8px 10px; border: 1px solid var(--trait); border-radius: 6px; text-align: right; width: 100%; box-sizing: border-box; }
  .case { display: flex; gap: 10px; align-items: center; font-weight: 600; margin: 4px 0 8px; }
  .note { font-size: 13.5px; color: var(--gris); max-width: 900px; }
  .exemple { background: #fff; border: 1px solid var(--trait); border-left: 4px solid var(--marine); border-radius: 8px; padding: 14px 18px; margin: 0 0 22px; font-size: 14.5px; }
  .exemple b { font-variant-numeric: tabular-nums; }
  table.bareme { border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  .bareme td, .bareme th { border-bottom: 1px solid var(--trait); padding: 5px 8px; text-align: right; }
  .bareme th:first-child, .bareme td:first-child { text-align: left; }
  .actions { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 28px; }
  #etat { font-size: 14px; }
  @media (max-width: 860px) { .grille { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<header class="conteneur entete" style="padding:18px 0"><a href="/admin" style="font-weight:800;color:var(--marine);text-decoration:none">Jeanbrun Relance · administration</a><nav><a href="/admin">Tableau de bord</a><a href="/admin/clics">Clics vers les promoteurs</a></nav></header>
<main class="conteneur page">
  <h1>Résidence principale · paramètres de financement</h1>
  <p class="note" id="offre">Chargement…</p>
  <form id="f">
    <div class="grille">
      <fieldset><legend>Prêt principal</legend>
        <label class="champ"><span>Taux nominal (% par an)<small>hors assurance</small></span><input type="number" step="0.01" min="0" max="10" name="taux"></label>
        <label class="champ"><span>Durée (ans)<small>25 ans au plus (HCSF), 27 en VEFA avec différé</small></span><input type="number" step="1" min="10" max="27" name="duree"></label>
        <label class="champ"><span>Assurance emprunteur (% par an)<small>du capital emprunté, pour le foyer, sur tous les prêts</small></span><input type="number" step="0.01" min="0" max="1.5" name="assurance"></label>
        <label class="champ"><span>Cautionnement (% des prêts)<small>prêt principal et PTZ, financé dans le plan</small></span><input type="number" step="0.05" min="0" max="3" name="caution"></label>
        <label class="champ"><span>Frais de dossier (€)</span><input type="number" step="50" min="0" max="5000" name="fraisDossier"></label>
        <label class="champ"><span>Frais de notaire, neuf (% du prix)</span><input type="number" step="0.1" min="0" max="10" name="fraisNotaire"></label>
        <label class="champ"><span>Taux d'endettement maximal (%)<small>assurance comprise (HCSF : 35 %)</small></span><input type="number" step="0.5" min="20" max="50" name="endettementMax"></label>
      </fieldset>
      <fieldset><legend>Prêts aidés</legend>
        <label class="case"><input type="checkbox" name="ptz"> Proposer le prêt à taux zéro (PTZ)</label>
        <p class="note" style="margin:0 0 6px">Barème des offres émises depuis le 1er avril 2025, inchangé par la loi de finances pour 2027.</p>
        <div id="bareme"></div>
        <label class="case" style="margin-top:16px"><input type="checkbox" name="al_actif"> Proposer le prêt Action Logement</label>
        <label class="champ"><span>Montant maximal (€)</span><input type="number" step="1000" min="0" max="40000" name="al_montant"></label>
        <label class="champ"><span>Taux (% par an)<small>hors assurance</small></span><input type="number" step="0.05" min="0" max="5" name="al_taux"></label>
        <label class="champ"><span>Durée (ans)</span><input type="number" step="1" min="1" max="25" name="al_duree"></label>
        <label class="champ"><span>Part maximale du coût de l'opération (%)</span><input type="number" step="1" min="0" max="100" name="al_quotite"></label>
      </fieldset>
    </div>
    <div class="exemple" id="exemple"></div>
    <div class="actions"><button class="bouton" type="submit">Enregistrer</button><span id="etat"></span></div>
  </form>
</main>
<script src="/admin/rp.js"></script>
</body>
</html>`;

const js = `(function () {
  const f = document.getElementById('f'), etat = document.getElementById('etat');
  const eur = n => Math.round(n).toLocaleString('fr-FR') + ' €';
  const champs = ['taux', 'duree', 'assurance', 'caution', 'fraisDossier', 'fraisNotaire', 'endettementMax'];
  function remplir(d) {
    const p = d.parametres;
    champs.forEach(k => { f.elements[k].value = p[k]; });
    f.elements.ptz.checked = p.ptz;
    f.elements.al_actif.checked = p.actionLogement.actif;
    ['montant', 'taux', 'duree', 'quotite'].forEach(k => { f.elements['al_' + k].value = p.actionLogement[k]; });
    const o = d.offre;
    document.getElementById('offre').textContent = (o.source === 'rp' ? 'Offre résidence principale' : "Offre résidence principale pas encore publiée par la collecte : l'offre Jeanbrun sert de repli") +
      ' : ' + o.lots.toLocaleString('fr-FR') + ' lots, ' + o.programmes.toLocaleString('fr-FR') + ' programmes' + (o.maj ? ', mise à jour le ' + new Date(o.maj).toLocaleString('fr-FR') : '') +
      (p.majLe ? '. Paramètres enregistrés le ' + new Date(p.majLe).toLocaleString('fr-FR') + '.' : '. Paramètres par défaut.');
    const e = d.exemple;
    document.getElementById('exemple').innerHTML = '<b>Exemple</b> · couple, 4 000 € nets par mois, 20 000 € d\\'apport, salarié du privé, T3 neuf à 250 000 € en zone B1 : ' +
      'PTZ <b>' + eur(e.ptz) + '</b>, Action Logement <b>' + eur(e.actionLogement) + '</b>, prêt principal <b>' + eur(e.principal) + '</b>, cautionnement ' + eur(e.caution) +
      ' · mensualité <b>' + eur(e.mensualite) + '</b> assurance comprise · endettement <b>' + String(e.tauxEffort).replace('.', ',') + ' %</b>' + (e.finançable ? '' : ' (au-delà du maximum)') +
      ' · budget maximal en zone B1 : <b>' + eur(d.capaciteB1) + '</b>';
    const b = d.bareme, z = ['A', 'B1', 'B2', 'C'];
    document.getElementById('bareme').innerHTML = '<table class="bareme"><tr><th>Tranche (ressources ÷ coef.)</th>' + z.map(x => '<th>' + x + '</th>').join('') + '<th>Quotité</th><th>Différé + remb.</th></tr>' +
      [0, 1, 2, 3].map(t => '<tr><td>Tranche ' + (t + 1) + '</td>' + z.map(x => '<td>≤ ' + b.tranches[x][t].toLocaleString('fr-FR') + '</td>').join('') +
        '<td>' + Math.round(b.quotites.collectif[t] * 100) + ' %</td><td>' + b.differe[t] + ' + ' + b.remboursement[t] + ' ans</td></tr>').join('') + '</table>';
  }
  function lire() {
    const v = k => Number(f.elements[k].value);
    const p = {}; champs.forEach(k => { p[k] = v(k); });
    p.ptz = f.elements.ptz.checked;
    p.actionLogement = { actif: f.elements.al_actif.checked, montant: v('al_montant'), taux: v('al_taux'), duree: v('al_duree'), quotite: v('al_quotite') };
    return p;
  }
  fetch('/admin/api/rp').then(r => r.json()).then(remplir).catch(() => { etat.textContent = 'Chargement impossible.'; });
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    etat.textContent = 'Enregistrement…';
    fetch('/admin/api/rp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(lire()) })
      .then(r => r.json().then(d => ({ ok: r.ok, d })))
      .then(({ ok, d }) => { if (!ok) throw new Error(d.erreur || 'Erreur'); remplir(d); etat.textContent = 'Enregistré. Le site résidence principale applique ces paramètres dans les 5 minutes.'; })
      .catch(e => { etat.textContent = 'Échec : ' + e.message; });
  });
})();`;

module.exports = { html, js };
