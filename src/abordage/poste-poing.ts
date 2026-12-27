import * as THREE from 'three';
import { bolt } from '../boarding/props';
import { bone, egg, melt, rubbed, type Field } from '../crew/blend';
import { FAB } from '../crew/fabric';
import { stuff, type Sculpt } from '../crew/sculpt';
import type { V3 } from '../parts';

// Ma main : un gantelet de fonte sur un gant de cuir noir. Des doigts gros comme des tuyaux, une plaque par phalange, quatre jointures
// massives, un avant-bras blindé. Le poignet est à l'origine, le coude vers +Y, le manche passe le long de Z, le pouce du côté de +Z, le dos vers −X.

/** Du poignet à l'axe du manche, et le rayon de ce qu'on serre. */
export const PAUME = 0.25, MANCHE = 0.036;
/** Sa taille, à l'écran. */
export const GROS = 0.92;
const CUIR = stuff('#241c17', FAB.cuir, 0.35), FER = stuff('#4d4b48', FAB.acier, 0.42), CLAIR = stuff('#7d7972', FAB.acier, 0.6), JOINT = stuff('#5a5752', FAB.acier, 0.4), SOMBRE = stuff('#2c2a28', FAB.acier, 0.35), LAITON = stuff('#7d6236', FAB.laiton, 0.45);
const SUIE = new THREE.Color('#0d0a08');
const creuse = (a: number, b: number, k: number) => -melt(-a, -b, k);

/** Un repère couché sur un os : `u` le long, `w` vers le dehors, `z` en travers. */
function repere(a: V3, b: V3, dehors: 1 | -1 = 1) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, wx = uy * dehors, wy = -ux * dehors, mz = (a[2] + b[2]) / 2;
  return { l, de: (x: number, y: number, z: number): V3 => [(x - a[0]) * ux + (y - a[1]) * uy, (x - a[0]) * wx + (y - a[1]) * wy, z - mz], vers: (u: number, w: number, z: number): V3 => [a[0] + ux * u + wx * w, a[1] + uy * u + wy * w, mz + z], angle: Math.atan2(wy, wx) };
}
/** Une tôle cintrée sur une phalange : carrée d'épaules, une arête levée au milieu, les bouts coupés net. */
function ecaille(a: V3, b: V3, r: number, de = 0.004, jusque = 0.004, large = 0.1): Field {
  const { l, de: vers } = repere(a, b);
  return (x, y, z) => {
    const [u, w, t] = vers(x, y, z), at = Math.abs(t), haut = Math.max(0, w);
    if (Math.abs(t) > r + 0.04 || w < -0.03 || w > r + 0.05) return 0.03;
    let d = (haut ** 2.7 + at ** 2.7) ** (1 / 2.7) - (r + 0.011 + (at < r * 0.36 ? 0.0035 : 0));
    // Un doigt reste un doigt : un jour noir entre deux voisins, et le bout qui s'affine.
    d = creuse(d, Math.max(de - u, u - l + jusque, at - large + 0.05 * Math.max(0, u - l * 0.5)), 0.007);
    return creuse(d, r * 0.2 - w, 0.004);
  };
}

