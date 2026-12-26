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

/** L'abordage : durées en secondes, moral sur 100. */
export const RIXE = {
  winch: 3.2,
  fall: 0.8,
  /** Fatigue : à partir de là, le moral baisse des deux côtés ; et la fin, quoi qu'il arrive. */
  tired: 68,
  weary: 1.4,
  most: 90,
  /** Moral de départ : attaquant, défenseur à genoux, défenseur debout ; et l'attaquant qui force une machine debout. */
  start: { attack: 100, kneeling: 68, standing: 94, bold: 100 },
  /**
   * Sur un pont, être plus gros ou plus nombreux aide, sans décider à soi seul : les coups du plus faible portent mieux.
   * `might`, `crew` : part de l'écart de force et de nombre qu'on lui rend ; `least`, `most` : bornes.
   */
  even: { might: 0.92, crew: 0.68, least: 0.55, most: 2.2 },
  /**
   * Traverser une passerelle sous les balles coûte cher : ceux qui abordent tapent un peu plus fort, et leur moral encaisse mieux.
   * Contre une machine à genoux, puis contre une machine debout. Au-delà de `crowd` personnes de chaque côté, les passerelles sont encore plus meurtrières.
   */
  daring: { blow: [1.14, 1.15], loss: [0.86, 0.76], crowd: 5 },
  /** Perdre tout son équipage coûte ça ; à partager entre eux. Au moins tant de gens comptés, pour qu'un seul mort ne décide pas. */
  crew: 26,
  least: 3.5,
  /** Un matelot tombé ressort une fois par la trappe, après tant de secondes, avec cette part de ses forces. */
  again: 11,
  groggy: 0.7,
  /** Quelqu'un jeté dans le sable compte moins qu'un mort. */
  splash: 0.7,
  /** Un capitaine tombé, et le supplément quand il est seul à bord. */
  captain: 13,
  alone: 20,
  /** Secondes avant qu'il ressorte de sa trappe. */
  back: 4.5,
  /** La vanne : secondes pour l'ouvrir seul, ce que ça coûte, puis ce qui fuit chaque seconde. */
  valve: 9,
  valveCost: 20,
  leak: 0.8,
  /**
   * Le volant de la vanne, à la main : l'aiguille va et vient en `sweep` secondes, et il faut pousser quand elle passe dans le laiton.
   * Un bon tour avance de `good`, un peu plus à chaque tour réussi d'affilée ; raté, le volant se bloque et crache.
   */
  turn: { sweep: 1.05, zone: 0.24, tight: 0.14, good: 0.11, streak: 0.015, best: 0.17, slip: 0.02, stall: 0.55, burn: 4, close: 1.5, reach: 2.1 },
  /**
   * Le dernier carré : une fois par abordage, le camp le plus faible au départ joue son va-tout quand son moral passe sous `at`.
   * Ses assommés ressortent d'un coup, son capitaine retrouve ses forces, et il reprend un peu de cœur.
   */
  stand: { at: 34, heart: 14, lasts: 9 },
  /** Un attaquant retourné : la part de sa bourse qu'il laisse, et la coque que retrouve celui qui a tenu. */
  turned: { purse: 0.2, hull: 0.6 },
  /** Secondes pendant lesquelles les robots laissent une machine relâchée tranquille. */
  mercy: 45,
  /** Le mécano soigne son capitaine : jusqu'à cette distance (en hauteurs), cette part de sa vie par seconde. */
  care: 3.4,
  heal: 0.07,
  /** Secondes qu'on laisse à un joueur coupé pour revenir. */
  mute: 6,
  /** Secondes pour choisir ce qu'on fait du vaincu. */
  choice: 14,
  /** Coque du vaincu épargné, secondes à l'abri, et ce que perd un attaquant repoussé. */
  spared: 0.35,
  shelter: 7,
  repelled: 0.2,
  /** Ce qui reste des coups que les gens se donnent entre eux, et la chance qu'un coup lourd fasse voler : la mêlée dure, et ma main compte. */
  soft: 0.25,
  fling: 0.1,
  /** La même chose contre un capitaine conduit à la main. */
  hard: 0.95,
  /** Taille des gens sur le pont, par rapport à d'habitude : la machine redevient immense. */
  scale: 0.56,
  /** Entre robots, loin des joueurs : le combat se joue aux dés, en tant de secondes. */
  far: 260,
  dice: [16, 24],
  /** Aux dés, ce que pèse l'écart de force. */
  odds: 0.9,
} as const;
