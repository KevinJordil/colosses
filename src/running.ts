import * as THREE from 'three';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from './machinery';
import { Batch, DARK, IRON, matte, metal, placed, riveted, RUSTY, type Mat, type V3 } from './parts';
import { wobble, type Rng } from './random';
import { BURNT, CASTING, CREAM, LAGGING, MINIUM, STEEL, TAR, ZINC } from './relics';

// Ce qui touche le sol. Aucune roue, aucune jambe ne vient de la même machine.

/** Roue de batteuse, pneu d'engin de mine, rouleau de chaussée, roue de locomotive. */
export type WheelLook = 'batteuse' | 'pneu' | 'rouleau' | 'locomotive';

/** Une couronne d'axe X. */
function hoop(b: Batch, outer: number, inner: number, thick: number, mat: Mat, x = 0, sides = 40) {
  b.at(placed([x, 0, 0], [0, 0, Math.PI / 2]), () => {
    b.band(outer, outer, thick, mat, [0, 0, 0], 'y', sides);
    b.band(inner, inner, thick, mat, [0, 0, 0], 'y', sides, true);
    for (const s of [-1, 1]) b.band(s > 0 ? inner : outer, s > 0 ? outer : inner, 1e-3, mat, [0, (s * thick) / 2, 0], 'y', sides);
  });
}

const around = (n: number, draw: (a: number, i: number) => void) => {
  for (let i = 0; i < n; i++) draw((i / n) * Math.PI * 2, i);
};

