import { FAB } from '../crew/fabric';
import { stuff, type Ring, type Sculpt, type Stuff } from '../crew/sculpt';
import type { V3 } from '../parts';
import type { Rng } from '../random';

// Le bazar d'un pont où l'on vit et où l'on se bat. Cotes en mètres de bonhomme, chaque objet posé sur son origine.
// Rien ici n'arrête une balle ni un pied : ce sont les blocs de floor.ts qui comptent, on ne fait que les habiller.

/** Une tôle peinte ou nue, avec la rouille des machines ; `p` : sa rivure. */
export const plate = (c: string, r = 0.6, p = 0): Stuff => ({ c, f: 1, r, p });
export const cast = (c = '#3d4044', r = 0.45): Stuff => ({ c, f: 2, r });
export const bare = (c = '#8b8d8f', r = 0.5): Stuff => ({ c, f: 6, r });
export const brass = (c = '#96713a', r = 0.4): Stuff => ({ c, f: 4, r });
export const IRONS = plate('#3c3733', 0.8);
export const DARKS = cast('#232324', 0.4);
const HEMP = stuff('#7d6742', FAB.corde);
const TAR = stuff('#3a3024', FAB.corde);
const WOODS = ['#6b5236', '#5c4630', '#75603f', '#4e3d2b', '#665544'];
const plank = (rng: Rng, w: number): Stuff => ({ ...stuff(WOODS[Math.floor(rng() * WOODS.length)], FAB.bois, 0.12 + rng() * 0.3), w });

/** Une tête de boulon à six pans, posée vers +Y. */
export function bolt(s: Sculpt, pos: V3, r = 0.022, rot: V3 = [0, 0, 0], mat = DARKS) {
  s.at(pos, rot, () => s.turned([[0, r * 1.12], [r * 0.85, r * 1.1], [r * 1.05, r * 0.82]], mat));
}
/** Un impact : le métal enfoncé, un liseré brillant. Le trou regarde +X. */
export function dent(s: Sculpt, pos: V3, r: number, side = 1) {
  s.at(pos, [0, 0, (-side * Math.PI) / 2], () => {
    s.turned([[-0.001, r * 1.5], [0.0035, r * 1.05], [0.004, r * 0.9]], bare('#a5a29c', 0.25), 8);
    s.turned([[0.0045, r * 0.8]], stuff('#0a0908'), 7);
  });
}
const loop = (r: number, n = 14, y = 0, squash = 1): V3[] => Array.from({ length: n }, (_, i): V3 => [Math.cos((i / n) * Math.PI * 2) * r, y, Math.sin((i / n) * Math.PI * 2) * r * squash]);

