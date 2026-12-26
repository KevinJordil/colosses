import type { Recipe } from './recipes';
import { Tape, type Mode } from './tape';
import { shout, type Vowel } from './throats';

/**
 * Le pont, pendant un abordage : on n'est plus une machine de trente mètres mais un homme debout sur de la tôle.
 * Tout est petit, proche et sec : des bottes, des clés, des gorges ; la vapeur et le vent sont derrière.
 */
const TAU = Math.PI * 2;
const sway = (turns: number, shift = 0) => (k: number) => 0.5 + 0.5 * Math.sin(TAU * (turns * k + shift));
/** Une plaque de pont rivée sur ses poutres : elle répond, mais elle ne chante pas. */
const FLOOR: Mode[] = [[96, 0.13, 0.7], [171, 0.12, 1], [254, 0.1, 0.9], [388, 0.08, 0.7], [571, 0.06, 0.5], [842, 0.04, 0.35], [1310, 0.025, 0.25]];
const pitched = (modes: Mode[], k: number) => modes.map(([f, d, a]): Mode => [f * k, d, a]);

/** Ce qu'ils crient. Personne ne comprendra jamais quoi. */
const CRIES: { from: Vowel; to: Vowel; f: number; long: number; men: number; bend: (k: number) => number }[] = [
  { from: 'o', to: 'o', f: 138, long: 0.42, men: 1, bend: (k) => 0.84 + 0.4 * Math.sin(Math.min(1, k * 2.4) * 1.9) - 0.3 * k },
  { from: 'a', to: 'a', f: 164, long: 0.6, men: 1, bend: (k) => 1.18 - 0.42 * k ** 1.6 },
  { from: 'e', to: 'o', f: 146, long: 0.5, men: 2, bend: (k) => 0.9 + 0.32 * Math.sin(k * 2.6) },
  { from: 'a', to: 'e', f: 172, long: 0.75, men: 1, bend: (k) => 0.82 + 0.45 * k - 0.36 * k ** 4 },
  { from: 'o', to: 'a', f: 122, long: 0.55, men: 3, bend: (k) => 0.92 + 0.26 * Math.sin(k * 2.2) },
  { from: 'm', to: 'o', f: 112, long: 0.34, men: 1, bend: (k) => 1.25 - 0.55 * k },
  { from: 'a', to: 'o', f: 181, long: 0.95, men: 1, bend: (k) => 1.22 - 0.62 * k ** 1.3 },
];

