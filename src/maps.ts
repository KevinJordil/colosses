import { lieOf, newLie, PLAY_RADIUS } from './areas';
import { EXTENT, GRID, SIDE } from './grid';
import { smooth } from './noise';
import { seeded } from './random';
import { ROADS } from './roads';

/**
 * Toutes les cartes calculées au chargement. Rien que des nombres, et rien de three : des ouvriers les gravent à l'écart (baker.ts).
 * Aucune ne sert aux règles : ce n'est que du dessin.
 */
const SIZE = 1024;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Bruit fractal qui se répète sans couture. */
function tileable(cells: number, octaves: number, seed: number, ridged = false): Float32Array {
  const rng = seeded(seed);
  const out = new Float32Array(SIZE * SIZE);
  let amplitude = 1;
  for (let o = 0; o < octaves; o++) {
    const n = cells * 2 ** o;
    const lattice = Float32Array.from({ length: n * n }, () => rng());
    for (let y = 0; y < SIZE; y++) {
      const fy = (y / SIZE) * n;
      const iy = Math.floor(fy);
      const ty = fy - iy;
      const v = ty * ty * (3 - 2 * ty);
      const row = (iy % n) * n;
      const row2 = ((iy + 1) % n) * n;
      for (let x = 0; x < SIZE; x++) {
        const fx = (x / SIZE) * n;
        const ix = Math.floor(fx);
        const tx = fx - ix;
        const u = tx * tx * (3 - 2 * tx);
        const jx = (ix + 1) % n;
        const a = lattice[row + ix] * (1 - u) + lattice[row + jx] * u;
        const b = lattice[row2 + ix] * (1 - u) + lattice[row2 + jx] * u;
        const value = a * (1 - v) + b * v;
        out[y * SIZE + x] += amplitude * (ridged ? 1 - Math.abs(value * 2 - 1) : value);
      }
    }
    amplitude *= 0.55;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of out) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return out.map((v) => (v - lo) / (hi - lo));
}

/** R : grandes taches. V : grain. B : rayures. A : crevasses. */
function detail() {
  const broad = tileable(4, 6, 1);
  const grain = tileable(24, 4, 2);
  const cracks = tileable(8, 5, 3, true);
  const scratches = new Float32Array(SIZE * SIZE);
  const rng = seeded(4);
  for (let i = 0; i < 1500; i++) {
    let x = rng() * SIZE;
    let y = rng() * SIZE;
    const a = rng() * Math.PI * 2;
    const length = 8 + rng() ** 3 * 130;
    const strength = 0.35 + rng() * 0.65;
    for (let s = 0; s < length; s++) {
      x += Math.cos(a);
      y += Math.sin(a);
      scratches[((Math.floor(y) + SIZE * 4) % SIZE) * SIZE + ((Math.floor(x) + SIZE * 4) % SIZE)] = strength;
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = broad[i] * 255;
    data[i * 4 + 1] = grain[i] * 255;
    data[i * 4 + 2] = scratches[i] * 255;
    data[i * 4 + 3] = cracks[i] * 255;
  }
  return data;
}

/** Étale les valeurs : chaque niveau couvre autant de surface. Un seuil à 0,8 laisse alors exactement un cinquième de la tôle. */
function leveled(field: Float32Array): Float32Array {
  const BINS = 4096;
  const [lo, hi] = field.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const bin = (v: number) => Math.min(BINS - 1, ((v - lo) / (hi - lo)) * BINS) | 0;
  const rank = new Float32Array(BINS);
  for (const v of field) rank[bin(v)]++;
  for (let i = 1; i < BINS; i++) rank[i] += rank[i - 1];
  return field.map((v) => rank[bin(v)] / field.length);
}

/** Pavage d'éclats : chaque cellule a sa valeur, et son bord est franc. Se répète sans couture. */
function shards(out: Float32Array, cells: number, weight: number, seed: number) {
  const rng = seeded(seed);
  const [px, py, value] = [0, 1, 2].map(() => Float32Array.from({ length: cells * cells }, () => rng()));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const [fx, fy] = [(x / SIZE) * cells, (y / SIZE) * cells];
    const [ix, iy] = [fx | 0, fy | 0];
    let near = 9;
    let v = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const k = ((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells);
      const [dx, dy] = [ix + i + px[k] - fx, iy + j + py[k] - fy];
      const d = dx * dx + dy * dy;
      if (d < near) {
        near = d;
        v = value[k];
      }
    }
    out[y * SIZE + x] += v * weight;
  }
}

