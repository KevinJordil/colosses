import * as THREE from 'three';
import { backHeight, hullAt, skinPoint } from './chassis';
import { weathered } from './materials';
import { Batch, DARK, IRON, matte, metal, Occlusion, placed, Quads, RUSTY, SCRAP, Surface, type V3 } from './parts';
import { pick, seeded, wobble, type Rng } from './random';

export type Level = 1 | 2 | 3;
/** Tailles du village. */
export const LEVELS: readonly Level[] = [1, 2, 3];

const PLANK = [matte('#3b2c20'), matte('#4a3a2b'), matte('#2c241e')];
const LAMPS: [string, number][] = [['#ff9a3a', 2.6], ['#ffb65c', 2.2], ['#ff7a22', 2.4], ['#ffc98a', 1.8], ['#38d6e0', 2], ['#e23bb0', 2.2]];
const lamp = (rng: Rng) => LAMPS[Math.floor(rng() ** 1.6 * LAMPS.length)];

function opening(b: Batch, rng: Rng, w: number, h: number, at: V3, ry: number) {
  b.at(placed(at, [0, ry, wobble(rng) * 0.05]), () => {
    b.box(w + 0.35, h + 0.35, 0.3, DARK, [0, 0, 0]);
    if (rng() < 0.72) {
      const [color, power] = lamp(rng);
      b.light(w, h, 0.12, color, power * (0.5 + rng() * 0.7), [0, 0, 0.14]);
    }
    const bars = Math.floor(rng() * 4);
    for (let i = 0; i < bars; i++) b.box(0.1, h + 0.2, 0.12, RUSTY, [-w / 2 + ((i + 0.5) * w) / bars, 0, 0.24]);
    if (rng() < 0.3) b.box(w * 1.1, 0.35, 0.12, pick(rng, PLANK), [0, wobble(rng) * h * 0.3, 0.3], [0, 0, wobble(rng) * 0.4]);
  });
}

interface Size {
  w: number;
  h: number;
  d: number;
}

/** Conteneur maritime cabossé. */
function container(b: Batch, rng: Rng, { w, h, d }: Size) {
  const mat = pick(rng, SCRAP);
  b.box(w - 0.4, h - 0.2, d - 0.4, DARK, [0, h / 2, 0]);
  for (const s of [-1, 1]) {
    b.sheet(d - 0.3, h - 0.4, mat, [s * (w / 2 - 0.14), h / 2, 0], [0, (s * Math.PI) / 2, 0]);
    b.sheet(w - 0.3, h - 0.4, mat, [0, h / 2, s * (d / 2 - 0.14)], [0, s > 0 ? 0 : Math.PI, 0]);
    for (const t of [-1, 1]) b.box(0.34, h, 0.34, mat, [s * (w / 2 - 0.05), h / 2, t * (d / 2 - 0.05)]);
    for (const y of [0.12, h - 0.1]) {
      b.box(0.3, 0.3, d, mat, [s * (w / 2 - 0.05), y, 0]);
      b.box(w, 0.3, 0.3, mat, [0, y, s * (d / 2 - 0.05)]);
    }
    if (rng() < 0.75) opening(b, rng, 0.8 + rng() * 0.9, 0.7 + rng() * 0.6, [s * (w / 2 + 0.05), h * 0.55, wobble(rng) * d * 0.25], (s * Math.PI) / 2);
    if (rng() < 0.6) opening(b, rng, 0.8 + rng() * 0.6, 0.8 + rng() * 0.7, [wobble(rng) * w * 0.2, h * 0.5, s * (d / 2 + 0.05)], s > 0 ? 0 : Math.PI);
  }
  b.box(w - 0.1, 0.12, d - 0.1, mat, [0, h - 0.06, 0]);
}

