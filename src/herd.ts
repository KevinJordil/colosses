import * as THREE from 'three';
import { Woven } from './loom';
import { Lot, type Piece } from './lot';
import { Welder } from './weld';
import { gritSown as gritHerd } from './desert';
import { glow, grit, OVERLAY } from './materials';

/**
 * Le troupeau : tout ce qui est semé dans le désert à des centaines d'exemplaires (ferraille qui dépasse, poteaux, tas, épaves, géants).
 * À chaque image, on ne garde que ce qui est dans le champ ou fait une ombre à l'écran, et de loin on laisse tomber les petites formes.
 * Le métal part en un seul ordre (lot.ts) ; ce qui brille, et tout le reste si la carte ne sait pas faire, sorte par sorte.
 * Les objets d'origine restent dans la scène et bougent comme avant ; ils ne se dessinent plus eux-mêmes.
 */

/** Trois distances, en mètres : chacune a son niveau de détail. */
const BANDS = [70, 220, Infinity];
/** Images sans personne avant d'oublier une sorte. */
const FORGET = 600;

interface View {
  eye: THREE.Vector3;
  pixel: number;
  floor: number;
  shade: number;
}

/** Ses formes de la plus grande à la plus petite : on peut s'arrêter en route. */
function graded(source: THREE.BufferGeometry) {
  const p = source.getAttribute('position');
  const counts: ArrayLike<number> = source.userData.counts ?? [p.count];
  const at = p.array;
  const shapes: { from: number; count: number; size: number }[] = [];
  let from = 0;
  for (let k = 0; k < counts.length; k++) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = from * 3, end = (from + counts[k]) * 3; i < end; i += 3) {
      const x = at[i], y = at[i + 1], z = at[i + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    shapes.push({ from, count: counts[k], size: Math.hypot(x1 - x0, y1 - y0, z1 - z0) });
    from += counts[k];
  }
  shapes.sort((a, b) => b.size - a.size);
  const index = new Uint32Array(p.count);
  let w = 0;
  const welder = new Welder([p, ...Object.values(source.attributes).filter((a) => a !== p)] as THREE.BufferAttribute[]);
  const steps = shapes.map(({ from: first, count, size }) => {
    w = welder.shape(index, w, first, count);
    return { size, end: w };
  });
  return { index: new THREE.BufferAttribute(index, 1), steps };
}

/** Un niveau de détail d'une sorte. */
class Band {
  mesh: THREE.InstancedMesh;
  private shifts: THREE.InstancedBufferAttribute;
  private room = 32;
  /** Ceux qui font une ombre passent devant : la passe d'ombre s'arrête après eux. */
  private front = 0;
  private back = 0;
  private near = Infinity;
  private scale = 0;
  private late: { m: ArrayLike<number>; at: number; shift: number }[] = [];

  constructor(private breed: Breed, private group: THREE.Group) {
    [this.mesh, this.shifts] = this.make();
  }

  private make(): [THREE.InstancedMesh, THREE.InstancedBufferAttribute] {
    const { source, solid, index } = this.breed;
    const geometry = new THREE.BufferGeometry();
    // Mêmes sommets que l'original : rien n'est recopié.
    for (const [name, a] of Object.entries(source.attributes)) geometry.setAttribute(name, a);
    geometry.setIndex(index);
    const shifts = new THREE.InstancedBufferAttribute(new Float32Array(this.room), 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    if (solid) geometry.setAttribute('aShift', shifts);
    const mesh = new THREE.InstancedMesh(geometry, solid ? gritHerd : glow, this.room);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = mesh.receiveShadow = solid;
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    // Semé au loin, il ne cache presque rien : la passe de profondeur coûterait plus qu'elle n'épargne.
    mesh.layers.set(OVERLAY);
    let count = 0;
    mesh.onBeforeRender = () => this.cut(this.near * this.breed.view.pixel * this.breed.coarse);
    mesh.onBeforeShadow = () => {
      // Une forme de moins de trois pixels à l'écran n'y fait pas d'ombre qu'on voie.
      this.cut(Math.max(this.breed.view.shade, this.near * this.breed.view.pixel * 4 * this.breed.coarse));
      count = mesh.count;
      mesh.count = this.front;
    };
    mesh.onAfterShadow = () => (mesh.count = count);
    this.group.add(mesh);
    return [mesh, shifts];
  }

  private cut(least: number) {
    const { steps } = this.breed;
    let [lo, hi] = [0, steps.length];
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (steps[mid].size * this.scale >= least) lo = mid + 1;
      else hi = mid;
    }
    this.mesh.geometry.setDrawRange(0, lo ? steps[lo - 1].end : 0);
  }

