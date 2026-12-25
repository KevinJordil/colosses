import * as THREE from 'three';

import { BODY_HEIGHT, YELLOW } from './chassis';
import { ANKLE, bone, sole, type Bone, type Sole } from './limbs';
import { BRASS, CHROME, gear, machinery, plate, RUBBER } from './machinery';
import { CASTING, CREAM, LAGGING, MINIUM, STEEL, TAR } from './relics';
import { foot as footing, fork, joint, strut, wheel as rolling, type FootLook, type LegLook, type WheelLook } from './running';
import { grit } from './materials';
import { Batch, DARK, IRON, metal, Occlusion, placed, riveted, RUSTY, SCRAP, type Mat, type V3 } from './parts';
import { pick, seeded, wobble, type Rng } from './random';
import { heightAt } from './terrain';

export type DriveId = 'chenilles' | 'roues' | 'pattes';

/** Allure des géants (le rival). Les machines des joueurs ont la leur dans plans.ts. */
export const DRIVES: Record<DriveId, { name: string; pitch: string; limits: string; speed: number; acceleration: number; turn: number; /** Virage possible à l'arrêt, en part du maximum. */ pivot: number }> = {
  chenilles: { name: 'Chenilles', pitch: 'Stable et puissante', limits: 'La plus lente', speed: 2.8, acceleration: 0.8, turn: 0.14, pivot: 0.8 },
  roues: { name: 'Roues', pitch: 'La plus rapide', limits: 'Tourne large', speed: 3.6, acceleration: 1, turn: 0.17, pivot: 0.3 },
  pattes: { name: 'Pattes', pitch: 'Pivote sur place', limits: 'Tangue beaucoup', speed: 3.2, acceleration: 1.1, turn: 0.2, pivot: 1 },
};
export const DRIVE_IDS = Object.keys(DRIVES) as DriveId[];

/** Ce que le train roulant doit savoir de la machine. */
export interface Motion {
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  turn: number;
  body: THREE.Object3D;
  /** Hauteur au-dessus du sable pendant un saut ; négative sous le sable. */
  air?: number;
  /** En l'air : assiette à tenir, et train replié (1) ou tendu vers le sol (0). */
  tilt?: number;
  tuck?: number;
  /** Écartement en plus de l'avant et de l'arrière, quand le soufflet respire. */
  stretch?: number;
  /** Remorque attelée : hauteur du crochet dans le monde, et place de son timon dans son propre repère. */
  hook?: { level: number; y: number; z: number };
}

export interface Drive {
  readonly id: DriveId;
  readonly group: THREE.Group;
  /** Où les bras et les vérins se prennent dans la caisse : il y faut de la ferraille. */
  readonly anchors?: { at: THREE.Vector3; side?: number }[];
  /** Milieu des appuis, le long du corps. */
  readonly middle?: number;
  /** Contact lourd avec le sol : position, largeur et longueur de la marque ; et son cap, si ce n'est pas celui de la machine. */
  onStep: (at: THREE.Vector3, width: number, length: number, yaw?: number) => void;
  /** Avance d'un pas de temps et dit où le corps devrait se tenir. */
  move(dt: number, m: Motion): { height: number; pitch: number; roll: number };
  /** De combien soulever ce corps, à sa place mais pas encore dessiné, pour que le train n'y rentre pas. `up` est son haut. */
  push?(body: THREE.Object3D, up: THREE.Vector3): number;
  /** Une fois le corps placé, remet chaque organe au sol. */
  pose(dt: number, m: Motion): void;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function groundPoint(m: Motion, x: number, z: number, out: THREE.Vector3) {
  const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
  out.set(m.position.x + x * cos + z * sin, 0, m.position.z - x * sin + z * cos);
  out.y = heightAt(out.x, out.z);
  return out;
}

export interface TrackSpec {
  kind: 'track';
  x: number;
  z: number;
  length: number;
  height: number;
  width: number;
  /** Nez relevé, en losange. */
  steep?: boolean;
}
export interface WheelSpec {
  kind: 'wheel';
  x: number;
  z: number;
  radius: number;
  width: number;
  steers: boolean;
  look?: WheelLook;
}
/** Où et à quelle échelle le train s'accroche au corps. */
export interface Mount {
  /** Hauteur du centre du corps au-dessus du sol. */
  ride: number;
  /** Échelle des pièces : 1 pour un géant. */
  k: number;
  /** Attaches des bras et des vérins, côté corps. */
  arm: [number, number];
  piston: [number, number];
  /** Dessous des chaudières, au-dessus des chenilles : elles n'ont pas le droit de monter plus haut. */
  roof?: number;
}
export interface LegSpec {
  side: number;
  z: number;
  offset: number;
  /** Cuisse, jambe et pied ; absents, ce sont les pattes du géant. */
  look?: [LegLook, LegLook, FootLook];
  /** Écartement du pied, quand il n'est pas celui de l'allure. */
  spread?: number;
}
export interface Gait {
  /** Longueur d'un segment de patte. */
  segment: number;
  /** Hanches et écartement des pieds au repos. */
  hip: [number, number];
  spread: number;
  /** Secondes pour que toutes les pattes aient fait un pas. */
  cycle: number;
  speed: number;
}

/** Assiette du corps d'après la hauteur de ses appuis. */
function settle(points: { x: number; z: number; h: number }[], ride: number) {
  const mean = (list: typeof points, key: 'x' | 'z' | 'h') => list.reduce((s, p) => s + p[key], 0) / list.length;
  // Avant et arrière se jugent autour du milieu des appuis : une remorque n'a de roues que derrière.
  const middle = mean(points, 'z');
  const [front, rear] = [points.filter((p) => p.z >= middle), points.filter((p) => p.z < middle)];
  const [left, right] = [points.filter((p) => p.x > 0), points.filter((p) => p.x < 0)];
  return {
    height: mean(points, 'h') + ride,
    pitch: -Math.atan2(mean(front, 'h') - mean(rear, 'h'), mean(front, 'z') - mean(rear, 'z')),
    roll: Math.atan2(mean(left, 'h') - mean(right, 'h'), mean(left, 'x') - mean(right, 'x')),
  };
}

const [ax, ay, az] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
const basis = new THREE.Matrix4();
/** Place un membre (dessiné vers -Y) entre deux points. `across` : où garder son axe X, pour ce qui file vers l'avant et vrillerait sinon. */
export function aim(object: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, across?: THREE.Vector3) {
  object.position.copy(from);
  ay.subVectors(from, to).normalize();
  if (across) ax.crossVectors(ay, az.crossVectors(across, ay)).normalize();
  else ax.crossVectors(ay, az.set(0, 0, 1)).normalize();
  az.crossVectors(ax, ay);
  object.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
}

/** Ce qui pend sous une machine en l'air : ça prend du retard, puis ça se balance. */
class Dangle {
  angle = 0;
  private rate = 0;
  private before = 0;

