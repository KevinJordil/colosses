import * as THREE from 'three';
import { gear } from '../machinery';
import { grit, OVERLAY } from '../materials';
import type { Machine } from '../machine';
import { entrust, tuck, tucked } from '../haze';
import { Batch, DARK, IRON, metal, RUSTY } from '../parts';
import { seeded } from '../random';
import { heightAt } from '../terrain';

const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const d = new THREE.Object3D();
const v = new THREE.Vector3();
const n = new THREE.Vector3();
const eye = new THREE.Vector3();

interface Bolt {
  from: THREE.Vector3;
  to: THREE.Vector3;
  way: THREE.Vector3;
  far: number;
  run: number;
  speed: number;
  size: number;
  color: THREE.Color;
  land?: (at: THREE.Vector3, way: THREE.Vector3) => void;
}

/** Une braise au bout, puis une traîne qui s'éteint : sans ça, on croit voir un rayon. */
const streak = () => {
  const geo = new THREE.CylinderGeometry(1, 0.2, 1, 5, 5).rotateX(Math.PI / 2);
  const at = geo.getAttribute('position');
  const ink = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const t = at.getZ(i) + 0.5;
    ink.set([t ** 1.6, t ** 2.4, t ** 3.6], i * 3);
  }
  return geo.setAttribute('color', new THREE.BufferAttribute(ink, 3));
};

/** Les balles traçantes : un culot de phosphore qui brûle, fin, à peine teinté par celui qui tire. */
export class Tracers {
  readonly mesh: THREE.InstancedMesh;
  private live: Bolt[] = [];

  constructor(private most = 260) {
    this.mesh = new THREE.InstancedMesh(streak(), tucked(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), most);
    this.mesh.setColorAt(0, new THREE.Color());
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(OVERLAY);
    this.mesh.renderOrder = 6;
    entrust(this.mesh, 'crisp', tuck(this.mesh.material as THREE.Material));
    this.mesh.count = 0;
  }

  fire(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, size: number, land?: Bolt['land'], late = 0, speed = 130) {
    if (this.live.length >= this.most) return;
    const way = to.clone().sub(from);
    const far = way.length();
    if (far < 0.5) return;
    way.divideScalar(far);
    this.live.push({ from: from.clone(), to: to.clone(), way, far, run: -late * speed, speed, size, color, land });
  }

  update(dt: number, camera: THREE.Camera) {
    camera.getWorldPosition(eye);
    this.live = this.live.filter((b) => {
      b.run += b.speed * dt;
      if (b.run < b.far) return true;
      b.land?.(b.to, b.way);
      return false;
    });
    let i = 0;
    for (const b of this.live) {
      if (b.run < 0) continue;
      const long = Math.min(b.run + 0.6, 2 + b.size * 7);
      d.position.copy(b.from).addScaledVector(b.way, b.run - long / 2);
      d.quaternion.setFromUnitVectors(Z, b.way);
      // Même de loin, le trait garde un point et demi à l'écran.
      const thick = Math.max(b.size * 0.1, eye.distanceTo(d.position) * 0.0011);
      d.scale.set(thick, thick, long);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
      this.mesh.setColorAt(i++, b.color);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }

  clear() {
    this.live = [];
    this.mesh.count = 0;
  }
}

const WHITE = new THREE.Color('#ffffff');
/** De la ferraille ordinaire : une tôle, un bout rouillé, un engrenage. */
const scrap = () => {
  const b = new Batch(seeded(91));
  b.box(1.3, 0.07, 0.9, metal('#33363a', 0.6), [0, 0, 0], [0.1, 0, 0.06]);
  b.box(0.6, 0.06, 0.5, RUSTY, [0.5, 0.1, 0.2], [0.5, 0.4, 0.2]);
  b.beam([-0.6, 0, -0.4], [0.5, 0.2, 0.5], 0.09, IRON);
  b.at(new THREE.Matrix4().makeTranslation(-0.4, 0.08, 0.2), () => gear(b, 0.24, 0.1, 9, DARK, [0, 0, 0]));
  return b.geometry();
};
/** Un pan de coque arraché : trois tôles peintes, pliées en leur milieu, leurs raidisseurs et leurs rivets. */
export const slab = () => {
  const b = new Batch(seeded(97));
  const paint = metal('#b9b2a6', 0.55);
  for (const [i, turn] of [[-1, 0.34], [0, -0.05], [1, -0.42]] as const) {
    b.box(1.02, 0.1, 1.7 - 0.25 * Math.abs(i), paint, [i * 0.98, -0.17 * i * i, 0.06 * i], [0.03 * i, 0, turn]);
    b.box(0.12, 0.2, 1.5, RUSTY, [i * 0.98 - 0.3, -0.17 * i * i - 0.13, 0], [0, 0, turn]);
    for (const z of [-0.62, 0, 0.62]) b.box(0.1, 0.07, 0.1, IRON, [i * 0.98 + 0.34, -0.17 * i * i + 0.08 - 0.34 * Math.sin(-turn), z], [0, 0, turn]);
  }
  b.beam([-1.3, -0.35, 0.5], [1.7, -0.6, 0.75], 0.1, IRON);
  b.beam([1.2, -0.4, -0.6], [2.1, -0.3, -1], 0.07, RUSTY);
  return b.geometry();
};

interface Shard {
  p: THREE.Vector3;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  turn: THREE.Euler;
  size: number;
  left: number;
  still: boolean;
  tint: THREE.Color | null;
}

/** Les tôles qui volent quand ça casse. Elles retombent, et restent un moment dans le sable. */
export class Shards {
  readonly mesh: THREE.InstancedMesh;
  private live: Shard[] = [];

