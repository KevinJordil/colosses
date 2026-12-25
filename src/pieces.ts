import type { DriveId } from './drives';
import type { Family } from './evolution';
import type { ShapeId } from './shapes/kinds';

/** Où une pièce cherche à se souder. `drum` : sur le tambour, avec lequel elle bouge. */
export type Zone = 'top' | 'mast' | 'side' | 'front' | 'back' | 'drum';

/** Ce qu'une pièce ajoute. Tout s'additionne. */
export interface Boost {
  /** Vitesse de pointe. La somme de toutes les pièces reste sous 0,12 : un petit bat toujours un gros. */
  speed: number;
  /** Virages et démarrages. */
  agility: number;
  /** Secondes de sprint. */
  sprint: number;
  /** Largeur de sable grattée. */
  wide: number;
  /** Part du métal profond atteinte, sous ce que tout le monde gratte. */
  deep: number;
  /** Rendement du sable. */
  sift: number;
  /** Débris avalés au-delà du tambour, en parts de sa largeur. */
  vacuum: number;
  reach: number;
  reel: number;
  digest: number;
  /** Câbles, chaînes ou bras en plus. */
  hands: number;
  bite: number;
  ram: number;
  /** 1 : loin ; 2 : tout, même en tempête. */
  radar: number;
  guns: number;
  fireRate: number;
  fireRange: number;
  /** Part de la tempête arrêtée. */
  shelter: number;
  /** Freinage évité, câble tendu ou métal dur. */
  grip: number;
  /** Ferraille en plus sur les épaves. */
  loot: number;
  /** Ferraille en plus sur tout. */
  greed: number;
  /** Cartes en plus à chaque choix. */
  choices: number;
  /** Petites forteresses qui suivent et grattent. */
  pups: number;
  /** Robots qui courent ramasser les débris. */
  scouts: number;
}

/** Le sujet d'une pièce : son dessin sur la carte. */
export type Topic = 'vitesse' | 'agilite' | 'sprint' | 'sable' | 'large' | 'profond' | 'debris' | 'grappin' | 'broyeur' | 'epave' | 'tourelle' | 'tempete' | 'ferraille' | 'carte' | 'vue' | 'ruine' | 'canon' | 'fumee' | 'scie' | 'robot' | 'forteresse' | ShapeId;

export type Rarity = 'commun' | 'rare' | 'epique' | 'legendaire';
/** Du plus courant au plus rare. */
export const RARITIES: Record<Rarity, { name: string; color: string }> = {
  commun: { name: 'Commun', color: '#e9e6de' },
  rare: { name: 'Rare', color: '#3f8cff' },
  epique: { name: 'Épique', color: '#b14cff' },
  legendaire: { name: 'Légendaire', color: '#ffae1a' },
};
export type Odds = Record<Rarity, number>;
/**
 * Les chances d'un tirage. Commun, rare et épique : pour chaque carte. Légendaire : pour le tirage entier,
 * qui n'en contient jamais deux. Jamais de légendaire avant la première croissance, et cinq fois moins une fois qu'on en a une.
 */
export function oddsOf(heart: boolean, size: number, owned: number): Odds {
  const legend = size < 2 ? 0 : (heart ? 0.05 : 0.02) / (owned ? 5 : 1);
  return heart ? { commun: 0, rare: 0.72, epique: 0.28, legendaire: legend } : { commun: 0.62, rare: 0.29, epique: 0.09, legendaire: legend };
}
export const RARITY_IDS = Object.keys(RARITIES) as Rarity[];

export interface PieceKind {
  name: string;
  rarity: Rarity;
  named?: Partial<Record<DriveId, string>>;
  families: Family[];
  zone: Zone;
  topic: Topic;
  /** Ce qu'on lit en premier : un chiffre ou un mot. */
  big: string;
  /** Ce que ce chiffre change, en quelques mots. */
  what: string;
  boost: Partial<Boost>;
  /** Ce que la pièce fait en plus à un ennemi, en trois mots. */
  fight?: string;
  /** Double tout ce que la machine fait déjà dans ce domaine. */
  double?: 'sift' | 'loot' | 'greed';
  /** Proposée seulement si cette pièce est déjà montée. */
  needs?: PieceId;
  /** Naît de deux pièces déjà montées, qui restent en place. */
  combo?: [PieceId, PieceId];
}

