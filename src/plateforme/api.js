'use strict';
/*
 * Points d'entrée de l'API, au format des fonctions Netlify (Request → Response).
 * Chaque fichier de netlify/functions/ appelle l'un d'eux ; scripts/dev.js les sert en local.
 */
const crypto = require('crypto');
const { magasin, identifiant, jour, dateDeId, enLocal } = require('./stockage');
const { chargerOffre, candidats, lotsParIds } = require('./offre');
const { creerCode, verifierCode, DUREE_MIN } = require('./codes');
const { transmettre, lotsDeLaDemande, resumeTexte, jetonEtude, cheminEtude, CRENEAUX, OBJECTIFS, HORIZONS, telFR } = require('./transmission');
const { validerSaisie, selectionner, carte } = require('../engine/selection');
const J = require('../engine/jeanbrun2027');
const { validerNom, validerEmail, validerMobile, masquerEmail, masquerTel } = require('../lib/validation');
const { envoyerEmail } = require('../services/email');
const { envoyerSMS } = require('../services/sms');
const { NOMS } = require('../lib/promoteurs');
const { PROMOTEURS } = require('../../config/promoteurs');
const DEPARTEMENTS = require('../lib/departements');
const ADMIN = require('./admin-ui');
const ADMIN_CLICS = require('./admin-clics');
const ADMIN_RP = require('./admin-rp');
const ADMIN_DEMANDES = require('./admin-demandes');
const RP = require('./rp');
const FINANCEMENT = require('../engine/primo-accession');
const { analyser } = require('../scraper/flux-lecture');
const CLICS = require('./clics');
const { estRobot, cleClic } = CLICS;

/* ---------- Outils ---------- */
const json = (data, status = 200, entetes = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...entetes } });
const ipDe = (req, ctx = {}) => ctx.ip || req.headers.get('x-nf-client-connection-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || '';
const { hmac } = require('./secret');
const hacher = v => hmac(`ip|${v || ''}`, 20);
const normaliser = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\bst\b/g, 'saint').replace(/[^a-z0-9]+/g, ' ').trim();
async function lireCorps(req) {
  const t = await req.text();
  if (t.length > 50000) throw Object.assign(new Error('Requête trop volumineuse'), { statut: 413 });
  try { return t ? JSON.parse(t) : {}; } catch { throw Object.assign(new Error('Requête invalide'), { statut: 400 }); }
}
async function compter(cle, max) {
  const m = magasin('compteurs');
  const n = ((await m.lire(cle)) || 0) + 1;
  if (n > max) return false;
  await m.ecrire(cle, n);
  return true;
}
const protege = fn => async (req, ctx = {}) => {
  try { return await fn(req, ctx); }
  catch (e) { if (e.statut) return json({ erreur: e.message }, e.statut); console.error(e); return json({ erreur: 'Erreur interne. Réessayez dans un instant.' }, 500); }
};

/* ---------- Offre et recherche ---------- */
const meta = protege(async () => {
  const o = await chargerOffre();
  const H = J.H;
  return json({
    hypotheses: { libelle: H.libelle, sousTitre: H.sousTitre, tva: H.tva, detention: H.detention, niveau: H.niveau, taux: H.financement.taux, duree: H.financement.duree,
      effortMax: H.selection.effortMax, effortParDefaut: H.selection.effortParDefaut, nombreAffiche: H.selection.nombreAffiche, maxEtude: H.selection.maxEtude },
    offre: { lots: o.lots.length, programmes: o.programmes.length, promoteurs: new Set(o.programmes.map(p => p.promoteur_id)).size, villes: o.communes.size, maj: o.maj },
    turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || null,
    tunnelOuvert: envoisConfigures()
  }, 200, { 'cache-control': 'public, max-age=300' });
});

const localisations = protege(async req => {
  const q = normaliser(new URL(req.url).searchParams.get('q')).slice(0, 40);
  if (q.length < 2) return json([]);
  const o = await chargerOffre();
  const depsOffre = new Set(o.programmes.map(p => p.departement));
  const deps = Object.entries(DEPARTEMENTS).filter(([c, nom]) => depsOffre.has(c) && (normaliser(nom).startsWith(q) || c === q)).slice(0, 3)
    .map(([c, nom]) => ({ type: 'departement', code: c, libelle: `${nom} (${c})` }));
  const villes = [...o.communes.values()].filter(c => normaliser(c.nom).startsWith(q)).sort((a, b) => b.programmes - a.programmes).slice(0, 6)
    .map(c => ({ type: 'commune', insee: c.insee, libelle: `${c.nom} (${c.departement})`, programmes: c.programmes }));
  return json([...deps, ...villes], 200, { 'cache-control': 'public, max-age=300' });
});