/** Dessine ce qui tourne ; rayon r, largeur w, axe X, `s` : le côté extérieur. */
export function wheel(b: Batch, rng: Rng, look: WheelLook, r: number, w: number, s: number) {
  if (look === 'batteuse') {
    // Jante de tôle, rayons croisés, barrettes en chevrons.
    hoop(b, r * 0.955, r * 0.9, w, riveted(CASTING, 0), 0, 48);
    for (const k of [-1, 1]) hoop(b, r * 0.97, r * 0.86, w * 0.07, IRON, k * w * 0.47, 48);
    around(26, (a, i) => b.at(placed([0, Math.cos(a) * r * 0.965, Math.sin(a) * r * 0.965], [a, 0, 0]), () => b.box(w * 0.58, r * 0.07, r * 0.055, i % 5 ? STEEL : RUSTY, [(i % 2 ? 1 : -1) * w * 0.22, 0, 0], [0, i % 2 ? 0.55 : -0.55, 0])));
    around(20, (a, i) => {
      const k = i % 2 ? 1 : -1;
      b.beam([k * w * 0.34, Math.cos(a) * r * 0.14, Math.sin(a) * r * 0.14], [k * w * 0.16, Math.cos(a + 0.22) * r * 0.92, Math.sin(a + 0.22) * r * 0.92], r * 0.022, i % 7 ? CASTING : MINIUM, true);
    });
    b.cyl(r * 0.17, r * 0.17, w * 0.95, CASTING, [0, 0, 0], 'x', 20);
    for (const k of [-1, 1]) b.cyl(r * 0.21, r * 0.21, w * 0.1, IRON, [k * w * 0.36, 0, 0], 'x', 20);
    b.cyl(r * 0.07, r * 0.1, w * 0.3, BRASS, [s * w * 0.6, 0, 0], [0, 0, (-s * Math.PI) / 2], 14);
  } else if (look === 'pneu') {
    b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => {
      const half = w * 0.5;
      b.lathe([[r * 0.56, -half * 0.72], [r * 0.7, -half * 0.98], [r * 0.86, -half], [r * 0.945, -half * 0.74], [r * 0.955, 0], [r * 0.945, half * 0.74], [r * 0.86, half], [r * 0.7, half * 0.98], [r * 0.56, half * 0.72]], RUBBER, [0, 0, 0], [0, 0, 0], 40);
    });
    around(18, (a) => {
      for (const k of [-1, 1]) {
        const t = a + (k > 0 ? 0.17 : 0);
        b.at(placed([k * w * 0.25, Math.cos(t) * r * 0.955, Math.sin(t) * r * 0.955], [t, 0, 0]), () => b.box(w * 0.5, r * 0.09, r * 0.12, matte('#1b1a19'), [0, 0, 0], [0, k * 0.42, 0]));
      }
    });
    for (const k of [-1, 1]) {
      b.at(placed([0, 0, 0], [0, 0, (-k * Math.PI) / 2]), () => b.lathe([[r * 0.58, w * 0.4], [r * 0.52, w * 0.4], [r * 0.46, w * 0.22], [r * 0.2, w * 0.26], [r * 0.18, w * 0.46], [0, w * 0.48]], k === s ? CREAM : RUSTY, [0, 0, 0], [0, 0, 0], 24));
      around(10, (a) => b.cyl(r * 0.028, r * 0.028, w * 0.1, STEEL, [k * w * 0.27, Math.cos(a) * r * 0.33, Math.sin(a) * r * 0.33], 'x', 6));
    }
  } else if (look === 'rouleau') {
    // Un cylindre de rouleau compresseur, regarni de barrettes soudées.
    b.cyl(r * 0.95, r * 0.95, w, riveted(TAR, -r * 0.16), [0, 0, 0], 'x', 40);
    around(15, (a, i) => b.box(w * 0.94, r * 0.075, r * 0.06, i % 4 ? STEEL : RUSTY, [0, Math.cos(a) * r * 0.965, Math.sin(a) * r * 0.965], [a, 0, 0]));
    for (const k of [-1, 1]) {
      hoop(b, r * 0.97, r * 0.8, w * 0.06, CASTING, k * w * 0.5);
      around(5, (a) => b.cyl(r * 0.15, r * 0.15, 0.04, matte('#0b0b0c'), [k * w * 0.502, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5], 'x', 16));
      b.cyl(r * 0.24, r * 0.3, w * 0.1, BRASS, [k * w * 0.53, 0, 0], [0, 0, (-k * Math.PI) / 2], 18);
    }
  } else {
    // Roue motrice : boudin, rayons moulés, contrepoids en croissant, maneton.
    hoop(b, r * 0.97, r * 0.8, w * 0.72, STEEL, 0, 44);
    hoop(b, r, r * 0.84, w * 0.14, CASTING, -s * w * 0.4, 44);
    around(18, (a) => b.box(w * 0.4, r * 0.06, r * 0.075, CASTING, [0, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [a, 0, 0]));
    around(13, (a) => b.beam([0, Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16], [0, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82], r * 0.06, MINIUM));
    for (let i = -3; i <= 3; i++) b.box(w * 0.5, r * 0.3, r * 0.2, MINIUM, [0, Math.cos(i * 0.2) * r * 0.68, Math.sin(i * 0.2) * r * 0.68], [i * 0.2, 0, 0]);
    b.cyl(r * 0.2, r * 0.2, w * 0.8, CASTING, [0, 0, 0], 'x', 20);
    b.cyl(r * 0.09, r * 0.09, w * 0.6, STEEL, [s * w * 0.4, -r * 0.34, 0], 'x', 12);
    b.cyl(r * 0.12, r * 0.12, w * 0.14, BRASS, [s * w * 0.62, -r * 0.34, 0], 'x', 14);
    b.cyl(r * 0.1, r * 0.12, w * 0.2, BRASS, [s * w * 0.45, 0, 0], [0, 0, (-s * Math.PI) / 2], 14);
  }
  if (rng() < 0.5) b.box(w * 0.05, r * 0.2, r * 0.13, ZINC, [s * w * 0.51, r * 0.5, 0]);
}

/** Fourche, moyeu et paquet de lames : ce qui ne tourne pas. */
export function fork(b: Batch, r: number, w: number, s: number) {
  const x = -s * w * 0.66;
  b.box(w * 0.13, r * 1.05, r * 0.26, riveted(CASTING, -r * 0.1), [x, r * 1.36, 0], [0.04, 0, 0]);
  b.cyl(r * 0.27, r * 0.27, w * 0.2, IRON, [x, r, 0], 'x', 20);
  b.cyl(r * 0.1, r * 0.1, w * 1.3, STEEL, [0, r, 0], 'x', 12);
  for (let i = 0; i < 5; i++) for (const k of [-1, 1]) b.box(w * 0.16, r * 0.045, r * (0.62 - i * 0.1), i % 2 ? STEEL : IRON, [x, r * (1.86 + i * 0.047), k * r * (0.3 - i * 0.05)], [k * 0.13, 0, 0]);
  b.cyl(r * 0.075, r * 0.075, w * 0.34, BRASS, [x, r * 1.98, 0], 'x', 12);
}

