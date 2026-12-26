import type { Fighter } from './arena';
import type { PathId } from './paths';
import type { PieceId } from './pieces';

/*
 * Ce qui aide celui qui est derrière. Trois idées, et rien pour celui qui mène :
 * il regrandit plus vite, une de ses cartes sert contre celui qui le domine, et il a un peu plus de chance aux légendaires.
 * Son poids, lui, ne reçoit aucun cadeau : au classement, une mort reste une mort.
 */
export const REVANCHE = {
  /** Après une destruction, la ferraille compte tant de fois pour grandir, jusqu'à cette part de ce qu'on avait. */
  back: 4,
  whole: 0.9,
  /** Loin derrière, même sans être mort : tant de fois, jusqu'à cette part du poids du premier. */
  behind: 2,
  near: 0.6,
  /** On est dominé quand l'autre est plus grand, ou plus lourd de tant. */
  heavier: 1.35,
  /** Chances de légendaire multipliées par ça tant qu'on est dominé. */
  luck: 3,
};

/** Celui qui me domine : son nom, sa voie, et ce qu'il pèse. */
export interface Bully {
  name: string;
  path: PathId | null;
  weight: number;
}

/** Le plus lourd des autres, s'il me domine. Rien pour celui qui mène, ni au tout début, quand personne ne pèse. */
export function bullyOf(me: Fighter, all: readonly Fighter[]): Bully | null {
  let top: Fighter | null = null;
  for (const f of all) if (f !== me && f.weight > (top?.weight ?? 40)) top = f;
  if (!top || top.weight <= me.weight) return null;
  if (top.evolution.size <= me.evolution.size && top.weight < me.weight * REVANCHE.heavier) return null;
  const [main] = top.evolution.leaning;
  return { name: top.name, path: top.evolution.tally[main] ? main : null, weight: top.weight };
}

/** « Contre … de Bertille » : la voie, comme on la dit. */
export const OF: Record<PathId, string> = { rempart: 'le Rempart de', bolide: 'le Bolide de', arsenal: 'l’Arsenal de', ville: 'la Ville de', ogre: 'l’Ogre de' };

/** Ce qui sert contre chaque voie, et pourquoi, en quelques mots. */
export const COUNTERS: Record<PathId, Partial<Record<PieceId, string>>> = {
  rempart: {
    canon: 'il vient droit sur toi, l’obus le prend en plein',
    phare: 'tu le frappes avant qu’il arrive au contact',
    graisse: 'il glisse au lieu de te percuter',
    camion: 'il ne te rattrape plus',
    herisson: 'il se blesse en te percutant',
  },
  bolide: {
    phare: 'tu le touches encore quand il s’éloigne',
    affuts: 'tes tourelles tirent aussi derrière toi',
    chaudiere: 'tu te tournes avant qu’il soit dans ton dos',
    graisse: 'il glisse en te suivant',
    rafistoleurs: 'ses petits coups se réparent tout de suite',
  },
  arsenal: {
    fumigene: 'ses tourelles te perdent de vue',
    coffre: 'tu tiens assez longtemps pour arriver sur lui',
    reacteur: 'tu arrives sur lui avant sa salve suivante',
    camion: 'tu arrives plus vite au contact',
    etrave: 'au contact, c’est toi le plus fort',
  },
  ville: {
    scie: 'elle coupe ses câbles',
    reacteur: 'un sprint casse ses câbles',
    cloche: 'ton équipage tient tête au sien',
    bidonville: 'tu peux avoir autant de monde qu’elle',
  },
  ogre: {
    canon: 'une grosse cible évite mal tes obus',
    phare: 'tu tires de plus loin que lui',
    volant: 'il évite mal tes salves, tires-en plus',
    chaudiere: 'tu passes dans son dos avant qu’il se tourne',
    scie: 'elle coupe son grand grappin',
  },
};