const recherche = protege(async (req, ctx) => {
  if (req.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405);
  const corps = await lireCorps(req);
  const { saisie, erreurs } = validerSaisie(corps);
  if (erreurs.length) return json({ erreur: 'Merci de vérifier les champs indiqués.', champs: erreurs }, 400);
  const o = await chargerOffre();
  const sel = selectionner(saisie, candidats(o, saisie.localisation, J.H), J.H);
  const id = identifiant();
  const noms = { ...NOMS, ...o.promoteurs };
  const cartes = sel.lots.map(x => carte(x, id, noms));
  const utm = corps.utm && typeof corps.utm === 'object' ? Object.fromEntries(Object.entries(corps.utm).slice(0, 6).map(([k, v]) => [String(k).slice(0, 30), String(v).slice(0, 100)])) : null;
  await magasin('recherches').ecrire(id, { id, creeLe: new Date().toISOString(), saisie, profil: sel.profil, ids: cartes.map(c => c.id), total: sel.total, utm, ip: await hacher(ipDe(req, ctx)) });
  // offre encore vide (avant la première collecte) : le dire plutôt que de suggérer d'élargir la recherche
  const conseil = o.lots.length ? sel.conseil : "L'offre des promoteurs est en cours de chargement : les premiers appartements seront disponibles après la prochaine mise à jour, dans les prochaines heures.";
  return json({ rechercheId: id, profil: sel.profil, lots: cartes, total: sel.total, plafond: sel.plafond, effortPlafonne: saisie.effortPlafonne,
    nombreAffiche: J.H.selection.nombreAffiche, maxEtude: J.H.selection.maxEtude, conseil });
});

/* Redirection vers la page du promoteur : uniquement vers une adresse présente dans l'offre (pas de redirection ouverte) */
const go = protege(async (req, ctx) => {
  const p = ctx.params || {};
  const o = await chargerOffre();
  const rid0 = String(p.rid || '');
  // lot du site résidence principale (/go/rp/:lotId) : cherché aussi dans l'offre complète
  const l = o.parId.get(String(p.lotId || '')) || (rid0 === 'rp' ? await RP.lotRP(String(p.lotId || '')) : null);
  if (!l) return Response.redirect(new URL('/', req.url), 302);
  const cible = new URL(l.lot_url || l.programme_url);
  // clic compté pour l'administration (page « Clics vers les promoteurs ») : détail du lot au moment du clic,
  // origine (recherche, lot du jour de l'accueil, étude détaillée), visiteur anonymisé, robots repérés
  const rid = String(p.rid || '').slice(0, 60);
  const recherche = rid && rid !== 'rp' ? await magasin('recherches').lire(rid).catch(() => null) : null;
  // ?o=tout-le-neuf : clic venu du site Tout le neuf (même offre que le site résidence principale)
  const source = new URL(req.url).searchParams.get('o');
  const origine = rid === 'rp' ? (source === 'tout-le-neuf' ? 'tout-le-neuf' : 'residence-principale') : source === 'etude' ? 'etude' : recherche?.utm?.utm_campaign === 'lot-du-jour' ? 'lot-du-jour' : 'recherche';
  const ip = await hacher(ipDe(req, ctx));
  const robot = estRobot(req);
  await Promise.all([
    magasin('clics').ecrire(cleClic({ promoteurId: l.promoteur_id, programmeId: l.programme_id, visiteur: ip.slice(0, 12), robot }), {
      t: new Date().toISOString(), rechercheId: rid, lotId: l.id, programmeId: l.programme_id, promoteurId: l.promoteur_id, ip, robot, origine,
      programme: l.programme, ville: l.ville, codePostal: l.code_postal, ref: l.ref, typologie: l.typologie, surface: l.surface,
      prix: l.prix_affiche, tva: l.tva_affichee, cible: cible.origin + cible.pathname
    }),
    magasin('clics-programmes').ecrireSiNouveau(l.programme_id, { promoteur: l.promoteur_id, nom: l.programme, ville: l.ville, codePostal: l.code_postal, url: l.programme_url }).catch(() => false)
  ]);
  if (process.env.UTM_REDIRECTION !== '0') {
    cible.searchParams.set('utm_source', 'jeanbrun2027'); cible.searchParams.set('utm_medium', 'comparateur'); cible.searchParams.set('utm_campaign', rid === 'rp' ? origine : 'selection-jeanbrun-2027');
  }
  return new Response(null, { status: 302, headers: { location: cible.href, 'referrer-policy': 'origin', 'cache-control': 'no-store' } });
});

/* ---------- Tunnel de rappel ---------- */
const TEXTE_CONSENTEMENT = "J'accepte que mes données soient utilisées pour réaliser mon étude et être rappelé(e) par un conseiller au sujet de mon projet d'investissement (politique de confidentialité).";
const TEXTE_PARTENAIRES = "J'accepte que mes coordonnées et mon étude soient transmises à un conseiller en gestion de patrimoine partenaire, qui me contactera au sujet de mon projet.";

async function verifierTurnstile(jeton, ip) {
  if (!process.env.TURNSTILE_SECRET) return true;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: jeton || '', remoteip: ip || '' }), signal: AbortSignal.timeout(8000) });
    return (await r.json()).success === true;
  } catch { return false; }
}

async function envoyerCode(lead, canal) {
  const c = await creerCode(lead.id, canal);
  if (!c.ok) return c;
  if (canal === 'sms') {
    if (!(await compter(`sms_${lead.telephone.replace(/\D/g, '')}_${jour()}`, 6))) return { ok: false, erreur: 'Trop de SMS envoyés à ce numéro aujourd’hui. Réessayez demain.' };
    await envoyerSMS(lead.telephone, `Jeanbrun Relance : votre code de vérification est ${c.code}. Il expire dans ${c.dureeMin} minutes.`);
  } else {
    await envoyerEmail({
      a: lead.email, nom: `${lead.prenom} ${lead.nom}`, sujet: `${c.code} est votre code de vérification Jeanbrun Relance`,
      texte: `Bonjour ${lead.prenom},\n\nVotre code de vérification : ${c.code}\nIl expire dans ${c.dureeMin} minutes.\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.`,
      html: `<div style="font:15px/1.6 -apple-system,Segoe UI,sans-serif;color:#0B1B2E"><p>Bonjour ${lead.prenom},</p><p>Votre code de vérification :</p><p style="font-size:30px;letter-spacing:6px;font-weight:700;color:#0A2540">${c.code}</p><p>Il expire dans ${c.dureeMin} minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.</p></div>`
    });
  }
  return { ok: true, code: c.code };
}

