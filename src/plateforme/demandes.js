'use strict';
/*
 * Demandes de rappel des sites satellites (Prêt en clair, Tout le neuf) : création, vérification de l'e-mail et du mobile
 * par code (comme le tunnel de Jeanbrun Relance), puis envoi de la demande par e-mail. Les demandes sont rangées à part
 * (magasin « demandes ») ; elles ne passent pas par la transmission des études Jeanbrun.
 *
 *   POST /api/demandes                    création, envoi des deux codes
 *   POST /api/demandes/:id/verifier       { canal: 'email' | 'sms', code }
 *   POST /api/demandes/:id/renvoyer       { canal }
 * Origines admises : adresses des sites et leurs adresses Netlify (satellites/<site>/site.js) et variable DEMANDES_ORIGINES
 * (liste séparée par des virgules).
 * Destinataire : DEMANDES_EMAIL, sinon LEADS_EMAIL.
 */
const { magasin, identifiant, jour, enLocal } = require('./stockage');
const { creerCode, verifierCode, DUREE_MIN } = require('./codes');
const { validerNom, validerEmail, validerMobile, masquerEmail, masquerTel } = require('../lib/validation');
const { envoyerEmail } = require('../services/email');
const { envoyerSMS } = require('../services/sms');

const SITES = Object.fromEntries([require('../../satellites/pret-en-clair/site'), require('../../satellites/tout-le-neuf/site')]
  .map(s => [s.cle, { nom: s.nom, url: s.url, couleur: s.theme, netlify: s.netlify || [] }]));

