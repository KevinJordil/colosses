import { pick, wobble, type Rng } from '../random';
import type { V3 } from '../parts';
import { shard } from './rubble';
import { car, type Skin } from './car';
import { place, type Mason } from './mason';
import { stuff, type Stuff } from './matter';

/** Couleurs passées au soleil. Rien de vif : c'est le désert qui commande. */
export const CONCRETE = [stuff('beton', '#a3967f', 0.5), stuff('beton', '#948a77', 0.55), stuff('beton', '#ab9f8b', 0.45), stuff('beton', '#867d6d', 0.6)];
export const PAINTS = ['#c4ae84', '#b58355', '#94a08a', '#b48a78', '#8197a0', '#bfb5a2', '#a8794a'];
export const PAPERS = ['#8f6a4a', '#7c8a6c', '#9c7f86', '#b39a62', '#6d8288', '#a35c46', '#b7a78e', '#5f7a76'];
export const BRICKS = ['#7d4a38', '#6c4033', '#85553f'];
export const REBAR = stuff('acier', '#5a3a26', 0.95);
export const STEEL = stuff('acier', '#5d5148', 0.62);
export const ZINC = stuff('tole', '#8d8c86', 0.45);
export const GLASS = stuff('verre', '#4f5f52', 0.5);
/** Entier mais étoilé. */
const CRACKED = stuff('verre', '#4f5f52', 0.5, 1);
export const TAR = stuff('goudron', '#3a3733', 0.5);
export const WOOD = stuff('tissu', '#6d5238', 0.5);
export const BLACK = stuff('tissu', '#191715', 0.3);

/** Des fers qui dépassent d'une cassure, le long d'une ligne. */
export function rebars(b: Mason, a: V3, c: V3, way: V3, count: number, long = 1.1) {
  const { rng } = b;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.3 + rng() * 0.4) / count;
    const l = Math.hypot(...way);
    b.bar([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t], [way[0] / l + wobble(rng) * 0.25, way[1] / l + wobble(rng) * 0.2, way[2] / l + wobble(rng) * 0.25], long * (0.4 + rng() * 0.9), REBAR, 0.024);
  }
}

/**
 * Un carreau, coin bas gauche en (x, y). `hit` : 0 entier, 1 presque tout parti. Le verre casse en étoile autour du choc,
 * et ce qui reste tient dans le mastic : jamais une coupe droite d'un coin à l'autre.
 */
export function tile(b: Mason, x: number, y: number, w: number, h: number, hit = 0) {
  const { rng } = b;
  // Posés à la main : chacun penche un peu, donc chacun renvoie un autre bout de ciel.
  const [lean, turn] = [wobble(rng) * 0.012, wobble(rng) * 0.012];
  const at = (u: number, v: number): V3 => [x + u * w, y + v * h, (v - 0.5) * lean + (u - 0.5) * turn];
  if (hit <= 0) return b.flat([at(0, 0), at(1, 0), at(1, 1), at(0, 1)], [[0, 0], [w, 0], [w, h], [0, h]], [0, 1, 2, 0, 2, 3], w, h, rng() < 0.12 ? CRACKED : GLASS);
  const [cx, cy] = [0.3 + rng() * 0.4, 0.35 + rng() * 0.45];
  const rim: [number, number][] = [];
  for (const [u0, v0, u1, v1, n] of [[0, 0, 1, 0, 2], [1, 0, 1, 1, 3], [1, 1, 0, 1, 2], [0, 1, 0, 0, 3]]) for (let i = 0; i < n; i++) {
    const t = (i + (i ? wobble(rng) * 0.7 : 0)) / n;
    rim.push([u0 + (u1 - u0) * t, v0 + (v1 - v0) * t]);
  }
  // Une dent longue, une courte ; par endroits, plus rien que le mastic.
  // Le verre tient mieux d'un côté : là il en reste la moitié du carreau, en face presque rien.
  const side = rng() * 6.283;
  const deep = rim.map(([u, v]) => {
    const kept = 0.5 + 0.5 * Math.cos(Math.atan2(v - 0.5, u - 0.5) - side);
    return Math.min(0.92, 0.05 + (1.05 - hit * 0.75) * kept ** 1.6 * (0.55 + 0.45 * rng()) + (rng() < 0.2 ? 0.22 * rng() : 0));
  });
  const bare = (Math.round(((side + Math.PI) / 6.283) * rim.length - rng() * 3) + 3 * rim.length) % rim.length;
  const gap = Math.floor(hit * (1 + rng() * 6));
  for (let i = 0; i < rim.length; i++) {
    if ((i - bare + rim.length) % rim.length < gap) continue;
    const j = (i + 1) % rim.length;
    const [p, q] = [rim[i], rim[j]];
    const into = ([u, v]: [number, number], t: number): [number, number] => [u + (cx - u) * t, v + (cy - v) * t];
    const four = [p, q, into(q, deep[j]), into(p, deep[i])];
    b.flat(four.map(([u, v]) => at(u, v)), four.map(([u, v]) => [u * w, v * h]), [0, 1, 2, 0, 2, 3], w, h, GLASS);
  }
}

