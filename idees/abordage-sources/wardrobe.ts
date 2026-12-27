import * as THREE from 'three';
import { cock, drum, DRUM, hammer, BORE, MUZZLE as MOUTH, revolver } from '../crew/arsenal';
import { CHEST, goggles, onChest, PARTS, Sculpt, shape, strap, stuff, toolShape, type Ring, type Stuff } from '../crew/body';
import { sound } from '../crew/sculpt';
import { armband, face, greasy, hang, lowerArm, lowerLeg, nape, pouch, soiled, swathe, upperArm, upperLeg } from '../crew/garment';
import { FAB } from '../crew/fabric';
import { FINISH, type V3 } from '../parts';

// Le vestiaire : chaque métier est un homme du bord (src/crew/body.ts), avec ses habits, son outil, et une forme qu'on reconnaît de loin.
// Tireur : un long manteau, un grand chapeau, un fusil plus haut que lui. Abordeur : une armoire en tôle derrière une porte de chaudière.
// Pillard : une capuche et un sac énorme. Mécano : un masque de soudeur et deux bouteilles. Et le capitaine, qui sort pour l'abordage.

export type Trade = 'tireur' | 'abordeur' | 'pillard' | 'mecano' | 'capitaine';

/** Les morceaux de tout le monde, puis ce que chaque métier porte en plus : à la main ou sur le dos, trois pans de toile, et deux épaulières. */
export const LIMBS = [...PARTS, 'gear', 'tailL', 'tailR', 'back', 'capL', 'capR'] as const;
export type Limb = (typeof LIMBS)[number];
export const N = LIMBS.length;
export const AT = Object.fromEntries(LIMBS.map((l, i) => [l, i])) as Record<Limb, number>;

/** Le peuple qu'on habille : les Suies, noirs et trapus, ou les Haubans, grands, en ciré vert-de-gris. */
const WHO = new URLSearchParams(globalThis.location?.search ?? '').get('peuple');
const [SUIES, HAUBANS] = [WHO === 'suies', WHO === 'haubans'];
const TEAM: Stuff = { c: '#c4c4c4', f: FAB.toile, r: 0.4, team: true };
/** La même couleur sur de la tôle : elle s'écaille. */
const PLATE: Stuff = { c: '#b4b4b4', f: FINISH.painted, r: 0.6, team: true };
const TROUSERS = stuff(HAUBANS ? '#8f8262' : SUIES ? '#211d1a' : '#39342d');
const SUIT = stuff(HAUBANS ? '#56736d' : SUIES ? '#2b2622' : '#4b4336');
const COAT = stuff(HAUBANS ? '#38524f' : SUIES ? '#1c1917' : '#30281f');
const DUSTER = stuff(HAUBANS ? '#486963' : SUIES ? '#2a2521' : '#5a4a35', FAB.toile, 0.3);
const HIDE = stuff(HAUBANS ? '#4f6f68' : SUIES ? '#3a2519' : '#4e3b2c', FAB.cuir, 0.32);
const HIDE2 = stuff(HAUBANS ? '#5f4830' : SUIES ? '#241913' : '#3a281c', FAB.cuir, 0.4);
const BOOT = stuff(HAUBANS ? '#33271c' : SUIES ? '#181310' : '#2b201a', FAB.cuir, 0.35);
const GLOVE = stuff(HAUBANS ? '#7d6845' : SUIES ? '#442a1c' : '#664730', FAB.cuir, 0.3);
const RAG = stuff(HAUBANS ? '#7c4a2c' : SUIES ? '#6b3520' : '#6b3226');
const BONE = stuff(HAUBANS ? '#a89a74' : SUIES ? '#463829' : '#8f7d5e');
const FELT = stuff(HAUBANS ? '#8f6d2f' : SUIES ? '#1f1b18' : '#4a3b2a', FAB.laine, 0.2);
const CANVAS = stuff(HAUBANS ? '#9c8d66' : SUIES ? '#3a3027' : '#7d6c4e');
const SACK = stuff(HAUBANS ? '#8f8262' : SUIES ? '#332b23' : '#75603f', FAB.laine, 0.2);
const ROPE = stuff('#7d6742', FAB.corde);
const STEEL = stuff(HAUBANS ? '#738a80' : SUIES ? '#47423e' : '#6d6b67', FINISH.cast, 0.45);
const BARE = stuff('#8d8a86', FAB.acier, 0.5);
const BLACK = stuff('#2a2826', FINISH.cast, 0.45);
const BRASS = stuff('#96713a', FINISH.brass, 0.4);
const RUST = stuff(HAUBANS ? '#6d5a40' : SUIES ? '#4a3226' : '#6a4631', FINISH.painted, 0.78);
const WOOD = stuff('#6b4c2e', FAB.bois, 0.5);
const GLASS = stuff('#12100c', FAB.verre);
const SKIN = stuff('#8a614c', FAB.peau);
const HAIR = stuff('#1f1813', FAB.laine);
const GREYING = stuff('#463e36', FAB.laine);
const THREAD = stuff('#8f7a54', FAB.corde);
const EMBER: Stuff = { c: '#5a2d08', lit: true };

// ------------------------------------------------------------ Des morceaux pour plusieurs

/** La couleur d'un camp se lit aussi de loin : ce qu'elle couvre s'élargit quand il n'est plus que quelques points. */
const signal = (near: number, far: number) => (Sculpt.rough ? far : near);

function hips(belt: Stuff, extra?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  s.loft([[-0.11, 0.07, 0.066, 0, -0.005], [-0.07, 0.136, 0.104, 0, -0.008, 2.3], [-0.01, 0.158, 0.118, 0, -0.01, 2.4], [0.06, 0.153, 0.112, 0, -0.004, 2.4], [0.12, 0.146, 0.106]], TROUSERS, 15, 0.03, greasy(0.3));
  s.loft([[0.052, 0.163, 0.121, 0, 0, 2.4], [0.056, 0.168, 0.126, 0, 0, 2.4], [0.1, 0.168, 0.126, 0, 0, 2.4], [0.104, 0.163, 0.121, 0, 0, 2.4]], belt, 16);
  if (!Sculpt.rough) {
    s.run([[-0.02, 0.055, 0.13], [0.035, 0.055, 0.13], [0.035, 0.101, 0.13], [-0.02, 0.101, 0.13]].flatMap(([x, y, z], i, all): V3[] => { const [x2, y2] = all[(i + 1) % 4]; return [[x * 0.98, y, z], [(x + x2) / 2, (y + y2) / 2, z]]; }), 0.0042, BRASS, 6, 1, true);
    s.bar([-0.02, 0.078, 0.133], [0.034, 0.078, 0.134], 0.003, BRASS, 0.003, 5);
  }
  extra?.(s);
  return s.done();
}
/** Manche ; `more` : ce qui couvre l'épaule. */
function sleeve(e: number, cloth: Stuff, wide: number, more?: (s: Sculpt, e: number) => void) {
  const s = new Sculpt().stout(1.24, 1, 1.24);
  upperArm(s, e, cloth, wide);
  more?.(s, e);
  return s.done();
}
function forearm(cloth: Stuff, wide: number, extra?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.32, 1, 1.32);
  lowerArm(s, cloth, GLOVE, HIDE2, BRASS, wide);
  extra?.(s);
  return s.done();
}
function thigh(e: number, wide: number, extra?: (s: Sculpt, e: number) => void) {
  const s = new Sculpt().stout(1.34, 0.93, 1.3);
  upperLeg(s, TROUSERS, wide);
  extra?.(s, e);
  return s.done();
}
function shin(wide: number, extra?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.4, 0.905, 1.36);
  lowerLeg(s, TROUSERS, BOOT, HIDE2, BRASS, wide);
  extra?.(s);
  return s.done();
}

// ------------------------------------------------------------ Le tireur

/** Le manteau s'ouvre devant ; ses pans suivent les genoux. */
const skirt = (long: number): Ring[] => [[0.105, 0.166, 0.13], [0.02, 0.183, 0.141], [-0.14, 0.206, 0.158, 0, 0.002], [-0.34, 0.226, 0.184, 0, 0.002], [-long, 0.24, 0.206]];
function tail(from: number, to: number, mat: Stuff, long: number, seed: number) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  hang(s, from, to, skirt(long), mat, { flutes: 8, depth: 0.034, rag: 0.045, dust: 0.75, seed, thick: 0.009 });
  return s.done();
}
const greatcoat = (mat: Stuff, long: number): Partial<Record<Limb, () => THREE.BufferGeometry>> => ({
  tailL: () => tail(0.1, 1.9, mat, long, 1),
  tailR: () => tail(-1.9, -0.1, mat, long, 2),
  back: () => tail(1.72, Math.PI * 2 - 1.72, mat, long * 1.05, 3),
});
/** Le buste d'un long manteau : la toile tire sur les épaules et casse à la taille ; le devant croise, boutonné. */
function coat(s: Sculpt, mat: Stuff, button: Stuff) {
  s.loft([[-0.04, 0.156, 0.118, 0, 0, 2.3], [0.05, 0.158, 0.119, 0, 0, 2.3], [0.15, 0.177, 0.131, 0, 0.003, 2.4], [0.26, 0.194, 0.141, 0, 0.006, 2.5], [0.34, 0.193, 0.134, 0, 0, 2.5], [0.395, 0.166, 0.112, 0, -0.008, 2.3], [0.43, 0.118, 0.089, 0, -0.01, 2.1], [0.462, 0.072, 0.07, 0, -0.004, 2]], mat, 18, 0.028, greasy(0.25));
  if (Sculpt.rough) return s;
  // Le pan qui recouvre l'autre, et sa couture.
  const edge = [-0.03, 0.06, 0.15, 0.25, 0.33, 0.39];
  s.grid(edge.map((y) => { const line = [-0.28, -0.1, 0.1, 0.3, 0.42]; return [...line.map((a) => onChest(a, y, 0.02 - (a > 0.35 ? 0.006 : 0))), ...line.reverse().map((a) => onChest(a, y, 0.004))]; }), mat, greasy(0.2));
  for (const y of [0.05, 0.14, 0.23, 0.32]) {
    const [x, , z] = onChest(0.32, y, 0.02);
    s.at([x, y, z], [Math.PI / 2, 0, -0.35], () => s.turned([[0, 0.0125], [0.005, 0.012], [0.007, 0.008]], button, 9));
  }
  s.stitch(edge.map((y) => onChest(0.385, y, 0.017)), THREAD, 0.014, 0.0012);
  return s;
}
/** Un col relevé, plus haut derrière, qui bâille devant. */
const collar = (s: Sculpt, mat: Stuff, open: number, tall = 0.52) => hang(s, open, Math.PI * 2 - open, [[0.405, 0.142, 0.106, 0, -0.006], [0.44, 0.112, 0.1, 0, 0], [tall - 0.02, 0.112, 0.114, 0, -0.004], [tall, 0.124, 0.127, 0, -0.008]], mat, { flutes: 3, depth: 0.004, rag: 0.004, dust: 0, thick: 0.011 });
/** Une pèlerine sur l'épaule : elle tombe droit, à l'opposé des plaques de l'abordeur ; un liséré à la couleur du bord. */
const flap = (mat: Stuff, long = 0.2) => (e: number) => {
  const s = new Sculpt().stout(1.2, 1, 1.2);
  const cape: Ring[] = [[0.085, 0.024, 0.04, -e * 0.075], [0.074, 0.07, 0.078, -e * 0.045], [0.035, 0.092, 0.098, -e * 0.014], [-0.05, 0.096, 0.108, e * 0.002], [-long, 0.108, 0.124, e * 0.012]];
  s.loft(cape, mat, 16, 0.045, soiled(-long, 0.1, 0.3));
  const hem = signal(0.022, 0.075);
  s.loft([[-long - 0.004, 0.109, 0.125, e * 0.012], [-long + 0.004, 0.113, 0.129, e * 0.012], [-long + hem, 0.111, 0.127, e * 0.011], [-long + hem + 0.006, 0.105, 0.12, e * 0.01]], TEAM, 16, 0.045);
  return s.done();
};