// --- Jambes -----------------------------------------------------------------------

export type LegLook = 'colonne' | 'conduit' | 'ressort' | 'vis' | 'rails' | 'bielle';
export type FootLook = 'cloche' | 'tampon' | 'lingots' | 'herse';

/** Un segment de jambe, de l'articulation (0) vers le bas (-length). */
export function strut(b: Batch, rng: Rng, look: LegLook, length: number, size: number) {
  const mid = -length / 2;
  if (look === 'colonne') {
    // Colonne de fonte cannelée, comme sous un viaduc.
    b.cyl(size * 0.62, size * 0.74, length * 0.92, CASTING, [0, mid, 0], 'y', 20);
    around(10, (a) => b.box(size * 0.13, length * 0.6, size * 0.13, CASTING, [Math.sin(a) * size * 0.7, mid, Math.cos(a) * size * 0.7], [0, a, 0]));
    for (const y of [0.13, 0.17, 0.83, 0.87]) b.cyl(size * 0.98, size * 0.98, 0.42, riveted(IRON, -0.55), [0, -length * y, 0], 'y', 20);
    b.band(size * 0.78, size * 0.78, length * 0.12, MINIUM, [0, mid, 0], 'y', 20);
  } else if (look === 'conduit') {
    b.band(size * 0.78, size * 0.7, length * 0.86, riveted(TAR, 2.4), [0, mid, 0], 'y', 20);
    for (const y of [0.08, 0.5, 0.92]) b.cyl(size * 0.95, size * 0.95, 0.4, riveted(CASTING, -0.6), [0, -length * y, 0], 'y', 20);
    b.tube([[size * 0.4, -1, size * 0.7], [size * 0.55, mid * 0.8, size], [size * 0.2, mid * 1.4, size * 1.05], [size * 0.4, -length + 1, size * 0.6]], [0.24], BRASS, 14, 8);
    b.cyl(0.8, 0.8, 0.34, CREAM, [size * 0.8, mid * 0.7, 0], 'x', 16);
  } else if (look === 'ressort') {
    // Ressort de wagon autour d'une tige : il encaisse, ou il fait semblant.
    b.cyl(size * 0.3, size * 0.3, length, CHROME, [0, mid, 0], 'y', 14);
    const turns = 6;
    const coil = Array.from({ length: turns * 6 + 1 }, (_, i): V3 => {
      const t = i / (turns * 6);
      const a = t * turns * Math.PI * 2;
      return [Math.sin(a) * size * 0.78, -length * (0.16 + 0.68 * t), Math.cos(a) * size * 0.78];
    });
    b.tube(coil, [size * 0.17], BURNT, turns * 12, 7);
    for (const y of [0.1, 0.9]) b.cyl(size * 1.05, size * 0.9, length * 0.1, CASTING, [0, -length * y, 0], 'y', 20);
  } else if (look === 'vis') {
    // Vis de vérin géante et son écrou.
    b.cyl(size * 0.46, size * 0.46, length, STEEL, [0, mid, 0], 'y', 16);
    for (let i = 0; i < 20; i++) b.cyl(size * 0.46, size * 0.6, length * 0.022, STEEL, [0, -length * (0.1 + (i / 20) * 0.84), 0], [0.06, 0, 0], 16);
    b.cyl(size * 0.95, size * 0.95, length * 0.17, BRASS, [0, -length * 0.42, 0], 'y', 6);
    for (const s of [-1, 1]) b.beam([s * size * 0.8, -length * 0.42, 0], [s * size * 2, -length * 0.44, 0], 0.4, IRON, true);
  } else if (look === 'rails') {
    // Rails de chemin de fer ficelés ensemble.
    for (const [x, z] of [[-1, -1], [1, -1], [0, 0.9], [0.1, -0.1]]) {
      const lean = wobble(rng) * 0.03;
      b.box(0.24, length, 0.75, RUSTY, [x * size * 0.4, mid, z * size * 0.42], [0, 0, lean]);
      for (const k of [-1, 1]) b.box(0.8, length * 1.01, 0.22, k > 0 ? STEEL : RUSTY, [x * size * 0.4, mid, z * size * 0.42 + k * 0.42], [0, 0, lean]);
    }
    for (const y of [0.14, 0.36, 0.62, 0.88]) b.box(size * 1.5, 0.62, size * 1.45, riveted(CASTING, -0.6), [0, -length * y, 0], [0, 0, wobble(rng) * 0.08]);
  } else {
    // Bielle de paquebot.
    b.box(size * 0.4, length * 0.84, size * 0.86, STEEL, [0, mid, 0]);
    for (const k of [-1, 1]) b.box(size * 0.62, length * 0.8, size * 0.16, STEEL, [0, mid, k * size * 0.42]);
    for (const y of [0.06, 0.94]) {
      b.cyl(size * 0.95, size * 0.95, size * 0.85, LAGGING, [0, -length * y, 0], 'x', 22);
      b.cyl(size * 0.6, size * 0.6, size * 1.05, BRASS, [0, -length * y, 0], 'x', 18);
      for (const k of [-1, 1]) b.cyl(0.3, 0.3, size * 1.5, IRON, [0, -length * y, k * size * 0.8], 'y', 6);
    }
  }
}

