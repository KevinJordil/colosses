import { Tape, type Mode } from './tape';
import { MOUTHS, shout, type Vowel } from './throats';

/**
 * L'orchestre : ce qu'on trouve dans un hangar. Des cordes frottées trop fort, une guitare grave dans un ampli crevé,
 * un marteau-pilon, des fûts, de la tôle, une cloche fêlée, des tuyaux de vapeur. Aucun son ne vient d'un synthé :
 * une corde, un tuyau ou une tôle, et ce qu'ils font quand on les maltraite.
 */
interface Voice {
  /** Les hauteurs gravées, en demi-tons (69 = la 440). Les autres notes se lisent un peu plus vite ou plus lentement. */
  roots: number[];
  /** Versions de chaque hauteur. */
  n?: number;
  /** Se tient tant qu'on veut : la longueur de la boucle, en secondes. */
  loop?: number;
  make(root: number, v: number, seed: number, long: number): Tape;
}

const TAU = Math.PI * 2;
export const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Une caisse de violoncelle, en plus grossier : du bois, puis le chevalet qui grogne. */
const WOOD: [number, number, number][] = [[98, 5, 0.7], [176, 7, 1], [228, 6, 0.8], [330, 5, 0.7], [520, 4, 0.6], [860, 3, 0.5], [1500, 2, 0.45], [2300, 1.6, 0.4]];
/** Un pavillon de tôle. */
const HORN: [number, number, number][] = [[240, 3, 0.6], [430, 4, 1], [760, 4, 0.9], [1150, 3, 0.5], [1900, 2, 0.2]];
/** Un ampli crevé dans une caisse en bois. */
const CAB: [number, number, number][] = [[105, 2.5, 0.8], [410, 3, -0.45], [1500, 1.4, 0.6], [2400, 2, 0.5]];
/** La charpente du hangar, accordée sur ré. */
const HULL: Mode[] = [[73.4, 0.5, 0.7], [110, 0.42, 0.8], [147.2, 0.36, 0.9], [221, 0.24, 0.7], [311, 0.18, 0.5], [447, 0.12, 0.45], [702, 0.08, 0.3], [1130, 0.05, 0.18]];
const TIN: Mode[] = [[620, 0.07, 0.8], [980, 0.06, 1], [1460, 0.05, 0.7], [2210, 0.04, 0.4], [3100, 0.03, 0.2]];

/**
 * Ce qui se tient : plusieurs joueurs qui ne sont jamais d'accord. Chaque tour de corde a sa force à lui et un peu de crin
 * qui accroche ; leurs hauteurs flottent, chacune de son côté. Tout revient au départ au bout de la boucle.
 */
function crowd(t: Tape, f: number, players: number, { rasp = 0.4, float = 5, spread = 1, open = 0 }) {
  const { data, rng } = t;
  const n = data.length;
  for (let p = 0; p < players; p++) {
    // Un nombre entier de tours, et certains un de plus ou de moins : ils battent ensemble.
    const turns = Math.round(f * t.long) + [0, 1, -1, 0, 2, -2][p % 6] * spread;
    const sways = [2, 3, 5].map((k) => [k, rng() * TAU, ((f * (2 ** (float / 1200) - 1) * t.long) / (TAU * k)) * t.about(0.5)]);
    const force = Float32Array.from({ length: turns + 8 }, () => t.about(0.16));
    const [s1, s2] = [rng() * TAU, rng() * TAU];
    const step = turns / n;
    const place = (k: number) => sways.reduce((x, [w, a, d]) => x + d * (Math.sin(TAU * w * k + a) - Math.sin(a)), turns * k + p / players);
    let [last, scrape, x, pace, breath] = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      // La main ne change pas à chaque point : on ne refait le calcul que de loin en loin.
      if (!(i & 63)) {
        const k = i / n;
        x = place(k);
        pace = (place(k + 64 / n) - x) / 64;
        breath = 0.8 + 0.12 * Math.sin(TAU * 2 * k + s1) + 0.08 * Math.sin(TAU * 3 * k + s2);
      } else x += pace;
      const lap = Math.floor(x);
      const ph = x - lap;
      // La corde colle au crin, puis glisse d'un coup : une dent de scie, arrondie là où elle casse.
      let now = 1 - 2 * ph;
      if (ph < step * 2) now *= ph / (step * 2);
      else if (ph > 1 - step * 2) now *= (1 - ph) / (step * 2);
      // Lèvres ou anche : une bouffée par tour au lieu d'une dent.
      if (open) now += (Math.exp(-((ph - 0.5) ** 2) * 60) * 1.7 - 0.4 - now) * open;
      now *= force[((lap % turns) + turns) % turns];
      scrape += (rng() * 2 - 1 - scrape) * 0.55;
      const stick = (1 - ph) * (1 - ph);
      data[i] += ((now + last) * 0.5 + scrape * rasp * stick * stick) * breath;
      last = now;
    }
  }
  return t;
}

