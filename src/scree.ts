import * as THREE from 'three';
import type { Fighter } from './arena';
import { lieOf, newLie, PLAY_RADIUS } from './areas';
import { grit } from './materials';
import { Batch, matte, type Mat } from './parts';
import { seeded, wobble, type Rng } from './random';
import { heightAt } from './relief';
import { roadAt } from './roads';
import type { Part, Stage } from './stage';

/**
 * La pierraille et les buissons secs, au ras du sol. Rien ne donne mieux la vitesse que ce qui défile au pied des roues.
 * Semés autour de la caméra seulement, toujours les mêmes au même endroit : on n'en garde aucun en mémoire.
 * Une machine qui passe les écrase. Du décor : rien ne bloque, rien ne rapporte.
 */

/** Côté d'une case, en mètres, et cases par côté : la grille suit la machine. */
const CELL = 10;
const SIDE = 28;
const HALF = (SIDE * CELL) / 2;
const STONE: Mat[] = [matte('#7d5a3b'), matte('#6b4c33'), matte('#8a6848')];
const TWIG = matte('#4d3a26');

const rock = (b: Batch, rng: Rng) => {
  for (let i = 0; i < 3; i++) {
    const s = i ? 0.3 + rng() * 0.3 : 1;
    const geo = new THREE.IcosahedronGeometry(s, 0);
    const p = geo.getAttribute('position');
    // Chaque coin est déplacé pareil dans toutes ses faces : le caillou reste fermé.
    for (let k = 0; k < p.count; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      const n = Math.sin(x * 7.1 + i * 3) * Math.cos(z * 6.3 + y * 4.7);
      p.setXYZ(k, x * (1.1 + n * 0.24), y * (0.62 + n * 0.16), z * (0.95 - n * 0.2));
    }
    geo.computeVertexNormals();
    b.add(geo, STONE[i], i ? [wobble(rng) * 1.7, -0.12, wobble(rng) * 1.7] : [0, 0, 0], [0, rng() * 6, 0]);
  }
};
const bush = (b: Batch, rng: Rng) => {
  for (let i = 0; i < 15; i++) {
    const a = (i / 15) * 6.283 + wobble(rng) * 0.3;
    const [out, up] = [0.5 + rng() * 0.7, 0.5 + rng() * 0.8];
    b.tube([[0, -0.1, 0], [Math.sin(a) * out * 0.45, up * 0.75, Math.cos(a) * out * 0.45], [Math.sin(a + 0.4) * out, up, Math.cos(a + 0.4) * out]], [0.045, 0.016], TWIG, 3, 3);
  }
};

/** Un nombre de 0 à 1 qui ne dépend que de la case. */
const chance = (i: number, j: number, n: number) => {
  const h = Math.imul(i * 374761 + j * 668265 + n * 97531, 1274126177);
  return (((h ^ (h >>> 15)) >>> 0) % 65536) / 65536;
};

