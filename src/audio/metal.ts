import type { Recipe } from './recipes';
import { Tape, type Mode } from './tape';

/**
 * Les chocs entre machines. Un choc n'est pas un son mais une suite : la tranche qui touche, la masse qui arrive derrière,
 * la tôle qui plie, ce qui est arraché et qui retombe, et la coque qui résonne longtemps après. Chaque morceau est gravé à part,
 * en plusieurs versions ; crash.ts les assemble selon qui frappe qui. Il y a donc des milliers de chocs différents.
 */
const TAU = Math.PI * 2;

/** Une coque de quarante mètres, vide, fermée par des cloisons. Rien d'accordé là-dedans. `k` : plus petit, plus aigu. */
const hull = (k: number, long: number): Mode[] =>
  [[37, 1, 0.8], [52, 0.96, 0.9], [67, 0.92, 0.95], [88, 0.86, 1], [109, 0.8, 0.95], [139, 0.74, 1], [173, 0.66, 0.95], [221, 0.6, 0.95], [278, 0.53, 0.9], [351, 0.46, 0.86], [446, 0.4, 0.8], [563, 0.34, 0.76], [718, 0.28, 0.7], [905, 0.23, 0.62], [1162, 0.18, 0.55], [1490, 0.14, 0.48], [1930, 0.1, 0.4], [2480, 0.075, 0.34], [3170, 0.055, 0.28]].map(([f, d, a]) => [f * k, long * d, a]);

/** Le coup lui-même. `size` de 0 à 2 : des bidons qui se cognent, ou deux immeubles. */
function crash(size: number, v: number, seed: number) {
  const t = new Tape([1.15, 1.6, 2.3][size], seed);
  const k = [1.75, 1.22, 0.86][size] * [1, 1.09, 0.93, 1.16][v];
  // La tranche touche : moins d'un millième de seconde.
  t.puff(0, 2.6, 0.0004, 0.007, 4200, 0.5).puff(0, 2.8, 0.0006, 0.022, 2100, 0.4);
  t.strike(0, hull(k, [0.7, 1.05, 1.6][size]), 0.62, [3600, 2900, 2300][size], 0.12);
  // Ça se déchire tout de suite, et ça racle encore un peu.
  t.noise({ at: 0.002, long: [0.22, 0.34, 0.5][size], f: (x) => [2700, 2200, 1800][size] * (1 - 0.65 * x), q: 0.5, amp: (x) => 1.5 * (1 - x) ** 2.4 * (0.65 + 0.35 * Math.sin(x * [40, 52, 61][size] + v * 2)) });
  t.buckle({ at: 0.006, long: [0.3, 0.45, 0.7][size], count: [18, 26, 34][size], amp: 1.1, low: 210 * k, high: 1500, tight: 2.2 });
  // Le deuxième contact : elles se sont repoussées, elles retombent l'une sur l'autre.
  const again = [0.17, 0.24, 0.33][size] * [1, 1.25, 0.86, 1.1][v];
  t.strike(again, hull(k * 1.31, [0.5, 0.75, 1.1][size]), [0.24, 0.27, 0.3][size], 1700).puff(again, 0.9, 0.001, 0.03, 1300, 0.5);
  t.crunch([2, 2.2, 2.4][size]).dusk([9500, 9000, 8200][size], [1500, 1200, 950][size], [0.2, 0.27, 0.36][size]);
  // La masse arrive derrière : le grave est un coup à part, un peu après. C'est lui qu'on prend dans le ventre.
  // On l'ajoute une fois la tôle écrasée : sinon il la mange.
  const weight = new Tape(t.long, seed + 7);
  const late = [0.016, 0.03, 0.05][size] * [1, 1.35, 0.8, 1.15][v];
  const deep = [72, 53, 41][size] * [1, 0.94, 1.07, 0.98][v];
  weight.ring(0, deep * 2.1, 0.8, 0.1, 0.9).ring(late, deep, 1, [0.32, 0.48, 0.72][size], 1).ring(late, deep * 2.02, 0.6, [0.2, 0.3, 0.42][size], 0.7);
  weight.puff(late, 1.6, 0.002, [0.1, 0.17, 0.26][size], [560, 430, 340][size], 0.5).ring(again, deep * 1.2, 0.34, 0.22, 0.7);
  // Et le sable, soufflé tout autour, retombe.
  weight.noise({ at: late, long: [0.7, 1.1, 1.8][size], kind: 'low', f: (x) => 900 * (1 - x) ** 2 + 150, q: 0.6, amp: (x) => 0.55 * Math.min(1, x * 30) * (1 - x) ** 2.2 });
  return t.mix(weight.crunch(1.5), 0, [0.5, 0.56, 0.62][size]);
}

