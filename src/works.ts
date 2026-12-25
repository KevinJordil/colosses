import * as THREE from 'three';
import { TOOTH } from './machinery';
import { Batch, DARK, IRON, matte, placed, type Mat } from './parts';
import type { Skin } from './skin';

// Les petits mécanismes des pièces : poulies, courroies, biellettes, et ce qui les empêche de se cogner.

const LEATHER = matte('#2b2019');

/** Tourne ce qui est dessiné autour de Z pour que l'axe devienne X. */
export const ACROSS = placed([0, 0, 0], [0, Math.PI / 2, 0]);

/** Poulie d'axe Z, trouée : on la voit tourner. */
export function pulley(b: Batch, r: number, w: number, mat: Mat, z = 0) {
  b.cyl(r * 0.94, r * 0.94, w, mat, [0, 0, z], 'z', 16);
  for (const s of [-1, 1]) b.cyl(r * 1.12, r * 1.12, w * 0.16, IRON, [0, 0, z + s * w * 0.5], 'z', 16);
  for (let i = 0; i < 3; i++) b.box(r * 1.5, r * 0.2, w * 1.24, i ? DARK : TOOTH, [0, 0, z], [0, 0, i * 1.047]);
}

/** Courroie tendue autour de deux poulies d'axe Z ; `p` et `q` : leurs centres [x, y]. Tout tourne dans le même sens. */
export function belt(b: Batch, p: [number, number], rp: number, q: [number, number], rq: number, w: number, z = 0, mat: Mat = LEATHER) {
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  const far = Math.hypot(dx, dy);
  const line = Math.atan2(dy, dx);
  // Les deux brins touchent les poulies là où le rayon leur est perpendiculaire.
  const open = Math.acos(THREE.MathUtils.clamp((rp - rq) / far, -1, 1));
  const thick = THREE.MathUtils.clamp(w * 0.18, 0.012, 0.03);
  const ends: [number, number][][] = [];
  const wrap = ([x, y]: [number, number], r: number, from: number, to: number) => {
    const n = Math.max(3, Math.round(Math.abs(to - from) / 0.6));
    const points = Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const a = from + ((to - from) * i) / n;
      return [x + Math.cos(a) * (r + thick / 2), y + Math.sin(a) * (r + thick / 2)];
    });
    ends.push(points);
  };
  wrap(p, rp, line + open, line - open + Math.PI * 2);
  wrap(q, rq, line - open, line + open);
  const loop = [...ends[0], ...ends[1]];
  loop.forEach((a, i) => {
    const c = loop[(i + 1) % loop.length];
    const long = Math.hypot(c[0] - a[0], c[1] - a[1]);
    b.box(long + thick * 0.6, thick, w, mat, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, z], [0, 0, Math.atan2(c[1] - a[1], c[0] - a[0])]);
  });
}

/**
 * Une biellette rigide de longueur `long` tire un levier de longueur `horn` qui pivote à l'origine ; `u`, `v` : l'autre bout de la biellette.
 * Rend l'angle du levier, mesuré de l'axe u vers l'axe v. `side` : de quel côté il plie.
 */
