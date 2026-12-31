'use strict';
/*
 * Clics vers les sites des promoteurs (redirections /go/…) : enregistrement et comptage pour l'administration.
 *
 * Un clic est gardé dans le magasin « clics » sous une clé qui porte de quoi compter sans relire chaque clic :
 *   AAAAMMJJ-HHMMSS-xxxxxx_<promoteur>_<programme>_<visiteur>[_r]
 * (date et heure UTC, visiteur = empreinte anonyme de l'adresse IP, « _r » = robot ou préchargement, non compté).
 * Le contenu du clic garde le détail du lot au moment du clic (pour l'export), le registre « clics-programmes »
 * garde le nom et la ville des programmes cliqués, même après leur retrait de l'offre.
 * Les clics enregistrés avant ce format (AAAAMMJJ-xxxx_<promoteur>) sont complétés par lecture.
 *
 * Définitions affichées dans l'administration :
 *   clic            : une redirection vers le site d'un promoteur ;
 *   contact unique  : un visiteur vers un programme, un jour donné (les clics répétés ne comptent qu'une fois) ;
 *   visiteur unique : une empreinte d'adresse IP distincte sur la période.
 */
const crypto = require('crypto');

const ROBOTS = /bot\b|bot\/|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|preview|headless|lighthouse|pingdom|uptime|monitor|curl\/|wget|python-|httpclient|axios|node-fetch|go-http|java\/|okhttp|scrapy|phantom|selenium|puppeteer|playwright/i;

function estRobot(req) {
  const ua = req.headers.get('user-agent') || '';
  const prechargement = /prefetch|prerender/i.test(`${req.headers.get('sec-purpose') || ''} ${req.headers.get('purpose') || ''}`);
  return !ua || ROBOTS.test(ua) || prechargement;
}

function cleClic({ date = new Date(), promoteurId, programmeId, visiteur, robot }) {
  const d = date.toISOString();
  return `${d.slice(0, 10).replace(/-/g, '')}-${d.slice(11, 19).replace(/:/g, '')}-${crypto.randomBytes(3).toString('hex')}_${promoteurId}_${programmeId}_${visiteur}${robot ? '_r' : ''}`;
}

