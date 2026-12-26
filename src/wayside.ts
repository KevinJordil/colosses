import * as THREE from 'three';
import { car, type Skin } from './buildings/car';
import { AREAS, lieOf, newLie, PLAY_RADIUS } from './areas';
import { setOf } from './debris';
import { fallen } from './lines';
import { plate } from './machinery';
import { grit } from './materials';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, type Mat } from './parts';
import { seeded, wobble, type Rng } from './random';
import { gradeAt, heightAt } from './relief';
import { roadAt, ROADS } from './roads';
import { LITTER } from './scree';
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

/** Trois teintes de carrosserie mortes au soleil. */
const COATS = [metal('#6f6a5c', 0.72), metal('#4f5f66', 0.74), metal('#7b4a36', 0.8), metal('#84764f', 0.74), metal('#5c4a3c', 0.92)];
export const CARS = COATS.map((paint, kind) => (b: Batch, rng: Rng) => {
  const mats: Record<Skin, Mat> = { paint, rust: RUSTY, dark: DARK, rubber: matte('#211e1c'), iron: metal('#6b675f', 0.6, 'zinc'), cloth: matte('#4d4136') };
  car({
    shell: (grid, skin) => b.shell(grid, mats[skin], true),
    box: (w, h, d, skin, at, rot) => b.box(w, h, d, mats[skin], at, rot),
    rod: (from, to, r, skin) => b.tube([from, to], [r], mats[skin], 1, 6),
    wheel: (r, w, skin, at) => b.cyl(r, r, w, mats[skin], at, 'x', 16),
  }, rng, kind);
});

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
    this.leaveCars(seeded(977));
    // Le sixième pylône de la ligne est par terre, en trois tronçons.
    const lying = seeded(978);
    ([[88, 336, 1.5], [101, 339, 1.75], [114, 337, 1.35]] as const).forEach(([x, z, yaw], i) => this.cast((b, r) => fallen(b, r, i), lying, [this.stand(x, z, [-gradeAt(x, z, Math.sin(yaw), Math.cos(yaw)), yaw, 0], 1, 0.3)], 4, false, 2));
    this.group.name = 'wayside';
    const litter = stage.scene.getObjectByName(LITTER);
    if (litter) this.group.add(litter);
    stage.scene.add(this.group);
  }

  private plantPoles(rng: Rng) {
    const spots: THREE.Matrix4[][] = POLES.map(() => []);
    const lie = newLie();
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
    const lie = newLie();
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
    spots.forEach((list, i) => this.cast(HEAPS[i], rng, list, 2.2, false, 4));
  }

  /** Les voitures abandonnées : le long des routes, le nez dans le sable, et par paquets à la Casse. */
  private leaveCars(rng: Rng) {
    const spots: THREE.Matrix4[][] = CARS.map(() => []);
    const lie = newLie();
    const leave = (x: number, z: number, yaw: number) => {
      if (Math.hypot(x, z) > PLAY_RADIUS - 40 || lieOf(x, z, lie).gash > 0.05 || lie.rock > 0.5 || roadAt(x, z) > 0.2) return;
      const over = rng() < 0.1 ? Math.PI : 0;
      // Couchée dans la pente, et d'un bout plus enfoncée que de l'autre.
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      const pitch = -gradeAt(x, z, s, c) + wobble(rng) * 0.12;
      const roll = gradeAt(x, z, c, -s) + wobble(rng) * 0.14 + over;
      const scale = 1.12 + rng() * 0.12;
      spots[Math.floor(rng() * CARS.length)].push(this.stand(x, z, [pitch, yaw, roll], scale, over ? -0.95 : 0.18 + rng() ** 2 * 0.5));
    };
    ROADS.forEach(({ points }) => {
      for (let i = 4; i < points.length - 4; i += 6) {
        if (rng() < 0.55) continue;
        const [[x0, z0], [x1, z1]] = [points[i - 1], points[i + 1]];
        const yaw = Math.atan2(x1 - x0, z1 - z0);
        const side = (rng() < 0.5 ? 1 : -1) * (12.6 + rng() ** 2 * 11);
        leave(points[i][0] + Math.cos(yaw) * side, points[i][1] - Math.sin(yaw) * side, yaw + (rng() < 0.6 ? wobble(rng) * 0.5 : rng() * 6.28));
      }
    });
    const { x: cx, z: cz, r } = AREAS.find((a) => a.id === 'casse')!;
    for (let n = 0; n < 26; n++) {
      const [a, d] = [rng() * 6.283, Math.sqrt(rng()) * r * 0.85];
      const [x, z, yaw] = [cx + Math.sin(a) * d, cz + Math.cos(a) * d, rng() * 6.28];
      const row = 1 + Math.floor(rng() * 3.5);
      for (let k = 0; k < row; k++) leave(x + Math.cos(yaw) * k * 2.7, z - Math.sin(yaw) * k * 2.7, yaw + wobble(rng) * 0.25);
    }
    spots.forEach((list, i) => this.cast(CARS[i], rng, list, 1.5, false, 4));
  }

  private stand(x: number, z: number, turn: [number, number, number], scale: number, sunk: number) {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) - sunk, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ')), new THREE.Vector3(scale, scale, scale));
  }

  private cast(draw: (b: Batch, rng: Rng) => void, rng: Rng, spots: THREE.Matrix4[], r: number, pole: boolean, coarse = 1) {
    if (!spots.length) return;
    const b = new Batch(rng);
    draw(b, rng);
    const mesh = new THREE.InstancedMesh(b.geometry(), grit, spots.length);
    mesh.geometry.userData.coarse = coarse;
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
