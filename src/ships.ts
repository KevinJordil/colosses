import * as THREE from 'three';
import { SHIPS, type Ship } from './areas';
import { BLACK, GLYPHS, REBAR, STEEL, tile, WOOD } from './buildings/bits';
import { Mason, place } from './buildings/mason';
import { FINISH, matter, stuff, type Matter, type Stuff } from './buildings/matter';
import { loam } from './buildings/skirt';
import { OVERLAY, WIND } from './materials';
import { noise } from './noise';
import type { V3 } from './parts';
import { pick, seeded, wobble } from './random';
import { heightAt } from './relief';
import type { Obstacle } from './terrain';

/**
 * Les cargos échoués du Port à sec : la mer est partie, ils sont restés. On les voit de loin, on roule entre eux, on ne les renverse pas.
 * Dessinés dans la matière des bâtiments, avec une finition à eux, « coque » : bordé creusé entre les membrures, coulures, flottaison.
 */
const HULLS = ['#4d6068', '#4d6068', '#4c5444', '#6b5a44'];
const NAMES = ['FORTUNA', 'FORTUNA', 'ASTORIA', 'DORIS'];
const HOUSE = stuff('acier', '#8d8572', 0.36);
const DECK = stuff('acier', '#5a4034', 0.8);
const FRAME = stuff('acier', '#4a352a', 0.95);
/** L'intérieur des cales : minium et rouille. */
const HOLD = stuff('acier', '#5e4438', 0.72);
const DARK = stuff('acier', '#241d19', 0.9);
const BUFF = stuff('acier', '#8f7440', 0.7);
const BOXES: Stuff[] = [stuff('tole', '#7c4a34', 0.7), stuff('tole', '#55645d', 0.7), stuff('tole', '#8a7244', 0.72), stuff('tole', '#4b5963', 0.7)];
/** Au-delà, on ne dessine plus que la coque, les ponts et le château. */
const FINE = 210;

const smooth = (v: number, a: number, b: number) => THREE.MathUtils.smoothstep(v, a, b);

/** Demi-largeur et hauteur du pont, de la poupe (0) à l'étrave (1). */
const breadth = (t: number, w: number) => (w / 2) * (0.72 + 0.28 * smooth(t, 0, 0.14)) * (1 - 0.97 * Math.max(0, (t - 0.7) / 0.3) ** 1.9);
const sheer = (t: number, h: number) => h * (1 + 0.16 * smooth(t, 0.74, 1) + 0.05 * (1 - smooth(t, 0, 0.2)));

/** Un point de la coque : `u` de -1 (plat-bord bâbord) à 1 (tribord), 0 à la quille. */
function skin(ship: Ship, t: number, u: number): V3 {
  const { long, wide, tall } = ship;
  const a = Math.abs(u);
  // À l'étrave, le bas rentre plus que le haut.
  const pinch = 1 - 0.75 * smooth(t, 0.66, 0.97) * (1 - smooth(a, 0.3, 1));
  const w = breadth(t, wide) * pinch;
  const x = w * Math.min(1, a / 0.34) ** 0.75;
  const y = sheer(t, tall) * (a < 0.26 ? 0 : ((a - 0.26) / 0.74) ** 1.12);
  const rake = 0.07 * long * smooth(t, 0.86, 1) * (y / tall) - 0.03 * long * (1 - smooth(t, 0, 0.1)) * (1 - y / tall) * -1;
  return [Math.sign(u) * x, y, (t - 0.5) * long + rake];
}

/** Le point de la coque à cette hauteur, vu de ce bord. `off` : de combien on s'en écarte. */
function onHull(ship: Ship, t: number, y: number, s: number, off = 0): V3 {
  const u = 0.26 + 0.74 * Math.min(1, Math.max(0, y / sheer(t, ship.tall))) ** (1 / 1.12);
  const p = skin(ship, t, s * u);
  return [p[0] + s * off, p[1], p[2]];
}

/** Un repère couché sur la coque : x vers la droite de qui la regarde, y vers le haut, z vers lui. */
function facing(ship: Ship, t: number, y: number, s: number) {
  const o = new THREE.Vector3(...onHull(ship, t, y, s));
  const right = new THREE.Vector3(...onHull(ship, t + 0.01, y, s)).sub(o).multiplyScalar(-s).normalize();
  const up = new THREE.Vector3(...onHull(ship, t, y + 0.6, s)).sub(o).normalize();
  const out = new THREE.Vector3().crossVectors(right, up).normalize();
  return new THREE.Matrix4().makeBasis(right, new THREE.Vector3().crossVectors(out, right), out).setPosition(o);
}

/** Le bord d'une cassure : à cette hauteur (`u`), combien de mètres de tôle ont été arrachés. De longues langues, puis des dents. */
const torn = (u: number, seed: number) => 1.5 + 9 * noise(u * 3.1 + seed * 5.7, seed * 1.9) ** 1.4 + 2.6 * noise(u * 11 + seed, seed * 3.3) + 1.1 * noise(u * 37, seed);

