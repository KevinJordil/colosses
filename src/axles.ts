import * as THREE from 'three';
import { trunnion } from './fittings';
import { BRASS } from './machinery';
import { IRON, placed, riveted, type Batch, type V3 } from './parts';
import { BURNT, CASTING, CREAM, MINIUM, STEEL, TAR } from './relics';

// Ce qui tient une roue à la caisse. Deux montages, tous les deux pris sur de vraies machines :
// - la boîte d'essieu de wagon : elle monte et descend entre deux glissières boulonnées au longeron, sous un ressort ;
// - le pivot de train d'avion : une demi-fourche au bout d'un fût qui coulisse et tourne dans un fourreau, sous un ressort.

/** Une roue et sa place. En mètres ; les hauteurs se comptent depuis l'essieu au repos. */
export interface Berth {
  /** Côté de la caisse. */
  s: number;
  /** L'essieu au repos, dans le repère de la caisse. */
  at: V3;
  radius: number;
  /** Du milieu de la roue à ce qui en dépasse le plus, moyeu compris. */
  half: number;
  /** Module : la taille des fers. */
  q: number;
  /** Débattement, vers le haut et vers le bas. */
  bump: number;
  droop: number;
  steers: boolean;
  /** Longeron, et poteau qui porte le fourreau : distance au milieu. */
  girder: number;
  post: number;
  /** Hauteur du longeron, dans le repère de la caisse. */
  deck: number;
  /** Ce qui coulisse : du bas au haut. */
  low: number;
  high: number;
  /** Ce qui ne bouge pas : du bas au haut. */
  foot: number;
  perch: number;
  /** De la roue au plan du ressort, vers la caisse. */
  off: number;
}

export type Place = Pick<Berth, 's' | 'at' | 'radius' | 'half' | 'q' | 'bump' | 'droop' | 'steers' | 'girder' | 'post' | 'deck'>;

/** `floor` : le sol au repos, dans le repère de la caisse. */
export function berth(p: Place, floor: number): Berth {
  const { q, at, bump, droop } = p;
  if (p.steers) {
    const high = p.radius * 1.03 + 0.26 * q;
    const foot = high + bump + 0.2 * q;
    return { ...p, low: 0, high, foot, perch: foot + 0.42 * q, off: 0 };
  }
  // Les glissières ne raclent pas le sable quand la caisse s'écrase : une petite roue a sa boîte plus haut que son essieu.
  const foot = Math.max(-droop - 0.17 * q, floor + bump + 0.1 * q - at[1]);
  const low = foot + droop + 0.02 * q;
  const high = low + 0.36 * q;
  return { ...p, low, high, foot, perch: high + 0.05 * q + bump + 0.24 * q, off: p.half + 0.15 * q };
}

/** Longueur du ressort au repos. */
export const coilLength = ({ q, steers, high, foot, perch }: Berth) => (steers ? foot - high : perch - high - 0.05 * q);

/** Un ressort à boudin de cette longueur, posé sur 0. */
export function coil(b: Batch, { q, steers }: Berth, length: number) {
  const [r, wire, turns] = [(steers ? 0.165 : 0.1) * q, 0.034 * q, steers ? 5 : 4];
  const n = turns * 10;
  const tall = length - 2 * wire;
  b.tube(Array.from({ length: n + 1 }, (_, i): V3 => [Math.cos((i / 10) * Math.PI * 2) * r, wire + (tall * i) / n, Math.sin((i / 10) * Math.PI * 2) * r]), [wire], CREAM, n, 6);
}

