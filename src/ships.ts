import * as THREE from 'three';
import { SHIPS, type Ship } from './areas';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, type Mat, type V3 } from './parts';
import { pick, seeded, wobble, type Rng } from './random';
import { heightAt } from './relief';
import type { Obstacle } from './terrain';

/** Les cargos échoués du Port à sec : la mer est partie, ils sont restés. On les voit de loin, on roule entre eux, on ne les renverse pas. */

const HULL = metal('#3a4043', 0.34);
const BELLY = metal('#6b3223', 0.42);
const HOUSE = metal('#a39a84', 0.38);
const DECK = metal('#4b3a30', 0.9);
const HOLE = matte('#0d0c0b');
const BOXES: Mat[] = [metal('#7c3a22', 0.72), metal('#4d5a55', 0.7), metal('#8a6a34', 0.7), metal('#3f4a56', 0.72)];

/** Dessinés en petit puis agrandis : la rouille est à l'échelle d'une coque, pas d'une tôle de machine. */
const GRAIN = 4;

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

/** Une moitié ou un cargo entier, de `from` à `to`. Une cassure est déchirée, et montre ses ponts. */
function hull(b: Batch, rng: Rng, ship: Ship, from: number, to: number) {
  const [cut, burst] = [from > 0, to < 1];
  const shell = (a: number, z: number, u0: number, u1: number, mat: Mat, tears: number[]) => {
    const [rows, cols] = [3, 3];
    const grid: V3[][] = [];
    for (let j = 0; j <= rows; j++) {
      const row: V3[] = [];
      for (let i = 0; i <= cols; i++) {
        let t = a + ((z - a) * j) / rows;
        if (j === 0 && cut && a === from) t += tears[i];
        if (j === rows && burst && z === to) t -= tears[i];
        const p = skin(ship, t, u0 + ((u1 - u0) * i) / cols);
        // Des tôles cabossées, mais le bord reste droit.
        if (j && j < rows && i && i < cols) p[0] += wobble(rng) * 0.16;
        row.push(p);
      }
      grid.push(row);
    }
    b.shell(grid, mat, true, true);
  };
  // Tôle par tôle : chacune a sa teinte et sa rouille. Une déchirure passe d'une tôle à l'autre sans trou.
  const blocks = Math.max(3, Math.round((to - from) * ship.long / 13));
  const strakes = [0.02, 0.3, 0.56, 0.72, 0.87, 1];
  for (const s of [-1, 1]) {
    let last = rng() * 0.04;
    for (let k = 0; k < strakes.length - 1; k++) {
      const tears = [last, rng() * 0.05, rng() * 0.05, rng() * 0.05];
      last = tears[3];
      for (let i = 0; i < blocks; i++) shell(i ? from + ((to - from) * i) / blocks : from, i === blocks - 1 ? to : from + ((to - from) * (i + 1)) / blocks, s * strakes[k], s * strakes[k + 1], k < 2 ? BELLY : HULL, tears);
    }
  }
  // Pont, membrures et cloisons.
  const { long, wide, tall } = ship;
  const steps = Math.round((to - from) * long / 6);
  for (let i = 0; i < steps; i++) {
    const t = from + ((i + 0.5) / steps) * (to - from);
    const edge = (cut && i === 0) || (burst && i === steps - 1);
    const w = breadth(t, wide) * 2;
    const z = (t - 0.5) * long;
    if (w < 2) continue;
    if (!edge || rng() < 0.5) b.box(w - 0.5, 0.4, long * (to - from) / steps + 0.1, DECK, [0, sheer(t, tall) - 0.9, z]);
    for (const s of [-1, 1]) b.beam([s * w * 0.49, sheer(t, tall), z], [s * w * 0.49, sheer(t, tall) + 1.1, z], 0.14, RUSTY);
  }
  for (const [open, t] of [[cut, from + 0.045], [burst, to - 0.045]] as const) {
    if (!open) continue;
    const w = breadth(t, wide) * 2;
    const z = (t - 0.5) * long;
    // Les entrailles : une cloison noire, trois ponts pliés, des tuyaux qui pendent.
    b.box(w * 0.94, tall * 0.9, 0.5, HOLE, [0, tall * 0.46, z + (cut ? 3 : -3)]);
    const out = cut ? -1 : 1;
    for (const level of [0.28, 0.54, 0.78]) b.box(w * 0.9, 0.35, 7, level > 0.6 ? DECK : RUSTY, [0, tall * level, z + out * 0.6], [out * (0.06 + rng() * 0.16), 0, wobble(rng) * 0.05]);
    for (let i = 0; i < 9; i++) {
      const x = ((i + 0.5) / 9 - 0.5) * w * 0.9;
      const y = tall * [0.28, 0.54, 0.78][i % 3];
      b.beam([x, y, z + out * 2], [x + wobble(rng) * 1.4, y - 1 - rng() * 3, z + out * (4 + rng() * 3)], 0.12 + rng() * 0.16, i % 2 ? IRON : RUSTY, i % 3 === 0);
    }
    for (const x of [-0.42, -0.14, 0.14, 0.42]) b.beam([x * w, 0.4, z], [x * w * 1.02, tall * 0.95, z + out * wobble(rng)], 0.5, IRON);
  }
}

