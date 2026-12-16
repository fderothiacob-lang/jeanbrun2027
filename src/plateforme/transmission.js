'use strict';
/* Demande vérifiée : e-mail au conseiller, webhook CRM, e-mail de confirmation au prospect */
const crypto = require('crypto');
const { magasin } = require('./stockage');
const { envoyerEmail } = require('../services/email');
const J = require('../engine/jeanbrun2027');
const { carte } = require('../engine/selection');
const { NOMS } = require('../lib/promoteurs');

const eur = x => Math.round(x || 0).toLocaleString('fr-FR').replace(/ /g, ' ') + ' €';
const pct = x => `${Math.round((x || 0) * 100)} %`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const telFR = t => String(t || '').replace(/^\+33/, '0').replace(/(\d{2})(?=\d)/g, '$1 ');
const m2 = x => String(x).replace('.', ',');
const SITE = () => (process.env.PUBLIC_URL || process.env.URL || 'https://www.jeanbrun2027.com').replace(/\/$/, '');

const { hmac } = require('./secret');
const jetonEtude = leadId => hmac(`etude|${leadId}`, 32);
const cheminEtude = async leadId => `/etude.html?d=${leadId}&t=${await jetonEtude(leadId)}`;

const CRENEAUX = { matin: 'en matinée (9 h - 12 h)', midi: 'entre 12 h et 14 h', apresmidi: "l'après-midi (14 h - 18 h)", soir: 'en fin de journée (18 h - 20 h)', indifferent: 'dès que possible' };
const OBJECTIFS = { impots: 'Réduire mes impôts', patrimoine: 'Me constituer un patrimoine', retraite: 'Préparer ma retraite', revenus: 'Compléter mes revenus' };
const HORIZONS = { immediat: 'Dès maintenant', trois_mois: 'Sous 3 mois', six_mois: 'Sous 6 mois', plus_tard: 'Je me renseigne' };

/* Les lots d'une demande sont figés au moment de la demande (copie dans la fiche) : l'étude reste lisible même si le lot est vendu ensuite */
function lotsDeLaDemande(lead, { detail = false } = {}) {
  const saisie = lead.saisie, profil = J.profilFiscal(saisie);
  return (lead.lots || []).map(lot => {
    const sim = J.simulerLot(lot, saisie, profil, J.H, { detail });
    const c = carte({ lot, sim }, lead.rechercheId, NOMS);
    return { lot, sim, carte: { ...c, lien: `${c.lien}?o=etude` } }; // clic compté comme venant de l'étude détaillée
  });
}

function resumeTexte(lead) {
  const s = lead.saisie || {}, p = lead.profil || {};
  const lots = lotsDeLaDemande(lead);
  return [
    `Demande vérifiée (e-mail et mobile) — ${lead.prenom} ${lead.nom}`,
    `Téléphone : ${telFR(lead.telephone)} · E-mail : ${lead.email}`,
    `Rappel souhaité : ${CRENEAUX[lead.creneau] || 'non précisé'}`,
    `Objectif : ${OBJECTIFS[lead.objectif] || '—'} · Projet : ${HORIZONS[lead.horizon] || '—'}`,
    '',
    `Rémunération nette du foyer : ${eur(s.revenusNetsAnnuels)}/an · ${s.couple ? 'Couple' : 'Seul(e)'}, ${s.enfants || 0} enfant(s)`,
    `Apport : ${eur(s.apport)} · Effort maximum : ${eur(s.effortMensuel)}/mois · Crédits en cours : ${eur(s.creditsEnCours)}/mois`,
    `TMI : ${pct(p.tmi)} · Impôt actuel estimé : ${eur(p.impot)} · Localisation : ${s.localisation?.libelle || 'toute la France'}`,
    '',
    'Appartements choisis :',
    ...lots.map(x => { const c = x.carte; return `- ${c.typologie || ''} ${m2(c.surface)} m² · ${c.programme} (${c.promoteur}) à ${c.ville} · ${eur(c.prixCible)} TVA 10 % · effort ${eur(c.effortMensuel)}/mois · économie d'impôt ${eur(c.economieImpot)} sur 9 ans · ${x.lot.lot_url || x.lot.programme_url}`; }),
    '',
    `Consentement rappel : oui · Partenaires : ${lead.consentPartenaires ? 'oui' : 'non'} · Horodatage : ${lead.consentAt}`,
    lead.utm ? `Provenance : ${Object.entries(lead.utm).map(([k, v]) => `${k}=${v}`).join(' ')}` : ''
  ].join('\n');
}

