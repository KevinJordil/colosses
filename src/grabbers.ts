import * as THREE from 'three';
import { YELLOW } from './chassis';
import { aim } from './drives';
import type { DriveId } from './drives';
import { chainPath } from './grip';
import { Chain } from './heat';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from './machinery';
import { Batch, DARK, IRON, Occlusion, placed, riveted, type Mat, type V3 } from './parts';
import type { Plan } from './plans';
import { seeded } from './random';
import { Reach, wrap, type Boom, type Post, type Spot } from './reach';
import { heightAt } from './relief';
import { BURNT, CASTING, MINIUM, STEEL, TAR } from './relics';
import type { Skin } from './skin';

/** Ce qu'on demande au bras. Tout est en coordonnées du corps. */
export interface Task {
  /** Où la griffe mord la prise, là, maintenant. */
  pin: THREE.Vector3;
  /** Le grappin part ; la prise traîne au sol ; elle est en l'air, juste dessous. */
  phase: 'fly' | 'drag' | 'lift';
  /** Avancée de la phase, de 0 à 1. */
  t: number;
  /** Où la prise doit arriver au sol : direction et distance depuis le pied du bras. */
  spot: Spot;
}

/** Ce qui attrape une épave et l'amène au broyeur. */
export interface Grabber {
  readonly group: THREE.Group;
  /** Où il est planté : si la tôle bouge là, tout le groupe bouge avec. */
  readonly foot: THREE.Vector3;
  /** Rang du morceau de caisse où il est planté. */
  owner: number;
  readonly reach: Reach;
  /** De la prise au bout du bras, au plus court. */
  readonly hang: number;
  /** Le temps qu'il lui faut pour se tourner par là, en secondes. */
  swing(yaw: number): number;
  /** `up` : la verticale du monde, vue de la caisse. Un câble pend droit même quand la machine penche. */
  update(dt: number, task: Task | null, up: THREE.Vector3, time: number): void;
  /** Une pièce de plus sur la machine : il regarde à nouveau où il peut passer. */
  heed(posts: Post[]): void;
}

const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build(new Occlusion([b], 0.1));
};

/** Longueurs pour une machine de taille 1. */
const [UPPER, FORE, SLIDE] = [3, 2.6, 2.2];
/** Le vérin de flèche et celui du coude : longueur du fût, et de la tige. */
const [LUFF, CROWD] = [1.02, 1.3];
/** Du crochet de la griffe au bout de ses doigts, fermés. */
const JAW = 1;
const STRANDS = 10;
/** À partir de là le bras est en place, et la griffe part. */
const THROW = 0.52;

/** Chaque base a son engin : mêmes articulations, pas la même main ni la même peinture. */
const LOOKS: Record<DriveId, { boom: Mat; stick: Mat; cheek: Mat; fingers: number; thick: number; long: number; chain: boolean }> = {
  pattes: { boom: MINIUM, stick: CASTING, cheek: TAR, fingers: 4, thick: 0.13, long: 1, chain: false },
  roues: { boom: YELLOW, stick: TAR, cheek: CASTING, fingers: 3, thick: 0.12, long: 1.06, chain: false },
  chenilles: { boom: BURNT, stick: MINIUM, cheek: CASTING, fingers: 5, thick: 0.17, long: 0.94, chain: true },
};

/** Un bras de grue : un fût, une tourelle, une flèche à vérin, un avant-bras télescopique, et une griffe au bout de son câble. */
class Arm implements Grabber {
  readonly group = new THREE.Group();
  readonly reach: Reach;
  readonly hang: number;
  private mast: THREE.Group;
  private head: THREE.Group;
  private pinion: THREE.Group;
  private winch: THREE.Group;
  private upper: THREE.Group;
  private lower: THREE.Group;
  private inner: THREE.Group;
  private sheave: THREE.Group;
  private rams: { barrel: THREE.Group; rod: THREE.Group }[];
  private leads: THREE.Group[];
  private strands: THREE.Group[] = [];
  private chain: Chain | null = null;
  private claw: THREE.Group;
  private fingers: { root: THREE.Object3D; nail: THREE.Object3D }[] = [];

