'use strict';
/*
 * Prépare une offre fictive pour le serveur de développement (npm run dev) :
 * programmes de démonstration dans data/demo.db, puis publication dans data/blobs/ (jamais dans Netlify).
 */
const path = require('path');
process.env.DB_PATH = path.join(__dirname, '../data/demo.db');
process.env.STOCKAGE = 'fichiers';
require('fs').mkdirSync(path.join(__dirname, '../data'), { recursive: true });
require('./seed-demo.js');
require('./exporter-offre.js').publier({ demo: true, forcer: true })
  .then(() => console.log('Offre de démonstration prête : lancez « npm run dev ».'))
  .catch(e => { console.error(e); process.exit(1); });