export type PieceId =
  | 'mitrailleuse' | 'flanc' | 'refroidisseur' | 'camion' | 'helice' | 'ancre' | 'graisse' | 'alambic' | 'fouets' | 'tamis' | 'arrosage' | 'herisson'
  | 'brasero' | 'volant' | 'longuevue' | 'affuts' | 'phare' | 'chaudiere' | 'reacteur' | 'rateau' | 'pics' | 'chalut' | 'boule' | 'cloche'
  | 'aimant' | 'treuil' | 'cheminees' | 'flammes' | 'marteau' | 'coffre' | 'etrave' | 'rafistoleurs' | 'ferrailleurs' | 'rejeton' | 'trieurs' | 'bras'
  | 'canon' | 'fumigene' | 'scie'
  | 'soufflerie' | 'tunnelier' | 'acide' | 'harpon' | 'wagon' | 'vigie' | 'bandit' | 'bidonville' | 'enseigne' | 'cracheur' | 'moissonneuse' | 'orgue'
  | 'donjon' | 'meute' | 'grandroue' | 'godets' | 'machoire' | 'avion' | 'clocher';

/** Chaque pièce n'existe qu'une fois par machine, et ne fait qu'une chose. */
export const PIECES: Record<PieceId, PieceKind> = {
  // Communes : un petit chiffre.
  mitrailleuse: { name: 'Mitrailleuse', rarity: 'commun', families: ['acier'], zone: 'top', topic: 'tourelle', big: '+1', what: 'tourelle', boost: { guns: 1 } },
  flanc: { name: 'Tourelle de flanc', rarity: 'commun', families: ['acier'], zone: 'side', topic: 'tourelle', big: '+1', what: 'tourelle', boost: { guns: 1 } },
  refroidisseur: { name: 'Citerne de refroidissement', rarity: 'commun', families: ['chimie'], zone: 'side', topic: 'tourelle', big: '+50 %', what: 'de cadence de tir', boost: { fireRate: 0.5 } },
  camion: { name: 'Moteur de camion', rarity: 'commun', families: ['moteurs'], zone: 'top', topic: 'vitesse', big: '+5 %', what: 'de vitesse', boost: { speed: 0.05 } },
  helice: { name: 'Hélice de cargo', rarity: 'commun', families: ['moteurs'], zone: 'back', topic: 'vitesse', big: '+4 %', what: 'de vitesse', boost: { speed: 0.04 } },
  ancre: { name: 'Ancre de paquebot', rarity: 'commun', families: ['acier'], zone: 'back', topic: 'agilite', big: '+40 %', what: 'd’agilité', boost: { agility: 0.4 } },
  graisse: { name: 'Citerne à graisse', rarity: 'commun', families: ['chimie', 'moteurs'], zone: 'back', topic: 'agilite', big: '+30 %', what: 'd’agilité', fight: 'fait glisser qui te suit', boost: { agility: 0.3 } },
  alambic: { name: 'Alambic à gnôle', rarity: 'commun', families: ['cuivre', 'chimie'], zone: 'side', topic: 'sprint', big: '+2 s', what: 'de sprint', boost: { sprint: 2 }, needs: 'reacteur' },
  fouets: { name: 'Fouets à chaînes', rarity: 'commun', families: ['acier'], zone: 'drum', topic: 'sable', big: '+25 %', what: 'de métal du sable', boost: { sift: 0.25 } },
  tamis: { name: 'Grand tamis', rarity: 'commun', families: ['cuivre', 'acier'], zone: 'side', topic: 'sable', big: '+25 %', what: 'de métal du sable', boost: { sift: 0.25 } },
  arrosage: { name: 'Rampe d’arrosage', rarity: 'commun', families: ['chimie'], zone: 'drum', topic: 'sable', big: '+20 %', what: 'de métal du sable', boost: { sift: 0.2 } },
  herisson: { name: 'Toit en hérisson', rarity: 'commun', families: ['acier'], zone: 'top', topic: 'epave', big: '+20 %', what: 'de ferraille par épave', fight: 'pique qui te percute', boost: { loot: 0.2 } },
  brasero: { name: 'Couronne de feu', rarity: 'commun', families: ['chimie', 'acier'], zone: 'top', topic: 'broyeur', big: '+25 %', what: 'de vitesse du broyeur', boost: { digest: 0.25 } },
  volant: { name: 'Volant d’inertie', rarity: 'commun', families: ['moteurs', 'acier'], zone: 'side', topic: 'grappin', big: '+35 %', what: 'de vitesse du grappin', boost: { reel: 0.35 } },
  longuevue: { name: 'Longue-vue de phare', rarity: 'commun', families: ['cuivre'], zone: 'mast', topic: 'vue', big: '260 m', what: 'de vue sur les épaves', boost: { radar: 1 } },
  // Rares : un gros chiffre.
  affuts: { name: 'Nid de mitrailleuses', rarity: 'rare', families: ['acier'], zone: 'top', topic: 'tourelle', big: '+2', what: 'tourelles', boost: { guns: 2 } },
  phare: { name: 'Lanterne de phare', rarity: 'rare', families: ['cuivre'], zone: 'mast', topic: 'tourelle', big: '+60 %', what: 'de portée de tir', boost: { fireRange: 0.6 } },
  chaudiere: { name: 'Chaudière de locomotive', rarity: 'rare', families: ['moteurs', 'cuivre'], zone: 'side', topic: 'agilite', big: '+70 %', what: 'd’agilité', boost: { agility: 0.7 } },
  reacteur: { name: 'Réacteur d’avion', rarity: 'rare', families: ['moteurs'], zone: 'side', topic: 'sprint', big: 'Sprint', what: 'avec la touche Espace', boost: { sprint: 2.6 } },
  rateau: { name: 'Ailes de râteau', rarity: 'rare', families: ['acier'], zone: 'drum', topic: 'large', big: '+45 %', what: 'de largeur grattée', boost: { wide: 0.45 } },
  pics: { name: 'Pics de forage', rarity: 'rare', families: ['acier'], zone: 'drum', topic: 'profond', big: '2e couche', what: 'de métal sous le sable', boost: { deep: 0.7 } },
  chalut: { name: 'Chalut à ferraille', rarity: 'rare', families: ['cuivre', 'acier'], zone: 'back', topic: 'sable', big: '+45 %', what: 'de métal du sable', boost: { sift: 0.45 } },
  boule: { name: 'Boule de démolition', rarity: 'rare', families: ['acier', 'moteurs'], zone: 'top', topic: 'debris', big: '+50 %', what: 'de portée de ramassage', fight: 'cogne de près', boost: { vacuum: 0.5 } },
  cloche: { name: 'Bourdon fêlé', rarity: 'rare', families: ['cuivre'], zone: 'top', topic: 'debris', big: '+60 %', what: 'de portée de ramassage', boost: { vacuum: 0.6 } },
  aimant: { name: 'Aimant de casse', rarity: 'rare', families: ['cuivre', 'acier'], zone: 'top', topic: 'grappin', big: '+40 %', what: 'de portée du grappin', boost: { reach: 0.4 } },
  treuil: { name: 'Treuil de mine', rarity: 'rare', families: ['moteurs', 'acier'], zone: 'top', topic: 'grappin', big: '+80 %', what: 'de vitesse du grappin', boost: { reel: 0.8 } },
  cheminees: { name: 'Forêt de cheminées', rarity: 'rare', families: ['moteurs'], zone: 'top', topic: 'broyeur', big: '+50 %', what: 'de vitesse du broyeur', boost: { digest: 0.5 } },
  flammes: { name: 'Lance-flammes', rarity: 'rare', families: ['chimie'], zone: 'front', topic: 'broyeur', big: '+60 %', what: 'de vitesse du broyeur', fight: 'brûle devant toi', boost: { digest: 0.6 } },
  marteau: { name: 'Marteau-pilon', rarity: 'rare', families: ['acier', 'moteurs'], zone: 'top', topic: 'epave', big: '+40 %', what: 'de ferraille par épave', boost: { loot: 0.4 } },
  coffre: { name: 'Portes de coffre-fort', rarity: 'rare', families: ['acier'], zone: 'side', topic: 'tempete', big: 'Tempête', what: 'te freine 2 fois moins', fight: 'coque +30 %', boost: { shelter: 0.5 } },
  etrave: { name: 'Étrave de brise-glace', rarity: 'rare', families: ['acier'], zone: 'front', topic: 'ruine', big: '+1 taille', what: 'de ruines à renverser', fight: 'éperonne deux fois plus fort', boost: { ram: 1 } },
  rafistoleurs: { name: 'Rafistoleurs', rarity: 'rare', families: ['cuivre', 'moteurs'], zone: 'top', topic: 'robot', big: '+15 %', what: 'de ferraille partout', boost: { greed: 0.15 } },
  canon: { name: 'Canon de siège', rarity: 'rare', families: ['acier'], zone: 'top', topic: 'canon', big: '1 obus', what: 'énorme toutes les 6 s', boost: {} },
  fumigene: { name: 'Pots à fumée', rarity: 'rare', families: ['chimie', 'moteurs'], zone: 'back', topic: 'fumee', big: 'Fumée', what: 'te cache dès qu’on te tire dessus', boost: {} },
  scie: { name: 'Scie à câbles', rarity: 'rare', families: ['acier', 'cuivre'], zone: 'side', topic: 'scie', big: 'Coupe', what: 'les harpons qui t’accrochent', fight: 'entaille au contact', boost: {} },
  // Épiques : un mot, et ça change la partie.
  ferrailleurs: { name: 'Ferrailleurs', rarity: 'epique', families: ['cuivre', 'moteurs'], zone: 'side', topic: 'robot', big: '3 robots', what: 'ramassent les débris', boost: { scouts: 3 } },
  rejeton: { name: 'Rejeton', rarity: 'epique', families: ['moteurs', 'acier'], zone: 'back', topic: 'forteresse', big: '+1 machine', what: 'petite, te suit et gratte', boost: { pups: 1 } },
  trieurs: { name: 'Trieurs', rarity: 'epique', families: ['cuivre', 'acier'], zone: 'top', topic: 'robot', big: '+80 %', what: 'de métal du sable', boost: { sift: 0.8 } },
  bras: { name: 'Bras fous', rarity: 'epique', families: ['moteurs', 'cuivre'], zone: 'side', topic: 'debris', big: '+100 %', what: 'de portée de ramassage', boost: { vacuum: 1 } },
  soufflerie: { name: 'Soufflerie de tunnel', rarity: 'epique', families: ['moteurs'], zone: 'top', topic: 'debris', big: '+120 %', what: 'de portée de ramassage', boost: { vacuum: 1.2 } },
  tunnelier: { name: 'Têtes de tunnelier', rarity: 'epique', families: ['moteurs', 'acier'], zone: 'drum', topic: 'sable', big: '+80 %', what: 'de métal du sable', fight: 'éperonne deux fois plus fort', boost: { sift: 0.8 } },
  acide: { name: 'Cuve d’acide', rarity: 'epique', families: ['chimie'], zone: 'back', topic: 'epave', big: '+1 taille', what: 'd’épaves à avaler', fight: 'ronge qui te suit', boost: { bite: 1 } },
  harpon: { name: 'Deuxième harpon', rarity: 'epique', families: ['acier', 'moteurs'], zone: 'top', topic: 'grappin', big: '2 épaves', what: 'tirées à la fois', boost: { hands: 1 }, named: { chenilles: 'Deuxième jeu de chaînes', pattes: 'Deuxième bras' } },
  wagon: { name: 'Toit de wagon', rarity: 'epique', families: ['acier'], zone: 'top', topic: 'tempete', big: 'Tempête', what: 'te freine 5 fois moins', fight: 'coque +48 %', boost: { shelter: 0.8 } },
  vigie: { name: 'Nid de vigie', rarity: 'epique', families: ['cuivre', 'acier'], zone: 'mast', topic: 'vue', big: 'Tout voir', what: 'même en tempête', boost: { radar: 2 } },
  bandit: { name: 'Machine à sous', rarity: 'epique', families: ['cuivre'], zone: 'side', topic: 'carte', big: '+1 carte', what: 'à chaque choix', boost: { choices: 1 } },
  bidonville: { name: 'Bidonville', rarity: 'epique', families: ['cuivre', 'acier'], zone: 'top', topic: 'ferraille', big: '+25 %', what: 'de ferraille partout', boost: { greed: 0.25 } },
  enseigne: { name: 'Enseigne de motel', rarity: 'epique', families: ['cuivre', 'chimie'], zone: 'mast', topic: 'epave', big: '+70 %', what: 'de ferraille par épave', boost: { loot: 0.7 } },
  // Combinaisons : deux pièces déjà montées en font naître une troisième, épique.
  cracheur: { name: 'Cracheur de feu', rarity: 'epique', families: ['moteurs', 'chimie'], zone: 'back', topic: 'sprint', big: 'Sprint de feu', what: 'avale tout au passage', fight: 'brûle qui te suit', boost: { sprint: 2.4 }, combo: ['reacteur', 'flammes'] },
  moissonneuse: { name: 'Moissonneuse', rarity: 'epique', families: ['acier', 'cuivre'], zone: 'drum', topic: 'sable', big: '+120 %', what: 'de métal du sable', boost: { sift: 1.2 }, combo: ['rateau', 'aimant'] },
  orgue: { name: 'Orgue à vapeur', rarity: 'epique', families: ['cuivre', 'moteurs'], zone: 'mast', topic: 'broyeur', big: '+150 %', what: 'de vitesse du broyeur', boost: { digest: 1.5 }, combo: ['chaudiere', 'cheminees'] },
  donjon: { name: 'Donjon', rarity: 'epique', families: ['acier'], zone: 'mast', topic: 'tourelle', big: '+4', what: 'tourelles', boost: { guns: 4 }, combo: ['coffre', 'wagon'] },
  // Légendaires : un effet énorme, compris en un mot, et on les voit de l'autre bout du désert.
  meute: { name: 'Meute', rarity: 'legendaire', families: ['moteurs', 'acier'], zone: 'back', topic: 'forteresse', big: '+3 machines', what: 'petites, te suivent et grattent', boost: { pups: 3 } },
  grandroue: { name: 'Grande roue de foire', rarity: 'legendaire', families: ['cuivre', 'moteurs'], zone: 'mast', topic: 'ferraille', big: '×2', what: 'ferraille partout', boost: {}, double: 'greed' },
  godets: { name: 'Roue à godets', rarity: 'legendaire', families: ['acier', 'moteurs'], zone: 'drum', topic: 'sable', big: '×2', what: 'métal du sable', boost: {}, double: 'sift' },
  machoire: { name: 'Gueule de pelle géante', rarity: 'legendaire', families: ['acier', 'chimie'], zone: 'front', topic: 'epave', big: '×2', what: 'ferraille par épave', fight: 'éperonne deux fois plus fort', boost: {}, double: 'loot' },
  avion: { name: 'Demi-avion de ligne', rarity: 'legendaire', families: ['moteurs'], zone: 'top', topic: 'sprint', big: 'Sprint', what: 'sans fin', boost: { sprint: 600 } },
  clocher: { name: 'Clocher volé', rarity: 'legendaire', families: ['cuivre', 'acier'], zone: 'mast', topic: 'tempete', big: 'Rien', what: 'ne te freine plus', fight: 'coque +60 %', boost: { shelter: 1, grip: 1 } },
};

