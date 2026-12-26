import * as THREE from 'three';
import type { Fighter } from '../arena';
import { calm, options } from '../settings';
import { heightAt } from '../terrain';
import type { Deck } from '../units/deck';
import { Act, Mode } from '../units/kinds';
import { copy, type Person, type Spot } from '../units/person';
import { Arms } from './arms';
import { rim, type Rim } from './flank';
import { ahead, type Job } from '../ahead';
import type { Boarding, Bout } from './session';
import { RIXE } from './tuning';

/** Tout se compte en hauteurs de bonhomme : le pas, le saut, la portée. */
const GAIT = 3.1;
const JUMP = 5.4;
const FALL = 15;
/** Marche qu'on monte sans y penser, et rebord qu'on escalade. */
const STEP = 0.42;
const LEDGE = 2.3;
const GIRTH = 0.26;
const EYE = 0.88;
/** Le pistolet : dégâts, secondes entre deux coups, coups dans le barillet, secondes pour recharger. */
export const PISTOL = { blow: 35, pause: 0.66, shots: 4, load: 2.1, reach: 26, near: 5, far: 13, least: 0.45 } as const;
/** La clé : dégâts, secondes entre deux coups, moment où elle touche, allonge et ouverture. */
const WRENCH = { blow: 27, pause: 0.62, lands: 0.2, reach: 2.1, wide: 0.45 } as const;
const KICK = { blow: 10, pause: 1.15, lands: 0.17, reach: 1.9, wide: 0.55 } as const;

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();

/** Ce que veut le joueur, clavier ou pouces. */
export interface Wish {
  ahead: number;
  side: number;
  jump: boolean;
  fire: boolean;
  hit: boolean;
  kick: boolean;
  load: boolean;
  /** Il empoigne le volant de la vanne, ou lui donne un coup. */
  turn: boolean;
}

/**
 * Mon capitaine, vu par ses yeux. Il marche sur la vraie tôle, relevée par les équipages : ce qui dépasse l'arrête,
 * un rebord s'escalade, une passerelle se traverse, et au-delà du bord il n'y a que le sable.
 */
