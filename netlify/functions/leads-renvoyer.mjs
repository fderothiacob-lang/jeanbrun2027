import api from '../lib/api.cjs';

export default (req, context) => api.leadsRenvoyer(req, context);

export const config = {
  path: '/api/leads/:id/renvoyer',
  rateLimit: { windowLimit: 6, windowSize: 180, aggregateBy: ['ip', 'domain'] }
};
