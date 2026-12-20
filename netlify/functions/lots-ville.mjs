/* Lots affichés dans le HTML des pages ville (/investir-jeanbrun/<ville>).
   Même source et même moteur que /api/recherche : offre des promoteurs dans Netlify Blobs,
   pré-filtre bancaire, simulation Jeanbrun et sélection (au plus 3 lots par programme).
   Appelée par les edge functions pages-ville (insertion des lots) et sitemap (villes indexables).

   GET /api/lots-ville?page=<slug>   → lots et bloc HTML d'une page ville
   GET /api/lots-ville?liste=1       → résumé de toutes les pages ville (pour sitemap.xml) */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import api from '../lib/api.cjs';

const { chargerOffre, candidats, validerSaisie, selectionner, carte, J, NOMS } = api.interne;
const require = createRequire(import.meta.url);

const SITE = 'https://www.jeanbrun2027.com';
const MAX_LOTS = 9;
const RAYON_KM = 20;
// profil de repli si l'exemple de la page d'accueil (public/assets/lot-du-jour.js) est illisible
const PROFIL_REPLI = { revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000 };

/* ---------- Fichiers du site embarqués avec la fonction (included_files) ---------- */
const racines = () => [process.cwd(), process.env.LAMBDA_TASK_ROOT, path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..')].filter(Boolean);
function fichier(rel) {
  for (const r of racines()) {
    const p = path.join(r, rel);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
const lire = rel => { const p = fichier(rel); return p ? fs.readFileSync(p, 'utf8') : null; };

let facadeSVG = () => '';
try { const p = fichier('public/assets/facade.js'); if (p) facadeSVG = require(p).facadeSVG; } catch { /* illustration indisponible */ }

// Profil de l'exemple de la page d'accueil (lot du jour) : revenus, couple, enfants, apport
function profilAccueil() {
  const src = lire('public/assets/lot-du-jour.js') || '';
  const m = k => { const r = src.match(new RegExp(`${k}\\s*:\\s*(true|false|\\d+)`)); return r ? r[1] : null; };
  const revenus = +m('revenusNetsAnnuels'), enfants = m('enfants'), apport = m('apport'), couple = m('couple');
  if (!revenus || enfants == null || apport == null || couple == null) return PROFIL_REPLI;
  return { revenusNetsAnnuels: revenus, couple: couple === 'true', enfants: +enfants, apport: +apport };
}

// Pages ville : ville et département lus dans le lien vers le simulateur (/?ville=…&dep=…#recherche)
const DOSSIER = 'public/investir-jeanbrun';
function infosPage(html) {
  const dec = s => String(s || '').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');
  const m = html.match(/href="\/\?ville=([^&"]+)&amp;dep=([0-9AB]{2,3})/i) || html.match(/href="\/\?ville=([^&"]+)&dep=([0-9AB]{2,3})/i);
  if (m) return { ville: decodeURIComponent(dec(m[1]).replace(/\+/g, ' ')), dep: m[2].toUpperCase() };
  const c = html.match(/<li aria-current="page">([^<]+)<\/li>/);
  return c ? { ville: dec(c[1]).trim(), dep: null } : null;
}
function pagesVille() {
  const dossier = fichier(DOSSIER);
  if (!dossier) return null;
  return fs.readdirSync(dossier).filter(f => f.endsWith('.html') && f !== 'index.html').map(f => f.slice(0, -5)).sort();
}
const pageVille = slug => {
  if (!/^[a-z0-9-]{1,80}$/.test(slug || '') || slug === 'index') return null;
  const html = lire(`${DOSSIER}/${slug}.html`);
  return html ? infosPage(html) : null;
};

