import * as THREE from 'three';
import { BONES, PARTS, TALL, TIP, type Tool } from './body';
import { needsStep } from './gait';

// Le squelette d'un homme : on lui dit où il est, ce qu'il regarde et ce que font ses mains, il en tire la place de chaque morceau.
// Les pieds se posent et ne glissent jamais : c'est le corps qui passe au-dessus. Genoux et coudes se plient tout seuls.

const { hip: HIP, hipX, thigh: THIGH, shin: SHIN, ankle: ANKLE, waist: WAIST, shoulder: SHOULDER, shoulderX, neck: NECK, arm: ARM, forearm: FORE, grip: GRIP } = BONES;
const LEG = (THIGH + SHIN) * 0.992;
const REACH = (ARM + FORE) * 0.985;

/** Trouve un appui réel près de ce qu'on demande ; `false` : rien à cet endroit. Peut changer `p` et `q`. */
export type Place = (foot: 0 | 1, p: THREE.Vector3, q: THREE.Quaternion, yaw: number) => boolean;

/** `sol` : sur ses pieds. `barreaux` : à l'échelle. `paroi` : pendu, les pieds contre la tôle. `vide` : pendu, jambes ballantes. */
export type Footwork = 'sol' | 'barreaux' | 'paroi' | 'vide';

interface Foot {
  /** Sous la cheville, à la semelle. */
  p: THREE.Vector3;
  q: THREE.Quaternion;
  fp: THREE.Vector3;
  fq: THREE.Quaternion;
  tp: THREE.Vector3;
  tq: THREE.Quaternion;
  /** 0 : il se lève. 1 : il est posé. */
  t: number;
  long: number;
  lift: number;
  /** Il ne porte plus rien : à reposer au plus vite. */
  lost: boolean;
}

interface Hand {
  /** Creux du poing. */
  p: THREE.Vector3;
  q: THREE.Quaternion;
  /** Ce qu'il doit tenir, s'il tient quelque chose. */
  tp: THREE.Vector3;
  tq: THREE.Quaternion;
  /** Ce qu'il fait ; quand ça change, on fond l'ancienne pose dans la nouvelle. */
  key: string;
  held: boolean;
  dp: THREE.Vector3;
  dq: THREE.Quaternion;
  fade: number;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const I = new THREE.Quaternion();
const [a, b, c, d, e, mid, fwd, left, pole, hipL, tmp] = Array.from({ length: 11 }, () => new THREE.Vector3());
const [q1, q2, q3, base, qp, qt, qh] = Array.from({ length: 7 }, () => new THREE.Quaternion());
const m1 = new THREE.Matrix4();
const unit = new THREE.Vector3();
const smooth = (t: number) => t * t * (3 - 2 * t);
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

const foot = (): Foot => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), fp: new THREE.Vector3(), fq: new THREE.Quaternion(), tp: new THREE.Vector3(), tq: new THREE.Quaternion(), t: 1, long: 0.3, lift: 0.08, lost: false });
const hand = (): Hand => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), tp: new THREE.Vector3(), tq: new THREE.Quaternion(), key: '', held: false, dp: new THREE.Vector3(), dq: new THREE.Quaternion(), fade: 0 });

export class Figure {
  /** Une matrice par morceau, dans l'ordre de `PARTS`, dans le repère où l'on donne `pos`. */
  readonly mats = PARTS.map(() => new THREE.Matrix4());
  /** Sous le bassin : à la semelle quand il est debout, au bassin même quand il est pendu. */
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  /** Distance encore libre devant le bassin, jusqu'au coin ou à un autre homme. */
  runway = Infinity;
  /** Le vrai haut, vu du pont. */
  readonly up = new THREE.Vector3(0, 1, 0);
  /** Ce que lui font les secousses : il penche à l'opposé. */
  readonly sway = new THREE.Vector3();
  footwork: Footwork = 'sol';
  place: Place = () => true;
  // Ce qu'on lui demande ; il y va en douceur.
  crouch = 0;
  kneel = 0;
  lean = 0;
  twist = 0;
  /** Écart des pieds, 1 : normal. */
  stance = 1;
  /** Bras écartés, prêt à se rattraper. */
  guard = 0;
  /** Il s'essuie les mains. */
  wipe = 0;
  /** Ce qu'il regarde, ou `null` : devant lui. */
  look: THREE.Vector3 | null = null;
  glance = 0;
  /** Les deux pieds se reposent d'un coup : il sort d'un trou, il atterrit. */
  hasty = false;
  readonly feet = [foot(), foot()] as const;
  /** Gauche, droite. */
  readonly hands = [hand(), hand()] as const;
  tool: Tool | null = null;
  /** 1 : outil en main. 0 : à la ceinture. */
  held = 0;
  /** Bout de l'outil, dans le repère du pont. */
  readonly tip = new THREE.Vector3();
  /** Où est vraiment sa tête. */
  readonly eyes = new THREE.Vector3();

