import * as THREE from 'three';
import { BRONZE, BURNT, can, CASTING, COPPER, DRUM, HOLE, joist, lay, leaf, OCHRE, OLD, OLIVE, pipe, RUST, ZINC } from './debris';
import { Batch, DARK, IRON, matte, metal, type Mat, type V3 } from './parts';
import { pick, wobble, type Rng } from './random';
import { wheel } from './wrecks';

/**
 * Le menu fretin : ce qui jonche le sable entre les gros morceaux. Chaque dessin tient dans un mètre et demi,
 * à moitié enfoncé (y = 0, le sol), et reste léger : il y en a des centaines autour de soi.
 */
const TAU = Math.PI * 2;
const PALE = metal('#8a8474', 0.72);
const RED = metal('#6d3a2e', 0.7);
const BLUE = metal('#4c5a5e', 0.7);
const SHEETS: Mat[] = [RUST, RUST, OLD, PALE, OCHRE, ZINC, RED, BLUE];
const WOOD = [matte('#57432f'), matte('#6b5844'), matte('#463626')];
export type Draw = (b: Batch, rng: Rng) => void;

/** Tôle ondulée tordue. */
function wavy(b: Batch, rng: Rng, w: number, h: number, bend: number, mat: Mat) {
  const [nx, ny] = [26, 5];
  const f = rng() * 6;
  b.shell(Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i): V3 => {
    const [u, v] = [i / nx - 0.5, j / ny - 0.5];
    const rip = j === ny || j === 0 ? 0.05 * Math.sin(i * 2.7 + f) : 0;
    return [u * w, v * h * (1 + rip), Math.cos(i * 1.57) * 0.02 + bend * (u * u * 1.6 + v * u * 0.9) + bend * 0.25 * Math.sin(v * 5 + f)];
  })), mat, true);
}
/** Roue dentée d'axe Y. */
function cog(b: Batch, rng: Rng, r: number, teeth: number, mat: Mat) {
  b.band(r, r, r * 0.22, mat, [0, 0, 0], 'y', teeth * 2);
  for (const s of [-1, 1]) {
    b.add(new THREE.RingGeometry(r * 0.76, r, teeth * 2), mat, [0, (s * r * 0.22) / 2, 0], [(-s * Math.PI) / 2, 0, 0]);
    b.add(new THREE.RingGeometry(r * 0.1, r * 0.3, 14), mat, [0, (s * r * 0.3) / 2, 0], [(-s * Math.PI) / 2, 0, 0]);
  }
  b.band(r * 0.76, r * 0.76, r * 0.22, mat, [0, 0, 0], 'y', teeth, true);
  b.band(r * 0.3, r * 0.3, r * 0.3, mat, [0, 0, 0], 'y', 14);
  const spokes = 5;
  for (let i = 0; i < spokes; i++) b.box(r * 0.5, r * 0.12, r * 0.13, mat, [Math.cos((i / spokes) * TAU) * r * 0.53, 0, Math.sin((i / spokes) * TAU) * r * 0.53], [0, (-i / spokes) * TAU, 0]);
  for (let i = 0; i < teeth; i++) {
    if (rng() < 0.12) continue;
    const a = (i / teeth) * TAU;
    b.box(r * 0.15, r * 0.21, (TAU * r) / teeth / 2.1, mat, [Math.cos(a) * r * 1.05, 0, Math.sin(a) * r * 1.05], [0, -a, 0]);
  }
}
/** Ressort d'axe Y, étiré et de travers. */
const spring = (b: Batch, r: number, h: number, turns: number, thick: number, mat: Mat, lean: number) =>
  b.tube(Array.from({ length: turns * 8 + 1 }, (_, i): V3 => {
    const [a, t] = [(i / 8) * TAU, i / (turns * 8)];
    return [Math.sin(a) * r + lean * t * t, t * h, Math.cos(a) * r];
  }), [thick], mat, turns * 12, 5);
