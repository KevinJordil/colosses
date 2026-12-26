import * as THREE from 'three';
import { FINISH, type V3 } from '../parts';
import { FAB } from './fabric';
import { armband, face, greasy, hang, lowerArm, lowerLeg, nape, pouch, soiled, swathe, upperArm, upperLeg, workBoot } from './garment';
import { glove } from './glove';
import { Sculpt, stuff, type Ring, type Stuff } from './sculpt';

// Les gens de la machine, taillés pour de vrai : adultes trapus, toile sale, cuir, fer. Cotes en mètres, pour un homme de `TALL`.
// Les mêmes morceaux servent à l'équipage du bord et au mécano qu'on embauche.

export { Sculpt, stuff, type Ring, type Shade, type Stuff } from './sculpt';
const SUIT = stuff('#49575c');
const SUIT2 = stuff('#786347');
const SUIT3 = stuff('#545941');
/** La toile de chacun des quatre. */
const CLOTH = [SUIT, SUIT2, SUIT3, stuff('#796d56')];
const TROUSERS = stuff('#39342d');
const HIDE = stuff('#4e3b2c', FAB.cuir, 0.32);
const HIDE2 = stuff('#3a281c', FAB.cuir, 0.4);
const BOOT = stuff('#2b201a', FAB.cuir, 0.35);
const SOLE = stuff('#14110f', FAB.cuir);
const WOOL = stuff('#4a4238', FAB.laine, 0.3);
const GLOVE = stuff('#664730', FAB.cuir, 0.3);
const SKIN = stuff('#8a614c', FAB.peau);
const HAIR = stuff('#1f1813', FAB.laine);
const RAG = stuff('#6b3226');
const CANVAS = stuff('#7d6c4e');
const STEEL = stuff('#6d6b67', FINISH.cast, 0.45);
const BARE = stuff('#6f6b66', FAB.acier, 0.36);
/** Du fer noir de forge, que la main polit. */
const FORGED = stuff('#4a4743', FAB.acier, 0.18);
/** La tôle du masque, noircie par les arcs. */
const SCORCHED = stuff('#2b2a29', FAB.acier, 0.3);
/** La tôle de la pelle, noire de charbon, polie par le tas. */
const PAN = stuff('#45413c', FAB.acier, 0.26);
const BLACK = stuff('#2a2826', FINISH.cast, 0.45);
const BRASS = stuff('#96713a', FINISH.brass, 0.4);
const RED = stuff('#6e2a1d', FINISH.painted, 0.6);
const GREY = stuff('#6f7476', FINISH.zinc, 0.55);
const WOOD = stuff('#6b4c2e', FAB.bois, 0.5);
const SOOT = new THREE.Color('#17120e');
const GLASS = stuff('#12100c', FAB.verre);
const TEAM: Stuff = { c: '#c4c4c4', f: FAB.toile, r: 0.4, team: true };

// ------------------------------------------------------------ Le squelette

export const TALL = 1.74;
export const BONES = {
  /** Hanche au-dessus de la semelle, et de l'axe. */
  hip: 0.872, hipX: 0.118,
  thigh: 0.4, shin: 0.38, ankle: 0.112,
  /** De la hanche à la taille, puis à l'épaule et au cou. */
  waist: 0.1, shoulder: 0.385, shoulderX: 0.213, neck: 0.455,
  arm: 0.285, forearm: 0.255,
  /** Du poignet au creux du poing. */
  grip: 0.116,
} as const;

/** Les morceaux d'un homme, dans l'ordre des matrices de `figure.ts`. */
export const PARTS = ['pelvis', 'torso', 'head', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'bootL', 'bootR', 'tool'] as const;
export type Part = (typeof PARTS)[number];
export const TOOLS = ['marteau', 'cle', 'chalumeau', 'burette', 'pelle'] as const;
export type Tool = (typeof TOOLS)[number];

