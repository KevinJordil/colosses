import * as THREE from 'three';
import { leaf } from '../debris';
import type { Machine } from '../machine';
import { glow, grit } from '../materials';
import { Batch, DARK, matte, metal, RUSTY, type V3 } from '../parts';
import { seeded } from '../random';

/** Parts de vie où la caisse s'ouvre : aux trois quarts, à la moitié, au quart. */
export const BREACH = [0.75, 0.5, 0.25] as const;
/** On ressoude une brèche une fois remonté un peu au-dessus : elle ne clignote pas au seuil. */
const SEALED = 0.05;
/** Deux trous par palier, sur deux faces qui ne se voient pas ensemble : de partout, on en voit un. En parts de la machine. */
const SPOTS: readonly (readonly [face: 'left' | 'right' | 'top' | 'back', along: number, up: number])[] = [
  ['left', 0.2, 0.12], ['right', -0.16, 0.12],
  ['top', -0.2, 0.18], ['right', 0.26, 0.05],
  ['left', -0.24, 0.08], ['back', 0.12, 0.14],
];
const OUT = { left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0], back: [0, 0, -1] } as const satisfies Record<string, V3>;
const UP = new THREE.Vector3(0, 1, 0);

const CHAR = metal('#17130f', 0.25, 'burnt');
const TORN = metal('#34302d', 0.5, 'cast');
const SOOT = matte('#030303');

/** Une tôle éclatée de l'intérieur : elle a cloqué, puis crevé. Le puits est noir, ses lèvres rebiquent, une membrure tordue passe en travers. */
function breach() {
  const rng = seeded(4711);
  const b = new Batch(rng);
  const n = 18;
  const phase = [rng() * 6, rng() * 6];
  const ring = (r: number, y: number, rough: number, wave = 0): V3[] => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = Math.sin(a * 3 + phase[0]) * 0.6 + Math.sin(a * 5 + phase[1]) * 0.4;
    return [Math.cos(a) * r * (1 + k * rough), y + wave * Math.sin(a * 4 + phase[1]), -Math.sin(a) * r * (1 + k * rough)];
  });
  // La cloque part de sous la tôle : son bord ne flotte jamais, même sur une cuve ronde.
  const lip = ring(0.66, 0.3, 0.14, 0.07);
  b.shell([ring(1.08, -0.3, 0.1), ring(0.98, 0.02, 0.1), ring(0.82, 0.2, 0.12, 0.03), lip], TORN, true, true);
  b.shell([lip, ring(0.6, 0.12, 0.1), ring(0.56, -0.02, 0.06), ring(0.01, -0.03, 0)], SOOT, true, true);
  // Les langues suivent la lèvre, de travers, longues et courtes.
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    const long = 0.22 + rng() ** 2 * 0.62;
    const frame = new THREE.Matrix4().makeRotationY(a)
      .multiply(new THREE.Matrix4().makeTranslation(0.66, 0.27, 0))
      .multiply(new THREE.Matrix4().makeRotationZ(-0.25 - rng() * 1.1))
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2 + (rng() - 0.5) * 0.5))
      .multiply(new THREE.Matrix4().makeTranslation(0, long * 0.42, 0));
    b.at(frame, () => leaf(b, rng, 0.3 + rng() * 0.16, long, 0.5 + rng(), i % 4 ? TORN : RUSTY, 0.35, CHAR));
  }
  b.beam([-0.6, 0.12, -0.24], [0.14, 0.26, 0.1], 0.08, DARK);
  b.beam([0.12, 0.26, 0.1], [0.5, 0.66, 0.3], 0.06, DARK);
  return b.geometry();
}

