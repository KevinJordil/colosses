import * as THREE from 'three';
import { YELLOW } from './chassis';
import { aim } from './drives';
import { BRASS, CHROME, RUBBER, TOOTH, truss } from './machinery';
import { weathered } from './materials';
import { Batch, DARK, IRON, metal, placed, RUSTY, type V3 } from './parts';
import { seeded } from './random';
import { seatGun } from './combat/seatgun';
import { BURNT, CASTING, MINIUM, STEEL } from './relics';

const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build();
};

/** Le grappin à quatre crocs, dessiné vers -Y. */
const claw = () => build(61, (b) => {
  b.cyl(0.05, 0.05, 0.6, CHROME, [0, 0.12, 0], 'y', 8);
  b.cyl(0.1, 0.07, 0.14, BRASS, [0, -0.1, 0], 'y', 10);
  for (let i = 0; i < 4; i++) b.at(placed([0, -0.16, 0], [0, i * 1.571, 0]), () => {
    b.beam([0, 0, 0], [0, -0.1, 0.2], 0.055, TOOTH);
    b.beam([0, -0.1, 0.2], [0, 0.12, 0.3], 0.045, TOOTH);
  });
});

/** Hauteur de la rotule du siège, avant mise à l'échelle. */
const BALL = 0.55;

/** Le siège du harponneur, tout en haut de la machine. Un fauteuil de tracteur, un treuil, un gros grappin. */
export class Perch {
  readonly group = new THREE.Group();
  /** Tourne avec le regard ; `gun` lève et baisse. */
  private table = new THREE.Group();
  private gun = new THREE.Group();
  private mast = new THREE.Group();
  /** Trépied soudé à la tôle ; le mât est posé dessus sur une rotule, et reste droit quand la tôle bascule. */
  private base = new THREE.Group();
  private reelDrum: THREE.Object3D;
  private loaded = claw();
  private eyes = new THREE.Object3D();
  private nose = new THREE.Object3D();
  /** La mitrailleuse, à droite du siège : elle recule à chaque coup. */
  readonly barrel = seatGun();
  private stem = '';
  private ball = 0;
  /** Hauteur du plancher, qui monte quand la machine grandit. */
  private rise = 0;
  want = 0;

  constructor(team: string, private u: number) {
    this.table.add(build(51, (b) => {
      b.cyl(0.55, 0.62, 0.1, CASTING, [0, 0, 0], 'y', 18);
      b.cyl(0.3, 0.4, 0.18, BRASS, [0, -0.12, 0], 'y', 14);
      // Le fauteuil, sa tôle de dossier et deux repose-pieds.
      b.box(0.5, 0.08, 0.46, metal(team, 0.55), [0, 0.46, -0.62], [-0.08, 0, 0.03]);
      b.box(0.52, 0.6, 0.07, metal(team, 0.55), [0, 0.78, -0.88], [-0.2, 0, 0.03]);
      b.beam([0, 0, -0.3], [0, 0.44, -0.62], 0.1, IRON);
      for (const s of [-1, 1]) {
        b.beam([s * 0.2, 0.02, -0.2], [s * 0.3, 0.72, 0.1], 0.07, YELLOW);
        b.box(0.18, 0.04, 0.3, RUSTY, [s * 0.42, 0.06, 0.3], [0.3, 0, 0]);
      }
      // Un parasol de tôle derrière la tête.
      b.beam([0.24, 0.5, -0.94], [0.3, 1.9, -1.1], 0.05, IRON, true);
      b.cyl(0.06, 0.62, 0.2, RUSTY, [0.3, 1.94, -1.1], [0.1, 0, -0.12], 9);
    }), this.gun);
    this.gun.position.set(0, 0.78, 0.1);
    this.gun.add(build(52, (b) => {
      // Berceau, tube court et poignées. Le treuil est juste sous le regard : on le voit forcer.
      b.cyl(0.07, 0.07, 0.66, BRASS, [0, 0, 0], 'x', 10);
      for (const s of [-1, 1]) {
        b.box(0.05, 0.2, 0.95, MINIUM, [s * 0.15, 0, 0.3]);
        b.beam([s * 0.12, 0.05, -0.2], [s * 0.3, 0.14, -0.42], 0.05, IRON, true);
        b.cyl(0.035, 0.035, 0.2, RUBBER, [s * 0.3, 0.16, -0.44], 'y', 8);
        b.cyl(0.24, 0.24, 0.04, CASTING, [s * 0.18, -0.1, 0.1], 'x', 18);
      }
      b.lathe([[0.13, 0], [0.15, 0.14], [0.1, 0.24], [0.09, 0.75], [0.13, 0.78], [0.13, 0.86], [0.07, 0.86]], BURNT, [0, 0.04, 0.2], [Math.PI / 2, 0, 0], 16);
      b.box(0.02, 0.1, 0.02, YELLOW, [0, 0.2, 0.98]);
      b.tube([[0.14, 0.02, -0.1], [0.36, -0.1, 0.2], [0.14, -0.12, 0.6]], [0.025], RUBBER, 10, 5);
    }));
    this.reelDrum = build(53, (b) => {
      b.cyl(0.17, 0.17, 0.3, RUBBER, [0, 0, 0], 'x', 16);
      for (let i = 0; i < 5; i++) b.at(placed([0.21, 0, 0], [i * 1.257, 0, 0]), () => b.box(0.03, 0.2, 0.04, STEEL, [0, 0.1, 0]));
    });
    this.reelDrum.position.set(0, -0.1, 0.1);
    this.loaded.rotation.x = -Math.PI / 2;
    this.loaded.position.set(0, 0.04, 1.2);
    this.eyes.position.set(0, 0.46, -0.72);
    this.nose.position.set(0, 0.04, 1.12);
    this.gun.add(this.reelDrum, this.loaded, this.eyes, this.nose, this.barrel.root);
    this.group.add(this.table, this.mast, this.base);
    this.group.scale.setScalar(u);
  }