/** Baraque montée avec ce qui traînait. */
function shack(b: Batch, rng: Rng, { w, h, d }: Size) {
  b.box(w - 0.5, h - 0.3, d - 0.5, DARK, [0, h / 2 - 0.1, 0]);
  for (const [face, span, reach] of [[0, w, d / 2], [Math.PI, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2]] as const) {
    b.at(placed([Math.sin(face) * reach, 0, Math.cos(face) * reach], [0, face, 0]), () => {
      let x = -span / 2;
      while (x < span / 2 - 0.4) {
        const piece = Math.min(0.9 + rng() * 1.7, span / 2 - x);
        const tall = h * (0.8 + rng() * 0.28);
        const pos: V3 = [x + piece / 2, tall / 2 - 0.15, wobble(rng) * 0.12 - 0.08];
        const rot: V3 = [wobble(rng) * 0.04, 0, wobble(rng) * 0.06];
        const kind = rng();
        if (kind < 0.42) b.sheet(piece + 0.25, tall, pick(rng, SCRAP), pos, rot, true, 0.4);
        else if (kind < 0.62) for (let k = 0; k * 0.42 < piece; k++) b.box(0.38, tall * (0.9 + rng() * 0.15), 0.12, pick(rng, PLANK), [x + k * 0.42 + 0.2, tall / 2 - 0.15, wobble(rng) * 0.06], [0, 0, wobble(rng) * 0.03]);
        else b.box(piece + 0.2, tall, 0.14, pick(rng, SCRAP), pos, rot);
        x += piece;
      }
      if (rng() < 0.8) opening(b, rng, 0.7 + rng() * 0.9, 0.6 + rng() * 0.8, [wobble(rng) * span * 0.25, h * 0.55, 0.12], 0);
      if (rng() < 0.28) b.sheet(1.6 + rng(), 1.5, pick(rng, SCRAP), [wobble(rng) * span * 0.2, h * 0.86, 0.75], [-1.05, 0, wobble(rng) * 0.1], true, 0.4);
    });
  }
  // Toit de travers, lesté avec n'importe quoi.
  const slope = wobble(rng) * 0.16;
  b.sheet(w + 0.9, (d + 1) / 2 + 0.3, pick(rng, SCRAP), [0, h + 0.05, d / 4], [-Math.PI / 2 + slope, 0, wobble(rng) * 0.07], true);
  b.sheet(w + 0.7, (d + 1) / 2 + 0.3, pick(rng, SCRAP), [0.1, h + 0.16, -d / 4], [-Math.PI / 2 + slope * 0.6, 0, wobble(rng) * 0.07], true);
  for (let i = 0; i < 3; i++) {
    if (rng() < 0.5) b.add(new THREE.TorusGeometry(0.55, 0.2, 5, 10), matte('#141414'), [wobble(rng) * w * 0.35, h + 0.4, wobble(rng) * d * 0.35], [Math.PI / 2, 0, 0]);
    else b.box(0.6, 0.5, 0.6, matte('#4b4742'), [wobble(rng) * w * 0.35, h + 0.42, wobble(rng) * d * 0.35], [0, rng() * 3, 0]);
  }
}

/** Citerne reconvertie en logement. */
function tank(b: Batch, rng: Rng, { w, h, d }: Size) {
  const mat = pick(rng, SCRAP);
  const r = Math.min(w, h) / 2;
  b.cyl(r, r, d, mat, [0, r, 0], 'z', 18);
  for (const s of [-1, 1]) {
    b.add(new THREE.SphereGeometry(r * 0.98, 16, 8).scale(1, 1, 0.32), mat, [0, r, (s * d) / 2]);
    b.cyl(r + 0.1, r + 0.1, 0.3, RUSTY, [0, r, s * d * 0.3], 'z', 18);
    b.box(r * 2.1, 0.7, 0.5, IRON, [0, 0.2, s * d * 0.28]);
    opening(b, rng, 0.9, 0.7, [s * r * 0.98, r, wobble(rng)], (s * Math.PI) / 2);
  }
  b.cyl(0.6, 0.6, 0.6, IRON, [0, r * 2, 0], 'y', 10);
}

