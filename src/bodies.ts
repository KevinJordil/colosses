import * as THREE from 'three';
import { BRASS, cable, chain, machinery, RUBBER, TOOTH, truss, tyre } from './machinery';
import { drain } from './kiln';
import { hoist } from './drives';
import { TAGS } from './materials';
import { Batch, DARK, IRON, matte, metal, Occlusion, placed, riveted, RUSTY, Surface, type V3 } from './parts';
import type { Plan, TrailerPlan } from './plans';
import { pick, seeded, wobble, type Rng } from './random';
import { half } from './shapes/cut';
import { gumAt, seam } from './shapes/kinds';
import { anchor, BRICK, BURNT, CASTING, catwalk, conrod, crankshaft, CREAM, crosshead, cylinder, drum, fangs, flue, flywheel, hatch, hullPlating, ladder, LAGGING, Linkage, links, MINIUM, onHull, pitchOf, porthole, rib, shack, STEEL, TAR, torn, ZINC, type Flue, type Slice } from './relics';

const OXIDE = metal('#6a2f22', 0.62);

/** Un morceau de carrosserie, avec le côté d'où il arrive au montage. */
export interface Piece {
  object: THREE.Object3D;
  from: THREE.Vector3;
}
export interface Spinner {
  object: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  /** Vitesse au repos, et en plus quand ça broie. */
  idle: number;
  busy: number;
}
export interface Hull {
  group: THREE.Group;
  pieces: Piece[];
  spinners: Spinner[];
  exhausts: THREE.Object3D[];
  surfaces: Surface[];
  /** Caisse coupée en deux : l'avant et l'arrière, qui coulissent chacun de son côté. */
  halves?: [THREE.Group, THREE.Group];
  /** Moitié haute de la caisse, sur sa charnière ; dedans, elle garde ses cotes d'origine. */
  lid?: THREE.Group;
}

/** Ce qu'une transformation retire à la caisse d'origine. */
export interface Trim {
  /** Fend la caisse à cette hauteur ; le haut bascule autour de `hinge`. */
  gum?: number;
  hinge?: number;
  /** Coupe en deux à cet endroit, et écarte les moitiés d'autant. */
  seam?: number;
  gap?: number;
  /** Rase tout ce qui dépasse de cette hauteur ; un pont referme la caisse. */
  deck?: number;
  deckPlan?: Plan;
}

const scaled = (k: number) => new THREE.Matrix4().makeScale(k, k, k);
export const at = (p: V3, r?: V3, k = 1) => placed(p, r).multiply(scaled(k));

interface Box {
  x?: number;
  y: number;
  z: number;
  w: number;
  h: number;
  l: number;
}

/** Caisse rivetée et mécanique à nu : ce qui se devine sous les grosses pièces. */
function engineRoom(b: Batch, rng: Rng, { x = 0, y, z, w, h, l }: Box, cell: number, faces: ('left' | 'right' | 'back' | 'front')[]) {
  b.box(w, h, l, riveted(TAR, -pitchOf(h * 0.7)), [x, y, z]);
  const k = cell / 4;
  for (const face of faces) {
    const flank = face === 'left' || face === 'right';
    const span = flank ? l : w;
    const n = Math.max(1, Math.round(span / cell));
    for (let i = 0; i < n; i++) {
      const o = ((i + 0.5) / n - 0.5) * span * 0.94;
      const [p, yaw]: [V3, number] = flank ? [[x + (face === 'left' ? 1 : -1) * w * 0.5, y, z + o], face === 'left' ? 0 : Math.PI] : [[x + o, y, z + (face === 'front' ? 1 : -1) * l * 0.5], face === 'front' ? -Math.PI / 2 : Math.PI / 2];
      b.at(at(p, [0, yaw, 0], k), () => machinery(b, rng, 2, (h / k) * 0.86, (span / n / k) * 0.86));
    }
  }
}

export function lamp(b: Batch, r: number, p: V3) {
  b.cyl(r * 1.25, r, r * 1.3, DARK, p, 'z', 14);
  b.shine(new THREE.CylinderGeometry(r, r, 0.05, 14), '#ffc777', 2.4, [p[0], p[1], p[2] + r * 0.72], [Math.PI / 2, 0, 0]);
}

export function stack(b: Batch, r: number, h: number, p: V3, lean: number): V3 {
  const top: V3 = [p[0] + lean, p[1] + h, p[2] - h * 0.06];
  b.tube([p, [p[0] + lean * 0.3, p[1] + h * 0.5, p[2]], top], [r * 1.2, r], RUSTY, 8, 12);
  for (let i = 1; i < 4; i++) b.cyl(r * 1.25, r * 1.25, r * 0.4, IRON, [p[0] + lean * (i / 4) * 0.8, p[1] + (h * i) / 4, p[2]], 'y', 12);
  b.cyl(r * 1.35, r * 1.05, r * 1.2, DARK, top, 'y', 12);
  return top;
}

/** Tout le nécessaire pour assembler un corps en morceaux. */
class Yard {
  readonly rng: Rng;
  readonly group = new THREE.Group();
  readonly spinners: Spinner[] = [];
  readonly exhausts: THREE.Object3D[] = [];
  /** Ce qui se pose une fois le toit rasé. */
  late?: () => void;
  private lots: { batch: Batch; from: THREE.Vector3; roof: boolean }[] = [];

  constructor(seed: number, private trim: Trim = {}) {
    this.rng = seeded(seed);
  }

  /** Un morceau fixe, qui arrive depuis `from` au montage. `roof` : on peut y marcher et y poser des modules. */
  part(from: V3, draw: (b: Batch) => void, roof = true) {
    const batch = new Batch(this.rng);
    draw(batch);
    this.lots.push({ batch, from: new THREE.Vector3(...from), roof });
  }

  spin(p: V3, axis: Spinner['axis'], idle: number, busy: number, draw: (b: Batch) => void, parent: THREE.Object3D = this.group) {
    const batch = new Batch(this.rng);
    draw(batch);
    const object = batch.build();
    object.position.set(...p);
    parent.add(object);
    this.spinners.push({ object, axis, idle, busy });
  }

  /** Machine à vapeur : vilebrequin d'axe X, et un piston vivant par maneton. */
  engine(p: V3, o: { length: number; r: number; throwing: number; rod: number; toward: number; pins: number[] }, extra: (b: Batch) => void = () => {}) {
    const pins = o.pins.map((x, i) => ({ x, phase: (i / o.pins.length) * Math.PI * 2 }));
    this.spin(p, 'x', 1.1, 3.4, (b) => {
      crankshaft(b, o.length, o.r, o.throwing, pins);
      extra(b);
    });
    const crank = this.spinners[this.spinners.length - 1].object;
    for (const { x, phase } of pins) {
      const [rod, slide] = [new Batch(this.rng), new Batch(this.rng)];
      conrod(rod, o.rod, o.r * 0.75);
      crosshead(slide, o.throwing * 2.6, o.r * 0.75);
      this.group.add(new Linkage(crank, [p[0] + x, p[1], p[2]], o.throwing, phase, o.toward, rod.build(), slide.build(), o.rod));
    }
  }

  /** Plusieurs cheminées dépareillées : la fumée sort de chacune. */
  flues(b: Batch, list: [Flue, number, number, V3, V3?][]) {
    for (const [kind, r, h, p, lean] of list) this.exhaust(flue(b, this.rng, kind, r, h, p, lean));
  }

  exhaust(p: V3) {
    const vent = new THREE.Object3D();
    vent.position.set(...p);
    this.group.add(vent);
    this.exhausts.push(vent);
  }

  /** Hauteur où la caisse est coupée, par un pont ou par des mâchoires. */
  get roofline() {
    return this.trim.deck ?? this.trim.gum ?? Infinity;
  }

  /** Rase la caisse et pose un pont dessus : une péniche, pas une usine. */
  private *raze(y: number, { w, l, u, base, shapes }: Plan) {
    for (const lot of this.lots) yield (lot.batch = half(lot.batch, y, -1, 'y'));
    const lost = new Set(this.spinners.filter((s) => s.object.position.y > y - 0.1 * u).map((s) => s.object));
    for (const o of [...this.group.children]) if (lost.has(o) || (o instanceof Linkage && lost.has(o['crank']))) o.removeFromParent();
    this.spinners.splice(0, Infinity, ...this.spinners.filter((s) => !lost.has(s.object)));
    for (const v of this.exhausts) v.position.y = Math.min(v.position.y, y + 1.1 * u);
    const wood = shapes.includes('voiles') && !shapes.includes('foreuse');
    this.part([0, 5 * u, 0], (b) => {
      const [wide, long] = [w * (base === 'pattes' ? 1.02 : 1.08), l * 0.99];
      b.box(wide * 0.98, 0.1 * u, long * 0.98, TAR, [0, y - 0.02 * u, 0]);
      const n = Math.max(5, Math.round(wide / (0.42 * u)));
      if (wood) for (let i = 0; i < n; i++) {
        // Des planches de tout ce qui flotte, et quelques-unes qui manquent.
        for (const [a, c] of [[-0.5, -0.12], [-0.12, 0.2], [0.2, 0.5]]) if (this.rng() > 0.07) b.box((wide / n) * 0.93, 0.09 * u, (c - a) * long * 0.985, matte(pick(this.rng, ['#6b4f34', '#5a4330', '#7a6244', '#4a3a2e'])), [((i + 0.5) / n - 0.5) * wide, y + 0.07 * u + this.rng() * 0.03 * u, ((a + c) / 2) * long]);
      } else {
        b.box(wide, 0.1 * u, long, riveted(metal('#4c4d4b', 0.75), 0.9 * u), [0, y + 0.05 * u, 0]);
        for (const s of [-1, 1]) b.box(0.14 * u, 0.12 * u, long, metal('#b07d1a', 0.55), [s * wide * 0.44, y + 0.12 * u, 0]);
      }
      for (const s of [-1, 1]) {
        b.box(0.16 * u, 0.36 * u, long * 1.01, riveted(wood ? MINIUM : CASTING, -0.16 * u), [s * wide * 0.5, y + 0.02 * u, 0]);
        b.box(wide * 1.01, 0.3 * u, 0.16 * u, riveted(wood ? MINIUM : CASTING, -0.16 * u), [0, y + 0.02 * u, (s * long) / 2]);
      }
      // Ce qui reste des cheminées : des moignons.
      for (const v of this.exhausts) flue(b, this.rng, 'droit', 0.13 * u, 1 * u, [v.position.x, y, v.position.z]);
    });
  }

