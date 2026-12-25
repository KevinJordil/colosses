import * as THREE from 'three';
import type { Fighter } from './arena';
import { discard, type Prize } from './cargo';
import { hidden, massOf } from './combat/body';
import type { Target } from './combat/target';
import type { Machine } from './machine';
import { Line, sawyer } from './perch';
import { PIECES, type Rarity } from './pieces';
import { heightAt } from './terrain';

/** Secondes de bonne traction pour arracher une pièce. */
const HOLD: Record<Rarity, number> = { commun: 2.2, rare: 3, epique: 3.6, legendaire: 6 };
/** Répit avant qu'on vienne couper le câble, puis durée de la coupe. */
const GRACE = 4;
const SAWING = 9;
const WARN = 0.75;
const SWERVE = 1.3;
const FLIGHT = 1.25;

/** Contre une machine, tout va un peu moins vite : elle doit avoir le temps de se débattre. */
const TOUGH = 1.45;
/** Une scie à câbles arrive vite, et coupe vite. */
const BLADE = { grace: 1.1, sawing: 1.7 };

export type Phase = 'ready' | 'fly' | 'hooked' | 'back';

/** Le harpon : il part, il mord, on tire sans casser le câble, la pièce s'arrache et rentre. */
export class Harpoon {
  readonly group = new THREE.Group();
  phase: Phase = 'ready';
  prize: Prize | null = null;
  /** À qui elle appartient. */
  target: Target | null = null;
  /** Ce qui a libéré la proie, pour le dire à l'écran. */
  why: 'tension' | 'scie' | 'plongee' | 'saut' | 'loin' = 'tension';
  /** De 0 à 1. À 1, le câble casse. */
  tension = 0;
  torn = 0;
  /** Coupe du câble, de 0 à 1. */
  cut = 0;
  /** Écart du géant : annoncé, puis en cours. */
  swerve: 'none' | 'soon' | 'now' = 'none';
  onHook: (at: THREE.Vector3) => void = () => {};
  onMiss: (at: THREE.Vector3) => void = () => {};
  onSnap: (at: THREE.Vector3, why: Harpoon['why']) => void = () => {};
  onTear: (prize: Prize, at: THREE.Vector3, target: Target) => void = () => {};
  /** La pièce volée arrive au-dessus de la machine. */
  onLand: (prize: Prize, at: THREE.Vector3, target: Target) => void = () => {};
  /** Le géant fait un écart ; `side` vaut -1 ou 1. */
  onSwerve: (side: number) => void = () => {};
  onSaw: (at: THREE.Vector3) => void = () => {};

  private line = new Line();
  private tip = new THREE.Vector3();
  private from = new THREE.Vector3();
  private v = new THREE.Vector3();
  private n = new THREE.Vector3();
  private t = 0;
  private held = 0;
  private next = 0;
  private rope = 0;
  private time = 0;
  /** Nombre de pièces déjà perdues par le titan : chaque vol le rend plus nerveux. */
  nerve = 0;
  private flying: { prize: Prize; target: Target; body: THREE.Group; from: THREE.Vector3; t: number }[] = [];
  private man: ReturnType<typeof sawyer>;

  constructor(private giant: { readonly body: THREE.Object3D }, team: string) {
    this.man = sawyer(team);
    this.man.root.visible = false;
    this.man.root.scale.setScalar(1.7);
    giant.body.add(this.man.root);
    this.group.add(this.line.group);
  }

  range(who: Machine, target: Target | null = this.target) {
    return (130 + 10 * who.plan.u) * who.evolution.stats.reach * (target?.reach ?? 1);
  }

  /** Longueur de câble en ce moment. */
  get length() {
    return this.rope;
  }

  /** Vrai si la machine au bout est éventrée : tout ce qui est soudé dessus tient à peine. */
  ripe: (f: Fighter) => boolean = () => false;

  private get blade() {
    return this.target?.who?.evolution.pieces.has('scie') ? BLADE : { grace: GRACE, sawing: SAWING };
  }

  /** Secondes avant que le câble soit coupé, ou null si personne n'est encore là. */
  get sawing() {
    return this.phase === 'hooked' && this.held > this.blade.grace ? (1 - this.cut) * this.blade.sawing : null;
  }

