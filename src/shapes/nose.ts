import * as THREE from 'three';
import { YELLOW } from '../chassis';
import { trunnion } from '../fittings';
import type { Machine } from '../machine';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from '../machinery';
import { DARK, metal, placed, riveted, RUSTY, type Batch, type Mat, type V3 } from '../parts';
import type { Plan } from '../plans';
import { seeded, type Rng } from '../random';
import { BURNT, CASTING, CREAM, flywheel, LAGGING, MINIUM, pitchOf, STEEL, TAR, ZINC } from '../relics';
import { Struts } from '../struts';
import { barrel as rest, TILT } from './berths';
import { drillLength, drillRadius, gumAt, seam, snout } from './kinds';
import { damp, forged, type Rise, type Shape } from './shape';

/** Foreuse au repos, pointe vers le ciel ; mâchoires au repos, déjà entrouvertes. */
const REST = TILT;
const REST_GAPE = 0.24;

/** Où sont les deux moteurs autour du fût ; écart des axes et rayon d'un pignon, en part du fût. */
const MOTORS = [-0.62, 0.8];
const GEARS = [1.21, 0.17];

/** La caisse n'est plus qu'un affût ; dessus, une foreuse de tunnel aussi longue que la machine. */
export class Drill implements Shape {
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly keep: Shape['keep'] = [];
  readonly loose: THREE.Object3D[];
  readonly fore = true;
  private head = new THREE.Group();
  readonly carrier = this.head;
  private spin: THREE.Group;
  private wheel: THREE.Group;
  /** Les deux pignons des moteurs, sur la couronne du cône. */
  private pinions: THREE.Group[];
  private rate = 0;
  private struts: Struts;
  private tilt = REST;
  private dip = 0;

