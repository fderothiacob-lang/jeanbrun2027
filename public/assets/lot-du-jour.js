/* Lot du jour (premier bloc de l'accueil).
   Prend un lot parmi ceux que renvoie /api/recherche pour un profil type, en change chaque jour (heure de Paris),
   et garde le résultat dans le navigateur du visiteur pour ne lancer qu'une recherche par jour et par visiteur.
   En cas d'échec, l'encadré « Comment ça marche » reste affiché. */
(function () {
  'use strict';
  var carte = document.getElementById('lot-jour'), parcours = document.getElementById('parcours');
  if (!carte || !window.fetch) return;

  var JOUR = new Date().toLocaleDateString('fr-CA', { timeZone: 'Europe/Paris' }); // AAAA-MM-JJ
  var CLE = 'jb-lot-du-jour';
  var PROFIL = {
    revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000, effortMensuel: 490,
    revenuImposable: null, creditsEnCours: 0, localisation: { type: 'france' },
    utm: { utm_source: 'site', utm_medium: 'accueil', utm_campaign: 'lot-du-jour' }
  };

  var nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
  function eur(x) { return nf.format(Math.round(x || 0)).replace(/ /g, ' ').replace('-', '−') + ' €'; }
  function q(nom) { return carte.querySelector('[data-lj="' + nom + '"]'); }

  function lire() { try { var o = JSON.parse(localStorage.getItem(CLE) || 'null'); return o && o.jour === JOUR ? o.lot : null; } catch (e) { return null; } }
  function garder(lot) { try { localStorage.setItem(CLE, JSON.stringify({ jour: JOUR, lot: lot })); } catch (e) { /* stockage indisponible */ } }

  function choisir(lots) {
    var ok = (lots || []).filter(function (l) { return l && l.prixCible && l.surface && l.lien && l.images && l.images.length; });
    if (!ok.length) ok = (lots || []).filter(function (l) { return l && l.prixCible && l.lien; });
    if (!ok.length) return null;
    ok.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    var n = Math.floor(Date.parse(JOUR + 'T00:00:00Z') / 864e5);
    return ok[n % ok.length];
  }

  function description(c) {
    var p = [];
    if (c.typologie) p.push(c.typologie === 'T1' ? 'Studio' : c.typologie);
    else if (c.pieces) p.push(c.pieces + ' pièces');
    p.push(String(c.surface).replace('.', ',') + ' m²');
    if (c.etage != null) p.push(c.etage === 0 ? 'rez-de-chaussée' : c.etage + (c.etage === 1 ? 'er' : 'e') + ' étage');
    return p.join(', ');
  }

  function visuel(c) {
    var boite = q('visuel'), imgs = (c.images || []).slice();
    function facade() { boite.innerHTML = window.facadeSVG ? window.facadeSVG(c.programme) : ''; }
    function suivante() {
      var src = imgs.shift();
      if (!src) return facade();
      var img = new Image();
      img.alt = 'Perspective du programme ' + c.programme;
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.onerror = suivante;
      img.src = src;
      boite.textContent = '';
      boite.appendChild(img);
    }
    suivante();
  }

  function afficher(c) {
    var promoteur = String(c.promoteur || '').replace(/ \(.*\)$/, '');
    q('qui').textContent = promoteur + (c.livraison ? ', livraison ' + c.livraison : '');
    q('nom').textContent = c.programme || '';
    q('lieu').textContent = (c.ville || '') + (c.codePostal ? ' (' + c.codePostal + ')' : '') + ' : ' + description(c);
    q('prix').textContent = (c.typePrix === 'a_partir_de' ? 'dès ' : '') + eur(c.prixCible);
    q('prix20').textContent = c.prixTTC20 ? eur(c.prixTTC20) + ' à TVA 20 %' : '';
    q('effort').textContent = eur(c.effortMensuel) + ' par mois';
    q('impot').textContent = c.economieImpot ? eur(c.economieImpot) + " d'impôt en moins sur 9 ans" : '';
    var a = q('lien');
    a.href = c.lien;
    a.setAttribute('aria-label', 'Voir le programme ' + (c.programme || '') + ' chez ' + promoteur + ' (nouvel onglet)');
    visuel(c);
    carte.hidden = false;
    if (parcours) parcours.hidden = true;
  }

  var enCache = lire();
  if (enCache) { afficher(enCache); return; }
  fetch('/api/recherche', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(PROFIL) })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var c = d && choisir(d.lots);
      if (!c) return;
      garder(c);
      afficher(c);
    })
    .catch(function () { /* on garde « Comment ça marche » */ });
})();
