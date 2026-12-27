import * as THREE from 'three';
import { CHEST, goggles, onChest, PARTS, Sculpt, shape, strap, stuff, type Ring, type Stuff } from '../crew/body';
import { FAB } from '../crew/fabric';
import { face, greasy, hang, lowerArm, lowerLeg, nape, pouch, soiled, swathe, upperArm, upperLeg, workBoot } from '../crew/garment';
import { sound } from '../crew/sculpt';
import { FINISH, type V3 } from '../parts';

// Le vestiaire de l'abordage. Deux peuples qu'on reconnaît à la silhouette et à la matière, jamais à une couleur de camp :
// les Suies (les miens), noirs et trapus : cuir noirci, tablier, casque de fonte bombé, outils de mineur au manche de bois ;
// les Haubans (en face), clairs et longs : cirés vert-de-gris qui battent, casque émaillé à cimier ou suroît, lames nues.
// Cotes en mètres, pour un homme de 1,74 m ; le costaud a le même squelette, plus large, dessiné 1,7 fois plus grand.

/** Les morceaux d'un homme : ceux du squelette, puis ce qu'il porte au bras gauche, trois pans de manteau, deux épaules. */
export const LIMBS = [...PARTS, 'gear', 'tailL', 'tailR', 'back', 'capL', 'capR'] as const;
export type Limb = (typeof LIMBS)[number];
export const N = LIMBS.length;
export const AT = Object.fromEntries(LIMBS.map((l, i) => [l, i])) as Record<Limb, number>;
export const TENUES = ['suie0', 'suie1', 'suie2', 'hauban0', 'hauban1', 'hauban2', 'chaudronnier', 'scaphandrier', 'servant'] as const;
export type Tenue = (typeof TENUES)[number];
type Habit = Partial<Record<Limb, () => THREE.BufferGeometry>>;
/** L'anneau de levage du costaud, dans le repère de son buste : c'est là que mord le crochet. */
export const ANNEAU: V3 = [0, 0.2, 0.345];

// Les Suies : du noir mat, un peu de cuivre et de fer poli par la main.
const NOIR = stuff('#0b0b0d', FAB.cuir, 0.12), NOIR2 = stuff('#131315', FAB.cuir, 0.16), TABLIER = stuff('#2b1c13', FAB.cuir, 0.32);
const BURE = stuff('#111113', FAB.toile, 0), CHARBON = stuff('#0c0c0e', FAB.toile, 0);
const FONTE = stuff('#2b2e33', FINISH.cast, 0.1), FONTE2 = stuff('#17181b', FINISH.cast, 0.16), CUIVRE = stuff('#6b3f26', FINISH.brass, 0.5);
const GANT = stuff('#2e1f17', FAB.cuir, 0.35), BOTTE = stuff('#0f0d0c', FAB.cuir, 0.25), CHIFFON = stuff('#4a2a1e', FAB.toile, 0.3);
// Les Haubans : clairs, blanchis par le sel : émail ivoire, ciré vert-de-gris pâli, toile à voile, un peu d'ocre et de laiton.
const CIRE = stuff('#aaa68c', FAB.toile, 0.24), CIRE2 = stuff('#838672', FAB.toile, 0.3), OCRE = stuff('#b0935a', FAB.toile, 0.34);
const VOILE = stuff('#b3a78c', FAB.toile, 0.4), LIEGE = stuff('#a98d66', FAB.laine, 0.45), EMAIL = stuff('#cbc8b2', FINISH.painted, 0.46);
/** L'émail du scaphandrier : le plus vieux du bord, sali jusqu'au fer. */
const VIEUX = stuff('#989480', FINISH.painted, 0.74);
const EMAIL2 = stuff('#8f9484', FINISH.painted, 0.5), LAITON = stuff('#96723c', FINISH.brass, 0.45), BOTTE2 = stuff('#3b2c20', FAB.cuir, 0.35), GANT2 = stuff('#8a7450', FAB.cuir, 0.35);
// Pour tous.
const SANGLE = stuff('#2e2017', FAB.cuir, 0.5), LAME = stuff('#c2c1ba', FAB.acier, 0.22), NU = stuff('#8d8a86', FAB.acier, 0.45), BOIS = stuff('#7a5838', FAB.bois, 0.5);
const PEAU = stuff('#8a614c', FAB.peau), CENDRE = stuff('#6b4a3b', FAB.peau), POIL = stuff('#1f1813', FAB.laine), GRIS = stuff('#5d544a', FAB.laine), CORDE = stuff('#8a7450', FAB.corde);
const VERRE = stuff('#0f0e0c', FAB.verre), VIDE = stuff('#070606'), PLOMB = stuff('#3f4042', FINISH.zinc, 0.5);

const fin = () => !Sculpt.rough && !Sculpt.mid;
const tour = (n: number, f: (a: number, i: number) => void, from = 0) => { for (let i = 0; i < n; i++) f(from + (i / n) * Math.PI * 2, i); };
/** Un rang de rivets autour d'une forme ronde. */
function rivets(s: Sculpt, n: number, y: number, rx: number, rz: number, r: number, mat: Stuff, cz = 0, from = 0) {
  if (Sculpt.rough) return;
  tour(n, (a) => s.at([Math.sin(a) * rx, y, cz + Math.cos(a) * rz], [Math.PI / 2, 0, -a], () => s.turned([[-0.003, r], [r * 0.4, r * 0.88], [r * 0.75, r * 0.45]], mat, 8)), from);
}
/** Un cercle de fer autour d'un fût : quatre anneaux, arête cassée. */
const cercle = (s: Sculpt, y: number, h: number, rx: number, rz: number, out: number, mat: Stuff, cz = 0, q = 2, n = 26) =>
  s.loft([[y - h / 2, rx, rz, 0, cz, q], [y - h / 2 + 0.003, rx + out, rz + out, 0, cz, q], [y + h / 2 - 0.003, rx + out, rz + out, 0, cz, q], [y + h / 2, rx, rz, 0, cz, q]], mat, n);

// ------------------------------------------------------------ Les membres communs

function bassin(toile: Stuff, ceinture: Stuff, boucle: Stuff, plus?: (s: Sculpt) => void) {
  const s = new Sculpt().stout(1.16, 1, 1.24);
  s.loft([[-0.11, 0.07, 0.066, 0, -0.005], [-0.07, 0.136, 0.104, 0, -0.008, 2.3], [-0.01, 0.156, 0.116, 0, -0.01, 2.4], [0.06, 0.15, 0.11, 0, -0.004, 2.4], [0.12, 0.146, 0.106]], toile, 15, 0.03, greasy(0.3));
  cercle(s, 0.08, 0.056, 0.161, 0.119, 0.006, ceinture, 0, 2.4, 18);
  s.box(0.058, 0.048, 0.01, boucle, [0.01, 0.08, 0.128]);
  plus?.(s);
  return s.done();
}
const manche = (e: number, toile: Stuff, large: number, plus?: (s: Sculpt, e: number) => void) => { const s = new Sculpt().stout(1.24, 1, 1.24); upperArm(s, e, toile, large); plus?.(s, e); return s.done(); };
const avant = (toile: Stuff, gant: Stuff, large: number, plus?: (s: Sculpt) => void) => { const s = new Sculpt().stout(1.3, 1, 1.3); lowerArm(s, toile, gant, SANGLE, NU, large); plus?.(s); return s.done(); };
const cuisse = (e: number, toile: Stuff, large: number, plus?: (s: Sculpt, e: number) => void) => { const s = new Sculpt().stout(1.32, 0.94, 1.28); upperLeg(s, toile, large); plus?.(s, e); return s.done(); };
const tibia = (toile: Stuff, botte: Stuff, large: number, plus?: (s: Sculpt) => void) => { const s = new Sculpt().stout(1.36, 0.92, 1.32); lowerLeg(s, toile, botte, SANGLE, NU, large); plus?.(s); return s.done(); };
const soulier = (cuir: Stuff, fer: Stuff): Habit => { const f = () => { const s = new Sculpt(); workBoot(s, cuir, stuff('#0d0b0a', FAB.cuir), fer); return s.done(); }; return { bootL: f, bootR: f }; };
/** Un pan de manteau, qui suivra son genou. */
const pan = (de: number, a: number, mat: Stuff, long: number, seed: number, ample = 1) => {
  const s = new Sculpt().stout(1.14, 1, 1.2), k = ample;
  hang(s, de, a, [[0.105, 0.166, 0.13], [0.02, 0.184 * k, 0.143 * k], [-0.14, 0.212 * k, 0.165 * k, 0, 0.002], [-0.34, 0.238 * k, 0.194 * k, 0, 0.002], [-long, 0.256 * k, 0.22 * k]], mat, { flutes: 5.5, depth: 0.042, rag: 0.03, dust: 0.4, seed, thick: 0.009 });
  return s.done();
};
/** Un manteau fendu devant et sur les côtés. */
const ciré = (mat: Stuff, long: number, seed: number, ample = 1): Habit => ({ tailL: () => pan(0.16, 1.9, mat, long, seed, ample), tailR: () => pan(-1.9, -0.16, mat, long, seed + 1, ample), back: () => pan(1.72, Math.PI * 2 - 1.72, mat, long * 1.05, seed + 2, ample) });
const jupe = (mat: Stuff, long: number): Habit => ({ tailL: () => pan(-0.02, 1.15, mat, long, 4, 0.96), tailR: () => pan(-1.15, 0.02, mat, long, 5, 0.96) });
/** Des genouillères de fer sanglées. */
const genou = (mat: Stuff) => (s: Sculpt) => {
  s.loft([[0.085, 0.024, 0.014, 0, 0.064], [0.06, 0.05, 0.03, 0, 0.056], [0.01, 0.06, 0.038, 0, 0.052], [-0.04, 0.052, 0.032, 0, 0.054], [-0.065, 0.034, 0.02, 0, 0.058]], mat, 13);
  if (fin()) cercle(s, 0.0, 0.022, 0.062, 0.07, 0.003, SANGLE, 0, 2, 14);
};
/** L'épaule en fonte d'un Suie : une calotte et une lame dessous. */
const spalière = (e: number, mat: Stuff, k = 1, bord = FONTE2) => {
  const s = new Sculpt().stout(1.14, 1, 1.14);
  s.at([0, 0, 0], [0, 0, 0], () => {
    s.loft([[-0.115, 0.1, 0.108, e * 0.02, 0, 2.2], [-0.108, 0.105, 0.114, e * 0.02, 0, 2.2], [-0.04, 0.1, 0.108, e * 0.014, 0, 2.2]], bord, 18);
    s.loft([[0.12, 0.012, 0.03, -e * 0.05], [0.112, 0.056, 0.072, -e * 0.038], [0.085, 0.09, 0.1, -e * 0.016], [0.035, 0.11, 0.122, e * 0.004], [-0.03, 0.114, 0.128, e * 0.016], [-0.044, 0.12, 0.134, e * 0.018], [-0.054, 0.117, 0.131, e * 0.018]], mat, 20);
    if (fin()) for (let i = 0; i < 9; i++) { const a = e * 1.57 + (i - 4) * 0.36; s.at([e * 0.016 + Math.sin(a) * 0.118, -0.028, Math.cos(a) * 0.131], [Math.PI / 2, 0, -a], () => s.turned([[-0.004, 0.008], [0.003, 0.007], [0.006, 0.0036]], NU, 7)); }
  }, [k, k, k]);
  return s.done();
};
/** La pèlerine d'un Hauban : elle tombe droit de l'épaule, ourlet cousu. */
const pèlerine = (e: number, mat: Stuff, long = 0.22, ourlet = mat) => {
  const s = new Sculpt().stout(1.2, 1, 1.2);
  s.loft([[0.088, 0.024, 0.04, -e * 0.075], [0.076, 0.07, 0.078, -e * 0.045], [0.036, 0.092, 0.099, -e * 0.014], [-0.05, 0.099, 0.112, e * 0.002], [-long, 0.115, 0.134, e * 0.014]] as Ring[], mat, 17, 0.045, soiled(-long * 1.6, 0.0, 0.25));
  s.loft([[-long - 0.004, 0.115, 0.134, e * 0.014], [-long + 0.003, 0.12, 0.139, e * 0.014], [-long + 0.024, 0.117, 0.136, e * 0.013], [-long + 0.03, 0.11, 0.128, e * 0.012]], ourlet, 17, 0.045);
  return s.done();
};
/** Les gens du bord ont des mains d'homme ; le costaud, des battoirs : la même forme, grandie autour du poignet. */
function grandi(limb: 'handL' | 'handR' | 'bootL' | 'bootR', k: V3, plus?: (s: Sculpt) => void) {
  const base = shape(limb, 0), extra = plus && (() => { const s = new Sculpt(); plus(s); return s.done(); })();
  const out = new THREE.BufferGeometry();
  Sculpt.later(() => {
    const big = base.clone().scale(...k);
    if (!extra) return void out.copy(big);
    for (const [name, at] of Object.entries(big.attributes)) {
      const more = extra.getAttribute(name), all = new (at.array.constructor as typeof Float32Array)(at.array.length + more.array.length);
      all.set(at.array as Float32Array); all.set(more.array as Float32Array, at.array.length);
      out.setAttribute(name, new THREE.BufferAttribute(all, at.itemSize));
    }
  });
  return out;
}

