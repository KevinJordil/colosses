import * as THREE from 'three';
import { burial } from './burial';
import { cut } from './cut';
import { debrisOf, mounds } from './debris';
import { FAMILY_IDS, type Family } from './evolution';
import type { Landmark } from './landmarks';
import { grit, oreMap, OVERLAY, WIND } from './materials';
import { wealthAt } from './areas';
import { fromSparse, fromSteps, toSparse, toSteps } from './net/bits';
import { seeded, wobble, type Rng } from './random';
import { roadAt } from './roads';
import { heightAt, noise, PLAY_RADIUS } from './terrain';

/** La traînée de débris laissée par un géant : on la suit en grattant, et elle mène à lui. */
export interface Trail {
  family: Family;
  landmark: Landmark;
  /** Du bout le plus lointain jusqu'au pied du géant. */
  points: THREE.Vector3[];
}

/** Une tache de métal à verser. */
type Pour = [x: number, z: number, radius: number, rich: number, family: Family];

interface Shard {
  x: number;
  z: number;
  mesh: THREE.InstancedMesh;
  slot: number;
  gone: boolean;
  /** Le sable poussé contre lui. */
  sand: THREE.InstancedMesh;
  pile: number;
}

const CELL = 2;
const SPAN = Math.ceil((PLAY_RADIUS + 24) / CELL);
const ROW = SPAN * 2;
/** Ferraille par mètre carré au cœur d'une traînée. */
const YIELD = 0.12;
/** Mètres entre deux points d'une traînée. */
const STEP = 5;
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Quelques poches pauvres, partout hors des traînées ; bien plus grasses à la Casse, rien dans le sel ni sous l'asphalte. Le même fond à chaque partie. */
let pockets: Float32Array | null = null;
function prospect() {
  const out = new Float32Array(ROW * ROW);
  for (let j = 0; j < ROW; j++) for (let i = 0; i < ROW; i++) {
    const x = (i - SPAN + 0.5) * CELL, z = (j - SPAN + 0.5) * CELL;
    const pocket = noise(x / 17 + 31, z / 17 + 8);
    const { more, less } = wealthAt(x, z);
    const poor = 0.012 + 0.09 * THREE.MathUtils.smoothstep(pocket, 0.62, 0.9);
    const here = more ? poor + more * 0.42 * THREE.MathUtils.smoothstep(pocket, 0.45, 0.8) : poor;
    out[j * ROW + i] = here * (1 - Math.max(less, roadAt(x, z)));
  }
  return out;
}

