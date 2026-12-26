import * as THREE from 'three';
import type { Fighter } from '../arena';
import { hidden, massOf } from './body';
import type { Combat } from './combat';

/** Le blindage, en plaques. */
export const PLATES = 3;
/** Plaques arrachées d'un seul coup, entre deux machines du même poids. Un coup paré n'en prend aucune. */
const BLOWS: Record<string, number> = { charge: 0.8, fracas: 1.5, obus: 0.34 };
/** Et pour ce qui use : tant de plaques pour une coque entière perdue. Un choc dépend de l'élan, jamais plus de deux plaques. */
const WEAR: Record<string, number> = { choc: 13, souffle: 8, scie: 4, acide: 4, flammes: 1.6, balles: 1.6 };
const RAM = 2;
/**
 * `held` : ce qui passe quand le blindage tient. `soft` : ce que prend une machine ouverte.
 * `lasts` : secondes ouverte, à cette allure ; ses tourelles se taisent au début. Après, les trois plaques reviennent d'un coup.
 * `mend` : plaques qui se redressent par seconde, après tant de secondes de calme.
 */
export const SPLIT = { held: 0.5, rammed: 0.72, soft: 1.5, lasts: 6.5, speed: 0.5, dumb: 1.5, mend: 0.25, calm: 6 };

interface Shell {
  /** Plaques encore en place, de 0 à 3 ; une plaque à moitié tordue compte pour une demie. */
  left: number;
  calm: number;
  open: number;
  side: THREE.Vector3;
}

/**
 * Le blindage : trois plaques qui arrêtent une partie des coups. Les charges, les chocs et la salve les arrachent, les balles les usent à peine.
 * La dernière tombée, la machine est ouverte quelques secondes : c'est le moment de frapper fort, d'arracher une pièce, d'éperonner.
 */
export class Armour {
  /** Une plaque vient de sauter : à brancher par le son. */
  onPlate: (at: THREE.Vector3, left: number) => void = () => {};
  private shells = new Map<number, Shell>();
  private p = new THREE.Vector3();
  private n = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('split', ({ who, by }) => {
      const f = arena.fighter(who);
      if (f?.alive) this.burst(f, by);
    });
    arena.on('reborn', ({ who }) => void this.shells.delete(who));
  }

  begin() {
    this.shells.clear();
  }

  private of(f: Fighter) {
    let c = this.shells.get(f.id);
    if (!c) this.shells.set(f.id, (c = { left: PLATES, calm: 9, open: 0, side: new THREE.Vector3(1, 0, 0) }));
    return c;
  }

  /** Plaques encore en place, de 0 à 3. */
  plates(f: Fighter) {
    const c = this.of(f);
    return c.open > 0 ? 0 : c.left;
  }
  /** Ses vraies plaques, dites par son propriétaire. */
  settle(f: Fighter, plates: number) {
    const c = this.of(f);
    if (!f.local && c.open <= 0) c.left = plates;
  }
  /** Secondes pendant lesquelles elle reste ouverte ; 0 si elle tient. */
  open(f: Fighter) {
    return this.of(f).open;
  }
  /** Sonnée : ses tourelles se taisent un instant. */
  dumb(f: Fighter) {
    return this.of(f).open > SPLIT.lasts - SPLIT.dumb;
  }

  /** Les plaques que prendrait ce coup. `rough` : la part de coque qu'il vaut. Un gros en arrache plus à un petit. */
  chips(f: Fighter, by: number, rough: number, cause: string) {
    const from = by >= 0 && by !== f.id ? this.combat.stage.arena.fighter(by) : undefined;
    const heft = from ? THREE.MathUtils.clamp((massOf(from.machine) / massOf(f.machine)) ** 0.35, 0.5, 1.6) : 1;
    // Un obus tombé au bord ne vaut pas un obus en plein dessus.
    if (cause in BLOWS) return BLOWS[cause] * heft * (cause === 'obus' ? Math.min(1, rough / 0.012) : 1);
    return Math.min(RAM, rough * (WEAR[cause] ?? 0));
  }
  /** Ce qui compte comme un coup sur la tôle ; la tempête et les abordeurs passent à côté. */
  private stops(cause: string) {
    return cause in BLOWS || cause in WEAR || cause === 'pare';
  }

  /** Des coups à la suite, avant qu'ils arrivent : par combien chacun compte. Celui qui arrache la dernière plaque en profite déjà. Même compte que `strike`. */
  foretell(f: Fighter, by: number, roughs: number[], cause: string) {
    const c = this.of(f);
    // Vue de loin, sa dernière plaque peut sembler partie avant qu'il ne l'ait dit : tant qu'il n'est pas ouvert, il lui en reste un bout.
    let left = c.open > 0 ? 0 : Math.max(1e-4, c.left);
    const whole = !this.stops(cause);
    return roughs.map((rough) => {
      if (whole) return 1;
      if (left > 0) left -= this.chips(f, by, rough, cause);
      return left <= 1e-6 ? SPLIT.soft : SPLIT.held;
    });
  }
  /** Par combien compte un coup qui vient d'arriver, une fois `strike` passé. */
  lets(f: Fighter, cause: string) {
    if (!this.stops(cause)) return 1;
    // Une machine lancée passe mieux à travers les plaques qu'une balle.
    return this.of(f).open > 0 ? SPLIT.soft : cause === 'charge' || cause === 'fracas' ? SPLIT.rammed : SPLIT.held;
  }

  /** Un coup arrive. Tout le monde compte pareil ; seul son propriétaire dit quand la dernière plaque lâche. */
  strike(f: Fighter, by: number, rough: number, cause: string, at: readonly number[]) {
    const c = this.of(f);
    if (cause !== 'feu') c.calm = 0;
    if (at[0] || at[2]) c.side.set(at[0], 0, at[2]).normalize();
    if (c.open > 0 || this.combat.kneeling(f)) return;
    const before = Math.ceil(c.left - 1e-6);
    c.left = Math.max(0, c.left - this.chips(f, by, rough, cause));
    const now = Math.ceil(c.left - 1e-6);
    if (now < before && now > 0) this.tear(f, now);
    if (c.left > 1e-6 || !f.local || f.hull <= 0) return;
    this.combat.stage.arena.tell('split', { who: f.id, by });
  }

  /** Une plaque s'en va en tournoyant. */
  private tear(f: Fighter, left: number) {
    const { stage, shards } = this.combat;
    const { u } = f.machine.plan;
    const at = this.wound(f);
    const out = this.n.copy(this.of(f).side).transformDirection(f.machine.body.matrixWorld);
    shards.throw(at, 3, 9 + 2 * u, 1.1 * u ** 0.8, out);
    stage.particles.spark(at, 40, '#ffc27a', 12 * Math.sqrt(u));
    this.onPlate(at, left);
  }

  private burst(f: Fighter, by: number) {
    const c = this.of(f);
    c.left = 0;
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
      if (c.open > 0) {
        c.open = Math.max(0, c.open - dt);
        // La vapeur retombe, les plaques se referment toutes.
        if (!c.open) c.left = PLATES;
      } else if (c.calm > SPLIT.calm && !this.combat.kneeling(f)) c.left = Math.min(PLATES, c.left + SPLIT.mend * dt);
      if (!f.alive || hidden(f) || c.open <= 0) continue;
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
