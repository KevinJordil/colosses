import * as THREE from 'three';
import { Act, Mode } from '../units/kinds';
import type { Person } from '../units/person';
import { BONES, PARTS, shape, TALL, toolShape, type Part } from './body';
import { Figure } from './figure';

// Le mécano qu'on embauche : le même homme que ceux du bord, le soudeur au masque avec ses deux bouteilles. Debout, il a leur squelette
// et leurs pieds qui ne glissent pas ; en l'air, assommé ou pendu, on plie ses membres selon les angles que donne `look.ts`.

/** Celui des quatre gaillards qu'on embauche. */
const LOOK = 1;

/** Les angles d'un bonhomme, tels que `look.ts` les écrit. */
export interface Bend {
  lean: number;
  roll: number;
  turn: number;
  up: number;
  armL: number;
  armR: number;
  side: number;
  legL: number;
  legR: number;
  spin: number;
}
interface Troop {
  put(matrix: THREE.Matrix4, tint: THREE.Color, close: boolean): void;
}
interface Body {
  figure: Figure;
  /** D'où il part au dernier dessin : sur quel pont, et où. */
  host: number;
  deck: number;
  at: THREE.Vector3;
  seen: number;
  clock: number;
  loose: boolean;
  /** En chute d'une marche : ce qui lui reste à descendre, sa vitesse ; puis l'amorti dans les genoux. */
  lag: number;
  fall: number;
  high: number;
  soft: number;
  /** Passage d'une façon de bouger à l'autre : la pose d'avant s'efface en un clin d'œil. */
  fade: number;
  from: THREE.Matrix4[];
  /** Bout de l'outil, dans le monde. */
  tip: THREE.Vector3;
}

const Y = new THREE.Vector3(0, 1, 0);
const [a, b, c, p0, p1, s0, s1] = Array.from({ length: 7 }, () => new THREE.Vector3());
const [q0, q1] = Array.from({ length: 2 }, () => new THREE.Quaternion());
const [root, world, mat, was, hip, chest, joint] = Array.from({ length: 7 }, () => new THREE.Matrix4());
const e = new THREE.Euler();
const mats = PARTS.map(() => new THREE.Matrix4());
const UPRIGHT = new Set<Act>([Act.idle, Act.walk, Act.run, Act.fix, Act.hit, Act.smash, Act.cheer, Act.rise]);

export class Hired {
  private troops: Troop[];
  private wrench: Troop;
  private torch: Troop;
  private known = new WeakMap<Person, Body>();

  /** `herd` range une forme répétée ; droite et gauche partagent la leur quand elles sont pareilles. */
  constructor(herd: (geo: THREE.BufferGeometry, max: number) => Troop, most: number) {
    const made = new Map<THREE.BufferGeometry, Troop>();
    this.troops = PARTS.filter((p) => p !== 'tool').map((p) => {
      const geo = shape(p as Exclude<Part, 'tool'>, LOOK);
      return made.get(geo) ?? made.set(geo, herd(geo, most * 2)).get(geo)!;
    });
    this.wrench = herd(toolShape('cle'), most);
    this.torch = herd(toolShape('chalumeau'), most);
  }

  /** Où brûle son chalumeau. */
  tip(u: Person) {
    return this.known.get(u)?.tip;
  }