/** Écrous, boulons, rondelles, éclats, sur un mètre. */
function grains(b: Batch, rng: Rng, n: number, spread: number) {
  for (let i = 0; i < n; i++) {
    const [a, d, s] = [rng() * TAU, Math.sqrt(rng()) * spread, 0.022 + rng() ** 3 * 0.07];
    const p: V3 = [Math.sin(a) * d, s * 0.15, Math.cos(a) * d];
    const turn: V3 = [wobble(rng) * 0.7, rng() * 6, wobble(rng) * 0.7];
    const what = rng();
    if (what < 0.3) b.box(s * 3.2, 0.008, s * (1 + rng() * 2), pick(rng, SHEETS), p, turn);
    else if (what < 0.52) {
      b.cyl(s * 0.3, s * 0.3, s * 3.4, pick(rng, [IRON, RUST]), p, [Math.PI / 2 + wobble(rng) * 0.3, 0, rng() * 6], 5);
      b.cyl(s * 0.6, s * 0.6, s * 0.45, IRON, [p[0], p[1] + s * 0.2, p[2]], turn, 6);
    } else if (what < 0.75) b.cyl(s * 0.8, s * 0.8, s * 0.55, pick(rng, [IRON, RUST, ZINC]), p, turn, 6);
    else b.box(s * 5.5, s * 0.4, s * 0.5, pick(rng, [RUST, OLD]), p, turn);
  }
}

/** Une poignée de ferraille cassée, de la taille d'une main à celle d'un bras : tôles pliées, cornières, tubes, bouts de roue, à moitié pris dans le sable. */
function spill(b: Batch, rng: Rng, n: number, spread: number) {
  for (let i = 0; i < n; i++) {
    const [a, d] = [rng() * TAU, Math.sqrt(rng()) * spread];
    const s = 0.11 + rng() ** 2.6 * 0.34;
    const mat = pick(rng, [RUST, RUST, RUST, OLD, OLD, OLD, CASTING, CASTING, ...SHEETS]);
    const what = rng();
    lay(b, [Math.sin(a) * d, s * (0.02 + rng() * 0.16), Math.cos(a) * d], [wobble(rng) * 0.55, rng() * TAU, wobble(rng) * 0.6], () => {
      if (what < 0.42) {
        // Une tôle pliée, les bords déchirés.
        const [w, h, fold, f] = [s * (0.8 + rng()), s * (0.7 + rng() * 0.8), 0.3 + rng() * 0.9, rng() * 6];
        b.shell([0, 1, 2, 3].map((j) => [0, 1, 2, 3].map((k): V3 => {
          const [u, v] = [k / 3 - 0.5, j / 3 - 0.5];
          const torn = j % 3 === 0 || k % 3 === 0 ? 0.62 + rng() * 0.42 : 1;
          return [u * w * torn, Math.abs(u) * fold * s * 0.7 + Math.sin(v * 5 + f) * s * 0.09, v * h * torn];
        })), mat, true, true);
      } else if (what < 0.62) for (const t of [0, 1]) b.box(s * 2.4, t ? s * 0.26 : 0.012, t ? 0.012 : s * 0.26, mat, [0, t * s * 0.13, t * s * 0.13]);
      else if (what < 0.78) b.tube([[-s, 0, 0], [0, s * 0.1 * wobble(rng), s * 0.2 * wobble(rng)], [s, wobble(rng) * s * 0.3, wobble(rng) * s * 0.5]], [s * 0.13], mat, 4, 6);
      else if (what < 0.88) b.add(new THREE.TorusGeometry(s * 0.7, s * 0.12, 4, 8, 2 + rng() * 3.6), mat, [0, 0, 0], [1.4, 0, rng() * 6]);
      else b.cyl(s * 0.42, s * 0.42, s * 0.3, mat, [0, 0, 0], 'y', 6 + Math.floor(rng() * 5));
    });
  }
}

