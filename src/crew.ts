import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { glow, grit } from './materials';
import { Batch, DARK, IRON, matte, metal, RUSTY, type Surface } from './parts';
import { seeded } from './random';

/** Mécanos par taille de village. */
const HEADCOUNT = [0, 3, 5, 7];
const WALK = 1.7;
const RUN = 3.6;
const ROPE = 3.4;
/** Secondes de soudure cumulées pour réparer une avarie. */
const REPAIR = 22;
const SCALE = 1.45;
/** Un relief où marcher ou travailler. */
export type Ground = Pick<Surface, 'height' | 'point' | 'normal'>;
/** Le pont où vit l'équipage. */
export interface Platform {
  surfaces: Ground[];
  level: number;
  /** Où ils traînent, et l'altitude minimale. Par défaut : le dos d'un géant. */
  zone?: { x: number; back: number; front: number; low: number };
  /** Bouche du four, ouverte vers le haut : personne n'y marche. */
  pit?: { x: number; z: number; r: number };
  headcount?: number;
}
/** Marche la plus haute qu'ils acceptent d'escalader. */
const MAX_STEP = 2.4;

const LIMBS = ['torso', 'head', 'armL', 'armR', 'legL', 'legR'] as const;
type Limb = (typeof LIMBS)[number];
/** Articulations, pour un mécano d'environ 1,6 m avant mise à l'échelle. */
const JOINT: Record<Limb, [number, number, number]> = {
  torso: [0, 0.5, 0],
  head: [0, 1.02, 0.04],
  armL: [0.33, 0.94, 0],
  armR: [-0.33, 0.94, 0],
  legL: [0.15, 0.5, 0],
  legR: [-0.15, 0.5, 0],
};

/** Petit mécano : grosse tête, loupes de soudeur, manteau trop grand. */
function sculpt(): Record<Limb, Batch> {
  const rng = seeded(5);
  const coat = matte('#6a4a2a');
  const sleeve = matte('#59401f');
  const skin = matte('#9a6a4c');
  const hair = matte('#8d8478');
  const boots = matte('#211b17');
  const b = Object.fromEntries(LIMBS.map((l) => [l, new Batch(rng)])) as Record<Limb, Batch>;

  b.torso.cyl(0.25, 0.4, 0.62, coat, [0, 0.24, 0], 'y', 12);
  b.torso.cyl(0.41, 0.41, 0.11, boots, [0, 0.12, 0], 'y', 12);
  b.torso.add(new THREE.TorusGeometry(0.24, 0.1, 6, 12), matte('#8a2f22'), [0, 0.52, 0.02], [Math.PI / 2, 0, 0]);
  for (const [a, m] of [[0.5, IRON], [-0.7, RUSTY], [1.6, DARK], [-1.8, IRON]] as const) b.torso.box(0.13, 0.22, 0.1, m, [Math.sin(a) * 0.42, 0.04, Math.cos(a) * 0.42], [0, a, 0.1]);
  // Sac à dos : bouteille et rouleau.
  b.torso.cyl(0.13, 0.13, 0.62, metal('#6f2219', 0.5), [0.12, 0.34, -0.36], 'y', 10);
  b.torso.cyl(0.15, 0.15, 0.56, matte('#4a4438'), [0, 0.62, -0.32], 'x', 10);

  b.head.add(new THREE.SphereGeometry(0.34, 16, 12).scale(1.06, 0.94, 1), skin, [0, 0.28, 0]);
  b.head.add(new THREE.SphereGeometry(0.1, 10, 8), skin, [0, 0.2, 0.36]);
  b.head.add(new THREE.SphereGeometry(0.36, 14, 8, 0, 6.29, 0, 1.35).scale(1.05, 0.95, 1.02), matte('#3a2c20'), [0, 0.3, -0.03]);
  for (const s of [-1, 1]) {
    b.head.add(new THREE.SphereGeometry(0.15, 10, 8).scale(0.4, 1, 0.75), skin, [s * 0.38, 0.27, -0.02], [0, 0, s * -0.3]);
    b.head.cyl(0.12, 0.12, 0.14, IRON, [s * 0.14, 0.31, 0.32], 'z', 12);
    b.head.shine(new THREE.CylinderGeometry(0.085, 0.085, 0.03, 12), '#ffb75a', 1.8, [s * 0.14, 0.31, 0.4], [Math.PI / 2, 0, 0]);
    // Moustache et sourcils en bataille.
    b.head.beam([s * 0.03, 0.12, 0.35], [s * 0.24, 0.03, 0.3], 0.08, hair);
    b.head.beam([s * 0.05, 0.45, 0.33], [s * 0.26, 0.5, 0.26], 0.07, hair);
  }
  b.head.box(0.72, 0.07, 0.1, boots, [0, 0.32, 0.2]);

  for (const [limb, s] of [['armL', 1], ['armR', -1]] as const) {
    b[limb].beam([0, 0, 0], [s * 0.04, -0.4, 0.02], 0.095, sleeve, true);
    b[limb].add(new THREE.SphereGeometry(0.1, 8, 6), matte('#3a2f26'), [s * 0.04, -0.47, 0.03]);
  }
  // Chalumeau dans la main droite.
  b.armR.cyl(0.05, 0.05, 0.42, IRON, [-0.04, -0.56, 0.2], [Math.PI / 2 + 0.5, 0, 0], 8);
  b.armR.cyl(0.08, 0.08, 0.13, metal('#c08a1c', 0.4), [-0.04, -0.5, 0.06], [Math.PI / 2 + 0.5, 0, 0], 8);
  for (const limb of ['legL', 'legR'] as const) {
    b[limb].beam([0, 0, 0], [0, -0.38, 0], 0.1, matte('#3b342b'), true);
    b[limb].box(0.2, 0.15, 0.36, boots, [0, -0.43, 0.06]);
  }
  return b;
}

