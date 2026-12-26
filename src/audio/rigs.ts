import type { Fighter } from '../arena';
import { firmAt } from '../areas';
import type { Combat } from '../combat/combat';
import { roadAt } from '../roads';
import { CARRY, gainOf, HUM, RIGS } from './mix';
import { Loop, Spot, type Mixer, type Point } from './mixer';
import type { SoundId } from './recipes';

const NONE = 0;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Le sol porte-t-il ? 1 sur le goudron et sur le sel, 0 dans le sable. */
export const hardness = (p: { x: number; z: number }) => Math.max(roadAt(p.x, p.z), firmAt(p.x, p.z));
type Ground = 'sol_sable' | 'sol_sel' | 'sol_route';
const groundAt = (p: { x: number; z: number }): Ground => (roadAt(p.x, p.z) > 0.5 ? 'sol_route' : firmAt(p.x, p.z) > 0.5 ? 'sol_sel' : 'sol_sable');

/** Ce qu'une machine fait, réduit à ce qui s'entend. Tout de 0 à 1, sauf l'allure. */
interface Effort {
  key: string;
  at: Point;
  base: 'chenilles' | 'roues' | 'pattes';
  size: 1 | 2 | 3;
  /** Vitesse, rapportée à sa vitesse de croisière. */
  pace: number;
  load: number;
  /** Elle touche le sol. */
  floor: number;
  sand: number;
  metal: number;
  crush: number;
  /** La prise est aussi grosse que la machine : le broyeur force. */
  heavy: boolean;
  /** Hauteur du broyeur : une petite prise passe vite, une grosse le fait peiner. */
  chew: number;
  steam: number;
  strain: number;
  /** Une épave traîne derrière, dans le sable. */
  tow: number;
  /** Elle pousse contre quelque chose qui ne cède pas. */
  shove: number;
  mine: boolean;
}

/** Une machine qu'on entend tourner : sa chaudière, ce qui roule dessous, ce qu'elle mange. */
class Rig {
  key = '';
  private spot: Spot;
  private loops: Record<'engine' | 'labour' | 'gait' | 'ground' | 'tow' | 'sand' | 'metal' | 'crush' | 'steam' | 'strain', Loop>;
  /** Régime, lissé : une chaudière ne change pas d'allure d'un coup. */
  private rate = 0.7;
  private push = 0;
  /** Elle force : elle démarre, elle tire, elle pousse. */
  private toil = 0;
  private pace = 0;
  /** Le sol sous elle, relu trois fois par seconde. */
  private ground: Ground = 'sol_sable';
  private look = 0;
  /** Elle ne tient jamais tout à fait la même allure : on n'entend pas la boucle revenir. */
  private drift = 1;
  private lean = 1;

  constructor(mixer: Mixer) {
    this.spot = new Spot(mixer, 'machine');
    const loop = (ease?: number) => new Loop(mixer, this.spot.in, ease);
    this.loops = { engine: loop(0.18), labour: loop(0.12), gait: loop(), ground: loop(0.16), tow: loop(0.2), sand: loop(0.2), metal: loop(0.07), crush: loop(0.09), steam: loop(0.1), strain: loop(0.15) };
  }

