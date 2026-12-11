'use strict';
/* Noms affichés des promoteurs (collectés et fictifs de démonstration) */
const { PROMOTEURS } = require('../../config/promoteurs');
const { PROMOTEURS_DEMO } = require('../../config/demo');

module.exports = { NOMS: { ...PROMOTEURS_DEMO, ...Object.fromEntries(PROMOTEURS.map(p => [p.id, p.nom])) } };
