import type { Fighter } from '../arena';
import { bulkOf, massOf } from '../combat/body';
import type { Verdict } from '../combat/charge';
import type { Combat } from '../combat/combat';
import type { Buildings } from '../buildings/buildings';
import type { Obstacle } from '../terrain';
import { gainOf, HUM, type ShotId } from './mix';
import { Loop, Spot, type Mixer, type Point } from './mixer';

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const about = (spread: number) => 1 + (Math.random() - 0.5) * 2 * spread;

/** Vitesse où un choc commence à compter, et celle où il est à fond selon la taille, en mètres par seconde. */
const SOFT = 2.5;
const HARD = [15, 12, 9.5];
/** De 0 à 1, pour une machine de cette taille : un géant à dix à l'heure pèse plus qu'une petite lancée. */
const blow = (speed: number, size: number) => clamp((speed - SOFT) / (HARD[size - 1] - SOFT)) ** 0.7;
/** Secondes avant le contact où l'on commence à l'entendre venir. */
const BRACE = 1;
/** Le train de chacun, quand il encaisse. */
const GEAR = { chenilles: 'maillons', roues: 'jantes', pattes: 'verins' } as const;
/** Tout ce qui se tait autour d'un choc. */
const REST = ['machine', 'monde', 'action', 'combat', 'musique'] as const;

/** Une machine, telle qu'elle était au pas d'avant : au moment où l'on apprend le choc, elle est déjà freinée. */
interface Past {
  x: number;
  z: number;
  /** Où elle allait, en mètres par seconde. */
  vx: number;
  vz: number;
  speed: number;
  /** Mètres par seconde perdus contre quelque chose. */
  lost: number;
  /** Secondes de contact d'affilée : on ne cogne qu'en arrivant, pas en poussant. */
  touch: number;
  /** Secondes avant de pouvoir recogner un mur. */
  wait: number;
}
interface Blow {
  a: Fighter;
  b: Fighter;
  amount: number;
  /** Une onde dans les jambes, pas une étrave. */
  wave: boolean;
}

/**
 * Les chocs. Il n'invente rien : il lit les coups déjà annoncés, et les vitesses du pas d'avant.
 * Pour que ça se sente, on ne monte pas le volume : tout le reste se tait un quart de seconde, juste avant et pendant.
 */
export class Crashes {
  private past = new Map<number, Past>();
  private blows = new Map<string, Blow>();
  private done = new Map<string, number>();
  private spot: Spot;
  private scrape: Loop;
  private ahead: Spot;
  private brace: Loop;
  private braced = false;
  /** Ma chaudière qui monte en pression, tant que je tiens. */
  private kettle: Spot;
  private boil: Loop;
  private time = 0;

  constructor(private mixer: Mixer, private combat: Combat, private buildings: Buildings, private shot: (id: ShotId, options: Parameters<Mixer['play']>[1]) => unknown) {
    this.spot = new Spot(mixer, 'choc');
    this.scrape = new Loop(mixer, this.spot.in, 0.05);
    // Sur la tranche des chocs : quand tout se tait, il ne reste que lui.
    this.ahead = new Spot(mixer, 'choc');
    this.brace = new Loop(mixer, this.ahead.in, 0.06);
    this.kettle = new Spot(mixer, 'choc');
    this.boil = new Loop(mixer, this.kettle.in, 0.05);
  }

  /** Ce qu'elle perd à pousser : le moteur force d'autant. */
  readonly lost = (id: number) => this.past.get(id)?.lost ?? 0;

  /** Un coup de choc vient d'être annoncé. Les deux moitiés d'un même choc arrivent ensemble : on attend la fin du pas. */
  hurt(who: number, by: number, amount: number, wave: boolean) {
    const { arena } = this.combat.stage;
    const [a, b] = [arena.fighter(by), arena.fighter(who)];
    if (!a || !b || a === b) return;
    const key = `${Math.min(by, who)}-${Math.max(by, who)}`;
    const known = this.blows.get(key);
    // Le plus gros coup dit qui a frappé qui.
    if (!known || known.amount < amount) this.blows.set(key, { a, b, amount, wave });
  }

  update(dt: number, quiet: boolean) {
    this.time += dt;
    const { arena } = this.combat.stage;
    for (const [key, blow] of this.blows) if (!quiet && this.time - (this.done.get(key) ?? -9) > 0.6) {
      this.done.set(key, this.time);
      this.meet(blow);
    }
    this.blows.clear();
    let worst: Fighter | null = null;
    for (const f of arena.fighters) {
      if (!f.machine) continue;
      const lost = this.track(f, dt, quiet);
      if (lost > (worst ? this.lost(worst.id) : 0.8)) worst = f;
    }
    this.rub(worst, dt);
    this.coming(arena.me, dt);
    const heat = this.combat.charge.heat(arena.me);
    if (heat) this.kettle.place(arena.me.machine.position, 50, 9000);
    this.boil.set('vapeur', gainOf(HUM.vapeur) * heat ** 1.4 * 0.8, 0.8 + 0.9 * heat, dt);
  }

