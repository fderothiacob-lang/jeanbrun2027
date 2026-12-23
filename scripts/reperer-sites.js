'use strict';
/*
 * Repérage du site public de promoteurs connus par leur seul nom (avant de les ajouter à la collecte).
 * Pour chaque nom : adresses plausibles (indications données + variantes du nom en .fr et .com), résolution DNS,
 * puis lecture de la seule page d'accueil des adresses qui existent. Une adresse est retenue si la page parle
 * d'immobilier et porte le nom du promoteur (titre, nom du site ou texte). Lecture seule, une page par adresse.
 * Le résultat est écrit dans le journal : un tableau lisible puis des lignes REPERAGE_B64 (JSON compressé).
 *
 *   node scripts/reperer-sites.js scripts/reperage-noms.json
 */
const dns = require('node:dns/promises');
const zlib = require('node:zlib');
const fs = require('node:fs');

const UA = process.env.SCRAPER_USER_AGENT || 'Jeanbrun2027Bot/1.0 (+https://www.jeanbrun-relance.fr/robot)';
const entree = JSON.parse(fs.readFileSync(process.argv[2] || 'scripts/reperage-noms.json', 'utf8'));

const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' et ').replace(/[^a-z0-9]+/g, ' ').trim();
const GENERIQUES = new Set(['groupe', 'group', 'promotion', 'promotions', 'immobilier', 'immobiliere', 'immo', 'developpement', 'sa', 'sas', 'france', 'residences', 'residence', 'patrimoine', 'invest', 'investissement', 'habitat', 'idf', 'o', 'le', 'la', 'les', 'de', 'du', 'des', 'et', 'x', 'conseil', 'partenaires', 'neuf', 'vefa']);
const VIDES = [/domain (is )?for sale/i, /ce (nom de )?domaine (est|a ete)/i, /nom de domaine (est )?(a vendre|en vente|disponible)/i, /sedoparking|sedo\.com|parkingcrew|bodis\.com|dan\.com|afternic/i, /site en construction/i, /coming soon/i, /under construction/i, /index of \//i, /default web site page|welcome to nginx|apache2 (ubuntu|debian) default page|it works!/i, /this domain (has been|is) (registered|parked)/i, /domaine (a ete )?(reserve|enregistre) (chez|par|aupres)/i];
const MOTS_IMMO = /immobili|logement|appartement|programme|residence|promoteur|promotion|vefa|maison|habitat|investi|lmnp|patrimoine/;

function variantes(nom) {
  const mots = norm(nom).split(' ').filter(Boolean);
  const coeur = mots.filter(m => !GENERIQUES.has(m));
  const c = coeur.length ? coeur : mots;
  const bases = new Set([mots.join(''), mots.join('-'), c.join(''), c.join('-')]);
  for (const s of ['promotion', 'immobilier', 'immo', 'groupe', 'habitat', 'residences', 'developpement', 'patrimoine']) {
    bases.add(`${c.join('')}-${s}`); bases.add(`${c.join('')}${s}`);
  }
  bases.add(`groupe-${c.join('')}`); bases.add(`groupe${c.join('')}`);
  const hotes = [];
  for (const b of bases) if (b.length >= 2 && b.length <= 60) for (const tld of ['fr', 'com']) hotes.push(`${b}.${tld}`);
  return hotes;
}

async function existe(hote) {
  try { await dns.lookup(hote); return true; } catch { return false; }
}

async function lire(url) {
  const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'fr-FR,fr;q=0.9' }, signal: AbortSignal.timeout(15000) });
  const type = r.headers.get('content-type') || '';
  const texte = /html|text/.test(type) ? (await r.text()).slice(0, 400000) : '';
  return { statut: r.status, url: r.url, texte };
}

