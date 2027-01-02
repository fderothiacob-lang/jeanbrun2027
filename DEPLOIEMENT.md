# Mettre Jeanbrun2027.com en ligne sur Netlify

Compter environ une heure, plus le délai de propagation du domaine. Il faut trois comptes : GitHub (gratuit), Netlify (gratuit au départ) et Brevo (e-mails et SMS), ainsi que l'accès à l'interface du bureau d'enregistrement où le domaine jeanbrun2027.com a été acheté.

## 1. Déposer le code sur GitHub

1. Créez un compte sur github.com si besoin.
2. Installez GitHub Desktop (desktop.github.com), connectez-vous, puis *File > New repository* : nom `jeanbrun2027`, cochez *Private*.
3. Décompressez l'archive `jeanbrun2027.zip` dans le dossier du dépôt créé par GitHub Desktop. Vérifiez que le dossier caché `.github` est bien présent (sur Mac : Cmd + Maj + point pour afficher les fichiers cachés).
4. Dans GitHub Desktop : *Commit to main*, puis *Publish repository* en laissant *Keep this code private* coché.

Le dépôt privé consomme les minutes GitHub Actions incluses dans votre compte (2 000 par mois en formule gratuite). Un dépôt public ne consomme rien, mais rend le code visible de tous.

## Mise à jour rapide par glisser-déposer

`npm run build:netlify` prépare le dossier `dist/netlify` (site, fonctions déjà assemblées avec leurs dépendances, configuration). Ce dossier, ou son archive zip, se dépose tel quel dans l'onglet *Deploys* du projet Netlify. C'est la méthode à utiliser tant que le dépôt GitHub n'est pas relié à Netlify.

## 2. Créer le site sur Netlify

1. Sur app.netlify.com : *Add new project > Import an existing project > GitHub*, autorisez Netlify, choisissez `jeanbrun2027`.
2. Ne modifiez rien : les réglages sont lus dans `netlify.toml` (dossier publié `public`, commande `npm test`, Node 22). Cliquez sur *Deploy*.
3. Les nouveaux projets Netlify sont privés par défaut : publiez-le quand le site sera prêt (étape 8).

Chaque mise en production consomme 15 crédits Netlify. Regroupez vos modifications : un envoi sur GitHub égale une mise en production.

## 3. Brevo (e-mails et SMS)

1. Créez un compte sur brevo.com.
2. *Expéditeurs, domaines et IP dédiées > Domaines* : ajoutez `jeanbrun2027.com` et créez chez votre bureau d'enregistrement les enregistrements DNS indiqués (DKIM, DMARC). Sans cette étape, les e-mails partent en indésirables.
3. *SMS* : achetez un premier lot de crédits SMS. L'expéditeur affiché sera `Jeanbrun27`.
4. *Clés API > Générer une nouvelle clé* : copiez-la pour l'étape 4.

## 4. Variables d'environnement Netlify

*Project configuration > Environment variables > Add a variable*, une par ligne :

| Variable | Valeur |
|---|---|
| `PUBLIC_URL` | `https://www.jeanbrun2027.com` |
| `APP_SECRET` | 64 caractères aléatoires (random.org/strings, ou `openssl rand -hex 32`) |
| `ADMIN_USER` | `admin` (ou un autre identifiant) |
| `ADMIN_PASSWORD` | un mot de passe long, propre à ce site |
| `EMAIL_PROVIDER` | `brevo` |
| `SMS_PROVIDER` | `brevo` |
| `BREVO_API_KEY` | la clé de l'étape 3 |
| `EMAIL_FROM` | `contact@jeanbrun2027.com` |
| `LEADS_EMAIL` | l'adresse du conseiller qui rappelle les prospects |