// ------------------------------------------------------------ Les Suies

/** Le casque de fonte, bombé, au bord roulé ; un bavolet de cuir couvre la nuque. */
function bombe(s: Sculpt, mat: Stuff, bord: number, haut = 0) {
  s.loft([[0.17, 0.118 + bord, 0.14 + bord, 0, 0.004], [0.166, 0.124 + bord, 0.146 + bord, 0, 0.004], [0.172, 0.127 + bord, 0.149 + bord, 0, 0.004], [0.182, 0.118 + bord * 0.6, 0.139 + bord * 0.6, 0, 0.005], [0.198, 0.104, 0.124, 0, 0.008], [0.235, 0.1, 0.12, 0, 0.007], [0.27 + haut * 0.5, 0.087, 0.105, 0, 0.004], [0.295 + haut, 0.06, 0.074, 0, 0.001], [0.308 + haut, 0.025, 0.03, 0, 0], [0.31 + haut, 0.003, 0.003]], mat, 28);
  // Une nervure de renfort, d'avant en arrière, et sa bande de cuivre.
  s.slab([[0.2, 0.134], [0.245, 0.127], [0.282 + haut * 0.6, 0.1], [0.315 + haut, 0.04], [0.322 + haut, 0], [0.315 + haut, -0.04], [0.282 + haut * 0.6, -0.093], [0.24, -0.115], [0.2, -0.12], [0.24, -0.1], [0.28, 0], [0.24, 0.1]], 0.02, FONTE2);
  cercle(s, 0.205, 0.014, 0.101, 0.121, 0.004, CUIVRE, 0.008, 2, 24);
  rivets(s, 10, 0.222, 0.101, 0.121, 0.0065, NU, 0.008, 0.3);
  hang(s, 1.75, Math.PI * 2 - 1.75, [[0.185, 0.106, 0.124, 0, 0.004], [0.1, 0.112, 0.13, 0, -0.002], [0.0, 0.14, 0.15, 0, -0.012]], NOIR2, { flutes: 5, depth: 0.012, rag: 0.012, dust: 0.2, thick: 0.009, seed: 2 });
  return s;
}
const foulard = (s: Sculpt, mat: Stuff) => s.loft([[-0.01, 0.064, 0.066, 0, 0.012], [0.03, 0.07, 0.083, 0, 0.022], [0.07, 0.075, 0.1, 0, 0.022], [0.11, 0.0805, 0.1135, 0, 0.018], [0.134, 0.082, 0.113, 0, 0.012], [0.139, 0.079, 0.106, 0, 0.012]], mat, 22, 0.03, greasy(0.4));
/** Le buste d'un Suie : veste de cuir noirci, croisillon de sangles dans le dos, bavette du tablier devant. */
function veste(s: Sculpt, mat: Stuff) {
  s.loft([[-0.04, 0.158, 0.118, 0, 0, 2.3], [0.05, 0.16, 0.12, 0, 0, 2.3], [0.15, 0.18, 0.132, 0, 0.003, 2.4], [0.26, 0.198, 0.143, 0, 0.004, 2.5], [0.34, 0.197, 0.136, 0, 0, 2.5], [0.395, 0.17, 0.114, 0, -0.008, 2.3], [0.43, 0.12, 0.09, 0, -0.01, 2.1], [0.46, 0.074, 0.07, 0, -0.004, 2]], mat, 20, 0.024, greasy(0.4));
  nape(s, CENDRE);
  return s;
}
function bavette(s: Sculpt, mat: Stuff) {
  hang(s, -0.98, 0.98, [[-0.03, 0.176, 0.136], [0.1, 0.184, 0.146, 0, 0.004], [0.24, 0.207, 0.157, 0, 0.008], [0.33, 0.2, 0.146]], mat, { flutes: 4, depth: 0.006, rag: 0, dust: 0.1, thick: 0.01 });
  // Les bretelles se croisent dans le dos : c'est ce que je vois d'eux, d'en haut.
  for (const e of [-1, 1]) strap(s, [[e * 0.62, 0.31], [e * 0.8, 0.39], [e * 1.3, 0.443], [e * 2.2, 0.41], [e * 2.75, 0.31], [e * 3.14, 0.2], [e * 3.55, 0.08], [e * 3.75, 0.0]], 0.046, TABLIER, 0.016);
  s.at(onChest(Math.PI, 0.2, 0.03), [Math.PI / 2, 0, 0], () => s.loft([[-0.008, 0.034, 0.034], [0.006, 0.034, 0.034], [0.01, 0.028, 0.028]], CUIVRE, 14));
}
const suie0: Habit = {
  ...soulier(BOTTE, FONTE2),
  pelvis: () => bassin(BURE, SANGLE, CUIVRE, (s) => {
    s.at([0.17, 0.055, -0.05], [0, 1.8, 0], () => pouch(s, 0.1, 0.12, 0.05, NOIR2, SANGLE, CUIVRE));
    // Une lampe de mineur éteinte pend à la hanche.
    s.at([-0.19, -0.03, -0.03], [0, 0, 0.08], () => { s.loft([[-0.09, 0.034, 0.034], [-0.08, 0.04, 0.04], [-0.03, 0.04, 0.04], [-0.025, 0.026, 0.026], [0.03, 0.026, 0.026], [0.035, 0.038, 0.038], [0.055, 0.02, 0.02]], CUIVRE, 14); s.run([[-0.03, 0.04, 0], [0, 0.1, 0], [0.03, 0.04, 0]], 0.004, NU, 6); });
  }),
  torso: () => { const s = veste(new Sculpt().stout(1.16, 1, 1.28), NOIR); bavette(s, TABLIER); swathe(s, CHIFFON, { y: 0.435, rx: 0.086, rz: 0.086, turns: 2, thick: 0.026, front: 0.02, seed: 1 }); return s.done(); },
  head: () => { const s = new Sculpt().stout(1.08); face(s, CENDRE, POIL, 0.7, true, 0.9); goggles(s, 0.158, 0.112, 0.02); bombe(s, FONTE, 0.016); return s.done(); },
  armL: () => manche(1, NOIR, 1.08), armR: () => manche(-1, NOIR, 1.08),
  capL: () => spalière(1, NOIR2, 0.92, NOIR), capR: () => spalière(-1, NOIR2, 0.92, NOIR),
  foreL: () => avant(NOIR, GANT, 1.05), foreR: () => avant(NOIR, GANT, 1.05),
  thighL: () => cuisse(1, BURE, 1), thighR: () => cuisse(-1, BURE, 1), shinL: () => tibia(BURE, BOTTE, 1, genou(NOIR2)), shinR: () => tibia(BURE, BOTTE, 1, genou(NOIR2)),
  ...jupe(TABLIER, 0.42),
  // La pioche : le fer en croissant, une pointe, un tranchant plat. Ce qui mord regarde -Y.
  tool: () => {
    const s = new Sculpt().stout(1.2);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.42, 0.019, 0.024], [-0.4, 0.021, 0.027], [-0.3, 0.0165, 0.021], [0.3, 0.017, 0.022], [0.56, 0.02, 0.029], [0.66, 0.022, 0.032], [0.665, 0.018, 0.028]], BOIS, 12));
    s.slab([[0.33, 0.46], [0.23, 0.56], [0.1, 0.625], [0.04, 0.65], [-0.04, 0.65], [-0.12, 0.622], [-0.25, 0.55], [-0.345, 0.45], [-0.36, 0.43], [-0.24, 0.505], [-0.12, 0.562], [-0.045, 0.58], [0.045, 0.58], [0.1, 0.57], [0.21, 0.515], [0.3, 0.44]], 0.034, FONTE);
    s.box(0.07, 0.1, 0.09, FONTE2, [0, 0, 0.615]);
    s.slab([[-0.25, 0.552], [-0.35, 0.452], [-0.375, 0.418], [-0.245, 0.503]], 0.022, NU, 0.004);
    return s.done();
  },
};
const suie1: Habit = {
  ...soulier(BOTTE, FONTE2),
  pelvis: () => bassin(CHARBON, SANGLE, NU, (s) => {
    // Un tour de chaîne à la ceinture.
    if (!Sculpt.rough) for (let i = 0; i < 11; i++) { const a = 1.0 + i * 0.4; s.at([Math.sin(a) * 0.18, 0.03 - 0.02 * Math.sin(i * 0.31), Math.cos(a) * 0.138], [i % 2 ? 0 : Math.PI / 2, a, 0], () => s.run([[-0.03, 0.012, 0], [0.03, 0.012, 0], [0.03, -0.012, 0], [-0.03, -0.012, 0]], 0.0062, NU, 6, 1, true)); }
  }),
  torso: () => {
    const s = veste(new Sculpt().stout(1.24, 1, 1.34), BURE);
    // Un plastron de fonte sur le dos et la poitrine : il chauffe des gueulards.
    hang(s, -1.15, 1.15, [[0.06, 0.178, 0.138], [0.18, 0.2, 0.152, 0, 0.006], [0.3, 0.206, 0.152, 0, 0.004], [0.385, 0.172, 0.124]], FONTE2, { edge: [0.5, 0.3], thick: 0.01, rag: 0, dust: 0.1, cols: Sculpt.rough ? 6 : 17 });
    hang(s, Math.PI - 1.2, Math.PI + 1.2, [[0.04, 0.178, 0.138], [0.18, 0.2, 0.156, 0, -0.002], [0.3, 0.208, 0.156, 0, -0.002], [0.4, 0.17, 0.124]], FONTE, { edge: [0.5, 0.3], thick: 0.01, rag: 0, dust: 0.1, cols: Sculpt.rough ? 6 : 17 });
    for (const y of [0.1, 0.25]) cercle(s, y, 0.034, 0.2 + (y - 0.1) * 0.08, 0.153 + (y - 0.1) * 0.03, 0.006, SANGLE, 0.002, 2.4, 22);
    if (fin()) for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const [x, y, z] = onChest(Math.PI + e * 0.95, 0.08 + i * 0.052, 0.034); s.at([x, y, z], [Math.PI / 2, 0, -(Math.PI + e * 0.95)], () => s.turned([[0, 0.008], [0.004, 0.007], [0.006, 0.0035]], NU, 7)); }
    swathe(s, stuff('#3b3530', FAB.laine, 0.3), { y: 0.432, rx: 0.09, rz: 0.088, turns: 2, thick: 0.028, front: 0.014, seed: 4 });
    return s.done();
  },
  // Le masque du chauffeur : une cloche entière, une fente, une grille devant la bouche.
  head: () => {
    const s = new Sculpt().stout(1.08);
    s.loft([[-0.03, 0.082, 0.092, 0, 0.012], [-0.02, 0.1, 0.112, 0, 0.012], [0.05, 0.103, 0.12, 0, 0.014], [0.14, 0.105, 0.124, 0, 0.012], [0.21, 0.1, 0.119, 0, 0.008], [0.262, 0.08, 0.096, 0, 0.004], [0.292, 0.048, 0.058, 0, 0], [0.303, 0.004, 0.004]], FONTE, 28);
    hang(s, -1.0, 1.0, [[0.134, 0.106, 0.1255, 0, 0.012], [0.162, 0.1055, 0.125, 0, 0.011]], VIDE, { edge: [0.2, 0.03], thick: 0.003, rag: 0, dust: 0, cols: Sculpt.rough ? 5 : 13 });
    for (const y of [0.122, 0.17]) hang(s, -1.12, 1.12, [[y, 0.108, 0.128, 0, 0.012], [y + 0.012, 0.108, 0.128, 0, 0.012]], CUIVRE, { edge: [0.2, 0.01], thick: 0.007, rag: 0, dust: 0, cols: Sculpt.rough ? 6 : 17 });
    if (!Sculpt.rough) for (let i = -3; i <= 3; i++) s.box(0.008, 0.085, 0.008, i % 2 ? VIDE : FONTE2, [i * 0.014, 0.058, 0.133 - Math.abs(i) * 0.0022]);
    cercle(s, -0.012, 0.026, 0.1, 0.112, 0.012, CUIVRE, 0.012);
    rivets(s, 12, 0.2, 0.102, 0.121, 0.007, NU, 0.008);
    s.slab([[0.2, 0.127], [0.262, 0.1], [0.306, 0.03], [0.312, 0], [0.306, -0.03], [0.262, -0.092], [0.18, -0.118], [0.22, -0.09], [0.27, 0], [0.22, 0.1]], 0.026, FONTE2);
    return s.done();
  },
  armL: () => manche(1, BURE, 1.16), armR: () => manche(-1, BURE, 1.16),
  capL: () => spalière(1, FONTE, 0.96), capR: () => spalière(-1, FONTE, 0.96),
  // Manches retroussées, bras nus noirs de charbon.
  foreL: () => avant(CENDRE, GANT, 1.12), foreR: () => avant(CENDRE, GANT, 1.12),
  thighL: () => cuisse(1, CHARBON, 1.06), thighR: () => cuisse(-1, CHARBON, 1.06), shinL: () => tibia(CHARBON, BOTTE, 1.06, genou(FONTE2)), shinR: () => tibia(CHARBON, BOTTE, 1.06, genou(FONTE2)),
  ...jupe(NOIR2, 0.36),
  // La masse : deux mains et un bloc de fonte.
  tool: () => {
    const s = new Sculpt().stout(1.2);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.42, 0.018, 0.022], [-0.4, 0.021, 0.025], [-0.3, 0.017, 0.02], [0.72, 0.0175, 0.021], [0.74, 0.015, 0.018]], BOIS, 12));
    s.loft([[-0.145, 0.052, 0.052, 0, 0.66, 5], [-0.135, 0.062, 0.062, 0, 0.66, 5], [-0.075, 0.062, 0.062, 0, 0.66, 5], [-0.06, 0.054, 0.054, 0, 0.66, 5], [0.06, 0.054, 0.054, 0, 0.66, 5], [0.075, 0.062, 0.062, 0, 0.66, 5], [0.135, 0.062, 0.062, 0, 0.66, 5], [0.145, 0.052, 0.052, 0, 0.66, 5]], FONTE, 20);
    if (!Sculpt.rough) for (const z of [-0.24, -0.12, 0]) s.at([0, 0, z], [Math.PI / 2, 0, 0], () => cercle(s, 0, 0.04, 0.0175, 0.021, 0.0035, SANGLE, 0, 2, 10));
    return s.done();
  },
};
const suie2: Habit = {
  ...soulier(BOTTE, FONTE2),
  pelvis: () => bassin(BURE, SANGLE, CUIVRE, (s) => {
    for (const [a, w] of [[2.2, 0.1], [-2.3, 0.09], [1.2, 0.08]] as const) s.at([Math.sin(a) * 0.166, 0.06, Math.cos(a) * 0.126], [0, a, 0], () => pouch(s, w, w * 1.15, 0.05, NOIR2, SANGLE, CUIVRE));
  }),
  torso: () => {
    const s = veste(new Sculpt().stout(1.16, 1, 1.28), NOIR2);
    bavette(s, NOIR);
    // Une hotte de tôle à charbon dans le dos, cerclée : on le connaît de derrière.
    s.loft([[-0.02, 0.1, 0.06, 0, -0.2, 3], [0.0, 0.13, 0.08, 0, -0.205, 3], [0.33, 0.165, 0.105, 0, -0.225, 3], [0.345, 0.172, 0.112, 0, -0.226, 3], [0.352, 0.165, 0.105, 0, -0.226, 3], [0.33, 0.15, 0.09, 0, -0.225, 3]], FONTE2, 26);
    for (const y of [0.07, 0.24]) s.loft([[y - 0.014, 0.137 + y * 0.09, 0.085 + y * 0.075, 0, -0.207 - y * 0.05, 3], [y - 0.01, 0.143 + y * 0.09, 0.091 + y * 0.075, 0, -0.207 - y * 0.05, 3], [y + 0.01, 0.145 + y * 0.09, 0.093 + y * 0.075, 0, -0.208 - y * 0.05, 3], [y + 0.014, 0.139 + y * 0.09, 0.087 + y * 0.075, 0, -0.208 - y * 0.05, 3]], CUIVRE, 26);
    const noix = stuff('#0e0d0d', FAB.verre);
    for (let i = 0; i < (Sculpt.rough ? 3 : 13); i++) { const a = i * 2.4, r = 0.028 * Math.sqrt(i); s.at([Math.cos(a) * r * 1.25, 0.352 + 0.02 * Math.cos(i * 1.7), -0.225 + Math.sin(a) * r * 0.75], [i, i * 2, i * 3], () => s.box(0.062, 0.05, 0.056, noix, [0, 0, 0])); }
    swathe(s, CHIFFON, { y: 0.435, rx: 0.084, rz: 0.084, turns: 2, thick: 0.024, front: 0.02, seed: 7 });
    return s.done();
  },
  head: () => { const s = new Sculpt().stout(1.08); face(s, CENDRE, POIL, 0.3, true, 0.4); foulard(s, stuff('#2f2a26', FAB.laine, 0.3)); goggles(s, 0.158, 0.112, 0.02); bombe(s, FONTE2, 0.03, -0.012); return s.done(); },
  armL: () => manche(1, NOIR2, 1.06), armR: () => manche(-1, NOIR2, 1.06),
  capL: () => spalière(1, FONTE, 0.93), capR: () => spalière(-1, NOIR2, 0.9, NOIR),
  foreL: () => avant(NOIR2, GANT, 1.04), foreR: () => avant(NOIR2, GANT, 1.04),
  thighL: () => cuisse(1, BURE, 0.98), thighR: () => cuisse(-1, BURE, 0.98), shinL: () => tibia(BURE, BOTTE, 0.98, genou(FONTE)), shinR: () => tibia(BURE, BOTTE, 0.98, genou(FONTE)),
  ...jupe(NOIR, 0.38),
  // Un marteau à piquer, court.
  tool: () => {
    const s = new Sculpt().stout(1.25);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.17, 0.018, 0.022], [-0.155, 0.021, 0.025], [-0.08, 0.017, 0.02], [0.44, 0.016, 0.021], [0.46, 0.014, 0.018]], BOIS, 12));
    s.loft([[0.12, 0.034, 0.034, 0, 0.4, 5], [0.112, 0.04, 0.04, 0, 0.4, 5], [0.05, 0.04, 0.04, 0, 0.4, 5], [0.03, 0.03, 0.03, 0, 0.4], [-0.05, 0.028, 0.03, 0, 0.4], [-0.16, 0.017, 0.018, 0, 0.385], [-0.225, 0.004, 0.012, 0, 0.365]], FONTE, 16);
    return s.done();
  },
  // La porte d'un foyer, au bras gauche. L'origine est la poignée ; elle regarde +Z.
  gear: () => {
    const s = new Sculpt();
    s.at([0, 0, 0.07], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.03, 0.3, 0.33], [-0.022, 0.335, 0.365], [0.008, 0.335, 0.365], [0.014, 0.318, 0.348], [0.03, 0.28, 0.31], [0.052, 0.19, 0.21], [0.064, 0.09, 0.1], [0.066, 0.05, 0.05]], FONTE, 36);
      cercle(s, 0.0, 0.03, 0.336, 0.366, 0.012, CUIVRE, 0, 2, 40);
      s.loft([[0.06, 0.062, 0.062], [0.082, 0.058, 0.058], [0.094, 0.036, 0.036]], CUIVRE, 18);
      if (!Sculpt.rough) { tour(14, (a) => s.at([Math.sin(a) * 0.3, 0.02, Math.cos(a) * 0.33], [0, 0, 0], () => s.turned([[0, 0.014], [0.012, 0.012], [0.016, 0.006]], NU, 8))); s.box(0.5, 0.02, 0.05, FONTE2, [0, 0.05, 0.12]); s.box(0.5, 0.02, 0.05, FONTE2, [0, 0.05, -0.12]); }
      // Des balles l'ont marquée.
      if (fin()) for (const [x, z] of [[0.13, 0.2], [-0.2, 0.02], [0.08, -0.2], [-0.1, -0.24], [0.22, -0.06]]) s.at([x, 0.034 + 0.1 * Math.max(0, 0.2 - Math.hypot(x, z)), z], [0, 0, 0], () => s.turned([[-0.004, 0.022], [0.003, 0.014], [0.001, 0.008]], NU, 9));
    });
    s.bar([0, -0.1, 0], [0, 0.1, 0], 0.014, NU, 0.014, 8);
    for (const e of [-1, 1]) s.run([[0, e * 0.1, 0], [0, e * 0.12, 0.02], [0, e * 0.12, 0.06]], 0.011, NU, 7);
    return s.done();
  },
};

