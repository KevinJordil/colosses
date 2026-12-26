import * as THREE from 'three';
import { place, Mason } from '../buildings/mason';
import { stuff, type Stuff } from '../buildings/matter';
import type { V3 } from '../parts';
import { wobble, type Rng } from '../random';

/** Les métaux des géants. Tout est passé au soleil ; seule la famille garde une couleur franche. */
export const IRON = stuff('acier', '#47433f', 0.52);
export const SOMBRE = stuff('acier', '#332f2c', 0.45);
export const RUST = stuff('acier', '#5b4030', 0.82);
export const GREY = stuff('acier', '#7d7a72', 0.5);
export const OCHRE = stuff('acier', '#94753c', 0.54);
export const WHITE = stuff('acier', '#a9a394', 0.52);
export const SHEET = stuff('tole', '#8a7a64', 0.6);
export const VOID = stuff('tissu', '#0b0a09', 0.1);
export const CEMENT = stuff('beton', '#93897a', 0.55);

/**
 * Le maçon des bâtiments, avec les outils d'un chaudronnier. Le même dessin sert de loin : `far` retire ce qui serait
 * plus petit qu'un pixel et taille les ronds plus gros, sans changer un seul tirage au sort, donc sans changer la forme.
 */
export class Smith extends Mason {
  /** `far` : sous cette taille, en mètres, un morceau ne se dessine pas. 0 : tout. */
  constructor(rng: Rng, readonly far = 0) {
    super(rng);
  }

  private tiny(...size: number[]) {
    if (!this.far || Math.max(...size) * this.unit >= this.far) return false;
    // Les deux tirages de `paint` : la suite du dessin doit tomber pareil.
    this.rng();
    this.rng();
    return true;
  }
  private round(sides: number, r: number) {
    return this.far ? Math.max(5, Math.min(sides, Math.round(4 + r * this.unit * 1.4))) : sides;
  }

  override box(w: number, h: number, d: number, m: Stuff, at: V3, rot?: V3, skip = '') {
    // Avec un angle, le maçon se rappelle lui-même sans : on ne trie qu'une fois.
    if (!rot && this.tiny(w, h, d)) return;
    super.box(w, h, d, m, at, rot, skip);
  }
  override beam(a: V3, b: V3, size: number, m: Stuff, sides = 4, wide = size) {
    if (this.far) {
      const long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (long < 0.02) return;
      if (this.tiny(Math.min(long, size * 14))) return;
      // Trop fin, il scintillerait : on l'épaissit un peu.
      const least = Math.max(size, 0.3 / this.unit);
      return super.beam(a, b, least, m, 4, Math.max(wide, least));
    }
    super.beam(a, b, size, m, sides, wide);
  }
  override tube(bottom: number, top: number, h: number, m: Stuff, at: V3, rot?: V3, sides = 16, caps = true, arc: [number, number] = [0, Math.PI * 2], inside = false) {
    if (!rot && this.tiny(bottom * 2, top * 2, h)) return;
    super.tube(bottom, top, h, m, at, rot, rot ? sides : this.round(sides, Math.max(bottom, top)), caps, arc, inside);
  }

