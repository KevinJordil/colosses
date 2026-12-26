# Simulations

Des robots jouent des parties entières, sans image, dans plusieurs navigateurs cachés. Sert à régler l'équilibre et à trouver les plantages. Sous Windows : Edge, Node et Python. Sous Linux : Docker et Python, rien d'autre (`CPUS=4 MEM=8g bash run.sh …` fixe ce que les navigateurs peuvent prendre).

Depuis la racine du projet (bash) :

```bash
# 1. Une copie du jeu. Le mode development est obligatoire : il donne accès à window.jeu.
NODE_ENV=development npx vite build --mode development --minify false --base=./ --outDir tools/simulations/jeu-1
cd tools/simulations
# 2. Les parties : fichier, graine, duels par paire, puis joueurs x nombre x minutes x v (voie imposée), l (libre)
#    ou m (voie imposée, et quelqu'un au hasard est détruit à 40 % de la partie : ce que coûte une mort).
python jobs.py lot1.json 1 0 2x20x15xv 3x20x15xv 4x20x15xv
cp tables.json jeu-1/
# 3. On joue : copie, parties, résultats, port, nombre de fenêtres (8 à 10 sur 16 fils).
bash run.sh jeu-1 lot1.json lot1.jsonl 5470 8
# 4. On lit.
python lire.py lot1.jsonl         # voies, bases, duels
python lire_morts.py lot1.jsonl   # ce que coûte une mort, et qui en revient
python lire_versions.py lot.jsonl # deux versions des règles sur les mêmes parties ; un duel sans destruction ni machine à genoux est jugé sur son dernier abordage
python lire_kites.py lot1.jsonl   # un tireur qui harcèle de loin (jobs.kites)
```

- **Comparer deux réglages sans refaire le jeu.** `jobs.tuned(parties, avant={…}, apres={})` donne chaque partie dans chaque version, avec la même graine. Un réglage s'écrit par son chemin dans `jeu.rules` (src/main.ts) : `{'LOSS.shed': [0.1, 0.18, 0.24], 'PATHS.ogre.tiers.0.boost.hull': 0}`.
- **Relancer la même commande reprend où elle en était** : les parties déjà dans le fichier de résultats ne sont pas rejouées.
- Rien n'est dessiné, et ce qui ne sert qu'aux yeux est coupé (`mute` dans run.js). Une nouvelle règle qui passerait par là serait faussée.
- Compter une quarantaine de parties à cinq de 15 minutes en un quart d'heure, avec dix fenêtres.
- **Comparer le nombre de parties lues au nombre demandé.** Un onglet qui plante ne rend rien : la partie manque, sans message d'erreur.
- Ne pas lancer pendant que quelqu'un joue sur le même PC.
- Les robots disent si c'est équilibré, pas si c'est amusant.

## Les abordages seuls

`abordages.sh` rejoue le même abordage des dizaines de fois, sans attendre qu'une partie en amène un. Il sert à régler `src/boarding/tuning.ts`. Il lui faut Docker, et une copie du jeu servie quelque part, construite en mode development comme plus haut.

```bash
# adresse du jeu, fichier de résultats, durée en secondes, nombre de fenêtres, cas à jouer
bash tools/simulations/abordages.sh http://127.0.0.1:5290/ abordages.jsonl 400 4 '[{"nom":"2 contre 3","sizes":[2,3]}]'
```

- Chaque ligne du tableau donne : combien d'abordages, la part gagnée par celui qui attaque, la durée, et comment ça s'est fini (moral, vanne, temps).
- Avec une douzaine d'abordages par cas, le hasard pèse encore une quinzaine de points : en jouer trente avant de trancher.
- Les deux capitaines sont des robots. Un joueur qui vise bien et tourne bien son volant fait mieux.

## Deux joueurs en ligne

`a_deux.sh` lance le vrai serveur et deux navigateurs : un salon, une partie, puis un abordage. Il compare ce que voient les deux écrans et signale les erreurs. À lancer avant chaque mise en ligne.

`chiffres.mjs <port du navigateur> <adresse du jeu> 30` fait se battre trois joueurs en ligne et compare, pour chacun, les dégâts affichés à la vie vraiment perdue. Les deux doivent être égaux, à un ou deux points près. À lancer dès qu'on touche aux dégâts ou au blindage.

`cartes.sh` vérifie, avec une vraie souris, qu'on peut cliquer une carte (`poste`) et la pièce à sauver après une destruction (`mort`). À lancer dès qu'on touche à la souris (`src/mouse.ts`).

```bash
# dossier du jeu construit en mode development, durée de jeu en secondes
bash tools/simulations/a_deux.sh /tmp/copie 40
```
