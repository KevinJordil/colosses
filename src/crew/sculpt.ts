import * as THREE from 'three';
import { Half } from '../half';
import type { V3 } from '../parts';
import { seeded } from '../random';
import { trace, type Field } from './blend';
import { FAB } from './fabric';
import { THIN } from '../translucent';

// L'atelier où l'on taille les gens, leurs habits et leurs outils : toile à plis, cuir, tôle aux arêtes cassées, corde.
// Cotes en mètres. Chaque point garde sa couleur, sa matière, la lumière qu'il reçoit et son usure.

/** Loin de tout bord : pas d'arête à user. */
const FAR = 1000;

/** Couleur, matière (fabric.ts si négative, métal de machine sinon), rouille ou usure. */
export interface Stuff {
  c: string;
  f?: number;
  r?: number;
  /** Prend la couleur du joueur. */
  team?: boolean;
  /** Luit dans l'ombre. */
  lit?: boolean;
  /** Fil du bois : 0 le long de Z, 1 de Y, 2 de X. */
  w?: number;
  /** Tôlerie rivetée, comme dans parts.ts. */
  p?: number;
  /** Une toile mince, qui pend : le jour passe au travers. */
  thin?: boolean;
}
export const stuff = (c: string, f: number = FAB.toile, r = 0): Stuff => ({ c, f, r });

/** Un anneau d'une forme : centre, demi-largeur (x), demi-épaisseur (z), et carrure (2 : ovale, plus : carré). */
export type Ring = [y: number, rx: number, rz: number, cx?: number, cz?: number, square?: number];
/** Lumière d'un point ; puis, si l'on veut, une teinte, sa part, et l'usure. */
export type Shade = (p: V3, r: number, i: number) => number | [light: number, tint: THREE.Color, mix: number, wear?: number];

interface Lump {
  p: number[];
  n: number[];
  c: number[];
  s: number[];
  e: number[];
  t: number[];
}

/** La boîte d'une forme, et sa plus grande cote, en mètres. */
function span(p: number[]) {
  const [lo, hi] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
  for (let i = 0; i < p.length; i++) [lo[i % 3], hi[i % 3]] = [Math.min(lo[i % 3], p[i]), Math.max(hi[i % 3], p[i])];
  return [lo, hi];
}
function size(p: number[]) {
  const [lo, hi] = span(p);
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
}
/** Un travail à faire : d'un trait, ou par bouchées s'il est long. */
export type Task = () => void | Generator<void, void>;
/** Le mène au bout tout de suite. */
export function through(task: Task) {
  const long = task();
  if (long) while (!long.next().done);
}

/** Une forme finie : ses bornes, et pas une normale vide. Un triangle réduit à rien n'en a pas, et une seule suffit à brûler toute l'image. */
export function sound(geo: THREE.BufferGeometry) {
  if (Sculpt.tape) return Sculpt.later(() => void sound(geo)), geo;
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const n = geo.attributes.normal.array;
  for (let i = 0; i < n.length; i += 3) if (!(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2 > 0.1)) n[i] = n[i + 2] = 0, n[i + 1] = 1;
  return geo;
}
const hard = (m: Stuff) => (m.f ?? 0) > 0 || m.f === FAB.acier || m.f === FAB.laiton || m.f === FAB.verre;
const isCloth = (m: Stuff) => m.f === FAB.toile || m.f === FAB.laine || m.f === FAB.cuir;
const mixRing = (a: Ring, b: Ring, t: number): Ring => [0, 1, 2, 3, 4, 5].map((k) => {
  const d = k === 5 ? 2 : 0;
  return (a[k] ?? d) + ((b[k] ?? d) - (a[k] ?? d)) * t;
}) as unknown as Ring;

/** Des plis de toile lourde : des bourrelets ronds, des creux nets. De 0 (fond) à 1 (crête). */
export function plis(a: number, y: number, phase: number) {
  const warp = Math.sin(a * 2 + phase * 1.7) * 0.7 + Math.sin(y * 23 + phase) * 0.6;
  const one = Math.abs(Math.sin(a * 1.5 + y * 34 + warp + phase));
  const two = Math.abs(Math.sin(a * 2.5 - y * 47 + warp * 1.4 + phase * 2.1));
  const three = Math.abs(Math.sin(a * 0.5 + y * 71 + warp * 0.8 + phase * 0.6));
  return one * 0.45 + two * 0.33 + three * 0.22;
}