/** Une moitié ou un cargo entier, de `from` à `to`. */
function hull(b: Mason, ship: Ship, nth: number, from: number, to: number) {
  const { rng } = b;
  const { long, wide, tall } = ship;
  const [cut, burst] = [from > 0, to < 1];
  const step = long > 80 ? 1.3 : 0.9;
  const cols = Math.round(((to - from) * long) / step);
  const heights = [0.02, 0.12, 0.2, 0.26, 0.33, 0.4, 0.47, 0.54, 0.61, 0.68, 0.75, 0.81, 0.87, 0.93, 1];
  const paint = stuff('coque', HULLS[nth], 0.5);
  /** Des tôles que les ferrailleurs ont découpées : on voit les couples au travers. */
  const holes = long > 80 ? [0, 1, 2].map(() => ({ s: rng() < 0.5 ? -1 : 1, i: Math.floor((cut ? 0.32 + rng() * 0.12 : 0.2 + rng() * 0.38) * cols), j: 5 + Math.floor(rng() * 5), w: 3 + Math.floor(rng() * 3), h: 2 + Math.floor(rng() * 2) })) : [];
  for (const s of [-1, 1]) {
    const edge = heights.map((u) => torn(u + (s > 0 ? 0 : 7), nth + 1));
    const at = (j: number, i: number) => {
      const t = from + ((to - from) * i) / cols;
      const d = t * long;
      let rip = -Infinity;
      if (burst) rip = Math.max(rip, d - (to * long - edge[j]));
      if (cut) rip = Math.max(rip, from * long + edge[j] - d);
      return { t, d, rip };
    };
    const grid = heights.map((u, j) => Array.from({ length: cols + 1 }, (_, i): V3 => {
      const { d, rip } = at(j, i);
      // Au-delà de la déchirure, tout se replie sur le bord : la grille garde ses colonnes.
      const real = (d + (rip > 0 ? (burst && d > ((from + to) / 2) * long ? -rip : rip) : 0)) / long;
      const p = skin(ship, real, s * u);
      if (j > 2 && j < heights.length - 1) {
        // Le vent, le sable et trente étés : la tôle creuse entre les couples, et chaque panneau à sa façon.
        const hollow = (1 - THREE.MathUtils.smoothstep(d / long, 0.76, 0.84)) * ((i % 2 ? 1 : 0) * (0.07 + 0.2 * noise(d * 0.13 + s * 9, u * 7)) + 0.6 * Math.max(0, noise(d * 0.045 + nth * 3, u * 3.1 + s) - 0.5));
        p[0] -= s * Math.min(hollow, Math.abs(p[0]) * 0.3);
      }
      // Découpée au chalumeau, à main levée : le bord du trou n'est jamais droit, et la tôle s'y gondole.
      if (holes.some((h) => h.s === s && i >= h.i && i <= h.i + h.w && j >= h.j && j <= h.j + h.h)) {
        p[2] += (noise(i * 1.7 + j * 5.3, nth) - 0.5) * 1.1;
        p[1] += (noise(i * 2.9 + 40, j * 3.1) - 0.5) * 0.9;
        p[0] += s * (noise(i * 2.3, j * 1.9 + 20) - 0.4) * 0.5;
      }
      // Près de la cassure, elle s'ouvre comme une boîte.
      const near = Math.max(0, 1 + Math.min(0, rip) / 3.4);
      p[0] += s * near ** 2 * (noise(u * 9 + s * 3, nth * 2.1) - 0.35) * 2.6;
      return p;
    }));
    const inHole = (j: number, i: number) => holes.some((h) => h.s === s && i >= h.i && i < h.i + h.w && j >= h.j && j < h.j + h.h);
    const order = s > 0 ? [...grid].reverse() : grid;
    const J = (j: number) => (s > 0 ? heights.length - 1 - j : j);
    b.plating(order, (j, i) => {
      const { d } = at(J(j), i);
      return [d, grid[J(j)][i][1]];
    }, (_, i) => [long, sheer(at(0, i).t, tall)], paint, FRAME, (j, i) => {
      const k = s > 0 ? J(j) - 1 : j;
      return !inHole(k, i) && !(at(k, i).rip > 0 && at(k + 1, i).rip > 0 && at(k, i + 1).rip > 0 && at(k + 1, i + 1).rip > 0);
    });
  }
  if (!cut) {
    // Le tableau arrière ferme la coque.
    const across = 8;
    const grid = heights.map((u) => Array.from({ length: across + 1 }, (_, i): V3 => {
      const k = 1 - (2 * i) / across;
      const p = skin(ship, 0, u);
      return [p[0] * k, p[1], p[2] - 0.5 * (1 - k * k) * (p[1] / tall)];
    }));
    b.plating(grid, (j, i) => [i * 2 + 1, grid[j][i][1]], () => [long, sheer(0, tall)], paint, FRAME, () => true);
  }
  // Pavois à l'avant et à l'arrière, ponts, couples.
  const w = (t: number) => breadth(t, wide);
  const z = (t: number) => (t - 0.5) * long;
  const bays = Math.round(((to - from) * long) / 5.2);
  const bare = 9 / long;
  for (let i = 0; i < bays; i++) {
    const [t0, t1] = [from + ((to - from) * i) / bays, from + ((to - from) * (i + 1)) / bays];
    if ((cut && t0 < from + bare * 0.7) || (burst && t1 > to - bare * 0.7) || w(t1) < 0.6) continue;
    const y = (t: number) => sheer(t, tall) - 1.0;
    b.quad([-w(t0), y(t0), z(t0)], [w(t0), y(t0), z(t0)], [w(t1), y(t1), z(t1)], [-w(t1), y(t1), z(t1)], DECK, true);
  }
  for (const [open, end, way] of [[cut, from, 1], [burst, to, -1]] as const) if (open) wound(b, ship, end, way);
  for (const h of holes) {
    const t = from + ((to - from) * (h.i + h.w / 2)) / cols;
    for (let k = -1; k <= h.w; k++) couple(b, ship, from + ((to - from) * (h.i + k + 0.5)) / cols, h.s, heights[h.j] - 0.03, Math.min(1, heights[Math.min(heights.length - 1, h.j + h.h)] + 0.03), 0, 0.62);
    b.box(Math.max(1, w(t) * 1.1), tall * 0.75, h.w * step + 4, BLACK, [-h.s * w(t) * 0.3, tall * 0.5, z(t)], undefined, 'yY');
  }
}

/** Un couple : la côte du navire, en cornière, qui suit la coque par dedans. */
function couple(b: Mason, ship: Ship, t: number, s: number, low: number, high: number, bent = 0, inset = 0.28) {
  let last: V3 | null = null;
  for (let k = 0; k <= 5; k++) {
    const u = low + ((high - low) * k) / 5;
    const p = skin(ship, t, s * u);
    const q: V3 = [p[0] - s * inset + s * bent * u * u, p[1], p[2] + bent * 0.6 * u];
    if (last) b.beam(last, q, 0.12, FRAME, 4, 0.34);
    last = q;
  }
}

