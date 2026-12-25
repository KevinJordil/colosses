import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHEST, goggles, grime, onChest, PARTS, Sculpt, shape, skull, strap, stuff, toolShape, type Ring, type Stuff } from '../crew/body';
import { FINISH, type V3 } from '../parts';

// Le vestiaire : chaque métier est un homme du bord (src/crew/body.ts), avec ses habits, son outil, et une forme qu'on reconnaît de loin.
// Tireur : un long manteau, un grand chapeau, un fusil plus haut que lui. Abordeur : une armoire en tôle derrière une porte de chaudière.
// Pillard : une capuche et un sac énorme. Mécano : un masque de soudeur et deux bouteilles. Et le capitaine, qui sort pour l'abordage.

export type Trade = 'tireur' | 'abordeur' | 'pillard' | 'mecano' | 'capitaine';

/** Les morceaux de tout le monde, puis ce que chaque métier porte en plus : à la main ou sur le dos, trois pans de toile, et deux épaulières. */
export const LIMBS = [...PARTS, 'gear', 'tailL', 'tailR', 'back', 'capL', 'capR'] as const;
export type Limb = (typeof LIMBS)[number];
export const N = LIMBS.length;
export const AT = Object.fromEntries(LIMBS.map((l, i) => [l, i])) as Record<Limb, number>;

const TEAM: Stuff = { c: '#eceef0', team: true };
/** La même couleur sur de la tôle : elle s'écaille. */
const PLATE: Stuff = { c: '#dfe1e3', f: FINISH.painted, r: 0.42, team: true };
const TROUSERS = stuff('#2f2b27');
const SUIT = stuff('#4a4238');
const COAT = stuff('#2f2620');
const HIDE = stuff('#5a3a22');
const HIDE2 = stuff('#35241a');
const BOOT = stuff('#1c1613');
const GLOVE = stuff('#4a3220');
const RAG = stuff('#7a2f22');
const BONE = stuff('#a08c68');
const FELT = stuff('#6b563b');
const CANVAS = stuff('#8a7450');
const SACK = stuff('#7d6239');
const STEEL = stuff('#8d8f90', FINISH.cast, 0.35);
const BARE = stuff('#b9babb', FINISH.bare, 0.25);
const BLACK = stuff('#2b2c2e', FINISH.cast, 0.35);
const BRASS = stuff('#b8873a', FINISH.brass, 0.3);
const RUST = stuff('#7a4a30', FINISH.painted, 0.75);
const WOOD = stuff('#5c4026');
const GLASS = stuff('#0a100e', FINISH.painted, 0);
const EMBER: Stuff = { c: '#5a2d08', lit: true };

/** Un pan de toile ou de tôle courbé autour de Y, d'un angle à l'autre ; 0 : devant. `rag` : bas déchiré. */
function drape(s: Sculpt, from: number, to: number, rows: Ring[], mat: Stuff, { cols = 9, thick = 0.009, fold = 0.03, rag = 0, dark = 0.25, edge }: { cols?: number; thick?: number; fold?: number; rag?: number; dark?: number; edge?: [number, number] } = {}) {
  if (Sculpt.rough) cols = Math.max(4, Math.ceil(cols * 0.55));
  const up = [...rows].sort((p, q) => p[0] - q[0]);
  const [low, high] = [up[0][0], up[up.length - 1][0]];
  const dirt = grime(1, 0.8);
  s.grid(up.map(([y, rx, rz, cx = 0, cz = 0], r) => {
    const down = (high - y) / (high - low || 1);
    const line = (off: number) => Array.from({ length: cols }, (_, i): V3 => {
      const a = from + ((to - from) * i) / (cols - 1);
      const k = 1 + fold * down * Math.sin(a * 6 + from * 3 + r * 0.5);
      const torn = r ? 0 : (rag * ((i * 37) % 7)) / 6;
      return [cx + Math.sin(a) * (rx * k - off), y + torn, cz + Math.cos(a) * (rz * k - off)];
    });
    return [...line(0), ...line(thick).reverse()];
    // Le bas traîne dans la poussière et le cambouis.
  }), mat, (p, _r, i) => dirt(p) * (1 - dark * ((high - p[1]) / (high - low || 1))) * (i >= cols ? 0.55 : 1), edge);
}

/** Une plaque découpée, d'épaisseur `t` ; `points` : (y, z) autour d'un milieu qui les voit tous. */
function slab(s: Sculpt, points: [number, number][], t: number, mat: Stuff) {
  let area = 0;
  points.forEach(([y, z], i) => {
    const [y2, z2] = points[(i + 1) % points.length];
    area += y * z2 - y2 * z;
  });
  const ring = area < 0 ? [...points].reverse() : points;
  const mid = ring.reduce(([a, b], [y, z]) => [a + y / ring.length, b + z / ring.length], [0, 0]);
  const at = (x: number) => ring.map(([y, z]): V3 => [x, y, z]), hub = (x: number) => ring.map((): V3 => [x, mid[0], mid[1]]);
  const edge: [number, number] | undefined = mat.f ? [0.6, 0.2] : undefined;
  s.grid([at(t / 2), hub(t / 2)], mat, undefined, edge).grid([hub(-t / 2), at(-t / 2)], mat, undefined, edge).grid([at(-t / 2), at(t / 2)], mat, undefined, edge);
}
const wider = (rings: Ring[], x: number, z = x): Ring[] => rings.map(([y, rx, rz, cx, cz, sq]) => [y, rx * x, rz * z, cx, cz, sq]);

// ------------------------------------------------------------ Des morceaux pour plusieurs

