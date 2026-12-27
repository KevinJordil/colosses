import * as THREE from 'three';
import { bolt, cast, gauge, plate } from '../boarding/props';
import { FAB } from '../crew/fabric';
import { Sculpt, stuff } from '../crew/sculpt';
import type { V3 } from '../parts';
import { poing } from './poste-poing';

// Le monstre que je tiens : une sulfateuse de casse, montée comme un moteur de course. Un guidon, deux poings énormes, des pots
// d'échappement, un compresseur, une couronne de dents au bout. +Z devant, +X à ma gauche, l'origine sur l'axe des tubes, au droit du guidon.

const ACIER = stuff('#5e5b56', FAB.acier, 0.5), NU = stuff('#8b8780', FAB.acier, 0.66), BRUNI = stuff('#33302d', FAB.acier, 0.4);
const LAITON = stuff('#7d6236', FAB.laiton, 0.45), CUIVRE = stuff('#6b3f28', FAB.laiton, 0.4), GOMME = stuff('#1b1816', FAB.cuir, 0.3), PEINT = plate('#4c5148', 0.9), CUIR2 = stuff('#2c211a', FAB.cuir, 0.5);
const FONTE = cast('#34312d', 0.55), NOIR = stuff('#0b0a09'), TOLE = plate('#4a463c', 0.85), ROUILLE = plate('#5f3a24', 0.95), CHIFFON = stuff('#7b6a52', FAB.toile), POT = stuff('#4a3b32', FAB.acier, 0.75);
const AXE: V3 = [Math.PI / 2, 0, 0], TAU = Math.PI * 2;
const taille = (paint: (s: Sculpt) => void) => { const s = new Sculpt(); paint(s); return s.done(); };

export const TUBES = 6, CERCLE = 0.155, BOUT = 1.9;
/** Les poignées du guidon. */
export const POING: V3 = [0.43, 0.4, 0.0];
/** Où s'accroche le lance-grappin, à ma droite. */
export const BRIDE: V3 = [-0.54, 0.24, 0.5];
/** Le cadran de chaleur. */
export const CADRAN: V3 = [0.12, 0.325, 0.05], PENCHE = 0.62;
/** Le volant de la courroie : il tourne avec les tubes. */
export const VOLANT: V3 = [-0.1, 0.15, 0.045];
/** Les pots : du bloc vers le dehors, puis vers le haut. Le dernier point crache. */
export const POTS: V3[][] = [1, -1].flatMap((e) => [0, 1, 2].map((i): V3[] => { const z = 0.2 + i * 0.12; return [[e * 0.14, 0.04, z], [e * 0.21, 0.045, z], [e * 0.27, 0.09, z - 0.01], [e * 0.3, 0.17, z - 0.03], [e * 0.325, 0.25 - i * 0.012, z - 0.06]]; }));