/** Un son tout droit qui tremble un peu : `turns` tours sur la boucle, `shake` : de combien il hésite. */
function hum(t: Tape, turns: number, amp: number, shake: number) {
  const { data, rng } = t;
  const [a, b] = [rng() * TAU, rng() * TAU];
  const place = (k: number) => TAU * turns * k + shake * Math.sin(TAU * 13 * k + a);
  let [c, s, dc, ds, force] = [1, 0, 1, 0, 0];
  for (let i = 0; i < data.length; i++) {
    if (!(i & 63)) {
      const k = i / data.length;
      const at = place(k);
      const pace = (place(k + 64 / data.length) - at) / 64;
      [c, s, dc, ds] = [Math.cos(at), Math.sin(at), Math.cos(pace), Math.sin(pace)];
      force = amp * (0.75 + 0.15 * Math.sin(TAU * 3 * k + b) + 0.1 * Math.sin(TAU * 17 * k + a));
    }
    data[i] += s * force;
    [c, s] = [c * dc - s * ds, s * dc + c * ds];
  }
}

/** L'ampli : on serre, on écrase deux fois, et le haut-parleur garde ce qu'il peut. */
function amp(t: Tape, drive: number, top = 3300) {
  t.cut(85, 'high').crunch(drive);
  // De travers : un ampli fatigué n'écrase pas pareil en haut et en bas.
  t.data.forEach((v, i) => (t.data[i] = v + 0.16));
  t.crunch(2).cut(50, 'high');
  return t.body(1, CAB).cut(top).cut(top * 1.25);
}

/** Une corde grave jouée à l'archet, d'un seul coup. */
function stroke(root: number, v: number, seed: number) {
  const t = new Tape(1.1, seed);
  const f = hertz(root);
  const line = crowd(new Tape(1.1, seed + 1), f, 3, { rasp: 1.1, float: 9, spread: 1 }).body(0.5, WOOD);
  line.data.forEach((x, i) => (t.data[i] = x * Math.min(1, i / 580) * Math.exp((-i / 32000) * (3.6 + 0.5 * v))));
  t.puff(0, 0.5, 0.003, 0.05, 1500, 0.6);
  return t.crunch(1.7).cut(3000);
}

/** Une cloche fondue avec ce qu'on avait, puis fendue. Le bord de la fente bat tant que ça vibre fort. */
function bell(root: number, long: number, seed: number) {
  const t = new Tape(long, seed);
  const f = hertz(root);
  for (const [ratio, a, fade] of [[0.5, 0.75, 1], [1, 1, 0.72], [1.19, 0.6, 0.6], [1.5, 0.3, 0.45], [2, 0.6, 0.42], [2.52, 0.22, 0.28], [2.99, 0.2, 0.24], [4.1, 0.14, 0.14], [5.4, 0.08, 0.09]]) {
    // Fêlée : chaque son est double, et les deux se battent.
    t.ring(0, f * ratio, a * 0.6, long * fade).ring(0.002, f * ratio * 1.0045 + 0.5, a * 0.42, long * fade * 0.8);
  }
  t.rub({ long: 1.1, rate: f / 2, amp: (k) => 0.16 * (1 - k) ** 2.4, modes: TIN, rough: 0.5 });
  t.puff(0, 0.9, 0.001, 0.02, 2100, 0.6).plate(0, 410, 0.2, 0.09, 0.4, 5);
  return t.crunch(1.2).cut(4200);
}

