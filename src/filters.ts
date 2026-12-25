import * as THREE from 'three';
import { YELLOW } from './chassis';
import { aim } from './drives';
import { clod, scrap, Sheets, spread, Swarm } from './flow';
import { BRASS, gear, RUBBER, TOOTH, truss } from './machinery';
import { Batch, DARK, IRON, metal, placed, riveted, RUSTY, type V3 } from './parts';
import type { Plan } from './plans';
import { seeded, wobble } from './random';
import { BURNT, CASTING, MINIUM, pitchOf, STEEL, ZINC } from './relics';
import { ashore } from './shapes/mounts';

const TAU = Math.PI * 2;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const wrap = (v: number) => v - Math.floor(v);

export const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build();
};

/** Ce qui se passe au ras du sable à cet instant. */
export interface Work {
  dt: number;
  time: number;
  speed: number;
  /** Débit de sable, métal mordu, tambour levé : de 0 à 1. */
  pour: number;
  busy: number;
  up: number;
  /** Repère du tambour dans celui de la caisse. */
  axle: THREE.Matrix4;
  /** Caisse à soufflet : recul de la moitié arrière, où est la trémie. 0 sinon. */
  aft: number;
}

/**
 * Ce qui filtre le sable. Même tambour, même largeur, mais chaque base a sa façon :
 * le sable entre, monte, retombe propre ; le métal reste et file au broyeur.
 */
export abstract class Filter {
  /** Dans le repère du tambour, et dans celui de la caisse. */
  readonly onAxle = new THREE.Group();
  readonly onBody = new THREE.Group();
  /** Ce qui est planté près de la trémie : sur une caisse à soufflet, ça recule avec la moitié arrière. */
  protected onAft = new THREE.Group();
  /** Où les bras tiennent le tambour, et d'où ils partent sur la caisse (côté +X). */
  hold: V3 = [0, 0, 0];
  root: V3 = [0, 0, 0];
  /** Levée du tambour quand une épave entre. */
  high: number;
  /** Ce qui reste libre entre deux gros organes du tambour, et jusqu'où vont ceux-ci. */
  free?: [number, number];
  ends?: [number, number];
  protected clods: Swarm;
  protected scraps: Swarm;
  /** Tours du rouleau, et avance du reste. */
  protected spun = 0;
  protected run = 0;

  /** Tour du rouleau, pour ce qui est soudé dessus. */
  get turned() {
    return this.spun;
  }

  constructor(protected plan: Plan, protected r: number, wide: number, lumps: number, bits: number) {
    this.high = r * 1.6;
    const reach = wide / 2 + plan.l + plan.h;
    this.clods = new Swarm(clod(), lumps, reach);
    this.scraps = new Swarm(scrap(), bits, reach);
    this.onBody.add(this.clods.mesh, this.scraps.mesh, this.onAft);
  }

  /** Point où le métal quitte le filtre, et point où retombe le sable : repère de la caisse. */
  abstract exit(axle: THREE.Matrix4, out: THREE.Vector3): THREE.Vector3;
  abstract spill(axle: THREE.Matrix4, out: THREE.Vector3): THREE.Vector3;

  /** Ce que le filtre balaie le long de la caisse, objet par objet. */
  sweep(_note: (o: THREE.Object3D) => void) {}

  protected abstract work(w: Work): void;

  update(w: Work) {
    this.onAft.position.z = w.aft;
    this.clods.begin();
    this.scraps.begin();
    this.work(w);
    this.clods.end();
    this.scraps.end();
  }

  /** Part visible du i-ème bout de métal : plus ça mord, plus il y en a. */
  protected some(i: number, of: number, busy: number) {
    return clamp(of * (0.22 + 0.78 * busy) - i, 0, 1);
  }
}

/** Bourrelet de sable poussé devant : il roule vers le tambour. */
function berm(s: Sheets, r: number, wide: number, seed: number) {
  const rng = seeded(seed);
  const n = Math.max(5, Math.round(wide / (r * 0.9)));
  const bumps = Array.from({ length: n + 1 }, (_, i) => (0.6 + rng() * 0.6) * (i === 0 || i === n ? 0.4 : 1));
  const row = (y: number, z: number) => bumps.map((k, i): V3 => [(i / n - 0.5) * wide, (y + 0.75) * r * k - 0.75 * r, z * r * (0.85 + 0.15 * k)]);
  s.add([row(-0.75, 2.25), row(-0.38, 1.85), row(-0.12, 1.45), row(-0.16, 1.05), row(-0.6, 0.7)], [0.1, 0.8, 1.5, 1.7, 1.5], 0, 0.6, [0, 1, 0.45]);
}

/** Vis sans fin : une hélice par moitié, qui ramène tout vers le milieu. */
function auger(b: Batch, r: number, from: number, to: number) {
  const s = Math.sign(to);
  const pitch = r * 1.7;
  const n = Math.max(6, Math.round((Math.abs(to - from) / pitch) * 14));
  const ring = (rho: number) => Array.from({ length: n + 1 }, (_, i): V3 => {
    const a = (i / 14) * TAU;
    return [from + (s * i * pitch) / 14, Math.cos(a) * rho, Math.sin(a) * rho];
  });
  b.shell([ring(r * 0.3), ring(r * 0.98)], metal('#77726a', 0.5, 'bare'), true);
  // Dents rapportées sur le filet, dépareillées.
  for (let i = 0; i < n; i += 2) {
    const a = (i / 14) * TAU;
    b.box(r * 0.1, r * 0.34, r * 0.26, i % 8 ? TOOTH : YELLOW, [from + (s * i * pitch) / 14, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [a + 0.35, 0, 0]);
  }
}

/** La cage : cercles, barreaux, godets au bord, palettes dedans. Le bout de dehors reste ouvert. */
function cage(b: Batch, R: number, L: number, s: number, team: string) {
  const hoop = (x: number, thick: number, mat = RUSTY, sides = 5) => b.add(new THREE.TorusGeometry(R, thick, sides, 28), mat, [x, 0, 0], [0, Math.PI / 2, 0]);
  hoop(s * L * 0.5, R * 0.06, metal(team, 0.8), 7);
  hoop(-s * L * 0.5, R * 0.075, CASTING, 6);
  for (const x of [-0.17, 0.17]) hoop(x * L, R * 0.05, IRON);
  const wires = Math.max(6, Math.round(L / (R * 0.2)));
  for (let i = 1; i < wires; i++) hoop((i / wires - 0.5) * L, R * 0.014, RUSTY, 3);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    b.box(L, R * 0.028, R * 0.05, i % 5 ? RUSTY : STEEL, [0, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98], [a, 0, 0]);
  }
  // Deux tôles rapiécées, là où les barreaux ont lâché.
  for (const [a0, x0, x1, mat] of [[0.4, -0.5, -0.17, ZINC], [3.3, 0.17, 0.5, MINIUM]] as const) {
    b.shell([x0, x1].map((x) => Array.from({ length: 6 }, (_, i): V3 => {
      const a = a0 + i * 0.17;
      return [x * L, Math.cos(a) * R * 1.02, Math.sin(a) * R * 1.02];
    })), riveted(mat, -pitchOf(R)), true);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.571 + 0.3;
    b.box(L * 0.94, R * 0.24, R * 0.045, IRON, [0, Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85], [a, 0, 0]);
  }
  for (const [x, n] of [[s * L * 0.49, 5], [-s * L * 0.49, 6]]) for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    b.beam([x, 0, 0], [x, Math.cos(a) * R, Math.sin(a) * R], R * 0.085, i % 3 ? CASTING : YELLOW);
  }
  b.cyl(R * 0.1, R * 0.1, L * 1.04, STEEL, [0, 0, 0], 'x', 10);
  const w = L * 0.27;
  for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) {
    const mat = (i * 3 + j) % 7 === 0 ? YELLOW : (i + j) % 3 ? CASTING : MINIUM;
    b.at(placed([(j - 1) * L * 0.32, 0, 0], [((i + j / 3) / 8) * TAU, 0, 0]), () => {
      b.box(w, R * 0.24, R * 0.045, mat, [0, R * 1.12, -R * 0.17]);
      b.box(w, R * 0.045, R * 0.38, mat, [0, R * 1.23, 0], [-0.14, 0, 0]);
      for (const q of [-1, 1]) b.box(R * 0.035, R * 0.22, R * 0.32, mat, [q * w * 0.5, R * 1.12, 0]);
      for (const q of [-0.3, 0, 0.3]) b.box(w * 0.13, R * 0.05, R * 0.16, TOOTH, [q * w, R * 1.25, R * 0.22], [-0.1, 0, 0]);
    });
  }
}

