import api from '../lib/api.cjs';

export default (req, context) => api.meta(req, context);

export const config = {
  path: '/api/meta',
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
