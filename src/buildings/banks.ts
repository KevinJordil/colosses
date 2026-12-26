import * as THREE from 'three';
import { OVERLAY } from '../materials';
import { noise, smooth } from '../noise';
import { seeded, wobble } from '../random';
import { heightAt } from '../terrain';
import { BLACK, BRICKS, CONCRETE, REBAR, WOOD } from './bits';
import type { Foot } from './kinds';
import { Mason, place } from './mason';
import { FINISH, matter, stuff, type Matter, type Stuff } from './matter';
import { lump } from './rubble';
import { loam } from './skirt';

/**
 * Le pied d'un bâtiment, tel que cinquante ans de vent l'ont laissé : un talus contre chaque mur, plus haut du côté du vent,
 * une traîne derrière, du sable entré au rez-de-chaussée, et ce qui est tombé des façades, à moitié enfoui.
 * Du décor : les roues suivent `mounds.ts`, qui ne sait rien de ces talus, tous plus bas qu'une roue.
 */
let shared: Matter | null = null;
const chunks = () => (shared ??= matter());

export interface Base {
  feet: Foot[];
  at: THREE.Vector3;
  cos: number;
  sin: number;
  windward: THREE.Vector2;
  seed: number;
  /** De quoi sont faits les murs : ce qui en tombe. */
  stones: Stuff[];
}
/** Au-delà, personne ne distingue un parpaing. */
const SEEN = 240;

export class Banks {
  readonly group = new THREE.Group();

  constructor(private o: Base) {
    const { feet, at } = o;
    const walls = feet.filter((f) => f.from === 0 && f.hx > 0.05);
    const [lo, hi] = [[Infinity, Infinity], [-Infinity, -Infinity]];
    for (const f of walls) for (const [k, c, h] of [[0, f.x, f.hx], [1, f.z, f.hz]] as const) {
      lo[k] = Math.min(lo[k], c - h - 11);
      hi[k] = Math.max(hi[k], c + h + 11);
    }
    if (!walls.length) return;
    this.group.position.set(at.x, 0, at.z);
    this.group.add(this.sand(walls, lo, hi), this.rubble(walls));
  }

  private world(x: number, z: number): [number, number] {
    const { cos, sin, at } = this.o;
    return [at.x + cos * x + sin * z, at.z - sin * x + cos * z];
  }

  /** Distance au mur le plus proche, négative dedans, et de quel côté on en est. */
  private wall(walls: Foot[], x: number, z: number) {
    let best = { d: Infinity, nx: 0, nz: 1 };
    for (const f of walls) {
      const [ax, az] = [Math.abs(x - f.x) - f.hx, Math.abs(z - f.z) - f.hz];
      const d = ax > 0 && az > 0 ? Math.hypot(ax, az) : Math.max(ax, az);
      if (d >= best.d) continue;
      const [ux, uz] = ax > 0 && az > 0 ? [ax / d, az / d] : ax > az ? [1, 0] : [0, 1];
      best = { d, nx: ux * Math.sign(x - f.x || 1), nz: uz * Math.sign(z - f.z || 1) };
    }
    return best;
  }

  /** Épaisseur de sable apporté par le vent. */
  private depth(walls: Foot[], x: number, z: number) {
    const { cos, sin, windward, seed } = this.o;
    const { d, nx, nz } = this.wall(walls, x, z);
    const [wx, wz] = this.world(x, z);
    const face = (cos * nx + sin * nz) * windward.x + (-sin * nx + cos * nz) * windward.y;
    const big = Math.min(1, Math.max(...walls.map((f) => Math.min(f.hx, f.hz))) / 4);
    const [wide, near] = [noise(wx * 0.11 + seed * 7.3, wz * 0.11), noise(wx * 0.34, wz * 0.34 + seed * 3.1)];
    const uneven = smooth(wide * 0.7 + near * 0.3, 0.18, 0.8);
    if (d < 0) {
      // Dedans : le sable entre par les ouvertures au vent et meurt vers le fond.
      return { h: (0.05 + (0.45 + 0.85 * Math.max(0, face)) * uneven * Math.exp(d / (2.2 + 3.4 * Math.max(0, face)))) * (0.5 + 0.5 * big), d };
    }
    const top = (0.5 + 1.35 * Math.max(0, face) + 0.3 * Math.max(0, -face)) * (0.35 + 0.95 * uneven) * (0.45 + 0.55 * big);
    const long = (1.1 + 2.6 * Math.max(0, face) + 3.4 * Math.max(0, -face)) * (0.7 + 0.6 * wide);
    // Le vent creuse un sillon devant un mur exposé, un peu avant le talus.
    const t = d / long;
    return { h: top * Math.exp(-(t ** 1.35)) - 0.05, d };
  }