/** Usure de la tôle, sur trois mètres. R : écailles de peinture, à couper au seuil. V : coulures verticales. B : rayures fines. A : piqûres de rouille. */
function wear() {
  const flakes = tileable(10, 6, 21).map((v) => v * 1.5);
  shards(flakes, 44, 0.2, 22);
  shards(flakes, 128, 0.12, 23);
  const chips = leveled(flakes);
  const pits = leveled(tileable(96, 3, 24));
  const rng = seeded(25);
  // Coulures : chaque colonne naît quelque part, file vers le bas et se perd.
  const runs = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < 900; i++) {
    const [x0, y0, long, wide, force] = [rng() * SIZE, rng() * SIZE, SIZE * (0.06 + rng() ** 2 * 0.7), 1 + rng() ** 3 * 9, 0.25 + rng() * 0.75];
    let x = x0;
    for (let s = 0; s < long; s++) {
      x += (rng() - 0.5) * 0.35;
      const t = s / long;
      const half = wide * (1 - 0.55 * t);
      for (let o = -Math.ceil(half); o <= half; o++) {
        const k = ((((y0 - s) | 0) + SIZE) % SIZE) * SIZE + ((((x + o) | 0) + SIZE) % SIZE);
        runs[k] = Math.max(runs[k], force * (1 - t) * (1 - (Math.abs(o) / (half + 1)) ** 2) * Math.min(1, s / 6));
      }
    }
  }
  const lines = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < 520; i++) {
    // Par faisceaux : ce qui a frotté là n'a pas laissé qu'une seule trace.
    const [cx, cy, a, long] = [rng() * SIZE, rng() * SIZE, rng() * Math.PI, 14 + rng() ** 3 * 190];
    for (let n = 1 + rng() ** 2 * 6; n > 0; n--) {
      const t = a + (rng() - 0.5) * 0.12;
      let [x, y] = [cx + (rng() - 0.5) * 22, cy + (rng() - 0.5) * 22];
      const force = 0.3 + rng() * 0.7;
      for (let s = 0; s < long; s++, x += Math.cos(t), y += Math.sin(t)) {
        const [ix, iy] = [Math.floor(x), Math.floor(y)];
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = ((iy + j + SIZE * 2) % SIZE) * SIZE + ((ix + i + SIZE * 2) % SIZE);
          lines[k] = Math.max(lines[k], force * (1 - Math.abs(x - ix - i)) * (1 - Math.abs(y - iy - j)) * Math.sin((s / long) * Math.PI));
        }
      }
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = chips[i] * 255;
    data[i * 4 + 1] = Math.min(1, runs[i]) * 255;
    data[i * 4 + 2] = Math.min(1, lines[i]) * 255;
    data[i * 4 + 3] = pits[i] * 255;
  }
  return data;
}

/** Vagues par carreau dans la carte des rides. */
export const WAVES = 22;
/**
 * Les rides du vent. De vraies rides ne sont pas des sinus : elles bifurquent, s'arrêtent, se rejoignent en Y.
 * On additionne quelques dizaines d'ondes presque parallèles et on n'en garde que la phase : les bifurcations naissent toutes seules.
 * R, V : pente ; B : hauteur ; A : force de la ride à cet endroit.
 */