function hips(belt: Stuff, extra?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  s.loft([[-0.1, 0.09, 0.085, 0, -0.005], [-0.06, 0.142, 0.108, 0, -0.006, 2.4], [0, 0.162, 0.118, 0, -0.006, 2.5], [0.06, 0.156, 0.112, 0, -0.002, 2.4], [0.12, 0.148, 0.106]], TROUSERS, 14, 0.012, grime(0.8));
  s.loft([[0.05, 0.172, 0.13, 0, 0, 2.4], [0.105, 0.172, 0.13, 0, 0, 2.4]], belt, 14);
  s.box(0.06, 0.05, 0.016, BRASS, [0.01, 0.078, 0.134]);
  extra?.(s);
  return s.done();
}
function neck(s: Sculpt) {
  s.loft([[0.42, 0.058, 0.062], [0.5, 0.054, 0.058, 0, 0.012], [0.55, 0.055, 0.06, 0, 0.02]], stuff('#7d5947'), 10, 0, () => 0.6);
}
/** `wide` : grosseur du bras. `cap` : ce qui couvre l'épaule. */
function sleeve(e: number, cloth: Stuff, wide: number, cap?: (s: Sculpt, e: number) => void) {
  const s = new Sculpt().stout(1.24 * wide, 1, 1.24 * wide);
  s.loft([[0.055, 0.03, 0.035, -e * 0.012], [0.04, 0.062, 0.062, -e * 0.012], [0, 0.074, 0.074], [-0.06, 0.068, 0.07], [-0.14, 0.057, 0.061], [-0.22, 0.052, 0.054], [-0.285, 0.05, 0.053], [-0.31, 0.036, 0.04]], cloth, 11, 0.035, grime(1, 0.8));
  cap?.(s, e);
  return s.done();
}
/** Avant-bras : la manche, puis un gant à manchette. */
function forearm(cloth: Stuff, wide: number, extra?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.32 * wide, 1, 1.32 * wide);
  s.loft([[0.03, 0.036, 0.038], [0, 0.051, 0.054], [-0.06, 0.05, 0.053], [-0.13, 0.043, 0.046], [-0.2, 0.038, 0.04]], cloth, 11, 0.035, grime());
  s.loft([[-0.14, 0.055, 0.057], [-0.15, 0.056, 0.058], [-0.2, 0.044, 0.046], [-0.235, 0.034, 0.037], [-0.265, 0.03, 0.036]], GLOVE, 11, 0.015, grime(1, 0.9));
  extra?.(s);
  return s.done();
}
function thigh(e: number, wide: number, extra?: (s: Sculpt, e: number) => void) {
  const s = new Sculpt().stout(1.34 * wide, 0.93, 1.3 * wide);
  s.loft([[0.07, 0.04, 0.05], [0.045, 0.082, 0.09], [-0.02, 0.092, 0.1], [-0.12, 0.09, 0.096], [-0.24, 0.079, 0.084], [-0.35, 0.068, 0.072, 0, 0.004], [-0.43, 0.064, 0.069, 0, 0.004], [-0.475, 0.044, 0.05]], TROUSERS, 12, 0.03, grime());
  extra?.(s, e);
  return s.done();
}
/** Tibia dans une haute botte. */
function shin(wide: number, extra?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.4 * wide, 0.905, 1.36 * wide);
  s.loft([[0.035, 0.045, 0.05], [0, 0.063, 0.069, 0, 0.004], [-0.06, 0.064, 0.071, 0, -0.004], [-0.12, 0.062, 0.07, 0, -0.01]], TROUSERS, 11, 0.02, grime(0.95));
  s.loft([[-0.085, 0.072, 0.08, 0, -0.008], [-0.1, 0.074, 0.082, 0, -0.008], [-0.18, 0.068, 0.078, 0, -0.012], [-0.3, 0.055, 0.063, 0, -0.004], [-0.38, 0.05, 0.057], [-0.44, 0.052, 0.06]], BOOT, 12, 0.025);
  extra?.(s);
  return s.done();
}

// ------------------------------------------------------------ Le tireur

/** Le manteau s'ouvre devant ; ses pans suivent les genoux. */
const skirt = (long: number): Ring[] => [[0.1, 0.176, 0.136], [0, 0.2, 0.146], [-0.14, 0.228, 0.158, 0, 0.004], [-0.32, 0.246, 0.178, 0, 0.004], [-long, 0.272, 0.212]];
function tail(from: number, to: number, mat: Stuff, long: number, lining?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  drape(s, from, to, skirt(long), mat, { cols: 9, fold: 0.05, rag: 0.05, dark: 0.45 });
  lining?.(s);
  return s.done();
}
const greatcoat = (mat: Stuff, long: number): Partial<Record<Limb, () => THREE.BufferGeometry>> => ({
  tailL: () => tail(0.16, 1.85, mat, long),
  tailR: () => tail(-1.85, -0.16, mat, long),
  back: () => tail(1.7, Math.PI * 2 - 1.7, mat, long * 1.03),
});
/** Une pèlerine courte sur l'épaule : elle tombe droit, à l'opposé des plaques de l'abordeur. */
const flap = (mat: Stuff) => (s: Sculpt, e: number) => s.loft([[0.07, 0.03, 0.035, -e * 0.03], [0.052, 0.068, 0.072, -e * 0.018], [-0.02, 0.079, 0.084, -e * 0.004], [-0.1, 0.082, 0.09, e * 0.002], [-0.16, 0.088, 0.096, e * 0.006]], mat, 12, 0.03, grime(1, 0.9));

/** Un feutre à large bord, gondolé par la chaleur. */
function hat(s: Sculpt) {
  const n = Sculpt.rough ? 10 : 24;
  const ring = (k: number, y: number): V3[] => Array.from({ length: n }, (_, i) => {
    const a = (-i / n) * Math.PI * 2, [c, d] = [Math.cos(a), Math.sin(a)];
    // Relevé sur les côtés, rabattu devant et derrière.
    const warp = k > 0.11 ? 0.036 * c * c - 0.034 * d * d + 0.006 * Math.sin(a * 5) : 0;
    return [c * k * 0.98, y + warp, d * k * 1.1 + 0.016];
  });
  s.grid([ring(0.08, 0.192), ring(0.215, 0.186), ring(0.226, 0.192), ring(0.218, 0.198), ring(0.08, 0.206)], FELT, (p) => grime(Math.hypot(p[0], p[2]) > 0.2 ? 0.75 : 1, 1)(p));
  s.loft([[0.195, 0.083, 0.103, 0, 0.018], [0.235, 0.081, 0.1, 0, 0.016], [0.285, 0.068, 0.088, 0, 0.012], [0.303, 0.052, 0.07, 0, 0.012], [0.296, 0.02, 0.036, 0, 0.012]], FELT, 14, 0.015, grime(1, 0.9));
  s.loft([[0.201, 0.0865, 0.107, 0, 0.018], [0.232, 0.0845, 0.104, 0, 0.0165]], TEAM, 14);
}

