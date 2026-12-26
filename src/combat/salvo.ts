import * as THREE from 'three';
import type { Fighter } from '../arena';
import { heightAt } from '../terrain';
import { BROADSIDE } from '../shapes/battery';
import { batteryOf } from './broadside';
import { gapOf, hidden, turretsOf } from './body';
import { POWER, type Combat } from './combat';

import { drape, groundDisc } from './fx';

/** Secondes pour remonter en pression sans rien faire ; taper fort va bien plus vite. */
const REST = 17;
/** Secondes à tenir la visée pour que tous les obus tombent au même endroit. */
export const STEADY = 1.25;
/** Obus d'une salve, selon la taille. */
const SHELLS = [3, 4, 5];

interface Battery {
  /** Pression, de 0 à 1. À 1, tout peut partir. */
  charge: number;
  /** Secondes de visée ; null quand on ne vise pas. */
  held: number | null;
  /** Un robot a déjà décidé quand il lâchera. */
  until: number;
  foe: Fighter | null;
}

/** Ce qu'une salve peut viser. */
interface Mark {
  who: Fighter | null;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
}

/**
 * La salve : toutes les tourelles à la fois, quand on le décide. On tient, la visée se resserre ; on lâche, ça part.
 * Les obus tombent là où l'autre sera s'il ne change rien : bloqué ou ralenti il prend tout, sinon il s'écarte.
 */
export class Salvo {
  readonly group = new THREE.Group();
  private batteries = new Map<number, Battery>();
  private ring = groundDisc(0.9, 1, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc46a').multiplyScalar(1.7), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  private dot = groundDisc(0.02, 3, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc46a').multiplyScalar(1.4), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(private combat: Combat) {
    this.ring.visible = this.dot.visible = false;
    this.group.add(this.ring, this.dot);
    // Chaque coup porté fait monter la pression de celui qui tape.
    combat.stage.arena.on('hurt', ({ who, by, amount, cause }) => {
      const [f, o] = [combat.stage.arena.fighter(by), combat.stage.arena.fighter(who)];
      if (!f || !o || f === o || cause === 'obus') return;
      const b = this.of(f);
      b.charge = Math.min(1, b.charge + (amount / o.sturdy) * 1.6);
    });
    combat.stage.arena.on('reborn', ({ who }) => void this.batteries.delete(who));
  }

  begin() {
    this.batteries.clear();
    this.ring.visible = this.dot.visible = false;
  }

  of(f: Fighter): Battery {
    let b = this.batteries.get(f.id);
    if (!b) this.batteries.set(f.id, (b = { charge: 0.5, held: null, until: 0, foe: null }));
    return b;
  }

  reach(f: Fighter) {
    return this.combat.turrets.range(f.machine) * 1.6;
  }

  /** Sur qui ça partirait : celui que visent déjà les tourelles, sinon le plus proche en vue, sinon le Titan. */
  target(f: Fighter): Mark | null {
    const { turrets, stage, bench } = this.combat;
    const far = this.reach(f);
    const fits = (o: Fighter | null | undefined): o is Fighter => !!o && this.combat.open(o) && !hidden(o) && gapOf(f.machine, o.machine) < far;
    const aimed = turrets.aims.get(f);
    const who = fits(aimed) ? aimed : stage.arena.foes(f).find((o) => fits(o) && turrets.sees(f, o));
    if (who) return { who, position: who.machine.position, yaw: who.machine.yaw, speed: who.machine.speed };
    const { titan, prizes } = bench;
    if (f !== stage.arena.me || !prizes.prizes.length || titan.position.distanceTo(f.machine.position) > far + 16) return null;
    return { who: null, position: titan.position, yaw: titan.yaw, speed: titan.speed };
  }

  ready(f: Fighter) {
    const { machine } = f;
    return this.of(f).charge >= 1 && f.alive && !machine.busy && !hidden(f) && !this.combat.harmless(f.id) && this.combat.running() && !this.combat.knees.of(f) && !this.combat.moored(f);
  }

