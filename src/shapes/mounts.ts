import * as THREE from 'three';
import { aim } from '../drives';
import { CHROME } from '../machinery';
import { IRON, riveted, type V3 } from '../parts';
import type { Plan } from '../plans';
import { CASTING, TAR } from '../relics';
import { LOOSE, type Skin } from '../skin';
import { seam } from './kinds';
import { forged } from './shape';

/** Où est `o` dans le repère de `top`, d'après les poses du moment. */
export function chain(o: THREE.Object3D, top: THREE.Object3D, out = new THREE.Matrix4()) {
  out.identity();
  for (let q: THREE.Object3D | null = o; q && q !== top; q = q.parent) {
    q.updateMatrix();
    out.premultiply(q.matrix);
  }
  return out;
}

/** Un morceau de machine qui bouge d'un bloc. Ce qu'on met dans `group` le suit, mais garde les cotes de la caisse au repos. */
export class Mount {
  readonly group: THREE.Group;
  private now = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();

  constructor(readonly part: THREE.Object3D, private cab: THREE.Group) {
    this.group = part === cab ? cab : new THREE.Group();
    if (part === cab) return;
    chain(part, cab).invert().decompose(this.group.position, this.group.quaternion, this.group.scale);
    part.add(this.group);
  }

  /** Relit où en est le morceau. */
  read() {
    if (this.part !== this.cab) chain(this.group, this.cab, this.now);
  }

  /** Où se trouve maintenant ce point de la caisse au repos. */
  carry(p: THREE.Vector3, out: THREE.Vector3) {
    return out.copy(p).applyMatrix4(this.now);
  }

  /** De combien le morceau a tourné. */
  turned(out: THREE.Quaternion) {
    this.now.decompose(this.a, this.q, this.b);
    return out.copy(this.q);
  }
}

/** Tout ce qui peut porter quelque chose sur une caisse. Le rang 0 est la caisse elle-même. */
export class Rack {
  readonly mounts: Mount[];

  constructor(cab: THREE.Group, parts: THREE.Object3D[]) {
    this.mounts = [cab, ...parts].map((p) => new Mount(p, cab));
  }

  /** Le rang de ce qui porte cet objet. */
  of(object: THREE.Object3D) {
    for (let o: THREE.Object3D | null = object; o; o = o.parent) {
      if (o.userData.loose) return LOOSE;
      const i = this.mounts.findIndex((m) => m.part === o);
      if (i >= 0) return i;
    }
    return 0;
  }

  at(rank: number) {
    return this.mounts[rank] ?? this.mounts[0];
  }

  read() {
    for (const m of this.mounts) m.read();
  }
}

/** Ramène `z` sur la moitié de caisse la plus proche ; avec `beside`, sur la même moitié que ce point. Jamais au-dessus du soufflet. */
export function ashore(plan: Plan, z: number, margin: number, beside = z) {
  if (!plan.gap) return z;
  const mid = seam(plan.stock!);
  const edge = plan.gap / 2 + margin;
  return beside > mid ? Math.max(z, mid + edge) : Math.min(z, mid - edge);
}

/** Un câble ou une jambe de force : un bout sur l'objet dressé, l'autre dans la tôle. */
export interface Stay {
  line: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
}

/** Un grand machin planté sur la caisse : un mât, une tour. `foot` : son pied, dans les cotes de la caisse au repos. */
export interface Stand {
  object: THREE.Group;
  foot: THREE.Vector3;
  stays: Stay[];
}

const LEVEL = new THREE.Quaternion();
/** Part de la bascule du pont que suit un mât : la charnière du pied rattrape le reste. */
const LEAN = 0.3;

/** Tient un mât debout sur ce qui le porte. Sur une mâchoire qui s'ouvre, il a une charnière et un vérin au pied. */
export class Foothold {
  private home: THREE.Vector3;
  private pose: THREE.Quaternion;
  private q = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private ram: { sleeve: THREE.Group; rod: THREE.Group; from: THREE.Vector3; to: THREE.Vector3 } | null = null;

  constructor(readonly stand: Stand, private mount: Mount, cab: THREE.Group, u: number, tilts: boolean) {
    const { object, foot } = stand;
    this.home = object.position.clone().sub(foot);
    this.pose = object.quaternion.clone();
    if (!tilts) return;
    const { x, y, z } = foot;
    const long = 1.5 * u;
    mount.group.add(forged(5, (b) => {
      b.box(1.7 * u, 0.12 * u, 2.9 * u, CASTING, [x, y + 0.04 * u, z - 0.6 * u]);
      for (const s of [-1, 1]) b.cyl(0.42 * u, 0.5 * u, 0.2 * u, TAR, [x + s * 0.72 * u, y + 0.2 * u, z], 'x', 16);
      b.cyl(0.13 * u, 0.13 * u, 1.9 * u, IRON, [x, y + 0.2 * u, z], 'x', 12);
      b.box(0.5 * u, 0.34 * u, 0.34 * u, CASTING, [x, y + 0.2 * u, z - 1.7 * u]);
    }));
    const sleeve = forged(6, (b) => b.cyl(0.17 * u, 0.17 * u, long, TAR, [0, -long / 2, 0], 'y', 12));
    const rod = forged(7, (b) => b.cyl(0.09 * u, 0.09 * u, long, CHROME, [0, -long / 2, 0], 'y', 10));
    cab.add(sleeve, rod);
    this.ram = { sleeve, rod, from: new THREE.Vector3(x, y + 0.25 * u, z - 1.7 * u), to: new THREE.Vector3(x, y + 2 * u, z).sub(foot) };
  }

