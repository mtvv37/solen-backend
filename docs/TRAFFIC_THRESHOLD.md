# Combien de trafic faut-il pour qu'un test Solen conclue ?

> Recherche du 18/12/2026. Répond en partie à la question du §12 de `SOLEN_CONTEXT.md` (« à partir de quel
> niveau de trafic Solen produit-il assez de signal ? »), **par simulation de la règle de décision de
> l'app, pas par des données de boutiques**. Les chiffres sont calculés par
> `shopify-app/scripts/simulate-decisions.ts` et mis en tableaux par `scripts/simulation-tables.mjs` :
> rien n'est tapé à la main. En faisant ce travail, j'ai trouvé et corrigé un défaut de la règle de
> décision (deuxième partie).

## En bref

- **Un test Solen conclut en 4 semaines à partir d'environ 30 000 visiteurs par mois sur la page testée,
  mesuré sur l'ajout au panier, et pour un changement qui a un vrai effet de 20 %.** Mesuré sur les
  commandes (1 à 3 % de conversion), il faut plutôt 100 000 visiteurs par mois.
- **Un effet de 10 % demande environ 100 000 visiteurs par mois** sur l'ajout au panier. Un effet de 5 %
  est rarement détecté en 4 semaines : 31 % des cas au mieux (100 000 visiteurs, 7 % de base).
- **Sous 10 000 visiteurs par mois sur la page testée, un test conclut rarement en 4 semaines** : une
  fois sur deux au mieux, pour un effet de 20 % sur l'ajout au panier, et presque jamais sur les commandes.
  Le seuil de travail de 10 000 visiteurs par mois sur la boutique (§12) est trop bas pour faire des
  tests A/B ; il reste peut-être pertinent pour l'observation (« Ce qui convertit »), à vérifier avec les
  pilotes.
- **La règle de décision d'avant déclarait de faux résultats** : sur des changements sans aucun effet,
  vérifiés toutes les heures comme le fait le serveur, 37 à 45 % des tests finissaient en « gagnant »
  ou en « baisse » (tableau plus bas). Corrigé : la règle demande maintenant aussi une preuve « toujours
  valide » (mSPRT). Le prix : environ 1,7 à 1,9 fois plus de visiteurs pour conclure.

Conséquence pour l'ICP et les pilotes : voir la fin du document et [`PILOTES_SHOPIFY.md`](PILOTES_SHOPIFY.md).

## La méthode

Chaque simulation est un test A/B (original contre une version, 50/50) sur une page qui reçoit un nombre
fixe de nouveaux visiteurs par mois. L'original convertit à un taux de base, la version à ce taux
multiplié par (1 + effet réel). Toutes les heures, les compteurs passent par `decide()` de
`app/lib/decision.ts`, exactement comme l'évaluation horaire du serveur, avec les réglages par défaut
d'une boutique (`prisma/schema.prisma`) :

- 95 % de chance de battre l'original, perte attendue de 0,5 % au plus ;
- 400 visiteurs et 20 conversions minimum par version ;
- 7 jours minimum, 28 jours maximum.

Le test s'arrête à la première décision : gagnant, arrêt par le garde-fou (« baisse »), pas d'écart à
28 jours, trafic insuffisant à 28 jours (minimums pas atteints), ou répartition anormale. 400 tests simulés par case du tableau (200 pour la comparaison
avant / après), 99 à 100 cases.

Pour que la simulation tienne en minutes, les heures où une décision est impossible (aucune condition
nécessaire remplie) sautent l'appel à `decide()`. Vérifié : mêmes résultats, test par test, qu'en appelant
`decide()` toutes les heures (60 tests sur 4 cases, pour chaque règle).

**Simplifications** (elles rendent les chiffres plutôt optimistes) :

