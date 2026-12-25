import * as THREE from 'three';
import { aim } from './drives';
import type { DriveId } from './drives';
import { BRASS, CHROME, RUBBER, TOOTH } from './machinery';
import { Batch, DARK, IRON, Occlusion, placed, riveted, RUSTY, type V3 } from './parts';
import type { Plan } from './plans';
import { seeded } from './random';
import { BURNT, CASTING, MINIUM, STEEL } from './relics';

/** Ce qui attrape une épave et l'amène au broyeur. Tout est en coordonnées du corps. */
export interface Grabber {
  readonly group: THREE.Group;
  /** Où il est planté : si la tôle bouge là, tout le groupe bouge avec. */
  readonly foot: THREE.Vector3;
  /** Rang du morceau de caisse où il est planté. */
  owner?: number;
  /** `grip` : 0 rangé, 1 au contact. */
  update(dt: number, target: THREE.Vector3 | null, grip: number, time: number): void;
}

const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build(new Occlusion([b], 0.1));
};

/** Câble de longueur 1 vers -Y, étiré à la demande. */
const cable = (r: number) => build(3, (b) => b.cyl(r, r, 1, RUBBER, [0, -0.5, 0], 'y', 7));

/** Chaudière : deux chaînes à crochet, tirées par la gueule. */
class Chains implements Grabber {
  readonly group = new THREE.Group();
  readonly foot: THREE.Vector3;
  private lines: THREE.Group[];
  private from: THREE.Vector3[];
  private to = new THREE.Vector3();

  constructor(plan: Plan) {
    const [x, y, z] = plan.intake.at;
    this.from = [-1, 1].map((s) => new THREE.Vector3(x + s * plan.intake.w * 0.4, y - plan.h * 0.2, z));
    this.foot = this.from[0];
    this.lines = this.from.map(() => build(5, (b) => {
      for (let i = 0; i < 24; i++) b.box(0.13 * plan.u, 0.052, 0.05 * plan.u, i % 3 ? RUSTY : IRON, [0, -(i + 0.5) / 24, 0], [0, (i % 2) * 1.57, 0]);
    }));
    this.group.add(...this.lines);
  }

  update(_dt: number, target: THREE.Vector3 | null, grip: number) {
    this.group.visible = !!target && grip > 0;
    if (!target) return;
    this.lines.forEach((line, i) => {
      this.to.lerpVectors(this.from[i], target, grip);
      aim(line, this.from[i], this.to);
      line.scale.set(1, Math.max(0.01, this.from[i].distanceTo(this.to)), 1);
    });
  }
}

/** Épave : un harpon sur colonne. Le câble ramène la prise par-dessus. */
class Hook implements Grabber {
  readonly group = new THREE.Group();
  private base = new THREE.Group();
  private line: THREE.Group;
  private tip: THREE.Group;
  private muzzle = new THREE.Vector3();
  private end = new THREE.Vector3();

  constructor(plan: Plan, readonly foot: THREE.Vector3, seed: number) {
    const { u } = plan;
    const home = foot;
    this.base.position.copy(home).addScaledVector(new THREE.Vector3(0, 1, 0), 0.9 * u);
    this.base.scale.setScalar(u);
    this.base.add(build(seed, (b) => {
      // Un harpon de baleinier : colonne, berceau, treuil et volant de pointage.
      b.lathe([[0.42, -0.9], [0.3, -0.82], [0.17, -0.5], [0.17, 0], [0.3, 0.1], [0.3, 0.2]], CASTING, [0, 0, 0], [0, 0, 0], 16);
      for (const s of [-1, 1]) b.box(0.07, 0.42, 0.3, CASTING, [s * 0.2, 0.38, 0]);
      b.lathe([[0.17, 0], [0.19, 0.3], [0.13, 0.42], [0.1, 1.05], [0.14, 1.1], [0.14, 1.2], [0.08, 1.2]], BURNT, [0, 0.5, -0.24], [Math.PI / 2, 0, 0], 16);
      b.cyl(0.05, 0.05, 0.56, BRASS, [0, 0.5, 0.05], 'x', 10);
      b.cyl(0.2, 0.2, 0.3, RUBBER, [0, 0.34, -0.42], 'x', 16);
      for (const s of [-1, 1]) b.cyl(0.29, 0.29, 0.05, CASTING, [s * 0.17, 0.34, -0.42], 'x', 18);
      b.add(new THREE.TorusGeometry(0.17, 0.02, 5, 14), BRASS, [0.27, 0.5, -0.12], [0, Math.PI / 2, 0]);
      b.tube([[0.1, 0.62, -0.1], [0.28, 0.75, -0.3], [0.2, 0.3, -0.55], [0.05, -0.4, -0.25]], [0.025], RUBBER, 9, 5);
    }));
    this.line = cable(0.045 * u);
    this.tip = build(seed + 1, (b) => {
      b.cyl(0.05, 0.05, 0.7, CHROME, [0, 0.1, 0], 'y', 8);
      for (let i = 0; i < 4; i++) b.at(placed([0, -0.2, 0], [0, i * 1.571, 0]), () => b.beam([0, 0, 0], [0, 0.26, 0.26], 0.06, TOOTH));
    });
    this.tip.scale.setScalar(u);
    this.group.add(this.base, this.line, this.tip);
  }