const tireur: Outfit = {
  pelvis: () => hips(HIDE2, (s) => {
    s.box(0.06, 0.1, 0.07, HIDE, [0.186, 0.03, 0.05], [0, 0.4, 0.1]);
    s.box(0.1, 0.09, 0.05, HIDE, [-0.09, 0.03, -0.15], [0, 0.2, 0]);
  }),
  torso: () => {
    const s = new Sculpt().stout(1.14, 1, 1.26);
    s.loft(wider(CHEST.slice(0, 7), 1.05, 1.07), TEAM, 16, 0.018, grime(0.95, 1));
    neck(s);
    // Col relevé, cartouchière en travers, ceinturon.
    drape(s, 0.5, Math.PI * 2 - 0.5, [[0.4, 0.15, 0.115], [0.46, 0.115, 0.108], [0.53, 0.118, 0.118, 0, -0.004]], TEAM, { cols: 12, fold: 0.02, dark: -0.1 });
    strap(s, [[-2.5, 0.4], [-1.3, 0.43], [-0.6, 0.35], [0.3, 0.2], [1.2, 0.05], [2.4, 0.03]], 0.062, HIDE2);
    if (!Sculpt.rough) for (let i = 0; i < 7; i++) {
      const [x, y, z] = onChest(-0.55 + i * 0.22, 0.34 - i * 0.043, 0.024);
      s.bar([x, y - 0.024, z], [x + 0.008, y + 0.028, z], 0.0085, BRASS, 0.006, 6);
    }
    s.loft([[-0.005, 0.168, 0.125, 0, 0, 2.3], [0.045, 0.168, 0.125, 0, 0, 2.3]], HIDE2, 14);
    // Un foulard noué, dont les bouts pendent dans le dos.
    s.loft([[0.43, 0.09, 0.088, 0, 0.004], [0.47, 0.098, 0.1, 0, 0.01], [0.52, 0.078, 0.088, 0, 0.016]], RAG, 11, 0.06, grime(0.95));
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.2);
    skull(s, 0.7, true);
    // Le foulard remonte sur le nez : on ne voit que les lunettes sous le bord du chapeau.
    s.loft([[0.0, 0.07, 0.078, 0, 0.012], [0.05, 0.08, 0.098, 0, 0.026], [0.1, 0.082, 0.107, 0, 0.026], [0.132, 0.079, 0.103, 0, 0.022]], BONE, 12, 0.03, grime(0.95, 1));
    goggles(s, 0.163, 0.114, 0.02);
    s.loft([[0.154, 0.0795, 0.099, 0, 0.018], [0.172, 0.0795, 0.099, 0, 0.018]], HIDE2, 14);
    hat(s);
    return s.done();
  },
  armL: () => sleeve(1, TEAM, 1, flap(COAT)),
  armR: () => sleeve(-1, TEAM, 1, flap(COAT)),
  foreL: () => forearm(TEAM, 1),
  foreR: () => forearm(TEAM, 1),
  thighL: () => thigh(1, 0.94),
  thighR: () => thigh(-1, 0.94),
  shinL: () => shin(0.96),
  shinR: () => shin(0.96),
  ...greatcoat(TEAM, 0.6),
  // Le fusil : origine au poing droit, canon vers +Z, dessus vers -Y. Aussi long que lui.
  tool: () => {
    const s = new Sculpt().stout(1.12);
    s.box(0.036, 0.052, 0.17, WOOD, [0, 0.006, -0.05], [-0.16, 0, 0]);
    slab(s, [[-0.022, -0.1], [-0.012, -0.36], [0.112, -0.37], [0.104, -0.3], [0.03, -0.1]], 0.042, WOOD);
    s.box(0.046, 0.13, 0.02, BLACK, [0, 0.05, -0.372]);
    s.box(0.044, 0.078, 0.27, BLACK, [0, -0.034, 0.13]);
    s.box(0.03, 0.07, 0.07, STEEL, [0, 0.036, 0.17], [0.12, 0, 0]);
    s.bar([0.02, -0.04, 0.07], [0.075, -0.02, 0.05], 0.008, BARE, 0.008, 6);
    s.box(0.046, 0.05, 0.44, WOOD, [0, -0.026, 0.45]);
    s.bar([0, -0.052, 0.24], [0, -0.052, 1.14], 0.0205, STEEL, 0.017, 9);
    s.bar([0, -0.052, 1.1], [0, -0.052, 1.21], 0.031, BLACK, 0.031, 9);
    for (const z of [0.34, 0.66]) s.bar([0, -0.04, z], [0, -0.04, z + 0.035], 0.034, BRASS, 0.034, 9);
    // La lunette, longue comme l'avant-bras.
    s.bar([0, -0.118, -0.02], [0, -0.118, 0.34], 0.02, BRASS, 0.02, 9);
    s.bar([0, -0.118, 0.3], [0, -0.118, 0.4], 0.024, BRASS, 0.034, 9);
    s.bar([0, -0.118, -0.05], [0, -0.118, 0.01], 0.028, BLACK, 0.024, 9);
    for (const z of [0.06, 0.24]) s.box(0.018, 0.04, 0.03, BLACK, [0, -0.09, z]);
    for (const x of [-1, 1]) s.bar([x * 0.02, -0.02, 0.86], [x * 0.03, -0.006, 0.6], 0.007, BLACK, 0.007, 5);
    // Un chiffon noué sous le canon.
    s.loft([[0, 0.012, 0.012, 0, 0.7], [0.05, 0.024, 0.014, 0.004, 0.705], [0.14, 0.03, 0.008, 0.01, 0.69]], RAG, 6, 0.1);
    return s.done();
  },
};

// ------------------------------------------------------------ L'abordeur

