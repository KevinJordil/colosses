import * as THREE from 'three';
import { Half, packed } from './half';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { kiln } from './kiln';
import { decals, DECALS, glow, grit, OVERLAY, type Decal } from './materials';
import { seeded, type Rng } from './random';
import { THIN } from './translucent';

/** Les métaux que le shader sait distinguer. */
export const FINISH = { painted: 1, cast: 2, zinc: 3, brass: 4, burnt: 5, bare: 6 } as const;
export type Finish = keyof typeof FINISH;

/** Couleur, métal (0 ou 1), rouille ou usure (0 à 1), finition, tôlerie. */
export interface Mat {
  c: string;
  m: number;
  r: number;
  f?: Finish;
  /** Hauteur des tôles rivetées, en mètres ; négatif : rivets au bord seulement, espacés d'autant. */
  p?: number;
  /** Une toile mince : le jour passe au travers (translucent.ts). */
  thin?: boolean;
}
export const metal = (c: string, r = 0.5, f: Finish = 'painted', p = 0): Mat => ({ c, m: 1, r, f, p });
export const matte = (c: string): Mat => ({ c, m: 0, r: 0 });
/** La même matière, avec ses rivets. */
export const riveted = (mat: Mat, p: number): Mat => ({ ...mat, p });

export const IRON = metal('#54565a', 0.42, 'cast');
export const DARK = metal('#1d1e20', 0.3, 'cast');
export const RUSTY = metal('#4a3a31', 0.95);
/** Acier sombre avant tout ; les couleurs d'origine ne survivent que par endroits. */
export const SCRAP: Mat[] = [
  metal('#3d3e40', 0.5, 'cast'),
  metal('#26282b', 0.5),
  metal('#7c8386', 0.55, 'zinc'),
  metal('#8b9091', 0.8, 'zinc'),
  metal('#4a3a31', 0.95),
  metal('#5a2c20', 0.72),
  metal('#6d6a5e', 0.66),
  metal('#4a5450', 0.62),
  metal('#3a4247', 0.7),
  metal('#8d8a78', 0.7),
  metal('#7a5c22', 0.75),
];

export interface Section {
  z: number;
  y: number;
  w: number;
  h: number;
}
export type V3 = [number, number, number];

const FAR = 1000;
const AXIS: Record<'x' | 'y' | 'z', V3> = { x: [0, 0, Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0] };

export const placed = (pos: V3, rot: V3 = [0, 0, 0]) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...pos);

/** Rectangles texturés fusionnés : enseignes et pochoirs. */
export class Quads {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];

  get empty() {
    return !this.positions.length;
  }

  add(matrix: THREE.Matrix4, w: number, h: number, u: number, v: number, du: number, dv: number) {
    const uv = [[u, v], [u + du, v], [u + du, v + dv], [u, v + dv]];
    const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([a, c]) => new THREE.Vector3(a, c, 0).applyMatrix4(matrix));
    const n = new THREE.Vector3(0, 0, 1).transformDirection(matrix).toArray();
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.positions.push(...p[k].toArray());
      this.normals.push(...n);
      this.uvs.push(...uv[k]);
    }
  }

  build(material: THREE.Material) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    return new THREE.Mesh(geo, material);
  }
}

/** Distance aux bords d'un sommet : position sur la face, puis taille de la face (négative si elle fait le tour). */
type Edge = (i: number, u: number, v: number, out: Float64Array) => void;
const edged = (out: Float64Array, a: number, b: number, c: number, d: number) => {
  out[0] = a;
  out[1] = b;
  out[2] = c;
  out[3] = d;
};

/** Bords d'un cylindre : ses deux lèvres, et le tour de chaque fond. */
/** `soft` : en bas, en haut, la tôle continue dans la suivante ; ce n'est pas un bord. */
function around(top: number, bottom: number, h: number, sides: number, soft: [boolean, boolean] = [false, false]): Edge {
  const side = sides * 3 * ((top > 0 ? 1 : 0) + (bottom > 0 ? 1 : 0));
  const girth = Math.PI * (top + bottom);
  // La largeur se mesure le long de la pente : le milieu d'un fond bombé, presque plat, n'est pas un ruban d'un centimètre.
  const wide = Math.hypot(h, top - bottom);
  return (i, u, v, out) => {
    // Mesuré depuis le bord franc : sur deux octets, mille mètres plus deux centimètres font mille mètres, et l'arête grésille.
    if (i < side) return edged(out, u * girth, soft[0] ? (soft[1] ? 4 + v * wide : (1 - v) * wide) : v * wide, -girth, soft[0] || soft[1] ? FAR : wide);
    const upper = top > 0 && i < side + sides * 3;
    const r = upper ? top : bottom;
    const k = i - side - (upper || top <= 0 ? 0 : sides * 3);
    const [step, corner] = [Math.floor(k / 3), k % 3];
    const turn = corner === 2 ? step + 0.5 : step + (upper === (corner === 1) ? 1 : 0);
    edged(out, (turn / sides) * Math.PI * 2 * r, corner === 2 ? r : 0, -Math.PI * 2 * r, r * 2);
  };
}

/** Retourne une surface : on la voit de l'intérieur. */
function flip(geo: THREE.BufferGeometry) {
  // Le miroir a retourné les faces, pas les normales.
  const n = geo.getAttribute('normal');
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
}

/** Tronc de pyramide sans fond, un éventail de triangles pour dessus : le plus léger qui fasse encore un boulon. */
const peg = (sides: number, top: number, h: number) => mold(`${sides}|${top.toFixed(3)}|${h}|plot`, () => {
  const side = new THREE.CylinderGeometry(top, 1, h, sides, 1, true).translate(0, h / 2, 0).toNonIndexed();
  side.computeVertexNormals();
  const at = side.getAttribute('position').array;
  const rim = Array.from({ length: sides }, (_, i) => [Math.sin((i / sides) * Math.PI * 2) * top, h, Math.cos((i / sides) * Math.PI * 2) * top]);
  const lid = Array.from({ length: sides - 2 }, (_, i) => [...rim[0], ...rim[i + 1], ...rim[i + 2]]).flat();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...at, ...lid], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([...side.getAttribute('normal').array, ...lid.map((_, i) => (i % 3 === 1 ? 1 : 0))], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(((at.length + lid.length) / 3) * 2), 2));
  return geo;
});

