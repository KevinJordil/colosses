import * as THREE from 'three';
import type { Fighter, Kit } from './arena';
import { calm, type Lens } from './chase';
import type { Verdict } from './combat/charge';
import { TITAN } from './combat/events';
import { FAMILIES } from './evolution';
import type { Machine } from './machine';
import { WIND } from './materials';
import type { Site } from './sites';
import type { Part, Stage } from './stage';
import { heightAt } from './terrain';

const way = new THREE.Vector3();
const p = new THREE.Vector3();
const shapeOf = (kit: Kit) => `${kit.base}:${kit.forms.join()}:${kit.shapes.map(([id]) => id).join()}`;
const jitter = (k: number) => (Math.random() - 0.5) * k;

/**
 * Ce qu'un coup fait au corps et au regard : la caisse bascule du bon côté, la caméra encaisse un peu.
 * Rien ici ne change la partie : chacun le calcule chez soi, d'après ce que tout le monde entend.
 */
export class Impact implements Part {
  /** Obus annoncés : la machine recule quand ils partent. */
  private loads: { by: number; left: number; x: number; z: number }[] = [];
  /** Corps tout neufs, encore en l'air : le sable part quand ils retombent. */
  private drops: { m: Machine; left: number }[] = [];
  /** Corps connus : seul un vrai changement soulève du sable. */
  private bodies = new Map<number, string>();

  constructor(private stage: Stage, private lens: Lens, private titan: THREE.Object3D) {
    const { arena } = stage;
    arena.on('hurt', ({ who, by, amount, cause }) => {
      const f = arena.fighter(who);
      if (!f?.alive || (cause !== 'choc' && cause !== 'obus' && cause !== 'balles')) return;
      const from = by === TITAN ? this.titan.position : arena.fighter(by)?.machine.position;
      if (!from) return;
      const rough = amount / f.sturdy;
      if (rough < 0.008) return;
      way.subVectors(f.machine.position, from).setY(0).normalize();
      f.machine.rock(way.x, way.z, Math.min(0.34, rough * 4));
      if (cause === 'choc' && rough > 0.02) this.crash(f.machine, Math.min(1, rough * 5));
      // Un vrai choc se sent dans les deux machines : tout s'arrête un battement.
      if (cause === 'choc' && rough > 0.07 && (f === arena.me || by === arena.me.id)) this.brake(0.07, 0.08);
      if (f === arena.me) this.lens.kick(way, Math.min(1.5, rough * 9));
      else if (by === arena.me.id && cause === 'choc') this.lens.kick(way, Math.min(0.8, 0.25 + rough * 4));
    });
    // À genoux : le grand moment d'un duel, au ralenti.
    arena.on('kneel', ({ who, by }) => {
      const { me } = arena;
      if (who !== me.id && by !== me.id) return;
      this.brake(0.7, 0.25);
      this.lens.punch(who === me.id ? 5 : -6);
    });
    arena.on('split', ({ who, by }) => {
      const { me } = arena;
      if (who === me.id) this.lens.punch(5);
      else if (by === me.id) this.lens.punch(-4);
      if (who === me.id || by === me.id) this.brake(0.14, 0.12);
    });
    arena.on('down', ({ who, by, x, z }) => {
      const { me } = arena;
      if (who === me.id) return this.lens.punch(6);
      if (by === me.id) {
        this.lens.punch(-6);
        this.brake(0.75, 0.3);
      }
      way.set(stage.camera.position.x - x, 0, stage.camera.position.z - z);
      const near = Math.min(1, 45 / Math.max(1, way.length()));
      this.lens.kick(way.normalize(), 1.3 * near);
    });
    arena.on('reborn', ({ who, kit }) => void this.bodies.set(who, shapeOf(kit)));
    arena.on('shell', ({ by, to, warn }) => {
      const m = arena.fighter(by)?.machine;
      if (m) this.loads.push({ by, left: warn, x: to[0], z: to[1] });
    });
    arena.on('kit', ({ who, kit }) => {
      const body = shapeOf(kit);
      const before = this.bodies.get(who);
      this.bodies.set(who, body);
      const f = arena.fighter(who);
      // Une machine qui renaît rapetisse : ce n'est pas une transformation.
      if (!before || before.length >= body.length || !f?.alive || f === arena.me || stage.choosing) return;
      if (stage.camera.position.distanceTo(f.machine.position) < 260) this.grown(f.machine);
    });
  }