interface Stop {
  p: THREE.Vector3;
  rope: boolean;
}

interface Damage {
  at: THREE.Vector3;
  normal: THREE.Vector3;
  side: number;
  work: number;
  scar: THREE.Group;
}

type Pose = 'walk' | 'climb' | 'rope' | 'weld' | 'look' | 'hammer' | 'wave';

interface Mechanic {
  at: THREE.Vector3;
  yaw: number;
  path: Stop[];
  /** Accroche de la corde quand il descend en rappel. */
  anchor: THREE.Vector3 | null;
  job: Damage | null;
  /** Chemin du retour après un travail en rappel. */
  back: Stop[];
  pose: Pose;
  wait: number;
  stride: number;
  mood: number;
  size: number;
}

/** L'équipage : quelques mécanos têtus qui gardent la machine en vie. */
export class Crew {
  readonly group = new THREE.Group();
  /** Étincelle ou fumée, en coordonnées du corps. */
  onWeld: (at: THREE.Vector3) => void = () => {};
  onBurn: (at: THREE.Vector3) => void = () => {};
  readonly damages: Damage[] = [];

  private mechanics: Mechanic[];
  private limbs: { limb: Limb; meshes: THREE.InstancedMesh[] }[];
  private ropes: THREE.InstancedMesh;
  private level = 0;
  private burn = 0;
  private root = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private euler = new THREE.Euler();
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();

