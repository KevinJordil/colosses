import * as THREE from 'three';
import { pane } from './fittings';
import { DECALS } from './materials';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, SCRAP, type Mat, type V3 } from './parts';
import { pick, wobble, type Rng } from './random';

export const RUBBER = matte('#1c1b1a');
export const BRASS = metal('#80613a', 0.4, 'brass');
export const CHROME = metal('#9a9c9e', 0.26, 'bare');
export const TOOTH = metal('#8d8c88', 0.62, 'bare');

export function chain(b: Batch, length: number, at: V3) {
  for (let i = 0; i * 0.62 < length; i++) b.box(0.32, 0.72, 0.13, i % 3 ? RUSTY : IRON, [at[0], at[1] - i * 0.62, at[2]], [0, (i % 2) * 1.57, 0]);
}

export function tyre(b: Batch, radius: number, at: V3, rot: V3) {
  b.add(new THREE.TorusGeometry(radius, radius * 0.36, 8, 18), RUBBER, at, rot);
  b.cyl(radius * 0.62, radius * 0.62, radius * 0.35, RUSTY, at, [rot[0] + Math.PI / 2, rot[1], rot[2]], 10);
}

/** Roue dentée d'axe X. */
export function gear(b: Batch, r: number, thick: number, teeth: number, mat: Mat, at: V3 = [0, 0, 0]) {
  b.at(placed(at), () => {
    b.add(new THREE.TorusGeometry(r * 0.86, r * 0.13, 5, teeth), mat, [0, 0, 0], [0, Math.PI / 2, 0]);
    b.cyl(r * 0.3, r * 0.3, thick * 1.7, DARK, [0, 0, 0], 'x', 12);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.box(thick * 0.7, r * 0.85, r * 0.17, mat, [0, Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45], [a, 0, 0]);
    }
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      b.box(thick, r * 0.2, (r * 3.1) / teeth, mat, [0, Math.cos(a) * r, Math.sin(a) * r], [a, 0, 0]);
    }
  });
}

/** Poutre en treillis entre deux points. */
export function truss(b: Batch, a: V3, c: V3, size: number, mat: Mat, sections = 6) {
  const from = new THREE.Vector3(...a);
  const to = new THREE.Vector3(...c);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  const length = from.distanceTo(to);
  b.at(new THREE.Matrix4().compose(from, q, new THREE.Vector3(1, 1, 1)), () => {
    const corners: [number, number][] = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    corners.forEach(([x, z], k) => {
      const [x2, z2] = corners[(k + 1) % 4];
      const h = size / 2;
      b.beam([x * h, 0, z * h], [x * h, length, z * h], size * 0.17, mat);
      for (let i = 0; i < sections; i++) {
        const [lo, hi] = [(i / sections) * length, ((i + 1) / sections) * length];
        b.beam([x * h, i % 2 ? hi : lo, z * h], [x2 * h, i % 2 ? lo : hi, z2 * h], size * 0.1, RUSTY);
      }
    });
  });
}

/** Une plaque soudée ou boulonnée, posée dans le plan XY, face vers +Z. */
export function plate(b: Batch, rng: Rng, w: number, h: number, at: V3, rot: V3 = [0, 0, 0], mat = pick(rng, SCRAP)) {
  b.at(placed(at, [rot[0], rot[1], rot[2] + wobble(rng) * 0.06]), () => {
    if (rng() < 0.18) b.sheet(w, h, mat, [0, 0, 0], undefined, true);
    else {
      b.box(w, h, 0.2, mat, [0, 0, 0]);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) if (rng() < 0.8) b.cyl(0.13, 0.16, 0.18, IRON, [x * (w / 2 - 0.28), y * (h / 2 - 0.28), 0.16], 'z', 6);
      if (rng() < 0.3) b.box(w * 0.94, 0.2, 0.22, rng() < 0.5 ? RUSTY : IRON, [0, wobble(rng) * h * 0.3, 0.14], [0, 0, wobble(rng) * 0.3]);
      if (rng() < 0.2) {
        const s = Math.min(w, h) * 0.72;
        b.decal(pick(rng, DECALS), s, s, [0, 0, 0.13], [0, 0, wobble(rng) * 0.25]);
      }
    }
  });
}

type Block = (b: Batch, rng: Rng, d: number, h: number, w: number) => void;

