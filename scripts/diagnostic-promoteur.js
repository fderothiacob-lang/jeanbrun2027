'use strict';
/*
 * Diagnostic d'un promoteur, avant de régler sa collecte :
 *  - accès : robots.txt, page d'accueil, protections anti-robots (refus 403, défi JavaScript) ;
 *  - découverte : sitemaps, familles d'adresses (pour repérer celles des fiches programmes) ;
 *  - lecture : sur 2 fiches candidates, données embarquées (JSON-LD, état Next/Nuxt), prix et surfaces visibles,
 *    lots reconnus par l'extracteur, puis rendu navigateur et données JSON chargées par la page.
 * Lecture seule, au rythme du robot (3 s entre deux requêtes), dans le respect du robots.txt.
 * Le résultat est écrit dans le journal : une section lisible puis une ligne DIAG_JSON.
 *
 *   node scripts/diagnostic-promoteur.js <id>
 */
const { Fetcher, rendre, fermerNavigateur, UA } = require('../src/scraper/fetcher');
const { urlsSitemaps } = require('../src/scraper/decouverte');
const { extrairePage } = require('../src/scraper/extraction');
const { PROMOTEURS } = require('../config/promoteurs');
const cheerio = require('cheerio');

const id = process.argv[2];
const promoteur = PROMOTEURS.find(p => p.id === id);
if (!promoteur) { console.error(`Promoteur inconnu : ${id}`); process.exit(1); }

const MARQUEURS_PROTECTION = [/captcha/i, /cf-chl|challenge-platform|just a moment/i, /datadome/i, /access denied/i, /incapsula|_incap_/i, /perimeterx|px-captcha/i, /akamai|bm-verify/i];
const coupe = (s, n = 140) => String(s).replace(/\s+/g, ' ').slice(0, n);
const zlib = require('zlib');

/* Quatrième passage : fiches précises à examiner et copie de leur page rendue (pour écrire un lecteur dédié).
   La page est écrite dans le journal, compressée, en lignes « PAGE_B64 <n°> <i>/<total> <morceau> ». */
const ECHANTILLONS = {
  // 16/12/2026 : pages où la TVA réduite est déduite de la page et non lue à côté du prix
  'eiffage-immobilier': ['https://www.eiffage-immobilier.fr/logement-neuf-bordeaux-next-step', 'https://www.eiffage-immobilier.fr/logement-neuf-lhay-les-roses-hautrement', 'https://www.eiffage-immobilier.fr/logement-neuf-tours-elegance-loire', 'https://www.eiffage-immobilier.fr/logement-neuf-st-denis-les-venelles-du-landy'],
  pichet: ['https://www.pichet.fr/programme-neuf/programme-immobilier-neuf-coudekerque-branche-albaline', 'https://www.pichet.fr/programme-neuf/programme-immobilier-neuf-lievin-les-jardins-d-alexis', 'https://www.pichet.fr/programme-neuf/programme-immobilier-neuf-ostwald-les-bohriales', 'https://www.pichet.fr/programme-neuf/programme-immobilier-neuf-billere-l-estea']
};
let nPage = 0;
function copiePage(url, html, json) {
  const corps = JSON.stringify({ url, html, json: (json || []).filter(j => !/track|pixel|analytics|abtasty|hubspot|google|didomi|facebook/i.test(j.url)).slice(0, 15) });
  const b = zlib.gzipSync(corps, { level: 9 }).toString('base64');
  const n = ++nPage, morceaux = b.match(/.{1,7000}/g) || [];
  morceaux.forEach((m, i) => console.log(`PAGE_B64 ${n} ${i + 1}/${morceaux.length} ${m}`));
}

/* famille d'une adresse : chiffres → #, segments longs → deux premiers mots + * (programme-neuf-lyon-7 → programme-neuf-*) */
function famille(u) {
  try {
    return '/' + new URL(u).pathname.split('/').filter(Boolean).slice(0, 4).map(seg => {
      if (/^\d+$/.test(seg)) return '#';
      const mots = seg.replace(/\.html?$/, '').split('-');
      return mots.length > 2 || seg.length > 24 ? mots.slice(0, 2).join('-') + '-*' : seg.replace(/\d+/g, '#');
    }).join('/');
  } catch { return '?'; }
}
function familles(urls, n = 14) {
  const c = new Map();
  for (const u of urls) { const f = famille(u); const e = c.get(f) || { n: 0, exemple: u }; e.n++; c.set(f, e); }
  return [...c.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, n).map(([f, e]) => `${f} ×${e.n} (ex. ${e.exemple})`);
}

