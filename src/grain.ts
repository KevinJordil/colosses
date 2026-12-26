import * as THREE from 'three';
import { EXTENT, GRID, heights, SIDE } from './relief';
import { seeded } from './random';
import { air } from './materials';

/**
 * Les cartes du sable, calculées une fois au chargement.
 * Aucune ne sert aux règles : ce n'est que du dessin.
 */

function finish(texture: THREE.DataTexture) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/** Vagues par carreau dans la carte des rides. */
export const WAVES = 22;
/**
 * Les rides du vent. De vraies rides ne sont pas des sinus : elles bifurquent, s'arrêtent, se rejoignent en Y.
 * On additionne quelques dizaines d'ondes presque parallèles et on n'en garde que la phase : les bifurcations naissent toutes seules.
 * R, V : pente ; B : hauteur ; A : force de la ride à cet endroit.
 */
function ripples(): THREE.DataTexture {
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
    data[k * 4] = THREE.MathUtils.clamp(127.5 + dx * 127.5, 0, 255);
    data[k * 4 + 1] = THREE.MathUtils.clamp(127.5 + dy * 127.5, 0, 255);
    data[k * 4 + 2] = h[k] * 255;
    data[k * 4 + 3] = force[k] * 255;
  }
  return finish(new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat));
}

/** Des cailloux et du gravier, semés sur quatre mètres. R, V : pente ; B : caillou ou sable ; A : teinte de chacun, ou grain du sable. */
function pebbles(): THREE.DataTexture {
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
    data[k * 4] = THREE.MathUtils.clamp(127.5 + dx * 90, 0, 255);
    data[k * 4 + 1] = THREE.MathUtils.clamp(127.5 + dy * 90, 0, 255);
    data[k * 4 + 2] = stone[k] * 255;
    data[k * 4 + 3] = tint[k] * 255;
  }
  return finish(new THREE.DataTexture(data, N, N, THREE.RGBAFormat));
}

/**
 * Le relief déjà éclairé : R, V la pente lissée, B le plein soleil (les dunes portent ombre, le soleil ne bouge pas), A les creux.
 * Un point tous les deux mètres, mélangé d'un point à l'autre : plus aucune facette, même tout au loin.
 */
function lit(): THREE.DataTexture {
  const { x: sx, y: sy, z: sz } = air.uSun.value;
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
    data[k * 4 + 3] = THREE.MathUtils.clamp(0.5 + wide * 0.16, 0, 1) * 255;
  }
  const texture = finish(new THREE.DataTexture(data, SIDE, SIDE, THREE.RGBAFormat));
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** À partager avec tout ce qui se couvre de sable. `EXTENT` et `GRID` disent comment lire `uLit`. */
export const grainMaps = {
  uRipples: { value: null as THREE.Texture | null },
  uPebbles: { value: null as THREE.Texture | null },
  uLit: { value: null as THREE.Texture | null },
};
export function grind() {
  grainMaps.uRipples.value ??= ripples();
  grainMaps.uPebbles.value ??= pebbles();
  grainMaps.uLit.value ??= lit();
}
/** Mètres couverts par un pixel de `uLit`, et son décalage. */
export const LIT = { extent: EXTENT, grid: GRID, side: SIDE };
