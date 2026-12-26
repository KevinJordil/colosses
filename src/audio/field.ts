import type { Recipe } from './recipes';
import { Tape, type Mode } from './tape';

/** Ce qui entoure les machines : l'effort, le frottement, la distance, le sable et les géants qui ne dorment que d'un œil. */
const TAU = Math.PI * 2;
const sway = (turns: number, shift = 0) => (k: number) => 0.5 + 0.5 * Math.sin(TAU * (turns * k + shift));
const GIANT: Mode[] = [[41, 1.1, 0.7], [59, 1, 1], [83, 0.9, 1], [118, 0.75, 0.9], [167, 0.6, 0.7], [241, 0.42, 0.45], [352, 0.28, 0.25], [523, 0.16, 0.12]];

/**
 * La même chaudière quand elle force : l'échappement aboie, les bielles cognent, tout le bâti prend du jeu.
 * Se superpose au moteur de croisière, à la même allure ; seul, il ne tiendrait pas debout.
 */
function labour(kind: 'chenilles' | 'roues' | 'pattes', seed: number) {
  const [beats, body, breath] = { chenilles: [16, 58, 300], roues: [32, 84, 520], pattes: [12, 49, 250] }[kind];
  const t = new Tape(2.9, seed, true);
  for (let i = 0; i < beats; i++) {
    const s = (i * 2.9) / beats + 0.004 * t.rng();
    // Un temps sur quatre porte tout.
    const a = [1, 0.55, 0.78, 0.5][i % 4] * t.about(0.14);
    t.puff(s, 2.6 * a, 0.012, 1.3 / beats + 0.05, breath * t.about(0.08), 0.8).puff(s, 1.1 * a, 0.004, 0.05, breath * 2.7, 0.6);
    t.ring(s, body * t.about(0.03), 0.62 * a, 0.14, 0.35).ring(s, body * 2.1, 0.7 * a, 0.1, 0.25).ring(s, body * 3.7, 0.4 * a, 0.06, 0.2);
    if (i % 2) t.plate(s + 0.02, [240, 390, 205][['chenilles', 'roues', 'pattes'].indexOf(kind)] * t.about(0.06), 0.34 * a, 0.09, 0.5, 6);
  }
  if (kind === 'pattes') t.rub({ rate: (k) => 24 + 8 * sway(4)(k), amp: (k) => 0.4 * sway(4, 0.1)(k), modes: GIANT.map(([f, d, a]): Mode => [f * 2.4, d * 0.4, a]), rough: 0.7 });
  return t.crunch(2).cut(kind === 'roues' ? 2800 : 2300);
}