/** Rayon du buste à cette hauteur : les lanières le suivent. */
export const CHEST: Ring[] = [[-0.03, 0.15, 0.108, 0, 0, 2.3], [0.06, 0.152, 0.112, 0, 0, 2.3], [0.16, 0.17, 0.122, 0, 0.004, 2.4], [0.26, 0.188, 0.132, 0, 0.008, 2.5], [0.34, 0.19, 0.128, 0, 0.002, 2.5], [0.405, 0.165, 0.108, 0, -0.006, 2.3], [0.445, 0.11, 0.085, 0, -0.008, 2.1], [0.475, 0.07, 0.068, 0, -0.004, 2]];
export function onChest(a: number, y: number, off: number): V3 {
  let i = 1;
  while (i < CHEST.length - 1 && CHEST[i][0] < y) i++;
  const [p, q] = [CHEST[i - 1], CHEST[i]];
  const t = THREE.MathUtils.clamp((y - p[0]) / (q[0] - p[0]), 0, 1);
  const mix = (n: 1 | 2 | 4 | 5) => (p[n] ?? 0) + ((q[n] ?? 0) - (p[n] ?? 0)) * t;
  const soft = (c: number) => Math.sign(c) * Math.abs(c) ** (2 / mix(5));
  return [soft(Math.sin(a)) * (mix(1) + off), y, soft(Math.cos(a)) * (mix(2) + off) + mix(4)];
}
/** Une lanière plate qui épouse le buste. */
export function strap(s: Sculpt, points: [angle: number, y: number][], wide: number, mat: Stuff, off = 0.006) {
  const dense: [number, number][] = [];
  for (let i = 1; i < points.length; i++) for (let k = 0; k < 4; k++) dense.push([points[i - 1][0] + ((points[i][0] - points[i - 1][0]) * k) / 4, points[i - 1][1] + ((points[i][1] - points[i - 1][1]) * k) / 4]);
  dense.push(points[points.length - 1]);
  const c = dense.map(([a, y]) => new THREE.Vector3(...onChest(a, y, off)));
  const rows = c.map((p, i) => {
    const along = c[Math.min(c.length - 1, i + 1)].clone().sub(c[Math.max(0, i - 1)]).normalize();
    const out = new THREE.Vector3(p.x, 0, p.z).normalize();
    const side = along.cross(out).normalize().multiplyScalar(wide / 2);
    const o = out.multiplyScalar(0.006);
    return [p.clone().add(side).add(o), p.clone().sub(side).add(o), p.clone().sub(side).sub(o), p.clone().add(side).sub(o)].map((q) => q.toArray() as V3);
  });
  s.grid(rows, { ...mat, r: 0.5 });
}

/** Le bassin, sa ceinture, et ce qu'on y pend. */
function pelvis(kind: number) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  s.loft([[-0.11, 0.07, 0.066, 0, -0.005], [-0.07, 0.136, 0.104, 0, -0.008, 2.3], [-0.01, 0.158, 0.118, 0, -0.01, 2.4], [0.06, 0.153, 0.112, 0, -0.004, 2.4], [0.12, 0.146, 0.106]], TROUSERS, 15, 0.03, greasy(0.3));
  s.loft([[0.052, 0.163, 0.121, 0, 0, 2.4], [0.056, 0.168, 0.126, 0, 0, 2.4], [0.1, 0.168, 0.126, 0, 0, 2.4], [0.104, 0.163, 0.121, 0, 0, 2.4]], HIDE2, 16);
  if (!Sculpt.rough) s.box(0.05, 0.042, 0.009, BRASS, [0.012, 0.078, 0.128]);
  s.at([0.168, 0.06, 0.03], [0, 1.35, 0], () => pouch(s, 0.085, 0.11, 0.042, HIDE, HIDE2, BRASS));
  s.at([-0.07, 0.06, -0.122], [0, 3.6, 0], () => pouch(s, 0.09, 0.09, 0.042, HIDE, HIDE2, BRASS));
  // Une clé passée dans la ceinture, un chiffon qui pend.
  s.bar([-0.176, 0.1, -0.02], [-0.186, -0.13, -0.035], 0.008, STEEL, 0.008, 6);
  s.box(0.03, 0.026, 0.06, STEEL, [-0.175, 0.112, -0.02]);
  s.loft([[-0.14, 0.034, 0.006, 0.07, -0.124], [-0.06, 0.028, 0.009, 0.075, -0.13], [0.06, 0.012, 0.012, 0.07, -0.124]], kind === 1 ? RAG : CANVAS, 8, 0.12, soiled(-0.14, 0.05, 0.4));
  // Le bas du tablier de cuir : court, pour s'agenouiller.
  if (kind === 0 || kind === 2) hang(s, -0.92, 0.92, [[0.1, 0.17, 0.13], [0.0, 0.182, 0.14], [-0.17, 0.19, 0.155]], HIDE, { flutes: 5, depth: 0.012, rag: 0.008, dust: 0.4, thick: 0.007 });
  return s.done();
}

