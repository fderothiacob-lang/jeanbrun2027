import api from '../lib/api.cjs';

export default (req, context) => api.leadsCreer(req, context);

export const config = {
  path: '/api/leads',
  rateLimit: { windowLimit: 5, windowSize: 180, aggregateBy: ['ip', 'domain'] }
};
