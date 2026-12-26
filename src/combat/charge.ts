import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Machine } from '../machine';
import { heightAt } from '../terrain';
import { bearing, bulkOf, fromBehind, gapOf, hidden, massOf } from './body';
import type { Combat } from './combat';
import { NOBODY } from './events';

/**
 * La charge : on tient, la vapeur monte ; on lâche, la machine fonce ; un clic pile au contact, et c'est le fracas.
 * Celui d'en face pare de la même façon : un clic pile au contact. Puis le choc sépare les deux machines, et ça recommence.
 */
export const CHARGE = {
  /** Secondes pour une pression pleine, selon la taille ; après `most`, elle part toute seule. */
  heat: [0.95, 1.05, 1.2],
  most: 3.2,
  /** Un clic trop bref part quand même, sans force. */
  least: 0.2,
  /** Allure en chauffant, et mètres de recul qu'elle cherche à prendre. */
  slow: 0.6,
  room: [9, 14, 20],
  /** Portée à pleine pression, bord à bord : une base, plus un bout par taille. À peine chauffée, elle n'en a que la moitié. */
  reach: 16,
  reachByScale: 9,
  /** Demi-angle où l'on cherche une cible autour du regard. */
  cone: 0.75,
  /** Secondes d'élan : tout près, et en plus au bout de la portée. */
  rush: 0.55,
  rushFar: 0.4,
  /** Le bon moment : tant de secondes avant le contact, et tant après. */
  early: 0.17,
  late: 0.12,
  /** Part de la coque d'une machine de cette taille : à froid, ce qu'ajoute la pression, et ce qu'ajoute le fracas. */
  blow: 0.048,
  press: 0.056,
  crash: 0.85,
  /** Ce que prend celui dont la charge est parée, et ce que renvoie un dos hérissé. */
  parried: 0.05,
  spikes: 0.35,
  /** Une étrave, une mâchoire, une foreuse devant ; et un choc sur le flanc. Le dos est compté par `soft`. */
  horn: 1.25,
  flank: 1.2,
  /** Secondes avant de recommencer : après sa charge, après l'avoir ratée, après en avoir pris une. */
  rest: [1.3, 1.5, 1.7],
  missed: 1,
  stunned: 0.5,
  /** Secondes pendant lesquelles la vapeur d'une parade attend. */
  primed: 5,
} as const;
/** Coque d'une machine ordinaire, selon la taille. */
const HULL = [105, 230, 440];

/** Un élan en cours. Chacun compte le temps chez soi : l'annonce et le choc font le même trajet, donc le même retard. */
export interface Rush {
  who: Fighter | null;
  t: number;
  time: number;
  p: number;
  yaw: number;
  /** Secondes qui restaient quand celui qui fonce a cliqué ; et celui d'en face. */
  click: number | null;
  ward: number | null;
  /** Où en est la copie d'une machine conduite ailleurs. */
  at: THREE.Vector3;
  /** Bloquée par un mur depuis tant de secondes. */
  stuck: number;
}
interface Stance {
  held: number | null;
  until: number;
  rest: number;
  primed: number;
  rush: Rush | null;
  /** Un choc reçu, qui attend de savoir si je pare. */
  due: { by: Fighter; p: number; fracas: boolean; ward: number | null; late: number } | null;
}
export type Verdict = 'choc' | 'fracas' | 'pare';