  /** On tient : la visée se resserre. Faux si rien n'est prêt. */
  hold(f: Fighter) {
    if (!this.ready(f) || !this.target(f)) return false;
    this.of(f).held ??= 0;
    return true;
  }

  /** Un robot vise, et lâchera après ce temps. */
  order(f: Fighter, seconds: number) {
    const b = this.of(f);
    if (b.held !== null || !this.hold(f)) return false;
    b.until = seconds;
    return true;
  }

  /** Où ça tomberait, et la largeur de la gerbe. */
  private spot(f: Fighter, mark: Mark, held: number, out: THREE.Vector3) {
    const { u } = f.machine.plan;
    const flight = 0.75 + f.machine.position.distanceTo(mark.position) / 72;
    const lead = flight * mark.speed;
    out.set(mark.position.x + Math.sin(mark.yaw) * lead, 0, mark.position.z + Math.cos(mark.yaw) * lead);
    out.y = heightAt(out.x, out.z);
    const k = Math.min(1, held / STEADY);
    return { flight, wide: THREE.MathUtils.lerp(11 + 2.5 * u, 1.6 + 0.5 * u, k * (2 - k)) };
  }

  /** Ce qui part : tant d'obus, de tant chacun. */
  weight(f: Fighter) {
    const { plan, evolution } = f.machine;
    return {
      n: (batteryOf(f) ? BROADSIDE.shells : SHELLS)[plan.size - 1],
      amount: POWER[plan.size - 1] * [1.95, 1.75, 1.35][plan.size - 1] * Math.max(1, this.combat.turrets.count(f)) ** 0.22 * evolution.stats.fireRate ** 0.3 * evolution.stats.salvo,
    };
  }

  /** On lâche : tout part, tube après tube. */
  release(f: Fighter) {
    const b = this.of(f);
    const { held } = b;
    b.held = null;
    b.until = 0;
    if (held === null || !this.ready(f)) return false;
    const mark = this.target(f);
    if (!mark) return false;
    b.charge = 0;
    const { machine } = f;
    const { plan } = machine;
    const { flight, wide } = this.spot(f, mark, held, this.p);
    const guns = [...turretsOf(machine)];
    // Un pont-batterie tire plus d'obus, de ses propres canons, le bord qui regarde la cible d'abord.
    const battery = batteryOf(f);
    const order = battery?.order(this.p);
    const { n, amount } = this.weight(f);
    const turn = Math.random() * 6.28;
    for (let i = 0; i < n; i++) {
      const { gun } = guns.length ? guns[i % guns.length] : { gun: null };
      if (battery) battery.muzzle(order![i % order!.length], this.q);
      else if (gun) gun.localToWorld(this.q.set(0, 2.4, 5));
      else machine.body.localToWorld(this.q.set(0, plan.h, 0));
      // Le premier tombe en plein milieu, les autres autour.
      const [a, r] = [turn + i * 2.4, i ? wide * Math.sqrt(i / (n - 1)) : 0];
      const to: [number, number] = [this.p.x + Math.sin(a) * r, this.p.z + Math.cos(a) * r];
      this.combat.stage.arena.tell('shell', { by: f.id, from: [this.q.x, this.q.y, this.q.z], to, warn: battery ? 0.12 + i * BROADSIDE.gap : 0.05 + i * 0.13, flight, radius: 3 + 1.1 * plan.u, amount });
    }
    return true;
  }

  update(dt: number) {
    const { arena, particles } = this.combat.stage;
    for (const f of arena.fighters) {
      const b = this.of(f);
      const battery = batteryOf(f);
      if (battery) battery.aiming = b.held !== null && f.alive;
      if (!f.alive) {
        b.held = null;
        continue;
      }
      if (this.combat.running()) b.charge = Math.min(1, b.charge + (dt / REST) * f.evolution.stats.fireRate ** 0.4 * f.evolution.stats.reload);
      if (b.held === null || !f.local) continue;
      b.held += dt;
      if (!this.target(f)) b.held = null;
      else if (b.until && b.held > b.until) this.release(f);
      // Les tubes chauffent pendant qu'on vise.
      if (b.held !== null) for (const { gun, k } of turretsOf(f.machine)) if (Math.random() < dt * 16) {
        gun.localToWorld(this.q.set(0, 2.4, 5));
        particles.emit(this.q, [0, 1.2, 0], { color: '#ff7a22', power: 4, size: 0.16 * k, grow: 0.3 * k, heat: 1, life: 0.25 });
      }
    }
    this.show();
  }