  /** Pose le siège à `x`, `z`, plancher à `floor`, pied sur la tôle à `foot`. `feet` : où ses trois pieds touchent la tôle. */
  settle(x: number, foot: number, z: number, floor: number, feet: V3[] = []) {
    this.group.position.set(x, floor, z);
    const h = Math.max(0.4, (floor - foot) / this.u);
    if (!this.rise) this.rise = floor;
    const mark = [h, ...feet.flat()].map((v) => v.toFixed(2)).join();
    if (mark === this.stem) return;
    this.stem = mark;
    const ball = this.ball = feet.length ? Math.min(h * 0.6, BALL) : 0;
    for (const o of [...this.mast.children, ...this.base.children]) {
      o.removeFromParent();
      o.traverse((m) => m instanceof THREE.Mesh && m.geometry.dispose());
    }
    this.mast.add(build(54, (b) => {
      const low = -h + ball;
      truss(b, [0, low - (ball ? 0 : 0.2), 0], [0, -0.2, 0], 0.42, YELLOW, Math.max(2, Math.round(h / 0.7)));
      b.box(0.6, 0.1, 0.6, CASTING, [0, low, 0]);
    }));
    this.base.position.y = -h + ball;
    if (!ball) return;
    this.base.add(build(55, (b) => {
      b.add(new THREE.SphereGeometry(0.24, 14, 10), BRASS, [0, 0, 0]);
      b.cyl(0.3, 0.34, 0.14, CASTING, [0, -0.16, 0], 'y', 14);
      for (const f of feet) {
        const p: V3 = [(f[0] - x) / this.u, (f[1] - foot) / this.u - ball, (f[2] - z) / this.u];
        b.beam([p[0] * 0.2, -0.14, p[2] * 0.2], p, 0.1, DARK);
        b.cyl(0.13, 0.16, 0.12, CASTING, p, 'y', 8);
      }
    }));
  }

  /** Suit la tôle : `at` est la rotule en ce moment, `tilt` la bascule de ce qui la porte. */
  ride(at: THREE.Vector3, foot: number, floor: number, tilt: THREE.Quaternion) {
    this.group.position.copy(at).y += floor - foot - this.ball * this.u;
    this.base.quaternion.copy(tilt);
  }

  /** Hauteur de la rotule au-dessus de la tôle, en mètres. */
  get knee() {
    return this.ball * this.u;
  }

  /** Regard en angles du monde ; `yaw` est celui du corps. `wind` fait tourner le treuil. */
  point(look: { yaw: number; pitch: number }, yaw: number, armed: boolean, wind: number, dt: number) {
    this.table.rotation.y = look.yaw - yaw;
    this.gun.rotation.x = -look.pitch;
    this.loaded.visible = armed;
    this.reelDrum.rotation.x += wind * dt;
  }