- trafic constant, sans effet jour de la semaine ni saisonnalité ;
- chaque visiteur convertit ou non dans l'heure de sa visite, indépendamment des autres ;
- un effet réel constant pendant tout le test (pas d'effet de nouveauté) ;
- deux versions. Avec trois, la barre monte (correction pour plusieurs comparaisons).

**« Visiteurs du test »** = visiteurs uniques qui entrent dans le test (ceux qui voient la page testée et
sont dans le segment ciblé), pas les visiteurs de la boutique. Un test sur toutes les fiches produit en
reçoit une partie seulement : environ 60 % si 60 % des visiteurs voient une fiche, à vérifier dans
Shopify Analytics pour chaque boutique.

**Taux de base**, pour se repérer (sources secondaires, à vérifier) : sur Shopify, la conversion médiane
en commande tourne autour de 1,4 % et le top 20 % au-dessus de 3,2 % (Littledata, repris par plusieurs
blogs) ; l'ajout au panier autour de 4,6 % en moyenne, 7,5 % pour le top 20 %. Ce sont des taux par
session sur toute la boutique ; Solen compte par visiteur unique entré dans le test, souvent plus haut
sur une fiche produit. D'où des colonnes de 1 à 7 %.

## Les résultats, avec la règle actuelle

Vérification toutes les heures, 28 jours maximum.

<!-- TABLES:BEGIN (cd shopify-app && node scripts/simulation-tables.mjs ../docs/data/traffic-threshold/v2-grid.json) -->
**Vraie hausse de 20 %** : part des tests qui trouvent le gagnant en 28 jours (délai médian)

| Visiteurs du test / mois | 1 % de base | 2 % de base | 3 % de base | 7 % de base |
|---|---|---|---|---|
| 1 000 | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) | 1 % (27 j) |
| 3 000 | 0 % (jamais) | 0 % (jamais) | 1 % (25 j) | 9 % (22 j) |
| 10 000 | 1 % (25 j) | 10 % (19 j) | 17 % (20 j) | 52 % (15 j) |
| 30 000 | 15 % (20 j) | 40 % (16 j) | 65 % (14 j) | 93 % (10 j) |
| 100 000 | 68 % (14 j) | 93 % (9 j) | 97 % (8 j) | 99 % (7 j) |

**Vraie hausse de 10 %** : part des tests qui trouvent le gagnant en 28 jours (délai médian)

| Visiteurs du test / mois | 1 % de base | 2 % de base | 3 % de base | 7 % de base |
|---|---|---|---|---|
| 1 000 | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) |
| 3 000 | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) | 3 % (22 j) |
| 10 000 | 0 % (jamais) | 2 % (22 j) | 5 % (20 j) | 13 % (17 j) |
| 30 000 | 5 % (22 j) | 12 % (17 j) | 22 % (18 j) | 43 % (14 j) |
| 100 000 | 20 % (17 j) | 40 % (16 j) | 56 % (15 j) | 89 % (10 j) |

**Vraie hausse de 5 %** : part des tests qui trouvent le gagnant en 28 jours (délai médian)

| Visiteurs du test / mois | 1 % de base | 2 % de base | 3 % de base | 7 % de base |
|---|---|---|---|---|
| 1 000 | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) |
| 3 000 | 0 % (jamais) | 0 % (jamais) | 0 % (jamais) | 2 % (19 j) |
| 10 000 | 0 % (23 j) | 1 % (20 j) | 2 % (14 j) | 6 % (16 j) |
| 30 000 | 3 % (19 j) | 4 % (16 j) | 6 % (13 j) | 14 % (13 j) |
| 100 000 | 6 % (12 j) | 12 % (13 j) | 15 % (13 j) | 31 % (16 j) |

**Aucun effet réel** : part des tests qui concluent quand même, en 28 jours

| Visiteurs du test / mois | 1 % de base : faux gagnant / fausse alerte | 2 % de base : faux gagnant / fausse alerte | 3 % de base : faux gagnant / fausse alerte | 7 % de base : faux gagnant / fausse alerte |
|---|---|---|---|---|
| 1 000 | 0 % / 0 % | 0 % / 0 % | 0 % / 0 % | 0 % / 0 % |
| 3 000 | 0 % / 0 % | 0 % / 0 % | 0 % / 0 % | 1 % / 1 % |
| 10 000 | 0 % / 0 % | 0 % / 1 % | 1 % / 1 % | 1 % / 3 % |
| 30 000 | 1 % / 0 % | 1 % / 2 % | 2 % / 3 % | 4 % / 3 % |
| 100 000 | 1 % / 3 % | 2 % / 3 % | 3 % / 5 % | 2 % / 2 % |

**Vraie baisse de 10 %** : part des tests arrêtés par le garde-fou en 28 jours

