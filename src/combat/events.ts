import type { PieceId } from '../pieces';
import type { Blow } from './ledger';

/** Ce que le combat dit aux autres joueurs, en plus de `hurt`, `down` et `reborn`. */
declare module '../arena' {
  interface Happenings {
    /** Les tourelles de `by` prennent `who` pour cible, ou plus personne (NOBODY). */
    aim: { by: number; who: number };
    /** Rafale de la mitrailleuse du siège : où elle tape. */
    spray: { by: number; to: [number, number, number] };
    /** Un train ou une tourelle lâche pour quelques secondes ; dit par son propriétaire. */
    broken: { who: number; by: number; what: string; seconds: number };
    /** Obus lourd : annoncé au sol, il tombe là, quoi qu'il arrive. Chacun regarde s'il est dessous. */
    shell: { by: number; from: [number, number, number]; to: [number, number]; warn: number; flight: number; radius: number; amount: number };
    /** Une machine en pousse une autre ; seul son propriétaire la déplace. Mètres par seconde. */
    shove: { who: number; by: number; x: number; z: number; up: number };
    /** `by` fonce : sur qui (NOBODY : dans le vide), vers où, en combien de secondes, et avec quelle pression. */
    rush: { by: number; who: number; yaw: number; time: number; p: number };
    /** Sa charge touche. `fracas` : le clic est tombé juste. Celui qui encaisse dit si elle est parée. */
    crash: { by: number; who: number; p: number; fracas: boolean };
    /** `by` a paré la charge de `who`. */
    parry: { by: number; who: number };
    /** Écran de fumée, flaque de graisse. */
    smoke: { who: number; x: number; z: number; radius: number };
    grease: { by: number; x: number; z: number };
    /**
     * Ce qu'un coup a vraiment coûté, dit par celui qui l'encaisse : `share` de sa vie, avec quoi, et ses plaques encore en place.
     * Lui seul connaît son blindage à cet instant ; les chiffres affichés viennent d'ici, jamais d'un calcul fait de loin.
     */
    felt: { who: number; by: number; blow: Blow; share: number; back: boolean; plates: number };
    /** Le blindage de `who` lâche ; dit par son propriétaire. */
    split: { who: number; by: number };
    /** `by` a `who` dans la gueule : son propriétaire vérifie qu'elle est encore ouverte. */
    /** Le harpon de `by`, quelques fois par seconde. `who` : combattant, TITAN, ou NOBODY. */
    cable: { by: number; who: number; piece: PieceId | null; phase: 'ready' | 'fly' | 'hooked' | 'back'; tension: number; torn: number; rope: number; tip: [number, number, number] };
    /** La pièce vient de s'arracher ; le propriétaire répond par `robbed` si elle y était encore. */
    rob: { by: number; who: number; piece: PieceId };
    robbed: { by: number; who: number; piece: PieceId };
    /** Le titan : sa place, dite par l'hôte. */
    titan: { panic: number };
    /** Il encaisse : pièce usée, écart de côté, ou pièce arrachée. */
    prick: { by: number; piece: PieceId; worn: number };
    lurch: { by: number; side: number; torn: boolean; x: number; z: number };
  }
}

/** Personne, et le titan : ils n'ont pas de place dans la partie. */
export const NOBODY = -1;
export const TITAN = -2;
/** Les coups qui comptent un par un : ils partent tout de suite, et ça se voit. */
export const HEAVY: ReadonlySet<string> = new Set(['choc', 'obus', 'charge', 'fracas', 'pare']);