Facultatives : `LEADS_WEBHOOK_URL` et `LEADS_WEBHOOK_SECRET` (envoi des demandes vers un CRM), `TURNSTILE_SITE_KEY` et `TURNSTILE_SECRET` (anti-robot Cloudflare, gratuit), `GITHUB_DEPOT` et `GITHUB_JETON` (bouton « Relancer la collecte » de l'administration).

Ne renseignez jamais `AFFICHER_CODES` ni `STOCKAGE` sur Netlify : ils ne servent qu'en développement.

Puis *Deploys > Trigger deploy > Deploy project* pour prendre en compte les variables.

## 5. Le domaine

1. Netlify : *Domain management > Add a domain* : `www.jeanbrun2027.com`. Netlify ajoute aussi `jeanbrun2027.com` et le redirige vers www.
2. Chez votre bureau d'enregistrement, zone DNS de jeanbrun2027.com :

| Type | Nom | Valeur |
|---|---|---|
| CNAME | `www` | `<nom-du-projet>.netlify.app` (affiché par Netlify) |
| A | `@` (ou vide) | `75.2.60.5` |

Si votre bureau d'enregistrement propose un enregistrement ALIAS ou ANAME pour le domaine nu, utilisez-le vers `apex-loadbalancer.netlify.com` à la place de l'enregistrement A. Supprimez les anciens enregistrements A ou CNAME qui pointeraient ailleurs.

3. Le certificat HTTPS est créé automatiquement par Netlify une fois le DNS propagé (de quelques minutes à 48 heures).

## 6. La collecte quotidienne (GitHub Actions)

1. Netlify : avatar en haut à droite *> User settings > Applications > Personal access tokens > New access token* : copiez le jeton.
2. GitHub, dans le dépôt : *Settings > Secrets and variables > Actions > New repository secret* :
   - `NETLIFY_AUTH_TOKEN` : le jeton
   - facultatifs : `BREVO_API_KEY` et `ADMIN_EMAIL`, pour recevoir un e-mail quand un promoteur ne remonte plus d'offre.
   L'identifiant du projet Netlify est déjà inscrit dans `.github/workflows/collecte.yml` ; pour un autre projet, créez une variable de dépôt `NETLIFY_SITE_ID`.
3. La première collecte démarre dès l'envoi du code sur GitHub ; sans le jeton, elle s'exécute mais ne publie pas l'offre.
4. *Actions > Collecte de l'offre > Run workflow*. La première exécution importe aussi les communes et le zonage ABC ; elle prend plus longtemps que les suivantes.

La collecte tourne ensuite tous les trois jours à 3 h 30 UTC (2, 5, 8 janvier 2027… : config/collecte.js) et publie l'offre sans redéployer le site. Si l'offre baisse de plus de 60 % d'un jour à l'autre, la publication est bloquée et l'offre de la veille reste en ligne : relancez à la main avec la case *Publier même si l'offre baisse* une fois la cause vérifiée.

Chaque grand promoteur a son propre passage (une ligne par promoteur dans l'onglet Actions). Les autres promoteurs, marqués `reseau: true` dans `config/promoteurs.js`, sont répartis en 16 passages groupés `reseau-01` à `reseau-16`, de quelques sites chacun, pour que la nuit suffise. Pour ajouter un promoteur, ajoutez une ligne `{ id: 'mon-id', nom: 'Nom affiché', site: 'https://…', reseau: true }` ; pour le collecter aussitôt, envoyez le code avec un message contenant `collecte: mon-id`. Un promoteur listé avec `actif: false` n'est pas collecté (le motif est indiqué sur sa ligne).

Si le journal de l'étape *Publication de l'offre* affiche `401` ou `Access Denied`, le jeton Netlify n'est plus accepté : créez-en un nouveau (étape 1) et remplacez la valeur du secret `NETLIFY_AUTH_TOKEN` (étape 2).

### Grilles de prix des promoteurs (sites illisibles par la collecte)

Un promoteur marqué `flux` dans `config/promoteurs.js` (Les Nouveaux Constructeurs) est alimenté par la grille de prix ou le fichier de stock qu'il vous transmet, et non par la lecture de son site :

- **Grille reçue par e-mail** : remplissez le modèle Excel (administration du site → « Télécharger le modèle de grille »), ou utilisez directement le fichier du promoteur s'il est en Excel (.xlsx), CSV ou XML. Dans l'administration, section « Grilles de prix des promoteurs », cliquez sur « Vérifier le fichier », puis sur « Déposer la grille ». L'offre est publiée à la collecte suivante (tous les trois jours, vers 5 h) et reste en ligne 15 jours après la date de la grille. Une nouvelle grille remplace la précédente ; « Retirer » retire l'offre du site à la collecte suivante.
- **Flux à une adresse fixe** : ajoutez le secret GitHub `FLUX_URLS` (Settings → Secrets and variables → Actions), au format `{"les-nouveaux-constructeurs": "https://…"}`. Le flux est relu à chaque collecte.

Le fichier n'est jamais enregistré dans le dépôt GitHub, qui est public.

## 7. Vérifications avant ouverture

1. `https://www.jeanbrun2027.com/admin` : le tableau « Collecte des offres » indique, par promoteur, les programmes et lots trouvés.
2. Les promoteurs à zéro lot doivent être calibrés dans `config/promoteurs.js` (pages de départ, adresses à inclure, rendu JavaScript). Envoyez-moi ce tableau et le journal de l'exécution GitHub : je fais les réglages.
3. Lancez une simulation, cliquez sur « Voir le programme », puis demandez une étude avec votre propre e-mail et votre mobile : vous devez recevoir les deux codes, l'e-mail d'étude, et le conseiller (`LEADS_EMAIL`) doit recevoir la fiche.
4. Complétez les champs entre crochets de `public/mentions-legales.html` (éditeur, directeur de publication, ORIAS le cas échéant, téléphone de l'hébergeur) et de `public/confidentialite.html` (raison sociale, partenaires).

## 8. Ouverture

Netlify : publiez le projet (il était privé par défaut). Le site est en ligne.

## Sites satellites

### Mon premier appartement neuf (résidence principale neuve, primo-accession ; dossier satellites/primo-neuf)

Site d'une page qui monte le plan de financement d'un primo-accédant (PTZ, prêt Action Logement, prêt principal lissé sur 25 ans, assurance, caution, frais de notaire) et l'applique à tous les logements collectés, sans restriction de TVA ni de typologie.

1. La collecte garde désormais tous les lots (T4 et plus, prix au-delà de 300 000 €, prix à TVA réduite, programmes en BRS ou PSLA) avec une marque. L'offre Jeanbrun reste identique ; l'offre complète est publiée à part (magasin `offre`, clé `rp`). Tant qu'elle n'est pas publiée, le site affiche l'offre Jeanbrun.
2. Redéployez le site principal (`npm run build:netlify`, puis déposez `dist/netlify`). Il sert alors `/api/rp/offre` et `/api/rp/parametres` au site satellite, et la page d'administration `/admin/rp`.
3. Dans `/admin/rp` (même identifiant que l'administration), réglez le taux et la durée du prêt principal, l'assurance emprunteur, le cautionnement, les frais de dossier et de notaire, le taux d'endettement maximal, le PTZ et le prêt Action Logement. Le site satellite applique les changements dans les 5 minutes.
4. `node satellites/primo-neuf/build.js` produit `dist/mon-premier-appartement-neuf-netlify.zip` : créez un nouveau site Netlify et déposez cette archive dans l'onglet *Deploys*, puis rattachez-lui son nom de domaine.
5. Facultatif : la variable `RP_ORIGINES` du site principal (par exemple `https://www.primo-neuf.fr`) limite la lecture de l'API à ce domaine.

Les clics « Voir ce logement chez le promoteur » passent par `/go/rp/…` du site principal : ils apparaissent dans la page « Clics vers les promoteurs » avec l'origine « Site résidence principale ».

### Tout le neuf (tous les logements neufs, tous promoteurs ; dossier satellites/tout-le-neuf)

Site de référence de l'offre neuve, d'une identité visuelle propre (vert sapin, accent citron, police Schibsted Grotesk) : moteur de recherche sur l'offre complète (lieu et rayon, type, pièces, budget, surface, promoteur), tri neutre, page « Pourquoi le neuf » (garanties, aides, frais, normes, points de vigilance), onglet « Financer » (simulateur complet avec échéancier, même moteur que Mon premier appartement neuf) et actualités.

1. Choisissez le nom de domaine, puis fixez-le dans `satellites/tout-le-neuf/site.js` (ou la variable `NEUF_URL` au moment de construire) : il sert aux balises canonical, au plan du site et aux articles.
2. `node satellites/tout-le-neuf/build.js` produit `dist/tout-le-neuf-netlify.zip` (pages, styles, scripts, polices, relais `/actualites/`) : créez un nouveau site Netlify, déposez l'archive dans *Deploys*, rattachez le domaine. `--apercu` produit en plus `dist/tout-le-neuf-apercu/`, avec des programmes de démonstration.
3. Redéployez le site principal : il sert les actualités du site (`/api/articles/tout-le-neuf/…`) et compte ses clics vers les promoteurs avec l'origine « Site Tout le neuf » (`/go/rp/<lot>?o=tout-le-neuf`).
4. Les actualités s'ajoutent dans `articles/tout-le-neuf/`, au même format que celles des autres sites (scripts/articles.js), et paraissent sans nouveau dépôt du site.

### Le prêt immobilier en clair (simulation de prêt immobilier et demandes de rappel ; dossier satellites/pret-en-clair)

Simulateur de prêt pour la résidence principale (neuf ou ancien, PTZ et prêt Action Logement dans le neuf) et l'investissement locatif (70 % des loyers ajoutés aux revenus), avec capacité d'emprunt, plan de financement, coût du crédit et tableau d'amortissement. Identité propre : violet iris, accent turquoise, police Manrope. Les taux par défaut sont ceux de la console `/admin/rp`.

1. Fixez le nom de domaine dans `satellites/pret-en-clair/site.js` (ou `PRET_URL`).
2. `node satellites/pret-en-clair/build.js` produit `dist/pret-en-clair-netlify.zip` : nouveau site Netlify, dépôt dans *Deploys*, domaine. `--apercu` produit un aperçu où le tunnel est simulé (code 123456, rien n'est envoyé).
3. Redéployez le site principal : il sert `/api/demandes` (création, vérification des codes, renvoi) et la page `/admin/demandes` (liste, détail, export CSV des demandes vérifiées).
4. Variables du site principal : `DEMANDES_EMAIL` (adresse qui reçoit les demandes vérifiées ; à défaut `LEADS_EMAIL`), et, pour tester depuis une adresse provisoire (par exemple `https://xxx.netlify.app`), `DEMANDES_ORIGINES`. Les codes partent par e-mail et par SMS avec les mêmes réglages Brevo que le tunnel de Jeanbrun Relance.

Le service des demandes (`src/plateforme/demandes.js`) accepte aussi Tout le neuf : il suffira d'y brancher un formulaire.

## Coûts à surveiller

- Netlify, formule gratuite : 300 crédits par mois, avec arrêt du site si la limite est atteinte. Une mise en production coûte 15 crédits, le calcul 10 crédits par Go-heure, la bande passante 20 crédits par Go. Avant une campagne d'acquisition, passez à la formule Personal (9 $ par mois, 1 000 crédits) pour éviter une coupure.
- GitHub Actions : la durée de chaque collecte s'affiche dans l'onglet *Actions*. Au-delà des 2 000 minutes mensuelles incluses pour un dépôt privé, la minute Linux est facturée.
- Brevo : les SMS sont facturés à l'unité ; une demande d'étude en consomme un, plus les éventuels renvois demandés par le prospect (trois au plus).

## Développement local (facultatif)

```
npm install
npm run demo:local
npm run dev
```

Le site tourne sur http://localhost:8888 avec des programmes fictifs ; les codes de vérification s'affichent à l'écran, rien n'est envoyé. Administration : http://localhost:8888/admin (identifiant `admin`, mot de passe `dev`).
