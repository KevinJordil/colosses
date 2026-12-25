import * as THREE from 'three';
import type { Machine } from '../machine';
import { MOVING, Relief, VOID } from './relief';

/** Le vide, pour une case où personne ne tient debout. */
const NONE = -1;
/** Au plus : la plus longue machine a quelques milliers de cases. */
const MOST = 20000;
const came = new Int32Array(MOST);
const seen = new Int32Array(MOST);
const queue = new Int32Array(MOST);
let round = 0;
const back = new THREE.Matrix4();
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

interface Ground {
  relief: Relief;
  body: THREE.Object3D;
  /** Ce qui doit rester libre : la trémie, le pied des grappins. */
  keep: readonly { x: number; z: number; r: number }[];
  /** Ce qu'on ne foule pas : trains, tamis, grappins, équipage de décor. */
  skip: () => THREE.Object3D[];
  /** Ce qui pivote : tourelles, vis, moulins. */
  moving: () => THREE.Object3D[];
  /** Les morceaux qui volent encore vers leur place. */
  still: () => THREE.Object3D[];
}

/**
 * Un pont où marcher : le relief d'une caisse, d'une remorque ou d'un wagon, découpé en cases.
 * Les coordonnées sont celles de la caisse au repos ; `place` les remet là où la tôle est vraiment,
 * moitié de soufflet ou mâchoire comprises.
 */
export class Deck {
  readonly nx: number;
  readonly nz: number;
  readonly cell: number;
  /** Plancher par case. */
  private high: Float32Array;
  /** Morceau de pont d'un seul tenant, ou rien. */
  readonly zone: Int16Array;
  /** Ce qui porte la case. */
  private bearer: Uint8Array;
  private bearers: { object: THREE.Object3D; shift: number }[] = [];
  private rough = 0;
  private adrift = new Set<THREE.Object3D>();
  /** Cases praticables de chaque morceau. */
  readonly sizes: number[] = [];
  /** Toutes les cases praticables, pour en tirer une au sort. */
  readonly open: number[] = [];

  /** `step` : la marche la plus haute qu'on monte sans sauter. */
  constructor(private ground: Ground, private step: number, private wanted: number, machine: Machine | null) {
    const { relief } = ground;
    this.cell = relief.grain * 3;
    this.nx = relief.nx / 3;
    this.nz = relief.nz / 3;
    const n = this.nx * this.nz;
    this.high = new Float32Array(n);
    this.zone = new Int16Array(n).fill(NONE);
    this.bearer = new Uint8Array(n);
    this.bear(machine);
    this.survey();
  }

  get body() {
    return this.ground.body;
  }

  private bear(machine: Machine | null) {
    this.bearers.push({ object: this.ground.body, shift: 0 });
    if (!machine) return;
    const { hull } = machine.rig;
    if (hull.halves) this.bearers.push({ object: hull.halves[0], shift: 0 }, { object: hull.halves[1], shift: 0 });
    const nose = [...machine.shapes.values()].find((s) => s.carrier);
    if (nose) this.bearers.push({ object: nose.carrier!, shift: hull.lid && machine.plan.gap ? machine.plan.gap / 2 : 0 });
  }

  /** Milieu d'une case. */
  xOf(i: number) {
    return ((i % this.nx) + 0.5 - this.nx / 2) * this.cell;
  }
  zOf(i: number) {
    return (Math.floor(i / this.nx) + 0.5 - this.nz / 2) * this.cell;
  }
  at(x: number, z: number) {
    const [i, j] = [Math.floor(x / this.cell + this.nx / 2), Math.floor(z / this.cell + this.nz / 2)];
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? NONE : j * this.nx + i;
  }

  /** Relève la tôle, puis repère où l'on tient debout. Un toit encombré rend moins difficile, jusqu'à ce qu'un équipage y tienne. */
  survey() {
    const { relief, body, skip, still, moving } = this.ground;
    for (const o of moving()) this.adrift.add(o);
    relief.read(body, new Set(skip()), new Set(still()), this.adrift, this.bearers);
    for (let ease = 0; ease < 3; ease++) {
      this.chart(ease);
      if (this.open.length >= this.wanted) return;
    }
  }

  /** Vrai si un morceau qu'on croyait fixe s'est mis à bouger : il faut relever de nouveau. */
  stirred() {
    const { relief, body, skip, still } = this.ground;
    return relief.stirred(body, new Set(skip()), new Set(still()), this.adrift, this.bearers);
  }