/** Ce qu'une cassure montre : couples nus, deux ponts pliés, une cloison percée, des tuyaux et des câbles. */
function wound(b: Mason, ship: Ship, end: number, way: number) {
  const { rng } = b;
  const { long, wide, tall } = ship;
  const t = (m: number) => end + (way * m) / long;
  const z = (m: number) => (t(m) - 0.5) * long;
  const half = breadth(t(10), wide);
  for (let m = 0.8; m < 16; m += 1.74) for (const s of [-1, 1]) if (m > 4 || rng() < 0.7) couple(b, ship, t(m), s, 0.1, m < 4 ? 0.36 + rng() * 0.34 : m < 7 ? 0.7 + rng() * 0.3 : 1, m < 7 ? wobble(rng) * 2.6 : 0);
  // La cloison étanche d'un vraquier est pliée en accordéon ; une porte y bâille, une tôle est partie.
  const folds = Math.round((half * 1.94) / 0.95);
  const gone = Math.floor(folds * (0.2 + rng() * 0.5));
  for (let i = 0; i < folds; i++) {
    const x = ((i + 0.5) / folds - 0.5) * half * 1.94;
    const deep = (i % 2 ? 0.55 : 0) * way;
    const [low, high] = i === gone || i === gone + 1 ? [tall * 0.45, tall * 0.94] : [0.2, tall * (rng() < 0.1 ? 0.7 : 0.94)];
    b.box((half * 1.94) / folds + 0.03, high - low, 0.08, HOLD, [x, (low + high) / 2, z(16) + deep], undefined, 'yY');
    b.box(0.08, high - low, 0.6, HOLD, [x + half * 0.97 / folds, (low + high) / 2, z(16) + way * 0.27], undefined, 'yY');
  }
  b.box(half * 1.9, tall * 0.9, 0.4, BLACK, [0, tall * 0.47, z(16) + way * 2.6]);
  for (const [n, level] of [[0, 0.44], [1, 0.72], [2, 0.94]] as const) {
    const y = tall * level;
    const cols = 11;
    const reach = Array.from({ length: cols + 1 }, (_, i) => 1 + 8 * noise(i * 0.55 + n * 7, end * 9) + rng() * 1.6);
    const droop = 0.4 + rng() * 1.4;
    // Un pan entier a lâché et pend jusqu'au pont d'en dessous.
    const fell = n && rng() < 0.8 ? Math.floor(rng() * (cols - 4)) : -9;
    const low = (i: number, m: number) => y - droop * Math.max(0, (9 - m) / 9) ** 2 - (i >= fell && i <= fell + 3 ? tall * 0.24 * THREE.MathUtils.smoothstep(12 - m, 0, 8) ** 1.5 : 0);
    const at = (i: number, j: number): V3 => {
      const m = 16 - ((16 - reach[i]) * j) / 6;
      return [(i / cols - 0.5) * 2 * (breadth(t(m), wide) - 0.3), low(i, m), z(m)];
    };
    const over = [0, 1, 2, 3, 4, 5, 6].map((j) => Array.from({ length: cols + 1 }, (_, i) => at(i, j)));
    b.skin(over, n === 2 ? DECK : HOLD, true);
    // Barrots dessous, et la tranche déchirée : une bande de tôle, des fers qui en sortent.
    for (let i = 0; i <= cols; i++) for (let j = 0; j < 6; j++) {
      const [p, q] = [at(i, j), at(i, j + 1)];
      if (i % 2 === 0) b.beam([p[0], p[1] - 0.24, p[2]], [q[0], q[1] - 0.24, q[2]], 0.09, FRAME, 4, 0.42);
    }
    for (let i = 0; i < cols; i++) {
      const [p, q] = [at(i, 6), at(i + 1, 6)];
      b.beam([p[0], p[1] - 0.2, p[2] + way * 0.15], [q[0], q[1] - 0.2, q[2] + way * 0.15], 0.07, FRAME, 4, 0.36);
      if (rng() < 0.5) b.bar(p, [wobble(rng) * 0.5, -0.25, -way], 0.7 + rng() * 1.7, REBAR, 0.035);
      // Câbles et tuyaux arrachés, accrochés à la tranche.
      if (rng() < 0.28) b.bar([p[0], p[1] - 0.3, p[2]], [wobble(rng) * 0.15, -1, -way * 0.12], 2 + rng() * 3.5, BLACK, 0.045);
    }
  }
  for (let i = 0; i < 6; i++) {
    const [x, y] = [wobble(rng) * half * 0.8, tall * (0.3 + rng() * 0.55)];
    b.tube(0.14, 0.14, 7 + rng() * 5, i % 2 ? STEEL : BUFF, [x, y, z(10 - rng() * 3)], [Math.PI / 2 + wobble(rng) * 0.12, 0, 0], 7, true);
  }
  for (const s of [-1, 1]) {
    // Une échelle de cale.
    const x = s * half * 0.45;
    for (const o of [-0.22, 0.22]) b.beam([x + o, 0.5, z(15.5)], [x + o, tall * 0.7, z(15.5)], 0.05, STEEL, 4);
    for (let y = 0.8; y < tall * 0.7; y += 0.36) b.beam([x - 0.22, y, z(15.5)], [x + 0.22, y, z(15.5)], 0.035, STEEL, 3);
  }
}

/** Un garde-corps le long d'une ligne : montants, trois lisses ; par endroits il penche, il manque, il pend. */
function rail(b: Mason, points: V3[], out: [number, number]) {
  const { rng } = b;
  let lean = 0;
  const tops: (V3 | null)[] = points.map((p) => {
    lean = lean * 0.6 + wobble(rng) * (rng() < 0.16 ? 1.3 : 0.12);
    return rng() < 0.13 ? null : [p[0] + out[0] * lean, p[1] + 1.05 - Math.abs(lean) * 0.35, p[2] + out[1] * lean];
  });
  points.forEach((p, i) => {
    const top = tops[i];
    if (!top) return;
    b.beam(p, top, 0.06, HOUSE, 4);
    const [next, foot] = [tops[i + 1], points[i + 1]];
    if (!next || rng() < 0.08) return;
    for (const k of [0.34, 0.67, 1]) if (rng() < 0.93) b.beam([p[0] + (top[0] - p[0]) * k, p[1] + (top[1] - p[1]) * k, p[2] + (top[2] - p[2]) * k], [foot[0] + (next[0] - foot[0]) * k, foot[1] + (next[1] - foot[1]) * k, foot[2] + (next[2] - foot[2]) * k], k === 1 ? 0.055 : 0.035, HOUSE, 3);
  });
}

/** Un hublot : bague de laiton terni, verre noir ou crevé. */
function port(b: Mason, x: number, y: number, r = 0.24) {
  b.at(place(x, y, 0, 0, Math.PI / 2), () => {
    b.tube(r + 0.07, r + 0.05, 0.1, FRAME, [0, 0.04, 0], undefined, 12, false);
    b.tube(r, r, 0.03, BLACK, [0, 0.05, 0], undefined, 12, true);
  });
}

/** Une manche à air : le fût, puis le pavillon tourné vers `yaw`. */
function cowl(b: Mason, at: V3, r: number, h: number, yaw: number) {
  b.at(place(at[0], at[1], at[2], yaw, wobble(b.rng) * 0.06), () => {
    b.tube(r * 1.3, r, h, HOUSE, [0, h / 2, 0], undefined, 12, false);
    // Le coude, en trois viroles, et sa bouche noire.
    let [y, z] = [h, 0];
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.5) * 0.37;
      const [dy, dz] = [Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75];
      b.tube(r * (1 + i * 0.16), r * (1.16 + i * 0.16), r * 0.86, HOUSE, [0, y + dy / 2, z + dz / 2], [a, 0, 0], 12, false, [0, Math.PI * 2], true);
      y += dy;
      z += dz;
    }
    b.tube(r * 1.25, r * 1.25, 0.04, BLACK, [0, y - r * 0.3, z - r * 0.2], [1.45, 0, 0], 12, true);
  });
}

/** Une échelle de coupée, raide, entre deux ponts : limons, marches, main courante. */
function steps(b: Mason, a: V3, c: V3, wide = 0.7) {
  const n = Math.round((c[1] - a[1]) / 0.27);
  for (const s of [-1, 1]) {
    b.beam([a[0] + s * wide / 2, a[1], a[2]], [c[0] + s * wide / 2, c[1], c[2]], 0.06, STEEL, 4, 0.2);
    b.beam([a[0] + s * wide / 2, a[1] + 0.95, a[2]], [c[0] + s * wide / 2, c[1] + 0.95, c[2]], 0.04, HOUSE, 3);
  }
  for (let i = 1; i < n; i++) if (b.rng() < 0.9) b.box(wide, 0.03, 0.22, STEEL, [a[0] + ((c[0] - a[0]) * i) / n, a[1] + ((c[1] - a[1]) * i) / n, a[2] + ((c[2] - a[2]) * i) / n]);
}

