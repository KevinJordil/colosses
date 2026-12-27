/** Tous les réglages du combat en trois temps, en un seul endroit. */

/**
 * Ce que vaut un coup d'une machine sur une autre, selon la taille de celle qui tape. C'est ici que se règle la durée d'un duel :
 * à taille égale, il faut environ une minute de feu pour mettre l'autre à genoux.
 * Les balles usent ; la salve et le choc gardent bien plus de leur force : ce sont eux qui décident.
 */
export const FORCE: Record<'balles' | 'obus' | 'choc' | 'charge' | 'reste', readonly [number, number, number]> = {
  balles: [0.6, 0.3, 0.18],
  obus: [0.7, 0.28, 0.17],
  choc: [0.75, 0.55, 0.32],
  // Une charge est déjà pesée d'après les deux machines (combat/charge.ts).
  charge: [1, 1, 1],
  reste: [0.6, 0.42, 0.24],
};
export const forceOf = (cause: string, size: number) => FORCE[(cause in FORCE ? cause : cause === 'fracas' || cause === 'pare' ? 'charge' : 'reste') as keyof typeof FORCE][size - 1];

/** À genoux : la machine s'affaisse au lieu de mourir. */
export const KNEEL = {
  /** Sous cette part de coque, elle tombe à genoux. Un seul coup ne descend jamais plus bas que `floor`. */
  at: 0.3,
  floor: 0.24,
  /** Secondes avant qu'elle se relève toute seule, et part de coque retrouvée. */
  lasts: 25,
  back: 0.42,
  /** Ce qu'il reste des coups, et le plus qu'un seul peut retirer, en part de coque. */
  soft: 0.5,
  most: 0.03,
  /** Elle rampe, et ses tourelles ne tirent plus qu'une fois sur quatre. */
  crawl: 0.14,
  silence: 4,
  /** Secondes après un coup où l'on se bat encore : la tempête met alors à genoux au lieu de tuer. */
  feud: 14,
  /** Achevée de loin : ce qui reste du butin. */
  loot: 0.5,
} as const;

/** Les trois câbles lourds. */
export const CAST = {
  /** Portée bord à bord : une base, plus un bout par taille. */
  reach: 10,
  reachByScale: 4.5,
  /** Secondes entre deux lancers, et temps de vol. */
  every: 2.3,
  /** Quand elle est à genoux, ils partent presque ensemble : rien ne la sauvera plus. */
  brisk: 0.35,
  flight: 0.7,
  /** Câbles à planter, et lancers en tout avant de renoncer. */
  need: 3,
  tries: 6,
  /** Ce qui use un câble, par seconde : un sprint, une scie, et chaque coup de barre à mine. */
  sprint: 0.42,
  saw: 0.3,
  pry: 0.2,
  /** Une balle de la mitrailleuse du siège sur le câble, par point de dégât. */
  shot: 0.035,
  /** Trop tendu, il casse. */
  snap: 1.55,
  /** Vitesse qui reste par câble planté. */
  drag: 0.8,
  /** Secondes avant de pouvoir recommencer. */
  rest: 14,
  /** Secondes à courir après sa cible avant d'oublier l'ordre. */
  patience: 40,
} as const;

/**
 * Le sort du vaincu. Trois besoins différents : grossir, se renforcer pour de bon, ou se remettre d'aplomb.
 * Chaque valeur est rangée par mise, de 0 (on vient de le choisir) à 3 (laissé de côté depuis longtemps).
 */
export const SPOILS = {
  /** Dévorer : ce qu'on tire de sa carcasse. */
  feast: [0.65, 1, 1.35, 1.7],
  /** Arracher : combien de pièces ; à zéro, elle n'est même pas un trophée. */
  pieces: [1, 1, 2, 3],
  /** Enrôler : combien de vétérans, places gagnées pour de bon, part de coque ressoudée, part de sa soute. */
  crew: [2, 3, 5, 7],
  quarters: [0, 1, 2, 3],
  weld: [0.25, 0.5, 1, 1],
  purse: [0.3, 0.4, 0.5, 0.6],
  /** Un vétéran vaut tant de recrues, et l'équipage gagné ainsi ne dépasse jamais tant de places. */
  veteran: 1.5,
  most: 8,
} as const;

/** L'abordage, autour de la mêlée (dont les règles sont dans src/abordage/regle.ts). Durées en secondes. */
export const RIXE = {
  /** Les treuils tirent ; après, on se bat. */
  winch: 3.2,
  /** Mètres entre les deux machines : la place où l'on se bat. */
  gap: 7,
  /** La fin, quoi qu'il arrive : celui qui a poussé le plus loin gagne. */
  most: 90,
  /** Entre deux robots, la mêlée va deux fois plus vite : ils ne doivent pas quitter la partie trop longtemps. */
  brisk: 2,
  /** Ce que laisse la mêlée : la part de l'équipage qui n'en revient pas, chez le perdant puis chez le gagnant. */
  toll: [0.4, 0.15],
  /** Un attaquant retourné : la part de sa bourse qu'il laisse, et la coque que retrouve celui qui a tenu. */
  turned: { purse: 0.2, hull: 0.6 },
  /** Secondes pendant lesquelles les robots laissent une machine relâchée tranquille. */
  mercy: 45,
  /** Secondes qu'on laisse à un joueur coupé pour revenir. */
  mute: 6,
  /** Secondes pour choisir ce qu'on fait du vaincu. */
  choice: 14,
  /** La porte vole, puis seulement on lit qui a gagné. */
  bang: 1.3,
  /** Coque du vaincu épargné, secondes à l'abri, et ce que perd un attaquant repoussé. */
  spared: 0.35,
  shelter: 7,
  repelled: 0.2,
} as const;

/** Amarrées, elles roulent vers le centre : mètres et radians par seconde, et la distance au centre où ça ne sert plus à rien. */
export const ROLL = { pace: 2.6, turn: 0.06, near: 70 } as const;
