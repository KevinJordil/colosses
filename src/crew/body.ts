import * as THREE from 'three';
import { FINISH, type V3 } from '../parts';
import { seeded } from '../random';

// Les gens de la machine, taillés pour de vrai : adultes trapus, toile sale, cuir, fer. Cotes en mètres, pour un homme de `TALL`.
// Les mêmes morceaux servent à l'équipage du bord et au mécano qu'on embauche.

/** Loin de tout bord : pas d'arête à user. */
const FAR = 1000;

/** Couleur, finition (0 : toile, cuir, peau), rouille. */
export interface Stuff {
  c: string;
  f?: number;
  r?: number;
  /** Prend la couleur du joueur. */
  team?: boolean;
  /** Luit dans l'ombre. */
  lit?: boolean;
}
export const stuff = (c: string, f = 0, r = 0): Stuff => ({ c, f, r });
const SUIT = stuff('#3f4a50');
const SUIT2 = stuff('#5b4a34');
const SUIT3 = stuff('#4a4f3c');
const TROUSERS = stuff('#33302c');
const HIDE = stuff('#5a3a22');
const HIDE2 = stuff('#3a271a');
const BOOT = stuff('#1c1613');
const SOLE = stuff('#0f0d0c');
const GLOVE = stuff('#6d4a2c');
const SKIN = stuff('#7d5947');
const HAIR = stuff('#1f1813');
const RAG = stuff('#7a2f22');
const CANVAS = stuff('#8a7a5c');
const STEEL = stuff('#8d8f90', FINISH.cast, 0.3);
const BARE = stuff('#b9babb', FINISH.bare, 0.3);
const BLACK = stuff('#2b2c2e', FINISH.cast, 0.35);
const BRASS = stuff('#b8873a', FINISH.brass, 0.35);
const RED = stuff('#7e2a1c', FINISH.painted, 0.6);
const GREY = stuff('#7c8386', FINISH.zinc, 0.5);
const WOOD = stuff('#5c4026');
const GLASS = stuff('#0a100e', FINISH.painted, 0);
const TEAM: Stuff = { c: '#ffffff', team: true };

/** Un anneau d'une forme : centre, demi-largeur (x), demi-épaisseur (z), et carrure (2 : ovale, plus : carré). */
export type Ring = [y: number, rx: number, rz: number, cx?: number, cz?: number, square?: number];

interface Lump {
  p: number[];
  n: number[];
  c: number[];
  s: number[];
  e: number[];
  t: number[];
}

/** Plus grande cote d'une forme, en mètres. */
function size(p: number[]) {
  const [lo, hi] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
  for (let i = 0; i < p.length; i++) [lo[i % 3], hi[i % 3]] = [Math.min(lo[i % 3], p[i]), Math.max(hi[i % 3], p[i])];
  return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
}

/** Assemble des formes rondes et des boîtes en un seul morceau de corps. */
export class Sculpt {
  /** Pour ceux qu'on voit de loin : moitié moins de côtés, et les petites pièces tombent. */
  static rough = false;
  private lumps: Lump[] = [];
  private m = new THREE.Matrix4();
  private rng = seeded(7);

  /** Tout ce que dessine `draw` est déplacé d'autant. */
  at(pos: V3, rot: V3, draw: () => void, scale: V3 = [1, 1, 1]) {
    const before = this.m;
    this.m = before.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    draw();
    this.m = before;
    return this;
  }

  /** Une grille de points fermée en rond, normales lissées. `shade` : lumière et teinte de chaque point. */
  grid(rows: V3[][], mat: Stuff, shade?: (p: V3, r: number, i: number) => number | [number, THREE.Color, number], edge?: [number, number]) {
    const [R, S] = [rows.length, rows[0].length];
    const P = rows.map((row) => row.map((q) => new THREE.Vector3(...q)));
    const N = P.map((row, r) => row.map((_, i) => {
      const a = P[r][(i + 1) % S].clone().sub(P[r][(i + S - 1) % S]);
      const b = P[Math.min(R - 1, r + 1)][i].clone().sub(P[Math.max(0, r - 1)][i]);
      const n = a.cross(b);
      return n.lengthSq() < 1e-16 ? new THREE.Vector3(0, r ? 1 : -1, 0) : n.normalize();
    }));
    const lump: Lump = { p: [], n: [], c: [], s: [], e: [], t: [] };
    const base = new THREE.Color(mat.c).multiplyScalar(0.88 + this.rng() * 0.24);
    const flip = this.m.determinant() < 0;
    const normal = new THREE.Matrix3().getNormalMatrix(this.m);
    const put = (r: number, i: number, around: number) => {
      const p = P[r][i % S].clone(), n = N[r][i % S].clone();
      const said = shade?.(rows[r][i % S], r, i % S) ?? 1;
      const [light, tint, mix] = typeof said === 'number' ? [said, base, 0] : said;
      const c = base.clone().lerp(tint, mix);
      p.applyMatrix4(this.m);
      n.applyMatrix3(normal).normalize();
      lump.p.push(p.x, p.y, p.z);
      lump.n.push(n.x, n.y, n.z);
      lump.c.push(c.r, c.g, c.b);
      lump.s.push(mat.f ?? 0, mat.r ?? 0, light, 0);
      if (edge) lump.e.push((around / S) * edge[0], (r / (R - 1)) * edge[1], -edge[0], edge[1]);
      else lump.e.push(FAR / 2, FAR / 2, FAR, FAR);
      lump.t.push(mat.team ? 1 : mat.lit ? 2 : 0);
    };
    for (let r = 0; r < R - 1; r++) for (let i = 0; i < S; i++) {
      const [a, b, c, d]: [number, number][] = [[r, i], [r, i + 1], [r + 1, i + 1], [r + 1, i]];
      // Au centre d'un bouchon, une moitié des triangles est réduite à rien.
      const [low, high] = [P[r][i].distanceToSquared(P[r][(i + 1) % S]) > 1.2e-6, P[r + 1][i].distanceToSquared(P[r + 1][(i + 1) % S]) > 1.2e-6];
      if (low) for (const [q, w] of flip ? [a, c, b] : [a, b, c]) put(q, w, w);
      if (high) for (const [q, w] of flip ? [a, d, c] : [a, c, d]) put(q, w, w);
    }
    this.lumps.push(lump);
    return this;
  }

