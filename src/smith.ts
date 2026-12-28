import * as THREE from 'three';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, type Mat, type V3 } from './parts';
import { seeded, type Rng } from './random';

const BOLT = metal('#6a6b6c', 0.6, 'bare');
const SOOTED = matte('#0b0b0c');
const GRIME = new THREE.Color('#5b4a36');
const LEAD = metal('#2a2826', 0.8, 'cast');

const SIZED = new THREE.Vector3();
/** Une tête de vis : six pans et un dessus. Le dessous ne se voit jamais. */
const HEX = new THREE.CylinderGeometry(0.86, 1, 1, 6, 1, true).toNonIndexed();
const HEAD = (() => {
  // Le dessus en quatre triangles : il y en a des milliers.
  const top = new THREE.CircleGeometry(0.86, 6, Math.PI / 6).rotateX(-Math.PI / 2).translate(0, 0.5, 0);
  top.setIndex([1, 2, 3, 1, 3, 4, 1, 4, 5, 1, 5, 6]);
  const geo = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const [a, b] = [HEX, top.toNonIndexed()].map((g) => g.getAttribute(name).array as Float32Array);
    const all = new Float32Array(a.length + b.length);
    all.set(a);
    all.set(b, a.length);
    geo.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return geo;
})();

/** Une couronne de boulons autour de Y, à la hauteur `y`, têtes vers `up`. */
function bolts(b: Batch, n: number, r: number, size: number, y: number, up = 1) {
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    b.at(placed([Math.cos(a) * r, y + size * 0.4 * up, Math.sin(a) * r], [up > 0 ? 0 : Math.PI, a, 0]).scale(SIZED.set(size, size * 0.9, size)), () => b.add(HEAD, BOLT));
  }
}

/** Trois dents usées, base en 0, pointe en 1 : elles ont mordu, elles ont ripé, l'une a cassé. Section aplatie, bout en ciseau. */
const CLAWS = [[0.16, 0.14, 0.24], [-0.12, 0.24, 0.32], [0.05, 0.5, 0.6]].map(([bend, tip, edge], k) => {
  const rng = seeded(61 + k);
  const [rows, sides] = [6, 8];
  const [out, index]: [number[], number[]] = [[], []];
  for (let i = 0; i <= rows; i++) for (let j = 0; j < sides; j++) {
    const t = i / rows;
    const a = (j / sides) * Math.PI * 2 + 0.39;
    const [wide, deep] = [1 - (1 - edge) * t ** 1.3, 0.92 - (0.92 - tip) * t ** 0.85];
    const nick = 1 - rng() * 0.12 * t;
    const [c, d] = [Math.cos(a), Math.sin(a)].map((v) => Math.sign(v) * Math.abs(v) ** 0.7);
    out.push(c * wide * nick, i === rows ? 1 - rng() * 0.1 * (k + 1) : t, d * deep * nick + bend * t * t * 2);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < sides; j++) {
    const [p, q, r, s] = [i * sides + j, i * sides + ((j + 1) % sides), (i + 1) * sides + ((j + 1) % sides), (i + 1) * sides + j];
    index.push(p, r, q, p, s, r);
  }
  for (let j = 1; j < sides - 1; j++) index.push(rows * sides, rows * sides + j + 1, rows * sides + j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.setIndex(index);
  // Des facettes adoucies : les bords s'arrondissent, le bout reste net.
  geo.computeVertexNormals();
  return geo.toNonIndexed();
});

/** Couleurs d'un lit de braises : `x`, `z` de -1 à 1. */
function smoulder(ink: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute, spots: Float32Array, power: number, a: number, b: number, round: boolean) {
  const color = ink as THREE.BufferAttribute;
  // Des charbons tassés : chacun sa chaleur, et le feu qui passe dans les fentes.
  const rng = seeded(Math.round((a * 97 + b) * 1000));
  const coals = Array.from({ length: 30 }, () => [rng() * 2.4 - 1.2, rng() * 2.4 - 1.2, rng()]);
  for (let i = 0; i < color.count; i++) {
    const [x, z] = [spots[i * 2], spots[i * 2 + 1]];
    let [near, next, own] = [9, 9, 0];
    for (const [cx, cz, hot] of coals) {
      const g = Math.hypot(x - cx, z - cz);
      if (g < near) [near, next, own] = [g, near, hot];
      else if (g < next) next = g;
    }
    const d = round ? Math.min(1, Math.hypot(x, z)) : Math.max(Math.abs(x), Math.abs(z)) ** 3;
    const lump = Math.max(own ** 1.6 * 0.8, 1 - THREE.MathUtils.smoothstep(next - near, 0, 0.13));
    const k = Math.min(power, 2.4) * (0.1 + 0.7 * lump * lump) * (1 - 0.85 * d * d);
    // Plus c'est chaud, plus ça tire au jaune.
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k * (0.6 + 0.7 * lump * (1 - d)), color.getZ(i) * k * 0.7);
  }
}

