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

test('rythme de collecte : un jour sur trois depuis le 2 janvier 2027, semaine et fraîcheur', () => {
  const C = require('../config/collecte');
  const j = s => new Date(s + 'T03:30:00Z');
  assert.deepStrictEqual(['2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-08', '2027-01-31', '2027-02-01', '2026-12-30'].map(s => C.jourDeCollecte(j(s))),
    [true, false, false, true, true, false, true, true]);
  assert.strictEqual(C.prochaineCollecte(j('2027-01-03')), '2027-01-05');
  // un passage tous les trois jours tombe une seule fois du lundi au mercredi, chaque semaine
  for (let s = 0; s < 8; s++) {
    let n = 0;
    for (let d = 0; d < 7; d++) { const x = new Date(Date.UTC(2027, 0, 4 + 7 * s + d, 3, 30)); if (C.jourDeCollecte(x) && C.debutDeSemaine(x)) n++; }
    assert.strictEqual(n, 1, `semaine ${s}`);
  }
  // une collecte manquée est tolérée, pas deux
  assert.ok(C.FRAICHEUR_JOURS > C.INTERVALLE_JOURS && C.FRAICHEUR_JOURS < 2 * C.INTERVALLE_JOURS);
});
