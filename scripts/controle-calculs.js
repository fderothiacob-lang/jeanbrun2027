'use strict';
/*
 * Contrôle des calculs sur l'offre publiée : simule chaque lot pour quelques profils types et signale
 * les résultats invraisemblables (effort d'épargne négatif, loyer ou prix au m² hors norme).
 * Lancé par .github/workflows/controle.yml (lecture de l'offre dans Netlify Blobs).
 */
require('dotenv').config();
const { magasin } = require('../src/plateforme/stockage');
const { deplier } = require('../src/plateforme/offre');
const J = require('../src/engine/jeanbrun2027');

const PROFILS = {
  'couple 1 enfant, 75 000 €, apport 5 000 €': { revenusNetsAnnuels: 75000, couple: true, enfants: 1, apport: 5000 },
  'couple 2 enfants, 85 000 €, apport 20 000 €': { revenusNetsAnnuels: 85000, couple: true, enfants: 2, apport: 20000 }
};
const r0 = x => Math.round(x);
const quantiles = (t, qs = [0, 0.1, 0.5, 0.9, 1]) => { const s = [...t].sort((a, b) => a - b); return qs.map(q => s.length ? r0(s[Math.min(s.length - 1, Math.floor(q * s.length))]) : null); };

(async () => {
  const brut = await magasin('offre').lire('courante');
  if (!brut) throw new Error('offre introuvable');
  const o = deplier(brut);
  const zones = new Set(J.H.zonesEligibles);
  const lots = o.lots.filter(l => zones.has(l.zone));
  console.log(`Offre du ${brut.maj} : ${o.lots.length} lots, ${lots.length} en zone éligible, ${o.lots.length - lots.length} sans zone reconnue.`);
  // programmes au prix au m² anormalement bas pour leur zone : souvent un prix à TVA réduite lu comme un prix à TVA 20 %
  const m2 = l => J.normaliserPrix(l.prix_affiche, l.tva_affichee).ttc20 / l.surface;
  const medianes = {};
  for (const z of zones) { const t = lots.filter(l => l.zone === z).map(m2).sort((a, b) => a - b); medianes[z] = t[Math.floor(t.length / 2)] || null; }
  const parProg = new Map();
  for (const l of lots) { const k = l.programme_id; (parProg.get(k) || parProg.set(k, []).get(k)).push(l); }
  const suspects = [...parProg.values()].map(t => ({ l: t[0], m2: t.map(m2).sort((a, b) => a - b)[Math.floor(t.length / 2)], n: t.length }))
    .filter(x => medianes[x.l.zone] && x.m2 < 0.6 * medianes[x.l.zone]).sort((a, b) => a.m2 / medianes[a.l.zone] - b.m2 / medianes[b.l.zone]);
  console.log(`\nPrix au m² médian TTC 20 % par zone : ${Object.entries(medianes).map(([z, v]) => `${z} ${r0(v || 0)} €`).join(' · ')}`);
  console.log(`Programmes à moins de 60 % du prix médian de leur zone (à vérifier) : ${suspects.length}`);
  for (const x of suspects.slice(0, 30)) console.log(`  ${r0(x.m2)} €/m² (zone ${x.l.zone}, ${r0(100 * x.m2 / medianes[x.l.zone])} %) | ${x.l.promoteur_id} | ${x.l.programme} | ${x.l.ville} | ${x.n} lots | TVA lue ${x.l.tva_affichee} | ${x.l.programme_url}`);
  const sortie = {};
  for (const [nom, saisie] of Object.entries(PROFILS)) {
    const profil = J.profilFiscal(saisie);
    const res = lots.map(l => {
      const s = J.simulerLot(l, saisie, profil);
      return { l, s };
    });
    const negatifs = res.filter(x => x.s.effortMensuel < 0);
    const grouper = f => Object.entries(res.reduce((m, x) => { const k = f(x); m[k] = m[k] || [0, 0]; m[k][0]++; if (x.s.effortMensuel < 0) m[k][1]++; return m; }, {})).map(([k, [n, neg]]) => `${k}: ${neg}/${n}`).join(' · ');
    console.log(`\n===== Profil ${nom} (TMI ${profil.tmi * 100} %) =====`);
    console.log(`Efforts mensuels (min, 10 %, médiane, 90 %, max) : ${quantiles(res.map(x => x.s.effortMensuel)).join(' / ')} €`);
    console.log(`Lots à effort négatif (non proposés sur le site) : ${negatifs.length} sur ${res.length}`);
    console.log(`Par zone : ${grouper(x => x.l.zone)}`);
    console.log(`Par promoteur : ${grouper(x => x.l.promoteur_id)}`);
    console.log(`Par TVA affichée : ${grouper(x => x.l.tva_affichee)}`);
    console.log(`Par type de prix : ${grouper(x => x.l.type_prix)}`);
    console.log(`Par prix au m² TTC 20 % : ${grouper(x => { const m = x.s.prixTTC20 / x.l.surface; return m < 3000 ? '< 3 000' : m < 4000 ? '3-4 000' : m < 5000 ? '4-5 000' : m < 6000 ? '5-6 000' : '≥ 6 000'; })}`);
    if (negatifs.length) {
      console.log(`Loyer au m² habitable des lots négatifs (min/10 %/méd./90 %/max) : ${quantiles(negatifs.map(x => x.s.loyer / x.l.surface)).join(' / ')} €`);
      console.log(`Prix au m² TTC 20 % des lots négatifs : ${quantiles(negatifs.map(x => x.s.prixTTC20 / x.l.surface)).join(' / ')} €`);
      console.log('Les 40 plus négatifs :');
      for (const { l, s } of negatifs.sort((a, b) => a.s.effortMensuel - b.s.effortMensuel).slice(0, 40)) {
        console.log(`  ${s.effortMensuel} €/mois | ${l.promoteur_id} | ${l.programme} | ${l.ville} ${l.code_postal || ''} | zone ${l.zone} | ${l.typologie || '?'} ${l.surface} m²${l.annexes ? ` + ${l.annexes}` : ''} | affiché ${l.prix_affiche} € TVA ${l.tva_affichee}${l.type_prix !== 'lot' ? ' (' + l.type_prix + ')' : ''} | ${r0(s.prixTTC20 / l.surface)} €/m² TTC20 | loyer ${s.loyer} € (${(s.loyer / l.surface).toFixed(1)} €/m²) | mensualité ${s.mensualite} € | impôt -${s.economieImpotAn} €/an | ${l.programme_url}`);
      }
    }
    sortie[nom] = { lots: res.length, negatifs: negatifs.length };
  }
  sortie.prixSuspects = suspects.length;
  console.log('CONTROLE_JSON ' + JSON.stringify(sortie));
})().catch(e => { console.error(e); process.exit(1); });
