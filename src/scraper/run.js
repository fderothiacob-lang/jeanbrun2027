'use strict';
/*
 * Collecte des offres (tous les trois jours, config/collecte.js).
 * Usage : node src/scraper/run.js                 → tous les promoteurs actifs
 *         node src/scraper/run.js nexity cogedim  → promoteurs choisis
 */
require('dotenv').config();
const { ouvrir, maintenant } = require('../db');
const { PROMOTEURS } = require('../../config/promoteurs');
const { Fetcher, rendre, fermerNavigateur } = require('./fetcher');
const { decouvrirProgrammes } = require('./decouverte');
const { extrairePage } = require('./extraction');
const { enregistrerProgramme, enregistrerLots, retirerProgrammesAbsents, programmeAccession } = require('./persistance');
const { envoyerEmail } = require('../services/email');
const { completerCommunes } = require('../lib/localisation');

let rendusDisponibles = null;
const rendusOk = () => {
  if (rendusDisponibles === null) { try { require.resolve('playwright'); rendusDisponibles = true; } catch { rendusDisponibles = false; } }
  return rendusDisponibles;
};

/* Promoteur alimenté par un flux ou une grille de prix (src/scraper/flux.js). S'il n'y a ni grille ni flux,
   un promoteur marqué `reessai: 'lundi'` voit son site retenté le lundi, sans insister s'il ne répond pas. */
async function collecterPromoteur(promoteur, options = {}) {
  if (promoteur.flux) {
    const { collecterFlux, chargerSource } = require('./flux');
    let source = null;
    try { source = await chargerSource(promoteur, options); } catch { /* erreur relevée et consignée par collecterFlux */ }
    const lundi = new Date().getUTCDay() === 1;
    if (source || !(promoteur.reessai === 'lundi' && lundi)) return collecterFlux(promoteur, { ...options, source });
    (options.journal || console).log(`[${promoteur.id}] aucune grille ni flux : nouvel essai hebdomadaire de lecture du site`);
  }
  return collecterSite(promoteur, options);
}

async function collecterSite(promoteur, { journal = console, urls = null } = {}) {
  const d = ouvrir();
  const debut = maintenant();
  const fetcher = new Fetcher({ delaiMs: promoteur.delaiMs, journal });
  const runId = d.prepare("INSERT INTO collectes (promoteur_id, debut, statut) VALUES (?, ?, 'en_cours')").run(promoteur.id, debut).lastInsertRowid;
  const st = { pages: 0, programmes: 0, lots: 0, erreurs: 0, rejets: 0, horsPerimetre: 0, sansLot: 0, retires: 0, rendus: 0, tva20: 0, tvaReduite: 0, tvaOccupant: 0 };
  let statut = 'ok', message = '';
  try {
    const disc = urls ? { retenues: urls, total: urls.length } : await decouvrirProgrammes(fetcher, promoteur, { journal });
    journal.log(`[${promoteur.id}] ${disc.retenues.length} pages programmes à visiter (sur ${disc.total} URL découvertes)`);
    const REFUS = "Le site refuse l'accès de notre robot (HTTP 403). Nous respectons ce refus : demander au promoteur un flux de ses lots ou l'autorisation du robot.";
    if (!disc.retenues.length && fetcher.refus) { statut = 'refus'; message = REFUS; }
    for (const url of disc.retenues) {
      // le site se met à refuser nos requêtes : on arrête aussitôt pour ce promoteur
      if (fetcher.refusConsecutifs >= 5) { statut = 'refus'; message = `${REFUS} Collecte interrompue après ${st.pages} pages.`; break; }
      try {
        const page = await fetcher.get(url);
        st.pages++;
        let ex = extrairePage(page.texte, page.url, { promoteur });
        const rendre_ = promoteur.rendu === true || (promoteur.rendu === 'auto' && !ex.lots.length);
        if (rendre_ && rendusOk()) {
          await fetcher._attendreTour(new URL(page.url).origin);
          const r = await rendre(page.url);
          st.rendus++;
          ex = extrairePage(r.html, r.url, { promoteur, jsonIntercepte: r.json });
        }
        // contrôle TVA : prix à 20 % repris à côté d'un prix réduit, prix réduits recalculés, lots BRS/PSLA écartés
        if (ex.tva) {
          // quelques exemples dans le journal, pour vérifier les pages concernées
          for (const [k, n, lib] of [['tva20', ex.tva.paires, 'prix à TVA 20 % repris'], ['tvaReduite', ex.tva.reduits, 'prix à TVA réduite recalculés'], ['tvaOccupant', ex.tva.occupant, 'lots BRS/PSLA écartés']]) {
            if (n && st[k + 'Pages'] === undefined) st[k + 'Pages'] = 0;
            if (n && ++st[k + 'Pages'] <= 4) journal.log(`[${promoteur.id}] TVA, ${lib} (${n}) : ${page.url}${ex.tva.exemple ? ' — ' + ex.tva.exemple : ''}`);
          }
          st.tva20 += ex.tva.paires; st.tvaReduite += ex.tva.reduits; st.tvaOccupant += ex.tva.occupant;
        }
        if (!ex.lots.length) {
          st.sansLot++;
          // quelques exemples dans le journal, pour calibrer le promoteur
          if (st.sansLot <= 8) journal.log(`[${promoteur.id}] sans lot lisible : ${page.url}${rendre_ ? ' (après rendu navigateur)' : ''}`);
          continue;
        }
        // BRS, PSLA : résidence principale uniquement. Gardé avec une marque pour le site résidence principale,
        // écarté de l'offre Jeanbrun à l'export
        if (programmeAccession(ex.programme, page.url)) ex.programme.accession = true;
        const prog = enregistrerProgramme(promoteur.id, ex.programme, debut, { perspectives: promoteur.perspectives !== false });
        const res = enregistrerLots(prog, ex.lots, debut);
        st.programmes++; st.lots += res.ok; st.rejets += res.rejets.length; st.horsPerimetre += res.horsPerimetre || 0;
      } catch (e) {
        if (!e.robots) { st.erreurs++; if (!e.refus || fetcher.refusConsecutifs <= 1) journal.warn(`[${promoteur.id}] ${url} : ${e.message}`); }
      }
    }
    // lecteur seul (Vinci) : ce que le lecteur dédié n'a pas lu à cette collecte est retiré aussitôt, sans attendre,
    // pour ne pas garder de prix lus autrement ; si la collecte a échoué en bloc, rien n'est retiré
    st.retires = promoteur.lecteurSeul && st.programmes > 0 ? retirerProgrammesAbsents(promoteur.id, 0, { avant: debut }) : retirerProgrammesAbsents(promoteur.id);
    if (!st.programmes && statut === 'ok') { statut = 'vide'; message = 'Aucun lot extrait : configuration à calibrer ou site inaccessible'; }
  } catch (e) {
    statut = 'echec'; message = e.message; journal.error(`[${promoteur.id}] échec : ${e.message}`);
  }
  journal.log(`[${promoteur.id}] ${statut} : ${st.pages} pages, ${st.programmes} programmes, ${st.lots} lots retenus, ${st.horsPerimetre} hors périmètre, ${st.sansLot} pages sans lot, ${st.erreurs} erreurs${message ? ' — ' + message : ''}`);
  journal.log(`[${promoteur.id}] TVA : ${st.tva20} prix à TVA 20 % repris à la place d'un prix réduit, ${st.tvaReduite} prix publiés à TVA réduite seulement (recalculés depuis le hors taxes), ${st.tvaOccupant} lots BRS/PSLA écartés`);
  d.prepare('UPDATE collectes SET fin = ?, statut = ?, pages = ?, programmes = ?, lots = ?, erreurs = ?, message = ? WHERE id = ?')
    .run(maintenant(), statut, st.pages, st.programmes, st.lots, st.erreurs, message || JSON.stringify({ sansLot: st.sansLot, rejets: st.rejets, horsPerimetre: st.horsPerimetre, retires: st.retires, rendus: st.rendus, tva20: st.tva20, tvaReduite: st.tvaReduite, tvaOccupant: st.tvaOccupant }), runId);
  for (const k of ['tva20Pages', 'tvaReduitePages', 'tvaOccupantPages']) delete st[k];
  return { promoteur: promoteur.id, nom: promoteur.nom, statut, message, ...st };
}

