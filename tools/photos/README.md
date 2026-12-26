# Le studio photo

Il met le jeu dans des scènes toujours pareilles et rend l'image exacte. C'est comme ça qu'on compare un avant et un après.

- `poste.sh <n> [dossier du projet]` : démarre le poste n° n (0 à 9). Un serveur Vite ici (port 520n), un navigateur sur la machine à carte graphique (port 960n). Le tunnel SSH entre les deux doit être ouvert.
- `photo.sh <n> <dossier de sortie> <scène…>` : prend les photos. `FRAIS=1` recharge la page, il le faut après chaque changement de code. `L`, `H` : taille de l'image. `Q=basse|moyenne|haute` : qualité.
- `planche.py <sortie.jpg> <colonnes> <image…>` : réunit des photos sur une planche, avec leurs noms.
- `dire.mjs <port 960n> "<code>"` : lance un bout de JavaScript dans la page. `window.jeu` et `window.studio` y donnent accès à tout.
- `plateau.js` : la mise en scène commune. `scenes/*.js` : les scènes, une famille par fichier. On en ajoute une en une ligne : `scenes.nom = () => { party([...]); … eye(cible, recul, angle, hauteur, focale); }`.
- `ecran.sh <poste> <dossier> <scènes…>` : la même chose AVEC l'interface du jeu (`ecran-scenes.js`). `L=844 H=390 DOIGT=1` pour un téléphone, `Q=basse`, `FRAIS=1` pour recharger. `boxe`, `arme`, `lourd`, `ilarme`, `garde`, `ilgarde`, `casse`, `aborde` montrent chaque moment du corps à corps ; avec `_vu` au bout, la même chose de profil, sans l'interface. `gestes` : la barre avec tous les gestes. `detruit`, `revenu` : le choix de la pièce, puis le retour. `coutbras` : ce que les bras coûtent à dessiner. `promesses` compare le dégât annoncé, le dégât affiché et la coque perdue. Trois ou quatre scènes par lot : au-delà, l'onglet manque de mémoire.

Une photo prend 3 à 5 secondes, le chargement du jeu environ 20.

## La direction : du vrai, pas du dessin animé

Le jeu doit ressembler à une photo de plateau d'un film dans le désert : une vraie épave filmée au 35 mm, pas une maquette peinte.

1. **La lumière fait le relief.** Un soleil bas et franc, des ombres nettes et froides, un ciel qu'on lit. Pas de voile brun uniforme.
2. **Des couleurs de matière, jamais de pot de peinture.** Albédos mesurés : sable 0,30 à 0,45, rouille 0,08 à 0,20, acier gras 0,04 à 0,10, vieille peinture passée. Aucune teinte pure. La couleur d'équipe se voit, mais comme une peinture passée, écaillée, poussiéreuse.
3. **L'usure a une cause.** La rouille coule sous les boulons et les soudures, la peinture part sur les arêtes et là où l'on marche, la poussière se pose sur le dessus, la graisse autour des axes, la suie près des cheminées. Pas de taches au hasard comme un camouflage.
4. **Des échelles justes et du détail fin.** Tôles d'un ou deux centimètres, bords roulés, chanfreins qui accrochent la lumière, rivets petits et nombreux, câbles fins. Un gros cube ou un gros cylindre lisse trahit le jouet.
5. **Du poids.** Tout ce qui touche le sable s'y enfonce ; tout ce qui pèse est tenu par quelque chose ; tôles pliées, tordues, déchirées, jamais juste posées.
6. **Des gens vrais.** Proportions d'adultes, tissus lourds et sales, visages cachés ou creusés ; ni grosse tête, ni gants de souris, ni couleurs vives.

Ce qui ne bouge pas : l'esprit du jeu (fonte, laiton, ferraille, Mortal Engines ; ni mignon ni technologique), la lisibilité à la distance où l'on joue, les silhouettes qui disent qui est qui, et la fluidité.
