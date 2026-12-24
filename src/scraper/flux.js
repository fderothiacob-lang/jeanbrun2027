'use strict';
/*
 * Promoteurs alimentés par un flux ou une grille de prix (config/promoteurs.js : `flux: { validiteJours }`)
 * au lieu de la lecture de leur site. Source du fichier, dans cet ordre :
 *   1. une adresse de flux fournie par le promoteur, dans le secret GitHub FLUX_URLS
 *      (JSON : { "les-nouveaux-constructeurs": "https://…" }) : relue à chaque collecte ;
 *   2. une grille déposée dans la page d'administration du site (magasin Netlify Blobs « flux »).
 * Le fichier n'est jamais versionné : le dépôt GitHub est public et une grille partenaire peut être confidentielle.
 *
 * La date de la grille tient lieu de date de relevé : passé `validiteJours` (15 par défaut), son offre n'est
 * plus publiée. Les programmes et les lots absents d'une nouvelle grille sont retirés de l'offre.
 */
const { ouvrir, maintenant } = require('../db');
const { magasin } = require('../plateforme/stockage');
const { analyser } = require('./flux-lecture');
const { enregistrerProgramme, enregistrerLots, programmeAccession } = require('./persistance');

const validiteJours = promoteur => (promoteur.flux && promoteur.flux.validiteJours) || 15;

async function chargerSource(promoteur, { journal = console } = {}) {
  let adresses = {};
  try { adresses = JSON.parse(process.env.FLUX_URLS || '{}'); } catch { journal.warn('Secret FLUX_URLS illisible : JSON attendu, { "id-promoteur": "https://…" }'); }
  const url = adresses[promoteur.id];
  if (url) {
    const r = await fetch(url, { headers: { 'user-agent': 'Jeanbrun2027 (import du flux fourni par le promoteur)' }, signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`flux indisponible (HTTP ${r.status})`);
    const nom = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'flux');
    return { contenu: Buffer.from(await r.arrayBuffer()), nomFichier: nom, dateGrille: maintenant().slice(0, 10), origine: 'adresse du flux' };
  }
  const depot = await magasin('flux').lire(promoteur.id);
  if (depot && depot.contenu) return { contenu: Buffer.from(depot.contenu, 'base64'), nomFichier: depot.nomFichier, dateGrille: depot.dateGrille, origine: 'grille déposée' };
  return null;
}

const dateFr = j => new Date(`${j}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' });

async function collecterFlux(promoteur, { journal = console, source = null } = {}) {
  const d = ouvrir();
  const debut = maintenant();
  const runId = d.prepare("INSERT INTO collectes (promoteur_id, debut, statut) VALUES (?, ?, 'en_cours')").run(promoteur.id, debut).lastInsertRowid;
  const st = { pages: 0, programmes: 0, lots: 0, erreurs: 0, rejets: 0, horsPerimetre: 0, ignorees: 0, retires: 0 };
  let statut = 'ok', message = '';
  try {
    const src = source || await chargerSource(promoteur, { journal });
    if (!src) {
      statut = 'en_attente';
      message = "Aucune grille déposée dans l'administration du site et aucune adresse de flux (secret FLUX_URLS).";
      // grille retirée de l'administration : son offre ne doit plus être publiée
      st.retires = d.prepare('UPDATE programmes SET actif = 0 WHERE promoteur_id = ? AND actif = 1').run(promoteur.id).changes;
      d.prepare('UPDATE lots SET actif = 0 WHERE programme_id IN (SELECT id FROM programmes WHERE actif = 0)').run();
    } else {
      // la date de la grille sert de date de relevé (jamais dans le futur)
      const jourGrille = (src.dateGrille && src.dateGrille <= debut.slice(0, 10) ? src.dateGrille : debut.slice(0, 10));
      const quand = `${jourGrille}T00:00:00.000Z`;
      const age = (Date.parse(debut) - Date.parse(quand)) / 864e5;
      const a = analyser(src.contenu, src.nomFichier, { site: promoteur.site });
      st.pages = 1; st.ignorees = a.ignorees.length;
      for (const p of a.programmes) {
        if (programmeAccession(p)) p.accession = true; // BRS, PSLA : résidence principale uniquement (écarté de l'offre Jeanbrun à l'export)
        const prog = enregistrerProgramme(promoteur.id, p, quand, { perspectives: false });
        const res = enregistrerLots(prog, p.lots, quand);
        st.programmes++; st.lots += res.ok; st.rejets += res.rejets.length; st.horsPerimetre += res.horsPerimetre || 0;
        for (const r of res.rejets.slice(0, 3)) journal.log(`[${promoteur.id}] lot écarté (ligne ${r.lot._ligne}) : ${r.motif}`);
      }
      // la grille décrit tout le stock : ce qu'elle ne contient plus est retiré de l'offre
      st.retires = d.prepare('UPDATE programmes SET actif = 0 WHERE promoteur_id = ? AND last_seen < ? AND actif = 1').run(promoteur.id, quand).changes;
      d.prepare('UPDATE lots SET actif = 0 WHERE programme_id IN (SELECT id FROM programmes WHERE actif = 0)').run();
      const motifs = Object.entries(a.ignorees.reduce((m, x) => ((m[x.motif] = (m[x.motif] || 0) + 1), m), {})).map(([k, n]) => `${n} ${k}`).join(', ');
      message = `${src.origine} « ${src.nomFichier} » du ${dateFr(jourGrille)} : ${a.resume.lignes} lignes, ${st.lots} lots retenus${a.ignorees.length ? `, lignes écartées : ${motifs}` : ''}`;
      if (a.manquantes.length) message += ` ; colonnes non trouvées : ${a.manquantes.join(', ')}`;
      if (!st.programmes) { statut = 'vide'; }
      else if (age > validiteJours(promoteur)) { statut = 'perime'; message = `Grille de plus de ${validiteJours(promoteur)} jours, non publiée. ${message}`; }
    }
  } catch (e) {
    statut = 'echec'; message = e.message; st.erreurs++;
  }
  journal.log(`[${promoteur.id}] ${statut} : ${st.programmes} programmes, ${st.lots} lots retenus, ${st.horsPerimetre} hors périmètre${message ? ' — ' + message : ''}`);
  d.prepare('UPDATE collectes SET fin = ?, statut = ?, pages = ?, programmes = ?, lots = ?, erreurs = ?, message = ? WHERE id = ?')
    .run(maintenant(), statut, st.pages, st.programmes, st.lots, st.erreurs, message, runId);
  return { promoteur: promoteur.id, nom: promoteur.nom, statut, message, ...st };
}

module.exports = { collecterFlux, chargerSource, validiteJours };
