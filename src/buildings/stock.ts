import * as THREE from 'three';
import { seeded } from '../random';
import { KINDS, type Blueprint, type KindId } from './kinds';
import { Mason, type Bit } from './mason';
import { matter, type Matter } from './matter';

/** Mètres par case de la carte des recoins. */
const FINE = 0.8;

/**
 * Où la lumière du ciel entre, et où elle n'entre pas : sans ça, une pièce ouverte serait aussi claire que la rue.
 * On balaie le bâtiment dans vingt-six directions ; chaque case garde ce qui lui arrive. Se refait en quelques
 * millisecondes quand un pan est tombé.
 */
export class Hollow {
  readonly texture: THREE.Data3DTexture;
  readonly min = new THREE.Vector3();
  readonly size = new THREE.Vector3();
  private n: [number, number, number];
  private cell: Uint32Array;
  private area: Float32Array;
  private bit: Uint16Array;
  private pass: Float32Array;
  private sum: Float32Array;
  private ray: Float32Array;

  constructor(geo: THREE.BufferGeometry, bits: Bit[], CELL = FINE) {
    const lo = new THREE.Vector3(Infinity, 0, Infinity);
    const hi = new THREE.Vector3(-Infinity, 1, -Infinity);
    for (const b of bits) {
      lo.min(b.lo);
      hi.max(b.hi);
    }
    lo.y = -1;
    lo.addScalar(-CELL * 2);
    hi.addScalar(CELL * 2);
    const n = [0, 1, 2].map((i) => Math.ceil((hi.getComponent(i) - lo.getComponent(i)) / CELL)) as [number, number, number];
    this.n = n;
    this.min.copy(lo);
    this.size.set(n[0] * CELL, n[1] * CELL, n[2] * CELL);
    // Chaque triangle est semé de points : assez pour savoir combien de surface traverse chaque case.
    const cells: number[] = [];
    const areas: number[] = [];
    const owners: number[] = [];
    const pos = geo.getAttribute('position');
    const own = geo.getAttribute('skinIndex');
    const index = geo.getIndex()!;
    const [a, b, c, e, f, g] = Array.from({ length: 6 }, () => new THREE.Vector3());
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      const area = g.crossVectors(e.subVectors(b, a), f.subVectors(c, a)).length() / 2;
      if (area < 0.02) continue;
      const m = Math.max(1, Math.ceil(Math.sqrt(area * 2) / (CELL * 0.7)));
      const id = own.getX(index.getX(i));
      for (let u = 0; u < m; u++) for (let v = 0; v < m - u; v++) {
        const [s, t] = [(u + 0.33) / m, (v + 0.33) / m];
        const x = Math.floor((a.x + e.x * s + f.x * t - lo.x) / CELL);
        const y = Math.floor((a.y + e.y * s + f.y * t - lo.y) / CELL);
        const z = Math.floor((a.z + e.z * s + f.z * t - lo.z) / CELL);
        if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue;
        cells.push(x + n[0] * (y + n[1] * z));
        areas.push((area / ((m * (m + 1)) / 2)) / (CELL * CELL));
        owners.push(id);
      }
    }
    this.cell = new Uint32Array(cells);
    this.area = new Float32Array(areas);
    this.bit = new Uint16Array(owners);
    const total = n[0] * n[1] * n[2];
    [this.pass, this.sum, this.ray] = [new Float32Array(total), new Float32Array(total), new Float32Array(total)];
    this.texture = new THREE.Data3DTexture(new Uint8Array(total), ...n);
    this.texture.format = THREE.RedFormat;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.unpackAlignment = 1;
    this.sweep();
  }

  /** Combien de ciel voit ce point, de 0 à 1. */
  open(x: number, y: number, z: number) {
    const [nx, ny, nz] = this.n;
    const [i, j, k] = [((x - this.min.x) / this.size.x) * nx, ((y - this.min.y) / this.size.y) * ny, ((z - this.min.z) / this.size.z) * nz].map(Math.floor);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 1;
    return (this.texture.image.data as Uint8Array)[i + nx * (j + ny * k)] / 255;
  }

  private clean = false;
  /** `gone` : morceaux qui ne font plus d'ombre. Sans rien : bâtiment intact. */
  sweep(gone?: (bit: number) => boolean) {
    this.job = null;
    if (!gone && this.clean) return;
    for (const _ of this.work(gone));
    this.clean = !gone;
  }
  private job: Generator<void> | null = null;
  /** La même chose, étalée sur plusieurs images : `tick` avance le travail. */
  ease(gone: Set<number>) {
    this.clean = false;
    this.job = this.work((i) => gone.has(i));
  }
  /** Au plus `most` millisecondes. */
  tick(most: number) {
    const until = performance.now() + most;
    while (this.job && performance.now() < until) if (this.job.next().done) this.job = null;
  }

  private *work(gone?: (bit: number) => boolean): Generator<void> {
    const [nx, ny, nz] = this.n;
    const { pass, sum, ray, cell, area, bit } = this;
    pass.fill(0);
    sum.fill(0);
    for (let i = 0; i < cell.length; i++) if (!gone?.(bit[i])) pass[cell[i]] += area[i];
    for (let i = 0; i < pass.length; i++) pass[i] = Math.exp(-pass[i] * 1.5);
    yield;
    let whole = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy && !dz) continue;
      // `dy` négatif : la lumière descend. Celle qui remonte du sable est plus faible.
      const weight = (dy < 0 ? 1.4 : dy ? 0.35 : 0.7) / Math.hypot(dx, dy, dz);
      whole += weight;
      const step = dx + nx * (dy + ny * dz);
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const [x, y, z] = [dx < 0 ? nx - 1 - i : i, dy < 0 ? ny - 1 - j : j, dz < 0 ? nz - 1 - k : k];
        const at = x + nx * (y + ny * z);
        const edge = (dx && i === 0) || (dy && j === 0) || (dz && k === 0);
        const come = edge ? 1 : ray[at - step] * pass[at - step];
        ray[at] = come;
        sum[at] += come * weight;
      }
      yield;
    }
    const data = this.texture.image.data as Uint8Array;
    for (let i = 0; i < sum.length; i++) data[i] = (sum[i] / whole) * 255;
    this.texture.needsUpdate = true;
  }
}

