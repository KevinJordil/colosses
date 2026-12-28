import * as THREE from 'three';
import type { V3 } from '../parts';
import { bone, egg, melt, type Field } from './blend';
import { FAB } from './fabric';
import { Sculpt, stuff, type Ring, type Shade, type Stuff } from './sculpt';

// La coupe : tout ce qui pend, serre et plisse sur un corps. Une manche casse au coude, un pan tombe en tuyaux d'orgue,
// un chèche s'enroule. Les gens du bord et ceux de l'abordage s'habillent ici.

const { clamp } = THREE.MathUtils;
export const DUST = new THREE.Color('#8a6846');
const SOOT = new THREE.Color('#14100c');
/** Un bruit doux, sans tirage : la même tache au même endroit pour tout le monde. */
const blot = (p: V3) => 0.5 + 0.5 * Math.sin(p[0] * 31 + p[1] * 17 + Math.sin(p[2] * 23) * 1.3) * Math.sin(p[2] * 27 - p[1] * 21 + Math.sin(p[0] * 19));

/** La poussière monte de `low` à `high` ; `light` : ce que cette pièce reçoit de jour. */
export const soiled = (low: number, high: number, amount = 0.5, light = 1): Shade => (p) => {
  const t = clamp((p[1] - low) / (high - low), 0, 1);
  return [light * (0.86 + 0.14 * blot(p)), DUST, amount * (1 - t) ** 1.5 * (0.55 + 0.45 * blot([p[2], p[0], p[1]]))];
};
/** Du cambouis en taches. */
export const greasy = (amount = 0.4, light = 1): Shade => (p) => [light, SOOT, amount * Math.max(0, blot(p) * 1.7 - 0.7)];

