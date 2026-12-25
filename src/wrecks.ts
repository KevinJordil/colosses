import * as THREE from 'three';
import { BRONZE, BURNT, can, CASTING, coil, COPPER, crumbs, DRUM, HOLE, joist, lattice, lay, leaf, OCHRE, OLD, OLIVE, panel, pipe, RUST, setOf, shard, ZINC } from './debris';
import type { Family, Size } from './evolution';
import { Batch, DARK, IRON, matte, metal, placed, riveted, type Mat, type V3 } from './parts';
import { pick, wobble, type Rng } from './random';

/**
 * Les épaves à avaler. Rien d'entier : un moteur ouvert, une cuve crevée, un camion écrasé, un bout de coque.
 * Chacune dit sa famille par ce qui en déborde. Dessinées autour de y = 0, le sol.
 */
const TAU = Math.PI * 2;
const RUBBER = matte('#1b1917');
const PAINTS = [metal('#6b4136', 0.74), metal('#56615f', 0.72), metal('#7d6a42', 0.74), metal('#6f6a60', 0.74)];

/** Ce qui fait la famille. Tient dans ±1, haut d'un mètre. */
export const LOADS: Record<Family, (b: Batch, rng: Rng) => void> = {
  acier(b, rng) {
    // Des profilés jetés en vrac, pliés, et des tôles par-dessus.
    joist(b, [[-1.05, 0.06, 0.3], [0.1, 0.3, 0.12], [0.98, 0.42, -0.1]], 0.2, RUST);
    joist(b, [[0.7, 0.05, 0.75], [0.1, 0.4, 0], [-0.35, 0.62, -0.75]], 0.17, OLD);
    joist(b, [[-0.75, 0.05, -0.7], [0.15, 0.24, -0.35], [0.55, 0.5, -0.02], [0.72, 0.92, 0.12]], 0.15, RUST);
    lay(b, [-0.55, 0.1, -0.25], [0.35, 0.5, -0.95], () => lattice(b, rng, 1.35, 0.26, OCHRE, RUST));
    for (let i = 0; i < 4; i++) lay(b, [wobble(rng) * 0.55, 0.3 + i * 0.1, wobble(rng) * 0.5], [-1.35 + wobble(rng) * 0.45, wobble(rng) * 0.4, rng() * 6], () => leaf(b, rng, 0.75 + rng() * 0.5, 0.6 + rng() * 0.4, rng() * 0.9, pick(rng, [OLD, RUST, OCHRE, ZINC]), 0.17));
    coil(b, rng, 0.22, 0.022, [-0.1, 0.62, 0.3]);
  },
  moteurs(b, rng) {
    // Un gros moteur en V tombé de travers : une rangée de culasses, l'autre arrachée.
    lay(b, [0, 0.4, 0], [0.12, 0.2, -0.34], () => {
      b.box(0.46, 0.34, 1.36, CASTING, [0, 0, 0]);
      b.box(0.34, 0.2, 1.24, CASTING, [0, -0.24, 0]);
      for (let i = 0; i < 6; i++) b.box(0.52, 0.42, 0.035, CASTING, [0, -0.04, -0.62 + i * 0.25]);
      lay(b, [0.05, -0.38, 0.1], [Math.PI / 2 + 0.2, 0, 0], () => leaf(b, rng, 0.46, 1.2, 1.5, RUST, 0.06));
      for (const s of [-1, 1]) lay(b, [s * 0.24, 0.22, 0], [0, 0, -s * 0.72], () => {
        b.box(0.3, 0.3, 1.3, CASTING, [0, 0, 0]);
        for (let i = 0; i < 4; i++) {
          const z = -0.48 + i * 0.32;
          if (s > 0 && i) {
            // Cylindres à nu, chemises et goujons.
            b.band(0.105, 0.105, 0.1, ZINC, [0, 0.18, z], 'y', 16);
            b.cyl(0.09, 0.09, 0.02, HOLE, [0, 0.2, z], 'y', 14);
            for (const [x, d] of [[0.12, 0.13], [-0.12, 0.13]]) b.cyl(0.013, 0.013, 0.24, IRON, [x, 0.24, z + d], [wobble(rng) * 0.3, 0, wobble(rng) * 0.3], 5);
          } else {
            b.box(0.27, 0.14, 0.29, CASTING, [0, 0.21, z]);
            b.box(0.18, 0.07, 0.25, PAINTS[0], [0, 0.31, z], [0, 0, wobble(rng) * 0.1]);
            for (const [x, d] of [[0.11, 0.11], [-0.11, 0.11], [0.11, -0.11], [-0.11, -0.11]]) b.cyl(0.018, 0.018, 0.05, IRON, [x, 0.29, z + d], 'y', 6);
          }
          // Collecteur : il en manque.
          if (rng() < 0.8) b.tube([[s * 0.13, 0.16, z], [s * 0.27, 0.14, z], [s * 0.33, 0.02, z + 0.06]], [0.045], BURNT, 7, 8);
        }
        b.tube([[s * 0.33, 0.02, -0.5], [s * 0.34, 0, 0], [s * 0.36, -0.03, 0.55], [s * 0.42, -0.2, 0.86]], [0.06, 0.062, 0.07], RUST, 12, 9);
      });
      // Volant et couronne, poulies devant, une courroie qui pend.
      b.cyl(0.36, 0.36, 0.07, CASTING, [0, -0.04, -0.75], 'z', 26);
      b.add(new THREE.TorusGeometry(0.36, 0.028, 4, 40), IRON, [0, -0.04, -0.75]);
      b.cyl(0.2, 0.2, 0.05, IRON, [0, -0.04, -0.81], 'z', 18);
      b.cyl(0.17, 0.17, 0.07, RUST, [0, -0.12, 0.74], 'z', 18);
      b.cyl(0.09, 0.09, 0.07, IRON, [0.16, 0.22, 0.73], 'z', 14);
      b.tube([[0.25, 0.24, 0.74], [0.24, -0.1, 0.75], [0.05, -0.34, 0.78], [-0.2, -0.3, 0.82], [-0.3, -0.42, 0.95]], [0.018], RUBBER, 14, 5);
      b.tube([[-0.1, 0.28, 0.5], [-0.2, 0.5, 0.35], [0.1, 0.52, -0.05], [0.3, 0.1, -0.2]], [0.028], RUBBER, 14, 6);
      lay(b, [0, 0.42, -0.12], [0, 0, 0.1], () => {
        b.box(0.2, 0.12, 0.7, CASTING, [0, 0, 0]);
        b.cyl(0.1, 0.12, 0.14, OLD, [0, 0.12, 0.14], 'y', 14);
        b.cyl(0.08, 0.08, 0.01, HOLE, [0, 0.196, 0.14], 'y', 12);
      });
    });
    lay(b, [0.78, 0.1, 0.35], [0.3, 0.4, 0.9], () => can(b, rng, 0.13, 0.42, 0.35, RUST, true));
    lay(b, [-0.72, 0.08, -0.5], [-1.2, 0.4, 0.3], () => leaf(b, rng, 0.7, 0.55, 0.6, PAINTS[0], 0.15, OLD));
  },
  cuivre(b, rng) {
    // Un chaudron de cuivre aplati, des tuyaux en gerbe, un serpentin écrasé.
    lay(b, [-0.3, 0.36, 0.1], [1.25, 0.2, 0.35], () => can(b, rng, 0.5, 0.95, 0.42, COPPER, true));
    for (let i = 0; i < 8; i++) {
      const [x, z] = [0.25 + wobble(rng) * 0.35, -0.7 + rng() * 0.3];
      b.tube([[x, 0.05 + (i % 3) * 0.1, z], [x + wobble(rng) * 0.2, 0.18 + (i % 4) * 0.09, z + 0.7], [x + wobble(rng) * 0.5, 0.06 + rng() * 0.45, z + 1.2 + rng() * 0.5]], [0.035 + (i % 3) * 0.014], [BRONZE, COPPER, RUST][i % 3], 9, 8);
    }
    b.tube(Array.from({ length: 22 }, (_, i): V3 => {
      const a = i * 0.9;
      return [-0.55 + Math.sin(a) * 0.27 + i * 0.012, 0.1 + i * 0.024 + Math.max(0, Math.sin(a)) * 0.08, -0.6 + Math.cos(a) * 0.27];
    }), [0.026], BRONZE, 70, 6);
    lay(b, [0.62, 0.06, -0.42], [-0.8, 0.5, 0.3], () => b.at(new THREE.Matrix4().makeScale(0.45, 0.45, 0.45), () => shard(b, rng, 1, 1.2, 1.5, BRONZE, OLD, 0.13, 0.3)));
    for (let i = 0; i < 2; i++) lay(b, [0.1 + i * 0.5, 0.5 - i * 0.3, 0.3], [-1.2 + wobble(rng) * 0.3, 0, rng() * 5], () => leaf(b, rng, 0.8, 0.7, 0.7, COPPER, 0.15, OLD));
  },
  chimie(b, rng) {
    // Une citerne couchée, éclatée par le flanc, et deux fûts écrasés contre elle.
    const [R, L, Y] = [0.44, 1.55, 0.42];
    const at = (t: number, a: number): V3 => {
      const r = R * (1 - 0.2 * Math.max(0, Math.cos(a - 1.2)) ** 3 * Math.max(0, 1 - Math.abs(t - 0.3) * 3) + 0.01 * Math.sin(a * 6 + t * 19));
      return [Math.sin(a) * r, Y + Math.cos(a) * r, (t - 0.5) * L];
    };
    for (let k = 0; k < 3; k++) {
      const split = k === 1;
      const [from, to] = split ? [0.35, 5.7] : [0, TAU];
      b.shell(Array.from({ length: 6 }, (_, j) => Array.from({ length: 25 }, (_, i) => at((k + j / 5) / 3, to + ((from - to) * i) / 24 + (split && (i === 0 || i === 24) ? (rng() - 0.5) * 0.4 : 0)))), riveted(k % 2 ? DRUM : OLIVE, -0.12), split);
    }
    b.band(R * 0.9, R * 0.9, L * 0.96, matte('#0d0c08'), [0, Y, 0], 'z', 18);
    b.shell(Array.from({ length: 4 }, (_, j) => Array.from({ length: 5 }, (_, i): V3 => [0.16 + i * 0.07, Y + R + Math.sin(i * 0.8) * 0.13 + wobble(rng) * 0.015, -0.2 + j * 0.13 + wobble(rng) * 0.03 * i])), OLIVE, true, true);
    for (const s of [-1, 1]) {
      b.lathe([[R * 1.03, -0.02], [R * 1.03, 0.02], [R * 0.86, 0.09], [R * 0.5, 0.15], [0, 0.17]], OLIVE, [0, Y, (s * L) / 2], [(s * Math.PI) / 2, 0, 0], 24);
      b.box(0.8, 0.1, 0.09, RUST, [0, 0.05, s * 0.5]);
      for (const x of [-0.3, 0.3]) b.beam([x, 0.05, s * 0.5], [x * 1.15, 0.36, s * 0.5], 0.06, RUST);
    }
    b.cyl(0.13, 0.15, 0.1, CASTING, [-0.02, Y + R, 0.5], 'y', 16);
    pipe(b, [[-0.03, Y + R + 0.02, -0.55], [-0.02, Y + R + 0.24, -0.56], [-0.4, Y + R + 0.2, -0.62], [-0.68, Y - 0.1, -0.6]], 0.05, OLD);
    lay(b, [0.74, 0.18, 0.42], [1.42, 0, 0.6], () => can(b, rng, 0.19, 0.56, 0.5, DRUM));
    lay(b, [0.68, 0.18, -0.34], [0.35, 0.3, 0.3], () => can(b, rng, 0.19, 0.52, 0.3, RUST, true));
    lay(b, [-0.72, 0.14, 0.42], [1.5, 0, -0.4], () => can(b, rng, 0.19, 0.54, 0.35, OLIVE));
  },
};

