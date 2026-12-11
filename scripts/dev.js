'use strict';
/*
 * Serveur de développement : reproduit le site Netlify sur http://localhost:8888
 * (fichiers de public/, fonctions de netlify/functions/ aux mêmes adresses, stockage dans data/blobs/).
 * Préparer une offre de démonstration : npm run demo:local
 */
require('dotenv').config();
process.env.STOCKAGE = process.env.STOCKAGE || 'fichiers';
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.AFFICHER_CODES = process.env.AFFICHER_CODES || '1';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'dev';
process.env.APP_SECRET = process.env.APP_SECRET || 'secret-de-developpement-uniquement';
const http = require('http');
const fs = require('fs');
const path = require('path');
const api = require('../src/plateforme/api');

const PUBLIC = path.join(__dirname, '../public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.ico': 'image/x-icon', '.json': 'application/json' };

/* mêmes chemins que les config.path des fonctions */
const ROUTES = [
  [/^\/api\/meta$/, 'meta'], [/^\/api\/localisations$/, 'localisations'], [/^\/api\/recherche$/, 'recherche'],
  [/^\/go\/(?<rid>[^/]+)\/(?<lotId>[^/]+)$/, 'go'],
  [/^\/api\/leads$/, 'leadsCreer'], [/^\/api\/leads\/(?<id>[^/]+)\/verifier$/, 'leadsVerifier'], [/^\/api\/leads\/(?<id>[^/]+)\/renvoyer$/, 'leadsRenvoyer'],
  [/^\/api\/etude\/(?<id>[^/]+)$/, 'etude'], [/^\/admin(\/.*)?$/, 'admin']
];

function fichierStatique(chemin) {
  let rel = decodeURIComponent(chemin);
  if (rel.endsWith('/')) rel += 'index.html';
  const candidats = [rel, rel + '.html'];
  for (const c of candidats) {
    const f = path.normalize(path.join(PUBLIC, c));
    if (f.startsWith(PUBLIC) && fs.existsSync(f) && fs.statSync(f).isFile()) return f;
  }
  return null;
}

async function gerer(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  for (const [motif, nom] of ROUTES) {
    const m = url.pathname.match(motif);
    if (!m) continue;
    const corps = ['GET', 'HEAD'].includes(req.method) ? undefined : await new Promise(ok => { const b = []; req.on('data', d => b.push(d)); req.on('end', () => ok(Buffer.concat(b))); });
    const requete = new Request(url, { method: req.method, headers: req.headers, body: corps });
    const reponse = await api[nom](requete, { params: m.groups || {}, ip: req.socket.remoteAddress });
    res.writeHead(reponse.status, Object.fromEntries(reponse.headers));
    res.end(Buffer.from(await reponse.arrayBuffer()));
    return;
  }
  const f = fichierStatique(url.pathname) || null;
  if (!f) { res.writeHead(404, { 'content-type': TYPES['.html'] }); return fs.createReadStream(path.join(PUBLIC, '404.html')).pipe(res); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}

const PORT = +(process.env.PORT || 8888);
http.createServer((req, res) => gerer(req, res).catch(e => { console.error(e); res.writeHead(500); res.end('Erreur'); }))
  .listen(PORT, () => console.log(`Jeanbrun2027 (développement) : http://localhost:${PORT}  ·  administration : http://localhost:${PORT}/admin`));
