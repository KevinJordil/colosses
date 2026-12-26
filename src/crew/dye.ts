import * as THREE from 'three';

/** La couleur du bord, passée par le soleil : `grey` lui ôte de sa vivacité, `dim` l'assombrit. Aucune toile n'est restée neuve. */
export function faded(team: string, grey = 0.12, dim = 0.5) {
  const c = new THREE.Color(team), l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15;
  return `#${c.lerp(new THREE.Color(l, l, l), grey).multiplyScalar(dim).getHexString()}`;
}