/** Une verrière : `cols` × `rows` petits carreaux dans des fers fins, coin bas gauche en 0. Les pierres sont tombées par endroits, pas partout. */
export function glazing(b: Mason, w: number, h: number, cols: number, rows: number, frame: Stuff, lost = 0.42) {
  const { rng } = b;
  const [cw, ch] = [w / cols, h / rows];
  // Un fer sur quatre ou cinq est un vrai montant, les autres sont des petits bois.
  const main = Math.max(2, Math.round(cols / Math.max(1, Math.round(cols / 4.5))));
  for (let k = 0; k <= cols; k++) {
    const big = k % main === 0 || k === cols;
    // Quelques petits bois se sont tordus quand le verre est parti.
    if (big) b.box(0.06, h, 0.09, frame, [k * cw, h / 2, 0], undefined, 'yY');
    else if (rng() < 0.93) b.box(0.026, h, 0.045, frame, [k * cw, h / 2, 0], rng() < 0.12 ? [wobble(rng) * 0.02, 0, wobble(rng) * 0.02] : undefined, 'yY');
  }
  for (let r = 0; r <= rows; r++) {
    const edge = r === 0 || r === rows;
    b.box(w, edge ? 0.07 : 0.026, edge ? 0.09 : 0.045, frame, [w / 2, r * ch, edge ? 0 : 0.004], undefined, 'xX');
  }
  const blows = Array.from({ length: 2 + Math.floor(rng() * 2) }, () => [rng() * cols, rng() * rows, 0.9 + rng() * 1.6]);
  const patched = Math.floor(rng() * cols * rows * 1.4);
  for (let k = 0; k < cols; k++) for (let r = 0; r < rows; r++) {
    const [x, y] = [k * cw + 0.012, r * ch + 0.012];
    if (k * rows + r === patched) {
      // Bouché à la va-vite : une tôle trop grande, ou deux planches.
      if (rng() < 0.5) b.box(cw * 1.15, ch * 1.08, 0.02, ZINC, [x + cw / 2, y + ch / 2, 0.05], [0, 0, wobble(rng) * 0.06], 'z');
      else for (const s of [0.27, 0.72]) b.box(cw * 1.25, ch * 0.38, 0.025, WOOD, [x + cw / 2, y + ch * s, 0.05], [0, 0, wobble(rng) * 0.09], 'z');
      continue;
    }
    let near = 0;
    for (const [bx, by, br] of blows) near = Math.max(near, 1 - Math.hypot(k + 0.5 - bx, r + 0.5 - by) / br);
    const fate = rng() - near * 0.75;
    if (fate < lost * 0.62) continue;
    tile(b, x, y, cw - 0.024, ch - 0.024, fate < lost ? 0.35 + rng() * 0.65 : 0);
  }
}