  clear() {
    this.front = this.back = this.late.length = this.scale = 0;
    this.near = Infinity;
  }

  add(m: ArrayLike<number>, at: number, shift: number, distance: number, scale: number, shade: boolean) {
    this.near = Math.min(this.near, distance);
    this.scale = Math.max(this.scale, scale);
    if (!shade && this.breed.solid) return void this.late.push({ m, at, shift });
    this.put(this.front++, m, at, shift);
  }

  private put(i: number, m: ArrayLike<number>, at: number, shift: number) {
    if (i >= this.room) this.grow();
    const { array } = this.mesh.instanceMatrix;
    for (let k = 0; k < 16; k++) array[i * 16 + k] = m[at + k];
    this.shifts.array[i] = shift;
  }

  private grow() {
    const [old, before] = [this.mesh, this.shifts];
    this.room *= 2;
    [this.mesh, this.shifts] = this.make();
    this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
    this.shifts.array.set(before.array);
    this.strike(old);
  }

  /** Les sommets sont ceux de l'original : on ne libère que ce qui est à nous. */
  private strike(mesh: THREE.InstancedMesh) {
    mesh.removeFromParent();
    mesh.dispose();
    for (const name of Object.keys(this.breed.source.attributes)) mesh.geometry.deleteAttribute(name);
    mesh.geometry.setIndex(null);
    mesh.geometry.dispose();
  }