export class Charge {
  /** Branchés par main : ce qui s'entend, et ce qui fige l'image. */
  onHeat: (f: Fighter) => void = () => {};
  onRush: (f: Fighter) => void = () => {};
  onMeet: (by: Fighter, who: Fighter, verdict: Verdict, force: number) => void = () => {};
  /** L'adresse d'un robot, de 0 à 1. */
  nerve: (f: Fighter) => number = () => 0.5;
  private stances = new Map<number, Stance>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('rush', ({ by, who, yaw, time, p }) => {
      const f = arena.fighter(by);
      if (!f?.alive) return;
      const foe = who === NOBODY ? null : (arena.fighter(who) ?? null);
      const s = this.of(f);
      s.held = null;
      s.rush = { who: foe, t: 0, time, p, yaw, click: null, ward: null, at: f.machine.position.clone(), stuck: 0 };
      // Un robot décide tout de suite s'il cliquera au bon moment.
      const lucky = (o: Fighter, k: number) => (Math.random() < this.nerve(o) * k ? 0 : null);
      if (f.local && this.robot(f)) s.rush.click = lucky(f, 1);
      if (foe?.local && this.robot(foe)) s.rush.ward = lucky(foe, 0.75);
      f.machine.rock(-Math.sin(yaw), -Math.cos(yaw), 0.16);
      this.gush(f, 26);
      this.onRush(f);
    });
    arena.on('crash', ({ by, who, p, fracas }) => {
      const [a, b] = [arena.fighter(by), arena.fighter(who)];
      if (!a || !b?.alive) return;
      const { rush } = this.of(a);
      this.of(a).rush = null;
      this.of(a).rest = CHARGE.rest[a.machine.plan.size - 1];
      if (!b.local) return this.slam(a, b, p, fracas);
      // Chez celui qui encaisse, on lui laisse jusqu'au bout pour cliquer.
      this.of(b).due = { by: a, p, fracas, ward: rush?.ward ?? null, late: rush ? CHARGE.late - Math.max(0, rush.t - rush.time) : 0 };
      this.judge(b);
    });
    arena.on('parry', ({ by, who }) => {
      const [b, a] = [arena.fighter(by), arena.fighter(who)];
      if (a && b) this.parried(a, b);
    });
    for (const name of ['down', 'gone', 'reborn'] as const) arena.on(name, ({ who }) => void this.stances.delete(who));
  }

  begin() {
    this.stances.clear();
  }

  private of(f: Fighter): Stance {
    let s = this.stances.get(f.id);
    if (!s) this.stances.set(f.id, (s = { held: null, until: 0, rest: 0, primed: 0, rush: null, due: null }));
    return s;
  }
  /** Personne au clavier : un robot, ou ma machine pendant un essai. */
  private robot(f: Fighter) {
    return f.bot || f !== this.combat.stage.arena.me || this.auto();
  }
  auto: () => boolean = () => false;

  // ------------------------------------------------------------ Ce qu'on en lit

  /** De 0 à 1 : prête à chauffer quand c'est plein. */
  ready(f: Fighter) {
    return 1 - Math.min(1, this.of(f).rest / CHARGE.rest[f.machine.plan.size - 1]);
  }
  /** La pression qui monte, de 0 à 1. */
  heat(f: Fighter) {
    const { held } = this.of(f);
    return held === null ? 0 : Math.min(1, held / CHARGE.heat[f.machine.plan.size - 1]);
  }
  heating(f: Fighter) {
    return this.of(f).held !== null;
  }
  /** Une parade l'a remplie d'un coup : sa prochaine charge part à fond. */
  primed(f: Fighter) {
    return this.of(f).primed > 0;
  }
  /** Son élan en cours. */
  rushing(f: Fighter): Rush | null {
    return this.of(f).rush;
  }
  /** Celui qui lui fonce dessus et arrive le premier. */
  incoming(f: Fighter): { by: Fighter; rush: Rush } | null {
    let best: { by: Fighter; rush: Rush } | null = null;
    for (const by of this.combat.stage.arena.fighters) {
      const { rush } = this.of(by);
      if (rush?.who === f && by.alive && (!best || rush.time - rush.t < best.rush.time - best.rush.t)) best = { by, rush };
    }
    return best;
  }
  reach(f: Fighter, p = 1) {
    return (CHARGE.reach + CHARGE.reachByScale * f.machine.plan.u) * (0.5 + 0.5 * p);
  }
  /** Où les deux tôles se touchent. */
  meeting(a: Fighter, b: Fighter, out = new THREE.Vector3()) {
    return out.lerpVectors(a.machine.body.position, b.machine.body.position, bulkOf(a.machine) / (bulkOf(a.machine) + bulkOf(b.machine)));
  }

  /** Qui prendrait la charge : à portée, au plus près de ce regard. Sans regard, le plus proche. */
  target(f: Fighter, yaw: number | null = null, extra = 0) {
    let [best, least] = [null as Fighter | null, Infinity];
    for (const o of this.combat.stage.arena.fighters) {
      if (o === f || !this.combat.open(o) || hidden(o) || this.combat.kneeling(o)) continue;
      const gap = Math.max(0, gapOf(f.machine, o.machine));
      if (gap > this.reach(f) + extra) continue;
      const off = yaw === null ? 0 : Math.abs(wrap(bearing(f.machine, o.machine.position) + f.machine.yaw - yaw));
      if (off > CHARGE.cone && gap > 3) continue;
      const cost = off * 30 + gap;
      if (cost < least) [best, least] = [o, cost];
    }
    return best;
  }

  private able(f: Fighter) {
    const { combat } = this;
    return f.alive && !f.machine.busy && !hidden(f) && f.machine.air < 2 && combat.running() && !combat.harmless(f.id) && !combat.kneeling(f) && !combat.moored(f);
  }

  // ------------------------------------------------------------ Ce qu'on commande

  /** Un clic pendant un élan : le mien pour le fracas, le sien pour la parade. Seul le premier compte. Faux s'il n'y a pas d'élan. */
  tap(f: Fighter) {
    const mine = this.of(f).rush;
    const { due } = this.of(f);
    const his = mine?.who ? null : this.incoming(f);
    const rush = mine?.who ? mine : his?.rush;
    if (due && !mine) {
      due.ward ??= 0;
      return true;
    }
    if (!rush) return !!mine;
    const key = mine?.who ? 'click' : 'ward';
    if (rush[key] !== null) return true;
    rush[key] = rush.time - rush.t;
    if (rush[key]! > CHARGE.early) this.combat.board.hits.shout(rush.who === f ? his!.by : rush.who!, 'Trop tôt', false);
    return true;
  }

  /** On appuie : la vapeur monte. Faux si elle ne peut pas encore. */
  press(f: Fighter) {
    const s = this.of(f);
    if (!f.local || s.rest > 0 || s.held !== null || s.rush || s.due || !this.able(f)) return false;
    s.held = s.primed > 0 ? CHARGE.heat[f.machine.plan.size - 1] : 0;
    s.primed = s.until = 0;
    return true;
  }
  /** On lâche : elle fonce. `yaw` : où regarde celui qui conduit. */
  release(f: Fighter, yaw: number | null = null) {
    const s = this.of(f);
    if (s.held === null) return false;
    const p = Math.max(CHARGE.least, this.heat(f));
    s.held = null;
    if (!this.able(f)) return false;
    const { machine } = f;
    const foe = this.target(f, yaw);
    const far = foe ? Math.max(0, gapOf(machine, foe.machine)) / this.reach(f, 1) : 0.6;
    // Pas assez de pression pour aller jusque-là : elle part quand même, et s'arrête avant.
    const hits = foe && gapOf(machine, foe.machine) <= this.reach(f, p);
    const way = foe ? Math.atan2(foe.machine.position.x - machine.position.x, foe.machine.position.z - machine.position.z) : (yaw ?? machine.yaw);
    const time = (CHARGE.rush + CHARGE.rushFar * Math.min(1, far)) * (1.12 - 0.2 * p);
    this.combat.stage.arena.tell('rush', { by: f.id, who: hits ? foe.id : NOBODY, yaw: round(way), time: round(time), p: round(p) });
    return true;
  }
  /** On laisse retomber la vapeur. */
  relax(f: Fighter) {
    this.of(f).held = null;
  }
  /** Un robot charge : il chauffe sous les yeux de l'autre, puis part tout seul. */
  order(f: Fighter, p: number) {
    if (!this.press(f)) return false;
    this.of(f).until = CHARGE.heat[f.machine.plan.size - 1] * p;
    return true;
  }

  // ------------------------------------------------------------ Le choc

  /** Ce que vaut ce choc, avant le blindage. */
  weight(a: Fighter, b: Fighter, p: number, fracas: boolean) {
    const [m, o] = [a.machine, b.machine];
    const { pieces, stats } = m.evolution;
    const heft = THREE.MathUtils.clamp((massOf(m) / massOf(o)) ** 0.4, 0.45, 1.9);
    const horn = pieces.has('etrave') || pieces.has('machoire') || pieces.has('tunnelier') || m.shapes.has('foreuse') || m.shapes.has('machoires') ? CHARGE.horn : 1;
    const side = Math.abs(bearing(o, m.position));
    const flank = side > 0.9 && !fromBehind(o, m.position) ? CHARGE.flank : 1;
    return HULL[o.plan.size - 1] * (CHARGE.blow + CHARGE.press * p) * (fracas ? 1 + CHARGE.crash : 1) * heft * horn * flank * Math.sqrt(stats.bash) * this.combat.soft(o, m.position, m);
  }

  /** Chez celui qui encaisse : paré, ou pas. On attend son clic jusqu'au dernier moment. */
  private judge(b: Fighter) {
    const s = this.of(b);
    const d = s.due!;
    if (d.ward === null && d.late > 0 && !s.rush && !this.robot(b)) return;
    s.due = null;
    // Lui aussi fonçait : les deux chocs comptent.
    if (s.rush?.who === d.by) this.arrive(b, s.rush);
    const good = d.ward !== null && d.ward <= CHARGE.early && this.able(b);
    if (good) return this.combat.stage.arena.tell('parry', { by: b.id, who: d.by.id });
    this.slam(d.by, b, d.p, d.fracas);
  }

  private slam(a: Fighter, b: Fighter, p: number, fracas: boolean) {
    const { combat } = this;
    const [m, o] = [a.machine, b.machine];
    const at = this.meeting(a, b, this.p);
    const force = (fracas ? 0.6 : 0.2) + 0.4 * p;
    const s = this.of(b);
    s.held = null;
    s.rest = Math.max(s.rest, CHARGE.stunned);
    if (b.local) {
      const blow = this.weight(a, b, p, fracas);
      combat.hurt(b, a.id, blow, o.body.worldToLocal(at.clone()), fracas ? 'fracas' : 'charge');
      if (o.evolution.pieces.has('herisson')) combat.hurt(a, b.id, blow * CHARGE.spikes, m.body.worldToLocal(at.clone()), 'pare');
    }
    const heft = THREE.MathUtils.clamp((massOf(m) / massOf(o)) ** 0.35, 0.5, 1.5);
    this.throw(b, m, (24 + 24 * force) * heft, 3 + 6 * force);
    this.throw(a, o, 15 / heft, 2);
    this.sparkle(a, b, at, force);
    this.onMeet(a, b, fracas ? 'fracas' : 'choc', force);
  }

  private parried(a: Fighter, b: Fighter) {
    const { combat } = this;
    const [s, d] = [this.of(a), this.of(b)];
    s.rush = d.due = null;
    s.rest = Math.max(s.rest, CHARGE.rest[a.machine.plan.size - 1] + 0.7);
    d.primed = CHARGE.primed;
    d.rest = 0;
    const at = this.meeting(a, b, this.p);
    if (b.local) combat.hurt(a, b.id, HULL[a.machine.plan.size - 1] * CHARGE.parried, a.machine.body.worldToLocal(at.clone()), 'pare');
    this.throw(a, b.machine, 42, 7);
    this.throw(b, a.machine, 5, 1);
    this.sparkle(a, b, at, 0.45, '#fff0cc');
    this.onMeet(a, b, 'pare', 0.45);
    combat.board.parry(a, b);
  }

  /** Jetée loin de l'autre : après un choc, les deux machines ne se touchent plus. */
  private throw(f: Fighter, from: Machine, speed: number, up: number) {
    const { machine } = f;
    const way = this.q.set(machine.position.x - from.position.x, 0, machine.position.z - from.position.z).normalize();
    machine.rock(way.x, way.z, Math.min(0.5, speed / 90));
    machine.jolt(up);
    if (!f.local) return;
    machine.speed *= 0.1;
    this.combat.of(f).push.copy(way.multiplyScalar(speed * machine.plan.u ** 0.55));
  }

  // ------------------------------------------------------------ Le temps qui passe

  update(dt: number) {
    for (const f of this.combat.stage.arena.fighters) this.live(dt, f, this.of(f));
  }

  private live(dt: number, f: Fighter, s: Stance) {
    const { machine } = f;
    s.rest = Math.max(0, s.rest - dt);
    s.primed = Math.max(0, s.primed - dt);
    if (s.due) {
      s.due.late -= dt;
      this.judge(f);
    }
    if (!f.alive) return void (s.held = s.rush = null);
    if (f.local) {
      if (s.held !== null && !this.able(f)) s.held = null;
      if (s.held !== null && (s.held += dt) > (s.until || CHARGE.most)) this.release(f, this.robot(f) ? null : this.gaze());
      machine.cocked = s.held !== null;
      machine.primed = s.primed > 0;
      if (s.held !== null) this.stoke(dt, f);
    } else {
      // Vue de loin : on compte depuis qu'elle chauffe.
      if (machine.cocked && s.held === null && !s.rush) this.onHeat(f);
      s.held = machine.cocked && !s.rush ? (s.held ?? 0) + dt : null;
    }
    if (f.local && s.held !== null && s.held <= dt * 1.5) this.onHeat(f);
    if (s.held !== null || machine.primed) this.glow(dt, f, s.held === null ? 0.3 : this.heat(f));
    if (s.rush) this.run(dt, f, s.rush);
  }
  /** Où je regarde ; branché par main. */
  gaze: () => number | null = () => null;

  /** En chauffant : elle se tourne vers sa cible si on ne touche pas au volant, et prend du recul. */
  private stoke(dt: number, f: Fighter) {
    const { machine } = f;
    const yaw = this.robot(f) ? null : this.gaze();
    const foe = this.target(f, yaw);
    if (!foe) return;
    const { x, z } = foe.machine.position;
    const [dx, dz] = [x - machine.position.x, z - machine.position.z];
    const d = Math.hypot(dx, dz) || 1;
    if (!machine.manual?.turn) machine.yaw += THREE.MathUtils.clamp(wrap(Math.atan2(dx, dz) - machine.yaw), -1.8 * dt, 1.8 * dt);
    const short = CHARGE.room[machine.plan.size - 1] - gapOf(machine, foe.machine);
    if (short > 0) this.combat.of(f).push.add(this.q.set(-dx / d, 0, -dz / d).multiplyScalar(Math.min(1, short / 4) * (6 + 5 * machine.plan.u) * 3.2 * dt));
  }

  /** La machine fonce : de plus en plus vite, et pile à l'heure dite sur la tôle d'en face. */
  private run(dt: number, f: Fighter, r: Rush) {
    const { machine } = f;
    const before = r.t;
    r.t += dt;
    const foe = r.who;
    if (foe && (!foe.alive || hidden(foe) || this.combat.moored(foe))) return this.miss(f, foe);
    if (!f.alive || hidden(f) || machine.busy) return void (this.of(f).rush = null);
    const { position } = machine;
    if (foe) r.yaw = Math.atan2(foe.machine.position.x - position.x, foe.machine.position.z - position.z);
    const left = foe ? Math.hypot(foe.machine.position.x - position.x, foe.machine.position.z - position.z) - nose(machine, foe.machine) : this.reach(f, r.p) * 0.6 * (1 - before / r.time);
    const [now, next] = [Math.min(1, before / r.time) ** 2.2, Math.min(1, r.t / r.time) ** 2.2];
    const step = before >= r.time ? 0 : Math.min((Math.max(0, left) * (next - now)) / Math.max(1e-4, 1 - now), 75 * dt);
    machine.yaw += THREE.MathUtils.clamp(wrap(r.yaw - machine.yaw), -10 * dt, 10 * dt);
    if (f.local) {
      machine.turn = 0;
      // Les roues, le sable et les murs suivent d'eux-mêmes : c'est sa vraie allure.
      machine.speed = step / dt;
      this.wall(dt, f, r, step);
    } else {
      r.at.x += Math.sin(r.yaw) * step;
      r.at.z += Math.cos(r.yaw) * step;
      if (foe) position.copy(r.at);
    }
    if (!this.of(f).rush) return;
    this.trail(dt, f, r);
    if (!f.local) return void (r.t > r.time + 1.5 && (this.of(f).rush = null));
    if (r.t < r.time) return;
    if (!foe) return void this.end(f, CHARGE.missed);
    if (left - step > 4 + machine.plan.u * 2) return this.miss(f, foe);
    // Le contact est là ; mon clic a encore un souffle pour arriver.
    if (r.click === null && r.t < r.time + CHARGE.late && !this.robot(f)) return;
    this.arrive(f, r);
  }

  private arrive(f: Fighter, r: Rush) {
    f.machine.speed = 0;
    // L'élan s'efface en apprenant le choc : il porte encore le clic de celui d'en face.
    if (!r.who) return void (this.of(f).rush = null);
    this.combat.stage.arena.tell('crash', { by: f.id, who: r.who.id, p: r.p, fracas: r.click !== null && r.click <= CHARGE.early });
  }
  private end(f: Fighter, rest: number) {
    const s = this.of(f);
    s.rush = null;
    s.rest = Math.max(s.rest, rest);
    if (f.local) f.machine.speed = Math.min(f.machine.speed, f.machine.plan.handling.speed);
  }
  private miss(f: Fighter, foe: Fighter) {
    this.end(f, CHARGE.missed + 0.4);
    const { me } = this.combat.stage.arena;
    if (f === me || foe === me) this.combat.board.hits.shout(f === me ? foe : f, f === me ? 'Raté' : 'Esquivé', f !== me);
  }

  /** Un immeuble sur le chemin : c'est lui qui prend. */
  private wall(dt: number, f: Fighter, r: Rush, step: number) {
    const { machine } = f;
    const { u, l, handling } = machine.plan;
    if (step < 6 * dt) return;
    const [sin, cos] = [Math.sin(r.yaw), Math.cos(r.yaw)];
    const hit = machine.obstacles.some((o) => o.r > 0 && (!r.who || Math.hypot(o.x - r.who.machine.position.x, o.z - r.who.machine.position.z) > 2) && Math.hypot(o.x - machine.position.x - sin * step, o.z - machine.position.z - cos * step) < o.r + handling.girth && (o.x - machine.position.x) * sin + (o.z - machine.position.z) * cos > 0.6 * Math.hypot(o.x - machine.position.x, o.z - machine.position.z));
    r.stuck = hit ? r.stuck + dt : 0;
    if (r.stuck < 0.08) return;
    const at = this.p.copy(machine.body.position).add(this.q.set(sin * l * 0.5, 0, cos * l * 0.5));
    this.combat.onBlast(at, 2 + 1.2 * u, 16 * u * (0.6 + r.p), f.id);
    this.combat.stage.shake(0.5, at);
    this.combat.stage.dust(at, 16, u, 8);
    this.end(f, CHARGE.missed);
    this.combat.of(f).push.set(-sin, 0, -cos).multiplyScalar(14);
    machine.speed = 0;
  }

  // ------------------------------------------------------------ Ce qu'on en voit

  /** L'avant rougit et tremble, les cheminées crachent : on doit la voir venir de loin. */
  private glow(dt: number, f: Fighter, k: number) {
    const { machine } = f;
    const { particles } = this.combat.stage;
    const { u, w, h, l } = machine.plan;
    const s = u ** 0.8;
    const mine = f === this.combat.stage.arena.me;
    if (k > 0.5) machine.rock(Math.random() - 0.5, Math.random() - 0.5, 0.012 * k);
    for (let n = dt * (14 + 60 * k); n > Math.random(); n--) {
      const at = machine.body.localToWorld(this.p.set((Math.random() - 0.5) * w * 0.8, (Math.random() - 0.6) * h * 0.6, l * 0.46));
      particles.emit(at, [(Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4], { color: mine ? (k >= 1 ? '#ffd08a' : '#ff9a3c') : '#ff3a14', power: 2 + 4 * k, size: (0.3 + 0.3 * k) * s, grow: 0.9 * s, heat: 1, life: 0.3 });
    }
    if (Math.random() < dt * 50 * k) this.gush(f, 1, mine ? '#d9d0c0' : '#1a1512');
    if (k >= 1 && Math.random() < dt * 12) particles.spark(machine.body.localToWorld(this.p.set(0, 0, l * 0.5)), 8, '#ffc27a', 8 * Math.sqrt(u));
  }
  /** Un jet de vapeur par les cheminées. */
  private gush(f: Fighter, n: number, color = '#d9d0c0') {
    const { machine } = f;
    const { u } = machine.plan;
    const vents = machine.exhausts;
    for (let i = 0; i < n; i++) {
      if (vents.length) vents[i % vents.length].getWorldPosition(this.p);
      else this.p.copy(machine.body.position).setY(machine.body.position.y + machine.plan.h * 0.6);
      this.combat.stage.particles.emit(this.p, [(Math.random() - 0.5) * 5, (6 + Math.random() * 7) * Math.sqrt(u), (Math.random() - 0.5) * 5], { color, size: 0.4 * u, grow: 2.2 * u, opacity: 0.5, life: 0.8 + Math.random() * 0.5 });
    }
  }
  private trail(dt: number, f: Fighter, r: Rush) {
    const { machine } = f;
    const { u } = machine.plan;
    const k = Math.min(1, r.t / r.time);
    const { particles } = this.combat.stage;
    const [sin, cos] = [Math.sin(r.yaw), Math.cos(r.yaw)];
    for (let n = dt * (30 + 90 * k); n > Math.random(); n--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = machine.position.x - sin * machine.plan.l * 0.3 + cos * side * machine.plan.w * 0.5;
      const z = machine.position.z - cos * machine.plan.l * 0.3 - sin * side * machine.plan.w * 0.5;
      particles.emit(this.p.set(x, heightAt(x, z) + 0.4 * u, z), [-sin * 9 * k + cos * side * (3 + Math.random() * 7), 2 + Math.random() * 5, -cos * 9 * k - sin * side * (3 + Math.random() * 7)], { color: n % 3 < 1 ? '#6a4a30' : '#9a7147', size: 0.7 * u, grow: 2.6 * u, opacity: 0.6, life: 1 + Math.random() * 0.6 });
    }
    this.glow(dt, f, 0.6 + 0.4 * r.p);
  }

  /** Les étincelles, la tôle arrachée, le sable soulevé des deux côtés. */
  private sparkle(a: Fighter, b: Fighter, at: THREE.Vector3, force: number, color = '#ffc27a') {
    const { stage, shards, slabs } = this.combat;
    const { u } = b.machine.plan;
    const k = Math.sqrt(u);
    const out = this.q.subVectors(b.machine.position, a.machine.position).setY(0).normalize();
    stage.particles.spark(at, Math.round(60 + 160 * force), color, (13 + 12 * force) * k);
    stage.particles.emit(at, [0, 1, 0], { color: '#ffb878', power: 5 + 5 * force, size: (1 + 1.4 * force) * u, grow: 4 * u, heat: 1, life: 0.16 });
    const foot = at.clone().setY(heightAt(at.x, at.z));
    stage.dust(foot, Math.round(16 + 26 * force), 1.3 * u, (8 + 9 * force) * k);
    if (color !== '#ffc27a') return;
    shards.throw(at, Math.round(8 + 26 * force), 9 + 7 * force * k, 0.5 * u ** 0.75, out);
    const fracas = force > 0.6;
    // De vrais pans de coque s'en vont ; au fracas, il en pleut.
    slabs.throw(at, fracas ? 4 : 1, 8 + 8 * force * k, 1.15 * u ** 0.85, out, b.color);
    if (!fracas) return;
    slabs.throw(at, 4, 11 + 4 * k, 0.8 * u ** 0.85, undefined, b.color);
    shards.throw(at, 16, 13 + 4 * k, 0.6 * u ** 0.75);
    // La chaudière d'en face crache : une gerbe de feu, puis de la vapeur et de la suie.
    for (let i = 0; i < 12; i++) {
      const way = i * 2.4;
      const wide = (3 + 5 * Math.random()) * k;
      stage.particles.emit(at, [Math.cos(way) * wide + out.x * 5 * k, (3 + 7 * Math.random()) * k, Math.sin(way) * wide + out.z * 5 * k], { color: i % 3 ? '#ff8a3a' : '#ffd9a0', power: 3, size: 0.9 * u, grow: 2.6 * u, heat: 1, life: 0.2 + 0.25 * Math.random() });
      stage.particles.emit(at, [Math.cos(way) * wide * 0.8, (4 + 6 * Math.random()) * k, Math.sin(way) * wide * 0.8], { color: i % 2 ? '#cfc6b8' : '#3a322c', size: 0.8 * u, grow: 1.7 * u, opacity: 0.55, life: 1 + 1.2 * Math.random() });
    }
  }
}

/** Du centre de `a` au centre de `b`, quand l'avant de `a` touche. */
function nose(a: Machine, b: Machine) {
  const turn = Math.abs(bearing(b, a.position));
  const deep = (Math.abs(Math.cos(turn)) * b.plan.l + Math.abs(Math.sin(turn)) * b.plan.w) * 0.46;
  return Math.max(a.plan.l * 0.46 + deep, a.plan.handling.girth + b.plan.handling.girth) + 0.3;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const round = (v: number) => Math.round(v * 1000) / 1000;