/** Une fenêtre morte dans son trou : coin bas gauche en 0, plan z = 0. Cadre, éclats, planches ou store. */
export function pane(b: Mason, w: number, h: number, frame: Stuff, fate = b.rng()) {
  const { rng } = b;
  if (fate < 0.24) return;
  const t = 0.07;
  if (fate > 0.9) {
    // Condamnée avec des planches.
    for (let i = 0; i < 3; i++) b.box(w * 1.15, 0.2, 0.05, WOOD, [w / 2, h * (0.2 + i * 0.3), 0.14], [0, 0, wobble(rng) * 0.16], 'z');
    return;
  }
  if (fate > 0.76) {
    // Store à demi baissé, de travers.
    const down = h * (0.25 + rng() * 0.6);
    b.box(w - 0.04, down, 0.05, stuff('tole', pick(rng, ['#9a917e', '#7d8478', '#a08a68']), 0.55, 1), [w / 2, h - down / 2, 0.02], [0, 0, rng() < 0.4 ? wobble(rng) * 0.08 : 0], 'Y');
    return;
  }
  for (const x of [t / 2, w - t / 2]) b.box(t, h, t, frame, [x, h / 2, 0], undefined, 'yY');
  for (const y of [t / 2, h - t / 2]) b.box(w, t, t, frame, [w / 2, y, 0], undefined, 'xX');
  if (w > 1.1) b.box(t, h, t * 0.8, frame, [w / 2, h / 2, 0], undefined, 'yY');
  const half = w > 1.1 ? w / 2 : w;
  for (let k = 0; k * half < w - 0.1; k++) {
    const roll = rng();
    const x = k * half;
    if (roll < 0.75) tile(b, x + t, t, half - t * 1.5, h - t * 2, roll < 0.28 ? 0 : 0.45 + rng() * 0.55);
  }
  if (rng() < 0.16) {
    // Un reste de rideau.
    const x = rng() < 0.5 ? 0.05 : w * 0.6;
    const c = stuff('tissu', pick(rng, ['#8d6a56', '#94876d', '#6b7672']), 0.6);
    b.quad([x, h * (0.1 + rng() * 0.3), -0.12], [x + w * 0.3, h * (0.05 + rng() * 0.3), -0.2], [x + w * 0.36, h, -0.12], [x, h, -0.12], c, true);
  }
}

/** Garde-corps en fer : une lisse et des barreaux, avec des manques. */
export function railing(b: Mason, w: number, at: V3, m: Stuff, h = 1, step = 0.42) {
  const { rng } = b;
  b.at(place(...at), () => {
    b.box(w, 0.06, 0.06, m, [0, h, 0], [0, 0, wobble(rng) * 0.02]);
    b.box(w, 0.04, 0.04, m, [0, 0.12, 0]);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += step) if (rng() < 0.86) b.beam([x, 0, 0], [x + wobble(rng) * 0.05, h, wobble(rng) * 0.04], 0.03, m, 3);
  });
}

/** Un tas de décombres posé au sol : blocs, dalles couchées, fers. */
export function pile(b: Mason, rx: number, rz: number, h: number, count: number, m: Stuff[]) {
  const { rng } = b;
  for (let i = 0; i < count; i++) {
    const a = rng() * 6.283;
    const r = Math.sqrt(rng());
    const y = h * (1 - r) * (0.4 + rng() * 0.6);
    const s = (0.35 + rng() ** 2 * 1.5) * (0.6 + h * 0.22);
    b.at(place(Math.sin(a) * r * rx, y, Math.cos(a) * r * rz, rng() * 6.28, wobble(rng) * 0.7, wobble(rng) * 0.7), () => shard(b, s * (0.8 + rng()), s * (0.16 + rng() * 0.4), s * (0.6 + rng() * 0.6), pick(rng, m)));
    if (i % 5 === 0) b.bar([Math.sin(a) * r * rx, y, Math.cos(a) * r * rz], [wobble(rng), 0.8, wobble(rng)], 1 + rng(), REBAR);
  }
}

/** Une voiture morte, sur ses jantes. */
export function wreck(b: Mason, at: V3, yaw: number, lean = 0) {
  const { rng } = b;
  const paint = stuff('acier', pick(rng, ['#7a4b32', '#5d6a6c', '#8a7a55', '#6b3428', '#777a72']), 0.72);
  const mats: Record<Skin, Stuff> = { paint, rust: REBAR, dark: BLACK, rubber: BLACK, iron: STEEL, cloth: stuff('tissu', '#5b4a3c', 0.8) };
  b.at(place(at[0], at[1], at[2], yaw, wobble(rng) * 0.05, lean), () => car({
    shell: (grid, skin) => b.skin(grid, mats[skin]),
    box: (w, h, d, skin, pos, rot) => b.box(w, h, d, mats[skin], pos, rot),
    rod: (from, to, r, skin) => b.beam(from, to, r * 2, mats[skin], 5),
    wheel: (r, w, skin, pos) => b.tube(r, r, w, mats[skin], pos, [0, 0, Math.PI / 2], 14),
  }, rng));
}

