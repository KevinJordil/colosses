import * as THREE from 'three';
import { chassis, Cribles, Dredger, type Filter, Trommels } from './filters';
import type { Grip, Hitch } from './hitch';
import { scrap } from './flow';
import { grit } from './materials';
import type { V3 } from './parts';
import type { Plan } from './plans';
import { wobble } from './random';
import { heightAt } from './terrain';

const { clamp } = THREE.MathUtils;

/** Largeur de sable fouillée à chaque passage. */
export const raked = (plan: Plan) => (plan.base === 'pattes' ? plan.w * 2.4 : plan.handling.girth * 2.15) * [1, 1.15, 1.3][plan.size - 1];

/** Le filtre que toute machine pousse devant elle, à moitié dans le sable. Il ne s'arrête jamais. */
export class Sifter {
  readonly group = new THREE.Group();
  /** Largeur du rouleau, sans les ailes. */
  readonly core: number;
  /** Largeur ajoutée par les ailes de râteau, en part du rouleau. */
  extra = 0;
  readonly radius: number;
  /** Distance du tambour au centre de la machine. */
  readonly ahead: number;
  /** Ligne de contact avec le sable, en coordonnées du monde. */
  readonly contact = new THREE.Vector3();
  /** Ce qui bouge avec le tambour ; certaines pièces s'y soudent. */
  readonly axle = new THREE.Group();
  readonly filter: Filter;
  /** Le timon qui le pousse. */
  readonly hitch: Hitch;
  readonly arms: { object: THREE.Group }[];
  private lift = 0;
  private pour = 0;
  get flow() { return this.pour; }
  get discharge() { return this.filter.discharge; }
  get metal() { return this.filter.metal; }
  private busy = 0;
  private at = new THREE.Vector3();
  private up = new THREE.Vector3();
  private q = new THREE.Quaternion();
  /** De combien chaque moitié d'une caisse à soufflet s'est écartée : le tamis tient à celle de devant. */
  slide = 0;

  /** `grip` : où il y a de la tôle, pour y boulonner ce qui tient à la caisse. */
  constructor(private plan: Plan, team: string, grip: Grip = () => null) {
    // Le châssis des ciseaux ne s'ouvre pas avec le soufflet.
    if (plan.lift) plan = { ...plan, gap: 0 };
    const { l, u, base } = plan;
    const wide = (this.core = raked(plan));
    const r = (this.radius = (base === 'chenilles' ? 0.66 : 0.8) * u ** 0.85);
    this.ahead = l / 2 + r + (base === 'chenilles' ? 1.05 : 1.15) * u;
    // Le soufflet se referme pendant que les pieds restent plantés : il faut de l'avance sur les pattes. Pareil devant la tour des ciseaux.
    const low = chassis(plan);
    if (base === 'pattes') this.ahead = low ? low.front + 3.05 * u : this.ahead + (plan.gap ? 0.9 * u : 0);
    // Là, la caisse est hors d'atteinte : on se boulonne au bout du châssis.
    if (low) grip = ([x, y, z], reach) => {
      const p: V3 = [clamp(x, -0.5 * plan.w, 0.5 * plan.w), clamp(y, low.deck - 0.34 * u, low.deck - 0.04 * u), clamp(z, -l * 0.46, l * 0.46 + 0.1 * u)];
      return Math.hypot(p[0] - x, p[1] - y, p[2] - z) < reach ? p : null;
    };
    this.filter = new { chenilles: Trommels, roues: Dredger, pattes: Cribles }[base](plan, r, wide, this.ahead, team, grip);
    this.hitch = this.filter.hitch;
    this.arms = [{ object: this.hitch.frame }];
    this.axle.add(this.filter.onAxle);
    this.group.add(this.axle, this.filter.onBody, this.hitch.frame, this.filter.onNose);
  }

  /** Où une pièce du tambour tient sans mordre dans les cages, et où finissent celles-ci. */
  get room() {
    const { free, ends, span } = this.filter;
    return { free, ends, w: span ?? this.core, wide: this.width };
  }

  get width() {
    return this.core * (1 + this.extra);
  }

