import * as THREE from 'three';

import { berth, carrier, coil, coilLength, HELM, helm, housing, ladder, travel, type Berth } from './axles';
import { BODY_HEIGHT, YELLOW } from './chassis';
import { guideFrame, guideSlide, PIVOT, SHELF, teethOf, trackFrame, trackShoe, trackSprocket, type Guide, type Pulley } from './crawler';
import { BEND, BREADTH, bracket, LIFT, PIN, shin as calf, SKIN, SPAN, thigh as ham, TREAD, yoke } from './legs';
import { ANKLE, bone, sole, type Bone, type Sole } from './limbs';
import { CASTING, LAGGING, MINIUM, TAR, ZINC } from './relics';
import { foot as footing, strut, wheel as rolling, type FootLook, type LegLook, type WheelLook } from './running';
import { grit } from './materials';
import { Batch, IRON, metal, Occlusion, RUSTY, type Mat } from './parts';
import { pick, seeded, type Rng } from './random';
import { aim, Struts } from './struts';
import { heightAt } from './terrain';

export { aim };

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
/** De combien une roue ou une chenille s'enfonce dans le sable. */
const SINK = 0.45;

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
  /** Décalage de l'arbre qui le tient, le long du corps. */
  pivot?: number;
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
  /** Attaches des bras et des vérins, côté corps. Pour des chenilles : la ferraille où leurs glissières se boulonnent (`arm`), puis le flanc qui les arrête en dedans et leur plafond (`piston`). */
  arm: [number, number];
  piston: [number, number];
  /** Dessous des chaudières, au-dessus des chenilles : elles n'ont pas le droit de monter plus haut. */
  roof?: number;
  /** Vide laissé au milieu du châssis par un soufflet. */
  gap?: number;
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
  /** Longueur de poutre entre la caisse et chaque palier de hanche, quand rien d'autre n'y mène. */
  stub?: number;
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
  /** Une chenille monte, descend et pique autour de son arbre, entre deux glissières. */
  hung?: Hung;
}

/** Ce qui tient une chenille à la caisse : les glissières, la traverse qui y coulisse, et l'arbre dans le repère du train. */
interface Hung {
  frame: THREE.Group;
  slide: THREE.Group;
  guide: Guide;
  y: number;
  z: number;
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
  /** Les roues et ce qui les tient ; `rest` : hauteur de leur repère quand la caisse est au repos. */
  private berths: { unit: Unit; g: Berth; rest: number; up: number; spring: THREE.Group; long: number; bar: THREE.Group | null }[] = [];
  /** Le châssis des roues : ce que tient la moitié avant, et la moitié arrière. */
  readonly frames: THREE.Group[] = [];

  constructor(readonly id: 'chenilles' | 'roues', seed: number, specs: (TrackSpec | WheelSpec)[], private mount: Mount) {
    const rng = seeded(seed);
    this.struts = new Struts(this.group, rng, mount.k);
    for (const s of specs) {
      if (s.kind === 'track') this.crawler(rng, s, pick(rng, [TAR, MINIUM, LAGGING]), specs);
      else this.wheel(rng, s);
    }
    if (this.berths.length) this.underframe(rng);
  }

  private add(rng: Rng, unit: Omit<Unit, 'y' | 'tilt' | 'shift' | 'hang' | 'rolled' | 'marked' | 'at'>, top: number) {
    this.group.add(unit.object);
    this.units.push({ ...unit, y: 0, tilt: 0, shift: 0, hang: 0, rolled: 0, marked: 0, at: v(0, 0, 0) });
    if (unit.radius) this.hangWheel(rng, this.units[this.units.length - 1], top);
    else this.hangTrack(rng, this.units[this.units.length - 1]);
  }

