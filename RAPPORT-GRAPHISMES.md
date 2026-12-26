# Colosses — mécanique et circulation de la terre

Ce rapport couvre les modifications locales depuis `6f0a1ab`. Le but est de pouvoir suivre la matière depuis le sol jusqu'au rejet du sable et à la récupération du métal.

## Diagnostic et corrections

| Observation | Intervention |
| --- | --- |
| À l'arrêt, le filtre gardait 30 % de débit. Les sorties ne tenaient pas compte de la distance déjà parcourue par la terre. | La coupe dépend de l'avancement au sol. La charge progresse avec le mouvement des organes. Un entraînement auxiliaire termine la vidange. |
| Les tambours disparaissaient derrière des nappes rectangulaires en gros plan. | Les rideaux de sable s'effilent, reçoivent les ombres et accélèrent dans la chute. Les émissions de poussière à la coupe et au rejet ont chacune leur débit. |
| Des morceaux partaient du sol directement vers le broyeur. En virage, d'autres restaient en arrière. | Les gros débris s'enfoncent au contact. Les fragments triés quittent la sortie du filtre et suivent la caisse jusqu'au broyeur. |
| Des vérins se retournaient, des patins tournaient par crans et les roues braquaient toutes du même angle. | Les vérins suivent leurs axes de fixation. Les deux charnières orientent chaque patin. Les roues tiennent compte du rayon intérieur et extérieur. |
| Des débris disparaissaient brusquement ou revenaient quand la caméra repassait. | Les fragments et leurs buttes s'enfoncent progressivement. Le décor garde en mémoire les cases écrasées pendant la partie. |
| En qualité réduite, la projection des ombres changeait entre deux calculs. | La projection et la carte d'ombres sont actualisées ensemble. Le grain et les franges colorées sont réduits. |

## À observer en jeu

- **Chenilles** — le sable monte dans les cages, retombe à travers elles, puis la vis rassemble les morceaux vers le tapis.
- **Roues** — les godets prennent leur charge en bas et se vident en haut. La table sépare le sable de la ferraille.
- **Pattes** — les cribles inférieurs alimentent une benne. Sa charge bascule sur le crible supérieur. Le métal arrive par lots.

## Deuxième passe

| Observation | Intervention |
| --- | --- |
| Un géant vidé disparaissait dans le sable. | Il s'écroule morceau par morceau et ses décombres restent, sans faire obstacle. |
| Les crochets visaient le milieu de l'épave, parfois dans le vide. | La prise se pose sur une tôle et la suit jusqu'au broyeur. La chaîne passe au-dessus des crêtes. |
| Deux hommes pouvaient se traverser sur une passerelle. | Ils gardent une distance d'épaules et l'un des deux recule. |
| Un pylône basculait autour d'un point enterré et ses câbles s'effaçaient. | Il pivote au ras du sable, s'arrête sur la pente, et les câbles suivent. |
| Les bons blocs d'un immeuble tombaient tout droit du ciel. | Ils partent de la façade et finissent dans le tas. |
| Le rouleau ramassait dans un cercle autour de lui. | Il ramasse sous le tambour et sur la distance parcourue. |

**Contrôle après intégration dans le jeu** — compilation réussie, 39 tests réussis, 12 parties de robots sur 12 terminées sans plantage, une partie en ligne à deux où les deux écrans disent la même chose. Sur la même scène, avant et après : calcul 3,3 ms et 3,3 ms, image 10 à 12 ms dans les deux cas. Avec les quinze géants à terre, l'image passe de 10,5 à 11,2 ms. L'équipage sort autant qu'avant ; la plus petite distance entre deux hommes passe de 5 à 58 cm.

## Vérification de la première passe

Les commandes `npm run build` et `node --test tests/*.mjs` vérifient la compilation et les tests, dont ceux des vérins, charnières, roues, tapis et débris. Les scènes `filtre_chenilles`, `filtre_roues` et `filtre_pattes` sont reproductibles avec [le studio du projet](tools/photos/README.md).

Le contrôle de vidange utilise les neuf configurations du studio. Chaque filtre reçoit dix secondes de marche à vitesse constante puis quarante secondes d'arrêt, par pas de 50 ms. Les mesures portent sur l'entrée de terre, le rejet du sable et le passage du métal. Ce contrôle isolé complète les captures en déplacement.

**Résultat du contrôle** — Compilation réussie, 35 tests réussis et aucune erreur enregistrée par le jeu pendant les captures. Le premier passage avait laissé du métal sur les deux grands convoyeurs à roues après 40 secondes. Après correction, les six filtres à roues et à chenilles sont vides au relevé des 10 secondes. Sur pattes, le dernier cycle peut encore rejeter un peu de matière. Au relevé des 40 secondes, les trois débits sont nuls à deux décimales pour les neuf configurations.

Le mouvement de la matière reste une simulation visuelle. Les grains ne font pas chacun l'objet d'un calcul de collision. Les combinaisons de toutes les pièces, les pentes extrêmes et les parties réseau prolongées restent à éprouver.