/** Un pneu éclaté sur sa jante, d'axe X. */
export function wheel(b: Batch, rng: Rng, r: number, flat: boolean) {
  const n = 22;
  const ring = (k: number, x: number): V3[] => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * TAU;
    const sag = flat ? Math.max(0, Math.cos(a - Math.PI)) ** 2 * 0.22 : 0;
    return [x * (1 + sag * 1.4), Math.cos(a) * r * (k - sag * (k > 0.7 ? 1 : 0)), Math.sin(a) * r * k];
  });
  const w = r * 0.32;
  b.shell([ring(0.6, -w * 0.8), ring(0.8, -w), ring(0.97, -w * 0.82), ring(1, 0), ring(0.97, w * 0.82), ring(0.8, w), ring(0.6, w * 0.8)], RUBBER, true);
  b.cyl(r * 0.58, r * 0.58, w * 0.5, RUST, [0, 0, 0], 'x', 20);
  b.cyl(r * 0.24, r * 0.28, w * 2, CASTING, [0, 0, 0], 'x', 12);
  for (let i = 0; i < 8; i++) if (rng() < 0.9) b.cyl(r * 0.035, r * 0.035, w * 1.5, IRON, [0, Math.cos(i * 0.785) * r * 0.38, Math.sin(i * 0.785) * r * 0.38], 'x', 6);
}