  close() {
    for (const { m, at, shift } of this.late) this.put(this.front + this.back++, m, at, shift);
    const { mesh, shifts } = this;
    mesh.count = this.front + this.back;
    mesh.visible = mesh.count > 0;
    if (!mesh.count) return;
    for (const a of [mesh.instanceMatrix, shifts]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, mesh.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  free() {
    this.strike(this.mesh);
  }
}

/** Une sorte d'objet : mêmes triangles, même matière. */
class Breed {
  /** Sa place dans le lot, sinon ses propres dessins. */
  readonly piece: Piece | null;
  readonly bands: Band[];
  index: THREE.BufferAttribute;
  readonly steps: { size: number; end: number }[];
  readonly centre: THREE.Vector3;
  readonly radius: number;
  used = 0;
  /** Combien de pixels il faut à une forme pour mériter d'être dessinée : le menu fretin se contente de peu. */
  readonly coarse: number;
  /** L'original n'existe plus. */
  gone = false;
  private leave = () => (this.gone = true);

  constructor(readonly source: THREE.BufferGeometry, readonly solid: boolean, readonly view: View, group: THREE.Group, private lot: Lot | null) {
    ({ index: this.index, steps: this.steps } = graded(source));
    if (!source.boundingSphere) source.computeBoundingSphere();
    this.centre = source.boundingSphere!.center;
    this.radius = source.boundingSphere!.radius;
    this.coarse = source.userData.coarse ?? 1;
    this.piece = lot && solid && lot.suits(source) ? lot.store(source, this.index.array as Uint32Array, this.steps) : null;
    this.bands = this.piece ? [] : BANDS.map(() => new Band(this, group));
    // Déjà sur la carte graphique.
    if (this.piece) this.index = null!;
    source.addEventListener('dispose', this.leave);
  }

  free() {
    this.source.removeEventListener('dispose', this.leave);
    for (const b of this.bands) b.free();
    if (this.piece) this.lot!.drop(this.piece);
  }
}

export class Herd {
  readonly group = new THREE.Group();
  enabled = true;
  private breeds = new Map<THREE.BufferGeometry, Breed>();
  private seen = new Map<THREE.BufferGeometry, number>();
  private stamp = 0;
  private sphere = new THREE.Sphere();
  private frustum = new THREE.Frustum();
  private shadow = new THREE.Frustum();
  /** Ce que l'eau reflète (mirror.ts), quand on la voit. */
  private glass?: THREE.Frustum;
  private m = new THREE.Matrix4();

  private lot: Lot | null;

  constructor(private view: View, renderer: THREE.WebGLRenderer) {
    this.group.matrixWorldAutoUpdate = false;
    this.lot = Lot.fits(renderer) ? new Lot(renderer, view) : null;
    if (this.lot) this.group.add(this.lot.mesh);
  }

  /** Juste avant de dessiner, toutes les places à jour. `light` : le soleil, dont l'ombre est déjà cadrée. */
  gather(roots: Iterable<THREE.Object3D>, camera: THREE.Camera, light: THREE.Camera, glass?: THREE.Camera) {
    this.stamp++;
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.glass = glass && (this.glass ?? new THREE.Frustum()).setFromProjectionMatrix(this.m.multiplyMatrices(glass.projectionMatrix, glass.matrixWorldInverse));
    this.shadow.setFromProjectionMatrix(this.m.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse));
    this.seen.clear();
    this.lot?.begin();
    for (const b of this.breeds.values()) for (const band of b.bands) band.clear();
    for (const root of roots) if (root.visible) this.visit(root);
    this.lot?.close(!!glass);
    for (const [geometry, b] of this.breeds) {
      for (const band of b.bands) band.close();
      if (!b.gone && this.stamp - b.used < FORGET) continue;
      b.free();
      this.breeds.delete(geometry);
    }
  }

  private visit(o: THREE.Object3D) {
    if (!o.visible) return;
    if ((o as THREE.Mesh).isMesh) this.take(o as THREE.Mesh);
    for (const child of o.children) this.visit(child);
  }

  private take(mesh: THREE.Mesh) {
    const many = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    const solid = mesh.material === grit;
    const woven = mesh.layers instanceof Woven;
    const breed = this.enabled && mesh.layers.mask === 1 && (solid || (mesh.material === glow && !many)) ? this.breed(mesh.geometry, solid, !!many) : null;
    if (!breed) {
      // Il passe au broyeur, ou il est seul de sa sorte : il se dessine lui-même.
      if (!woven) return;
      const { mask } = mesh.layers;
      mesh.layers = new THREE.Layers();
      mesh.layers.mask = mask;
      return;
    }
    if (!woven) {
      const hidden = new Woven();
      hidden.mask = mesh.layers.mask;
      mesh.layers = hidden;
    }
    breed.used = this.stamp;
    if (!many) return this.place(breed, mesh.matrixWorld.elements, 0, 0);
    // Semés une fois pour toutes, dans le repère du monde.
    const { array } = many.instanceMatrix;
    for (let i = 0; i < many.count; i++) this.place(breed, array, i * 16, i % 23);
  }

  private breed(geometry: THREE.BufferGeometry, solid: boolean, many: boolean) {
    const known = this.breeds.get(geometry);
    // Le métal passe toujours par ici, même seul de sa sorte : c'est cette matière-là qui s'enfonce dans le sable (desert.ts).
    if (known || many || solid) return known ?? this.found(geometry, solid);
    const n = (this.seen.get(geometry) ?? 0) + 1;
    this.seen.set(geometry, n);
    // Dès qu'on en voit deux ; ceux déjà passés à cette image rejoignent à la suivante.
    if (n === 2) this.found(geometry, solid);
    return null;
  }
  private found(geometry: THREE.BufferGeometry, solid: boolean) {
    const breed = new Breed(geometry, solid, this.view, this.group, this.lot);
    this.breeds.set(geometry, breed);
    return breed;
  }

  private place(breed: Breed, m: ArrayLike<number>, at: number, shift: number) {
    const [a, b, c] = [m[at], m[at + 1], m[at + 2]];
    const scale = Math.sqrt(a * a + b * b + c * c);
    // Déjà ramassé.
    if (scale < 1e-6) return;
    const { x, y, z } = breed.centre;
    const { sphere } = this;
    sphere.center.set(a * x + m[at + 4] * y + m[at + 8] * z + m[at + 12], b * x + m[at + 5] * y + m[at + 9] * z + m[at + 13], c * x + m[at + 6] * y + m[at + 10] * z + m[at + 14]);
    // Un tas écrasé s'élargit un peu.
    sphere.radius = breed.radius * scale * 1.1;
    const shade = breed.solid && this.shadow.intersectsSphere(sphere);
    const seen = this.frustum.intersectsSphere(sphere) || !!this.glass?.intersectsSphere(sphere);
    if (!shade && !seen) return;
    const far = Math.max(0, sphere.center.distanceTo(this.view.eye) - sphere.radius);
    const size = (sphere.radius * 2) / (far * this.view.pixel * breed.coarse);
    if (size < 1) return;
    // Grand de quelques pixels, il ne jette pas d'ombre qu'on remarque.
    if (breed.piece) {
      const dark = shade && size > 8;
      if (!dark && !seen) return;
      const least = (far * this.view.pixel * breed.coarse) / scale;
      // Une forme de moins de quatre pixels à l'écran n'y fait pas d'ombre qu'on voie.
      this.lot!.add(breed.piece, m, at, shift, far, seen ? least : Infinity, dark ? Math.max(this.view.shade / scale, least * 4) : Infinity);
      return;
    }
    breed.bands[far < BANDS[0] ? 0 : far < BANDS[1] ? 1 : 2].add(m, at, shift, far, scale, shade && size > 8);
  }

  get stats() {
    return { breeds: this.breeds.size, drawn: [...this.breeds.values()].reduce((n, b) => n + b.bands.reduce((s, k) => s + k.mesh.count, 0), this.lot?.drawn ?? 0) };
  }
}