/** Le château arrière : des étages de tôle, une passerelle aux vitres crevées, cheminée, mâts, bossoirs. */
function castle(b: Mason, ship: Ship) {
  const { rng } = b;
  const { long, wide, tall } = ship;
  const big = long > 80;
  const z = (0.13 - 0.5) * long;
  const [w, d] = [wide * 0.8, long * 0.13];
  const base = tall * 1.02 - 1;
  const floors = big ? 4 : 2;
  const step = tall * 0.21 + (big ? 0.25 : 0.5);
  const top = base + step * floors;
  for (let f = 0; f < floors; f++) {
    const [fw, fd] = [w * (1 - f * 0.06), d * (1 - f * 0.12)];
    const y = base + step * f;
    const last = f === floors - 1;
    for (const [yaw, width, reach] of [[0, fw, fd / 2], [Math.PI, fw, fd / 2], [Math.PI / 2, fd, fw / 2], [-Math.PI / 2, fd, fw / 2]] as const) {
      const front = yaw === 0;
      const side = Math.abs(yaw) < 2 && !front;
      b.at(place(Math.sin(yaw) * reach, y, z + Math.cos(yaw) * reach, yaw), () => b.at(place(-width / 2, 0, 0), () => {
        const holes: [number, number, number, number][] = [];
        if (last && (front || side)) {
          // La passerelle : une rangée de vitres, d'un bord à l'autre.
          const n = Math.max(2, Math.floor((width - 0.5) / 1.35));
          for (let i = 0; i < n; i++) holes.push([(width - n * 1.35) / 2 + i * 1.35 + 0.12, step * 0.42, 1.11, step * 0.36]);
        } else {
          const n = Math.floor(width / 2.7);
          const door = side || !front ? Math.floor(rng() * n) : -1;
          for (let i = 0; i < n; i++) {
            const x = (width - n * 2.7) / 2 + i * 2.7;
            if (i === door) holes.push([x + 0.9, 0.18, 0.85, Math.min(2, step - 0.6)]);
            else if (f > 0 && rng() < 0.55) holes.push([x + 0.85, step * 0.42, 1, step * 0.27]);
            else if (rng() < 0.85) port(b, x + 1.35, step * 0.56);
          }
        }
        b.wall(width, step, 0.12, holes, HOUSE);
        for (const [hx, hy, hw, hh] of holes) {
          if (hy < 0.3) {
            // Une porte de fer restée ouverte, ou tombée.
            if (rng() < 0.75) b.at(place(hx, hy, 0.08, -0.5 - rng() * 1.4), () => {
              b.box(hw, hh, 0.05, HOUSE, [hw / 2, hh / 2, 0]);
              for (const k of [0.25, 0.75]) b.box(0.16, 0.05, 0.06, STEEL, [hw * 0.85, hh * k, 0.04]);
            });
            continue;
          }
          for (const s of [0, 1]) b.box(hw + 0.12, 0.06, 0.18, STEEL, [hx + hw / 2, hy + s * hh, 0]);
          if (rng() < 0.62) tile(b, hx, hy, hw, hh, rng() < 0.3 ? 0 : 0.4 + rng() * 0.6);
          // Le jour ne traverse pas : derrière, c'est la timonerie, noire.
          b.quad([hx - 0.1, hy - 0.1, -0.9], [hx + hw + 0.1, hy - 0.1, -0.9], [hx + hw + 0.1, hy + hh + 0.1, -0.9], [hx - 0.1, hy + hh + 0.1, -0.9], BLACK);
        }
      }));
    }
    // Le pont du dessus déborde en coursive, avec son garde-corps.
    const [bw, bd] = [fw + (last ? 0.6 : 2.2), fd + (last ? 1 : 2.4)];
    b.box(bw, 0.16, bd, DECK, [0, y + step, z]);
    if (big || last) {
      const loop: [number, number, number, number, number, number][] = [[-bw / 2, bd / 2, bw / 2, bd / 2, 0, 1], [bw / 2, bd / 2, bw / 2, -bd / 2, 1, 0], [-bw / 2, bd / 2, -bw / 2, -bd / 2, -1, 0], [-bw / 2, -bd / 2, bw / 2, -bd / 2, 0, -1]];
      for (const [x0, z0, x1, z1, ox, oz] of loop) {
        const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.6));
        rail(b, Array.from({ length: n + 1 }, (_, i): V3 => [(x0 + ((x1 - x0) * i) / n) * 0.985, y + step + 0.08, z + (z0 + ((z1 - z0) * i) / n) * 0.985]), [ox, oz]);
      }
    }
    if (f < floors - 1 && big) {
      const s = f % 2 ? 1 : -1;
      steps(b, [s * (fw / 2 + 0.6), y + 0.1, z + s * fd * 0.3], [s * (fw / 2 + 0.6), y + step, z + s * (fd * 0.3 - 2.4)]);
      for (const x of [-1, 1]) for (const k of [-0.4, 0.4]) b.beam([x * (bw / 2 - 0.1), y, z + k * bd], [x * (bw / 2 - 0.1), y + step, z + k * bd], 0.1, HOUSE);
    }
  }
  if (big) {
    // Les ailerons de passerelle, d'un bord à l'autre du navire.
    for (const s of [-1, 1]) {
      const [x0, x1] = [w * 0.41, wide * 0.52];
      const y = top - step;
      b.box(x1 - x0, 0.14, 2.6, DECK, [(s * (x0 + x1)) / 2, y + 0.02, z + d * 0.18]);
      b.box(x1 - x0, 1.05, 0.06, HOUSE, [(s * (x0 + x1)) / 2, y + 0.55, z + d * 0.18 + 1.28], [0, 0, 0]);
      b.box(0.06, 1.05, 2.6, HOUSE, [s * x1, y + 0.55, z + d * 0.18], [0, 0, s * wobble(rng) * 0.2]);
      b.beam([s * x0, y - step * 0.8, z + d * 0.18], [s * x1 * 0.96, y, z + d * 0.18], 0.12, HOUSE);
    }
    // Bossoirs : un canot pend encore par l'arrière.
    for (const s of [-1, 1]) {
      const x = s * (w / 2 + 1.7);
      const y = base + step * 2;
      for (const k of [-2.2, 2.2]) {
        b.beam([x - s * 0.8, y, z + k], [x - s * 0.6, y + 2, z + k], 0.16, HOUSE);
        b.beam([x - s * 0.6, y + 2, z + k], [x + s * 0.5, y + 2.7, z + k], 0.15, HOUSE);
        b.beam([x + s * 0.5, y + 2.7, z + k], [x + s * 0.5, y + (s > 0 && k < 0 ? -0.8 : 1.4), z + k * 0.9], 0.03, BLACK, 3);
      }
      if (s > 0) b.at(place(x + 0.5, y + 0.1, z, 0, -0.42, 0.18), () => b.skin([0, 1, 2, 3, 4, 5, 6].map((j) => [0, 1, 2, 3, 4, 5, 6].map((i): V3 => {
        const [u, v] = [i / 3 - 1, j / 3 - 1];
        const full = (1 - v * v * 0.92) ** 0.6;
        return [u * 1.05 * full, (Math.abs(u) ** 2.2) * 1.1 + v * v * 0.35, v * 3];
      })), stuff('enduit', '#b8763f', 0.6), true));
    }
  }
  const r = wide * 0.1;
  b.at(place(0, top, z - d * 0.17, 0, 0.05, 0.03), () => {
    // La cheminée : sa bande de couleur, ses cercles, l'échappement et le sifflet.
    b.tube(r * 1.2, r * 1.12, step * 1.3, stuff('acier', '#7d4a36', 0.7), [0, step * 0.55, 0], undefined, 18, false);
    b.tube(r * 1.13, r * 1.1, step * 0.45, HOUSE, [0, step * 1.4, 0], undefined, 18, false);
    b.tube(r * 1.1, r * 1.05, step * 0.5, DARK, [0, step * 1.87, 0], undefined, 18, false, [0, Math.PI * 2], true);
    for (const y of [0.3, 0.95, 1.6, 2.1]) b.tube(r * 1.2, r * 1.2, 0.08, STEEL, [0, step * y, 0], undefined, 18, true);
    for (const x of [-0.3, 0.25]) b.tube(0.22, 0.22, step * 0.9, STEEL, [x * r * 2, step * 2, 0.1], [0.06, 0, 0], 9, true);
    for (let y = 0.3; y < step * 2; y += 0.34) b.box(0.4, 0.035, 0.035, STEEL, [0, y, -r * 1.24]);
  });
  // Le mât, son radar arrêté, ses feux, ses haubans : l'un a lâché.
  const mz = z + d * 0.05;
  const high = top + step * (big ? 2.6 : 2);
  b.beam([0, top, mz], [wobble(rng) * 0.8, high, mz - 0.4], 0.3, HOUSE, 8);
  b.beam([0.7, top, mz - 1.4], [0.1, high * 0.93 + top * 0.07, mz - 0.4], 0.14, HOUSE, 5);
  b.beam([-2.4, top + step * 1.4, mz - 0.2], [2.4, top + step * 1.46, mz - 0.2], 0.12, HOUSE);
  b.box(2.6, 0.3, 0.22, STEEL, [0.2, top + step * 1.75, mz + 0.2], [0, 0.6, 0.12]);
  for (const s of [-1, 1]) {
    b.beam([s * 0.1, high - 0.6, mz - 0.4], [s * w * 0.44, top, mz - d * 0.2], 0.03, BLACK, 3);
    b.tube(0.1, 0.1, 0.3, BLACK, [s * 2.2, top + step * 1.55, mz - 0.2], undefined, 7, true);
    cowl(b, [s * w * 0.32, top + 0.1, z - d * 0.12], 0.02 * wide, step * 0.4, s * 0.5 + wobble(rng) * 0.6);
  }
}