  /** À chaque `yield`, on peut souffler : couper une caisse en deux est long. */
  *finish(cell: number): Generator<unknown, Hull> {
    const { deck, deckPlan } = this.trim;
    if (deck !== undefined) yield* this.raze(deck, deckPlan!);
    if (this.late) this.late();
    const { seam, gum, hinge = 0, gap = 0 } = this.trim;
    const full = this.lots.filter((l) => l.batch.filled || l.batch.glowing.length);
    const shade = new Occlusion(full.map((l) => l.batch), cell);
    const relief = (lots: typeof full) => [new Surface('top', lots.filter((l) => l.roof).map((l) => l.batch)), ...(['left', 'right'] as const).map((side) => new Surface(side, lots.map((l) => l.batch)))];
    const { group, spinners, exhausts } = this;
    const loose = [...group.children];
    const spot = (o: THREE.Object3D) => (o instanceof Linkage ? { y: o['centre'][1], z: o['centre'][2] } : o.position);

    // Les morceaux de caisse qui bougent chacun de leur côté : un seul, sauf soufflet ou mâchoires.
    interface Cell { lots: typeof full; parent: THREE.Object3D; holds(p: { y: number; z: number }): boolean }
    let cells: Cell[] = [{ lots: full, parent: group, holds: () => true }];
    let halves: Hull['halves'];
    let lid: THREE.Group | undefined;
    if (seam !== undefined) {
      halves = [new THREE.Group(), new THREE.Group()];
      cells = [];
      for (const side of [1, -1] as const) {
        const [i, still] = [side > 0 ? 0 : 1, new THREE.Group()];
        still.position.z = (side * gap) / 2;
        halves[i].add(still);
        group.add(halves[i]);
        const lots: typeof full = [];
        for (const l of full) yield lots.push({ ...l, batch: half(l.batch, seam, side) });
        cells.push({ parent: still, lots, holds: (p) => p.z >= seam === side > 0 });
      }
    }
    if (gum !== undefined) {
      // Seul l'avant s'ouvre quand la caisse est déjà coupée en deux.
      const [mouth, ...rest] = cells;
      lid = new THREE.Group();
      lid.position.set(0, gum, hinge);
      const inner = new THREE.Group();
      inner.position.set(0, -gum, -hinge);
      lid.add(inner);
      mouth.parent.add(lid);
      cells = rest;
      for (const side of [-1, 1] as const) {
        const lots: typeof full = [];
        for (const l of mouth.lots) yield lots.push({ ...l, batch: half(l.batch, gum, side, 'y') });
        cells.unshift({ parent: side > 0 ? inner : mouth.parent, lots, holds: (p) => mouth.holds(p) && p.y >= gum === side > 0 });
      }
    }
    const pieces = cells.flatMap(({ lots, parent }) => lots.flatMap(({ batch, from }) => {
      if (!batch.filled && !batch.glowing.length) return [];
      const object = batch.build(shade);
      parent.add(object);
      return { object, from };
    }));
    if (cells.length > 1) for (const o of loose) (cells.find((c) => c.holds(spot(o))) ?? cells[0]).parent.add(o);
    // Avec un soufflet, l'équipage reste dans la moitié arrière.
    return { group, pieces, spinners, exhausts, surfaces: relief(halves ? cells[cells.length - 1].lots : full), halves, lid };
  }
}

/** Rouleaux à crocs, axe X. */
export function roller(b: Batch, r: number, w: number) {
  b.cyl(r * 0.72, r * 0.72, w, DARK, [0, 0, 0], 'x', 14);
  const rows = Math.max(4, Math.round(w / (r * 0.75)));
  for (let i = 0; i < rows; i++) for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + i * 0.45;
    b.box((w / rows) * 0.6, r * 0.62, r * 0.36, i % 3 ? TOOTH : RUSTY, [-w / 2 + ((i + 0.5) * w) / rows, Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86], [a + 0.35, 0, 0]);
  }
}

/** Entonnoir à huit pans, posé de travers : on y jette les épaves. */
function hopper(yard: Yard, plan: Plan, team: string) {
  const { u, intake } = plan;
  const [x, y, z] = intake.at;
  const w = intake.w;
  const eighth = Math.PI / 8;
  yard.part([0, 6 * u, 0], (b) => {
    b.at(placed([x, y, z], [0, eighth, 0]), () => {
      const [top, low, h] = [w * 0.74, w * 0.53, 0.95 * u];
      b.band(top, low, h, riveted(ZINC, -pitchOf(w)), [0, 0, 0], 'y', 8);
      b.band(top * 0.97, low * 0.97, h, metal('#4f4238', 0.95), [0, 0, 0], 'y', 8, true);
      b.lathe([[top * 0.97, 0], [top * 1.05, 0], [top * 1.05, 0.09 * u], [top * 0.97, 0.09 * u]], CASTING, [0, h * 0.5, 0], [0, 0, 0], 8);
      b.cyl(low * 1.08, low * 1.08, 0.14 * u, CASTING, [0, -h * 0.5, 0], 'y', 8);
    });
    b.light(w * 0.8, 0.05, w * 0.8, '#ff3a0a', 1.3, [x, y - 0.42 * u, z]);
  });
  // À part et hors du relief : personne ne marche sur les dents.
  yard.part([0, 6 * u, 0], (b) => {
    for (let i = 0; i < 16; i++) {
      // Dents de godets, toutes dépareillées ; deux manquent.
      if (i % 7 === 3) continue;
      const a = (i / 16) * Math.PI * 2 + 0.2;
      const r = w * 0.74;
      const long = (0.34 + (i % 3) * 0.13) * u;
      b.at(placed([x + Math.sin(a) * r, y + 0.5 * u, z + Math.cos(a) * r], [0.32, a, wobble(yard.rng) * 0.1]), () => {
        b.cyl(0.03 * u, 0.13 * u, long, i % 6 ? TOOTH : metal(team, 0.5), [0, long * 0.45, 0], [0, 0.785, 0], 4);
        b.box(0.24 * u, 0.13 * u, 0.13 * u, CASTING, [0, 0.02 * u, 0]);
      });
    }
  }, false);
  for (const s of [-1, 1]) yard.spin([x, y - 0.12 * u, z + s * w * 0.24], 'x', s * 0.5, s * 9, (b) => roller(b, w * 0.2, w * 0.86));
}

/** Échelle de ce qui sert aux mécanos : elle grandit moins vite que la machine, c'est ce qui la rend énorme. */
const human = (u: number) => u ** 0.55;