/** Une caisse de planches : un cadre, des lattes qui ne se touchent pas tout à fait, deux feuillards, des poignées de corde. */
export function crate(s: Sculpt, rng: Rng, w: number, h: number, l: number, irons = true) {
  const t = 0.028;
  s.box(w - t * 2.4, h - t * 1.6, l - t * 2.4, stuff('#15110d'), [0, h / 2, 0]);
  const rows = Math.max(3, Math.round(h / 0.19));
  for (let i = 0; i < rows; i++) {
    const y = ((i + 0.5) / rows) * h, tall = (h / rows) * (0.93 + rng() * 0.04);
    for (const e of [-1, 1]) {
      s.box(t, tall, l - t * 2, plank(rng, 0), [e * (w / 2 - t * 1.5), y, 0], [0, 0, (rng() - 0.5) * 0.02]);
      s.box(w - t * 2, tall, t, plank(rng, 2), [0, y, e * (l / 2 - t * 1.5)], [(rng() - 0.5) * 0.02, 0, 0]);
    }
  }
  const lids = Math.max(3, Math.round(w / 0.2));
  for (let i = 0; i < lids; i++) s.box((w / lids) * (0.92 + rng() * 0.05), t, l - 0.01, plank(rng, 0), [((i + 0.5) / lids - 0.5) * (w - 0.01), h - t / 2, 0], [0, (rng() - 0.5) * 0.012, (rng() - 0.5) * 0.02]);
  // Les montants d'angle, et une écharpe en travers de chaque grande face.
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    s.box(t, h - t, 0.11, plank(rng, 1), [x * (w / 2 - t / 2), (h - t) / 2, z * (l / 2 - 0.055)]);
    s.box(0.1, h - t, t, plank(rng, 1), [x * (w / 2 - 0.08), (h - t) / 2, z * (l / 2 - t / 2)]);
    if (irons) for (const y of [0.05, h - 0.09]) {
      s.box(0.004, 0.05, 0.17, IRONS, [x * (w / 2 + 0.002), y, z * (l / 2 - 0.085)]);
      s.box(0.17, 0.05, 0.004, IRONS, [x * (w / 2 - 0.085), y, z * (l / 2 + 0.002)]);
      for (const k of [0.04, 0.13]) {
        bolt(s, [x * (w / 2 + 0.004), y, z * (l / 2 - k)], 0.008, [0, 0, (-x * Math.PI) / 2]);
        bolt(s, [x * (w / 2 - k), y, z * (l / 2 + 0.004)], 0.008, [(z * Math.PI) / 2, 0, 0]);
      }
    }
  }
  const lean = Math.atan2(h * 0.8, l * 0.8);
  for (const e of [-1, 1]) {
    s.box(t, 0.1, Math.hypot(h, l) * 0.76, plank(rng, 0), [e * (w / 2 - t / 2 + 0.001), h * 0.5, 0], [e * lean * 0.94, 0, 0]);
    s.run([[-0.13, h * 0.66, e * (l / 2 + 0.004)], [-0.1, h * 0.58, e * (l / 2 + 0.035)], [0, h * 0.54, e * (l / 2 + 0.045)], [0.1, h * 0.58, e * (l / 2 + 0.035)], [0.13, h * 0.66, e * (l / 2 + 0.004)]], 0.013, HEMP, 7);
  }
}

/** Un fût d'acier : deux joncs, un couvercle rentré, une bonde, des bosses. */
export function barrel(s: Sculpt, r: number, h: number, mat: Stuff, seed = 0) {
  const ring = (y: number): Ring[] => [[y - 0.032, r, r], [y - 0.012, r + 0.021, r + 0.021], [y + 0.012, r + 0.021, r + 0.021], [y + 0.032, r, r]];
  const wall: Ring[] = [[0, r * 0.97, r * 0.97], [0.004, r + 0.012, r + 0.012], [0.026, r + 0.012, r + 0.012], [0.03, r, r]];
  for (let y = 0.1; y < h * 0.3; y += 0.1) wall.push([y, r, r]);
  wall.push(...ring(h * 0.34));
  for (let y = h * 0.42; y < h * 0.6; y += 0.08) wall.push([y, r, r]);
  wall.push(...ring(h * 0.67));
  for (let y = h * 0.75; y < h * 0.92; y += 0.08) wall.push([y, r, r]);
  wall.push([h - 0.03, r, r], [h - 0.026, r + 0.012, r + 0.012], [h - 0.004, r + 0.012, r + 0.012], [h, r + 0.004, r + 0.004], [h, r - 0.012, r - 0.012], [h - 0.03, r - 0.016, r - 0.016], [h - 0.031, 1e-4, 1e-4]);
  // Il a roulé, on a tapé dessus : deux ou trois creux larges.
  const rows = wall.map(([y, a]) => Array.from({ length: 34 }, (_, i): V3 => {
    const w = (-i / 34) * Math.PI * 2;
    let k = 1;
    for (let j = 0; j < 4; j++) {
      const [w0, y0] = [seed * 2.1 + j * 1.9, h * (0.2 + 0.21 * ((j * 1.7 + seed) % 3.4))];
      const d = Math.hypot((((w - w0) % 6.283) + 9.425) % 6.283 - 3.1416, (y - y0) * 4.2) / (0.4 + 0.12 * j);
      if (a > r * 0.95) k -= 0.075 * Math.exp(-d * d);
    }
    return [Math.cos(w) * a * k, y, Math.sin(w) * a * k];
  }));
  s.grid([Array.from({ length: 34 }, () => [0, 0, 0] as V3), ...rows], mat, undefined, [Math.PI * 2 * r, h]);
  s.at([r * 0.62, h - 0.03, 0], [0, 0, 0], () => { s.loft([[0, 0.045, 0.045], [0.012, 0.045, 0.045], [0.013, 0.034, 0.034], [0.03, 0.032, 0.032]], brass(), 10); s.box(0.05, 0.012, 0.012, brass(), [0, 0.034, 0]); });
}