async function essai(fn) {
  try { return await fn(); }
  catch (e) { const c = e.cause ? ` (${e.cause.code || ''} ${coupe(e.cause.message || '', 80)})` : ''; return { erreur: e.statut ? `HTTP ${e.statut}` : coupe(e.message, 120) + c }; }
}

async function brut(url, accept = 'text/html') {
  // requête unique sans nouvelle tentative, pour observer la réponse telle quelle (statut, en-têtes)
  const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'fr-FR,fr;q=0.9' }, signal: AbortSignal.timeout(25000) });
  const texte = await r.text();
  const h = Object.fromEntries(r.headers);
  return {
    statut: r.status, url: r.url, taille: texte.length, serveur: h.server || null,
    cdn: [h['cf-ray'] && 'cloudflare', h['x-datadome'] && 'datadome', h['x-akamai-transformed'] && 'akamai', h['x-iinfo'] && 'imperva', h['x-vercel-id'] && 'vercel', h['x-amz-cf-id'] && 'cloudfront'].filter(Boolean),
    protection: MARQUEURS_PROTECTION.filter(m => m.test(texte.slice(0, 60000))).map(String),
    texte
  };
}

function liensParFamille(html, base, n = 15) {
  const $ = cheerio.load(html), hote = new URL(base).host, urls = new Set();
  $('a[href]').each((_, a) => { try { const u = new URL($(a).attr('href'), base); if (u.host === hote) urls.add(u.href.split('#')[0]); } catch { /* lien invalide */ } });
  return familles([...urls], n);
}

/* blocs qui contiennent à la fois une surface et un prix : candidats « ligne de lot » */
function blocsLots(html, n = 3) {
  const $ = cheerio.load(html), vus = [];
  $('li, tr, article, div').each((_, el) => {
    if (vus.length >= n) return false;
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (t.length < 400 && /\d[\d\s.\u00a0\u202f]{3,}\s?€/.test(t) && /\d+[,.]?\d*\s?m²/.test(t) && !$(el).find('li, tr, article').length) {
      vus.push({ balise: el.tagName, classe: ($(el).attr('class') || '').slice(0, 60), texte: t.slice(0, 160), html: ($.html(el) || '').replace(/\s+/g, ' ').slice(0, 1400), parent: ($(el).parent().attr('class') || $(el).parent()[0]?.tagName || '').slice(0, 80) });
    }
  });
  return vus;
}

function analyserPage(html, url) {
  const $ = cheerio.load(html);
  const types = [];
  $('script[type="application/ld+json"]').each((_, s) => {
    try { const j = JSON.parse($(s).html()); for (const o of [].concat(j['@graph'] || j)) if (o && o['@type']) types.push([].concat(o['@type']).join('/')); } catch { /* JSON-LD illisible */ }
  });
  const texte = $('body').text();
  const etat = ['__NEXT_DATA__', '__NUXT__', '__INITIAL_STATE__', '__APOLLO_STATE__', 'drupal-settings-json', 'wp-json'].filter(k => html.includes(k));
  const ex = extrairePage(html, url, { promoteur });
  // éléments qui portent un prix : classes CSS les plus fréquentes (pour écrire des sélecteurs)
  const classes = new Map();
  $('*').each((_, el) => {
    const t = $(el).clone().children().remove().end().text();
    if (/\d[\d\s.  ]{3,}\s?€/.test(t)) { const c = ($(el).attr('class') || el.tagName).split(/\s+/).slice(0, 2).join('.'); classes.set(c, (classes.get(c) || 0) + 1); }
  });
  return {
    titre: coupe($('title').text(), 90), jsonld: [...new Set(types)].slice(0, 8), etat,
    prix: (texte.match(/\d[\d\s.  ]{3,}\s?€/g) || []).length, surfaces: (texte.match(/\d+[,.]?\d*\s?m²/g) || []).length,
    typologies: (texte.match(/\b(T[1-6]|studio|[1-6] pièces?)\b/gi) || []).length,
    classesPrix: [...classes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c, n]) => `${c}×${n}`),
    blocsLots: blocsLots(html), lotsReconnus: ex.lots.length, exempleLot: ex.lots[0] ? { typologie: ex.lots[0].typologie, surface: ex.lots[0].surface, prix: ex.lots[0].prixAffiche } : null,
    programme: ex.programme ? { nom: coupe(ex.programme.nom || '', 60), ville: ex.programme.ville || null, cp: ex.programme.codePostal || null } : null
  };
}