function torso(kind: number) {
  const s = new Sculpt().stout(1.14, 1, 1.26);
  s.loft(CHEST, CLOTH[kind], 17, 0.04, greasy(0.5));
  nape(s, SKIN);
  // Un col de toile, sauf sous un foulard.
  if (kind !== 2) hang(s, 0.42, Math.PI * 2 - 0.42, [[0.425, 0.118, 0.098, 0, -0.004], [0.455, 0.09, 0.086, 0, 0.002], [0.495, 0.084, 0.09, 0, 0.004]], CLOTH[kind], { flutes: 3, depth: 0.004, rag: 0.002, dust: 0, thick: 0.007 });
  if (kind === 0) {
    // Bavette du tablier, tenue par une lanière au cou ; un mètre et une pointe dans la poche.
    hang(s, -0.92, 0.92, [[-0.02, 0.172, 0.133], [0.1, 0.18, 0.142, 0, 0.004], [0.23, 0.2, 0.15, 0, 0.008], [0.32, 0.196, 0.142]], HIDE, { flutes: 4, depth: 0.006, rag: 0, dust: 0.15, thick: 0.008 });
    for (const e of [-1, 1]) strap(s, [[e * 0.56, 0.3], [e * 0.75, 0.38], [e * 1.2, 0.445], [e * 2.4, 0.44], [e * 2.9, 0.3], [e * 2.4, 0.02]], 0.03, HIDE2, 0.016);
    const [x, , z] = onChest(0.3, 0.17, 0.026);
    s.box(0.075, 0.07, 0.01, HIDE2, [x, 0.17, z], [-0.05, 0.25, 0]);
    if (!Sculpt.rough) for (const [d, m] of [[-0.016, BARE], [0.012, WOOD]] as const) s.bar([x + d, 0.16, z + 0.004], [x + d * 1.2, 0.235 + d, z + 0.002], 0.005, m, 0.005, 6);
  }
  if (kind === 1) {
    // Deux bouteilles dans le dos : le gaz et l'oxygène du chalumeau.
    for (const [x, m, h] of [[0.064, RED, 0.4], [-0.064, GREY, 0.36]] as const) {
      s.loft([[-0.02, 0.044, 0.044, x, -0.19], [-0.01, 0.055, 0.055, x, -0.19], [0.01, 0.059, 0.059, x, -0.19], [h - 0.06, 0.059, 0.059, x, -0.19], [h - 0.025, 0.05, 0.05, x, -0.19], [h, 0.03, 0.03, x, -0.19], [h + 0.02, 0.019, 0.019, x, -0.19]], m, 14);
      s.loft([[h + 0.015, 0.02, 0.02, x, -0.19], [h + 0.062, 0.016, 0.016, x, -0.19]], BRASS, 9);
      s.bar([x - 0.026, h + 0.052, -0.19], [x + 0.026, h + 0.052, -0.19], 0.008, BRASS, 0.008, 6);
    }
    for (const y of [0.05, 0.28]) s.loft([[y, 0.13, 0.066, 0, -0.19, 3], [y + 0.024, 0.13, 0.066, 0, -0.19, 3]], BLACK, 14);
    s.box(0.2, 0.36, 0.016, BLACK, [0, 0.18, -0.132]);
    for (const e of [-1, 1]) strap(s, [[e * 2.6, 0.3], [e * 2.2, 0.42], [e * 1.2, 0.442], [e * 0.6, 0.38], [e * 0.62, 0.24], [e * 1.1, 0.12], [e * 2.2, 0.06]], 0.036, HIDE2, 0.01);
    // Le tuyau passe sous le bras et rejoint la ceinture.
    s.run([[-0.064, 0.4, -0.19], [-0.13, 0.42, -0.17], [-0.19, 0.3, -0.13], [-0.2, 0.14, -0.06], [-0.18, 0.02, 0.05]], 0.0085, stuff('#2a1c16', FAB.cuir), 6);
  }
  if (kind === 2) {
    // Veste de cuir ouverte sur la toile, foulard serré, une bandoulière.
    const coat: Ring[] = [[-0.05, 0.168, 0.128], [0.05, 0.166, 0.126], [0.16, 0.184, 0.136, 0, 0.004], [0.27, 0.201, 0.146, 0, 0.008], [0.35, 0.2, 0.14], [0.41, 0.172, 0.118, 0, -0.006], [0.45, 0.112, 0.094, 0, -0.008]];
    hang(s, 0.36, Math.PI * 2 - 0.36, coat, HIDE2, { flutes: 5, depth: 0.007, rag: 0.003, dust: 0.25, thick: 0.009 });
    strap(s, [[-2.4, 0.42], [-1.2, 0.44], [-0.5, 0.36], [0.4, 0.2], [1.3, 0.06], [2.4, 0.03]], 0.04, HIDE, 0.02);
    swathe(s, RAG, { y: 0.435, rx: 0.08, rz: 0.08, turns: 2, thick: 0.024, front: 0.016, seed: 3 });
  }
  if (kind === 3) {
    // Bretelles, et une couverture roulée en travers du dos.
    for (const e of [-1, 1]) strap(s, [[e * 0.62, 0.0], [e * 0.55, 0.2], [e * 0.62, 0.37], [e * 1.2, 0.443], [e * 2.3, 0.42], [e * 2.75, 0.2], [e * 2.8, 0.0]], 0.032, HIDE, 0.008);
    s.at([0, 0.2, -0.175], [0, 0, 1.25], () => {
      s.loft([[-0.205, 0.03, 0.03], [-0.2, 0.055, 0.055], [-0.1, 0.061, 0.061], [0, 0.063, 0.063], [0.1, 0.061, 0.061], [0.2, 0.055, 0.055], [0.205, 0.03, 0.03]], CANVAS, 13, 0.05, greasy(0.4));
      for (const y of [-0.11, 0.11]) s.loft([[y - 0.012, 0.064, 0.064], [y + 0.012, 0.064, 0.064]], HIDE2, 12);
    });
  }
  return s.done();
}