/** Une bitte d'amarrage en fonte, évasée, sur sa semelle boulonnée, et la corde qui la serre. */
export function bollard(s: Sculpt, rng: Rng, h: number, roped = true) {
  s.box(0.34, 0.03, 0.34, DARKS, [0, 0.015, 0], [0, 0.06, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) bolt(s, [x * 0.125, 0.03, z * 0.125], 0.02);
  s.loft([[0.03, 0.15, 0.15], [0.05, 0.13, 0.13], [0.1, 0.105, 0.105], [h * 0.45, 0.094, 0.094], [h * 0.76, 0.098, 0.098], [h * 0.84, 0.128, 0.128], [h * 0.9, 0.152, 0.152], [h * 0.95, 0.15, 0.15], [h * 0.985, 0.12, 0.12], [h, 0.06, 0.06]], cast('#33322f', 0.55), 16, 0, () => 1);
  if (!roped) return;
  // Trois tours, un croisé, et le bout qui traîne.
  const y = h * 0.42, r = 0.115;
  const turns = Array.from({ length: 34 }, (_, i): V3 => { const w = (i / 10) * Math.PI * 2; return [Math.cos(w) * (r + 0.004 * Math.sin(i)), y + i * 0.0045 + 0.012 * Math.sin(w * 0.5), Math.sin(w) * r]; });
  const tail: V3[] = [[r + 0.05, y * 0.55, 0.1], [r + 0.09, 0.05, 0.16], [r + 0.04, 0.02, 0.32], [r - 0.12, 0.018, 0.4 + rng() * 0.1]];
  s.run([...turns.slice(0, 31), ...tail], 0.0175, HEMP, 7);
}

/** Un sac de sable affaissé, couché en travers : sa longueur suit Z. */
export function sandbag(s: Sculpt, rng: Rng, l = 0.52) {
  const mat = stuff(['#8a7450', '#7a6748', '#94805c'][Math.floor(rng() * 3)], FAB.toile, 0.1);
  s.at([0, 0.075, 0], [Math.PI / 2, 0, 0], () => {
    s.loft([[-l / 2, 0.05, 0.012, 0, 0, 3], [-l / 2 + 0.03, 0.1, 0.022, 0, 0, 3], [-l / 2 + 0.075, 0.135, 0.056, 0, 0, 2.5], [-l * 0.2, 0.158, 0.078, 0, 0, 2.6], [l * 0.05, 0.162, 0.082, 0, 0.004, 2.6], [l * 0.28, 0.155, 0.076, 0, 0, 2.6], [l / 2 - 0.075, 0.13, 0.055, 0, 0, 2.5], [l / 2 - 0.03, 0.1, 0.022, 0, 0, 3], [l / 2, 0.055, 0.012, 0, 0, 3]], mat, 14, 0.02);
  });
}

/** Un rouleau de corde posé à plat, le bout qui dépasse. */
export function coil(s: Sculpt, r: number, turns: number, wire = 0.02, tar = false) {
  const pts: V3[] = [];
  const n = 12;
  for (let i = 0; i <= turns * n; i++) {
    const layer = Math.floor(i / (n * 3)), k = (i % (n * 3)) / (n * 3);
    const a = (i / n) * Math.PI * 2;
    const q = r - (layer % 2 ? 1 - k : k) * wire * 5.4;
    pts.push([Math.cos(a) * q, wire * (1 + layer * 1.75), Math.sin(a) * q * 0.97]);
  }
  pts.push([r * 1.05, wire * 2, r * 0.45], [r * 1.35, wire, r * 0.8], [r * 1.3, wire, r * 1.35]);
  s.run(pts, wire, tar ? TAR : HEMP, 6);
}

/** Une garde-corps rouillé le long de Z : des montants tordus, deux lisses, un morceau arraché remplacé par une corde. */
export function railing(s: Sculpt, rng: Rng, from: number, to: number, h = 1.02) {
  const mat = plate('#4a3c33', 0.85), worn = cast('#4a4643', 0.6);
  const n = Math.max(2, Math.round((to - from) / 1.5));
  const tops: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const z = from + ((to - from) * i) / n;
    const lean = (rng() - 0.5) * 0.16, bent = rng() < 0.3 ? 0.14 : 0.02;
    const top: V3 = [lean + bent, h - bent * 0.35, z + (rng() - 0.5) * 0.07];
    tops.push(top);
    s.run([[0, 0, z], [lean * 0.25, h * 0.35, z], [lean * 0.6 + bent * 0.35, h * 0.72, (z + top[2]) / 2], top], 0.021, mat, 8);
    s.box(0.13, 0.014, 0.13, DARKS, [0, 0.007, z]);
    for (const [x, q] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) bolt(s, [x * 0.044, 0.014, z + q * 0.044], 0.011);
    s.at(top, [0, 0, 0], () => s.loft([[-0.03, 0.026, 0.026], [-0.015, 0.032, 0.032], [0.015, 0.032, 0.032], [0.03, 0.02, 0.02]], worn, 8));
  }
  // La lisse haute s'affaisse entre deux montants ; un tronçon manque.
  const torn = Math.floor(rng() * (n - 1)) + (n > 2 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const [a, b] = [tops[i], tops[i + 1]];
    const sag = 0.02 + rng() * 0.05;
    const mid = (k: number, drop: number, y = 1): V3 => [a[0] + (b[0] - a[0]) * k, (a[1] + (b[1] - a[1]) * k) * y - drop, a[2] + (b[2] - a[2]) * k];
    if (i === torn) {
      s.run([a, mid(0.18, 0.03), mid(0.3, 0.12)], 0.02, mat, 8);
      s.run([mid(0.86, 0.02), b], 0.02, mat, 8);
      s.run([a, mid(0.2, 0.13), mid(0.5, 0.24), mid(0.8, 0.14), b], 0.0145, HEMP, 7);
    } else s.run([a, mid(0.33, sag), mid(0.66, sag * (0.6 + rng() * 0.8)), b], 0.021, mat, 8);
    if (rng() < 0.82) s.run([mid(0, 0, 0.53), mid(0.4, sag * 1.6, 0.53), mid(1, 0, 0.53)], 0.0135, mat, 7);
  }
}