/** Un feutre à bord souple, gondolé par la chaleur ; sa calotte est pincée. */
function hat(s: Sculpt) {
  const n = Sculpt.rough ? 12 : Sculpt.mid ? 20 : 34;
  const ring = (k: number, y: number, warp = 0): V3[] => Array.from({ length: n }, (_, i) => {
    const a = (-i / n) * Math.PI * 2, [c, d] = [Math.cos(a), Math.sin(a)];
    // Relevé sur les côtés, rabattu devant et derrière, mou partout.
    const bend = warp * (0.05 * c * c - 0.042 * d * d + 0.011 * Math.sin(a * 3 + 1) + 0.006 * Math.sin(a * 7));
    return [c * k * 0.97, y + bend, d * k * 1.1 + 0.014];
  });
  const old = soiled(0.16, 0.34, 0.55);
  s.grid([ring(0.079, 0.193), ring(0.115, 0.19, 0.2), ring(0.155, 0.188, 0.65), ring(0.183, 0.185, 1), ring(0.189, 0.189, 1.06), ring(0.184, 0.195, 1), ring(0.155, 0.196, 0.65), ring(0.115, 0.2, 0.2), ring(0.079, 0.206)], FELT, old);
  const crown = [[0.198, 0.081, 0.1], [0.225, 0.0815, 0.1], [0.262, 0.0765, 0.096], [0.292, 0.068, 0.087], [0.303, 0.055, 0.073], [0.297, 0.03, 0.045], [0.284, 0.002, 0.002]].map(([y, rx, rz], r) => Array.from({ length: n }, (_, i): V3 => {
    const a = (-i / n) * Math.PI * 2, [c, d] = [Math.cos(a), Math.sin(a)];
    // Deux doigts l'ont pincée devant.
    const pinch = 1 - (r > 1 && r < 6 ? 0.2 : 0) * Math.exp(-(((Math.abs(c) - 0.62) / 0.3) ** 2)) * Math.max(0, d);
    return [c * rx * pinch, y - (r > 2 ? 0.01 * Math.max(0, d) : 0) + 0.004 * Math.sin(a * 4), d * rz * pinch + 0.015];
  }));
  s.grid(crown, FELT, old);
  s.loft([[0.2, 0.0835, 0.1025, 0, 0.015], [0.203, 0.0855, 0.1045, 0, 0.015], [signal(0.224, 0.25), 0.085, 0.104, 0, 0.015], [signal(0.227, 0.254), 0.0825, 0.1015, 0, 0.015]], TEAM, 16, 0.02);
}

const tireur: Outfit = {
  pelvis: () => hips(HIDE2, (s) => {
    s.at([0.172, 0.055, 0.045], [0, 1.25, 0], () => pouch(s, 0.085, 0.105, 0.045, HIDE, HIDE2, BRASS));
    s.at([-0.165, 0.055, 0.055], [0, -1.2, 0], () => pouch(s, 0.085, 0.105, 0.045, HIDE, HIDE2, BRASS));
    // Une gourde bosselée derrière la hanche.
    s.at([0.1, -0.045, -0.155], [0, 0, 0.1], () => { s.loft([[-0.075, 0.04, 0.02], [-0.06, 0.062, 0.032], [0, 0.07, 0.036], [0.045, 0.055, 0.031], [0.06, 0.02, 0.018], [0.085, 0.018, 0.017]], CANVAS, 12, 0.03); s.bar([0, 0.082, 0], [0, 0.105, 0], 0.019, BRASS, 0.018, 9); });
  }),
  torso: () => {
    const s = new Sculpt().stout(1.14, 1, 1.26);
    coat(s, DUSTER, BRASS);
    nape(s, SKIN);
    collar(s, DUSTER, 0.62, 0.5);
    // L'empiècement du dos, et la cartouchière en travers.
    hang(s, 1.15, Math.PI * 2 - 1.15, [[0.42, 0.14, 0.1, 0, -0.008], [0.36, 0.205, 0.142], [0.24, 0.212, 0.158], [0.1, 0.214, 0.166]], COAT, { flutes: 7, depth: 0.018, rag: 0.03, dust: 0.35, seed: 4 });
    strap(s, [[-2.5, 0.4], [-1.3, 0.43], [-0.6, 0.35], [0.3, 0.2], [1.2, 0.05], [2.4, 0.03]], 0.058, HIDE2, 0.02);
    if (!Sculpt.rough) for (let i = 0; i < 9; i++) {
      const [x, y, z] = onChest(-0.62 + i * 0.17, 0.355 - i * 0.033, 0.036);
      s.bar([x - 0.006, y - 0.026, z], [x + 0.008, y + 0.012, z], 0.0072, BRASS, 0.0072, 7);
      s.bar([x + 0.008, y + 0.012, z], [x + 0.014, y + 0.03, z], 0.006, BARE, 0.0015, 7);
      s.bar([x - 0.004, y - 0.012, z - 0.001], [x + 0.001, y + 0.001, z - 0.001], 0.0098, HIDE, 0.0098, 7);
    }
    s.loft([[-0.008, 0.166, 0.126, 0, 0, 2.3], [-0.004, 0.171, 0.131, 0, 0, 2.3], [0.036, 0.171, 0.131, 0, 0, 2.3], [0.04, 0.166, 0.126, 0, 0, 2.3]], HIDE2, 17);
    // Un grand chèche à la couleur du bord ; un pan tombe dans le dos, l'autre sur la poitrine.
    swathe(s, TEAM, { y: 0.43, rx: 0.094, rz: 0.09, turns: 3, thick: 0.031, front: 0.02 });
    s.at([-0.05, 0, 0], [0, 0, 0], () => hang(s, Math.PI - signal(0.42, 0.75), Math.PI + signal(0.42, 0.75), [[0.46, 0.12, 0.125], [0.4, 0.15, 0.17], [0.2, 0.17, 0.19], [signal(-0.08, -0.12), 0.18, 0.215]], TEAM, { flutes: 12, depth: 0.02, rag: 0.05, dust: 0.5, seed: 5 }));
    s.at([0.03, 0, 0], [0, 0.35, 0], () => hang(s, -0.3, 0.3, [[0.44, 0.12, 0.125], [0.36, 0.17, 0.158], [0.2, 0.18, 0.176]], TEAM, { flutes: 12, depth: 0.016, rag: 0.04, dust: 0.3, seed: 6 }));
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.12);
    face(s, SKIN, HAIR, 0.7, true, 0.6);
    // Un foulard remonte sur le nez : entre lui et le bord du chapeau, on ne voit que les lunettes.
    s.loft([[-0.01, 0.064, 0.066, 0, 0.012], [0.03, 0.07, 0.083, 0, 0.022], [0.07, 0.075, 0.1, 0, 0.022], [0.11, 0.0805, 0.1135, 0, 0.018], [0.134, 0.082, 0.113, 0, 0.012], [0.139, 0.079, 0.106, 0, 0.012]], BONE, signal(24, 15), 0.03, greasy(0.35));
    goggles(s, 0.16, 0.112, 0.02);
    s.loft([[0.15, 0.077, 0.097, 0, 0.012], [0.152, 0.079, 0.099, 0, 0.012], [0.168, 0.079, 0.099, 0, 0.012], [0.17, 0.077, 0.097, 0, 0.012]], HIDE2, 16);
    hat(s);
    return s.done();
  },
  armL: () => sleeve(1, DUSTER, 1.04),
  armR: () => sleeve(-1, DUSTER, 1.04),
  capL: () => flap(COAT)(1),
  capR: () => flap(COAT)(-1),
  foreL: () => forearm(DUSTER, 1.02, (s) => armband(s, -0.055, 0.056, 0.06, signal(0.034, 0.06), TEAM, 1.4)),
  foreR: () => forearm(DUSTER, 1.02),
  thighL: () => thigh(1, 0.96),
  thighR: () => thigh(-1, 0.96),
  shinL: () => shin(0.96),
  shinR: () => shin(0.96),
  ...greatcoat(DUSTER, 0.6),
  // Le fusil : origine au poing droit, canon vers +Z, dessus vers -Y. Aussi long que lui.
  tool: () => {
    const s = new Sculpt().stout(1.12);
    const along = (rings: Ring[], mat: Stuff, sides = 12, fold = 0) => s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft(rings, mat, sides, fold));
    // La crosse, taillée dans un madrier : poignée, busc, plaque de couche. Le dessus est à -Y, donc vers le bas des cotes.
    along([[-0.372, 0.017, 0.056, 0, -0.05, 2.8], [-0.34, 0.021, 0.056, 0, -0.048, 2.8], [-0.24, 0.0225, 0.043, 0, -0.03, 2.6], [-0.16, 0.0205, 0.031, 0, -0.012, 2.4], [-0.1, 0.0175, 0.024, 0, 0.004, 2.2], [-0.04, 0.0185, 0.024, 0, 0.016, 2.2], [0.03, 0.021, 0.028, 0, 0.028, 2.6], [0.24, 0.0225, 0.029, 0, 0.032, 2.8], [0.5, 0.0205, 0.025, 0, 0.034, 2.6], [0.655, 0.018, 0.02, 0, 0.038, 2.4], [0.668, 0.013, 0.014, 0, 0.04]].map(([y, rx, rz, cx, cz, q]) => [y, rx, rz, cx, -cz!, q]) as Ring[], WOOD, 14);
    s.box(0.036, 0.125, 0.012, BLACK, [0, 0.05, -0.378], [0.02, 0, 0]);
    // Le boîtier, sa culasse, le levier, le magasin.
    s.box(0.041, 0.05, 0.25, BLACK, [0, -0.052, 0.12]);
    s.bar([0, -0.062, -0.03], [0, -0.062, 0.09], 0.0165, BARE, 0.0165, 10);
    s.run([[0.012, -0.06, 0.03], [0.045, -0.052, 0.022], [0.066, -0.03, 0.012]], 0.0072, BARE, 7);
    s.at([0.07, -0.024, 0.01], [0, 0, 0], () => s.loft([[-0.012, 0.005, 0.005], [0, 0.0145, 0.0145], [0.012, 0.005, 0.005]], BARE, 9));
    s.box(0.03, 0.062, 0.066, BLACK, [0, 0.022, 0.17], [0.12, 0, 0]);
    if (!Sculpt.rough) s.run([[0, 0.0, 0.075], [0, 0.034, 0.066], [0, 0.036, 0.022], [0, 0.012, 0.0]], 0.0036, BLACK, 6).box(0.006, 0.026, 0.006, BARE, [0, 0.014, 0.042], [0.3, 0, 0]);
    // Le canon : une conduite, ses colliers, un frein de bouche percé.
    along([[0.24, 0.0225, 0.0225, 0, 0.058], [0.3, 0.021, 0.021, 0, 0.058], [0.75, 0.0165, 0.0165, 0, 0.058], [1.13, 0.0145, 0.0145, 0, 0.058], [1.135, 0.0225, 0.0225, 0, 0.058], [1.2, 0.0225, 0.0225, 0, 0.058], [1.212, 0.019, 0.019, 0, 0.058]], BARE, 12);
    for (const z of [0.35, 0.62]) along([[z, 0.0245, 0.032, 0, 0.044], [z + 0.026, 0.0235, 0.031, 0, 0.044]], BRASS, 12);
    s.box(0.004, 0.022, 0.02, BLACK, [0, -0.082, 1.1]);
    // La lunette, longue comme l'avant-bras, sur deux colliers.
    along([[-0.06, 0.0225, 0.0225, 0, 0.115], [-0.02, 0.0225, 0.0225, 0, 0.115], [-0.01, 0.0155, 0.0155, 0, 0.115], [0.27, 0.0155, 0.0155, 0, 0.115], [0.31, 0.026, 0.026, 0, 0.115], [0.375, 0.027, 0.027, 0, 0.115]], BRASS, 13);
    along([[-0.0625, 0.018, 0.018, 0, 0.115], [-0.0605, 0.018, 0.018, 0, 0.115]], GLASS, 10);
    along([[0.3755, 0.023, 0.023, 0, 0.115], [0.3775, 0.022, 0.022, 0, 0.115]], GLASS, 12);
    for (const z of [0.05, 0.22]) s.box(0.016, 0.034, 0.024, BLACK, [0, -0.09, z]).box(0.036, 0.012, 0.024, BLACK, [0, -0.115, z]);
    // Bretelle de cuir, chiffons de camouflage noués au canon, un bipied replié.
    s.run([[0, 0.085, -0.3], [0.02, 0.11, -0.1], [0.028, 0.12, 0.16], [0.02, 0.07, 0.42], [0, 0.0, 0.56]], 0.0068, HIDE2, 6);
    for (const x of [-1, 1]) s.bar([x * 0.016, -0.034, 0.9], [x * 0.021, -0.018, 0.62], 0.0055, BLACK, 0.0055, 6);
    for (const [z, h, m] of [[0.5, 0.1, BONE], [0.7, 0.14, RAG], [0.74, 0.09, CANVAS]] as const) {
      along([[z - 0.03, 0.022, 0.03, 0, 0.047], [z, 0.027, 0.034, 0, 0.047], [z + 0.03, 0.022, 0.03, 0, 0.047]], m, 10, 0.12);
      s.loft([[0, 0.014, 0.012, 0, z], [h * 0.4, 0.019, 0.006, 0.005, z + 0.006], [h, 0.016, 0.003, 0.012, z - 0.006]], m, 8, 0.12);
    }
    return s.done();
  },
};