export function lever(u: number, v: number, horn: number, long: number, side: 1 | -1) {
  const far = Math.hypot(u, v);
  return Math.atan2(v, u) + side * Math.acos(THREE.MathUtils.clamp((horn * horn + far * far - long * long) / (2 * horn * far), -1, 1));
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Pas de la rose des vents où l'on cherche un passage. */
const STEPS = 36;

/** Un plateau et ce qu'il balaie : il ne tourne que là où rien ne le gêne. */
export interface Arc {
  table: THREE.Object3D;
  skin: Skin;
  pivot: THREE.Vector3;
  yaw: number;
  /** Ce qui dépasse du plateau : distance à l'axe et hauteur du dessous, en mètres. Une distance négative est derrière. */
  probes: [number, number][];
  /** Ce qui gêne, et la dernière hauteur lue : ce qui change est une pièce nouvelle. */
  high: Float32Array;
  seen: Float32Array;
}

/** Relève ce qui entoure un plateau. À appeler avant que son bras ne soit inscrit dans le relief. */
export function survey(table: THREE.Object3D, skin: Skin, pivot: THREE.Vector3, yaw: number, probes: [number, number][], posts: [number, number, number][] = []): Arc {
  const arc: Arc = { table, skin, pivot, yaw, probes, high: new Float32Array(STEPS * probes.length), seen: new Float32Array(STEPS * probes.length) };
  arc.seen.fill(-Infinity);
  read(arc, true);
  // Ce que la pièce elle-même met sur son chemin.
  for (let i = 0; i < STEPS; i++) probes.forEach(([r], k) => {
    const a = (i / STEPS) * Math.PI * 2;
    if (posts.some(([x, z, wide]) => Math.hypot(Math.sin(a) * r - x, Math.cos(a) * r - z) < wide)) arc.high[i * probes.length + k] = 1e6;
  });
  trim(arc);
  table.rotation.y = table.userData.arc?.mid ?? 0;
  return arc;
}

function read({ skin, pivot, yaw, probes, high, seen }: Arc, fresh: boolean) {
  for (let i = 0; i < STEPS; i++) for (let k = 0; k < probes.length; k++) {
    const a = yaw + (i / STEPS) * Math.PI * 2;
    const [r] = probes[k];
    const h = skin.height('top', pivot.x + Math.sin(a) * r, pivot.z + Math.cos(a) * r) ?? -1e6;
    const n = i * probes.length + k;
    if (fresh || h > seen[n] + 1e-3) high[n] = h;
    seen[n] = h;
  }
}

/** Son bras vient d'être inscrit dans le relief : il ne se gêne pas lui-même. */
export function settle(arc: Arc) {
  const kept = arc.high.slice();
  read(arc, false);
  arc.high.set(kept);
}

/** Cherche le plus large passage libre ; le plateau n'en sortira plus. */
export function trim(arc: Arc) {
  read(arc, false);
  const { probes, high, pivot, table } = arc;
  const jam = Array.from({ length: STEPS }, (_, i) => probes.reduce((s, [, low], k) => s + Math.max(0, high[i * probes.length + k] - pivot.y - low), 0));
  // Un bras a une épaisseur : ce qui gêne à côté gêne aussi ici.
  const wide = jam.map((_, i) => Math.max(jam[i], jam[(i + 1) % STEPS], jam[(i + STEPS - 1) % STEPS]));
  const least = Math.min(...wide) + 1e-3;
  if (wide.every((v) => v <= least)) {
    table.userData.arc = null;
    return;
  }
  let [from, long] = [0, 0];
  for (let i = 0; i < STEPS; i++) {
    let n = 0;
    while (n < STEPS && wide[(i + n) % STEPS] <= least) n++;
    if (n > long) [from, long] = [i, n];
  }
  table.userData.arc = { mid: wrap(((from + (long - 1) / 2) / STEPS) * Math.PI * 2), half: ((long - 1) / 2 / STEPS) * Math.PI * 2 };
}

/** Tourne un plateau vers `want` sans sortir de son passage, ni traverser ce qui le borde pour aller plus vite. */
export function swivel(table: THREE.Object3D, want: number, k: number) {
  const arc = table.userData.arc as { mid: number; half: number } | null | undefined;
  const now = table.rotation.y;
  if (!arc) table.rotation.y += wrap(want - now) * k;
  else {
    const at = wrap(now - arc.mid);
    table.rotation.y = arc.mid + at + (THREE.MathUtils.clamp(wrap(want - arc.mid), -arc.half, arc.half) - at) * k;
  }
}

/** Balaie l'horizon : `s` va de -1 à 1. */
export function scan(table: THREE.Object3D, s: number, k: number) {
  const arc = table.userData.arc as { mid: number; half: number } | null | undefined;
  swivel(table, arc ? arc.mid + s * Math.min(0.9, arc.half) : s * 0.9, k);
}