/** Crible à secousses, vers -Y, le dessus vers -Z : c'est ainsi que `aim` le pose à plat. */
function sieve(b: Batch, W: number, T: number, u: number) {
  for (const s of [-1, 1]) {
    b.box(0.06 * u, T, 0.3 * u, s < 0 ? MINIUM : CASTING, [s * W * 0.56, -T / 2, -0.04 * u]);
    for (const y of [0.2, 0.75]) b.cyl(0.13 * u, 0.13 * u, 0.1 * u, BRASS, [s * W * 0.62, -T * y, 0], 'x', 10);
  }
  for (let i = 0; i < 6; i++) b.box(0.03 * u, T * 0.98, 0.05 * u, i % 3 ? RUSTY : STEEL, [((i + 0.5) / 6 - 0.5) * W, -T / 2, 0.03 * u]);
  const m = Math.round(T / (0.2 * u));
  for (let i = 0; i <= m; i++) b.box(W * 1.1, 0.03 * u, 0.045 * u, i % 4 ? RUSTY : IRON, [0, (-T * i) / m, 0.06 * u]);
}

/** Le sable d'un crible : un lit qui s'amincit, et des rideaux dessous jusqu'au sol. */
function rain(s: Sheets, from: THREE.Vector3, to: THREE.Vector3, W: number, u: number, ground: number) {
  const on = (t: number, q: number, up: number): V3 => [lerp(from.x, to.x, t) + q * W, lerp(from.y, to.y, t) + up * u, lerp(from.z, to.z, t)];
  s.add([0.02, 0.25, 0.5, 0.75, 1].map((t) => [-0.5, -0.17, 0.17, 0.5].map((q) => on(t, q, 0.12))), [1.7, 1.4, 1, 0.6, 0.15], 0.35, 0.5, [0, 1, 0]);
  [1.15, 1, 0.8, 0.55].forEach((dense, i) => {
    for (const q of [-0.46, 0.02]) s.curtain([0.04, 0.35, 0.65, 0.97].map((t) => on((i + t) / 4, q, -0.08)), ground, dense * (q < 0 ? 1 : 0.85), [-0.12 * u, 0, 0], 0.62);
  });
}

interface Cage {
  spin: THREE.Group;
  at: V3;
  k: number;
}

/** Chenilles : deux grandes cages à godets, une énorme et une petite. Le sable s'en échappe, la vis ramène le métal à la gueule. */
export class Trommels extends Filter {
  private big: number;
  private long: number;
  private cages: Cage[] = [];
  private screw: THREE.Group;
  private sheets: Sheets;
  private belt = new THREE.Group();
  private cleats: THREE.Group;
  private sill: THREE.Vector3;
  private stretch: number;
  private step: number;
  private foot = new THREE.Vector3();
  private limp = new THREE.Vector3();

  constructor(plan: Plan, r: number, wide: number, ahead: number, team: string) {
    super(plan, r, wide, 84, 40);
    const { w, h, l, u, mount } = plan;
    const R = (this.big = r * 1.72);
    const [huge, over] = [1.3, r * 0.75];
    const L = (this.long = Math.min((wide * 0.5 - w * 0.49 + over) / huge, R * 2.4));
    // Levé, il passe au-dessus de la voûte.
    this.high = mount.ride + h * 0.3 + r * 0.6;
    this.hold = [w * 0.47, 0, -r * 0.2];
    this.root = [w * 0.54, -h * 0.36, l * 0.47];

    for (const [s, k] of [[-1, huge], [1, 0.8]]) {
      const at: V3 = [s * (wide / 2 + (k > 1 ? over : 0) - (L * k) / 2), r * (-0.62 + 1.8 * k), r * (k > 1 ? 1.25 : 0.4)];
      const spin = build(83, (b) => cage(b, R, L, s, team));
      spin.scale.setScalar(k);
      spin.position.set(...at);
      this.cages.push({ spin, at, k });
      this.onAxle.add(spin);
    }
    const inner = this.cages.map(({ at, k }) => at[0] - Math.sign(at[0]) * L * k * 0.5);
    // Les chevalets mangent encore un peu de place de chaque côté.
    this.free = [inner[0] + r * 0.4, inner[1] - r * 0.4];
    this.ends = this.cages.map(({ at, k }) => at[0] + Math.sign(at[0]) * (L * k * 0.5 + r * 0.16)) as [number, number];
    this.screw = build(84, (b) => {
      b.cyl(r * 0.3, r * 0.3, wide * 0.98, DARK, [0, 0, 0], 'x', 12);
      for (const x of inner) auger(b, r, Math.sign(x) * r * 0.5, x);
      // Au milieu, des palettes jettent le métal sur le tapis.
      for (let i = 0; i < 4; i++) b.box(r * 0.95, r * 0.75, r * 0.09, i % 2 ? RUSTY : MINIUM, [0, Math.cos(i * 1.571) * r * 0.6, Math.sin(i * 1.571) * r * 0.6], [i * 1.571, 0, 0]);
    });
    this.onAxle.add(this.screw, build(85, (b) => {
      const p = pitchOf(r * 2);
      // L'auge derrière la vis, et la poutre qui tient tout.
      const trough = [2.5, 3, 3.5, 4, 4.6].map((t) => inner.map((x): V3 => [x, Math.cos(t) * r * 1.16, Math.sin(t) * r * 1.16]));
      b.shell(trough, riveted(RUSTY, -p), true);
      b.box(wide * 0.98, r * 0.26, r * 0.3, riveted(CASTING, -p), [0, r * 0.2, -r * 1.62]);
      for (const { at, k } of this.cages) {
        const s = Math.sign(at[0]);
        // Un chevalet de chaque côté de la cage, et son palier.
        for (const [x, mat] of [[at[0] + s * (L * k * 0.5 + r * 0.16), s < 0 ? metal(team, 0.45) : YELLOW], [at[0] - s * (L * k * 0.5 + r * 0.13), YELLOW]] as const) {
          b.beam([x, r * 0.2, -r * 1.62], [x, at[1], at[2]], r * 0.24, mat);
          b.beam([x, at[1], at[2]], [x, -r * 0.25, r * 0.9 * k], r * 0.15, IRON);
          b.cyl(r * 0.3, r * 0.3, r * 0.26, CASTING, [x, at[1], at[2]], 'x', 14);
          b.cyl(r * 0.13, r * 0.13, r * 0.4, BRASS, [x, at[1], at[2]], 'x', 10);
        }
      }
    }));

    this.sheets = new Sheets(r);
    berm(this.sheets, r, wide, 86);
    for (const c of this.cages) this.cascade(c);
    this.onAxle.add(this.sheets.build());

    // Le tapis à barrettes, de la vis à la gueule.
    this.sill = new THREE.Vector3(0, -h * 0.46, l / 2 + 0.3 * u);
    const S = (this.stretch = this.sill.distanceTo(new THREE.Vector3(0, -mount.ride + r * 0.9, ahead - r * 1.05)));
    const W = w * 0.5;
    const n = Math.max(4, Math.round(S / (0.34 * u)));
    this.step = S / n;
    this.belt.add(build(87, (b) => {
      b.box(W * 0.94, S, 0.05 * u, DARK, [0, -S / 2, 0]);
      for (const s of [-1, 1]) {
        b.box(0.07 * u, S * 1.05, 0.26 * u, YELLOW, [s * W * 0.51, -S / 2, 0.04 * u]);
        for (let i = 0; i < 3; i++) b.cyl(0.1 * u, 0.1 * u, 0.12 * u, IRON, [s * W * 0.55, -S * (0.06 + 0.44 * i), 0], 'x', 10);
      }
    }));
    this.cleats = build(88, (b) => {
      for (let i = 0; i < n; i++) b.box(W * 0.9, 0.05 * u, 0.13 * u, i % 3 ? STEEL : RUSTY, [0, -(i + 0.95) * this.step, 0.08 * u]);
    });
    this.belt.add(this.cleats);
    this.onBody.add(this.belt);
  }

