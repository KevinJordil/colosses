import * as THREE from 'three';
import { FINISH, type Stuff } from './matter';
import { type V3 } from '../parts';
import type { Rng } from '../random';

/**
 * Ce que devient un morceau quand le bâtiment souffre.
 * mur : se décroche du côté rongé. plancher : pend, puis tombe. toit : posé dessus, part tôt. socle : ne tombe qu'à la fin. sol : ne bouge jamais.
 */
export type Role = 'mur' | 'plancher' | 'toit' | 'socle' | 'sol';

/** Un morceau rigide : une matrice, et de quoi le faire tomber juste. */
export interface Bit {
  role: Role;
  /** Le morceau qui le porte ; s'il part, celui-ci part avec. */
  host: number;
  lo: THREE.Vector3;
  hi: THREE.Vector3;
  mid: THREE.Vector3;
  half: THREE.Vector3;
  /** Vers l'extérieur, pour un mur. */
  out: [number, number] | null;
}

const p = new THREE.Vector3();
const n = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();

const FACES: { n: V3; u: V3; v: V3 }[] = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
/** Faces cachées qu'on ne dessine pas : x X (moins, plus), y Y, z Z. */
const LETTERS = 'XxYyZz';

export const place = (x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z);

/** Un bâtiment en construction : des formes, rangées par morceaux, dans une seule géométrie. */
export class Mason {
  readonly bits: Bit[] = [];
  protected pos: number[] = [];
  /** Quatre nombres par sommet, déjà dans leur forme finale : des centaines de milliers de sommets au chargement. */
  private room = 1024;
  protected nor = new Int8Array(this.room * 4);
  protected tint = new Uint8Array(this.room * 4);
  protected kind = new Uint8Array(this.room * 4);
  protected face = new Float32Array(this.room * 4);
  protected bone = new Uint16Array(this.room * 4);
  protected index: number[] = [];
  protected frame = new THREE.Matrix4();
  /** Mètres par unité de dessin, pour que le grain garde sa vraie taille sur un modèle agrandi. */
  protected unit = 1;
  private bit = 0;
  private count = 0;
  private colors = new Map<string, V3>();

  constructor(readonly rng: Rng) {}

  private grow() {
    this.room *= 2;
    const wider = <T extends Int8Array | Uint8Array | Uint16Array | Float32Array>(from: T): T => {
      const to = new (from.constructor as new (n: number) => T)(this.room * 4);
      to.set(from);
      return to;
    };
    this.nor = wider(this.nor);
    this.tint = wider(this.tint);
    this.kind = wider(this.kind);
    this.face = wider(this.face);
    this.bone = wider(this.bone);
  }

  /** Nombre de sommets posés. */
  get size() {
    return this.count;
  }

  /** Tout ce qui est dessiné ici ne fait qu'un. Renvoie son numéro. */
  piece(role: Role, draw: (id: number) => void, host = -1, out: [number, number] | null = null) {
    const before = this.bit;
    const id = (this.bit = this.bits.length);
    this.bits.push({ role, host, out, lo: new THREE.Vector3(Infinity, Infinity, Infinity), hi: new THREE.Vector3(-Infinity, -Infinity, -Infinity), mid: new THREE.Vector3(), half: new THREE.Vector3() });
    if (out) {
      const [x, z] = out;
      n.set(x, 0, z).transformDirection(this.frame);
      this.bits[id].out = [n.x, n.z];
    }
    draw(id);
    this.bit = before;
    return id;
  }

  /** Ajoute à un morceau déjà dessiné : il tombera avec lui. */
  onto(id: number, draw: () => void) {
    const before = this.bit;
    this.bit = id;
    draw();
    this.bit = before;
  }
  /** Les triangles posés jusqu'ici : trois sommets de suite dans `index`, le morceau de chaque sommet dans `bone`. */
  get made() {
    return { pos: this.pos, index: this.index, bone: this.bone };
  }

  at(matrix: THREE.Matrix4, draw: () => void) {
    const before = this.frame;
    this.frame = before.clone().multiply(matrix);
    draw();
    this.frame = before;
  }

  /** Tout ce qui est dessiné ici est `k` fois plus grand. */
  scaled(k: number, draw: () => void) {
    const before = this.unit;
    this.unit *= k;
    this.at(new THREE.Matrix4().makeScale(k, k, k), draw);
    this.unit = before;
  }

