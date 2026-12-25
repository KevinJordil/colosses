import * as THREE from 'three';
import { AREAS, lieOf, PLAY_RADIUS, type Lie } from './areas';
import { setOf } from './debris';
import { plate } from './machinery';
import { grit } from './materials';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY } from './parts';
import { seeded, wobble, type Rng } from './random';
import { gradeAt, heightAt } from './relief';
import { roadAt, ROADS } from './roads';
import type { Part, Stage } from './stage';
import { LOADS, wheel } from './wrecks';

/** Ce qui traîne au bord des routes et à la Casse : du décor. Une machine qui passe le couche ou l'écrase. */
interface Thing {
  x: number;
  z: number;
  r: number;
  mesh: THREE.InstancedMesh;
  slot: number;
  /** Un poteau tombe à l'opposé du choc, un débris s'aplatit. */
  pole: boolean;
  stood: THREE.Matrix4;
  /** De 0, intact, à 1, à terre. */
  down: number;
  toward: number;
}

const WOOD = matte('#4a3524');
const POLES: ((b: Batch, rng: Rng) => void)[] = [
  (b, rng) => {
    b.cyl(0.17, 0.27, 12, WOOD, [0, 3.6, 0], 'y', 7);
    b.box(3.4, 0.24, 0.2, WOOD, [0, 8.7, 0.16], [0, 0, 0.09]);
    b.beam([0.1, 7.2, 0.2], [1.1, 8.6, 0.2], 0.11, RUSTY);
    for (const x of [-1.5, -0.7, 0.8, 1.5]) b.cyl(0.07, 0.1, 0.34, metal('#6f8a80', 0.3), [x, 8.95 + x * 0.09, 0.16], 'y', 6);
    // Un bout de fil qui pend encore.
    b.tube([[1.5, 9, 0.2], [1.9, 5.5, 0.5], [1.5, 2, 0.4 + rng()]], [0.05], DARK, 7, 4);
  },
  (b) => {
    // Un vieux lampadaire, plié.
    b.cyl(0.14, 0.24, 9, metal('#5b5d5c', 0.8, 'zinc'), [0, 2.6, 0], 'y', 7);
    b.tube([[0, 7, 0], [0.1, 8.6, 0], [1.1, 9.4, 0.1], [2.8, 8.9, 0.2]], [0.13], metal('#5b5d5c', 0.8, 'zinc'), 9, 6);
    b.box(1.2, 0.22, 0.5, RUSTY, [3.1, 8.75, 0.2], [0, 0, -0.3]);
  },
];
const HEAPS: ((b: Batch, rng: Rng) => void)[] = [
  (b, rng) => {
    // Des côtes de carcasse.
    for (let i = 0; i < 5; i++) b.tube([[-1.9, -0.8, i * 1.5], [-2.1, 1.2, i * 1.5 + 0.1], [-0.9, 2.3 + wobble(rng) * 0.3, i * 1.5], [0.4 + rng(), 2.2, i * 1.5 + wobble(rng) * 0.4]], [0.17, 0.13, 0.08], i % 2 ? RUSTY : IRON, 9, 6);
    b.beam([-2, 0.5, -0.6], [-2, 0.3, 6.8], 0.3, RUSTY);
    plate(b, rng, 2.2, 1.5, [-2.2, 0.9, 2.2], [0, -1.5, 0.1]);
  },
  (b, rng) => {
    // Des pneus éclatés jetés les uns sur les autres.
    for (let i = 0; i < 5; i++) b.at(placed([wobble(rng) * 1.3, 0.2 + i * 0.13, wobble(rng) * 1.3], [wobble(rng) * 0.3, rng() * 3, 1.35 + wobble(rng) * 0.3]), () => wheel(b, rng, 0.7 + rng() * 0.35, i % 2 > 0));
    b.at(placed([1.6, 0.05, 1.2], [0, 0.6, 0]), () => setOf('moteurs', 0)[4](b, rng));
  },
  (b, rng) => {
    // De la ferraille en vrac, et un fût écrasé.
    b.at(new THREE.Matrix4().makeScale(1.9, 1.9, 1.9), () => LOADS.acier(b, rng));
    b.at(placed([-1.7, 0.1, 1.3], [0, 1.2, 0]), () => setOf('chimie', 0)[0](b, rng));
  },
  (b, rng) => {
    // Un moteur qu'on a laissé là, des tôles autour.
    b.at(new THREE.Matrix4().makeScale(1.5, 1.5, 1.5), () => LOADS.moteurs(b, rng));
    b.at(placed([1.7, 0.05, -1.1], [0, 0.9, 0]), () => setOf('acier', 0)[1](b, rng));
    b.at(placed([-1.5, 0.05, 1.5], [0, 2, 0]), () => setOf('acier', 0)[3](b, rng));
  },
];

export class Wayside implements Part {
  readonly group = new THREE.Group();
  private things: Thing[] = [];
  private falling: Thing[] = [];
  private glance = 0;
  private m = new THREE.Matrix4();
  private t = new THREE.Matrix4();
  private p = new THREE.Vector3();

  constructor(private stage: Stage) {
    const rng = seeded(613);
    this.plantPoles(rng);
    this.spreadHeaps(rng);
    this.group.name = 'wayside';
    stage.scene.add(this.group);
  }

