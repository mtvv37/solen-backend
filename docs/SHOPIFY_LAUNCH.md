# Lancer Solen sur Shopify : le guide, étape par étape

> Recherches du 11/12/2026. shopify.dev était bloqué depuis l'environnement de travail : les points marqués
> **(à vérifier)** viennent de résumés de recherche ou de sources secondaires. Relis la page Shopify citée
> avant de t'y fier. Le reste vient du modèle officiel de Shopify (GitHub) et du code.

## Le chemin recommandé

1. **Boutique de développement** : installer, tester tout le parcours. Gratuit, sans revue.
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
| Shopify CLI | `npm i -g @shopify/cli` | Crée l'app, lance le tunnel, déploie. |
| Base PostgreSQL | Supabase, région UE | Le projet utilise déjà Supabase. Une base dédiée à l'app. |
| Hébergement Node | Fly.io, Render ou Google Cloud Run, région UE | Le `Dockerfile` est prêt. Vercel n'est pas recommandé ici (serveur long + base). |
| Planificateur | Cron de l'hébergeur ou GitHub Actions | Appelle `POST /jobs/evaluate` toutes les heures. |
| Pages publiques | withsolen.com | Politique de confidentialité, page support, e-mail de support. Exigées par l'App Store. |

## Étape 1 : faire tourner l'app sur une boutique de développement

```bash
cd shopify-app
cp .env.example .env               # DATABASE_URL, CRON_SECRET
docker compose up -d               # ou une base Supabase
npm install && npm run setup
npm run config:link                # « Create a new app » : crée l'app dans le Dev Dashboard
npm run dev                        # tunnel + installation sur la boutique de dev
```

Le Dev Dashboard est l'endroit actuel où vivent les apps ; Shopify recommande la CLI pour les apps riches
comme celle-ci. Une app a des versions (configuration + extensions) : chaque `deploy` en crée une.

À vérifier dans la boutique de développement (c'est ce qui n'a pas pu être testé ici) :

- [ ] L'installation passe, la page d'accueil s'ouvre dans l'admin.
- [ ] « Collecte des données : Connecté » (le pixel apparaît dans Paramètres > Événements clients).
- [ ] Le lien « Ouvrir l'éditeur de thème » active l'intégration Solen ; enregistrer le thème.
- [ ] Le code source d'une page de la boutique contient `solen-data`.
- [ ] Créer un test (recette « Bouton d'ajout au panier pleine largeur »), « Aperçu » : la pastille indique
      combien de modifications sont appliquées.
- [ ] Lancer le test, visiter la boutique (en acceptant les cookies), faire une commande test.
- [ ] Les visites et l'exposition remontent (Ce qui convertit, page du test).
- [ ] Interrupteur d'arrêt : les changements disparaissent de la boutique.
- [ ] Désinstaller puis réinstaller : tout se remet en place.

## Étape 2 : mettre en production

1. Créer la base (Supabase UE) et l'hébergement (Fly.io ou Render, UE).
2. Variables d'environnement :
   - `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET` (Dev Dashboard) ;
   - `SHOPIFY_APP_URL` (URL publique) ;
   - `SCOPES=write_pixels,read_customer_events` ;
   - `DATABASE_URL` ;
   - `CRON_SECRET` (24 caractères ou plus) ;
   - `NODE_ENV=production`.
3. Dans `shopify.app.toml`, remplacer `https://example.com` par l'URL de production à trois endroits :
   - `application_url` ;
   - `[auth] redirect_urls` ;
   - `[app_proxy] url`, en gardant `/proxy` à la fin.
4. `npm run deploy` : compile le runtime, publie la configuration et les deux extensions dans une nouvelle
   version.
5. Planifier l'évaluation toutes les heures :
   `curl -X POST $SHOPIFY_APP_URL/jobs/evaluate -H "Authorization: Bearer $CRON_SECRET"`.

## Étape 3 : les pilotes (sans App Store)

- La **distribution personnalisée** permet d'installer l'app sur une boutique précise (ou les boutiques
  d'une même organisation Plus) sans revue App Store. **(à vérifier)** Une app à distribution personnalisée
  ne sert qu'à un marchand : pour 3 pilotes, prévoir une app par pilote. La CLI gère plusieurs fichiers de
  configuration (`shopify app config link` puis `shopify app config use`).
- Le choix de distribution d'une app est définitif. Garde l'app « publique » pour l'App Store et crée des
  apps séparées pour les pilotes.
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
- [ ] Production en ligne, base sauvegardée, évaluation planifiée, `/health` surveillé.
- [ ] Parcours complet validé sur la boutique de dev (liste de l'étape 1).
- [ ] Lighthouse avant/après l'activation de l'intégration, sur la boutique de dev.
- [ ] Politique de confidentialité publiée, qui décrit :
  - le pixel, les cookies `_solen_vid` et `_solen_fs` ;
  - la conservation (90 jours par défaut) ;
  - l'absence de données personnelles.
- [ ] Page support et e-mail.
- [ ] Prix choisi et identique partout (ou app gratuite).
- [ ] Fiche App Store, visuels, vidéo de démonstration, identifiants de test.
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