  constructor(plan: Plan, team: string, seed: number) {
    const stock = plan.stock!;
    const { w, l, u } = stock;
    const deck = plan.deck!;
    const r = drillRadius(stock);
    const long = drillLength(stock);
    const [back, bow] = [plan.gap ? seam(stock) + plan.gap / 2 + 0.3 * u : -l * 0.5, plan.l * 0.3];
    const body = bow - back;
    // Le tourillon, près du milieu, et sa hauteur : la ville et la batterie s'y fient aussi.
    const { y, z: pivot } = rest(plan);
    this.head.position.set(0, y, pivot);
    this.head.rotation.x = REST;
    const [z0, z1] = [back - pivot, bow - pivot];

    const fixed = forged(seed, (b) => {
      for (const s of [-1, 1]) {
        // Le berceau : deux flasques de pont roulant.
        const x = s * (r * 0.98 + 0.2 * u);
        b.cyl(0.6 * u, 0.6 * u, 0.4 * u, CASTING, [x, y, pivot], 'x', 22);
        for (const k of [-1, 1]) b.beam([x, y, pivot], [s * w * 0.48, deck, pivot + k * Math.min(body * 0.26, r)], 0.36 * u, s > 0 ? YELLOW : TAR);
        b.box(0.4 * u, 0.3 * u, body * 0.72, riveted(CASTING, -0.2 * u), [s * w * 0.48, deck + 0.12 * u, pivot]);
      }
    }, 0.24 * u);

    const barrel = forged(seed + 1, (b) => {
      const p = pitchOf(r);
      // Le fût, en viroles de trois couleurs : morceaux de chaudière, de citerne et de coque.
      const n = Math.max(3, Math.round(body / (r * 0.9)));
      for (let i = 0; i < n; i++) {
        const k = i % 2 ? 0.86 : 0.9;
        b.at(placed([0, 0, z0 + ((i + 0.5) * body) / n], [Math.PI / 2, i * 0.4, 0]), () => {
          b.band(r * k, r * k, (body / n) * 1.03, riveted([MINIUM, LAGGING, CREAM, TAR][(i + 1) % 4], -p), [0, 0, 0], 'y', 32);
          b.lathe([[r * k, -0.12 * u], [r * 0.97, -0.1 * u], [r * 0.97, 0.1 * u], [r * k, 0.12 * u]], CASTING, [0, (body / n) * 0.5, 0], [0, 0, 0], 32);
        });
      }
      b.at(placed([0, 0, z0], [-Math.PI / 2, 0, 0]), () => {
        b.lathe([[r * 0.92, 0], [r * 0.8, r * 0.16], [r * 0.4, r * 0.26], [0, r * 0.28]], riveted(TAR, 0), [0, 0, 0], [0, 0, 0], 30);
        b.cyl(r * 0.36, r * 0.4, 0.2 * u, MINIUM, [0, r * 0.26, 0], 'y', 20);
      });
      // Le collier, avec ses moteurs, dont un qui n'a rien à voir.
      b.at(placed([0, 0, z1], [Math.PI / 2, 0, 0]), () => {
        b.lathe([[r * 0.88, -0.7 * u], [r * 1.06, -0.45 * u], [r * 1.12, 0], [r * 1.12, 0.4 * u], [r * 1, 0.55 * u]], riveted(YELLOW, -p), [0, 0, 0], [0, 0, 0], 36);
        b.lathe([[r * 1.115, 0.05 * u], [r * 1.13, 0.05 * u], [r * 1.13, 0.24 * u], [r * 1.115, 0.24 * u]], metal(team, 0.5), [0, 0, 0], [0, 0, 0], 36);
      });
      // Deux moteurs sur le dos, un gros et un petit : leur arbre passe par-dessus le collier et finit sur la couronne du cône.
      MOTORS.forEach((a, i) => {
        const [sin, cos] = [Math.sin(a), Math.cos(a)];
        const [x, up] = [sin * r * GEARS[0], cos * r * GEARS[0]];
        const long = (i ? 1.1 : 1.9) * u;
        const z = z1 - 0.7 * u - long / 2;
        b.cyl(r * 0.17, r * 0.17, long, i ? ZINC : MINIUM, [x, up, z], 'z', 16);
        for (const k of [-1, 1]) b.cyl(r * 0.2, r * 0.2, 0.12 * u, CASTING, [x, up, z + k * long * 0.42], 'z', 16);
        b.box(r * 0.3, r * 0.24, long * 0.7, CASTING, [sin * r * 1.02, cos * r * 1.02, z], [0, 0, -a]);
        b.cyl(r * 0.035, r * 0.035, 1.5 * u, CHROME, [x, up, z1], 'z', 10);
      });
      // Les tourillons, qui tournent dans les flasques du berceau.
      b.cyl(0.3 * u, 0.3 * u, r * 1.96 + 0.96 * u, STEEL, [0, 0, 0], 'x', 16);
      // L'arbre du cône sort par la culasse, avec un volant au bout.
      b.cyl(0.2 * u, 0.2 * u, r * 0.3 + 0.3 * u, STEEL, [0, 0, z0 - r * 0.32 - 0.1 * u], 'z', 14);
      // Tuyaux d'huile couchés sur le dos.
      for (const s of [-1, 1]) b.tube([[s * r * 0.4, r * 0.86, z1 - 0.9 * u], [s * r * 0.5, r * 0.98, z0 + body * 0.6], [s * r * 0.34, r * 1, z0 + body * 0.3], [s * r * 0.5, r * 0.78, z0 + 0.1 * u]], [0.1 * u], s > 0 ? BRASS : RUBBER, 14, 7);
    }, 0.26 * u);
    this.head.add(barrel);

    this.spin = forged(seed + 2, (b) => {
      // Le cône, en anneaux qui rétrécissent, chacun un peu de travers.
      const rings = 7;
      const at = (t: number) => r * (1 - t ** 1.35) + 0.05 * r;
      // Le noyau : les anneaux sont enfilés dessus. Sans lui, on voyait le jour entre eux.
      b.at(placed([0, 0, 0], [Math.PI / 2, 0, 0]), () => b.lathe([0, 0.2, 0.4, 0.6, 0.8, 1].map((t): [number, number] => [at(t) * 0.88, t * long]), CASTING, [0, 0, 0], [0, 0, 0], 20));
      for (let i = 0; i < rings; i++) {
        const [a, c] = [i / rings, (i + 1) / rings];
        const mat: Mat = [CASTING, BURNT, STEEL, RUSTY][i % 4];
        b.at(placed([0, 0, a * long], [Math.PI / 2, i * 0.7, (i % 2 ? -1 : 1) * 0.03]), () => b.lathe([[at(a) * 0.98, 0.1 * u], [at(a) * 0.93, (long / rings) * 0.5], [at(c) * 0.93, long / rings], [at(c) * 0.98, long / rings]], riveted(mat, i < 3 ? -pitchOf(r) : 0), [0, 0, 0], [0, 0, 0], 26));
      }
      b.cyl(0, r * 0.14, r * 0.5, TOOTH, [0, 0, long + r * 0.16], 'z', 8);
      // Deux vis jumelles : une lame de tôle qui s'enroule, hérissée de dents.
      for (const start of [0, Math.PI]) {
        const n = 44;
        const line = Array.from({ length: n + 1 }, (_, i) => {
          const t = i / n;
          return { t, a: start + t * 2.1 * Math.PI * 2, z: 0.12 * u + t * long * 0.96, r: at(t) };
        });
        const out = 0.34 * r;
        b.shell([0.9, 1].map((k) => line.map(({ a, z, r: q, t }): V3 => {
          const d = k < 1 ? q * 0.9 : q + out * (1 - t * 0.62);
          return [Math.sin(a) * d, Math.cos(a) * d, z + (k < 1 ? 0 : 0.08 * r)];
        })), start ? YELLOW : MINIUM, true);
        line.forEach(({ a, z, r: q, t }, i) => {
          if (i % 2 || i % 13 === 8) return;
          const d = q + out * (1 - t * 0.62);
          b.at(placed([Math.sin(a) * d, Math.cos(a) * d, z + 0.08 * r], [0, 0, -a]), () => b.cyl(0.01 * r, 0.075 * r, 0.24 * r, TOOTH, [0, 0.06 * r, 0.04 * r], [0.5, 0, 0.5], 5));
        });
      }
      b.at(placed([0, 0, -0.02 * u], [0, Math.PI / 2, 0]), () => gear(b, r * 1.02, 0.22 * u, 40, BRASS));
    }, 0.24 * u);
    this.spin.position.z = z1 + 0.74 * u;
    // Un volant énorme sur la culasse.
    this.wheel = forged(seed + 5, (b) => b.at(placed([0, 0, 0], [0, Math.PI / 2, 0]), () => flywheel(b, r * 0.7, 0.24 * u, BURNT)));
    this.wheel.position.set(0, 0, z0 - r * 0.42 - 0.2 * u);
    this.pinions = MOTORS.map((a, i) => {
      const o = forged(seed + 6 + i, (b) => b.at(placed([0, 0, 0], [0, Math.PI / 2, 0]), () => gear(b, r * GEARS[1], 0.22 * u, 7, STEEL)));
      o.position.set(Math.sin(a) * r * GEARS[0], Math.cos(a) * r * GEARS[0], z1 + 0.72 * u);
      return o;
    });
    this.head.add(this.spin, this.wheel, ...this.pinions);
    // Les pièces soudées sur le fût basculent avec lui. Rien ne se soude sur ce qui tourne : le cône et le volant restent nus.
    this.relief.push(barrel, fixed);
    this.loose = [this.spin, this.wheel, ...this.pinions];
    this.keep.push({ x: 0, z: bow + long * 0.45, r: long * 0.55 });
    this.cab.add(fixed, this.head);
    this.pieces.push({ object: this.head, from: new THREE.Vector3(0, 3 * u, 14 * u) });
    // Deux vérins, du bord du pont au flanc du fût.
    this.struts = new Struts(this.cab, seeded(seed + 3), u);
    this.head.updateMatrix();
    for (const s of [-1, 1]) {
      const side = new THREE.Vector3(s * (r * 0.97 + 0.42 * u), -r * 0.12, body * 0.3);
      const foot = new THREE.Vector3(s * w * 0.46, deck, pivot + body * 0.36);
      const at = foot.clone().setY(deck + 0.4 * u);
      const far = side.clone().applyMatrix4(this.head.matrix).distanceTo(at);
      this.struts.ram({ on: null, at, foot }, { on: this.head, at: side, foot: new THREE.Vector3(s * r * 0.88, -r * 0.12, body * 0.3) }, 0.2 * u, far / 1.55, s > 0 ? TAR : CREAM);
    }
  }