  /** Une forme montée anneau par anneau le long de Y, bouchée aux deux bouts. `fold` : plis de la toile. */
  loft(rings: Ring[], mat: Stuff, sides = 12, fold = 0, shade?: (p: V3, r: number, i: number) => number | [number, THREE.Color, number], open = false) {
    const phase = this.rng() * 6;
    sides = Math.min(sides, Math.round(4.6 + 110 * Math.max(...rings.map((q) => Math.min(q[1], q[2])))));
    if (Sculpt.rough) sides = Math.max(5, Math.ceil(sides * 0.5));
    const full: Ring[] = open ? [...rings] : [[rings[0][0], 0.0005, 0.0005, rings[0][3], rings[0][4]], ...rings, [rings[rings.length - 1][0], 0.0005, 0.0005, rings[rings.length - 1][3], rings[rings.length - 1][4]]];
    // Du haut vers le bas ou l'inverse : la surface regarde toujours dehors.
    if (full[0][0] > full[full.length - 1][0]) full.reverse();
    const rows = full.map(([y, rx, rz, cx = 0, cz = 0, square = 2], r) => Array.from({ length: sides }, (_, i): V3 => {
      const a = (-i / sides) * Math.PI * 2;
      const k = 2 / square;
      const soft = (q: number) => Math.sign(q) * Math.abs(q) ** k;
      const crease = fold && r > 1 && r < full.length - 2 ? 1 + fold * Math.sin(a * 3 + r * 2.3 + phase) + fold * 0.8 * Math.sin(r * 3.1 + a + phase) : 1;
      return [cx + soft(Math.cos(a)) * rx * crease, y, cz + soft(Math.sin(a)) * rz * crease];
    }));
    // Les bouchons ont leur propre arête, nette.
    const girth = Math.PI * 2 * Math.max(...rings.map((q) => (q[1] + q[2]) / 2));
    return this.grid(rows, mat, shade, mat.f ? [girth, Math.abs(rings[rings.length - 1][0] - rings[0][0])] : undefined);
  }

  /** Barre ronde entre deux points. */
  bar(a: V3, b: V3, r: number, mat: Stuff, r2 = r, sides = 8, light = 1, open = false) {
    const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const long = from.distanceTo(to);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).divideScalar(long)));
    return this.at(a, [e.x, e.y, e.z], () => this.loft([[0, r, r], [long, r2, r2]], mat, sides, 0, () => light, open));
  }

  /** Suite de barres : une lanière, un tuyau, un doigt. */
  run(points: V3[], r: number, mat: Stuff, sides = 7, light = 1) {
    for (let i = 1; i < points.length; i++) this.bar(points[i - 1], points[i], r, mat, r, sides, light, i > 1 && i < points.length - 1);
    return this;
  }

  box(w: number, h: number, d: number, mat: Stuff, pos: V3, rot: V3 = [0, 0, 0], light = 1) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const m = this.m.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...pos));
    const uv = g.getAttribute('uv');
    const flip = m.determinant() < 0;
    g.applyMatrix4(m);
    const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const c = new THREE.Color(mat.c).multiplyScalar(0.88 + this.rng() * 0.24);
    const lump: Lump = { p: [], n: [], c: [], s: [], e: [], t: [] };
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    for (let q = 0; q < p.count; q++) {
      const i = flip ? q - (q % 3) + [0, 2, 1][q % 3] : q;
      const [a, b] = faces[Math.floor(i / 6)];
      lump.p.push(p.getX(i), p.getY(i), p.getZ(i));
      lump.n.push(n.getX(i), n.getY(i), n.getZ(i));
      lump.c.push(c.r, c.g, c.b);
      lump.s.push(mat.f ?? 0, mat.r ?? 0, light, 0);
      if (mat.f) lump.e.push(uv.getX(i) * a, uv.getY(i) * b, a, b);
      else lump.e.push(FAR / 2, FAR / 2, FAR, FAR);
      lump.t.push(mat.team ? 1 : mat.lit ? 2 : 0);
    }
    this.lumps.push(lump);
    return this;
  }

  /** Tout ce qui suit est épaissi : il faut le lire de loin. */
  stout(x: number, y = x, z = x) {
    this.m.makeScale(x, y, z);
    return this;
  }

  done() {
    if (Sculpt.rough) this.lumps = this.lumps.filter((l) => size(l.p) > 0.13);
    const geo = new THREE.BufferGeometry();
    const join = (k: keyof Lump, size: number) => {
      const out = new Float32Array(this.lumps.reduce((s, l) => s + l[k].length, 0));
      let at = 0;
      for (const l of this.lumps) {
        out.set(l[k], at);
        at += l[k].length;
      }
      return new THREE.BufferAttribute(out, size);
    };
    geo.setAttribute('position', join('p', 3));
    geo.setAttribute('normal', join('n', 3));
    geo.setAttribute('color', join('c', 3));
    geo.setAttribute('aSurf', join('s', 4));
    geo.setAttribute('aEdge', join('e', 4));
    geo.setAttribute('aTint', join('t', 1));
    // De loin, loom.ts laisse tomber les plus petites formes.
    geo.userData.counts = this.lumps.map((l) => l.p.length / 3);
    return geo;
  }
}

// ------------------------------------------------------------ Le squelette

export const TALL = 1.74;
export const BONES = {
  /** Hanche au-dessus de la semelle, et de l'axe. */
  hip: 0.872, hipX: 0.118,
  thigh: 0.4, shin: 0.38, ankle: 0.112,
  /** De la hanche à la taille, puis à l'épaule et au cou. */
  waist: 0.1, shoulder: 0.385, shoulderX: 0.25, neck: 0.455,
  arm: 0.285, forearm: 0.255,
  /** Du poignet au creux du poing. */
  grip: 0.116,
} as const;

/** Les morceaux d'un homme, dans l'ordre des matrices de `figure.ts`. */
export const PARTS = ['pelvis', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'bootL', 'bootR', 'tool'] as const;
export type Part = (typeof PARTS)[number];
export const TOOLS = ['marteau', 'cle', 'chalumeau', 'burette', 'pelle'] as const;
export type Tool = (typeof TOOLS)[number];

/** De la suie en taches, plus sombre dans les creux. */
export const grime = (light = 1, amount = 0.5) => (p: V3) => {
  const n = Math.sin(p[0] * 61 + p[1] * 37) * Math.sin(p[2] * 53 - p[1] * 29) * 0.5 + 0.5;
  return light * (1 - amount * 0.45 * n);
};

