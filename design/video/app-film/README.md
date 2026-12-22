# Film de présentation de l'app Solen (30,7 s, 16:9)

Film en motion design de l'app Shopify, avec musique et bruitages. Deux langues : français (posts X) et
anglais (Instagram, TikTok, App Store).

| Temps | Ce qu'on voit | Ce que ça dit |
|---|---|---|
| 0 à 3,6 s | Un vase en 3D, puis la page produit | Où décrochent vos visiteurs ? |
| 3,6 à 9,1 s | Le parcours par appareil, la fuite sur mobile | Voyez ce qui convertit |
| 9,1 à 15,4 s | La version B, les garde-fous, « Lancer » | Testez sur les bons visiteurs |
| 15,4 à 22 s | 1 800 visiteurs, 14 jours, la preuve qui monte | La preuve avant le verdict |
| 22 à 25 s | La version B gagne tout le trafic, sauf le groupe témoin | Déployé à tous |
| 25 à 26,9 s | Les pages gagnantes s'envolent | Gardez ce qui gagne |
| 26,9 à 30,7 s | Logo, signature, withsolen.com | |

## Ce qui est vrai, ce qui est fictif

- **Fictif, et écrit à l'écran** : la boutique, le vase, les visiteurs, les taux.
- **Vrai** : les libellés de l'app quand ils existent (parfois raccourcis), les réglages par défaut (7 jours et 400
  visiteurs par version au moins, environ 5 % de groupe témoin), les garde-fous.
- Les données fictives passent par le vrai code de l'app (`demo-data.ts`) : la fuite affichée est celle
  que trouve `findLeaks()`, et le gagnant apparaît quand `decide()` le déclare, au jour 14.
- **Simplifié** : l'app n'a pas de jauge « Niveau de preuve ». La jauge du film montre la preuve
  statistique que `decide()` exige pour déclarer un gagnant ; l'app l'écrit en texte.
- Pas de mot « IA » (l'app Shopify n'en contient pas), pas de promesse de résultat, pas d'avis client.

Si une règle de l'app change (durée minimum, visiteurs, garde-fous), mettre le film à jour.

## Refaire le film

```bash
# depuis ce dossier
python3 score.py                                   # musique (NumPy, SciPy) -> assets/mix.wav
python3 build.py --out film.html                   # film jouable dans un navigateur
python3 build.py --out film-en.html --copy en.json # version anglaise
node render.mjs film.html stills apercus 1280 2 2,8,14,21.8,26,30   # images de contrôle
node render.mjs film.html film solen-app-fr.mp4 1920 60 4           # MP4 (Playwright, FFmpeg)
```

- Textes : `assets/brief.json` (français), `en.json` (anglais).
- Données : `cd ../../../shopify-app && npx vite-node ../design/video/app-film/demo-data.ts`.
- Musique à 125 BPM : un temps dure 0,48 s. Si une scène bouge, bouger aussi ses sons dans `score.py`.

## Crédits

Base technique : exemple « Atlas Motion » (outils de dessin, passage du bouton au premier point, voix de
synthèse musicale). Scènes, objets, textes, données et arrangement : Solen. Aucun élément de Stripe.
Three.js : licence MIT. Inter Tight, Archivo, JetBrains Mono : SIL Open Font License. Textes complets dans
`licenses/`, à garder avec les fichiers.