/** La Chaudière de travers : une chaudière de locomotive posée en croix, qui dépasse des deux côtés. */
function chenilles(yard: Yard, plan: Plan, team: string) {
  const { w, h, l, u, size, forms, intake, mount, specs } = plan;
  const { rng } = yard;
  const m = human(u);
  const wide = forms.includes('A');
  const maw = l * 0.24;
  const front = l / 2;
  // Dessus des chenilles, vu du corps : la chaudière passe par-dessus.
  const shoes = Math.max(...specs.map((s) => (s.kind === 'track' ? s.height : 0))) - mount.ride;
  const r = h * 0.5;
  const rows = THREE.MathUtils.clamp(Math.floor((l * 0.8) / (2.25 * r)), 1, 3);
  const pitch = (l * 0.72) / rows;
  const cy = Math.max(shoes + 0.16 * u, -h * 0.32) + r;
  const outer = Math.max(...specs.map((s) => Math.abs(s.x) + s.width / 2));

  // Le berceau : longerons, traverses et ventre plein d'organes.
  yard.part([0, 0, -4 * u], (b) => {
    const belly = l - maw;
    engineRoom(b, rng, { y: -h * 0.24, z: -maw / 2, w: w * 0.78, h: h * 0.44, l: belly * 0.96 }, 1.15 * u, size > 1 ? ['back', 'left', 'right'] : ['back']);
    for (const s of [-1, 1]) {
      b.box(w * 0.05, h * 0.26, l * 1.02, riveted(CASTING, -pitchOf(h * 0.5)), [s * w * 0.43, -h * 0.36, 0]);
      for (const y of [-0.5, -0.22]) b.box(w * 0.12, h * 0.045, l * 1.03, CASTING, [s * w * 0.43, h * y, 0]);
    }
    b.box(w * 0.92, h * 0.1, l * 0.95, IRON, [0, -h * 0.46, 0]);
    // Attelage et tuyaux d'échappement sous le tablier arrière.
    b.cyl(0.2 * u, 0.2 * u, 0.5 * u, STEEL, [0, -h * 0.3, -l * 0.53], 'z', 12);
    b.box(0.34 * u, 0.5 * u, 0.14 * u, CASTING, [0, -h * 0.3, -l * 0.53 - 0.25 * u]);
    for (let i = 0; i < 3 + size; i++) cable(b, rng, [wobble(rng) * w * 0.4, -h * 0.1, -l * 0.49], [wobble(rng) * w * 0.4, -h * 0.4, -l * 0.5], 0.4 * u, 0.045 * u);
  });

  // La gueule : une voûte de four en brique, et sa porte ronde, énorme, restée ouverte.
  const [, my, mz] = intake.at;
  yard.part([0, 0, 8 * u], (b) => {
    const [half, sill, spring] = [w * 0.44, -h * 0.5, h * 0.06];
    const rise = h * 0.4;
    for (const s of [-1, 1]) {
      b.box(w * 0.12, spring - sill, maw * 0.96, riveted(CASTING, -pitchOf(h * 0.6)), [s * (half + w * 0.05), (spring + sill) / 2, front - maw * 0.5]);
      b.box(w * 0.035, spring - sill, maw * 0.98, BRICK, [s * (half - w * 0.02), (spring + sill) / 2, front - maw * 0.46]);
    }
    const stones = 11 + size * 2;
    for (let i = 0; i < stones; i++) {
      const a = ((i + 0.5) / stones - 0.5) * Math.PI;
      const [x, y] = [Math.sin(a) * (half + w * 0.03), spring + Math.cos(a) * rise];
      const tilt = -Math.atan2(Math.sin(a) * rise, Math.cos(a) * half);
      const long = (Math.PI * (half + rise) * 0.5) / stones;
      b.box(long * 1.12, 0.3 * u, maw * 0.5, BRICK, [x * 0.97, y - 0.04 * u, front - maw * 0.2], [0, 0, tilt]);
      b.box(long * 1.2, 0.15 * u, maw * 1.02, i % 4 === 1 ? OXIDE : CASTING, [x, y + 0.18 * u, front - maw * 0.46], [0, 0, tilt]);
    }
    b.light(w * 0.8, h * 0.62, 0.06, '#ff3208', 1.4, [0, my + h * 0.02, front - maw * 0.88]);
    b.box(w * 0.9, h * 0.76, 0.1 * u, riveted(CASTING, -0.2 * u), [0, my + h * 0.04, front - maw * 0.95]);
    fangs(b, rng, w * 0.62, Math.round(w / (0.5 * u)), 0.12 * u, h * 0.16, [0, spring + rise * 0.8, front + 0.02 * u], [-0.12, 0, 0]);
    // Seuil incliné, à barreaux : le sable retombe, le métal monte.
    const bars = Math.round(w / (0.24 * u));
    for (let i = 0; i < bars; i++) b.box(0.09 * u, 0.1 * u, maw * 0.9, i % 6 ? STEEL : RUSTY, [((i + 0.5) / bars - 0.5) * w * 0.86, -h * 0.47, front - maw * 0.2], [0.22, 0, 0]);
    b.cyl(0.13 * u, 0.13 * u, w * 1.06, CASTING, [0, -h * 0.55, front + 0.18 * u], 'x', 12);
    // La porte.
    const round = Math.min(h * 0.6, w * 0.4);
    const hinge: V3 = [half + w * 0.13, Math.max(spring + rise * 0.3, shoes + round + 0.1 * u), front - 0.1 * u];
    // Sous un pont rasé ou entre des mâchoires, elle finirait sciée en deux : elle est partie.
    const whole = hinge[1] + round < yard.roofline;
    if (whole) b.at(placed(hinge, [0, -0.5, 0]), () => {
      b.cyl(0.12 * u, 0.12 * u, round * 1.5, STEEL, [0, 0, 0], 'y', 10);
      b.at(placed([round * 1.06, 0, 0], [Math.PI / 2, 0, 0]), () => {
        hatch(b, round, CASTING, 12);
        b.lathe([[0, -0.12 * u], [round * 0.86, -0.1 * u], [round, 0]], BRICK, [0, 0, 0], [0, 0, 0], 22);
      });
    });
    if (whole) links(b, [hinge[0] + round * 1.6, hinge[1] + round * 0.6, front - round], [w * 0.4, cy + r * 0.6, 0], 0.3 * u, 0.16 * u);
    lamp(b, 0.2 * u, [-w * 0.42, spring + rise * 1.12 + 0.1 * u, front - maw * 0.05]);
    lamp(b, 0.13 * u, [-w * 0.42 + 0.44 * u, spring + rise * 1.2 + 0.1 * u, front - maw * 0.05]);
  });
  for (const [dy, way] of [[0.2, 1], [-0.2, -1]]) yard.spin([0, my + dy * h, mz - maw * 0.12], 'x', way * 0.5, way * 8, (b) => roller(b, h * 0.18, w * 0.8));

  // Les chaudières, en travers. Aucune n'a le même calibre ni le même porte-à-faux.
  const barrels: { r: number; z: number; y: number; from: number; to: number }[] = [];
  for (let i = 0; i < rows; i++) {
    const k = [1, 0.8, 0.92][i];
    const z = l * 0.14 - pitch * i * 0.98 - (rows > 1 ? 0 : l * 0.13);
    barrels.push({ r: r * k, z, y: cy - r * (1 - k), from: -outer - [0.62, 0.05, 0.4][i] * r, to: outer + [-0.1, 0.55, 0.1][i] * r });
  }
  // Une plus petite à cheval sur les autres quand la machine s'élargit.
  if (wide || size > 2) barrels.push({ r: r * 0.58, z: barrels[0].z - r * 0.62, y: cy + r * 1.4, from: -outer * 0.62, to: outer * 1.12 });
  const skins = [LAGGING, TAR, OXIDE, CREAM];
  barrels.forEach((k, i) => yard.part([i % 2 ? 9 * u : -9 * u, 5 * u, 0], (b) => {
    const [length, mid] = [k.to - k.from, (k.to + k.from) / 2];
    const skin = skins[i % skins.length];
    for (const s of [-1, 1]) {
      // Selles en fonte.
      const x = s * w * 0.4;
      b.box(w * 0.1, k.y + h * 0.3, k.r * 1.1, riveted(CASTING, -pitchOf(k.r)), [x, (k.y - h * 0.3) / 2, k.z]);
      b.cyl(k.r * 1.07, k.r * 1.07, w * 0.12, CASTING, [x, k.y, k.z], 'x', 28);
    }
    b.at(placed([mid, k.y, k.z], [i % 2 ? 0.03 : -0.02, 0, Math.PI / 2]), () => {
      drum(b, k.r, length, skin);
      b.at(placed([0, length / 2 + k.r * 0.1, 0], [0, 0.5, 0]), () => hatch(b, k.r * 0.86));
      // L'autre bout : foyer, tubes et cadrans.
      b.at(placed([0, -length / 2 - k.r * 0.12, 0], [Math.PI, 0, 0]), () => {
        b.shine(new THREE.BoxGeometry(k.r * 0.5, 0.05 * u, k.r * 0.34), '#ff5a18', 2, [-k.r * 0.45, k.r * 0.12, 0]);
        for (let n = 0; n < 5; n++) b.box(k.r * 0.05, k.r * 0.1, k.r * 0.42, IRON, [-k.r * (0.65 - n * 0.1), k.r * 0.16, 0]);
        for (const s of [-1, 1]) b.box(k.r * 0.62, k.r * 0.13, k.r * 0.07, CASTING, [-k.r * 0.45, k.r * 0.15, s * k.r * 0.2]);
        for (let n = 0; n < 7; n++) b.cyl(k.r * 0.09, k.r * 0.09, k.r * 0.3, n % 2 ? BRASS : STEEL, [k.r * (0.05 + (n % 3) * 0.24), k.r * 0.12, (n - 3) * k.r * 0.19], 'y', 9);
      });
    });
    // Dôme de vapeur, soupapes, et tuyauterie qui redescend.
    const dome = mid + length * [0.16, -0.2, 0.1, -0.2][i];
    b.lathe([[k.r * 0.4, 0], [k.r * 0.34, k.r * 0.18], [k.r * 0.34, k.r * 0.5], [k.r * 0.22, k.r * 0.7], [0, k.r * 0.76]], BRASS, [dome, k.y + k.r * 0.92, k.z], [0, 0, 0], 18);
    for (const s of [-1, 1]) {
      const x = dome + s * k.r * 0.7;
      b.tube([[dome + s * k.r * 0.3, k.y + k.r * 1.3, k.z], [x, k.y + k.r * 1.25, k.z - k.r * 0.4], [x, k.y + k.r * 0.4, k.z - k.r * 1.12], [x - s * k.r * 0.2, k.y - k.r * 0.7, k.z - k.r * 0.95]], [k.r * 0.075], s > 0 ? BRASS : BURNT, 14, 8);
    }
    if (size > 1 && i < 2) b.decal(TAGS[(i + size) % 3], k.r * 1.1, k.r * 1.1, [mid - length * 0.2, k.y, k.z - k.r - 0.02], [0, Math.PI, 0.05]);
    // Passerelle au sommet, pour les mécanos.
    const top = barrels[i + 1] && i === rows - 1 ? length * 0.36 : length * 0.62;
    catwalk(b, 1.15 * m, top, m, [k.from + top * 0.5 + k.r * 0.5, k.y + k.r + 0.05 * u, k.z + k.r * 0.05], [0, Math.PI / 2, 0], size > 1 ? [-1, 1] : [1]);
    // Faisceau de tuyaux et trous de visite sur le flanc arrière.
    for (let n = 0; n < 3; n++) {
      const a = 0.62 + n * 0.13;
      b.cyl(0.045 * m, 0.045 * m, length * (0.86 - n * 0.12), n === 1 ? STEEL : BRASS, [mid - n * 0.1 * length * 0.3, k.y + Math.sin(a) * k.r * 1.07, k.z - Math.cos(a) * k.r * 1.07], 'x', 7);
    }
    const holes = Math.max(3, Math.round(length / (1.5 * m)));
    for (let n = 0; n < holes; n++) {
      const x = k.from + ((n + 0.5) / holes) * length;
      b.at(placed([x, k.y + k.r * 0.24, k.z - k.r * 0.98], [0.24, Math.PI, 0]), () => {
        b.cyl(0.17 * m, 0.17 * m, 0.09 * m, n % 3 ? CASTING : BRASS, [0, 0, 0], 'z', 14);
        b.box(0.3 * m, 0.05 * m, 0.05 * m, STEEL, [0, 0, 0.07 * m], [0, 0, n]);
      });
    }
    if (size > 1) ladder(b, k.y + k.r * 0.8 + h * 0.1, m, [mid + length * 0.24, -h * 0.02, k.z - k.r * 1.02], [0.06, Math.PI, 0]);
  }));

  // La salle des machines à ciel ouvert, tout derrière : volant, pistons, cheminées.
  const last = barrels[rows - 1];
  const stern = -l * 0.5 + Math.min(l * 0.1, 1.2 * u);
  const wheel = Math.min(h * 0.4, 0.95 * u * 1.5 ** (size - 1));
  const axle: V3 = [0, Math.max(shoes + wheel + 0.12 * u, h * 0.16), stern - 0.25 * u];
  const throwing = wheel * 0.36;
  const rod = throwing * 3.4;
  const pins = Array.from({ length: size + 1 }, (_, i) => -w * 0.24 + (i / size) * w * 0.4);
  yard.part([0, 0, -9 * u], (b) => {
    b.box(w * 0.94, 0.14 * u, l * 0.2, riveted(CASTING, -0.2 * u), [0, -h * 0.01, stern]);
    const high = axle[1] + rod + throwing * 1.5;
    const bore = wheel * 0.33;
    for (const x of pins) {
      for (const s of [-1, 1]) for (const z of [-1, 1]) b.beam([x + s * bore * 1.1, 0, axle[2] + z * wheel * 0.62], [x + s * bore * 0.8, high, axle[2] + z * bore * 0.7], bore * 0.26, CASTING);
      b.at(placed([x, high, axle[2]]), () => cylinder(b, bore, bore * 2.6, x === pins[0] ? LAGGING : pick(rng, [TAR, OXIDE, CREAM])));
      b.tube([[x, high + bore * 3.1, axle[2]], [x, high + bore * 4, axle[2] + bore], [x * 0.6, last.y + last.r * 0.9, last.z - last.r * 0.3]], [bore * 0.26], BRASS, 10, 8);
    }
    for (const s of [-1, 1]) b.box(0.3 * u, axle[1] + 0.12 * u, 0.5 * u, CASTING, [s * w * 0.36, axle[1] / 2, axle[2]]);
  });
  yard.engine(axle, { length: outer + w * 0.4, r: wheel * 0.11, throwing, rod, toward: 0, pins }, (b) => {
    b.at(placed([-(outer + w * 0.4) * 0.5, 0, 0]), () => flywheel(b, wheel, wheel * 0.24, OXIDE));
  });

  yard.part([0, 7 * u, 0], (b) => {
    // Trop de cheminées, toutes du même côté.
    const [x0, z0, y0] = [w * 0.26, stern + 0.1 * u, 0];
    const tall = [2.9, 3.4, 3.3][size - 1] * u;
    const list: [Flue, number, number, V3, V3?][] = [
      ['ballon', 0.24 * u, tall, [x0 + 0.2 * u, y0, z0 - 0.1 * u], [0.03, 0, -0.03]],
      ['coude', 0.17 * u, tall * 0.86, [x0 + 0.85 * u, y0, z0 + 0.2 * u], [0, 0, -0.08]],
      ['chapeau', 0.13 * u, tall * 1.24, [x0 + 0.72 * u, y0, z0 - 0.42 * u], [-0.03, 0, 0.04]],
      ['couronne', 0.2 * u, tall * 1.06, [x0 + 1.4 * u, y0, z0 - 0.2 * u], [0.05, 0, -0.12]],
      ['droit', 0.12 * u, tall * 0.7, [x0 - 0.2 * u, y0, z0 - 0.5 * u], [-0.12, 0, 0.02]],
      ['droit', 0.3 * u, tall * 0.8, [last.from * 0.7, last.y + last.r * 0.85, last.z], [0, 0, 0.05]],
      ['ballon', 0.2 * u, tall * 0.9, [last.to * 0.6, last.y + last.r * 0.85, last.z], [0, 0, -0.04]],
    ];
    yard.flues(b, list.slice(0, 3 + size));
    b.box(2 * u, 0.12 * u, 1 * u, CASTING, [x0 + 0.6 * u, tall * 0.55, z0 - 0.05 * u], [0, 0, 0.05]);
    // La cabane, perchée en porte-à-faux au bout de la première chaudière.
    const first = barrels[0];
    const huts: [V3, number][] = [[[first.to - 0.85 * m, first.y + first.r + 0.75 * m, first.z + 0.1 * u], 0.35], [[last.to - last.r * 0.6, last.y + last.r + 0.4 * m, last.z], -0.5], [[first.to - 2.5 * m, first.y + first.r + 0.35 * m, first.z - 0.3 * m], -0.2]];
    huts.slice(0, size).forEach(([p, yaw], i) => {
      for (const x of [-1, 1]) for (const z of [-1, 1]) b.beam([p[0] + x * 0.3 * m, p[1] - 1.1 * m, p[2] + z * 0.35 * m], [p[0] + x * 0.5 * m, p[1], p[2] + z * 0.5 * m], 0.07 * m, IRON);
      shack(b, rng, team, p, 0.92 * m, [0.02, yaw, i % 2 ? 0.06 : -0.05]);
    });
    // Réservoir d'eau galvanisé, sanglé sur la chenille droite.
    const tank = Math.min(0.42 * u * size ** 0.3, wheel * 0.7);
    b.at(placed([-outer + tank * 0.6, shoes + tank + 0.12 * u, l * 0.36], [Math.PI / 2, 0, 0]), () => {
      drum(b, tank, tank * 3.2, ZINC, ZINC, 3);
      for (const y of [-1, 0.2, 1]) b.band(tank * 1.05, tank * 1.05, 0.08 * u, IRON, [0, y * tank, 0], 'y', 20);
    });
    b.box(tank * 1.6, 0.14 * u, tank * 3, IRON, [-outer + tank * 0.6, shoes + 0.06 * u, l * 0.36]);
    for (let i = 0; i < 2 * size; i++) cable(b, rng, [wobble(rng) * w * 0.4, first.y + first.r * 0.8, first.z + first.r * 0.5], [wobble(rng) * w * 0.45, h * 0.4, front - maw * 0.6], 0.5 * u, 0.04 * u);
  });
  if (size > 2) yard.part([0, 9 * u, 0], (b) => {
    // Portique tordu au-dessus de la gueule.
    const [y, z] = [cy + r * 0.9, front - maw * 0.7];
    for (const s of [-1, 1]) truss(b, [s * w * 0.42, h * 0.3, z], [s * w * 0.3, y, z], 0.5 * u, CASTING, 5);
    truss(b, [-w * 0.52, y, z], [w * 0.44, y + 0.3 * u, z], 0.5 * u, CASTING, 9);
    chain(b, h * 0.3, [-w * 0.46, y, z]);
  }, false);
}