  hold(e: Effort, dt: number) {
    if (this.key !== e.key) {
      this.stop();
      [this.key, this.rate, this.push, this.toil, this.pace] = [e.key, 0.7, 0, 0, e.pace];
    }
    const { loops } = this;
    const pace = Math.min(1.5, e.pace);
    const ease = Math.min(1, dt * 3);
    this.rate += (0.72 + 0.42 * pace + 0.14 * e.steam - 0.1 * e.load - this.rate) * ease;
    this.push += (clamp(0.5 + 0.28 * pace + 0.3 * e.load + 0.22 * e.steam) - this.push) * ease;
    // Lancer quarante mètres de fer, ça s'entend ; les tenir lancés, non.
    const gain = dt > 0 ? (e.pace - this.pace) / dt : 0;
    this.pace = e.pace;
    this.toil += (clamp(1.6 * clamp(gain - 0.06) + 0.8 * e.load + e.shove) - this.toil) * Math.min(1, dt * 2.6);
    // La mienne tourne en permanence, les autres s'ajoutent : aucune ne doit couvrir les coups.
    const near = e.mine ? 0.85 : 0.75;
    this.spot.place(e.at, CARRY[e.size - 1], e.mine ? 5200 : 7000, near);
    const roll = clamp(pace * 1.1);
    if ((this.look -= dt) <= 0) {
      this.look = 0.33;
      this.ground = groundAt(e.at);
      this.lean = 0.965 + 0.07 * Math.random();
    }
    this.drift += (this.lean - this.drift) * Math.min(1, dt * 0.8);
    loops.engine.set(`moteur_${e.base}_${e.size}` as SoundId, gainOf(HUM.moteur) * this.push * (1 - 0.3 * this.toil), this.rate * this.drift, dt);
    // Elle peine : la même allure, plus basse, et les coups d'échappement passent devant.
    loops.labour.set(`effort_${e.base}`, gainOf(HUM.effort) * this.toil, (this.rate - 0.12 * e.shove) * [1.14, 0.96, 0.8][e.size - 1] * this.drift, dt);
    if (e.base === 'pattes') loops.gait.set('chenilles', NONE, 1, dt);
    else loops.gait.set(e.base, gainOf(HUM[e.base]) * roll * (this.ground === 'sol_sable' ? 0.75 : 1), (0.55 + 0.6 * pace) * [1.12, 0.94, 0.8][e.size - 1] * this.drift, dt);
    // Les pattes ne roulent pas : leur sol s'entend à chaque pas.
    loops.ground.set(this.ground, e.base === 'pattes' ? NONE : gainOf(HUM[this.ground]) * e.floor * clamp(pace) ** 1.3 * (e.base === 'roues' ? 1 : 0.8), (0.62 + 0.5 * pace) * [1.12, 0.96, 0.82][e.size - 1] * this.drift, dt);
    loops.tow.set('sol_sable', gainOf(HUM.sol_sable + 5) * e.tow, 0.62 + 0.2 * pace, dt);
    // Le métal prend la place du sable : c'est là que ça paie, et ça s'entend.
    const bite = e.sand * clamp(0.3 + pace);
    loops.sand.set('sable', gainOf(HUM.sable) * bite * (1 - 0.45 * e.metal), (0.8 + 0.25 * pace) * [1.08, 0.95, 0.84][e.size - 1], dt);
    loops.metal.set('racle', gainOf(HUM.racle) * bite * e.metal, (0.85 + 0.3 * e.metal) * [1.1, 0.95, 0.82][e.size - 1], dt);
    const maw = e.heavy ? 'broyeur_gros' : 'broyeur';
    loops.crush.set(maw, gainOf(HUM[maw]) * e.crush, [1.12, 0.97, 0.85][e.size - 1] * e.chew * this.drift, dt);
    loops.steam.set('vapeur', gainOf(HUM.vapeur) * e.steam, 0.85 + 0.25 * pace, dt);
    loops.strain.set('tension', gainOf(HUM.tension) * e.strain, 0.75 + 0.7 * e.strain, dt);
  }

  stop() {
    if (!this.key) return;
    this.key = '';
    for (const loop of Object.values(this.loops)) loop.stop();
  }

  free() {
    this.stop();
    this.spot.free();
  }
}

/** Quelques machines seulement ont une voix à elles : la mienne, et les plus proches. */
export class Rigs {
  private all: Rig[];
  private seats = new Map<string, Rig>();
  private beat = 0;
  private chosen = new Set<string>();

  constructor(private mixer: Mixer, private combat: Combat, private lost: (id: number) => number) {
    this.all = Array.from({ length: RIGS }, () => new Rig(mixer));
  }