/** Ce qui la fait vivre : capot riveté, réservoir sanglé, durites tressées, ressorts, soudures. */
function details(s: Sculpt) {
  // Le capot, derrière les trompes : deux tôles peintes qui se recouvrent, rivetées, une charnière au milieu.
  s.box(0.25, 0.012, 0.115, PEINT, [0, 0.142, 0.112], [0.02, 0, 0]);
  s.box(0.03, 0.02, 0.12, FONTE, [0, 0.15, 0.112]);
  for (const x of [-0.108, -0.055, 0.055, 0.108]) for (const z of [0.068, 0.156]) bolt(s, [x, 0.148, z], 0.0075, [0, 0, 0], NU);
  // Le réservoir, à droite du bloc : du cuivre cabossé, deux sangles, un bouchon à ailettes.
  s.at([-0.222, 0.095, 0.27], AXE, () => {
    s.loft([[-0.14, 0.02, 0.02], [-0.132, 0.05, 0.05], [-0.115, 0.064, 0.064], [0.115, 0.064, 0.064], [0.132, 0.05, 0.05], [0.14, 0.02, 0.02]], CUIVRE, 30);
    for (const y of [-0.075, 0.075]) s.loft([[y - 0.013, 0.063, 0.063], [y - 0.01, 0.069, 0.069], [y + 0.01, 0.069, 0.069], [y + 0.013, 0.063, 0.063]], FONTE, 30);
  });
  s.at([-0.222, 0.155, 0.2], [0, 0, 0], () => { s.turned([[0, 0.022], [0.012, 0.022], [0.016, 0.017], [0.026, 0.015], [0.03, 0.008]], LAITON, 16); s.box(0.05, 0.012, 0.008, LAITON, [0, 0.026, 0]); });
  // Les durites : du réservoir au collier, et du compresseur au collier. Un embout de laiton à chaque bout.
  const durite = (p: V3[], r: number) => { s.run(p, r, GOMME, 14); for (const q of [p[0], p[p.length - 1]]) s.at(q, AXE, () => s.loft([[-0.016, r * 0.9, r * 0.9], [-0.014, r * 1.32, r * 1.32], [0.014, r * 1.32, r * 1.32], [0.016, r * 0.9, r * 0.9]], LAITON, 8)); };
  durite([[-0.2, 0.13, 0.41], [-0.19, 0.2, 0.47], [-0.15, 0.25, 0.54], [-0.13, 0.225, 0.6]], 0.0155);
  durite([[0.085, 0.17, 0.46], [0.11, 0.235, 0.5], [0.15, 0.25, 0.55], [0.15, 0.215, 0.61]], 0.0155);
  durite([[0.05, 0.17, 0.47], [0.055, 0.25, 0.51], [0.07, 0.285, 0.56], [0.075, 0.25, 0.615]], 0.012);
  // Deux ressorts d'amortisseur, le long du bloc.
  for (const e of [-1, 1]) {
    s.bar([e * 0.1, 0.135, 0.42], [e * 0.1, 0.165, 0.58], 0.009, NU, 0.009, 10);
    s.run(Array.from({ length: 64 }, (_, i): V3 => { const q = (i / 8) * TAU, u = i / 63; return [e * 0.1 + Math.cos(q) * 0.018, 0.137 + 0.026 * u + Math.sin(q) * 0.018, 0.43 + 0.13 * u]; }), 0.0042, ACIER, 6);
  }
  // Une couture de soudure sur l'arête du bloc.
  for (const e of [-1, 1]) for (let i = 0; i < 26; i++) s.at([e * 0.139, 0.094 - (i < 4 ? (4 - i) * 0.012 : 0), 0.06 + i * 0.0145], [0, 0, 0], () => s.turned([[-0.006, 0.004], [0, 0.0085], [0.005, 0.004]], NU, 7));
}