/** Le château arrière : passerelle, cheminée, mât. */
function castle(b: Batch, rng: Rng, ship: Ship) {
  const { long, wide, tall } = ship;
  const z = (0.13 - 0.5) * long;
  const [w, d] = [wide * 0.8, long * 0.13];
  const base = tall * 1.02;
  const floors = long > 80 ? 4 : 2;
  const step = tall * 0.21;
  for (let f = 0; f < floors; f++) {
    const [fw, fd] = [w * (1 - f * 0.06), d * (1 - f * 0.12)];
    b.box(fw, step, fd, HOUSE, [0, base + step * (f + 0.5), z]);
    b.box(fw + 1.2, 0.3, fd + 1.6, RUSTY, [0, base + step * (f + 1), z]);
    const last = f === floors - 1;
    const n = Math.round(fw / (last ? 1.7 : 2.6));
    for (let i = 0; i < n; i++) if (rng() < 0.92) b.box(last ? 1.25 : 0.9, step * (last ? 0.42 : 0.32), 0.12, HOLE, [((i + 0.5) / n - 0.5) * fw * 0.96, base + step * (f + 0.58), z + fd / 2 + 0.02]);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.box(0.12, step * 0.32, 0.9, HOLE, [s * (fw / 2 + 0.02), base + step * (f + 0.58), z + ((i + 0.5) / 3 - 0.5) * fd * 0.9]);
  }
  const top = base + step * floors;
  // Les ailes de la passerelle, la cheminée, le mât et son radar.
  b.box(wide * 1.04, step * 0.4, d * 0.32, HOUSE, [0, top - step * 0.7, z + d * 0.2]);
  b.cyl(wide * 0.1, wide * 0.125, step * 2.1, metal('#7a3520', 0.7), [0, top + step * 0.7, z - d * 0.55], [0.09, 0, 0.05], 14);
  b.cyl(wide * 0.112, wide * 0.112, step * 0.4, DARK, [0, top + step * 1.5, z - d * 0.6], [0.09, 0, 0.05], 14);
  b.beam([0, top, z], [wobble(rng) * 1.6, top + step * 2.6, z - 0.6], 0.28, RUSTY, true);
  b.beam([-2.6, top + step * 1.7, z - 0.3], [2.6, top + step * 1.8, z - 0.3], 0.16, RUSTY);
}