/** Une épaule en tôle, deux lames qui se couvrent. */
const pauldron = (e: number, mat: Stuff) => {
  const s = new Sculpt().stout(1.16, 1, 1.16);
  s.loft([[0.13, 0.03, 0.04, -e * 0.03], [0.115, 0.082, 0.09, -e * 0.018], [0.055, 0.118, 0.126, e * 0.004], [-0.03, 0.128, 0.134, e * 0.016], [-0.055, 0.132, 0.138, e * 0.018]], mat, 14);
  s.loft([[-0.03, 0.112, 0.118, e * 0.012], [-0.12, 0.112, 0.116, e * 0.018], [-0.15, 0.106, 0.11, e * 0.018]], BLACK, 14);
  s.loft([[-0.062, 0.136, 0.142, e * 0.018], [-0.042, 0.136, 0.142, e * 0.018]], BLACK, 14);
  return s.done();
};
const greave = (s: Sculpt) => {
  s.loft([[0.1, 0.03, 0.02, 0, 0.052], [0.07, 0.056, 0.036, 0, 0.05], [0, 0.066, 0.044, 0, 0.05], [-0.05, 0.05, 0.032, 0, 0.052]], BLACK, 10);
  drape(s, -1.25, 1.25, [[-0.04, 0.078, 0.088, 0, -0.002], [-0.2, 0.076, 0.086, 0, -0.008], [-0.36, 0.062, 0.074]], STEEL, { cols: 7, fold: 0, thick: 0.01, edge: [0.4, 0.32] });
};

const abordeur: Outfit = {
  pelvis: () => hips(HIDE2, (s) => {
    s.box(0.13, 0.085, 0.022, BLACK, [0, 0.08, 0.134]);
    // Deux plaques sur les reins, une corde lovée à la hanche.
    for (const e of [-1, 1]) drape(s, e * 1.55 - 0.6, e * 1.55 + 0.6, [[0.06, 0.18, 0.138], [-0.16, 0.232, 0.17]], STEEL, { cols: 5, fold: 0, thick: 0.012, edge: [0.3, 0.22] });
    drape(s, -0.46, 0.46, [[0.06, 0.176, 0.136], [-0.12, 0.2, 0.158], [-0.34, 0.2, 0.178]], TEAM, { cols: 6, rag: 0.05, dark: 0.5 });
  }),
  torso: () => {
    const s = new Sculpt().stout(1.2, 1, 1.3);
    s.loft(CHEST, HIDE2, 14, 0.012, grime(0.8));
    // Une cuirasse taillée dans une chaudière.
    s.loft([[0.0, 0.158, 0.122, 0, 0.002, 2.6], [0.09, 0.182, 0.146, 0, 0.01, 2.7], [0.22, 0.212, 0.162, 0, 0.014, 2.8], [0.33, 0.21, 0.152, 0, 0.006, 2.7], [0.4, 0.17, 0.12, 0, 0, 2.5], [0.425, 0.12, 0.1]], STEEL, 18);
    drape(s, -0.62, 0.62, [[0.1, 0.18, 0.166, 0, 0.012], [0.22, 0.2, 0.182, 0, 0.012], [0.35, 0.19, 0.166, 0, 0.004]], PLATE, { cols: 7, fold: 0, thick: 0.014, dark: 0, edge: [0.5, 0.26] });
    s.box(0.022, 0.29, 0.02, BLACK, [0, 0.22, 0.186], [-0.02, 0, 0]);
    s.loft([[0.055, 0.176, 0.142, 0, 0.006, 2.6], [0.085, 0.184, 0.15, 0, 0.01, 2.6]], BLACK, 16);
    // Le gorgerin : pas de cou à viser.
    s.loft([[0.39, 0.142, 0.118], [0.45, 0.118, 0.112, 0, 0.004], [0.515, 0.112, 0.114, 0, 0.012]], BLACK, 14);
    // La corde de réserve, lovée en travers.
    for (const o of Sculpt.rough ? [0] : [0, 1, 2]) s.run(Array.from({ length: 15 }, (_, i): V3 => {
      const a = (i / 14) * Math.PI * 2;
      const [x, , z] = onChest(a, 0.22, 0.046 + (o === 1 ? 0.014 : 0));
      return [x, 0.21 - 0.19 * Math.sin(a) + (o - 1) * 0.026, z];
    }), Sculpt.rough ? 0.026 : 0.0145, CANVAS, 5);
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.2);
    // Un bout de tuyère sur la tête, une fente pour y voir.
    s.loft([[0.012, 0.09, 0.11, 0, 0.02, 2.4], [0.09, 0.096, 0.12, 0, 0.022, 2.5], [0.205, 0.095, 0.118, 0, 0.02, 2.4], [0.25, 0.082, 0.102, 0, 0.016], [0.285, 0.05, 0.064, 0, 0.012], [0.297, 0.018, 0.024, 0, 0.01]], STEEL, 16);
    s.loft([[0.186, 0.101, 0.125, 0, 0.02, 2.4], [0.21, 0.101, 0.125, 0, 0.02, 2.4]], BLACK, 16);
    s.box(0.16, 0.05, 0.03, BLACK, [0, 0.158, 0.13]);
    s.box(0.128, 0.018, 0.008, GLASS, [0, 0.158, 0.147]);
    slab(s, [[0.015, 0.128], [0.02, 0.152], [0.135, 0.165], [0.135, 0.135]], 0.02, BLACK);
    if (!Sculpt.rough) for (const e of [-1, 1]) for (let i = 0; i < 5; i++) s.box(0.012, 0.012, 0.02, GLASS, [e * (0.028 + (i % 2) * 0.024), 0.05 + Math.floor(i / 2) * 0.026, 0.131 - (i % 2) * 0.006], [0, e * 0.4, 0]);
    // Une crête peinte : on sait d'en haut à qui il est.
    slab(s, [[0.24, 0.12], [0.3, 0.1], [0.33, 0.0], [0.3, -0.09], [0.2, -0.115], [0.24, 0]], 0.03, PLATE);
    return s.done();
  },
  armL: () => sleeve(1, HIDE2, 1.14),
  armR: () => sleeve(-1, HIDE2, 1.14),
  capL: () => pauldron(1, PLATE),
  capR: () => pauldron(-1, PLATE),
  foreL: () => forearm(HIDE2, 1.14, bracer),
  foreR: () => forearm(HIDE2, 1.14, bracer),
  thighL: () => thigh(1, 1.08, cuisse),
  thighR: () => thigh(-1, 1.08, cuisse),
  shinL: () => shin(1.08, greave),
  shinR: () => shin(1.08, greave),
  // Une cape courte et déchirée ; l'origine est à la nuque.
  back: () => {
    const s = new Sculpt();
    drape(s, Math.PI - 1.35, Math.PI + 1.35, [[0.02, 0.2, 0.06, 0, 0.02], [-0.1, 0.27, 0.09, 0, 0.0], [-0.34, 0.29, 0.13, 0, 0.0], [-0.72, 0.33, 0.17, 0, 0.0]], TEAM, { cols: 13, fold: 0.09, rag: 0.12, dark: 0.45 });
    return s.done();
  },
  // La hache : un croc de grue au bout d'un manche ; ce qui mord regarde -Y.
  tool: () => {
    const s = new Sculpt().stout(1.16);
    s.bar([0, 0, -0.2], [0, 0, 0.74], 0.018, WOOD, 0.0165, 8);
    for (const z of [-0.18, 0.02, 0.4]) s.bar([0, 0, z], [0, 0, z + 0.07], 0.022, HIDE2, 0.022, 8);
    s.box(0.05, 0.08, 0.16, BLACK, [0, 0, 0.64]);
    slab(s, [[-0.03, 0.57], [-0.03, 0.7], [-0.19, 0.83], [-0.25, 0.74], [-0.262, 0.62], [-0.23, 0.5], [-0.17, 0.44]], 0.022, STEEL);
    slab(s, [[-0.2, 0.84], [-0.268, 0.745], [-0.282, 0.62], [-0.246, 0.48], [-0.22, 0.5], [-0.25, 0.63], [-0.238, 0.74]], 0.012, BARE);
    s.run([[0, 0.03, 0.64], [0, 0.12, 0.69], [0, 0.2, 0.67], [0, 0.235, 0.58]], 0.021, STEEL, 7);
    s.bar([0, 0.235, 0.59], [0, 0.215, 0.49], 0.021, BARE, 0.003, 7);
    return s.done();
  },
  // Le bouclier : une porte de chaudière. Origine à la poignée, face vers +Z, debout.
  gear: () => {
    const s = new Sculpt();
    const wide = 0.72, r = 0.46;
    const door = (y: number, k = 1): Ring => [y, r * k, r * 0.92 * k, 0, -r * 0.92 + 0.13];
    drape(s, -wide, wide, [door(-0.56, 0.93), door(-0.5), door(0, 1.015), door(0.42), door(0.5, 0.9)], PLATE, { cols: 13, fold: 0, thick: 0.022, dark: 0.15, edge: [1.4, 1.06] });
    // Cadre, pentures, loquet, et une meurtrière.
    for (const [y, k] of [[-0.5, 1.02], [0.42, 1.02]] as const) drape(s, -wide - 0.02, wide + 0.02, [door(y - 0.04, k), door(y + 0.04, k)], BLACK, { cols: 11, fold: 0, thick: 0.03, dark: 0, edge: [1.3, 0.08] });
    for (const e of [-1, 1]) drape(s, e * wide - 0.075, e * wide + 0.075, [door(-0.54, 1.02), door(0, 1.035), door(0.46, 1.02)], BLACK, { cols: 3, fold: 0, thick: 0.03, dark: 0, edge: [0.2, 1] });
    s.at([0, -0.06, 0.142], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.02, 0.135, 0.135], [0.02, 0.13, 0.13], [0.032, 0.1, 0.1]], BLACK, 18);
      s.loft([[0.02, 0.055, 0.055], [0.075, 0.045, 0.045]], BRASS, 10);
    });
    for (const a of [0.4, 2.0, 3.6, 5.2]) s.bar([0, -0.06, 0.18], [Math.cos(a) * 0.17, -0.06 + Math.sin(a) * 0.17, 0.165], 0.014, STEEL, 0.012, 6);
    s.box(0.26, 0.07, 0.03, BLACK, [0, 0.27, 0.142]);
    s.box(0.2, 0.028, 0.012, GLASS, [0, 0.27, 0.158]);
    s.bar([0, -0.1, 0.01], [0, 0.1, 0.01], 0.014, WOOD, 0.014, 6);
    s.bar([0, -0.1, 0.01], [0, -0.12, 0.1], 0.012, BLACK, 0.012, 6).bar([0, 0.1, 0.01], [0, 0.12, 0.1], 0.012, BLACK, 0.012, 6);
    return s.done();
  },
};
function bracer(s: Sculpt) {
  s.loft([[-0.01, 0.062, 0.065], [-0.05, 0.063, 0.066], [-0.16, 0.052, 0.054], [-0.175, 0.056, 0.058]], STEEL, 11);
}
function cuisse(s: Sculpt, e: number) {
  drape(s, e * 0.35 - 0.95, e * 0.35 + 0.95, [[-0.06, 0.102, 0.112], [-0.2, 0.098, 0.106], [-0.33, 0.084, 0.09, 0, 0.004]], STEEL, { cols: 6, fold: 0, thick: 0.01, edge: [0.3, 0.27] });
}

