import * as THREE from 'three';
import { aim } from './drives';
import type { DriveId } from './drives';
import { Chain } from './heat';
import { chainPath } from './grip';
import { heightAt } from './relief';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from './machinery';
import { Batch, DARK, IRON, Occlusion, placed, riveted, type V3 } from './parts';
import type { Plan } from './plans';
import { seeded } from './random';
import { BURNT, CASTING, MINIUM, STEEL } from './relics';
import type { Skin } from './skin';
import { survey, swivel, trim, type Arc } from './works';

/** Ce qui attrape une épave et l'amène au broyeur. Tout est en coordonnées du corps. */
export interface Grabber {
  readonly group: THREE.Group;
  /** Où il est planté : si la tôle bouge là, tout le groupe bouge avec. */
  readonly foot: THREE.Vector3;
  /** Seconde prise des chaînes, dans le repère de leur bâti. */
  readonly other?: THREE.Vector3;
  /** Rang du morceau de caisse où il est planté. */
  owner?: number;
  /** `grip` : 0 rangé, 1 au contact. */
  update(dt: number, target: THREE.Vector3 | null, grip: number, time: number): void;
  /** Une pièce de plus sur la machine : il regarde à nouveau où il peut tourner. */
  heed?(): void;
}

const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build(new Occlusion([b], 0.1));
};

/** Câble de longueur 1 vers -Y, étiré à la demande. */
const cable = (r: number) => build(3, (b) => b.cyl(r, r, 1, RUBBER, [0, -0.5, 0], 'y', 7));

/** Chaudière : deux chaînes à crochet, tirées par la gueule. Les maillons sortent un à un, aucun ne s'étire. */
class Chains implements Grabber {
  readonly group = new THREE.Group();
  readonly other = new THREE.Vector3();
  readonly foot: THREE.Vector3;
  private lines: { chain: Chain; hook: THREE.Group; from: THREE.Vector3 }[];
  private link: number;
  private rewind = 0;
  private to = new THREE.Vector3();

  constructor(plan: Plan) {
    const [x, y, z] = plan.intake.at;
    const { u } = plan;
    this.link = 0.24 * u;
    this.lines = [-1, 1].map((s) => {
      const hook = build(5, (b) => {
        b.cyl(0.07, 0.07, 0.2, IRON, [0, 0.06, 0], 'y', 10);
        b.tube([[0, 0, 0], [0.02, -0.16, 0], [0.12, -0.3, 0], [0.26, -0.24, 0], [0.28, -0.1, 0]], [0.06, 0.07, 0.07, 0.015], CASTING, 12, 7);
      });
      hook.scale.setScalar(u);
      return { chain: new Chain(240), hook, from: new THREE.Vector3(x + s * plan.intake.w * 0.4, y - plan.h * 0.2, z) };
    });
    this.foot = this.lines[0].from;
    this.group.add(...this.lines.flatMap(({ chain, hook }) => [chain.mesh, hook]));
  }

