import api from '../lib/api.cjs';

// Comptage des pages vues des trois sites, sans cookie ni adresse IP conservée (src/plateforme/audience.js)
export default (req, context) => api.visite(req, context);

export const config = {
  path: '/api/visite',
  method: 'POST',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