// ------------------------------------------------------------ L'abordeur

/** Une épaule en tôle : trois lames qui se couvrent, rivées sur une sangle. La gauche porte la couleur du bord. */
const pauldron = (e: number, mat: Stuff) => {
  const s = new Sculpt().stout(1.16, 1, 1.16);
  const lame = (y: number, r: number, h: number, m: Stuff, out: number) => s.loft([[y - h, r * 1.03, r * 1.1, e * out, 0, 2.2], [y - h + 0.006, r * 1.05, r * 1.12, e * out, 0, 2.2], [y - h * 0.4, r * 0.99, r * 1.06, e * out * 0.8, 0, 2.2], [y, r * 0.86, r * 0.95, e * out * 0.5, 0, 2.2]], m, 16);
  lame(-0.09, 0.094, 0.07, BLACK, 0.026);
  lame(-0.03, 0.105, 0.075, STEEL, 0.022);
  s.loft([[0.125, 0.012, 0.03, -e * 0.055], [0.118, 0.058, 0.075, -e * 0.04], [0.09, 0.092, 0.106, -e * 0.018], [0.04, 0.113, 0.128, e * 0.004], [-0.022, 0.118, 0.134, e * 0.018], [-0.034, 0.124, 0.14, e * 0.02], [-0.044, 0.121, 0.137, e * 0.02]], mat, 18);
  // Une arête relevée contre les coups au cou.
  hang(s, -e * 1.35 - 0.8, -e * 1.35 + 0.8, [[0.075, 0.098, 0.112, -e * 0.012], [0.15, 0.104, 0.118, -e * 0.03]], mat, { edge: [0.2, 0.08], thick: 0.007, rag: 0, dust: 0 });
  if (!Sculpt.rough) for (let i = 0; i < 9; i++) { const a = e * 1.57 + (i - 4) * 0.36; s.at([e * 0.018 + Math.sin(a) * 0.121, -0.016, Math.cos(a) * 0.137], [Math.PI / 2, 0, -a], () => s.turned([[-0.004, 0.0078], [0.003, 0.0068], [0.006, 0.0036]], BARE, 7)); }
  return s.done();
};
const greave = (s: Sculpt) => {
  s.loft([[0.1, 0.022, 0.012, 0, 0.066], [0.075, 0.05, 0.03, 0, 0.056], [0.02, 0.063, 0.04, 0, 0.052], [-0.035, 0.056, 0.034, 0, 0.054], [-0.06, 0.036, 0.02, 0, 0.058]], STEEL, 13);
  hang(s, -1.3, 1.3, [[-0.055, 0.08, 0.09, 0, -0.004], [-0.16, 0.079, 0.092, 0, -0.01], [-0.28, 0.068, 0.082, 0, -0.008], [-0.4, 0.06, 0.072]], BLACK, { edge: [0.4, 0.32], thick: 0.009, cols: Sculpt.rough ? 5 : 11, rag: 0, dust: 0.4 });
  if (!Sculpt.rough) for (const y of [-0.12, -0.31]) s.loft([[y - 0.014, 0.0735, 0.0815, 0, -0.011], [y + 0.014, 0.0755, 0.0845, 0, -0.011]], HIDE2, 14);
};
/** Un jambage d'acier sur la cuisse. */
function cuisse(s: Sculpt, e: number) {
  hang(s, e * 0.35 - 1, e * 0.35 + 1, [[-0.05, 0.102, 0.113], [-0.18, 0.099, 0.108], [-0.33, 0.085, 0.094, 0, 0.004]], STEEL, { edge: [0.3, 0.27], thick: 0.009, cols: Sculpt.rough ? 5 : 11, rag: 0, dust: 0.3 });
  if (!Sculpt.rough) for (const y of [-0.13, -0.27]) s.loft([[y - 0.014, 0.093, 0.1, 0, 0.002], [y + 0.014, 0.094, 0.102, 0, 0.002]], HIDE2, 14);
}
function bracer(s: Sculpt) {
  s.loft([[-0.185, 0.054, 0.058], [-0.175, 0.059, 0.063], [-0.165, 0.055, 0.059], [-0.05, 0.062, 0.067], [-0.02, 0.066, 0.071], [-0.012, 0.069, 0.074]], STEEL, 14);
  if (!Sculpt.rough) for (const y of [-0.06, -0.135]) s.loft([[y - 0.01, 0.0635 + y * 0.03, 0.068 + y * 0.03], [y + 0.01, 0.0645 + y * 0.03, 0.069 + y * 0.03]], HIDE2, 14);
  // Un cubitus en pointe : on ne le prend pas par le bras.
  s.loft([[0.05, 0.012, 0.012, 0, -0.05], [0.03, 0.036, 0.03, 0, -0.045], [-0.01, 0.045, 0.036, 0, -0.04], [-0.035, 0.036, 0.024, 0, -0.045]], BLACK, 12);
}

