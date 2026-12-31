'use strict';
/* Audience des trois sites d'après Google Analytics (API Data, lecture seule), pour le widget de suivi.
 * Chiffres agrégés seulement. Variables Netlify :
 *   GA_COMPTE_SERVICE  clé JSON d'un compte de service Google, ajouté comme « Lecteur » de la propriété Analytics
 *   GA_PROPRIETE       identifiant numérique de la propriété (facultatif, 571088747 par défaut) */
const crypto = require('crypto');
const { magasin } = require('./stockage');

const SITES = [['jeanbrun-relance', 'jeanbrun-relance.fr'], ['primoaccedant', 'primoaccedant.com'], ['lmnp-locationnue', 'lmnp-locationnue.fr']];
const HOTES = SITES.flatMap(([, h]) => [h, `www.${h}`]);
const siteDe = h => (SITES.find(([, x]) => x === String(h || '').replace(/^www\./, '')) || [])[0];
const FRAICHEUR = 10 * 60e3;
const env = k => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];
const b64 = x => Buffer.from(x).toString('base64url');

function cle() {
  const s = String(env('GA_COMPTE_SERVICE') || '').trim();
  if (!s) return null;
  const c = JSON.parse(s.startsWith('{') ? s : Buffer.from(s, 'base64').toString('utf8'));
  if (!c.client_email || !c.private_key) throw new Error('GA_COMPTE_SERVICE : clé de compte de service incomplète');
  return c;
}
async function jeton(c, appel) {
  const t = Math.floor(Date.now() / 1000);
  const corps = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: c.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 }))}`;
  const assertion = `${corps}.${crypto.createSign('RSA-SHA256').update(corps).sign(c.private_key, 'base64url')}`;
  const r = await appel('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`Google, connexion : HTTP ${r.status}`);
  return (await r.json()).access_token;
}

const d = (...n) => n.map(name => ({ name }));
const hote = { filter: { fieldName: 'hostName', inListFilter: { values: HOTES } } };
const et = f => ({ andGroup: { expressions: [hote, { filter: f }] } });
const SEMAINE = { startDate: '6daysAgo', endDate: 'today' };
const DEMANDES = [
  { dateRanges: [{ startDate: '13daysAgo', endDate: 'today' }], dimensions: d('date', 'hostName'), metrics: d('activeUsers'), dimensionFilter: hote, limit: 200 },
  { dateRanges: [{ ...SEMAINE, name: 'semaine' }, { startDate: '13daysAgo', endDate: '7daysAgo', name: 'avant' }], dimensions: d('hostName'), metrics: d('activeUsers'), dimensionFilter: hote },
  { dateRanges: [SEMAINE], dimensions: d('hostName'), metrics: d('sessions'), dimensionFilter: et({ fieldName: 'sessionDefaultChannelGroup', stringFilter: { value: 'Organic Search' } }) },
  { dateRanges: [SEMAINE], dimensions: d('hostName', 'pagePath', 'pageTitle'), metrics: d('screenPageViews'), dimensionFilter: et({ fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/actualites/' } }), orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }], limit: 30 }
];

const lignes = r => (r?.rows || []).map(l => [...(l.dimensionValues || []).map(x => x.value), +(l.metricValues?.[0]?.value || 0)]);
function mettreEnForme(rapports, maintenant) {
  const jours = Array.from({ length: 14 }, (_, i) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(new Date(maintenant - (13 - i) * 864e5)).slice(0, 10));
  const sites = Object.fromEntries(SITES.map(([id]) => [id, { id, semaine: 0, avant: 0, google: 0, jours: jours.map(() => 0) }]));
  for (const [j, h, n] of lignes(rapports[0])) { const s = sites[siteDe(h)], i = jours.indexOf(`${j.slice(0, 4)}-${j.slice(4, 6)}-${j.slice(6, 8)}`); if (s && i >= 0) s.jours[i] += n; }
  for (const [h, periode, n] of lignes(rapports[1])) { const s = sites[siteDe(h)]; if (s && (periode === 'semaine' || periode === 'avant')) s[periode] += n; }
  for (const [h, n] of lignes(rapports[2])) { const s = sites[siteDe(h)]; if (s) s.google += n; }
  const vus = new Map();
  for (const [h, chemin, titre, n] of lignes(rapports[3])) {
    const site = siteDe(h), slug = (chemin.match(/^\/actualites\/([a-z0-9-]+)\/?$/) || [])[1];
    if (!site || !slug) continue;
    const k = `${site}/${slug}`, a = vus.get(k);
    if (a) a.vues += n; else vus.set(k, { site, titre: titre.slice(0, 90), url: `https://www.${SITES.find(x => x[0] === site)[1]}/actualites/${slug}`, vues: n });
  }
  return { etat: 'ok', maj: new Date(maintenant).toISOString(), jours, sites: Object.values(sites), articles: [...vus.values()].sort((a, b) => b.vues - a.vues).slice(0, 12) };
}

async function lireAudience({ appel = fetch, maintenant = Date.now() } = {}) {
  const vide = etat => ({ ...mettreEnForme([], maintenant), etat });
  let c;
  try { c = cle(); } catch (e) { console.error('audience :', e.message); return vide('erreur'); }
  if (!c) return vide('a_configurer');
  const m = magasin('audience'), garde = await m.lire('derniere').catch(() => null);
  if (garde && maintenant - Date.parse(garde.maj) < FRAICHEUR) return garde;
  try {
    const acces = await jeton(c, appel);
    const propriete = String(env('GA_PROPRIETE') || '571088747').replace(/\D/g, '');
    const r = await appel(`https://analyticsdata.googleapis.com/v1beta/properties/${propriete}:batchRunReports`, { method: 'POST', headers: { authorization: `Bearer ${acces}`, 'content-type': 'application/json' }, body: JSON.stringify({ requests: DEMANDES }), signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(`Google Analytics : HTTP ${r.status} ${(await r.text()).slice(0, 300)}`);
    const a = mettreEnForme((await r.json()).reports || [], maintenant);
    await m.ecrire('derniere', a).catch(() => null);
    return a;
  } catch (e) {
    console.error('audience :', e.message); // le détail reste dans le journal Netlify, jamais dans la réponse publique
    return garde || vide('erreur');
  }
}
module.exports = { lireAudience, mettreEnForme, SITES };
