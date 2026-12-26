import * as THREE from 'three';
import { TALL, type Tool, TOOLS } from './crew/body';
import { Cast } from './crew/cast';
import { Figure, frame } from './crew/figure';
import { clearance } from './crew/gait';
import { Footing, REACH, type Brink, type Hatch, type Ladder, type Post, type Rail, type Site } from './crew/footing';
import { ABOVE, jib, RAILS, RUNG, works, wreck, type Trouble } from './crew/works';
import { grit } from './materials';
import { Batch, matte } from './parts';
import { seeded } from './random';

export type { Site } from './crew/footing';

/** Le pont où vit l'équipage, et combien ils sont. */
export interface Lodging extends Site {
  /** Taille d'un homme, en mètres du monde. */
  tall: number;
  headcount: number;
  team: string;
  seed: number;
}

// En hauteurs d'homme par seconde.
const WALK = 0.62;
const RUN = 1.45;
const CLIMB = 0.5;
const HOIST = 0.42;
/** Relevé des ponts : temps qu'on y passe par image, pour toutes les machines ensemble. */
const SURVEY = 1.4;
/** Secondes entre deux relevés d'une même machine. */
const PAUSE = 5;
const REPAIR: Record<Trouble, number> = { fuite: 7, tole: 6, fissure: 8, palier: 5, cendres: 9 };
const FIX: Record<Trouble, Tool> = { fuite: 'cle', tole: 'marteau', fissure: 'chalumeau', palier: 'burette', cendres: 'pelle' };
/** Ce que chaque gaillard sait faire. Seul à bord, on sait tout faire. */
const TRADES: readonly Tool[][] = [['marteau', 'cle'], ['chalumeau', 'marteau'], ['burette', 'cle'], ['pelle', 'marteau']];

/** Ce qu'il y a à réparer. */
interface Damage {
  kind: Trouble;
  /** Où il se tient, et la potence s'il faut descendre. */
  node: number;
  brink: Brink | null;
  at: THREE.Vector3;
  normal: THREE.Vector3;
  /** Ce qu'il reste : 1 à l'arrivée, 0 réparé. */
  left: number;
  /** 0 à 1 : il apparaît, puis s'efface longtemps après. */
  grown: number;
  gone: boolean;
  age: number;
  owner: Man | null;
  body: THREE.Group;
  moving: THREE.Group | null;
  puff: number;
}

/** Un bout de chemin : à pied jusqu'à un nœud, ou par une échelle. */
interface Leg {
  node: number;
  ladder: Ladder | null;
}
type Job = 'rien' | 'reparer' | 'corde' | 'assurer' | 'accoude' | 'essuyer' | 'regarder';

interface Man {
  figure: Figure;
  cast: Cast;
  tools: readonly Tool[];
  node: number;
  legs: Leg[];
  /** Avancée sur l'échelle ou au bout de la corde, en hauteurs d'homme. */
  along: number;
  /** Sort par la trappe : profondeur qui reste. */
  below: number;
  out: boolean;
  job: Job;
  wait: number;
  damage: Damage | null;
  rail: Rail | null;
  brink: Brink | null;
  speed: number;
  clock: number;
  /** Outil qu'il veut, et où en est l'échange. */
  want: Tool | null;
  swap: number;
  haste: number;
  /** Il s'écarte d'un bond : départ, arrivée, avancée. */
  hop: { from: THREE.Vector3; to: number; t: number } | null;
  stuck: number;
}

/** Un seul équipage relève son pont à la fois. */
const queue: Crew[] = [];
let spent = 0;
let stamp = -1;

const UP = new THREE.Vector3(0, 1, 0);
const [a, b, c, d, dir, side, hit, norm] = Array.from({ length: 8 }, () => new THREE.Vector3());
const q = new THREE.Quaternion();
const inv = new THREE.Matrix4();
const flat = { x: 0, y: 0, z: 0, pitch: 0, roll: 0 };
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * L'équipage : ceux qui vivent sur la machine et la gardent en état. Rien de ce qu'ils font ne change la partie.
 * Ils marchent sur de la vraie tôle (`Footing`), réparent de vrais petits dégâts, et se tiennent quand ça secoue.
 */
export class Crew {
  readonly group = new THREE.Group();
  /** Échelles, passerelles, potences : de la ferraille comme le reste, à part pour qu'on puisse y marcher. */
  readonly works = new THREE.Group();
  /** Étincelle de soudure, coup de marteau, vapeur, fumée : en coordonnées de `group`. */
  onWeld: (at: THREE.Vector3) => void = () => {};
  onKnock: (at: THREE.Vector3) => void = () => {};
  onSteam: (at: THREE.Vector3, way: THREE.Vector3, dark: boolean, size: number) => void = () => {};
  readonly footing: Footing;
  readonly men: Man[] = [];
  readonly damages: Damage[] = [];
  private rng: () => number;
  private work: Generator<undefined, void> | null = null;
  private since = PAUSE;
  private wanted = true;
  private alive = 0;
  private hatches: Hatch[] = [];
  /** Ce que `works` montre en ce moment. */
  private drawn = '';
  private ropes: THREE.Mesh[] = [];
  /** État de la machine, 1 : entière. */
  private health = 1;
  private hurt = { side: 0, for: 0 };
  // Ce que ressent le pont.
  private last = new THREE.Vector3();
  private pace = new THREE.Vector3();
  private push = new THREE.Vector3();
  private slosh = new THREE.Vector3();
  private slide = new THREE.Vector3();
  private shake = 0;
  private felt = false;
  private up = new THREE.Vector3(0, 1, 0);