// ------------------------------------------------------------ Les Haubans

/** Le casque d'émail : une bombe claire, un cimier d'avant en arrière, une visière courte, un couvre-nuque qui s'évase, du laiton. */
function émail(s: Sculpt, k: number, mat = EMAIL) {
  s.loft([[0.168, 0.092, 0.116, 0, 0.01], [0.172, 0.0965, 0.12, 0, 0.01], [0.21, 0.097, 0.12, 0, 0.008], [0.25, 0.086, 0.107, 0, 0.004], [0.28, 0.06, 0.077, 0, 0], [0.293, 0.025, 0.034, 0, -0.002], [0.295, 0.003, 0.003]], mat, 28);
  // Le cimier : haut sur le crâne, il plonge vers la nuque.
  const crête = (b: number): [number, number][] => [[0.205, 0.128 + b * 0.3], [0.25 + b * 0.5, 0.118 + b * 0.5], [0.292 + 0.022 * k + b, 0.07], [0.304 + 0.036 * k + b, 0.0], [0.296 + 0.04 * k + b, -0.07], [0.262 + 0.03 * k + b * 0.7, -0.126 - 0.01 * k - b * 0.6], [0.19, -0.15 - 0.014 * k - b]];
  s.slab([...crête(0), [0.2, -0.1], [0.25, -0.03], [0.25, 0.05]], 0.032, mat);
  s.slab([...crête(0.011), ...crête(-0.004).reverse()], 0.044, LAITON);
  cercle(s, 0.18, 0.02, 0.097, 0.1205, 0.004, LAITON, 0.01);
  hang(s, -1.15, 1.15, [[0.178, 0.098, 0.121, 0, 0.01], [0.166, 0.112, 0.146, 0, 0.012], [0.158, 0.12, 0.162, 0, 0.012]], mat, { edge: [0.25, 0.05], thick: 0.006, rag: 0, dust: 0, cols: Sculpt.rough ? 7 : 19 });
  hang(s, 1.55, Math.PI * 2 - 1.55, [[0.182, 0.1, 0.123, 0, 0.008], [0.11, 0.108, 0.134, 0, 0], [0.04, 0.135, 0.168, 0, -0.014]], mat, { edge: [0.4, 0.14], thick: 0.007, rag: 0, dust: 0, cols: Sculpt.rough ? 7 : 21 });
  for (const e of [-1, 1]) {
    s.at([e * 0.098, 0.165, 0.008], [0, 0, e * -Math.PI / 2], () => s.loft([[-0.008, 0.026, 0.026], [0.01, 0.025, 0.025], [0.016, 0.014, 0.014]], LAITON, 16));
    // La jugulaire.
    if (!Sculpt.rough) s.run([[e * 0.097, 0.15, 0.012], [e * 0.082, 0.09, 0.04], [e * 0.045, 0.045, 0.075], [0, 0.034, 0.088]], 0.0065, SANGLE, 6);
  }
  return s;
}
function buste(s: Sculpt, mat: Stuff, bouton: Stuff) {
  s.loft([[-0.04, 0.156, 0.118, 0, 0, 2.3], [0.05, 0.158, 0.119, 0, 0, 2.3], [0.15, 0.177, 0.131, 0, 0.003, 2.4], [0.26, 0.194, 0.141, 0, 0.006, 2.5], [0.34, 0.193, 0.134, 0, 0, 2.5], [0.395, 0.166, 0.112, 0, -0.008, 2.3], [0.43, 0.118, 0.089, 0, -0.01, 2.1], [0.462, 0.072, 0.07, 0, -0.004, 2]], mat, 20, 0.026, greasy(0.12));
  nape(s, PEAU);
  if (!Sculpt.rough) {
    // Le pan croisé et ses boutons.
    const y = [-0.03, 0.06, 0.15, 0.25, 0.33, 0.39];
    s.grid(y.map((h) => { const l = [-0.28, -0.1, 0.1, 0.3, 0.42]; return [...l.map((a) => onChest(a, h, 0.022 - (a > 0.35 ? 0.006 : 0))), ...l.reverse().map((a) => onChest(a, h, 0.004))]; }), mat, greasy(0.1));
    for (const h of [0.05, 0.14, 0.23, 0.32]) for (const a of [-0.12, 0.3]) s.at(onChest(a, h, 0.022), [Math.PI / 2, 0, -0.35], () => s.turned([[0, 0.0145], [0.006, 0.0135], [0.009, 0.008]], bouton, 10));
  }
  return s;
}
const col = (s: Sculpt, mat: Stuff, haut = 0.52) => hang(s, 0.6, Math.PI * 2 - 0.6, [[0.405, 0.144, 0.108, 0, -0.006], [0.44, 0.114, 0.103, 0, 0], [haut - 0.02, 0.116, 0.118, 0, -0.004], [haut, 0.13, 0.133, 0, -0.008]], mat, { flutes: 3, depth: 0.004, rag: 0.004, dust: 0, thick: 0.011 });
const hauban0: Habit = {
  ...soulier(BOTTE2, NU),
  pelvis: () => bassin(VOILE, SANGLE, LAITON, (s) => {
    // Le fourreau vide bat sur la cuisse.
    s.bar([0.18, 0.05, 0.02], [0.225, -0.44, -0.2], 0.02, SANGLE, 0.014, 9); s.bar([0.224, -0.43, -0.196], [0.23, -0.5, -0.224], 0.017, LAITON, 0.01, 9);
    s.at([-0.165, 0.055, 0.03], [0, -1.4, 0], () => pouch(s, 0.09, 0.11, 0.045, GANT2, SANGLE, LAITON));
  }),
  torso: () => {
    const s = buste(new Sculpt().stout(1.12, 1, 1.24), CIRE, LAITON);
    col(s, CIRE);
    strap(s, [[-2.4, 0.42], [-1.2, 0.44], [-0.5, 0.36], [0.4, 0.2], [1.3, 0.06], [2.4, 0.03]], 0.05, SANGLE, 0.026);
    cercle(s, 0.012, 0.05, 0.168, 0.129, 0.007, SANGLE, 0, 2.3, 18);
    s.box(0.07, 0.056, 0.012, LAITON, [0, 0.012, 0.142]);
    swathe(s, stuff('#7f4a30', FAB.toile, 0.4), { y: 0.442, rx: 0.076, rz: 0.078, turns: 2, thick: 0.022, front: 0.014, seed: 3 });
    return s.done();
  },
  head: () => { const s = new Sculpt().stout(1.08); face(s, PEAU, POIL, 0.6, true, 0.75); émail(s, 0.2); return s.done(); },
  armL: () => manche(1, CIRE, 1.02), armR: () => manche(-1, CIRE, 1.02),
  capL: () => pèlerine(1, CIRE2), capR: () => pèlerine(-1, CIRE2),
  foreL: () => avant(CIRE, GANT2, 1.02), foreR: () => avant(CIRE, GANT2, 1.02),
  thighL: () => cuisse(1, VOILE, 0.95), thighR: () => cuisse(-1, VOILE, 0.95), shinL: () => tibia(VOILE, BOTTE2, 0.96), shinR: () => tibia(VOILE, BOTTE2, 0.96),
  ...ciré(CIRE, 0.6, 3),
  // Le sabre d'abordage : une lame large et nue, une coquille de laiton.
  tool: () => {
    const s = new Sculpt().stout(1.2);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.075, 0.014, 0.02], [-0.06, 0.02, 0.024], [-0.045, 0.014, 0.017], [0.05, 0.015, 0.018], [0.06, 0.017, 0.02]], SANGLE, 10));
    s.at([0, -0.012, 0.062], [Math.PI / 2, 0, 0], () => s.loft([[-0.03, 0.05, 0.066], [-0.012, 0.047, 0.062], [0.004, 0.032, 0.044], [0.01, 0.016, 0.02]], LAITON, 16));
    s.run([[0, -0.05, 0.05], [0, -0.072, 0.0], [0, -0.05, -0.05], [0, -0.012, -0.066]], 0.0075, LAITON, 7);
    s.slab([[0.02, 0.07], [0.022, 0.3], [0.036, 0.5], [0.066, 0.68], [0.1, 0.82], [0.05, 0.775], [0.0, 0.66], [-0.026, 0.48], [-0.032, 0.28], [-0.026, 0.07]], 0.009, LAME, 0.0035);
    return s.done();
  },
};
const hauban1: Habit = {
  ...soulier(BOTTE2, NU),
  pelvis: () => bassin(VOILE, SANGLE, LAITON, (s) => { s.at([0.17, 0.05, -0.06], [0, 1.9, 0], () => { for (let i = 0; i < (Sculpt.rough ? 1 : 4); i++) s.run(Array.from({ length: 12 }, (_, k): V3 => { const a = (k / 12) * 6.283; return [Math.cos(a) * (0.075 - i * 0.004), -0.07 + Math.sin(a) * 0.095, 0.02 + i * 0.013]; }), 0.0085, CORDE, 6, 1, true); }); }),
  torso: () => {
    const s = buste(new Sculpt().stout(1.12, 1, 1.22), OCRE, LAITON);
    // Le gilet de liège : des pains cousus sur de la toile, deux sangles.
    for (const [y, h] of [[0.09, 0.19], [0.285, 0.17]]) for (let i = 0; i < 12; i++) {
      const a = 0.26 + i * 0.524; if (y > 0.2 && Math.abs(Math.sin(a)) > 0.86) continue;
      const [x, , z] = onChest(a, y, 0.022);
      s.box(0.082, h, 0.04, LIEGE, [x, y, z], [y > 0.2 && Math.cos(a) > 0 ? 0.05 : 0, Math.atan2(x, z * 1.7), 0]);
    }
    for (const y of [0.1, 0.29]) cercle(s, y, 0.026, y > 0.2 ? 0.216 : 0.197, y > 0.2 ? 0.172 : 0.163, 0.007, VOILE, 0.003, 2.5, 24);
    col(s, OCRE, 0.5);
    return s.done();
  },
  // Le suroît : calotte ronde, bord court devant, long et tombant dans la nuque.
  head: () => {
    const s = new Sculpt().stout(1.08);
    face(s, PEAU, GRIS, 1, true, 1);
    const n = Sculpt.rough ? 12 : Sculpt.mid ? 22 : 34;
    const rond = (k: number, y: number, arr: number, w = 0): V3[] => Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2, [c, d] = [Math.cos(a), Math.sin(a)], b = Math.max(0, -d); return [c * k, y - w * (0.022 + 0.062 * b * b) + 0.004 * Math.sin(a * 5) * w, d * (k * 1.18 + arr * b) + 0.008]; });
    s.grid([rond(0.08, 0.196, 0), rond(0.1, 0.19, 0, 0.1), rond(0.13, 0.186, 0.03, 0.6), rond(0.152, 0.184, 0.075, 1.1), rond(0.156, 0.189, 0.08, 1.1), rond(0.15, 0.196, 0.072, 1), rond(0.128, 0.2, 0.03, 0.55), rond(0.104, 0.206, 0.004, 0.1), rond(0.099, 0.232, 0), rond(0.09, 0.262, 0), rond(0.068, 0.285, 0), rond(0.035, 0.297, 0), rond(0.002, 0.3, 0)], OCRE, soiled(0.1, 0.3, 0.3));
    cercle(s, 0.212, 0.016, 0.1, 0.118, 0.004, SANGLE, 0.008);
    if (fin()) tour(6, (a) => s.run([[Math.sin(a) * 0.1, 0.225, 0.008 + Math.cos(a) * 0.118], [Math.sin(a) * 0.09, 0.264, 0.008 + Math.cos(a) * 0.106], [Math.sin(a) * 0.05, 0.294, 0.008 + Math.cos(a) * 0.06]], 0.003, CORDE, 5));
    return s.done();
  },
  armL: () => manche(1, OCRE, 1.04), armR: () => manche(-1, OCRE, 1.04),
  foreL: () => avant(OCRE, GANT2, 1.04), foreR: () => avant(OCRE, GANT2, 1.04),
  thighL: () => cuisse(1, CIRE2, 1.02), thighR: () => cuisse(-1, CIRE2, 1.02), shinL: () => tibia(CIRE2, BOTTE2, 1.02), shinR: () => tibia(CIRE2, BOTTE2, 1.02),
  ...ciré(OCRE, 0.34, 6),
  // La gaffe : une hampe claire plus haute que lui, un croc et une pointe de fer nu.
  tool: () => {
    const s = new Sculpt().stout(1.25);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.72, 0.014, 0.014], [-0.7, 0.019, 0.019], [0.2, 0.018, 0.018], [1.02, 0.016, 0.016]], stuff('#a58a5e', FAB.bois, 0.4), 11));
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => { s.loft([[0.94, 0.02, 0.02], [0.95, 0.024, 0.024], [1.1, 0.022, 0.022], [1.12, 0.016, 0.016]], NU, 12); if (!Sculpt.rough) for (const y of [0.3, 0.34, 0.38, -0.2, -0.16]) cercle(s, y, 0.024, 0.0165, 0.0165, 0.004, CORDE, 0, 2, 10); });
    s.slab([[0.014, 1.1], [0.02, 1.2], [0, 1.36], [-0.02, 1.2], [-0.014, 1.1]], 0.014, LAME, 0.005);
    s.run([[0, 0, 1.08], [0, -0.05, 1.13], [0, -0.115, 1.12], [0, -0.14, 1.05], [0, -0.115, 0.985]], 0.0125, LAME, 8);
    return s.done();
  },
};
const hauban2: Habit = {
  ...soulier(BOTTE2, NU),
  pelvis: () => bassin(VOILE, SANGLE, LAITON, (s) => s.at([-0.17, 0.05, -0.03], [0, -1.7, 0], () => pouch(s, 0.12, 0.13, 0.05, GANT2, SANGLE, LAITON))),
  torso: () => {
    const s = buste(new Sculpt().stout(1.2, 1, 1.3), CIRE2, LAITON);
    // Un plastron d'émail boulonné, rayé d'une bande de laiton.
    s.loft([[0.07, 0.172, 0.138, 0, 0.004, 2.5], [0.08, 0.18, 0.146, 0, 0.006, 2.5], [0.16, 0.196, 0.157, 0, 0.012, 2.6], [0.25, 0.206, 0.162, 0, 0.014, 2.7], [0.33, 0.198, 0.148, 0, 0.008, 2.6], [0.385, 0.164, 0.12, 0, 0, 2.4], [0.41, 0.124, 0.1, 0, 0, 2.2]], EMAIL, 26);
    cercle(s, 0.085, 0.026, 0.181, 0.147, 0.007, LAITON, 0.006, 2.5);
    hang(s, -0.13, 0.13, [[0.1, 0.19, 0.163, 0, 0.01], [0.24, 0.205, 0.178, 0, 0.012], [0.37, 0.18, 0.142, 0, 0.004]], LAITON, { edge: [0.05, 0.3], thick: 0.007, rag: 0, dust: 0, cols: 4 });
    if (fin()) for (const e of [-1, 1]) for (let i = 0; i < 6; i++) s.at(onChest(e * 0.75, 0.11 + i * 0.045, 0.034), [Math.PI / 2, 0, -e * 0.75], () => s.turned([[0, 0.009], [0.005, 0.008], [0.008, 0.004]], LAITON, 8));
    col(s, CIRE2, 0.525);
    return s.done();
  },
  head: () => {
    const s = new Sculpt().stout(1.1);
    face(s, PEAU, POIL, 0.8, true, 1);
    émail(s, 0.9, EMAIL2);
    // Des joues de métal : il ne montre que les yeux et la barbe.
    for (const e of [-1, 1]) hang(s, e * 0.55, e * 1.6, [[0.165, 0.096, 0.118, 0, 0.01], [0.1, 0.09, 0.114, 0, 0.012], [0.035, 0.074, 0.098, 0, 0.012]].map((r) => r) as Ring[], EMAIL2, { edge: [0.1, 0.13], thick: 0.007, rag: 0, dust: 0, cols: Sculpt.rough ? 4 : 9 });
    return s.done();
  },
  armL: () => manche(1, CIRE2, 1.08), armR: () => manche(-1, CIRE2, 1.08),
  capL: () => spalière(1, EMAIL, 1.05, LAITON), capR: () => spalière(-1, EMAIL, 1.05, LAITON),
  foreL: () => avant(CIRE2, GANT2, 1.08), foreR: () => avant(CIRE2, GANT2, 1.08),
  thighL: () => cuisse(1, VOILE, 1), thighR: () => cuisse(-1, VOILE, 1), shinL: () => tibia(VOILE, BOTTE2, 1.02, genou(EMAIL2)), shinR: () => tibia(VOILE, BOTTE2, 1.02, genou(EMAIL2)),
  ...ciré(CIRE2, 0.52, 9, 1.04),
  // La hache d'abordage : un fer large et poli, un croc derrière.
  tool: () => {
    const s = new Sculpt().stout(1.2);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.22, 0.016, 0.02], [-0.2, 0.0205, 0.026], [-0.12, 0.0165, 0.021], [0.6, 0.0155, 0.021], [0.62, 0.013, 0.017]], BOIS, 12));
    s.slab([[0.035, 0.46], [0.035, 0.56], [-0.06, 0.575], [-0.15, 0.65], [-0.19, 0.665], [-0.225, 0.56], [-0.225, 0.46], [-0.19, 0.345], [-0.15, 0.365], [-0.06, 0.445]], 0.022, LAME, 0.008);
    s.slab([[0.03, 0.475], [0.09, 0.49], [0.17, 0.455], [0.19, 0.43], [0.15, 0.515], [0.03, 0.545]], 0.02, LAME);
    s.box(0.045, 0.06, 0.13, LAITON, [0, 0.0, 0.51]);
    return s.done();
  },
};

