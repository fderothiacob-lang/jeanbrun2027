'use strict';
/* Audience des cinq sites, comptée par le site lui-même (sans Google ni cookie), pour le widget de suivi.
 * assets/mesure.js envoie une visite par page affichée à /api/visite ; /api/audience rend les totaux.
 * Rien n'est lu ni écrit dans le navigateur pour ce comptage. L'adresse IP n'est pas conservée : elle sert, avec le navigateur
 * et la date, à une empreinte qui change chaque jour. « visiteurs » sur 7 jours est donc la somme des visiteurs de chaque jour.
 * Clé du magasin « visites » : AAAAMMJJ_<site>_<empreinte>_<g|x>_<article ou -> (g : arrivée depuis Google).
 * Les jours passés sont gardés une fois comptés (magasin « audience »), le détail est effacé par la purge. */
const { magasin } = require('./stockage');
const { hmac } = require('./secret');
const { estRobot, lireCle } = require('./clics');

// « Le prêt immobilier en clair » n'a pas encore son nom de domaine : il est compté à son adresse Netlify (satellites/pret-en-clair/site.js)
const hoteNetlify = s => new URL(s.netlify[0]).hostname;
const SITES = [['jeanbrun-relance', 'jeanbrun-relance.fr'], ['primoaccedant', 'primoaccedant.com'], ['lmnp-locationnue', 'lmnp-locationnue.fr'], ['tout-le-neuf', 'mon-appartement-neuf.com'], ['pret-en-clair', hoteNetlify(require('../../satellites/pret-en-clair/site'))]];
const siteDeOrigine = o => { try { const u = new URL(o); return u.protocol === 'https:' ? (SITES.find(([, h]) => h === u.hostname.replace(/^www\./, '')) || [])[0] : undefined; } catch { return undefined; } };
const jourParis = t => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const compact = j => j.replace(/-/g, '');
const JOURS = 14;
const derniersJours = t => { const [a, m, j] = jourParis(t).split('-').map(Number); return Array.from({ length: JOURS }, (_, i) => new Date(Date.UTC(a, m - 1, j - (JOURS - 1 - i))).toISOString().slice(0, 10)); };

async function enregistrerVisite(req, ip, maintenant = Date.now()) {
  const site = siteDeOrigine(req.headers.get('origin'));
  if (!site || !ip || estRobot(req)) return false;
  const texte = await req.text();
  if (texte.length > 1000) return false;
  let v; try { v = JSON.parse(texte); } catch { return false; }
  if (!v || typeof v.p !== 'string') return false;
  const jour = jourParis(maintenant), article = (v.p.match(/^\/actualites\/([a-z0-9-]{1,120})\/?$/) || [])[1] || '-';
  const empreinte = await hmac(`visite|${jour}|${ip}|${req.headers.get('user-agent')}`, 16);
  await magasin('visites').ecrire(`${compact(jour)}_${site}_${empreinte}_${v.g === 1 ? 'g' : 'x'}_${article}`, 1);
  return true;
}

function compterJour(cles) {
  const s = Object.fromEntries(SITES.map(([id]) => [id, { v: new Set(), g: new Set(), a: {} }]));
  for (const k of cles) {
    const [, site, qui, source, article] = k.split('_'), c = s[site];
    if (!c) continue;
    c.v.add(qui); if (source === 'g') c.g.add(qui);
    if (article && article !== '-') (c.a[article] ||= new Set()).add(qui);
  }
  return Object.fromEntries(Object.entries(s).map(([id, c]) => [id, { v: c.v.size, g: c.g.size, a: Object.fromEntries(Object.entries(c.a).map(([k, x]) => [k, x.size])) }]));
}

/* Clics vers les promoteurs (magasin « clics », voir clics.js), robots écartés, rangés par site d'origine et par jour de Paris :
 * n = clics, q = personnes différentes ce jour-là. Le site est lu dans le contenu du clic ; les jours passés sont gardés une fois comptés. */
