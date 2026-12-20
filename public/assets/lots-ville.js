/* Pages ville : les lots sont écrits dans le HTML par l'edge function pages-ville.
   Ce script ne fait que remplacer un visuel de promoteur indisponible (lien mort, anti-hotlink)
   par l'élévation schématique, comme le simulateur. Il ne retire jamais un lot de la page. */
(function () {
  'use strict';
  document.querySelectorAll('#lots-ville .vignette img').forEach(function (img) {
    function repli() {
      var b = img.closest('.vignette');
      if (!b) return;
      b.setAttribute('aria-hidden', 'true');
      b.innerHTML = window.facadeSVG ? window.facadeSVG(b.getAttribute('data-programme') || '') : '';
    }
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) repli();
    else img.addEventListener('error', repli, { once: true });
  });
})();
