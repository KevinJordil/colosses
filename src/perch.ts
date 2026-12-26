import * as THREE from 'three';
import { YELLOW } from './chassis';
import { aim } from './drives';
import { BRASS, CHROME, RUBBER, TOOTH, truss } from './machinery';
import { weathered } from './materials';
import { DARK, IRON, metal, placed, RUSTY, type V3 } from './parts';
import { seeded } from './random';
import { seatGun } from './combat/seatgun';
import { BURNT, CASTING, MINIUM, STEEL } from './relics';
import { Smith } from './smith';

const build = (seed: number, paint: (b: Smith) => void) => {
  const b = new Smith(seeded(seed), seed, 1.2);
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
  // Une tronçonneuse à moteur qu'on a mise debout : des flasques, des vérins, une tôle d'équipe rouillée. Ni tête ni regard.
  const coat = metal(`#${new THREE.Color(team).lerp(new THREE.Color('#5a4a3a'), 0.42).getHexString()}`, 0.7);
  const root = build(71, (b) => {
    for (const s of [-1, 1]) {
      for (const o of [-0.05, 0.05]) {
        b.beam([s * 0.15 + o, 0.82, 0], [s * 0.19 + o, 0.44, 0.12], 0.09, RUSTY);
        b.beam([s * 0.19 + o * 0.7, 0.44, 0.12], [s * 0.18 + o * 0.7, 0.08, -0.02], 0.07, STEEL);
      }
      b.box(0.17, 0.06, 0.34, CASTING, [s * 0.18, 0.03, 0.04]);
      // Deux bras d'acier qui tiennent le châssis de la scie.
      b.beam([s * 0.29, 1.34, -0.02], [s * 0.36, 1.1, 0.24], 0.085, s > 0 ? RUSTY : CASTING);
      b.beam([s * 0.36, 1.1, 0.24], [s * 0.13, 0.98, 0.56], 0.07, STEEL);
    }
    b.cyl(0.11, 0.11, 0.46, CASTING, [0, 0.84, 0], 'x', 14);
    b.box(0.36, 0.46, 0.27, DARK, [0, 1.14, -0.02], [0.08, 0, 0.03]);
    b.box(0.38, 0.34, 0.03, coat, [-0.04, 1.2, 0.17], [-0.24, 0.14, 0.07]);
    b.cyl(0.11, 0.11, 0.42, coat, [0.03, 1.2, -0.27], 'x', 14);
    b.box(0.3, 0.16, 0.24, CASTING, [0.02, 1.46, -0.03], [0.08, 0, 0.03]);
    b.tube([[-0.1, 1.5, -0.08], [-0.14, 1.76, -0.12], [-0.24, 1.88, -0.18]], [0.036, 0.034, 0.044], BURNT, 10, 9);
    b.box(0.2, 0.16, 0.34, YELLOW, [0, 0.98, 0.5]);
    b.box(0.05, 0.06, 0.5, IRON, [-0.07, 1, 0.78]);
    b.cyl(0.06, 0.04, 0.1, BRASS, [0.27, 1.5, 0.1], [Math.PI / 2 + 0.2, 0, 0], 14);
    b.shine(new THREE.SphereGeometry(0.032, 8, 6), '#ffb45a', 1.7, [0.27, 1.49, 0.145]);
    b.trim((k) => {
      for (let i = 0; i < 6; i++) k.box(0.42, 0.014, 0.33, IRON, [0, 0.98 + i * 0.06, -0.02], [0.08, 0, 0.03]);
      k.box(0.17, 0.2, 0.03, { ...RUSTY, p: -0.04 }, [0.08, 1.12, 0.19], [-0.24, 0.14, -0.12]);
      k.beam([0.14, 1.48, 0], [0.27, 1.48, 0.06], 0.03, IRON);
      for (const x of [-0.11, 0.16]) k.cyl(0.118, 0.118, 0.022, IRON, [x, 1.2, -0.27], 'x', 16);
      for (const s of [-1, 1]) {
        for (const [x, y, z, r] of [[0.15, 0.82, 0, 0.075], [0.19, 0.44, 0.12, 0.065], [0.18, 0.1, -0.02, 0.05]]) k.cyl(r, r, 0.17, CASTING, [s * x, y, z], 'x', 14), k.cyl(r * 0.42, r * 0.42, 0.22, CHROME, [s * x, y, z], 'x', 8);
        for (const [x, y, z] of [[0.29, 1.34, -0.02], [0.36, 1.1, 0.24], [0.14, 0.98, 0.55]]) k.cyl(0.055, 0.055, 0.13, CASTING, [s * x, y, z], 'x', 12), k.cyl(0.022, 0.022, 0.17, CHROME, [s * x, y, z], 'x', 8);
        k.cyl(0.034, 0.034, 0.2, CASTING, [s * 0.18, 0.68, -0.05], [-0.1, 0, 0], 10);
        k.cyl(0.016, 0.016, 0.34, CHROME, [s * 0.185, 0.54, -0.02], [-0.24, 0, 0], 8);
        k.tube([[s * 0.17, 1.24, -0.2], [s * 0.42, 1.36, -0.04], [s * 0.46, 1.14, 0.22], [s * 0.2, 1.06, 0.48]], [0.016], RUBBER, 14, 6);
        for (const x of [-0.05, 0.05]) k.box(0.05, 0.05, 0.13, TOOTH, [s * 0.18 + x, 0.035, 0.24], [0.2, 0, 0]);
      }
      // Le carter de la lame et son tuyau d'arrosage.
      k.box(0.12, 0.03, 0.42, RUSTY, [0, 1.4, 0.94], [0.12, 0, 0]);
      k.box(0.12, 0.26, 0.03, RUSTY, [0, 1.3, 0.7], [-0.3, 0, 0]);
      k.tube([[0.1, 1.04, 0.4], [0.16, 1.28, 0.52], [0.04, 1.44, 0.72], [0, 1.42, 0.86]], [0.014], RUBBER, 12, 6);
    });
  });
  const saw = build(72, (b) => {
    b.cyl(0.36, 0.36, 0.02, STEEL, [0, 0, 0], 'x', 30);
    b.cyl(0.1, 0.1, 0.05, CASTING, [0, 0, 0], 'x', 14);
    b.cyl(0.03, 0.03, 0.17, CHROME, [0, 0, 0], 'x', 10);
    // Des dents rapportées, inclinées, deux cassées.
    for (let i = 0; i < 22; i++) if (i % 9 !== 4) b.at(placed([0, 0, 0], [i * 0.2856, 0, 0]), () => b.box(0.03, 0.055, 0.06, TOOTH, [0, 0.37, 0], [0.5, 0, 0]));
  });
  saw.position.set(0, 0.95, 0.98);
  root.add(saw);
  return { root, saw };
}
