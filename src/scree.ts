import * as THREE from 'three';
import type { Fighter } from './arena';
import { lieOf, newLie, PLAY_RADIUS, type Lie } from './areas';
import { burial } from './burial';
import { mounds } from './debris';
import { DEADWOOD, MIDDLE, PEBBLES, ROCKS, SMALL, type Draw } from './litter';
import { air, grit, OVERLAY, WIND } from './materials';
import { noise, smooth } from './noise';
import { Batch } from './parts';
import { seeded, wobble } from './random';
import { heightAt } from './relief';
import { roadAt } from './roads';
import type { Part, Stage } from './stage';
import { tuft, tuftMaterial, type Species } from './tufts';

/**
 * Ce qui jonche le sable : pierres, herbes sèches, ferraille menue. Rien ne donne mieux la vitesse que ce qui défile au pied des roues.
 * Semé autour de la caméra seulement, toujours pareil au même endroit : on n'en garde rien en mémoire.
 * Une machine qui passe l'écrase. Du décor : rien ne bloque, rien ne rapporte.
 */

/** Un nombre de 0 à 1 qui ne dépend que de la case. */
const chance = (i: number, j: number, n: number) => {
  const h = Math.imul(i * 374761 + j * 668265 + n * 97531, 1274126177);
  return (((h ^ (h >>> 15)) >>> 0) % 65536) / 65536;
};

/** Une sorte d'objet, dessinée une fois. `sink` : part de sa taille sous le sable ; `flat` : il se couche dans la pente ; `pile` : le vent y a fait une butte. */
interface Sort {
  draw: Draw | Species;
  size: [least: number, most: number, rare: number];
  sink: number;
  flat: number;
  pile?: number;
}
const some = (draws: Draw[], rest: Omit<Sort, 'draw'>): Sort[] => draws.map((draw) => ({ draw, ...rest }));
const SORTS: Record<'rock' | 'pebble' | 'small' | 'middle' | 'wood' | 'grass' | 'poor' | 'shrub', Sort[]> = {
  rock: some(ROCKS, { size: [0.3, 1.9, 3], sink: 0.16, flat: 0.6, pile: 1.5 }),
  pebble: [{ draw: PEBBLES, size: [0.8, 1.7, 1], sink: 0.01, flat: 1 }],
  small: some(SMALL, { size: [0.8, 1.7, 1.8], sink: 0, flat: 0.9 }),
  middle: some(MIDDLE, { size: [0.8, 1.9, 3], sink: 0.07, flat: 0.8, pile: 0.95 }),
  wood: [{ draw: DEADWOOD, size: [0.6, 1.6, 2], sink: 0.05, flat: 1, pile: 0.8 }],
  grass: [{ draw: 'drinn', size: [0.7, 1.5, 1.5], sink: 0, flat: 0.3, pile: 0.8 }, { draw: 'chaume', size: [0.7, 1.4, 1], sink: 0, flat: 0.4, pile: 0.6 }],
  poor: [{ draw: 'brins', size: [0.7, 1.4, 1], sink: 0, flat: 0.5 }, { draw: 'chaume', size: [0.35, 0.7, 1], sink: 0, flat: 0.5 }],
  shrub: [{ draw: 'armoise', size: [0.8, 1.7, 2], sink: 0, flat: 0.3, pile: 0.8 }, { draw: 'mort', size: [0.7, 1.7, 2], sink: 0, flat: 0.3, pile: 0.6 }],
};
type Kind = keyof typeof SORTS;

