import api from '../lib/api.cjs';

export default (req, context) => api.go(req, context);

export const config = {
  path: '/go/:rid/:lotId',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
