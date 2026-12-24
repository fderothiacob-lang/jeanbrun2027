/* Jeanbrun 2027 : données structurées (fil d'Ariane + FAQ), ajoutées automatiquement à chaque page.
 * À placer dans /assets/seo.js et à charger sur toutes les pages, juste avant </body> :
 *     <script src="/assets/seo.js" defer></script>
 * Google exécute ce script et lit les données qu'il ajoute.
 *
 * FAQ : le script lit les questions écrites ainsi dans la page (recommandé) :
 *     <section class="faq"> <h3>Question ?</h3> <p>Réponse.</p> … </section>
 * À défaut, il lit l'ancien format : sous le titre « Questions fréquentes … », des paragraphes
 * dont le début en gras (<b> ou <strong>) est la question et la suite la réponse.
 */
(function () {
  'use strict';
  var SITE = 'https://www.jeanbrun-relance.fr';
  var NOMS = { 'investir-jeanbrun': 'Investir en Jeanbrun', 'dispositif-jeanbrun': 'Guide du dispositif Jeanbrun', 'methode': 'Hypothèses et méthode' };
  function ajouter(obj) {
    var s = document.createElement('script');
    s.type = 'application/ld+json';
    s.text = JSON.stringify(obj);
    document.head.appendChild(s);
  }
  function existe(type) {
    return Array.prototype.some.call(document.querySelectorAll('script[type="application/ld+json"]'), function (x) { return x.text.indexOf('"' + type + '"') !== -1; });
  }
  function texte(el) { return (el && el.textContent || '').replace(/\s+/g, ' ').trim(); }
  // Fil d'Ariane, d'après l'adresse de la page
  var morceaux = location.pathname.replace(/\/index\.html$/, '').replace(/\.html$/, '').split('/').filter(Boolean);
  if (morceaux.length && !existe('BreadcrumbList')) {
    var h1 = texte(document.querySelector('h1'));
    var liste = [{ '@type': 'ListItem', position: 1, name: 'Accueil', item: SITE + '/' }];
    morceaux.forEach(function (m, i) {
      var dernier = i === morceaux.length - 1;
      var url = SITE + '/' + morceaux.slice(0, i + 1).join('/') + (m === 'investir-jeanbrun' ? '/' : '');
      var nom = NOMS[m] || (dernier && h1) || m.replace(/-/g, ' ');
      liste.push({ '@type': 'ListItem', position: i + 2, name: nom, item: url });
    });
    ajouter({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: liste });
  }
  // FAQ
  var qr = [];
  var bloc = document.querySelector('.faq');
  if (bloc) {
    bloc.querySelectorAll('h3').forEach(function (h) {
      var rep = [], n = h.nextElementSibling;
      while (n && n.tagName !== 'H3' && n.tagName !== 'H2') { rep.push(texte(n)); n = n.nextElementSibling; }
      if (texte(h) && rep.join(' ')) qr.push([texte(h), rep.join(' ')]);
    });
  } else {
    var titre = Array.prototype.find.call(document.querySelectorAll('h2'), function (h) { return /questions fr[ée]quentes/i.test(texte(h)); });
    for (var n = titre && titre.nextElementSibling; n && n.tagName !== 'H2'; n = n.nextElementSibling) {
      var g = n.querySelector && n.querySelector('b, strong');
      if (n.tagName === 'P' && g && n.firstElementChild === g) {
        var q = texte(g), r = texte(n).slice(q.length).trim();
        if (q && r) qr.push([q, r]);
      }
    }
  }
  if (qr.length && !existe('FAQPage')) {
    ajouter({
      '@context': 'https://schema.org', '@type': 'FAQPage',
      mainEntity: qr.map(function (x) { return { '@type': 'Question', name: x[0], acceptedAnswer: { '@type': 'Answer', text: x[1] } }; })
    });
  }
})();