  /** Suit une machine, et devine ce qui l'arrête. Rend ce qu'elle perd à pousser, là où on l'entend. */
  private track(f: Fighter, dt: number, quiet: boolean) {
    const { machine } = f;
    const { position: { x, z }, yaw, speed } = machine;
    const was = this.past.get(f.id);
    const [fx, fz] = [Math.sin(yaw), Math.cos(yaw)];
    const now: Past = { x, z, vx: fx * speed, vz: fz * speed, speed, lost: 0, touch: 0, wait: Math.max(0, (was?.wait ?? 0) - dt) };
    this.past.set(f.id, now);
    // Avalée, en l'air, sous le sable ou reposée ailleurs : rien à comparer.
    if (!was || dt <= 0 || !f.alive || machine.air > 0.5 || machine.buried || machine.busy || Math.hypot(x - was.x, z - was.z) > 40 * dt + 1) return 0;
    const at = machine.position;
    if (this.mixer.distance(at) > 160) return 0;
    const gone = ((x - was.x) * fx + (z - was.z) * fz) / dt;
    const short = clamp(Math.abs(speed) - gone * Math.sign(speed), 0, 20);
    const wall = short > 1.2 ? this.wall(f, Math.sign(speed)) : null;
    now.lost = was.lost + ((wall ? short : 0) - was.lost) * Math.min(1, dt * 14);
    now.touch = wall ? was.touch + dt : Math.max(0, Math.min(0.4, was.touch) - dt);
    if (quiet || now.wait > 0) return now.lost;
    const { size } = machine.plan;
    if (wall && !wall.fighter && now.touch < 0.2 && short > 3.4) {
      now.wait = 1.6;
      this.bump(f, short, { x: wall.x + (x - wall.x) * (wall.r / Math.max(wall.r, Math.hypot(x - wall.x, z - wall.z))), y: at.y + 1.5 * machine.plan.u, z: wall.z + (z - wall.z) * (wall.r / Math.max(wall.r, Math.hypot(x - wall.x, z - wall.z))) }, this.dead(wall));
    } else if (was.speed > 4 && speed < was.speed * 0.4) {
      // Lancée, puis presque arrêtée d'un coup au pied d'un immeuble : elle vient d'y entrer.
      const b = this.buildings.list.find((o) => !o.down && Math.hypot(o.at.x - x, o.at.z - z) < o.r + bulkOf(machine) + 3);
      if (b) {
        now.wait = 1.6;
        this.bump(f, was.speed * 1.35, { x: x + fx * bulkOf(machine), y: at.y + 2 * size, z: z + fz * bulkOf(machine) }, false);
      }
    }
    return now.lost;
  }

  /** Ce qu'elle a devant elle et qui ne bouge pas. */
  private wall({ machine }: Fighter, way: number): Obstacle | null {
    const { x, z } = machine.position;
    const reach = machine.plan.handling.girth + 0.7;
    for (const o of machine.obstacles) {
      const [dx, dz] = [o.x - x, o.z - z];
      if (Math.abs(dx) > o.r + reach || Math.abs(dz) > o.r + reach || Math.hypot(dx, dz) > o.r + reach) continue;
      if ((dx * Math.sin(machine.yaw) + dz * Math.cos(machine.yaw)) * way > 0) return o;
    }
    return null;
  }
  /** Un géant mort sonne creux ; une ruine ou un rocher, non. */
  private dead(o: Obstacle) {
    return this.combat.stage.landmarks.list.some((l) => l.obstacle === o);
  }

  /** Deux machines. */
  private meet({ a, b, amount, wave }: Blow) {
    const [m, n] = [a.machine, b.machine];
    const [dx, dz] = [n.position.x - m.position.x, n.position.z - m.position.z];
    const d = Math.hypot(dx, dz) || 1;
    const [p, q] = [this.past.get(a.id), this.past.get(b.id)];
    // De loin, les vitesses qu'on nous raconte sont molles : la force du coup dit le reste.
    const told = amount / (2 * massOf(m) ** 0.85);
    const speed = clamp(Math.max(p && q ? ((p.vx - q.vx) * dx + (p.vz - q.vz) * dz) / d : 0, told), SOFT + 1, 20);
    const force = blow(speed, Math.max(m.plan.size, n.plan.size));
    const t = bulkOf(m) / (bulkOf(m) + bulkOf(n));
    const at = { x: m.position.x + dx * t, y: (m.position.y + n.position.y) / 2 + 1.5 * Math.min(m.plan.u, n.plan.u), z: m.position.z + dz * t };
    const { pieces } = a.evolution;
    const horn = pieces.has('etrave') || pieces.has('machoire') || pieces.has('tunnelier');
    this.clash({ at, force, big: Math.max(m.plan.size, n.plan.size), small: Math.min(m.plan.size, n.plan.size), gear: [GEAR[n.plan.base], GEAR[m.plan.base]], horn, wave });
  }