/** Ce qui monte et descend avec la roue, sans tourner avec elle. L'essieu est en [0, radius, 0]. */
export function carrier(b: Batch, g: Berth) {
  const { s, q, radius: r, half, low, high, off } = g;
  const shaft = Math.min(r * 0.085, 0.085 * q);
  if (g.steers) {
    const x = s * (half + 0.09 * q);
    const crown = r + high - 0.08 * q;
    // Une seule jambe, dehors : on voit ce qui tient la roue.
    b.cyl(shaft * 1.3, shaft * 1.3, half + 0.5 * half, STEEL, [s * half * 0.35, r, 0], 'x', 12);
    b.box(0.12 * q, crown - r, 0.27 * q, riveted(MINIUM, -0.13 * q), [x, (crown + r) / 2, 0]);
    b.cyl(0.21 * q, 0.21 * q, 0.15 * q, CASTING, [x, r, 0], 'x', 18);
    b.ghost(() => b.cyl(0.1 * q, 0.13 * q, 0.12 * q, BRASS, [x + s * 0.12 * q, r, 0], [0, 0, (-s * Math.PI) / 2], 12));
    b.at(placed([x + s * 0.075 * q, r, 0], [0, 0, (-s * Math.PI) / 2]), () => b.trim((kit) => trunnion(kit, 0.2 * q)));
    b.box(half + 0.35 * q, 0.16 * q, 0.3 * q, riveted(CASTING, -0.12 * q), [s * (half + 0.15 * q - (half + 0.35 * q) / 2), crown, 0]);
    b.box(0.2 * q, 0.1 * q, 0.14 * q, CASTING, [x - s * 0.1 * q, crown - 0.1 * q, 0], [0, 0, s * 0.6]);
    // Le fût : rond, avec trois clavettes qui l'empêchent de tourner sans la barre.
    const top = r + g.perch + 0.27 * q + g.droop;
    const long = top - crown;
    b.cyl(0.09 * q, 0.09 * q, long, STEEL, [0, crown + long / 2, 0], 'y', 16);
    for (let i = 0; i < 3; i++) b.box(0.03 * q, long * 0.98, 0.03 * q, BURNT, [Math.sin(i * 2.094) * 0.09 * q, crown + long / 2, Math.cos(i * 2.094) * 0.09 * q], [0, i * 2.094, 0]);
    b.cyl(0.13 * q, 0.15 * q, 0.1 * q, CASTING, [0, top + 0.05 * q, 0], 'y', 6);
    b.cyl(0.21 * q, 0.21 * q, 0.04 * q, IRON, [0, r + high - 0.02 * q, 0], 'y', 18);
    return;
  }
  const x = -s * off;
  b.cyl(shaft, shaft, off + 0.09 * q, STEEL, [(x - s * 0.09 * q) / 2, r, 0], 'x', 12);
  b.cyl(0.145 * q, 0.145 * q, 0.17 * q, CASTING, [x, r, 0], 'x', 16);
  if (low > 0) b.box(0.16 * q, low, 0.22 * q, CASTING, [x, r + low / 2, 0]);
  b.box(0.17 * q, high - low, 0.29 * q, STEEL, [x, r + (high + low) / 2, 0]);
  b.cyl(0.145 * q, 0.145 * q, 0.05 * q, IRON, [x, r + high + 0.025 * q, 0], 'y', 16);
}