// ------------------------------------------------------------ Les costauds : une chaudière qui marche, un scaphandre lesté

/** L'anneau de levage : une platine boulonnée, un étrier, une boucle grosse comme le poing. */
function anneau(s: Sculpt, mat: Stuff, socle: Stuff) {
  const [x, y, z] = ANNEAU;
  s.at([x, y, z - 0.062], [Math.PI / 2, 0, 0], () => { s.loft([[-0.03, 0.09, 0.075, 0, 0, 4], [0.006, 0.09, 0.075, 0, 0, 4], [0.012, 0.08, 0.065, 0, 0, 4]], socle, 24); if (!Sculpt.rough) for (const a of [-1, 1]) for (const b of [-1, 1]) s.at([a * 0.064, 0.01, b * 0.05], [0, 0, 0], () => s.turned([[0, 0.013], [0.01, 0.012], [0.014, 0.006]], NU, 6)); });
  s.box(0.034, 0.05, 0.06, socle, [x, y + 0.03, z - 0.03]);
  s.at([x, y - 0.03, z], [0.18, 0, 0], () => s.run(Array.from({ length: 14 }, (_, i): V3 => { const a = (i / 14) * 6.2832; return [Math.sin(a) * 0.066, Math.cos(a) * 0.076, 0]; }), 0.0165, mat, 12, 1, true));
}
const impacts = (s: Sculpt, at: [number, number][], r: (y: number) => [number, number, number]) => { if (!Sculpt.rough) for (const [a, y] of at) { const [rx, rz, cz] = r(y); s.at([Math.sin(a) * rx, y, cz + Math.cos(a) * rz], [Math.PI / 2, 0, -a], () => { s.turned([[-0.002, 0.02], [0.002, 0.013], [0.0005, 0.007]], NU, 9); }); } };
/** Une lame de fer autour d'un membre. */
const lame = (s: Sculpt, y0: number, y1: number, r: number, mat: Stuff, k = 1.06, n = 20) => s.loft([[y0, r * 0.94, r], [y0 + 0.005, r * k * 0.98, r * k * 1.04], [(y0 + y1) / 2, r * k, r * k * 1.05], [y1 - 0.004, r * 0.96, r * 1.01], [y1, r * 0.9, r * 0.95]], mat, n);