/** Un pare-balles : trois tôles de chaudière mal alignées, cornières, jambes de force derrière, sacs au pied. La face regarde +X. */
export function screen(s: Sculpt, rng: Rng, w: number, h: number, l: number, paint: Stuff) {
  const front = w / 2 - 0.05;
  const parts = 3, each = l / parts;
  for (let i = 0; i < parts; i++) {
    const z = (i - 1) * each, tall = h * (0.95 + rng() * 0.05);
    const skew = (rng() - 0.5) * 0.02;
    s.box(0.026, tall, each * 1.05, i === 1 ? { ...paint, r: 0.86, p: -0.085 } : { ...plate(i ? '#4a4540' : '#3f3b38', 0.62), p: -0.085 }, [front + (i % 2) * 0.024, tall / 2, z], [skew, 0, 0]);
    // La trace des balles.
    for (let k = 0; k < 7; k++) dent(s, [front + (i % 2) * 0.024 + 0.013, h * (0.18 + rng() * 0.72), z + (rng() - 0.5) * each * 0.85], 0.011 + rng() * 0.012);
  }
  // La cornière du dessus, pliée, frottée par les coudes.
  s.box(0.085, 0.014, l * 1.02, cast('#45413d', 0.7), [front - 0.02, h - 0.008, 0], [0, 0, 0.02]);
  s.box(0.014, 0.075, l * 1.02, cast('#45413d', 0.7), [front + 0.042, h - 0.04, 0]);
  for (let i = 0; i < 9; i++) bolt(s, [front + 0.049, h - 0.044, (i / 8 - 0.5) * l * 0.95], 0.0125, [0, 0, -Math.PI / 2]);
  for (const z of [-0.44, 0, 0.44]) {
    s.bar([-w / 2 + 0.03, 0.012, z * l], [front - 0.012, h * 0.76, z * l], 0.022, IRONS, 0.022, 8);
    s.box(0.012, h * 0.82, 0.07, IRONS, [front - 0.02, h * 0.42, z * l]);
    s.box(0.12, 0.014, 0.12, DARKS, [-w / 2 + 0.05, 0.007, z * l]);
    bolt(s, [-w / 2 + 0.085, 0.014, z * l + 0.03], 0.012);
  }
  // Des sacs, là où l'on s'accroupit.
  for (const [k, y] of [[-0.31, 0], [0.12, 0], [0.33, 0], [-0.2, 0.128]]) s.at([-0.03, y, k * l], [0, (rng() - 0.5) * 0.16, 0], () => sandbag(s, rng, 0.5));
}