/** Les cales ouvertes, les mâts de charge et ce qui reste de la cargaison. */
function cargo(b: Mason, ship: Ship, from: number, to: number) {
  const { rng } = b;
  const { long, wide, tall } = ship;
  const deck = tall - 1;
  for (let t = from + 0.05; t < to - 0.05; t += 0.15) {
    const z = (t - 0.5) * long;
    const w = breadth(t, wide) * 2 * 0.62;
    if (w < 5) break;
    const l = long * 0.095;
    // L'hiloire et ses raidisseurs, le trou noir, puis des panneaux de cale dont la moitié est partie.
    for (const s of [-1, 1]) {
      b.box(0.14, 1.5, l, HOUSE, [(s * w) / 2, deck + 0.75, z]);
      b.box(w, 1.5, 0.14, HOUSE, [0, deck + 0.75, z + (s * l) / 2]);
      b.box(0.4, 0.08, l, STEEL, [s * (w / 2 + 0.16), deck + 1.42, z]);
      for (let k = -0.42; k < 0.45; k += 0.14) b.box(0.34, 1.3, 0.05, HOUSE, [s * (w / 2 + 0.2), deck + 0.65, z + k * l]);
    }
    b.box(w - 0.2, 0.1, l - 0.2, BLACK, [0, deck + 0.35, z]);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const fate = rng();
      if (fate < 0.42) continue;
      const loose = fate > 0.82;
      b.box(w + 0.3, 0.2, l / n - 0.05, DECK, [loose ? wobble(rng) * 2 : 0, deck + 1.6 + (loose ? 0.25 : 0), z + ((i + 0.5) / n - 0.5) * l], loose ? [wobble(rng) * 0.2, wobble(rng) * 0.4, wobble(rng) * 0.16] : undefined);
    }
    if (rng() < 0.55) for (let i = 0; i < 2; i++) crate(b, [((i + 0.5) / 2 - 0.5) * w * 0.7, deck + 3, z + wobble(rng)], [0, wobble(rng) * 0.2, wobble(rng) * 0.07]);
    // Mât de charge : une potence, deux cornes, dont une tombée en travers, treuils et câbles qui pendent.
    const m = z + long * 0.074;
    const high = tall + 11;
    for (const s of [-1, 1]) b.beam([s * w * 0.3, deck, m], [s * w * 0.27, high, m], 0.62, BUFF, 9);
    b.beam([-w * 0.34, high - 0.6, m], [w * 0.34, high - 0.6, m], 0.42, BUFF);
    b.beam([-w * 0.29, deck + 5, m], [w * 0.29, deck + 5.1, m], 0.26, BUFF);
    for (let y = deck + 0.4; y < high - 1; y += 0.4) b.box(0.42, 0.035, 0.035, STEEL, [w * 0.29, y, m + 0.42]);
    b.box(w * 0.75, 0.9, 1.6, HOUSE, [0, deck + 0.45, m]);
    for (const s of [-1, 1]) {
      const down = rng() < 0.4;
      const foot: V3 = [s * w * 0.3, deck + 1.7, m - 0.4];
      const tip: V3 = down ? [s * w * 0.5 + wobble(rng) * 3, deck + 1.4, m - 9.5] : [s * (w * 0.32 + 1 + rng() * 3), deck + 7 + rng() * 3, m - 6 - rng() * 2.5];
      b.beam(foot, tip, 0.3, BUFF, 7);
      b.beam([s * w * 0.27, high - 0.7, m], tip, 0.035, BLACK, 3);
      if (!down) {
        b.beam(tip, [tip[0], tip[1] - 3 - rng() * 2, tip[2]], 0.035, BLACK, 3);
        b.box(0.3, 0.5, 0.2, STEEL, [tip[0], tip[1] - 0.4, tip[2]]);
      }
      b.tube(0.38, 0.38, 1.1, FRAME, [s * w * 0.18, deck + 1.35, m + 1.1], [0, 0, Math.PI / 2], 11, true);
    }
    cowl(b, [w * 0.42, deck, m + 1.6], 0.4, 1.7, rng() * 6);
  }
}

function crate(b: Mason, pos: V3, rot: V3) {
  const { rng } = b;
  const mat = { ...pick(rng, BOXES), k: 0 };
  b.at(place(pos[0], pos[1], pos[2], rot[1], rot[0], rot[2]), () => {
    b.box(2.4, 2.5, 6, mat, [0, 0, 0], undefined, 'Z');
    // Les montants, les coins, et la porte dont un battant est ouvert.
    for (const x of [-1.2, 1.2]) for (const z of [-3, 3]) b.box(0.16, 2.6, 0.16, STEEL, [x, 0, z]);
    for (const y of [-1.25, 1.25]) for (const x of [-1.2, 1.2]) b.box(0.13, 0.15, 6.1, STEEL, [x, y, 0]);
    b.box(2.2, 2.3, 0.05, BLACK, [0, 0, 2.7]);
    b.box(1.14, 2.35, 0.06, mat, [-0.6, 0, 3.02]);
    b.at(place(1.18, 0, 3.02, -0.6 - rng() * 1.6), () => b.box(1.14, 2.35, 0.06, mat, [-0.57, 0, 0]));
    for (const x of [-0.85, -0.35]) b.beam([x, -1.1, 3.09], [x, 1.1, 3.09], 0.05, STEEL, 4);
  });
}

