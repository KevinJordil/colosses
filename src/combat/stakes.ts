import * as THREE from 'three';
import type { Fighter } from '../arena';
import { heightAt } from '../terrain';
import { gapOf, hidden } from './body';
import type { Combat } from './combat';
import { TITAN } from './events';

/** Tous les cinquièmes de coque perdus, la soute crève. */
const STEPS = 5;
/** Part de tout ce qu'on a gagné qui tombe dans le sable à chaque fois, selon la taille. */
const SPILL = [0.012, 0.022, 0.032];
/** Sous cette part de coque, la chaudière s'emballe : une seule fois par vie. */
const LAST = 0.25;
export const FRENZY = { lasts: 8, speed: 1.3, fire: 1.3 };
/** Une machine qui explose blesse ce qui la touche. */
const BLAST = { reach: 13, share: 0.13 };

declare module '../arena' {
  interface Happenings {
    /** La chaudière de `who` s'emballe ; dit par son propriétaire. */
    frenzy: { who: number };
  }
}

/** Ce qu'on risque et ce qu'on gagne à se battre : soute percée, prime sur les têtes, dernier souffle, explosion finale. */
export class Stakes {
  /** Machines détruites d'affilée, sans tomber. */
  private streaks = new Map<number, number>();
  /** Secondes d'emballement restantes, et à quel cinquième de coque on en est. */
  private rush = new Map<number, number>();
  private marks = new Map<number, number>();
  private spent = new Set<number>();
  private bags = 0;
  private p = new THREE.Vector3();
  /** Le plus lourd, quand la partie en désigne un. À brancher par la partie. */
  leader: () => Fighter | null = () => null;

  constructor(private combat: Combat) {
    const { arena, hud, particles } = combat.stage;
    arena.on('down', ({ who, by }) => {
      if (by >= 0 && by !== who) this.streaks.set(by, (this.streaks.get(by) ?? 0) + 1);
      this.streaks.delete(who);
    });
    arena.on('reborn', ({ who }) => this.renew(who));
    arena.on('frenzy', ({ who }) => {
      const f = arena.fighter(who);
      if (!f) return;
      this.rush.set(who, FRENZY.lasts);
      const { machine } = f;
      if (f.local) machine.breath = 1;
      for (const vent of machine.body.children.slice(0, 1)) particles.spark(vent.getWorldPosition(this.p), 60, '#ff7a2a', 14);
      if (f !== arena.me) return;
      // La tempête, un mur ou le Titan : personne à finir.
      const { grudge } = this.combat.of(f);
      hud.note(grudge < 12 ? 'Ta chaudière s’emballe : fuis ou finis-le !' : 'Ta chaudière s’emballe : fonce te mettre à l’abri !', 4, '#ff8a4a');
    });
    arena.remember('enjeux', { world: { save: () => [...this.streaks], load: (list: [number, number][]) => list.forEach(([id, n]) => this.streaks.set(id, n)) } });
  }

  begin() {
    for (const m of [this.streaks, this.rush, this.marks]) m.clear();
    this.spent.clear();
    this.bags = 0;
  }

  private renew(id: number) {
    this.rush.delete(id);
    this.marks.delete(id);
    this.spent.delete(id);
  }

  /** La prime sur sa tête, en ferraille : rien pour un anonyme. Elle s'ajoute à sa carcasse. */
  bounty(f: Fighter) {
    const streak = this.streaks.get(f.id) ?? 0;
    const prize = (streak > 1 ? 30 * streak : 0) + (this.leader() === f ? 40 + f.weight * 0.1 : 0);
    return Math.round(Math.min(1500, prize) / 10) * 10;
  }

  frenzied(f: Fighter) {
    return (this.rush.get(f.id) ?? 0) > 0;
  }

