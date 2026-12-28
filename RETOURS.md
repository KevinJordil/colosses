# Retours de partie

## Pour reprendre le travail ailleurs

- **Prendre la branche `main`** : c'est la version la plus récente, celle qui est en ligne. `npm install`, puis `npm run dev`.
- **Lire dans l'ordre** : `CONCEPT.md`, `DECISIONS.md`, puis ce fichier.
- **D'abord proposer des idées et choisir ensemble**, ensuite coder. C'est la demande la plus récente.
- **Noter chaque choix** dans `DECISIONS.md`, avant la ligne « Remplacées ». Si un choix contredit un ancien, l'écrire : « Je refais un choix ».
- **Style** : vieille machine de fonte et de laiton, esprit Mortal Engines. Jamais mignon, enfantin ni trop technologique. La machine peut être absurde, le jeu doit rester clair.
- **Joueurs** : en français, mots simples, clavier suisse QWERTZ. Surtout des parties à 2, 3 ou 4.
- **Équilibre** : `tools/simulations/README.md` explique comment faire jouer les robots.

## Où on en est (26 décembre 2026)

Tout ce qui suit est codé et vérifié sur des photos et des parties de robots. **Personne ne l'a encore joué pour de vrai.**

| Point | État |
|---|---|
| Graphismes réalistes (demande de ce jour) | Fait : sable, roche, tempête, machines, pièces, géants, bâtiments, personnages, abordages, écrans |
| 1. Revenir après une mort | Refait (C259 à C261) : une taille en dessous, avec une partie de ses pièces, et une vengeance. Le vainqueur garde l'avantage. Réglages : `REVANCHE` dans `src/revanche.ts` |
| 2. Ogre contre Bolide | Le Bolide ne tue plus de loin (C236). L'Ogre reste faible contre l'Arsenal et la Ville |
| 3. Abordage | Volant de vanne, dernier carré, équilibre, musique (C201 à C204, C217, C229) |
| 4. Comprendre les cartes | Fait : gain et perte écrits sur chaque carte (C238) |
| 4 bis. Comprendre les dégâts | Fait : le coup est annoncé avant, en part de vie (C221 à C223) |
| 5. Bruit et ambiance | Fait et mesuré (C226 à C229), **jamais écouté par quelqu'un** |
| Fluidité | Aussi rapide que l'ancienne version sur la machine d'essai, et plus rapide en qualité basse (C242 à C245). Pas essayé sur un petit PC |
| Souris prise, machine qui continue au poste de tir | Fait (C246 à C248), essayé avec une vraie souris et un vrai clavier simulés |
| Combat entre machines, refait jusqu'à l'abordage | Fait (C254 à C258) : trois plaques à casser, trois gestes, une consigne à la fois. Refait depuis : voir la charge |
| Une touche par geste | Fait (C252) : Maj sprint, Espace saut, X plongée |
| Souris au classement | Fait (C253), essayé en finissant au volant, au poste de tir et en plein abordage |
| Mécanique et terre (passe de ChatGPT) | Intégré (C262 à C268) : le sable traverse la machine, le grappin mord la tôle, les géants laissent des décombres. Détail dans `RAPPORT-GRAPHISMES.md` |
| Comprendre l'abordage | Fait : étapes, repère, fiche (C250, C251) |
| Écran trop plein | Refait (C269, C270) : une seule vie adverse en haut, les commandes seulement quand elles servent |
| Dégâts affichés | Fait (C271) : la vie vraiment perdue, vérifiée en ligne à trois |
| Savoir quoi faire | Fait (C272, C273) : une consigne avec sa touche, et un rappel pour recruter |
| Ennemis et alliés à l'abordage | Fait (C274) : rouge et bleu, toujours |
| Tempête pendant un combat | Fait (C275, C276) : elle épargne ceux qui s'abordent |
| Fin d'abordage, murs, cartes, tuto | Fait (C277 à C282) : plus court partout, et les murs arrêtent tout le monde |
| Combat entre machines | Fait (C283 à C288) : on charge, on clique pile au contact, on pare |