export function poing(s: Sculpt, e: number) {
  const on = (deg: number, r: number, z: number): V3 => [Math.cos((deg * Math.PI) / 180) * r, -PAUME + Math.sin((deg * Math.PI) / 180) * r, z];
  const R = [0.0365, 0.0385, 0.0365, 0.033], Z = [0.111, 0.037, -0.038, -0.108];
  const doigts = Z.map((z, i) => { const w = MANCHE + R[i] * 0.95; return [on(126, w + 0.02, z), on(203, w + 0.006, z), on(276, w + 0.002, z), on(338, w, z * 0.98)] as [V3, V3, V3, V3]; });
  const chairs = doigts.map((p, i) => {
    const o = [bone(p[0], p[1], R[i] * 1.05, R[i]), bone(p[1], p[2], R[i], R[i] * 0.95), bone(p[2], p[3], R[i] * 0.95, R[i] * 0.86)];
    return (x: number, y: number, z: number) => {
      const d = melt(melt(o[0](x, y, z), o[1](x, y, z), 0.008), o[2](x, y, z), 0.008);
      if (d > 0.02) return d;
      // Au coude du doigt, un soufflet : des bourrelets, comme sur une durite.
      const pli = Math.min(Math.hypot(x - p[1][0], y - p[1][1]), Math.hypot(x - p[2][0], y - p[2][1]));
      return d - 0.0024 * Math.sin(Math.atan2(y + PAUME, x) * 46) * Math.exp(-((pli / 0.045) ** 2));
    };
  });
  const pouce: V3[] = [[0.02, -0.05, 0.06], [0.066, -0.135, 0.125], [0.078, -0.215, 0.158], [0.055, -0.292, 0.168]];
  const gras = [bone(pouce[0], pouce[1], 0.05, 0.043), bone(pouce[1], pouce[2], 0.041, 0.038), bone(pouce[2], pouce[3], 0.037, 0.032)];
  const paume = doigts.map((p, i) => bone([-0.004, -0.02, Z[i] * 0.55], [p[0][0] + 0.012, p[0][1] + 0.012, Z[i]], 0.052, 0.042));
  const talon = egg([0.03, -0.115, 0.06], [0.05, 0.085, 0.055]), bord = egg([0.02, -0.12, -0.06], [0.046, 0.09, 0.048]), poignet = bone([0, 0.03, 0], [-0.003, -0.05, 0], 0.074, 0.07);
  const chair: Field = (x, y, z) => {
    let h = poignet(x, y, z * 0.88);
    for (const p of paume) h = melt(h, p(x, y, z), 0.022);
    h = melt(melt(h, talon(x, y, z), 0.028), bord(x, y, z), 0.028);
    h = melt(h, melt(melt(gras[0](x, y, z), gras[1](x, y, z), 0.012), gras[2](x, y, z), 0.01), 0.018);
    let d = 1; for (const f of chairs) d = Math.min(d, f(x, y, z));
    // Des plis épais, comme du caoutchouc de botte.
    return melt(h, d, y > -PAUME + 0.03 ? 0.014 : 0.003) + 0.0011 * Math.sin(y * 150 + Math.sin(z * 40)) * Math.exp(-(((y + 0.02) / 0.05) ** 2));
  };
  const manche = bone([0, -PAUME, -0.4], [0, -PAUME, 0.4], MANCHE, MANCHE);

  // Le fer : une écaille par phalange, un pavé par jointure, la grande plaque du dos, deux écailles sur le pouce.
  const lames: Field[] = [];
  doigts.forEach((p, i) => { lames.push(ecaille(p[0], p[1], R[i] * 0.96, 0.036, -0.002, 0.0315), ecaille(p[1], p[2], R[i] * 1.0, 0.006, 0.002, 0.0315), ecaille(p[2], p[3], R[i] * 0.93, 0.008, -0.012, 0.03)); });
  const paves = doigts.map((p, i): Field => {
    const f = repere(p[0], p[1]), h = 0.0315;
    return (x, y, z) => {
      const [u, w, t] = f.de(x, y, z), at = Math.abs(t), k = u + 0.004, v = w - R[i] * 0.55;
      if (at > 0.08 || Math.abs(k) > 0.09 || Math.abs(v) > 0.09) return 0.03;
      // Un lingot aux coins abattus : trois paires de faces, puis les chanfreins.
      const faces = Math.max(Math.abs(k) - 0.034, Math.abs(v) - 0.036, at - h);
      return creuse(faces, (Math.max(0, v) + Math.max(Math.abs(k), 0.4 * at)) * 0.78 - 0.041, 0.003);
    };
  });
  const dos = repere([-0.052, -0.012, 0], [-0.098, -0.158, 0], -1), sens = dos.vers(0.05, 1, 0)[0] < 0 ? 1 : -1;
  const plaque: Field = (x, y, z) => {
    const [u, w0, t] = dos.de(x, y, z), w = w0 * sens, at = Math.abs(t), large = 0.088 + 0.33 * u;
    const bombe = w - 0.036 + 2.1 * t * t;
    let d = Math.max(bombe - 0.013, -bombe - 0.02, at - large, -u - 0.004, u - dos.l - 0.004);
    // Les coins coupés, un cadre en creux, et un renfort au milieu.
    d = creuse(d, (at - large + Math.abs(u - dos.l / 2) - dos.l / 2 + 0.03) * 0.707, 0.004);
    const cadre = Math.max(Math.abs(at - large + 0.022), 0) < 0.0028 && bombe > 0 ? 0.0045 : 0;
    const renfort = Math.max(Math.abs(t) - 0.03, bombe - 0.022, 0.018 - u, u - dos.l + 0.018, -bombe);
    return Math.min(d + cadre, renfort);
  };
  const p1 = ecaille([pouce[1][0], pouce[1][1], pouce[1][2]], pouce[2], 0.039, 0.008, 0.006), p2 = ecaille(pouce[2], pouce[3], 0.0355, 0.008, -0.012);
  // Sur le pouce, le dehors est du côté de la paume : on retourne ses écailles.
  const fer = (x: number, y: number, z: number, liste: Field[]) => { let d = 1; for (const f of liste) d = Math.min(d, f(x, y, z)); return d; };
  const ecailles: Field = (x, y, z) => fer(x, y, z, lames), jointures: Field = (x, y, z) => fer(x, y, z, paves), pouces: Field = (x, y, z) => Math.min(p1(x, y, z), p2(x, y, z));
  const coule = (f: Field, lo: V3, hi: V3, pas: number, mat = FER) => { const use = rubbed(f, 0.005); s.blob(f, lo, hi, pas, mat, (p, l, n) => { const u = use(p, n); return [l, SUIE, 0.5 * (1 - l), 0.22 + 0.72 * u]; }, chair); };

  s.at([0, 0, 0], [0, 0, 0], () => {
    s.blob(chair, [-0.16, -0.38, -0.17], [0.14, 0.12, 0.23], 0.0062, CUIR, (_p, l) => [l, SUIE, 0.35 * (1 - l), 0.2], manche);
    coule(ecailles, [-0.18, -0.4, -0.17], [0.13, -0.12, 0.17], 0.0046);
    coule(jointures, [-0.18, -0.29, -0.16], [0.0, -0.1, 0.165], 0.004, JOINT);
    coule(plaque, [-0.17, -0.19, -0.16], [0.0, 0.03, 0.16], 0.0044);
    coule(pouces, [-0.02, -0.36, 0.08], [0.17, -0.1, 0.24], 0.0046);
    // Les boulons du dos, et un liseré de laiton.
    for (const [u, t] of [[0.03, 0.074], [0.03, -0.074], [0.125, 0.104], [0.125, -0.104]] as const) bolt(s, dos.vers(u, sens * (0.049 - 2.1 * t * t), t), 0.0115, [0, 0, 0.31 + Math.PI / 2], CLAIR);
    for (const u of [0.034, 0.12]) bolt(s, dos.vers(u, sens * 0.057, 0), 0.0095, [0, 0, 0.31 + Math.PI / 2], LAITON);
    avantBras(s);
  }, [-e * GROS, GROS, GROS]);
}