  /** `ease` de 0 à 2 : de plus en plus bosselé, de plus en plus petit. */
  private chart(ease: number) {
    const { nx, nz, high, zone, cell, step, ground } = this;
    const { relief, keep } = ground;
    const rough = step * [0.4, 0.65, 0.9][ease];
    const least = [6, 4, 2][ease];
    const firmest = [6, 5, 4][ease];
    const margin = [1, 0.75, 0.5][ease];
    this.rough = rough;
    const q = cell / 3;
    zone.fill(NONE);
    this.sizes.length = this.open.length = 0;
    const flat = new Uint8Array(nx * nz);
    for (let i = 0; i < flat.length; i++) {
      const [x, z] = [this.xOf(i), this.zOf(i)];
      const h = relief.point(x, z);
      const by = relief.bearer(x, z);
      high[i] = h;
      this.bearer[i] = by === MOVING ? 0 : by;
      if (h === VOID || by === MOVING) continue;
      // Du solide sous les pieds, et assez de place autour : ces ponts sont pleins de trous et de tuyaux.
      let firm = 0;
      for (const [dx, dz] of AROUND) {
        const o = relief.point(x + dx * q, z + dz * q);
        // Jamais un pied sur chaque moitié d'un soufflet.
        if (Math.abs(o - h) < rough && relief.bearer(x + dx * q, z + dz * q) === by) firm++;
      }
      if (firm >= firmest && !keep.some((k) => Math.hypot(k.x - x, k.z - z) < k.r * margin)) flat[i] = 1;
    }
    for (let start = 0; start < flat.length; start++) {
      if (flat[start] !== 1) continue;
      let [head, tail] = [0, 0];
      queue[tail++] = start;
      flat[start] = 2;
      while (head < tail) {
        const c = queue[head++];
        const [cx, cz] = [c % nx, Math.floor(c / nx)];
        for (let k = 0; k < 4; k++) {
          const [x, z] = [cx + AROUND[k][0], cz + AROUND[k][1]];
          if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
          const o = z * nx + x;
          if (flat[o] !== 1 || Math.abs(high[o] - high[c]) > step) continue;
          flat[o] = 2;
          queue[tail++] = o;
        }
      }
      // Un capuchon de cheminée n'est pas un pont.
      if (tail < least) continue;
      for (let k = 0; k < tail; k++) {
        const c = queue[k];
        zone[c] = this.sizes.length;
        this.open.push(c);
      }
      this.sizes.push(tail);
    }
  }

  /** Hauteur de la tôle sous le pied, ou null dans le vide. */
  floor(x: number, z: number) {
    const h = this.ground.relief.floor(x, z, this.rough);
    const c = this.at(x, z);
    if (c < 0 || this.zone[c] < 0) return h;
    // Il enjambe les trous de sa case.
    return h === null || Math.abs(h - this.high[c]) > this.rough ? this.high[c] : h;
  }
  /** Vrai s'il y a vraiment de la tôle à cette hauteur, juste là. */
  firm(x: number, z: number, y: number, slack: number) {
    return Math.abs(this.ground.relief.point(x, z) - y) < slack;
  }
  height(c: number) {
    return this.high[c];
  }

  /** Du pont au repos vers le monde. */
  place(x: number, y: number, z: number, out: THREE.Vector3) {
    const c = this.at(x, z);
    const b = this.bearers[c < 0 ? 0 : this.bearer[c]];
    return out.set(x, y, z - b.shift).applyMatrix4(b.object.matrixWorld);
  }
  /** Du monde vers le pont, sans tenir compte de ce qui coulisse. */
  local(p: THREE.Vector3, out: THREE.Vector3) {
    return out.copy(p).applyMatrix4(back.copy(this.body.matrixWorld).invert());
  }
  get yaw() {
    const e = this.body.matrixWorld.elements;
    return Math.atan2(e[8], e[10]);
  }

  /** La case praticable la plus proche. `crowd` dit combien une case est déjà prise, en mètres. */
  nearest(x: number, z: number, only = NONE, crowd?: (x: number, z: number) => number) {
    let [best, least] = [NONE, Infinity];
    const { open, zone } = this;
    for (let k = 0; k < open.length; k++) {
      const c = open[k];
      if (only >= 0 && zone[c] !== only) continue;
      const [cx, cz] = [this.xOf(c), this.zOf(c)];
      let d = Math.hypot(cx - x, cz - z);
      if (d >= least) continue;
      if (crowd) d += crowd(cx, cz);
      if (d < least) [best, least] = [c, d];
    }
    return best;
  }

