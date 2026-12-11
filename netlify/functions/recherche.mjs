import api from '../lib/api.cjs';

export default (req, context) => api.recherche(req, context);

export const config = {
  path: '/api/recherche',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
