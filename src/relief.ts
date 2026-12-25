import { mound } from './buildings/mounds';
import { lieOf, newLie, PLAY_RADIUS } from './areas';
import { WIND } from './materials';
import { mix, noise, smooth } from './noise';
import { ROAD_HALF, ROAD_REACH, ROADS } from './roads';

/**
 * Le relief du monde entier, calculé une fois au chargement, un point tous les deux mètres.
 * Le sol affiché passe par les mêmes points avec les mêmes triangles : une roue posée sur `heightAt` touche le sable, exactement.
 * Aucun hasard ici : tous les ordinateurs obtiennent le même désert.
 */
export const GRID = 2;
/** Demi-côté couvert ; au-delà, le plateau est plat. */
export const EXTENT = 1504;
export const SIDE = (EXTENT * 2) / GRID + 1;
/** Altitude du plateau, derrière la falaise. */
const PLATEAU = 60;
const VOID = PLAY_RADIUS + 200;

/** Dune vue de profil : longue montée au vent, chute raide derrière une crête nette. */
function dune(phase: number) {
  const f = phase - Math.floor(phase);
  const [a, b] = [f / 0.7, (1 - f) / 0.3];
  // La crête est à peine arrondie : plus fine que la grille, elle se verrait en dents de scie.
  const soft = Math.max(0, 0.26 - Math.abs(a - b)) / 0.26;
  const t = Math.min(a, b) - soft * soft * 0.065;
  return t * t * (1.6 - 0.6 * t);
}

const lie = newLie();
/** Le relief avant le passage des routes. */
function wild(x: number, z: number): number {
  const r = Math.sqrt(x * x + z * z);
  if (r > VOID) return PLATEAU;
  const l = lieOf(x, z, lie);
  let h = 0;
  if (l.rim < 1) {
    const along = x * WIND.x + z * WIND.y;
    const across = -x * WIND.y + z * WIND.x;
    const roll = (noise(x / 280 + 7, z / 280 + 3) - 0.5) * 20;
    const bend = noise(across / 105 + 3, along / 260) * 1.25;
    const big = dune(along / 165 + bend) * (5 + 20 * noise(x / 150 + 5, z / 150 + 9));
    const small = dune(along / 46 + noise(across / 38, along / 90) * 1.1 + 0.3) * 2.6 * noise(x / 80 + 2, z / 80);
    h = roll + big + small - 7;
    if (l.dunes > 0) {
      // Des vagues deux fois plus hautes, avec des couloirs plats entre elles.
      const crest = dune(along / 215 + noise(across / 190 + 11, along / 400 + 4) * 1.5 + 0.2);
      h = mix(h, roll * 0.4 + small - 3 + crest * (30 + 24 * noise(across / 120 + 21, along / 200)), l.dunes);
    }
    if (l.scrap > 0) h = mix(h, h * 0.3 - 2 + noise(x / 30 + 3, z / 30 + 17) ** 2 * 9, l.scrap);
    if (l.stacks > 0) h = mix(h, h * 0.4 + 2, l.stacks);
    // Le port : une mer partie, un fond de vase à peine ondulé.
    if (l.port > 0) h = mix(h, -7 + small * 0.25 + noise(x / 90 + 4, z / 90) * 2, l.port);
    if (l.pit > 0) h = mix(h, l.bowl + h * 0.18 * (1 - l.hole), l.pit);
    if (l.bank > 0) h = mix(h, h * 0.35 + 3, l.bank);
    // Le lac de sel est le point le plus bas : plat comme une table.
    if (l.salt > 0) h = mix(h, -9 + noise(x / 60, z / 60) * 0.5, l.salt);
    if (l.gash > 0) h -= l.gash * (l.deep + (h - 3) * smooth(l.deep, 5, 20) * 0.8);
    h += l.rock;
    // Un pierrier annonce la falaise.
    if (r > PLAY_RADIUS - 70) h = mix(h, h * 0.6 + 6, smooth(r, PLAY_RADIUS - 70, PLAY_RADIUS + 10));
  }
  if (!l.rim) return h;
  const top = PLATEAU + (noise(x / 130 + 9, z / 130) - 0.45) * 26 * smooth(r, VOID - 5, VOID - 90);
  return mix(h, top, l.rim);
}

/** Longueur sur laquelle une route lisse les bosses, et sa pente la plus forte dans la faille. */
const EVEN = 34;
const RAMP = 0.27;

