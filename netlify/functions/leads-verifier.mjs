import api from '../lib/api.cjs';

export default (req, context) => api.leadsVerifier(req, context);

export const config = {
  path: '/api/leads/:id/verifier',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
