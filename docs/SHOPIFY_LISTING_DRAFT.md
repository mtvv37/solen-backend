# Fiche App Store de Solen : brouillon (FR / EN)

> Brouillon du 19/12/2026, pour l'étape 4 de [`SHOPIFY_LAUNCH.md`](SHOPIFY_LAUNCH.md) (App Store), **pas
> pour les pilotes** (étape 3, sans fiche publique). Écrit uniquement à partir de ce que fait le code de
> `shopify-app/` à cette date. À relire après les pilotes : la fiche doit décrire l'app telle qu'elle sera
> soumise, pas telle qu'on l'imagine.

## Règles suivies pour écrire ces textes

- **Pas d'« IA »** : l'app Shopify ne contient aucun modèle de langage. « Ce qui convertit » compare des
  taux par segment, les changements prêts à l'emploi sont des recettes fixes, les décisions sont des
  règles statistiques. Écrire « IA » sur la fiche serait faux aujourd'hui.
- **Pas de chiffre de résultat** (« +X % de conversion ») : aucun pilote n'a tourné. Pas d'avis, pas de
  logos clients, pas de « n°1 ».
- **Dire la limite de trafic** : un test a besoin de trafic pour conclure
  ([`TRAFFIC_THRESHOLD.md`](TRAFFIC_THRESHOLD.md)). La fiche le dit, l'app l'affiche avant le lancement
  (« Assez de trafic pour tester ? »). Mieux vaut perdre une installation qu'un marchand déçu au bout de
  4 semaines.
- **Prix identiques** dans l'app et sur la fiche (motif de refus fréquent). Rien n'est validé sur le prix :
  champ laissé vide ici.
- Pas de tiret cadratin, pas d'emoji.

Limites de longueur ci-dessous : d'après des sources secondaires datant de la refonte des fiches de
décembre 2022, sauf le nom (30 caractères, confirmé par Shopify). **(à vérifier dans le formulaire de fiche
du Partner Dashboard)**. Longueurs comptées avec Python, espaces compris.

## Nom de l'app (30 caractères au plus, marque en premier)

| Option | Longueur | Remarque |
|---|---|---|
| `Solen` | 5 | Le plus sûr pour la règle 4.1.2 (nom unique, juillet 2026). Peu parlant dans les résultats de recherche. |
| `Solen: A/B Tests & Insights` | 27 | Marque en premier, puis ce que fait l'app. Recommandé. |
| `Solen: CRO & A/B Testing` | 24 | « CRO » est un mot-clé fort mais du jargon pour beaucoup de marchands. |

À vérifier avant de soumettre : qu'aucune app de l'App Store ne porte déjà un nom proche de « Solen ».

## Introduction (100 caractères au plus)

**EN (91)**
> See what converts on your store, test changes on visitor segments, and keep only what wins.

**FR (99)**
> Voyez ce qui convertit sur votre boutique, testez des changements par segment, gardez ce qui gagne.

## Détails (500 caractères au plus, texte brut, sans liste)

**EN (494)**
> Solen shows where visitors drop off, by device, traffic source and new or returning visitor. Pick a
> leak, start from a ready-made change or write your own, preview it, then test it on a segment against
> your original page. Solen stops a version that hurts sales, waits for clear evidence before calling a
> winner, and rolls winners out with a small holdback that keeps measuring. Prices, promotions, checkout
> and legal text never change without your approval. Best for stores with steady traffic.

**FR (496)**
> Solen montre où les visiteurs décrochent, par appareil, source de trafic, visiteurs nouveaux ou connus.
> Choisissez une fuite, partez d'un changement prêt ou écrivez le vôtre, prévisualisez-le, puis testez-le
> sur un segment face à l'original. Solen arrête une version qui nuit aux ventes, attend une preuve nette
> pour déclarer un gagnant, et déploie avec un petit groupe témoin. Prix, promotions, paiement et mentions
> légales ne changent jamais sans votre accord. Pour boutiques à trafic régulier.

## Fonctionnalités (80 caractères au plus chacune)

| EN | Longueur | FR | Longueur |
|---|---|---|---|
| Funnel by segment: device, traffic source, new or returning visitors | 68 | Tunnel par segment : appareil, source de trafic, visiteurs nouveaux ou connus | 77 |
| Five safe change types: text, new line, hide, restyle, move | 59 | Cinq types de changements sûrs : texte, ligne ajoutée, masquer, style, déplacer | 79 |
| Preview any version on your live store, for you only | 52 | Aperçu de chaque version sur votre boutique, visible par vous seul | 66 |
| Harmful versions stop on their own; sensitive changes wait for you | 66 | Une version nuisible s'arrête seule ; les changements sensibles vous attendent | 78 |
| Winners roll out with a holdback, reverted if they start to hurt | 64 | Les gagnants sont déployés avec un groupe témoin, annulés s'ils nuisent | 71 |
| Pause button removes every change from your store at once | 57 | Un bouton de pause retire d'un coup tous les changements de la boutique | 71 |
| Learnings: every finished test, its hypothesis and result, exportable | 69 | Mémoire : chaque test terminé, son hypothèse et son résultat, exportable | 72 |

## Tarifs

Vide tant que le prix n'est pas décidé. Rappels de [`SHOPIFY_LAUNCH.md`](SHOPIFY_LAUNCH.md) : tarification
gérée par Shopify (`SOLEN_BILLING=managed`), prix en dollars, mêmes formules dans le Partner Dashboard et
sur la fiche. La grille 19/39/79 € du site n'est pas validée.

## Liens et contact

