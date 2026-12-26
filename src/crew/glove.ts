import * as THREE from 'three';
import type { V3 } from '../parts';
import { bone, egg, melt, type Field } from './blend';
import { FAB } from './fabric';
import { stuff, type Sculpt, type Stuff } from './sculpt';

// Une main dans son gant de travail, d'un seul tenant : cinq doigts pliés autour d'un manche, plis aux jointures, coutures sur le dos.
// Le poignet est à l'origine, l'avant-bras part vers +Y, le manche passe au creux du poing le long de Z, le pouce est du côté de +Z.

/** Du poignet à l'axe du manche. */
export const FIST = 0.116;

export interface Grip {
  /** Rayon de ce qu'on serre. */
  thick?: number;
  /** L'index tendu sur une détente. */
  trigger?: boolean;
  /** Finesse, en mètres. */
  step?: number;
  leather?: Stuff;
  /** Coutures, plis, pièces : seulement si on la voit de très près. */
  fine?: boolean;
  /** Rien dedans : la paume reçoit le jour. */
  bare?: boolean;
}

const SOOT = new THREE.Color('#14100c');

/** `e` : 1 à gauche, -1 à droite. */
export function glove(s: Sculpt, e: number, { thick = 0.016, trigger = false, step = 0.0024, leather = stuff('#6b4a2e', FAB.cuir, 0.25), fine = true, bare = false }: Grip = {}) {
  const wrap = thick + 0.0105;
  const on = (deg: number, r: number, z: number): V3 => [Math.cos((deg * Math.PI) / 180) * r, -FIST + Math.sin((deg * Math.PI) / 180) * r, z];
  const ring = fine ? 0.0013 : 0;
  const knobs: V3[] = [];
  const tips: V3[] = [];
  // Index, majeur, annulaire, auriculaire.
  const fingers = [0.0335, 0.0112, -0.0115, -0.0325].map((z, i) => {
    const r = [0.0112, 0.0118, 0.0113, 0.0101][i], long = [0.97, 1.03, 1, 0.9][i];
    const knuckle = on(132, wrap + 0.005, z);
    const spots: V3[] = trigger && i === 0
      ? [knuckle, [-0.0205, -0.133, 0.0375], [-0.0125, -0.157, 0.0385], [0.002, -0.17, 0.0365]]
      : [knuckle, on(132 + 84 * long, wrap + 0.0035, z * 1.02), on(132 + 158 * long, wrap + 0.001, z * 1.0), on(132 + 222 * long, wrap - 0.0005, z * 0.97)];
    knobs.push(spots[0], spots[1]);
    tips.push(spots[3]);
    const one = [bone(spots[0], spots[1], r * 1.09, r, ring), bone(spots[1], spots[2], r * 1.03, r * 0.95, ring), bone(spots[2], spots[3], r * 0.97, r * 0.88, ring * 0.7)];
    return (x: number, y: number, z: number) => melt(melt(one[0](x, y, z), one[1](x, y, z), 0.004), one[2](x, y, z), 0.004);
  });
  // Le pouce passe par-dessus.
  const th: V3[] = trigger ? [[0.008, -0.02, 0.018], [0.0265, -0.066, 0.04], [0.0275, -0.106, 0.0505], [0.0225, -0.138, 0.0525]] : [[0.008, -0.02, 0.018], [0.03, -0.064, 0.04], [0.0325, -0.1, 0.0515], [0.0145, -0.1255, 0.053]];
  knobs.push(th[2]);
  const thumb = [bone(th[0], th[1], 0.0155, 0.0138), bone(th[1], th[2], 0.0132, 0.012, ring), bone(th[2], th[3], 0.0125, 0.0108, ring * 0.8)];
  // La paume : quatre os larges, le gras du pouce, le bord de la main.
  const palm = [0.0335, 0.0112, -0.0115, -0.0325].map((z, i) => bone([-0.003, -0.012, z * 0.52], [on(132, wrap + 0.0035, z)[0] + 0.001, on(132, wrap, z)[1] + 0.004, z], 0.0165, [0.0136, 0.0142, 0.0136, 0.0125][i]));
  const heel = egg([0.0105, -0.052, 0.024], [0.0175, 0.034, 0.0175]), edge = egg([0.006, -0.055, -0.024], [0.0165, 0.036, 0.0155]);
  // Il finit en boule fermée : la manchette tourne autour sans jamais découvrir de trou.
  const wrist = bone([0, 0.012, 0], [-0.001, -0.024, 0], 0.0305, 0.0265);
  // Quelques grands plis de cuir en travers du dos et du poignet.
  const fold = (x: number, y: number, z: number) => (fine ? 0.0009 * Math.sin(y * 270 + Math.sin(z * 70) * 1.4 + x * 60) * Math.exp(-(((y + 0.012) / 0.024) ** 2)) + 0.0006 * Math.sin(y * 190 + z * 160) * Math.exp(-(((y + 0.055) / 0.03) ** 2)) : 0);
  const field: Field = (x, y, z) => {
    let hand = wrist(x, y, z * 0.9);
    for (const p of palm) hand = melt(hand, p(x, y, z), 0.012);
    hand = melt(hand, heel(x, y, z), 0.014);
    hand = melt(hand, edge(x, y, z), 0.014);
    let t = melt(thumb[0](x, y, z), thumb[1](x, y, z), 0.006);
    t = melt(t, thumb[2](x, y, z), 0.004);
    hand = melt(hand, t, 0.009);
    let d = 1;
    // Les doigts se touchent sans se fondre : un trait d'ombre entre eux.
    for (const f of fingers) d = melt(d, f(x, y, z), 0.0012);
    return melt(hand, d, y > -FIST + 0.01 ? 0.007 : 0.0018) + fold(x, y, z);
  };
  const held = bone([0, -FIST, -0.2], [0, -FIST, 0.2], thick, thick);
  s.at([0, 0, 0], [0, 0, 0], () => {
    s.blob(field, [-0.056, -0.196, -0.062], [0.056, 0.048, 0.074], step, leather, ([x, y, z], light) => {
      let worn = 0;
      for (const k of knobs) worn = Math.max(worn, Math.exp(-(((x - k[0]) ** 2 + (y - k[1]) ** 2 + (z - k[2]) ** 2) / 0.00016)));
      for (const k of tips) worn = Math.max(worn, 0.6 * Math.exp(-(((x - k[0]) ** 2 + (y - k[1]) ** 2 + (z - k[2]) ** 2) / 0.0002)));
      // La paume est noire de graisse.
      const inside = Math.max(0, Math.min(1, (x + 0.004) / 0.02)) * (bare ? 0.2 : 0.4);
      return [bare ? 0.35 + 0.65 * light : light, SOOT, inside, 0.12 + 0.62 * worn];
    }, bare ? undefined : held);
    if (!fine) return;
    const thread = stuff('#a98f62', FAB.corde);
    // Trois nervures cousues sur le dos, entre les doigts ; une autre au pli du pouce.
    for (const z of [0.0225, 0, -0.022]) {
      const line: V3[] = [];
      for (let k = 0; k <= 6; k++) {
        const y = -0.03 - k * 0.0085, w = z * (0.68 + k * 0.05);
        // On pose le point sur le cuir en marchant vers lui.
        let x = -0.05;
        for (let j = 0; j < 14; j++) x += Math.max(0.0001, field(x, y, w));
        line.push([x - 0.0002, y, w]);
      }
      s.run(line, 0.0013, { ...leather, r: 0.6 }, 6, 0.9);
      s.stitch(line.map(([x, y, w]) => [x - 0.001, y, w + 0.0021]), thread, 0.0046, 0.00055);
    }
  }, [-e, 1, 1]);
  return s;
}