/** Rayon du buste à cette hauteur : les lanières le suivent. */
export const CHEST: Ring[] = [[-0.03, 0.15, 0.108, 0, 0, 2.3], [0.06, 0.152, 0.112, 0, 0, 2.3], [0.16, 0.17, 0.122, 0, 0.004, 2.4], [0.26, 0.188, 0.132, 0, 0.008, 2.5], [0.34, 0.19, 0.128, 0, 0.002, 2.5], [0.405, 0.165, 0.108, 0, -0.006, 2.3], [0.445, 0.11, 0.085, 0, -0.008, 2.1], [0.475, 0.07, 0.068, 0, -0.004, 2]];
export function onChest(a: number, y: number, off: number): V3 {
  let i = 1;
  while (i < CHEST.length - 1 && CHEST[i][0] < y) i++;
  const [p, q] = [CHEST[i - 1], CHEST[i]];
  const t = THREE.MathUtils.clamp((y - p[0]) / (q[0] - p[0]), 0, 1);
  const mix = (n: 1 | 2 | 4 | 5) => (p[n] ?? 0) + ((q[n] ?? 0) - (p[n] ?? 0)) * t;
  const soft = (c: number) => Math.sign(c) * Math.abs(c) ** (2 / mix(5));
  return [soft(Math.sin(a)) * (mix(1) + off), y, soft(Math.cos(a)) * (mix(2) + off) + mix(4)];
}
/** Une lanière plate qui épouse le buste. */
export function strap(s: Sculpt, points: [angle: number, y: number][], wide: number, mat: Stuff) {
  const dense: [number, number][] = [];
  for (let i = 1; i < points.length; i++) for (let k = 0; k < 4; k++) dense.push([points[i - 1][0] + ((points[i][0] - points[i - 1][0]) * k) / 4, points[i - 1][1] + ((points[i][1] - points[i - 1][1]) * k) / 4]);
  dense.push(points[points.length - 1]);
  const c = dense.map(([a, y]) => new THREE.Vector3(...onChest(a, y, 0.006)));
  const rows = c.map((p, i) => {
    const along = c[Math.min(c.length - 1, i + 1)].clone().sub(c[Math.max(0, i - 1)]).normalize();
    const out = new THREE.Vector3(p.x, 0, p.z).normalize();
    const side = along.cross(out).normalize().multiplyScalar(wide / 2);
    const o = out.multiplyScalar(0.006);
    return [p.clone().add(side).add(o), p.clone().sub(side).add(o), p.clone().sub(side).sub(o), p.clone().add(side).sub(o)].map((q) => q.toArray() as V3);
  });
  s.grid(rows, mat);
}

function pelvis(kind: number) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  s.loft([[-0.1, 0.09, 0.085, 0, -0.005], [-0.06, 0.142, 0.108, 0, -0.006, 2.4], [0, 0.162, 0.118, 0, -0.006, 2.5], [0.06, 0.156, 0.112, 0, -0.002, 2.4], [0.12, 0.148, 0.106]], TROUSERS, 14, 0.012, grime(0.8));
  // Ceinture large, boucle, sacoches.
  s.loft([[0.055, 0.168, 0.124, 0, 0, 2.4], [0.1, 0.168, 0.124, 0, 0, 2.4]], HIDE2, 14);
  s.box(0.052, 0.042, 0.014, BRASS, [0.012, 0.078, 0.127]);
  s.box(0.05, 0.09, 0.085, HIDE, [0.178, 0.02, 0.02], [0, 0, 0.12]);
  s.box(0.054, 0.034, 0.09, HIDE2, [0.182, 0.058, 0.02], [0, 0, 0.12]);
  s.box(0.09, 0.08, 0.045, HIDE, [-0.075, 0.022, -0.135], [-0.1, 0.2, 0]);
  // Outils passés dans la ceinture, un chiffon qui pend.
  s.bar([-0.176, 0.1, -0.02], [-0.186, -0.13, -0.035], 0.009, STEEL, 0.009, 6);
  s.box(0.03, 0.026, 0.06, STEEL, [-0.175, 0.112, -0.02]);
  s.loft([[-0.12, 0.03, 0.008, 0.07, -0.118], [-0.04, 0.026, 0.012, 0.075, -0.128], [0.06, 0.012, 0.012, 0.07, -0.124]], kind === 1 ? RAG : CANVAS, 6, 0.06);
  if (kind === 0 || kind === 2) {
    // Bas du tablier de cuir : court, pour s'agenouiller.
    const rows = [0.09, 0.0, -0.09, -0.17].map((y, r) => Array.from({ length: 10 }, (_, i): V3 => {
      const back = i >= 5;
      const a = ((back ? 9 - i : i) / 4 - 0.5) * (1.75 - r * 0.12);
      const out = 0.13 + r * 0.008 - (back ? 0.01 : 0);
      return [Math.sin(a) * (out + 0.035), y - (back ? 0 : 0) + Math.sin(i * 2.1) * 0.004, Math.cos(a) * out];
    })).reverse();
    s.grid(rows, HIDE, grime(0.95, 0.8));
  }
  return s.done();
}