/**
 * Accumule des formes puis les fusionne : une pièce rigide du colosse ne coûte
 * qu'un ou deux appels de dessin, même avec des milliers de bouts de ferraille.
 */
/** Boîtes et cylindres de référence, déjà mis à plat : une pièce n'est plus qu'un modèle étiré. */
const molds = new Map<string, THREE.BufferGeometry>();
function mold(key: string, make: () => THREE.BufferGeometry) {
  let geo = molds.get(key);
  if (!geo) {
    if (molds.size > 3000) molds.clear();
    geo = make();
    molds.set(key, (geo = geo.index ? geo.toNonIndexed() : geo));
  }
  return geo;
}
const stretched = new THREE.Matrix4();
const facing = new THREE.Matrix3();

/** Une forme demandée, pas encore moulée. */
interface Cast {
  /** Le modèle, ou de quoi le fabriquer. Sans matrice, il est déjà à sa place avec toutes ses couleurs. */
  source: THREE.BufferGeometry | (() => THREE.BufferGeometry);
  matrix: THREE.Matrix4 | null;
  edge?: Edge;
  k: number;
  finish: number;
  rust: number;
  plate: number;
  color: THREE.Color;
  shade: number;
  /** Pièce d'une roue ou d'une chenille. */
  turning?: boolean;
}
const SIZES = { position: 3, normal: 3, color: 3, aSurf: 4, aEdge: 4 } as const;
type Pour = Record<keyof typeof SIZES, Float32Array>;
/** Les mêmes couleurs reviennent des milliers de fois. */
const inks = new Map<string, THREE.Color>();
const ink = (c: string, f?: Finish) => {
  const key = f === 'painted' ? c : c + (f ?? '');
  return inks.get(key) ?? inks.set(key, f === 'painted' ? faded(new THREE.Color(c)) : new THREE.Color(c)).get(key)!;
};
/** Vingt ans de soleil et de sable : une teinte vive perd de son feu et tire vers la craie ; un gris n'y perd rien. */
function faded(c: THREE.Color) {
  const [hi, lo] = [Math.max(c.r, c.g, c.b), Math.min(c.r, c.g, c.b)];
  const vivid = THREE.MathUtils.smoothstep(hi - lo, 0.12, 0.6);
  const grey = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  // Les rouges s'éteignent en brun, plus sombres que les autres : en plein soleil, un rouge clair devient du saumon.
  const red = THREE.MathUtils.smoothstep(c.r - Math.max(c.g, c.b), 0.05, 0.3);
  c.lerp(new THREE.Color(grey * (1.02 + 0.3 * red), grey * (1 - 0.12 * red), grey * (0.94 - 0.3 * red)), 0.3 * vivid);
  const most = 0.4 - 0.13 * red;
  return c.multiplyScalar(THREE.MathUtils.lerp(1, most / Math.max(hi, most), 0.85));
}
const edges = new Float64Array(4);