  eye = (out: THREE.Vector3) => this.eyes.getWorldPosition(out);
  muzzle = (out: THREE.Vector3) => this.nose.getWorldPosition(out);
}

const LINKS = 22;
/** Le câble et son grappin, dans le monde. Il pend quand il est mou, et rougit avant de casser. */
export class Line {
  readonly group = new THREE.Group();
  private rope: THREE.InstancedMesh;
  private paint = weathered(new THREE.MeshBasicMaterial(), 'rope');
  private hook = claw();
  private d = new THREE.Object3D();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private cold = new THREE.Color('#0d0b0a');
  private hot = new THREE.Color(3.2, 0.7, 0.12);

  constructor() {
    this.rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, -0.5, 0), this.paint, LINKS);
    this.rope.frustumCulled = false;
    this.group.add(this.rope, this.hook);
    this.group.visible = false;
  }

  stretch(from: THREE.Vector3, to: THREE.Vector3, tension: number, r: number, time: number) {
    const long = from.distanceTo(to);
    const sag = long * 0.09 * (1 - tension) ** 2;
    const hum = tension > 0.55 ? Math.sin(time * 90) * 0.05 * (tension - 0.5) * r * 30 : 0;
    const at = (t: number, out: THREE.Vector3) => {
      out.lerpVectors(from, to, t);
      out.y += (hum - sag) * 4 * t * (1 - t);
      return out;
    };
    for (let i = 0; i < LINKS; i++) {
      at(i / LINKS, this.a);
      at((i + 1) / LINKS, this.b);
      aim(this.d, this.a, this.b);
      this.d.position.copy(this.a);
      // Fin contre l'œil, plus épais au loin : il garde la même présence à l'image.
      const thick = r * (0.22 + 0.78 * Math.min(1, (i / LINKS) * 2.5));
      this.d.scale.set(thick, this.a.distanceTo(this.b), thick);
      this.d.updateMatrix();
      this.rope.setMatrixAt(i, this.d.matrix);
    }
    this.rope.instanceMatrix.needsUpdate = true;
    this.paint.color.lerpColors(this.cold, this.hot, THREE.MathUtils.smoothstep(tension, 0.6, 1));
    aim(this.hook, this.a, to);
    this.hook.position.copy(to);
    this.hook.scale.setScalar(r * 26);
    this.group.visible = true;
  }
}

/** Celui qui vient couper le câble, avec sa scie. */
export function sawyer(team: string) {
  const root = build(71, (b) => {
    for (const s of [-1, 1]) {
      b.beam([s * 0.14, 0, 0], [s * 0.12, 0.8, 0], 0.17, DARK, true);
      b.beam([s * 0.3, 1.36, 0], [s * 0.16, 1, 0.5], 0.13, metal(team, 0.4), true);
    }
    b.cyl(0.22, 0.26, 0.66, metal(team, 0.4), [0, 1.12, 0], 'y', 12);
    // Pas de tête : son moteur en travers des épaules, un pot d'échappement, une seule lampe sur le côté.
    b.cyl(0.15, 0.15, 0.44, CASTING, [0, 1.6, -0.03], 'x', 14);
    for (let i = 0; i < 5; i++) b.cyl(0.185, 0.185, 0.015, IRON, [-0.14 + i * 0.07, 1.6, -0.03], 'x', 16);
    b.cyl(0.045, 0.04, 0.3, BURNT, [-0.13, 1.84, -0.08], [-0.25, 0, 0.2], 10);
    b.cyl(0.07, 0.045, 0.11, BRASS, [0.33, 1.56, 0.12], [Math.PI / 2, 0, 0], 12);
    b.shine(new THREE.SphereGeometry(0.036, 8, 6), '#ffb45a', 1.7, [0.33, 1.56, 0.17]);
    b.box(0.36, 0.3, 0.03, RUSTY, [-0.05, 1.3, 0.27], [-0.2, 0.16, 0.1]);
    b.box(0.2, 0.2, 0.4, YELLOW, [0, 0.98, 0.55]);
  });
  const saw = build(72, (b) => {
    b.cyl(0.36, 0.36, 0.03, STEEL, [0, 0, 0], 'x', 20);
    for (let i = 0; i < 14; i++) b.at(placed([0, 0, 0], [i * 0.449, 0, 0]), () => b.box(0.04, 0.1, 0.06, TOOTH, [0, 0.38, 0]));
  });
  saw.position.set(0, 0.95, 0.98);
  root.add(saw);
  return { root, saw };
}