/** Un caillebotis : un cadre, des plats debout serrés, des ronds en travers. */
export function grating(s: Sculpt, x0: number, z0: number, x1: number, z1: number) {
  const bar: Stuff = { ...plate('#3b3532', 0.7), p: 0 };
  const [w, l] = [x1 - x0, z1 - z0], [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  for (const e of [-1, 1]) {
    s.box(0.03, 0.05, l, cast('#403c39', 0.6), [cx + e * (w / 2 - 0.015), -0.021, cz]);
    s.box(w, 0.05, 0.03, cast('#403c39', 0.6), [cx, -0.021, cz + e * (l / 2 - 0.015)]);
  }
  const n = Math.round(l / 0.055);
  for (let i = 1; i < n; i++) s.box(w - 0.05, 0.034, 0.008, bar, [cx, -0.018 - (i % 7 === 3 ? 0.006 : 0), z0 + (l * i) / n]);
  const m = Math.round(w / 0.16);
  for (let i = 1; i < m; i++) s.bar([x0 + (w * i) / m, -0.008, z0 + 0.03], [x0 + (w * i) / m, -0.008, z1 - 0.03], 0.006, bare('#6f6b66', 0.7), 0.006, 5);
}

/** Un volant de vanne, d'axe Y : une jante ronde polie par les mains, cinq bras cintrés, un moyeu. */
export function handwheel(s: Sculpt, r: number, mat: Stuff, rim = 0.029) {
  s.run(loop(r, 20), rim, mat, 9, 1, true);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, [x, z] = [Math.cos(a), Math.sin(a)];
    s.run([[x * 0.05, 0, z * 0.05], [x * r * 0.4, -0.045, z * r * 0.4], [x * r * 0.75, -0.03, z * r * 0.75], [x * r, 0, z * r]], 0.018, mat, 7);
    // Une bosse par branche, pour la poigne.
    s.at([x * (r + 0.012), 0, z * (r + 0.012)], [0, 0, 0], () => s.loft([[-rim, 0.012, 0.012], [-rim * 0.45, rim * 0.9, rim * 0.9], [rim * 0.45, rim * 0.9, rim * 0.9], [rim, 0.012, 0.012]], mat, 8));
  }
  s.loft([[-0.06, 0.05, 0.05], [-0.05, 0.062, 0.062], [0.045, 0.062, 0.062], [0.055, 0.05, 0.05]], cast(), 14);
  s.loft([[0.055, 0.028, 0.028], [0.09, 0.027, 0.027]], brass(), 6);
}