  /** Le sable d'une cage : il monte derrière, retombe dedans, et fuit par les barreaux. */
  private cascade({ at: [cx, cy, cz], k }: Cage) {
    const { sheets, r } = this;
    const [R, L] = [this.big * k, this.long * k * 0.92];
    const cols = [-0.5, -0.25, 0, 0.25, 0.5];
    const row = (turn: number, rho: number) => cols.map((x): V3 => [cx + x * L, cy + Math.cos(turn * TAU) * R * rho, cz + Math.sin(turn * TAU) * R * rho]);
    const [high, low] = [row(0.8, 0.88), row(0.42, 0.9)];
    // L'avalanche intérieure, et le lit que la cage remonte.
    sheets.add([0, 0.25, 0.5, 0.75, 1].map((t) => high.map((p, i): V3 => [p[0], lerp(p[1], low[i][1], t) - Math.sin(t * Math.PI) * R * 0.1, lerp(p[2], low[i][2], t)])), [1.5, 1.7, 1.7, 1.6, 1.4], 0, 1.4, [0, 1, 0.3]);
    sheets.add([0.4, 0.5, 0.6, 0.7, 0.8].map((t) => row(t, 0.93)), [1.6, 1.7, 1.6, 1.3, 0.9], 0, 1, [0, 1, -0.5]);
    // Ce que lâchent les palettes, en haut.
    sheets.curtain(row(0.87, 0.86), cy - R * 0.1, 1, [0, 0, R * 0.12]);
    sheets.curtain(row(0.95, 0.86), cy - R * 0.35, 0.8, [0, 0, R * 0.16]);
    // Ce qui fuit derrière, dehors : c'est ce qu'on voit depuis la machine.
    const ground = -r * 0.75;
    // Le bout ouvert déborde, côté caméra.
    const lip = cx + Math.sign(cx) * L * 0.6;
    for (const [k, dense] of [[0, 1.15], [0.08, 0.8]]) sheets.curtain([-0.85, -0.45, -0.05, 0.35, 0.7].map((z): V3 => [lip + Math.sign(cx) * k * R, cy - R * (0.12 + 0.3 * z), cz + z * R]), ground, dense, [Math.sign(cx) * R * 0.14, 0, 0]);
    sheets.curtain(row(0.83, 1.12), ground, 1.05, [0, 0, -R * 0.12]);
    sheets.curtain(row(0.77, 1.2), ground, 0.95, [0, 0, -R * 0.1]);
    sheets.add([[cy - R * 0.62, -1.12], [ground + r * 0.18, -1.42], [ground, -1.9]].map(([y, z]) => cols.map((x): V3 => [cx + x * L * 1.1, y, cz + z * R])), [1.4, 1.5, 0.6], 0, 0.8);
  }

  protected work({ dt, time, speed, pour, busy, up, axle }: Work) {
    const { r, big, long, plan, sill, stretch } = this;
    const { u } = plan;
    const idle = 0.5 / u ** 0.4;
    const turn = ((speed * 0.55) / (big * 1.25) + idle + busy * 0.9) * dt;
    this.run += turn / TAU;
    this.spun += ((speed * 0.8) / r + idle * 2 + busy * 3) * dt;
    this.screw.rotation.x = this.spun;
    this.sheets.update(dt, turn * big, pour);
    this.cages.forEach(({ spin, at: [cx, cy, cz], k }, c) => {
      const run = this.run * (c ? 1.3 : 1);
      spin.rotation.x = run * TAU;
      const [R, L] = [big * k, long * k];
      const s = Math.sign(cx);
      // Godets pleins en montant, vidés passé le haut.
      for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) {
        const a = wrap((i + j / 3) / 8 + run);
        const full = smoothstep(a, 0.42, 0.52) * (1 - smoothstep(a, 0.84, 0.97)) * Math.min(1, pour * 1.6);
        this.clods.put(cx + (j - 1) * L * 0.32, cy + Math.cos(a * TAU) * R * 1.13, cz + Math.sin(a * TAU) * R * 1.13, a * TAU, j, 0, full * R * 0.36, axle);
      }
      const tumble = (swarm: Swarm, i: number, size: number, x: number, rho: number) => {
        const t = spread(i, run * 1.2);
        if (t < 0.5) {
          const a = lerp(0.52, 0.88, t * 2) * TAU;
          swarm.put(cx + x, cy + Math.cos(a) * R * rho, cz + Math.sin(a) * R * rho, a + i, i * 2, 0, size, axle);
          return;
        }
        const q = t * 2 - 1;
        const [a, b] = [0.88 * TAU, 0.46 * TAU];
        swarm.put(cx + x, cy + R * rho * lerp(Math.cos(a), Math.cos(b), q * q), cz + R * rho * lerp(Math.sin(a), Math.sin(b), q), a + i + q * 7, i * 2 + q * 3, q * 4, size, axle);
      };
      for (let i = 0; i < 12; i++) tumble(this.clods, i, R * 0.17 * Math.min(1, pour * 1.5), (wrap(i * 0.37) - 0.5) * L * 0.86, 0.8);
      for (let i = 0; i < 9; i++) tumble(this.scraps, i + 40, R * 0.34 * this.some(i, 9, busy), (0.45 - wrap(i * 0.29 + run * 0.11) * 0.9) * L * s, 0.76);
      // Le métal rejoint le milieu le long de la vis.
      const [out, mid] = [cx - s * L * 0.5, s * r * 0.4];
      for (let i = 0; i < 7; i++) {
        const t = spread(i, (this.spun * 1.7 * r) / TAU / Math.abs(out - mid));
        const a = 4.75 + Math.sin(time * 9 + i * 2) * 0.12;
        this.scraps.put(lerp(out, mid, t), Math.cos(a) * r * 1.05 + r * 0.15, Math.sin(a) * r * 1.02, i + this.spun * 0.4, i * 2, i, r * 0.5 * this.some(i, 7, busy) * Math.min(1, (1 - t) * 8, t * 8), axle);
      }
    });

    // Le tapis suit la vis ; quand une épave entre, il pend sous le seuil.
    this.foot.set(0, r * 0.28, -r * 1.05).applyMatrix4(axle).sub(sill);
    this.limp.set(0, -stretch, 0.1);
    this.foot.lerp(this.limp, up);
    // Il coulisse sur ses rails : le bas reste dans l'auge, que le tambour monte ou descende.
    this.belt.scale.y = Math.max(0.3, this.foot.length() / stretch);
    aim(this.belt, sill, this.foot.add(sill));
    this.belt.updateMatrix();
    const carried = this.run * TAU * big * 0.7;
    this.cleats.position.y = wrap(carried / this.step) * this.step;
    for (let i = 0; i < 8; i++) {
      const t = wrap(i / 8 + carried / stretch);
      this.scraps.put((wrap(i * 0.618) - 0.5) * plan.w * 0.36, -stretch * (1 - t), 0.24 * u, i, i * 2 + time, 1, 0.42 * u ** 0.85 * this.some(i, 8, busy) * (1 - up) * Math.min(1, t * 9), this.belt.matrix);
    }
  }

  exit(axle: THREE.Matrix4, out: THREE.Vector3) {
    if (Math.random() < 0.5) return out.copy(this.sill).setY(this.sill.y + 0.3 * this.plan.u);
    return out.set(wobble(Math.random) * this.plan.w * 0.3, this.r, -this.r * 0.6).applyMatrix4(axle);
  }

  spill(axle: THREE.Matrix4, out: THREE.Vector3) {
    const { at: [x, y, z], k } = this.cages[Math.random() < 0.65 ? 0 : 1];
    const R = this.big * k;
    return out.set(x + wobble(Math.random) * this.long * k * 0.45, y + (Math.random() * 1.2 - 0.5) * R, z - R * 1.2).applyMatrix4(axle);
  }
}