  update(dt: number, m: Motion) {
    const tilt = m.tilt ?? 0;
    const jerk = dt > 0 ? THREE.MathUtils.clamp((tilt - this.before) / dt, -3, 3) : 0;
    this.before = tilt;
    this.rate += (-this.angle * 38 - this.rate * 2.6 - jerk * 9) * dt;
    this.angle = THREE.MathUtils.clamp(this.angle + this.rate * dt, -0.5, 0.5);
    return this.angle;
  }
}

interface End {
  on: THREE.Object3D | null;
  at: THREE.Vector3;
  /** Ancré sur la caisse : à l'avant (1) ou à l'arrière (-1), pour suivre la bonne moitié d'une caisse à soufflet. */
  side?: number;
}

/** Bras et vérins qui relient le châssis à ce qui bouge. */
class Struts {
  /** `long` et `slide` : longueurs dessinées du fourreau et de la tige. */
  private list: { sleeve: THREE.Group; rod: THREE.Group | null; a: End; b: End; long: number; slide: number }[] = [];
  private pa = v(0, 0, 0);
  private pb = v(0, 0, 0);

  constructor(private group: THREE.Group, private rng: Rng, private k = 1) {}

  /** Dimensions données à l'échelle du géant, réduites par k. */
  piston(a: End, b: End, sleeveLength: number, rodLength: number, size = 1) {
    const sleeve = new Batch(this.rng);
    sleeve.cyl(0.7 * size, 0.7 * size, sleeveLength, pick(this.rng, [CASTING, LAGGING, TAR]), [0, -sleeveLength / 2, 0], 'y', 16);
    for (const y of [0.04, 1]) sleeve.cyl(0.92 * size, 0.92 * size, 0.5, CASTING, [0, -sleeveLength * y, 0], 'y', 16);
    sleeve.tube([[0.6 * size, -0.6, 0.3], [1.05 * size, -sleeveLength * 0.4, 0.4], [0.7 * size, -sleeveLength * 0.92, 0.2]], [0.13 * size], BRASS, 7, 6);
    const rod = new Batch(this.rng);
    rod.cyl(0.4 * size, 0.4 * size, rodLength, CHROME, [0, -rodLength / 2, 0], 'y', 12);
    this.push(sleeve.build(), rod.build(), a, b, sleeveLength, rodLength);
  }

  /** Bras de suspension massif ; il s'allonge un peu pour que sa bague reste sur le moyeu. */
  arm(a: End, b: End, real: number, size: number) {
    const length = real / this.k;
    const beam = new Batch(this.rng);
    // Longeron embouti : deux semelles, une âme percée.
    beam.box(size * 0.24, length, size * 0.8, CASTING, [0, -length / 2, 0]);
    for (const s of [-1, 1]) beam.box(size * 0.62, length * 0.98, size * 0.16, riveted(TAR, -0.7), [0, -length / 2, s * size * 0.42]);
    beam.cyl(size * 0.7, size * 0.7, size * 1.5, IRON, [0, 0, 0], 'z', 16);
    beam.cyl(size * 0.62, size * 0.62, size * 1.5, BRASS, [0, -length, 0], 'z', 16);
    this.push(beam.build(), null, a, b, length, 0);
  }

  private push(sleeve: THREE.Group, rod: THREE.Group | null, a: End, b: End, long: number, slide: number) {
    sleeve.scale.setScalar(this.k);
    rod?.scale.setScalar(this.k);
    this.group.add(sleeve);
    if (rod) this.group.add(rod);
    this.list.push({ sleeve, rod, a, b, long, slide });
  }

  /** Les bouts tenus par la caisse. */
  get anchors() {
    return this.list.flatMap((s) => [s.a, s.b]).filter((e) => !e.on);
  }

