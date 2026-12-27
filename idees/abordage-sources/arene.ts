import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAB } from '../crew/fabric';
import { hang } from '../crew/garment';
import { Sculpt, stuff, type Ring, type Stuff } from '../crew/sculpt';
import { glow, grit } from '../materials';
import type { V3 } from '../parts';
import { seeded } from '../random';
import { bare, barrel, bolt, brass, cast, coil, crate, DARKS, flange, plate, sandbag } from './props';

// La place où l'on se bat : un disque de fer entre deux machines, des marches en arc, une porte de chaque côté.
// Repère : x vers l'ennemi, y en haut. Cotes en mètres de bonhomme ; `M` : un homme.
export const M = 1.7;
/** Le disque, puis les marches : rayon où chacune commence, et leur hauteur. En hommes. */
export const DISC = 3.25;
export const STEPS = [3.25, 3.65, 4.05];
export const RISE = 0.2;
export const WALL = 6.3;
/** La hauteur du sol, en hommes, en un point de la place. */
export const level = (x: number, z: number) => { const r = Math.hypot(x, z * 0.9); return STEPS.reduce((h, s) => h + RISE * THREE.MathUtils.smoothstep(r, s - 0.06, s + 0.06), 0); };

interface Skin { panel: Stuff[]; trim: Stuff; frame: Stuff; tread: Stuff[]; roof: Stuff; cloth: Stuff }
const PALE: Skin = {
  panel: [plate('#a3967a', 0.26, 0.5), plate('#94876b', 0.34, 0.5), plate('#aa9e83', 0.22, 0.5), plate('#7d7460', 0.42, 0.5), plate('#5f6f69', 0.36, 0.5)],
  trim: brass('#a37c3e', 0.35), frame: cast('#5b5243', 0.6), tread: [plate('#7d7259', 0.4), plate('#746a53', 0.46), plate('#847960', 0.4)], roof: plate('#6f8a80', 0.6, 0.4), cloth: stuff('#d8c9a6', FAB.toile, 0.4),
};
const DARK: Skin = {
  panel: [cast('#3a3532', 0.6)], trim: brass('#8c5733', 0.45), frame: cast('#2a2725', 0.6), tread: [cast('#2f2a27', 0.5), cast('#2a2624', 0.55), cast('#342e2a', 0.5)], roof: plate('#3a302a', 0.6), cloth: stuff('#4a2c22', FAB.toile, 0.5),
};
const lampLight = new THREE.Color('#ffb25a').multiplyScalar(3.2);
const fire = new THREE.Color('#ff7a24').multiplyScalar(2.6);
const tint = (g: THREE.BufferGeometry, c: THREE.Color) => {
  const out = g.index ? g.toNonIndexed() : g, n = out.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(a, 3)); out.deleteAttribute('uv');
  return out;
};

export class Arena {
  readonly root = new THREE.Group();
  private lights: THREE.BufferGeometry[] = [];
  constructor() {
    const s = new Sculpt(), rng = seeded(77);
    this.disc(s, rng);
    this.side(s, rng, PALE, true);
    s.at([0, 0, 0], [0, Math.PI, 0], () => this.side(s, rng, DARK, false));
    this.moorings(s);
    this.root.add(s.mesh(grit, 3), new THREE.Mesh(mergeGeometries(this.lights), glow));
    this.root.scale.setScalar(1 / M);
  }
  private lamp(at: V3, r = 0.11, color = lampLight) { this.lights.push(tint(new THREE.SphereGeometry(r, 12, 8), color).translate(...at)); }
  /** Une tôle à plat : son contour en (x, z), son dessus à `y`. */
  private flat(s: Sculpt, pts: [number, number][], y: number, t: number, mat: Stuff) { s.at([0, y - t / 2, 0], [0, 0, Math.PI / 2], () => s.slab(pts.map(([x, z]): [number, number] => [-x, z]), t, mat)); }
  private arc(s: Sculpt, r0: number, r1: number, a0: number, a1: number, y: number, t: number, mat: Stuff, gap = 0.012) {
    const n = Math.max(2, Math.ceil(((a1 - a0) * r1) / 0.55)), pts: [number, number][] = [];
    const [g0, g1] = [gap / Math.max(0.2, r0), gap / r1];
    for (let i = 0; i <= n; i++) { const a = a0 + g1 + ((a1 - a0 - 2 * g1) * i) / n; pts.push([Math.cos(a) * (r1 - gap), Math.sin(a) * (r1 - gap)]); }
    for (let i = n; i >= 0; i--) { const a = a0 + g0 + ((a1 - a0 - 2 * g0) * i) / n; pts.push([Math.cos(a) * (r0 + gap), Math.sin(a) * (r0 + gap)]); }
    this.flat(s, pts, y, t, mat);
  }