/* ---------- Sélection ---------- */
const normaliser = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bst\b/g, 'saint').replace(/[^a-z0-9]+/g, ' ').trim();
function haversineKm(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Centre de la commune : celui des programmes collectés, sinon la base officielle des communes (geo.api.gouv.fr)
const centres = new Map();
async function commune(offre, ville, dep) {
  const n = normaliser(ville);
  const c = [...offre.communes.values()].find(x => normaliser(x.nom) === n && (!dep || x.departement === dep));
  if (c && c.lat != null) return { insee: c.insee, nom: c.nom, departement: c.departement, lat: c.lat, lng: c.lng };
  const cle = `${n}|${dep || ''}`;
  if (!centres.has(cle)) {
    let r = null;
    try {
      const u = new URL('https://geo.api.gouv.fr/communes');
      u.searchParams.set('nom', ville); u.searchParams.set('fields', 'code,nom,centre,codeDepartement'); u.searchParams.set('boost', 'population'); u.searchParams.set('limit', '5');
      if (dep) u.searchParams.set('codeDepartement', dep);
      const res = await fetch(u, { signal: AbortSignal.timeout(3000) });
      const liste = res.ok ? await res.json() : [];
      const x = liste.find(y => normaliser(y.nom) === n) || liste[0];
      if (x && x.centre) r = { insee: x.code, nom: x.nom, departement: x.codeDepartement, lat: x.centre.coordinates[1], lng: x.centre.coordinates[0] };
    } catch { /* base des communes indisponible : on se limite au nom et au département */ }
    centres.set(cle, r);
  }
  return centres.get(cle) || { insee: c?.insee || null, nom: ville, departement: dep, lat: null, lng: null };
}

async function lotsDeLaVille(offre, ville, dep, saisie) {
  const c = await commune(offre, ville, dep);
  const eligibles = candidats(offre, { type: 'france' }, J.H); // lots en zone éligible, comme /api/recherche
  const dansVille = l => (c.insee && l.code_insee === c.insee) || normaliser(l.ville) === normaliser(ville);
  const paliers = [
    { nom: 'ville', test: dansVille },
    { nom: 'proche', test: l => c.lat != null && l.lat != null && haversineKm(c, l) <= RAYON_KM },
    { nom: 'departement', test: l => !!(dep || c.departement) && l.departement === (dep || c.departement) }
  ];
  // une seule carte pour deux lots identiques : même programme, typologie, surface, étage et prix
  const signature = l => [l.programme_id, l.typologie, l.surface, l.etage, l.prix_cible].join('|');
  const vus = new Set(), identiques = new Set(), retenus = [];
  for (const p of paliers) {
    if (retenus.length >= MAX_LOTS) break;
    const lots = eligibles.filter(l => {
      if (vus.has(l.id) || !p.test(l)) return false;
      vus.add(l.id);
      const sig = signature(l);
      if (identiques.has(sig)) return false;
      identiques.add(sig);
      return true;
    });
    if (!lots.length) continue;
    const sel = selectionner(saisie, lots, J.H); // tri par effort, au plus 3 lots par programme
    retenus.push(...sel.lots.slice(0, MAX_LOTS - retenus.length).map(x => ({ ...x, palier: p.nom })));
  }
  retenus.sort((a, b) => a.sim.effortMensuel - b.sim.effortMensuel || b.sim.enrichissementNet - a.sim.enrichissementNet);
  return { commune: c, lots: retenus };
}

/* ---------- Rendu (même carte que le simulateur, public/assets/app.js) ---------- */
const NF0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const eur = x => NF0.format(Math.round(x || 0)).replace(/\u202f/g, '\u00a0').replace('-', '−') + '\u00a0€';
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const nomPromoteur = c => String(c.promoteur || '').replace(/ \(.*\)$/, '');
// « Près de Bordeaux », « Près d’Aix-en-Provence » (élision devant une voyelle)
const pres = (v, majuscule = true) => `${majuscule ? 'P' : 'p'}rès ${/^[aeiouy]/.test(normaliser(v)) ? `d’${v}` : `de ${v}`}`;
function ligneLot(c) {
  const p = [];
  if (c.typologie) p.push(c.typologie === 'T1' ? 'Studio' : c.typologie);
  p.push(`${String(c.surface).replace('.', ',')} m²`);
  if (c.etage != null) p.push(c.etage === 0 ? 'rez-de-chaussée' : `${c.etage}${c.etage === 1 ? 'er' : 'e'} étage`);
  if (c.annexes) p.push(`${String(c.annexes).replace('.', ',')} m² d'extérieur`);
  return p.join(', ');
}
function lienPromoteur(lot) {
  const u = new URL(lot.lot_url || lot.programme_url);
  if (process.env.UTM_REDIRECTION !== '0') {
    u.searchParams.set('utm_source', 'jeanbrun2027');
    u.searchParams.set('utm_medium', 'comparateur');
    u.searchParams.set('utm_campaign', 'page-ville');
  }
  return u.href;
}
function carteHTML(c, villePage, autreCommune) {
  const img = (c.images || [])[0];
  const visuel = img
    ? `<div class="vignette" data-programme="${esc(c.programme)}"><img src="${esc(img)}" alt="Perspective du programme ${esc(c.programme)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="420" height="262"></div>`
    : `<div class="vignette" aria-hidden="true">${facadeSVG(c.programme)}</div>`;
  return `<article class="ligne" data-id="${esc(c.id)}">
      ${visuel}
      <div class="info">
        <p class="qui">${esc(c.promoteur)}${c.livraison ? `, livraison ${esc(c.livraison)}` : ''}</p>
        <h3>${esc(c.programme)}</h3>
        ${autreCommune ? `<p class="pres-de">${esc(pres(villePage))} : ${esc(c.ville)}</p>\n        ` : ''}<p class="lot">${esc(c.ville)}${c.codePostal ? ` (${esc(c.codePostal)})` : ''} : ${esc(ligneLot(c))}</p>
      </div>
      <div class="prix-c">
        <span class="montant">${c.typePrix === 'a_partir_de' ? 'dès ' : ''}${eur(c.prixCible)}<span class="badge-tva">TVA 10 %</span></span>
        <span class="detail"><span class="insec"><s>${eur(c.prixTTC20)}</s> à TVA 20 %</span>${c.grilleDu ? `<br><span class="grille">Prix de la grille du ${esc(new Date(c.grilleDu + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))}</span>` : ''}</span>
      </div>
      <div class="effort-c">
        <span class="montant">${eur(c.effortMensuel)} par mois</span>
        <span class="detail"><span class="gain">${eur(c.economieImpot)}</span> d'impôt en moins sur 9 ans<br>Loyer de ${eur(c.loyer)} par mois</span>
      </div>
      <div class="actions-c">
        <a class="bouton secondaire petit" href="${esc(c.lien)}" target="_blank" rel="sponsored nofollow noopener" aria-label="Voir le lot ${esc(c.ref || '')} du programme ${esc(c.programme)} chez ${esc(nomPromoteur(c))} (nouvel onglet)">Voir le lot</a>
      </div>
    </article>`;
}
const foyer = p => `${p.couple ? 'un couple' : 'une personne seule'}${p.enfants ? ` avec ${p.enfants} enfant${p.enfants > 1 ? 's' : ''}` : ' sans enfant'}`;
const lienSimu = (ville, dep) => `/?ville=${encodeURIComponent(ville)}${dep ? `&amp;dep=${encodeURIComponent(dep)}` : ''}#recherche`;

function rendre({ ville, dep, slug, cartes, profil }) {
  const aujourdhui = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });
  const simu = lienSimu(ville, dep);
  if (!cartes.length) {
    return { html: `<p class="lots-ville-vide">Aucun programme neuf éligible pour le moment ${esc(pres(ville, false))}. <a href="${simu}">Lancer une simulation</a></p>`, jsonld: null };
  }
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'ItemList',
    name: `Appartements neufs éligibles au Jeanbrun à ${ville}`,
    url: `${SITE}/investir-jeanbrun/${slug}`,
    numberOfItems: cartes.length,
    itemListElement: cartes.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: `${c.programme} – ${ligneLot(c)}, ${c.ville}`, url: c.lien }))
  };
  const html = `<style>.lots-ville{margin:18px 0 10px}.lots-ville .pres-de{margin:0 0 2px;font-size:13px;font-weight:700;color:var(--bleu-vif,#1E5EFF)}.lots-ville-note{font-size:14px;color:var(--gris,#66768C)}</style>
<div class="liste lots-ville" id="lots-ville">
    ${cartes.map(x => x.html).join('\n    ')}
</div>
<p class="lots-ville-note">Lots mis à jour le ${esc(aujourdhui)}. Les chiffres sont calculés pour ${esc(foyer(profil))}, ${eur(profil.revenusNetsAnnuels)} de revenus nets par an et ${eur(profil.apport)} d'apport ; <a href="${simu}">faites votre propre simulation pour votre situation</a>.</p>
<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>
<script src="/assets/facade.js" defer></script>
<script src="/assets/lots-ville.js" defer></script>`;
  return { html, jsonld };
}

