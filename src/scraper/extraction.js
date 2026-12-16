'use strict';
/*
 * Extraction générique des programmes et des lots.
 * Les sites de promoteurs exposent presque toujours leurs lots sous forme de données structurées
 * (JSON-LD, __NEXT_DATA__, état Nuxt, attributs data-*, appels d'API interceptés au rendu).
 * On parcourt toutes ces données à la recherche d'objets « ressemblant à un lot » : un prix et une surface plausibles.
 * Replis : tableaux HTML « grille de prix », puis sélecteurs CSS propres au promoteur.
 */
const cheerio = require('cheerio');
const { perspectivesDepuisPage } = require('./perspectives');

/* ---------- Analyse de valeurs textuelles ---------- */
const espaces = s => String(s ?? '').replace(/[   ]/g, ' ');

function parsePrix(v) {
  if (v == null) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'object') return parsePrix(v.value ?? v.amount ?? v.price ?? v.valeur ?? v.montant ?? v.ttc);
  const s = espaces(v);
  const k = s.match(/(\d+(?:[.,]\d+)?)\s*k\s*€/i);
  if (k) return Math.round(parseFloat(k[1].replace(',', '.')) * 1000);
  const m = s.match(/(\d{1,3}(?:[ .]\d{3})+|\d{4,8})(?:[,.](\d{1,2}))?(?!\d)/);
  if (!m) return null;
  return parseFloat(m[1].replace(/[ .]/g, '') + (m[2] ? '.' + m[2] : ''));
}

function parseSurface(v) {
  if (v == null) return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'object') return parseSurface(v.value ?? v.valeur ?? v.surface ?? v.amount);
  const m = espaces(v).match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:m²|m2|m 2|m\b)?/i);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
}

function parseTypologie(v, pieces) {
  if (pieces != null && +pieces >= 1 && +pieces <= 8) return { typologie: `T${Math.round(+pieces)}`, pieces: Math.round(+pieces) };
  const s = espaces(v).toLowerCase();
  if (!s) return { typologie: null, pieces: null };
  if (/studio/.test(s)) return { typologie: 'T1', pieces: 1 };
  const m = s.match(/\b[tf]\s?(\d)\b/) || s.match(/(\d)\s*(?:pi[eè]ces?|p\b|rooms?)/);
  return m ? { typologie: `T${m[1]}`, pieces: +m[1] } : { typologie: null, pieces: null };
}

const parseEtage = v => {
  if (v == null) return null;
  if (typeof v === 'number') return Math.round(v);
  const s = espaces(v).toLowerCase();
  if (/rdc|rez/.test(s)) return 0;
  const m = s.match(/-?\d{1,2}/);
  return m ? +m[0] : null;
};

/* ---------- Reconnaissance des clés ---------- */
const cle = k => String(k).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const RE = {
  prixExclus: /m2|metre|parking|garage|cave|box|loyer|rent|frais|fee|mensual|monthly|depot|acompte|honorair|charge|taxe|reduction|remise|economie|saving|old|ancien|barre|before|initial/,
  prixAPartir: /min|from|apartir|starting|des$/,
  prixReduit55: /55|reduit|reduced|anru|qpv|accession/,
  prixReduit10: /tva10|10pct|lli/,
  prixHT: /ht$|horstaxe|hortaxe|pretax|excltax/,
  prix: /^(prix|price|tarif|montant|amount|cout)|prix|price/,
  surfaceExclue: /terrain|land|plot|jardin|garden|balcon|terrasse|terrace|loggia|exterieur|outdoor|annexe|parking|cave|total|min|max|from/,
  surface: /surface|superficie|area|floorsize|livingspace|sqm|^m2$|^size$|habitable/,
  annexes: /balcon|terrasse|terrace|jardin|garden|loggia|exterieur|outdoor/,
  pieces: /^(nbpieces|nombrepieces|pieces|rooms|numberofrooms|nbrooms|roomcount|nbrpieces|nbpiece)$/,
  typologie: /typolog|^typo$|^type$|^lottype$|^typelot$|^kind$|^categorie$|^category$|^nature$/,
  etage: /^(etage|floor|niveau|level|floornumber|numeroetage|etagenum|floorlevel)$/,
  ref: /^(ref|reference|numero|numerolot|lotnumber|lotnum|lotref|number|num|code|codelot|name|nom|label|titre|title|id|lot)$/,
  statut: /statut|status|availability|disponib|etat|state|commercialisation/,
  url: /^(url|link|href|permalink|lien|detailurl|urldetail|canonical)$/
};
const NON_DISPO = /vendu|sold|reserv|option|indispon|unavailable|bloqu|signe|acte|precommerc/i;
const MAISON = /maison|villa|individuel/i;
const NESTED = /offer|price|prix|pricing|tarif|surface|area|floorsize|caracteristique|characteristic|detail|attribute|info|data|lot|bien|property|feature/;

