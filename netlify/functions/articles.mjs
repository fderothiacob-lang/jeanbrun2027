/* Articles des sites du réseau, enregistrés dans Netlify Blobs par scripts/articles.js (aucun redéploiement).
   /actualites/…              articles de Jeanbrun Relance
   /api/articles/<site>/…     articles d'un satellite, relayés par son fichier _redirects */
import api from '../lib/api.cjs';

const SITES = ['jeanbrun-relance', 'primoaccedant', 'lmnp-locationnue', 'tout-le-neuf', 'pret-en-clair'];
const reponse = (corps, status, type, cdn) => new Response(corps, { status, headers: {
  'content-type': `${type}; charset=utf-8`, 'cache-control': 'public, max-age=0, must-revalidate', 'netlify-cdn-cache-control': cdn } });
const absent = () => reponse('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="robots" content="noindex"><title>Page introuvable</title><p>Cette page n\'existe pas. <a href="/actualites/">Voir tous les articles</a></p></html>', 404, 'text/html', 'public, s-maxage=60');

export default async (req) => {
  try {
    const chemin = new URL(req.url).pathname, m = chemin.match(/^\/api\/articles\/([a-z-]+)(\/.*)?$/);
    const site = m ? m[1] : 'jeanbrun-relance';
    const page = (m ? m[2] || '' : chemin.replace(/^\/actualites/, '')).replace(/^\/+|\/+$/g, '').replace(/\.html$/, '') || 'index';
    if (!SITES.includes(site) || !/^([a-z0-9-]{1,120}|sitemap\.xml)$/.test(page) || page === 'manifeste') return absent();
    const p = await api.interne.magasin('articles').lire(`${site}__${page}`);
    if (!p) return absent();
    return reponse(p.corps, 200, page === 'sitemap.xml' ? 'application/xml' : 'text/html', 'public, s-maxage=600, stale-while-revalidate=600');
  } catch (e) {
    console.error(e);
    return reponse('Page momentanément indisponible.', 503, 'text/plain', 'no-store');
  }
};

export const config = { path: ['/actualites', '/actualites/*', '/api/articles/*'] };