async function transmettre(lead) {
  if (lead.transmisLe) return lead;
  const texte = resumeTexte(lead);
  const taches = [];
  if (process.env.LEADS_EMAIL) {
    taches.push(envoyerEmail({
      a: process.env.LEADS_EMAIL, repondreA: lead.email,
      sujet: `Nouveau rappel Jeanbrun Relance : ${lead.prenom} ${lead.nom} · TMI ${pct(lead.profil?.tmi)} · ${eur(lead.saisie?.effortMensuel)}/mois`,
      texte, html: `<pre style="font:14px/1.5 -apple-system,Segoe UI,sans-serif;white-space:pre-wrap">${esc(texte)}</pre>`
    }));
  }
  if (process.env.LEADS_WEBHOOK_URL) {
    const corps = JSON.stringify({
      type: 'lead.verifie',
      lead: { id: lead.id, prenom: lead.prenom, nom: lead.nom, email: lead.email, telephone: lead.telephone, creneau: lead.creneau, objectif: lead.objectif, horizon: lead.horizon, consentPartenaires: !!lead.consentPartenaires, consentAt: lead.consentAt, creeLe: lead.creeLe },
      saisie: lead.saisie, profil: lead.profil, lots: lotsDeLaDemande(lead).map(x => x.carte), utm: lead.utm || null
    });
    const sig = crypto.createHmac('sha256', process.env.LEADS_WEBHOOK_SECRET || '').update(corps).digest('hex');
    taches.push(fetch(process.env.LEADS_WEBHOOK_URL, { method: 'POST', body: corps, headers: { 'content-type': 'application/json', 'x-jeanbrun-signature': sig }, signal: AbortSignal.timeout(10000) })
      .then(r => { if (!r.ok) throw new Error(`Webhook HTTP ${r.status}`); }));
  }
  const lien = SITE() + await cheminEtude(lead.id);
  taches.push(envoyerEmail({
    a: lead.email, nom: `${lead.prenom} ${lead.nom}`,
    sujet: 'Votre étude Jeanbrun Relance est prête',
    texte: `Bonjour ${lead.prenom},\n\nMerci pour votre demande. Votre étude détaillée (projection année par année, revente et plus-value) est disponible ici :\n${lien}\n\nUn conseiller vous rappellera ${CRENEAUX[lead.creneau] || 'rapidement'} au ${telFR(lead.telephone)}.\n\nSimulation indicative, non contractuelle, fondée sur les hypothèses du projet de loi de finances pour 2027.\n\nL'équipe Jeanbrun Relance`,
    html: `<div style="font:15px/1.6 -apple-system,Segoe UI,sans-serif;color:#0B1B2E;max-width:560px">
      <p>Bonjour ${esc(lead.prenom)},</p><p>Merci pour votre demande. Votre étude détaillée — projection année par année, revente et plus-value — est prête :</p>
      <p><a href="${lien}" style="display:inline-block;background:#FFC12E;color:#0A2540;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:700">Consulter mon étude</a></p>
      <p>Un conseiller vous rappellera ${esc(CRENEAUX[lead.creneau] || 'rapidement')} au ${esc(telFR(lead.telephone))}.</p>
      <p style="font-size:12px;color:#66768C">Simulation indicative et non contractuelle, fondée sur les hypothèses du projet de loi de finances pour 2027 (TVA 10 %, loyer intermédiaire majoré de 10 %).</p></div>`
  }));
  const res = await Promise.allSettled(taches);
  const echecs = res.filter(r => r.status === 'rejected').map(r => r.reason.message);
  lead.statut = echecs.length && echecs.length === res.length ? 'erreur_transmission' : 'transmis';
  lead.transmisLe = new Date().toISOString();
  if (echecs.length) { lead.echecsTransmission = echecs; console.warn(`Transmission partielle du lead ${lead.id} : ${echecs.join(' ; ')}`); }
  await magasin('leads').ecrire(lead.id, lead);
  return lead;
}

module.exports = { transmettre, lotsDeLaDemande, resumeTexte, jetonEtude, cheminEtude, CRENEAUX, OBJECTIFS, HORIZONS, telFR };