  update(dt: number, target: THREE.Vector3 | null, grip: number, time: number) {
    const home = this.base.position;
    const want = target ? Math.atan2(target.x - home.x, target.z - home.z) : Math.sin(time * 0.4) * 0.5;
    const off = want - this.base.rotation.y;
    this.base.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * (target ? 22 : 2));
    const k = this.base.scale.x;
    this.muzzle.set(Math.sin(this.base.rotation.y) * 0.95 * k, 0.5 * k, Math.cos(this.base.rotation.y) * 0.95 * k).add(home);
    if (target) this.end.lerpVectors(this.muzzle, target, grip);
    else this.end.set(Math.sin(this.base.rotation.y) * 0.3 * k, 0, Math.cos(this.base.rotation.y) * 0.3 * k).add(this.muzzle);
    aim(this.line, this.muzzle, this.end);
    this.line.scale.y = Math.max(0.01, this.muzzle.distanceTo(this.end));
    aim(this.tip, this.muzzle, this.end);
    this.tip.position.copy(this.end);
  }
}

/** Haut-fourneau : un bras à deux segments et une griffe. */
class Arm implements Grabber {
  readonly group = new THREE.Group();
  private upper: THREE.Group;
  private lower: THREE.Group;
  private claw: THREE.Group;
  private fingers: THREE.Object3D[] = [];
  private tip = new THREE.Vector3();
  private rest = new THREE.Vector3();
  private knee = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private seg: number;
  private k: number;

  readonly foot: THREE.Vector3;