  private now = { crouch: 0, kneel: 0, lean: 0, twist: 0, stance: 1, guard: 0, wipe: 0, hx: 0, hy: 0, weight: 0, hip: HIP as number, swing: 0 };
  private pelvis = new THREE.Vector3();
  private slip = new THREE.Vector3();
  private reach = new THREE.Vector3();
  private rest = 0;
  private time = Math.random() * 10;
  private torso = new THREE.Quaternion();
  private chest = new THREE.Vector3();
  private fresh = true;
  private last: Footwork = 'sol';

  /** `s` : échelle, pour un modèle de 1,80 m. */
  constructor(public s: number) {}
  static of(tall: number) {
    return new Figure(tall / TALL);
  }

  /** Le pose d'un coup, debout ici. */
  put(p: THREE.Vector3, yaw: number) {
    this.pos.copy(p);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.runway = Infinity;
    this.fresh = true;
    this.slip.set(0, 0, 0);
    this.reach.set(0, 0, 0);
    for (const f of this.feet) f.t = 1;
  }

  /** Vrai quand un pied est en l'air. */
  get stepping() {
    return this.feet[0].t < 1 || this.feet[1].t < 1;
  }

  /** La main `side` tient ce point : `y` est le dos du poing, `z` l'axe du manche. */
  grab(side: 0 | 1, key: string, p: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3) {
    const h = this.hands[side];
    frame(y, z, h.tq);
    h.tp.copy(p);
    this.key(h, key, true);
  }
  private seat(side: 0 | 1, key: string, p: THREE.Vector3, q: THREE.Quaternion) {
    const h = this.hands[side];
    h.tq.copy(q);
    h.tp.copy(p);
    this.key(h, key, true);
  }
  free(side: 0 | 1) {
    this.key(this.hands[side], '', false);
  }
  private key(h: Hand, key: string, held: boolean) {
    h.held = held;
    if (h.key === key) return;
    h.key = key;
    h.fade = -1;
  }