  /** `up` : le tambour s'efface pour laisser entrer une épave ; elle passe par-dessus. */
  update(dt: number, body: THREE.Group, position: THREE.Vector3, yaw: number, speed: number, up: boolean, time: number, bite: number) {
    const { filter, hitch, radius: r, plan: { u }, at } = this;
    this.lift += ((up ? 1 : 0) - this.lift) * Math.min(1, dt * 3);
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const half = this.width * 0.45;
    // Il tressaute sur ce qu'il accroche.
    const kick = Math.abs(Math.sin(time * 23) * Math.sin(time * 9.7)) * bite * 0.1 * u;
    this.group.position.z = this.slide;
    // La verticale, vue de la caisse.
    this.up.set(0, 1, 0).applyQuaternion(this.q.copy(body.quaternion).invert());
    // Le timon tourne autour de sa charnière : le tambour avance ou recule un peu, on relit le sable là où il est vraiment.
    let far = this.ahead + this.slide;
    for (let pass = 0; pass < 2; pass++) {
      const [x, z] = [position.x + sin * far, position.z + cos * far];
      const [right, left] = [heightAt(x + cos * half, z - sin * half), heightAt(x - cos * half, z + sin * half)];
      const ground = Math.max(heightAt(x, z), (right + left) / 2);
      if (pass === 1) this.contact.set(x, ground, z);
      hitch.settle(this.up, ground + r * 0.62 + kick + this.lift * filter.high - body.position.y - this.up.z * this.slide, Math.sin(Math.atan2(right - left, half * 2)));
      hitch.carry(this.axle);
      at.copy(this.axle.position).setZ(this.axle.position.z + this.slide).applyQuaternion(body.quaternion).add(body.position);
      far = (at.x - position.x) * sin + (at.z - position.z) * cos;
    }
    // Le rouleau tourne à vide à l'arrêt. La matière déjà prise continue son trajet.
    const pace = Math.min(1, Math.abs(speed) / 3);
    const eager = Math.min(1, bite * 1.6);
    const intake = Math.min(1, pace * 0.9 + eager * 0.35) * (1 - this.lift);
    this.pour += (intake - this.pour) * (1 - Math.exp(-dt * 6));
    if (this.pour < 0.001 && intake === 0) this.pour = 0;
    this.busy += (eager - this.busy) * Math.min(1, dt * 3);
    filter.update({ dt, time, speed: Math.max(0, speed), pour: this.pour, busy: this.busy, up: this.lift, axle: this.axle.matrix, frame: hitch.frame.matrix });
  }

  /** Montre tout ce que le filtre balaie le long de la caisse : rien ne doit s'y souder. */
  sweep(note: (o: THREE.Object3D) => void) {
    if (this.filter.onBody.visible) this.filter.sweep(note);
  }

  /** D'où la ferraille triée saute vers le broyeur, dans le monde. */
  exit(out: THREE.Vector3) {
    return this.group.localToWorld(this.filter.exit(this.axle.matrix, out));
  }

  /** Un point des rideaux de sable propre, dans le monde. */
  spill(out: THREE.Vector3) {
    return this.group.localToWorld(this.filter.spill(this.axle.matrix, out));
  }
}

interface Chunk {
  carrier?: THREE.Object3D;
  from: THREE.Vector3;
  t: number;
  span: number;
  size: number;
  spin: THREE.Vector3;
  side: number;
}

/** Les bouts de métal arrachés au sable, qui sautent du tambour jusqu'au broyeur. */
export class Chunks {
  readonly mesh: THREE.InstancedMesh;
  private live: Chunk[] = [];
  private dummy = new THREE.Object3D();
  private start = new THREE.Vector3();
  private lateral = new THREE.Vector3();

  constructor(private most = 60) {
    this.mesh = new THREE.InstancedMesh(scrap(), grit, most);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  toss(from: THREE.Vector3, size: number, carrier?: THREE.Object3D) {
    if (this.live.length >= this.most) return;
    // Le métal trié quitte le convoyeur avec la vitesse de la caisse.
    // Les prises de l'aimant, elles, partent d'un point fixe du désert.
    const origin = from.clone();
    carrier?.worldToLocal(origin);
    const span = carrier ? 0.32 + Math.random() * 0.16 : 0.7 + Math.random() * 0.45;
    this.live.push({ from: origin, carrier, t: 0, span, size: size * (0.5 + Math.random() * 0.8), spin: new THREE.Vector3(Math.random() * 9, Math.random() * 6, Math.random() * 9), side: Math.random() - 0.5 });
  }

  /** `mouth` : entrée du broyeur dans le monde ; `land` reçoit chaque arrivée. */
  update(dt: number, mouth: THREE.Vector3, u: number, land: (at: THREE.Vector3) => void) {
    const { dummy, start, lateral } = this;
    this.live = this.live.filter((c) => {
      c.t += dt / c.span;
      if (c.t < 1) return true;
      land(mouth);
      return false;
    });
    this.live.forEach((c, i) => {
      start.copy(c.from);
      if (c.carrier) start.applyMatrix4(c.carrier.matrixWorld);
      dummy.position.lerpVectors(start, mouth, c.t);
      const arc = 4 * c.t * (1 - c.t) * u;
      dummy.position.y += arc * (c.carrier ? 2.8 * c.span ** 2 : 1.1 + Math.abs(c.side));
      lateral.set(mouth.z - start.z, 0, start.x - mouth.x);
      dummy.position.addScaledVector(lateral, c.side * arc * (c.carrier ? 0.32 : 1) / Math.max(u, lateral.length()));
      dummy.rotation.set(c.spin.x * c.t, c.spin.y * c.t, c.spin.z * c.t);
      const k = c.size * (1 - THREE.MathUtils.smoothstep(c.t, 0.81, 1));
      dummy.scale.set(k, k * (0.8 + c.side), k * (0.9 - c.side));
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    });
    this.mesh.count = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export const scatterAcross = (sifter: Sifter, yaw: number, out: THREE.Vector3) => {
  const side = wobble(Math.random) * sifter.width * 0.45;
  out.set(sifter.contact.x + Math.cos(yaw) * side, 0, sifter.contact.z - Math.sin(yaw) * side);
  return out.setY(heightAt(out.x, out.z) + sifter.radius * 0.3);
};
