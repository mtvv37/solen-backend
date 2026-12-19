# Lancer Solen sur Shopify : le guide, étape par étape

> Recherches du 11/12/2026, déploiement ajouté le 12/12/2026. shopify.dev et render.com étaient bloqués
> depuis l'environnement de travail : les points marqués **(à vérifier)** viennent de résumés de recherche
> ou de sources secondaires. Relis la page citée avant de t'y fier. Le reste vient du modèle officiel de
> Shopify (GitHub) et du code.

## Le chemin recommandé

1. **Boutique de développement** : mettre l'app en ligne, l'installer, tester tout le parcours. Sans revue
   Shopify ; seul l'hébergement est payant.
2. **Pilotes** : 3 boutiques volontaires, en distribution personnalisée (sans App Store).
3. **App Store** : une fois que les pilotes ont fait tourner de vrais tests sans incident.
4. **Built for Shopify** : plus tard, il faut des installations payantes et des avis.

C'est le plan de la page Notion « validation marché » (« app custom puis embedded »), avec l'app déjà
construite.

## Ce qu'il te faut (une fois)

| Quoi | Où | Note |
|---|---|---|
| Compte Shopify Partner | partners.shopify.com | Gratuit. La vérification d'identité est exigée pour soumettre une app (règles de novembre 2026). |
| Boutique de développement | Dev Dashboard ou Partner Dashboard | Ajoute des produits de test. Un thème Online Store 2.0 (Dawn, Horizon). |
| Shopify CLI | `npm i -g @shopify/cli` | Crée l'app, déploie la configuration et les extensions. |
| Node 22.12 ou plus | Ton ordinateur | Pour `npm run app:configure` et `npm run deploy`. |
| Compte Render | render.com, relié à GitHub | Héberge le serveur et sa base, en UE (Frankfurt). Décrit par `render.yaml`. |
| Pages publiques | withsolen.com | Politique de confidentialité, page support, e-mail de support. Exigées par l'App Store. |

Rien à planifier à côté : le serveur lance lui-même l'évaluation toutes les heures (garde-fous, autonomie,
purge des vieilles données).

## Étape 1 : mettre l'app en ligne et l'essayer sur une boutique de développement

Le Dev Dashboard est l'endroit actuel où vivent les apps. Une app a des versions (configuration +
extensions) : chaque `npm run deploy` en crée une.

### 1.1 Créer l'app Shopify

Dans le Dev Dashboard, crée l'app « Solen » (ou `npm run config:link`, « Create a new app »). Garde sous la
main son **Client ID** et son **Client secret** (paramètres de l'app ; `npm run env -- show` les affiche
aussi). **(à vérifier : libellés exacts du Dev Dashboard)**

### 1.2 Créer le serveur et la base sur Render

Render > New > Blueprint, choisis le dépôt `mtvv37/solen-backend` et la branche qui contient l'app. Render
lit `render.yaml`, demande deux valeurs, puis crée tout :

- `SHOPIFY_API_KEY` : le Client ID ; `SHOPIFY_API_SECRET` : le Client secret.
- Le service web `solen-shopify` : l'image Docker de `shopify-app/`, offre gratuite.
- La base `solen-shopify-db` : PostgreSQL 16, offre gratuite, fermée à internet.
- `CRON_SECRET` est généré par Render. L'URL publique (`https://<service>.onrender.com`) est lue par l'app
  elle-même (`RENDER_EXTERNAL_URL`) : pas de `SHOPIFY_APP_URL` à remplir.

**Offres gratuites, pour le test sur la boutique de développement seulement.** Le service s'endort après
quelques minutes sans visite (environ une minute pour se réveiller ; des événements du pixel et des
webhooks peuvent se perdre ; l'évaluation horaire s'arrête pendant la veille) et la base gratuite expire.
Render affiche sa date d'expiration sur la page de la base. **(à vérifier : durée de vie de la base
gratuite)**

**Avant le premier marchand pilote, passer en payant** : dans `render.yaml`, `plan: starter` pour le
service et `plan: basic-256mb` pour la base (environ 13 $ par mois à eux deux selon des comparatifs
tiers, facturés à la seconde ; Render affiche le prix exact avant de valider). Pousser le changement :
Render applique les nouvelles offres. **(à vérifier : passage de la base gratuite à payante sans perte
de données ; sinon, exporter puis réimporter)**

Au démarrage, l'app crée ou met à jour ses tables (`prisma migrate deploy`). Contrôle :
`https://<service>.onrender.com/health` répond `{"ok":true,"service":"solen-shopify"}`. Dans les journaux
du service : `[solen] scheduler: evaluation every 60 min`.

### 1.3 Pointer l'app Shopify vers Render

Depuis ton ordinateur :