**À sentir en jouant** : la vitesse de rattrapage (huit fois), la ferraille double, la force de la Ville en duel, le volume des chocs et des voix. Et aussi : la vitesse de la souris (réglable dans le menu), la force des coups (`FIST` dans `src/combat/fists.ts`), la solidité du blindage (`SPLIT` dans `src/combat/armour.ts`), et si l'on comprend l'abordage sans explication.

## 26 décembre 2026, retours suivants

- Clic droit pour le poste de tir, F pour le harpon, et le recul de la caméra gardé. Fait (C277, C278).
- On passait à travers les murs pendant l'abordage. Fait (C279).
- La fin n'était pas claire (compris comme la fin de l'abordage, pas le classement). Fait (C280).
- Trop de texte sur les cartes. Fait (C281). Le tuto trop long. Fait (C282).
- **Le combat est mou, brouillon, on est l'un sur l'autre.** Il doit être drôle, bruyant, impressionnant : « waouh, là j'ai fait plein de dégâts ».

### Le combat : ce qu'on a mesuré
- Un coup enlève entre 0,3 % et 3 % de la vie tant que le blindage tient. C'est pour ça qu'on ne sent rien.
- Un coup ne repousse presque pas : 3 mètres d'écart avant, 4 au plus après. Les machines restent collées.
- L'image qui se fige à l'impact n'existe qu'en solo. Avec des amis, il n'y en a jamais.

### Le combat : la proposition (rien n'est codé)
- **A. La charge (conseillée).** On prend de l'élan, on percute, les deux machines sont projetées, on fait demi-tour et on recommence. Six à huit gros chocs par duel au lieu de dizaines de petits coups, chacun autour de 10 à 25 % de la vie selon l'élan et l'endroit touché. Un duel dure toujours environ une minute.
- **B. La boxe.** On reste au contact, mais chaque coup est lent, énorme, et se pare au bon moment.
- **C. Les mêmes règles, avec plus d'effets.** Le plus rapide à faire, mais on reste l'un sur l'autre.
- Réponse : « je sais pas trop », il veut du fun, cliquer, et voir plutôt que lire. **Une démo jouable : `idees/combat.html`** (A et B réunis, un seul bouton : tenir pour monter en vapeur, lâcher pour foncer, cliquer à l'impact ; puis parer sa charge). Un bouton montre le combat d'aujourd'hui pour comparer. En pilotage automatique, un duel y prend 4 charges et 20 s si tous les clics sont justes, 10 charges et 1 min si aucun ne l'est.
- Dans les trois cas, à chaque gros coup : l'image se fige un instant chez chacun (l'image seulement, donc aussi en ligne), une plaque s'envole, une pluie de ferraille, un vrai fracas, la tôle qui reste enfoncée, un gros chiffre.

## 26 décembre 2026, après une partie à plusieurs

Verdict : « On arrive sur un truc assez fun », « on est dans la bonne direction ». Ce qui manque, c'est le retour d'information.

- L'écran est beaucoup trop plein, avec des informations de tous les côtés. Il faut le nettoyer.
- Pas fan d'un mode combat qui se déclenche tout seul.
- Au début, si on n'a recruté personne, il faut que ça clignote.
- À l'abordage, on ne sait pas qui est ennemi et qui est allié.
- Quand la tempête arrive pendant un combat, les deux meurent sans rien pouvoir faire.
- À plusieurs, on tape « −30 %, −30 %, −30 % » et l'autre a encore plein de vie.
- Idée : une petite aide qui dit la bonne touche au bon moment, sans que ça devienne le cœur du jeu.

**À sentir en jouant** : la consigne aide-t-elle, ou parle-t-elle trop ? Quatre fois, est-ce le bon moment pour se taire (`LEARNED` dans `src/combat/cue.ts`) ? Dix secondes pour sortir de la tempête, est-ce assez (`SPARE` dans `src/match/rules.ts`) ?

## 26 décembre 2026, version 2, en 1 contre 1 avec un ami

Verdict : c'est mieux, l'idée de l'abordage est bonne, les voies aussi. Il faut équilibrer.
Ce qui suit est la liste d'origine, gardée telle quelle.