const abordeur: Outfit = {
  pelvis: () => hips(HIDE2, (s) => {
    s.box(0.13, 0.085, 0.018, BLACK, [0, 0.08, 0.136], [-0.04, 0, 0]);
    // Des lames sur les hanches, un tablier de mailles de cuir ; entre les deux, un pan à la couleur du bord.
    for (const e of [-1, 1]) for (const [y, k] of [[0, 1], [-0.085, 1.09]]) hang(s, e * 1.5 - 0.72, e * 1.5 + 0.72, [[y + 0.055, 0.178 * k, 0.138 * k], [y - 0.05, 0.204 * k, 0.158 * k]], k > 1 ? BLACK : STEEL, { edge: [0.3, 0.12], thick: 0.009, cols: Sculpt.rough ? 4 : 9, rag: 0, dust: 0.15 });
    hang(s, -0.6, 0.6, [[0.06, 0.172, 0.132], [-0.12, 0.196, 0.156], [-0.3, 0.202, 0.176]], HIDE2, { flutes: 10, depth: 0.014, rag: 0.05, dust: 0.6 });
    hang(s, -0.34, 0.34, [[0.06, 0.18, 0.142], [-0.12, 0.205, 0.17], [-0.36, 0.21, 0.198]], TEAM, { flutes: 10, depth: 0.022, rag: 0.06, dust: 0.7, seed: 2 });
  }),
  torso: () => {
    const s = new Sculpt().stout(1.2, 1, 1.3);
    s.loft(CHEST, HIDE2, 15, 0.03, greasy(0.4));
    // Une cuirasse taillée dans une chaudière : un plastron, une ceinture de lames, des rivets.
    s.loft([[0.075, 0.171, 0.137, 0, 0.004, 2.5], [0.085, 0.177, 0.143, 0, 0.006, 2.5], [0.15, 0.192, 0.153, 0, 0.012, 2.6], [0.235, 0.202, 0.159, 0, 0.014, 2.7], [0.32, 0.196, 0.146, 0, 0.008, 2.6], [0.38, 0.162, 0.118, 0, 0, 2.4], [0.41, 0.122, 0.1, 0, 0, 2.2], [0.418, 0.118, 0.096, 0, 0, 2.2]], STEEL, 22);
    for (const [y, k] of [[0.055, 1.02], [0.005, 0.985]]) s.loft([[y - 0.03, 0.168 * k, 0.131 * k, 0, 0.002, 2.4], [y - 0.024, 0.175 * k, 0.138 * k, 0, 0.003, 2.4], [y + 0.022, 0.172 * k, 0.136 * k, 0, 0.004, 2.4], [y + 0.03, 0.166 * k, 0.13 * k, 0, 0.004, 2.4]], BLACK, 20);
    // Une bande peinte en travers, comme sur la coque de sa machine.
    hang(s, -1.0, 1.0, [[0.27, 0.205, 0.17, 0, 0.012], [signal(0.2, 0.13), 0.2, 0.17, 0, 0.012]], PLATE, { edge: [0.5, 0.09], thick: 0.004, cols: Sculpt.rough ? 6 : 15, rag: 0, dust: 0 });
    s.box(0.018, 0.3, 0.012, BLACK, [0, 0.235, 0.187], [-0.02, 0, 0]);
    if (!Sculpt.rough) {
      for (let i = 0; i < 8; i++) for (const e of [-1, 1]) { const [x, y, z] = onChest(e * 0.2, 0.1 + i * 0.037, 0.043); s.at([x, y, z], [Math.PI / 2, 0, 0], () => s.turned([[0, 0.0065], [0.004, 0.0055], [0.006, 0.003]], BARE, 7)); }
      for (const e of [-1, 1]) { s.at([e * 0.13, 0.3, 0.15], [Math.PI / 2 - 0.1, 0, e * -0.5], () => s.loft([[-0.004, 0.024, 0.017], [0.004, 0.023, 0.016]], BRASS, 10)); strap(s, [[e * 0.75, 0.3], [e * 0.95, 0.39], [e * 1.3, 0.443], [e * 2.2, 0.42], [e * 2.6, 0.3]], 0.045, HIDE, 0.02); }
    }
    // Le gorgerin : pas de cou à viser.
    s.loft([[0.385, 0.146, 0.12], [0.392, 0.15, 0.124], [0.43, 0.122, 0.114, 0, 0.004], [0.49, 0.107, 0.112, 0, 0.012], [0.505, 0.112, 0.118, 0, 0.012], [0.51, 0.107, 0.112, 0, 0.012]], BLACK, 18);
    // La corde de réserve, lovée en bandoulière.
    for (const o of Sculpt.rough ? [0] : [0, 1, 2, 3]) s.run(Array.from({ length: 17 }, (_, i): V3 => {
      const a = (i / 16) * Math.PI * 2;
      const [x, , z] = onChest(a, 0.22, 0.05 + (o % 2 ? 0.013 : 0));
      return [x, 0.215 - 0.185 * Math.sin(a) + (o - 1.5) * 0.021 + 0.005 * Math.sin(a * 5 + o * 2), z];
    }), Sculpt.rough ? 0.026 : 0.0122, ROPE, 6);
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.14);
    // Un heaume de tôle : deux coques rivées sur une crête, une fente pour y voir, des trous pour souffler.
    s.loft([[-0.004, 0.078, 0.097, 0, 0.022, 2.3], [0.004, 0.083, 0.103, 0, 0.022, 2.3], [0.06, 0.087, 0.113, 0, 0.024, 2.3], [0.14, 0.09, 0.115, 0, 0.02, 2.3], [0.2, 0.088, 0.11, 0, 0.016, 2.2], [0.245, 0.073, 0.092, 0, 0.012], [0.272, 0.046, 0.06, 0, 0.008], [0.283, 0.012, 0.018, 0, 0.006]], STEEL, 22);
    // Le mézail : une plaque en étrave, vissée par-dessus.
    const plate = [[-0.012, 0.05, 0.14], [0.03, 0.074, 0.158], [0.085, 0.087, 0.164], [0.133, 0.092, 0.157]].map(([y, w, far]) => {
      const line = Array.from({ length: Sculpt.rough ? 5 : 13 }, (_, i) => (i / (Sculpt.rough ? 4 : 12) - 0.5) * 2);
      const point = (q: number, off: number): V3 => [q * (w - off), y + 0.014 * Math.abs(q) ** 2, 0.03 + (far - 0.03 - off) * (1 - Math.abs(q) ** 1.9)];
      return [...line.map((q) => point(q, 0)), ...line.reverse().map((q) => point(q, 0.007))];
    });
    s.grid(plate, BLACK, undefined, [0.3, 0.15]);
    s.loft([[0.17, 0.094, 0.123, 0, 0.018, 2.3], [0.175, 0.098, 0.128, 0, 0.018, 2.3], [0.2, 0.096, 0.124, 0, 0.017, 2.3], [0.205, 0.092, 0.118, 0, 0.017, 2.3]], BLACK, 22);
    // La fente : du noir entre deux lèvres.
    hang(s, -0.95, 0.95, [[0.139, 0.0915, 0.1165, 0, 0.02], [0.168, 0.0915, 0.1165, 0, 0.018]], stuff('#050404'), { edge: [0.2, 0.03], thick: 0.003, rag: 0, dust: 0, cols: Sculpt.rough ? 5 : 11 });
    if (!Sculpt.rough) {
      for (const e of [-1, 1]) for (let i = 0; i < 7; i++) s.at([e * (0.024 + (i % 3) * 0.015), 0.035 + Math.floor(i / 3) * 0.024 + (i % 3) * 0.004, 0.1555 - (i % 3) * 0.0085 - (i > 5 ? 0 : 0)], [Math.PI / 2, 0, e * -0.42], () => s.turned([[0, 0.0042], [0.0016, 0.0038]], stuff('#050404'), 7));
      for (let i = 0; i < 14; i++) { const a = -2.9 + i * 0.446; s.at([Math.sin(a) * 0.0965, 0.1875, 0.0175 + Math.cos(a) * 0.1265], [Math.PI / 2, 0, -a], () => s.turned([[0, 0.0055], [0.003, 0.005], [0.005, 0.0026]], BARE, 7)); }
    }
    // Une crête peinte : on sait d'en haut à qui il est.
    s.slab([[0.205, 0.125], [0.262, 0.112], [0.3, 0.06], [0.31, 0], [0.295, -0.06], [0.24, -0.108], [0.18, -0.115], [0.22, -0.05], [0.26, 0.01], [0.25, 0.07]], signal(0.016, 0.04), PLATE);
    return s.done();
  },
  armL: () => sleeve(1, HIDE2, 1.12),
  armR: () => sleeve(-1, HIDE2, 1.12),
  capL: () => pauldron(1, PLATE),
  capR: () => pauldron(-1, signal(0, 1) ? PLATE : STEEL),
  foreL: () => forearm(HIDE2, 1.1, bracer),
  foreR: () => forearm(HIDE2, 1.1, bracer),
  thighL: () => thigh(1, 1.03, cuisse),
  thighR: () => thigh(-1, 1.03, cuisse),
  shinL: () => shin(1.04, greave),
  shinR: () => shin(1.04, greave),
  // Une cape courte et déchirée ; l'origine est à la nuque.
  back: () => {
    const s = new Sculpt();
    hang(s, Math.PI - 1.35, Math.PI + 1.35, [[0.02, 0.17, 0.06, 0, 0.02], [-0.08, 0.25, 0.088, 0, 0.0], [-0.34, 0.275, 0.13, 0, 0.0], [-0.7, 0.29, 0.17, 0, 0.0]], stuff('#40362a', FAB.laine, 0.3), { flutes: 9, depth: 0.05, rag: 0.1, dust: 0.6, thick: 0.009 });
    hang(s, Math.PI - 1.3, Math.PI + 1.3, [[signal(-0.5, -0.36), 0.293, 0.152, 0, 0], [signal(-0.56, -0.56), 0.3, 0.16, 0, 0]], TEAM, { flutes: 9, depth: 0.012, rag: 0, dust: 0.3, thick: 0.004 });
    return s.done();
  },
  // La hache : un croc de grue au bout d'un manche ; ce qui mord regarde -Y.
  tool: () => {
    const s = new Sculpt().stout(1.16);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.22, 0.014, 0.017], [-0.205, 0.0195, 0.024], [-0.17, 0.0175, 0.0215], [0.1, 0.0165, 0.0205], [0.45, 0.0155, 0.02], [0.76, 0.0155, 0.02], [0.775, 0.013, 0.017]], WOOD, 12));
    for (const z of [-0.12, 0.0, 0.42]) s.at([0, 0, z], [Math.PI / 2, 0, 0], () => { for (let i = 0; i < (Sculpt.rough ? 1 : 5); i++) s.loft([[i * 0.019 - 0.009, 0.0185, 0.0225], [i * 0.019, 0.0205, 0.0245], [i * 0.019 + 0.009, 0.0185, 0.0225]], HIDE2, 10); });
    s.box(0.044, 0.07, 0.14, BLACK, [0, 0, 0.64]);
    // Le fer, affûté sur l'arc.
    s.slab([[-0.03, 0.585], [-0.03, 0.695], [-0.12, 0.735], [-0.19, 0.83], [-0.2, 0.83], [-0.236, 0.75], [-0.246, 0.64], [-0.232, 0.53], [-0.19, 0.44], [-0.18, 0.445], [-0.12, 0.55]], 0.02, STEEL);
    s.slab([[-0.196, 0.838], [-0.252, 0.755], [-0.268, 0.64], [-0.25, 0.52], [-0.194, 0.43], [-0.222, 0.53], [-0.236, 0.64], [-0.226, 0.75]], 0.011, BARE, 0.004);
    s.run([[0, 0.03, 0.64], [0, 0.1, 0.685], [0, 0.175, 0.675], [0, 0.22, 0.6]], 0.0185, STEEL, 9);
    s.bar([0, 0.217, 0.61], [0, 0.205, 0.49], 0.019, BARE, 0.002, 9);
    return s.done();
  },
  // Le bouclier : une porte de chaudière. Origine à la poignée, face vers +Z, debout.
  gear: () => {
    const s = new Sculpt();
    const wide = 0.72, r = 0.46;
    const door = (y: number, k = 1): Ring => [y, r * k, r * 0.92 * k, 0, -r * 0.92 + 0.13];
    const tin = (from: number, to: number, rows: Ring[], mat: Stuff, thick: number, cols: number, edge: [number, number], p = 0) => hang(s, from, to, rows, p ? { ...mat, p } : mat, { edge, thick, cols: Sculpt.rough ? Math.max(3, Math.round(cols / 2.5)) : cols, rag: 0, dust: 0.35 });
    tin(-wide, wide, [door(-0.56, 0.94), door(-0.5), door(0, 1.01), door(0.42), door(0.5, 0.92)], { ...STEEL, c: HAUBANS ? '#6f887d' : SUIES ? '#2f2b28' : '#5a5651', r: HAUBANS ? 0.36 : 0.62 }, 0.018, 21, [0.66, 1.06], 0.3);
    // La couleur du bord : une bande large au pinceau, écaillée par les balles, et un trait.
    tin(-wide + 0.02, wide - 0.02, [door(signal(0.05, -0.12), 1.006), door(0.2, 1.007), door(0.36, 1.002)], PLATE, 0.002, 21, [0.62, 0.31]);
    tin(-wide + 0.02, wide - 0.02, [door(-0.04, 1.006), door(0.0, 1.006)], PLATE, 0.002, 21, [0.62, 0.04]);
    // Cadre cornière, pentures, loquet, et une meurtrière à volet.
    for (const y of [-0.52, 0.45]) tin(-wide - 0.03, wide + 0.03, [door(y - 0.035, 1.025), door(y + 0.035, 1.025)], BLACK, 0.026, 21, [0.68, 0.07], -0.07);
    for (const e of [-1, 1]) tin(e * wide - 0.065, e * wide + 0.065, [door(-0.55, 1.03), door(0, 1.035), door(0.48, 1.03)], BLACK, 0.026, 4, [0.07, 1], -0.07);
    s.at([0, -0.14, 0.136], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.01, 0.125, 0.125], [0.012, 0.122, 0.122], [0.02, 0.1, 0.1], [0.03, 0.06, 0.06]], BLACK, 22);
      s.loft([[0.02, 0.042, 0.042], [0.06, 0.036, 0.036], [0.066, 0.026, 0.026]], BRASS, 14);
      if (!Sculpt.rough) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; s.at([Math.cos(a) * 0.1, 0.016, Math.sin(a) * 0.1], [0, 0, 0], () => s.turned([[0, 0.012], [0.009, 0.0115], [0.012, 0.007]], BARE)); }
    });
    for (const a of [0.5, 2.6, 4.7]) s.run([[Math.cos(a) * 0.02, -0.14 + Math.sin(a) * 0.02, 0.19], [Math.cos(a) * 0.09, -0.14 + Math.sin(a) * 0.09, 0.2], [Math.cos(a) * 0.17, -0.14 + Math.sin(a) * 0.17, 0.185]], 0.0125, BARE, 8);
    s.box(0.25, 0.085, 0.022, BLACK, [0, 0.28, 0.142]);
    s.box(0.19, 0.026, 0.01, stuff('#050404'), [0, 0.274, 0.152]);
    s.bar([-0.12, 0.316, 0.156], [0.12, 0.316, 0.156], 0.009, BARE, 0.009, 8);
    // Des impacts : la tôle s'est creusée, la peinture a sauté autour.
    if (!Sculpt.rough) for (const [a, y, k] of [[-0.42, 0.24, 1], [0.35, 0.12, 0.8], [0.2, -0.33, 1.1], [-0.3, -0.12, 0.7], [0.52, 0.31, 0.9], [-0.12, 0.38, 0.7]]) {
      const [x, z] = [Math.sin(a) * r * 1.01, -r * 0.92 + 0.13 + Math.cos(a) * r * 0.93];
      s.at([x, y, z], [Math.PI / 2, 0, -a], () => { s.turned([[-0.002, 0.021 * k], [0.003, 0.013 * k], [0.004, 0.0105 * k]], BARE, 9); s.turned([[0.0048, 0.0095 * k]], stuff('#0a0908'), 8); });
    }
    s.bar([0, -0.1, 0.01], [0, 0.1, 0.01], 0.014, WOOD, 0.014, 8);
    s.run([[0, -0.1, 0.01], [0, -0.13, 0.03], [0, -0.13, 0.11]], 0.009, BLACK, 7).run([[0, 0.1, 0.01], [0, 0.13, 0.03], [0, 0.13, 0.11]], 0.009, BLACK, 7);
    return s.done();
  },
};

// ------------------------------------------------------------ Le pillard