function torso(kind: number) {
  const s = new Sculpt().stout(1.14, 1, 1.26);
  const suit = [SUIT, SUIT2, SUIT3, SUIT][kind];
  s.loft(CHEST, suit, 16, 0.014, (p) => grime(p[1] < 0.05 ? 0.85 : 1)(p));
  // Cou.
  s.loft([[0.42, 0.058, 0.062, 0, 0.0], [0.5, 0.054, 0.058, 0, 0.012], [0.55, 0.055, 0.06, 0, 0.02]], SKIN, 10, 0, () => 0.62);
  if (kind === 0) {
    // Bavette du tablier, tenue par une lanière au cou.
    const rows = [-0.02, 0.08, 0.2, 0.31].map((y, r) => {
      const wide = 1.0 - r * 0.13;
      const line = Array.from({ length: 5 }, (_, i) => (i / 4 - 0.5) * 2 * wide);
      return [...line.map((a) => onChest(a, y, 0.02)), ...line.reverse().map((a) => onChest(a, y, 0.008))];
    });
    s.grid(rows, HIDE, grime(1, 0.8));
    for (const e of [-1, 1]) strap(s, [[e * 0.56, 0.3], [e * 0.75, 0.38], [e * 1.2, 0.445], [e * 2.4, 0.44], [e * 2.9, 0.3], [e * 2.4, 0.02]], 0.03, HIDE2);
    s.box(0.05, 0.045, 0.012, HIDE2, [0.04, 0.17, 0.153], [-0.05, 0.25, 0]);
    s.bar([0.045, 0.16, 0.162], [0.047, 0.235, 0.158], 0.006, STEEL, 0.006, 6);
  }
  if (kind === 1) {
    // Deux bouteilles dans le dos : le gaz et l'oxygène du chalumeau.
    for (const [x, m, h] of [[0.062, RED, 0.4], [-0.062, GREY, 0.36]] as const) {
      s.loft([[0, 0.052, 0.052, x, -0.185], [0.03, 0.058, 0.058, x, -0.185], [h - 0.05, 0.058, 0.058, x, -0.185], [h, 0.026, 0.026, x, -0.185], [h + 0.03, 0.018, 0.018, x, -0.185]], m, 12);
      s.loft([[h + 0.02, 0.016, 0.016, x, -0.185], [h + 0.062, 0.016, 0.016, x, -0.185]], BRASS, 8);
      s.bar([x - 0.024, h + 0.052, -0.185], [x + 0.024, h + 0.052, -0.185], 0.009, BRASS, 0.009, 6);
    }
    for (const y of [0.08, 0.28]) s.loft([[y, 0.126, 0.064, 0, -0.185, 3], [y + 0.022, 0.126, 0.064, 0, -0.185, 3]], HIDE2, 12);
    s.box(0.2, 0.34, 0.02, BLACK, [0, 0.19, -0.128]);
    for (const e of [-1, 1]) strap(s, [[e * 2.6, 0.3], [e * 2.2, 0.42], [e * 1.2, 0.442], [e * 0.6, 0.38], [e * 0.62, 0.24], [e * 1.1, 0.12], [e * 2.2, 0.06]], 0.036, HIDE2);
    // Le tuyau passe sur l'épaule droite et rejoint la ceinture.
    s.run([[-0.062, 0.4, -0.185], [-0.13, 0.42, -0.17], [-0.19, 0.3, -0.13], [-0.2, 0.14, -0.06], [-0.18, 0.02, 0.05]], 0.0085, RED, 6);
    s.loft([[0.43, 0.095, 0.085, 0, -0.002], [0.49, 0.088, 0.088, 0, 0.01]], suit, 12, 0.03);
  }
  if (kind === 2) {
    // Veste de cuir ouverte sur la toile, foulard serré.
    for (const e of [-1, 1]) {
      const rows = CHEST.slice(0, 7).map(([y]) => {
        const line = Array.from({ length: 6 }, (_, i) => e * (0.34 + (i / 5) * 1.35));
        const out = line.map((a) => onChest(a, y, 0.016)), back = line.map((a) => onChest(a, y, 0.003)).reverse();
        return e > 0 ? [...out, ...back] : [...out, ...back].reverse();
      });
      s.grid(rows, HIDE2, grime(1, 0.7));
    }
    strap(s, [[-2.4, 0.42], [-1.2, 0.44], [-0.5, 0.36], [0.4, 0.2], [1.3, 0.06], [2.4, 0.03]], 0.04, HIDE);
    s.loft([[0.425, 0.085, 0.082, 0, 0.002], [0.455, 0.1, 0.096, 0, 0.006], [0.49, 0.082, 0.086, 0, 0.014], [0.515, 0.066, 0.072, 0, 0.016]], RAG, 11, 0.06, grime(0.95));
    s.loft([[0.3, 0.02, 0.01, 0.03, 0.142], [0.38, 0.026, 0.014, 0.028, 0.128], [0.45, 0.018, 0.016, 0.02, 0.1]], RAG, 6, 0.08);
  }
  if (kind === 3) {
    // Bretelles, et une couverture roulée en travers du dos.
    for (const e of [-1, 1]) strap(s, [[e * 0.62, 0.0], [e * 0.55, 0.2], [e * 0.62, 0.37], [e * 1.2, 0.443], [e * 2.3, 0.42], [e * 2.75, 0.2], [e * 2.8, 0.0]], 0.032, HIDE);
    s.at([0, 0.2, -0.17], [0, 0, 1.25], () => {
      s.loft([[-0.2, 0.05, 0.05], [-0.19, 0.058, 0.058], [0.19, 0.058, 0.058], [0.2, 0.05, 0.05]], CANVAS, 10, 0.03, grime(1, 0.8));
      for (const y of [-0.11, 0.11]) s.loft([[y - 0.012, 0.063, 0.063], [y + 0.012, 0.063, 0.063]], HIDE2, 10);
    });
    s.loft([[0.43, 0.098, 0.088, 0, -0.002], [0.485, 0.085, 0.086, 0, 0.008]], suit, 12, 0.03);
  }
  // Brassard à la couleur du bord : cousu à l'épaule du torse, pour qu'on sache de quelle machine il est.
  s.box(0.052, 0.07, 0.006, TEAM, onChest(0.72, 0.3, kind === 2 ? 0.02 : 0.012), [0, 0.72, 0]);
  return s.done();
}