### 1. Quand on meurt, on ne revient plus (le plus important)
- Détruit deux fois de suite, « impossible de revenir dans la game ». On perd trop d'un coup.
- Il faut pouvoir rattraper l'autre plus vite. Même un petit vaisseau doit garder une chance.
- Vérifié dans les parties simulées : la première machine détruite gagne quand même 10 fois sur 115 (2 sur 9 à deux joueurs). Les plus faibles meurent aussi en premier, donc tout ne vient pas de la mort.
- Aujourd'hui, mourir coûte 12, 22 ou 30 % du poids selon la taille, la moitié de la soute, et on repart petit.

- **Son idée, à creuser : les cartes aident celui qui est en retard.** Le premier tirage reste du vrai hasard. Ensuite, si un adversaire domine, le jeu penche un peu la chance pour proposer au retardataire des pièces contre lui, là où il est sensible. Celui qui mène n'a pas ce coup de pouce.
- Le but : se marrer. Une fois l'un gagne le combat, une fois l'autre, une fois c'est un abordage. Mourir 12 fois de suite sans pouvoir revenir, ce n'est pas drôle.
- À décider ensemble : est-ce que la carte dit pourquoi elle est proposée (« contre le Bolide de ton ami ») ? Et jusqu'où pencher la chance, pour que bien jouer au début serve encore ?

### 2. Ogre énorme contre Bolide
- L'Ogre était énorme, ne bougeait presque plus et ne tapait pas plus fort. Le Bolide le tuait à distance sans jamais être touché. « Je pouvais rien faire. »
- Deuxième partie : Bolide un peu plus rapide, avec les pièces qui font des dégâts à l'impact, deux morts de suite.
- Dans le code, les trois paliers de l'Ogre ne donnent que de la ferraille et de la portée de grappin, rien pour se battre. Le choix C193 (« l'Ogre le moins bon en duel ») est donc à revoir.
- À vérifier : pourquoi le Bolide fait si mal de loin, alors qu'il doit être fort de près et dans le dos.
- Le 1 contre 1 se finit trop vite. Les réglages ont surtout été mesurés à cinq joueurs.

- **On jouera surtout à 2, 3 ou 4, rarement à 5.** Régler et simuler d'abord sur ces formats-là, et vérifier chaque voie contre chaque autre, Ogre contre Bolide en premier.

### 3. L'abordage
- Bon début, à rendre meilleur et plus équilibré.
- Le gros garde un avantage, mais il doit y avoir un moyen de renverser la balance si on joue mieux.
- Les petits doivent avoir une vraie chance de s'en sortir. Dans les parties simulées, celui qui aborde gagne 86 % du temps, et 91 % s'il a plus de monde.
- Une animation pour ouvrir la vanne, que ce soit plus amusant.
- Améliorer le graphisme des abordages.
- À clarifier : « que les petits robots aient une chance » veut dire les petites machines, l'équipage, ou les adversaires robots ?

- La vue à la première personne pendant l'abordage est à améliorer aussi, et le son compte beaucoup : une musique spéciale pour l'abordage.

### 4. Comprendre ce qu'on prend
- Les voies, c'est bien, mais il faut mieux expliquer les pièces.
- Exemple : la grande roue. Est-ce qu'on va plus vite, moins vite ? La carte ne le dit pas.
- Dire clairement ce qu'on gagne et ce qu'on perd.

### 4 bis. Comprendre les dégâts en direct
- Avant et pendant l'action, sentir ce qui va se passer : ce que je fais si je fonce dedans, si je tape contre ses parois, si je tire.
- Les petits chiffres existent déjà, mais on ne sait pas ce qu'ils représentent par rapport à la vie de l'autre.
- La vie : on ne sait pas vraiment où elle est, « tout en haut ». À rendre évidente.

