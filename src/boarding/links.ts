import * as THREE from 'three';
import { packed } from '../half';
import { FAB } from '../crew/fabric';
import { Sculpt, sound, stuff } from '../crew/sculpt';
import { grit } from '../materials';
import type { V3 } from '../parts';

const FORGED = stuff('#5a5754', FAB.acier, 0.34);
/** Un maillon : du fil rond plié, soudé sur un flanc. Longueur hors tout, largeur, grosseur du fil. */
const LONG = 0.25, WIDE = 0.15, WIRE = 0.021;
const PITCH = LONG - WIRE * 2.15;

/** Une vraie chaîne le long de +Z, tendue de l'origine à `most` mètres, avec un peu de ventre. On n'en montre que ce qu'il faut. */
export class Links {
  readonly mesh: THREE.Mesh;
  private each = 1;
  private count: number;

  constructor(most: number) {
    this.count = Math.ceil(most / PITCH) + 1;
    const one = new Sculpt();
    const [l, w] = [LONG / 2 - WIRE, WIDE / 2 - WIRE];
    // Quatorze pas et six pans suffisent : il y en a soixante par chaîne.
    const loop: V3[] = [[w, 0, -l * 0.42], [w, 0, l * 0.42], [w * 0.62, 0, l * 0.87], [-w * 0.62, 0, l * 0.87], [-w, 0, l * 0.42], [-w, 0, -l * 0.42], [-w * 0.62, 0, -l * 0.87], [w * 0.62, 0, -l * 0.87]];
    one.run(loop, WIRE, FORGED, 5, 1, true, 14);
    const link = one.done();
    const geo = new THREE.BufferGeometry();
    const self = this;
    Sculpt.later(function* () {
      self.each = link.attributes.position.count;
      const m = new THREE.Matrix4(), e = new THREE.Euler(), n3 = new THREE.Matrix3(), v = new THREE.Vector3();
      for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['aSurf', 4], ['aEdge', 4]] as const) {
        const from = link.attributes[name].array as Float32Array;
        const out = new (packed(name))(from.length * self.count);
        for (let i = 0; i < self.count; i++) {
          const z = (i + 0.5) * PITCH;
          // Un sur deux en travers, jamais tout à fait d'équerre : ils pendent dans leur jeu.
          const dip = -0.2 * (1 - (2 * z / most - 1) ** 2);
          m.makeRotationFromEuler(e.set((0.8 * (2 * z / most - 1)) / most, 0, (i % 2 ? Math.PI / 2 : 0) + Math.sin(i * 2.4) * 0.22 + 0.35, 'XZY')).setPosition(0, dip, z);
          n3.getNormalMatrix(m);
          if (size === 4 || name === 'color') out.set(from, i * from.length);
          else for (let k = 0; k < from.length; k += 3) {
            v.fromArray(from, k);
            if (name === 'position') v.applyMatrix4(m);
            else v.applyMatrix3(n3).normalize();
            v.toArray(out, i * from.length + k);
          }
          // Certains maillons sont plus rouillés que d'autres ; là où ils se touchent, le métal est à nu.
          if (name === 'aSurf') for (let k = 0; k < from.length; k += 4) out[i * from.length + k + 1] = 0.12 + 0.2 * Math.abs(Math.sin(i * 7.7)) + 0.55 * Math.max(0, Math.abs(link.attributes.position.getZ(k / 4)) / l - 0.72);
        }
        geo.setAttribute(name, new THREE.BufferAttribute(out, size));
        yield;
      }
      link.dispose();
      sound(geo);
    });
    this.mesh = new THREE.Mesh(geo, grit);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** Ne montre que `long` mètres : le reste est rentré dans son trou. */
  show(long: number) {
    this.mesh.geometry.setDrawRange(0, Math.min(this.count, Math.max(0, Math.round(long / PITCH))) * this.each);
  }
}