/** Le gaillard d'avant et ce qui pend à l'étrave : pavois, guindeau, bittes, ancres et chaînes, nom à demi effacé. */
function bow(b: Mason, ship: Ship, name: string, groundAt: (x: number, z: number) => number) {
  const { rng } = b;
  const { long, tall, wide } = ship;
  const big = long > 80;
  const k = big ? 1 : 0.5;
  const white = stuff('acier', '#d2cab4', 0.42);
  for (const s of [-1, 1]) {
    // Le nom, peint sur la tôle : il en suit la courbe, et des bouts ont écaillé.
    const h = tall * 0.15;
    const pitch = (h * 0.78) / long;
    const mid = 0.85;
    [...name].forEach((ch, i) => {
      for (const [x0, y0, x1, y1] of GLYPHS[ch] ?? []) for (let part = 0; part < 3; part++) {
        if (rng() < 0.1) continue;
        const at = (q: number, side: number): V3 => {
          const [gx, gy] = [x0 + (x1 - x0) * q, y0 + (y1 - y0) * q];
          const l = Math.hypot((x1 - x0) * 0.5, (y1 - y0) * 0.5) || 1;
          const [nx, ny] = [(-(y1 - y0) * 0.5) / l, ((x1 - x0) * 0.5) / l];
          const [px, py] = [(gx * 0.5 + nx * side * 0.09) * h, ((gy / 2) + ny * side * 0.09) * h];
          return onHull(ship, mid - s * ((i - name.length / 2) * pitch + px / long), tall * 0.8 + py, s, 0.12);
        };
        const [q0, q1] = [part / 3, (part + 1) / 3];
        b.quad(at(q0, -1), at(q1, -1), at(q1, 1), at(q0, 1), white, true);
      }
    });
    // Tirants d'eau, à l'étrave.
    for (let y = tall * 0.2; y < tall * 0.6; y += 0.8 * k + 0.2) {
      const [p, q] = [onHull(ship, 0.955, y, s, 0.04), onHull(ship, 0.955 - (0.35 * k) / long, y, s, 0.04)];
      if (rng() < 0.8) b.quad(p, q, [q[0], q[1] + 0.2 * k, q[2]], [p[0], p[1] + 0.2 * k, p[2]], white, true);
    }
    // L'écubier, l'ancre et sa chaîne : une est restée à poste, l'autre est au sable.
    b.at(facing(ship, 0.93, tall * 0.74, s), () => {
      b.scaled(k, () => {
        b.tube(0.85, 0.72, 0.4, FRAME, [0, 0, 0.12], [Math.PI / 2, 0, 0], 14, false, [0, Math.PI * 2], true);
        b.tube(0.6, 0.6, 0.05, BLACK, [0, 0, 0.08], [Math.PI / 2, 0, 0], 14, true);
        if (s < 0) anchor(b, [0, -0.4, 0.55], 0);
      });
    });
    if (s > 0) {
      const from = onHull(ship, 0.93, tall * 0.74, s, 0.3);
      const foot: V3 = [from[0] + 1.6 * k, groundAt(from[0] + 1.6 * k, from[2]) + 0.1, from[2]];
      const n = Math.round((from[1] - foot[1]) / (0.42 * k));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = from[0] + (foot[0] - from[0]) * t ** 3;
        link(b, [x, from[1] + (foot[1] - from[1]) * t, from[2]], i % 2, k);
      }
      for (let i = 0; i < 12; i++) {
        const [x, z] = [foot[0] + i * 0.4 * k, foot[2] + Math.sin(i * 0.8) * 0.7 * k];
        link(b, [x, groundAt(x, z) + 0.06, z], i % 2, k, true);
      }
      const [ax, az] = [foot[0] + 5.4 * k, foot[2] + 0.4];
      b.at(place(ax, groundAt(ax, az) + 0.35 * k, az, 0.7, Math.PI / 2 - 0.2, 0.3), () => b.scaled(k, () => anchor(b, [0, 0, 0], 0.4)));
    }
  }
  const [t, deck] = [0.9, sheer(0.9, tall) - 1];
  const z = (t - 0.5) * long;
  b.box(2.6 * k, 0.8 * k, 1.4 * k, HOUSE, [0, deck + 0.4 * k, z]);
  for (const s of [-1, 1]) {
    b.tube(0.6 * k, 0.6 * k, 0.7 * k, FRAME, [s * 1.7 * k, deck + 0.85 * k, z], [0, 0, Math.PI / 2], 13, true);
    for (const m of [-3, 4]) for (const o of [-0.35, 0.35]) b.tube(0.2 * k, 0.2 * k, 0.8 * k, BLACK, [s * breadth(t + (m * k) / long, wide) * 0.7, deck + 0.4 * k, z + (m + o) * k], undefined, 9, true);
  }
  b.beam([0, deck, z + 2.5 * k], [0.2, deck + 6 * k, z + 2.4 * k], 0.22 * k, HOUSE, 7);
}
/** Une ancre à pattes articulées, la tige vers le haut. */
function anchor(b: Mason, at: V3, swing: number) {
  b.at(place(...at), () => {
    b.box(0.3, 2.6, 0.26, FRAME, [0, -1.3, 0]);
    b.tube(0.24, 0.24, 0.14, FRAME, [0, 0.1, 0], [Math.PI / 2, 0, 0], 10, true);
    b.box(1.5, 0.5, 0.62, FRAME, [0, -2.7, 0]);
    for (const s of [-1, 1]) b.at(place(s * 0.72, -2.75, 0, 0, swing, -s * 0.2), () => {
      b.box(0.3, 1.5, 0.3, FRAME, [0, 0.7, 0]);
      b.box(0.62, 0.75, 0.1, FRAME, [0, 1.2, 0.14], [-0.2, 0, 0]);
    });
  });
}
/** Un maillon : quatre barreaux ronds. */
function link(b: Mason, at: V3, turn: number, k: number, flat = false) {
  b.at(place(at[0], at[1], at[2], flat ? 0.4 : turn * 1.57, flat ? 1.45 + turn * 0.3 : 0, flat ? 1.57 : wobble(b.rng) * 0.15).scale(new THREE.Vector3(k, k, k)), () => {
    for (const x of [-0.14, 0.14]) b.beam([x, -0.2, 0], [x, 0.2, 0], 0.1, FRAME, 5);
    for (const y of [-0.24, 0.24]) b.beam([-0.15, y, 0], [0.15, y, 0], 0.1, FRAME, 5);
  });
}