const CRENEAUX = { matin: 'en matinée (9 h - 12 h)', midi: 'entre 12 h et 14 h', apresmidi: "l'après-midi (14 h - 18 h)", soir: 'en fin de journée (18 h - 20 h)', indifferent: 'dès que possible' };
const CONSENTEMENT = 'J\'accepte que mes données soient utilisées pour étudier mon projet et être rappelé(e) à son sujet (politique de confidentialité).';
const PARTENAIRES = 'J\'accepte que mes coordonnées et mon projet soient transmis à un partenaire (courtier, banque ou promoteur) pour recevoir des propositions.';
// libellés des données du projet, dans l'ordre de l'e-mail ; les autres clés admises sont listées après
const LIBELLES = {
  usage: 'Projet', etat: 'Logement', avancement: 'Avancement', situation: 'Situation professionnelle', prix: 'Prix du logement', zone: 'Zone',
  commune: 'Commune', apport: 'Apport', revenus: 'Revenus nets mensuels du foyer', loyer: 'Loyer attendu', personnes: 'Personnes dans le foyer',
  credits: 'Crédits en cours (mensualités)', duree: 'Durée (ans)', taux: 'Taux (%)', mensualite: 'Mensualité simulée', endettement: 'Taux d\'endettement simulé (%)',
  capacite: 'Budget maximum simulé', ptz: 'PTZ simulé', actionLogement: 'Prêt Action Logement simulé', principal: 'Prêt principal simulé',
  logement: 'Logement', programme: 'Programme', promoteur: 'Promoteur', lot: 'Référence du lot'
};
const EUROS = new Set(['prix', 'apport', 'revenus', 'loyer', 'credits', 'mensualite', 'capacite', 'ptz', 'actionLogement', 'principal']);
const eur = x => Math.round(+x || 0).toLocaleString('fr-FR').replace(/\s/g, ' ') + ' €';
const telFR = t => String(t || '').replace(/^\+33/, '0').replace(/(\d{2})(?=\d)/g, '$1 ');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// données du projet : 30 clés au plus, nombres ou textes courts, rien d'autre
function nettoyerProjet(p) {
  const o = {};
  if (!p || typeof p !== 'object' || Array.isArray(p)) return o;
  for (const [k, v] of Object.entries(p).slice(0, 30)) {
    if (!/^[a-zA-Z]{1,30}$/.test(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) o[k] = Math.round(v * 100) / 100;
    else if (typeof v === 'string' && v.trim()) o[k] = v.trim().slice(0, 140);
    else if (typeof v === 'boolean') o[k] = v;
  }
  return o;
}
const valeur = (k, v) => typeof v === 'boolean' ? (v ? 'oui' : 'non') : EUROS.has(k) && typeof v === 'number' ? eur(v) : String(v);

function resume(d) {
  const S = SITES[d.site] || { nom: d.site };
  const cles = [...Object.keys(LIBELLES).filter(k => k in d.projet), ...Object.keys(d.projet).filter(k => !(k in LIBELLES))];
  return [
    `Demande ${d.statut === 'a_verifier' ? 'non vérifiée' : 'vérifiée (e-mail et mobile)'} — ${S.nom}`,
    `${d.prenom} ${d.nom}`,
    `Téléphone : ${telFR(d.telephone)} · E-mail : ${d.email}`,
    `Rappel souhaité : ${CRENEAUX[d.creneau] || 'dès que possible'}`,
    '',
    'Projet :',
    ...cles.map(k => `- ${LIBELLES[k] || k} : ${valeur(k, d.projet[k])}`),
    d.message ? `\nMessage : ${d.message}` : '',
    '',
    `Consentement rappel : oui · Partenaires : ${d.consentPartenaires ? 'oui' : 'non'} · Horodatage : ${d.consentAt}`,
    d.page ? `Page : ${d.page}` : '',
    d.utm ? `Provenance : ${Object.entries(d.utm).map(([k, v]) => `${k}=${v}`).join(' ')}` : ''
  ].filter(x => x !== '').join('\n');
}

module.exports = function demandes({ json, lireCorps, compter, ipDe, hacher, protege, envoisConfigures }) {
  const origines = () => {
    const l = new Set(String(process.env.DEMANDES_ORIGINES || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean));
    for (const s of Object.values(SITES)) { l.add(s.url); l.add(s.url.replace('://www.', '://')); for (const n of s.netlify) l.add(n); }
    return l;
  };
  const cors = req => {
    const o = req.headers.get('origin');
    return o && origines().has(o) ? { 'access-control-allow-origin': o, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' } : { vary: 'Origin' };
  };

  async function envoyerCode(d, canal) {
    const S = SITES[d.site], c = await creerCode(d.id, canal);
    if (!c.ok) return c;
    if (canal === 'sms') {
      if (!(await compter(`sms_${d.telephone.replace(/\D/g, '')}_${jour()}`, 6))) return { ok: false, erreur: 'Trop de SMS envoyés à ce numéro aujourd’hui. Réessayez demain.' };
      await envoyerSMS(d.telephone, `${S.nom} : votre code de vérification est ${c.code}. Il expire dans ${c.dureeMin} minutes.`);
    } else {
      await envoyerEmail({
        a: d.email, nom: `${d.prenom} ${d.nom}`, sujet: `${c.code} est votre code de vérification ${S.nom}`,
        texte: `Bonjour ${d.prenom},\n\nVotre code de vérification : ${c.code}\nIl expire dans ${c.dureeMin} minutes.\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
        html: `<div style="font:15px/1.6 -apple-system,Segoe UI,sans-serif;color:#1E1A4D"><p>Bonjour ${esc(d.prenom)},</p><p>Votre code de vérification ${esc(S.nom)} :</p><p style="font-size:30px;letter-spacing:6px;font-weight:700;color:${S.couleur}">${c.code}</p><p>Il expire dans ${c.dureeMin} minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p></div>`
      });
    }
    return { ok: true, code: c.code };
  }

  async function notifier(d) {
    const S = SITES[d.site], texte = resume(d), taches = [];
    const a = process.env.DEMANDES_EMAIL || process.env.LEADS_EMAIL;
    if (a) taches.push(envoyerEmail({ a, repondreA: d.email, sujet: `Nouvelle demande ${S.nom} : ${d.prenom} ${d.nom}${d.projet.prix ? ` · ${eur(d.projet.prix)}` : ''}`, texte, html: `<pre style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;white-space:pre-wrap">${esc(texte)}</pre>` }));
    else console.error(`Demande ${d.id} vérifiée, mais aucune adresse DEMANDES_EMAIL ou LEADS_EMAIL : elle reste visible dans /admin/demandes.`);
    taches.push(envoyerEmail({
      a: d.email, nom: `${d.prenom} ${d.nom}`, sujet: `${S.nom} : votre demande est bien enregistrée`,
      texte: `Bonjour ${d.prenom},\n\nVotre demande est bien enregistrée. Un conseiller vous rappelle ${CRENEAUX[d.creneau] || 'dès que possible'} au ${telFR(d.telephone)}.\n\n${S.nom}\n${S.url}`,
      html: `<div style="font:15px/1.6 -apple-system,Segoe UI,sans-serif;color:#1E1A4D"><p>Bonjour ${esc(d.prenom)},</p><p>Votre demande est bien enregistrée. Un conseiller vous rappelle ${esc(CRENEAUX[d.creneau] || 'dès que possible')} au ${esc(telFR(d.telephone))}.</p><p><a href="${S.url}/" style="color:${S.couleur}">${esc(S.nom)}</a></p></div>`
    }));
    const r = await Promise.allSettled(taches);
    for (const x of r) if (x.status === 'rejected') console.error('Envoi impossible :', x.reason);
    d.transmisLe = new Date().toISOString();
  }

  async function creer(req, ctx) {
    if (!envoisConfigures()) return json({ erreur: 'Les demandes ouvrent très prochainement. Revenez dans quelques jours : votre simulation reste disponible.' }, 503, cors(req));
    const b = await lireCorps(req);
    if (b.url_site || (b.tDebut && Date.now() - +b.tDebut < 2500)) return json({ erreur: 'Requête refusée.' }, 400, cors(req));
    const site = String(b.cle || '');
    if (!SITES[site]) return json({ erreur: 'Site inconnu.' }, 400, cors(req));
    const champs = {};
    const prenom = validerNom(b.prenom, { champ: 'prénom' }); if (!prenom.ok) champs.prenom = prenom.erreur;
    const nom = validerNom(b.nom, { champ: 'nom' }); if (!nom.ok) champs.nom = nom.erreur;
    const email = await validerEmail(b.email, { verifierDNS: process.env.EMAIL_VERIF_DNS !== '0' }); if (!email.ok) champs.email = email.erreur;
    const tel = validerMobile(b.telephone); if (!tel.ok) champs.telephone = tel.erreur;
    if (b.consentement !== true) champs.consentement = 'Votre accord est nécessaire pour être rappelé(e).';
    if (Object.keys(champs).length) return json({ erreur: 'Merci de corriger les champs indiqués.', champs, suggestion: email.suggestion }, 400, cors(req));
    const ip = ipDe(req, ctx);
    if (!(await compter(`dem_${await hacher(ip)}_${jour()}`, 10))) return json({ erreur: 'Trop de demandes depuis cette connexion aujourd’hui. Réessayez demain.' }, 429, cors(req));
    const maintenant = new Date().toISOString();
    const utm = b.utm && typeof b.utm === 'object' ? Object.fromEntries(Object.entries(b.utm).filter(([k, v]) => /^utm_[a-z]{1,12}$/.test(k) && typeof v === 'string').slice(0, 5).map(([k, v]) => [k, v.slice(0, 80)])) : null;
    const d = {
      id: identifiant(), site, creeLe: maintenant, majLe: maintenant,
      prenom: prenom.valeur, nom: nom.valeur, email: email.valeur, telephone: tel.valeur,
      creneau: CRENEAUX[b.creneau] ? b.creneau : 'indifferent', message: String(b.message || '').trim().slice(0, 600) || null,
      projet: nettoyerProjet(b.projet), page: String(b.page || '').slice(0, 200) || null, utm: utm && Object.keys(utm).length ? utm : null,
      consentPartenaires: b.consentPartenaires === true, consentTexte: CONSENTEMENT + (b.consentPartenaires === true ? ' | ' + PARTENAIRES : ''), consentAt: maintenant,
      ip: await hacher(ip), userAgent: String(req.headers.get('user-agent') || '').slice(0, 200),
      emailVerifieLe: null, telVerifieLe: null, statut: 'a_verifier', transmisLe: null
    };
    await magasin('demandes').ecrire(d.id, d);
    await magasin('demandes-attente').ecrire(d.id, 1);
    const envois = await Promise.allSettled([envoyerCode(d, 'email'), envoyerCode(d, 'sms')]);
    const echec = envois.find(x => x.status === 'rejected' || !x.value.ok);
    if (echec) {
      if (echec.status === 'rejected') console.error('Envoi de code impossible :', echec.reason);
      return json({ erreur: echec.status === 'fulfilled' ? echec.value.erreur : "L'envoi d'un code a échoué. Vérifiez vos coordonnées ou réessayez dans un instant.", demandeId: d.id }, 502, cors(req));
    }
    const r = { demandeId: d.id, emailMasque: masquerEmail(d.email), telMasque: masquerTel(d.telephone), dureeMin: DUREE_MIN };
    if (enLocal() && process.env.NODE_ENV !== 'production' && process.env.AFFICHER_CODES === '1') r.codesDemo = { email: envois[0].value.code, sms: envois[1].value.code };
    return json(r, 200, cors(req));
  }

  async function verifier(req, id) {
    const m = magasin('demandes'), d = await m.lire(id);
    if (!d) return json({ erreur: 'Demande introuvable.' }, 404, cors(req));
    const b = await lireCorps(req), canal = b.canal === 'sms' ? 'sms' : 'email';
    const v = await verifierCode(d.id, canal, b.code);
    if (!v.ok) return json({ erreur: v.erreur, canal }, 400, cors(req));
    const col = canal === 'sms' ? 'telVerifieLe' : 'emailVerifieLe';
    if (!d[col]) d[col] = new Date().toISOString();
    d.majLe = new Date().toISOString();
    const complet = !!(d.emailVerifieLe && d.telVerifieLe);
    if (complet && d.statut === 'a_verifier') {
      d.statut = 'verifiee';
      await magasin('demandes-attente').supprimer(d.id);
      await notifier(d).catch(e => console.error('Notification impossible :', e));
    }
    await m.ecrire(d.id, d);
    return json({ email: !!d.emailVerifieLe, sms: !!d.telVerifieLe, complet }, 200, cors(req));
  }

  async function renvoyer(req, id) {
    const d = await magasin('demandes').lire(id);
    if (!d) return json({ erreur: 'Demande introuvable.' }, 404, cors(req));
    const b = await lireCorps(req);
    try {
      const r = await envoyerCode(d, b.canal === 'sms' ? 'sms' : 'email');
      return r.ok ? json({ ok: true }, 200, cors(req)) : json({ erreur: r.erreur, attente: r.attente }, 429, cors(req));
    } catch (e) { console.error(e); return json({ erreur: "L'envoi a échoué, réessayez dans un instant." }, 502, cors(req)); }
  }

  const api = protege(async (req, ctx = {}) => {
    const o = req.headers.get('origin');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (o && !origines().has(o)) return json({ erreur: 'Origine non autorisée.' }, 403, { vary: 'Origin' });
    if (req.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405, cors(req));
    const chemin = new URL(req.url).pathname.replace(/\/$/, ''), m = chemin.match(/^\/api\/demandes\/([\w-]{6,60})\/(verifier|renvoyer)$/);
    if (chemin === '/api/demandes') return creer(req, ctx);
    if (m) return m[2] === 'verifier' ? verifier(req, m[1]) : renvoyer(req, m[1]);
    return json({ erreur: 'Introuvable' }, 404, cors(req));
  });

  /* ---------- administration ---------- */
  async function liste(max = 300) {
    const m = magasin('demandes'), cles = (await m.lister('')).sort().slice(-max).reverse();
    return (await Promise.all(cles.map(k => m.lire(k)))).filter(Boolean);
  }
  async function adminListe() {
    return (await liste()).map(d => ({ id: d.id, creeLe: d.creeLe, site: SITES[d.site]?.nom || d.site, statut: d.statut, prenom: d.prenom, nom: d.nom, telephone: telFR(d.telephone), email: d.email, prix: d.projet.prix || null, usage: d.projet.usage || d.projet.logement || '', partenaires: d.consentPartenaires }));
  }
  async function adminFiche(id) { const d = await magasin('demandes').lire(id); return d ? resume(d) : null; }
  async function adminCsv() {
    const ds = (await liste(5000)).filter(d => d.statut !== 'a_verifier');
    const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const cles = [...new Set(ds.flatMap(d => Object.keys(d.projet)))];
    const lignes = [['Date', 'Site', 'Prénom', 'Nom', 'E-mail', 'Téléphone', 'Créneau', 'Accord partenaires', 'Message', ...cles.map(k => LIBELLES[k] || k)].map(cel).join(';')];
    for (const d of ds) lignes.push([d.creeLe, SITES[d.site]?.nom || d.site, d.prenom, d.nom, d.email, telFR(d.telephone), CRENEAUX[d.creneau] || '', d.consentPartenaires ? 'oui' : 'non', d.message || '', ...cles.map(k => d.projet[k] ?? '')].map(cel).join(';'));
    return '\ufeff' + lignes.join('\r\n');
  }

  return { api, adminListe, adminFiche, adminCsv, SITES };
};
module.exports.SITES = SITES;
module.exports.resume = resume;