  update(stretch = 0) {
    const place = (end: End, out: THREE.Vector3) => {
      out.copy(end.at);
      if (end.on) out.applyQuaternion(end.on.quaternion).add(end.on.position);
      else out.z += (end.side ?? 0) * stretch;
    };
    for (const s of this.list) {
      place(s.a, this.pa);
      place(s.b, this.pb);
      aim(s.sleeve, this.pa, this.pb);
      const far = Math.max(0.05, this.pa.distanceTo(this.pb) / this.k);
      if (!s.rod) {
        // Un bras s'allonge un peu, pour que sa bague reste sur le moyeu.
        s.sleeve.scale.y = (this.k * far) / s.long;
        continue;
      }
      // La tige rentre et sort : elle finit toujours dans le fourreau, et rien ne dépasse d'un bout ni de l'autre.
      const sleeve = Math.min(s.long, far * 0.86);
      aim(s.rod, this.pb, this.pa);
      s.sleeve.scale.y = (this.k * sleeve) / s.long;
      s.rod.scale.y = (this.k * (far - sleeve * 0.6)) / s.slide;
    }
  }
}

/** Contour extérieur d'une chenille tendue autour de ses galets. */
function loopAround(circles: [number, number, number][], count: number) {
  const points: [number, number][] = [];
  for (const [z, y, r] of circles) for (let i = 0; i < 24; i++) points.push([z + Math.cos(i * 0.2618) * r, y + Math.sin(i * 0.2618) * r]);
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const hull: [number, number][] = [];
    for (const p of list) {
      while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0) hull.pop();
      hull.push(p);
    }
    return hull.slice(0, -1);
  };
  const hull = [...half(points), ...half([...points].reverse())];
  const lengths = hull.map((p, i) => Math.hypot(hull[(i + 1) % hull.length][0] - p[0], hull[(i + 1) % hull.length][1] - p[1]));
  const total = lengths.reduce((s, l) => s + l, 0);
  return {
    pitch: total / count,
    /** Point et angle à une distance donnée le long de la boucle. */
    at(distance: number): [number, number, number] {
      let d = ((distance % total) + total) % total;
      let i = 0;
      while (i < lengths.length - 1 && d > lengths[i]) d -= lengths[i++];
      const [a, b] = [hull[i], hull[(i + 1) % hull.length]];
      const t = d / lengths[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, Math.atan2(b[1] - a[1], b[0] - a[0])];
    },
  };
}

interface Unit {
  object: THREE.Group;
  x: number;
  z: number;
  /** Portée au sol, vers l'avant et l'arrière. */
  reach: number;
  width: number;
  y: number;
  tilt: number;
  shift: number;
  /** Jusqu'où il peut pendre sous sa place avant d'arracher ses bras. */
  hang: number;
  rolled: number;
  marked: number;
  at: THREE.Vector3;
  roll(distance: number): void;
  /** Rayon pour une roue ; 0 pour une chenille. */
  radius: number;
  steers: boolean;
  /** Ce qui dépasse le plus sur le dessus d'une chenille : hauteur et place, en mètres dans son repère. */
  tops: [y: number, z: number][];
}

/** Chenilles et roues : des trains indépendants, chacun suit son bout de dune. */
export class Rolling implements Drive {
  readonly group = new THREE.Group();
  onStep: Drive['onStep'] = () => {};
  readonly units: Unit[] = [];
  private struts: Struts;
  get anchors() {
    return this.struts.anchors;
  }
  get middle() {
    return this.units.reduce((s, u) => s + u.z, 0) / this.units.length;
  }
  private p = v(0, 0, 0);
  private inverse = new THREE.Quaternion();
  private world = new THREE.Quaternion();
  private euler = new THREE.Euler();
  private steer = 0;
  private stretch = 0;
  private fresh = true;
  /** Dévers sous les chenilles : elles se couchent sur la pente avec la caisse. */
  private bank = 0;
  private dangle = new Dangle();
  private hung = v(0, 0, 0);
  private swung = new THREE.Quaternion();

  constructor(readonly id: 'chenilles' | 'roues', seed: number, specs: (TrackSpec | WheelSpec)[], private mount: Mount) {
    const rng = seeded(seed);
    this.struts = new Struts(this.group, rng, mount.k);
    for (const s of specs) {
      if (s.kind === 'track') this.crawler(rng, s, pick(rng, [TAR, MINIUM, LAGGING]));
      else this.wheel(rng, s);
    }
  }

  private add(rng: Rng, unit: Omit<Unit, 'y' | 'tilt' | 'shift' | 'hang' | 'rolled' | 'marked' | 'at'>, top: number) {
    this.group.add(unit.object);
    this.units.push({ ...unit, y: 0, tilt: 0, shift: 0, hang: 0, rolled: 0, marked: 0, at: v(0, 0, 0) });
    const s = Math.sign(unit.x);
    const hub = v(-s * unit.width * 0.42, top, 0);
    const { k, ride, arm, piston } = this.mount;
    const [side, low, far] = [Math.abs(unit.x) - arm[0] - unit.width * 0.42, ride + arm[1] - top, unit.reach * 0.62 - 1.4 * k];
    this.units[this.units.length - 1].hang = Math.sqrt((Math.hypot(side, low, far) + 0.6 * k) ** 2 - side * side - far * far) - Math.abs(low);
    for (const dz of [-1, 1]) {
      const drop = ride + arm[1] - top;
      this.struts.arm({ on: null, side: Math.sign(unit.z), at: v(s * arm[0], arm[1], unit.z + dz * unit.reach * 0.62) }, { on: unit.object, at: hub.clone().setZ(dz * 1.4 * k) }, Math.hypot(Math.abs(unit.x) - arm[0] - unit.width * 0.42, drop, unit.reach * 0.62 - 1.4 * k) + 0.6 * k, 1.5);
      const from = v(s * piston[0], piston[1], unit.z + dz * 3 * k);
      const span = Math.hypot(Math.abs(unit.x) - piston[0], ride + piston[1] - top - 1.2 * k) / k;
      this.struts.piston({ on: null, side: Math.sign(unit.z), at: from }, { on: unit.object, at: v(-s * 0.4 * k, top + 1.2 * k, dz * 2.2 * k) }, span * 0.62, span * 0.74, 1.25 + rng() * 0.3);
    }
  }