  /** Ce qui tient une roue à la caisse. `half` : du milieu de la roue à ce qui en dépasse le plus, moyeu compris. */
  private hangWheel(rng: Rng, unit: Unit, half: number) {
    const { k, ride, arm, piston } = this.mount;
    const q = 6.2 * k;
    const s = Math.sign(unit.x);
    const rest = -ride - SINK * k;
    const g = berth({ s, at: [unit.x, rest + unit.radius, unit.z], radius: unit.radius, half, q, bump: 2.6 * k, droop: 2.9 * k, steers: unit.steers, girder: arm[0], post: piston[0], deck: arm[1] }, -ride);
    const [held, wound] = [new Batch(rng), new Batch(rng)];
    carrier(held, g);
    const long = coilLength(g);
    coil(wound, g, long);
    const spring = wound.build();
    spring.position.set(-s * g.off, unit.radius + g.high + (g.steers ? 0 : 0.05 * q), 0);
    unit.object.add(held.build(), spring);
    let bar: THREE.Group | null = null;
    if (g.steers) {
      const b = new Batch(rng);
      helm(b, q);
      bar = b.build();
      this.group.add(bar);
      const y = g.at[1] + g.perch;
      bar.position.set(unit.x, y, unit.z);
      // Le vérin tient au poteau ; il pousse ou tire la barre, dans son plan.
      const [side, up] = [Math.sign(unit.z), y + 0.13 * q];
      const wall = piston[0] + 0.065 * q;
      const reach = Math.abs(unit.x) - wall - 0.14 * q;
      this.struts.ram(
        { on: null, side, at: v(s * (wall + 0.14 * q), up, unit.z - HELM * q), foot: v(s * wall, up, unit.z - HELM * q), pin: UP },
        { on: bar, at: v(0, 0.13 * q, -HELM * q), foot: v(0, 0.13 * q, -0.17 * q), pin: UP },
        0.05 * q, reach * 0.68, CASTING,
      );
    }
    this.berths.push({ unit, g, rest, up: 0, spring, long, bar });
  }

  /** Le châssis où les roues sont boulonnées : deux longerons, des traverses, et la monture de chaque roue. */
  private underframe(rng: Rng) {
    const { k, arm, gap = 0 } = this.mount;
    const q = 6.2 * k;
    for (const side of [1, -1]) {
      const own = this.berths.filter(({ unit }) => Math.sign(unit.z) === side);
      if (!own.length) continue;
      const b = new Batch(rng);
      const far = Math.max(...own.map(({ unit }) => side * unit.z)) + 0.36 * q;
      const near = own.every(({ unit }) => side * unit.z > gap / 2 + 0.3 * q) ? gap / 2 : Math.min(...own.map(({ unit }) => side * unit.z)) - 0.42 * q;
      const rungs: number[] = [];
      for (const z of [far - 0.1 * q, ...own.map(({ unit }) => side * unit.z), near + 0.2 * q]) if (rungs.every((o) => Math.abs(o - z) > 0.7 * q)) rungs.push(z);
      ladder(b, arm[0], arm[1], Math.min(side * near, side * far), Math.max(side * near, side * far), rungs.map((z) => z * side), q);
      for (const { g } of own) housing(b, g);
      const frame = b.build(new Occlusion([b], 0.3 * q));
      frame.userData.side = side;
      this.group.add(frame);
      this.frames.push(frame);
    }
  }

  /** De combien une roue doit monter dans ses glissières pour que la caisse, là où elle est, la laisse poser sur le sable. */
  private climb(o: { unit: Unit; g: Berth; rest: number; up: number }, body: THREE.Object3D, air: number) {
    const { unit: u, g, rest } = o;
    const z = u.z + u.shift;
    const { x: qx, y: qy, z: qz, w: qw } = body.quaternion;
    // Une caisse penchée emporte le haut de la roue de côté : elle touche le sable un peu plus loin.
    this.p.set(u.x, rest + o.up + u.radius, z).applyQuaternion(body.quaternion).add(body.position);
    const goal = u.y + heightAt(this.p.x, this.p.z) - u.at.y + u.radius + air;
    const y = (goal - body.position.y - 2 * (qx * qy + qw * qz) * u.x - 2 * (qy * qz - qw * qx) * z) / (1 - 2 * (qx * qx + qz * qz));
    return y - g.at[1];
  }