  /** Mon cercle de visée, que je suis seul à voir. */
  private show() {
    const { me } = this.combat.stage.arena;
    const { held } = this.of(me);
    const mark = held === null ? null : this.target(me);
    this.ring.visible = this.dot.visible = !!mark;
    if (!mark) return;
    const { wide } = this.spot(me, mark, held!, this.p);
    const r = wide + 3 + 1.1 * me.machine.plan.u;
    drape(this.ring, this.p.x, this.p.z, r, 0.4);
    drape(this.dot, this.p.x, this.p.z, r * 0.9, 0.3);
    this.ring.material.color.set(held! >= STEADY ? '#ff5a1e' : '#ffc46a').multiplyScalar(1.8);
  }

  /** Ce que l'écran doit montrer : rien tant qu'il n'y a personne à qui l'envoyer. */
  get mine() {
    const { me } = this.combat.stage.arena;
    const { charge, held } = this.of(me);
    return { charge, held: held === null ? 0 : Math.min(1, held / STEADY), aiming: held !== null, shown: me.alive && !!this.target(me) };
  }
}

/** Force d'un coup contre le blindage : les gros chocs l'ouvrent, les balles l'usent à peine. */
const CRACK: Record<string, number> = { obus: 6, choc: 5, poing: 2, souffle: 3.4, balles: 1, scie: 1.6, flammes: 0.8, acide: 2 };
/** Ouverte : combien de temps, ce qu'elle prend en plus, à quelle allure elle se traîne, et le répit avant de pouvoir craquer encore. */
export const SPLIT = { lasts: 6, soft: 1.5, speed: 0.4, dumb: 2, rest: 10 };

/**
 * Le blindage : les gros coups le font craquer. Quand il lâche, la machine reste ouverte quelques secondes.
 * C'est le moment d'arracher une pièce, d'aborder ou d'éperonner.
 */
