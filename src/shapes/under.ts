import * as THREE from 'three';
import { YELLOW } from '../chassis';
import { aim, type Drive, type Motion } from '../drives';
import { grouser, trunnion } from '../fittings';
import type { Machine } from '../machine';
import { BRASS, CHROME, gear, machinery, TOOTH } from '../machinery';
import { grit } from '../materials';
import { Batch, IRON, metal, placed, riveted, RUSTY, type Mat, type V3 } from '../parts';
import type { Plan } from '../plans';
import { seeded, type Rng } from '../random';
import { BURNT, CASTING, CREAM, LAGGING, MINIUM, pitchOf, STEEL, TAR, ZINC } from '../relics';
import { wheel } from '../running';
import { raked } from '../sifter';
import { Struts } from '../struts';
import { heightAt } from '../terrain';
import { giantRadius, giantWidth } from './kinds';
import { scissorSpec, STAGES, type ScissorSpec } from './scissor';
import { forged, type Rise, type Shape } from './shape';

/** Couronne d'axe X, vue dedans comme dehors. */
function hoop(b: Batch, r: number, thin: number, w: number, mat: Mat, x = 0) {
  b.at(placed([x, 0, 0], [0, 0, Math.PI / 2]), () => {
    b.band(r, r, w, mat, [0, 0, 0], 'y', 56);
    b.band(r - thin, r - thin, w, mat, [0, 0, 0], 'y', 56, true);
    for (const s of [-1, 1]) b.band(s > 0 ? r - thin : r, s > 0 ? r : r - thin, 1e-3, mat, [0, (s * w) / 2, 0], 'y', 56);
  });
}

/** Couronne d'une roue géante et pignon qui la mène : rayons (en part de la roue), dents, et où ils se touchent. */
const [RING, CROWN, COG, TEETH, MESH] = [0.36, 26, 0.125, 9, -0.85];

/** Butées du bras de la roulette, en radians sous l'horizontale. */
const STOP = [-0.35, 1.3];

/** Une roue plus haute que la machine. Ce qui touche le sable rappelle le train qu'elle a remplacé. */
function giant(b: Batch, rng: Rng, plan: Plan, r: number, w: number, s: number) {
  const { u } = plan;
  const spokes = s > 0 ? 14 : 9;
  const main = s > 0 ? MINIUM : YELLOW;
  hoop(b, r * 0.965, r * 0.075, w * 0.86, riveted(CASTING, -pitchOf(r * 0.5)));
  hoop(b, r * 0.7, r * 0.035, w * 0.5, s > 0 ? BURNT : main);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const lean = i % 2 ? 0.16 : -0.16;
    for (const k of [-1, 1]) {
      const from: V3 = [k * w * 0.5, Math.cos(a) * r * 0.13, Math.sin(a) * r * 0.13];
      const to: V3 = [k * w * 0.26, Math.cos(a + lean) * r * 0.9, Math.sin(a + lean) * r * 0.9];
      // À droite des tubes, à gauche des rails : les deux roues ne se connaissaient pas.
      if (s > 0) b.beam(from, to, r * 0.02, i % 5 ? main : STEEL, true);
      else b.beam(from, to, r * 0.034, i % 4 ? main : RUSTY);
    }
  }
  b.cyl(r * 0.17, r * 0.17, w * 1.5, CASTING, [0, 0, 0], 'x', 24);
  b.cyl(r * 0.1, r * 0.13, w * 0.5, BRASS, [s * w * 0.78, 0, 0], [0, 0, (-s * Math.PI) / 2], 18);
  for (let i = 0; i < 8; i++) b.cyl(r * 0.018, r * 0.018, w * 0.2, STEEL, [s * w * 0.64, Math.cos(i * 0.785) * r * 0.135, Math.sin(i * 0.785) * r * 0.135], 'x', 6);
  b.at(placed([s * w * 1.03, 0, 0], [0, 0, (-s * Math.PI) / 2]), () => b.trim((kit) => trunnion(kit, r * 0.1)));
  // La couronne, côté caisse : le pignon du moteur la mène.
  gear(b, r * RING, w * 0.2, CROWN, s < 0 ? BRASS : IRON, [-s * w * 0.72, 0, 0]);
  const count = { chenilles: 34, roues: 26, pattes: 13 }[plan.base];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    b.at(placed([0, Math.cos(a) * r, Math.sin(a) * r], [a, 0, 0]), () => {
      const step = (r * 6.283) / count;
      if (plan.base === 'chenilles') {
        // Les patins de l'ancienne chenille, cloués tout autour ; il en manque.
        if (i % 11 === 6) return;
        b.box(w * 1.15, 0.12 * u, step * 0.84, metal('#3a3835', 0.55, 'cast'), [0, 0, 0]);
        b.box(w * 1.18, 0.2 * u, step * 0.2, metal('#85827c', 0.7, 'bare'), [0, 0.12 * u, 0]);
      } else if (plan.base === 'roues') {
        const [at, turn]: V3[] = [[(i % 2 ? 1 : -1) * w * 0.22, 0.05 * u, 0], [0, i % 2 ? 0.5 : -0.5, 0]];
        b.ghost(() => b.box(w * 0.62, 0.3 * u, step * 0.26, i % 5 ? TOOTH : RUSTY, at, turn));
        b.at(placed([at[0], -r * 0.03, 0], turn), () => b.trim((kit) => grouser(kit, w * 0.62, r * 0.03 + 0.2 * u, step * 0.42, i % 5 ? IRON : RUSTY)));
      } else {
        // Des pieds de patte, sur ressort, au bout de chaque rayon.
        b.cyl(0.16 * u, 0.2 * u, 0.5 * u, CHROME, [0, -0.1 * u, 0], 'y', 10);
        b.cyl(w * 0.62, w * 0.5, 0.2 * u, i % 3 ? CASTING : MINIUM, [0, 0.12 * u, 0], 'y', 14);
        for (const k of [-1, 0, 1]) b.cyl(0.05 * u, 0.12 * u, 0.2 * u, TOOTH, [k * w * 0.34, 0.3 * u, 0], 'y', 5);
      }
    });
  }
  // Un morceau de blindage resté accroché, pour qu'on voie bien la roue tourner.
  b.at(placed([s * w * 0.4, 0, 0], [2.1, 0, 0]), () => {
    b.box(w * 0.1, r * 0.3, r * 0.34, riveted(s > 0 ? CREAM : ZINC, -0.2 * u), [0, r * 0.52, 0], [0, 0, s * 0.06]);
  });
  void rng;
}