export const FIELD = {
  effort_chenilles: { n: 1, loop: true, make: (_, s) => labour('chenilles', s) },
  effort_roues: { n: 1, loop: true, make: (_, s) => labour('roues', s) },
  effort_pattes: { n: 1, loop: true, make: (_, s) => labour('pattes', s) },
  /** Lancée sur quelqu'un : tout ce qui est mal vissé tremble, et la vapeur ronfle. Coupé net par le choc. */
  elan: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.3, seed, true);
    t.noise({ kind: 'low', f: 240, q: 0.9, amp: (k) => 1.4 + 0.3 * sway(17)(k) }).noise({ f: 620, q: 0.7, amp: (k) => 0.8 + 0.3 * sway(23, 0.3)(k) });
    for (let i = 0; i < 44; i++) t.plate((i * 2.3) / 44 + 0.012 * t.rng(), [270, 410, 340, 520][i % 4] * t.about(0.08), 0.5 * t.about(0.6), 0.05, 0.4, 6);
    return t.crunch(1.8).cut(2800);
  } },
  /** Flanc contre flanc : l'acier laboure l'acier. */
  frotte: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.3, seed, true);
    const modes: Mode[] = [[143, 0.16, 0.7], [229, 0.14, 1], [361, 0.11, 0.9], [577, 0.08, 0.8], [911, 0.05, 0.6], [1460, 0.03, 0.35], [2230, 0.018, 0.18]];
    t.rub({ rate: (k) => 74 + 34 * sway(3)(k) + 26 * sway(7, 0.3)(k), amp: (k) => 0.55 + 0.45 * sway(5, 0.1)(k), modes, rough: 0.95 });
    t.noise({ f: (k) => 900 + 500 * sway(5, 0.1)(k), q: 0.7, amp: (k) => 0.35 + 0.35 * sway(5, 0.1)(k) });
    // Un rivet qui passe, une arête qui accroche.
    for (let i = 0; i < 17; i++) t.strike(3.3 * t.rng(), modes, 0.6 * t.rng(), 1900);
    return t.crunch(1.8).cut(3300);
  } },
  /** Du verre ? Non : de la vapeur qui s'échappe d'un tuyau crevé, par à-coups, jusqu'à ce que quelqu'un ferme. */
  fuite: { n: 4, make: (v, seed) => {
    const t = new Tape([1.5, 2, 1.2, 1.8][v], seed);
    t.noise({ f: (k) => 1900 - 900 * k + 130 * v, q: 0.6, amp: (k) => Math.min(1, k * 26) * (1 - k) ** 1.7 * (0.72 + 0.28 * Math.sin(k * (60 + 13 * v) + 9 * Math.sin(k * 7))) });
    t.noise({ kind: 'low', f: 420, q: 0.8, amp: (k) => 0.6 * Math.min(1, k * 20) * (1 - k) ** 2.4 });
    return t.crunch(1.2).cut(3600);
  } },
  /**
   * Un coup, de très loin : l'air a mangé tout ce qui claquait, il reste une poussée, puis le sol et les dunes qui la font rouler.
   * Se joue sous tous les gros bruits, d'autant plus fort qu'ils sont loin.
   */
  tonnerre: { n: 4, make: (v, seed) => {
    const t = new Tape([4.2, 3.6, 4.6, 3.9][v], seed);
    const hits = [[0, 1], [0.21 + 0.05 * v, 0.62], [0.55 + 0.07 * v, 0.5], [0.98 - 0.04 * v, 0.34], [1.5 + 0.1 * v, 0.24], [2.2, 0.13]];
    for (const [s, a] of hits) t.noise({ at: s, long: t.long - s, kind: 'low', f: (k) => (260 - 34 * s) * (1 - k) + 60, q: 0.8, amp: (k) => 2.2 * a * Math.min(1, k * (s ? 9 : 55)) * (1 - k) ** 3.4 });
    t.ring(0.004, 43 + 3 * v, 1.2, 0.7, 0.5).ring(0.01, 71, 0.6, 0.4, 0.4);
    return t.crunch(1.4).cut(430).cut(700);
  } },
  /** Le sable qui file au ras du sol. Ça ne siffle pas : ça crisse doucement, et ça passe. */
  file: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(6.1, seed, true);
    t.noise({ f: (k) => 1750 + 500 * sway(4, 0.2)(k), q: 0.45, amp: (k) => 0.25 + 0.75 * (sway(5)(k) * sway(3, 0.4)(k)) ** 1.5 });
    t.noise({ f: (k) => 760 + 200 * sway(3)(k), q: 0.6, amp: (k) => 0.3 * sway(5, 0.05)(k) * sway(2, 0.3)(k) });
    return t.cut(3000).cut(3400);
  } },
  /** Une tôle mal tenue que le vent claque. */
  bat: { n: 4, make: (v, seed) => {
    const t = new Tape(1.7, seed);
    let s = 0;
    for (let i = 0; i < 3 + v; i++) {
      const a = t.about(0.5) * (1 - 0.12 * i);
      t.strike(s, [[128, 0.24, 0.9], [201, 0.2, 1], [318, 0.16, 0.9], [494, 0.11, 0.6], [760, 0.07, 0.4], [1180, 0.04, 0.2]].map(([f, d, x]): Mode => [f * (1 + 0.09 * v), d, x]), 0.8 * a, 1500).puff(s, 0.8 * a, 0.002, 0.03, 700, 0.6);
      s += (0.13 + 0.2 * t.rng()) * t.about(0.3);
      if (s > 1.4) break;
    }
    return t.crunch(1.4).cut(2600);
  } },
  /** Un géant couché : le soleil tourne, le fer travaille, l'air se promène dans des couloirs où il n'y a plus personne. */
  geant_dort: { n: 5, make: (v, seed) => {
    const t = new Tape([4.4, 3.6, 5, 3.9, 4.6][v], seed);
    const k = [1, 1.16, 0.84, 1.07, 0.93][v];
    const breath = (x: number) => Math.sin(x * Math.PI) ** 1.2;
    t.rub({ long: t.long - 0.9, rate: (x) => (8 + 5 * Math.sin(x * (3 + v)) ** 2) * k, amp: (x) => breath(x) * (0.7 + 0.3 * Math.sin(x * 17 + v)), modes: GIANT.map(([f, d, a]): Mode => [f * k, d, a]), rough: 0.7 });
    for (const [f, a] of [[62, 1], [93, 0.8], [139, 0.45]]) t.noise({ f: (x) => f * k * (0.96 + 0.07 * breath(x)), q: 24, amp: (x) => 1.1 * a * breath(x) });
    if (v % 2) t.strike(t.long * 0.55, GIANT.map(([f, d, a]): Mode => [f * 1.7 * k, d * 1.2, a]), 0.9, 500);
    const dry = new Tape(t.long, 3).mix(t);
    return t.mix(dry, 0.29, 0.35).mix(dry, 0.53, 0.18).crunch(1.3).cut(1000);
  } },
} satisfies Record<string, Recipe>;