function clesPrix(o, chemin = '', prof = 0, acc = []) {
  if (!o || typeof o !== 'object' || prof > 6 || acc.length > 6) return acc;
  for (const [k, v] of Object.entries(o)) {
    if (/^(prix|price|tarif|amount|montant)/i.test(k) && (typeof v === 'number' || /\d/.test(String(v)))) acc.push(`${chemin}${k}=${coupe(JSON.stringify(v), 30)}`);
    else if (typeof v === 'object') clesPrix(Array.isArray(v) ? v[0] : v, `${chemin}${k}${Array.isArray(v) ? '[]' : ''}.`, prof + 1, acc);
  }
  return acc;
}

(async () => {
  const fetcher = new Fetcher({ delaiMs: 3000, tentatives: 1 });
  const candidats = promoteur.candidats || [promoteur.site];
  const diag = { promoteur: id, nom: promoteur.nom, origines: [] };

  for (const site of candidats) {
    let echantillonMotif = null;
    const o = { site };
    diag.origines.push(o);
    const origine = new URL(site).origin;
    o.robots = await essai(async () => {
      const r = await brut(`${origine}/robots.txt`, 'text/plain');
      const p = await fetcher.robotsPour(origine);
      return { statut: r.statut, robotAutorise: p.isAllowed(`${origine}/`, UA) !== false, crawlDelay: p.getCrawlDelay(UA) || null, sitemaps: p.getSitemaps().slice(0, 5) };
    });
    o.accueil = await essai(async () => { const r = await brut(site); delete r.texte; return r; });
    if (o.accueil.erreur || o.accueil.statut >= 400) continue;
    if (o.robots && o.robots.robotAutorise === false) { o.conclusion = 'robots.txt interdit le site à notre robot'; continue; }

    const urls = await essai(() => urlsSitemaps(fetcher, site, { maxUrls: 20000, journal: { warn: () => {}, log: () => {} } }));
    o.sitemap = Array.isArray(urls) ? { urls: urls.length, familles: familles(urls) } : urls;

    // fiches candidates : adresses des familles qui évoquent un programme
    const liste = Array.isArray(urls) ? [...urls] : [];
    // liens de l'accueil et des pages de liste (programmes affichés sans sitemap)
    o.liensAccueil = await essai(async () => { const r = await brut(site); return { urlFinale: r.url, familles: liensParFamille(r.texte, r.url, 12) }; });
    o.listes = [];
    for (const l of promoteur.listes || []) {
      const st = await essai(() => fetcher.get(l));
      const rd = await essai(async () => { await fetcher._attendreTour(new URL(l).origin); return rendre(l); });
      o.listes.push({ url: l, statique: st.erreur ? st : liensParFamille(st.texte, l), rendu: rd.erreur ? rd : liensParFamille(rd.html, l),
        json: rd.erreur ? [] : rd.json.filter(j => !/track|pixel|analytics|abtasty|hubspot|google/i.test(j.url)).slice(0, 6).map(j => ({ url: j.url.slice(0, 160), extrait: JSON.stringify(j.data).slice(0, 1200) })) });
      if (!rd.erreur) { const $ = cheerio.load(rd.html); $('a[href]').each((_, a) => { try { liste.push(new URL($(a).attr('href'), l).href.split('#')[0]); } catch { /* lien invalide */ } }); }
    }
    if (promoteur.motifProgramme) {
      const re = new RegExp(promoteur.motifProgramme, 'i');
      const fiches = [...new Set(liste)].filter(u => { try { return re.test(decodeURIComponent(new URL(u).pathname).toLowerCase()); } catch { return false; } });
      o.fichesMotif = fiches.length;
      const choix = [fiches[0], fiches[Math.floor(fiches.length / 2)], fiches[fiches.length - 1]].filter(Boolean);
      echantillonMotif = [...new Set(choix)];
    }
    const evoque = u => /programme|residence|résidence|logement|appartement|neuf|projet|\/ref\/|\d{4,}/i.test(new URL(u).pathname) && !/actu|blog|conseil|guide|faq|presse|recrut|mention|contact|cookie|simulat|financ|taxe|pret|aide|creer-mon-projet|decrypte/i.test(u);
    const echantillon = liste.filter(evoque).sort((a, b) => b.split('/').length - a.split('/').length);
    let pris = [];
    for (const u of echantillon) { if (!pris.some(p => p.split('/').slice(0, -1).join('/') === u.split('/').slice(0, -1).join('/'))) pris.push(u); if (pris.length >= 2) break; }
    if (echantillonMotif) pris = echantillonMotif;
    if (ECHANTILLONS[id]) pris = ECHANTILLONS[id];
    o.pages = [];
    for (const u of pris) {
      const p = { url: u };
      o.pages.push(p);
      const r = await essai(() => fetcher.get(u));
      if (r.erreur) { p.erreur = r.erreur; continue; }
      p.statique = analyserPage(r.texte, r.url);
      const rendu = await essai(async () => { await fetcher._attendreTour(new URL(u).origin); return rendre(u); });
      if (rendu.erreur) { p.rendu = { erreur: rendu.erreur }; continue; }
      p.rendu = analyserPage(rendu.html, rendu.url);
      if (ECHANTILLONS[id] && o === diag.origines[0]) copiePage(rendu.url, rendu.html, rendu.json);
      p.rendu.lotsReconnus = extrairePage(rendu.html, rendu.url, { promoteur, jsonIntercepte: rendu.json }).lots.length;
      p.rendu.jsonLots = rendu.json.filter(j => /lot|offre|program|residence|logement|bien/i.test(j.url) && !/criteria|autopromo|track|pixel/i.test(j.url)).slice(0, 3)
        .map(j => ({ url: j.url.slice(0, 160), extrait: JSON.stringify(j.data).slice(0, 2500) }));
      p.rendu.json = rendu.json.slice(0, 12).map(j => ({ url: coupe(j.url.replace(/[?#].*$/, ''), 110), cles: Object.keys(Array.isArray(j.data) ? (j.data[0] || {}) : j.data || {}).slice(0, 10), prix: clesPrix(j.data).slice(0, 3) })).filter(j => j.cles.length);
    }
  }
  await fermerNavigateur();

  // conclusion
  const acc = diag.origines.find(o => o.accueil && !o.accueil.erreur && o.accueil.statut < 400);
  const refus = diag.origines.some(o => o.accueil && [401, 403, 429].includes(o.accueil.statut)) || diag.origines.some(o => o.accueil && o.accueil.protection && o.accueil.protection.length);
  const pages = acc ? (acc.pages || []) : [];
  const lisible = pages.some(p => (p.statique && p.statique.lotsReconnus) || (p.rendu && p.rendu.lotsReconnus));
  diag.statut = !acc ? (refus ? 'refus' : 'injoignable') : acc.conclusion ? 'refus' : lisible ? 'accessible' : 'a_regler';
  diag.site = acc ? acc.site : null;

  console.log(`\n===== ${promoteur.nom} (${id}) : ${diag.statut.toUpperCase()} =====`);
  for (const o of diag.origines) {
    console.log(`\n${o.site}`);
    console.log(`  robots.txt : ${JSON.stringify(o.robots)}`);
    console.log(`  accueil : ${JSON.stringify(o.accueil)}`);
    if (o.conclusion) console.log(`  → ${o.conclusion}`);
    if (o.sitemap) console.log(`  sitemaps : ${JSON.stringify(o.sitemap)}`);
    if (o.liensAccueil) console.log(`  liens de l'accueil : ${JSON.stringify(o.liensAccueil)}`);
    for (const l of o.listes || []) console.log(`  liste ${l.url}\n    statique : ${JSON.stringify(l.statique)}\n    rendu : ${JSON.stringify(l.rendu)}\n    json : ${JSON.stringify(l.json)}`);
    if (o.fichesMotif != null) console.log(`  fiches programmes (motif) : ${o.fichesMotif}`);
    for (const p of o.pages || []) console.log(`  fiche ${p.url}\n    statique : ${JSON.stringify(p.statique || p.erreur)}\n    rendu : ${JSON.stringify(p.rendu || null)}`);
  }
  console.log('DIAG_JSON ' + JSON.stringify(diag));
})().catch(async e => { console.error(e); await fermerNavigateur(); process.exit(1); });
