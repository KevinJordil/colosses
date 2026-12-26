import * as THREE from 'three';
import type { Size } from '../evolution';
import { Bones, copy, fallTime, play, pose, swing, write, type Act, type Pose } from '../buildings/fall';
import { seeded, wobble } from '../random';
import { heightAt } from '../terrain';
import type { Cast } from './cast';

/** Secondes entre le cœur arraché et le sable refermé. Plus c'est grand, plus c'est lent. */
export const AGONY: Record<Size, number> = { 1: 10, 2: 14, 3: 19 };
const UP = new THREE.Vector3(0, 1, 0);
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const o = pose();
const v = new THREE.Vector3();
const e = new THREE.Matrix4();

interface Fall {
  t0: number;
  act: Extract<Act, { kind: 'drop' }> | null;
  /** Il pend un moment avant de lâcher. */
  hang: number;
  axis: THREE.Vector3;
  landed: boolean;
  burial: number;
  flat: number;
  seed: number;
}

/**
 * Le géant perd ses morceaux du haut vers le bas. Les longerons lâchent en dernier.
 * Tout se calcule d'après l'âge : on peut sauter des images ou arriver après. Rien que du décor, sans dégâts.
 */
export class Dying {
  readonly bones: Bones;
  private falls: Fall[];
  private way = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private pivot = new THREE.Vector3();
  readonly long: number;
  private age = -1;

  /** `group` : posé dans le monde, sans échelle. */
  constructor(private cast: Cast, private group: THREE.Group, private tall: number, private reach: number, size: Size, seed: number) {
    this.long = AGONY[size];
    const rng = seeded(seed);
    this.bones = new Bones(cast.bits.length);
    this.bones.computeBoneTexture();
    const a = rng() * 6.283;
    this.way.set(Math.sin(a), 0, Math.cos(a));
    this.axis.crossVectors(UP, this.way).normalize();
    this.pivot.copy(this.way).multiplyScalar(reach * 0.35);
    // Du haut vers le bas, et chacun son moment.
    const order = cast.bits.map((b, i) => ({ i, high: b.hi.y / tall, role: b.role })).filter((b) => b.role !== 'sol');
    this.falls = cast.bits.map((_, i) => ({ t0: Infinity, act: null, hang: 0, axis: new THREE.Vector3(), landed: false, burial: 0, flat: 1, seed: seed + i * 337 }));
    for (const { i, high, role } of order) {
      const f = this.falls[i];
      const [from, over] = role === 'toit' ? [0.1, 0.24] : role === 'plancher' ? [0.2, 0.22] : role === 'socle' ? [0.46, 0.18] : [0.28, 0.3];
      f.t0 = this.long * (from + over * (0.75 * (1 - Math.min(1, high)) + 0.25 * rng()));
      f.hang = role === 'plancher' ? 0.55 : 0.18 + rng() * 0.2;
      f.axis.set(wobble(rng), 0, wobble(rng)).normalize();
    }
  }

  /** Le corps entier : `strain` de 0 à 1 tant que le cœur tient encore, `age` en secondes après. */
  private body(age: number, strain: number, out: Pose) {
    const { long, tall } = this;
    out.p.set(0, 0, 0);
    out.q.identity();
    out.s = 1;
    const t = Math.max(0, age) / long;
    const k = age > 0 ? 1 : strain;
    // Il cède par à-coups : trois crans, puis il se couche doucement en s'enfonçant.
    const lean = 0.022 * k + 0.05 * smooth((t - 0.05) / 0.04) + 0.055 * smooth((t - 0.21) / 0.05) + 0.07 * smooth((t - 0.38) / 0.07) + 0.16 * smooth((t - 0.45) / 0.55);
    const live = age > 0 ? Math.max(0, 1 - t * 1.25) : strain;
    const time = age > 0 ? age : this.clock;
    const shiver = (Math.sin(time * 27) + Math.sin(time * 41 + 1)) * 0.0011 * live;
    swing(out, this.pivot, this.axis, lean + shiver);
    turn.setFromAxisAngle(this.way, shiver * 0.8);
    out.q.premultiply(turn);
    // Le piètement plie avant de rompre. Il ne s'enfonce que d'une fraction de sa hauteur.
    out.p.y -= this.sink(t) * tall * 0.16;
  }
  /** Part enfouie : ça commence lentement, ça se cale une fois, et ça part. */
  sink(t: number) {
    return 0.22 * smooth((t - 0.21) / 0.06) + 0.78 * smooth((t - 0.38) / 0.32);
  }
  private clock = 0;

  /** Plus rien ne bouge avant que le cœur parte : le géant tremble et sa lumière vacille. */
  suffer(strain: number, dt: number) {
    this.clock += dt;
    this.body(0, strain, o);
    const flicker = strain < 0.05 ? 1 : 1 - strain * (0.35 + 0.65 * Math.max(0, Math.sin(this.clock * 13) * Math.sin(this.clock * 7.3 + 2)));
    this.lay(o, flicker);
  }

  private lay(all: Pose, spark: number) {
    const out = this.bones.boneMatrices as Float32Array;
    this.cast.bits.forEach(({ mid }, i) => {
      write(out, i * 16, carry(all, mid, one), mid, 0, 0);
      out[i * 16 + 11] = 1 - spark;
    });
    this.bones.touched();
  }