/** Cabine de bus ou de camion, sans roues. */
function wagon(b: Batch, rng: Rng, { w, h, d }: Size) {
  const mat = pick(rng, SCRAP);
  b.box(w, h * 0.5, d, mat, [0, h * 0.27, 0]);
  b.box(w * 0.94, h * 0.32, d * 0.97, DARK, [0, h * 0.66, 0]);
  b.box(w, h * 0.14, d, mat, [0, h * 0.9, 0]);
  const [color, power] = lamp(rng);
  for (const s of [-1, 1]) {
    for (let z = -d / 2 + 0.7; z < d / 2 - 0.3; z += 1.25) {
      if (rng() < 0.62) b.light(0.1, h * 0.24, 0.85, color, power * (0.35 + rng() * 0.5), [s * w * 0.475, h * 0.66, z]);
      b.box(0.24, h * 0.36, 0.2, mat, [s * w * 0.48, h * 0.67, z + 0.62]);
    }
    b.box(w * 0.9, 0.35, 0.3, IRON, [0, h * 0.12, s * (d / 2 + 0.1)]);
  }
}

export function dwelling(b: Batch, rng: Rng, size: Size) {
  const kind = rng();
  if (kind < 0.3) container(b, rng, size);
  else if (kind < 0.78) shack(b, rng, size);
  else if (kind < 0.89) tank(b, rng, size);
  else wagon(b, rng, size);
}

function rooftop(b: Batch, rng: Rng) {
  const kind = Math.floor(rng() * 6);
  if (kind === 0) {
    const h = 5 + rng() * 6;
    b.beam([0, 0, 0], [wobble(rng) * 0.8, h, wobble(rng) * 0.8], 0.18, IRON, true);
    for (let i = 0; i < 5; i++) b.box(2.8 - i * 0.4, 0.09, 0.09, IRON, [0, h - 0.6 - i * 0.65, 0], [0, wobble(rng) * 0.2, wobble(rng) * 0.12]);
    b.light(0.3, 0.3, 0.3, '#ff2412', 6, [0, h + 0.2, 0]);
  } else if (kind === 1) {
    b.cyl(1.5, 1.4, 2.3, pick(rng, SCRAP), [0, 2.6, 0], 'y', 14);
    b.cyl(0.1, 1.7, 0.7, RUSTY, [0, 4.1, 0], 'y', 14);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.beam([x * 1.2, -0.2, z * 1.2], [x, 1.6, z], 0.18, IRON);
  } else if (kind === 2) {
    b.cyl(0.36, 0.42, 3.6, RUSTY, [0.8, 1.7, 0.4], [wobble(rng) * 0.2, 0, wobble(rng) * 0.2], 9);
    b.box(1.7, 1.1, 1.4, IRON, [-0.8, 0.6, -0.6], [0, wobble(rng), 0]);
    b.cyl(0.42, 0.42, 0.2, DARK, [-0.8, 1.2, -0.6], 'y', 10);
  } else if (kind === 3) {
    for (let i = 0; i < 4; i++) b.box(0.7 + rng(), 0.7 + rng() * 0.6, 0.7 + rng(), rng() < 0.5 ? pick(rng, PLANK) : pick(rng, SCRAP), [wobble(rng) * 1.5, 0.5, wobble(rng) * 1.5], [0, rng() * 3, 0]);
  } else if (kind === 4) {
    dish(b, rng, 1.6 + rng() * 1.2);
  } else {
    for (let i = 0; i < 7; i++) b.beam([wobble(rng) * 1.4, -0.2, wobble(rng) * 1.4], [wobble(rng) * 2, 1.6 + rng() * 2.4, wobble(rng) * 2], 0.12, RUSTY);
  }
}

