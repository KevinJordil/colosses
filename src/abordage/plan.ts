import * as THREE from 'three';

// Les cotes de la place, partagées par la règle, le décor et les gens. En mètres : un homme fait `M`.
// L'origine est au milieu du disque ; +x va vers l'ennemi, +y en haut, +z à ma droite.

export const M = 1.7;
/** Rayon du disque. */
export const DISC = 3.25 * M;
/** Où commence chaque marche, en rayon, et sa hauteur. */
export const STEPS = [3.25 * M, 3.65 * M, 4.05 * M];
export const RISE = 0.2 * M;
/** Demi-ouverture des marches, en radians, de part et d'autre de l'axe. */
export const WIDE = 0.95;
/** Le mur d'en face, et sa porte. */
export const WALL = 6.3 * M;
export const DOOR = { half: 1.75, tall: 3.5 };
/** Mes yeux, ce qu'ils regardent, et l'ouverture. */
export const EYE = new THREE.Vector3(-6.6 * M, 5.5 * M, 0);
export const LOOK = new THREE.Vector3(2.7 * M, 0, 0);
export const FOV = 55;
/** La sulfateuse d'en face : le pivot, sur son balcon. */
export const FOE_GUN = new THREE.Vector3(9.9, 5.35, 0);

/** Hauteur du sol. Rien (très bas) hors de la place : on tombe dans le sable. */
export const SAND = -4.2;
export function niveau(x: number, z: number) {
  const r = Math.hypot(x, z), side = Math.atan2(Math.abs(z), Math.abs(x));
  if (r > DISC + 0.1 && (side > WIDE + 0.06 || Math.abs(z) > 4.6 * M)) return SAND;
  let h = 0;
  for (const s of STEPS) h += RISE * THREE.MathUtils.clamp((r - s + 0.12) / 0.24, 0, 1);
  return h;
}
/** De la règle au monde : `f` va de −1 (chez moi) à 1 (chez lui), au-delà c'est la porte ; `z` de −1 à 1. */
export const sol = (f: number) => Math.min(WALL + 0.9, f * (f < 0 ? 3.3 : 5.3) * M);
export const large = (z: number, x: number) => z * (2.45 - 1.75 * THREE.MathUtils.clamp((x / M - 4.1) / 1.6, 0, 1)) * M;
export function lieu(f: number, z: number, out = new THREE.Vector3()) {
  const x = sol(f), w = large(z, x);
  return out.set(x, Math.max(niveau(x, w), -0.01), w);
}
/** Le tonneau de chaque camp : à l'écart, au bord du disque ou sur le parvis. */
export const fut = (camp: 0 | 1, cote: number, out = new THREE.Vector3()) => lieu(camp ? 0.62 : -0.55, cote * 0.95, out);