function ripples() {
  const N = 512;
  const rng = seeded(71);
  const [re, im] = [new Float32Array(N * N), new Float32Array(N * N)];
  for (let w = 0; w < 44; w++) {
    const kx = WAVES + Math.round((rng() + rng() + rng() - 1.5) * 5);
    const ky = Math.round((rng() + rng() + rng() - 1.5) * 9);
    const phase = rng() * 6.2832;
    const [cx, sx] = [Math.cos((kx * 6.2832) / N), Math.sin((kx * 6.2832) / N)];
    for (let y = 0; y < N; y++) {
      const start = phase + (ky * y * 6.2832) / N;
      let [c, s] = [Math.cos(start), Math.sin(start)];
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        re[i] += c;
        im[i] += s;
        const t = c * cx - s * sx;
        s = c * sx + s * cx;
        c = t;
      }
    }
  }
  const SIZE = 1024;
  const h = new Float32Array(SIZE * SIZE);
  const force = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const [i, j] = [x >> 1, y >> 1];
    const [u, v] = [(x & 1) * 0.5, (y & 1) * 0.5];
    const [a, b, c, d] = [j * N + i, j * N + ((i + 1) % N), ((j + 1) % N) * N + i, ((j + 1) % N) * N + ((i + 1) % N)];
    const r = (re[a] * (1 - u) + re[b] * u) * (1 - v) + (re[c] * (1 - u) + re[d] * u) * v;
    const m = (im[a] * (1 - u) + im[b] * u) * (1 - v) + (im[c] * (1 - u) + im[d] * u) * v;
    const strong = Math.min(1, Math.hypot(r, m) / 6.5);
    let f = Math.atan2(m, r) / 6.2832;
    f -= Math.floor(f);
    // Longue montée au vent, chute courte, crête à peine arrondie.
    const [p, q] = [f / 0.68, (1 - f) / 0.32];
    const soft = Math.max(0, 0.3 - Math.abs(p - q)) / 0.3;
    const t = Math.min(p, q) - soft * soft * 0.075;
    const k = y * SIZE + x;
    force[k] = strong * strong * (3 - 2 * strong);
    h[k] = (t * t * (3 - 2 * t) * 0.6 + t * 0.4) * force[k];
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  // Une ride fait 46 pixels de long ; sa hauteur vaut un douzième de sa longueur.
  const steep = (SIZE / WAVES / 12) * 0.5;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = y * SIZE + x;
    const dx = (h[y * SIZE + ((x + 1) % SIZE)] - h[y * SIZE + ((x + SIZE - 1) % SIZE)]) * steep;
    const dy = (h[((y + 1) % SIZE) * SIZE + x] - h[((y + SIZE - 1) % SIZE) * SIZE + x]) * steep;
    data[k * 4] = clamp(127.5 + dx * 127.5, 0, 255);
    data[k * 4 + 1] = clamp(127.5 + dy * 127.5, 0, 255);
    data[k * 4 + 2] = h[k] * 255;
    data[k * 4 + 3] = force[k] * 255;
  }
  return data;
}

/** Des cailloux et du gravier, semés sur quatre mètres. R, V : pente ; B : caillou ou sable ; A : teinte de chacun, ou grain du sable. */
function pebbles() {
  const N = 1024;
  const rng = seeded(72);
  const h = new Float32Array(N * N);
  const [stone, tint] = [new Float32Array(N * N), new Float32Array(N * N)];
  for (let i = 0; i < N * N; i++) tint[i] = rng();
  for (let n = 0; n < 5200; n++) {
    const r = 1.6 + rng() ** 7 * 15;
    const [cx, cy, turn, squash, shade] = [rng() * N, rng() * N, rng() * 6.28, 0.55 + rng() * 0.45, rng()];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [a, b, e] = [rng() * 6.28, rng() * 6.28, 0.1 + rng() * 0.12];
    const reach = Math.ceil(r * 1.4);
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
      const [u, v] = [(i * c + j * s) / r, (j * c - i * s) / (r * squash)];
      const angle = Math.atan2(v, u);
      const d = Math.hypot(u, v) * (1 + e * Math.sin(angle * 3 + a) + e * 0.7 * Math.sin(angle * 5 + b));
      if (d > 1) continue;
      const k = ((Math.floor(cy + j) + N) % N) * N + ((Math.floor(cx + i) + N) % N);
      const top = Math.min(0.75, Math.sqrt(1 - d * d)) * r * squash * 0.62;
      if (top <= h[k]) continue;
      h[k] = top;
      stone[k] = Math.min(1, (1 - d) * 5);
      tint[k] = shade * 0.85 + tint[k] * 0.15;
    }
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    const dx = (h[y * N + ((x + 1) % N)] - h[y * N + ((x + N - 1) % N)]) * 0.5;
    const dy = (h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x]) * 0.5;
    data[k * 4] = clamp(127.5 + dx * 90, 0, 255);
    data[k * 4 + 1] = clamp(127.5 + dy * 90, 0, 255);
    data[k * 4 + 2] = stone[k] * 255;
    data[k * 4 + 3] = tint[k] * 255;
  }
  return data;
}

/**
 * Le relief déjà éclairé : R, V la pente lissée, B le plein soleil (les dunes portent ombre, le soleil ne bouge pas), A les creux.
 * Un point tous les deux mètres, mélangé d'un point à l'autre : plus aucune facette, même tout au loin.
 */
