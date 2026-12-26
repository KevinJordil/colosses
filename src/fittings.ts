import * as THREE from 'three';
import { BRASS, CHROME } from './machinery';
import { Batch, DARK, IRON, matte, metal, placed, riveted, RUSTY, type Mat, type V3 } from './parts';
import { pick, type Rng } from './random';

// La robinetterie et la vitrerie : ce qu'un chaudronnier boulonne sur une grosse pièce nue. Tout ceci se dessine dans un `trim` : ça se voit, ça ne compte pas.

const CASTING = metal('#3d4044', 0.42, 'cast');
const STEEL = metal('#8b8d8f', 0.45, 'bare');
const SOOT = matte('#070707');
const DIAL = matte('#b9b096');
const HANDWHEEL = metal('#6e2e20', 0.6);

/** Taille d'une chose faite pour la main, sur une pièce de rayon `r` : elle grandit moins vite qu'elle, c'est ce qui la rend énorme. */
export const handy = (r: number) => Math.min(r, 0.95 * r ** 0.5);

/** Hauteur d'un fond bombé de rayon 1 à la distance `d` du centre : presque plat au milieu, il plonge au bord. */
export const dome = (d: number) => 0.27 * Math.max(0, 1 - d ** 2.6) ** 0.62;

/** Fond de chaudière, vers +Y : deux brides serrées par une couronne de boulons, puis la calotte emboutie. */
export function dished(b: Batch, r: number, mat: Mat, skin: Mat = mat) {
  const n = THREE.MathUtils.clamp(Math.round(r * 20), 22, 44);
  const [lip, thick, head] = [r * 1.055, Math.max(0.02, r * 0.034), Math.min(r * 0.02, 0.05)];
  b.lathe([[r * 0.96, -thick * 1.12], [lip, -thick * 1.12], [lip, -thick * 0.1]], skin, [0, 0, 0], [0, 0, 0], 36);
  b.lathe([[lip, thick * 0.12], [lip, thick * 1.12], [r * 0.9, thick * 1.12]], mat, [0, 0, 0], [0, 0, 0], 36);
  b.studs(n, r * 1.018, head, thick * 1.12, STEEL);
  const rise = (d: number): [number, number] => [d * r * 0.965, thick * 1.1 + dome(d) * r];
  b.lathe([1, 0.98, 0.92, 0.8, 0.58, 0.3, 0].map(rise), riveted(mat, 0), [0, 0, 0], [0, 0, 0], 30);
}

/** Manomètre, cadran vers +Y : lunette de laiton, aiguille, graduations. */
export function gauge(b: Batch, r: number, turn: number) {
  b.lathe([[r * 0.8, -r * 0.3], [r, -r * 0.24], [r, r * 0.1], [r * 1.12, r * 0.14], [r * 1.08, r * 0.27], [r * 0.9, r * 0.24], [r * 0.88, r * 0.12]], BRASS, [0, 0, 0], [0, 0, 0], 20);
  b.cyl(r * 0.9, r * 0.9, r * 0.02, DIAL, [0, r * 0.12, 0], 'y', 20);
  for (let i = 0; i < 9; i++) {
    const a = -2.3 + i * 0.575;
    b.box(r * 0.05, r * 0.012, r * (i % 2 ? 0.13 : 0.22), SOOT, [Math.sin(a) * r * 0.7, r * 0.135, Math.cos(a) * r * 0.7], [0, a, 0]);
  }
  b.box(r * 0.07, r * 0.015, r * 0.86, matte('#3a100c'), [Math.sin(turn) * r * 0.24, r * 0.16, Math.cos(turn) * r * 0.24], [0, turn, 0]);
  b.cyl(r * 0.1, r * 0.1, r * 0.06, BRASS, [0, r * 0.16, 0], 'y', 10);
}

/** Robinet-vanne, sortant vers +Y : une bride, un corps, un presse-étoupe et son volant. */
export function valve(b: Batch, r: number, mat: Mat = CASTING) {
  b.cyl(r * 0.62, r * 0.62, r * 0.14, mat, [0, r * 0.07, 0], 'y', 16);
  b.studs(6, r * 0.5, r * 0.08, r * 0.14, STEEL);
  b.lathe([[r * 0.34, r * 0.14], [r * 0.46, r * 0.4], [r * 0.42, r * 0.7], [r * 0.24, r * 0.86], [r * 0.24, r * 1.02], [r * 0.12, r * 1.06]], mat, [0, 0, 0], [0, 0, 0], 14);
  b.cyl(r * 0.07, r * 0.07, r * 0.5, STEEL, [0, r * 1.25, 0], 'y', 7);
  spokes(b, r * 0.78, r * 1.4, HANDWHEEL);
}