  private crawler(rng: Rng, { x, z, length: realLength, height: realHeight, width: realWidth, steep }: TrackSpec, mat: Mat) {
    // Dessinée à l'échelle du géant, puis réduite d'un bloc.
    const u = realHeight / 8.6;
    const [length, height, width] = [realLength / u, realHeight / u, realWidth / u];
    const object = new THREE.Group();
    object.scale.setScalar(u);
    const s = Math.sign(x);
    const drive = height * 0.27;
    const circles: [number, number, number][] = [
      [length / 2 - 2.2, height * (steep ? 0.62 : 0.36), 1.9],
      [-length / 2 + drive + 0.3, height * 0.46, drive],
      [-length * 0.1, height - 1.2, 0.9],
    ];
    const wheels = Math.max(2, Math.floor((length - 6) / 2.6));
    for (let i = 0; i < wheels; i++) circles.push([-length / 2 + 3.6 + (i * (length - 7.4)) / (wheels - 1), 1.35, 1]);
    const count = Math.round((length * 2 + height) / 1.15);
    const loop = loopAround(circles, count);

    const b = new Batch(rng);
    // Flasques, galets et mécanique visible entre les brins.
    b.box(width * 0.5, height * 0.42, length * 0.72, DARK, [0, height * 0.5, 0]);
    for (const [cz, cy, r] of circles) b.cyl(r - 0.12, r - 0.12, width * 0.82, r < 1.1 ? STEEL : CASTING, [0, cy, cz], 'x', 18);
    for (const side of [-1, 1]) {
      // Longeron à pans coupés, percé, avec ses balanciers.
      b.box(0.5, height * 0.26, length * 0.6, riveted(mat, -0.8), [side * width * 0.36, height * 0.54, -0.2], [0.03, 0, 0]);
      for (const k of [-1, 1]) b.box(0.44, height * 0.2, length * 0.2, riveted(mat, -0.8), [side * width * 0.355, height * 0.46, k * length * 0.34 - 0.2], [k * 0.5, 0, 0]);
      for (let i = 0; i < 3; i++) b.at(placed([side * width * 0.36, height * 0.56, -length * 0.2 + i * length * 0.2], [0, side > 0 ? 0 : Math.PI, 0]), () => machinery(b, rng, 1, height * 0.24, length * 0.13));
      for (const [cz, cy, r] of circles) {
        b.cyl(r * 0.42, r * 0.5, 0.5, BRASS, [side * width * 0.45, cy, cz], [0, 0, (-side * Math.PI) / 2], 12);
        if (r < 1.1 && cy < height * 0.4) b.beam([side * width * 0.42, cy, cz], [side * width * 0.4, height * 0.42, cz + 1], 0.42, CASTING);
      }
    }
    // Tendeur à vis et bac à graisse, à la place du garde-boue.
    b.cyl(0.42, 0.42, length * 0.3, STEEL, [s * width * 0.42, circles[0][1], length * 0.27], 'z', 12);
    b.cyl(0.8, 0.8, 1.1, BRASS, [s * width * 0.42, circles[0][1], length * 0.2], 'z', 6);
    b.box(width * 0.7, 1.2, 5, CASTING, [0, height + 0.1, 0]);
    object.add(b.build(new Occlusion([b], 0.42)));

    const shoe = new Batch(rng);
    shoe.box(width, 0.36, loop.pitch * 0.9, metal('#3a3835', 0.55, 'cast'), [0, 0, 0]);
    shoe.box(width * 1.02, 0.5, 0.26, metal('#85827c', 0.7, 'bare'), [0, -0.36, 0]);
    for (const side of [-1, 1]) shoe.box(0.4, 0.5, loop.pitch * 0.5, IRON, [side * width * 0.3, 0.3, 0]);
    const shoes = new THREE.InstancedMesh(shoe.geometry(), grit, count);
    shoes.castShadow = shoes.receiveShadow = true;
    shoes.frustumCulled = false;
    object.add(shoes);
    const sprocket = new Batch(rng);
    gear(sprocket, drive * 0.96, width * 0.2, 14, CREAM, [s * width * 0.4, 0, 0]);
    const spin = sprocket.build();
    spin.position.set(0, circles[1][1], circles[1][0]);
    object.add(spin);

    const matrix = new THREE.Matrix4();
    const e = new THREE.Euler();
    const roll = (real: number) => {
      const distance = real / u;
      // Le brin du bas reste collé au sol : les patins reculent quand la machine avance.
      for (let i = 0; i < count; i++) {
        const [pz, py, a] = loop.at(i * loop.pitch - distance);
        matrix.makeRotationFromEuler(e.set(-a, 0, 0)).setPosition(0, py, pz);
        shoes.setMatrixAt(i, matrix);
      }
      shoes.instanceMatrix.needsUpdate = true;
      spin.rotation.x = distance / drive;
    };
    // Les patins, au-dessus de chaque poulie, et le bac à graisse.
    const tops: Unit['tops'] = [...circles.slice(0, 3).map(([cz, cy, r]): [number, number] => [(cy + r + 0.7) * u, cz * u]), [(height + 0.7) * u, 2.5 * u], [(height + 0.7) * u, -2.5 * u]];
    this.add(rng, { object, x, z, reach: realLength * 0.36, width: realWidth, roll, radius: 0, steers: false, tops }, realHeight * 0.9);
  }

  private wheel(rng: Rng, { x, z, radius: realRadius, width: realWidth, steers, look }: WheelSpec) {
    const u = realRadius / 7;
    const [radius, width] = [7, realWidth / u];
    const object = new THREE.Group();
    object.scale.setScalar(u);
    const s = Math.sign(x);
    const turning = new Batch(rng);
    rolling(turning, rng, look ?? pick(rng, ['batteuse', 'pneu', 'rouleau', 'locomotive'] as const), radius, width, s);
    const tyre = turning.build(new Occlusion([turning], 0.4));
    tyre.position.y = radius;
    const frame = new Batch(rng);
    fork(frame, radius, width, s);
    object.add(tyre, frame.build());
    // Sur une roue géante, la suspension s'accroche plus bas que le sommet.
    this.add(rng, { object, x, z, reach: Math.min(realRadius * 0.5, this.mount.k * 5), width: realWidth, roll: (d) => (tyre.rotation.x = d / realRadius), radius: realRadius, steers, tops: [] }, realRadius * 1.7);
  }