/** Les cales ouvertes, les mâts de charge et ce qui reste de la cargaison. */
function cargo(b: Batch, rng: Rng, ship: Ship, from: number, to: number) {
  const { long, wide, tall } = ship;
  for (let t = from + 0.05; t < to - 0.05; t += 0.15) {
    const z = (t - 0.5) * long;
    const w = breadth(t, wide) * 2 * 0.62;
    if (w < 5) break;
    b.box(w, 1.3, long * 0.095, RUSTY, [0, tall + 0.3, z]);
    b.box(w - 1.2, 0.2, long * 0.095 - 1.2, HOLE, [0, tall + 0.9, z]);
    if (rng() < 0.6) b.box(w * 0.8, 0.35, long * 0.045, DECK, [wobble(rng) * 2, tall + 1.4, z + wobble(rng) * 2], [wobble(rng) * 0.1, wobble(rng) * 0.3, wobble(rng) * 0.12]);
    else for (let i = 0; i < 3; i++) crate(b, rng, [((i + 0.5) / 3 - 0.5) * w * 0.8, tall + 2.2, z], [0, wobble(rng) * 0.12, wobble(rng) * 0.05]);
    const mast = z + long * 0.074;
    b.beam([0, tall - 0.6, mast], [wobble(rng) * 1.2, tall + 11, mast], 0.75, IRON, true);
    for (const s of [-1, 1]) b.beam([0, tall + 1.6, mast], [s * (4 + rng() * 5), tall + 8 + rng() * 3, mast - 4 - rng() * 4], 0.3, RUSTY, true);
  }
}

function crate(b: Batch, rng: Rng, pos: V3, rot: V3) {
  const mat = pick(rng, BOXES);
  b.at(placed(pos, rot), () => {
    b.box(2.4, 2.5, 6, mat, [0, 0, 0]);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.box(0.12, 2.3, 0.4, mat, [s * 1.24, 0, -2.5 + i], undefined);
    for (const x of [-0.6, 0.6]) b.beam([x, -1.1, 3.05], [x, 1.1, 3.05], 0.09, IRON);
  });
}

/** Pose les cargos, et rend ce qui bloque le passage. */
export function beach(group: THREE.Group, obstacles: Obstacle[]) {
  SHIPS.forEach((ship, nth) => {
    const rng = seeded(4400 + nth * 7);
    const b = new Batch(rng);
    b.frame.makeScale(1 / GRAIN, 1 / GRAIN, 1 / GRAIN);
    const [from, to] = ship.part ?? [0, 1];
    hull(b, rng, ship, from, to);
    if (from < 0.05) castle(b, rng, ship);
    if (ship.long > 80) cargo(b, rng, ship, Math.max(from, 0.24), Math.min(to, 0.84));
    if (to > 0.95) {
      // Les écubiers, une ancre qui pend, sa chaîne au sable.
      for (const s of [-1, 1]) {
        const p = skin(ship, 0.93, s * 0.85);
        b.cyl(0.7, 0.7, 0.6, DARK, [p[0], p[1], p[2]], 'x', 12);
        if (s > 0) b.tube([p, [p[0] + 1, p[1] * 0.5, p[2] + 0.6], [p[0] + 1.6, 1.5, p[2] + 1.4]], [0.16], IRON, 8, 5);
      }
    }
    const object = b.build();
    object.scale.setScalar(GRAIN);
    object.position.set(ship.x, heightAt(ship.x, ship.z) - ship.sunk, ship.z);
    object.rotation.set(ship.pitch ?? 0, ship.yaw, ship.roll, 'YXZ');
    group.add(object);
    const [sin, cos] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    const top = object.position.y + ship.tall * 1.3;
    for (let t = from; t <= to + 1e-6; t += (ship.wide * 0.5) / ship.long) {
      const d = (t - 0.5) * ship.long;
      const r = Math.max(2.5, breadth(Math.min(1, Math.max(0, t)), ship.wide) + Math.abs(Math.sin(ship.roll)) * ship.tall * 0.4);
      const slide = -Math.sin(ship.roll) * ship.tall * 0.35;
      obstacles.push({ x: ship.x + sin * d + cos * slide, z: ship.z + cos * d - sin * slide, r, top });
    }
  });
  // Des conteneurs tombés par-dessus bord : à demi enfouis, on roule dessus.
  const rng = seeded(4471);
  const spill = new Batch(rng);
  for (const [x, z] of [[-96, 962], [-112, 1046], [-30, 1042], [-205, 1060], [-262, 1050], [14, 962], [-186, 1160], [60, 1096]]) {
    crate(spill, rng, [x, heightAt(x, z) - 0.7, z], [wobble(rng) * 0.25, rng() * 6.28, wobble(rng) * 0.35]);
  }
  group.add(spill.build());
}