/** Calotte : ce qui couvre le crâne à partir d'une hauteur. */
const dome = (y: number, k: number, front = 0): Ring[] => [[y, 0.077 * k, 0.096 * k, 0, 0.012 + front], [y + 0.03, 0.0785 * k, 0.098 * k, 0, 0.01], [y + 0.056, 0.07 * k, 0.088 * k, 0, 0.007], [y + 0.076, 0.048 * k, 0.062 * k, 0, 0.004], [y + 0.086, 0.018 * k, 0.024 * k, 0, 0.002]];

export function goggles(s: Sculpt, y: number, z: number, tilt: number) {
  const round = Sculpt.mid ? 13 : 10;
  s.round = Sculpt.mid ? 11 : 4.6;
  s.at([0, y, z], [tilt, 0, 0], () => {
    for (const e of [-1, 1]) s.at([e * 0.034, 0, 0], [Math.PI / 2, 0, e * -0.22], () => {
      s.loft([[-0.022, 0.026, 0.023], [0.006, 0.026, 0.023]], HIDE2, round);
      s.loft([[0.002, 0.0275, 0.0245], [0.012, 0.0275, 0.0245]], BRASS, round);
      s.loft([[0.011, 0.0225, 0.0195], [0.0145, 0.02, 0.017]], GLASS, round);
    });
    s.bar([-0.012, 0, 0.004], [0.012, 0, 0.004], 0.006, BRASS, 0.006, 6);
  });
  s.round = 4.6;
}