  update(dt: number, target: THREE.Vector3 | null, grip: number) {
    this.rewind = target ? 0.3 : Math.max(0, this.rewind - dt);
    this.group.visible = this.rewind > 0;
    if (!this.group.visible) return;
    for (const [i, { chain, hook, from }] of this.lines.entries()) {
      if (target) {
        const end = i ? this.other : target;
        this.to.lerpVectors(from, end, grip);
        this.to.y += 4 * grip * (1 - grip) * Math.min(this.link * 7, from.distanceTo(end) * 0.16);
        // C'est la courbe du crochet qui mord, pas son œillet.
        this.to.lerp(from, Math.min(0.8, 0.23 * hook.scale.x / Math.max(0.01, from.distanceTo(this.to))));
      } else this.to.lerpVectors(from, hook.position, this.rewind / (this.rewind + dt));
      if (this.to.distanceToSquared(from) < 1e-4) this.to.z += 0.02;
      const path = chainPath(from, this.to, this.group.matrixWorld, heightAt, this.link * 0.55);
      chain.stretch(from, this.to, this.link, path);
      aim(hook, path[path.length - 2], this.to);
      hook.position.copy(this.to);
    }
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
  private rest = new THREE.Vector3();
  private rewind = 0;

  private arc: Arc;

  constructor(plan: Plan, readonly foot: THREE.Vector3, seed: number, skin: Skin) {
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
    // Le canon ne pointe que là où rien ne lui barre la route.
    this.arc = survey(this.base, skin, this.base.position, 0, [0.35, 0.5, 0.65, 0.8, 0.95, 1.2].map((r) => [r * u, 0.3 * u]));
  }

  heed() {
    trim(this.arc);
  }

  update(dt: number, target: THREE.Vector3 | null, grip: number, time: number) {
    const home = this.base.position;
    const want = target ? Math.atan2(target.x - home.x, target.z - home.z) : Math.sin(time * 0.4) * 0.5;
    swivel(this.base, want, Math.min(1, dt * (target ? 22 : 2)));
    const k = this.base.scale.x;
    this.muzzle.set(Math.sin(this.base.rotation.y) * 0.95 * k, 0.5 * k, Math.cos(this.base.rotation.y) * 0.95 * k).add(home);
    this.rest.set(Math.sin(this.base.rotation.y) * 0.3 * k, 0, Math.cos(this.base.rotation.y) * 0.3 * k).add(this.muzzle);
    if (target) {
      this.rewind = 0.35;
      const range = this.muzzle.distanceTo(target);
      this.end.lerpVectors(this.rest, target, grip);
      this.end.y += 4 * grip * (1 - grip) * Math.min(2 * k, range * 0.13);
      this.end.lerp(this.muzzle, Math.min(0.8, 0.18 * k / Math.max(0.01, this.end.distanceTo(this.muzzle))));
    } else {
      this.end.lerp(this.rest, this.rewind > 0 ? Math.min(1, dt / this.rewind) : 1);
      this.rewind = Math.max(0, this.rewind - dt);
    }
    aim(this.line, this.muzzle, this.end);
    this.line.scale.y = Math.max(0.01, this.muzzle.distanceTo(this.end));
    aim(this.tip, this.muzzle, this.end);
    this.tip.position.copy(this.end);
  }
}

/** Hauteur de l'épaule au-dessus du socle, et rayons de la couronne et du pignon qui la lèvent. */
const HINGE = 0.62;
const [RING, PINION] = [0.3, 0.13];

/** Haut-fourneau : une tourelle, un bras à deux segments rigides et une griffe. Ce qui est trop loin s'attrape au bout d'un câble. */
class Arm implements Grabber {
  readonly group = new THREE.Group();
  private head: THREE.Group;
  private pinion: THREE.Group;
  private upper: THREE.Group;
  private lower: THREE.Group;
  private line: THREE.Group;
  private claw: THREE.Group;
  private fingers: THREE.Object3D[] = [];
  private hinge: THREE.Vector3;
  private tip = new THREE.Vector3();
  private rest = new THREE.Vector3();
  private knee = new THREE.Vector3();
  private wrist = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private across = new THREE.Vector3(1, 0, 0);
  private yaw = 0;
  private seg: number;
  private k: number;

  readonly foot: THREE.Vector3;