  update(dt: number, solo: boolean) {
    const { arena } = this.combat.stage;
    const list = solo ? [arena.me] : arena.fighters.filter((f) => f.alive);
    const efforts = list.map((f) => this.read(f));
    if (!solo) efforts.push(this.titan());
    // On ne rechoisit qui parle que deux fois par seconde.
    if ((this.beat -= dt) <= 0) {
      this.beat = 0.5;
      const reach = (e: Effort) => (e.mine ? -1 : this.mixer.distance(e.at) / CARRY[e.size - 1] - (this.chosen.has(e.key) ? 0.4 : 0));
      this.chosen = new Set(efforts.filter((e) => reach(e) < 6).sort((a, b) => reach(a) - reach(b)).slice(0, RIGS).map((e) => e.key));
    }
    for (const [key, rig] of this.seats) if (!this.chosen.has(key) || !efforts.some((e) => e.key === key)) {
      rig.stop();
      this.seats.delete(key);
    }
    for (const e of efforts) {
      if (!this.chosen.has(e.key)) continue;
      let rig = this.seats.get(e.key);
      if (!rig) {
        rig = this.all.find((r) => !r.key);
        if (!rig) continue;
        this.seats.set(e.key, rig);
      }
      rig.hold(e, dt);
    }
  }

  private read(f: Fighter): Effort {
    const { machine, feeding } = f;
    const { arena } = this.combat.stage;
    const { plan } = machine;
    const size = (o: Fighter) => o.machine.plan.size;
    const mine = f === arena.me;
    const cable = this.combat.cables.live.get(f.id);
    const hook = mine ? this.combat.bench.harpoon : cable;
    const pulled = hook?.phase === 'hooked' ? 0.35 + 0.65 * clamp(hook.tension) : 0;
    const prey = feeding.meals.find((m) => m.phase === 'grind')?.site;
    const gap = prey ? prey.size - size(f) : -1;
    const down = !machine.air && !machine.buried && !machine.busy;
    return {
      key: `${f.id}`,
      at: machine.position,
      base: plan.base,
      size: plan.size,
      pace: Math.abs(machine.speed) / plan.handling.speed,
      load: clamp(Math.max(machine.drag, feeding.load * 0.6, pulled)),
      floor: down ? 1 : 0,
      sand: down && Math.abs(machine.speed) > 0.8 ? 1 : 0,
      metal: clamp(machine.bounty),
      crush: feeding.grinding ? 1 : 0,
      heavy: gap >= 0,
      chew: [1.16, 1, 0.9][clamp(gap + 1, 0, 2)],
      // Le blindage ouvert crache sa vapeur tant qu'il n'est pas refermé.
      steam: this.combat.armour.open(f) > 0 && f.alive ? 1 : this.combat.stakes.frenzied(f) ? 1 : Math.max(machine.sprinting ? 0.75 : 0, machine.steam),
      strain: Math.max(pulled, feeding.load * 0.45),
      tow: feeding.meals.some((m) => m.phase === 'haul') ? 1 : 0,
      shove: clamp(this.lost(f.id) / 5),
      mine,
    };
  }

  private titan(): Effort {
    const { titan } = this.combat.bench;
    return { key: 'titan', at: titan.position, base: 'pattes', size: 3, pace: Math.min(1, Math.abs(titan.speed) / 7), load: 0.6, floor: 0, sand: 0, metal: 0, crush: 0, heavy: false, chew: 1, steam: 0, strain: 0, tow: 0, shove: 0, mine: false };
  }

  stop() {
    for (const r of this.all) r.stop();
    this.seats.clear();
    this.chosen.clear();
    this.beat = 0;
  }

  /** Machines entendues en ce moment, pour les essais. */
  get heard() {
    return [...this.seats.keys()];
  }

  free() {
    for (const r of this.all) r.free();
  }
}
