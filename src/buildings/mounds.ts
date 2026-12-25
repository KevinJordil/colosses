/**
 * Ce que les bâtiments ajoutent au relief : congères au pied des murs, tas de gravats où l'on peut rouler.
 * `heightAt` ajoute `mound(x, z)` : roues, pattes, caméra et poussière suivent sans rien savoir des bâtiments.
 * Ce fichier n'importe rien, pour pouvoir être lu par le relief.
 */
export interface Mound {
  x: number;
  z: number;
  /** Orientation, comme `rotation.y`. */
  cos: number;
  sin: number;
  rx: number;
  rz: number;
  h: number;
  /** De 0 à 1 : il monte pendant que le bâtiment descend. */
  grow: number;
}

const CELL = 32;
const SIDE = 80;
const HALF = (SIDE * CELL) / 2;
const grid: (Mound[] | undefined)[] = new Array(SIDE * SIDE);
let count = 0;

function each(m: Mound, act: (cell: number) => void) {
  const r = Math.max(m.rx, m.rz);
  const [i0, i1, j0, j1] = [m.x - r, m.x + r, m.z - r, m.z + r].map((v) => Math.min(SIDE - 1, Math.max(0, Math.floor((v + HALF) / CELL))));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) act(j * SIDE + i);
}

export function raise(x: number, z: number, yaw: number, rx: number, rz: number, h: number, grow = 1): Mound {
  const m: Mound = { x, z, cos: Math.cos(yaw), sin: Math.sin(yaw), rx, rz, h, grow };
  each(m, (c) => (grid[c] ??= []).push(m));
  count++;
  return m;
}

export function level(m: Mound) {
  each(m, (c) => {
    const i = grid[c]?.indexOf(m) ?? -1;
    if (i >= 0) grid[c]!.splice(i, 1);
  });
  count--;
}

/** Hauteur d'un tas, en ce point du monde. Doux partout : une machine y monte sans se coincer. */
export function rise(m: Mound, x: number, z: number) {
  const [dx, dz] = [x - m.x, z - m.z];
  const u = (dx * m.cos - dz * m.sin) / m.rx;
  const v = (dx * m.sin + dz * m.cos) / m.rz;
  const d = 1 - u * u - v * v;
  if (d <= 0) return 0;
  const lumpy = 0.88 + 0.12 * Math.sin(x * 0.43 + m.x) * Math.cos(z * 0.37 + m.z);
  return m.h * m.grow * d * d * (1.9 - 0.9 * d) * lumpy;
}

export function mound(x: number, z: number): number {
  if (!count) return 0;
  const i = Math.floor((x + HALF) / CELL);
  const j = Math.floor((z + HALF) / CELL);
  if (i < 0 || j < 0 || i >= SIDE || j >= SIDE) return 0;
  const near = grid[j * SIDE + i];
  if (!near) return 0;
  let h = 0;
  for (const m of near) h = Math.max(h, rise(m, x, z));
  return h;
}