const GONE = new THREE.Matrix4().makeScale(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const [m, q, q2, p, s, n] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

/** Un dessin, posé en autant d'exemplaires qu'il faut. Chacun garde sa place tant qu'il est là : son grain ne saute pas. */
class Pool {
  private free: number[] = [];
  protected count = 0;
  constructor(readonly store: THREE.InstancedBufferAttribute, readonly mesh: THREE.InstancedMesh | null = null) {
    if (mesh) mesh.count = 0;
  }
  private put(slot: number, at: THREE.Matrix4) {
    at.toArray(this.store.array, slot * 16);
    this.store.needsUpdate = true;
  }
  take(at: THREE.Matrix4) {
    const slot = this.free.pop() ?? this.count++;
    if (this.mesh) this.mesh.count = this.count;
    this.put(slot, at);
    return slot;
  }
  leave(slot: number) {
    this.put(slot, GONE);
    this.free.push(slot);
  }
}
const [cone, ball] = [new THREE.Frustum(), new THREE.Sphere()];
/** Ce que herd.ts ne ramasse pas, brins et buttes : à chaque image, seulement ceux qu'on voit, et de loin un dessin plus simple. */
class Grown extends Pool {
  constructor(private levels: { mesh: THREE.InstancedMesh; until: number }[], private radius: number, most: number) {
    super(new THREE.InstancedBufferAttribute(new Float32Array(most * 16), 16));
    for (const { mesh } of levels) {
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
  }
  sort(eye: THREE.Vector3) {
    const from = this.store.array;
    const used = this.levels.map(() => 0);
    for (let i = 0; i < this.count; i++) {
      const o = i * 16;
      const size = Math.hypot(from[o], from[o + 1], from[o + 2]);
      if (size < 1e-6) continue;
      ball.center.set(from[o + 12], from[o + 13], from[o + 14]);
      // Un peu plus large que le champ : la caméra tourne encore après ce tri.
      ball.radius = size * this.radius + 5;
      if (!cone.intersectsSphere(ball)) continue;
      const far = ball.center.distanceTo(eye) / size;
      const k = this.levels.findIndex((l) => far < l.until);
      if (k < 0) continue;
      const to = this.levels[k].mesh.instanceMatrix.array;
      const at = used[k]++ * 16;
      for (let n = 0; n < 16; n++) to[at + n] = from[o + n];
    }
    this.levels.forEach(({ mesh }, k) => {
      mesh.count = used[k];
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, used[k] * 16);
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}
interface Stock {
  sort: Sort;
  pool: Pool;
  metal: boolean;
}

interface Laid {
  i: number;
  j: number;
  x: number;
  z: number;
  size: number;
  stock: Stock;
  slot: number;
  pile: number;
}

/** Une grille carrée qui suit la caméra ; `pick` dit ce que porte chaque case. */
class Field {
  private held: Int32Array;
  private laid: (Laid | null)[];
  // Le décor est recyclé avec la caméra. Les traces restent attachées aux cases du monde.
  private trampled = new Set<number>();
  private sinking = new Map<number, ReturnType<typeof burial>>();
  private extent: number;
  constructor(readonly cell: number, readonly side: number, private pick: (x: number, z: number, i: number, j: number) => { kind: Kind; which: number } | null, private stocks: Map<Sort, Stock>, private sand: Pool) {
    this.extent = Math.ceil((PLAY_RADIUS + 20) / cell) + 1;
    this.held = new Int32Array(side * side * 2).fill(1e6);
    this.laid = new Array<Laid | null>(side * side).fill(null);
  }
  private at(i: number, j: number) {
    const { side } = this;
    return (((j % side) + side) % side) * side + (((i % side) + side) % side);
  }

  clear(reset = false) {
    if (reset) this.trampled.clear();
    this.laid.forEach((_, k) => this.lift(k));
    this.held.fill(1e6);
  }

  follow(x: number, z: number) {
    const { cell, side, held } = this;
    const [cx, cz] = [Math.floor(x / cell), Math.floor(z / cell)];
    for (let j = cz - side / 2; j < cz + side / 2; j++) for (let i = cx - side / 2; i < cx + side / 2; i++) {
      const k = this.at(i, j);
      if (held[k * 2] === i && held[k * 2 + 1] === j) continue;
      held[k * 2] = i;
      held[k * 2 + 1] = j;
      this.lift(k);
      this.sow(k, i, j);
    }
  }

  private lift(k: number) {
    const one = this.laid[k];
    if (!one) return;
    this.sinking.delete(k);
    one.stock.pool.leave(one.slot);
    if (one.pile >= 0) this.sand.leave(one.pile);
    this.laid[k] = null;
  }

  private sow(k: number, i: number, j: number) {
    const [x, z] = [(i + chance(i, j, 1)) * this.cell, (j + chance(i, j, 2)) * this.cell];
    if (x * x + z * z > (PLAY_RADIUS + 20) ** 2) return;
    if (this.trampled.has(j * 2 * this.extent + i)) return;
    const what = this.pick(x, z, i, j);
    if (!what) return;
    const sort = SORTS[what.kind][what.which % SORTS[what.kind].length];
    const stock = this.stocks.get(sort)!;
    const [least, most, rare] = sort.size;
    const size = least + (most - least) * chance(i, j, 4) ** rare;
    const y = heightAt(x, z);
    n.set(heightAt(x - 0.8, z) - heightAt(x + 0.8, z), 1.6, heightAt(x, z - 0.8) - heightAt(x, z + 0.8)).normalize();
    q.setFromUnitVectors(UP, p.copy(UP).lerp(n, sort.flat).normalize()).multiply(q2.setFromAxisAngle(UP, chance(i, j, 5) * 6.283));
    const tall = 0.8 + 0.4 * chance(i, j, 6);
    m.compose(p.set(x, y - sort.sink * size * (0.5 + 1.2 * chance(i, j, 7)), z), q, s.set(size, size * tall, size));
    const slot = stock.pool.take(m);
    let pile = -1;
    if (sort.pile) {
      const wide = size * sort.pile * (0.75 + 0.5 * chance(i, j, 8));
      q.setFromUnitVectors(UP, n);
      m.compose(p.set(x - WIND.x * 0.16 * wide, y - 0.015, z - WIND.y * 0.16 * wide), q, s.set(wide, wide * (0.45 + 0.5 * chance(i, j, 9)), wide));
      pile = this.sand.take(m);
    }
    this.laid[k] = { i, j, x, z, size, stock, slot, pile };
  }

  settle(dt: number) {
    for (const [k, tick] of this.sinking) if (tick(dt)) this.lift(k);
  }

  /** Un seul impact par case même si deux machines passent ensemble. */
  *tread(x: number, z: number, long: number, wide: number, yaw: number, speed: number) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const far = Math.hypot(long, wide);
    const { cell, held } = this;
    for (let j = Math.floor((z - far) / cell); j <= Math.floor((z + far) / cell); j++) for (let i = Math.floor((x - far) / cell); i <= Math.floor((x + far) / cell); i++) {
      const k = this.at(i, j);
      const one = this.laid[k];
      if (!one || held[k * 2] !== i || held[k * 2 + 1] !== j || this.sinking.has(k)) continue;
      const [dx, dz] = [one.x - x, one.z - z];
      if (Math.abs(dx * sin + dz * cos) > long || Math.abs(dx * cos - dz * sin) > wide) continue;
      this.trampled.add(j * 2 * this.extent + i);
      const push = THREE.MathUtils.clamp(speed * 0.035, -0.5, 0.5);
      this.sinking.set(k, burial(one.stock.pool.store, one.slot, this.sand.store, one.pile, sin * push, cos * push, 0.29 - Math.abs(push) * 0.3));
      yield one;
    }
  }
}

export const LITTER = 'jonchée';
export class Scree implements Part {
  readonly group = new THREE.Group();
  private fields: Field[];
  /** Ce qui se dessine soi-même : les brins et leurs buttes. Le métal et les pierres passent par herd.ts. */
  private grown = new THREE.Group();
  private sorted: Grown[] = [];
  private lie = newLie();

  constructor(private stage: Stage) {
    const [wide, near] = [{ cell: 9, side: 32 }, { cell: 2.3, side: 52 }];
    const most = wide.side ** 2 + near.side ** 2;
    const stocks = new Map<Sort, Stock>();
    let nth = 0;
    for (const list of Object.values(SORTS)) for (const sort of list) {
      const metal = typeof sort.draw === 'function';
      nth++;
      if (typeof sort.draw === 'function') {
        const rng = seeded(5200 + nth * 7);
        const b = new Batch(rng);
        sort.draw(b, rng);
        const mesh = new THREE.InstancedMesh(b.geometry(), grit, most);
        mesh.geometry.userData.coarse = 7;
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        stocks.set(sort, { sort, pool: new Pool(mesh.instanceMatrix, mesh), metal });
        continue;
      }
      const levels = [[1, 34], [5, 90], [14, 230]].map(([thin, until], k) => {
        const mesh = new THREE.InstancedMesh(tuft(sort.draw as Species, thin), tuftMaterial, most);
        mesh.castShadow = k < 1;
        mesh.receiveShadow = true;
        // Un brin est trop fin pour la passe de profondeur, et il bouge.
        mesh.layers.set(OVERLAY);
        this.grown.add(mesh);
        return { mesh, until };
      });
      const pool = new Grown(levels, 1.3, most);
      this.sorted.push(pool);
      stocks.set(sort, { sort, pool, metal });
    }
    const sand = mounds(most);
    this.grown.add(sand);
    const pool = new Grown([{ mesh: sand, until: 85 }], 2.1, most);
    this.sorted.push(pool);
    this.fields = [
      new Field(wide.cell, wide.side, (x, z, i, j) => this.far(x, z, i, j), stocks, pool),
      new Field(near.cell, near.side, (x, z, i, j) => this.close(x, z, i, j), stocks, pool),
    ];
    this.group.name = LITTER;
    this.group.add(this.grown);
    // wayside.ts la prend sous son toit : herd.ts les ramasse ensemble.
    stage.scene.add(this.group);
  }

  begin() {
    for (const f of this.fields) f.clear(true);
  }

  update(dt: number) {
    const { machine: me } = this.stage.arena.me;
    const { position: eye } = this.stage.camera;
    // Un peu en avant : ce qui arrive compte plus que ce qui est passé. Loin de sa machine, on suit l'œil.
    const lost = Math.hypot(eye.x - me.position.x, eye.z - me.position.z) > 170;
    const [x, z] = lost ? [eye.x, eye.z] : [me.position.x + Math.sin(me.yaw) * 34, me.position.z + Math.cos(me.yaw) * 34];
    const plain = air.uPlain.value > 0.5;
    this.fields[0].follow(x, z);
    if (plain) this.fields[1].clear();
    else this.fields[1].follow(x, z);
    for (const f of this.fields) f.settle(dt);
    const { camera } = this.stage;
    camera.updateMatrixWorld();
    cone.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const g of this.sorted) g.sort(eye);
    for (const f of this.stage.arena.fighters) if (f.alive && !f.machine.air && Math.abs(f.machine.speed) > 0.5) this.tread(f, x, z);
  }

  /** L'herbe pousse par plaques, là où un peu d'eau reste. */
  private green(x: number, z: number, lie: Lie) {
    return smooth(noise(x / 34 + 7, z / 34 + 3) * 0.65 + noise(x / 11 + 1, z / 11 + 9) * 0.35, 0.45, 0.68) * (1 - Math.max(lie.salt, lie.scrap, lie.deep, lie.dunes * 0.75, lie.port * 0.4));
  }
  /** Ce qu'il y a de ferraille ici : les traînées, la Casse, le pied des géants. */
  private metal(x: number, z: number, lie: Lie) {
    let k = smooth(this.stage.ore.wealth(x, z), 0.06, 0.45) * 0.95 + lie.scrap * 0.34;
    for (const l of this.stage.landmarks.list) {
      if (l.asleep) continue;
      const d = Math.hypot(l.at.x - x, l.at.z - z) / l.reach;
      if (d < 2) k += 0.42 * smooth(d, 2, 0.75);
    }
    return Math.min(1, k);
  }

  private far(x: number, z: number, i: number, j: number) {
    if (roadAt(x, z) > 0.1) return null;
    const lie = lieOf(x, z, this.lie);
    const roll = chance(i, j, 3);
    const which = Math.floor(chance(i, j, 10) * 1024);
    const stony = 0.13 + 0.42 * Math.max(lie.stacks, lie.pit, lie.bank) - 0.13 * Math.max(lie.salt, lie.dunes, lie.port);
    const green = this.green(x, z, lie) * 0.62;
    const metal = this.metal(x, z, lie) * 0.4;
    if (roll < stony) return { kind: 'rock' as const, which };
    if (roll < stony + metal) return { kind: 'middle' as const, which };
    if (roll < stony + metal + green) return { kind: chance(i, j, 11) < 0.62 ? ('grass' as const) : ('shrub' as const), which };
    return roll > 0.992 && lie.salt < 0.3 ? { kind: 'wood' as const, which } : null;
  }

  private close(x: number, z: number, i: number, j: number) {
    if (roadAt(x, z) > 0.4) return null;
    const lie = lieOf(x, z, this.lie);
    const roll = chance(i, j, 3);
    const which = Math.floor(chance(i, j, 10) * 1024);
    const metal = 0.006 * (1 - lie.salt * 0.7) + this.metal(x, z, lie) * 0.88;
    const stony = (0.05 + 0.3 * Math.max(lie.stacks, lie.pit, lie.bank)) * (1 - Math.max(lie.salt * 0.9, lie.dunes));
    const green = this.green(x, z, lie) * 0.3 + 0.012 * (1 - Math.max(lie.salt, lie.dunes));
    if (roll < metal) return { kind: chance(i, j, 12) < 0.84 ? ('small' as const) : ('middle' as const), which };
    if (roll < metal + stony) return { kind: 'pebble' as const, which };
    if (roll < metal + stony + green) return { kind: chance(i, j, 11) < 0.7 ? ('poor' as const) : ('grass' as const), which };
    return null;
  }

  /** Ce qui passe sous une machine s'enfonce, avec un peu de poussière. */
  private tread({ machine }: Fighter, cx: number, cz: number) {
    const { position: at, yaw, plan, speed } = machine;
    if (Math.abs(at.x - cx) > 160 || Math.abs(at.z - cz) > 160) return;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const force = Math.min(1, Math.abs(speed) / 12);
    for (const field of this.fields) for (const { x, z, size, stock } of field.tread(at.x, at.z, plan.l * 0.55, plan.handling.girth, yaw, speed)) {
      if (field === this.fields[1] && Math.random() < 0.6) continue;
      p.set(x, heightAt(x, z) + 0.14 * size, z);
      const side = Math.sign((x - at.x) * cos - (z - at.z) * sin);
      for (let k = 0; k < 2; k++) {
        // Éjection latérale, petite part de l'élan de la machine et dérive au vent.
        const across = (side * (1 + k) + wobble(Math.random) * 0.6) * (0.25 + force);
        const along = Math.sign(speed) * force * (1.2 + Math.random());
        this.stage.particles.emit(p, [
          sin * along + cos * across + WIND.x, 0.5 + force * (1 + Math.random()), cos * along - sin * across + WIND.y,
        ], { color: stock.metal ? '#8a6340' : '#8f7a52', size: 0.35 * size, grow: (0.6 + force) * size, opacity: 0.16 + force * 0.23, gravity: 2.4, life: 0.55 + force * 0.35 });
      }
    }
  }
}