/** Un regard sur une cuve : du liquide trouble aux deux tiers, un dépôt au fond, une ligne d'écume, du verre noirci au-dessus. */
function murk(ink: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute, spots: Float32Array, power: number) {
  const color = ink as THREE.BufferAttribute;
  for (let i = 0; i < color.count; i++) {
    const [x, y] = [spots[i * 2], -spots[i * 2 + 1]];
    const line = 0.22 + 0.05 * Math.sin(x * 5);
    const edge = 1 - 0.75 * Math.min(1, Math.hypot(x, y)) ** 3;
    const k = power * edge * (y > line + 0.1 ? 0.07 : y > line - 0.04 ? 0.85 : 0.16 + 0.42 * (y + 1) * (0.8 + 0.2 * Math.sin(x * 7 + y * 4)));
    color.setXYZ(i, color.getX(i) * k + 0.004, color.getY(i) * k + 0.004, color.getZ(i) * k + 0.003);
  }
}

/** Un phare : le verre strié est sale, seule l'ampoule éclaire vraiment. */
function lens(ink: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute, spots: Float32Array, power: number) {
  const color = ink as THREE.BufferAttribute;
  for (let i = 0; i < color.count; i++) {
    const [x, z] = [spots[i * 2], spots[i * 2 + 1]];
    const d = Math.min(1, Math.hypot(x, z));
    const k = Math.min(power, 2.6) * (0.07 + 0.95 * Math.exp(-d * d * 11) + 0.16 * (1 - d) * (0.6 + 0.4 * Math.sin(x * 26)) + (d > 0.8 && d < 0.95 ? 0.07 : 0));
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k);
  }
}

/**
 * Le même établi que Batch, tenu par un chaudronnier : un tube a des brides et leurs boulons, une poutre est un profilé laminé,
 * une vitre a des petits bois et des carreaux noircis, une dent est emmanchée dans son sabot, une bâche a des plis.
 * Tout ce qui s'ajoute tire au sort chez lui : la suite des tirages de la pièce, elle, ne bouge pas d'un cran.
 */
export class Smith extends Batch {
  private own: Rng;
  /** `unit` : combien vaut, ici, un mètre de machine de taille 1. */
  constructor(private shared: Rng, seed: number, private unit = 1) {
    super(shared);
    this.own = seeded(seed * 977 + 13);
  }

  /** La même mesure, dans le repère où l'on dessine. */
  private get u() {
    return this.unit / (Math.cbrt(Math.abs(this.frame.determinant())) || 1);
  }
  /** Dessine un détail en plus, sans rien changer ni aux tirages de la pièce ni à son relief. */
  extra(draw: (b: Batch) => void) {
    this.trim(draw);
  }

