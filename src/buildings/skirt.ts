import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { seeded } from '../random';
import { OVERLAY } from '../materials';
import { heightAt } from '../terrain';
import { bar, lump } from './rubble';
import { Mason } from './mason';
import { FINISH, matter, type Matter, type Stuff } from './matter';
import { rise, type Mound } from './mounds';

/** Même matière pour toutes les congères et tous les tas : ils sont dehors, aucun recoin à assombrir. */
let shared: Matter | null = null;
export const loam = () => {
  if (!shared) {
    shared = matter();
    shared.hollow.uOnGround.value = 1;
    // Le bord s'efface dans le sol, quelle que soit sa couleur ici : sable roux, sel ou rouille.
    shared.transparent = true;
    shared.depthWrite = true;
  }
  return shared;
};

/** Ce qui entoure un bâtiment et que `mound` ajoute au relief : la congère, puis le tas de gravats qui monte. */
export class Skirt {
  readonly mesh: THREE.Mesh;
  /** Hauteur de chaque sommet sans le tas, et ce que le tas y ajoute. */
  private base: Float32Array;
  private more: Float32Array;
  private shown = 1;

  /** `near` : distance au mur le plus proche. `heap` : le tas qui grandit ; le reste est déjà là. */
  constructor(mounds: Mound[], heap: Mound | null, near: (x: number, z: number) => number, seed: number, stones: Stuff[]) {
    const all = heap ? [...mounds, heap] : mounds;
    const lo = [Math.min(...all.map((m) => m.x - reach(m, 0))), Math.min(...all.map((m) => m.z - reach(m, 1)))];
    const hi = [Math.max(...all.map((m) => m.x + reach(m, 0))), Math.max(...all.map((m) => m.z + reach(m, 1)))];
    const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    const step = 1.5;
    const [nx, nz] = [Math.ceil((hi[0] - lo[0]) / step), Math.ceil((hi[1] - lo[1]) / step)];
    const count = (nx + 1) * (nz + 1);
    const [pos, normal, tint, kind, face] = [new Float32Array(count * 3), new Int8Array(count * 4), new Uint8Array(count * 4), new Uint8Array(count * 4), new Float32Array(count * 4)];
    const [base, more] = [new Float32Array(count), new Float32Array(count)];
    const grown = heap?.grow ?? 0;
    const heapAt = (x: number, z: number) => {
      if (!heap) return 0;
      heap.grow = 1;
      const h = rise(heap, x, z);
      heap.grow = grown;
      return h;
    };
    const still = (x: number, z: number) => mounds.reduce((h, m) => Math.max(h, rise(m, x, z)), 0);
    // Le bord plonge sous la dune : aucune couture, même si le sol affiché est un peu plus grossier que le calcul.
    const tuck = (h: number) => Math.min(0.12, h * 0.6 - 0.12);
    const fade = (h: number) => THREE.MathUtils.smoothstep(h, 0.1, 0.42) * 255;
    const bare = (x: number, z: number) => heightAt(x, z) - Math.max(still(x, z), heap ? rise(heap, x, z) : 0);
    const tall = new Float32Array(count);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i;
      const [x, z] = [lo[0] + i * step, lo[1] + j * step];
      const [a, b, ground] = [still(x, z), heapAt(x, z), bare(x, z)];
      base[k] = ground + a + tuck(a);
      more[k] = ground + Math.max(a, b) + tuck(Math.max(a, b)) - base[k];
      tall[k] = base[k] + more[k];
      pos.set([x - mid[0], tall[k], z - mid[1]], k * 3);
      const rubble = b > a + 0.1;
      const shade = Math.max(0, 1 - Math.max(0, near(x, z)) / 2.6) * (heap ? 0 : 0.8);
      const c = rubble ? stones[0].c : '#ffffff';
      const col = new THREE.Color(c);
      tint.set([Math.sqrt(col.r) * 255, Math.sqrt(col.g) * 255, Math.sqrt(col.b) * 255, fade(Math.max(a, b))], k * 4);
      kind.set([rubble ? FINISH.gravats : FINISH.sable, 128, 90, (rubble ? 0.7 : shade) * 255], k * 4);
      face.set([1, 1, 2, 2], k * 4);
    }
    const n = new THREE.Vector3();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const h = (a: number, b: number) => tall[Math.min(nz, Math.max(0, b)) * (nx + 1) + Math.min(nx, Math.max(0, a))];
      n.set(h(i - 1, j) - h(i + 1, j), step * 2, h(i, j - 1) - h(i, j + 1)).normalize();
      normal.set([n.x * 127, n.y * 127, n.z * 127, 0], (j * (nx + 1) + i) * 4);
    }
    const index: number[] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      const corners = [k, k + 1, k + nx + 1, k + nx + 2];
      // Les carreaux entièrement sous le sable ne servent à rien.
      if (corners.every((c) => base[c] + Math.max(0, more[c]) < bare(lo[0] + (c % (nx + 1)) * step, lo[1] + Math.floor(c / (nx + 1)) * step) - 0.08)) continue;
      index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
    let geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 4, true));
    geo.setAttribute('aStuff', new THREE.BufferAttribute(kind, 4, true));
    geo.setAttribute('aFace', new THREE.BufferAttribute(face, 4));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
    this.base = base;
    this.more = more;
    if (heap) {
      // Des blocs qui dépassent du tas, posés dessus un à un.
      const mason = new Mason(seeded(seed));
      const { rng } = mason;
      const rests: [number, number, number][] = [];
      mason.piece('sol', () => {
        const wanted = Math.min(90, Math.round(heap.rx * heap.rz * 0.34));
        for (let i = 0; i < wanted; i++) {
          const [a, r] = [rng() * 6.283, Math.sqrt(rng()) * 0.93];
          const [u, v] = [Math.sin(a) * r * heap.rx, Math.cos(a) * r * heap.rz];
          const [x, z] = [heap.x + u * heap.cos + v * heap.sin, heap.z - u * heap.sin + v * heap.cos];
          const [ground, up] = [bare(x, z) + still(x, z), Math.max(0, heapAt(x, z) - still(x, z))];
          const from = rests.length;
          const before = mason.size;
          if (rng() < 0.16) bar(mason, [x - mid[0], ground + up - 0.2, z - mid[1]]);
          else lump(mason, [x - mid[0], ground + up, z - mid[1]], 0.35 + rng() ** 2 * 1.35, stones);
          for (let k = before; k < mason.size; k++) rests.push([from, ground, up]);
        }
      });
      const { geo: rocks } = mason.build();
      for (const key of ['skinIndex', 'skinWeight']) rocks.deleteAttribute(key);
      const count2 = rocks.getAttribute('position').count;
      this.base = new Float32Array(count + count2);
      this.more = new Float32Array(count + count2);
      this.base.set(base);
      this.more.set(more);
      const py = rocks.getAttribute('position');
      for (let k = 0; k < count2; k++) {
        const up = rests[k][2];
        this.base[count + k] = py.getY(k) - up - 0.9;
        this.more[count + k] = up + 0.9;
      }
      const whole = mergeGeometries([geo, rocks]);
      geo.dispose();
      rocks.dispose();
      geo = whole;
    }
    this.mesh = new THREE.Mesh(geo, loam());
    this.mesh.position.set(mid[0], 0, mid[1]);
    this.mesh.receiveShadow = true;
    // Hors de la passe de profondeur, qui ne sait pas effacer un bord ; dessiné avant les fumées.
    this.mesh.layers.set(OVERLAY);
    this.mesh.renderOrder = -1;
    this.mesh.castShadow = !!heap;
    geo.computeBoundingSphere();
    if (heap) this.rise(grown);
  }

  /** Le tas monte. */
  rise(k: number) {
    if (Math.abs(k - this.shown) < 0.004) return;
    this.shown = k;
    const at = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.base.length; i++) at.setY(i, this.base[i] + this.more[i] * k);
    at.needsUpdate = true;
  }

  free() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

/** Demi-largeur d'un tas, sur l'axe x ou z du monde. */
const reach = (m: Mound, axis: 0 | 1) => (axis ? Math.hypot(m.rx * m.sin, m.rz * m.cos) : Math.hypot(m.rx * m.cos, m.rz * m.sin)) + 1.5;