/** Une tête d'homme, creusée et bosselée à partir d'un œuf. Origine à la base du cou ; visage vers +Z. */
export function skull(s: Sculpt, old: number, hat: boolean) {
  if (Sculpt.rough) {
    // De loin : un œuf, une barbe sombre, un nez.
    s.loft([[0.035, 0.032, 0.036, 0, 0.055], [0.075, 0.06, 0.078, 0, 0.032], [0.13, 0.073, 0.092, 0, 0.02], [0.2, 0.072, 0.092, 0, 0.016], [0.24, 0.05, 0.066, 0, 0.012]], SKIN, 12, 0, (p) => (p[1] < 0.09 ? 0.5 : 0.95));
    s.box(0.026, 0.05, 0.03, SKIN, [0, 0.13, 0.115]);
    return;
  }
  const [R, S] = [18, 22];
  const g = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
  const rows: V3[][] = [];
  const dark = new THREE.Color('#2a1712'), red = new THREE.Color('#7a3a2c'), beard = new THREE.Color('#3b2a22'), soot = new THREE.Color('#1c1512');
  const tints: [number, THREE.Color, number][][] = [];
  for (let r = 0; r <= R; r++) {
    const t = r / R;
    // Du menton (0) au sommet (1).
    const y = 0.035 + 0.225 * (0.5 - 0.5 * Math.cos(Math.PI * t));
    const h = (y - 0.035) / 0.225;
    // Largeur et profondeur : mâchoire carrée, tempes, puis le crâne se referme.
    const wide = 0.074 * Math.min(1, Math.sqrt(Math.max(0, 1 - ((h - 0.56) / 0.56) ** 4)) * (0.84 + 0.18 * h));
    const deep = 0.092 * Math.sqrt(Math.max(0, 1 - Math.abs((h - 0.6) / 0.6) ** 3.2));
    // Sous un couvre-chef, le crâne se tasse : rien ne perce.
    const under = hat ? 1 - 0.14 * THREE.MathUtils.smoothstep(h, 0.72, 0.86) : 1;
    const row: V3[] = [];
    const tint: [number, THREE.Color, number][] = [];
    for (let i = 0; i < S; i++) {
      // Plus de points sur le visage que sur la nuque.
      const u = (i / S) * 2 - 1;
      const a = Math.PI * (u * 0.62 + 0.38 * u ** 3);
      const [sn, cs] = [Math.sin(a), Math.cos(a)];
      const soft = (q: number) => Math.sign(q) * Math.abs(q) ** 0.86;
      let x = soft(sn) * wide * under;
      let z = soft(cs) * deep * under + 0.018 + (h < 0.45 ? (cs < 0 ? (0.45 - h) * 0.09 : 0.004) : 0);
      const f = Math.max(0, cs);
      const face = f ** 0.7;
      const ax = Math.abs(a);
      let out = 0;
      out += 0.016 * g(h - 0.665, 0.045) * g(ax - 0.3, 0.42); // arcade
      out -= 0.019 * g(h - 0.575, 0.055) * g(ax - 0.42, 0.2); // orbite
      out += 0.01 * g(h - 0.47, 0.06) * g(ax - 0.68, 0.24); // pommette
      out -= 0.013 * g(h - 0.32, 0.09) * g(ax - 0.76, 0.22); // joue creuse
      out += 0.022 * g(h - 0.42, 0.055) * g(ax, 0.24) + 0.019 * g(h - 0.5, 0.09) * g(ax, 0.16); // nez
      out += 0.009 * g(h - 0.41, 0.03) * g(ax - 0.17, 0.08); // narines
      out += 0.006 * g(h - 0.285, 0.03) * g(ax, 0.3) + 0.006 * g(h - 0.215, 0.028) * g(ax, 0.26); // lèvres
      out -= 0.01 * g(h - 0.25, 0.018) * g(ax, 0.34); // bouche
      out += 0.018 * g(h - 0.1, 0.08) * g(ax, 0.36); // menton
      out += 0.014 * g(h - 0.16, 0.1) * g(ax - 1.1, 0.32); // angle de la mâchoire
      out -= 0.004 * g(h - 0.36, 0.07) * g(ax - 0.36, 0.09) * old; // ride
      x += sn * out * face;
      z += cs * out * face;
      row.push([x, y, z]);
      const light = 1 - 0.6 * g(h - 0.58, 0.05) * g(ax - 0.42, 0.22) - 0.6 * g(h - 0.25, 0.02) * g(ax, 0.32) - 0.5 * g(h - 0.385, 0.025) * g(ax, 0.2) - 0.3 * g(h - 0.32, 0.09) * g(ax - 0.76, 0.2) - (h < 0.08 ? 0.3 : 0);
      const stubble = 0.72 * g(h - 0.13, 0.17) * (ax < 1.35 ? 1 : ax < 1.7 ? 0.6 : 0.25);
      const eye = g(h - 0.575, 0.02) * g(ax - 0.42, 0.1);
      const blush = 0.35 * (g(h - 0.44, 0.06) * g(ax, 0.2) + g(h - 0.45, 0.06) * g(ax - 0.8, 0.2));
      const smear = 0.4 * g(Math.sin(a * 5 + h * 21 + old * 3), 0.45) * (h > 0.3 ? 1 : 0.3);
      tint.push(eye > 0.3 ? [light, dark, 0.8] : stubble > 0.1 ? [light, beard, stubble] : blush > 0.12 ? [light, red, blush] : [light, soot, smear]);
    }
    rows.push(row);
    tints.push(tint);
  }
  s.grid(rows, SKIN, (_p, r, i) => tints[r][i]);
  for (const e of [-1, 1]) {
    // Œil : un éclat sous l'arcade, paupière lourde. Oreille.
    s.loft([[0.1585, 0.004, 0.003, e * 0.031, 0.0865], [0.1625, 0.0105, 0.0055, e * 0.031, 0.0865], [0.167, 0.006, 0.004, e * 0.031, 0.0865]], stuff('#8d8073'), 8, 0, () => 0.55);
    s.box(0.0058, 0.0065, 0.002, stuff('#0d0a08'), [e * 0.0305, 0.163, 0.0922]);
    s.bar([e * 0.016, 0.1685, 0.0925], [e * 0.047, 0.166, 0.0835], 0.0058, SKIN, 0.005, 6, 0.55);
    s.bar([e * 0.012, 0.1805, 0.1085], [e * 0.052, 0.183, 0.093], 0.0068, HAIR, 0.0045, 6, 0.8);
    s.at([e * 0.075, 0.155, 0.01], [0.1, e * -0.35, e * -0.12], () => s.loft([[-0.024, 0.004, 0.007], [-0.01, 0.007, 0.011], [0.01, 0.009, 0.016], [0.022, 0.005, 0.01]], SKIN, 8, 0, () => 0.8));
  }
}

/** Calotte : ce qui couvre le crâne à partir d'une hauteur. */
export const dome = (y: number, k: number, front = 0): Ring[] => [[y, 0.077 * k, 0.096 * k, 0, 0.018 + front], [y + 0.035, 0.0785 * k, 0.098 * k, 0, 0.016], [y + 0.065, 0.07 * k, 0.088 * k, 0, 0.012], [y + 0.088, 0.048 * k, 0.062 * k, 0, 0.008], [y + 0.099, 0.018 * k, 0.024 * k, 0, 0.004]];

export function goggles(s: Sculpt, y: number, z: number, tilt: number) {
  s.at([0, y, z], [tilt, 0, 0], () => {
    for (const e of [-1, 1]) s.at([e * 0.034, 0, 0], [Math.PI / 2, 0, e * -0.22], () => {
      s.loft([[-0.022, 0.026, 0.023], [0.006, 0.026, 0.023]], HIDE2, 10);
      s.loft([[0.002, 0.0275, 0.0245], [0.012, 0.0275, 0.0245]], BRASS, 10);
      s.loft([[0.011, 0.0225, 0.0195], [0.0145, 0.02, 0.017]], GLASS, 10);
    });
    s.bar([-0.012, 0, 0.004], [0.012, 0, 0.004], 0.006, BRASS, 0.006, 6);
  });
}

