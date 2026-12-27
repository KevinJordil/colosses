# Concept du jeu (nom à trouver)

> Document de direction, pas un cahier des charges figé. Tout peut encore changer.
> Dernière mise à jour : 25 décembre 2026. Les choix et leurs raisons sont dans `DECISIONS.md`.

## En une phrase

Un jeu multijoueur de 2 à 6 dans le navigateur, où chaque joueur gratte le désert avec un petit engin de ferrailleur, le fait grandir jusqu'au monstre d'acier avec ce qu'il déterre, et cherche à piller, aborder et dévorer les autres.

## Inspirations

- **Age of War** : on prépare ses unités, on améliore ses tourelles, on évolue par paliers.
- **Mortal Engines** : des forteresses mobiles qui se pourchassent et s'avalent. C'est la référence visuelle principale.
- **Battlezone, Sanctum** : passer de la vue stratégie à la vue FPS, défendre soi-même.
- **The Wandering Village** : jeu de gestion où l'on construit un village sur le dos d'une créature géante. On s'en éloigne par le multijoueur, l'abordage, la tourelle en FPS et la dévoration.

## Direction visuelle

**Choix : de grosses machines brutes, dans l'esprit de Mortal Engines. Plus aucun animal.**

On garde du film la mécanique, pas la ville : ni monuments, ni beaux quartiers. L'ambiance est punk moderne : ferraille, suie, tags à la bombe, quelques néons fatigués.

Ce qu'on retient en étudiant les dessins de production :