  update(dt: number, who: Machine, rise: Rise) {
    const digging = who.buried;
    this.rate = damp(this.rate, 0.5 + Math.min(1, Math.abs(who.speed) / 5) * 1.4 + (digging ? 9 : 0) + (who.gnawing ? 4 : 0), 3, dt);
    this.spin.rotation.z -= this.rate * dt;
    this.wheel.rotation.z = this.spin.rotation.z;
    // Les pignons tournent à l'envers de la couronne, d'autant plus vite qu'ils sont petits.
    for (const p of this.pinions) p.rotation.z += (this.rate * dt) / GEARS[1];
    // Au repos elle pointe le ciel ; pour plonger, tout pique du nez.
    this.dip = damp(this.dip, who.sinking, 4, dt);
    this.tilt = damp(this.tilt, digging ? 0.06 * who.sinking : REST, 3, dt);
    this.head.rotation.x = this.tilt + Math.sin(who.time * 27) * 0.003 * this.rate;
    rise.pitch += this.dip * 0.42;
    this.struts.update();
  }
}

/** Une demi-mâchoire en tôle pliée, comme une benne preneuse, dents vers le bas. Charnière à l'origine, ouverte vers -Y. */
function bucket(b: Batch, w: number, deep: number, long: number, u: number, main: Mat, team: string, upper: boolean) {
  // Profil de la benne : flancs droits, dos à pans coupés, bout relevé.
  const spine: [number, number, number][] = [[0, 0.62, 1], [0.16, 0.95, 1.04], [0.52, 1, 1.02], [0.84, 0.72, 0.9], [1, 0.3, 0.76]];
  const across: [number, number][] = [[-1, 0], [-1, 0.62], [-0.68, 1], [0.68, 1], [1, 0.62], [1, 0]];
  const grid = spine.map(([t, up, wide]) => across.map(([x, y]): V3 => [x * w * 0.5 * wide, y * deep * up, t * long]));
  b.shell(grid.map((row) => [...row].reverse()), riveted(main, 0.62 * u), true, true);
  // Le bout, fermé.
  b.shell([[...grid[4]].reverse(), across.map(([x]): V3 => [-x * w * 0.5 * 0.7, 0, long * 1.02])], riveted(main, -0.16 * u), true, true);
  // Nervures du dos.
  for (const [i, k] of [[1, 1.02], [2, 1.04], [3, 1.02]] as const) {
    const [t, up, wide] = spine[i];
    const ring = across.map(([x, y]): V3 => [x * w * 0.51 * wide, y * deep * up * k, t * long]);
    for (let j = 1; j < ring.length; j++) b.beam(ring[j - 1], ring[j], 0.2 * u, i === 2 ? metal(team, 0.5) : CASTING);
  }
  for (const s of [-1, 1]) {
    for (let i = 1; i < spine.length; i++) b.beam([s * w * 0.5 * spine[i - 1][2], 0, spine[i - 1][0] * long], [s * w * 0.5 * spine[i][2], 0, spine[i][0] * long], 0.24 * u, CASTING);
    b.beam([s * w * 0.3, deep * 0.66, 0], [s * w * 0.34, deep * 1.03, long * 0.52], 0.18 * u, YELLOW);
    // Crocs de flanc : des godets, des socs, une lame de bulldozer.
    const n = 5;
    for (let i = 0; i < n; i++) {
      if (upper && i === 2 && s > 0) continue;
      const t = 0.28 + (i / n) * 0.7;
      const tall = (0.36 + (i % 3) * 0.12) * (0.5 * u + deep * 0.3);
      b.cyl(tall * 0.34, 0.02 * u, tall, i % 4 === 1 ? RUSTY : TOOTH, [s * w * 0.49 * (1.02 - t * 0.2), -tall * 0.42, t * long], [0, 0.785, 0], 4);
    }
  }
  const teeth = 6;
  for (let i = 0; i < teeth; i++) {
    const tall = (i % 5 ? 0.62 : 0.9) * (0.55 * u + deep * 0.34) * (upper ? 1 : 0.8);
    const x = ((i + 0.5) / teeth - 0.5) * w * 0.72 + (upper ? 0 : w * 0.06);
    b.box(w * 0.085, 0.3 * u, 0.42 * u, CASTING, [x, 0.04 * u, long * 0.99]);
    b.cyl(w * 0.05, 0.015 * u, tall, i % 4 ? TOOTH : STEEL, [x, -tall * 0.5, long * 1.01], [-0.14, 0.785, 0], 4);
  }
  b.shell(spine.map(([t, up, wide]) => [-0.94, 0.94].map((x): V3 => [x * w * 0.5 * wide, deep * up * 0.8, t * long * 0.96])), metal('#3a2620', 0.9), true, true);
  b.cyl(0.24 * u, 0.24 * u, w * 1.04, CASTING, [0, 0.1 * u, 0], 'x', 16);
}