export class Scree implements Part {
  private meshes: THREE.InstancedMesh[];
  /** La case du monde rangée à chaque place, et ce qui y est posé : sorte, position, rayon, écrasé. */
  private held = new Int32Array(SIDE * SIDE * 2).fill(1e6);
  private kind = new Int8Array(SIDE * SIDE).fill(-1);
  private spot = new Float32Array(SIDE * SIDE * 3);
  private lie = newLie();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private e = new THREE.Euler();
  private gone = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(private stage: Stage) {
    this.meshes = [rock, bush].map((draw, i) => {
      const b = new Batch(seeded(91 + i));
      draw(b, seeded(95 + i));
      const mesh = new THREE.InstancedMesh(b.geometry(), grit, SIDE * SIDE);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let k = 0; k < SIDE * SIDE; k++) mesh.setMatrixAt(k, this.gone);
      stage.scene.add(mesh);
      return mesh;
    });
  }

  begin() {
    this.held.fill(1e6);
  }

  update() {
    const { position, yaw } = this.stage.arena.me.machine;
    // Un peu en avant : ce qui arrive compte plus que ce qui est passé.
    const [cx, cz] = [Math.floor((position.x + Math.sin(yaw) * 50) / CELL), Math.floor((position.z + Math.cos(yaw) * 50) / CELL)];
    let fresh = false;
    for (let j = cz - SIDE / 2; j < cz + SIDE / 2; j++) for (let i = cx - SIDE / 2; i < cx + SIDE / 2; i++) {
      const k = (((j % SIDE) + SIDE) % SIDE) * SIDE + (((i % SIDE) + SIDE) % SIDE);
      if (this.held[k * 2] === i && this.held[k * 2 + 1] === j) continue;
      this.held[k * 2] = i;
      this.held[k * 2 + 1] = j;
      this.sow(k, i, j);
      fresh = true;
    }
    for (const f of this.stage.arena.fighters) if (f.alive && !f.machine.air && Math.abs(f.machine.speed) > 0.5) fresh = this.tread(f, position.x, position.z) || fresh;
    if (fresh) for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  private sow(k: number, i: number, j: number) {
    const x = (i + chance(i, j, 1)) * CELL;
    const z = (j + chance(i, j, 2)) * CELL;
    let what = -1;
    if (x * x + z * z < (PLAY_RADIUS + 20) ** 2 && roadAt(x, z) < 0.1) {
      const lie = lieOf(x, z, this.lie);
      // Rien sur le sel ni sur les hautes dunes ; de la pierre près des parois.
      const stony = 0.24 + 0.4 * Math.max(lie.stacks, lie.pit, lie.bank) - 0.24 * Math.max(lie.salt, lie.dunes, lie.port);
      const dry = 0.16 * (1 - Math.max(lie.salt, lie.dunes, lie.deep, lie.port * 0.4));
      const roll = chance(i, j, 3);
      if (roll < stony) what = 0;
      else if (roll < stony + dry) what = 1;
    }
    this.kind[k] = what;
    const size = what === 0 ? 0.3 + 1.5 * chance(i, j, 4) ** 3 : 0.8 + 1.1 * chance(i, j, 4);
    this.spot[k * 3] = x;
    this.spot[k * 3 + 1] = z;
    this.spot[k * 3 + 2] = size;
    this.m.compose(this.p.set(x, heightAt(x, z) - (what === 0 ? size * 0.12 : 0.05), z), this.q.setFromEuler(this.e.set(0, chance(i, j, 5) * 6.283, 0)), this.s.setScalar(size));
    this.meshes.forEach((mesh, n) => mesh.setMatrixAt(k, n === what ? this.m : this.gone));
  }

  /** Ce qui passe sous une machine s'enfonce, avec un peu de poussière. */
  private tread({ machine }: Fighter, cx: number, cz: number) {
    const { position: at, yaw, plan } = machine;
    if (Math.abs(at.x - cx) > HALF || Math.abs(at.z - cz) > HALF) return false;
    const [long, wide] = [plan.l * 0.55, plan.handling.girth];
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const far = Math.max(long, wide);
    let any = false;
    for (let j = Math.floor((at.z - far) / CELL); j <= Math.floor((at.z + far) / CELL); j++) for (let i = Math.floor((at.x - far) / CELL); i <= Math.floor((at.x + far) / CELL); i++) {
      const k = (((j % SIDE) + SIDE) % SIDE) * SIDE + (((i % SIDE) + SIDE) % SIDE);
      const kind = this.kind[k];
      if (kind < 0 || this.held[k * 2] !== i || this.held[k * 2 + 1] !== j) continue;
      const [dx, dz] = [this.spot[k * 3] - at.x, this.spot[k * 3 + 1] - at.z];
      if (Math.abs(dx * sin + dz * cos) > long || Math.abs(dx * cos - dz * sin) > wide) continue;
      this.kind[k] = -1;
      this.meshes[kind].setMatrixAt(k, this.gone);
      this.p.set(this.spot[k * 3], heightAt(this.spot[k * 3], this.spot[k * 3 + 1]) + 0.4, this.spot[k * 3 + 1]);
      const size = this.spot[k * 3 + 2];
      for (let n = 0; n < 3; n++) this.stage.particles.emit(this.p, [wobble(Math.random) * 3, 1 + Math.random() * 2, wobble(Math.random) * 3], { color: kind ? '#5a4630' : '#8a6340', size: 0.4 * size, grow: 1.8 * size, opacity: 0.4, gravity: 3, life: 0.8 });
      any = true;
    }
    return any;
  }
}
