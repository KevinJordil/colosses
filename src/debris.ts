import * as THREE from 'three';
import { loam } from './buildings/skirt';
import { FINISH } from './buildings/matter';
import type { Family } from './evolution';
import { OVERLAY, WIND } from './materials';
import { Batch, DARK, IRON, matte, metal, placed, type Mat, type V3 } from './parts';
import { pick, seeded, wobble, type Rng } from './random';

/**
 * Ce qu'un géant a perdu en route : chaque traînée est faite de ses morceaux à lui, reconnaissables et cassés.
 * Un débris est couché, tordu, à moitié bu par le sable. Dessiné autour de y = 0, le sol, et large de deux mètres environ.
 */
type Piece = (b: Batch, rng: Rng) => void;

const TAU = Math.PI * 2;
export const RUST = metal('#51382a', 0.88);
export const OLD = metal('#443c36', 0.74);
export const OCHRE = metal('#8a6a30', 0.62);
const CREAM = metal('#a39c8c', 0.64);
const FADED = [metal('#8a3f2c', 0.48), metal('#4c6f78', 0.48), metal('#a88a3a', 0.5)];
const SKIN = metal('#8f8e88', 0.46, 'bare');
const SKIN_BACK = metal('#6f6c4c', 0.42);
export const BURNT = metal('#55565a', 0.4, 'burnt');
export const CASTING = metal('#484543', 0.62, 'cast');
export const BRONZE = metal('#5a4c33', 0.62, 'brass');
export const COPPER = metal('#4c7c6a', 0.56);
export const OLIVE = metal('#5a6146', 0.64);
export const DRUM = metal('#706638', 0.7);
export const ZINC = metal('#868a8a', 0.5, 'zinc');
export const HOLE = matte('#0b0908');

// --- Les gestes -------------------------------------------------------------------

/** Tôle arrachée puis froissée : bords en dents, plis nets. `curl` : de combien elle s'enroule. */
export function leaf(b: Batch, rng: Rng, w: number, h: number, curl: number, mat: Mat, fold = 0.12, back = mat) {
  const [nx, ny] = [8, 5];
  const [f1, f2] = [rng() * 6, rng() * 6];
  // Une longue déchirure en haut, un bas presque droit, et les côtés mordus.
  const jag = Array.from({ length: nx + 1 }, (_, i) => 1 - 0.13 - 0.13 * Math.sin(i * 0.7 + f1) - rng() * 0.12);
  const bite = Array.from({ length: ny + 1 }, () => [1 - rng() ** 2 * 0.14, 1 - rng() ** 2 * 0.14]);
  const grid = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i): V3 => {
    const [u, v] = [(i / nx - 0.5) * bite[j][i > nx / 2 ? 1 : 0], (j / ny) * (1 + (jag[i] - 1) * (j / ny) ** 2) - 0.5];
    const a = u * curl;
    const x = curl > 0.05 ? (Math.sin(a) / curl) * w : u * w;
    const z = curl > 0.05 ? ((1 - Math.cos(a)) / curl) * w : 0;
    const crease = Math.abs(((u * 2.3 + v * 1.4 + f1) % 1 + 1) % 1 - 0.5) + 0.6 * Math.abs(((u * -1.7 + v * 2.6 + f2) % 1 + 1) % 1 - 0.5);
    return [x, v * h, z + (crease - 0.4) * fold * Math.min(w, h) * (0.5 + Math.abs(v) * 1.6)];
  }));
  if (back === mat) return b.shell(grid, mat, true, true);
  b.shell(grid, mat, false, true);
  b.shell(grid.map((row) => [...row].reverse().map(([x, y, z]): V3 => [x, y, z - 0.03])), back, false, true);
}

/** Tôle entre quatre coins (tour complet), bosselée au milieu. `back` : ce qu'on voit de l'autre côté. */
export function panel(b: Batch, rng: Rng, p: V3, q: V3, r: V3, s: V3, mat: Mat, dent: number, back = mat) {
  const n = 6;
  const [f1, f2, f3] = [rng() * 6, rng() * 6, 0.6 + rng() * 0.4];
  const [u, v, w] = [new THREE.Vector3(...q).sub(new THREE.Vector3(...p)), new THREE.Vector3(...s).sub(new THREE.Vector3(...p)), new THREE.Vector3()];
  w.crossVectors(u, v).normalize();
  const grid = Array.from({ length: n + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i): V3 => {
    const [x, y] = [i / n, j / n];
    const edge = Math.min(1, 6 * Math.min(x, 1 - x, y, 1 - y) + 0.12);
    const push = dent * edge * (Math.sin(x * 5 + f1) * Math.cos(y * 4 + f2) - f3 * Math.sin(x * Math.PI) * Math.sin(y * Math.PI));
    return [0, 1, 2].map((k) => (p[k] * (1 - x) + q[k] * x) * (1 - y) + (s[k] * (1 - x) + r[k] * x) * y + w.getComponent(k) * push) as V3;
  }));
  b.shell(grid, mat, false, true);
  b.shell(grid.map((row) => [...row].reverse().map((c) => [0, 1, 2].map((k) => c[k] - w.getComponent(k) * 0.03) as V3)), back, false, true);
}