  /**
   * Le geste du métier : l'outil touche `at`, sur une tôle de normale `n`. `t` avance avec le temps.
   * Rend 1 à l'instant du choc ou tant que ça brûle, sinon 0.
   */
  labour(tool: Tool, at: THREE.Vector3, n: THREE.Vector3, t: number, dt: number) {
    const { s } = this;
    fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    left.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const flat = n.y > 0.7;
    // Le manche monte le long du mur, ou file devant lui au sol.
    a.copy(flat ? fwd : Y).addScaledVector(left, tool === 'cle' ? 0 : flat ? 0.25 : 0.35);
    let bend = 0, off = 0, contact = 0, slide = 0;
    if (tool === 'marteau') {
      const u = (t / 0.82) % 1;
      const was = ((t - dt) / 0.82) % 1;
      // Il lève, il marque un temps, il cogne, il laisse rebondir.
      const k = u < 0.5 ? smooth(u / 0.5) : u < 0.6 ? 1 : u < 0.7 ? 1 - ((u - 0.6) / 0.1) ** 2 : 0.09 * Math.sin(Math.min(1, (u - 0.7) / 0.2) * Math.PI);
      if (was < 0.7 && u >= 0.7) contact = 1;
      bend = -1.25 * k;
      off = 0.13 * k;
      slide = 0.05 * k;
    } else if (tool === 'cle') {
      const u = (t / 1.5) % 1;
      const pull = u < 0.6 ? smooth(u / 0.6) : 1 - smooth((u - 0.6) / 0.4);
      const angle = 0.5 + pull * 0.75;
      a.copy(flat ? fwd : Y).multiplyScalar(Math.cos(angle)).addScaledVector(left, Math.sin(angle));
      off = u < 0.6 ? 0 : 0.03 * Math.sin(((u - 0.6) / 0.4) * Math.PI);
      contact = u < 0.6 ? 1 : 0;
      this.twist = 0.18 - pull * 0.3;
    } else if (tool === 'chalumeau') {
      bend = -0.45 + Math.sin(t * 2.1) * 0.04;
      off = 0.03;
      contact = 1;
    } else if (tool === 'burette') {
      const u = (t / 1.3) % 1;
      bend = 0.12 + 0.16 * Math.sin(Math.min(1, u * 1.6) * Math.PI);
      off = 0.025;
      contact = u < 0.6 ? 1 : 0;
    } else {
      // Pelle : il pousse, il lève, il jette de côté, il revient.
      const u = (t / 2.2) % 1;
      const push = smooth(Math.min(1, u / 0.25)), lift = u < 0.25 ? 0 : u < 0.6 ? smooth((u - 0.25) / 0.35) : 1 - smooth((u - 0.6) / 0.4);
      a.copy(fwd).multiplyScalar(0.62).addScaledVector(Y, -0.78 + lift * 0.5).addScaledVector(left, lift * 0.55);
      this.twist = lift * 0.5;
      off = lift * 0.42;
      slide = -0.2 + push * 0.2 - lift * 0.1;
      contact = u > 0.52 && u < 0.62 ? 1 : 0;
    }
    if (tool === 'pelle') frame(tmp.copy(Y).multiplyScalar(0.62).add(fwd), a, qh, true);
    else frame(n, a, qh);
    if (bend) qh.multiply(q1.setFromAxisAngle(X, bend));
    b.fromArray(TIP[tool]).multiplyScalar(s).applyQuaternion(qh);
    c.copy(at).addScaledVector(n, off * s).sub(b);
    b.set(0, 0, 1).applyQuaternion(qh);
    c.addScaledVector(b, slide * s);
    this.seat(1, `outil-${tool}`, c, qh);
    // La main gauche aide, ou garde l'équilibre.
    const help = tool === 'cle' ? -0.115 : tool === 'pelle' ? 0.42 : tool === 'chalumeau' ? 0.115 : 0;
    if (help) this.seat(0, `aide-${tool}`, d.copy(c).addScaledVector(b, help * s), qh);
    else if (this.kneel > 0.5) {
      // Posée sur le genou levé.
      this.mats[9].decompose(d, q1, e);
      this.seat(0, 'genou', d.set(0.01, -0.37, 0.14).applyMatrix4(this.mats[9]), frame(tmp.copy(fwd).multiplyScalar(-0.6).add(Y), left, q2));
    } else this.free(0);
    return contact;
  }

  // ------------------------------------------------------------ Les pieds