/** Ce qui brûle au fond : un lit de braises continu, des plaques noires dessus, éteint au bord. */
function embers() {
  const rng = seeded(4712);
  const [rings, turns] = [9, 30];
  const phase = Array.from({ length: 6 }, () => rng() * 6);
  const [points, colors, index]: [number[], number[], number[]] = [[], [], []];
  for (let j = 0; j <= rings; j++) for (let i = 0; i < turns; i++) {
    const [a, r] = [((i + (j % 2) * 0.5) / turns) * Math.PI * 2, (j / rings) * 0.58];
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    // Des nervures claires entre des plaques sombres.
    const vein = 1 - Math.abs(Math.sin(x * 9 + phase[0] + 1.8 * Math.sin(z * 6 + phase[1])) * 0.6 + Math.sin(z * 11 + phase[2] + 1.6 * Math.sin(x * 7 + phase[3])) * 0.4);
    const heat = Math.max(0, vein * 1.25 - 0.12 + (rng() - 0.5) * 0.16) * Math.max(0, 1 - (r / 0.6) ** 2.4);
    points.push(x, 0.0 + 0.05 * (1 - r / 0.58) + 0.02 * Math.sin(x * 13 + z * 9), z);
    colors.push(4.2 * heat ** 1.5, 1.25 * heat ** 2.8, 0.22 * heat ** 4);
    if (j < rings) {
      const [k, l] = [j * turns + i, j * turns + ((i + 1) % turns)];
      index.push(k, k + turns, l, l, k + turns, l + turns);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // Vue du dessus, quel que soit le sens où l'on a cousu l'anneau.
  geo.setIndex(index.map((_, k) => index[k - (k % 3) + [0, 2, 1][k % 3]]));
  geo.computeVertexNormals();
  return geo.toNonIndexed();
}

interface Body {
  body: THREE.Object3D;
  torn: THREE.InstancedMesh;
  fire: THREE.InstancedMesh;
  /** Où sont les trous dans le repère du corps, et de combien chacun est ouvert, de 0 à 1. */
  at: { p: THREE.Vector3; q: THREE.Quaternion; out: THREE.Vector3; size: number; open: number }[];
  /** Paliers déjà passés. */
  stage: number;
}

/**
 * La vie d'une machine, lisible sur sa carcasse : à chaque quart perdu, la caisse crève, et c'est par là qu'elle fume puis qu'elle brûle.
 * Rien que de l'image : les coups, eux, ne regardent jamais ces trous.
 */
export class Wounds {
  private shapes = { torn: breach(), fire: embers() };
  private bodies = new Map<Machine, Body>();
  private d = new THREE.Object3D();
  private c = new THREE.Color();

  /** Les places des trous sur cette caisse, ou rien tant que sa peau n'est pas relevée. */
  private places({ relief, plan }: Machine): Body['at'] | null {
    if (!relief) return null;
    const at: Body['at'] = [];
    for (const [face, along, up] of SPOTS) {
      const [u, v] = face === 'top' ? [up * plan.w, along * plan.l] : [along * (face === 'back' ? plan.w : plan.l), up * plan.h];
      const found = relief.near(face, u, v, Math.min(plan.l, plan.h) * 0.4, 0, true) ?? relief.near(face, u, v, plan.l * 0.5, 0);
      const out = new THREE.Vector3(...OUT[face]);
      at.push({ p: found ? new THREE.Vector3(...found.at) : new THREE.Vector3(), q: new THREE.Quaternion().setFromUnitVectors(UP, out), out, size: found ? 0.7 * plan.u ** 0.85 : 0, open: 0 });
    }
    return at;
  }

  /** Rend le palier qui vient de céder (1, 2 ou 3), sinon 0. */
  update(dt: number, m: Machine, share: number, time: number) {
    let w = this.bodies.get(m);
    if (w && w.body !== m.body) {
      // Un corps tout neuf garde ses trous : elle a grandi, elle n'est pas réparée.
      const { stage } = w;
      this.drop(m);
      w = this.open(m, stage);
    }
    const stage = BREACH.filter((at, i) => share <= at + (w && w.stage > i ? SEALED : 0)).length;
    if (!w) {
      if (!stage) return 0;
      w = this.open(m, 0);
    }
    if (!w) return 0;
    const news = stage > w.stage ? stage : 0;
    w.stage = stage;
    let count = 0;
    let moved = false;
    w.at.forEach((o, i) => {
      const want = o.size && i < stage * 2 ? 1 : 0;
      if (o.open !== want) {
        o.open = want ? Math.min(1, o.open + dt * 7) : Math.max(0, o.open - dt * 0.6);
        moved = true;
      }
      if (o.open > 0) count = i + 1;
    });
    w.torn.visible = w.fire.visible = count > 0;
    if (!count) return news;
    if (moved) {
      w.at.forEach((o, i) => {
        this.d.position.copy(o.p);
        this.d.quaternion.copy(o.q);
        this.d.rotateY(i * 1.9);
        this.d.scale.setScalar(Math.max(1e-4, o.size * o.open * (0.86 + ((i * 37) % 10) * 0.035)));
        this.d.updateMatrix();
        w.torn.setMatrixAt(i, this.d.matrix);
        w.fire.setMatrixAt(i, this.d.matrix);
      });
      w.torn.count = w.fire.count = count;
      w.torn.instanceMatrix.needsUpdate = w.fire.instanceMatrix.needsUpdate = true;
    }
    // Ça couve, puis ça ronfle.
    const power = [0, 0.45, 0.8, 1.5][w.stage];
    for (let i = 0; i < count; i++) w.fire.setColorAt(i, this.c.setScalar(power * (0.8 + 0.14 * Math.sin(time * 5.1 + i * 2) + 0.1 * Math.sin(time * 13.7 + i * 5))));
    if (w.fire.instanceColor) w.fire.instanceColor.needsUpdate = true;
    return news;
  }

  /** Un trou ouvert, au hasard parmi ceux du palier `stage` (1 à 3), dans le monde. Faux s'il n'y en a pas. */
  leak(m: Machine, stage: number, to: THREE.Vector3) {
    const w = this.bodies.get(m);
    const o = w?.at[(stage - 1) * 2 + (Math.random() < 0.5 ? 0 : 1)];
    if (!w || !o || o.open < 0.5) return false;
    w.body.localToWorld(to.copy(o.p).addScaledVector(o.out, 0.25 * o.size));
    return true;
  }

  private open(m: Machine, stage: number) {
    const at = this.places(m);
    if (!at) return;
    const torn = new THREE.InstancedMesh(this.shapes.torn, grit, at.length);
    const fire = new THREE.InstancedMesh(this.shapes.fire, glow, at.length);
    torn.receiveShadow = true;
    for (const mesh of [torn, fire]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      m.body.add(mesh);
    }
    const w: Body = { body: m.body, torn, fire, at, stage };
    this.bodies.set(m, w);
    return w;
  }

  drop(m: Machine) {
    const w = this.bodies.get(m);
    if (!w) return;
    for (const mesh of [w.torn, w.fire]) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.bodies.delete(m);
  }
  clear() {
    for (const m of [...this.bodies.keys()]) this.drop(m);
  }
}
