import * as THREE from 'three';
import type { V3 } from '../parts';
import { bone, brick, melt, puck, rubbed } from './blend';
import { FAB } from './fabric';
import { stuff, type Sculpt, type Stuff } from './sculpt';

// Les deux armes du capitaine, les mêmes dans son poing vu par ses yeux et dans celui qu'on voit de loin.
// Récupération : un marteau de forge au manche refait, un revolver à quatre coups né d'un bout de conduite.

const SOOTY = new THREE.Color('#17120d');
/** Bruni, usé, frappé. */
const BLUED = stuff('#1d1c20', FAB.acier, 0.1);
const DARK = stuff('#24221f', FAB.acier, 0.2);
const FORGED = stuff('#38332e', FAB.acier, 0.3);
const BRIGHT = stuff('#8d8a86', FAB.acier, 0.62);
const BRASS = stuff('#a8782f', FAB.laiton, 0.45);
const COPPER = stuff('#5a3a28', FAB.laiton, 0.15);
const ASH = stuff('#8a6238', FAB.bois, 0.45);
const WALNUT = stuff('#5b3420', FAB.bois, 0.5);
const CORD = stuff('#6f5838', FAB.corde);
const HIDE = stuff('#3d281a', FAB.cuir, 0.4);
const HOLE = stuff('#050404', FAB.toile);

/** Du fil enroulé le long de Z, de `a` à `b`. */
const coil = (a: number, b: number, r: number, turns: number, off: V3 = [0, 0, 0], flat = 1): V3[] => Array.from({ length: turns * 8 + 1 }, (_, i) => {
  const w = (i / 8) * Math.PI * 2;
  return [off[0] + Math.cos(w) * r, off[1] + Math.sin(w) * r * flat, a + ((b - a) * i) / (turns * 8)];
});

/** Origine au creux du poing, manche vers +Z ; ce qui frappe regarde -Y. */
export function hammer(s: Sculpt, fine = true) {
  s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
    // Le manche : du frêne taillé au couteau, renflé au bout, aminci au milieu, usé noir où l'on serre.
    s.loft([[-0.152, 0.009, 0.012], [-0.149, 0.0145, 0.019], [-0.135, 0.0165, 0.0215], [-0.112, 0.0155, 0.0198], [-0.06, 0.014, 0.0172], [0.02, 0.0138, 0.0168], [0.1, 0.0128, 0.0155], [0.2, 0.0122, 0.015], [0.28, 0.0128, 0.0165], [0.33, 0.0135, 0.0185], [0.395, 0.0128, 0.0175], [0.4, 0.0115, 0.0162]], ASH, 14, 0, (p) => [p[1] > 0.31 ? 0.75 : 1, SOOTY, 0.3 * Math.exp(-((p[1] / 0.1) ** 2)), 0.28 + 0.65 * Math.exp(-(((p[1] + 0.02) / 0.13) ** 2))]);
  });
  // La tête : une panne d'un côté, la face de l'autre, écrasée par les coups.
  const Z = 0.362;
  s.at([0, 0, Z], [0, 0, 0], () => {
    s.loft([[-0.094, 0.0215, 0.0215, 0, 0, 2.6], [-0.0915, 0.0262, 0.0262, 0, 0, 2.7], [-0.085, 0.0284, 0.0286, 0.0006, 0, 2.8], [-0.079, 0.0262, 0.0264, 0, 0, 3], [-0.07, 0.0246, 0.0246, 0, 0, 3.4], [-0.05, 0.0222, 0.0222, 0, 0, 4], [-0.034, 0.0215, 0.0218, 0, 0, 4.4], [-0.026, 0.0252, 0.0282, 0, 0, 6], [0.026, 0.0252, 0.0282, 0, 0, 6], [0.034, 0.0205, 0.0236, 0, 0, 5], [0.058, 0.0186, 0.0176, 0, 0, 4.6], [0.08, 0.0186, 0.0092, 0, 0, 4.6], [0.09, 0.0182, 0.0046, 0, 0, 4], [0.0935, 0.0165, 0.0022, 0, 0, 3.4]], FORGED, 16, 0, (p) => {
      const face = Math.exp(-(((p[1] + 0.094) / 0.014) ** 2)), peen = Math.exp(-(((p[1] - 0.094) / 0.014) ** 2));
      const neck = Math.abs(p[1]) > 0.028 && Math.abs(p[1]) < 0.05 ? 0.72 : 1;
      return [neck, SOOTY, 0, 0.16 + 0.75 * Math.max(face, peen) + (Math.abs(Math.abs(p[1]) - 0.026) < 0.002 ? 0.45 : 0)];
    });
    // L'œil : le bois dépasse, fendu par un coin de fer.
    s.box(0.0045, 0.03, 0.006, BRIGHT, [0.001, 0, 0.0375], [0, 0, 0.06]);
    if (!fine) return;
    // Trois coups de poinçon du forgeron.
    for (const [y, z] of [[-0.012, -0.012], [0, -0.012], [0.012, -0.012]]) s.at([0.0252, y, z], [0, 0, Math.PI / 2], () => s.loft([[0.0002, 0.0032, 0.0032], [-0.0008, 0.0018, 0.0018]], HOLE, 6));
  });
  // Deux fers rivés : le manche a déjà cassé une fois.
  for (const e of [-1, 1]) {
    s.box(0.0054, 0.0135, 0.1, DARK, [e * 0.0127, 0, 0.292], [0, e * 0.012, 0]);
    if (fine) for (const z of [0.255, 0.3]) s.at([e * 0.0151, 0, z], [0, 0, (-e * Math.PI) / 2], () => s.loft([[0, 0.0042, 0.0042], [0.0016, 0.0036, 0.0036], [0.0026, 0.0018, 0.0018]], BRIGHT, 8));
  }
  // La prise : du cuir en bande, tenu par de la ficelle.
  if (fine) {
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => { for (let i = 0; i < 13; i++) s.loft([[-0.108 + i * 0.0152, 0.0158, 0.0192, 0, i % 2 ? 0.0003 : -0.0003], [-0.1055 + i * 0.0152, 0.0176, 0.021], [-0.0955 + i * 0.0152, 0.0172, 0.0206], [-0.0932 + i * 0.0152, 0.0155, 0.019]], HIDE, 14, 0, (p) => [0.96, SOOTY, 0.15, 0.3 + 0.4 * Math.max(0, Math.sin(p[1] * 90 + p[0] * 80))]); });
    s.run(coil(0.088, 0.112, 0.0162, 7, [0, 0, 0], 1.14), 0.0019, CORD, 6);
    s.run(coil(-0.122, -0.108, 0.0186, 4, [0, 0, 0], 1.16), 0.0019, CORD, 6);
    // Une dragonne qui pend.
    s.run([[0, 0.012, -0.14], [0.012, 0.034, -0.158], [0.02, 0.07, -0.15], [0.012, 0.1, -0.13], [-0.004, 0.082, -0.138], [-0.006, 0.04, -0.15], [0, 0.012, -0.142]], 0.0022, CORD, 6);
  } else s.bar([0, 0, -0.1], [0, 0, 0.1], 0.0195, HIDE, 0.0185, 9);
  return s;
}

