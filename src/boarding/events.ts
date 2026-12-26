import type { PieceId } from '../pieces';
import type { Hired } from '../units/kinds';

/** Une machine posée : x, z, cap. */
export type Berth = [number, number, number];
/** Les deux flancs rabattus : milieu du vide, cap, longueur et profondeur d'un plancher, vide entre les deux, taille des gens. */
export interface Floor {
  at: [number, number, number];
  yaw: number;
  long: number;
  deep: number;
  gap: number;
  tall: number;
}
/** Ce que le vainqueur fait du vaincu. */
export type Fate = 'devorer' | 'arracher' | 'enroler';

declare module '../arena' {
  /** `by` aborde, `who` est abordé, toujours les deux : le serveur ne transmet que ce qui nomme une machine de celui qui parle. */
  interface Happenings {
    /** `by` lance son câble lourd n° `n` sur `who`. Les deux points sont dans le repère de chaque caisse. */
    jet: { by: number; who: number; n: number; from: [number, number, number]; to: [number, number, number] };
    /** Ce câble lâche ; `n` à -1 : tous. Dit par celui qui est accroché, ou par le lanceur qui renonce. */
    lache: { by: number; who: number; n: number; why: 'scie' | 'sprint' | 'equipage' | 'tir' | 'loin' | 'fini' };
    /** Une balle sur ce câble. */
    cisaille: { by: number; who: number; n: number; worn: number };
    /** Trois câbles tiennent : les treuils tirent. Tout est décidé ici, une fois : les places et le plancher. */
    amarre: { by: number; who: number; bold: boolean; far: boolean; berths: [Berth, Berth]; floor: Floor };
    /** Où en est le moral, attaquant puis défenseur, et l'ouverture des deux vannes. Dit par le propriétaire de la machine abordée. */
    moral: { by: number; who: number; moral: [number, number]; grip: [number, number] };
    /** Un coup de volant sur la vanne du camp `side`, donné à la main par `of` (`by` ou `who`) ; `good` : dans le rythme. */
    tour: { by: number; who: number; of: number; side: 0 | 1; much: number; good: boolean };
    /** Le camp le plus faible joue son va-tout. Dit par le propriétaire de la machine abordée. */
    carre: { by: number; who: number; side: 0 | 1 };
    /** Quelqu'un tombe pendant l'abordage ; dit par son propriétaire. */
    chute: { who: number; unit: number; captain: boolean; how: 'coup' | 'bord' };
    /** L'un des deux camps se rend. */
    reddition: { by: number; who: number; won: boolean; why: 'moral' | 'vanne' | 'temps' | 'depart' };
    /** Le vainqueur décide. */
    sort: { by: number; who: number; what: Fate; pieces: PieceId[]; /** Ce que ce sort vaut pour lui, de 0 à 3. */ stake: number };
    /** L'attaquant repoussé laisse une part de sa bourse à `who`, qui a tenu. Dit par l'attaquant. */
    rancon: { by: number; who: number; purse: number };
    /** Ce que le vaincu lâche vraiment. */
    prise: { by: number; who: number; crew: Hired[]; purse: number; pieces: PieceId[]; what: Fate; stake: number };
  }
}
