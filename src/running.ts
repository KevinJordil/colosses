import * as THREE from 'three';
import { BRASS, CHROME, RUBBER, TOOTH } from './machinery';
import { Batch, IRON, matte, placed, riveted, RUSTY, type Mat, type V3 } from './parts';
import { socket } from './legs';
import { wobble, type Rng } from './random';
import { BURNT, CASTING, CREAM, LAGGING, MINIUM, nut, STEEL, TAR, ZINC } from './relics';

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
  b.turning = true;
  if (look === 'batteuse') {
    // Jante de tôle, rayons croisés, barrettes en chevrons.
    hoop(b, r * 0.955, r * 0.9, w, riveted(CASTING, 0), 0, 48);
    for (const k of [-1, 1]) hoop(b, r * 0.97, r * 0.86, w * 0.07, IRON, k * w * 0.47, 48);
    around(26, (a, i) => b.at(placed([0, Math.cos(a) * r * 0.965, Math.sin(a) * r * 0.965], [a, 0, 0]), () => b.at(placed([(i % 2 ? 1 : -1) * w * 0.22, 0, 0], [0, i % 2 ? 0.55 : -0.55, 0]), () => {
      // Des cornières rivées : une aile à plat sur la jante, l'autre qui mord.
      const mat = i % 5 ? RUSTY : CASTING;
      b.box(w * 0.58, r * 0.012, r * 0.075, riveted(mat, r * 0.05), [0, -r * 0.004, r * 0.03]);
      b.wedge(w * 0.58, r * 0.075, r * 0.018, 0.96, 0.6, STEEL, [0, r * 0.022, 0]);
    })));
    around(20, (a, i) => {
      const k = i % 2 ? 1 : -1;
      b.beam([k * w * 0.34, Math.cos(a) * r * 0.14, Math.sin(a) * r * 0.14], [k * w * 0.16, Math.cos(a + 0.22) * r * 0.92, Math.sin(a + 0.22) * r * 0.92], r * 0.022, i % 7 ? CASTING : MINIUM, true);
    });
    // Le bandage est fait de quatre tôles cintrées : un couvre-joint et ses rivets à chaque raccord, et le pied de chaque rai rivé dedans.
    b.trim((b) => {
      around(4, (a) => b.at(placed([0, Math.cos(a + 0.12) * r * 0.957, Math.sin(a + 0.12) * r * 0.957], [a + 0.12, 0, 0]), () => {
        b.box(w * 0.82, r * 0.014, r * 0.12, RUSTY, [0, 0, 0]);
        for (const z of [-1, 1]) for (let i = 0; i < 6; i++) b.stud(r * 0.009, STEEL, [(i / 5 - 0.5) * w * 0.7, r * 0.007, z * r * 0.04]);
      }));
      for (const k of [-1, 1]) around(30, (a) => b.at(placed([k * w * 0.505, Math.cos(a) * r * 0.915, Math.sin(a) * r * 0.915], [0, 0, (-k * Math.PI) / 2]), () => b.stud(r * 0.011, IRON, [0, 0, 0])));
    });
    b.cyl(r * 0.17, r * 0.17, w * 0.95, CASTING, [0, 0, 0], 'x', 20);
    for (const k of [-1, 1]) b.cyl(r * 0.21, r * 0.21, w * 0.1, IRON, [k * w * 0.36, 0, 0], 'x', 20);
    b.cyl(r * 0.075, r * 0.1, w * 0.3, CASTING, [s * w * 0.6, 0, 0], [0, 0, (-s * Math.PI) / 2], 16);
    b.cyl(r * 0.088, r * 0.088, w * 0.04, BRASS, [s * w * 0.68, 0, 0], 'x', 16);
    b.at(placed([s * w * 0.75, 0, 0], [0, 0, (-s * Math.PI) / 2]), () => nut(b, r * 0.045));
    for (const k of [-1, 1]) around(10, (a) => b.at(placed([k * w * 0.41, Math.cos(a) * r * 0.155, Math.sin(a) * r * 0.155], [0, 0, (-k * Math.PI) / 2]), () => nut(b, r * 0.012)));
  } else if (look === 'pneu') {
    // Pneu d'engin de mine : flancs ventrus et nervurés, crampons fondus dans l'épaule, plus étroits en haut qu'en bas, et usés.
    const half = w * 0.5;
    b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => {
      const side: [number, number][] = [[0.55, 0.7], [0.6, 0.86], [0.7, 0.97], [0.8, 1], [0.875, 0.95], [0.915, 0.8], [0.93, 0.45]];
      b.lathe([...side.map(([k, x]): [number, number] => [k * r, -x * half]), ...side.reverse().map(([k, x]): [number, number] => [k * r, x * half])], RUBBER, [0, 0, 0], [0, 0, 0], 44);
      for (const k of [-1, 1]) for (const [at, x] of [[0.655, 0.935], [0.76, 1.005]]) b.add(new THREE.TorusGeometry(r * at, r * 0.009, 5, 44), RUBBER, [0, k * half * x, 0], [Math.PI / 2, 0, 0]);
    });
    around(20, (a, i) => {
      for (const k of [-1, 1]) {
        const t = a + (k > 0 ? Math.PI / 20 : 0);
        const worn = 0.86 + ((i * 7 + (k > 0 ? 3 : 0)) % 5) * 0.035;
        b.at(placed([0, Math.cos(t) * r * 0.92, Math.sin(t) * r * 0.92], [t, 0, 0]), () => {
          b.wedge(w * 0.5, r * 0.085 * worn, r * 0.15, 0.94, 0.62, RUBBER, [k * w * 0.235, r * 0.034 * worn, 0], [0, k * 0.4, 0]);
          // L'épaule : le crampon redescend sur le flanc.
          b.wedge(w * 0.1, r * 0.17, r * 0.13, 0.8, 0.8, RUBBER, [k * w * 0.462, -r * 0.045, k * -0.0 - r * 0.085], [0, k * 0.2, k * -0.32]);
        });
      }
    });
    for (const k of [-1, 1]) {
      b.at(placed([0, 0, 0], [0, 0, (-k * Math.PI) / 2]), () => {
        b.lathe([[r * 0.6, w * 0.41], [r * 0.57, w * 0.435], [r * 0.54, w * 0.4], [r * 0.5, w * 0.3], [r * 0.45, w * 0.22], [r * 0.24, w * 0.25], [r * 0.2, w * 0.3], [r * 0.18, w * 0.45], [r * 0.12, w * 0.48], [0, w * 0.49]], k === s ? CREAM : RUSTY, [0, 0, 0], [0, 0, 0], 32);
        // Le cercle qui retient le pneu, et ses goujons.
        b.add(new THREE.TorusGeometry(r * 0.565, r * 0.02, 6, 32), IRON, [0, w * 0.42, 0], [Math.PI / 2, 0, 0]);
      });
      around(12, (a) => b.at(placed([k * w * 0.235, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36], [0, 0, (-k * Math.PI) / 2]), () => nut(b, r * 0.024)));
      around(6, (a) => b.cyl(r * 0.05, r * 0.05, 0.02 * r, matte('#0b0b0c'), [k * w * 0.236, Math.cos(a + 0.26) * r * 0.42, Math.sin(a + 0.26) * r * 0.42], 'x', 10));
    }
  } else if (look === 'rouleau') {
    // Un cylindre de rouleau compresseur, regarni de barrettes soudées.
    b.cyl(r * 0.95, r * 0.95, w, riveted(TAR, -r * 0.16), [0, 0, 0], 'x', 40);
    around(15, (a, i) => b.wedge(w * 0.94, r * 0.075, r * 0.07, 0.98, 0.55, i % 4 ? STEEL : RUSTY, [0, Math.cos(a) * r * 0.965, Math.sin(a) * r * 0.965], [a, 0, 0]));
    for (const k of [-1, 1]) {
      hoop(b, r * 0.97, r * 0.8, w * 0.06, CASTING, k * w * 0.5);
      around(5, (a) => b.cyl(r * 0.15, r * 0.15, 0.04, matte('#0b0b0c'), [k * w * 0.502, Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5], 'x', 16));
      b.cyl(r * 0.24, r * 0.3, w * 0.1, CASTING, [k * w * 0.53, 0, 0], [0, 0, (-k * Math.PI) / 2], 18);
      around(8, (a) => b.at(placed([k * w * 0.575, Math.cos(a) * r * 0.19, Math.sin(a) * r * 0.19], [0, 0, (-k * Math.PI) / 2]), () => nut(b, r * 0.02)));
      // Des goussets soudés entre le moyeu et la virole.
      around(5, (a) => b.beam([k * w * 0.51, Math.cos(a + 0.63) * r * 0.26, Math.sin(a + 0.63) * r * 0.26], [k * w * 0.51, Math.cos(a + 0.63) * r * 0.81, Math.sin(a + 0.63) * r * 0.81], r * 0.05, RUSTY));
    }
  } else {
    // Roue motrice : boudin, rayons moulés, contrepoids en croissant.
    hoop(b, r * 0.97, r * 0.8, w * 0.72, STEEL, 0, 44);
    hoop(b, r, r * 0.84, w * 0.14, CASTING, -s * w * 0.4, 44);
    around(18, (a) => b.wedge(w * 0.4, r * 0.06, r * 0.085, 0.94, 0.6, CASTING, [0, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [a, 0, 0]));
    around(13, (a) => b.beam([0, Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16], [0, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82], r * 0.06, MINIUM));
    for (let i = -3; i <= 3; i++) b.box(w * 0.5, r * 0.3, r * 0.2, MINIUM, [0, Math.cos(i * 0.2) * r * 0.68, Math.sin(i * 0.2) * r * 0.68], [i * 0.2, 0, 0]);
    b.cyl(r * 0.2, r * 0.2, w * 0.8, CASTING, [0, 0, 0], 'x', 20);
    b.cyl(r * 0.1, r * 0.12, w * 0.2, CASTING, [s * w * 0.45, 0, 0], [0, 0, (-s * Math.PI) / 2], 16);
    b.at(placed([s * w * 0.55, 0, 0], [0, 0, (-s * Math.PI) / 2]), () => nut(b, r * 0.055));
    around(9, (a) => b.at(placed([s * w * 0.4, Math.cos(a) * r * 0.155, Math.sin(a) * r * 0.155], [0, 0, (-s * Math.PI) / 2]), () => b.stud(r * 0.018, STEEL, [0, 0, 0])));
  }
  if (rng() < 0.5) b.box(w * 0.05, r * 0.2, r * 0.13, ZINC, [s * w * 0.51, r * 0.5, 0]);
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
    b.tube([[size * 0.4, -0.6, size * 0.7], [size * 0.55, mid * 0.8, size], [size * 0.2, mid * 1.4, size * 1.05], [size * 0.4, -length + 0.6, size * 0.6]], [0.17], BRASS, 14, 6);
    b.cyl(size * 0.3, size * 0.3, 0.34, CREAM, [0, mid * 0.7, size * 0.8], 'z', 16);
  } else if (look === 'ressort') {
    // Ressort de wagon autour d'une tige : il encaisse, ou il fait semblant.
    b.cyl(size * 0.3, size * 0.3, length, CHROME, [0, mid, 0], 'y', 12);
    const turns = 5;
    const coil = Array.from({ length: turns * 6 + 1 }, (_, i): V3 => {
      const t = i / (turns * 6);
      const a = t * turns * Math.PI * 2;
      return [Math.sin(a) * size * 0.78, -length * (0.16 + 0.68 * t), Math.cos(a) * size * 0.78];
    });
    b.tube(coil, [size * 0.17], BURNT, turns * 9, 6);
    for (const y of [0.1, 0.9]) b.cyl(size * 1.05, size * 0.9, length * 0.1, CASTING, [0, -length * y, 0], 'y', 20);
  } else if (look === 'vis') {
    // Vis de vérin géante et son écrou.
    b.cyl(size * 0.46, size * 0.46, length, STEEL, [0, mid, 0], 'y', 16);
    for (let i = 0; i < 12; i++) b.cyl(size * 0.46, size * 0.72, length * 0.036, STEEL, [0, -length * (0.1 + (i / 12) * 0.84), 0], [0.06, 0, 0], 12);
    b.cyl(size * 0.95, size * 0.95, length * 0.17, BRASS, [0, -length * 0.42, 0], 'y', 6);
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
      b.cyl(size * 0.95, size * 0.95, size * 0.95, LAGGING, [0, -length * y, 0], 'z', 22);
      b.cyl(size * 0.6, size * 0.6, size * 1.15, BRASS, [0, -length * y, 0], 'z', 18);
      for (const k of [-1, 1]) b.cyl(0.24, 0.24, size * 1.3, IRON, [k * size * 0.74, -length * y, 0], 'y', 6);
    }
  }
}

/** Le pied ; la cheville est en 0, le sol en -ankle. `snug` : sa pointure, 1 pour la plus grande. */
export function foot(b: Batch, rng: Rng, look: FootLook, ankle: number, snug = 1) {
  socket(b);
  b.at(new THREE.Matrix4().makeScale(snug, 1, snug), () => tread(b, rng, look, ankle));
}

function tread(b: Batch, rng: Rng, look: FootLook, ankle: number) {
  if (look === 'cloche') {
    // Une cloche fendue, posée comme un sabot.
    b.lathe([[0, -ankle], [3.7, -ankle], [3.5, -2.35], [2.4, -2], [1.75, -1.4], [1.5, -0.9]], BRASS, [0, 0, 0], [0, 0, 0], 26);
    b.add(new THREE.TorusGeometry(3.45, 0.2, 6, 28), CASTING, [0, -2.2, 0], [Math.PI / 2, 0, 0]);
  } else if (look === 'tampon') {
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