/** Une bride boulonnée autour d'un tuyau d'axe Y. */
export function flange(s: Sculpt, y: number, r: number, mat = cast(), bolts = 6) {
  s.loft([[y - 0.026, r, r], [y - 0.002, r, r], [y - 0.001, r * 0.97, r * 0.97], [y + 0.001, r * 0.97, r * 0.97], [y + 0.002, r, r], [y + 0.026, r, r]], mat, 18);
  for (let i = 0; i < bolts; i++) { const a = (i / bolts) * Math.PI * 2 + 0.3; bolt(s, [Math.cos(a) * r * 0.8, y + 0.026, Math.sin(a) * r * 0.8], r * 0.075); }
}

/** Un manomètre de laiton, cadran vers +X. */
/** `live` : sans aiguille, avec une plage rouge ; celui de la vanne a la sienne, qui bouge. */
export function gauge(s: Sculpt, r: number, live = false) {
  s.at([0, 0, 0], [0, 0, -Math.PI / 2], () => {
    s.loft([[-0.03, r * 0.9, r * 0.9], [-0.02, r, r], [0.018, r, r], [0.028, r * 1.08, r * 1.08], [0.038, r * 1.06, r * 1.06], [0.04, r * 0.88, r * 0.88]], brass('#7d6030', 0.6), 18, 0, undefined);
    s.loft([[0.0385, r * 0.87, r * 0.87], [0.0412, r * 0.86, r * 0.86]], stuff('#8d8064', FAB.verre, 0.2), 18);
    // Une marque du cadran : `t` de 0, en bas à gauche, à 1, en bas à droite, vu de face.
    const mark = (t: number, far: number, w: number, l: number, h: number, mat: Stuff) => { const q = (t - 0.5) * 1.5 * Math.PI, [dx, dz] = [-Math.cos(q), -Math.sin(q)]; s.box(w, 0.002, l, mat, [dx * far, h, dz * far], [0, Math.atan2(dx, dz), 0]); };
    for (let i = 0; i < 9; i++) mark(i / 8, r * 0.7, 0.005, r * 0.16, 0.042, stuff('#1a1613'));
    if (!live) mark(0.3, r * 0.22, 0.006, r * 0.72, 0.0432, stuff('#8a2418'));
    // Le rouge : au-delà, la chaudière se vide.
    else for (let i = 0; i < 9; i++) mark(0.79 + (i / 8) * 0.22, r * 0.79, r * 0.1, r * 0.1, 0.0418, stuff('#a3271a'));
  });
}

/** Une lampe en cage au-dessus d'une porte, vers +X. Rend l'endroit où elle brûle. */
export function cagelamp(s: Sculpt) {
  s.box(0.03, 0.26, 0.2, DARKS, [0, 0, 0]);
  s.run([[0.01, 0.06, 0], [0.12, 0.13, 0], [0.24, 0.12, 0], [0.27, 0.05, 0]], 0.016, IRONS, 8);
  s.at([0.27, -0.04, 0], [0, 0, 0], () => {
    s.loft([[0.07, 0.035, 0.035], [0.085, 0.05, 0.05], [0.05, 0.11, 0.11], [0.042, 0.112, 0.112]].reverse() as Ring[], plate('#3c3a34', 0.7), 14);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, [x, z] = [Math.cos(a), Math.sin(a)]; s.run([[x * 0.075, 0.045, z * 0.075], [x * 0.085, -0.04, z * 0.085], [x * 0.06, -0.12, z * 0.06], [0, -0.145, 0]], 0.0055, IRONS, 5); }
    s.run(loop(0.084, 12, -0.05), 0.0055, IRONS, 5, 1, true);
  });
}