const chaudronnier: Habit = {
  pelvis: () => {
    const s = new Sculpt();
    s.loft([[-0.14, 0.12, 0.11], [-0.1, 0.2, 0.17], [0.0, 0.225, 0.195], [0.1, 0.23, 0.2]], NOIR2, 22, 0.02);
    cercle(s, 0.06, 0.07, 0.232, 0.203, 0.012, FONTE2, 0, 2.2, 30);
    // Des lames de tôle pendent autour des hanches ; devant, un tablier de forge.
    for (const e of [-1, 1]) for (const [y, k] of [[0.02, 1], [-0.1, 1.09]]) hang(s, e * 1.65 - 0.95, e * 1.65 + 0.95, [[y + 0.05, 0.236 * k, 0.21 * k], [y - 0.085, 0.262 * k, 0.236 * k]], k > 1 ? FONTE2 : FONTE, { edge: [0.45, 0.14], thick: 0.013, rag: 0, dust: 0.1, cols: Sculpt.rough ? 6 : 14 });
    hang(s, -0.62, 0.62, [[0.05, 0.24, 0.215], [-0.15, 0.262, 0.24], [-0.36, 0.27, 0.262]], TABLIER, { flutes: 6, depth: 0.014, rag: 0.02, dust: 0.3, thick: 0.013 });
    return s.done();
  },
  torso: () => {
    const s = new Sculpt();
    // Le corps de chauffe : un fût de fonte, trois viroles, des rivets gros comme des noix.
    const fut: Ring[] = [[-0.03, 0.2, 0.18], [-0.015, 0.235, 0.215], [0.06, 0.262, 0.25, 0, 0.006], [0.2, 0.278, 0.268, 0, 0.008], [0.32, 0.268, 0.252, 0, 0.002], [0.4, 0.235, 0.215, 0, -0.004], [0.455, 0.175, 0.165, 0, 0], [0.475, 0.13, 0.13, 0, 0.004]];
    s.loft(fut, { ...FONTE, p: 0.2 }, 40);
    cercle(s, 0.035, 0.045, 0.255, 0.24, 0.012, FONTE2, 0.004, 2, 40); cercle(s, 0.345, 0.045, 0.258, 0.24, 0.014, CUIVRE, 0, 2, 40);
    rivets(s, 18, 0.035, 0.27, 0.254, 0.0125, NU, 0.004); rivets(s, 18, 0.345, 0.274, 0.256, 0.0125, NU, 0);
    // Le trou d'homme et l'anneau.
    s.at([0, 0.12, 0.262], [Math.PI / 2, 0, 0], () => s.loft([[-0.02, 0.15, 0.115], [0.016, 0.15, 0.115], [0.022, 0.138, 0.103]], FONTE2, 28));
    anneau(s, stuff('#9a958c', FAB.acier, 0.5), CUIVRE);
    // Le col : une bride où le casque est boulonné.
    s.loft([[0.45, 0.17, 0.165, 0, 0.006], [0.458, 0.19, 0.186, 0, 0.006], [0.482, 0.19, 0.186, 0, 0.006], [0.49, 0.165, 0.16, 0, 0.006]], FONTE2, 30); rivets(s, 12, 0.47, 0.19, 0.186, 0.011, CUIVRE, 0.006);
    // Dans le dos : la porte du foyer, une braise derrière la grille, deux tuyaux courts.
    s.box(0.24, 0.2, 0.05, CUIVRE, [0, 0.17, -0.258]);
    s.box(0.18, 0.13, 0.02, { c: '#7a2c08', lit: true }, [0, 0.17, -0.279]);
    for (let i = -3; i <= 3; i++) s.box(0.013, 0.15, 0.02, FONTE2, [i * 0.028, 0.17, -0.29]);
    for (const [x, h] of [[-0.14, 0.76], [0.13, 0.66]]) { s.run([[x, 0.3, -0.2], [x, 0.38, -0.27], [x * 1.06, h - 0.1, -0.29], [x * 1.1, h, -0.3]], 0.044, FONTE2, 13); s.at([x * 1.1, h, -0.3], [-0.1, 0, 0], () => { s.loft([[-0.03, 0.046, 0.046], [-0.02, 0.056, 0.056], [0.03, 0.058, 0.058], [0.04, 0.05, 0.05]], CUIVRE, 16); s.loft([[0.036, 0.04, 0.04], [0.042, 0.038, 0.038]], VIDE, 12); }); }
    impacts(s, [[0.55, 0.28], [-0.62, 0.16], [0.75, 0.1], [-0.4, 0.31], [2.2, 0.26], [-2.0, 0.14], [0.98, 0.24]], (y) => [y > 0.25 ? 0.27 : 0.276, y > 0.25 ? 0.256 : 0.264, 0.006]);
    return s.done();
  },
  head: () => {
    const s = new Sculpt();
    // Une petite tête de fonte enfoncée dans le col, trois fentes : il est énorme.
    s.loft([[0.0, 0.13, 0.13, 0, 0.004], [0.02, 0.142, 0.146, 0, 0.006], [0.1, 0.142, 0.148, 0, 0.006], [0.18, 0.13, 0.136, 0, 0.004], [0.235, 0.098, 0.103, 0, 0.002], [0.262, 0.05, 0.052, 0, 0], [0.268, 0.004, 0.004]], FONTE, 34);
    s.at([0, 0.105, 0.13], [Math.PI / 2, 0, 0], () => { s.loft([[-0.03, 0.092, 0.062, 0, 0, 3.2], [0.03, 0.092, 0.062, 0, 0, 3.2], [0.036, 0.084, 0.054, 0, 0, 3.2]], CUIVRE, 26); s.loft([[0.03, 0.072, 0.043, 0, 0, 3.2], [0.04, 0.07, 0.041, 0, 0, 3.2]], VIDE, 22); });
    for (let i = -2; i <= 2; i++) s.box(0.012, 0.094, 0.014, FONTE2, [i * 0.03, 0.105, 0.174]);
    s.slab([[0.16, 0.146], [0.225, 0.112], [0.272, 0.04], [0.28, 0], [0.272, -0.04], [0.225, -0.108], [0.12, -0.148], [0.18, -0.12], [0.24, 0], [0.18, 0.12]], 0.034, FONTE2);
    rivets(s, 14, 0.03, 0.143, 0.148, 0.009, NU, 0.006);
    return s.done();
  },
  armL: () => { const s = new Sculpt(); upperArm(s, 1, NOIR2, 1.5); lame(s, -0.26, -0.15, 0.098, FONTE); lame(s, -0.17, -0.06, 0.106, FONTE2); return s.done(); },
  armR: () => { const s = new Sculpt(); upperArm(s, -1, NOIR2, 1.5); lame(s, -0.26, -0.15, 0.098, FONTE); lame(s, -0.17, -0.06, 0.106, FONTE2); return s.done(); },
  capL: () => épaule(1, FONTE, CUIVRE), capR: () => épaule(-1, FONTE, CUIVRE),
  foreL: () => gantelet(FONTE, NOIR2, CUIVRE), foreR: () => gantelet(FONTE, NOIR2, CUIVRE),
  handL: () => grandi('handL', [1.62, 1.4, 1.62], (s) => s.box(0.03, 0.09, 0.12, FONTE2, [0.045, -0.07, 0.0])), handR: () => grandi('handR', [1.62, 1.4, 1.62], (s) => s.box(0.03, 0.09, 0.12, FONTE2, [-0.045, -0.07, 0.0])),
  thighL: () => jambière(NOIR2, FONTE, FONTE2), thighR: () => jambière(NOIR2, FONTE, FONTE2),
  shinL: () => guêtre(NOIR2, FONTE, CUIVRE), shinR: () => guêtre(NOIR2, FONTE, CUIVRE),
  bootL: () => sabot('bootL', FONTE2, FONTE), bootR: () => sabot('bootR', FONTE2, FONTE),
  // Un marteau-pilon au bout d'un tube.
  tool: () => {
    const s = new Sculpt();
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => { s.loft([[-0.4, 0.024, 0.024], [-0.38, 0.034, 0.034], [-0.35, 0.026, 0.026], [0.7, 0.026, 0.026]], NU, 14); for (const y of [-0.2, 0.0, 0.3]) cercle(s, y, 0.1, 0.027, 0.027, 0.006, SANGLE, 0, 2, 14); });
    s.loft([[-0.215, 0.09, 0.09, 0, 0.68], [-0.205, 0.105, 0.105, 0, 0.68], [-0.12, 0.105, 0.105, 0, 0.68], [-0.11, 0.086, 0.086, 0, 0.68], [0.11, 0.086, 0.086, 0, 0.68], [0.12, 0.105, 0.105, 0, 0.68], [0.205, 0.105, 0.105, 0, 0.68], [0.215, 0.09, 0.09, 0, 0.68]], FONTE, 30);
    for (const y of [-0.05, 0.05]) s.loft([[y - 0.018, 0.088, 0.088, 0, 0.68], [y - 0.014, 0.097, 0.097, 0, 0.68], [y + 0.014, 0.097, 0.097, 0, 0.68], [y + 0.018, 0.088, 0.088, 0, 0.68]], CUIVRE, 28);
    return s.done();
  },
};
const épaule = (e: number, mat: Stuff, bord: Stuff) => {
  // Large et basse : une calotte de chaudière, pas une boule.
  const s = new Sculpt().stout(0.9, 0.86, 0.9);
  for (const [y, r] of [[-0.14, 0.125], [-0.08, 0.138]]) s.loft([[y - 0.05, r, r * 1.08, e * 0.03], [y - 0.044, r + 0.008, r * 1.08 + 0.008, e * 0.03], [y + 0.02, r, r * 1.08, e * 0.022], [y + 0.04, r * 0.9, r, e * 0.012]], FONTE2, 26);
  s.loft([[-0.075, 0.162, 0.176, e * 0.03], [-0.066, 0.172, 0.186, e * 0.03], [-0.046, 0.172, 0.186, e * 0.03], [-0.036, 0.162, 0.176, e * 0.028]], bord, 34);
  s.loft([[-0.05, 0.16, 0.174, e * 0.028], [0.03, 0.152, 0.166, e * 0.018], [0.095, 0.118, 0.132, -e * 0.004], [0.13, 0.07, 0.082, -e * 0.022], [0.142, 0.01, 0.012, -e * 0.03]], mat, 32);
  rivets(s, 14, -0.056, 0.172, 0.186, 0.011, NU, 0);
  impacts(s, [[e * 1.2, 0.02], [e * 2.1, 0.04], [e * 0.4, 0.0]], () => [0.158, 0.17, 0]);
  return s.done();
};
const gantelet = (mat: Stuff, dessous: Stuff, bord: Stuff) => {
  const s = new Sculpt();
  s.loft([[-0.25, 0.05, 0.055], [-0.1, 0.075, 0.08], [0.02, 0.072, 0.078], [0.045, 0.04, 0.045]], dessous, 14, 0.03);
  s.loft([[-0.225, 0.066, 0.07], [-0.215, 0.074, 0.079], [-0.1, 0.092, 0.097], [-0.045, 0.1, 0.106], [-0.035, 0.094, 0.1]], mat, 24);
  cercle(s, -0.055, 0.024, 0.098, 0.104, 0.006, bord, 0, 2, 24); cercle(s, -0.2, 0.024, 0.075, 0.08, 0.006, bord, 0, 2, 22);
  s.loft([[0.055, 0.02, 0.02, 0, -0.065], [0.03, 0.052, 0.045, 0, -0.06], [-0.02, 0.058, 0.05, 0, -0.055], [-0.05, 0.04, 0.034, 0, -0.062]], FONTE2, 14);
  return s.done();
};
const jambière = (dessous: Stuff, mat: Stuff, mat2: Stuff) => {
  const s = new Sculpt();
  upperLeg(s, dessous, 1.36);
  lame(s, -0.24, -0.06, 0.132, mat); lame(s, -0.37, -0.23, 0.118, mat2);
  rivets(s, 10, -0.075, 0.136, 0.144, 0.0085, NU);
  return s.done();
};
const guêtre = (dessous: Stuff, mat: Stuff, bord: Stuff) => {
  const s = new Sculpt();
  s.loft([[0.05, 0.05, 0.055], [0.0, 0.09, 0.096], [-0.1, 0.092, 0.1, 0, -0.004], [-0.3, 0.08, 0.09], [-0.36, 0.07, 0.08]], dessous, 15, 0.03);
  s.loft([[0.1, 0.03, 0.02, 0, 0.09], [0.075, 0.072, 0.045, 0, 0.076], [0.01, 0.088, 0.055, 0, 0.07], [-0.05, 0.076, 0.046, 0, 0.074], [-0.08, 0.05, 0.03, 0, 0.08]], bord, 18);
  s.loft([[-0.35, 0.09, 0.1], [-0.34, 0.1, 0.11], [-0.2, 0.106, 0.118, 0, -0.004], [-0.08, 0.108, 0.12, 0, -0.004], [-0.07, 0.1, 0.112, 0, -0.004]], mat, 26);
  for (const y of [-0.1, -0.31]) cercle(s, y, 0.026, y < -0.2 ? 0.099 : 0.107, y < -0.2 ? 0.109 : 0.119, 0.006, bord, -0.003, 2, 24);
  return s.done();
};
/** Des semelles de plomb. */
const sabot = (l: 'bootL' | 'bootR', mat: Stuff, bout: Stuff) => grandi(l, [1.5, 1, 1.32], (s) => {
  s.loft([[-0.113, 0.078, 0.19, 0, 0.075, 3], [-0.106, 0.086, 0.198, 0, 0.075, 3], [-0.062, 0.086, 0.198, 0, 0.075, 3], [-0.056, 0.078, 0.19, 0, 0.075, 3]], mat, 26);
  s.loft([[-0.06, 0.074, 0.08, 0, 0.19, 2.6], [-0.02, 0.07, 0.074, 0, 0.18, 2.4], [0.012, 0.045, 0.05, 0, 0.165], [0.02, 0.01, 0.01, 0, 0.16]], bout, 20);
});
const scaphandrier: Habit = {
  pelvis: () => {
    const s = new Sculpt();
    s.loft([[-0.14, 0.12, 0.11], [-0.1, 0.195, 0.17], [0.0, 0.22, 0.19], [0.1, 0.215, 0.185]], VOILE, 22, 0.05, soiled(-0.3, 0.1, 0.3));
    cercle(s, 0.055, 0.085, 0.222, 0.192, 0.014, SANGLE, 0, 2.2, 30);
    // La ceinture de plomb.
    for (let i = 0; i < 9; i++) { const a = 0.35 + i * 0.7; s.box(0.095, 0.115, 0.045, PLOMB, [Math.sin(a) * 0.25, 0.05, Math.cos(a) * 0.22], [0, a, 0]); }
    hang(s, -0.7, 0.7, [[0.03, 0.232, 0.205], [-0.14, 0.25, 0.23], [-0.33, 0.258, 0.248]], CIRE2, { flutes: 7, depth: 0.018, rag: 0.02, dust: 0.3, thick: 0.013 });
    hang(s, Math.PI - 1.3, Math.PI + 1.3, [[0.03, 0.232, 0.205], [-0.14, 0.255, 0.23], [-0.36, 0.27, 0.255]], CIRE2, { flutes: 7, depth: 0.022, rag: 0.02, dust: 0.3, thick: 0.013, seed: 2 });
    return s.done();
  },
  torso: () => {
    const s = new Sculpt();
    s.loft([[-0.04, 0.205, 0.18], [0.05, 0.235, 0.215], [0.16, 0.255, 0.238], [0.26, 0.255, 0.236], [0.36, 0.22, 0.2]], VOILE, 26, 0.045, soiled(-0.2, 0.3, 0.25));
    // La pèlerine de cuivre émaillé, large comme une bouée, et ses écrous à oreilles.
    s.loft([[0.17, 0.262, 0.25, 0, 0.004, 2.3], [0.18, 0.283, 0.27, 0, 0.004, 2.3], [0.21, 0.287, 0.273, 0, 0.004, 2.3], [0.32, 0.27, 0.25, 0, 0, 2.2], [0.4, 0.23, 0.212, 0, -0.002], [0.45, 0.182, 0.176, 0, 0.002], [0.47, 0.165, 0.162, 0, 0.004]], VIEUX, 40);
    cercle(s, 0.195, 0.05, 0.283, 0.27, 0.01, LAITON, 0.004, 2.3, 40);
    rivets(s, 16, 0.195, 0.293, 0.28, 0.0145, NU, 0.004);
    s.loft([[0.45, 0.172, 0.168, 0, 0.006], [0.456, 0.196, 0.192, 0, 0.006], [0.486, 0.196, 0.192, 0, 0.006], [0.494, 0.17, 0.166, 0, 0.006]], LAITON, 34); rivets(s, 12, 0.471, 0.196, 0.192, 0.0135, NU, 0.006);
    anneau(s, stuff('#9a958c', FAB.acier, 0.5), LAITON);
    // Les lests : un devant de chaque côté de l'anneau, deux derrière, sous les bouteilles.
    for (const e of [-1, 1]) s.box(0.12, 0.15, 0.05, PLOMB, [e * 0.115, 0.07, 0.252], [-0.05, e * 0.35, 0]);
    for (const e of [-1, 1]) {
      s.loft([[0.0, 0.05, 0.05, e * 0.1, -0.31], [0.02, 0.08, 0.08, e * 0.1, -0.31], [0.36, 0.08, 0.08, e * 0.1, -0.31], [0.42, 0.05, 0.05, e * 0.1, -0.31], [0.44, 0.026, 0.026, e * 0.1, -0.31], [0.48, 0.026, 0.026, e * 0.1, -0.31]], e > 0 ? EMAIL2 : LAITON, 22);
      // Le tuyau d'air rejoint le casque.
      s.run([[e * 0.1, 0.47, -0.31], [e * 0.13, 0.56, -0.3], [e * 0.19, 0.6, -0.2], [e * 0.19, 0.57, -0.1]], 0.024, stuff('#3a2a1e', FAB.cuir, 0.3), 11);
    }
    for (const y of [0.09, 0.3]) s.loft([[y - 0.018, 0.188, 0.09, 0, -0.31, 3], [y - 0.013, 0.194, 0.096, 0, -0.31, 3], [y + 0.013, 0.194, 0.096, 0, -0.31, 3], [y + 0.018, 0.188, 0.09, 0, -0.31, 3]], SANGLE, 26);
    impacts(s, [[0.6, 0.27], [-0.7, 0.24], [0.9, 0.3], [-0.45, 0.33], [1.7, 0.27], [-1.9, 0.3], [-1.1, 0.27]], (y) => [0.29 - Math.max(0, y - 0.2) * 0.2, 0.275 - Math.max(0, y - 0.2) * 0.22, 0.003]);
    return s.done();
  },
  head: () => {
    const s = new Sculpt();
    // La boule du casque, trois hublots grillagés. L'émail a sauté, le laiton reste.
    s.loft([[0.0, 0.14, 0.14, 0, 0.004], [0.02, 0.158, 0.16, 0, 0.006], [0.07, 0.176, 0.18, 0, 0.008], [0.13, 0.181, 0.186, 0, 0.008], [0.19, 0.17, 0.174, 0, 0.006], [0.245, 0.134, 0.138, 0, 0.004], [0.28, 0.08, 0.083, 0, 0.002], [0.29, 0.004, 0.004]], VIEUX, 38);
    cercle(s, 0.012, 0.035, 0.155, 0.157, 0.01, LAITON, 0.006, 2, 34);
    const hublot = (yaw: number, r: number, y: number) => s.at([0, y, 0.008], [0, yaw, 0], () => s.at([0, 0, 0.168], [Math.PI / 2, 0, 0], () => {
      s.loft([[-0.04, r * 1.12, r * 1.12], [0.02, r * 1.12, r * 1.12], [0.03, r, r], [0.03, r * 0.8, r * 0.8], [0.012, r * 0.78, r * 0.78]], LAITON, 28);
      s.loft([[0.008, r * 0.78, r * 0.78], [0.016, r * 0.7, r * 0.7]], VERRE, 22);
      if (!Sculpt.rough) { for (const d of [-0.36, 0, 0.36]) { s.bar([r * d * 1.6, 0.036, -r * 0.92], [r * d * 1.6, 0.036, r * 0.92], 0.0065, LAITON, 0.0065, 6); } s.bar([-r * 0.92, 0.04, 0], [r * 0.92, 0.04, 0], 0.0065, LAITON, 0.0065, 6); tour(8, (a) => s.at([Math.cos(a) * r * 1.06, 0.026, Math.sin(a) * r * 1.06], [0, 0, 0], () => s.turned([[0, 0.008], [0.006, 0.007], [0.009, 0.003]], NU, 6))); }
    }));
    hublot(0, 0.078, 0.135); hublot(1.15, 0.05, 0.15); hublot(-1.15, 0.05, 0.15);
    // La nageoire de laiton, d'avant en arrière : de loin, c'est la crête des siens.
    s.slab([[0.2, 0.17], [0.262, 0.14], [0.322, 0.05], [0.336, -0.02], [0.318, -0.1], [0.25, -0.168], [0.16, -0.19], [0.24, -0.1], [0.27, 0.0], [0.24, 0.1]], 0.024, LAITON);
    return s.done();
  },
  armL: () => { const s = new Sculpt(); upperArm(s, 1, VOILE, 1.55, 0.09); lame(s, -0.24, -0.12, 0.1, EMAIL2); return s.done(); },
  armR: () => { const s = new Sculpt(); upperArm(s, -1, VOILE, 1.55, 0.09); lame(s, -0.24, -0.12, 0.1, EMAIL2); return s.done(); },
  capL: () => épaule(1, VIEUX, LAITON), capR: () => épaule(-1, VIEUX, LAITON),
  foreL: () => gantelet(EMAIL2, VOILE, LAITON), foreR: () => gantelet(EMAIL2, VOILE, LAITON),
  handL: () => grandi('handL', [1.62, 1.4, 1.62]), handR: () => grandi('handR', [1.62, 1.4, 1.62]),
  thighL: () => jambière(VOILE, EMAIL2, VIEUX), thighR: () => jambière(VOILE, EMAIL2, VIEUX),
  shinL: () => guêtre(VOILE, VIEUX, LAITON), shinR: () => guêtre(VOILE, VIEUX, LAITON),
  bootL: () => sabot('bootL', PLOMB, LAITON), bootR: () => sabot('bootR', PLOMB, LAITON),
  // Il se bat avec une ancre.
  tool: () => {
    const s = new Sculpt(), fer = stuff('#5b5a55', FINISH.cast, 0.5);
    s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => { s.loft([[-0.34, 0.026, 0.026], [-0.32, 0.034, 0.034], [0.3, 0.03, 0.034], [0.8, 0.04, 0.05]], fer, 14); for (const y of [-0.05, 0.08]) cercle(s, y, 0.11, 0.031, 0.034, 0.007, CORDE, 0, 2, 14); });
    s.at([0, 0, -0.4], [0, Math.PI / 2, 0], () => s.run(Array.from({ length: 12 }, (_, i): V3 => [Math.sin((i / 12) * 6.283) * 0.062, Math.cos((i / 12) * 6.283) * 0.062, 0]), 0.014, fer, 10, 1, true));
    s.bar([-0.24, 0, -0.24], [0.24, 0, -0.24], 0.022, fer, 0.022, 12); for (const e of [-1, 1]) s.at([e * 0.25, 0, -0.24], [0, 0, 0], () => s.loft([[-0.034, 0.016, 0.016], [0, 0.036, 0.036], [0.034, 0.016, 0.016]], fer, 14));
    s.slab([[-0.36, 0.5], [-0.3, 0.63], [-0.2, 0.755], [-0.1, 0.83], [0, 0.87], [0.1, 0.83], [0.2, 0.755], [0.3, 0.63], [0.36, 0.5], [0.25, 0.6], [0.15, 0.69], [0.06, 0.75], [-0.06, 0.75], [-0.15, 0.69], [-0.25, 0.6]], 0.062, fer);
    for (const e of [-1, 1]) s.at([0, e * 0.275, 0.605], [e * 0.72, 0, 0], () => s.slab([[-0.012, -0.12], [0.012, -0.12], [0.014, 0.08], [-0.014, 0.08]], 0.17, LAME));
    return s.done();
  },
};
/** Celui qui tient la sulfateuse, sur son balcon : le grand cimier, un manteau clair, des manchettes. */
const servant: Habit = {
  ...hauban0,
  head: () => { const s = new Sculpt().stout(1.08); face(s, PEAU, GRIS, 1, true, 1); goggles(s, 0.158, 0.112, 0.02); émail(s, 1.1); return s.done(); },
  capL: () => spalière(1, EMAIL2, 1.05, LAITON), capR: () => spalière(-1, EMAIL2, 1.05, LAITON),
  tool: () => new Sculpt().box(0.001, 0.001, 0.001, SANGLE, [0, 0, 0]).done(),
  gear: () => new Sculpt().box(0.001, 0.001, 0.001, SANGLE, [0, 0, 0]).done(),
};
const HABITS: Record<Tenue, Habit> = { suie0, suie1, suie2, hauban0, hauban1, hauban2, chaudronnier, scaphandrier, servant };

/** Un homme entier fondu en une seule forme : `aPart` dit à quel morceau appartient chaque sommet. */
export function habille(tenue: Tenue, vue: 'near' | 'mid' | 'far'): THREE.BufferGeometry {
  Sculpt.rough = vue === 'far', Sculpt.mid = vue === 'mid';
  try {
    const habit = HABITS[tenue];
    const parts = LIMBS.map((limb) => habit[limb]?.() ?? (/^(hand|boot)/.test(limb) ? shape(limb as 'handL', 0) : null));
    const geo = new THREE.BufferGeometry();
    Sculpt.later(function* () {
      const worn = parts.flatMap((g, i) => (g && g.getAttribute('position').count ? [{ g, i, n: g.getAttribute('position').count }] : []));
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
    return geo;
  } finally {
    Sculpt.rough = Sculpt.mid = false;
  }
}
void CHEST;
