import * as THREE from 'three';
import type { Family, Size } from '../evolution';
import { grit } from '../materials';
import { Batch, IRON, matte, RUSTY, type V3 } from '../parts';
import { pick, seeded, wobble } from '../random';
import type { Site } from '../sites';
import { heightAt } from '../terrain';
import { REBAR } from './bits';
import { place, type Mason } from './mason';
import { matter, type Stuff } from './matter';

/** Une boîte dont chaque coin a pris un coup : plus un angle droit, plus deux faces pareilles. */
export function shard(b: Mason, w: number, h: number, d: number, stone: Stuff, rough = 0.3) {
  const { rng } = b;
  const c = Array.from({ length: 8 }, (_, i): V3 => {
    const cut = rng() < 0.3 ? 0.62 : 1;
    return [(i & 1 ? 0.5 : -0.5) * w * cut * (1 - rng() * rough), (i & 2 ? 0.5 : -0.5) * h * (1 - rng() * rough * 0.7), (i & 4 ? 0.5 : -0.5) * d * cut * (1 - rng() * rough)];
  });
  for (const [p, q, r, s] of [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2]]) b.quad(c[p], c[q], c[r], c[s], stone);
}
/** Un bloc cassé, à moitié pris dans le tas. */
export function lump(b: Mason, [x, y, z]: V3, s: number, stones: Stuff[]) {
  const { rng } = b;
  const stone = pick(rng, stones);
  b.at(place(x, y, z, rng() * 6.28, wobble(rng) * 0.5, wobble(rng) * 0.5), () => {
    const flat = rng() < 0.55;
    const [w, h, d] = [s * (0.9 + rng()), s * (flat ? 0.22 : 0.6 + rng() * 0.3), s * (0.7 + rng() * 0.7)];
    shard(b, w, h, d, stone);
    if (rng() < 0.6) b.at(place(w * 0.42, -h * 0.1, d * 0.2, 0.5 + rng(), 0, wobble(rng) * 0.3), () => shard(b, w * 0.55, h * 0.9, d * 0.7, stone));
    if (s > 0.8 && rng() < 0.5) for (let i = 0; i < 3; i++) b.bar([w * 0.4, 0, wobble(rng) * d * 0.4], [1, 0.3 + rng() * 0.5, wobble(rng) * 0.5], 0.5 + rng() * 0.8, REBAR);
  });
}
/** Un fer tordu planté dans les gravats. */
export function bar(b: Mason, at: V3) {
  const { rng } = b;
  b.bar(at, [wobble(rng) * 0.7, 1, wobble(rng) * 0.7], 1.2 + rng() * 2, REBAR, 0.03);
}

const HALF: Record<Size, number> = { 1: 1.35, 2: 2.6, 3: 4.4 };
const STONE = [matte('#8d8270'), matte('#7c7262'), matte('#998d7a')];
/** Un bloc à avaler : béton, fers et poutrelles tordues. Tient dans ±1, posé à y = 0. */
const cast = (size: Size, turn: number) => {
  const rng = seeded(700 + size * 10 + turn);
  const b = new Batch(rng);
  const half = HALF[size];
  b.at(new THREE.Matrix4().makeScale(half, half, half), () => {
    for (let i = 0; i < 3 + size * 2; i++) {
      const s = 0.45 + rng() * 0.45;
      b.box(s * 1.5, s * (0.3 + rng() * 0.4), s, pick(rng, STONE), [wobble(rng) * 0.42, 0.18 + i * (0.6 / (3 + size * 2)), wobble(rng) * 0.42], [wobble(rng) * 0.5, rng() * 6, wobble(rng) * 0.5]);
    }
    for (let i = 0; i < 2 + size; i++) {
      const [a, lean] = [rng() * 6.28, wobble(rng) * 0.4];
      const p: V3 = [wobble(rng) * 0.3, 0.4 + rng() * 0.3, wobble(rng) * 0.3];
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(lean, a, wobble(rng) * 0.3)).setPosition(...p);
      b.at(m, () => {
        // Une poutrelle en I : c'est elle qui vaut quelque chose.
        b.box(0.035, 0.17, 1.9, RUSTY, [0, 0, 0]);
        for (const y of [-0.09, 0.09]) b.box(0.15, 0.03, 1.9, RUSTY, [0, y, 0]);
      });
    }
    for (let i = 0; i < 9 + size * 4; i++) {
      const a = rng() * 6.28;
      const from: V3 = [Math.sin(a) * 0.35, 0.3 + rng() * 0.4, Math.cos(a) * 0.35];
      const mid: V3 = [Math.sin(a) * 0.75, from[1] + 0.25 + rng() * 0.3, Math.cos(a) * 0.75];
      b.beam(from, mid, 0.03, IRON);
      b.beam(mid, [mid[0] + wobble(rng) * 0.3, mid[1] - 0.1 - rng() * 0.3, mid[2] + wobble(rng) * 0.3], 0.03, IRON);
    }
  });
  return b.geometry();
};
const casts = new Map<string, THREE.BufferGeometry>();