function head(kind: number) {
  const s = new Sculpt().stout(1.2);
  skull(s, kind === 3 ? 1 : 0.4, true);
  if (kind === 0) {
    // Casquette de toile cirée, lunettes remontées dessus.
    s.loft([[0.196, 0.082, 0.101, 0, 0.018], [0.214, 0.084, 0.103, 0, 0.018]], HIDE2, 16);
    s.loft([[0.21, 0.084, 0.103, 0, 0.018], [0.235, 0.098, 0.115, 0, 0.012], [0.258, 0.094, 0.11, 0, 0.006], [0.274, 0.06, 0.075, 0, 0.002]], SUIT3, 14, 0.02, grime(1, 0.9));
    s.at([0, 0.2, 0.105], [0.32, 0, 0], () => s.loft([[-0.004, 0.066, 0.05, 0, 0.012, 2.6], [0.004, 0.066, 0.05, 0, 0.012, 2.6]], HIDE2, 14));
    goggles(s, 0.236, 0.118, -0.35);
    s.loft([[0.222, 0.0955, 0.1125, 0, 0.013], [0.24, 0.0985, 0.1155, 0, 0.012]], HIDE2, 16);
  }
  if (kind === 1) {
    // Masque de soudeur baissé : une plaque pliée, une fente de verre noir. On ne voit pas son visage.
    s.loft(dome(0.182, 1.05), HIDE2, 14, 0.01);
    s.loft([[0.196, 0.0865, 0.106, 0, 0.018], [0.222, 0.087, 0.107, 0, 0.017]], BLACK, 16);
    const rows = [0.0, 0.045, 0.1, 0.16, 0.205, 0.228].map((y, r) => {
      const wide = [0.052, 0.076, 0.09, 0.094, 0.09, 0.078][r], far = [0.128, 0.14, 0.147, 0.147, 0.139, 0.12][r];
      const line = Array.from({ length: 7 }, (_, i) => (i / 6 - 0.5) * 2);
      const point = (q: number, off: number): V3 => [q * (wide - off), y, 0.03 + (far - 0.03 - off) * (1 - Math.abs(q) ** 2.6)];
      return [...line.map((q) => point(q, 0)), ...line.reverse().map((q) => point(q, 0.006))];
    });
    s.grid(rows, BLACK, undefined, [0.4, 0.23]);
    s.box(0.112, 0.05, 0.016, STEEL, [0, 0.163, 0.147]);
    s.box(0.094, 0.032, 0.006, GLASS, [0, 0.163, 0.1545]);
    for (const e of [-1, 1]) {
      s.at([e * 0.09, 0.19, 0.03], [0, 0, Math.PI / 2], () => s.loft([[-0.012, 0.015, 0.015], [0.012, 0.015, 0.015]], BRASS, 10));
      for (const y of [0.06, 0.115]) s.box(0.012, 0.012, 0.006, STEEL, [e * 0.052, y, 0.128], [0, e * 0.9, 0]);
    }
  }
  if (kind === 2) {
    // Serre-tête de cuir à oreillettes, lunettes sur les yeux, menton mal rasé.
    s.loft(dome(0.178, 1.07), HIDE, 16, 0.008, grime(1, 0.8));
    for (const e of [-1, 1]) {
      s.at([e * 0.0785, 0.135, 0.008], [0, 0, e * 0.06], () => s.loft([[-0.06, 0.006, 0.018], [-0.03, 0.011, 0.032], [0.02, 0.013, 0.042], [0.05, 0.01, 0.048]], HIDE, 10));
      s.bar([e * 0.072, 0.082, 0.012], [e * 0.03, 0.036, 0.055], 0.006, HIDE2, 0.006, 6);
    }
    goggles(s, 0.165, 0.112, 0.02);
    s.loft([[0.157, 0.0865, 0.1, 0, 0.012], [0.175, 0.0865, 0.1, 0, 0.012]], HIDE2, 16);
  }
  if (kind === 3) {
    // Crâne ras, demi-masque à cartouches : celui qui travaille dans la fumée.
    s.loft(dome(0.187, 1.012), HAIR, 16, 0, () => 0.8);
    s.at([0, 0.088, 0.108], [Math.PI / 2 + 0.12, 0, 0], () => s.loft([[-0.03, 0.047, 0.046], [-0.006, 0.044, 0.041], [0.014, 0.032, 0.03], [0.024, 0.02, 0.018]], BOOT, 12));
    s.at([0, 0.082, 0.13], [Math.PI / 2 + 0.1, 0, 0], () => s.loft([[0, 0.017, 0.017], [0.012, 0.017, 0.017]], BRASS, 10));
    for (const e of [-1, 1]) {
      s.at([e * 0.05, 0.068, 0.112], [Math.PI / 2 + 0.2, 0, e * -0.75], () => {
        s.loft([[-0.006, 0.026, 0.026], [0.03, 0.026, 0.026]], GREY, 12);
        s.loft([[0.028, 0.02, 0.02], [0.034, 0.02, 0.02]], BLACK, 10);
      });
      s.run([[e * 0.044, 0.1, 0.1], [e * 0.079, 0.118, 0.04], [e * 0.066, 0.13, -0.04], [0, 0.132, -0.078]], 0.0055, HIDE2, 6);
    }
    s.loft([[0.196, 0.0785, 0.0985, 0, 0.018], [0.21, 0.0785, 0.0985, 0, 0.017]], RAG, 16, 0.02);
  }
  return s.done();
}