  private walk(dt: number) {
    const { s, feet, now, footwork } = this;
    const speed = Math.hypot(this.vel.x, this.vel.z);
    const air = footwork === 'vide';
    // Au départ les deux pieds sont au même niveau. Un premier demi-pas
    // évite que les deux jambes ne soient déjà tendues avant le premier appui.
    const behind = (f: Foot) => (this.pos.x - f.p.x) * this.vel.x + (this.pos.z - f.p.z) * this.vel.z;
    const start = speed > 0.06 * s && Math.min(behind(feet[0]), behind(feet[1])) > 0.02 * s * speed;
    if (this.last !== footwork) for (const f of feet) f.lost = true;
    // Il retombe : les deux pieds se posent ensemble.
    const drop = this.hasty || (this.last === 'vide' && footwork === 'sol');
    this.hasty = false;
    for (const i of [0, 1] as const) {
      const f = feet[i], other = feet[1 - i];
      const e = i ? -1 : 1;
      if (air) {
        // Jambes ballantes, genoux un peu pliés.
        const late = Math.sin(this.time * 1.7 + i) * 0.04;
        a.copy(this.pelvis).addScaledVector(left, e * 0.12 * s).addScaledVector(fwd, (0.14 + i * 0.12 + late) * s).addScaledVector(this.up, -(0.69 - i * 0.1) * s);
        q1.setFromAxisAngle(Y, this.yaw).multiply(q2.setFromAxisAngle(X, 0.5));
        const k = 1 - Math.exp(-dt * 9);
        f.p.lerp(a, k);
        f.q.slerp(q1, k);
        f.t = 1;
        continue;
      }
      if (f.t < 1 && !drop && this.last === footwork) {
        // Le pied vole vers son appui, talon d'abord levé, pointe relevée à la fin.
        f.t = Math.min(1, f.t + dt / f.long);
        const u = smooth(f.t);
        f.p.lerpVectors(f.fp, f.tp, u);
        const arc = Math.sin(Math.PI * Math.min(1, f.t * 1.04));
        if (footwork === 'sol') {
          const pitch = Math.sin(f.t * Math.PI * 2) * 0.34 * Math.min(1, speed / s + 0.2);
          // Garder la pointe au-dessus du pont quand le talon décolle.
          const clearance = (pitch > 0 ? 0.207 : -0.086) * Math.sin(pitch) * s;
          f.p.addScaledVector(this.up, Math.max(f.lift * arc, clearance));
          f.q.slerpQuaternions(f.fq, f.tq, u).multiply(q2.setFromAxisAngle(X, pitch));
        } else {
          f.p.addScaledVector(fwd, -f.lift * arc);
          f.q.slerpQuaternions(f.fq, f.tq, u);
        }
        if (f.t === 1) {
          f.p.copy(f.tp);
          f.q.copy(f.tq);
        }
        continue;
      }
      if (other.t < 0.86 && !this.fresh && !drop) continue;
      // Où il voudrait être posé.
      let far: number;
      if (footwork === 'sol') {
        const wide = hipX * (0.98 + 0.75 * (now.stance - 1) + 0.25 * now.crouch);
        const kneeling = now.kneel;
        a.copy(this.pos).addScaledVector(left, e * wide * s);
        // À genoux : un pied devant, l'autre loin derrière.
        a.addScaledVector(fwd, (i ? -0.36 : 0.17) * this.kneel * s);
        a.addScaledVector(fwd, (i ? -0.07 : 0.07) * (now.stance - 1) * s);
        far = Math.hypot(a.x - f.p.x, a.z - f.p.z);
        const angle = Math.abs(turn(yawOf(f.q), this.yaw));
        const off = Math.abs(f.p.y - this.pos.y);
        const span = THREE.MathUtils.clamp(speed * 0.24, 0.05 * s, 0.34 * s);
        const step = needsStep(a.x - f.p.x, a.z - f.p.z, this.vel.x, this.vel.z, speed, span, s);
        if (!(start || step || angle > 0.5 || (speed < 0.05 * s && (far > 0.045 * s || off > 0.05 * s) && this.rest > 0.15)) && !this.fresh && !f.lost) continue;
        // C'est au pied le plus en retard.
        const dx = a.x - e * 2 * wide * s * left.x - other.p.x;
        const dz = a.z - e * 2 * wide * s * left.z - other.p.z;
        const lag = speed > 0.05 * s ? (dx * this.vel.x + dz * this.vel.z) / speed : Math.hypot(dx, dz);
        if (!kneeling && lag > far * 1.15 && !this.fresh && !f.lost && other.t === 1) continue;
        f.long = drop ? 0.13 : (start ? 0.5 : 1) * THREE.MathUtils.clamp((0.62 * s) / Math.max(speed, 0.01), 0.17, 0.34);
        const ahead = speed > 0.02 ? Math.min(this.runway, speed * f.long + span * 0.84) / speed : 0;
        b.copy(a).addScaledVector(this.vel, ahead);
        q1.setFromAxisAngle(Y, this.yaw + e * 0.12);
        f.lift = (0.045 + Math.min(0.08, speed / s * 0.05)) * s;
      } else {
        a.copy(this.pos);
        b.copy(a).addScaledVector(this.vel, 0.2);
        f.long = 0.3;
        f.lift = 0.09 * s;
        q1.setFromAxisAngle(Y, this.yaw);
      }
      if (!this.place(i, b, q1, this.yaw)) {
        // Rien là-bas : au plus près de sous le corps.
        b.copy(a);
        if (footwork !== 'sol' || !this.place(i, b, q1, this.yaw)) {
          // Sur un bord étroit, chercher sous la hanche avant de garder
          // l'ancien pied. À l'apparition, il n'y a pas d'ancien appui.
          b.lerp(this.pos, 0.55);
          if (!(footwork === 'sol' && this.place(i, b, q1, this.yaw)) && !this.fresh && !drop) continue;
        }
      }
      f.lost = false;
      if (footwork !== 'sol' && b.distanceTo(f.p) < 0.04 * s && !this.fresh) continue;
      if (this.kneel > 0.5 && i === 1 && footwork === 'sol') {
        // Le pied arrière tient sur la pointe : le talon se lève autour des orteils.
        q1.multiply(q2.setFromAxisAngle(X, 1.05));
        c.set(0, 0, 0.13 * s).applyQuaternion(q3.setFromAxisAngle(Y, this.yaw));
        b.add(c).sub(c.set(0, 0, 0.13 * s).applyQuaternion(q1));
      }
      f.lift += Math.max(0, b.y - f.p.y) * 0.45 * (footwork === 'sol' ? 1 : 0);
      if (this.fresh) {
        f.p.copy(b);
        f.q.copy(q1);
        f.t = 1;
        continue;
      }
      f.fp.copy(f.p);
      f.fq.copy(f.q);
      f.tp.copy(b);
      f.tq.copy(q1);
      f.t = 0;
    }
    this.rest = speed > 0.05 * s ? 0 : this.rest + dt;
  }