| Visiteurs du test / mois | 1 % de base | 2 % de base | 3 % de base | 7 % de base |
|---|---|---|---|---|
| 1 000 | 0 % | 0 % | 0 % | 0 % |
| 3 000 | 0 % | 0 % | 0 % | 4 % |
| 10 000 | 0 % | 4 % | 4 % | 13 % |
| 30 000 | 4 % | 11 % | 19 % | 46 % |
| 100 000 | 20 % | 44 % | 61 % | 94 % |

**Tests arrêtés à 28 jours faute de trafic** (minimums de visiteurs ou de conversions pas atteints), aucun effet réel

| Visiteurs du test / mois | 1 % de base | 2 % de base | 3 % de base | 7 % de base |
|---|---|---|---|---|
| 1 000 | 99 % | 99 % | 98 % | 0 % |
| 3 000 | 97 % | 1 % | 0 % | 0 % |
| 10 000 | 0 % | 0 % | 0 % | 0 % |
| 30 000 | 0 % | 0 % | 0 % | 0 % |
| 100 000 | 0 % | 0 % | 0 % | 0 % |
<!-- TABLES:END -->

Lecture :

- **Lignes 1 000 et 3 000** : un test n'atteint souvent même pas ses minimums (20 conversions par version)
  en 28 jours. Il s'arrête alors à 28 jours en « trafic insuffisant » (dernier tableau) : l'original
  reste et la page est libre pour un autre test. Avant le 19/12/2026, il restait en collecte au-delà des
  28 jours et occupait la page : à 1 000 visiteurs par mois et 1 % de base, 94 % des tests étaient encore
  en cours au bout de 90 jours (version précédente de cette simulation, dans l'historique git).
- **Fausses alertes** (aucun effet réel) : 5 % au plus par case, comme prévu par la règle.
- **Le garde-fou contre une vraie baisse de 10 %** n'arrête le test qu'à fort trafic. Une baisse plus
  forte est arrêtée plus vite. Le coût d'une baisse de 10 % non détectée reste borné : la moitié du
  trafic de la page, pendant 28 jours au plus.

## Ce que la règle d'avant faisait

Jusqu'au 18/12/2026, une version était déclarée gagnante dès 95 % de chance de battre l'original (et
0,5 % de perte attendue), et arrêtée comme nuisible dès 99 % de chance d'être pire (ou 95 % une fois le
test mûr). Ces probabilités sont recalculées **toutes les heures**. Or une probabilité a posteriori qui
monte et descend au hasard finit par franchir 95 % si on la regarde assez souvent : c'est le problème du
« peeking » (Johari et al., 2022), et l'en-tête de `stats.ts` affirmait à tort que l'approche bayésienne
y était robuste. Deng, Lu et Chen (2016) montrent que le bayésien reste valide sous arrêt optionnel au
sens bayésien, avec une règle d'arrêt propre et un a priori juste ; cela ne garantit pas un taux de
fausses alertes, et c'est ce taux qui compte pour un marchand à qui l'on dit « cette version gagne ».

Même simulation, mêmes données, les deux règles. Taux de base de 3 %, 28 jours, vérification toutes les
heures :

<!-- COMPARISON:BEGIN (same, with ../docs/data/traffic-threshold/cmp-v1.json cmp-v2.json as 2nd and 3rd arguments) -->
| Visiteurs du test / mois | Vrai effet | Règle d'avant : gagnant / arrêt | Règle actuelle : gagnant / arrêt |
|---|---|---|---|
| 10 000 | +10 % | 42 % / 6 % | 4 % / 0 % |
| 10 000 | aucun | 14 % / 24 % | 2 % / 1 % |
| 10 000 | -10 % | 4 % / 48 % | 1 % / 2 % |
| 30 000 | +10 % | 64 % / 5 % | 26 % / 0 % |
| 30 000 | aucun | 19 % / 27 % | 1 % / 4 % |
| 30 000 | -10 % | 3 % / 66 % | 0 % / 22 % |
| 100 000 | +10 % | 88 % / 5 % | 56 % / 0 % |
| 100 000 | aucun | 16 % / 28 % | 2 % / 5 % |
| 100 000 | -10 % | 0 % / 95 % | 0 % / 59 % |

Taux de conversion de base : 3 %. 200 tests simulés par ligne et par règle, vérification toutes les heures.
<!-- COMPARISON:END -->

Lecture :