/** `e` : 1 à gauche, -1 à droite. */
function arm(kind: number, e: number) {
  const s = new Sculpt().stout(1.28, 1, 1.28);
  const cloth = [SUIT, SUIT2, HIDE2, SUIT][kind];
  s.loft([[0.055, 0.03, 0.035, -e * 0.012], [0.04, 0.062, 0.062, -e * 0.012], [0, 0.074, 0.074, 0], [-0.06, 0.068, 0.07], [-0.14, 0.057, 0.061, 0, -0.002], [-0.22, 0.052, 0.054], [-0.285, 0.05, 0.053], [-0.31, 0.036, 0.04]], cloth, 11, 0.03, grime());
  s.loft([[-0.165, 0.0625, 0.066, 0, -0.002], [-0.115, 0.0665, 0.07, 0, -0.002]], TEAM, 11, 0.01, grime(1, 0.8));
  return s.done();
}
function fore(kind: number) {
  const s = new Sculpt().stout(1.36, 1, 1.36);
  if (kind === 3) {
    // Manche retroussée, avant-bras nu et noirci.
    s.loft([[0.03, 0.036, 0.038], [0, 0.056, 0.058], [-0.05, 0.057, 0.058], [-0.066, 0.05, 0.05]], SUIT, 11, 0.03, grime());
    s.loft([[-0.04, 0.043, 0.046], [-0.1, 0.044, 0.047], [-0.17, 0.034, 0.038], [-0.24, 0.028, 0.032]], SKIN, 10, 0.01, grime(0.8, 1.1));
  } else s.loft([[0.03, 0.036, 0.038], [0, 0.051, 0.054], [-0.06, 0.05, 0.053], [-0.13, 0.043, 0.046], [-0.2, 0.038, 0.04]], [SUIT, SUIT2, HIDE2, SUIT][kind], 11, 0.03, grime());
  // Gant de cuir à manchette.
  s.loft([[-0.15, 0.052, 0.054], [-0.157, 0.053, 0.055], [-0.2, 0.043, 0.045], [-0.235, 0.034, 0.037], [-0.265, 0.03, 0.036]], GLOVE, 11, 0.015, grime(1, 0.9));
  s.loft([[-0.205, 0.0425, 0.0445], [-0.221, 0.039, 0.0415]], HIDE2, 11);
  return s.done();
}
/** Le poing fermé sur un manche qui file vers +Z. */
function hand(e: number) {
  const s = new Sculpt().stout(1.26);
  // La paume regarde le corps : vers +X à droite.
  s.at([0, 0, 0], [0, 0, 0], () => {
    s.loft([[0.01, 0.026, 0.03], [-0.02, 0.027, 0.036, -0.002], [-0.055, 0.021, 0.045, -0.01, 0.002, 2.6], [-0.085, 0.017, 0.046, -0.016, 0.002, 2.8], [-0.1, 0.01, 0.04, -0.018, 0.002, 2.6]], GLOVE, 11, 0.01, grime(1, 0.9));
    [-0.033, -0.011, 0.011, 0.032].forEach((z, i) => {
      const k = [0.92, 1, 1.02, 0.96][i], r = 0.0122;
      s.run([[-0.021, -0.086, z], [-0.019, -0.086 - 0.036 * k, z], [0.012, -0.086 - 0.041 * k, z], [0.024, -0.086, z + 0.002]], r, GLOVE, 5, 0.95);
      s.box(0.012, 0.017, 0.018, HIDE2, [-0.0265, -0.1, z], [0, 0, 0.1]);
    });
    s.run([[0.006, -0.03, 0.03], [0.026, -0.062, 0.05], [0.034, -0.094, 0.046], [0.02, -0.116, 0.036]], 0.0138, GLOVE, 6);
  }, [-e, 1, 1]);
  return s.done();
}
function thigh(e: number) {
  const s = new Sculpt().stout(1.38, 0.93, 1.34);
  s.loft([[0.07, 0.04, 0.05], [0.045, 0.082, 0.09], [-0.02, 0.092, 0.1], [-0.12, 0.09, 0.096], [-0.24, 0.079, 0.084], [-0.35, 0.068, 0.072, 0, 0.004], [-0.43, 0.064, 0.069, 0, 0.004], [-0.475, 0.044, 0.05]], TROUSERS, 12, 0.022, grime());
  if (e > 0) {
    s.box(0.03, 0.12, 0.075, CANVAS, [0.083, -0.2, 0.0], [0, 0, 0.09]);
    s.box(0.034, 0.03, 0.08, CANVAS, [0.087, -0.15, 0.0], [0, 0, 0.09]);
  } else s.loft([[-0.2, 0.087, 0.092], [-0.165, 0.09, 0.096]], HIDE2, 12);
  return s.done();
}
function shin() {
  const s = new Sculpt().stout(1.45, 0.905, 1.4);
  s.loft([[0.035, 0.045, 0.05], [0, 0.063, 0.069, 0, 0.004], [-0.06, 0.066, 0.073, 0, -0.004], [-0.14, 0.067, 0.076, 0, -0.012], [-0.2, 0.07, 0.074, 0, -0.01], [-0.225, 0.062, 0.066, 0, -0.006]], TROUSERS, 12, 0.028, grime(0.95));
  // Genouillère de cuir, puis la tige des bottes et ses sangles.
  s.loft([[0.055, 0.02, 0.012, 0, 0.066], [0.035, 0.044, 0.024, 0, 0.066], [-0.03, 0.05, 0.028, 0, 0.066], [-0.075, 0.034, 0.018, 0, 0.066]], HIDE, 10, 0, grime(1, 0.9));
  s.loft([[-0.2, 0.066, 0.072, 0, -0.008], [-0.215, 0.07, 0.076, 0, -0.008], [-0.3, 0.056, 0.063, 0, -0.004], [-0.38, 0.049, 0.057], [-0.44, 0.052, 0.06]], BOOT, 12, 0.02);
  for (const y of [-0.255, -0.34]) {
    s.loft([[y - 0.011, y < -0.3 ? 0.056 : 0.066, y < -0.3 ? 0.063 : 0.0715, 0, -0.004], [y + 0.011, y < -0.3 ? 0.057 : 0.0675, y < -0.3 ? 0.064 : 0.073, 0, -0.004]], HIDE2, 12);
    s.box(0.012, 0.024, 0.024, BRASS, [y < -0.3 ? 0.057 : 0.068, y, 0.008]);
  }
  return s.done();
}
/** Origine à la cheville ; la semelle est à `BONES.ankle` dessous. */
function boot() {
  const s = new Sculpt().stout(1.36, 1.12, 1.22);
  s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
    // Le long de Z : talon, cou-de-pied, bout ferré.
    s.loft([[-0.082, 0.03, 0.03, 0, 0.05], [-0.07, 0.044, 0.045, 0, 0.042], [-0.02, 0.048, 0.062, 0, 0.022], [0.04, 0.046, 0.05, 0, 0.036], [0.1, 0.051, 0.036, 0, 0.05], [0.15, 0.05, 0.03, 0, 0.056], [0.185, 0.038, 0.024, 0, 0.062], [0.2, 0.018, 0.014, 0, 0.066]], BOOT, 12, 0.008);
    s.loft([[0.125, 0.0535, 0.034, 0, 0.0535, 2.2], [0.16, 0.0515, 0.0315, 0, 0.0565, 2.2], [0.192, 0.036, 0.024, 0, 0.0625], [0.205, 0.016, 0.013, 0, 0.066]], BLACK, 12);
  });
  // Semelle à crans, talon.
  s.loft([[-0.1, 0.05, 0.14, 0, 0.062, 2.7], [-0.078, 0.054, 0.146, 0, 0.062, 2.7]], SOLE, 16);
  s.box(0.09, 0.02, 0.07, SOLE, [0, -0.088, -0.045]);
  return s.done();
}

