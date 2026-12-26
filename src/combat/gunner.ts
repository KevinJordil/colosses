import * as THREE from 'three';
import type { Fighter } from '../arena';
import { PIECES } from '../pieces';
import { heightAt } from '../terrain';
import { probe, type Struck } from './body';
import { POWER, type Combat } from './combat';
import type { Target } from './target';

/** Balles par seconde, et part de la puissance d'une tourelle que vaut une main qui vise. */
const RATE = 11;
const HAND = 1.4;
/** Secondes de tir avant la surchauffe, puis pour refroidir. */
const HOT = 5;
const COOL = 3.2;
/** De loin, une balle perd de sa force : entière jusqu'à `from` mètres, puis de moins en moins, jusqu'à cette part au bout de la portée. */
export const TAPER = { from: 45, keep: 0.4 };

/** Quelque chose d'autre à toucher (équipage…) : renvoie la distance et le point, ou null. */
export type Prey = (ray: THREE.Ray, reach: number) => { d: number; at: THREE.Vector3; label: string; hit(damage: number): void } | null;

/** La mitrailleuse du siège. On vise soi-même : c'est bien plus fort que les tourelles, et on choisit ce qu'on casse. */
export class Gunner {
  /** Doigt sur la détente. */
  firing = false;
  /** De 0 à 1 ; à 1, elle se bloque jusqu'à refroidir. */
  heat = 0;
  jammed = false;
  /** Ce qu'il y a sous le viseur, à portée. */
  aim: { foe: Fighter; hit: Struck } | null = null;
  /** Le petit bonhomme sous le viseur, s'il y en a un : son étiquette. */
  small: string | null = null;
  /** Montre qu'une balle a touché. */
  bite = 0;
  /** À ajouter par les autres modules : les petits bonshommes, par exemple. */
  readonly prey: Prey[] = [];
  /** Recul à ajouter au regard. */
  readonly kick = { yaw: 0, pitch: 0 };
  private wait = 0;
  private news = 0;
  private recoil = 0;
  private ray = new THREE.Ray();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private far = new THREE.Vector3();
  /** Rafales des autres, à rejouer ici. */
  private echoes = new Map<number, { to: THREE.Vector3; left: number; wait: number }>();

  constructor(private combat: Combat) {
    combat.stage.arena.on('spray', ({ by, to }) => {
      if (!combat.stage.arena.fighter(by)?.local) this.echoes.set(by, { to: new THREE.Vector3(...to), left: 0.35, wait: 0 });
    });
  }

  begin() {
    this.firing = this.jammed = false;
    this.heat = this.bite = 0;
    this.aim = null;
    this.echoes.clear();
  }

  reach(u: number) {
    return (95 + 9 * u) * (1 - 0.4 * this.combat.stage.storm);
  }

  update(dt: number) {
    const { combat } = this;
    const { stage, bench } = combat;
    const { me } = stage.arena;
    const { machine } = me;
    const cooler = machine.evolution.pieces.has('refroidisseur') ? 0.6 : 1;
    this.bite = Math.max(0, this.bite - dt * 6);
    // Doigt levé, rien ne s'accumule : la première balle part seule, pas cent d'un coup.
    this.wait = Math.max(-dt, this.wait - dt);
    this.recoil *= Math.exp(-16 * dt);
    machine.perch.barrel.slide.position.z = -0.13 * this.recoil;
    const shooting = this.firing && bench.seated && me.alive && !this.jammed && !machine.busy && !machine.buried;
    this.heat = THREE.MathUtils.clamp(this.heat + (shooting ? (dt / HOT) * cooler : -dt / COOL), 0, 1);
    if (this.heat >= 1) {
      this.jammed = true;
      combat.stage.particles.spark(machine.perch.barrel.nose.getWorldPosition(this.p), 14, '#ffe2b0', 4);
    } else if (this.jammed && this.heat < 0.3) this.jammed = false;
    this.replay(dt);
    if (!bench.seated || !me.alive) {
      this.aim = this.small = null;
      return;
    }
    const { ray } = this;
    ray.set(stage.camera.position, stage.camera.getWorldDirection(this.q));
    const reach = this.reach(machine.plan.u);
    this.aim = this.seek(me, ray, combat.cover?.ray(ray, reach) ?? reach);
    this.small = this.prey.map((look) => look(ray, this.aim?.hit.d ?? reach)).find((p) => p)?.label ?? null;
    if (this.jammed && Math.random() < dt * 14) stage.particles.emit(machine.perch.barrel.nose.getWorldPosition(this.p), [0, 1.6, 0], { color: '#d8cdbd', size: 0.1 * machine.plan.u, grow: 0.5 * machine.plan.u, opacity: 0.4, life: 0.8 });
    if (!shooting) return;
    while (this.wait <= 0) {
      this.wait += 1 / RATE;
      this.shot(me, reach);
    }
  }

  /** La machine sous cette ligne de tir. La marge grandit un peu avec la distance : on tire de loin, avec du retard. */
  private seek(me: Fighter, ray: THREE.Ray, reach: number) {
    let best: { foe: Fighter; hit: Struck } | null = null;
    for (const foe of this.combat.stage.arena.fighters) {
      if (foe === me || !this.combat.open(foe)) continue;
      const slack = 0.2 + foe.machine.position.distanceTo(ray.origin) * 0.008;
      const hit = probe(ray, foe.machine, slack);
      if (hit && hit.d < reach && (!best || hit.d < best.hit.d)) best = { foe, hit };
    }
    return best;
  }

