'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
process.env.STOCKAGE = 'fichiers'; process.env.STOCKAGE_DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'articles-'));
const A = require('../scripts/articles');
const { magasin } = require('../src/plateforme/stockage');

test('articles : tous les articles du dépôt passent le contrôle', () => {
  assert.deepStrictEqual(A.verifier(Object.keys(A.SITES).flatMap(A.charger)), []);
});
test('articles : publication, page servie, sitemap et page absente', async () => {
  const { default: servir } = await import('../netlify/functions/articles.mjs');
  const lire = async u => { const r = await servir(new Request('https://x.test' + u)); return [r.status, await r.text(), r.headers.get('content-type')]; };
  for (const [site, S] of Object.entries(A.SITES)) {
    const l = A.charger(site); if (!l.length) continue;
    await A.publier(site, l);
    const base = site === 'jeanbrun-relance' ? '/actualites' : `/api/articles/${site}`;
    for (const u of ['', '/']) assert.strictEqual((await lire(base + u))[0], 200);
    const [st, h] = await lire(`${base}/${l[0].slug}`);
    assert.strictEqual(st, 200); assert.ok(h.includes(`<link rel="canonical" href="${S.url}/actualites/${l[0].slug}">`));
    assert.strictEqual((h.match(/<h1/g) || []).length, 1); assert.ok(h.includes('href="/actualites/"'));
    const sm = await lire(`${base}/sitemap.xml`); assert.match(sm[2], /application\/xml/); assert.ok(sm[1].includes(l[0].slug));
    assert.strictEqual((await lire(`${base}/inconnu`))[0], 404); assert.strictEqual((await lire(`${base}/manifeste`))[0], 404);
  }
});
test('articles : un article retiré du dépôt disparaît du site', async () => {
  const l = A.charger('jeanbrun-relance'), m = magasin('articles');
  await A.publier('jeanbrun-relance', [...l, { ...l[0], slug: 'temporaire', requete: 'temporaire' }]);
  assert.ok(await m.lire('jeanbrun-relance__temporaire'));
  await A.publier('jeanbrun-relance', l);
  assert.strictEqual(await m.lire('jeanbrun-relance__temporaire'), null);
});