/** Une rangée de dents dépareillées le long d'un flanc. Près de la charnière (`hinge`) ça s'ouvre à peine : elles y sont courtes. `thick` : largeur d'un talon. */
function fringe(b: Batch, x: number, from: number, to: number, u: number, down: boolean, skip: number, hinge: number, thick = 0.3 * u) {
  const n = Math.max(3, Math.round((to - from) / (0.8 * u)));
  for (let i = 0; i < n; i++) {
    if (i % 6 === skip) continue;
    const z = from + ((i + 0.5) / n) * (to - from);
    const tall = Math.min((0.62 + ((i * 7) % 4) * 0.17) * u, 0.16 * u + (z - hinge) * 0.19);
    b.box(thick, 0.24 * u, 0.44 * u, CASTING, [x, 0, z]);
    b.cyl(down ? thick * 0.7 : 0.02 * u, down ? 0.02 * u : thick * 0.7, tall, i % 4 ? TOOTH : RUSTY, [x, (down ? -1 : 1) * tall * 0.5, z], [0, 0.785, 0], 4);
  }
}

/** Ce qui fait d'une plaque un plancher d'acier : bords pliés et mordus, membrures dessous, doublantes, tôle de roulement usée. */
function decking(kit: Batch, rng: Rng, w: number, y: number, from: number, to: number, u: number, up: number) {
  const long = to - from;
  for (const s of [-1, 1]) {
    // Le bord plié, en tronçons : là où ça a mordu, il manque ou il rentre.
    const n = Math.max(4, Math.round(long / (0.55 * u)));
    for (let i = 0; i < n; i++) {
      if (rng() < 0.12) continue;
      const bent = (rng() - 0.5) * 0.22;
      kit.box(0.07 * u, (0.26 + rng() * 0.12) * u, (long / n) * (0.9 + rng() * 0.12), riveted(rng() < 0.3 ? RUSTY : MINIUM, -0.1 * u), [s * w * 0.5, y, from + ((i + 0.5) / n) * long], [0, bent * 0.4, s * bent]);
    }
    kit.tube([[s * w * 0.4, y - up * 0.16 * u, from], [s * w * 0.42, y - up * 0.24 * u, from + long * 0.4], [s * w * 0.38, y - up * 0.17 * u, to]], [0.045 * u], RUBBER, 14, 7);
  }
  // Les membrures, du côté qu'on voit quand ça s'ouvre, et deux longerons.
  const ribs = Math.max(3, Math.round(long / (0.7 * u)));
  for (let i = 0; i <= ribs; i++) {
    const z = from + (i / ribs) * long;
    kit.box(w * 0.96, 0.16 * u, 0.05 * u, CASTING, [0, y - up * 0.14 * u, z]);
    kit.box(w * 0.96, 0.04 * u, 0.16 * u, CASTING, [0, y - up * 0.22 * u, z]);
  }
  for (const s of [-1, 1]) kit.box(0.14 * u, 0.24 * u, long, riveted(TAR, -0.12 * u), [s * w * 0.24, y - up * 0.18 * u, (from + to) / 2]);
  // Dessus : des plaques d'usure dépareillées, posées de travers.
  for (let i = 0; i < 9; i++) {
    const [a, b] = [(0.12 + rng() * 0.2) * w, (0.1 + rng() * 0.16) * long];
    const s = i % 2 ? 1 : -1;
    kit.box(a, 0.035 * u, b, riveted([RUSTY, CASTING, MINIUM, BURNT][i % 4], -0.11 * u), [s * w * (0.3 + rng() * 0.08), y + up * (0.08 + (i % 3) * 0.012) * u, from + b / 2 + rng() * (long - b)], [0, (rng() - 0.5) * 0.16, 0]);
  }
}

