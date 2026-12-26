import * as THREE from 'three';
import { at } from './bodies';
import { FAMILY_IDS, type Family, type Size } from './evolution';
import type { Landmark } from './landmarks';
import type { Ore } from './ore';
import { grit, OVERLAY, WIND } from './materials';
import { Batch, DARK, IRON, matte, metal, riveted, RUSTY, type Mat } from './parts';
import type { PieceId } from './pieces';
import { mounds } from './debris';
import { pick, seeded, wobble, type Rng } from './random';
import { heightAt, type Terrain } from './terrain';
import { wreck } from './wrecks';

/** Quelque chose à avaler, d'une famille et d'une taille données. */
export interface Site {
  family: Family;
  size: Size;
  scrap: number;
  /** Rayon et hauteur, une fois dressée. */
  half: number;
  tall: number;
  at: THREE.Vector3;
  yaw: number;
  group: THREE.Group;
  /** libre, prise par quelqu'un, ou avalée. */
  state: 'free' | 'caught' | 'gone';
  /** Profondeur d'enfouissement au départ, et maintenant. */
  buried: number;
  sunk: number;
  /** Le géant dont c'est le cœur. */
  heart: Landmark | null;
  /** Le même nom sur tous les ordinateurs : c'est avec lui qu'on la réclame. */
  key: string;
  /** Carcasse d'un joueur : tout le monde peut l'avaler, et une pièce y est restée. */
  wreck?: { name: string; color: string; loot: PieceId | null };
  /** Celui dont elle borde la traînée ; elle dort sous le sable tant qu'il dort. */
  owner?: Landmark;
}

export const SITE_SCRAP: Record<Size, number> = { 1: 25, 2: 75, 3: 190 };
const HALF: Record<Size, number> = { 1: 1.5, 2: 3.4, 3: 7.6 };

/** La braise qu'on devine dans le cœur, et le métal de sa peau, par famille. */
const CORE: Record<Family, { ember: string; skin: Mat; coat: Mat }> = {
  acier: { ember: '#ff8a2e', skin: metal('#4d4a46', 0.8), coat: metal('#7d6230', 0.72) },
  moteurs: { ember: '#ff6420', skin: metal('#4a4745', 0.7, 'cast'), coat: metal('#6b4136', 0.74) },
  cuivre: { ember: '#f08a30', skin: metal('#46705f', 0.68), coat: metal('#5a4a30', 0.72) },
  chimie: { ember: '#c08a30', skin: metal('#4f5640', 0.74), coat: metal('#6d6640', 0.74) },
};

/**
 * Le cœur d'un géant : sa chaudière, arrachée avec son berceau. Elle est couchée de travers, éventrée d'un côté, la suie autour de la porte.
 * On ne la confond avec rien : c'est la seule épave ronde et entière, et la seule où il reste du feu.
 */