/** Coule une forme à sa place dans la pièce, à partir du sommet `at`. */
function pour(shape: Cast, from: THREE.BufferGeometry, out: Pour, at: number) {
  const { matrix, edge, k, finish, rust, plate, color, shade } = shape;
  const count = from.getAttribute('position').count;
  if (!matrix) {
    for (const name of Object.keys(SIZES) as (keyof typeof SIZES)[]) out[name].set(from.getAttribute(name).array, at * SIZES[name]);
    return;
  }
  const uv = edge && from.getAttribute('uv')?.array;
  const { position, normal, color: colors, aSurf: surf, aEdge } = out;
  const r = color.r * shade, g = color.g * shade, b = color.b * shade;
  for (let i = 0, q = at * 4, t = at * 3; i < count; i++, q += 4, t += 3) {
    if (uv) {
      edge(i, uv[i * 2], uv[i * 2 + 1], edges);
      aEdge[q] = edges[0] * k;
      aEdge[q + 1] = edges[1] * k;
      aEdge[q + 2] = edges[2] * k;
      aEdge[q + 3] = edges[3] * k;
    } else {
      aEdge[q] = aEdge[q + 1] = (FAR / 2) * k;
      aEdge[q + 2] = aEdge[q + 3] = FAR * k;
    }
    surf[q] = finish;
    surf[q + 1] = rust;
    surf[q + 2] = 1;
    surf[q + 3] = plate;
    colors[t] = r;
    colors[t + 1] = g;
    colors[t + 2] = b;
  }
  const p = from.getAttribute('position').array, n = from.getAttribute('normal').array;
  const m = matrix.elements;
  const w = facing.getNormalMatrix(matrix).elements;
  for (let i = 0, o = at * 3; i < count * 3; i += 3, o += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    position[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
    position[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    position[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    const a = n[i], c = n[i + 1], e = n[i + 2];
    const nx = w[0] * a + w[3] * c + w[6] * e, ny = w[1] * a + w[4] * c + w[7] * e, nz = w[2] * a + w[5] * c + w[8] * e;
    const long = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    normal[o] = nx / long;
    normal[o + 1] = ny / long;
    normal[o + 2] = nz / long;
  }
  // Où est le haut, vu de cette face : c'est de là que coule la rouille. Rangé avec la finition, en huitaines.
  if (finish >= 1 || shape.turning) for (let i = at; i < at + count; i += 3) {
    const [q, t] = [i * 4, i * 3];
    const lay = shape.turning ? TURNING : uphill(aEdge[q + 4] - aEdge[q], aEdge[q + 5] - aEdge[q + 1], aEdge[q + 8] - aEdge[q], aEdge[q + 9] - aEdge[q + 1], position[t + 4] - position[t + 1], position[t + 7] - position[t + 1]);
    for (let c = 0; c < 12; c += 4) surf[q + c] += lay * 8;
  }
}
/** Ce qui roule n'a ni haut ni bas : le sable y colle partout. */
const TURNING = 5;
/** De quel côté de la face monte la pente : 1 et 2 le long de x, 3 et 4 le long de y, 0 si elle est à plat. */
function uphill(ax: number, ay: number, bx: number, by: number, ha: number, hb: number) {
  const det = ax * by - ay * bx;
  if (Math.abs(det) < 1e-9) return 0;
  const [gx, gy] = [(ha * by - hb * ay) / det, (hb * ax - ha * bx) / det];
  if (Math.max(Math.abs(gx), Math.abs(gy)) < 0.35) return 0;
  return Math.abs(gx) > Math.abs(gy) ? (gx > 0 ? 1 : 2) : gy > 0 ? 3 : 4;
}

/** Une pièce coulée d'un bloc, et le nombre de sommets de chacune de ses formes. */
interface Block {
  arrays: Pour;
  counts: number[];
  /** Tirage propre à chaque forme. */
  luck: number[];
}
function melt(shapes: Cast[]): Block {
  const from = shapes.map(({ source }) => {
    const geo = typeof source === 'function' ? source() : source;
    return geo.index ? geo.toNonIndexed() : geo;
  });
  const counts = from.map((g) => g.getAttribute('position').count);
  const total = counts.reduce((a, b) => a + b, 0);
  const arrays = Object.fromEntries(Object.entries(SIZES).map(([name, size]) => [name, new (packed(name))(total * size)])) as unknown as Pour;
  let at = 0;
  shapes.forEach((shape, i) => {
    pour(shape, from[i], arrays, at);
    at += counts[i];
  });
  return { arrays, counts, luck: shapes.map((s) => s.rust * 7 + s.shade) };
}

/**
 * Une géométrie qui ne se calcule que quand on la regarde : une machine entière se décrit en quelques millisecondes,
 * et ses tôles se coulent ensuite une par une, sur plusieurs images (machine.ts).
 */
class Casting extends THREE.BufferGeometry {
  constructor(make: () => { arrays: Pour; counts: number[] }) {
    super();
    const settle = (value: THREE.BufferGeometry['attributes']) => {
      kiln.forget(this);
      Object.defineProperty(this, 'attributes', { value, writable: true, configurable: true, enumerable: true });
      return value;
    };
    Object.defineProperty(this, 'attributes', {
      configurable: true,
      enumerable: true,
      set: settle,
      get: () => {
        const { arrays, counts } = make();
        // Sommets de chaque forme : de loin, loom.ts laisse tomber celles qui ne se verraient plus.
        this.userData.counts = counts;
        return settle(Object.fromEntries(Object.entries(arrays).map(([name, a]) => [name, new THREE.BufferAttribute(a, SIZES[name as keyof typeof SIZES])])));
      },
    });
    kiln.wait(this);
  }

  /** Il suffit de la regarder. */
  melt() {
    void this.attributes;
  }

  dispose() {
    kiln.forget(this);
    super.dispose();
  }
}

/**
 * Deux pièces dont les faces affleurent se disputent les mêmes pixels et scintillent : à l'écran, chacune est posée un millimètre de travers.
 * Les anneaux d'une même pièce tournée ont le même tirage, donc ils bougent ensemble. Les règles, elles, lisent les places exactes.
 */
function askew(from: Float32Array, counts: number[], luck: number[]) {
  const to = from.slice();
  let at = 0;
  counts.forEach((n, i) => {
    const off = [131.7, 337.3, 719.1].map((k) => (((luck[i] * k) % 1) - 0.5) * 0.004);
    for (const end = at + n * 3; at < end; at++) to[at] += off[at % 3];
  });
  return to;
}

/** Ne se dessine jamais. */
const PHANTOM = new THREE.MeshBasicMaterial({ visible: false });

export class Batch {
  private shapes: Cast[] = [];
  private block: Block | null = null;
  readonly glowing: THREE.BufferGeometry[] = [];
  private stencils = new Quads();
  frame = new THREE.Matrix4();
  /** À mettre avant de dessiner une pièce qui roule sur le sol : ni dessus ni dessous, du sable partout. */
  turning = false;
  /** Rivures, pièces rapportées, durites : ce qui ne fait que se voir. Tiré à part, et ignoré de tout ce qui mesure la machine. */
  private fringe: Batch | null = null;
  /** L'inverse : des formes que les règles continuent de lire, remplacées à l'écran par plus vrai qu'elles. */
  private phantom: Batch | null = null;

  constructor(private rng: Rng) {}

  /** Combien de formes pleines. */
  get filled(): number {
    return this.shapes.length + (this.phantom?.filled ?? 0) + (this.fringe?.filled ?? 0);
  }

  /** Les formes pleines, coulées ensemble une seule fois. */
  get whole(): Block {
    if (this.block?.counts.length !== this.shapes.length) this.block = melt(this.shapes);
    return this.block!;
  }

  /** Les mêmes, une par une ; elles partagent les tableaux du bloc. */
  get solid(): THREE.BufferGeometry[] {
    const { arrays, counts } = this.whole;
    let at = 0;
    return counts.map((n) => {
      const geo = new THREE.BufferGeometry();
      for (const [name, size] of Object.entries(SIZES)) geo.setAttribute(name, new THREE.BufferAttribute(arrays[name as keyof Pour].subarray(at * size, (at + n) * size), size));
      at += n;
      return geo;
    });
  }
  set solid(list: THREE.BufferGeometry[]) {
    this.block = null;
    this.shapes = list.map((source) => ({ source, matrix: null, k: 1, finish: 0, rust: 0, plate: 0, color: ink('#ffffff'), shade: 1 }));
  }

  /** Dessine du détail sans rien changer aux règles : ni le tirage au sort, ni le relief où se posent les pièces et les gens. */
  trim(draw: (b: Batch, rng: Rng) => void) {
    const fringe = (this.fringe ??= Object.assign(new Batch(seeded(9137 + this.shapes.length * 31)), { glowing: this.glowing, stencils: this.stencils }));
    fringe.frame = this.frame;
    fringe.turning = this.turning;
    draw(fringe, fringe.rng);
  }

  /** Dessine pour les règles seulement : mêmes tirages, même relief, mais rien à l'écran. `trim` montre ce qui le remplace. */
  ghost(draw: () => void) {
    const phantom = (this.phantom ??= new Batch(this.rng));
    const { shapes } = this;
    this.shapes = phantom.shapes;
    draw();
    this.shapes = shapes;
  }

  /** Ce qui compte pour les règles : les formes visibles, et celles qui ne le sont plus. */
  footprint(): (() => Block)[] {
    return this.phantom ? [this.sealed(), this.phantom.sealed()] : [this.sealed()];
  }

  at(matrix: THREE.Matrix4, draw: () => void) {
    const before = this.frame;
    this.frame = before.clone().multiply(matrix);
    draw();
    this.frame = before;
  }

  /** `local` est à nous : personne ne s'en ressert. Une `source` à fabriquer ne tire rien au sort. */
  private push(source: Cast['source'], mat: Mat, local: THREE.Matrix4, edge?: Edge, size?: V3) {
    const matrix = local.premultiply(this.frame);
    // Les bords se mesurent en vrai : une pièce réduite garde des arêtes à sa taille.
    const k = Math.cbrt(Math.abs(matrix.determinant()));
    if (size) matrix.multiply(stretched.makeScale(...size));
    const shade = 0.82 + this.rng() * 0.36;
    const rust = THREE.MathUtils.clamp(mat.r + (this.rng() - 0.5) * 0.25, 0, 1);
    this.shapes.push({ source, matrix, edge, k, finish: (mat.m ? FINISH[mat.f ?? 'painted'] : 0) + (mat.thin ? THIN : 0), rust, plate: mat.p ?? 0, color: ink(mat.c, mat.f ?? 'painted'), shade, turning: this.turning });
  }

  box(w: number, h: number, d: number, mat: Mat, pos: V3, rot?: V3) {
    const faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    const plain = w > 0 && h > 0 && d > 0;
    this.push(plain ? mold('box', () => new THREE.BoxGeometry(1, 1, 1)) : new THREE.BoxGeometry(w, h, d), mat, placed(pos, rot), (i, u, v, out) => {
      const face = faces[Math.floor(i / 6)];
      edged(out, u * face[0], v * face[1], face[0], face[1]);
    }, plain ? [w, h, d] : undefined);
  }

  /** Bloc aux flancs en pente : `kx` et `kz` disent ce qui reste de la largeur et de la profondeur en haut. */
  wedge(w: number, h: number, d: number, kx: number, kz: number, mat: Mat, pos: V3, rot?: V3) {
    const faces: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    this.push(mold(`coin|${kx}|${kz}`, () => {
      const geo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
      const at = geo.getAttribute('position');
      for (let i = 0; i < at.count; i++) if (at.getY(i) > 0) at.setXYZ(i, at.getX(i) * kx, 0.5, at.getZ(i) * kz);
      geo.computeVertexNormals();
      return geo;
    }), mat, placed(pos, rot), (i, u, v, out) => {
      const face = faces[Math.floor(i / 6)];
      edged(out, u * face[0], v * face[1], face[0], face[1]);
    }, [w, h, d]);
  }

  /** Une couronne de `n` têtes de boulons autour de Y, posées en `y` ; `up` : de quel côté elles regardent. */
  studs(n: number, r: number, size: number, y: number, mat: Mat, up: 1 | -1 = 1) {
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      this.stud(size, mat, [Math.sin(a) * r, y, Math.cos(a) * r], up > 0 ? [0, a, 0] : [Math.PI, a, 0]);
    }
  }

  /** Une tête de boulon, vers +Y : six pans et un dessus, rien dessous. */
  stud(size: number, mat: Mat, pos: V3, rot?: V3) {
    this.push(peg(6, 0.8, 0.9), mat, placed(pos, rot), undefined, [size, size, size]);
  }

  /** Un plot à pans posé sur quelque chose, vers +Y, son pied en `y` : comme `cyl`, sans le dessous que personne ne verra. */
  peg(top: number, bottom: number, h: number, mat: Mat, y: number, sides = 6) {
    this.push(peg(sides, top / bottom, 1), mat, placed([0, y, 0]), undefined, [bottom, h, bottom]);
  }

  /** Une face qui brille, dont chaque point a sa couleur : `tint(u, v)` rend du rouge, du vert, du bleu. Face vers +Z. */
  glass(w: number, h: number, nx: number, ny: number, tint: (u: number, v: number) => V3, pos: V3, rot?: V3) {
    const at = new THREE.PlaneGeometry(w, h, nx, ny).toNonIndexed().getAttribute('position').array;
    this.tinted(Array.from(at), (x, y) => tint(x / w + 0.5, y / h + 0.5), pos, rot);
  }

  /** Des triangles qui brillent, point par point. */
  tinted(points: number[], tint: (x: number, y: number) => V3, pos: V3 = [0, 0, 0], rot?: V3) {
    const geo = new THREE.BufferGeometry();
    const colors = new Half(points.length);
    for (let i = 0; i < points.length; i += 3) colors.set(tint(points[i], points[i + 1]), i);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.applyMatrix4(this.frame.clone().multiply(placed(pos, rot)));
    this.glowing.push(geo);
  }

  cyl(top: number, bottom: number, h: number, mat: Mat, pos: V3, axis: 'x' | 'y' | 'z' | V3 = 'y', sides = 12) {
    // Six ou huit pans, c'est voulu ; au-delà c'est du rond, et un gros rond ne montre pas ses pans.
    if (sides > 8) {
      const r = Math.max(top, bottom) * Math.cbrt(Math.abs(this.frame.determinant()));
      sides = Math.max(sides, r > 0.8 ? 26 : r > 0.4 ? 18 : r > 0.16 ? 14 : 0);
    }
    const plain = bottom > 0 && top >= 0 && h > 0;
    const slim = plain ? top / bottom : 0;
    this.push(plain ? mold(`${slim}|${sides}`, () => new THREE.CylinderGeometry(slim, 1, 1, sides)) : new THREE.CylinderGeometry(top, bottom, h, sides), mat, placed(pos, typeof axis === 'string' ? AXIS[axis] : axis), around(top, bottom, h, sides), plain ? [bottom, h, bottom] : undefined);
  }

  /** Virole ouverte, d'axe Y : un tronçon de cuve, de cheminée ou de cornet. */
  band(top: number, bottom: number, h: number, mat: Mat, pos: V3, axis: 'x' | 'y' | 'z' | V3 = 'y', sides = 20, inside = false) {
    const plain = bottom > 0 && top >= 0 && h > 0;
    const make = (t: number, b: number, tall: number) => {
      const geo = new THREE.CylinderGeometry(t, b, tall, sides, 1, true);
      if (inside) {
        geo.scale(-1, 1, 1);
        flip(geo);
      }
      return geo;
    };
    const slim = plain ? top / bottom : 0;
    this.push(plain ? mold(`${slim}|${sides}|${inside}`, () => make(slim, 1, 1)) : make(top, bottom, h), mat, placed(pos, typeof axis === 'string' ? AXIS[axis] : axis), around(top, bottom, h, sides), plain ? [bottom, h, bottom] : undefined);
  }

  /** Pièce tournée autour de Y : suite de [rayon, hauteur], de bas en haut. D'un seul métal, et ronde là où le profil ne casse pas. */
  lathe(profile: [number, number][], mat: Mat, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], sides = 24) {
    const steps = profile.slice(1).map(([r1, y1], i) => Math.atan2(y1 - profile[i][1], r1 - profile[i][0]));
    /** Le profil casse-t-il à ce point, ou est-ce la même tôle qui tourne ? */
    const smooth = (i: number) => i > 0 && i < steps.length && Math.abs(Math.atan2(Math.sin(steps[i] - steps[i - 1]), Math.cos(steps[i] - steps[i - 1]))) < 0.72;
    const mean = (i: number, own: number) => (smooth(i) ? Math.atan2(Math.sin(steps[i]) + Math.sin(steps[i - 1]), Math.cos(steps[i]) + Math.cos(steps[i - 1])) : own);
    this.at(placed(pos, rot), () => {
      for (let i = 1; i < profile.length; i++) {
        const [[r0, y0], [r1, y1]] = [profile[i - 1], profile[i]];
        // Un palier à plat : une couronne très mince suffit.
        const h = Math.abs(y1 - y0) < 1e-4 ? 1e-4 : y1 - y0;
        const joints: [boolean, boolean] = [smooth(i - 1), smooth(i)];
        const [low, high] = [mean(i - 1, steps[i - 1]), mean(i, steps[i - 1])];
        const lean = joints[0] || joints[1] ? [low, high] : undefined;
        const p = placed([0, y0 + h / 2, 0]);
        if (r0 > 0 && r1 >= 0 && h > 0) {
          // La normale se plie d'avance de ce que l'étirement du modèle lui fera.
          const key = lean ? lean.map((a) => Math.atan2(-Math.cos(a) * h, Math.sin(a) * r0).toFixed(3)) : [];
          this.push(mold(`${r1 / r0}|${sides}|${key.join('|')}|tour`, () => {
            const geo = new THREE.CylinderGeometry(r1 / r0, 1, 1, sides, 1, true);
            if (lean) {
              const [n, at] = [geo.getAttribute('normal'), geo.getAttribute('position')];
              const uv = geo.getAttribute('uv');
              for (let k = 0; k < n.count; k++) {
                const a = Number(key[at.getY(k) > 0 ? 1 : 0]);
                const turn = uv.getX(k) * Math.PI * 2;
                n.setXYZ(k, Math.sin(turn) * Math.cos(a), Math.sin(a), Math.cos(turn) * Math.cos(a));
              }
            }
            return geo;
          }), mat, p, around(r1, r0, h, sides, joints), [r0, h, r0]);
        } else this.band(r1, r0, h, mat, [0, y0 + h / 2, 0], 'y', sides);
        // Une seule pièce de métal : la même teinte et la même usure du bas en haut.
        const { shapes } = this;
        if (i > 1) Object.assign(shapes[shapes.length - 1], { shade: shapes[shapes.length - i].shade, rust: shapes[shapes.length - i].rust });
      }
    });
  }

  /** Tôle courbe d'après une grille de points ; vue des deux côtés si `twoSided`. */
  shell(grid: V3[][], mat: Mat, twoSided = false, flat = false) {
    const [rows, cols] = [grid.length, grid[0].length];
    // Coordonnées de tôlerie : mètres le long des lignes et des colonnes, mesurés au milieu.
    const gap = (a: V3, b: V3) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
    const along = [0];
    const up = [0];
    const [midRow, midCol] = [Math.floor(rows / 2), Math.floor(cols / 2)];
    for (let j = 1; j < cols; j++) along.push(along[j - 1] + gap(grid[midRow][j], grid[midRow][j - 1]));
    for (let i = 1; i < rows; i++) up.push(up[i - 1] + gap(grid[i][midCol], grid[i - 1][midCol]));
    const [w, h] = [along[cols - 1], up[rows - 1]];
    const make = (side: number) => {
      const p = new Float32Array(rows * cols * 3);
      const uv = new Float32Array(rows * cols * 2);
      grid.forEach((row, i) => row.forEach((q, j) => {
        p.set(q, (i * cols + j) * 3);
        uv[(i * cols + j) * 2] = along[j];
        uv[(i * cols + j) * 2 + 1] = up[i];
      }));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const index: number[] = [];
      for (let i = 0; i < rows - 1; i++) {
        for (let j = 0; j < cols - 1; j++) {
          const [a, b, c, d] = [i * cols + j, i * cols + j + 1, (i + 1) * cols + j + 1, (i + 1) * cols + j];
          if (side > 0) index.push(a, b, c, a, c, d);
          else index.push(a, c, b, a, d, c);
        }
      }
      geo.setIndex(index);
      const ready = flat ? geo.toNonIndexed() : geo;
      ready.computeVertexNormals();
      if (side < 0) {
        const [at, n] = [ready.getAttribute('position'), ready.getAttribute('normal')];
        for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i) + n.getX(i) * 0.02, at.getY(i) + n.getY(i) * 0.02, at.getZ(i) + n.getZ(i) * 0.02);
      }
      return ready;
    };
    for (const side of twoSided ? [1, -1] : [1]) this.push(() => make(side), mat, new THREE.Matrix4(), (_i, u, v, out) => edged(out, u, v, w, h));
  }

  add(geo: THREE.BufferGeometry, mat: Mat, pos: V3 = [0, 0, 0], rot?: V3) {
    this.push(geo, mat, placed(pos, rot));
  }

  /** Poutre entre deux points. */
  beam(a: V3, b: V3, size: number, mat: Mat, round = false) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const length = from.distanceTo(to);
    if (length < 0.05) return;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.at(new THREE.Matrix4().compose(from.lerp(to, 0.5), q, new THREE.Vector3(1, 1, 1)), () =>
      round ? this.cyl(size, size, length, mat, [0, 0, 0], 'y', 7) : this.box(size, length, size, mat, [0, 0, 0]),
    );
  }

  /** Tuyau, câble ou corne : le rayon varie le long du tracé. */
  tube(points: V3[], radii: number[], mat: Mat, steps = 12, sides = 7) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    // Position le long du tuyau et autour, pour les brides et les teintes de chauffe.
    let long = 0;
    const girth = Math.PI * 2 * radii[0];
    this.push(() => {
      long = curve.getLength();
      return piping(curve, radii, steps, sides);
    }, mat, new THREE.Matrix4(), (_i, u, v, out) => (v < 0 ? edged(out, FAR / 2, FAR / 2, FAR, FAR) : edged(out, u * girth, v * long, -girth, long)));
  }

  loft(sections: Section[], mat: Mat, sides = 16) {
    this.push(() => skin(sections.map((s) => ring(s, sides))), mat, new THREE.Matrix4());
  }

  /** Tôle ondulée, face vers +Z. */
  sheet(w: number, h: number, mat: Mat, pos: V3, rot?: V3, twoSided = false, pitch = 0.62) {
    const n = Math.max(2, Math.round(w / pitch));
    const p = w / n;
    const depth = p * 0.24;
    // Une onde en cinq facettes, dont les normales suivent la vraie courbe : elle paraît ronde.
    const FACETS = 5;
    const count = n * FACETS;
    const wave = (i: number) => { const a = (i / FACETS) * Math.PI * 2; return { x: -w / 2 + (i * p) / FACETS, z: depth * (0.5 - 0.5 * Math.cos(a)), lean: -(depth / p) * Math.PI * Math.sin(a) }; };
    const [out, uv, normals]: number[][] = [[], [], []];
    for (let i = 0; i < count; i++) for (const back of twoSided ? [false, true] : [false]) {
      const [a, b] = [wave(i), wave(i + 1)];
      const corners = [[a, 0], [b, 0], [b, 1], [a, 1]] as const;
      for (const k of back ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const [q, v] = corners[k];
        const long = Math.hypot(q.lean, 1) * (back ? -1 : 1);
        out.push(q.x, (v - 0.5) * h, q.z - (back ? 0.03 : 0));
        normals.push(q.lean / long, 0, 1 / long);
        uv.push((q.x + w / 2) / w, v);
      }
    }
    this.push(() => {
      const geo = raw(out, uv);
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      return geo;
    }, mat, placed(pos, rot), (_i, u, v, to) => edged(to, u * w, v * h, w, h));
  }

  /** Bâche ou drapeau en lambeaux, pendu par le haut. */
  cloth(w: number, h: number, mat: Mat, pos: V3, rot?: V3) {
    const nx = 7;
    const ny = 6;
    const grid = Array.from({ length: ny + 1 }, (_, j) =>
      Array.from({ length: nx + 1 }, (_, i) => {
        const t = j / ny;
        const torn = j === ny ? this.rng() * h * 0.28 : 0;
        return new THREE.Vector3((i / nx - 0.5) * w * (1 - t * 0.08), -t * h + torn, (Math.sin(i * 1.7 + j * 0.6) * 0.16 + (this.rng() - 0.5) * 0.14) * (0.3 + t) * 1.4);
      }),
    );
    const out: number[] = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        if (j > 1 && this.rng() < 0.05) continue;
        const [a, b, c, d] = [grid[j][i], grid[j + 1][i], grid[j + 1][i + 1], grid[j][i + 1]];
        for (const v of [a, b, c, a, c, d, a, c, b, a, d, c]) out.push(v.x, v.y, v.z);
      }
    }
    this.push(raw(out), { ...mat, thin: true }, placed(pos, rot));
  }

  /** Pochoir à moitié effacé, face vers +Z. */
  decal(kind: Decal, w: number, h: number, pos: V3, rot?: V3) {
    const i = DECALS.indexOf(kind);
    this.stencils.add(this.frame.clone().multiply(placed(pos, rot)), w, h, (i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 3, 0.25, 1 / 3);
  }

  light(w: number, h: number, d: number, color: string, power: number, pos: V3, rot?: V3) {
    this.shine(new THREE.BoxGeometry(w, h, d), color, power, pos, rot);
  }

  shine(source: THREE.BufferGeometry, color: string, power: number, pos: V3 = [0, 0, 0], rot?: V3) {
    const geo = source.index ? source.toNonIndexed() : source;
    geo.deleteAttribute('uv');
    geo.deleteAttribute('normal');
    const c = new THREE.Color(color).multiplyScalar(power);
    const colors = new Half(geo.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.applyMatrix4(this.frame.clone().multiply(placed(pos, rot)));
    this.glowing.push(geo);
  }

  /** Les formes telles qu'elles sont à cet instant, à couler plus tard. */
  sealed(): () => Block {
    const { shapes } = this;
    const n = shapes.length;
    return () => (this.shapes === shapes && shapes.length === n ? this.whole : melt(shapes.slice(0, n)));
  }

  geometry(shade?: Occlusion): THREE.BufferGeometry {
    const block = this.sealed();
    return new Casting(() => {
      const { arrays, counts, luck } = block();
      const position = askew(arrays.position, counts, luck);
      if (!shade) return { arrays: { ...arrays, position }, counts };
      const aSurf = arrays.aSurf.slice();
      shade.bake(arrays, aSurf);
      return { arrays: { ...arrays, position, aSurf }, counts };
    });
  }

  build(shade?: Occlusion): THREE.Group {
    const group = new THREE.Group();
    if (this.shapes.length) {
      const mesh = new THREE.Mesh(this.geometry(shade), grit);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    if (this.glowing.length) group.add(new THREE.Mesh(mergeGeometries(this.glowing), glow));
    if (!this.stencils.empty) {
      const mesh = this.stencils.build(decals);
      mesh.layers.set(OVERLAY);
      group.add(mesh);
    }
    if (this.phantom?.shapes.length) group.add(new THREE.Mesh(this.phantom.geometry(), PHANTOM));
    if (this.fringe?.shapes.length) {
      const mesh = new THREE.Mesh(this.fringe.geometry(shade), grit);
      // Le relief d'une machine se lit sur ce qui porte `aSurf` : ce détail-là répond qu'il n'en a pas.
      mesh.geometry.hasAttribute = (name) => name !== 'aSurf' && name in mesh.geometry.attributes;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

function raw(positions: number[], uv?: number[]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Plus c'est petit, plus les sections du châssis sont carrées. */
export const SQUARE = 0.28;
const soften = (v: number) => Math.sign(v) * Math.abs(v) ** SQUARE;
/** Point d'une section ; angle 0 = sommet, positif vers +X. */
export const onSection = (s: Section, angle: number) => new THREE.Vector3(soften(Math.sin(angle)) * s.w, s.y + soften(Math.cos(angle)) * s.h, s.z);

function ring(s: Section, sides: number) {
  return Array.from({ length: sides }, (_, i) => onSection(s, Math.PI / 2 - ((i + 0.5) / sides) * Math.PI * 2));
}

/** Relie des anneaux de points ; normales lissées si les centres sont fournis. */
function skin(rings: THREE.Vector3[][], centers?: THREE.Vector3[]): THREE.BufferGeometry {
  const out: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const tri = (...p: THREE.Vector3[]) => p.forEach((v) => out.push(v.x, v.y, v.z));
  const n = rings[0].length;
  const radial = (r: number, i: number) => rings[r][i].clone().sub(centers![r]).normalize();
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const order: [number, number][] = [[r, i], [r, j], [r + 1, j], [r, i], [r + 1, j], [r + 1, i]];
      tri(...order.map(([a, b]) => rings[a][b]));
      if (centers) {
        order.forEach(([a, b]) => normals.push(...radial(a, b).toArray()));
        for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) uvs.push((i + a) / n, (r + b) / (rings.length - 1));
      }
    }
  }
  const sideCount = out.length;
  const cap = (points: THREE.Vector3[], flip: boolean) => {
    const mid = points.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (flip) tri(mid, points[j], points[i]);
      else tri(mid, points[i], points[j]);
    }
  };
  cap(rings[0], true);
  cap(rings[rings.length - 1], false);
  while (centers && uvs.length < (out.length / 3) * 2) uvs.push(-1, -1);
  const geo = raw(out, centers ? uvs : undefined);
  if (centers) {
    const attribute = geo.getAttribute('normal') as THREE.BufferAttribute;
    (attribute.array as Float32Array).set(normals.slice(0, sideCount));
  }
  return geo;
}

/** Un tuyau : des anneaux le long d'une courbe. */
function piping(curve: THREE.CatmullRomCurve3, radii: number[], steps: number, sides: number) {
  const frames = curve.computeFrenetFrames(steps, false);
  const rings: THREE.Vector3[][] = [];
  const centers: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const f = (i / steps) * (radii.length - 1);
    const lo = Math.max(0, Math.min(Math.floor(f), radii.length - 2));
    const r = radii.length === 1 ? radii[0] : THREE.MathUtils.lerp(radii[lo], radii[lo + 1], f - lo);
    const center = curve.getPointAt(i / steps);
    centers.push(center);
    rings.push(
      Array.from({ length: sides }, (_, s) => {
        const a = (s / sides) * Math.PI * 2;
        return center.clone().addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
      }),
    );
  }
  return skin(rings, centers);
}

function eachSample(blocks: Block[], spacing: number, visit: (x: number, y: number, z: number) => void) {
  for (const { arrays: { position: p } } of blocks) {
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i], ay = p[i + 1], az = p[i + 2];
      const ux = p[i + 3] - ax, uy = p[i + 4] - ay, uz = p[i + 5] - az;
      const vx = p[i + 6] - ax, vy = p[i + 7] - ay, vz = p[i + 8] - az;
      const wx = ux - vx, wy = uy - vy, wz = uz - vz;
      const n = Math.max(1, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz)) / spacing));
      for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
        const s = u / n, t = v / n;
        visit(ax + ux * s + vx * t, ay + uy * s + vy * t, az + uz * s + vz * t);
      }
    }
  }
}

