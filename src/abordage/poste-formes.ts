import * as THREE from 'three';
import { bare, bolt, cast, flange, plate } from '../boarding/props';
import { FAB } from '../crew/fabric';
import { Sculpt, stuff, type Stuff } from '../crew/sculpt';
import type { V3 } from '../parts';
import { seeded } from '../random';

// Les formes du poste de tir, taillées une fois et partagées par les deux camps. Une arme regarde +Z, son pivot est à l'origine
// et +X est à gauche de qui la tient. Le crochet pend de son œil, à l'origine, tête en bas.

const ACIER = stuff('#625f5b', FAB.acier, 0.42), NU = stuff('#8b8780', FAB.acier, 0.66), BRUNI = stuff('#373330', FAB.acier, 0.36);
const LAITON = stuff('#7d6236', FAB.laiton, 0.4), CUIVRE = stuff('#6b3f28', FAB.laiton, 0.4), CUIR = stuff('#4d3220', FAB.cuir, 0.45);
const FONTE = cast('#36332f', 0.5), MAT = cast('#2f2b27', 0.85), NOIR = stuff('#0b0a09');
/** De Y vers Z : ce qui se tourne le long du canon. */
const AXE: V3 = [Math.PI / 2, 0, 0];
const taille = (paint: (s: Sculpt) => void) => { const s = new Sculpt(); paint(s); return s.done(); };

/** Le bout des tubes, le long de Z ; et l'arrière des poignées. */
export const BOUCHE = 1.14, ARRIERE = -0.47;
const TUBES = 6, CERCLE = 0.088;

