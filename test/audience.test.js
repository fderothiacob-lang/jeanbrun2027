'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
process.env.STOCKAGE = 'fichiers'; process.env.STOCKAGE_DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'audience-'));
const { JSDOM } = require('jsdom');
const { enregistrerVisite, lireAudience, purgerVisites } = require('../src/plateforme/audience');
const { magasin } = require('../src/plateforme/stockage');
const T = Date.parse('2027-01-10T12:00:00Z'), J = 864e5;
const voir = (origin, p, { ip = '1.1.1.1', g = 0, t = T, ua = 'Mozilla/5.0 (iPhone) Safari' } = {}) => enregistrerVisite(new Request('https://www.jeanbrun-relance.fr/api/visite', { method: 'POST', headers: { origin, 'user-agent': ua }, body: JSON.stringify({ p, g }) }), ip, t);
const P = 'https://www.primoaccedant.com', L = 'https://lmnp-locationnue.fr';
test('audience : visiteurs par jour et par site, robots et origines inconnues écartés', async () => {
  await magasin('articles').ecrire('primoaccedant__vefa', { corps: '<title>Acheter sur plan &amp; PTZ</title>' });
  assert.ok(await voir(P, '/', { g: 1 })); assert.ok(await voir(P, '/actualites/vefa')); assert.ok(await voir(P, '/actualites/vefa/'));
  assert.ok(await voir(P, '/actualites/vefa', { ip: '2.2.2.2' })); assert.ok(await voir(P, '/', { t: T - J })); assert.ok(await voir(P, '/', { t: T - 8 * J }));
  assert.ok(await voir(L, '/actualites/invente'));
  assert.ok(await voir('https://www.mon-appartement-neuf.com', '/'));
  assert.ok(await voir('https://lepret-immobilier-en-clair.netlify.app', '/')); assert.ok(!await voir('https://autre.netlify.app', '/'));
  assert.ok(!await voir('https://exemple.com', '/')); assert.ok(!await voir(P, '/', { ua: 'Googlebot/2.1' })); assert.ok(!await voir(P, 5));
  const cles = await magasin('visites').lister(); assert.ok(cles.every(k => !k.includes('1.1.1.1')));
  const empreintes = new Set(cles.filter(k => k.includes('_primo') ).map(k => k.split('_')[2])); assert.strictEqual(empreintes.size, 4); // 2 visiteurs le jour même, puis une empreinte neuve chaque jour
  const a = await lireAudience({ maintenant: T }), s = Object.fromEntries(a.sites.map(x => [x.id, x]));
  assert.deepStrictEqual([a.etat, a.jours.at(-1), s.primoaccedant.semaine, s.primoaccedant.avant, s.primoaccedant.google, s.primoaccedant.jours.at(-1), s['lmnp-locationnue'].semaine], ['ok', '2027-01-10', 3, 1, 1, 2, 1]);
  assert.strictEqual(s.primoaccedant.googleJour, 1); assert.deepStrictEqual(a.articlesJour, a.articles); assert.strictEqual(s['tout-le-neuf'].semaine, 1); assert.strictEqual(s['pret-en-clair'].semaine, 1);
  assert.deepStrictEqual(a.articles, [{ site: 'primoaccedant', titre: 'Acheter sur plan & PTZ', url: `${P}/actualites/vefa`, vues: 2 }]);
});
test('audience : minuit à Paris, puis purge au-delà de 14 jours', async () => {
  await voir(L, '/', { ip: '3.3.3.3', t: Date.parse('2027-01-10T23:30:00Z') });
  const a = await lireAudience({ maintenant: Date.parse('2027-01-10T23:40:00Z') });
  assert.strictEqual(a.jours.at(-1), '2027-01-11'); assert.strictEqual(a.sites[2].jours.at(-1), 1);
  const total = (await magasin('visites').lister()).length; assert.strictEqual(await purgerVisites(T + 30 * J), total);
  assert.strictEqual((await magasin('visites').lister()).length, 0);
});
test('audience : clics vers les promoteurs par site, robots écartés, jour de Paris', async () => {
  const { cleClic } = require('../src/plateforme/clics');
  const clic = (date, origine, visiteur, robot) => magasin('clics').ecrire(cleClic({ date: new Date(date), promoteurId: 'icade', programmeId: 'p1', visiteur, robot }), { origine });
  await clic('2027-02-10T09:00:00Z', 'tout-le-neuf', 'aaa'); await clic('2027-02-10T09:01:00Z', 'tout-le-neuf', 'aaa'); await clic('2027-02-10T09:02:00Z', 'residence-principale', 'bbb');
  await clic('2027-02-10T09:03:00Z', 'lot-du-jour', 'ccc'); await clic('2027-02-10T09:04:00Z', 'tout-le-neuf', 'ddd', true);
  await clic('2027-02-09T23:30:00Z', 'etude', 'ccc'); await clic('2027-02-08T12:00:00Z', 'recherche', 'eee');
  for (const passage of [1, 2]) { // le second passage relit les jours gardés
    const s = Object.fromEntries((await lireAudience({ maintenant: Date.parse('2027-02-10T12:00:00Z') })).sites.map(x => [x.id, x]));
    assert.deepStrictEqual([s['tout-le-neuf'].clics.at(-1), s['tout-le-neuf'].cliqueurs.at(-1), s.primoaccedant.clics.at(-1), s['jeanbrun-relance'].clics.slice(-3), s['lmnp-locationnue'].clics.at(-1)], [2, 1, 1, [1, 0, 2], 0], `passage ${passage}`);
  }
});
test('mesure.js : visite envoyée sans rien écrire, sauf refus, domaine de test ou GPC', () => {
  const js = fs.readFileSync(path.join(__dirname, '../public/assets/mesure.js'), 'utf8');
  const ouvrir = (url, { choix, gpc } = {}) => {
    const w = new JSDOM('<body></body>', { url, referrer: 'https://www.google.fr/', runScripts: 'outside-only' }).window, envois = [];
    if (choix) w.localStorage.setItem('consentement-mesure', JSON.stringify({ valeur: choix, date: new Date().toISOString() }));
    if (gpc) Object.defineProperty(w.navigator, 'globalPrivacyControl', { value: true });
    const n = w.localStorage.length; w.fetch = (u, o) => { envois.push([u, o.body]); return Promise.resolve(); }; w.eval(js);
    assert.strictEqual(w.localStorage.length, n); assert.strictEqual(w.document.cookie, ''); return envois;
  };
  assert.deepStrictEqual(ouvrir(`${P}/actualites/vefa`), [['https://www.jeanbrun-relance.fr/api/visite', '{"p":"/actualites/vefa","g":1}']]);
  assert.strictEqual(ouvrir('https://www.jeanbrun-relance.fr/')[0][0], '/api/visite');
  assert.strictEqual(ouvrir('https://www.mon-appartement-neuf.com/')[0][0], 'https://www.jeanbrun-relance.fr/api/visite');
  assert.strictEqual(ouvrir(`${P}/`, { choix: 'non' }).length, 0); assert.strictEqual(ouvrir(`${P}/`, { gpc: true }).length, 0);
  assert.strictEqual(ouvrir('https://x--primoneuf.netlify.app/').length, 0); assert.strictEqual(ouvrir('https://lepret-immobilier-en-clair.netlify.app/').length, 1);
});