/** Le train de roulement réduit à deux roues ; la caisse pend entre elles et se balance. */
export class Giants implements Drive {
  readonly id = 'roues';
  readonly group = new THREE.Group();
  onStep: Drive['onStep'] = () => {};
  private r: number;
  private wide: number;
  /** Hauteur de l'essieu dans le repère de la caisse. */
  private axle: number;
  private wheels: { object: THREE.Group; side: number; x: number; rolled: number; marked: number; y: number; pinion: THREE.Group }[];
  /** La roulette, au bout d'un bras raide articulé derrière la caisse. Rien quand une remorque tient déjà l'arrière. */
  private tail: { stern: THREE.Group; arm: THREE.Group; roller: THREE.Group; r: number; long: number; angle: number; rolled: number } | null = null;
  private struts: Struts;
  private swing = 0;
  private rate = 0;
  private before = 0;
  private fresh = true;
  private p = new THREE.Vector3();
  private from = new THREE.Vector3();

  constructor(plan: Plan, seed: number) {
    const stock = plan.stock!;
    const { w, h, u } = stock;
    const r = (this.r = giantRadius(stock));
    const wide = (this.wide = giantWidth(stock));
    // Chaque roue passe à côté de la caisse et de ce que le filtre a de plus large : l'élévateur à gauche, ou les deux cribles.
    const near = w / 2 + (plan.base === 'chenilles' ? 1.6 : 0.7) * u;
    const [left, right] = plan.base === 'pattes' ? [Math.max(near, raked(plan) / 2), Math.max(near, raked(plan) / 2)] : [plan.base === 'roues' ? Math.max(near, w * 0.52 + 2.5 * u) : near, near];
    this.axle = r - plan.mount.ride;
    const rng = seeded(seed);
    this.wheels = [-1, 1].map((side) => {
      const object = forged(seed + side, (b) => giant(b, rng, plan, r, wide, side), 0.22 * u);
      this.group.add(object);
      const pinion = forged(seed + side + 20, (b) => {
        gear(b, r * COG, wide * 0.26, TEETH, STEEL);
        b.cyl(r * 0.03, r * 0.03, wide * 0.6, CHROME, [-side * wide * 0.3, 0, 0], 'x', 10);
      });
      this.group.add(pinion);
      return { object, side, x: side * ((side < 0 ? left : right) + wide * 0.8), rolled: side, marked: 0, y: 0, pinion };
    });
    // L'essieu passe au travers de la caisse ; deux étriers le tiennent.
    const [low, end] = [-h * 0.42, -(plan.l / 2 + (plan.base === 'pattes' ? 1.25 : 0.45) * u)];
    this.group.add(forged(seed + 5, (b) => {
      const y = this.axle;
      const [a, c] = this.wheels;
      b.cyl(0.24 * u, 0.24 * u, c.x - a.x, STEEL, [(a.x + c.x) / 2, y, 0], 'x', 16);
      for (const { side: s, x: out } of this.wheels) {
        const x = s * (w / 2 + 0.16 * u);
        const hub = out - s * wide * 0.72;
        // Le moteur : boulonné sur l'essieu, son pignon mord dans la couronne de la roue.
        const [py, pz] = [y + Math.cos(MESH) * r * (RING + COG), Math.sin(MESH) * r * (RING + COG)];
        const seat = hub - s * (wide * 0.3 + 0.3 * u);
        b.cyl(0.4 * u, 0.4 * u, 0.3 * u, CASTING, [seat, y, 0], 'x', 20);
        b.beam([seat, y, 0], [seat, py, pz], 0.3 * u, riveted(TAR, -0.14 * u));
        b.cyl(r * 0.1, r * 0.1, 0.62 * u, s > 0 ? MINIUM : ZINC, [seat, py, pz], 'x', 18);
        for (const k of [-1, 1]) b.cyl(r * 0.112, r * 0.112, 0.08 * u, CASTING, [seat + k * 0.27 * u, py, pz], 'x', 18);
        b.tube([[seat, py + r * 0.08, pz], [seat - s * 0.2 * u, py + r * 0.08 + 0.5 * u, pz - 0.1 * u], [seat - s * 0.24 * u, py + r * 0.08 + 0.9 * u, pz - 0.3 * u]], [0.07 * u], BURNT, 8, 8);
        // Loin de la caisse, l'essieu plierait : une jambe de force descend au longeron.
        if (Math.abs(seat) - Math.abs(x) > 0.7 * u) b.beam([seat - s * 0.1 * u, y - 0.2 * u, 0], [x, low, 0], 0.16 * u, s > 0 ? YELLOW : TAR);
        b.cyl(0.62 * u, 0.62 * u, 0.3 * u, CASTING, [x, y, 0], 'x', 24);
        b.cyl(0.44 * u, 0.44 * u, 0.44 * u, BRASS, [x, y, 0], 'x', 20);
        for (const k of [-1, 1]) {
          b.beam([x, y, 0], [x, -h * 0.42, k * Math.min(stock.l * 0.36, r * 0.55)], 0.26 * u, s > 0 ? YELLOW : TAR);
          // Devant à droite, sur des roues, tourne la trémie.
          if (s < 0 || k < 0 || plan.base !== 'roues') b.beam([x, y, 0], [x, h * 0.4, k * Math.min(stock.l * 0.3, r * 0.4)], 0.18 * u, CASTING);
        }
        b.box(0.2 * u, 0.26 * u, Math.min(stock.l * 0.8, r * 1.2), riveted(TAR, -0.16 * u), [x, -h * 0.42, 0]);
        b.at(placed([s * w * 0.3, -h * 0.62, 0], [0, s > 0 ? 0 : Math.PI, 0]).multiply(new THREE.Matrix4().makeScale(u / 3, u / 3, u / 3)), () => machinery(b, rng, 2, 2.2, 4));
      }
      // Du lest sous le ventre : c'est lui qui garde tout ça debout.
      b.box(w * 0.7, 0.5 * u, stock.l * 0.28, riveted(metal('#4a4a48', 0.7, 'cast'), -0.2 * u), [0, -h * 0.5 - 0.3 * u, -stock.l * 0.22]);
    }, 0.25 * u));
    this.struts = new Struts(this.group, rng, u);
    if (plan.trailers.length || plan.shapes.includes('attelage')) return;
    // Une roulette folle au bout d'un bras : sans elle, la caisse ferait le tour.
    const tr = 0.62 * u + r * 0.07;
    const long = Math.hypot(Math.max(2.1 * u, r * 1.05 + end), plan.mount.ride + low - tr);
    const gauge = 0.62 * u;
    // La traverse arrière coulisse dans les longerons : elle suit la moitié arrière d'une caisse à soufflet.
    const stern = forged(seed + 8, (b) => {
      const x = w / 2 + 0.16 * u;
      for (const s of [-1, 1]) {
        b.box(0.13 * u, 0.17 * u, -end - 0.2 * u, STEEL, [s * x, low, (end - 0.2 * u) / 2]);
        for (const k of [-1, 1]) b.box(0.1 * u, 0.5 * u, 0.5 * u, IRON, [s * gauge + k * 0.17 * u, low, end - 0.2 * u]);
        b.cyl(0.1 * u, 0.1 * u, 0.56 * u, CHROME, [s * gauge, low, end - 0.3 * u], 'x', 12);
      }
      b.box(x * 2 + 0.3 * u, 0.24 * u, 0.24 * u, riveted(TAR, -0.14 * u), [0, low, end]);
      b.beam([0, low, end], [0, low + 0.85 * u, end], 0.22 * u, CASTING);
    });
    const arm = forged(seed + 6, (b) => {
      for (const s of [-1, 1]) {
        b.beam([s * gauge, 0, 0], [s * gauge, -long, 0], 0.2 * u, s > 0 ? YELLOW : riveted(TAR, -0.12 * u));
        b.cyl(0.19 * u, 0.19 * u, 0.22 * u, CASTING, [s * gauge, 0, 0], 'x', 14);
        b.cyl(0.24 * u, 0.24 * u, 0.24 * u, CASTING, [s * gauge, -long, 0], 'x', 14);
      }
      b.box(gauge * 2, 0.2 * u, 0.24 * u, CASTING, [0, -long * 0.42, 0]);
      b.cyl(0.1 * u, 0.1 * u, gauge * 2 + 0.3 * u, STEEL, [0, -long, 0], 'x', 12);
    });
    const roller = forged(seed + 7, (b) => wheel(b, rng, plan.base === 'chenilles' ? 'rouleau' : 'locomotive', tr, 0.8 * u, 1));
    this.group.add(stern, arm, roller);
    this.from.set(0, low, end - 0.3 * u);
    this.tail = { stern, arm, roller, r: tr, long, angle: 1, rolled: 0 };
    // L'amortisseur tire entre le montant et le milieu du bras.
    const [head, grip] = [new THREE.Vector3(0, low + 1 * u, end - 0.2 * u), long * 0.42];
    const far = (a: number) => Math.hypot(head.y - low + Math.sin(a) * grip + Math.cos(a) * 0.34 * u, head.z - this.from.z + Math.cos(a) * grip - Math.sin(a) * 0.34 * u);
    const most = Math.max(...Array.from({ length: 9 }, (_, i) => far(STOP[0] + ((STOP[1] - STOP[0]) * i) / 8)));
    this.struts.ram({ on: null, at: head, foot: new THREE.Vector3(0, low + 0.8 * u, end), side: -1 }, { on: arm, at: new THREE.Vector3(0, -grip, 0.34 * u), foot: new THREE.Vector3(0, -grip, 0.1 * u) }, 0.13 * u, most / 1.8);
  }

