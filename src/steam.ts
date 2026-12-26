import type { Arena } from './arena';
import type {} from './combat/events';
import type { Machine } from './machine';

/**
 * La pleine vapeur. Rouler droit, longtemps, sans se battre : la chaudière monte, et même la plus grosse charge.
 * Virer sec, freiner, reculer, tirer, être touché ou tenu au bout d'un câble fait retomber la pression.
 * Le sable pauvre ne gêne pas. Le sable riche alourdit le tambour : on mange ou on fonce, pas les deux.
 * Seul le propriétaire calcule ; les autres reçoivent `machine.steam` avec la pose.
 */

/** Vitesse gagnée à pleine pression, avant `stats.steam`. */
export const FULL = 0.45;
/** Secondes pour remplir la chaudière, et secondes sans combat avant qu'elle se remette à monter. */
const FILL = 4;
const QUIET = 2.5;
/** Virage, en part du plus serré possible : en dessous du premier ça monte, entre les deux ça tient, au-delà ça retombe. */
const HOLD = 0.35;
const SHARP = 0.62;

/** Pourquoi la pression ne monte pas ; vide quand tout va bien. Pour l'afficher. */
export type Leak = '' | 'arret' | 'virage' | 'combat' | 'cable' | 'metal';

export class Boiler {
  /** Ce qui l'empêche de monter en ce moment. */
  leak: Leak = 'arret';
  private quiet = 0;
  private bend = 0;

  /** Un coup donné ou reçu : la vapeur part ailleurs. `loss` : ce qui s'échappe tout de suite. */
  spook(machine: Machine, loss: number) {
    this.quiet = QUIET;
    if (!machine.puppet) machine.steam = Math.max(0, machine.steam - loss);
  }

  empty(machine: Machine) {
    machine.steam = this.bend = 0;
    this.quiet = 0;
  }

  update(dt: number, machine: Machine) {
    this.quiet = Math.max(0, this.quiet - dt);
    const { handling } = machine.plan;
    const bend = Math.abs(machine.turn) / (handling.turn * machine.evolution.stats.agility);
    this.bend += (bend - this.bend) * Math.min(1, dt * 5);
    const { manual, destination, speed } = machine;
    const going = (manual ? manual.go > 0.5 : !!destination) && speed > handling.speed * 0.35;
    // En l'air on garde ce qu'on a ; sous le sable, la chaudière étouffe.
    if (machine.air > 0.5) return;
    let flow = 1 / FILL;
    // Un filon alourdit le tambour : la pression ne passe pas une certaine hauteur.
    const top = 1 - 0.6 * Math.min(1, machine.bounty);
    this.leak = '';
    if (!going || machine.busy) [flow, this.leak] = [speed < 0.5 ? -1.6 : -1, 'arret'];
    else if (this.quiet > 0) [flow, this.leak] = [-0.7, 'combat'];
    else if (machine.drag > 0.42) [flow, this.leak] = [-0.8, 'cable'];
    else if (this.bend > SHARP) [flow, this.leak] = [-0.6, 'virage'];
    else if (this.bend > HOLD) [flow, this.leak] = [0, 'virage'];
    else if (machine.buried) flow = -0.4;
    else if (machine.steam > top) [flow, this.leak] = [Math.max(-0.35, (top - machine.steam) / dt), top < 0.8 ? 'metal' : ''];
    machine.steam = Math.min(1, Math.max(0, machine.steam + flow * dt));
  }
}

/** Branche les chaudières sur ce qui se passe dans la partie. Une seule fois. */
export function stoke(arena: Arena) {
  const spook = (id: number, loss: number) => {
    const machine = arena.fighter(id)?.machine;
    machine?.boiler.spook(machine, loss);
  };
  arena.on('hurt', ({ who, by, cause }) => {
    if (cause === 'tempete') return;
    const heavy = cause === 'obus' || cause === 'choc' || cause === 'poing';
    spook(who, heavy ? 0.5 : 0.12);
    if (by !== who) spook(by, heavy ? 0.25 : 0.08);
  });
  arena.on('spray', ({ by }) => spook(by, 0.08));
  arena.on('shell', ({ by }) => spook(by, 0.3));
  // Tenu ou tenant : la corde mange la vitesse.
  arena.on('cable', ({ by, who, phase }) => {
    if (phase !== 'hooked') return;
    spook(by, 0.12);
    spook(who, 0.12);
  });
  arena.on('reborn', ({ who }) => {
    const machine = arena.fighter(who)?.machine;
    machine?.boiler.empty(machine);
  });
}