/** Volant de manœuvre à plat, à la hauteur `y`. */
export function spokes(b: Batch, r: number, y: number, mat: Mat, arms = 5) {
  b.add(new THREE.TorusGeometry(r, r * 0.09, 5, 16), mat, [0, y, 0], [Math.PI / 2, 0, 0]);
  b.cyl(r * 0.2, r * 0.22, r * 0.22, mat, [0, y, 0], 'y', 10);
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2;
    b.beam([Math.sin(a) * r * 0.15, y - r * 0.04, Math.cos(a) * r * 0.15], [Math.sin(a) * r * 0.97, y, Math.cos(a) * r * 0.97], r * 0.1, mat);
  }
}

/** Trou d'homme ovale, vers +Y : un cadre rivé, un tampon, deux ponts et leurs écrous. */
export function manway(b: Batch, r: number, mat: Mat) {
  b.at(new THREE.Matrix4().makeScale(1.32, 1, 1), () => {
    b.lathe([[r, -r * 0.2], [r, r * 0.12], [r * 0.74, r * 0.12], [r * 0.72, -r * 0.02]], mat, [0, 0, 0], [0, 0, 0], 26);
    b.studs(18, r * 0.88, r * 0.055, r * 0.12, IRON);
    b.lathe([[r * 0.7, r * 0.02], [r * 0.68, r * 0.1], [r * 0.4, r * 0.17], [0, r * 0.19]], RUSTY, [0, 0, 0], [0, 0, 0], 22);
  });
  for (const x of [-0.42, 0.42]) {
    b.box(r * 0.2, r * 0.13, r * 1.72, CASTING, [x * r, r * 0.26, 0]);
    b.cyl(r * 0.07, r * 0.07, r * 0.3, STEEL, [x * r, r * 0.36, 0], 'y', 8);
    b.stud(r * 0.15, IRON, [x * r, r * 0.33, 0]);
  }
}

/** Un tuyau qui sort d'une pièce et rentre dans une autre : une bride et ses boulons à chaque bout. */
export function pipe(b: Batch, points: V3[], r: number, mat: Mat, sides = 7) {
  b.tube(points, [r], mat, points.length * 3, sides);
  const n = points.length;
  for (const [at, to] of [[points[0], points[1]], [points[n - 1], points[n - 2]]]) {
    const way = new THREE.Vector3(...to).sub(new THREE.Vector3(...at)).normalize();
    b.at(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way), new THREE.Vector3(1, 1, 1)), () => {
      b.cyl(r * 1.75, r * 1.75, r * 0.4, CASTING, [0, r * 0.2, 0], 'y', 8);
      b.studs(4, r * 1.4, r * 0.2, r * 0.4, STEEL);
    });
  }
}

/** Niveau d'eau : un tube de verre entre deux robinets, le long de X, posé sur le plan Y = 0. */
function sight(b: Batch, long: number, r: number) {
  for (const s of [-1, 1]) {
    b.cyl(r * 0.7, r * 0.9, r * 3, BRASS, [(s * long) / 2, r * 1.5, 0], 'y', 10);
    b.cyl(r * 1.1, r * 1.1, r * 1.6, BRASS, [(s * long) / 2, r * 3, 0], 'x', 6);
    b.box(r * 0.5, r * 0.5, r * 3.4, IRON, [(s * long) / 2, r * 3, r * 1.9], [0.3, 0, 0]);
  }
  b.cyl(r * 0.6, r * 0.6, long, metal('#4d5a58', 0.1, 'bare'), [0, r * 3, 0], 'x', 8);
  for (const z of [-1, 1]) b.box(long, r * 0.2, r * 0.2, BRASS, [0, r * 3, z * r]);
}

/**
 * Le côté du chauffeur, sur un fond bombé de rayon `r` : porte de foyer, trou d'homme, cadrans, niveau, vannes, et les tuyaux qui en repartent.
 * +Y regarde dehors, +X est le haut de la machine.
 */