  private spot(m: Motion, x: number, z: number) {
    const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    this.p.set(m.position.x + x * cos + z * sin, 0, m.position.z - x * sin + z * cos);
    this.p.y = heightAt(this.p.x, this.p.z);
    return this.p;
  }

  move(dt: number, m: Motion) {
    const { r } = this;
    for (const o of this.wheels) {
      let y = -Infinity;
      for (const k of [-0.5, -0.25, 0, 0.25, 0.5]) y = Math.max(y, this.spot(m, o.x, k * r).y - r * (1 - Math.sqrt(1 - k * k)));
      o.y += (y - o.y) * (this.fresh ? 1 : Math.min(1, dt * 24));
      const run = (m.speed - m.turn * o.x) * dt;
      o.rolled += run / r;
      o.marked += Math.abs(run);
      if (o.marked > this.wide * 0.6) {
        o.marked = 0;
        if (Math.abs(m.air ?? 0) < 0.3) this.onStep(this.spot(m, o.x, 0), this.wide, this.wide * 0.7);
      }
    }
    // La caisse est un pendule : elle part en arrière au démarrage, en avant au freinage.
    const push = dt > 0 && !this.fresh ? THREE.MathUtils.clamp((m.speed - this.before) / dt, -9, 9) : 0;
    this.before = m.speed;
    this.fresh = false;
    const pull = 9 / Math.max(2.5, r * 0.6);
    this.rate += (-this.swing * pull * 1.6 - this.rate * 0.9 - push * 0.075 * pull) * dt;
    this.swing = THREE.MathUtils.clamp(this.swing + this.rate * dt, -0.42, 0.42);
    const [right, left] = [this.wheels[0].y, this.wheels[1].y];
    const sink = 0.12 * this.wide;
    return { height: (left + right) / 2 + r - sink - this.axle, pitch: this.swing, roll: Math.atan2(left - right, this.wheels[1].x - this.wheels[0].x) };
  }

