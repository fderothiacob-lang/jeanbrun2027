'use strict';
/*
 * Moteur du site (simulateur v10.7, copie conforme et non modifiée) avec, en plus de ses exports,
 * deux fonctions internes utiles au comparateur : resultatFoncier et impotPV.
 * Dans la page, build.js fait la même chose en ajoutant ces deux lignes au moteur embarqué.
 */
const fs = require('fs');
const path = require('path');
const AJOUT = '\nmodule.exports.resultatFoncier = resultatFoncier; module.exports.impotPV = impotPV;';
const src = fs.readFileSync(path.join(__dirname, '../../src/engine/simulateur-v10_7.js'), 'utf8');
const m = { exports: {} };
new Function('module', 'exports', src + AJOUT)(m, m.exports);
module.exports = m.exports;
module.exports.AJOUT = AJOUT;