/** Roues : une drague. L'échelle à godets monte le sable le long de la coque, un crible secoué le laisse retomber jusqu'à la trémie. */
export class Dredger extends Filter {
  private reel: THREE.Group;
  private ladder = new THREE.Group();
  /** Le bas de l'échelle : il coulisse dans le haut, pour que la poulie du pied reste dans le tambour. */
  private shank: THREE.Group;
  private tumbler: THREE.Group;
  private buckets: THREE.InstancedMesh;
  private sieve: THREE.Group;
  /** Deuxième crible, qui coulisse sous le premier quand la caisse a un soufflet. */
  private tray: THREE.Group | null = null;
  private front: Sheets;
  private side: Sheets;
  private wet: Sheets;
  private rain: THREE.Mesh;
  private low = new THREE.Vector3();
  private head = new THREE.Vector3();
  private top: THREE.Vector3;
  private from: THREE.Vector3;
  private to: THREE.Vector3;
  private half: number;
  private count: number;
  private foot = new THREE.Vector3();
  /** Le pied de l'échelle, tambour au repos. */
  private rest: THREE.Vector3;
  /** Tours de la chaîne : comptés à part, sa longueur change avec l'échelle. */
  private laps = 0;
  /** Où finit le crible en ce moment. */
  private end = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(plan: Plan, r: number, wide: number, ahead: number, team: string) {
    super(plan, r, wide, 60, 34);
    const { w, h, l, u, mount, intake } = plan;
    this.hold = [wide * 0.47, 0, 0];
    this.root = [Math.min(w * 0.46, wide * 0.44), -h * 0.36, l * 0.42];
    const W = 0.9 * u;
    const g = (this.half = 0.36 * u);
    const x = -(w / 2 + 0.62 * u);
    const top = (this.top = new THREE.Vector3(x, h * 0.5 + 2.1 * u, l * 0.36));
    const foot = new THREE.Vector3(x, -mount.ride + r * 0.62, ahead);
    this.rest = foot;
    const S = top.distanceTo(foot);
    const from = (this.from = new THREE.Vector3(x, top.y - 0.5 * u, top.z - g - 0.35 * u));
    const to = (this.to = new THREE.Vector3(-intake.w * 0.44, intake.at[1] + 0.85 * u, intake.at[2] + intake.w * 0.42));

    // Les pieds vont jusqu'au bordé, ou jusqu'au pont quand la caisse est rasée ; jamais sur le soufflet.
    const rim = Math.min(h * 0.4, plan.deck ?? Infinity);
    const legs = (b: Batch, list: number[], under: number, half: number) => {
      for (const t of list) {
        const p = from.clone().lerp(to, t);
        const root: V3 = [-w * 0.44, rim, ashore(plan, p.z - 0.1 * u, 0.2 * u, half)];
        b.beam(root, [p.x + W * 0.45, p.y - under * u, p.z], 0.1 * u, t > 0.5 ? RUSTY : YELLOW);
        b.beam(root, [p.x - W * 0.45, p.y - (under + 0.02) * u, p.z], 0.07 * u, IRON);
      }
    };

    this.reel = build(91, (b) => {
      b.cyl(r * 0.24, r * 0.24, wide * 0.98, DARK, [0, 0, 0], 'x', 12);
      const n = Math.max(8, Math.round(wide / (r * 0.48)));
      const c = r * 0.62;
      for (let i = 0; i < n; i++) {
        const cx = ((i + 0.5) / n - 0.5) * wide * 0.92;
        // La place de l'échelle reste libre.
        if (Math.abs(cx - x) < W * 0.5 + c * 0.5) continue;
        const mat = i % 5 === 0 ? YELLOW : i % 2 ? CASTING : MINIUM;
        for (const turn of [0, Math.PI]) b.at(placed([cx, 0, 0], [i * 2.4 + turn, 0, 0]), () => {
          b.box(c * 0.22, r * 0.75, r * 0.16, RUSTY, [0, r * 0.42, -r * 0.06]);
          b.box(c, r * 0.4, r * 0.07, mat, [0, r * 0.88, -r * 0.2]);
          b.box(c, r * 0.07, r * 0.46, mat, [0, r * 1.05, 0], [-0.2, 0, 0]);
          for (const q of [-1, 1]) b.box(r * 0.05, r * 0.36, r * 0.4, mat, [q * c * 0.5, r * 0.88, 0]);
          for (const q of [-0.32, 0, 0.32]) b.box(c * 0.14, r * 0.07, r * 0.2, TOOTH, [q * c, r * 1.1, r * 0.28], [-0.15, 0, 0]);
        });
      }
      for (const s of [-1, 1]) gear(b, r * 0.95, 0.1 * u, 16, s < 0 ? BRASS : IRON, [s * wide * 0.49, 0, 0]);
    });
    this.onAxle.add(this.reel, build(92, (b) => {
      for (const s of [-1, 1]) {
        b.box(0.12 * u, r * 0.5, r * 1.2, s > 0 ? metal(team, 0.45) : YELLOW, [s * wide * 0.52, r * 0.1, -r * 0.35], [0.3, 0, 0]);
        b.beam([s * wide * 0.52, 0, 0], [s * wide * 0.5, r * 0.35, -r * 1.5], r * 0.2, CASTING);
      }
      b.box(wide * 1.02, r * 0.2, r * 0.22, riveted(CASTING, -pitchOf(r)), [0, r * 0.35, -r * 1.5]);
    }));

    // L'échelle, dessinée vers -Y depuis son sommet.
    const half = S * 0.66;
    const sections = Math.round(half / (0.62 * u));
    this.ladder.add(build(93, (b) => {
      for (const s of [-1, 1]) {
        truss(b, [s * W * 0.66, 0.1 * u, 0], [s * W * 0.66, -half, 0], 0.26 * u, YELLOW, sections);
        b.cyl(0.24 * u, 0.24 * u, 0.2 * u, CASTING, [s * W * 0.7, 0, 0], 'x', 14);
      }
      for (const t of [0.4, 0.8]) b.cyl(0.09 * u, 0.09 * u, W * 1.3, IRON, [0, -half * t, 0], 'x', 8);
    }));
    this.shank = build(93, (b) => {
      for (const s of [-1, 1]) {
        truss(b, [s * W * 0.66, half, 0], [s * W * 0.66, 0, 0], 0.17 * u, CASTING, sections);
        b.cyl(0.24 * u, 0.24 * u, 0.2 * u, CASTING, [s * W * 0.7, 0, 0], 'x', 14);
      }
      b.cyl(0.09 * u, 0.09 * u, W * 1.3, IRON, [0, S * 0.25, 0], 'x', 8);
    });
    this.ladder.add(this.shank);
    this.tumbler = build(94, (b) => {
      b.cyl(g * 0.8, g * 0.8, W * 0.86, CASTING, [0, 0, 0], 'x', 6);
      gear(b, 0.62 * u, 0.1 * u, 18, BRASS, [-W * 0.92, 0, 0]);
      b.cyl(0.08 * u, 0.08 * u, W * 2, STEEL, [0, 0, 0], 'x', 8);
    });
    this.ladder.add(this.tumbler);
    const loop = 2 * S + TAU * g;
    this.count = Math.round(loop / (0.8 * u));
    const chainlink = loop / this.count;
    const b = new Batch(seeded(95));
    const [deep, tall] = [0.46 * u, 0.42 * u];
    b.box(W, tall, 0.045 * u, MINIUM, [0, 0, deep], [-0.16, 0, 0]);
    b.box(W, 0.045 * u, deep, MINIUM, [0, -tall * 0.5, deep * 0.52]);
    b.box(W, tall * 0.8, 0.04 * u, CASTING, [0, 0, 0.06 * u]);
    for (const s of [-1, 1]) {
      b.box(0.04 * u, tall * 0.94, deep, MINIUM, [s * W * 0.5, 0, deep * 0.52]);
      b.box(0.07 * u, chainlink * 1.25, 0.09 * u, IRON, [s * W * 0.32, 0, 0]);
      b.cyl(0.075 * u, 0.075 * u, 0.12 * u, STEEL, [s * W * 0.32, chainlink * 0.5, 0], 'x', 7);
    }
    for (const q of [-0.36, -0.12, 0.12, 0.36]) b.box(W * 0.1, 0.18 * u, 0.05 * u, TOOTH, [q * W, tall * 0.56, deep + 0.03 * u], [-0.16, 0, 0]);
    this.buckets = new THREE.InstancedMesh(b.geometry(), this.clods.mesh.material, this.count);
    this.buckets.castShadow = this.buckets.receiveShadow = true;
    this.buckets.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -S / 2, 0), S);
    this.ladder.add(this.buckets);

    // Avec un soufflet, la trémie recule : deux cribles qui se glissent l'un sous l'autre, jamais un trou.
    const gap = plan.gap ?? 0;
    const T = gap ? Math.min(from.clone().setZ(from.z + gap * 0.4).distanceTo(to) * 0.55, from.clone().setZ(from.z - gap * 0.33).distanceTo(to)) : from.distanceTo(to);
    this.sieve = build(96, (b) => sieve(b, W, T, u));
    if (gap) this.onBody.add((this.tray = build(96, (b) => sieve(b, W * 0.86, T, u))));
    this.onBody.add(this.ladder, this.sieve, build(97, (b) => {
      // Le chevalement, planté dans le bordé, et les chandelles du crible.
      const rail = (z: number): V3 => [-w * 0.44, rim, ashore(plan, z, 0.2 * u, l)];
      for (const s of [-1, 1]) {
        const head: V3 = [x + s * W * 0.72, top.y, top.z];
        b.beam(rail(top.z + (s < 0 ? 0.9 : 0.1) * u), head, 0.15 * u, s < 0 ? YELLOW : CASTING);
        b.beam(rail(top.z - u), head, 0.11 * u, IRON);
      }
      if (gap) legs(b, [0.1, 0.45 * (T / from.distanceTo(to))], 0.12, l);
      else legs(b, [0.12, 0.55, 0.9], 0.12, -l);
      b.tube([[x + W, top.y, top.z], [x + W * 1.3, top.y - 0.8 * u, top.z - 0.4 * u], [-w * 0.3, rim + 0.05 * h, ashore(plan, top.z - 0.8 * u, 0.2 * u, l)]], [0.045 * u], RUBBER, 10, 5);
    }));
    if (gap) this.onAft.add(build(98, (b) => legs(b, [0.93, 1 - 0.5 * (T / from.distanceTo(to))], 0.3, -l)));

    this.front = new Sheets(r);
    berm(this.front, r, wide, 98);
    this.onAxle.add(this.front.build());
    const s = (this.side = new Sheets(r));
    const cols = [-0.5, -0.17, 0.17, 0.5];
    // Le godet se vide, le lit s'amincit, le reste tombe au travers.
    s.add([[top.y + 0.35 * u, top.z - g - 0.1 * u], [top.y + 0.15 * u, top.z - g - 0.4 * u], [from.y + 0.08 * u, top.z - g - 0.6 * u]].map(([y, z]) => cols.map((q): V3 => [x + q * W * 0.9, y, z])), [1, 1.2, 1.1], 0.8, 0);
    const ground = -mount.ride - r * 0.2;
    const wet = (this.wet = new Sheets(r));
    rain(wet, from, to, W, u, ground);
    // L'échelle fuit tout du long.
    s.curtain([0.12, 0.35, 0.6, 0.85].map((t): V3 => [x, lerp(top.y, foot.y, t) - 0.2 * u, lerp(top.z, foot.z, t) - 0.3 * u]), ground, 0.62);
    this.onBody.add(s.build(), (this.rain = wet.build()));
  }

  protected work({ dt, time, speed, pour, busy, axle, aft }: Work) {
    const { r, plan, ladder, top, from, half: g, count, dummy } = this;
    const to = this.end.copy(this.to).setZ(this.to.z + aft);
    const { u } = plan;
    const idle = 0.5 / u ** 0.4;
    this.spun += ((speed * 0.6) / r + idle * 2 + busy * 2) * dt;
    const moved = (speed * 0.2 + (0.35 + busy * 0.8) * Math.sqrt(u)) * dt;
    this.run += moved;
    this.reel.rotation.x = this.spun;
    this.tumbler.rotation.x = -this.run / g;
    this.front.update(dt, moved * 2.4, pour);
    this.side.update(dt, moved * 2, pour);
    this.wet.update(dt, moved * 2, pour);
    this.rain.scale.z = (to.z - from.z) / (this.to.z - from.z);
    this.rain.position.z = from.z * (1 - this.rain.scale.z);

    this.foot.set(top.x, 0, 0).applyMatrix4(axle);
    aim(ladder, top, this.foot);
    ladder.updateMatrix();
    const S = top.distanceTo(this.foot);
    this.shank.position.y = -S;
    const loop = 2 * S + TAU * g;
    this.laps += moved / loop;
    for (let i = 0; i < count; i++) {
      const s = wrap(i / count + this.laps) * loop;
      let [y, z, a] = [-S + s, g, 0];
      if (s > S * 2 + Math.PI * g) {
        a = Math.PI + (s - S * 2 - Math.PI * g) / g;
        [y, z] = [-S + Math.sin(a) * g, Math.cos(a) * g];
      } else if (s > S + Math.PI * g) [y, z, a] = [S + Math.PI * g - s, -g, Math.PI];
      else if (s > S) {
        a = (s - S) / g;
        [y, z] = [Math.sin(a) * g, Math.cos(a) * g];
      }
      dummy.position.set(0, y, z);
      dummy.rotation.set(-a, 0, 0);
      dummy.updateMatrix();
      this.buckets.setMatrixAt(i, dummy.matrix);
      if (s > S + 2 * g) continue;
      // Pleins à la montée, vides après le tourteau.
      const full = Math.min(1, pour * 1.7) * smoothstep(s, 0, 0.5 * u) * (1 - smoothstep(a, 0.9, 2));
      const [oy, oz] = [y + Math.cos(a) * 0.2 * u + Math.sin(a) * 0.27 * u, z - Math.sin(a) * 0.2 * u + Math.cos(a) * 0.27 * u];
      for (const q of [-0.23, 0.23]) this.clods.put(q * u, oy, oz, i, i * 2 + q, 0, full * 0.52 * u, ladder.matrix);
      if (wrap(i * 0.618) < 0.25 + busy * 0.75) this.scraps.put((wrap(i * 0.37) - 0.5) * 0.5 * u, oy + 0.14 * u, oz, i * 2, i, 0.6, full * 0.55 * u, ladder.matrix);
    }
    this.buckets.instanceMatrix.needsUpdate = true;

    aim(this.sieve, from, to);
    this.sieve.position.y += Math.sin(time * 34) * 0.045 * u;
    this.sieve.position.z += Math.cos(time * 34) * 0.03 * u;
    if (this.tray) {
      this.low.copy(to).setY(to.y - 0.2 * u);
      aim(this.tray, this.low, this.head.copy(from).setY(from.y - 0.2 * u));
      this.tray.position.y += Math.cos(time * 34) * 0.045 * u;
    }
    // La ferraille sautille sur le crible jusqu'à la trémie ; les mottes y fondent.
    const T = from.distanceTo(to);
    for (let i = 0; i < 12; i++) {
      const t = spread(i, (this.run * 0.55) / T);
      const hop = Math.abs(Math.sin(time * 9 + i * 2.1)) * 0.16 * u;
      this.scraps.put(lerp(from.x, to.x, t) + (wrap(i * 0.37) - 0.5) * 0.66 * u, lerp(from.y, to.y, t) + 0.16 * u + hop, lerp(from.z, to.z, t), i + time * 3, i * 2, time * 2 + i, 0.46 * u * this.some(i, 12, busy));
    }
    for (let i = 0; i < 14; i++) {
      const t = spread(i + 30, (this.run * 0.6) / T);
      this.clods.put(lerp(from.x, to.x, t) + (wrap(i * 0.53) - 0.5) * 0.7 * u, lerp(from.y, to.y, t) + 0.14 * u + Math.abs(Math.sin(time * 11 + i)) * 0.07 * u, lerp(from.z, to.z, t), i, i + time, 0, 0.36 * u * (1 - t) * Math.min(1, pour * 1.5));
    }
  }

  sweep(note: (o: THREE.Object3D) => void) {
    const { top, rest, from, to, plan: { u } } = this;
    const box = (a: THREE.Vector3, b: THREE.Vector3, wide: number, thick: number) => {
      const o = build(99, (batch) => batch.box(wide * u, a.distanceTo(b), thick * u, IRON, [0, -a.distanceTo(b) / 2, 0]));
      aim(o, a, b);
      note(o);
    };
    for (const lift of [0, this.high]) box(top, this.foot.copy(rest).setY(rest.y + lift), 1.3, 1.7);
    box(from, to, 1.1, 0.5);
  }

  exit(_axle: THREE.Matrix4, out: THREE.Vector3) {
    return out.copy(this.end).setY(this.end.y + 0.2 * this.plan.u);
  }

  spill(_axle: THREE.Matrix4, out: THREE.Vector3) {
    out.lerpVectors(this.from, this.end, Math.random() ** 1.5);
    return out.setY(lerp(-this.plan.mount.ride, out.y, Math.random() * 0.8));
  }
}