/** Assemble des formes en un seul morceau. */
export class Sculpt {
  /** Pour ceux qu'on voit de loin : moitié moins de côtés, et les petites pièces tombent. */
  static rough = false;
  /** Entre les deux : à dix pas, moins de facettes, sans les rivets ni les coutures. */
  static mid = false;
  /** Avec `mid` : pour l'équipage du bord, qu'on voit de plus loin encore. */
  static lean = false;
  /** Vu à un bras de distance : deux fois plus de facettes. */
  static close = false;
  /**
   * Quand on taille d'avance (ahead.ts), rien ne se fait : chaque coup de ciseau est noté ici, dans l'ordre, et donné plus tard.
   * Les formes rendues sont vides jusque-là.
   */
  static tape: Task[] | null = null;
  private lumps: Lump[] = [];
  private m = new THREE.Matrix4();
  private rng = seeded(7);

  /** Tout de suite, ou à la suite de ce qui est noté. */
  static later(task: Task) {
    if (!Sculpt.tape) return through(task);
    const { rough, mid, close, lean } = Sculpt;
    Sculpt.tape.push(() => {
      const was = [Sculpt.rough, Sculpt.mid, Sculpt.close, Sculpt.lean];
      [Sculpt.rough, Sculpt.mid, Sculpt.close, Sculpt.lean] = [rough, mid, close, lean];
      try {
        return task();
      } finally {
        [Sculpt.rough, Sculpt.mid, Sculpt.close, Sculpt.lean] = was;
      }
    });
  }
  /** Un coup de ciseau, là où l'on est. */
  private cut(task: Task) {
    const { m } = this;
    Sculpt.later(() => {
      const now = this.m;
      this.m = m;
      try {
        return task();
      } finally {
        this.m = now;
      }
    });
    return this;
  }

  /** Tout ce que dessine `draw` est déplacé d'autant. */
  at(pos: V3, rot: V3, draw: () => void, scale: V3 = [1, 1, 1]) {
    const before = this.m;
    this.m = before.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    draw();
    this.m = before;
    return this;
  }

