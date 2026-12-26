import * as THREE from 'three';

/**
 * Le mouvement des morceaux. Tout se calcule à partir de l'heure commune : on peut arriver en retard, sauter des images
 * ou rejouer une chute entière, chaque morceau est au même endroit chez tout le monde.
 */
export interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** Écrasement en hauteur, 1 : intact. */
  s: number;
}
export const pose = (): Pose => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 1 });
export const copy = (to: Pose, from: Pose) => {
  to.p.copy(from.p);
  to.q.copy(from.q);
  to.s = from.s;
  return to;
};

export type Act =
  /** Chute libre jusqu'à sa place dans les gravats. */
  | { kind: 'drop'; t0: number; long: number; from: Pose; to: Pose; vy: number; g: number; heavy: number; landed: boolean }
  /** Il pend à ses fers et grince. */
  | { kind: 'hang'; t0: number; from: Pose; pivot: THREE.Vector3; axis: THREE.Vector3; angle: number; warn: number }
  /** Broyé sur place par le bas. */
  | { kind: 'crush'; t0: number; long: number; from: Pose; to: Pose };

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const turn = new THREE.Quaternion();

/** Tourne une pose autour d'un point. */
export function swing(o: Pose, pivot: THREE.Vector3, axis: THREE.Vector3, angle: number) {
  turn.setFromAxisAngle(axis, angle);
  o.p.sub(pivot).applyQuaternion(turn).add(pivot);
  o.q.premultiply(turn);
  return o;
}

/** Durée d'une chute de `high` mètres, lancée vers le haut à `vy`. */
export const fallTime = (high: number, vy: number, g: number) => (high <= 0.05 && vy <= 0 ? 0.3 : (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * high))) / g);

/** Angle d'arrêt d'un mât autour de son pied. Le point de contact se déplace sur la pente en basculant. */
export function groundAngle(foot: THREE.Vector3, high: THREE.Vector3, axis: THREE.Vector3, ground: (x: number, z: number) => number, clearance: number) {
  let lo = 0, hi = Math.PI;
  const p = new THREE.Vector3();
  for (let i = 0; i < 15; i++) {
    const angle = (lo + hi) / 2;
    p.copy(high).applyAxisAngle(axis, angle).add(foot);
    if (p.y > ground(p.x, p.z) + clearance) lo = angle;
    else hi = angle;
  }
  return (lo + hi) / 2;
}

export function play(act: Act, t: number, out: Pose): Pose {
  const age = Math.max(0, t - act.t0);
  if (act.kind === 'hang') {
    copy(out, act.from);
    // D'un coup, puis un deuxième cran, et entre les deux ça tremble.
    const k = smooth(age / 0.4) * 0.62 + smooth((age - act.warn * 0.55) / 0.3) * 0.38;
    const shiver = Math.sin(age * 31) * Math.exp(-((age * 3) % (act.warn * 1.6))) * 0.012;
    return swing(out, act.pivot, act.axis, act.angle * k + shiver);
  }
  const k = Math.min(1, age / act.long);
  const { from, to } = act;
  if (act.kind === 'crush') {
    const e = smooth(k);
    out.p.lerpVectors(from.p, to.p, e);
    out.q.slerpQuaternions(from.q, to.q, e);
    out.s = from.s + (to.s - from.s) * e;
    return out;
  }
  out.p.lerpVectors(from.p, to.p, k);
  out.p.y = k < 1 ? Math.max(Math.min(from.p.y, to.p.y), from.p.y + act.vy * age - (act.g * age * age) / 2) : to.p.y;
  // Le morceau finit de se coucher en touchant le sol, jamais avant.
  const settle = Math.min(1, age / (act.long + 0.22));
  out.q.slerpQuaternions(from.q, to.q, settle ** 1.5);
  out.s = from.s + (to.s - from.s) * smooth((age - act.long * 0.86) / 0.4);
  const after = age - act.long;
  // Un petit rebond : c'est lourd.
  if (after > 0 && after < 0.5) out.p.y += act.heavy * Math.sin((after / 0.5) * Math.PI) * (1 - after / 0.5);
  return out;
}

/** Fini de bouger ? */
export const still = (act: Act, t: number) => act.kind !== 'hang' && t > act.t0 + act.long + 0.6;

const m = new THREE.Matrix4();
const scale = new THREE.Vector3();
/** Range une pose dans la matrice d'un morceau ; `mid` : son centre dans le bâtiment intact. */
export function write(out: Float32Array, at: number, o: Pose, mid: THREE.Vector3, crack: number, loose: number) {
  m.compose(o.p, o.q, scale.set(1, o.s, 1));
  const e = m.elements;
  const { x, y, z } = mid;
  for (let i = 0; i < 12; i++) out[at + i] = e[i];
  out[at + 12] = e[12] - (e[0] * x + e[4] * y + e[8] * z);
  out[at + 13] = e[13] - (e[1] * x + e[5] * y + e[9] * z);
  out[at + 14] = e[14] - (e[2] * x + e[6] * y + e[10] * z);
  // Quatrième ligne : inutile à la géométrie, lue par la matière.
  out[at + 3] = crack;
  out[at + 7] = loose;
  out[at + 11] = 0;
  out[at + 15] = 1;
}

/** Des os posés à la main : three ne recalcule rien. */
export class Bones extends THREE.Skeleton {
  constructor(count: number) {
    super(Array.from({ length: count }, () => new THREE.Bone()));
  }
  override update() {}
  touched() {
    if (this.boneTexture) this.boneTexture.needsUpdate = true;
  }
}
