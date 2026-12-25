import * as THREE from 'three';
import { Batch, DARK, RUSTY } from '../parts';
import { seeded, wobble } from '../random';
import type { Site } from '../sites';
import { heightAt } from '../terrain';

/** Les gros câbles qui vont du géant à son cœur. Ils lâchent quand on l'arrache. Du décor : on passe au travers. */
export class Cords {
  readonly group = new THREE.LOD();
  private axis = new THREE.Vector3();
  private age = 0;

  constructor(from: THREE.Vector3, reach: number, heart: Site, seed: number) {
    const rng = seeded(seed);
    const way = heart.at.clone().sub(from).setY(0).normalize();
    this.axis.set(way.z, 0, -way.x);
    const side = new THREE.Vector3(way.z, 0, -way.x);
    const foot = from.clone().addScaledVector(way, reach * 0.55);
    foot.y = heightAt(foot.x, foot.z);
    const b = new Batch(rng);
    const thick = 0.1 * heart.half ** 0.7;
    for (let i = 0; i < 3; i++) {
      const s = (i - 1) * heart.half * 0.5;
      const high = reach * (0.2 + 0.08 * i);
      const end = heart.at.clone().addScaledVector(side, s).addScaledVector(way, -heart.half * 0.72);
      const start = foot.clone().addScaledVector(side, s * 1.3).setY(foot.y + high);
      const points = Array.from({ length: 7 }, (_, k): [number, number, number] => {
        const t = k / 6;
        const p = start.clone().lerp(end, t).addScaledVector(side, Math.sin(t * Math.PI) * wobble(rng) * heart.half * 0.3);
        const ground = heightAt(p.x, p.z);
        // Il pend, puis traîne sur le sable jusqu'au socle.
        const y = k === 6 ? heart.at.y + heart.half * 0.12 : Math.max(ground + thick * 0.7, THREE.MathUtils.lerp(start.y, end.y, t) - Math.sin(t * Math.PI) * high * 0.75);
        return [p.x - foot.x, y - foot.y, p.z - foot.z];
      });
      b.tube(points, [thick * (i === 1 ? 1.35 : 1)], i === 1 ? RUSTY : DARK, 22, 7);
    }
    this.group.addLevel(b.build(), 0);
    // De loin on ne les distingue plus : autant ne pas les dessiner.
    this.group.addLevel(new THREE.Object3D(), 70 + heart.half * 22);
    this.group.position.copy(foot);
    this.group.traverse((o) => (o.castShadow = false));
  }

  /** Une fois lâchés, c'est pour de bon. */
  get loose() {
    return this.age > 0;
  }

  /** Le cœur vient : le bout libre retombe et le sable le recouvre. Vrai quand il n'y a plus rien à voir. */
  snap(dt: number) {
    this.age += dt;
    const t = Math.min(1, this.age / 1.1);
    this.group.setRotationFromAxisAngle(this.axis, 0.75 * t * t);
    this.group.position.y -= dt * 0.6 * t;
    return this.age > 5;
  }

  free() {
    this.group.removeFromParent();
    this.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }
}
