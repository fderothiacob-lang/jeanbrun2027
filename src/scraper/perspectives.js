'use strict';
/*
 * Récupération des perspectives d'un programme (visuels 3D, vues de façade, vues aériennes) sur sa page.
 * Sources, de la plus fiable à la moins fiable : liens « plein écran » des galeries, image Open Graph,
 * JSON-LD, données JSON de la page (__NEXT_DATA__, état Nuxt, API interceptées), images des galeries et du bandeau.
 * Écartés : logos, pictogrammes, labels, plans, cartes, images des « programmes similaires », petites vignettes.
 * Les adresses sont conservées telles quelles : le site affiche les visuels depuis le serveur du promoteur, sans les copier.
 */

const EXT_IMAGE = /\.(jpe?g|png|webp|avif)(?:[?#]|$)/i;
const CHEMIN_IMAGE = /\/(images?|img|medias?|media-library|uploads|visuels?|photos?|perspectives?|assets\/programmes?)\//i;
const EXCLU = /logo|icon|icone|picto|sprite|avatar|favicon|placeholder|blank|pixel|spacer|badge|label|loader|spinner|marker|map[-_.]|carte[-_.]|\bplan[-_. s]|plans?\/|plan-masse|signature|social|facebook|linkedin|instagram|youtube|qr[-_]?code|drapeau|flag|dpe|re2020|rt2012|nf[-_]?habitat|certif|cachet|tampon|bouton|button|arrow|fleche|chevron|\.svg|\.gif/i;
const INDICE = /perspective|persp|visuel|illustration|facade|façade|vue[-_ ]|exterieur|extérieur|aerien|aérien|hero|cover|principal|main[-_]|galer|gallery|slide|ambiance|rendu|render/i;
const CONTENEUR_OK = /galer|gallery|slider|carousel|swiper|slick|splide|glide|perspective|visuel|hero|diapo|lightbox|fancybox|photoswipe|media|cover|banner|bandeau|header-programme|programme-header|visual/i;
const CONTENEUR_KO = /similaire|autres?-programmes|related|suggest|voisin|recommand|footer|menu|nav|actualit|blog|temoign|partenaire|logo|cookie|newsletter/i;
const CLES_IMAGE = /^(image|images|img|visuel|visuels|perspective|perspectives|photo|photos|picture|pictures|media|medias|galerie|gallery|slides?|cover|thumbnail|vignette|src|url|large|original|full|hd|xl)$/i;

function absolue(u, base) {
  if (!u || typeof u !== 'string') return null;
  const s = u.trim().replace(/^url\((['"]?)(.*)\1\)$/, '$2');
  if (!s || s.startsWith('data:')) return null;
  try { const x = new URL(s, base); return /^https?:$/.test(x.protocol) ? x.href.split('#')[0] : null; } catch { return null; }
}

// Plus grande image d'un srcset (« a.jpg 400w, b.jpg 1600w »)
function meilleurSrcset(srcset) {
  if (!srcset) return null;
  const c = srcset.split(',').map(x => x.trim().split(/\s+/)).filter(x => x[0]).map(([u, d]) => ({ u, w: d && /w$/.test(d) ? +d.slice(0, -1) : d && /x$/.test(d) ? +d.slice(0, -1) * 1000 : 0 }));
  c.sort((a, b) => b.w - a.w);
  return c[0] ? c[0].u : null;
}

// Clé de dédoublonnage : même visuel décliné en plusieurs tailles
function cle(u) {
  try {
    const x = new URL(u);
    ['w', 'width', 'h', 'height', 'q', 'quality', 'fit', 'format', 'fm', 'auto', 'crop', 'dpr', 'size', 'resize', 'itok'].forEach(k => x.searchParams.delete(k));
    return (x.host + x.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, '').replace(/\/(?:w_|c_|q_|f_)[^/]+/g, '').replace(/\/(?:\d{2,4}x\d{2,4}|thumbs?|small|medium|large)\//i, '/') + x.search).toLowerCase();
  } catch { return u; }
}
const tailleIndiquee = u => { const m = String(u).match(/[?&](?:w|width)=(\d+)|-(\d{2,4})x\d{2,4}\.\w+$|\/(\d{3,4})x\d{3,4}\//); return m ? +(m[1] || m[2] || m[3]) : 0; };

function ressembleImage(u) { return typeof u === 'string' && (EXT_IMAGE.test(u) || CHEMIN_IMAGE.test(u)) && !/\.(pdf|svg|gif|mp4|webm)(?:[?#]|$)/i.test(u); }

function perspectivesDepuisPage($, url, sources = [], { max = 8 } = {}) {
  const candidats = new Map();
  let ordre = 0;
  const ajouter = (brut, score, texte = '') => {
    const u = absolue(brut, url);
    if (!u || !ressembleImage(u) || EXCLU.test(u) || EXCLU.test(texte)) return;
    const k = cle(u);
    const s = score + (INDICE.test(u) || INDICE.test(texte) ? 1 : 0);
    const prec = candidats.get(k);
    if (!prec) candidats.set(k, { url: u, score: s, ordre: ordre++, taille: tailleIndiquee(u) });
    else {
      prec.score = Math.max(prec.score, s);
      if (tailleIndiquee(u) > prec.taille) { prec.url = u; prec.taille = tailleIndiquee(u); }
    }
  };
  const conteneur = el => {
    let ok = false;
    for (let n = el, k = 0; n && n.type === 'tag' && k < 12; n = n.parent, k++) {
      const id = `${n.attribs?.class || ''} ${n.attribs?.id || ''} ${n.attribs?.['data-component'] || ''}`;
      if (CONTENEUR_KO.test(id) || ['footer', 'nav', 'header'].includes(n.name) && !CONTENEUR_OK.test(id)) return -1;
      if (CONTENEUR_OK.test(id)) ok = true;
    }
    return ok ? 1 : 0;
  };

  // 1. Open Graph et Twitter : le visuel principal choisi par le promoteur
  ajouter($('meta[property="og:image:secure_url"]').attr('content') || $('meta[property="og:image"]').attr('content'), 6);
  ajouter($('meta[name="twitter:image"]').attr('content'), 4);

  // 2. JSON-LD
  const lds = [];
  const aplatir = d => { if (Array.isArray(d)) d.forEach(aplatir); else if (d && typeof d === 'object') { lds.push(d); if (d['@graph']) aplatir(d['@graph']); } };
  sources.filter(s => s.type === 'jsonld').forEach(s => aplatir(s.data));
  for (const d of lds) for (const im of [].concat(d.image || [], d.photo || [])) ajouter(typeof im === 'string' ? im : im && (im.contentUrl || im.url), 4, typeof im === 'object' ? `${im.name || ''} ${im.caption || ''}` : '');

  // 3. Données JSON de la page et des API interceptées
  for (const s of sources.filter(x => x.type !== 'jsonld')) {
    const pile = [{ v: s.data, cle: '' }], vus = new Set();
    let n = 0;
    while (pile.length && n++ < 80000) {
      const { v, cle: c } = pile.pop();
      if (typeof v === 'string') { if (CLES_IMAGE.test(c) || /image|visuel|perspective|photo|galer|gallery|media/i.test(c)) ajouter(v, 3, c); continue; }
      if (!v || typeof v !== 'object' || vus.has(v)) continue;
      vus.add(v);
      const texte = typeof v.alt === 'string' ? v.alt : typeof v.title === 'string' ? v.title : typeof v.legende === 'string' ? v.legende : '';
      if (EXCLU.test(texte) || /similaire|related|autres/i.test(c)) continue;
      for (const [k, x] of Array.isArray(v) ? v.map(y => [c, y]) : Object.entries(v)) pile.push({ v: x, cle: k });
    }
  }

  // 4. Galeries HTML : liens plein écran, images, sources, arrière-plans
  $('a[href]').each((_, a) => { const z = conteneur(a); if (z > 0 && EXT_IMAGE.test($(a).attr('href'))) ajouter($(a).attr('href'), 5, `${$(a).attr('title') || ''} ${$(a).attr('data-caption') || ''}`); });
  $('img, source').each((_, el) => {
    const z = conteneur(el); if (z < 0) return;
    const $e = $(el);
    if (EXT_IMAGE.test($e.closest('a[href]').attr('href') || '')) return; // vignette d'un lien plein écran déjà retenu
    const w = +($e.attr('width') || 0), h = +($e.attr('height') || 0);
    if ((w && w < 300) || (h && h < 200)) return;
    const brut = meilleurSrcset($e.attr('srcset') || $e.attr('data-srcset')) || $e.attr('data-src') || $e.attr('data-lazy-src') || $e.attr('data-original') || $e.attr('src');
    ajouter(brut, z > 0 ? 3 : 2, `${$e.attr('alt') || ''} ${$e.attr('title') || ''}`);
  });
  $('[style*="background-image"], [data-bg], [data-background]').each((_, el) => {
    const z = conteneur(el); if (z < 0) return;
    const st = $(el).attr('style') || '';
    const m = st.match(/background-image\s*:\s*url\((['"]?)([^'")]+)\1\)/i);
    ajouter(m ? m[2] : ($(el).attr('data-bg') || $(el).attr('data-background')), z > 0 ? 3 : 2);
  });

  return [...candidats.values()]
    .filter(c => c.score >= 3)
    .sort((a, b) => b.score - a.score || a.ordre - b.ordre)
    .slice(0, max)
    .map(c => c.url);
}

module.exports = { perspectivesDepuisPage, meilleurSrcset, cle };