/** Origine au creux du poing, manche vers +Z ; ce qui frappe regarde -Y. */
const TOOL: Record<Tool, () => THREE.BufferGeometry> = {
  marteau: () => {
    const s = new Sculpt();
    s.bar([0, 0, -0.13], [0, 0, 0.36], 0.0125, WOOD, 0.0115, 8);
    s.box(0.05, 0.12, 0.052, STEEL, [0, -0.012, 0.35]);
    s.at([0, -0.075, 0.35], [0, 0, 0], () => s.loft([[-0.022, 0.034, 0.034], [0.012, 0.031, 0.031]], BARE, 10));
    s.at([0, 0.066, 0.35], [0, 0, 0], () => s.loft([[-0.02, 0.026, 0.026], [0.03, 0.02, 0.012]], STEEL, 8));
    return s.done();
  },
  cle: () => {
    const s = new Sculpt();
    // Une clé à molette plus longue que son avant-bras.
    s.box(0.02, 0.042, 0.62, STEEL, [0, 0, 0.17]);
    s.box(0.024, 0.02, 0.4, BLACK, [0, 0, 0.14]);
    s.at([0, 0, -0.16], [0, 0, Math.PI / 2], () => s.loft([[-0.013, 0.036, 0.036], [0.013, 0.036, 0.036]], STEEL, 10));
    s.box(0.032, 0.1, 0.07, STEEL, [0, 0.008, 0.49]);
    s.box(0.03, 0.03, 0.085, BARE, [0, 0.043, 0.555], [0.12, 0, 0]);
    s.box(0.03, 0.028, 0.07, BARE, [0, -0.038, 0.55], [-0.05, 0, 0]);
    s.at([0, -0.026, 0.47], [Math.PI / 2, 0, 0], () => s.loft([[-0.016, 0.02, 0.02], [0.016, 0.02, 0.02]], BRASS, 9));
    return s.done();
  },
  chalumeau: () => {
    const s = new Sculpt();
    s.bar([0, 0, -0.09], [0, 0, 0.1], 0.0155, BRASS, 0.0155, 10);
    s.bar([0.008, 0.012, 0.09], [0.004, 0.014, 0.26], 0.0055, BRASS, 0.0055, 6);
    s.bar([-0.008, -0.004, 0.09], [-0.002, 0.004, 0.26], 0.0055, STEEL, 0.0055, 6);
    s.run([[0, 0.009, 0.25], [0, 0.006, 0.3], [0, -0.018, 0.34], [0, -0.05, 0.365]], 0.009, BRASS, 8);
    s.bar([0, -0.045, 0.36], [0, -0.082, 0.385], 0.0125, BARE, 0.007, 8);
    for (const x of [-1, 1]) s.at([x * 0.02, 0.0, 0.085], [0, 0, Math.PI / 2], () => s.loft([[-0.006, 0.016, 0.016], [0.006, 0.016, 0.016]], RED, 8));
    s.run([[0, 0, -0.08], [0, -0.03, -0.13], [0.01, -0.12, -0.17], [0.03, -0.2, -0.13]], 0.0085, RED, 6);
    return s.done();
  },
  burette: () => {
    const s = new Sculpt();
    // Le ventre de la burette pend devant le poing ; un long bec.
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.12, 0.05, 0.05, 0, 0.065], [-0.112, 0.055, 0.055, 0, 0.065], [-0.04, 0.052, 0.052, 0, 0.065], [0.01, 0.022, 0.022, 0, 0.065], [0.03, 0.014, 0.014, 0, 0.065]], BRASS, 13);
      s.run([[0, 0.02, 0.065], [0, 0.075, 0.12], [0, 0.1, 0.24], [0, 0.085, 0.36]], 0.0065, STEEL, 7);
      s.run([[0, -0.1, 0.014], [0, -0.09, -0.012], [0, 0, -0.008], [0, 0.012, 0.045]], 0.0075, BLACK, 7);
    });
    return s.done();
  },
  pelle: () => {
    const s = new Sculpt();
    s.at([0, 0, 0.32], [0, 0, 0], () => {
      s.bar([0, 0, -0.36], [0, 0, 0.5], 0.0145, WOOD, 0.0145, 8);
      s.bar([0, 0, 0.42], [0, -0.01, 0.6], 0.019, STEEL, 0.017, 8);
      s.at([0, -0.02, 0.7], [0.12, 0, 0], () => {
        s.box(0.21, 0.012, 0.25, STEEL, [0, 0, 0]);
        for (const x of [-1, 1]) s.box(0.012, 0.045, 0.22, STEEL, [x * 0.102, 0.02, -0.01]);
        s.box(0.21, 0.05, 0.012, STEEL, [0, 0.02, -0.12]);
      });
    });
    return s.done();
  },
};
/** Bout qui travaille, depuis le creux du poing, et sens où il appuie. */
export const TIP: Record<Tool, V3> = { marteau: [0, -0.097, 0.35], cle: [0, 0, 0.555], chalumeau: [0, -0.09, 0.39], burette: [0, -0.365, 0.083], pelle: [0, -0.04, 1.14] };

/** Quatre gaillards : le tôlier, le soudeur, le graisseur, celui des fumées. */
export const LOOKS = 4;
const made = new Map<string, THREE.BufferGeometry>();
const once = (name: string, make: () => THREE.BufferGeometry) => {
  const key = Sculpt.rough ? `${name}~` : name;
  return made.get(key) ?? made.set(key, make()).get(key)!;
};

/** La forme d'un morceau pour ce gaillard ; les mêmes servent partout. */
export function shape(part: Exclude<Part, 'tool'>, look: number): THREE.BufferGeometry {
  const e = part.endsWith('L') ? 1 : -1;
  switch (part) {
    case 'pelvis': return once(`pelvis${look}`, () => pelvis(look));
    case 'torso': return once(`torso${look}`, () => torso(look));
    case 'head': return once(`head${look}`, () => head(look));
    case 'armL': case 'armR': return once(`${part}${look}`, () => arm(look, e));
    case 'foreL': case 'foreR': return once(`fore${look}`, () => fore(look));
    case 'handL': case 'handR': return once(part, () => hand(e));
    case 'thighL': case 'thighR': return once(part, () => thigh(e));
    case 'shinL': case 'shinR': return once('shin', shin);
    default: return once('boot', boot);
  }
}
export const toolShape = (tool: Tool) => once(tool, TOOL[tool]);