/** Le plus petit : on en met partout. */
export const SMALL: Draw[] = [
  (b, rng) => spill(b, rng, 13, 1.1),
  (b, rng) => spill(b, rng, 10, 0.9),
  (b, rng) => {
    spill(b, rng, 8, 1.2);
    grains(b, rng, 10, 1.1);
  },
  (b, rng) => spill(b, rng, 15, 1.25),
  (b, rng) => grains(b, rng, 26, 0.95),
  (b, rng) => {
    // Une tôle froissée comme du papier.
    lay(b, [0, 0.03, 0], [-1.42, 0.1, 0.2], () => leaf(b, rng, 0.95, 0.7, 0.7, RUST, 0.22, OLD));
    grains(b, rng, 9, 0.9);
  },
  (b, rng) => {
    lay(b, [0.1, 0.05, 0], [-1.1, 0, 0.35], () => leaf(b, rng, 0.62, 0.85, 1.5, pick(rng, [PALE, OCHRE]), 0.16, RUST));
    lay(b, [-0.5, 0, 0.3], [-1.5, 0, 1.2], () => leaf(b, rng, 0.45, 0.4, 0.2, OLD, 0.2));
    grains(b, rng, 7, 0.9);
  },
  (b, rng) => {
    // Des bouts de tubes, un fer plat, une cornière.
    b.tube([[-0.7, 0.01, 0.1], [-0.1, 0.07, 0], [0.35, 0.09, 0.12], [0.6, 0.02, 0.34]], [0.022], RUST, 12, 7);
    b.tube([[0.1, -0.02, -0.5], [0.24, 0.12, -0.1], [0.3, 0.3, 0.05]], [0.032], OLD, 8, 8);
    b.box(0.9, 0.012, 0.06, RUST, [-0.1, 0.03, 0.42], [0.1, 0.5, 0.05]);
    for (const s of [0, 1]) b.box(0.7, s ? 0.06 : 0.008, s ? 0.008 : 0.06, OLD, [-0.35, 0.03 + s * 0.03, -0.32 + s * -0.03], [0, -0.7, 0.06]);
    grains(b, rng, 8, 0.8);
  },
  (b, rng) => {
    lay(b, [0, 0.03, 0], [1.42, 0, 0.4], () => spring(b, 0.065, 0.36, 7, 0.01, RUST, 0.06));
    grains(b, rng, 10, 0.7);
  },
  (b, rng) => {
    // Un câble qui sort du sable, y rentre, en ressort.
    b.tube([[-1.1, -0.06, 0.2], [-0.75, 0.05, 0], [-0.35, -0.03, 0.22], [0.05, 0.09, 0.3], [0.35, 0.02, -0.05], [0.7, 0.13, -0.2], [0.82, 0.05, 0.1], [0.55, -0.05, 0.3]], [0.017], DARK, 30, 4);
    for (let i = 0; i < 5; i++) b.tube([[0.55, -0.04, 0.3], [0.5 - rng() * 0.1, 0.03, 0.4 + wobble(rng) * 0.08], [0.42 - rng() * 0.12, 0.02 + rng() * 0.07, 0.5 + rng() * 0.1]], [0.005], OLD, 4, 3);
    grains(b, rng, 6, 0.8);
  },
  (b, rng) => {
    // Bidon écrasé et son bouchon.
    lay(b, [0, 0.06, 0], [1.4, 0.3, 0.2], () => can(b, rng, 0.13, 0.34, 0.62, pick(rng, [RED, OLIVE, ZINC]), rng() < 0.5));
    lay(b, [0.5, 0.02, -0.2], [0.2, 0, 1.4], () => can(b, rng, 0.06, 0.15, 0.4, ZINC));
    grains(b, rng, 10, 0.8);
  },
];
/** Ce qu'on reconnaît d'un coup d'œil. */
export const MIDDLE: Draw[] = [
  (b, rng) => {
    lay(b, [0, 0.12, 0], [0.32, 0, 0.42], () => cog(b, rng, 0.55, 18, CASTING));
    grains(b, rng, 12, 1.1);
  },
  (b, rng) => {
    lay(b, [0, 0.02, 0], [-1.32, 0.1, 0.12], () => wavy(b, rng, 1.5, 1, 0.5, ZINC));
    lay(b, [0.5, 0.05, 0.5], [-1.5, 0, 1.1], () => wavy(b, rng, 0.8, 0.6, 0.2, RUST));
    grains(b, rng, 8, 1.1);
  },
  (b, rng) => {
    // Un fût, couché et enfoncé ; un autre debout, plein de sable.
    lay(b, [0, 0.16, 0], [1.5, 0, 0.3], () => can(b, rng, 0.29, 0.88, 0.45, DRUM));
    grains(b, rng, 10, 1);
  },
  (b, rng) => {
    // Un pneu à plat, le sable dedans jusqu'à la jante.
    lay(b, [0, 0.07, 0], [0.1, 0, Math.PI / 2 + 0.16], () => wheel(b, rng, 0.52, true));
    grains(b, rng, 8, 1);
  },
  (b, rng) => {
    // Rien que le pneu, debout, à moitié bu.
    lay(b, [0, 0.12, 0], [0, 0.4, 0.22], () => {
      const ring = (k: number, x: number): V3[] => Array.from({ length: 23 }, (_, i) => [x * (1 + 0.15 * Math.sin(i)), Math.cos((i / 22) * TAU) * 0.55 * k, Math.sin((i / 22) * TAU) * 0.55 * k]);
      b.shell([ring(0.62, -0.13), ring(0.82, -0.17), ring(0.98, -0.14), ring(1, 0), ring(0.98, 0.14), ring(0.82, 0.17), ring(0.62, 0.13)], matte('#211e1b'), true);
    });
    lay(b, [0.55, 0.02, 0.3], [-1.45, 0, 0], () => leaf(b, rng, 0.5, 0.4, 0.4, RUST, 0.2));
    grains(b, rng, 6, 0.9);
  },
  (b, rng) => {
    joist(b, [[-0.95, -0.08, 0.1], [-0.1, 0.12, 0], [0.45, 0.3, -0.12], [0.62, 0.26, -0.42]], 0.2, RUST);
    b.box(0.6, 0.014, 0.42, OLD, [0.2, 0.02, 0.5], [0.12, 0.4, -0.06]);
    grains(b, rng, 9, 1);
  },
  (b, rng) => {
    pipe(b, [[-0.7, 0.02, 0], [-0.1, 0.12, 0.05], [0.3, 0.16, 0.3], [0.36, 0.02, 0.7]], 0.1, pick(rng, [OLIVE, OLD]));
    b.tube([[0.5, 0, -0.5], [0.2, 0.05, -0.35], [-0.3, 0.03, -0.45]], [0.035], COPPER, 8, 7);
    grains(b, rng, 8, 1);
  },
  (b, rng) => {
    // Une chaîne lâchée là.
    // Un pas constant le long de la courbe : les maillons restent emboîtés dans les virages.
    let x = -0.95, z = -0.22;
    for (let i = 0; i < 19; i++) {
      const a = Math.cos(i * 0.4) * 0.78;
      lay(b, [x, i % 2 ? 0.016 : 0.034, z], [0, -a, 0], () => {
        b.add(new THREE.TorusGeometry(0.062, 0.018, 5, 10).scale(1.35, 1, 1), i % 2 ? RUST : IRON, [0, 0, 0], [i % 2 ? Math.PI / 2 : 0, 0, 0]);
      });
      const heading = Math.cos((i + 0.5) * 0.4) * 0.78;
      x += Math.cos(heading) * 0.12;
      z += Math.sin(heading) * 0.12;
    }
    grains(b, rng, 8, 0.9);
  },
  (b, rng) => {
    // Des planches, les clous dedans.
    for (let i = 0; i < 4; i++) {
      const [x, z, turn, long] = [wobble(rng) * 0.3, -0.35 + i * 0.22, wobble(rng) * 0.7, 0.9 + rng() * 0.7];
      lay(b, [x, 0.03 + i * 0.025, z], [wobble(rng) * 0.08, turn, wobble(rng) * 0.09], () => {
        b.box(long, 0.028, 0.15, pick(rng, WOOD), [0, 0, 0]);
        for (let k = 0; k < 3; k++) b.box(0.07 + rng() * 0.13, 0.02, 0.03, WOOD[1], [long / 2 + 0.03, 0, -0.05 + k * 0.05], [0, wobble(rng) * 0.2, wobble(rng) * 0.2]);
        for (const s of [-1, 1]) b.cyl(0.004, 0.004, 0.09, RUST, [s * long * 0.4, 0.04, 0.03], [wobble(rng) * 0.6, 0, wobble(rng) * 0.6], 4);
      });
    }
  },
  (b, rng) => {
    // Un bout de moteur : culasse, soupapes, une bielle.
    lay(b, [0, 0.08, 0], [0.2, 0.3, 0.25], () => {
      b.box(0.34, 0.14, 0.72, CASTING, [0, 0, 0]);
      for (let i = 0; i < 4; i++) {
        b.cyl(0.055, 0.055, 0.02, HOLE, [0.04, 0.075, -0.27 + i * 0.18], 'y', 12);
        b.cyl(0.012, 0.012, 0.13, ZINC, [-0.09, 0.12, -0.27 + i * 0.18], [wobble(rng) * 0.2, 0, wobble(rng) * 0.2], 6);
        b.box(0.35, 0.012, 0.012, IRON, [0, -0.03 + 0.02 * (i % 2), -0.33 + i * 0.2]);
      }
    });
    lay(b, [0.5, 0.03, 0.25], [1.5, 0, 0.8], () => {
      b.band(0.075, 0.075, 0.05, OLD, [0, 0.2, 0], 'x', 14);
      b.band(0.045, 0.045, 0.05, OLD, [0, -0.16, 0], 'x', 12);
      b.box(0.022, 0.26, 0.05, OLD, [0, 0.01, 0]);
    });
    b.tube([[-0.5, 0, -0.3], [-0.42, 0.08, 0], [-0.55, 0.02, 0.35]], [0.03], BURNT, 7, 7);
    grains(b, rng, 12, 0.9);
  },
  (b, rng) => {
    // Plaque découpée, trous de boulons, bride en bronze.
    lay(b, [0, 0.07, 0], [0.28, 0.3, -0.2], () => {
      b.box(0.85, 0.03, 0.6, OLD, [0, 0, 0]);
      for (let i = 0; i < 6; i++) b.cyl(0.028, 0.028, 0.034, HOLE, [-0.35 + (i % 3) * 0.35, 0.001, i < 3 ? -0.24 : 0.24], 'y', 9);
      b.box(0.85, 0.16, 0.025, RUST, [0, 0.08, -0.06]);
    });
    lay(b, [-0.55, 0.03, 0.35], [0.3, 0, 0.2], () => {
      b.band(0.17, 0.17, 0.045, BRONZE, [0, 0, 0], 'y', 18);
      b.add(new THREE.RingGeometry(0.09, 0.17, 18), BRONZE, [0, 0.023, 0], [-Math.PI / 2, 0, 0]);
    });
    grains(b, rng, 9, 0.9);
  },
];