// ------------------------------------------------------------ Le pillard

const pillard: Outfit = {
  pelvis: () => hips(HIDE, (s) => {
    for (const [a, y] of [[0.9, 0.0], [2.2, -0.01], [-2.4, 0]] as const) s.box(0.075, 0.095, 0.05, HIDE2, [Math.sin(a) * 0.185, y, Math.cos(a) * 0.145], [0, a, 0]);
    s.loft([[-0.2, 0.03, 0.01, -0.15, 0.07], [-0.05, 0.036, 0.016, -0.16, 0.06], [0.07, 0.016, 0.014, -0.165, 0.05]], RAG, 6, 0.08);
    drape(s, 2.5, Math.PI * 2 - 2.5, [[0.08, 0.176, 0.134], [-0.14, 0.2, 0.158], [-0.34, 0.2, 0.17]], CANVAS, { cols: 6, rag: 0.1, fold: 0.08, dark: 0.5 });
  }),
  torso: () => {
    const s = new Sculpt().stout(1.08, 1, 1.18);
    s.loft(CHEST, SUIT, 14, 0.03, grime(0.95, 1));
    for (const e of [-1, 1]) strap(s, [[e * 0.55, 0.02], [e * 0.5, 0.2], [e * 0.62, 0.36], [e * 1.2, 0.443], [e * 2.4, 0.42], [e * 2.7, 0.2]], 0.05, HIDE2);
    strap(s, [[-0.62, 0.24], [0, 0.23], [0.62, 0.24]], 0.03, HIDE2);
    s.box(0.04, 0.034, 0.012, BRASS, onChest(0.1, 0.232, 0.014));
    // La capuche retombe en pèlerine sur les épaules, déchirée en pointes.
    drape(s, 0.12, Math.PI * 2 - 0.12, [[0.5, 0.092, 0.1, 0, 0.01], [0.445, 0.15, 0.125], [0.38, 0.25, 0.165], [0.24, 0.285, 0.185]], TEAM, { cols: 19, rag: 0.09, fold: 0.05, dark: 0.35 });
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.2);
    // Dans l'ombre de la capuche : deux verres ronds et un groin de caoutchouc.
    s.loft([[0.03, 0.045, 0.055, 0, 0.03], [0.09, 0.066, 0.082, 0, 0.026], [0.17, 0.072, 0.09, 0, 0.02], [0.24, 0.055, 0.07, 0, 0.012]], BOOT, 12);
    for (const e of [-1, 1]) s.at([e * 0.034, 0.156, 0.106], [Math.PI / 2, 0, e * -0.3], () => {
      s.loft([[-0.02, 0.027, 0.027], [0.01, 0.027, 0.027]], BRASS, 10);
      s.loft([[0.008, 0.021, 0.021], [0.0125, 0.018, 0.018]], EMBER, 10);
    });
    s.at([0, 0.085, 0.11], [Math.PI / 2 + 0.35, 0, 0], () => {
      s.loft([[-0.03, 0.042, 0.04], [0.02, 0.036, 0.034], [0.03, 0.031, 0.031]], HIDE2, 11);
      s.loft([[0.028, 0.034, 0.034], [0.075, 0.034, 0.034]], STEEL, 12);
      s.loft([[0.074, 0.026, 0.026], [0.08, 0.024, 0.024]], BLACK, 10);
    });
    // La capuche elle-même, ouverte devant, pointue derrière.
    const n = Sculpt.rough ? 8 : 15;
    const shell: [y: number, rx: number, rz: number, cz: number, gap: number][] = [[-0.03, 0.1, 0.112, 0.0, 0.75], [0.04, 0.1, 0.12, 0.012, 0.8], [0.12, 0.101, 0.128, 0.016, 0.8], [0.19, 0.098, 0.13, 0.014, 0.72], [0.235, 0.084, 0.12, 0.012, 0.5], [0.268, 0.058, 0.094, 0.0, 0.2], [0.285, 0.022, 0.05, -0.02, 0.05]];
    s.grid(shell.map(([y, rx, rz, cz, gap]) => {
      const line = (k: number) => Array.from({ length: n }, (_, i): V3 => {
        const a = gap + ((Math.PI * 2 - gap * 2) * i) / (n - 1);
        const nape = Math.max(0, -Math.cos(a)) ** 3;
        return [Math.sin(a) * rx * k, y - nape * 0.015, cz + Math.cos(a) * rz * k - nape * 0.045 * Math.max(0, (y - 0.02) / 0.25)];
      });
      return [...line(1), ...line(0.9).reverse()];
    }), TEAM, (p, _r, i) => grime(1, 1)(p) * (i >= n ? 0.35 : 1));
    return s.done();
  },
  armL: () => sleeve(1, SUIT, 0.92),
  armR: () => sleeve(-1, SUIT, 0.92),
  foreL: () => forearm(SUIT, 0.94, wraps),
  foreR: () => forearm(SUIT, 0.94, wraps),
  thighL: () => thigh(1, 0.9),
  thighR: () => thigh(-1, 0.9, (s) => s.loft([[-0.2, 0.088, 0.094], [-0.16, 0.09, 0.096]], HIDE2, 12)),
  shinL: () => shin(0.9, puttee),
  shinR: () => shin(0.9, puttee),
  // Une barre à mine, un bout plat, un bout crochu.
  tool: () => {
    const s = new Sculpt().stout(1.2);
    s.bar([0, 0, -0.2], [0, 0, 0.56], 0.0145, RUST, 0.0145, 7);
    s.run([[0, 0, 0.55], [0, -0.02, 0.62], [0, -0.075, 0.65], [0, -0.13, 0.62]], 0.0145, RUST, 7);
    slab(s, [[-0.1, 0.655], [-0.18, 0.6], [-0.165, 0.565], [-0.095, 0.615]], 0.034, BARE);
    s.bar([0, 0, -0.09], [0, 0, 0.09], 0.019, HIDE2, 0.019, 7);
    return s.done();
  },
  // Le sac, d'une taille d'un mètre une fois plein : origine en bas, contre le dos ; il part vers -Z.
  gear: () => {
    const s = new Sculpt();
    const z = -0.33;
    const bag: Ring[] = [[-0.12, 0.2, 0.17, 0, z + 0.03], [-0.06, 0.32, 0.27, 0.01, z], [0.12, 0.4, 0.335, -0.01, z - 0.02], [0.34, 0.405, 0.33, 0.015, z], [0.54, 0.35, 0.285, 0.01, z + 0.02], [0.68, 0.23, 0.19, 0, z + 0.05], [0.74, 0.1, 0.095, 0, z + 0.07], [0.78, 0.13, 0.12, 0, z + 0.07]];
    s.loft(bag, SACK, 16, 0.045, grime(1, 1.1));
    s.loft([[0.715, 0.115, 0.108, 0, z + 0.065], [0.75, 0.115, 0.108, 0, z + 0.07]], HIDE2, 10);
    // Des pièces cousues, dont une à la couleur du bord, et un filet de corde.
    const on = (a: number, y: number, off: number): V3 => {
      let i = 1;
      while (i < bag.length - 1 && bag[i][0] < y) i++;
      const [p, q] = [bag[i - 1], bag[i]], t = (y - p[0]) / (q[0] - p[0]);
      const mix = (k: 1 | 2) => p[k] + (q[k] - p[k]) * t + off;
      return [Math.sin(a) * mix(1), y, z + Math.cos(a) * mix(2)];
    };
    const patch = (a: number, y: number, w: number, h: number, mat: Stuff) => s.grid([0, 1, 2, 3].map((r) => {
      const yy = y - h / 2 + (h * r) / 3;
      const line = Array.from({ length: 5 }, (_, i) => a - w / 2 + (w * i) / 4);
      return [...line.map((b) => on(b, yy, 0.022)), ...line.reverse().map((b) => on(b, yy, -0.01))];
    }), mat, grime(1, 0.9));
    patch(Math.PI, 0.24, 0.95, 0.34, TEAM);
    patch(1.7, 0.36, 0.6, 0.22, HIDE);
    patch(-1.9, 0.1, 0.6, 0.24, CANVAS);
    for (const k of Sculpt.rough ? [0.4] : [0.02, 0.21, 0.4, 0.57]) s.run(Array.from({ length: 13 }, (_, i) => on((i / 12) * Math.PI * 2, k + 0.018 * Math.sin(i * 1.7), 0.018)), 0.011, HIDE2, 4);
    if (!Sculpt.rough) for (let i = 0; i < 7; i++) s.run([-0.04, 0.12, 0.3, 0.46, 0.6, 0.71].map((y) => on((i / 7) * Math.PI * 2 + y * 0.35, y, 0.018)), 0.009, HIDE2, 4);
    // Ce qui dépasse : un tuyau, une roue dentée, un pied de lampe.
    s.bar([0.1, 0.5, z], [0.27, 1.02, z - 0.05], 0.034, RUST, 0.034, 9);
    s.bar([0.245, 0.94, z - 0.045], [0.275, 1.035, z - 0.052], 0.048, BLACK, 0.048, 9);
    s.bar([-0.05, 0.6, z + 0.05], [-0.16, 1.0, z + 0.02], 0.014, BRASS, 0.014, 6);
    s.at([-0.165, 1.0, z + 0.02], [0, 0, 0.27], () => s.loft([[0, 0.02, 0.02], [0.05, 0.06, 0.06], [0.065, 0.062, 0.062]], BRASS, 10));
    const teeth: [number, number][] = Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * Math.PI * 2, r = i % 4 < 2 ? 0.17 : 0.135; return [0.7 + Math.sin(a) * r, z - 0.05 + Math.cos(a) * r]; });
    s.at([-0.04, 0.06, -0.03], [0, 0.5, 0.15], () => slab(s, teeth, 0.035, RUST));
    return s.done();
  },
};
function wraps(s: Sculpt) {
  for (const y of [-0.05, -0.09, -0.125]) s.loft([[y - 0.016, 0.0505, 0.0535], [y + 0.014, 0.053, 0.056]], BONE, 10, 0.02, grime(0.95, 1));
}
function puttee(s: Sculpt) {
  for (const y of [-0.13, -0.185, -0.24, -0.29]) s.loft([[y - 0.026, 0.07 + (y + 0.13) * 0.07, 0.079 + (y + 0.13) * 0.07, 0, -0.009], [y + 0.022, 0.074 + (y + 0.13) * 0.07, 0.083 + (y + 0.13) * 0.07, 0, -0.009]], BONE, 11, 0.02, grime(0.9, 1.1));
}

