# Solen pour Shopify : ce que fait l'app, ses garde-fous, ce qu'elle permet de valider

> Code : [`shopify-app/`](../shopify-app). Lancement : [`SHOPIFY_LAUNCH.md`](SHOPIFY_LAUNCH.md).
> Stade du projet inchangé : prototype, rien n'est validé (marché, ICP, prix, PMF). L'app est l'outil qui
> permet de le vérifier sur de vraies boutiques, pas une preuve en soi.

## En une phrase

Une app Shopify intégrée à l'admin qui mesure ce qui convertit sur la boutique, teste des changements sur
un segment de visiteurs, et applique le gagnant à tout le site : sur validation du marchand, ou seule si
le marchand l'a autorisé, toujours avec un groupe témoin et un arrêt automatique si les ventes baissent.

## La boucle, telle qu'elle est codée

| Étape (SOLEN_CONTEXT §7) | Dans l'app |
|---|---|
| Observer | Pixel Shopify : pages vues, fiches produit, ajouts au panier, débuts de paiement, commandes. Anonyme, seulement après consentement. |
| Comprendre | « Ce qui convertit » : parcours par appareil, source de trafic, nouveaux ou récurrents ; décrochages d'un segment par rapport aux autres (test z, écart d'au moins 20 %, au moins 100 visiteurs). |
| Proposer | Un décrochage ouvre un test prérempli (recette, segment, observation). Les chiffres sont calculés par le code, jamais inventés. |
| Modifier | Cinq opérations seulement : remplacer un texte, ajouter une ligne, masquer, changer un style (liste blanche CSS), déplacer. Pas de HTML ni de script. |
| Tester | Groupe de contrôle, répartition stable par visiteur, exposition comptée seulement si l'élément ciblé est sur la page, un seul test par type de page. |
| Apprendre | Fin de test selon des règles écrites (voir plus bas), « Mémoire » : contexte → observé → hypothèse → changement → résultat. |
| Améliorer | Le gagnant devient un déploiement pour tous les visiteurs, avec 5 % de groupe témoin qui continue de mesurer. |

## Gouvernance (SOLEN_CONTEXT §9)

- **Niveaux d'autonomie** (Réglages), qui reprennent l'échelle §22 :
  - `Validation` (par défaut) : chaque lancement et chaque déploiement demande un clic.
  - `Tests automatiques` : Solen lance seul les tests standard de la file, un par type de page.
  - `Pilote automatique` : Solen déploie aussi seul les gagnants standard, avec groupe témoin.
- **Changements sensibles**, toujours soumis à validation humaine explicite (case à cocher), même en pilote
  automatique : prix, promotions, promesses à vérifier (livraison, retours, stock, qualité), paiement,
  mentions légales, marque, tout ce qui masque le parcours d'achat, et les éléments que le marchand protège.
  La détection se fait sur le sélecteur et sur le texte ; dans le doute, c'est sensible.
- **Garde-fous actifs à tous les niveaux** :
  - une version nuisible est arrêtée dès 200 visiteurs par version, quand la preuve « toujours valide »
    (mSPRT, voir plus bas) le montre au seuil de 10 % bilatéral : environ 5 % de fausses alertes sur
    toute la durée d'un test, même vérifié toutes les heures ;
  - un test dont la répartition des visiteurs est anormale (SRM, p < 0,001) est mis en pause ;
  - un déploiement qui nuit face à son groupe témoin est annulé.
- **Interrupteur d'arrêt** : retire tous les tests et déploiements de la boutique d'un coup.
- **Historique** : chaque action, du marchand ou de Solen, est journalisée.
- **Règles de décision par défaut** (modifiables) :
  - 7 jours minimum, 28 jours maximum ; à 28 jours, un test qui n'a pas atteint ses minimums s'arrête
    en « trafic insuffisant » et l'original reste (avant le 19/12/2026, il restait en collecte) ;
  - 400 visiteurs et 20 conversions minimum par version ;
  - 95 % de chance de battre l'original ;
  - perte attendue de 0,5 % au plus ;
  - et, depuis le 18/12/2026, une preuve « toujours valide » (mSPRT, Johari et al. 2022) au même niveau :
    l'évaluation tourne toutes les heures, et une probabilité a posteriori seule franchit 95 % par
    hasard quand on la regarde aussi souvent. Détail, chiffres et sources :
    [`TRAFFIC_THRESHOLD.md`](TRAFFIC_THRESHOLD.md).

