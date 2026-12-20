import api from '../lib/api.cjs';

// Chiffres de trafic agrégés et anonymes, pour le widget de suivi (aucune donnée personnelle)
export default (req, context) => api.trafic(req, context);

export const config = {
  path: '/api/trafic',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
