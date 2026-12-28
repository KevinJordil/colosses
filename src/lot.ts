import * as THREE from 'three';
import { gritLot, lotShadow } from './desert';
import { OVERLAY } from './materials';

/**
 * Tout le métal semé dans le désert, en un seul ordre de dessin par passe. Il y en avait deux cents, un par sorte et par distance,
 * et c'est le processeur qui payait. Les formes sont rangées bout à bout dans un grand tampon de la carte graphique ;
 * à chaque image on n'envoie que la liste de ce qui se voit et la place de chacun, dans une texture.
 */

const KINDS = [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4], ['aEdge', 4]] as const;
/** Matrices par ligne de texture, et lignes. Au-delà, les derniers venus attendent : on en voit un millier au plus. */
const ROW = 256;
const LINES = 32;
const MOST = ROW * LINES;
/** Trois distances, en mètres : le proche se dessine d'abord, il cache le reste. */
const NEAR = 70;
const MIDDLE = 220;

/** Une forme rangée dans le lot. */
export interface Piece {
  /** Premier sommet et leur nombre, premier indice et leur nombre. */
  at: number;
  verts: number;
  first: number;
  long: number;
  /** Ses morceaux, du plus grand au plus petit : on peut s'arrêter en route. */
  steps: readonly { size: number; end: number }[];
}

/** De la place à prendre et à rendre dans un tampon. */
class Shelf {
  private free: [at: number, long: number][] = [];
  size = 0;

  take(long: number) {
    const i = this.free.findIndex((f) => f[1] >= long);
    if (i < 0) return -1;
    const f = this.free[i];
    const at = f[0];
    f[0] += long;
    f[1] -= long;
    if (!f[1]) this.free.splice(i, 1);
    return at;
  }
  give(at: number, long: number) {
    let i = this.free.findIndex((f) => f[0] > at);
    if (i < 0) i = this.free.length;
    this.free.splice(i, 0, [at, long]);
    for (const k of [i, i - 1]) {
      const [a, b] = [this.free[k], this.free[k + 1]];
      if (!a || !b || a[0] + a[1] !== b[0]) continue;
      a[1] += b[1];
      this.free.splice(k + 1, 1);
    }
  }
  grow(to: number) {
    this.give(this.size, to - this.size);
    this.size = to;
  }
}

export class Lot {
  readonly mesh: THREE.Mesh;
  private gl: WebGL2RenderingContext;
  private verts = new Shelf();
  private indices = new Shelf();
  /** Un tampon par mesure de sommet, puis les indices. */
  private buffers: (WebGLBuffer | null)[] = KINDS.map(() => null);
  private index: WebGLBuffer | null = null;
  private geometry = new THREE.BufferGeometry();
  private places = new THREE.DataTexture(new Float32Array(MOST * 16), ROW * 4, LINES, THREE.RGBAFormat, THREE.FloatType);
  /** Ce qu'on dessine : début et longueur de chaque morceau d'ordre. */
  private shown = { starts: new Int32Array(MOST), counts: new Int32Array(MOST), n: 0 };
  /** Les mêmes, à gros traits : pour l'eau, qui brouille tout. */
  private glassy = { starts: this.shown.starts, counts: new Int32Array(MOST), n: 0 };
  private shaded = { starts: new Int32Array(MOST), counts: new Int32Array(MOST), n: 0 };
  /** Ce qui est ramassé dans l'image en cours, avant d'être rangé. */
  private n = 0;
  private who: Piece[] = [];
  private where: ArrayLike<number>[] = [];
  private from = new Int32Array(MOST);
  private shift = new Uint8Array(MOST);
  private rank = new Uint8Array(MOST);
  private least = new Float32Array(MOST);
  private dark = new Float32Array(MOST);
  private tally = new Int32Array(7);

  /** La carte sait-elle faire ? Sinon herd.ts dessine sorte par sorte. */
  static fits(renderer: THREE.WebGLRenderer) {
    return renderer.extensions.has('WEBGL_multi_draw');
  }

