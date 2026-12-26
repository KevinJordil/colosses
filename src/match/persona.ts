import type { DriveId } from '../drives';
import type { Evolution, Offer } from '../evolution';
import { PIECES } from '../pieces';
import { pathOf, shapePath, tierOf, type PathId } from '../paths';
import type { Rng } from '../random';
import type { Hand } from './means';
import type { Level } from './match';

export const LEVEL_NAMES = ['Tranquilles', 'Coriaces', 'Féroces'] as const;

/** Ce que change la difficulté : l'attention et l'audace. Jamais les règles, ni la vitesse, ni la ferraille. */
export interface Skill {
  /** Secondes entre deux réflexions. */
  think: [number, number];
  /** Secondes à regarder ses cartes. */
  card: [number, number];
  /** Part d'erreur dans ses estimations. */
  blunder: number;
  /** Chance de rester planté à regarder autour, à chaque réflexion. */
  dawdle: number;
  /** Chance de suivre une traînée au lieu de couper tout droit. */
  trail: number;
  /** Chance de penser à sprinter, sauter ou plonger. */
  space: number;
  /** Envie d'aller chercher les autres. */
  daring: number;
  /** Chance de voir le danger à temps. */
  wary: number;
}
export const SKILLS: Record<Level, Skill> = {
  0: { think: [1.6, 3.4], card: [5, 11], blunder: 0.9, dawdle: 0.09, trail: 0.55, space: 0.3, daring: 0.45, wary: 0.5 },
  1: { think: [0.9, 1.9], card: [2.5, 6], blunder: 0.45, dawdle: 0.04, trail: 0.85, space: 0.65, daring: 0.8, wary: 0.75 },
  2: { think: [0.5, 1.1], card: [1.2, 3], blunder: 0.18, dawdle: 0.012, trail: 1, space: 1, daring: 1.15, wary: 1 },
};

/** Un caractère : ce qu'il aime, et jusqu'où il ose. */
export interface Persona {
  id: 'pillard' | 'costaud' | 'prudent' | 'fouineur';
  names: string[];
  bases: DriveId[];
  /** Attaque à partir de ce rapport de force ; fuit au-dessus de l'autre. */
  attacks: number;
  flees: number;
  /** Attrait des autres machines, des épaves, et des traînées. */
  hunt: number;
  snack: number;
  crew: Hand[];
  /** Les voies qu'il suit, de la préférée à l'autre. */
  paths: readonly PathId[];
  /** Préférence pour la forme B, de 0 à 1. */
  tall: number;
}
export const PERSONAS: Persona[] = [
  { id: 'pillard', names: ['Nénette', 'Le Cric', 'Fil de Fer'], bases: ['roues', 'pattes', 'chenilles'], attacks: 0.95, flees: 1.8, hunt: 1, snack: 1, crew: ['abordeur', 'pillard', 'abordeur', 'tireur'], paths: ['bolide', 'ville'], tall: 0.7 },
  { id: 'costaud', names: ['Gros Zinc', 'Mémé Boulon', 'Dédé Enclume'], bases: ['chenilles', 'pattes', 'roues'], attacks: 0.95, flees: 2.6, hunt: 0.7, snack: 0.8, crew: ['tireur', 'tireur', 'mecano', 'abordeur'], paths: ['rempart', 'arsenal'], tall: 0.35 },
  { id: 'prudent', names: ['Tante Cambouis', 'Petit Joint', 'Lulu la Soudure'], bases: ['pattes', 'roues', 'chenilles'], attacks: 0.55, flees: 1.25, hunt: 0.25, snack: 0.9, crew: ['mecano', 'tireur', 'mecano'], paths: ['arsenal', 'ogre'], tall: 0.5 },
  { id: 'fouineur', names: ['La Brocante', 'Jo Ferraille', 'Rita Rouille'], bases: ['roues', 'chenilles', 'pattes'], attacks: 0.7, flees: 1.5, hunt: 0.45, snack: 1.7, crew: ['pillard', 'tireur', 'mecano'], paths: ['ogre', 'ville'], tall: 0.4 },
];

/** Ce que vaut une pièce de plus dans une voie : l'habitude, le palier qu'elle ouvre, et le caractère. */
const HABIT = { count: 0.5, tier: 1.4, likes: [1.6, 0.9], legend: 2 } as const;

/** Quelle carte il prend. Plus il est distrait, plus c'est au jugé. */
export function choose(e: Evolution, who: Persona, skill: Skill, rng: Rng): number {
  const value = (o: Offer) => {
    if (o.kind === 'form') return o.form === 'B' ? who.tall : 1 - who.tall;
    const path = o.kind === 'shape' ? shapePath(o.id) : pathOf(o.id);
    if (!path) return 0;
    const n = e.tally[path];
    const liked = who.paths.indexOf(path);
    return n * HABIT.count + (tierOf(n + 1) > tierOf(n) ? HABIT.tier : 0) + (HABIT.likes[liked] ?? 0) + (o.kind === 'shape' ? 0.6 : PIECES[o.id].rarity === 'legendaire' ? HABIT.legend : 0);
  };
  const scored = e.offers.map((o, i) => ({ i, v: value(o) + rng() * (0.35 + skill.blunder * 1.6) }));
  return scored.sort((a, b) => b.v - a.v)[0].i;
}

/** Qui affronter : des caractères différents, des noms jamais pris deux fois. Tiré de la graine, donc pareil partout. */
export function cast(rng: Rng, count: number, taken: string[] = []): { persona: Persona; name: string; base: DriveId }[] {
  const pool = [...PERSONAS].map((p) => ({ p, k: rng() })).sort((a, b) => a.k - b.k).map(({ p }) => p);
  const used = new Set(taken);
  // Les bases tournent aussi : jamais quatre fois la même machine en face.
  const seen: Record<DriveId, number> = { chenilles: 0, roues: 0, pattes: 0 };
  return Array.from({ length: count }, (_, i) => {
    const persona = pool[i % pool.length];
    const name = persona.names.find((n) => !used.has(n)) ?? `Machine ${i + 1}`;
    used.add(name);
    const base = [...persona.bases].sort((a, b) => seen[a] - seen[b])[0];
    seen[base]++;
    return { persona, name, base };
  });
}
export const personaOf = (name: string, id: number) => PERSONAS.find((p) => p.names.includes(name)) ?? PERSONAS[id % PERSONAS.length];
