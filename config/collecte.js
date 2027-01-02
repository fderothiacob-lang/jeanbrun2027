'use strict';
/*
 * Rythme de la collecte de l'offre (décision du 2 janvier 2027 : tous les trois jours au lieu de chaque nuit).
 *
 * - La tâche planifiée de GitHub Actions se réveille chaque nuit, mais ne collecte qu'un jour sur INTERVALLE_JOURS,
 *   compté depuis la date de REFERENCE : 2, 5, 8 janvier 2027, etc. Les collectes lancées à la main ou par un envoi
 *   de code (« collecte: id ») ne sont pas concernées.
 * - Une offre reste publiée FRAICHEUR_JOURS après sa dernière lecture : une collecte manquée (site indisponible,
 *   refus du robot) laisse l'offre de la collecte précédente en ligne jusqu'à la suivante ; deux collectes manquées de
 *   suite la retirent. Les programmes absents du site depuis ce délai sont retirés de la base.
 * - Les opérations « une fois par semaine » (référentiels, sites à retenter) se font au premier passage de la semaine :
 *   un passage tous les trois jours tombe toujours une et une seule fois entre lundi et mercredi.
 */
const INTERVALLE_JOURS = 3;
const FRAICHEUR_JOURS = 5;
const REFERENCE = '2027-01-02';

const jourUTC = d => Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5);
const ecart = d => jourUTC(d) - jourUTC(new Date(REFERENCE + 'T00:00:00Z'));

/* La collecte planifiée a-t-elle lieu ce jour (UTC) ? */
const jourDeCollecte = (d = new Date()) => ((ecart(d) % INTERVALLE_JOURS) + INTERVALLE_JOURS) % INTERVALLE_JOURS === 0;

/* Prochain jour de collecte planifiée, à partir du jour donné inclus (AAAA-MM-JJ) */
function prochaineCollecte(d = new Date()) {
  const j = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  while (!jourDeCollecte(j)) j.setUTCDate(j.getUTCDate() + 1);
  return j.toISOString().slice(0, 10);
}

/* Premier passage de la semaine : lundi, mardi ou mercredi (UTC) */
const debutDeSemaine = (d = new Date()) => [1, 2, 3].includes(d.getUTCDay());

module.exports = { INTERVALLE_JOURS, FRAICHEUR_JOURS, REFERENCE, jourDeCollecte, prochaineCollecte, debutDeSemaine };
