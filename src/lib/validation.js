'use strict';
/* Contrôles des coordonnées saisies dans le tunnel : nom, prénom, e-mail, mobile */
const dns = require('dns').promises;
const { parsePhoneNumberFromString } = require('libphonenumber-js/max');

/* ---------- Nom et prénom ---------- */
const FAUX_NOMS = new Set(['test', 'testt', 'toto', 'titi', 'tata', 'tutu', 'azerty', 'qwerty', 'asdf', 'aaa', 'xxx', 'xyz', 'abc', 'nom', 'prenom',
  'name', 'firstname', 'lastname', 'anonyme', 'anonymous', 'inconnu', 'personne', 'moi', 'bonjour', 'hello', 'non', 'oui', 'null', 'undefined', 'admin', 'fake', 'mickey', 'mouse']);

function validerNom(brut, { champ = 'nom' } = {}) {
  const s = String(brut || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > 50) return { ok: false, erreur: `Le ${champ} doit compter entre 2 et 50 caractères.` };
  if (!/^\p{L}[\p{L}'’\- ]*\p{L}$/u.test(s)) return { ok: false, erreur: `Le ${champ} ne doit contenir que des lettres, espaces, tirets ou apostrophes.` };
  const plat = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  if (FAUX_NOMS.has(plat) || /(.)\1\1/.test(plat) || (plat.length >= 5 && !/[aeiouy]/.test(plat))) return { ok: false, erreur: `Merci d'indiquer votre vrai ${champ}.` };
  // majuscule à chaque mot, sauf les particules (de, du, des, la, le, d') suivies d'un autre mot
  const PARTICULES = new Set(['de', 'du', 'des', 'la', 'le', "d'", 'd’']);
  const mots = s.toLowerCase().split(' ');
  const capital = mots.map((m, i) => (i < mots.length - 1 && PARTICULES.has(m)) ? m
    : m.replace(/(^|['’-])(\p{L})/gu, (x, a, b) => a + b.toUpperCase())).join(' ');
  return { ok: true, valeur: capital };
}

/* ---------- E-mail ---------- */
const JETABLES = new Set(['yopmail.com', 'yopmail.fr', 'yopmail.net', 'mailinator.com', 'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com', '10minutemail.com',
  '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'throwawaymail.com', 'trashmail.com', 'trashmail.fr', 'getnada.com', 'nada.email', 'maildrop.cc',
  'dispostable.com', 'fakeinbox.com', 'mailnesia.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'jetable.org', 'spambox.us', 'tempr.email', 'discard.email',
  'moakt.com', 'mytemp.email', 'tempmailo.com', 'burnermail.io', 'mail.tm', 'linshiyouxiang.net', 'cool.fr.nf', 'courriel.fr.nf', 'speed.1s.fr', 'mail-temporaire.fr', 'crazymailing.com']);
const COQUILLES = {
  'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmail.fr': 'gmail.com', 'gmail.co': 'gmail.com', 'gmaill.com': 'gmail.com', 'gnail.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.fe': 'hotmail.fr', 'hotmai.fr': 'hotmail.fr', 'homail.fr': 'hotmail.fr',
  'yahou.fr': 'yahoo.fr', 'yaho.fr': 'yahoo.fr', 'yahoo.fe': 'yahoo.fr', 'orange.f': 'orange.fr', 'orage.fr': 'orange.fr', 'wanado.fr': 'wanadoo.fr', 'wanadoo.f': 'wanadoo.fr',
  'outlok.fr': 'outlook.fr', 'outlok.com': 'outlook.com', 'outloo.fr': 'outlook.fr', 'iclod.com': 'icloud.com', 'icoud.com': 'icloud.com', 'free.f': 'free.fr', 'sfr.f': 'sfr.fr', 'laposte.fe': 'laposte.net', 'laposte.fr': 'laposte.net'
};

/* true : le domaine reçoit du courrier ; false : il n'existe pas ou n'a ni MX ni A ; null : réponse DNS indisponible (on laisse passer) */
async function domaineRecoitMail(domaine) {
  const delai = () => new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('délai DNS'), { code: 'DELAI' })), 3000));
  const definitif = e => e && (e.code === 'ENOTFOUND' || e.code === 'ENODATA');
  try {
    const mx = await Promise.race([dns.resolveMx(domaine), delai()]);
    if (mx && mx.length) return true;
  } catch (e) {
    if (!definitif(e)) return null;
    if (e.code === 'ENOTFOUND') return false;
  }
  try { const a = await Promise.race([dns.resolve4(domaine), delai()]); return a && a.length ? true : false; }
  catch (e) { return definitif(e) ? false : null; }
}

async function validerEmail(brut, { verifierDNS = true } = {}) {
  const s = String(brut || '').trim().toLowerCase();
  if (s.length > 120 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(s) || s.includes('..'))
    return { ok: false, erreur: "Cette adresse e-mail n'est pas valide." };
  const domaine = s.split('@')[1];
  if (COQUILLES[domaine]) return { ok: false, erreur: `Vouliez-vous dire ${s.split('@')[0]}@${COQUILLES[domaine]} ?`, suggestion: `${s.split('@')[0]}@${COQUILLES[domaine]}` };
  if (JETABLES.has(domaine)) return { ok: false, erreur: 'Merci d’utiliser une adresse e-mail personnelle durable (les adresses jetables ne sont pas acceptées).' };
  if (verifierDNS) {
    const ok = await domaineRecoitMail(domaine);
    if (ok === false) return { ok: false, erreur: `Le domaine « ${domaine} » ne reçoit pas d'e-mails : vérifiez l'adresse.` };
  }
  return { ok: true, valeur: s };
}

/* ---------- Mobile ---------- */
// France métropolitaine et outre-mer ; restreindre aux mobiles limite la fraude aux SMS surtaxés
const PAYS_AUTORISES = (process.env.SMS_PAYS_AUTORISES || 'FR,GP,MQ,GF,RE,YT,PM,BL,MF').split(',');

function validerMobile(brut) {
  const s = String(brut || '').replace(/[^\d+]/g, '');
  const n = parsePhoneNumberFromString(s.startsWith('00') ? '+' + s.slice(2) : s, 'FR');
  if (!n || !n.isValid()) return { ok: false, erreur: "Ce numéro de téléphone n'est pas valide." };
  if (!PAYS_AUTORISES.includes(n.country)) return { ok: false, erreur: 'Nous ne pouvons rappeler que des numéros français.' };
  const type = n.getType();
  if (type && type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') return { ok: false, erreur: 'Merci d’indiquer un numéro de mobile : un code de vérification vous sera envoyé par SMS.' };
  if (/^\+33(6|7)(\d)\2{7}$/.test(n.number) || /^\+33612345678$/.test(n.number)) return { ok: false, erreur: 'Merci d’indiquer votre vrai numéro de mobile.' };
  return { ok: true, valeur: n.number, affichage: n.formatNational() };
}

const masquerEmail = e => { const [u, d] = e.split('@'); return `${u.slice(0, 2)}${'•'.repeat(Math.max(1, u.length - 2))}@${d}`; };
const masquerTel = t => t.replace(/^(\+\d{2})(\d)(\d+)(\d{2})$/, (m, a, b, c, dd) => `${a} ${b} ${'•'.repeat(c.length)} ${dd}`);

module.exports = { validerNom, validerEmail, validerMobile, masquerEmail, masquerTel, domaineRecoitMail };