interface Fall {
  /** Tuyaux par tour, et leur creux en bas, en mètres. */
  flutes?: number;
  depth?: number;
  /** Hauteur dont le bas est déchiré. */
  rag?: number;
  thick?: number;
  cols?: number;
  /** Poussière en bas. */
  dust?: number;
  seed?: number;
  /** Tôle : pas de plis, et des arêtes à user. */
  edge?: [number, number];
}
/** Un pan de toile tenu en haut, qui tombe en plis de plus en plus profonds. Angles autour de Y, 0 devant ; `rows` : son profil. */
export function hang(s: Sculpt, from: number, to: number, rows: Ring[], mat: Stuff, { flutes = 9, depth = 0.02, rag = 0.02, thick = 0.007, cols = 0, dust = 0.45, seed = 0, edge }: Fall = {}) {
  const up = [...rows].sort((p, q) => p[0] - q[0]);
  const [low, high] = [up[0][0], up[up.length - 1][0]];
  const arc = Math.abs(to - from);
  const wide = Math.max(...up.map((r) => Math.max(r[1], r[2])));
  const step = Sculpt.rough ? 0.16 : Sculpt.close ? 0.016 : Sculpt.lean ? 0.11 : Sculpt.mid ? 0.075 : 0.036;
  cols ||= Math.max(4, Math.round(Sculpt.rough ? (arc * wide) / 0.12 : Math.max((arc * wide) / (Sculpt.close ? 0.012 : Sculpt.lean ? 0.07 : Sculpt.mid ? 0.05 : 0.024), arc * flutes * (Sculpt.close ? 2.2 : Sculpt.mid ? 0.6 : 0.95))));
  const n = Math.max(up.length, Math.round((high - low) / step) + 1);
  /** Le profil, arrondi entre ses cotes. */
  const ring = (y: number): number[] => {
    let i = 1;
    while (i < up.length - 1 && up[i][0] < y) i++;
    const [a, b, c, d] = [up[Math.max(0, i - 2)], up[i - 1], up[i], up[Math.min(up.length - 1, i + 1)]];
    const t = clamp((y - b[0]) / (c[0] - b[0] || 1), 0, 1);
    return [1, 2, 3, 4].map((k) => {
      const [p, q, r, z] = [a, b, c, d].map((v) => v[k] ?? 0);
      return q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - z + t * (3 * (q - r) + z - p)));
    });
  };
  const phase = seed * 2.4 + from;
  const said: number[][] = [];
  const grid = Array.from({ length: n }, (_, r) => {
    const y = low + ((high - low) * r) / (n - 1), down = clamp((high - y) / (high - low || 1), 0, 1);
    const [rx, rz, cx, cz] = ring(y);
    const light: number[] = [];
    const line = Array.from({ length: cols }, (_, i): V3 => {
      const u = i / (cols - 1), a = from + (to - from) * u;
      // Les plis se resserrent, se rejoignent, et le vent les a couchés un peu.
      const w = a * flutes * 0.5 + phase + 0.55 * Math.sin(a * 2.3 + phase * 3 + y * 3.5) + 0.3 * Math.sin(y * 9 + a);
      const h = edge ? 0.62 : Math.abs(Math.sin(w)) * 0.72 + Math.abs(Math.sin(w * 0.53 + 1.1)) * 0.28;
      const out = depth * down ** 0.75 * (h - 0.6) * 1.9;
      const torn = r ? 0 : rag * (0.5 + 0.5 * Math.sin(i * 2.7 + phase) * Math.sin(i * 1.13 + phase * 2)) + rag * 0.5 * ((i * 37) % 5 === 0 ? 1 : 0);
      light.push(edge ? 1 : Math.min(1, 0.5 + 0.75 * h * (0.4 + 0.6 * down) + 0.32 * (1 - down)));
      return [cx + Math.sin(a) * (rx + out), y + torn, cz + Math.cos(a) * (rz + out)];
    });
    said.push([...light, ...light.map((v) => v * 0.5).reverse()]);
    const back = line.map(([x, q, z], i): V3 => {
      const a = from + ((to - from) * i) / (cols - 1);
      return [x - Math.sin(a) * thick, q, z - Math.cos(a) * thick];
    });
    return [...line, ...back.reverse()];
  });
  const dirt = soiled(low, low + (high - low) * 0.75, dust);
  // Un pan qui pend a le jour derrière lui ; le cuir et la tôle, eux, ne laissent rien passer.
  s.grid(grid, { ...mat, thin: !edge && (mat.f === FAB.toile || mat.f === FAB.laine) }, (p, r, i) => {
    const [light, tint, mix] = dirt(p, r, i) as [number, THREE.Color, number];
    // L'ourlet est râpé jusqu'à la trame.
    return [light * said[r][i], tint, mix, r < 2 ? Math.min(1, (mat.r ?? 0) + 0.4) : mat.r ?? 0];
  }, edge);
  return s;
}

/** Un chèche : des tours de toile tordus autour du cou, chacun à sa hauteur. */
export function swathe(s: Sculpt, mat: Stuff, { y = 0.44, rx = 0.092, rz = 0.092, cz = 0.006, turns = 3, thick = 0.03, rise = 0.034, seed = 0, front = 0 } = {}) {
  if (Sculpt.rough) return s.loft([[y - thick, rx * 0.9, rz * 0.9, 0, cz], [y, rx + thick, rz + thick, 0, cz + front * 0.5], [y + rise * (turns - 1) * 0.7, rx + thick * 0.8, rz + thick, 0, cz], [y + rise * (turns - 1) + thick * 0.8, rx * 0.8, rz * 0.8, 0, cz]], mat, 14, 0.05);
  const field: Field = (px, py, pz) => {
    const a = Math.atan2(px, pz - cz), r = Math.hypot(px, pz - cz);
    let d = 1;
    for (let i = 0; i < turns; i++) {
      const w = a + i * 2.1 + seed;
      const base = 1 / Math.hypot(Math.sin(a) / rx, Math.cos(a) / rz);
      const far = base + 0.006 * Math.sin(w * 2) - i * 0.006 + front * Math.max(0, Math.cos(a)) ** 2 * (1 - i / turns);
      const high = y + i * rise + 0.014 * Math.sin(w) - front * 0.7 * Math.max(0, Math.cos(a)) ** 3 * (1 - i / turns);
      const [u, v] = [r - far, py - high];
      const around = Math.atan2(v, u);
      // Le tour est vrillé : les plis filent en biais.
      const twist = Math.abs(Math.sin(around * 1.5 + a * (3 + i) + seed)) * 0.0075 + Math.abs(Math.sin(around * 2.5 - a * 2 + i)) * 0.004;
      d = melt(d, Math.hypot(u, v * 0.86) - thick + 0.0085 - twist, 0.003);
    }
    return d * 0.8;
  };
  const wide = Math.max(rx, rz) + thick + 0.02 + front;
  return s.blob(field, [-wide, y - thick - 0.03 - front, cz - wide], [wide, y + rise * turns + thick, cz + wide], Sculpt.close ? 0.005 : 0.0094, mat, (p, light) => [light, DUST, 0.3 * blot(p) * clamp((p[1] - y) / 0.08 + 0.5, 0, 1)]);
}