  override cyl(top: number, bottom: number, h: number, mat: Mat, pos: V3, axis: 'x' | 'y' | 'z' | V3 = 'y', sides = 12) {
    const { u } = this;
    const [r, thin] = [Math.max(top, bottom), Math.min(top, bottom)];
    if (h <= 0) return super.cyl(top, bottom, h, mat, pos, axis, sides);
    // Un croc : emmanché dans un sabot, émoussé, jamais deux pareils.
    if (thin < r * 0.12 && sides <= 8 && h > r * 1.6 && mat.m) {
      const up = top < bottom ? 1 : -1;
      const { own } = this;
      const [k, long, turn, lean] = [Math.floor(own() ** 1.5 * 3), 0.82 + own() * 0.24, (own() - 0.5) * 0.9 + (own() < 0.3 ? Math.PI : 0), (own() - 0.5) * 0.2];
      this.along(this, pos, axis, () => {
        this.at(placed([0, (-up * h) / 2, 0], [up > 0 ? lean : Math.PI + lean, turn, 0]).scale(SIZED.set(r, h * long * (k === 2 ? 0.72 : 1), r)), () => super.add(CLAWS[k], mat));
        this.extra((kit) => {
          kit.cyl(r * (up > 0 ? 1.05 : 1.3), r * (up > 0 ? 1.3 : 1.05), h * 0.24, LEAD, [0, -up * 0.38 * h, 0], 'y', 8);
          kit.cyl(r * 0.16, r * 0.16, r * 2.7, BOLT, [0, -up * 0.38 * h, 0], 'x', 6);
        });
      });
      return;
    }
    const round = sides <= 8 ? sides : Math.max(sides, r > 0.3 * u ? 26 : r > 0.12 * u ? 18 : sides);
    const tube = h > r * 0.9 && r > 0.1 * u && thin > r * 0.6;
    super.cyl(top, bottom, h, mat.m && !mat.p && tube ? { ...mat, p: -Math.min(0.11 * u, r * 0.5) } : mat, pos, axis, round);
    if (!mat.m || sides <= 8) return;
    this.extra((kit) => this.along(kit, pos, axis, () => {
      if (tube) {
        const lip = Math.min(0.05 * u, h * 0.09);
        const out = Math.min(0.045 * u, r * 0.22);
        const n = r > 0.45 * u ? 12 : r > 0.25 * u ? 8 : 6;
        for (const s of [-1, 1]) {
          const at = s > 0 ? top : bottom;
          kit.cyl(at + out, at + out, lip, IRON, [0, (s * (h - lip)) / 2, 0], 'y', Math.min(round, 20));
          if (r > 0.15 * u) bolts(kit, n, at + out * 0.45, Math.min(0.02 * u, out * 0.5), s * (h / 2 - lip), -s);
        }
        // Le couvre-joint de la virole : une tôle roulée a toujours une couture.
        if (r > 0.17 * u && top === bottom) {
          const a = this.own() * Math.PI * 2;
          kit.box(0.075 * u, h - lip * 2, 0.02 * u, { ...mat, p: -0.05 * u }, [Math.sin(a) * r, 0, Math.cos(a) * r], [0, a, 0]);
        }
      } else if (r > 0.17 * u && h < r * 0.7) {
        const size = Math.min(0.026 * u, r * 0.09);
        for (const s of [-1, 1]) bolts(kit, r > 0.45 * u ? 12 : r > 0.25 * u ? 8 : 6, (s > 0 ? top : bottom) - size * 1.7, size, (s * h) / 2, s);
      }
    }));
  }
  private along(b: Batch, pos: V3, axis: 'x' | 'y' | 'z' | V3, draw: () => void) {
    b.at(placed(pos, axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'y' ? [0, 0, 0] : axis === 'z' ? [Math.PI / 2, 0, 0] : axis), draw);
  }

  override box(w: number, h: number, d: number, mat: Mat, pos: V3, rot?: V3) {
    const { u } = this;
    const [a, b, c] = [w, h, d].sort((x, y) => x - y);
    if (!mat.m || b < 0.16 * u) return super.box(w, h, d, mat, pos, rot);
    // Des rivets au bord : c'est le shader qui les fait, ils ne coûtent rien.
    super.box(w, h, d, mat.p ? mat : { ...mat, p: -Math.min(0.13 * u, b * 0.3) }, pos, rot);
    if (a < 0.2 * u || c > 6 * u || c > b * 4) return;
    this.extra((kit) => kit.at(placed(pos, rot), () => {
      // Une caisse : un couvercle qui déborde, un socle, et des ouïes sur un flanc.
      const lip = 0.03 * u;
      kit.box(w + lip * 1.6, lip, d + lip * 1.6, mat, [0, h / 2 - lip * 0.2, 0]);
      kit.box(w + lip, lip * 1.4, d + lip, IRON, [0, -h / 2 + lip * 0.7, 0]);
      if (b < 0.3 * u) return;
      const side = this.own() < 0.5 ? 1 : -1;
      const n = Math.min(6, Math.floor((h * 0.5) / (0.06 * u)));
      const long = Math.min(w * 0.55, 0.42 * u);
      for (let i = 0; i < n; i++) kit.box(long, 0.012 * u, 0.05 * u, IRON, [w * 0.12 * side, (i - (n - 1) / 2) * 0.06 * u, (side * d) / 2], [side * 0.6, 0, 0]);
    }));
  }