  constructor(plan: Plan, home: THREE.Vector3, private side: number, seed: number) {
    const { u } = plan;
    this.foot = home;
    this.seg = 2.7 * u;
    this.k = u;
    this.hinge = home.clone().setY(home.y + HINGE * u);
    const limb = (paint: (b: Batch) => void) => {
      const g = build(seed, paint);
      g.scale.setScalar(u);
      this.group.add(g);
      return g;
    };
    limb((b) => b.cyl(0.42, 0.5, 0.4, IRON, [0, 0, 0], 'y', 18)).position.copy(home);
    // La tourelle : deux joues pour l'épaule, et le moteur qui mord sa couronne.
    this.head = limb((b) => {
      b.cyl(0.38, 0.38, 0.1, BRASS, [0, 0.24, 0], 'y', 18);
      for (const s of [-1, 1]) b.box(0.08, 0.62, 0.36, CASTING, [s * 0.32, 0.5, 0]);
      b.cyl(0.08, 0.08, 0.92, CHROME, [0.03, HINGE, 0], 'x', 12);
      b.box(0.1, 0.24, 0.5, IRON, [0.4, 0.34, -0.26]);
      b.cyl(0.13, 0.13, 0.3, MINIUM, [0.68, HINGE, -(RING + PINION)], 'x', 14);
      b.beam([0.62, 0.34, -0.36], [0.66, HINGE - 0.08, -(RING + PINION)], 0.1, IRON);
      b.beam([0.38, 0.32, -0.36], [0.64, 0.34, -0.36], 0.1, IRON);
    });
    this.head.position.copy(home);
    this.pinion = build(seed, (b) => gear(b, PINION, 0.1, 7, STEEL));
    this.pinion.position.set(0.47, HINGE, -(RING + PINION));
    this.head.add(this.pinion);
    this.upper = limb((b) => {
      // Deux flasques de tôle percées, un tuyau brûlé au milieu, la couronne de l'épaule sur le côté.
      for (const s of [-1, 1]) {
        b.box(0.06, 2.75, 0.34, riveted(MINIUM, -0.14), [s * 0.17, -1.32, 0]);
        for (let i = 0; i < 4; i++) b.cyl(0.09, 0.09, 0.08, DARK, [s * 0.17, -0.5 - i * 0.55, 0], 'x', 12);
      }
      b.cyl(0.11, 0.11, 2.6, BURNT, [0, -1.35, -0.06], 'y', 12);
      gear(b, RING, 0.08, 17, BRASS, [0.47, 0, 0]);
      b.cyl(0.28, 0.28, 0.6, IRON, [0, -2.7, 0], 'x', 14);
    });
    this.lower = limb((b) => {
      b.cyl(0.13, 0.09, 2.6, STEEL, [0, -1.35, 0], 'y', 14);
      for (const y of [-0.4, -1.1, -1.8]) b.cyl(0.18, 0.18, 0.12, CASTING, [0, y, 0], 'y', 14);
      b.beam([0, -0.1, -0.26], [0, -2.3, -0.12], 0.05, IRON, true);
      b.tube([[0.1, 0, 0.2], [0.2, -1.2, 0.4], [0.05, -2.5, 0.15]], [0.05], RUBBER, 10, 6);
    });
    this.line = cable(0.05 * u);
    this.group.add(this.line);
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
    this.tip.copy(this.hinge).add(new THREE.Vector3(side * u, 1.4 * u, 2.6 * u));
  }