/** Un bandeau de toile serré autour d'un membre, noué, deux bouts qui pendent. `a` : où est le nœud. */
export function armband(s: Sculpt, y: number, rx: number, rz: number, wide: number, mat: Stuff, a = 1.2, tails = true) {
  s.loft([[y - wide / 2, rx, rz], [y - wide * 0.4, rx + 0.006, rz + 0.006], [y, rx + 0.007, rz + 0.007], [y + wide * 0.4, rx + 0.007, rz + 0.007], [y + wide / 2, rx + 0.001, rz + 0.001]], mat, 12, 0.05);
  if (Sculpt.rough || !tails) return s;
  return s.at([Math.sin(a) * (rx + 0.01), y, Math.cos(a) * (rz + 0.01)], [0, a, 0], () => {
    s.loft([[-0.013, 0.008, 0.007], [0, 0.014, 0.011], [0.013, 0.008, 0.007]], mat, 8, 0.06);
    s.at([0.004, -0.004, 0.004], [0.12, 0, 0.3], () => s.loft([[-0.085, 0.017, 0.002, 0.006], [-0.05, 0.015, 0.0035, 0.002, 0.004], [0, 0.007, 0.005]], mat, 8, 0.1));
    s.at([-0.004, -0.004, 0.004], [0.08, 0, -0.42], () => s.loft([[-0.06, 0.014, 0.002, -0.003], [-0.03, 0.012, 0.0035, 0, 0.003], [0, 0.006, 0.005]], mat, 8, 0.1));
  });
}

/** Un rabat de poche, une sacoche : cuir rembourré, rabat, patte et bouton. Dos contre l'origine, ventre vers +Z. */
export function pouch(s: Sculpt, w: number, h: number, d: number, mat: Stuff, flap: Stuff, metal: Stuff) {
  s.box(w, h, d, mat, [0, -h / 2, d / 2]);
  s.box(w * 1.07, h * 0.44, d * 0.24, flap, [0, -h * 0.17, d * 1.0], [-0.09, 0, 0]);
  s.box(w * 1.05, 0.013, d * 1.04, flap, [0, 0.004, d * 0.54]);
  if (!Sculpt.rough) s.box(w * 0.2, h * 0.34, 0.006, flap, [0, -h * 0.38, d * 1.13], [-0.05, 0, 0]).at([0, -h * 0.45, d * 1.15], [Math.PI / 2, 0, 0], () => s.turned([[0, 0.008], [0.004, 0.0075], [0.006, 0.004]], metal, 8));
}

// ------------------------------------------------------------ Membres