  /** Une charge arrive : l'image se fige un instant, puis tout part d'un coup. */
  meet(by: Fighter, who: Fighter, verdict: Verdict, force: number) {
    const { arena } = this.stage;
    const mine = who === arena.me || by === arena.me;
    way.subVectors(who.machine.position, by.machine.position).setY(0).normalize();
    if (verdict === 'pare') way.negate();
    p.copy(who.machine.position);
    if (!mine) return this.stage.shake(0.6 * force, p);
    const hold = 0.06 + 0.14 * force;
    const [x, z] = [way.x, way.z];
    const recoil = () => {
      this.stage.shake(0.4 + 0.7 * force, p.copy(who.machine.position));
      this.lens.kick(way.set(x, 0, z), 0.4 + 1.1 * force);
      this.lens.punch(who === arena.me && verdict !== 'pare' ? 5 * force : -8 * force);
    };
    if (calm()) return recoil();
    // En ligne, l'heure est la même pour tous : seule mon image s'arrête, le jeu continue dessous.
    if (arena.wire) this.frozen = { left: hold, then: recoil };
    else {
      this.brake(hold, 0.02);
      recoil();
    }
  }
  private frozen: { left: number; then: () => void } | null = null;
  /** Vrai tant que l'image doit rester celle d'avant. */
  still(gone: number) {
    const { frozen } = this;
    if (!frozen) return false;
    if ((frozen.left -= gone) > 0) return true;
    this.frozen = null;
    frozen.then();
    return false;
  }

  /** Le temps se fige un instant sur les plus gros coups. Seul seulement : en ligne, l'heure est la même pour tous. */
  private braked = { left: 0, pace: 1 };
  private brake(seconds: number, pace: number) {
    if (!calm() && this.braked.left < seconds) this.braked = { left: seconds, pace };
  }
  drag(dt: number) {
    if (this.braked.left <= 0) return dt;
    this.braked.left -= dt;
    return Math.min(dt, 0.05) * this.braked.pace;
  }

  begin() {
    this.braked.left = 0;
    this.frozen = null;
    this.loads = [];
    this.drops = [];
    this.bodies = new Map(this.stage.arena.fighters.map((f) => [f.id, shapeOf(f.evolution.kit)]));
  }

  update(dt: number) {
    const { arena } = this.stage;
    this.loads = this.loads.filter((s) => {
      if ((s.left -= dt) > 0) return true;
      const f = arena.fighter(s.by);
      if (!f?.alive) return false;
      way.set(f.machine.position.x - s.x, 0, f.machine.position.z - s.z).normalize();
      f.machine.rock(way.x, way.z, 0.26);
      if (f === arena.me) this.lens.kick(way, 0.8);
      return false;
    });
    this.drops = this.drops.filter((d) => {
      if ((d.left -= dt) > 0) return true;
      this.ring(d.m);
      return false;
    });
    const { landed } = arena.me.machine.flight;
    if (landed > 0 && arena.me.alive) this.lens.kick(way.set(0, -1, 0), 0.4 + landed);
  }