### 5. Le bruit et l'ambiance
- Ajouter des bruitages quand on se fonce dedans : que le choc se sente, que ça explose, que ce soit fun et immersif.
- À écouter d'abord : ce que le jeu joue déjà pour les chocs et les explosions, et pourquoi ça ne se remarque pas.
- Lancer des agents exprès pour ça : musique, ambiance, bruits des machines, tirs, chocs. Prendre le temps de réfléchir avant de fabriquer. But : l'immersion.
- Garder en tête : le son de base était « beaucoup trop fort ». Il faut du poids et du relief, pas juste plus de volume.

### Reste technique
- L'onglet qui a planté pendant la partie : sans doute le PC, trop chargé. **Ne pas chercher plus loin** (sa demande).
- Le calcul de chemin des mécanos avait quand même un défaut, trouvé dans les simulations : quatre parties simulées ont planté par manque de mémoire. Corrigé dans `src/crew/footing.ts`, sans preuve que c'était bien la cause.
- Pas testé : Firefox, et une partie en ligne à plus de deux.

## 27 décembre 2026 : l'abordage

- Les combats : « beaucoup mieux », avec parer et taper.
- L'abordage reste « ultra brouillon » : on ne comprend pas, tout le monde est perdu. Il veut quelque chose de plus simple, dans l'esprit des nouveaux combats : un poste de tir, on tire, et des abordeurs qui se battent.
- Ceux qui prennent la voie Ville gagnent forcément tous les abordages. Le nombre doit rester un avantage, mais bien jouer doit pouvoir retourner la situation.
- Première proposition (un poste sur le pont, un revolver) : pas l’idée. Il veut une vue fixe d’en haut, « comme sur un balcon », les soldats qui se battent en bas, une grosse sulfateuse, un grappin pour faire autre chose que tuer, et un geste simple au bon moment. Plus fun, plus grossier.
- Deuxième proposition : le système plaît. Mais les unités sont trop voyantes, trop dessin animé (« peut-être mettre des races différentes »), et le lieu est à repenser entièrement.
- **Proposition jouable : `idees/abordage.html`.** Clic tenu : la sulfateuse, qui surchauffe. Clic droit : le grappin, sur le costaud, un tonneau ou la sulfateuse d’en face ; on reclique quand le cercle touche l’anneau. Même geste pour couper le grappin adverse.
- **Deux peuples, plus aucun halo.** Les Suies : trapus, noirs, casque rond, un foyer rouge dans le dos. Les Haubans : longs cirés vert-de-gris, casque d’émail à aileron, suroît. Pas de capuche pointue ni de chapeau conique : l’image évoque autre chose.
- **Le lieu** : un disque de fer entre les deux machines, un trait de laiton au milieu, trois marches en arc, et la porte rougeoyante d’en face à atteindre.
- Même foule des deux côtés ; être nombreux fait seulement revenir plus vite. En simulation (1500 abordages par cas) : 14 contre 4 donne 67 % aux 14 à niveau égal, 89 % aux 4 s’ils jouent bien mieux. Environ 45 secondes.
- Rien n’est dans le jeu : c’est une démo. L’arène, les tenues et la règle sont dans `idees/abordage-sources/`.
- **Retour sur cette démo.** Bonne idée, on garde. Mais les graphismes font « éclaté », « dessins d’enfants » : il les veut plus réalistes, avec une meilleure plateforme et une meilleure qualité finale. Plus simple aussi. Et surtout un **retour d’information vraiment clair** : le grappin doit se voir sur le côté, on doit savoir quand on peut le tirer ou non, et il doit remonter gentiment.
- **Réponse : l’abordage refait en vraie 3D dans le moteur du jeu**, à part : page `abordage.html`, code dans `src/abordage/`. L’abordage actuel du jeu ne change pas tant que ce n’est pas validé.
- Plus simple : le grappin ne sert plus qu’à une chose, arracher le costaud. Plus de tir sur la sulfateuse d’en face, plus de grappin à couper.
- **Le grappin dit son état sans un mot** : crochet en haut et lampe allumée, il est prêt ; il part, le berceau est vide ; il pend sous le balcon et remonte, on attend. L’étiquette dit « Prêt », « Clic droit » quand un costaud est là, « Il remonte » sinon.
- On vise les hommes là où on les voit. Quand on se bat à ma porte, la vue plonge un peu pour que l’arme ne cache personne.
- En simulation (800 par cas) : 49 % à forces égales, 45 s ; 4 contre 14 : 43 % pour les 4. Deux très bons joueurs : 80 s.
- Pas encore vérifié : le son à l’oreille, un vrai téléphone, un petit PC. Pas encore de multijoueur dans cette page.
- **Retour sur la 3D.** Graphismes mieux, « c’est plus clair de ce qui se passe », globalement c’est ça. À pousser : la sulfateuse plus près, comme dans un FPS, qui prend une bonne partie de l’écran ; le grappin juste à côté d’elle, qui part de là et revient en traînant par terre ; tout l’écran qui vibre quand on tire ; la surchauffe avec les tuyaux rouges.
- **Réponse** : la sulfateuse au premier plan à gauche, le lance-grappin à droite (comme le clic qui le commande), la mêlée visible entre les deux. Le crochet retombe, racle le plancher avec étincelles et bruit, puis rentre dans son tube : c’est la recharge. L’étiquette dit « Il revient ». L’écran et l’affichage tremblent, plus fort quand ça chauffe ; la visée, elle, ne tremble pas. Tubes et tuyaux virent au rouge, la vapeur sort quand c’est bloqué. Si l’ordinateur demande moins d’animations, la secousse est réduite.
- La règle n’a pas changé. Un joueur automatique qui vise parfaitement gagne en 12 à 20 s contre le robot de la page : il est peut-être trop facile, à voir en jouant.
- **Retour sur la sulfateuse.** « Globalement on y est ». À pousser encore : une arme immense, tout près, fixée comme si on la tenait, avec deux énormes mains dessus, légèrement Mad Max.
- **Réponse** : elle est tenue devant soi et suit le regard. Deux gros gants cloutés, tubes en couronne de scie, chaîne, pointes, trompes de laiton, six échappements. Le lance-grappin est monté sur le côté.
- **Sans équipage** : il veut qu’il se passe quelque chose et que ça dure un peu. **Proposition jouable dans la page, à valider** : seul, on tient sa porte 40 secondes face aux vagues ; quand la place est vide, la porte se répare. Si c’est l’autre qui est seul, on doit enfoncer sa porte avant la fin, et on peut aussi tirer dessus. Personne des deux côtés : duel de sulfateuses, porte contre porte.
- **La zone** : aborder à la limite de la tempête tuait les deux après. Corrigé dans le vrai jeu, voir C291. Son idée des machines qui roulent vers le centre pendant l’abordage reste à faire avec le nouvel abordage : dans l’actuel, elles traverseraient les dunes et les ruines.
- **Retour sur les mains et le rendu.** Des mains à la Doom Eternal : massives, on se sent solide. Et améliorer la sulfateuse, les petits détails, la fumée, le feu et les explosions.
- **Réponse** : deux gantelets de fonte noire sur du cuir, une plaque par phalange, quatre grosses jointures, plaque boulonnée sur le dos, vérins à l’avant-bras. La sulfateuse gagne un réservoir de cuivre, des durites, des ressorts, des nervures, et ses ailettes rougissent. Vraie flamme de bouche, petites flammes sur les tubes trop chauds. Le tonneau saute en plusieurs temps : éclair, boule de feu, langues au sol, débris en feu, deuxième départ, colonne noire et braises.
- Mesuré en 1920×1080 : 60 images par seconde, explosion comprise.
- **Retour final sur la page d'essai** : « tout est nickel », sauf la jauge du haut et le pointeur, un peu enfantins. Il valide : à mettre dans le jeu, à la place de l'ancien abordage. **Fait**, voir C292 à C301.
- **Du sang et des tas de cadavres** : « légèrement gore, pas full gore, un peu réaliste ». **Fait.**
- Vérifié : 55 tests ; neuf parties de robots sans erreur ; deux joueurs dans un vrai salon, avec coupure de connexion de chaque côté, et un troisième qui regarde ; le tuto en entier ; 60 images par seconde avec quarante corps.
- Pas vérifié : le son à l'oreille, un vrai téléphone, un vrai petit PC, et deux personnes à distance.

