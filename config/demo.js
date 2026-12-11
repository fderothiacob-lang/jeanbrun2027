/*
 * Données de démonstration (fictives) : communes de test, promoteurs et programmes inventés.
 * Elles permettent de faire tourner le site avant la première collecte réelle.
 * npm run demo:seed  → insère ces données ;  supprimées automatiquement par : npm run demo:seed -- --purger
 * Les zones ci-dessous sont indicatives : en production, le zonage vient du fichier officiel (import:referentiels).
 */
const COMMUNES = [
  ['75056', 'Paris', '75001,75002,75003,75004,75005,75006,75007,75008,75009,75010,75011,75012,75013,75014,75015,75016,75017,75018,75019,75020', '75', 'Abis', 48.8566, 2.3522],
  ['92012', 'Boulogne-Billancourt', '92100', '92', 'Abis', 48.8352, 2.2410],
  ['69123', 'Lyon', '69001,69002,69003,69004,69005,69006,69007,69008,69009', '69', 'A', 45.7640, 4.8357],
  ['59350', 'Lille', '59000,59160,59260,59777,59800', '59', 'A', 50.6292, 3.0573],
  ['13055', 'Marseille', '13001,13002,13003,13004,13005,13006,13007,13008,13009,13010,13011,13012,13013,13014,13015,13016', '13', 'A', 43.2965, 5.3698],
  ['06088', 'Nice', '06000,06100,06200,06300', '06', 'A', 43.7102, 7.2620],
  ['34172', 'Montpellier', '34000,34070,34080,34090', '34', 'A', 43.6108, 3.8767],
  ['33063', 'Bordeaux', '33000,33100,33200,33300,33800', '33', 'A', 44.8378, -0.5792],
  ['44109', 'Nantes', '44000,44100,44200,44300', '44', 'B1', 47.2184, -1.5536],
  ['31555', 'Toulouse', '31000,31100,31200,31300,31400,31500', '31', 'B1', 43.6047, 1.4442],
  ['35238', 'Rennes', '35000,35200,35700', '35', 'B1', 48.1173, -1.6778],
  ['49007', 'Angers', '49000,49100', '49', 'B1', 47.4784, -0.5632],
  ['14118', 'Caen', '14000', '14', 'B1', 49.1829, -0.3707],
  ['76351', 'Le Havre', '76600,76610,76620', '76', 'B2', 49.4944, 0.1079]
];

const PROMOTEURS_DEMO = {
  'demo-horizon': 'Atelier Horizon',
  'demo-lumen': 'Maison Lumen',
  'demo-rive': 'Pierre & Rive',
  'demo-nova': 'Cité Nova',
  'demo-alto': 'Domaine Alto',
  'demo-verde': 'Îlot Verde'
};

// [promoteur, nom du programme, code INSEE, code postal, prix moyen TTC 20 % au m², livraison, nombre de logements]
const PROGRAMMES = [
  ['demo-horizon', 'Square Lumière', '75056', '75019', 10900, '2e trimestre 2028', 64],
  ['demo-lumen', 'Le Quai des Tanneurs', '92012', '92100', 9800, '4e trimestre 2027', 41],
  ['demo-rive', 'Les Terrasses du Confluent', '69123', '69002', 6400, '3e trimestre 2028', 88],
  ['demo-nova', 'Villa Croix-Rousse', '69123', '69004', 6900, '1er trimestre 2028', 32],
  ['demo-alto', 'Cœur Euralille', '59350', '59000', 5100, '4e trimestre 2027', 120],
  ['demo-horizon', 'Calanque Blanche', '13055', '13008', 5600, '2e trimestre 2028', 54],
  ['demo-verde', 'Jardins de Cimiez', '06088', '06100', 6700, '3e trimestre 2028', 38],
  ['demo-lumen', 'Port Marianne Rive Gauche', '34172', '34000', 4900, '1er trimestre 2028', 96],
  ['demo-rive', 'Les Quais de Brazza', '33063', '33100', 5000, '4e trimestre 2027', 140],
  ['demo-nova', 'Rives d’Erdre', '44109', '44300', 4600, '2e trimestre 2028', 72],
  ['demo-alto', 'Les Hauts de Garonne', '31555', '31200', 4300, '3e trimestre 2028', 110],
  ['demo-verde', 'Le Clos Saint-Hélier', '35238', '35000', 4700, '1er trimestre 2028', 45],
  ['demo-horizon', 'L’Écrin du Mail', '49007', '49100', 4100, '4e trimestre 2027', 36],
  ['demo-lumen', 'Presqu’île Lumière', '14118', '14000', 4000, '2e trimestre 2028', 58],
  ['demo-rive', 'Les Docks Vauban', '76351', '76600', 3400, '3e trimestre 2028', 80],
  ['demo-nova', 'Le Belvédère Saint-Maur', '59350', '59800', 4500, '1er trimestre 2028', 49],
  ['demo-alto', 'Arène Verte', '34172', '34070', 4400, '4e trimestre 2027', 66],
  ['demo-verde', 'Bastide des Chartreux', '13055', '13004', 4700, '2e trimestre 2028', 42]
];

module.exports = { COMMUNES, PROMOTEURS_DEMO, PROGRAMMES };