function dish(b: Batch, rng: Rng, r: number) {
  const profile = [[0.02, 0], [0.4, 0.06], [0.74, 0.23], [1, 0.47], [1, 0.43], [0.74, 0.18], [0.4, 0.01], [0.02, -0.05]].map(([x, y]) => new THREE.Vector2(x * r, y * r));
  b.beam([0, 0, 0], [0, 1.6 + r * 0.4, 0], 0.26, IRON, true);
  b.at(placed([0, 1.6 + r * 0.4, 0.2], [0.9 + wobble(rng) * 0.2, rng() * 6, 0]), () => {
    b.add(new THREE.LatheGeometry(profile, 18), metal('#7d7a72', 0.55));
    b.beam([0, 0, 0], [0, r * 0.85, 0], 0.1, DARK);
    b.box(0.3, 0.3, 0.3, DARK, [0, r * 0.85, 0]);
  });
}

// --- Enseignes ---------------------------------------------------------------
const WORDS: [string, string][] = [
  ['CASSE', '#ff3b2a'], ['修理', '#35e0ee'], ['VISSERIE', '#ffae35'], ['24/24', '#ff39b5'], ['HUILE', '#ffd23c'], ['TRIPES', '#ff5a24'], ['鉄', '#ff39b5'], ['DANGER', '#ff2a1a'],
  ['SOUDURE', '#58ffd0'], ['BAR', '#ff39b5'], ['TÔLES', '#ffae35'], ['危険', '#ff3b2a'], ['VOLTS', '#59a8ff'], ['PAS TOUCHE', '#ffd23c'], ['ラーメン', '#ff5a24'],
];