  fire(who: Machine, target: Target | null, prize: Prize | null, way: THREE.Vector3) {
    if (this.phase !== 'ready' || who.busy) return false;
    this.phase = 'fly';
    this.t = 0;
    this.target = target;
    this.prize = prize;
    who.perch.muzzle(this.tip);
    this.from.copy(this.tip);
    this.v.copy(way).multiplyScalar(100);
    return true;
  }

  /** On lâche tout : changement de partie, ou le harponneur quitte son siège. */
  drop() {
    if (this.phase === 'hooked' || this.phase === 'fly') this.recoil();
  }

  private recoil() {
    if (this.prize) this.prize.worn = Math.min(1, this.prize.worn + this.torn * 0.4);
    this.phase = 'back';
    this.t = 0;
    this.from.copy(this.tip);
    this.prize = null;
    this.tension = this.torn = this.cut = this.held = 0;
    this.swerve = 'none';
    this.man.root.visible = false;
  }

  update(dt: number, who: Machine, all: readonly Target[], pull: boolean) {
    this.time += dt;
    const { u } = who.plan;
    const muzzle = who.perch.muzzle(new THREE.Vector3());
    if (this.phase === 'fly') this.fly(dt, who, all, muzzle);
    else if (this.phase === 'hooked') this.strain(dt, who, pull, muzzle);
    else if (this.phase === 'back') {
      this.t += dt / 0.7;
      this.tip.lerpVectors(this.from, muzzle, Math.min(1, this.t) ** 2);
      if (this.t >= 1) this.phase = 'ready';
    }
    if (this.phase === 'ready') this.line.group.visible = false;
    else this.line.stretch(muzzle, this.tip, this.phase === 'hooked' ? this.tension : this.phase === 'fly' ? 0.75 : 0.2, 0.03 + 0.025 * u, this.time);
    this.carry(dt, who);
  }

  private fly(dt: number, who: Machine, all: readonly Target[], muzzle: THREE.Vector3) {
    this.t += dt;
    const { target } = this;
    // Partie, plongée ou déjà volée pendant le vol : il n'y a plus rien à mordre.
    if (this.prize && (!target || !target.prizes.includes(this.prize) || !this.catchable(target.who))) this.prize = null;
    if (this.prize && target) {
      const goal = target.at(this.prize, this.n);
      const k = Math.min(1, (this.t * 100) / Math.max(1, this.from.distanceTo(goal)));
      this.tip.lerpVectors(this.from, goal, k);
      this.tip.y += Math.sin(k * Math.PI) * 2.5;
      if (k < 1) return;
      this.phase = 'hooked';
      this.held = this.torn = this.cut = 0;
      this.tension = 0.3;
      this.next = 2.2 + Math.random();
      this.rope = muzzle.distanceTo(goal) * 1.02;
      this.onHook(this.tip);
      return;
    }
    // Rien au bout : il retombe.
    this.v.y -= 14 * dt;
    this.tip.addScaledVector(this.v, dt);
    const struck = all.some((o) => o.who?.machine !== who && o.struck(this.tip));
    if (!struck && this.tip.y > heightAt(this.tip.x, this.tip.z) && this.tip.distanceTo(muzzle) < this.range(who, null)) return;
    this.onMiss(this.tip);
    this.recoil();
  }

  private catchable(f: Fighter | null) {
    return !f || (f.alive && !hidden(f) && f.machine.air < 2);
  }

  private snap(why: Harpoon['why']) {
    this.why = why;
    this.onSnap(this.tip, why);
    this.recoil();
  }

