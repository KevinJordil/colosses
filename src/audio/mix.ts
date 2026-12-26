import type { Instrument } from './instruments';
import type { SoundId } from './recipes';

/** Les tranches du mélange. */
export const BUSES = ['machine', 'action', 'combat', 'monde', 'ecran', 'alerte', 'musique', 'choc', 'pont'] as const;
export type Bus = (typeof BUSES)[number];

/** Force de chaque tranche, en décibels. C'est le premier endroit à régler à l'oreille. */
export const FADERS: Record<Bus, number> = { machine: -8.5, action: 3, combat: 6, monde: 0, ecran: 0, alerte: 0, musique: 6, choc: 7.5, pont: 0 };

export interface Channel {
  bus: Bus;
  /** Décibels, sachant que tous les sons sortent de la forge à la même force. */
  db: number;
  /** Mètres au bout desquels il a perdu la moitié de sa force. */
  far: number;
  /** Qui garde sa place quand il y en a trop : 0 (détail) à 9 (à entendre absolument). */
  rank: number;
  /** En même temps, au plus. */
  most: number;
  /** Secondes entre deux. */
  gap: number;
}
const ch = (bus: Bus, db: number, far: number, rank: number, most = 2, gap = 0.08): Channel => ({ bus, db, far, rank, most, gap });

