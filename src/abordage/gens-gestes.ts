import * as THREE from 'three';
import type { V3 } from '../parts';
import type { Squelette } from './gens-squelette';

// Les gestes : quelques poses par arme, et des enchaînements. Une pose dit où est la main droite, où pointe le manche, de quel côté mord le fer,
// ce que fait la main gauche, et comment le corps se jette dedans. Repère de l'homme : +X sa gauche, Y depuis la semelle, +Z devant ; mètres d'un homme de 1,74 m.

/** `deux` : la main gauche tient aussi le manche. */
export type Arme = 'deux' | 'gaffe' | 'sabre' | 'hache' | 'pavois' | 'pilon' | 'ancre';
/** Main droite, manche, mordant ; `g` : la gauche, sur le manche (à tant de mètres), quelque part, ou libre. */
interface Pose { m: V3; a: V3; d: V3; g: number | V3 | null; pench?: number; tors?: number; bas?: number; large?: number }

const G: Record<Arme, Record<'garde' | 'course' | 'pare' | 'recule' | 'gagne', Pose>> = {
  deux: {
    garde: { m: [-0.1, 1.0, 0.36], a: [0.42, 0.74, 0.5], d: [0, -0.5, 0.8], g: -0.27, pench: 0.26, tors: -0.12, bas: 0.30, large: 2.2 },
    course: { m: [-0.12, 1.02, 0.32], a: [0.55, 0.74, 0.3], d: [0, -0.3, 1], g: -0.25, pench: 0.34 },
    pare: { m: [-0.27, 1.45, 0.42], a: [0.97, 0.14, 0.05], d: [0, 0.3, 1], g: 0.5, pench: -0.12, bas: 0.26, large: 2 },
    recule: { m: [-0.2, 1.05, 0.26], a: [0.6, 0.7, 0.2], d: [0, -0.2, 1], g: -0.24, pench: -0.24, bas: 0.12, large: 1.7 },
    gagne: { m: [-0.3, 1.86, 0.12], a: [0.45, 0.8, 0.2], d: [0, -0.2, 1], g: [0.34, 1.86, 0.1], pench: -0.1 },
  },
  gaffe: {
    garde: { m: [-0.21, 1.02, 0.0], a: [0.14, 0.18, 0.97], d: [0, -1, 0.1], g: 0.46, pench: 0.28, tors: -0.35, bas: 0.34, large: 2.4 },
    course: { m: [-0.22, 1.02, 0.1], a: [0.28, 0.42, 0.86], d: [0, -1, 0.3], g: 0.42, pench: 0.34, tors: -0.2 },
    pare: { m: [-0.26, 1.3, 0.36], a: [0.8, 0.56, 0.2], d: [0, -0.3, 1], g: 0.52, pench: -0.12, bas: 0.22, large: 2 },
    recule: { m: [-0.24, 1.08, -0.02], a: [0.2, 0.3, 0.9], d: [0, -1, 0.2], g: 0.42, pench: -0.24, tors: -0.3, bas: 0.12, large: 1.8 },
    gagne: { m: [-0.3, 1.84, 0.1], a: [0.1, 0.96, 0.1], d: [0, -0.2, 1], g: [0.34, 1.8, 0.1], pench: -0.1 },
  },
  sabre: {
    garde: { m: [-0.24, 1.14, 0.44], a: [0.22, 0.6, 0.76], d: [0.2, -0.7, 0.6], g: [0.36, 1.12, 0.12], pench: 0.22, tors: -0.3, bas: 0.30, large: 2.2 },
    course: { m: [-0.36, 1.32, 0.16], a: [-0.12, 0.84, 0.4], d: [0.1, -0.5, 0.8], g: null, pench: 0.36 },
    pare: { m: [-0.14, 1.46, 0.44], a: [0.82, 0.5, 0.16], d: [0, 0.4, 0.9], g: [0.34, 1.06, 0.1], pench: -0.1, tors: -0.1, bas: 0.22, large: 2 },
    recule: { m: [-0.24, 1.18, 0.34], a: [0.3, 0.7, 0.6], d: [0.2, -0.5, 0.8], g: [0.42, 1.2, 0.2], pench: -0.26, bas: 0.1, large: 1.8 },
    gagne: { m: [-0.28, 1.92, 0.14], a: [0.05, 0.98, 0.1], d: [0, -0.2, 1], g: [0.38, 1.7, 0.16], pench: -0.1 },
  },
  hache: {
    garde: { m: [-0.3, 1.18, 0.34], a: [0.02, 0.86, 0.42], d: [0.1, -0.4, 0.9], g: [0.28, 1.16, 0.32], pench: 0.26, tors: -0.25, bas: 0.32, large: 2.2 },
    course: { m: [-0.36, 1.38, 0.1], a: [-0.12, 0.9, 0.2], d: [0.1, -0.3, 1], g: null, pench: 0.36 },
    pare: { m: [-0.2, 1.42, 0.42], a: [0.8, 0.52, 0.14], d: [0, 0.3, 1], g: 0.36, pench: -0.12, bas: 0.24, large: 2 },
    recule: { m: [-0.3, 1.2, 0.28], a: [0.2, 0.8, 0.4], d: [0.1, -0.4, 0.9], g: [0.38, 1.24, 0.26], pench: -0.24, bas: 0.1, large: 1.8 },
    gagne: { m: [-0.28, 1.88, 0.14], a: [0.1, 0.96, 0.1], d: [0, -0.2, 1], g: [0.38, 1.7, 0.16], pench: -0.1 },
  },
  pavois: {
    garde: { m: [-0.34, 1.2, 0.16], a: [-0.08, 0.86, 0.36], d: [0.1, -0.4, 0.9], g: [0.15, 1.12, 0.42], pench: 0.30, tors: -0.3, bas: 0.38, large: 2.2 },
    course: { m: [-0.36, 1.26, 0.06], a: [-0.1, 0.9, 0.2], d: [0.1, -0.3, 1], g: [0.2, 1.14, 0.34], pench: 0.38 },
    pare: { m: [-0.36, 1.1, 0.0], a: [-0.1, 0.8, 0.3], d: [0.1, -0.4, 0.9], g: [0.05, 1.34, 0.48], pench: 0.06, tors: -0.35, bas: 0.32, large: 2.1 },
    recule: { m: [-0.34, 1.2, 0.1], a: [-0.1, 0.86, 0.3], d: [0.1, -0.4, 0.9], g: [0.12, 1.22, 0.42], pench: -0.18, bas: 0.16, large: 1.8 },
    gagne: { m: [-0.28, 1.88, 0.14], a: [0.1, 0.96, 0.1], d: [0, -0.2, 1], g: [0.4, 1.62, 0.2], pench: -0.1 },
  },
  pilon: {
    garde: { m: [-0.22, 0.94, 0.4], a: [0.6, 0.6, 0.4], d: [0, -0.5, 0.8], g: -0.24, pench: 0.16, bas: 0.12, large: 1.5 },
    course: { m: [-0.26, 1.0, 0.34], a: [0.66, 0.68, 0.16], d: [0, -0.3, 1], g: -0.22, pench: 0.18 },
    pare: { m: [-0.42, 1.24, 0.24], a: [-0.3, 0.8, 0.3], d: [0, -0.4, 0.9], g: [0.1, 1.2, 0.48], pench: -0.32, bas: 0.34, large: 2.1 },
    recule: { m: [-0.3, 0.92, 0.36], a: [0.5, 0.7, 0.3], d: [0, -0.3, 1], g: -0.22, pench: -0.24, bas: 0.12, large: 1.6 },
    gagne: { m: [-0.36, 1.84, 0.12], a: [0.2, 0.95, 0.1], d: [0, -0.2, 1], g: [0.46, 1.78, 0.12], pench: -0.1 },
  },
  ancre: {
    garde: { m: [-0.3, 0.98, 0.34], a: [-0.16, 0.8, 0.46], d: [0.3, -0.4, 0.8], g: -0.2, pench: 0.14, tors: -0.2, bas: 0.12, large: 1.5 },
    course: { m: [-0.34, 1.12, 0.26], a: [-0.2, 0.9, -0.15], d: [0, -0.1, 1], g: [0.36, 1.05, 0.26], pench: 0.18 },
    pare: { m: [-0.44, 1.2, 0.2], a: [-0.4, 0.8, 0.1], d: [0, -0.3, 1], g: [0.1, 1.2, 0.48], pench: -0.32, bas: 0.34, large: 2.1 },
    recule: { m: [-0.34, 0.96, 0.3], a: [-0.2, 0.86, 0.2], d: [0, -0.3, 1], g: [0.4, 1.1, 0.3], pench: -0.24, bas: 0.12, large: 1.6 },
    gagne: { m: [-0.36, 1.84, 0.12], a: [-0.1, 0.98, 0.1], d: [0, -0.2, 1], g: [0.46, 1.78, 0.12], pench: -0.1 },
  },
};
/** Un coup : l'arme se lève, passe, mord, finit sa course. `quand` : l'instant où elle mord. */
export interface Coup { cles: [duree: number, pose: Pose, elan: 'doux' | 'part' | 'file'][]; quand: number; fente: number }
const haut = (g: number): Coup => ({
  cles: [
    [0.34, { m: [-0.18, 1.6, 0.0], a: [0.12, 0.42, -0.9], d: [0, 0.9, 0.42], g, pench: -0.2, tors: -0.3, bas: 0.06, large: 1.9 }, 'doux'],
    [0.1, { m: [-0.18, 1.66, 0.0], a: [0.12, 0.34, -0.93], d: [0, 0.93, 0.34], g, pench: -0.24, tors: -0.34, bas: 0.04, large: 1.9 }, 'doux'],
    [0.075, { m: [-0.12, 1.62, 0.34], a: [0.06, 0.86, 0.5], d: [0, -0.5, 0.86], g, pench: 0.1, tors: -0.1, bas: 0.14, large: 2.2 }, 'part'],
    [0.06, { m: [-0.07, 1.08, 0.58], a: [0.03, -0.12, 0.99], d: [0, -0.99, -0.12], g, pench: 0.5, tors: 0.18, bas: 0.32, large: 2.4 }, 'file'],
    [0.12, { m: [-0.03, 0.74, 0.5], a: [0.12, -0.62, 0.77], d: [0, -0.77, -0.62], g, pench: 0.6, tors: 0.24, bas: 0.38, large: 2.4 }, 'doux'],
  ], quand: 0.56, fente: 0.3,
});
const taille: Coup = {
  cles: [
    [0.26, { m: [-0.42, 1.48, -0.04], a: [-0.4, 0.74, -0.52], d: [0.5, 0.5, 0.7], g: [0.34, 1.16, 0.3], pench: -0.06, tors: -0.62, bas: 0.1, large: 1.9 }, 'doux'],
    [0.07, { m: [-0.24, 1.42, 0.4], a: [-0.3, 0.5, 0.82], d: [0.9, -0.3, 0.3], g: [0.4, 1.12, 0.16], pench: 0.16, tors: -0.15, bas: 0.18, large: 2.2 }, 'part'],
    [0.055, { m: [0.0, 1.2, 0.6], a: [0.36, 0.04, 0.93], d: [0.88, -0.36, -0.3], g: [0.44, 1.06, 0.0], pench: 0.3, tors: 0.28, bas: 0.26, large: 2.3 }, 'file'],
    [0.12, { m: [0.2, 0.94, 0.42], a: [0.86, -0.36, 0.34], d: [0.2, -0.6, -0.7], g: [0.46, 1.0, -0.12], pench: 0.34, tors: 0.6, bas: 0.28, large: 2.3 }, 'doux'],
  ], quand: 0.38, fente: 0.3,
};
const revers: Coup = {
  cles: [
    [0.28, { m: [0.18, 1.34, 0.32], a: [0.74, 0.6, -0.24], d: [-0.4, 0.3, 0.8], g: [0.36, 1.0, 0.1], pench: 0.04, tors: 0.6, bas: 0.14, large: 1.9 }, 'doux'],
    [0.07, { m: [0.02, 1.32, 0.56], a: [0.4, 0.4, 0.8], d: [-0.9, 0.0, 0.4], g: [0.38, 1.04, 0.0], pench: 0.16, tors: 0.2, bas: 0.18, large: 2.2 }, 'part'],
    [0.055, { m: [-0.16, 1.24, 0.6], a: [-0.22, 0.05, 0.97], d: [-0.97, -0.1, -0.2], g: [0.4, 1.06, -0.1], pench: 0.26, tors: -0.15, bas: 0.24, large: 2.3 }, 'file'],
    [0.13, { m: [-0.5, 1.12, 0.26], a: [-0.9, 0.05, 0.36], d: [-0.36, -0.1, -0.9], g: [0.4, 1.1, 0.1], pench: 0.22, tors: -0.55, bas: 0.22, large: 2.2 }, 'doux'],
  ], quand: 0.4, fente: 0.25,
};
const estoc: Coup = {
  cles: [
    [0.3, { m: [-0.25, 1.1, -0.3], a: [0.1, 0.04, 0.99], d: [0, -1, 0], g: 0.46, pench: 0.0, tors: -0.6, bas: 0.2, large: 2.1 }, 'doux'],
    [0.11, { m: [-0.12, 1.2, 0.42], a: [0.04, 0.03, 1], d: [0, -1, 0], g: 0.2, pench: 0.4, tors: 0.36, bas: 0.32, large: 2.6 }, 'part'],
    [0.1, { m: [-0.1, 1.18, 0.46], a: [0.05, 0.0, 1], d: [0, -1, 0], g: 0.18, pench: 0.44, tors: 0.4, bas: 0.34, large: 2.6 }, 'doux'],
  ], quand: 0.41, fente: 0.36,
};
/** Le coup de gaffe qui fauche : la hampe tourne au-dessus. */
const fauche: Coup = {
  cles: [
    [0.34, { m: [-0.4, 1.36, 0.02], a: [-0.7, 0.42, -0.4], d: [0.6, 0, 0.8], g: 0.34, pench: -0.06, tors: -0.7, bas: 0.12, large: 2 }, 'doux'],
    [0.1, { m: [-0.2, 1.3, 0.4], a: [-0.46, 0.2, 0.86], d: [0.9, -0.1, 0.4], g: 0.36, pench: 0.16, tors: -0.2, bas: 0.2, large: 2.2 }, 'part'],
    [0.07, { m: [-0.04, 1.14, 0.44], a: [0.36, -0.02, 0.93], d: [0.93, -0.1, -0.36], g: 0.32, pench: 0.28, tors: 0.25, bas: 0.26, large: 2.3 }, 'file'],
    [0.14, { m: [0.04, 1.0, 0.36], a: [0.8, -0.2, 0.55], d: [0.5, -0.2, -0.8], g: 0.22, pench: 0.3, tors: 0.5, bas: 0.28, large: 2.3 }, 'doux'],
  ], quand: 0.5, fente: 0.2,
};
/** Le bouclier en avant, tout le poids derrière. */
const bouscule: Coup = {
  cles: [
    [0.22, { m: [-0.38, 1.14, -0.04], a: [-0.1, 0.86, 0.3], d: [0, -0.4, 0.9], g: [0.22, 1.16, 0.26], pench: 0.02, tors: 0.3, bas: 0.32, large: 2 }, 'doux'],
    [0.1, { m: [-0.4, 1.12, -0.1], a: [-0.1, 0.84, 0.3], d: [0, -0.4, 0.9], g: [0.0, 1.24, 0.6], pench: 0.42, tors: -0.55, bas: 0.24, large: 2.4 }, 'part'],
    [0.12, { m: [-0.4, 1.12, -0.06], a: [-0.1, 0.84, 0.3], d: [0, -0.4, 0.9], g: [0.02, 1.24, 0.56], pench: 0.4, tors: -0.5, bas: 0.24, large: 2.4 }, 'doux'],
  ], quand: 0.31, fente: 0.42,
};
/** Le costaud lève tout, et l'abat. */
const abat: Coup = {
  cles: [
    [0.46, { m: [-0.24, 1.56, -0.02], a: [0.1, 0.5, -0.86], d: [0, 0.86, 0.5], g: -0.24, pench: -0.26, tors: -0.3, bas: 0.02, large: 1.6 }, 'doux'],
    [0.1, { m: [-0.24, 1.62, 0.02], a: [0.1, 0.42, -0.9], d: [0, 0.9, 0.42], g: -0.24, pench: -0.3, tors: -0.34, bas: 0.0, large: 1.6 }, 'doux'],
    [0.09, { m: [-0.18, 1.5, 0.42], a: [0.06, 0.82, 0.56], d: [0, -0.56, 0.82], g: -0.24, pench: 0.16, tors: -0.1, bas: 0.16, large: 1.8 }, 'part'],
    [0.07, { m: [-0.12, 0.92, 0.56], a: [0.03, -0.36, 0.93], d: [0, -0.93, -0.36], g: -0.24, pench: 0.6, tors: 0.14, bas: 0.36, large: 2 }, 'file'],
    [0.26, { m: [-0.12, 0.84, 0.54], a: [0.03, -0.44, 0.9], d: [0, -0.9, -0.44], g: -0.24, pench: 0.64, tors: 0.16, bas: 0.4, large: 2 }, 'doux'],
  ], quand: 0.72, fente: 0.35,
};
/** Il balaie devant lui, à hauteur de poitrine. */
const balaie: Coup = {
  cles: [
    [0.48, { m: [-0.5, 1.2, -0.1], a: [-0.66, 0.4, -0.62], d: [0.6, 0, 0.8], g: [0.2, 1.1, 0.4], pench: 0.0, tors: -0.75, bas: 0.12, large: 1.8 }, 'doux'],
    [0.08, { m: [-0.52, 1.22, -0.12], a: [-0.6, 0.42, -0.66], d: [0.6, 0, 0.8], g: [0.2, 1.1, 0.4], pench: -0.02, tors: -0.8, bas: 0.12, large: 1.8 }, 'doux'],
    [0.09, { m: [-0.36, 1.08, 0.42], a: [-0.6, 0.02, 0.8], d: [0.8, -0.1, 0.6], g: [0.4, 1.1, 0.2], pench: 0.2, tors: -0.2, bas: 0.22, large: 2 }, 'part'],
    [0.07, { m: [-0.02, 0.98, 0.58], a: [0.3, -0.12, 0.94], d: [0.94, -0.1, -0.3], g: [0.5, 1.12, 0.0], pench: 0.32, tors: 0.35, bas: 0.28, large: 2 }, 'file'],
    [0.26, { m: [0.24, 1.0, 0.42], a: [0.95, 0.02, 0.2], d: [0.2, 0, -0.95], g: [0.5, 1.12, -0.1], pench: 0.24, tors: 0.75, bas: 0.24, large: 2 }, 'doux'],
  ], quand: 0.72, fente: 0.3,
};
export const COUPS: Record<Arme, Coup[]> = {
  deux: [haut(-0.26), haut(-0.26), taille2(-0.24)], gaffe: [estoc, estoc, fauche], sabre: [taille, revers, taille, haut1()], hache: [taille, haut1(), revers],
  pavois: [haut1(), bouscule, taille], pilon: [abat], ancre: [balaie, abat],
};
/** Le même, à une main : la gauche garde l'équilibre, ou le bouclier. */
function haut1(): Coup { const c = haut(0); return { ...c, cles: c.cles.map(([t, p, e]) => [t * 0.9, { ...p, m: [p.m[0] - 0.12, p.m[1], p.m[2]], g: [0.3, 1.14, 0.3] }, e]), quand: 0.5 }; }
function taille2(g: number): Coup { return { ...taille, cles: taille.cles.map(([t, p, e]) => [t * 1.3, { ...p, m: [p.m[0] * 0.8, p.m[1] - 0.06, p.m[2] * 0.95 + 0.02], g }, e]), quand: 0.5 }; }