/** Pattes : des roues à palettes jettent le sable sur deux cribles en V ; une benne monte le reste
 * tout en haut, sur un dernier crible : le sable retombe le long du fourneau, le métal finit dedans. */
export class Cribles extends Filter {
  private reel: THREE.Group;
  private tables: THREE.Group[];
  private skip: THREE.Group;
  private sheave: THREE.Group;
  private rope: THREE.Group;
  private sheets: Sheets;
  private path: THREE.Vector3[];
  private lengths: [number, number];
  /** Deuxième volée de la voie : elle s'allonge avec le soufflet. */
  private ramp: THREE.Group;
  private long: number;
  /** Place au repos de ce qui recule avec la trémie. */
  private still: { p: THREE.Vector3; z: number }[];
  private hung: THREE.Vector3;
  private hx: number;
  private sieve: THREE.Group;
  private tall: Sheets;
  private from: THREE.Vector3;
  private to: THREE.Vector3;
  /** Sable encore sur le crible du haut. */
  private heap = 0.4;
  private near: number;
  private far: number;
  /** Bords avant et arrière des cribles. */
  private rim: [number, number];
  private cycle = 0.1;
  private p = new THREE.Vector3();

  constructor(plan: Plan, r: number, wide: number, ahead: number, team: string) {
    super(plan, r, wide, 62, 48);
    const { w, h, l, u, mount, intake, gait } = plan;
    this.hold = [wide * 0.47, 0, 0];
    this.root = [Math.min(w * 0.46, wide * 0.44), -h * 0.36, l * 0.42];
    const hx = (this.hx = -0.1 * w);
    const near = (this.near = 0.62 * u);
    const far = (this.far = wide * 0.49);
    const [z0, z1] = (this.rim = [-0.95 * r, -2.35 * r]);
    const D = z0 - z1;

    this.reel = build(101, (b) => {
      b.cyl(r * 0.18, r * 0.18, wide * 0.98, DARK, [0, 0, 0], 'x', 10);
      const n = Math.max(4, Math.round(wide / (r * 1.6)));
      const pitch = (wide * 0.96) / n;
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * wide * 0.96;
        b.add(new THREE.TorusGeometry(r * 0.86, r * 0.07, 5, 20), i % 4 === 1 ? YELLOW : CASTING, [x, 0, 0], [0, Math.PI / 2, 0]);
        for (let k = 0; k < 3; k++) b.box(r * 0.09, r * 1.7, r * 0.12, RUSTY, [x, 0, 0], [(k * Math.PI) / 3 + i * 0.35, 0, 0]);
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) b.at(placed([((i + 0.5) / n - 0.5) * wide * 0.96, 0, 0], [(k * Math.PI) / 3 + i * 0.35, 0, 0]), () => {
        // Palette courbe, dentée au bout.
        b.box(pitch * 0.94, r * 0.36, r * 0.07, (i + k) % 4 ? RUSTY : MINIUM, [0, r * 0.76, 0]);
        b.box(pitch * 0.94, r * 0.26, r * 0.07, (i + k) % 4 ? CASTING : MINIUM, [0, r * 0.98, r * 0.07], [0.5, 0, 0]);
        for (const q of [-0.36, -0.12, 0.12, 0.36]) b.box(pitch * 0.09, r * 0.22, r * 0.08, TOOTH, [q * pitch, r * 1.14, r * 0.17], [0.7, 0, 0]);
      });
    });