  move(dt: number, m: Motion) {
    const { k, ride } = this.mount;
    const sink = 0.45 * k;
    const { air = 0, stretch = 0 } = m;
    const pushed = stretch - this.stretch;
    this.stretch = stretch;
    // Les roues avant visent là où l'avant va vraiment : en marche arrière, elles braquent à l'envers.
    const front = this.units.find((u) => u.steers);
    if (front) this.steer += (THREE.MathUtils.clamp(Math.atan2(m.turn * front.z, Math.abs(m.speed) + 0.3) * (m.speed < -0.3 ? -1 : 1), -0.45, 0.45) - this.steer) * Math.min(1, dt * 6);
    const lazy = this.fresh ? 1 : Math.min(1, (dt * 7) / Math.sqrt(k));
    const ahead = (m.speed * dt * (1 - lazy)) / (lazy || 1);
    for (const u of this.units) {
      u.shift = Math.sign(u.z) * stretch;
      const at = u.z + u.shift;
      // Une chenille lit le sable un peu devant elle, d'autant plus loin qu'elle va vite : elle ne s'enfonce plus en montée.
      const uz = u.radius ? at : at + ahead;
      let [y, tilt] = [-Infinity, 0];
      if (u.radius) {
        // Une roue s'appuie sur le point le plus haut de son arc.
        for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) {
          const h = groundPoint(m, u.x, uz + k * u.radius, this.p).y;
          y = Math.max(y, h - u.radius * (1 - Math.sqrt(1 - k * k)));
        }
      } else {
        const front = groundPoint(m, u.x, uz + u.reach, this.p).y;
        const back = groundPoint(m, u.x, uz - u.reach, this.p).y;
        const mid = groundPoint(m, u.x, uz, this.p).y;
        tilt = -Math.atan2(front - back, u.reach * 2);
        y = Math.max((front + back) / 2, mid);
      }
      // Plus la roue défile vite sur le sable, plus vite elle doit suivre la bosse.
      const { x: wasX, z: wasZ } = u.at;
      groundPoint(m, u.x, at, u.at);
      const swept = u.radius ? Math.hypot(u.at.x - wasX, u.at.z - wasZ) / u.radius : 0;
      const ease = this.fresh ? 1 : Math.min(1, lazy + swept * 1.5);
      u.y += (y - sink - u.y) * ease;
      u.tilt += (tilt - u.tilt) * ease;
      let pace = m.speed - m.turn * u.x;
      if (u.steers) pace = pace * Math.cos(this.steer) + m.turn * at * Math.sin(this.steer);
      const travelled = pace * dt + Math.sign(u.z) * pushed;
      u.rolled += travelled;
      u.marked += Math.abs(travelled);
      if (u.marked > (u.radius ? u.width * 0.55 : u.width * 0.6)) {
        u.marked = 0;
        if (Math.abs(air) < 0.3) this.onStep(u.at, u.width * 0.95, u.width * (u.radius ? 0.4 : 0.62));
      }
    }
    this.fresh = false;
    const posture = settle(
      // Une chenille porte à l'avant et à l'arrière ; une roue, en un point.
      this.units.flatMap((u) => (u.radius ? [0] : [-u.reach, u.reach]).map((d) => ({ x: u.x, z: u.z + d, h: u.y + sink - Math.tan(u.tilt) * d }))),
      ride,
    );
    // En l'air, le châssis ne suit plus la dune : il se cabre et il pique.
    const loft = Math.min(1, Math.max(0, air) / (5 * k));
    // Une caisse posée sur des chenilles se couche avec elles ; sur des roues, la suspension en mange une part.
    const tracked = this.id === 'chenilles';
    this.bank = tracked ? posture.roll : 0;
    return { ...posture, pitch: THREE.MathUtils.lerp(posture.pitch * (tracked ? 1 : 0.85), m.tilt ?? 0, loft), roll: posture.roll * (tracked ? 1 : 0.8) * (1 - loft) };
  }

  push(body: THREE.Object3D, up: THREE.Vector3) {
    const { roof, k } = this.mount;
    if (roof === undefined) return 0;
    // Une butée en caoutchouc : elle commence à porter juste avant le contact, jamais d'un coup.
    const soft = 0.2 * k;
    let sum = 1;
    for (const u of this.units) {
      // Le haut du corps, vu de la chenille : chaque point n'est plus qu'une somme.
      const base = (u.at.x - body.position.x) * up.x + (u.y - body.position.y) * up.y + (u.at.z - body.position.z) * up.z - roof;
      this.p.copy(up).applyQuaternion(this.world.setFromEuler(this.euler.set(u.tilt, body.rotation.y, this.bank, 'YXZ')).conjugate());
      for (const [y, z] of u.tops) sum += Math.exp((base + y * this.p.y + z * this.p.z) / soft);
    }
    return (Math.log(sum) * soft) / up.y;
  }

  pose(dt: number, m: Motion) {
    this.inverse.copy(m.body.quaternion).invert();
    const { k, ride } = this.mount;
    const air = m.air ?? 0;
    // Le train pend au châssis : il tombe au bout de ses bras, se replie, et se balance.
    const loft = Math.min(1, Math.max(0, air) / (5 * k));
    const tuck = m.tuck ?? 0;
    const swing = this.dangle.update(dt, m);
    this.units.forEach((u, i) => {
      u.object.position.copy(m.body.worldToLocal(this.p.copy(u.at).setY(u.y + air)));
      this.world.setFromEuler(this.euler.set(u.tilt, m.yaw + (u.steers ? this.steer : 0), this.bank, 'YXZ'));
      u.object.quaternion.multiplyQuaternions(this.inverse, this.world);
      if (loft) {
        const own = swing * (1 + 0.35 * Math.sin(i * 2.3));
        u.object.position.lerp(this.hung.set(u.x, -ride - THREE.MathUtils.lerp(Math.min(2.7 * k, u.hang * 0.95), 0, tuck), u.z + u.shift), loft);
        u.object.quaternion.slerp(this.swung.setFromEuler(this.euler.set(own, u.steers ? this.steer : 0, 0, 'YXZ')), loft);
      }
      u.roll(u.rolled);
    });
    this.struts.update(this.stretch);
  }
}