  // ------------------------------------------------------------ Le corps

  update(dt: number) {
    const { s, now, feet, hands, mats, up } = this;
    this.time += dt;
    const { time } = this;
    fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    left.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const ease = (k: 'crouch' | 'kneel' | 'lean' | 'twist' | 'stance' | 'guard' | 'wipe', rate: number) => {
      now[k] += (this[k] - now[k]) * (this.fresh ? 1 : 1 - Math.exp(-dt * rate));
    };
    ease('crouch', 7), ease('kneel', 6), ease('lean', 6), ease('twist', 7), ease('stance', 8), ease('guard', 7), ease('wipe', 6);
    const ground = this.footwork === 'sol';
    if (this.fresh) this.pelvis.copy(this.pos).addScaledVector(up, HIP * s);
    this.walk(dt);
    fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    left.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    // Le poids passe d'une jambe à l'autre.
    const bear = feet[0].t < 1 ? -1 : feet[1].t < 1 ? 1 : Math.sin(time * 0.45) * 0.65;
    now.weight += (bear - now.weight) * (1 - Math.exp(-dt * (this.stepping ? 9 : 2.2)));
    const gap = (feet[0].p.x - feet[1].p.x) * fwd.x + (feet[0].p.z - feet[1].p.z) * fwd.z;
    now.swing += (THREE.MathUtils.clamp(gap / (0.7 * s), -1, 1) * (1 - now.kneel) - now.swing) * (1 - Math.exp(-dt * 14));
    const speed = Math.hypot(this.vel.x, this.vel.z) / s;

    // Bassin.
    const tall = this.footwork === 'sol' ? THREE.MathUtils.lerp(HIP - 0.012 - Math.min(0.05, speed * 0.016), 0.56, now.crouch) : this.footwork === 'barreaux' ? 0.75 : 0;
    now.hip = THREE.MathUtils.lerp(tall, 0.47, ground ? now.kneel : 0);
    a.copy(this.pos).addScaledVector(up, now.hip * s);
    if (this.last !== this.footwork && !this.fresh) this.slip.copy(this.pelvis).sub(a);
    this.last = this.footwork;
    this.slip.multiplyScalar(Math.exp(-dt * 5));
    // Pour atteindre, il avance un peu le bassin et se penche du reste.
    a.add(this.slip).addScaledVector(this.reach, 0.5);
    if (ground) a.addScaledVector(left, now.weight * 0.032 * s * (1 - now.kneel)).addScaledVector(this.sway, -1).addScaledVector(up, Math.sin(time * 1.6) * 0.004 * s);
    if (ground && now.kneel > 0.02) a.addScaledVector(fwd, -0.03 * now.kneel * s);
    this.pelvis.copy(a);

    // Le tronc suit la vraie verticale, penche où il faut, et se tord à l'inverse du bassin.
    base.setFromUnitVectors(Y, up).multiply(q1.setFromAxisAngle(Y, this.yaw));
    const brake = (this.sway.x * fwd.x + this.sway.z * fwd.z) / s, side = (this.sway.x * left.x + this.sway.z * left.z) / s;
    const lean = now.lean + Math.min(0.16, speed * 0.055) - brake * 1.6 + now.kneel * 0.08 + ((this.reach.x * fwd.x + this.reach.z * fwd.z) / s) * 1.15;
    const roll = now.weight * 0.035 + side * 1.6;
    qp.copy(base).multiply(q1.setFromAxisAngle(Y, -now.swing * 0.2 + now.twist * 0.3)).multiply(q1.setFromAxisAngle(X, lean * 0.4)).multiply(q1.setFromAxisAngle(Z, roll * 0.5));
    // Un pied trop loin tire le bassin.
    if (this.footwork !== 'vide') for (let pass = 0; pass < 3; pass++) for (const i of [0, 1] as const) {
      hipL.set((i ? -1 : 1) * hipX * s, 0, 0).applyQuaternion(qp).add(this.pelvis);
      b.set(0, ANKLE * s, 0).applyQuaternion(feet[i].q).add(feet[i].p).sub(hipL);
      const over = b.length() - LEG * s;
      if (over > 0) this.pelvis.addScaledVector(b.normalize(), over);
    }
    qt.copy(base).multiply(q1.setFromAxisAngle(Y, now.swing * 0.26 + now.twist)).multiply(q1.setFromAxisAngle(X, lean)).multiply(q1.setFromAxisAngle(Z, -roll * 0.6));
    this.torso.copy(qt);
    this.set(0, this.pelvis, qp);
    this.chest.set(0, WAIST * s, 0).applyQuaternion(qp).add(this.pelvis);
    this.set(1, this.chest, qt);

    // La tête regarde.
    a.set(0, NECK * s, 0.008 * s).applyQuaternion(qt).add(this.chest);
    this.eyes.copy(a);
    let [hy, hx] = [this.glance, now.lean * -0.5];
    if (this.look) {
      b.copy(this.look).sub(a);
      b.y -= 0.12 * s;
      b.applyQuaternion(q1.copy(qt).invert());
      hy = THREE.MathUtils.clamp(Math.atan2(b.x, b.z), -1.15, 1.15);
      hx = THREE.MathUtils.clamp(-Math.atan2(b.y, Math.hypot(b.x, b.z)), -0.7, 0.75);
    }
    const k = 1 - Math.exp(-dt * 6);
    now.hy += (hy - now.hy) * k;
    now.hx += (hx - now.hx) * k;
    this.set(2, a, q1.copy(qt).multiply(q2.setFromAxisAngle(Y, now.hy)).multiply(q2.setFromAxisAngle(X, now.hx)));

    // Jambes.
    for (const i of [0, 1] as const) {
      const f = feet[i];
      hipL.set((i ? -1 : 1) * hipX * s, 0, 0).applyQuaternion(qp).add(this.pelvis);
      b.set(0, ANKLE * s, 0).applyQuaternion(f.q).add(f.p);
      pole.set(0, 0, 1).applyQuaternion(qp).multiplyScalar(1.2);
      if (ground) pole.add(c.set(0, 0, 1).applyQuaternion(q1.setFromAxisAngle(Y, yawOf(f.q))));
      else pole.addScaledVector(up, 0.7).addScaledVector(left, i ? -0.25 : 0.25);
      bones(hipL, b, pole, THIGH * s, SHIN * s, mid);
      // Le genou ne rentre pas dans la tôle.
      if (ground) mid.y = Math.max(mid.y, Math.min(this.pos.y, f.p.y) + 0.085 * s);
      this.limb(9 + i, hipL, mid, pole, 1);
      this.limb(11 + i, mid, b, pole, 1);
      this.set(13 + i, b, f.q);
    }

    // Bras.
    const pull = d.set(0, 0, 0);
    for (const i of [0, 1] as const) {
      const h = hands[i], e = i ? -1 : 1;
      if (!h.held) this.dangle(h, i, e, speed);
      else if (h.fade < 0) this.catch(h);
      if (h.fade > 0) {
        h.fade = Math.max(0, h.fade - dt / 0.36);
        const w = smooth(h.fade);
        // L'écart est gardé dans le repère de l'homme : il ne traîne pas derrière lui.
        q1.setFromAxisAngle(Y, this.yaw);
        h.p.copy(h.dp).multiplyScalar(w).applyQuaternion(q1).add(h.tp);
        h.q.slerpQuaternions(I, h.dq, w).multiply(h.tq);
      } else {
        h.p.copy(h.tp);
        h.q.copy(h.tq);
      }
      tmp.set(e * shoulderX * s, SHOULDER * s, 0).applyQuaternion(qt).add(this.chest);
      b.set(0, GRIP * s, 0).applyQuaternion(h.q).add(h.p);
      if (h.held) {
        c.copy(b).sub(tmp);
        const over = c.length() - REACH * s;
        if (over > 0) pull.addScaledVector(c.normalize(), over);
        else if (over < -0.06 * s) pull.addScaledVector(this.reach, -0.04);
      }
      // Coude en bas, en arrière, un peu dehors.
      pole.set(e * 0.5, -1, -0.55).applyQuaternion(qt);
      if (h.held) pole.addScaledVector(c.set(0, 1, 0).applyQuaternion(h.q), 0.5);
      bones(tmp, b, pole, ARM * s, FORE * s, mid);
      this.limb(3 + i, tmp, mid, pole, -1);
      c.set(0, 0, 1).applyQuaternion(h.q);
      this.limb(5 + i, mid, b, c, 1);
      this.set(7 + i, b, h.q);
    }
    if (hands[0].held || hands[1].held) this.reach.addScaledVector(pull, Math.min(1, dt * 10)).clampLength(0, 0.36 * s);
    else this.reach.multiplyScalar(Math.exp(-dt * 6));

    // L'outil : dans le poing, ou pendu dans le dos.
    const h = hands[1];
    if (this.tool) {
      a.set(-0.02, -0.03, -0.17).multiplyScalar(s);
      if (this.tool === 'cle' || this.tool === 'pelle') a.set(0.1, 0.4, -0.31).multiplyScalar(s).applyQuaternion(qt).add(this.chest);
      else a.set(-0.24, 0.06, -0.06).multiplyScalar(s).applyQuaternion(qp).add(this.pelvis);
      const long = this.tool === 'cle' || this.tool === 'pelle';
      q1.copy(long ? qt : qp).multiply(long ? BACK : BELT);
      const w = smooth(this.held);
      a.lerp(h.p, w);
      q1.slerp(h.q, w);
      this.set(15, a, q1);
      this.tip.fromArray(TIP[this.tool]).applyMatrix4(mats[15]);
    }
    this.fresh = false;
  }

