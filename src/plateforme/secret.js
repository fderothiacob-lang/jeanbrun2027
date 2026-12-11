'use strict';
/*
 * Clé secrète du site (signature des liens d'étude, empreinte des codes, anonymisation des adresses IP).
 * Variable APP_SECRET si elle est renseignée ; sinon une clé aléatoire est créée au premier appel
 * et conservée dans le stockage du site (une seule clé, même si plusieurs fonctions démarrent en même temps).
 */
const crypto = require('crypto');
const { magasin } = require('./stockage');

let enCache = null;
async function secret() {
  if (process.env.APP_SECRET && process.env.APP_SECRET.length >= 16) return process.env.APP_SECRET;
  if (enCache) return enCache;
  const m = magasin('config');
  let s = await m.lire('secret');
  if (!s) {
    await m.ecrireSiNouveau('secret', crypto.randomBytes(32).toString('hex'));
    s = await m.lire('secret');
  }
  if (!s || s.length < 32) throw new Error('Clé secrète indisponible');
  enCache = s;
  return s;
}
const hmac = async (texte, longueur = 64) => crypto.createHmac('sha256', await secret()).update(String(texte)).digest('hex').slice(0, longueur);

module.exports = { secret, hmac };
