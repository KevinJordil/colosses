import * as THREE from 'three';
import { Batch, DARK, matte, metal, RUSTY, type V3 } from '../parts';
import { seeded } from '../random';
import { BURNT, CASTING, STEEL, ZINC } from '../relics';
import { BRASS } from '../machinery';
import { HATCH, REACH, type Brink, type Footing, type Hatch } from './footing';

/** Écart entre deux barreaux, en hauteurs d'homme. */
export const RUNG = 0.165;
/** D'un montant à l'axe de l'échelle : de quoi passer les épaules entre les deux. */
export const RAILS = 0.2;
/** Combien les montants dépassent en haut. */
export const ABOVE = 0.5;
/** Hauteur du bout de la potence au-dessus du bord. */
export const JIB = 1.6;

const YELLOW = metal('#a87a24', 0.6);
const PLANK = matte('#3b2c20');

/** Ce que l'équipage a boulonné sur la machine pour y vivre : caillebotis, échelles, potences, trappe. */
export function works(f: Footing, hatches: readonly Hatch[]) {
  const { tall: T, nodes } = f;
  const b = new Batch(seeded(17));
  for (const { plate: { x, y, z, w, l }, bars } of f.stages) {
    // Un caillebotis : deux longerons, des lattes serrées, une planche rapportée.
    const [t, along] = [0.022 * T, l >= w];
    const [long, wide] = along ? [l, w] : [w, l];
    const at = (a: number, c: number, dy: number): V3 => (along ? [x + c, y + dy, z + a] : [x + a, y + dy, z + c]);
    const slab = (a: number, c: number, q: number, r: number, h: number, dy: number, mat: typeof RUSTY) => b.box(along ? r : q, h, along ? q : r, mat, at(a, c, dy));
    slab(0, 0, long, wide, t * 0.5, -t * 0.25, DARK);
    for (const e of [-1, 1]) slab(0, e * (wide / 2 - t), long, t * 1.6, t * 2.4, -t * 1.3, YELLOW);
    const n = Math.round(long / (0.075 * T));
    for (let i = 0; i < n; i++) slab(((i + 0.5) / n - 0.5) * long, 0, 0.028 * T, wide - t * 3, t * 0.36, -t * 0.02, i % 5 === 3 ? ZINC : RUSTY);
    slab(long * 0.2, wide * 0.12, long * 0.42, wide * 0.36, t * 0.4, t * 0.06, PLANK);
    for (const { a, b: c, r } of bars) b.beam(a, c, r * 2, r > 0.025 * T ? YELLOW : RUSTY, true);
  }
  for (const { low, high, dx, dz } of f.ladders) {
    const [a, c] = [nodes[low], nodes[high]];
    const [x, z] = [a.x + dx * REACH * T, a.z + dz * REACH * T];
    const [sx, sz] = [dz * RAILS * T, -dx * RAILS * T];
    const top = c.y + ABOVE * T;
    for (const e of [-1, 1]) {
      b.beam([x + e * sx, a.y, z + e * sz], [x + e * sx, top, z + e * sz], 0.034 * T, YELLOW, true);
      // En haut, la main courante se recourbe et prend pied sur le pont.
      b.beam([x + e * sx, top, z + e * sz], [x + e * sx + dx * 0.14 * T, top - 0.04 * T, z + e * sz + dz * 0.14 * T], 0.03 * T, YELLOW, true);
      b.beam([x + e * sx + dx * 0.14 * T, top - 0.04 * T, z + e * sz + dz * 0.14 * T], [x + e * sx + dx * 0.14 * T, c.y - 0.04 * T, z + e * sz + dz * 0.14 * T], 0.026 * T, YELLOW, true);
      b.box(0.07 * T, 0.018 * T, 0.07 * T, CASTING, [x + e * sx, a.y + 0.009 * T, z + e * sz]);
    }
    for (let y = a.y + RUNG * T; y <= c.y + 0.001; y += RUNG * T) b.beam([x - sx, y, z - sz], [x + sx, y, z + sz], 0.026 * T, RUSTY, true);
  }
  for (const k of f.brinks) {
    const [x, y, z] = k.foot;
    const tip = jib(f, k);
    const top = tip[1] + 0.03 * T;
    // Potence : pied boulonné, mât, flèche haubanée, poulie au bout.
    b.box(0.17 * T, 0.024 * T, 0.17 * T, CASTING, [x, y + 0.012 * T, z]);
    b.cyl(0.03 * T, 0.036 * T, top - y, YELLOW, [x, (y + top) / 2, z], 'y', 8);
    b.beam([x, top, z], [tip[0], top, tip[2]], 0.045 * T, YELLOW, true);
    b.beam([x, top - 0.2 * T, z], [x + (tip[0] - x) * 0.4, top, z + (tip[2] - z) * 0.4], 0.03 * T, RUSTY, true);
    b.cyl(0.05 * T, 0.05 * T, 0.03 * T, BRASS, [tip[0], tip[1], tip[2]], 'z', 10);
    b.cyl(0.05 * T, 0.05 * T, 0.03 * T, BRASS, [x + k.dx * 0.03 * T, top - 0.03 * T, z], 'z', 10);
    b.cyl(0.055 * T, 0.055 * T, 0.09 * T, CASTING, [x - k.dx * 0.05 * T, y + 0.45 * T, z], 'z', 9);
  }
  for (const { node, lid } of hatches) {
    // Trappe ouverte : un trou noir, son cadre, et le panneau rabattu à plat.
    const { x, y, z } = nodes[node];
    const h = HATCH * T;
    b.light(h * 1.7, 0.004 * T, h * 1.7, '#050302', 1, [x, y + 0.003 * T, z]);
    for (const e of [-1, 1]) {
      b.box(h * 0.16, 0.018 * T, h * 2, CASTING, [x + e * h * 0.92, y + 0.004 * T, z]);
      b.box(h * 1.7, 0.018 * T, h * 0.16, CASTING, [x, y + 0.004 * T, z + e * h * 0.92]);
    }
    if (!lid) continue;
    const [lx, lz] = lid;
    b.box(h * 1.7, 0.012 * T, h * 1.7, RUSTY, [x + lx * h * 1.92, y + 0.006 * T, z + lz * h * 1.92]);
    for (const e of [-1, 1]) b.box(0.05 * T, 0.024 * T, 0.05 * T, DARK, [x + lx * h * 1.04 + lz * e * h * 0.5, y + 0.01 * T, z + lz * h * 1.04 + lx * e * h * 0.5]);
  }
  return b.build();
}