function trouverValeur(obj, test, parse, { exclure = null, profondeur = 1 } = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const c = cle(k);
    if (exclure && exclure.test(c)) continue;
    if (test.test(c)) { const p = parse(v, c); if (p != null) return { valeur: p, cle: c }; }
  }
  if (profondeur > 0) {
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && NESTED.test(cle(k))) {
        const r = trouverValeur(v, test, parse, { exclure, profondeur: profondeur - 1 });
        if (r) return r;
      }
      if (Array.isArray(v) && v.length === 1 && v[0] && typeof v[0] === 'object' && /offer/.test(cle(k))) {
        const r = trouverValeur(v[0], test, parse, { exclure, profondeur: profondeur - 1 });
        if (r) return r;
      }
    }
  }
  return null;
}

function prixDuLot(obj) {
  // on préfère un prix TTC à TVA 20 %, puis un prix à TVA réduite, puis HT
  const candidats = [];
  const visiter = (o, prof) => {
    for (const [k, v] of Object.entries(o)) {
      const c = cle(k);
      if (v && typeof v === 'object' && !Array.isArray(v) && prof > 0 && (NESTED.test(c) || RE.prix.test(c))) { visiter(v, prof - 1); continue; }
      if (!RE.prix.test(c) || RE.prixExclus.test(c)) continue;
      const p = parsePrix(v);
      if (p == null || p < 40000 || p > 5e6) continue;
      const tva = RE.prixHT.test(c) ? 'ht' : RE.prixReduit10.test(c) ? 0.1 : RE.prixReduit55.test(c) ? 0.055 : 0.2;
      candidats.push({ p, tva, aPartir: RE.prixAPartir.test(c), c });
    }
  };
  visiter(obj, 2);
  if (!candidats.length) return null;
  const rang = x => (x.tva === 0.2 ? 0 : x.tva === 0.1 ? 1 : x.tva === 0.055 ? 2 : 3) + (x.aPartir ? 0.5 : 0);
  const best = candidats.sort((a, b) => rang(a) - rang(b))[0];
  return best.tva === 'ht' ? { prix: best.p * 1.2, tva: 0.2, aPartir: best.aPartir } : { prix: best.p, tva: best.tva, aPartir: best.aPartir };
}

function objetVersLot(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const prix = prixDuLot(o);
  if (!prix) return null;
  const surf = trouverValeur(o, RE.surface, v => { const s = parseSurface(v); return s >= 9 && s <= 300 ? s : null; }, { exclure: RE.surfaceExclue, profondeur: 2 });
  if (!surf) return null;
  const statut = trouverValeur(o, RE.statut, v => (typeof v === 'string' || typeof v === 'boolean') ? v : null, { profondeur: 0 });
  if (statut && ((typeof statut.valeur === 'string' && NON_DISPO.test(statut.valeur)) || statut.valeur === false)) return null;
  if (o.available === false || o.disponible === false || o.isSold === true || o.sold === true) return null;
  const typeTxt = trouverValeur(o, RE.typologie, v => (typeof v === 'string' ? v : null), { profondeur: 1 });
  if (typeTxt && MAISON.test(typeTxt.valeur)) return null; // Jeanbrun : logement en immeuble collectif
  const pieces = trouverValeur(o, RE.pieces, v => { const n = parseFloat(v); return n >= 1 && n <= 8 ? n : null; }, { profondeur: 1 });
  const t = parseTypologie(typeTxt?.valeur || (typeof o.name === 'string' ? o.name : ''), pieces?.valeur);
  let annexes = 0;
  for (const [k, v] of Object.entries(o)) {
    const c = cle(k);
    if (RE.annexes.test(c) && !/nb|nombre|count|has|is|avec/.test(c)) { const s = parseSurface(v); if (s > 0 && s < 300) annexes += s; }
  }
  const etage = trouverValeur(o, RE.etage, parseEtage, { profondeur: 1 });
  const ref = trouverValeur(o, RE.ref, v => (typeof v === 'string' || typeof v === 'number') && String(v).length <= 40 ? String(v) : null, { profondeur: 0 });
  const url = trouverValeur(o, RE.url, v => (typeof v === 'string' && /^(https?:\/\/|\/)/.test(v) ? v : null), { profondeur: 0 });
  return {
    ref: ref?.valeur ?? null, typologie: t.typologie, pieces: t.pieces, surface: surf.valeur, annexes: annexes || null,
    etage: etage?.valeur ?? null, prixAffiche: prix.prix, tvaAffichee: prix.tva, typePrix: prix.aPartir ? 'a_partir_de' : 'lot',
    url: url?.valeur ?? null
  };
}