/** Le corps : la boîte, son couvercle, le moteur, les deux poignées. On le voit surtout de dessus et de derrière. */
const corps = () => taille((s) => {
  s.slab([[-0.13, -0.32], [0.08, -0.32], [0.135, -0.24], [0.135, 0.17], [0.1, 0.26], [-0.1, 0.26], [-0.16, 0.14], [-0.16, -0.24]], 0.27, BRUNI);
  for (const e of [-1, 1]) {
    s.box(0.03, 0.17, 0.4, ACIER, [e * 0.147, -0.01, -0.04]);
    for (const z of [-0.2, -0.04, 0.12]) for (const y of [-0.07, 0.05]) bolt(s, [e * 0.162, y, z], 0.013, [0, 0, (-e * Math.PI) / 2], NU);
  }
  // Le couvercle à charnière, ses ouïes, sa poignée frottée.
  s.box(0.2, 0.03, 0.34, LAITON, [0, 0.147, -0.03]);
  s.box(0.15, 0.022, 0.22, ACIER, [0, 0.17, -0.01]);
  for (let i = 0; i < 6; i++) s.box(0.11, 0.006, 0.013, NOIR, [0, 0.1815, -0.09 + i * 0.032]);
  for (const x of [-1, 1]) for (const z of [-0.17, -0.03, 0.11]) bolt(s, [x * 0.087, 0.162, z], 0.011, [0, 0, 0], NU);
  s.bar([-0.12, 0.157, 0.155], [0.12, 0.157, 0.155], 0.016, BRUNI, 0.016, 10);
  s.run([[-0.045, 0.16, -0.155], [-0.045, 0.2, -0.16], [0.045, 0.2, -0.16], [0.045, 0.16, -0.155]], 0.009, NU, 8);
  // Le moteur, à droite, et l'entrée de la bande, à gauche.
  s.at([-0.16, 0.0, 0.08], [0, 0, Math.PI / 2], () => {
    s.loft([[0, 0.088, 0.088], [0.03, 0.095, 0.095], [0.035, 0.082, 0.082], [0.13, 0.08, 0.08], [0.15, 0.06, 0.06], [0.17, 0.03, 0.03]], LAITON, 22);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; bolt(s, [Math.cos(a) * 0.081, 0.03, Math.sin(a) * 0.081], 0.009, [0, 0, 0], NU); }
  });
  s.box(0.13, 0.1, 0.17, ACIER, [0.2, 0.03, -0.03]);
  s.box(0.02, 0.13, 0.2, BRUNI, [0.262, 0.03, -0.03]);
  // Le manchon qui tient les tubes.
  s.at([0, 0, 0], AXE, () => {
    s.loft([[0.24, 0.12, 0.12], [0.27, 0.146, 0.146], [0.29, 0.149, 0.149], [0.295, 0.138, 0.138], [0.36, 0.138, 0.138], [0.365, 0.149, 0.149], [0.39, 0.149, 0.149], [0.4, 0.138, 0.138], [0.4, 0.127, 0.127], [0.35, 0.126, 0.126]], FONTE, 30);
    s.loft([[0.304, 0.141, 0.141], [0.352, 0.141, 0.141]], LAITON, 30);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; bolt(s, [Math.cos(a) * 0.139, 0.392, Math.sin(a) * 0.139], 0.0085, [0, 0, 0], NU); }
  });
  // Les tuyaux de vapeur, et leur purgeur.
  for (const [e, r] of [[1, 0.012], [-1, 0.0095]]) s.run([[e * 0.115, 0.1, 0.33], [e * 0.135, 0.165, 0.27], [e * 0.128, 0.175, 0.1], [e * 0.128, 0.172, -0.2], [e * 0.11, 0.12, -0.3]], r, CUIVRE, 9);
  s.at([0.128, 0.18, 0.04], [0, 0, 0], () => { s.loft([[0, 0.018, 0.018], [0.02, 0.018, 0.018], [0.024, 0.012, 0.012], [0.05, 0.012, 0.012], [0.054, 0.017, 0.017], [0.062, 0.015, 0.015]], LAITON, 10); });
  // La plaque arrière et les deux poignées de cuir, tenues à pleines mains.
  s.box(0.3, 0.25, 0.028, ACIER, [0, -0.01, -0.33]);
  for (const x of [-1, 1]) for (const y of [-0.11, 0.09]) bolt(s, [x * 0.125, y, -0.345], 0.013, [-Math.PI / 2, 0, 0], NU);
  for (const e of [-1, 1]) {
    s.run([[e * 0.08, 0.08, -0.33], [e * 0.13, 0.11, -0.4], [e * 0.165, 0.11, -0.455]], 0.017, LAITON, 10);
    s.run([[e * 0.08, -0.09, -0.33], [e * 0.13, -0.11, -0.4], [e * 0.165, -0.105, -0.455]], 0.017, LAITON, 10);
    s.at([e * 0.165, 0, -0.455], [0, 0, 0], () => {
      s.loft([[-0.115, 0.026, 0.026], [-0.095, 0.028, 0.028], [-0.085, 0.021, 0.021]], LAITON, 12);
      s.loft([[-0.085, 0.024, 0.024], [-0.04, 0.03, 0.031], [0.02, 0.028, 0.029], [0.07, 0.031, 0.031], [0.085, 0.025, 0.025]], CUIR, 12, 0.015);
      s.loft([[0.085, 0.021, 0.021], [0.095, 0.028, 0.028], [0.12, 0.026, 0.026], [0.128, 0.014, 0.014]], LAITON, 12);
    });
  }
  s.bar([-0.165, 0.11, -0.455], [0.165, 0.11, -0.455], 0.012, ACIER, 0.012, 8);
  s.box(0.1, 0.05, 0.012, LAITON, [0, 0.085, -0.465], [0.2, 0, 0]);
});

/** Les tubes : ils tournent autour de Z. */
const tubes = () => taille((s) => s.at([0, 0, 0], AXE, () => {
  s.bar([0, 0.3, 0], [0, 1.06, 0], 0.036, BRUNI, 0.03, 12);
  for (let i = 0; i < TUBES; i++) {
    const a = (i / TUBES) * 6.283, [x, z] = [Math.cos(a) * CERCLE, Math.sin(a) * CERCLE];
    s.at([x, 0, z], [0, 0, 0], () => {
      s.loft([[0.38, 0.036, 0.036], [0.5, 0.036, 0.036], [0.52, 0.031, 0.031], [BOUCHE - 0.12, 0.03, 0.03], [BOUCHE - 0.115, 0.038, 0.038], [BOUCHE - 0.01, 0.038, 0.038], [BOUCHE, 0.034, 0.034], [BOUCHE, 0.021, 0.021], [BOUCHE - 0.03, 0.019, 0.019]], ACIER, 14);
      s.turned([[BOUCHE - 0.02, 0.0205]], NOIR, 10);
    });
  }
  // Deux colliers forgés, boulonnés entre les tubes.
  for (const y of [0.62, 0.95]) {
    s.loft([[y - 0.02, 0.128, 0.128], [y - 0.016, 0.134, 0.134], [y + 0.016, 0.134, 0.134], [y + 0.02, 0.128, 0.128]], y < 0.7 ? FONTE : BRUNI, 28);
    for (let i = 0; i < TUBES; i++) { const a = ((i + 0.5) / TUBES) * 6.283; bolt(s, [Math.cos(a) * 0.105, y + 0.02, Math.sin(a) * 0.105], 0.012, [0, 0, 0], NU); s.at([0, y, 0], [0, -a, 0], () => bolt(s, [0.133, 0, 0], 0.012, [0, 0, -Math.PI / 2], NU)); }
  }
}));