  /** De quoi poser des points un à un dans une nouvelle forme de cette matière. */
  private pen(mat: Stuff, tone: number) {
    const lump: Lump = { p: [], n: [], c: [], s: [], e: [], t: [] };
    this.lumps.push(lump);
    const base = new THREE.Color(mat.c).multiplyScalar(0.9 + tone * 0.2);
    const normal = new THREE.Matrix3().getNormalMatrix(this.m);
    const [p, n, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
    const { m } = this;
    return (at: THREE.Vector3, to: THREE.Vector3, light: number, wear: number, edge?: readonly [number, number, number, number], tint?: THREE.Color, mix = 0) => {
      p.copy(at).applyMatrix4(m);
      n.copy(to).applyMatrix3(normal).normalize();
      c.copy(base);
      if (tint) c.lerp(tint, mix);
      lump.p.push(p.x, p.y, p.z);
      lump.n.push(n.x, n.y, n.z);
      lump.c.push(c.r, c.g, c.b);
      lump.s.push((mat.f ?? 0) - (mat.thin ? THIN : 0), wear, light, mat.w ?? mat.p ?? 0);
      if (edge) lump.e.push(edge[0], edge[1], edge[2], edge[3]);
      else lump.e.push(FAR / 2, FAR / 2, FAR, FAR);
      lump.t.push(mat.team ? 1 : mat.lit ? 2 : 0);
    };
  }

  /** Une grille de points fermée en rond. Une cassure nette du profil reste une arête. */
  grid(rows: V3[][] | (() => Generator<void, V3[][]>), mat: Stuff, shade?: Shade, edge?: [number, number]) {
    const tone = this.rng();
    return this.cut(() => this.knit(typeof rows === 'function' ? rows() : rows, mat, this.pen(mat, tone), this.m.determinant() < 0, shade, edge));
  }
  private *knit(from: V3[][] | Generator<void, V3[][]>, mat: Stuff, put: ReturnType<Sculpt['pen']>, flip: boolean, shade?: Shade, edge?: [number, number]): Generator<void, void> {
    const rows = Array.isArray(from) ? from : yield* from;
    const [R, S] = [rows.length, rows[0].length];
    const P = rows.map((row) => row.map((q) => new THREE.Vector3(...q)));
    const [a, b, b2] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    // Deux normales par point : pour la bande d'en dessous, et pour celle d'au-dessus.
    const under: THREE.Vector3[][] = [], over: THREE.Vector3[][] = [];
    const keen = hard(mat) ? 0.86 : isCloth(mat) ? 0.05 : 0.45;
    for (let r = 0; r < R; r++) {
      under.push([]), over.push([]);
      for (let i = 0; i < S; i++) {
        a.copy(P[r][(i + 1) % S]).sub(P[r][(i + S - 1) % S]);
        b.copy(P[r][i]).sub(P[Math.max(0, r - 1)][i]);
        b2.copy(P[Math.min(R - 1, r + 1)][i]).sub(P[r][i]);
        // Au centre d'un bouchon, tout le tour se touche : la normale est dans l'axe.
        const flat = a.lengthSq() < 1e-7;
        const up = (d: THREE.Vector3) => (flat || d.lengthSq() < 1e-16 ? null : new THREE.Vector3().crossVectors(a, d).normalize());
        const [n1, n2] = [up(b), up(b2)];
        const none = () => new THREE.Vector3(0, r ? 1 : -1, 0);
        if (!n1 || !n2) under[r].push(n1 ?? n2 ?? none()), over[r].push(n2 ?? n1 ?? none());
        else if (n1.dot(n2) < keen) under[r].push(n1), over[r].push(n2);
        else {
          const n = new THREE.Vector3().crossVectors(a, b.add(b2)).normalize();
          under[r].push(n), over[r].push(n);
        }
      }
    }
    for (const [r, from] of [[0, 1], [R - 1, R - 2]]) for (let i = 0; i < S; i++) {
      if (P[r][i].distanceToSquared(P[r][(i + 1) % S]) > 1e-7) continue;
      // Un bouchon plat : la normale de l'anneau voisin.
      const n = r ? over[from][i] : under[from][i];
      under[r][i].copy(n), over[r][i].copy(n);
    }
    if (R * S > 400) yield;
    const said = rows.map((row, r) => row.map((q, i) => shade?.(q, r, i) ?? 1));
    const e: [number, number, number, number] = [0, 0, 0, 0];
    const drop = (r: number, i: number, around: number, top: boolean) => {
      const j = i % S;
      const s = said[r][j];
      if (edge) e[0] = (around / S) * edge[0], e[1] = (r / (R - 1)) * edge[1], e[2] = -edge[0], e[3] = edge[1];
      const n = top ? under[r][j] : over[r][j];
      if (typeof s === 'number') put(P[r][j], n, s, mat.r ?? 0, edge && e);
      else put(P[r][j], n, s[0], s[3] ?? mat.r ?? 0, edge && e, s[1], s[2]);
    };
    for (let r = 0; r < R - 1; r++) for (let i = 0; i < S; i++) {
      const [q0, q1, q2, q3] = [[r, i], [r, i + 1], [r + 1, i + 1], [r + 1, i]] as const;
      // Au centre d'un bouchon, une moitié des triangles est réduite à rien.
      const [low, high] = [P[r][i].distanceToSquared(P[r][(i + 1) % S]) > 1e-8, P[r + 1][i].distanceToSquared(P[r + 1][(i + 1) % S]) > 1e-8];
      if (low) for (const [q, w] of flip ? [q0, q2, q1] : [q0, q1, q2]) drop(q, w, w, q > r);
      if (high) for (const [q, w] of flip ? [q0, q3, q2] : [q0, q2, q3]) drop(q, w, w, q > r);
      if ((r * S + i) % 200 === 199) yield;
    }
  }

  /** Une forme montée anneau par anneau le long de Y, bouchée aux deux bouts. `fold` : plis de la toile. */
  /** Pans du plus petit rond. Plus haut pour un verre de lunettes, qui doit rester rond même de loin. */
  round = 4.6;
  loft(rings: Ring[], mat: Stuff, sides = 12, fold = 0, shade?: Shade, open = false) {
    sides = Math.min(sides, Math.round(this.round + 110 * Math.max(...rings.map((q) => Math.min(q[1], q[2])))));
    const [phase, tone] = [this.rng() * 6, this.rng()];
    return this.cut(() => this.mount(rings, mat, sides, fold, phase, tone, shade, open));
  }
  private mount(rings: Ring[], mat: Stuff, sides: number, fold: number, phase: number, tone: number, shade: Shade | undefined, open: boolean) {
    if (Sculpt.rough) sides = Math.max(5, Math.ceil(sides * 0.5));
    else sides = Math.max(5, Math.round(sides * (Sculpt.close ? 2.4 : Sculpt.lean ? 0.68 : Sculpt.mid ? 0.85 : 1.6)));
    const soft = isCloth(mat);
    // Assez d'anneaux pour que les plis aient du relief.
    if (!Sculpt.rough && soft && fold > 0) {
      const step = Sculpt.close ? 0.009 : Sculpt.lean ? 0.07 : Sculpt.mid ? 0.045 : 0.02;
      const dense: Ring[] = [];
      for (let k = 1; k < rings.length; k++) {
        const [p, q] = [rings[k - 1], rings[k]];
        const n = Math.max(1, Math.round(Math.abs(q[0] - p[0]) / step));
        for (let j = 0; j < n; j++) dense.push(mixRing(p, q, j / n));
      }
      dense.push(rings[rings.length - 1]);
      // Un galon entre deux cotes : le profil s'arrondit au lieu de casser.
      rings = dense.map((r, k) => (k && k < dense.length - 1 && n3(dense[k - 1], r, dense[k + 1]) ? mixRing(r, mixRing(dense[k - 1], dense[k + 1], 0.5), 0.5) : r));
    }
    const end = (q: Ring): Ring => [q[0], 1e-5, 1e-5, q[3], q[4]];
    let full: Ring[] = open ? [...rings] : [end(rings[0]), ...rings, end(rings[rings.length - 1])];
    // Du haut vers le bas ou l'inverse : la surface regarde toujours dehors.
    if (full[0][0] > full[full.length - 1][0]) full.reverse();
    // Une arête de métal n'est jamais vive : elle est cassée, et c'est là que l'acier brille.
    const worn = new Set<number>();
    if (!Sculpt.rough && !Sculpt.mid && hard(mat)) {
      const out: Ring[] = [full[0]];
      for (let k = 1; k < full.length - 1; k++) {
        const [p, q, w] = [full[k - 1], full[k], full[k + 1]];
        const [l1, l2] = [Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(w[0] - q[0], w[1] - q[1])];
        const cos = ((q[0] - p[0]) * (w[0] - q[0]) + (q[1] - p[1]) * (w[1] - q[1])) / (l1 * l2 || 1);
        if (cos > 0.75 || !l1 || !l2) out.push(q);
        else {
          const cut = Math.min(Sculpt.close ? 0.0013 : 0.0022, l1 * 0.32, l2 * 0.32);
          // Deux anneaux de garde : l'usure s'arrête au bord, elle ne coule pas sur toute la pièce.
          if (l1 > cut * 5) out.push(mixRing(q, p, (cut * 2.2) / l1));
          worn.add(out.length).add(out.length + 1);
          out.push(mixRing(q, p, cut / l1), mixRing(q, w, cut / l2));
          if (l2 > cut * 5) out.push(mixRing(q, w, (cut * 2.2) / l2));
        }
      }
      out.push(full[full.length - 1]);
      full = out;
    }
    const deep: number[][] = [];
    const rows = full.map(([y, rx, rz, cx = 0, cz = 0, square = 2], r) => {
      deep.push([]);
      return Array.from({ length: sides }, (_, i): V3 => {
        const a = (-i / sides) * Math.PI * 2;
        const k = 2 / square;
        const bend = (q: number) => Math.sign(q) * Math.abs(q) ** k;
        let crease = 1;
        if (fold && r > 0 && r < full.length - 1) {
          if (Sculpt.rough) crease = r > 1 && r < full.length - 2 ? 1 + fold * Math.sin(a * 3 + r * 2.3 + phase) : 1;
          else {
            const h = plis(a, y, phase);
            crease = 1 + fold * 2.6 * (h - 0.62);
            deep[r][i] = Math.min(1, 0.46 + 0.8 * h);
          }
        }
        return [cx + bend(Math.cos(a)) * rx * crease, y, cz + bend(Math.sin(a)) * rz * crease];
      });
    });
    const rub = hard(mat) && (mat.f ?? 0) < 0;
    const said: Shade | undefined = deep.some((d) => d.length) || (rub && worn.size)
      ? (p, r, i) => {
          const s = shade?.(p, r, i) ?? 1;
          const k = deep[r][i] ?? 1;
          const wear = worn.has(r) && rub ? 0.62 : soft && k < 1 ? (mat.r ?? 0) + Math.max(0, k - 0.86) * 2.4 : undefined;
          return typeof s === 'number' ? [s * k, WHITE, 0, wear ?? mat.r ?? 0] : [s[0] * k, s[1], s[2], s[3] ?? wear];
        }
      : shade;
    // Les bouchons ont leur propre arête, nette.
    const girth = Math.PI * 2 * Math.max(...rings.map((q) => (q[1] + q[2]) / 2));
    return this.knit(rows, mat, this.pen(mat, tone), this.m.determinant() < 0, said, (mat.f ?? 0) > 0 || mat.f === FAB.corde ? [girth, Math.abs(rings[rings.length - 1][0] - rings[0][0])] : undefined);
  }

  /** Une petite pièce tournée, sans rien ajouter à ses anneaux : boulon, douille, impact. Il y en a des centaines. */
  turned(rings: [y: number, r: number][], mat: Stuff, sides = 6) {
    const rows = [...rings, [rings[rings.length - 1][0], 1e-5] as [number, number]].map(([y, r]) => Array.from({ length: sides }, (_, i): V3 => [Math.cos((-i / sides) * Math.PI * 2) * r, y, Math.sin((-i / sides) * Math.PI * 2) * r]));
    return this.grid(rows, mat);
  }

  /** Barre ronde entre deux points. */
  bar(a: V3, b: V3, r: number, mat: Stuff, r2 = r, sides = 8, light = 1, open = false) {
    const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const long = from.distanceTo(to);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).divideScalar(long)));
    return this.at(a, [e.x, e.y, e.z], () => this.loft([[0, r, r], [long, r2, r2]], mat, sides, 0, () => light, open));
  }

  /** Un tuyau, un doigt, une corde : le tracé s'arrondit entre les points. `closed` : un maillon. */
  run(points: V3[], r: number, mat: Stuff, sides = 7, light = 1, closed = false, most = 999) {
    if (Sculpt.rough && !closed) {
      for (let i = 1; i < points.length; i++) this.bar(points[i - 1], points[i], r, mat, r, sides, light, i > 1 && i < points.length - 1);
      return this;
    }
    const tone = this.rng();
    return this.cut(() => this.pull(points, r, mat, sides, light, closed, most, tone));
  }
  private pull(points: V3[], r: number, mat: Stuff, sides: number, light: number, closed: boolean, most: number, tone: number) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
    const long = curve.getLength();
    const steps = Math.min(most, Math.max(points.length * (Sculpt.mid ? 1 : 2), Math.min(points.length * (Sculpt.close ? 9 : Sculpt.mid ? 2 : 4), Math.round(long / (r * (Sculpt.close ? 0.9 : Sculpt.mid ? 3.4 : 1.8))))));
    const { tangents, normals, binormals } = curve.computeFrenetFrames(steps, closed);
    const around = Sculpt.mid ? Math.max(4, Math.round(sides * (Sculpt.lean ? 0.55 : 0.7))) : Math.max(sides, Math.round(sides * (Sculpt.close ? 1.8 : 1.15)));
    const put = this.pen(mat, tone);
    const flip = this.m.determinant() < 0;
    const girth = Math.PI * 2 * r;
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    const spots = Array.from({ length: steps + 1 }, (_, k) => curve.getPointAt(closed ? (k / steps) % 1 : k / steps));
    const edged = (mat.f ?? 0) > 0 || mat.f === FAB.corde;
    const vertex = (k: number, i: number) => {
      const w = closed ? k % steps : k;
      const a = (i / around) * Math.PI * 2;
      n.copy(normals[w]).multiplyScalar(Math.cos(a)).addScaledVector(binormals[w], Math.sin(a));
      p.copy(spots[k]).addScaledVector(n, r);
      put(p, n, light, mat.r ?? 0, edged ? [(i / around) * girth, (k / steps) * long, -girth, 99] : undefined);
    };
    for (let k = 0; k < steps; k++) for (let i = 0; i < around; i++) for (const [q, w] of flip ? [[k, i], [k + 1, i], [k + 1, i + 1], [k, i], [k + 1, i + 1], [k, i + 1]] : [[k, i], [k + 1, i + 1], [k + 1, i], [k, i], [k, i + 1], [k + 1, i + 1]]) vertex(q, w);
    if (!closed) for (const k of [0, steps]) for (let i = 0; i < around; i++) {
      const out = tangents[k].clone().multiplyScalar(k ? 1 : -1);
      const spot = (j: number) => p.copy(spots[k]).addScaledVector(normals[k], Math.cos((j / around) * Math.PI * 2) * r).addScaledVector(binormals[k], Math.sin((j / around) * Math.PI * 2) * r);
      const order = (k > 0) !== flip ? [i, i + 1] : [i + 1, i];
      put(spots[k], out, light, mat.r ?? 0);
      for (const j of order) put(spot(j), out, light, mat.r ?? 0);
    }
  }

  /** Une boîte. De près, ses arêtes sont cassées ; si elle est en cuir ou en toile, elle est rembourrée. */
  box(w: number, h: number, d: number, mat: Stuff, pos: V3, rot: V3 = [0, 0, 0], light = 1) {
    if (!Sculpt.rough && isCloth(mat) && Math.min(w, h, d) > 0.012) return this.at(pos, rot, () => {
      const b = Math.min(w, h, d) * 0.2;
      const [x, z] = [w / 2, d / 2];
      this.loft([[-h / 2, x - b, z - b, 0, 0, 5], [-h / 2 + b * 0.35, x - b * 0.3, z - b * 0.3, 0, 0, 5], [-h / 2 + b * 1.2, x, z, 0, 0, 5], [h / 2 - b * 1.2, x, z, 0, 0, 5], [h / 2 - b * 0.35, x - b * 0.3, z - b * 0.3, 0, 0, 5], [h / 2, x - b, z - b, 0, 0, 5]], mat, 12, 0, (p) => light * (0.72 + 0.28 * Math.min(1, (p[1] / h + 0.5) * 1.6)));
    });
    const tone = this.rng();
    return this.at(pos, rot, () => void this.cut(() => this.block(w, h, d, mat, light, tone)));
  }
  private block(w: number, h: number, d: number, mat: Stuff, light: number, tone: number) {
    const put = this.pen(mat, tone);
    const flip = this.m.determinant() < 0;
    const half = [w / 2, h / 2, d / 2];
    const least = Math.min(w, h, d);
    const cut = Sculpt.rough || Sculpt.mid ? 0 : Math.min(least * 0.22, Sculpt.close ? 0.0018 : 0.004);
    const rub = (mat.f ?? 0) < 0 ? 0.62 : mat.r ?? 0;
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    const sizes = [w, h, d];
    for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const turned = (s < 0) !== flip;
      n.set(0, 0, 0).setComponent(axis, s);
      const square = turned ? [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]] : [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
      for (const [a, b] of square) {
        p.setComponent(axis, s * half[axis]).setComponent(u, a * (half[u] - cut)).setComponent(v, b * (half[v] - cut));
        put(p, n, light, mat.r ?? 0, (mat.f ?? 0) > 0 ? [(a + 1) / 2 * sizes[u], (b + 1) / 2 * sizes[v], sizes[u], sizes[v]] : undefined);
      }
      if (!cut) continue;
      // Le chanfrein vers la face voisine, le long de `v`.
      for (const t of [-1, 1]) {
        n.set(0, 0, 0).setComponent(axis, s).setComponent(u, t);
        const spot = (near: boolean, b: number) => p.setComponent(axis, s * (half[axis] - (near ? 0 : cut))).setComponent(u, t * (half[u] - (near ? cut : 0))).setComponent(v, b * (half[v] - cut));
        const order: [boolean, number][] = [[true, -1], [false, -1], [false, 1], [true, -1], [false, 1], [true, 1]];
        const back = (s * t < 0) !== flip;
        for (let k = 0; k < 6; k += 3) for (const j of back ? [0, 2, 1] : [0, 1, 2]) put(spot(...order[k + j]), n, light, rub, (mat.f ?? 0) > 0 ? [0, 0, 1, 1] : undefined);
      }
    }
    if (cut) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      n.set(x, y, z);
      const corner = [[half[0], half[1] - cut, half[2] - cut], [half[0] - cut, half[1], half[2] - cut], [half[0] - cut, half[1] - cut, half[2]]];
      for (const k of (x * y * z < 0) !== flip ? [0, 2, 1] : [0, 1, 2]) put(p.set(x * corner[k][0], y * corner[k][1], z * corner[k][2]), n, light, rub, (mat.f ?? 0) > 0 ? [0, 0, 1, 1] : undefined);
    }
  }

  /** Une plaque découpée d'épaisseur `t` (le long de X) ; `points` : son contour en (y, z). `keen` : tranchant, l'arête est affûtée. */
  slab(points: [number, number][], t: number, mat: Stuff, keen = 0) {
    const tone = this.rng();
    return this.cut(() => this.plank(points, t, mat, keen, tone));
  }
  private plank(points: [number, number][], t: number, mat: Stuff, keen: number, tone: number) {
    let area = 0;
    points.forEach(([y, z], i) => {
      const [y2, z2] = points[(i + 1) % points.length];
      area += y * z2 - y2 * z;
    });
    const ring = area < 0 ? [...points].reverse() : points;
    const S = ring.length;
    const cut = Sculpt.rough || Sculpt.mid ? 0 : keen || Math.min(t * 0.24, Sculpt.close ? 0.0016 : 0.003);
    // Le contour rentré de `cut`, pour casser l'arête.
    const inner = ring.map(([y, z], i): [number, number] => {
      const [a, b] = [ring[(i + S - 1) % S], ring[(i + 1) % S]];
      const [u, v] = [[y - a[0], z - a[1]], [b[0] - y, b[1] - z]].map(([p, q]) => { const l = Math.hypot(p, q) || 1; return [p / l, q / l]; });
      const [ny, nz] = [-(u[1] + v[1]), u[0] + v[0]];
      const l = Math.hypot(ny, nz) || 1;
      const k = Math.min(2.2, 2 / Math.max(0.3, l));
      return [y + (ny / l) * cut * k, z + (nz / l) * cut * k];
    });
    const faces = THREE.ShapeUtils.triangulateShape(inner.map(([y, z]) => new THREE.Vector2(y, z)), []);
    const put = this.pen(mat, tone);
    const flip = this.m.determinant() < 0;
    const [p, n, q] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const metal = (mat.f ?? 0) > 0;
    const rub = metal ? mat.r ?? 0 : Math.min(0.62, (mat.r ?? 0) + 0.3);
    let [lo, hi] = [[1e9, 1e9], [-1e9, -1e9]];
    for (const [y, z] of ring) lo = [Math.min(lo[0], y), Math.min(lo[1], z)], hi = [Math.max(hi[0], y), Math.max(hi[1], z)];
    for (const s of [-1, 1]) {
      n.set(s, 0, 0);
      for (const f of faces) for (const k of (s < 0) !== flip ? [f[0], f[2], f[1]] : f) {
        const [y, z] = inner[k];
        put(p.set((s * t) / 2, y, z), n, 1, mat.r ?? 0, metal ? [y - lo[0], z - lo[1], hi[0] - lo[0], hi[1] - lo[1]] : undefined);
      }
    }
    const x0 = t / 2, x1 = keen ? 0 : t / 2 - cut;
    for (let i = 0; i < S; i++) {
      const j = (i + 1) % S;
      const [a, b, c, d] = [ring[i], ring[j], inner[i], inner[j]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [ny, nz] = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      const quad = (v: [number, [number, number]][], light: number, wear: number, corner: boolean) => {
        q.set(...([v[1][0] - v[0][0], v[1][1][0] - v[0][1][0], v[1][1][1] - v[0][1][1]] as V3));
        n.set(...([v[2][0] - v[0][0], v[2][1][0] - v[0][1][0], v[2][1][1] - v[0][1][1]] as V3));
        n.copy(q.cross(n)).normalize();
        const back = n.y * ny + n.z * nz < 0;
        if (back) n.negate();
        for (const k of back !== flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) put(p.set(v[k][0], v[k][1][0], v[k][1][1]), n, light, wear, metal ? (corner ? [0, 0, 1, 1] : [l / 2, t / 2, l, t]) : undefined);
      };
      if (cut) for (const s of [-1, 1]) quad([[s * x0, c], [s * x1, a], [s * x1, b], [s * x0, d]], 1, rub, true);
      if (!keen) quad([[-x1, a], [-x1, b], [x1, b], [x1, a]], 0.9, mat.r ?? 0, false);
    }
  }

  /** Une forme fondue d'un seul tenant (blend.ts). `others` : ce qui lui fait de l'ombre. */
  blob(field: Field, lo: V3, hi: V3, step: number, mat: Stuff, shade?: (p: V3, light: number, n: V3) => number | [number, THREE.Color, number, number?], others?: Field) {
    const tone = this.rng();
    return this.cut(() => this.melted(this.pen(mat, tone), this.m.determinant() < 0, trace(field, lo, hi, Sculpt.lean ? step * 2.6 : Sculpt.mid ? step * 1.75 : step, others), mat, shade));
  }
  /** C'est long : par bouchées. */
  private *melted(put: ReturnType<Sculpt['pen']>, flip: boolean, tracing: ReturnType<typeof trace>, mat: Stuff, shade?: (p: V3, light: number, n: V3) => number | [number, THREE.Color, number, number?]): Generator<void, void> {
    const { p, n, ao, tri } = yield* tracing;
    const [at, to] = [new THREE.Vector3(), new THREE.Vector3()];
    const said: (number | [number, THREE.Color, number, number?])[] = [];
    for (let i = 0; i < ao.length; i++) {
      said.push(shade?.([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], ao[i], [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]]) ?? ao[i]);
      if (i % 400 === 0) yield;
    }
    for (let k = 0; k < tri.length; k += 3) {
      for (const j of flip ? [k, k + 2, k + 1] : [k, k + 1, k + 2]) {
        const i = tri[j], s = said[i];
        at.fromArray(p, i * 3), to.fromArray(n, i * 3);
        if (typeof s === 'number') put(at, to, s, mat.r ?? 0);
        else put(at, to, s[0], s[3] ?? mat.r ?? 0, undefined, s[1], s[2]);
      }
      if (k % 1500 === 0) yield;
    }
  }

  /** Des points de couture le long d'un tracé. */
  stitch(points: V3[], mat: Stuff, step = 0.0075, r = 0.0009) {
    if (Sculpt.rough || Sculpt.mid) return this;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const n = Math.max(1, Math.round(curve.getLength() / step));
    for (let i = 0; i < n; i++) this.bar(curve.getPointAt((i + 0.15) / n).toArray() as V3, curve.getPointAt((i + 0.75) / n).toArray() as V3, r, mat, r, 5);
    return this;
  }

  /** Tout ce qui suit est épaissi : il faut le lire de loin. De près, les vraies proportions reviennent. */
  stout(x: number, y = x, z = x) {
    const k = Sculpt.rough ? 1 : 0.4;
    this.m = new THREE.Matrix4().makeScale(1 + (x - 1) * k, 1 + (y - 1) * k, 1 + (z - 1) * k);
    return this;
  }

  /**
   * Un objet du décor, en `cells` tronçons le long de Z : ce qui est derrière moi n'est pas dessiné. Dans chacun, les grosses formes d'abord :
   * de loin, dans les ombres et dans la passe de profondeur, on s'arrête avant les boulons.
   */
  mesh(material: THREE.Material, cells = 1) {
    const group = new THREE.Group();
    Sculpt.later(() => this.split(group, material, cells));
    return group;
  }
  private *split(group: THREE.Group, material: THREE.Material, cells: number): Generator<void, void> {
    const all = this.lumps.map((l) => { const [lo, hi] = span(l.p); return { l, mid: (lo[2] + hi[2]) / 2, big: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) }; });
    const [from, to] = all.reduce(([a, b], { mid }) => [Math.min(a, mid), Math.max(b, mid)], [1e9, -1e9]);
    for (let c = 0; c < cells; c++) {
      const lumps = all.filter(({ mid }) => Math.min(cells - 1, Math.floor(((mid - from) / (to - from || 1)) * cells)) === c).sort((a, b) => b.big - a.big);
      yield;
      if (lumps.length) group.add(yield* this.cell(lumps, material));
    }
  }
  private *cell(lumps: { l: Lump; big: number }[], material: THREE.Material): Generator<void, THREE.Mesh> {
    const ends: number[] = [];
    let total = 0;
    for (const { l } of lumps) ends.push((total += l.p.length / 3));
    /** Jusqu'où dessiner pour ne garder que ce qui dépasse `least` mètres. */
    const upTo = (least: number) => {
      let [a, b] = [0, lumps.length];
      while (a < b) { const m = (a + b) >> 1; if (lumps[m].big >= least) a = m + 1; else b = m; }
      return a ? ends[a - 1] : 0;
    };
    const geo = new THREE.BufferGeometry();
    yield* pour(geo, lumps.map(({ l }) => l));
    yield;
    sound(geo);
    const m = new THREE.Mesh(geo, material);
    const spot = new THREE.Vector3();
    const [inShadow, inDepth] = [upTo(0.38), upTo(0.8)];
    m.castShadow = m.receiveShadow = true;
    m.onBeforeShadow = () => geo.setDrawRange(0, inShadow);
    m.onAfterShadow = () => geo.setDrawRange(0, total);
    m.onBeforeRender = (_r, _s, camera, _g, seen) => {
      if (!seen.colorWrite) return geo.setDrawRange(0, inDepth);
      // Trois pixels : plus petit que ça, un boulon ne se voit pas.
      const far = geo.boundingBox!.distanceToPoint(m.worldToLocal(spot.copy(camera.position)));
      geo.setDrawRange(0, far < 3 ? total : upTo(far * 0.0042));
    };
    return m;
  }

  /** La forme finie. */
  done() {
    const geo = new THREE.BufferGeometry();
    // Vide jusqu'à ce qu'on l'ait taillée, mais avec tous ses tableaux : dessinée sans normales, three lui préparerait une autre matière, qui ne marche pas.
    for (const [name, size] of SLOTS) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(0), size));
    Sculpt.later(() => pour(geo, Sculpt.rough || Sculpt.mid ? this.lumps.filter((l) => size(l.p) > (Sculpt.mid ? 0.038 : 0.13)) : this.lumps));
    return geo;
  }
}
const SLOTS = [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4], ['aEdge', 4], ['aTint', 1]] as const;
/** Verse ces formes, bout à bout, dans les tableaux de `geo`. */
function* pour(geo: THREE.BufferGeometry, lumps: Lump[]): Generator<void, void> {
  const total = lumps.reduce((s, l) => s + l.p.length / 3, 0);
  const made = ([['position', 'p', 3], ['normal', 'n', 3], ['color', 'c', 3], ['aSurf', 's', 4], ['aEdge', 'e', 4], ['aTint', 't', 1]] as const).map(([name, k, size]) => [name, k, size, new (k === 'p' || k === 't' ? Float32Array : Half)(total * size)] as const);
  for (const [, k, , out] of made) {
    let at = 0, last = 0;
    for (const l of lumps) {
      out.set(l[k], at);
      if ((at += l[k].length) - last > 60000) last = at, yield;
    }
  }
  for (const [name, , size, out] of made) geo.setAttribute(name, new THREE.BufferAttribute(out, size));
  // Mesurée quand elle était encore vide : à refaire.
  if (geo.boundingSphere && geo.boundingSphere.radius <= 0) geo.boundingSphere = null;
  if (geo.boundingBox?.isEmpty()) geo.boundingBox = null;
  // De loin, loom.ts laisse tomber les plus petites formes.
  geo.userData.counts = lumps.map((l) => l.p.length / 3);
}
const WHITE = new THREE.Color(1, 1, 1);
/** Un anneau qui casse doucement entre ses voisins : on l'arrondit ; un ressaut voulu (ourlet, manchette) reste. */
function n3(a: Ring, b: Ring, c: Ring) {
  const [u, v] = [b[1] - a[1], c[1] - b[1]];
  return Math.abs(a[0] - b[0]) > 0.004 && Math.abs(c[0] - b[0]) > 0.004 && Math.abs(u - v) < 0.012;
}