  private plantPoles(rng: Rng) {
    const spots: THREE.Matrix4[][] = POLES.map(() => []);
    const lie: Lie = { salt: 0, dunes: 0, scrap: 0, stacks: 0, gash: 0, bank: 0, deep: 0, rock: 0, rim: 0 };
    ROADS.forEach(({ points }, nth) => {
      for (let i = 3; i < points.length - 3; i += 7) {
        // Une ligne de poteaux, avec des trous : ils disent où va la route quand le sable la cache.
        if (rng() < 0.3) continue;
        const [[x0, z0], [x1, z1]] = [points[i - 1], points[i + 1]];
        const yaw = Math.atan2(x1 - x0, z1 - z0);
        const side = nth % 2 ? 1 : -1;
        const [x, z] = [points[i][0] + Math.cos(yaw) * side * 12.5, points[i][1] - Math.sin(yaw) * side * 12.5];
        if (Math.hypot(x, z) > PLAY_RADIUS - 55 || lieOf(x, z, lie).gash > 0.05 || lie.rock > 0.5 || roadAt(x, z) > 0) continue;
        spots[rng() < 0.72 ? 0 : 1].push(this.stand(x, z, [wobble(rng) * 0.2, yaw + wobble(rng) * 0.25, wobble(rng) * 0.24], 0.9 + rng() * 0.35, rng() * 1.6));
      }
    });
    spots.forEach((list, i) => this.cast(POLES[i], rng, list, 0.4, true));
  }

  private spreadHeaps(rng: Rng) {
    const spots: THREE.Matrix4[][] = HEAPS.map(() => []);
    const lie: Lie = { salt: 0, dunes: 0, scrap: 0, stacks: 0, gash: 0, bank: 0, deep: 0, rock: 0, rim: 0 };
    const { x: cx, z: cz, r } = AREAS.find((a) => a.id === 'casse')!;
    const taken: [number, number][] = [];
    for (let i = 0; i < 900 && taken.length < 110; i++) {
      const [a, d] = [rng() * 6.283, Math.sqrt(rng()) * r];
      const [x, z] = [cx + Math.sin(a) * d, cz + Math.cos(a) * d];
      if (lieOf(x, z, lie).scrap < 0.6 || roadAt(x, z) > 0 || Math.hypot(x, z) > PLAY_RADIUS - 30) continue;
      // En tas, avec du vide entre eux pour rouler.
      if (taken.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 13)) continue;
      taken.push([x, z]);
      const lean = gradeAt(x, z, 1, 0);
      spots[Math.floor(rng() * HEAPS.length)].push(this.stand(x, z, [gradeAt(x, z, 0, 1) * -1, rng() * 6.283, lean], 0.9 + rng() ** 2 * 1.1, 0.3));
    }
    spots.forEach((list, i) => this.cast(HEAPS[i], rng, list, 2.2, false));
  }

  private stand(x: number, z: number, turn: [number, number, number], scale: number, sunk: number) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - sunk, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ')), new THREE.Vector3(scale, scale, scale));
  }

  private cast(draw: (b: Batch, rng: Rng) => void, rng: Rng, spots: THREE.Matrix4[], r: number, pole: boolean) {
    if (!spots.length) return;
    const b = new Batch(rng);
    draw(b, rng);
    const mesh = new THREE.InstancedMesh(b.geometry(), grit, spots.length);
    mesh.castShadow = mesh.receiveShadow = true;
    spots.forEach((stood, slot) => {
      mesh.setMatrixAt(slot, stood);
      const { elements: e } = stood;
      this.things.push({ x: e[12], z: e[14], r, mesh, slot, pole, stood, down: 0, toward: 0 });
    });
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  begin() {
    this.falling = [];
    const giants = this.stage.landmarks.list;
    for (const t of this.things) {
      // Ni poteau ni tas au travers d'un géant, même de ceux qui dorment encore.
      const inside = giants.some((l) => Math.hypot(l.at.x - t.x, l.at.z - t.z) < l.reach + t.r);
      if (!t.down && !inside) continue;
      t.down = inside ? 1 : 0;
      t.mesh.setMatrixAt(t.slot, inside ? this.m.makeScale(0, 0, 0).setPosition(t.x, t.stood.elements[13], t.z) : t.stood);
      t.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt: number) {
    if ((this.glance -= dt) < 0) {
      this.glance = 0.1;
      for (const f of this.stage.arena.fighters) {
        const { machine: m } = f;
        if (!f.alive || Math.abs(m.air) > 2 || m.buried) continue;
        const { x, z } = m.position;
        const reach = m.plan.handling.girth;
        for (const t of this.things) {
          if (t.down || Math.abs(t.x - x) > 24 || Math.hypot(t.x - x, t.z - z) > reach + t.r) continue;
          t.down = 1e-3;
          t.toward = Math.atan2(t.x - x, t.z - z);
          this.falling.push(t);
          this.stage.dust(this.p.set(t.x, heightAt(t.x, t.z), t.z), 3, 0.8, 3);
        }
      }
    }
    if (!this.falling.length) return;
    for (const t of this.falling) {
      t.down = Math.min(1, t.down + dt * (t.pole ? 0.5 + t.down * 3 : 3));
      const { elements: e } = t.stood;
      if (t.pole) {
        this.m.makeTranslation(e[12], e[13], e[14]).multiply(this.t.makeRotationAxis(this.p.set(Math.cos(t.toward), 0, -Math.sin(t.toward)), t.down ** 2 * 1.5));
        this.m.multiply(this.t.makeTranslation(-e[12], -e[13], -e[14])).multiply(t.stood);
      } else this.m.copy(t.stood).multiply(this.t.makeScale(1 + t.down * 0.15, 1 - t.down * 0.8, 1 + t.down * 0.15));
      t.mesh.setMatrixAt(t.slot, this.m);
      t.mesh.instanceMatrix.needsUpdate = true;
    }
    this.falling = this.falling.filter((t) => t.down < 1);
  }
}