/** L'Épave : une tranche de navire montée sur des roues qui n'ont rien à voir entre elles, étrave en arrière. */
function roues(yard: Yard, plan: Plan, team: string) {
  const { w, h, l, u, size, forms, intake } = plan;
  const { rng } = yard;
  const m = human(u);
  const tall = forms.includes('B');
  const c: Slice = { beam: w * 0.52, depth: h * 1.08, length: l * 1.02, front: l * 0.43, keel: -h * 0.62 };
  const plateH = THREE.MathUtils.clamp(h * 0.24, 0.42, 1.9);
  const deckAt = 0.86;
  const strakes: [number, number, typeof TAR][] = [[0, 0.46, MINIUM], [0.46, 0.53, CREAM], [0.53, 1, TAR]];
  for (const s of [-1, 1]) yard.part([s * 7 * u, 0, 0], (b) => {
    hullPlating(b, c, s, plateH, strakes);
    // Plat-bord, hublots, écubier, coulures.
    b.tube(Array.from({ length: 11 }, (_, i) => onHull(c, s, i / 10, 1)), [0.085 * u], CASTING, 22, 8);
    const n = Math.round((l * 0.5) / (0.85 * m));
    for (let row = 0; row < (size > 1 ? 2 : 1); row++) {
      for (let i = 0; i < n; i++) {
        const t = 0.1 + (i / n) * 0.5;
        const p = onHull(c, s, t, row ? 0.86 : 0.68);
        porthole(b, 0.13 * m, [p[0] + s * 0.02 * u, p[1], p[2]], [0, (s * Math.PI) / 2, 0], (i * 5 + row * 3 + size + (s > 0 ? 1 : 0)) % 4 !== 0);
      }
    }
    // Pneus de défense pendus au plat-bord.
    for (const t of s > 0 ? [0.34, 0.66] : [0.12]) {
      const [p, q] = [onHull(c, s, t, 1), onHull(c, s, t, 0.62)];
      b.beam(p, [q[0] + s * 0.16 * m, q[1] + 0.3 * m, q[2]], 0.03 * m, RUBBER, true);
      tyre(b, 0.3 * m, [q[0] + s * 0.16 * m, q[1], q[2]], [0, Math.PI / 2, 0.1]);
    }
    if (size > 1) b.decal(TAGS[s > 0 ? 0 : 2], h * 0.42, h * 0.42, [s * (w * 0.535 + 0.03), h * 0.02, l * 0.2], [0, (s * Math.PI) / 2, s * 0.05]);
    const hole = onHull(c, s, 0.86, 0.74);
    b.add(new THREE.TorusGeometry(0.2 * u, 0.07 * u, 7, 14), CASTING, hole, [0, s * 1.1, 0]);
  });
  yard.part([0, 0, -7 * u], (b) => {
    // Quille, étrave et ancre qui traîne.
    const stem = Array.from({ length: 6 }, (_, i) => onHull(c, 0, 1, i / 5));
    b.tube(stem, [0.1 * u, 0.13 * u], CASTING, 10, 8);
    b.box(0.2 * u, 0.2 * u, l * 0.98, CASTING, [0, c.keel - 0.04 * u, c.front - l * 0.5]);
    const hawse = onHull(c, -1, 0.86, 0.74);
    anchor(b, 0.85 * u, [hawse[0] - 0.16 * u, hawse[1] - 0.5 * u, hawse[2]], [0, -1.1, 0.1]);
    links(b, [hawse[0], hawse[1], hawse[2]], [hawse[0] - 0.16 * u, hawse[1] - 0.4 * u, hawse[2]], 0, 0.13 * u);
    const other = onHull(c, 1, 0.86, 0.74);
    links(b, other, [other[0] + 0.5 * u, other[1] - h * 0.62, other[2] + 0.8 * u], 0.4 * u, 0.17 * u);
  });
  // La coupe, à l'avant : on voit dans le navire comme dans un gâteau.
  yard.part([0, 0, 8 * u], (b) => {
    for (const t of [0.012, 0.14]) rib(b, c, t, 0.13 * u, t < 0.1 ? CASTING : MINIUM);
    torn(b, rng, c, 0, 0.42 * u, 1, [MINIUM, TAR]);
    const mid = onHull(c, 1, 0.05, 0.4);
    const upper = onHull(c, 1, 0.05, 0.7);
    b.box(mid[0] * 1.9, 0.08 * u, l * 0.26, riveted(IRON, -0.18 * u), [0, mid[1], c.front - l * 0.13]);
    b.box(upper[0] * 1.9, 0.08 * u, l * 0.22, riveted(IRON, -0.18 * u), [0, upper[1], c.front - l * 0.12]);
    b.box(w * 0.92, h * 0.9, 0.1 * u, metal('#1b1a1b', 0.7), [0, c.keel + c.depth * 0.46, c.front - l * 0.24]);
    const k = 0.24 * u;
    const levels: [number, number][] = [[c.keel + 0.1 * u, mid[1]], [mid[1], upper[1]], [upper[1], c.keel + c.depth * deckAt]];
    levels.forEach(([lo, hi], j) => {
      const m = j === 0 ? 1 : 2;
      for (let i = 0; i < m; i++) b.at(at([(i - (m - 1) / 2) * w * 0.44, (lo + hi) / 2, c.front - l * 0.15], [0, -Math.PI / 2, 0], k), () => machinery(b, rng, 2.6, ((hi - lo) / k) * 0.78, ((w * (j ? 0.4 : 0.36)) / k)));
    });
    b.light(0.24 * u, 0.1 * u, 0.1 * u, '#ffa24e', 5, [w * 0.12, levels[2][1] - 0.12 * u, c.front - 0.2 * u]);
    b.light(0.16 * u, 0.1 * u, 0.1 * u, '#ff5a18', 4, [-w * 0.2, levels[1][1] - 0.1 * u, c.front - 0.2 * u]);
    for (let i = 0; i < 5; i++) b.tube([[(i - 2) * w * 0.15, levels[1][1] - 0.12 * u, c.front - l * 0.2], [(i - 2) * w * 0.15, levels[1][1] - 0.12 * u, c.front + 0.1 * u], [(i - 2) * w * 0.17, levels[1][1] - (0.3 + rng() * 0.4) * u, c.front + 0.32 * u]], [0.05 * u], pick(rng, [BRASS, BURNT, RUBBER]), 7, 6);
    // La traverse qui porte le tambour.
    b.box(w * 1.06, 0.26 * u, 0.3 * u, riveted(CASTING, -0.17 * u), [0, -h * 0.36, l * 0.42]);
    lamp(b, 0.17 * u, [-w * 0.44, upper[1] + 0.24 * u, c.front + 0.08 * u]);
  });
  // Pont, percé d'une écoutille pour la trémie.
  const deck = (t: number) => onHull(c, 1, t, deckAt);
  yard.part([0, 7 * u, 0], (b) => {
    const cols = 11;
    const [near, far] = [intake.at[2] + intake.w * 0.5, intake.at[2] - intake.w * 0.5];
    const planks = metal('#57524a', 0.8, 'painted', 0.36 * u);
    const strip = (from: number, to: number, x0: (e: V3) => number, x1: (e: V3) => number) => {
      const row = (f: (e: V3) => number) => Array.from({ length: to - from + 1 }, (_, i): V3 => {
        const e = deck((from + i) / cols);
        return [f(e), e[1], e[2]];
      });
      b.shell([row(x0), row(x1)], planks, true);
    };
    const [a, e] = [Array.from({ length: cols + 1 }, (_, i) => i).filter((i) => deck(i / cols)[2] >= near).length - 1, Array.from({ length: cols + 1 }, (_, i) => i).filter((i) => deck(i / cols)[2] > far).length];
    strip(0, a, (q) => -q[0], (q) => q[0]);
    strip(Math.min(e, cols - 1), cols, (q) => -q[0], (q) => q[0]);
    for (const s of [-1, 1]) strip(a, Math.min(e, cols - 1), (q) => (s < 0 ? -q[0] : Math.min(q[0], intake.w * 0.5)), (q) => (s < 0 ? -Math.min(q[0], intake.w * 0.5) : q[0]));
    // Treuil d'ancre et bittes sur la plage.
    const [bx, by, bz] = deck(0.93);
    b.cyl(0.16 * u, 0.2 * u, 0.4 * u, CASTING, [0, by + 0.2 * u, bz], 'y', 12);
    for (const s of [-1, 1]) b.cyl(0.08 * u, 0.08 * u, 0.3 * u, IRON, [s * bx * 0.5, by + 0.15 * u, bz + 0.5 * u], 'y', 9);
  });

  // La machine de marine, debout sur le pont : trois cylindres, un volant trop grand.
  const floor = c.keel + c.depth * deckAt;
  const wheel = Math.min(0.78 * u * 1.3 ** (size - 1), h * 0.62);
  const axle: V3 = [0, floor + wheel * 0.62, l * 0.2];
  const throwing = wheel * 0.34;
  const rod = throwing * 3.2;
  const bore = Math.min(w * 0.13, wheel * 0.4);
  const pins = [-0.26, 0.02, 0.3].map((x) => x * w);
  yard.part([0, 8 * u, 0], (b) => {
    const high = axle[1] + rod + throwing * 1.4;
    const sizes = [1.25, 1, 0.74];
    pins.forEach((x, i) => {
      const br = bore * sizes[i];
      for (const s of [-1, 1]) b.beam([x, floor, axle[2] + s * wheel * 0.72], [x, high, axle[2] + s * br * 0.8], bore * 0.36, CASTING);
      b.at(placed([x, high, axle[2]]), () => cylinder(b, br, bore * 2.5, [LAGGING, CREAM, OXIDE][i]));
    });
    b.box(w * 0.86, bore * 0.4, bore * 1.7, CASTING, [w * 0.02, high, axle[2]]);
    b.tube([[pins[0], high + bore * 3.2, axle[2]], [0, high + bore * 4.4, axle[2]], [pins[2], high + bore * 3, axle[2]]], [bore * 0.26], BRASS, 12, 8);
    for (const s of [-1, 1]) b.box(0.22 * u, axle[1] - floor + 0.08 * u, 0.36 * u, CASTING, [s * w * 0.4, (axle[1] + floor) / 2, axle[2]]);
    // Trop de cheminées pour une si petite épave.
    const base = floor - 0.1 * u;
    const top = (tall ? 1.15 : 1.5) * h ** 0.6 * u ** 0.4 * 1.1;
    const list: [Flue, number, number, V3, V3?][] = [
      ['coude', 0.2 * u, top * 1.15, [-w * 0.36, base, l * 0.11], [-0.04, 0, 0.1]],
      ['ballon', 0.15 * u, top * 0.9, [w * 0.35, base, l * 0.09], [-0.08, 0, -0.12]],
      ['droit', 0.1 * u, top * 1.4, [-w * 0.2, base, l * 0.1], [-0.03, 0, 0.04]],
      ['chapeau', 0.12 * u, top * 1.25, [w * 0.2, base, l * 0.1], [-0.02, 0, -0.05]],
      ['couronne', 0.2 * u, top * 0.8, [w * 0.4, base, l * 0.27], [0.1, 0, -0.1]],
    ];
    yard.flues(b, list.slice(0, 2 + size));
    // La timonerie : une cabane au bout d'un mât coudé, au-dessus du vide.
    const perch: V3 = [w * 0.42, floor + (tall ? 0.9 : 1.15) * h ** 0.5 * u ** 0.5 + 0.5 * u, l * 0.36];
    b.tube([[w * 0.2, floor, l * 0.3], [w * 0.22, (floor + perch[1]) / 2, l * 0.3], [perch[0] - 0.1 * u, perch[1], perch[2]]], [0.13 * u, 0.09 * u], CASTING, 8, 9);
    b.beam([w * 0.44, floor, l * 0.28], [perch[0] + 0.2 * u, perch[1], perch[2]], 0.06 * u, STEEL, true);
    ladder(b, perch[1] - floor, u, [w * 0.2, floor, l * 0.33], [0.08, 0, -0.1]);
    shack(b, rng, team, perch, 0.85 * m, [-0.03, 0.2, -0.08]);
    // En grandissant, le pont se peuple : d'autres cabanes, coincées où il reste de la place.
    const aft = deck(0.9);
    if (size > 1) shack(b, rng, team, [-aft[0] * 0.1, aft[1], aft[2] + 0.5 * m], 0.85 * m, [0, 2.9, 0.03]);
    // Et des nids accrochés dehors, au-dessus du vide.
    if (size > 2) for (const [s, z] of [[1, -0.04], [-1, 0.2]]) {
      const p: V3 = [s * (w * 0.52 + 0.4 * m), floor - h * 0.16, z * l];
      for (const k of [-0.4, 0.4]) b.beam([p[0] + s * 0.4 * m, p[1], p[2] + k * m], [s * w * 0.5, p[1] - 0.9 * m, p[2] + k * m], 0.09 * m, IRON);
      shack(b, rng, team, p, 0.95 * m, [0, (s * Math.PI) / 2, 0.02]);
    }
  });
  yard.engine(axle, { length: w * 0.96, r: bore * 0.24, throwing, rod, toward: 0, pins }, (b) => {
    b.at(placed([w * 0.5 + 0.1 * u, 0, 0]), () => flywheel(b, wheel, wheel * 0.2, OXIDE, 5));
  });
  if (size > 2) yard.part([0, 9 * u, 0], (b) => {
    // Mât de charge penché, haubans et guenille.
    const foot: V3 = [-w * 0.1, floor, -l * 0.06];
    const head: V3 = [-w * 0.24, floor + h * 0.95, -l * 0.16];
    b.beam(foot, head, 0.16 * u, CASTING, true);
    for (const [x, z] of [[-0.45, 0.1], [0.45, 0.02], [0, -0.44]]) b.beam(head, [x * w, floor, z * l], 0.03 * u, IRON, true);
    b.cloth(w * 0.3, h * 0.36, matte(team), [head[0] - w * 0.12, head[1] - 0.2 * u, head[2]], [0, 0.5, 0]);
  }, false);
}

