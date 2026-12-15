'use strict';
/* Communes, zonage ABC et distances */
const { ouvrir } = require('../db');

const normaliser = s => String(s || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte')
  .replace(/[^a-z0-9]+/g, ' ').trim();

// Arrondissements municipaux → commune (le zonage ABC est publié à la commune)
function communeParente(code) {
  const c = String(code || '');
  if (/^751(0[1-9]|1\d|20)$/.test(c)) return '75056';
  if (/^6938[1-9]$/.test(c)) return '69123';
  if (/^132(0[1-9]|1[0-6])$/.test(c)) return '13055';
  return c;
}

function departementDepuisCP(cp) {
  const c = String(cp || '').trim();
  if (!/^\d{5}$/.test(c)) return null;
  if (c.startsWith('97') || c.startsWith('98')) return c.slice(0, 3);
  if (c.startsWith('20')) return +c < 20200 ? '2A' : '2B';
  return c.slice(0, 2);
}

function communeParCode(code) {
  if (!code) return null;
  const d = ouvrir();
  return d.prepare('SELECT * FROM communes WHERE code_insee = ?').get(String(code))
    || d.prepare('SELECT * FROM communes WHERE code_insee = ?').get(communeParente(code)) || null;
}

/* Résolution d'une commune à partir de ce que publient les promoteurs (CP, nom de ville, code INSEE) */
function resoudreCommune({ codeInsee, codePostal, ville, departement } = {}) {
  const d = ouvrir();
  if (codeInsee) { const c = communeParCode(codeInsee); if (c) return c; }
  const nomN = normaliser(ville).replace(/\b(cedex|\d+(e|er|eme)?( arrondissement)?)\b/g, '').trim();
  if (codePostal && /^\d{5}$/.test(codePostal)) {
    const liste = d.prepare("SELECT * FROM communes WHERE (',' || codes_postaux || ',') LIKE ?").all(`%,${codePostal},%`);
    if (liste.length === 1) return liste[0];
    if (liste.length > 1 && nomN) {
      const exact = liste.find(c => c.nom_norm === nomN) || liste.find(c => c.nom_norm.startsWith(nomN) || nomN.startsWith(c.nom_norm));
      if (exact) return exact;
    }
    if (liste.length) return liste[0];
  }
  if (nomN) {
    const liste = d.prepare('SELECT * FROM communes WHERE nom_norm = ?').all(nomN);
    if (liste.length === 1) return liste[0];
    const dep = departementDepuisCP(codePostal) || (departement ? String(departement).padStart(2, '0').toUpperCase() : null);
    if (dep) { const m = liste.find(c => c.departement === dep); if (m) return m; }
  }
  return null;
}

function haversineKm(a, b) {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

module.exports = { normaliser, communeParente, departementDepuisCP, communeParCode, resoudreCommune, haversineKm };
