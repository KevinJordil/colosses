import { DECK } from './deck';
import { FIELD } from './field';
import { METAL } from './metal';
import { Tape, type Mode } from './tape';

/**
 * Tous les sons du jeu, gravés une fois au chargement. Aucun fichier : que des tôles frappées, du souffle et du frottement.
 * Couleur commune : lourd, sourd, rouillé. Rien d'aigu qui dure, rien d'électronique.
 */
export interface Recipe {
  /** Versions tirées au sort, pour qu'un son répété ne lasse pas. */
  n: number;
  loop?: boolean;
  /** `v` : numéro de la version ; `seed` : son hasard à lui. */
  make(v: number, seed: number): Tape;
}

const TAU = Math.PI * 2;
/** Une onde lente qui se raccorde au bout de la boucle. */
const sway = (turns: number, shift = 0) => (k: number) => 0.5 + 0.5 * Math.sin(TAU * (turns * k + shift));
const fall = (k: number) => (1 - k) ** 2;

/** La charpente d'un immeuble, une grande tôle, un câble. */
const BEAMS: Mode[] = [[92, 0.3, 0.45], [147, 0.28, 0.8], [233, 0.22, 1], [371, 0.17, 1], [590, 0.11, 0.8], [910, 0.07, 0.5], [1480, 0.04, 0.25]];
const SHEET: Mode[] = [[210, 0.13, 0.5], [335, 0.12, 0.8], [540, 0.1, 1], [830, 0.08, 0.8], [1290, 0.055, 0.55], [1980, 0.035, 0.3]];
const ROPE: Mode[] = [[118, 0.26, 0.4], [196, 0.24, 0.8], [312, 0.2, 1], [505, 0.15, 0.8], [790, 0.09, 0.5], [1240, 0.05, 0.25]];

/** Une chaudière qui cogne : quatre cylindres mal réglés, jamais deux pareils. `size` de 0 à 2. */
function engine(kind: 'chenilles' | 'roues' | 'pattes', size: number, seed: number) {
  const fire = { chenilles: [12, 7.6, 5], roues: [19, 12.5, 8.2], pattes: [9.5, 6.4, 4.2] }[kind][size];
  const count = Math.round((fire * 3) / 8) * 8;
  const t = new Tape(count / fire, seed, true);
  const body = { chenilles: [104, 74, 56], roues: [122, 88, 66], pattes: [92, 66, 50] }[kind][size];
  const power = [1, 0.66, 0.86, 0.56];
  const late = [0, 0.05, -0.04, 0.07];
  // Le foyer ronfle dessous, sans à-coup.
  t.noise({ kind: 'low', f: [420, 330, 260][size], q: 0.6, amp: (k) => (kind === 'pattes' ? 0.5 : 0.26) * (0.7 + 0.3 * sway(kind === 'pattes' ? 2 : 3)(k)) });
  for (let i = 0; i < count; i++) {
    const c = i % 4;
    const s = Math.max(0, (i + late[c]) / fire + 0.002 * t.about(1));
    const a = power[c] * t.about(0.12);
    const f = body * [1, 1.04, 0.97, 1.09][c];
    t.ring(s, f, a * [0.8, 0.62, 0.5][size], 0.17, 0.5);
    t.ring(s, f * 2.13, a * 0.7, 0.12, 0.25);
    t.ring(s, f * 3.4, a * (kind === 'roues' ? 0.6 : 0.45), 0.08);
    t.ring(s, f * 5.3, a * (kind === 'roues' ? 0.36 : 0.2), 0.05);
    // La vapeur qui sort : large et molle sur la chaudière, brève sur le diesel.
    const steam = { chenilles: 2.4, roues: 1.1, pattes: 1.3 }[kind];
    t.puff(s, a * steam * (c ? 0.7 : 1), 0.008, kind === 'chenilles' ? 0.11 : 0.06, [900, 760, 640][size] * t.about(0.1), 0.7);
    // Une soupape qui claque, un coup sur deux.
    if (i % 2) t.plate(s + 0.45 / fire, 880 * t.about(0.04), 0.16, 0.05, 0.4, 5);
  }
  return t.crunch(1.8).cut(kind === 'roues' ? 3400 : 2900);
}

/** Un choc de ferraille : le coup, la tôle, le poids derrière. */
function clang(seed: number, long: number, f: number, fade: number, dull: number, weight: number) {
  const t = new Tape(long, seed);
  t.puff(0, 1.6, 0.0015, 0.024, 2100, 0.5);
  t.plate(0.001, f, 0.7, fade, dull - 0.35, 8);
  t.plate(0.004, f * 1.83, 0.45, fade * 0.7, dull - 0.3, 6);
  t.ring(0, 88, weight * 0.7, 0.16, 0.8);
  return t.crunch(1.8).cut(4600);
}

/** Un coup de feu : gros calibre, court, sans queue. */
function bullet(v: number, seed: number) {
  const t = new Tape(0.24, seed);
  t.puff(0, 3, 0.001, 0.05, 1500 + 120 * v, 0.4).ring(0, 128 + 8 * v, 0.9, 0.08, 1.2);
  t.puff(0.004, 1.1, 0.004, 0.17, 560, 0.6).plate(0.012, 620 + 45 * v, 0.2, 0.05, 0.3, 5);
  return t.crunch(2.4).cut(4000);
}

/** Une explosion : la gifle, la boule de feu, puis le désert qui la renvoie. */
function boom(seed: number, long: number, deep: number, rubble: number) {
  const t = new Tape(long, seed);
  t.puff(0, 2.6, 0.002, 0.11, 1500, 0.4);
  t.ring(0, deep, 1.1, long * 0.28, 1.6);
  t.ring(0.01, deep * 1.9, 0.7, long * 0.16, 1.2);
  t.noise({ long: long * 0.62, kind: 'low', q: 0.6, f: (k) => 2600 * (1 - k) ** 2 + 190, amp: (k) => 2.4 * Math.min(1, k * 60) * (1 - k) ** 2.1 });
  // Le grondement roule, s'éloigne, revient une fois.
  t.noise({ at: 0.14, long: long - 0.16, kind: 'low', f: 320, q: 0.7, amp: (k) => 1.1 * Math.min(1, k * 9) * (1 - k) ** 1.6 * (0.7 + 0.3 * Math.sin(k * 21) * (1 - k)) });
  for (let i = 0; i < rubble; i++) {
    const s = 0.25 + t.rng() ** 1.4 * (long * 0.62);
    t.plate(s, 260 + t.rng() * 700, 0.3 * (1 - s / long) * t.about(0.5), 0.12 + t.rng() * 0.16, 0.2, 6);
  }
  return t.crunch(2.4).cut(4200);
}

/** Des cloches de fonte, pas des carillons : un partiel sourd dessous, une tierce fausse au milieu. */
function bell(t: Tape, s: number, f: number, amp: number, fade: number) {
  for (const [r, a, d] of [[0.5, 0.5, 1], [1, 1, 0.8], [1.19, 0.4, 0.6], [1.5, 0.28, 0.5], [2.01, 0.42, 0.4], [2.74, 0.16, 0.24], [3.76, 0.08, 0.16]]) t.ring(s, f * r, amp * a, fade * d);
  t.puff(s, amp * 0.3, 0.002, 0.02, 1500);
}

/** Le tampon qui poinçonne une carte. */
function stamp(t: Tape, s: number, amp = 1) {
  t.puff(s, 1.3 * amp, 0.002, 0.035, 1700, 0.5);
  t.plate(s, 320, 0.6 * amp, 0.13, 0.25, 7);
  t.ring(s, 92, 0.6 * amp, 0.16, 0.7);
}

const crack = (t: Tape, s: number, amp: number) => {
  t.puff(s, amp * 2, 0.001, 0.03 + 0.03 * t.rng(), 1000 + 1200 * t.rng(), 0.6);
  t.ring(s, 110 + 90 * t.rng(), amp * 0.55, 0.12, 0.6);
};