/** Hauteur de l'axe du canon, son bout, et le milieu du barillet. */
export const BORE = 0.083;
export const MUZZLE = 0.335;
export const DRUM: V3 = [0, BORE - 0.0135, 0.0635];

/** Le revolver sans son barillet ni son chien : ils bougent. Origine au milieu de la crosse, canon vers +Z, haut vers +Y. */
export function revolver(s: Sculpt, team: string, fine = true) {
  const pipe = (rings: [number, number][], x: number, y: number, mat: Stuff, open = false, sides = 14) => s.at([x, y, 0], [Math.PI / 2, 0, 0], () => s.loft(rings.map(([z, r]) => [z, r, r]), mat, sides, 0, undefined, open));
  // La crosse : deux plaquettes de noyer, un dos d'acier, un talon ferré.
  s.at([0, 0, 0], [0.24, 0, 0], () => {
    s.slab([[0.046, -0.019], [0.02, -0.0185], [-0.02, -0.022], [-0.052, -0.03], [-0.062, -0.022], [-0.06, 0.012], [-0.03, 0.0155], [0.0, 0.0125], [0.03, 0.0165], [0.046, 0.02]], 0.0115, BLUED);
    for (const e of [-1, 1]) s.at([e * 0.0052, 0, 0], [0, 0, 0], () => {
      s.loft([[-0.0575, 0.006, 0.0165, 0, -0.0065, 2.4], [-0.052, 0.0098, 0.0195, 0, -0.0068, 2.5], [-0.03, 0.0112, 0.0182, 0, -0.0034, 2.5], [0, 0.0102, 0.0152, 0, -0.003, 2.4], [0.022, 0.0096, 0.0158, 0, -0.001, 2.4], [0.034, 0.0068, 0.0145, 0, 0, 2.5]], WALNUT, 16, 0, (p) => [0.92, SOOTY, 0.18, 0.55 + 0.35 * Math.exp(-(((p[1] + 0.03) / 0.02) ** 2))]);
      if (fine) s.at([e * 0.0105, 0.004, -0.0018], [0, 0, (-e * Math.PI) / 2], () => s.loft([[-0.002, 0.0044, 0.0044], [0.0008, 0.0044, 0.0044], [0.0016, 0.0034, 0.0034]], BRASS, 10));
    });
    s.box(0.0225, 0.006, 0.037, DARK, [0, -0.0605, -0.0058], [0.1, 0, 0]);
    if (fine) s.run(Array.from({ length: 8 }, (_, i): V3 => { const w = (i / 8) * Math.PI * 2; return [Math.cos(w) * 0.0065, -0.0705 + Math.sin(w) * 0.0065, -0.012]; }), 0.0016, BRIGHT, 6, 1, true);
  });
  // La carcasse, forgée d'un bloc : elle s'épaissit derrière le barillet, s'amincit vers la crosse, et garde les coups de lime.
  if (fine) {
    const shield = puck([0, DRUM[1], 0.0305], 0.0268, 0.0062, 0.0022), hump = brick([0, 0.0715, 0.009], [0.0108, 0.0285, 0.0215], 0.0062, -0.3), heel = brick([0, 0.044, -0.004], [0.0108, 0.016, 0.0215], 0.006, 0.24);
    const strapT = brick([0, 0.1055, 0.05], [0.0092, 0.0058, 0.0475], 0.0028), strapB = brick([0, 0.0375, 0.052], [0.0096, 0.0052, 0.0465], 0.0032), front = brick([0, 0.07, 0.0945], [0.0098, 0.037, 0.0062], 0.0032), ring = puck([0, BORE, 0.0965], 0.0172, 0.0055, 0.0018), under = puck([0, BORE - 0.022, 0.0965], 0.0088, 0.0055, 0.0018);
    const body = (x: number, y: number, z: number) => {
      let d = melt(melt(hump(x, y, z), heel(x, y, z), 0.012), shield(x, y, z), 0.006);
      d = melt(d, strapT(x, y, z), 0.005);
      d = melt(d, strapB(x, y, z), 0.005);
      return melt(melt(melt(d, front(x, y, z), 0.004), ring(x, y, z), 0.003), under(x, y, z), 0.003);
    };
    const rub = rubbed(body);
    s.blob(body, [-0.031, 0.018, -0.034], [0.031, 0.118, 0.108], 0.0014, BLUED, (p, light, n) => [light, SOOTY, 0, 0.1 + 0.62 * rub(p, n)]);
  } else {
    s.slab([[0.036, -0.02], [0.033, 0.097], [0.108, 0.097], [0.108, 0.0875], [0.1005, 0.0875], [0.1005, 0], [0.092, -0.014], [0.066, -0.026]], 0.0205, BLUED);
    s.box(0.0205, 0.0085, 0.066, BLUED, [0, 0.1075, 0.062]);
    pipe([[0.0335, 0.0262], [0.0375, 0.0268]], 0, DRUM[1], BLUED);
  }
  // Le canon : une conduite, son collier fileté, un manchon de laiton ; la bouche est creuse.
  pipe([[0.094, 0.0148], [0.118, 0.0148], [0.119, 0.0128], [MUZZLE - 0.02, 0.0124], [MUZZLE - 0.019, 0.0146], [MUZZLE, 0.0146], [MUZZLE, 0.0082], [MUZZLE - 0.035, 0.008]], 0, BORE, BLUED, true, 18);
  pipe([[MUZZLE - 0.034, 0.0084], [MUZZLE - 0.033, 0.0084]], 0, BORE, HOLE);
  if (fine) s.run(coil(0.1, 0.117, 0.0149, 6, [0, BORE, 0]), 0.0011, DARK, 5);
  pipe([[0.196, 0.0142], [0.2, 0.0155], [0.216, 0.0155], [0.22, 0.0142]], 0, BORE, BRASS);
  // Sous le canon : la tige d'éjecteur dans son fourreau, tenue par le même collier.
  pipe([[0.094, 0.0062], [0.205, 0.0062], [0.206, 0.0044], [0.26, 0.0042], [0.262, 0.0062], [0.27, 0.0062]], 0, BORE - 0.022, DARK, false, 10);
  s.box(0.009, 0.014, 0.018, BRASS, [0, BORE - 0.014, 0.208]);
  // Une ligature de fil de fer, là où la conduite s'est fendue.
  if (fine) s.run(coil(0.262, 0.294, 0.0136, 11, [0, BORE, 0]), 0.0013, COPPER, 5);
  // Mire, cran, détente et pontet.
  s.slab([[BORE + 0.0135, 0.302], [BORE + 0.0135, 0.326], [BORE + 0.0225, 0.324], [BORE + 0.0215, 0.314]], 0.0032, BRIGHT);
  for (const e of [-1, 1]) s.box(0.0042, 0.0052, 0.007, BLUED, [e * 0.0044, 0.1128, 0.012]);
  s.slab([[0.045, 0.045], [0.034, 0.047], [0.0215, 0.055], [0.0195, 0.052], [0.03, 0.0425], [0.043, 0.038]], 0.0052, BRIGHT);
  s.run([[0, 0.04, 0.0885], [0, 0.02, 0.0865], [0, 0.0065, 0.072], [0, 0.0055, 0.05], [0, 0.012, 0.031], [0, 0.022, 0.02]], 0.0033, BLUED, 8);
  if (fine) {
    // Vis de carcasse, plaque de côté, levier de recharge.
    for (const e of [-1, 1]) for (const [y, z, r] of [[0.0495, 0.012, 0.0042], [0.038, 0.09, 0.0036], [0.1065, 0.086, 0.0032]]) s.at([e * 0.0102, y, z], [0, 0, (-e * Math.PI) / 2], () => {
      s.loft([[0, r, r], [0.0012, r * 0.95, r * 0.95], [0.0018, r * 0.6, r * 0.6]], BRIGHT, 10);
      s.box(r * 1.5, 0.0006, 0.0009, HOLE, [0, 0.0018, 0], [0, 0.7 * e + y * 40, 0]);
    });
    s.run([[-0.0105, 0.09, 0.094], [-0.0165, 0.082, 0.1], [-0.0175, 0.07, 0.112], [-0.0145, 0.064, 0.13]], 0.0026, BRASS, 7);
    s.at([-0.0145, 0.064, 0.134], [0, 0, 0], () => s.blob(bone([0, 0, -0.003], [0, 0, 0.003], 0.0056, 0.0056), [-0.01, -0.01, -0.012], [0.01, 0.01, 0.012], 0.0014, BRASS));
    // Un chiffon à la couleur du bord, noué à l'anneau.
    const rag: Stuff = { ...stuff(team, FAB.toile, 0.4) };
    s.at([0, -0.078, 0.004], [0.2, 0, 0.1], () => {
      s.loft([[0.008, 0.006, 0.005], [0.0, 0.008, 0.007], [-0.008, 0.005, 0.004]], rag, 8, 0.05);
      s.loft([[-0.004, 0.004, 0.003], [-0.03, 0.012, 0.004, 0.004, 0.003], [-0.062, 0.017, 0.0028, 0.01, 0.008], [-0.075, 0.015, 0.002, 0.012, 0.012]], rag, 8, 0.09);
      s.loft([[-0.004, 0.004, 0.003], [-0.024, 0.01, 0.004, -0.006, -0.004], [-0.052, 0.013, 0.0028, -0.013, -0.01]], rag, 8, 0.09);
    });
  }
  return s;
}