/** Un couvercle qui tourne sur sa tranche : de plus en plus vite, de plus en plus bas, puis plus rien. */
function lid(t: Tape, s: number, f: number, amp: number, long: number) {
  for (let k = 0; k < 1; ) {
    t.plate(s + k * long, f * (1 + 0.16 * k) * t.about(0.02), amp * (1 - k) ** 0.7 * t.about(0.2), 0.05 + 0.1 * (1 - k), 0.45, 5);
    k += (0.12 * (1 - k) ** 0.75 + 0.021) / long;
  }
}

export const METAL = {
  choc_1: { n: 4, make: (v, s) => crash(0, v, s) },
  choc_2: { n: 4, make: (v, s) => crash(1, v, s) },
  choc_3: { n: 4, make: (v, s) => crash(2, v, s) },
  /** La tôle qui plie, après le coup : elle résiste, elle claque, elle gémit en se couchant. */
  plie: { n: 5, make: (v, seed) => {
    const long = [0.9, 1.3, 0.7, 1.6, 1.1][v];
    const t = new Tape(long + 0.4, seed);
    const k = [1, 0.8, 1.25, 0.7, 1.08][v];
    t.buckle({ long, count: Math.round(46 * long), amp: 1.2, low: 170 * k, high: 1300 * k, fade: 0.09, tight: 1.6 });
    // Le fer chante en pliant : la note descend tant que ça cède.
    const modes = hull(3.1 * k, 0.24).slice(0, 11).map(([f, d, a]): Mode => [f, d, a]);
    t.rub({ at: 0.03, long: long * 0.85, rate: (x) => (74 - 46 * x) * (1 + 0.2 * Math.sin(x * 13 + v)), amp: (x) => 0.5 * Math.min(1, x * 12) * (1 - x) ** 1.1 * (0.6 + 0.4 * Math.sin(x * 21 + v * 1.7)), modes, rough: 0.8 });
    if (v % 2) t.strike(long * 0.62, hull(2.2 * k, 0.4), 0.5, 1700).puff(long * 0.62, 0.7, 0.0008, 0.02, 1700, 0.5);
    return t.crunch(1.9).dusk(6800, 1500, 0.6);
  } },
  /** Ce qui a été arraché retombe : boulons, plaques, un fût, et parfois un couvercle qui n'en finit pas de tourner. */
  debris: { n: 6, make: (v, seed) => {
    const t = new Tape([2.4, 2.9, 2.1, 3.1, 2.6, 2.3][v], seed);
    const last = t.long - 0.9;
    for (let i = 0; i < [9, 7, 12, 6, 10, 8][v]; i++) {
      const s = last * t.rng() ** 1.5;
      const heavy = t.rng() < 0.4;
      t.bounce(s, heavy ? 190 + 260 * t.rng() : 620 + 1500 * t.rng(), (heavy ? 0.9 : 0.42) * (1 - (0.5 * s) / last), { gap: heavy ? 0.24 : 0.13, keep: 0.5 + 0.2 * t.rng(), count: heavy ? 5 : 9, fade: heavy ? 0.17 : 0.06, dull: heavy ? 0.3 : 0.2 });
      if (heavy) t.puff(s, 0.7, 0.003, 0.07, 420, 0.6);
    }
    if (v === 1) lid(t, 0.7, 520, 0.5, 1.6);
    if (v === 3) lid(t, 0.9, 330, 0.6, 2);
    if (v === 4) for (let i = 0; i < 5; i++) t.strike(0.35 + 0.31 * i * t.about(0.12), hull(3.4, 0.35).slice(0, 9), 0.55 * 0.72 ** i, 900).puff(0.35 + 0.31 * i, 0.5 * 0.7 ** i, 0.002, 0.04, 500);
    // Et le sable, qui retombe sur tout ça.
    t.noise({ at: 0.05, long: t.long - 0.1, f: 1900, q: 0.5, amp: (x) => 0.1 * Math.min(1, x * 6) * (1 - x) ** 2 });
    return t.crunch(1.4).cut(6200);
  } },
  /** Toute la coque a pris le coup et n'en finit pas : c'est la queue, grave, qui bat et qui gémit. */
  coque: { n: 4, make: (v, seed) => {
    const t = new Tape(3.4, seed);
    const k = [1, 1.13, 0.9, 1.05][v];
    t.strike(0, hull(1.05 * k, 3.3), 1, 520).strike([0.07, 0.11, 0.09, 0.05][v], hull(1.47 * k, 2.6), 0.4, 700);
    // Une cloison travaille encore, tout au fond.
    t.rub({ at: 0.35, long: 2, rate: (x) => 17 - 8 * x + 3 * Math.sin(x * 9 + v), amp: (x) => 0.1 * Math.sin(x * Math.PI) ** 1.6, modes: hull(2 * k, 0.5).slice(1, 8), rough: 0.6 });
    // Le métal ne reste pas immobile en sonnant : il tremble, et le son avec.
    t.data.forEach((x, i) => (t.data[i] = x * (0.86 + 0.14 * Math.sin((TAU * i * (5.1 + v)) / 32000 + v))));
    return t.crunch(1.3).cut(1500);
  } },

  // --- Ce qui touche : le train de chacun a sa voix, et ce qu'on percute aussi
  /** Les chenilles fouettent : les maillons sautent les uns sur les autres. */
  maillons: { n: 4, make: (v, seed) => {
    const t = new Tape(1.1, seed);
    for (let i = 0; i < 15; i++) {
      const s = 0.02 + 0.05 * i ** 1.12 * t.about(0.12);
      const a = (1 - i / 17) * t.about(0.4);
      t.strike(s, [[148, 0.1, 0.9], [263, 0.12, 1], [412, 0.1, 0.8], [655, 0.07, 0.7], [1040, 0.05, 0.5], [1720, 0.03, 0.4]].map(([f, d, x]): Mode => [f * [1, 1.12, 0.9, 1.05][v], d, x]), 0.8 * a, 2400).puff(s, 1 * a, 0.0008, 0.015, 1500, 0.6);
    }
    return t.crunch(1.8).cut(4200);
  } },
  /** Les roues : le caoutchouc encaisse, la jante cogne, le pneu hurle un quart de seconde. */
  jantes: { n: 4, make: (v, seed) => {
    const t = new Tape(1.2, seed);
    for (const [s, a] of [[0, 1], [0.09 + 0.02 * v, 0.7], [0.27 + 0.03 * v, 0.4]]) t.ring(s, 92 - 6 * v, 1.3 * a, 0.17, 0.5).ring(s, 171, 0.6 * a, 0.1, 0.3).puff(s, 1.4 * a, 0.004, 0.06, 420, 0.7).strike(s, [[318, 0.3, 1], [497, 0.26, 0.8], [811, 0.18, 0.6], [1277, 0.1, 0.4]], 0.45 * a, 1900);
    t.rub({ at: 0.03, long: 0.42, rate: (x) => 330 - 150 * x + 20 * v, amp: (x) => 0.6 * Math.min(1, x * 9) * (1 - x) ** 1.4, modes: [[410, 0.02, 1], [660, 0.016, 0.8], [1010, 0.012, 0.6], [1500, 0.01, 0.3]], rough: 0.9 });
    return t.crunch(1.7).dusk(4600, 1500, 0.4);
  } },
  /** Les pattes : le vérin se tasse d'un coup, l'articulation cogne en butée, puis l'huile et la vapeur s'échappent. */
  verins: { n: 4, make: (v, seed) => {
    const t = new Tape(1.4, seed);
    t.strike(0, hull(2.1, 0.5).slice(0, 14), 0.8, 1600).ring(0.004, 66 + 4 * v, 1.4, 0.24, 0.8);
    t.rub({ at: 0.05, long: 0.5, rate: (x) => 44 - 22 * x, amp: (x) => 0.9 * (1 - x) ** 0.8, modes: hull(3 + 0.2 * v, 0.2).slice(1, 11), rough: 0.7 });
    const stop = 0.34 + 0.05 * v;
    t.strike(stop, hull(1.7, 0.4).slice(0, 13), 0.8, 1300).puff(stop, 1.3, 0.001, 0.04, 900, 0.5);
    t.noise({ at: stop, long: 1.4 - stop, f: (x) => 1900 - 900 * x, q: 0.6, amp: (x) => 0.55 * Math.min(1, x * 14) * (1 - x) ** 2 });
    return t.crunch(1.7).cut(3800);
  } },
  /** Contre un mur : ça ne sonne pas, ça éclate. Du béton, des briques, et du gravier qui dégringole. */
  mur_choc: { n: 4, make: (v, seed) => {
    const t = new Tape(2.2, seed);
    t.puff(0, 3, 0.0008, 0.05, 1500, 0.4).puff(0.01, 3, 0.004, 0.24, 430, 0.5).ring(0, 61 + 5 * v, 1.9, 0.36, 1).ring(0, 127, 1, 0.16, 0.6);
    for (let i = 0; i < 24; i++) {
      const s = 0.03 + 1.5 * t.rng() ** 2;
      const a = (1 - s / 1.7) * t.about(0.5);
      // Une brique : un son mat, très court, sans note.
      t.ring(s, 300 + 500 * t.rng(), 0.5 * a, 0.03, 0.2).puff(s, 1.4 * a, 0.0008, 0.02 + 0.02 * t.rng(), 900 + 1600 * t.rng(), 0.7);
    }
    t.noise({ at: 0.03, long: 2, f: (x) => 2300 - 1500 * x, q: 0.5, amp: (x) => 0.5 * Math.min(1, x * 25) * (1 - x) ** 2.6 });
    return t.crunch(2.1).dusk(6500, 1400, 0.5);
  } },
} satisfies Record<string, Recipe>;