  /** Une charge : le même choc, avec tout ce que le fracas y ajoute. */
  charge(a: Fighter, b: Fighter, verdict: Verdict, force: number) {
    const [m, n] = [a.machine, b.machine];
    const at = { x: (m.position.x + n.position.x) / 2, y: (m.position.y + n.position.y) / 2 + 2, z: (m.position.z + n.position.z) / 2 };
    const [big, small] = [Math.max(m.plan.size, n.plan.size), Math.min(m.plan.size, n.plan.size)];
    const pare = verdict === 'pare';
    this.clash({ at, force: pare ? 0.4 : 0.35 + 0.65 * force, big, small, gear: [GEAR[n.plan.base], GEAR[m.plan.base]], horn: !pare, wave: pare });
    if (pare) return void this.shot('coque', { at, gain: 0.9, rate: 1.9 * about(0.04) });
    if (verdict !== 'fracas') return;
    this.shot('mur_choc', { at, gain: 0.8, rate: [1, 0.86, 0.74][big - 1] * about(0.05), delay: 0.02 });
    this.shot('fente', { at, gain: 0.7, rate: 0.9 * about(0.06), delay: 0.06 });
    for (const delay of [0.35, 0.62, 0.95]) this.shot('debris', { at, gain: 0.9 - 0.5 * delay, rate: about(0.2), delay: delay + 0.1 * Math.random() });
  }

  /** Assemble un choc : le coup, le train qui encaisse, la tôle qui plie, ce qui retombe, la coque qui résonne. */
  private clash({ at, force, big, small, gear, horn, wave }: { at: Point; force: number; big: number; small: number; gear: (typeof GEAR)[keyof typeof GEAR][]; horn: boolean; wave: boolean }) {
    const main = Math.round((big * 1.2 + small) / 2.2);
    this.clear(at, force, main);
    const low = [1.16, 1, 0.86][big - 1];
    // Un même choc n'a jamais tout à fait la même taille : c'est là que se perd la répétition.
    this.shot(`choc_${main}` as ShotId, { at, gain: (0.62 + 0.5 * force) * (wave ? 0.7 : 1), rate: (1.07 - 0.12 * force) * about(0.05) });
    if (small < main && !wave) this.shot(`choc_${small}` as ShotId, { at, gain: 0.4 + 0.3 * force, rate: 1.1 * about(0.06), delay: 0.02 + 0.04 * Math.random() });
    this.shot(gear[0], { at, gain: 0.5 + 0.5 * force, rate: [1.18, 1, 0.84][small - 1] * about(0.06), delay: 0.03 + 0.03 * Math.random() });
    if (force > 0.3 && !wave) this.shot(gear[1], { at, gain: 0.25 + 0.4 * force, rate: low * about(0.06), delay: 0.1 + 0.05 * Math.random() });
    this.shot('coque', { at, gain: (0.45 + 0.6 * force) * [0.6, 0.85, 1][big - 1], rate: [1.36, 1.05, 0.8][big - 1] * about(0.05), delay: 0.03 });
    if (!wave) this.shot('plie', { at, gain: (0.4 + 0.7 * force) * (horn ? 1.3 : 1), rate: low * about(0.08), delay: (horn ? 0.03 : 0.08) + 0.04 * big * Math.random() });
    if (force > 0.2) this.shot('debris', { at, gain: 0.4 + 0.7 * force, rate: low * about(0.08), delay: 0.22 + 0.11 * big + 0.1 * Math.random() });
    // Un gros choc continue : elle se rassied sur ses tôles, et quelque chose fuit.
    if (force > 0.55 && big > 1 && !wave) this.shot('plie', { at, gain: 0.5 * force, rate: low * 0.82 * about(0.06), delay: 0.75 + 0.5 * Math.random() });
    if (force > 0.35 && Math.random() < 0.5) this.shot('fuite', { at, gain: 0.5 + 0.5 * force, rate: about(0.12), delay: 0.4 + 0.5 * Math.random() });
  }