function signSheet(name: string, team: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  const rng = seeded(99);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const all: [string, string][] = [[name, team], ...WORDS];
  all.forEach(([text, color], i) => {
    const x = (i % 4) * 256;
    const y = Math.floor(i / 4) * 256;
    c.save();
    c.beginPath();
    c.rect(x, y, 256, 128);
    c.clip();
    c.fillStyle = '#060607';
    c.fillRect(x, y, 256, 128);
    let size = 84;
    do c.font = `800 ${size}px Impact, "Haettenschweiler", "Arial Narrow", "Yu Gothic", sans-serif`;
    while (c.measureText(text).width > 224 && --size > 20);
    c.shadowColor = color;
    c.shadowBlur = 20;
    c.fillStyle = color;
    c.fillText(text, x + 128, y + 66);
    c.shadowBlur = 0;
    c.globalAlpha = 0.55;
    c.fillStyle = '#ffffff';
    c.fillText(text, x + 128, y + 66);
    c.globalAlpha = 1;
    // Crasse et morceaux grillés.
    for (let k = 0; k < 14; k++) {
      c.fillStyle = `rgba(4,4,5,${0.3 + rng() * 0.6})`;
      c.fillRect(x + rng() * 256, y + rng() * 128, 2 + rng() * 26, 1 + rng() * 6);
    }
    c.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return weathered(new THREE.MeshBasicMaterial({ map, color: new THREE.Color(2.4, 2.4, 2.4) }), 'sign');
}

/** Ajoute l'enseigne `index` de la planche. */
const addSign = (signs: Quads, matrix: THREE.Matrix4, w: number, h: number, index: number) => signs.add(matrix, w, h, (index % 4) / 4, 1 - Math.floor(index / 4) / 4 - 0.125, 0.25, 0.125);

export interface Village {
  group: THREE.Group;
  level: Level;
  /** Relief praticable au niveau courant, pour les bestioles. */
  surfaces: Surface[];
  setLevel(level: Level): void;
  update(dt: number, time: number): void;
}

interface Module {
  matrix: THREE.Matrix4;
  size: Size;
  level: Level;
  x: number;
  z: number;
}

/**
 * Les quartiers de l'équipage, tassés dans le creux entre la fonderie et la centrale.
 * Rien d'habitable au sens noble : des caisses soudées, des cuves et des cabines.
 */
export function createVillage(seed: number, team: string, name: string, torso: Batch): Village {
  const rng = seeded(seed);
  const group = new THREE.Group();
  const modules: Module[] = [];

  const rows = [[-9.6, 2], [-5.4, 3], [-1.2, 4], [3, 3], [10, 2]];
  for (const [z, peak] of rows) {
    for (const col of [-2, -1, 0, 1, 2]) {
      const x = col * 3.9 + wobble(rng) * 0.7;
      const zz = z + wobble(rng) * 0.8;
      const ground = backHeight(x, zz);
      if (ground === null) continue;
      const total = Math.max(col === 0 ? 1 : 0, Math.round(peak - Math.abs(col) * 0.95 + wobble(rng) * 0.8));
      const mid = Math.max(0, Math.ceil(total * 0.55 - rng() * 0.35));
      const small = rng() < 0.34 && mid > 0 ? 1 : 0;
      const s = hullAt(zz);
      const lean = THREE.MathUtils.clamp((x / s.w) * 0.24, -0.2, 0.2);
      const base = new THREE.Matrix4().makeTranslation(x, ground - 1.6, zz);
      base.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(wobble(rng) * 0.09, wobble(rng) * 0.3, -lean + wobble(rng) * 0.07)));
      for (let f = 0; f < total; f++) {
        const size = { w: 3.5 + rng() * 2.2 - f * 0.12, h: 2.7 + rng() * 1, d: 3.6 + rng() * 2.2 - f * 0.1 };
        modules.push({ matrix: base.clone(), size, level: f < small ? 1 : f < mid ? 2 : 3, x, z: zz });
        base.multiply(placed([wobble(rng) * 0.9, size.h - 0.12, wobble(rng) * 0.9], [wobble(rng) * 0.07, wobble(rng) * 0.4, wobble(rng) * 0.08]));
      }
    }
  }
  // Baraques agrippées aux flancs, au-dessus du vide.
  for (const side of [-1, 1]) {
    for (const [z, angle, level] of [[-10.5, 1, 2], [-6, 0.95, 3], [1.8, 1, 2], [-14.5, 0.95, 3]] as [number, number, Level][]) {
      const p = skinPoint(z + wobble(rng), side * (angle + wobble(rng) * 0.08), 1.6);
      modules.push({ matrix: placed([p.x, p.y - 1.4, p.z], [wobble(rng) * 0.06, wobble(rng) * 0.2, side * (0.05 + rng() * 0.09)]), size: { w: 3.2 + rng() * 1.2, h: 2.6 + rng() * 0.7, d: 3 + rng() * 1.6 }, level, x: p.x, z: p.z });
    }
  }

  const layers = new Map<Level, { batch: Batch; signs: Quads }>();
  for (const level of LEVELS) layers.set(level, { batch: new Batch(rng), signs: new Quads() });

  const roofOf = (m: Module) => new THREE.Vector3(0, m.size.h, 0).applyMatrix4(m.matrix);
  for (const m of modules) {
    const { batch: b, signs } = layers.get(m.level)!;
    b.at(m.matrix, () => dwelling(b, rng, m.size));

    // Poteaux de fortune sous ce qui dépasse.
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const corner = new THREE.Vector3((sx * m.size.w) / 2, 0.1, (sz * m.size.d) / 2).applyMatrix4(m.matrix);
      const ground = backHeight(corner.x, corner.z);
      const foot = ground === null ? skinPoint(corner.z, Math.sign(corner.x) * 1.62, 0.2) : new THREE.Vector3(corner.x * 0.96 + wobble(rng) * 0.5, ground, corner.z + wobble(rng) * 0.6);
      const gap = corner.y - foot.y;
      if (gap > 1 && gap < 13 && rng() < 0.55) b.beam(corner.toArray() as V3, foot.toArray() as V3, 0.2 + rng() * 0.14, rng() < 0.5 ? RUSTY : pick(rng, PLANK));
    }
    // Balcon.
    if (rng() < 0.4 && Math.abs(m.x) > 2.5) {
      const s = Math.sign(m.x);
      b.at(m.matrix, () => {
        const { w, d } = m.size;
        for (let k = 0; k < 4; k++) b.box(0.42, 0.12, d * (0.8 + rng() * 0.3), pick(rng, PLANK), [s * (w / 2 + 0.3 + k * 0.45), 0.1 + wobble(rng) * 0.05, wobble(rng) * 0.2]);
        b.box(0.1, 0.1, d * 0.9, RUSTY, [s * (w / 2 + 1.75), 1.15, 0], [wobble(rng) * 0.08, 0, 0]);
        for (const z of [-0.4, 0, 0.4]) b.box(0.1, 1.2, 0.1, RUSTY, [s * (w / 2 + 1.75), 0.6, z * d], [wobble(rng) * 0.12, 0, wobble(rng) * 0.12]);
        b.beam([s * (w / 2 + 1.6), 0, 0], [s * (w / 2 - 0.1), -1.8, 0], 0.16, IRON);
      });
    }
    // Enseigne.
    if (rng() < 0.3 && Math.abs(m.x) > 1.5) {
      const s = Math.sign(m.x);
      const vertical = rng() < 0.4;
      const [w, h] = [2.6 + rng() * 1.6, 1.2 + rng() * 0.6];
      const at = m.matrix.clone().multiply(placed([s * (m.size.w / 2 + (vertical ? 1.2 : 0.45)), m.size.h * 0.75, wobble(rng) * m.size.d * 0.3], [0, vertical ? 0 : (s * Math.PI) / 2, wobble(rng) * 0.1 + (vertical ? Math.PI / 2 : 0)]));
      const index = 1 + Math.floor(rng() * WORDS.length);
      b.at(at, () => b.box(w + 0.24, h + 0.24, 0.2, DARK, [0, 0, 0]));
      addSign(signs, at.clone().multiply(placed([0, 0, 0.12])), w, h, index);
      if (vertical) addSign(signs, at.clone().multiply(placed([0, 0, -0.12], [0, Math.PI, 0])), w, h, index);
    }
  }

  for (const level of LEVELS) {
    const { batch: b, signs } = layers.get(level)!;
    const mine = modules.filter((m) => m.level === level);
    const upTo = modules.filter((m) => m.level <= level);
    for (const m of mine) if (rng() < 0.62) b.at(m.matrix.clone().multiply(placed([0, m.size.h, 0])), () => rooftop(b, rng));

    // Câbles qui pendouillent de toit en toit.
    for (let i = 0; i < [0, 12, 24, 40][level]; i++) {
      const a = roofOf(pick(rng, upTo)).add(new THREE.Vector3(wobble(rng), 0.6, wobble(rng)));
      const c = rng() < 0.3 ? skinPoint(-18 + rng() * 34, wobble(rng) * 1.3, 0.6) : roofOf(pick(rng, upTo)).add(new THREE.Vector3(wobble(rng), 0.4, wobble(rng)));
      const span = a.distanceTo(c);
      if (span < 2 || span > 19) continue;
      const m = a.clone().lerp(c, 0.5);
      m.y -= span * (0.1 + rng() * 0.16);
      b.tube([a.toArray(), m.toArray(), c.toArray()], [0.05 + rng() * 0.06], matte('#111112'), 9, 4);
      if (rng() < 0.22) for (let k = 1; k < 6; k++) {
        const q = new THREE.CatmullRomCurve3([a, m, c]).getPointAt(k / 6);
        b.light(0.24, 0.24, 0.24, pick(rng, ['#ff9a3a', '#ffb65c', '#38d6e0']), 4, [q.x, q.y - 0.2, q.z]);
      }
    }
    // Passerelles et échelles.
    for (let i = 0; i < [0, 2, 5, 9][level]; i++) {
      const a = roofOf(pick(rng, upTo));
      const near = upTo.map(roofOf).filter((p) => p.distanceTo(a) > 3.5 && p.distanceTo(a) < 10 && Math.abs(p.y - a.y) < 3.5);
      if (!near.length) continue;
      const c = pick(rng, near);
      const steps = Math.ceil(a.distanceTo(c) / 0.75);
      const dir = Math.atan2(c.x - a.x, c.z - a.z);
      for (let k = 0; k <= steps; k++) {
        const q = a.clone().lerp(c, k / steps);
        q.y += 0.3 - Math.sin((k / steps) * Math.PI) * 0.7;
        if (rng() < 0.9) b.box(1.5, 0.12, 0.55, pick(rng, PLANK), q.toArray() as V3, [0, dir + wobble(rng) * 0.12, wobble(rng) * 0.08]);
      }
    }
    // Bâches aux couleurs du joueur.
    for (let i = 0; i < level + 1; i++) {
      const side = i % 2 ? -1 : 1;
      const z = -9 + rng() * 17;
      const p = skinPoint(z, side * 1.05, 2);
      b.beam([p.x, p.y, z - 2.6], [p.x, p.y + 0.3, z + 2.6], 0.2, RUSTY, true);
      b.cloth(4.8, 5.5 + rng() * 3, matte(team), [p.x + side * 0.2, p.y, z], [0, (side * Math.PI) / 2, 0]);
    }
    if (level === 3) {
      const top = modules.reduce((best, m) => (roofOf(m).y > roofOf(best).y ? m : best));
      b.at(placed(roofOf(top).toArray() as V3), () => dish(b, rng, 3.4));
    }
    // L'enseigne du joueur, une par flanc.
    for (const side of [-1, 1]) {
      const flank = upTo.filter((m) => Math.sign(m.x) === side).sort((a, c) => roofOf(c).y - roofOf(a).y)[0] ?? upTo[0];
      const p = roofOf(flank);
      const at = placed([p.x + side * 1.4, p.y + 1.6, p.z], [0, (side * Math.PI) / 2, wobble(rng) * 0.12]);
      if (level === 3 || level === 1) {
        b.at(at, () => {
          b.box(7.6, 3.9, 0.35, DARK, [0, 0, -0.2]);
          b.beam([-3, -1.8, -0.4], [-2.6, -5, -1.6], 0.3, RUSTY);
          b.beam([3, -1.8, -0.4], [2.8, -5, -1.6], 0.3, RUSTY);
        });
        addSign(signs, at, 7.2, 3.6, 0);
      }
    }
  }

  const material = signSheet(name, team);
  const [one, two, three] = LEVELS.map((l) => layers.get(l)!.batch);
  const shade = new Occlusion([torso, one, two]);
  const crowded = new Occlusion([torso, one, two, three]);
  group.add(torso.build(shade));
  const layerGroups = LEVELS.map((level) => {
    const { batch, signs } = layers.get(level)!;
    const g = batch.build(level === 3 ? crowded : shade);
    g.add(signs.build(material));
    group.add(g);
    return g;
  });
  const surfaces = new Map<Level, Surface[]>();
  const surfacesFor = (level: Level) => {
    if (!surfaces.has(level)) {
      const batches = [torso, ...LEVELS.filter((l) => l <= level).map((l) => layers.get(l)!.batch)];
      surfaces.set(level, [new Surface('top', batches), new Surface('left', batches), new Surface('right', batches)]);
    }
    return surfaces.get(level)!;
  };

  const growth = new Map<THREE.Object3D, number>();
  const village: Village = {
    group,
    level: 1,
    surfaces: [],
    setLevel(level) {
      layerGroups.forEach((g, i) => {
        const show = i + 1 <= level;
        if (show && !g.visible) growth.set(g, 0);
        g.visible = show;
      });
      village.level = level;
      village.surfaces = surfacesFor(level);
    },
    update(dt, time) {
      for (const [object, t] of growth) {
        const next = Math.min(1, t + dt / 1.1);
        const k = next - 1;
        object.scale.y = next >= 1 ? 1 : Math.max(0.01, 1 + 2.4 * k ** 3 + 1.4 * k ** 2);
        if (next >= 1) growth.delete(object);
        else growth.set(object, next);
      }
      // Néons fatigués.
      const flicker = Math.sin(time * 47) * Math.sin(time * 13.7) > 0.86 ? 0.5 : 1;
      material.color.setScalar(2.4 * flicker);
    },
  };
  layerGroups.forEach((g) => (g.visible = false));
  village.setLevel(1);
  growth.clear();
  return village;
}