/** Le Haut-Fourneau : une cuve de fonderie sur des jambes dépareillées, qu'on charge par le haut. */
function pattes(yard: Yard, plan: Plan, team: string) {
  const { w, h, l, u, size, forms, intake, legs, gait } = plan;
  const { rng } = yard;
  const m = human(u);
  const wide = forms.includes('A');
  const floors = 1 + forms.filter((f) => f === 'B').length;
  const zc = intake.at[2];
  const r = Math.min(w, l * (wide ? 0.62 : 1)) * 0.5;
  const y = (s: number) => -h / 2 + h * s;
  const hipY = gait?.hip[1] ?? -h * 0.4;
  const plateH = THREE.MathUtils.clamp(h * 0.16, 0.4, 1.8);

  // La couronne qui porte les hanches.
  yard.part([0, -5 * u, 0], (b) => {
    const p = pitchOf(r);
    for (const [k, hh] of [[1.02, 0.5], [1.1, 0.12]]) b.cyl(r * k, r * k, hh * u, riveted(CASTING, -p), [0, hipY, zc], 'y', 28);
    for (const leg of legs) {
      const { side, z } = leg;
      const reach = w * 0.5;
      // Potence du vérin de levée.
      const top = hoist(gait!, leg);
      const inner: V3 = [top[0] * 0.3, top[1] - 0.1 * u, zc + (top[2] - zc) * 0.3];
      b.beam([top[0], hipY, top[2]], [top[0], top[1] + 0.12 * u, top[2]], 0.24 * u, riveted(CASTING, -p));
      b.beam(inner, top, 0.2 * u, CASTING);
      b.cyl(0.22 * u, 0.22 * u, 0.4 * u, BRASS, top, 'z', 12);
      b.beam([side * reach * 0.2, hipY, zc + (z - zc) * 0.3], [side * reach * 0.98, hipY, z], 0.5 * u, riveted(CASTING, -p));
      b.cyl(0.42 * u, 0.42 * u, 0.5 * u, IRON, [side * reach * 0.94, hipY, z], 'z', 14);
    }
    if (wide) for (const s of [-1, 1]) b.box(0.34 * u, 0.5 * u, l * 0.98, riveted(CASTING, -p), [s * w * 0.36, hipY, 0]);
    if (wide) b.box(w * 0.86, 0.1 * u, l * 0.96, metal('#4a4640', 0.8, 'painted', 0.5 * u), [0, hipY + 0.28 * u, 0]);
    // Creuset sous la couronne, avec son trou de coulée.
    b.lathe([[0, 0], [r * 0.5, 0.04 * u], [r * 0.66, 0.24 * u], [r * 0.72, 0.8 * u]], riveted(BURNT, -p), [0, hipY - 0.95 * u, zc], [0, 0, 0], 24);
    b.light(r * 0.4, 0.05, r * 0.4, '#ff5a14', 2, [0, hipY - 0.97 * u, zc]);
    b.box(w * 0.98, 0.24 * u, 0.3 * u, riveted(CASTING, -0.17 * u), [0, -h * 0.36, l * 0.42]);
    b.beam([0, -h * 0.36, l * 0.42], [0, hipY, zc], 0.4 * u, CASTING);
  });

  // La cuve : ventre large, col étroit, cerclée comme un tonneau.
  const profile: [number, number, typeof BURNT][] = [[0.76, 0.06, BURNT], [1, 0.32, BURNT], [1.03, 0.42, CASTING], [0.8, 0.8, OXIDE], [0.7, 0.93, TAR]];
  const radius = (s: number) => {
    let i = 1;
    while (i < profile.length - 1 && profile[i][1] < s) i++;
    const [[r0, s0], [r1, s1]] = [profile[i - 1], profile[i]];
    return r * THREE.MathUtils.lerp(r0, r1, THREE.MathUtils.clamp((s - s0) / (s1 - s0), 0, 1));
  };
  yard.part([0, 8 * u, 0], (b) => {
    for (let i = 1; i < profile.length; i++) {
      const [[k0, s0], [k1, s1, mat]] = [profile[i - 1], profile[i]];
      b.band(r * k1, r * k0, h * (s1 - s0), riveted(mat, plateH), [0, y((s0 + s1) / 2), zc], 'y', 30);
      b.cyl(r * k1 * 1.035, r * k1 * 1.035, 0.1 * u, riveted(CASTING, 0), [0, y(s1), zc], 'y', 30);
    }
    const hoops = 3 + floors * 2;
    for (let i = 0; i < hoops; i++) {
      const s = 0.45 + ((i + 0.5) / hoops) * 0.46;
      b.cyl(radius(s) * 1.02, radius(s) * 1.03, 0.055 * u, i % 3 ? IRON : STEEL, [0, y(s), zc], 'y', 30);
    }
    b.cyl(r * 0.72, r * 0.72, 0.1 * u, DARK, [0, y(0.93), zc], 'y', 24);
  });
  // Ceinture de vent : le gros anneau et ses tuyères, qui rougeoient tout autour.
  yard.part([0, -8 * u, 0], (b) => {
    const belt = y(0.36);
    const ring = r * 1.24;
    b.add(new THREE.TorusGeometry(ring, 0.2 * u, 12, 40), riveted(ZINC, 0), [0, belt, zc], [Math.PI / 2, 0, 0]);
    const n = 8 + size * 2;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      const [sx, sz] = [Math.sin(a), Math.cos(a)];
      b.tube([[sx * ring, belt - 0.1 * u, zc + sz * ring], [sx * ring, y(0.16), zc + sz * ring], [sx * r * 0.82, y(0.12), zc + sz * r * 0.82]], [0.1 * u, 0.07 * u], i % 3 ? BURNT : BRASS, 7, 7);
      b.at(placed([sx * r * 0.86, y(0.16), zc + sz * r * 0.86], [0, a, 0]), () => b.light(0.13 * u, 0.13 * u, 0.12 * u, '#ff6a1c', 3.4, [0, 0, 0]));
      b.cyl(0.09 * u, 0.09 * u, 0.16 * u, CASTING, [sx * ring, belt + 0.02 * u, zc + sz * ring], 'y', 8);
      if (i % 2) b.beam([sx * ring, belt + 0.16 * u, zc + sz * ring], [sx * r, y(0.5), zc + sz * r], 0.035 * u, STEEL, true);
    }
  });
  // Galeries et échelles : c'est là que vivent les mécanos.
  yard.part([0, 9 * u, 0], (b) => {
    const decks = floors > 1 ? floors + 1 : 1;
    for (let n = 0; n < decks; n++) {
      const s = 0.87 - (n * 0.42) / Math.max(1, decks - 1);
      const [inner, outer] = [radius(s), radius(s) + (n ? 0.62 : 0.85) * m];
      b.lathe([[inner * 0.96, 0], [outer, 0], [outer, 0.07 * m], [inner * 0.96, 0.07 * m]], metal('#45423d', 0.75), [0, y(s), zc], [0, 0, 0], 26);
      const posts = Math.round((outer * 6.28) / (0.8 * m));
      for (let i = 0; i < posts; i++) {
        const a = (i / posts) * Math.PI * 2;
        const p: V3 = [Math.sin(a) * outer * 0.98, y(s) + 0.3 * m, zc + Math.cos(a) * outer * 0.98];
        b.box(0.035 * m, 0.6 * m, 0.035 * m, IRON, p);
        if (i % 2) b.beam([Math.sin(a) * inner, y(s) - 0.5 * m, zc + Math.cos(a) * inner], [p[0], y(s), p[2]], 0.06 * m, CASTING);
      }
      for (const [k, thick] of [[0.6, 0.022], [0.34, 0.016]]) b.add(new THREE.TorusGeometry(outer * 0.98, thick * m, 4, 30), k > 0.5 ? CREAM : IRON, [0, y(s) + k * m, zc], [Math.PI / 2, 0, 0]);
    }
    ladder(b, h * 0.44, m, [-r * 0.88, y(0.43), zc - r * 0.52], [-0.12, -2.1, 0]);
    // Portes de visite et regards tout autour de la cuve.
    for (let i = 0; i < 6 + size * 3; i++) {
      const a = i * 2.4;
      const s = 0.5 + ((i * 0.37) % 1) * 0.28;
      b.at(placed([Math.sin(a) * radius(s) * 1.01, y(s), zc + Math.cos(a) * radius(s) * 1.01], [-0.12, a, 0]), () => {
        if (i % 3) b.cyl(0.15 * m, 0.17 * m, 0.1 * m, i % 2 ? BRASS : CASTING, [0, 0, 0], 'z', 12);
        else {
          b.box(0.4 * m, 0.52 * m, 0.08 * m, CASTING, [0, 0, 0]);
          b.light(0.24 * m, 0.1 * m, 0.03 * m, '#ff6a1c', 2.6, [0, 0.06 * m, 0.05 * m]);
        }
      });
    }
  });
  // Prises de gaz : des tuyaux énormes qui sortent du col, se rejoignent et replongent dans le pot à poussière.
  yard.part([0, 0, -9 * u], (b) => {
    const pipe = 0.3 * u * (1 + (floors - 1) * 0.12);
    const potR = 0.62 * u * (1 + (size - 1) * 0.08);
    const pot: V3 = [r * 0.5, y(0.44), zc - r * 1.2 - potR * 1.2];
    const crown: V3 = [r * 0.1, y(1) + 1.7 * u, zc - r * 0.95];
    for (const a of [2.3, 3.9]) {
      const [sx, sz] = [Math.sin(a) * r * 0.74, Math.cos(a) * r * 0.74];
      b.tube([[sx * 0.9, y(0.84), zc + sz * 0.9], [sx * 1.5, y(0.95), zc + sz * 1.5], [sx * 1.3, y(1) + 0.9 * u, zc + sz * 1.4], crown], [pipe * 0.85], TAR, 14, 12);
    }
    b.tube([crown, [(crown[0] + pot[0]) / 2, crown[1] + 0.35 * u, (crown[2] + pot[2]) / 2 - 0.2 * u], [pot[0], crown[1] - 0.8 * u, pot[2]], [pot[0], pot[1] + potR * 1.2, pot[2]]], [pipe * 1.25], OXIDE, 18, 14);
    b.add(new THREE.SphereGeometry(pipe * 1.5, 14, 10), CASTING, crown);
    yard.exhaust(flue(b, rng, 'chapeau', 0.1 * u, 0.7 * u, [crown[0], crown[1] + pipe, crown[2]]));
    // Pot à poussière : deux cônes et une virole, au bout d'un bras.
    b.lathe([[0.16 * u, -potR * 2.4], [potR, -potR * 1.05], [potR, potR * 0.85], [pipe * 1.3, potR * 1.7]], riveted(ZINC, plateH * 0.8), pot, [0, 0, 0], 20);
    for (const k of [-1.05, 0.85]) b.cyl(potR * 1.06, potR * 1.06, 0.08 * u, CASTING, [pot[0], pot[1] + potR * k, pot[2]], 'y', 20);
    b.cyl(0.2 * u, 0.13 * u, 0.3 * u, BRASS, [pot[0], pot[1] - potR * 2.5, pot[2]], 'y', 10);
    for (const s of [-0.4, 0.5]) b.beam([pot[0], pot[1] + potR * s, pot[2]], [r * 0.4, y(0.44) + potR * s, zc - r * 0.75], 0.13 * u, CASTING);
    const tall = (1.5 + size * 0.5) * u;
    yard.flues(b, ([
      ['couronne', 0.15 * u, tall, [-r * 0.92, y(0.4), zc - r * 0.75], [-0.05, 0, 0.1]],
      ['ballon', 0.12 * u, tall * 1.25, [-r * 0.55, y(0.4), zc - r * 1.12], [-0.09, 0, 0.06]],
      ['coude', 0.13 * u, tall * 0.8, [-r * 1.2, y(0.4), zc - r * 0.2], [0, 0, 0.14]],
    ] as [Flue, number, number, V3, V3?][]).slice(0, size));
  });
  // Cowpers : quand la machine s'allonge, des tours à dôme lui poussent devant et derrière.
  if (wide) yard.part([0, 9 * u, 0], (b) => {
    const n = forms.filter((f) => f === 'A').length;
    const spots: [number, number, number][] = [[w * 0.2, l * 0.4, 0.9], [-w * 0.26, l * 0.36, 0.7], [w * 0.22, -l * 0.42, 1], [-w * 0.12, -l * 0.44, 0.8]];
    spots.slice(0, 2 + n).forEach(([x, z, k], i) => {
      const cr = Math.min(w * 0.17, l * 0.09) * (i % 2 ? 0.85 : 1);
      const ch = h * k;
      const mat = [LAGGING, ZINC, TAR, CREAM][i % 4];
      b.band(cr, cr, ch, riveted(mat, plateH), [x, hipY + 0.3 * u + ch / 2, z], 'y', 20);
      b.lathe([[cr * 1.06, 0], [cr * 0.98, cr * 0.42], [cr * 0.62, cr * 0.82], [0, cr]], riveted(mat, 0), [x, hipY + 0.3 * u + ch, z], [0, 0, 0], 20);
      for (const s of [0.05, 0.5, 0.96]) b.cyl(cr * 1.05, cr * 1.05, 0.09 * u, CASTING, [x, hipY + 0.3 * u + ch * s, z], 'y', 20);
      b.tube([[x, hipY + 0.3 * u + ch * 0.8, z], [x * 0.7, hipY + 0.3 * u + ch * 0.85, z + (zc - z) * 0.3], [x * 0.4, y(0.36), z + (zc - z) * 0.45], [0, y(0.36), zc + Math.sign(z - zc) * r * 1.2]], [0.16 * u], i % 2 ? BRASS : BURNT, 14, 9);
    });
  });
  yard.part([0, 0, 7 * u], (b) => {
    // Trou de coulée et rigole, face à la route ; la cabane s'accroche au-dessus.
    const z = zc + r * 0.94;
    b.at(placed([r * 0.18, y(0.2), z], [0, 0.1, 0]), () => {
      for (let i = 0; i < 7; i++) {
        const a = ((i + 0.5) / 7 - 0.5) * Math.PI;
        b.box(0.24 * u, 0.2 * u, 0.4 * u, BRICK, [Math.sin(a) * 0.42 * u, Math.cos(a) * 0.42 * u, 0], [0, 0, -a]);
      }
      b.light(0.6 * u, 0.5 * u, 0.05 * u, '#ff4a10', 2.2, [0, 0.05 * u, -0.05 * u]);
      b.box(0.5 * u, 0.1 * u, 1.1 * u, CASTING, [0, -0.3 * u, 0.4 * u], [0.3, 0, 0]);
      b.light(0.2 * u, 0.05 * u, 0.9 * u, '#ff7a22', 2.4, [0, -0.24 * u, 0.4 * u], [0.3, 0, 0]);
    });
    // Cabanes collées à la cuve comme des nids, une de plus à chaque taille.
    const huts: [number, number][] = [[0.5, 0.56], [2.7, 0.62], [-1.1, 0.5], [1.4, 0.7]];
    huts.slice(0, size === 1 ? 1 : size + 1).forEach(([a, s], i) => {
      const out = radius(s) + 0.42 * m;
      const p: V3 = [Math.sin(a) * out, y(s), zc + Math.cos(a) * out];
      for (const x of [-0.4, 0.4]) b.beam([p[0] + Math.cos(a) * x * m + Math.sin(a) * 0.4 * m, p[1], p[2] - Math.sin(a) * x * m + Math.cos(a) * 0.4 * m], [Math.sin(a) * r * 0.8, y(s) - 1.1 * m, zc + Math.cos(a) * r * 0.8], 0.08 * m, IRON);
      shack(b, rng, team, p, 0.95 * m, [0, a, i % 2 ? -0.06 : 0.05]);
    });
    lamp(b, 0.18 * u, [-r * 0.6, y(0.5) + 0.2 * u, zc + r * 1.05]);
    for (let i = 0; i < 3 + size; i++) cable(b, rng, [wobble(rng) * r, y(0.4), zc + r * 0.9], [wobble(rng) * w * 0.4, hipY - 0.4 * u, l * 0.3], 0.4 * u, 0.04 * u);
  });

  // La soufflante : un piston et son volant, accrochés au flanc droit.
  const wheel = 0.72 * u;
  const throwing = wheel * 0.36;
  const axle: V3 = [r * 1.02, y(0.42) + wheel * 0.4, zc - r * 0.55];
  const rod = throwing * 3.1;
  yard.engine(axle, { length: 0.9 * u, r: 0.08 * u, throwing, rod, toward: 0, pins: [0] }, (b) => b.at(placed([0.46 * u, 0, 0]), () => flywheel(b, wheel, 0.18 * u, OXIDE)));
  yard.part([7 * u, 0, 0], (b) => {
    const high = axle[1] + rod + throwing * 1.4;
    for (const s of [-1, 1]) b.beam([axle[0], axle[1] - 0.3 * u, axle[2] + s * 0.4 * u], [axle[0], high, axle[2] + s * 0.24 * u], 0.1 * u, CASTING);
    b.at(placed([axle[0], high, axle[2]]), () => cylinder(b, 0.26 * u, 0.7 * u, CREAM));
    b.box(0.7 * u, 0.2 * u, 1.1 * u, CASTING, [axle[0] - 0.2 * u, axle[1] - 0.28 * u, axle[2]]);
    b.beam([axle[0] - 0.4 * u, axle[1] - 0.3 * u, axle[2]], [0, y(0.4), zc], 0.24 * u, CASTING);
    if (size > 1) b.decal(TAGS[0], r * 0.7, r * 0.7, [r * 0.93, y(0.68), zc + r * 0.1], [0, 1.45, 0.05]);
  });
}

