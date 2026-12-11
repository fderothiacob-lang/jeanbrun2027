import api from '../lib/api.cjs';

/* Purge quotidienne : demandes non vérifiées après 30 jours, données de suivi après 13 mois, demandes après 3 ans, compteurs et codes périmés */
export default async () => { await api.purge(); };

export const config = { schedule: '15 2 * * *' };
