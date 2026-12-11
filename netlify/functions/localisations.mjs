import api from '../lib/api.cjs';

export default (req, context) => api.localisations(req, context);

export const config = {
  path: '/api/localisations',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
