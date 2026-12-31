import api from '../lib/api.cjs';

// Demandes de rappel des sites satellites (Prêt en clair, Tout le neuf) : src/plateforme/demandes.js
export default (req, context) => api.demandes(req, context);

export const config = {
  path: ['/api/demandes', '/api/demandes/*'],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
