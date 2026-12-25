import type { DriveId } from '../drives';
import type { Evolution, Offer } from '../evolution';
import { PIECES, type Boost, type PieceId, type Rarity } from '../pieces';
import type { Rng } from '../random';
import type { ShapeId } from '../shapes/kinds';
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
  /** Chance de penser à la touche Espace. */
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
  taste: Partial<Record<keyof Boost, number>>;
  shapes: ShapeId[];
  /** Préférence pour la forme B, de 0 à 1. */
  tall: number;
}
export const PERSONAS: Persona[] = [
  { id: 'pillard', names: ['Nénette', 'Le Cric', 'Fil de Fer'], bases: ['roues', 'pattes', 'chenilles'], attacks: 0.95, flees: 1.8, hunt: 1, snack: 1, crew: ['abordeur', 'pillard', 'abordeur', 'tireur'], taste: { speed: 2, sprint: 2.5, agility: 1.6, reach: 1.6, guns: 1.4 }, shapes: ['ciseaux', 'foreuse', 'machoires', 'voiles'], tall: 0.7 },
  { id: 'costaud', names: ['Gros Zinc', 'Mémé Boulon', 'Dédé Enclume'], bases: ['chenilles', 'pattes', 'roues'], attacks: 0.95, flees: 2.6, hunt: 0.7, snack: 0.8, crew: ['tireur', 'tireur', 'mecano', 'abordeur'], taste: { guns: 2.4, fireRate: 2, fireRange: 1.8, shelter: 2, grip: 1.6, ram: 1.5 }, shapes: ['geantes', 'machoires', 'grue', 'soufflet'], tall: 0.35 },
  { id: 'prudent', names: ['Tante Cambouis', 'Petit Joint', 'Lulu la Soudure'], bases: ['pattes', 'roues', 'chenilles'], attacks: 0.55, flees: 1.25, hunt: 0.25, snack: 0.9, crew: ['mecano', 'tireur', 'mecano'], taste: { sift: 1.6, wide: 1.5, deep: 1.5, agility: 1.3, shelter: 1.4, radar: 2 }, shapes: ['attelage', 'soufflet', 'foreuse', 'voiles'], tall: 0.5 },
  { id: 'fouineur', names: ['La Brocante', 'Jo Ferraille', 'Rita Rouille'], bases: ['roues', 'chenilles', 'pattes'], attacks: 0.7, flees: 1.5, hunt: 0.45, snack: 1.7, crew: ['pillard', 'tireur', 'mecano'], taste: { loot: 2.2, greed: 1.6, hands: 2, digest: 1.6, reel: 1.6, reach: 1.6, bite: 1.8 }, shapes: ['grue', 'geantes', 'attelage', 'machoires'], tall: 0.4 },
];

/** Ce qu'un point de chaque effet vaut pour quelqu'un sans avis. */
const WORTH: Record<keyof Boost, number> = {
  speed: 14, agility: 0.7, sprint: 0.35, wide: 3.4, deep: 2, sift: 2.4, vacuum: 0.8, reach: 1.1, reel: 0.8, digest: 0.7, hands: 1, bite: 2.2, ram: 0.6,
  radar: 0.25, guns: 0.45, fireRate: 0.6, fireRange: 0.7, shelter: 0.7, grip: 0.7, loot: 1.6, greed: 6, choices: 1.3, pups: 1.7, scouts: 0.5,
};
/** Ces pièces ne changent aucun chiffre, ou font bien plus que leur chiffre : ce qu'elles valent, et le goût qui les fait aimer. */
const KNACK: Partial<Record<PieceId, [number, keyof Boost]>> = {
  canon: [1.1, 'guns'], fumigene: [0.45, 'shelter'], scie: [0.5, 'ram'], flammes: [0.5, 'guns'], boule: [0.4, 'ram'], acide: [0.3, 'guns'], etrave: [0.5, 'ram'], coffre: [0.5, 'shelter'], wagon: [0.6, 'shelter'],
};
const SHINE: Record<Rarity, number> = { commun: 0, rare: 0.25, epique: 0.6, legendaire: 2 };

/** Quelle carte il prend. Plus il est distrait, plus c'est au jugé. */
export function choose(e: Evolution, who: Persona, skill: Skill, rng: Rng): number {
  const value = (o: Offer) => {
    if (o.kind === 'form') return o.form === 'B' ? who.tall : 1 - who.tall;
    if (o.kind === 'shape') return who.shapes.includes(o.id) ? 2 - who.shapes.indexOf(o.id) * 0.25 : 0.8;
    const { boost, rarity, double } = PIECES[o.id];
    return (Object.keys(boost) as (keyof Boost)[]).reduce((s, k) => s + boost[k]! * WORTH[k] * (who.taste[k] ?? 1), 0) + SHINE[rarity] + (double ? 2.5 : 0) + (KNACK[o.id] ? KNACK[o.id]![0] * (who.taste[KNACK[o.id]![1]] ?? 1) : 0);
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
