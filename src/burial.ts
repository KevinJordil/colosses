import * as THREE from 'three';

/** Un débris glisse sous la pression, sa butte se tasse sur place. Les deux instances
 * peuvent avoir des repères différents. On ne touche qu'à leurs matrices locales. */
export function burial(solid: THREE.InstancedBufferAttribute, slot: number, sand: THREE.InstancedBufferAttribute, pile: number, dx: number, dz: number, duration: number) {
  const start = new THREE.Matrix4().fromArray(solid.array, slot * 16);
  const mound = pile < 0 ? null : new THREE.Matrix4().fromArray(sand.array, pile * 16);
  const m = new THREE.Matrix4();
  let elapsed = 0;
  return (dt: number) => {
    elapsed += dt;
    // Le propriétaire libère les emplacements une fois le mouvement fini.
    if (elapsed >= duration) return true;
    const t = THREE.MathUtils.smootherstep(elapsed, 0, duration);
    const a = start.elements;
    m.copy(start);
    // Le morceau reste rigide, enfoncé suivant la normale locale du terrain.
    m.setPosition(a[12] + t * (dx - a[4] * 1.7), a[13] - t * a[5] * 1.7, a[14] + t * (dz - a[6] * 1.7));
    m.toArray(solid.array, slot * 16);
    solid.needsUpdate = true;
    if (mound) {
      m.copy(mound);
      for (let i = 4; i <= 6; i++) m.elements[i] *= 1 - t;
      m.toArray(sand.array, pile * 16);
      sand.needsUpdate = true;
    }
    return false;
  };
}