export const RECIPES = {
  // --- Écran : petit, sec, mat
  clic: { n: 3, make: (v, seed) => {
    const t = new Tape(0.09, seed);
    t.plate(0, [1150, 1290, 1060][v], 0.5, 0.045, 0.7, 4).plate(0.022, [870, 800, 930][v], 0.35, 0.04, 0.7, 4);
    return t.puff(0, 0.4, 0.001, 0.008, 1600).cut(4200);
  } },
  papier: { n: 1, make: (_, seed) => {
    const t = new Tape(0.34, seed);
    for (let i = 0; i < 9; i++) t.puff(i * 0.028 * t.about(0.4), 0.5 * t.about(0.5), 0.012, 0.04, 1500 + 900 * t.rng(), 0.6);
    return t.cut(3800);
  } },

  /** Les gros boutons : un levier de fonte qu'on bascule. */
  levier: { n: 2, make: (v, seed) => {
    const t = new Tape(0.42, seed);
    t.plate(0, [720, 660][v], 0.35, 0.05, 0.6, 5).puff(0, 0.5, 0.001, 0.012, 1500);
    t.plate(0.085, [265, 240][v], 0.8, 0.16, 0.4, 7).ring(0.085, 84, 0.8, 0.13, 0.7).puff(0.085, 1.2, 0.002, 0.03, 900, 0.5);
    return t.crunch(1.4).cut(3400);
  } },
  /** Un cran de glissière. */
  cran: { n: 3, make: (v, seed) => new Tape(0.05, seed).plate(0, [980, 1080, 905][v], 0.5, 0.024, 0.6, 4).puff(0, 0.3, 0.001, 0.006, 1800).cut(4000) },

  // --- La machine, en boucle
  moteur_chenilles_1: { n: 1, loop: true, make: (_, s) => engine('chenilles', 0, s) },
  moteur_roues_1: { n: 1, loop: true, make: (_, s) => engine('roues', 0, s) },
  moteur_pattes_1: { n: 1, loop: true, make: (_, s) => engine('pattes', 0, s) },
  /** Le sable qui passe au tambour : du grain, des cailloux, et le ronron de la cage. */
  sable: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(4.1, seed, true);
    t.noise({ f: 1250, q: 0.5, amp: (k) => 0.5 + 0.35 * sway(7)(k) * sway(3, 0.2)(k) });
    t.noise({ f: 330, q: 0.8, amp: (k) => 0.55 + 0.3 * sway(7, 0.4)(k) });
    for (let i = 0; i < 150; i++) t.ring(t.rng() * 4.1, 900 + 1700 * t.rng(), 0.16 * t.rng(), 0.02);
    for (let i = 0; i < 14; i++) t.plate((i + 0.3 * t.rng()) * (4.1 / 14), 240 + 130 * t.rng(), 0.13, 0.08, 0.7, 5);
    return t.cut(3000);
  } },
  /** Le filtre accroche du métal : des dents qui raclent et qui sautent. */
  racle: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.7, seed, true);
    t.rub({ rate: (k) => 62 + 34 * sway(3)(k) + 20 * sway(7, 0.3)(k), amp: (k) => 0.35 + 0.65 * sway(5, 0.1)(k) * sway(2)(k), modes: SHEET, rough: 0.9 });
    for (let i = 0; i < 26; i++) t.plate((i + 0.5 * t.rng()) * (3.7 / 26), 300 + 420 * t.rng(), 0.5 * t.about(0.5), 0.1, 0.5, 6);
    t.noise({ f: 900, q: 0.6, amp: (k) => 0.12 + 0.12 * sway(5, 0.1)(k) });
    return t.crunch(1.7).cut(3400);
  } },
  /** Le broyeur : il croque, quatre fois par seconde et demie. */
  broyeur: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.6, seed, true);
    for (let i = 0; i < 17; i++) {
      const s = (i + 0.25 * t.rng()) * (3.6 / 17);
      const a = t.about(0.4);
      t.ring(s, 84 * t.about(0.1), 0.6 * a, 0.15, 0.5);
      for (let j = 0; j < 4; j++) t.puff(s + j * 0.022 * t.about(0.5), 1.5 * a * t.about(0.5), 0.002, 0.035, 700 + 1300 * t.rng(), 0.7);
      t.plate(s + 0.02 * t.rng(), 210 + 380 * t.rng(), 0.6 * a, 0.16, 0.15, 7);
    }
    t.rub({ rate: (k) => 34 + 12 * sway(4)(k), amp: (k) => 0.05 + 0.14 * sway(4, 0.2)(k), modes: BEAMS, rough: 0.8 });
    return t.crunch(2).cut(3200);
  } },
  chenilles: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.6, seed, true);
    for (let i = 0; i < 24; i++) {
      const s = (i + 0.12 * t.rng()) * (2.6 / 24);
      t.plate(s, [330, 380, 300, 415][i % 4] * t.about(0.04), 0.5 * t.about(0.35), 0.07, 0.55, 6);
      t.puff(s, 0.4, 0.002, 0.03, 700, 0.6);
    }
    t.noise({ kind: 'low', f: 170, amp: 0.8 });
    // Un galet mal graissé, une fois par tour.
    t.rub({ at: 0.6, long: 0.5, rate: (k) => 150 + 60 * k, amp: (k) => 0.05 * Math.sin(k * Math.PI), modes: SHEET });
    return t.crunch(1.4).cut(3000);
  } },
  roues: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.1, seed, true);
    t.noise({ kind: 'low', f: 230, amp: (k) => 0.6 + 0.5 * sway(9)(k) });
    t.noise({ f: 620, q: 0.6, amp: (k) => 0.16 + 0.14 * sway(9, 0.2)(k) });
    for (let i = 0; i < 9; i++) t.ring((i + 0.4 * t.rng()) * (3.1 / 9), 70, 0.5, 0.14, 0.4);
    for (let i = 0; i < 13; i++) t.plate(t.rng() * 3.1, 420 + 380 * t.rng(), 0.14, 0.09, 0.5, 5);
    return t.cut(2600);
  } },
  // Ce qu'il y a sous le train : le même engin ne sonne pas pareil sur du sable, du sel ou du goudron.
  sol_sable: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.9, seed, true);
    t.noise({ f: (k) => 620 + 260 * sway(5)(k), q: 0.5, amp: (k) => 0.7 + 0.4 * sway(11, 0.2)(k) * sway(3)(k) });
    t.noise({ kind: 'low', f: 150, amp: (k) => 0.8 * sway(7, 0.4)(k) });
    // Des paquets de sable qui s'écrasent.
    for (let i = 0; i < 40; i++) t.puff(t.rng() * 2.9, 1.1 * t.rng(), 0.012, 0.07, 420 + 700 * t.rng(), 0.6);
    return t.cut(2100);
  } },
  sol_sel: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.1, seed, true);
    t.noise({ f: 1300, q: 0.5, amp: (k) => 0.22 + 0.12 * sway(9)(k) });
    // La croûte casse par plaques : un craquement, et ses miettes.
    for (let i = 0; i < 34; i++) {
      const s = (i + 0.6 * t.rng()) * (3.1 / 34);
      const a = 0.4 + 0.8 * t.rng();
      t.puff(s, 1.8 * a, 0.001, 0.022, 1500 + 900 * t.rng(), 0.8).ring(s, 260 + 160 * t.rng(), 0.3 * a, 0.035);
      for (let j = 0; j < 3; j++) t.puff(s + 0.02 + 0.05 * t.rng(), 0.6 * a * t.rng(), 0.001, 0.012, 2000 + 1000 * t.rng());
    }
    return t.crunch(1.4).cut(3600);
  } },
  sol_route: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.9, seed, true);
    // Dur dessous : ça ronfle, ça claque, et du gravier saute.
    t.noise({ f: 210, q: 2.2, amp: (k) => 1.1 + 0.4 * sway(6)(k) }).noise({ f: 480, q: 1.2, amp: (k) => 0.45 + 0.2 * sway(13, 0.3)(k) });
    for (let i = 0; i < 29; i++) t.ring(i * 0.1, 128 * t.about(0.06), 0.45 * t.about(0.4), 0.06, 0.5).puff(i * 0.1, 0.5 * t.about(0.5), 0.001, 0.02, 1200, 0.6);
    for (let i = 0; i < 60; i++) t.ring(t.rng() * 2.9, 1300 + 1600 * t.rng(), 0.13 * t.rng(), 0.016);
    // Une dalle fendue, deux fois par tour.
    for (const s of [0.42, 1.93]) t.ring(s, 78, 1, 0.12, 0.7).ring(s + 0.07, 84, 0.7, 0.1, 0.6).plate(s, 340, 0.25, 0.08, 0.4, 5);
    return t.crunch(1.4).cut(3000);
  } },
  /** Le broyeur sur une prise à sa taille : il force, il cale presque, et ça cède. */
  broyeur_gros: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.9, seed, true);
    for (let i = 0; i < 9; i++) {
      const s = (i + 0.3 * t.rng()) * (3.9 / 9);
      const a = t.about(0.35);
      t.ring(s, 56 * t.about(0.1), 1 * a, 0.24, 0.6);
      for (let j = 0; j < 7; j++) t.puff(s + j * 0.028 * t.about(0.6), 1.5 * a * (1 - j / 9), 0.002, 0.05, 420 + 900 * t.rng(), 0.6);
      t.plate(s + 0.03 * t.rng(), 118 + 120 * t.rng(), 0.8 * a, 0.3, 0.2, 8);
      if (i % 3 === 1) t.rub({ at: s + 0.08, long: 0.42, rate: (k) => 34 - 16 * k, amp: (k) => 0.5 * Math.sin(k * Math.PI), modes: BEAMS, rough: 0.8 });
    }
    return t.crunch(2.1).cut(2600);
  } },
  /** Vapeur sous pression : le sprint, et la chaudière qui s'emballe. */
  vapeur: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.7, seed, true);
    t.noise({ f: 1500, q: 0.6, amp: (k) => 0.7 + 0.3 * sway(29)(k) });
    t.noise({ kind: 'low', f: 300, amp: (k) => 1 + 0.5 * sway(19, 0.3)(k) });
    for (let i = 0; i < 32; i++) t.plate(i * (2.7 / 32), 460 * t.about(0.05), 0.12 * t.about(0.6), 0.05, 0.6, 5);
    return t.cut(3600);
  } },
  /** Un câble ou une chaîne qui tire : ça gémit. Plus c'est tendu, plus on le lit vite. */
  tension: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.9, seed, true);
    t.rub({ rate: (k) => 26 + 9 * sway(3)(k) + 5 * sway(8, 0.4)(k), amp: (k) => 0.3 + 0.7 * sway(4, 0.1)(k), modes: ROPE, rough: 0.6 });
    return t.crunch(1.3).cut(2600);
  } },
  scie: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(0.96, seed, true);
    for (const [s, r] of [[0, 150], [0.48, 118]]) t.rub({ at: s, long: 0.4, rate: r, amp: (k) => Math.sin(k * Math.PI) ** 0.7, modes: [[980, 0.03, 1], [1480, 0.025, 0.7], [2150, 0.02, 0.4], [420, 0.05, 0.5]], rough: 0.7 });
    return t.cut(3800);
  } },

  // --- Pas, et tôles qui claquent en place
  pas: { n: 4, make: (v, seed) => {
    const t = new Tape(0.55, seed);
    t.ring(0, 66 + v * 4, 0.9, 0.2, 0.9);
    t.ring(0, 141, 0.6, 0.12, 0.5);
    t.puff(0, 1.7, 0.004, 0.13, 560, 0.5);
    t.plate(0.012, 270 + v * 24, 0.45, 0.15, 0.3, 7);
    // Le vérin se détend juste après.
    t.puff(0.14, 0.3, 0.03, 0.2, 1300, 0.7);
    return t.crunch(1.6).cut(3400);
  } },
  /** Le même pas sur du dur : ça claque, et rien ne s'enfonce. */
  pas_dur: { n: 3, make: (v, seed) => {
    const t = new Tape(0.5, seed);
    t.ring(0, 88 + v * 5, 0.9, 0.12, 0.7).puff(0, 2, 0.001, 0.03, 1300, 0.5).plate(0.002, 300 + v * 31, 0.7, 0.19, 0.2, 8);
    for (let i = 0; i < 6; i++) t.ring(0.03 + 0.16 * t.rng(), 1200 + 900 * t.rng(), 0.12 * t.rng(), 0.02);
    return t.puff(0.13, 0.25, 0.03, 0.18, 1300, 0.7).crunch(1.6).cut(3800);
  } },
  /** Elle tourne : toute la caisse se tord, et les tôles se plaignent. */
  grince: { n: 5, make: (v, seed) => {
    const long = [1.1, 0.8, 1.4, 0.65, 1][v];
    const t = new Tape(long + 0.35, seed);
    const pitch = [1, 1.21, 0.82, 1.4, 0.93][v];
    const modes = (v % 2 ? SHEET : BEAMS).map(([f, d, a]): Mode => [f * pitch, d * 1.2, a]);
    t.rub({ long, rate: (k) => (21 + 5 * v) * (1 + (v % 2 ? 0.7 : -0.35) * k) + 6 * Math.sin(k * 9 + v), amp: (k) => Math.sin(k * Math.PI) ** 0.7 * (0.6 + 0.4 * Math.sin(k * 23 + v)), modes, rough: 0.6 });
    if (v > 2) t.plate(long * 0.8, 190 + 40 * v, 0.4, 0.16, 0.5, 6);
    return t.crunch(1.3).cut(2700);
  } },
  /** De la ferraille sous le train : ça plie, ça craque, c'est plat. */
  ecrase: { n: 5, make: (v, seed) => {
    const t = new Tape(0.6, seed);
    for (let i = 0; i < 5 + (v % 3); i++) {
      const s = 0.045 * i * t.about(0.4);
      t.puff(s, 1.5 * (1 - i / 9), 0.001, 0.03, 800 + 1300 * t.rng(), 0.6).plate(s, (330 + 60 * v) * t.about(0.3), 0.55 * (1 - i / 9), 0.09, 0.2, 7);
    }
    return t.ring(0, 92, 0.6, 0.12, 0.6).crunch(1.9).cut(3600);
  } },
  tole: { n: 4, make: (v, s) => clang(s, 0.55, [310, 255, 350, 285][v], 0.34, 0.45, 0.7) },
  massif: { n: 3, make: (v, s) => clang(s, 0.9, [165, 190, 148][v], 0.5, 0.5, 1.4) },
  bribe: { n: 5, make: (v, seed) => {
    const t = new Tape(0.24, seed);
    t.plate(0, [620, 740, 560, 830, 690][v], 0.5, 0.12, 0.5, 5);
    t.plate(0.05 + 0.01 * v, 510 + 40 * v, 0.25, 0.09, 0.5, 5);
    return t.cut(3800);
  } },

  // --- Ce que je fais
  grappin: { n: 2, make: (v, seed) => {
    const t = new Tape(0.8, seed);
    t.puff(0, 1.8, 0.004, 0.09, 760, 0.6).ring(0, 88, 0.6, 0.16, 0.8);
    // La chaîne file, puis ralentit.
    for (let i = 0; i < 15; i++) t.plate(0.05 + 0.045 * i ** 1.07, (470 + 60 * v) * t.about(0.12), 0.28 * (1 - i / 17), 0.05, 0.5, 5);
    return t.cut(3600);
  } },
  morsure: { n: 2, make: (v, seed) => {
    const t = new Tape(0.8, seed);
    t.mix(clang(seed + 3, 0.6, 210 + 30 * v, 0.36, 0.5, 1.1)).plate(0.085, 340, 0.3, 0.16, 0.5, 6);
    t.rub({ at: 0.12, long: 0.5, rate: (k) => 60 - 34 * k, amp: (k) => 0.35 * fall(k), modes: ROPE });
    return t.cut(3600);
  } },
  /** L'épave cède : le sable la lâche d'un coup, la chaîne se raidit. */
  decolle: { n: 2, make: (v, seed) => {
    const t = new Tape(1.4, seed);
    t.noise({ long: 0.8, kind: 'low', f: (k) => 260 + 900 * k, q: 0.9, amp: (k) => 1.5 * k ** 1.5 * Math.min(1, (1 - k) * 9) });
    t.rub({ long: 0.75, rate: (k) => 22 + 40 * k, amp: (k) => 0.3 + 0.6 * k, modes: BEAMS.map(([f, d, a]): Mode => [f * (1 + 0.15 * v), d, a]), rough: 0.8 });
    t.ring(0.76, 61 + 6 * v, 1.2, 0.3, 0.9).puff(0.76, 1.6, 0.004, 0.2, 700, 0.5);
    for (let i = 0; i < 6; i++) t.plate(0.78 + 0.05 * i * t.about(0.4), 430 * t.about(0.25), 0.4 * (1 - i / 7), 0.08, 0.4, 5);
    return t.crunch(1.6).cut(3200);
  } },
  /** Les mâchoires se referment sur une épave entière. */
  croc: { n: 3, make: (v, seed) => {
    const t = new Tape(1.1, seed);
    t.mix(clang(seed + 2, 0.7, [128, 112, 146][v], 0.4, 0.5, 2), 0, 1.3);
    for (let i = 0; i < 9; i++) t.puff(0.02 + 0.055 * i * t.about(0.5), 1.4 * (1 - i / 11), 0.002, 0.04, 500 + 1100 * t.rng(), 0.6).plate(0.02 + 0.055 * i, 150 + 260 * t.rng(), 0.45 * (1 - i / 11), 0.14, 0.2, 7);
    return t.crunch(2).cut(3200);
  } },
  gorgee: { n: 3, make: (v, seed) => {
    const t = new Tape(1.15, seed);
    // La gueule claque, ça descend, le four souffle.
    t.mix(clang(seed + 5, 0.4, 230 - 20 * v, 0.2, 0.55, 1));
    for (let i = 0; i < 9; i++) t.plate(0.08 + i * 0.045 * t.about(0.3), 190 + 300 * t.rng(), 0.35 * (1 - i / 12), 0.1, 0.5, 6).puff(0.08 + i * 0.045, 0.3 * (1 - i / 12), 0.003, 0.05, 600);
    t.noise({ at: 0.34, long: 0.8, kind: 'low', f: (k) => 260 + 520 * Math.sin(k * Math.PI), q: 0.8, amp: (k) => 1.1 * Math.sin(k * Math.PI) ** 1.4 });
    t.ring(0.36, 58, 0.9, 0.42, 0.3);
    return t.crunch(1.5).cut(3400);
  } },
  tir_harpon: { n: 1, make: (_, seed) => {
    const t = new Tape(0.9, seed);
    t.puff(0, 1.2, 0.003, 0.14, 620, 0.5).ring(0, 70, 1.4, 0.26, 1.1).plate(0.004, 330, 0.4, 0.16, 0.5, 6);
    // Le tambour se dévide.
    t.rub({ at: 0.06, long: 0.7, rate: (k) => 90 - 40 * k, amp: (k) => 0.5 * (1 - k), modes: [[640, 0.02, 0.8], [980, 0.02, 0.5], [380, 0.03, 1]], rough: 0.5 });
    return t.crunch(1.4).cut(3600);
  } },
  cable_casse: { n: 1, make: (_, seed) => {
    const t = new Tape(1.1, seed);
    t.puff(0, 1.3, 0.001, 0.05, 1400, 0.5).ring(0, 105, 1, 0.2, 1);
    t.ring(0.004, 196, 0.9, 0.7, 0.8).ring(0.004, 297, 0.5, 0.5, 0.8).ring(0.006, 452, 0.3, 0.34, 0.6);
    t.noise({ at: 0.05, long: 0.5, f: (k) => 1500 - 1000 * k, q: 1.6, amp: (k) => 0.6 * Math.sin(k * Math.PI) * (1 - k) });
    t.plate(0.42, 280, 0.35, 0.2, 0.5, 6);
    return t.crunch(1.6).cut(3800);
  } },
  arrache: { n: 1, make: (_, seed) => {
    const t = new Tape(1.7, seed);
    t.rub({ long: 0.62, rate: (k) => 40 + 120 * k * k, amp: (k) => 0.4 + k, modes: SHEET, rough: 0.9 });
    for (let i = 0; i < 7; i++) t.plate(0.08 * i + 0.03 * t.rng(), 420 + 300 * t.rng(), 0.7, 0.07, 0.4, 5);
    t.mix(clang(seed + 1, 0.9, 175, 0.55, 0.45, 1.8), 0.6, 2.4);
    for (let i = 0; i < 6; i++) t.plate(0.85 + 0.1 * i * t.about(0.3), 380 + 260 * t.rng(), 0.35 * (1 - i / 8), 0.12, 0.5, 6);
    return t.crunch(1.8).cut(3600);
  } },
  /** Des cartes sont là. `v` : la plus belle du tirage, de commune à légendaire. */
  cartes: { n: 4, make: (v, seed) => {
    const t = new Tape([0.75, 1, 1.35, 2.2][v], seed);
    // Un sifflet de vapeur, court : on a gagné quelque chose.
    for (const [s, f] of [[0, 392], [0.11, 523]]) t.ring(s, f, 0.24, 0.3).ring(s, f * 1.5, 0.1, 0.22).noise({ at: s, long: 0.16, f, q: 9, amp: (k) => 0.7 * Math.sin(k * Math.PI) });
    // Les portes des trois cartes claquent l'une après l'autre, comme à l'image.
    for (let i = 0; i < 3; i++) stamp(t, 0.1 + i * 0.16, 0.5);
    if (v > 0) bell(t, 0.5, 294, 0.2, 0.7);
    if (v > 1) bell(t, 0.66, 440, 0.18, 0.8);
    if (v > 2) {
      bell(t, 0.52, 147, 0.5, 2);
      bell(t, 0.86, 587, 0.13, 1);
    }
    return t.cut(3600);
  } },
  /** Une carte choisie : le tampon, puis ce que vaut la pièce. */
  choix: { n: 4, make: (v, seed) => {
    const t = new Tape([0.45, 1.1, 1.7, 2.7][v], seed);
    stamp(t, 0);
    t.plate(0.09, 250, 0.4, 0.14, 0.6, 6);
    if (v === 1) bell(t, 0.08, 294, 0.3, 1);
    if (v === 2) for (const [i, f] of [220, 330, 440].entries()) bell(t, 0.08 + i * 0.1, f, 0.27, 1.4);
    if (v === 3) {
      t.mix(boom(seed + 2, 1.6, 52, 0), 0.02, 0.8);
      for (const [i, f] of [147, 220, 294, 440, 587].entries()) bell(t, 0.1 + i * 0.12, f, 0.36 - i * 0.035, 2.4 - i * 0.25);
    }
    return t.cut(3800);
  } },
  /** Un cran du treuil : le cliquet retombe, la chaîne suit. */
  treuil: { n: 4, make: (v, seed) => {
    const t = new Tape(0.22, seed);
    t.puff(0, 0.9, 0.001, 0.02, 1300, 0.6).plate(0, [410, 455, 385, 430][v], 0.42, 0.07, 0.5, 5);
    return t.plate(0.045, 690 * t.about(0.1), 0.18, 0.05, 0.5, 5).cut(3400);
  } },
  /** Du fer rouge qui touche l'eau : ça crache, puis ça chuinte. */
  trempe: { n: 2, make: (v, seed) => {
    const t = new Tape(1.6, seed);
    t.noise({ f: (k) => 3000 - 1400 * k, q: 0.5, amp: (k) => 1.1 * Math.min(1, k * 30) * (1 - k) ** 2.2 });
    for (let i = 0; i < 9; i++) t.puff(0.04 + 0.11 * i * t.rng(), 0.6 * (1 - i / 11), 0.002, 0.03, 1700 + 300 * v, 0.7);
    return t.cut(3200).cut(4200);
  } },
  /** Le corps change : la forge s'ouvre. Les tôles qui claquent viennent du jeu lui-même. */
  forge: { n: 1, make: (_, seed) => {
    const t = new Tape(2.6, seed);
    t.noise({ long: 2.1, kind: 'low', f: (k) => 180 + 900 * k * k, q: 0.9, amp: (k) => 0.9 * k * (1 - k) * 3 });
    t.rub({ long: 1.9, rate: (k) => 26 + 46 * k, amp: (k) => 0.6 * Math.sin(k * Math.PI), modes: BEAMS });
    stamp(t, 0, 1.1);
    t.mix(clang(seed + 1, 0.6, 150, 0.4, 0.5, 1.8), 1.98, 1.5);
    return t.crunch(1.3).cut(3000);
  } },
  allumage: { n: 1, make: (_, seed) => {
    const t = new Tape(1.7, seed);
    stamp(t, 0, 0.7);
    // Un tour, deux tours, puis ça prend.
    for (let i = 0; i < 11; i++) {
      const s = 0.16 + 1.25 * (i / 11) ** 0.72;
      t.ring(s, 92, 0.25 + 0.05 * i, 0.14, 0.6).ring(s, 205, 0.16 + 0.04 * i, 0.1, 0.4).puff(s, 0.7 + 0.12 * i, 0.006, 0.08, 760, 0.6);
    }
    return t.crunch(1.4).cut(2600);
  } },
  jet: { n: 2, make: (v, seed) => {
    const t = new Tape(0.95, seed);
    t.noise({ f: (k) => 1500 - 700 * k, q: 0.6, amp: (k) => Math.min(1, k * 14) * fall(k) });
    return t.ring(0, 74 + 8 * v, 0.7, 0.2, 0.8).cut(3400);
  } },
  ressort: { n: 1, make: (_, seed) => {
    const t = new Tape(0.95, seed);
    t.mix(clang(seed + 1, 0.5, 190, 0.3, 0.5, 1.4), 0, 0.9);
    t.noise({ long: 0.7, f: (k) => 420 + 700 * k, q: 0.8, amp: (k) => 0.8 * Math.min(1, k * 12) * fall(k) });
    for (let i = 0; i < 6; i++) t.ring(0.05 + i * 0.07, 150 - 9 * i, 0.4 * (1 - i / 7), 0.1);
    return t.crunch(1.4).cut(3200);
  } },
  retombee: { n: 2, make: (v, seed) => {
    const t = new Tape(1.7, seed);
    t.ring(0, 54 + 5 * v, 1.2, 0.45, 1.2).ring(0, 124, 0.8, 0.2, 0.6).puff(0, 1.8, 0.002, 0.08, 900, 0.4);
    t.noise({ long: 1.5, kind: 'low', f: (k) => 1700 * (1 - k) ** 2 + 200, amp: (k) => 1.7 * Math.min(1, k * 40) * (1 - k) ** 2.4 });
    for (let i = 0; i < 5; i++) t.plate(0.01 + 0.05 * i * t.rng(), 240 + 280 * t.rng(), 0.45, 0.18, 0.2, 6);
    return t.crunch(1.7).cut(3600);
  } },
  plongee: { n: 1, make: (_, seed) => {
    const t = new Tape(1.4, seed);
    t.noise({ f: (k) => 1100 * (1 - k) + 190, q: 0.5, amp: (k) => Math.sin(k * Math.PI) ** 0.8 });
    t.rub({ long: 1.1, rate: (k) => 90 - 40 * k, amp: (k) => 0.3 * (1 - k), modes: SHEET });
    return t.cut(2600);
  } },
  /** Le titan siffle avant de se jeter de côté : il faut lâcher le câble. */
  sifflet: { n: 1, make: (_, seed) => {
    const t = new Tape(0.8, seed);
    const swell = (k: number) => Math.min(1, k * 9) * Math.min(1, (1 - k) * 5);
    for (const [f, a] of [[466, 1], [622, 0.7], [740, 0.35]]) t.noise({ long: 0.75, f: (k) => f * (0.94 + 0.08 * Math.min(1, k * 5)), q: 26, amp: (k) => a * 3 * swell(k) });
    t.noise({ long: 0.75, f: 1400, q: 0.6, amp: (k) => 0.1 * swell(k) });
    return t.cut(3000);
  } },

  // --- La grue de montage
  /** Un rivet chaud qu'on écrase : deux coups de masse, le second plus sec. */
  rivet: { n: 4, make: (v, seed) => {
    const t = new Tape(0.42, seed);
    for (const [s, a] of [[0, 1], [0.1 + 0.012 * v, 0.6]]) t.puff(s, 1.6 * a, 0.001, 0.018, 2000, 0.5).plate(s, [540, 610, 495, 575][v], 0.75 * a, 0.14, 0.1, 7).ring(s, 126, 0.7 * a, 0.08, 0.6);
    return t.crunch(1.7).cut(4000);
  } },
  /** La pièce tombe dans son logement : tout le châssis encaisse. */
  pose: { n: 2, make: (v, seed) => {
    const t = new Tape(1.7, seed);
    t.ring(0, 46 + 5 * v, 1.6, 0.5, 1.3).ring(0, 97, 1, 0.24, 0.7).puff(0, 2.2, 0.002, 0.08, 800, 0.4);
    t.plate(0.002, 122 + 14 * v, 0.9, 0.7, 0.1, 8).plate(0.045, 260, 0.5, 0.3, 0.2, 7);
    for (let i = 0; i < 5; i++) t.plate(0.16 + 0.1 * i * t.about(0.4), 320 + 240 * t.rng(), 0.2 * (1 - i / 6), 0.12, 0.4, 5);
    return t.crunch(1.9).cut(3400);
  } },

  // --- Se battre
  balle: { n: 4, make: bullet },
  /** Une tourelle lâche trois balles, comme à l'image. */
  rafale: { n: 4, make: (v, seed) => {
    const t = new Tape(0.42, seed);
    for (let i = 0; i < 3; i++) t.mix(bullet((v + i) % 4, seed + i), i * 0.06, [0.85, 1, 0.8][i], 0.86);
    return t.cut(3400);
  } },
  canon: { n: 2, make: (v, seed) => {
    const t = new Tape(1.8, seed);
    t.puff(0, 3, 0.001, 0.09, 1300, 0.4).ring(0, 62 + 5 * v, 1.3, 0.42, 1.6).plate(0.006, 210, 0.5, 0.3, 0.2, 7);
    t.noise({ long: 1.7, kind: 'low', f: (k) => 1700 * (1 - k) ** 2 + 210, amp: (k) => 1.7 * Math.min(1, k * 60) * (1 - k) ** 2.6 });
    return t.crunch(2).cut(3400);
  } },
  /** L'obus arrive. Finit au moment du choc. */
  obus: { n: 1, make: (_, seed) => {
    const t = new Tape(1.3, seed);
    t.noise({ f: (k) => 1050 - 560 * k * k, q: 13, amp: (k) => 2.4 * k ** 1.6 });
    t.noise({ kind: 'low', f: 420, amp: (k) => 0.35 * k * k });
    return t.cut(2800);
  } },
  /** Toutes les tourelles d'un coup : ce que les canons ne disent pas chacun de leur côté. Le désert en tremble encore après. */
  bordee: { n: 2, make: (v, seed) => {
    const t = new Tape(3, seed);
    t.ring(0, 38 + 4 * v, 1.7, 0.9, 1.7).ring(0.02, 71, 1, 0.4, 1).puff(0, 2.6, 0.003, 0.2, 700, 0.4);
    t.noise({ long: 2.9, kind: 'low', f: (k) => 1300 * (1 - k) ** 3 + 170, q: 0.7, amp: (k) => 2 * Math.min(1, k * 50) * (1 - k) ** 1.7 * (0.72 + 0.28 * Math.sin(26 * k ** 0.7 + v)) });
    // Tout le blindage de la machine a sonné avec.
    t.plate(0.01, 96 + 9 * v, 0.7, 1, 0.1, 8);
    for (let i = 0; i < 7; i++) t.plate(0.12 + 0.09 * i * t.about(0.5), 260 + 300 * t.rng(), 0.25 * (1 - i / 8), 0.14, 0.3, 6);
    return t.crunch(2.2).cut(2800);
  } },
  /** On vise : la pression monte dans les tubes. Plus c'est prêt, plus on le lit vite. */
  chauffe: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(2.1, seed, true);
    t.noise({ f: 540, q: 5, amp: (k) => 1.2 + 0.3 * sway(17)(k) }).noise({ f: 1250, q: 0.7, amp: (k) => 0.5 + 0.2 * sway(9)(k) }).noise({ kind: 'low', f: 190, amp: 0.9 });
    for (let i = 0; i < 42; i++) t.plate(i * 0.05, 390 * t.about(0.06), 0.28 * t.about(0.7), 0.04, 0.5, 5);
    return t.crunch(1.3).cut(3000);
  } },
  /** La visée est faite : les culasses se bloquent. */
  verrou: { n: 1, make: (_, seed) => {
    const t = new Tape(0.5, seed);
    for (const [s, f, a] of [[0, 410, 0.7], [0.075, 235, 1]]) t.puff(s, 1.3 * a, 0.001, 0.02, 1600, 0.5).plate(s, f, 0.8 * a, 0.12, 0.3, 7).ring(s, 104, 0.6 * a, 0.09, 0.5);
    return t.puff(0.1, 0.4, 0.02, 0.24, 1700, 0.7).crunch(1.5).cut(3600);
  } },
  /** Une machine qui en avale une autre. La gueule se ferme, la coque plie, et tout descend. */
  devore: { n: 2, make: (v, seed) => {
    const t = new Tape(2.7, seed);
    t.mix(clang(seed + 1, 1.2, [92, 104][v], 0.8, 0.45, 2.4), 0, 2).ring(0, 43, 1.5, 0.5, 1.2);
    t.rub({ at: 0.1, long: 1.3, rate: (k) => 64 - 40 * k, amp: (k) => 1.1 * Math.sin(k * Math.PI) ** 0.6, modes: BEAMS, rough: 0.9 });
    for (let i = 0; i < 20; i++) {
      const s = 0.12 + 1.9 * (i / 20) ** 0.9 * t.about(0.05);
      const a = 1 - i / 26;
      t.puff(s, 1.6 * a, 0.002, 0.05, 420 + 1200 * t.rng(), 0.6).plate(s, 120 + 330 * t.rng(), 0.5 * a, 0.18, 0.2, 7);
      if (i % 4 === 0) t.ring(s, 58, 1 * a, 0.2, 0.7);
    }
    // Le four prend.
    t.noise({ at: 1.5, long: 1.2, kind: 'low', f: (k) => 240 + 700 * Math.sin(k * Math.PI), q: 0.8, amp: (k) => 1.6 * Math.sin(k * Math.PI) ** 1.3 });
    return t.crunch(2.1).cut(3000);
  } },
  explosion: { n: 2, make: (v, s) => boom(s, 2.4, 54 + 6 * v, 9) },
  destruction: { n: 1, make: (_, seed) => {
    const t = new Tape(4.5, seed);
    t.mix(boom(seed + 1, 4.3, 40, 26)).mix(boom(seed + 2, 2, 62, 8), 0.34, 0.55);
    t.rub({ at: 0.6, long: 1.6, rate: (k) => 60 - 34 * k, amp: (k) => 0.1 * Math.sin(k * Math.PI), modes: BEAMS });
    return t.cut(3800);
  } },
  impact: { n: 5, make: (v, s) => {
    const t = new Tape(0.2, s);
    t.puff(0, 1.5, 0.001, 0.016, 2000, 0.5).plate(0.0005, [470, 560, 410, 640, 520][v], 0.6, 0.11, 0.15, 6).ring(0, 150, 0.4, 0.06, 0.5);
    return t.crunch(1.6).cut(4200);
  } },
  coup: { n: 3, make: (v, seed) => {
    const t = new Tape(1, seed);
    t.mix(clang(seed + 1, 0.95, [135, 158, 120][v], 0.6, 0.45, 2), 0, 1).puff(0, 0.8, 0.002, 0.08, 480, 0.5);
    t.rub({ at: 0.05, long: 0.4, rate: (k) => 90 - 50 * k, amp: (k) => 0.4 * fall(k), modes: SHEET });
    return t.crunch(1.7).cut(3400);
  } },
  /** Le blindage s'ouvre : la tôle claque, se déchire, et la vapeur s'échappe. */
  fente: { n: 2, make: (v, seed) => {
    const t = new Tape(2.3, seed);
    t.mix(clang(seed + 1, 1.5, [104, 118][v], 0.9, 0.5, 2.2), 0, 1.7).ring(0, 47, 1.4, 0.5, 1.4);
    crack(t, 0, 1.7);
    for (let i = 0; i < 6; i++) crack(t, 0.04 + 0.4 * t.rng(), 0.7);
    t.rub({ at: 0.03, long: 0.6, rate: (k) => 50 + 130 * k, amp: (k) => 0.9 * fall(k), modes: SHEET, rough: 0.9 });
    t.noise({ at: 0.16, long: 2, f: (k) => 1700 - 800 * k, q: 0.6, amp: (k) => 1.1 * Math.min(1, k * 9) * (1 - k) ** 1.3 });
    return t.crunch(1.8).cut(3800);
  } },
  /** La bordée est prête : la soupape siffle deux fois. */
  pression: { n: 1, make: (_, seed) => {
    const t = new Tape(0.6, seed);
    for (const s of [0, 0.17]) t.noise({ at: s, long: 0.15, f: 620, q: 12, amp: (k) => 1.5 * Math.sin(k * Math.PI) });
    stamp(t, 0.34, 0.5);
    return t.cut(3200);
  } },
  /** Quelque chose lâche : des dents qui sautent, puis plus rien. */
  casse: { n: 1, make: (_, seed) => {
    const t = new Tape(1.2, seed);
    for (let i = 0; i < 9; i++) t.plate(0.7 * (i / 9) ** 1.4, 300 * t.about(0.25), 0.7 * (1 - i / 14), 0.09, 0.5, 6).puff(0.7 * (i / 9) ** 1.4, 0.4, 0.002, 0.03, 800);
    t.mix(clang(seed + 2, 0.5, 170, 0.3, 0.6, 1.5), 0.7, 1);
    return t.crunch(1.8).cut(3200);
  } },
  /** Coque au plus bas : deux coups de corne, graves. On les entend, ils n'agacent pas. */
  alarme: { n: 1, make: (_, seed) => {
    const t = new Tape(1.15, seed);
    for (const s of [0, 0.5]) for (const [f, a] of [[233, 1], [235.5, 0.8], [349, 0.5], [466, 0.35], [699, 0.12]]) {
      const n = 0.36;
      t.noise({ at: s, long: n, f, q: 60, amp: (k) => 4.5 * a * Math.min(1, k * 14) * Math.min(1, (1 - k) * 8) });
      t.ring(s, f, a * 0.35, 0.5);
    }
    return t.crunch(1.3).cut(2600);
  } },
  /** On monte à bord : la cloche d'équipage, trois coups vite. */
  cloche: { n: 1, make: (_, seed) => {
    const t = new Tape(1.5, seed);
    for (let i = 0; i < 3; i++) bell(t, i * 0.17, 392, 0.7, 0.8);
    return t.cut(3200);
  } },
  emballement: { n: 1, make: (_, seed) => {
    const t = new Tape(2.1, seed);
    t.mix(clang(seed + 1, 0.6, 180, 0.4, 0.5, 1.6));
    for (const [f, a] of [[330, 1], [440, 0.6]]) t.noise({ at: 0.05, long: 1.9, f: (k) => f * (0.7 + 0.5 * k), q: 18, amp: (k) => a * 2.4 * Math.min(1, k * 5) * (1 - k) ** 0.7 });
    t.noise({ long: 2, f: (k) => 700 + 800 * k, q: 0.6, amp: (k) => 0.8 * Math.min(1, k * 6) * (1 - k) });
    return t.crunch(1.4).cut(3200);
  } },

  // --- Le monde
  /** L'étage va lâcher. Ça gémit, ça monte, les fers sautent de plus en plus vite : quand ça se tait, ça tombe. */
  grincement: { n: 2, make: (v, seed) => {
    const t = new Tape(3.2, seed);
    const pitch = [1, 0.88][v];
    const beams = BEAMS.map(([f, d, a]): Mode => [f * pitch, d, a]);
    t.rub({ long: 1.5, rate: (k) => 15 + 11 * k, amp: (k) => 0.7 * Math.sin(k * Math.PI) ** 0.6, modes: beams, rough: 0.7 });
    t.rub({ at: 1.25, long: 1.9, rate: (k) => 19 + 42 * k * k, amp: (k) => 0.35 + 0.95 * k, modes: beams, rough: 0.8 });
    for (let i = 0; i < 13; i++) crack(t, 3.1 * (1 - (1 - i / 13) ** 1.9) * 0.98, 0.3 + 0.05 * i);
    return t.crunch(1.6).cut(3000);
  } },
  fissure: { n: 3, make: (_, seed) => {
    const t = new Tape(1.3, seed);
    for (let i = 0; i < 8; i++) crack(t, 0.5 * t.rng() ** 1.6, 0.4 + 0.6 * t.rng());
    crack(t, 0, 1.2);
    t.noise({ at: 0.05, long: 1.2, f: 480, q: 0.6, amp: (k) => 0.4 * fall(k) });
    for (let i = 0; i < 26; i++) t.ring(0.2 + 0.9 * t.rng(), 500 + 900 * t.rng(), 0.1 * t.rng(), 0.025);
    return t.crunch(1.8).cut(3400);
  } },
  gravat: { n: 4, make: (v, seed) => {
    const t = new Tape(0.8, seed);
    t.ring(0, 68 + 6 * v, 0.9, 0.2, 1).puff(0, 2.2, 0.003, 0.14, 620, 0.4);
    for (let i = 0; i < 12; i++) t.puff(0.03 + 0.5 * t.rng() ** 1.5, 0.9 * t.rng(), 0.002, 0.04, 800 + 1300 * t.rng());
    return t.crunch(1.7).cut(3400);
  } },
  ecroulement: { n: 2, make: (v, seed) => {
    const t = new Tape(5, seed);
    const swell = (k: number) => Math.min(1, k * 7) * (1 - k) ** 1.5 * 1.6;
    t.noise({ kind: 'low', f: (k) => 260 + 1500 * Math.min(1, k * 6) * (1 - k) ** 2, q: 0.6, amp: (k) => 2 * swell(k) * (0.75 + 0.25 * Math.sin(k * 60 + v)) });
    for (let i = 0; i < 34; i++) {
      const s = 0.1 + 3.3 * t.rng() ** 1.3;
      const a = swell(s / 5) * t.about(0.5);
      t.ring(s, 54 + 44 * t.rng(), 0.8 * a, 0.26, 0.9).puff(s, 1.9 * a, 0.003, 0.14, 500 + 1100 * t.rng(), 0.5);
      if (i % 3 === 0) t.plate(s, 170 + 300 * t.rng(), 0.5 * a, 0.3, 0.2, 7);
    }
    t.noise({ at: 2.1, long: 2.8, f: 620, q: 0.5, amp: (k) => 0.3 * Math.sin(k * Math.PI) * (1 - k) });
    return t.crunch(1.9).cut(3000);
  } },
  /** Un géant souffre : trente mètres de coque qui plient, et l'air qui passe dedans. */
  geant_gemit: { n: 2, make: (v, seed) => {
    const t = new Tape(4.2, seed);
    const pitch = [1, 0.86][v];
    const breath = (k: number) => Math.sin(k * Math.PI) ** 0.8;
    t.rub({ long: 4.1, rate: (k) => (11 + 9 * Math.sin(k * Math.PI)) * pitch, amp: breath, modes: BEAMS.map(([f, d, a]): Mode => [f * 0.7 * pitch, d * 1.4, a]), rough: 0.6 });
    for (const [f, a] of [[98, 1], [147, 0.8], [233, 0.5]]) t.noise({ long: 4.1, f: (k) => f * pitch * (0.9 + 0.16 * Math.sin(k * Math.PI)), q: 22, amp: (k) => 1.6 * a * breath(k) });
    return t.crunch(1.5).cut(1900);
  } },
  /** Il cède : une membrure casse net, et toute la coque répond. */
  geant_craque: { n: 3, make: (v, seed) => {
    const t = new Tape(2.4, seed);
    t.mix(clang(seed + 1, 1.6, [112, 98, 126][v], 0.9, 0.5, 2), 0, 1.6);
    for (let i = 0; i < 6; i++) crack(t, 0.42 * t.rng() ** 1.5, 0.6 + 0.6 * t.rng());
    crack(t, 0, 1.6);
    t.noise({ long: 2.3, kind: 'low', f: (k) => 1100 * (1 - k) ** 2 + 170, amp: (k) => 1.3 * Math.min(1, k * 30) * (1 - k) ** 2 });
    for (let i = 0; i < 9; i++) t.plate(0.5 + 1.5 * t.rng(), 180 + 380 * t.rng(), 0.25 * t.about(0.5), 0.2, 0.3, 7);
    return t.crunch(1.8).cut(3000);
  } },
  /** Le sable l'avale : un long souffle grave, et des tôles qui lâchent, de plus en plus loin dessous. */
  geant_coule: { n: 1, make: (_, seed) => {
    const t = new Tape(6.2, seed);
    const swell = (k: number) => Math.min(1, k * 6) * (1 - k) ** 1.1;
    t.noise({ kind: 'low', f: (k) => 620 - 380 * k, q: 0.7, amp: (k) => 1.5 * swell(k) });
    t.noise({ f: (k) => 1300 - 700 * k, q: 0.5, amp: (k) => 0.5 * swell(k) });
    t.rub({ long: 5.4, rate: (k) => 21 - 11 * k, amp: (k) => 0.3 * swell(k), modes: BEAMS, rough: 0.7 });
    for (let i = 0; i < 12; i++) {
      const s = 5.2 * (i / 12) + 0.3 * t.rng();
      t.plate(s, 130 + 190 * t.rng(), 0.5 * (1 - s / 7), 0.3, 0.4, 6).ring(s, 58, 0.7 * (1 - s / 7), 0.25, 0.8);
    }
    return t.crunch(1.4).cut(2600);
  } },
  /** Et plus rien : le sable se referme. */
  geant_fini: { n: 1, make: (_, seed) => {
    const t = new Tape(2.6, seed);
    t.ring(0, 52, 0.9, 0.6, 0.8).puff(0, 1.4, 0.02, 0.3, 380, 0.5);
    t.noise({ at: 0.1, long: 2.4, f: (k) => 900 - 500 * k, q: 0.5, amp: (k) => 0.6 * Math.min(1, k * 8) * (1 - k) ** 2 });
    return t.cut(1900);
  } },
  /** Un morceau de géant s'écrase dans le sable. */
  bloc: { n: 3, make: (v, seed) => {
    const t = new Tape(1.7, seed);
    t.ring(0, 47 + 5 * v, 1.5, 0.42, 1.1).puff(0, 2.4, 0.003, 0.16, 560, 0.4).plate(0.004, 108 + 17 * v, 0.7, 0.6, 0.2, 8);
    t.noise({ at: 0.02, long: 1.5, f: (k) => 900 - 560 * k, q: 0.5, amp: (k) => 0.9 * Math.min(1, k * 20) * (1 - k) ** 2 });
    for (let i = 0; i < 6; i++) t.plate(0.1 + 0.6 * t.rng(), 220 + 320 * t.rng(), 0.22 * t.about(0.5), 0.16, 0.3, 6);
    return t.crunch(1.7).cut(2900);
  } },
  /** La corne de brume du désert : le mur se lève, le dernier cercle, la fin. */
  corne: { n: 1, make: (_, seed) => {
    const t = new Tape(4.1, seed);
    const breath = (k: number) => Math.min(1, k * 6) * Math.min(1, (1 - k) * 2.4) ** 1.5;
    for (const [f, a] of [[73.4, 0.8], [74.1, 0.6], [110, 0.7], [146.8, 0.8], [220, 0.7], [293.7, 0.45], [440, 0.2]]) t.noise({ f: (k) => f * (0.97 + 0.03 * Math.min(1, k * 9)), q: 50, amp: (k) => 5 * a * breath(k) });
    t.noise({ kind: 'low', f: 260, amp: (k) => 0.25 * breath(k) });
    return t.crunch(1.8).cut(1800);
  } },
  /** Un coup de masse sur un rail : le compte à rebours. */
  rail: { n: 1, make: (_, seed) => {
    const t = new Tape(0.9, seed);
    bell(t, 0, 262, 0.5, 0.7);
    stamp(t, 0, 0.9);
    return t.cut(3000);
  } },
  vent: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(7.3, seed, true);
    t.noise({ kind: 'low', f: (k) => 190 + 130 * sway(2)(k) + 70 * sway(5, 0.3)(k), q: 0.8, amp: (k) => 0.5 + 0.5 * sway(3, 0.1)(k) * sway(2, 0.6)(k) });
    t.noise({ f: (k) => 430 + 170 * sway(3, 0.2)(k), q: 3, amp: (k) => 0.22 * sway(2, 0.5)(k) ** 2 });
    return t.cut(1500);
  } },
  tempete: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(6.8, seed, true);
    t.noise({ kind: 'low', f: (k) => 330 + 260 * sway(5)(k) * sway(2, 0.4)(k), q: 0.7, amp: (k) => 0.7 + 0.4 * sway(7, 0.2)(k) });
    t.noise({ f: (k) => 620 + 330 * sway(4, 0.3)(k), q: 2.2, amp: (k) => 0.2 + 0.22 * sway(3)(k) });
    // Le sable qui fouette la tôle.
    t.noise({ f: 2100, q: 0.6, amp: (k) => 0.07 + 0.12 * sway(11, 0.3)(k) * sway(3, 0.5)(k) });
    return t.cut(2900);
  } },
  /** Le mur de tempête, de loin puis de près : ça roule sans fin, avec des bouts de tôle dedans. */
  mur: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(5.4, seed, true);
    t.noise({ kind: 'low', f: (k) => 130 + 60 * sway(4)(k), q: 0.9, amp: (k) => 1.3 + 0.5 * sway(3, 0.2)(k) });
    t.noise({ f: (k) => 390 + 150 * sway(5, 0.4)(k), q: 0.8, amp: (k) => 0.5 + 0.35 * sway(7)(k) * sway(2, 0.3)(k) });
    for (let i = 0; i < 9; i++) t.plate(t.rng() * 5.4, 130 + 220 * t.rng(), 0.35 * t.rng(), 0.4, 0.3, 6);
    for (let i = 0; i < 5; i++) t.puff(t.rng() * 5.4, 0.9, 0.3, 0.8, 200, 0.6, 'low');
    return t.crunch(1.4).cut(1700);
  } },
  /** Loin, on ne sait pas quoi : une coque qui plie, une tôle qui bat, une chaîne au vent, un tuyau qui siffle. */
  lointain: { n: 5, make: (v, seed) => {
    const t = new Tape([2.5, 1.8, 2.1, 2.2, 2.4][v], seed);
    if (v === 0) t.rub({ long: 2.1, rate: (k) => 12 + 6 * Math.sin(k * 5), amp: (k) => Math.sin(k * Math.PI) ** 0.7, modes: BEAMS.map(([f, d, a]): Mode => [f * 0.8, d * 1.7, a]), rough: 0.6 });
    if (v === 1) for (const [s, a] of [[0, 1], [0.62, 0.5]]) t.mix(clang(seed + 1, 1.2, 141, 0.8, 0.5, 1), s, a);
    if (v === 2) for (let i = 0; i < 11; i++) t.plate(0.17 * i * t.about(0.15), 172 * t.about(0.05), 0.6 * Math.sin((i + 1) / 4) ** 2, 0.2, 0.3, 7);
    if (v === 3) for (let i = 0; i < 9; i++) t.plate(0.24 * i * t.about(0.2), 620 * t.about(0.2), 0.4 * (1 - i / 12), 0.12, 0.5, 5);
    if (v === 4) for (const [f, a] of [[311, 1], [466, 0.4]]) t.noise({ long: 2.2, f: (k) => f * (0.93 + 0.09 * Math.sin(k * Math.PI)), q: 24, amp: (k) => 2 * a * Math.sin(k * Math.PI) ** 1.5 });
    // Entre là-bas et ici, il y a de l'air et du sable : il ne reste que le milieu, et un écho.
    const dry = new Tape(t.long, seed + 9).mix(t);
    return t.mix(dry, 0.21, 0.4).mix(dry, 0.37, 0.22).cut(1500);
  } },
  /** Le chant des dunes : le sable qui coule tout seul fait une note, très bas. */
  chant: { n: 1, loop: true, make: (_, seed) => {
    const t = new Tape(3.7, seed, true);
    for (const [f, a] of [[73.4, 1], [146.8, 0.7], [220, 0.3], [293, 0.14]]) t.noise({ f: (k) => f * (1 + 0.014 * Math.sin(TAU * 2 * k + f)), q: 20, amp: (k) => 2.2 * a * (0.6 + 0.4 * sway(3, f)(k)) });
    t.noise({ f: 900, q: 0.5, amp: (k) => 0.12 + 0.06 * sway(2)(k) });
    return t.cut(1100);
  } },
  moteur_chenilles_2: { n: 1, loop: true, make: (_, s) => engine('chenilles', 1, s) },
  moteur_roues_2: { n: 1, loop: true, make: (_, s) => engine('roues', 1, s) },
  moteur_pattes_2: { n: 1, loop: true, make: (_, s) => engine('pattes', 1, s) },
  moteur_chenilles_3: { n: 1, loop: true, make: (_, s) => engine('chenilles', 2, s) },
  moteur_roues_3: { n: 1, loop: true, make: (_, s) => engine('roues', 2, s) },
  moteur_pattes_3: { n: 1, loop: true, make: (_, s) => engine('pattes', 2, s) },
  ...METAL,
  ...FIELD,
  ...DECK,
} satisfies Record<string, Recipe>;

export type SoundId = keyof typeof RECIPES;
export const SOUND_IDS = Object.keys(RECIPES) as SoundId[];
export const recipe = (id: SoundId): Recipe => RECIPES[id];

/** Grave une version d'un son. Toujours la même d'une fois sur l'autre. */
export function engrave(id: SoundId, v: number) {
  const tape = recipe(id).make(v, SOUND_IDS.indexOf(id) * 7919 + v * 101 + 5);
  return tape.finish();
}
