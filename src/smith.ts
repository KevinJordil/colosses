import * as THREE from 'three';
import { Batch, IRON, matte, metal, placed, type Mat, type V3 } from './parts';
import { seeded, type Rng } from './random';

const BOLT = metal('#6a6b6c', 0.6, 'bare');
const SOOTED = matte('#0b0b0c');
const GRIME = new THREE.Color('#5b4a36');
const LEAD = metal('#2a2826', 0.8, 'cast');

/** Une tête de vis : six pans et un dessus. Le dessous ne se voit jamais. */
const HEX = new THREE.CylinderGeometry(0.86, 1, 1, 6, 1, true).toNonIndexed();
const HEAD = (() => {
  const top = new THREE.CircleGeometry(0.86, 6, Math.PI / 6).rotateX(-Math.PI / 2).translate(0, 0.5, 0).toNonIndexed();
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const [a, b] = [HEX, top].map((g) => g.getAttribute(name).array as Float32Array);
    const all = new Float32Array(a.length + b.length);
    all.set(a);
    all.set(b, a.length);
    geo.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return geo;
})();

/**
 * Le même établi que Batch, tenu par un chaudronnier : un tube a des brides et leurs boulons, une poutre est un profilé laminé,
 * une vitre a des petits bois et des carreaux noircis, une dent est emmanchée dans son sabot, une bâche a des plis.
 * Tout ce qui s'ajoute tire au sort chez lui : la suite des tirages de la pièce, elle, ne bouge pas d'un cran.
 */
export class Smith extends Batch {
  private own: Rng;
  private tap: { fine: boolean };

  /** `unit` : combien vaut, ici, un mètre de machine de taille 1. */
  constructor(private shared: Rng, seed: number, private unit = 1) {
    const own = seeded(seed * 977 + 13);
    const tap = { fine: false };
    super(() => (tap.fine ? own() : shared()));
    this.own = own;
    this.tap = tap;
  }

  /** La même mesure, dans le repère où l'on dessine. */
  private get u() {
    return this.unit / (Math.cbrt(Math.abs(this.frame.determinant())) || 1);
  }
  /** Dessine un détail en plus, avec ses propres tirages. */
  extra(draw: () => void) {
    const before = this.tap.fine;
    this.tap.fine = true;
    draw();
    this.tap.fine = before;
  }

