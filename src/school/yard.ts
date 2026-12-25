import * as THREE from 'three';
import { AREAS } from '../areas';
import { grit } from '../materials';
import type { Desert } from '../match/desert';
import { Batch, metal, placed } from '../parts';
import { seeded, wobble } from '../random';
import { heightAt } from '../relief';

/** Le milieu de la Casse, et le rayon du mur de conteneurs. */
const AREA = AREAS.find((a) => a.id === 'casse')!;
export const YARD = { x: AREA.x, z: AREA.z, r: 165 };
/** Là où attendent ceux dont on n'a pas encore besoin. */
export const AWAY = 520;

/** Une place dans la cour : `a` en tours depuis l'entrée, `r` en part du rayon. */
export const spotIn = (a: number, r: number) => ({ x: YARD.x + Math.sin(a * Math.PI * 2) * YARD.r * r, z: YARD.z + Math.cos(a * Math.PI * 2) * YARD.r * r });
/** Dehors, du côté du centre du monde : hors de vue et hors de portée. */
export const outside = (n: number) => {
  const d = Math.hypot(YARD.x, YARD.z) || 1;
  const a = Math.atan2(-YARD.x / d, -YARD.z / d) + (n - 0.5) * 0.7;
  return { x: YARD.x + Math.sin(a) * AWAY, z: YARD.z + Math.cos(a) * AWAY };
};

/** Le désert du tuto : moi près de l'entrée, un petit géant au milieu, et les deux autres dehors. */
export function yardDesert(seats: number): Desert {
  const home = spotIn(0, 0.62);
  const giant = spotIn(0.5, 0.12);
  const starts = Array.from({ length: seats }, (_, i) => (i ? { ...outside(i - 1), yaw: 0 } : { ...home, yaw: Math.atan2(YARD.x - home.x, YARD.z - home.z) }));
  return { starts, giants: [{ size: 1, ...giant, toward: [[home.x, home.z], null] }] };
}

const PAINT = ['#7a3b22', '#5c4a35', '#3f5552', '#8a6a2c', '#4b3a33'];

/** Le mur : des conteneurs empilés de travers, rouillés, qui ferment la cour. */
export function fence() {
  const rng = seeded(4242);
  const group = new THREE.Group();
  group.name = 'casse';
  const [L, H, D] = [12, 2.9, 2.6];
  const spots: THREE.Matrix4[][] = PAINT.map(() => []);
  const around = Math.floor((Math.PI * 2 * (YARD.r + 5)) / (L + 0.8));
  for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2;
    const high = 3 + Math.floor(rng() * 3.4);
    let y = 0;
    for (let k = 0; k < high; k++) {
      const r = YARD.r + 5 + wobble(rng) * (k ? 0.9 : 0.4);
      const [x, z] = [YARD.x + Math.sin(a) * r, YARD.z + Math.cos(a) * r];
      if (!k) y = heightAt(x, z) - 0.7;
      // Le dernier de la pile a parfois glissé.
      const slid = k === high - 1 && rng() < 0.3;
      spots[Math.floor(rng() * PAINT.length)].push(placed([x, y + H / 2, z], [slid ? wobble(rng) * 0.12 : 0, a + wobble(rng) * (k ? 0.1 : 0.03), slid ? wobble(rng) * 0.1 : 0]));
      y += H;
    }
  }
  spots.forEach((list, i) => {
    const b = new Batch(rng);
    const skin = metal(PAINT[i], 0.85);
    b.box(L, H, D, skin, [0, 0, 0]);
    // Les ondes de la tôle, les montants, et les barres des portes.
    for (const s of [-1, 1]) for (let n = 0; n < 22; n++) b.box(0.26, H - 0.36, 0.1, skin, [-L / 2 + 0.55 + n * 0.52, 0, s * (D / 2 + 0.03)]);
    for (const x of [-1, 1]) for (const s of [-1, 1]) b.box(0.22, H + 0.04, 0.22, metal('#2c2420', 0.9), [x * (L / 2 - 0.08), 0, s * (D / 2 - 0.04)]);
    for (const x of [-1, 1]) for (const z of [-0.5, 0.5]) b.box(0.08, H - 0.3, 0.08, metal('#6a5a48', 0.8), [x * (L / 2 + 0.05), 0, z]);
    const mesh = new THREE.InstancedMesh(b.geometry(), grit, Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach((m, n) => mesh.setMatrixAt(n, m));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  });
  return group;
}

/** Le but : un cercle au sol et une colonne de lumière qu'on voit au-dessus des tas. */
export class Beacon {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private beam: THREE.Mesh;
  private t = 0;
  constructor() {
    const gold = (opacity: number) => new THREE.MeshBasicMaterial({ color: '#ffb45a', transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), gold(0.85));
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 60, 12, 1, true).translate(0, 30, 0), gold(0.28));
    this.group.add(this.ring, this.beam);
    this.group.visible = false;
  }
  update(dt: number, at: { x: number; z: number } | null, r: number) {
    this.group.visible = !!at;
    if (!at) return;
    this.t += dt;
    let top = -Infinity;
    for (let i = 0; i < 12; i++) top = Math.max(top, heightAt(at.x + Math.sin(i * 0.524) * r, at.z + Math.cos(i * 0.524) * r));
    this.group.position.set(at.x, top + 0.35, at.z);
    this.ring.scale.setScalar(r * (1 + Math.sin(this.t * 3) * 0.05));
  }
}