  constructor(readonly home: Lodging) {
    this.rng = seeded(home.seed);
    this.footing = new Footing({ ...home, skip: () => [...home.skip(), this.group, this.works] }, home.tall, home.headcount);
    const { tall, headcount } = home;
    const start = Math.floor(this.rng() * 4);
    for (let i = 0; i < headcount; i++) {
      const look = (start + i) % 4;
      const tools = headcount < 3 ? TOOLS : [...TRADES[look], ...(i === 3 ? (['burette', 'cle'] as const) : [])];
      const size = 0.96 + this.rng() * 0.08;
      const figure = Figure.of(tall * size);
      const cast = new Cast(look, tools, home.team);
      cast.group.visible = false;
      figure.tool = tools[0];
      this.group.add(cast.group);
      const man: Man = { figure, cast, tools, node: -1, legs: [], along: 0, below: 1.15, out: false, job: 'rien', wait: 0.4 + i * 1.6, damage: null, rail: null, brink: null, speed: 0, clock: this.rng() * 5, want: null, swap: 0, haste: 0, hop: null, stuck: 0 };
      figure.place = (foot, p, turned, yaw) => this.place(man, foot, p, turned, yaw);
      this.men.push(man);
    }
    // Trois brins : celui qui pend, celui que tient l'autre, et de la poulie au treuil.
    const rope = new Batch(seeded(1));
    rope.cyl(0.5, 0.5, 1, matte('#8a7350'), [0, 0.5, 0], 'y', 6);
    const g = rope.geometry();
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(i ? g.clone() : g, grit);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.visible = false;
      this.group.add(m);
      this.ropes.push(m);
    }
  }

  // ------------------------------------------------------------ Ce que la machine leur dit

  /** Le pont a changé : on le relit. */
  shuffle() {
    this.wanted = true;
    this.since = Math.max(this.since, PAUSE - 0.5);
  }

  /** Un choc : `x`, `z`, d'où il pousse, dans le repère du pont. */
  shock(x: number, z: number, force: number) {
    this.shake = Math.min(1.6, this.shake + 0.35 + force * 0.5);
    this.slide.x += THREE.MathUtils.clamp(x * force, -1, 1) * 0.35 * this.home.tall;
    this.slide.z += THREE.MathUtils.clamp(z * force, -1, 1) * 0.35 * this.home.tall;
    // Ça poussait vers la gauche : le coup vient de la droite.
    if (force > 0.25 && Math.abs(x) + Math.abs(z) > 0.1) {
      this.hurt.side = Math.abs(x) > 0.3 * Math.abs(z) ? -Math.sign(x) : this.hurt.side;
      this.hurt.for = 14;
    }
  }

  /** De 0 à 1 : ce qui reste de coque. */
  feel(health: number) {
    if (health < this.health - 0.004) this.hurt.for = Math.max(this.hurt.for, 12);
    this.health = health;
  }

  /** Quelqu'un à moins de `r` de là ? */
  meets(x: number, y: number, z: number, r: number) {
    const { tall } = this.home;
    for (const { out, figure: { pos } } of this.men) if (out && Math.abs(pos.y - y) < tall && Math.hypot(pos.x - x, pos.z - z) < r + 0.2 * tall) return true;
    return false;
  }

  // ------------------------------------------------------------ Le relevé

  private survey(dt: number) {
    const { footing: f } = this;
    this.since += dt;
    if ((this.wanted || f.stale) && !this.work && this.since > PAUSE && !queue.includes(this)) queue.push(this);
    const start = performance.now();
    this.alive = start;
    if (queue.length && start - queue[0].alive > 400) {
      // Sa machine n'est plus là, ou ne bouge plus : au suivant.
      queue[0].work = null;
      queue.shift();
    }
    if (queue[0] !== this) return;
    if (!this.work) this.work = f.survey();
    while (spent < SURVEY) {
      const now = performance.now();
      const { done } = this.work.next();
      spent += performance.now() - now;
      if (!done && performance.now() - start < SURVEY) continue;
      if (!done) return;
      queue.shift();
      this.work = null;
      this.since = 0;
      this.wanted = false;
      if (f.ready) this.settle();
      return;
    }
  }

  /** Le pont vient d'être relu : chacun retrouve où il est, et ce qui n'a plus de support s'en va. */
  private settle() {
    const { footing: f, works: old } = this;
    this.hatches = f.hatches.slice(0, Math.max(1, this.men.length - 1));
    // La même ferraille au même endroit : on n'y touche pas.
    const plan = JSON.stringify([f.stages, f.ladders.map((l) => [f.nodes[l.low], f.nodes[l.high]].map((n) => [n.x, n.y, n.z])), f.brinks.map((k) => [k.foot, k.out, k.dx]), this.hatches.map((h) => [f.nodes[h.node].x, f.nodes[h.node].y, f.nodes[h.node].z, h.lid])]);
    if (plan !== this.drawn) {
      this.drawn = plan;
      old.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
      old.clear();
      old.add(works(f, this.hatches));
    }
    for (const o of this.damages) {
      if (o.brink || !this.still(o)) this.drop(o);
      else {
        o.node = f.nearest(o.at.x, o.at.y, o.at.z, (n) => this.stand(o, n), this.home.tall * 1.2);
        if (o.node < 0) this.drop(o);
      }
    }
    for (const m of this.men) {
      this.quit(m);
      if (!m.out) continue;
      if (m.below > 0) {
        // À moitié sorti : la trappe est toujours là, ou il redescend.
        const h = this.hatches.find((o) => Math.hypot(f.nodes[o.node].x - m.figure.pos.x, f.nodes[o.node].z - m.figure.pos.z) < 0.05 * this.home.tall);
        if (h) m.node = h.node;
        else this.hide(m);
      } else this.land(m);
    }
  }

  /** Le nœud d'où l'on peut réparer ce dégât. */
  private stand(o: Damage, n: number) {
    const { tall } = this.home;
    const p = this.footing.nodes[n];
    const far = Math.hypot(p.x - o.at.x, p.z - o.at.z);
    if (far < 0.26 * tall || far > 0.5 * tall) return false;
    if (o.normal.y > 0.7) return Math.abs(p.y - o.at.y) < 0.04 * tall;
    const h = (o.at.y - p.y) / tall;
    return h > 0.24 && h < 0.86 && ((p.x - o.at.x) * o.normal.x + (p.z - o.at.z) * o.normal.z) / far > 0.75;
  }

  /** La tôle est-elle toujours là, derrière ce dégât ? */
  private still(o: Damage) {
    a.copy(o.at).addScaledVector(o.normal, 0.1 * this.home.tall);
    b.copy(o.normal).negate();
    return this.footing.touch(a, b, 0.2 * this.home.tall, hit, norm) && hit.distanceTo(o.at) < 0.03 * this.home.tall;
  }

  /** Il est quelque part : sur quel nœud ? Au pire, il saute au plus proche. */
  private land(m: Man) {
    const { footing: f, home: { tall } } = this;
    const { pos } = m.figure;
    const here = f.nearest(pos.x, pos.y, pos.z, undefined, 0.16 * tall);
    if (here >= 0 && Math.abs(f.nodes[here].y - pos.y) < 0.06 * tall && m.figure.footwork === 'sol') {
      m.node = here;
      m.legs = [{ node: here, ladder: null }];
      return;
    }
    const near = f.nearest(pos.x, pos.y, pos.z, (n) => f.sizes[f.nodes[n].region] > 3, 3 * tall);
    if (near >= 0) this.leap(m, near);
    else this.hide(m);
  }

  private leap(m: Man, to: number) {
    m.figure.footwork = 'vide';
    m.figure.free(0);
    m.figure.free(1);
    m.legs = [];
    m.node = to;
    m.speed = 0;
    // De là où est son bassin, debout, pendu ou à l'échelle.
    m.figure.pos.setFromMatrixPosition(m.figure.mats[0]);
    m.hop = { from: m.figure.pos.clone().addScaledVector(UP, -0.5 * this.home.tall), to, t: 0 };
  }

  /** Plus rien où mettre les pieds : il rentre dans la caisse, et ressortira par la trappe. */
  private hide(m: Man) {
    m.out = false;
    m.hop = null;
    m.below = 1.15;
    m.wait = 1 + this.rng() * 2;
    m.cast.group.visible = false;
  }

  // ------------------------------------------------------------ Les dégâts

  private drop(o: Damage) {
    if (o.owner) this.quit(o.owner);
    o.gone = true;
  }

  /** Quelque chose lâche, à portée de quelqu'un. `where` : de quel bord. */
  private fail(where: number) {
    const { footing: f, damages, home: { tall } } = this;
    const { posts, nodes } = f;
    const camps = new Set(this.men.filter((m) => m.out && m.node >= 0).map((m) => f.camp(m.node)));
    if (!camps.size || !posts.length) return;
    let best: Post | null = null;
    let most = -Infinity;
    for (let i = 0; i < 40; i++) {
      const p = posts[Math.floor(this.rng() * posts.length)];
      const n = nodes[p.node];
      if (n.shut || !camps.has(f.camp(p.node)) || !f.safe(n.x, n.y, n.z)) continue;
      let near = Infinity;
      for (const o of damages) near = Math.min(near, Math.hypot(o.at.x - p.x, o.at.y - p.y, o.at.z - p.z));
      for (const m of this.men) near = Math.min(near, 0.6 * tall + m.figure.pos.distanceTo(a.set(n.x, n.y, n.z)));
      if (near < 0.8 * tall || this.hatches.some((h) => Math.hypot(nodes[h.node].x - p.x, nodes[h.node].z - p.z) < 0.3 * tall)) continue;
      // Plutôt un mur que le pont, plutôt dehors que caché, plutôt du bord touché.
      const score = (p.floor ? 0 : 1.1) + (n.open ? 1.2 : 0) + Math.min(near / tall, 3) * 0.2 + (where ? Math.sign(p.x) * where : 0) * 1.5 + this.rng();
      if (score > most) [best, most] = [p, score];
    }
    if (!best) return;
    const n = nodes[best.node];
    if (best.floor) {
      a.set(best.x, best.y + 0.25 * tall, best.z);
      b.set(0, -1, 0);
    } else {
      a.set(n.x, best.y, n.z);
      b.set(best.dx, 0, best.dz);
    }
    if (!f.touch(a, b, 0.55 * tall, hit, norm)) return;
    if (best.floor ? norm.y < 0.97 || Math.abs(hit.y - best.y) > 0.03 * tall : Math.abs(norm.y) > 0.7 || -(norm.x * best.dx + norm.z * best.dz) < 0.6) return;
    if (!best.floor) {
      // Une vraie tôle, pas un tuyau : quatre points autour, au même niveau.
      side.crossVectors(norm, UP).normalize();
      for (const [u, v] of [[-0.08, 0], [0.08, 0], [0, 0.09], [0, -0.09]]) {
        c.copy(hit).addScaledVector(side, u * tall).addScaledVector(UP, v * tall).addScaledVector(norm, 0.1 * tall);
        d.copy(norm).negate();
        const [at, way] = [hit.clone(), norm.clone()];
        const ok = f.touch(c, d, 0.16 * tall, hit, norm) && Math.abs(hit.clone().sub(at).dot(way)) < 0.035 * tall;
        hit.copy(at);
        norm.copy(way);
        if (!ok) return;
      }
    }
    const kinds: Trouble[] = best.floor ? ['cendres', 'cendres', 'tole', 'fissure'] : ['fuite', 'fuite', 'tole', 'fissure', 'palier'];
    const known = kinds.filter((k) => this.men.some((m) => m.tools.includes(FIX[k])));
    this.add(known[Math.floor(this.rng() * known.length)], hit, norm, best.node, null);
  }

  /** Une brèche au flanc, sous le bord : il faudra descendre. */
  private breach(where: number) {
    const { footing: f, home: { tall }, damages } = this;
    if (this.men.length < 3 || damages.some((o) => o.brink && !o.gone && o.left > 0)) return;
    const k = f.brinks.find((o) => o.dx === where) ?? f.brinks[0];
    if (!k || f.nodes[k.edge].shut || f.nodes[k.mate].shut) return;
    const e = f.nodes[k.edge];
    const deep = Math.max(k.low, e.y - 1.6 * tall);
    for (let i = 0; i < 6; i++) {
      const y = THREE.MathUtils.lerp(e.y - 0.45 * tall, deep, i / 5) + 0.2 * tall;
      a.set(e.x + k.dx * k.out, y, e.z);
      b.set(-k.dx, 0, -k.dz);
      if (!f.touch(a, b, 0.6 * tall, hit, norm) || norm.x * k.dx + norm.z * k.dz < 0.6 || hit.distanceTo(a) < 0.24 * tall) continue;
      return this.add(this.rng() < 0.6 ? 'fissure' : 'tole', hit, norm, k.edge, k);
    }
  }

  private add(kind: Trouble, at: THREE.Vector3, normal: THREE.Vector3, node: number, brink: Brink | null) {
    const { tall } = this.home;
    const { still, moving } = wreck(kind);
    const body = new THREE.Group();
    body.add(still);
    if (moving) body.add(moving);
    if (kind === 'tole') moving!.position.set(0, 0.012, 0.115);
    body.position.copy(at).addScaledVector(normal, 0.004 * tall);
    // Le haut du dégât suit le haut du mur ; au sol, il se place face à celui qui vient.
    if (normal.y > 0.7) a.set(at.x - this.footing.nodes[node].x, 0, at.z - this.footing.nodes[node].z);
    else a.copy(UP);
    frame(normal, a, body.quaternion);
    body.scale.setScalar(0.001);
    this.group.add(body);
    this.damages.push({ kind, node, brink, at: at.clone(), normal: normal.clone(), left: 1, grown: 0, gone: false, age: 0, owner: null, body, moving, puff: 0 });
  }

  private wear(dt: number, time: number) {
    const { damages, home: { tall } } = this;
    for (let i = damages.length - 1; i >= 0; i--) {
      const o = damages[i];
      o.age = o.left <= 0 ? o.age + dt : 0;
      if (o.age > 16) o.gone = true;
      o.grown = THREE.MathUtils.clamp(o.grown + dt * (o.gone ? -1.6 : 1.8), 0, 1);
      if (o.gone && o.grown <= 0) {
        this.group.remove(o.body);
        o.body.traverse((m) => (m as THREE.Mesh).isMesh && (m as THREE.Mesh).geometry.dispose());
        damages.splice(i, 1);
        continue;
      }
      const s = smooth(o.grown) * tall;
      o.body.scale.setScalar(Math.max(0.001, o.kind === 'cendres' ? s * Math.cbrt(Math.max(0.0001, o.left)) : s));
      if (o.kind === 'tole') {
        // Elle bat au vent ; chaque coup de marteau la rabat.
        const open = o.left * (o.owner?.job === 'reparer' || o.owner?.job === 'corde' ? 0.12 : 0.55 + Math.sin(time * 9 + i) * 0.22 + Math.sin(time * 23) * 0.1);
        o.moving!.rotation.x += (-Math.max(0, open) - o.moving!.rotation.x) * Math.min(1, dt * 14);
      }
      if (o.kind === 'fissure') {
        o.moving!.visible = o.left > 0.02;
        o.moving!.scale.set(0.4 + o.left * (0.8 + Math.sin(time * 7 + i) * 0.15), 1, 1);
      }
      if (o.left <= 0.02 || o.gone || (o.puff -= dt) > 0) continue;
      if (o.kind === 'fuite' || o.kind === 'palier') {
        o.puff = o.kind === 'fuite' ? 0.05 : 0.11;
        a.copy(o.at).addScaledVector(o.normal, 0.06 * tall);
        this.onSteam(a, o.normal, o.kind === 'palier', (0.35 + 0.65 * o.left) * tall);
      } else if (o.kind === 'fissure') {
        o.puff = 0.35 + this.rng() * 0.4;
        this.onSteam(a.copy(o.at).addScaledVector(o.normal, 0.05 * tall), o.normal, true, 0.5 * tall);
      }
    }
  }

  // ------------------------------------------------------------ Qui fait quoi

  private quit(m: Man) {
    if (m.damage) m.damage.owner = null;
    if (m.job === 'corde') for (const o of this.men) if (o.job === 'assurer') o.job = 'rien';
    m.damage = null;
    m.rail = null;
    m.job = 'rien';
    m.legs = [];
    if (m.brink) {
      // Pendu dans le vide : on le remonte d'un coup de rein.
      const n = m.brink.edge;
      m.brink = null;
      m.along = 0;
      if (this.footing.nodes[n]) this.leap(m, n);
    }
  }

  /** Va là-bas ; faux s'il n'y a pas de chemin. */
  private send(m: Man, to: number) {
    const { footing: f } = this;
    // Au milieu d'une échelle, on finit d'abord.
    const path = f.path(m.node, to);
    if (!path) return false;
    const legs: Leg[] = [];
    let from = 0;
    for (let i = 1; i < path.length; i++) {
      const ladder = f.ladders.find((l) => (l.low === path[i - 1] && l.high === path[i]) || (l.high === path[i - 1] && l.low === path[i]));
      if (ladder) {
        if (i - 1 > from) legs.push({ node: path[i - 1], ladder: null });
        legs.push({ node: path[i], ladder });
        from = i;
      } else if (i - 1 > from && !f.straight(f.nodes[path[from]], f.nodes[path[i]])) {
        // Corde tendue : on ne garde que les coins.
        legs.push({ node: path[i - 1], ladder: null });
        from = i - 1;
      }
    }
    if (!legs.length || legs[legs.length - 1].node !== to) legs.push({ node: to, ladder: null });
    m.legs = legs;
    return true;
  }

  private choose(m: Man) {
    const { footing: f, men, damages, home: { tall } } = this;
    const alarm = this.hurt.for > 0;
    let best: Damage | null = null;
    let least = Infinity;
    for (const o of damages) {
      if (o.owner || o.gone || o.left <= 0 || o.node < 0 || f.nodes[o.node].shut || !m.tools.includes(FIX[o.kind]) || f.camp(o.node) !== f.camp(m.node)) continue;
      if (men.some((p) => p !== m && p.out && p.job !== 'rien' && !p.legs.length && Math.hypot(p.figure.pos.x - f.nodes[o.node].x, p.figure.pos.z - f.nodes[o.node].z) < 0.42 * tall)) continue;
      if (o.brink && !this.mate(m, o.brink)) continue;
      const far = m.figure.pos.distanceTo(o.at) - (alarm && Math.sign(o.at.x) === this.hurt.side ? 4 * tall : 0) - (o.brink ? 3 * tall : 0);
      if (far < least) [best, least] = [o, far];
    }
    if (best && this.send(m, best.node)) {
      m.damage = best;
      best.owner = m;
      m.job = best.brink ? 'corde' : 'reparer';
      m.want = FIX[best.kind];
      m.clock = 0;
      if (best.brink) {
        const mate = this.mate(m, best.brink)!;
        this.quit(mate);
        mate.job = 'assurer';
        mate.want = null;
        mate.brink = null;
        this.send(mate, best.brink.mate);
        mate.wait = 0;
      }
      return;
    }
    // Rien à faire : il s'accoude, s'essuie les mains, ou regarde le désert.
    const free = f.rails.filter((r) => !f.nodes[r.node].shut && f.camp(r.node) === f.camp(m.node) && !men.some((o) => o !== m && o.node === r.node));
    const roll = this.rng();
    if (roll < 0.55 && free.length) {
      for (let i = 0; i < 4; i++) {
        const r = free[Math.floor(this.rng() * free.length)];
        if (men.some((o) => o !== m && o.out && Math.hypot(o.figure.pos.x - f.nodes[r.node].x, o.figure.pos.z - f.nodes[r.node].z) < 0.5 * tall) || !this.send(m, r.node)) continue;
        m.rail = r;
        m.job = 'accoude';
        m.wait = 4 + this.rng() * 6;
        return;
      }
    }
    m.job = roll < 0.8 ? 'essuyer' : 'regarder';
    m.wait = 2 + this.rng() * 3;
    if (this.rng() < 0.5 && f.nodes.length) {
      const n = Math.floor(this.rng() * f.nodes.length);
      if (!f.nodes[n].shut && f.nodes[n].seen && f.sizes[f.nodes[n].region] > 5 && f.camp(n) === f.camp(m.node)) this.send(m, n);
    }
  }

  /** Celui qui peut tenir la corde. */
  private mate(m: Man, k: Brink) {
    const { footing: f } = this;
    return this.men.find((o) => o !== m && o.out && !o.hop && !o.damage && !o.legs.some((l) => l.ladder) && o.node >= 0 && f.camp(o.node) === f.camp(k.mate));
  }

  // ------------------------------------------------------------ Les gestes

  update(dt: number, time: number) {
    // Une image pour tout le monde : le temps de relevé est partagé.
    const now = Math.floor(performance.now() / 8);
    if (now !== stamp) [stamp, spent] = [now, 0];
    if (!this.group.parent) return;
    dt = Math.min(dt, 0.05);
    this.sense(dt);
    if (!this.group.visible) return;
    this.survey(dt);
    const { footing: f, men } = this;
    if (!f.ready) return;
    f.watch(6);
    this.hurt.for -= dt;
    this.wear(dt, time);
    // Il y a toujours de quoi faire, et bien plus quand ça va mal.
    const open = this.damages.reduce((s, o) => s + (o.left > 0 && !o.gone ? 1 : 0), 0);
    const most = Math.min(6, men.length + 1 + (this.health < 0.6 ? 2 : this.health < 0.95 ? 1 : 0));
    if (open < most && this.rng() < dt * (this.hurt.for > 0 ? 4 : 0.8)) {
      const where = this.hurt.for > 0 ? this.hurt.side : 0;
      if (this.rng() < (where ? 0.5 : 0.22)) this.breach(where || (this.rng() < 0.5 ? 1 : -1));
      else this.fail(where);
    }
    for (const r of this.ropes) r.visible = false;
    for (const m of men) this.live(m, dt);
  }

  private live(m: Man, dt: number) {
    const { footing: f, home: { tall } } = this;
    const { figure: g } = m;
    if (!m.out) {
      // La trappe est libre ? Il sort.
      if (!this.hatches.length || (m.wait -= dt) > 0) return;
      // Là où il y a le plus de pont par tête.
      const crowd = (h: Hatch) => this.men.reduce((s, o) => s + (o.out && o.node >= 0 && f.camp(o.node) === f.camp(h.node) ? 1 : 0), 0);
      const share = (h: Hatch) => h.room / (crowd(h) + 1) ** 2;
      const { node } = this.hatches.reduce((p, h) => (share(h) > share(p) ? h : p));
      const n = f.nodes[node];
      if (n.shut || !f.safe(n.x, n.y, n.z) || this.men.some((o) => o !== m && o.out && (o.below > 0 || Math.hypot(o.figure.pos.x - n.x, o.figure.pos.z - n.z) < 0.5 * tall))) return;
      m.out = true;
      m.node = node;
      m.below = 1.15;
      m.legs = [];
      g.footwork = 'barreaux';
      g.put(a.set(n.x, n.y - m.below * tall, n.z), 0);
      m.cast.group.visible = true;
    }
    g.up.copy(this.up);
    g.sway.copy(this.slosh);
    // Quand ça secoue, on plie les genoux et on écarte les pieds.
    const brace = Math.min(1, Math.max(this.shake * 1.3 - 0.25, 0));
    g.guard = brace;
    g.stance = 1 + brace * 0.7;
    g.crouch = brace * 0.35;
    g.kneel = 0;
    g.lean = brace * 0.12;
    g.twist = 0;
    g.wipe = 0;
    g.look = null;
    g.runway = Infinity;
    g.glance = 0;
    m.haste += ((this.hurt.for > 0 ? 1 : 0) - m.haste) * Math.min(1, dt * 3);

    if (m.below > 0) this.emerge(m, dt);
    else if (m.hop) this.jump(m, dt);
    else if (m.along > 0 && m.brink) this.hang(m, dt);
    else if (m.legs.length) {
      if (m.legs[0].ladder) this.climb(m, m.legs[0], dt);
      else this.stroll(m, dt, brace);
    } else {
      m.speed = 0;
      g.vel.set(0, 0, 0);
      const n = f.nodes[m.node];
      // On lui passe dessus : il s'écarte.
      if (n && (n.shut || (m.clock % 0.5 < dt && !f.safe(n.x, n.y, n.z)))) {
        this.quit(m);
        const away = f.nearest(n.x, n.y, n.z, (o) => o !== m.node && f.sizes[f.nodes[o].region] > 3 && f.safe(f.nodes[o].x, f.nodes[o].y, f.nodes[o].z), 3 * tall);
        if (away < 0) this.hide(m);
        else if (!this.send(m, away)) this.leap(m, away);
      } else if (!n) this.land(m);
      else this.act(m, dt, brace);
    }
    m.clock += dt;
    this.swap(m, dt);
    g.update(dt);
    m.cast.draw(g);
  }

  /** Sort de la trappe par une échelle qu'on ne voit pas. */
  private emerge(m: Man, dt: number) {
    const { figure: g } = m;
    const n = this.footing.nodes[m.node];
    if (!n) return this.hide(m);
    const { tall } = this.home;
    m.below = Math.max(0, m.below - dt * CLIMB * 1.1);
    g.pos.set(n.x, n.y - m.below * tall, n.z);
    g.vel.set(0, CLIMB * tall, 0);
    // Les mains poussent sur le cadre dès qu'elles dépassent.
    for (const i of [0, 1] as const) {
      if (m.below < 0.75 && m.below > 0.2) g.grab(i, 'cadre', a.set(n.x + (i ? -0.2 : 0.2) * tall, n.y + 0.03 * tall, n.z + 0.05 * tall), b.set(i ? 0.3 : -0.3, 1, 0), c.set(0, 0, 1));
      else g.free(i);
    }
    if (m.below > 0) return;
    g.footwork = 'sol';
    g.hasty = true;
    g.vel.set(0, 0, 0);
    // On ne reste pas sur le trou.
    const f = this.footing;
    const off = f.nearest(n.x, n.y, n.z + 0.4 * tall, (o) => Math.hypot(f.nodes[o].x - n.x, f.nodes[o].z - n.z) > 0.36 * tall && f.nodes[o].region === n.region);
    if (off >= 0) this.send(m, off);
    m.wait = 0.5;
  }

  private jump(m: Man, dt: number) {
    const { figure: g, hop } = m;
    const n = this.footing.nodes[hop!.to];
    if (!n) return this.hide(m);
    const { tall } = this.home;
    a.set(n.x, n.y, n.z);
    const far = hop!.from.distanceTo(a);
    hop!.t = Math.min(1, hop!.t + dt / (0.35 + (far / tall) * 0.22));
    g.pos.lerpVectors(hop!.from, a, hop!.t);
    g.pos.y += Math.sin(hop!.t * Math.PI) * (0.12 * tall + far * 0.12) + (g.footwork === 'vide' ? 0.5 * tall : 0);
    g.vel.set(0, 0, 0);
    if (far > 0.1 * tall) g.yaw += turn(g.yaw, Math.atan2(a.x - hop!.from.x, a.z - hop!.from.z)) * Math.min(1, dt * 9);
    g.guard = 1;
    if (hop!.t < 1) return;
    g.pos.copy(a);
    g.footwork = 'sol';
    m.hop = null;
    m.node = hop!.to;
    m.wait = 0.5;
  }

  /** À pied : il se tourne, puis il part ; le sol commande la hauteur. */
  private stroll(m: Man, dt: number, brace: number) {
    const { footing: f, home: { tall }, men } = this;
    const { figure: g, legs } = m;
    const to = f.nodes[legs[0].node];
    if (!to || to.shut) {
      // Le chemin s'est fermé : on en cherche un autre.
      m.legs = [];
      this.quit(m);
      this.land(m);
      m.wait = 0.6;
      return;
    }
    dir.set(to.x - g.pos.x, 0, to.z - g.pos.z);
    const left = dir.length();
    const lastOne = legs.length === 1;
    if (left < (lastOne ? 0.012 : 0.05) * tall) {
      m.node = legs[0].node;
      legs.shift();
      if (!legs.length) {
        m.speed = 0;
        g.vel.set(0, 0, 0);
      }
      return;
    }
    dir.divideScalar(left);
    const off = turn(g.yaw, Math.atan2(dir.x, dir.z));
    // Tout près du but, un pas de côté suffit ; sinon on tourne d'abord.
    const close = left < 0.16 * tall && Math.abs(off) > 0.6;
    if (!close) g.yaw += THREE.MathUtils.clamp(off, -dt * 4.6, dt * 4.6);
    let want = (WALK + (RUN - WALK) * m.haste) * tall * (close ? 0.45 : Math.max(0, Math.cos(off)) ** 2) * (1 - brace * 0.85);
    if (lastOne) want = Math.min(want, 0.08 * tall + left * 2.6);
    // Le regard précède le changement de direction, même au coin d'une passerelle.
    g.glance = THREE.MathUtils.clamp(off, -0.78, 0.78);
    let room = Infinity;
    for (const o of men) {
      if (o === m || !o.out) continue;
      a.copy(o.figure.pos).sub(g.pos);
      if (Math.abs(a.y) > tall * 0.9) continue;
      room = Math.min(room, clearance(a.x, a.z, dir.x, dir.z, tall * 0.33));
    }
    if (room < left) want = Math.min(want, Math.sqrt(8 * tall * room));
    m.stuck = room < Math.min(left, tall * 0.035) ? m.stuck + dt : 0;
    // En tête-à-tête, l'un des deux cède d'abord et rejoint un emplacement
    // libre du même pont. Même après une longue attente, pas de traversée.
    if (m.stuck > 0.85 + men.indexOf(m) * 0.12) {
      m.stuck = 0;
      const here = f.nodes[m.node];
      const retreat = f.nearest(g.pos.x - dir.x * tall * 0.26, g.pos.y, g.pos.z - dir.z * tall * 0.26, (i) => {
        const n = f.nodes[i];
        if (n.region !== here.region || Math.hypot(g.pos.x - n.x, g.pos.z - n.z) < 0.21 * tall) return false;
        if ((n.x - g.pos.x) * dir.x + (n.z - g.pos.z) * dir.z > 0) return false;
        if (men.some(o => o !== m && o.out && Math.abs(o.figure.pos.y - n.y) < tall && Math.hypot(o.figure.pos.x - n.x, o.figure.pos.z - n.z) < 0.44 * tall)) return false;
        return f.straight(here, n);
      }, 0.62 * tall);
      this.quit(m);
      m.legs = [{ node: retreat >= 0 ? retreat : m.node, ladder: null }];
      m.wait = 0.65 + this.rng();
      m.speed = 0;
      g.vel.set(0, 0, 0);
      return;
    }
    m.speed += THREE.MathUtils.clamp(want - m.speed, -dt * 4 * tall, dt * 2.4 * tall);
    const go = Math.min(left, room, m.speed * dt);
    g.runway = Math.min(left, room) - go;
    // Une pièce mobile peut avoir balayé le passage depuis le calcul du trajet.
    if (go > 0 && !f.safe(g.pos.x + go * dir.x, g.pos.y, g.pos.z + go * dir.z) && f.safe(g.pos.x, g.pos.y, g.pos.z)) {
      m.speed = 0;
      g.vel.set(0, 0, 0);
      this.quit(m);
      this.land(m);
      m.wait = 0.5;
      return;
    }
    g.pos.addScaledVector(dir, go);
    const y = f.floor(g.pos.x, g.pos.z, g.pos.y, 0.26 * tall);
    const level = Number.isNaN(y) ? THREE.MathUtils.lerp(g.pos.y, to.y, go / left) : y;
    g.pos.y += (level - g.pos.y) * Math.min(1, dt * 9);
    g.vel.copy(dir).multiplyScalar(dt > 0 ? go / dt : 0);
    g.free(0);
    g.free(1);
    const under = f.under(g.pos.x, g.pos.y, g.pos.z);
    if (under >= 0) m.node = under;
  }

  /** À l'échelle, face aux barreaux dans les deux sens ; en haut, on enjambe entre les montants. */
  private climb(m: Man, leg: Leg, dt: number) {
    const { footing: f, home: { tall } } = this;
    const { figure: g } = m;
    const l = leg.ladder!;
    const [low, high] = [f.nodes[l.low], f.nodes[l.high]];
    const goingUp = leg.node === l.high;
    const rise = high.y - low.y, over = 0.5 * tall;
    const all = rise + over;
    const yaw = Math.atan2(l.dx, l.dz);
    const off = turn(g.yaw, yaw);
    if (m.along === 0) {
      // D'abord bien en face.
      g.free(0), g.free(1);
      g.vel.set(0, 0, 0);
      g.yaw += THREE.MathUtils.clamp(off, -dt * 4, dt * 4);
      if (Math.abs(off) > 0.06) return;
      m.along = goingUp ? 0.001 : all;
    }
    g.yaw += off * Math.min(1, dt * 6);
    const v = CLIMB * tall * (1 + m.haste * 0.5) * (goingUp ? 1 : -1);
    m.along = THREE.MathUtils.clamp(m.along + v * dt, 0, all);
    const s = Math.max(0, (m.along - rise) / over);
    const [px, pz] = [g.pos.x, g.pos.z];
    g.pos.set(THREE.MathUtils.lerp(low.x, high.x, smooth(s)), low.y + Math.min(rise, m.along), THREE.MathUtils.lerp(low.z, high.z, smooth(s)));
    g.vel.set(dt > 0 ? (g.pos.x - px) / dt : 0, s > 0 ? 0 : v, dt > 0 ? (g.pos.z - pz) / dt : 0);
    g.footwork = s > 0 || m.along < 0.02 * tall ? 'sol' : 'barreaux';
    // Les mains, l'une après l'autre : barreaux, puis montants.
    for (const i of [0, 1] as const) {
      const e = i ? -1 : 1;
      const wish = (g.pos.y - low.y) / tall + 0.86;
      let r = Math.round(wish / RUNG);
      if (((r % 2) + 2) % 2 !== i) r += wish / RUNG > r ? 1 : -1;
      const y = low.y + r * RUNG * tall;
      if (s > 0.7) g.free(i);
      else if (y <= high.y) g.grab(i, `barreau${r}`, a.set(low.x + l.dx * REACH * tall + e * l.dz * 0.085 * tall, y + 0.01 * tall, low.z + l.dz * REACH * tall - e * l.dx * 0.085 * tall), b.set(-l.dx, 0.25, -l.dz), c.set(-e * l.dz, 0, e * l.dx));
      else {
        const up = Math.min(high.y + (ABOVE - 0.04) * tall, low.y + Math.round(wish / 0.2) * 0.2 * tall);
        g.grab(i, `montant${Math.round(up / tall / 0.1)}`, a.set(low.x + l.dx * REACH * tall + e * l.dz * RAILS * tall, up, low.z + l.dz * REACH * tall - e * l.dx * RAILS * tall), b.set(-l.dx, 0.1, -l.dz), UP);
      }
    }
    g.crouch = 0.15;
    if (goingUp ? m.along < all : m.along > 0) return;
    m.along = 0;
    m.node = leg.node;
    m.legs.shift();
    g.footwork = 'sol';
    g.pos.set(f.nodes[m.node].x, f.nodes[m.node].y, f.nodes[m.node].z);
    g.vel.set(0, 0, 0);
    g.free(0);
    g.free(1);
  }

  /** Arrivé : il fait ce qu'il est venu faire. */
  private act(m: Man, dt: number, brace: number) {
    const { footing: f, home: { tall } } = this;
    const { figure: g } = m;
    const n = f.nodes[m.node];
    g.pos.set(n.x, n.y, n.z);
    const face = (yaw: number) => {
      const off = turn(g.yaw, yaw);
      g.yaw += THREE.MathUtils.clamp(off, -dt * 3.6, dt * 3.6);
      return Math.abs(off) < 0.12;
    };
    if (m.job === 'reparer' || m.job === 'corde') {
      const o = m.damage;
      if (!o || o.gone) return this.quit(m);
      if (o.brink) {
        // Au bord, dos au vide, il attend que l'autre tienne la corde.
        g.free(0), g.free(1);
        const mate = this.men.find((p) => p.job === 'assurer');
        if (!mate) return this.quit(m);
        if (face(Math.atan2(-o.brink.dx, -o.brink.dz)) && !mate.legs.length && mate.node === o.brink.mate && m.clock > 0.6 && brace < 0.3) {
          m.brink = o.brink;
          m.along = 0.001;
          m.clock = 0;
        } else if (m.clock > 25) this.quit(m);
        return;
      }
      const flat = o.normal.y > 0.7;
      const ok = face(Math.atan2(o.at.x - n.x, o.at.z - n.z));
      const h = (o.at.y - n.y) / tall;
      g.look = o.at;
      g.kneel = o.kind !== 'cendres' && (flat || h < 0.4) && this.roomToKneel(n, g.yaw) ? 1 : 0;
      if (!g.kneel) g.crouch = Math.max(g.crouch, THREE.MathUtils.clamp((0.6 - h) * 2.2, 0, 0.8));
      if (!ok || m.swap > 0 || g.tool !== FIX[o.kind] || m.clock < 0) return;
      if (brace > 0.55) {
        // Trop de secousses : il s'arrête et se tient.
        g.free(0), g.free(1);
        return;
      }
      if (o.left > 0) return this.labour(m, o, dt);
      // Fini : il regarde son travail une seconde.
      g.free(0), g.free(1);
      if ((m.wait -= dt) < 0) {
        this.quit(m);
        m.wait = 0.2;
      }
      return;
    }
    if (m.job === 'assurer') {
      const k = f.brinks.find((o) => o.mate === m.node);
      const down = this.men.find((o) => o.job === 'corde');
      if (!k || !down) return this.quit(m);
      face(Math.atan2(k.foot[0] - n.x, k.foot[2] - n.z));
      this.belay(m, k, down);
      return;
    }
    if (m.job === 'accoude' && m.rail) {
      const r = m.rail;
      if (face(Math.atan2(r.dx, r.dz))) {
        // Penché sur la rambarde, les deux mains dessus.
        g.lean = 0.3;
        g.crouch = Math.max(g.crouch, 0.08);
        for (const i of [0, 1] as const) {
          const e = i ? -1 : 1;
          g.grab(i, 'rambarde', a.set(n.x + r.dx * r.far + e * r.dz * 0.14 * tall, r.y + 0.012 * tall, n.z + r.dz * r.far - e * r.dx * 0.14 * tall), b.set(-r.dx, 0.8, -r.dz), c.set(-e * r.dz, 0, e * r.dx));
        }
        g.glance = Math.sin(m.clock * 0.6) * 0.7;
      } else {
        g.free(0), g.free(1);
      }
    } else {
      g.free(0), g.free(1);
      if (m.job === 'essuyer' && f.clear(n.x, n.z, n.y + 0.45 * tall, n.y + 0.85 * tall, 0.27 * tall)) g.wipe = brace > 0.2 ? 0 : 1;
      else g.glance = Math.sin(m.clock * 0.5) * 0.8;
    }
    if (this.hurt.for > 0 && m.job !== 'rien') m.wait = Math.min(m.wait, 0.3);
    if ((m.wait -= dt) > 0) return;
    this.quit(m);
    g.glance = 0;
    this.choose(m);
  }

  /** De la tôle sous le genou et sous la pointe du pied arrière, et rien derrière ? */
  private roomToKneel(n: { x: number; y: number; z: number }, yaw: number) {
    const { footing: f, home: { tall: T } } = this;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    for (const [ahead, aside] of [[0.03, -0.07], [-0.14, -0.07], [-0.26, -0.07]]) {
      const [x, z] = [n.x + (sin * ahead + cos * aside) * T, n.z + (cos * ahead - sin * aside) * T];
      if (Number.isNaN(f.floor(x, z, n.y, 0.03 * T)) || !f.clear(x, z, n.y + 0.08 * T, n.y + 0.3 * T, 0.05 * T)) return false;
    }
    return true;
  }

  /** L'outil au travail : le dégât recule quand ça touche. */
  private labour(m: Man, o: Damage, dt: number) {
    const { tall } = this.home;
    const tool = FIX[o.kind];
    d.copy(o.at);
    if (o.kind === 'fissure') {
      // Il remonte la fente, puis redescend.
      const u = Math.sin(m.clock * 1.1) * 0.09 * tall;
      d.add(a.set(0, 0, u).applyQuaternion(o.body.quaternion));
    } else if (o.kind === 'fuite') d.addScaledVector(o.normal, 0.05 * tall);
    else if (o.kind === 'palier') d.addScaledVector(o.normal, 0.11 * tall);
    else if (o.kind === 'cendres') d.addScaledVector(o.normal, 0.02 * tall);
    else d.addScaledVector(o.normal, 0.022 * tall).add(a.set(0, 0, -0.05 * tall).applyQuaternion(o.body.quaternion));
    m.figure.lean = Math.max(m.figure.lean, 0.14);
    const touch = m.figure.labour(tool, d, o.normal, m.clock, dt);
    if (!touch) return;
    if (tool === 'marteau' || tool === 'pelle') {
      if (tool === 'marteau') this.onKnock(m.figure.tip), (o.left -= 0.82 / REPAIR[o.kind]);
      else o.left -= dt * 6 / REPAIR[o.kind];
    } else {
      o.left -= dt / REPAIR[o.kind];
      if (tool === 'chalumeau' && this.rng() < dt * 16) this.onWeld(d);
    }
    if (o.left > 0) return;
    o.left = 0;
    m.wait = 1.1;
  }

  /** Au bout de la corde : on le hisse par-dessus le bord, puis il descend, les pieds contre la tôle. */
  private hang(m: Man, dt: number) {
    const { footing: f, home: { tall: T } } = this;
    const { figure: g } = m;
    const k = m.brink!, o = m.damage;
    const e = f.nodes[k.edge];
    if (!e || !o) return this.quit(m);
    const lift = 0.36 * T;
    const work = o.at.y - 0.16 * T;
    const long = [lift, k.out, Math.max(0.01, e.y + 0.5 * T + lift - work)];
    const all = long[0] + long[1] + long[2];
    const done = o.left <= 0 && (m.wait -= dt) < 0;
    const rate = HOIST * T * (1 + m.haste * 0.4);
    if (!done) m.along = Math.min(all, m.along + rate * dt);
    else m.along -= rate * dt;
    if (m.along <= 0) {
      m.along = 0;
      m.brink = null;
      g.footwork = 'sol';
      g.pos.set(e.x, e.y, e.z);
      this.quit(m);
      m.wait = 1;
      return;
    }
    const u = m.along;
    const y = u < long[0] ? e.y + 0.5 * T + u : u < long[0] + long[1] ? e.y + 0.5 * T + lift : e.y + 0.5 * T + lift - (u - long[0] - long[1]);
    const across = THREE.MathUtils.clamp((u - long[0]) / long[1], 0, 1);
    const was = g.pos.y;
    g.pos.set(e.x + k.dx * k.out * smooth(across), y, e.z + k.dz * k.out * smooth(across));
    g.vel.set(0, dt > 0 && g.footwork === 'paroi' ? (g.pos.y - was) / dt : 0, 0);
    g.yaw += turn(g.yaw, Math.atan2(-k.dx, -k.dz)) * Math.min(1, dt * 5);
    g.footwork = y < e.y + 0.02 * T ? 'paroi' : 'vide';
    g.lean = -0.22;
    g.guard = 0;
    g.sway.set(0, 0, 0);
    g.look = o.at;
    // La corde passe devant lui ; la main gauche la tient.
    const tip = jib(f, k);
    a.set(...tip);
    b.copy(g.pos).addScaledVector(X, -k.dx * 0.1 * T).add(c.set(0, 0.02 * T, 0));
    this.rope(0, a, b);
    c.copy(b).sub(a);
    const t = THREE.MathUtils.clamp((c.length() - 0.5 * T) / c.length(), 0, 1);
    g.grab(0, 'corde', d.copy(a).addScaledVector(c, t), b.set(k.dx, 0.1, 0), UP);
    const there = m.along >= all - 0.001;
    if (there && o.left > 0 && !g.stepping && m.swap === 0 && g.tool === FIX[o.kind]) {
      if (m.clock < 100) m.clock = 100;
      this.labour(m, o, dt);
      this.steady(g, a.set(...tip), k);
    } else if (!there || o.left <= 0) g.free(1);
  }

  /** En rappel, la main gauche reste à la corde, quel que soit l'outil. */
  private steady(g: Figure, tip: THREE.Vector3, k: Brink) {
    const { tall: T } = this.home;
    b.copy(g.pos).addScaledVector(X, -k.dx * 0.1 * T);
    c.copy(b).sub(tip);
    const t = THREE.MathUtils.clamp((c.length() - 0.5 * T) / c.length(), 0, 1);
    g.grab(0, 'corde', d.copy(tip).addScaledVector(c, t), b.set(k.dx, 0.1, 0), UP);
  }

  /** Celui du pont : arc-bouté, il file ou reprend la corde main après main. */
  private belay(m: Man, k: Brink, down: Man) {
    const { tall: T } = this.home;
    const { figure: g } = m;
    const top: [number, number, number] = [k.foot[0], k.foot[1] + (jib(this.footing, k)[1] - this.footing.nodes[k.edge].y), k.foot[2]];
    const busy = down.brink === k && down.along > 0;
    dir.set(k.foot[0] - g.pos.x, 0, k.foot[2] - g.pos.z).normalize();
    side.set(dir.z, 0, -dir.x);
    // Du treuil au pied du mât jusqu'à ses mains, et le mou derrière lui.
    a.set(k.foot[0] - k.dx * 0.05 * T, k.foot[1] + 0.45 * T, k.foot[2]);
    b.copy(g.pos).addScaledVector(dir, 0.26 * T).add(c.set(0, 0.56 * T, 0));
    d.copy(b).sub(a).normalize();
    const pulled = (down.along / T) / 0.22;
    for (const i of [0, 1] as const) {
      const hold = Math.floor((pulled + i) / 2) * 2 - i;
      const slip = (pulled - hold) * 0.06 * (busy ? 1 : 0);
      c.copy(b).addScaledVector(d, (i ? 0.1 : -0.06) * T - slip * T * 0.8);
      g.grab(i, `filin${hold}`, c, side.set(dir.z * (i ? 1 : -1) * 0.4, 0.75, -dir.x * (i ? 1 : -1) * 0.4), norm.copy(d).negate());
    }
    g.lean = busy ? -0.2 : -0.05;
    g.stance = 1.75;
    g.crouch = Math.max(g.crouch, busy ? 0.32 : 0.15);
    g.look = busy ? down.figure.pos : null;
    this.rope(1, a, c.copy(b).addScaledVector(d, 0.2 * T));
    this.rope(2, hit.set(...top).addScaledVector(X, k.dx * 0.03 * T), a);
  }

  private rope(i: number, from: THREE.Vector3, to: THREE.Vector3) {
    const m = this.ropes[i];
    const line = norm.copy(to).sub(from);
    const long = line.length();
    const thick = 0.017 * this.home.tall;
    q.setFromUnitVectors(UP, line.divideScalar(long || 1));
    m.matrix.compose(from, q, line.set(thick, long, thick));
    m.matrixWorldNeedsUpdate = true;
    m.visible = true;
  }

  /** Change d'outil : la main va à la ceinture, et revient avec l'autre. */
  private swap(m: Man, dt: number) {
    const { figure: g } = m;
    const busy = g.footwork === 'barreaux' || (g.footwork !== 'sol' && !m.damage) || m.job === 'accoude' || m.job === 'essuyer' || m.job === 'assurer' || m.hop || m.below > 0;
    const hold = m.job === 'reparer' || m.job === 'corde' ? m.want : null;
    const right = !busy && hold && g.tool === hold ? 1 : 0;
    if (hold && g.tool !== hold && !busy) {
      // L'ancien se range d'abord.
      g.held = Math.max(0, g.held - dt * 4);
      m.swap = 1;
      if (g.held === 0) g.tool = hold;
      return;
    }
    g.held = THREE.MathUtils.clamp(g.held + (right ? dt * 3.2 : -dt * 4), 0, 1);
    m.swap = right && g.held < 1 ? 1 - g.held : 0;
  }

  // ------------------------------------------------------------ Les pieds et le pont

  /** Où poser vraiment ce pied. */
  private place(m: Man, foot: 0 | 1, p: THREE.Vector3, turned: THREE.Quaternion, yaw: number) {
    const { footing: f, home: { tall: T } } = this;
    const e = foot ? -1 : 1;
    const { footwork, pos } = m.figure;
    if (footwork === 'sol') {
      if (!f.step(p.x, p.z, p.y, yaw + e * 0.12, flat)) return false;
      p.set(flat.x, flat.y, flat.z);
      if (flat.pitch || flat.roll) turned.multiply(q.setFromAxisAngle(X, -flat.pitch)).multiply(q.setFromAxisAngle(Z, flat.roll));
      return true;
    }
    if (footwork === 'barreaux') {
      const l = m.legs[0]?.ladder;
      if (!l) {
        // Dans la trappe : des échelons sous le pont.
        const step = RUNG * T;
        let r = Math.round(p.y / step);
        if (((r % 2) + 2) % 2 !== foot) r += p.y / step > r ? 1 : -1;
        p.set(pos.x + e * 0.08 * T, r * step, pos.z);
        return true;
      }
      const [low, high] = [f.nodes[l.low], f.nodes[l.high]];
      let r = Math.round((p.y - low.y) / T / RUNG);
      if (((r % 2) + 2) % 2 !== foot) r += (p.y - low.y) / T / RUNG > r ? 1 : -1;
      r = THREE.MathUtils.clamp(r, 0, Math.floor((high.y - low.y) / T / RUNG + 0.02));
      if (r <= 0) return false;
      const near = (REACH - 0.075) * T;
      p.set(low.x + l.dx * near + e * l.dz * 0.075 * T, low.y + (r * RUNG + 0.013) * T, low.z + l.dz * near - e * l.dx * 0.075 * T);
      return true;
    }
    const k = m.brink;
    if (!k) return false;
    // La tôle, là, devant ses pieds.
    a.set(pos.x, p.y - 0.1 * T, pos.z + e * -k.dx * 0.1 * T);
    b.set(-k.dx, 0, -k.dz);
    if (!f.touch(a, b, 0.62 * T, hit, norm) || norm.x * k.dx < 0.4) return false;
    p.copy(hit);
    frame(norm, UP, turned);
    return true;
  }

  /** Ce que le pont fait subir : la vraie verticale, les à-coups, et le corps qui balance. */
  private sense(dt: number) {
    const m = this.group.matrixWorld;
    const { tall } = this.home;
    if (dt <= 0) return;
    a.setFromMatrixPosition(m);
    inv.copy(m).invert();
    this.up.set(0, 1, 0).transformDirection(inv).lerp(UP, 0.2).normalize();
    b.copy(a).sub(this.last).divideScalar(dt);
    if (this.felt && b.length() < 80) {
      c.copy(b).sub(this.pace).divideScalar(dt).clampLength(0, 60);
      this.push.lerp(c, 1 - Math.exp(-dt * 7));
      this.pace.copy(b);
    } else this.pace.set(0, 0, 0);
    this.last.copy(a);
    this.felt = true;
    d.copy(this.push).transformDirection(inv).multiplyScalar(this.push.length());
    // Le corps reste un peu en arrière, comme un ressort mou.
    const k = 0.0042 * tall;
    c.set(THREE.MathUtils.clamp(d.x * k, -0.07 * tall, 0.07 * tall), 0, THREE.MathUtils.clamp(d.z * k, -0.07 * tall, 0.07 * tall)).addScaledVector(this.slide, 0.25);
    this.slosh.lerp(c, 1 - Math.exp(-dt * 6)).clampLength(0, 0.11 * tall);
    this.slide.multiplyScalar(Math.exp(-dt * 3.5));
    const rough = Math.max(Math.hypot(d.x, d.z) / 16, Math.abs(d.y) / 26) - 0.35;
    this.shake = Math.max(this.shake * Math.exp(-dt * 1.5), Math.min(1, rough));
  }
}

/** Hauteur de référence, pour qui veut dessiner un homme à côté. */
export const STATURE = TALL;