  update(dt: number, target: THREE.Vector3 | null, grip: number, time: number) {
    const u = this.k;
    // Au repos, la griffe pend haut au-dessus du pont et la tourelle guette.
    this.rest.set(this.side * (0.7 + Math.sin(time * 0.5) * 0.4), 1.5, 2.7).multiplyScalar(u).add(this.hinge);
    if (target) {
      // D'abord survoler la prise, puis descendre à la verticale. Les doigts
      // dépassent le poignet d'une unité : ils se referment sur la tôle.
      const reach = THREE.MathUtils.smoothstep(grip, 0, 0.76);
      const drop = THREE.MathUtils.smoothstep(grip, 0.64, 1);
      this.tip.lerpVectors(this.rest, target, reach);
      const clear = Math.max(this.rest.y, target.y + 2.1 * u);
      this.tip.y = THREE.MathUtils.lerp(THREE.MathUtils.lerp(this.rest.y, clear, reach), target.y + 0.96 * u, drop);
    } else this.tip.lerp(this.rest, 1 - Math.exp(-5 * dt));
    const { dir, knee, wrist, hinge, tip, seg, across } = this;
    dir.subVectors(tip, hinge);
    const flat = Math.hypot(dir.x, dir.z);
    if (flat > 0.3 * u) this.yaw = Math.atan2(dir.x, dir.z);
    this.head.rotation.y = this.yaw;
    across.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    // Deux segments de même longueur : l'épaule se lève, le coude plie. Jamais plus loin que bras tendu, jamais sous le pont.
    const half = Math.min(0.995, dir.length() / (seg * 2));
    const rise = Math.max(0.05, Math.atan2(dir.y, flat) + Math.acos(half));
    knee.set(Math.sin(this.yaw) * Math.cos(rise), Math.sin(rise), Math.cos(this.yaw) * Math.cos(rise)).multiplyScalar(seg).add(hinge);
    wrist.subVectors(tip, knee);
    const gap = Math.max(0, wrist.length() - seg);
    wrist.normalize().multiplyScalar(seg).add(knee);
    aim(this.upper, hinge, knee, across);
    aim(this.lower, knee, wrist, across);
    this.pinion.rotation.x = (rise * RING) / PINION;
    this.line.visible = gap > 0.02 * u;
    if (this.line.visible) {
      aim(this.line, wrist, tip);
      this.line.scale.y = gap;
    }
    this.claw.position.copy(gap > 0 ? tip : wrist);
    const open = target ? 0.6 - 0.67 * THREE.MathUtils.smoothstep(grip, 0.93, 1) : 0.25;
    for (const f of this.fingers) f.rotation.x += (-open - f.rotation.x) * (1 - Math.exp(-16 * dt));
  }
}

/** Autour de la place voulue, celle où le socle tient à plat et où ce qui tourne dessus a le plus de champ. `sweep` : longueur balayée, et à quelle hauteur. */
function clearing(x: number, z: number, ground: (x: number, z: number) => { at: V3; owner: number }, skin: Skin, u: number, sweep: [number, number]) {
  let [best, least] = [ground(x, z), Infinity];
  for (let i = -3; i <= 3; i++) for (let j = -4; j <= 4; j++) {
    const spot = ground(x + i * 0.35 * u, z + j * 0.35 * u);
    const [px, py, pz] = spot.at;
    let cost = Math.hypot(px - x, pz - z) / u;
    for (let n = 0; n < 12; n++) for (const [r, room, price] of [[0.3, 0.12, 3], [0.55, 0.25, 3], [...sweep, 0.5]]) {
      const h = (skin.height('top', px + Math.sin(n * 0.5236) * r * u, pz + Math.cos(n * 0.5236) * r * u) ?? -1e6) - py;
      if (h > room * u) cost += price;
      else if (r === 0.3 && h < -0.3 * u) cost += 2;
    }
    if (cost < least) [best, least] = [spot, cost];
  }
  return best;
}

export function createGrabbers(base: DriveId, plan: Plan, count: number, ground: (x: number, z: number) => { at: V3; owner: number }, skin: Skin): Grabber[] {
  const { w, l, u } = plan;
  return Array.from({ length: count }, (_, i) => {
    if (base === 'chenilles') return new Chains(plan);
    // Le socle se pose sur la tôle la plus proche de sa place, jamais sur un joint ni sur ce qui tourne.
    const [x, z] = base === 'roues' ? [[0, 0.4, -0.4, 0.4][i % 4], [0.012, -0.03, -0.03, 0.3][i % 4]] : [[0.4, -0.4, 0.42, -0.42][i % 4], [0.3, 0.3, -0.34, -0.34][i % 4]];
    const { at, owner } = clearing(x * w, z * l, ground, skin, u, base === 'roues' ? [0.95, 1.1] : [0.75, 0.9]);
    const foot = new THREE.Vector3(...at);
    const g: Grabber = base === 'roues' ? new Hook(plan, foot, 11 + i, skin) : new Arm(plan, foot, i % 2 ? -1 : 1, 21 + i);
    g.owner = owner;
    return g;
  });
}