async function pool(taches, n) {
  const res = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < taches.length) { const k = i++; res[k] = await taches[k](); } }));
  return res;
}

async function collecterTout({ ids = [], journal = console } = {}) {
  const liste = PROMOTEURS.filter(p => p.actif && (!ids.length || ids.includes(p.id)));
  const precedent = id => ouvrir().prepare("SELECT lots FROM collectes WHERE promoteur_id = ? AND statut = 'ok' ORDER BY id DESC LIMIT 1 OFFSET 1").get(id);
  const debut = Date.now();
  const resultats = await pool(liste.map(p => () => collecterPromoteur(p, { journal })), +(process.env.SCRAPER_CONCURRENCE || 4));
  await fermerNavigateur();
  // commune des programmes dont la page ne la donne pas (coordonnées, adresse de la page, nom du programme)
  await completerCommunes({ ids: liste.map(p => p.id), journal }).catch(e => journal.warn(`[localisation] ${e.message}`));
  const anomalies = resultats.filter(r => {
    const prev = precedent(r.promoteur);
    return r.statut !== 'ok' || (prev && prev.lots > 20 && r.lots < prev.lots * 0.5);
  });
  const total = ouvrir().prepare('SELECT COUNT(*) n FROM lots WHERE actif = 1 AND perimetre = 1').get().n;
  const resume = resultats.map(r => `${r.nom.padEnd(28)} ${r.statut.padEnd(6)} ${String(r.programmes).padStart(4)} programmes ${String(r.lots).padStart(6)} lots ${String(r.erreurs).padStart(4)} erreurs`).join('\n');
  journal.log(`\nCollecte terminée en ${Math.round((Date.now() - debut) / 60000)} min — ${total} lots actifs\n${resume}`);
  if (process.env.ADMIN_EMAIL && (anomalies.length || process.env.RAPPORT_QUOTIDIEN === '1')) {
    await envoyerEmail({
      a: process.env.ADMIN_EMAIL,
      sujet: `[Jeanbrun2027] Collecte du ${new Date().toLocaleDateString('fr-FR')} : ${total} lots actifs${anomalies.length ? ` · ${anomalies.length} anomalie(s)` : ''}`,
      texte: `${resume}\n\nAnomalies (collecte vide, en échec ou en baisse de plus de 50 %) :\n${anomalies.map(a => `- ${a.nom} : ${a.statut} ${a.message || ''}`).join('\n') || 'aucune'}\n\nCalibrage : npm run scrape:test -- decouvrir <id>`,
      html: `<pre style="font:13px monospace">${resume}</pre><p><b>Anomalies :</b><br>${anomalies.map(a => `${a.nom} : ${a.statut} ${a.message || ''}`).join('<br>') || 'aucune'}</p>`
    }).catch(e => journal.warn(`Rapport non envoyé : ${e.message}`));
  }
  return resultats;
}

if (require.main === module) {
  collecterTout({ ids: process.argv.slice(2) }).then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
}

module.exports = { collecterTout, collecterPromoteur };