export function* createHull(plan: Plan, team: string, seed: number): Generator<unknown, Hull> {
  const { shapes, stock = plan } = plan;
  const yard = new Yard(seed, {
    gum: shapes.includes('machoires') ? gumAt(stock) : undefined,
    hinge: shapes.includes('soufflet') ? seam(stock) + 0.2 * stock.u : -stock.l * 0.42,
    seam: shapes.includes('soufflet') ? seam(stock) : undefined,
    gap: plan.gap,
    deck: plan.deck,
    deckPlan: { ...stock, shapes },
  });
  const { deck } = plan;
  plan = stock;
  if (plan.base === 'chenilles') chenilles(yard, plan, team);
  else {
    if (plan.base === 'roues') roues(yard, plan, team);
    else pattes(yard, plan, team);
    const [x, y, z] = stock.intake.at;
    const put = () => hopper(yard, { ...stock, intake: { ...stock.intake, at: [x, deck === undefined ? y : deck + 0.5 * stock.u, z] } }, team);
    // La trémie survit au rabotage : elle descend sur le pont.
    if (shapes.includes('foreuse')) yard.late = undefined;
    else if (deck === undefined) put();
    else yard.late = put;
  }
  yield;
  return yield* yard.finish(0.3 * plan.u);
}

/** Remorque : la tranche suivante du même navire, avec ce qu'on a trouvé à mettre dedans. */
export function createTrailer(plan: TrailerPlan, u: number, team: string, seed: number, index: number): Hull {
  const yard = new Yard(seed);
  const { w, h, l } = plan;
  const { rng } = yard;
  const c: Slice = { beam: w * 0.52, depth: h * 0.98, length: l * 0.94, front: l * 0.47, keel: -h * 0.55, open: true };
  const plateH = THREE.MathUtils.clamp(h * 0.24, 0.42, 1.9);
  const cols = 9;
  for (const s of [-1, 1]) yard.part([s * 7 * u, 0, 0], (b) => {
    hullPlating(b, c, s, plateH, [[0, 0.46, MINIUM], [0.46, 0.53, CREAM], [0.53, 1, TAR]], cols);
    b.beam(onHull(c, s, 0, 1), onHull(c, s, 1, 1), 0.12 * u, CASTING, true);
    for (let i = 0; i < 4; i++) porthole(b, 0.13 * u ** 0.8, [s * w * 0.525, c.keel + c.depth * 0.68, c.front - l * (0.14 + i * 0.22)], [0, (s * Math.PI) / 2, 0], (i + index) % 3 === 0);
    b.decal(TAGS[(index + (s > 0 ? 1 : 0)) % 3], h * 0.46, h * 0.46, [s * (w * 0.525 + 0.03), h * 0.02, -l * 0.02], [0, (s * Math.PI) / 2, 0]);
  });
  yard.part([0, 0, -8 * u], (b) => {
    for (const t of [0.01, 0.5, 0.99]) rib(b, c, t, 0.13 * u, CASTING);
    torn(b, rng, c, 0, 0.36 * u, 1, [MINIUM, TAR]);
    torn(b, rng, c, 1, 0.36 * u, -1, [MINIUM, TAR]);
    const level = c.keel + c.depth * 0.42;
    b.box(w * 0.98, 0.08 * u, l * 0.92, riveted(IRON, -0.2 * u), [0, level, 0]);
    b.box(0.24 * u, 0.24 * u, l * 1.02, CASTING, [0, c.keel - 0.04 * u, 0]);
    // Barre d'attelage : une flèche de treillis et ses flexibles.
    truss(b, [0, -h * 0.42, l * 0.46], [0, -h * 0.42, l * 0.5 + plan.drawbar - l * 0.68], 0.4 * u, CASTING, 3);
    for (let i = 0; i < 3; i++) b.tube([[(i - 1) * 0.2 * u, 0, l * 0.46], [(i - 1) * 0.24 * u, -h * 0.6, l * 0.6], [(i - 1) * 0.1 * u, -h * 0.2, l * 0.74]], [0.05 * u], RUBBER, 8, 5);
    for (const s of [-1, 1]) b.at(at([wobble(rng) * w * 0.1, c.keel + c.depth * 0.2, s * l * 0.42], [0, (-s * Math.PI) / 2, 0], 0.26 * u), () => machinery(b, rng, 2.4, (h * 0.34) / (0.26 * u), (w * 0.6) / (0.26 * u)));
  });
  yard.part([0, 8 * u, 0], (b) => {
    const floor = c.keel + c.depth * 0.45;
    if (index % 2) {
      // Une cuve de gaz couchée, plus grosse que la coque.
      const r = Math.min(w * 0.5, h * 0.52);
      b.at(placed([0, floor + r * 0.96, 0], [Math.PI / 2, 0, 0]), () => {
        drum(b, r, l * 0.78, ZINC, OXIDE);
        for (const y of [-0.3, 0, 0.3]) b.band(r * 1.04, r * 1.04, 0.14 * u, IRON, [0, y * l, 0], 'y', 26);
      });
      catwalk(b, 0.9 * u, l * 0.7, u, [0, floor + r * 1.97, 0], [0, 0, 0], [1]);
      yard.exhaust(flue(b, rng, 'coude', 0.13 * u, 0.9 * u, [w * 0.2, floor + r * 1.8, -l * 0.3]));
    } else {
      // Le pont, et une chaudière debout qui dépasse à l'arrière.
      const top = c.keel + c.depth * 0.88;
      b.box(w * 0.98, 0.1 * u, l * 0.9, metal('#57524a', 0.8, 'painted', 0.4 * u), [0, top, 0]);
      const r = Math.min(w * 0.26, l * 0.14);
      b.at(placed([-w * 0.2, top + r * 1.3, -l * 0.14], [0.05, 0, 0.04]), () => drum(b, r, r * 2.6, LAGGING, CASTING, 3));
      yard.exhaust(flue(b, rng, 'ballon', r * 0.24, r * 2, [-w * 0.2, top + r * 2.7, -l * 0.14], [0, 0, 0.04]));
      shack(b, rng, team, [w * 0.2, top + 0.05 * u, -l * 0.14], 0.9 * u, [0, 2.6, 0]);
    }
  });
  return drain(yard.finish(0.3 * u));
}