// en ligne, le tunnel n'ouvre qu'une fois l'envoi réel des e-mails et des SMS configuré (sinon les codes n'arriveraient jamais)
const envoisConfigures = () => enLocal() || ['EMAIL_PROVIDER', 'SMS_PROVIDER'].every(k => (process.env[k] || 'console').toLowerCase() !== 'console');

// demandes de rappel des sites satellites (Prêt en clair, Tout le neuf) : src/plateforme/demandes.js
const DEMANDES = require('./demandes')({ json, lireCorps, compter, ipDe, hacher, protege, envoisConfigures });

const leadsCreer = protege(async (req, ctx) => {
  if (req.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405);
  if (!envoisConfigures()) return json({ erreur: 'Les demandes d’étude ouvrent très prochainement. Revenez dans quelques jours : votre simulation reste disponible.' }, 503);
  const b = await lireCorps(req);
  if (b.site || (b.tDebut && Date.now() - +b.tDebut < 2500)) return json({ erreur: 'Requête refusée.' }, 400);
  const ip = ipDe(req, ctx);
  if (!(await verifierTurnstile(b.turnstile, ip))) return json({ erreur: 'Vérification anti-robot échouée. Rechargez la page.' }, 400);
  const rech = b.rechercheId ? await magasin('recherches').lire(String(b.rechercheId)) : null;
  if (!rech) return json({ erreur: 'Votre simulation a expiré : relancez une recherche.' }, 400);

  const champs = {};
  const prenom = validerNom(b.prenom, { champ: 'prénom' }); if (!prenom.ok) champs.prenom = prenom.erreur;
  const nom = validerNom(b.nom, { champ: 'nom' }); if (!nom.ok) champs.nom = nom.erreur;
  const email = await validerEmail(b.email, { verifierDNS: process.env.EMAIL_VERIF_DNS !== '0' }); if (!email.ok) champs.email = email.erreur;
  const tel = validerMobile(b.telephone); if (!tel.ok) champs.telephone = tel.erreur;
  if (b.consentRgpd !== true) champs.consentRgpd = 'Votre accord est nécessaire pour être rappelé(e).';
  if (Object.keys(champs).length) return json({ erreur: 'Merci de corriger les champs indiqués.', champs, suggestion: email.suggestion }, 400);
  if (!(await compter(`ip_${await hacher(ip)}_${jour()}`, 12))) return json({ erreur: 'Trop de demandes depuis cette connexion aujourd’hui. Réessayez demain.' }, 429);

  const o = await chargerOffre();
  const ids = new Set(rech.ids || []);
  let choisis = [...new Set(Array.isArray(b.lotsInteret) ? b.lotsInteret : [])].filter(x => ids.has(x)).slice(0, J.H.selection.maxEtude);
  if (!choisis.length) choisis = (rech.ids || []).slice(0, 4);
  const maintenant = new Date().toISOString();
  const lead = {
    id: identifiant(), creeLe: maintenant, majLe: maintenant, rechercheId: rech.id,
    prenom: prenom.valeur, nom: nom.valeur, email: email.valeur, telephone: tel.valeur,
    creneau: CRENEAUX[b.creneau] ? b.creneau : 'indifferent', objectif: OBJECTIFS[b.objectif] ? b.objectif : null, horizon: HORIZONS[b.horizon] ? b.horizon : null,
    saisie: rech.saisie, profil: rech.profil, utm: rech.utm || null,
    lots: lotsParIds(o, choisis).map(l => ({ ...l })),
    consentPartenaires: b.consentPartenaires === true, consentTexte: TEXTE_CONSENTEMENT + (b.consentPartenaires === true ? ' | ' + TEXTE_PARTENAIRES : ''), consentAt: maintenant,
    ip: await hacher(ip), userAgent: String(req.headers.get('user-agent') || '').slice(0, 200),
    emailVerifieLe: null, telVerifieLe: null, statut: 'a_verifier', transmisLe: null
  };
  await magasin('leads').ecrire(lead.id, lead);
  await magasin('attente').ecrire(lead.id, 1); // index des demandes non vérifiées, pour la purge

  const envois = await Promise.allSettled([envoyerCode(lead, 'email'), envoyerCode(lead, 'sms')]);
  const echec = envois.find(x => x.status === 'rejected' || !x.value.ok);
  if (echec) {
    if (echec.status === 'rejected') console.error('Envoi de code impossible :', echec.reason);
    return json({ erreur: echec.status === 'fulfilled' ? echec.value.erreur : "L'envoi d'un code a échoué. Vérifiez vos coordonnées ou réessayez dans un instant.", leadId: lead.id }, 502);
  }
  const reponse = { leadId: lead.id, emailMasque: masquerEmail(lead.email), telMasque: masquerTel(lead.telephone), telAffichage: tel.affichage, dureeMin: DUREE_MIN };
  // codes à l'écran : uniquement en local (stockage en fichiers), jamais sur Netlify
  if (enLocal() && process.env.NODE_ENV !== 'production' && process.env.AFFICHER_CODES === '1') reponse.codesDemo = { email: envois[0].value.code, sms: envois[1].value.code };
  return json(reponse);
});

