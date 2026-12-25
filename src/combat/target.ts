import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Prize } from '../cargo';
import type { Weld } from '../forge';
import { PIECES, type PieceId } from '../pieces';
import { bulkOf, massOf } from './body';

/** Ce que le harpon peut accrocher : le titan, ou la machine d'un autre. */
export interface Target {
  /** Le combattant ; null pour le titan. */
  readonly who: Fighter | null;
  /** Ce qu'on peut lui arracher. */
  readonly prizes: Prize[];
  readonly position: THREE.Vector3;
  /** Distance sous laquelle on ne se fait plus traîner vers lui. */
  readonly near: number;
  readonly mass: number;
  /** Portée du harpon contre lui, en part de la portée pleine. */
  readonly reach: number;
  at(p: Prize, out: THREE.Vector3): THREE.Vector3;
  /** Note quelles pièces se voient depuis cet œil. */
  peek(eye: THREE.Vector3): void;
  under(ray: THREE.Ray): Prize | null;
  /** Vrai si ce point est dans sa carcasse : un harpon perdu y ricoche. */
  struck(p: THREE.Vector3): boolean;
  /** Détache la pièce : elle pend désormais au câble. */
  release(p: Prize): THREE.Group;
}

/** Pièces montrées à la fois sur une machine : les plus rares d'abord, sinon on ne lit plus rien. */
const SHOWN = 4;
const gunsOf = (id: PieceId) => PIECES[id].boost.guns ?? 0;

/** Peut-on lui prendre cette pièce ? Jamais sa dernière tourelle, ni ce qui vit sur le tambour. */
export function stealable(f: Fighter, id: PieceId) {
  const { pieces, trophies } = f.evolution;
  if (!pieces.has(id) || trophies.has(id) || PIECES[id].zone === 'drum') return false;
  return !gunsOf(id) || [...pieces.keys()].some((o) => o !== id && gunsOf(o) > 0);
}

/** Les pièces d'une machine, vues par un harponneur. */
export class Quarry implements Target {
  readonly prizes: Prize[] = [];
  readonly reach = 0.62;
  private seen = new Map<Weld, Prize>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private box = new THREE.Box3();
  private ray = new THREE.Ray();

  constructor(readonly who: Fighter) {}

  get position() {
    return this.who.machine.position;
  }
  get near() {
    return bulkOf(this.who.machine) + 6;
  }
  get mass() {
    return massOf(this.who.machine);
  }

  /** Remet la liste à jour d'après ce qui est vraiment soudé. */
  refresh() {
    const { fittings } = this.who.machine;
    for (const w of this.seen.keys()) if (!fittings.includes(w)) this.seen.delete(w);
    this.prizes.length = 0;
    const open = fittings.filter((w) => !w.drum && w.age > 0.7 && stealable(this.who, w.id));
    const order = this.who.evolution.prized();
    open.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    for (const w of open.slice(0, SHOWN)) {
      let prize = this.seen.get(w);
      if (!prize) {
        // Le milieu de la pièce, dans son propre repère : elle peut être sur une moitié de caisse ou une remorque.
        const holder = w.group.children[0];
        w.group.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(holder);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        prize = { id: w.id, weld: w, centre: w.group.worldToLocal(sphere.center), radius: Math.min(sphere.radius * 0.8, 3.2 * this.who.machine.plan.u), worn: 0, clear: true };
        this.seen.set(w, prize);
      }
      this.prizes.push(prize);
    }
  }

  at(p: Prize, out: THREE.Vector3) {
    return p.weld.group.localToWorld(out.copy(p.centre));
  }

  peek(eye: THREE.Vector3) {
    const { machine } = this.who;
    const { w, h, l } = machine.plan;
    for (const prize of this.prizes) {
      const at = this.at(prize, this.p);
      const far = at.distanceTo(eye);
      this.ray.set(eye, this.q.copy(at).sub(eye).normalize()).applyMatrix4(machine.body.matrixWorld.clone().invert());
      // Rétrécie : une pièce posée sur la tôle n'est pas « derrière » la tôle.
      this.box.min.set(-w * 0.4, -h * 0.45, -l * 0.42);
      this.box.max.set(w * 0.4, h * 0.38, l * 0.42);
      const hit = this.ray.intersectBox(this.box, this.q);
      prize.clear = !hit || hit.distanceTo(this.ray.origin) > far - prize.radius * 0.6;
    }
  }

  under(ray: THREE.Ray) {
    let best: Prize | null = null;
    let least = 1;
    for (const p of this.prizes) {
      if (!p.clear) continue;
      const at = this.at(p, this.p);
      const off = ray.distanceToPoint(at) / (p.radius * 0.85 + at.distanceTo(ray.origin) * 0.016);
      if (off < least) [best, least] = [p, off];
    }
    return best;
  }

  struck(p: THREE.Vector3) {
    const { machine } = this.who;
    return Math.hypot(p.x - machine.position.x, p.z - machine.position.z) < bulkOf(machine) && Math.abs(p.y - machine.body.position.y) < machine.plan.h;
  }

  release(p: Prize) {
    const carrier = new THREE.Group();
    this.at(p, carrier.position);
    p.weld.group.getWorldQuaternion(carrier.quaternion);
    p.weld.group.getWorldScale(carrier.scale);
    const { fittings } = this.who.machine;
    const i = fittings.indexOf(p.weld);
    if (i >= 0) fittings.splice(i, 1);
    this.prizes.splice(this.prizes.indexOf(p), 1);
    this.seen.delete(p.weld);
    p.weld.group.removeFromParent();
    p.weld.group.position.copy(p.centre).negate();
    p.weld.group.quaternion.identity();
    p.weld.group.scale.setScalar(1);
    carrier.add(p.weld.group);
    return carrier;
  }
}