  /** Une poutre : un profilé en I quand elle est forte, une cornière quand elle est mince. */
  override beam(a: V3, b: V3, size: number, mat: Mat, round = false) {
    const { u } = this;
    if (round || size < 0.035 * u) return super.beam(a, b, size, mat, round);
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const long = from.distanceTo(to);
    if (long < 0.05) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.at(new THREE.Matrix4().compose(from.lerp(to, 0.5), q, new THREE.Vector3(1, 1, 1)), () => {
      const strong = size > 0.075 * u;
      const web = size * (strong ? 0.16 : 0.24);
      // La semelle prend les deux tirages que prenait la poutre pleine.
      super.box(size, long, web, mat, [0, 0, strong ? (size - web) / 2 : (web - size) / 2]);
      this.extra((kit) => {
        if (!strong) return kit.box(web, long, size - web, mat, [(web - size) / 2, 0, web / 2]);
        kit.box(size, long, web, mat, [0, 0, (web - size) / 2]);
        kit.box(web, long, size - web * 2, mat, [0, 0, 0]);
        // Les platines qui la boulonnent à chaque bout.
        if (long > size * 5) for (const s of [-1, 1]) kit.box(size * 1.5, size * 1.3, size * 1.12, { ...IRON, p: -size * 0.45 }, [0, s * (long / 2 - size * 0.65), 0]);
      });
    });
  }

