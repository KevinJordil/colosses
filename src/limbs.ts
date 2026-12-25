import { BRASS, CHROME, machinery, RUBBER, TOOTH, truss, tyre } from './machinery';
import { Batch, DARK, IRON, metal, placed, RUSTY, type Mat } from './parts';
import { wobble, type Rng } from './random';

/** Hauteur de la cheville au-dessus du sol. */
export const ANKLE = 2.6;

export type Bone = 'digger' | 'truss' | 'boiler' | 'stack';
export type Sole = 'claw' | 'track' | 'wheels' | 'slab';

/** Un segment de patte, de l'articulation (0) vers le bas (-length). */
export function bone(b: Batch, rng: Rng, kind: Bone, length: number, size: number, main: Mat) {
  if (kind === 'digger') {
    // Flèche de pelleteuse en caisson.
    for (const s of [-1, 1]) b.box(0.4, length * 0.98, size * 1.5, main, [s * size * 0.55, -length / 2, 0], [0, 0, s * 0.02]);
    b.box(size * 1.1, length * 0.9, size, main, [0, -length / 2, 0]);
    for (let i = 0; i < 4; i++) b.box(size * 1.35, 0.3, size * 1.6, IRON, [0, -1.6 - (i * (length - 3)) / 3, 0]);
    b.decal('stripes', size * 1.4, size * 1.4, [size * 0.55 + 0.23, -length * 0.45, 0], [0, Math.PI / 2, 0]);
    b.decal('stripes', size * 1.4, size * 1.4, [-size * 0.55 - 0.23, -length * 0.45, 0], [0, -Math.PI / 2, 0]);
  } else if (kind === 'truss') {
    truss(b, [0, 0, 0], [0, -length, 0], size * 1.35, main, 6);
    b.cyl(size * 0.3, size * 0.3, length, DARK, [0, -length / 2, 0], 'y', 10);
    for (let i = 0; i < 3; i++) b.tube([[size * 0.5, -0.6, 0.4], [size * (0.9 + i * 0.12), -length / 2, 0.6 - i * 0.5], [size * 0.5, -length + 0.5, 0]], [0.14], i ? RUBBER : BRASS, 12, 6);
  } else if (kind === 'boiler') {
    b.cyl(size * 0.8, size * 0.72, length * 0.82, main, [0, -length / 2, 0], 'y', 18);
    for (let i = 0; i < 4; i++) b.cyl(size * 0.87, size * 0.87, 0.35, RUSTY, [0, -length * (0.16 + i * 0.22), 0], 'y', 18);
    for (let i = 0; i < 3; i++) b.tube([[0, -1, size * 0.7], [size * (0.5 - i * 0.5), -length * 0.4, size], [size * (0.5 - i * 0.5), -length * 0.85, size * 0.6]], [0.17], BRASS, 12, 7);
    b.cyl(0.6, 0.6, 0.3, CHROME, [size * 0.82, -length * 0.42, 0], 'x', 14);
  } else {
    // Blocs moteur empilés, aucun aligné.
    b.box(size * 0.8, length, size * 0.8, DARK, [0, -length / 2, 0]);
    const n = Math.round(length / 2.6);
    for (let i = 0; i < n; i++) {
      const y = -((i + 0.5) * length) / n;
      b.at(placed([wobble(rng) * 0.25, y, wobble(rng) * 0.25], [0, Math.floor(rng() * 4) * 1.57 + wobble(rng) * 0.15, 0]), () => machinery(b, rng, size * 1.2, length / n - 0.2, size * 1.4));
    }
  }
}

export function sole(b: Batch, rng: Rng, kind: Sole, main: Mat) {
  b.cyl(1.7, 1.7, 4.6, IRON, [0, 0, 0], 'x', 16);
  b.cyl(1.9, 2.8, 1.5, main, [0, -0.9, 0], 'y', 16);
  if (kind === 'claw') {
    for (const toe of [-1, 0, 1]) {
      b.box(1.7, 1.3, 5.4, DARK, [toe * 2, -ANKLE + 0.75, 1], [0, toe * 0.2, 0]);
      b.box(1.8, 0.3, 3, main, [toe * 2, -ANKLE + 1.55, 1], [0.1, toe * 0.2, 0]);
      b.cyl(0.05, 0.75, 2.8, TOOTH, [toe * 2.7, -ANKLE + 0.6, 4.7], [Math.PI / 2 + 0.14, 0, -toe * 0.2], 6);
    }
    b.box(1.8, 1.2, 3, DARK, [0, -ANKLE + 0.7, -2.6]);
  } else if (kind === 'track') {
    // Train de chenilles.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) b.cyl(0.85, 0.85, 1.5, RUSTY, [s * 1.9, -ANKLE + 1, -3 + i * 1.5], 'x', 12);
      for (let i = 0; i < 12; i++) for (const y of [0.12, 1.9]) b.box(1.9, 0.26, 0.58, IRON, [s * 1.9, -ANKLE + y, -3.7 + i * 0.68]);
      for (const z of [-4.1, 4.1]) for (const y of [0.6, 1.35]) b.box(1.9, 0.58, 0.26, IRON, [s * 1.9, -ANKLE + y, z]);
      b.box(0.3, 1, 6.6, main, [s * 2.9, -ANKLE + 1.1, 0]);
    }
  } else if (kind === 'wheels') {
    for (const s of [-1, 1]) for (const z of [-2, 1.9]) tyre(b, 1.05, [s * 2, -ANKLE + 1.35, z], [0, Math.PI / 2, wobble(rng) * 0.1]);
    b.box(2.6, 0.9, 5.4, main, [0, -ANKLE + 1.5, 0]);
    b.box(5.4, 0.7, 0.7, RUSTY, [0, -ANKLE + 0.4, 3.6]);
  } else {
    b.box(6, 1.5, 7, metal('#77716a', 0.35), [0, -ANKLE + 0.75, 0.2], [0, 0.06, 0]);
    b.box(6.3, 0.4, 7.3, RUSTY, [0, -ANKLE + 1.5, 0.2], [0, 0.06, 0]);
    b.decal('13', 1.4, 1.4, [0, -ANKLE + 0.8, 3.95], [0, 0.06, 0]);
    for (let i = 0; i < 4; i++) b.beam([-2.4 + i * 1.6, -ANKLE + 0.4, 3.5], [-2.6 + i * 1.7, -ANKLE + 0.8, 5], 0.2, RUSTY);
  }
}