  constructor(private village: Platform) {
    const max = HEADCOUNT[3];
    const instanced = (geo: THREE.BufferGeometry, material: THREE.Material, count = max) => {
      const mesh = new THREE.InstancedMesh(geo, material, count);
      mesh.frustumCulled = false;
      mesh.castShadow = material === grit;
      this.group.add(mesh);
      return mesh;
    };
    const parts = sculpt();
    this.limbs = LIMBS.map((limb) => {
      const meshes = [instanced(parts[limb].geometry(), grit)];
      if (parts[limb].glowing.length) meshes.push(instanced(mergeGeometries(parts[limb].glowing), glow));
      return { limb, meshes };
    });
    const rope = new Batch(seeded(1));
    rope.cyl(0.045, 0.045, 1, matte('#2a241c'), [0, 0.5, 0], 'y', 5);
    this.ropes = instanced(rope.geometry(), grit);
    this.mechanics = Array.from({ length: max }, (_, i) => ({
      at: new THREE.Vector3(),
      yaw: i,
      path: [],
      anchor: null,
      job: null,
      back: [],
      pose: 'look',
      wait: i,
      stride: i,
      mood: i * 1.7,
      size: SCALE * (0.92 + ((i * 5) % 7) / 40),
    }));
  }

  private get count() {
    return this.village.headcount ?? HEADCOUNT[this.village.level];
  }

  private get top(): Ground {
    return this.village.surfaces[0];
  }

  /** Hauteur où poser les pieds : le point le plus haut sous une petite empreinte. */
  private floor(x: number, z: number): number | null {
    const { pit } = this.village;
    if (pit && Math.hypot(x - pit.x, z - pit.z) < pit.r) return null;
    let best: number | null = null;
    for (const dx of [-0.3, 0.3]) {
      for (const dz of [-0.3, 0.3]) {
        const h = this.top.height(x + dx, z + dz);
        if (h !== undefined && (best === null || h > best)) best = h;
      }
    }
    return best;
  }

  /** Le pont a changé : ceux qui ont une pièce sur la tête, ou plus rien sous les pieds, changent de place. */
  shuffle() {
    for (const m of this.mechanics.slice(0, this.count)) {
      if (m.path.some((s) => s.rope) || m.job || m.anchor) continue;
      const h = this.floor(m.at.x, m.at.z);
      if (h === null || Math.abs(h - m.at.y) > 0.3) this.settle(m);
      else m.path = [];
    }
  }