/** Une vraie tête d'homme (garment.ts), et ce qu'il a dessus. */
function head(kind: number) {
  const s = new Sculpt().stout(1.12);
  if (kind === 1) {
    // Masque de soudeur baissé : une plaque pliée, une fente de verre noir. On ne voit de lui que la nuque et la mâchoire.
    s.loft([[0.045, 0.045, 0.05, 0, 0.03], [0.08, 0.063, 0.078, 0, 0.018], [0.13, 0.071, 0.09, 0, 0.008], [0.19, 0.073, 0.093, 0, 0.005], [0.225, 0.06, 0.078, 0, 0.003]], SKIN, 14, 0, (p) => (p[2] < 0 && p[1] > 0.085 ? [0.8, new THREE.Color('#1f1813'), 0.92] : 0.42));
    s.loft(dome(0.176, 1.045), HIDE2, 15, 0.02, greasy(0.4));
    s.loft([[0.186, 0.0835, 0.103, 0, 0.012], [0.19, 0.0855, 0.105, 0, 0.012], [0.21, 0.0855, 0.105, 0, 0.011], [0.214, 0.0835, 0.103, 0, 0.011]], BLACK, 16);
    const n = Sculpt.rough ? 5 : Sculpt.mid ? 7 : 13;
    const rows = [0.004, 0.02, 0.05, 0.1, 0.155, 0.2, 0.222, 0.228].map((y, r) => {
      const wide = [0.04, 0.058, 0.074, 0.084, 0.087, 0.083, 0.07, 0.06][r], far = [0.118, 0.13, 0.137, 0.139, 0.136, 0.128, 0.115, 0.104][r];
      const line = Array.from({ length: n }, (_, i) => (i / (n - 1) - 0.5) * 2);
      const point = (q: number, off: number): V3 => [q * (wide - off), y, 0.03 + (far - 0.03 - off) * (1 - Math.abs(q) ** 2.6)];
      return [...line.map((q) => point(q, 0)), ...line.reverse().map((q) => point(q, 0.005))];
    });
    s.grid(rows, SCORCHED, (p) => [1, SOOT, 0.5 * Math.max(0, Math.sin(p[0] * 47 + p[1] * 31) * Math.sin(p[1] * 53 - p[0] * 23))]);
    // L'arête du pli, et l'ourlet du bas.
    if (!Sculpt.rough) s.run([[-0.056, 0.018, 0.102], [-0.03, 0.006, 0.122], [0, 0.003, 0.124], [0.03, 0.006, 0.122], [0.056, 0.018, 0.102]], 0.0042, SCORCHED, 6);
    s.box(0.108, 0.05, 0.014, STEEL, [0, 0.157, 0.135]);
    s.box(0.09, 0.032, 0.006, GLASS, [0, 0.157, 0.1415]);
    for (const e of [-1, 1]) {
      s.at([e * 0.086, 0.188, 0.028], [0, 0, Math.PI / 2], () => s.loft([[-0.01, 0.014, 0.014], [0.01, 0.014, 0.014]], BRASS, 10));
      if (!Sculpt.rough && !Sculpt.mid) for (const y of [0.05, 0.1]) s.at([e * 0.056, y, y > 0.07 ? 0.1065 : 0.0985], [Math.PI / 2, 0, e * -0.95], () => s.turned([[0, 0.0055], [0.003, 0.0048], [0.0045, 0.0025]], STEEL, 8));
    }
    return s.done();
  }
  face(s, SKIN, HAIR, [0.5, 0, 0.3, 1][kind], true, [0.8, 0, 0.75, 0.7][kind]);
  if (kind === 0) {
    // Casquette de toile cirée, avachie, lunettes remontées dessus.
    s.loft([[0.188, 0.0785, 0.099, 0, 0.012], [0.192, 0.081, 0.1015, 0, 0.012], [0.212, 0.082, 0.1025, 0, 0.012], [0.216, 0.08, 0.1, 0, 0.012]], HIDE2, 16);
    s.loft([[0.208, 0.08, 0.1, 0, 0.012], [0.222, 0.092, 0.112, 0, 0.008], [0.24, 0.095, 0.113, 0, 0.004], [0.255, 0.083, 0.099, 0.003, 0.002], [0.263, 0.05, 0.062, 0.004, 0.002]], SUIT3, 15, 0.045, soiled(0.19, 0.27, 0.35));
    s.at([0, 0.193, 0.098], [0.3, 0, 0], () => s.loft([[-0.0035, 0.066, 0.05, 0, 0.01, 2.5], [0.0035, 0.066, 0.05, 0, 0.01, 2.5]], HIDE2, 15));
    s.loft([[0.214, 0.09, 0.11, 0, 0.009], [0.217, 0.0935, 0.1135, 0, 0.009], [0.229, 0.0965, 0.1155, 0, 0.007], [0.232, 0.094, 0.113, 0, 0.007]], HIDE2, 16);
    goggles(s, 0.226, 0.115, -0.3);
  }
  if (kind === 2) {
    // Serre-tête de cuir à oreillettes, lunettes sur les yeux.
    s.loft(dome(0.172, 1.045), HIDE, 16, 0.02, greasy(0.5));
    for (const e of [-1, 1]) {
      s.at([e * 0.0745, 0.14, 0.0], [0, 0, e * 0.05], () => s.loft([[-0.062, 0.004, 0.012], [-0.04, 0.008, 0.026], [0, 0.0105, 0.036], [0.04, 0.0095, 0.042]], HIDE, 11, 0.02));
      if (!Sculpt.rough) s.run([[e * 0.074, 0.085, 0.002], [e * 0.066, 0.055, 0.026], [e * 0.03, 0.032, 0.058], [0, 0.028, 0.066]], 0.0045, HIDE2, 6);
    }
    goggles(s, 0.157, 0.108, 0.02);
    s.loft([[0.148, 0.0795, 0.1, 0, 0.01], [0.151, 0.0815, 0.102, 0, 0.01], [0.164, 0.0815, 0.102, 0, 0.01], [0.167, 0.0795, 0.1, 0, 0.01]], HIDE2, 16);
  }
  if (kind === 3) {
    // Bonnet de laine roulé, demi-masque à cartouches : celui qui travaille dans la fumée.
    s.loft([[0.196, 0.077, 0.097, 0, 0.01], [0.225, 0.078, 0.098, 0, 0.006], [0.252, 0.066, 0.083, 0, 0.0], [0.27, 0.042, 0.054, 0, -0.006], [0.277, 0.016, 0.02, 0, -0.008]], WOOL, 16, 0.02, greasy(0.4));
    s.loft([[0.176, 0.0775, 0.0985, 0, 0.012], [0.18, 0.083, 0.104, 0, 0.012], [0.192, 0.086, 0.107, 0, 0.011], [0.206, 0.084, 0.105, 0, 0.01], [0.21, 0.078, 0.099, 0, 0.01]], WOOL, 16, 0.03, greasy(0.4));
    s.at([0, 0.09, 0.1], [Math.PI / 2 + 0.12, 0, 0], () => s.loft([[-0.03, 0.044, 0.043], [-0.006, 0.041, 0.039], [0.014, 0.031, 0.03], [0.024, 0.019, 0.018]], BOOT, 13));
    s.at([0, 0.084, 0.122], [Math.PI / 2 + 0.1, 0, 0], () => s.loft([[0, 0.016, 0.016], [0.011, 0.016, 0.016]], BRASS, 10));
    for (const e of [-1, 1]) {
      s.at([e * 0.046, 0.07, 0.104], [Math.PI / 2 + 0.2, 0, e * -0.75], () => {
        s.loft([[-0.006, 0.024, 0.024], [0.028, 0.024, 0.024]], GREY, 13);
        s.loft([[0.026, 0.019, 0.019], [0.031, 0.019, 0.019]], BLACK, 11);
      });
      if (!Sculpt.rough) s.run([[e * 0.04, 0.1, 0.098], [e * 0.0745, 0.118, 0.04], [e * 0.071, 0.128, -0.04], [0, 0.13, -0.09]], 0.005, HIDE2, 6);
    }
  }
  return s.done();
}

