# Solen pour Shopify : politique de confidentialité et page support (BROUILLONS)

> Brouillon du 18/12/2026, à faire relire (juridique) avant toute publication. Rien n'est publié.
> Les faits techniques viennent du code de `shopify-app/` (fichiers cités en bas). Les crochets
> `[...]` sont à remplir : raison sociale, adresse, e-mail. L'App Store exige une URL de politique de
> confidentialité, une page support et un e-mail de support (docs/SHOPIFY_LAUNCH.md, étape 4).

## Un point à corriger avant de publier : « aucune donnée personnelle »

Le code et `SHOPIFY_LAUNCH.md` disent que Solen ne stocke « aucune donnée personnelle ». C'est vrai au
sens courant (pas de nom, d'e-mail, d'adresse, de téléphone, d'IP). Mais en droit européen, un
identifiant en ligne aléatoire stocké dans un cookie (`_solen_vid`) est une **donnée personnelle
pseudonyme** (RGPD, considérant 30 ; article 4.1). Les brouillons ci-dessous disent donc « aucune donnée
qui identifie directement une personne » et décrivent les identifiants pseudonymes. C'est plus exact, et
c'est ce qu'un juriste ou un relecteur Shopify attendra. À valider.

Rôles proposés (à valider) : le marchand est **responsable du traitement** pour les visiteurs de sa
boutique ; Solen est **sous-traitant** (article 28) et traite ces données pour le compte du marchand. Il
faudra sans doute un accord de traitement (DPA) à proposer aux marchands, surtout aux pilotes.

---

## Politique de confidentialité (FR)

**Solen pour Shopify, politique de confidentialité**
Dernière mise à jour : [date]

Solen est une application Shopify éditée par [raison sociale, forme, adresse, numéro d'immatriculation]
(« Solen », « nous »). Elle mesure ce qui se passe sur une boutique Shopify et permet au marchand de
tester des changements de sa boutique. Cette politique décrit les données traitées quand un marchand
installe Solen et quand les visiteurs de sa boutique la parcourent.

### 1. Données du marchand

Quand vous installez Solen, Shopify nous transmet le domaine de votre boutique et un jeton d'accès qui
permet à l'application d'agir dans les limites des autorisations que vous avez accordées
(`write_pixels`, `read_customer_events`, `write_app_proxy`). Nous conservons aussi les réglages que vous faites dans
l'application (tests, niveau d'autonomie, seuils) et un journal des actions (qui a lancé, arrêté ou
déployé quoi, et quand).

### 2. Données des visiteurs de votre boutique

Solen ne collecte des données de navigation que si le visiteur a accepté la mesure d'audience
(« analytics ») selon les réglages de consentement de votre boutique. Sans ce consentement, aucun
identifiant n'est créé et aucun événement n'est envoyé.

Avec ce consentement, Solen enregistre :

- un **identifiant aléatoire** de visiteur, stocké dans le cookie `_solen_vid`, et la date de première
  visite dans le cookie `_solen_fs` (durée : 12 mois). Ces cookies sont posés sur le domaine de votre
  boutique et ne servent qu'à Solen ;
- les **événements de la boutique** : pages vues (type de page), produits vus, ajouts au panier,
  paiements commencés et commandes passées, avec le montant, la devise et les identifiants de produits ;
- le **segment** du visiteur : type d'appareil (mobile, ordinateur, tablette), nouveau ou connu, source
  de la visite (par exemple recherche, réseau social, direct) et pays ;
- la **version** de la page que le visiteur a vue pendant un test ;
- l'**identifiant de commande**, uniquement pour ne pas compter une commande deux fois ;
- une **empreinte** (hachage SHA-256 tronqué) de l'identifiant client Shopify, pour relier un paiement
  à la visite qui l'a précédé.

Solen n'enregistre **pas** : nom, e-mail, adresse, téléphone, adresse IP, contenu du panier au-delà des
identifiants de produits, données de paiement. Solen ne relie jamais un visiteur à un compte client
Shopify. Les données ne sont ni vendues, ni louées, ni utilisées pour de la publicité, ni partagées avec
d'autres marchands.

### 3. Pourquoi

- montrer au marchand ce qui convertit sur sa boutique, par segment ;
- répartir les visiteurs entre les versions d'un test et mesurer le résultat ;
- protéger la boutique : arrêter un changement qui fait baisser les ventes, vérifier que la répartition
  du trafic est correcte.

Les données d'une boutique ne servent qu'à cette boutique.

### 4. Durée de conservation

- Données de parcours par visiteur et par jour : **90 jours** par défaut (réglable par le marchand), puis
  suppression automatique.
- Données d'un test ou d'un déploiement terminé : supprimées 90 jours (même réglage) après la fin.
- Identifiants de commande et empreintes d'identifiant client : 90 jours (même réglage).
- À la désinstallation, Solen arrête de recevoir des données. Shopify nous demande ensuite d'effacer
  les données de la boutique (`shop/redact`, environ 48 heures plus tard) : tout est alors supprimé.

### 5. Où et par qui

Les données sont hébergées dans l'Union européenne (Francfort, Allemagne) chez notre hébergeur
[Render Services, Inc.], qui agit comme sous-traitant. Shopify transmet les événements de la boutique à
Solen. [À compléter si d'autres sous-traitants sont ajoutés.]

### 6. Vos droits et ceux des visiteurs

Le marchand est responsable des données de ses visiteurs ; Solen les traite pour son compte. Un visiteur
peut retirer son consentement à tout moment dans le bandeau de cookies de la boutique : Solen efface alors
ses cookies et cesse de collecter. Comme Solen ne connaît pas l'identité des visiteurs, une demande
d'accès ou d'effacement transmise par Shopify (`customers/data_request`, `customers/redact`) ne correspond
à aucune donnée que nous pourrions rattacher à une personne.

Pour toute question ou demande : [e-mail de contact]. Vous pouvez aussi saisir l'autorité de protection
des données de votre pays (en France, la CNIL).

### 7. Modifications

Nous indiquerons ici toute modification, avec sa date.

---

## Privacy policy (EN, for the App Store listing)

**Solen for Shopify, privacy policy**
Last updated: [date]

Solen is a Shopify app published by [legal name, address, registration number] ("Solen", "we"). It
measures what happens on a Shopify store and lets the merchant test changes to the store. This policy
describes the data processed when a merchant installs Solen and when visitors browse the merchant's store.

**Merchant data.** On install, Shopify sends us the store domain and an access token limited to the
permissions you grant (`write_pixels`, `read_customer_events`, `write_app_proxy`). We also keep the settings you make in
the app (tests, autonomy level, thresholds) and a log of actions (who started, stopped or shipped what,
and when).

**Store visitor data.** Solen collects browsing data only after the visitor allows analytics under the
store's consent settings. Without that consent, no identifier is created and no event is sent. With it,
Solen records:

- a random visitor identifier in the `_solen_vid` cookie and the first-visit date in `_solen_fs`
  (12 months), on the store's own domain, used only by Solen;
- store events: page views (page type), product views, add to cart, checkout started and orders, with
  amount, currency and product identifiers;
- the visitor's segment: device type, new or returning, traffic source and country;
- the version of the page the visitor saw during a test;
- order identifiers, only to avoid counting an order twice;
- a truncated SHA-256 hash of Shopify's client identifier, to link a checkout to the visit before it.

Solen does **not** record names, emails, addresses, phone numbers, IP addresses or payment data, and never
links a visitor to a Shopify customer account. Data is never sold, rented, used for advertising or shared
with other merchants.

**Purpose.** Show the merchant what converts on their store; split visitors between test versions and
measure the outcome; protect the store (stop a change that lowers sales, check the traffic split). A
store's data is only used for that store.

**Retention.** Per-visitor daily data: 90 days by default (merchant setting), then deleted automatically.
Finished tests and rollouts: deleted 90 days after they end (same setting). Order identifiers and hashed
client identifiers: 90 days. On uninstall, Solen stops receiving data, and the store's data is deleted when
Shopify sends the `shop/redact` request (about 48 hours later).

**Where.** Hosted in the European Union (Frankfurt, Germany) by [Render Services, Inc.], acting as our
processor. Shopify sends store events to Solen.

**Rights.** The merchant is the controller of their visitors' data; Solen processes it on the merchant's
behalf. Visitors can withdraw consent at any time in the store's cookie banner; Solen then clears its
cookies and stops collecting. Because Solen does not know who visitors are, access or deletion requests
relayed by Shopify (`customers/data_request`, `customers/redact`) match no data we could tie to a person.
Contact: [contact email]. You may also contact your data protection authority.

**Changes.** Any change will be posted here with its date.

---

## Page support (FR, courte)

**Aide Solen pour Shopify**

- **Écrire au support** : [e-mail de support]. Réponse sous [délai à choisir, par exemple 2 jours
  ouvrés] (à ne promettre que si c'est tenable).
- **Installer** : après l'installation, ouvre Solen dans ton admin Shopify, puis active l'intégration
  « Solen » dans l'éditeur de thème (le lien est sur la page d'accueil de l'app).
- **Arrêter tout, tout de suite** : Réglages > « Mettre Solen en pause ». Tous les tests et déploiements
  sont retirés de la boutique aussitôt. La collecte de données continue.
- **Ce qui demande toujours ton accord** : un changement qui touche aux prix, aux promotions, au
  paiement ou aux mentions légales n'est jamais lancé sans validation humaine, quel que soit le niveau
  d'autonomie.
- **Désinstaller** : depuis l'admin Shopify. L'intégration et le pixel sont retirés par Shopify, les
  données sont effacées environ 48 heures après.
- **Confidentialité** : [lien vers la politique].

## Support page (EN, short)

**Solen for Shopify help**

- **Contact support**: [support email]. Reply within [timeframe you can keep].
- **Set up**: after install, open Solen in your Shopify admin, then turn on the "Solen" app embed in the
  theme editor (the link is on the app's home page).
- **Stop everything now**: Settings > "Pause everything". Every test and rollout is removed from the store
  right away. Data collection continues.
- **What always needs your approval**: a change that touches prices, discounts, checkout or legal text is
  never launched without human approval, whatever the autonomy level.
- **Uninstall**: from your Shopify admin. Shopify removes the app embed and the pixel; data is deleted
  about 48 hours later.
- **Privacy**: [link to the policy].

---

## À vérifier avant publication

- [ ] Raison sociale, adresse, e-mails (contact et support).
- [ ] Relecture juridique : rôles (responsable / sous-traitant), base légale côté marchand (consentement),
      besoin d'un DPA pour les marchands, mention de l'hébergeur et de son pays.
- [ ] La pause et la liste « demande toujours ton accord » correspondent à l'interface au moment de
      publier (`app/routes/app.settings.tsx`, `app/shared/ops.ts`, risques `price`, `promotion`,
      `checkout`, `legal`).
- [ ] Où publier : withsolen.com (page à créer et publier par toi), ou des pages servies par l'app.
- [ ] Mettre la même URL dans le Dev Dashboard et sur la fiche App Store.

Faits techniques, d'après le code :

- consentement : `extensions/solen-pixel/shopify.extension.toml` (analytics seulement),
  `runtime/src/env.ts` (cookies posés seulement après consentement, 1 an, effacés au retrait) ;
- champs collectés : `app/services/collect.server.ts` (schémas zod), `prisma/schema.prisma` ;
- conservation : `Shop.retentionDays` = 90 par défaut, `purgeOldData` dans
  `app/services/evaluate.server.ts` ;
- effacement : `app/routes/webhooks.compliance.tsx` (`shop/redact` supprime tout),
  `app/routes/webhooks.app.uninstalled.tsx`.