const corps = () => taille((s) => {
  // Le bloc, en tôles boulonnées l'une sur l'autre, jamais tout à fait d'équerre.
  s.slab([[-0.17, 0.05], [0.09, 0.05], [0.135, 0.1], [0.135, 0.44], [0.1, 0.53], [-0.13, 0.53], [-0.18, 0.44]], 0.28, FONTE);
  details(s);
  for (const e of [-1, 1]) {
    s.box(0.022, 0.2, 0.26, e > 0 ? ROUILLE : TOLE, [e * 0.148, -0.035, 0.2], [0.03 * e, 0, 0]);
    s.box(0.022, 0.17, 0.2, e > 0 ? TOLE : ROUILLE, [e * 0.156, -0.02, 0.4], [-0.05, 0, 0]);
    for (const [y, z] of [[0.045, 0.09], [-0.11, 0.09], [0.045, 0.31], [-0.11, 0.31], [0.045, 0.47], [-0.08, 0.47]]) bolt(s, [e * 0.166, y, z], 0.015, [0, 0, (-e * Math.PI) / 2], NU);
  }
  // Le compresseur : un caisson à ailettes, et ses trois trompes de laiton.
  s.box(0.21, 0.05, 0.3, FONTE, [0, 0.155, 0.32]);
  for (let i = 0; i < 9; i++) s.box(0.225, 0.034, 0.011, ACIER, [0, 0.182, 0.2 + i * 0.03]);
  for (const x of [-0.108, 0.108]) for (const z of [0.2, 0.32, 0.44]) bolt(s, [x, 0.18, z], 0.013, [0, 0, 0], NU);
  for (const z of [0.23, 0.32, 0.41]) s.at([0, 0.185, z], [-0.1, 0, 0], () => {
    s.loft([[0, 0.03, 0.03], [0.014, 0.03, 0.03], [0.026, 0.044, 0.044], [0.03, 0.044, 0.044], [0.024, 0.032, 0.032], [0.008, 0.024, 0.024]], LAITON, 20);
    s.turned([[0.012, 0.027]], NOIR, 14);
  });
  // La plaque du dos, et la colonne du guidon.
  s.box(0.31, 0.26, 0.026, TOLE, [0, -0.03, 0.045], [0, 0, 0.02]);
  for (const x of [-1, 1]) for (const y of [-0.13, 0.07]) bolt(s, [x * 0.132, y, 0.03], 0.017, [-Math.PI / 2, 0, 0], NU);
  for (const e of [-1, 1]) s.run([[e * 0.1, 0.02, 0.07], [e * 0.13, 0.15, 0.04], [e * 0.17, 0.29, 0.015], [e * 0.2, 0.345, 0.008]], 0.026, FONTE, 14);
  s.run([[POING[0] + 0.19, POING[1] - 0.012, -0.025], [POING[0], POING[1], 0], [0.27, 0.39, 0.004], [0.16, 0.31, 0.012], [0, 0.285, 0.016], [-0.16, 0.31, 0.012], [-0.27, 0.39, 0.004], [-POING[0], POING[1], 0], [-POING[0] - 0.19, POING[1] - 0.012, -0.025]], 0.023, NU, 14);
  // Les gardes : une lame de tôle par main, dentée, trouée.
  for (const e of [-1, 1]) {
    // Le manchon de cuir, ses bagues, la bande de chiffon.
    s.at([e * POING[0], POING[1], 0], [0, 0, (-e * Math.PI) / 2], () => {
      s.loft([[-0.17, 0.03, 0.03], [-0.165, 0.036, 0.036], [0.15, 0.036, 0.036], [0.155, 0.03, 0.03]], CUIR2, 16, 0.02);
      for (const y of [-0.21, 0.165]) s.loft([[y - 0.012, 0.03, 0.03], [y - 0.009, 0.045, 0.045], [y + 0.009, 0.045, 0.045], [y + 0.012, 0.03, 0.03]], LAITON, 18);
    });
    for (let i = 0; i < 4; i++) s.at([e * (0.2 + i * 0.016), 0.341 + i * 0.012, 0.009], [0, 0.12 * (i % 2 ? 1 : -1), Math.PI / 2 + e * 0.6], () => s.loft([[-0.011, 0.026, 0.026], [-0.007, 0.0305, 0.0305], [0.007, 0.0305, 0.0305], [0.011, 0.026, 0.026]], CHIFFON, 12, 0.05));
  }
  // Le collier qui serre les tubes, ses boulons, et la chaîne jetée autour.
  s.at([0, 0, 0], AXE, () => {
    s.loft([[0.46, 0.15, 0.15], [0.52, 0.225, 0.225], [0.54, 0.25, 0.25], [0.57, 0.252, 0.252], [0.577, 0.236, 0.236], [0.69, 0.236, 0.236], [0.697, 0.254, 0.254], [0.735, 0.254, 0.254], [0.745, 0.24, 0.24], [0.745, 0.227, 0.227], [0.66, 0.225, 0.225]], FONTE, 34);
    // Le dos du collier : des nervures de fonderie et un cercle de rivets, jamais une grande face nue.
    for (let i = 0; i < 16; i++) s.at([0, 0, 0], [0, (i / 16) * TAU, 0], () => { s.run([[0.158, 0.462, 0], [0.19, 0.488, 0], [0.226, 0.512, 0], [0.247, 0.535, 0]], 0.0085, ACIER, 8); s.at([0.2, 0.494, 0.034], [0, 0, 0.62], () => s.turned([[-0.004, 0.0095], [0.005, 0.0088], [0.009, 0.005]], LAITON, 9)); });
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; bolt(s, [Math.cos(a) * 0.241, 0.74, Math.sin(a) * 0.241], 0.015, [0, 0, 0], NU); }
  });
  const n = 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, r = 0.256, plat = i % 2;
    s.at([Math.cos(a) * r, Math.sin(a) * r, 0.633 + 0.014 * Math.sin(a * 2 + 1)], [0, 0, a + Math.PI / 2], () => s.run(Array.from({ length: 8 }, (_, k): V3 => { const q = (k / 8) * TAU, u = Math.cos(q) * 0.04, v = Math.sin(q) * 0.021; return plat ? [u, v, 0] : [u, 0, v]; }), 0.0095, ACIER, 7, 1, true));
  }
  // Trois pointes soudées sur le collier.
  for (const a of [0.2, 0.75, 2.39, 2.94]) s.at([0, 0, 0.555], [0, 0, a - Math.PI / 2], () => s.loft([[0.24, 0.022, 0.022], [0.255, 0.022, 0.022], [0.33, 0.0015, 0.0015]], NU, 10));
  // Les pots d'échappement, leur bride, leur bout noirci.
  for (const p of POTS) {
    s.run(p, 0.0235, POT, 16);
    const e = Math.sign(p[0][0]);
    s.at([e * 0.168, p[0][1], p[0][2]], [0, 0, Math.PI / 2], () => s.loft([[-0.008, 0.038, 0.038], [0.008, 0.038, 0.038]], FONTE, 14));
    const [x, y, z] = p[4], [, y3, z3] = p[3];
    s.at([x, y, z], [Math.atan2(z - z3, y - y3), 0, 0], () => { s.loft([[-0.03, 0.0245, 0.0245], [-0.026, 0.029, 0.029], [0.006, 0.0295, 0.0295], [0.008, 0.022, 0.022], [-0.02, 0.02, 0.02]], BRUNI, 16); s.turned([[-0.012, 0.0215]], NOIR, 12); });
  }
  // Le cadran.
  s.at(CADRAN, [PENCHE, Math.PI / 2, 0], () => gauge(s, 0.052, true));
  s.run([[CADRAN[0] - 0.02, 0.1, 0.08], [CADRAN[0], 0.2, 0.1], [CADRAN[0], CADRAN[1] - 0.02, CADRAN[2] + 0.03]], 0.014, LAITON, 9);
  // L'entrée de la bande.
  s.box(0.09, 0.13, 0.2, ACIER, [0.19, -0.06, 0.4]); s.box(0.02, 0.17, 0.23, TOLE, [0.235, -0.06, 0.4], [0, 0, 0.06]);
  // Le bras de ferraille qui porte le lance-grappin.
  const [bx, by, bz] = BRIDE;
  s.bar([-0.13, -0.06, bz - 0.06], [bx + 0.02, by - 0.17, bz - 0.06], 0.028, FONTE, 0.028, 12);
  s.bar([-0.13, -0.14, bz - 0.16], [bx + 0.03, by - 0.18, bz - 0.12], 0.018, NU, 0.018, 10);
  s.box(0.17, 0.045, 0.26, ROUILLE, [bx, by - 0.17, bz - 0.06], [0, 0, 0.04]);
  for (const z of [-0.16, 0.04]) for (const x of [-0.06, 0.06]) bolt(s, [bx + x, by - 0.145, bz + z], 0.014, [0, 0, 0], NU);
  for (const z of [-0.14, 0.03]) s.box(0.06, 0.12, 0.03, FONTE, [bx, by - 0.12, bz + z]);
});