  constructor(private renderer: THREE.WebGLRenderer, private view: { floor: number }) {
    this.gl = renderer.getContext() as WebGL2RenderingContext;
    this.geometry.boundingSphere = new THREE.Sphere();
    const names = new THREE.DataTexture(Uint32Array.from({ length: MOST }, (_, i) => i), 128, MOST / 128, THREE.RedIntegerFormat, THREE.UnsignedIntType);
    names.needsUpdate = true;
    this.places.needsUpdate = true;
    const mesh = (this.mesh = new THREE.Mesh(this.geometry, gritLot));
    // Ce que three attend d'un lot (BatchedMesh), sans la copie qu'il garderait de toutes les formes.
    const batch = Object.assign(mesh, { isBatchedMesh: true, _matricesTexture: this.places, _indirectTexture: names, _colorsTexture: null, _multiDrawStarts: this.shown.starts, _multiDrawCounts: this.shown.counts, _multiDrawCount: 0 });
    const load = ({ starts, counts, n }: Lot['shown']) => Object.assign(batch, { _multiDrawStarts: starts, _multiDrawCounts: counts, _multiDrawCount: n });
    mesh.customDepthMaterial = lotShadow;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
    // Semé au loin, il ne cache presque rien : la passe de profondeur coûterait plus qu'elle n'épargne.
    mesh.layers.set(OVERLAY);
    mesh.onBeforeRender = () => load(this.view.floor ? this.glassy : this.shown);
    mesh.onBeforeShadow = () => load(this.shaded);
    mesh.onAfterShadow = () => load(this.shown);
  }

  /** Cette forme a-t-elle les mesures du lot ? */
  suits(source: THREE.BufferGeometry) {
    return KINDS.every(([name, size]) => {
      const a = source.getAttribute(name) as THREE.BufferAttribute | undefined;
      return a?.itemSize === size && !a.normalized && a.array.length === a.count * size && a.array.BYTES_PER_ELEMENT === this.bytes(name);
    });
  }
  private wide = 0;
  /** Octets d'un nombre : deux pour presque tout, si le navigateur sait (half.ts). */
  private bytes(name: string) {
    return name === 'position' ? 4 : (this.wide ||= (globalThis as { Float16Array?: unknown }).Float16Array ? 2 : 4);
  }

  /** Range une forme dans le grand tampon. */
  store(source: THREE.BufferGeometry, index: Uint32Array, steps: Piece['steps']): Piece {
    const { gl } = this;
    const verts = source.getAttribute('position').count;
    // Hors des ordres de three : on délie son objet courant, et on le lui dit après.
    gl.bindVertexArray(null);
    const at = this.room(this.verts, verts, 1 << 19, (from, to) => {
      KINDS.forEach(([name, size], i) => (this.buffers[i] = this.widen(gl.ARRAY_BUFFER, this.buffers[i], from * size * this.bytes(name), to * size * this.bytes(name))));
    });
    const first = this.room(this.indices, index.length, 1 << 19, (from, to) => (this.index = this.widen(gl.ELEMENT_ARRAY_BUFFER, this.index, from * 4, to * 4)));
    KINDS.forEach(([name, size], i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[i]);
      gl.bufferSubData(gl.ARRAY_BUFFER, at * size * this.bytes(name), source.getAttribute(name).array as Float32Array<ArrayBuffer>);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, first * 4, index.map((v) => v + at));
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.renderer.resetState();
    return { at, verts, first, long: index.length, steps };
  }
  drop({ at, verts, first, long }: Piece) {
    this.verts.give(at, verts);
    this.indices.give(first, long);
  }