/** Ce que la caisse tient : deux glissières et leur chapeau, ou un poteau et son fourreau. Dans le repère de la caisse. */
export function housing(b: Batch, g: Berth) {
  const { s, at: [x, y, z], q, girder, deck } = g;
  if (g.steers) {
    const [post, low, high] = [s * g.post, y + g.foot, y + g.perch];
    // Une traverse passe sous la coque et porte un poteau à chaque bout.
    b.box(g.post + 0.07 * q, 0.28 * q, 0.24 * q, riveted(CASTING, -0.14 * q), [(s * (g.post + 0.07 * q)) / 2, deck, z]);
    const top = high + 0.25 * q;
    b.box(0.14 * q, top - deck + 0.14 * q, 0.22 * q, riveted(TAR, -0.13 * q), [post, (top + deck) / 2 - 0.07 * q, z]);
    b.beam([post, deck + 0.5 * q, z], [post - s * 0.4 * q, deck, z], 0.1 * q, IRON);
    // Deux bras, une âme entre eux, et le fourreau au bout.
    const [from, to] = [post, x - s * 0.15 * q];
    const [mid, long] = [(from + to) / 2, Math.abs(to - from)];
    for (const h of [low + 0.09 * q, high - 0.09 * q]) b.box(long, 0.1 * q, 0.22 * q, CASTING, [mid, h, z]);
    b.box(long, high - low - 0.2 * q, 0.06 * q, riveted(TAR, -0.1 * q), [mid, (low + high) / 2, z]);
    b.cyl(0.17 * q, 0.17 * q, high - low, riveted(MINIUM, -0.12 * q), [x, (low + high) / 2, z], 'y', 20);
    for (const h of [low + 0.04 * q, high - 0.04 * q]) b.cyl(0.215 * q, 0.215 * q, 0.08 * q, CASTING, [x, h, z], 'y', 20);
    // Le bras court qui tient le vérin de direction.
    b.box(0.13 * q, 0.22 * q, 0.42 * q, CASTING, [post, high + 0.13 * q, z - 0.27 * q]);
    return;
  }
  const [px, foot, perch] = [x - s * g.off, y + g.foot, y + g.perch];
  // Deux montants, et des lèvres qui empêchent la boîte de sortir.
  const [lo, hi] = [Math.min(foot, deck - 0.1 * q), Math.max(perch, deck + 0.12 * q)];
  for (const k of [-1, 1]) {
    b.box(0.25 * q, hi - lo, 0.09 * q, riveted(TAR, -0.11 * q), [px, (hi + lo) / 2, z + k * 0.21 * q]);
    for (const e of [-1, 1]) b.box(0.035 * q, hi - lo, 0.15 * q, IRON, [px + e * 0.123 * q, (hi + lo) / 2, z + k * 0.18 * q]);
    // Boulonnés au longeron, avec une jambe de force.
    const [near, far] = [s * girder, px - s * 0.12 * q];
    if (s * (far - near) > 0.02 * q) {
      b.box(Math.abs(far - near), 0.22 * q, 0.1 * q, CASTING, [(near + far) / 2, deck, z + k * 0.21 * q]);
      if (hi - deck > 0.45 * q && Math.abs(far - near) < 0.8 * q) b.beam([near, deck, z + k * 0.21 * q], [far, hi - 0.12 * q, z + k * 0.21 * q], 0.08 * q, IRON);
    }
    b.cyl(0.05 * q, 0.05 * q, 0.07 * q, CASTING, [px, hi + 0.13 * q, z + k * 0.21 * q], 'y', 6);
  }
  b.box(0.3 * q, 0.1 * q, 0.54 * q, CASTING, [px, hi + 0.05 * q, z]);
  if (hi > perch + 0.01 * q) b.box(0.2 * q, hi - perch, 0.3 * q, CASTING, [px, (hi + perch) / 2, z]);
  // Une barre ferme les glissières par le bas quand rien n'y passe.
  if (g.low < 0) b.box(0.25 * q, 0.06 * q, 0.5 * q, CASTING, [px, lo - 0.03 * q, z]);
}

/** Écart entre l'axe du fût et la goupille du vérin de direction. */
export const HELM = 0.26;
/** La barre : un collier claveté sur le fût, et le bras que pousse le vérin, vers l'arrière. Posée sur le fourreau. */
export function helm(b: Batch, q: number) {
  b.cyl(0.17 * q, 0.17 * q, 0.2 * q, CASTING, [0, 0.13 * q, 0], 'y', 16);
  b.cyl(0.176 * q, 0.176 * q, 0.03 * q, BRASS, [0, 0.13 * q, 0], 'y', 16);
  b.box(0.16 * q, 0.18 * q, 0.12 * q, CASTING, [0, 0.13 * q, -0.12 * q]);
}

/** Un longeron et ce qui le relie à l'autre : l'échelle où tout le train est boulonné. */
export function ladder(b: Batch, girder: number, y: number, from: number, to: number, rungs: number[], q: number) {
  const [mid, long] = [(from + to) / 2, to - from];
  for (const s of [-1, 1]) {
    b.box(0.1 * q, 0.26 * q, long, riveted(TAR, -0.13 * q), [s * girder, y, mid]);
    for (const k of [-1, 1]) b.box(0.2 * q, 0.05 * q, long, CASTING, [s * girder, y + k * 0.15 * q, mid]);
  }
  for (const z of rungs) b.box(girder * 2, 0.18 * q, 0.13 * q, CASTING, [0, y, z]);
}

/** Une roue ne descend ni ne monte plus loin que ses butées. */
export const travel = (g: Berth, up: number) => THREE.MathUtils.clamp(up, -g.droop, g.bump);