  /** À chaque pas, pour chacun. */
  update(dt: number, f: Fighter) {
    const left = this.rush.get(f.id) ?? 0;
    if (left > 0) {
      this.rush.set(f.id, left - dt);
      this.fume(dt, f);
    }
    if (!f.local) return;
    const share = f.hull / f.sturdy;
    const step = Math.ceil(share * STEPS);
    const mark = this.marks.get(f.id) ?? STEPS;
    // Réparée, elle pourra de nouveau crever : mais pas à chaque aller-retour sur la même marche.
    if (step > mark + 1) this.marks.set(f.id, step - 1);
    if (step >= mark) return;
    this.marks.set(f.id, step);
    if (this.combat.of(f).grudge < 6 || this.combat.of(f).by === TITAN) this.spill(f, mark - step);
    if (share >= LAST || share <= 0 || this.spent.has(f.id)) return;
    this.spent.add(f.id);
    this.combat.stage.arena.tell('frenzy', { who: f.id });
  }

  /** La soute crève : ce qui tombe est à qui passe dessus, l'ancien propriétaire compris. */
  private spill(f: Fighter, steps: number) {
    const { arena, terrain, hud } = this.combat.stage;
    const lost = Math.floor(f.weight * SPILL[f.evolution.size - 1] * steps);
    if (lost < 3) return;
    f.weight -= lost;
    f.purse = Math.max(0, f.purse - lost);
    const { machine } = f;
    const { x: mx, z: mz } = machine.position;
    const bags = lost > 60 ? 3 : lost > 18 ? 2 : 1;
    for (let i = 0; i < bags; i++) {
      // Derrière et sur les côtés : la ramasser, c'est ralentir ou faire demi-tour.
      let [x, z] = [mx, mz];
      for (let n = 0; n < 8; n++) {
        const a = machine.yaw + Math.PI + (Math.random() - 0.5) * 3.4;
        const r = machine.plan.handling.girth + 7 + Math.random() * 9;
        [x, z] = [mx + Math.sin(a) * r, mz + Math.cos(a) * r];
        if (!terrain.obstacles.some((o) => !o.fighter && o.r > 0 && Math.hypot(o.x - x, o.z - z) < o.r + 3)) break;
      }
      const amount = Math.max(1, Math.round(lost / bags));
      arena.tell('sack', { key: `butin:${f.id}:${Math.floor(this.combat.stage.time * 10)}:${++this.bags}`, from: [mx, machine.body.position.y, mz], x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, amount, full: true });
    }
    if (f === arena.me) hud.pop(`−${lost} de ferraille`, '#ff6a4a');
  }

  /** Elle explose : tout ce qui la touchait prend feu et tôle. Chacun compte pour ses propres machines. */
  burst(f: Fighter) {
    for (const o of this.combat.stage.arena.fighters) {
      if (!o.local || o === f || !this.combat.open(o) || hidden(o)) continue;
      const gap = gapOf(o.machine, f.machine);
      if (gap > BLAST.reach) continue;
      this.combat.hurt(o, f.id, f.sturdy * BLAST.share * (1 - 0.7 * Math.max(0, gap / BLAST.reach)), null, 'souffle');
    }
  }

  private fume(dt: number, f: Fighter) {
    if (hidden(f)) return;
    const { particles } = this.combat.stage;
    const { machine } = f;
    const { plan } = machine;
    for (let i = 0; i < 2; i++) {
      if (Math.random() > dt * 22) continue;
      const p = machine.body.localToWorld(this.p.set((Math.random() - 0.5) * plan.w * 0.5, plan.h * 0.5, -plan.l * 0.3));
      p.y = Math.max(p.y, heightAt(p.x, p.z) + 1);
      particles.emit(p, [(Math.random() - 0.5) * 4, 8 + 3 * plan.u, (Math.random() - 0.5) * 4], { color: Math.random() < 0.4 ? '#ffc070' : '#ff5a14', power: 3, size: 0.55 * plan.u, grow: 1.4 * plan.u, heat: 1, life: 0.55 });
    }
  }
}
