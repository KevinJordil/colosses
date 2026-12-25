import type { DriveId } from './drives';
import type { Family } from './evolution';
import { PIECES, type Boost, type PieceId } from './pieces';
import { SHAPES, type ShapeId } from './shapes/kinds';

/**
 * Les voies : cinq façons de gagner. Une carte appartient à une voie, jamais à une rareté.
 * S'y tenir ouvre des paliers, à deux, quatre puis six pièces ; chaque palier change la façon de jouer.
 */
export type PathId = 'rempart' | 'bolide' | 'arsenal' | 'ville' | 'ogre';

export interface Tier {
  /** Ce qu'on gagne : un titre, puis une phrase concrète. */
  name: string;
  what: string;
  boost: Partial<Boost>;
}

export interface Path {
  name: string;
  /** En trois mots, puis comment on joue, comment on gagne, et de quoi se méfier. */
  tag: string;
  plays: string;
  wins: string;
  fears: string;
  color: string;
  tiers: readonly [Tier, Tier, Tier];
}

/** Pièces et transformations d'une même voie pour ouvrir chaque palier. */
export const STEPS = [2, 4, 6] as const;

export const PATHS: Record<PathId, Path> = {
  rempart: {
    name: 'Rempart', tag: 'Encaisser, percuter', color: '#7f9bb0',
    plays: 'Une coque énorme. Tu fonces dans les autres et tu restes au contact.',
    wins: 'Colle l’ennemi et percute-le : de près, tu gagnes.',
    fears: 'Un Arsenal qui te tire dessus de loin.',
    tiers: [
      { name: 'Double tôle', what: 'Coque +15 %', boost: { hull: 0.15 } },
      { name: 'Bélier', what: 'Tes chocs font 60 % de dégâts en plus', boost: { bash: 0.6 } },
      { name: 'Inarrêtable', what: 'Coque +30 %, et plus rien ne te freine', boost: { hull: 0.3, grip: 1, shelter: 1 } },
    ],
  },
  bolide: {
    name: 'Bolide', tag: 'Aller vite, surprendre', color: '#e0803a',
    plays: 'Tu choisis quand le combat commence, et quand il s’arrête.',
    wins: 'Frappe par l’arrière, repars, reviens.',
    fears: 'Les harpons et l’abordage : à l’arrêt, tu es fragile.',
    tiers: [
      { name: 'Sous pression', what: 'Pleine vapeur 80 % plus forte', boost: { steam: 0.8 } },
      { name: 'Anguille', what: 'Dans le dos, tes coups font 80 % de dégâts en plus, et tu tournes 50 % plus vite', boost: { ambush: 0.8, agility: 0.5, speed: 0.03 } },
      { name: 'Comète', what: '3 secondes de sprint en plus, avec Espace', boost: { sprint: 3 } },
    ],
  },
  arsenal: {
    name: 'Arsenal', tag: 'Tirer fort, de loin', color: '#b8483a',
    plays: 'Des canons partout. Tu gardes tes distances et tu lâches ta salve.',
    wins: 'Reste loin, vise bien : la salve met l’autre à genoux.',
    fears: 'Un Rempart ou un Bolide qui arrive au contact.',
    tiers: [
      { name: 'Artilleurs', what: 'Tes tourelles tirent plus vite', boost: { fireRate: 0.45 } },
      { name: 'Grosse poudre', what: 'Ta salve fait 50 % de dégâts en plus', boost: { salvo: 0.5 } },
      { name: 'Mur de feu', what: 'Tes tourelles tirent encore plus vite, et 30 % plus loin', boost: { fireRate: 0.8, fireRange: 0.3 } },
    ],
  },
  ville: {
    name: 'Ville', tag: 'Un peuple à bord', color: '#5f9d86',
    plays: 'Des maisons sur ton dos, donc du monde à bord. Ton équipage se bat pour toi.',
    wins: 'Accroche l’ennemi et envahis-le.',
    fears: 'Un Bolide que tu n’attrapes jamais.',
    tiers: [
      { name: 'Hameau', what: '2 places de plus à bord', boost: { room: 2 } },
      { name: 'Milice', what: 'Tes recrues sont 30 % plus fortes, 2 places de plus', boost: { might: 0.3, room: 2 } },
      { name: 'Capitale', what: '6 places de plus, équipage 30 % moins cher', boost: { room: 6, hire: 0.3 } },
    ],
  },
  ogre: {
    name: 'Ogre', tag: 'Manger, grossir', color: '#b59a45',
    plays: 'Tu avales plus de désert que les autres, et tu grandis avant eux.',
    wins: 'Évite les bagarres du début. À la fin, tu es le plus lourd.',
    fears: 'Tout le monde, tant que tu es petit.',
    tiers: [
      { name: 'Appétit', what: 'Ferraille +7 % partout', boost: { greed: 0.07 } },
      { name: 'Grande gueule', what: 'Chaque épave rapporte 15 % de plus', boost: { loot: 0.15 } },
      { name: 'Insatiable', what: 'Ferraille +12 % partout, et ton grappin porte 40 % plus loin', boost: { greed: 0.12, reach: 0.4 } },
    ],
  },
};
export const PATH_IDS = Object.keys(PATHS) as PathId[];

/** Ce que chaque base fait bien d'origine : les deux voies conseillées pour commencer, et pourquoi. */
export const LEANS: Record<DriveId, readonly [PathId, string][]> = {
  chenilles: [['rempart', 'Tes chenilles ont la coque la plus épaisse'], ['ogre', 'Ta gueule est grande ouverte devant']],
  roues: [['bolide', 'Tes roues sont les plus rapides'], ['arsenal', 'Tu peux garder tes distances']],
  pattes: [['ville', 'Tes pattes portent haut et tournent sur place'], ['arsenal', 'De si haut, tes canons voient tout']],
};

/** Ce que donne le cœur d'un géant : sa famille dit à quelle voie il sert. */
export const HEARTS: Record<Family, readonly PathId[]> = {
  acier: ['rempart', 'arsenal'],
  moteurs: ['bolide'],
  cuivre: ['ville'],
  chimie: ['ogre'],
};

/** La voie d'une pièce ; rien pour une pièce qu'on ne propose plus, mais qu'une machine peut encore porter. */
export const pathOf = (id: PieceId): PathId | null => PIECES[id].path ?? null;
export const shapePath = (id: ShapeId): PathId => SHAPES[id].path;

export type Tally = Record<PathId, number>;
/** Combien de pièces et de transformations dans chaque voie. */
export function tally(pieces: Iterable<PieceId>, shapes: Iterable<ShapeId>): Tally {
  const n: Tally = { rempart: 0, bolide: 0, arsenal: 0, ville: 0, ogre: 0 };
  for (const id of pieces) {
    const path = pathOf(id);
    // La mitrailleuse du départ ne dit rien de personne.
    if (path && id !== 'mitrailleuse') n[path]++;
  }
  for (const id of shapes) n[shapePath(id)]++;
  return n;
}

/** Paliers ouverts, de 0 à 3. */
export const tierOf = (count: number) => STEPS.filter((s) => count >= s).length;

/** Somme d'un effet sur tous les paliers ouverts. */
export function granted(n: Tally, key: keyof Boost) {
  let sum = 0;
  for (const id of PATH_IDS) for (const { boost } of PATHS[id].tiers.slice(0, tierOf(n[id]))) sum += boost[key] ?? 0;
  return sum;
}