  /** Deux machines se rentrent dedans : le sable gicle des deux côtés du contact. `way` : le sens du choc. */
  private crash(m: Machine, force: number) {
    const { u, handling } = m.plan;
    const k = Math.sqrt(u);
    p.set(m.position.x - way.x * handling.girth * 0.8, 0, m.position.z - way.z * handling.girth * 0.8);
    p.y = heightAt(p.x, p.z) + 0.4 * u;
    for (let i = 0; i < 6 + 10 * force; i++) {
      const v = (i % 2 ? 1 : -1) * (4 + Math.random() * 9) * k * (0.6 + force);
      this.stage.particles.emit(p, [-way.z * v + jitter(3), (1 + Math.random() * 4) * k, way.x * v + jitter(3)], { color: i % 3 ? '#9a7147' : '#6a4a30', size: 0.5 * u, grow: 2 * u, opacity: 0.55, life: 1 + Math.random() * 0.6 });
    }
  }

  /** Une prise vient de passer dans la gueule : quelques braises devant, un coup de reins, et la cheminée recrache sa couleur. */
  gulp(m: Machine, site: Site, mine: boolean) {
    const { particles } = this.stage;
    const { u, intake } = m.plan;
    const k = Math.sqrt(u) * (0.7 + 0.15 * site.size);
    const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    m.body.localToWorld(p.set(...intake.at));
    for (let i = 0; i < (mine ? 14 : 8); i++) {
      const out = 2 + Math.random() * 5;
      particles.emit(p, [sin * out * k + jitter(5 * k), (1 + Math.random() * 5) * k, cos * out * k + jitter(5 * k)], { color: '#ff9a3c', power: 4, size: 0.07 + Math.random() * 0.07 * k, heat: 1, gravity: 16, life: 0.3 + Math.random() * 0.45 });
    }
    // La poussière s'échappe au ras du sol, de chaque côté : elle ne cache pas la machine.
    p.y = heightAt(p.x, p.z) + 0.3 * u;
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      particles.emit(p, [cos * side * (3 + Math.random() * 4) * k, 0.8 * k, -sin * side * (3 + Math.random() * 4) * k], { color: '#9a7147', size: 0.35 * k, grow: 1.5 * k, opacity: 0.38, life: 0.9 });
    }
    const vents = m.exhausts;
    if (vents.length) for (let i = 0; i < 5; i++) {
      vents[i % vents.length].getWorldPosition(p);
      particles.emit(p, [WIND.x * 3 + jitter(1.5), (5 + i * 1.3) * k, WIND.y * 3 + jitter(1.5)], { color: FAMILIES[site.family].color, power: 0.55, size: 0.3 * k, grow: 1.7 * k, opacity: 0.45, life: 1.3 });
    }
    m.rock(-sin, -cos, 0.07 + 0.06 * site.size);
    if (mine) this.lens.kick(way.set(sin, -0.4, cos), 0.18 + 0.14 * site.size);
  }

  /** Un nouveau corps bondit, puis se pose. */
  grown(m: Machine) {
    this.drops.push({ m, left: 0.42 });
  }

  /** Un anneau de sable part du sol, la machine reste visible au milieu. */
  private ring(m: Machine) {
    const { particles } = this.stage;
    const { u, handling } = m.plan;
    const k = Math.sqrt(u);
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      p.set(m.position.x + x * handling.girth, 0, m.position.z + z * handling.girth);
      p.y = heightAt(p.x, p.z) + 0.3 * u;
      const v = (9 + Math.random() * 4) * k;
      particles.emit(p, [x * v, 1.5 + Math.random() * 3 * k, z * v], { color: i % 3 ? '#9a7147' : '#6a4a30', size: 0.8 * u, grow: 2.8 * u, opacity: 0.62, life: 1.4 + Math.random() * 0.7 });
      if (i % 2) particles.emit(p, [x * v * 0.8, (4 + Math.random() * 7) * k, z * v * 0.8], { color: '#ff9a3c', power: 5, size: 0.09 + 0.05 * k, heat: 1, gravity: 16, life: 0.5 + Math.random() * 0.5 });
    }
  }

  /** Ma transformation : le moment le plus rare de la partie, l'image s'ouvre. */
  changed(f: Fighter) {
    this.grown(f.machine);
    this.lens.punch(7);
  }
}