  pose(dt: number, m: Motion) {
    const { r } = this;
    for (const o of this.wheels) {
      const turn = o.rolled - m.body.rotation.x;
      o.object.position.set(o.x, this.axle, 0);
      o.object.rotation.x = turn;
      o.pinion.position.set(o.x - o.side * this.wide * 0.72, this.axle + Math.cos(MESH) * r * (RING + COG), Math.sin(MESH) * r * (RING + COG));
      // Dents dans les creux, et à l'envers de la roue.
      o.pinion.rotation.x = MESH + Math.PI - Math.PI / TEETH + (CROWN / TEETH) * (MESH - turn);
    }
    const { tail, from } = this;
    if (tail) {
      const back = from.z - (m.stretch ?? 0);
      // On cherche l'angle où la roulette touche le sable ; le bras garde sa longueur.
      let a = tail.angle;
      for (let i = 0; i < 4; i++) {
        const world = m.body.localToWorld(this.p.set(0, from.y - Math.sin(a) * tail.long, back - Math.cos(a) * tail.long));
        const gap = world.y - heightAt(world.x, world.z) - (m.air ?? 0) - tail.r * 0.92;
        a = THREE.MathUtils.clamp(a + gap / (tail.long * Math.max(0.35, Math.cos(a))), STOP[0], STOP[1]);
      }
      tail.angle = a;
      tail.rolled += (m.speed * dt) / tail.r;
      tail.stern.position.z = back - from.z;
      tail.arm.position.set(0, from.y, back);
      tail.arm.rotation.x = Math.PI / 2 - a;
      tail.roller.position.set(0, from.y - Math.sin(a) * tail.long, back - Math.cos(a) * tail.long);
      tail.roller.rotation.x = tail.rolled;
    }
    this.struts.update(m.stretch);
  }
}