/** Le pied ; la cheville est en 0, le sol en -ankle. */
export function foot(b: Batch, rng: Rng, look: FootLook, ankle: number) {
  b.cyl(1.55, 1.55, 4.2, IRON, [0, 0, 0], 'x', 18);
  b.cyl(0.8, 0.8, 5, BRASS, [0, 0, 0], 'x', 14);
  if (look === 'cloche') {
    // Une cloche fendue, posée comme un sabot.
    b.lathe([[0, -ankle], [3.7, -ankle], [3.5, -2.35], [2.4, -2], [1.75, -1.4], [1.5, -0.7], [1.1, -0.4]], BRASS, [0, 0, 0], [0, 0, 0], 26);
    b.add(new THREE.TorusGeometry(3.45, 0.2, 6, 28), CASTING, [0, -2.2, 0], [Math.PI / 2, 0, 0]);
  } else if (look === 'tampon') {
    b.cyl(1.2, 1.5, 1.2, CASTING, [0, -1, 0], 'y', 18);
    b.lathe([[3.6, -ankle], [3.7, -ankle + 0.3], [3.1, -ankle + 0.62], [1.2, -ankle + 0.8]], STEEL, [0, 0, 0], [0, 0, 0], 26);
    around(8, (a) => b.cyl(0.22, 0.22, 0.4, IRON, [Math.sin(a) * 2.7, -ankle + 0.75, Math.cos(a) * 2.7], 'y', 6));
  } else if (look === 'lingots') {
    // Gueuses de fonte empilées.
    for (let i = 0; i < 3; i++) b.box(2.1, 1, 6.2, i === 1 ? RUSTY : CASTING, [(i - 1) * 2.15, -ankle + 0.5, wobble(rng) * 0.5], [0, wobble(rng) * 0.06, 0]);
    for (let i = 0; i < 2; i++) b.box(5, 0.8, 1.9, CASTING, [wobble(rng) * 0.3, -ankle + 1.4, (i - 0.5) * 2.3], [0, wobble(rng) * 0.1, 0]);
    b.box(0.3, 2, 6.4, STEEL, [-1.1, -ankle + 1, 0]);
  } else {
    b.cyl(1.4, 3.1, 1.3, ZINC, [0, -1.2, 0], 'y', 8);
    b.cyl(3.4, 3.4, 0.36, riveted(CASTING, -0.7), [0, -ankle + 0.6, 0], 'y', 8);
    around(9, (a) => b.cyl(0.36, 0.05, 1, TOOTH, [Math.sin(a) * 2.9, -ankle + 0.3, Math.cos(a) * 2.9], [Math.cos(a) * -0.3, 0, Math.sin(a) * 0.3], 6));
  }
}

/** Moyeu de hanche ou de genou, d'axe Z. */
export function joint(b: Batch, r: number, w: number, mat: Mat) {
  b.cyl(r, r, w, riveted(mat, -0.7), [0, 0, 0], 'z', 24);
  b.cyl(r * 0.62, r * 0.62, w * 1.16, DARK, [0, 0, 0], 'z', 18);
  b.at(placed([0, 0, 0], [0, Math.PI / 2, 0]), () => gear(b, r * 1.02, w * 0.2, 18, metal('#6b6358', 0.6, 'bare')));
  b.cyl(r * 0.36, r * 0.36, w * 1.34, BRASS, [0, 0, 0], 'z', 14);
}
