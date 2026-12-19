# Recruter les 3 boutiques pilotes de l'app Shopify

> Kit du 18/12/2026. Rien n'a été envoyé ni publié : tout est à relire, puis à envoyer par toi.
> Suite de [`SHOPIFY_LAUNCH.md`](SHOPIFY_LAUNCH.md) (étape 3, les pilotes) et de [`GTM_STRATEGY.md`](GTM_STRATEGY.md)
> (§4, l'offre de pilote, écrite quand l'app n'existait pas encore). Les seuils de trafic viennent de
> [`TRAFFIC_THRESHOLD.md`](TRAFFIC_THRESHOLD.md) : une simulation de la règle de décision de l'app,
> pas des données de marché.

## Avant de recruter : ce qui doit être vrai

1. L'app tourne sur Render (étape 1.2) et le parcours complet est validé sur la boutique de dev
   (liste de l'étape 1.4). On ne recrute pas un pilote sur une app jamais installée.
2. Render est passé en offre payante (environ 13 $/mois, étape 3 de `SHOPIFY_LAUNCH.md`). En gratuit,
   le serveur s'endort et perd des événements : les résultats des tests seraient faux.
3. La politique de confidentialité est relue et publiée ([`SHOPIFY_PRIVACY_DRAFT.md`](SHOPIFY_PRIVACY_DRAFT.md)).
   C'est la première question d'un marchand sérieux.

Tant que ces trois points ne sont pas faits, les messages ci-dessous servent à **prendre des
rendez-vous**, pas à installer.

## Ce que les pilotes doivent nous apprendre

Les hypothèses de [`SHOPIFY_APP.md`](SHOPIFY_APP.md) (« Ce que l'app permet de valider »), plus deux :

| Hypothèse | Ce qu'on regarde pendant le pilote | Ce qui la contredirait |
|---|---|---|
| Un marchand installe une app qui modifie sa boutique en direct, avec garde-fous | Délai entre le « oui » et l'intégration activée | Plus de 7 jours, ou refus pour peur de casser la boutique |
| Le marchand passe de l'observation au test | Part des décrochages proposés qui deviennent un test lancé | Aucun test lancé en 2 semaines |
| Niveau d'autonomie accepté (§22 du contexte) | Le niveau choisi, et s'il change après le premier résultat | Tout le monde reste en « Validation » et trouve ça lourd, ou personne n'y reste |
| Le trafic suffit à conclure (§12) | Tests conclus en 28 jours, par boutique | Aucun test conclu chez un pilote qui passe le seuil ci-dessous : revoir le seuil ou la métrique |
| Le marchand paierait | Réaction au prix en fin de pilote, notée mot pour mot | « Utile mais pas indispensable » chez les 3 |

## Qui on cherche

**Le critère qui compte le plus : le trafic.** Un test qui ne peut pas conclure fait perdre 4 semaines
au marchand et à toi. D'après la simulation de la règle de l'app (28 jours maximum, vérification toutes
les heures, 95 %) :

- **Au moins 30 000 visiteurs par mois sur les fiches produit**, soit environ 50 000 visiteurs par mois
  sur la boutique si 60 % d'entre eux voient une fiche (à vérifier boutique par boutique dans Shopify
  Analytics). À ce niveau, un test mesuré sur **l'ajout au panier** peut voir un écart de 20 % en moins
  de 4 semaines. Un écart de 10 %, non.
- **Pour mesurer sur les commandes**, il faut plutôt 100 000 visiteurs par mois sur les pages testées.
- **En dessous**, Solen sert à observer (« Ce qui convertit », décrochages par segment) et à préparer
  des tests, pas à les conclure. Ce n'est pas un pilote de test A/B : ne pas le promettre.

Le reste :

- Shopify, thème Online Store 2.0 (Dawn, Horizon ou un thème récent). Pas de thème très personnalisé
  au départ : les modifications ciblent des sélecteurs de thème standard.
- Biens physiques, marque en propre (DTC), dans l'ICP de `GTM_STRATEGY.md` (§1.2) pour la taille d'équipe.
- Le décideur est joignable (fondateur ou responsable e-commerce) et peut installer une app lui-même.
- **Pas de soldes ni de grosse promo pendant le test.** En France, les soldes d'hiver tombent de
  mi-janvier à mi-février (dates exactes à vérifier pour 2027) : lancer les tests après, ou utiliser
  cette période pour l'observation seulement.
- Accepte 20 minutes d'appel par semaine pendant 6 semaines.

**Les premiers à contacter** : les personnes qui ont déjà fait un appel ou rempli le formulaire Tally
depuis X. Elles connaissent Solen et ont déjà donné leur avis. Filtrer celles qui passent le seuil de
trafic.

## L'offre

**Gratuit pendant la validation.** Rien à payer pendant le pilote (`SOLEN_BILLING=off`), sans
engagement à la fin.

**6 semaines :**

| Semaine | Ce qui se passe | Ton temps (fondateur) | Le temps du marchand |
|---|---|---|---|
| 0 | Installation ensemble en visio : l'app (lien d'installation de l'app pilote), l'intégration activée dans l'éditeur de thème, vérification que les événements arrivent (« Dernier événement reçu » sur l'accueil de l'app). | 45 min | 30 min |
| 1 | Observation : « Ce qui convertit » se remplit. Appel : lecture ensemble, choix du premier test. | 20 min d'appel + préparation | 20 min |
| 2 à 5 | Le test tourne (7 jours minimum, 28 au plus). Appel hebdo : où il en est, ce qu'on voit par segment. | 20 min / semaine | 20 min / semaine |
| 6 | Bilan enregistré (avec accord) : ce qui a servi, ce qui a manqué, le niveau d'autonomie, le prix. | 45 min | 45 min |

**Ce que Solen garantit pendant le pilote** (tout est déjà dans l'app) :

- Rien n'est lancé sans ton clic : niveau « Validation » par défaut.
- Prix, promotions, paiement, mentions légales : jamais modifiés sans validation explicite, à tous les
  niveaux.
- Un bouton met Solen en pause : tous les changements disparaissent de la boutique aussitôt.
- Une version qui fait baisser les ventes est arrêtée automatiquement.
- Un test qui n'a pas assez de visiteurs pour conclure s'arrête au bout de 28 jours, avec le résultat
  « trafic insuffisant » : l'original reste et la page ne reste pas bloquée.
- Rien n'est écrit dans le thème : tout passe par l'intégration d'app, que Shopify retire à la
  désinstallation.
- Données hébergées dans l'UE, aucune donnée qui identifie directement un client (voir la politique).

**Ce qu'on te demande :**

- 20 minutes par semaine, et ton avis franc, surtout quand ça ne marche pas.
- Le bilan de fin de pilote, enregistré si tu es d'accord.
- L'autorisation d'utiliser les apprentissages de façon anonyme. Un témoignage public seulement si tu
  le proposes.
- Une discussion sur le prix à la fin. Pas d'engagement à payer.

**Ce qu'on ne promet pas** : un gain de conversion. Un test peut finir sans écart, c'est un résultat.
Ne jamais écrire « +X % de conversion » dans un message de recrutement.

## Les messages

Tous en tutoiement, sans tiret long ni emoji, comme les posts X. Remplacer les crochets. Un message,
une relance au bout de 5 à 7 jours, pas plus.

### 1. À quelqu'un qui a déjà fait un appel ou rempli le formulaire

```
Salut [prénom],

Tu m'avais donné ton avis sur Solen en [mois]. Merci encore, ça a pesé dans ce que j'ai construit.

L'app Shopify existe maintenant : elle mesure ce qui convertit sur ta boutique par segment (mobile,
nouveaux visiteurs, source), te propose un test, et ne lance rien sans ton clic. Prix, promos et
paiement ne sont jamais touchés sans ton accord, et un bouton retire tout d'un coup.

Je cherche 3 boutiques pilotes, gratuitement, pendant 6 semaines : je l'installe avec toi, et on
fait 20 min par semaine ensemble. En échange, ton avis franc et un bilan à la fin.

Ça t'intéresse qu'on en parle 15 min ? [lien Cal.com]
```

### 2. Premier contact, par e-mail (boutique repérée, décideur identifié)

Objet : `Un test sur [nom de la boutique], sans rien casser`

```
Bonjour [prénom],

Je suis Thomas, je construis Solen, une app Shopify qui trouve où une boutique perd des acheteurs,
segment par segment, et le vérifie par un test avant de toucher quoi que ce soit pour tout le monde.

Je cherche 3 boutiques pilotes pour janvier et février. Gratuit, 6 semaines, l'installation faite
avec toi, 20 min par semaine. Rien n'est lancé sans ton clic, et les prix, promos et le paiement ne
sont jamais modifiés sans ton accord explicite.

En regardant [nom de la boutique], [une observation concrète et vraie sur la fiche produit, sans
jugement, par exemple : « le choix de taille est sous la ligne de flottaison sur mobile »]. C'est le
genre de chose qu'on testerait.

15 min pour voir si ça a du sens pour toi ? [lien Cal.com]

Thomas
[Si tu préfères ne plus recevoir de message de ma part, réponds simplement « non », je n'insisterai pas.]
```

Règles pour l'e-mail :

- Seulement à une adresse professionnelle trouvée publiquement (site, mentions légales, page contact),
  pour un message en rapport avec le métier de la personne. Garder la ligne de désinscription. C'est
  le cadre de la prospection B2B par e-mail en France (CNIL, à relire avant d'envoyer en volume).
- L'observation doit être vraie et vérifiable sur le site. Ne jamais inventer de chiffre sur leur
  boutique (trafic, conversion).

### 3. Message privé X ou LinkedIn (plus court)

```
Salut [prénom], je construis Solen, une app Shopify qui repère où une boutique perd des acheteurs et
le vérifie par un test, sans rien lancer sans ton clic. Je cherche 3 boutiques pilotes (gratuit,
6 semaines, installation avec moi). [Nom de la boutique] aurait le trafic pour que les tests
concluent. Ça te dit qu'on en parle 15 min ?
```

### 4. Relance (une seule)

```
Je relance une fois et j'arrête : il me reste [2] places de pilote pour [mois]. Si ce n'est pas le
moment, aucun souci, dis-le moi et je ne relancerai pas.
```

### 5. English version (non-French stores)

Subject: `A test on [store], without breaking anything`

```
Hi [first name],

I'm Thomas, building Solen: a Shopify app that finds where a store loses buyers, segment by segment,
and checks it with a test before changing anything for everyone.

I'm looking for 3 pilot stores for January and February. Free, 6 weeks, I set it up with you, 20 min a
week. Nothing launches without your click, and prices, discounts and checkout are never changed
without your explicit approval.

Looking at [store], [one true, concrete observation]. That's the kind of thing we would test.

Worth a 15 min call? [Cal.com link]

Thomas
[If you'd rather not hear from me again, just reply "no".]
```

## Le suivi

Un tableau (Notion ou Sheets), une ligne par boutique contactée :

| Boutique | Contact | Source (X, formulaire, e-mail) | Trafic estimé fiches produit / mois | Passe le seuil ? | Envoyé le | Relancé le | Réponse | Appel | Pilote ? | Notes mot pour mot |
|---|---|---|---|---|---|---|---|---|---|---|

Les chiffres à regarder chaque vendredi : messages envoyés, réponses, appels, pilotes acceptés,
installations faites. Le seuil de `GTM_STRATEGY.md` (§5, semaine 4) reste valable : moins de 2 pilotes
acceptés sur 5 propositions, c'est un signal sur l'offre, pas sur le volume d'envois.

## Posts X

Voir [`X_JANVIER_2027_PILOTES.md`](X_JANVIER_2027_PILOTES.md).