/** Peinture fraîche : ces bras ne ressemblent à rien d'autre sur la machine. */
const [PAINT, RED] = [metal('#8a5200', 0.3), metal('#7a1408', 0.3)];

/** Un ressort de wagon, haut d'un mètre : on l'écrase en changeant son échelle. */
function coil(b: Batch, r: number, wire: number, turns: number, mat: Mat) {
  const n = turns * 10;
  b.tube(Array.from({ length: n + 1 }, (_, i): V3 => [Math.cos((i / 10) * Math.PI * 2) * r, i / n, Math.sin((i / 10) * Math.PI * 2) * r]), [wire], mat, n, 6);
}

/** Un vérin posé entre deux points : le fourreau part du bas, la tige du haut, et chaque étage sort du précédent. */
interface Ram {
  stages: THREE.Group[];
  /** Longueur d'un étage. */
  long: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
}

/** La caisse quitte son train et monte sur une table à ciseaux géante, qu'elle peut détendre d'un coup. */
export class Scissors implements Shape {
  readonly cab: THREE.Group;
  readonly frame = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly keep: Shape['keep'] = [];
  readonly spec: ScissorSpec;
  /** Tout ce qui penche d'un bloc autour de l'axe du châssis : rails du bas, bras, berceau. */
  readonly tower = new THREE.Group();
  /** Le berceau : les rails du haut et les longerons qui portent la caisse. */
  private top: THREE.Group;
  /** Les bras, un lot par sens : chaque X en prend un de chaque. */
  private arms: THREE.InstancedMesh[];
  private faces: { at: THREE.Matrix4 }[];
  private tubes: THREE.InstancedMesh;
  private rams: Ram[];
  private jacks: Ram[];
  private springs: THREE.InstancedMesh;
  private perches: THREE.Vector3[];
  private plan: Plan;
  private lift: number;
  /** Détente au-delà du repos, en mètres. */
  private extend = 0;
  private o = new THREE.Object3D();
  private m = new THREE.Matrix4();
  private n = new THREE.Matrix4();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private one = new THREE.Vector3(1, 1, 1);