## 27 décembre 2026 : la fin de partie

- **Retour** : à la fin on se retrouve à quatre ou cinq, « des gros fights et on comprend rien », puis « paf, ça se finit », sans savoir pourquoi ni avec qui. Trois solutions proposées ; il choisit **« Dernière vie », avec tous les ajouts**.
- **Réponse** : une sirène, puis détruit veut dire éliminé et le dernier debout gagne. Cercle plus large, liste de ceux qui restent, un mot par élimination, dernier coup au ralenti, écran de fin simple. Éliminé, on regarde les autres. Voir C304 à C314. **Fait.**
- Vérifié : 57 tests ; trente-six parties de robots à 2, 3 et 4 sans erreur, dont les réglages ont changé en route ; trois et quatre joueurs dans un vrai salon, avec un retardataire et un hôte qui s'en va ; le tuto ; la taille d'un téléphone.
- La fin dure entre 30 secondes et 3 minutes. À deux, le plus lourd gagne 4 fois sur 8 à taille égale, toujours s'il a une taille d'avance (4 sur 4) : à surveiller en jouant.
- Pas vérifié : la sirène à l'oreille, un vrai téléphone, un vrai petit PC, et deux personnes à distance.

## 28 décembre 2026 : l'image

- **Retour** : il veut des textures procédurales, des cartes de relief et de rugosité, de l'occlusion ambiante, un ciel HDRI, des ombres douces, des réflexions planaires, de la diffusion sous la surface, des particules, un éclairage volumétrique, du flou de mouvement et un étalonnage des couleurs. **Tout est fait**, voir C315 à C322.
- Vérifié : 78 tests ; une partie de robots à quatre dessinée du début à la fin en changeant de qualité et de vue ; le tuto en entier ; quatre joueurs sur un serveur d'essai ; pause, abordage, mort et retour, aussi en taille de téléphone. Aucune erreur.
- Coût pour la carte graphique (RTX 2080 Ti, 1080p) : en Haute, jusqu'à presque deux fois plus qu'avant dans la scène la plus chargée. En Basse et Petit PC, quelques dixièmes de milliseconde.
- Se voit peu : la lumière à travers la peau (de près, à contre-jour), les voiles de sable et l'air qui tremble.
- Pas vérifié : Firefox, une petite carte graphique, un vrai téléphone, et le flou à l'œil en jouant.
- **Le drapeau et la petite fumée sur nous** : « vraiment pas beau, ça sert à quoi ? ». Ils montraient qui est en tête. **Enlevés.** La prime, « assez marrante », reste. Voir C323.
- **Le feu sur la machine** : « vraiment pourri, faut que ce soit plus réaliste ». **Refait**, voir C324 à C328. Vérifié : 78 tests, une partie à quatre dessinée dans toutes les qualités, l'abordage, et le premier feu qui s'allume sans à-coup. Coût : jusqu'à 3 ms par image en Haute, le nez dans les flammes ; rien de mesurable ailleurs. Pas vérifié : le feu à l'œil, en mouvement, pendant une vraie partie.
- **Processeur à fond, carte graphique au repos** : cause non prouvée, d'autres programmes tournaient peut-être. En partie à quatre, en Haute, le jeu prend environ 1,3 cœur. Seule la première ouverture après une mise à jour charge fort, le temps de préparer les effets. Elle calcule environ 20 % de moins depuis C329 (3 essais). Pas mesuré : l'abordage, Brave et Firefox.
- **Le bras qui ramasse (E)** : « il passe à travers la machine ; que ce soit joli, pro ». **Refait** sur toutes les machines, voir C330 à C334. Mesuré sur le même essai (9 machines, 3 directions) : avant, quelque chose touchait la machine dans environ 4 images sur 10 ; maintenant, environ 4 sur 100. Reste : sur la plus grosse à pattes, le câble peut encore frôler une patte quand l'épave est collée contre elle ; et parfois le siège ou les voiles qui bougent.