/** Le barillet, seul : son axe est à l'origine, le long de Z. Quatre chambres, des gorges, les culots de laiton. */
export function drum(s: Sculpt) {
  const R = 0.0265, N = 64;
  s.at([0, 0, 0], [0, -Math.PI / 2, 0], () => {
    s.slab(Array.from({ length: N }, (_, i): [number, number] => {
      const w = (i / N) * Math.PI * 2;
      const gap = Math.cos(w * 4 + Math.PI);
      const r = R - 0.0062 * Math.max(0, gap - 0.62) / 0.38;
      return [Math.sin(w) * r, Math.cos(w) * r];
    }), 0.0545, stuff('#212025', FAB.acier, 0.24));
  });
  for (let i = 0; i < 4; i++) {
    const w = (i / 4) * Math.PI * 2;
    s.at([Math.cos(w) * 0.0158, Math.sin(w) * 0.0158, 0], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.0285, 0.0088, 0.0088], [-0.0272, 0.0094, 0.0094], [-0.0268, 0.0094, 0.0094]], BRASS, 12);
      s.loft([[0.0268, 0.0086, 0.0086], [0.0277, 0.0086, 0.0086]], stuff('#0b0a09', FAB.toile), 14);
      s.loft([[0.0276, 0.0056, 0.0056], [0.0282, 0.0036, 0.0036]], stuff('#5a5650', FAB.acier, 0.2), 10);
    });
  }
  s.bar([0, 0, 0.026], [0, 0, 0.031], 0.0052, BRIGHT, 0.0042, 10);
  return s;
}

/** Le chien : son pivot est à l'origine. */
export function cock(s: Sculpt) {
  s.slab([[-0.004, -0.004], [-0.003, 0.006], [0.016, 0.009], [0.027, 0.013], [0.032, 0.011], [0.031, 0.001], [0.036, -0.012], [0.032, -0.017], [0.024, -0.007], [0.01, -0.006]], 0.0085, BLUED);
  s.box(0.0125, 0.004, 0.01, BRIGHT, [0, 0.0335, -0.0135], [0.5, 0, 0]);
  return s;
}