/** Bras dans sa manche, de l'épaule au coude. La toile s'entasse au coude et tire sous l'aisselle. */
export function upperArm(s: Sculpt, e: number, cloth: Stuff, wide = 1, fold = 0.055) {
  const w = (r: number) => r * wide;
  return s.loft([[0.062, w(0.024), w(0.03), -e * 0.03], [0.05, w(0.052), w(0.056), -e * 0.022], [0.02, w(0.068), w(0.071), -e * 0.008], [-0.03, w(0.067), w(0.071)], [-0.09, w(0.061), w(0.066), e * 0.002, -0.002], [-0.16, w(0.055), w(0.06), 0, -0.004], [-0.22, w(0.053), w(0.057), 0, -0.004], [-0.265, w(0.057), w(0.06), 0, -0.007], [-0.295, w(0.053), w(0.055), 0, -0.006], [-0.318, w(0.034), w(0.037), 0, -0.002]], cloth, 12, fold, greasy(0.3));
}
/** Avant-bras : la manche, puis le gant et sa manchette évasée. */
export function lowerArm(s: Sculpt, cloth: Stuff, leather: Stuff, band: Stuff, metal: Stuff, wide = 1, cuff = true) {
  const w = (r: number) => r * wide;
  s.loft([[0.034, w(0.03), w(0.033)], [0.012, w(0.05), w(0.053), 0, -0.003], [-0.03, w(0.053), w(0.057)], [-0.08, w(0.049), w(0.052)], [-0.13, w(0.044), w(0.047)], [-0.18, w(0.041), w(0.043)], [-0.205, w(0.034), w(0.036)]], cloth, 12, 0.055, soiled(-0.25, 0, 0.25));
  if (!cuff) return s.loft([[-0.212, w(0.036), w(0.039)], [-0.205, w(0.041), w(0.044)], [-0.228, w(0.04), w(0.043)], [-0.236, w(0.034), w(0.037)]].sort((a, b) => a[0] - b[0]) as Ring[], leather, 12, 0.03);
  s.loft([[-0.268, 0.0265, 0.0305], [-0.24, 0.031, 0.0345], [-0.205, 0.0375, 0.041], [-0.165, w(0.0465), w(0.05)], [-0.125, w(0.0535), w(0.057)], [-0.118, w(0.0545), w(0.058)]], leather, 13, 0.025, (p) => [1, SOOT, 0.2 * blot(p), p[1] > -0.135 ? 0.75 : (leather.r ?? 0)]);
  if (Sculpt.rough) return s;
  s.loft([[-0.226, 0.0345, 0.038], [-0.223, 0.036, 0.0395], [-0.209, 0.0385, 0.042], [-0.206, 0.0375, 0.041]], band, 12);
  return s.at([-0.0385, -0.216, 0.008], [0, -Math.PI / 2, 0], () => s.box(0.022, 0.02, 0.005, metal, [0, 0, 0]));
}
/** Cuisse dans un pantalon de grosse toile. */
export function upperLeg(s: Sculpt, cloth: Stuff, wide = 1, fold = 0.05) {
  const w = (r: number) => r * wide;
  return s.loft([[0.075, w(0.036), w(0.045)], [0.05, w(0.076), w(0.084)], [-0.01, w(0.09), w(0.1), 0, -0.004], [-0.1, w(0.087), w(0.095)], [-0.2, w(0.079), w(0.086), 0, 0.003], [-0.3, w(0.071), w(0.077), 0, 0.005], [-0.37, w(0.07), w(0.076), 0, 0.004], [-0.43, w(0.066), w(0.071), 0, 0.004], [-0.47, w(0.044), w(0.05)]], cloth, 13, fold, soiled(-0.6, -0.05, 0.4));
}
/** Tibia : le pantalon bouffe sur une haute botte à sangles. `top` : où elle s'arrête. */
export function lowerLeg(s: Sculpt, cloth: Stuff, leather: Stuff, band: Stuff, metal: Stuff, wide = 1, top = -0.13) {
  const w = (r: number) => r * wide;
  s.loft([[0.04, w(0.04), w(0.046)], [0.01, w(0.062), w(0.068), 0, 0.004], [-0.05, w(0.063), w(0.07), 0, -0.004], [top + 0.03, w(0.069), w(0.076), 0, -0.01], [top - 0.012, w(0.074), w(0.08), 0, -0.011], [top - 0.03, w(0.06), w(0.066), 0, -0.01]], cloth, 13, 0.07, soiled(-0.35, 0, 0.45));
  s.loft([[-0.44, 0.0465, 0.0545], [-0.4, 0.0455, 0.054, 0, 0.001], [-0.33, 0.05, 0.0585, 0, -0.003], [-0.24, 0.059, 0.069, 0, -0.01], [top - 0.05, 0.062, 0.0725, 0, -0.012], [top - 0.012, 0.0635, 0.074, 0, -0.012], [top - 0.004, 0.0655, 0.076, 0, -0.012]], leather, 14, 0.035, soiled(-0.48, -0.15, 0.5));
  if (Sculpt.rough) return s;
  for (const y of Sculpt.mid ? [-0.27] : [-0.215, -0.3, -0.385]) {
    const k = clamp((y + 0.44) / 0.2, 0, 1), [rx, rz, cz] = [0.0485 + 0.0135 * k, 0.057 + 0.0145 * k, -0.011 * k];
    s.loft([[y - 0.0095, rx, rz, 0, cz], [y - 0.0075, rx + 0.0022, rz + 0.0022, 0, cz], [y + 0.0075, rx + 0.0024, rz + 0.0024, 0, cz], [y + 0.0095, rx + 0.0005, rz + 0.0005, 0, cz]], band, 13);
    s.box(0.005, 0.021, 0.021, metal, [rx + 0.003, y, cz + 0.012]);
  }
  return s;
}
/** Une chaussure de travail : tige, bout ferré, semelle à crans. Origine à la cheville, semelle 11 cm dessous. */
export function workBoot(s: Sculpt, leather: Stuff, sole: Stuff, metal: Stuff) {
  s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
    s.loft([[-0.086, 0.022, 0.03, 0, 0.045], [-0.078, 0.034, 0.046, 0, 0.038], [-0.04, 0.041, 0.062, 0, 0.022], [0, 0.043, 0.062, 0, 0.02], [0.05, 0.045, 0.049, 0, 0.036], [0.1, 0.05, 0.038, 0, 0.049], [0.15, 0.049, 0.033, 0, 0.055], [0.185, 0.04, 0.028, 0, 0.059], [0.203, 0.021, 0.017, 0, 0.065]], leather, 14, 0.03, (p) => [1 - 0.25 * blot(p), DUST, 0.25 + 0.4 * clamp((p[2] - 0.03) / 0.07, 0, 1) * blot(p)]);
    s.loft([[0.13, 0.0515, 0.0365, 0, 0.0515, 2.2], [0.16, 0.0505, 0.0345, 0, 0.0545, 2.2], [0.193, 0.036, 0.0265, 0, 0.0605], [0.207, 0.017, 0.015, 0, 0.066]], metal, 13);
  });
  s.loft([[-0.112, 0.045, 0.14, 0, 0.06, 2.6], [-0.106, 0.05, 0.147, 0, 0.06, 2.6], [-0.084, 0.0515, 0.149, 0, 0.06, 2.6], [-0.08, 0.048, 0.145, 0, 0.06, 2.6]], sole, 18, 0, (p) => [1, DUST, 0.3 + 0.3 * blot(p)]);
  if (Sculpt.rough || Sculpt.mid) return s;
  for (let i = 0; i < 4; i++) for (const e of [-1, 1]) s.bar([e * 0.019, 0.026 - i * 0.02, 0.05 + i * 0.018], [-e * 0.019, 0.012 - i * 0.02, 0.063 + i * 0.018], 0.0023, stuff('#80694a', FAB.corde), 0.0023, 5);
  return s;
}