async function resultatPage(offre, saisie, profil, slug, ville, dep) {
  const { commune: c, lots } = await lotsDeLaVille(offre, ville, dep, saisie);
  const noms = { ...NOMS, ...offre.promoteurs };
  const cartes = lots.map(x => {
    const k = carte(x, 'page-ville', noms);
    k.lien = lienPromoteur(x.lot);
    const autre = x.palier !== 'ville';
    return { ...k, html: carteHTML({ ...k }, ville, autre), autre };
  });
  const r = rendre({ ville, dep, slug, cartes, profil });
  return {
    slug, ville, departement: dep || c.departement || null, insee: c.insee,
    url: `${SITE}/investir-jeanbrun/${slug}`,
    programmes: new Set(lots.map(x => x.lot.programme_id)).size,
    lots: cartes.length,
    communesVoisines: [...new Set(cartes.filter(k => k.autre).map(k => k.ville))],
    indexable: cartes.length > 0,
    html: r.html
  };
}

const json = (data, status = 200, cdn = 'public, s-maxage=600, stale-while-revalidate=300') =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': cdn } });

export default async (req) => {
  try {
    const u = new URL(req.url);
    const profil = profilAccueil();
    const { saisie, erreurs } = validerSaisie({ ...profil, effortMensuel: J.H.selection.effortMax, localisation: { type: 'france' } });
    if (erreurs.length) throw new Error('Profil invalide : ' + erreurs.join(', '));
    const offre = await chargerOffre();
    if (!offre.lots.length) return json({ erreur: 'Offre indisponible' }, 503, 'no-store');

    if (u.searchParams.get('liste')) {
      const slugs = pagesVille();
      if (!slugs) return json({ erreur: 'Pages ville introuvables' }, 500, 'no-store');
      const pages = [];
      for (const slug of slugs) {
        const p = pageVille(slug);
        if (!p) continue;
        const { html, ...r } = await resultatPage(offre, saisie, profil, slug, p.ville, p.dep);
        pages.push(r);
      }
      return json({ maj: offre.maj, profil, pages });
    }

    const slug = String(u.searchParams.get('page') || '').toLowerCase();
    const p = pageVille(slug) || (u.searchParams.get('ville') ? { ville: String(u.searchParams.get('ville')).slice(0, 80), dep: (u.searchParams.get('dep') || '').slice(0, 3).toUpperCase() || null } : null);
    if (!p || !/^[a-z0-9-]{1,80}$/.test(slug)) return json({ erreur: 'Page ville inconnue' }, 404, 'no-store');
    return json({ maj: offre.maj, ...(await resultatPage(offre, saisie, profil, slug, p.ville, p.dep)) });
  } catch (e) {
    console.error(e);
    return json({ erreur: 'Erreur interne' }, 500, 'no-store');
  }
};

export const config = { path: '/api/lots-ville' };