    this.tables = [-1, 1].map((s) => {
      const [a, c] = [hx + s * near, s * far];
      const L = Math.hypot(c - a, this.height(c) - this.height(a));
      const lean = s * Math.atan2(this.height(c) - this.height(a), Math.abs(c - a));
      const table = build(102 + s, (b) => b.at(placed([0, 0, 0], [0, 0, lean]), () => {
        for (const q of [-1, 1]) b.box(L * 1.02, 0.34 * r, 0.09 * r, q < 0 ? (s < 0 ? MINIUM : metal(team, 0.45)) : CASTING, [0, 0.06 * r, q * D * 0.5]);
        b.box(0.09 * r, 0.42 * r, D, CASTING, [(s * L) / 2, 0.08 * r, 0]);
        for (let i = 0; i < 7; i++) b.box(L, 0.05 * r, 0.045 * r, i % 3 ? RUSTY : STEEL, [0, 0, ((i + 0.5) / 7 - 0.5) * D]);
        const m = Math.round(L / (0.34 * r));
        for (let i = 1; i < m; i++) b.box(0.05 * r, 0.06 * r, D, i % 4 ? RUSTY : IRON, [(i / m - 0.5) * L, -0.05 * r, 0]);
        for (const q of [-0.32, 0.3]) b.cyl(0.18 * r, 0.18 * r, D * 1.16, BRASS, [q * L, -0.2 * r, 0], 'z', 10);
      }));
      table.position.set((a + c) / 2, 0, (z0 + z1) / 2);
      return table;
    });

    this.onAxle.add(this.reel, ...this.tables, build(104, (b) => {
      const back = -1.65 * r;
      b.box(wide * 1.02, r * 0.22, r * 0.26, riveted(CASTING, -pitchOf(r)), [0, r * 0.1, back]);
      for (const s of [-1, 1]) {
        b.beam([s * wide * 0.51, 0, 0], [s * wide * 0.5, r * 0.1, back], r * 0.24, s > 0 ? metal(team, 0.45) : YELLOW);
        gear(b, r * 0.5, 0.1 * u, 11, BRASS, [s * wide * 0.52, 0, 0]);
        // Ressorts : le crible danse dessus.
        for (const t of [0.12, 0.5, 0.92]) for (const z of [z0, z1]) {
          const x = lerp(hx + s * near, s * far, t);
          const tall = this.height(x) - r * 0.25;
          b.beam([x, r * 0.1, back], [x, tall * 0.55, z], r * 0.12, t > 0.8 ? YELLOW : IRON);
          for (let k = 0; k < 4; k++) b.add(new THREE.TorusGeometry(r * 0.13, r * 0.035, 4, 9), STEEL, [x, lerp(tall * 0.58, tall, k / 3), z], [Math.PI / 2 + 0.2, 0, 0]);
        }
      }
      // La fosse où la benne se remplit.
      for (const s of [-1, 1]) {
        b.box(0.08 * u, 1.1 * r, 1.5 * r, RUSTY, [hx + s * 0.55 * u, 0.55 * r, back], [0, 0, -s * 0.25]);
        b.box(1.2 * u, 0.9 * r, 0.08 * u, CASTING, [hx, 0.5 * r, back + s * 0.75 * r], [s * 0.2, 0, 0]);
      }
    }));