- **Sans effet réel**, la règle d'avant concluait à tort dans 37 à 45 % des tests (faux gagnants plus
  fausses alertes). La règle actuelle : 2,5 à 6,5 %.
- **Avec un vrai effet**, la règle d'avant trouvait plus souvent le gagnant (64 % contre 26 % à 30 000
  visiteurs). Mais ses gagnants n'étaient pas fiables. Exemple, avec une hypothèse à préciser : si un
  tiers des idées testées ont un vrai effet de +10 % et les deux tiers aucun, à 30 000 visiteurs par mois,
  **environ 37 % des « gagnants » de la règle d'avant étaient faux, contre environ 4 % avec la règle
  actuelle** (calcul sur les taux non arrondis : 2/3 × 18,5 % de faux gagnants pour 1/3 × 64 % de vrais,
  contre 2/3 × 0,5 % pour 1/3 × 25,5 %).
- **Le garde-fou** de la règle d'avant arrêtait plus de vraies baisses, mais aussi 24 à 28 % des versions
  sans effet, et 5 à 6 % des versions qui avaient un vrai effet positif.

Avec la règle d'avant, une boutique qui teste des idées sans effet (c'est la majorité des idées testées,
d'après Kohavi et al.) aurait accumulé de faux gagnants déployés et de fausses « leçons » dans la Mémoire.
C'est exactement ce que Solen promet d'éviter (« AI proposes. Reality decides. »).

## La correction

Fichiers : `app/lib/stats.ts` (`evidence`), `app/lib/decision.ts`, tests dans `test/stats.test.ts` et
`test/server.test.ts`.

- **Une preuve toujours valide** : le test séquentiel par rapport de vraisemblance mélangé (mSPRT) de
  Johari, Koomen, Pekelis et Walsh, sur le log du rapport des cotes. Quel que soit le nombre de
  vérifications, la probabilité qu'il rejette « aucune différence » à tort reste sous le seuil choisi.
  Paramètre de mélange : 0,2, le meilleur compromis entre 0,05 et 0,3 en simulation.
- **Gagnant** : les conditions d'avant (95 %, perte attendue, minimums) **et** la preuve au niveau
  correspondant (5 % de faux gagnants au plus par version, divisé par le nombre de versions).
- **Garde-fou** : arrêt dès 200 visiteurs par version quand la preuve montre une baisse (environ 5 % de
  fausses alertes sur toute la durée du test). Même règle pour annuler un déploiement face à son groupe
  témoin, vérifié toutes les heures tant que le déploiement vit.
- **Durées affichées dans l'admin** (« Assez de trafic pour tester ? ») : calculées pour cette règle, plus
  pour un test lu une seule fois. Elles s'allongent d'environ 1,7 à 1,9 fois. Depuis le 19/12/2026, l'écran
  donne deux durées, mesurées sur la commande (tous les visiteurs) et sur l'ajout au panier (visiteurs des
  fiches produit), jamais sous la durée minimum, et les compare à la durée maximum de la boutique : un écart
  de 10 % peut apparaître à temps, seulement un écart de 20 % ou plus, ou aucun des deux (« servez-vous de
  Solen pour voir ce qui convertit »). Code : `testPlan` dans `app/lib/insights.ts`.
- **Fin « trafic insuffisant »** (19/12/2026) : à 28 jours, un test qui n'a pas atteint ses minimums
  s'arrête, l'original reste, et l'admin conseille un changement plus marqué, une page plus visitée ou
  l'ajout au panier comme métrique. Le garde-fou contre une baisse continue de s'appliquer avant.
- Ce que le marchand lit ne change pas : probabilité de battre l'original, intervalle de hausse. La raison
  « il manque : un écart net, qui tient malgré les vérifications toutes les heures » explique qu'un test
  à 96 % ne soit pas encore déclaré gagnant.

## Ce que ça change pour Solen

1. **Le seuil du §12 devient deux seuils.** Pour tester : environ 30 000 visiteurs par mois sur la page
   testée (ajout au panier), 100 000 (commandes). Pour observer : à mesurer avec les pilotes. Ce sont des
   résultats de simulation, à confronter aux premiers vrais tests.
2. **ICP** : le bas de la fourchette de `GTM_STRATEGY.md` (20 000 visiteurs par mois sur la boutique) ne
   peut pas faire de tests A/B qui concluent en 4 semaines. Pour ces boutiques, la valeur de Solen est
   l'observation et le choix de quoi tester, pas le test. À dire clairement dans l'offre.