/** Côté des carreaux où sont rangés les débris, en mètres. */
const PLOT = 16;
/** Le métal d'une partie, une fois pour toutes : ce qui est gratté ne revient pas. */
export class Ore {
  readonly group = new THREE.Group();
  readonly trails: Trail[] = [];
  /** Teneur restante et famille de chaque case de sable. */
  private rich = new Float32Array(ROW * ROW);
  /** Ce qui dort plus profond : seules certaines pièces l'atteignent. */
  private under = new Float32Array(ROW * ROW);
  private kind = new Uint8Array(ROW * ROW);
  private pixels = new Uint8Array(ROW * ROW);
  private map = new THREE.DataTexture(this.pixels, ROW, ROW, THREE.RedFormat);
  private dirty = true;
  /** Lignes de la carte changées depuis le dernier envoi à la carte graphique. */
  private rows = new Set<number>();
  private sent = false;
  /** Cases grattées et débris broyés pour de bon, les mêmes chez tous les joueurs. */
  private dug = new Uint8Array(ROW * ROW);
  private crushed = new Set<number>();
  /** Ce que mes machines viennent de prendre, pas encore dit aux autres. */
  private fresh = { dug: [] as number[], shards: [] as number[] };
  /** Vrai pendant qu'une copie gratte : elle creuse pour l'œil, son propriétaire dira où exactement. */
  mimed = false;
  private shards: Shard[] = [];
  private sinking = new Map<Shard, ReturnType<typeof burial>>();
  /** Leurs rangs, par carreaux de sable : on ne regarde que ceux d'à côté. */
  private plots = new Map<number, number[]>();
  private *around(x: number, z: number, radius: number) {
    const [i0, i1, j0, j1] = [x - radius, x + radius, z - radius, z + radius].map((v) => Math.floor(v / PLOT));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const plot = this.plots.get(j * 4096 + i);
      if (plot) yield* plot;
    }
  }
  /** Ce qui dort sous le sable avec un géant : sa traînée et ses débris. */
  private hidden = new Map<Landmark, { pours: Pour[]; tips: { shard: Shard; matrix: THREE.Matrix4; pile: THREE.Matrix4 }[] }>();

  constructor(seed: number, landmarks: Landmark[]) {
    const rng = seeded(seed);
    for (const l of landmarks) for (let i = 0; i < 2; i++) this.trace(rng, l, i);
    pockets ??= prospect();
    for (let k = 0; k < pockets.length; k++) {
      this.rich[k] = Math.max(this.rich[k], pockets[k]);
      this.under[k] = 0.01 + 0.5 * this.rich[k];
      this.pixels[k] = this.shade(k);
    }
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter;
    this.map.onUpdate = () => {
      this.sent = true;
      this.rows.clear();
    };
    oreMap.uOre.value = this.map;
    oreMap.uOreSpan.value = ROW * CELL;
    this.sprinkle(rng);
    this.update();
  }

  /** Une traînée sinueuse : fine et pauvre au loin, large et riche au pied du géant. */
  private trace(rng: Rng, landmark: Landmark, nth: number) {
    const { at, family, size, reach } = landmark;
    const aim = landmark.toward?.[nth];
    const home = aim ? Math.atan2(aim[0] - at.x, aim[1] - at.z) : Math.atan2(-at.x, -at.z);
    // La première part vers le centre du désert : on finit toujours par la croiser.
    let yaw = home + (nth && !aim ? (rng() < 0.5 ? -1 : 1) * (1.5 + rng() * 0.9) : wobble(rng) * 0.12);
    const count = Math.round((nth ? 80 + rng() * 50 : 115 + rng() * 45) / STEP);
    const bend = wobble(rng) * 0.05;
    let [x, z] = [at.x + Math.sin(yaw) * (reach + 7), at.z + Math.cos(yaw) * (reach + 7)];
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      if (Math.hypot(x, z) > PLAY_RADIUS - 8) break;
      points.push(new THREE.Vector3(x, heightAt(x, z), z));
      const near = 1 - i / count;
      const spill: Pour = [x, z, (3.6 + near * 3.4 + wobble(rng)) * [1, 1.3, 1.7][size - 1], 0.4 + near * 0.6, family];
      if (landmark.asleep) this.asleep(landmark).pours.push(spill);
      else this.pour(...spill);
      yaw += bend + wobble(rng) * 0.2 + (nth && !aim ? 0 : Math.sin(home - yaw) * 0.12);
      x += Math.sin(yaw) * STEP;
      z += Math.cos(yaw) * STEP;
    }
    this.trails.push({ family, landmark, points: points.reverse() });
  }

  private asleep(l: Landmark) {
    const kept = this.hidden.get(l) ?? { pours: [], tips: [] };
    this.hidden.set(l, kept);
    return kept;
  }

  /** La tempête découvre un géant : sa traînée apparaît avec lui. */
  reveal(l: Landmark) {
    const kept = this.hidden.get(l);
    if (!kept) return;
    this.hidden.delete(l);
    for (const p of kept.pours) this.pour(...p, true);
    for (const { shard, matrix, pile } of kept.tips) {
      shard.gone = false;
      this.put(shard, matrix, pile);
    }
    this.dirty = true;
  }

  private pour(x: number, z: number, radius: number, rich: number, family: Family, late = false) {
    const n = Math.ceil(radius / CELL);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const [px, pz] = [x + i * CELL, z + j * CELL];
      const k = this.cell(px, pz);
      if (k < 0) continue;
      const edge = 1 - THREE.MathUtils.smoothstep(Math.hypot(i, j) * CELL, radius * 0.45, radius);
      const here = rich * edge * (0.65 + 0.5 * noise(px / 5, pz / 5));
      if (here <= this.rich[k]) continue;
      this.rich[k] = here;
      this.kind[k] = FAMILY_IDS.indexOf(family) + 1;
      if (!late) continue;
      this.under[k] = Math.max(this.under[k], 0.01 + 0.5 * here);
      this.pixels[k] = this.shade(k);
    }
  }

  private cell(x: number, z: number) {
    const [i, j] = [Math.floor(x / CELL) + SPAN, Math.floor(z / CELL) + SPAN];
    return i < 0 || j < 0 || i >= ROW || j >= ROW ? -1 : j * ROW + i;
  }

  private shade(k: number) {
    return THREE.MathUtils.clamp((this.rich[k] - 0.05) * 265, 0, 255);
  }

  /** Une dent du tambour avance de `ds` mètres ici, `deep` part du métal profond comprise : rend la ferraille sortie du sable, une seule fois. */
  dig(x: number, z: number, ds: number, deep = 0): { metal: number; family: Family | null } {
    const k = this.cell(x, z);
    if (k < 0) return { metal: 0, family: null };
    const taken = this.rich[k] * (1 - Math.exp(-ds * 1.7));
    this.rich[k] -= taken;
    const below = this.under[k] * (1 - Math.exp(-ds * 1.7 * deep));
    this.under[k] -= below;
    this.pixels[k] = this.shade(k);
    this.touch(k);
    if (!this.mimed && !this.dug[k]) {
      this.dug[k] = 1;
      this.fresh.dug.push(k);
    }
    return { metal: (taken + below) * CELL * CELL * YIELD, family: this.kind[k] ? FAMILY_IDS[this.kind[k] - 1] : null };
  }

  private touch(k: number) {
    this.dirty = true;
    this.rows.add(Math.floor(k / ROW));
  }

  /** Ce qu'on devine à la couleur du sable, de 0 à 1. */
  wealth(x: number, z: number) {
    return this.rich[this.cell(x, z)] ?? 0;
  }

  sweep(roller: { contact: THREE.Vector3; width: number; radius: number }, yaw: number, travel: number, vacuum: number) {
    const edge = cut(roller.width, roller.radius, yaw, travel, vacuum);
    return this.crush(roller.contact.x, roller.contact.z, edge.range, edge.touches);
  }

  crush(x: number, z: number, radius: number, touches?: (dx: number, dz: number) => boolean): THREE.Vector3[] {
    const hit: THREE.Vector3[] = [];
    for (const i of this.around(x, z, radius)) {
      const s = this.shards[i];
      if (s.gone || (touches ? !touches(s.x - x, s.z - z) : Math.hypot(s.x - x, s.z - z) > radius)) continue;
      // Acquis immédiatement, mais le morceau se déplace encore un peu vers le point de contact.
      s.gone = true;
      const pull = Math.min(0.35, 0.6 / Math.max(0.1, Math.hypot(s.x - x, s.z - z)));
      this.sinking.set(s, burial(s.mesh.instanceMatrix, s.slot, s.sand.instanceMatrix, s.pile, (x - s.x) * pull, (z - s.z) * pull, 0.19));
      if (!this.mimed) {
        this.crushed.add(i);
        this.fresh.shards.push(i);
      }
      hit.push(new THREE.Vector3(s.x, heightAt(s.x, s.z), s.z));
    }
    return hit;
  }

  nearestShard(p: THREE.Vector3, radius: number): THREE.Vector3 | null {
    let best: Shard | null = null;
    let least = radius;
    for (const i of this.around(p.x, p.z, radius)) {
      const s = this.shards[i];
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (!s.gone && d < least) [best, least] = [s, d];
    }
    return best && new THREE.Vector3(best.x, heightAt(best.x, best.z), best.z);
  }

  /** Chemin vers un géant : par sa traînée quand le détour en vaut la peine, sinon tout droit (vide). */
  route(from: THREE.Vector3, landmark: Landmark): THREE.Vector3[] {
    const direct = Math.hypot(landmark.at.x - from.x, landmark.at.z - from.z);
    let best: THREE.Vector3[] = [];
    let least = direct * 1.3 + 15;
    for (const { points } of this.trails.filter((t) => t.landmark === landmark)) points.forEach((p, i) => {
      const long = Math.hypot(p.x - from.x, p.z - from.z) + (points.length - i) * STEP;
      // Une traînée déjà grattée ne mérite plus de détour.
      if (long >= least || this.rich[this.cell(p.x, p.z)] < 0.2) return;
      least = long;
      best = points.filter((_, k) => k >= i && (k - i) % 3 === 0);
    });
    return best;
  }

  private lose(i: number) {
    const s = this.shards[i];
    if (!s || s.gone) return;
    s.gone = true;
    this.put(s, GONE, GONE);
  }

  private put(s: Shard, matrix: THREE.Matrix4, pile: THREE.Matrix4) {
    s.mesh.setMatrixAt(s.slot, matrix);
    s.sand.setMatrixAt(s.pile, pile);
    s.mesh.instanceMatrix.needsUpdate = s.sand.instanceMatrix.needsUpdate = true;
  }

  /** Tout ce qui est déjà parti, pour celui qui arrive en cours de partie. */
  get scars() {
    return { dug: toSparse(this.dug), shards: toSteps([...this.crushed]) };
  }

  /** Ce que mes machines ont pris depuis la dernière fois ; rien si rien. */
  news() {
    const { dug, shards } = this.fresh;
    if (!dug.length && !shards.length) return null;
    this.fresh = { dug: [], shards: [] };
    return { dug: toSteps(dug), shards: toSteps(shards) };
  }

  /** Vide le sable aux mêmes endroits que chez les autres. */
  scar({ dug, shards }: { dug: string; shards: string }, all = false) {
    (all ? fromSparse : fromSteps)(dug, (k) => {
      if (k >= this.dug.length || this.dug[k]) return;
      this.dug[k] = 1;
      this.rich[k] *= 0.1;
      this.pixels[k] = this.shade(k);
      this.touch(k);
    });
    fromSteps(shards, (i) => {
      if (i >= this.shards.length) return;
      this.crushed.add(i);
      this.lose(i);
    });
  }

  /** Envoie au sable ce qui a changé. */
  update(dt = 0) {
    for (const [s, tick] of this.sinking) if (tick(dt)) {
      this.put(s, GONE, GONE);
      this.sinking.delete(s);
    }
    if (!this.dirty) return;
    this.dirty = false;
    // La carte est grande : une fois envoyée en entier, seules les lignes grattées repartent (three.js compte quatre valeurs par case).
    this.map.clearUpdateRanges();
    if (this.sent && this.rows.size <= 64) for (const row of this.rows) this.map.addUpdateRange(row * ROW * 4, ROW * 4);
    this.map.needsUpdate = true;
  }

  /** Chaque traînée est semée des morceaux de son géant : les petits au loin, les gros à son pied, couchés et à moitié bus par le sable. */
  private sprinkle(rng: Rng) {
    interface Bit { x: number; z: number; k: number; which: number; trail: number }
    const lots = new Map<THREE.BufferGeometry, Bit[]>();
    const counts = this.trails.map(() => 0);
    this.trails.forEach(({ family, landmark, points }, trail) => {
      const kinds = debrisOf(family, landmark.kind);
      let last = -1;
      points.forEach((p, i) => {
        const near = i / points.length;
        const n = 0.5 + near * 0.9;
        for (let k = 0; k < n; k++) if (rng() < n - k) {
          // Jamais deux fois le même de suite.
          let which = Math.floor(rng() * (kinds.length - (last < 0 ? 0 : 1)));
          if (last >= 0 && which >= last) which++;
          last = which;
          const wide = 2.5 + rng() * 4.5;
          const a = rng() * 6.283;
          const big = (0.55 + near * 0.6 + rng() ** 4 * 1.5 * (0.4 + near)) * (0.8 + landmark.size * 0.2);
          const list = lots.get(kinds[which]) ?? [];
          lots.set(kinds[which], list);
          list.push({ x: p.x + Math.sin(a) * wide, z: p.z + Math.cos(a) * wide, k: big, which, trail });
          counts[trail]++;
        }
      });
    });
    const sands = this.trails.map(({ points }, t) => {
      if (!counts[t]) return null;
      const mid = points[points.length >> 1];
      return { mesh: mounds(counts[t]), mid, used: 0 };
    });
    const [dummy, pile, up, normal, lie, spin] = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Quaternion()];
    for (const [geometry, list] of lots) {
      const solid = new THREE.InstancedMesh(geometry, grit, list.length);
      solid.castShadow = solid.receiveShadow = true;
      solid.frustumCulled = false;
      this.group.add(solid);
      list.forEach(({ x, z, k, trail }, slot) => {
        const { landmark: l } = this.trails[trail];
        const sand = sands[trail]!;
        const ground = heightAt(x, z);
        normal.set(heightAt(x - k, z) - heightAt(x + k, z), k * 2, heightAt(x, z - k) - heightAt(x, z + k)).normalize();
        lie.setFromUnitVectors(up, normal);
        // Les plus grosses carcasses livrent surtout une arête ou une jante.
        // Même nombre de tirages pour conserver les positions sur le réseau.
        const exposed = 0.88 * k ** 0.78;
        dummy.position.set(x, ground - (0.13 + rng() ** 1.4 * 0.29) * exposed, z);
        dummy.rotation.set(wobble(rng) * 0.16, rng() * 6.283, wobble(rng) * 0.16);
        dummy.quaternion.premultiply(lie);
        dummy.scale.setScalar(exposed);
        dummy.updateMatrix();
        // Le sable s'appuie du côté du vent, et déborde un peu.
        const wide = exposed * (0.85 + rng() * 0.45);
        pile.position.set(x - WIND.x * 0.3 * exposed - sand.mid.x, ground - 0.02 - sand.mid.y, z - WIND.y * 0.3 * exposed - sand.mid.z);
        pile.quaternion.copy(lie).multiply(spin.setFromAxisAngle(up, wobble(rng) * 0.4));
        pile.scale.set(wide, wide * (0.6 + rng() * 0.6), wide);
        pile.updateMatrix();
        solid.setMatrixAt(slot, dummy.matrix);
        sand.mesh.setMatrixAt(sand.used, pile.matrix);
        const shard: Shard = { x, z, mesh: solid, slot, gone: !!l.asleep, sand: sand.mesh, pile: sand.used++ };
        const plot = Math.floor(shard.z / PLOT) * 4096 + Math.floor(shard.x / PLOT);
        if (!this.plots.get(plot)?.push(this.shards.length)) this.plots.set(plot, [this.shards.length]);
        this.shards.push(shard);
        if (l.asleep) this.asleep(l).tips.push({ shard, matrix: dummy.matrix.clone(), pile: pile.matrix.clone() });
      });
    }
    for (const s of sands) if (s) {
      // Le tour se mesure avant de cacher ceux qui dorment.
      s.mesh.computeBoundingSphere();
      const lod = new THREE.LOD();
      lod.layers.enable(OVERLAY);
      lod.position.copy(s.mid);
      lod.addLevel(s.mesh, 0);
      lod.addLevel(new THREE.Object3D(), 150 + s.mesh.boundingSphere!.radius);
      this.group.add(lod);
    }
    for (const { tips } of this.hidden.values()) for (const { shard } of tips) this.put(shard, GONE, GONE);
  }

  free() {
    this.map.dispose();
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      // Les débris sont coulés une fois pour toutes ; le sable est à cette partie.
      if (o.material !== grit) o.geometry.dispose();
      o.dispose();
    });
  }
}