  constructor(plan: Plan, _team: string, seed: number) {
    const stock = (this.plan = plan.stock!);
    const { w, h, u } = stock;
    const { l } = plan;
    const spec = (this.spec = scissorSpec(stock));
    const { deck, arm, pivot, foot } = spec;
    this.lift = spec.lift;
    const rng = seeded(seed);
    // Un grand X devant, un derrière : la caméra suit la machine, c'est ce qu'elle voit.
    // Devant passe le bras du filtre : la tour s'arrête avant lui.
    const half = Math.min(arm / 2 + 0.44 * u, Math.max(0.8 * u, l / 2 - 1.05 * u));
    const side = w * 0.31;
    this.faces = [{ at: placed([0, 0, half]) }, { at: placed([0, 0, -half], [0, Math.PI, 0]) }];
    const eye = 0.27 * u;
    /** Un rail en U où roulent les galets d'une face. */
    const rail = (b: Batch, face: THREE.Matrix4, mat: Mat, up: 1 | -1) => b.at(face, () => {
      const long = arm + eye * 3;
      b.box(long, 0.2 * u, 0.62 * u, riveted(mat, -0.16 * u), [0, -up * (eye + 0.1 * u), 0]);
      // Une seule joue, dehors : dedans passent les tubes qui relient les deux faces.
      b.box(long, 0.34 * u, 0.06 * u, CASTING, [0, -up * (eye - 0.03 * u), 0.3 * u]);
      for (const s of [-1, 1]) {
        b.box(0.16 * u, 0.5 * u, 0.66 * u, STEEL, [s * long * 0.5, -up * eye * 0.6, 0]);
      }
    });
    const girder = Math.min(w * 0.4, side + 0.36 * u);
    /** Les deux gros vérins se croisent au milieu, entre les tubes du centre et ceux qui se resserrent quand tout se déplie. */
    const beside = 0.41 * u;

    this.frame.add(forged(seed, (b) => {
      // Le châssis : ce qui reste de l'ancienne machine, avec ses entrailles à l'air.
      for (const s of [-1, 1]) b.box(0.32 * u, 0.44 * u, l * 1.02, riveted(TAR, -0.18 * u), [s * w * 0.42, deck - 0.2 * u, 0]);
      for (let i = 0; i < 5; i++) b.box(w * 1.02, 0.24 * u, 0.26 * u, i % 2 ? CASTING : IRON, [0, deck - 0.24 * u, (i / 4 - 0.5) * l * 0.92]);
      b.box(w * 0.84, 0.08 * u, l * 0.98, riveted(metal('#4a4a47', 0.7), 0.6 * u), [0, deck - 0.06 * u, 0]);
      // De la mécanique devant et derrière la tour, seulement s'il y a la place.
      const room = Math.min(1.5 * u, l / 2 - half - 0.5 * u);
      if (room > 0.45 * u) for (const [x, z, yaw] of [[-0.24, 1, 1.57], [0.24, 1, 1.57], [-0.24, -1, -1.57], [0.24, -1, -1.57]]) {
        const k = room / 3.6;
        b.at(placed([x * w, deck + 1.25 * k, z * (half + 0.5 * u + room / 2)], [0, -yaw, 0]).multiply(new THREE.Matrix4().makeScale(k, k, k)), () => machinery(b, rng, 2.4, 2.6, Math.min(6, (w * 0.44) / k)));
      }
      // Deux paliers énormes : toute la tour bascule dessus.
      for (const s of [-1, 1]) {
        const x = s * (w * 0.42);
        b.cyl(0.3 * u, 0.3 * u, 0.5 * u, BRASS, [x, pivot, 0], 'x', 20);
        for (const k of [-1, 1]) b.beam([x, deck - 0.1 * u, k * 0.75 * u], [x, pivot, 0], 0.26 * u, CASTING);
        b.box(0.3 * u, 0.2 * u, 1.9 * u, riveted(CASTING, -0.14 * u), [x, deck + 0.04 * u, 0]);
      }
      for (const s of [-1, 1]) for (const z of [-0.5, 0.5]) b.light(0.22 * u, 0.14 * u, 0.05 * u, z > 0 ? '#ffc777' : '#ff2412', 2.4, [s * w * 0.36, deck - 0.18 * u, z * l * 1.03]);
    }, 0.24 * u));

    this.tower.position.y = pivot;
    this.frame.add(this.tower);
    this.tower.add(forged(seed + 7, (b) => {
      // Le lourd cadre du bas, monté sur son axe.
      b.at(placed([0, foot, 0]), () => {
        for (const f of this.faces) rail(b, f.at, YELLOW, 1);
        for (const s of [-1, 1]) b.box(0.4 * u, 0.3 * u, half * 2 + 0.62 * u, riveted(TAR, -0.18 * u), [s * (arm / 2 + eye * 1.6), -eye - 0.12 * u, 0]);
      });
      // Le talon des gros vérins, contre le rail.
      for (const s of [-1, 1]) b.box(0.46 * u, 0.24 * u, 0.44 * u, CASTING, [s * beside, foot - 0.32 * u, s * (half - 0.46 * u)]);
      b.cyl(0.2 * u, 0.2 * u, w * 0.98, CHROME, [0, 0, 0], 'x', 16);
    }, 0.24 * u));
    this.top = forged(seed + 8, (b) => {
      for (const f of this.faces) rail(b, f.at, YELLOW, -1);
      const y = eye + 0.28 * u;
      for (const s of [-1, 1]) {
        b.box(0.34 * u, 0.32 * u, half * 2 + 0.66 * u, riveted(YELLOW, -0.18 * u), [s * girder, y, 0]);
        b.box(w * 0.92, 0.2 * u, 0.3 * u, CASTING, [0, y + 0.02 * u, s * half]);
        b.box(0.46 * u, 0.24 * u, 0.44 * u, CASTING, [-s * beside, 0.32 * u, s * (half - 0.46 * u)]);
      }
      for (const s of [-1, 1]) b.decal('warning', 0.5 * u, 0.5 * u, [0, y, s * (half + 0.33 * u)], [0, s > 0 ? 0 : Math.PI, 0]);
    }, 0.24 * u);
    this.tower.add(this.top);

    // Les bras : dessinés à leur vraie longueur, jamais étirés.
    const blade = (mat: Mat, seedling: number) => {
      const b = new Batch(seeded(seedling));
      const deep = 0.17 * u;
      const tall = 0.46 * u;
      b.box(arm - eye * 1.2, tall, deep, mat, [0, 0, 0]);
      for (const s of [-1, 1]) {
        b.box(arm * 0.05, tall * 1.04, deep * 1.06, TAR, [s * arm * 0.27, 0, 0], [0, 0, 0.5]);
        b.cyl(eye, eye, deep * 1.35, CASTING, [(s * arm) / 2, 0, 0], 'z', 18);
        b.cyl(eye * 0.55, eye * 0.55, deep * 3, CHROME, [(s * arm) / 2, 0, 0], 'z', 14);
      }
      b.cyl(eye * 1.25, eye * 1.25, deep * 1.35, CASTING, [0, 0, 0], 'z', 20);
      b.cyl(eye * 0.7, eye * 0.7, deep * 3.8, BRASS, [0, 0, 0], 'z', 14);
      const mesh = new THREE.InstancedMesh(b.geometry(), grit, this.faces.length * STAGES);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.tower.add(mesh);
      return mesh;
    };
    this.arms = [blade(PAINT, seed + 2), blade(RED, seed + 3)];

    // Des tubes relient les deux faces à chaque axe : les X montent ensemble.
    const tube = new Batch(seeded(seed + 4));
    tube.cyl(0.12 * u, 0.12 * u, half * 2, STEEL, [0, 0, 0], 'z', 14);
    for (const s of [-1, 1]) tube.cyl(0.2 * u, 0.2 * u, 0.2 * u, CASTING, [0, 0, s * (half - 0.42 * u)], 'z', 14);
    this.tubes = new THREE.InstancedMesh(tube.geometry(), grit, STAGES * 3);
    this.tubes.castShadow = this.tubes.receiveShadow = true;
    this.tubes.frustumCulled = false;
    this.tower.add(this.tubes);

    const ram = (seedling: number, long: number, r: number, count: number, sleeve: Mat): THREE.Group[] => Array.from({ length: count }, (_, i) => forged(seedling + i, (b) => {
      const rr = r * (1 - (i * 0.52) / (count - 1));
      b.cyl(rr, rr, long, i ? CHROME : sleeve, [0, -long / 2, 0], 'y', 18);
      b.cyl(rr * 1.18, rr * 1.18, 0.14 * u, CASTING, [0, i === count - 1 ? -0.07 * u : -long + 0.07 * u, 0], 'y', 18);
      if (!i) b.cyl(rr * 1.18, rr * 1.18, 0.14 * u, CASTING, [0, -0.1 * u, 0], 'y', 18);
      // L'œil, au bout qui s'accroche.
      if (!i || i === count - 1) b.cyl(rr * 1.05, rr * 1.05, rr * 1.7, BRASS, [0, 0, 0], 'z', 16);
    }));
    // Deux gros vérins télescopiques croisés : ce sont eux qui poussent. Tassés, ils tiennent d'un bout à l'autre ; dépliés, leurs étages se recouvrent encore.
    const across = half * 2 - u;
    const push = Math.min(arm * 0.7, Math.hypot(across, spec.rest + spec.low + 0.2 * u) * 0.92);
    const count = THREE.MathUtils.clamp(Math.ceil(Math.hypot(across, spec.rest + spec.high + 0.2 * u) / push / 0.9), 3, 6);
    this.rams = [-1, 1].map((s) => ({
      stages: ram(seed + 20 + s * 8, push, 0.2 * u, count, s > 0 ? LAGGING : MINIUM),
      long: push,
      from: new THREE.Vector3(s * beside, foot - 0.1 * u, s * (half - 0.5 * u)),
      to: new THREE.Vector3(s * beside, 0, -s * (half - 0.5 * u)),
    }));
    // Quatre petits, aux coins : ils tiennent la tour quand elle penche.
    const reach = Math.min(arm / 2 + 0.44 * u, half);
    this.jacks = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => ({ stages: ram(seed + 40 + i * 3, 0.2 * u, 0.13 * u, 3, CASTING), long: 0.2 * u, from: new THREE.Vector3(x * w * 0.34, deck, z * reach), to: new THREE.Vector3(x * w * 0.34, foot - eye - 0.1 * u, z * reach) }));
    for (const r of this.rams) this.tower.add(...r.stages);
    for (const r of this.jacks) this.frame.add(...r.stages);

