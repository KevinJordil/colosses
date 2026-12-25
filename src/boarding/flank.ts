import * as THREE from 'three';
import { BRASS, TOOTH } from '../machinery';
import { WIND } from '../materials';
import { Batch, DARK, IRON, metal, placed, RUSTY, type Mat } from '../parts';
import { seeded } from '../random';
import { CASTING, MINIUM, STEEL } from '../relics';
import type { Stage } from '../stage';
import type { Floor } from './events';
import { FLOOR, layout, type Platform } from './floor';

const WOOD: Mat = { c: '#4d3826', m: 0, r: 0.3 };
const LAMP: Mat = { c: '#ffb45a', m: 0, r: 0 };
const clamp = THREE.MathUtils.clamp;

/**
 * Le flanc rabattu d'une machine. Deux morceaux : la cloison, poussée hors de la caisse par quatre bras,
 * et le plancher, articulé au pied de la cloison, qui tombe comme un pont-levis au bout de ses chaînes.
 */
export class Flank {
  readonly root = new THREE.Group();
  private frame: THREE.Group;
  private leaf: THREE.Group;
  private wheel: THREE.Group;
  private chains: THREE.Group[] = [];
  private nozzle = new THREE.Vector3();
  private down = false;

  /** `out` : ce qu'il y a de vide entre le milieu de la machine et la cloison. */
  constructor(private floor: Floor, team: string, private out: number) {
    const { long, deep, tall: k } = floor;
    const { blocks, door, valve, planks } = layout(long, deep, k);
    const back = -deep / 2;
    const paint = metal(team, 0.55);
    const make = (seed: number, draw: (b: Batch) => void) => {
      const b = new Batch(seeded(seed));
      draw(b);
      return b.build();
    };
    this.frame = make(311, (b) => {
      const high = FLOOR.wall * k;
      const x = back - 0.14 * k;
      // La cloison : des tôles rivées entre des montants, une bande à la couleur du bord.
      const ribs = Math.max(6, Math.round(long / (1.5 * k)));
      const pitch = long / ribs;
      for (let i = 0; i < ribs; i++) {
        const z = -long / 2 + (i + 0.5) * pitch;
        const gate = Math.abs(z - door.z) < pitch * 0.55;
        if (!gate) {
          b.box(0.09 * k, high * 0.62, pitch * 0.97, i % 3 === 1 ? IRON : RUSTY, [x, high * 0.31, z]);
          b.box(0.09 * k, high * 0.2, pitch * 0.97, paint, [x + 0.01 * k, high * 0.74, z]);
          for (let r = 0; r < 4; r++) b.cyl(0.035 * k, 0.035 * k, 0.05 * k, STEEL, [x + 0.06 * k, high * (0.08 + r * 0.17), z - pitch * 0.42], 'x', 6);
        } else {
          // La porte par où sort l'équipage, et sa lampe.
          b.box(0.09 * k, high * 0.2, pitch * 0.97, paint, [x + 0.01 * k, high * 0.74, z]);
          b.box(0.05 * k, high * 0.62, pitch * 0.72, DARK, [x - 0.1 * k, high * 0.31, z]);
          for (const s of [-1, 1]) b.box(0.16 * k, high * 0.64, 0.14 * k, CASTING, [x, high * 0.32, z + s * pitch * 0.42]);
          b.box(0.2 * k, 0.16 * k, pitch * 0.98, CASTING, [x, high * 0.65, z]);
          b.cyl(0.09 * k, 0.13 * k, 0.16 * k, LAMP, [x + 0.16 * k, high * 0.72, z], 'y', 8);
        }
        b.box(0.18 * k, high * 0.9, 0.13 * k, CASTING, [x, high * 0.45, z - pitch / 2]);
      }
      b.box(0.18 * k, high * 0.9, 0.13 * k, CASTING, [x, high * 0.45, long / 2]);
      b.box(0.26 * k, 0.16 * k, long + 0.2 * k, CASTING, [x, high * 0.88, 0]);
      // Les quatre bras qui la poussent hors de la caisse : une tige claire dans un fourreau.
      for (const [y, z] of [[0.25, -0.36], [0.25, 0.36], [2.2, -0.36], [2.2, 0.36]]) {
        b.cyl(0.13 * k, 0.13 * k, out * 0.62, STEEL, [x - out * 0.3, y * k, z * long], 'x', 10);
        b.cyl(0.21 * k, 0.21 * k, out * 0.5, RUSTY, [x - out * 0.62, y * k, z * long], 'x', 12);
        b.cyl(0.25 * k, 0.25 * k, 0.14 * k, BRASS, [x - out * 0.37, y * k, z * long], 'x', 12);
      }
      // La charnière du plancher, d'un bout à l'autre.
      b.cyl(0.13 * k, 0.13 * k, long * 1.02, STEEL, [back, -0.1 * k, 0], 'z', 12);
      for (let i = 0; i <= 6; i++) b.cyl(0.19 * k, 0.19 * k, 0.34 * k, BRASS, [back, -0.1 * k, (i / 6 - 0.5) * long * 0.96], 'z', 10);
    });
    this.leaf = make(312, (b) => {
      // Tout est décalé : l'origine de ce morceau est sur la charnière.
      const at = (x: number, y: number, z: number): [number, number, number] => [x - back, y, z];
      const cols = Math.round(deep / (1.35 * k));
      const rows = Math.round(long / (1.6 * k));
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const [w, l] = [deep / cols, long / rows];
        const pick = (i * 7 + j * 3) % 5;
        b.box(w * 0.98, 0.07 * k, l * 0.98, pick === 1 ? WOOD : pick === 3 ? STEEL : RUSTY, at(back + (i + 0.5) * w, -0.04 * k, -long / 2 + (j + 0.5) * l));
      }
      for (let j = 0; j <= rows; j += 2) b.box(deep, 0.24 * k, 0.12 * k, DARK, at(0, -0.2 * k, -long / 2 + (j / rows) * long));
      // Le bord à la couleur du camp : on voit où finit la tôle, et chez qui on est.
      b.box(0.14 * k, 0.17 * k, long, paint, at(deep / 2 - 0.02 * k, -0.07 * k, 0));
      for (const s of [-1, 1]) b.box(deep, 0.17 * k, 0.14 * k, paint, at(0, -0.07 * k, (s * long) / 2));
      for (const z of planks) for (const s of [-1, 1]) {
        b.cyl(0.09 * k, 0.11 * k, 0.62 * k, CASTING, at(deep / 2 - 0.16 * k, 0.31 * k, z + s * 0.66 * k), 'y', 10);
        b.cyl(0.13 * k, 0.13 * k, 0.09 * k, BRASS, at(deep / 2 - 0.16 * k, 0.62 * k, z + s * 0.66 * k), 'y', 10);
      }
      for (const o of blocks) {
        if (o.kind === 'ecran') {
          // Un pare-balles : une plaque épaisse sur deux jambes de force, fendue pour tirer.
          b.box(0.1 * k, o.h * 0.8, o.l, IRON, at(o.x + 0.05 * k, o.h * 0.42, o.z));
          b.box(0.14 * k, 0.1 * k, o.l * 1.04, paint, at(o.x + 0.05 * k, o.h * 0.94, o.z));
          for (const s of [-1, 0, 1]) b.beam(at(o.x - 0.14 * k, 0, o.z + s * o.l * 0.42), at(o.x + 0.03 * k, o.h * 0.75, o.z + s * o.l * 0.42), 0.08 * k, CASTING);
          for (let r = 0; r < 7; r++) b.cyl(0.03 * k, 0.03 * k, 0.05 * k, STEEL, at(o.x + 0.11 * k, o.h * 0.66, o.z + (r / 6 - 0.5) * o.l * 0.92), 'x', 6);
        } else if (o.kind === 'caisses') {
          b.box(o.w * 0.98, o.h * 0.98, o.l * 0.98, WOOD, at(o.x, o.h * 0.49, o.z));
          for (const s of [-1, 1]) {
            b.box(o.w * 1.02, 0.07 * k, 0.06 * k, CASTING, at(o.x, o.h * (0.5 + s * 0.4), o.z + o.l * 0.48));
            b.box(o.w * 1.02, 0.07 * k, 0.06 * k, CASTING, at(o.x, o.h * (0.5 + s * 0.4), o.z - o.l * 0.48));
            b.box(0.06 * k, 0.07 * k, o.l * 1.02, CASTING, at(o.x + s * o.w * 0.48, o.h * 0.9, o.z));
          }
        } else if (o.kind === 'futs') {
          for (const s of [-1, 1]) {
            b.cyl(0.25 * k, 0.25 * k, o.h, s > 0 ? MINIUM : RUSTY, at(o.x, o.h / 2, o.z + s * 0.28 * k), 'y', 14);
            for (const h of [0.3, 0.68]) b.cyl(0.265 * k, 0.265 * k, 0.05 * k, IRON, at(o.x, o.h * h, o.z + s * 0.28 * k), 'y', 14);
          }
        }
      }
      // La vanne : une bouteille de fonte sur sa bride, nourrie par un gros tuyau qui sort de la cloison.
      const [vx, , vz] = at(valve.x, 0, valve.z);
      b.at(placed([vx, 0, vz], [0, 0, 0]), () => {
        b.cyl(0.36 * k, 0.4 * k, 0.12 * k, CASTING, [0, 0.06 * k, 0], 'y', 16);
        for (let i = 0; i < 6; i++) b.cyl(0.04 * k, 0.04 * k, 0.05 * k, BRASS, [Math.sin(i * 1.047) * 0.32 * k, 0.14 * k, Math.cos(i * 1.047) * 0.32 * k], 'y', 6);
        b.lathe(([[0.17, 0], [0.17, 0.3], [0.27, 0.4], [0.27, 0.62], [0.16, 0.74], [0.08, 0.8], [0.08, 1.02]] as [number, number][]).map(([r, y]): [number, number] => [r * k, y * k]), IRON, [0, 0.1 * k, 0], [0, 0, 0], 16);
        b.tube([[-0.2 * k, 0.6 * k, 0], [-0.5 * k, 0.6 * k, 0.05 * k], [-0.68 * k, 0.6 * k, 0.05 * k]], [0.11 * k], RUSTY, 8, 10);
        b.tube([[0, 0.62 * k, -0.2 * k], [0, 0.7 * k, -0.55 * k], [0, 1.1 * k, -0.62 * k], [0, 1.75 * k, -0.62 * k]], [0.075 * k], BRASS, 14, 8);
        b.cyl(0.13 * k, 0.08 * k, 0.14 * k, BRASS, [0, 1.78 * k, -0.62 * k], 'y', 10);
      });
    });
    this.nozzle.set(valve.x - back, 1.9 * k, valve.z - 0.62 * k);
    this.wheel = make(313, (b) => {
      const r = 0.42 * k;
      for (let i = 0; i < 14; i++) {
        const [s, t] = [i * 0.4488, (i + 1) * 0.4488];
        b.beam([Math.sin(s) * r, 0, Math.cos(s) * r], [Math.sin(t) * r, 0, Math.cos(t) * r], 0.07 * k, MINIUM, true);
      }
      for (let i = 0; i < 4; i++) b.beam([0, 0, 0], [Math.sin(i * 1.571) * r, 0, Math.cos(i * 1.571) * r], 0.055 * k, MINIUM, true);
      b.cyl(0.09 * k, 0.09 * k, 0.12 * k, BRASS, [0, 0, 0], 'y', 10);
    });
    this.wheel.position.set(valve.x - back, 1.14 * k, valve.z);
    this.leaf.add(this.wheel);
    this.leaf.position.x = back;
    // Deux chaînes du haut de la cloison au bout du plancher ; on les étire à mesure qu'il descend.
    for (const s of [-1, 1]) {
      const chain = make(314, (b) => {
        for (let i = 0; i < 26; i++) b.box(i % 2 ? 0.05 : 0.13, i % 2 ? 0.13 : 0.05, 0.034, i % 5 ? TOOTH : IRON, [0, 0, (i + 0.5) / 26]);
      });
      chain.position.set(back - 0.05 * k, FLOOR.wall * 0.88 * k, s * long * 0.48);
      this.chains.push(chain);
    }
    this.root.add(this.frame, this.leaf, ...this.chains);
  }

  /**
   * `open` de 0 à 1 : sorti de la caisse, puis rabattu. `grip` : l'ouverture de la vanne.
   * Rend vrai au moment où le plancher claque.
   */
  pose(platform: Platform | null, at: { x: number; y: number; z: number; yaw: number }, open: number, grip: number, dt: number) {
    const { root, leaf, floor, out } = this;
    if (platform) {
      root.position.copy(platform.body.position);
      root.rotation.y = platform.body.rotation.y;
    } else {
      root.position.set(at.x, at.y, at.z);
      root.rotation.y = at.yaw;
    }
    const slide = clamp(open / 0.45, 0, 1);
    const shift = -out * 0.8 * (1 - slide * slide * (3 - 2 * slide));
    const t = clamp((open - 0.4) / 0.6, 0, 1);
    // Il tombe de plus en plus vite, claque sur ses béquilles, et rebondit une fois.
    const fall = t < 0.8 ? (t / 0.8) ** 2.2 : 1 - Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.035;
    this.frame.position.x = shift;
    leaf.position.x = -floor.deep / 2 + shift;
    leaf.rotation.z = (1 - fall) * 1.5;
    const reach = floor.deep * 0.94;
    const [ex, ey] = [leaf.position.x + Math.cos(leaf.rotation.z) * reach, Math.sin(leaf.rotation.z) * reach];
    for (const chain of this.chains) {
      chain.position.x = shift - floor.deep / 2 - 0.05 * floor.tall;
      const [dx, dy] = [ex - chain.position.x, ey - chain.position.y];
      const long = Math.hypot(dx, dy);
      chain.rotation.set(0, Math.PI / 2, 0);
      chain.rotateX(-Math.atan2(dy, dx));
      chain.scale.set(floor.tall, floor.tall, long);
    }
    this.wheel.rotation.y += (grip * 12 - this.wheel.rotation.y) * Math.min(1, dt * 5);
    const slam = t >= 0.8 && !this.down;
    this.down = t >= 0.8;
    return slam;
  }

  /** Plus la vanne est ouverte, plus elle crache. */
  steam(stage: Stage, rate: number, dt: number) {
    if (Math.random() > dt * rate) return;
    const { tall } = this.floor;
    const p = this.leaf.localToWorld(this.nozzle.clone());
    stage.particles.emit(p, [WIND.x * 0.6 + (Math.random() - 0.5), 4 + Math.random() * 3, WIND.y * 0.6 + (Math.random() - 0.5)], { color: '#ddd5c8', size: 0.14 * tall, grow: 1.3 * tall, opacity: 0.45, life: 0.9 });
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }
}