// ------------------------------------------------------------ Le mécano

const mecano: Outfit = {
  pelvis: () => shape('pelvis', 0),
  torso: () => {
    const s = new Sculpt().stout(1.14, 1, 1.26);
    s.loft(CHEST, TEAM, 16, 0.014, grime(1, 0.9));
    neck(s);
    // Bavette de cuir clair, brûlée par les étincelles.
    drape(s, -0.95, 0.95, [[-0.02, 0.178, 0.137], [0.1, 0.186, 0.146, 0, 0.004], [0.24, 0.208, 0.156, 0, 0.008], [0.33, 0.2, 0.148]], CANVAS, { cols: 9, fold: 0.01, dark: 0.2 });
    // Deux grosses bouteilles à la couleur du bord, sanglées dans le dos : on le reconnaît de derrière.
    for (const [x, m] of [[0.088, PLATE], [-0.088, PLATE]] as const) {
      s.loft([[-0.09, 0.066, 0.06, x, -0.215], [-0.06, 0.081, 0.073, x, -0.215], [0.36, 0.081, 0.073, x, -0.215], [0.42, 0.058, 0.052, x, -0.215], [0.445, 0.026, 0.024, x, -0.215]], m, 13);
      s.loft([[0.43, 0.026, 0.024, x, -0.215], [0.52, 0.022, 0.02, x, -0.215]], BRASS, 8);
      s.bar([x - 0.04, 0.5, -0.215], [x + 0.04, 0.5, -0.215], 0.013, BRASS, 0.013, 6);
    }
    for (const y of [0.02, 0.27]) s.loft([[y, 0.176, 0.079, 0, -0.215, 3], [y + 0.035, 0.176, 0.079, 0, -0.215, 3]], BLACK, 14);
    s.box(0.26, 0.4, 0.03, BLACK, [0, 0.18, -0.142]);
    for (const e of [-1, 1]) strap(s, [[e * 2.6, 0.3], [e * 2.2, 0.42], [e * 1.2, 0.442], [e * 0.6, 0.38], [e * 0.62, 0.24], [e * 1.1, 0.12], [e * 2.2, 0.06]], 0.045, HIDE2);
    s.run([[-0.088, 0.51, -0.215], [-0.16, 0.5, -0.17], [-0.235, 0.36, -0.12], [-0.24, 0.14, -0.05], [-0.19, 0.0, 0.06]], 0.013, RUST, 6);
    s.loft([[0.43, 0.095, 0.085, 0, -0.002], [0.49, 0.088, 0.088, 0, 0.01]], SUIT, 12, 0.03);
    return s.done();
  },
  head: () => shape('head', 1),
  armL: () => sleeve(1, TEAM, 1, gauntlet),
  armR: () => sleeve(-1, TEAM, 1, gauntlet),
  foreL: () => shape('foreL', 1),
  foreR: () => shape('foreR', 1),
  thighL: () => shape('thighL', 1),
  thighR: () => shape('thighR', 1),
  shinL: () => shape('shinL', 1),
  shinR: () => shape('shinR', 1),
  // Sa clé, grande comme sa jambe ; et son chalumeau, qui prend sa place dans la main.
  tool: () => grown(toolShape('cle'), 1.7),
  gear: () => toolShape('chalumeau'),
};
/** Un manchon de cuir jusqu'au coude, contre les étincelles. */
function gauntlet(s: Sculpt) {
  s.loft([[-0.31, 0.046, 0.05], [-0.29, 0.058, 0.061], [-0.2, 0.061, 0.063], [-0.185, 0.066, 0.068]], HIDE, 11, 0.02, grime(1, 0.8));
}
const grown = (g: THREE.BufferGeometry, k: number) => g.clone().scale(k, k, k);