export function backhead(b: Batch, rng: Rng, r: number) {
  const k = handy(r);
  /** Pose quelque chose sur le bombé, bien à plat dessus. */
  const on = (x: number, z: number, draw: () => void, turn = 0) => {
    const d = Math.hypot(x, z);
    const slope = (dome(d + 0.02) - dome(Math.max(0, d - 0.02))) / 0.04;
    const normal = new THREE.Vector3(d ? (-slope * x) / d : 0, 1, d ? (-slope * z) / d : 0).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
    b.at(new THREE.Matrix4().compose(new THREE.Vector3(x * r, dome(d) * r + r * 0.03, z * r), q, new THREE.Vector3(1, 1, 1)), draw);
  };
  // Les entretoises : des rangs de petites têtes, comme sur tous les fonds de foyer.
  const step = 0.17;
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    const [x, z] = [i * step, j * step];
    const d = Math.hypot(x, z);
    if (d > 0.86 || (x < 0.02 && Math.abs(z) < 0.36) || (x > 0.05 && x < 0.62 && z < -0.05 && z > -0.66)) continue;
    on(x, z, () => b.stud(Math.min(r * 0.017, 0.045), CASTING, [0, -r * 0.012, 0]));
  }
  // La porte du foyer : un cadre épais, deux vantaux entrouverts, la braise derrière la grille.
  on(-0.36, 0, () => {
    const [w, h] = [r * 0.44, r * 0.5];
    for (const s of [-1, 1]) {
      b.box(w * 1.2, r * 0.09, h * 0.13, CASTING, [0, r * 0.02, s * h * 0.56]);
      b.box(w * 0.13, r * 0.09, h * 1.24, CASTING, [s * w * 0.56, r * 0.02, 0]);
      for (let i = 0; i < 5; i++) b.stud(r * 0.014, STEEL, [(i / 4 - 0.5) * w * 1.08, r * 0.065, s * h * 0.56]);
      // Un vantail en tôle, percé d'ouïes, qui a gondolé à la chaleur.
      b.at(placed([0, r * 0.05, s * h * 0.5], [s * (s > 0 ? -0.5 : -0.16), 0, 0]), () => {
        b.box(w * 0.96, r * 0.02, h * 0.47, riveted(RUSTY, -r * 0.05), [0, r * 0.01, -s * h * 0.24]);
        for (const x of [-0.3, 0.3]) {
          b.box(w * 0.12, r * 0.018, h * 0.42, IRON, [x * w, r * 0.026, -s * h * 0.22]);
          b.cyl(r * 0.018, r * 0.018, w * 0.18, IRON, [x * w, r * 0.012, 0], 'x', 7);
        }
        b.tube([[-w * 0.1, r * 0.02, -s * h * 0.4], [-w * 0.06, r * 0.08, -s * h * 0.4], [w * 0.06, r * 0.08, -s * h * 0.4], [w * 0.1, r * 0.02, -s * h * 0.4]], [r * 0.01], STEEL, 7, 5);
      });
    }
    b.glass(w, h, 5, 5, (u, v) => {
      const heat = Math.max(0, 1 - Math.hypot(u - 0.5, (v - 0.4) * 0.9) * 1.6);
      return [0.25 + 2.6 * heat, 0.03 + 0.62 * heat * heat, 0.005 + 0.06 * heat ** 3];
    }, [0, -r * 0.005, 0], [-Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) b.box(w, r * 0.02, r * 0.014, DARK, [0, r * 0.008, (i / 5 - 0.5) * h * 0.84]);
    // Une tôle de cendrier dessous, blanche de cendre.
    b.box(w * 0.05, r * 0.16, h * 1.2, RUSTY, [-w * 0.62, r * 0.08, 0], [0, 0, 0.12]);
  });
  on(0.33, -0.36, () => manway(b, Math.min(r * 0.2, 0.42 * k), CASTING), 0.4);
  // Le tableau : trois cadrans dépareillés sur une tôle, un tube de cuivre à chacun.
  on(0.52, 0.2, () => {
    b.box(k * 0.34, k * 0.03, k * 0.66, riveted(DARK, -k * 0.05), [0, k * 0.05, 0]);
    for (const [x, z, s] of [[0.03, -0.18, 0.125], [0.02, 0.12, 0.1], [-0.07, 0.27, 0.06]]) {
      b.at(placed([x * k, k * 0.1, z * k], [0, -Math.PI / 2, 0]), () => gauge(b, s * k, -1.8 + rng() * 2.8));
      b.tube([[(x - s) * k, k * 0.09, z * k], [(x - s - 0.09) * k, k * 0.09, z * k], [-0.36 * k, k * 0.03, (z + 0.04) * k]], [k * 0.011], BRASS, 8, 5);
    }
  });
  on(0.16, 0.07, () => sight(b, k * 0.42, k * 0.026));
  // Vannes, et ce qu'elles commandent : des tuyaux qui passent le bord et filent sous la virole.
  for (const [x, z, s] of [[-0.02, 0.6, 0.15], [-0.34, 0.66, 0.12], [-0.12, -0.66, 0.16], [0.7, -0.12, 0.1]]) {
    on(x, z, () => valve(b, s * k, pick(rng, [CASTING, BRASS])));
    const d = Math.hypot(x, z);
    const [ux, uz] = [x / d, z / d];
    const [y, side] = [dome(d) * r + r * 0.03, s * k * 0.42];
    pipe(b, [[x * r + ux * side, y + s * k * 0.45, z * r + uz * side], [ux * r * 0.98, y + s * k * 0.4, uz * r * 0.98], [ux * r * 1.13, y * 0.4, uz * r * 1.13], [ux * r * 1.13, -r * 0.5, uz * r * 1.13], [ux * r * 0.97, -r * 0.72, uz * r * 0.97]], s * k * 0.2, pick(rng, [BRASS, IRON, RUSTY]));
  }
  // Purge : elle goutte, et le sel a blanchi le fer dessous.
  on(-0.74, 0.18, () => {
    b.cyl(k * 0.05, k * 0.05, k * 0.2, BRASS, [0, k * 0.1, 0], 'y', 9);
    b.tube([[0, k * 0.18, 0], [-k * 0.06, k * 0.24, 0], [-k * 0.22, k * 0.22, 0]], [k * 0.03], BRASS, 8, 7);
    b.box(k * 0.03, k * 0.03, k * 0.2, CHROME, [0, k * 0.22, 0]);
  });
}