- [Salthook](https://wetaworkshopdesignstudio.artstation.com/projects/rRWRvG), petite ville minière : une vieille carcasse comme châssis, des trains roulants tous différents, des grues, des cuves, une roue-pelle. C'est l'échelle qui nous convient.
- [Londres](https://wetaworkshopdesignstudio.artstation.com/projects/bara8r) : une masse sombre, et une gueule rouge qui s'ouvre à la base.
- [Le ventre de Londres](https://www.artofvfx.com/?p=24106) s'inspire des grandes fonderies, avec les moteurs à l'arrière. Le nôtre aussi.
- Trop de petits mouvements [font paraître la machine petite](https://www.fxguide.com/?p=245228) : la masse bouge peu, les détails travaillent.

Le géant de 75 m (celui du Titan) reste la vision de fin de partie : gueule à mâchoires et four devant, pont avec grues et équipage au milieu, cuves et cheminées derrière.

Règles : acier sombre et rouille partout, jaune réservé aux engins de levage, couleur du joueur par touches. Rien de symétrique, rien de propre. On dessine nos propres machines, on ne recopie pas celles du film.

**L'interface est le poste de commande d'une vieille machine** : panneaux de fonte rivetés, laiton terni, émail rouge pour le danger, lettres de plaque de locomotive, et les vraies pièces éclairées par la forge.

**Tout doit avoir l'air vrai** : une photo du désert avec une vraie machine dedans, plus un dessin animé. Lumière de fin d'après-midi, sable qui file dans le vent, tôles écaillées, suie dans les creux, peintures passées par le soleil. L'usure a toujours une cause. On juge chaque changement sur des photos prises à la même place, avant et après (`tools/photos/README.md`).

Ce qu'on ne veut pas : un rendu mignon ou jouet, des couleurs propres, une ville de luxe sur le dos, l'ambiance sous-marine.

## Les trois bases

On la choisit au départ. Elle décide du corps, de la façon de manger et de la façon de grandir.

| Base | Au départ | Mange comment | Devient | Vitesse de départ |
|---|---|---|---|---|
| **Chenilles** | Chaudière de travers sur deux trains dépareillés | Chaînes qui tirent vers la gueule, droit devant | Une usine | 9 m/s |
| **Roues** | Morceau de paquebot sur des roues toutes différentes | Grappin à longue portée, benne-broyeur | Un train de la route | 10,5 m/s |
| **Pattes** | Haut-fourneau qui marche | Bras articulé, courte portée, dans tous les sens | Une tour qui marche | 9,6 m/s |

Plus tard : une base qui flotte sur réacteurs.

## Grandir

- **5 tailles à terme, 3 construites.** Environ 8 m, puis 10 à 17 m, puis 20 à 40 m (80 m pour le train de route complet).
- **Tout ce qu'on avale fait monter de niveau.** À chaque niveau, 3 cartes : on en prend une, la pièce se soude toute seule. On continue de rouler pendant ce temps. Le tout premier tirage est du pur hasard. Ensuite, si quelqu'un te domine, une carte sur trois sert contre lui, et elle le dit.
- **Aux niveaux 4 et 8, la machine change de taille**, avec deux formes au choix :
  - Chenilles : usine large (une rangée de chenilles en plus) ou convoi blindé (deux fois plus long).
  - Roues : train de route (une remorque de plus) ou monstre (roues énormes).
  - Pattes : plateforme (deux pattes de plus) ou tour (un étage, pattes bien plus longues).
- **En grandissant, on ralentit** : environ 9,5 m/s, puis 7,5, puis 6. Les petits vont toujours plus vite que les gros. En échange, on fouille bien plus large et on renverse ce qu'on contournait : panneaux, puis pylônes et petits immeubles.

## Les transformations

Une pièce s'ajoute à la machine. **Une transformation la refait**, et lui donne une capacité que les autres n'ont pas. Une seule par zone, donc deux joueurs partis de la même base finissent méconnaissables.

| Zone | Transformation | Capacité |
|---|---|---|
| Dessous | **Deux roues géantes** | Roule sur les épaves et les ruines |
| Dessous | **Ciseaux géants** | Saute : tenir Espace pour charger, lâcher, tout écraser en retombant |
| Corps | **Grand soufflet** | Aspire les débris tout autour |
| Haut | **Voiles de tempête** | La tempête pousse au lieu de freiner |
| Haut | **Grue de chantier** | Pêche les épaves toute seule |
| Avant | **Foreuse géante** | Plonge sous le sable avec X |
| Avant | **Mâchoires** | Avale des épaves d'une taille au-dessus |
| Arrière | **Attelage en V** | Gratte trois fois plus large |

Elles sont proposées aux niveaux 3, 6 et 10, et parfois dans un cœur de géant.

## Les trouvailles

Quatre familles. Leur répartition change à chaque partie, et ce qu'on mange décide des cartes proposées.

| Famille | Exemples de pièces |
|---|---|
| **Acier** | Mitrailleuses, pics de forage, portes de coffre-fort, toit de wagon, étrave de brise-glace |
| **Moteurs** | Moteur de camion, chaudière de locomotive, réacteur, forêt de cheminées, soufflerie |
| **Cuivre** | Bourdon fêlé, longue-vue, lanterne de phare, machine à sous, bidonville |
| **Chimie** | Lance-flammes, cuve d'acide, citerne à graisse, rampe d'arrosage |

**Chaque pièce est unique : pas de rang, jamais deux fois la même.** Elle se soude où elle peut, au besoin sur une autre. Plus la partie avance, plus la machine est anarchique. Rien de trop technologique.

**Une carte se lit en une seconde** : un dessin, sa voie, sa rareté, un effet en quelques mots. Une pièce ne fait qu'une seule chose.

| Rareté | Couleur | Chances par carte | Sur un cœur de géant | Esprit |
|---|---|---|---|---|
| **Commun** | Blanc | 62 % | aucune | Un petit chiffre |
| **Rare** | Bleu | 29 % | 72 % | Un gros chiffre |
| **Épique** | Violet | 9 % | 28 % | Change la partie |
| **Légendaire** | Jaune-orangé | 2 % par tirage | 5 % par tirage | Énorme et évident |

**Jamais deux légendaires dans le même tirage**, aucune avant la première croissance, et cinq fois moins de chances dès qu'on en possède une. Il y en a six : meute (trois petites forteresses te suivent), grande roue de foire (huit places d'équipage), roue à godets (métal du sable fois deux), gueule de pelle géante (épaves fois deux), demi-avion de ligne (sprint sans fin), clocher volé (rien ne te freine).

**Combinaisons**, épiques, qui s'ajoutent aux deux pièces d'origine : réacteur + lance-flammes = cracheur de feu ; ailes de râteau + aimant = moissonneuse ; chaudière + cheminées = orgue à vapeur ; coffre-fort + toit de wagon = donjon.

**De la compagnie** : des petites forteresses qui suivent et grattent leur propre bande, des robots ferrailleurs qui courent ramasser les débris, des araignées rafistoleuses sur la coque, des trieurs autour d'un tapis roulant, des bras qui n'obéissent à personne.

## Le monde

Un **grand désert de dunes** de 1,8 km de large, presque vide, bordé d'une falaise. Les buts sont à l'horizon, la richesse est sous le sable.

- **Cinq zones** : le Miroir (sel, rapide mais visible de loin), les Hautes Dunes (se cacher), la Casse (ferraille), la Balafre (canyon), les Cheminées (abris).
- **Quatre vieilles routes** où l'on roule plus vite, et où l'on se croise.
- **Une carte en papier**, touche M : les lieux, et des autres seulement ce qu'on voit vraiment.
- **Les tempêtes de sable vont et viennent.** La partie commence par temps clair, la première arrive après une minute et demie. Elles sont identiques pour tous les joueurs.
- À exploiter : s'approcher, fuir ou fouiller à couvert de la tempête.
- **Le Titan**, une énorme machine sans joueur, rôde avec six pièces à voler. Il se défend.

## Les bâtiments

Dix-sept bâtiments morts, avec de vrais étages : immeubles, usines, silos, château d'eau, pont, parking.

- **Les ronger prend d'une demi-minute à une bonne minute** et paie au fur et à mesure. Les murs fissurent, un étage lâche, tout penche, puis s'écroule.
- **Il faut reculer à temps** : rester dessous coûte la moitié de la coque, et les morceaux blessent l'équipage sur le pont.
- **La poussière se voit sur la carte de tout le monde**, et une partie du butin tombe par terre, à qui le prend.
- **Les murs arrêtent les balles**, tant qu'ils tiennent debout.

## Gratter le désert

**C'est le cœur du jeu.** Chaque machine pousse un filtre à sable qui ne s'arrête jamais (cages tournantes, échelle à godets ou benne sur rails selon la base), et le désert donne toujours une raison d'aller quelque part.

1. **Choisir un but.** Des géants morts fument à l'horizon, de 26 à 84 selon le nombre de joueurs. Certains dorment sous le sable et une tempête les découvre. Leur silhouette dit ce qu'ils contiennent. On clique sur l'un d'eux, la machine met le cap.
2. **Gratter en route.** Une traînée de débris mène à chaque géant, de plus en plus riche : ce sont ses propres morceaux, tordus et à moitié ensablés. Le sable noirci redevient nu derrière la machine.
3. **Arracher le cœur.** Au pied du géant, le câble s'accroche, le cœur (sa chaudière, encore chaude) s'arrache et finit au broyeur. Il donne beaucoup de ferraille et une pièce de sa famille au choix.
4. **Le géant meurt.** Il tremble, penche, perd des morceaux et s'enfonce dans le sable. Rien ne revient : le désert se vide au fil de la partie.

- Un géant ou une épave d'une taille au-dessus est refusé, sauf avec la cuve d'acide.

## Principes à garder

1. **Lent, mais toujours quelque chose à faire.** Peu de choses à l'écran, bien espacées. La lourdeur se gagne.
2. **Simple à comprendre.** Peu d'unités et peu d'armes, chacune avec un rôle clair.
3. **Jouable de 2 à 6** sur le même principe, sans carte spéciale par nombre de joueurs.
4. **Facile à lancer entre amis** : un lien, un pseudo, pas de compte.
5. **Personne ne s'ennuie** : détruit, on revient en 7 secondes. Sauf pendant la dernière vie, tout à la fin : là, on regarde les autres.

## Déroulement d'une partie

**10 ou 20 minutes, puis une dernière vie. Le dernier debout gagne.** Avant la sirène, on grossit et on revient si on est détruit. Après, détruit veut dire éliminé. Le poids, c'est la ferraille gagnée, moins ce qu'on se fait prendre : il donne de la coque en plus pour la fin. Deux voisins se croisent dès les premières minutes, autour d'un géant à se disputer.

Un affrontement se joue en 4 temps :

1. **Repérer** : qui arrive, et avec quoi ?
2. **Préparer** : unités, pièges, armes.
3. **S'accrocher** : tirs, harpons, abordage.
4. **Fuir ou finir** : la coque se répare quand on n'est plus touché.

Pour finir, un mur de tempête se referme sur le centre et force tout le monde à se battre. Un podium et des titres moqueurs concluent.

## Les deux vues

- **Vue commandant** : diriger le colosse, construire, recruter, lancer les attaques. La souris tourne la caméra ; clic gauche pour charger de près, clic droit pour monter au poste de tir, F pour lancer le harpon.
- **Vue FPS : le siège du harponneur**, tout en haut de la machine. Pendant ce temps, la machine continue ce qu'elle faisait. On vise une pièce précise sur l'autre, le harpon s'accroche, on tire, et la pièce vient se souder chez soi.
  - Tenir arrache la pièce mais tend le câble. Quand l'autre fait un écart, il faut lâcher, sinon ça casse.
  - Si on traîne, un mécano adverse vient scier le câble.
  - Les tourelles, automatiques, usent les pièces d'en face : elles s'arrachent plus vite. Elles ne prennent rien elles-mêmes.

Contrepartie : pendant qu'on vise, personne ne conduit. La machine continue tout droit.

## Économie

**Une seule ressource : la ferraille.** Tout ce qu'on gagne compte deux fois : pour le niveau, et dans la soute qui paie l'équipage. Acheter ne fait jamais perdre de niveau.

## Se battre

- **Chaque machine a une coque et une mitrailleuse** dès le départ. Les tourelles tirent toutes seules, mais ne font qu'user ; par l'arrière, ça fait plus mal, surtout de près. De loin, les balles faiblissent.
- **La bordée** (touche A) : on maintient pour viser, on relâche, et tout part d'un coup.
- **Le duel se joue en trois temps.** D'abord casser son blindage : trois plaques, affichées sous sa vie. Ensuite frapper fort pendant qu'il est ouvert, quelques secondes où tout lui fait deux à trois fois plus mal. Enfin, quand il tombe à genoux, l'aborder.
- **Au corps à corps, on charge.** On tient le clic, la vapeur monte ; on lâche, la machine fonce. Un cercle se referme : cliquer pile au contact fait un **fracas**, presque deux fois plus fort. Celui d'en face voit un cercle rouge : s'il clique pile au contact, il **pare**, et sa prochaine charge part vapeur à bloc. De flanc ou de dos, ça fait plus mal. Après chaque choc, les deux machines sont jetées loin l'une de l'autre.
- **Une soute touchée crève** : la ferraille tombe et le premier qui passe la prend. Attaquer paie, même sans détruire.
- **Presque morte, la chaudière s'emballe** 8 secondes : plus vite, tir plus rapide. Dernière chance de fuir ou de finir l'autre.
- **Une prime** pèse sur celui qui mène et sur celui qui enchaîne les destructions.
- **Sprint et plongée sous le sable** pour fuir ou surprendre.

**Le premier se repère de loin** : un étendard troué et un fumigène à sa couleur, passée, qu'on suit de l'autre bout du désert. Une machine lancée laisse derrière elle un ruban de sable et un panache de suie.

**On ne construit pas pièce par pièce** : les armes viennent des cartes, comme le reste (canon de siège, pots fumigènes, scie à câbles…).

**Comprendre le combat d'un coup d'œil.** La coque est une jauge d'émail graduée ; sa partie rouge, sous 30 %, veut dire « à genoux ». Quand tu fonces, la fiche de l'adversaire annonce le choc : « lui −6 %, toi −2 % ». Quand tu tiens une salve, elle annonce ce qu'elle peut enlever au plus. Après le coup, le chiffre affiché est la part de vie vraiment perdue. Les machines montrent leur état : tôles crevées à 75, 50 et 25 % de vie, fumée, puis feu, et elles boitent.

## Unités

On les achète avec la ferraille, par les boutons du bas, comme dans Age of War.

| | Touche | Rôle |
|---|---|---|
| **Tireur** | R | Tire depuis le pont |
| **Abordeur** | T | Saute chez l'autre et se bat |
| **Pillard** | Y | Ramène la ferraille de sa soute |
| **Mécano** | U | Répare la coque |

**G** lance l'abordage ou rappelle tout le monde. La machine s'approche seule tant qu'on lâche le volant. Machine détruite, équipage perdu.

## L'abordage

**On passe à la première personne, dans les bottes du capitaine**, avec son équipage, sur deux ponts reliés par des passerelles.

- **Deux façons de gagner** : casser le moral d'en face, ou ouvrir la vanne de sa chaudière.
- **La vanne s'ouvre à la main** : on tourne un volant. L'aiguille va et vient, et on pousse quand elle passe dans le laiton. Raté, le volant se bloque et crache de la vapeur.
- **Être plus gros ou plus nombreux aide, mais ne décide pas.** Les coups du plus faible portent mieux. Une fois par abordage, il a son **dernier carré** : ses assommés se relèvent et son capitaine retrouve ses forces.
- **Aborder et perdre coûte cher** : un cinquième de sa bourse reste sur place.

## L'équipage de mécanos

Quelques mécanos têtus (1, 3 puis 5 selon la taille) : de vraies personnes, avec des loupes de soudeur, un tablier de cuir et un manteau usé. Ils marchent, martèlent, et descendent en rappel sur les flancs pour ressouder les dégâts.

Piste à tester : moins il en reste, plus les réparations sont lentes. Les viser à la tourelle ou les chasser à l'abordage devient alors une vraie tactique.

## Détruit, on revient une taille en dessous

- Sa carcasse reste sur place, pleine de sa ferraille, et tout le monde se la dispute.
- On revient 7 secondes plus tard, **une taille en dessous**, avec une partie de ses pièces : une au choix, puis les plus belles. On est à l'abri quelques secondes : personne ne te touche, et tu ne touches personne.
- **Le vainqueur garde son avantage** : il est plus grand, plus lourd, et la carcasse est à lui s'il la mange.
- **La vengeance** : mettre à genoux celui qui t'a détruit te rend le poids perdu. Lui ne perd rien de plus.
- On perd 10, 18 ou 24 % de son poids selon sa taille.
- **On regrandit huit fois plus vite**, jusqu'à 90 % de ce qu'on avait. Loin derrière le premier, tout ce qu'on ramasse compte double.
- **Pour que le premier à grossir ne gagne pas d'office** : les gros sont lents, se voient de loin et portent une prime.

## Jouer ensemble

- **Un salon privé, un lien à envoyer.** Pas de compte.
- Celui qui crée le salon choisit la durée, le nombre de robots et leur force.
- On peut arriver en cours de partie. Si quelqu'un décroche, un robot garde sa machine jusqu'à son retour.
- **Seul, c'est la même partie** contre des robots.
- Mise en ligne : voir `HEBERGEMENT.md`.

## Confort

- **Un écran titre, une seule barre en haut, un seul message à la fois.** Les conseils arrivent un par un, au moment où ils servent.
- **Un menu** (Échap) : pause en solo, volume, qualité d'image, secousses, souris, clavier AZERTY ou QWERTY.
- **La qualité d'image s'adapte toute seule** à l'ordinateur, ou se règle à la main.
- **Le son** (voir plus bas) est entièrement fabriqué par le jeu : moteurs, tôle, tirs, tempête. La musique aussi, sombre et lente ; elle suit le moment et a son propre réglage.

## Le son

- **Se rentrer dedans s'entend venir.** La machine tremble, tout se tait un instant, puis la ferraille s'écrase, plie, retombe et résonne. Deux petites claquent ; deux géants font trembler le sol ; un immeuble éclate ; un géant mort sonne creux.
- **Sur le pont, on est un homme.** Les moteurs passent sous les pieds. On entend les bottes sur la tôle, les chaînes, les cris étouffés, la vapeur. Tout monte quand la vanne tourne : on sait à l'oreille si on gagne.
- **Le désert répond.** De loin, un canon n'est plus qu'un roulement grave qui arrive en retard. Le sable boit le bruit, la faille le renvoie coup pour coup.

## À décider

- [x] Nature du colosse : une machine brute, sans rien d'animal
- [x] Trois bases vraiment différentes au départ : chenilles, roues ou pattes
- [x] Niveau de détail et rendu 3D : réaliste, avec trois qualités d'image pour rester fluide dans un navigateur
- [x] Plateforme : le navigateur d'abord (un lien suffit pour jouer entre amis). Une version de bureau reste possible plus tard avec le même code
- [ ] Nom du jeu
- [x] Décor du monde : grand désert presque vide, avec tempêtes de sable
- [x] Contenu de la première version jouable
- [ ] Mode équipes (2v2, 3v3), plus tard
- [x] Titan neutre : il rôde dès le début
- [ ] Chiffres et équilibrage : premier réglage fait sur environ 2 200 parties et duels de robots, à confirmer en jouant

## Avancement

- [x] Trois petites machines de départ, 3 tailles, 2 façons de grandir à chaque fois (7 formes par base)
- [x] 58 pièces uniques, 4 raretés, dont 6 légendaires et 4 combinaisons
- [x] Huit transformations qui changent toute la silhouette, sur les trois bases
- [x] Petites forteresses et robots qui accompagnent la machine
- [x] Des géants à vider, de 4 familles, placés au hasard à chaque partie, avec leurs traînées de métal
- [x] Un filtre à sable animé par base, qui tourne en permanence
- [x] Cap au clic sur un géant ; grappin, chaînes et bras
- [x] Conduite au clavier ou à la souris
- [x] Grande carte de 1,8 km, cinq zones, tempêtes de sable, carte gravée
- [x] Dix-sept bâtiments qui se démolissent étage par étage
- [x] Le Titan, qui rôde avec six pièces à voler et riposte
- [x] Le siège du harponneur, en vue FPS : viser, accrocher, tirer, arracher
- [ ] Tailles 4 et 5
- [x] Combats : coque, tourelles, carcasses, retour en petit
- [x] Équipage à acheter : tireurs, abordeurs, pillards, mécanos
- [x] Robots de trois forces, parties de 10 ou 20 minutes, podium
- [x] Affichage allégé et qualité automatique
- [ ] Essai sur un PC lent et sur un vrai téléphone
- [x] Multijoueur en ligne, essayé sur un seul ordinateur
- [ ] Première partie par internet, à plusieurs ordinateurs
- [x] Bruitages, à écouter et à régler
- [x] Musique, à écouter et à régler
- [x] Bordée, blindage qui s'ouvre, machine dévorée
- [x] Cartes avec la vraie pièce en 3D, et montage sous les yeux

Pour lancer : `npm install`, puis `npm run dev`.