  override tube(points: V3[], radii: number[], mat: Mat, steps = 12, sides = 7) {
    const { u } = this;
    const r = radii[0];
    if (r < 0.022 * u) return super.tube(points, radii, mat, steps, sides);
    super.tube(points, radii, mat, Math.round(steps * 1.3), Math.max(sides, r > 0.1 * u ? 14 : 9));
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const marks = curve.getLength() > r * 14 ? [0.02, 0.34, 0.68, 0.98] : [0.02, 0.98];
    this.extra((kit) => marks.forEach((t, i) => {
      const last = i === marks.length - 1;
      const wide = THREE.MathUtils.lerp(r, radii[radii.length - 1], t);
      q.setFromUnitVectors(up, curve.getTangentAt(t));
      kit.at(new THREE.Matrix4().compose(curve.getPointAt(t), q, one), () => {
        // Une durite a des colliers ; un tuyau de fer, des brides accolées.
        if (!mat.m) return kit.cyl(wide * 1.16, wide * 1.16, wide * 0.5, BOLT, [0, 0, 0], 'y', 10);
        const lip = wide * 0.24;
        for (const s of i && !last && wide > 0.085 * u ? [-1, 1] : [0]) kit.cyl(wide * 1.42, wide * 1.42, lip, IRON, [0, s * lip * 0.62, 0], 'y', wide > 0.08 * u ? 14 : 8);
        if (wide > 0.085 * u) bolts(kit, 6, wide * 1.23, wide * 0.11, lip * (i && !last ? 1.12 : 0.5));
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
    // Du feu plutôt que du verre : un lit de braises sous une grille.
    if (new THREE.Color(color).g < 0.25) return this.at(placed(pos, rot), () => {
      for (const s of [-1, 1]) {
        const bed = new THREE.PlaneGeometry(a, b, 18, 14).toNonIndexed();
        const at = bed.getAttribute('position') as THREE.BufferAttribute;
        const spots = new Float32Array(at.count * 2);
        for (let k = 0; k < at.count; k++) {
          const [x, y] = [at.getX(k), at.getY(k)];
          spots.set([(x * 2) / a, (y * 2) / b], k * 2);
          at.setXYZ(k, ...v(x, y, (s * t) / 2));
        }
        // Retournée si besoin, pour regarder dehors.
        if ((thin === 1 ? -s : s) < 0) for (let k = 0; k < at.count; k += 3) {
          const [q, w2] = [new THREE.Vector3().fromBufferAttribute(at, k + 1), new THREE.Vector3().fromBufferAttribute(at, k + 2)];
          at.setXYZ(k + 1, ...(w2.toArray() as V3));
          at.setXYZ(k + 2, ...(q.toArray() as V3));
          const [m0, m1] = [spots[k * 2 + 2], spots[k * 2 + 3]];
          spots.copyWithin(k * 2 + 2, k * 2 + 4, k * 2 + 6);
          spots.set([m0, m1], k * 2 + 4);
        }
        super.shine(bed, color, 1);
        smoulder(this.glowing[this.glowing.length - 1].getAttribute('color'), spots, power * 1.1, this.own() * 9, this.own() * 9, false);
      }
      this.extra((kit) => {
        const [long, short] = a > b ? [a, b] : [b, a];
        const lay = (x: number, y: number, z: number) => (a > b ? v(x, y, z) : v(y, x, z));
        const n = Math.min(14, Math.max(3, Math.round(long / (0.13 * u))));
        for (let k = 0; k <= n; k++) kit.box(...lay(0.03 * u, short * 1.03, t + 0.05 * u), LEAD, lay((k / n - 0.5) * long, 0, 0));
        for (const y of [-0.5, 0, 0.5]) kit.box(...lay(long * 1.03, 0.035 * u, t + 0.07 * u), LEAD, lay(0, y * short, 0));
      });
    });
    this.at(placed(pos, rot), () => this.extra((kit) => {
      kit.box(...v(a, b, t * 0.5), SOOTED, [0, 0, 0]);
      for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) {
        const luck = this.own();
        if (luck < 0.16) continue;
        // La crasse vient du bas : le haut du carreau laisse mieux passer.
        super.light(...v((a / nx) * 0.94, (b / ny) * 0.94, t * 0.9), color, Math.min(power, 2) * (0.16 + 0.5 * luck * luck + 0.1 * (y / ny)), v(((x + 0.5) / nx - 0.5) * a, ((y + 0.5) / ny - 0.5) * b, 0));
      }
      const bar = Math.min(0.022 * u, a * 0.1, b * 0.1);
      for (let x = 0; x <= nx; x++) kit.box(...v(x % nx ? bar * 0.7 : bar * 1.7, b + bar, t + bar * (x % nx ? 1 : 2)), LEAD, v((x / nx - 0.5) * a, 0, 0));
      for (let y = 0; y <= ny; y++) kit.box(...v(a + bar, y % ny ? bar * 0.7 : bar * 1.7, t + bar * (y % ny ? 1 : 2)), LEAD, v(0, (y / ny - 0.5) * b, 0));
    }));
  }

  /** Un charbon : une croûte grise, le feu dans les cassures. */
  private coal(r: number, color: string, power: number, pos: V3) {
    const { own } = this;
    const geo = new THREE.IcosahedronGeometry(r, 2);
    const at = geo.getAttribute('position') as THREE.BufferAttribute;
    const [a, b, c] = [own() * 6, own() * 6, own() * 6];
    const lump = (x: number, y: number, z: number) => 1 + 0.24 * Math.sin(x * 5 / r + a) * Math.sin(y * 4 / r + b) + 0.14 * Math.sin(z * 7 / r + c);
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const k = lump(x, y, z);
      at.setXYZ(i, x * k, y * k * 0.8, z * k);
    }
    const under = Float32Array.from({ length: at.count }, (_, i) => Math.max(0, -at.getY(i) / r));
    // Le même point du charbon garde sa chaleur d'une facette à l'autre.
    const seeds = Float32Array.from({ length: at.count }, (_, i) => 0.5 + 0.5 * Math.sin(at.getX(i) * 9 / r + a * 3) * Math.sin(at.getZ(i) * 8 / r + b * 3 + at.getY(i) * 5 / r));
    super.shine(geo, color, 1, pos);
    const ink = this.glowing[this.glowing.length - 1].getAttribute('color') as THREE.BufferAttribute;
    for (let i = 0; i < ink.count; i++) {
      // Cendre grise dessus, rouge sombre dessous, et le feu dans quelques creux.
      const v = seeds[i];
      const k = power * (0.16 * under[i] + 0.55 * Math.max(0, v - 0.62) * 2.6);
      const ash = 0.016 + 0.05 * (1 - v) * (1 - under[i]);
      ink.setXYZ(i, ink.getX(i) * k + ash, ink.getY(i) * k * (0.4 + v * 0.7) + ash * 0.9, ink.getZ(i) * k * 0.5 + ash * 0.82);
    }
  }

  /** Une gueule de feu vue de face : des braises, pas un disque de lumière. Le reste brille moins fort qu'avant. */
  override shine(source: THREE.BufferGeometry, color: string, power: number, pos: V3 = [0, 0, 0], rot?: V3) {
    const p = (source as THREE.CylinderGeometry).parameters;
    const flat = source.type === 'CylinderGeometry' && !p.openEnded && p.radiusTop === p.radiusBottom && p.height < p.radiusTop * 0.3;
    if (source.type === 'IcosahedronGeometry') return this.coal((source as THREE.IcosahedronGeometry).parameters.radius, color, power, pos);
    if (source.type === 'SphereGeometry') {
      // Une ampoule : le filament au milieu, le verre fumé vers le culot.
      const { radius } = (source as THREE.SphereGeometry).parameters;
      const bulb = source.toNonIndexed();
      const y = bulb.getAttribute('position');
      const heat = Float32Array.from({ length: y.count }, (_, i) => 0.22 + 0.78 * Math.exp(-(((y.getY(i) / radius) * 1.7 + 0.2) ** 2)));
      super.shine(bulb, color, Math.min(power, 2.6), pos, rot);
      const ink = this.glowing[this.glowing.length - 1].getAttribute('color') as THREE.BufferAttribute;
      for (let i = 0; i < ink.count; i++) ink.setXYZ(i, ink.getX(i) * heat[i], ink.getY(i) * heat[i], ink.getZ(i) * heat[i]);
      return;
    }
    if (!flat || p.radiusTop < 0.08 * this.u) return super.shine(source, color, Math.min(power, 3.2), pos, rot);
    const { radiusTop: r, height } = p;
    const disc = new THREE.RingGeometry(0, r, 34, 10).rotateX(-Math.PI / 2).translate(0, height / 2, 0).toNonIndexed();
    const at = disc.getAttribute('position');
    // Relevé avant que `shine` ne déplace le disque.
    const spots = Float32Array.from({ length: at.count * 2 }, (_, i) => (i % 2 ? at.getZ(i >> 1) : at.getX(i >> 1)) / r);
    super.shine(disc, color, 1, pos, rot);
    if (new THREE.Color(color).g > 0.4) return lens(this.glowing[this.glowing.length - 1].getAttribute('color'), spots, power);
    const { r: red, g: green } = new THREE.Color(color);
    if (green > red) return murk(this.glowing[this.glowing.length - 1].getAttribute('color'), spots, power);
    smoulder(this.glowing[this.glowing.length - 1].getAttribute('color'), spots, power, this.own() * 9, this.own() * 9, true);
    if (r < 0.13 * this.u) return;
    // La grille du foyer, un barreau tordu.
    this.extra((kit) => kit.at(placed(pos, rot), () => {
      const bent = Math.floor(this.own() * 5);
      for (let i = 0; i < 5; i++) {
        const x = ((i - 2) / 2.6) * r;
        kit.box(r * 0.09, r * 0.1, Math.sqrt(r * r - x * x) * 2, LEAD, [x, height / 2 + r * 0.08, 0], [0, i === bent ? 0.13 : 0, 0]);
      }
      kit.box(r * 2, r * 0.08, r * 0.1, LEAD, [0, height / 2 + r * 0.15, 0]);
    }));
  }

  /** Une vraie toile : lourde, plissée, plus longue par endroits, percée et effilochée en bas. */
  override cloth(w: number, h: number, mat: Mat, pos: V3, rot?: V3) {
    // Teinture passée, crasse et poussière : le tissu ne brille pas.
    const faded = { ...matte(`#${new THREE.Color(mat.c).lerp(GRIME, 0.42).getHexString()}`), thin: true };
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
    this.extra((kit) => {
      kit.add(geo, faded, pos, rot);
      kit.at(placed(pos, rot), () => {
        for (let i = 0; i < 4; i++) kit.cyl(0.02 * w, 0.02 * w, 0.02 * w, BOLT, [(i / 3 - 0.5) * w * 0.97, -h * 0.012, 0.01 * w], 'z', 8);
      });
    });
  }
}

/**
 * Un grand pan de tôle n'est jamais une seule tôle : des viroles d'un homme de haut, à joints décalés, rapiécées, une arrachée de temps en temps.
 * Posé dans le plan XY, face vers +Z ; `tall` est la hauteur d'une virole.
 */
export function cladding(kit: Batch, rng: Rng, w: number, h: number, tall: number, mats: Mat[], at: V3, rot: V3 = [0, 0, 0]) {
  kit.at(placed(at, rot), () => {
    const rows = Math.max(1, Math.round(h / tall));
    const high = h / rows;
    for (let r = 0; r < rows; r++) {
      const y = -h / 2 + (r + 0.5) * high;
      const course = mats[Math.floor(rng() ** 1.7 * mats.length)];
      for (let x = -w / 2 - rng() * tall; x < w / 2;) {
        const long = tall * (1.1 + rng() * 1.3);
        const [a, b] = [Math.max(x, -w / 2), Math.min(x + long, w / 2)];
        x += long;
        if (b - a < tall * 0.12) continue;
        const luck = rng();
        const p: V3 = [(a + b) / 2, y, 0.02 * tall * (r % 2) + rng() * 0.02 * tall];
        if (luck < 0.045) {
          // Arrachée : on voit les membrures.
          kit.box(b - a, high, 0.02 * tall, SOOTED, p);
          for (let k = 0; k < 2; k++) kit.box(0.07 * tall, high, 0.05 * tall, RUSTY, [a + (b - a) * (0.3 + k * 0.4), y, 0.03 * tall]);
          continue;
        }
        const mat = luck < 0.7 ? course : mats[Math.floor(rng() * mats.length)];
        kit.box(b - a + 0.03 * tall, high * 1.05, 0.045 * tall, { ...mat, p: -0.1 * tall }, p, [luck > 0.95 ? -0.09 : 0, 0, luck > 0.9 ? (rng() - 0.5) * 0.03 : 0]);
        if (luck > 0.84 && luck < 0.92) kit.box((b - a) * 0.4, high * 0.45, 0.05 * tall, { ...RUSTY, p: -0.08 * tall }, [p[0] + (rng() - 0.5) * (b - a) * 0.4, y + (rng() - 0.5) * high * 0.4, 0.045 * tall], [0, 0, (rng() - 0.5) * 0.25]);
      }
    }
  });
}

/** Une rangée de hublots le long de X, face vers +Z : tout petits, inégaux, souvent éteints. C'est à eux qu'on mesure le reste. */
export function deadlights(b: Smith, rng: Rng, n: number, gap: number, r: number, at: V3, rot: V3 = [0, 0, 0]) {
  b.at(placed(at, rot), () => {
    for (let i = 0; i < n; i++) {
      if (rng() < 0.16) continue;
      const x = (i - (n - 1) / 2) * gap;
      b.trim((kit) => {
        kit.cyl(r * 1.5, r * 1.6, r * 0.5, IRON, [x, 0, 0], 'z', 14);
        kit.cyl(r, r, r * 0.54, DARK, [x, 0, 0.01], 'z', 12);
        if (rng() < 0.3) kit.box(r * 2.6, r * 0.24, r * 1.2, RUSTY, [x, r * 1.6, r * 0.5], [0.2, 0, 0]);
      });
      if (rng() < 0.55) b.shine(new THREE.CircleGeometry(r * 0.86, 10), rng() < 0.8 ? '#e08a3a' : '#c9b98a', 0.35 + rng() * 0.75, [x, 0, r * 0.3]);
    }
  });
}

/**
 * Les petits ouvriers montés sur les machines : ni tête ni yeux. Un tronc, un moteur en travers, une tôle de garde en biais,
 * et une seule lampe à l'épaule, du côté `s`. Tronc centré en y = 0,62, face vers +Z.
 */
export function outfit(b: Batch, s: number) {
  b.shine(new THREE.SphereGeometry(0.028, 8, 6), '#ffb45a', 1.6, [s * 0.25, 0.93, 0.17]);
  b.trim((k) => {
    k.cyl(0.055, 0.035, 0.09, LEAD, [s * 0.25, 0.93, 0.13], [Math.PI / 2, 0, 0], 12);
    k.beam([s * 0.17, 0.8, 0.02], [s * 0.25, 0.92, 0.1], 0.025, IRON);
    k.box(0.32, 0.26, 0.022, { ...RUSTY, p: -0.04 }, [-s * 0.05, 0.74, 0.25], [-0.2, s * 0.16, s * 0.1]);
    for (let i = 0; i < 4; i++) k.cyl(0.14, 0.14, 0.012, IRON, [-0.12 + i * 0.08, 1, 0], 'x', 16);
    k.cyl(0.065, 0.065, 0.36, metal('#6a4a34', 0.6), [-s * 0.1, 0.68, -0.27], 'y', 12);
    k.tube([[-s * 0.1, 0.88, -0.27], [-s * 0.3, 0.98, -0.12], [-s * 0.26, 0.84, 0.06], [-s * 0.12, 0.9, 0.12]], [0.016], matte('#1c1b1a'), 12, 6);
  });
}
