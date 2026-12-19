# X, janvier 2027 : recruter les boutiques pilotes

> Brouillon du 18/12/2026. Rien n'est programmé ni publié. Suite de [`X_NOV_DEC_2026.md`](X_NOV_DEC_2026.md)
> (même format, mêmes règles : `design/social/RULES.md`, français, tutoiement, sans tiret long, sans
> emoji, pas de chiffre inventé). Objectif : 3 boutiques pilotes pour l'app Shopify
> ([`PILOTES_SHOPIFY.md`](PILOTES_SHOPIFY.md)), pas des abonnés.
>
> **Ne publie les posts « appel pilote » qu'une fois l'app installée et vérifiée sur ta boutique de
> dev** (`SHOPIFY_LAUNCH.md`, étape 1.4). Les posts « journal » et « stats » peuvent partir avant.
>
> Les chiffres de ces posts sortent de la simulation de [`TRAFFIC_THRESHOLD.md`](TRAFFIC_THRESHOLD.md).
> Ce sont des résultats de simulation sous des hypothèses écrites, pas des données de boutiques :
> les posts le disent.

## Où les placer

Ils remplacent un post C (18h) ou s'ajoutent en D (21h), quelques jours par semaine, à partir du
lundi 4 janvier. Les posts A (friction) et B (idée à piquer) continuent comme avant, avec les frictions
#66 à #70 en réserve.

**Sous chaque post « appel pilote »**, la première réponse :

```
Les critères, l'offre et ce que Solen ne touche jamais sans ton accord : [lien vers la page pilote]
Ou directement 15 min en visio : [lien Cal.com]
```

## Les posts

Comptes de caractères calculés par script (longueur du texte ; X compte les emoji et « € » double, il n'y en a pas).

**1 · Journal · l'app existe** (256/280)
```
L'app Shopify de Solen est construite.

Elle mesure ce qui convertit par segment, propose un test quand un segment décroche, et ne lance rien sans ton clic.

Prochaine étape : 3 boutiques pilotes. Cette semaine, qui je cherche et pourquoi le trafic compte.
```

**2 · Stats · combien de visiteurs pour qu'un test conclue** (867 caractères, X Premium)
```
Combien de visiteurs faut-il pour qu'un test A/B conclue en 4 semaines ?

J'ai simulé 40 000 tests avec la règle de décision de Solen, vérifiée toutes les heures.

Avec 30 000 visiteurs par mois sur la page testée et 7 % d'ajout au panier :
- une vraie hausse de 20 % est trouvée dans 93 % des cas, en 10 jours environ ;
- une hausse de 10 %, dans 43 % des cas seulement.

Mesuré sur les commandes (2 à 3 %), il faut plutôt 100 000 visiteurs par mois pour la même hausse de 20 %.

En dessous, un test A/B ne conclut presque jamais en 4 semaines. Ce n'est pas un défaut de l'outil : c'est la quantité d'information dans ton trafic.

Ce que tu peux faire avec moins : tester des changements qui visent gros, mesurer l'ajout au panier plutôt que la commande, et observer par segment avant de tester.

Simulation, hypothèses écrites dans le doc. Abonne-toi pour la suite.
```

**3 · Journal · les faux gagnants** (684 caractères, X Premium)
```
J'ai trouvé un problème dans mon propre moteur de tests. Je préfère le raconter.

Solen vérifie chaque test toutes les heures. La règle disait : gagnant dès 95 % de chance de battre l'original.

En simulation, sur des changements qui ne font rien du tout, cette règle trouvait un « gagnant » ou une « baisse » dans 37 à 45 % des tests. À force de regarder, 95 % finit par passer par hasard.

J'ai ajouté une preuve qui tient même quand on regarde toutes les heures (le mSPRT, Johari et al., 2022). Sur les mêmes tests : 2,5 à 6,5 %.

Le prix : il faut plus de visiteurs pour conclure. Je préfère un test qui dit « pas encore » à un gagnant qui n'existe pas.

Abonne-toi pour la suite.
```

**4 · Opinion · regarder n'est pas le problème** (266/280)
```
Regarder ton test A/B tous les jours, ce n'est pas grave.

Décider dès qu'il passe 95 %, si. Le chiffre monte et descend, et il finit par passer 95 % par hasard.

Soit tu fixes la durée avant de commencer, soit tu utilises une règle faite pour être regardée souvent.
```

**5 · Question** (134/280)
```
Tu as déjà arrêté un test parce qu'il « gagnait » au bout de 3 jours ?

Et une fois appliqué à tout le site, le gain était encore là ?
```

**6 · Opinion · le test sans écart** (168/280)
```
Un test qui finit sans écart n'est pas un échec.

Tu viens d'apprendre que ce détail ne compte pas pour tes clients. Tu peux arrêter d'en débattre et passer au suivant.
```

**7 · Journal · ce que Solen ne touche pas** (278/280)
```
Ce que Solen ne fait jamais sans ton accord explicite, quel que soit le niveau d'autonomie : toucher à un prix, une promo, le paiement, une mention légale, ou masquer le chemin vers l'achat.

Un bouton retire tous les changements d'un coup. L'autonomie se gagne test après test.
```

**8 · Appel pilote** (276/280) (après l'étape 1.4)
```
Je cherche 3 boutiques Shopify pour piloter Solen, gratuitement, 6 semaines.

Il te faut :
- un thème Online Store 2.0
- environ 30 000 visiteurs par mois sur tes fiches produit
- 20 min par semaine

Je l'installe avec toi. Rien n'est lancé sans ton clic.

Réponds « pilote ».
```

**9 · Appel pilote, relance** (245/280) (une semaine après, s'il reste des places)
```
Il reste [2] places de pilote pour Solen.

Boutique Shopify, environ 30 000 visiteurs par mois sur les fiches produit, envie de savoir ce qui convertit vraiment chez toi avant de changer quoi que ce soit pour tout le monde ?

Réponds « pilote ».
```

**10 · Journal · trafic insuffisant** (278/280) (une fois la version du 19/12/2026 déployée)
```
Nouveau dans Solen : un test sans assez de visiteurs s'arrête à 28 jours, résultat « trafic insuffisant ». L'original reste.

Avant, il restait ouvert des mois et bloquait la page.

Et dès que tu écris un test, l'app te dit combien de jours il lui faudrait avec ton trafic réel.
```

**11 · Conseil · mesurer l'ajout au panier** (271/280)
```
Pas assez de commandes pour qu'un test A/B conclue ? Mesure l'ajout au panier.

Sur une fiche produit, il arrive bien plus souvent que la commande : le test conclut plus vite.

La limite : un ajout au panier n'est pas une vente. Garde un œil sur les commandes après coup.
```

## Avant de publier

- [ ] Les chiffres des posts 2 et 3 sont recopiés de `TRAFFIC_THRESHOLD.md`. Si la simulation est
      refaite, les recopier à nouveau.
- [ ] Post 3 : ne le publier que si le changement de règle est fusionné dans la version déployée.
- [ ] Post 10 : idem pour la fin « trafic insuffisant » et l'estimation de durée dans le formulaire.
- [ ] Posts 8 et 9 : l'app est installée et vérifiée sur la boutique de dev, la page pilote existe.
- [ ] Recompter les caractères après remplacement (limite 280 hors X Premium).