/** La fourche de fonte qui tourne avec elle, la caisse à cartouches. */
const fourche = () => taille((s) => {
  for (const e of [-1, 1]) {
    s.at([e * 0.205, 0, 0], [0, 0, 0], () => {
      s.slab([[-0.56, -0.2], [-0.56, 0.2], [-0.3, 0.13], [0, 0.075], [0.055, 0.045], [0.07, 0], [0.055, -0.045], [0, -0.075], [-0.3, -0.13]], 0.055, FONTE);
      s.at([e * 0.03, 0, 0], [0, 0, (-e * Math.PI) / 2], () => s.loft([[0, 0.062, 0.062], [0.018, 0.062, 0.062], [0.022, 0.04, 0.04], [0.05, 0.036, 0.036], [0.056, 0.026, 0.026]], LAITON, 18));
      for (const y of [-0.2, -0.36]) bolt(s, [e * 0.03, y, 0], 0.022, [0, 0, (-e * Math.PI) / 2], NU);
    });
  }
  s.box(0.46, 0.09, 0.24, FONTE, [0, -0.5, 0]);
  s.loft([[-0.62, 0.25, 0.25], [-0.57, 0.26, 0.26], [-0.55, 0.24, 0.24]], FONTE, 26);
  // La caisse, sanglée à la fourche.
  s.at([0.47, -0.3, -0.13], [0, 0.06, 0.03], () => {
    s.box(0.24, 0.3, 0.4, plate('#4f5146', 0.62), [0, -0.02, 0]);
    for (const z of [-0.13, 0.13]) { s.box(0.25, 0.31, 0.026, BRUNI, [0, -0.02, z]); }
    s.box(0.255, 0.03, 0.13, plate('#5a5c50', 0.6), [0, 0.142, -0.142], [-0.0, 0, 0]);
    s.box(0.255, 0.05, 0.02, LAITON, [0, 0.12, -0.206]);
    s.run([[-0.06, 0.05, -0.205], [-0.06, 0.03, -0.235], [0.06, 0.03, -0.235], [0.06, 0.05, -0.205]], 0.009, NU, 8);
  });
  s.bar([0.2, -0.42, -0.1], [0.45, -0.44, -0.12], 0.028, FONTE, 0.028, 8);
});
/** Le bouclier, pour celui d'en face seulement : chez moi il cacherait la mêlée. */
const bouclier = () => taille((s) => {
  const rng = seeded(41), email = [plate('#6b6a58', 0.62), plate('#5d6157', 0.66)];
  for (const e of [-1, 1]) {
    // Le bouclier : deux tôles par côté, basses, couchées vers l'arrière ; la tranche du dessus est polie par les coudes.
    s.at([e * 0.3, -0.2, 0.2], [0.3, -e * 0.24, 0], () => {
      for (const [k, w] of [[0, 0.27], [1, 0.25]]) s.at([e * (0.1 + k * 0.245), k * -0.012, k * 0.012], [0, -Math.PI / 2, (rng() - 0.5) * 0.03], () => {
        const h = k ? 0.13 : 0.17, a = w / 2, cut = k ? 0.09 : 0.015;
        s.slab(e > 0 ? [[-0.24, a], [h, a], [h, -a + cut], [h - cut, -a], [-0.24, -a]] : [[-0.24, -a], [h, -a], [h, a - cut], [h - cut, a], [-0.24, a]], 0.016, { ...email[k], p: -0.075 });
      });
      s.at([e * 0.1, 0.172, 0], [0, 0, 0], () => s.box(0.275, 0.018, 0.03, bare('#8c8578', 0.35), [0, 0, 0]));
      s.run([[-e * 0.06, -0.1, -0.02], [e * 0.12, -0.05, -0.05], [e * 0.4, -0.06, -0.03]], 0.014, FONTE, 7);
      for (let i = 0; i < 5; i++) s.at([e * (0.02 + rng() * 0.36), rng() * 0.2 - 0.1, 0.012], AXE, () => s.turned([[0, 0.016], [0.003, 0.012], [0.0035, 0.007]], bare('#a5a29c', 0.25), 8));
    });
  }
});
/** Une cartouche et son maillon, couchée le long de Z : la bande en est faite. */
const cartouche = () => taille((s) => s.at([0, 0, 0], AXE, () => {
  s.turned([[-0.07, 0.013], [-0.064, 0.0155], [0.035, 0.015], [0.045, 0.0105], [0.056, 0.0105]], stuff('#94733a', FAB.laiton, 0.55), 9);
  s.turned([[0.056, 0.0095], [0.078, 0.0075], [0.094, 0.002]], CUIVRE, 8);
  s.box(0.034, 0.02, 0.012, BRUNI, [0.004, -0.02, 0]);
}));
const douille = () => taille((s) => s.turned([[-0.045, 0.012], [-0.04, 0.0145], [0.03, 0.014], [0.036, 0.0105], [0.048, 0.0105]], stuff('#94733a', FAB.laiton, 0.6), 9));