  private strain(dt: number, who: Machine, pull: boolean, muzzle: THREE.Vector3) {
    const prize = this.prize!;
    const target = this.target!;
    const { stats, size } = who.evolution;
    // Un autre l'a eue, ou il n'y a plus de machine au bout.
    if (!target.prizes.includes(prize) || (target.who && !target.who.alive)) return this.recoil();
    target.at(prize, this.tip);
    this.held += dt;
    if (target.who) return this.wrestle(dt, who, target, target.who, prize, pull, muzzle);

    // L'écart se voit venir : le géant siffle, puis se jette de côté.
    this.next -= dt;
    this.swerve = this.next < WARN ? (this.next < 0 ? 'now' : 'soon') : 'none';
    if (this.next < 0 && this.next + dt >= 0) this.onSwerve(Math.random() < 0.5 ? -1 : 1);
    // Chaque vol le rend plus nerveux.
    if (this.next < -SWERVE) this.next = Math.max(1.5, 2.8 - 0.22 * this.nerve) + Math.random() * 1.8;

    this.tension += dt * ((pull ? 0.25 : -0.75) + (this.swerve === 'now' ? 0.5 + 0.05 * this.nerve : 0));
    this.tension = Math.max(0, this.tension);
    if (pull) {
      const need = HOLD[PIECES[prize.id].rarity] * [1.35, 1.1, 1][size - 1] * (1 - 0.5 * prize.worn);
      this.torn += (dt * (0.35 + this.tension) * (1 + 0.35 * (stats.reel - 1))) / need;
    }

    this.saw(dt, target, prize);
    this.haul(dt, who, target, muzzle, pull);

    if (this.torn >= 1) return this.tear(target, prize);
    if (this.tension >= 1 || this.cut >= 1) this.snap(this.cut >= 1 ? 'scie' : 'tension');
  }

  /**
   * Au bout du câble, une autre machine. Plus d'écart au hasard : c'est elle qui se débat.
   * Elle sprinte : il faut lâcher, sinon ça casse. Elle saute ou plonge : le câble est perdu.
   */
  private wrestle(dt: number, who: Machine, target: Target, f: Fighter, prize: Prize, pull: boolean, muzzle: THREE.Vector3) {
    const foe = f.machine;
    if (hidden(f)) return this.snap('plongee');
    if (foe.air > 2) return this.snap('saut');
    const [dx, dz] = [foe.position.x - who.position.x, foe.position.z - who.position.z];
    const d = Math.hypot(dx, dz) || 1;
    if (d > this.range(who) * 1.2) return this.snap('loin');
    const flee = Math.max(0, ((Math.sin(foe.yaw) * dx + Math.cos(foe.yaw) * dz) / d) * foe.speed);
    this.swerve = foe.sprinting ? 'now' : 'none';
    this.tension = Math.max(0, this.tension + dt * (pull ? 0.24 + Math.min(0.3, flee * 0.03) + (foe.sprinting ? 0.8 : 0) : -0.75 + (foe.sprinting ? 0.25 : 0)));
    if (pull) {
      const need = HOLD[PIECES[prize.id].rarity] * TOUGH * [1.35, 1.1, 1][who.evolution.size - 1] * (1 - 0.5 * prize.worn);
      this.torn += (dt * (0.35 + this.tension) * (this.ripe(f) ? 2.6 : 1) * (1 + 0.35 * (who.evolution.stats.reel - 1))) / need;
    } else this.torn = Math.max(0, this.torn - dt * 0.05);
    this.saw(dt, target, prize);
    this.haul(dt, who, target, muzzle, pull);
    if (this.torn >= 1) return this.tear(target, prize);
    if (this.tension >= 1 || this.cut >= 1) this.snap(this.cut >= 1 ? 'scie' : 'tension');
  }