const SITE_DU_CLIC = { 'residence-principale': 'primoaccedant', 'tout-le-neuf': 'tout-le-neuf' }; // le reste (recherche, lot du jour, étude) : Jeanbrun Relance
const instantDeCle = k => { const m = String(k).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-/); return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) : null; };
async function compterClics(jours) {
  const garde = magasin('audience'), clics = magasin('clics'), comptes = {};
  await Promise.all(jours.slice(0, -1).map(async j => { const c = await garde.lire(`clics-${j}`).catch(() => null); if (c) comptes[j] = c; }));
  const aCompter = jours.filter(j => !comptes[j]), vus = {};
  for (const j of aCompter) { comptes[j] = {}; vus[j] = {}; }
  // les clés sont datées en temps universel : un jour de Paris commence la veille au soir
  const dates = new Set(aCompter.flatMap(j => [j, new Date(Date.parse(j) - 864e5).toISOString().slice(0, 10)]).map(compact));
  const cles = (await Promise.all([...dates].map(d => clics.lister(`${d}-`)))).flat().map(k => ({ k, c: lireCle(k), t: instantDeCle(k) })).filter(x => x.t && !x.c.robot && vus[jourParis(x.t)]);
  for (let i = 0; i < cles.length; i += 50) await Promise.all(cles.slice(i, i + 50).map(async ({ k, c, t }) => {
    const v = await clics.lire(k).catch(() => null), site = SITE_DU_CLIC[v?.origine] || 'jeanbrun-relance', j = jourParis(t);
    const s = (comptes[j][site] ||= { n: 0, q: 0 }), qui = (vus[j][site] ||= new Set());
    s.n++; qui.add(c.visiteur || k); s.q = qui.size;
  }));
  await Promise.all(aCompter.filter(j => j !== jours.at(-1)).map(j => garde.ecrire(`clics-${j}`, comptes[j]).catch(() => null)));
  return jours.map(j => comptes[j]);
}

const decoder = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');
async function titre(site, slug) {
  const p = await magasin('articles').lire(`${site}__${slug}`).catch(() => null);
  const m = p && String(p.corps).match(/<title>([^<]+)<\/title>/);
  return m ? decoder(m[1]).trim().slice(0, 90) : null; // article inconnu ou retiré : ignoré
}

async function lireAudience({ maintenant = Date.now() } = {}) {
  const jours = derniersJours(maintenant), garde = magasin('audience'), visites = magasin('visites');
  const comptes = await Promise.all(jours.map(async (j, i) => {
    const fini = i < JOURS - 1; // aujourd'hui change encore
    if (fini) { const c = await garde.lire(`jour-${j}`).catch(() => null); if (c) return c; }
    const c = compterJour(await visites.lister(`${compact(j)}_`));
    if (fini) await garde.ecrire(`jour-${j}`, c).catch(() => null);
    return c;
  }));
  const clics = await compterClics(jours);
  const somme = (l, f) => l.reduce((t, c) => t + (f(c) || 0), 0), avant = comptes.slice(0, 7), semaine = comptes.slice(7);
  const sites = SITES.map(([id]) => ({ id, semaine: somme(semaine, c => c[id]?.v), avant: somme(avant, c => c[id]?.v), google: somme(semaine, c => c[id]?.g), googleJour: comptes[JOURS - 1][id]?.g || 0, jours: comptes.map(c => c[id]?.v || 0),
    clics: clics.map(c => c[id]?.n || 0), cliqueurs: clics.map(c => c[id]?.q || 0) }));
  // les articles les plus lus, 4 par site, sur les jours donnés
  const plusLus = async periode => { const articles = []; for (const [id, hote] of SITES) {
    const vues = {};
    for (const c of periode) for (const [k, n] of Object.entries(c[id]?.a || {})) vues[k] = (vues[k] || 0) + n;
    const tries = Object.entries(vues).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12);
    const noms = await Promise.all(tries.map(([k]) => titre(id, k)));
    tries.map(([k, n], i) => ({ site: id, titre: noms[i], url: `https://${/\.netlify\.app$/.test(hote) ? '' : 'www.'}${hote}/actualites/${k}`, vues: n })).filter(a => a.titre).slice(0, 4).forEach(a => articles.push(a));
  } return articles.sort((a, b) => b.vues - a.vues); };
  const [articles, articlesJour] = [await plusLus(semaine), await plusLus(comptes.slice(-1))];
  return { etat: 'ok', maj: new Date(maintenant).toISOString(), jours, sites, articles, articlesJour };
}

// Le détail des visites ne sert plus une fois la période de 14 jours passée
async function purgerVisites(maintenant = Date.now()) {
  const limite = compact(derniersJours(maintenant)[0]), m = magasin('visites');
  const cles = (await m.lister()).filter(k => k.slice(0, 8) < limite);
  for (let i = 0; i < cles.length; i += 50) await Promise.all(cles.slice(i, i + 50).map(k => m.supprimer(k)));
  return cles.length;
}
module.exports = { enregistrerVisite, lireAudience, purgerVisites, SITES };