export const INSTRUMENTS = {
  /** Les violoncelles et la contrebasse. */
  cordes: { roots: [38, 45, 52, 58], loop: 3.4, make: (root, _, seed, long) => crowd(new Tape(long, seed, true), hertz(root), 4, { rasp: 0.55, float: 6 }).body(0.35, WOOD).crunch(1.3).cut(2700) },
  archet: { roots: [38], n: 2, make: stroke },
  /** Des tuyaux de vapeur. Ça souffle autant que ça chante, et la pression ne tient pas. */
  orgue: { roots: [46, 55, 62], loop: 3, make: (root, _, seed, long) => {
    const t = new Tape(long, seed, true);
    const f = hertz(root);
    for (const [h, a, d] of [[1, 1, 0], [1, 0.7, 2], [2, 0.34, 1], [3, 0.2, -1], [4, 0.07, 0], [5, 0.05, 1]]) hum(t, Math.round(f * h * t.long) + d, a, 0.03 * h * h);
    for (const [h, a] of [[1, 5], [2, 2.6], [3.02, 1.8]]) t.noise({ f: f * h, q: 34, amp: (k) => a * (0.7 + 0.3 * Math.sin(TAU * 5 * k + h)) });
    t.noise({ f: 1500, q: 0.5, amp: 0.3 });
    return t.crunch(1.1).cut(3000);
  } },
  /** La corne : un pavillon de cargo soudé sur la chaudière. C'est elle qui crie le thème. */
  corne: { roots: [38, 46, 55], loop: 3, make: (root, _, seed, long) => {
    const t = crowd(new Tape(long, seed, true), hertz(root), 3, { rasp: 0.5, float: 5, open: 0.85 });
    // Ça grogne : la membrane bat de travers.
    t.data.forEach((v, i) => (t.data[i] = v * (0.86 + 0.14 * Math.sin((TAU * 71 * i) / t.data.length))));
    return t.body(0.3, HORN).crunch(1.9).cut(2300);
  } },

  /** La guitare grave, presque propre. */
  baryton: { roots: [38, 45, 52], make: (root, _, seed) => {
    const t = new Tape(3.8, seed);
    const f = hertz(root);
    t.pluck(0, f, 1, { fade: 5, dull: 0.36, pick: 0.13, soft: 2600 }).pluck(0.004, f * 1.0028, 0.6, { fade: 3.4, dull: 0.3, pick: 0.21, soft: 3200 });
    t.puff(0, 0.25, 0.001, 0.012, 1900);
    return t.crunch(1.5).body(0.7, [[120, 2, 0.4], [260, 2, 0.3], [1700, 1.4, 0.7]]).cut(3000);
  } },
  /** La même, à fond : deux cordes à la quinte et l'octave. */
  accord: { roots: [34, 39], n: 2, make: (root, v, seed) => {
    const t = new Tape(3, seed);
    for (const [up, a, late] of [[0, 1, 0], [7, 0.8, 0.007], [12, 0.6, 0.014]]) t.pluck(late * (1 + v), hertz(root + up) * (1 + 0.0012 * (v ? 1 : -1)), a, { fade: 6, dull: 0.4, pick: 0.11 + 0.05 * v, soft: 4000 });
    return amp(t, 7);
  } },
  /** La paume sur les cordes : ça cogne au lieu de sonner. */
  etouffe: { roots: [38], n: 4, make: (root, v, seed) => {
    const t = new Tape(0.5, seed);
    for (const [up, a] of [[0, 1], [7, 0.6]]) t.pluck(0.003 * up * 0.2, hertz(root + up), a * t.about(0.08), { fade: 0.42, dull: 0.5, pick: 0.09 + 0.02 * v, soft: 2600 });
    t.puff(0, 0.3, 0.001, 0.014, 1100, 0.6);
    return amp(t, 5, 2600);
  } },
  basse: { roots: [27, 33], make: (root, _, seed) => {
    const t = new Tape(2.8, seed);
    t.pluck(0, hertz(root), 1, { fade: 4.5, dull: 0.42, pick: 0.2, soft: 1500 }).pluck(0.003, hertz(root + 12), 0.35, { fade: 2.4, dull: 0.4, pick: 0.1, soft: 2600 });
    // Un petit haut-parleur ne rend pas la corde elle-même : c'est son grognement qu'on doit entendre.
    return t.crunch(3).cut(62, 'high').body(0.8, [[160, 1.5, 0.5], [700, 1, 1.3], [1300, 1.2, 0.8]]).cut(2200);
  } },

  /** Le marteau-pilon : la masse tombe, l'enclume répond, la vapeur s'en va. */
  pilon: { roots: [0], n: 3, make: (_r, v, seed) => {
    const t = new Tape(1.5, seed);
    t.ring(0, 52 + v, 1.1, 0.36, 1.5).ring(0, 109, 0.9, 0.2, 0.7).puff(0, 2.2, 0.0015, 0.05, 900, 0.5);
    t.plate(0.003, 146 + 7 * v, 0.5, 0.5, 0.3, 7).plate(0.004, 390, 0.22, 0.2, 0.3, 6);
    t.noise({ at: 0.16, long: 0.7, f: (k) => 1500 - 600 * k, q: 0.6, amp: (k) => 0.34 * Math.min(1, k * 9) * (1 - k) ** 2 });
    return t.crunch(2).cut(3300);
  } },
  /** Des fûts vides. */
  fut: { roots: [36, 43], n: 3, make: (root, v, seed) => {
    const t = new Tape(0.8, seed);
    const f = hertz(root) * (1 + 0.012 * v);
    t.ring(0, f, 1.2, 0.36, 0.7).ring(0, f * 1.63, 0.6, 0.2, 0.5).ring(0.002, f * 2.4, 0.3, 0.13, 0.3).puff(0, 1.4, 0.002, 0.05, 600, 0.5);
    return t.plate(0.004, 262 + 15 * v, 0.2, 0.22, 0.4, 6).crunch(1.7).cut(2200);
  } },
  /** Un bout de rail pendu à une chaîne. */
  enclume: { roots: [0], n: 3, make: (_r, v, seed) => {
    const t = new Tape(1.3, seed);
    for (const [f, a, d] of [[587, 0.7, 0.9], [1108, 0.6, 0.6], [1790, 0.4, 0.4], [2630, 0.25, 0.25], [3540, 0.12, 0.16]]) t.ring(0, f * (1 + 0.013 * (v - 1)) * t.about(0.006), a * t.about(0.25), d);
    return t.puff(0, 1.1, 0.001, 0.012, 2400, 0.6).plate(0, 230, 0.35, 0.12, 0.4, 5).crunch(1.3).cut(4400);
  } },
  /** Une plaque de tôle qu'on fouette avec une chaîne : la caisse claire. */
  fouet: { roots: [0], n: 3, make: (_r, v, seed) => {
    const t = new Tape(0.9, seed);
    t.puff(0, 2.4, 0.001, 0.09, 1500, 0.4).ring(0, 172 + 8 * v, 0.9, 0.13, 0.5);
    t.plate(0, 236 + 13 * v, 0.7, 0.34, 0.1, 8);
    for (let i = 0; i < 7; i++) t.plate(0.012 + 0.03 * i * t.about(0.5), 760 * t.about(0.25), 0.4 * (1 - i / 8), 0.06, 0.3, 5);
    return t.crunch(2.1).cut(4300);
  } },
  chaine: { roots: [0], n: 4, make: (_r, v, seed) => {
    const t = new Tape(0.42, seed);
    for (let i = 0; i < 8; i++) t.plate(0.022 * i * t.about(0.4), (1150 + 130 * v) * t.about(0.3), 0.5 * (1 - i / 9) * t.about(0.4), 0.05, 0.3, 4);
    return t.cut(5200).cut(600, 'high');
  } },
  /** Une grande tôle lâchée à plat. */
  fracas: { roots: [0], n: 1, make: (_r, _v, seed) => {
    const t = new Tape(3, seed);
    t.puff(0, 1.8, 0.002, 0.16, 1500, 0.4).ring(0, 58, 1, 0.5, 1.2);
    t.noise({ long: 2.8, f: (k) => 3200 - 1900 * k, q: 0.4, amp: (k) => 0.7 * Math.min(1, k * 120) * (1 - k) ** 3.2 });
    for (let i = 0; i < 5; i++) t.plate(0.004 * i, 180 + 61 * i, 0.45, 1.3 * t.about(0.3), 0, 8);
    return t.crunch(1.7).cut(3500);
  } },
  soupape: { roots: [0], n: 3, make: (_r, v, seed) => new Tape(0.6, seed).noise({ f: (k) => 1900 + 200 * v - 900 * k, q: 0.7, amp: (k) => Math.min(1, k * 22) * (1 - k) ** 2.6 }).cut(3500).cut(350, 'high') },
  cloche: { roots: [50, 57], make: (root, _, seed) => bell(root, root > 52 ? 3.4 : 4.5, seed) },

  /** La coque qui travaille : le bourdon de tout le morceau. */
  bourdon: { roots: [38], loop: 5.45, make: (_r, _v, seed, long) => {
    const t = new Tape(long, seed, true);
    t.rub({ rate: (k) => 18.3 + 1.6 * Math.sin(TAU * 2 * k) + 0.9 * Math.sin(TAU * 5 * k + 1), amp: (k) => 0.55 + 0.3 * Math.sin(TAU * k) + 0.15 * Math.sin(TAU * 4 * k), modes: HULL, rough: 0.7 });
    t.noise({ f: 146.8, q: 26, amp: (k) => 0.9 + 0.5 * Math.sin(TAU * 3 * k) }).noise({ kind: 'low', f: 210, amp: 0.4 });
    return t.crunch(1.3).cut(1500);
  } },
  /** L'air qui passe dans les tuyaux vides. */
  souffle: { roots: [50], loop: 4.2, make: (_r, _v, seed, long) => {
    const t = new Tape(long, seed, true);
    for (const [f, a, turns] of [[146.8, 1, 1], [220, 0.9, 2], [293.7, 0.6, 3], [440, 0.35, 2]]) t.noise({ f: (k) => f * (1 + 0.012 * Math.sin(TAU * turns * k + f)), q: 30, amp: (k) => 2.4 * a * (0.55 + 0.45 * Math.sin(TAU * turns * k + f * 2)) });
    t.noise({ f: 700, q: 0.5, amp: (k) => 0.2 + 0.1 * Math.sin(TAU * 2 * k) });
    return t.cut(1900);
  } },
  /** Une tôle frottée de plus en plus fort : quelque chose arrive. Dure deux mesures, moins un cheveu. */
  montee: { roots: [38], make: (_r, _v, seed) => {
    const t = new Tape(7.2, seed);
    t.rub({ long: 7, rate: (k) => 24 + 50 * k * k, amp: (k) => k ** 1.7, modes: [...HULL, ...TIN.map(([f, d, a]): Mode => [f * 0.8, d * 3, a * 0.4])], rough: 0.8 });
    t.noise({ long: 7.1, f: (k) => 300 + 1300 * k * k, q: 0.8, amp: (k) => 1.2 * k ** 2.6 });
    return t.crunch(1.6).cut(2600);
  } },

  // --- L'abordage : on ne joue plus dans le hangar, on joue sur le pont, avec ce qu'on a sous la main
  /** Une vielle à roue, grave et grinçante : la roue ne s'arrête jamais, le son ne respire pas, il nargue. */
  vielle: { roots: [45, 50, 55, 60], loop: 3.1, make: (root, _, seed, long) => {
    const t = crowd(new Tape(long, seed, true), hertz(root), 2, { rasp: 0.85, float: 4, spread: 1 });
    // Un tour de roue un peu voilé.
    t.data.forEach((v, i) => (t.data[i] = v * (0.9 + 0.1 * Math.sin((TAU * 8 * i) / t.data.length))));
    return t.body(0.22, [[290, 4, 0.7], [540, 4, 1], [980, 4, 1.1], [1620, 3, 1], [2500, 3, 0.7]]).crunch(1.8).cut(3400);
  } },
  /** Le « chien » de la vielle : un chevalet qui décolle quand on donne un coup de poignet. Il bourdonne, il marque la danse. */
  chien: { roots: [38], n: 3, make: (root, v, seed) => {
    const t = new Tape(0.34, seed);
    const line = crowd(new Tape(0.34, seed + 1), hertz(root + 12), 2, { rasp: 1.6, float: 12, open: 0.4 }).body(0.1, [[520, 3, 0.6], [1050, 3, 1], [1750, 3, 1], [2600, 3, 0.6]]);
    line.data.forEach((x, i) => (t.data[i] = x * Math.min(1, i / 160) * Math.exp((-i / 32000) * (13 + 2 * v))));
    return t.crunch(3).cut(3300).cut(240, 'high');
  } },
  /** Des hommes qui tiennent une note, la bouche presque fermée, plus fort que ce qu'ils peuvent. */
  choeur: { roots: [38, 45, 50, 55], loop: 3.3, make: (root, _, seed, long) => {
    const t = crowd(new Tape(long, seed, true), hertz(root), 6, { rasp: 0.5, float: 16, spread: 2, open: 1 });
    return t.body(0.03, root > 47 ? MOUTHS.a.map(([f, q, a]): [number, number, number] => [f * 0.93, q, a]) : MOUTHS.o).crunch(1.3).cut(2600);
  } },
  /** Ho ! Tout le pont d'un coup, sur la note qu'on veut. */
  ho: { roots: [50], n: 4, make: (root, v, seed) => {
    const t = new Tape(0.62, seed);
    const [from, to] = ([['o', 'o'], ['a', 'o'], ['o', 'a'], ['e', 'a']] as [Vowel, Vowel][])[v];
    // Six gorges, et trois plus bas : le même cri à l'octave.
    const cry = { from, to, rasp: 0.6, loose: 0.035, bend: (k: number) => 0.9 + 0.13 * Math.min(1, k * 9) - 0.24 * k ** 2, force: (k: number) => Math.min(1, k * 22) * (1 - k) ** 1.1 };
    shout(t, 0, 0.44, 1, { ...cry, men: 6, f: hertz(root) });
    shout(t, 0.004, 0.4, 0.7, { ...cry, men: 3, f: hertz(root - 12) });
    return t.crunch(1.9).cut(3000);
  } },
  /** Dix bottes sur la tôle, à peu près ensemble. */
  pieds: { roots: [0], n: 4, make: (_r, v, seed) => {
    const t = new Tape(0.6, seed);
    t.ring(0, 61 + 3 * v, 1.3, 0.2, 0.9);
    for (let i = 0; i < 7; i++) {
      const s = 0.026 * t.rng();
      const a = 0.5 + 0.5 * t.rng();
      t.strike(s, [[103, 0.17, 0.9], [178, 0.15, 1], [267, 0.13, 0.9], [402, 0.1, 0.7], [598, 0.07, 0.5], [880, 0.05, 0.35]].map(([f, d, x]): Mode => [f * (1 + 0.03 * v), d, x]), 0.4 * a, 1000).puff(s, 0.7 * a, 0.001, 0.022, 800 + 500 * t.rng(), 0.6);
    }
    return t.crunch(1.8).cut(3000);
  } },
  /** Un bidon retourné, frappé à la paume, au bord ou au milieu. */
  bidon: { roots: [45, 52], n: 4, make: (root, v, seed) => {
    const t = new Tape(0.5, seed);
    const f = hertz(root) * (1 + 0.02 * v);
    t.ring(0, f, 1, 0.16, 0.35).ring(0, f * 1.58, 0.7, 0.12, 0.25).ring(0.001, f * 2.31, 0.5, 0.09, 0.1).puff(0, 1.2, 0.0012, 0.02, 1100, 0.6);
    return t.plate(0.002, f * 3.3, 0.34, 0.12, 0.2, 5).crunch(1.6).cut(3000);
  } },
} satisfies Record<string, Voice>;

