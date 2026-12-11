'use strict';
/*
 * Contrôle de parité : exécute le simulateur HTML d'origine (navigateur simulé jsdom)
 * et compare ses résultats à ceux du moteur du site, sur plusieurs cas Jeanbrun 2027.
 * Usage : node scripts/parite-simulateur.js chemin/vers/Simulateurs_Jeanbrun_v10_7.html
 */
const fs = require('fs');
const { JSDOM } = require('jsdom');
const J = require('../src/engine/jeanbrun2027');

const fichier = process.argv[2];
if (!fichier) { console.error('Usage : node scripts/parite-simulateur.js <simulateur.html>'); process.exit(2); }
const html = fs.readFileSync(fichier, 'utf8');

const CAS = [
  { nom: 'T2 zone A, couple 1 enfant, 95 k€', prix: 250000, surface: 50, annexes: 6, zone: 'A', revenu: 95000, couple: true, enfants: 1, apport: 20000 },
  { nom: 'T3 zone B1, célibataire, 60 k€', prix: 310000, surface: 64, annexes: 10, zone: 'B1', revenu: 60000, couple: false, enfants: 0, apport: 30000 },
  { nom: 'Studio zone Abis, couple 2 enfants, 180 k€', prix: 285000, surface: 28, annexes: 0, zone: 'Abis', revenu: 180000, couple: true, enfants: 2, apport: 0 },
  { nom: 'T4 zone B2, couple 3 enfants, 120 k€', prix: 395000, surface: 82, annexes: 14, zone: 'B2', revenu: 120000, couple: true, enfants: 3, apport: 50000 }
];

const nombre = s => parseFloat(String(s).replace(/[^\d,\-−]/g, '').replace('−', '-').replace(',', '.'));

function simulateurHTML(c) {
  const H = J.H, ch = H.charges;
  const state = {
    current: 'jeanbrun',
    values: { jeanbrun: {
      prix: String(c.prix), tva: String(H.tva), surface: String(c.surface), annexes: String(c.annexes), zone: c.zone, niveau: H.niveau,
      tauxMode: 'legal', plafondMode: 'legal', loyer: '',
      tf: String(Math.round(ch.taxeFonciereParM2 * c.surface)), charges: String(Math.round(ch.chargesParM2 * c.surface)),
      gestion: String(ch.gestionPct), indexation: String(ch.indexation), detention: String(H.detention), valo: String(ch.valorisation),
      prixRevente: '', forfaitTravaux: ch.forfaitTravaux, apport: String(c.apport), taux: String(H.financement.taux), duree: String(H.financement.duree),
      fraisOfferts: ch.fraisNotaireOfferts, autresRF: '0'
    } },
    profil: { revenu: String(c.revenu), couple: c.couple ? '1' : '0', enfants: String(c.enfants) }
  };
  const dom = new JSDOM(html, {
    url: 'https://simulateur.local/', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) { w.localStorage.setItem('quartus-simulateurs-jeanbrun-v1', JSON.stringify(state)); w.scrollTo = () => {}; }
  });
  const d = dom.window.document;
  const kpi = label => [...d.querySelectorAll('.kpi')].find(k => k.querySelector('.kl').textContent.includes(label));
  const kv = label => [...d.querySelectorAll('.kv div')].find(x => x.querySelector('dt').textContent.includes(label));
  const res = {
    economieImpot: nombre(d.querySelector('.hv').textContent),
    effortMensuel: nombre(kpi("Effort d'épargne").querySelector('.kv1').textContent),
    amortissementAnnuel: nombre(kpi('Amortissement').querySelector('.kv1').textContent),
    loyerPlafond: nombre(kpi('Loyer plafond').querySelector('.kv1').textContent),
    enrichissementNet: nombre(kv('Enrichissement net').querySelector('dd').textContent),
    tresorerieRevente: nombre(kv('Trésorerie nette de revente').querySelector('dd').textContent)
  };
  dom.window.close();
  return res;
}

let ecarts = 0;
for (const c of CAS) {
  const ref = simulateurHTML(c);
  const saisie = { revenuImposable: c.revenu, couple: c.couple, enfants: c.enfants, apport: c.apport };
  const site = J.simulerLot({ prixAffiche: c.prix, tvaAffichee: 0.2, surface: c.surface, annexes: c.annexes, zone: c.zone }, saisie);
  console.log(`\n${c.nom}`);
  for (const k of Object.keys(ref)) {
    const a = ref[k], b = site[k];
    const ok = Math.abs(Math.round(a) - Math.round(b)) <= 1; // arrondis d'affichage à l'euro
    if (!ok) ecarts++;
    console.log(`  ${ok ? 'OK ' : 'ÉCART'} ${k.padEnd(20)} simulateur ${String(Math.round(a)).padStart(8)}   site ${String(Math.round(b)).padStart(8)}`);
  }
}
console.log(ecarts ? `\n${ecarts} écart(s) détecté(s).` : '\nParité confirmée : le site calcule exactement comme le simulateur v10.7.');
process.exit(ecarts ? 1 : 0);