  /** Le bout du bras, autour du pied : direction, distance, hauteur. */
  private yaw = 0;
  private r: number;
  private y = 0;
  private home = 0;
  private tall: number;
  private grown = 0;
  private open = 0.3;
  private loose = 0;
  private paid = 0;
  private sway = new THREE.Vector2();
  private pull = new THREE.Vector2();
  private shoulder = new THREE.Vector3();
  private elbow = new THREE.Vector3();
  private wrist = new THREE.Vector3();
  private tip = new THREE.Vector3();
  private before = new THREE.Vector3();
  private hook = new THREE.Vector3();
  private from = new THREE.Vector3();
  private along = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private across = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private path = Array.from({ length: 7 }, () => new THREE.Vector3());

  constructor(base: DriveId, private plan: Plan, readonly foot: THREE.Vector3, readonly owner: number, private skin: Skin, seed: number) {
    const { u } = plan;
    const look = LOOKS[base];
    const boom: Boom = { upper: UPPER * u, fore: FORE * u, slide: SLIDE * u, thick: 0.42 * u };
    // Il voit toute la machine, remorques comprises.
    const tail = plan.trailers.reduce((sum, t) => sum + t.drawbar + t.l, 0);
    this.reach = new Reach(0.3 * u, Math.max((UPPER + FORE + SLIDE + 2) * u, plan.l / 2 + tail + Math.abs(foot.z) + plan.w), boom);
    this.hang = (JAW + 0.55) * u;
    this.r = 2 * u;
    this.tall = 1.1 * u;
    const limb = (paint: (b: Batch) => void, salt = 0) => {
      const g = build(seed + salt, paint);
      g.scale.setScalar(u);
      this.group.add(g);
      return g;
    };
    // Le socle, boulonné ; le fût en sort et monte quand les pièces s'entassent autour.
    limb((b) => {
      b.lathe([[0.62, -0.25], [0.62, -0.04], [0.5, 0], [0.44, 0.3], [0.48, 0.34], [0.48, 0.44], [0.36, 0.46]], CASTING, [0, 0, 0], [0, 0, 0], 20);
      b.studs(10, 0.55, 0.05, -0.02, STEEL);
      for (let i = 0; i < 4; i++) b.at(placed([0, 0, 0], [0, i * 1.571 + 0.4, 0]), () => b.beam([0, 0.34, 0.4], [0, 0, 0.6], 0.07, look.cheek));
    }).position.copy(foot);
    this.mast = build(seed + 1, (b) => {
      b.cyl(0.33, 0.33, 1, look.stick, [0, 0.5, 0], 'y', 18);
      b.cyl(0.045, 0.045, 1, RUBBER, [0.3, 0.5, 0.2], 'y', 6);
      b.cyl(0.045, 0.045, 1, RUBBER, [0.22, 0.5, 0.29], 'y', 6);
    });
    this.group.add(this.mast);
    // La tourelle : couronne dentée, deux joues pour l'épaule, le treuil derrière et son contrepoids.
    this.head = limb((b) => {
      b.cyl(0.52, 0.46, 0.14, CASTING, [0, -0.82, 0], 'y', 20);
      b.cyl(0.42, 0.42, 0.12, BRASS, [0, -0.7, 0], 'y', 20);
      b.box(0.92, 0.12, 1.5, riveted(look.cheek, -0.12), [0, -0.6, -0.2]);
      for (const s of [-1, 1]) {
        b.beam([s * 0.36, -0.56, 0.34], [s * 0.36, 0.06, 0], 0.13, look.cheek);
        b.beam([s * 0.36, -0.56, -0.5], [s * 0.36, 0.06, 0], 0.13, look.cheek);
        b.cyl(0.19, 0.19, 0.1, STEEL, [s * 0.4, 0, 0], 'x', 16);
        b.box(0.07, 0.42, 0.44, CASTING, [s * 0.42, -0.36, -0.68]);
      }
      b.cyl(0.09, 0.09, 1, CHROME, [0, 0, 0], 'x', 12);
      b.box(0.8, 0.5, 0.26, riveted(look.boom, -0.12), [0, -0.36, -1]);
      b.cyl(0.13, 0.13, 0.34, MINIUM, [0.62, -0.55, 0.12], 'y', 12);
      b.tube([[0.62, -0.42, 0.12], [0.6, -0.1, -0.1], [0.44, -0.1, -0.4]], [0.035], RUBBER, 8, 5);
      b.light(0.12, 0.08, 0.05, '#ffb066', 2.2, [-0.3, -0.42, 0.56]);
    }, 2);
    this.pinion = build(seed + 3, (b) => b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => gear(b, 0.14, 0.12, 8, STEEL)));
    this.pinion.position.set(0.62, -0.78, 0.12);
    this.winch = build(seed + 4, (b) => {
      b.cyl(0.2, 0.2, 0.62, RUBBER, [0, 0, 0], 'x', 16);
      for (const s of [-1, 1]) b.cyl(0.3, 0.3, 0.05, look.boom, [s * 0.33, 0, 0], 'x', 18);
      b.box(0.05, 0.44, 0.07, BRASS, [0.37, 0, 0]);
    });
    this.winch.position.set(0, -0.36, -0.68);
    this.head.add(this.pinion, this.winch);
    // La flèche : un caisson riveté qui s'affine, renforcé là où le vérin pousse.
    this.upper = limb((b) => {
      for (const s of [-1, 1]) {
        b.box(0.05, UPPER - 0.1, 0.4, riveted(look.boom, -0.14), [s * 0.17, -UPPER / 2, 0]);
        b.box(0.07, 0.62, 0.5, look.cheek, [s * 0.19, -UPPER * 0.42, 0.03]);
        b.cyl(0.24, 0.24, 0.09, look.cheek, [s * 0.2, -UPPER, 0], 'x', 16);
        b.cyl(0.22, 0.22, 0.08, CASTING, [s * 0.2, 0, 0], 'x', 16);
      }
      for (const z of [-0.19, 0.19]) b.box(0.32, UPPER - 0.36, 0.045, look.boom, [0, -UPPER / 2, z]);
      for (let i = 0; i < 4; i++) b.cyl(0.075, 0.075, 0.42, DARK, [0, -0.55 - i * 0.62, 0], 'x', 12);
      b.cyl(0.08, 0.08, 0.6, CHROME, [0, -UPPER, 0], 'x', 12);
      b.cyl(0.07, 0.07, 0.56, CHROME, [0, -UPPER * 0.42, 0.24], 'x', 10);
      b.cyl(0.07, 0.07, 0.56, CHROME, [0, -UPPER * 0.3, -0.24], 'x', 10);
      b.tube([[0.23, -0.1, 0.1], [0.25, -1, 0.16], [0.25, -2.2, 0.12], [0.24, -2.9, 0.02]], [0.03], RUBBER, 12, 5);
      b.tube([[-0.23, -0.1, 0.05], [-0.25, -1.4, 0.1], [-0.24, -2.9, 0]], [0.03], RUBBER, 12, 5);
    }, 5);
    // L'avant-bras : un étui, et le tube qui en sort.
    this.lower = limb((b) => {
      for (const s of [-1, 1]) {
        b.box(0.05, FORE + 0.3, 0.32, riveted(look.stick, -0.14), [s * 0.14, -FORE / 2 + 0.15, 0]);
        b.cyl(0.06, 0.06, 0.08, STEEL, [s * 0.18, 0.42, -0.2], 'x', 10);
      }
      for (const z of [-0.15, 0.15]) b.box(0.26, FORE + 0.2, 0.04, look.stick, [0, -FORE / 2 + 0.1, z]);
      b.beam([0, 0.1, -0.05], [0, 0.42, -0.2], 0.17, look.cheek);
      for (const y of [-0.5, -1.4, -FORE + 0.06]) b.box(0.38, 0.12, 0.42, look.cheek, [0, y, 0]);
      b.tube([[0.2, 0.1, 0.1], [0.24, -0.8, 0.26], [0.2, -FORE + 0.1, 0.18]], [0.028], RUBBER, 10, 5);
    }, 6);
    this.inner = limb((b) => {
      b.box(0.2, FORE - 0.05, 0.22, CHROME, [0, -FORE / 2, 0]);
      for (const s of [-1, 1]) b.box(0.045, 0.42, 0.34, look.cheek, [s * 0.14, -FORE + 0.02, 0.02]);
      b.cyl(0.05, 0.05, 0.42, STEEL, [0, -FORE, 0], 'x', 10);
    }, 7);
    this.sheave = limb((b) => {
      b.cyl(0.13, 0.13, 0.16, BRASS, [0, 0, 0], 'x', 16);
      for (const s of [-1, 1]) b.cyl(0.21, 0.21, 0.04, CASTING, [s * 0.09, 0, 0], 'x', 16);
      for (let i = 0; i < 3; i++) b.at(placed([0, 0, 0], [i * 1.047, 0, 0]), () => b.box(0.22, 0.34, 0.05, STEEL, [0, 0, 0]));
    }, 8);
    this.rams = [[0.13, 0.075, LUFF], [0.105, 0.06, CROWD]].map(([wide, thin, long], i) => ({
      barrel: limb((b) => {
        b.cyl(wide, wide, long, look.cheek, [0, -long / 2, 0], 'y', 14);
        for (const y of [-0.04, -long + 0.05]) b.cyl(wide * 1.22, wide * 1.22, 0.1, CASTING, [0, y, 0], 'y', 14);
        b.cyl(wide * 0.95, wide * 0.95, 0.3, CASTING, [0, 0, 0], 'x', 12);
      }, 9 + i),
      rod: limb((b) => {
        b.cyl(thin, thin, long, CHROME, [0, -long / 2, 0], 'y', 12);
        b.cyl(wide * 0.9, wide * 0.9, 0.24, CASTING, [0, 0, 0], 'x', 12);
      }, 11 + i),
    }));
    // Le câble : du treuil au coude, du coude à la poulie, puis dans le vide.
    const cord = () => {
      const g = build(3, (b) => b.cyl(0.036, 0.036, 1, IRON, [0, -0.5, 0], 'y', 6));
      g.scale.set(u, 1, u);
      this.group.add(g);
      return g;
    };
    this.leads = [cord(), cord()];
    if (look.chain) this.group.add((this.chain = new Chain(260)).mesh);
    else this.strands = Array.from({ length: STRANDS }, cord);
    this.claw = limb((b) => {
      b.add(new THREE.TorusGeometry(0.11, 0.035, 6, 14), STEEL, [0, 0.1, 0]);
      b.lathe([[0.1, 0.02], [0.17, -0.02], [0.17, -0.2], [0.28, -0.24], [0.3, -0.34], [0.24, -0.42], [0.1, -0.46]], look.cheek, [0, 0, 0], [0, 0, 0], 18);
      b.cyl(0.31, 0.31, 0.06, BRASS, [0, -0.29, 0], 'y', 18);
    }, 13);
    const finger = [
      build(seed + 14, (b) => {
        b.beam([0, 0.02, -0.02], [0, -0.3, 0.26], look.thick * 1.15, look.boom);
        b.cyl(0.055, 0.055, look.thick * 1.7, STEEL, [0, 0, 0], 'x', 10);
        b.beam([0, 0.02, 0.1], [0, -0.24, 0.3], 0.045, CHROME, true);
        b.cyl(0.05, 0.05, look.thick * 1.7, STEEL, [0, -0.3, 0.27], 'x', 10);
      }),
      build(seed + 15, (b) => {
        b.beam([0, 0, 0], [0, -0.26, 0], look.thick, look.cheek);
        b.beam([0, -0.22, 0.01], [0, -0.46, -0.2], look.thick * 0.8, TOOTH);
      }),
    ];
    for (let i = 0; i < look.fingers; i++) {
      const [root, joint, nail] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
      root.rotation.y = (i / look.fingers) * Math.PI * 2 + 0.4;
      joint.position.set(0, -0.3, 0.2);
      joint.scale.setScalar(look.long);
      nail.position.set(0, -0.3, 0.27);
      joint.add(i ? finger[0].clone() : finger[0], nail);
      nail.add(i ? finger[1].clone() : finger[1]);
      root.add(joint);
      this.claw.add(root);
      this.fingers.push({ root: joint, nail });
    }
    this.heed([]);
    this.grown = this.tall;
    this.yaw = this.home;
    this.y = this.nest(this.yaw, this.r);
  }

  heed(posts: Post[]) {
    const { foot, skin, reach, plan: { u } } = this;
    reach.read(foot.x, foot.z, (x, z) => skin.peak(x, z), posts);
    // Le fût monte juste assez pour que le bras tourne librement ; plus haut, il aurait l'air d'une antenne.
    let least = Infinity;
    for (let h = 1.15; h <= 4.4; h += 0.4) {
      const cost = reach.stand(foot.y + h * u) + (h - 1.15) * 0.07 * u;
      if (cost < least) [this.tall, least] = [h * u, cost];
    }
    reach.stand(foot.y + this.tall);
    // Au repos, il se replie là où il gêne le moins, et plutôt vers la bouche.
    const [ix, , iz] = this.plan.intake.at;
    const mouth = Math.atan2(ix - foot.x, iz - foot.z);
    least = Infinity;
    for (let i = 0; i < 24; i++) {
      const yaw = (i / 24) * Math.PI * 2;
      const cost = this.nest(yaw, 2.2 * u) - reach.y + reach.stuck * 6 + Math.abs(wrap(yaw - mouth)) * 0.5 * u;
      if (cost < least) [this.home, least] = [yaw, cost];
    }
  }

  /** À quelle hauteur tenir le bout du bras, là, avec la griffe qui pend dessous. */
  private nest(yaw: number, r: number) {
    const { reach, plan: { u } } = this;
    const low = Math.max(reach.y + 0.4 * u, reach.under(yaw, r, 0.55 * u) + this.hang + 0.5 * u);
    return reach.floor(yaw, r, low);
  }

  swing(yaw: number) {
    return Math.abs(this.reach.turn(this.yaw, yaw)) / 3 + 0.25;
  }

  update(dt: number, task: Task | null, up: THREE.Vector3, time: number) {
    const { reach, foot, tip, hook, a, b, c, plan: { u } } = this;
    const far = reach.far * 0.985;
    this.grown += (this.tall - this.grown) * (1 - Math.exp(-3 * dt));
    this.before.copy(tip);

    if (task?.phase === 'lift') {
      // Le bout du bras reste à l'aplomb de ce qu'il porte.
      c.copy(task.pin).addScaledVector(up, this.hang);
      let [dx, dz] = [c.x - foot.x, c.z - foot.z];
      const r = Math.hypot(dx, dz);
      const yaw = r > 0.4 * u ? Math.atan2(dx, dz) : this.yaw;
      const y = Math.max(c.y, reach.floor(yaw, Math.min(r, far)));
      // Il est arrivé un peu à côté : il se recale vite, sans sauter.
      const k = task.t > 0.3 ? 1 : 1 - Math.exp(-12 * dt);
      this.yaw += wrap(yaw - this.yaw) * k;
      this.r += (Math.min(r, far) - this.r) * k;
      this.y += (y - this.y) * Math.min(k, 1 - Math.exp(-10 * dt));
    } else {
      const spot = task?.spot ?? { yaw: this.home + Math.sin(time * 0.37 + foot.x) * 0.16, r: (2 + Math.sin(time * 0.29) * 0.12) * u, y: -1e6 };
      const left = reach.turn(this.yaw, spot.yaw);
      // On se replie pour tourner, on se déploie une fois à peu près dans l'axe.
      const lined = Math.abs(left) < 0.6;
      const goal = Math.min(spot.r, far, lined ? far : Math.max(reach.fold, 2 * u));
      // Il part et s'arrête en douceur, sans jamais tourner plus vite qu'une grue ne peut.
      const step = THREE.MathUtils.clamp(left * (1 - Math.exp(-(task ? 9 : 2.2) * dt)), -(task ? 3.4 : 1.3) * dt, (task ? 3.4 : 1.3) * dt);
      this.yaw += step;
      this.r += (goal - this.r) * (1 - Math.exp(-(task ? 7 : 3) * dt));
      const ahead = this.yaw + THREE.MathUtils.clamp(left, -0.35, 0.35);
      const y = Math.max(this.nest(this.yaw, this.r), this.nest(ahead, this.r), lined ? Math.min(spot.y, reach.y + Math.sqrt(Math.max(0, far * far - this.r * this.r))) : -1e6);
      this.y += (y - this.y) * (1 - Math.exp(-(y > this.y ? 9 : 4) * dt));
    }
    // Rien n'y fait : jamais dans la tôle.
    this.y = Math.max(this.y, reach.floor(this.yaw, this.r));
    tip.set(foot.x + Math.sin(this.yaw) * this.r, this.y, foot.z + Math.cos(this.yaw) * this.r);

    this.pose(dt);
    this.dangle(dt, task, up, a, b, c);

    // La griffe : de quoi elle pend, et ce qu'elle serre.
    c.subVectors(tip, hook);
    const long = c.length();
    c.addScaledVector(up, long * 0.3);
    if (c.lengthSq() < 1e-8) c.copy(up);
    aim(this.claw, hook, a.copy(hook).sub(c), this.across);
    const shut = task ? (task.phase === 'fly' ? THREE.MathUtils.smoothstep(task.t, 0.93, 1) : 1) : 0;
    this.loose = task ? 0.7 : Math.max(0, this.loose - dt);
    const open = task ? THREE.MathUtils.lerp(task.t < THROW ? 0.35 : 0.8, 0.04, shut) : this.loose > 0 ? 0.8 : 0.16;
    this.open += (open - this.open) * (1 - Math.exp(-15 * dt));
    for (const { root, nail } of this.fingers) {
      root.rotation.x = -this.open;
      nail.rotation.x = 0.5 - this.open * 0.55;
    }
  }

  /** Place les tôles, les vérins et les câbles du bras pour que son bout soit là. */
  private pose(dt: number) {
    const { reach, foot, shoulder, elbow, wrist, tip, fwd, across, along, a, b, plan: { u } } = this;
    const lag = this.grown - this.tall;
    shoulder.set(foot.x, reach.y + lag, foot.z);
    this.mast.position.copy(foot);
    this.mast.scale.set(u, Math.max(0.1, this.grown - 0.8 * u), u);
    this.head.position.copy(shoulder);
    this.head.rotation.y = this.yaw;
    this.pinion.rotation.y = this.yaw * 3.6;
    fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    across.set(fwd.z, 0, -fwd.x);
    const e = reach.bend(this.r, this.y);
    elbow.copy(shoulder).addScaledVector(fwd, e.r);
    elbow.y = e.y + lag;
    aim(this.upper, shoulder, elbow, across);
    along.subVectors(tip, elbow).normalize();
    wrist.copy(elbow).addScaledVector(along, e.out + FORE * u);
    aim(this.lower, elbow, wrist, across);
    aim(this.inner, elbow, wrist, across);
    this.inner.position.addScaledVector(along, e.out);
    this.sheave.position.copy(wrist);
    this.sheave.quaternion.copy(this.head.quaternion);
    tip.copy(wrist);

    // Le vérin de flèche pousse par-dessous, celui du coude tire par-dessus.
    const [sin, cos] = [Math.sin(e.rise), Math.cos(e.rise)];
    a.copy(shoulder).addScaledVector(fwd, 0.36 * u).y -= 0.62 * u;
    b.copy(shoulder).addScaledVector(fwd, (cos * UPPER * 0.42 + sin * 0.24) * u).y += (sin * UPPER * 0.42 - cos * 0.24) * u;
    this.press(this.rams[0], a, b);
    a.copy(shoulder).addScaledVector(fwd, (cos * UPPER * 0.3 - sin * 0.24) * u).y += (sin * UPPER * 0.3 + cos * 0.24) * u;
    const flat = along.dot(fwd);
    b.copy(elbow).addScaledVector(along, -0.42 * u).addScaledVector(fwd, -along.y * 0.2 * u).y += flat * 0.2 * u;
    this.press(this.rams[1], a, b);

    // Le câble suit le dos du bras.
    a.set(0, -0.2, -0.68).multiplyScalar(u).applyAxisAngle(this.c.set(0, 1, 0), this.yaw).add(shoulder);
    b.copy(elbow).addScaledVector(fwd, -sin * 0.3 * u).y += Math.max(0.2, cos) * 0.34 * u;
    this.string(this.leads[0], a, b);
    a.copy(wrist).addScaledVector(fwd, -along.y * 0.2 * u).y += flat * 0.2 * u;
    this.string(this.leads[1], b, a);
    if (dt <= 0) return;
    const wound = e.out + tip.distanceTo(this.hook);
    this.winch.rotation.x += (wound - this.paid) / (0.2 * u);
    this.sheave.children.forEach((o) => (o.rotation.x += (wound - this.paid) / (0.17 * u)));
    this.paid = wound;
  }

  private press({ barrel, rod }: { barrel: THREE.Group; rod: THREE.Group }, from: THREE.Vector3, to: THREE.Vector3) {
    aim(barrel, from, to, this.across);
    aim(rod, to, from, this.across);
  }

  private string(cord: THREE.Group, from: THREE.Vector3, to: THREE.Vector3) {
    aim(cord, from, to);
    cord.scale.y = Math.max(0.01, from.distanceTo(to));
  }

  /** Ce qui pend au bout : le câble et le point où la griffe s'y accroche. */
  private dangle(dt: number, task: Task | null, up: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    const { tip, hook, sway, pull, plan: { u } } = this;
    // À vide elle se balance, en retard sur le bras.
    if (dt > 0) {
      const [mx, mz] = [(tip.x - this.before.x) / dt, (tip.z - this.before.z) / dt];
      pull.x += (-sway.x * 26 - pull.x * 2.6 - mx * 2.4) * dt;
      pull.y += (-sway.y * 26 - pull.y * 2.6 - mz * 2.4) * dt;
      sway.addScaledVector(pull, Math.min(dt, 0.05)).clampLength(0, 0.55 * u);
    }
    a.copy(tip).addScaledVector(up, -0.55 * u);
    a.x += sway.x;
    a.z += sway.y;
    let sag = 0;
    if (!task || (task.phase === 'fly' && task.t < THROW)) {
      // Le treuil la ramène ; elle ne revient pas d'un bond.
      hook.lerp(a, 1 - Math.exp(-(task ? 14 : 7) * dt));
      this.from.copy(hook);
    } else {
      // Sa pointe est sur la tôle, son crochet du côté du câble.
      c.subVectors(tip, task.pin);
      c.addScaledVector(up, c.length() * 0.3).normalize();
      b.copy(task.pin).addScaledVector(c, (JAW - 0.12) * u);
      if (task.phase === 'fly') {
        const t = (task.t - THROW) / (1 - THROW);
        const far = this.from.distanceTo(b);
        hook.lerpVectors(this.from, b, t ** 0.85).addScaledVector(up, 4 * t * (1 - t) * Math.min(1.6 * u, far * 0.12));
        sag = 0.07 * (1 - t * t);
      } else hook.copy(b);
    }
    this.lay(sag, up);
  }

  /** Dessine le câble du bout du bras à la griffe : mou, il pend ; tendu, il passe par-dessus les crêtes de sable. */
  private lay(sag: number, up: THREE.Vector3) {
    const { tip, hook, c, plan: { u } } = this;
    const top = this.b.copy(hook);
    const long = tip.distanceTo(hook);
    if (long > 0.01) top.addScaledVector(c.subVectors(tip, hook).divideScalar(long), 0.16 * u);
    let path: THREE.Vector3[];
    if (sag > 0.004) {
      path = this.path;
      for (let i = 0; i < path.length; i++) {
        const t = i / (path.length - 1);
        path[i].lerpVectors(tip, top, t).addScaledVector(up, -4 * t * (1 - t) * sag * long);
      }
    } else path = long > 6 * u ? chainPath(tip, top, this.group.matrixWorld, heightAt, 0.12 * u) : [tip, top];
    if (this.chain) {
      this.chain.stretch(tip, top, 0.2 * u, path);
      return;
    }
    this.strands.forEach((o, i) => {
      o.visible = i < path.length - 1;
      if (o.visible) this.string(o, path[i], path[i + 1]);
    });
  }

  /** Les bouts droits du bras, dans le monde : de quoi vérifier qu'ils ne traversent rien. */
  limbs() {
    const w = (v: THREE.Vector3) => this.group.localToWorld(v.clone());
    return [['bras', w(this.shoulder), w(this.elbow)], ['bras', w(this.elbow), w(this.wrist)], ['câble', w(this.tip), w(this.hook)]] as const;
  }
}