const HOOD = stuff(HAUBANS ? '#486963' : SUIES ? '#231f1b' : '#5b4a33', FAB.laine, 0.35);
const pillard: Outfit = {
  pelvis: () => hips(HIDE, (s) => {
    for (const [a, w] of [[1.0, 0.09], [2.2, 0.1], [-2.4, 0.09], [-1.1, 0.075]] as const) s.at([Math.sin(a) * 0.166, 0.06, Math.cos(a) * 0.126], [0, a, 0], () => pouch(s, w, w * 1.15, 0.05, HIDE, HIDE2, BRASS));
    // Une ceinture d'étoffe à la couleur du bord, nouée sur le côté.
    s.loft([[0.085, 0.17, 0.13, 0, 0, 2.3], [0.1, 0.18, 0.14, 0, 0, 2.3], [0.13, 0.181, 0.141, 0, 0, 2.3], [0.15, 0.168, 0.128, 0, 0, 2.3]], TEAM, 16, 0.05);
    s.at([-0.165, 0.11, 0.075], [0, -1.1, 0], () => armband(s, 0, 0.001, 0.001, 0.03, TEAM, 0, true));
    s.at([-0.17, 0.1, 0.06], [0.1, -1.1, 0.06], () => s.loft([[-0.3, 0.05, 0.004, 0.01, 0.01], [-0.2, 0.045, 0.008, 0, 0.014], [-0.08, 0.03, 0.012, 0, 0.012], [0, 0.014, 0.01]], TEAM, 10, 0.12, soiled(-0.3, 0, 0.6)));
    hang(s, 2.35, Math.PI * 2 - 2.35, [[0.08, 0.174, 0.132], [-0.14, 0.196, 0.156], [-0.36, 0.2, 0.172]], CANVAS, { flutes: 9, depth: 0.03, rag: 0.09, dust: 0.7 });
  }),
  torso: () => {
    const s = new Sculpt().stout(1.08, 1, 1.18);
    s.loft(CHEST, SUIT, 16, 0.045, greasy(0.4));
    for (const e of [-1, 1]) strap(s, [[e * 0.55, 0.02], [e * 0.5, 0.2], [e * 0.62, 0.36], [e * 1.2, 0.443], [e * 2.4, 0.42], [e * 2.7, 0.2]], 0.046, HIDE2, 0.016);
    strap(s, [[-0.62, 0.2], [0, 0.19], [0.62, 0.2]], 0.028, HIDE2, 0.016);
    s.box(0.036, 0.034, 0.008, BRASS, onChest(0.1, 0.19, 0.026));
    // La pèlerine de la capuche : du sac épais, en pointes sur les épaules.
    hang(s, 0.1, Math.PI * 2 - 0.1, [[0.49, 0.086, 0.094, 0, 0.008], [0.44, 0.142, 0.12], [0.38, 0.226, 0.156], [0.25, 0.252, 0.18]], HOOD, { flutes: 7, depth: 0.03, rag: 0.075, dust: 0.3, thick: 0.01 });
    // Le foulard du bord par-dessus : de loin, c'est lui qu'on voit.
    swathe(s, TEAM, { y: 0.435, rx: 0.112, rz: 0.108, cz: 0.004, turns: signal(2, 3), thick: 0.029, front: 0.035, seed: 1 });
    s.at([0.02, 0, 0], [0, 0.2, 0], () => hang(s, -0.42, 0.42, [[0.42, 0.14, 0.15], [0.34, 0.19, 0.19], [0.17, 0.195, 0.2]], TEAM, { flutes: 11, depth: 0.018, rag: 0.05, dust: 0.3, seed: 3 }));
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.12);
    // Dans l'ombre de la capuche : deux verres ronds et un groin de caoutchouc.
    s.loft([[0.02, 0.04, 0.05, 0, 0.032], [0.05, 0.058, 0.074, 0, 0.03], [0.1, 0.068, 0.086, 0, 0.024], [0.16, 0.071, 0.088, 0, 0.018], [0.21, 0.066, 0.082, 0, 0.012], [0.24, 0.045, 0.058, 0, 0.008]], stuff('#26211c', FAB.cuir, 0.25), 16, 0.012);
    for (const e of [-1, 1]) s.at([e * 0.034, 0.154, 0.099], [Math.PI / 2, 0, e * -0.32], () => {
      s.loft([[-0.022, 0.0275, 0.0275], [0.002, 0.0275, 0.0275], [0.006, 0.0305, 0.0305], [0.014, 0.0305, 0.0305], [0.0165, 0.0255, 0.0255]], BRASS, 16);
      s.loft([[0.012, 0.0245, 0.0245], [0.0165, 0.0195, 0.0195]], EMBER, 14);
    });
    s.at([0, 0.088, 0.105], [Math.PI / 2 + 0.35, 0, 0], () => {
      s.loft([[-0.03, 0.04, 0.038], [0.004, 0.036, 0.034], [0.016, 0.028, 0.028], [0.024, 0.027, 0.027]], HIDE2, 14);
      s.loft([[0.02, 0.0335, 0.0335], [0.03, 0.036, 0.036], [0.034, 0.033, 0.033], [0.066, 0.033, 0.033], [0.07, 0.036, 0.036], [0.078, 0.034, 0.034]], STEEL, 16);
      s.loft([[0.076, 0.0245, 0.0245], [0.08, 0.0235, 0.0235]], stuff('#080706'), 12);
      if (!Sculpt.rough) for (let i = -2; i <= 2; i++) s.box(0.003, 0.003, 0.046 - Math.abs(i) * 0.006, BARE, [i * 0.0095, 0.081, 0]);
    });
    for (const e of [-1, 1]) s.run([[e * 0.03, 0.115, 0.118], [e * 0.068, 0.12, 0.066], [e * 0.076, 0.13, 0]], 0.0062, HIDE2, 6);
    // La capuche elle-même : elle bâille devant, s'affaisse derrière, ses plis partent du menton.
    const n = Sculpt.rough ? 9 : Sculpt.mid ? 13 : 25;
    const shell: [y: number, rx: number, rz: number, cz: number, gap: number][] = [[-0.035, 0.094, 0.1, 0.002, 0.62], [0.0, 0.098, 0.113, 0.008, 0.7], [0.05, 0.1, 0.122, 0.014, 0.76], [0.1, 0.101, 0.128, 0.016, 0.76], [0.15, 0.1, 0.132, 0.016, 0.72], [0.195, 0.095, 0.132, 0.016, 0.62], [0.232, 0.082, 0.124, 0.014, 0.44], [0.258, 0.062, 0.104, 0.008, 0.26], [0.275, 0.036, 0.074, -0.006, 0.12], [0.281, 0.01, 0.034, -0.026, 0.05]];
    s.grid(shell.map(([y, rx, rz, cz, gap], r) => {
      const line = (k: number) => Array.from({ length: n }, (_, i): V3 => {
        const a = gap + ((Math.PI * 2 - gap * 2) * i) / (n - 1);
        const nape = Math.max(0, -Math.cos(a)) ** 3, lip = Math.exp(-(((Math.min(a - gap, Math.PI * 2 - gap - a)) / 0.16) ** 2));
        const h = Math.abs(Math.sin(Math.abs(a - Math.PI) * 3.1 + y * 27)) * 0.6 + Math.abs(Math.sin(Math.abs(a - Math.PI) * 1.7 - y * 38)) * 0.4;
        const out = (h - 0.55) * 0.02 * (1 - (y > 0.23 ? 0.6 : 0)) + lip * 0.006;
        return [Math.sin(a) * (rx + out - k), y - nape * 0.03 * Math.max(0, y / 0.28), cz + Math.cos(a) * (rz + out - k) - nape * 0.05 * Math.max(0, (y - 0.02) / 0.25)];
      });
      void r;
      return [...line(0), ...line(0.009).reverse()];
    }), HOOD, (p, r, i) => {
      const [light, tint, mix] = soiled(0.32, -0.05, 0.35)(p, r, i) as [number, THREE.Color, number];
      const h = Math.abs(Math.sin(Math.abs(Math.atan2(p[0], p[2]) ) * 3.1 + p[1] * 27));
      return [light * (i >= n ? 0.3 : 0.62 + 0.4 * h), tint, mix, i === 0 || i === n - 1 ? 0.85 : 0.35];
    });
    return s.done();
  },
  armL: () => sleeve(1, SUIT, 0.94),
  armR: () => sleeve(-1, SUIT, 0.94),
  foreL: () => forearm(SUIT, 0.94, wraps),
  foreR: () => forearm(SUIT, 0.94, wraps),
  thighL: () => thigh(1, 0.92, (s) => s.at([0.086, -0.13, 0.004], [0, Math.PI / 2, 0], () => pouch(s, 0.1, 0.12, 0.032, CANVAS, HIDE2, BRASS))),
  thighR: () => thigh(-1, 0.92, (s) => { for (const y of [-0.17, -0.26]) s.loft([[y - 0.012, 0.0835, 0.0905, 0, 0.002], [y + 0.012, 0.0845, 0.092, 0, 0.002]], HIDE2, 13); s.box(0.026, 0.19, 0.04, HIDE2, [-0.092, -0.23, 0.01], [0, 0, -0.05]).bar([-0.092, -0.12, 0.012], [-0.098, -0.05, 0.016], 0.0115, WOOD, 0.0125, 8); }),
  shinL: () => shin(0.92, puttee),
  shinR: () => shin(0.92, puttee),
  // Une barre à mine, un bout plat, un bout crochu.
  tool: () => {
    const s = new Sculpt().stout(1.2);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.24, 0.018, 0.004], [-0.2, 0.0165, 0.009], [-0.16, 0.013, 0.013], [0.55, 0.013, 0.013]], BARE, 8));
    s.run([[0, 0, 0.54], [0, -0.012, 0.6], [0, -0.055, 0.645], [0, -0.11, 0.635]], 0.0135, BARE, 8);
    for (const x of [-1, 1]) s.slab([[-0.1, 0.65], [-0.175, 0.598], [-0.182, 0.585], [-0.165, 0.582], [-0.095, 0.62]], 0.009, BARE).at([x * 0.012, 0, 0], [0, x * 0.1, 0], () => undefined);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => { for (let i = 0; i < (Sculpt.rough ? 1 : 9); i++) s.loft([[i * 0.021 - 0.1, 0.0145, 0.0145], [i * 0.021 - 0.09, 0.0168, 0.0168], [i * 0.021 - 0.08, 0.0145, 0.0145]], HIDE2, 9); });
    return s.done();
  },
  // Le sac, d'une taille d'un mètre une fois plein : origine en bas, contre le dos ; il part vers -Z.
  gear: () => {
    const s = new Sculpt();
    const z = -0.33;
    const bag: Ring[] = [[-0.12, 0.19, 0.16, 0.01, z + 0.03], [-0.07, 0.31, 0.26, 0.015, z], [0.04, 0.385, 0.32, 0.01, z - 0.02], [0.18, 0.405, 0.345, -0.015, z - 0.02], [0.34, 0.4, 0.33, 0.02, z], [0.5, 0.355, 0.295, 0.015, z + 0.01], [0.62, 0.27, 0.225, 0, z + 0.04], [0.7, 0.145, 0.125, 0, z + 0.06], [0.735, 0.095, 0.09, 0, z + 0.07], [0.78, 0.135, 0.125, 0.01, z + 0.07], [0.8, 0.12, 0.11, 0.01, z + 0.07]];
    /** Ce qu'il y a dedans le bosselle : il n'est rond nulle part. */
    const lump = (a: number, y: number) => 0.026 * Math.sin(a * 2.3 + y * 9 + 1) * Math.sin(y * 7 + 0.6) + 0.016 * Math.sin(a * 5 - y * 13) + 0.03 * Math.exp(-(((a - 2.1) / 0.45) ** 2) - ((y - 0.3) / 0.12) ** 2);
    const on = (a: number, y: number, off: number): V3 => {
      let i = 1;
      while (i < bag.length - 1 && bag[i][0] < y) i++;
      const [p, q] = [bag[i - 1], bag[i]], t = THREE.MathUtils.clamp((y - p[0]) / (q[0] - p[0]), 0, 1), k = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
      const mix = (n: 1 | 2 | 3 | 4) => p[n]! + (q[n]! - p[n]!) * k;
      const w = ((a % 6.2832) + 6.2832) % 6.2832, body = THREE.MathUtils.smoothstep(0.7 - y, 0, 0.2);
      return [mix(3) + Math.sin(a) * (mix(1) + off + lump(w, y) * body), y, mix(4) + Math.cos(a) * (mix(2) + off + lump(w, y) * body)];
    };
    const [R, S] = Sculpt.rough ? [9, 12] : Sculpt.mid ? [14, 18] : [30, 40];
    const skin = Array.from({ length: R + 1 }, (_, r) => {
      const y = -0.12 + (0.92 * r) / R;
      return Array.from({ length: S }, (_, i): V3 => {
        const a = (i / S) * Math.PI * 2;
        // Sous le lien, la toile se fronce ; au fond, elle s'affaisse.
        const gather = Math.exp(-(((y - 0.72) / 0.12) ** 2));
        const h = Math.abs(Math.sin(a * 6.5 + Math.sin(y * 6) * 1.2)) - 0.6;
        const sag = Math.abs(Math.sin(y * 21 + Math.sin(a * 2) * 1.6)) - 0.6;
        return on(a, y, h * 0.03 * gather + sag * 0.02 * (1 - gather));
      });
    });
    const cap = (k: number) => skin[k].map((): V3 => [0, skin[k][0][1], z + 0.05]);
    s.grid([cap(0), ...skin, cap(R)], SACK, (p, r, i) => {
      const [light, tint, mix] = soiled(-0.15, 0.5, 0.45)(p, r, i) as [number, THREE.Color, number];
      const a = Math.atan2(p[0], p[2] - z);
      return [light * (0.72 + 0.36 * Math.abs(Math.sin(p[1] * 21 + Math.sin(a * 2) * 1.6))) * (p[1] < -0.05 ? 0.7 : 1), tint, mix, SACK.r];
    });
    s.loft([[0.712, 0.1, 0.094, 0, z + 0.066], [0.72, 0.112, 0.106, 0, z + 0.067], [0.738, 0.112, 0.106, 0, z + 0.069], [0.746, 0.1, 0.094, 0, z + 0.07]], ROPE, 14);
    const patch = (a: number, y: number, w: number, h: number, mat: Stuff) => {
      const m = Sculpt.rough ? 5 : 9, k = Sculpt.rough ? 3 : 7;
      s.grid(Array.from({ length: k + 1 }, (_, r) => {
        const yy = y - h / 2 + (h * r) / k;
        const line = Array.from({ length: m }, (_, i) => a - w / 2 + (w * i) / (m - 1) + 0.03 * Math.sin(r * 2 + i));
        return [...line.map((b) => on(b, yy, 0.016)), ...line.reverse().map((b) => on(b, yy, -0.012))];
      }), mat, soiled(-0.15, 0.5, 0.35));
      if (!Sculpt.rough) for (const e of [-1, 1]) s.stitch([0, 0.33, 0.66, 1].map((t) => on(a - w / 2 + w * t, y + e * (h / 2 - 0.014), 0.02)), THREAD, 0.028, 0.0028);
    };
    // Des pièces cousues ; la plus grande est à la couleur du bord.
    patch(Math.PI, 0.3, 1.25, 0.36, TEAM);
    patch(1.55, 0.36, 0.6, 0.22, HIDE);
    patch(-1.75, 0.1, 0.6, 0.24, CANVAS);
    // Un filet de corde et une couverture roulée, sanglée sur le dessus.
    for (const k of Sculpt.rough ? [0.42] : [0.0, 0.2, 0.42, 0.58]) s.run(Array.from({ length: 17 }, (_, i) => on((i / 16) * Math.PI * 2, k + 0.02 * Math.sin(i * 1.7), 0.022)), 0.0115, ROPE, 5);
    if (!Sculpt.rough) for (let i = 0; i < 7; i++) s.run([-0.06, 0.06, 0.2, 0.34, 0.5, 0.62, 0.71].map((y) => on((i / 7) * Math.PI * 2 + y * 0.35, y, 0.022)), 0.0095, ROPE, 5);
    s.at([0, -0.075, z - 0.27], [0, 0, Math.PI / 2], () => { s.loft([[-0.3, 0.03, 0.03], [-0.29, 0.07, 0.07], [0, 0.076, 0.074], [0.29, 0.07, 0.07], [0.3, 0.03, 0.03]], CANVAS, 14, 0.04); for (const y of [-0.17, 0.17]) s.loft([[y - 0.014, 0.079, 0.079], [y + 0.014, 0.079, 0.079]], HIDE2, 14); });
    // Ce qui dépasse : un tuyau, une roue dentée, un pied de lampe.
    s.bar([0.1, 0.5, z], [0.25, 0.98, z - 0.05], 0.03, RUST, 0.03, 12);
    s.at([0.243, 0.955, z - 0.048], [0, 0, -0.3], () => s.loft([[-0.03, 0.042, 0.042], [0.03, 0.042, 0.042], [0.032, 0.03, 0.03]], BLACK, 12));
    s.bar([-0.05, 0.6, z + 0.05], [-0.15, 0.96, z + 0.02], 0.012, BRASS, 0.012, 8);
    s.at([-0.152, 0.965, z + 0.02], [0, 0, 0.27], () => s.loft([[-0.01, 0.018, 0.018], [0.01, 0.024, 0.024], [0.045, 0.055, 0.055], [0.055, 0.058, 0.058], [0.058, 0.05, 0.05]], BRASS, 14));
    const teeth: [number, number][] = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2, r = i % 4 < 2 ? 0.15 : 0.124; return [0.7 + Math.sin(a) * r, z - 0.05 + Math.cos(a) * r]; });
    s.at([-0.04, 0.05, -0.03], [0, 0.5, 0.15], () => { s.slab(teeth, 0.026, RUST); s.at([0, 0.7, z - 0.05], [0, 0, Math.PI / 2], () => s.loft([[-0.03, 0.04, 0.04], [0.03, 0.04, 0.04]], BLACK, 12)); });
    return s.done();
  },
};
function wraps(s: Sculpt) {
  for (let i = 0; i < 4; i++) { const y = -0.045 - i * 0.026; s.loft([[y - 0.016, 0.0475, 0.0505, 0.002 * (i % 2)], [y - 0.004, 0.0525, 0.0555, 0.002 * (i % 2)], [y + 0.01, 0.053, 0.056], [y + 0.016, 0.0485, 0.0515]], BONE, 12, 0.03, greasy(0.45)); }
}
function puttee(s: Sculpt) {
  for (let i = 0; i < 6; i++) { const y = -0.135 - i * 0.036, k = (y + 0.13) * 0.09; s.loft([[y - 0.022, 0.0665 + k, 0.0745 + k, 0.002 * (i % 2), -0.009], [y - 0.01, 0.0725 + k, 0.0805 + k, 0, -0.009], [y + 0.012, 0.0735 + k, 0.0815 + k, 0, -0.009], [y + 0.018, 0.068 + k, 0.076 + k, 0, -0.009]], BONE, 13, 0.025, soiled(-0.42, -0.1, 0.55)); }
}

