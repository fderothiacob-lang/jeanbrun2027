import api from '../lib/api.cjs';

// Audience agrégée des trois sites (Google Analytics), pour le widget de suivi : aucune donnée personnelle
export default (req, context) => api.audience(req, context);

export const config = {
  path: '/api/audience',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