  constructor(plan: Plan, private home: THREE.Vector3, private side: number, seed: number) {
    const { u } = plan;
    this.foot = home;
    this.seg = 2.7 * u;
    this.k = u;
    const limb = (paint: (b: Batch) => void) => {
      const g = build(seed, paint);
      g.scale.setScalar(u);
      this.group.add(g);
      return g;
    };
    limb((b) => {
      b.cyl(0.42, 0.5, 0.4, IRON, [0, 0, 0], 'y', 18);
      b.cyl(0.3, 0.3, 0.7, BRASS, [0, 0.3, 0], 'x', 14);
    }).position.copy(home);
    this.upper = limb((b) => {
      // Deux flasques de tôle percées, un tuyau brûlé au milieu.
      for (const s of [-1, 1]) {
        b.box(0.06, 2.75, 0.34, riveted(MINIUM, -0.14), [s * 0.17, -1.32, 0]);
        for (let i = 0; i < 4; i++) b.cyl(0.09, 0.09, 0.08, DARK, [s * 0.17, -0.5 - i * 0.55, 0], 'x', 12);
      }
      b.cyl(0.11, 0.11, 2.6, BURNT, [0, -1.35, -0.06], 'y', 12);
      b.cyl(0.11, 0.11, 1.4, DARK, [0, -0.9, 0.34], 'y', 10);
      b.cyl(0.06, 0.06, 1.2, CHROME, [0, -2, 0.34], 'y', 10);
      b.cyl(0.28, 0.28, 0.6, IRON, [0, -2.7, 0], 'x', 14);
    });
    this.lower = limb((b) => {
      b.cyl(0.13, 0.09, 2.6, STEEL, [0, -1.35, 0], 'y', 14);
      for (const y of [-0.4, -1.1, -1.8]) b.cyl(0.18, 0.18, 0.12, CASTING, [0, y, 0], 'y', 14);
      b.beam([0, -0.1, -0.26], [0, -2.3, -0.12], 0.05, IRON, true);
      b.tube([[0.1, 0, 0.2], [0.2, -1.2, 0.4], [0.05, -2.5, 0.15]], [0.05], RUBBER, 10, 6);
    });
    this.claw = limb((b) => {
      b.cyl(0.26, 0.2, 0.3, IRON, [0, 0, 0], 'y', 14);
      b.cyl(0.3, 0.3, 0.08, BRASS, [0, -0.12, 0], 'y', 14);
    });
    for (let i = 0; i < 4; i++) {
      const root = new THREE.Group();
      root.rotation.y = i * 1.571 + 0.78;
      const finger = new THREE.Group();
      finger.position.set(0, -0.12, 0.2);
      finger.add(build(seed + i, (b) => {
        b.beam([0, 0, 0], [0, -0.45, 0.32], 0.13, CASTING);
        b.beam([0, -0.42, 0.3], [0, -0.95, 0.06], 0.11, TOOTH);
      }));
      root.add(finger);
      this.claw.add(root);
      this.fingers.push(finger);
    }
    this.tip.copy(home).add(new THREE.Vector3(side * u, u, 2.4 * u));
  }

  update(dt: number, target: THREE.Vector3 | null, grip: number, time: number) {
    const u = this.k;
    this.rest.set(this.side * (0.5 + Math.sin(time * 0.5) * 0.4), 0.4 + Math.sin(time * 0.8) * 0.2, 2.5).multiplyScalar(u).add(this.home);
    if (target) this.tip.lerpVectors(this.rest, target, grip);
    else this.tip.lerp(this.rest, Math.min(1, dt * 5));
    const { dir, knee, home, tip, seg } = this;
    dir.subVectors(tip, home);
    const far = Math.max(0.1, dir.length());
    dir.divideScalar(far);
    // Trop loin : les deux segments coulissent.
    const long = Math.max(seg, far * 0.502);
    const rise = Math.sqrt(Math.max(0, long * long - (far * far) / 4));
    knee.set(0, 1, 0).addScaledVector(dir, -dir.y);
    if (knee.lengthSq() < 1e-3) knee.set(this.side, 0, 0);
    knee.normalize().multiplyScalar(rise).addScaledVector(dir, far / 2).add(home);
    aim(this.upper, home, knee);
    aim(this.lower, knee, tip);
    this.upper.scale.y = this.lower.scale.y = (u * long) / seg;
    this.claw.position.copy(tip);
    const open = target ? (grip < 1 ? 0.55 : 0.1) : 0.25;
    for (const f of this.fingers) f.rotation.x += (-open - f.rotation.x) * Math.min(1, dt * 12);
  }
}

export function createGrabbers(base: DriveId, plan: Plan, count: number, ground: (x: number, z: number) => { at: V3; owner: number }): Grabber[] {
  const { w, l } = plan;
  return Array.from({ length: count }, (_, i) => {
    if (base === 'chenilles') return new Chains(plan);
    // Le socle se pose sur la tôle la plus proche de sa place, jamais sur un joint ni sur ce qui tourne.
    const [x, z] = base === 'roues' ? [[0, 0.4, -0.4, 0.4][i % 4], [0.012, -0.03, -0.03, 0.3][i % 4]] : [[0.4, -0.4, 0.42, -0.42][i % 4], [0.3, 0.3, -0.34, -0.34][i % 4]];
    const { at, owner } = ground(x * w, z * l);
    const foot = new THREE.Vector3(...at);
    const g: Grabber = base === 'roues' ? new Hook(plan, foot, 11 + i) : new Arm(plan, foot, i % 2 ? -1 : 1, 21 + i);
    g.owner = owner;
    return g;
  });
}