/** La poupe : gouvernail, hélice à demi prise dans le sable. */
function stern(b: Mason, ship: Ship) {
  const { tall, long } = ship;
  const k = tall / 17;
  const z = -0.475 * long;
  // Le safran, sa mèche qui remonte dans la voûte.
  b.box(0.4 * k, tall * 0.42, 2.7 * k, stuff('acier', '#6b4436', 0.8), [0, tall * 0.22, z - 2.7 * k], [0, 0.35, 0]);
  b.tube(0.28 * k, 0.28 * k, tall * 0.4, FRAME, [0, tall * 0.55, z - 1.7 * k], undefined, 9, true);
  b.at(place(0, tall * 0.2, z - 0.5 * k, 0, 0, 0.5), () => {
    b.tube(0.55 * k, 0.4 * k, 1.5 * k, stuff('bronze', '#6c7a58', 0.6), [0, 0, 0], [Math.PI / 2, 0, 0], 12, true);
    for (let i = 0; i < 4; i++) b.at(place(0, 0, 0, 0, 0, i * 1.571), () => b.skin([0, 1, 2, 3, 4].map((j) => [0, 1, 2, 3].map((n): V3 => {
      const [r, c] = [0.35 + (j / 4) * 2.3, (n / 3 - 0.5) * (0.6 + 1.5 * Math.sin((j / 4) * 2.6 + 0.25))];
      const twist = 0.95 - j * 0.13;
      return [c * Math.cos(twist) * k, r * k, c * Math.sin(twist) * k];
    })), stuff('bronze', '#6c7a58', 0.6), true));
  });
}

/** Les garde-corps du pont, les dalots, les bollards : tout ce qui longe le plat-bord. */
function sides(b: Mason, ship: Ship, from: number, to: number) {
  const { rng } = b;
  const { long, tall, wide } = ship;
  const k = long > 80 ? 1 : 0.6;
  for (const s of [-1, 1]) {
    const [a, c] = [from + (from > 0 ? 8 / long : 0.02), Math.min(to - (to < 1 ? 8 / long : 0), 0.9)];
    const n = Math.round(((c - a) * long) / 2.1);
    rail(b, Array.from({ length: n + 1 }, (_, i): V3 => {
      const t = a + ((c - a) * i) / n;
      return [s * (breadth(t, wide) - 0.1), sheer(t, tall) - 0.02, (t - 0.5) * long];
    }), [s, 0]);
    for (let i = Math.ceil((from * long) / 6.5); i < Math.floor((to * long) / 6.5); i++) {
      const t = ((i + 0.5) * 6.5) / long;
      if ((from > 0 && t < from + 10 / long) || (to < 1 && t > to - 10 / long) || t > 0.97) continue;
      b.at(facing(ship, t, sheer(t, tall) - 0.95, s), () => {
        b.box(0.75 * k, 0.32 * k, 0.1, BLACK, [0, 0, 0]);
        b.box(0.95 * k, 0.07, 0.24, FRAME, [0, -0.2 * k, 0.05]);
      });
    }
    // Une échelle de pilote qui pend encore, et des pneus d'accostage.
    const t = from + (to - from) * (0.3 + rng() * 0.3);
    if (t > 0.1 && t < 0.85) for (let y = 1.4; y < tall * 0.7; y += 0.45) {
      const h = sheer(t, tall) - y;
      const [p, q] = [onHull(ship, t, h, s, 0.12), onHull(ship, t + 0.5 / long, h, s, 0.12)];
      if (rng() < 0.86) b.beam(p, q, 0.06, WOOD, 4);
      for (const o of [t, t + 0.5 / long]) b.beam(onHull(ship, o, h, s, 0.12), onHull(ship, o, h + 0.45, s, 0.12), 0.03, WOOD, 3);
    }
  }
}

/** Le sable poussé contre la coque : haut du côté du vent, une traîne basse de l'autre. Les roues n'y vont pas, la coque les arrête avant. */
function drift(ship: Ship, matrix: THREE.Matrix4, from: number, to: number, out: { pos: number[]; normal: number[]; tint: number[]; kind: number[]; index: number[] }) {
  const { long } = ship;
  const [p, side] = [new THREE.Vector3(), new THREE.Vector3()];
  const cols = Math.round(((to - from) * long) / 1.6);
  const reach = [-3, -1.2, -0.3, 0.4, 1.1, 2, 3.1, 4.4, 6, 8];
  const small = Math.min(1, ship.tall / 13);
  for (const s of [-1, 1]) {
    side.set(s, 0, 0).transformDirection(matrix).setY(0).normalize();
    const face = Math.max(0, -(side.x * WIND.x + side.z * WIND.y));
    const lee = Math.max(0, side.x * WIND.x + side.z * WIND.y);
    const first = out.pos.length / 3;
    const spot = (i: number, d: number): [number, number, number, number] => {
      const t = Math.min(to, Math.max(from, from + ((to - from) * i) / cols));
      // Où la coque sort du sol, à ce couple.
      let y = ship.sunk;
      for (let k = 0; k < 3; k++) {
        p.set(...onHull(ship, t, y, s)).applyMatrix4(matrix);
        y += heightAt(p.x, p.z) + 0.8 - p.y;
      }
      const [x, z] = [p.x + side.x * d, p.z + side.z * d];
      const uneven = 0.35 + 0.95 * noise(x * 0.09 + 5, z * 0.09);
      const ends = Math.min(1, Math.min(i, cols - i) / 4);
      const top = (1.1 + 2.3 * face + 0.7 * lee) * uneven * small * ends;
      const wide = (1.6 + 2.2 * face + 1.4 * lee) * (0.7 + 0.5 * uneven);
      const h = top * THREE.MathUtils.smoothstep(d, -3, -0.4) * Math.exp(-((Math.max(0, d) / wide) ** 1.35)) - 0.05;
      return [x, heightAt(x, z) + h, z, h];
    };
    for (let i = 0; i <= cols; i++) reach.forEach((d) => {
      const [x, y, z, h] = spot(i, d);
      const [a, c] = [spot(i, d + 0.5), spot(i, d - 0.5)];
      const [e, f] = [spot(Math.min(cols, i + 1), d), spot(Math.max(0, i - 1), d)];
      const n = new THREE.Vector3(a[0] - c[0], a[1] - c[1], a[2] - c[2]).cross(new THREE.Vector3(e[0] - f[0], e[1] - f[1], e[2] - f[2])).normalize();
      if (n.y < 0) n.negate();
      out.pos.push(x, y, z);
      out.normal.push(n.x * 127, n.y * 127, n.z * 127, 0);
      out.tint.push(255, 255, 255, THREE.MathUtils.smoothstep(h, -0.03, 0.08) * 255);
      out.kind.push(FINISH.sable, 128, 110, Math.max(0, 1 - Math.max(0, d) / 1.4) * 110);
    });
    const m = reach.length;
    for (let i = 0; i < cols; i++) for (let j = 0; j < m - 1; j++) {
      const [a, c, d, e] = [first + i * m + j, first + i * m + j + 1, first + (i + 1) * m + j + 1, first + (i + 1) * m + j];
      if (s > 0) out.index.push(a, e, c, c, e, d);
      else out.index.push(a, c, e, c, d, e);
    }
  }
}