  /** La main libre pend, balance avec le pas, se lève si ça secoue. */
  private dangle(h: Hand, i: 0 | 1, e: number, speed: number) {
    const { s, now, time } = this;
    const go = Math.min(1, speed / 1.1);
    const swing = now.swing * -e * (0.55 + go * 0.35);
    const carry = i === 1 && this.held > 0.5 && this.tool;
    // Un bras plié, au repos comme à la course.
    const bent = 0.3 + go * 0.35 + (carry ? 0.35 : 0) + now.crouch * 0.5 + now.guard * 0.55;
    const shoulder = swing - 0.08 + now.guard * 0.25 + (carry ? -0.12 : 0) + Math.sin(time * 1.6) * 0.015;
    const wide = 0.16 + now.guard * 0.7 + (carry ? 0.05 : 0);
    // Angles d'épaule et de coude, comptés depuis la verticale vers l'avant.
    const f = shoulder + bent;
    c.set(e * (shoulderX + Math.sin(wide) * (ARM + FORE * 0.8)), SHOULDER - Math.cos(shoulder) * ARM * Math.cos(wide) - Math.cos(f) * (FORE + GRIP) * Math.cos(wide), Math.sin(shoulder) * ARM + Math.sin(f) * (FORE + GRIP));
    q2.setFromAxisAngle(X, -f + (carry ? 0.25 : 0)).premultiply(q1.setFromAxisAngle(Z, e * wide * 0.8));
    if (now.wipe > 0.01) {
      // Les deux mains frottent un chiffon devant la ceinture.
      const rub = Math.sin(time * 6 + i * Math.PI) * 0.025;
      b.set(e * 0.045 + rub, 0.14 + rub * 0.5, 0.33 + e * 0.012);
      c.lerp(b, now.wipe);
      q2.slerp(frame(tmp.set(e * 0.75, 0.15, -0.65), unit.set(0, 1, 0.25), q3), now.wipe);
    }
    h.tp.copy(c).multiplyScalar(s).applyQuaternion(this.torso).add(this.chest);
    h.tq.copy(this.torso).multiply(q2);
    if (h.fade < 0) this.catch(h);
  }