// ------------------------------------------------------------ Le mécano

const mecano: Outfit = {
  pelvis: () => shape('pelvis', 0),
  torso: () => {
    const s = new Sculpt().stout(1.14, 1, 1.26);
    s.loft(CHEST, SUIT, 17, 0.04, greasy(0.55));
    nape(s, SKIN);
    // Bavette de cuir, brûlée par les étincelles, et sa poche.
    hang(s, -0.98, 0.98, [[-0.02, 0.172, 0.133], [0.1, 0.18, 0.142, 0, 0.004], [0.24, 0.202, 0.152, 0, 0.008], [0.34, 0.196, 0.142]], HIDE, { flutes: 4, depth: 0.006, rag: 0, dust: 0.15, thick: 0.009 });
    if (!Sculpt.rough) {
      const [x, , z] = onChest(0.36, 0.14, 0.026);
      s.box(0.085, 0.09, 0.012, HIDE2, [x, 0.14, z], [-0.05, 0.3, 0]);
      for (const [d, m] of [[-0.022, BARE], [0, BRASS], [0.02, WOOD]] as const) s.bar([x + d, 0.13, z + 0.004], [x + d * 1.15, 0.225 + d, z + 0.002], 0.0055, m, 0.0055, 7);
      s.stitch([-0.8, -0.4, 0, 0.4, 0.8].map((a) => onChest(a, 0.325, 0.0215)), THREAD, 0.016, 0.0013);
    }
    // Deux bouteilles sanglées dans le dos, une bande de la couleur du bord sur chacune : on le reconnaît de derrière.
    for (const [x, m] of [[0.085, plateOf('#5d2a20')], [-0.085, plateOf('#57595a')]] as const) {
      s.loft([[-0.095, 0.05, 0.046, x, -0.215], [-0.085, 0.072, 0.066, x, -0.215], [-0.05, 0.078, 0.072, x, -0.215], [0.33, 0.078, 0.072, x, -0.215], [0.38, 0.068, 0.062, x, -0.215], [0.415, 0.044, 0.041, x, -0.215], [0.43, 0.028, 0.027, x, -0.215]], m, 18);
      s.loft([[signal(0.12, 0.0), 0.0785, 0.0725, x, -0.215], [signal(0.123, 0.003), 0.0798, 0.0738, x, -0.215], [0.243, 0.0798, 0.0738, x, -0.215], [0.246, 0.0785, 0.0725, x, -0.215]], PLATE, 18);
      s.loft([[0.425, 0.03, 0.028, x, -0.215], [0.45, 0.03, 0.028, x, -0.215], [0.452, 0.019, 0.018, x, -0.215], [0.5, 0.017, 0.016, x, -0.215]], BRASS, 12);
      s.at([x, 0.512, -0.215], [0, 0.4, 0], () => { s.run(Array.from({ length: 8 }, (_, i): V3 => [Math.cos((i / 8) * 6.283) * 0.028, 0, Math.sin((i / 8) * 6.283) * 0.028]), 0.0062, RUST, 6, 1, true); s.box(0.05, 0.006, 0.008, RUST, [0, 0, 0]); });
    }
    for (const y of [0.03, 0.285]) s.loft([[y, 0.168, 0.077, 0, -0.215, 3], [y + 0.004, 0.172, 0.081, 0, -0.215, 3], [y + 0.028, 0.172, 0.081, 0, -0.215, 3], [y + 0.032, 0.168, 0.077, 0, -0.215, 3]], BLACK, 20);
    s.box(0.25, 0.4, 0.016, BLACK, [0, 0.18, -0.142]);
    // Le détendeur et son cadran, le tuyau qui rejoint la ceinture.
    s.at([-0.04, 0.47, -0.17], [Math.PI / 2, 0, 0.3], () => s.loft([[-0.012, 0.028, 0.028], [0.012, 0.028, 0.028], [0.014, 0.022, 0.022]], BRASS, 14));
    for (const e of [-1, 1]) strap(s, [[e * 2.6, 0.3], [e * 2.2, 0.42], [e * 1.2, 0.442], [e * 0.6, 0.38], [e * 0.62, 0.24], [e * 1.1, 0.12], [e * 2.2, 0.06]], 0.042, HIDE2, 0.018);
    s.run([[-0.088, 0.49, -0.215], [-0.15, 0.49, -0.18], [-0.225, 0.37, -0.12], [-0.23, 0.16, -0.05], [-0.18, 0.0, 0.06]], 0.0115, stuff('#2a1c16', FAB.cuir), 8);
    // Le foulard du bord, contre les étincelles.
    swathe(s, TEAM, { y: 0.435, rx: 0.084, rz: 0.084, turns: 2, thick: signal(0.026, 0.036), front: 0.022, seed: 2 });
    return s.done();
  },
  head: () => shape('head', 1),
  armL: () => sleeve(1, SUIT, 1.02, (s) => { gauntlet(s); armband(s, -0.115, 0.06, 0.065, signal(0.05, 0.09), TEAM, 1.3); }),
  armR: () => sleeve(-1, SUIT, 1.02, (s) => { gauntlet(s); if (Sculpt.rough) armband(s, -0.115, 0.06, 0.065, 0.09, TEAM, -1.3); }),
  foreL: () => shape('foreL', 1),
  foreR: () => shape('foreR', 1),
  thighL: () => shape('thighL', 1),
  thighR: () => shape('thighR', 1),
  shinL: () => shape('shinL', 1),
  shinR: () => shape('shinR', 1),
  // Sa clé, grande comme sa jambe ; et son chalumeau, qui prend sa place dans la main.
  tool: () => grown(toolShape('cle'), 1.55),
  gear: () => toolShape('chalumeau'),
};
/** Un manchon de cuir jusqu'au coude, contre les étincelles. */
function gauntlet(s: Sculpt) {
  s.loft([[-0.312, 0.044, 0.048], [-0.295, 0.057, 0.06], [-0.24, 0.0605, 0.064], [-0.2, 0.0635, 0.067], [-0.194, 0.0655, 0.069], [-0.188, 0.062, 0.066]], HIDE, 13, 0.035, greasy(0.5));
}
function grown(g: THREE.BufferGeometry, k: number) {
  const big = new THREE.BufferGeometry();
  Sculpt.later(() => void big.copy(g).scale(k, k, k));
  return big;
}
const plateOf = (c: string): Stuff => stuff(c, FINISH.painted, 0.66);

// ------------------------------------------------------------ Le capitaine