/** Une griffe forgée : large, épaisse, et une pelle affûtée au bout. `w`, `t` : demi-largeur et demi-épaisseur le long du tracé. */
function griffe(s: Sculpt, path: V3[], w: number[], t: number[], mat: Stuff) {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), n = 26, S = 16, rows: V3[][] = [];
  const at = (l: number[], u: number) => { const f = u * (l.length - 1), i = Math.min(l.length - 2, Math.floor(f)), k = f - i, q = k * k * (3 - 2 * k); return l[i] + (l[i + 1] - l[i]) * q; };
  const large = new THREE.Vector3(0, 0, 1), dos = new THREE.Vector3(), c = new THREE.Vector3();
  for (let r = 0; r <= n + 1; r++) {
    const u = Math.max(0, r - 1) / n, T = curve.getTangentAt(u), shut = r === 0 ? 1e-5 : 1;
    curve.getPointAt(u, c); dos.crossVectors(large, T);
    rows.push(Array.from({ length: S }, (_, i): V3 => {
      const a = (i / S) * Math.PI * 2, pow = (q: number) => Math.sign(q) * Math.abs(q) ** 0.72, x = pow(Math.cos(a)) * at(w, u) * shut, y = -pow(Math.sin(a)) * at(t, u) * shut;
      return [c.x + dos.x * y, c.y + dos.y * y, large.z * x];
    }));
  }
  s.grid(rows, mat, (p, r) => [1, BLANC, 0, r > n * 0.62 ? 0.78 : (mat.r ?? 0)]);
}
const BLANC = new THREE.Color(1, 1, 1);
/** Hauteur du crochet, de l'œil au bas de la tête. */
export const HAUT = 0.5;
/** Le grappin : un œil, une tige à pans, une tête, trois griffes. Son contour doit se lire en ombre chinoise. */
const crochet = () => taille((s) => {
  const forge = stuff('#85888a', FAB.acier, 0.5);
  s.run(Array.from({ length: 14 }, (_, i): V3 => { const a = (i / 14) * 6.283; return [Math.cos(a) * 0.036, -0.02 + Math.sin(a) * 0.042, 0]; }), 0.0135, forge, 9, 1, true);
  s.loft([[-0.055, 0.02, 0.02], [-0.07, 0.034, 0.034], [-0.1, 0.034, 0.034], [-0.115, 0.024, 0.024], [-0.3, 0.03, 0.03], [-0.36, 0.046, 0.046]], forge, 8);
  s.loft([[-0.135, 0.032, 0.032], [-0.14, 0.036, 0.036], [-0.175, 0.036, 0.036], [-0.18, 0.032, 0.032]], LAITON, 14);
  s.loft([[-0.34, 0.05, 0.05], [-0.355, 0.072, 0.072], [-0.41, 0.082, 0.082], [-0.455, 0.07, 0.07], [-0.485, 0.042, 0.042], [-0.5, 0.012, 0.012]], forge, 18);
  s.loft([[-0.366, 0.0785, 0.0785], [-0.382, 0.0835, 0.0835], [-0.396, 0.0835, 0.0835]], LAITON, 18);
  for (let i = 0; i < 3; i++) s.at([0, 0, 0], [0, Math.PI / 6 + (i * Math.PI * 2) / 3 + Math.PI, 0], () => {
    griffe(s, [[0.03, -0.425, 0], [0.11, -0.462, 0], [0.19, -0.43, 0], [0.235, -0.345, 0], [0.238, -0.25, 0], [0.222, -0.172, 0]], [0.042, 0.034, 0.029, 0.03, 0.052, 0.003], [0.036, 0.031, 0.026, 0.021, 0.012, 0.003], forge);
    bolt(s, [0.07, -0.402, 0], 0.014, [0, 0, -0.5], NU);
  });
});

