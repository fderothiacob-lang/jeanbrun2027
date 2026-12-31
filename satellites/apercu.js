'use strict';
/* Aperçus des sites satellites (fichiers servis tels quels, sans réécriture d'adresse ni relais /actualites/) :
 *   avecIndex(html)            les liens vers un dossier visent son index.html
 *   actualitesFixes(cle, dir)  les actualités du site rendues en pages fixes dans dir/actualites/ */
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');

const avecIndex = h => h.replace(/(href)="((?!https?:|\/|#|mailto:|data:)[^"?#]*\/|\.\/)((?:[?#][^"]*)?)"/g, (_, a, u, q) => `${a}="${u === './' ? '' : u}index.html${q}"`);

function actualitesFixes(cle, sortie) {
  const A = require(path.join(R, 'scripts/articles.js'));
  const tous = A.charger(cle);
  if (!tous.length) return 0;
  const p = A.rendre(cle, tous);
  // liens absolus du site rendus relatifs
  const relatif = (h, pre) => h.replace(/(href|src)="\/(?!\/)([^"]*)"/g, (_, a, u) => {
    const [chemin, ancre = ''] = u.split('#');
    const c = /^actualites\/[a-z0-9-]+$/.test(chemin) ? chemin + '/' : chemin;
    return `${a}="${pre}${c}${ancre ? '#' + ancre : ''}"`;
  }).replace(`${pre}assets/mesure.js`, `${pre}assets/vide.js`);
  fs.mkdirSync(path.join(sortie, 'actualites'), { recursive: true });
  fs.writeFileSync(path.join(sortie, 'actualites/index.html'), avecIndex(relatif(p.index, '../')));
  for (const a of tous) {
    fs.mkdirSync(path.join(sortie, 'actualites', a.slug), { recursive: true });
    fs.writeFileSync(path.join(sortie, 'actualites', a.slug, 'index.html'), avecIndex(relatif(p[a.slug], '../../')));
  }
  fs.writeFileSync(path.join(sortie, 'assets/vide.js'), '');
  return tous.length;
}
module.exports = { avecIndex, actualitesFixes };