/** `e` : 1 à gauche, -1 à droite. */
function arm(kind: number, e: number) {
  const s = new Sculpt().stout(1.24, 1, 1.24);
  upperArm(s, e, kind === 2 ? HIDE2 : CLOTH[kind], 1.02);
  // Le brassard dit de quelle machine il est.
  armband(s, -0.115, 0.06, 0.065, Sculpt.rough ? 0.09 : 0.073, TEAM, e * 1.3, e > 0);
  return s.done();
}
function fore(kind: number) {
  const s = new Sculpt().stout(1.32, 1, 1.32);
  if (kind !== 3) return lowerArm(s, kind === 2 ? HIDE2 : CLOTH[kind], GLOVE, HIDE2, BRASS, 1.02).done();
  // Manche retroussée en bourrelet, avant-bras nu et noirci, gant court.
  s.loft([[0.034, 0.03, 0.033], [0.012, 0.05, 0.053, 0, -0.003], [-0.02, 0.054, 0.057], [-0.036, 0.059, 0.062], [-0.056, 0.059, 0.062], [-0.068, 0.05, 0.052]], CLOTH[kind], 13, 0.06, greasy(0.4));
  s.loft([[-0.25, 0.026, 0.031], [-0.2, 0.031, 0.036], [-0.14, 0.041, 0.044], [-0.09, 0.045, 0.048, 0, 0.003], [-0.05, 0.042, 0.045]], SKIN, 14, 0, (p) => [0.9, SOOT, 0.55 * THREE.MathUtils.clamp(Math.sin(p[1] * 63 + p[0] * 40) * Math.sin(p[2] * 71 - p[1] * 29) * 1.5 - 0.1, 0, 1)]);
  s.loft([[-0.268, 0.0265, 0.0305], [-0.24, 0.032, 0.0355], [-0.215, 0.0375, 0.041], [-0.21, 0.0385, 0.042]], GLOVE, 13, 0.02);
  return s.done();
}
/** Le poing fermé sur un manche qui file vers +Z : le même gant que les mains du capitaine, taillé plus gros. */
function hand(e: number) {
  const s = new Sculpt().stout(1.2);
  if (Sculpt.mid) s.at([0, 0, 0], [0, 0, 0], () => {
    // À dix pas : une paume, quatre doigts pliés, un pouce.
    s.loft([[0.02, 0.028, 0.03], [-0.02, 0.027, 0.034, -0.002], [-0.055, 0.021, 0.044, -0.01, 0.002, 2.6], [-0.09, 0.017, 0.046, -0.016, 0.002, 2.8], [-0.1, 0.01, 0.04, -0.018, 0.002, 2.6]], GLOVE, 10, 0, greasy(0.4));
    [-0.033, -0.011, 0.011, 0.032].forEach((z, i) => s.run([[-0.023, -0.092, z], [-0.021, -0.128 - 0.004 * (i % 3), z], [0.012, -0.134 - 0.003 * (i % 3), z], [0.024, -0.1, z]], 0.012, GLOVE, 6, 0.95));
    s.run([[0.008, -0.02, 0.018], [0.03, -0.064, 0.04], [0.0325, -0.1, 0.0515], [0.0145, -0.1255, 0.053]], 0.0135, GLOVE, 7);
  }, [-e, 1, 1]);
  if (Sculpt.mid) return s.done();
  if (!Sculpt.rough) return glove(s, e, { thick: 0.0155, step: 0.0082, leather: GLOVE, fine: false }).done();
  s.loft([[0.02, 0.028, 0.03], [-0.03, 0.028, 0.038, e * 0.002], [-0.08, 0.026, 0.047, e * 0.004, 0.004, 2.6], [-0.125, 0.026, 0.047, 0, 0.006, 2.6], [-0.15, 0.016, 0.038, 0, 0.006, 2.4]], GLOVE, 11, 0, greasy(0.4));
  return s.done();
}
function thigh(e: number) {
  const s = new Sculpt().stout(1.34, 0.93, 1.3);
  upperLeg(s, TROUSERS);
  // Une poche cousue d'un côté, une sangle de l'autre.
  if (e > 0) s.at([0.079, -0.13, 0.004], [0, 1.45, -0.06], () => pouch(s, 0.09, 0.13, 0.02, CANVAS, CANVAS, BRASS));
  else s.loft([[-0.205, 0.081, 0.088, 0, 0.003], [-0.202, 0.0845, 0.0915, 0, 0.003], [-0.172, 0.0865, 0.0935, 0, 0.002], [-0.169, 0.083, 0.09, 0, 0.002]], HIDE2, 13);
  return s.done();
}
function shin() {
  const s = new Sculpt().stout(1.4, 0.905, 1.36);
  lowerLeg(s, TROUSERS, BOOT, HIDE2, BRASS);
  // Genouillère de cuir, bombée, tenue par une bride.
  hang(s, -0.95, 0.95, [[0.052, 0.05, 0.064, 0, 0.004], [0.02, 0.066, 0.08, 0, 0.005], [-0.035, 0.069, 0.083, 0, 0.002], [-0.08, 0.063, 0.074, 0, 0.0]], HIDE, { edge: [0.2, 0.13], thick: 0.008, cols: Sculpt.rough || Sculpt.lean ? 5 : Sculpt.mid ? 7 : 11, rag: 0, dust: 0.5 });
  if (!Sculpt.rough) s.loft([[-0.02, 0.0665, 0.074, 0, -0.001], [-0.017, 0.069, 0.0765, 0, -0.001], [-0.004, 0.069, 0.0765, 0, 0], [-0.001, 0.0665, 0.074, 0, 0]], HIDE2, 13);
  return s.done();
}
/** Origine à la cheville ; la semelle est à `BONES.ankle` dessous. */
const boot = () => workBoot(new Sculpt().stout(1.3, 1, 1.22), BOOT, SOLE, BLACK).done();