/** Un profilé en I, d'un point à un autre, l'âme dans le plan vertical. */
export function girder(b: Mason, a: V3, c: V3, h: number, w: number, m: Stuff) {
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const long = Math.hypot(d[0], d[1], d[2]);
  b.at(place((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, Math.atan2(d[0], d[2]), -Math.asin(d[1] / long)), () => {
    const t = Math.max(0.05, w * 0.12);
    b.box(t, h, long, m, [0, 0, 0], undefined, 'yYzZ');
    for (const s of [-1, 1]) b.box(w, t, long, m, [0, (s * h) / 2, 0]);
  });
}

/** Poteau en I vertical. */
export function post(b: Mason, x: number, z: number, y0: number, y1: number, w: number, m: Stuff, lean = 0) {
  b.at(place(x, y0, z, 0, 0, lean), () => {
    const h = y1 - y0;
    b.box(w * 0.14, h, w, m, [0, h / 2, 0], undefined, 'yYzZ');
    for (const s of [-1, 1]) b.box(w, h, w * 0.12, m, [0, h / 2, (s * w) / 2], undefined, 'y');
    b.box(w * 1.6, 0.1, w * 1.6, m, [0, 0.05, 0]);
  });
}

export const GLYPHS: Record<string, [number, number, number, number][]> = {
  A: [[0, 0, 0.5, 2], [0.5, 2, 1, 0], [0.2, 0.8, 0.8, 0.8]], C: [[1, 2, 0, 2], [0, 2, 0, 0], [0, 0, 1, 0]], D: [[0, 0, 0, 2], [0, 2, 0.7, 2], [0.7, 2, 1, 1], [1, 1, 0.7, 0], [0.7, 0, 0, 0]],
  E: [[1, 2, 0, 2], [0, 2, 0, 0], [0, 0, 1, 0], [0, 1, 0.8, 1]], F: [[1, 2, 0, 2], [0, 2, 0, 0], [0, 1, 0.8, 1]], I: [[0.5, 0, 0.5, 2]], N: [[0, 0, 0, 2], [0, 2, 1, 0], [1, 0, 1, 2]],
  O: [[0, 0, 0, 2], [0, 2, 1, 2], [1, 2, 1, 0], [1, 0, 0, 0]], P: [[0, 0, 0, 2], [0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 0, 1]], R: [[0, 0, 0, 2], [0, 2, 1, 2], [1, 2, 1, 1], [1, 1, 0, 1], [0.4, 1, 1, 0]],
  S: [[1, 2, 0, 2], [0, 2, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]], T: [[0, 2, 1, 2], [0.5, 2, 0.5, 0]], U: [[0, 2, 0, 0], [0, 0, 1, 0], [1, 0, 1, 2]], '7': [[0, 2, 1, 2], [1, 2, 0.3, 0]],
};
/** De grosses lettres en tôle, dont certaines pendent ou manquent. Centré, posé à y = 0, face vers +z. */
export function letters(b: Mason, text: string, h: number, m: Stuff, deep = 0.16) {
  const { rng } = b;
  const w = h * 0.5;
  const pitch = w * 1.5;
  [...text].forEach((ch, i) => {
    const fate = rng();
    if (fate < 0.14 || !GLYPHS[ch]) return;
    b.at(place((i - (text.length - 1) / 2) * pitch - w / 2, fate > 0.86 ? -h * 0.15 : 0, 0, 0, 0, fate > 0.86 ? -0.35 : wobble(rng) * 0.02), () => {
      for (const [x0, y0, x1, y1] of GLYPHS[ch]) b.beam([x0 * w, (y0 * h) / 2, 0], [x1 * w, (y1 * h) / 2, 0], deep, m, 4, h * 0.13);
    });
  });
}

/** Un panneau de façade dont il ne reste qu'un morceau : bord en dents, fers à nu. Coin bas gauche en 0. */
export function shorn(b: Mason, w: number, h: number, thick: number, m: Stuff, left: number, right: number) {
  const { rng } = b;
  const n = 8;
  const edge = Array.from({ length: n + 1 }, (_, i): [number, number] => [(i / n) * w, Math.min(h, Math.max(0.15, left + (right - left) * (i / n) + wobble(rng) * 0.42))]);
  // Le contour se dessine à plat, puis se dresse.
  b.at(place(0, 0, thick / 2, 0, Math.PI / 2), () => b.slab([[0, 0], [w, 0], ...edge.reverse()].map(([x, y]): [number, number] => [x, -y]), thick, m, 0));
  for (const [x, y] of edge) if (y < h - 0.1 && rng() < 0.7) b.bar([x, y - 0.05, 0], [wobble(rng) * 0.4, 1, 0.3 + wobble(rng) * 0.6], 0.3 + rng() * 0.8, REBAR, 0.014);
}

export const jag = (rng: Rng, amount: number) => (rng() - 0.5) * 2 * amount;