export type Instrument = keyof typeof INSTRUMENTS;
export const INSTRUMENT_IDS = Object.keys(INSTRUMENTS) as Instrument[];
export const voice = (id: Instrument): Voice => INSTRUMENTS[id];

/** Grave une note : `r` son rang dans `roots`, `v` sa version. */
export function forgeNote(id: Instrument, r: number, v: number) {
  const { roots, make, loop = 0 } = voice(id);
  return make(roots[r], v, INSTRUMENT_IDS.indexOf(id) * 6151 + r * 331 + v * 47 + 11, loop).finish();
}

/** Où trouver cette note : la hauteur gravée la plus proche, et à quelle vitesse la lire. */
export function reach(id: Instrument, note: number) {
  const { roots, loop } = voice(id);
  if (!roots[0]) return { r: 0, rate: 1 };
  let r = 0;
  roots.forEach((root, i) => Math.abs(root - note) < Math.abs(roots[r] - note) && (r = i));
  const f = hertz(roots[r]);
  // Une boucle ne contient que des tours entiers : elle est un cheveu à côté, on la rattrape ici.
  const real = loop && loop < 4 ? Math.round(f * loop) / loop : f;
  return { r, rate: hertz(note) / real };
}

/** Le hangar : ce que la tôle, au fond, renvoie de tout ça. Une oreille à la fois. */
export function hall(side: 0 | 1) {
  const t = new Tape(2.2, 4001 + side * 77);
  // Les premiers retours : les murs, le toit, la porte.
  for (const [s, a] of [[0.019, 0.5], [0.031, 0.42], [0.047, 0.4], [0.067, 0.3], [0.093, 0.26], [0.128, 0.2]]) t.puff(s * (side ? 1.13 : 1), a, 0.0008, 0.012, 1900, 0.4);
  // La traîne : les aigus meurent les premiers.
  t.noise({ at: 0.02, long: 2.1, kind: 'low', f: (k) => 3400 * (1 - k) ** 2.2 + 320, q: 0.6, amp: (k) => 0.34 * Math.min(1, k * 40) * Math.exp(-5.2 * k) });
  t.noise({ at: 0.03, long: 1.4, f: 620 + 90 * side, q: 5, amp: (k) => 0.1 * Math.exp(-5 * k) * (1 - k) });
  t.cut(130, 'high').cut(4800);
  // Même énergie à gauche et à droite.
  let sum = 0;
  for (const v of t.data) sum += v * v;
  const k = 1 / Math.sqrt(sum);
  t.data.forEach((v, i) => (t.data[i] = v * k));
  return t.data;
}