/** Mon lance-grappin : sa gueule le long de Z, son tambour, et son fanal. */
export const GUEULE = 0.36, BERCE: V3 = [-0.27, 0.0, -0.1], FEU: V3 = [-0.13, 0.2, 0.14];
/** Un tube court et large, cerclé, sur son chariot : le crochet y tient par la tige, les griffes dehors. */
const affut = () => taille((s) => {
  s.at([0, 0, 0], AXE, () => {
    s.loft([[-0.42, 0.03, 0.03], [-0.41, 0.075, 0.075], [-0.36, 0.1, 0.1], [-0.3, 0.104, 0.104], [-0.295, 0.086, 0.086], [0.24, 0.082, 0.082], [0.25, 0.104, 0.104], [GUEULE - 0.02, 0.112, 0.112], [GUEULE, 0.106, 0.106], [GUEULE, 0.066, 0.066], [0.1, 0.062, 0.062]], FONTE, 26);
    s.loft([[-0.12, 0.09, 0.09], [-0.115, 0.095, 0.095], [-0.075, 0.095, 0.095], [-0.07, 0.09, 0.09]], LAITON, 26);
    s.loft([[0.12, 0.088, 0.088], [0.125, 0.094, 0.094], [0.165, 0.094, 0.094], [0.17, 0.088, 0.088]], LAITON, 26);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; s.at([0, 0.295, 0], [0, -a, 0], () => bolt(s, [0.108, 0, 0], 0.011, [0, 0, -Math.PI / 2], NU)); }
    // Le trait rouge de la gueule : quand il est vide, on voit le trou.
    s.loft([[0.262, 0.1105, 0.1105], [0.282, 0.1135, 0.1135]], stuff('#7a2f1c', 1, 0.6), 26);
    s.turned([[0.12, 0.061]], NOIR, 20);
  });
  // Les deux joues du tambour, posées sur la culasse.
  for (const e of [-1, 1]) s.at([BERCE[0] + e * 0.125, -BERCE[1] - 0.13, BERCE[2]], [0, 0, 0], () => {
    s.slab([[0.19, 0.045], [0.205, 0], [0.19, -0.045], [0.05, -0.12], [-0.03, -0.12], [-0.03, 0.12], [0.05, 0.12]], 0.018, FONTE);
    s.at([e * 0.009, 0.13, 0], [0, 0, (-e * Math.PI) / 2], () => s.loft([[0, 0.036, 0.036], [0.014, 0.036, 0.036], [0.018, 0.022, 0.022]], LAITON, 14));
    bolt(s, [e * 0.01, 0.02, 0.07], 0.012, [0, 0, (-e * Math.PI) / 2], NU); bolt(s, [e * 0.01, 0.02, -0.07], 0.012, [0, 0, (-e * Math.PI) / 2], NU);
  });
  s.box(0.34, 0.05, 0.2, FONTE, [-0.16, -0.14, BERCE[2]]);
  // La bouteille de vapeur, son tuyau, et le galet qui guide le câble à la gueule.
  s.at([0.07, -0.13, 0.02], AXE, () => s.loft([[-0.2, 0.015, 0.015], [-0.19, 0.04, 0.04], [-0.16, 0.05, 0.05], [0.12, 0.05, 0.05], [0.15, 0.04, 0.04], [0.16, 0.015, 0.015]], CUIVRE, 18));
  s.run([[0.07, -0.13, -0.17], [0.09, -0.12, -0.27], [0.09, -0.04, -0.33], [0.04, 0.02, -0.38]], 0.012, CUIVRE, 9);
  s.bar([-0.055, 0.125, 0.3], [0.055, 0.125, 0.3], 0.014, NU, 0.014, 10);
  for (const e of [-1, 1]) s.box(0.014, 0.07, 0.036, FONTE, [e * 0.055, 0.115, 0.3]);
  // Le fanal, dans sa cage, au bout d'un col de laiton.
  s.run([[-0.07, 0.05, 0.14], [-0.11, 0.08, 0.14], [-0.13, 0.12, 0.14], [FEU[0], FEU[1] - 0.05, FEU[2]]], 0.012, LAITON, 9);
  s.at(FEU, [0, 0, 0], () => {
    s.loft([[-0.06, 0.03, 0.03], [-0.052, 0.046, 0.046], [-0.036, 0.046, 0.046]], LAITON, 16); s.loft([[0.036, 0.05, 0.05], [0.044, 0.05, 0.05], [0.062, 0.03, 0.03], [0.07, 0.012, 0.012]], LAITON, 16);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; s.bar([Math.cos(a) * 0.045, -0.04, Math.sin(a) * 0.045], [Math.cos(a) * 0.045, 0.04, Math.sin(a) * 0.045], 0.0038, LAITON, 0.0038, 6); }
  });
});
/** Où passe le câble sur la potence : l'axe de la poulie du bout, celle du mât, et le tambour. Le crochet pend sous la première. */
export const POULIE: V3 = [0.055, 0.12, 0], RENVOI: V3 = [0.4, 0.16, 0.03], TAMBOUR: V3 = [0.37, -0.62, 0.17], LAMPE: V3 = [-0.02, 0.36, 0.03];
/** La potence : un mât de fonte à droite, son bras, une lampe, et le bâti du treuil. */
const potence = () => taille((s) => {
  const [mx, mz] = [0.46, 0];
  const pied = -0.99;
  s.loft([[pied, 0.075, 0.075, mx, mz], [-0.78, 0.066, 0.066, mx, mz], [0.16, 0.055, 0.055, mx, mz], [0.2, 0.066, 0.066, mx, mz], [0.24, 0.05, 0.05, mx, mz], [0.26, 0.02, 0.02, mx, mz]], FONTE, 20);
  s.at([mx, 0, mz], [0, 0, 0], () => { flange(s, -0.12, 0.092, FONTE, 7); flange(s, Math.max(-0.97, pied + 0.03), 0.12, FONTE, 7); s.loft([[-0.32, 0.066, 0.066], [-0.315, 0.074, 0.074], [-0.27, 0.074, 0.074], [-0.265, 0.066, 0.066]], LAITON, 18); });
  // Le bras : deux flasques, la poulie entre elles, une jambe de force.
  for (const e of [-1, 1]) {
    s.at([0, 0, e * 0.034], [0, Math.PI / 2, 0], () => s.slab([[0.075, 0.0], [0.17, 0.0], [0.205, 0.06], [0.25, 0.4], [0.25, 0.5], [0.11, 0.5], [0.12, 0.3]], 0.014, FONTE));
    for (const [x, y] of [[0.055, 0.12], [0.4, 0.16]]) s.at([x, y, e * 0.042], [(e * Math.PI) / 2, 0, 0], () => s.loft([[0, 0.026, 0.026], [0.012, 0.026, 0.026], [0.014, 0.016, 0.016], [0.022, 0.015, 0.015]], LAITON, 12));
    for (const x of [0.16, 0.26]) bolt(s, [x, 0.165, e * 0.041], 0.011, [(e * Math.PI) / 2, 0, 0], NU);
  }
  s.run([[mx - 0.03, -0.2, 0], [0.36, -0.06, 0], [0.24, 0.08, 0], [0.18, 0.13, 0]], 0.026, FONTE, 10);
  // La lampe de cabine, sur son col, au-dessus du berceau.
  s.run([[0.2, 0.2, 0.0], [0.19, 0.34, 0.01], [0.12, 0.44, 0.02], [0.03, 0.47, 0.03], [LAMPE[0], 0.445, LAMPE[2]]], 0.014, LAITON, 10);
  s.at(LAMPE, [0, 0, 0], () => {
    s.loft([[0.1, 0.018, 0.018], [0.09, 0.04, 0.04], [0.066, 0.052, 0.052], [0.05, 0.11, 0.11], [0.026, 0.136, 0.136], [0.022, 0.137, 0.137]], plate('#4b5a50', 0.5), 26);
    s.loft([[0.05, 0.05, 0.05], [0.042, 0.056, 0.056], [0.03, 0.056, 0.056]], LAITON, 16);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, [x, z] = [Math.cos(a), Math.sin(a)]; s.run([[x * 0.076, 0.035, z * 0.076], [x * 0.084, -0.02, z * 0.084], [x * 0.06, -0.075, z * 0.06], [0, -0.098, 0]], 0.0048, LAITON, 6); }
    s.run(Array.from({ length: 14 }, (_, i): V3 => [Math.cos((i / 14) * 6.283) * 0.084, -0.015, Math.sin((i / 14) * 6.283) * 0.084]), 0.0045, LAITON, 6, 1, true);
  });
  // Le bâti du treuil : deux joues, un petit cylindre à vapeur, un levier de frein.
  const [tx, ty, tz] = TAMBOUR;
  for (const e of [-1, 1]) s.at([tx + e * 0.155, ty, tz], [0, 0, 0], () => {
    s.slab([[0.06, 0.05], [0.075, 0], [0.06, -0.05], [-0.1, -0.2], [-0.19, -0.2], [-0.19, 0.12], [-0.12, 0.12]], 0.022, FONTE);
    s.at([e * 0.011, 0, 0], [0, 0, (-e * Math.PI) / 2], () => s.loft([[0, 0.046, 0.046], [0.02, 0.046, 0.046], [0.024, 0.03, 0.03]], LAITON, 16));
  });
  s.box(0.36, 0.03, 0.34, FONTE, [tx, ty - 0.2, tz - 0.04]);
  s.at([mx, ty - 0.1, mz], [0, 0, 0], () => flange(s, 0, 0.1, FONTE, 6));
  s.at([tx - 0.1, ty - 0.15, tz + 0.1], [0.9, 0, 0], () => { s.loft([[-0.06, 0.03, 0.03], [-0.055, 0.042, 0.042], [0.07, 0.042, 0.042], [0.075, 0.03, 0.03]], LAITON, 16); s.bar([0, 0.07, 0], [0, 0.15, 0], 0.01, NU); });
  s.run([[tx - 0.17, ty - 0.13, tz + 0.05], [tx - 0.185, ty + 0.05, tz + 0.12], [tx - 0.185, ty + 0.19, tz + 0.15]], 0.011, BRUNI, 8);
  s.at([tx - 0.185, ty + 0.21, tz + 0.153], [0, 0, 0], () => s.loft([[-0.03, 0.014, 0.014], [0, 0.021, 0.021], [0.025, 0.016, 0.016], [0.034, 0.006, 0.006]], CUIR, 10));
});
/** Le tambour, d'axe X : deux flasques à rayons, une couronne dentée, une manivelle. On doit voir qu'il tourne. */
const tambour = () => taille((s) => s.at([0, 0, 0], [0, 0, -Math.PI / 2], () => {
  s.loft([[-0.135, 0.066, 0.066], [0.135, 0.066, 0.066]], BRUNI, 18);
  for (const e of [-1, 1]) {
    s.run(Array.from({ length: 24 }, (_, i): V3 => [Math.cos((i / 24) * 6.283) * 0.15, e * 0.128, Math.sin((i / 24) * 6.283) * 0.15]), 0.013, FONTE, 8, 1, true);
    for (let i = 0; i < 6; i++) s.at([0, e * 0.128, 0], [0, (i / 6) * 6.283, 0], () => s.bar([0.05, 0, 0], [0.145, 0, 0], 0.013, i ? MAT : LAITON, 0.011, 7));
  }
  for (let i = 0; i < 26; i++) s.at([0, 0.128, 0], [0, (i / 26) * 6.283, 0], () => s.box(0.024, 0.022, 0.017, NU, [0.17, 0, 0]));
  s.box(0.16, 0.014, 0.03, LAITON, [0.07, -0.196, 0]);
  s.bar([0.14, -0.2, 0], [0.14, -0.29, 0], 0.015, CUIR, 0.017, 10);
  s.bar([0, -0.13, 0], [0, -0.2, 0], 0.02, NU, 0.02, 10);
}));
/** Les tours de câble, à part : leur rayon fond quand le câble file. */
const tours = () => taille((s) => {
  const n = 7, pts: V3[] = Array.from({ length: n * 12 + 1 }, (_, i) => [-0.107 + (i / (n * 12)) * 0.214, Math.cos((i / 12) * 6.283) * 0.1, Math.sin((i / 12) * 6.283) * 0.1]);
  s.run(pts, 0.0165, stuff('#8b8478', FAB.acier, 0.5), 8);
});
const poulie = () => taille((s) => s.at([0, 0, 0], AXE, () => {
  s.loft([[-0.02, 0.05, 0.05], [-0.02, 0.074, 0.074], [-0.014, 0.074, 0.074], [0, 0.058, 0.058], [0.014, 0.074, 0.074], [0.02, 0.074, 0.074], [0.02, 0.05, 0.05]], NU, 24);
  for (let i = 0; i < 4; i++) s.at([0, 0, 0], [0, (i / 4) * 6.283, 0], () => s.box(0.04, 0.046, 0.012, LAITON, [0.035, 0, 0]));
}));
/** Une mâchoire du berceau, charnière à l'origine, côté +X. Fermée, elle serre la tige ; ouverte, on voit bien qu'il n'y a rien dedans. */
const machoire = () => taille((s) => {
  s.at([0, 0, 0], [0, Math.PI / 2, 0], () => s.slab([[0.03, -0.02], [0.03, 0.03], [-0.02, 0.085], [-0.13, 0.1], [-0.2, 0.066], [-0.215, 0.034], [-0.17, 0.036], [-0.12, 0.062], [-0.05, 0.052], [-0.02, 0.0]], 0.05, stuff('#7a2f1c', 1, 0.6)));
  s.at([0.0, 0.004, 0], AXE, () => s.loft([[-0.036, 0.02, 0.02], [0.036, 0.02, 0.02]], LAITON, 12));
  s.box(0.014, 0.05, 0.058, CUIR, [0.04, -0.178, 0], [0, 0, 0.1]);
  bolt(s, [0.084, -0.1, 0.027], 0.012, AXE, NU);
});
const globe = () => new THREE.SphereGeometry(0.062, 20, 14).scale(1, 1.12, 1);
/** Un bout de câble d'un mètre, de rayon un : trois torons, un tiers de tour, pour que les bouts se suivent. */
const toron = () => taille((s) => { for (let i = 0; i < 3; i++) s.run(Array.from({ length: 4 }, (_, k): V3 => { const a = ((i + (k / 3) * 1) / 3) * 6.283; return [Math.cos(a) * 0.5, k / 3, Math.sin(a) * 0.5]; }), 0.56, stuff('#8d887e', FAB.acier, 0.5), 5, 1, false, 5); });
/** Un éclat du tonneau : une douve de tôle tordue. */
const eclat = () => taille((s) => s.grid([[0, 0.3], [0.004, 1], [0.35, 1.1], [0.7, 0.85], [0.996, 0.5], [1, 0.1]].map(([y, w], r) => Array.from({ length: 12 }, (_, i): V3 => {
  const a = (-i / 12) * 6.283, x = Math.cos(a) * 0.14 * w; return [x, (y - 0.5) * 0.62, Math.sin(a) * 0.016 + x * x * 3.4 + Math.sin(r * 1.7) * 0.05];
})), { ...plate('#6b3a22', 0.85) }));

