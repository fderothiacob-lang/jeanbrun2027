'use strict';
/* Recopie le modèle de grille de prix (test/fixtures/flux/modele-vide.xlsx, produit par scripts/modele-grille.py)
   dans la page d'administration, qui le sert à /admin/modele-grille-prix.xlsx.
     python3 scripts/modele-grille.py test/fixtures/flux/modele-vide.xlsx && node scripts/embarquer-modele.js */
const fs = require('fs');
const path = require('path');
const chemin = path.join(__dirname, '../src/plateforme/admin-ui.js');
const A = require(chemin);
const b64 = fs.readFileSync(path.join(__dirname, '../test/fixtures/flux/modele-vide.xlsx')).toString('base64');
fs.writeFileSync(chemin, `"use strict";\n/* Page d’administration servie par la fonction admin (chaînes embarquées : rien à lire sur disque une fois déployé) */\nmodule.exports = {\n  html: ${JSON.stringify(A.html)},\n  js: ${JSON.stringify(A.js)},\n  // modèle de grille de prix (Excel) encodé en base64 : scripts/modele-grille.py puis scripts/embarquer-modele.js\n  modeleGrille: ${JSON.stringify(b64)}\n};\n`);
console.log(`Modèle embarqué dans la page d'administration (${Math.round(b64.length / 1024)} Ko).`);