function core(b: Batch, rng: Rng, family: Family, size: Size) {
  const { ember, skin, coat } = CORE[family];
  const [Y, R, L] = [0.72, 0.56, 1.5];
  const seams = 5 + size;
  /** Un point de la virole : bosselée, et écrasée du côté où elle est tombée. */
  const skinAt = (t: number, a: number, out = 0): [number, number, number] => {
    const dent = 0.16 * Math.max(0, Math.cos(a - 2.1)) ** 3 * Math.max(0, 1 - Math.abs(t - 0.62) * 3);
    const r = R * (1 - dent + 0.012 * Math.sin(a * 7 + t * 23) + 0.008 * Math.sin(a * 17)) + out;
    return [Math.sin(a) * r, Y + Math.cos(a) * r, (t - 0.5) * L];
  };
  b.at(at([0, -0.04, 0], [0.09, 0, 0.13], HALF[size] * 0.98), () => {
    // Le berceau : deux longerons tordus, des traverses, des selles.
    for (const s of [-1, 1]) {
      const turn = s * 0.05;
      b.at(at([s * 0.44, 0.12, 0.06], [s * 0.03, turn, 0]), () => {
        b.box(0.025, 0.15, 1.9, RUSTY, [0, 0, 0]);
        for (const y of [-0.08, 0.08]) b.box(0.13, 0.02, 1.9, RUSTY, [0, y, 0]);
        for (let i = 0; i < 7; i++) b.box(0.1, 0.14, 0.014, RUSTY, [s * 0.03, 0, -0.8 + i * 0.27]);
      });
      for (const z of [-0.5, 0.42]) {
        b.beam([s * 0.44, 0.18, z], [s * 0.43, 0.46, z], 0.07, IRON);
        b.beam([s * 0.44, 0.18, z + 0.18], [s * 0.42, 0.42, z + 0.02], 0.035, RUSTY);
      }
    }
    for (const z of [-0.76, -0.1, 0.58]) b.box(1.02, 0.07, 0.08, RUSTY, [0, 0.12, z], [0, wobble(rng) * 0.08, 0]);
    // Les viroles, une tôle après l'autre, décalées d'un clin. Il en manque un morceau sur le flanc.
    const rows = 4;
    for (let k = 0; k < rows; k++) {
      const [t0, t1] = [k / rows - 0.008, (k + 1) / rows + 0.008];
      const hole = k === 2;
      const [from, to] = hole ? [-0.55, 4.55] : [0, 6.2832];
      const cols = 26;
      const grid = Array.from({ length: 5 }, (_, j) => Array.from({ length: cols + 1 }, (_, i) => {
        const a = to + ((from - to) * i) / cols;
        const ragged = hole && (i === 0 || i === cols) ? (rng() - 0.5) * 0.24 : 0;
        return skinAt(t0 + ((t1 - t0) * j) / 4, a + ragged, k % 2 ? 0.012 : 0);
      }));
      b.shell(grid, riveted(k % 2 ? skin : coat, -0.075 * HALF[size] ** 0.35), hole);
    }
    // Dedans : du noir, et les tubes de fumée par la déchirure.
    b.band(R * 0.86, R * 0.86, L * 0.94, matte('#0c0a09'), [0, Y, 0], 'z', 20);
    for (let i = 0; i < 6; i++) {
      const a = -1.35 + i * 0.13;
      b.tube([[Math.sin(a) * R * 0.9, Y + Math.cos(a) * R * 0.9, -0.12], [Math.sin(a) * R * (0.93 + rng() * 0.12), Y + Math.cos(a) * R * 0.9 - rng() * 0.08, 0.16], [Math.sin(a) * R * 0.9, Y + Math.cos(a) * R * 0.88, 0.42]], [0.022], i % 3 ? RUSTY : IRON, 7, 5);
    }
    // La peau ouverte, roulée vers le dehors.
    b.shell(Array.from({ length: 5 }, (_, j) => Array.from({ length: 6 }, (_, i): [number, number, number] => {
      const q = i / 5;
      return [-0.42 - q * 0.36 + q * q * 0.1, Y + 0.3 + Math.sin(q * 2.6) * 0.16 - q * q * 0.34 + wobble(rng) * 0.018, 0.02 + j * 0.085 + wobble(rng) * 0.02 * q];
    })), coat, true, true);
    // Les deux fonds bombés, boulonnés ; celui de devant porte la porte du foyer.
    for (const s of [-1, 1]) {
      b.lathe([[R * 1.05, -0.03], [R * 1.05, 0.03], [R * 0.93, 0.055], [R * 0.7, 0.1], [R * 0.35, 0.135], [0, 0.145]], riveted(skin, 0), [0, Y, (s * L) / 2], [(s * Math.PI) / 2, 0, 0], 30);
      const bolts = 16 + size * 6;
      for (let i = 0; i < bolts; i++) {
        const a = (i / bolts) * 6.2832;
        if (rng() < 0.12) continue;
        b.cyl(0.014, 0.014, 0.09, IRON, [Math.sin(a) * R * 0.99, Y + Math.cos(a) * R * 0.99, (s * L) / 2], 'z', 6);
      }
    }
    b.at(at([0.04, Y - 0.14, L / 2 + 0.115], [Math.PI / 2, 0.06, 0]), () => {
      b.cyl(0.2, 0.22, 0.09, IRON, [0, 0, 0], 'y', 18);
      b.shine(new THREE.CylinderGeometry(0.155, 0.155, 0.01, 16), ember, 0.85, [0, 0.046, 0]);
      for (let i = 0; i < 5; i++) b.box(0.022, 0.03, 0.34, DARK, [-0.13 + i * 0.065, 0.055, 0], [0, wobble(rng) * 0.1, 0]);
    });
    // La porte ne tient plus que par un gond.
    b.at(at([0.33, Y - 0.3, L / 2 + 0.2], [1.25, 0.5, 0.35]), () => {
      b.cyl(0.19, 0.19, 0.035, IRON, [0, 0, 0], 'y', 18);
      b.box(0.44, 0.03, 0.05, RUSTY, [-0.06, 0.03, 0.05]);
      b.cyl(0.03, 0.03, 0.09, IRON, [0.02, 0.05, -0.04], 'y', 8);
    });
    // Feuillards, dôme de vapeur, trou d'homme, départs de tuyaux.
    for (const z of [-0.36, 0.3]) b.beam([-0.47, 0.24, z], [-0.55, Y, z], 0.03, RUSTY);
    b.lathe([[0.17, 0], [0.17, 0.05], [0.13, 0.07], [0.13, 0.2], [0.09, 0.26], [0, 0.275]], riveted(coat, 0), [0.03, Y + R - 0.03, -0.22], [0.04, 0, 0.05], 18);
    b.cyl(0.1, 0.1, 0.05, IRON, [-0.06, Y + R + 0.01, 0.5], 'y', 14);
    for (let i = 0; i < 8; i++) b.cyl(0.011, 0.011, 0.07, IRON, [-0.06 + Math.sin(i * 0.785) * 0.082, Y + R + 0.02, 0.5 + Math.cos(i * 0.785) * 0.082], 'y', 5);
    // Un étrier de levage, assez gros pour un grappin.
    b.tube([[0.03, Y + R + 0.16, -0.44], [0.03, Y + R + 0.4, -0.38], [0.03, Y + R + 0.4, -0.06], [0.03, Y + R + 0.16, 0]], [0.032], IRON, 12, 7);
    // Les conduites, coupées net ou pliées jusqu'au sable.
    const stubs: { p: [number, number, number][]; r: number; m: Mat }[] = [
      { p: [[0.4, Y + 0.34, -0.5], [0.72, Y + 0.44, -0.54], [0.84, Y + 0.02, -0.58], [0.98, 0.02, -0.44]], r: 0.05, m: RUSTY },
      { p: [[0.5, Y - 0.05, 0.1], [0.78, Y - 0.06, 0.12], [0.86, Y - 0.16, 0.14]], r: 0.065, m: coat },
      { p: [[-0.44, Y - 0.2, -0.46], [-0.74, Y - 0.24, -0.5], [-0.92, 0.12, -0.72], [-1.12, 0.02, -0.7]], r: 0.042, m: IRON },
      { p: [[0.1, Y + 0.16, -L / 2 - 0.08], [0.12, Y + 0.18, -0.98], [0.2, Y - 0.2, -1.12], [0.32, 0.03, -1.2]], r: 0.075, m: RUSTY },
    ];
    for (const { p, r, m } of stubs) {
      b.tube(p, [r], m, 5 + p.length * 3, 10);
      const [u, v] = [new THREE.Vector3(...p[0]), new THREE.Vector3(...p[1])];
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize());
      for (const k of [0.45, 0.62]) b.at(new THREE.Matrix4().compose(u.clone().lerp(v, k), q, new THREE.Vector3(1, 1, 1)), () => b.cyl(r * 1.7, r * 1.7, 0.022, IRON, [0, 0, 0], 'y', 14));
    }
    for (let i = 0; i < seams; i++) {
      const [a, d] = [rng() * 6.283, 0.75 + rng() * 0.35];
      const w = 0.1 + rng() * 0.16;
      b.shell(Array.from({ length: 3 }, (_, j) => Array.from({ length: 4 }, (_, k): [number, number, number] => [Math.sin(a) * d + (k / 3 - 0.5) * w * 2, 0.03 + rng() * 0.05 + k * 0.012, Math.cos(a) * d + (j / 2 - 0.5) * w])), pick(rng, [coat, skin, RUSTY]), true, true);
    }
  });
}

