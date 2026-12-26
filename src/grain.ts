import * as THREE from 'three';
import { bake } from './baker';
import { EXTENT, GRID, SIDE } from './grid';

export { WAVES } from './maps';

/**
 * Les cartes du sable, calculées une fois au chargement.
 * Aucune ne sert aux règles : ce n'est que du dessin.
 */

function finish(name: 'ripples' | 'pebbles' | 'lit', side: number) {
  const texture = new THREE.DataTexture(null, side, side, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  return bake(name, texture);
}

/** À partager avec tout ce qui se couvre de sable. `EXTENT` et `GRID` disent comment lire `uLit`. */
export const grainMaps = {
  uRipples: { value: null as THREE.Texture | null },
  uPebbles: { value: null as THREE.Texture | null },
  uLit: { value: null as THREE.Texture | null },
};
export function grind() {
  grainMaps.uRipples.value ??= finish('ripples', 1024);
  grainMaps.uPebbles.value ??= finish('pebbles', 1024);
  if (grainMaps.uLit.value) return;
  const lit = finish('lit', SIDE);
  lit.wrapS = lit.wrapT = THREE.ClampToEdgeWrapping;
  grainMaps.uLit.value = lit;
}
/** Mètres couverts par un pixel de `uLit`, et son décalage. */
export const LIT = { extent: EXTENT, grid: GRID, side: SIDE };