// ------------------------------------------------------------ Le capitaine

const capitaine: Outfit = {
  pelvis: () => hips(HIDE2, (s) => s.box(0.05, 0.17, 0.09, HIDE, [0.2, -0.04, 0.02], [0.1, 0, 0.12])),
  torso: () => {
    const s = new Sculpt().stout(1.16, 1, 1.28);
    s.loft(wider(CHEST.slice(0, 7), 1.05, 1.07), COAT, 16, 0.014, grime(1.1, 0.7));
    neck(s);
    // Revers à la couleur du bord, boutons de laiton.
    for (const e of [-1, 1]) drape(s, e * 0.36 - 0.24, e * 0.36 + 0.24, [[0.0, 0.17, 0.13], [0.16, 0.19, 0.148, 0, 0.004], [0.34, 0.206, 0.148, 0, 0.004], [0.42, 0.16, 0.12]], TEAM, { cols: 4, fold: 0, dark: 0.1 });
    if (!Sculpt.rough) for (const e of [-1, 1]) for (const y of [0.06, 0.15, 0.24]) {
      const [x, , z] = onChest(e * 0.62, y, 0.03);
      s.box(0.022, 0.022, 0.012, BRASS, [x, y, z], [0, e * 0.6, 0]);
    }
    drape(s, 0.55, Math.PI * 2 - 0.55, [[0.4, 0.15, 0.118], [0.46, 0.118, 0.11], [0.55, 0.125, 0.128, 0, -0.008]], COAT, { cols: 12, fold: 0.01, dark: -0.2 });
    s.loft([[-0.005, 0.17, 0.128, 0, 0, 2.3], [0.05, 0.17, 0.128, 0, 0, 2.3]], HIDE, 14);
    s.loft([[0.42, 0.085, 0.085, 0, 0.004], [0.46, 0.09, 0.094, 0, 0.012], [0.51, 0.072, 0.082, 0, 0.016]], RAG, 11, 0.06, grime(0.95));
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.2);
    skull(s, 1, true);
    // La casquette de mécanicien, visière cirée, lunettes de route relevées.
    s.loft([[0.19, 0.083, 0.102, 0, 0.018], [0.22, 0.086, 0.105, 0, 0.018]], TEAM, 16);
    s.loft([[0.216, 0.086, 0.105, 0, 0.018], [0.25, 0.108, 0.126, 0, 0.012], [0.272, 0.108, 0.126, 0, 0.008], [0.288, 0.07, 0.086, 0, 0.004]], COAT, 16, 0.012, grime(1.2, 0.8));
    s.at([0, 0.193, 0.108], [0.38, 0, 0], () => s.loft([[-0.005, 0.07, 0.056, 0, 0.012, 2.6], [0.005, 0.07, 0.056, 0, 0.012, 2.6]], BOOT, 14));
    goggles(s, 0.232, 0.122, -0.4);
    return s.done();
  },
  armL: () => sleeve(1, COAT, 1.04),
  armR: () => sleeve(-1, COAT, 1.04),
  capL: () => epaulette(1),
  capR: () => epaulette(-1),
  foreL: () => forearm(COAT, 1.04, (s) => s.loft([[-0.12, 0.053, 0.056], [-0.09, 0.054, 0.057]], TEAM, 11)),
  foreR: () => forearm(COAT, 1.04, (s) => s.loft([[-0.12, 0.053, 0.056], [-0.09, 0.054, 0.057]], TEAM, 11)),
  thighL: () => thigh(1, 0.98),
  thighR: () => thigh(-1, 0.98),
  shinL: () => shin(1),
  shinR: () => shin(1),
  ...greatcoat(COAT, 0.62),
  tool: () => grown(toolShape('cle'), 1.45),
  // Son pistolet, fait d'un bout de tuyau, dans la main gauche : le canon prolonge le bras.
  gear: () => {
    const s = new Sculpt().stout(1.2);
    s.box(0.036, 0.1, 0.046, WOOD, [0, 0.0, -0.012], [-0.35, 0, 0]);
    s.box(0.04, 0.05, 0.14, BLACK, [0, -0.056, 0.05]);
    s.bar([0, -0.062, 0.08], [0, -0.062, 0.36], 0.022, STEEL, 0.022, 10);
    for (const z of [0.13, 0.31]) s.bar([0, -0.062, z], [0, -0.062, z + 0.035], 0.028, BRASS, 0.028, 10);
    s.bar([0, -0.085, -0.01], [0, -0.115, -0.045], 0.009, STEEL, 0.009, 6);
    return s.done().rotateX(Math.PI / 2);
  },
};
function epaulette(e: number) {
  const s = new Sculpt().stout(1.2, 1, 1.2);
  s.loft([[0.1, 0.03, 0.04, -e * 0.03], [0.086, 0.08, 0.084, -e * 0.012], [0.05, 0.1, 0.098, e * 0.006], [0.03, 0.102, 0.1, e * 0.01]], PLATE, 12);
  return s.done();
}

