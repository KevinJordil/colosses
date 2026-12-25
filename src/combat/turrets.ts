import { FRENZY } from './stakes';
import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Machine } from '../machine';
import { heightAt } from '../terrain';
import { bearing, bulkOf, gapOf, hidden, turretsOf } from './body';
import { POWER, type Combat } from './combat';
import { PIECES } from '../pieces';
import { NOBODY } from './events';
import { KNEEL } from '../boarding/tuning';

/** Secondes entre deux visées. */
const LOOK = 0.35;

interface Crew {
  look: number;
  reload: number;
  shot: number;
  siege: number;
  /** Où regardent les tourelles, dans le monde. */
  eyes: THREE.Vector3;
}

/** Les tourelles : elles tirent toutes seules sur la machine ennemie la plus proche. */
export class Turrets {
  /** Qui tire sur qui. */
  readonly aims = new Map<Fighter, Fighter>();
  private crews = new Map<Fighter, Crew>();
  private muzzle = new THREE.Vector3();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('aim', ({ by, who }) => {
      const f = arena.fighter(by);
      const foe = arena.fighter(who);
      if (!f) return;
      if (foe) this.aims.set(f, foe);
      else {
        this.aims.delete(f);
        f.machine.quarry = null;
      }
    });
  }

  begin() {
    this.aims.clear();
    this.crews.clear();
  }

  /** Une machine vient de tomber. */
  forget(f: Fighter) {
    this.aims.delete(f);
    for (const [a, b] of this.aims) if (b === f) {
      this.aims.delete(a);
      a.machine.quarry = null;
    }
  }

  /** Portée contre une machine, bord à bord. La tempête la raccourcit. */
  range(m: Machine) {
    return (32 + 8 * m.plan.u) * m.evolution.stats.fireRange * (1 - 0.45 * this.combat.stage.storm);
  }

  /** Vrai si rien ne cache `foe` à `f`. */
  sees(f: Fighter, foe: Fighter) {
    return this.combat.open(foe) && !hidden(foe) && !this.combat.close.veiled(f.machine.position, foe.machine.position) && !this.combat.cover?.between(f.machine.body.position, foe.machine.body.position);
  }

  /** Dégâts par seconde de toutes les tourelles qui marchent, si tout faisait mouche. */
  force(f: Fighter) {
    const { machine } = f;
    const { size } = machine.plan;
    const { fireRate } = machine.evolution.stats;
    // Chaque tourelle de plus compte un peu moins : un donjon fait mal, il ne raye personne en dix secondes.
    // Le feu continu use ; ce qui tranche, c'est la salve et le choc.
    return POWER[size - 1] * [0.74, 0.55, 0.38][size - 1] * this.count(f) ** 0.44 * fireRate ** 0.6;
  }

  /** Tourelles en état de tirer. */
  count(f: Fighter) {
    let n = 0;
    // Ce que dit la carte, pas le nombre de tubes dessinés : le donjon en promet quatre et n'en montre que deux.
    for (const { id, guns } of f.machine.fittings) if (guns.length && id !== 'canon' && !this.combat.jammed(f, id)) n += PIECES[id].boost.guns ?? guns.length;
    return n;
  }

  /** Chances qu'une rafale touche : la distance, la vitesse et la taille de la cible, la tempête. */
  odds(m: Machine, foe: Machine) {
    const share = Math.max(0, gapOf(m, foe)) / this.range(m);
    // Ce qui file de travers est plus dur à suivre que ce qui fuit tout droit, surtout pour de grosses tourelles.
    const across = Math.abs(Math.sin(bearing(foe, m.position))) * Math.abs(foe.speed);
    const nimble = Math.min(0.5, (across / 10) * [0.25, 0.34, 0.46][m.plan.size - 1]);
    let p = (0.88 - 0.4 * share) * (1 - nimble) * [0.8, 1, 1.1][foe.plan.size - 1];
    if (foe.sprinting) p *= 0.6;
    if (foe.air > 1) p *= 0.4;
    return THREE.MathUtils.clamp(p * (1 - 0.3 * this.combat.stage.storm), 0.05, 0.95);
  }

  update(dt: number) {
    for (const f of this.combat.stage.arena.fighters) {
      if (!f.alive) continue;
      let c = this.crews.get(f);
      if (!c) this.crews.set(f, (c = { look: Math.random() * LOOK, reload: 0, shot: 0, siege: 2, eyes: new THREE.Vector3() }));
      if (f.local && (c.look -= dt) < 0) {
        c.look = LOOK;
        this.choose(f);
      }
      const foe = this.aims.get(f);
      if (!foe?.alive) continue;
      // Les tourelles suivent leur cible en douceur ; c'est aussi vrai pour les copies.
      f.machine.quarry = c.eyes.copy(foe.machine.body.position);
      this.shoot(dt, f, foe, c);
    }
  }

  private choose(f: Fighter) {
    const { arena } = this.combat.stage;
    const { machine } = f;
    const now = this.aims.get(f);
    let best: Fighter | null = null;
    let least = Infinity;
    if (!machine.busy && !hidden(f) && !this.combat.harmless(f.id) && !this.combat.moored(f)) for (const foe of arena.fighters) {
      if (foe === f || !this.sees(f, foe)) continue;
      const gap = gapOf(machine, foe.machine);
      if (gap > this.range(machine) * (foe === now ? 1.12 : 1)) continue;
      // Elles gardent leur cible, et préfèrent celui qui les attaque.
      const score = gap - (foe === now ? 9 : 0) - (this.aims.get(foe) === f ? 7 : 0);
      if (score < least) [best, least] = [foe, score];
    }
    if (best !== (now ?? null)) arena.tell('aim', { by: f.id, who: best?.id ?? NOBODY });
  }

  private shoot(dt: number, f: Fighter, foe: Fighter, c: Crew) {
    const { combat, muzzle, p, q } = this;
    const { machine } = f;
    const { evolution, plan } = machine;
    const target = foe.machine;
    if (f.local && evolution.pieces.has('canon') && !combat.jammed(f, 'canon') && !combat.knees.of(f) && (c.siege -= dt) < 0) {
      c.siege = 6.2;
      this.siege(f, foe);
    }
    if ((c.reload -= dt) > 0 || machine.busy || hidden(f) || combat.armour.dumb(f)) return;
    const guns = [...turretsOf(machine)].filter(({ piece }) => piece !== 'canon' && !combat.jammed(f, piece));
    if (!guns.length) return;
    // Plus de tourelles, plus de rafales ; mais jamais un mur de feu illisible.
    const pause = 1.15 / (this.count(f) ** 0.6 * evolution.stats.fireRate ** 0.5);
    c.reload = ((pause * (0.85 + Math.random() * 0.3)) / (combat.stakes.frenzied(f) ? FRENZY.fire : 1)) * (combat.knees.of(f) ? KNEEL.silence : 1);
    const { gun, k } = guns[c.shot++ % guns.length];
    gun.localToWorld(muzzle.set(0, 3, 6));
    const hit = Math.random() < this.odds(machine, target);
    // Trois balles par rafale, la dernière porte le coup.
    target.body.getWorldPosition(p);
    p.y -= target.plan.h * 0.05;
    const wide = hit ? 0.3 : 0;
    p.x += (Math.random() - 0.5) * target.plan.w * wide;
    p.z += (Math.random() - 0.5) * target.plan.l * wide;
    p.y += (Math.random() - 0.5) * target.plan.h * wide;
    if (!hit) {
      const a = Math.random() * Math.PI * 2;
      const off = bulkOf(target) + 1.5 + Math.random() * 4;
      p.set(target.position.x + Math.sin(a) * off, 0, target.position.z + Math.cos(a) * off);
      p.y = heightAt(p.x, p.z);
    } else {
      // On s'arrête sur la tôle, pas au milieu de la caisse.
      const d = p.distanceTo(muzzle);
      p.lerpVectors(muzzle, p, Math.max(0.3, 1 - (target.plan.w * 0.42) / d));
    }
    const { particles, stage } = { particles: combat.stage.particles, stage: combat.stage };
    const tint = combat.tint(f.color);
    for (let i = 0; i < 3; i++) {
      q.set((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.7).multiplyScalar(plan.u ** 0.5).add(p);
      combat.tracers.fire(muzzle, q, tint, 0.15 * k ** 0.7, hit ? (at) => particles.spark(at, 4, '#ffb35c', 5) : (at) => stage.dust(at, 1, 0.35 * k ** 0.5, 3), i * 0.06);
    }
    particles.emit(muzzle, [0, 0.3, 0], { color: '#ffd08a', power: 5, size: 0.3 * k ** 0.8, grow: 0.36 * k ** 0.8, heat: 1, life: 0.09 });
    if (Math.random() < 0.4) particles.emit(muzzle, [0, 1.4, 0], { color: '#6a5a4a', size: 0.25 * k, grow: 1.1 * k, opacity: 0.35, life: 0.9 });
    if (!hit || !f.local) return;
    combat.hurt(foe, f.id, this.force(f) * pause * combat.soft(target, machine.position, machine), null, 'balles');
  }

  /** Le canon de siège : un obus lent, là où la cible sera si elle ne change rien. */
  private siege(f: Fighter, foe: Fighter) {
    const { combat, muzzle, p } = this;
    const { machine } = f;
    const { plan } = machine;
    const target = foe.machine;
    const gun = machine.fitted('canon')?.guns[0];
    if (!gun) return;
    gun.localToWorld(muzzle.set(0, 2.2, 10.4));
    const flight = 0.7 + muzzle.distanceTo(target.position) / 48;
    const lead = flight * 0.85;
    p.set(target.position.x + Math.sin(target.yaw) * target.speed * lead, 0, target.position.z + Math.cos(target.yaw) * target.speed * lead);
    p.x += (Math.random() - 0.5) * 3;
    p.z += (Math.random() - 0.5) * 3;
    combat.stage.arena.tell('shell', { by: f.id, from: [muzzle.x, muzzle.y, muzzle.z], to: [p.x, p.z], warn: 0, flight, radius: 3.5 + 1.2 * plan.u, amount: POWER[plan.size - 1] * 2.2 });
  }
}