/** La caisse entière se fend en deux et devient une gueule. Tout ce qui passe devant est avalé d'un coup. */
export class Jaws implements Shape {
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly keep: Shape['keep'] = [];
  readonly carrier: THREE.Object3D;
  readonly fore = true;
  private open = REST_GAPE;
  private rate = 0;
  private struts: Struts;
  private nod = 0;
  private slack: number;
  private lid: THREE.Group;

  constructor(plan: Plan, team: string, seed: number, lid: THREE.Group) {
    const stock = plan.stock!;
    const { w, h, l, u } = stock;
    this.lid = lid;
    this.carrier = lid;
    // Ronde et haute, la caisse à pattes cache sa gueule : elle bâille plus.
    this.slack = stock.base === 'pattes' ? 0.16 : 0;
    const gum = gumAt(stock);
    const shift = (plan.gap ?? 0) / 2;
    const hinge = lid.position.z;
    const nose = l * 0.5 - 0.1 * u;
    // Roues et hanches montent à côté de la caisse : là, tout se plaque contre la tôle.
    const tight = stock.base !== 'chenilles';
    const lip = tight ? { teeth: w * 0.5 + 0.12 * u, thick: 0.2 * u, eye: w * 0.5 + 0.12 * u, r: 0.3 * u } : { teeth: w * 0.5 + 0.3 * u, thick: 0.3 * u, eye: w * 0.54 + 0.3 * u, r: 0.6 * u };
    const long = 0.3 * u + snout(stock);
    // Derrière, contre la charnière, tourne le moteur : planchers et dents commencent plus loin.
    const start = hinge + l * 0.13;
    // Devant, sur les chenilles, un broyeur ferme la gorge : les planchers s'arrêtent avant ses rouleaux.
    const end = l / 2 - (tight ? 0 : 1.35 * u);
    // En bas : le plancher de la gueule, son museau, ses dents.
    const low = forged(seed, (b) => {
      const mid = (start + end) / 2;
      b.box(w * 0.98, 0.14 * u, end - start, riveted(metal('#4a2018', 0.8), -0.2 * u), [0, gum - 0.06 * u, mid]);
      b.light(w * 0.5, 0.06 * u, (l / 2 - start) * 0.5, '#ff3a0a', 1.5, [0, gum + 0.03 * u, start + (l / 2 - start) * 0.36]);
      b.extra((kit) => decking(kit, seeded(seed + 21), w * 0.98, gum - 0.06 * u, start, end, u, 1));
      for (let i = 0; i < 5; i++) b.box(w * 0.56, 0.12 * u, 0.12 * u, DARK, [0, gum + 0.06 * u, start + (l / 2 - start) * (0.14 + i * 0.11)]);
      for (const s of [-1, 1]) {
        b.at(placed([0, gum, 0]), () => fringe(b, s * lip.teeth, start, nose, u, false, s > 0 ? 1 : 4, hinge, lip.thick));
        // L'axe de la charnière, dans son œil.
        b.cyl(lip.r, lip.r, lip.thick, CASTING, [s * lip.eye, gum, hinge], 'x', 24);
        b.ghost(() => b.cyl(lip.r * 0.45, lip.r * 0.45, lip.thick * 1.6, CHROME, [s * lip.eye, gum, hinge], 'x', 16));
        for (const k of [-1, 1]) b.at(placed([s * lip.eye + k * lip.thick * 0.5, gum, hinge], [0, 0, (-k * Math.PI) / 2]), () => b.trim((kit) => trunnion(kit, lip.r * 0.96)));
        b.beam([s * (lip.eye - 0.02 * u), gum, hinge], [s * w * 0.46, tight ? gum - 0.5 * u : -h * 0.36, hinge + l * 0.2], lip.thick, s > 0 ? YELLOW : TAR);
      }
      b.at(placed([0, gum - 0.05 * u, nose], [0, 0, Math.PI]), () => bucket(b, w * (tight ? 0.98 : 1.06), Math.min(h * 0.14, 0.36 * u), long * 0.88, u, MINIUM, team, false));
    }, 0.26 * u);
    low.position.z = shift;
    this.cab.add(low);
    this.relief.push(low);
    // En haut, tout suit la moitié de caisse qui se soulève.
    const top = forged(seed + 1, (b) => {
      const mid = (start + end) / 2;
      b.box(w * 0.86, 0.14 * u, end - start, riveted(metal('#4a2018', 0.8), -0.2 * u), [0, gum + 0.36 * u, mid]);
      b.extra((kit) => decking(kit, seeded(seed + 22), w * 0.86, gum + 0.36 * u, start, end, u, -1));
      for (let i = 0; i < 4; i++) b.box(w * 0.7, 0.16 * u, 0.16 * u, CASTING, [0, gum + 0.28 * u, start + (end - start) * (0.2 + i * 0.2)]);
      for (const s of [-1, 1]) {
        b.at(placed([0, gum + 0.1 * u, 0]), () => fringe(b, s * (w * 0.5 - 0.22 * u), start + 0.4 * u, nose + 0.4 * u, u, true, s > 0 ? 3 : 2, hinge));
        b.box(0.24 * u, 0.4 * u, l / 2 - start, riveted(s > 0 ? YELLOW : MINIUM, -0.2 * u), [s * (w * 0.5 - 0.1 * u), gum + 0.36 * u, (start + l / 2) / 2]);
        // Le longeron rejoint l'œil de la charnière par-dehors.
        b.beam([s * lip.eye, gum, hinge], [s * (w * 0.5 + 0.1 * u), gum + 0.5 * u, start + 0.5 * u], lip.thick * 0.9, s > 0 ? YELLOW : MINIUM);
      }
      b.at(placed([0, gum + 0.1 * u, nose]), () => bucket(b, w * 1.28, h * 0.62, long, u, TAR, team, true));
    }, 0.26 * u);
    lid.children[0].add(top);
    this.relief.push(top);
    // Deux vérins, du flanc du plancher au longeron du haut, à l'extérieur de tout.
    const rig = new THREE.Group();
    rig.position.z = shift;
    this.cab.add(rig);
    this.struts = new Struts(rig, seeded(seed + 3), u);
    const lift = l * 0.16;
    for (const s of [-1, 1]) {
      // À gauche, une roue géante prend toute la place : un seul vérin, plus gros.
      if (stock.base === 'roues' && s < 0) continue;
      const x = s * (w * 0.54 + 0.62 * u);
      const low = tight ? 0 : 0.35 * u + h * 0.12;
      const at = new THREE.Vector3(x, gum - low, hinge + lift * 1.6);
      const to = new THREE.Vector3(x, gum + (tight ? 1.02 * u : 0.42 * u) - lid.position.y, lift * 1.6 + 0.9 * u);
      if (tight) lid.add(forged(seed + 5, (b) => b.box(0.18 * u, 1.1 * u, 0.7 * u, riveted(CASTING, -0.14 * u), [s * (w * 0.5 + 0.02 * u), to.y - 0.36 * u, to.z])));
      const far = (a: number) => Math.hypot(lid.position.y + to.y * Math.cos(a) + to.z * Math.sin(a) - at.y, hinge + to.z * Math.cos(a) - to.y * Math.sin(a) - at.z);
      this.struts.ram({ on: null, at, foot: at.clone().setX(s * w * 0.5) }, { on: lid, at: to, foot: to.clone().setX(s * (w * (tight ? 0.5 : 0.54) + 0.08 * u)) }, (stock.base === 'roues' ? 0.24 : 0.19) * u, Math.max(far(0) / 1.05, far(0.8) / 1.95), s > 0 ? ZINC : CREAM);
    }
  }

  /** Quand une épave arrive, tout s'ouvre ; puis ça claque. */
  update(dt: number, who: Machine, rise: Rise) {
    const chew = 0.05 + Math.abs(Math.sin(who.time * 9)) * 0.14;
    const idle = REST_GAPE + Math.max(0, Math.sin(who.time * 0.9)) ** 6 * 0.14;
    const want = who.gnawing ? chew : who.gaping ? 0.66 : idle + this.slack;
    const k = who.gnawing ? 170 : who.gaping ? 60 : 24;
    this.rate += ((want - this.open) * k - this.rate * Math.sqrt(k) * 1.1) * dt;
    this.open = THREE.MathUtils.clamp(this.open + this.rate * dt, 0, 0.8);
    this.lid.rotation.x = -this.open;
    // La machine se cabre pour mordre.
    this.nod = damp(this.nod, who.gnawing ? chew * 0.2 : who.gaping ? -0.07 : 0, 7, dt);
    rise.pitch += this.nod;
    this.struts.update();
  }
}
