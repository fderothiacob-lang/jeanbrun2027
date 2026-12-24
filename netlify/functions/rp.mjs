import api from '../lib/api.cjs';

export default (req, context) => api.rp(req, context);

export const config = {
  path: ['/api/rp/offre', '/api/rp/parametres'],
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