  /** Épingles à montrer : celles du titan, et celles de la seule machine qu'on regarde. */
  shown(targets: readonly Target[]): Target[] {
    const { camera } = this.combat.stage;
    const way = camera.getWorldDirection(this.q);
    let best: Target | null = null;
    let least = 0.35;
    for (const t of targets) {
      if (!t.who) continue;
      const off = way.angleTo(this.p.copy(t.position).setY(t.who.machine.body.position.y).sub(camera.position));
      if (off < least) [best, least] = [t, off];
    }
    return targets.filter((t) => !t.who || t === best);
  }

  /** Ce qu'enlève une balle qui touche à `d` mètres. */
  sting(me: Fighter, foe: Fighter, d: number) {
    const { machine } = me;
    const far = THREE.MathUtils.clamp((d - TAPER.from) / (this.reach(machine.plan.u) - TAPER.from), 0, 1);
    return ((POWER[machine.plan.size - 1] * HAND) / RATE) * (1 - (1 - TAPER.keep) * far) * this.combat.soft(foe.machine, machine.position, machine);
  }

  private shot(me: Fighter, reach: number) {
    const { combat, ray, p, q, far } = this;
    const { stage, bench } = combat;
    const { machine } = me;
    const { u } = machine.plan;
    // Plus c'est chaud, plus ça s'éparpille.
    const loose = 0.0035 + 0.011 * this.heat ** 2;
    const way = stage.camera.getWorldDirection(q);
    way.x += (Math.random() - 0.5) * 2 * loose;
    way.y += (Math.random() - 0.5) * 2 * loose;
    way.z += (Math.random() - 0.5) * 2 * loose;
    ray.set(stage.camera.position, way.normalize());
    const struck = this.seek(me, ray, reach);
    let d = struck?.hit.d ?? reach;
    let small: ReturnType<Prey> = null;
    for (const look of this.prey) {
      const found = look(ray, d);
      if (found && found.d < d) [small, d] = [found, found.d];
    }
    // La dune arrête les balles.
    let sand = false;
    for (let s = 6; s < d; s += Math.max(1.5, s * 0.05)) {
      ray.at(s, p);
      if (p.y > heightAt(p.x, p.z)) continue;
      [d, sand] = [s, true];
      break;
    }
    // Les murs aussi.
    const wall = combat.cover?.ray(ray, d) ?? d;
    if (wall < d) [d, sand] = [wall, true];
    ray.at(d, far);
    const nose = machine.perch.barrel.nose.getWorldPosition(p);
    const damage = (POWER[machine.plan.size - 1] * HAND) / RATE;
    const onTitan = !sand && !struck && !small ? bench.prizes.under(ray) : null;
    const hit = !sand && (small || struck || onTitan);
    if (onTitan) bench.prizes.at(onTitan, far);
    combat.tracers.fire(nose, far, combat.tint(me.color), 0.11 * u ** 0.6, (at) => {
      if (sand) stage.dust(at, 2, 0.35, 3);
      else if (hit) stage.particles.spark(at, 5, '#ffb35c', 7);
    }, 0, 210);
    stage.particles.emit(nose, [way.x * 3, way.y * 3, way.z * 3], { color: '#ffd08a', power: 3, size: 0.06 * u, grow: 0.12 * u, heat: 1, life: 0.045 });
    if (!sand && small) small.hit(damage);
    else if (!sand && struck) {
      const { foe, hit: { part, local } } = struck;
      combat.hurt(foe, me.id, this.sting(me, foe, d), local, 'balles', part);
    } else if (onTitan) combat.titan.prick(me.id, onTitan.id, 0.3);
    if (hit) this.bite = 1;
    this.recoil = 1;
    this.kick.pitch += 0.0016 + Math.random() * 0.0016;
    this.kick.yaw += (Math.random() - 0.5) * 0.003;
    stage.shake(0.012 * u);
    if ((this.news -= 1 / RATE) < 0) {
      this.news = 0.22;
      if (stage.arena.wire) stage.arena.tell('spray', { by: me.id, to: [far.x, far.y, far.z].map((c) => Math.round(c * 10) / 10) as [number, number, number] });
    }
  }

  /** Les autres joueurs assis à leur mitrailleuse. */
  private replay(dt: number) {
    const { combat } = this;
    for (const [id, e] of this.echoes) {
      const f = combat.stage.arena.fighter(id);
      if (!f?.alive || (e.left -= dt) < 0) {
        this.echoes.delete(id);
        continue;
      }
      const { machine } = f;
      machine.perch.point({ yaw: Math.atan2(e.to.x - machine.position.x, e.to.z - machine.position.z), pitch: 0 }, machine.yaw, true, 0, dt);
      if ((e.wait -= dt) > 0) continue;
      e.wait = 1 / RATE;
      const u = machine.plan.u;
      this.p.set((Math.random() - 0.5) * u, (Math.random() - 0.5) * u, (Math.random() - 0.5) * u).add(e.to);
      const nose = machine.perch.barrel.nose.getWorldPosition(this.q);
      combat.tracers.fire(nose, this.p, combat.tint(f.color), 0.11 * u ** 0.6, (at) => combat.stage.particles.spark(at, 3, '#ffb35c', 6), 0, 210);
      combat.stage.particles.emit(nose, [0, 0, 0], { color: '#ffd08a', power: 6, size: 0.2 * u, grow: 0.25 * u, heat: 1, life: 0.05 });
    }
  }

  /** Ce que casse ce tir, en deux ou trois mots. */
  static says(part: string) {
    if (part === 'coque') return { name: 'Coque', what: '' };
    if (part === 'train') return { name: 'Train', what: 'le ralentit' };
    return { name: PIECES[part as keyof typeof PIECES]?.name ?? 'Tourelle', what: 'l’enraye' };
  }
}