  /** Un mécano descend le long de la coque, puis scie. */
  private saw(dt: number, target: Target, prize: Prize) {
    const { root, saw } = this.man;
    const { grace, sawing } = this.blade;
    const come = Math.min(1, this.held / grace);
    root.visible = this.held > 0.6;
    if (target.who) {
      // Sur une petite machine, le mécano marche dans le monde, à sa taille.
      const { u } = target.who.machine.plan;
      const k = 0.5 * u ** 0.45;
      if (root.parent !== this.group) this.group.add(root);
      root.scale.setScalar(k);
      const from = this.v.copy(this.from).sub(this.tip).setY(0).normalize();
      root.position.copy(this.tip).addScaledVector(from, prize.radius * 0.12);
      root.position.y += ((1 - come) * 4 - 0.9) * k;
      root.rotation.set(come < 1 ? 0 : 0.5, Math.atan2(from.x, from.z), 0);
      saw.rotation.x += dt * (come < 1 ? 4 : 40);
      if (come < 1) return;
      this.cut += dt / sawing;
      if (Math.random() < dt * 26) this.onSaw(this.n.copy(this.tip));
      return;
    }
    if (root.parent !== this.giant.body) this.giant.body.add(root);
    root.scale.setScalar(1.7);
    const out = this.v.set(prize.centre.x, 0, prize.centre.z).normalize();
    // Il se tient au bord de la pièce, du côté du câble.
    root.position.copy(prize.centre).addScaledVector(out, prize.radius * 0.45);
    root.position.y += prize.radius * 0.7 + (1 - come) * 9;
    root.rotation.set(come < 1 ? Math.sin(this.time * 14) * 0.12 : 0.5, Math.atan2(out.x, out.z), come < 1 ? Math.sin(this.time * 9) * 0.15 : 0);
    saw.rotation.x += dt * (come < 1 ? 4 : 40);
    if (come < 1) return;
    this.cut += dt / SAWING;
    if (Math.random() < dt * 26) this.onSaw(target.at(prize, this.n).lerp(root.getWorldPosition(this.v), 0.8));
  }

  /** Au bout du câble, c'est le plus léger qui se fait traîner. */
  private haul(dt: number, who: Machine, target: Target, muzzle: THREE.Vector3, pull: boolean) {
    const taut = muzzle.distanceTo(this.tip);
    // Contre une machine, lâcher laisse filer le câble : elle s'éloigne, mais rien ne casse.
    if (target.who && !pull) this.rope = Math.max(this.rope, taut);
    if (pull) this.rope = Math.max(target.who ? target.near + who.plan.handling.girth : 66, this.rope - (target.who ? 2.4 + 0.5 * who.plan.u : 0.8 + 0.4 * who.plan.u) * dt);
    const over = muzzle.distanceTo(this.tip) - this.rope;
    if (over <= 0) return;
    const [dx, dz] = [this.tip.x - who.position.x, this.tip.z - who.position.z];
    const d = Math.hypot(dx, dz) || 1;
    // Jamais traîné jusque dans ses pattes.
    if (Math.hypot(target.position.x - who.position.x, target.position.z - who.position.z) < target.near + who.plan.handling.girth) return;
    // Deux machines se tirent l'une l'autre : la plus légère fait le plus de chemin (combat/cables.ts fait l'autre moitié).
    const mine = target.who ? target.mass / (target.mass + massOf(who)) : 1;
    const go = Math.min(over, 14 * dt) * mine;
    who.position.x += (dx / d) * go;
    who.position.z += (dz / d) * go;
  }

  private tear(target: Target, prize: Prize) {
    const body = target.release(prize);
    this.group.add(body);
    this.flying.push({ prize, target, body, from: body.position.clone(), t: 0 });
    this.onTear(prize, body.position, target);
    this.torn = 0;
    this.recoil();
  }

  /** Les pièces volées rentrent en tournoyant et rapetissent à la taille de leur nouvelle machine. */
  private carry(dt: number, who: Machine) {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt / FLIGHT;
      const t = Math.min(1, f.t);
      const home = who.body.getWorldPosition(this.n);
      home.y += who.plan.h + 3 * who.plan.u;
      f.body.position.lerpVectors(f.from, home, t * t * (3 - 2 * t));
      f.body.position.y += Math.sin(Math.PI * t) * 9;
      // Les pièces du titan rapetissent en route ; celles d'une machine arrivent presque à la bonne taille.
      f.body.scale.setScalar(THREE.MathUtils.lerp(1, f.target.who ? 1 : who.plan.u / 5, t));
      f.body.rotateY(dt * 3);
      f.body.rotateX(dt * 1.7);
      if (t < 1) continue;
      this.flying.splice(i, 1);
      this.onLand(f.prize, f.body.position, f.target);
      discard(f.body);
    }
  }

  /** Où est le grappin. */
  get claw() {
    return this.tip;
  }

  free() {
    for (const f of this.flying) discard(f.body);
    discard(this.group);
    discard(this.man.root);
  }
}