// ------------------------------------------------------------ Celui qui joue les poses

const N = 17;
/** Une pose mise à plat : main 0, manche 3, mordant 6, main gauche 9 (à trois cotes), à quel point elle tient le manche 12, à quel point elle est prise 13, penché, tordu, plié ; l'écart des pieds est à part. */
function plat(p: Pose, out: number[]) {
  out.splice(0, N, ...p.m, ...p.a, ...p.d, ...(typeof p.g === 'number' ? [0, 0, p.g, 1, 1] : p.g ? [...p.g, 0, 1] : [0.3, 0.9, 0.1, 0, 0]), p.pench ?? 0, p.tors ?? 0, p.bas ?? 0);
  return out;
}
const [main, manche, dos, gauche, X, Z, w] = Array.from({ length: 7 }, () => new THREE.Vector3());
export class Gestes {
  private de: number[] = []; private a: number[] = []; readonly ici: number[] = [];
  private cles: Coup['cles'] = [];
  private k = 0; private t = 0; private large = 1; private etat = '';
  /** Le coup en cours, depuis combien de temps, et s'il a déjà mordu. */
  coup: Coup | null = null; age = 0; mordu = false;
  constructor(public arme: Arme) { plat(G[arme].garde, this.ici); }
  get pris() { return !!this.coup || this.etat === 'pare'; }
  /** Une attitude qu'on garde ; `en` : le temps d'y venir. */
  tenir(etat: keyof (typeof G)['deux'], en = 0.24) {
    if (this.etat === etat && !this.coup) return;
    this.etat = etat; this.coup = null;
    this.lance([[en, G[this.arme][etat], 'doux']]);
  }
  /** `saut` : il est déjà lancé, on part de l'arme levée. */
  frappe(coup: Coup, saut = false, vite = 1) {
    this.coup = coup; this.etat = 'coup'; this.age = 0; this.mordu = false;
    let cles = coup.cles.map(([t, p, e]) => [t * vite, p, e] as Coup['cles'][number]);
    if (saut) { const n = cles.findIndex(([, , e]) => e === 'part'); cles = [[0.05, cles[n - 1][1], 'doux'], ...cles.slice(n)]; this.mordu = true; }
    this.lance([...cles, [0.32, G[this.arme].garde, 'doux']]);
  }
  private lance(cles: Coup['cles']) { this.cles = cles; this.k = 0; this.t = 0; this.de = [...this.ici]; plat(cles[0][1], this.a); }
  /** Avance ; vrai à l'instant où le coup mord. */
  pas(dt: number) {
    this.t += dt; this.age += dt;
    let c = this.cles[this.k];
    while (c && this.t >= c[0]) {
      this.t -= c[0];
      this.ici.splice(0, N, ...this.a); this.large = c[1].large ?? 1;
      if (++this.k >= this.cles.length) { this.cles = []; this.k = 0; if (this.coup) this.coup = null, this.etat = 'garde'; c = undefined!; break; }
      this.de = [...this.a]; c = this.cles[this.k]; plat(c[1], this.a);
    }
    if (c) {
      const u = Math.min(1, this.t / c[0]), e = c[2] === 'doux' ? u * u * (3 - 2 * u) : c[2] === 'part' ? u * u * 0.6 + u * 0.4 : u;
      this.large += ((c[1].large ?? 1) - this.large) * Math.min(1, dt * 14);
      for (let i = 0; i < N; i++) this.ici[i] = this.de[i] + (this.a[i] - this.de[i]) * e;
      // Entre deux prises (sur le manche, ailleurs), la main gauche change de repère d'un coup : elle glisse par le squelette.
      if ((this.de[12] > 0.5) !== (this.a[12] > 0.5)) for (let i = 9; i < 13; i++) this.ici[i] = this.a[i];
    }
    const mord = !!this.coup && !this.mordu && this.age >= this.coup.quand;
    if (mord) this.mordu = true;
    return mord;
  }
  /** Donne la pose au squelette. `choc` : ce qu'il encaisse, `bouge` : un tremblement. */
  pose(g: Squelette, choc: number, bouge: number, t: number) {
    const q = this.ici, { s } = g, cy = Math.cos(g.yaw), sy = Math.sin(g.yaw);
    const monde = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x * cy + z * sy, y, -x * sy + z * cy);
    const flotte = bouge * Math.sin(t * 2.3 + s * 40);
    monde(q[0], q[1] + 0.018 * flotte - choc * 0.12, q[2] - choc * 0.16, main).multiplyScalar(s).add(g.pos);
    monde(q[3], q[4], q[5], manche).normalize();
    monde(-q[6], -q[7], -q[8], dos).addScaledVector(manche, -dos.dot(manche));
    if (dos.lengthSq() < 0.01) dos.set(0, 1, 0).addScaledVector(manche, -manche.y);
    dos.normalize();
    g.grab(1, 'arme', main, dos, manche);
    if (q[12] > 0.5) g.grab(0, 'manche', w.copy(main).addScaledVector(manche, q[11] * s), dos, manche);
    else if (q[13] > 0.5) {
      monde(q[9], q[10] - choc * 0.1 + 0.02 * flotte, q[11], gauche).multiplyScalar(s).add(g.pos);
      if (this.arme === 'pavois') { X.set(0, 1, 0); monde(0, -0.1, -1, Z); g.grab(0, 'pavois', gauche, Z, X); }
      else { monde(-0.2, 0.55, 0.8, X); monde(-0.1, -0.7, -0.5, Z); g.grab(0, 'garde', gauche, Z, X); }
    } else g.free(0);
    g.lean = q[14] - choc * 0.5 + 0.02 * flotte;
    g.twist = q[15] + choc * 0.35 * Math.sin(s * 90);
    g.crouch = Math.max(0, q[16] + choc * 0.12);
    g.stance = this.large;
  }
}