  constructor(private most = 160, shape = scrap()) {
    this.mesh = new THREE.InstancedMesh(shape, grit, most);
    this.mesh.setColorAt(0, WHITE);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** `team` : la couleur de la machine d'où ça vient. */
  throw(at: THREE.Vector3, amount: number, force: number, size: number, way?: THREE.Vector3, team?: string) {
    const tint = team ? new THREE.Color(team).lerp(WHITE, 0.25) : null;
    for (let i = 0; i < amount; i++) {
      if (this.live.length >= this.most) this.live.shift();
      const a = Math.random() * Math.PI * 2;
      const r = force * (0.3 + Math.random() * 0.8);
      const speed = new THREE.Vector3(Math.cos(a) * r, force * (0.5 + Math.random() * 0.9), Math.sin(a) * r);
      if (way) speed.multiplyScalar(0.5).addScaledVector(way, force);
      this.live.push({ p: at.clone(), v: speed, spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(16), turn: new THREE.Euler(a, r, 0), size: size * (0.35 + Math.random() * 0.8), left: 14 + Math.random() * 10, still: false, tint });
    }
  }

  update(dt: number) {
    this.live = this.live.filter((s) => (s.left -= dt) > 0);
    this.live.forEach((s, i) => {
      if (!s.still) {
        s.v.y -= 20 * dt;
        s.p.addScaledVector(s.v, dt);
        s.turn.set(s.turn.x + s.spin.x * dt, s.turn.y + s.spin.y * dt, s.turn.z + s.spin.z * dt);
        const ground = heightAt(s.p.x, s.p.z) + s.size * 0.1;
        if (s.p.y < ground && s.v.y < 0) {
          s.p.y = ground;
          s.v.set(s.v.x * 0.45, -s.v.y * 0.3, s.v.z * 0.45);
          s.spin.multiplyScalar(0.45);
          if (Math.abs(s.v.y) < 1.4) {
            s.still = true;
            s.turn.set(Math.random() * 0.5, s.turn.y, Math.random() * 0.5);
          }
        }
      }
      d.position.copy(s.p);
      // Le sable finit par les reprendre.
      if (s.left < 3) d.position.y -= (1 - s.left / 3) * s.size;
      d.rotation.copy(s.turn);
      d.scale.setScalar(s.size);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
      this.mesh.setColorAt(i, s.tint ?? WHITE);
    });
    this.mesh.count = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }

  clear() {
    this.live = [];
    this.mesh.count = 0;
  }
}

/** Un impact dans la tôle : un trou noir, et le métal qui rebique autour. */
const crater = () => {
  const b = new Batch(seeded(93));
  b.cyl(0.5, 0.62, 0.05, metal('#0c0b0b', 0.1, 'burnt'), [0, 0.01, 0], 'y', 9);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + (i % 2) * 0.2;
    b.box(0.34, 0.05, 0.3, i % 3 ? metal('#7f7a74', 0.4, 'bare') : RUSTY, [Math.cos(a) * 0.55, 0.09, Math.sin(a) * 0.55], [Math.sin(a) * 0.7, -a, Math.cos(a) * 0.7]);
  }
  return b.geometry();
};
const MARKS = 26;

/** Les impacts restés sur chaque machine. Ils partent avec elle, ou quand elle se répare. */
export class Dents {
  private shape = crater();
  private worn = new Map<Machine, { mesh: THREE.InstancedMesh; body: THREE.Object3D; next: number }>();

