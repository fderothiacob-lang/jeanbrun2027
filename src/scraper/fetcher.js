'use strict';
/*
 * Accès réseau poli : un site à la fois par file, pause entre requêtes, respect de robots.txt,
 * nouvelles tentatives sur 429/5xx, identification claire du robot.
 */
const zlib = require('zlib');
const robotsParser = require('robots-parser');

const UA = process.env.SCRAPER_USER_AGENT
  || 'Jeanbrun2027Bot/1.0 (+https://www.jeanbrun2027.com/robot ; contact : robot@jeanbrun2027.com)';
const pause = ms => new Promise(r => setTimeout(r, ms));

class Fetcher {
  constructor({ delaiMs = 2500, timeoutMs = 30000, tentatives = 3, journal = console } = {}) {
    this.delaiMs = delaiMs; this.timeoutMs = timeoutMs; this.tentatives = tentatives; this.journal = journal;
    this.refus = 0; this.refusConsecutifs = 0; // réponses 401/403 : le site refuse notre robot
    this.dernier = new Map();   // hôte → horodatage de la dernière requête
    this.robots = new Map();    // origine → parseur robots.txt
    this.files = new Map();     // hôte → promesse de la requête en cours (sérialise par hôte)
  }

  async robotsPour(origine) {
    if (this.robots.has(origine)) return this.robots.get(origine);
    let txt = '';
    try {
      const r = await fetch(`${origine}/robots.txt`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(this.timeoutMs) });
      if (r.ok) txt = await r.text();
      else if (r.status === 401 || r.status === 403) this.refus++;
    } catch (e) { this.journal.warn?.(`robots.txt indisponible pour ${origine} : ${e.message}`); }
    const p = robotsParser(`${origine}/robots.txt`, txt);
    this.robots.set(origine, p);
    return p;
  }

  async autorise(url) {
    const u = new URL(url);
    const p = await this.robotsPour(u.origin);
    return p.isAllowed(url, UA) !== false;
  }

  async sitemapsDeclares(origine) { return (await this.robotsPour(origine)).getSitemaps(); }

  async _attendreTour(origine) {
    const hote = origine;
    const delai = (await this.robotsPour(origine)).getCrawlDelay(UA);
    const min = Math.max(this.delaiMs, (delai || 0) * 1000);
    const ecoule = Date.now() - (this.dernier.get(hote) || 0);
    if (ecoule < min) await pause(min - ecoule + Math.random() * 600);
    this.dernier.set(hote, Date.now());
  }

  /* GET texte (HTML, XML, JSON). Retourne { url, statut, type, texte } ou lève une erreur. */
  async get(url, { binaire = false, accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' } = {}) {
    if (!(await this.autorise(url))) { const e = new Error(`Interdit par robots.txt : ${url}`); e.robots = true; throw e; }
    const hote = new URL(url).origin;
    const precedente = this.files.get(hote) || Promise.resolve();
    const tache = precedente.catch(() => {}).then(async () => {
      let derniere;
      for (let k = 0; k < this.tentatives; k++) {
        await this._attendreTour(hote);
        try {
          const r = await fetch(url, {
            redirect: 'follow', signal: AbortSignal.timeout(this.timeoutMs),
            headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'fr-FR,fr;q=0.9' }
          });
          if (r.status === 429 || r.status >= 500) { derniere = new Error(`HTTP ${r.status}`); await pause(5000 * (k + 1)); continue; }
          if (r.status === 401 || r.status === 403) { this.refus++; this.refusConsecutifs++; }
          if (!r.ok) { const e = new Error(`HTTP ${r.status} : ${url}`); e.statut = r.status; e.refus = r.status === 401 || r.status === 403; throw e; }
          this.refusConsecutifs = 0;
          let buf = Buffer.from(await r.arrayBuffer());
          if (buf[0] === 0x1f && buf[1] === 0x8b) buf = zlib.gunzipSync(buf);
          return { url: r.url, statut: r.status, type: r.headers.get('content-type') || '', texte: binaire ? buf : buf.toString('utf8') };
        } catch (e) {
          if (e.statut && e.statut < 500) throw e;
          derniere = e;
        }
      }
      throw derniere;
    });
    this.files.set(hote, tache);
    return tache;
  }
}

/* Rendu navigateur (Playwright, dépendance optionnelle) : renvoie le HTML final et toutes les réponses JSON reçues. */
let navigateur = null;
async function rendre(url, { timeoutMs = 25000 } = {}) {
  let pw;
  try { pw = require('playwright'); } catch { throw new Error('Playwright non installé : npm i playwright && npx playwright install chromium'); }
  if (!navigateur) navigateur = await pw.chromium.launch({ headless: true });
  const ctx = await navigateur.newContext({ userAgent: UA, locale: 'fr-FR' });
  const page = await ctx.newPage();
  const json = [];
  page.on('response', async resp => {
    try {
      const t = resp.headers()['content-type'] || '';
      if (!/json/i.test(t)) return;
      const lg = +(resp.headers()['content-length'] || 0);
      if (lg > 8e6) return;
      json.push({ url: resp.url(), data: await resp.json() });
    } catch { /* réponse illisible : ignorée */ }
  });
  try {
    // « networkidle » n'arrive jamais sur les sites chargés de traceurs : on attend le DOM, puis au plus 6 s de calme réseau
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    // certains sites chargent la grille des lots au défilement
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 900) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 150)); } });
    await page.waitForTimeout(1200);
    return { html: await page.content(), json, url: page.url() };
  } finally { await ctx.close(); }
}
async function fermerNavigateur() { if (navigateur) { await navigateur.close(); navigateur = null; } }

module.exports = { Fetcher, rendre, fermerNavigateur, UA };
