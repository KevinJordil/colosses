import * as THREE from 'three';

/** Ce que contient une case : du fer, un dessus où poser le pied, un dessous, la course de ce qui bouge, une tôle vue par l'envers. */
const IRON = 1;
const UP = 2;
const DOWN = 4;
const SWEPT = 8;
const BACK = 16;
/** Trop raide pour y tenir, en sinus vertical de la normale. */
const STEEP = 0.93;
/** Cases d'une grille, au plus. */
const MOST = 13_000_000;
/** Les trois bits du haut d'une case : à quelle hauteur la tôle y passe, en huitièmes. */
const rise = (bits: number) => ((bits >> 5) + 0.5) / 8;

// Toutes les cotes qui suivent sont en hauteurs d'homme.
/** Marche qu'on monte sans échelle : sous le genou. */
const KNEE = 0.24;
/** Place prise par un homme debout. */
const GIRTH = 0.17;
/** Plus grande échelle. */
const RUNGS = 3.2;
/** Du grimpeur aux barreaux. */
export const REACH = 0.18;
/** Une trappe : demi-largeur. */
export const HATCH = 0.24;

/** Un endroit où un homme tient debout. */
export interface Node {
  i: number;
  k: number;
  x: number;
  y: number;
  z: number;
  /** Morceau de pont d'un seul tenant, échelles non comprises. */
  region: number;
  /** Rien au-dessus de sa tête. */
  open: boolean;
  /** Au jour : on l'y voit de l'extérieur. */
  seen: boolean;
  /** Autre étage de la même case. */
  below: number;
  /** Quelque chose y passe en bougeant, ou une échelle gêne. */
  shut: boolean;
}

/** Une échelle, du nœud du bas au nœud du haut ; `dx`, `dz` : du grimpeur vers les barreaux. */
export interface Ladder {
  low: number;
  high: number;
  dx: number;
  dz: number;
}

/** Un endroit à réparer, à portée de quelqu'un debout sur `node`. `dx`, `dz` : vers le mur ; nuls pour une tôle du pont. */
export interface Post {
  node: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  floor: boolean;
}

/** Une rambarde ou un capot où s'accouder. */
export interface Rail {
  node: number;
  dx: number;
  dz: number;
  y: number;
  far: number;
}

/** Un bord d'où descendre au bout d'une corde. */
export interface Brink {
  /** D'où il part, et où se tient celui qui l'assure. */
  edge: number;
  mate: number;
  /** Vers le vide. */
  dx: number;
  dz: number;
  /** Du bord à la corde. */
  out: number;
  /** Pied de la potence. */
  foot: [number, number, number];
  low: number;
}

/** Une trappe, et le côté où son panneau se rabat. */
export interface Hatch {
  node: number;
  lid: [number, number] | null;
  /** Ce qu'on a de pont autour, à ciel ouvert surtout. */
  room: number;
}

/** Une passerelle ajoutée par l'équipage là où il n'y a pas de place : un caillebotis et ce qui le tient. */
export interface Stage {
  /** Flanc où elle est accrochée ; 0 : sur pieds. */
  side: number;
  plate: { x: number; y: number; z: number; w: number; l: number };
  /** Barres : deux bouts et une épaisseur. */
  bars: { a: [number, number, number]; b: [number, number, number]; r: number; foot?: boolean }[];
}

interface Solid {
  mesh: THREE.Mesh;
  /** Sa place vue du pont, quand on l'a relevée. */
  at: THREE.Matrix4;
  loose: boolean;
  /** Ce qui l'amène, s'il est encore en vol. */
  ride: THREE.Object3D | null;
  /** Triangle où l'on en est, quand il bouge ; où il était la dernière fois, et combien de fois on l'a marqué là. */
  next: number;
  here: number;
  spun: number;
  done: number;
}

export interface Site {
  /** Tout ce qui peut gêner ou porter : la machine entière. */
  roots: readonly THREE.Object3D[];
  /** Ce qui porte l'équipage ; les cotes sont prises dans son repère. */
  home: THREE.Object3D;
  /** Ce qu'on ignore. */
  skip: () => THREE.Object3D[];
  /** Ce qu'on sait déjà mobile. */
  loose: () => THREE.Object3D[];
  /** Le morceau de caisse qui porte l'équipage, quand la caisse s'ouvre : lui ne bouge pas, tout le reste si. */
  deck?: THREE.Object3D;
  /** Ce qui pivote à plat : tourelles, siège du harponneur. */
  turning: () => THREE.Object3D[];
  /** Ce qui est en train d'arriver, relevé là où ça va se poser. */
  still: () => THREE.Object3D[];
  /** Bouche ouverte vers le haut : personne n'y marche. */
  pit?: { x: number; z: number; r: number };
  /** Pour un géant : la partie qu'on relève. */
  room?: THREE.Box3;
  /** À laisser libre de toute passerelle. */
  keep: () => readonly { x: number; z: number; r: number }[];
}

interface Grid {
  nx: number;
  ny: number;
  nz: number;
  x0: number;
  y0: number;
  z0: number;
  bits: Uint8Array;
  /** Hauteur exacte du dessus dans sa case, en 255es. */
  /** Par colonne, la première tôle au-dessus de la grille : deux fois sa case, plus un si l'on en voit l'envers. */
  lid: Uint16Array;
}

const STEPS = [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [2, -2], [-2, 2], [-2, -2]] as const;
const AROUND = Array.from({ length: 8 }, (_, i) => [Math.sin((i * Math.PI) / 4), Math.cos((i * Math.PI) / 4)] as const);
const v = new THREE.Vector3();
/** Hauteurs sous une semelle. */
const tread = new Float32Array(9);
const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
const box = new THREE.Box3();
const inv = new THREE.Matrix4();
const rel = new THREE.Matrix4();
const one = new THREE.Matrix4();
const spin = new THREE.Matrix4();
const ray = new THREE.Raycaster();
const hits: THREE.Intersection[] = [];

/**
 * Où un homme peut mettre les pieds sur une machine, lu dans ses vraies tôles : une grille de petites cases dit où il y a du fer,
 * où l'on tient debout, où quelque chose passe en bougeant. Rien n'est noté à la main : quand la machine change, on relit.
 */
export class Footing implements Grid {
  /** Côté d'une case. */
  readonly g: number;
  nx = 0;
  ny = 0;
  nz = 0;
  x0 = 0;
  y0 = 0;
  z0 = 0;
  bits: Uint8Array = new Uint8Array(0);
  lid: Uint16Array = new Uint16Array(0);
  nodes: Node[] = [];
  /** Étendue de chaque morceau, en nœuds. */
  sizes: number[] = [];
  ladders: Ladder[] = [];
  posts: Post[] = [];
  rails: Rail[] = [];
  brinks: Brink[] = [];
  stages: Stage[] = [];
  /** Par où l'équipage peut sortir, le plus grand morceau d'abord. */
  hatches: Hatch[] = [];
  holes: THREE.Vector3[] = [];
  private first = new Map<number, number>();
  private solids: Solid[] = [];
  private movers: Solid[] = [];
  private beat = 0;
  /** Ce qu'on a vu bouger. */
  private known = new WeakSet<THREE.Object3D>();
  private turn = 0;
  private dusted = 0;
  ready = false;
  /** Un morceau qu'on croyait fixe s'est mis à bouger : il faut relire. */
  stale = false;

  /** `wanted` : combien d'hommes il faut loger. */
  constructor(readonly site: Site, readonly tall: number, private wanted: number) {
    this.g = tall * 0.06;
  }

  // ------------------------------------------------------------ Le relevé

