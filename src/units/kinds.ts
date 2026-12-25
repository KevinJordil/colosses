import type { Size } from '../evolution';

/** Quatre personnages à recruter. Chacun a une silhouette et un métier. */
export type Hired = 'tireur' | 'abordeur' | 'pillard' | 'mecano';
export const KINDS: Hired[] = ['tireur', 'abordeur', 'pillard', 'mecano'];
/** Le cinquième ne s'achète pas : c'est celui qui conduit. Il ne sort que pour l'abordage (src/boarding). */
export type Kind = Hired | 'capitaine';
export const CAST: Kind[] = [...KINDS, 'capitaine'];

export interface Trade {
  name: string;
  /** Une phrase, lue en une seconde. */
  role: string;
  /** Touche, par sa place sur le clavier ; la lettre écrite dessus vient de src/keys.ts. */
  key: string;
  /** Prix sur une petite machine. */
  price: number;
  life: number;
  /** Coup porté à un autre personnage, et secondes entre deux. */
  blow: number;
  pause: number;
  /** Secondes avant de sortir de la trappe. */
  wait: number;
  /** Marche sur le pont, en hauteurs de bonhomme par seconde. */
  pace: number;
  /** Il répond à « À l’abordage ! ». */
  raids: boolean;
}

export const TRADES: Record<Kind, Trade> = {
  tireur: { name: 'Tireur', role: 'Tire sur l’équipage d’en face, puis sur la machine', key: 'KeyR', price: 20, life: 45, blow: 13, pause: 1.5, wait: 3, pace: 1.5, raids: false },
  abordeur: { name: 'Abordeur', role: 'Saute chez l’ennemi, assomme et casse tout', key: 'KeyT', price: 35, life: 110, blow: 24, pause: 1.15, wait: 5, pace: 1.7, raids: true },
  pillard: { name: 'Pillard', role: 'Vole la soute d’en face et rapporte le sac', key: 'KeyY', price: 25, life: 55, blow: 7, pause: 1.3, wait: 4, pace: 2.1, raids: true },
  mecano: { name: 'Mécano', role: 'Répare la coque et éteint le feu', key: 'KeyU', price: 30, life: 65, blow: 8, pause: 1.4, wait: 5, pace: 1.4, raids: false },
  capitaine: { name: 'Capitaine', role: 'Celui qui conduit', key: '', price: 0, life: 150, blow: 30, pause: 0.95, wait: 0, pace: 2.6, raids: false },
};

/** Places à bord par taille de machine. */
export const ROOM: Record<Size, number> = { 1: 4, 2: 8, 3: 14 };
/** Une grosse machine embauche plus cher, des gens plus costauds. */
export const COST: Record<Size, number> = { 1: 1, 2: 2.5, 3: 6 };
export const MIGHT: Record<Size, number> = { 1: 1, 2: 1.35, 3: 1.8 };
/** Taille d'un bonhomme, en mètres : plus grand que nature, sinon on ne voit rien d'en haut. */
export const TALL: Record<Size, number> = { 1: 1.7, 2: 2.6, 3: 4 };

/** Ce que fait un personnage, pour l'animer partout pareil. */
export const Act = {
  idle: 0, walk: 1, climb: 2, shoot: 3, swing: 4, hurl: 5, hit: 6, smash: 7, loot: 8, fix: 9,
  down: 10, dead: 11, hang: 12, leap: 13, tumble: 14, roll: 15, run: 16, lost: 17, rise: 18, cheer: 19,
} as const;
export type Act = (typeof Act)[keyof typeof Act];

/** Où il est : sur un pont, en l'air, sur une corde, dans le sable, ou dans la trappe. */
export const Mode = { deck: 0, air: 1, rope: 2, sand: 3, hatch: 4 } as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

/** Réglages de l'abordage, en un seul endroit. */
export const RAID = {
  /** Longueur de corde : une base, plus un bout par taille. */
  rope: 12,
  ropeByScale: 2.8,
  /** Au-delà de cette part, elle casse. */
  snap: 1.35,
  /** Mètres par seconde sur la corde, et durée au moins. */
  crawl: 6,
  least: 1.7,
  /** Le grappin tourne au-dessus de la tête avant de partir : le temps de le voir venir. */
  windup: 1.1,
  /** Au-delà, l'ordre s'annule tout seul. */
  forget: 320,
  /** Coque retirée par coup, et secondes entre deux. */
  smash: 1.3,
  beat: 1.2,
  /** Coups sur une tourelle pour l'enrayer, et pour combien de temps. */
  /** Allonge de la corde quand un câble de harpon relie déjà les deux machines. */
  bridge: 1.8,
  /** Ce qu'une balle de la mitrailleuse du siège fait à un personnage, par point de dégât sur la tôle. */
  handGun: 8,
  jamHits: 4,
  jamFor: 14,
  /** Ferraille prise par poignée, secondes entre deux, et contenance du sac. */
  grab: 5,
  grabBeat: 0.9,
  sack: 30,
  /** Chez un riche, on remplit plus grand : part de sa soute par poignée, et par sac. */
  share: 0.01,
  fill: 0.05,
  /** Un mécano rend tant de coque par seconde. */
  mend: 0.6,
  /** Chances par seconde de lâcher la corde quand la machine sprinte. */
  shake: 0.55,
  /** Part des intrus jetés par une plongée, un saut, une réception. */
  dive: 0.75,
  jump: 0.5,
  thud: 0.3,
  /** Secondes à courir dans le sable avant d'être perdu. */
  stray: 16,
} as const;