    // Le chemin de la benne : à pic devant la caisse, puis couché vers le gueulard.
    const hip = gait?.hip[1] ?? -h * 0.4;
    const bowl = intake.w * 0.74;
    const x = -(bowl + 0.85 * u);
    const from = (this.from = new THREE.Vector3(x, intake.at[1] + 1.55 * u, intake.at[2] + bowl * 0.75));
    const to = (this.to = new THREE.Vector3(x + 0.4 * u, intake.at[1] + 0.8 * u, intake.at[2] - bowl * 0.6));
    const [p0, p1, p2] = (this.path = [
      new THREE.Vector3(hx, -mount.ride + r * 1.2, Math.max(l / 2 + 0.75 * u, ahead - 1.7 * r)),
      new THREE.Vector3(lerp(hx, x, 0.35), hip + 0.7 * u, l / 2 + 0.55 * u),
      new THREE.Vector3(x, from.y + 0.55 * u, from.z + 0.6 * u),
    ]);
    this.lengths = [p0.distanceTo(p1), p1.distanceTo(p2)];
    const hung = (this.hung = p2.clone().add(new THREE.Vector3(0, 1.15 * u, -0.1 * u)));
    this.onBody.add(build(105, (b) => {
      const g = 0.4 * u;
      for (const s of [-1, 1]) {
        const side = (p: THREE.Vector3, k = 1): V3 => [p.x + s * g * k, p.y, p.z];
        b.beam(side(p0), side(p1), 0.12 * u, YELLOW);
        b.beam(side(p1), [p1.x * 0.6 + s * g, p1.y + 0.1 * u, ashore(plan, l * 0.34, 0.2 * u, l)], 0.12 * u, CASTING);
        b.cyl(0.16 * u, 0.16 * u, 0.2 * u, STEEL, side(p1), 'x', 10);
      }
      const n = Math.round(p0.distanceTo(p1) / (0.42 * u));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        b.box(g * 2, 0.07 * u, 0.08 * u, i % 3 ? RUSTY : IRON, [lerp(p0.x, p1.x, t), lerp(p0.y, p1.y, t), lerp(p0.z, p1.z, t) - 0.08 * u]);
      }
    }));
    this.onAft.add(build(106, (b) => {
      const rim = (z: number, y = 0.1): V3 => [-bowl * 0.8, intake.at[1] + y * u, z];
      for (const s of [-1, 1]) {
        const side = (p: THREE.Vector3, k = 1): V3 => [p.x + s * 0.4 * u * k, p.y, p.z];
        // Le chevalement et ses jambes de force.
        b.beam(side(p2), side(hung, 0.6), 0.12 * u, YELLOW);
        b.beam(rim(p2.z - (s < 0 ? 0.9 : 0.4) * u), side(hung, 0.6), 0.1 * u, IRON);
        b.cyl(0.16 * u, 0.16 * u, 0.2 * u, STEEL, side(p2), 'x', 10);
        // Les consoles du crible perché.
        const q = from.clone().lerp(to, s < 0 ? 0.2 : 0.85);
        b.beam([-w * 0.36, Math.min(h * 0.12, plan.deck ?? Infinity), ashore(plan, q.z * 0.8, 0.2 * u, q.z)], [q.x - 0.4 * u, q.y - 0.12 * u, q.z], 0.12 * u, YELLOW);
        b.beam(rim(q.z), [q.x + 0.4 * u, q.y - 0.12 * u, q.z], 0.09 * u, RUSTY);
      }
      b.cyl(0.06 * u, 0.06 * u, 0.9 * u, STEEL, [hung.x, hung.y, hung.z], 'x', 8);
    }));
    const D2 = (this.long = p1.distanceTo(p2));
    this.ramp = build(109, (b) => {
      for (const s of [-1, 1]) b.beam([s * 0.4 * u, 0, 0], [s * 0.4 * u, -D2, 0], 0.12 * u, YELLOW);
      const n = Math.round(D2 / (0.42 * u));
      for (let i = 0; i < n; i++) b.box(0.8 * u, 0.08 * u, 0.07 * u, i % 3 ? RUSTY : IRON, [0, (-D2 * (i + 0.5)) / n, -0.08 * u]);
    });
    this.onBody.add(this.ramp);
    const W = 1.15 * u;
    this.sieve = build(110, (b) => sieve(b, W, from.distanceTo(to), u));
    this.tall = new Sheets(r);
    rain(this.tall, from, to, W, u, -mount.ride - r * 0.2);
    this.onBody.add(this.sieve);
    this.onAft.add(this.tall.build());
    this.skip = build(106, (b) => {
      // Ouverte vers le haut de la voie, elle bascule par-dessus le gueulard.
      const [a, t, d] = [0.72 * u, 0.85 * u, 0.62 * u];
      b.box(a, t, 0.06 * u, riveted(MINIUM, -0.12 * u), [0, 0, d]);
      b.box(a, t * 0.85, 0.06 * u, CASTING, [0, -0.06 * u, 0.12 * u]);
      b.box(a, 0.06 * u, d, CASTING, [0, -t / 2, d * 0.56]);
      for (const s of [-1, 1]) {
        b.box(0.06 * u, t * 0.95, d * 0.95, MINIUM, [s * a * 0.5, 0, d * 0.56]);
        for (const y of [-0.3, 0.28]) b.cyl(0.13 * u, 0.13 * u, 0.1 * u, STEEL, [s * 0.42 * u, y * u, 0.06 * u], 'x', 12);
      }
      b.box(a * 1.05, 0.08 * u, 0.1 * u, metal(team, 0.4), [0, t * 0.5, d]);
    });
    this.sheave = build(107, (b) => {
      for (const s of [-1, 1]) {
        b.add(new THREE.TorusGeometry(0.42 * u, 0.055 * u, 6, 22), s < 0 ? BURNT : BRASS, [s * 0.2 * u, 0, 0], [0, Math.PI / 2, 0]);
        for (let i = 0; i < 3; i++) b.box(0.05 * u, 0.82 * u, 0.05 * u, CASTING, [s * 0.2 * u, 0, 0], [i * 1.047, 0, 0]);
      }
    });
    this.sheave.position.copy(hung);
    this.rope = build(108, (b) => b.cyl(0.035 * u, 0.035 * u, 1, RUBBER, [0, -0.5, 0], 'y', 5));
    this.onAft.add(this.sheave);
    this.onBody.add(this.skip, this.rope);
    this.still = [p2, hung, from, to].map((p) => ({ p, z: p.z }));

    const s = (this.sheets = new Sheets(r));
    berm(s, r, wide, 109);
    for (const side of [-1, 1]) {
      const cols = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => lerp(hx + side * near * 1.05, side * far * 0.985, t));
      // Jeté par les palettes…
      s.add([0, 0.25, 0.5, 0.75, 1].map((t) => cols.map((x): V3 => [x, lerp(0.8 * r, this.height(x) + 0.15 * r, t) + Math.sin(Math.PI * Math.min(1, t * 1.1)) * 0.75 * r, lerp(0.35 * r, z1 * 0.72, t)])), [0.35, 0.75, 0.85, 0.75, 0.6], 0.9, 0);
      // … il s'étale sur le crible, et passe au travers sur toute la largeur.
      const depth = [z0, lerp(z0, z1, 0.5), z1];
      s.add([...cols].reverse().map((x) => depth.map((z): V3 => [x, this.height(x) + 0.09 * r, z])), [1.3, 1.25, 1.15, 1, 0.8, 0.6], 0.3, 0.4, [0, 1, 0]);
      for (const [t, dense] of [[0.12, 0.95], [0.5, 0.8], [0.92, 1.1]]) s.curtain(cols.map((x): V3 => [x, this.height(x) - 0.12 * r, lerp(z0, z1, t)]), -0.75 * r, dense, [0, 0, -0.12 * r], 0.7);
    }
    s.add([[-0.35, z1 + 0.5 * r], [-0.5, z1], [-0.7, z1 - 0.9 * r]].map(([y, z]) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((x): V3 => [x * wide * 0.5, y * r, z])), [1.2, 1.3, 0.4], 0, 0.8);
    this.onAxle.add(s.build());
  }

  /** Hauteur des cribles : en V, le creux au-dessus de la fosse. */
  private height(x: number) {
    return this.r * lerp(1.35, 2.75, clamp((Math.abs(x - this.hx) - this.near) / (this.far - this.near), 0, 1));
  }

  /** Place la benne sur sa voie, de 0 à 1 ; rend la pente à cet endroit. */
  private along(t: number, out: THREE.Vector3) {
    const [a, b] = this.lengths;
    const d = t * (a + b);
    const [p0, p1, p2] = this.path;
    if (d < a) out.lerpVectors(p0, p1, d / a);
    else out.lerpVectors(p1, p2, (d - a) / b);
    const { u } = this.plan;
    return lerp(Math.atan2(p1.z - p0.z, p1.y - p0.y), Math.atan2(p2.z - p1.z, p2.y - p1.y), smoothstep(d, a - 0.5 * u, a + 0.5 * u));
  }

  protected work({ dt, time, speed, pour, busy, axle, aft }: Work) {
    // Tout ce qui tient à la trémie recule avec elle ; la voie s'étire entre les deux moitiés.
    for (const s of this.still) s.p.z = s.z + aft;
    const [, p1, p2] = this.path;
    this.lengths[1] = p1.distanceTo(p2);
    aim(this.ramp, p1, p2);
    this.ramp.scale.y = this.lengths[1] / this.long;
    const { r, plan, hx, skip, hung, near, far, rim: [z0, z1] } = this;
    const { u } = plan;
    const idle = 0.5 / u ** 0.4;
    const turn = ((speed * 0.6) / r + idle * 2 + busy * 2) * dt;
    this.spun += turn;
    this.run += (speed * 0.12 + (0.5 + busy * 0.8) * Math.sqrt(u)) * dt;
    this.reel.rotation.x = this.spun;
    this.sheets.update(dt, turn * r * 0.5, pour);
    this.tables.forEach((t, i) => {
      const a = time * 27 + i * Math.PI;
      const s = i ? 1 : -1;
      t.rotation.z = Math.sin(a) * 0.008;
      t.position.y = (this.height(hx + s * near) + this.height(s * far)) / 2 + Math.sin(a) * 0.05 * r;
    });

    for (let i = 0; i < 30; i++) {
      // Mottes jetées par-dessus le rouleau.
      const t = spread(i, this.spun * 0.16);
      const side = i % 2 ? 1 : -1;
      const x = lerp(hx + side * near, side * far * 0.96, wrap(i * 0.37));
      this.clods.put(x, lerp(0.7 * r, this.height(x) + 0.2 * r, t) + Math.sin(Math.PI * t) * 0.8 * r, lerp(0.4 * r, z1 * 0.8, t), i + t * 6, i * 2, t * 3, 0.36 * r * Math.min(1, pour * 1.4) * Math.min(1, t * 6, (1 - t) * 5), axle);
    }
    for (let i = 0; i < 22; i++) {
      // Le métal descend les cribles par petits bonds.
      const side = i % 2 ? 1 : -1;
      const t = spread(i, (this.run * 0.6) / far);
      const x = lerp(side * far * 0.92, hx + side * near * 0.7, t);
      this.scraps.put(x, this.height(x) + (0.2 + 0.35 * Math.abs(Math.sin(time * 9 + i * 2.3))) * r, lerp(z0, z1, 0.15 + 0.7 * wrap(i * 0.53)), i + time * 3, i * 2, time * 2 + i, 0.58 * r * this.some(i, 22, busy) * Math.min(1, t * 8, (1 - t) * 10), axle);
    }

    // La benne : elle se remplit, grimpe, bascule, redescend.
    this.cycle = wrap(this.cycle + (dt * (0.2 + 0.16 * busy + Math.min(0.08, speed * 0.02))) / u ** 0.3);
    const c = this.cycle;
    const t = smoothstep(c, 0.18, 0.56) - smoothstep(c, 0.74, 0.98);
    const tip = smoothstep(c, 0.54, 0.62) - smoothstep(c, 0.7, 0.77);
    skip.rotation.x = this.along(t, skip.position) - tip * 1.9;
    skip.rotation.z = -0.18 * t;
    skip.position.y += tip * 0.3 * u;
    skip.updateMatrix();
    aim(this.rope, hung, skip.position);
    this.rope.scale.y = Math.max(0.01, hung.distanceTo(skip.position));
    this.sheave.rotation.x = (t * (this.lengths[0] + this.lengths[1])) / (0.42 * u);
    const load = smoothstep(c, 0.02, 0.16) * (1 - smoothstep(c, 0.58, 0.64));
    for (let i = 0; i < 6; i++) this.clods.put((wrap(i * 0.618) - 0.5) * 0.55 * u, (0.05 + wrap(i * 0.37) * 0.4) * u, (0.2 + wrap(i * 0.77) * 0.35) * u, i * 2, i, i * 3, load * 0.42 * u, skip.matrix);
    for (let i = 0; i < 5; i++) this.scraps.put((wrap(i * 0.618) - 0.5) * 0.5 * u, (0.15 + wrap(i * 0.37) * 0.35) * u, (0.22 + wrap(i * 0.77) * 0.3) * u, i * 2, i, i * 3, load * 0.5 * u, skip.matrix);
    // Le crible du haut reçoit le tas d'un coup, et le rend peu à peu.
    if (c > 0.58 && c < 0.72) this.heap += (1 - this.heap) * Math.min(1, dt * 6);
    else this.heap += (0.42 - this.heap) * Math.min(1, dt * 0.45);
    this.tall.update(dt, 0.5 * u * dt, Math.min(1, pour * 1.3) * this.heap);
    const { from, to } = this;
    aim(this.sieve, from, to);
    this.sieve.position.y += Math.sin(time * 31) * 0.045 * u;
    this.sieve.position.z += Math.cos(time * 31) * 0.03 * u;
    const since = wrap(c - 0.58);
    for (let i = 0; i < 9; i++) {
      // Le métal sautille jusqu'au bord et bascule dans le gueulard.
      const q = (since - i * 0.022) / 0.42;
      if (q <= 0 || q >= 1) continue;
      const drop = clamp((q - 0.85) / 0.15, 0, 1);
      this.scraps.put(lerp(from.x, to.x, q) + (wrap(i * 0.37) - 0.5) * 0.6 * u + drop * 0.9 * u, lerp(from.y, to.y, q) + (0.16 + 0.18 * Math.abs(Math.sin(time * 9 + i * 2)) - drop * drop * 0.9) * u, lerp(from.z, to.z, q), i + time * 3, i * 2, time * 2 + i, 0.5 * u * Math.min(1, q * 12, (1 - q) * 12));
    }
  }

  exit(_axle: THREE.Matrix4, out: THREE.Vector3) {
    const { u } = this.plan;
    return out.copy(this.to).add(this.p.set(0, 0.2 * u, wobble(Math.random) * 0.3 * u));
  }

  spill(axle: THREE.Matrix4, out: THREE.Vector3) {
    if (Math.random() < 0.5) {
      out.lerpVectors(this.from, this.to, Math.random());
      return out.setY(lerp(-this.plan.mount.ride, out.y, Math.random()));
    }
    const x = this.hx + wobble(Math.random) * (this.far - this.near);
    return out.set(x, lerp(-0.6 * this.r, this.height(x), Math.random() * 0.8), lerp(this.rim[0], this.rim[1], Math.random())).applyMatrix4(axle);
  }
}