export const PIECE_IDS = Object.keys(PIECES) as PieceId[];
export const pieceName = (id: PieceId, base: DriveId) => PIECES[id].named?.[base] ?? PIECES[id].name;

/** Ce qu'une pièce change, en chiffres comparables. « Double » vaut un doublement ; la coque se lit dans sa phrase. */
function worth(id: PieceId): Record<string, number> {
  const { boost, double, fight = '' } = PIECES[id];
  const [, hull] = /^coque \+(\d+)/.exec(fight) ?? [];
  const all: Record<string, number> = { ...boost };
  if (double) all[double] = (all[double] ?? 0) + 1;
  if (hull) all.hull = Number(hull);
  else if (fight) all[fight] = 1;
  return all;
}

/** Vrai si `a` ne fait rien que `b` ne fasse au moins aussi bien : les montrer ensemble, ce n'est pas un choix. */
export function eclipsed(a: PieceId, b: PieceId) {
  const [mine, other] = [Object.entries(worth(a)), worth(b)];
  // Un canon ou des pots à fumée ne se comparent à rien.
  return mine.length > 0 && mine.every(([key, n]) => (other[key] ?? 0) >= n);
}

/** Somme d'un effet sur toutes les pièces montées. */
export function total(ids: Iterable<PieceId>, key: keyof Boost) {
  let sum = 0;
  for (const id of ids) sum += PIECES[id].boost[key] ?? 0;
  return sum;
}