  /** Une couronne de boulons autour de Y, à la hauteur `y`, têtes vers `up`. */
  bolts(n: number, r: number, size: number, y: number, up = 1) {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      super.add(HEAD.clone().scale(size, size * 0.9 * up, size * up), BOLT, [Math.cos(a) * r, y + size * 0.4 * up, Math.sin(a) * r], [0, a, 0]);
    }
  }

  override cyl(top: number, bottom: number, h: number, mat: Mat, pos: V3, axis: 'x' | 'y' | 'z' | V3 = 'y', sides = 12) {
    const { u } = this;
    const [r, thin] = [Math.max(top, bottom), Math.min(top, bottom)];
    if (this.tap.fine || h <= 0) return super.cyl(top, bottom, h, mat, pos, axis, sides);
    // Un croc : un sabot, une pointe émoussée à force de mordre.
    if (thin < r * 0.12 && sides <= 8 && h > r * 1.6 && mat.m) {
      const [t, b] = top < bottom ? [r * 0.16, r * 0.94] : [r * 0.94, r * 0.16];
      super.cyl(t, b, h * 0.98, mat, pos, axis, 7);
      this.extra(() => this.along(pos, axis, () => super.cyl(top < bottom ? r * 0.98 : r * 1.22, top < bottom ? r * 1.22 : r * 0.98, h * 0.26, LEAD, [0, (top < bottom ? -0.37 : 0.37) * h, 0], 'y', 8)));
      return;
    }
    const round = sides <= 8 ? sides : Math.max(sides, r > 0.3 * u ? 26 : r > 0.12 * u ? 18 : sides);
    const tube = h > r * 0.9 && r > 0.085 * u && thin > r * 0.6;
    super.cyl(top, bottom, h, mat.m && !mat.p && tube ? { ...mat, p: -Math.min(0.11 * u, r * 0.5) } : mat, pos, axis, round);
    if (!mat.m || sides <= 8) return;
    this.extra(() => this.along(pos, axis, () => {
      if (tube) {
        const lip = Math.min(0.05 * u, h * 0.09);
        const out = Math.min(0.045 * u, r * 0.22);
        const n = r > 0.3 * u ? 12 : 8;
        for (const s of [-1, 1]) {
          const at = s > 0 ? top : bottom;
          super.cyl(at + out, at + out, lip, IRON, [0, (s * (h - lip)) / 2, 0], 'y', round);
          if (r > 0.13 * u) this.bolts(n, at + out * 0.45, Math.min(0.02 * u, out * 0.5), s * (h / 2 - lip), -s);
        }
        // Le couvre-joint de la virole : une tôle roulée a toujours une couture.
        if (r > 0.17 * u && top === bottom) {
          const a = this.own() * Math.PI * 2;
          super.box(0.075 * u, h - lip * 2, 0.02 * u, { ...mat, p: -0.05 * u }, [Math.sin(a) * r, 0, Math.cos(a) * r], [0, a, 0]);
        }
      } else if (r > 0.15 * u && h < r * 0.7) {
        const size = Math.min(0.026 * u, r * 0.09);
        for (const s of [-1, 1]) this.bolts(r > 0.4 * u ? 12 : 8, (s > 0 ? top : bottom) - size * 1.7, size, (s * h) / 2, s);
      }
    }));
  }
  private along(pos: V3, axis: 'x' | 'y' | 'z' | V3, draw: () => void) {
    this.at(placed(pos, axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'y' ? [0, 0, 0] : axis === 'z' ? [Math.PI / 2, 0, 0] : axis), draw);
  }

  override box(w: number, h: number, d: number, mat: Mat, pos: V3, rot?: V3) {
    const { u } = this;
    const [a, b, c] = [w, h, d].sort((x, y) => x - y);
    if (this.tap.fine || !mat.m || b < 0.16 * u) return super.box(w, h, d, mat, pos, rot);
    // Des rivets au bord : c'est le shader qui les fait, ils ne coûtent rien.
    super.box(w, h, d, mat.p ? mat : { ...mat, p: -Math.min(0.13 * u, b * 0.3) }, pos, rot);
    if (a < 0.2 * u || c > 6 * u) return;
    this.extra(() => this.at(placed(pos, rot), () => {
      // Une caisse : un couvercle qui déborde, un socle, et des ouïes sur un flanc.
      const lip = 0.03 * u;
      super.box(w + lip * 1.6, lip, d + lip * 1.6, mat, [0, h / 2 - lip * 0.2, 0]);
      super.box(w + lip, lip * 1.4, d + lip, IRON, [0, -h / 2 + lip * 0.7, 0]);
      if (b < 0.3 * u) return;
      const side = this.own() < 0.5 ? 1 : -1;
      const n = Math.min(6, Math.floor((h * 0.5) / (0.06 * u)));
      const long = Math.min(w * 0.55, 0.42 * u);
      for (let i = 0; i < n; i++) super.box(long, 0.012 * u, 0.05 * u, IRON, [w * 0.12 * side, (i - (n - 1) / 2) * 0.06 * u, (side * d) / 2], [side * 0.6, 0, 0]);
    }));
  }

  /** Une poutre : un profilé en I quand elle est forte, une cornière quand elle est mince. */
  override beam(a: V3, b: V3, size: number, mat: Mat, round = false) {
    const { u } = this;
    if (round || this.tap.fine || size < 0.035 * u) return super.beam(a, b, size, mat, round);
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const long = from.distanceTo(to);
    if (long < 0.05) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.at(new THREE.Matrix4().compose(from.lerp(to, 0.5), q, new THREE.Vector3(1, 1, 1)), () => {
      const strong = size > 0.075 * u;
      const web = size * (strong ? 0.16 : 0.24);
      // La semelle prend les deux tirages que prenait la poutre pleine.
      super.box(size, long, web, mat, [0, 0, strong ? (size - web) / 2 : (web - size) / 2]);
      this.extra(() => {
        if (!strong) return super.box(web, long, size - web, mat, [(web - size) / 2, 0, web / 2]);
        super.box(size, long, web, mat, [0, 0, (web - size) / 2]);
        super.box(web, long, size - web * 2, mat, [0, 0, 0]);
        // Les platines qui la boulonnent à chaque bout.
        if (long > size * 5) for (const s of [-1, 1]) super.box(size * 1.5, size * 1.3, size * 1.12, { ...IRON, p: -size * 0.45 }, [0, s * (long / 2 - size * 0.65), 0]);
      });
    });
  }

  override tube(points: V3[], radii: number[], mat: Mat, steps = 12, sides = 7) {
    const { u } = this;
    const r = radii[0];
    if (this.tap.fine || r < 0.022 * u) return super.tube(points, radii, mat, steps, sides);
    super.tube(points, radii, mat, Math.round(steps * 1.3), Math.max(sides, r > 0.1 * u ? 14 : 9));
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const marks = curve.getLength() > r * 14 ? [0.02, 0.34, 0.68, 0.98] : [0.02, 0.98];
    this.extra(() => marks.forEach((t, i) => {
      const last = i === marks.length - 1;
      const wide = THREE.MathUtils.lerp(r, radii[radii.length - 1], t);
      q.setFromUnitVectors(up, curve.getTangentAt(t));
      this.at(new THREE.Matrix4().compose(curve.getPointAt(t), q, one), () => {
        // Une durite a des colliers ; un tuyau de fer, des brides accolées.
        if (!mat.m) return super.cyl(wide * 1.16, wide * 1.16, wide * 0.5, BOLT, [0, 0, 0], 'y', 10);
        const lip = wide * 0.24;
        for (const s of i && !last ? [-1, 1] : [0]) super.cyl(wide * 1.42, wide * 1.42, lip, IRON, [0, s * lip * 0.62, 0], 'y', 14);
        if (wide > 0.05 * u) this.bolts(6, wide * 1.23, wide * 0.11, lip * (i && !last ? 1.12 : 0.5));
      });
    }));
  }

  /** Une vitre : dormant, petits bois, carreaux inégalement sales, un ou deux qui manquent. */
  override light(w: number, h: number, d: number, color: string, power: number, pos: V3, rot?: V3) {
    const { u } = this;
    const dims = [w, h, d];
    const thin = dims.indexOf(Math.min(w, h, d));
    const [i, j] = [0, 1, 2].filter((k) => k !== thin);
    const [a, b, t] = [dims[i], dims[j], dims[thin]];
    if (Math.min(a, b) < 0.1 * u || t > 0.4 * Math.min(a, b)) return super.light(w, h, d, color, Math.min(power, 3), pos, rot);
    const pane = 0.12 * u;
    const [nx, ny] = [a, b].map((s) => THREE.MathUtils.clamp(Math.round(s / pane), 1, 5));
    const v = (x: number, y: number, z: number): V3 => {
      const p: V3 = [0, 0, 0];
      [p[i], p[j], p[thin]] = [x, y, z];
      return p;
    };
    this.extra(() => this.at(placed(pos, rot), () => {
      super.box(...v(a, b, t * 0.5), SOOTED, [0, 0, 0]);
      for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) {
        const luck = this.own();
        if (luck < 0.16) continue;
        // La crasse vient du bas : le haut du carreau laisse mieux passer.
        super.light(...v((a / nx) * 0.94, (b / ny) * 0.94, t * 0.9), color, Math.min(power, 2) * (0.16 + 0.5 * luck * luck + 0.1 * (y / ny)), v(((x + 0.5) / nx - 0.5) * a, ((y + 0.5) / ny - 0.5) * b, 0));
      }
      const bar = Math.min(0.022 * u, a * 0.1, b * 0.1);
      for (let x = 0; x <= nx; x++) super.box(...v(x % nx ? bar * 0.7 : bar * 1.7, b + bar, t + bar * (x % nx ? 1 : 2)), LEAD, v((x / nx - 0.5) * a, 0, 0));
      for (let y = 0; y <= ny; y++) super.box(...v(a + bar, y % ny ? bar * 0.7 : bar * 1.7, t + bar * (y % ny ? 1 : 2)), LEAD, v(0, (y / ny - 0.5) * b, 0));
    }));
  }

  /** Une gueule de feu vue de face : des braises, pas un disque de lumière. Le reste brille moins fort qu'avant. */
  override shine(source: THREE.BufferGeometry, color: string, power: number, pos: V3 = [0, 0, 0], rot?: V3) {
    const p = (source as THREE.CylinderGeometry).parameters;
    const flat = source.type === 'CylinderGeometry' && !p.openEnded && p.radiusTop === p.radiusBottom && p.height < p.radiusTop * 0.3;
    if (!flat || p.radiusTop < 0.08 * this.u) return super.shine(source, color, Math.min(power, 3.2), pos, rot);
    const { radiusTop: r, height } = p;
    const disc = new THREE.RingGeometry(0, r, 28, 7).rotateX(-Math.PI / 2).translate(0, height / 2, 0).toNonIndexed();
    const at = disc.getAttribute('position');
    const [a, b] = [this.own() * 9, this.own() * 9];
    super.shine(disc, color, 1, pos, rot);
    const ink = this.glowing[this.glowing.length - 1].getAttribute('color');
    for (let i = 0; i < at.count; i++) {
      const [x, z] = [at.getX(i) / r, at.getZ(i) / r];
      const d = Math.hypot(x, z);
      const lump = 0.5 + 0.5 * Math.sin(x * 9 + a + Math.sin(z * 7 + b) * 1.6) * Math.sin(z * 8 + b + Math.sin(x * 6 + a) * 1.4);
      const k = Math.min(power, 2.4) * (0.12 + 0.75 * lump * lump) * (1 - 0.8 * d * d);
      // Plus c'est chaud, plus ça tire au jaune.
      ink.setXYZ(i, ink.getX(i) * k, ink.getY(i) * k * (0.65 + 0.7 * lump * (1 - d)), ink.getZ(i) * k * (0.6 + 0.4 * lump));
    }
  }

  /** Une vraie toile : lourde, plissée, plus longue par endroits, percée et effilochée en bas. */
  override cloth(w: number, h: number, mat: Mat, pos: V3, rot?: V3) {
    // Teinture passée, crasse et poussière : le tissu ne brille pas.
    const faded = matte(`#${new THREE.Color(mat.c).lerp(GRIME, 0.42).getHexString()}`);
    // La pièce compte sur ces tirages-là : on les dépense comme avant.
    new Batch(this.shared).cloth(w, h, mat, pos, rot);
    const [nx, ny] = [18, 14];
    const { own } = this;
    const [p1, p2, p3] = [own() * 6, own() * 6, own() * 6];
    const deep = Math.min(w, h) * 0.075;
    const grid = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => {
      const [s, t] = [i / nx, j / ny];
      const hem = j === ny ? (own() ** 2) * h * 0.13 : 0;
      // Accrochée en quatre points : entre deux, le bord pend.
      const slack = Math.sin(s * Math.PI * 3) ** 2 * h * 0.05 * (1 - t * 0.5);
      const fold = Math.sin(s * 11 + p1 + Math.sin(t * 2.4 + p2) * 1.1) * (0.35 + t) + Math.sin(s * 23 + p3 - t * 3) * 0.35 * t + Math.sin(t * 5 + s * 3 + p2) * 0.5 * t;
      return new THREE.Vector3((s - 0.5) * w * (1 - t * 0.1) + fold * deep * 0.25, -t * h * (1 - 0.05 * Math.sin(s * 5 + p1)) + hem - slack, fold * deep + 0.004 * w);
    }));
    const [hx, hy] = [2 + Math.floor(own() * (nx - 5)), 5 + Math.floor(own() * 5)];
    const [out, uv]: [number[], number[]] = [[], []];
    for (const side of [1, -1]) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (Math.abs(i - hx) + Math.abs(j - hy) < 2 || (j > ny - 3 && (i * 7 + hx) % 11 === 0)) continue;
      const c = [[j, i], [j + 1, i], [j + 1, i + 1], [j, i], [j + 1, i + 1], [j, i + 1]];
      for (const [r, k] of side > 0 ? c : [c[0], c[2], c[1], c[3], c[5], c[4]]) {
        const g = grid[r][k];
        out.push(g.x, g.y, g.z + (side < 0 ? -0.008 * w : 0));
        uv.push(r * (nx + 1) + k);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    geo.computeVertexNormals();
    // Lissée par nœud : du tissu, pas du papier plié.
    const n = geo.getAttribute('normal');
    const half = uv.length / 2;
    for (const start of [0, half]) {
      const sum = new Map<number, THREE.Vector3>();
      for (let k = start; k < start + half; k++) sum.set(uv[k], (sum.get(uv[k]) ?? new THREE.Vector3()).add(new THREE.Vector3().fromBufferAttribute(n, k)));
      for (const s of sum.values()) s.normalize();
      for (let k = start; k < start + half; k++) n.setXYZ(k, ...(sum.get(uv[k])!.toArray() as V3));
    }
    this.extra(() => {
      super.add(geo, faded, pos, rot);
      this.at(placed(pos, rot), () => {
        for (let i = 0; i < 4; i++) super.cyl(0.02 * w, 0.02 * w, 0.02 * w, BOLT, [(i / 3 - 0.5) * w * 0.97, -h * 0.012, 0.01 * w], 'z', 8);
      });
    });
  }
}