function examiner(nom, page) {
  const h = page.texte;
  const titre = (h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '';
  const meta = n => (h.match(new RegExp(`<meta[^>]+(?:name|property)=["']${n}["'][^>]*content=["']([^"']*)`, 'i')) || h.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${n}["']`, 'i')) || [])[1] || '';
  const description = meta('description') || meta('og:description');
  const siteName = meta('og:site_name');
  const corps = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const nT = norm(`${titre} ${siteName}`), nC = norm(`${description} ${corps}`).slice(0, 200000);
  const mots = norm(nom).split(' ').filter(Boolean);
  const coeur = mots.filter(m => !GENERIQUES.has(m));
  const cles = coeur.length ? coeur : mots;
  const present = t => cles.every(m => new RegExp(`(^| )${m}( |$)`).test(t)) || t.replace(/ /g, '').includes(cles.join(''));
  const vide = VIDES.some(r => r.test(norm(h.slice(0, 20000))) || r.test(h.slice(0, 20000))) && h.length < 60000;
  const compte = re => (nC.match(re) || []).length;
  return {
    titre: titre.replace(/\s+/g, ' ').trim().slice(0, 120), description: description.replace(/\s+/g, ' ').trim().slice(0, 200),
    nomTitre: present(nT), nomTexte: present(nC), immo: MOTS_IMMO.test(nT + ' ' + nC.slice(0, 60000)), vide,
    indices: {
      neuf: compte(/programme(s)? neuf|logement(s)? neuf|immobilier neuf|vefa|pinel|jeanbrun|nouveau(x)? programme/g),
      lmnp: compte(/lmnp|loueur meuble|residence(s)? (de )?services|ehpad|residence(s)? senior|etudiant|tourisme|coliving|gestionnaire/g),
      ancien: compte(/malraux|monument(s)? historique|deficit foncier|renovation|rehabilitation|nue propriete|demembrement/g),
      cgp: compte(/conseiller(s)? en gestion|cgp|cgpi|plateforme|distribut|commercialisat|partenaires? (cgp|conseillers)|reseau de conseillers/g)
    }
  };
}

async function pool(taches, n) {
  const res = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < taches.length) { const k = i++; res[k] = await taches[k](); } }));
  return res;
}

async function reperer(e) {
  const candidats = [...new Set([...(e.indications || []), ...variantes(e.nom)])];
  const hotes = [];
  for (const c of candidats) {
    for (const h of [`www.${c}`, c]) if (await existe(h)) { hotes.push(h); break; }
    if (hotes.length >= 10) break;
  }
  const essais = [];
  for (const h of hotes) {
    let page = null, erreur = null;
    for (const proto of ['https', 'http']) {
      try { page = await lire(`${proto}://${h}/`); break; } catch (err) { erreur = (err.cause && err.cause.code) || err.message; }
    }
    if (!page) { essais.push({ hote: h, erreur }); continue; }
    const ex = page.statut < 400 ? examiner(e.nom, page) : null;
    const score = !ex || ex.vide ? 0 : (ex.nomTitre ? 6 : 0) + (ex.nomTexte ? 3 : 0) + (ex.immo ? 2 : 0) + ((e.indications || []).includes(h.replace(/^www\./, '')) ? 1 : 0);
    essais.push({ hote: h, statut: page.statut, url: page.url, score, ...(ex || {}) });
    if (score >= 11) break; // nom dans le titre et le texte, page immobilière : inutile d'aller plus loin
  }
  essais.sort((a, b) => (b.score || 0) - (a.score || 0));
  const meilleur = essais[0] && essais[0].score >= 8 ? essais[0] : null;
  return { id: e.id, nom: e.nom, site: meilleur ? new URL(meilleur.url).origin : null, sur: meilleur ? (meilleur.score >= 11 ? 'oui' : 'probable') : 'non', meilleur, autres: essais.slice(meilleur ? 1 : 0, 4).map(x => ({ hote: x.hote, statut: x.statut, url: x.url, score: x.score, titre: x.titre, erreur: x.erreur })), hotesTestes: hotes.length };
}

(async () => {
  const debut = Date.now();
  const res = await pool(entree.map(e => () => reperer(e).catch(err => ({ id: e.id, nom: e.nom, site: null, sur: 'non', erreur: err.message }))), 12);
  for (const r of res) {
    const m = r.meilleur;
    console.log(`${r.sur.padEnd(8)} ${r.nom.padEnd(40)} ${(r.site || '—').padEnd(45)} ${m ? `« ${m.titre} » neuf ${m.indices.neuf} lmnp ${m.indices.lmnp} ancien ${m.indices.ancien} cgp ${m.indices.cgp}` : r.autres.map(a => `${a.hote}(${a.statut || a.erreur},${a.score ?? '-'})`).join(' ')}`);
  }
  const n = s => res.filter(r => r.sur === s).length;
  console.log(`\n${res.length} noms en ${Math.round((Date.now() - debut) / 1000)} s : ${n('oui')} sites sûrs, ${n('probable')} probables, ${n('non')} non trouvés`);
  const b = zlib.gzipSync(JSON.stringify(res), { level: 9 }).toString('base64');
  const morceaux = b.match(/.{1,7000}/g) || [];
  morceaux.forEach((m, i) => console.log(`REPERAGE_B64 ${i + 1}/${morceaux.length} ${m}`));
})();