  /** Trajet à pied, ou null s'il faudrait escalader un mur. */
  private walkTo(from: THREE.Vector3, x: number, z: number, maxStep = MAX_STEP): Stop[] | null {
    const n = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / 0.6));
    const path: Stop[] = [];
    let last = from.y;
    for (let i = 1; i <= n; i++) {
      const px = from.x + ((x - from.x) * i) / n;
      const pz = from.z + ((z - from.z) * i) / n;
      const h = this.floor(px, pz);
      if (h === null || Math.abs(h - last) > maxStep) return null;
      if (Math.abs(h - last) > 0.45) {
        const prev = path.length ? path[path.length - 1].p : from;
        // Une vraie marche : on monte sur place, puis on avance.
        path.push({ p: h > last ? new THREE.Vector3(prev.x, h, prev.z) : new THREE.Vector3(px, last, pz), rope: false });
      }
      path.push({ p: new THREE.Vector3(px, h, pz), rope: false });
      last = h;
    }
    return path;
  }

  private settle(m: Mechanic) {
    // Pas de place plane : il reste à l'intérieur.
    m.at.set(0, -40, 0);
    const zone = this.village.zone ?? { x: 7, back: -17, front: 14, low: 5 };
    let best = Infinity;
    for (let i = 0; i < 80; i++) {
      const x = (Math.random() - 0.5) * 2 * zone.x;
      const z = THREE.MathUtils.lerp(zone.back, zone.front, Math.random());
      const h = this.floor(x, z);
      if (h === null || h < zone.low) continue;
      let rough = 0;
      for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) rough += Math.min(6, Math.abs((this.floor(x + dx, z + dz) ?? h - 6) - h));
      const crowd = this.mechanics.some((o) => o !== m && o.at.distanceTo(this.v.set(x, h, z)) < 5) ? 5 : 0;
      // Ni sur une cheminée, ni sur un rebord.
      if (rough < 11 && rough + crowd < best) {
        best = rough + crowd;
        m.at.set(x, h, z);
      }
    }
    m.path = [];
    m.back = [];
    m.anchor = null;
    m.job = null;
    m.wait = Math.random() * 3;
  }

  private stroll(m: Mechanic) {
    for (let i = 0; i < 14; i++) {
      const a = m.yaw + (Math.random() - 0.5) * (2 + i * 0.4);
      const r = 2.5 + Math.random() * 6;
      const path = this.walkTo(m.at, m.at.x + Math.sin(a) * r, m.at.z + Math.cos(a) * r, i < 8 ? 1.1 : MAX_STEP);
      if (path) {
        m.path = path;
        return;
      }
    }
  }

  /** Marche jusqu'au bord, puis descente en rappel devant la brèche. */
  private rappel(m: Mechanic, d: Damage, shift: number) {
    const z = d.at.z + shift;
    const out = Math.abs(d.at.x) + 1.1;
    let edge = 0;
    for (let x = 1; x < out; x += 0.5) if (this.floor(d.side * x, z) !== null) edge = x;
    const y = Math.max(this.floor(d.side * edge, z) ?? 8, d.at.y + 1);
    const lip = new THREE.Vector3(d.side * edge, y, z);
    const walk = this.walkTo(m.at, lip.x, lip.z, 60) ?? [{ p: lip, rope: false }];
    const over = new THREE.Vector3(d.side * Math.max(out, edge + 0.6), y, z);
    const spot = new THREE.Vector3(d.side * out, d.at.y - 0.8, z);
    m.path = [...walk, { p: over, rope: true }, { p: spot, rope: true }];
    m.back = [{ p: over.clone(), rope: true }, { p: lip.clone(), rope: true }];
    m.job = d;
  }

  /** Casse quelque chose sur un flanc ; les plus proches rappliquent. */
  breakSomething(): THREE.Vector3 {
    const side = Math.random() < 0.5 ? 1 : -1;
    const surface = this.village.surfaces[side > 0 ? 1 : 2];
    let [u, v, h] = [0, 0, 9];
    for (let i = 0; i < 60; i++) {
      u = -10 + Math.random() * 16;
      v = -3 + Math.random() * 7;
      const found = surface.height(u, v);
      if (found === undefined || found < 6) continue;
      h = found;
      break;
    }
    const at = surface.point(u, v, h);
    const rng = seeded(Math.floor(Math.random() * 1e9));
    const b = new Batch(rng);
    b.cyl(1.7, 1.9, 0.3, matte('#070606'), [0, 0, 0], 'y', 9);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
      b.box(0.9 + rng() * 0.8, 0.12, 1.5, metal('#2a2523', 0.9), [Math.cos(a) * 1.8, 0.45 + rng() * 0.4, Math.sin(a) * 1.8], [Math.sin(a) * 0.9, -a, Math.cos(a) * 0.9]);
    }
    for (let i = 0; i < 8; i++) b.light(0.3 + rng() * 0.5, 0.14, 0.2 + rng() * 0.4, '#ff4a10', 5, [(rng() - 0.5) * 2.2, 0.2, (rng() - 0.5) * 2.2], [0, rng() * 3, 0]);
    const scar = b.build();
    scar.position.copy(at);
    scar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), surface.normal);
    this.group.add(scar);
    const damage: Damage = { at, normal: surface.normal, side, work: REPAIR, scar };
    this.damages.push(damage);
    this.callHelp();
    return at;
  }

  private callHelp() {
    const free = this.mechanics.slice(0, this.count).filter((m) => !m.job && !m.anchor && !m.back.length);
    for (const d of this.damages) {
      const there = this.mechanics.filter((m) => m.job === d).length;
      if (there >= 2) continue;
      free.sort((a, c) => a.at.distanceTo(d.at) - c.at.distanceTo(d.at));
      for (let i = there; i < 2 && free.length; i++) this.rappel(free.shift()!, d, i ? 1.9 : -1.9);
    }
  }

  private advance(m: Mechanic, dt: number) {
    const next = m.path[0];
    this.v.subVectors(next.p, m.at);
    const d = this.v.length();
    const flat = Math.hypot(this.v.x, this.v.z);
    const vertical = !next.rope && Math.abs(this.v.y) > flat * 1.5;
    if (next.rope && !m.anchor) m.anchor = m.at.clone().setY(m.at.y + 0.4);
    m.pose = next.rope ? 'rope' : vertical ? 'climb' : 'walk';
    const speed = next.rope ? ROPE : vertical ? 1.9 : m.job ? RUN : WALK;
    if (flat > 0.15 && !next.rope) {
      const want = Math.atan2(this.v.x, this.v.z);
      m.yaw += Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * Math.min(1, dt * 6);
    }
    const go = Math.min(d, speed * dt);
    if (d > 1e-4) m.at.addScaledVector(this.v, go / d);
    m.stride += go * (m.pose === 'walk' ? 3.1 : 2.4);
    if (go >= d - 1e-4) {
      m.path.shift();
      if (!m.path.length && next.rope && !m.job) m.anchor = null;
    }
  }

  update(dt: number, time: number) {
    const count = this.count;
    if (this.level !== this.village.level) {
      this.level = this.village.level;
      this.mechanics.slice(0, count).forEach((m) => this.settle(m));
    }
    if (this.damages.length) this.callHelp();

    for (let i = 0; i < count; i++) {
      const m = this.mechanics[i];
      if (m.path.length) this.advance(m, dt);
      else if (m.job) {
        const d = m.job;
        const want = d.side > 0 ? -Math.PI / 2 : Math.PI / 2;
        m.yaw += Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * Math.min(1, dt * 7);
        m.pose = 'weld';
        d.work -= dt;
        if (Math.random() < dt * 7) this.onWeld(this.v.set(m.at.x - d.side * 0.9, m.at.y + 1.3, m.at.z + (d.at.z - m.at.z) * 0.35));
        if (d.work <= 0) {
          m.job = null;
          m.path = m.back;
          m.back = [];
        }
      } else if ((m.wait -= dt) <= 0) {
        this.stroll(m);
        m.wait = 4 + Math.random() * 7;
        m.pose = (['look', 'hammer', 'look', 'wave', 'hammer'] as const)[Math.floor(Math.random() * 5)];
        m.mood = Math.random() * 10;
      } else if (m.pose === 'walk' || m.pose === 'climb' || m.pose === 'rope' || m.pose === 'weld') m.pose = m.mood % 2 < 1 ? 'hammer' : 'look';
      else if (m.pose === 'hammer' && Math.sin(time * 7 + m.mood) > 0.985) this.onWeld(this.v.set(m.at.x + Math.sin(m.yaw) * 0.9, m.at.y + 0.3, m.at.z + Math.cos(m.yaw) * 0.9));
      this.pose(m, i, time);
    }
    for (const { meshes } of this.limbs) {
      for (const mesh of meshes) {
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    this.ropes.count = count;
    this.ropes.instanceMatrix.needsUpdate = true;

    this.burn += dt;
    if (this.burn > 0.07) {
      this.burn = 0;
      for (const d of this.damages) this.onBurn(d.at);
    }
    for (let i = this.damages.length - 1; i >= 0; i--) {
      const d = this.damages[i];
      d.scar.scale.setScalar(Math.min(1, 0.35 + d.work / REPAIR));
      if (d.work > 0) continue;
      this.group.remove(d.scar);
      d.scar.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      this.damages.splice(i, 1);
    }
  }

  /** Cinq animations écrites à la main : marche, escalade, rappel, travail, repos. */
  private pose(m: Mechanic, index: number, time: number) {
    const s = Math.sin(m.stride);
    const t = time + m.mood;
    let [lean, bob, head, turn] = [0, 0, 0, 0];
    let [armL, armR, legL, legR] = [0, 0, 0, 0];
    if (m.pose === 'walk') {
      const hurry = m.job ? 1.35 : 1;
      [legL, legR] = [s * 0.7 * hurry, -s * 0.7 * hurry];
      [armL, armR] = [-s * 0.55 * hurry, s * 0.4 * hurry];
      lean = m.job ? 0.22 : 0.07;
      bob = Math.abs(Math.cos(m.stride)) * 0.05;
      turn = Math.sin(t * 0.8) * 0.2;
    } else if (m.pose === 'climb') {
      [armL, armR] = [-2.5 + s * 0.45, -2.5 - s * 0.45];
      [legL, legR] = [-0.7 - s * 0.5, -0.7 + s * 0.5];
      head = -0.4;
    } else if (m.pose === 'rope') {
      [armL, armR] = [-2.9, -2.3 + s * 0.3];
      [legL, legR] = [-0.9 + s * 0.25, -0.6 - s * 0.25];
      lean = -0.2;
      head = 0.3;
    } else if (m.pose === 'weld') {
      [armL, armR] = [-2.8, -1.45 + Math.sin(t * 5) * 0.1];
      [legL, legR] = [-0.95, -0.7];
      lean = -0.1 + Math.sin(t * 1.3) * 0.03;
      head = 0.12;
    } else if (m.pose === 'hammer') {
      const hit = Math.max(0, Math.sin(t * 7));
      lean = 0.5;
      [armL, armR] = [-0.7, -0.5 - hit * 1.5];
      [legL, legR] = [-0.45, -0.2];
      bob = -0.06;
      head = 0.1;
    } else if (m.pose === 'wave') {
      armL = -2.8;
      turn = 0.3;
      head = -0.15;
      armR = Math.sin(t * 1.2) * 0.08;
    } else {
      turn = Math.sin(t * 0.55) * 0.8;
      head = Math.sin(t * 0.37) * 0.12;
      [armL, armR] = [Math.sin(t) * 0.05 - 0.1, -0.1];
    }
    const side = m.pose === 'wave' ? 0.35 + Math.sin(t * 8) * 0.3 : 0.12;

    this.root.makeRotationFromEuler(this.euler.set(0, m.yaw, 0)).scale(this.v.setScalar(m.size)).setPosition(m.at.x, m.at.y + bob * m.size, m.at.z);
    // Le buste entraîne la tête et les bras.
    const trunk = new THREE.Matrix4().makeRotationX(lean).setPosition(0, 0.5, 0).multiply(new THREE.Matrix4().makeTranslation(0, -0.5, 0));
    for (const { limb, meshes } of this.limbs) {
      if (limb === 'torso') this.euler.set(0, 0, 0);
      else if (limb === 'head') this.euler.set(head - lean * 0.6, turn, 0);
      else if (limb === 'armL') this.euler.set(armL, 0, side);
      else if (limb === 'armR') this.euler.set(armR, 0, -0.12);
      else this.euler.set(limb === 'legL' ? legL : legR, 0, 0);
      this.local.makeRotationFromEuler(this.euler).setPosition(...JOINT[limb]);
      if (!limb.startsWith('leg')) this.local.premultiply(trunk);
      this.local.premultiply(this.root);
      for (const mesh of meshes) mesh.setMatrixAt(index, this.local);
    }
    // Corde tendue de l'accroche à la ceinture.
    if (m.anchor) {
      const hand = new THREE.Vector3(m.at.x, m.at.y + 1.5 * m.size, m.at.z);
      const along = m.anchor.clone().sub(hand);
      const length = Math.max(0.01, along.length());
      this.q.setFromUnitVectors(this.v.set(0, 1, 0), along.divideScalar(length));
      this.local.compose(hand, this.q, new THREE.Vector3(1, length, 1));
    } else this.local.makeScale(0, 0, 0);
    this.ropes.setMatrixAt(index, this.local);
  }
}
