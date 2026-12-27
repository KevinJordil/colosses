import type { Dit, Etat } from '../abordage/fil';
import type { PieceId } from '../pieces';
import type { Hired } from '../units/kinds';

/** Une machine posée : x, z, cap. */
export type Berth = [number, number, number];
/** Ce que le vainqueur fait du vaincu. */
export type Fate = 'devorer' | 'arracher' | 'enroler';

/** Comment ça finit : une porte enfoncée, seul et la porte a tenu, ou plus de temps. */
export type End = 'porte' | 'tenu' | 'temps';

declare module '../arena' {
  /** `by` aborde, `who` est abordé, toujours les deux : le serveur ne transmet que ce qui nomme une machine de celui qui parle. */
  interface Happenings {
    /** `by` lance son câble lourd n° `n` sur `who`. Les deux points sont dans le repère de chaque caisse. */
    jet: { by: number; who: number; n: number; from: [number, number, number]; to: [number, number, number] };
    /** Ce câble lâche ; `n` à -1 : tous. Dit par celui qui est accroché, ou par le lanceur qui renonce. */
    lache: { by: number; who: number; n: number; why: 'scie' | 'sprint' | 'equipage' | 'tir' | 'loin' | 'fini' };
    /** Une balle sur ce câble. */
    cisaille: { by: number; who: number; n: number; worn: number };
    /** Trois câbles tiennent : les treuils tirent. Tout est décidé ici, une fois : où elles se posent, et jusqu'où elles roulent. */
    amarre: { by: number; who: number; /** Elle tenait encore debout. */ bold: boolean; berths: [Berth, Berth]; /** Secondes pendant lesquelles la route vers le centre est libre. */ until: number };
    /** La mêlée, entre deux joueurs : où elle en est et ce qui vient d'arriver. Dit par celui qui la tient, la page de l'abordé. */
    melee: { by: number; who: number; e: Etat; d: Dit[] };
    /** Ce que fait l'autre joueur : sa détente, ce qu'il vise, son grappin, et ses balles qui ont porté. */
    geste: { by: number; who: number; feu: 0 | 1; vise: number[] | null; g: number[]; tirs: number[][] };
    /** Une porte a cédé, ou celui qui était seul a tenu. */
    reddition: { by: number; who: number; won: boolean; why: End };
    /** Le vainqueur décide. */
    sort: { by: number; who: number; what: Fate; pieces: PieceId[]; /** Ce que ce sort vaut pour lui, de 0 à 3. */ stake: number };
    /** L'attaquant repoussé laisse une part de sa bourse à `who`, qui a tenu. Dit par l'attaquant. */
    rancon: { by: number; who: number; purse: number };
    /** Ce que le vaincu lâche vraiment. */
    prise: { by: number; who: number; crew: Hired[]; purse: number; pieces: PieceId[]; what: Fate; stake: number };
  }
}