const leadsVerifier = protege(async (req, ctx) => {
  if (req.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405);
  const id = String(ctx.params?.id || '');
  const m = magasin('leads');
  const lead = await m.lire(id);
  if (!lead) return json({ erreur: 'Demande introuvable.' }, 404);
  const b = await lireCorps(req);
  const canal = b.canal === 'sms' ? 'sms' : 'email';
  const v = await verifierCode(lead.id, canal, b.code);
  if (!v.ok) return json({ erreur: v.erreur, canal }, 400);
  const col = canal === 'sms' ? 'telVerifieLe' : 'emailVerifieLe';
  if (!lead[col]) lead[col] = new Date().toISOString();
  lead.majLe = new Date().toISOString();
  const complet = !!(lead.emailVerifieLe && lead.telVerifieLe);
  if (complet && lead.statut === 'a_verifier') {
    lead.statut = 'verifie';
    await m.ecrire(lead.id, lead);
    await magasin('attente').supprimer(lead.id);
    await transmettre(lead).catch(e => console.error('Transmission impossible :', e));
  } else await m.ecrire(lead.id, lead);
  return json({ email: !!lead.emailVerifieLe, sms: !!lead.telVerifieLe, complet, etude: complet ? await cheminEtude(lead.id) : null });
});

const leadsRenvoyer = protege(async (req, ctx) => {
  if (req.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405);
  const lead = await magasin('leads').lire(String(ctx.params?.id || ''));
  if (!lead) return json({ erreur: 'Demande introuvable.' }, 404);
  const b = await lireCorps(req);
  try {
    const r = await envoyerCode(lead, b.canal === 'sms' ? 'sms' : 'email');
    if (!r.ok) return json({ erreur: r.erreur, attente: r.attente }, 429);
    return json({ ok: true });
  } catch (e) { console.error(e); return json({ erreur: "L'envoi a échoué, réessayez dans un instant." }, 502); }
});

/* Étude approfondie : lien signé, accessible une fois l'e-mail et le mobile vérifiés */
const etude = protege(async (req, ctx) => {
  const id = String(ctx.params?.id || '');
  const t = String(new URL(req.url).searchParams.get('t') || '');
  const attendu = await jetonEtude(id);
  if (t.length !== attendu.length || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(attendu))) return json({ erreur: 'Lien invalide.' }, 403);
  const lead = await magasin('leads').lire(id);
  if (!lead || !(lead.emailVerifieLe && lead.telVerifieLe)) return json({ erreur: 'Étude disponible après vérification de vos coordonnées.' }, 403);
  const s = lead.saisie, profil = J.profilFiscal(s);
  return json({
    prenom: lead.prenom, creneau: CRENEAUX[lead.creneau], telephone: telFR(lead.telephone),
    profil: { tmi: profil.tmi, impot: profil.impot, parts: profil.parts },
    saisie: { revenusNetsAnnuels: s.revenusNetsAnnuels, couple: s.couple, enfants: s.enfants, apport: s.apport, effortMensuel: s.effortMensuel },
    hypotheses: { libelle: J.H.libelle, tva: J.H.tva, detention: J.H.detention, taux: J.H.financement.taux, duree: J.H.financement.duree },
    lots: lotsDeLaDemande(lead, { detail: true }).map(x => ({ carte: x.carte, detail: x.sim }))
  });
});

/* ---------- Administration (authentification HTTP Basic) ---------- */
const egal = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function autorise(req) {
  const [u, p] = Buffer.from((req.headers.get('authorization') || '').replace(/^Basic /, ''), 'base64').toString().split(':');
  return !!process.env.ADMIN_PASSWORD && egal(u, process.env.ADMIN_USER || 'admin') && egal(p, process.env.ADMIN_PASSWORD);
}
async function lireTous(nom, cles) {
  const m = magasin(nom), out = [];
  for (let i = 0; i < cles.length; i += 50) out.push(...await Promise.all(cles.slice(i, i + 50).map(k => m.lire(k))));
  return out.filter(Boolean);
}
async function lister(nom, depuis) {
  const cles = await magasin(nom).lister('');
  return depuis ? cles.filter(k => { const d = dateDeId(k); return d && d >= depuis; }) : cles;
}

/* Clics vers les promoteurs sur une période (?du=AAAA-MM-JJ&au=AAAA-MM-JJ&promoteur=id&robots=1) */
const NOMS_PROMOTEURS = () => ({ ...NOMS, ...Object.fromEntries(PROMOTEURS.map(p => [p.id, p.nom])) });
async function clicsDeLaPeriode(u) {
  const { du, au } = CLICS.periode(u.searchParams.get('du'), u.searchParams.get('au'));
  const promoteur = /^[a-z0-9-]{2,60}$/.test(u.searchParams.get('promoteur') || '') ? u.searchParams.get('promoteur') : null;
  const robots = u.searchParams.get('robots') === '1';
  const magasinClics = magasin('clics');
  const [jDu, jAu] = [du.replace(/-/g, ''), au.replace(/-/g, '')];
  const cles = (await magasinClics.lister('')).filter(k => k.slice(0, 8) >= jDu && k.slice(0, 8) <= jAu);
  const o = await chargerOffre();
  const progs = new Map(o.programmes.map(p => [p.id, p]));
  const programmeDeLot = id => (o.parId.get(String(id)) || {}).programme_id || null;
  const registre = magasin('clics-programmes'), dejaLus = new Map();
  const stats = await CLICS.compter(cles, { du, au, promoteur, robots }, {
    lireClic: k => magasinClics.lire(k),
    programmeDeLot,
    infosProgramme: async id => {
      const p = progs.get(id);
      if (p) return { nom: p.programme, ville: p.ville, codePostal: p.code_postal };
      if (!dejaLus.has(id)) dejaLus.set(id, await registre.lire(id).catch(() => null));
      return dejaLus.get(id);
    },
    nomsPromoteurs: NOMS_PROMOTEURS()
  });
  const lignes = cles.map(CLICS.lireCle).filter(c => c.jour >= du && c.jour <= au && (robots || !c.robot));
  return { stats, lignes, magasinClics, programmeDeLot, progs };
}

