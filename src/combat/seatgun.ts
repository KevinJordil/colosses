import * as THREE from 'three';
import { YELLOW } from '../chassis';
import { BRASS, CHROME, RUBBER } from '../machinery';
import { type Batch, DARK, IRON, placed, RUSTY } from '../parts';
import { seeded } from '../random';
import { CASTING } from '../relics';
import { Smith } from '../smith';

/** La mitrailleuse du siège : deux tubes, un gros tambour, et une bande qui pend. */
export function seatGun() {
  const draw = (seed: number, paint: (b: Batch) => void) => {
    const b = new Smith(seeded(seed), seed, 0.6);
    paint(b);
    return b.build();
  };
  const root = new THREE.Group();
  const slide = new THREE.Group();
  const nose = new THREE.Object3D();
  root.position.set(0.46, 0.06, 0.1);
  root.add(draw(81, (b) => {
    b.beam([-0.46, -0.06, 0], [0, -0.08, 0.1], 0.08, IRON);
    b.box(0.22, 0.14, 0.4, CASTING, [0, -0.08, 0.05]);
    b.cyl(0.17, 0.17, 0.2, YELLOW, [0.22, -0.02, 0.02], 'x', 18);
    b.cyl(0.05, 0.05, 0.24, BRASS, [0.22, -0.02, 0.02], 'x', 10);
    for (let i = 0; i < 6; i++) b.box(0.09, 0.025, 0.05, BRASS, [0.1, -0.14 - i * 0.05, -0.05 - i * 0.012], [0.2, 0, 0.3]);
  }), slide);
  slide.add(draw(82, (b) => {
    b.box(0.15, 0.13, 0.42, DARK, [0, 0.02, 0.1]);
    for (const s of [-1, 1]) {
      b.cyl(0.026, 0.026, 0.95, CHROME, [s * 0.045, 0.02, 0.75], 'z', 10);
      b.cyl(0.045, 0.045, 0.46, RUSTY, [s * 0.045, 0.02, 0.55], 'z', 10);
      b.cyl(0.04, 0.04, 0.09, IRON, [s * 0.045, 0.02, 1.2], 'z', 10);
      b.at(placed([s * 0.06, 0.03, -0.14], [0.3, 0, 0]), () => b.cyl(0.022, 0.022, 0.16, RUBBER, [0, 0, 0], 'y', 8));
    }
    b.box(0.012, 0.07, 0.012, YELLOW, [0, 0.12, 1.16]);
  }));
  nose.position.set(0, 0.02, 1.26);
  slide.add(nose);
  return { root, slide, nose };
}