  protected paint(m: Stuff): [V3, number[]] {
    let c = this.colors.get(m.c);
    if (!c) {
      // Racine carrée : les teintes sombres gardent de la finesse sur un octet.
      const { r, g, b } = new THREE.Color(m.c);
      this.colors.set(m.c, (c = [Math.sqrt(r) * 255, Math.sqrt(g) * 255, Math.sqrt(b) * 255]));
    }
    const luck = this.rng();
    const wear = Math.min(1, Math.max(0, m.wear + (this.rng() - 0.5) * 0.16));
    return [c, [FINISH[m.f], wear * 255, luck * 255, (m.k ?? 0) * 255]];
  }

  protected vertex(x: V3 | THREE.Vector3, normal: THREE.Vector3, c: V3, k: number[], u: number, v: number, w: number, h: number) {
    if (x instanceof THREE.Vector3) p.copy(x);
    else p.set(x[0], x[1], x[2]);
    p.applyMatrix4(this.frame);
    this.pos.push(p.x, p.y, p.z);
    if (this.count === this.room) this.grow();
    const { unit, nor, tint, kind, face } = this;
    const o = this.count * 4;
    nor[o] = normal.x * 127;
    nor[o + 1] = normal.y * 127;
    nor[o + 2] = normal.z * 127;
    tint[o] = c[0];
    tint[o + 1] = c[1];
    tint[o + 2] = c[2];
    tint[o + 3] = 255;
    kind[o] = k[0];
    kind[o + 1] = k[1];
    kind[o + 2] = k[2];
    kind[o + 3] = k[3];
    face[o] = u * unit;
    face[o + 1] = v * unit;
    face[o + 2] = w * unit;
    face[o + 3] = h * unit;
    this.bone[o] = this.bit;
    const { lo, hi } = this.bits[this.bit];
    lo.min(p);
    hi.max(p);
    return this.count++;
  }