  private room(shelf: Shelf, long: number, least: number, widen: (from: number, to: number) => void) {
    let at = shelf.take(long);
    if (at >= 0) return at;
    const from = shelf.size;
    const to = Math.max(least, Math.ceil(from * 1.5), from + long);
    widen(from, to);
    shelf.grow(to);
    this.attach();
    return shelf.take(long);
  }
  /** Un tampon plus grand, qui commence comme l'ancien ; la carte graphique recopie seule. */
  private widen(target: number, old: WebGLBuffer | null, from: number, to: number) {
    const { gl } = this;
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, to, gl.STATIC_DRAW);
    if (old) {
      gl.bindBuffer(gl.COPY_READ_BUFFER, old);
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, buffer);
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, from);
      gl.bindBuffer(gl.COPY_READ_BUFFER, null);
      gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
      gl.deleteBuffer(old);
    }
    return buffer;
  }
  private attach() {
    const { gl, geometry } = this;
    const made = (buffer: WebGLBuffer, type: number, size: number, bytes: number, count: number) => new THREE.GLBufferAttribute(buffer, type as THREE.AttributeGPUType & number, size, bytes as 1 | 2 | 4, count) as unknown as THREE.BufferAttribute;
    KINDS.forEach(([name, size], i) => {
      const bytes = this.bytes(name);
      if (this.buffers[i]) geometry.setAttribute(name, made(this.buffers[i]!, bytes === 2 ? gl.HALF_FLOAT : gl.FLOAT, size, bytes, this.verts.size));
    });
    if (this.index) geometry.setIndex(made(this.index, gl.UNSIGNED_INT, 1, 4, this.indices.size));
  }

  begin() {
    this.n = 0;
    this.tally.fill(0);
  }
  /** `least` : la plus petite forme à dessiner, dans ses propres mesures ; `dark` : la même pour son ombre. Infini : rien. */
  add(piece: Piece, m: ArrayLike<number>, at: number, shift: number, far: number, least: number, dark: number) {
    const { n } = this;
    if (n >= MOST) return;
    this.who[n] = piece;
    this.where[n] = m;
    this.from[n] = at;
    this.shift[n] = shift;
    this.least[n] = least;
    this.dark[n] = dark;
    // Ceux qui font une ombre passent devant : la passe d'ombre s'arrête après eux.
    const rank = (dark < Infinity ? 0 : 3) + (far < NEAR ? 0 : far < MIDDLE ? 1 : 2);
    this.rank[n] = rank;
    this.tally[rank + 1]++;
    this.n++;
  }
  /** `glass` : l'eau est à l'image, il faudra aussi les gros traits. */
  close(glass: boolean) {
    const { n, who, where, from, shift, rank, least, dark, tally, shown, shaded, glassy, places, mesh } = this;
    mesh.visible = n > 0;
    for (let i = 1; i < 7; i++) tally[i] += tally[i - 1];
    shown.n = glassy.n = n;
    shaded.n = tally[3];
    const data = places.image.data as Float32Array;
    for (let i = 0; i < n; i++) {
      const slot = tally[rank[i]]++;
      const m = where[i], a = from[i], o = slot * 16;
      for (let k = 0; k < 16; k++) data[o + k] = m[a + k];
      // La quatrième ligne ne sert à rien dans une matrice : on y range le décalage du grain.
      data[o + 3] = shift[i];
      const piece = who[i];
      shown.starts[slot] = shaded.starts[slot] = piece.first * 4;
      shown.counts[slot] = this.cut(piece.steps, least[i]);
      if (glass) glassy.counts[slot] = this.cut(piece.steps, Math.max(least[i] * 4, 0.3));
      if (rank[i] < 3) shaded.counts[slot] = this.cut(piece.steps, dark[i]);
    }
    who.length = where.length = n;
    places.clearUpdateRanges();
    for (let i = 0; i < n; i += ROW) places.addUpdateRange(i * 16, Math.min(ROW, n - i) * 16);
    places.needsUpdate = n > 0;
  }
  /** Combien d'indices pour s'arrêter aux formes de cette taille. */
  private cut(steps: Piece['steps'], least: number) {
    let lo = 0, hi = steps.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (steps[mid].size >= least) lo = mid + 1;
      else hi = mid;
    }
    return lo ? steps[lo - 1].end : 0;
  }
  get drawn() {
    return this.n;
  }
}