export const DECK = {
  /** Une botte cloutée sur de la tôle : le talon, puis la semelle qui racle. */
  botte: { n: 7, make: (v, seed) => {
    const t = new Tape(0.34, seed);
    const k = [1, 1.13, 0.91, 1.22, 0.96, 1.07, 0.86][v];
    t.strike(0, pitched(FLOOR, k), 0.7, 900).ring(0, 82 * k, 0.8, 0.07, 0.6).puff(0, 1, 0.0012, 0.018, 760, 0.6);
    const toe = 0.055 + 0.012 * (v % 4);
    t.strike(toe, pitched(FLOOR, k * 1.09), 0.3, 1100).puff(toe, 0.42, 0.004, 0.035, 1500, 0.5);
    for (let i = 0; i < 3; i++) t.ring(toe + 0.03 * t.rng(), 1700 + 900 * t.rng(), 0.05 * t.rng(), 0.012);
    return t.crunch(1.3).cut(3400);
  } },
  /** Une clé à molette sur quelqu'un : le mat du corps d'abord, le fer ensuite, et la plaque de fortune qu'il portait dessous. */
  cogne: { n: 5, make: (v, seed) => {
    const t = new Tape(0.5, seed);
    t.ring(0, 104 - 5 * v, 1.3, 0.09, 0.9).ring(0, 187, 0.6, 0.06, 0.5).puff(0, 1.8, 0.0015, 0.04, 430, 0.6).puff(0, 1, 0.0006, 0.009, 2200, 0.6);
    t.plate(0.003, [560, 690, 480, 620, 745][v], 0.5, 0.15, 0.25, 6);
    if (v % 2) t.bounce(0.12, 760, 0.16, { gap: 0.08, count: 4 });
    return t.crunch(1.8).cut(4000);
  } },
  /** Un coup de pied au ventre : du cuir et de l'air qui sort. */
  ruade: { n: 3, make: (v, seed) => {
    const t = new Tape(0.6, seed);
    t.ring(0, 74 + 6 * v, 1.6, 0.13, 1).puff(0, 2, 0.002, 0.06, 360, 0.6).puff(0, 0.9, 0.0008, 0.014, 1500, 0.6);
    shout(t, 0.03, 0.24, 0.42, { men: 1, f: 118 + 9 * v, from: 'm', to: 'o', rasp: 0.9, bend: (k) => 1.2 - 0.6 * k, force: (k) => Math.min(1, k * 14) * (1 - k) ** 1.4 });
    return t.crunch(1.6).cut(3200);
  } },
  /** Quelqu'un tombe sur la tôle : les genoux, le corps, et ce qu'il tenait. */
  tombe: { n: 3, make: (v, seed) => {
    const t = new Tape(1.1, seed);
    for (const [s, a] of [[0, 0.6], [0.14 + 0.03 * v, 1]]) t.strike(s, pitched(FLOOR, 0.9 + 0.06 * v), 0.9 * a, 700).ring(s, 68, 1.2 * a, 0.12, 0.8).puff(s, 1.3 * a, 0.003, 0.06, 420, 0.6);
    t.bounce(0.27, 540 + 90 * v, 0.4, { gap: 0.16, keep: 0.6, count: 7 });
    return t.crunch(1.5).cut(3600);
  } },
  /** Le tromblon du capitaine, tout près : la poudre claque, la mitraille crépite plus loin, et la tôle du pont renvoie tout. */
  tromblon: { n: 4, make: (v, seed) => {
    const t = new Tape(0.95, seed);
    t.puff(0, 3, 0.0005, 0.016, 2700, 0.4).puff(0.001, 2.6, 0.001, 0.085, 880, 0.4).ring(0, 112 + 7 * v, 1.7, 0.13, 1.5).ring(0.002, 61, 1, 0.16, 0.8);
    t.strike(0.012, pitched(FLOOR, 0.86), 0.5, 1300);
    for (let i = 0; i < 9; i++) t.plate(0.05 + 0.2 * t.rng() ** 1.6, 700 + 1300 * t.rng(), 0.16 * t.rng(), 0.05, 0.3, 4);
    t.noise({ at: 0.02, long: 0.85, kind: 'low', f: (k) => 1500 * (1 - k) ** 2 + 220, q: 0.6, amp: (k) => 0.7 * Math.min(1, k * 30) * (1 - k) ** 2.6 });
    return t.crunch(2.2).dusk(8000, 1800, 0.12);
  } },
  /** Des voix d'hommes, dans la vapeur. On les entend de derrière un mur de bruit : il ne reste que la gorge. */
  cri: { n: CRIES.length, make: (v, seed) => {
    const { long, men, f, from, to, bend } = CRIES[v];
    const t = new Tape(long + 0.45, seed);
    shout(t, 0, long, 0.8, { men, f, from, to, bend, rasp: 0.85, loose: 0.05, force: (k) => Math.min(1, k * 16) * Math.min(1, (1 - k) * 4.5) });
    // La cloison d'en face le renvoie.
    const dry = new Tape(t.long, 1).mix(t);
    return t.mix(dry, 0.063, 0.32).mix(dry, 0.117, 0.18).mix(dry, 0.191, 0.1).crunch(1.7).cut(2100).cut(2600).cut(170, 'high');
  } },
  /** Une chaîne que le roulis promène sur le pont, un croc qui tape contre un montant. */
  chaine: { n: 4, make: (v, seed) => {
    const t = new Tape([1.1, 0.8, 1.4, 0.9][v], seed);
    if (v === 3) t.bounce(0, 330, 0.8, { gap: 0.21, keep: 0.78, count: 6, fade: 0.2 });
    else for (let i = 0; i < 9 + 4 * v; i++) t.plate((t.long - 0.25) * (i / (9 + 4 * v)) ** (v ? 1 : 1.5) * t.about(0.08), (610 + 90 * v) * t.about(0.2), 0.4 * Math.sin(Math.PI * Math.min(1, 0.15 + i / (9 + 4 * v))) * t.about(0.5), 0.07, 0.35, 5);
    return t.cut(3600);
  } },
  /** Les passerelles retombent : deux tonnes de tôle à plat, puis les crochets qui mordent. */
  passerelle: { n: 2, make: (v, seed) => {
    const t = new Tape(1.9, seed);
    for (const [s, a] of [[0, 1], [0.19 + 0.05 * v, 0.55]]) t.strike(s, [[63, 0.8, 0.8], [92, 0.74, 1], [147, 0.6, 1], [231, 0.5, 0.9], [352, 0.4, 0.75], [540, 0.27, 0.6], [830, 0.17, 0.5], [1290, 0.1, 0.4], [2050, 0.06, 0.3]], 0.75 * a, 2300).ring(s, 51 + 4 * v, 1.5 * a, 0.36, 1).puff(s, 2.4 * a, 0.0008, 0.05, 1100, 0.4);
    t.buckle({ at: 0.03, long: 0.4, count: 12, amp: 0.6, low: 260, high: 1500 }).bounce(0.42, 420, 0.4, { gap: 0.17, count: 5, fade: 0.16 });
    return t.crunch(1.9).dusk(7000, 1300, 0.45);
  } },
  /** Le fond, tant qu'on est là-haut : le vent entre les deux coques, les câbles qui travaillent, une fuite quelque part. */
  pont: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(6.7, seed, true);
    t.noise({ kind: 'low', f: (k) => 210 + 120 * sway(3)(k), q: 0.8, amp: (k) => 0.7 + 0.5 * sway(2, 0.3)(k) });
    t.noise({ f: (k) => 410 + 130 * sway(2, 0.1)(k) + 50 * sway(5, 0.4)(k), q: 5, amp: (k) => 0.5 * sway(3, 0.2)(k) ** 2 });
    t.noise({ f: 1700, q: 0.6, amp: (k) => 0.07 + 0.05 * sway(23)(k) });
    // Les deux coques se frottent au bout des câbles.
    t.rub({ rate: (k) => 13 + 6 * sway(3, 0.6)(k), amp: (k) => 0.12 * (sway(2, 0.7)(k) * sway(3, 0.2)(k)) ** 2, modes: [[74, 0.4, 0.8], [118, 0.36, 1], [187, 0.3, 0.9], [276, 0.22, 0.6], [431, 0.14, 0.4]], rough: 0.6 });
    for (let i = 0; i < 11; i++) t.plate(6.7 * t.rng(), 700 * t.about(0.25), 0.1 * t.rng(), 0.06, 0.4, 4);
    return t.cut(2400);
  } },
  /** Le volant de la vanne : il grince à chaque quart de tour, et la pression monte derrière. */
  vanne: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.2, seed, true);
    for (let i = 0; i < 4; i++) {
      t.rub({ at: 0.8 * i + 0.05, long: 0.55, rate: (k) => 48 + 22 * k + 5 * i, amp: (k) => Math.sin(k * Math.PI) ** 0.8, modes: [[232, 0.1, 0.8], [349, 0.1, 1], [561, 0.08, 0.8], [887, 0.05, 0.5], [1330, 0.03, 0.25]], rough: 0.5 });
      t.plate(0.8 * i + 0.66, 290 * t.about(0.05), 0.55, 0.1, 0.4, 6).puff(0.8 * i + 0.66, 0.5, 0.001, 0.02, 1100);
    }
    t.noise({ f: 1250, q: 0.7, amp: (k) => 0.35 + 0.12 * sway(31)(k) }).noise({ kind: 'low', f: 260, amp: (k) => 0.6 + 0.3 * sway(8, 0.2)(k) });
    return t.crunch(1.4).cut(3000);
  } },
} satisfies Record<string, Recipe>;