  /** Tous les maillages pleins, avec leur place vue du pont. */
  private walk(each: (mesh: THREE.Mesh, at: THREE.Matrix4, loose: boolean, ride: THREE.Object3D | null) => void) {
    const { roots, home } = this.site;
    const skip = new Set(this.site.skip()), loose = new Set(this.site.loose()), still = new Set(this.site.still());
    inv.copy(home.matrixWorld).invert();
    const visit = (o: THREE.Object3D, m: THREE.Matrix4, moves: boolean, ride: THREE.Object3D | null) => {
      // Une pièce encore cachée ne porte personne.
      if (skip.has(o) || !o.visible) return;
      if (o === this.site.deck) moves = false;
      else if (loose.has(o) || this.known.has(o)) moves = true;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry.hasAttribute('aSurf')) each(mesh, m, moves, ride);
      for (const child of o.children) {
        const lands = still.has(child);
        visit(child, lands ? m : new THREE.Matrix4().multiplyMatrices(m, child.matrix), moves, lands ? child : ride);
      }
    };
    for (const root of roots) visit(root, new THREE.Matrix4().multiplyMatrices(inv, root.matrixWorld), !!this.site.deck, null);
  }

  /** Relève tout, un peu à la fois ; à chaque `yield`, on peut souffler. */
  *survey() {
    const solids: Solid[] = [];
    this.walk((mesh, at, loose, ride) => solids.push({ mesh, at, loose: loose || (mesh as THREE.InstancedMesh).isInstancedMesh, ride, next: 0, here: 1e9, spun: 0, done: 0 }));
    yield;
    const all = new THREE.Box3();
    for (const s of solids) {
      if (s.loose) continue;
      if (!s.mesh.geometry.boundingBox) {
        s.mesh.geometry.computeBoundingBox();
        yield;
      }
      all.union(box.copy(s.mesh.geometry.boundingBox!).applyMatrix4(s.at));
    }
    if (all.isEmpty()) return;
    if (this.site.room) all.intersect(this.site.room);
    yield;
    const { tall, g } = this;
    all.expandByVector(v.set(tall * 0.7, 0, tall * 0.5));
    const nx = Math.ceil((all.max.x - all.min.x) / g), nz = Math.ceil((all.max.z - all.min.z) / g);
    // Très haut, il n'y a plus que des mâts.
    const ny = Math.min(Math.ceil((all.max.y - all.min.y + tall * 1.2) / g), Math.floor(MOST / (nx * nz)));
    const bits = new Uint8Array(nx * ny * nz), lid = new Uint16Array(nx * nz).fill(65535);
    const grid: Grid = { nx, ny, nz, x0: all.min.x, y0: all.min.y, z0: all.min.z, bits, lid };
    let n = 0;
    for (const s of solids) {
      if (s.loose && this.bulky(s.mesh)) n = yield* this.lay(s.mesh.geometry.getAttribute('position'), s.at, grid, n, SWEPT);
      else if (s.loose) this.brush(s.mesh, s.at, grid);
      else n = yield* this.lay(s.mesh.geometry.getAttribute('position'), s.at, grid, n);
    }
    yield;
    yield* this.wheel(grid);
    // Les hommes marchent sur l'ancien relevé jusqu'à la dernière étape.
    const next = Object.create(this) as Footing;
    Object.assign(next, grid, { nodes: [], sizes: [], ladders: [], first: new Map(), posts: [], rails: [], brinks: [], stages: [], camps: [] });
    yield* next.chart();
    yield* next.build();
    yield* next.climbs();
    yield* next.look();
    yield* next.open();
    const { nodes, sizes, ladders, first, posts, rails, brinks, stages, camps, hatches, holes } = next;
    Object.assign(this, grid, { nodes, sizes, ladders, first, posts, rails, brinks, stages, camps, hatches, holes });
    this.solids = solids;
    this.movers = solids.filter((s) => s.loose);
    this.turn = this.dusted = 0;
    this.stale = false;
    this.ready = true;
  }

  /** Chaque triangle est semé de points, assez serrés pour ne laisser aucune case de côté. */
  private *lay(p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, matrix: THREE.Matrix4, { nx, ny, nz, x0, y0, z0, bits, lid }: Grid, work: number, only = 0) {
    const { g } = this;
    const { array } = p;
    const e = matrix.elements;
    for (let a = 0, end = p.count * 3; a < end; a += 9) {
      const px = array[a], py = array[a + 1], pz = array[a + 2], qx = array[a + 3], qy = array[a + 4], qz = array[a + 5], rx = array[a + 6], ry = array[a + 7], rz = array[a + 8];
      const ax = (e[0] * px + e[4] * py + e[8] * pz + e[12] - x0) / g, ay = (e[1] * px + e[5] * py + e[9] * pz + e[13] - y0) / g, az = (e[2] * px + e[6] * py + e[10] * pz + e[14] - z0) / g;
      const ux = (e[0] * qx + e[4] * qy + e[8] * qz + e[12] - x0) / g - ax, uy = (e[1] * qx + e[5] * qy + e[9] * qz + e[13] - y0) / g - ay, uz = (e[2] * qx + e[6] * qy + e[10] * qz + e[14] - z0) / g - az;
      const wx = (e[0] * rx + e[4] * ry + e[8] * rz + e[12] - x0) / g - ax, wy = (e[1] * rx + e[5] * ry + e[9] * rz + e[13] - y0) / g - ay, wz = (e[2] * rx + e[6] * ry + e[10] * rz + e[14] - z0) / g - az;
      // Tout entier hors de la grille.
      if (Math.max(ax, ax + ux, ax + wx) < 0 || Math.min(ax, ax + ux, ax + wx) > nx || Math.max(ay, ay + uy, ay + wy) < 0 || (only && Math.min(ay, ay + uy, ay + wy) > ny) || Math.max(az, az + uz, az + wz) < 0 || Math.min(az, az + uz, az + wz) > nz) continue;
      const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx;
      const area = Math.sqrt(cx * cx + cy * cy + cz * cz);
      if (area < 1e-9) continue;
      const lean = cy / area;
      const bit = only || IRON | (lean > STEEP ? UP : 0) | (lean < -0.2 ? DOWN : 0) | (lean > 0.2 ? BACK : 0);
      const long = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (ux - wx) ** 2 + (uy - wy) ** 2 + (uz - wz) ** 2);
      const n = Math.max(1, Math.ceil(Math.sqrt(long) / 0.85));
      if ((work += n * n + 4) > 50000) {
        work = 0;
        yield;
      }
      for (let s = 0; s <= n; s++) for (let t = 0; t <= n - s; t++) {
        const f = s / n, h = t / n;
        const y = ay + uy * f + wy * h;
        const i = Math.floor(ax + ux * f + wx * h), j = Math.floor(y), k = Math.floor(az + uz * f + wz * h);
        if (i < 0 || j < 0 || k < 0 || i >= nx || k >= nz) continue;
        if (j >= ny) {
          if (!only && bit & (DOWN | BACK)) lid[k * nx + i] = Math.min(lid[k * nx + i], j * 2 + (bit & DOWN ? 0 : 1));
          continue;
        }
        const q = (k * nx + i) * ny + j;
        bits[q] |= bit;
        if (bit & UP) {
          const high = Math.floor((y - j) * 8);
          if (high > bits[q] >> 5) bits[q] = (bits[q] & 31) | (high << 5);
        }
      }
    }
    return work;
  }

  /** Trop grosse pour qu'on la prenne pour sa boîte : la moitié de la caisse, un flanc. */
  private bulky(mesh: THREE.Mesh) {
    if ((mesh as THREE.InstancedMesh).isInstancedMesh) return false;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    return Math.max(max.x - min.x, max.y - min.y, max.z - min.z) > 0.8 * this.tall;
  }

  /** Une grosse pièce qui bouge : quelques-uns de ses triangles à chaque passage, à la suite. */
  private graze(s: Solid) {
    const { g, nx, ny, nz, x0, y0, z0, bits } = this;
    const p = s.mesh.geometry.getAttribute('position');
    const e = rel.elements;
    const all = p.count / 3;
    for (let c = Math.min(all, 40); c > 0; c--) {
      s.next = (s.next + 1) % all;
      const [a, b, d] = tri;
      a.fromBufferAttribute(p, s.next * 3), b.fromBufferAttribute(p, s.next * 3 + 1).sub(a), d.fromBufferAttribute(p, s.next * 3 + 2).sub(a);
      const n = Math.min(14, Math.ceil(Math.max(b.length(), d.length()) / g));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const x = a.x + (b.x * i + d.x * j) / (n || 1), y = a.y + (b.y * i + d.y * j) / (n || 1), z = a.z + (b.z * i + d.z * j) / (n || 1);
        const u = Math.floor((e[0] * x + e[4] * y + e[8] * z + e[12] - x0) / g), v = Math.floor((e[1] * x + e[5] * y + e[9] * z + e[13] - y0) / g), w = Math.floor((e[2] * x + e[6] * y + e[10] * z + e[14] - z0) / g);
        if (u >= 0 && v >= 0 && w >= 0 && u < nx && v < ny && w < nz) bits[(w * nx + u) * ny + v] |= SWEPT;
      }
    }
  }

  /** Ce qui bouge n'a pas besoin de détail : sa boîte, semée de points, là où elle est en ce moment. */
  private brush(mesh: THREE.Mesh, at: THREE.Matrix4, { nx, ny, nz, x0, y0, z0, bits }: Grid = this) {
    const { g } = this;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const { min, max } = mesh.geometry.boundingBox!;
    const herd = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    for (let c = 0; c < (herd ? herd.count : 1); c++) {
      let m = at;
      if (herd) {
        herd.getMatrixAt(c, one);
        m = one.premultiply(at);
      }
      const e = m.elements;
      const [na, nb, nd] = [0, 4, 8].map((o, a) => Math.min(20, Math.ceil(((max.getComponent(a) - min.getComponent(a)) * Math.hypot(e[o], e[o + 1], e[o + 2])) / g / 2)));
      for (let a = 0; a <= na; a++) for (let b = 0; b <= nb; b++) for (let d = 0; d <= nd; d++) {
        const x = min.x + ((max.x - min.x) * a) / (na || 1), y = min.y + ((max.y - min.y) * b) / (nb || 1), z = min.z + ((max.z - min.z) * d) / (nd || 1);
        const i = Math.floor((e[0] * x + e[4] * y + e[8] * z + e[12] - x0) / g), j = Math.floor((e[1] * x + e[5] * y + e[9] * z + e[13] - y0) / g), k = Math.floor((e[2] * x + e[6] * y + e[10] * z + e[14] - z0) / g);
        if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) bits[(k * nx + i) * ny + j] |= SWEPT;
      }
    }
  }

  /** Une tourelle peut regarder partout : on balaie son tour complet d'avance. */
  private *wheel(grid: Grid) {
    const turns: { mesh: THREE.Mesh; at: THREE.Matrix4; local: THREE.Matrix4 }[] = [];
    inv.copy(this.site.home.matrixWorld).invert();
    for (const o of this.site.turning()) {
      const at = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const back = new THREE.Matrix4().copy(o.matrixWorld).invert();
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.isMesh && mesh.geometry.hasAttribute('aSurf')) turns.push({ mesh, at, local: new THREE.Matrix4().multiplyMatrices(back, mesh.matrixWorld) });
      });
    }
    for (const { mesh, at, local } of turns) for (let a = 0; a < 12; a++) {
      this.brush(mesh, rel.multiplyMatrices(at, spin.makeRotationY((a * Math.PI) / 6)).multiply(local), grid);
      if (a % 3 === 2) yield;
    }
  }

  // ------------------------------------------------------------ Lire la grille

  /** Hauteur du dessus le plus proche de `y` à cet endroit, à `slack` près, ou NaN. */
  floor(x: number, z: number, y: number, slack: number) {
    const { g, nx, ny, nz, bits } = this;
    const i = Math.floor((x - this.x0) / g), k = Math.floor((z - this.z0) / g);
    if (i < 0 || k < 0 || i >= nx || k >= nz) return NaN;
    const at = (k * nx + i) * ny, h = (y - this.y0) / g, s = slack / g;
    let best = NaN;
    for (let j = Math.max(0, Math.floor(h - s)), top = Math.min(ny - 1, Math.floor(h + s)); j <= top; j++) {
      if (!(bits[at + j] & UP)) continue;
      const real = j + rise(bits[at + j]);
      if (Math.abs(real - h) <= s && !(Math.abs(best - h) <= Math.abs(real - h))) best = real;
    }
    return best * g + this.y0;
  }

  /** Vrai si rien, fixe ou mobile, ne passe dans ce cylindre debout. */
  clear(x: number, z: number, from: number, to: number, r: number, what = IRON | SWEPT) {
    const { g, nx, ny, nz, bits } = this;
    const a = (x - this.x0) / g, b = (z - this.z0) / g, s = r / g;
    const j0 = Math.max(0, Math.floor((from - this.y0) / g)), j1 = Math.min(ny - 1, Math.floor((to - this.y0) / g));
    for (let k = Math.max(0, Math.floor(b - s)), k1 = Math.min(nz - 1, b + s); k <= k1; k++) for (let i = Math.max(0, Math.floor(a - s)), i1 = Math.min(nx - 1, a + s); i <= i1; i++) {
      if ((i + 0.5 - a) * (i + 0.5 - a) + (k + 0.5 - b) * (k + 0.5 - b) > s * s) continue;
      const at = (k * nx + i) * ny;
      for (let j = j0; j <= j1; j++) if (bits[at + j] & what) return false;
    }
    return true;
  }

  /** Distance jusqu'au fer dans cette direction à plat, ou Infinity. */
  wall(x: number, y: number, z: number, dx: number, dz: number, far: number) {
    const { g, nx, ny, nz, bits } = this;
    const j = Math.floor((y - this.y0) / g);
    if (j < 0 || j >= ny) return Infinity;
    for (let d = 0; d <= far; d += g * 0.6) {
      const i = Math.floor((x + dx * d - this.x0) / g), k = Math.floor((z + dz * d - this.z0) / g);
      if (i < 0 || k < 0 || i >= nx || k >= nz) return Infinity;
      if (bits[(k * nx + i) * ny + j] & IRON) return d;
    }
    return Infinity;
  }

  /** Le vrai point touché par ce rayon sur la vraie tôle fixe, avec sa normale, dans le repère du pont. */
  touch(from: THREE.Vector3, way: THREE.Vector3, far: number, at: THREE.Vector3, normal: THREE.Vector3) {
    const m = this.site.home.matrixWorld;
    ray.ray.origin.copy(from).applyMatrix4(m);
    ray.ray.direction.copy(way).transformDirection(m);
    ray.near = 0;
    ray.far = far;
    hits.length = 0;
    for (const s of this.solids) if (!s.loose && s.mesh.parent) s.mesh.raycast(ray, hits);
    let best: THREE.Intersection | null = null;
    for (const h of hits) if (!best || h.distance < best.distance) best = h;
    if (!best?.face) return false;
    inv.copy(m).invert();
    at.copy(best.point).applyMatrix4(inv);
    normal.copy(best.face.normal).transformDirection(best.object.matrixWorld).transformDirection(inv);
    return true;
  }

  /** Une semelle posée là, pointe vers `yaw` : hauteur et pente si elle porte partout, sinon null. */
  sole(x: number, z: number, y: number, yaw: number, out: { y: number; pitch: number; roll: number }) {
    const { tall } = this;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const [heel, toe, half] = [-0.055 * tall, 0.15 * tall, 0.033 * tall];
    // Trois rangs de trois points, talon, voûte, pointe.
    let [lo, hi, back, front, left, right] = [Infinity, -Infinity, 0, 0, 0, 0];
    for (let n = 0; n < 9; n++) {
      const row = Math.floor(n / 3), a = heel + ((toe - heel) * row) / 2, b = ((n % 3) - 1) * half;
      const h = this.floor(x + sin * a + cos * b, z + cos * a - sin * b, y, tall * 0.1);
      if (Number.isNaN(h)) return null;
      tread[n] = h;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
      if (!row) back += h / 3;
      else if (row === 2) front += h / 3;
      if (n % 3 === 2) left += h / 3;
      else if (n % 3 === 0) right += h / 3;
    }
    if (hi - lo > tall * 0.05) return null;
    const level = hi - lo < tall * 0.004;
    out.pitch = level ? 0 : Math.atan2(front - back, toe - heel);
    out.roll = level ? 0 : THREE.MathUtils.clamp(Math.atan2(left - right, 2 * half), -0.25, 0.25);
    // Elle se pose sur ce qui dépasse le plus ; trop bosselé, elle ne porterait que sur un coin.
    const [up, side] = [Math.tan(out.pitch), Math.tan(out.roll)];
    let [most, least] = [-Infinity, Infinity];
    for (let n = 0; n < 9; n++) {
      const h = tread[n] - up * (heel + ((toe - heel) * Math.floor(n / 3)) / 2) - side * ((n % 3) - 1) * half;
      if (h > most) most = h;
      if (h < least) least = h;
    }
    if (most - least > tall * 0.02) return null;
    out.y = most;
    return out;
  }

  /** La même, au plus près de ce qu'on voulait. */
  step(x: number, z: number, y: number, yaw: number, out: { x: number; y: number; z: number; pitch: number; roll: number }) {
    const s = this.tall * 0.035;
    for (let ring = 0; ring <= 4; ring++) for (let n = 0; n < (ring ? 8 : 1); n++) {
      const [dx, dz] = AROUND[n];
      if (!this.sole(x + dx * ring * s, z + dz * ring * s, y, yaw, out)) continue;
      out.x = x + dx * ring * s;
      out.z = z + dz * ring * s;
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------ Où l'on tient, et ce qui se rejoint

  /** Du fer sous toute la semelle, de la place pour les épaules, et pas à l'intérieur d'une cuve. */
  private stands(i: number, k: number, j: number) {
    const { g, tall, nx, ny, nz, bits, lid, site: { pit } } = this;
    const [x, z] = [this.x0 + (i + 0.5) * g, this.z0 + (k + 0.5) * g];
    if (pit && Math.hypot(x - pit.x, z - pit.z) < pit.r) return null;
    const at = (k * nx + i) * ny;
    // La première tôle au-dessus se voit de dessous ; si on voit son envers, c'est qu'on est dedans.
    let open = true;
    for (let up = j + 2; up < ny; up++) {
      const b = bits[at + up];
      if (!(b & (DOWN | BACK))) continue;
      if (!(b & DOWN)) return null;
      open = false;
      break;
    }
    // Au-dessus de la grille aussi, il peut y avoir un toit.
    if (open && lid[k * nx + i] < 65535) {
      if (lid[k * nx + i] & 1) return null;
      open = false;
    }
    const y = j + rise(bits[at + j]);
    // La tête doit rester là où l'on sait ce qu'il y a.
    if (y * g + tall * 1.05 > ny * g) return null;
    const [r, slack] = [(tall * 0.13) / g, (tall * 0.03) / g];
    let [held, all] = [0, 0];
    for (let dk = -Math.floor(r); dk <= r; dk++) for (let di = -Math.floor(r); di <= r; di++) {
      if (di * di + dk * dk > r * r) continue;
      all++;
      const [a, b] = [i + di, k + dk];
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const col = (b * nx + a) * ny;
      for (let q = Math.max(0, Math.floor(y - slack)); q <= y + slack; q++) if (bits[col + q] & UP && Math.abs(q + rise(bits[col + q]) - y) <= slack) {
        held++;
        break;
      }
    }
    if (held < all * 0.9) return null;
    const h = this.y0 + y * g;
    return this.roomy(x, h, z) ? { x, y: h, z, open } : null;
  }

  private roomy(x: number, y: number, z: number) {
    const { tall } = this;
    return this.clear(x, z, y + tall * 0.075, y + tall * 1.05, tall * GIRTH);
  }

  /** Repère les endroits où l'on tient, puis ce qui se rejoint à pied. */
  private *chart() {
    const { nx, ny, nz, bits } = this;
    this.nodes.length = 0;
    this.first.clear();
    let work = 0;
    for (let k = 1; k < nz; k += 2) {
      for (let i = 1; i < nx; i += 2) {
        const at = (k * nx + i) * ny;
        let last = -1;
        for (let j = 0; j < ny; j++) {
          if (!(bits[at + j] & UP) || bits[at + j] & SWEPT) continue;
          work += 12;
          const spot = this.stands(i, k, j);
          if (!spot) continue;
          let clear = 0;
          if (!spot.open) for (const [dx, dz] of AROUND) if (this.wall(spot.x, spot.y + 0.72 * this.tall, spot.z, dx, dz, 5 * this.tall) === Infinity) clear++;
          if (!spot.open) work += 120;
          this.nodes.push({ i, k, ...spot, seen: spot.open || clear > 1, region: -1, below: last, shut: false });
          last = this.nodes.length - 1;
        }
        if (last >= 0) this.first.set(k * nx + i, last);
      }
      if ((work += nx) > 6000) {
        work = 0;
        yield;
      }
    }
    yield;
    this.sizes.length = 0;
    const queue: number[] = [];
    for (let s = 0; s < this.nodes.length; s++) {
      if (this.nodes[s].region >= 0) continue;
      const region = this.sizes.length;
      queue.length = 0;
      queue.push(s);
      this.nodes[s].region = region;
      for (let q = 0; q < queue.length; q++) {
        this.around(queue[q], (o) => {
          if (this.nodes[o].region >= 0) return;
          this.nodes[o].region = region;
          queue.push(o);
        });
        if (++work > 1500) {
          work = 0;
          yield;
        }
      }
      this.sizes.push(queue.length);
    }
  }

  /** Les nœuds voisins où l'on passe d'un pas. */
  private around(n: number, visit: (o: number, cost: number) => void) {
    const { nodes, tall } = this;
    const { i, k, y } = nodes[n];
    for (let a = 0; a < 8; a++) {
      const [di, dk] = STEPS[a];
      const o = this.at(i + di, k + dk, y);
      if (o < 0) continue;
      // Jamais en travers d'un coin.
      if (a > 3 && (this.at(i + di, k, y) < 0 || this.at(i, k + dk, y) < 0)) continue;
      visit(o, (a > 3 ? 1.414 : 1) + (Math.abs(nodes[o].y - y) / tall) * 12);
    }
  }

  private at(i: number, k: number, y: number, slack = this.tall * KNEE) {
    if (i < 0 || i >= this.nx) return -1;
    for (let o = this.first.get(k * this.nx + i) ?? -1; o >= 0; o = this.nodes[o].below) if (!this.nodes[o].shut && Math.abs(this.nodes[o].y - y) <= slack) return o;
    return -1;
  }

  /** Le nœud sous ses pieds, ou -1. */
  under(x: number, y: number, z: number) {
    return this.at(Math.round(((x - this.x0) / this.g - 1.5) / 2) * 2 + 1, Math.round(((z - this.z0) / this.g - 1.5) / 2) * 2 + 1, y);
  }

  /** Le nœud le plus proche ; `ok` peut en écarter. */
  nearest(x: number, y: number, z: number, ok?: (n: number) => boolean, reach = Infinity) {
    let [best, least] = [-1, reach * reach];
    const { nodes } = this;
    for (let n = 0; n < nodes.length; n++) {
      const o = nodes[n];
      if (o.shut) continue;
      const d = (o.x - x) ** 2 + (o.z - z) ** 2 + 4 * (o.y - y) ** 2;
      if (d < least && (!ok || ok(n))) [best, least] = [n, d];
    }
    return best;
  }

  /** Morceau de pont, échelles comprises : deux nœuds du même camp se rejoignent. */
  private camps: number[] = [];
  camp(n: number) {
    return this.camps[this.nodes[n].region] ?? -1;
  }

  /** Chemin d'un nœud à l'autre, départ compris, échelles comprises ; null s'il n'y en a pas. */
  path(from: number, to: number): number[] | null {
    if (from === to) return [from];
    const { nodes, ladders } = this;
    if (from < 0 || to < 0 || this.camp(from) !== this.camp(to)) return null;
    // En double précision : arrondi au simple, un même coût paraissait toujours meilleur, et la pile gonflait jusqu'à faire planter l'onglet.
    const cost = new Float64Array(nodes.length).fill(Infinity);
    const came = new Int32Array(nodes.length).fill(-1);
    const heap: [number, number][] = [];
    const push = (n: number, f: number) => {
      let i = heap.push([n, f]) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][1] <= f) break;
        heap[i] = heap[up];
        heap[up] = [n, f];
        i = up;
      }
    };
    const pop = () => {
      const top = heap[0];
      const end = heap.pop()!;
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][1] < heap[c][1]) c++;
          if (heap[c][1] >= end[1]) break;
          heap[i] = heap[c];
          i = c;
        }
        heap[i] = end;
      }
      return top[0];
    };
    const goal = nodes[to];
    const guess = (n: number) => Math.hypot(nodes[n].i - goal.i, nodes[n].k - goal.k) / 2;
    cost[from] = 0;
    push(from, guess(from));
    const reach = (o: number, by: number, c: number) => {
      if (c >= cost[o]) return;
      cost[o] = c;
      came[o] = by;
      push(o, c + guess(o));
    };
    while (heap.length) {
      const n = pop();
      if (n === to) {
        const out: number[] = [];
        for (let c = to; c >= 0; c = came[c]) out.push(c);
        return out.reverse();
      }
      this.around(n, (o, c) => reach(o, n, cost[n] + c));
      for (const l of ladders) {
        if (l.low === n) reach(l.high, n, cost[n] + 14 + (nodes[l.high].y - nodes[n].y) / this.g);
        else if (l.high === n) reach(l.low, n, cost[n] + 14 + (nodes[n].y - nodes[l.low].y) / this.g);
      }
    }
    return null;
  }

  /** Peut-on aller tout droit d'un nœud à l'autre ? */
  straight(a: Node, b: Node) {
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(long / this.g);
    let { y } = a;
    for (let s = 1; s <= n; s++) {
      const x = a.x + ((b.x - a.x) * s) / n, z = a.z + ((b.z - a.z) * s) / n;
      // La case de nœud la plus proche doit porter, des deux côtés de la ligne.
      const o = this.under(x, y, z);
      if (o < 0 || Math.abs(this.nodes[o].y - y) > this.tall * 0.05) return false;
      ({ y } = this.nodes[o]);
    }
    return Math.abs(y - b.y) < this.tall * 0.05;
  }

  // ------------------------------------------------------------ Passerelles et échelles

  /** Là où la place manque, l'équipage a boulonné des caillebotis : au flanc de la caisse, ou sur pieds par-dessus la ferraille. */
  private *build() {
    const room = this.sizes.reduce((s, n) => s + (n >= 6 ? Math.min(n, 40) : 0), 0);
    let built = false;
    // Ce qui était déjà boulonné reste où il est, tant que ça tient et que rien n'y passe.
    const kept = (Object.getPrototypeOf(this) as Footing).stages.filter((s) => this.holds(s));
    for (const s of kept) {
      this.fit(s);
      built = true;
    }
    yield;
    for (const side of [1, -1]) {
      if (kept.some((s) => s.side === side)) continue;
      const stage = yield* this.flank(side);
      if (!stage) continue;
      this.fit(stage);
      built = true;
    }
    if (room < 24 * this.wanted) for (let i = kept.filter((s) => !s.side).length; i < Math.min(3, this.wanted); i++) {
      const stage = yield* this.trestle();
      if (!stage) break;
      this.fit(stage);
      built = true;
    }
    if (built) yield* this.chart();
  }

  /** Une passerelle d'avant a-t-elle encore ses appuis, et la place libre ? */
  private holds({ plate: { x, y, z, w, l }, bars }: Stage) {
    const { tall } = this;
    for (let a = -w / 2 + 0.1 * tall; a < w / 2; a += 0.12 * tall) for (let b = -l / 2 + 0.1 * tall; b < l / 2; b += 0.12 * tall) if (!this.clear(x + a, z + b, y - 0.02 * tall, y + 1.08 * tall, 0.07 * tall)) return false;
    // Un bout de chaque pied, ou de chaque console, touche du fer.
    return bars.filter((b) => b.foot).every(({ a: [px, py, pz] }) => !this.clear(px, pz, py - 0.05 * tall, py + 0.05 * tall, 0.09 * tall, IRON));
  }

  /** Inscrit une passerelle dans la grille, comme si elle avait toujours été là. */
  private fit(stage: Stage) {
    this.stages.push(stage);
    const { g, nx, ny, nz, bits } = this;
    const mark = (x: number, y: number, z: number, bit: number) => {
      const i = Math.floor((x - this.x0) / g), h = (y - this.y0) / g, j = Math.floor(h), k = Math.floor((z - this.z0) / g);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return;
      const q = (k * nx + i) * ny + j;
      bits[q] |= bit;
      if (bit & UP) bits[q] = (bits[q] & 31) | (Math.floor((h - j) * 8) << 5);
    };
    const { plate: { x, y, z, w: wide, l: long }, bars } = stage;
    for (let a = -wide / 2; a <= wide / 2; a += g / 2) for (let b = -long / 2; b <= long / 2; b += g / 2) mark(x + a, y, z + b, IRON | UP | DOWN);
    for (const { a, b } of bars) {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / g / 0.8);
      for (let s = 0; s <= n; s++) mark(a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n, a[2] + ((b[2] - a[2]) * s) / n, IRON);
    }
  }

  /** La meilleure passerelle au flanc : du fer derrière elle pour ses consoles, rien qui bouge devant. */
  private *flank(side: number): Generator<undefined, Stage | null> {
    const { g, nx, ny, nz, bits, tall } = this;
    const T = tall / g;
    const [wide, head, brace] = [Math.round(0.54 * T), Math.round(1.12 * T), Math.round(0.34 * T)];
    const [min, max] = [Math.round(1.1 * T), Math.round(2.4 * T)];
    const out = new Int32Array(nz), hold = new Int32Array(nz);
    /** Colonne la plus au large où il y a du fer dans cette bande ; -1 si aucune. */
    const edge = (k: number, j0: number, j1: number) => {
      for (let a = nx - 1; a >= 0; a--) {
        const at = (k * nx + (side > 0 ? a : nx - 1 - a)) * ny;
        for (let j = j0; j <= j1; j++) if (bits[at + j] & IRON) return a;
      }
      return -1;
    };
    let best: { j: number; k: number; l: number; a: number } | null = null;
    let most = 0;
    let work = 0;
    // Ni trop bas, dans les roues, ni au-dessus de tout.
    for (let j = Math.round(ny * 0.12) + brace; j < ny - head; j += 3) {
      for (let k = 0; k < nz; k++) {
        out[k] = edge(k, j - 1, j + head);
        hold[k] = out[k] < 0 ? -1 : Math.min(edge(k, j - 2, j), edge(k, j - brace - 1, j - brace + 1));
      }
      if ((work += nz * nx) > 20000) {
        work = 0;
        yield;
      }
      for (let k = 2; k + min < nz - 2; k += 3) {
        let a = -1;
        let near = 0;
        for (let l = 1; l <= max && k + l < nz - 2; l++) {
          const o = out[k + l];
          if (o < 0) break;
          a = Math.max(a, o);
          near += o;
          if (l < min || l % 4) continue;
          // Il faut du fer proche à chaque bout, à la hauteur du plancher et sous lui.
          if (hold[k + 2] < a - 0.4 * T || hold[k + l - 2] < a - 0.4 * T || a + wide + 2 >= nx) continue;
          const score = l / T - ((a - near / l) / T) * 2.2 + (j / ny) * 0.8;
          if (score <= most) continue;
          // Rien ne balaie la passerelle, ni ses consoles, ni la tête de celui qui y travaille.
          if (!this.free(side, a + 1, a + wide + 1, j - brace - 2, j + head, k, k + l, IRON | SWEPT, j - 1)) continue;
          [best, most] = [{ j, k, l, a }, score];
        }
      }
    }
    if (!best) return null;
    const { j, k, l, a } = best;
    const at = (c: number) => (side > 0 ? this.x0 + c * g : this.x0 + (nx - c) * g);
    const y = this.y0 + (j + 0.5) * g;
    const [inner, outer] = [at(a + 1.2), at(a + 1.2 + wide)];
    const [z0, z1] = [this.z0 + k * g, this.z0 + (k + l) * g];
    const stage: Stage = { side, plate: { x: (inner + outer) / 2, y, z: (z0 + z1) / 2, w: Math.abs(outer - inner), l: z1 - z0 }, bars: [] };
    const thin = 0.02 * tall;
    const n = Math.max(2, Math.round(l / T / 0.8) + 1);
    const rim = outer - side * thin;
    for (let s = 0; s < n; s++) {
      const kk = Math.round(k + 2 + ((l - 4) * s) / (n - 1)), z = this.z0 + (kk + 0.5) * g;
      const [top, foot] = [edge(kk, j - 2, j), edge(kk, j - brace - 1, j - brace + 1)];
      // Console : une barre sous le plancher, une jambe de force vers la caisse.
      if (top >= a - 0.4 * T && foot >= a - 0.4 * T) stage.bars.push(
        { a: [at(top), y - 2 * thin, z], b: [outer, y - 2 * thin, z], r: thin * 1.3 },
        { a: [at(foot), y - brace * g, z], b: [at(a + wide * 0.8), y - 2 * thin, z], r: thin, foot: true },
        { a: [at(top + 0.6), y - brace * g - thin * 2, z], b: [at(top + 0.6), y + thin, z], r: thin * 1.4 },
      );
      stage.bars.push({ a: [rim, y, z], b: [rim, y + 0.56 * tall, z], r: thin * 0.8 });
    }
    for (const h of [0.3, 0.56]) stage.bars.push({ a: [rim, y + h * tall, z0 + thin], b: [rim, y + h * tall, z1 - thin], r: thin * (h > 0.5 ? 0.9 : 0.6) });
    return stage;
  }

  private free(side: number, a0: number, a1: number, j0: number, j1: number, k0: number, k1: number, what: number, solid: number) {
    const { nx, ny, bits } = this;
    for (let k = k0; k <= k1; k++) for (let a = a0; a <= a1; a++) {
      const at = (k * nx + (side > 0 ? a : nx - 1 - a)) * ny;
      for (let j = Math.max(0, j0); j <= j1 && j < ny; j++) if (bits[at + j] & (j < solid ? SWEPT : what)) return false;
    }
    return true;
  }

  /** Un caillebotis sur quatre pieds, posé par-dessus ce qui dépasse. */
  private *trestle(): Generator<undefined, Stage | null> {
    const { g, nx, ny, nz, bits, tall } = this;
    const T = tall / g;
    const top = new Int32Array(nx * nz).fill(-1);
    for (let c = 0; c < nx * nz; c++) for (let j = ny - 1; j >= 0; j--) if (bits[c * ny + j] & IRON) {
      top[c] = j;
      break;
    }
    yield;
    const keep = this.site.keep();
    const taken = this.stages.map((s) => s.plate);
    let best: { i: number; k: number; a: number; b: number; j: number; feet: number[][] } | null = null;
    let most = -Infinity;
    let work = 0;
    for (const [a, b] of [[Math.round(0.5 * T), Math.round(0.95 * T)], [Math.round(0.95 * T), Math.round(0.5 * T)]]) for (let k = 1; k + b < nz - 1; k += 2) {
      for (let i = 1; i + a < nx - 1; i += 2) {
        let [high, sum, held] = [-1, 0, 0];
        for (let y = 0; y <= b; y += 2) for (let x = 0; x <= a; x += 2) {
          const t = top[(k + y) * nx + i + x];
          if (t > high) high = t;
          if (t >= 0) (sum += t), held++;
        }
        work += 40;
        if (held < 24 || high + 1.1 * T >= ny) continue;
        const j = high + 2;
        const feet = [[i + 1, k + 1], [i + a - 1, k + 1], [i + 1, k + b - 1], [i + a - 1, k + b - 1]].map(([x, z]) => [x, z, top[z * nx + x]]);
        if (feet.some(([, , t]) => t < 0 || j - t > 0.6 * T)) continue;
        const [x, z] = [this.x0 + (i + a / 2) * g, this.z0 + (k + b / 2) * g];
        if (keep.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.4 * tall) || taken.some((o) => Math.hypot(o.x - x, o.z - z) < tall)) continue;
        // De quoi travailler à portée de bras, et pas perché sur une cheminée.
        let busy = 0;
        for (const [dx, dz] of AROUND) {
          const [p, q] = [Math.round(i + a / 2 + dx * 0.72 * T), Math.round(k + b / 2 + dz * 0.72 * T)];
          const t = p < 0 || q < 0 || p >= nx || q >= nz ? -1 : top[q * nx + p];
          busy += t > j + 0.3 * T ? 1 : t > j - T ? 0.3 : 0;
        }
        const score = busy - ((high - sum / held) / T) * 1.4;
        if (score <= most || score < 0.6 || !this.free(1, i, i + a, j, j + Math.round(1.1 * T), k, k + b, SWEPT, 0)) continue;
        [best, most] = [{ i, k, a, b, j, feet }, score];
      }
      if (work > 12000) {
        work = 0;
        yield;
      }
    }
    if (!best) return null;
    const { i, k, a, b, j, feet } = best;
    const y = this.y0 + (j + 0.6) * g;
    const thin = 0.02 * tall;
    const at = (x: number, z: number): [number, number] => [this.x0 + (x + 0.5) * g, this.z0 + (z + 0.5) * g];
    return {
      side: 0,
      plate: { x: this.x0 + (i + a / 2 + 0.5) * g, y, z: this.z0 + (k + b / 2 + 0.5) * g, w: a * g, l: b * g },
      bars: feet.map(([x, z, t]) => {
        const [px, pz] = at(x, z);
        return { a: [px, this.y0 + t * g, pz] as [number, number, number], b: [px, y - thin, pz] as [number, number, number], r: thin * 1.3, foot: true };
      }),
    };
  }

  /** Une échelle partout où deux morceaux de pont ne se rejoignent pas autrement. */
  private *climbs() {
    const { nodes, sizes, tall, g } = this;
    const lead = sizes.map((_, i) => i);
    const root = (r: number): number => (lead[r] === r ? r : (lead[r] = root(lead[r])));
    const found: { a: number; b: number; score: number }[] = [];
    const far = Math.floor((0.6 * tall) / g / 2) * 2;
    let work = 0;
    for (let a = 0; a < nodes.length; a++) {
      const n = nodes[a];
      if (sizes[n.region] < 5) continue;
      for (let dk = -far; dk <= far; dk += 2) for (let di = -far; di <= far; di += 2) {
        const d = Math.hypot(di, dk) * g;
        if (d > 0.6 * tall || d < 0.3 * tall) continue;
        for (let b = this.first.get((n.k + dk) * this.nx + n.i + di) ?? -1; b >= 0; b = nodes[b].below) {
          const rise = nodes[b].y - n.y;
          if (rise < KNEE * tall || rise > RUNGS * tall || sizes[nodes[b].region] < 5 || nodes[b].region === n.region) continue;
          found.push({ a, b, score: rise / tall + (d / tall) * 1.5 - Math.min(sizes[nodes[b].region] + sizes[n.region], 80) * 0.01 });
        }
      }
      if ((work += 1) > 300) {
        work = 0;
        yield;
      }
    }
    found.sort((p, q) => p.score - q.score);
    yield;
    let tries = 0;
    for (const { a, b } of found) {
      const [low, high] = [nodes[a], nodes[b]];
      if (this.ladders.length >= 5 || tries > 1200) break;
      if (root(low.region) === root(high.region)) continue;
      if (++tries % 60 === 0) yield;
      const d = Math.hypot(high.x - low.x, high.z - low.z);
      const [dx, dz] = [(high.x - low.x) / d, (high.z - low.z) / d];
      // De la place pour monter, pour passer au-dessus du bord, et du fer où accrocher le haut.
      if (!this.clear(low.x, low.z, low.y + tall * 0.08, high.y + tall * 1.05, tall * GIRTH)) continue;
      if (!this.clear((low.x + high.x) / 2, (low.z + high.z) / 2, high.y + tall * 0.08, high.y + tall * 1.05, tall * GIRTH)) continue;
      if (![-0.2, -0.1, 0, 0.1, 0.2].every((e) => this.clear(low.x + (dx * REACH + dz * e) * tall, low.z + (dz * REACH - dx * e) * tall, low.y + tall * 0.1, high.y - tall * 0.05, tall * 0.045))) continue;
      if (Number.isNaN(this.floor(low.x + dx * 0.36 * tall, low.z + dz * 0.36 * tall, high.y, tall * 0.05))) continue;
      if (this.ladders.some((l) => Math.hypot(nodes[l.low].x - low.x, nodes[l.low].z - low.z) < 0.4 * tall)) continue;
      this.ladders.push({ low: a, high: b, dx, dz });
      lead[root(low.region)] = root(high.region);
      // Ses montants gênent le passage tout près.
      const [px, pz] = [low.x + dx * REACH * tall, low.z + dz * REACH * tall];
      nodes.forEach((n, i) => {
        if (i === a || i === b || n.y < low.y - tall || n.y > high.y + 0.45 * tall) return;
        const [ex, ez] = [n.x - px, n.z - pz];
        if (Math.abs(ex * dx + ez * dz) < 0.15 * tall && Math.abs(ez * dx - ex * dz) < 0.27 * tall) n.shut = true;
      });
    }
    this.camps = sizes.map((_, i) => root(i));
  }

  // ------------------------------------------------------------ Ce qu'il y a à faire

  /** Relève les murs à portée de main, les tôles à plat, les rambardes et les bords. */
  private *look() {
    const { nodes, sizes, tall } = this;
    let work = 0;
    const skip = Math.ceil(nodes.length / 700);
    for (let n = 0; n < nodes.length; n += skip) {
      const o = nodes[n];
      if (o.shut || !o.seen || sizes[o.region] < 4) continue;
      if (++work > 60) {
        work = 0;
        yield;
      }
      for (const [dx, dz] of AROUND) {
        // Un mur, au genou, à la poitrine ou au-dessus de la tête.
        for (const h of [0.3, 0.56, 0.8]) {
          const d = this.wall(o.x, o.y + h * tall, o.z, dx, dz, tall * 0.5);
          if (d < 0.3 * tall || d > 0.46 * tall) continue;
          // Pas un simple barreau : du fer aussi au-dessus et au-dessous.
          const spread = Math.max(...[-0.06, 0.06].map((e) => Math.abs(this.wall(o.x, o.y + (h + e) * tall, o.z, dx, dz, tall * 0.6) - d)), ...[-0.06, 0.06].map((e) => Math.abs(this.wall(o.x - dz * e * tall, o.y + h * tall, o.z + dx * e * tall, dx, dz, tall * 0.6) - d)));
          if (spread < 0.09 * tall) this.posts.push({ node: n, x: o.x + dx * d, y: o.y + h * tall, z: o.z + dz * d, dx, dz, floor: false });
        }
        // Une rambarde à hauteur de coude, et la vue au-delà.
        const rail = Math.min(...[0.5, 0.54, 0.58, 0.62].map((h) => this.wall(o.x, o.y + h * tall, o.z, dx, dz, tall * 0.34)));
        if (rail > 0.2 * tall && rail < 0.31 * tall && this.wall(o.x, o.y + 0.72 * tall, o.z, dx, dz, tall * 0.8) === Infinity && this.wall(o.x, o.y + 0.85 * tall, o.z, dx, dz, tall) === Infinity) {
          let top = 0.5;
          for (const h of [0.54, 0.58, 0.62, 0.66]) if (this.wall(o.x, o.y + h * tall, o.z, dx, dz, tall * 0.34) < tall * 0.34) top = h;
          this.rails.push({ node: n, dx, dz, y: o.y + (top + 0.03) * tall, far: rail });
        }
        // Une tôle du pont, juste devant.
        const [x, z] = [o.x + dx * 0.36 * tall, o.z + dz * 0.36 * tall];
        if (o.open && [0, 1, 2, 3, 4].every((c) => !Number.isNaN(this.floor(x + (c % 2 ? 0.07 : -0.07) * tall * (c ? 1 : 0), z + (c > 2 ? 0.07 : -0.07) * tall * (c ? 1 : 0), o.y, 0.03 * tall))) && this.clear(x, z, o.y + 0.08 * tall, o.y + 0.7 * tall, 0.1 * tall)) this.posts.push({ node: n, x, y: o.y, z, dx, dz, floor: true });
      }
    }
    yield;
    for (const side of [1, -1]) {
      const brink = yield* this.ledge(side);
      // Deux potences côte à côte sur le même caillebotis : une seule suffit.
      if (brink && !this.brinks.some((b) => Math.hypot(b.foot[0] - brink.foot[0], b.foot[2] - brink.foot[2]) < 1.2 * tall)) {
        this.brinks.push(brink);
        this.bar(brink.foot, 0.17, [brink.edge, brink.mate]);
      }
      yield;
    }
    for (const { low, high, dx, dz } of this.ladders) for (const e of [-1, 1]) for (const [n, d] of [[low, REACH], [high, -REACH]] as const) this.bar([nodes[n].x + (dx * d + dz * e * 0.2) * tall, nodes[n].y, nodes[n].z + (dz * d - dx * e * 0.2) * tall], 0, []);
  }

  /** Un pied de potence ou de montant : aucune semelle dessus, et personne à moins de `r`. */
  private bar([x, y, z]: readonly [number, number, number], r: number, but: number[]) {
    const { g, nx, ny, nz, bits, nodes, tall } = this;
    const [i, j, k, s] = [Math.floor((x - this.x0) / g), Math.floor((y - this.y0) / g), Math.floor((z - this.z0) / g), r ? 1 : 0];
    for (let c = k - s; c <= k + s; c++) for (let a = i - s; a <= i + s; a++) for (let h = j - 1; h <= j + 1; h++) if (a >= 0 && c >= 0 && h >= 0 && a < nx && c < nz && h < ny) bits[(c * nx + a) * ny + h] &= ~UP;
    if (r) nodes.forEach((n, q) => {
      if (!but.includes(q) && Math.abs(n.y - y) < tall && Math.hypot(n.x - x, n.z - z) < r * tall) n.shut = true;
    });
  }

  /** Le meilleur bord de ce côté pour descendre en rappel : du vide devant, de la tôle où poser les pieds. */
  private *ledge(side: number): Generator<undefined, Brink | null> {
    const { nodes, sizes, tall } = this;
    let best: Brink | null = null;
    let most = 0;
    let work = 0;
    for (let n = 0; n < nodes.length; n++) {
      const o = nodes[n];
      if (o.shut || !o.open || o.x * side < 0.15 * tall || sizes[o.region] < 8 || (n & 1 && nodes.length > 1500)) continue;
      if (++work > 24) {
        work = 0;
        yield;
      }
      for (let out = 0.42 * tall; out < 1.15 * tall; out += 0.14 * tall) {
        const [x, z] = [o.x + side * out, o.z];
        // Vraiment dehors : plus rien au-delà, et pas entre la caisse et sa remorque.
        if (x * side < 0.5 * tall || [0.6, 0, -0.6].some((h) => this.wall(x, o.y + h * tall, z, side, 0, 3 * tall) < Infinity)) continue;
        if (!this.clear(x, z, o.y - 0.5 * tall, o.y + 1.6 * tall, 0.2 * tall)) continue;
        // Jusqu'où peut-il descendre, les pieds contre la tôle ?
        let low = o.y - 0.4 * tall;
        let feet = 0;
        for (let y = low; y > o.y - 3 * tall; y -= 0.12 * tall) {
          if (!this.clear(x, z, y - 0.1 * tall, y + 0.1 * tall, 0.2 * tall)) break;
          const d = this.wall(x, y + 0.25 * tall, z, -side, 0, 0.6 * tall);
          if (d > 0.24 * tall && d < 0.52 * tall) (low = y), feet++;
        }
        if (feet < 5) continue;
        // On passe le bord sans rien heurter.
        let free = true;
        for (let d = 0.1 * tall; d < out && free; d += 0.1 * tall) free = this.clear(o.x + side * d, z, o.y + 0.62 * tall, o.y + 1.65 * tall, 0.14 * tall);
        if (!free) continue;
        const score = feet * 0.4 - out / tall - Math.abs(o.z) / (this.nz * this.g);
        if (score <= most) break;
        const foot = [-0.3, 0.3].map((e) => [o.x + side * 0.1 * tall, this.floor(o.x + side * 0.1 * tall, z + e * tall, o.y, 0.05 * tall), z + e * tall] as [number, number, number]).find((f) => !Number.isNaN(f[1]) && this.clear(f[0], f[2], o.y + 0.08 * tall, o.y + 1.65 * tall, 0.05 * tall));
        if (!foot) continue;
        const mate = this.nearest(o.x - side * 0.5 * tall, o.y, z - Math.sign(foot[2] - z) * 0.1 * tall, (m) => nodes[m].region === o.region && Math.hypot(nodes[m].x - o.x, nodes[m].z - z) > 0.42 * tall, 1.1 * tall);
        if (mate < 0) continue;
        [best, most] = [{ edge: n, mate, dx: side, dz: 0, out, foot, low }, score];
        break;
      }
    }
    return best;
  }

  // ------------------------------------------------------------ Surveiller

  /** Regarde quelques morceaux à chaque image : ceux qui bougent ferment les endroits où ils passent. */
  watch(share: number) {
    const { solids, nodes, tall } = this;
    if (!solids.length) return;
    inv.copy(this.site.home.matrixWorld).invert();
    const eps = tall * 0.02;
    for (let c = Math.min(solids.length, share); c > 0; c--) {
      // Une fois sur deux, au tour de ce qu'on sait mobile : c'est là que ça presse.
      const s = c & 1 && this.movers.length ? this.movers[(this.beat = (this.beat + 1) % this.movers.length)] : solids[(this.turn = (this.turn + 1) % solids.length)];
      const { mesh } = s;
      if (!mesh.parent || !seen(mesh)) {
        // Partie, ou cachée : ce qu'elle portait n'est plus là.
        if (!s.loose) this.vacate(s);
        if (!s.loose) this.movers.push(s);
        s.loose = this.stale = true;
        continue;
      }
      if (s.ride && s.ride.position.lengthSq() > 1e-6) continue;
      rel.multiplyMatrices(inv, mesh.matrixWorld);
      if (!s.loose) {
        const [a, b] = [rel.elements, s.at.elements];
        if (Math.abs(a[12] - b[12]) + Math.abs(a[13] - b[13]) + Math.abs(a[14] - b[14]) < eps && Math.abs(a[0] - b[0]) + Math.abs(a[5] - b[5]) + Math.abs(a[6] - b[6]) + Math.abs(a[8] - b[8]) < 0.02) continue;
        this.known.add(mesh);
        this.vacate(s);
        this.movers.push(s);
        s.loose = this.stale = true;
      }
      // Ce qui n'a pas bougé depuis, ou qui tourne sur place depuis longtemps, est déjà marqué.
      const e = rel.elements;
      const [here, spun] = [e[12] + e[13] * 1.7 + e[14] * 2.3, e[0] + e[5] * 1.7 + e[10] * 2.3 + e[4] - e[8]];
      const [moved, turned] = [Math.abs(here - s.here) > eps, Math.abs(spun - s.spun) > 0.02];
      if (moved) s.done = 0;
      const bulky = this.bulky(mesh);
      if ((!moved && !turned && s.done > (bulky ? mesh.geometry.getAttribute('position').count / 120 : 0)) || s.done > 400) continue;
      s.done++;
      s.here = here;
      s.spun = spun;
      if (bulky) this.graze(s);
      else this.brush(mesh, rel);
    }
    // Puis on relit quelques nœuds : là où ça passe, plus personne.
    for (let c = Math.min(nodes.length, 40); c > 0; c--) {
      const n = nodes[(this.dusted = (this.dusted + 1) % nodes.length)];
      if (!n.shut && !this.clear(n.x, n.z, n.y + tall * 0.02, n.y + tall * 1.05, tall * GIRTH, SWEPT)) n.shut = true;
    }
  }

  /** D'où l'équipage sort : une tôle plate, avec de la caisse tout autour dessous. Une trappe par camp, les plus grands d'abord. */
  private *open(): Generator<undefined, void> {
    const { nodes, sizes, tall } = this;
    // Une trappe déjà percée reste où elle est, si elle convient encore.
    const before = (Object.getPrototypeOf(this) as Footing).holes;
    let work = 0;
    const best = new Map<number, Hatch & { score: number }>();
    const level = (x: number, z: number, y: number) => Math.abs(this.floor(x, z, y, 0.03 * tall) - y) < 0.012 * tall;
    const room = new Map<number, number>();
    // Un pont à ciel ouvert vaut mieux qu'un recoin entre deux cuves : c'est là qu'on les voit.
    for (const n of nodes) if (n.seen) room.set(this.camps[n.region], (room.get(this.camps[n.region]) ?? 0) + (n.open ? 1 : 0.15));
    for (let n = 0; n < nodes.length; n++) {
      const o = nodes[n];
      const camp = this.camp(n);
      if (o.shut || !o.seen || sizes[o.region] < 9) continue;
      if (++work > 40) {
        work = 0;
        yield;
      }
      let flat = 0, held = 0;
      for (const [dx, dz] of AROUND) {
        if (level(o.x + dx * HATCH * tall, o.z + dz * HATCH * tall, o.y)) flat++;
        if (this.wall(o.x, o.y - 0.45 * tall, o.z, dx, dz, 1.6 * tall) < Infinity) held++;
      }
      if (flat < 7) continue;
      const near = this.ladders.some((l) => [l.low, l.high].some((e) => Math.hypot(nodes[e].x - o.x, nodes[e].z - o.z) < 0.6 * tall));
      const score = held - (near ? 4 : 0) + (o.open ? 0 : 1) + (held < 6 ? -6 : 0) + (before.some((p) => p.distanceToSquared(v.set(o.x, o.y, o.z)) < (0.1 * tall) ** 2) ? 6 : 0);
      if (score <= (best.get(camp)?.score ?? -Infinity)) continue;
      // Le panneau se rabat à plat, s'il y a où.
      const lid = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, z]) => [0.32, 0.5, 0.66].every((d) => [-0.18, 0.18].every((e) => level(o.x + (x * d + z * e) * tall, o.z + (z * d + x * e) * tall, o.y))));
      best.set(camp, { node: n, lid: (lid as [number, number]) ?? null, room: room.get(camp)!, score });
    }
    this.hatches = [...best.entries()].sort((p, q) => room.get(q[0])! - room.get(p[0])!).map(([, h]) => h);
    this.holes = this.hatches.map((h) => new THREE.Vector3(nodes[h.node].x, nodes[h.node].y, nodes[h.node].z));
  }

  /** Ce morceau n'est plus où on l'avait relevé : on ne marche plus dessus. */
  private vacate(s: Solid) {
    const { tall } = this;
    if (!s.mesh.geometry.boundingBox) s.mesh.geometry.computeBoundingBox();
    box.copy(s.mesh.geometry.boundingBox!).applyMatrix4(s.at);
    box.min.x -= 0.1 * tall, box.min.y -= 0.02 * tall, box.min.z -= 0.1 * tall;
    box.max.x += 0.1 * tall, box.max.y += 0.05 * tall, box.max.z += 0.1 * tall;
    for (const n of this.nodes) if (box.containsPoint(v.set(n.x, n.y, n.z))) n.shut = true;
  }

  /** Reste-t-il de la place, debout, ici ? */
  safe(x: number, y: number, z: number) {
    return this.clear(x, z, y + this.tall * 0.05, y + this.tall * 1.05, this.tall * 0.13, SWEPT);
  }
}

function seen(o: THREE.Object3D | null) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