/** Ombres de contact précalculées dans une grille : aucun coût pendant le jeu. */
export class Occlusion {
  private min!: THREE.Vector3;
  private nx = 0;
  private ny = 0;
  private nz = 0;
  private grid!: Uint8Array;
  private rays = Array.from({ length: 18 }, (_, i) => {
    const y = 1 - ((i + 0.5) / 18) * 2;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector3(Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r);
  });
  /** Ce qui fait de l'ombre, tant que la grille n'est pas remplie. */
  private blocks: (() => Block)[] | null;

  constructor(batches: Batch[], private cell = 0.6) {
    this.blocks = batches.map((b) => b.sealed());
  }

  private fill(blocks: Block[]) {
    const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const { arrays: { position: p } } of blocks) for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      if (p[i + k] < low[k]) low[k] = p[i + k];
      if (p[i + k] > high[k]) high[k] = p[i + k];
    }
    this.min = new THREE.Vector3(...low).subScalar(1);
    const size = new THREE.Vector3(...high).addScalar(1).sub(this.min).divideScalar(this.cell).ceil();
    [this.nx, this.ny, this.nz] = [size.x, size.y, size.z];
    const { x: mx, y: my, z: mz } = this.min;
    const { cell, nx, ny, nz } = this;
    const grid = (this.grid = new Uint8Array(nx * ny * nz));
    eachSample(blocks, cell * 0.8, (x, y, z) => {
      const i = Math.floor((x - mx) / cell), j = Math.floor((y - my) / cell), k = Math.floor((z - mz) / cell);
      if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) grid[(k * ny + j) * nx + i] = 1;
    });
  }

  /** Assombrit les creux : écrit la lumière de chaque sommet dans `surf`. */
  bake({ position: p, normal: n }: Pour, surf: Float32Array) {
    if (this.blocks) {
      this.fill(this.blocks.map((b) => b()));
      this.blocks = null;
    }
    const known = new Map<number, number>();
    const { cell, nx: wide, ny: tall, nz: deep, grid, rays } = this;
    const { x: mx, y: my, z: mz } = this.min;
    const off = cell * 1.42;
    const fine = 2.4 / cell;
    for (let i = 0, a = 0; a < p.length; i++, a += 3) {
      const nx = n[a], ny = n[a + 1], nz = n[a + 2];
      const x = p[a] + nx * off, y = p[a + 1] + ny * off, z = p[a + 2] + nz * off;
      const key = (((Math.round(x * fine) + 512) * 1024 + Math.round(y * fine) + 512) * 1024 + Math.round(z * fine) + 512) * 125 + (Math.round(nx * 2) + 2) * 25 + (Math.round(ny * 2) + 2) * 5 + Math.round(nz * 2) + 2;
      let light = known.get(key);
      if (light === undefined) {
        // En cases plutôt qu'en mètres : le rayon n'a plus qu'à avancer.
        const cx = (x - mx) / cell, cy = (y - my) / cell, cz = (z - mz) / cell;
        let open = 0;
        let total = 0;
        for (let r = 0; r < rays.length; r++) {
          const ray = rays[r];
          const facing = ray.x * nx + ray.y * ny + ray.z * nz;
          if (facing < 0.1) continue;
          total += facing;
          let clear = 1;
          for (let s = 1; s <= 6; s++) {
            const d = s * 1.25;
            const a = Math.floor(cx + ray.x * d), b = Math.floor(cy + ray.y * d), c = Math.floor(cz + ray.z * d);
            if (a < 0 || b < 0 || c < 0 || a >= wide || b >= tall || c >= deep) continue;
            if (grid[(c * tall + b) * wide + a]) {
              clear = (s - 1) / 7;
              break;
            }
          }
          open += clear * facing;
        }
        light = Math.min(1, 0.12 + (open / total) * 1.05);
        known.set(key, light);
      }
      surf[i * 4 + 2] = light;
    }
  }
}