  add(m: Machine, at: THREE.Vector3, normal: THREE.Vector3, size: number) {
    let w = this.worn.get(m);
    // Un corps tout neuf n'a plus une égratignure.
    if (!w || w.body !== m.body) {
      if (w) this.drop(w.mesh);
      const mesh = new THREE.InstancedMesh(this.shape, grit, MARKS);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      w = { mesh, body: m.body, next: 0 };
      m.body.add(mesh);
      this.worn.set(m, w);
    }
    d.position.copy(at);
    d.quaternion.setFromUnitVectors(UP, n.copy(normal).normalize());
    d.rotateY(Math.random() * 6.28);
    d.scale.setScalar(size * (0.7 + Math.random() * 0.6));
    d.updateMatrix();
    w.mesh.setMatrixAt(w.next % MARKS, d.matrix);
    w.next++;
    w.mesh.count = Math.min(MARKS, Math.max(w.mesh.count, w.next));
    w.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Ne garde que cette part des impacts : l'équipage a ressoudé le reste. */
  keep(m: Machine, share: number) {
    const w = this.worn.get(m);
    if (!w) return;
    const most = Math.ceil(MARKS * share);
    if (w.mesh.count <= most) return;
    w.mesh.count = w.next = most;
  }

  private drop(mesh: THREE.InstancedMesh) {
    mesh.removeFromParent();
    // La forme est partagée : on ne libère que les places.
    mesh.dispose();
  }

  clear() {
    for (const w of this.worn.values()) this.drop(w.mesh);
    this.worn.clear();
  }
}

/** Ce qui se pose sur le sable : cercle d'obus, flaque de graisse. Il épouse la dune. */
export function groundDisc<M extends THREE.Material>(inner: number, rings: number, material: M) {
  const geo: THREE.BufferGeometry = new THREE.RingGeometry(inner, 1, 40, rings).rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.layers.set(OVERLAY);
  mesh.renderOrder = 2;
  return mesh;
}
export function drape(mesh: THREE.Mesh, x: number, z: number, radius: number, lift = 0.25) {
  const rest = (mesh.userData.rest ??= (mesh.geometry.getAttribute('position').array as Float32Array).slice()) as Float32Array;
  const at = mesh.geometry.getAttribute('position');
  const base = heightAt(x, z);
  for (let i = 0; i < at.count; i++) {
    const [px, pz] = [rest[i * 3] * radius, rest[i * 3 + 2] * radius];
    at.setXYZ(i, px, heightAt(x + px, z + pz) - base + lift, pz);
  }
  at.needsUpdate = true;
  mesh.position.set(x, base, z);
  mesh.geometry.computeBoundingSphere();
}

/** Couleur d'un joueur, poussée vers le feu : on lit à la fois « balle » et « qui ». */
export const flare = (team: string, power = 5) => {
  const c = new THREE.Color(team);
  v.set(c.r, c.g, c.b).multiplyScalar(1 / Math.max(c.r, c.g, c.b, 0.01));
  return new THREE.Color(v.x, v.y, v.z).lerp(new THREE.Color('#ff8a2a'), 0.74).multiplyScalar(power * 0.9);
};