/** Dessins partagés : chaque sorte n'existe qu'une fois en mémoire. */
function mould(rng: Rng) {
  const casts = new Map<string, THREE.Group>();
  for (const family of FAMILY_IDS) for (const size of [1, 2, 3] as Size[]) {
    const b = new Batch(rng);
    wreck(b, rng, family, size);
    casts.set(family + size, b.build());
  }
  for (const family of FAMILY_IDS) for (const size of [1, 2, 3] as Size[]) {
    const b = new Batch(rng);
    core(b, rng, family, size);
    casts.set(family + size + 'c', b.build());
  }
  return (family: Family, size: Size, heart: boolean) => {
    const copy = casts.get(family + size + (heart ? 'c' : ''))!.clone();
    copy.traverse((o) => o instanceof THREE.Mesh && (o.userData.worn = { material: o.material, layers: o.layers.mask }));
    return copy;
  };
}

const BARE = new THREE.Matrix4().makeScale(0, 0, 0);
/** Toujours les mêmes moules, quelle que soit la partie : on ne les coule qu'une fois. */
let moulds: ReturnType<typeof mould> | null = null;

/** Passe une épave au broyeur (matière tranchée par le plan), ou la remet à neuf. */
export function shredWith(site: Site, material: THREE.Material | null) {
  site.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const worn = o.userData.worn as { material: THREE.Material; layers: number };
    if (!material) {
      o.material = worn.material;
      o.layers.mask = worn.layers;
      o.visible = true;
    } else if (worn.material === grit) {
      o.material = material;
      o.layers.set(OVERLAY);
    } else o.visible = false;
  });
}