/** Profilé en I, plié : `points` du bout pris au bout cassé. */
export function joist(b: Batch, points: V3[], high: number, mat: Mat) {
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i])];
    const long = p.distanceTo(q) + high * 0.12;
    const way = q.clone().sub(p).normalize();
    const side = new THREE.Vector3().crossVectors(way, new THREE.Vector3(0, 1, 0)).normalize();
    const m = new THREE.Matrix4().makeBasis(side, new THREE.Vector3().crossVectors(side, way), way.negate()).setPosition(p.lerp(q, 0.5));
    b.at(m, () => {
      b.box(high * 0.09, high, long, mat, [0, 0, 0]);
      for (const s of [-1, 1]) b.box(high * 0.62, high * 0.1, long, mat, [0, (s * high) / 2, 0]);
    });
  }
}

/** Bout de treillis : quatre membrures, dont deux finissent plus tôt et se tordent. */
export function lattice(b: Batch, rng: Rng, long: number, size: number, mat: Mat, cross: Mat) {
  const n = Math.max(2, Math.round(long / size));
  const at = (k: number, y: number): V3 => {
    const [x, z] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k % 4];
    const bend = (y / long) ** 2 * size * 0.55;
    return [(x * size) / 2 + bend, y, (z * size) / 2 - bend * 0.4];
  };
  for (let k = 0; k < 4; k++) {
    const ends = n - (k % 2 ? rng() : 0);
    for (let i = 0; i < ends; i++) {
      const [y0, y1] = [(i * long) / n, (Math.min(i + 1, ends) * long) / n];
      b.beam(at(k, y0), at(k, y1), size * 0.15, mat);
      if (i + 1 <= ends && rng() < 0.86) b.beam(at(k + (i % 2), y0), at(k + 1 - (i % 2), y1), size * 0.075, cross);
      if (i) b.beam(at(k, y0), at(k + 1, y0), size * 0.075, cross);
    }
    // Le fer s'est ouvert en cassant.
    const tip = at(k, (ends * long) / n);
    b.beam(tip, [tip[0] + size * (0.2 + rng() * 0.4), tip[1] + size * 0.3, tip[2] + wobble(rng) * size * 0.4], size * 0.11, mat);
  }
}

/** Fût d'axe Y, enfoncé d'un côté : `crush` de 0 à 1. */
export function can(b: Batch, rng: Rng, r: number, h: number, crush: number, mat: Mat, open = false) {
  const [rows, cols] = [9, 15];
  const [dent, low] = [rng() * TAU, 0.35 + rng() * 0.3];
  const at = (t: number, a: number): V3 => {
    const rib = Math.abs(t - 0.33) < 0.05 || Math.abs(t - 0.67) < 0.05 ? 1.05 : 1;
    const into = Math.max(0, Math.cos(a - dent)) ** 2 * Math.max(0, 1 - Math.abs(t - low) * 2.4);
    // Les cerclages rigides tiennent le bord plaqué contre les fonds.
    const flex = 4 * t * (1 - t);
    const k = rib * (1 - crush * into * flex) * (1 + 0.02 * flex * Math.sin(a * 5 + t * 9));
    return [Math.sin(a) * r * k, (t - 0.5) * h * (1 - crush * 0.12 * (1 + flex * Math.cos(a - dent))), Math.cos(a) * r * k];
  };
  b.shell(Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, i) => at(j / rows, (i / cols) * TAU))), mat, open);
  for (const s of [0, 1]) {
    const y = (s - 0.5) * h * (1 - crush * 0.12);
    b.add(new THREE.TorusGeometry(r * 0.99, r * 0.045, 5, 18), mat, [0, y, 0], [Math.PI / 2, 0, 0]);
    if (!s || !open) b.cyl(r * 0.994, r * 0.994, r * 0.05, mat, [0, y - (s ? 0.03 : -0.03) * r, 0], 'y', cols);
  }
  if (!open) b.cyl(r * 0.13, r * 0.13, r * 0.1, DARK, [r * 0.55, h * 0.5 * (1 - crush * 0.12) + 0.03 * r, 0], 'y', 8);
}

/** Tuyau et sa bride boulonnée ; l'autre bout est béant. */
export function pipe(b: Batch, points: V3[], r: number, mat: Mat, flanged = true) {
  b.tube(points, [r], mat, 5 + points.length * 3, 12);
  const [p, q] = [new THREE.Vector3(...points[0]), new THREE.Vector3(...points[1])];
  const at = (from: THREE.Vector3, way: THREE.Vector3, draw: () => void) => b.at(new THREE.Matrix4().compose(from, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()), new THREE.Vector3(1, 1, 1)), draw);
  at(p, p.clone().sub(q), () => {
    if (flanged) {
      b.cyl(r * 1.62, r * 1.62, r * 0.26, mat, [0, 0, 0], 'y', 18);
      for (let i = 0; i < 8; i++) b.cyl(r * 0.15, r * 0.15, r * 0.5, IRON, [Math.sin((i * TAU) / 8) * r * 1.33, 0, Math.cos((i * TAU) / 8) * r * 1.33], 'y', 6);
    }
    b.cyl(r * 0.84, r * 0.84, 0.03, HOLE, [0, r * 0.13, 0], 'y', 14);
  });
  const [end, last] = [new THREE.Vector3(...points[points.length - 1]), new THREE.Vector3(...points[points.length - 2])];
  at(end, end.clone().sub(last), () => {
    b.cyl(r * 0.86, r * 0.86, 0.03, HOLE, [0, 0.01, 0], 'y', 12);
    b.band(r * 1.1, r * 1.0, r * 0.25, mat, [0, -r * 0.05, 0], 'y', 12);
  });
}