/** Des cailloux : quelques gros usés par le sable, beaucoup de petits. */
function stones(b: Batch, rng: Rng, sizes: number[], spread: number) {
  sizes.forEach((s, i) => {
    const geo = new THREE.IcosahedronGeometry(s, s > 0.4 ? 3 : s > 0.2 ? 1 : 0);
    const p = geo.getAttribute('position');
    const f = [rng() * 9, rng() * 9, rng() * 9];
    const flat = 0.45 + rng() * 0.3;
    // Des faces cassées : on rabote le caillou par quelques plans, toujours pareil pour un même coin.
    const cuts = Array.from({ length: 8 }, () => new THREE.Vector3(wobble(rng), wobble(rng) * 0.7, wobble(rng)).normalize());
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).divideScalar(s);
      let r = 1 + 0.12 * Math.sin(v.x * 4 + f[0]) * Math.cos(v.z * 5 + f[1]) + 0.08 * Math.sin(v.y * 7 + f[2]) + 0.035 * Math.sin(v.x * 13 + f[1]) * Math.sin(v.y * 15 + v.z * 11);
      for (const c of cuts) r = Math.min(r, (0.74 + 0.02 * Math.sin(v.x * 21 + v.z * 17)) / Math.max(0.35, v.dot(c)));
      p.setXYZ(k, v.x * r * s * 1.2, v.y * r * s * flat, v.z * r * s);
    }
    geo.computeVertexNormals();
    const [a, d] = [rng() * TAU, i ? Math.sqrt(rng()) * spread : 0];
    b.add(geo, STONE[i % STONE.length], [Math.sin(a) * d, s * flat * (0.15 + rng() * 0.3), Math.cos(a) * d], [wobble(rng) * 0.2, rng() * 6, wobble(rng) * 0.2]);
  });
}
const STONE = [matte('#8a6d52'), matte('#75583f'), matte('#9a8168'), matte('#6a4f3b')];
export const ROCKS: Draw[] = [
  (b, rng) => stones(b, rng, [0.8, 0.42, 0.3, 0.2, 0.16, 0.12, 0.1, 0.08, 0.07], 1.6),
  (b, rng) => stones(b, rng, [0.5, 0.55, 0.22, 0.24, 0.14, 0.12, 0.1, 0.08, 0.06, 0.06], 1.5),
];
export const PEBBLES: Draw = (b, rng) => stones(b, rng, Array.from({ length: 13 }, () => 0.03 + rng() ** 3 * 0.12), 1.1);
/** Bois mort : une branche blanchie, à demi sous le sable. */
export const DEADWOOD: Draw = (b, rng) => {
  const wood = matte('#8a7660');
  b.tube([[-1.3, -0.08, 0.1], [-0.6, 0.09, -0.04], [0.1, 0.14, 0.12], [0.8, 0.24, 0], [1.3, 0.5, -0.16]], [0.1, 0.085, 0.07, 0.045, 0.02], wood, 16, 7);
  b.tube([[0.1, 0.14, 0.12], [0.4, 0.34, 0.4], [0.5, 0.6, 0.62]], [0.045, 0.03, 0.012], wood, 8, 5);
  b.tube([[-0.5, 0.09, -0.03], [-0.35, 0.16, -0.4], [0, 0.1, -0.75]], [0.04, 0.026, 0.01], wood, 8, 5);
  b.tube([[0.8, 0.24, 0], [1, 0.34, 0.22], [1.35, 0.3, 0.34]], [0.026, 0.016, 0.007], wood, 7, 4);
};