/** Longueur d'un segment à l'échelle du géant. */
const BONE = 13;
/** Où le vérin de levée d'une jambe s'accroche au corps ; la potence se dessine jusque-là. */
export const hoist = (gait: Gait, { side, z }: LegSpec): V3 => [side * gait.hip[0] * 0.66, gait.hip[1] + (gait.segment / BONE) * 6.6, z * 0.72];
const UP = v(0, 1, 0);
const STANCE = 0.68; // part du cycle où le pied est au sol

interface Leg {
  hip: THREE.Vector3;
  /** Place de la hanche au repos, le long du corps. */
  root: number;
  rest: THREE.Vector3;
  offset: number;
  upper: THREE.Group;
  lower: THREE.Group;
  foot: THREE.Group;
  at: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  swing: number; // -1 quand le pied est posé
  /** Dans le monde : comment la semelle épouse le sable là où elle s'est posée, et où elle en est. */
  flat: THREE.Quaternion;
  sole: THREE.Quaternion;
}

/** Pattes d'engins différents, genoux vers l'extérieur : un outil, pas un animal. */
export class Walking implements Drive {
  readonly id = 'pattes';
  readonly group = new THREE.Group();
  onStep: Drive['onStep'] = () => {};
  readonly legs: Leg[];
  private struts: Struts;
  get anchors() {
    return this.struts.anchors;
  }
  private phase = 0;
  /** Vide entre deux genoux voisins au repos. */
  private room = Infinity;
  private sag = 0;
  private lurch = 0;
  private fresh = true;
  private tmp = v(0, 0, 0);
  private dir = v(0, 0, 0);
  private pole = v(0, 0, 0);
  private knee = v(0, 0, 0);
  private dangle = new Dangle();
  private hung = v(0, 0, 0);
  private inverse = new THREE.Quaternion();
  private level = new THREE.Quaternion();
  private euler = new THREE.Euler();
  private normal = v(0, 1, 0);

  constructor(seed: number, legs: LegSpec[], private mount: Mount, private gait: Gait) {
    const rng = seeded(seed);
    const k = gait.segment / BONE;
    this.struts = new Struts(this.group, rng, k);
    const kinds: [Bone, Bone, Sole, Mat, Mat][] = [
      ['digger', 'digger', 'claw', YELLOW, IRON],
      ['boiler', 'truss', 'slab', metal('#5a2c20', 0.8), IRON],
      ['truss', 'boiler', 'track', RUSTY, metal('#5a2c20', 0.8)],
      ['stack', 'digger', 'claw', IRON, metal('#5a2c20', 0.8)],
      ['truss', 'stack', 'wheels', IRON, RUSTY],
      ['digger', 'truss', 'slab', RUSTY, YELLOW],
    ];
    this.legs = legs.map((spec, i) => {
      const { side, z, offset, look } = spec;
      const [thigh, shin, shoe, main, second] = kinds[i % kinds.length];
      const build = (draw: (b: Batch) => void) => {
        const b = new Batch(rng);
        draw(b);
        const g = b.build(new Occlusion([b], 0.45));
        g.scale.setScalar(k);
        this.group.add(g);
        return g;
      };
      const pipes = (b: Batch) => {
        for (let i = 0; i < 3; i++) b.tube([[wobble(rng), -0.6, 2], [wobble(rng) * 2, -7, 3 + rng()], [wobble(rng), -BONE + 0.4, 1.8]], [0.18], i ? RUBBER : BRASS, 12, 6);
      };
      const upper = build((b) => {
        if (look) {
          joint(b, 2.5, 3.6, CASTING);
          strut(b, rng, look[0], BONE, 2.7);
          return pipes(b);
        }
        b.cyl(2.7, 2.7, 4.4, IRON, [0, 0, 0], 'z', 22);
        b.cyl(1.4, 1.4, 5.4, BRASS, [0, 0, 0], 'z', 14);
        bone(b, rng, thigh, BONE, 3, main);
        plate(b, rng, 3.6, 4, [side * 2, -5, 0], [0, (side * Math.PI) / 2, 0], pick(rng, SCRAP));
        pipes(b);
      });
      const lower = build((b) => {
        if (look) {
          joint(b, 2.1, 4.4, MINIUM);
          return strut(b, rng, look[1], BONE, 2);
        }
        b.cyl(2.3, 2.3, 5, IRON, [0, 0, 0], 'z', 20);
        b.cyl(1.2, 1.2, 6, YELLOW, [0, 0, 0], 'z', 14);
        bone(b, rng, shin, BONE, 2.1, second);
      });
      const foot = build((b) => (look ? footing(b, rng, look[2], ANKLE) : sole(b, rng, shoe, main)));
      const [hx, hy] = gait.hip;
      const at = (x: number, y: number) => v(side * x * k, y * k, 0);
      const body = (x: number, y: number) => ({ on: null, side: Math.sign(z), at: v(side * x, y, z) });
      const leg: Leg = { hip: v(side * hx, hy, z), root: z, rest: v(side * (spec.spread ?? gait.spread), 0, z * 1.12), offset, upper, lower, foot, at: v(0, 0, 0), from: v(0, 0, 0), to: v(0, 0, 0), swing: -1, flat: new THREE.Quaternion(), sole: new THREE.Quaternion() };
      this.struts.piston(look ? { on: null, side: Math.sign(z), at: v(...hoist(gait, spec)) } : body(hx - 0.4 * k, hy + 8.6 * k), { on: upper, at: at(0.6, -7.6) }, 6.4, 8, 1.4);
      this.struts.piston(body(hx - 3 * k, hy - 5 * k), { on: upper, at: at(-1.2, -7) }, 4.6, 6, 1.1);
      this.struts.piston({ on: upper, at: at(-1.6, -5) }, { on: lower, at: at(-1.3, -6) }, 5, 7, 1);
      return leg;
    });
    for (const a of this.legs) for (const b of this.legs) if (a.root > b.root && a.hip.x * b.hip.x > 0) this.room = Math.min(this.room, Math.max(k, a.root - b.root - 4.4 * k));
  }