/** Origine au creux du poing, manche vers +Z ; ce qui frappe regarde -Y. */
const TOOL: Record<Tool, () => THREE.BufferGeometry> = {
  marteau: () => {
    const s = new Sculpt();
    s.bar([0, 0, -0.13], [0, 0, 0.36], 0.0125, WOOD, 0.0115, 8);
    s.box(0.05, 0.12, 0.052, STEEL, [0, -0.012, 0.35]);
    s.at([0, -0.075, 0.35], [0, 0, 0], () => s.loft([[-0.022, 0.034, 0.034], [0.012, 0.031, 0.031]], BARE, 10));
    s.at([0, 0.066, 0.35], [0, 0, 0], () => s.loft([[-0.02, 0.026, 0.026], [0.03, 0.02, 0.012]], STEEL, 8));
    return s.done();
  },
  cle: () => {
    const s = new Sculpt();
    // Une clé à molette plus longue que son avant-bras : un manche forgé, creusé sur ses plats, une mâchoire qui coulisse.
    s.slab([[-0.014, -0.17], [0.014, -0.17], [0.016, 0.0], [0.021, 0.3], [0.03, 0.42], [-0.03, 0.42], [-0.021, 0.3], [-0.016, 0.0]], 0.017, FORGED);
    for (const x of [-1, 1]) s.slab([[-0.008, -0.12], [0.008, -0.12], [0.012, 0.36], [-0.012, 0.36]], 0.0015, BLACK).at([x * 0.0088, 0, 0.12], [0, 0, 0], () => s.box(0.0014, 0.013, 0.4, BLACK, [0, 0, 0]));
    s.at([0, 0, -0.185], [0, 0, Math.PI / 2], () => s.loft([[-0.0105, 0.031, 0.031], [-0.0085, 0.034, 0.034], [0.0085, 0.034, 0.034], [0.0105, 0.031, 0.031]], FORGED, 14));
    s.at([0, 0, -0.187], [0, 0, Math.PI / 2], () => s.loft([[-0.0112, 0.014, 0.014], [0.0112, 0.014, 0.014]], BLACK, 10));
    // La tête, d'une pièce avec la mâchoire du haut ; celle du bas a servi : ses mors brillent.
    s.slab([[-0.03, 0.41], [-0.052, 0.46], [-0.05, 0.515], [0.012, 0.525], [0.022, 0.535], [0.026, 0.6], [0.05, 0.605], [0.066, 0.575], [0.066, 0.49], [0.045, 0.43], [0.03, 0.41]], 0.03, FORGED);
    s.slab([[-0.055, 0.5], [-0.062, 0.575], [-0.05, 0.602], [-0.026, 0.6], [-0.022, 0.535], [0.0, 0.522], [-0.02, 0.49]], 0.024, FORGED);
    for (const [y, e] of [[0.0245, 1], [-0.0245, -1]] as const) s.box(0.027, 0.003, 0.055, BARE, [0, y, 0.57], [e * 0.03, 0, 0]);
    s.at([0, -0.036, 0.475], [Math.PI / 2, 0, 0], () => s.loft([[-0.016, 0.0165, 0.0165], [-0.013, 0.0185, 0.0185], [0.013, 0.0185, 0.0185], [0.016, 0.0165, 0.0165]], BRASS, 13));
    return s.done();
  },
  chalumeau: () => {
    const s = new Sculpt();
    s.bar([0, 0, -0.09], [0, 0, 0.1], 0.0155, BRASS, 0.0155, 10);
    s.bar([0.008, 0.012, 0.09], [0.004, 0.014, 0.26], 0.0055, BRASS, 0.0055, 6);
    s.bar([-0.008, -0.004, 0.09], [-0.002, 0.004, 0.26], 0.0055, STEEL, 0.0055, 6);
    s.run([[0, 0.009, 0.25], [0, 0.006, 0.3], [0, -0.018, 0.34], [0, -0.05, 0.365]], 0.009, BRASS, 8);
    s.bar([0, -0.045, 0.36], [0, -0.082, 0.385], 0.0125, BARE, 0.007, 8);
    for (const x of [-1, 1]) s.at([x * 0.02, 0.0, 0.085], [0, 0, Math.PI / 2], () => s.loft([[-0.006, 0.016, 0.016], [0.006, 0.016, 0.016]], RED, 8));
    s.run([[0, 0, -0.08], [0, -0.03, -0.13], [0.01, -0.12, -0.17], [0.03, -0.2, -0.13]], 0.0085, RED, 6);
    return s.done();
  },
  burette: () => {
    const s = new Sculpt();
    // Le ventre de la burette pend devant le poing ; un long bec.
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.12, 0.05, 0.05, 0, 0.065], [-0.112, 0.055, 0.055, 0, 0.065], [-0.04, 0.052, 0.052, 0, 0.065], [0.01, 0.022, 0.022, 0, 0.065], [0.03, 0.014, 0.014, 0, 0.065]], BRASS, 13);
      s.run([[0, 0.02, 0.065], [0, 0.075, 0.12], [0, 0.1, 0.24], [0, 0.085, 0.36]], 0.0065, STEEL, 7);
      s.run([[0, -0.1, 0.014], [0, -0.09, -0.012], [0, 0, -0.008], [0, 0.012, 0.045]], 0.0075, BLACK, 7);
    });
    return s.done();
  },
  pelle: () => {
    const s = new Sculpt();
    s.at([0, 0, 0.32], [0, 0, 0], () => {
      s.bar([0, 0, -0.36], [0, 0, 0.5], 0.0145, WOOD, 0.0145, 8);
      s.bar([0, 0, 0.42], [0, -0.01, 0.6], 0.019, STEEL, 0.017, 8);
      s.at([0, -0.02, 0.7], [0.12, 0, 0], () => {
        s.box(0.21, 0.012, 0.25, PAN, [0, 0, 0]);
        for (const x of [-1, 1]) s.box(0.012, 0.045, 0.22, PAN, [x * 0.102, 0.02, -0.01]);
        s.box(0.21, 0.05, 0.012, PAN, [0, 0.02, -0.12]);
      });
    });
    return s.done();
  },
};
/** Bout qui travaille, depuis le creux du poing, et sens où il appuie. */
export const TIP: Record<Tool, V3> = { marteau: [0, -0.097, 0.35], cle: [0, 0, 0.555], chalumeau: [0, -0.09, 0.39], burette: [0, -0.365, 0.083], pelle: [0, -0.04, 1.14] };