/**
 * Une fenêtre sale, face vers +Z, son dormant au ras de z = 0 : petits bois, carreaux noircis dans les coins, une lampe quelque part derrière,
 * et un carreau cassé de temps en temps. `cols`, `rows` : les carreaux.
 */
export function pane(b: Batch, rng: Rng, w: number, h: number, cols: number, rows: number, frame: Mat = DARK) {
  const t = Math.min(w, h) * 0.085;
  const deep = t * 1.5;
  const [lx, ly] = [0.2 + rng() * 0.6, 0.55 + rng() * 0.3];
  const lit = 0.55 + rng() * 0.6;
  for (const s of [-1, 1]) {
    b.box(t, h + t * 2, deep, frame, [s * (w / 2 + t / 2), 0, deep / 2]);
    b.box(w, t, deep, frame, [0, s * (h / 2 + t / 2), deep / 2]);
  }
  // L'appui, et la larme de rouille qu'il laisse sur la tôle.
  b.box(w + t * 3, t * 0.5, deep * 1.7, frame, [0, -h / 2 - t * 1.1, deep * 0.7], [0.12, 0, 0]);
  for (let i = 1; i < cols; i++) b.box(t * 0.42, h, deep * 0.6, frame, [(i / cols - 0.5) * w, 0, deep * 0.4]);
  for (let i = 1; i < rows; i++) b.box(w, t * 0.42, deep * 0.6, frame, [0, (i / rows - 0.5) * h, deep * 0.4]);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const [pw, ph] = [w / cols, h / rows];
    const at: V3 = [((i + 0.5) / cols - 0.5) * w, ((j + 0.5) / rows - 0.5) * h, deep * 0.2];
    const kind = rng();
    const grime = 0.35 + rng() * 0.65;
    /** La crasse remonte des coins de chaque carreau. */
    const light = (u: number, v: number, dirt: number): V3 => {
      const [x, y] = [(i + u) / cols, (j + v) / rows];
      const near = 1 / (1 + 26 * ((x - lx) ** 2 * (w / h) + (y - ly) ** 2));
      const corner = 1 - dirt * Math.min(1, (Math.abs(u - 0.5) ** 3 + Math.abs(v - 0.5) ** 3) * 7 + (1 - v) * 0.25);
      const g = (0.06 + 1.7 * near) * lit * corner;
      return [g * 1.02, g * 0.5, g * 0.17];
    };
    if (kind < 0.13) {
      // Cassé : le noir de la pièce, et deux éclats restés dans le mastic.
      b.glass(pw, ph, 1, 1, () => [0.012, 0.009, 0.007], at);
      for (const s of [-1, 1]) b.wedge(pw * 0.5, ph * (0.3 + rng() * 0.3), t * 0.12, 0.08, 1, metal('#5d6460', 0.1, 'bare'), [at[0] + s * pw * 0.22, at[1] - s * ph * 0.3, at[2] + t * 0.1], [0, 0, s > 0 ? 0.2 : Math.PI + 0.3]);
    } else if (kind < 0.22) b.box(pw, ph, t * 0.3, pick(rng, [RUSTY, CASTING]), [at[0], at[1], at[2] + t * 0.1]);
    else b.glass(pw, ph, 4, 3, (u, v) => light(u, v, grime), at);
  }
}

/** Un hauban : un ridoir, un câble mince, une manille. */
export function guy(b: Batch, a: V3, c: V3, r: number) {
  b.beam(a, c, r, IRON, true);
  const [p, q] = [new THREE.Vector3(...c), new THREE.Vector3(...a)];
  const way = q.clone().sub(p).normalize();
  const at = (d: number) => p.clone().addScaledVector(way, d).toArray() as V3;
  b.beam(at(r * 6), at(r * 24), r * 2.4, STEEL, true);
  b.stud(r * 4, IRON, c);
}