function lit(heights: Float32Array, { x: sx, y: sy, z: sz }: { x: number; y: number; z: number }) {
  const flat = Math.hypot(sx, sz);
  const rise = (sy / flat) * GRID;
  const [ux, uz] = [sx / flat, sz / flat];
  const steps: { i: number; j: number; drop: number; soft: number }[] = [];
  for (let d = 1.5; d < 150; d *= 1.32) steps.push({ i: Math.round(ux * d), j: Math.round(uz * d), drop: rise * d, soft: 1 / (0.5 + d * GRID * 0.045) });
  const half = Float32Array.from({ length: SIDE * SIDE }, () => 1);
  const data = new Uint8Array(SIDE * SIDE * 4);
  const last = SIDE - 1;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const k = j * SIDE + i;
    const h = heights[k];
    let hidden = 0;
    for (const s of steps) {
      const [a, b] = [i + s.i, j + s.j];
      if (a < 0 || b < 0 || a > last || b > last) break;
      const over = (heights[b * SIDE + a] - h - s.drop) * s.soft;
      if (over > hidden) if ((hidden = over) > 1) break;
    }
    half[k] = 1 - Math.min(1, hidden);
  }
  const at = (i: number, j: number) => heights[Math.min(last, Math.max(0, j)) * SIDE + Math.min(last, Math.max(0, i))];
  // La racine donne plus de finesse aux pentes douces, celles que le soleil rasant montre le plus.
  const pack = (v: number) => 127.5 + Math.sign(v) * Math.sqrt(Math.min(1, Math.abs(v) / 2.5)) * 127.5;
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const k = j * SIDE + i;
    const [l, r, b, t] = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)];
    const wide = (at(i - 6, j) + at(i + 6, j) + at(i, j - 6) + at(i, j + 6)) * 0.25 - heights[k];
    const [p, q] = [Math.max(0, i - 1), Math.min(last, i + 1)];
    const [m, n] = [Math.max(0, j - 1) * SIDE, Math.min(last, j + 1) * SIDE];
    data[k * 4] = pack((r - l) / (2 * GRID));
    data[k * 4 + 1] = pack((t - b) / (2 * GRID));
    data[k * 4 + 2] = (half[k] * 2 + half[j * SIDE + p] + half[j * SIDE + q] + half[m + i] + half[n + i]) * 42.5;
    data[k * 4 + 3] = clamp(0.5 + wide * 0.16, 0, 1) * 255;
  }
  return data;
}

/** Côté d'un texel de la carte des zones. */
const ZONE = 4;
export const ZONES = (EXTENT * 2) / ZONE;

/** La carte des zones : sel, hautes dunes, ferraille, roche. */
function zones() {
  const data = new Uint8Array(ZONES * ZONES * 4);
  const l = newLie();
  for (let j = 0; j < ZONES; j++) for (let i = 0; i < ZONES; i++) {
    lieOf((i + 0.5) * ZONE - EXTENT, (j + 0.5) * ZONE - EXTENT, l);
    const k = (j * ZONES + i) * 4;
    data[k] = Math.max(l.salt, l.port * 0.36) * 255;
    data[k + 1] = l.dunes * 255;
    data[k + 2] = Math.max(l.scrap, l.hole * 0.9) * 255;
    data[k + 3] = Math.max(l.stacks * 0.42, l.bank * 0.3, l.pit * (1 - l.hole) * 0.62, smooth(l.deep * l.gash, 0, 8), Math.min(1, l.rock / 4), l.rim > 0 ? 0.5 + l.rim * 0.5 : 0) * 255;
  }
  return data;
}
/** Les routes : écart à l'axe, présence, et avancée pour les tirets de peinture. */
function roads() {
  const data = new Uint8Array(SIDE * SIDE * 4);
  const best = new Float32Array(SIDE * SIDE).fill(1e9);
  const n = Math.ceil(18 / GRID);
  for (const { path } of ROADS) for (const [cx, cz] of path.points) {
    const [i0, j0] = [Math.round((cx + EXTENT) / GRID), Math.round((cz + EXTENT) / GRID)];
    for (let j = Math.max(0, j0 - n); j <= Math.min(SIDE - 1, j0 + n); j++) for (let i = Math.max(0, i0 - n); i <= Math.min(SIDE - 1, i0 + n); i++) {
      const cell = j * SIDE + i;
      const near = path.near(i * GRID - EXTENT, j * GRID - EXTENT);
      if (!near || Math.abs(near.d) >= best[cell]) continue;
      best[cell] = Math.abs(near.d);
      const edge = smooth(Math.hypot(i * GRID - EXTENT, j * GRID - EXTENT), PLAY_RADIUS - 8, PLAY_RADIUS - 50);
      const phase = (near.along / 22) % 1;
      data[cell * 4] = 127.5 + clamp(near.d / 16, -1, 1) * 127.5;
      data[cell * 4 + 1] = smooth(Math.abs(near.d), 17, 12) * edge * 255;
      data[cell * 4 + 2] = Math.abs(phase * 2 - 1) * 255;
      data[cell * 4 + 3] = 255;
    }
  }
  return data;
}