  /** On change de geste : retient l'écart avec ce que faisait la main, pour le fondre. */
  private catch(h: Hand) {
    if (this.fresh) {
      h.fade = 0;
      return;
    }
    h.dp.copy(h.p).sub(h.tp).applyQuaternion(q1.setFromAxisAngle(Y, -this.yaw));
    h.dq.copy(h.q).multiply(q1.copy(h.tq).invert());
    if (h.dq.w < 0) h.dq.set(-h.dq.x, -h.dq.y, -h.dq.z, -h.dq.w);
    h.fade = 1;
  }

  private set(part: number, p: THREE.Vector3, q: THREE.Quaternion) {
    this.mats[part].compose(p, q, unit.setScalar(this.s));
  }

  /** Un os de `from` vers `to` ; sa face avant suit `front`. */
  private limb(part: number, from: THREE.Vector3, to: THREE.Vector3, front: THREE.Vector3, way: number) {
    const y = e.copy(from).sub(to).normalize();
    const z = unit.copy(front).multiplyScalar(way).addScaledVector(y, -front.dot(y) * way);
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1);
    z.normalize();
    const x = tmp2.crossVectors(y, z);
    m1.makeBasis(x, y, z);
    this.mats[part].copy(m1).scale(tmp3.setScalar(this.s)).setPosition(from);
  }
}
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
/** Pendu à la ceinture, tête en bas ; en travers du dos. */
const BELT = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2 + 0.15, 0, 0));
const BACK = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0.5, 0, 'YXZ')).premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.55));