/* Trafic du site pour le widget de suivi : chiffres agrégés et anonymes, par jour (heure de Paris), sur 14 jours.
   Lecture publique, sans mot de passe : aucune donnée personnelle, seulement des nombres.
   - visiteurs : visiteurs de l'accueil (le lot du jour lance une recherche par jour et par navigateur) ;
   - simulations : recherches lancées depuis le simulateur ;
   - clics : clics vers les sites des promoteurs, robots écartés ;
   - demandes : demandes de rappel confirmées.
   Les jours passés sont gardés une fois comptés (magasin « trafic ») ; aujourd'hui et hier sont recomptés. */
const JOURS_TRAFIC = 14;
const jourParis = d => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const dateDeCle = k => { const m = String(k).match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/); return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : dateDeId(k); };
const trafic = protege(async () => {
  const maintenant = new Date();
  const jours = [];
  for (let i = JOURS_TRAFIC - 1; i >= 0; i--) jours.push(jourParis(new Date(maintenant.getTime() - i * 864e5)));
  const definitifs = new Set(jours.slice(0, -2)); // avant-hier et plus anciens : ne bougent plus
  const garde = magasin('trafic');
  const comptes = new Map();
  await Promise.all(jours.filter(j => definitifs.has(j)).map(async j => { const c = await garde.lire(j).catch(() => null); if (c) comptes.set(j, c); }));
  const aCompter = new Set(jours.filter(j => !comptes.has(j)));
  if (aCompter.size) {
    const vide = () => ({ visiteurs: 0, simulations: 0, clics: 0, demandes: 0 });
    for (const j of aCompter) comptes.set(j, vide());
    // marge d'un jour : les clés sont datées en temps universel
    const depuis = new Date(maintenant.getTime() - (JOURS_TRAFIC + 1) * 864e5); depuis.setUTCHours(0, 0, 0, 0);
    const garder = (k, d) => { const j = d && !isNaN(d) && jourParis(d); return j && aCompter.has(j) ? j : null; };
    const [clesRech, clesClics, clesLeads] = await Promise.all([lister('recherches', depuis), lister('clics', depuis), lister('leads', depuis)]);
    // une clé datée d'un jour UTC peut tomber le jour de Paris même ou le suivant
    const utile = k => { const d = dateDeId(k); return !!d && !!(garder(k, d) || garder(k, new Date(d.getTime() + 864e5 - 1))); };
    for (const r of await lireTous('recherches', clesRech.filter(utile))) {
      const j = garder(r.id, new Date(r.creeLe)); if (!j) continue;
      comptes.get(j)[r.utm?.utm_campaign === 'lot-du-jour' ? 'visiteurs' : 'simulations']++;
    }
    for (const k of clesClics) { const c = CLICS.lireCle(k); const j = !c.robot && garder(k, dateDeCle(k)); if (j) comptes.get(j).clics++; }
    for (const l of await lireTous('leads', clesLeads)) { const j = l.statut !== 'a_verifier' && garder(l.id, new Date(l.creeLe)); if (j) comptes.get(j).demandes++; }
    await Promise.all([...aCompter].filter(j => definitifs.has(j)).map(j => garde.ecrire(j, comptes.get(j)).catch(() => null)));
  }
  return json({ maj: maintenant.toISOString(), jours: jours.map(j => ({ jour: j, ...comptes.get(j) })) }, 200,
    { 'cache-control': 'public, max-age=60', 'netlify-cdn-cache-control': 'public, s-maxage=300, stale-while-revalidate=600' });
});

const audience = protege(async () => json(await require('./audience').lireAudience(), 200,
  { 'cache-control': 'public, max-age=60', 'netlify-cdn-cache-control': 'public, s-maxage=300, stale-while-revalidate=300' }));

// Une page vue sur l'un des trois sites (assets/mesure.js) : toujours 204, le visiteur n'attend rien
const visite = protege(async (req, ctx) => {
  if (req.method === 'POST') await require('./audience').enregistrerVisite(req, ipDe(req, ctx));
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
});