function lotsDepuisJSON(racine, { maxNoeuds = 300000 } = {}) {
  const lots = [], vus = new Set();
  let n = 0;
  const pile = [racine];
  while (pile.length && n < maxNoeuds) {
    const x = pile.pop(); n++;
    if (!x || typeof x !== 'object' || vus.has(x)) continue;
    vus.add(x);
    if (!Array.isArray(x)) { const lot = objetVersLot(x); if (lot) { lots.push(lot); continue; } }
    for (const v of Array.isArray(x) ? x : Object.values(x)) if (v && typeof v === 'object') pile.push(v);
  }
  return lots;
}

/* ---------- Données structurées embarquées dans la page ---------- */
function jsonEquilibre(texte, debut) {
  const ouv = texte[debut], ferm = ouv === '{' ? '}' : ']';
  let prof = 0, chaine = null, echap = false;
  for (let i = debut; i < texte.length && i - debut < 5e6; i++) {
    const ch = texte[i];
    if (chaine) { if (echap) echap = false; else if (ch === '\\') echap = true; else if (ch === chaine) chaine = null; continue; }
    if (ch === '"' || ch === "'") chaine = ch;
    else if (ch === ouv) prof++;
    else if (ch === ferm && --prof === 0) return texte.slice(debut, i + 1);
  }
  return null;
}
const essayerJSON = s => { try { return JSON.parse(s); } catch { return null; } };