/** Le bout de la potence, d'où pend la corde. */
export function jib(f: Footing, k: Brink): V3 {
  const e = f.nodes[k.edge];
  return [e.x + k.dx * k.out, e.y + JIB * f.tall, e.z + k.dz * k.out];
}

/** Ce qui casse à bord, et l'outil qu'il faut. */
export const TROUBLES = ['fuite', 'tole', 'fissure', 'palier', 'cendres'] as const;
export type Trouble = (typeof TROUBLES)[number];

/** Un petit dégât, à plat dans XZ, dehors vers +Y, haut vers +Z ; en hauteurs d'homme. */
function broken(kind: Trouble): { still: Batch; moving: Batch | null } {
  const b = new Batch(seeded(23));
  if (kind === 'fuite') {
    // Une bride qui fuit : boulons, et l'écrou que la clé vient serrer.
    b.cyl(0.085, 0.09, 0.03, CASTING, [0, 0.005, 0], 'y', 14);
    b.cyl(0.055, 0.06, 0.05, RUSTY, [0, 0.012, 0], 'y', 12);
    for (let i = 0; i < 6; i++) b.cyl(0.011, 0.011, 0.02, STEEL, [Math.sin(i * 1.047) * 0.071, 0.025, Math.cos(i * 1.047) * 0.071], 'y', 6);
    b.cyl(0.022, 0.022, 0.045, BRASS, [0, 0.03, 0], 'y', 6);
    return { still: b, moving: null };
  }
  if (kind === 'tole') {
    // Une tôle rapportée, qui ne tient plus que par sa charnière.
    b.box(0.21, 0.012, 0.03, CASTING, [0, 0.004, 0.115]);
    for (const x of [-0.08, 0, 0.08]) b.cyl(0.009, 0.009, 0.02, STEEL, [x, 0.012, 0.115], 'y', 6);
    const m = new Batch(seeded(29));
    m.box(0.21, 0.009, 0.23, RUSTY, [0, 0, -0.115]);
    m.box(0.19, 0.01, 0.018, ZINC, [0.004, 0.003, -0.21]);
    for (const x of [-0.08, 0, 0.08]) m.cyl(0.008, 0.008, 0.014, STEEL, [x, 0.006, -0.19], 'y', 6);
    m.box(0.07, 0.01, 0.09, BURNT, [-0.04, 0.003, -0.07], [0, 0.4, 0]);
    return { still: b, moving: m };
  }
  if (kind === 'fissure') {
    // Une fente aux lèvres brûlées ; la braise est à part, elle s'éteint sous la soudure.
    const line = crack();
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      b.beam([p[0] - 0.012, 0.002, p[1]], [q[0] - 0.012, 0.002, q[1]], 0.018, BURNT);
      b.beam([p[0] + 0.012, 0.002, p[1]], [q[0] + 0.012, 0.002, q[1]], 0.018, BURNT);
    }
    const m = new Batch(seeded(31));
    for (let i = 1; i < line.length; i++) {
      const [p, q] = [line[i - 1], line[i]];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
      m.light(0.013, 0.008, long * 1.05, '#ff5a14', 6, [(p[0] + q[0]) / 2, 0.009, (p[1] + q[1]) / 2], [0, Math.atan2(q[0] - p[0], q[1] - p[1]), 0]);
    }
    return { still: b, moving: m };
  }
  if (kind === 'palier') {
    // Un palier qui chauffe : son chapeau, deux goujons, le godet à remplir.
    b.box(0.19, 0.03, 0.08, CASTING, [0, 0.008, 0]);
    b.cyl(0.05, 0.05, 0.075, CASTING, [0, 0.032, 0], 'z', 12);
    b.cyl(0.022, 0.022, 0.1, STEEL, [0, 0.036, 0], 'z', 8);
    for (const x of [-0.075, 0.075]) b.cyl(0.012, 0.012, 0.03, STEEL, [x, 0.032, 0], 'y', 6);
    b.cyl(0.017, 0.012, 0.035, BRASS, [0, 0.092, 0], 'y', 8);
    return { still: b, moving: null };
  }
  // Scories et ferraille tombées sur le pont.
  const rng = seeded(37);
  for (let i = 0; i < 14; i++) {
    const [a, d] = [rng() * 6.28, rng() ** 0.7 * 0.12];
    const s = 0.03 + rng() * 0.04;
    b.box(s, s * 0.7, s * (0.6 + rng()), i % 3 ? matte('#1d1a18') : RUSTY, [Math.sin(a) * d, s * 0.25 + (0.12 - d) * 0.35, Math.cos(a) * d], [rng(), rng() * 3, rng()]);
  }
  return { still: b, moving: null };
}
/** La fente, de bas en haut. */
export function crack(): [number, number][] {
  return [[-0.012, -0.12], [0.016, -0.075], [-0.014, -0.03], [0.02, 0.015], [-0.006, 0.055], [0.014, 0.12]];
}
const made = new Map<Trouble, { still: THREE.Group; moving: THREE.Group | null }>();
/** Une copie de ce dégât ; les tableaux sont partagés, l'habillage non (voir cast.ts). */
export function wreck(kind: Trouble) {
  let m = made.get(kind);
  if (!m) {
    const { still, moving } = broken(kind);
    made.set(kind, (m = { still: still.build(), moving: moving?.build() ?? null }));
  }
  const copy = (g: THREE.Group) => {
    const out = new THREE.Group();
    g.traverse((o) => {
      const from = o as THREE.Mesh;
      if (!from.isMesh) return;
      const geo = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(from.geometry.attributes)) geo.setAttribute(name, new THREE.BufferAttribute(a.array as Float32Array, a.itemSize));
      geo.userData.counts = from.geometry.userData.counts;
      const mesh = new THREE.Mesh(geo, from.material);
      mesh.castShadow = from.castShadow;
      mesh.receiveShadow = from.receiveShadow;
      mesh.layers.mask = from.layers.mask;
      out.add(mesh);
    });
    return out;
  };
  return { still: copy(m.still), moving: m.moving && copy(m.moving) };
}