/** Le sable entré par la cassure : une langue qui monte vers le fond de la cale et recouvre la quille. */
function flood(ship: Ship, matrix: THREE.Matrix4, end: number, way: number, out: { pos: number[]; normal: number[]; tint: number[]; kind: number[]; index: number[] }) {
  const p = new THREE.Vector3();
  const [nx, nm] = [14, 16];
  const half = breadth(end + (way * 8) / ship.long, ship.wide);
  const first = out.pos.length / 3;
  const spot = (i: number, j: number) => {
    const [u, m] = [(i / nx) * 2 - 1, -8 + (j / nm) * 25];
    p.set(u * (half + (m < 0 ? 1.5 : -0.1)), ship.sunk, (end - 0.5) * ship.long + way * m).applyMatrix4(matrix);
    const n = noise(p.x * 0.17, p.z * 0.17 + 3);
    const rise = THREE.MathUtils.smoothstep(m, -8, 5) * (0.7 + 1.5 * n + 0.9 * Math.abs(u) ** 3) * (m < 1 ? 1 - Math.abs(u) ** 4 * THREE.MathUtils.smoothstep(1 - m, 0, 4) : 1);
    return { h: rise - 0.05, m, x: p.x, z: p.z, y: heightAt(p.x, p.z) + rise - 0.05 };
  };
  const q = new THREE.Vector3();
  const [a, c] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let j = 0; j <= nm; j++) for (let i = 0; i <= nx; i++) {
    const o = spot(i, j);
    const [l, r, f, k] = [spot(i - 1, j), spot(i + 1, j), spot(i, j - 1), spot(i, j + 1)];
    q.crossVectors(a.set(r.x - l.x, r.y - l.y, r.z - l.z), c.set(k.x - f.x, k.y - f.y, k.z - f.z)).normalize();
    if (q.y < 0) q.negate();
    out.pos.push(o.x, o.y, o.z);
    out.normal.push(q.x * 127, q.y * 127, q.z * 127, 0);
    out.tint.push(255, 255, 255, THREE.MathUtils.smoothstep(o.h, -0.03, 0.12) * 255);
    out.kind.push(FINISH.sable, 128, 120, THREE.MathUtils.smoothstep(o.m, 0, 14) * 150);
  }
  for (let j = 0; j < nm; j++) for (let i = 0; i < nx; i++) {
    const k = first + j * (nx + 1) + i;
    if (way > 0) out.index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    else out.index.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
  }
}

let shared: Matter | null = null;
/** Pose les cargos, et rend ce qui bloque le passage. */
export function beach(group: THREE.Group, obstacles: Obstacle[]) {
  const bank = { pos: [] as number[], normal: [] as number[], tint: [] as number[], kind: [] as number[], index: [] as number[] };
  const material = (shared ??= matter());
  /** De loin, `plain` indices suffisent : le reste ne fait pas un pixel. */
  const add = (b: Mason, plain: number) => {
    const { geo } = b.build();
    geo.deleteAttribute('skinIndex');
    geo.deleteAttribute('skinWeight');
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    const centre = new THREE.Vector3();
    const all = geo.index!.count;
    mesh.onBeforeRender = (_r, _s, camera) => {
      centre.copy(geo.boundingSphere!.center).applyMatrix4(mesh.matrixWorld);
      geo.setDrawRange(0, camera.position.distanceTo(centre) - geo.boundingSphere!.radius * 0.6 < FINE ? all : plain);
    };
    mesh.onBeforeShadow = () => geo.setDrawRange(0, plain);
    group.add(mesh);
    return mesh;
  };
  SHIPS.forEach((ship, nth) => {
    const rng = seeded(4400 + nth * 7);
    const b = new Mason(rng);
    const [from, to] = ship.part ?? [0, 1];
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(ship.pitch ?? 0, ship.yaw, ship.roll, 'YXZ')).setPosition(ship.x, heightAt(ship.x, ship.z) - ship.sunk, ship.z);
    const back = matrix.clone().invert();
    const p = new THREE.Vector3();
    /** Hauteur du sable sous ce point du pont, dans le repère du navire. */
    const groundAt = (x: number, z: number) => {
      p.set(x, 0, z).applyMatrix4(matrix);
      return p.setY(heightAt(p.x, p.z)).applyMatrix4(back).y;
    };
    let plain = 0;
    b.piece('socle', () => {
      hull(b, ship, nth, from, to);
      if (from < 0.05) castle(b, ship);
      plain = b.made.index.length;
      if (ship.long > 80) cargo(b, ship, Math.max(from, 0.24), Math.min(to, 0.84));
      sides(b, ship, from, to);
      if (to > 0.95) bow(b, ship, NAMES[nth], groundAt);
      if (from < 0.05) stern(b, ship);
    });
    const object = add(b, plain);
    object.position.set(ship.x, heightAt(ship.x, ship.z) - ship.sunk, ship.z);
    object.rotation.set(ship.pitch ?? 0, ship.yaw, ship.roll, 'YXZ');
    drift(ship, matrix, from, to, bank);
    if (from > 0) flood(ship, matrix, from, 1, bank);
    if (to < 1) flood(ship, matrix, to, -1, bank);
    const [sin, cos] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    const top = object.position.y + ship.tall * 1.3;
    for (let t = from; t <= to + 1e-6; t += (ship.wide * 0.5) / ship.long) {
      const d = (t - 0.5) * ship.long;
      const r = Math.max(2.5, breadth(Math.min(1, Math.max(0, t)), ship.wide) + Math.abs(Math.sin(ship.roll)) * ship.tall * 0.4);
      const slide = -Math.sin(ship.roll) * ship.tall * 0.35;
      obstacles.push({ x: ship.x + sin * d + cos * slide, z: ship.z + cos * d - sin * slide, r, top });
    }
  });
  const sand = new THREE.BufferGeometry();
  sand.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bank.pos), 3));
  sand.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bank.normal), 4, true));
  sand.setAttribute('aTint', new THREE.BufferAttribute(new Uint8Array(bank.tint), 4, true));
  sand.setAttribute('aStuff', new THREE.BufferAttribute(new Uint8Array(bank.kind), 4, true));
  sand.setAttribute('aFace', new THREE.BufferAttribute(new Float32Array(bank.kind.length).fill(1), 4));
  sand.setIndex(bank.index);
  const banks = new THREE.Mesh(sand, loam());
  banks.receiveShadow = true;
  banks.layers.set(OVERLAY);
  banks.renderOrder = -1;
  group.add(banks);
  // Des conteneurs tombés par-dessus bord : à demi enfouis, on roule dessus.
  const rng = seeded(4471);
  const spill = new Mason(rng);
  spill.piece('sol', () => {
    for (const [x, z] of [[-96, 962], [-112, 1046], [-30, 1042], [-205, 1060], [-262, 1050], [14, 962], [-186, 1160], [60, 1096]]) {
      crate(spill, [x, heightAt(x, z) - 0.7, z], [wobble(rng) * 0.25, rng() * 6.28, wobble(rng) * 0.35]);
    }
  });
  add(spill, spill.made.index.length);
}