  /** `skip` : faces inutiles, par lettres (« y » pour le dessous, « Y » pour le dessus…). */
  box(w: number, h: number, d: number, m: Stuff, at: V3, rot?: V3, skip = '') {
    if (rot) return this.at(place(at[0], at[1], at[2], rot[1], rot[0], rot[2]), () => this.box(w, h, d, m, [0, 0, 0], undefined, skip));
    const [c, k] = this.paint(m);
    const half = [w / 2, h / 2, d / 2];
    FACES.forEach((f, i) => {
      if (skip.includes(LETTERS[i])) return;
      n.set(...f.n).transformDirection(this.frame);
      const su = Math.abs(f.u[0]) * w + Math.abs(f.u[2]) * d;
      const sv = Math.abs(f.v[1]) * h + Math.abs(f.v[2]) * d;
      const id = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => {
        const s = a - 0.5;
        const t = b - 0.5;
        return this.vertex([at[0] + f.n[0] * half[0] + f.u[0] * w * s, at[1] + f.n[1] * half[1] + f.v[1] * h * t, at[2] + f.n[2] * half[2] + f.u[2] * d * s + f.v[2] * d * t], n, c, k, a * su, b * sv, su, sv);
      });
      this.index.push(id[0], id[1], id[2], id[0], id[2], id[3]);
    });
  }

  /** Quatre coins, dans le sens inverse des aiguilles d'une montre vus de face. */
  quad(a: V3, b: V3, c: V3, d: V3, m: Stuff, both = false) {
    const [tint, k] = this.paint(m);
    const corners = [a, b, c, d].map((q) => new THREE.Vector3(...q));
    const w = corners[0].distanceTo(corners[1]);
    const h = corners[1].distanceTo(corners[2]);
    for (const side of both ? [1, -1] : [1]) {
      n.crossVectors(e1.subVectors(corners[1], corners[0]), e2.subVectors(corners[2], corners[0])).multiplyScalar(side).normalize().transformDirection(this.frame);
      const id = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v], i) => this.vertex(corners[i], n, tint, k, u * w, v * h, w, h));
      if (side > 0) this.index.push(id[0], id[1], id[2], id[0], id[2], id[3]);
      else this.index.push(id[0], id[2], id[1], id[0], id[3], id[2]);
    }
  }

  tri(a: V3, b: V3, c: V3, m: Stuff, both = true) {
    const [tint, k] = this.paint(m);
    const corners = [a, b, c].map((q) => new THREE.Vector3(...q));
    for (const side of both ? [1, -1] : [1]) {
      n.crossVectors(e1.subVectors(corners[1], corners[0]), e2.subVectors(corners[2], corners[0])).multiplyScalar(side).normalize().transformDirection(this.frame);
      const id = corners.map((q) => this.vertex(q, n, tint, k, 0.5, 0.5, 1, 1));
      this.index.push(id[0], ...(side > 0 ? [id[1], id[2]] : [id[2], id[1]]));
    }
  }

  /** Un morceau plat quelconque pris dans un carreau de `w` sur `h` : la matière sait où il est dans son carreau. `tris` : trois numéros de point par triangle. */
  flat(points: V3[], on: [number, number][], tris: number[], w: number, h: number, m: Stuff) {
    const [tint, k] = this.paint(m);
    const [a, c, d] = tris.slice(0, 3).map((i) => new THREE.Vector3(...points[i]));
    const out = c.sub(a).cross(d.sub(a)).normalize();
    for (const side of [1, -1]) {
      n.copy(out).multiplyScalar(side).transformDirection(this.frame);
      const id = points.map((q, i) => this.vertex(q, n, tint, k, on[i][0], on[i][1], w, h));
      for (let t = 0; t < tris.length; t += 3) this.index.push(id[tris[t]], id[tris[t + (side > 0 ? 1 : 2)]], id[tris[t + (side > 0 ? 2 : 1)]]);
    }
  }

  /** Barre entre deux points : carrée, ou ronde et sans bouts si `round`. */
  beam(a: V3, b: V3, size: number, m: Stuff, sides = 4, wide = size) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const long = from.distanceTo(to);
    if (long < 0.02) return;
    const q = new THREE.Quaternion().setFromUnitVectors(e1.set(0, 1, 0), e2.subVectors(to, from).normalize());
    this.at(new THREE.Matrix4().compose(from.lerp(to, 0.5), q, new THREE.Vector3(1, 1, 1)), () => (sides === 4 ? this.box(wide, long, size, m, [0, 0, 0]) : this.tube(size / 2, size / 2, long, m, [0, 0, 0], undefined, sides, false)));
  }

  /** Un fer à béton : une barre tordue, qui retombe au bout. */
  bar(a: V3, way: V3, long: number, m: Stuff, r = 0.022) {
    const { rng } = this;
    const steps = 3;
    let [x, y, z] = a;
    let [vx, vy, vz] = way;
    for (let i = 0; i < steps; i++) {
      const s = long / steps;
      const [x2, y2, z2] = [x + vx * s, y + vy * s, z + vz * s];
      this.beam([x, y, z], [x2, y2, z2], r * 2, m, 3);
      [x, y, z] = [x2, y2, z2];
      vx += (rng() - 0.5) * 0.7;
      vz += (rng() - 0.5) * 0.7;
      vy -= 0.15 + rng() * 0.35;
      const l = Math.hypot(vx, vy, vz);
      [vx, vy, vz] = [vx / l, vy / l, vz / l];
    }
  }

  /** Tronc de cône d'axe Y, plein ou en arc ; `inside` montre aussi l'intérieur. */
  tube(bottom: number, top: number, h: number, m: Stuff, at: V3, rot?: V3, sides = 16, caps = true, arc: [number, number] = [0, Math.PI * 2], inside = false) {
    if (rot) return this.at(place(at[0], at[1], at[2], rot[1], rot[0], rot[2]), () => this.tube(bottom, top, h, m, [0, 0, 0], undefined, sides, caps, arc, inside));
    const [c, k] = this.paint(m);
    const [a0, a1] = arc;
    const slope = (bottom - top) / h;
    const girth = (bottom + top) / 2;
    const flatBottom = h > 1e-3;
    for (const face of inside ? [1, -1] : [1]) {
      const ring: [number, number][] = [];
      for (let i = 0; flatBottom && i <= sides; i++) {
        const a = a0 + ((a1 - a0) * i) / sides;
        const [sx, cz] = [Math.sin(a), Math.cos(a)];
        n.set(sx, slope, cz).normalize().multiplyScalar(face).transformDirection(this.frame);
        const wall = face < 0 ? 0.985 : 1;
        const u = a * girth;
        ring.push([0, 1].map((t) => {
          const r = (t ? top : bottom) * wall;
          return this.vertex([at[0] + sx * r, at[1] + (t - 0.5) * h, at[2] + cz * r], n, c, k, u, t * h, -girth * 6.2832, h);
        }) as [number, number]);
      }
      for (let i = 0; i < ring.length - 1; i++) {
        const [a, b, c2, d] = [ring[i][0], ring[i + 1][0], ring[i + 1][1], ring[i][1]];
        if (face > 0) this.index.push(a, b, c2, a, c2, d);
        else this.index.push(a, c2, b, a, d, c2);
      }
    }
    if (!caps) return;
    for (const s of [1, -1]) {
      const r = s > 0 ? top : bottom;
      if (r < 0.02) continue;
      n.set(0, s, 0).transformDirection(this.frame);
      const normal = n.clone();
      const mid = this.vertex([at[0], at[1] + (s * h) / 2, at[2]], normal, c, k, r, r, r * 2, r * 2);
      let last = -1;
      for (let i = 0; i <= sides; i++) {
        const a = a0 + ((a1 - a0) * i) / sides;
        const [sx, cz] = [Math.sin(a) * r, Math.cos(a) * r];
        const id = this.vertex([at[0] + sx, at[1] + (s * h) / 2, at[2] + cz], normal, c, k, r + sx, r + cz, r * 2, r * 2);
        if (last >= 0) this.index.push(...(s > 0 ? [mid, last, id] : [mid, id, last]));
        last = id;
      }
    }
  }

  /** Pièce tournée : suite de [rayon, hauteur], de bas en haut. */
  lathe(profile: [number, number][], m: Stuff, at: V3, sides = 24, arc: [number, number] = [0, Math.PI * 2], inside = false) {
    for (let i = 1; i < profile.length; i++) {
      const [[r0, y0], [r1, y1]] = [profile[i - 1], profile[i]];
      const h = Math.max(2e-3, y1 - y0);
      this.tube(r0, r1, h, m, [at[0], at[1] + (y0 + y1) / 2, at[2]], undefined, sides, false, arc, inside);
    }
  }

  /** Dalle ou pan de mur de forme quelconque : contour [x, z] vu de dessus, épaisseur vers le bas. */
  slab(shape: [number, number][], thick: number, m: Stuff, y: number, under = m) {
    const pts = shape.map(([x, z]) => new THREE.Vector2(x, z));
    // On veut un contour dans le sens direct vu de dessus (x à droite, z vers nous) : donc horaire dans (x, z).
    if (THREE.ShapeUtils.area(pts) > 0) pts.reverse();
    const box = new THREE.Box2().setFromPoints(pts);
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    for (const s of [1, -1]) {
      const [c, k] = this.paint(s > 0 ? m : under);
      n.set(0, s, 0).transformDirection(this.frame);
      const normal = n.clone();
      const ids = pts.map((q) => this.vertex([q.x, y - (s > 0 ? 0 : thick), q.y], normal, c, k, q.x - box.min.x, q.y - box.min.y, box.max.x - box.min.x, box.max.y - box.min.y));
      for (const [a, b, d] of tris) {
        // Le sens dépend du contour : on le vérifie plutôt que de le supposer.
        const turn = (pts[b].x - pts[a].x) * (pts[d].y - pts[a].y) - (pts[b].y - pts[a].y) * (pts[d].x - pts[a].x);
        this.index.push(ids[a], ...((turn < 0) === s > 0 ? [ids[b], ids[d]] : [ids[d], ids[b]]));
      }
    }
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      this.quad([a.x, y - thick, a.y], [b.x, y - thick, b.y], [b.x, y, b.y], [a.x, y, a.y], m);
    });
  }

  /** Mur percé : x de 0 à w, y de 0 à h, épaisseur centrée sur z = 0. `holes` : [x, y, largeur, hauteur]. */
  wall(w: number, h: number, thick: number, holes: [number, number, number, number][], m: Stuff, inner = m) {
    const xs = [...new Set([0, w, ...holes.flatMap(([x, , hw]) => [x, x + hw])])].filter((x) => x >= 0 && x <= w).sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) {
      const [x0, x1] = [xs[i], xs[i + 1]];
      if (x1 - x0 < 0.01) continue;
      const mid = (x0 + x1) / 2;
      let y = 0;
      const cut = holes.filter(([x, , hw]) => mid > x && mid < x + hw).sort((a, b) => a[1] - b[1]);
      for (const [, hy, , hh] of [...cut, [0, h, 0, 0]]) {
        if (hy - y > 0.01) {
          const edges = (i ? 'x' : '') + (i < xs.length - 2 ? 'X' : '');
          // Les côtés contre un trou se voient : on ne cache que ce qui touche un autre plein sur toute la hauteur.
          const skip = cut.length ? '' : holes.length ? '' : edges;
          if (inner === m) this.box(x1 - x0, hy - y, thick, m, [mid, (y + hy) / 2, 0], undefined, skip);
          else {
            this.box(x1 - x0, hy - y, thick * 0.6, m, [mid, (y + hy) / 2, thick * 0.2], undefined, skip + 'z');
            this.box(x1 - x0, hy - y, thick * 0.4, inner, [mid, (y + hy) / 2, -thick * 0.3], undefined, skip + 'Z');
          }
        }
        y = hy + hh;
      }
    }
  }

  /** Une peau tendue sur une grille de points, lisse : tôle froissée, bâche, aile de voiture. */
  skin(grid: V3[][], m: Stuff, both = true) {
    const [tint, k] = this.paint(m);
    const [nj, ni] = [grid.length, grid[0].length];
    const at = (j: number, i: number) => grid[Math.min(nj - 1, Math.max(0, j))][Math.min(ni - 1, Math.max(0, i))];
    for (const side of both ? [1, -1] : [1]) {
      const ids: number[] = [];
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
        e1.set(...at(j, i + 1)).sub(p.set(...at(j, i - 1)));
        e2.set(...at(j + 1, i)).sub(p.set(...at(j - 1, i)));
        n.crossVectors(e1, e2).multiplyScalar(side).normalize().transformDirection(this.frame);
        ids.push(this.vertex(grid[j][i], n, tint, k, 0.45, 0.45, 0.95, 0.95));
      }
      for (let j = 0; j < nj - 1; j++) for (let i = 0; i < ni - 1; i++) {
        const [a, b, c, d] = [ids[j * ni + i], ids[j * ni + i + 1], ids[(j + 1) * ni + i + 1], ids[(j + 1) * ni + i]];
        if (side > 0) this.index.push(a, b, c, a, c, d);
        else this.index.push(a, c, b, a, d, c);
      }
    }
  }

  /** Comme `skin`, mais la matière sait où elle est (`on`, en mètres, sur une pièce de `span`), et `kept` peut laisser des trous. */
  plating(grid: V3[][], on: (j: number, i: number) => [number, number], span: (j: number, i: number) => [number, number], m: Stuff, inner: Stuff, kept: (j: number, i: number) => boolean) {
    const [nj, ni] = [grid.length, grid[0].length];
    const at = (j: number, i: number) => grid[Math.min(nj - 1, Math.max(0, j))][Math.min(ni - 1, Math.max(0, i))];
    for (const side of [1, -1]) {
      const [tint, k] = this.paint(side > 0 ? m : inner);
      const first = this.count;
      for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) {
        e1.set(...at(j, i + 1)).sub(p.set(...at(j, i - 1)));
        e2.set(...at(j + 1, i)).sub(p.set(...at(j - 1, i)));
        n.crossVectors(e1, e2).multiplyScalar(side);
        if (n.lengthSq() < 1e-9) n.set(0, 1, 0);
        n.normalize().transformDirection(this.frame);
        this.vertex(grid[j][i], n, tint, k, ...on(j, i), ...span(j, i));
      }
      for (let j = 0; j < nj - 1; j++) for (let i = 0; i < ni - 1; i++) {
        if (!kept(j, i)) continue;
        const [a, b, c, d] = [first + j * ni + i, first + j * ni + i + 1, first + (j + 1) * ni + i + 1, first + (j + 1) * ni + i];
        if (side > 0) this.index.push(a, b, c, a, c, d);
        else this.index.push(a, c, b, a, d, c);
      }
    }
  }

  /** Fige la géométrie et les encombrements. */
  build(): { geo: THREE.BufferGeometry; bits: Bit[] } {
    const geo = new THREE.BufferGeometry();
    const end = this.count * 4;
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, end), 4, true));
    geo.setAttribute('aTint', new THREE.BufferAttribute(this.tint.slice(0, end), 4, true));
    geo.setAttribute('aStuff', new THREE.BufferAttribute(this.kind.slice(0, end), 4, true));
    geo.setAttribute('aFace', new THREE.BufferAttribute(this.face.slice(0, end), 4));
    const weight = new Uint8Array(this.count * 4);
    for (let i = 0; i < weight.length; i += 4) weight[i] = 255;
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(this.bone.slice(0, end), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(this.index), 1));
    geo.computeBoundingSphere();
    for (const b of this.bits) {
      if (b.lo.x > b.hi.x) b.lo.set(0, 0, 0), b.hi.set(0, 0, 0);
      b.mid.addVectors(b.lo, b.hi).multiplyScalar(0.5);
      b.half.subVectors(b.hi, b.lo).multiplyScalar(0.5);
    }
    return { geo, bits: this.bits };
  }
}