```bash
cd shopify-app
npm install
npm run app:configure -- --url https://<service>.onrender.com --client-id <Client ID>
npm run deploy
```

- `app:configure` remplit `client_id` et les trois URL de `shopify.app.toml` (application, retour
  d'authentification, proxy de l'aperçu). Il refuse d'écrire si le fichier a perdu ses webhooks, ses scopes
  ou son proxy (cas où la CLI l'aurait réécrit : `git checkout -- shopify.app.toml`, puis relancer).
- `npm run deploy` publie la configuration et les deux extensions (pixel, intégration au thème) dans une
  nouvelle version de l'app.
- Commite ensuite `shopify.app.toml`. Le Client ID n'est pas un secret ; le Client secret ne va jamais dans
  le dépôt, seulement dans Render.

### 1.4 Installer et vérifier

Installe l'app sur ta boutique de développement depuis le Dev Dashboard **(à vérifier : bouton exact)**.
À vérifier dans la boutique (c'est ce qui n'a pas pu être testé ici) :

- [ ] L'installation passe, la page d'accueil s'ouvre dans l'admin.
- [ ] « Collecte des données : Connecté » (le pixel apparaît dans Paramètres > Événements clients).
- [ ] Le lien « Ouvrir l'éditeur de thème » active l'intégration Solen ; enregistrer le thème.
- [ ] Le code source d'une page de la boutique contient `solen-data`.
- [ ] Créer un test (recette « Bouton d'ajout au panier pleine largeur »), « Aperçu » : la pastille indique
      combien de modifications sont appliquées.
- [ ] Lancer le test, visiter la boutique (en acceptant les cookies), faire une commande test.
- [ ] Les visites et l'exposition remontent : l'accueil affiche « Dernier événement reçu : [date] » sous
      « Collecte des données », puis Ce qui convertit et la page du test se remplissent.
- [ ] Interrupteur d'arrêt : les changements disparaissent de la boutique.
- [ ] Désinstaller puis réinstaller : tout se remet en place.

## Étape 2 : la production au quotidien

- **Mettre à jour le serveur** : un push sur la branche reliée suffit, Render reconstruit et redéploie
  (seulement quand `shopify-app/` change). Les migrations de base passent au démarrage.
- **Mettre à jour le pixel, l'intégration au thème ou `shopify.app.toml`** : `npm run deploy` (nouvelle
  version de l'app).
- **Évaluation** : toutes les heures, dans le serveur (`SOLEN_EVALUATE_EVERY_MINUTES`, `0` l'arrête).
  À la demande : `curl -X POST https://<service>.onrender.com/jobs/evaluate -H "Authorization: Bearer $CRON_SECRET"`.
  Plusieurs évaluations en même temps (deux instances, un marchand qui ouvre l'app) ne décident jamais deux
  fois : chaque changement d'état est conditionnel, et le lancement d'un test comme la publication de la
  configuration passent un verrou par boutique.
- **Domaine à toi** (par exemple app.withsolen.com) : ajoute-le dans Render, mets `SHOPIFY_APP_URL` à cette
  adresse, relance `npm run app:configure -- --url https://app.withsolen.com`, puis `npm run deploy`.
- **Développer en local** : jamais avec l'app de production. `npm run dev` fait pointer l'app liée vers un
  tunnel temporaire (`automatically_update_urls_on_dev`). Crée une deuxième app, « Solen Dev », dans un
  second fichier (`npm run config:link`, fichier « dev »), garde-y les mêmes scopes, webhooks et proxy que
  `shopify.app.toml`, puis `docker compose up -d`, `npm run setup` et `npm run dev -- --config dev`.
  **(à vérifier : invite exacte de `config:link`)**
- **Ailleurs que sur Render** (Fly.io, Google Cloud Run, tout hébergeur Docker) : la même image et les
  mêmes variables, plus `SHOPIFY_APP_URL`. Supabase convient pour la base : chaîne « Session pooler »
  (port 5432, IPv4). La connexion directe `db.<projet>.supabase.co` est en IPv6 seulement sur l'offre
  gratuite.

## Étape 3 : les pilotes (sans App Store)

Kit de recrutement (critères, offre, messages, posts X) : [`PILOTES_SHOPIFY.md`](PILOTES_SHOPIFY.md). Le
trafic minimum pour qu'un test conclue vient de [`TRAFFIC_THRESHOLD.md`](TRAFFIC_THRESHOLD.md).

- La **distribution personnalisée** permet d'installer l'app sur une boutique précise (ou les boutiques
  d'une même organisation Plus) sans revue App Store. **(à vérifier)** Une app à distribution personnalisée
  ne sert qu'à un marchand : pour 3 pilotes, prévoir une app par pilote. La CLI gère plusieurs fichiers de
  configuration (`shopify app config link` puis `shopify app config use`).
- Le choix de distribution d'une app est définitif. Garde l'app « publique » pour l'App Store et crée des
  apps séparées pour les pilotes.
- **Avant d'installer chez le premier pilote : passer Render en payant** (étape 1.2). En offre gratuite,
  le serveur s'endort et perd des données : les résultats des tests seraient faux.
- Gratuit pendant la validation : laisser `SOLEN_BILLING=off`.
- Ce qu'on regarde avec les pilotes, c'est le tableau « Ce que l'app permet de valider » dans
  `SHOPIFY_APP.md` :
  - le niveau d'autonomie choisi ;
  - le trafic nécessaire ;
  - la part des décrochages qui deviennent des tests.

## Étape 4 : l'App Store

### Les règles de soumission depuis le 10 novembre 2026 (« Build, grow, then expand ») (à vérifier)

- **Première app** d'une organisation sans app publiée : soumission possible sans minimum d'installations.
- **Une app suivante** : chaque app existante doit compter au moins 10 installations sur des boutiques à
  plein tarif (hors boutiques de test et périodes d'essai).
- Une seule app jamais publiée en revue à la fois.
- Délais d'attente croissants après des refus répétés sans changement réel : corriger tous les retours avant
  de resoumettre.
- Vérification d'identité obligatoire dans le compte Partner.
- Les apps sans aucune installation pendant 6 mois sont retirées.

Source : changelog Shopify « Shopify App Store submission requirements: build, grow, then expand » et
articles qui le résument (CedCommerce, Stellar, Marketmaze).

### Ce que la revue regarde, et où en est le code

| Exigence | État dans le code |
|---|---|
| App intégrée à l'admin, App Bridge à jour, Polaris | Fait : modèle officiel React Router, composants web Polaris, `app-bridge.js` injecté par `AppProvider`. |
| Installation par OAuth gérée par Shopify, jetons de session | Fait : `authenticate.admin`, jetons hors ligne expirants. |
| API GraphQL Admin (pas REST pour les nouvelles apps publiques) | Fait : GraphQL `2026-10` uniquement. |
| Webhooks RGPD obligatoires | Fait : `customers/data_request`, `customers/redact`, `shop/redact` dans `shopify.app.toml`, signature vérifiée (testé). |
| Modifier le thème seulement par extension de thème, pas par l'API Asset | Fait : intégration d'app (app embed), rien n'est écrit dans le thème. À la désinstallation, Shopify retire l'intégration et le pixel. |
| L'intégration est désactivée par défaut, le marchand l'active | Fait : lien profond vers l'éditeur de thème (`activateAppId`), statut lu avec `shopify.app.extensions()`. |
| Performance de la vitrine | Runtime de 5,3 Ko gzip, sans requête réseau, 2 à 4 ms par page (mesuré dans Chromium). À mesurer avec Lighthouse sur la boutique de dev. |
| Facturation par l'API Billing ou la tarification gérée | Prêt : `SOLEN_BILLING=managed` + plans dans le Partner Dashboard (voir plus bas). Ou app gratuite. |
| Confidentialité, consentement | Fait : pixel en mode strict, mesure d'audience seulement, rien sans consentement. Politique de confidentialité à publier. |
| L'app marche de bout en bout | À montrer : boutique de test prête, identifiants pour la revue, courte vidéo de démonstration. |

Raisons de refus fréquentes à éviter :

- un prix inexact sur la fiche ;
- un marchand qui ne peut pas changer de formule ;
- une facturation hors API Billing ;
- une app incomplète ou en erreur pendant la revue.

Le kit IA de Shopify propose une auto-relecture qui lit les exigences et inspecte le projet. Elle est utile
avant de soumettre, mais elle ne couvre que ce qui se vérifie dans le code.

### La fiche App Store (à préparer)

Brouillon des textes (FR/EN), des instructions pour la revue et du plan de vidéo :
[`SHOPIFY_LISTING_DRAFT.md`](SHOPIFY_LISTING_DRAFT.md).

- Nom, icône, accroche, description, liste des fonctionnalités, captures et visuels **(à vérifier : formats
  exacts dans le formulaire de fiche du Partner Dashboard)**.
- URL de la politique de confidentialité et de la page support, e-mail de support.
- Prix exacts, identiques dans l'app et sur la fiche.
- Pour la revue : boutique de démonstration, identifiants, instructions de test, vidéo courte du parcours
  (activer l'intégration, créer un test, aperçu, lancer, résultats, déploiement).
- Langues : l'interface existe en anglais et en français. Les deux peuvent être déclarées.

### Le prix

Rien n'est validé sur le prix : la page Notion dit « outil entièrement gratuit » pendant la validation.

- **Tarification gérée par Shopify** (recommandée si l'app devient payante) : les formules se créent dans
  le Partner Dashboard, Shopify héberge la page de choix et crée l'abonnement. L'app ne fait que vérifier
  `currentAppInstallation.activeSubscriptions` et rediriger vers
  `https://admin.shopify.com/store/{boutique}/charges/{handle-de-l-app}/pricing_plans`. C'est codé :
  `SOLEN_BILLING=managed` et `SHOPIFY_APP_HANDLE`.
- Ne jamais appeler `appSubscriptionCreate` soi-même avec la tarification gérée.
- Les prix de l'App Store sont en dollars. La grille 19/39/79 € du site devra être transposée (et validée).

## Étape 5 : le badge Built for Shopify (plus tard) (à vérifier)

- Au moins 50 installations nettes de boutiques actives sur des forfaits payants.
- Au moins 5 avis, et une note récente au-dessus d'un seuil non publié.
- La vitrine ne doit pas perdre plus de 10 points au score de performance Lighthouse.
- Admin : LCP ≤ 2,5 s, CLS ≤ 0,1, INP ≤ 200 ms (75e centile, à partir de 100 mesures sur 28 jours).
- App intégrée avec la dernière version d'App Bridge.
- Le statut est revu chaque année, avec un délai pour corriger.

Source : shopify.dev, page « Built for Shopify requirements », et des résumés tiers pour les seuils admin.

## Avant de soumettre : la liste

- [ ] Compte Partner vérifié (identité).
- [ ] Production en ligne sur des offres payantes, base sauvegardée, évaluation horaire visible dans les journaux, `/health` surveillé.
- [ ] Parcours complet validé sur la boutique de dev (liste de l'étape 1).
- [ ] Lighthouse avant/après l'activation de l'intégration, sur la boutique de dev.
- [ ] Politique de confidentialité publiée (brouillon : [`SHOPIFY_PRIVACY_DRAFT.md`](SHOPIFY_PRIVACY_DRAFT.md)), qui décrit :
  - le pixel, les cookies `_solen_vid` et `_solen_fs` ;
  - la conservation (90 jours par défaut) ;
  - les données collectées : aucune qui identifie directement une personne, mais des identifiants
    pseudonymes (cookie aléatoire), qui restent des données personnelles au sens du RGPD.
- [ ] Page support et e-mail.
- [ ] Prix choisi et identique partout (ou app gratuite).
- [ ] Fiche App Store, visuels, vidéo de démonstration, identifiants de test (brouillon :
  [`SHOPIFY_LISTING_DRAFT.md`](SHOPIFY_LISTING_DRAFT.md)).
- [ ] Relire chaque point « (à vérifier) » de ce document sur shopify.dev.

## Sources

- Modèle officiel React Router de Shopify (code, changelog 2026.10.09 et 2026.09.03) :
  https://github.com/Shopify/shopify-app-template-react-router
- Exigences App Store : https://shopify.dev/docs/apps/launch/shopify-app-store/app-store-requirements
- Refus fréquents : https://shopify.dev/docs/apps/store/common-rejections
- Soumission : https://shopify.dev/docs/apps/store/review/app-submission
- Règles de novembre 2026 :
  - https://shopify.dev/changelog/shopify-app-store-submission-requirements-build-grow-then-expand
  - https://stellar-soft.com/blog/shopify-app-store-submission-limits
  - https://www.marketmaze.me/p/shopify-app-store-10-installs-new-app-submissions
- Built for Shopify :
  - https://shopify.dev/docs/apps/launch/built-for-shopify/requirements
  - https://shoptimity.com/blogs/built-for-shopify-badge-guide
- Dev Dashboard : https://shopify.dev/docs/apps/build/dev-dashboard
- Tarification gérée : https://shopify.dev/docs/apps/launch/billing/managed-pricing
- Pixels, événements personnalisés : https://shopify.dev/docs/api/web-pixels-api/emitting-data
- `webPixelCreate` : https://shopify.dev/docs/api/admin-graphql/latest/mutations/webPixelCreate
- Métachamps propres à l'app : https://shopify.dev/docs/apps/build/security/storefront/store-settings-in-app-owned-metafields
- Statut des extensions (App Bridge) : https://shopify.dev/docs/api/app-home/apis/app
- API de consentement : https://shopify.dev/docs/api/customer-privacy
- Webhooks RGPD : https://shopify.dev/docs/apps/build/privacy-law-compliance
- Render (Blueprint, monorepo) : https://docs.render.com/blueprint-spec, https://render.com/docs/monorepo-support
  (pages non lues directement, bloquées depuis l'environnement de travail : d'où les « à vérifier »)
- Supabase et Prisma (Session pooler, IPv4/IPv6) :
  - https://supabase.com/docs/guides/database/connecting/connecting-to-postgres
  - https://supabase.com/docs/guides/database/prisma
  - https://www.prisma.io/docs/orm/overview/databases/supabase