export class Captain {
  readonly wish: Wish = { ahead: 0, side: 0, jump: false, fire: false, hit: false, kick: false, load: false, turn: false };
  readonly look = { yaw: 0, pitch: 0 };
  body: Person | null = null;
  arms: Arms | null = null;
  shots: number = PISTOL.shots;
  /** Secondes de recharge qui restent. */
  loading = 0;
  /** Le dernier coup porté : quelle part de sa vie, sur cent, quand, et s'il a tué. */
  dealt = { share: 0, since: 9, felled: false, kick: false };
  /** Le dernier coup reçu, et d'où il vient par rapport au regard. */
  taken = { since: 9, from: 0, amount: 0 };
  /**
   * Les deux mains sur le volant d'une vanne : l'aiguille va et vient de 0 à 1, et `from`…`to` est la plage où il faut pousser.
   * `since` : secondes depuis le dernier coup ; `good` : s'il était bon ; `streak` : combien de bons d'affilée.
   */
  wheel: { side: 0 | 1; t: number; from: number; to: number; since: number; good: boolean; streak: number; stall: number } | null = null;
  /** Branché par le module : le vrai volant de cette vanne, dans le monde. */
  rim: (b: Bout, side: 0 | 1, out: Rim) => Rim | null = () => null;
  private helm = rim();
  /** De combien la caméra s'est calée sur le volant. */
  private seat = 0;
  /** Secondes depuis qu'on n'a plus de corps ; 0 s'il est debout. */
  out = 0;
  private wait = 0;
  private club = 0;
  private foot = 0;
  private due: { left: number; kick: boolean } | null = null;
  private vy = 0;
  private aloft = false;
  private v = new THREE.Vector2();
  private climb: { t: number; from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  private eye = 0;
  private stride = 0;
  private pace = 0;
  private turned = { x: 0, y: 0 };
  private life = 0;
  /** Le cap de l'ennemi : on ressort toujours tourné vers lui. */
  private ahead = 0;
  private ray = new THREE.Ray();
  private at = new THREE.Vector3();

  constructor(private boarding: Boarding) {
    boarding.pilot = (u, dt, bout) => this.drive(u, dt, bout);
    boarding.combat.stage.arena.on('wound', ({ who, by, amount, unit, push }) => {
      if (who !== boarding.combat.stage.arena.me.id || unit !== this.body?.id || by === who) return;
      this.taken = { since: 0, from: Math.atan2(-push[0], -push[1]) - this.look.yaw, amount };
    });
  }

  private get units() {
    return this.boarding.units;
  }
  private get me(): Fighter {
    return this.boarding.combat.stage.arena.me;
  }
  /** L'abordage que je vis en ce moment, du dernier tour de treuil jusqu'au choix du vainqueur. */
  get bout(): Bout | null {
    const { me } = this;
    if (!me || !this.boarding.human(me)) return null;
    const bout = this.boarding.of(me);
    return bout && bout.t > RIXE.winch - 0.6 ? bout : null;
  }

  /** On entre : le regard part vers l'ennemi. */
  enter(bout: Bout) {
    const foe = this.boarding.other(bout, this.me);
    const { position } = this.me.machine;
    this.ahead = Math.atan2(foe.machine.position.x - position.x, foe.machine.position.z - position.z);
    this.look.yaw = this.ahead;
    this.look.pitch = -0.07;
    this.ready();
    // Taillés d'avance ; s'il en reste un bout, il passe devant tout le reste.
    [this.arms] = ahead(() => new Arms(this.me.color));
    this.sleeves?.job.first();
    this.boarding.combat.stage.scene.add(this.arms.group);
    this.body = null;
    this.out = 0;
    this.eye = 0;
    this.hush();
  }
  /** Commande mes bras à l'atelier : il y en a pour une bonne seconde de travail, une fois par couleur. */
  ready() {
    const { color } = this.me;
    if (this.sleeves?.color !== color) this.sleeves = { color, job: ahead(() => new Arms(color))[1] };
  }
  private sleeves: { color: string; job: Job } | null = null;
  leave() {
    this.arms?.dispose();
    this.arms = null;
    this.body = null;
    this.units.look.inside = null;
    this.hush();
  }
  hush() {
    Object.assign(this.wish, { ahead: 0, side: 0, jump: false, fire: false, hit: false, kick: false, load: false, turn: false });
  }

  turn(dx: number, dy: number) {
    const k = 0.0022 * options.mouse;
    this.look.yaw -= dx * k;
    this.look.pitch = THREE.MathUtils.clamp(this.look.pitch - dy * k, -1.35, 1.2);
    this.turned.x += dx * 0.0011;
    this.turned.y += dy * 0.0009;
  }

  // ------------------------------------------------------------ Bouger

  /** À chaque pas, à la place de sa tête de robot. Vrai : il est conduit à la main. */
  private drive(u: Person, dt: number, bout: Bout) {
    if (this.body !== u) this.wake(u);
    const { wish } = this;
    const free = !bout.end;
    this.wait -= dt;
    this.club -= dt;
    this.foot -= dt;
    if (this.loading > 0 && (this.loading -= dt) <= 0) this.shots = PISTOL.shots;
    const [sin, cos] = [Math.sin(this.look.yaw), Math.cos(this.look.yaw)];
    let [wx, wz] = free ? [sin * wish.ahead - cos * wish.side, cos * wish.ahead + sin * wish.side] : [0, 0];
    const n = Math.hypot(wx, wz);
    if (n > 1) [wx, wz] = [wx / n, wz / n];
    this.crank(u, dt, bout, free, n > 0.3);
    if (this.wheel) [wx, wz] = [0, 0];
    if (this.wheel) this.settle(u, bout, dt);
    if (u.mode === Mode.rope) this.walkPlank(u, wx, wz, dt);
    else if (u.mode === Mode.deck) this.walk(u, wx, wz, dt, bout);
    if (free && !this.wheel) this.fight(u, dt);
    else this.due = null;
    // Ce que les autres voient de lui.
    const deck = this.units.deck(u.at);
    u.yaw = this.look.yaw - (deck?.yaw ?? 0);
    if (u.mode === Mode.rope) u.face = this.look.yaw;
    if (u.act === Act.hit && u.beat < 0.5) return true;
    if (u.act === Act.shoot && u.beat < 0.4) return true;
    u.aim = 0;
    u.play(this.climb ? Act.climb : this.pace > 0.4 ? Act.walk : Act.idle);
    return true;
  }

  private wake(u: Person) {
    this.wheel = null;
    this.body = u;
    this.shots = PISTOL.shots;
    this.loading = 0;
    this.vy = 0;
    this.aloft = false;
    this.climb = null;
    this.due = null;
    this.v.set(0, 0);
    this.life = u.life;
    this.look.yaw = this.ahead;
    this.look.pitch = -0.07;
    this.units.look.inside = u;
  }

  /** Ce qui l'arrête à cet endroit : la plus haute tôle sous son corps, au-dessus de ce qu'il sait enjamber. `out` : de quel côté en sortir. */
  private wall(deck: Deck, x: number, z: number, y: number, tall: number, out?: THREE.Vector2) {
    let top = -Infinity;
    out?.set(0, 0);
    for (let i = 0; i < 8; i++) {
      const s = i * 0.7854;
      const [dx, dz] = [Math.sin(s), Math.cos(s)];
      const h = deck.floor(x + dx * GIRTH * tall, z + dz * GIRTH * tall);
      if (h === null || h <= y + STEP * tall) continue;
      out?.sub(this.side.set(dx, dz));
      if (h > top) top = h;
    }
    return top;
  }
  private side = new THREE.Vector2();
  private exit = new THREE.Vector2();

  private walk(u: Person, wx: number, wz: number, dt: number, bout: Bout) {
    const { tall, at } = u;
    let deck = this.units.deck(at);
    if (!deck) return;
    if (this.climb) {
      const { climb } = this;
      climb.t = Math.min(1, climb.t + dt / 0.42);
      const t = climb.t;
      // D'abord il se hisse, ensuite il passe par-dessus.
      const up = Math.min(1, t * 1.5);
      const over = Math.max(0, (t - 0.5) * 2);
      at.x = climb.from.x + (climb.to.x - climb.from.x) * over;
      at.z = climb.from.z + (climb.to.z - climb.from.z) * over;
      at.y = climb.from.y + (climb.to.y + 0.05 * tall - climb.from.y) * up * (2 - up);
      this.pace = 0;
      if (t >= 1) this.climb = null;
      return;
    }
    // Il prend de l'élan et s'arrête en deux pas ; en l'air, il ne corrige presque plus.
    const grip = 1 - Math.exp(-dt * (this.aloft ? 2.2 : 13));
    this.v.x += (wx * GAIT * tall - this.v.x) * grip;
    this.v.y += (wz * GAIT * tall - this.v.y) * grip;
    if (this.wish.jump && !this.aloft && !bout.end) {
      this.vy = JUMP * tall;
      this.aloft = true;
      this.boarding.cry('releve', u.p, bout);
    }
    this.wish.jump = false;
    if (!this.aloft && (wx || wz) && this.board(u, wx, wz)) return;
    const { yaw } = deck;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const [lx, lz] = [(this.v.x * cos - this.v.y * sin) * dt, (this.v.x * sin + this.v.y * cos) * dt];
    const pushing = Math.hypot(wx, wz) > 0.3;
    // Son corps d'abord. S'il frôle déjà un meuble, en retombant d'une caisse par exemple, il en est repoussé ; son milieu, lui, n'entre jamais dans rien.
    const { exit } = this;
    const stuck = this.wall(deck, at.x, at.z, at.y, tall, exit) > -Infinity;
    const free = (x: number, z: number) => {
      const h = deck!.floor(x, z);
      if (h !== null && h > at.y + STEP * tall) return false;
      if (this.wall(deck!, x, z, at.y, tall) > -Infinity && !(stuck && (x - at.x) * exit.x + (z - at.z) * exit.y >= 0)) return false;
      return this.aloft || h !== null;
    };
    if (stuck && exit.lengthSq() > 1e-4) {
      exit.normalize();
      const [x, z] = [at.x + exit.x * 2.5 * tall * dt, at.z + exit.y * 2.5 * tall * dt];
      if (free(x, z)) [at.x, at.z] = [x, z];
    }
    const [x0, z0] = [at.x, at.z];
    if (free(at.x + lx, at.z + lz)) [at.x, at.z] = [at.x + lx, at.z + lz];
    else if (free(at.x + lx, at.z)) at.x += lx;
    else if (free(at.x, at.z + lz)) at.z += lz;
    const gone = Math.hypot(at.x - x0, at.z - z0);
    this.pace += (gone / Math.max(1e-4, dt) / tall - this.pace) * Math.min(1, dt * 12);
    this.stride += (gone / tall) * 3.6;
    u.stride += (gone / tall) * 6.5;
    // Bloqué par un rebord qu'on peut attraper : il grimpe tout seul.
    if (pushing && gone < Math.hypot(lx, lz) * 0.45) {
      const l = Math.hypot(lx, lz) || 1;
      for (const far of [0.5, 0.75]) {
        const [tx, tz] = [at.x + (lx / l) * far * tall, at.z + (lz / l) * far * tall];
        const h = deck.floor(tx, tz);
        if (h === null || h < at.y + STEP * tall || h > at.y + LEDGE * tall || this.wall(deck, tx, tz, h, tall) > -Infinity) continue;
        this.climb = { t: 0, from: new THREE.Vector3(at.x, at.y, at.z), to: new THREE.Vector3(tx, h, tz) };
        this.aloft = false;
        this.vy = 0;
        return;
      }
    }
    const floor = deck.floor(at.x, at.z);
    if (!this.aloft) {
      if (floor === null || floor < at.y - STEP * tall) {
        this.aloft = true;
        this.vy = 0;
      } else at.y += THREE.MathUtils.clamp(floor - at.y, -9 * tall * dt, 7 * tall * dt);
      return;
    }
    this.vy -= FALL * tall * dt;
    at.y += this.vy * dt;
    if (floor !== null && at.y <= floor) {
      at.y = floor;
      return this.land(u);
    }
    if (floor === null && this.vy < 0) this.elsewhere(u, bout);
    deck = this.units.deck(at);
    this.units.where(at, a);
    if (a.y < heightAt(a.x, a.z) + 0.2 * tall) {
      this.aloft = false;
      this.units.overboard(u, this.v.x || 0.1, this.v.y || 0.1);
    }
  }

  private land(u: Person) {
    if (this.vy < -7 * u.tall) this.eye -= 0.16 * u.tall;
    this.vy = 0;
    this.aloft = false;
    this.units.rush(u);
  }

  /** Il saute dans le vide : y a-t-il un autre pont dessous, chez lui ou chez l'autre ? */
  private elsewhere(u: Person, bout: Bout) {
    this.units.where(u.at, a);
    for (const f of [bout.by, bout.who]) for (const [i, deck] of (this.units.ship(f.id)?.decks ?? []).entries()) {
      if (f.id === u.at.host && i === u.at.deck) continue;
      deck.local(a, b);
      const h = deck.floor(b.x, b.z);
      if (h === null || b.y > h || b.y < h - 0.6 * u.tall) continue;
      Object.assign(u.at, { host: f.id, deck: i, x: b.x, y: h, z: b.z });
      return this.land(u);
    }
  }

  /** Devant une passerelle, et décidé à la prendre. */
  private board(u: Person, wx: number, wz: number) {
    for (const o of [this.boarding.other(this.boarding.of(this.me)!, this.me)]) for (const { a: one, b: two } of this.units.mooring?.planks(this.me, o) ?? []) {
      const [here, far] = one.host === u.at.host ? [one, two] : [two, one];
      if (here.host !== u.at.host || here.deck !== u.at.deck) continue;
      if (Math.hypot(here.x - u.at.x, here.z - u.at.z) > 0.85 * u.tall || Math.abs(here.y - u.at.y) > 0.9 * u.tall) continue;
      this.units.where(here, b);
      this.units.where(far, c);
      c.sub(b).setY(0).normalize();
      if (wx * c.x + wz * c.z < 0.5) continue;
      this.step(u, here, far);
      return true;
    }
    return false;
  }
  private step(u: Person, here: Spot, far: Spot) {
    copy(u.ra, here);
    copy(u.rb, far);
    u.roped = u.homing = false;
    u.plank = true;
    u.mode = Mode.rope;
    u.t = 0.02;
    u.span = 1.2;
    this.units.rush(u);
  }

  private walkPlank(u: Person, wx: number, wz: number, dt: number) {
    this.units.where(u.ra, a);
    this.units.where(u.rb, b);
    const long = Math.max(0.5, a.distanceTo(b));
    c.subVectors(b, a).setY(0).normalize();
    const go = (wx * c.x + wz * c.z) * GAIT * 0.9 * u.tall;
    u.t += (go * dt) / long;
    this.pace += (Math.abs(go) / u.tall - this.pace) * Math.min(1, dt * 12);
    this.stride += (Math.abs(go) * dt * 3.6) / u.tall;
    u.stride += (Math.abs(go) * dt * 6.5) / u.tall;
    this.wish.jump = false;
    if (u.t > 0 && u.t < 1) return;
    copy(u.at, u.t <= 0 ? u.ra : u.rb);
    // Un pas de plus : il ne reprend pas la passerelle à reculons.
    u.mode = Mode.deck;
    u.plank = false;
    u.t = 0;
    this.aloft = false;
    this.vy = 0;
    this.units.rush(u);
  }

  // ------------------------------------------------------------ Le volant de la vanne

  /** La vanne à portée de main, celle de l'autre ou la mienne ; la mienne seulement si on l'a entrouverte. */
  valve(): 0 | 1 | null {
    const u = this.body;
    const bout = this.bout;
    if (!u?.alive || u.mode !== Mode.deck || !bout || !this.boarding.fighting(bout)) return null;
    const side = u.at.host === bout.by.id ? 0 : 1;
    if (this.units.where(bout.valves[side], a).distanceTo(u.p) > RIXE.turn.reach * u.tall) return null;
    return u.at.host === this.me.id && bout.grip[side] < 0.02 ? null : side;
  }
  /** Où est l'aiguille, de 0 à 1 : elle va et vient. */
  get needle() {
    const t = (this.wheel?.t ?? 0) % 2;
    return t < 1 ? t : 2 - t;
  }
  private aimZone(w: NonNullable<Captain['wheel']>) {
    const { zone, tight } = RIXE.turn;
    const wide = Math.max(tight, zone - w.streak * 0.02);
    // Jamais là où est l'aiguille : on a toujours le temps de la voir venir.
    const at = this.needle < 0.5 ? 0.55 + Math.random() * (0.42 - wide) : 0.03 + Math.random() * (0.42 - wide);
    [w.from, w.to] = [at, at + wide];
  }
  /** Les mains sur le volant, il se cale devant en deux pas, sans rien enjamber. */
  private settle(u: Person, bout: Bout, dt: number) {
    const deck = this.units.deck(u.at);
    if (!deck || !this.rim(bout, this.wheel!.side, this.helm)) return;
    deck.local(this.helm.stand, b);
    const { at, tall } = u;
    const [dx, dz] = [b.x - at.x, b.z - at.z], far = Math.hypot(dx, dz);
    if (far < 0.02 * tall) return;
    const go = Math.min(1, dt * 7, (2.2 * tall * dt) / far);
    const open = (x: number, z: number) => deck.floor(x, z) !== null && this.wall(deck, x, z, at.y, tall) === -Infinity;
    if (open(at.x + dx * go, at.z + dz * go)) [at.x, at.z] = [at.x + dx * go, at.z + dz * go];
    else if (open(at.x + dx * go, at.z)) at.x += dx * go;
    else if (open(at.x, at.z + dz * go)) at.z += dz * go;
  }
  private crank(u: Person, dt: number, bout: Bout, free: boolean, moving: boolean) {
    const { wish } = this;
    const push = wish.turn;
    wish.turn = false;
    const side = free ? this.valve() : null;
    const w = this.wheel;
    // On lâche tout pour marcher, tirer ou cogner.
    if (w && (side !== w.side || moving || wish.fire || wish.hit || wish.kick || wish.jump)) return void (this.wheel = null);
    if (side === null) return;
    if (!w) {
      if (!push) return;
      this.wheel = { side, t: Math.random(), from: 0, to: 0, since: 9, good: true, streak: 0, stall: 0 };
      this.aimZone(this.wheel);
      this.sound('verrou');
      return;
    }
    w.since += dt;
    if ((w.stall -= dt) > 0) return;
    w.t += dt / (RIXE.turn.sweep / 2);
    if (!push) return;
    const { needle } = this;
    const { good, streak, best, slip, stall, burn } = RIXE.turn;
    w.good = needle >= w.from - 0.015 && needle <= w.to + 0.015;
    w.since = 0;
    if (w.good) {
      this.boarding.crank(bout, w.side, Math.min(best, good + streak * w.streak), true);
      w.streak++;
      this.sound('croc');
      if (!calm()) this.boarding.combat.stage.shake(0.1);
    } else {
      // Le volant se bloque et la vapeur lui saute au visage.
      this.boarding.crank(bout, w.side, slip, false);
      w.streak = 0;
      w.stall = stall;
      u.life = Math.max(1, u.life - burn);
      this.sound('coup');
    }
    u.act = Act.hit;
    u.beat = 0;
    this.units.rush(u);
    this.aimZone(w);
  }

  // ------------------------------------------------------------ Se battre

  private fight(u: Person, dt: number) {
    const { wish } = this;
    if (wish.load && this.shots < PISTOL.shots && this.loading <= 0) this.reload();
    wish.load = false;
    if (wish.kick && this.foot <= 0 && !this.climb) {
      this.foot = KICK.pause;
      this.due = { left: KICK.lands, kick: true };
      this.arms!.kick = 0;
    } else if (wish.hit && this.club <= 0 && !this.due) {
      this.club = WRENCH.pause;
      this.due = { left: WRENCH.lands, kick: false };
      this.arms!.swing = 0;
      u.act = Act.hit;
      u.beat = 0;
      this.units.rush(u);
      this.boarding.cry('releve', u.p, this.boarding.of(this.me)!);
    } else if (wish.fire && this.wait <= 0 && this.loading <= 0 && !this.due) this.fire(u);
    wish.kick = false;
    if (!this.due || (this.due.left -= dt) > 0) return;
    const { kick } = this.due;
    this.due = null;
    this.strike(u, kick);
  }

  private reload() {
    this.loading = PISTOL.load;
    this.arms!.load = 0;
    this.sound('verrou');
  }
  /** Branché par le panneau : les bruits que je fais. */
  sound: (id: 'verrou' | 'canon' | 'coup' | 'croc' | 'rivet') => void = () => {};

  /** Les yeux, dans le monde. */
  private eyes(u: Person, out: THREE.Vector3) {
    return out.copy(u.p).setY(u.p.y + EYE * u.tall);
  }
  private way(out: THREE.Vector3) {
    const k = Math.cos(this.look.pitch);
    return out.set(Math.sin(this.look.yaw) * k, Math.sin(this.look.pitch), Math.cos(this.look.yaw) * k);
  }

  /** Jusqu'où le regard porte avant de cogner dans une des deux machines. */
  private clear(ray: THREE.Ray, far: number) {
    const bout = this.boarding.of(this.me);
    if (!bout) return far;
    const { p } = this.body!;
    const decks = [bout.by, bout.who].flatMap((f) => this.units.ship(f.id)?.decks ?? []);
    for (let d = 0.8; d < far; d += 0.35) {
      ray.at(d, a);
      if (a.y > Math.max(p.y, ray.origin.y) + 6) return far;
      for (const deck of decks) {
        deck.local(a, b);
        const h = deck.floor(b.x, b.z);
        if (h !== null && b.y < h - 0.12) return d;
      }
    }
    return far;
  }

  /** Qui est au bout du viseur : un ennemi, un des miens, ou personne. */
  facing(): 'enemy' | 'mate' | null {
    const u = this.body;
    if (!u?.alive || this.wheel) return null;
    this.eyes(u, this.ray.origin);
    this.way(this.ray.direction);
    const found = this.units.under(this.ray, this.clear(this.ray, PISTOL.reach * u.tall) + 0.4 * u.tall, -1, u);
    return found && (found.unit.owner === this.me ? 'mate' : 'enemy');
  }

  private fire(u: Person) {
    this.wait = PISTOL.pause;
    this.shots--;
    this.arms!.shot = 0;
    this.look.pitch = Math.min(1.2, this.look.pitch + (calm() ? 0 : 0.028));
    this.eyes(u, this.ray.origin);
    this.way(this.ray.direction);
    const reach = this.clear(this.ray, PISTOL.reach * u.tall);
    const found = this.units.under(this.ray, reach + 0.4 * u.tall, this.me.id);
    const { combat } = this.boarding;
    const end = this.ray.at(found?.distance ?? reach, new THREE.Vector3());
    const from = this.arms!.muzzle(this.at);
    combat.tracers.fire(from, end, combat.tint(this.me.color), 0.05 * u.tall, (at) => combat.stage.particles.spark(at, found ? 8 : 5, '#ffb35c', 6), 0, 150);
    combat.stage.particles.emit(from, [this.ray.direction.x * 2, this.ray.direction.y * 2 + 0.4, this.ray.direction.z * 2], { color: '#ffd08a', power: 3, size: 0.09 * u.tall, grow: 0.3 * u.tall, heat: 1, life: 0.06 });
    combat.stage.particles.emit(from, [this.ray.direction.x * 2.5, 0.8, this.ray.direction.z * 2.5], { color: '#8d8478', size: 0.07 * u.tall, grow: 0.7 * u.tall, opacity: 0.35, life: 0.7 });
    this.sound('canon');
    u.aim = found?.unit.id ?? 0;
    u.act = Act.shoot;
    u.beat = 0;
    this.units.rush(u);
    // De la mitraille : terrible de près, elle s'éparpille au loin. Aller au contact paie.
    const spread = found ? 1 - (1 - PISTOL.least) * THREE.MathUtils.smoothstep(found.distance / u.tall, PISTOL.near, PISTOL.far) : 1;
    if (found) this.wound(found.unit, PISTOL.blow * spread * u.might, this.ray.direction, false);
    if (this.shots <= 0) this.reload();
  }

  private strike(u: Person, kick: boolean) {
    const { reach, wide, blow } = kick ? KICK : WRENCH;
    this.way(c);
    const flat = Math.hypot(c.x, c.z) || 1;
    let best: Person | null = null;
    let least = Infinity;
    for (const o of this.units.all) {
      if (o.owner === this.me || !o.alive || o.mode === Mode.sand) continue;
      a.subVectors(o.p, u.p);
      const d = Math.hypot(a.x, a.z);
      if (d > (reach * u.tall + o.tall * 0.3) || Math.abs(a.y) > 1.1 * u.tall) continue;
      const facing = d < 0.3 * u.tall ? 1 : (a.x * c.x + a.z * c.z) / (d * flat);
      if (facing < wide) continue;
      const score = d - facing * u.tall;
      if (score < least) [best, least] = [o, score];
    }
    if (!best) return;
    this.wound(best, blow * u.might * (0.9 + Math.random() * 0.2), c, kick);
    this.sound(kick ? 'croc' : 'coup');
    if (!calm()) this.boarding.combat.stage.shake(kick ? 0.16 : 0.12);
  }

  private wound(foe: Person, blow: number, way: THREE.Vector3, boot: boolean) {
    const amount = blow * this.boarding.tilt(foe);
    this.dealt = { share: Math.round((100 * amount) / foe.full), since: 0, felled: foe.life - amount <= 0, kick: boot };
    this.boarding.combat.stage.arena.tell('wound', { unit: foe.id, who: foe.owner.id, by: this.me.id, amount: Math.round(amount), push: [way.x, way.z], heavy: true, boot });
  }

  /** Quelqu'un à portée de botte, dos au vide : au doigt, le coup de pied part tout seul. */
  ripe() {
    const u = this.body;
    if (!u?.alive || this.foot > 0) return false;
    this.way(c);
    return this.units.all.some((o) => {
      if (o.owner === this.me || !o.alive || o.p.distanceTo(u.p) > KICK.reach * u.tall) return false;
      if (o.mode === Mode.rope) return true;
      const deck = this.units.deck(o.at);
      if (!deck || o.mode !== Mode.deck) return false;
      const { yaw } = deck;
      return deck.brink(o.at.x, o.at.z, c.x * Math.cos(yaw) - c.z * Math.sin(yaw), c.x * Math.sin(yaw) + c.z * Math.cos(yaw), 3 * o.tall);
    });
  }

  // ------------------------------------------------------------ Voir

  /** Fini : la caméra monte derrière le vainqueur, et l'on voit les deux ponts et la machine vaincue. */
  private crane(camera: THREE.PerspectiveCamera, bout: Bout, dt: number) {
    const { at, yaw, deep, tall } = bout.floor;
    const won = bout.end!.won;
    // Derrière celui qui a gagné, tourné vers l'autre.
    const s = won ? 1 : -1;
    const far = deep * 1.05;
    a.set(at[0] + Math.cos(yaw) * s * far - Math.sin(yaw) * 2.4 * tall, at[1] + 5.2 * tall, at[2] - Math.sin(yaw) * s * far - Math.cos(yaw) * 2.4 * tall);
    camera.position.lerp(a, 1 - Math.exp(-dt * 2.2));
    const to = Math.atan2(-Math.cos(yaw) * s, Math.sin(yaw) * s);
    this.look.yaw += Math.atan2(Math.sin(to - this.look.yaw), Math.cos(to - this.look.yaw)) * (1 - Math.exp(-dt * 2.6));
    this.look.pitch += (-0.42 - this.look.pitch) * (1 - Math.exp(-dt * 2.6));
    camera.rotation.set(this.look.pitch, this.look.yaw + Math.PI, 0, 'YXZ');
    camera.updateMatrixWorld();
    this.units.look.inside = null;
    if (this.arms) this.arms.group.visible = false;
  }

  /** Pose la caméra dans ses yeux ; tombé, on attend au-dessus de la trappe. */
  see(camera: THREE.PerspectiveCamera, dt: number) {
    this.dealt.since += dt;
    this.taken.since += dt;
    const u = this.body;
    if (this.bout?.end) return this.crane(camera, this.bout, dt);
    const alive = !!u?.alive && (u.mode === Mode.deck || u.mode === Mode.rope || u.mode === Mode.hatch);
    if (alive) {
      this.out = 0;
      const { tall } = u;
      if (u.life < this.life - 0.5 && this.taken.since > 0.3) this.taken = { since: 0, from: 0, amount: this.life - u.life };
      this.life = u.life;
      const want = u.p.y + EYE * tall;
      // Les marches ne secouent pas la tête.
      if (!this.eye || Math.abs(this.eye - want) > 3 * tall) this.eye = want;
      this.eye += (want - this.eye) * (1 - Math.exp(-dt * (this.aloft ? 30 : 13)));
      const bob = calm() ? 0 : Math.abs(Math.sin(this.stride)) * 0.022 * tall * Math.min(1, this.pace / 2) * options.shake;
      camera.position.set(u.p.x, this.eye + bob, u.p.z);
      const { bout, helm, wheel } = this;
      const at = wheel && bout ? this.rim(bout, wheel.side, helm) : null;
      this.seat += ((at ? 1 : 0) - this.seat) * (1 - Math.exp(-dt * (at ? 5.5 : 8)));
      let roll = 0;
      if (at) {
        // Le regard se pose sur le volant ; la souris le bouge à peine.
        a.copy(at.at).addScaledVector(at.up, 0.12 * at.u).addScaledVector(at.out, -0.2 * at.u).sub(at.eye);
        const to = Math.atan2(a.x, a.z), k = 1 - Math.exp(-dt * 6);
        this.look.yaw += Math.atan2(Math.sin(to - this.look.yaw), Math.cos(to - this.look.yaw)) * k;
        this.look.pitch += (Math.atan2(a.y, Math.hypot(a.x, a.z)) - this.look.pitch) * k;
      }
      if (this.seat > 0.004) {
        const h = this.seat, load = calm() ? 0 : THREE.MathUtils.clamp(helm.speed / 6, -1, 1) * h * options.shake;
        camera.position.lerp(helm.eye, h);
        // Tout le corps pousse : l'épaule plonge du côté qui descend.
        camera.position.addScaledVector(helm.right, -0.05 * load * helm.u).addScaledVector(helm.out, -0.07 * Math.abs(load) * helm.u);
        camera.position.y -= 0.04 * Math.abs(load) * helm.u;
        roll = 0.055 * load;
        if (at && wheel!.stall > 0 && !calm()) roll += Math.sin(this.dealt.since * 70) * 0.006 * wheel!.stall;
      }
      camera.rotation.set(this.look.pitch, this.look.yaw + Math.PI, roll, 'YXZ');
    } else {
      this.seat = 0;
      this.out += dt;
      this.units.look.inside = null;
      const ship = this.units.ship(this.me.id);
      const deck = ship?.decks[0];
      if (deck && ship.hatch >= 0) {
        const tall = this.boarding.of(this.me)?.floor.tall ?? 2;
        deck.place(deck.xOf(ship.hatch), deck.height(ship.hatch), deck.zOf(ship.hatch), a);
        const foe = this.boarding.of(this.me);
        const to = foe ? this.boarding.other(foe, this.me).machine.position : this.me.machine.position;
        const [dx, dz] = [to.x - a.x, to.z - a.z];
        const n = Math.hypot(dx, dz) || 1;
        // À l'aplomb du mur, au-dessus : on voit le pont et par où l'on ressort, pas le dos des tôles.
        b.set(a.x - (dx / n) * 0.5 * tall, a.y + 3.9 * tall, a.z - (dz / n) * 0.5 * tall);
        camera.position.lerp(b, 1 - Math.exp(-dt * 3.2));
        this.look.yaw += Math.atan2(Math.sin(Math.atan2(dx, dz) - this.look.yaw), Math.cos(Math.atan2(dx, dz) - this.look.yaw)) * (1 - Math.exp(-dt * 3));
        this.look.pitch += (-0.55 - this.look.pitch) * (1 - Math.exp(-dt * 3));
        camera.rotation.set(this.look.pitch, this.look.yaw + Math.PI, 0, 'YXZ');
      }
      this.eye = 0;
    }
    camera.updateMatrixWorld();
    if (this.arms) {
      this.arms.group.visible = alive && u!.mode !== Mode.hatch;
      this.arms.hold(this.wheel && this.seat > 0 ? { rim: this.helm, since: this.wheel.since, good: this.wheel.good, back: this.wheel.side === (this.bout?.by === this.me ? 0 : 1) } : null);
      this.arms.update(dt, camera, this.stride, Math.min(1, this.pace / 2.5) * (calm() ? 0 : 1), this.turned);
      this.arms.group.updateMatrixWorld(true);
    }
    this.turned.x = this.turned.y = 0;
  }
}
