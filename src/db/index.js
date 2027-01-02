'use strict';
/*
 * Base SQLite (module node:sqlite intégré à Node ≥ 22.13 : aucune dépendance native à compiler).
 * Un seul fichier : data/jeanbrun2027.db (à sauvegarder après chaque collecte, cf. README).
 */
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS communes (
  code_insee TEXT PRIMARY KEY, nom TEXT NOT NULL, nom_norm TEXT, codes_postaux TEXT, departement TEXT,
  zone TEXT, lat REAL, lng REAL
);
CREATE INDEX IF NOT EXISTS idx_communes_nom ON communes(nom_norm);
CREATE INDEX IF NOT EXISTS idx_communes_dep ON communes(departement);
-- commune qui contient un point (geo.api.gouv.fr), gardée pour ne pas redemander à chaque collecte
CREATE TABLE IF NOT EXISTS communes_points (cle TEXT PRIMARY KEY, code_insee TEXT, quand TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS programmes (
  id TEXT PRIMARY KEY, promoteur_id TEXT NOT NULL, nom TEXT, url TEXT NOT NULL UNIQUE,
  ville TEXT, code_postal TEXT, code_insee TEXT, departement TEXT, zone TEXT, adresse TEXT, lat REAL, lng REAL,
  image TEXT, livraison TEXT, nb_logements INTEGER,
  first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, actif INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_prog_promoteur ON programmes(promoteur_id, actif);
CREATE INDEX IF NOT EXISTS idx_prog_dep ON programmes(departement, actif);

CREATE TABLE IF NOT EXISTS lots (
  id TEXT PRIMARY KEY, programme_id TEXT NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  ref TEXT, typologie TEXT, pieces INTEGER, surface REAL NOT NULL, annexes REAL, etage INTEGER,
  prix_affiche REAL NOT NULL, tva_affichee REAL NOT NULL DEFAULT 0.2, type_prix TEXT NOT NULL DEFAULT 'lot',
  prix_ht REAL, prix_ttc20 REAL, prix_cible REAL, prix_precedent REAL,
  url TEXT, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, actif INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_lots_actifs ON lots(actif, prix_cible);
CREATE INDEX IF NOT EXISTS idx_lots_prog ON lots(programme_id);

CREATE TABLE IF NOT EXISTS collectes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, promoteur_id TEXT, debut TEXT, fin TEXT, statut TEXT,
  pages INTEGER DEFAULT 0, programmes INTEGER DEFAULT 0, lots INTEGER DEFAULT 0, erreurs INTEGER DEFAULT 0, message TEXT
);

CREATE TABLE IF NOT EXISTS recherches (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, saisie_json TEXT, resultat_json TEXT, ip_hash TEXT, utm_json TEXT
);

CREATE TABLE IF NOT EXISTS clics (
  id INTEGER PRIMARY KEY AUTOINCREMENT, recherche_id TEXT, lot_id TEXT, promoteur_id TEXT, created_at TEXT NOT NULL, ip_hash TEXT
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, recherche_id TEXT,
  prenom TEXT, nom TEXT, email TEXT, telephone TEXT, creneau TEXT, objectif TEXT, horizon TEXT,
  lots_interet_json TEXT, profil_json TEXT,
  consent_rgpd INTEGER NOT NULL DEFAULT 0, consent_partenaires INTEGER NOT NULL DEFAULT 0, consent_texte TEXT, consent_at TEXT,
  ip_hash TEXT, user_agent TEXT, email_verifie_at TEXT, tel_verifie_at TEXT,
  statut TEXT NOT NULL DEFAULT 'a_verifier', transmis_at TEXT, utm_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_leads_statut ON leads(statut, created_at);
CREATE INDEX IF NOT EXISTS idx_leads_tel ON leads(telephone);

CREATE TABLE IF NOT EXISTS codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE, canal TEXT NOT NULL,
  code_hash TEXT NOT NULL, expire_at TEXT NOT NULL, tentatives INTEGER NOT NULL DEFAULT 0,
  envoye_at TEXT NOT NULL, verifie_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_codes_lead ON codes(lead_id, canal);

CREATE TABLE IF NOT EXISTS evenements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, type TEXT NOT NULL, recherche_id TEXT, lead_id TEXT, meta_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_evt_type ON evenements(type, created_at);
`;

let db;
function ouvrir(fichier = process.env.DB_PATH || path.join(__dirname, '../../data/jeanbrun2027.db')) {
  if (db) return db;
  if (fichier !== ':memory:') fs.mkdirSync(path.dirname(fichier), { recursive: true });
  db = new DatabaseSync(fichier);
  db.exec(SCHEMA);
  // migrations : colonnes ajoutées après la première mise en production
  const colonnes = db.prepare('PRAGMA table_info(programmes)').all().map(c => c.name);
  if (!colonnes.includes('images')) db.exec('ALTER TABLE programmes ADD COLUMN images TEXT');
  // résidence principale : programmes en accession aidée (BRS, PSLA…) et lots hors offre Jeanbrun gardés avec une marque
  if (!colonnes.includes('accession')) db.exec('ALTER TABLE programmes ADD COLUMN accession INTEGER NOT NULL DEFAULT 0');
  const colLots = db.prepare('PRAGMA table_info(lots)').all().map(c => c.name);
  if (!colLots.includes('prix_reduit')) db.exec('ALTER TABLE lots ADD COLUMN prix_reduit REAL');
  if (!colLots.includes('tva_reduite')) db.exec('ALTER TABLE lots ADD COLUMN tva_reduite REAL');
  if (!colLots.includes('occupant')) db.exec('ALTER TABLE lots ADD COLUMN occupant INTEGER NOT NULL DEFAULT 0');
  if (!colLots.includes('perimetre')) db.exec('ALTER TABLE lots ADD COLUMN perimetre INTEGER NOT NULL DEFAULT 1');
  if (!colLots.includes('nature')) db.exec("ALTER TABLE lots ADD COLUMN nature TEXT NOT NULL DEFAULT 'appartement'");
  return db;
}
function fermer() { if (db) { db.close(); db = null; } }

// Transaction simple (node:sqlite n'a pas encore d'aide dédiée)
function transaction(fn) {
  const d = ouvrir();
  d.exec('BEGIN');
  try { const r = fn(d); d.exec('COMMIT'); return r; }
  catch (e) { d.exec('ROLLBACK'); throw e; }
}

const maintenant = () => new Date().toISOString();
// node:sqlite renvoie des objets sans prototype : on les normalise pour JSON et les tests
const plat = r => (r ? { ...r } : r);

function evenement(type, { rechercheId = null, leadId = null, meta = null } = {}) {
  ouvrir().prepare('INSERT INTO evenements (created_at, type, recherche_id, lead_id, meta_json) VALUES (?, ?, ?, ?, ?)')
    .run(maintenant(), type, rechercheId, leadId, meta ? JSON.stringify(meta) : null);
}

module.exports = { ouvrir, fermer, transaction, maintenant, plat, evenement };
