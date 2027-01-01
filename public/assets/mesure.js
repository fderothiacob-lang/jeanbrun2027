/* Mesure d'audience : Google Analytics 4 en mode consentement v2, avec bandeau conforme aux recommandations de la CNIL.
   - Par défaut tout est refusé (aucun cookie) ; seul « Accepter » passe analytics_storage à « granted ».
   - Les trois paramètres publicitaires restent toujours « denied ».
   - Le choix est gardé 6 mois dans localStorage (clé « consentement-mesure ») ; le lien « Gérer les cookies » rouvre le bandeau.
   - window.mesure(nom, paramètres) envoie un événement uniquement si le visiteur a accepté.
   - Comptage interne sans cookie (/api/visite) : une visite par page affichée, sauf refus ou signal « Global Privacy Control ».
   Chargé dans le <head> de toutes les pages, avant tout autre script Google. */
(function () {
  'use strict';
  var ID = 'G-8FL23CXGCV';
  var CLE = 'consentement-mesure';
  var DUREE = 182 * 24 * 3600 * 1000; // 6 mois

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;

  function lireChoix() {
    try {
      var c = JSON.parse(localStorage.getItem(CLE) || 'null');
      if (!c || (c.valeur !== 'oui' && c.valeur !== 'non')) return null;
      var t = Date.parse(c.date);
      if (!t || Date.now() - t > DUREE) { localStorage.removeItem(CLE); return null; }
      return c.valeur;
    } catch (e) { return null; }
  }
  function garderChoix(v) {
    try { localStorage.setItem(CLE, JSON.stringify({ valeur: v, date: new Date().toISOString() })); } catch (e) { /* navigation privée */ }
  }

  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' });
  gtag('set', 'ads_data_redaction', true);
  var choix = lireChoix();
  var accepte = choix === 'oui';
  if (accepte) gtag('consent', 'update', { analytics_storage: 'granted' });

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(s);
  gtag('js', new Date());
  gtag('config', ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

  window.mesure = function (nom, params) {
    if (!accepte) return;
    try { gtag('event', nom, params || {}); } catch (e) { /* jamais bloquant */ }
  };

  /* Comptage interne : n'écrit rien dans le navigateur. Envoie la page et, pour une arrivée depuis Google, un repère. */
  function compterVisite() {
    if (choix === 'non' || navigator.globalPrivacyControl || navigator.webdriver) return;
    if (!/^(www\.)?(jeanbrun-relance\.fr|primoaccedant\.com|lmnp-locationnue\.fr|mon-appartement-neuf\.com|lepret-immobilier-en-clair\.netlify\.app)$/.test(location.hostname)) return;
    var google = 0;
    try { google = /^(www\.)?google\.[a-z.]{2,6}$/.test(new URL(document.referrer).hostname) ? 1 : 0; } catch (e) { /* arrivée directe */ }
    try {
      fetch((/jeanbrun-relance\.fr$/.test(location.hostname) ? '' : 'https://www.jeanbrun-relance.fr') + '/api/visite',
        { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body: JSON.stringify({ p: location.pathname, g: google }) }).catch(function () {});
    } catch (e) { /* jamais bloquant */ }
  }
  if (document.prerendering) document.addEventListener('prerenderingchange', compterVisite, { once: true });
  else compterVisite();

  // Retrait du consentement : on efface les cookies Google Analytics déjà déposés
  function effacerCookies() {
    var hote = location.hostname, parties = hote.split('.'), domaines = [''];
    for (var i = 0; i < parties.length - 1; i++) domaines.push('; domain=.' + parties.slice(i).join('.'));
    document.cookie.split(';').forEach(function (c) {
      var nom = c.split('=')[0].trim();
      if (!/^_ga(_|$)|^_gid$|^_gat/.test(nom)) return;
      domaines.forEach(function (d) { document.cookie = nom + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/' + d; });
    });
  }

  function decider(v) {
    garderChoix(v);
    if (v === 'oui') {
      accepte = true;
      gtag('consent', 'update', { analytics_storage: 'granted' });
    } else {
      var avant = accepte;
      accepte = false;
      gtag('consent', 'update', { analytics_storage: 'denied' });
      if (avant) effacerCookies();
    }
    fermer();
  }

  /* ---------- Bandeau ---------- */
  var bandeau = null;
  function construire() {
    bandeau = document.createElement('div');
    bandeau.className = 'bandeau-cookies';
    bandeau.setAttribute('role', 'region');
    bandeau.setAttribute('aria-label', 'Cookies de mesure d\'audience');
    bandeau.innerHTML =
      '<p>Nous utilisons des cookies de mesure d\'audience (Google Analytics) pour améliorer le simulateur. Vous pouvez accepter ou refuser. ' +
      '<a href="/confidentialite#cookies">En savoir plus</a></p>' +
      '<div class="bandeau-cookies-actions">' +
      '<button type="button" class="bc-bouton" data-choix="oui">Accepter</button>' +
      '<button type="button" class="bc-bouton" data-choix="non">Refuser</button>' +
      '</div>';
    bandeau.addEventListener('click', function (e) {
      var b = e.target.closest('[data-choix]');
      if (b) decider(b.getAttribute('data-choix'));
    });
    document.body.appendChild(bandeau);
  }
  function ouvrir(focus) {
    if (!bandeau) construire();
    bandeau.hidden = false;
    document.body.classList.add('avec-bandeau-cookies');
    if (focus) { var b = bandeau.querySelector('button'); if (b) b.focus(); }
  }
  function fermer() { if (bandeau) bandeau.hidden = true; document.body.classList.remove('avec-bandeau-cookies'); }
  window.gererCookies = function () { ouvrir(true); };

  /* ---------- Événements ---------- */
  // Clic sur « Voir le lot » (pages ville) ou « Voir le programme » (résultats du simulateur, lot du jour, galerie)
  function suivreClics() {
    document.addEventListener('click', function (e) {
      var g = e.target.closest && e.target.closest('[data-gerer-cookies]');
      if (g) { e.preventDefault(); ouvrir(true); return; }
      var a = e.target.closest && e.target.closest('a');
      if (!a) return;
      var texte = (a.textContent || '').trim();
      if (!/^Voir le (lot|programme)\b/.test(texte)) return;
      var carte = a.closest('.ligne, .lot-jour, dialog, article') || document;
      var qui = carte.querySelector('.qui, [data-lj="qui"]');
      var ou = carte.querySelector('.lot, [data-lj="lieu"]');
      var promoteur = qui ? qui.textContent.split(',')[0].replace(/ \(.*\)$/, '').trim() : '';
      var ville = ou ? ou.textContent.split(/ \(|\s:/)[0].trim() : '';
      if (!promoteur) { var m = (a.getAttribute('aria-label') || texte).match(/chez (.+?)(?: \(nouvel onglet\))?$/); if (m) promoteur = m[1]; }
      window.mesure('clic_voir_le_lot', { promoteur: promoteur.slice(0, 80), ville: ville.slice(0, 80) });
    }, true);
  }

  function demarrer() {
    suivreClics();
    if (!choix) ouvrir(false);
    if (location.hash === '#gerer-cookies') ouvrir(true);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
})();