3. **Produit** :
   - fait : un test qui n'atteint pas ses minimums à 28 jours se termine en « trafic insuffisant » au lieu
     de bloquer la page pendant des mois (dernier tableau) ;
   - fait : « Assez de trafic pour tester ? » affiche la durée sur la commande et sur l'ajout au panier, et
     dit si un test peut conclure avant sa durée maximum ;
   - fait : le formulaire de test affiche la durée estimée de ce test précis (type de page, segment, part du
     trafic, indicateur, nombre de versions), au rythme des 30 derniers jours, et conseille d'élargir le
     segment ou de mesurer l'ajout au panier quand le test ne pourrait pas conclure. Pas d'estimation pour
     les pages autres que fiche produit et toute la boutique, ni avec un filtre pays (`estimateTest`) ;
   - fait : la page d'un test en cours dit, dès le premier jour complet, s'il atteindra ses minimums avant
     sa durée maximum et quel écart (10 %, 20 % ou aucun) peut apparaître à temps ; un test qui finira en
     « trafic insuffisant » est signalé tôt, le marchand peut l'arrêter (`projectTest`) ;
   - proposition (pas faite) : choisir l'ajout au panier comme métrique par défaut sous un certain trafic
     (l'admin montre les deux durées, sans présélectionner) ;
   - proposition (pas faite) : pousser les recettes qui visent de gros effets ; les petits ajustements
     ne se mesurent pas.
4. **Communication** : ne jamais promettre de test concluant sous ces seuils. Un test qui dit « pas
   encore » est un bon résultat ; un faux gagnant détruit la confiance.

## Refaire les calculs

```
cd shopify-app
npx vite-node scripts/run-simulation.ts -- --rule v2 --runs 400 --horizon 28 --out v2-grid.json
npx vite-node scripts/run-simulation.ts -- --rule v1 --cells comparison --horizon 28 --runs 200 --out cmp-v1.json
npx vite-node scripts/run-simulation.ts -- --rule v2 --cells comparison --horizon 28 --runs 200 --out cmp-v2.json
node scripts/simulation-tables.mjs v2-grid.json cmp-v1.json cmp-v2.json
```

Option `--shard i/n` (ou `--from` et `--to`) pour répartir sur plusieurs processus. La règle d'avant est
lente à simuler (environ 1 s par test). Les résultats utilisés ici sont dans `docs/data/traffic-threshold/`
(mêmes graines, donc mêmes chiffres si on relance).

## Sources

- Johari, Koomen, Pekelis, Walsh, « Always Valid Inference: Continuous Monitoring of A/B Tests »,
  *Operations Research* 70(3), 2022, p. 1806-1821. Prépublication : [arXiv 1512.04922](https://arxiv.org/abs/1512.04922).
- Deng, Lu, Chen, « Continuous Monitoring of A/B Tests without Pain: Optional Stopping in Bayesian
  Testing », IEEE DSAA 2016. [arXiv 1602.05549](https://arxiv.org/abs/1602.05549).
- Kohavi, Deng, Vermeer, « A/B Testing Intuition Busters: Common Misunderstandings in Online Controlled
  Experiments », KDD 2022 ([page des auteurs](https://exp-platform.com/abtestingintuitionbusters/)) :
  faible puissance, risque de faux positif, « winner's curse ».
- Larsen, Stallrich, Sengupta, Deng, Kohavi, Stevens, « Statistical Challenges in Online Controlled
  Experiments: A Review of A/B Testing Methodology », *The American Statistician* 78(2), 2024.
  [arXiv 2212.11366](https://arxiv.org/abs/2212.11366).
- Spotify Engineering, « Why Spotify Is Not Using Bayesian A/B Testing », septembre 2026
  ([lien](https://engineering.atspotify.com/2026/9/why-spotify-is-not-using-bayesian-a-b-testing/)) :
  le contrôle des fausses alertes sous regards répétés passe par un arrêt sur facteur de Bayes. (À lire :
  seul un résumé a été consulté.)
- Taux de conversion Shopify : Littledata, cité par des sources secondaires
  ([exemple](https://redstagfulfillment.com/average-conversion-rate-for-shopify-stores/)). À vérifier à la
  source avant de les citer en public.
