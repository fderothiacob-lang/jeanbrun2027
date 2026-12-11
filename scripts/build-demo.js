'use strict';
/*
 * Construit dist/jeanbrun2027-demo.html : le site complet dans un seul fichier, sans serveur.
 * Même front, même moteur v10.7, même algorithme de sélection ; offre = programmes fictifs (config/demo.js) ;
 * e-mails et SMS simulés (codes affichés à l'écran). Sert à montrer le parcours avant la mise en ligne.
 */
process.env.DB_PATH = ':memory:';
const fs = require('fs');
const path = require('path');
const R = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const { ouvrir } = require('../src/db');

// 1. Offre de démonstration, chargée exactement comme le fait le serveur
ouvrir();
process.argv.push('--demo');
require('./seed-demo.js');
const { chargerCandidats } = require('../src/engine/candidats-sqlite');
const { PROMOTEURS_DEMO, COMMUNES } = require('../config/demo');
const DEP = require('../src/lib/departements');
const lots = chargerCandidats({ type: 'france' }).map(l => ({ ...l, programme_url: '#demo-promoteur', lot_url: null }));

// 2. Mini-assemblage des modules du moteur pour le navigateur
const modules = {
  hyp: R('config/hypotheses.js'), moteur: R('src/engine/simulateur-v10_7.js'), j: R('src/engine/jeanbrun2027.js'), sel: R('src/engine/selection.js'),
  db: 'module.exports = { ouvrir() { throw new Error("pas de base dans la démo"); } };',
  geo: `module.exports = { haversineKm: ${require('../src/lib/geo').haversineKm.toString()}, communeParCode() { return null; } };`
};
const carte = { '../../config/hypotheses': 'hyp', './simulateur-v10_7': 'moteur', './jeanbrun2027': 'j', './selection': 'sel', '../db': 'db', '../lib/geo': 'geo' };
const bundle = `(function () {
  const defs = {${Object.entries(modules).map(([k, src]) => `\n${JSON.stringify(k)}: function (module, exports, require) {\n${src}\n}`).join(',')}};
  const carte = ${JSON.stringify(carte)}, cache = {};
  function req(n) { const k = carte[n] || n; if (cache[k]) return cache[k].exports; const m = { exports: {} }; cache[k] = m; defs[k](m, m.exports, req); return m.exports; }
  window.JB = { J: req('j'), S: req('sel') };
})();`;