function donneesEmbarquees($) {
  const sources = [];
  $('script[type="application/ld+json"]').each((_, s) => { const j = essayerJSON($(s).contents().text().trim()); if (j) sources.push({ type: 'jsonld', data: j }); });
  $('script[type="application/json"], script#__NEXT_DATA__').each((_, s) => { const j = essayerJSON($(s).contents().text().trim()); if (j) sources.push({ type: $(s).attr('id') === '__NEXT_DATA__' ? 'next' : 'json', data: j }); });
  $('script:not([src]):not([type="application/ld+json"]):not([type="application/json"])').each((_, s) => {
    const t = $(s).contents().text();
    if (t.length < 200 || !/(prix|price|surface|lot)/i.test(t)) return;
    for (const m of t.matchAll(/(?:=|:|\()\s*(?:JSON\.parse\(\s*)?([{[])/g)) {
      const bloc = jsonEquilibre(t, m.index + m[0].length - 1);
      if (bloc && bloc.length > 100) { const j = essayerJSON(bloc); if (j) sources.push({ type: 'script', data: j }); }
    }
  });
  $('[data-lots], [data-props], [data-json], [data-items], [data-biens], [data-programme], [data-component-props]').each((_, el) => {
    for (const [k, v] of Object.entries(el.attribs || {})) if (k.startsWith('data-') && /^[\s]*[{[]/.test(v)) { const j = essayerJSON(v); if (j) sources.push({ type: 'data-attr', data: j }); }
  });
  return sources;
}

/* ---------- Tableaux HTML « grille de prix » ---------- */
function lotsDepuisTableaux($) {
  const lots = [];
  $('table').each((_, t) => {
    const entetes = $(t).find('thead th, tr:first-child th, tr:first-child td').map((_, c) => cle($(c).text())).get();
    const col = re => entetes.findIndex(h => re.test(h));
    const iPrix = col(/prix|price|tarif/), iSurf = col(/surface|m2|superficie/);
    if (iPrix < 0 || iSurf < 0) return;
    const iTyp = col(/typ|piece/), iEt = col(/etage|niveau|floor/), iRef = col(/^lot|^n|ref|numero/), iExt = col(/balcon|terrasse|exterieur|jardin|annexe/);
    $(t).find('tbody tr, tr').slice(entetes.length ? 1 : 0).each((_, tr) => {
      const c = $(tr).find('td').map((_, td) => $(td).text().trim()).get();
      if (c.length < 2) return;
      const txt = c.join(' ');
      if (NON_DISPO.test(txt)) return;
      const prix = parsePrix(c[iPrix]), surface = parseSurface(c[iSurf]);
      if (!(prix >= 40000 && prix <= 5e6 && surface >= 9 && surface <= 300)) return;
      const t2 = parseTypologie(iTyp >= 0 ? c[iTyp] : '');
      const tva = /5[,.]5\s*%/.test(c[iPrix]) ? 0.055 : /10\s*%/.test(c[iPrix]) ? 0.1 : 0.2;
      lots.push({ ref: iRef >= 0 ? c[iRef] : null, typologie: t2.typologie, pieces: t2.pieces, surface, annexes: iExt >= 0 ? parseSurface(c[iExt]) : null,
        etage: iEt >= 0 ? parseEtage(c[iEt]) : null, prixAffiche: prix, tvaAffichee: tva, typePrix: 'lot', url: $(tr).find('a[href]').attr('href') || null });
    });
  });
  return lots;
}

/* ---------- Sélecteurs propres au promoteur ---------- */
function lotsDepuisSelecteurs($, s) {
  if (!s || !s.lot) return [];
  const lots = [];
  $(s.lot).each((_, el) => {
    const q = sel => (sel ? $(el).find(sel).first().text().trim() : '');
    const prixTxt = q(s.prix), prix = parsePrix(prixTxt), surface = parseSurface(q(s.surface));
    if (!(prix >= 40000 && surface >= 9) || NON_DISPO.test($(el).text())) return;
    const t = parseTypologie(q(s.typologie));
    lots.push({ ref: q(s.ref) || null, typologie: t.typologie, pieces: t.pieces, surface, annexes: s.annexes ? parseSurface(q(s.annexes)) : null,
      etage: parseEtage(q(s.etage)), prixAffiche: prix, tvaAffichee: /5[,.]5/.test(prixTxt) ? 0.055 : 0.2,
      typePrix: /partir/i.test(prixTxt) ? 'a_partir_de' : 'lot', url: s.lien ? $(el).find(s.lien).attr('href') || null : null });
  });
  return lots;
}

/* ---------- Métadonnées du programme ---------- */
const CP_VILLE = /\b((?:0[1-9]|[1-8]\d|9[0-5])\d{3}|97[1-6]\d{2})\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\- ]{1,40}?)(?=\s*(?:$|[,.|•·()\-–]|\s{2}))/;

function programmeDepuisPage($, url, sources) {
  const p = { url, nom: null, adresse: null, codePostal: null, ville: null, codeInsee: null, lat: null, lng: null, image: null, livraison: null, nbLogements: null };
  const lds = [];
  const aplatir = d => { if (Array.isArray(d)) d.forEach(aplatir); else if (d && typeof d === 'object') { lds.push(d); if (d['@graph']) aplatir(d['@graph']); } };
  sources.filter(s => s.type === 'jsonld').forEach(s => aplatir(s.data));
  const ld = lds.find(d => /Residence|ApartmentComplex|Product|Place|RealEstateListing|Accommodation|LandmarksOrHistoricalBuildings|House|Offer/i.test([].concat(d['@type'] || []).join(' '))) || {};
  const adr = ld.address || (ld.location && ld.location.address) || lds.map(d => d.address).find(Boolean) || {};
  const geo = ld.geo || (ld.location && ld.location.geo) || lds.map(d => d.geo).find(Boolean) || {};
  p.nom = ld.name || $('meta[property="og:title"]').attr('content') || $('h1').first().text() || $('title').text();
  p.nom = String(p.nom || '').replace(/\s*[|–-]\s*[^|–-]{2,40}$/, '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
  if (typeof adr === 'object') {
    p.adresse = adr.streetAddress || null; p.codePostal = adr.postalCode ? String(adr.postalCode).trim() : null; p.ville = adr.addressLocality || null;
  }
  if (geo.latitude && geo.longitude) { p.lat = +geo.latitude; p.lng = +geo.longitude; }
  if (!p.lat) {
    const la = $('meta[property="place:location:latitude"], meta[name="geo.position"]').attr('content');
    if (la && la.includes(';')) [p.lat, p.lng] = la.split(';').map(Number);
    else if (la) { p.lat = +la; p.lng = +$('meta[property="place:location:longitude"]').attr('content'); }
    const d = $('[data-lat][data-lng], [data-latitude][data-longitude]').first();
    if (!p.lat && d.length) { p.lat = +(d.attr('data-lat') || d.attr('data-latitude')); p.lng = +(d.attr('data-lng') || d.attr('data-longitude')); }
  }
  if (!p.codePostal) {
    const zones = [$('h1').text(), $('[class*="breadcrumb"], nav[aria-label*="riane" i]').text(), $('meta[name="description"]').attr('content'), $('title').text(), $('[class*="address"], [class*="adresse"], address').text()];
    for (const z of zones) { const m = espaces(z).match(CP_VILLE); if (m) { p.codePostal = m[1]; p.ville = p.ville || m[2].trim(); break; } }
  }
  if (!p.ville) {
    const m = espaces($('h1').text() + ' ' + $('title').text()).match(/\bà\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ'’\- ]{1,40}?)\s*\((\d{2,3})\)/);
    if (m) { p.ville = m[1].trim(); p.departementIndice = m[2]; }
  }
  p.images = perspectivesDepuisPage($, url, sources);
  p.image = p.images[0] || null;
  const texte = espaces($('body').text()).replace(/\s+/g, ' ');
  const liv = texte.match(/livraison\s*(?:prévue|prevue|estimée|estimee)?\s*:?\s*((?:1er|2e|3e|4e|2ème|3ème|4ème|premier|deuxième|troisième|quatrième)\s+trimestre\s+\d{4}|T[1-4]\s*\d{4}|(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+\d{4}|\d{4})/i);
  if (liv) p.livraison = liv[1];
  const nb = texte.match(/\b(\d{1,4})\s+(?:logements|appartements)\b/i);
  if (nb && +nb[1] >= 2 && +nb[1] <= 2000) p.nbLogements = +nb[1];
  return p;
}

/* ---------- Point d'entrée ---------- */
function extrairePage(html, url, { promoteur = {}, jsonIntercepte = [] } = {}) {
  const $ = cheerio.load(html);
  const sources = donneesEmbarquees($);
  jsonIntercepte.forEach(j => sources.push({ type: 'xhr', data: j.data }));
  const programme = programmeDepuisPage($, url, sources);
  let lots = [], origine = null;
  // lecteur propre au promoteur (réglé d'après son diagnostic), puis lecture générique
  const lecteur = require('./lecteurs').LECTEURS[promoteur.id];
  if (lecteur) {
    try {
      const r = lecteur({ $, html, url, json: jsonIntercepte });
      lots = Array.isArray(r) ? r : (r.lots || []);
      if (!Array.isArray(r) && r.programme) for (const [k, v] of Object.entries(r.programme)) if (v != null && v !== '') programme[k] = v;
      if (lots.length) origine = 'lecteur';
    } catch { lots = []; }
  }
  // lecteurSeul : la lecture générique se tromperait sur ce site (ex. Vinci : prix hors taxes pris pour un prix TTC),
  // une page que le lecteur dédié ne comprend pas est laissée de côté
  const generique = !(lecteur && promoteur.lecteurSeul);
  if (!lots.length && generique) for (const s of sources) { const l = lotsDepuisJSON(s.data); if (l.length) { lots.push(...l); origine = origine || s.type; } }
  if (!lots.length && generique) { lots = lotsDepuisTableaux($); if (lots.length) origine = 'tableau'; }
  if (!lots.length && generique && promoteur.selecteurs) { lots = lotsDepuisSelecteurs($, promoteur.selecteurs); if (lots.length) origine = 'selecteurs'; }
  // absolutisation des liens et dédoublonnage
  const vus = new Set();
  lots = lots.map(l => ({ ...l, url: l.url ? new URL(l.url, url).href : null })).filter(l => {
    const k = l.ref ? `ref:${l.ref}` : `${l.typologie}|${l.surface}|${l.etage}|${Math.round(l.prixAffiche)}`;
    if (vus.has(k)) return false; vus.add(k); return true;
  });
  // si la page publie des lots détaillés, les « à partir de » du même programme sont redondants
  if (lots.some(l => l.typePrix === 'lot')) lots = lots.filter(l => l.typePrix === 'lot');
  const tva = verifierTVA($, lots);
  return { programme, lots: tva.lots, origine, sources: sources.map(s => s.type), tva: tva.bilan };
}

/*
 * Contrôle de la TVA, pour tous les promoteurs, d'après la page elle-même :
 *  1. la page publie, pour un lot, un prix à TVA réduite ET un prix à TVA 20 % : on retient le prix à TVA 20 %
 *     (repéré par l'écart exact entre les deux : × 1,2 / 1,055, 1,2 / 1,07 ou 1,2 / 1,1) ;
 *  2. la page ne parle que de TVA réduite (5,5 %, 7 % ou « TVA réduite ») : le prix lu est un prix à TVA réduite,
 *     recalculé à partir du hors taxes ;
 *  3. un lot sans prix à TVA 20 % dans un programme vendu en bail réel solidaire ou en location-accession
 *     (BRS, PSLA) est écarté : ce prix est réservé à l'acquéreur occupant et ne vaut pas pour un investisseur.
 */
const TAUX_REDUITS = [0.055, 0.07, 0.1];
function texteUtile($) {
  const c = $.root().clone();
  c.find('script, style, noscript, nav, header, footer, [role="navigation"], [class*="menu"], [class*="footer"], [class*="header"]').remove();
  return c.text().replace(/[\s\u00a0\u202f]+/g, ' ');
}
function verifierTVA($, lots) {
  const bilan = { paires: 0, reduits: 0, occupant: 0 };
  if (!lots.length) return { lots, bilan };
  const tout = $.root().clone();
  tout.find('script, style, noscript').remove();
  const brut = tout.text().replace(/[\s  ]+/g, ' ');
  const utile = texteUtile($);
  // montants en euros de la page, dans l'ordre, avec le taux de TVA écrit avant (« Prix TVA 20 % : 183 583 € »)
  // ou juste après (« 183 583 € TVA 20 % »)
  const ETIQUETTE = /TVA\s*(?:à\s*|de\s*)?(5[,.]5|7|10|20)\s*%|TVA\s*(r[ée]duite)|TVA\s*(pleine|normale)/i;
  const tauxDe = t => !t ? null : t[1] ? +t[1].replace(',', '.') / 100 : t[2] ? 'reduite' : 0.2;
  const montants = [];
  for (const m of brut.matchAll(/(?<![\d°.,])(\d{1,3}(?:[ .]\d{3})+|\d{5,7})(?:,\d{1,2})?\s*€/g)) {
    const avant = brut.slice(Math.max(0, m.index - 40), m.index);
    const apres = brut.slice(m.index + m[0].length, m.index + m[0].length + 50);
    const pre = avant.match(new RegExp('(?:' + ETIQUETTE.source + ')(?:\\s*TTC)?[^\\d€]{0,6}$', 'i'));
    const suf = apres.match(new RegExp('^\\s*(?:TTC\\s*)?\\(?\\s*(?:en\\s*)?(?:' + ETIQUETTE.source + ')', 'i'));
    // une mention collée au « € » du montant précédent est celle du montant précédent ; suivie de « : », du suivant
    const preLibre = pre && !/€\s*(?:TTC\s*)?\(?\s*(?:en\s*)?$/i.test(avant.slice(0, pre.index));
    montants.push({ v: Math.round(parseFloat(m[1].replace(/[ .]/g, ''))), tva: (suf && !/^\s*:/.test(apres.slice(suf[0].length)) ? tauxDe(suf) : null) ?? (preLibre ? tauxDe(pre) : null) });
  }
  const egal = (a, b) => Math.abs(a - b) <= Math.max(5, b * 0.0006);
  const mentionReduite = /tva\s*(?:à\s*|de\s*)?(?:5[,.]5|7|10)\s*%|tva\s*r[ée]duite|taux\s*(?:de\s*tva\s*)?r[ée]duit/i.test(utile);
  const mention20 = /tva\s*(?:à\s*|de\s*)?20\s*%|tva\s*(?:pleine|normale)|ttc\s*20/i.test(utile);
  const occupant = /bail\s+r[ée]el\s+(?:et\s+)?solidaire|\bBRS\b|\bPSLA\b|location[- ]accession/i.test(utile);
  // taux réduit annoncé par la page : 5,5 %, sinon 7 %, sinon 10 % ; « TVA réduite » sans taux : 5,5 %
  const tauxPage = /tva\s*(?:à\s*|de\s*)?5[,.]5\s*%/i.test(utile) ? 0.055 : /tva\s*(?:à\s*|de\s*)?7\s*%/i.test(utile) ? 0.07 : /tva\s*(?:à\s*|de\s*)?10\s*%/i.test(utile) ? 0.1 : 0.055;
  const sortie = [];
  for (const l of lots) {
    const p = +l.prixAffiche;
    let tva = +l.tvaAffichee || 0.2, corrige = false;
    // le prix lu tel qu'il figure sur la page, avec ses voisins immédiats (les deux prix d'un lot sont côte à côte)
    const ici = montants.map((x, k) => k).filter(k => egal(montants[k].v, p));
    const tvaEcrite = ici.map(k => montants[k].tva).find(t => t != null);
    if (tvaEcrite != null) tva = tvaEcrite === 'reduite' ? tauxPage : tvaEcrite;
    if (tva < 0.2 || (tvaEcrite == null && !l.tvaSure && mentionReduite)) {
      // 1. paire « TVA réduite / TVA 20 % » : on retient le prix à TVA 20 % publié à côté
      const taux = tva < 0.2 ? [tva] : TAUX_REDUITS;
      for (const k of ici) {
        for (const n of [montants[k - 1], montants[k + 1]]) {
          if (!n || (n.tva != null && n.tva !== 0.2)) continue;
          const t = taux.find(t => egal(n.v, p / (1 + t) * 1.2));
          if (t != null) { l.prixAffiche = n.v; tva = 0.2; corrige = true; bilan.paires++; break; }
        }
        if (corrige) break;
      }
      if (corrige && !bilan.exemple) bilan.exemple = `${p} € → ${l.prixAffiche} € TVA 20 %`;
      // 2. sans prix à TVA 20 % publié : le prix réduit est gardé et recalculé depuis le hors taxes
      if (!corrige && tva === 0.2 && !mention20 && mentionReduite) {
        tva = tauxPage;
        // phrase de la page qui annonce la TVA réduite, pour le journal de collecte
        if (!bilan.exemple) { const m = utile.match(/.{0,70}(?:tva\s*(?:à\s*|de\s*)?(?:5[,.]5|7|10)\s*%|tva\s*r[ée]duite|taux\s*(?:de\s*tva\s*)?r[ée]duit).{0,50}/i); if (m) bilan.exemple = `« ${m[0].trim()} »`; }
      }
      if (!corrige && tva < 0.2) bilan.reduits++;
    }
    l.tvaAffichee = tva;
    // 3. prix réservé à l'acquéreur occupant (BRS, PSLA) : pas accessible à un investisseur
    if (occupant && tva < 0.1) { bilan.occupant++; bilan.reduits -= corrige ? 0 : 1; continue; }
    sortie.push(l);
  }
  return { lots: sortie, bilan };
}

module.exports = { extrairePage, verifierTVA, lotsDepuisJSON, objetVersLot, parsePrix, parseSurface, parseTypologie, parseEtage, programmeDepuisPage, lotsDepuisTableaux };
