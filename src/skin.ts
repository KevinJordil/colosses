import * as THREE from 'three';
import type { Zone } from './pieces';
import type { V3 } from './parts';
import type { Rng } from './random';

type Face = 'top' | 'left' | 'right' | 'front' | 'back';
const FACES: Face[] = ['top', 'left', 'right', 'front', 'back'];
const YAW: Record<Face, number> = { top: 0, left: -Math.PI / 2, right: Math.PI / 2, front: 0, back: Math.PI };
const VOID = -1e6;
/** Rang de ce qui bouge tout seul : ça prend de la place, mais rien ne s'y soude. */
export const LOOSE = 255;

/** Une place trouvée : la pièce y regarde vers l'extérieur (+Z), ou vers le haut (+Y) sur un toit. */
export interface Berth {
  face: Face;
  at: V3;
  yaw: number;
  /** Encombrement au sol de la pièce, en mètres. */
  a: number;
  b: number;
  score: number;
  /** Rang du morceau de machine qui la porte ; 0 pour la caisse. */
  owner: number;
}

export interface Limits {
  /** Sous cette hauteur, les flancs appartiennent aux roues, chenilles et pattes. */
  low: number;
  /** Idem devant et derrière. */
  bow: number;
  /** Zones du toit à laisser libres : la trémie, le pied des grappins. */
  keep: { x: number; z: number; r: number }[];
  /** Rien ne dépasse derrière ni devant ces longueurs : une autre voiture tourne juste après. */
  tail?: number;
  nose?: number;
}

/**
 * Le relief d'une machine vu de cinq côtés, pièces soudées comprises. Il sert à trouver où en ajouter une,
 * quelle que soit la forme du corps : sur la tôle, à cheval sur une autre pièce, ou par-dessus.
 */
export class Skin {
  private n: number;
  private maps = new Map<Face, Float32Array>();
  /** Pour chaque case, qui porte cette tôle : la caisse, une moitié, une mâchoire… */
  private owners = new Map<Face, Uint8Array>();
  private berths: Berth[] = [];
  /** Ce que balaie ce qui bouge devant la tôle : roues, échelle à godets, crible. */
  private swept: Skin | null = null;
  /** Ce qui domine la caisse sans qu'on puisse s'y souder : voiles, flèches, mâts. */
  private rigging: Skin | null = null;
  /** Vrai tant qu'on refuse une place dans la course de ce qui bouge. */
  wary = true;

  constructor(private cell: number, private half: number, private limits: Limits) {
    this.n = Math.ceil((half * 2) / cell);
    for (const f of FACES) {
      this.maps.set(f, new Float32Array(this.n * this.n).fill(VOID));
      this.owners.set(f, new Uint8Array(this.n * this.n));
    }
  }

  /** Un double pour essayer une pièce sans y toucher ; rien ne s'y inscrit. */
  copy() {
    const twin = Object.create(this) as Skin;
    twin.berths = [...this.berths];
    twin.stamp = () => {};
    return twin;
  }

  get crowd() {
    return this.berths.length;
  }

  /** Ce qui doit rester libre sur le toit. */
  get kept() {
    return this.limits.keep;
  }

  /** Garde cet endroit du toit libre : quelque chose y est planté. */
  reserve(x: number, z: number, r: number) {
    this.limits.keep.push({ x, z, r });
  }

  /** Rien ne se soudera dans la course de cet objet, sauf s'il n'y a de place nulle part ailleurs. */
  sweep(object: THREE.Object3D) {
    object.updateMatrix();
    (this.swept ??= new Skin(this.cell, this.half, this.limits)).stamp(object, object.matrix);
  }