// ------------------------------------------------------------ La tête

const mirror = (f: Field): Field => (x, y, z) => f(Math.abs(x), y, z);
/** Creuse `cut` dans `d`, avec un congé. */
const carve = (d: number, cut: number, k: number) => -melt(-d, cut, k);
/** Un visage d'homme : crâne, arcades, pommettes, nez cassé, mâchoire. `old` : les rides se creusent. */
function visage(old: number): Field {
  const [cranium, front, jaw, chin, cheek, hollow, brow] = [egg([0, 0.186, 0.002], [0.0745, 0.078, 0.095]), egg([0, 0.125, 0.034], [0.0615, 0.09, 0.066]), mirror(bone([0.049, 0.1, 0.008], [0.018, 0.052, 0.077], 0.0205, 0.0175)), egg([0, 0.05, 0.087], [0.021, 0.0155, 0.0165]), mirror(egg([0.043, 0.13, 0.068], [0.021, 0.0145, 0.021])), mirror(egg([0.056, 0.095, 0.075], [0.016, 0.02, 0.02])), mirror(bone([0.006, 0.1715, 0.0985], [0.045, 0.172, 0.0745], 0.0095, 0.0085))];
  const [bridge, tip, wing] = [bone([0.001, 0.165, 0.1025], [-0.001, 0.13, 0.1235], 0.0072, 0.0092), egg([-0.001, 0.1255, 0.1235], [0.0112, 0.0092, 0.0112]), mirror(egg([0.0112, 0.1215, 0.1115], [0.0072, 0.0068, 0.0092]))];
  const [mask, upper, lower, slit] = [egg([0, 0.093, 0.084], [0.031, 0.027, 0.0265]), mirror(bone([0, 0.0955, 0.1105], [0.021, 0.0925, 0.1], 0.0058, 0.0036)), mirror(bone([0, 0.0845, 0.108], [0.018, 0.0865, 0.1], 0.0066, 0.0038)), mirror(bone([0, 0.0902, 0.1205], [0.027, 0.0885, 0.104], 0.0036, 0.0026))];
  const [socket, lid, bag, fold] = [mirror(egg([0.0315, 0.1545, 0.1], [0.0175, 0.0125, 0.0155])), mirror(bone([0.019, 0.1605, 0.0915], [0.0445, 0.158, 0.082], 0.0042, 0.0038)), mirror(bone([0.02, 0.1475, 0.0905], [0.0435, 0.1485, 0.0815], 0.0036, 0.0032)), mirror(bone([0.0165, 0.121, 0.1155], [0.031, 0.088, 0.1], 0.0026, 0.0022))];
  const gullet = bone([0, 0.0, 0.004], [0, 0.09, 0.012], 0.053, 0.05);
  return (x, y, z) => {
    let d = melt(cranium(x, y, z), front(x, y, z), 0.03);
    d = melt(d, gullet(x, y, z), 0.02);
    d = melt(d, jaw(x, y, z), 0.016);
    d = melt(d, chin(x, y, z), 0.012);
    d = melt(d, cheek(x, y, z), 0.014);
    d = melt(d, mask(x, y, z), 0.014);
    d = carve(d, hollow(x, y, z), 0.012 + 0.008 * old);
    d = melt(d, brow(x, y, z), 0.01);
    d = carve(d, socket(x, y, z), 0.009);
    d = melt(d, lid(x, y, z), 0.0035);
    d = melt(d, bag(x, y, z), 0.004);
    d = melt(d, melt(bridge(x, y, z), tip(x, y, z), 0.008), 0.008);
    d = melt(d, wing(x, y, z), 0.005);
    d = melt(d, upper(x, y, z), 0.004);
    d = melt(d, lower(x, y, z), 0.004);
    d = carve(d, slit(x, y, z), 0.003);
    return carve(d, fold(x, y, z) + 0.0016 * (1 - old), 0.005);
  };
}
/** Une tête nue. Origine à la base du cou, visage vers +Z. `hat` : le dessus se tasse sous un couvre-chef ; `beard` : de 0 à 1. */
export function face(s: Sculpt, skin: Stuff, hair: Stuff, old: number, hat: boolean, beard = 0.5) {
  if (Sculpt.rough) {
    // De loin : un œuf, une barbe sombre, un nez, l'ombre des yeux.
    s.loft([[0.035, 0.034, 0.038, 0, 0.05], [0.075, 0.056, 0.074, 0, 0.032], [0.13, 0.069, 0.086, 0, 0.022], [0.165, 0.07, 0.084, 0, 0.018], [0.2, 0.071, 0.09, 0, 0.012], [0.24, 0.05, 0.066, 0, 0.008]], skin, 12, 0, (p) => (p[1] < 0.09 ? 0.45 : p[1] > 0.15 && p[1] < 0.18 ? 0.55 : 0.95));
    return s.box(0.024, 0.045, 0.034, skin, [0, 0.135, 0.11]);
  }
  const field = visage(old);
  const [R, S] = Sculpt.close ? [64, 72] : Sculpt.lean ? [24, 24] : Sculpt.mid ? [24, 26] : [36, 42];
  const mid: V3 = [0, 0.135, 0.02];
  const tuft = new THREE.Color(hair.c as string).multiplyScalar(0.8);
  const [hue, blood, soot] = [new THREE.Color('#241a14'), new THREE.Color('#6d3b2b'), new THREE.Color('#17120e')];
  const g = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
  const skull = function* () {
    const rows: V3[][] = [];
    for (let r = 0; r <= R; r++, yield) {
      // Plus de points entre la bouche et les sourcils, et devant.
      const t = r / R, tilt = Math.PI * (t + 0.085 * Math.sin(t * Math.PI * 2 + 0.25) * Math.sin(t * Math.PI));
      rows.push(Array.from({ length: S }, (_, i): V3 => {
        const u = (i / S) * 2 - 1, a = Math.PI * (u * 0.52 + 0.48 * u ** 3);
        const [dx, dy, dz] = [Math.sin(tilt) * Math.sin(a), -Math.cos(tilt), Math.sin(tilt) * Math.cos(a)];
        let far = 0.19;
        for (let k = 0; k < 26; k++) {
          const d = field(mid[0] + dx * far, mid[1] + dy * far, mid[2] + dz * far);
          far -= d * 0.8;
          if (Math.abs(d) < 5e-5) break;
        }
        const y = mid[1] + dy * far;
        const under = hat ? 1 - 0.14 * THREE.MathUtils.smoothstep(y, 0.195, 0.23) : 1;
        return [dx * far * under, y, mid[2] + dz * far * under];
      }));
    }
    return rows;
  };
  // Peu de points, de loin : la bouche s'étale, sinon elle tombe entre deux rangs et l'ombre du nez fait un sourire.
  const line = Sculpt.mid ? 0.0065 : 0.0035;
  s.grid(skull, skin, (p) => {
    const [x, y, z] = p, ax = Math.abs(x);
    const front = clamp((z - 0.02) / 0.05, 0, 1);
    const eye = g(y - 0.1545, 0.011) * g(ax - 0.0315, 0.018) * front, mouth = g(y - 0.09, line) * g(ax, 0.02) * front;
    const light = 1 - 0.5 * eye - 0.55 * mouth - 0.3 * g(y - 0.118, 0.005) * g(ax - 0.007, 0.008) * front - 0.25 * (y < 0.06 ? 1 : 0);
    const stubble = beard * clamp((0.118 - y) / 0.03, 0, 1) * (z > -0.02 ? 1 : 0.2) * (1 - 0.75 * g(y - 0.09, 0.009) * g(ax, 0.02));
    const tash = beard * g(y - 0.106, 0.008) * g(ax, Sculpt.mid ? 0.036 : 0.027) * front;
    const flush = 0.22 * (g(y - 0.128, 0.016) * g(ax, 0.02) + g(y - 0.128, 0.018) * g(ax - 0.045, 0.018)) * front + 0.3 * g(y - 0.09, 0.008) * g(ax, 0.018) * front;
    const smear = 0.55 * clamp(Math.sin(y * 71 + x * 53 + old * 5) * Math.sin(x * 83 - y * 31 + 1) * 1.6 - 0.35, 0, 1);
    const hairy = Math.max(stubble, tash, Sculpt.mid ? mouth * 0.9 : 0) * 0.85;
    // La tempe, les favoris et la nuque : des cheveux ras, collés de sueur, sous le bord du chapeau.
    const { smoothstep } = THREE.MathUtils, wisp = 0.012 * Math.sin(y * 420 + x * 160) * Math.sin(z * 310);
    const crop = hat ? Math.max(smoothstep(0.034 - z + wisp, -0.004, 0.006) * smoothstep(y + wisp, 0.098, 0.112), smoothstep(-0.02 - z + wisp, -0.004, 0.008) * smoothstep(y, 0.07, 0.085)) : 0;
    if (crop > 0.15) return [light * 0.85, tuft, crop * 0.94];
    // Ce que le soleil traverse un peu : le bout du nez et ses ailes, les lèvres. Sous la barbe, rien.
    const thin = 0.12 + 0.55 * g(y - 0.122, 0.013) * g(ax, 0.019) * clamp((z - 0.095) / 0.015, 0, 1) + 0.2 * g(y - 0.09, 0.008) * g(ax, 0.02) * front;
    return hairy > 0.12 ? [light, hue, hairy, thin * (1 - hairy)] : flush > 0.1 ? [light, blood, flush, thin] : [light, soot, Math.max(smear, 0.75 * eye), thin];
  });
  for (const e of [-1, 1]) {
    s.at([e * 0.0315, 0.1545, 0.0785], [0, e * 0.06, 0], () => {
      s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => s.loft([[-0.004, 0.0118, 0.0118], [0.004, 0.0112, 0.0112], [0.0085, 0.0082, 0.0082], [0.0112, 0.0038, 0.0038]], stuff('#7d7064', FAB.verre), 10, 0, () => 0.7));
      s.at([0, 0, 0.0104], [Math.PI / 2, 0, 0], () => s.turned([[0, 0.0052], [0.0014, 0.0046]], stuff('#1d130c', FAB.verre), 9));
    });
    // Sourcil, oreille.
    s.run([[e * 0.013, 0.1755, 0.1055], [e * 0.03, 0.1795, 0.0985], [e * 0.049, 0.1735, 0.0825]], 0.0046, hair, 6);
    s.at([e * 0.0735, 0.146, 0.004], [0.12, e * -0.45, e * -0.1], () => {
      s.loft([[-0.03, 0.003, 0.004, 0, 0.006], [-0.026, 0.0055, 0.0082, 0, 0.005], [-0.014, 0.0065, 0.0105, 0, 0.003], [0.004, 0.007, 0.0142], [0.018, 0.0075, 0.016, 0, -0.002], [0.027, 0.0066, 0.0128, 0, -0.0026], [0.032, 0.003, 0.006, 0, -0.003]], { ...skin, r: 0.9 }, Sculpt.close ? 14 : 8, 0, (p) => (Math.abs(p[2]) < 0.007 && p[1] > -0.01 ? 0.45 : 0.9));
    });
  }
  return s;
}
/** Le cou, avec ses tendons. */
export const nape = (s: Sculpt, skin: Stuff) => s.loft([[0.4, 0.066, 0.064, 0, -0.004], [0.45, 0.057, 0.06, 0, 0], [0.5, 0.053, 0.057, 0, 0.01], [0.56, 0.054, 0.058, 0, 0.018]], skin, 12, 0, (p) => 0.55 + 0.25 * Math.abs(Math.sin(Math.atan2(p[0], p[2]) * 2)));