/** Un camion de pillards : cabine enfoncée, plateau tordu, ses arceaux et son chargement. Six mètres et demi, l'avant vers +Z. */
function truck(b: Batch, rng: Rng, family: Family) {
  const paint = pick(rng, PAINTS);
  const flesh = OLD;
  lay(b, [0, 0.1, 0], [0.05, 0, 0.13], () => {
    for (const s of [-1, 1]) joist(b, [[s * 0.52, 0.72, 3], [s * 0.52, 0.74, 0], [s * 0.55, 0.66, -2], [s * 0.6, 0.42, -3.2]], 0.24, RUST);
    for (let i = 0; i < 6; i++) b.box(1.05, 0.12, 0.1, RUST, [0, 0.7 - Math.max(0, i - 3) * 0.05, 2.5 - i * 1.05]);
    // Ponts, moyeux, et les roues qui restent.
    [[2.1, 1], [-1.15, 1], [-2.25, 0.86]].forEach(([z, k], i) => {
      b.cyl(0.09, 0.09, 2, CASTING, [0, 0.5 * k, z], 'x', 10);
      b.add(new THREE.SphereGeometry(0.24, 12, 8), CASTING, [0, 0.5 * k, z]);
      for (const s of [-1, 1]) {
        if (i === 2 && s > 0) {
          b.cyl(0.24, 0.24, 0.2, RUST, [s * 1.02, 0.5 * k, z], 'x', 16);
          continue;
        }
        lay(b, [s * 1.12, 0.5 * k, z], [0, i ? wobble(rng) * 0.12 : s * 0.1 + 0.34, wobble(rng) * 0.22], () => wheel(b, rng, 0.56, i !== 1 || s < 0));
      }
    });
    // La cabine : montants, tôles enfoncées, plus une vitre. Le toit a pris un coup.
    const [z0, z1, low, sill, top] = [0.95, 2.05, 0.85, 1.55, 2.32];
    const P = (x: number, y: number, z: number): V3 => [x, y, z];
    const [ra, rb, rc, rd] = [P(-0.95, top - 0.32, z0), P(0.96, top, z0 + 0.04), P(0.9, top - 0.08, z1 - 0.22), P(-0.86, top - 0.5, z1 - 0.05)];
    panel(b, rng, P(-1, low, z0), P(1, low, z0), rb, ra, paint, 0.09, flesh);
    panel(b, rng, ra, rb, rc, rd, paint, 0.16, flesh);
    panel(b, rng, P(1.02, low, z0), P(1.02, low, z1), P(1.02, sill, z1), P(1.02, sill, z0), paint, 0.05, flesh);
    panel(b, rng, P(-1.02, low, z1), P(-1.02, low, z0), P(-1.04, sill - 0.05, z0), P(-1.08, sill - 0.12, z1), paint, 0.12, flesh);
    for (const [u, v] of [[P(1, sill, z0), rb], [P(1, sill, z1), rc], [P(-1.02, sill - 0.05, z0), ra], [P(-1.06, sill - 0.12, z1), rd]]) b.beam(u, v, 0.075, paint);
    b.beam(rc, rd, 0.07, paint);
    // Dedans : une banquette crevée, un volant.
    b.box(1.5, 0.16, 0.42, matte('#2a211a'), [0, 1.18, 1.22], [-0.1, 0, 0.04]);
    b.box(1.5, 0.5, 0.1, matte('#2a211a'), [0, 1.45, 1.03], [-0.16, 0, 0.03]);
    b.add(new THREE.TorusGeometry(0.2, 0.018, 5, 18), DARK, [-0.42, 1.5, 1.72], [-0.7, 0, 0]);
    // L'avant : capot soulevé, calandre, ailes, moteur à nu.
    lay(b, [0, 1.62, 2.02], [-0.42, 0.05, 0.06], () => panel(b, rng, P(0.78, 0, 0), P(-0.78, 0, 0), P(-0.6, 0.04, 1.1), P(0.66, 0.1, 1.05), paint, 0.12, flesh));
    b.box(0.62, 0.5, 0.86, CASTING, [0, 1.1, 2.55]);
    for (let i = 0; i < 4; i++) b.tube([[0.3, 1.22, 2.24 + i * 0.2], [0.46, 1.2, 2.24 + i * 0.2], [0.5, 0.98, 2.3 + i * 0.18]], [0.04], BURNT, 6, 7);
    b.box(1.36, 0.06, 0.09, RUST, [0, 1.5, 3.08], [0, 0, -0.04]);
    b.box(1.4, 0.06, 0.09, RUST, [0, 0.88, 3.1]);
    for (let i = 0; i < 9; i++) if (rng() < 0.8) b.beam([-0.6 + i * 0.15, 0.9, 3.1], [-0.6 + i * 0.15 + wobble(rng) * 0.06, 1.48, 3.09], 0.035, OLD);
    b.tube([[-1.15, 0.62, 3.16], [-0.3, 0.6, 3.34], [0.5, 0.66, 3.3], [1.12, 0.78, 3.05]], [0.07], RUST, 10, 7);
    for (const s of [-1, 1]) {
      b.shell(Array.from({ length: 7 }, (_, j) => [0, 1, 2].map((i): V3 => {
        const a = -1.35 + j * 0.42;
        return [s * (0.72 + i * 0.27), 0.52 + Math.cos(a) * 0.74 + wobble(rng) * 0.02, 2.12 + Math.sin(a) * 0.8];
      })), paint, true, true);
      b.cyl(0.15, 0.13, 0.12, OLD, [s * 0.86, 1.14, 3.02], 'z', 16);
      b.cyl(0.125, 0.125, 0.02, HOLE, [s * 0.86, 1.14, 3.085], 'z', 14);
    }
    // Le plateau : planches manquantes, ridelle couchée, arceaux tordus.
    for (let i = 0; i < 9; i++) if (rng() < 0.74) b.box(0.21, 0.05, 3.6 - rng() * 0.9, matte(i % 2 ? '#40301f' : '#36291c'), [-0.98 + i * 0.245, 0.93, -1.2 - rng() * 0.15], [wobble(rng) * 0.03, wobble(rng) * 0.03, 0]);
    panel(b, rng, P(1.1, 0.95, 0.5), P(1.12, 0.9, -2.9), P(1.32, 1.42, -2.8), P(1.2, 1.5, 0.45), RUST, 0.14, OLD);
    panel(b, rng, P(-1.12, 0.95, -2.9), P(-1.1, 0.95, 0.5), P(-1.72, 0.62, 0.35), P(-1.8, 0.55, -2.5), paint, 0.14, OLD);
    for (const z of [-0.1, -2.1]) b.tube([[-1.1, 0.95, z], [-1.06 + wobble(rng) * 0.3, 1.9, z + wobble(rng) * 0.4], [0.1, 2.25 + wobble(rng) * 0.2, z + wobble(rng) * 0.5], [0.98, 1.75, z], [1.1, 0.95, z]], [0.032], RUST, 18, 6);
    lay(b, [0.05, 0.96, -1.1], [0, 0.12, 0], () => b.at(new THREE.Matrix4().makeScale(1.08, 1.08, 1.08), () => LOADS[family](b, rng)));
  });
}

