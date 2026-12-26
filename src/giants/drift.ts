import * as THREE from 'three';
import { loam } from '../buildings/skirt';
import { FINISH } from '../buildings/matter';
import { OVERLAY, WIND } from '../materials';
import { noise } from '../noise';
import { heightAt } from '../terrain';

const RINGS = [0, 0.3, 0.52, 0.68, 0.8, 0.9, 0.98, 1.06];
const SIDES = 30;

/**
 * Le sable poussé contre un géant. Rien que du décor : `heightAt` n'en sait rien, et tout tient dans le cercle où l'on ne roule pas.
 * Même matière que les congères des bâtiments, qui prend la couleur du sol d'ici.
 */
export function drift(x: number, z: number, reach: number, high: number, deep: number): THREE.LOD {
  const count = 1 + (RINGS.length - 1) * (SIDES + 1);
  const pos = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const [tint, kind, face] = [new Uint8Array(count * 4), new Uint8Array(count * 4), new Float32Array(count * 4)];
  const swell = (dx: number, dz: number) => {
    const d = Math.hypot(dx, dz) / reach;
    if (d >= 1.05) return 0;
    // Haut du côté du vent, avec une queue de l'autre.
    const lee = d ? (dx * WIND.x + dz * WIND.y) / (d * reach) : 0;
    const lumps = 0.6 + 0.8 * noise((x + dx) / 7 + 40, (z + dz) / 7 + 12);
    return high * (1 - (d / 1.05) ** 2) ** 1.3 * (0.78 - 0.3 * lee * d) * lumps;
  };
  const tall = (dx: number, dz: number) => heightAt(x + dx, z + dz) + swell(dx, dz);
  const base = heightAt(x, z);
  const n = new THREE.Vector3();
  let v = 0;
  RINGS.forEach((q, j) => {
    for (let i = 0; i <= (j ? SIDES : 0); i++, v++) {
      const a = (i / SIDES) * Math.PI * 2;
      const [dx, dz] = [Math.sin(a) * q * reach, Math.cos(a) * q * reach];
      const h = swell(dx, dz);
      pos.set([dx, tall(dx, dz) - base + Math.min(0.1, h * 0.6 - 0.14), dz], v * 3);
      const e = 1.2;
      n.set(tall(dx - e, dz) - tall(dx + e, dz), e * 2, tall(dx, dz - e) - tall(dx, dz + e)).normalize();
      normal.set([n.x * 127, n.y * 127, n.z * 127, 0], v * 4);
      tint.set([255, 255, 255, THREE.MathUtils.smoothstep(h, 0.08, 0.36) * 255], v * 4);
      kind.set([FINISH.sable, 128, 90, 255 * 0.45 * Math.max(0, 0.75 - q)], v * 4);
      face.set([1, 1, 2, 2], v * 4);
    }
  });
  const index: number[] = [];
  const at = (j: number, i: number) => (j ? 1 + (j - 1) * (SIDES + 1) + i : 0);
  for (let i = 0; i < SIDES; i++) index.push(0, at(1, i), at(1, i + 1));
  for (let j = 1; j < RINGS.length - 1; j++) for (let i = 0; i < SIDES; i++) index.push(at(j, i), at(j + 1, i), at(j + 1, i + 1), at(j, i), at(j + 1, i + 1), at(j, i + 1));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 4, true));
  geo.setAttribute('aStuff', new THREE.BufferAttribute(kind, 4, true));
  geo.setAttribute('aFace', new THREE.BufferAttribute(face, 4));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, loam());
  mesh.receiveShadow = true;
  mesh.layers.set(OVERLAY);
  mesh.renderOrder = -1;
  const lod = new THREE.LOD();
  lod.layers.enable(OVERLAY);
  lod.addLevel(mesh, 0);
  // Au loin, un pli de sable ne se voit plus.
  lod.addLevel(new THREE.Object3D(), 260 + reach * 8);
  lod.position.set(x, base - deep, z);
  return lod;
}