/** Les épaves d'une partie : le cœur de chaque géant, et quelques-unes au bord des traînées. Avalées, c'est pour de bon. */
export class Sites {
  readonly group = new THREE.Group();
  readonly list: Site[] = [];
  private rng: Rng;
  private cast: (family: Family, size: Size, heart: boolean) => THREE.Group;
  /** Le sable que le vent a poussé contre chacune, et sa place dans le lot. */
  private sand: THREE.InstancedMesh;
  private piles = new Map<Site, { slot: number; matrix: THREE.Matrix4 }>();

  constructor(private terrain: Terrain, ore: Ore, landmarks: Landmark[], seed: number) {
    this.rng = seeded(seed);
    const { rng } = this;
    this.cast = moulds ??= mould(seeded(8));
    for (const l of landmarks) {
      // Le cœur attend au pied du géant, là où la première traînée arrive.
      const entry = ore.trails.find((t) => t.landmark === l)?.points.at(-1) ?? l.at.clone().setZ(l.at.z + l.reach + 7);
      const a = Math.atan2(entry.x - l.at.x, entry.z - l.at.z);
      const d = l.reach + HALF[l.size] + 2;
      this.add(l.size, l.family, l.at.x + Math.sin(a) * d, l.at.z + Math.cos(a) * d, l, l);
    }
    for (const { family, landmark, points } of ore.trails) {
      // Au bord du monde, une traînée peut ne pas avoir la place d'exister.
      if (!points.length) continue;
      const i = Math.floor(points.length * (0.25 + rng() * 0.3));
      const [p, next] = [points[i], points[Math.min(points.length - 1, i + 1)]];
      const yaw = Math.atan2(next.x - p.x, next.z - p.z) + (rng() < 0.5 ? 1.57 : -1.57);
      const out = 7 + HALF[landmark.size];
      this.add(landmark.size, family, p.x + Math.sin(yaw) * out, p.z + Math.cos(yaw) * out, landmark);
    }
    this.sand = mounds(Math.max(1, this.list.length));
    this.list.forEach((site, slot) => {
      const { half: h, at: p } = site;
      const k = h * 1.25;
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(p.x - WIND.x * 0.35 * h, p.y - 0.03, p.z - WIND.y * 0.35 * h), site.group.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -site.yaw)), new THREE.Vector3(k, k * [0.5, 0.36, 0.2][site.size - 1], k));
      this.piles.set(site, { slot, matrix });
      this.heap(site, site.state !== 'gone');
    });
    this.group.add(this.sand);
  }

  private heap(site: Site, shown: boolean) {
    const pile = this.piles.get(site);
    if (!pile) return;
    this.sand.setMatrixAt(pile.slot, shown ? pile.matrix : BARE);
    this.sand.instanceMatrix.needsUpdate = true;
  }

  /** La butte se défait sur place quand l'épave est extraite. */
  private settling = new Map<Site, number>();
  private pressed = new THREE.Matrix4();
  loosen(site: Site) {
    if (this.piles.has(site) && !this.settling.has(site)) this.settling.set(site, 0);
  }

  settle(dt: number) {
    for (const [site, age] of this.settling) {
      const { slot, matrix } = this.piles.get(site)!;
      const t = age + dt;
      if (t >= 1.15) {
        this.heap(site, false);
        this.settling.delete(site);
        continue;
      }
      const k = THREE.MathUtils.smootherstep(t, 0, 1.15);
      const m = this.pressed.copy(matrix).elements;
      for (let i = 4; i <= 6; i++) m[i] *= 1 - 0.96 * k;
      m[13] -= site.half * 0.18 * k;
      this.sand.setMatrixAt(slot, this.pressed);
      this.sand.instanceMatrix.needsUpdate = true;
      this.settling.set(site, t);
    }
  }

  private add(size: Size, family: Family, x: number, z: number, owner: Landmark, heart: Landmark | null = null) {
    if (!heart && this.terrain.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + HALF[size] + 6)) return;
    const { rng } = this;
    const half = HALF[size];
    const p = new THREE.Vector3(x, heightAt(x, z), z);
    const [yaw, tall, group] = [rng() * 6.28, half * 1.05, this.cast(family, size, !!heart)];
    const buried = tall * (heart ? 0.14 : 0.05 + rng() * 0.07);
    // Couchée selon la pente.
    const [dx, dz] = [heightAt(x + half, z) - heightAt(x - half, z), heightAt(x, z + half) - heightAt(x, z - half)];
    const normal = new THREE.Vector3(-dx, half * 2, -dz).normalize();
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw));
    group.position.copy(p).setY(p.y - half * 0.08 - buried);
    this.group.add(group);
    const site: Site = { family, size, scrap: SITE_SCRAP[size] * (heart ? 2 : 1), half, tall, at: p, yaw, group, state: owner.asleep ? 'gone' : 'free', buried, sunk: buried, heart, owner, key: String(this.list.length) };
    this.list.push(site);
    if (heart) heart.heart = site;
    group.visible = !owner.asleep;
  }

  /** Ce qui dormait avec ce géant se découvre. */
  reveal(owner: Landmark) {
    for (const s of this.list) if (s.owner === owner && s.state === 'gone' && !s.group.visible) {
      s.state = 'free';
      s.group.visible = true;
      this.heap(s, true);
    }
  }

  swallow(site: Site) {
    site.state = 'gone';
    site.group.visible = false;
    this.settling.delete(site);
    this.heap(site, false);
    shredWith(site, null);
  }
}