  /** Tuyau courbe d'un seul tenant, par les points donnés. Le rayon peut varier le long. */
  sweep(points: V3[], radii: number | number[], m: Stuff, sides = 8, steps = points.length * 4, close = false) {
    const list = typeof radii === 'number' ? [radii] : radii;
    const least = this.far ? 0.16 / this.unit : 0;
    if (this.tiny(Math.max(...list) * 9)) return;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), close);
    const n = this.far ? Math.max(3, Math.ceil(steps / 2.5)) : steps;
    const round = this.far ? Math.min(5, sides) : sides;
    const frames = curve.computeFrenetFrames(n, close);
    const [c, k] = this.paint(m);
    const long = curve.getLength();
    const normal = new THREE.Vector3();
    const p = new THREE.Vector3();
    const ids: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const f = (i / n) * (list.length - 1);
      const lo = Math.max(0, Math.min(list.length - 2, Math.floor(f)));
      const r = Math.max(least, list.length === 1 ? list[0] : THREE.MathUtils.lerp(list[lo], list[lo + 1], f - lo));
      const mid = curve.getPointAt(i / n);
      ids.push(Array.from({ length: round + 1 }, (_, s) => {
        const a = (s / round) * Math.PI * 2;
        normal.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
        p.copy(mid).addScaledVector(normal, r);
        return this.vertex(p.clone(), normal.transformDirection(this.frame), c, k, a * r, (i / n) * long, -Math.PI * 2 * r, long);
      }));
    }
    for (let i = 0; i < n; i++) for (let s = 0; s < round; s++) {
      const [q0, q1, q2, q3] = [ids[i][s], ids[i][s + 1], ids[i + 1][s + 1], ids[i + 1][s]];
      this.index.push(q0, q1, q2, q0, q2, q3);
    }
  }

  /** Câble qui pend entre deux points. */
  cable(a: V3, c: V3, sag: number, r: number, m = SOMBRE) {
    this.sweep([a, [(a[0] * 3 + c[0]) / 4, (a[1] * 3 + c[1]) / 4 - sag * 0.75, (a[2] * 3 + c[2]) / 4], [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - sag, (a[2] + c[2]) / 2], [(a[0] + c[0] * 3) / 4, (a[1] + c[1] * 3) / 4 - sag * 0.75, (a[2] + c[2] * 3) / 4], c], r, m, 5, 9);
  }

  /** Anneau d'axe Y à section carrée : jante, bride, cerclage. */
  hoop(inner: number, outer: number, wide: number, m: Stuff, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 32, arc: [number, number] = [0, Math.PI * 2]) {
    this.at(place(at[0], at[1], at[2], rot[1], rot[0], rot[2]), () => {
      const h = wide / 2;
      this.tube(outer, outer, wide, m, [0, 0, 0], undefined, sides, false, arc);
      this.within(inner, wide, m, sides, arc);
      this.disc(inner, outer, h, 1, m, sides, arc);
      this.disc(inner, outer, -h, -1, m, sides, arc);
    });
  }
  /** Paroi vue du dedans. */
  private within(r: number, h: number, m: Stuff, sides: number, arc: [number, number]) {
    if (this.tiny(r * 2)) return;
    this.strip(this.round(sides, r), arc, m, (sx, cz) => [[sx * r, -h / 2, cz * r], [sx * r, h / 2, cz * r], [-sx, 0, -cz]], -1, h);
  }
  /** Couronne plate, vue d'en haut (`up` 1) ou d'en bas. */
  disc(inner: number, outer: number, y: number, up: 1 | -1, m: Stuff, sides = 32, arc: [number, number] = [0, Math.PI * 2]) {
    if (this.tiny(outer * 2)) return;
    this.strip(this.round(sides, outer), arc, m, (sx, cz) => [[sx * outer, y, cz * outer], [sx * inner, y, cz * inner], [0, up, 0]], up, outer - inner);
  }
  private strip(sides: number, arc: [number, number], m: Stuff, edge: (sx: number, cz: number) => [V3, V3, V3], turn: 1 | -1, h: number) {
    const [c, k] = this.paint(m);
    const normal = new THREE.Vector3();
    let last: [number, number] | null = null;
    for (let i = 0; i <= sides; i++) {
      const a = arc[0] + ((arc[1] - arc[0]) * i) / sides;
      const [p, q, n] = edge(Math.sin(a), Math.cos(a));
      normal.set(...n).transformDirection(this.frame);
      const long = Math.hypot(p[0], p[2]) * a;
      const now: [number, number] = [this.vertex(p, normal, c, k, long, 0, -60, h), this.vertex(q, normal, c, k, long, h, -60, h)];
      if (last) {
        if (turn > 0) this.index.push(last[0], now[0], now[1], last[0], now[1], last[1]);
        else this.index.push(last[0], now[1], now[0], last[0], last[1], now[1]);
      }
      last = now;
    }
  }

  /** Coque ronde d'axe Y : [rayon, hauteur] de bas en haut, normales lissées. `inside` : la face du dedans, à `thick`. */
  shell(profile: [number, number][], m: Stuff, sides = 32, arc: [number, number] = [0, Math.PI * 2], inside: Stuff | null = null, thick = 0.04) {
    const size = Math.max(...profile.map(([r]) => r * 2));
    const n = this.round(sides, size / 2);
    const rows = this.far && profile.length > 7 ? profile.filter((_, i) => i % 2 === 0 || i === profile.length - 1) : profile;
    const slope = rows.map((_, i) => {
      const [a, b] = [rows[Math.max(0, i - 1)], rows[Math.min(rows.length - 1, i + 1)]];
      const [dr, dy] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    const high = rows[rows.length - 1][1] - rows[0][1];
    const normal = new THREE.Vector3();
    for (const face of inside ? [1, -1] : [1]) {
      const [c, k] = this.paint(face > 0 ? m : inside!);
      const ids = rows.map(([r, y], j) => Array.from({ length: n + 1 }, (_, i) => {
        const a = arc[0] + ((arc[1] - arc[0]) * i) / n;
        const [sx, cz] = [Math.sin(a), Math.cos(a)];
        const [out, up] = slope[j];
        const w = face > 0 ? 0 : thick;
        normal.set(sx * out, up, cz * out).multiplyScalar(face).transformDirection(this.frame);
        return this.vertex([sx * Math.max(0, r - out * w), y - up * w, cz * Math.max(0, r - out * w)], normal, c, k, (a * size) / 2, y - rows[0][1], -Math.PI * size, high);
      }));
      for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) {
        const [q0, q1, q2, q3] = [ids[j][i], ids[j][i + 1], ids[j + 1][i + 1], ids[j + 1][i]];
        if (face > 0) this.index.push(q0, q1, q2, q0, q2, q3);
        else this.index.push(q0, q2, q1, q0, q3, q2);
      }
    }
  }
  ball(r: number, m: Stuff, at: V3, sides = 28, from = -1, to = 1, arc: [number, number] = [0, Math.PI * 2], inside: Stuff | null = null, thick = 0.05) {
    const [a0, a1] = [Math.asin(from), Math.asin(to)];
    const n = Math.max(3, Math.round((sides / 2) * ((a1 - a0) / Math.PI)));
    this.at(place(...at), () => this.shell(Array.from({ length: n + 1 }, (_, i) => {
      const a = a0 + ((a1 - a0) * i) / n;
      return [Math.max(1e-3, Math.cos(a) * r), Math.sin(a) * r];
    }), m, sides, arc, inside, thick));
  }

  /** Poutre en treillis : quatre membrures, des croix, des goussets. `end` : largeur à l'autre bout. */
  lattice(a: V3, c: V3, size: number, m: Stuff, panels: number, end = size, cross = m) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...c);
    const long = from.distanceTo(to);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.at(new THREE.Matrix4().compose(from, q, new THREE.Vector3(1, 1, 1)), () => {
      const at = (k: number, y: number): V3 => {
        const h = THREE.MathUtils.lerp(size, end, y / long) / 2;
        const [x, z] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k % 4];
        return [x * h, y, z * h];
      };
      for (let k = 0; k < 4; k++) {
        this.beam(at(k, 0), at(k, long), size * 0.15, m);
        for (let i = 0; i < panels; i++) {
          const [y0, y1] = [(i / panels) * long, ((i + 1) / panels) * long];
          this.beam(at(k + (i % 2), y0), at(k + 1 - (i % 2), y1), size * 0.08, cross);
          if (i) this.beam(at(k, y0), at(k + 1, y0), size * 0.08, cross);
        }
      }
    });
  }

  /** Couronne de boulons, d'axe Y. */
  bolts(r: number, n: number, size: number, m: Stuff, y = 0) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.2832;
      this.box(size, size * 0.9, size, m, [Math.sin(a) * r, y, Math.cos(a) * r], [0, a, 0], 'y');
    }
  }
  /** Bride boulonnée. */
  flange(r: number, thick: number, m: Stuff, at: V3, n = 16, rot: V3 = [0, 0, 0]) {
    this.at(place(at[0], at[1], at[2], rot[1], rot[0], rot[2]), () => {
      this.hoop(r * 0.96, r + thick * 1.3, thick, m, [0, 0, 0], [0, 0, 0], 28);
      this.bolts(r + thick * 0.7, n, thick * 0.55, m, thick * 0.7);
    });
  }

  /** Échelle à taille d'homme, avec ses crinolines si elle est haute. `metre` : un mètre dans ce dessin. */
  ladder(h: number, metre: number, m: Stuff, at: V3, yaw = 0, cage = h > 6 * metre) {
    this.at(place(at[0], at[1], at[2], yaw), () => {
      for (const s of [-1, 1]) this.beam([s * 0.26 * metre, 0, 0.18 * metre], [s * 0.26 * metre, h, 0.18 * metre], 0.07 * metre, m);
      for (let y = 0.35 * metre; y < h; y += 0.42 * metre) this.beam([-0.26 * metre, y, 0.18 * metre], [0.26 * metre, y, 0.18 * metre], 0.045 * metre, m, 3);
      if (cage) for (let y = 2.4 * metre; y < h; y += 1.6 * metre) this.hoop(0.42 * metre, 0.47 * metre, 0.07 * metre, m, [0, y, 0.55 * metre], [0, 0, 0], 8);
    });
  }

  /** Passerelle ronde autour d'une colonne : caillebotis, garde-corps, consoles. */
  gallery(r: number, wide: number, metre: number, m: Stuff, y: number, arc: [number, number]) {
    const [a0, a1] = arc;
    this.at(place(0, y, 0), () => {
      this.disc(r, r + wide, 0.03 * metre, 1, m, 24, arc);
      this.disc(r, r + wide, -0.05 * metre, -1, m, 24, arc);
      this.tube(r + wide, r + wide, 0.16 * metre, m, [0, 0, 0], undefined, 24, false, arc);
      for (const h of [0.55, 1.05]) this.hoop(r + wide - 0.05 * metre, r + wide, 0.05 * metre, m, [0, h * metre, 0], [0, 0, 0], 20, arc);
      const n = Math.max(2, Math.round(((a1 - a0) * (r + wide)) / (1.3 * metre)));
      for (let i = 0; i <= n; i++) {
        const a = a0 + ((a1 - a0) * i) / n;
        const [x, z] = [Math.sin(a), Math.cos(a)];
        this.beam([x * (r + wide * 0.98), 0, z * (r + wide * 0.98)], [x * (r + wide * 0.98), 1.05 * metre, z * (r + wide * 0.98)], 0.05 * metre, m, 3);
        if (i % 2) this.beam([x * r, -wide * 0.8, z * r], [x * (r + wide * 0.9), -0.05 * metre, z * (r + wide * 0.9)], 0.09 * metre, m);
      }
    });
  }

  /** Tôle arrachée : un contour en dents, dressé dans le plan XY, bas au milieu en 0. */
  torn(w: number, h: number, m: Stuff, at: V3, rot: V3 = [0, 0, 0], bite = 0.35, back = RUST) {
    const { rng } = this;
    this.at(place(at[0], at[1], at[2], rot[1], rot[0], rot[2]), () => {
      const n = 5;
      const top = Array.from({ length: n + 1 }, () => h * (1 - rng() * bite));
      const bend = Array.from({ length: n }, () => wobble(rng) * h * 0.05);
      // Le métal se déchire en dents de scie et se retourne vers le bout ; le détail se déduit de la forme, sans rien tirer de plus.
      const fine = this.far ? 5 : 15;
      const rough = (i: number) => Math.abs((Math.sin((i + top[0] * 7) * 12.9898) * 43758.5453) % 1);
      const edge = (i: number) => {
        const t = (i / fine) * n;
        const k = Math.min(n - 1, Math.floor(t));
        return Math.max(h * 0.05, top[k] + (top[k + 1] - top[k]) * (t - k) - (this.far ? 0 : rough(i) * h * 0.13));
      };
      const curl = (bend[0] + bend[2]) * 2 + h * 0.1;
      const grid = (z: number, turn: number) => Array.from({ length: 5 }, (_, j) => Array.from({ length: fine + 1 }, (_, i): V3 => {
        const v = j / 4;
        return [turn * (i / fine - 0.5) * w, edge(turn > 0 ? i : fine - i) * v, z + curl * v * v * v + bend[Math.min(n - 1, Math.floor((i / fine) * n))] * v * v];
      }));
      this.skin(grid(0, 1), m, false);
      this.skin(grid(-0.02, -1), back, false);
    });
  }

  /** Coulée qui luit : une traînée irrégulière sur une paroi ronde d'axe Y, en éventail vers le bas. */
  leak(r: (y: number) => number, a: number, top: number, long: number, wide: number, m: Stuff) {
    const { rng } = this;
    const n = 6;
    let [w, off] = [wide, 0];
    let last: [V3, V3] | null = null;
    for (let i = 0; i <= n; i++) {
      const y = top - (i / n) * long;
      const [a0, a1] = [a + off - w / 2, a + off + w / 2];
      const now: [V3, V3] = [[Math.sin(a0) * r(y), y, Math.cos(a0) * r(y)], [Math.sin(a1) * r(y), y, Math.cos(a1) * r(y)]];
      if (last) this.quad(now[0], now[1], last[1], last[0], m);
      last = now;
      w = wide * (0.25 + rng() * 0.8) * (1 - (i / n) * 0.55);
      off += wobble(rng) * wide * 0.18;
    }
  }
}

/** Du béton qui dépasse, un plot ou un massif : `deep` sous le sable, pour ne jamais flotter dans une pente. */
export function footing(b: Smith, x: number, z: number, w: number, up: number, deep = 9, m = CEMENT) {
  b.box(w, up + deep, w, m, [x, (up - deep) / 2, z], [0, wobble(b.rng) * 0.1, 0], 'y');
  b.box(w * 1.25, 0.35 * up + deep, w * 1.25, m, [x, (0.35 * up - deep) / 2, z], undefined, 'y');
}