/** Moteur en V avec ses culasses et son échappement. */
const engine: Block = (b, rng, d, h, w) => {
  b.box(d * 0.8, h * 0.6, w * 0.9, DARK, [0, 0, 0]);
  const n = Math.max(2, Math.floor(w / 1.1));
  for (let i = 0; i < n; i++) {
    const z = -w * 0.4 + ((i + 0.5) * w * 0.8) / n;
    b.cyl(0.46, 0.46, h * 0.5, IRON, [d * 0.32, h * 0.3, z], [0, 0, -0.6], 10);
    b.cyl(0.54, 0.54, 0.3, pick(rng, SCRAP), [d * 0.32 + h * 0.14, h * 0.5, z], [0, 0, -0.6], 10);
    b.tube([[d * 0.3, 0, z], [d * 0.62, -h * 0.12, z], [d * 0.5, -h * 0.42, z + 0.2]], [0.2], BRASS, 7, 6);
  }
  b.cyl(0.34, 0.34, w * 0.95, RUSTY, [d * 0.5, -h * 0.44, 0], 'z', 9);
};

/** Radiateur : ailettes serrées et ventilateur. */
const radiator: Block = (b, rng, d, h, w) => {
  const mat = pick(rng, SCRAP);
  b.box(d * 0.7, h * 0.92, w * 0.92, DARK, [0, 0, 0]);
  for (const s of [-1, 1]) b.box(d * 0.85, h, 0.4, mat, [0.1, 0, s * w * 0.46]);
  for (let y = -h * 0.42; y < h * 0.43; y += 0.34) b.box(0.5, 0.1, w * 0.86, IRON, [d * 0.4, y, 0], [0, 0, 0.35]);
};

/** Cuves sanglées. */
const tanks: Block = (b, rng, d, h, w) => {
  const n = 1 + Math.floor(rng() * 2.4);
  const r = Math.min(d * 0.55, w / n / 2.1);
  for (let i = 0; i < n; i++) {
    const z = (i - (n - 1) / 2) * r * 2.08;
    const mat = pick(rng, SCRAP);
    b.cyl(r, r, h * 0.86, mat, [0, 0, z], 'y', 16);
    for (const s of [-1, 1]) {
      b.add(new THREE.SphereGeometry(r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1), mat, [0, s * h * 0.43, z], s > 0 ? [0, 0, 0] : [Math.PI, 0, 0]);
      b.cyl(r + 0.08, r + 0.08, 0.28, RUSTY, [0, s * h * 0.25, z], 'y', 16);
    }
  }
};

/** Cabine de camion encastrée, encore allumée. */
const cab: Block = (b, rng, d, h, w) => {
  const mat = pick(rng, SCRAP);
  b.box(d * 0.95, h * 0.5, w * 0.9, mat, [0, -h * 0.22, 0]);
  b.box(d * 0.8, h * 0.4, w * 0.84, DARK, [0, h * 0.2, 0]);
  b.box(d * 0.95, 0.35, w * 0.92, mat, [0, h * 0.43, 0]);
  for (const s of [-1, 0.05, 1]) b.box(0.24, h * 0.42, 0.24, mat, [d * 0.42, h * 0.2, s * w * 0.42]);
  if (rng() < 0.7) {
    rng();
    // Le pare-brise, sale, avec la lampe du plafonnier derrière.
    b.at(placed([d * 0.41, h * 0.2, -w * 0.2], [0, Math.PI / 2, 0]), () => b.trim((b, rng) => pane(b, rng, w * 0.32, h * 0.26, 2, 1)));
  }
  for (let i = 0; i < 6; i++) b.box(0.2, 0.14, w * 0.6, DARK, [d * 0.49, -h * 0.38 + i * 0.26, 0]);
  for (const s of [-1, 1]) b.cyl(0.32, 0.32, 0.2, metal('#b9bbbd', 0.3), [d * 0.5, -h * 0.1, s * w * 0.34], 'x', 10);
};