/** L'avant-bras : un soufflet de cuir au poignet, puis trois viroles de fonte qui se recouvrent, un vérin, un renfort boulonné. */
function avantBras(s: Sculpt) {
  for (let i = 0; i < 4; i++) { const y = 0.012 + i * 0.02; s.loft([[y - 0.012, 0.074, 0.08], [y - 0.006, 0.088, 0.095], [y + 0.004, 0.088, 0.095], [y + 0.01, 0.074, 0.08]], CUIR, 28); }
  const virole = (y: number, h: number, a: number, b: number) => {
    const c = 0.012, q = 2.9;
    s.loft([[y, a - 0.012, a - 0.002, 0, 0, q], [y + 0.004, a + c, a + c + 0.01, 0, 0, q], [y + 0.03, a + c + 0.002, a + c + 0.012, 0, 0, q], [y + 0.036, a, a + 0.01, 0, 0, q], [y + h - 0.012, b, b + 0.01, 0, 0, q], [y + h, b - 0.014, b - 0.004, 0, 0, q]], FER, 34);
    s.loft([[y + 0.037, a + 0.001, a + 0.011, 0, 0, q], [y + 0.041, a + 0.007, a + 0.017, 0, 0, q], [y + 0.047, a + 0.007, a + 0.017, 0, 0, q], [y + 0.051, a + 0.001, a + 0.011, 0, 0, q]], LAITON, 34);
  };
  virole(0.075, 0.2, 0.108, 0.128); virole(0.262, 0.24, 0.136, 0.158); virole(0.49, 0.5, 0.166, 0.19);
  // Le renfort du dessus, ses boulons, ses ouïes.
  s.at([-0.133, 0.19, 0], [0, 0, 0.1], () => {
    s.box(0.03, 0.14, 0.12, SOMBRE, [0, 0, 0]);
    for (const y of [-0.052, 0.052]) for (const z of [-0.044, 0.044]) bolt(s, [-0.015, y, z], 0.0105, [0, 0, Math.PI / 2], CLAIR);
    for (const y of [-0.022, 0, 0.022]) s.box(0.012, 0.009, 0.062, CLAIR, [-0.016, y, 0], [0, 0, 0.5]);
  });
  for (const z of [-1, 1]) {
    // Un vérin de chaque côté : corps de laiton, tige nue, deux chapes.
    s.bar([-0.05, 0.16, z * 0.142], [-0.058, 0.36, z * 0.168], 0.021, LAITON, 0.021, 16);
    s.bar([-0.045, 0.02, z * 0.118], [-0.05, 0.17, z * 0.143], 0.0105, CLAIR, 0.0105, 12);
    s.loft([[0.0, 0.016, 0.02, -0.045, z * 0.112], [0.008, 0.02, 0.026, -0.045, z * 0.112], [0.032, 0.02, 0.026, -0.045, z * 0.115], [0.04, 0.016, 0.02, -0.045, z * 0.115]], SOMBRE, 14);
    s.loft([[0.15, 0.024, 0.024, -0.05, z * 0.141], [0.156, 0.028, 0.028, -0.05, z * 0.141], [0.172, 0.028, 0.028, -0.05, z * 0.143], [0.178, 0.024, 0.024, -0.05, z * 0.143]], SOMBRE, 16);
  }
}