function build(): Float32Array {
  const heights = new Float32Array(SIDE * SIDE);
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) heights[j * SIDE + i] = wild(i * GRID - EXTENT, j * GRID - EXTENT);
  // Les routes coupent les dunes en douceur : on ne grimpe pas chaque bosse, et on les voit de loin.
  const sum = new Float32Array(SIDE * SIDE);
  const weight = new Float32Array(SIDE * SIDE);
  const most = new Float32Array(SIDE * SIDE);
  for (const { path } of ROADS) {
    const { points, long } = path;
    const raw = points.map(([x, z]) => wild(x, z));
    const level = raw.map((_, i) => {
      let [total, share] = [0, 0];
      for (let k = Math.max(0, i - 12); k <= Math.min(points.length - 1, i + 12); k++) {
        const w = Math.exp(-(((long[k] - long[i]) / EVEN) ** 2));
        total += raw[k] * w;
        share += w;
      }
      return total / share;
    });
    // Au fond de la faille, la route suit le fond ; elle y descend par une rampe taillée dans la paroi.
    points.forEach(([x, z], i) => {
      const l = lieOf(x, z, lie);
      if (l.gash < 0.98 || l.deep < 10) return;
      for (let k = 0; k < points.length; k++) level[k] = Math.min(level[k], raw[i] + 0.2 + RAMP * Math.abs(long[k] - long[i]));
    });
    const done = new Set<number>();
    for (const [cx, cz] of points) {
      const [i0, j0] = [Math.round((cx + EXTENT) / GRID), Math.round((cz + EXTENT) / GRID)];
      const n = Math.ceil(ROAD_REACH / GRID);
      for (let j = Math.max(0, j0 - n); j <= Math.min(SIDE - 1, j0 + n); j++) for (let i = Math.max(0, i0 - n); i <= Math.min(SIDE - 1, i0 + n); i++) {
        const cell = j * SIDE + i;
        if (done.has(cell)) continue;
        done.add(cell);
        const near = path.near(i * GRID - EXTENT, j * GRID - EXTENT);
        if (!near) continue;
        const w = 1 - smooth(Math.abs(near.d), ROAD_HALF + 3, ROAD_REACH);
        if (w <= 0) continue;
        // Entre deux bornes, la chaussée monte en ligne droite.
        let k = Math.min(points.length - 2, Math.floor((near.along / path.length) * (points.length - 1)));
        while (k > 0 && long[k] > near.along) k--;
        while (k < points.length - 2 && long[k + 1] < near.along) k++;
        const at = mix(level[k], level[k + 1], (near.along - long[k]) / (long[k + 1] - long[k] || 1));
        // À un croisement, chacune fait la moitié du chemin.
        const pull = w * w;
        sum[cell] += at * pull;
        weight[cell] += pull;
        most[cell] = Math.max(most[cell], w);
      }
    }
  }
  for (let j = 0; j < SIDE; j++) for (let i = 0; i < SIDE; i++) {
    const cell = j * SIDE + i;
    if (!most[cell]) continue;
    const edge = smooth(Math.hypot(i * GRID - EXTENT, j * GRID - EXTENT), PLAY_RADIUS + 14, PLAY_RADIUS - 30);
    heights[cell] = mix(heights[cell], sum[cell] / weight[cell], most[cell] * edge);
  }
  return heights;
}

export const heights = build();

/** Altitude du sable. C'est la référence pour tout ce qui roule, marche ou tombe. Congères et gravats des bâtiments s'y ajoutent. */
export const heightAt = (x: number, z: number): number => bareHeight(x, z) + mound(x, z);
function bareHeight(x: number, z: number): number {
  const gx = (x + EXTENT) / GRID;
  const gz = (z + EXTENT) / GRID;
  if (!(gx >= 0 && gz >= 0 && gx < SIDE - 1 && gz < SIDE - 1)) return PLATEAU;
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const [u, v] = [gx - i, gz - j];
  const k = j * SIDE + i;
  const a = heights[k];
  const d = heights[k + SIDE + 1];
  // Chaque case est coupée en deux, de (0,0) à (1,1), comme le sol affiché.
  if (u > v) {
    const b = heights[k + 1];
    return a + u * (b - a) + v * (d - b);
  }
  const c = heights[k + SIDE];
  return a + v * (c - a) + u * (d - c);
}

/** Pente du terrain dans une direction : 1, c'est 45 degrés en montée. */
export function gradeAt(x: number, z: number, dx: number, dz: number, over = 6) {
  return (heightAt(x + dx * over, z + dz * over) - heightAt(x, z)) / over;
}
