import * as THREE from 'three';
import type { Spot } from '../units/person';
import type { Captain } from './captain';
import type { Boarding, Bout } from './session';

/** Le chemin pour gagner, toujours le même, écrit en haut de l'écran. */
export const STEPS = ['Passe chez lui', 'Va à sa vanne', 'Ouvre-la', 'Son moral tombe à zéro'] as const;

/** Ce que j'ai à faire maintenant : où j'en suis du chemin, les mots, et l'endroit à montrer. */
export interface Goal {
  /** De 1 à 4 ; 0 quand une urgence passe avant. */
  step: number;
  title: string;
  /** `[E]` dessine une touche. */
  line: string;
  spot: Spot | null;
  /** Ce qu'on écrit sur le repère. */
  sign: string;
  alarm: boolean;
}

const p = new THREE.Vector3();
/** Mètres, pour quelqu'un d'un mètre soixante-quinze : les gens grandissent avec leur machine. */
export const paces = (d: number, tall: number) => Math.max(1, Math.round((d / tall) * 1.75));

/** La seule chose à faire en ce moment, et rien d'autre. `key` : comment on appelle la touche du volant. */
export function goalOf(boarding: Boarding, captain: Captain, b: Bout, key: string): Goal {
  const { units } = boarding;
  const { me } = boarding.combat.stage.arena;
  const mine = boarding.side(b, me);
  const his = (1 - mine) as 0 | 1;
  const foe = boarding.other(b, me);
  const u = captain.body;
  const goal = (step: number, title: string, line: string, spot: Spot | null = null, sign = '', alarm = false): Goal => ({ step, title, line, spot, sign, alarm });
  if (captain.out > 0 || !u) return goal(0, 'Tu es tombé', 'Tu ressors par ta trappe dans un instant');
  const far = (s: Spot) => units.where(s, p).distanceTo(u.p);
  const abroad = u.at.host === foe.id;
  const [own, target] = [b.valves[mine], b.valves[his]];
  if (!abroad) {
    if (b.leaking[mine] || b.grip[mine] > 0.2) {
      const close = captain.valve() === mine;
      return goal(0, b.leaking[mine] ? 'Ta vanne est ouverte !' : 'On ouvre ta vanne !', close ? `Referme-la : [${key}] quand l’aiguille est dans le laiton` : b.leaking[mine] ? 'Ton moral se vide. Cours la refermer' : 'Chasse-les avant qu’elle soit grande ouverte', own, 'Ta vanne', true);
    }
    if (u.life < u.full * 0.45 && boarding.medic(me)) return goal(0, 'Tu es blessé', 'Ton mécano te soigne, près de ta vanne', own, 'Mécano');
    // Ils sont montés chez moi : les laisser derrière, c'est perdre sa vanne.
    const guests = units.all.filter((o) => o.owner === foe && o.alive && o.at.host === me.id).length;
    if (mine === 1 && guests > 0) return goal(0, 'Chasse-les de ton pont', `${guests > 1 ? `Ils sont ${guests}` : 'Il y en a un'} chez toi : ils veulent ta vanne`, own, 'Ta vanne');
    let [best, least] = [null as Spot | null, Infinity];
    for (const { a, b: end } of b.planks) {
      const [near, over] = mine ? [end, a] : [a, end];
      const d = far(near);
      // Au pied de la passerelle, on montre l'autre bout.
      if (d < least) [best, least] = [d < 2.2 * u.tall ? over : near, d];
    }
    return goal(1, STEPS[0], 'Suis le repère, et traverse la passerelle', best, 'Passerelle');
  }
  if (b.leaking[his]) return goal(4, 'Sa vanne est ouverte', 'Son moral se vide. Tiens la place : ils vont vouloir la refermer', far(target) > 4 * u.tall ? target : null, 'Sa vanne');
  if (captain.wheel?.side === his) return goal(3, 'Ouvre sa vanne', `[${key}] chaque fois que l’aiguille passe dans le laiton`);
  if (captain.valve() === his) return goal(3, 'Ouvre sa vanne', `[${key}] pour empoigner le volant`);
  return goal(2, STEPS[1], 'Suis le repère. Frappe ceux qui te barrent la route', target, 'Sa vanne');
}
