'use strict';
/*
 * Stockage clé → valeur JSON.
 *  - En ligne (fonctions Netlify) : Netlify Blobs, contexte fourni automatiquement.
 *  - Depuis GitHub Actions : Netlify Blobs avec NETLIFY_SITE_ID et NETLIFY_AUTH_TOKEN.
 *  - En local (STOCKAGE=fichiers, tests, serveur de développement) : fichiers JSON dans data/blobs/.
 * Magasins utilisés : offre, recherches, leads, codes, compteurs, clics (redirections vers les promoteurs),
 * clics-programmes (nom et ville des programmes cliqués), flux (grilles de prix déposées), config.
 */
const fs = require('fs');
const path = require('path');

const RACINE_LOCALE = () => process.env.STOCKAGE_DOSSIER || path.join(__dirname, '../../data/blobs');
const envNetlify = k => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];
// dans une fonction déployée, le runtime Netlify fournit lui-même le contexte d'accès aux Blobs
const contexteNetlify = () => !!(globalThis.Netlify || globalThis.netlifyBlobsContext || envNetlify('NETLIFY_BLOBS_CONTEXT'));
const accesDistant = () => !!(process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN);
const enLocal = () => process.env.STOCKAGE === 'fichiers' || (!contexteNetlify() && !accesDistant());

const cleSure = k => String(k).replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 300);

function magasinFichiers(nom) {
  const dossier = path.join(RACINE_LOCALE(), nom);
  const chemin = k => path.join(dossier, cleSure(k) + '.json');
  return {
    async lire(k) { try { return JSON.parse(fs.readFileSync(chemin(k), 'utf8')); } catch { return null; } },
    async ecrire(k, v) { fs.mkdirSync(dossier, { recursive: true }); fs.writeFileSync(chemin(k), JSON.stringify(v)); },
    async ecrireSiNouveau(k, v) {
      fs.mkdirSync(dossier, { recursive: true });
      try { fs.writeFileSync(chemin(k), JSON.stringify(v), { flag: 'wx' }); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
    },
    async supprimer(k) { try { fs.unlinkSync(chemin(k)); } catch { /* déjà absent */ } },
    async lister(prefixe = '') {
      try { return fs.readdirSync(dossier).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(k => k.startsWith(cleSure(prefixe))).sort(); }
      catch { return []; }
    }
  };
}

function magasinNetlify(nom) {
  const { getStore } = require('@netlify/blobs');
  const options = { name: nom, consistency: 'strong' };
  if (!contexteNetlify()) { options.siteID = process.env.NETLIFY_SITE_ID; options.token = process.env.NETLIFY_AUTH_TOKEN; delete options.consistency; }
  const s = getStore(options);
  return {
    lire: k => s.get(cleSure(k), { type: 'json' }),
    ecrire: (k, v) => s.setJSON(cleSure(k), v),
    ecrireSiNouveau: async (k, v) => { const r = await s.setJSON(cleSure(k), v, { onlyIfNew: true }); return r ? r.modified !== false : true; },
    supprimer: k => s.delete(cleSure(k)),
    async lister(prefixe = '') {
      const cles = [];
      for await (const page of s.list({ prefix: cleSure(prefixe), paginate: true })) cles.push(...page.blobs.map(b => b.key));
      return cles.sort();
    }
  };
}

// magasin Netlify recréé à chaque appel : le contexte d'accès est propre à chaque invocation
const magasin = nom => (enLocal() ? magasinFichiers(nom) : magasinNetlify(nom));

/* Identifiants datés : la date en tête permet de compter et de purger par préfixe */
const jour = (d = new Date()) => d.toISOString().slice(0, 10).replace(/-/g, '');
const identifiant = () => `${jour()}-${require('crypto').randomUUID()}`;
const dateDeId = id => { const m = String(id).match(/^(\d{4})(\d{2})(\d{2})-/); return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`) : null; };

module.exports = { magasin, identifiant, jour, dateDeId, enLocal, cleSure };