/** Un morceau de bâtiment qui vaut de la ferraille : il se grappille comme une épave, et le premier câble l'a. */
export function block(key: string, size: Size, family: Family, scrap: number, x: number, z: number, yaw: number): Site {
  const id = `${size}${Math.floor(yaw * 100) % 3}`;
  let geo = casts.get(id);
  if (!geo) casts.set(id, (geo = cast(size, Number(id[1]))));
  const mesh = new THREE.Mesh(geo, grit);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.worn = { material: grit, layers: mesh.layers.mask };
  const group = new THREE.Group();
  group.add(mesh);
  const at = new THREE.Vector3(x, heightAt(x, z), z);
  const [half, tall] = [HALF[size], HALF[size] * 1.05];
  const buried = tall * 0.12;
  group.position.copy(at).setY(at.y - half * 0.08 - buried);
  group.rotation.y = yaw;
  return { family, size, scrap, half, tall, at, yaw, group, state: 'free', buried, sunk: buried, heart: null, key };
}

interface Crumb {
  p: THREE.Vector3;
  v: THREE.Vector3;
  turn: THREE.Euler;
  spin: number;
  size: number;
  left: number;
  still: boolean;
}
const d = new THREE.Object3D();
/** Les petits morceaux qui sautent quand on ronge et quand ça tombe. */
export class Crumbs {
  readonly mesh: THREE.InstancedMesh;
  private live: Crumb[] = [];

  constructor(geo: THREE.BufferGeometry, private most = 150) {
    this.mesh = new THREE.InstancedMesh(geo, matter(), most);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  throw(at: THREE.Vector3, amount: number, spread: number, force: number, size: number, way?: [number, number]) {
    for (let i = 0; i < amount; i++) {
      if (this.live.length >= this.most) this.live.shift();
      const a = Math.random() * 6.283;
      const r = force * Math.random();
      this.live.push({
        p: new THREE.Vector3(at.x + (Math.random() - 0.5) * spread, at.y + (Math.random() - 0.5) * spread * 0.5, at.z + (Math.random() - 0.5) * spread),
        v: new THREE.Vector3(Math.sin(a) * r + (way?.[0] ?? 0) * force, force * (0.2 + Math.random() * 0.7), Math.cos(a) * r + (way?.[1] ?? 0) * force),
        turn: new THREE.Euler(a, r, a * 2), spin: (Math.random() - 0.5) * 14, size: size * (0.25 + Math.random() ** 2), left: 9 + Math.random() * 8, still: false,
      });
    }
  }

  update(dt: number) {
    this.live = this.live.filter((c) => (c.left -= dt) > 0);
    this.live.forEach((c, i) => {
      if (!c.still) {
        c.v.y -= 16 * dt;
        c.p.addScaledVector(c.v, dt);
        c.turn.x += c.spin * dt;
        c.turn.z += c.spin * 0.7 * dt;
        const ground = heightAt(c.p.x, c.p.z) + c.size * 0.2;
        if (c.p.y < ground && c.v.y < 0) {
          c.p.y = ground;
          c.v.set(c.v.x * 0.4, -c.v.y * 0.22, c.v.z * 0.4);
          c.spin *= 0.4;
          c.still = c.v.y < 1;
        }
      }
      d.position.copy(c.p);
      if (c.left < 2) d.position.y -= (1 - c.left / 2) * c.size;
      d.rotation.copy(c.turn);
      d.scale.setScalar(c.size);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.count = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.live = [];
    this.mesh.count = 0;
  }
}
