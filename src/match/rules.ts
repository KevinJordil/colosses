import { PLAY_RADIUS } from '../terrain';

/** Les règles en deux phrases. Tout le reste s'en déduit. */
export const RULES = 'Mange le désert, puis les autres. À la fin, une seule vie : le dernier debout gagne.';

/** Durées proposées, en minutes. */
export const LENGTHS = [10, 20] as const;
/** Secondes avant de pouvoir rouler. */
export const COUNT = 4;
/** Rayon du dernier cercle. */
export const LAST = 200;
/** Rayon du premier arrêt. */
export const FIRST = PLAY_RADIUS * 0.3;
const OUT = PLAY_RADIUS + 70;

/** Secondes de jeu avant la dernière vie : une minute avant l'heure dite. Après, il n'y a plus d'horloge. */
export const siren = (minutes: number) => minutes * 60 - 60;
/**
 * Combien de temps avant la sirène la tempête se referme.
 * Plus tôt, les premières rencontres arrivent quand il reste le temps de s'en remettre.
 * Le mur avance à 5,1 m/s puis à 2,6. La plus lente des grosses fait 8,2 m/s, 7,2 dans le mur : même rattrapée, elle en ressort toujours.
 */
export const closing = (_minutes: number) => 280;

/**
 * La dernière vie, en secondes après la sirène. Le cercle attend, se resserre, puis se ferme pour de bon :
 * deux joueurs qui se fuient finissent par se rencontrer.
 * `wait` : la sirène attend jusque-là la fin d'un abordage en cours.
 */
export const FINALE = { wait: 60, hold: 50, tight: 100, radius: 75, shut: 140, dark: 165, most: 210 };
/** Au premier du classement, tant de coque en plus pour la dernière vie ; au dernier, rien ; les autres entre les deux. */
export const BOON = 0.25;
/** À deux, moitié moins : sinon le plus lourd gagne presque toujours. */
export const boonOf = (place: number, count: number) => 1 + (count > 1 ? ((count > 2 ? BOON : BOON / 2) * (count - 1 - place)) / (count - 1) : 0);

/** Les dormeurs se découvrent plus vite dans une partie courte. */
export const hasteOf = (minutes: number) => (minutes >= 15 ? 1 : minutes / 25);
/** Ce que coûtent les niveaux : la taille 2 vers quatre minutes, la taille 3 vers onze, sur une partie de vingt. */
export const costOf = (minutes: number) => (minutes >= 15 ? 2.9 : 1.65);

export type Phase = 'compte' | 'libre' | 'referme' | 'dernier' | 'fini';

export interface Moment {
  phase: Phase;
  /** Secondes avant la dernière vie, puis zéro. */
  left: number;
  /** Secondes depuis la sirène. */
  late: number;
  /** Rayon de sable encore calme. Infini tant que le mur n'est pas levé. */
  wall: number;
  /** De 0 à 1 : la tempête ordinaire se calme et part dans le mur. */
  gathered: number;
}

/**
 * L'état du mur à un instant donné. Fonction pure du temps, comme la météo :
 * tout le monde voit le même, même celui qui arrive en cours de route.
 */
export function momentAt(time: number, minutes: number): Moment {
  const end = COUNT + siren(minutes);
  const left = Math.max(0, end - time);
  const late = Math.max(0, time - end);
  const span = closing(minutes);
  const t = 1 - left / span;
  const gathered = Math.min(1, Math.max(0, (t + 0.12) / 0.12));
  if (time < COUNT) return { phase: 'compte', left: siren(minutes), late, wall: Infinity, gathered: 0 };
  if (t < 0) return { phase: 'libre', left, late, wall: Infinity, gathered };
  // Il avance, il s'arrête le temps de souffler, puis il ferme.
  const ease = (at: number, from: number, to: number) => Math.min(1, Math.max(0, (at - from) / (to - from)));
  const { hold, tight, radius, shut, dark } = FINALE;
  const wall = OUT - (OUT - FIRST) * ease(t, 0, 0.68) - (FIRST - LAST) * ease(t, 0.74, 1) - (LAST - radius) * ease(late, hold, tight) - radius * ease(late, shut, dark);
  return { phase: left > 0 ? 'referme' : 'dernier', left, late, wall, gathered };
}

/** Part de la coque perdue par seconde, une fois bien pris dans le mur. */
export const wearAt = (moment: Moment) => (moment.phase === 'dernier' ? 0.035 : 0.02);
/** Secondes dans le mur avant le premier dégât, puis jusqu'à l'usure entière : le temps de comprendre et de faire demi-tour. */
const NOTICE = 4;
const ONSET = 14;
/** De 0 à 1 : ce que le mur ronge après `lost` secondes dedans. */
export const biteOf = (lost: number) => Math.min(1, Math.max(0, (lost - NOTICE) / ONSET));
/** Secondes à l'abri du mur après un abordage : au moins ça, et autant qu'il en faut pour rentrer. */
export const SPARE = 10;
const LONGEST = 75;
/** Tant qu'il l'épargne, il la pousse aussi vers le centre : tant de fois sa vitesse. */
export const TAIL = 1.5;
/**
 * Le temps d'épargne d'une machine à `far` du centre, qui roule à `pace` : elle fait demi-tour, puis rattrape le mur, qui recule devant elle.
 * On compte large : personne ne gagne un abordage pour mourir juste après.
 */
export function spareOf(far: number, pace: number, wallIn: (seconds: number) => number) {
  for (let t = 0; t < LONGEST; t++) if (far - pace * TAIL * 0.7 * t <= wallIn(t + 6)) return Math.max(SPARE, t + 6);
  return LONGEST;
}
/** Ce que le mur laisse de vitesse : assez pour toujours pouvoir en sortir. */
export const MIRE = 0.88;