// 3. API simulée dans le navigateur (mêmes réponses que le serveur)
const api = `(function () {
  const LOTS = ${JSON.stringify(lots)};
  const NOMS = ${JSON.stringify(PROMOTEURS_DEMO)};
  const COMMUNES = ${JSON.stringify(COMMUNES.map(([insee, nom, , dep, , lat, lng]) => ({ insee, nom, dep, lat, lng })))};
  const DEP = ${JSON.stringify(DEP)};
  const { J, S } = window.JB;
  // programmes fictifs : trois perspectives d'illustration par programme, générées dans le navigateur
  const cacheVisuels = {};
  const habiller = c => { c.images = cacheVisuels[c.programme] || (cacheVisuels[c.programme] = [0, 1, 2].map(v => window.perspectiveURI(c.programme, v))); c.illustration = true; return c; };
  const ok = data => Promise.resolve({ ok: true, statut: 200, data });
  const ko = (statut, data) => Promise.resolve({ ok: false, statut, data });
  const plat = s => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
  let recherche = null, lead = null;
  window.JB_API = {
    meta: () => ok({ hypotheses: { effortMax: J.H.selection.effortMax, nombreAffiche: J.H.selection.nombreAffiche, maxEtude: J.H.selection.maxEtude }, offre: { lots: LOTS.length, programmes: new Set(LOTS.map(l => l.programme_id)).size, promoteurs: Object.keys(NOMS).length, maj: new Date().toISOString() } }),
    lieux: q => {
      const n = plat(q);
      const deps = [...new Set(LOTS.map(l => l.departement))].filter(c => plat(DEP[c] || '').startsWith(n) || c === n).map(c => ({ type: 'departement', code: c, libelle: DEP[c] + ' (' + c + ')' }));
      const villes = COMMUNES.filter(c => plat(c.nom).startsWith(n)).map(c => ({ type: 'commune', insee: c.insee, libelle: c.nom + ' (' + c.dep + ')', programmes: new Set(LOTS.filter(l => l.ville === c.nom).map(l => l.programme_id)).size }));
      return ok([...deps.slice(0, 3), ...villes.slice(0, 6)]);
    },
    rechercher: b => {
      const { saisie, erreurs } = S.validerSaisie(b);
      if (erreurs.length) return ko(400, { erreur: 'Merci de vérifier les champs indiqués.' });
      let cand = LOTS, loc = saisie.localisation;
      if (loc.type === 'departement') cand = cand.filter(l => l.departement === loc.code);
      if (loc.type === 'commune') { const c = COMMUNES.find(x => x.insee === loc.insee); if (c) cand = cand.filter(l => window.JB.geo(c, l) <= (loc.rayonKm || 20)); }
      const sel = S.selectionner(saisie, cand);
      const id = 'demo-' + Date.now();
      recherche = { id, saisie, sel };
      return ok({ rechercheId: id, profil: sel.profil, lots: sel.lots.map(x => habiller(S.carte(x, id, NOMS))), total: sel.total, plafond: sel.plafond, effortPlafonne: saisie.effortPlafonne,
        nombreAffiche: J.H.selection.nombreAffiche, maxEtude: J.H.selection.maxEtude, conseil: sel.conseil });
    },
    creerLead: b => {
      if (!recherche) return ko(400, { erreur: 'Relancez une recherche.' });
      const code = () => String(Math.floor(100000 + Math.random() * 900000));
      lead = { id: 'lead-demo', b, codes: { email: code(), sms: code() }, email: false, sms: false };
      const e = b.email.trim().toLowerCase(), [u, d] = e.split('@');
      return ok({ leadId: lead.id, emailMasque: u.slice(0, 2) + '•'.repeat(Math.max(1, u.length - 2)) + '@' + d, telAffichage: b.telephone, codesDemo: lead.codes });
    },
    verifier: (id, canal, code) => {
      if (!lead || lead.codes[canal] !== code) return ko(400, { erreur: 'Code incorrect. Encore quelques essais.' });
      lead[canal] = true;
      const complet = lead.email && lead.sms;
      return ok({ email: lead.email, sms: lead.sms, complet, etude: complet ? '#etude' : null });
    },
    renvoyer: () => ok({ ok: true }),
    etude: () => {
      const s = recherche.saisie, p = J.profilFiscal(s), choisis = lead.b.lotsInteret || [];
      const CR = { matin: 'en matinée (9 h - 12 h)', midi: 'entre 12 h et 14 h', apresmidi: "l'après-midi (14 h - 18 h)", soir: 'en fin de journée (18 h - 20 h)', indifferent: 'dès que possible' };
      return ok({ prenom: lead.b.prenom.trim(), creneau: CR[lead.b.creneau], telephone: lead.b.telephone, profil: { tmi: p.tmi, impot: p.impot, parts: p.parts },
        saisie: s, hypotheses: { tva: J.H.tva, detention: J.H.detention },
        lots: (choisis.length ? recherche.sel.lots.filter(x => choisis.includes(x.lot.id)) : recherche.sel.lots.slice(0, 4)).map(x => ({ carte: habiller(S.carte(x, recherche.id, NOMS)), detail: J.simulerLot(x.lot, s, p, J.H, { detail: true }) })) });
    }
  };
  window.JB.geo = ${require('../src/lib/geo').haversineKm.toString()};
})();`;

