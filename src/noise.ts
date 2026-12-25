/** Bruit du désert, partagé par le relief, les zones et le métal. Pure fonction de la position. */

const SIDE = 512;
const HALF = SIDE / 2;

function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Les nœuds déjà calculés : le relief en relit des millions au chargement. */
const lattice = new Float64Array(SIDE * SIDE);
for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) lattice[z * SIDE + x] = hash(x - HALF, z - HALF);

const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export function noise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const u = ease(x - ix);
  const v = ease(z - iz);
  const [cx, cz] = [ix + HALF, iz + HALF];
  let [a, b, c, d] = [0, 0, 0, 0];
  if (cx >= 0 && cz >= 0 && cx < SIDE - 1 && cz < SIDE - 1) {
    const k = cz * SIDE + cx;
    a = lattice[k];
    b = lattice[k + 1];
    c = lattice[k + SIDE];
    d = lattice[k + SIDE + 1];
  } else {
    a = hash(ix, iz);
    b = hash(ix + 1, iz);
    c = hash(ix, iz + 1);
    d = hash(ix + 1, iz + 1);
  }
  const top = a + (b - a) * u;
  return top + (c + (d - c) * u - top) * v;
}

/** De 0 à 1 entre `from` et `to`, en douceur ; `from` peut être le plus grand. */
export function smooth(t: number, from: number, to: number) {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
}
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Un tracé adouci qui passe par ces points, un point tous les `step` mètres environ. */
export function curve(points: readonly (readonly [number, number])[], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [p1, p2] = [points[i], points[i + 1]];
    // Au bout, on prolonge tout droit.
    const p0 = points[i - 1] ?? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]];
    const p3 = points[i + 2] ?? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]];
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const at = (a: number) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  const [x, z] = points[points.length - 1];
  out.push([x, z]);
  return out;
}

export interface Near {
  /** Distance au tracé, avec son côté : positif à gauche. */
  d: number;
  /** Mètres parcourus depuis le début. */
  along: number;
}
/** Tracé rangé par cases, pour savoir vite où l'on est par rapport à lui. */
export class Path {
  readonly points: [number, number][];
  readonly long: number[] = [0];
  private cells = new Map<number, number[]>();

  constructor(points: readonly (readonly [number, number])[], step: number, private reach: number) {
    this.points = curve(points, step);
    this.points.forEach(([x, z], i) => {
      if (!i) return;
      const [px, pz] = this.points[i - 1];
      this.long.push(this.long[i - 1] + Math.hypot(x - px, z - pz));
      const [i0, i1, j0, j1] = [Math.min(x, px) - reach, Math.max(x, px) + reach, Math.min(z, pz) - reach, Math.max(z, pz) + reach].map((v) => Math.floor(v / 32));
      for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
        const key = a * 4096 + b;
        const list = this.cells.get(key);
        if (list) list.push(i);
        else this.cells.set(key, [i]);
      }
    });
  }
  get length() {
    return this.long[this.long.length - 1];
  }

  /** Le point du tracé le plus proche, s'il est à portée. */
  near(x: number, z: number): Near | null {
    const list = this.cells.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32));
    if (!list) return null;
    let least = this.reach * this.reach;
    let [side, along] = [0, -1];
    for (const i of list) {
      // Des centaines de milliers de fois au chargement : pas de tableau en passant.
      const p = this.points[i - 1], q = this.points[i];
      const ax = p[0], az = p[1];
      const ux = q[0] - ax, uz = q[1] - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)));
      const dx = x - ax - ux * t, dz = z - az - uz * t;
      const d = dx * dx + dz * dz;
      if (d >= least) continue;
      least = d;
      side = ux * dz - uz * dx;
      along = this.long[i - 1] + (this.long[i] - this.long[i - 1]) * t;
    }
    return along < 0 ? null : { d: Math.sqrt(least) * (side < 0 ? -1 : 1), along };
  }
}