function lireCle(cle) {
  const [tete, promoteur, programme, visiteur, drapeau] = String(cle).split('_');
  const ancien = !programme;
  const m = tete.match(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-/);
  const j = tete.match(/^(\d{4})(\d{2})(\d{2})-/);
  return {
    cle, ancien, promoteur: promoteur || null, programme: programme || null, visiteur: visiteur || null, robot: drapeau === 'r',
    jour: j ? `${j[1]}-${j[2]}-${j[3]}` : null,
    heure: !ancien && m ? `${m[4]}:${m[5]}:${m[6]}` : null
  };
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
function periode(du, au, maintenant = new Date()) {
  const aujourdhui = maintenant.toISOString().slice(0, 10);
  const debutMois = aujourdhui.slice(0, 8) + '01';
  let d = JOUR.test(du || '') ? du : debutMois, a = JOUR.test(au || '') ? au : aujourdhui;
  if (d > a) [d, a] = [a, d];
  return { du: d, au: a, jours: Math.round((Date.parse(a) - Date.parse(d)) / 864e5) + 1 };
}

/*
 * Comptage. Entrées : clés du magasin, et des fonctions d'accès (pour compléter les anciens clics et nommer les programmes).
 *   lireClic(cle) → contenu d'un clic ; programmeDeLot(lotId) → id du programme dans l'offre courante ;
 *   infosProgramme(id) → { nom, ville, codePostal, promoteur } (offre courante, sinon registre)
 */
async function compter(cles, { du, au, promoteur = null, robots = false }, { lireClic, programmeDeLot, infosProgramme, nomsPromoteurs = {} }) {
  let lignes = cles.map(lireCle).filter(c => c.jour && c.jour >= du && c.jour <= au);
  // anciens clics : programme et visiteur relus dans leur contenu
  const anciens = lignes.filter(c => c.ancien);
  for (let i = 0; i < anciens.length; i += 50) {
    await Promise.all(anciens.slice(i, i + 50).map(async c => {
      const v = await lireClic(c.cle).catch(() => null);
      if (!v) return;
      c.programme = v.programmeId || programmeDeLot(v.lotId) || `lot:${v.lotId || '?'}`;
      c.visiteur = (v.ip || '').slice(0, 12) || null;
    }));
  }
  const robotsEcartes = robots ? 0 : lignes.filter(c => c.robot).length;
  if (!robots) lignes = lignes.filter(c => !c.robot);
  if (promoteur) lignes = lignes.filter(c => c.promoteur === promoteur);

  const contacts = new Set(), visiteurs = new Set();
  const parPromoteur = new Map(), parProgramme = new Map(), parPeriode = new Map();
  const parMois = (Date.parse(au) - Date.parse(du)) / 864e5 > 62;
  for (const c of lignes) {
    const v = c.visiteur || c.cle;
    const cleContact = `${v}|${c.programme}|${c.jour}`;
    const nouveau = !contacts.has(cleContact);
    contacts.add(cleContact); visiteurs.add(v);
    const p = parPromoteur.get(c.promoteur) || { promoteur: c.promoteur, clics: 0, contacts: 0, visiteurs: new Set(), programmes: new Set() };
    p.clics++; if (nouveau) p.contacts++; p.visiteurs.add(v); p.programmes.add(c.programme);
    parPromoteur.set(c.promoteur, p);
    const g = parProgramme.get(c.programme) || { programme: c.programme, promoteur: c.promoteur, clics: 0, contacts: 0, dernier: '' };
    g.clics++; if (nouveau) g.contacts++;
    const quand = `${c.jour} ${c.heure || ''}`.trim();
    if (quand > g.dernier) g.dernier = quand;
    parProgramme.set(c.programme, g);
    const k = parMois ? c.jour.slice(0, 7) : c.jour;
    const t = parPeriode.get(k) || { periode: k, clics: 0, contacts: 0 };
    t.clics++; if (nouveau) t.contacts++;
    parPeriode.set(k, t);
  }
  const total = contacts.size || 1;
  const programmes = [];
  for (const g of parProgramme.values()) {
    const i = (await infosProgramme(g.programme)) || {};
    programmes.push({ ...g, nom: i.nom || null, ville: i.ville || null, codePostal: i.codePostal || null, nomPromoteur: nomsPromoteurs[g.promoteur] || g.promoteur });
  }
  return {
    du, au, promoteur, parMois,
    totaux: { clics: lignes.length, contacts: contacts.size, visiteurs: visiteurs.size, promoteurs: parPromoteur.size, programmes: parProgramme.size, robotsEcartes },
    parPromoteur: [...parPromoteur.values()].map(p => ({ promoteur: p.promoteur, nom: nomsPromoteurs[p.promoteur] || p.promoteur, clics: p.clics, contacts: p.contacts, visiteurs: p.visiteurs.size, programmes: p.programmes.size, part: Math.round(1000 * p.contacts / total) / 10 }))
      .sort((a, b) => b.contacts - a.contacts || b.clics - a.clics),
    parProgramme: programmes.sort((a, b) => b.contacts - a.contacts || b.clics - a.clics),
    parPeriode: [...parPeriode.values()].sort((a, b) => a.periode.localeCompare(b.periode))
  };
}

/* ---------- exports CSV (séparateur « ; », nombres à la française, pour Excel) ---------- */
const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
const nb = v => (v == null || v === '' ? '' : String(v).replace('.', ','));
const csv = lignes => '﻿' + lignes.map(l => l.map(cel).join(';')).join('\r\n');

function csvRecapitulatif(s) {
  const l = [[`Clics vers les promoteurs du ${s.du} au ${s.au}${s.promoteur ? ` (${s.promoteur})` : ''}`], [],
    ['Promoteur', 'Clics', 'Contacts uniques', 'Visiteurs uniques', 'Programmes', 'Part des contacts (%)']];
  for (const p of s.parPromoteur) l.push([p.nom, p.clics, p.contacts, p.visiteurs, p.programmes, nb(p.part)]);
  l.push(['Total', s.totaux.clics, s.totaux.contacts, s.totaux.visiteurs, s.totaux.programmes, '100']);
  l.push([], ['Promoteur', 'Programme', 'Ville', 'Code postal', 'Clics', 'Contacts uniques', 'Dernier clic (UTC)']);
  for (const g of s.parProgramme) l.push([g.nomPromoteur, g.nom || g.programme, g.ville, g.codePostal, g.clics, g.contacts, g.dernier]);
  l.push([], [s.parMois ? 'Mois' : 'Jour', 'Clics', 'Contacts uniques']);
  for (const t of s.parPeriode) l.push([t.periode, t.clics, t.contacts]);
  if (s.totaux.robotsEcartes) l.push([], [`Robots et préchargements écartés : ${s.totaux.robotsEcartes} clics`]);
  return csv(l);
}

const ORIGINES = { 'lot-du-jour': 'Lot du jour (accueil)', recherche: 'Recherche', etude: 'Étude détaillée', 'residence-principale': 'Site résidence principale', 'tout-le-neuf': 'Site Tout le neuf' };
function csvDetail(clics, nomsPromoteurs = {}) {
  const vus = new Set();
  const l = [['Date', 'Heure (Paris)', 'Promoteur', 'Programme', 'Ville', 'Code postal', 'Lot', 'Typologie', 'Surface (m²)', 'Prix affiché (€)', 'TVA (%)', 'Origine', 'Visiteur (code anonyme)', 'Contact unique', 'Robot', 'Page du promoteur']];
  for (const c of clics.sort((a, b) => a.cle.localeCompare(b.cle))) {
    const v = c.contenu || {};
    const t = v.t ? new Date(v.t) : null;
    const contact = `${c.visiteur}|${c.programme}|${c.jour}`;
    const unique = !c.robot && !vus.has(contact);
    if (!c.robot) vus.add(contact);
    l.push([
      t ? t.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) : c.jour, t ? t.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris' }) : '',
      nomsPromoteurs[c.promoteur] || c.promoteur, v.programme || c.nomProgramme || '', v.ville || c.ville || '', v.codePostal || '', v.ref || '', v.typologie || '',
      nb(v.surface), v.prix != null ? Math.round(v.prix) : '', v.tva != null ? nb(Math.round(v.tva * 1000) / 10) : '',
      ORIGINES[v.origine] || v.origine || '', c.visiteur || '', unique ? 'oui' : 'non', c.robot ? 'oui' : 'non', v.cible || ''
    ]);
  }
  return csv(l);
}

module.exports = { estRobot, cleClic, lireCle, periode, compter, csvRecapitulatif, csvDetail };
