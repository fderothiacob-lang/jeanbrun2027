'use strict';
/*
 * Assemble l'API (src/plateforme/api.js et toutes ses dépendances npm) en un seul fichier : netlify/lib/api.cjs.
 * Les fonctions de netlify/functions/ importent ce fichier : elles fonctionnent même quand Netlify
 * n'installe pas les dépendances (dépôt par glisser-déposer).
 *
 *   node scripts/construire-fonctions.js                 met à jour netlify/lib/api.cjs
 *   node scripts/construire-fonctions.js --depot <dossier>  prépare en plus un dossier prêt à déposer sur Netlify
 */
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const RACINE = path.join(__dirname, '..');
const SORTIE = path.join(RACINE, 'netlify/lib/api.cjs');

async function assembler() {
  await esbuild.build({
    entryPoints: [path.join(RACINE, 'src/plateforme/api.js')],
    outfile: SORTIE, bundle: true, platform: 'node', target: 'node22', format: 'cjs',
    legalComments: 'none', logLevel: 'warning',
    // la base SQLite ne sert qu'à la collecte : elle ne doit jamais entrer dans les fonctions
    plugins: [{ name: 'sans-sqlite', setup(b) { b.onResolve({ filter: /^node:sqlite$/ }, () => ({ errors: [{ text: 'node:sqlite ne doit pas être utilisé par les fonctions' }] })); } }],
    banner: { js: '/* Fichier généré par scripts/construire-fonctions.js : ne pas modifier à la main. */' }
  });
  console.log(`API assemblée : ${path.relative(RACINE, SORTIE)} (${Math.round(fs.statSync(SORTIE).size / 1024)} Ko)`);
}

function copier(source, cible) {
  fs.cpSync(source, cible, { recursive: true });
}

function preparerDepot(dossier) {
  fs.rmSync(dossier, { recursive: true, force: true });
  fs.mkdirSync(dossier, { recursive: true });
  copier(path.join(RACINE, 'public'), path.join(dossier, 'public'));
  copier(path.join(RACINE, 'netlify/functions'), path.join(dossier, 'netlify/functions'));
  copier(path.join(RACINE, 'netlify/lib'), path.join(dossier, 'netlify/lib'));
  if (fs.existsSync(path.join(RACINE, 'netlify/edge-functions'))) copier(path.join(RACINE, 'netlify/edge-functions'), path.join(dossier, 'netlify/edge-functions'));
  // pas de commande de construction : tout est déjà assemblé
  const toml = fs.readFileSync(path.join(RACINE, 'netlify.toml'), 'utf8').replace(/^\s*command = .*\n/m, '');
  fs.writeFileSync(path.join(dossier, 'netlify.toml'), toml);
  console.log(`Dossier prêt à déposer sur Netlify : ${dossier}`);
}

(async () => {
  await assembler();
  const i = process.argv.indexOf('--depot');
  if (i > 0) preparerDepot(path.resolve(process.argv[i + 1] || path.join(RACINE, 'dist/netlify')));
})().catch(e => { console.error(e.message); process.exit(1); });