/** Un modèle de bâtiment : une géométrie, partagée d'une partie à l'autre. */
export interface Model extends Blueprint {
  kind: KindId;
  name: string;
  geo: THREE.BufferGeometry;
  bits: Bit[];
  hollow: Hollow;
  material: Matter;
}

export function model(kind: KindId, seed: number): Model {
  const rng = seeded(seed);
  const mason = new Mason(rng);
  const plan = KINDS[kind].draw(mason, rng);
  const { geo, bits } = mason.build();
  const hollow = new Hollow(geo, bits);
  const material = matter();
  material.hollow.uHollow.value = hollow.texture;
  material.hollow.uHollowMin.value.copy(hollow.min);
  material.hollow.uHollowSize.value.copy(hollow.size);
  return { ...plan, kind, name: KINDS[kind].name, geo, bits, hollow, material };
}

/** De quoi remplir la plus grande carte : dans l'ordre, les plus parlants d'abord. Le premier chiffre est la graine du modèle. */
export const CAST: [KindId, number][] = [
  ['immeuble', 11], ['station', 3], ['usine', 5], ['pont', 8], ['chateau', 2], ['parking', 4], ['silos', 9], ['cheminee', 6], ['immeuble', 27],
  ['citerne', 7], ['parking', 31], ['station', 22], ['usine', 16], ['silos', 34], ['pont', 41], ['immeuble', 52], ['cheminee', 19],
];
let models: Model[] | null = null;
/** Tout le stock, dessiné une seule fois. */
export const stock = () => (models ??= CAST.map(([kind, seed]) => model(kind, seed)));