/** De combien le revers s'ouvre, du bouton au col. */
const LAPEL = [0.02, 0.13, 0.25, 0.36, 0.42, 0.34];
const capitaine: Outfit = {
  pelvis: () => hips(HIDE2, (s) => {
    // L'étui vide sur la cuisse, une sacoche à cartes.
    s.at([0.19, -0.03, 0.03], [0.1, 0, 0.1], () => s.loft([[-0.13, 0.014, 0.026, 0, 0.02], [-0.05, 0.02, 0.036, 0, 0.012], [0.05, 0.023, 0.044], [0.06, 0.02, 0.04]], HIDE, 12, 0.02));
    s.at([-0.165, 0.06, -0.04], [0, -1.75, 0], () => pouch(s, 0.14, 0.13, 0.045, HIDE, HIDE2, BRASS));
  }),
  torso: () => {
    const s = new Sculpt().stout(1.16, 1, 1.28);
    coat(s, COAT, BRASS);
    nape(s, SKIN);
    // Une chemise, un gilet de cuir ; les revers s'ouvrent dessus, doublés à la couleur du bord.
    for (const e of [-1, 1]) {
      const rows = [0.1, 0.17, 0.25, 0.33, 0.39, 0.43].map((y, r) => {
        const inner = 0.1 + r * 0.045, wide = LAPEL[r];
        const line = [0, 0.33, 0.66, 1].map((t) => e * (inner + wide * t));
        const out = line.map((a, i) => onChest(a, y, 0.036 - i * 0.003)), back = line.map((a) => onChest(a, y, 0.016)).reverse();
        return e > 0 ? [...out, ...back] : [...out, ...back].reverse();
      });
      // Le revers est du drap du manteau, usé jusqu'à la trame ; il n'en reste de couleur qu'un liseré.
      s.grid(rows, signal(0, 1) ? TEAM : HIDE2, soiled(0.0, 0.5, 0.35));
      if (!Sculpt.rough) s.run([0.115, 0.17, 0.25, 0.33, 0.39, 0.425].map((y, r) => onChest(e * (0.11 + r * 0.045 + LAPEL[r]), y, 0.032)), 0.0045, TEAM, 6);
    }
    collar(s, COAT, 0.62, 0.535);
    // Le baudrier et le ceinturon.
    strap(s, [[2.5, 0.38], [1.35, 0.43], [0.6, 0.35], [-0.3, 0.2], [-1.2, 0.05], [-2.4, 0.03]], 0.044, HIDE, 0.044);
    s.loft([[-0.01, 0.166, 0.127, 0, 0, 2.3], [-0.006, 0.171, 0.132, 0, 0, 2.3], [0.04, 0.171, 0.132, 0, 0, 2.3], [0.044, 0.166, 0.127, 0, 0, 2.3]], HIDE, 17);
    s.box(0.066, 0.056, 0.01, BRASS, [0, 0.018, 0.139]);
    // Le foulard de cou, une chaîne de montre.
    swathe(s, RAG, { y: 0.44, rx: 0.074, rz: 0.076, turns: 2, thick: 0.023, front: 0.012, seed: 3 });
    if (!Sculpt.rough) s.run([onChest(0.35, 0.12, 0.03), onChest(0.2, 0.085, 0.034), onChest(-0.05, 0.09, 0.034), onChest(-0.25, 0.13, 0.03)], 0.0026, BRASS, 5);
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.12);
    face(s, SKIN, GREYING, 1, true, 0.8);
    // La casquette de mécanicien, visière cirée, lunettes de route relevées. Le bandeau est à la couleur du bord.
    s.loft([[0.186, 0.0785, 0.0985, 0, 0.012], [0.19, 0.0815, 0.1015, 0, 0.012], [0.214, 0.083, 0.103, 0, 0.012], [0.218, 0.08, 0.1, 0, 0.012]], TEAM, 18, 0.01);
    s.loft([[0.212, 0.082, 0.102, 0, 0.012], [0.232, 0.099, 0.118, 0, 0.006], [0.25, 0.108, 0.126, -0.004, 0.001], [0.264, 0.103, 0.12, -0.006, -0.002], [0.271, 0.07, 0.084, -0.006, -0.004], [0.2735, 0.03, 0.04, -0.004, -0.004], [0.274, 0.004, 0.005, -0.004, -0.004]] as Ring[], signal(0, 1) ? TEAM : COAT, 18, 0.03, greasy(0.4));
    s.at([0, 0.188, 0.096], [0.42, 0, 0], () => s.loft([[-0.004, 0.066, 0.056, 0, 0.012, 2.4], [0, 0.07, 0.06, 0, 0.012, 2.4], [0.004, 0.066, 0.056, 0, 0.012, 2.4]], stuff('#171310', FAB.cuir, 0.6), 18));
    goggles(s, 0.232, 0.113, -0.4);
    s.loft([[0.222, 0.0935, 0.113, 0, 0.008], [0.225, 0.0965, 0.116, 0, 0.007], [0.24, 0.1045, 0.123, -0.002, 0.004], [0.243, 0.103, 0.121, -0.003, 0.003]], HIDE2, 18);
    // Une moustache.
    if (!Sculpt.rough) for (const e of [-1, 1]) {
      // Grosse au milieu, elle retombe en pointe au coin de la bouche.
      s.at([e * 0.002, 0.1045, 0.1175], [0.25, e * 0.42, e * -1.85], () => s.loft([[-0.004, 0.0075, 0.007], [0.008, 0.0105, 0.0085], [0.022, 0.0092, 0.0075, 0.001, -0.001], [0.036, 0.005, 0.0045, 0.004, -0.003], [0.044, 0.0012, 0.0012, 0.0075, -0.004]], GREYING, 12, 0.1));
    }
    return s.done();
  },
  armL: () => sleeve(1, COAT, 1.04),
  armR: () => sleeve(-1, COAT, 1.04),
  capL: () => epaulette(1),
  capR: () => epaulette(-1),
  foreL: () => forearm(COAT, 1.04, (s) => armband(s, -0.075, 0.052, 0.056, signal(0.026, 0.05), TEAM, 0, false)),
  foreR: () => forearm(COAT, 1.04, (s) => armband(s, -0.075, 0.052, 0.056, signal(0.026, 0.05), TEAM, 0, false)),
  thighL: () => thigh(1, 0.98),
  thighR: () => thigh(-1, 0.98),
  shinL: () => shin(1),
  shinR: () => shin(1),
  ...greatcoat(COAT, 0.62),
  tool: () => {
    const s = new Sculpt().stout(1.35);
    return hammer(s, !Sculpt.rough).done();
  },
  // Son revolver, dans la main gauche : le canon prolonge le bras.
  gear: () => {
    const s = new Sculpt().stout(1.3);
    revolver(s, false);
    s.at(DRUM, [0, 0, 0], () => drum(s));
    s.at([0, 0.084, -0.006], [-0.56, 0, 0], () => cock(s));
    return s.done().rotateZ(Math.PI).rotateX(Math.PI / 2);
  },
};
/** Une patte d'épaule matelassée, une bande de la couleur du bord, un galon de laiton. */
function epaulette(e: number) {
  const s = new Sculpt().stout(1.2, 1, 1.2);
  s.loft([[0.092, 0.014, 0.034, -e * 0.055], [0.084, 0.056, 0.07, -e * 0.035], [0.058, 0.082, 0.089, -e * 0.008], [0.02, 0.09, 0.096, e * 0.004], [-0.006, 0.092, 0.098, e * 0.006], [-0.016, 0.087, 0.093, e * 0.006]], signal(0, 1) ? TEAM : COAT, 16, 0.02);
  s.loft([[-0.002, 0.0905, 0.0965, e * 0.006], [0.001, 0.0932, 0.0992, e * 0.006], [signal(0.013, 0.026), 0.0928, 0.0988, e * 0.005], [signal(0.016, 0.03), 0.09, 0.096, e * 0.004]], TEAM, 16, 0.03);
  if (!Sculpt.rough) s.at([-e * 0.012, 0.084, 0], [0, 0, -e * 0.32], () => { s.box(0.1, 0.01, 0.046, HIDE2, [0, 0, 0]); for (const x of [-0.03, 0.0, 0.03]) s.box(0.006, 0.004, 0.047, BRASS, [x, 0.006, 0]); });
  return s.done();
}

type Outfit = Partial<Record<Limb, () => THREE.BufferGeometry>>;
const OUTFITS: Record<Trade, Outfit> = { tireur, abordeur, pillard, mecano, capitaine };

// ------------------------------------------------------------ Les Suies : des casques ronds de chaudronnier, un foyer sur le dos

const COPPER = stuff('#6e4229', FINISH.brass, 0.5);
const SOOTY = stuff('#2e2a27', FINISH.cast, 0.5);
const COAL: Stuff = { c: '#ff6a1c', lit: true };
/** Un casque en boule. `eyes` : un gros hublot, ou trois petits ; `wide` : le bord d'un casque de fondeur. */
function dome(s: Sculpt, mat: Stuff, eyes: 1 | 3, wide: boolean) {
  s.loft([[-0.045, 0.085, 0.095, 0, 0.006], [-0.03, 0.112, 0.122, 0, 0.008], [0.02, 0.132, 0.143, 0, 0.012], [0.09, 0.14, 0.152, 0, 0.012], [0.16, 0.13, 0.142, 0, 0.01], [0.215, 0.102, 0.113, 0, 0.006], [0.25, 0.062, 0.07, 0, 0.002], [0.262, 0.003, 0.003]], mat, 30);
  s.loft([[-0.05, 0.12, 0.13, 0, 0.006], [-0.045, 0.142, 0.152, 0, 0.008], [-0.022, 0.142, 0.152, 0, 0.008], [-0.017, 0.12, 0.13, 0, 0.008]], COPPER, 26);
  s.slab([[0.1, 0.165], [0.175, 0.145], [0.235, 0.09], [0.275, 0.0], [0.24, -0.085], [0.17, -0.14], [0.09, -0.15], [0.16, -0.1], [0.22, -0.05], [0.245, 0.0], [0.22, 0.06], [0.16, 0.115]], 0.03, COPPER);
  const port = (x: number, y: number, r: number, turn: number) => s.at([x, y, 0.012], [0, turn, 0], () => s.at([0, 0, 0.132], [Math.PI / 2, 0, 0], () => {
    s.loft([[-0.03, r, r], [0.02, r, r], [0.032, r * 0.94, r * 0.94], [0.032, r * 0.76, r * 0.76], [0.015, r * 0.74, r * 0.74]], COPPER, 24);
    s.loft([[0.01, r * 0.74, r * 0.74], [0.018, r * 0.7, r * 0.7]], EMBER, 20);
    for (const d of r > 0.05 ? [-0.4, 0, 0.4] : [0]) s.bar([r * d, 0.034, -r * 0.8], [r * d, 0.034, r * 0.8], 0.005, SOOTY, 0.005, 6);
  }));
  if (eyes === 1) port(0, 0.095, 0.072, 0); else for (const [x, t] of [[0, -0.62], [0, 0], [0, 0.62]]) port(x, 0.1, 0.04, t);
  if (wide) s.loft([[0.13, 0.135, 0.147, 0, 0.01], [0.118, 0.2, 0.225, 0, -0.012], [0.124, 0.206, 0.232, 0, -0.012], [0.15, 0.134, 0.146, 0, 0.01]], mat, 30);
  // L'évent, derrière, coudé de travers.
  s.run([[-0.05, 0.12, -0.12], [-0.06, 0.13, -0.18], [-0.07, 0.2, -0.2], [-0.075, 0.3, -0.195]], 0.02, COPPER, 9);
  if (!Sculpt.rough) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; s.at([Math.sin(a) * 0.144, -0.033, 0.008 + Math.cos(a) * 0.154], [Math.PI / 2, 0, -a], () => s.turned([[0, 0.0075], [0.004, 0.007], [0.006, 0.0035]], BARE, 7)); }
  return s;
}
const capped = (mat: Stuff, eyes: 1 | 3, wide = false) => () => dome(new Sculpt().stout(1.2), mat, eyes, wide).done();
/** Le foyer qu'ils portent sur le dos : une petite chaudière, sa porte qui rougeoie, deux tuyaux. */
const hearth = (big = 1) => () => {
  const s = new Sculpt().stout(big);
  const z = -0.22;
  s.loft([[0.0, 0.1, 0.09, 0, z], [0.03, 0.17, 0.15, 0, z], [0.06, 0.18, 0.16, 0, z], [0.36, 0.18, 0.16, 0, z], [0.42, 0.14, 0.125, 0, z], [0.45, 0.06, 0.055, 0, z]], SOOTY, 26);
  for (const y of [0.07, 0.35]) s.loft([[y - 0.014, 0.18, 0.16, 0, z], [y - 0.01, 0.19, 0.17, 0, z], [y + 0.01, 0.19, 0.17, 0, z], [y + 0.014, 0.18, 0.16, 0, z]], COPPER, 26);
  // La grille : le feu se voit de loin, c'est à lui qu'on reconnaît un Suie de dos.
  s.box(0.2, 0.17, 0.03, COPPER, [0, 0.21, z - 0.155]);
  s.box(0.155, 0.125, 0.02, COAL, [0, 0.21, z - 0.166]);
  for (const x of [-0.052, -0.017, 0.017, 0.052]) s.box(0.011, 0.14, 0.012, SOOTY, [x, 0.21, z - 0.178]);
  for (const [x, h] of [[-0.09, 0.74], [0.08, 0.62]]) { s.run([[x, 0.4, z], [x * 1.05, h - 0.1, z - 0.01], [x * 1.2, h, z - 0.03]], 0.032, SOOTY, 11); s.at([x * 1.2, h, z - 0.03], [0, 0, 0], () => s.loft([[-0.02, 0.034, 0.034], [0.03, 0.05, 0.05], [0.035, 0.036, 0.036]], COPPER, 12)); }
  return s.done();
};
if (SUIES) {
  Object.assign(tireur, { head: capped(COPPER, 1, true), capL: () => pauldron(1, PLATE), capR: () => pauldron(-1, SOOTY) });
  Object.assign(pillard, { head: capped(SOOTY, 1), gear: hearth(1.25), capL: () => pauldron(1, SOOTY), capR: () => pauldron(-1, COPPER) });
  Object.assign(mecano, { head: capped(COPPER, 3), capL: () => pauldron(1, COPPER), capR: () => pauldron(-1, SOOTY) });
  Object.assign(abordeur, { head: capped(SOOTY, 3), back: () => { const s = new Sculpt(); return s.loft([[-0.02, 0.05, 0.03]], SOOTY, 6).done(); } });
  abordeur.back = hearthBack;
}
function hearthBack() { const g = hearth(1.5)(), low = new THREE.BufferGeometry(); Sculpt.later(() => void low.copy(g).translate(0, -0.62, 0.04)); return low; }