  /** Vrai au bord : à une ou deux cases, dans cette direction, il n'y a plus rien. */
  brink(x: number, z: number, dx: number, dz: number, reach: number) {
    const here = this.floor(x, z) ?? 0;
    for (let d = this.cell; d <= reach; d += this.cell) {
      const h = this.floor(x + dx * d, z + dz * d);
      if (h === null || h < here - this.step * 2.2) return true;
      // Une cheminée ou un mur le retient.
      if (h > here + this.step * 1.4) return false;
    }
    return false;
  }

  /** Chemin à pied d'une case à l'autre, écrit dans `out`. Rend le nombre de cases, 0 s'il n'y en a pas. */
  path(from: number, to: number, out: Int16Array) {
    const { nx, nz, zone, high, step } = this;
    if (from < 0 || to < 0 || from === to || zone[from] !== zone[to] || zone[from] < 0) return 0;
    round++;
    let [head, tail] = [0, 0];
    // On part de l'arrivée : le chemin se lit alors dans le bon sens.
    queue[tail++] = to;
    seen[to] = round;
    came[to] = NONE;
    while (head < tail && seen[from] !== round) {
      const c = queue[head++];
      const [cx, cz] = [c % nx, Math.floor(c / nx)];
      for (let k = 0; k < 8; k++) {
        const [dx, dz] = AROUND[k];
        const [x, z] = [cx + dx, cz + dz];
        if (x < 0 || z < 0 || x >= nx || z >= nz) continue;
        const o = z * nx + x;
        if (seen[o] === round || zone[o] !== zone[to] || Math.abs(high[o] - high[c]) > step) continue;
        // Jamais en travers d'un coin.
        if (k > 3 && (zone[cz * nx + x] !== zone[to] || zone[z * nx + cx] !== zone[to] || Math.abs(high[cz * nx + x] - high[c]) > step || Math.abs(high[z * nx + cx] - high[c]) > step)) continue;
        seen[o] = round;
        came[o] = c;
        queue[tail++] = o;
      }
    }
    if (seen[from] !== round) return 0;
    let n = 0;
    for (let c = came[from]; c !== NONE && n < out.length; c = came[c]) out[n++] = c;
    return n;
  }
}

/** Les ponts d'une machine : la caisse d'abord, puis les remorques, puis les wagons. */
export function decksOf(m: Machine, step: number): Deck[] {
  const { plan } = m;
  const deck = (body: THREE.Object3D, w: number, l: number, grain: number, margin: number, keep: Ground['keep'], pieces: { object: THREE.Object3D }[], machine: Machine | null, skip: () => THREE.Object3D[]) =>
    new Deck({
      relief: new Relief(grain, { x: w / 2 + margin, z: l / 2 + margin }),
      body,
      keep,
      skip,
      moving: () => m.fittings.flatMap((f) => [...f.guns, ...f.turntables, ...f.spinners.map((o) => o.object)]).concat(m.rig.hull.spinners.map((o) => o.object), m.perch.group),
      still: () => [...pieces.map((o) => o.object), ...m.fittings.map((f) => f.group)],
    }, step, machine ? [30, 60, 90][plan.size - 1] : 16, machine);
  // D'une transformation, on ne foule que la tôle fixe : ni les voiles, ni la flèche de la grue.
  const loose = () => {
    const out: THREE.Object3D[] = [];
    for (const s of m.shapes.values()) {
      const holds = (o: THREE.Object3D): boolean => o === s.carrier || s.relief.includes(o) || o.children.some(holds);
      const sort = (o: THREE.Object3D) => {
        if (o === s.carrier || s.relief.includes(o)) return;
        if (holds(o)) o.children.forEach(sort);
        else out.push(o);
      };
      s.cab?.children.forEach(sort);
      if (s.frame) out.push(s.frame);
    }
    return out;
  };
  const grain = 0.1 * plan.u;
  const decks = [
    deck(m.rig.cab, plan.w, plan.l, grain, 1.6 * plan.u, m.clear, m.rig.hull.pieces, m, () => [m.rig.drive.group, m.crew.group, m.sifter.group, ...m.grabbers.map((g) => g.group), ...loose()]),
    ...m.hitched.map((t) => deck(t.rig.cab, t.plan.w, t.plan.l, grain, 1.6 * plan.u, [], t.rig.hull.pieces, null, () => [t.rig.drive.group])),
    ...m.wagons.map((o) => deck(o.body, o.plan.w, o.plan.l, grain, 0.5 * plan.u, [], o.hull.pieces, null, () => [o.drive.group])),
  ];
  return decks;
}