  draw(u: Person, o: Bend, tint: THREE.Color, close: boolean, time: number) {
    let body = this.known.get(u);
    if (!body) {
      const figure = Figure.of(u.tall);
      figure.tool = 'cle';
      this.known.set(u, (body = { figure, host: -2, deck: -1, at: new THREE.Vector3(), seen: time, clock: 0, loose: false, lag: 0, fall: 0, high: 0, soft: 0, fade: 0, from: PARTS.map(() => new THREE.Matrix4()), tip: new THREE.Vector3() }));
    }
    const dt = Math.min(0.05, Math.max(0, time - body.seen));
    const gap = time - body.seen > 0.3;
    body.seen = time;
    body.clock += dt;
    const loose = !UPRIGHT.has(u.act) || u.mode === Mode.air || u.mode === Mode.rope;
    if (loose !== body.loose && !gap) {
      body.fade = 1;
      for (let i = 0; i < mats.length; i++) body.from[i].copy(body.figure.mats[i]);
    }
    if (loose) this.limp(u, o, body);
    else this.stand(u, o, body, dt, gap || body.loose);
    body.loose = loose;
    // Ses cotes sont prises autour de lui : on les ramène là où il est vraiment.
    const { figure: g } = body;
    world.makeRotationY(u.face - u.yaw).setPosition(u.p);
    if (!loose) world.multiply(mat.makeTranslation(-g.pos.x, body.high - g.pos.y, -g.pos.z));
    if (body.fade > 0) body.fade = Math.max(0, body.fade - dt / 0.18);
    const w = body.fade * body.fade * (3 - 2 * body.fade);
    for (let i = 0; i < mats.length; i++) {
      mat.copy(g.mats[i]);
      if (w > 0) {
        was.copy(body.from[i]).decompose(p0, q0, s0);
        // La pose d'avant était dans l'autre repère : autour de lui, ou sur le pont.
        if (body.loose) p0.sub(g.pos);
        else p0.add(g.pos);
        mat.decompose(p1, q1, s1);
        mat.compose(p1.lerp(p0, w * +(p0.distanceTo(p1) < 2 * u.tall)), q1.slerp(q0, w), s1);
      }
      mat.premultiply(world);
      (i < this.troops.length ? this.troops[i] : g.tool === 'chalumeau' ? this.torch : this.wrench).put(mat, tint, close);
    }
    body.tip.copy(g.tip).applyMatrix4(world);
  }

  /** Sur ses pieds, dans le repère du pont : ce que fait la machine ne fait pas glisser ses semelles. */
  private stand(u: Person, o: Bend, body: Body, dt: number, anew: boolean) {
    const { figure: g, at } = body;
    const { x, y, z } = u.at;
    const far = Math.hypot(x - at.x, y - at.y, z - at.z);
    // Le jeu le descend d'une marche en deux images ; lui, il tombe, et il amortit.
    const drop = at.y - y;
    if (anew || u.at.host !== body.host || u.at.deck !== body.deck || far > 1.6 * u.tall) {
      g.put(a.set(x, y, z), u.yaw);
      body.lag = body.fall = 0;
    } else if (drop > 0.08 * u.tall) body.lag = Math.min(body.lag + drop, 1.5 * u.tall);
    if (body.lag > 0) {
      body.fall += 11 * u.tall * dt;
      body.lag -= body.fall * dt;
      if (body.lag <= 0) body.lag = 0, body.soft = Math.min(1, body.fall / (3 * u.tall)), body.fall = 0;
    } else body.soft = Math.max(0, body.soft - dt * 3);
    if (dt > 0 && !anew) g.vel.set((x - at.x) / dt, 0, (z - at.z) / dt).clampLength(0, 4 * u.tall);
    at.set(x, y, z);
    body.host = u.at.host;
    body.deck = u.at.deck;
    g.pos.copy(at);
    // En l'air, sa position est celle du bassin, et les pieds ne tiennent plus à rien.
    g.footwork = body.lag > 0 ? 'vide' : 'sol';
    body.high = body.lag > 0 ? body.lag + 0.5 * u.tall : 0;
    g.pos.y += body.high;
    g.yaw = u.yaw;
    g.kneel = g.crouch = g.wipe = g.guard = g.twist = g.glance = 0;
    g.lean = 0;
    g.stance = 1;
    g.crouch = 0.35 * body.soft;
    g.look = null;
    const T = u.tall;
    const fwd = b.set(Math.sin(u.yaw), 0, Math.cos(u.yaw));
    const want = u.act === Act.fix ? 'chalumeau' : 'cle';
    // L'outil change dans son dos, pas dans sa main.
    const busy = u.act === Act.fix || u.act === Act.hit || u.act === Act.smash;
    if (g.tool !== want && busy) {
      g.held = Math.max(0, g.held - dt * 6);
      if (g.held === 0) g.tool = want;
    } else g.held = THREE.MathUtils.clamp(g.held + dt * (busy ? 6 : -4), 0, 1);
    if (u.act === Act.fix) {
      // Un genou au sol, il soude la tôle devant lui.
      g.kneel = 1;
      g.lean = 0.16;
      c.copy(at).addScaledVector(fwd, 0.4 * T);
      c.x += Math.sin(body.clock * 1.1) * 0.05 * T;
      g.look = c;
      g.labour('chalumeau', c, Y, body.clock, dt);
    } else if (u.act === Act.hit || u.act === Act.smash) {
      // La clé à deux mains : par-dessus l'épaule, puis en bas de tout son poids.
      const up = THREE.MathUtils.clamp((o.armR + 2.9) / 2.4, 0, 1);
      const angle = 2.5 - up * 2.1;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      c.copy(at).addScaledVector(fwd, (0.1 + sin * 0.24) * T).addScaledVector(Y, (0.66 - cos * 0.17) * T);
      const along = a.copy(fwd).multiplyScalar(Math.sin(angle + 0.5)).addScaledVector(Y, -Math.cos(angle + 0.5));
      const back = p0.copy(fwd).multiplyScalar(Math.cos(angle + 0.5)).addScaledVector(Y, Math.sin(angle + 0.5));
      g.grab(1, 'coup', c, back, along);
      g.grab(0, 'coup', c.addScaledVector(along, -0.09 * T), back, along);
      g.lean = o.lean * 0.6;
      g.crouch = 0.25 * up;
      g.stance = 1.6;
    } else {
      g.free(0), g.free(1);
      if (u.act === Act.cheer || u.act === Act.rise) g.guard = u.act === Act.cheer ? 1 : 0;
      else if (u.act === Act.idle) {
        g.wipe = Math.sin(body.clock * 0.35 + u.id) > 0.35 ? 1 : 0;
        g.glance = Math.sin(body.clock * 0.5 + u.id) * 0.7;
      }
    }
    g.update(dt);
  }