/** Les sons d'un coup. */
export const MIX = {
  clic: ch('ecran', -11, 0, 5, 2, 0.04),
  levier: ch('ecran', -6, 0, 5, 1),
  cran: ch('ecran', -15, 0, 4, 2, 0.045),
  papier: ch('ecran', -9, 0, 5, 1),
  pas: ch('machine', -1, 42, 3, 6, 0.05),
  pas_dur: ch('machine', 0, 48, 3, 6, 0.05),
  grince: ch('machine', -3, 45, 2, 3, 0.35),
  ecrase: ch('action', -4, 45, 3, 4, 0.09),
  treuil: ch('action', -8, 45, 3, 6, 0.05),
  trempe: ch('action', -5, 60, 4, 2, 0.2),
  tole: ch('action', -3, 55, 4, 5, 0.06),
  massif: ch('action', -1, 70, 5, 3, 0.1),
  bribe: ch('action', -11, 28, 1, 4, 0.07),
  grappin: ch('action', -3, 45, 5, 2),
  morsure: ch('action', -1, 55, 5, 2),
  decolle: ch('action', -1, 60, 5, 2, 0.2),
  croc: ch('action', 0, 60, 5, 2, 0.2),
  rivet: ch('action', -5, 50, 4, 3, 0.07),
  pose: ch('action', 2, 80, 6, 2, 0.2),
  gorgee: ch('action', 0, 45, 5, 2, 0.25),
  tir_harpon: ch('action', 0, 70, 6, 3),
  cable_casse: ch('action', 1, 70, 7, 2),
  arrache: ch('action', 2, 85, 7, 2),
  cartes: ch('ecran', -3, 0, 8, 1, 0.4),
  choix: ch('ecran', 0, 0, 8, 1, 0.2),
  forge: ch('action', 0, 60, 6, 2),
  allumage: ch('action', -3, 45, 5, 2),
  jet: ch('action', -4, 45, 4, 3, 0.2),
  ressort: ch('action', -1, 60, 6, 3),
  retombee: ch('action', 3, 90, 7, 3),
  plongee: ch('action', -1, 50, 5, 3),
  sifflet: ch('alerte', 0, 120, 9, 1, 0.5),
  balle: ch('combat', -7, 75, 3, 5, 0.06),
  rafale: ch('combat', -4, 80, 4, 7, 0.07),
  canon: ch('combat', 2, 150, 6, 3),
  bordee: ch('combat', 5, 190, 8, 2, 0.4),
  verrou: ch('ecran', -3, 0, 7, 1, 0.3),
  devore: ch('combat', 5, 110, 9, 2, 0.5),
  obus: ch('alerte', -2, 45, 7, 3, 0.2),
  explosion: ch('combat', 4, 140, 7, 4),
  destruction: ch('combat', 6, 260, 9, 2),
  impact: ch('combat', -4, 45, 3, 5, 0.06),
  fente: ch('combat', 4, 95, 8, 2, 0.3),
  pression: ch('ecran', -7, 0, 5, 1, 1),
  coup: ch('combat', 1, 65, 6, 3, 0.12),
  casse: ch('combat', 1, 60, 6, 2),
  alarme: ch('alerte', -4, 0, 9, 1, 3),
  cloche: ch('alerte', -3, 0, 9, 1, 3),
  emballement: ch('combat', 1, 75, 8, 2),
  grincement: ch('alerte', 2, 75, 9, 3, 0.3),
  fissure: ch('monde', 2, 80, 5, 3),
  gravat: ch('monde', 0, 65, 3, 7, 0.05),
  ecroulement: ch('monde', 6, 150, 8, 3),
  geant_gemit: ch('monde', 7, 130, 7, 2, 1.5),
  geant_craque: ch('monde', 11, 170, 7, 3, 0.3),
  geant_coule: ch('monde', 10, 150, 7, 2, 1),
  geant_fini: ch('monde', 5, 110, 5, 2, 1),
  bloc: ch('monde', 3, 120, 5, 3, 0.18),
  lointain: ch('monde', -7, 90, 1, 1, 4),
  corne: ch('alerte', 0, 0, 9, 1, 2),
  rail: ch('ecran', -3, 0, 8, 1),
  // Un choc : plusieurs morceaux, joués ensemble par crash.ts.
  choc_1: ch('choc', 0, 60, 8, 3, 0.05),
  choc_2: ch('choc', 3, 85, 8, 2, 0.05),
  choc_3: ch('choc', 6, 120, 9, 2, 0.05),
  maillons: ch('choc', -3, 50, 5, 2, 0.05),
  jantes: ch('choc', -3, 50, 5, 2, 0.05),
  verins: ch('choc', -3, 50, 5, 2, 0.05),
  mur_choc: ch('choc', 2, 80, 8, 2, 0.2),
  plie: ch('choc', -2, 60, 6, 3, 0.05),
  debris: ch('choc', -6, 45, 4, 3, 0.1),
  coque: ch('choc', 2, 95, 7, 2, 0.05),
  fuite: ch('choc', -13, 35, 2, 2, 0.4),
  // Ce qui reste des gros coups quand ils sont loin, et le désert.
  tonnerre: ch('monde', 1, 420, 4, 3, 0.2),
  bat: ch('monde', -7, 45, 2, 2, 0.5),
  geant_dort: ch('monde', -7, 60, 3, 1, 3),
  // Sur le pont, à hauteur d'homme.
  botte: ch('pont', -7, 9, 2, 6, 0.045),
  cogne: ch('pont', 1, 14, 6, 3, 0.07),
  ruade: ch('pont', 2, 14, 6, 2, 0.1),
  tombe: ch('pont', 0, 16, 5, 2, 0.12),
  tromblon: ch('pont', 3, 30, 7, 3, 0.08),
  cri: ch('pont', -5, 20, 4, 3, 0.25),
  chaine: ch('pont', -8, 16, 1, 2, 0.4),
  passerelle: ch('pont', 5, 40, 8, 2, 0.3),
} satisfies Partial<Record<SoundId, Channel>>;
export type ShotId = keyof typeof MIX;

/** Les boucles : force à fond, en décibels. */
export const HUM = {
  moteur: 2,
  chenilles: -4,
  roues: -3,
  sol_sable: -7,
  sol_sel: -6,
  sol_route: -5,
  sable: -7,
  racle: 0,
  broyeur: 3,
  broyeur_gros: 4,
  vapeur: -2,
  tension: 0,
  scie: -3,
  chauffe: -4,
  vent: -11,
  tempete: -3,
  mur: 0,
  chant: -13,
  effort: -6,
  elan: -9,
  frotte: 0,
  file: -31,
  pont: -9,
  vanne: -4,
  fuite: -7,
} as const;