/* ---------- Site résidence principale (satellite) : offre complète et paramètres de financement ---------- */
const rp = protege(async req => {
  const cors = RP.entetesCORS(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const chemin = new URL(req.url).pathname.replace(/\/$/, '');
  const cache = { 'cache-control': 'public, max-age=300', 'netlify-cdn-cache-control': 'public, s-maxage=300, stale-while-revalidate=600' };
  if (chemin === '/api/rp/offre') return json(await RP.chargerOffreRP(), 200, { ...cors, ...cache });
  if (chemin === '/api/rp/parametres') return json({ parametres: await RP.lireParametres(), bareme: FINANCEMENT.BAREME_PTZ }, 200, { ...cors, ...cache });
  return json({ erreur: 'Introuvable' }, 404, cors);
});

async function etatRP(parametres) {
  const o = await RP.chargerOffreRP({ forcer: true });
  const exemple = { netMensuel: 4000, apport: 20000, personnes: 2, primo: true, salariePrive: true };
  return {
    parametres, bareme: FINANCEMENT.BAREME_PTZ,
    offre: { source: o.source, maj: o.maj, lots: o.lots.length, programmes: o.programmes.length },
    exemple: FINANCEMENT.planFinancement({ prix: 250000, zone: 'B1', typologie: 'T3' }, exemple, parametres),
    capaciteB1: FINANCEMENT.capacite(exemple, parametres, 'B1')
  };
}

const admin = protege(async req => {
  if (!autorise(req)) return new Response('Authentification requise', { status: 401, headers: { 'www-authenticate': 'Basic realm="Jeanbrun Relance admin", charset="UTF-8"' } });
  const u = new URL(req.url), chemin = u.pathname.replace(/\/$/, '');
  if (chemin === '/admin') return new Response(ADMIN.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/admin.js') return new Response(ADMIN.js, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/clics') return new Response(ADMIN_CLICS.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/demandes') return new Response(ADMIN_DEMANDES.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/demandes.js') return new Response(ADMIN_DEMANDES.js, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/api/demandes') return json(await DEMANDES.adminListe());
  const ficheDemande = chemin.match(/^\/admin\/api\/demandes\/([\w-]+)$/);
  if (ficheDemande) { const t = await DEMANDES.adminFiche(ficheDemande[1]); return t ? new Response(t, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }) : new Response('Introuvable', { status: 404 }); }
  if (chemin === '/admin/demandes.csv') return new Response(await DEMANDES.adminCsv(), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="demandes-satellites-${new Date().toISOString().slice(0, 10)}.csv"`, 'cache-control': 'no-store' } });
  if (chemin === '/admin/rp') return new Response(ADMIN_RP.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/rp.js') return new Response(ADMIN_RP.js, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/api/rp' && req.method === 'GET') return json(await etatRP(await RP.lireParametres()));
  if (chemin === '/admin/api/rp' && req.method === 'POST') return json(await etatRP(await RP.ecrireParametres(await lireCorps(req))));
  if (chemin === '/admin/clics.js') return new Response(ADMIN_CLICS.js, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' } });
  if (chemin === '/admin/api/clics') {
    const { stats } = await clicsDeLaPeriode(u);
    // liste du filtre : promoteurs suivis, et ceux qui ont reçu des clics (même s'ils ne sont plus suivis)
    const liste = new Map(PROMOTEURS.filter(p => p.actif).map(p => [p.id, p.nom]));
    for (const p of stats.parPromoteur) if (!liste.has(p.promoteur)) liste.set(p.promoteur, p.nom);
    return json({ ...stats, promoteurs: [...liste].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')) });
  }
  if (chemin === '/admin/clics.csv') {
    const { stats, lignes, magasinClics, programmeDeLot, progs } = await clicsDeLaPeriode(u);
    const fichier = `clics-promoteurs-${stats.du}-au-${stats.au}${stats.promoteur ? '-' + stats.promoteur : ''}`;
    let corps;
    if (u.searchParams.get('type') === 'detail') {
      const choisis = lignes.filter(c => !stats.promoteur || c.promoteur === stats.promoteur).slice(0, 20000);
      for (let i = 0; i < choisis.length; i += 50) {
        await Promise.all(choisis.slice(i, i + 50).map(async c => {
          c.contenu = await magasinClics.lire(c.cle).catch(() => null);
          if (c.ancien && c.contenu) {
            c.programme = c.contenu.programmeId || programmeDeLot(c.contenu.lotId);
            c.visiteur = (c.contenu.ip || '').slice(0, 12);
            const p = progs.get(c.programme);
            if (p) { c.nomProgramme = p.programme; c.ville = p.ville; }
          }
        }));
      }
      corps = CLICS.csvDetail(choisis, NOMS_PROMOTEURS());
    } else corps = CLICS.csvRecapitulatif(stats);
    return new Response(corps, { headers: { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store', 'content-disposition': `attachment; filename="${fichier}${u.searchParams.get('type') === 'detail' ? '-detail' : ''}.csv"` } });
  }
  if (chemin === '/admin/modele-grille-prix.xlsx' && ADMIN.modeleGrille) return new Response(Buffer.from(ADMIN.modeleGrille, 'base64'), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': 'attachment; filename="Modele grille de prix Jeanbrun2027.xlsx"', 'cache-control': 'no-store' } });

  if (chemin === '/admin/api/stats') {
    const depuis = new Date(Date.now() - (+u.searchParams.get('jours') || 30) * 864e5);
    depuis.setUTCHours(0, 0, 0, 0);
    const [recherches, clicsBruts, leadsCles] = await Promise.all([lister('recherches', depuis), lister('clics', depuis), lister('leads', depuis)]);
    const clics = clicsBruts.map(CLICS.lireCle).filter(c => !c.robot);
    const leads = await lireTous('leads', leadsCles);
    const tunnel = {
      recherches: recherches.length, clics: clics.length, demandes: leads.length,
      verifiees: leads.filter(l => l.emailVerifieLe && l.telVerifieLe).length, transmises: leads.filter(l => l.statut === 'transmis').length
    };
    const parJourMap = new Map();
    for (const k of recherches) { const j = k.slice(0, 8); parJourMap.set(j, { jour: `${j.slice(0, 4)}-${j.slice(4, 6)}-${j.slice(6)}`, recherches: (parJourMap.get(j)?.recherches || 0) + 1, leads: parJourMap.get(j)?.leads || 0 }); }
    for (const l of leads.filter(x => x.statut !== 'a_verifier')) { const j = l.id.slice(0, 8); const e = parJourMap.get(j) || { jour: `${j.slice(0, 4)}-${j.slice(4, 6)}-${j.slice(6)}`, recherches: 0, leads: 0 }; e.leads++; parJourMap.set(j, e); }
    const rapport = (await magasin('offre').lire('rapport')) || { promoteurs: [] };
    const o = await chargerOffre();
    const collectes = PROMOTEURS.map(p => {
      const r = rapport.promoteurs.find(x => x.promoteur === p.id);
      const progs = o.programmes.filter(x => x.promoteur_id === p.id);
      return { id: p.id, nom: p.nom, actif: p.actif, calibre: p.calibre, derniere: r && r.statut !== 'jamais' ? { debut: r.debut || rapport.date, statut: r.statut, pages: r.pages, message: r.message } : null,
        programmes: progs.length, lots: o.lots.filter(l => l.promoteur_id === p.id).length, clics: clics.filter(c => c.promoteur === p.id).length };
    });
    return json({ tunnel, parJour: [...parJourMap.values()].sort((a, b) => a.jour.localeCompare(b.jour)), collectes, offreMaj: o.maj });
  }
  if (chemin === '/admin/api/leads') {
    const cles = (await lister('leads')).slice(-300).reverse();
    const leads = await lireTous('leads', cles);
    return json(leads.map(l => ({ id: l.id, created_at: l.creeLe, prenom: l.prenom, nom: l.nom, email: l.email, telephone: l.telephone, creneau: l.creneau, objectif: l.objectif, horizon: l.horizon, statut: l.statut, consent_partenaires: l.consentPartenaires })));
  }
  const fiche = chemin.match(/^\/admin\/api\/leads\/([\w-]+)$/);
  if (fiche) {
    const l = await magasin('leads').lire(fiche[1]);
    return l ? new Response(resumeTexte(l), { headers: { 'content-type': 'text/plain; charset=utf-8' } }) : new Response('Introuvable', { status: 404 });
  }
  if (chemin === '/admin/leads.csv') {
    const leads = (await lireTous('leads', (await lister('leads')).slice(-5000))).filter(l => l.statut !== 'a_verifier').reverse();
    const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lignes = [['Date', 'Prénom', 'Nom', 'E-mail', 'Téléphone', 'Créneau', 'Objectif', 'Horizon', 'Statut', 'Accord partenaires', 'Revenus nets', 'Couple', 'Enfants', 'Apport', 'Effort mensuel', 'Localisation', 'Appartements'].map(cel).join(';')];
    for (const l of leads) {
      const s = l.saisie || {};
      lignes.push([l.creeLe, l.prenom, l.nom, l.email, l.telephone, l.creneau, l.objectif, l.horizon, l.statut, l.consentPartenaires ? 'oui' : 'non',
        s.revenusNetsAnnuels, s.couple ? 'oui' : 'non', s.enfants, s.apport, s.effortMensuel, s.localisation?.libelle || 'France', (l.lots || []).map(x => `${x.programme} (${x.ville})`).join(' | ')].map(cel).join(';'));
    }
    return new Response('﻿' + lignes.join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="leads-jeanbrun2027-${new Date().toISOString().slice(0, 10)}.csv"` } });
  }
  /* Grilles de prix et flux des promoteurs (config/promoteurs.js : flux) : dépôt, aperçu, retrait.
     Le fichier est gardé dans Netlify Blobs (magasin « flux »), jamais dans le dépôt GitHub public ;
     la collecte suivante le lit et publie son offre. */
  if (chemin === '/admin/api/flux' && req.method === 'GET') {
    const m = magasin('flux');
    const liste = [];
    for (const p of PROMOTEURS.filter(x => x.actif && x.flux)) {
      const d = await m.lire(p.id);
      liste.push({ id: p.id, nom: p.nom, validiteJours: p.flux.validiteJours || 15,
        depot: d ? { nomFichier: d.nomFichier, dateGrille: d.dateGrille, deposeLe: d.deposeLe, taille: d.taille, resume: d.resume } : null });
    }
    return json(liste);
  }
  if (chemin === '/admin/api/flux' && req.method === 'POST') {
    const t = await req.text();
    if (t.length > 5.5e6) return json({ erreur: 'Fichier trop volumineux (4 Mo au plus).' }, 413);
    let c; try { c = JSON.parse(t); } catch { return json({ erreur: 'Requête invalide.' }, 400); }
    const p = PROMOTEURS.find(x => x.id === c.promoteur && x.flux);
    if (!p) return json({ erreur: 'Promoteur inconnu ou non alimenté par une grille.' }, 400);
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const dateGrille = /^\d{4}-\d{2}-\d{2}$/.test(c.dateGrille || '') && c.dateGrille <= aujourdhui ? c.dateGrille : aujourdhui;
    const contenu = Buffer.from(String(c.contenu || ''), 'base64');
    if (!contenu.length) return json({ erreur: 'Fichier vide.' }, 400);
    let a;
    try { a = analyser(contenu, c.nomFichier || 'grille', { site: p.site }); } catch (e) { return json({ erreur: e.message }, 400); }
    const apercu = {
      format: a.format, feuille: a.feuille, resume: a.resume, colonnes: a.colonnes, manquantes: a.manquantes, inconnues: a.inconnues.slice(0, 20),
      ignorees: a.ignorees.slice(0, 30),
      exemples: a.programmes.slice(0, 5).map(x => ({ nom: x.nom, ville: x.ville, codePostal: x.codePostal, lien: x.url, lots: x.lots.length, premier: x.lots[0] }))
    };
    if (!a.resume.lots) return json({ erreur: 'Aucun lot lisible dans ce fichier : rien n’a été enregistré.', apercu }, 400);
    if (c.apercuSeulement) return json({ ok: true, enregistre: false, apercu });
    const nomFichier = String(c.nomFichier || 'grille').replace(/[^\w .()-]/g, '_').slice(0, 120);
    await magasin('flux').ecrire(p.id, { promoteur: p.id, nomFichier, dateGrille, deposeLe: new Date().toISOString(), taille: contenu.length, resume: a.resume, contenu: contenu.toString('base64') });
    return json({ ok: true, enregistre: true, dateGrille, apercu });
  }
  const retrait = chemin.match(/^\/admin\/api\/flux\/([\w-]+)$/);
  if (retrait && req.method === 'DELETE') {
    if (!PROMOTEURS.some(x => x.id === retrait[1] && x.flux)) return json({ erreur: 'Promoteur inconnu.' }, 400);
    await magasin('flux').supprimer(retrait[1]);
    return json({ ok: true });
  }
  if (chemin === '/admin/api/collecte' && req.method === 'POST') {
    if (!process.env.GITHUB_DEPOT || !process.env.GITHUB_JETON) return json({ erreur: 'Relance impossible : renseignez GITHUB_DEPOT et GITHUB_JETON dans Netlify, ou lancez le workflow « Collecte quotidienne » depuis GitHub.' }, 400);
    const r = await fetch(`https://api.github.com/repos/${process.env.GITHUB_DEPOT}/actions/workflows/collecte.yml/dispatches`, {
      method: 'POST', headers: { authorization: `Bearer ${process.env.GITHUB_JETON}`, accept: 'application/vnd.github+json', 'user-agent': 'jeanbrun2027' },
      body: JSON.stringify({ ref: process.env.GITHUB_BRANCHE || 'main' })
    });
    return r.ok ? json({ ok: true }) : json({ erreur: `GitHub a refusé la relance (HTTP ${r.status}).` }, 502);
  }
  return new Response('Introuvable', { status: 404 });
});