type Outfit = Partial<Record<Limb, () => THREE.BufferGeometry>>;
const OUTFITS: Record<Trade, Outfit> = { tireur, abordeur, pillard, mecano, capitaine };

/** Du creux du poing au bout de ce qu'il tient : la bouche du fusil, la flamme du chalumeau. */
export const MUZZLE: V3 = [0, -0.058, 1.36];
export const FLAME: V3 = [0, -0.09, 0.39];

const made = new Map<string, THREE.BufferGeometry>();
/** Un homme entier fondu en une seule forme : `aPart` dit à quel morceau appartient chaque sommet. */
export function dress(kind: Trade, rough: boolean): THREE.BufferGeometry {
  const key = `${kind}${rough}`;
  const old = made.get(key);
  if (old) return old;
  Sculpt.rough = rough;
  try {
    const outfit = OUTFITS[kind];
    const parts = LIMBS.flatMap((limb, i) => {
      const from = outfit[limb]?.() ?? (/^(hand|boot)/.test(limb) ? shape(limb as 'handL', 0) : null);
      if (!from) return [];
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(from.attributes)) g.setAttribute(name, a);
      g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(from.getAttribute('position').count).fill(i), 1));
      return [g];
    });
    const geo = mergeGeometries(parts);
    made.set(key, geo);
    return geo;
  } finally {
    Sculpt.rough = false;
  }
}