/** Part de cloche, de dôme ou de cuve : une coque ronde épaisse, cassée en travers. */
export function shard(b: Batch, rng: Rng, r: number, h: number, arc: number, mat: Mat, inner: Mat, thick = 0.09, flare = 0.35) {
  const [rows, cols] = [7, 18];
  // Une grande cassure en biais, puis des dents.
  const [slant, f] = [wobble(rng) * 0.22, rng() * 6];
  const teeth = Array.from({ length: cols + 1 }, (_, i) => Math.max(0, 0.14 + slant * (i / cols - 0.5) + 0.09 * Math.sin(i * 0.8 + f) + rng() * 0.13));
  const face = (d: number, turn: boolean) => Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, n): V3 => {
    const i = turn ? cols - n : n;
    const t = (j / rows) * (1 - teeth[i]);
    const a = (i / cols - 0.5) * arc + (j % 2 && (i === 0 || i === cols) ? 0.07 * Math.sign(i - 1) : 0);
    const k = r * (1 + flare * (1 - t) ** 3 - 0.24 * t * t) - d;
    return [Math.sin(a) * k, t * h, Math.cos(a) * k - r];
  }));
  b.shell(face(0, false), mat);
  b.shell(face(thick, true), inner);
  // La tranche, brillante là où ça a cassé.
  const [out, back] = [face(0, false), face(thick, false)];
  for (const i of [0, cols]) b.shell(out.map((row, j) => (i ? [row[i], back[j][i]] : [back[j][i], row[i]])), inner);
  b.shell([out[rows], back[rows]], inner);
  b.shell([back[0], out[0]], mat);
}

/** Câble en vrac, à moitié sous le sable. */
export function coil(b: Batch, rng: Rng, r: number, thick: number, p: V3) {
  const turns = Array.from({ length: 13 }, (_, i): V3 => {
    const a = i * 1.15;
    const k = r * (0.75 + rng() * 0.4);
    return [p[0] + Math.sin(a) * k, p[1] + 0.05 + wobble(rng) * 0.12 + i * 0.008, p[2] + Math.cos(a) * k];
  });
  turns.push([p[0] + r * 2, p[1] - 0.12, p[2] + r * 0.7]);
  b.tube(turns, [thick], DARK, 44, 5);
}

/** Les petits riens autour : écrous, bouts de tôle, boulons. */
export function crumbs(b: Batch, rng: Rng, n: number, mats: Mat[]) {
  for (let i = 0; i < n; i++) {
    const [a, d] = [rng() * TAU, 0.7 + rng() * 0.8];
    const [x, z, s] = [Math.sin(a) * d, Math.cos(a) * d, 0.06 + rng() ** 2 * 0.16];
    if (i % 3) b.box(s * 1.8, s * 0.25, s * (0.8 + rng()), pick(rng, mats), [x, 0.03, z], [wobble(rng) * 0.6, rng() * 3, wobble(rng) * 0.6]);
    else b.cyl(s * 0.6, s * 0.6, s * 0.5, IRON, [x, 0.02, z], [wobble(rng), rng(), wobble(rng)], 6);
  }
}
export const lay = (b: Batch, pos: V3, rot: V3, draw: () => void) => b.at(placed(pos, rot), draw);

/** Moyeu de fonte, axe Y : portée usinée, nervures, couronne de goujons dont certains ont cassé, et des bouts de rayons arrachés. */
function hub(b: Batch, rng: Rng, r: number) {
  b.lathe([[r * 0.3, -r * 0.62], [r * 0.46, -r * 0.62], [r * 0.5, -r * 0.56], [r * 0.52, -r * 0.2], [r * 0.94, -r * 0.15], [r, -r * 0.1], [r, r * 0.08], [r * 0.95, r * 0.13], [r * 0.6, r * 0.15], [r * 0.52, r * 0.22], [r * 0.49, r * 0.64], [r * 0.43, r * 0.7], [r * 0.3, r * 0.7]], IRON, [0, 0, 0], [0, 0, 0], 24);
  for (const s of [-1, 1]) {
    b.cyl(r * 0.31, r * 0.31, 0.01, HOLE, [0, s * r * (s > 0 ? 0.66 : 0.58), 0], 'y', 20);
    b.add(new THREE.TorusGeometry(r * 0.52, r * 0.025, 5, 26), OLD, [0, s * r * 0.42, 0], [Math.PI / 2, 0, 0]);
  }
  // L'arbre a cassé dedans.
  b.cyl(r * 0.2, r * 0.23, r * 0.9, ZINC, [r * 0.03, r * 0.5, 0], [0.07, 0, 0.05], 14);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    lay(b, [0, 0, 0], [0, a, 0], () => {
      // Nervure triangulaire entre le fût et la couronne.
      for (const s of [-1, 1]) b.beam([0, s * r * 0.44, r * 0.52], [0, s * r * 0.15, r * 0.88], r * 0.075, IRON);
      for (const s of [-1, 1]) for (const k of [-1, 1]) b.shell([[[k * r * 0.03, s * r * 0.13, r * 0.5], [k * r * 0.03, s * r * 0.13, r * 0.88]], [[k * r * 0.03, s * r * 0.44, r * 0.5], [k * r * 0.03, s * r * 0.42, r * 0.53]]], IRON, true, true);
    });
  }
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) / 14) * TAU;
    const [x, z] = [Math.sin(a) * r * 0.82, Math.cos(a) * r * 0.82];
    if (rng() < 0.22) { b.cyl(r * 0.032, r * 0.032, r * 0.012, HOLE, [x, r * 0.142, z], 'y', 8); continue; }
    b.cyl(r * 0.046, r * 0.046, r * 0.06, ZINC, [x, r * 0.18, z], [0, rng(), 0], 6);
    b.cyl(r * 0.022, r * 0.022, r * 0.11, OLD, [x, r * 0.2, z], 'y', 6);
  }
  for (const a of [0.4, 1.3, 2.9, 4.4]) {
    const long = r * (0.2 + rng() * 0.5);
    lay(b, [Math.sin(a) * r, -r * 0.01, Math.cos(a) * r], [0, a, 0], () => {
      b.box(r * 0.3, r * 0.05, long, CREAM, [0, r * 0.06, long / 2], [wobble(rng) * 0.2, 0, wobble(rng) * 0.1]);
      b.box(r * 0.05, r * 0.16, long * 0.8, CREAM, [0, -r * 0.03, long * 0.4]);
    });
  }
}

