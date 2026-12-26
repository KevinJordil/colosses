import type { V3 } from '../parts';
import { wobble, type Rng } from '../random';

export type Skin = 'paint' | 'rust' | 'dark' | 'rubber' | 'iron' | 'cloth';
/** De quoi dessiner une voiture, dans l'une ou l'autre des deux façons de fabriquer une forme (parts.ts, mason.ts). */
export interface Press {
  shell(grid: V3[][], skin: Skin): void;
  box(w: number, h: number, d: number, skin: Skin, at: V3, rot?: V3): void;
  rod(a: V3, b: V3, r: number, skin: Skin): void;
  wheel(r: number, w: number, skin: Skin, at: V3): void;
}

const HALF = 2.1;
const AXLE = 1.3;
const line = (n: number, from: number, to: number) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const between = (points: [number, number][], z: number) => {
  let k = 1;
  while (k < points.length - 1 && points[k][0] < z) k++;
  const [[a, p], [b, q]] = [points[k - 1], points[k]];
  const t = Math.min(1, Math.max(0, (z - a) / (b - a)));
  return p + (q - p) * t * t * (3 - 2 * t);
};

/**
 * Une carcasse : ailes galbées, passages de roue, capot, pavillon, montants, sièges. Longue de 4,2 m, l'avant vers +z, posée à y = 0.
 * Dépouillée : plus de vitres, des roues en moins, le toit enfoncé, le capot parti une fois sur trois.
 */