  /** Les cotes du guidage d'une chenille : entre elle et ce qui la borde en dedans, la caisse ou la chenille voisine. */
  private guide({ x, z, length, height, width }: TrackSpec, specs: (TrackSpec | WheelSpec)[]): Guide {
    const { k: big, ride, arm, piston, roof } = this.mount;
    const k = height / 8.6;
    const s = Math.sign(x) || 1;
    const edge = x - s * width * 0.51;
    const hung = Math.abs(edge) < piston[0] || !x;
    let limit = hung ? -Infinity : piston[0];
    if (hung) for (const o of specs) {
      if (o.kind !== 'track' || o.x * s >= x * s || Math.abs(o.z - z) > (o.length + length) / 2) continue;
      // Deux jumelles face à face se partagent le milieu.
      limit = Math.max(limit, Math.abs(o.x + x) < 0.01 * width ? 0 : o.x * s + o.width * 0.51);
    }
    const gap = 0.12 * k;
    const thick = Math.max(0.4 * k, Math.min(edge * s - limit - 2 * gap, 1.4 * k));
    const r = Math.min(thick / 3.25, 0.42 * k);
    const ram = 0.93 * k + 1.5 * r;
    const rest = PIVOT * k - ride - 0.45 * big;
    const tallest = Math.max(...specs.map((o) => (o.kind === 'track' ? o.height : 0)));
    const up = (roof === undefined ? 0.45 * big : roof + ride - tallest) + 0.15 * big;
    const head = Math.min((hung ? arm[1] : piston[1]) - 0.55 * k, rest + 6.5 * k);
    // La course que des vérins de cette hauteur peuvent vraiment faire.
    const calm = head - rest + SHELF * k - 2.7 * r;
    const down = THREE.MathUtils.clamp(1.62 * (calm - up) - calm, 0.3 * k, 2.2 * k);
    return { k, r, x: edge - s * (gap + thick / 2), thick, ram, post: ram + 1.9 * r + 0.35 * k, rest, up, down, head, hold: arm[1], into: s * arm[0], hung };
  }

  /** Ce qui tient une chenille à la caisse : deux glissières, une traverse dedans, et deux vérins droits qui la poussent vers le sol. */
  private hangTrack(rng: Rng, unit: Unit) {
    const { guide: g, frame, slide, z } = unit.hung!;
    const [still, moving] = [new Batch(rng), new Batch(rng)];
    guideFrame(still, g);
    guideSlide(moving, g, pick(rng, [TAR, MINIUM]));
    frame.add(still.build());
    slide.add(moving.build());
    slide.position.set(g.x, g.rest, unit.z + z);
    this.group.add(frame, slide);
    const pin = v(0, 0, 1);
    const calm = g.head - g.rest + SHELF * g.k - 2.7 * g.r;
    const long = Math.min((calm - g.up) / 1.12, Math.max((calm + g.down) / 1.82, (calm - g.up) / 1.3));
    for (const s of [-1, 1]) {
      const at = unit.z + z + s * g.ram;
      this.struts.ram(
        { on: null, side: Math.sign(unit.z), at: v(g.x, g.head - 1.35 * g.r, at), foot: v(g.x, g.head, at), pin },
        { on: slide, at: v(0, 1.35 * g.r - SHELF * g.k, s * g.ram), foot: v(0, -SHELF * g.k, s * g.ram), pin },
        g.r, long,
      );
    }
  }

