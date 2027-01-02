# Jeanbrun2027.com

Le prospect indique sa rémunération, son foyer, son apport et l'épargne mensuelle qu'il veut consacrer à son projet. Le site simule chaque appartement neuf disponible chez les principaux promoteurs avec le dispositif Jeanbrun 2027 (TVA 10 %, loyer intermédiaire majoré de 10 %, détention 9 ans, moteur de calcul du simulateur v10.7), puis liste les appartements finançables avec un effort d'épargne de 490 € par mois au plus, du plus petit au plus grand effort. Chaque appartement renvoie vers la page du programme chez le promoteur. Le prospect peut demander une étude détaillée et le rappel d'un conseiller ; son e-mail et son mobile sont vérifiés par un code.

## Fonctionnement en ligne

| Élément | Où | Rôle |
|---|---|---|
| Pages, styles, scripts, polices | `public/` sur Netlify | Le site |
| API | `netlify/functions/` sur Netlify | Recherche, redirection vers les promoteurs, tunnel de rappel, étude, administration |
| Données | Netlify Blobs | Offre du jour, recherches, demandes, codes de vérification |
| Collecte de l'offre | GitHub Actions, tous les trois jours (config/collecte.js) | Parcourt les sites des promoteurs, publie l'offre dans Netlify Blobs |
| Purge | Fonction planifiée Netlify, chaque nuit | Applique les durées de conservation de la politique de confidentialité |

La collecte tourne hors de Netlify parce qu'elle dure plus longtemps que ce qu'une fonction Netlify autorise et qu'elle a besoin d'un navigateur. Elle publie l'offre sans redéployer le site : aucune mise en production n'est consommée à chaque collecte.

## Mise en ligne

Le guide pas à pas est dans [DEPLOIEMENT.md](DEPLOIEMENT.md).

## Commandes

| Commande | Usage |
|---|---|
| `npm install` | Installe les dépendances |
| `npm test` | 29 tests : moteur (identique au simulateur v10.7), extraction, collecte, sélection, validation, codes, parcours complet de l'API |
| `npm run demo:local` puis `npm run dev` | Site complet sur http://localhost:8888 avec des programmes fictifs, codes affichés à l'écran |
| `npm run scrape:test -- decouvrir nexity` | Vérifie la découverte des programmes d'un promoteur |
| `npm run scrape:test -- page <adresse d'un programme>` | Vérifie l'extraction des lots et des visuels sur une page |
| `npm run build:demo` | Fabrique `dist/jeanbrun2027-demo.html`, la démonstration autonome |
| `npm run build:netlify` | Prépare `dist/netlify`, prêt à glisser-déposer sur Netlify (fonctions assemblées avec leurs dépendances) |

## Réglages

- `config/hypotheses.js` : TVA, niveau de loyer, plafond d'amortissement (10 000 €), réintégration ou non des amortissements dans la plus-value (non), durée, taux et durée du crédit, charges, effort maximum (490 €), nombre d'appartements affichés. Le taux de TVA est un paramètre : le Sénat a voté 5,5 % le 26 novembre 2026, contre 10 % dans le texte du gouvernement.
- `config/promoteurs.js` : liste des promoteurs collectés, pages de départ, filtres d'adresses, rendu JavaScript, collecte des visuels.

## Arborescence

```
public/                  le site
netlify/functions/       une fonction par point d'entrée de l'API
netlify.toml             publication, en-têtes de sécurité, version de Node
src/plateforme/          API, stockage (Blobs ou fichiers locaux), offre, codes, transmission des demandes
src/engine/              moteur v10.7 (copie conforme), adaptation Jeanbrun 2027, sélection
src/scraper/             collecte : découverte, rendu, extraction des lots et des visuels
src/db/                  base SQLite de la collecte (GitHub Actions uniquement)
scripts/exporter-offre.js  publication de l'offre dans Netlify Blobs, avec garde-fou
.github/workflows/collecte.yml  collecte quotidienne
```