/** Bobine de câble. */
const reel: Block = (b, rng, d, h, w) => {
  const r = Math.min(h, w) * 0.46;
  for (const s of [-1, 1]) b.cyl(r, r, 0.24, pick(rng, SCRAP), [s * d * 0.3, 0, 0], 'x', 18);
  for (let i = 0; i < 6; i++) b.add(new THREE.TorusGeometry(r * 0.74, 0.17, 5, 14), RUBBER, [-d * 0.22 + i * d * 0.09, 0, 0], [0, Math.PI / 2, 0]);
  b.cyl(r * 0.68, r * 0.68, d * 0.55, DARK, [0, 0, 0], 'x', 14);
  b.tube([[0, -r * 0.7, 0], [d * 0.4, -h * 0.7, 0.6], [d * 0.1, -h * 0.95, 1.4]], [0.15], RUBBER, 9, 5);
};

/** Pan de conteneur éventré. */
const hold: Block = (b, rng, d, h, w) => {
  const mat = pick(rng, SCRAP);
  b.box(d * 0.6, h * 0.9, w * 0.92, DARK, [-d * 0.1, 0, 0]);
  b.sheet(w * 0.9, h * 0.86, mat, [d * 0.28, 0, 0], [0, Math.PI / 2, wobble(rng) * 0.03]);
  for (const s of [-1, 1]) {
    b.box(0.4, h, 0.4, mat, [d * 0.3, 0, s * w * 0.46]);
    b.box(0.4, 0.4, w, mat, [d * 0.3, s * h * 0.46, 0]);
  }
  if (rng() < 0.5) b.decal(pick(rng, DECALS), h * 0.6, h * 0.6, [d * 0.28 + 0.24, 0, 0], [0, Math.PI / 2, 0]);
};

/** Coffre électrique, voyants et disjoncteurs. */
const breaker: Block = (b, rng, d, h, w) => {
  b.box(d * 0.8, h * 0.92, w * 0.9, pick(rng, SCRAP), [0, 0, 0]);
  for (let i = 0; i < 9; i++) {
    const [y, z] = [wobble(rng) * h * 0.36, wobble(rng) * w * 0.36];
    b.box(0.3, 0.4 + rng() * 0.8, 0.3 + rng() * 0.7, pick(rng, [DARK, IRON, RUSTY]), [d * 0.42, y, z]);
    if (rng() < 0.4) b.light(0.1, 0.14, 0.14, pick(rng, ['#ff2412', '#58ff9a', '#ffb23a']), 3.5, [d * 0.6, y, z]);
  }
  for (let i = 0; i < 4; i++) b.tube([[d * 0.4, -h * 0.4, wobble(rng) * w * 0.4], [d * 0.8, -h * 0.7, wobble(rng) * w * 0.4], [d * 0.2, -h, wobble(rng) * w * 0.5]], [0.12], RUBBER, 8, 5);
};

/** Fagot de tuyaux coudés. */
const manifold: Block = (b, rng, d, h, w) => {
  b.box(d * 0.5, h * 0.8, w * 0.86, DARK, [-d * 0.15, 0, 0]);
  for (let i = 0; i < 7; i++) {
    const z = -w * 0.42 + (i / 6) * w * 0.84;
    const r = 0.18 + rng() * 0.24;
    const mat = pick(rng, [BRASS, IRON, RUSTY, DARK]);
    b.tube([[-d * 0.1, h * 0.5, z], [d * 0.45, h * 0.32, z], [d * 0.45 + rng() * 0.4, -h * 0.3, z + wobble(rng) * 0.4], [-d * 0.1, -h * 0.5, z]], [r], mat, 14, 8);
    b.cyl(r * 1.4, r * 1.4, 0.22, IRON, [d * 0.5, wobble(rng) * h * 0.2, z], 'y', 8);
  }
};

const BLOCKS: Block[] = [engine, radiator, tanks, cab, reel, hold, breaker, manifold, hold, engine];

/** Un organe mécanique pris au hasard ; +X regarde vers l'extérieur. */
export function machinery(b: Batch, rng: Rng, depth: number, height: number, width: number) {
  pick(rng, BLOCKS)(b, rng, depth, height, width);
}

/** Câble pendu entre deux points. */
export function cable(b: Batch, rng: Rng, a: V3, c: V3, sag: number, r = 0.1 + rng() * 0.1) {
  b.tube([a, [(a[0] + c[0]) / 2, Math.min(a[1], c[1]) - sag * 0.6 + Math.abs(a[1] - c[1]) * 0.25, (a[2] + c[2]) / 2], c], [r], RUBBER, 10, 5);
}
