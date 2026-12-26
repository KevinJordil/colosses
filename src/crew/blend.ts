import type { V3 } from '../parts';

// Des formes d'un seul tenant, sans couture : une main dans son gant, un nœud, un pli. On décrit la distance à la surface,
// on la suit case par case, et l'on ne calcule que là où elle passe.

/** Distance à la surface : négative dedans. */
export type Field = (x: number, y: number, z: number) => number;

/** Union fondue : `k` est la largeur du congé, en mètres. */
export function melt(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Un os rond de `a` à `b`, plus gros d'un bout que de l'autre. `ring` : creux d'un pli de cuir à chaque bout. */
export function bone(a: V3, b: V3, r1: number, r2: number, ring = 0): Field {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = dx * dx + dy * dy + dz * dz || 1e-9;
  const long = Math.sqrt(n);
  return (x, y, z) => {
    const [px, py, pz] = [x - a[0], y - a[1], z - a[2]];
    const raw = (px * dx + py * dy + pz * dz) / n;
    const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    const d = Math.sqrt((px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2) - (r1 + (r2 - r1) * t);
    if (!ring) return d;
    const [u, v] = [raw * long, (1 - raw) * long];
    // La jointure gonfle, trois plis la coupent ; entre deux jointures, le cuir se creuse.
    const waist = Math.sin(Math.max(0, Math.min(1, raw)) * Math.PI) * r1 * 0.13;
    const nick = (q: number) => Math.exp(-((q / 0.0013) ** 2)) + 0.75 * Math.exp(-(((q - 0.0046) / 0.0012) ** 2)) + 0.35 * Math.exp(-(((q - 0.0092) / 0.0012) ** 2));
    return d + waist + ring * (nick(u) + nick(v));
  };
}
/** Un galet. */
export function egg(c: V3, r: V3): Field {
  return (x, y, z) => {
    const [px, py, pz] = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]];
    const l = Math.sqrt(px * px + py * py + pz * pz);
    return (l - 1) * Math.min(r[0], r[1], r[2]) * (l < 1 ? 1 : 0.9);
  };
}

/** Un bloc aux arêtes arrondies de `r` ; `h` : demi-cotes. */
export function brick(c: V3, h: V3, r: number, tilt = 0): Field {
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  return (x, y, z) => {
    const [py, pz] = [(y - c[1]) * cos + (z - c[2]) * sin, (z - c[2]) * cos - (y - c[1]) * sin];
    const [qx, qy, qz] = [Math.abs(x - c[0]) - h[0] + r, Math.abs(py) - h[1] + r, Math.abs(pz) - h[2] + r];
    return Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2 + Math.max(qz, 0) ** 2) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
}
/** Un disque épais, d'axe Z, aux bords arrondis. */
export function puck(c: V3, radius: number, half: number, r: number): Field {
  return (x, y, z) => {
    const [a, b] = [Math.hypot(x - c[0], y - c[1]) - radius + r, Math.abs(z - c[2]) - half + r];
    return Math.sqrt(Math.max(a, 0) ** 2 + Math.max(b, 0) ** 2) + Math.min(Math.max(a, b), 0) - r;
  };
}
/** Ce qui dépasse s'use : 0 sur un plat, jusqu'à 1 sur une arête vive. */
export function rubbed(field: Field, reach = 0.0026) {
  return ([x, y, z]: V3, [nx, ny, nz]: V3) => {
    // Deux directions couchées sur la surface.
    const [ax, ay, az] = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny];
    const l = Math.hypot(ax, ay, az) || 1;
    const [tx, ty, tz] = [(ax / l) * reach, (ay / l) * reach, (az / l) * reach];
    const [bx, by, bz] = [ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx];
    const sum = field(x + tx, y + ty, z + tz) + field(x - tx, y - ty, z - tz) + field(x + bx, y + by, z + bz) + field(x - bx, y - by, z - bz);
    return Math.max(0, Math.min(1, sum / (reach * 1.1)));
  };
}

export interface Skin {
  /** Trois points par triangle. */
  p: number[];
  n: number[];
  /** Lumière qui arrive au fond des creux, de 0 à 1. */
  ao: number[];
}

