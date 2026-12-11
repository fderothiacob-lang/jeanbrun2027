import api from '../lib/api.cjs';

export default (req, context) => api.admin(req, context);

export const config = {
  path: ['/admin', '/admin/*'],
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
