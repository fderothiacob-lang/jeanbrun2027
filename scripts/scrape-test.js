'use strict';
/*
 * Outil de calibrage des promoteurs (aucune écriture en base, sauf avec --enregistrer).
 *
 *   npm run scrape:test -- decouvrir <id>                  sitemaps, motifs d'URL fréquents, pages retenues
 *   npm run scrape:test -- page <id> <url> [--rendu]       extraction d'une page programme
 *   npm run scrape:test -- collecter <id> [--max 5]        collecte réelle limitée (enregistre en base)
 */
require('dotenv').config();
const { PROMOTEURS } = require('../config/promoteurs');
const { Fetcher, rendre, fermerNavigateur } = require('../src/scraper/fetcher');
const { decouvrirProgrammes, motifsFrequents } = require('../src/scraper/decouverte');
const { extrairePage } = require('../src/scraper/extraction');
const { normaliserPrix } = require('../src/engine/jeanbrun2027');

const [cmd, id, url] = process.argv.slice(2);
const opt = k => process.argv.includes(k);
const val = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const promoteur = PROMOTEURS.find(p => p.id === id);
const eur = x => Math.round(x).toLocaleString('fr-FR') + ' €';

(async () => {
  if (!promoteur) { console.log(`Promoteurs : ${PROMOTEURS.map(p => p.id).join(', ')}`); process.exit(cmd ? 1 : 0); }
  const fetcher = new Fetcher({ delaiMs: 1200 });
  if (cmd === 'decouvrir') {
    console.log(`Sitemaps déclarés : ${(await fetcher.sitemapsDeclares(new URL(promoteur.site).origin)).join(', ') || 'aucun (essai de /sitemap.xml)'}`);
    const d = await decouvrirProgrammes(fetcher, promoteur);
    console.log(`\n${d.total} URL découvertes (${d.sitemaps} sitemaps, ${d.listes} listes) — ${d.retenues.length} retenues par les motifs actuels`);
    console.log('\nMotifs de chemin les plus fréquents (toutes URL) :');
    motifsFrequents(d.toutes).forEach(([m, n]) => console.log(`  ${String(n).padStart(6)}  ${m}`));
    console.log('\nExemples de pages retenues :');
    d.retenues.slice(0, 15).forEach(u => console.log('  ' + u));
    console.log('\n→ Ajustez `inclure` / `exclure` dans config/promoteurs.js, puis testez une page avec : npm run scrape:test -- page ' + id + ' <url>');
  } else if (cmd === 'page') {
    const p = await fetcher.get(url);
    let ex = extrairePage(p.texte, p.url, { promoteur });
    console.log(`Statique : ${ex.lots.length} lots (sources : ${ex.sources.join(', ') || 'aucune'})`);
    if (opt('--rendu') || (!ex.lots.length && promoteur.rendu !== false)) {
      try { const r = await rendre(p.url); ex = extrairePage(r.html, r.url, { promoteur, jsonIntercepte: r.json }); console.log(`Rendu navigateur : ${ex.lots.length} lots (${r.json.length} réponses JSON interceptées)`); }
      catch (e) { console.log(`Rendu navigateur impossible : ${e.message}`); }
    }
    console.log('\nProgramme :', ex.programme);
    console.log(`\nLots (origine : ${ex.origine || '—'}) :`);
    console.table(ex.lots.slice(0, 40).map(l => ({ ref: l.ref, typo: l.typologie, surface: l.surface, annexes: l.annexes, etage: l.etage, prix: eur(l.prixAffiche), tva: l.tvaAffichee, 'prix TVA cible': eur(normaliserPrix(l.prixAffiche, l.tvaAffichee).cible), type: l.typePrix })));
    if (!ex.lots.length) console.log('Aucun lot : essayez --rendu, ou renseignez `selecteurs` pour ce promoteur.');
  } else if (cmd === 'collecter') {
    const { collecterPromoteur } = require('../src/scraper/run');
    const d = await decouvrirProgrammes(fetcher, promoteur);
    const r = await collecterPromoteur(promoteur, { urls: d.retenues.slice(0, +(val('--max') || 5)) });
    console.log(r);
  } else console.log('Commandes : decouvrir | page | collecter');
  await fermerNavigateur();
})().catch(async e => { console.error(e.message); await fermerNavigateur(); process.exit(1); });