  private sand(walls: Foot[], lo: number[], hi: number[]) {
    const { at, cos, sin } = this.o;
    const step = 0.8;
    const [nx, nz] = [Math.ceil((hi[0] - lo[0]) / step), Math.ceil((hi[1] - lo[1]) / step)];
    const count = (nx + 1) * (nz + 1);
    const [pos, normal, tint, kind, face] = [new Float32Array(count * 3), new Int8Array(count * 4), new Uint8Array(count * 4).fill(255), new Uint8Array(count * 4), new Float32Array(count * 4).fill(1)];
    const [tall, thick] = [new Float32Array(count), new Float32Array(count)];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i;
      const [x, z] = [lo[0] + i * step, lo[1] + j * step];
      const [wx, wz] = this.world(x, z);
      const { h, d } = this.depth(walls, x, z);
      const ground = heightAt(wx, wz);
      tall[k] = (d < 0 ? Math.max(ground, at.y) : ground) + h;
      thick[k] = h;
      pos.set([wx - at.x, tall[k], wz - at.z], k * 3);
      tint[k * 4 + 3] = (d < 0 ? 1 : smooth(h, -0.03, 0.06)) * 255;
      kind.set([FINISH.sable, 128, 60, (1 - smooth(d, -1.2, 1.6)) * (d < -0.5 ? 1 : 0.55) * 255], k * 4);
    }
    const n = new THREE.Vector3();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const h = (a: number, b: number) => tall[Math.min(nz, Math.max(0, b)) * (nx + 1) + Math.min(nx, Math.max(0, a))];
      const [u, v] = [h(i - 1, j) - h(i + 1, j), h(i, j - 1) - h(i, j + 1)];
      n.set(cos * u + sin * v, step * 2, -sin * u + cos * v).normalize();
      normal.set([n.x * 127, n.y * 127, n.z * 127, 0], (j * (nx + 1) + i) * 4);
    }
    const index: number[] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      if ([k, k + 1, k + nx + 1, k + nx + 2].every((c) => thick[c] < 0.0)) continue;
      index.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tint, 4, true));
    geo.setAttribute('aStuff', new THREE.BufferAttribute(kind, 4, true));
    geo.setAttribute('aFace', new THREE.BufferAttribute(face, 4));
    geo.setIndex(index);
    const mesh = new THREE.Mesh(geo, loam());
    mesh.receiveShadow = true;
    mesh.layers.set(OVERLAY);
    mesh.renderOrder = -1;
    return mesh;
  }

  /** Une foule de petits éclats, quelques blocs, des fers et des planches : serrés au ras du mur, plus rares au loin. */
  private rubble(walls: Foot[]) {
    const { at, seed, stones } = this.o;
    const rng = seeded(8100 + seed);
    const b = new Mason(rng);
    const around = walls.reduce((sum, f) => sum + (f.hx + f.hz) * 4, 0);
    b.piece('sol', () => {
      const heaps = Array.from({ length: Math.round(around / 11) }, () => ({ s: rng(), size: 0.5 + rng() }));
      const total = Math.min(330, Math.round(around * 2.6));
      for (let i = 0; i < total; i++) {
        const f = walls[Math.floor(rng() * walls.length)];
        // Deux sur trois font partie d'un éboulis, le reste est semé au hasard.
        const heap = rng() < 0.66 ? heaps[Math.floor(rng() * heaps.length)] : null;
        const s = ((heap ? heap.s + wobble(rng) * 0.035 * heap.size : rng()) % 1 + 1) % 1;
        const out = 0.15 + rng() ** 2 * (heap ? 2.6 * heap.size : 5.5);
        const [w, l] = [f.hx * 2, f.hz * 2];
        let t = s * 2 * (w + l);
        let [x, z] = [0, 0];
        if (t < w) [x, z] = [t - f.hx, f.hz + out];
        else if ((t -= w) < l) [x, z] = [f.hx + out, f.hz - t];
        else if ((t -= l) < w) [x, z] = [f.hx - t, -f.hz - out];
        else [x, z] = [-f.hx - out, t - w - f.hz];
        [x, z] = [x + f.x, z + f.z];
        const [wx, wz] = this.world(x, z);
        const { h, d } = this.depth(walls, x, z);
        if (d < 0.05) continue;
        const y = heightAt(wx, wz) + Math.max(0, h);
        const [px, pz] = [wx - at.x, wz - at.z];
        const size = 0.07 + rng() ** 3.2 * (heap ? 1.1 : 0.6);
        const what = rng();
        const pile = heap ? Math.max(0, 0.5 - out * 0.22) * heap.size * rng() : 0;
        if (what < 0.8) lump(b, [px, y + pile + size * 0.06, pz], size, stones);
        else if (what < 0.88) b.bar([px, y - 0.1, pz], [wobble(rng) * 0.9, 0.35 + rng() * 0.6, wobble(rng) * 0.9], 0.6 + rng() * 1.4, REBAR, 0.018);
        else if (what < 0.96) b.box(0.14, 0.03, 0.8 + rng() * 1.6, WOOD, [px, y + 0.05 + pile, pz], [wobble(rng) * 0.25, rng() * 6.28, wobble(rng) * 0.3]);
        else b.at(place(px, y + 0.08 + pile, pz, rng() * 6.28, wobble(rng) * 0.3, wobble(rng) * 0.3), () => {
          // Une tôle qui a plié en tombant.
          const [a, c, m] = [0.5 + rng() * 0.6, 0.5 + rng() * 0.8, rng() < 0.8 ? stuff('tole', '#7a6550', 0.8) : BLACK];
          b.quad([-a, 0, c / 2], [0, 0.12, c / 2], [0, 0.1, -c / 2], [-a, 0.02, -c / 2], m, true);
          b.quad([0, 0.12, c / 2], [a, -0.05, c / 2 - 0.1], [a, 0.05, -c / 2], [0, 0.1, -c / 2], m, true);
        });
      }
    });
    const { geo } = b.build();
    for (const key of ['skinIndex', 'skinWeight']) geo.deleteAttribute(key);
    const mesh = new THREE.Mesh(geo, chunks());
    mesh.castShadow = mesh.receiveShadow = true;
    const lod = new THREE.LOD();
    const mid = geo.boundingSphere!.center;
    lod.position.set(mid.x, mid.y, mid.z);
    mesh.position.copy(mid).negate();
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Object3D(), SEEN);
    return lod;
  }

  free() {
    this.group.removeFromParent();
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}

/** Ce qui se détache de ses murs. */
export const stonesOf = (kind: string, seed: number): Stuff[] => {
  const raw = CONCRETE[seed % CONCRETE.length];
  if (kind === 'usine' || kind === 'cheminee') return [stuff('brique', BRICKS[seed % BRICKS.length], 0.6, 0.4), stuff('brique', BRICKS[(seed + 1) % BRICKS.length], 0.7, 0.4), raw];
  if (kind === 'citerne') return [raw, stuff('acier', '#5f5348', 0.8)];
  return [raw, raw, stuff('beton', '#8a7f6c', 0.7)];
};