export function car(p: Press, rng: Rng, kind = Math.floor(rng() * 5)) {
  const van = kind === 4;
  const truck = kind === 3;
  const [f1, f2, crush] = [rng() * 6, rng() * 6, rng() ** 2 * 0.3];
  const low = rng() < 0.6 ? 0.16 : 0;
  const top: [number, number][] = van
    ? [[-HALF, 0.94], [0.9, 0.96], [1.5, 0.9], [HALF, 0.72]]
    : [[-HALF, 0.76], [-1.75, 0.84], [-1.1, 0.87], [0.75, 0.88], [1.7, 0.83], [HALF, 0.7]];
  const belt = (z: number) => between(top, z);
  const width = (z: number) => 0.87 * (1 - 0.17 * Math.abs(z / HALF) ** 6);
  const dent = (z: number, y: number, s: number) => 0.012 * Math.sin(z * 5 + f1 * s) * Math.sin(y * 7 + f2) - 0.09 * Math.exp(-(((z - Math.sin(f1 * s) * 1.4) * 2.4) ** 2) - ((y - 0.6) * 5) ** 2) * (f2 > 3 ? 1 : 0.2);
  const sill = (z: number) => {
    const d = Math.min(Math.abs(z - AXLE), Math.abs(z + AXLE));
    return d < 0.4 ? 0.3 + Math.sqrt(0.16 - d * d) * 0.95 : 0.25;
  };
  const flank = (s: number, z: number, y: number): V3 => {
    const k = (y - 0.25) / 0.62;
    return [s * (width(z) * (0.9 + 0.1 * Math.sin(Math.min(1, Math.max(0, k)) * 2.5 + 0.35)) + dent(z, y, s)), y - low, z];
  };
  const along = [...new Set([...line(10, -HALF, HALF), ...[-AXLE, AXLE].flatMap((c) => [-0.4, -0.39, -0.25, 0, 0.25, 0.39, 0.4].map((d) => c + d))])].sort((a, b) => a - b);
  for (const s of [-1, 1]) {
    p.shell([0, 0.3, 0.65, 0.9, 1].map((v) => along.map((z) => flank(s, z, sill(z) + (belt(z) - sill(z)) * v))), 'paint');
    // Le bord roulé des ailes, et l'intérieur noir du passage de roue.
    for (const c of [-AXLE, AXLE]) {
      p.shell([1, 0.68].map((w) => line(8, -0.4, 0.4).map((d): V3 => [s * w * width(c), 0.3 + Math.sqrt(Math.max(0, 0.16 - d * d)) * 0.95 - low, c + d])), 'dark');
      const lost = rng();
      if (lost < 0.7) p.wheel(lost < 0.36 ? 0.29 : 0.19, lost < 0.36 ? 0.17 : 0.14, lost < 0.36 ? 'rubber' : 'rust', [s * 0.72, 0.29 - low * (lost < 0.36 ? 0.7 : 1.1), c]);
      if (lost < 0.36) p.wheel(0.17, 0.19, 'rust', [s * 0.72, 0.29 - low * 0.7, c]);
    }
    // Joints de portière et poignées.
    for (const z of van ? [0.95, 0.02] : [0.7, -0.24, -1.0]) for (const [a, b] of [[0.32, 0.6], [0.6, 0.86]]) {
      const [q, r] = [flank(s, z, a), flank(s, z, b)];
      p.rod([q[0] + s * 0.001, q[1], q[2]], [r[0] + s * 0.001, r[1], r[2]], 0.007, 'dark');
    }
    for (const z of [-0.14, -0.9]) if (rng() < 0.7) p.box(0.03, 0.025, 0.12, 'iron', [s * (width(z) * 0.99 + 0.012), 0.74 - low, z]);
    p.rod([s * 0.8, 0.27 - low, -0.86], [s * 0.8, 0.27 - low, 0.86], 0.04, 'rust');
  }
  // Capot et coffre : bombés, entrouverts, ou partis.
  const lid = (z0: number, z1: number, lift: number) => p.shell(line(4, z0, z1).map((z) => line(6, -1, 1).map((u): V3 => {
    const y = belt(z) + 0.055 * (1 - u ** 4) + 0.012 * Math.sin(z * 6 + f2) * Math.sin(u * 4 + f1);
    return [u * width(z) * 0.925, y - low + lift * Math.abs(z - z0), z];
  })), 'paint');
  const bare = rng() < 0.34;
  if (!bare) lid(0.75, HALF, rng() < 0.4 ? 0.12 + rng() * 0.5 : 0);
  p.box(1.4, 0.03, 1.2, 'dark', [0, 0.42 - low, 1.36]);
  if (bare) {
    p.box(0.5, 0.36, 0.62, 'rust', [0, 0.6 - low, 1.3]);
    p.box(0.3, 0.12, 0.56, 'iron', [0.02, 0.82 - low, 1.3], [0, 0, 0.1]);
    p.box(0.95, 0.4, 0.06, 'dark', [0, 0.55 - low, 1.9]);
  }
  if (truck) {
    p.box(1.5, 0.04, 1.75, 'rust', [0, 0.56 - low, -1.2]);
    p.shell([0.4, 1].map((v) => [-1, 0, 1].map((u): V3 => [u * 0.8, 0.88 * v - low, -0.34])), 'paint');
  } else if (!van && rng() < 0.75) lid(-1.12, -HALF, rng() < 0.3 ? 0.5 : 0);
  // Les deux bouts : calandre, phares crevés, pare-chocs de travers.
  for (const s of [-1, 1]) {
    const z = s * HALF;
    p.shell([0.34, 0.5, 0.65, 1].map((v) => line(8, -1, 1).map((u): V3 => {
      const y = v < 1 ? v : belt(z);
      return [u * width(z) * (0.9 + 0.1 * Math.sin(Math.min(1, (y - 0.25) / 0.62) * 2.5 + 0.35)), y - low, z + s * (0.07 * (1 - u * u) - (v === 1 ? 0.02 : 0))];
    })), 'paint');
    if (s > 0) p.box(0.8, 0.17, 0.03, 'dark', [0, 0.57 - low, z + 0.07]);
    if (s > 0) for (let i = 0; i < 4; i++) p.box(0.82, 0.014, 0.02, 'iron', [0, 0.505 + i * 0.042 - low, z + 0.092], [0, 0, wobble(rng) * 0.02]);
    for (const x of [-1, 1]) {
      if (s > 0) p.rod([x * 0.58, 0.57 - low, z - 0.02], [x * 0.58, 0.57 - low, z + 0.055], 0.1, 'iron');
      if (s > 0) p.rod([x * 0.58, 0.57 - low, z], [x * 0.58, 0.57 - low, z + 0.06], 0.08, 'dark');
      else p.box(0.2, 0.09, 0.03, 'dark', [x * 0.56, 0.62 - low, z - 0.04]);
    }
    if (rng() < 0.75) p.box(1.66, 0.13, 0.07, 'iron', [0, 0.38 - low, z + s * 0.12], [0, wobble(rng) * 0.05, wobble(rng) * 0.09]);
  }
  // L'habitacle : plancher, tableau de bord, volant, carcasses de sièges.
  p.box(1.5, 0.05, 2, 'dark', [0, 0.28 - low, -0.2]);
  p.box(1.5, 0.24, 0.28, 'dark', [0, 0.78 - low, 0.66]);
  p.rod([0.36, 0.74 - low, 0.5], [0.36, 0.86 - low, 0.36], 0.012, 'iron');
  for (const x of [-0.36, 0.36]) if (rng() < 0.7) {
    p.box(0.46, 0.14, 0.46, 'cloth', [x, 0.46 - low, -0.02]);
    p.box(0.44, 0.52, 0.1, 'cloth', [x, 0.74 - low, -0.28], [-0.2 + wobble(rng) * 0.2, 0, 0]);
  }
  if (!truck && !van && rng() < 0.7) p.box(1.15, 0.44, 0.14, 'cloth', [0, 0.66 - low, -1], [-0.25, 0, 0]);
  // Le pavillon et ses montants. Le toit s'est enfoncé.
  const [front, back, high] = van ? [0.75, -2, 1.72] : truck ? [0.2, -0.32, 1.38] : [0.18, -0.92, 1.34];
  const roof = (u: number, t: number): V3 => {
    const z = front + (back - front) * t;
    const sag = crush * Math.exp(-(((u - Math.sin(f1) * 0.5) * 1.6) ** 2) - ((t - 0.5) * 2.6) ** 2);
    return [u * (van ? 0.78 : 0.62), high + 0.05 - 0.13 * u ** 4 - 0.05 * (2 * t - 1) ** 4 - sag - low, z];
  };
  p.shell(line(5, 0, 1).map((t) => line(8, -1, 1).map((u) => roof(u, t))), 'paint');
  for (const s of [-1, 1]) {
    const foot = (z: number): V3 => [s * width(z) * 0.92, belt(z) - low, z];
    p.rod(foot(van ? 1.25 : 0.74), roof(s, 0), 0.03, 'paint');
    p.rod(foot(-0.24), roof(s, truck ? 0.9 : van ? 0.36 : 0.42), 0.032, 'paint');
    if (van) p.shell([0, 0.5, 1].map((v) => line(6, 0.36, 1).map((t): V3 => {
      const [a, b] = [foot(front + (back - front) * t), roof(s, t)];
      return [a[0] + (b[0] - a[0]) * v + s * 0.03 * Math.sin(v * 3.14), a[1] + (b[1] - a[1]) * v, a[2]];
    })), 'paint');
    else if (!truck) p.shell([0, 0.5, 1].map((v) => [0, 1].map((k): V3 => {
      const [a, b] = [foot(-1.02 - k * 0.42), roof(s, 0.86 + k * 0.14)];
      return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v];
    })), 'paint');
    p.rod(roof(s, 0), roof(s, 1), 0.018, 'paint');
  }
  p.rod(roof(-1, 0), roof(1, 0), 0.02, 'paint');
  p.rod(roof(-1, 1), roof(1, 1), 0.02, 'paint');
}