  /** En l'air, à terre, pendu : chaque membre à son angle, coudes et genoux pliés. */
  private limp(u: Person, o: Bend, { figure: g }: Body) {
    const s = u.tall / TALL;
    const { mats: out } = g;
    root.makeRotationY(u.yaw + o.turn);
    if (o.spin || o.roll) root.multiply(mat.makeRotationFromEuler(e.set(o.spin, 0, o.roll)).setPosition(0, 0.8, 0)).multiply(mat.makeTranslation(0, -0.8, 0));
    root.premultiply(mat.makeScale(s, s, s));
    root.elements[13] += (o.up * u.tall) / 2;
    const flat = u.act === Act.dead || u.act === Act.down;
    if (flat) root.multiply(mat.makeRotationX(o.lean).setPosition(0, 0.12, 0)).multiply(mat.makeTranslation(0, -0.12, 0));
    const lean = flat ? 0 : o.lean;
    out[0].copy(hip.copy(root).multiply(mat.makeTranslation(0, BONES.hip, 0)).multiply(mat.makeRotationX(lean * 0.4)));
    out[1].copy(chest.copy(hip).multiply(mat.makeRotationX(lean * 0.6).setPosition(0, BONES.waist, 0)));
    out[2].copy(chest).multiply(mat.makeRotationX(-lean * 0.5).setPosition(0, BONES.neck, 0.008));
    for (const i of [0, 1] as const) {
      const w = i ? -1 : 1;
      const swing = i ? o.armR : o.armL, bent = 0.35 + 0.35 * Math.max(0, Math.sin(-swing));
      joint.copy(chest).multiply(mat.makeRotationFromEuler(e.set(swing + bent * 0.4, 0, w * (0.1 + Math.abs(o.side)))).setPosition(w * BONES.shoulderX, BONES.shoulder, 0));
      out[3 + i].copy(joint);
      out[5 + i].copy(joint.multiply(mat.makeRotationX(-bent).setPosition(0, -BONES.arm, 0)));
      out[7 + i].copy(joint.multiply(mat.makeTranslation(0, -BONES.forearm, 0)));
      const lift = i ? o.legR : o.legL, knee = 0.2 + 1.1 * Math.max(0, -lift) + 0.4 * Math.max(0, lift);
      joint.copy(hip).multiply(mat.makeRotationX(lift).setPosition(w * BONES.hipX, 0, 0));
      out[9 + i].copy(joint);
      out[11 + i].copy(joint.multiply(mat.makeRotationX(knee).setPosition(0, -BONES.thigh, 0)));
      out[13 + i].copy(joint.multiply(mat.makeRotationX(0.15).setPosition(0, -BONES.shin, 0)));
    }
    // La clé reste sanglée dans le dos.
    g.tool = 'cle';
    out[15].copy(chest).multiply(mat.makeRotationFromEuler(e.set(Math.PI / 2, 0, -0.5)).setPosition(0.1, 0.4, -0.31));
    g.tip.set(0, 0, 0);
  }
}