  private crawler(rng: Rng, spec: TrackSpec, mat: Mat, specs: (TrackSpec | WheelSpec)[]) {
    const { x, z, length: realLength, height: realHeight, width: realWidth, steep } = spec;
    // Dessinée à l'échelle du géant, puis réduite d'un bloc.
    const u = realHeight / 8.6;
    const [length, height, width] = [realLength / u, realHeight / u, realWidth / u];
    const object = new THREE.Group();
    object.scale.setScalar(u);
    const s = Math.sign(x) || 1;
    const wheels = Math.max(2, Math.floor((length - 6) / 2.6));
    const circlesFor = (r: number): Pulley[] => [
      [length / 2 - 2.7, height * (steep ? 0.62 : 0.36), 1.9],
      [-length / 2 + r + 0.8, height * 0.46, r],
      [-length * 0.1, height - 1.2, 0.9],
      ...Array.from({ length: wheels }, (_, i): Pulley => [-length / 2 + 4 + (i * (length - 8.4)) / (wheels - 1), 1.35, 1]),
    ];
    const count = Math.round((length * 2 + height) / 1.15);
    // Le rayon du barbotin s'ajuste : un nombre entier de patins fait juste le tour, chaque dent tombe entre deux.
    let drive = height * 0.27;
    let loop = loopAround(circlesFor(drive), count);
    const teeth = teethOf(drive, loop.pitch);
    for (let i = 0; i < 4; i++) {
      drive = (teeth * loop.pitch) / (24 * 2 * Math.sin(Math.PI / 24));
      loop = loopAround(circlesFor(drive), count);
    }
    const circles = circlesFor(drive);

    // Au milieu, l'arbre de la chenille centrale est décalé : son guidage passe derrière celui de sa voisine.
    const guide = this.guide(spec, specs);
    const pivot = { y: PIVOT, z: x ? (spec.pivot ?? 0) / u : -7.6, reach: Math.abs(guide.x - x) / u + (guide.thick / u) * 0.5 };
    const b = new Batch(rng);
    trackFrame(b, rng, { length, width, side: s, pulleys: circles, pivot }, mat);
    object.add(b.build(new Occlusion([b], 0.42)));

    const shoe = new Batch(rng);
    trackShoe(shoe, width, loop.pitch);
    const shoes = new THREE.InstancedMesh(shoe.geometry(), grit, count);
    shoes.castShadow = shoes.receiveShadow = true;
    shoes.frustumCulled = false;
    object.add(shoes);
    const sprocket = new Batch(rng);
    trackSprocket(sprocket, drive, width, teeth);
    const spin = sprocket.build();
    spin.position.set(0, circles[1][1], circles[1][0]);
    object.add(spin);

    const matrix = new THREE.Matrix4();
    const e = new THREE.Euler();
    const turn = (Math.PI * 2) / (teeth * loop.pitch);
    const roll = (real: number) => {
      const distance = real / u;
      // Le brin du bas reste collé au sol : les patins reculent quand la machine avance.
      for (let i = 0; i < count; i++) {
        const [pz, py, a] = loop.at(i * loop.pitch - distance);
        matrix.makeRotationFromEuler(e.set(-a, 0, 0)).setPosition(0, py, pz);
        shoes.setMatrixAt(i, matrix);
      }
      shoes.instanceMatrix.needsUpdate = true;
      spin.rotation.x = distance * turn;
    };
    // Les patins, au-dessus de chaque poulie.
    const tops = circles.slice(0, 3).map(([cz, cy, r]): [number, number] => [(cy + r + 0.7) * u, cz * u]);
    const hung: Hung = { frame: new THREE.Group(), slide: new THREE.Group(), guide, y: pivot.y * u, z: pivot.z * u };
    this.add(rng, { object, x, z, reach: realLength * 0.36, width: realWidth, roll, radius: 0, steers: false, tops, hung }, realHeight * 0.9);
  }

  private wheel(rng: Rng, { x, z, radius: realRadius, width: realWidth, steers, look }: WheelSpec) {
    const u = realRadius / 7;
    const [radius, width] = [7, realWidth / u];
    const object = new THREE.Group();
    const s = Math.sign(x);
    const turning = new Batch(rng);
    const kind = look ?? pick(rng, ['batteuse', 'pneu', 'rouleau', 'locomotive'] as const);
    rolling(turning, rng, kind, radius, width, s);
    const tyre = turning.build(new Occlusion([turning], 0.4));
    tyre.scale.setScalar(u);
    tyre.position.y = realRadius;
    object.add(tyre);
    this.add(rng, { object, x, z, reach: Math.min(realRadius * 0.5, this.mount.k * 5), width: realWidth, roll: (d) => (tyre.rotation.x = d / realRadius), radius: realRadius, steers, tops: [] }, realWidth * (kind === 'rouleau' ? 0.6 : 0.51) + 0.3 * this.mount.k);
  }