export type Side = 'top' | 'left' | 'right';

/** Une grille de hauteurs ; -Infinity dans le vide. */
interface Chart {
  i0: number;
  j0: number;
  wide: number;
  high: Float32Array;
}

/** Relief d'une face du colosse, pour que les bestioles y courent. */
export class Surface {
  private cell = 0.5;
  private map: { data: Chart | null; blocks: (() => Block)[] };
  private scale = 1;

  constructor(readonly side: Side, batches: Batch[]) {
    this.map = { data: null, blocks: batches.flatMap((b) => b.footprint()) };
  }

  /** Relevé la première fois qu'on en a besoin. */
  get data() {
    const { map, side, cell } = this;
    if (map.data) return map.data;
    const [a, b, up, sign] = side === 'top' ? [0, 2, 1, 1] : [2, 1, 0, side === 'left' ? 1 : -1];
    const blocks = map.blocks.map((f) => f());
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const { arrays: { position: p } } of blocks) for (let i = 0; i < p.length; i += 3) {
      const u = p[i + a], v = p[i + b];
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const [i0, j0] = [Math.round(u0 / cell) - 1, Math.round(v0 / cell) - 1];
    const wide = Number.isFinite(u0) ? Math.round(u1 / cell) + 2 - i0 : 0;
    const high = new Float32Array(wide * (wide && Math.round(v1 / cell) + 2 - j0)).fill(-Infinity);
    eachSample(blocks, 0.4, (x, y, z) => {
      const u = a ? z : x, v = b === 2 ? z : y, h = up ? y : x * sign;
      const k = (Math.round(v / cell) - j0) * wide + Math.round(u / cell) - i0;
      if (h > high[k]) high[k] = h;
    });
    map.blocks = [];
    return (map.data = { i0, j0, wide, high });
  }

  height(u: number, v: number) {
    const { i0, j0, wide, high } = this.data;
    const [i, j] = [Math.round((u * this.scale) / this.cell) - i0, Math.round((v * this.scale) / this.cell) - j0];
    const h = i < 0 || i >= wide || j < 0 ? undefined : high[j * wide + i];
    return h === undefined || h === -Infinity ? undefined : h / this.scale;
  }

  /** Le même relief, vu dans des unités plus petites. */
  scaled(k: number): Surface {
    const copy: Surface = Object.create(this);
    copy.scale = k;
    return copy;
  }

  point(u: number, v: number, h: number, out = new THREE.Vector3()) {
    if (this.side === 'top') return out.set(u, h, v);
    return out.set(this.side === 'left' ? h : -h, v, u);
  }

  get normal() {
    return new THREE.Vector3(this.side === 'left' ? 1 : this.side === 'right' ? -1 : 0, this.side === 'top' ? 1 : 0, 0);
  }
}