- Politique de confidentialité : URL publique à créer, texte dans
  [`SHOPIFY_PRIVACY_DRAFT.md`](SHOPIFY_PRIVACY_DRAFT.md) (raison sociale et e-mail à compléter).
- Page support : idem, même document.
- E-mail de support : [à compléter]. Shopify conseille aussi un numéro de téléphone **(à vérifier : exigé ou
  conseillé)**.
- Langues déclarées : anglais, français (l'interface existe dans les deux).

## Visuels

Icône : couleurs franches, motif simple, sans texte, sans capture, sans marque Shopify (recommandations
Shopify). Partir du logo Solen de `brand/` sur fond sapin.

Captures à faire sur la boutique de démonstration, avec de vraies données de la boutique de démonstration
uniquement (pas de chiffres retouchés) **(formats et nombre à vérifier)** :

1. « Ce qui convertit » : le tunnel par segment et les fuites à tester.
2. Création d'un test : page, segment, changement prêt à l'emploi, indication de risque.
3. Aperçu d'une version sur la vitrine.
4. Détail d'un test en cours : probabilité de battre l'original, ce qui manque pour conclure.
5. Réglages : niveaux d'autonomie et bouton de pause.
6. Mémoire.

## Instructions pour l'équipe de revue (EN, à coller dans le formulaire de soumission)

> **What Solen does.** Solen measures the store funnel by visitor segment, runs A/B tests of small
> storefront changes through a theme app embed, and proposes rolling out the winners. Nothing is written
> to the theme. By default (autonomy level "Validation"), nothing starts without a click.
>
> **Test store.** [store URL], storefront password: [password]. Theme: Dawn (Online Store 2.0).
>
> **Steps (about 10 minutes).**
> 1. Install the app. The Home page shows a setup checklist.
> 2. Under "Turn Solen on in your theme", click "Open the theme editor": it opens with the Solen app embed
>    selected. Turn it on and save. Back in the app, the status shows "On". "Data collection" shows
>    "Connected" once the web pixel is set up.
> 3. Open the storefront in another tab and browse a product page. If a cookie banner shows, accept
>    analytics: Solen only measures visitors who consent. Events appear in "What converts" within a few
>    minutes.
> 4. Go to Tests, "New test". Page: "Product page". In "Start from a ready-made change", pick "Rename the
>    add-to-cart button", type a label, then "Save the draft".
> 5. Click "Preview": the storefront opens with the change, for you only. Nothing is recorded.
> 6. Click "Launch". Visitors are now split between the original and the change.
> 7. Settings, "Pause everything": every test and rollout is removed from the storefront at once. Click
>    "Resume" to undo.
>
> **Why no result shows during the review.** A test needs at least 7 days and enough visitors and
> conversions before Solen concludes (defaults: 400 visitors per version, 20 conversions per version on
> average). This is on
> purpose: calling a winner earlier would be noise. Results, rollouts and Learnings fill in after that.
>
> **Sensitive changes.** A change that touches prices, promotions, delivery or returns claims, checkout,
> legal text or branding is labelled "Sensitive change" and always needs an explicit approval, at every
> autonomy level.
>
> **Uninstall.** Shopify removes the app embed and the web pixel. Solen stops accepting the store's
> events right away, and the shop/redact webhook (sent by Shopify 48 hours later) deletes all of the
> store's data.

Vérifier chaque libellé entre guillemets dans l'app réelle juste avant de soumettre : ils viennent de
`app/i18n/messages.ts` au 19/12/2026.

## Vidéo de démonstration pour la revue (environ 2 minutes, plan)

Une seule prise d'écran, sans montage, en anglais, sur la boutique de démonstration :

1. Installation, liste de mise en route (10 s).
2. Activation de l'intégration dans l'éditeur de thème, retour dans l'app, statut « On » (20 s).
3. Vitrine : bannière cookies acceptée, visite d'une fiche produit (15 s).
4. « What converts » (15 s).
5. Nouveau test avec un changement prêt, l'étiquette de risque, l'aperçu sur la vitrine (40 s).
6. Démarrage du test, puis « Pause everything » et « Resume » (20 s).

## Avant de soumettre

- [ ] Les pilotes ont fait tourner de vrais tests sans incident (étape 3).
- [ ] Prix décidé, formules créées, mêmes prix ici et dans l'app.
- [ ] Politique de confidentialité et page support publiées, e-mail de support actif.
- [ ] Nom vérifié (unique), longueurs vérifiées dans le formulaire.
- [ ] Captures et vidéo faites sur la boutique de démonstration, libellés vérifiés.
- [ ] Textes relus : rien qui promette un résultat chiffré, rien sur l'IA tant que l'app n'en contient pas.

## Sources

- Nom de 30 caractères au plus : [« App names must be less than 30 characters »](https://community.shopify.dev/t/app-names-must-be-less-than-30-characters/574)
  et [bonnes pratiques App Store](https://shopify.dev/docs/apps/launch/shopify-app-store/best-practices)
  (marque en premier, icône, coordonnées de support).
- Nom unique, exigence 4.1.2 : [changelog Shopify, juillet 2026](https://shopify.dev/changelog/updated-app-store-requirements-4-1-2-use-a-unique-name-for-your-app).
- Introduction de 100 caractères, détails de 500 : [Boaz Lantsman, « Optimize your Shopify app store page »](https://medium.com/@boazlantsman/get-your-shopify-app-store-page-ready-for-the-shopify-app-store-redesign-69425d4459e3)
  (décembre 2022). Fonctionnalités de 80 caractères : [toilahuongg, shopify-agents-kit, app-listing](https://playbooks.com/skills/toilahuongg/shopify-agents-kit/app-listing)
  (source non officielle).