/** Suit la surface d'un pas de `step` mètres entre `lo` et `hi`. `others` : ce qui fait de l'ombre sans être dessiné. */
export function follow(field: Field, lo: V3, hi: V3, step: number, others?: Field): Skin {
  const size = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / step) + 1);
  const [nx, ny, nz] = size;
  const grid = new Float32Array(nx * ny * nz).fill(1);
  const B = 6;
  const reach = step * B * 0.9;
  // D'abord par paquets : la plupart sont loin de la surface.
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const mid = field(lo[0] + (i + B / 2) * step, lo[1] + (j + B / 2) * step, lo[2] + (k + B / 2) * step);
    const far = Math.abs(mid) > reach + step;
    for (let c = k; c < Math.min(nz, k + B); c++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) {
      grid[(c * ny + b) * nx + a] = far ? mid : field(lo[0] + a * step, lo[1] + b * step, lo[2] + c * step);
    }
  }
  const at = new Int32Array(nx * ny * nz).fill(-1);
  const points: number[] = [], normals: number[] = [], open: number[] = [];
  const e = step * 0.6;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const o = (k * ny + j) * nx + i;
    let sum = 0, x = 0, y = 0, z = 0;
    const edge = (a: number, b: number, ax: number, ay: number, az: number, dx: number, dy: number, dz: number) => {
      const [p, q] = [grid[a], grid[b]];
      if (p < 0 === q < 0) return;
      const t = p / (p - q);
      x += ax + dx * t, y += ay + dy * t, z += az + dz * t;
      sum++;
    };
    const X = 1, Y = nx, Z = nx * ny;
    const first = grid[o] < 0;
    if (first === grid[o + X] < 0 && first === grid[o + Y] < 0 && first === grid[o + Z] < 0 && first === grid[o + X + Y] < 0 && first === grid[o + X + Z] < 0 && first === grid[o + Y + Z] < 0 && first === grid[o + X + Y + Z] < 0) continue;
    edge(o, o + X, 0, 0, 0, 1, 0, 0), edge(o + Y, o + X + Y, 0, 1, 0, 1, 0, 0), edge(o + Z, o + X + Z, 0, 0, 1, 1, 0, 0), edge(o + Y + Z, o + X + Y + Z, 0, 1, 1, 1, 0, 0);
    edge(o, o + Y, 0, 0, 0, 0, 1, 0), edge(o + X, o + X + Y, 1, 0, 0, 0, 1, 0), edge(o + Z, o + Y + Z, 0, 0, 1, 0, 1, 0), edge(o + X + Z, o + X + Y + Z, 1, 0, 1, 0, 1, 0);
    edge(o, o + Z, 0, 0, 0, 0, 0, 1), edge(o + X, o + X + Z, 1, 0, 0, 0, 0, 1), edge(o + Y, o + Y + Z, 0, 1, 0, 0, 0, 1), edge(o + X + Y, o + X + Y + Z, 1, 1, 0, 0, 0, 1);
    if (!sum) continue;
    const [px, py, pz] = [lo[0] + (i + x / sum) * step, lo[1] + (j + y / sum) * step, lo[2] + (k + z / sum) * step];
    let [gx, gy, gz] = [field(px + e, py, pz) - field(px - e, py, pz), field(px, py + e, pz) - field(px, py - e, pz), field(px, py, pz + e) - field(px, py, pz - e)];
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l, gy /= l, gz /= l;
    // Deux regards vers dehors : si la matière est encore proche, c'est un creux.
    let shut = 0;
    for (const [far, w] of [[0.006, 0.55], [0.016, 0.45]] as const) {
      const [qx, qy, qz] = [px + gx * far, py + gy * far, pz + gz * far];
      let d = field(qx, qy, qz);
      if (others) d = Math.min(d, others(qx, qy, qz));
      shut += w * Math.min(1, Math.max(0, 1 - d / far));
    }
    at[o] = points.length / 3;
    points.push(px, py, pz);
    normals.push(gx, gy, gz);
    open.push(1 - 0.85 * shut);
  }
  const out: Skin = { p: [], n: [], ao: [] };
  const quad = (a: number, b: number, c: number, d: number, turned: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    for (const q of turned ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) {
      out.p.push(points[q * 3], points[q * 3 + 1], points[q * 3 + 2]);
      out.n.push(normals[q * 3], normals[q * 3 + 1], normals[q * 3 + 2]);
      out.ao.push(open[q]);
    }
  };
  const X = 1, Y = nx, Z = nx * ny;
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const o = (k * ny + j) * nx + i;
    const inside = grid[o] < 0;
    if (inside !== grid[o + X] < 0) quad(at[o - Y - Z], at[o - Z], at[o], at[o - Y], !inside);
    if (inside !== grid[o + Y] < 0) quad(at[o - X - Z], at[o - X], at[o], at[o - Z], !inside);
    if (inside !== grid[o + Z] < 0) quad(at[o - X - Y], at[o - Y], at[o], at[o - X], !inside);
  }
  return out;
}