  /** Ajoute un objet au relief ; `matrix` le place dans le repère du corps, `owner` dit qui le porte. */
  stamp(object: THREE.Object3D, matrix: THREE.Matrix4, owner = 0) {
    const local = new THREE.Matrix4();
    const visit = (o: THREE.Object3D, m: THREE.Matrix4, who: number) => {
      if (o.userData.loose) who = LOOSE;
      if (o instanceof THREE.Mesh && o.geometry.hasAttribute('aSurf')) this.cover(o.geometry.getAttribute('position'), m, who);
      for (const child of o.children) {
        child.updateMatrix();
        visit(child, local.multiplyMatrices(m, child.matrix).clone(), who);
      }
    };
    visit(object, matrix, owner);
  }

  /** Chaque triangle est semé de points. Des centaines de milliers à chaque pièce soudée : tout est écrit à plat. */
  private cover(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, m: THREE.Matrix4, who: number) {
    const { n, cell } = this;
    const [top, right, left, front, back] = (['top', 'right', 'left', 'front', 'back'] as const).map((f) => this.maps.get(f)!);
    const [oTop, oRight, oLeft, oFront, oBack] = (['top', 'right', 'left', 'front', 'back'] as const).map((f) => this.owners.get(f)!);
    const half = n / 2;
    const fine = cell * 0.9;
    const { array } = p;
    const [m0, m1, m2, , m4, m5, m6, , m8, m9, m10, , m12, m13, m14] = m.elements;
    for (let i = 0; i < p.count * 3; i += 9) {
      const px = array[i], py = array[i + 1], pz = array[i + 2];
      const qx = array[i + 3], qy = array[i + 4], qz = array[i + 5];
      const rx = array[i + 6], ry = array[i + 7], rz = array[i + 8];
      const ax = m0 * px + m4 * py + m8 * pz + m12, ay = m1 * px + m5 * py + m9 * pz + m13, az = m2 * px + m6 * py + m10 * pz + m14;
      const ux = m0 * qx + m4 * qy + m8 * qz + m12 - ax, uy = m1 * qx + m5 * qy + m9 * qz + m13 - ay, uz = m2 * qx + m6 * qy + m10 * qz + m14 - az;
      const vx = m0 * rx + m4 * ry + m8 * rz + m12 - ax, vy = m1 * rx + m5 * ry + m9 * rz + m13 - ay, vz = m2 * rx + m6 * ry + m10 * rz + m14 - az;
      const wx = ux - vx, wy = uy - vy, wz = uz - vz;
      const long = Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz));
      const steps = Math.max(1, Math.ceil(long / fine));
      for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
        const s = u / steps, t = v / steps;
        const x = ax + ux * s + vx * t, y = ay + uy * s + vy * t, z = az + uz * s + vz * t;
        const i = Math.floor(x / cell + half), j = Math.floor(y / cell + half), k = Math.floor(z / cell + half);
        const inX = i >= 0 && i < n, inY = j >= 0 && j < n, inZ = k >= 0 && k < n;
        if (inX && inZ) {
          const q = k * n + i;
          if (y > top[q]) { top[q] = y; oTop[q] = who; }
        }
        if (inZ && inY) {
          const q = j * n + k;
          if (x > right[q]) { right[q] = x; oRight[q] = who; }
          if (-x > left[q]) { left[q] = -x; oLeft[q] = who; }
        }
        if (inX && inY) {
          const q = j * n + i;
          if (z > front[q]) { front[q] = z; oFront[q] = who; }
          if (-z > back[q]) { back[q] = -z; oBack[q] = who; }
        }
      }
    }
  }

  private index(u: number, v: number) {
    const [i, j] = [Math.floor(u / this.cell + this.n / 2), Math.floor(v / this.cell + this.n / 2)];
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }

  /** Hauteur de la surface à cet endroit, ou null dans le vide. Avec `owner`, seulement si c'est lui qui la porte. */
  height(face: Face, u: number, v: number, owner = -1) {
    const k = this.index(u, v);
    const h = k < 0 ? VOID : this.maps.get(face)![k];
    return h === VOID || (owner >= 0 && this.owners.get(face)![k] !== owner) ? null : h;
  }

  /** Le plus haut à cet endroit, ce qui bouge compris. */
  peak(x: number, z: number): number | null {
    let top = this.height('top', x, z);
    for (const o of [this.swept, this.rigging]) {
      const h = o?.height('top', x, z) ?? null;
      if (h !== null && (top === null || h > top)) top = h;
    }
    return top;
  }

  /** Un objet que rien ne doit heurter, mais où rien ne se soude. */
  overhang(object: THREE.Object3D, matrix: THREE.Matrix4) {
    (this.rigging ??= new Skin(this.cell, this.half, this.limits)).stamp(object, matrix);
  }

  /** Le point de tôle fixe le plus proche, vu de cette face, sur ce porteur si on le demande ; `flat` : au milieu d'un coin plat. */
  near(face: Face, u: number, v: number, reach: number, owner = -1, flat = false): { at: V3; owner: number } | null {
    const { cell, n } = this;
    const [map, owners] = [this.maps.get(face)!, this.owners.get(face)!];
    const [ci, cj] = [Math.floor(u / cell + n / 2), Math.floor(v / cell + n / 2)];
    const far = Math.ceil(reach / cell);
    let [least, best] = [Infinity, -1];
    for (let j = Math.max(1, cj - far); j <= Math.min(n - 2, cj + far); j++) for (let i = Math.max(1, ci - far); i <= Math.min(n - 2, ci + far); i++) {
      const k = j * n + i;
      if (map[k] === VOID || owners[k] === LOOSE || (owner >= 0 && owners[k] !== owner)) continue;
      let cost = Math.hypot(i - ci, j - cj);
      if (flat) for (const q of [-1, 1, -n, n, -n - 1, n + 1, n - 1, 1 - n]) cost += owners[k + q] !== owners[k] || map[k + q] === VOID ? 40 : (Math.abs(map[k + q] - map[k]) / cell) * 1.5;
      if (cost < least) [least, best] = [cost, k];
    }
    if (best < 0) return null;
    const spot = (k: number) => (k + 0.5 - n / 2) * cell;
    const [i, j] = [best % n, Math.floor(best / n)];
    return { at: this.point(face, i === ci ? u : spot(i), j === cj ? v : spot(j), map[best]), owner: owners[best] };
  }

  /** Le point de tôle le plus proche dans l'espace, toutes faces confondues, chez ce porteur. */
  closest(p: V3, reach: number, owner: number): V3 | null {
    const { n, cell } = this;
    const far = Math.ceil(reach / cell);
    let least = reach * reach;
    let best: V3 | null = null;
    for (const face of FACES) {
      const [map, owners] = [this.maps.get(face)!, this.owners.get(face)!];
      const [u, v] = face === 'top' ? [p[0], p[2]] : face === 'front' || face === 'back' ? [p[0], p[1]] : [p[2], p[1]];
      // Hauteur du point, vue de cette face.
      const deep = face === 'top' ? p[1] : face === 'front' ? p[2] : face === 'back' ? -p[2] : face === 'right' ? p[0] : -p[0];
      const [ci, cj] = [Math.floor(u / cell + n / 2), Math.floor(v / cell + n / 2)];
      for (let j = Math.max(0, cj - far); j <= Math.min(n - 1, cj + far); j++) for (let i = Math.max(0, ci - far); i <= Math.min(n - 1, ci + far); i++) {
        const k = j * n + i;
        if (map[k] === VOID || owners[k] !== owner) continue;
        const a = (i + 0.5 - n / 2) * cell, b = (j + 0.5 - n / 2) * cell;
        const d = (a - u) ** 2 + (b - v) ** 2 + (map[k] - deep) ** 2;
        if (d >= least) continue;
        least = d;
        best = this.point(face, a, b, map[k]);
      }
    }
    return best;
  }

  /** Le morceau fixe qui couvre le plus de toit dans ce rectangle. */
  widest(w: number, back: number, front: number) {
    const count = new Map<number, number>();
    const [map, owners] = [this.maps.get('top')!, this.owners.get('top')!];
    for (let x = -w; x <= w; x += this.cell) for (let z = back; z <= front; z += this.cell) {
      const k = this.index(x, z);
      if (k >= 0 && map[k] !== VOID && owners[k] !== LOOSE) count.set(owners[k], (count.get(owners[k]) ?? 0) + 1);
    }
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  }

  private point(face: Face, u: number, v: number, h: number): V3 {
    return face === 'top' ? [u, h, v] : face === 'right' ? [h, v, u] : face === 'left' ? [-h, v, u] : face === 'front' ? [u, v, h] : [u, v, -h];
  }

  /** Vrai si le point est pris dans la coque, vu de tous les côtés à la fois. */
  inside(x: number, y: number, z: number, margin: number) {
    const deep = (face: Face, u: number, v: number, h: number) => {
      const top = this.height(face, u, v);
      return top !== null && h < top - margin;
    };
    return deep('top', x, z, y) && deep('right', z, y, x) && deep('left', z, y, -x) && deep('front', x, y, z) && deep('back', x, y, -z);
  }

  private faces(zone: Zone): Face[] {
    if (zone === 'side') return ['left', 'right'];
    return zone === 'front' ? ['front'] : zone === 'back' ? ['back'] : ['top'];
  }

  /** La meilleure place pour une pièce de `a` sur `b`. Le hasard compte beaucoup : rien n'est jamais rangé. */
  seek(zone: Zone, a: number, b: number, rng: Rng): Berth | null {
    // Jamais à cheval sur deux morceaux qui s'écartent, ni sur ce qui tourne ; faute de mieux, un bord peut dépasser.
    // En dernier, seul le cœur de la pièce doit être posé : elle déborde, mais elle est tenue et elle existe.
    for (const [spill, core] of [[0, 1], [0.12, 1], [0.35, 1], [0.12, 0.6], [0.35, 0.4]]) {
      const berth = this.search(zone, a * core, b * core, rng, spill, core);
      if (!berth) continue;
      [berth.a, berth.b] = [a, b];
      return berth;
    }
    return null;
  }

  private search(zone: Zone, a: number, b: number, rng: Rng, spill: number, core: number): Berth | null {
    const { n, cell, limits } = this;
    const swept = this.wary ? this.swept : null;
    let best: Berth | null = null;
    for (const face of this.faces(zone)) {
      const [map, owners] = [this.maps.get(face)!, this.owners.get(face)!];
      const [hi, hj] = [Math.max(1, Math.round(a / cell / 2)), Math.max(1, Math.round(b / cell / 2))];
      const room = (hi * 2 + 1) * (hj * 2 + 1) * spill;
      let [floor, roof] = [Infinity, -Infinity];
      for (const h of map) if (h !== VOID) [floor, roof] = [Math.min(floor, h), Math.max(roof, h)];
      const area = (hi * 2 + 1) * (hj * 2 + 1);
      const least = face === 'top' ? 0.4 : 0.22;
      const extra = (zone === 'mast' ? 1.1 : face === 'top' ? 0.15 : 0) + (face === 'left' ? 0.18 : 0) + 1e-6;
      // Combien de cases de tôle, et de tôle qui tourne, entre le coin et ici : une addition remplace des centaines de lectures.
      const full = new Int32Array((n + 1) * (n + 1)), loose = new Int32Array((n + 1) * (n + 1));
      for (let j = 0; j < n; j++) for (let i = 0, a0 = 0, b0 = 0; i < n; i++) {
        const k = j * n + i;
        if (map[k] !== VOID) (a0++, owners[k] === LOOSE && b0++);
        const q = (j + 1) * (n + 1) + i + 1;
        full[q] = full[q - n - 1] + a0;
        loose[q] = loose[q - n - 1] + b0;
      }
      const within = (t: Int32Array, i: number, j: number) => {
        const lo = (j - hj) * (n + 1), up = (j + hj + 1) * (n + 1), l = i - hi, r = i + hi + 1;
        return t[up + r] - t[up + l] - t[lo + r] + t[lo + l];
      };
      // La pièce entière doit rester hors de la course, même quand seul son cœur est posé.
      const course = swept?.maps.get(face);
      const [wi, wj] = [Math.round(a / core / cell / 2), Math.round(b / core / cell / 2)];
      const caught = (i: number, j: number) => {
        if (!course) return false;
        for (let y = Math.max(0, j - wj); y <= Math.min(n - 1, j + wj); y++) for (let x = Math.max(0, i - wi); x <= Math.min(n - 1, i + wi); x++) {
          const k = y * n + x;
          if (course[k] !== VOID && course[k] > map[k]) return true;
        }
        return false;
      };
      for (let j = hj; j < n - hj; j++) for (let i = hi; i < n - hi; i++) {
        const luck = rng();
        if (face === 'top' && map[j * n + i] === VOID) continue;
        const [u, v] = [(i + 0.5 - n / 2) * cell, (j + 0.5 - n / 2) * cell];
        if (face !== 'top' && v - b / 2 < (face === 'left' || face === 'right' ? limits.low : limits.bow)) continue;
        if (face !== 'front' && face !== 'back') {
          const [z, reach] = face === 'top' ? [v, b / 2] : [u, a / 2];
          if (z - reach < (limits.tail ?? -Infinity) || z + reach > (limits.nose ?? Infinity)) continue;
        }
        if (face === 'top' && limits.keep.some((k) => Math.abs(k.x - u) < k.r + a / 2 && Math.abs(k.z - v) < k.r + b / 2)) continue;
        // D'abord ce qui se sait sans regarder case par case : trop de vide, trop de roues, ou battu d'avance.
        const there = within(full, i, j);
        if (there / area < least || within(loose, i, j) > there * spill) continue;
        if (best && (there / area) * 1.6 + luck * 0.55 + extra <= best.score) continue;
        if (caught(i, j)) continue;
        let [hits, sum, max, all, owner, alien] = [0, 0, VOID, 0, -1, 0];
        // Dès qu'il y a trop de tôle d'un autre morceau, inutile d'aller au bout.
        for (let y = -hj; y <= hj && alien <= room; y++) for (let x = -hi; x <= hi; x++) {
          const k = (j + y) * n + i + x;
          const h = map[k];
          all++;
          if (h === VOID) continue;
          if (owners[k] === LOOSE) alien++;
          else if (owner < 0) owner = owners[k];
          else if (owners[k] !== owner) alien++;
          hits++;
          sum += h;
          if (h > max) max = h;
        }
        const cover = hits / all;
        if (owner < 0 || alien > hits * spill) continue;
        if (cover < least) continue;
        const mean = sum / hits;
        const high = (mean - floor) / Math.max(0.1, roof - floor);
        const crowd = this.berths.reduce((s, o) => s + (o.face === face ? Math.max(0, 1 - Math.hypot(o.at[0] - (face === 'top' || face === 'front' || face === 'back' ? u : o.at[0]), face === 'top' ? o.at[2] - v : face === 'left' || face === 'right' ? o.at[2] - u : o.at[1] - v) / ((a + o.a) * 0.75)) : 0), 0);
        const score = cover * 1.6 - ((max - mean) / (a + b)) * 2.6 - crowd * 0.7 + luck * 0.55 + (zone === 'mast' ? high * 1.1 : face === 'top' ? high * 0.15 : 0) + (face === 'left' ? 0.18 : 0) - (face === 'top' ? 0 : high < 0.45 ? 0.8 : 0);
        if (best && score <= best.score) continue;
        // Juste à côté d'un morceau qui bouge autrement, la pièce le raclerait : ailleurs, c'est mieux.
        const scrape = this.verge(map, owners, i, j, hi, hj, owner) * 3;
        if (best && score - scrape <= best.score) continue;
        const h = mean + (max - mean) * 0.55;
        best = { face, at: this.point(face, u, v, h), yaw: YAW[face], a, b, score: score - scrape, owner };
      }
    }
    if (best) this.berths.push(best);
    return best;
  }

  /** Part du pourtour qui appartient à un morceau qui bouge autrement. */
  private verge(map: Float32Array, owners: Uint8Array, i: number, j: number, hi: number, hj: number, owner: number) {
    const { n } = this;
    let [alien, all] = [0, 0];
    for (const d of [1, 3]) {
      const [x, y] = [hi + d, hj + d];
      const look = (dx: number, dy: number) => {
        const [p, q] = [i + dx, j + dy];
        all++;
        if (p < 0 || q < 0 || p >= n || q >= n) return;
        const k = q * n + p;
        if (map[k] !== VOID && owners[k] !== owner) alien++;
      };
      for (let t = -x; t <= x; t++) look(t, -y), look(t, y);
      for (let t = -y; t <= y; t++) look(-x, t), look(x, t);
    }
    return alien / all;
  }

  /** Pied du siège, au plus près du milieu du toit, et hauteur au-dessus de presque tout (mâts mis à part). */
  perch(w: number, l: number, arms: { x: number; z: number }[] = [], room = 0) {
    const heights: number[] = [];
    for (let x = -w / 2; x <= w / 2; x += this.cell) for (let z = -l / 2; z <= l / 2; z += this.cell) {
      const h = this.height('top', x, z);
      if (h !== null) heights.push(h);
    }
    heights.sort((a, b) => a - b);
    // Pas dans la trémie, ni au pied d'un grappin.
    const busy = (x: number, z: number) => this.limits.keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + 0.6);
    // Ni contre un volant ou un autre engrenage qui tourne.
    const whirl = (x: number, z: number) => {
      for (const reach of [3, 6]) for (let a = 0; a < 6.2; a += 0.8) {
        const k = this.index(x + Math.sin(a) * reach * this.cell, z + Math.cos(a) * reach * this.cell);
        if (k >= 0 && this.maps.get('top')![k] !== VOID && this.owners.get('top')![k] === LOOSE) return true;
      }
      return false;
    };
    let best: { at: V3; owner: number } | null = null;
    let least = Infinity;
    for (let x = -0.3; x <= 0.3; x += 0.1) for (let z = -0.36; z <= 0.3; z += 0.06) {
      const spot = this.near('top', x * w, z * l, 0.2 * w, -1, true);
      if (!spot) continue;
      const far = Math.hypot(spot.at[0] * 1.4, spot.at[2] + l * 0.12) + (busy(spot.at[0], spot.at[2]) ? 1e3 : 0) + (whirl(spot.at[0], spot.at[2]) ? 1e2 : 0)
        // Et à l'écart des bras, qui doivent pouvoir tourner.
        + arms.reduce((sum, a) => sum + 3 * Math.max(0, room - Math.hypot(a.x - spot.at[0], a.z - spot.at[2])), 0);
      if (far < least) [best, least] = [spot, far];
    }
    return best && { foot: best.at, owner: best.owner, high: heights[Math.floor(heights.length * 0.97)] };
  }

  /** Une pièce déjà posée au hasard, pour y tirer un câble. */
  neighbour(from: Berth, rng: Rng): Berth | null {
    const others = this.berths.filter((o) => o !== from && o.owner === from.owner && Math.hypot(o.at[0] - from.at[0], o.at[1] - from.at[1], o.at[2] - from.at[2]) < (from.a + o.a) * 3);
    return others.length ? others[Math.floor(rng() * others.length)] : null;
  }
}