export class Armour {
  private cracks = new Map<number, { worn: number; calm: number; open: number; side: THREE.Vector3 }>();
  private p = new THREE.Vector3();
  private n = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('split', ({ who, by }) => {
      const f = arena.fighter(who);
      if (f?.alive) this.burst(f, by);
    });
    arena.on('reborn', ({ who }) => void this.cracks.delete(who));
  }

  begin() {
    this.cracks.clear();
  }

  private of(f: Fighter) {
    let c = this.cracks.get(f.id);
    if (!c) this.cracks.set(f.id, (c = { worn: 0, calm: 9, open: -99, side: new THREE.Vector3(1, 0, 0) }));
    return c;
  }

  /** De 0 à 1 : où en est le blindage. */
  worn(f: Fighter) {
    return this.of(f).worn;
  }
  /** Secondes pendant lesquelles elle reste ouverte ; 0 si elle tient. */
  open(f: Fighter) {
    return Math.max(0, this.of(f).open);
  }
  /** Sonnée : ses tourelles se taisent un instant. */
  dumb(f: Fighter) {
    return this.of(f).open > SPLIT.lasts - SPLIT.dumb;
  }

  /** Des coups à la suite, avant qu'ils arrivent : lesquels la trouveront ouverte ? Celui qui fait lâcher le blindage en profite déjà. Même compte que `strike`. */
  foretell(f: Fighter, roughs: number[], cause: string) {
    let { worn } = this.of(f);
    const { open } = this.of(f);
    let split = open > 0;
    return roughs.map((rough) => {
      if (!split && open <= -SPLIT.rest) split = (worn += rough * (CRACK[cause] ?? 0.8)) >= 1;
      return split;
    });
  }

  /** Un coup arrive. `rough` : part de coque perdue. Tout le monde compte pareil ; seul son propriétaire dit quand ça lâche. */
  strike(f: Fighter, by: number, rough: number, cause: string, at: readonly number[]) {
    const c = this.of(f);
    c.calm = 0;
    if (at[0] || at[2]) c.side.set(at[0], 0, at[2]).normalize();
    if (c.open > -SPLIT.rest) return;
    c.worn = Math.min(1, c.worn + rough * (CRACK[cause] ?? 0.8));
    if (c.worn < 1 || !f.local || f.hull <= 0) return;
    this.combat.stage.arena.tell('split', { who: f.id, by });
  }

  private burst(f: Fighter, by: number) {
    const c = this.of(f);
    c.worn = 0;
    c.open = SPLIT.lasts;
    const { stage, shards } = this.combat;
    const { machine } = f;
    const { u } = machine.plan;
    const at = this.wound(f);
    const out = this.n.copy(c.side).transformDirection(machine.body.matrixWorld);
    shards.throw(at, 14 + 5 * machine.plan.size, 10 + 2 * u, 0.7 * u ** 0.8, out);
    stage.particles.spark(at, 110, '#ffc27a', 17 * Math.sqrt(u));
    stage.particles.emit(at, [out.x * 3, 2, out.z * 3], { color: '#ffb878', power: 6, size: 1.5 * u, grow: 3 * u, heat: 1, life: 0.2 });
    for (let i = 0; i < 22; i++) {
      const v = (6 + Math.random() * 12) * Math.sqrt(u);
      stage.particles.emit(at, [out.x * v + (Math.random() - 0.5) * 7, 2 + Math.random() * 6, out.z * v + (Math.random() - 0.5) * 7], { color: i % 3 ? '#d8cfc0' : '#3a2e25', size: 0.6 * u, grow: 2.6 * u, opacity: 0.6, life: 0.9 + Math.random() * 0.8 });
    }
    machine.rock(-out.x, -out.z, 0.42);
    stage.shake(0.7, at);
    this.combat.board.split(f, by);
  }

  private wound(f: Fighter) {
    const { plan, body } = f.machine;
    const { side } = this.of(f);
    return body.localToWorld(this.p.set(side.x * plan.w * 0.46, plan.h * 0.1, side.z * plan.l * 0.4));
  }

  update(dt: number) {
    const { arena, particles } = this.combat.stage;
    for (const f of arena.fighters) {
      const c = this.of(f);
      c.calm += dt;
      const before = c.open;
      c.open = Math.max(-99, c.open - dt);
      if (c.calm > 5) c.worn = Math.max(0, c.worn - 0.07 * dt);
      if (!f.alive || hidden(f) || c.open <= 0) {
        if (before > 0 && c.open <= 0) c.worn = 0;
        continue;
      }
      // La plaie crache sa vapeur et montre la braise.
      const { u } = f.machine.plan;
      const at = this.wound(f);
      const out = this.n.copy(c.side).transformDirection(f.machine.body.matrixWorld);
      const v = 9 * Math.sqrt(u);
      if (Math.random() < dt * 34) particles.emit(at, [out.x * v + (Math.random() - 0.5) * 3, 2 + Math.random() * 3, out.z * v + (Math.random() - 0.5) * 3], { color: '#e6ddce', size: 0.28 * u, grow: 2 * u, opacity: 0.5, life: 0.8 });
      if (Math.random() < dt * 30) particles.emit(at, [out.x * 2 + (Math.random() - 0.5) * 2, 1 + Math.random() * 3, out.z * 2 + (Math.random() - 0.5) * 2], { color: Math.random() < 0.4 ? '#ffd08a' : '#ff5a14', power: 4, size: 0.4 * u, grow: 0.8 * u, heat: 1, life: 0.35 });
      if (Math.random() < dt * 7) particles.spark(at, 10, '#ffc27a', 8 * Math.sqrt(u));
    }
  }
}
