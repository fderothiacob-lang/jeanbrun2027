'use strict';
/* Découverte des pages programmes : sitemaps (robots.txt) puis, en complément, pages « liste » paginées. */
const cheerio = require('cheerio');

const locs = xml => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi)].map(m => m[1].replace(/&amp;/g, '&'));

async function urlsSitemaps(fetcher, site, { profondeurMax = 3, maxUrls = 60000, journal = console } = {}) {
  const origine = new URL(site).origin;
  let aVisiter = await fetcher.sitemapsDeclares(origine);
  if (!aVisiter.length) aVisiter = [`${origine}/sitemap.xml`, `${origine}/sitemap_index.xml`];
  const vus = new Set(), pages = new Set();
  for (let prof = 0; prof < profondeurMax && aVisiter.length; prof++) {
    const suivants = [];
    for (const sm of aVisiter) {
      if (vus.has(sm)) continue; vus.add(sm);
      try {
        const { texte } = await fetcher.get(sm, { accept: 'application/xml,text/xml;q=0.9,*/*;q=0.5' });
        const liste = locs(texte);
        if (/<sitemapindex/i.test(texte)) suivants.push(...liste);
        else liste.forEach(u => pages.size < maxUrls && pages.add(u));
      } catch (e) { journal.warn?.(`Sitemap illisible ${sm} : ${e.message}`); }
    }
    aVisiter = suivants;
  }
  return [...pages];
}

function filtre(urls, { site, inclure = [], exclure = [] }) {
  const hote = new URL(site).host.replace(/^www\./, '');
  const inc = inclure.map(x => new RegExp(x, 'i')), exc = exclure.map(x => new RegExp(x, 'i'));
  return [...new Set(urls)].filter(u => {
    let p; try { p = new URL(u); } catch { return false; }
    if (p.host.replace(/^www\./, '') !== hote) return false;
    const chemin = decodeURIComponent(p.pathname).toLowerCase();
    if (chemin.split('/').filter(Boolean).length < 2 && !inc.some(r => r.test(chemin))) return false;
    if (exc.some(r => r.test(chemin))) return false;
    return !inc.length || inc.some(r => r.test(chemin));
  });
}

async function urlsListes(fetcher, promoteur, { maxPages = 30, journal = console } = {}) {
  const trouvees = new Set();
  // « suivre » : motif des pages intermédiaires (région → département → ville) à parcourir à leur tour
  const suivre = promoteur.suivre ? new RegExp(promoteur.suivre, 'i') : null;
  const file = [...(promoteur.listes || [])], vues = new Set(file);
  const maxListes = promoteur.maxListes || 120;
  for (let k = 0; k < file.length && k < maxListes; k++) {
    let url = file[k];
    for (let n = 1; n <= maxPages && url; n++) {
      let html;
      try { ({ texte: html } = await fetcher.get(url)); } catch (e) { journal.warn?.(`Liste illisible ${url} : ${e.message}`); break; }
      const $ = cheerio.load(html);
      const avant = trouvees.size;
      $('a[href]').each((_, a) => {
        let u; try { u = new URL($(a).attr('href'), url).href.split('#')[0]; } catch { return; }
        trouvees.add(u);
        if (suivre && !vues.has(u)) { try { const q = new URL(u); if (q.host === new URL(url).host && suivre.test(decodeURIComponent(q.pathname).toLowerCase())) { vues.add(u); file.push(u); } } catch { /* lien invalide */ } }
      });
      if (trouvees.size === avant) break;
      const suivant = $('a[rel="next"]').attr('href') || $('link[rel="next"]').attr('href');
      url = suivant ? new URL(suivant, url).href : (/[?&]page=\d+/.test(url) ? url.replace(/([?&]page=)(\d+)/, (_, a, b) => a + (+b + 1)) : null);
    }
  }
  return [...trouvees];
}

async function decouvrirProgrammes(fetcher, promoteur, opts = {}) {
  // sitemap: false quand le plan du site n'est pas tenu à jour (adresses en 404) : seules les pages liste comptent
  const deSitemaps = promoteur.sitemap === false ? [] : await urlsSitemaps(fetcher, promoteur.site, opts);
  const deListes = await urlsListes(fetcher, promoteur, opts);
  const toutes = [...deListes, ...deSitemaps]; // les pages liste, à jour, passent en premier
  // promoteur réglé : seul son motif d'adresse de fiche programme compte
  const regles = promoteur.motifProgramme ? { site: promoteur.site, inclure: [promoteur.motifProgramme], exclure: [] } : promoteur;
  // programmes en BRS / PSLA / accession aidée repérables à l'adresse : inutile de les visiter
  const { programmeAccession } = require('./persistance');
  let retenues = filtre(toutes, regles).filter(u => !programmeAccession({ nom: '' }, u));
  // une seule page par programme quand le site a une page par lot (clé = groupe capturé dans l'adresse)
  if (promoteur.cleProgramme) {
    const re = new RegExp(promoteur.cleProgramme, 'i'), vues = new Set();
    retenues = retenues.filter(u => { const k = (decodeURIComponent(new URL(u).pathname).toLowerCase().match(re) || [])[1] || u; if (vues.has(k)) return false; vues.add(k); return true; });
  }
  return { total: toutes.length, sitemaps: deSitemaps.length, listes: deListes.length, retenues: retenues.slice(0, promoteur.maxProgrammes || 400), toutes };
}

/* Aide au calibrage : motifs de chemin les plus fréquents (2 premiers segments) */
function motifsFrequents(urls, n = 25) {
  const c = new Map();
  for (const u of urls) {
    try {
      const seg = new URL(u).pathname.split('/').filter(Boolean);
      const cle = '/' + seg.slice(0, 2).map(s => /\d/.test(s) && s.length > 12 ? ':slug' : s).join('/');
      c.set(cle, (c.get(cle) || 0) + 1);
    } catch { /* ignoré */ }
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

module.exports = { urlsSitemaps, filtre, urlsListes, decouvrirProgrammes, motifsFrequents, locs };