/** Les tubes et la couronne : ils tournent autour de Z. */
const tubes = () => taille((s) => s.at([0, 0, 0], AXE, () => {
  s.bar([0, 0.5, 0], [0, BOUT - 0.1, 0], 0.07, BRUNI, 0.06, 16);
  for (let i = 0; i < TUBES; i++) {
    const a = (i / TUBES) * TAU, [x, z] = [Math.cos(a) * CERCLE, Math.sin(a) * CERCLE];
    s.at([x, 0, z], [0, 0, 0], () => {
      s.loft([[0.6, 0.066, 0.066], [0.78, 0.066, 0.066], [0.81, 0.057, 0.057], [BOUT - 0.2, 0.055, 0.055], [BOUT - 0.19, 0.069, 0.069], [BOUT - 0.012, 0.069, 0.069], [BOUT, 0.062, 0.062], [BOUT, 0.041, 0.041], [BOUT - 0.05, 0.038, 0.038]], ACIER, 16);
      s.turned([[BOUT - 0.04, 0.04]], NOIR, 12);
    });
  }
  for (const y of [0.95, 1.3]) {
    s.loft([[y - 0.034, 0.222, 0.222], [y - 0.026, 0.234, 0.234], [y + 0.026, 0.234, 0.234], [y + 0.034, 0.222, 0.222]], y < 1 ? FONTE : TOLE, 30);
    for (let i = 0; i < TUBES; i++) s.at([0, y, 0], [0, -((i + 0.5) / TUBES) * TAU, 0], () => bolt(s, [0.232, 0, 0], 0.021, [0, 0, -Math.PI / 2], NU));
  }
  // La couronne : une lame de scie circulaire, soudée au bout.
  const y = BOUT - 0.11, dents = 14;
  s.loft([[y - 0.022, 0.222, 0.222], [y - 0.014, 0.236, 0.236], [y + 0.014, 0.236, 0.236], [y + 0.022, 0.222, 0.222]], ROUILLE, 30);
  for (let i = 0; i < dents; i++) s.at([0, y, 0], [0, (i / dents) * TAU, 0], () => s.at([0.232, 0, 0], [0, 0, -Math.PI / 2], () => s.loft([[0, 0.014, 0.042], [0.018, 0.012, 0.037, 0, 0.005], [0.062, 0.0015, 0.003, 0, 0.034]], NU, 8)));
}));