/** Quatre gaillards : le tôlier, le soudeur, le graisseur, celui des fumées. */
export const LOOKS = 4;
const made = new Map<string, THREE.BufferGeometry>();
const once = (name: string, make: () => THREE.BufferGeometry) => {
  const key = Sculpt.rough ? `${name}~` : Sculpt.mid ? `${name}${Sculpt.lean ? '=' : '-'}` : name;
  const old = made.get(key);
  // Commandée d'avance, mais pas encore taillée : celui qui la veut tout de suite la refait.
  if (old && (Sculpt.tape || old.attributes.position)) return old;
  const geo = make();
  made.set(key, geo);
  return geo;
};

/** La forme d'un morceau pour ce gaillard ; les mêmes servent partout. */
export function shape(part: Exclude<Part, 'tool'>, look: number): THREE.BufferGeometry {
  const e = part.endsWith('L') ? 1 : -1;
  switch (part) {
    case 'pelvis': return once(`pelvis${look}`, () => pelvis(look));
    case 'torso': return once(`torso${look}`, () => torso(look));
    case 'head': return once(`head${look}`, () => head(look));
    case 'armL': case 'armR': return once(`${part}${look}`, () => arm(look, e));
    case 'foreL': case 'foreR': return once(`fore${look}`, () => fore(look));
    case 'handL': case 'handR': return once(part, () => hand(e));
    case 'thighL': case 'thighR': return once(part, () => thigh(e));
    case 'shinL': case 'shinR': return once('shin', shin);
    default: return once('boot', boot);
  }
}
export const toolShape = (tool: Tool) => once(tool, TOOL[tool]);