  /** Où le pied devrait se trouver dans `ahead` secondes si l'allure ne change pas. */
  private restPoint(leg: Leg, m: Motion, ahead: number, out: THREE.Vector3) {
    const mid = m.yaw + m.turn * ahead * 0.5;
    const [sin, cos] = [Math.sin(m.yaw + m.turn * ahead), Math.cos(m.yaw + m.turn * ahead)];
    const rz = leg.rest.z + Math.sign(leg.rest.z) * (m.stretch ?? 0);
    out.set(m.position.x + Math.sin(mid) * m.speed * ahead + leg.rest.x * cos + rz * sin, 0, m.position.z + Math.cos(mid) * m.speed * ahead - leg.rest.x * sin + rz * cos);
    out.y = heightAt(out.x, out.z);
    return out;
  }

  /** La semelle se couche sur la pente, tournée comme la machine ; ensuite elle ne bouge plus jusqu'au prochain pas. */
  private tread({ at: { x, z }, flat }: Leg, yaw: number) {
    const d = (this.gait.segment / BONE) * 3;
    const n = this.normal.set(heightAt(x - d, z) - heightAt(x + d, z), 2 * d, heightAt(x, z - d) - heightAt(x, z + d)).normalize();
    flat.setFromUnitVectors(UP, n).multiply(this.level.setFromAxisAngle(UP, yaw));
  }

  move(dt: number, m: Motion) {
    const { cycle, segment, speed, spread } = this.gait;
    const k = segment / BONE;
    if (this.fresh) for (const leg of this.legs) {
      this.restPoint(leg, m, 0, leg.at);
      this.tread(leg, m.yaw);
      leg.sole.copy(leg.flat);
    }
    this.fresh = false;
    const effort = Math.min(1, Math.abs(m.speed) / speed + Math.abs(m.turn) * 3);
    const strayed = (leg: Leg) => this.restPoint(leg, m, 0, this.tmp).distanceTo(leg.at) > 2 * k;
    const moving = effort > 0.03;
    // En l'air, on ne marche pas dans le vide.
    const walking = (m.air ?? 0) <= 0.3 * k && (moving || this.legs.some((l) => l.swing >= 0 || strayed(l)));
    // En sprint et en virage, le pas se presse au lieu de s'allonger sans fin : sinon les genoux voisins se traversent.
    const stride = ((Math.abs(m.speed) + Math.abs(m.turn) * spread) * cycle) / 4;
    const rush = Math.max(1, stride / this.room) ** 0.8;
    const rate = walking ? (THREE.MathUtils.lerp(0.62, 1, effort) * rush) / cycle : 0;
    this.phase = (this.phase + rate * dt) % 1;
    for (const leg of this.legs) {
      const p = (this.phase + leg.offset) % 1;
      if (p < STANCE || !walking) {
        if (leg.swing >= 0) {
          leg.at.copy(leg.to);
          leg.swing = -1;
          this.tread(leg, m.yaw);
          this.lurch += Math.sign(leg.hip.x) * 0.008;
          if (Math.abs(m.air ?? 0) < 0.3) this.onStep(leg.at, 5 * k, 5.4 * k);
        }
        continue;
      }
      if (leg.swing < 0) {
        // On ne démarre un pas qu'au début de sa fenêtre, sinon le pied sauterait.
        if (p > STANCE + Math.max(0.06, rate * dt * 1.5)) continue;
        if (!moving && !strayed(leg)) continue;
        leg.from.copy(leg.at);
      }
      leg.swing = (p - STANCE) / (1 - STANCE);
      this.restPoint(leg, m, (1 - p) / rate + (STANCE / rate) * 0.5, leg.to);
      leg.at.lerpVectors(leg.from, leg.to, smooth(leg.swing));
      leg.at.y = Math.max(leg.at.y, heightAt(leg.at.x, leg.at.z)) + Math.sin(Math.PI * leg.swing ** 0.8) * 5 * k;
    }
    this.lurch *= Math.exp(-1.5 * dt);
    const beat = this.phase * Math.PI * 2;
    const posture = settle(this.legs.map((l) => ({ x: l.rest.x, z: l.rest.z, h: heightAt(l.at.x, l.at.z) })), this.mount.ride);
    const loft = Math.min(1, Math.max(0, m.air ?? 0) / (4 * k));
    return {
      height: posture.height - this.sag,
      pitch: THREE.MathUtils.lerp(posture.pitch + Math.sin(beat * 2 + 0.6) * 0.01 * effort, m.tilt ?? 0, loft),
      roll: (posture.roll + Math.sin(beat) * 0.03 * effort) * (1 - loft) + this.lurch,
    };
  }