    this.cab = forged(seed + 1, (b) => {
      const y = -h / 2 - 0.08 * u;
      for (const s of [-1, 1]) b.box(0.3 * u, 0.18 * u, l * 0.9, riveted(CASTING, -0.16 * u), [s * girder, y, 0]);
      for (const z of [-0.42, -0.14, 0.14, 0.42]) b.box(w * 0.9, 0.16 * u, 0.24 * u, TAR, [0, y, z * l]);
      b.box(w * 0.7, 0.07 * u, l * 0.88, RUSTY, [0, y + 0.08 * u, 0]);
    });
    this.relief.push(this.cab);
    // La caisse repose sur des ressorts de wagon : ils encaissent ce qui gîte.
    this.perches = [-1, 1].flatMap((s) => [-1, 1].map((z) => new THREE.Vector3(s * girder, 0, z * half)));
    const c = new Batch(seeded(seed + 9));
    coil(c, 0.2 * u, 0.055 * u, 4, CREAM);
    c.cyl(0.07 * u, 0.07 * u, 1, CHROME, [0, 0.5, 0], 'y', 10);
    this.springs = new THREE.InstancedMesh(c.geometry(), grit, this.perches.length);
    this.springs.castShadow = this.springs.receiveShadow = true;
    this.springs.frustumCulled = false;
    this.frame.add(this.springs);
    this.seat = [eye + 0.44 * u, -h / 2 - 0.17 * u];
  }
  /** Hauteur des coupelles des ressorts : sur le berceau, et sous la caisse. */
  private seat: [number, number];

  update(_dt: number, who: Machine, rise: Rise) {
    const { flight } = who;
    this.extend = flight.extend;
    rise.y += flight.extend;
    rise.pitch += flight.lean;
    // Tout en haut, ça se balance : plus c'est long, plus ça bouge.
    const loose = 1 + Math.max(0, flight.extend) / this.spec.rest;
    rise.roll += Math.sin(who.time * 1.7) * 0.014 * loose - THREE.MathUtils.clamp(who.turn, -1, 1) * 0.05 * Math.min(1, Math.abs(who.speed) / 5);
    rise.pitch += Math.sin(who.time * 1.3 + 1) * 0.008 * loose;
  }

  /** Une fois que toutes les transformations ont parlé : la tour penche avec la caisse, et chaque axe tombe juste. */
  stand(rise: Rise) {
    const { spec, o, a, b, m, n } = this;
    const { h } = this.plan;
    const { arm, rest, foot, cradle } = spec;
    const open = rest + this.extend;
    // La caisse tourne autour du palier du châssis, pas autour d'elle-même.
    const reach = foot + open + cradle + h / 2;
    rise.z += Math.sin(rise.pitch) * reach;
    rise.y += (Math.cos(rise.pitch) - 1) * reach;
    this.tower.rotation.x = rise.pitch;
    this.top.position.y = foot + open;

    const stage = open / STAGES;
    const angle = Math.asin(Math.min(0.97, stage / arm));
    const span = (arm / 2) * Math.cos(angle);
    const { u } = this.plan;
    this.arms.forEach((mesh, k) => {
      let i = 0;
      // Chaque sens de bras a son plan : ils se croisent sans se toucher.
      for (const f of this.faces) for (let s = 0; s < STAGES; s++) {
        m.makeRotationZ(k ? -angle : angle).setPosition(0, foot + stage * (s + 0.5), (k ? -0.125 : 0.125) * u);
        mesh.setMatrixAt(i++, n.multiplyMatrices(f.at, m));
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    let i = 0;
    const tube = (y: number, x: number) => this.tubes.setMatrixAt(i++, m.makeTranslation(x, y, 0));
    for (let s = 0; s < STAGES; s++) tube(foot + stage * (s + 0.5), 0);
    for (let s = 1; s <= STAGES; s++) for (const way of [-1, 1]) tube(foot + stage * s, way * span);
    this.tubes.instanceMatrix.needsUpdate = true;

    for (const r of this.rams) {
      r.to.y = foot + open + 0.1 * u;
      this.extendRam(r, r.from, r.to);
    }
    this.tower.updateMatrix();
    for (const r of this.jacks) this.extendRam(r, r.from, a.copy(r.to).applyMatrix4(this.tower.matrix));

    // Les ressorts vont du berceau à la caisse, où que les autres transformations l'aient poussée.
    n.compose(b.set(0, this.lift + rise.y, rise.z), this.q.setFromEuler(this.e.set(rise.pitch, 0, rise.roll)), this.one);
    this.perches.forEach((p, k) => {
      a.set(p.x, foot + open + this.seat[0], p.z).applyMatrix4(this.tower.matrix);
      b.set(p.x, this.seat[1], p.z).applyMatrix4(n);
      aim(o, b, a);
      o.scale.set(1, Math.max(0.02, a.distanceTo(b)), 1);
      o.position.copy(a);
      o.updateMatrix();
      this.springs.setMatrixAt(k, o.matrix);
    });
    this.springs.instanceMatrix.needsUpdate = true;
  }

  /** Répartit les étages d'un vérin entre ses deux bouts. */
  private extendRam({ stages, long }: Ram, from: THREE.Vector3, to: THREE.Vector3) {
    const far = from.distanceTo(to);
    const last = stages.length - 1;
    stages.forEach((g, i) => {
      if (i === last) return aim(g, to, from);
      aim(g, from, to);
      // Un étage du milieu glisse : son pied reste dans le fourreau.
      g.position.lerp(to, (Math.max(0, far - long) * i) / last / far);
    });
  }

  /** Écarts entre les bouts des bras et leurs axes, en mètres : pour vérifier que tout tombe juste. */
  gaps(): number[] {
    const { arm, foot } = this.spec;
    const out: number[] = [];
    const ends = this.arms.map((mesh) => Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, this.m);
      return [-1, 0, 1].map((s) => new THREE.Vector3((s * arm) / 2, 0, 0).applyMatrix4(this.m));
    }));
    // Les deux bras d'un X sont décalés exprès : on ne mesure que dans le plan du X.
    const flat = (p: THREE.Vector3, q: THREE.Vector3) => Math.hypot(p.x - q.x, p.y - q.y);
    for (let f = 0; f < this.faces.length; f++) for (let s = 0; s < STAGES; s++) {
      const [p, q] = ends.map((e) => e[f * STAGES + s]);
      out.push(flat(p[1], q[1]));
      if (s) {
        const [p0, q0] = ends.map((e) => e[f * STAGES + s - 1]);
        out.push(flat(p[0], q0[0]), flat(q[2], p0[2]));
      } else out.push(Math.abs(p[0].y - foot), Math.abs(q[2].y - foot));
      if (s === STAGES - 1) out.push(Math.abs(p[2].y - this.top.position.y), Math.abs(q[0].y - this.top.position.y));
    }
    return out;
  }
}
