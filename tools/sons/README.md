# Banc d'écoute

Le son est fabriqué par du code : ici on le grave et on le mesure, sans rien écouter.

- `node tools/sons/graver.mjs <dossier> [noms…]` : grave des recettes (`choc_*` : toutes celles qui commencent ainsi), écrit un `.wav`, un spectrogramme `.png`, et donne attaque, queue, niveau et bandes. Sans nom : seulement la durée et la mémoire de toute la forge.
- `node tools/sons/ecouter.mjs ouvre <port> <jeu construit>` : garde un navigateur caché ouvert sur un jeu construit en mode développement (`vite build --mode development --base=./`, avec `NODE_ENV=development`).
- `node tools/sons/ecouter.mjs <port> <dossier> [scènes…]` : joue des scènes du vrai jeu (`partie.js`) et enregistre tout ce qui sort des enceintes. `MUSIQUE=0` ou `BRUITS=0` pour n'entendre que l'autre, `LONG=12` pour écourter, `SUFFIXE=_x` pour ranger à part.

`ecouter.mjs` a besoin de l'image `mcr.microsoft.com/playwright`. Le hasard est semé : la même scène avant et après une modification se compare.