const TILE = 256;
/**
 * Quatre volutes, sculptées une fois : un tas de boules fondues ensemble, vues de face, puis rongées au bord.
 * R, V : pente de la surface. B : creux où la lumière entre mal. A : épaisseur.
 */
function volutes() {
  const side = TILE * 2;
  const data = new Uint8Array(side * side * 4);
  const rng = seeded(1861);
  const cells = Float32Array.from({ length: 64 * 64 }, () => rng());
  const grain = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
    const c = (a: number, b: number) => cells[((b & 63) << 6) | (a & 63)];
    return (c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - v) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * v;
  };
  const cloud = (x: number, y: number) => grain(x, y) * 0.5 + grain(x * 2.1 + 9, y * 2.1) * 0.27 + grain(x * 4.3, y * 4.3 + 5) * 0.15 + grain(x * 8.9 + 3, y * 8.9) * 0.08;
  for (let tile = 0; tile < 4; tile++) {
    const high = new Float32Array(TILE * TILE);
    const balls = Array.from({ length: 58 }, (_, i) => {
      const a = i * 2.39996 + rng();
      const d = Math.sqrt(i / 58) * 0.6 * (0.8 + rng() * 0.3);
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, z: (rng() - 0.35) * 0.3 * (1 - d), r: (0.15 + rng() ** 2 * 0.27) * (1.12 - d * 0.75) };
    });
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      // Le bruit tord la grille : les boules ne sont plus rondes.
      const [u, v] = [(x + 0.5) / TILE * 2 - 1, (y + 0.5) / TILE * 2 - 1];
      const px = u + (cloud(u * 5 + tile * 11, v * 5 + 3) - 0.5) * 0.26;
      const py = v + (cloud(u * 5 + 31, v * 5 + tile * 7) - 0.5) * 0.26;
      let top = 0;
      for (const b of balls) {
        const [dx, dy] = [px - b.x, py - b.y];
        const q = b.r * b.r - dx * dx - dy * dy;
        if (q <= 0) continue;
        const z = b.z + 0.22 + Math.sqrt(q);
        // Un maximum adouci : les creux restent nets sans devenir des traits.
        const k = Math.max(0, 0.05 - Math.abs(top - z)) / 0.05;
        top = Math.max(top, z) + k * k * 0.0125;
      }
      high[y * TILE + x] = top * (0.84 + 0.32 * cloud(u * 5 + 5, v * 5 + tile * 3)) * Math.min(1, Math.max(0, (0.985 - Math.hypot(u, v)) * 7));
    }
    const at = (x: number, y: number) => high[Math.min(TILE - 1, Math.max(0, y)) * TILE + Math.min(TILE - 1, Math.max(0, x))];
    // Moyenne large, pour savoir ce qui est en creux.
    const soft = new Float32Array(TILE * TILE);
    const row = new Float32Array(TILE * TILE);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) for (let k = -4; k <= 4; k++) row[y * TILE + x] += at(x + k * 3, y) / 9;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) for (let k = -4; k <= 4; k++) soft[y * TILE + x] += row[Math.min(TILE - 1, Math.max(0, y + k * 3)) * TILE + x] / 9;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const h = at(x, y);
      const [gx, gy] = [(at(x + 3, y) - at(x - 3, y)) * 14, (at(x, y + 3) - at(x, y - 3)) * 14];
      const n = Math.hypot(gx, gy, 1);
      const o = ((y + (tile >> 1) * TILE) * side + x + (tile & 1) * TILE) * 4;
      data[o] = (-gx / n) * 127 + 128;
      data[o + 1] = (-gy / n) * 127 + 128;
      data[o + 2] = Math.min(255, Math.max(0, 150 + (h - soft[y * TILE + x]) * 1100));
      data[o + 3] = Math.min(255, h * 430);
    }
  }
  return data;
}

export const MAPS = { detail, wear, ripples, pebbles, lit, zones, roads, volutes };
export type MapName = keyof typeof MAPS;