  /** `land` : un morceau touche le sable, avec sa taille. */
  update(age: number, land: (at: THREE.Vector3, big: number) => void) {
    const { cast, group } = this;
    const out = this.bones.boneMatrices as Float32Array;
    this.body(age, 1, o);
    // La lumière s'étouffe en deux hoquets.
    const spark = Math.max(0, 1 - age / 1.6) * (0.4 + 0.6 * Math.abs(Math.sin(age * 9)));
    group.updateWorldMatrix(true, false);
    cast.bits.forEach(({ mid, half, role }, i) => {
      const f = this.falls[i];
      let compact = 1;
      if (role === 'sol') {
        one.p.copy(mid);
        one.q.identity();
        one.s = 1;
      } else if (age < f.t0) this.loosen(i, f, age, o, one);
      else {
        f.act ??= this.release(i, f, one);
        const { act } = f;
        play(act, age, one);
        const rest = age - act.t0 - act.long;
        if (rest > 0) {
          if (!f.landed) {
            f.landed = true;
            if (rest < 1) {
              v.copy(act.to.p).applyMatrix4(group.matrixWorld);
              land(v.setY(heightAt(v.x, v.z)), half.length());
            }
          }
          // Après le premier rebond, le poids tasse le sable sans effacer l'épave.
          one.p.y -= f.burial * smooth((rest - 0.12) / 1.05);
          compact -= (1 - f.flat) * smooth(rest / 0.58);
        }
      }
      const loose = smooth((age - f.t0) / 0.28);
      write(out, i * 16, one, mid, 0.65 * loose, loose);
      // La carcasse creuse s'affaisse sur le plan de l'impact. Le moyeu
      // reste à sa hauteur, même lorsque la pièce a tourné d'un quart de tour.
      if (compact < 1) {
        const start = i * 16;
        for (let k = 1; k <= 9; k += 4) out[start + k] *= compact;
        out[start + 13] = one.p.y + (out[start + 13] - one.p.y) * compact;
      }
      out[i * 16 + 11] = 1 - spark;
    });
    this.bones.touched();
    this.age = age;
  }

  /** Encore tenu, mais plus pour longtemps : il bascule autour de sa dernière attache. */
  private loosen(i: number, f: Fall, age: number, all: Pose, out: Pose) {
    const { mid, hi } = this.cast.bits[i];
    carry(all, mid, out);
    const k = smooth((age - f.t0 + f.hang) / f.hang);
    if (k > 0) swing(out, pin.set(mid.x, hi.y, mid.z).applyQuaternion(all.q).add(all.p), f.axis, k * 0.3);
    return out;
  }

  /** Il lâche : d'où, vers où, et couché comment. */
  private release(i: number, f: Fall, now: Pose): Fall['act'] & object {
    const { group, cast, way, reach } = this;
    // Même destination si plusieurs morceaux lâchent durant une seule image.
    const rng = seeded(f.seed);
    const { half } = cast.bits[i];
    const all = pose();
    this.body(f.t0, 1, all);
    const from = copy(pose(), this.loosen(i, f, f.t0, all, now));
    const to = pose();
    // Vers le dehors et du côté où ça penche, mais jamais plus loin que son propre pied.
    v.set(from.p.x, 0, from.p.z);
    const out = v.length() || 1;
    const push = 1 + rng() * 2.4;
    const g = 9.8;
    const long = fallTime(Math.max(0.5, from.p.y), 0, g);
    to.p.set(from.p.x + ((v.x / out) * push + way.x * 1.8) * long, 0, from.p.z + ((v.z / out) * push + way.z * 1.8) * long);
    const far = Math.hypot(to.p.x, to.p.z);
    if (far > reach) to.p.multiplyScalar(reach / far);
    // Poser la plus grande face à plat. Les pylônes basculent, les planchers glissent.
    const thin = half.y <= Math.min(half.x, half.z) ? UP : half.x < half.z ? v.set(1, 0, 0) : v.set(0, 0, 1);
    v.copy(thin).applyQuaternion(from.q);
    if (v.y < 0) v.negate();
    to.q.copy(from.q).premultiply(turn.setFromUnitVectors(v, UP));
    to.q.premultiply(turn.setFromAxisAngle(UP, wobble(rng) * 0.42));
    to.q.premultiply(turn.setFromAxisAngle(f.axis, wobble(rng) * 0.12));
    e.makeRotationFromQuaternion(to.q);
    const m = e.elements;
    const tallest = Math.abs(m[1]) * half.x + Math.abs(m[5]) * half.y + Math.abs(m[9]) * half.z;
    const world = v.copy(to.p).applyMatrix4(group.matrixWorld);
    world.y = heightAt(world.x, world.z);
    const surface = group.worldToLocal(world).y;
    to.p.y = surface + Math.min(0.45, tallest * 0.45);
    if (to.p.y > from.p.y) to.p.y = from.p.y - 0.1;
    const exposed = 1.25 + 0.034 * reach + 0.5 * rng();
    f.flat = Math.min(1, exposed / Math.max(0.01, tallest));
    f.burial = Math.min(0.6, tallest * 0.12);
    return { kind: 'drop', t0: f.t0, long: Math.max(0.35, fallTime(from.p.y - to.p.y, 0, g)), from, to, vy: 0, g, heavy: Math.min(0.5, 0.12 + half.length() * 0.03), landed: false };
  }

  get done() {
    return this.age >= this.long;
  }
  free() {
    this.bones.dispose();
  }
}
const one = pose();
const pin = new THREE.Vector3();
const turn = new THREE.Quaternion();
/** Où va un morceau que le corps porte encore. */
function carry(all: Pose, mid: THREE.Vector3, out: Pose) {
  out.p.copy(mid).applyQuaternion(all.q).add(all.p);
  out.q.copy(all.q);
  out.s = 1;
  return out;
}