  /** Une machine dans un mur, un rocher ou un géant mort. */
  private bump(f: Fighter, speed: number, at: Point, hollow: boolean) {
    const { base, size } = f.machine.plan;
    const force = blow(speed, size);
    this.clear(at, force * 0.85, size);
    const low = [1.18, 1, 0.84][size - 1];
    if (!hollow) this.shot('mur_choc', { at, gain: 0.35 + 0.75 * force, rate: low * about(0.06) });
    this.shot(`choc_${size}` as ShotId, { at, gain: (hollow ? 0.6 : 0.4) + 0.4 * force, rate: 1.05 * about(0.06) });
    this.shot(GEAR[base], { at, gain: 0.3 + 0.5 * force, rate: low * about(0.06), delay: 0.04 });
    // Creux et mort depuis longtemps : il répond plus bas que n'importe quelle machine.
    this.shot('coque', { at, gain: hollow ? 0.42 + 0.45 * force : 0.25 + 0.4 * force, rate: hollow ? 0.66 * about(0.06) : [1.36, 1.05, 0.8][size - 1], delay: 0.03 });
    if (force > 0.35) this.shot('plie', { at, gain: 0.2 + 0.5 * force, rate: low * about(0.08), delay: 0.1 });
    if (force > 0.35) this.shot('debris', { at, gain: 0.25 + 0.5 * force, rate: low * about(0.08), delay: 0.35 });
  }

  /** Fait de la place autour : plus c'est près et fort, plus le reste se tait. Un quart de seconde, pas plus. */
  private clear(at: Point, force: number, size: number) {
    const near = this.mixer.hear(at, 70).gain * (0.5 + 0.5 * force);
    if (near > 0.15) this.mixer.hollow(1 - 0.8 * near, 0.16 + 0.1 * size + 0.16 * force, 0.006, 0.25 + 0.1 * size, ...REST);
  }

  /** Quand ça continue de pousser : l'acier laboure. */
  private rub(f: Fighter | null, dt: number) {
    // Au bout d'une seconde ou deux, plus rien ne glisse : il ne reste que le moteur qui force.
    const lost = f ? 0.8 + (this.lost(f.id) - 0.8) * (0.12 + 0.88 * Math.exp(-this.past.get(f.id)!.touch / 1.1)) : 0;
    if (f) this.spot.place({ x: f.machine.position.x + Math.sin(f.machine.yaw) * bulkOf(f.machine), y: f.machine.position.y, z: f.machine.position.z + Math.cos(f.machine.yaw) * bulkOf(f.machine) }, 45, 6000);
    this.scrape.set('frotte', gainOf(HUM.frotte) * clamp((lost - 0.8) / 7) ** 0.8, f ? (0.7 + 0.05 * Math.min(8, lost)) * [1.15, 1, 0.86][f.machine.plan.size - 1] : 1, dt);
  }

  /** L'instant d'avant : quelqu'un m'arrive dessus, ou l'inverse. Tout tremble, puis tout se tait juste avant. */
  private coming(me: Fighter, dt: number) {
    let [near, who]: [number, Fighter | null] = [BRACE, null];
    const mine = this.past.get(me.id);
    if (mine && me.alive && !me.machine.buried) for (const o of this.combat.stage.arena.foes(me)) {
      const p = this.past.get(o.id);
      if (!p || o.machine.buried) continue;
      const [dx, dz] = [p.x - mine.x, p.z - mine.z];
      const d = Math.hypot(dx, dz) || 1;
      const closing = ((mine.vx - p.vx) * dx + (mine.vz - p.vz) * dz) / d;
      // Elles se croisent peut-être : il faut qu'elles soient l'une en face de l'autre.
      const aside = Math.abs((mine.vx - p.vx) * dz - (mine.vz - p.vz) * dx) / d;
      if (closing < 4 || aside > closing * 0.5) continue;
      const left = (d - bulkOf(me.machine) - bulkOf(o.machine) - 1.6) / closing;
      if (left > -0.1 && left < near) [near, who] = [left, o];
    }
    const k = who ? 1 - Math.max(0, near) / BRACE : 0;
    if (who) {
      const { x, y, z } = (Math.abs(mine!.speed) > Math.abs(this.past.get(who.id)!.speed) ? me : who).machine.position;
      this.ahead.place({ x, y, z }, 50, 6000);
      if (near < 0.14 && !this.braced) this.mixer.hollow(0.55, 0.16, 0.03, 0.25, 'machine', 'monde', 'musique');
    }
    this.braced = !!who && near < 0.14;
    this.brace.set('elan', near < 0.05 ? 0 : gainOf(HUM.elan) * k ** 1.5, 0.75 + 0.55 * k, dt);
  }

  stop() {
    this.scrape.stop();
    this.brace.stop();
    this.boil.stop();
    this.past.clear();
    this.blows.clear();
    this.done.clear();
  }
  free() {
    this.stop();
    this.spot.free();
    this.ahead.free();
    this.kettle.free();
  }
}