/** Sur tout le toit, la place où le socle tient à plat, où rien ne domine le bras, et d'où il atteint la bouche. */
function clearing(x: number, z: number, plan: Plan, ground: (x: number, z: number) => { at: V3; owner: number }, skin: Skin, taken: THREE.Vector3[]) {
  const { u, w, l, intake: { at: [ix, , iz] } } = plan;
  let [best, least] = [ground(x, z), Infinity];
  const step = 0.4 * u;
  for (let i = -Math.ceil((w * 0.46) / step); i * step <= w * 0.46; i++) for (let j = -Math.ceil((l * 0.48) / step); j * step <= l * 0.48; j++) {
    const spot = ground(i * step, j * step);
    const [px, py, pz] = spot.at;
    let cost = Math.hypot(px - x, pz - z) / u * 0.7 + Math.max(0, Math.hypot(px - ix, pz - iz) / u - 4) * 2;
    for (const t of taken) cost += Math.max(0, 2.4 - Math.hypot(px - t.x, pz - t.z) / u) * 8;
    for (const k of skin.kept) cost += Math.max(0, k.r / u + 0.65 - Math.hypot(px - k.x, pz - k.z) / u) * 8;
    for (let n = 0; n < 12; n++) for (const [r, room, price] of [[0.35, 0.12, 3], [0.62, 0.25, 3], [1.1, 1.4, 0.6], [2, 3, 0.8], [3, 4, 0.8], [4.2, 4, 0.5]]) {
      const h = (skin.peak(px + Math.sin(n * 0.5236) * r * u, pz + Math.cos(n * 0.5236) * r * u) ?? -1e6) - py;
      if (h > room * u) cost += price;
      else if (r === 0.35 && h < -0.3 * u) cost += 2;
    }
    if (cost < least) [best, least] = [spot, cost];
  }
  return best;
}

/** Où planter les bras, en part de la largeur et de la longueur. */
const PLACES: Record<DriveId, [number, number][]> = {
  chenilles: [[-0.3, 0.2], [0.32, 0.12], [-0.3, -0.1], [0.32, -0.16]],
  roues: [[0.12, 0.012], [-0.4, -0.03], [0.4, -0.1], [-0.4, 0.3]],
  pattes: [[0.4, 0.3], [-0.4, 0.3], [0.42, -0.34], [-0.42, -0.34]],
};

export function createGrabbers(base: DriveId, plan: Plan, count: number, ground: (x: number, z: number) => { at: V3; owner: number }, skin: Skin): Grabber[] {
  const { w, l } = plan;
  const taken: THREE.Vector3[] = [];
  return Array.from({ length: count }, (_, i) => {
    // Le socle se pose sur la tôle la plus proche de sa place, jamais sur un joint ni sur ce qui tourne.
    const [x, z] = PLACES[base][i % 4];
    const { at, owner } = clearing(x * w, z * l, plan, ground, skin, taken);
    const foot = new THREE.Vector3(...at);
    taken.push(foot);
    return new Arm(base, plan, foot, owner, skin, 21 + i * 20);
  });
}