/* ---------- Purge quotidienne (fonction planifiée, 30 secondes au plus) ---------- */
async function purge({ budgetMs = 24000 } = {}) {
  const debut = Date.now();
  const avant = j => new Date(Date.now() - j * 864e5);
  let n = 0;
  async function supprimer(nom, cles) {
    const m = magasin(nom);
    for (let i = 0; i < cles.length && Date.now() - debut < budgetMs; i += 25) {
      await Promise.all(cles.slice(i, i + 25).map(k => m.supprimer(k)));
      n += Math.min(25, cles.length - i);
    }
  }
  const anciennes = async (nom, jours) => (await magasin(nom).lister('')).filter(k => { const d = dateDeId(k); return d && d < avant(jours); });
  // demandes jamais vérifiées : supprimées après 30 jours (minimisation des données)
  const attente = await anciennes('attente', 30);
  await supprimer('leads', attente); await supprimer('attente', attente);
  // demandes : 3 ans ; recherches et clics : 13 mois ; codes : 2 jours
  await supprimer('leads', await anciennes('leads', 3 * 365));
  // demandes des sites satellites : mêmes durées
  const attenteSat = await anciennes('demandes-attente', 30);
  await supprimer('demandes', attenteSat); await supprimer('demandes-attente', attenteSat);
  await supprimer('demandes', await anciennes('demandes', 3 * 365));
  n += await require('./audience').purgerVisites(); // détail des visites : 14 jours
  await supprimer('recherches', await anciennes('recherches', 395));
  await supprimer('clics', await anciennes('clics', 395));
  await supprimer('codes', await anciennes('codes', 2));
  const seuil = jour(avant(2));
  await supprimer('compteurs', (await magasin('compteurs').lister('')).filter(k => { const j = k.match(/_(\d{8})$/); return j && j[1] < seuil; }));
  console.log(`Purge : ${n} éléments supprimés${Date.now() - debut >= budgetMs ? ' (à poursuivre la nuit prochaine)' : ''}`);
  return n;
}

module.exports = { meta, localisations, recherche, go, leadsCreer, leadsVerifier, leadsRenvoyer, etude, admin, purge, trafic, audience, visite, rp, demandes: DEMANDES.api };
// Accès en lecture au moteur de /api/recherche (même offre, même sélection, même simulation),
// utilisé par netlify/functions/lots-ville.mjs pour les pages ville.
module.exports.interne = { chargerOffre, candidats, validerSaisie, selectionner, carte, J, NOMS, magasin };