/** Ce que la musique laisse d'elle-même quand un gros coup tombe tout près, et pendant combien de secondes. */
export const BOW: Partial<Record<ShotId, [number, number]>> = {
  canon: [0.62, 0.3],
  bordee: [0.4, 1],
  explosion: [0.55, 0.5],
  destruction: [0.3, 2.2],
  devore: [0.35, 1.6],
  fente: [0.4, 0.9],
  coup: [0.7, 0.25],
  passerelle: [0.6, 0.5],
  pose: [0.6, 0.6],
  retombee: [0.6, 0.4],
  bloc: [0.6, 0.6],
  ecroulement: [0.45, 2],
  grincement: [0.55, 1.5],
  geant_craque: [0.45, 1.2],
  geant_gemit: [0.6, 1.5],
  geant_coule: [0.45, 3],
  corne: [0.35, 3.2],
  alarme: [0.6, 1],
  cloche: [0.7, 0.9],
};

/** Les coups qui portent : de loin, il n'en reste qu'un roulement grave. Sa force. */
export const ROLL: Partial<Record<ShotId, number>> = { canon: 0.55, bordee: 0.9, explosion: 0.75, destruction: 1.3, ecroulement: 1, geant_craque: 0.8, geant_coule: 1, choc_3: 0.8, choc_2: 0.45, retombee: 0.35 };

/** Ce que l'endroit renvoie : combien, combien de fois, et jusqu'où en hertz. Le sable boit tout ; la faille rend coup pour coup. */
export const ECHO: Record<string, [number, number, number]> = {
  '': [0.12, 0.24, 850], sel: [0.05, 0.12, 700], dunes: [0.07, 0.15, 600], casse: [0.2, 0.32, 1300],
  faille: [0.5, 0.52, 1900], cheminees: [0.36, 0.44, 1700], port: [0.24, 0.34, 1400], cratere: [0.32, 0.48, 1100],
};

/** L'orchestre : force de chacun, en décibels, et à quelle distance il joue dans le hangar. */
export const ORCHESTRA: Record<Instrument, { db: number; room: number }> = {
  cordes: { db: -10, room: 1 },
  archet: { db: -5, room: 1 },
  orgue: { db: -8, room: 2 },
  corne: { db: -5, room: 1 },
  baryton: { db: -3, room: 1 },
  accord: { db: -6, room: 0 },
  etouffe: { db: -6, room: 0 },
  basse: { db: -8, room: 0 },
  pilon: { db: -2, room: 1 },
  fut: { db: -3, room: 1 },
  enclume: { db: -5, room: 2 },
  fouet: { db: -2, room: 1 },
  chaine: { db: -9, room: 0 },
  fracas: { db: -5, room: 2 },
  soupape: { db: -9, room: 1 },
  cloche: { db: -6, room: 2 },
  bourdon: { db: -13, room: 0 },
  souffle: { db: -15, room: 1 },
  montee: { db: -8, room: 1 },
  vielle: { db: -8, room: 0 },
  chien: { db: -6, room: 0 },
  choeur: { db: -9, room: 2 },
  ho: { db: -4, room: 1 },
  pieds: { db: -3, room: 0 },
  bidon: { db: -1, room: 0 },
};
/** Ce que chaque distance renvoie du hangar : contre l'ampli, au milieu, au fond. */
export const ROOMS = [0.1, 0.3, 0.7];

/** Mètres où une machine de cette taille perd la moitié de sa force. */
export const CARRY = [26, 40, 64];
/** Boucles de machines entendues ensemble, la mienne comprise. */
export const RIGS = 5;
/** Sons d'un coup en même temps, toutes tranches confondues. */
export const VOICES = 26;

export const gainOf = (db: number) => 10 ** (db / 20);