/** Un bout de coque de grosse machine : la quille, des couples, la peau en lambeaux d'un seul côté, une chaudière dedans. Quinze mètres. */
function hulk(b: Batch, rng: Rng, family: Family) {
  const skins: Mat[] = [riveted(pick(rng, PAINTS), 1.05), riveted(OLD, 1.05), riveted(RUST, 0)];
  const bow = (s: number, q: number, z: number): V3 => {
    // Un couple : il monte, s'écarte, et revient un peu vers l'intérieur.
    const out = 3.1 * (1 - ((Math.abs(z) / 9.5) ** 2) * 0.35);
    return [s * out * (0.45 + 0.62 * Math.sin(q * 2.2)), 0.35 + q * 6.1, z + q * 0.4];
  };
  lay(b, [0, -0.1, 0], [0.03, 0, 0.27], () => {
    joist(b, [[-0.6, 0.35, -7], [-0.62, 0.42, -1], [-0.5, 0.5, 4], [-0.2, 1.2, 7.2]], 0.62, RUST);
    joist(b, [[0.7, 0.3, -6.2], [0.68, 0.42, 0], [0.8, 0.36, 5.6]], 0.62, OLD);
    const zs = [-6, -3.7, -1.4, 0.9, 3.2, 5.4];
    zs.forEach((z, i) => {
      b.box(4, 0.34, 0.24, RUST, [0, 0.42, z]);
      for (const s of [-1, 1]) {
        const stop = s > 0 ? 0.6 + ((i * 0.37) % 0.4) : 0.16 + rng() * 0.24;
        const pts = Array.from({ length: 7 }, (_, k) => bow(s, (k / 6) * stop, z));
        pts.push([pts[6][0] - s * 0.4 * rng(), pts[6][1] + 0.3, pts[6][2] + wobble(rng) * 0.6]);
        for (let k = 1; k < pts.length; k++) b.beam(pts[k - 1], pts[k], 0.24, i % 2 ? RUST : IRON);
      }
    });
    for (const q of [0.3, 0.62]) for (let i = 1; i < zs.length; i++) if (rng() < 0.85) b.beam(bow(1, q, zs[i - 1]), bow(1, q, zs[i]), 0.16, RUST);
    // La peau : par grandes tôles, il en manque une sur trois ; la dernière pend.
    for (let i = 1; i < zs.length; i++) for (let r = 0; r < 3; r++) {
      if (rng() < 0.2) continue;
      const [q0, q1] = [r * 0.24 + 0.02, (r + 1) * 0.24 + 0.035];
      const out = (p: V3, k = 0.16): V3 => [p[0] + k, p[1], p[2]];
      const hang = r === 2 && rng() < 0.5 ? 0.9 : 0.16;
      panel(b, rng, out(bow(1, q0, zs[i])), out(bow(1, q0, zs[i - 1])), out(bow(1, q1, zs[i - 1]), hang), out(bow(1, q1, zs[i])), pick(rng, skins), 0.16, OLD);
    }
    panel(b, rng, [-2.4, 0.3, -4.8], [-2.6, 0.25, -1.2], [-5.1, 0.5, -1.6], [-4.7, 0.35, -4.4], skins[0], 0.4, OLD);
    // La chaudière et sa cheminée tombée.
    lay(b, [-0.3, 1.75, -2.9], [0.07, 0.06, 0.1], () => {
      for (let k = 0; k < 4; k++) b.band(1.18 * (k % 2 ? 0.985 : 1), 1.18 * (k % 2 ? 0.985 : 1), 1.16, riveted(k % 2 ? OLD : RUST, -0.16), [0, 0, -1.7 + k * 1.12], 'z', 30);
      for (const s of [-1, 1]) b.lathe([[1.22, -0.06], [1.22, 0.06], [1.05, 0.14], [0.7, 0.26], [0, 0.32]], riveted(CASTING, 0), [0, 0, -0.02 + s * 2.28], [(s * Math.PI) / 2, 0, 0], 28);
      b.cyl(0.4, 0.44, 0.2, IRON, [0, -0.35, 2.5], 'z', 20);
      b.cyl(0.32, 0.32, 0.02, HOLE, [0, -0.35, 2.61], 'z', 18);
      pipe(b, [[0.2, 1.1, 0.8], [0.25, 1.75, 0.85], [0.4, 2, 1.6], [1, 1.5, 2.4]], 0.17, RUST);
    });
    lay(b, [-3, 0.5, 2.7], [1.5, 0, 0.5], () => can(b, rng, 0.55, 4.4, 0.3, BURNT, true));
    // Ce qu'elle transportait.
    lay(b, [-0.4, 0.7, 3.1], [0.05, 0.5, 0.05], () => b.at(new THREE.Matrix4().makeScale(2.3, 2.3, 2.3), () => LOADS[family](b, rng)));
    for (const [x, z, k, i] of [[-4.2, -5.6, 1.5, 0], [3.9, 4.8, 1.4, 1], [-4.6, 5.4, 1.3, 3]]) lay(b, [x, 0.3, z], [0, rng() * 6, 0], () => b.at(new THREE.Matrix4().makeScale(k, k, k), () => setOf(family, 0)[i](b, rng)));
    // Un reste de chenille contre le flanc.
    for (let i = 0; i < 9; i++) lay(b, [4.4 + Math.sin(i * 0.7) * 0.1, 0.42 + Math.max(0, i - 6) * 0.34, -5 + i * 0.86], [i > 6 ? -0.5 : wobble(rng) * 0.1, 0, wobble(rng) * 0.12], () => {
      b.box(1.9, 0.14, 0.76, i % 2 ? OLD : RUST, [0, 0, 0]);
      b.box(1.8, 0.24, 0.13, IRON, [0, 0.16, 0.05]);
    });
    for (let i = 0; i < 5; i++) {
      const [x, z] = [wobble(rng) * 2, -4 + rng() * 9];
      b.tube([[2.2 + rng(), 3 + rng() * 2, z], [x + 1, 1.6, z + wobble(rng)], [x, 0.5, z + wobble(rng) * 2], [x - 1.4, 0.35, z + wobble(rng) * 3]], [0.05], DARK, 16, 5);
    }
  });
}

/** Taille 1 : ±1,3 m. Taille 2 : un camion. Taille 3 : une carcasse. */
export function wreck(b: Batch, rng: Rng, family: Family, size: Size) {
  if (size === 1) {
    b.at(placed([0, 0, 0], [wobble(rng) * 0.08, 0, wobble(rng) * 0.1]).multiply(new THREE.Matrix4().makeScale(1.3, 1.3, 1.3)), () => {
      LOADS[family](b, rng);
      crumbs(b, rng, 10, [RUST, OLD, OLIVE]);
    });
    return;
  }
  if (size === 2) {
    b.at(new THREE.Matrix4().makeScale(1.04, 1.04, 1.04), () => truck(b, rng, family));
    for (let i = 0; i < 2; i++) lay(b, [i ? -2.5 : 2.3, 0.05, i ? 1.3 : -1.8], [0, rng() * 6, 0], () => b.at(new THREE.Matrix4().makeScale(0.8, 0.8, 0.8), () => setOf(family, i)[1 + i](b, rng)));
    return;
  }
  hulk(b, rng, family);
}