  pose(dt: number, m: Motion) {
    const { segment } = this.gait;
    const k = segment / BONE;
    const longest = segment * 2;
    this.inverse.copy(m.body.quaternion).invert();
    let stretch = 0;
    const air = m.air ?? 0;
    const { ride } = this.mount;
    const loft = Math.min(1, Math.max(0, air) / (4 * k));
    const tuck = m.tuck ?? 0;
    const swing = this.dangle.update(dt, m);
    // Arrachées du sol, les pattes s'étirent d'abord de tout leur long.
    const pulled = THREE.MathUtils.clamp(-(m.tilt ?? 0) * 7, 0, 1);
    this.legs.forEach((leg, i) => {
      leg.hip.z = leg.root + Math.sign(leg.root) * (m.stretch ?? 0);
      if (air) {
        // En l'air ou sous le sable, les pieds suivent le corps au lieu de rester plantés.
        const under = this.restPoint(leg, m, 0, this.tmp);
        leg.at.lerp(under, Math.min(1, Math.abs(air) / (3 * k)));
        this.tread(leg, m.yaw);
      }
      // Posée, la semelle garde sa pente et son cap ; levée, elle bascule d'arrière en avant.
      if (leg.swing >= 0 || loft) this.level.setFromEuler(this.euler.set(leg.swing >= 0 ? Math.sin(leg.swing * Math.PI * 2) * 0.3 : loft * (0.55 * pulled + 0.35 * tuck + swing), m.yaw, 0, 'YXZ'));
      else this.level.copy(leg.flat);
      leg.sole.slerp(this.level, 1 - Math.exp(-22 * dt));
      this.normal.set(0, ANKLE * k, 0).applyQuaternion(leg.sole);
      const ankle = m.body.worldToLocal(this.tmp.copy(leg.at).add(this.normal).setY(leg.at.y + this.normal.y + air));
      const { dir, pole, knee, hung } = this;
      if (loft) {
        // Trois poses : prêtes à se poser, étirées vers le bas, ramassées sous le ventre.
        const { hip, rest } = leg;
        const s = Math.sign(hip.x);
        hung.set(rest.x, -ride + ANKLE * k - 1.6 * k, rest.z + leg.hip.z - leg.root);
        hung.lerp(pole.set(hip.x + s * segment * 0.28, hip.y - segment * 1.88, hip.z * 0.9), pulled);
        hung.lerp(pole.set(hip.x + s * segment * 0.72, hip.y - segment * 0.62, hip.z * 1.15), tuck);
        hung.z += Math.sin(swing * (1 + 0.4 * Math.sin(i * 2.1))) * segment * 1.3;
        ankle.lerp(hung, loft);
      }
      dir.subVectors(ankle, leg.hip);
      const far = dir.length();
      stretch = Math.max(stretch, far - longest + 1.4 * k);
      const reach = Math.min(far, longest - 0.05 * k);
      dir.divideScalar(far);
      const along = reach / 2;
      const out = Math.sqrt(Math.max(0, segment ** 2 - along ** 2));
      // Le genou va dehors quand le pied est dessous, dessus quand le pied est au large : il tourne avec la patte, sans jamais basculer de l'autre côté.
      const side = Math.sign(leg.hip.x);
      pole.set(side * (1.2 - dir.y), 0.84 + side * dir.x, 0);
      pole.addScaledVector(dir, -pole.dot(dir)).normalize();
      knee.copy(leg.hip).addScaledVector(dir, along).addScaledVector(pole, out);
      leg.foot.position.copy(leg.hip).addScaledVector(dir, reach);
      aim(leg.upper, leg.hip, knee);
      aim(leg.lower, knee, leg.foot.position);
      leg.foot.quaternion.multiplyQuaternions(this.inverse, leg.sole);
    });
    this.sag = THREE.MathUtils.clamp(this.sag + (stretch > 0 && !loft ? stretch * 9 : -0.7 * k) * dt, 0, 6 * k);
    this.struts.update(m.stretch);
  }
}

/** Train d'un géant de 75 mètres. */
export function createDrive(id: DriveId, seed: number): Drive {
  const mount: Mount = { ride: BODY_HEIGHT, k: 1, arm: [8, -8.4], piston: [11.6, -3.4] };
  if (id === 'pattes') {
    const legs: LegSpec[] = [[1, 17, 0], [-1, 0, 0.06], [1, -18, 0.34], [-1, 17, 0.5], [1, -1, 0.56], [-1, -18, 0.84]].map(([side, z, offset]) => ({ side, z, offset }));
    return new Walking(seed, legs, mount, { segment: BONE, hip: [12, -5.6], spread: 21, cycle: 4.6, speed: DRIVES.pattes.speed });
  }
  if (id === 'chenilles') {
    const specs = [[15.6, 16, 17, 7.4, 5.6], [-15.6, 16, 15.5, 8.2, 5.2], [15.2, -15, 25, 10, 7], [-15.2, -15, 26, 9.4, 7]];
    return new Rolling(id, seed, specs.map(([x, z, length, height, width]) => ({ kind: 'track', x, z, length, height, width })), mount);
  }
  const specs = [[16, 17, 7, 5.6], [-16, 17, 6.4, 6], [15.4, 0, 5, 4.6], [-15.4, 1, 5.6, 4.4], [16, -19, 9.4, 7], [-16, -19, 9, 7.4]];
  return new Rolling(id, seed, specs.map(([x, z, radius, width]) => ({ kind: 'wheel', x, z, radius, width, steers: z > 10 })), mount);
}
