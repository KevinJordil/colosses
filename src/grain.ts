import * as THREE from 'three';
import { bake } from './baker';
import { EXTENT, GRID, SIDE } from './grid';
import { carved, detail, reliefs, wear } from './materials';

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
  texture.anisotropy = name === 'lit' ? 8 : 4;
  return bake(name, texture);
}

/** À partager avec tout ce qui se couvre de sable. `EXTENT` et `GRID` disent comment lire `uLit`. */
export const grainMaps = {
  uRipples: { value: null as THREE.Texture | null },
  uPebbles: { value: null as THREE.Texture | null },
  uLit: { value: null as THREE.Texture | null },
};
/** La roche et la croûte de sel : pente, rugosité, creux. Le sol seul les lit. */
export const crustMaps = { uRock: { value: null as THREE.Texture | null }, uSalt: { value: null as THREE.Texture | null } };
export function grind() {
  grainMaps.uRipples.value ??= finish('ripples', 1024);
  grainMaps.uPebbles.value ??= finish('pebbles', 1024);
  crustMaps.uRock.value ??= carved('rock');
  crustMaps.uSalt.value ??= carved('salt');
  if (grainMaps.uLit.value) return;
  const lit = finish('lit', SIDE);
  lit.wrapS = lit.wrapT = THREE.ClampToEdgeWrapping;
  grainMaps.uLit.value = lit;
}
/** Netteté des cartes vues de biais, au plus `most`. Se règle sur la carte graphique, sans renvoyer les cartes. */
export function slant(renderer: THREE.WebGLRenderer, most: number) {
  const gl = renderer.getContext();
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (!ext) return;
  for (const t of [detail, wear.value, reliefs.uPlate.value, reliefs.uScale.value, grainMaps.uRipples.value, grainMaps.uPebbles.value, crustMaps.uRock.value, crustMaps.uSalt.value]) {
    if (!t) continue;
    t.anisotropy = Math.min((t.userData.full ??= t.anisotropy), most);
    const sent = (renderer.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
    // Pas encore envoyée : elle partira avec le bon réglage.
    if (!sent) continue;
    renderer.state.bindTexture(gl.TEXTURE_2D, sent);
    gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, t.anisotropy);
  }
}
/** Mètres couverts par un pixel de `uLit`, et son décalage. */
export const LIT = { extent: EXTENT, grid: GRID, side: SIDE };
