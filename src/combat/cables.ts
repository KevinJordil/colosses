import * as THREE from 'three';
import type { Fighter, Happenings } from '../arena';
import { discard, type Prize } from '../cargo';
import { Harpoon } from '../harpoon';
import { Line } from '../perch';
import { PIECES, type PieceId } from '../pieces';
import { hidden, massOf } from './body';
import type { Combat } from './combat';
import { NOBODY, TITAN } from './events';
import { Quarry, stealable, type Target } from './target';

type Cable = Happenings['cable'];
/** Secondes entre deux nouvelles d'un harpon. */
const NEWS = 0.18;

/** Tous les harpons de la partie : le mien, ceux des robots, et ceux qu'on ne voit que de loin. */
export class Cables {
  readonly group = new THREE.Group();
  /** Où en est chaque harpon, par tireur. */
  readonly live = new Map<number, Cable>();
  private quarries = new Map<Fighter, Quarry>();
  private lines = new Map<number, { line: Line; tip: THREE.Vector3; tension: number }>();
  /** Harpons des machines sans pilote simulées ici. */
  private bots = new Map<Fighter, { harpoon: Harpoon; pull: boolean }>();
  private news = new Map<number, { left: number; phase: string }>();
  /** Pièces arrachées par d'autres, en route vers chez eux. */
  private flying: { body: THREE.Group; from: THREE.Vector3; to: Fighter; t: number }[] = [];
  /** Vols confirmés par le propriétaire, en attente que la pièce arrive. */
  private due = new Set<string>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private look = 0;
  private time = 0;

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    // Le robot part, ou quelqu'un d'autre le conduit : son harpon n'est plus à moi.
    arena.on('owner', ({ who, local, bot }) => (local && bot) || this.unhand(who));
    arena.on('gone', ({ who }) => this.unhand(who));
    arena.on('cable', (c) => {
      const was = this.live.get(c.by);
      this.live.set(c.by, c);
      if (c.phase === 'hooked' && was?.phase !== 'hooked') this.bitten(c);
    });
    arena.on('rob', ({ by, who, piece }) => {
      const victim = arena.fighter(who);
      const thief = arena.fighter(by);
      if (!victim || !thief) return;
      // Le tireur a déjà la pièce au bout de son câble ; les autres la voient partir d'ici.
      if (!thief.local) this.tornOff(victim, thief, piece);
      if (victim.local) {
        const held = victim.alive && this.combat.of(victim).safe <= 0 && !this.combat.harmless(by) && stealable(victim, piece);
        if (held) {
          this.strip(victim, piece);
          combat.stage.changed(victim);
          arena.tell('robbed', { by, who, piece });
        } else combat.stage.changed(victim);
      } else this.strip(victim, piece);
      this.combat.board.robbed(victim, thief, piece);
    });
    arena.on('robbed', ({ by, who, piece }) => {
      if (arena.fighter(by)?.local) this.due.add([by, who, piece].join());
    });
  }

  begin() {
    this.live.clear();
    this.quarries.clear();
    this.news.clear();
    this.due.clear();
    for (const { line } of this.lines.values()) discard(line.group);
    this.lines.clear();
    for (const { harpoon } of this.bots.values()) harpoon.free();
    this.bots.clear();
    for (const f of this.flying) discard(f.body);
    this.flying = [];
  }

  /** Tout ce que mon harpon peut viser d'ici, titan compris. */
  targets(from: Fighter): Target[] {
    const { stage, bench } = this.combat;
    const near = stage.arena.fighters.filter((f) => f !== from && this.combat.open(f) && !hidden(f) && f.machine.position.distanceTo(from.machine.position) < 190);
    return [bench.prizes, ...near.map((f) => this.quarry(f))];
  }

  quarry(f: Fighter) {
    let q = this.quarries.get(f);
    if (!q) this.quarries.set(f, (q = new Quarry(f)));
    q.refresh();
    return q;
  }

  private unhand(who: number) {
    for (const [f, { harpoon }] of this.bots) if (f.id === who) {
      harpoon.drop();
      harpoon.free();
      this.bots.delete(f);
    }
  }

  /** Une machine tombe : plus rien ne la tient, et elle ne tient plus rien. */
  forget(f: Fighter) {
    this.live.delete(f.id);
    if (f === this.combat.stage.arena.me) this.combat.bench.harpoon.drop();
    this.bots.get(f)?.harpoon.drop();
    this.quarries.delete(f);
  }

  /** Qui tient cette machine en ce moment, et par quoi. */
  holding(f: Fighter): Cable[] {
    return [...this.live.values()].filter((c) => c.phase === 'hooked' && c.who === f.id);
  }

  /**
   * Lance le harpon d'une machine sans pilote simulée ici, puis tire tout seul en lâchant quand ça tend.
   * Faux s'il est déjà pris, trop loin, ou si rien ne se vole.
   */
  grapple(by: Fighter, who: Fighter): boolean {
    const { stage } = this.combat;
    if (!by.local || !by.alive || !this.combat.open(who) || hidden(who) || by.machine.busy) return false;
    let bot = this.bots.get(by);
    if (!bot) {
      bot = { harpoon: this.wire(new Harpoon(this.combat.bench.titan, by.color), by), pull: true };
      this.bots.set(by, bot);
      this.group.add(bot.harpoon.group);
    }
    const { harpoon } = bot;
    if (harpoon.phase !== 'ready') return false;
    const quarry = this.quarry(who);
    by.machine.perch.muzzle(this.p);
    quarry.peek(this.p);
    const prize = quarry.prizes.find((p) => p.clear);
    if (!prize || quarry.at(prize, this.q).distanceTo(this.p) > harpoon.range(by.machine, quarry)) return false;
    stage.shake(0.05, this.p);
    return harpoon.fire(by.machine, quarry, prize, this.q.sub(this.p).normalize());
  }

  /** Ce qu'un harpon provoque quand il tient une machine. `by` est simulé ici. */
  wire(harpoon: Harpoon, by: Fighter) {
    const { stage } = this.combat;
    const { particles } = stage;
    harpoon.ripe = (f) => this.combat.armour.open(f) > 0;
    harpoon.onHook = (p) => particles.spark(p, 30, '#ffb35c', 11);
    harpoon.onMiss = (p) => stage.dust(p, 6, 0.7, 5);
    harpoon.onSnap = (p) => particles.spark(p, 40, '#ff7a2a', 14);
    harpoon.onSaw = (p) => particles.spark(p, 7, '#ffe2b0', 9);
    harpoon.onTear = (prize, p, target) => this.tore(prize, p, target, by);
    harpoon.onLand = (prize, _p, target) => this.landed(prize, target, by);
    return harpoon;
  }

  /** Une pièce vient de céder, chez celui qui tire. */
  tore(prize: Prize, p: THREE.Vector3, target: Target, by: Fighter) {
    const { stage } = this.combat;
    const { particles } = stage;
    particles.spark(p, 80, '#ffb35c', 18);
    this.combat.shards.throw(p, 7, 9, 0.5);
    stage.shake(0.4, p);
    if (target.who) stage.arena.tell('rob', { by: by.id, who: target.who.id, piece: prize.id });
  }

  /** La pièce arrive au-dessus de la machine : vrai si elle est bien à nous. */
  landed(prize: Prize, target: Target, by: Fighter): 'soudee' | 'ferraille' | 'perdue' {
    const { who } = target;
    if (!who || !by.alive) return 'perdue';
    const key = [by.id, who.id, prize.id].join();
    if (!this.due.delete(key)) return 'perdue';
    if (!by.evolution.steal(prize.id)) {
      by.evolution.gain({ commun: 30, rare: 60, epique: 120, legendaire: 300 }[PIECES[prize.id].rarity]);
      return 'ferraille';
    }
    by.machine.equip();
    this.combat.stage.changed(by);
    return 'soudee';
  }

  update(dt: number) {
    this.time += dt;
    const { stage, bench } = this.combat;
    const { arena } = stage;
    if ((this.look -= dt) < 0) {
      this.look = 0.25;
      for (const q of this.quarries.values()) q.refresh();
    }
    this.report(dt, arena.me, bench.harpoon);
    for (const [f, bot] of this.bots) {
      if (!f.alive) bot.harpoon.drop();
      const { harpoon } = bot;
      // Il tire, il lâche avant que ça casse : assez bien pour voler, assez mal pour rater.
      if (harpoon.tension > 0.8 || harpoon.swerve === 'now') bot.pull = false;
      else if (harpoon.tension < 0.3) bot.pull = true;
      const { machine } = f;
      if (harpoon.phase !== 'ready' && harpoon.target) {
        const { position } = harpoon.target;
        machine.perch.point({ yaw: Math.atan2(position.x - machine.position.x, position.z - machine.position.z), pitch: 0.05 }, machine.yaw, false, bot.pull ? 9 : 0, dt);
        machine.perch.group.updateMatrixWorld();
      }
      harpoon.update(dt, machine, this.targets(f), bot.pull);
      this.report(dt, f, harpoon);
    }
    for (const c of this.live.values()) this.follow(dt, c);
    this.flying = this.flying.filter((f) => {
      f.t += dt / 1.25;
      const t = Math.min(1, f.t);
      const home = f.to.machine.body.getWorldPosition(this.p);
      home.y += f.to.machine.plan.h;
      f.body.position.lerpVectors(f.from, home, t * t * (3 - 2 * t));
      f.body.position.y += Math.sin(Math.PI * t) * 9;
      f.body.rotateY(dt * 3);
      if (t < 1) return true;
      stage.particles.spark(home, 30, '#ffb35c', 9);
      discard(f.body);
      return false;
    });
  }

  /** Dit aux autres où en est un harpon simulé ici : à chaque changement, puis de temps en temps. */
  private report(dt: number, f: Fighter, h: Harpoon) {
    const last = this.news.get(f.id) ?? { left: 0, phase: 'ready' };
    this.news.set(f.id, last);
    if (h.phase === 'ready' && last.phase === 'ready') return;
    last.left -= dt;
    if (h.phase === last.phase && last.left > 0) {
      // Chez moi, l'état est toujours frais.
      const c = this.live.get(f.id);
      if (c) [c.rope, c.tension, c.torn] = [h.length, h.tension, h.torn];
      return;
    }
    last.left = NEWS;
    last.phase = h.phase;
    const on = h.phase === 'fly' || h.phase === 'hooked';
    const round = (v: number) => Math.round(v * 100) / 100;
    const { x, y, z } = h.claw;
    this.combat.stage.arena.tell('cable', { by: f.id, who: on && h.prize ? (h.target?.who?.id ?? TITAN) : NOBODY, piece: on ? (h.prize?.id ?? null) : null, phase: h.phase, tension: round(h.tension), torn: round(h.torn), rope: round(h.length), tip: [round(x), round(y), round(z)] });
  }

  /** Le câble d'un autre : on le dessine, et s'il tient une de mes machines, il la traîne. */
  private follow(dt: number, c: Cable) {
    const { stage, bench } = this.combat;
    const thief = stage.arena.fighter(c.by);
    if (!thief) return;
    const victim = stage.arena.fighter(c.who);
    const target: Target | null = victim ? this.quarry(victim) : c.who === TITAN ? bench.prizes : null;
    const prize = c.phase === 'hooked' ? target?.prizes.find((p) => p.id === c.piece) : null;
    if (!thief.local) {
      let own = this.lines.get(c.by);
      if (!own) {
        own = { line: new Line(), tip: new THREE.Vector3(...c.tip), tension: 0 };
        this.lines.set(c.by, own);
        this.group.add(own.line.group);
      }
      const muzzle = thief.machine.perch.muzzle(this.q);
      const { perch, yaw, position } = thief.machine;
      if (c.phase === 'ready') own.line.group.visible = false;
      else {
        const goal = prize && target ? target.at(prize, this.p) : c.phase === 'back' ? this.p.copy(muzzle) : this.p.set(...c.tip);
        if (c.phase === 'fly' && own.line.group.visible === false) own.tip.copy(muzzle);
        own.tip.lerp(goal, 1 - Math.exp(-(c.phase === 'hooked' ? 25 : 9) * dt));
        own.tension += (c.tension - own.tension) * Math.min(1, dt * 7);
        own.line.stretch(muzzle, own.tip, c.phase === 'hooked' ? own.tension : 0.7, 0.03 + 0.025 * thief.machine.plan.u, this.time);
        perch.point({ yaw: Math.atan2(own.tip.x - position.x, own.tip.z - position.z), pitch: 0.05 }, yaw, false, c.phase === 'hooked' ? 9 : 0, dt);
      }
    }
    if (!victim?.local || !victim.alive || c.phase !== 'hooked') return;
    // L'autre moitié du câble : ma machine se fait traîner vers celui qui tire.
    const { machine } = victim;
    const [dx, dz] = [thief.machine.position.x - machine.position.x, thief.machine.position.z - machine.position.z];
    const d = Math.hypot(dx, dz);
    if (d < bulkSum(thief, victim) || machine.buried || machine.air > 1) return;
    const over = d - c.rope;
    if (over <= 0) return;
    const mine = massOf(thief.machine) / (massOf(thief.machine) + massOf(machine));
    const go = Math.min(over, 14 * dt) * mine;
    machine.position.x += (dx / d) * go;
    machine.position.z += (dz / d) * go;
    if (Math.random() < dt * 14) stage.dust(this.p.copy(machine.position).setY(machine.body.position.y - machine.plan.h / 2), 1, machine.plan.u * 0.8, 4);
  }

  /** Un crochet vient de mordre : le propriétaire doit savoir qui, quoi, et comment s'en sortir. */
  private bitten(c: Cable) {
    const { stage, board } = this.combat;
    const victim = stage.arena.fighter(c.who);
    if (c.who === TITAN) this.combat.titan.provoke(c.by, 0.5);
    if (!victim || !c.piece) return;
    if (victim.local) victim.machine.jolt(-3);
    if (victim === stage.arena.me) board.hooked();
  }

  /** Fait voler une pièce jusqu'à cette machine, sans rien décider. */
  send(body: THREE.Group, to: Fighter) {
    this.group.add(body);
    this.flying.push({ body, from: body.position.clone(), to, t: 0 });
  }

  private strip(victim: Fighter, piece: PieceId) {
    victim.evolution.lose(piece);
    victim.machine.unfit(piece);
    this.quarry(victim);
  }

  /** Chez les témoins, la pièce s'envole vers le voleur. */
  private tornOff(victim: Fighter, thief: Fighter, piece: PieceId) {
    const quarry = this.quarry(victim);
    const { stage } = this.combat;
    const { fittings } = victim.machine;
    const prize = quarry.prizes.find((p) => p.id === piece);
    if (!prize || !fittings.includes(prize.weld)) return;
    const body = quarry.release(prize);
    this.send(body, thief);
    stage.particles.spark(body.position, 80, '#ffb35c', 18);
    this.combat.shards.throw(body.position, 7, 9, 0.5);
    stage.shake(0.4, body.position);
  }
}

const bulkSum = (a: Fighter, b: Fighter) => a.machine.plan.handling.girth + b.machine.plan.handling.girth + Math.max(b.machine.plan.l, a.machine.plan.l) * 0.4 + 5;
