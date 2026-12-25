import type { Fighter } from '../arena';
import type { PieceId } from '../pieces';
import { forceOf } from '../boarding/tuning';
import { POWER, type Combat } from './combat';
import { massOf } from './body';

/** Ce que chaque arme de contact ajoute par seconde, en part de la puissance d'une tourelle : elle ne sert qu'une partie du combat. */
const CLOSE: Partial<Record<PieceId, number>> = { flammes: 0.2, scie: 0.4, boule: 0.6, acide: 0.2, cracheur: 0.3 };

/**
 * Dégâts par seconde que cette machine fait vraiment, en moyenne, dans un combat ordinaire.
 * Mesuré dans des duels sans pilote (public/pronostic.js), pas calculé sur le papier : à refaire si les armes changent.
 */
export function strength(combat: Combat, f: Fighter) {
  const { evolution, machine } = f;
  const { stats, pieces } = evolution;
  const { size } = machine.plan;
  const power = POWER[size - 1];
  const guns = combat.turrets.count(f) ? combat.turrets.force(f) * 0.62 : 0;
  // Une salve toutes les douze secondes environ, dont la moitié des obus touche.
  const salvo = power * 0.62 * stats.fireRate ** 0.3 * stats.salvo;
  const siege = pieces.has('canon') ? power * 0.45 : 0;
  let near = 0;
  for (const id in CLOSE) if (pieces.has(id as PieceId)) near += CLOSE[id as PieceId]! * power * forceOf(id === 'boule' ? 'choc' : id, size);
  // Les chocs : la masse, et ce qui les renforce.
  const ram = 0.35 * massOf(machine) ** 0.85 * stats.bash;
  return guns * forceOf('balles', size) + (salvo + siege) * forceOf('obus', size) + near + ram * forceOf('choc', size);
}

/** Qui gagnerait si on se battait là, maintenant : au-dessus de 1, c'est moi. Coque restante contre puissance de feu, des deux côtés. */
export function duel(combat: Combat, me: Fighter, foe: Fighter) {
  return (Math.max(1, me.hull) * strength(combat, me)) / (Math.max(1, foe.hull) * strength(combat, foe));
}

export type Verdict = 'gagne' | 'egal' | 'perd';
export const SAID: Record<Verdict, string> = { gagne: 'Tu le bats', egal: 'À égalité', perd: 'Il te bat' };
/** On n'annonce une victoire ou une défaite que quand elle est nette. */
export const verdict = (ratio: number): Verdict => (ratio > 1.4 ? 'gagne' : ratio < 0.71 ? 'perd' : 'egal');