  private disc(s: Sculpt, rng: () => number) {
    const R = DISC * M, irons = ['#4d4740', '#46403a', '#544d45', '#4e4238', '#504a43'];
    s.at([0, 0, 0], [0, 0, 0], () => s.loft([[-0.9, R * 0.55, R * 0.55], [-0.75, R * 0.72, R * 0.72], [-0.3, R * 0.96, R * 0.96], [-0.03, R * 0.985, R * 0.985]], cast('#26221f', 0.7), 64));
    const rings: [number, number, number][] = [[0.95, 2.15, 10], [2.32, 3.75, 16], [3.75, R - 0.3, 22]];
    rings.forEach(([r0, r1, n], k) => {
      for (let i = 0; i < n; i++) {
        const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2, b = a + (Math.PI * 2) / n;
        this.arc(s, r0, r1, a, b, 0.01 + rng() * 0.008, 0.05, cast(irons[Math.floor(rng() * irons.length)], 0.35 + rng() * 0.25));
        for (const r of [r0 + 0.12, r1 - 0.12]) for (const d of [0.09 / r, (b - a) / 2, b - a - 0.09 / r]) bolt(s, [Math.cos(a + d) * r, 0.014, Math.sin(a + d) * r], 0.026);
      }
    });
    // Deux cercles de laiton, un moyeu, et le trait du milieu : on voit d'un coup d'œil qui a passé la ligne.
    for (const [r0, r1] of [[2.17, 2.3], [R - 0.29, R - 0.02]]) for (let i = 0; i < 12; i++) this.arc(s, r0, r1, (i / 12) * 6.2832, ((i + 1) / 12) * 6.2832, 0.03, 0.05, r0 > 3 ? cast('#4a433b', 0.55) : brass('#a67a3a', 0.3), 0.004);
    for (const e of [-1, 1]) this.flat(s, [[-0.055, e * 1.0], [0.055, e * 1.0], [0.055, e * (R - 0.32)], [-0.055, e * (R - 0.32)]], 0.036, 0.05, brass('#a67a3a', 0.3));
    s.loft([[-0.05, 0.93, 0.93], [0.03, 0.93, 0.93], [0.05, 0.88, 0.88], [0.055, 0.6, 0.6], [0.09, 0.56, 0.56], [0.1, 0.3, 0.3], [0.1, 0.01, 0.01]], cast('#554c42', 0.5), 40);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.2832; bolt(s, [Math.cos(a) * 0.74, 0.05, Math.sin(a) * 0.74], 0.055, [0, 0, 0], brass('#8c6a38', 0.4)); }
    // Les bords ouverts sur le vide : des potelets tordus, deux chaînettes, une lanterne au milieu.
    for (const e of [-1, 1]) {
      const at = (i: number): [number, number] => { const a = e * (1.571 + (i - 2.5) * 0.24); return [Math.cos(a) * (R - 0.14), Math.sin(a) * (R - 0.14)]; };
      const tops: V3[] = [];
      for (let i = 0; i < 6; i++) {
        const [x, z] = at(i), lean = (rng() - 0.3) * 0.12;
        tops.push([x, 0.92, z + e * lean]);
        flangeAt(s, x, z);
        s.run([[x, 0, z], [x, 0.5, z + e * lean * 0.3], [x, 0.95, z + e * lean]], 0.032, DARKS, 8);
        s.at([x, 0.95, z + e * lean], [0, 0, 0], () => s.loft([[-0.02, 0.045, 0.045], [0.03, 0.055, 0.055], [0.07, 0.03, 0.03]], brass(), 10));
      }
      for (const y of [0.9, 0.5]) for (let i = 0; i < 5; i++) {
        if (e > 0 && i === 1) continue;
        const [p, q] = [tops[i], tops[i + 1]];
        s.run([0, 0.25, 0.5, 0.75, 1].map((t): V3 => [p[0] + (q[0] - p[0]) * t, y - 0.32 * t * (1 - t), p[2] + (q[2] - p[2]) * t]), 0.014, cast('#4c4238', 0.6), 6);
      }
    }
  }

  /** Un côté : trois marches en arc, un parvis, une façade. */
  private side(s: Sculpt, rng: () => number, k: Skin, full: boolean) {
    const wide = 0.92, X = WALL * M, pick = (l: Stuff[]) => l[Math.floor(rng() * l.length)];
    STEPS.forEach((r, i) => {
      const r0 = r * M + 0.03, r1 = (STEPS[i + 1] ?? r + 0.42) * M + 0.12, y = (i + 1) * RISE * M, n = 9;
      for (let j = 0; j < n; j++) this.arc(s, r0, r1, -wide + (2 * wide * j) / n, -wide + (2 * wide * (j + 1)) / n, y, RISE * M + 0.25, pick(k.tread));
      // Le nez de marche brille d'avoir été piétiné.
      for (let j = 0; j < 6; j++) this.arc(s, r0 - 0.03, r0 + 0.07, -wide + (2 * wide * j) / 6, -wide + (2 * wide * (j + 1)) / 6, y + 0.012, 0.05, bare('#8f8778', 0.3), 0.002);
    });
    const y = 3 * RISE * M, r = 4.45 * M, n = 12, half = 4.5 * M;
    for (let j = 0; j < n; j++) {
      const [a, b] = [j, j + 1].map((q) => -wide + (2 * wide * q) / n), [za, zb] = [j, j + 1].map((q) => -half + (2 * half * q) / n), g = 0.012;
      this.flat(s, [[Math.cos(a) * r, Math.sin(a) * r + g], [Math.cos(b) * r, Math.sin(b) * r - g], [X + 0.4, zb - g], [X + 0.4, za + g]], y + rng() * 0.006, 0.4, pick(k.tread));
    }
    if (!full) return;
    this.front(s, rng, k, y, X);
  }

  /** La façade d'en face : une porte qui rougeoie, un balcon au-dessus, deux tours, des voiles. */
  private front(s: Sculpt, rng: () => number, k: Skin, y0: number, X: number) {
    const top = 6.3, door = 1.75, tall = 3.5, half = 6.4;
    const panel = () => k.panel[Math.floor(rng() * k.panel.length)];
    // La coque derrière, plus large que la porte : c'est une machine, pas un décor.
    s.box(6, 5.2, half * 2 + 5, plate('#5d5545', 0.75, 0.6), [X + 3.7, -0.6, 0]);
    s.box(5.4, top, half * 2 + 0.6, plate('#6b6250', 0.7, 0.6), [X + 3.2, top / 2, 0]);
    for (const e of [-1, 1]) this.wheel(s, X + 2.6, e * (half + 3.3), e);
    // Les plaques d'émail, à recouvrement, jamais deux de la même teinte.
    const cols = 6, w = (half - door) / cols;
    for (const e of [-1, 1]) for (let c = 0; c < cols; c++) for (let r = 0; r < 3; r++) {
      const h = [1.75, 1.75, 1.5][r], base = y0 + [0.05, 1.72, 3.4][r];
      s.box(0.07, h, w * 1.02, panel(), [X + 0.32 - (r % 2) * 0.03 - (c % 2) * 0.025, base + h / 2, e * (door + w * (c + 0.5))], [(rng() - 0.5) * 0.012, 0, 0]);
      for (const p of [-1, 1]) for (const q of [-1, 1]) bolt(s, [X + 0.25, base + h / 2 + p * (h / 2 - 0.12), e * (door + w * (c + 0.5)) + q * (w / 2 - 0.09)], 0.035, [0, 0, Math.PI / 2], k.trim);
    }
    // Des hublots allumés.
    for (const z of [-5.1, -3.6, 3.6, 5.1]) s.at([X + 0.24, y0 + 2.6, z], [0, 0, Math.PI / 2], () => {
      s.loft([[-0.02, 0.36, 0.36], [0.08, 0.36, 0.36], [0.1, 0.32, 0.32], [0.1, 0.25, 0.25], [0.02, 0.25, 0.25]], k.trim, 26);
      this.lights.push(tint(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 20), new THREE.Color('#ffa850').multiplyScalar(1.5)).rotateZ(Math.PI / 2).translate(X + 0.2, y0 + 2.6, z));
    });
    // La porte : un arc de claveaux de laiton, et le foyer au fond.
    const cy = y0 + tall - door;
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI, b = ((i + 1) / 11) * Math.PI; s.at([X + 0.1, cy, 0], [0, 0, 0], () => s.slab([[Math.sin(a + 0.012) * door, Math.cos(a + 0.012) * door], [Math.sin(b - 0.012) * door, Math.cos(b - 0.012) * door], [Math.sin(b - 0.01) * (door + 0.42), Math.cos(b - 0.01) * (door + 0.42)], [Math.sin(a + 0.01) * (door + 0.42), Math.cos(a + 0.01) * (door + 0.42)]], i === 5 ? 0.6 : 0.46, i % 2 ? k.trim : k.frame)); }
    for (const e of [-1, 1]) s.box(0.46, cy - y0, 0.42, k.frame, [X + 0.1, (cy + y0) / 2, e * (door + 0.21)]);
    for (const e of [-1, 1]) s.box(0.09, 1.75, w * 1.05 + 0.5, panel(), [X + 0.34, y0 + 4.25, e * 0.6]);
    s.box(0.1, tall + 0.3, door * 2 + 0.2, stuff('#120b07'), [X + 0.42, y0 + tall / 2, 0]);
    const hole = new THREE.Shape(); hole.absarc(0, 0, door - 0.03, 0, Math.PI, false); hole.lineTo(-door + 0.03, y0 - cy); hole.lineTo(door - 0.03, y0 - cy);
    const back = door3(hole, door, y0 - cy), pos = back.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const d = Math.hypot(pos.getX(i) / door, (pos.getY(i) + 1.1) / 1.6); c.copy(fire).multiplyScalar(Math.max(0.02, 0.62 * Math.exp(-1.5 * d * d))); c.toArray(col, i * 3); }
    back.setAttribute('color', new THREE.BufferAttribute(col, 3)); back.deleteAttribute('uv');
    this.lights.push(back.rotateY(-Math.PI / 2).translate(X + 0.35, cy, 0));
    // Une herse à demi levée, dents en bas.
    for (let i = -5; i <= 5; i++) { const z = i * 0.29, h = Math.sqrt(Math.max(0, door * door - z * z)); s.bar([X + 0.22, cy + h, z], [X + 0.22, cy + 0.42, z], 0.045, DARKS, 0.045, 8); s.at([X + 0.22, cy + 0.42, z], [Math.PI, 0, 0], () => s.loft([[0, 0.06, 0.06], [0.2, 0.005, 0.005]], bare('#8b857a', 0.4), 8)); }
    for (const yy of [0.62, 1.05]) s.box(0.06, 0.09, door * 1.8, DARKS, [X + 0.17, cy + yy, 0]);
    // Le balcon du tireur : une demi-lune sur ses consoles.
    const by = 5.0, br = 2.0;
    s.at([X + 0.3, 0, 0], [0, 0, 0], () => {
      const fan: [number, number][] = Array.from({ length: 15 }, (_, i) => { const a = Math.PI / 2 + (i / 14) * Math.PI; return [Math.cos(a) * br * 0.8, Math.sin(a) * br]; });
      this.flat(s, fan, by, 0.22, k.frame);
      for (let i = 0; i < 9; i++) { const a = Math.PI / 2 + ((i + 0.5) / 9) * Math.PI; s.at([Math.cos(a) * br * 0.8, by + 0.27, Math.sin(a) * br], [0, -a, 0], () => { s.box(0.07, 0.62, 0.68, panel(), [0, 0, 0]); s.box(0.12, 0.07, 0.72, k.trim, [0, 0.34, 0]); }); }
      for (const z of [-1.5, -0.5, 0.5, 1.5]) s.run([[0, by - 1.2, z], [-0.5, by - 0.75, z], [-1.05, by - 0.2, z * 1.02]], 0.09, k.frame, 9);
    });
    // Le bandeau, puis la corniche.
    s.box(0.3, 0.2, half * 2, k.trim, [X + 0.2, top - 0.35, 0]);
    s.box(0.75, 0.24, half * 2 + 0.5, k.frame, [X + 0.25, top, 0]);
    this.roof(s, rng, k, top, X);
    // Deux chaudières debout, de part et d'autre, et leurs cheminées de paquebot qui penchent un peu.
    for (const e of [-1, 1]) s.at([X + 0.1, 0, e * (half + 0.35)], [0, 0, 0], () => {
      const r = 1.5, high = e < 0 ? 5.6 : 4.7;
      s.loft([[-3, r * 1.05, r * 1.05], [0.4, r * 1.05, r * 1.05], [0.42, r, r], [high, r, r], [high + 0.35, r * 0.9, r * 0.9], [high + 0.62, r * 0.62, r * 0.62]], { ...k.panel[e < 0 ? 1 : 3], p: 0.55 }, 44);
      for (const y of [0.9, 2.5, high - 0.1]) flange(s, y, r * 1.07, k.trim, 18);
      s.at([0, high + 0.5, 0], [e * 0.05, 0, 0.06], () => {
        const h = e < 0 ? 6.2 : 7.4;
        s.loft([[0, 0.72, 0.72], [h, 0.66, 0.66], [h + 0.02, 0.8, 0.8], [h + 0.35, 0.84, 0.84], [h + 0.36, 0.7, 0.7], [h - 0.4, 0.6, 0.6]], cast('#2c2825', 0.6), 32);
        for (const y of [0.5, 2.1, 3.7]) flange(s, y, 0.79, k.trim, 12);
        s.loft([[2.3, 0.735, 0.735], [3.5, 0.725, 0.725]], k.panel[0], 32);
      });
      // Des fentes éclairées, une échelle, des tuyaux qui descendent.
      for (const y of [1.7, 3.6]) { s.at([-r * 0.98, y, 0], [0, 0, Math.PI / 2], () => s.loft([[-0.05, 0.3, 0.3], [0.08, 0.3, 0.3], [0.1, 0.27, 0.27], [0.1, 0.2, 0.2], [0.02, 0.2, 0.2]], k.trim, 22)); this.lights.push(tint(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 18), new THREE.Color('#ffa850').multiplyScalar(1.5)).rotateZ(Math.PI / 2).translate(X + 0.1 - r - 0.05, y, e * (half + 0.35))); }
      for (const [d, q] of [[0.75, 0.1], [1.0, 0.06]]) s.run([[-r * 0.85, -1, -e * d], [-r * 0.85, high - 0.6, -e * d], [-r * 0.5, high + 0.1, -e * (d + 0.1)], [0.4, high + 0.3, -e * (d + 0.4)]], q, q > 0.08 ? k.trim : cast('#3a342e', 0.6), 10);
      s.run([[-r * 0.8, high - 0.3, -e * 0.5], [-r * 1.5, high - 0.1, -e * 0.6], [-r * 1.7, high - 0.4, -e * 0.6]], 0.05, DARKS, 8);
      this.lantern(s, [X + 0.1, 0, e * (half + 0.35)], [-r * 1.7, high - 1.0, -e * 0.6], 1.4);
    });
    // Du linge de bataille : deux longues bannières de part et d'autre de la porte.
    for (const e of [-1, 1]) { s.bar([X + 0.05, 5.55, e * 2.45 - 0.45], [X + 0.05, 5.55, e * 2.45 + 0.45], 0.03, k.trim); s.at([X + 0.45, 0, e * 2.45], [0, -Math.PI / 2, 0], () => hang(s, -0.75, 0.75, [[5.55, 0.62, 0.44], [3.6, 0.62, 0.5], [y0 + 1.1, 0.6, 0.62]], stuff('#7c4a2c', FAB.toile, 0.6), { flutes: 9, depth: 0.05, rag: 0.3, thick: 0.012, dust: 0.6, seed: e + 2 })); }
    // Le parvis habité : lanternes sur pied, caisses, sacs, cordages. Jamais au milieu.
    for (const e of [-1, 1]) {
      const [x, z] = [X - 2.7, e * 6.1];
      flangeAt(s, x, z, y0); s.run([[x, y0, z], [x, y0 + 2.4, z], [x - 0.1, y0 + 2.75, z], [x - 0.42, y0 + 2.8, z]], 0.055, DARKS, 9);
      this.lantern(s, [0, 0, 0], [x - 0.42, y0 + 2.05, z], 1.25);
    }
    s.at([X - 0.75, y0, -5.9], [0, 0.2, 0], () => { crate(s, rng, 0.95, 0.8, 1.2); s.at([0, 0.8, 0.1], [0, 0.3, 0], () => crate(s, rng, 0.6, 0.5, 0.7)); });
    s.at([X - 0.6, y0, -4.4], [0, 0, 0], () => barrel(s, 0.36, 0.95, plate('#4f6660', 0.6), 1));
    s.at([X - 0.6, y0, 5.2], [0, 0, 0], () => barrel(s, 0.36, 0.95, plate('#8a7c5c', 0.6), 2));
    s.at([X - 1.4, y0, 5.8], [0, 0, 0], () => coil(s, 0.34, 6, 0.035));
    for (let i = 0; i < 7; i++) s.at([X - 1.9 + (i % 2) * 0.2, y0 + (i > 3 ? 0.17 : 0), 4.4 + (i % 4) * 0.5 + (i > 3 ? 0.25 : 0)], [0, 1.5 + rng() * 0.2, 0], () => sandbag(s, rng, 0.56));
  }

  /** Le pont du dessus : une timonerie de travers, une citerne couchée, une grue, des haubans. Rien n'est symétrique. */
  private roof(s: Sculpt, rng: () => number, k: Skin, top: number, X: number) {
    // La timonerie, derrière le tireur, décalée.
    s.at([X + 2.1, top, -2.7], [0, 0.06, 0], () => {
      s.box(2.4, 2.3, 3.6, k.panel[3], [0, 1.15, 0]); s.box(2.9, 0.16, 4.1, k.frame, [-0.05, 2.38, 0], [0, 0, 0.04]);
      for (let i = 0; i < 5; i++) { s.box(0.1, 0.95, 0.56, k.trim, [-1.2, 1.4, (i - 2) * 0.68]); s.box(0.06, 0.8, 0.44, stuff('#1a110b'), [-1.24, 1.4, (i - 2) * 0.68]); }
      s.box(0.05, 0.5, 3.7, k.panel[4], [-1.22, 0.45, 0]);
      s.run([[0.3, 2.4, 1.1], [0.3, 3.9, 1.1], [0, 4.2, 1.1], [-0.4, 4.2, 1.1]], 0.16, k.trim, 14);
    });
    for (let i = 0; i < 5; i++) this.lights.push(tint(new THREE.BoxGeometry(0.02, 0.72, 0.38), new THREE.Color('#ffa850').multiplyScalar(i === 1 ? 0.35 : 1.3)).translate(-1.29, 1.4, (i - 2) * 0.68).rotateY(0.06).translate(X + 2.1, top, -2.7));
    // La citerne, sanglée.
    s.at([X + 1.9, top + 1.15, 3.3], [Math.PI / 2, 0, 0.05], () => {
      s.loft([[-1.95, 0.02, 0.02], [-1.9, 0.6, 0.6], [-1.65, 0.95, 0.95], [1.65, 0.95, 0.95], [1.9, 0.6, 0.6], [1.95, 0.02, 0.02]], { ...k.panel[4], p: 0.5 }, 36);
      for (const y of [-1.2, 0, 1.2]) flange(s, y, 1.0, k.frame, 10);
    });
    for (const z of [2.1, 4.5]) s.box(1.7, 0.5, 0.2, k.frame, [X + 1.9, top + 0.25, z]);
    // Un garde-corps, tordu là où on l'a pris d'assaut.
    for (let i = 0; i <= 14; i++) { const z = -6 + i * 0.86; if (Math.abs(z) < 2.1) continue; s.bar([X - 0.05, top + 0.1, z], [X - 0.05 - rng() * 0.12, top + 1.0, z + (rng() - 0.5) * 0.12], 0.028, DARKS, 0.028, 6); }
    for (const [a, b] of [[-6, -2.2], [2.2, 6]]) for (const y of [0.55, 0.98]) s.run(Array.from({ length: 9 }, (_, i): V3 => [X - 0.08 + 0.03 * Math.sin(i * 2), top + y - 0.03 * Math.sin(i * 1.7) ** 2, a + ((b - a) * i) / 8]), 0.02, DARKS, 6);
    // Un mât de charge et ses haubans.
    s.bar([X + 3, top, 0.9], [X + 3.2, top + 9, 0.9], 0.2, cast('#3a342e', 0.6), 0.12, 14);
    s.bar([X + 3, top + 1.4, 0.9], [X - 0.6, top + 5.2, 5.4], 0.13, k.trim, 0.09, 12);
    for (const [y, z] of [[7.5, -6.2], [8.4, 6.4], [6, -1]]) s.bar([X + 3.15, top + y, 0.9], [X + 0.4, top + 0.2, z], 0.018, DARKS, 0.018, 5);
  }

  private lantern(s: Sculpt, from: V3, at: V3, k: number) {
    s.at(at, [0, 0, 0], () => {
      s.loft([[0.4, 0.02, 0.02], [0.44, 0.09, 0.09], [0.5, 0.05, 0.05], [0.56, 0.02, 0.02]], brass(), 12);
      s.loft([[-0.02, 0.13, 0.13], [0.03, 0.15, 0.15], [0.05, 0.1, 0.1]], brass(), 12);
      s.loft([[0.34, 0.1, 0.1], [0.37, 0.17, 0.17], [0.42, 0.06, 0.06]], brass(), 12);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; s.bar([Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13], [Math.cos(a) * 0.14, 0.38, Math.sin(a) * 0.14], 0.011, brass(), 0.011, 5); }
    }, [k, k, k]);
    this.lamp([from[0] + at[0], from[1] + at[1] + 0.2 * k, from[2] + at[2]], 0.1 * k);
  }

  /** Une roue de la machine, à demi dans le sable. */
  private wheel(s: Sculpt, x: number, z: number, e: number) {
    s.at([x, 0.2, z], [Math.PI / 2, 0, 0], () => {
      const R = 3.6, rim: Ring[] = [[-0.8, R * 0.9, R * 0.9], [-0.8, R, R], [0.8, R, R], [0.8, R * 0.9, R * 0.9], [0.72, R * 0.86, R * 0.86], [0.2, R * 0.86, R * 0.86], [0.2, 0.4, 0.4]];
      s.loft(rim, cast('#4d463b', 0.7), 60);
      s.loft([[-0.95, 0.62, 0.62], [0.9, 0.62, 0.62], [1.0, 0.5, 0.5]], brass('#8c6a38', 0.45), 24);
      for (let i = 0; i < 10; i++) s.at([0, 0, 0], [0, (i / 10) * 6.2832, 0], () => { s.box(R * 0.86, 0.3, 0.28, plate('#a99c7e', 0.6), [R * 0.45, e * 0.45, 0]); });
      for (let i = 0; i < 30; i++) s.at([0, 0, 0], [0, (i / 30) * 6.2832, 0], () => s.box(0.24, 1.7, 0.36, cast('#3b362f', 0.7), [R + 0.08, 0, 0]));
    });
  }

  /** Deux grosses chaînes d'un bord à l'autre : c'est elles qui tiennent les machines ensemble. */
  private moorings(s: Sculpt) {
    const iron = cast('#57493a', 0.55), l = 0.46;
    for (const e of [-1, 1]) {
      const [a, b] = [new THREE.Vector3(-9.4, 1.2, e * 9.6), new THREE.Vector3(WALL * M - 1.3, 5.3, e * 6.9)], n = Math.round((a.distanceTo(b) * 1.05) / (l * 0.74));
      const at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - 7.6 * t * (1 - t));
      for (let i = 0; i < n; i++) {
        const [p, q] = [at(i / n), at((i + 1) / n)], d = q.clone().sub(p).normalize(), mid = p.clone().add(q).multiplyScalar(0.5);
        const rot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), i % 2 ? Math.PI / 2 : 0.1)));
        s.at(mid.toArray() as V3, [rot.x, rot.y, rot.z], () => s.run(Array.from({ length: 12 }, (_, k): V3 => { const w = (k / 12) * 6.2832; return [Math.cos(w) * l * 0.55 + Math.sign(Math.cos(w)) * 0.03, 0, Math.sin(w) * l * 0.33]; }), 0.068, iron, 8, 1, true));
      }
    }
  }
}
function flangeAt(s: Sculpt, x: number, z: number, y = 0) { s.at([x, y, z], [0, 0, 0], () => flange(s, 0.03, 0.12, DARKS, 5)); }
/** Le fond de la porte, en petits carreaux : la lueur s'éteint vers les bords. */
function door3(_: THREE.Shape, r: number, low: number) {
  const g = new THREE.PlaneGeometry(2 * r, r - low, 24, 24).translate(0, (r + low) / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), most = Math.sqrt(Math.max(0, (r - 0.03) ** 2 - x * x)); p.setX(i, x * 0.98); if (y > most) p.setY(i, most); }
  return g.toNonIndexed();
}
