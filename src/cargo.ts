import * as THREE from 'three';
import type { Colossus } from './colossus';
import type { Target } from './combat/target';
import { weld, type Weld } from './forge';
import { IN_PLAY, PIECES, type PieceId, type Rarity } from './pieces';
import { scan } from './works';
import { pick, seeded } from './random';
import { Skin } from './skin';

/** Échelle des pièces du géant : elles doivent se lire à cent mètres. */
const SCALE = 5;

/** Une pièce qu'on peut lui arracher. */
export interface Prize {
  id: PieceId;
  weld: Weld;
  /** Milieu et rayon, dans le repère du géant. */
  centre: THREE.Vector3;
  radius: number;
  /** Boulons déjà sautés sous les tirs, de 0 à 1. */
  worn: number;
  /** Vue dégagée depuis le siège. */
  clear: boolean;
}

/** Ce que porte le géant : une légendaire, deux épiques, deux rares, une commune. Jamais les mêmes. */
export class Cargo implements Target {
  readonly who = null;
  readonly near = 52;
  readonly mass = 60;
  readonly reach = 1;
  /** Dans l'ordre du tirage : `giant:2` désigne la même pièce chez tout le monde. */
  readonly all: PieceId[] = [];
  readonly prizes: Prize[] = [];
  /** Là où une pièce manque, ça fume. */
  readonly scars: THREE.Vector3[] = [];
  private time = 0;
  private skin: Skin;
  private p = new THREE.Vector3();
  private e = new THREE.Vector3();

  constructor(private giant: Colossus, seed: number, team: string) {
    const rng = seeded(seed);
    const skin = (this.skin = new Skin(0.7, 46, { low: 2, bow: 4, keep: [] }));
    for (const child of giant.body.children) {
      if (child === giant.drive.group || child === giant.crew.group) continue;
      child.updateMatrix();
      skin.stamp(child, child.matrix);
    }
    const wants: Rarity[] = ['legendaire', 'rare', 'rare', 'rare', 'rare', 'rare'];
    const taken = new Set<PieceId>();
    for (const rarity of wants) {
      const list = IN_PLAY.filter((id) => {
        const { zone, needs, boost } = PIECES[id];
        // Rien qui vive sur le filtre, ni qui dépende d'une autre pièce ou d'une troupe au sol.
        return PIECES[id].rarity === rarity && !taken.has(id) && zone !== 'drum' && !needs && !boost.pups && !boost.scouts && id !== 'rafistoleurs' && id !== 'mitrailleuse';
      });
      // Plutôt les flancs et les mâts : d'en bas, un toit ne se voit pas.
      const seen = list.filter((id) => PIECES[id].zone !== 'top');
      const id = pick(rng, seen.length && rng() < 0.75 ? seen : list);
      taken.add(id);
      const made = weld(id, { base: giant.drive.id, team, seed: seed % 997, u: SCALE, born: SCALE }, skin);
      if (!made) continue;
      made.age = 1;
      const box = new THREE.Box3().setFromObject(made.group.children[0]);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      giant.body.add(made.group);
      this.all.push(id);
      this.prizes.push({ id, weld: made, centre: sphere.center, radius: Math.min(sphere.radius, 13), worn: 0, clear: true });
    }
  }

  get position() {
    return this.giant.position;
  }

  struck(p: THREE.Vector3) {
    const { position, body } = this.giant;
    return Math.hypot(p.x - position.x, p.z - position.z) < 13 && Math.abs(p.y - body.position.y) < 14;
  }

  at(p: Prize, out: THREE.Vector3) {
    return out.copy(p.centre).applyMatrix4(this.giant.body.matrixWorld);
  }

  /** `held` : la pièce accrochée, et à quel point elle est déjà arrachée. */
  update(dt: number, held: Prize | null, torn: number, spark: (at: THREE.Vector3, big: boolean) => void) {
    this.time += dt;
    const beat = { time: this.time, dt, pace: 0.6, grinding: false, spark };
    for (const p of this.prizes) {
      const { group, moves, spinners, turntables } = p.weld;
      for (const move of moves) move(beat);
      for (const s of spinners) s.object.rotation[s.axis] += s.idle * dt * 0.6;
      turntables.forEach((t, i) => scan(t, Math.sin(this.time * 0.4 + i * 2), Math.min(1, dt * 3)));
      // Mal boulonnée, elle branle ; tirée, elle se décolle.
      const loose = p.worn * 0.06 + (p === held ? 0.08 + torn * 0.5 : 0);
      group.position.set(Math.sin(this.time * 31) * loose, Math.sin(this.time * 23) * loose * 0.6, Math.sin(this.time * 37) * loose);
      if (Math.random() < dt * (p.worn * 3 + (p === held ? 6 + torn * 16 : 0))) spark(this.at(p, this.p), false);
    }
  }

  /** Quelles pièces la coque du géant cache-t-elle depuis ce siège ? */
  peek(eye: THREE.Vector3) {
    const from = this.giant.body.worldToLocal(this.e.copy(eye));
    for (const prize of this.prizes) {
      const way = this.p.copy(from).sub(prize.centre).normalize();
      prize.clear = true;
      for (let d = prize.radius * 0.8; d < 70 && prize.clear; d += 1.2) {
        const { x, y, z } = prize.centre;
        if (this.skin.inside(x + way.x * d, y + way.y * d, z + way.z * d, 1.4)) prize.clear = false;
      }
    }
  }

  /** La pièce visée, avec un peu d'aide : on tire de loin, depuis un siège qui tremble. */
  under(ray: THREE.Ray): Prize | null {
    let best: Prize | null = null;
    let least = Infinity;
    for (const p of this.prizes) {
      if (!p.clear) continue;
      const at = this.at(p, this.p);
      const off = ray.distanceToPoint(at) / (p.radius * 0.8 + at.distanceTo(ray.origin) * 0.02);
      if (off < 1 && off < least) [best, least] = [p, off];
    }
    return best;
  }

  nearest(from: THREE.Vector3, range: number): Prize | null {
    let best: Prize | null = null;
    let least = range;
    for (const p of this.prizes) {
      const at = this.at(p, this.p);
      const d = Math.hypot(at.x - from.x, at.z - from.z);
      if (d < least) [best, least] = [p, d];
    }
    return best;
  }

  /** La pièce quitte le géant : elle pend désormais au câble, et son milieu devient son point d'attache. */
  release(p: Prize): THREE.Group {
    this.prizes.splice(this.prizes.indexOf(p), 1);
    this.scars.push(p.centre.clone());
    const carrier = new THREE.Group();
    this.at(p, carrier.position);
    carrier.quaternion.copy(this.giant.body.quaternion);
    p.weld.group.removeFromParent();
    p.weld.group.position.copy(p.centre).negate();
    carrier.add(p.weld.group);
    return carrier;
  }

  free() {
    for (const p of this.prizes) discard(p.weld.group);
    this.prizes.length = 0;
  }
}

export function discard(o: THREE.Object3D) {
  o.removeFromParent();
  o.traverse((m) => m instanceof THREE.Mesh && m.geometry.dispose());
}