// 4. Page : feuille de style et polices intégrées, liens internes adaptés, étude affichée dans la même page
const police = f => `url(data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, '../public/fonts', f)).toString('base64')})`;
let css = R('public/assets/style.css')
  .replace(/@font-face \{[^}]*latin-ext[^}]*\}\n/g, '')
  .replace(/url\(\/fonts\/([^)]+)\)/g, (m, f) => police(f));
let html = R('public/index.html')
  .replace(/<link rel="preload"[^>]+>\n/, '')
  .replace('</title>', '</title>\n<meta name="claude:search" content="Démonstration du site Jeanbrun 2027 : une phrase à compléter (revenus, foyer, apport, épargne mensuelle) sélectionne quatre appartements neufs fictifs simulés avec le dispositif Jeanbrun à TVA 10 %. Fiches en vert sapin avec élévations de façade dessinées, tunnel de rappel avec codes de vérification et étude détaillée sur 9 ans. Comparateur et simulateur d\'investissement locatif.">')
  .replace('<link rel="stylesheet" href="/assets/style.css">', `<style>\n${css}\n.demo-bandeau{background:#FFF4D2;color:#5C4300;font-weight:600;border-bottom:1px solid #F5DE9A}.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:min(560px,calc(100% - 32px));background:#0A2540;color:#fff;padding:14px 18px;border-radius:8px;font-size:15px;z-index:50;box-shadow:0 12px 30px -10px rgba(0,0,0,.4)}</style>`)
  .replace('<div class="hypothese">', '<div class="hypothese demo-bandeau"><div class="conteneur"><p>Version de démonstration : promoteurs, programmes et visuels fictifs ; aucun e-mail ni SMS n\'est envoyé.</p></div></div>\n<div class="hypothese">')
  .replace(/href="\/methode"/g, 'href="#methode"').replace(/href="\/(robot|mentions-legales|confidentialite)?"/g, 'href="#"').replace('href="/confidentialite" target="_blank"', 'href="#methode"')
  .replace('<script src="/assets/facade.js"></script>\n<script src="/assets/app.js"></script>', [
    `<script>${R('public/assets/facade.js')}</script>`, `<script>${R('public/assets/perspective.js')}</script>`, `<script>${bundle}</script>`, `<script>${api}</script>`,
    `<script>${R('public/assets/app.js')}</script>`,
    `<script>window.lancerEtude = function () {\n${R('public/assets/etude.js')}\n};</script>`,
    `<script>
document.addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return;
  if (a.getAttribute('href') === '#demo-promoteur' || /\\/go\\//.test(a.getAttribute('href') || '')) { e.preventDefault(); document.querySelectorAll('dialog.galerie[open]').forEach(d => d.close()); let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = 'Démonstration : sur le site réel, ce bouton ouvre la page du programme chez le promoteur, avec le clic comptabilisé et la provenance Jeanbrun 2027.'; t.hidden = false; clearTimeout(window.__toast); window.__toast = setTimeout(() => { t.hidden = true; }, 5000); }
  if (a.id === 'conf-etude') {
    e.preventDefault(); document.getElementById('tunnel').close();
    document.querySelector('main').outerHTML = '<div class="conteneur retour no-print"><button class="lien-discret" id="revenir">Revenir à l\\'accueil</button><span id="imprimer" hidden></span></div><main class="conteneur page" id="etude"></main>';
    window.lancerEtude();
    document.getElementById('revenir').addEventListener('click', () => location.reload());
    window.scrollTo(0, 0);
  }
});
</script>`].join('\n'));
fs.mkdirSync(path.join(__dirname, '../dist'), { recursive: true });
const sortie = path.join(__dirname, '../dist/jeanbrun2027-demo.html');
fs.writeFileSync(sortie, html);
console.log(`Démo construite : ${sortie} (${Math.round(html.length / 1024)} Ko, ${lots.length} lots fictifs)`);