// ------------------------------------------------------------ Les Haubans : des gens de voile, longs cirés, casques d'émail à aileron

const OILSKIN = stuff('#4b6e68', FAB.cuir, 0.25);
const DEEP = stuff('#37524e', FAB.cuir, 0.3);
const OCHRE = stuff('#94702f', FAB.cuir, 0.3);
const ENAMEL = stuff('#7d978c', FINISH.painted, 0.24);
const SLIT = stuff('#0a0d0c', FAB.verre);
/** Un casque profilé comme une étrave : une visière sombre d'un seul trait, un protège-nuque, du laiton aux tempes. */
function prow(s: Sculpt) {
  s.loft([[-0.035, 0.03, 0.05, 0, 0.062], [0.0, 0.066, 0.088, 0, 0.044], [0.06, 0.088, 0.114, 0, 0.03], [0.13, 0.096, 0.126, 0, 0.02], [0.19, 0.09, 0.122, 0, 0.008], [0.235, 0.066, 0.096, 0, -0.008], [0.262, 0.03, 0.05, 0, -0.022], [0.268, 0.003, 0.004, 0, -0.026]], ENAMEL, 30);
  hang(s, -1.15, 1.15, [[0.118, 0.1, 0.13, 0, 0.02], [0.158, 0.099, 0.13, 0, 0.016]], SLIT, { edge: [0.2, 0.04], thick: 0.004, rag: 0, dust: 0, cols: Sculpt.rough ? 6 : 17 });
  for (const y of [0.112, 0.161]) hang(s, -1.25, 1.25, [[y, 0.102, 0.133, 0, 0.019], [y + 0.009, 0.102, 0.133, 0, 0.018]], BRASS, { edge: [0.2, 0.01], thick: 0.006, rag: 0, dust: 0, cols: Sculpt.rough ? 6 : 17 });
  hang(s, 1.9, Math.PI * 2 - 1.9, [[0.09, 0.1, 0.12, 0, 0.012], [0.0, 0.112, 0.135, 0, 0], [-0.09, 0.15, 0.165, 0, -0.01]], OILSKIN, { flutes: 5, depth: 0.01, rag: 0.01, dust: 0.2, thick: 0.01, seed: 3 });
  for (const e of [-1, 1]) s.at([e * 0.094, 0.135, 0.0], [0, 0, e * -Math.PI / 2], () => s.loft([[-0.01, 0.036, 0.036], [0.012, 0.034, 0.034], [0.02, 0.02, 0.02]], BRASS, 16));
  return s;
}
/** L'aileron, du front à la nuque, filé vers l'arrière ; un liseré à la couleur du bord. */
const fin = (s: Sculpt, k: number) => {
  s.slab([[0.2, 0.11], [0.26, 0.085], [0.27 + 0.1 * k, -0.02], [0.27 + 0.15 * k, -0.13], [0.22 + 0.07 * k, -0.15], [0.17, -0.125], [0.23, -0.06], [0.25, 0.02], [0.235, 0.07]], 0.02, ENAMEL);
  s.slab([[0.262, 0.088], [0.276 + 0.1 * k, -0.018], [0.28 + 0.15 * k, -0.135], [0.262 + 0.15 * k, -0.128], [0.256 + 0.1 * k, -0.02], [0.245, 0.075]], 0.028, TEAM);
};
const robe = (mat: Stuff, long: number, seed: number) => ({
  tailL: () => tail(0.22, 1.9, mat, long, seed), tailR: () => tail(-1.9, -0.22, mat, long, seed + 1), back: () => tail(1.72, Math.PI * 2 - 1.72, mat, long * 1.04, seed + 2),
});
if (HAUBANS) {
  Object.assign(pillard, { head: () => { const s = prow(new Sculpt().stout(1.16)); fin(s, 1); return s.done(); },
    gear: () => { const s = new Sculpt(); s.at([0, 0.22, -0.17], [0, 0, 0.9], () => { s.loft([[-0.42, 0.05, 0.05], [-0.4, 0.1, 0.1], [0.4, 0.1, 0.1], [0.42, 0.05, 0.05]], CANVAS, 16, 0.03); for (const y of [-0.2, 0.2]) s.loft([[y - 0.02, 0.106, 0.106], [y + 0.02, 0.106, 0.106]], HIDE2, 14); }); return s.done(); },
    capL: () => flap(OILSKIN, 0.24)(1), capR: () => flap(OILSKIN, 0.24)(-1), ...robe(OILSKIN, 0.6, 3) });
  Object.assign(tireur, { head: () => {
    const s = new Sculpt().stout(1.14);
    face(s, SKIN, HAIR, 0.7, true, 0.2);
    s.loft([[-0.01, 0.064, 0.066, 0, 0.012], [0.03, 0.07, 0.083, 0, 0.022], [0.07, 0.075, 0.1, 0, 0.022], [0.11, 0.0805, 0.1135, 0, 0.018], [0.134, 0.082, 0.113, 0, 0.012], [0.139, 0.079, 0.106, 0, 0.012]], DEEP, 20, 0.02);
    goggles(s, 0.16, 0.112, 0.02);
    // Un suroît : le bord court devant, long dans la nuque.
    s.loft([[0.186, 0.1, 0.12, 0, 0.008], [0.168, 0.145, 0.185, 0, -0.035], [0.15, 0.168, 0.225, 0, -0.075], [0.157, 0.172, 0.23, 0, -0.076], [0.2, 0.1, 0.12, 0, 0.004], [0.25, 0.088, 0.106, 0, 0.002], [0.283, 0.062, 0.076, 0, 0], [0.297, 0.02, 0.026, 0, 0], [0.299, 0.002, 0.002, 0, 0]], OCHRE, 30, 0.01);
    s.loft([[0.196, 0.103, 0.124, 0, 0.005], [0.2, 0.106, 0.127, 0, 0.005], [0.218, 0.102, 0.123, 0, 0.004], [0.222, 0.098, 0.119, 0, 0.004]], TEAM, 20);
    return s.done();
  }, capL: () => flap(DEEP, 0.22)(1), capR: () => flap(DEEP, 0.22)(-1), ...robe(DUSTER, 0.68, 6) });
  Object.assign(mecano, { head: () => {
    const s = prow(new Sculpt().stout(1.16));
    // Deux cornets de sirène aux tempes.
    for (const e of [-1, 1]) s.at([e * 0.1, 0.15, -0.02], [-0.5, 0, e * -1.0], () => s.loft([[0, 0.022, 0.022], [0.06, 0.026, 0.026], [0.11, 0.045, 0.045], [0.135, 0.07, 0.07], [0.14, 0.066, 0.066], [0.12, 0.03, 0.03]], BRASS, 18));
    return s.done();
  }, capL: () => flap(OCHRE, 0.18)(1), capR: () => flap(OCHRE, 0.18)(-1), ...robe(DEEP, 0.5, 9) });
  Object.assign(abordeur, { head: () => {
    const s = prow(new Sculpt().stout(1.22));
    // Une grande crête en demi-lune, d'une épaule à l'autre : on le voit venir par-dessus les autres.
    const arc = (r: number, a0: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((Math.PI - 2 * a0) * i) / n; return [0.13 + Math.sin(a) * r, Math.cos(a) * r]; });
    s.at([0, 0, -0.02], [0, Math.PI / 2, 0], () => { s.slab([...arc(0.29, 0.25, 16), ...arc(0.13, 0.4, 12).reverse()], 0.024, ENAMEL); s.slab([...arc(0.3, 0.25, 16), ...arc(0.27, 0.25, 16).reverse()], 0.034, BRASS); });
    return s.done();
  }, tailL: () => tail(0.5, 1.9, OILSKIN, 0.6, 2), tailR: () => tail(-1.9, -0.5, OILSKIN, 0.6, 4) });
  Object.assign(capitaine, { head: () => { const s = prow(new Sculpt().stout(1.18)); fin(s, 1.8); return s.done(); }, ...robe(OILSKIN, 0.7, 1) });
}

/** Du creux du poing au bout de ce qu'il tient : la bouche du fusil, la flamme du chalumeau. */
export const MUZZLE: V3 = [0, -0.058, 1.36];
export const FLAME: V3 = [0, -0.09, 0.39];
/** La gueule du revolver, dans le repère de la main gauche. */
export const PISTOL: V3 = [0, -MOUTH * 1.12, -BORE * 1.12];

const made = new Map<string, THREE.BufferGeometry>();
/** Un homme entier fondu en une seule forme : `aPart` dit à quel morceau appartient chaque sommet. */
export function dress(kind: Trade, sight: 'near' | 'mid' | 'far'): THREE.BufferGeometry {
  const key = `${kind}${sight}`;
  const old = made.get(key);
  if (old && (Sculpt.tape || old.attributes.position)) return old;
  Sculpt.rough = sight === 'far', Sculpt.mid = sight === 'mid';
  try {
    const outfit = OUTFITS[kind];
    const parts = LIMBS.map((limb) => outfit[limb]?.() ?? (/^(hand|boot)/.test(limb) ? shape(limb as 'handL', 0) : null));
    const geo = new THREE.BufferGeometry();
    Sculpt.later(function* () {
      const worn = parts.flatMap((g, i) => (g ? [{ g, i, n: g.getAttribute('position').count }] : []));
      const total = worn.reduce((s, { n }) => s + n, 0);
      for (const [name, { array, itemSize }] of Object.entries(worn[0].g.attributes)) {
        const all = new (array.constructor as typeof Float32Array)(total * itemSize);
        let at = 0;
        for (const { g, n } of worn) all.set(g.getAttribute(name).array, at), at += n * itemSize;
        geo.setAttribute(name, new THREE.BufferAttribute(all, itemSize));
        yield;
      }
      const part = new Float32Array(total);
      let at = 0;
      for (const { i, n } of worn) part.fill(i, at, (at += n));
      geo.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    });
    sound(geo);
    made.set(key, geo);
    return geo;
  } finally {
    Sculpt.rough = Sculpt.mid = false;
  }
}