## Données et vie privée

- Aucun e-mail, nom, adresse, IP ni identifiant client Shopify n'est stocké. L'identifiant visiteur est un
  cookie aléatoire propriétaire (`_solen_vid`), créé seulement si le visiteur accepte la mesure d'audience.
  Sans consentement, le visiteur voit la boutique d'origine et n'est pas compté.
- Webhooks RGPD obligatoires branchés : rien à exporter ni effacer par client (aucune donnée rattachable
  à un client ; l'identifiant aléatoire reste une donnée pseudonyme au sens du RGPD, voir
  [`SHOPIFY_PRIVACY_DRAFT.md`](SHOPIFY_PRIVACY_DRAFT.md)),
  suppression complète des données de la boutique sur `shop/redact`.
- Données de parcours conservées 90 jours par défaut (réglable de 30 à 365).
- Accès demandés : `write_pixels` et `read_customer_events` (création du pixel), et `write_app_proxy`
  (exigé par Shopify pour l'aperçu sur la boutique, qui passe par un proxy d'app), rien d'autre. Pas d'accès
  aux produits, commandes ni clients, donc pas de demande d'accès aux données client protégées.

## Ce que l'app permet de valider (et comment le lire)

| Hypothèse (SOLEN_CONTEXT) | Ce que l'app mesure |
|---|---|
| Zone de confiance réelle dans l'automatisation (§22) | Le niveau d'autonomie choisi par chaque marchand, et s'il le change après quelques tests. |
| Seuil de trafic utile, ~10 000 visiteurs/mois (§12) | La section « Assez de trafic pour tester ? » calcule, sur les vraies données, combien de jours il faut pour départager ±10 % et ±20 % avec la règle de l'app, sur la commande et sur l'ajout au panier, et dit si c'est possible avant la durée maximum d'un test. Le formulaire de test fait le même calcul pour le test en cours de création (page, segment, part du trafic, indicateur). Première réponse, par simulation : [`TRAFFIC_THRESHOLD.md`](TRAFFIC_THRESHOLD.md). |
| Mémoire d'expérimentation comme avantage (§28) | La structure est en place, boutique par boutique. Rien n'est partagé entre boutiques : la question du savoir généralisable reste ouverte. |
| Le marchand passe de l'observation à l'action | Part des décrochages qui deviennent un test, part des tests lancés, part des gagnants déployés. |

Rappel de la page Notion « validation marché » : la règle était de construire l'app après 5 descriptions
spontanées du même problème et 3 testeurs volontaires. L'app existe maintenant ; la règle reste utile pour
décider de la suite (pilotes, puis App Store).

## Limites connues

- Les changements sont appliqués dans le navigateur. Un déploiement reste appliqué par Solen tant que le
  marchand ne l'a pas reporté dans son thème et marqué « rendu permanent ».
- Les sélecteurs CSS varient d'un thème à l'autre. Les recettes visent les thèmes Online Store 2.0 (famille
  Dawn) ; l'aperçu indique combien de modifications ont trouvé leur élément. Un sélecteur visuel (cliquer
  sur un élément) serait la prochaine amélioration la plus utile.
- Les propositions viennent de règles sur les données, pas d'un modèle de langage. Brancher Claude pour
  rédiger des variantes de texte est possible ensuite, dans les mêmes garde-fous.
- Un seul serveur suffit au départ ; au-delà, déplacer la limite de débit et les caches de `/collect` vers
  un stockage partagé.
- Le chiffre d'affaires additionne les devises des commandes : indicatif sur les boutiques multidevises.
  Les décisions reposent sur les taux de conversion.

## Vérifié

- 73 tests :
  - cœur partagé ;
  - runtime dans happy-dom ;
  - pixel ;
  - statistiques ;
  - logique de l'admin ;
  - serveur sur un vrai PostgreSQL : installation, cycle de vie, attribution, pilote automatique, RGPD.
- Lint et typage stricts, build de production, theme-check Shopify sans problème.
- Runtime compilé testé dans Chromium (consentement accordé, tardif, refusé ; re-rendu du thème) :
  2 à 4 ms par page.
- Serveur de production démarré et appelé en HTTP : collecte, CORS, limites, tâche planifiée, webhook
  RGPD signé.
- Pas testé ici, faute de compte : l'installation réelle sur une boutique de développement (OAuth, création
  du pixel, métachamp, extension). C'est la première étape de `SHOPIFY_LAUNCH.md`.
