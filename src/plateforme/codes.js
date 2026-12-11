'use strict';
/* Codes de vérification à usage unique (e-mail et SMS), conservés sous forme d'empreinte */
const crypto = require('crypto');
const { magasin } = require('./stockage');
const { hmac } = require('./secret');

const DUREE_MIN = 10, TENTATIVES_MAX = 5, DELAI_RENVOI_S = 60, ENVOIS_MAX = 4;
const empreinte = (leadId, canal, code) => hmac(`${leadId}|${canal}|${code}`);
const cle = (leadId, canal) => `${leadId}_${canal}`;

async function creerCode(leadId, canal) {
  const m = magasin('codes');
  const prec = (await m.lire(cle(leadId, canal))) || { envois: [] };
  if (prec.envois.length >= ENVOIS_MAX) return { ok: false, erreur: 'Nombre maximal d’envois atteint. Réessayez plus tard ou contactez-nous.' };
  const dernier = prec.envois[prec.envois.length - 1];
  if (dernier) {
    const ecoule = (Date.now() - Date.parse(dernier)) / 1000;
    if (ecoule < DELAI_RENVOI_S) return { ok: false, erreur: `Patientez ${Math.ceil(DELAI_RENVOI_S - ecoule)} secondes avant un nouvel envoi.`, attente: Math.ceil(DELAI_RENVOI_S - ecoule) };
  }
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await m.ecrire(cle(leadId, canal), {
    empreinte: await empreinte(leadId, canal, code), expire: new Date(Date.now() + DUREE_MIN * 60000).toISOString(),
    tentatives: 0, envois: [...prec.envois, new Date().toISOString()], verifie: prec.verifie || null
  });
  return { ok: true, code, dureeMin: DUREE_MIN };
}

async function verifierCode(leadId, canal, saisi) {
  const m = magasin('codes');
  const c = await m.lire(cle(leadId, canal));
  if (!c) return { ok: false, erreur: 'Aucun code en attente : demandez un nouvel envoi.' };
  if (c.verifie) return { ok: true, deja: true };
  if (Date.parse(c.expire) < Date.now()) return { ok: false, erreur: 'Ce code a expiré : demandez un nouvel envoi.' };
  if (c.tentatives >= TENTATIVES_MAX) return { ok: false, erreur: 'Trop de tentatives : demandez un nouveau code.' };
  const code = String(saisi || '').replace(/\D/g, '');
  const bon = code.length === 6 && crypto.timingSafeEqual(Buffer.from(await empreinte(leadId, canal, code)), Buffer.from(c.empreinte));
  if (!bon) {
    c.tentatives++;
    await m.ecrire(cle(leadId, canal), c);
    const reste = TENTATIVES_MAX - c.tentatives;
    return { ok: false, erreur: reste > 0 ? `Code incorrect. Encore ${reste} essai${reste > 1 ? 's' : ''}.` : 'Code incorrect. Demandez un nouveau code.' };
  }
  c.verifie = new Date().toISOString();
  await m.ecrire(cle(leadId, canal), c);
  return { ok: true };
}

module.exports = { creerCode, verifierCode, DUREE_MIN };