export const formes = () => ({ corps: corps(), tubes: tubes(), fourche: fourche(), bouclier: bouclier(), cartouche: cartouche(), douille: douille(), crochet: crochet(), affut: affut(), potenceCourte: potence(), tambour: tambour(), tours: tours(), poulie: poulie(), machoire: machoire(), globe: globe(), toron: toron(), eclat: eclat(), braise: braise() });
export type Formes = ReturnType<typeof formes>;

/** La lueur des tubes chauds, posée dessus : rien au manchon, tout vers le bout. */
function braise() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < TUBES; i++) { const a = (i / TUBES) * 6.283; parts.push(new THREE.CylinderGeometry(0.0392, 0.0375, 0.73, 14, 12, true).translate(Math.cos(a) * CERCLE, 0.772, Math.sin(a) * CERCLE)); }
  const n = parts.reduce((t, g) => t + g.toNonIndexed().attributes.position.count, 0), pos = new Float32Array(n * 3), col = new Float32Array(n * 4);
  let at = 0;
  parts.forEach((g, k) => { const p = g.toNonIndexed().attributes.position; for (let i = 0; i < p.count; i++, at++) { pos.set([p.getX(i), p.getY(i), p.getZ(i)], at * 3); const u = (p.getY(i) - 0.42) / 0.72; const a = (k / TUBES) * 6.283, dehors = ((p.getX(i) - Math.cos(a) * CERCLE) * Math.cos(a) + (p.getZ(i) - Math.sin(a) * CERCLE) * Math.sin(a)) / 0.038, l = 0.62 + 0.38 * dehors; col.set([l, l * l, l * l * l, THREE.MathUtils.smoothstep(u, -0.05, 0.4)], at * 4); } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  return g.rotateX(Math.PI / 2);
}