/** Repère droit : y donné, z au plus près de ce qu'on demande (ou l'inverse). */
export function frame(y: THREE.Vector3, z: THREE.Vector3, out: THREE.Quaternion, along = false) {
  const [ny, nz] = [fy.copy(y), fz.copy(z)];
  if (along) {
    nz.normalize();
    ny.addScaledVector(nz, -ny.dot(nz)).normalize();
  } else {
    ny.normalize();
    nz.addScaledVector(ny, -nz.dot(ny));
    if (nz.lengthSq() < 1e-6) nz.set(ny.y, ny.z, ny.x).addScaledVector(ny, -(ny.y * ny.x + ny.z * ny.y + ny.x * ny.z));
    nz.normalize();
  }
  return out.setFromRotationMatrix(m1.makeBasis(fx.crossVectors(ny, nz), ny, nz));
}
const [fx, fy, fz] = Array.from({ length: 3 }, () => new THREE.Vector3());

/** Où se plie l'articulation, du côté de `pole` ; rapproche `to` si c'est trop loin. */
function bones(from: THREE.Vector3, to: THREE.Vector3, way: THREE.Vector3, l1: number, l2: number, out: THREE.Vector3) {
  const line = fx.copy(to).sub(from);
  const long = Math.max(1e-5, line.length());
  const most = (l1 + l2) * 0.998, least = Math.abs(l1 - l2) + (l1 + l2) * 0.16;
  const reach = THREE.MathUtils.clamp(long, least, most);
  line.divideScalar(long);
  to.copy(from).addScaledVector(line, reach);
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  way.addScaledVector(line, -way.dot(line));
  if (way.lengthSq() < 1e-8) way.set(line.y, line.z, line.x);
  way.normalize();
  out.copy(from).addScaledVector(line, along).addScaledVector(way, off);
}

export function yawOf(q: THREE.Quaternion) {
  return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
}