const volant = () => taille((s) => s.at([0, 0, 0], AXE, () => {
  s.loft([[-0.014, 0.05, 0.05], [-0.014, 0.066, 0.066], [-0.006, 0.066, 0.066], [0, 0.06, 0.06], [0.006, 0.066, 0.066], [0.014, 0.066, 0.066], [0.014, 0.05, 0.05]], NU, 26);
  for (let i = 0; i < 5; i++) s.at([0, 0, 0], [0, (i / 5) * TAU, 0], () => s.box(0.05, 0.014, 0.014, i ? FONTE : LAITON, [0.03, 0, 0]));
  s.loft([[-0.024, 0.012, 0.012], [-0.022, 0.018, 0.018], [0.02, 0.018, 0.018]], LAITON, 12);
}));
const aiguille = () => taille((s) => { s.box(0.004, 0.048, 0.006, stuff('#8a2418'), [0.045, 0.017, 0]); s.at([0.044, 0, 0], [0, 0, -Math.PI / 2], () => s.loft([[-0.002, 0.009, 0.009], [0.005, 0.008, 0.008]], LAITON, 10)); });

/** Ma main blindée et son avant-bras, serrés sur le guidon. */
const bras = (e: number) => taille((s) => poing(s, e));
/** Une cartouche de la bande, grosse comme un poing. */
const cartouche = () => taille((s) => s.at([0, 0, 0], AXE, () => {
  s.turned([[-0.12, 0.021], [-0.11, 0.025], [0.055, 0.024], [0.072, 0.017], [0.09, 0.017]], stuff('#8a6a34', FAB.laiton, 0.6), 12);
  s.turned([[0.09, 0.0155], [0.125, 0.012], [0.15, 0.002]], CUIVRE, 10);
  s.box(0.056, 0.03, 0.018, BRUNI, [0.004, -0.045, 0]); s.box(0.056, 0.03, 0.018, BRUNI, [0.004, 0.03, 0]);
}));

/** Une peau un rien plus grosse, qui rougit : les tubes d'un côté, les pots de l'autre. */
function peau(parts: { g: THREE.BufferGeometry; alpha: (x: number, y: number, z: number) => number }[]) {
  // Plus vive dessus que sur les flancs : le tube reste rond.
  const pos: number[] = [], col: number[] = [];
  for (const { g, alpha } of parts) { const { position: p, normal: n } = g.toNonIndexed().attributes; for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], l = 0.52 + 0.48 * Math.max(-1, n.getY(i) * 0.75 - n.getZ(i) * 0.66); pos.push(x, y, z); col.push(l, l * l, l * l * l, alpha(x, y, z)); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  return g;
}
const lisse = THREE.MathUtils.smoothstep;
const braise = () => peau(Array.from({ length: TUBES }, (_, i) => { const a = (i / TUBES) * TAU; return { g: new THREE.CylinderGeometry(0.0566, 0.0585, BOUT - 1.01, 20, 14, true).rotateX(Math.PI / 2).translate(Math.cos(a) * CERCLE, Math.sin(a) * CERCLE, (BOUT + 0.63) / 2), alpha: (_x, _y, z) => lisse(z, 0.78, 1.2) }; }));
const pots = () => peau(POTS.map((p) => ({ g: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(...v)), false, 'centripetal'), 22, 0.0246, 14), alpha: (x, y) => 0.85 * lisse(Math.abs(x) + y, 0.24, 0.5) as number }) as { g: THREE.BufferGeometry; alpha: (x: number, y: number, z: number) => number }).concat(
  // Entre les ailettes du compresseur, on voit le feu.
  Array.from({ length: 8 }, (_, i) => ({ g: new THREE.BoxGeometry(0.2, 0.004, 0.018).translate(0, 0.183, 0.215 + i * 0.03), alpha: () => 0.95 }))));

export const monstre = () => ({ corps: corps(), tubes: tubes(), volant: volant(), aiguille: aiguille(), gauche: bras(1), droite: bras(-1), cartouche: cartouche(), braise: braise(), pots: pots() });
