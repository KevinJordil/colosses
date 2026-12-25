import * as THREE from 'three';
import { YELLOW } from '../chassis';
import { aim } from '../drives';
import type { Machine } from '../machine';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from '../machinery';
import { DARK, metal, placed, riveted, RUSTY, type Batch, type Mat, type V3 } from '../parts';
import type { Plan } from '../plans';
import { BURNT, CASTING, CREAM, flywheel, hatch, LAGGING, MINIUM, pitchOf, STEEL, TAR, ZINC } from '../relics';
import { drillLength, drillRadius, gumAt, seam, snout } from './kinds';
import { damp, forged, type Rise, type Shape } from './shape';

/** Foreuse au repos, pointe vers le ciel ; mâchoires au repos, déjà entrouvertes. */
const REST = -0.2;
const REST_GAPE = 0.24;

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
  private rate = 0;
  private rams: { sleeve: THREE.Group; rod: THREE.Group; from: THREE.Vector3; to: THREE.Vector3 }[] = [];
  private tilt = REST;
  private dip = 0;
  private t = new THREE.Vector3();

  constructor(plan: Plan, team: string, seed: number) {
    const stock = plan.stock!;
    const { w, l, u } = stock;
    const deck = plan.deck!;
    const r = drillRadius(stock);
    const long = drillLength(stock);
    const [back, bow] = [plan.gap ? seam(stock) + plan.gap / 2 + 0.3 * u : -l * 0.5, plan.l * 0.3];
    const body = bow - back;
    const y = deck + r * 0.86 + 0.2 * u;
    // Elle pivote autour d'un tourillon, un peu en avant du milieu.
    const pivot = back + body * 0.62;
    this.head.position.set(0, y, pivot);
    this.head.rotation.x = REST;
    const [z0, z1] = [back - pivot, bow - pivot];

    const fixed = forged(seed, (b) => {
      for (const s of [-1, 1]) {
        // Le berceau : deux flasques de pont roulant.
        const x = s * (r * 0.98 + 0.2 * u);
        b.cyl(0.6 * u, 0.6 * u, 0.4 * u, CASTING, [x, y, pivot], 'x', 22);
        for (const k of [-1, 1]) b.beam([x, y, pivot], [s * Math.max(w * 0.44, r * 0.7), deck, pivot + k * Math.min(body * 0.26, r)], 0.36 * u, s > 0 ? YELLOW : TAR);
        b.box(0.4 * u, 0.3 * u, body * 0.72, riveted(CASTING, -0.2 * u), [s * Math.max(w * 0.44, r * 0.7), deck + 0.12 * u, pivot]);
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
        hatch(b, r * 0.36, MINIUM);
      });
      // Le collier, avec ses moteurs, dont un qui n'a rien à voir.
      b.at(placed([0, 0, z1], [Math.PI / 2, 0, 0]), () => {
        b.lathe([[r * 0.88, -0.7 * u], [r * 1.06, -0.45 * u], [r * 1.12, 0], [r * 1.12, 0.4 * u], [r * 1, 0.55 * u]], riveted(YELLOW, -p), [0, 0, 0], [0, 0, 0], 36);
        b.lathe([[r * 1.13, 0.05 * u], [r * 1.16, 0.05 * u], [r * 1.16, 0.24 * u], [r * 1.13, 0.24 * u]], metal(team, 0.5), [0, 0, 0], [0, 0, 0], 36);
      });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const q: V3 = [Math.sin(a) * r * 1.02, Math.cos(a) * r * 1.02, z1 - 0.85 * u];
        b.cyl(r * 0.16, r * 0.16, (i === 2 ? 2 : 1.2) * u, [MINIUM, ZINC, CREAM][i % 3], q, 'z', 16);
        b.cyl(r * 0.19, r * 0.19, 0.16 * u, CASTING, [q[0], q[1], q[2] - 0.5 * u], 'z', 16);
      }
      // Tuyaux d'huile couchés sur le dos.
      for (const s of [-1, 1]) b.tube([[s * r * 0.4, r * 0.86, z1 - 0.9 * u], [s * r * 0.5, r * 0.98, z0 + body * 0.6], [s * r * 0.34, r * 1, z0 + body * 0.3], [s * r * 0.5, r * 0.78, z0 + 0.1 * u]], [0.1 * u], s > 0 ? BRASS : RUBBER, 14, 7);
    }, 0.26 * u);
    this.head.add(barrel);

    this.spin = forged(seed + 2, (b) => {
      // Le cône, en anneaux qui rétrécissent, chacun un peu de travers.
      const rings = 7;
      const at = (t: number) => r * (1 - t ** 1.35) + 0.05 * r;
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
    this.spin.position.z = z1 + 0.6 * u;
    // Un volant énorme sur la culasse.
    this.wheel = forged(seed + 5, (b) => b.at(placed([0, 0, 0], [0, Math.PI / 2, 0]), () => flywheel(b, r * 0.7, 0.24 * u, BURNT)));
    this.wheel.position.set(0, 0, z0 - r * 0.42 - 0.2 * u);
    this.head.add(this.spin, this.wheel);
    // Les pièces soudées sur le fût basculent avec lui. Rien ne se soude sur ce qui tourne : le cône et le volant restent nus.
    this.relief.push(barrel, fixed);
    this.loose = [this.spin, this.wheel];
    this.keep.push({ x: 0, z: bow + long * 0.45, r: long * 0.55 });
    this.cab.add(fixed, this.head);
    this.pieces.push({ object: this.head, from: new THREE.Vector3(0, 3 * u, 14 * u) });
    for (const s of [-1, 1]) {
      const reach = r * 0.9 + 0.7 * u;
      const sleeve = forged(seed + 3, (b) => b.cyl(0.24 * u, 0.24 * u, reach, s > 0 ? TAR : CREAM, [0, -reach / 2, 0], 'y', 14));
      const rod = forged(seed + 4, (b) => b.cyl(0.14 * u, 0.14 * u, reach, CHROME, [0, -reach / 2, 0], 'y', 10));
      this.cab.add(sleeve, rod);
      this.rams.push({ sleeve, rod, from: new THREE.Vector3(s * w * 0.42, deck + 0.1 * u, pivot + body * 0.32), to: new THREE.Vector3(s * r * 0.86, -r * 0.1, z1 - 1.2 * u) });
    }
  }

  update(dt: number, who: Machine, rise: Rise) {
    const digging = who.buried;
    this.rate = damp(this.rate, 0.5 + Math.min(1, Math.abs(who.speed) / 5) * 1.4 + (digging ? 9 : 0) + (who.gnawing ? 4 : 0), 3, dt);
    this.spin.rotation.z -= this.rate * dt;
    this.wheel.rotation.z += this.rate * 1.7 * dt;
    // Au repos elle pointe le ciel ; pour plonger, tout pique du nez.
    this.dip = damp(this.dip, who.sinking, 4, dt);
    this.tilt = damp(this.tilt, digging ? 0.3 * who.sinking : REST, 3, dt);
    this.head.rotation.x = this.tilt + Math.sin(who.time * 27) * 0.003 * this.rate;
    rise.pitch += this.dip * 0.42;
    this.head.updateMatrix();
    for (const { sleeve, rod, from, to } of this.rams) {
      this.t.copy(to).applyMatrix4(this.head.matrix);
      aim(sleeve, from, this.t);
      aim(rod, this.t, from);
    }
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
  b.cyl(0.42 * u, 0.42 * u, w * 1.12, CASTING, [0, 0.1 * u, 0], 'x', 20);
}

/** Une rangée de dents dépareillées le long d'un flanc. */
function fringe(b: Batch, x: number, from: number, to: number, u: number, down: boolean, skip: number) {
  const n = Math.max(3, Math.round((to - from) / (0.8 * u)));
  for (let i = 0; i < n; i++) {
    if (i % 6 === skip) continue;
    const tall = (0.62 + ((i * 7) % 4) * 0.17) * u;
    const z = from + ((i + 0.5) / n) * (to - from);
    b.box(0.3 * u, 0.24 * u, 0.44 * u, CASTING, [x, 0, z]);
    b.cyl(down ? 0.21 * u : 0.02 * u, down ? 0.02 * u : 0.21 * u, tall, i % 4 ? TOOTH : RUSTY, [x, (down ? -1 : 1) * tall * 0.5, z], [0, 0.785, 0], 4);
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
  private rams: { sleeve: THREE.Group; rod: THREE.Group; from: THREE.Vector3; to: THREE.Vector3 }[] = [];
  private t = new THREE.Vector3();
  private nod = 0;
  private slack: number;
  private shift: number;
  private lid: THREE.Group;

  constructor(plan: Plan, team: string, seed: number, lid: THREE.Group) {
    const stock = plan.stock!;
    const { w, h, l, u } = stock;
    this.lid = lid;
    this.carrier = lid;
    // Ronde et haute, la caisse à pattes cache sa gueule : elle bâille plus.
    this.slack = stock.base === 'pattes' ? 0.16 : 0;
    const gum = gumAt(stock);
    const shift = (this.shift = (plan.gap ?? 0) / 2);
    const hinge = lid.position.z;
    const nose = l * 0.26;
    const long = l * 0.24 + snout(stock);
    // En bas : le plancher de la gueule, son museau, ses dents.
    const low = forged(seed, (b) => {
      const mid = (hinge + l / 2) / 2;
      b.box(w * 0.98, 0.14 * u, l / 2 - hinge, riveted(metal('#4a2018', 0.8), -0.2 * u), [0, gum - 0.06 * u, mid]);
      b.light(w * 0.5, 0.06 * u, (l / 2 - hinge) * 0.5, '#ff3a0a', 1.5, [0, gum + 0.03 * u, hinge + (l / 2 - hinge) * 0.36]);
      for (let i = 0; i < 5; i++) b.box(w * 0.56, 0.12 * u, 0.12 * u, DARK, [0, gum + 0.06 * u, hinge + (l / 2 - hinge) * (0.14 + i * 0.11)]);
      for (const s of [-1, 1]) {
        b.at(placed([0, gum, 0]), () => fringe(b, s * w * 0.54, hinge + 0.8 * u, nose + 0.3 * u, u, false, s > 0 ? 1 : 4));
        b.cyl(0.7 * u, 0.7 * u, 0.36 * u, CASTING, [s * w * 0.58, gum, hinge], 'x', 24);
        gear(b, 0.86 * u, 0.18 * u, 18, BRASS, [s * (w * 0.58 + 0.3 * u), gum, hinge]);
        b.beam([s * w * 0.58, gum, hinge], [s * w * 0.46, -h * 0.36, hinge + l * 0.2], 0.3 * u, s > 0 ? YELLOW : TAR);
      }
      b.at(placed([0, gum - 0.05 * u, nose], [0, 0, Math.PI]), () => bucket(b, w * 1.06, h * 0.32, long * 0.92, u, MINIUM, team, false));
    }, 0.26 * u);
    low.position.z = shift;
    this.cab.add(low);
    this.relief.push(low);
    // En haut, tout suit la moitié de caisse qui se soulève.
    const top = forged(seed + 1, (b) => {
      const mid = (hinge + l / 2) / 2;
      b.box(w * 0.98, 0.14 * u, l / 2 - hinge, riveted(metal('#4a2018', 0.8), -0.2 * u), [0, gum + 0.12 * u, mid]);
      for (let i = 0; i < 4; i++) b.box(w * 0.7, 0.16 * u, 0.16 * u, CASTING, [0, gum + 0.04 * u, hinge + (l / 2 - hinge) * (0.2 + i * 0.2)]);
      for (const s of [-1, 1]) {
        b.at(placed([0, gum + 0.1 * u, 0]), () => fringe(b, s * w * 0.54, hinge + 1.1 * u, nose + 0.2 * u, u, true, s > 0 ? 3 : 2));
        b.box(0.24 * u, 0.4 * u, l / 2 - hinge, riveted(s > 0 ? YELLOW : MINIUM, -0.2 * u), [s * w * 0.54, gum + 0.3 * u, mid]);
      }
      b.at(placed([0, gum + 0.1 * u, nose]), () => bucket(b, w * 1.16, h * 0.62, long, u, TAR, team, true));
    }, 0.26 * u);
    lid.children[0].add(top);
    this.relief.push(top);
    for (const s of [-1, 1]) {
      const reach = l * 0.3 + 0.6 * u;
      const sleeve = forged(seed + 3, (b) => {
        b.cyl(0.26 * u, 0.26 * u, reach, s > 0 ? ZINC : CREAM, [0, -reach / 2, 0], 'y', 14);
        b.cyl(0.32 * u, 0.32 * u, 0.18 * u, CASTING, [0, -reach, 0], 'y', 14);
      });
      const rod = forged(seed + 4, (b) => b.cyl(0.14 * u, 0.14 * u, reach, CHROME, [0, -reach / 2, 0], 'y', 10));
      this.cab.add(sleeve, rod);
      this.rams.push({ sleeve, rod, from: new THREE.Vector3(s * w * 0.64, gum - 0.5 * u - h * 0.1, hinge + l * 0.12 + shift), to: new THREE.Vector3(s * w * 0.62, 0.5 * u, l * 0.42) });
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
    this.lid.updateMatrix();
    for (const { sleeve, rod, from, to } of this.rams) {
      this.t.copy(to).applyMatrix4(this.lid.matrix);
      this.t.z += this.shift;
      aim(sleeve, from, this.t);
      aim(rod, this.t, from);
    }
  }
}