  move(dt: number, m: Motion) {
    const { k, ride } = this.mount;
    const sink = SINK * k;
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
    if (this.berths.length) {
      // Une roue au bout de sa course soulève la caisse, au lieu d'entrer dans le sable.
      let sum = 1;
      for (const o of this.berths) sum += Math.exp((this.climb(o, body, 0) - o.g.bump) / (0.2 * k));
      return Math.log(sum) * 0.2 * k * up.y;
    }
    if (roof === undefined) return 0;
    // Une butée en caoutchouc : elle commence à porter juste avant le contact, jamais d'un coup.
    const soft = 0.2 * k;
    let sum = 1;
    for (const u of this.units) {
      // Le haut du corps, vu de la chenille : chaque point n'est plus qu'une somme.
      const base = (u.at.x - body.position.x) * up.x + (u.y - body.position.y) * up.y + (u.at.z - body.position.z) * up.z - roof;
      this.p.copy(up).applyQuaternion(this.world.setFromEuler(this.euler.set(u.tilt, body.rotation.y, this.bank, 'YXZ')).conjugate());
      for (const [y, z] of u.tops) sum += Math.exp((base + y * this.p.y + z * this.p.z) / soft);
      // La traverse arrive en haut de ses glissières : elle pousse la caisse au lieu de passer au travers.
      const { hung } = u;
      if (hung) sum += Math.exp((base + roof + hung.y * this.p.y + hung.z * this.p.z - hung.guide.rest - hung.guide.up) / soft + 1);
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
    // Une roue coulisse dans sa monture : elle monte, elle descend, elle braque, et rien d'autre.
    for (const o of this.berths) {
      const { unit: u, g } = o;
      const up = THREE.MathUtils.lerp(this.climb(o, m.body, air), -g.droop * (1 - tuck), loft);
      o.up = travel(g, up);
      u.object.position.set(u.x, o.rest + o.up, u.z + u.shift);
      if (u.steers) u.object.quaternion.setFromAxisAngle(UP, this.steer);
      o.spring.scale.y = (o.long - o.up) / o.long;
      if (o.bar) {
        o.bar.position.z = u.z + u.shift;
        o.bar.quaternion.copy(u.object.quaternion);
      }
      u.roll(u.rolled);
    }
    for (const f of this.frames) f.position.z = f.userData.side * this.stretch;
    if (!this.berths.length) this.units.forEach((u, i) => {
      if (u.hung) return this.ride(u, u.hung, m, loft, tuck, swing * (1 + 0.35 * Math.sin(i * 2.3)));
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

  /** Une chenille ne va que là où ses glissières la mènent : elle monte, elle descend, et elle pique autour de son arbre. Rien d'autre. */
  private ride(u: Unit, { frame, slide, guide, y, z }: Hung, m: Motion, loft: number, tuck: number, swing: number) {
    const p = m.body.worldToLocal(this.p.copy(u.at).setY(u.y + (m.air ?? 0)));
    this.world.setFromEuler(this.euler.set(u.tilt, m.yaw, this.bank, 'YXZ'));
    const ahead = this.hung.set(0, 0, 1).applyQuaternion(this.world.premultiply(this.inverse));
    let lean = THREE.MathUtils.clamp(Math.atan2(-ahead.y, ahead.z), -0.5, 0.5);
    const home = u.z + u.shift;
    // Hauteur de l'arbre pour que les patins touchent le sable.
    let high = p.y - Math.tan(lean) * (home - p.z) + y * Math.cos(lean) - z * Math.sin(lean);
    if (loft) {
      high = THREE.MathUtils.lerp(high, guide.rest - guide.down * (1 - tuck), loft);
      lean = THREE.MathUtils.lerp(lean, swing, loft);
    }
    high = THREE.MathUtils.clamp(high, guide.rest - guide.down, guide.rest + guide.up);
    const [sin, cos] = [Math.sin(lean), Math.cos(lean)];
    u.object.position.set(u.x, high - y * cos + z * sin, home + z - y * sin - z * cos);
    u.object.rotation.set(lean, 0, 0);
    slide.position.set(guide.x, high, home + z);
    frame.position.z = home + z;
    u.roll(u.rolled);
  }
}

/** Longueur d'un segment à l'échelle du géant. */
const BONE = 13;
const UP = v(0, 1, 0);
const STANCE = 0.68; // part du cycle où le pied est au sol

interface Leg {
  hip: THREE.Vector3;
  /** Place de la hanche au repos, le long du corps. */
  root: number;
  rest: THREE.Vector3;
  offset: number;
  /** Pattes voisines du même côté. */
  before?: Leg;
  behind?: Leg;
  /** Allures : l'offset en marche avant, et en marche arrière. */
  wave: [number, number];
  way: number;
  /** Paliers boulonnés au châssis, et la fourche de hanche qui y pivote. */
  held: THREE.Group;
  post: THREE.Group;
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
  private phase = 0;
  /** Vide entre deux genoux voisins au repos. */
  private room = Infinity;
  /** Distance à garder entre deux pieds voisins, le long du corps. */
  private berth: number;
  private sag = 0;
  private lurch = 0;
  private fresh = true;
  private tmp = v(0, 0, 0);
  private pole = v(0, 0, 0);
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
    // Serrées, les pattes chaussent plus petit : deux pieds voisins ne se touchent jamais. Quand il y a la place, celles de devant se tiennent un peu en retrait du tambour.
    const tight = Math.min(...legs.flatMap((a) => legs.map((b) => (a.side === b.side && a.z > b.z ? a.z - b.z : Infinity)))) / k;
    const snug = Math.min(1, (tight * 1.12 - 2.2) / TREAD);
    this.berth = (TREAD * snug + 0.8) * k;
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
      const held = build((b) => bracket(b, side, (gait.stub ?? 0) / k));
      const post = build((b) => yoke(b, side));
      const upper = build((b) => ham(b, look ? [MINIUM, LAGGING, ZINC, RUSTY, YELLOW][i % 5] : main, (long) => (look ? strut(b, rng, look[0], long, 1.6) : bone(b, rng, thigh, long, 2.1, main))));
      const lower = build((b) => calf(b, side, (long) => (look ? strut(b, rng, look[1], long, 1.5) : bone(b, rng, shin, long, 1.8, second))));
      const foot = build((b) => (look ? footing(b, rng, look[2], ANKLE, snug) : sole(b, rng, shoe, main)));
      const [hx, hy] = gait.hip;
      const at = (x: number, y: number) => v(side * x * k, y * k, 0);
      const leg: Leg = { hip: v(side * hx, hy, z), root: z, rest: v(side * (spec.spread ?? gait.spread), 0, z * 1.12 - (z > 0 && tight > 11 ? gait.segment * 0.12 : 0)), offset, wave: [offset, offset], way: 0, held, post, upper, lower, foot, at: v(0, 0, 0), from: v(0, 0, 0), to: v(0, 0, 0), swing: -1, flat: new THREE.Quaternion(), sole: new THREE.Quaternion() };
      this.struts.ram({ on: post, at: at(LIFT.foot[0], LIFT.foot[1]) }, { on: upper, at: at(-LIFT.lug[1], -LIFT.lug[0]), foot: at(-SKIN, -LIFT.lug[0]) }, LIFT.r * k, LIFT.long * k);
      this.struts.ram({ on: upper, at: at(BEND.lug[1], -BEND.lug[0]), foot: at(SKIN, -BEND.lug[0]) }, { on: lower, at: at(-BEND.horn[0], BEND.horn[1]) }, BEND.r * k, BEND.long * k);
      return leg;
    });
    // Une onde court de l'avant vers l'arrière de chaque côté : une patte ne s'avance que quand celle de devant vient de le faire. En marche arrière, l'onde repart dans l'autre sens.
    for (const s of [-1, 1]) {
      const file = this.legs.filter((leg) => leg.hip.x * s > 0).sort((a, b) => b.root - a.root);
      file.forEach((leg, i) => {
        leg.wave[1] = file[file.length - 1 - i].offset;
        [leg.before, leg.behind] = [file[i - 1], file[i + 1]];
        if (i) this.room = Math.min(this.room, Math.max(k, Math.min(file[i - 1].root - leg.root - BREADTH * k, file[i - 1].rest.z - leg.rest.z - TREAD * snug * k)));
      });
    }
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

  /** Un pied levé ne dépasse jamais ses voisins : il se pose court, et repart plus tôt. */
  private yieldTo(leg: Leg, m: Motion, p: THREE.Vector3) {
    const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    const along = (q: THREE.Vector3) => q.x * sin + q.z * cos;
    const z = along(p);
    const most = leg.before ? along(leg.before.at) - this.berth : Infinity;
    const least = leg.behind ? along(leg.behind.at) + this.berth : -Infinity;
    const push = (least > most ? (least + most) / 2 : THREE.MathUtils.clamp(z, least, most)) - z;
    p.x += sin * push;
    p.z += cos * push;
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
    // Un pied qui traîne trop loin de sa place presse aussi toute la troupe.
    const drag = this.legs.reduce((s, leg) => (leg.swing < 0 ? Math.max(s, this.restPoint(leg, m, 0, this.tmp).distanceTo(leg.at)) : s), 0) / segment;
    const rush = Math.max(1, stride / Math.min(this.room, segment * 0.55)) ** 0.85 * (1 + 2 * Math.max(0, drag - 0.8));
    const rate = walking ? (THREE.MathUtils.lerp(0.62, 1, effort) * rush) / cycle : 0;
    this.phase = (this.phase + rate * dt) % 1;
    for (const leg of this.legs) {
      const pace = m.speed - m.turn * leg.rest.x;
      if (Math.abs(pace) > 0.1 * speed) leg.way = pace > 0 ? 0 : 1;
      // L'onde ne se retourne qu'en avançant dans le cycle : aucun pied ne saute.
      const late = (leg.wave[leg.way] - leg.offset + 2) % 1;
      const slip = late > 1e-4 && late < 0.9999 ? Math.min(late, dt / cycle) : 0;
      leg.offset = (leg.offset + slip) % 1;
      const p = (this.phase + leg.offset) % 1;
      if (p < STANCE || !walking) {
        if (leg.swing >= 0) {
          this.yieldTo(leg, m, leg.to);
          leg.at.copy(leg.to).setY(heightAt(leg.to.x, leg.to.z));
          leg.swing = -1;
          this.tread(leg, m.yaw);
          this.lurch += Math.sign(leg.hip.x) * 0.008;
          if (Math.abs(m.air ?? 0) < 0.3) this.onStep(leg.at, 5 * k, 5.4 * k);
        }
        continue;
      }
      if (leg.swing < 0) {
        // On ne démarre un pas qu'au début de sa fenêtre, sinon le pied sauterait.
        if (p > STANCE + Math.max(0.06, (rate * dt + slip) * 1.5)) continue;
        if (!moving && !strayed(leg)) continue;
        leg.from.copy(leg.at);
      }
      leg.swing = (p - STANCE) / (1 - STANCE);
      this.restPoint(leg, m, (1 - p) / rate + (STANCE / rate) * 0.5, leg.to);
      leg.at.lerpVectors(leg.from, leg.to, smooth(leg.swing));
      this.yieldTo(leg, m, leg.at);
      leg.at.y = Math.max(leg.at.y, heightAt(leg.at.x, leg.at.z)) + Math.sin(Math.PI * leg.swing ** 0.8) * 4.2 * k;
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
    const [nearest, longest] = [SPAN[0] * k, SPAN[1] * k];
    this.inverse.copy(m.body.quaternion).invert();
    let [stretch, squat] = [0, 0];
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
      const { pole, hung } = this;
      if (loft) {
        // Trois poses : prêtes à se poser, étirées vers le bas, ramassées sous le ventre.
        const { hip, rest } = leg;
        const s = Math.sign(hip.x);
        hung.set(rest.x, -ride + ANKLE * k - 1.6 * k, rest.z + leg.hip.z - leg.root);
        hung.lerp(pole.set(hip.x + s * segment * 1.12, hip.y - segment * 1.32, hip.z * 0.95), pulled);
        hung.lerp(pole.set(hip.x + s * segment * 0.86, hip.y - segment * 0.55, hip.z * 1.12), tuck);
        hung.z += Math.sin(swing * (1 + 0.4 * Math.sin(i * 2.1))) * segment * 1.3;
        ankle.lerp(hung, loft);
      }
      // La fourche tourne sur son pivot vers le pied ; tout le reste de la jambe se plie dans ce seul plan.
      const s = Math.sign(leg.hip.x);
      const out = Math.max(s * (ankle.x - leg.hip.x), (PIN + 2) * k);
      const along = THREE.MathUtils.clamp(ankle.z - leg.hip.z, -1.5 * out, 1.5 * out);
      const flat = Math.hypot(out, along);
      const yaw = Math.atan2(-s * along, out);
      leg.held.position.copy(leg.hip);
      leg.post.position.copy(leg.hip);
      leg.post.quaternion.setFromAxisAngle(UP, yaw);
      const [a, b] = [flat - PIN * k, ankle.y - leg.hip.y];
      const far = Math.hypot(a, b);
      stretch = Math.max(stretch, far - longest + 0.7 * k);
      squat = Math.max(squat, nearest + 0.7 * k - far);
      const reach = THREE.MathUtils.clamp(far, nearest, longest);
      // Le genou va toujours au-dessus et au large de la ligne qui joint la hanche au pied.
      const [half, bow] = [reach / 2 / far, Math.sqrt(segment ** 2 - (reach / 2) ** 2) / far];
      const [ka, kb] = [a * half - b * bow, b * half + a * bow];
      const place = (o: THREE.Object3D, x: number, y: number) => o.position.set(leg.hip.x + ((PIN * k + x) * s * out) / flat, leg.hip.y + y, leg.hip.z + ((PIN * k + x) * along) / flat);
      const [fa, fb] = [(a * reach) / far, (b * reach) / far];
      place(leg.upper, 0, 0);
      place(leg.lower, ka, kb);
      place(leg.foot, fa, fb);
      leg.upper.quaternion.setFromEuler(this.euler.set(0, yaw, Math.atan2(s * ka, -kb), 'YXZ'));
      leg.lower.quaternion.setFromEuler(this.euler.set(0, yaw, Math.atan2(s * (fa - ka), kb - fb), 'YXZ'));
      leg.foot.quaternion.multiplyQuaternions(this.inverse, leg.sole);
    });
    // Une patte trop tendue fait baisser la caisse ; trop pliée, elle la soulève.
    const lean = loft ? 0 : stretch > 0 ? stretch : -Math.max(0, squat);
    this.sag = lean ? THREE.MathUtils.clamp(this.sag + lean * 9 * dt, -4 * k, 6 * k) : this.sag - Math.sign(this.sag) * Math.min(Math.abs(this.sag), 0.7 * k * dt);
    this.struts.update(m.stretch);
  }
}

/** Train d'un géant de 75 mètres. */
export function createDrive(id: DriveId, seed: number): Drive {
  const mount: Mount = { ride: BODY_HEIGHT, k: 1, arm: [8, -8.4], piston: [id === 'chenilles' ? 10 : 11.6, -3.4] };
  if (id === 'pattes') {
    const legs: LegSpec[] = [[1, 17, 0], [-1, 0, 0.29], [1, -18, 0.5], [-1, 17, 0.54], [1, -1, 0.75], [-1, -18, 0.04]].map(([side, z, offset]) => ({ side, z, offset }));
    return new Walking(seed, legs, mount, { segment: BONE, hip: [18.9, -5.6], stub: 7, spread: 31.5, cycle: 4.6, speed: DRIVES.pattes.speed });
  }
  if (id === 'chenilles') {
    const specs = [[15.6, 16, 17, 7.4, 5.6], [-15.6, 16, 15.5, 8.2, 5.2], [15.2, -15, 25, 10, 7], [-15.2, -15, 26, 9.4, 7]];
    return new Rolling(id, seed, specs.map(([x, z, length, height, width]) => ({ kind: 'track', x, z, length, height, width })), mount);
  }
  const specs = [[16, 17, 7, 5.6], [-16, 17, 6.4, 6], [15.4, 0, 5, 4.6], [-15.4, 1, 5.6, 4.4], [16, -19, 9.4, 7], [-16, -19, 9, 7.4]];
  return new Rolling(id, seed, specs.map(([x, z, radius, width]) => ({ kind: 'wheel', x, z, radius, width, steers: z > 10 })), mount);
}