  /** Suit le morceau qui le porte ; à appeler une fois que tout a bougé. */
  follow() {
    const { stand: { object, foot, stays }, mount, a, b, q } = this;
    mount.carry(foot, a);
    mount.turned(q).slerp(LEVEL, 1 - LEAN);
    object.position.copy(this.home).applyQuaternion(q).add(a);
    object.quaternion.copy(q).multiply(this.pose);
    object.updateMatrix();
    if (this.ram) {
      const { sleeve, rod, from, to } = this.ram;
      mount.carry(from, b);
      this.c.copy(to).applyQuaternion(q).add(a);
      aim(sleeve, b, this.c);
      aim(rod, this.c, b);
    }
    for (const s of stays) {
      this.c.copy(s.from).applyMatrix4(object.matrix);
      mount.carry(s.to, b);
      aim(s.line, this.c, b);
      s.line.scale.y = this.c.distanceTo(b);
    }
  }
}

/** Un hauban ou une jambe de longueur 1, à tendre entre deux points. */
export const stay = (seed: number, r: number, mat: typeof IRON, round: boolean, from: V3 | THREE.Vector3, to: V3): Stay => ({
  line: forged(seed, (b) => (round ? b.cyl(r, r, 1, mat, [0, -0.5, 0], 'y', 6) : b.box(r, 1, r, mat, [0, -0.5, 0]))),
  from: from instanceof THREE.Vector3 ? from : new THREE.Vector3(...from),
  to: new THREE.Vector3(...to),
});

/** Des consoles entre la caisse et chaque attache du train : là où la coque se resserre, rien ne pend dans le vide. */
export function* consoles(anchors: { at: THREE.Vector3; side?: number }[], skin: Skin, rack: Rack, halves: boolean, u: number) {
  for (const [i, { at, side = 1 }] of anchors.entries()) {
    const owner = halves ? (side > 0 ? 1 : 2) : 0;
    // Au repos les attaches sont dans le repère de la caisse ; une moitié les garde quand elle glisse.
    const p: V3 = [at.x, at.y, at.z];
    const to = skin.closest(p, 2 * u, owner);
    if (!to) continue;
    const gap = Math.hypot(to[0] - p[0], to[1] - p[1], to[2] - p[2]);
    if (gap < 0.16 * u) continue;
    // Une jambe de force part de plus haut : la console a l'air de porter quelque chose.
    const prop = skin.closest([to[0], to[1] + 0.8 * u, to[2] + (i % 2 ? 0.5 : -0.5) * u], 0.7 * u, owner);
    const console = forged(900 + i, (b) => {
      const into = (q: V3): V3 => [q[0] + ((q[0] - p[0]) / gap) * 0.12 * u, q[1] + ((q[1] - p[1]) / gap) * 0.12 * u, q[2] + ((q[2] - p[2]) / gap) * 0.12 * u];
      b.beam(p, into(to), 0.2 * u, riveted(TAR, -0.7));
      b.box(0.34 * u, 0.34 * u, 0.4 * u, CASTING, p);
      b.box(0.34 * u, 0.42 * u, 0.42 * u, CASTING, to);
      if (prop) b.beam(p, prop, 0.13 * u, IRON);
    });
    rack.at(owner).group.add(console);
    skin.stamp(console, new THREE.Matrix4(), owner);
    yield;
  }
}

/** L'attache entre deux voitures : une barre à rotules et deux chaînes, tendues à chaque image entre la croupe et le timon. */
export class Coupling {
  readonly group = new THREE.Group();
  private bar: THREE.Group;
  private chains: THREE.Group[];
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private readonly u: number;

  constructor(u: number) {
    this.u = u;
    this.bar = forged(71, (b) => {
      b.box(0.34 * u, 1, 0.3 * u, CASTING, [0, -0.5, 0]);
      b.box(0.5 * u, 0.9, 0.1 * u, riveted(TAR, -0.7), [0, -0.5, 0]);
    });
    this.chains = [-1, 1].map((s) => forged(72 + s, (b) => {
      const links = 9;
      for (let i = 0; i < links; i++) b.box((i % 2 ? 0.17 : 0.06) * u, 1.25 / links, (i % 2 ? 0.06 : 0.17) * u, IRON, [0, -(i + 0.5) / links, 0]);
    }));
    const knuckle = (seed: number) => forged(seed, (b) => {
      b.cyl(0.36 * u, 0.36 * u, 0.7 * u, CASTING, [0, 0, 0], 'y', 14);
      b.cyl(0.15 * u, 0.15 * u, 1.05 * u, CHROME, [0, 0, 0], 'y', 10);
    });
    this.group.add(this.bar, ...this.chains, knuckle(74), knuckle(75));
  }

  /** `lead` et `tail` : les deux bouts dans le monde ; `side` : la droite de la voiture de devant. */
  stretch(lead: THREE.Vector3, tail: THREE.Vector3, side: THREE.Vector3) {
    const [, , , front, back] = this.group.children;
    front.position.copy(lead);
    back.position.copy(tail);
    const long = lead.distanceTo(tail);
    // Presque bout à bout, la barre garde le cap de la voiture de devant : sinon elle tournoie entre les deux rotules.
    this.ahead.set(-side.z, 0, side.x).multiplyScalar(Math.max(0, 0.4 * this.u - long));
    aim(this.bar, lead, this.a.copy(tail).sub(this.ahead), side);
    this.bar.scale.y = Math.max(0.05, long);
    this.chains.forEach((c, i) => {
      const s = i ? 1 : -1;
      this.a.copy(lead).addScaledVector(side, s * 0.8 * this.u).y += 0.25 * this.u;
      this.b.copy(tail).addScaledVector(side, s * 0.3 * this.u);
      aim(c, this.a, this.b, this.ahead.set(0, 1, 0));
      c.scale.y = this.a.distanceTo(this.b);
    });
  }
}
