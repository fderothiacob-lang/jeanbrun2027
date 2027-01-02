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

/* Le site « Mon premier appartement neuf » (satellites/primo-neuf) est aussi servi par le site principal à
 * /mon-premier-appartement-neuf/ : l'article PTZ 2027 y renvoie, et la page lit l'API sur le même domaine. */
function integrerPremierAppartement(dossier) {
  require('child_process').execFileSync(process.execPath, [path.join(RACINE, 'satellites/primo-neuf/build.js')], { stdio: 'inherit' });
  const url = 'https://www.jeanbrun-relance.fr/mon-premier-appartement-neuf/';
  const villes = (fs.readFileSync(path.join(RACINE, 'public/index.html'), 'utf8').match(/<nav class="pied-villes"[\s\S]*?<\/nav>/) || [''])[0];
  const html = fs.readFileSync(path.join(RACINE, 'dist/primo-neuf/index.html'), 'utf8')
    .replace(/(<meta name="description"[^>]*>)/, `$1\n<link rel="canonical" href="${url}">`)
    // mêmes liens vers les pages ville que dans le pied de page des autres pages du site
    .replace('</style>', '\n.pied-villes{padding:22px 0;border-bottom:1px solid rgba(255,255,255,.12)}\n.pied-villes ul{grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px 24px}\n</style>')
    .replace(/<div class="pied-legal">/, m => `${villes}\n    ${m}`);
  if (!html.includes(url)) throw new Error('balise canonical non insérée dans la page Mon premier appartement neuf');
  const cible = path.join(dossier, 'public/mon-premier-appartement-neuf');
  fs.mkdirSync(cible, { recursive: true });
  fs.writeFileSync(path.join(cible, 'index.html'), html);
}

function preparerDepot(dossier) {
  fs.rmSync(dossier, { recursive: true, force: true });
  fs.mkdirSync(dossier, { recursive: true });
  copier(path.join(RACINE, 'public'), path.join(dossier, 'public'));
  copier(path.join(RACINE, 'netlify/functions'), path.join(dossier, 'netlify/functions'));
  copier(path.join(RACINE, 'netlify/lib'), path.join(dossier, 'netlify/lib'));
  if (fs.existsSync(path.join(RACINE, 'netlify/edge-functions'))) copier(path.join(RACINE, 'netlify/edge-functions'), path.join(dossier, 'netlify/edge-functions'));
  integrerPremierAppartement(dossier);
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
