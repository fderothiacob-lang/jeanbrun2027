import api from '../lib/api.cjs';

export default (req, context) => api.etude(req, context);

export const config = {
  path: '/api/etude/:id',
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