// --- Les morceaux de chaque géant --------------------------------------------------

/** L'excavatrice perd ses patins, ses dents, sa flèche et sa peinture ocre. */
const DIGGER: Piece[] = [
  (b, rng) => {
    // Quatre patins de chenille encore attachés.
    for (let i = 0; i < 4; i++) lay(b, [-0.9 + i * 0.58, 0.05 + (i === 3 ? 0.16 : 0.02 * i), wobble(rng) * 0.08], [wobble(rng) * 0.14, wobble(rng) * 0.12, i === 3 ? 0.55 : wobble(rng) * 0.12], () => {
      b.box(0.5, 0.09, 1.5, i % 2 ? OLD : RUST, [0, 0, 0]);
      b.box(0.09, 0.2, 1.42, IRON, [0.04, 0.12, 0]);
      for (const z of [-0.34, 0.34]) b.box(0.62, 0.16, 0.14, OLD, [0.02, -0.08, z]);
    });
    crumbs(b, rng, 6, [RUST, OLD]);
  },
  (b, rng) => {
    // Lèvre de godet, trois dents usées.
    lay(b, [0, 0.12, 0], [-0.5, 0.2, 0.16], () => {
      leaf(b, rng, 1.9, 1.3, 1.5, OCHRE, 0.05, RUST);
      b.box(1.8, 0.2, 0.17, IRON, [0, -0.62, 0.2]);
      for (const x of [-0.66, 0, 0.66]) lay(b, [x, -0.66, 0.36], [1.35, 0, wobble(rng) * 0.1], () => b.cyl(0.05, 0.14, 0.52, ZINC, [0, 0.12, 0], 'y', 6));
    });
    crumbs(b, rng, 5, [OCHRE, RUST]);
  },
  (b, rng) => {
    lay(b, [-1.25, 0.08, 0.1], [0.1, 0.35, -1.38], () => lattice(b, rng, 2.7, 0.52, OCHRE, RUST));
    crumbs(b, rng, 5, [OCHRE, OLD]);
  },
  (b, rng) => {
    // Un galet et son essieu.
    lay(b, [0.1, 0.2, 0], [0.25, 0, 1.15], () => {
      b.band(0.6, 0.6, 0.34, OLD, [0, 0, 0], 'y', 24);
      for (const s of [-1, 1]) {
        b.cyl(0.72, 0.72, 0.09, RUST, [0, s * 0.2, 0], 'y', 24);
        b.cyl(0.42, 0.42, 0.04, IRON, [0, s * 0.25, 0], 'y', 18);
      }
      b.cyl(0.13, 0.13, 1.3, IRON, [0, 0.2, 0], 'y', 10);
      for (let i = 0; i < 6; i++) b.cyl(0.05, 0.05, 0.08, ZINC, [Math.sin(i * 1.047) * 0.3, 0.29, Math.cos(i * 1.047) * 0.3], 'y', 6);
    });
    lay(b, [-0.95, 0.02, 0.5], [1.3, 0, 0.5], () => leaf(b, rng, 0.8, 0.7, 0.3, OCHRE, 0.16, RUST));
    crumbs(b, rng, 5, [RUST, OCHRE]);
  },
  (b, rng) => {
    joist(b, [[-1.2, -0.25, 0.2], [-0.2, 0.18, 0], [0.55, 0.34, -0.12], [0.95, 0.12, -0.5]], 0.34, RUST);
    coil(b, rng, 0.45, 0.04, [0.3, 0, 0.75]);
    crumbs(b, rng, 5, [RUST, OCHRE]);
  },
];
/** La grande roue sème des jantes, des nacelles crevées et de la peinture blanche. */
const WHEEL: Piece[] = [
  (b, rng) => {
    // Un arc de jante : deux cercles et leurs croisillons.
    const R = 2.6;
    lay(b, [0, -1.95, 0], [0.18, 0, 0.1], () => {
      const at = (a: number, k: number, z: number): V3 => [Math.sin(a) * R * k, Math.cos(a) * R * k, z];
      for (let i = 0; i < 7; i++) {
        const [a, c] = [-0.62 + i * 0.18, -0.62 + (i + 1) * 0.18];
        for (const z of [-0.26, 0.26]) {
          b.beam(at(a, 1, z), at(c, 1, z), 0.09, CREAM);
          if (i !== 5) b.beam(at(a, 0.86, z), at(c, 0.86, z), 0.07, RUST);
          b.beam(at(a, i % 2 ? 1 : 0.86, z), at(c, i % 2 ? 0.86 : 1, z), 0.05, CREAM);
        }
        b.beam(at(a, 1, -0.26), at(a, 1, 0.26), 0.06, OLD);
      }
    });
    crumbs(b, rng, 6, [CREAM, RUST]);
  },
  (b, rng) => {
    // Une nacelle écrasée : la baignoire, un barreau, un bout de toit.
    const paint = pick(rng, FADED);
    lay(b, [0, 0.16, 0], [0.24, 0, -0.34], () => {
      for (const s of [-1, 1]) {
        lay(b, [s * 0.62, 0.16, 0], [0, (s * Math.PI) / 2, 0], () => leaf(b, rng, 1.2, 0.72, 0.15, paint, 0.09, OLD));
        lay(b, [0, 0.14, s * 0.6], [0, s > 0 ? 0 : Math.PI, 0], () => leaf(b, rng, 1.24, 0.66, 0.15, paint, 0.09, OLD));
      }
      b.box(1.2, 0.06, 1.16, OLD, [0, -0.2, 0]);
      b.box(1.05, 0.08, 0.34, RUST, [0, 0.12, -0.3]);
      for (const [x, z] of [[-0.6, 0.58], [0.6, 0.58], [0.6, -0.58]]) b.tube([[x, -0.2, z], [x, 0.7, z], [x * 0.8 + wobble(rng) * 0.3, 1.15, z * 0.7]], [0.035], CREAM, 7, 6);
    });
    crumbs(b, rng, 5, [paint, CREAM]);
  },
  (b, rng) => {
    // Rayon et son moyeu.
    joist(b, [[-1.3, -0.2, 0], [0, 0.12, 0.1], [0.9, 0.3, 0.05]], 0.24, CREAM);
    lay(b, [1, 0.26, 0.05], [0.3, 0, 1.2], () => {
      hub(b, rng, 0.42);
    });
    crumbs(b, rng, 5, [CREAM, OLD]);
  },
  (b, rng) => {
    // Le garde-corps du quai, plié.
    const at = (i: number, y: number): V3 => [-1.2 + i * 0.6, y * (0.75 - i * 0.12) - 0.1, 0.1 * i * i * 0.4];
    for (const y of [0.45, 0.95]) b.tube([at(0, y), at(1, y), at(2, y), at(3, y), at(4, y * 0.6)], [0.035], CREAM, 14, 6);
    for (let i = 0; i < 5; i++) b.beam(at(i, -0.2), at(i, i === 4 ? 0.57 : 0.95), 0.05, RUST);
    lay(b, [0.1, 0.04, -0.7], [-1.35, 0, 0.3], () => leaf(b, rng, 1.3, 0.9, 0.2, pick(rng, FADED), 0.12, OLD));
    crumbs(b, rng, 5, [CREAM, RUST]);
  },
];
/** La fusée : peau d'aluminium, lisses, tuyauterie, morceaux de tuyère. */
const ROCKET: Piece[] = [
  (b, rng) => {
    // Panneau de peau, avec ses lisses dessous.
    lay(b, [0, 0.12, 0], [-1.12, 0.1, 0.12], () => {
      leaf(b, rng, 2.2, 1.6, 0.95, SKIN, 0.06, SKIN_BACK);
      for (const x of [-0.7, -0.25, 0.2, 0.65]) {
        const z = x * x * 0.216 - 0.13;
        b.beam([x, -0.72, z], [x + wobble(rng) * 0.05, 0.5, z], 0.05, SKIN_BACK);
        for (let i = 0; i < 9; i++) b.cyl(0.011, 0.011, 0.012, ZINC, [x, -0.7 + i * 0.13, x * x * 0.216 + 0.012], 'z', 6);
      }
      for (const y of [-0.5, 0.15]) for (let i = 0; i < 6; i++) b.beam([-0.96 + i * 0.32, y, (-0.96 + i * 0.32) ** 2 * 0.216 - 0.18], [-0.64 + i * 0.32, y, (-0.64 + i * 0.32) ** 2 * 0.216 - 0.18], 0.05, OLD);
    });
    crumbs(b, rng, 6, [SKIN, BURNT]);
  },
  (b, rng) => {
    // Part de tuyère, raidisseurs serrés.
    lay(b, [0, -0.1, 0.35], [-0.5, 0, 0.3], () => {
      shard(b, rng, 1.25, 1.5, 1.75, BURNT, OLD, 0.06, 0.28);
      for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) {
        const [a, c, y] = [-0.8 + k * 0.32, -0.8 + (k + 1) * 0.32, 0.12 + i * 0.32];
        const r = 1.27 * (1 + 0.28 * (1 - y / 1.5) ** 3 - 0.24 * (y / 1.5) ** 2);
        b.beam([Math.sin(a) * r, y, Math.cos(a) * r - 1.25], [Math.sin(c) * r, y, Math.cos(c) * r - 1.25], 0.05, OLD);
      }
    });
    crumbs(b, rng, 5, [BURNT, OLD]);
  },
  (b, rng) => {
    // Une turbopompe arrachée, avec ses coudes.
    lay(b, [0, 0.24, 0], [0.5, 0, 1.05], () => {
      b.lathe([[0.1, -0.5], [0.42, -0.42], [0.46, -0.12], [0.3, 0], [0.3, 0.2], [0.5, 0.28], [0.52, 0.5], [0.2, 0.62]], CASTING, [0, 0, 0], [0, 0, 0], 20);
      b.add(new THREE.TorusGeometry(0.44, 0.13, 8, 20), OLD, [0, 0.38, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 8; i++) b.cyl(0.035, 0.035, 0.1, ZINC, [Math.sin(i * 0.785) * 0.4, -0.46, Math.cos(i * 0.785) * 0.4], 'y', 6);
      pipe(b, [[0.5, 0.38, 0.2], [0.95, 0.42, 0.3], [1.15, 0, 0.2]], 0.12, OLD);
    });
    crumbs(b, rng, 6, [BURNT, SKIN]);
  },
  (b, rng) => {
    // Une calotte de réservoir, ouverte vers le ciel, pleine de sable.
    lay(b, [0, 0.2, 0], [0.4, 0, 0.3], () => {
      b.lathe([[0.04, -0.42], [0.45, -0.36], [0.78, -0.16], [0.95, 0.12]], SKIN, [0, 0, 0], [0, 0, 0], 26);
      b.band(0.92, 0.75, 0.28, SKIN_BACK, [0, -0.02, 0], 'y', 26, true);
      b.cyl(0.84, 0.84, 0.02, matte('#5b4028'), [0, -0.02, 0], 'y', 22);
      b.add(new THREE.TorusGeometry(0.95, 0.045, 5, 28), OLD, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
    });
    lay(b, [1, 0.04, 0.5], [1.4, 0.2, 0], () => leaf(b, rng, 0.8, 0.6, 0.6, SKIN, 0.14, SKIN_BACK));
    crumbs(b, rng, 5, [SKIN, OLD]);
  },
  (b, rng) => {
    // Des conduites pliées et leurs colliers.
    pipe(b, [[-1.2, 0.02, 0.1], [-0.3, 0.32, 0], [0.5, 0.2, 0.25], [1.1, -0.2, 0.2]], 0.13, ZINC);
    pipe(b, [[-0.8, 0.05, -0.45], [0.1, 0.12, -0.3], [0.9, 0.3, -0.55]], 0.08, BURNT);
    for (const x of [-0.35, 0.4]) b.box(0.08, 0.5, 0.75, OLD, [x, 0.14, -0.12], [wobble(rng) * 0.2, 0, wobble(rng) * 0.3]);
    crumbs(b, rng, 6, [SKIN, OLD]);
  },
];
/** Le beffroi et la cloche : bronze fendu, toit de cuivre, charpente, horlogerie. */
const BELL: Piece[] = [
  (b, rng) => {
    lay(b, [0, -0.12, 0.3], [-0.72, 0, 0.36], () => {
      shard(b, rng, 1.15, 1.45, 1.7, BRONZE, OLD, 0.13, 0.3);
    });
    crumbs(b, rng, 5, [BRONZE, COPPER]);
  },
  (b, rng) => {
    // Un petit timbre, couché, la gueule pleine de sable.
    lay(b, [0, 0.3, 0], [1.2, 0.2, 0.25], () => {
      b.lathe([[0.68, -0.48], [0.63, -0.4], [0.5, -0.12], [0.43, 0.26], [0.33, 0.44], [0.1, 0.52]], BRONZE, [0, 0, 0], [0, 0, 0], 26);
      b.band(0.4, 0.6, 0.62, OLD, [0, -0.16, 0], 'y', 22, true);
      b.cyl(0.56, 0.56, 0.02, matte('#5b4028'), [0, -0.32, 0], 'y', 20);
      b.add(new THREE.TorusGeometry(0.12, 0.045, 6, 12), IRON, [0, 0.6, 0]);
    });
    b.beam([0.5, 0.02, -0.9], [1.1, 0.2, 0.3], 0.13, OLD);
    crumbs(b, rng, 5, [BRONZE, OLD]);
  },
  (b, rng) => {
    // Feuilles du toit, avec les tasseaux.
    for (let i = 0; i < 3; i++) lay(b, [-0.5 + i * 0.55, 0.08 + i * 0.07, wobble(rng) * 0.4], [-1.32 + i * 0.16, wobble(rng) * 0.5, wobble(rng) * 0.4], () => {
      leaf(b, rng, 1.05, 1.25, 0.25 + rng() * 0.7, i === 1 ? BRONZE : COPPER, 0.12, OLD);
    });
    crumbs(b, rng, 5, [COPPER, OLD]);
  },
  (b, rng) => {
    // Le joug : poutre ferrée, et le battant au bout.
    const wood = matte('#3a2a1e');
    lay(b, [0, 0.1, 0], [0.12, 0.2, 0.14], () => {
      b.box(2.2, 0.32, 0.34, wood, [0, 0, 0]);
      for (const x of [-0.75, -0.1, 0.7]) b.box(0.13, 0.38, 0.4, RUST, [x, 0, 0]);
      for (let i = 0; i < 4; i++) b.box(0.4 + rng() * 0.4, 0.06, 0.07, wood, [1.2, wobble(rng) * 0.14, wobble(rng) * 0.15], [0, wobble(rng) * 0.2, wobble(rng) * 0.2]);
    });
    b.tube([[-0.5, 0.16, 0.8], [0.1, 0.2, 0.75], [0.7, 0.12, 0.6]], [0.07, 0.06], IRON, 7, 7);
    b.add(new THREE.SphereGeometry(0.2, 12, 8), IRON, [0.78, 0.12, 0.58]);
    crumbs(b, rng, 4, [RUST, BRONZE]);
  },
  (b, rng) => {
    // Un bout de roue d'horloge et des tuyaux aplatis.
    lay(b, [0, -0.3, 0], [0.4, 0, 0.3], () => {
      const R = 1;
      for (let i = 0; i < 9; i++) {
        const a = -1.15 + i * 0.26;
        b.beam([Math.sin(a) * R, Math.cos(a) * R, 0], [Math.sin(a + 0.27) * R, Math.cos(a + 0.27) * R, 0], 0.13, BRONZE);
        for (const d of [0.06, 0.19]) b.box(0.08, 0.17, 0.11, BRONZE, [Math.sin(a + d) * R * 1.09, Math.cos(a + d) * R * 1.09, 0], [0, 0, -a - d]);
      }
      for (const a of [-0.7, 0.35]) b.beam([0, 0.1, 0], [Math.sin(a) * R, Math.cos(a) * R, 0], 0.09, BRONZE);
    });
    lay(b, [0.3, 0.06, 0.7], [0, 0, 1.45], () => can(b, rng, 0.14, 1.7, 0.45, COPPER, true));
    crumbs(b, rng, 5, [BRONZE, COPPER]);
  },
];
/** La raffinerie et l'alambic : fûts, brides, viroles, faisceaux de tubes. */
const STILL: Piece[] = [
  (b, rng) => {
    lay(b, [-0.35, 0.2, 0], [1.45, 0, 0.5], () => can(b, rng, 0.42, 1.18, 0.4, DRUM));
    lay(b, [0.72, 0.1, 0.35], [0.24, 0.6, 0.35], () => can(b, rng, 0.42, 1.1, 0.16, OLIVE));
    crumbs(b, rng, 5, [DRUM, OLD]);
  },
  (b, rng) => {
    // Une vanne sur son bout de conduite.
    pipe(b, [[-1.1, 0.06, 0], [-0.2, 0.14, 0.02], [0.65, 0.24, 0]], 0.2, OLIVE);
    lay(b, [-0.15, 0.2, 0], [0.35, 0, 0.12], () => {
      b.cyl(0.3, 0.34, 0.5, IRON, [0, 0.06, 0], 'y', 14);
      b.cyl(0.045, 0.045, 0.6, ZINC, [0, 0.55, 0], 'y', 8);
      b.add(new THREE.TorusGeometry(0.34, 0.035, 6, 22), RUST, [0, 0.8, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 3; i++) b.box(0.66, 0.03, 0.04, RUST, [0, 0.8, 0], [0, i * 1.047, 0]);
    });
    pipe(b, [[0.3, 0, 0.75], [0.9, 0.16, 0.5], [1.1, -0.1, -0.1]], 0.1, OLD);
    crumbs(b, rng, 5, [OLIVE, RUST]);
  },
  (b, rng) => {
    // Morceau de virole avec sa bride.
    lay(b, [0, -0.05, 0.3], [-0.62, 0, 0.28], () => {
      shard(b, rng, 1.2, 1.35, 1.9, OLIVE, RUST, 0.07, 0);
      for (let i = 0; i < 9; i++) {
        const a = -0.88 + i * 0.22;
        b.box(0.28, 0.1, 0.2, OLD, [Math.sin(a) * 1.28, 0.03, Math.cos(a) * 1.28 - 1.2], [0, a, 0]);
        b.cyl(0.04, 0.04, 0.2, ZINC, [Math.sin(a) * 1.32, 0.03, Math.cos(a) * 1.32 - 1.2], 'y', 6);
      }
    });
    crumbs(b, rng, 5, [OLIVE, OLD]);
  },
  (b, rng) => {
    // Un faisceau de condenseur : la plaque percée, des tubes en gerbe.
    lay(b, [-0.75, 0.2, 0], [0, 0, -1.36], () => {
      b.cyl(0.46, 0.46, 0.1, OLD, [0, 0, 0], 'y', 22);
      for (let i = 0; i < 11; i++) {
        const [a, r] = [i * 2.4, 0.11 * Math.sqrt(i + 0.6)];
        const [x, z, long] = [Math.sin(a) * r, Math.cos(a) * r, 1.1 + rng() * 0.8];
        b.tube([[x, 0, z], [x * 1.1, long * 0.55, z * 1.1], [x * 1.5 + wobble(rng) * 0.18, long, z * 1.5 + wobble(rng) * 0.18]], [0.042], i % 3 ? BRONZE : COPPER, 6, 6);
      }
    });
    crumbs(b, rng, 5, [COPPER, OLD]);
  },
  (b, rng) => {
    // Calorifuge arraché : tôle fine roulée, et un barreau d'échelle.
    lay(b, [-0.2, 0.2, 0.1], [-1.3, 0, 0.2], () => leaf(b, rng, 1.7, 1.3, 2.4, metal('#8b8674', 0.68, 'zinc'), 0.08, OLD));
    for (const s of [-1, 1]) b.beam([0.5, 0.05, 0.75 + s * 0.2], [1.5, 0.2 + s * 0.05, 0.1 + s * 0.2], 0.05, RUST);
    for (let i = 0; i < 4; i++) b.beam([0.62 + i * 0.25, 0.08 + i * 0.035, 0.47 - i * 0.16], [0.62 + i * 0.25, 0.09 + i * 0.04, 0.87 - i * 0.16], 0.035, RUST);
    crumbs(b, rng, 5, [OLIVE, RUST]);
  },
];

const SETS: Record<Family, [Piece[], Piece[]]> = { acier: [DIGGER, WHEEL], moteurs: [ROCKET, ROCKET], cuivre: [BELL, BELL], chimie: [STILL, STILL] };
/** Les morceaux d'un géant, à dessiner ailleurs. */
export const setOf = (family: Family, kind: number) => SETS[family][kind];
const made = new Map<Piece, THREE.BufferGeometry>();

/** Les débris que sème ce géant-là. Coulés une fois, gardés d'une partie à l'autre. */
export const debrisOf = (family: Family, kind: number) => SETS[family][kind].map((piece, i) => {
  let geo = made.get(piece);
  if (!geo) {
    const rng = seeded(4100 + i * 17 + family.length * 131);
    const b = new Batch(rng);
    piece(b, rng);
    made.set(piece, (geo = b.geometry()));
  }
  return geo;
});

/**
 * Le sable que le vent a poussé contre un débris : un dos rond du côté du vent, puis une longue queue qui s'effile derrière.
 * Un mètre de rayon, même matière que les congères ; au milieu, il est taché de rouille.
 */
let hump: THREE.BufferGeometry | null = null;
export function mounds(count: number) {
  hump ??= humped();
  const mesh = new THREE.InstancedMesh(hump.clone(), loam(), count);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.layers.set(OVERLAY);
  mesh.renderOrder = -1;
  return mesh;
}
function humped() {
  const [rings, sides] = [[0, 0.24, 0.46, 0.66, 0.84, 1], 20];
  const total = 1 + (rings.length - 1) * (sides + 1);
  const pos = new Float32Array(total * 3);
  const normal = new Int8Array(total * 4);
  const [tint, kind, face] = [new Uint8Array(total * 4), new Uint8Array(total * 4), new Float32Array(total * 4)];
  const high = (x: number, z: number) => {
    const lee = x * WIND.x + z * WIND.y;
    const across = x * WIND.y - z * WIND.x;
    const back = Math.max(0, lee);
    // Le dos, puis la queue : elle descend et se resserre.
    const d = Math.hypot(lee > 0 ? lee * 0.5 : lee * 1.05, across * (0.95 + 0.55 * back));
    const lumps = 1 + 0.16 * Math.sin(x * 5.1 + z * 3.3) + 0.12 * Math.sin(z * 7.7 - x * 2.9);
    return 0.25 * Math.max(0, 1 - d * d) ** 2.1 * lumps;
  };
  const n = new THREE.Vector3();
  let v = 0;
  rings.forEach((q, j) => {
    for (let i = 0; i <= (j ? sides : 0); i++, v++) {
      const a = (i / sides) * TAU;
      const lee = Math.max(0, Math.sin(a) * WIND.x + Math.cos(a) * WIND.y);
      const far = q * (1.06 + 0.98 * lee ** 2.2);
      const [x, z] = [Math.sin(a) * far, Math.cos(a) * far];
      const h = high(x, z);
      // Le bord plonge : ce qu'il recouvre à peine ne se voit pas au travers.
      pos.set([x, h - 0.03 * q * q, z], v * 3);
      n.set(high(x - 0.08, z) - high(x + 0.08, z), 0.16, high(x, z - 0.08) - high(x, z + 0.08)).normalize();
      normal.set([n.x * 127, n.y * 127, n.z * 127, 0], v * 4);
      tint.set([255, 255, 255, q >= 1 ? 0 : THREE.MathUtils.smoothstep(h, -0.004, 0.02) * 255], v * 4);
      kind.set([FINISH.sable, 0, 90 + 40 * Math.max(0, 1 - q * 1.35), 255 * 0.3 * Math.max(0, 0.55 - q)], v * 4);
      face.set([1, 1, 2, 2], v * 4);
    }
  });
  const index: number[] = [];
  const at = (j: number, i: number) => (j ? 1 + (j - 1) * (sides + 1) + i : 0);
  for (let i = 0; i < sides; i++) index.push(0, at(1, i), at(1, i + 1));
  for (let j = 1; j < rings.length - 1; j++) for (let i = 0; i < sides; i++) index.push(at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i), at(j + 1, i + 1), at(j, i + 1));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 4, true));
  geo.setAttribute('aStuff', new THREE.BufferAttribute(kind, 4, true));
  geo.setAttribute('aFace', new THREE.BufferAttribute(face, 4));
  geo.setIndex(index);
  return geo;
}
