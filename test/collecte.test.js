'use strict';
process.env.DB_PATH = ':memory:';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { ouvrir } = require('../src/db');
const { collecterPromoteur } = require('../src/scraper/run');

const fx = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
let serveur, base, variante = 'initiale';

test.before(async () => {
  ouvrir();
  process.argv.push('--demo-en-memoire');
  require('../scripts/seed-demo.js'); // communes de test (zonage)
  serveur = http.createServer((req, res) => {
    const pages = {
      '/robots.txt': `User-agent: *\nDisallow: /espace-client\nSitemap: ${base}/sitemap_index.xml`,
      '/sitemap_index.xml': `<?xml version="1.0"?><sitemapindex><sitemap><loc>${base}/sitemap-programmes.xml</loc></sitemap></sitemapindex>`,
      '/sitemap-programmes.xml': `<?xml version="1.0"?><urlset>${['/programmes/jardins-du-lac', '/programmes/belvedere', '/programmes/villa-marine', '/actualites/salon', '/espace-client/programme-prive'].map(u => `<url><loc>${base}${u}</loc></url>`).join('')}</urlset>`,
      '/programmes/jardins-du-lac': variante === 'initiale' ? fx('programme-next.html') : fx('programme-next.html').replace(/"status":"available","url":"\/programmes\/jardins-du-lac\/lot-a102"/, '"status":"vendu"'),
      '/programmes/belvedere': fx('programme-jsonld.html'),
      '/programmes/villa-marine': fx('programme-tableau.html'),
      '/actualites/salon': '<html><body>Salon de l’immobilier</body></html>'
    };
    const p = pages[req.url];
    res.writeHead(p ? 200 : 404, { 'content-type': req.url.endsWith('.xml') ? 'application/xml' : 'text/html; charset=utf-8' }).end(p || 'introuvable');
  });
  await new Promise(r => serveur.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${serveur.address().port}`;
});
test.after(() => serveur.close());

const promoteur = () => ({ id: 'test-prom', nom: 'Promoteur test', site: base, actif: true, inclure: ['programme'], exclure: ['actualit'], listes: [], rendu: false, maxProgrammes: 50, delaiMs: 0 });

test('collecte complète : sitemaps, robots.txt, extraction, normalisation TVA 10 %', async () => {
  const r = await collecterPromoteur(promoteur(), { journal: { log() {}, warn() {}, error() {} } });
  assert.strictEqual(r.statut, 'ok');
  assert.strictEqual(r.programmes, 3);
  assert.strictEqual(r.lots, 4, 'T4 et lots au-delà de 300 000 € TTC écartés');
  assert.strictEqual(r.horsPerimetre, 3);
  const d = ouvrir();
  const lot = d.prepare("SELECT l.*, p.zone, p.departement FROM lots l JOIN programmes p ON p.id = l.programme_id WHERE l.ref = 'A102'").get();
  assert.strictEqual(lot.prix_cible, Math.round(238000 / 1.2 * 1.1));
  assert.strictEqual(lot.departement, '33');
  assert.ok(lot.zone, 'zone ABC résolue depuis le code postal');
  const prog = d.prepare("SELECT images FROM programmes WHERE url LIKE '%jardins-du-lac'").get();
  assert.ok(JSON.parse(prog.images).length >= 4, 'perspectives enregistrées');
  assert.strictEqual(d.prepare("SELECT COUNT(*) n FROM programmes WHERE url LIKE '%espace-client%'").get().n, 0, 'robots.txt respecté');
});

test('un lot vendu disparaît de l’offre à la collecte suivante', async () => {
  variante = 'vendu';
  await new Promise(r => setTimeout(r, 5)); // horodatage distinct
  await collecterPromoteur(promoteur(), { journal: { log() {}, warn() {}, error() {} } });
  const l = ouvrir().prepare("SELECT actif FROM lots WHERE ref = 'A102'").get();
  assert.strictEqual(l.actif, 0);
});
