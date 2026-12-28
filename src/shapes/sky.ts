import * as THREE from 'three';
import { YELLOW } from '../chassis';
import { aim } from '../drives';
import type { Machine } from '../machine';
import { BRASS, CHROME, gear, RUBBER, TOOTH, truss } from '../machinery';
import { DARK, IRON, matte, metal, placed, riveted, RUSTY, type Batch, type V3 } from '../parts';
import type { Plan } from '../plans';
import { seeded, wobble, type Rng } from '../random';
import { BURNT, CASTING, catwalk, CREAM, ladder, links, MINIUM, porthole, shack, STEEL, TAR, ZINC } from '../relics';
import { WIND } from '../materials';
import { ashore, stay, type Stand } from './mounts';
import type { Skin } from '../skin';
import { damp, forged, wrap, type Rise, type Shape } from './shape';

const CANVAS = [matte('#b39a72'), matte('#8d7350'), matte('#a4441f'), matte('#c9b48c'), matte('#5e5a4a'), matte('#9a8a6a')].map((m) => ({ ...m, thin: true }));

/**
 * Une voile à lattes, cousue de bâches dépareillées : guindant sur l'axe Y, elle part vers -Z.
 * Le ventre se creuse vers +X ; il suffit de l'aplatir ou de le retourner pour changer de bord.
 */
function sail(b: Batch, rng: Rng, low: number, tall: number, foot: number, head: number, u: number) {
  const [rows, cols] = [6, 6];
  const at = (i: number, j: number): V3 => {
    const [t, s] = [i / rows, j / cols];
    const long = THREE.MathUtils.lerp(foot, head, t ** 1.2) * (i === rows ? 0.9 : 1);
    // Chaque laize se gonfle entre ses deux lattes.
    const belly = Math.sin(Math.PI * Math.min(1, s * 0.86 + 0.08)) * (0.2 + 0.1 * Math.sin(t * 3));
    return [belly * long * 0.8, low + tall * t + s * long * (0.1 + 0.22 * t), -s * long];
  };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j += 2) {
      // Une bâche manque dans un coin : on voit le ciel au travers.
      if (i === 1 && j === 4) continue;
      const mat = CANVAS[Math.floor(rng() * CANVAS.length)];
      const grid = [0, 0.34, 0.68, 1].map((di) => [0, 1, 2].map((dj): V3 => {
        const p = at(i + di, j + dj);
        return [p[0] + Math.sin(di * Math.PI) * 0.05 * foot, p[1], p[2]];
      }));
      b.shell(grid, mat, true);
    }
    // Lattes : un tuyau, un rail, une perche ; jamais droites.
    const line = Array.from({ length: cols + 1 }, (_, j) => at(i, j));
    b.tube(line, [0.05 * u + foot * 0.006], [BURNT, STEEL, RUSTY][i % 3], 10, 6);
  }
  b.tube(Array.from({ length: cols + 1 }, (_, j) => at(rows, j)), [0.1 * u, 0.06 * u], CASTING, 10, 7);
  b.tube([at(0, 0), at(0, 3), at(0, 6)], [0.12 * u], YELLOW, 8, 8);
  // Pièces cousues par-dessus.
  for (let i = 0; i < 4; i++) {
    const p = at(1 + rng() * 4, 1 + rng() * 4);
    b.box(0.02 * u, foot * 0.11, foot * 0.13, matte(i % 2 ? '#38322a' : '#7c2a1a'), [p[0] + 0.03 * u, p[1], p[2]], [wobble(rng) * 0.3, 0, 0]);
  }
}

/** Le même morceau vu dans un miroir. Une échelle négative retournerait ses faces : fondu dans une toile, on le verrait par l'intérieur. */
function mirrored(group: THREE.Group) {
  const twin = group.clone();
  twin.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const geometry: THREE.BufferGeometry = (o.geometry = o.geometry.clone());
    for (const [name, a] of Object.entries(geometry.attributes)) {
      const [array, n] = [a.array, a.itemSize];
      if (name === 'position' || name === 'normal') for (let i = 0; i < array.length; i += n) array[i] = -array[i];
      // Chaque triangle tourne dans l'autre sens.
      for (let i = 0; i < array.length; i += n * 3) for (let j = i + n; j < i + n * 2; j++) [array[j], array[j + n]] = [array[j + n], array[j]];
    }
    geometry.computeBoundingSphere();
  });
  return twin;
}

/** Débattement d'une bôme, de chaque bord : elle s'arrête avant les haubans. */
const SWEEP = 1.05;

/** Mâts plantés de travers et voiles rapiécées : la tempête ne freine plus, elle pousse. */
export class Sails implements Shape {
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly keep: Shape['keep'];
  readonly nest = new THREE.Vector3();
  readonly stands: Stand[] = [];
  private masts: { yard: THREE.Group; cloth: THREE.Group; angle: number; lag: number; belly: number; low: THREE.Vector3; long: number; free: [number, number]; sweep: number }[] = [];
  private heel = 0;

  constructor(plan: Plan, team: string, seed: number) {
    const stock = plan.stock!;
    const { w, h, u, size } = stock;
    const l = plan.l;
    const deck = plan.deck!;
    const tall = h * 1.5 + l * 0.62 + 2.6 * u;
    // La trémie des roues et le gueulard des pattes restent sur le pont : les mâts se plantent à côté, et leurs bômes passent au-dessus.
    const { base: kind } = stock;
    const legs = kind === 'pattes';
    const boomAt = (kind === 'chenilles' ? 1.1 : 1.9) * u;
    const spots = [
      { x: legs ? w * 0.36 : 0, z: l * (legs ? 0.3 : 0.2), k: 1, lean: [0.05, 0, -0.05] as V3 },
      { x: legs ? -w * 0.3 : 0, z: -l * { chenilles: 0.3, roues: 0.48, pattes: 0.42 }[kind], k: 0.72, lean: [-0.13, 0, 0.09] as V3 },
      { x: 0, z: l * 0.44, k: 0.5, lean: [0.42, 0, 0.05] as V3 },
    ].slice(0, size === 1 || legs ? 2 : 3).map((s) => ({ ...s, z: ashore(plan, s.z, 0.75 * u) }));
    this.keep = spots.map(({ x, z }) => ({ x, z, r: 0.4 * u }));
    spots.forEach(({ x, z, k, lean }, n) => {
      const rng = seeded(seed + n * 7);
      const m = tall * k;
      const base = new THREE.Group();
      base.position.set(x, deck - h * 0.3, z);
      base.rotation.set(...lean);
      base.add(forged(seed + n, (b) => {
        // Un mât fait de trois tubes emboîtés : cheminée, pylône, poteau de rue.
        const top = m + h * 0.3;
        const heelAt = h * 0.26;
        b.cyl(0.2 * u * k + 0.1 * u, 0.3 * u * k + 0.1 * u, top * 0.46 - heelAt, riveted(n ? TAR : BURNT, -0.2 * u), [0, (top * 0.46 + heelAt) / 2, 0], 'y', 16);
        truss(b, [0, top * 0.42, 0], [0.02 * top, top * 0.8, 0], 0.4 * u * k + 0.06 * u, n % 2 ? MINIUM : YELLOW, 6);
        b.cyl(0.05 * u, 0.11 * u, top * 0.3, STEEL, [0.025 * top, top * 0.88, 0], [0, 0, -0.06], 10);
        for (const t of [0.44, 0.78]) b.cyl(0.36 * u * k + 0.1 * u, 0.36 * u * k + 0.1 * u, 0.2 * u, CASTING, [0, top * t, 0], 'y', 14);
        b.cyl(0.62 * u, 0.74 * u, 0.4 * u, CASTING, [0, h * 0.34, 0], 'y', 16);
        b.cloth(0.9 * u, 0.7 * u * k + 0.3 * u, metal(team, 0.4), [0.035 * top + 0.4 * u, top * (n ? 1.02 : 0.93), 0]);
        if (!n) b.at(placed([0.015 * top, top * 0.8, 0]), () => {
          // La hune : un fût coupé.
          b.band(0.62 * u, 0.5 * u, 0.7 * u, riveted(ZINC, -0.16 * u), [0, 0.35 * u, 0], 'y', 14);
          b.cyl(0.5 * u, 0.5 * u, 0.08 * u, RUSTY, [0, 0, 0], 'y', 14);
        });
      }, 0.3 * u));
      // Haubans, tirés jusqu'aux bords du pont, toujours sur la moitié de caisse du mât, et devant lui : derrière, la bôme balaie.
      const top = m + h * 0.3;
      const stays = [-1, 1].flatMap((s) => (n === 2 ? [0.05] : legs && !n && s < 0 ? [] : [0.02, 0.12]).map((d) => stay(seed + 90, 0.05 * u, IRON, true, [0.01 * top, top * 0.78, 0], [s * w * 0.5, deck + 0.08 * u, THREE.MathUtils.clamp(ashore(plan, z + d * l, 0.3 * u, z), -l * 0.47, l * 0.49)])));
      this.cab.add(...stays.map((s) => s.line));
      this.stands.push({ object: base, foot: new THREE.Vector3(x, deck, z), stays });
      const [yard, cloth] = [new THREE.Group(), new THREE.Group()];
      // Le guindant court derrière le mât, tenu par des cercles qui tournent autour ; la bôme finit avant le mât suivant.
      const off = 0.36 * u * k + 0.32 * u + 0.025 * top;
      const next = spots[n ? 0 : 1];
      const room = n === 1 ? Infinity : Math.hypot(x - next.x, z - next.z) - (n ? 0.5 : 0.9) * u;
      const foot = Math.max(1.4 * u, Math.min(m * 0.66, l * [0.62, 0.52, 0.34][n] + 1.2 * u, room) - off);
      const [low, high] = [h * 0.34 + boomAt, m * 0.76];
      const canvas = forged(seed + 30 + n, (b) => b.at(placed([0, 0, -off]), () => sail(b, rng, low, high, foot, foot * 0.74, u)));
      // Une toile par bord : on montre celle que le vent creuse.
      cloth.add(canvas, mirrored(canvas));
      yard.add(cloth, forged(seed + 40 + n, (b) => {
        for (const t of [0, 0.34, 0.67, 1]) {
          const y = low + high * t;
          b.add(new THREE.TorusGeometry(off - 0.1 * u, (t ? 0.05 : 0.09) * u, 6, 22), t ? BURNT : CASTING, [0, y, 0], [Math.PI / 2, 0, 0]);
          b.box(0.16 * u, 0.16 * u, 0.24 * u, CASTING, [0, y, -off + 0.02 * u]);
        }
      }));
      base.add(yard);
      this.cab.add(base);
      if (!n) {
        // Le harponneur grimpe tout en haut du grand mât, au-dessus de la toile.
        base.updateMatrix();
        this.nest.set(0.03 * (m + h * 0.3), (m + h * 0.3) * 1.02, 0).applyMatrix4(base.matrix);
      }
      this.pieces.push({ object: yard, from: new THREE.Vector3(0, 9 * u, 0) });
      this.masts.push({ yard, cloth, angle: 0, lag: [1.6, 2.1, 2.6][n] / Math.sqrt(u), belly: 0.4, low: new THREE.Vector3(x, deck + h * 0.04 + boomAt, z), long: foot + off, free: [-SWEEP, SWEEP], sweep: n === 2 ? 0.6 : SWEEP });
    });
  }

  /** Jusqu'où chaque bôme peut battre sans traverser ce qui est soudé sur le pont : elle garde le plus large passage. */
  trim(skin: Skin) {
    for (const m of this.masts) {
      const { x, y, z } = m.low;
      // De combien les pièces dépassent la bôme à cet angle.
      const jam = Array.from({ length: 21 }, (_, i) => {
        const a = (i / 10 - 1) * SWEEP;
        let sum = 0;
        for (let k = 3; k <= 12; k++) for (const d of [-0.12, 0, 0.12]) {
          const s = (k / 12) * m.long;
          sum += Math.max(0, (skin.height('top', x - Math.sin(a + d) * s, z - Math.cos(a + d) * s) ?? -Infinity) - y - s * 0.1);
        }
        return sum;
      });
      const least = Math.min(...jam);
      let [from, to] = [0, -1];
      for (let i = 0, start = 0; i < jam.length; i++) {
        if (jam[i] > least) start = i + 1;
        else if (i - start > to - from) [from, to] = [start, i];
      }
      m.free = [(from / 10 - 1) * SWEEP, (to / 10 - 1) * SWEEP];
    }
  }

  update(dt: number, who: Machine, rise: Rise) {
    // Le vent dans le repère de la machine : 0 dans le dos, π de face.
    const from = wrap(Math.atan2(WIND.x, WIND.y) - who.yaw);
    const force = 0.42 + 0.58 * who.gale;
    this.masts.forEach((m, n) => {
      // La bôme part sous le vent, sans passer devant le mât. Vent arrière, une voile de chaque côté.
      let boom = wrap(from - Math.PI);
      if (Math.abs(from) < 0.5) boom = (n % 2 ? -1 : 1) * SWEEP;
      boom = THREE.MathUtils.clamp(boom, -m.sweep, m.sweep);
      const flap = Math.sin(who.time * (2.1 + n * 0.7)) * 0.05 + Math.sin(who.time * 0.63 + n) * 0.07;
      m.angle = damp(m.angle, THREE.MathUtils.clamp(boom * (Math.abs(from) > 2.5 ? 0.18 : 1) + flap, ...m.free), m.lag, dt);
      m.yard.rotation.y = m.angle;
      // De quel côté le vent creuse la toile.
      const across = Math.sin(from - m.angle);
      const gust = 1 + 0.16 * Math.sin(who.time * 1.3 + n * 2) + 0.05 * Math.sin(who.time * 7 + n);
      m.belly = damp(m.belly, THREE.MathUtils.clamp(across * 1.6, -1, 1) * force * gust * 1.25, 3, dt);
      m.cloth.scale.x = Math.max(0.02, Math.abs(m.belly));
      const [port, starboard] = m.cloth.children;
      port.visible = !(starboard.visible = m.belly < 0);
    });
    this.heel = damp(this.heel, -Math.sin(from) * (0.06 + 0.15 * who.gale), 1.4, dt);
    rise.roll += this.heel + Math.sin(who.time * 0.9) * 0.014;
    rise.pitch += Math.max(0, Math.cos(from)) * 0.05 * who.gale;
  }
}

/** Une grue à tour à la place des cheminées. Elle pêche toute seule ce qui passe à portée. */
export class Crane implements Shape {
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly keep: Shape['keep'];
  readonly nest = new THREE.Vector3();
  /** Longueur de flèche, et hauteur du crochet au repos. */
  readonly jib: number;
  readonly top: number;
  readonly foot = new THREE.Vector3();
  readonly stands: Stand[];
  private tower = new THREE.Group();
  private slew = new THREE.Group();
  private trolley: THREE.Group;
  private hook: THREE.Group;
  private rope: THREE.Group;
  private drum: THREE.Group;
  /** Le pignon qui fait tourner la flèche : il roule autour de la couronne fixe, en haut de la tour. */
  private pinion: THREE.Group;
  private ring: number;
  private yaw = 1.9;
  private out: number;
  /** Vitesse de la flèche, qui fait balancer le crochet. */
  private turned = 0;
  private tip = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private swing = new THREE.Vector2();
  private spin = new THREE.Vector2();
  private u: number;
  /** Ce qu'elle porte, dans le repère de la caisse. */
  load: THREE.Vector3 | null = null;
  /** Depuis combien de temps il y a une proie au bout : le crochet la rejoint, puis ne la quitte plus. */
  private grip = 0;

  constructor(plan: Plan, team: string, seed: number) {
    const stock = plan.stock!;
    const { base, w, h, u } = stock;
    const { l } = plan;
    this.u = u;
    const rng = seeded(seed);
    const [x, side] = [base === 'chenilles' ? w * 0.12 : base === 'roues' ? -w * 0.05 : w * 0.05, 0.62 * u + 0.1 * w];
    const z = ashore(plan, { chenilles: -l * 0.3, roues: l * 0.2, pattes: -l * 0.51 }[base], side * 0.9);
    const deck = plan.deck!;
    const top = (this.top = deck + h * 1.5 + 4.6 * u);
    const jib = (this.jib = plan.l * 0.72 + 4.4 * u);
    const rear = jib * 0.36;
    this.out = jib * 0.6;
    this.foot.set(x, 0, z);
    this.keep = [{ x, z, r: side * 0.8 }];
    this.tower.position.set(x, deck, z);
    this.tower.add(forged(seed, (b) => b.at(placed([-x, -deck, -z]), () => {
      truss(b, [x, deck, z], [x, top, z], side, YELLOW, Math.max(5, Math.round(top / side)));
      ladder(b, top - deck, u, [x, deck, z + side * 0.5]);
      b.box(side * 1.7, 0.3 * u, side * 1.7, riveted(CASTING, -0.2 * u), [x, deck + 0.2 * u, z]);
      b.at(placed([x, top - 0.3 * u, z], [0, 0, Math.PI / 2]), () => gear(b, side * 0.88, 0.16 * u, 28, STEEL));
    }), 0.3 * u));
    // Quatre jambes de force, chacune boulonnée dans le pont.
    const stays = [-1, 1].flatMap((s) => [-1, 1].map((k) => stay(seed + 9, 0.16 * u, k > 0 ? MINIUM : TAR, false, [s * side * 0.5, h * 0.7 + 0.8 * u, k * side * 0.5], [x + s * w * 0.46, deck, THREE.MathUtils.clamp(ashore(plan, z + k * (side * 0.7 + 0.8 * u), 0.25 * u, z), -l * 0.48, l * 0.48)])));
    this.stands = [{ object: this.tower, foot: new THREE.Vector3(x, deck, z), stays }];
    this.cab.add(this.tower, ...stays.map((s) => s.line));
    this.slew.position.set(0, top - deck, 0);
    this.tower.add(this.slew);
    // Le siège tient sur la pointe du portique : la flèche tourne dessous.
    this.nest.set(x, top + 2.25 * u + jib * 0.13, z);
    this.slew.add(forged(seed + 1, (b) => {
      b.cyl(side * 0.82, side * 0.82, 0.34 * u, CASTING, [0, 0, 0], 'y', 24);
      b.cyl(side * 0.7, side * 0.7, 0.4 * u, BRASS, [0, 0.2 * u, 0], 'y', 24);
      const y = 0.75 * u;
      // Deux morceaux de grues différentes, mais le bas file droit : le chariot roule dessus.
      truss(b, [0, y, side * 0.3], [0, y, jib * 0.55], 0.62 * u, YELLOW, 7);
      truss(b, [0, y - 0.03 * u, jib * 0.55], [0, y - 0.03 * u, jib], 0.56 * u, MINIUM, 6);
      // Le câble du treuil court dans la flèche jusqu'à la poulie du bout.
      b.tube([[0.14 * u, 1.13 * u, -rear * 0.45], [0.14 * u, y + 0.08 * u, 0.8 * u], [0.14 * u, y + 0.06 * u, jib * 0.97]], [0.03 * u], IRON, 6, 5);
      b.cyl(0.2 * u, 0.2 * u, 0.14 * u, BRASS, [0.14 * u, y - 0.12 * u, jib * 0.97], 'x', 14);
      // Les flasques du treuil, et le moteur qui oriente la flèche.
      for (const s of [-1, 1]) b.box(0.08 * u, 0.62 * u, 0.4 * u, CASTING, [s * 0.56 * u, 1.3 * u, -rear * 0.45]);
      b.cyl(0.1 * u, 0.1 * u, 1.3 * u, CHROME, [0, 1.55 * u, -rear * 0.45], 'x', 10);
      b.cyl(0.24 * u, 0.24 * u, 0.6 * u, RUSTY, [-side * 0.88 - 0.24 * u, 0.36 * u, 0], 'y', 14);
      b.box(side * 0.5 + 0.3 * u, 0.14 * u, 0.44 * u, CASTING, [-side * 0.72 - 0.1 * u, 0.02 * u, 0]);
      truss(b, [0, y, -side * 0.3], [0, y, -rear], 0.62 * u, TAR, 5);
      const peak: V3 = [0, y + 1.5 * u + jib * 0.13, 0];
      for (const s of [-1, 1]) b.beam([s * 0.3 * u, y, 0], peak, 0.17 * u, YELLOW);
      b.beam([0, y, 0.5 * u], peak, 0.14 * u, CASTING);
      for (const t of [0.45, 0.92]) b.beam(peak, [0, y + 0.2 * u, jib * t], 0.05 * u, IRON, true);
      b.beam(peak, [0, y + 0.2 * u, -rear * 0.9], 0.07 * u, IRON, true);
      // Contrepoids : un moteur, un bloc de béton, un coffre.
      b.box(1.1 * u, 1.3 * u + rear * 0.08, 0.7 * u, matte('#6d6253'), [0, y - 0.7 * u, -rear * 0.96], [0, 0, 0.05]);
      b.box(0.95 * u, 1.05 * u, 0.6 * u, riveted(TAR, -0.18 * u), [0.05 * u, y - 0.62 * u, -rear * 0.96 + 0.78 * u], [0.04, 0, -0.06]);
      b.box(0.7 * u, 0.8 * u, 0.5 * u, RUSTY, [-0.06 * u, y - 0.5 * u, -rear * 0.96 + 1.4 * u]);
      shack(b, rng, team, [0.72 * u, 0.24 * u, 0.5 * u], 0.95 * u ** 0.8);
      catwalk(b, 0.5 * u, rear * 0.7, u, [-0.5 * u, y + 0.3 * u, -rear * 0.5], [0, 0, 0], [-1]);
      porthole(b, 0.16 * u, [0, y - 0.6 * u, -rear * 0.96 - 0.4 * u], [0, Math.PI, 0], true);
    }, 0.3 * u));
    this.drum = forged(seed + 2, (b) => {
      b.cyl(0.42 * u, 0.42 * u, 0.8 * u, RUBBER, [0, 0, 0], 'x', 16);
      for (const s of [-1, 1]) b.cyl(0.6 * u, 0.6 * u, 0.08 * u, MINIUM, [s * 0.42 * u, 0, 0], 'x', 16);
      b.box(0.1 * u, 0.9 * u, 0.1 * u, CREAM, [0.48 * u, 0, 0]);
    });
    this.drum.position.set(0, 1.55 * u, -rear * 0.45);
    this.ring = (side * 0.88) / (0.22 * u);
    this.pinion = forged(seed + 6, (b) => b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => {
      gear(b, 0.22 * u, 0.2 * u, 7, BRASS);
      b.cyl(0.07 * u, 0.07 * u, 0.5 * u, CHROME, [0.2 * u, 0, 0], 'x', 8);
    }));
    this.pinion.position.set(-side * 0.88 - 0.24 * u, -0.3 * u, 0);
    this.slew.add(this.pinion);
    this.trolley = forged(seed + 3, (b) => {
      b.box(1.1 * u, 0.2 * u, 0.9 * u, riveted(CASTING, -0.14 * u), [0, 0, 0]);
      // Deux joues montent de chaque côté de la flèche ; les galets roulent sur ses membrures du bas.
      for (const s of [-1, 1]) {
        b.box(0.06 * u, 0.6 * u, 0.86 * u, CASTING, [s * 0.52 * u, 0.24 * u, 0]);
        for (const k of [-1, 1]) b.cyl(0.13 * u, 0.13 * u, 0.2 * u, STEEL, [s * 0.41 * u, 0.42 * u, k * 0.3 * u], 'x', 12);
      }
      b.light(0.2 * u, 0.1 * u, 0.05 * u, '#ff2412', 3, [0, -0.16 * u, 0.44 * u]);
    });
    this.slew.add(this.drum, this.trolley);
    this.hook = forged(seed + 4, (b) => {
      // Une poulie jaune et un grappin à quatre doigts.
      b.box(0.44 * u, 0.62 * u, 0.3 * u, riveted(YELLOW, -0.12 * u), [0, 0.5 * u, 0]);
      b.cyl(0.3 * u, 0.3 * u, 0.36 * u, DARK, [0, 0.5 * u, 0], 'x', 14);
      for (let i = 0; i < 4; i++) b.at(placed([0, 0.15 * u, 0], [0, i * 1.571 + 0.5, 0]), () => {
        b.beam([0, 0, 0], [0, -0.26 * u, 0.52 * u], 0.14 * u, CASTING);
        b.beam([0, -0.24 * u, 0.5 * u], [0, -0.86 * u, 0.24 * u], 0.12 * u, TOOTH);
      });
      links(b, [0, 0.15 * u, 0], [0.1 * u, -0.3 * u, 0], 0, 0.14 * u);
    });
    this.rope = forged(seed + 5, (b) => {
      for (const s of [-1, 1]) b.cyl(0.03 * u, 0.03 * u, 1, IRON, [s * 0.13 * u, -0.5, 0], 'y', 5);
    });
    this.cab.add(this.hook, this.rope);
    this.tip.set(x, h * 0.9, z + this.out);
    this.pieces.push({ object: this.slew.children[0], from: new THREE.Vector3(0, 11 * u, 0) });
  }

  update(dt: number, who: Machine, rise: Rise) {
    const { foot, slew, trolley, u } = this;
    foot.set(this.tower.position.x, 0, this.tower.position.z);
    let [want, out] = [Math.sin(who.time * 0.23) * 0.7 + 1.9, this.jib * (0.6 + 0.2 * Math.sin(who.time * 0.31))];
    if (this.load) {
      want = Math.atan2(this.load.x - foot.x, this.load.z - foot.z);
      out = Math.hypot(this.load.x - foot.x, this.load.z - foot.z);
    }
    const before = this.yaw;
    this.yaw = wrap(this.yaw + wrap(want - this.yaw) * (1 - Math.exp(-(this.load ? 5 : 0.9) * dt)));
    this.out = damp(this.out, THREE.MathUtils.clamp(out, 1.4 * u, this.jib * 0.96), this.load ? 5 : 0.8, dt);
    slew.rotation.y = this.yaw;
    trolley.position.set(0, 0.16 * u, this.out);
    this.pinion.rotation.y = this.yaw * this.ring;
    this.turned = dt > 0 ? wrap(this.yaw - before) / dt : 0;
    // La tour entraîne toute la caisse avec elle.
    const heavy = this.load ? 0.05 : 0.018;
    rise.roll += -Math.sin(this.yaw) * heavy;
    rise.pitch += Math.cos(this.yaw) * heavy * 0.6;
  }

  /** Le câble part du chariot, là où il est vraiment. */
  tie(dt: number, who: Machine) {
    const { slew, tower, u } = this;
    slew.updateMatrix();
    this.a.set(0, 0.06 * u, this.out).applyMatrix4(slew.matrix).applyMatrix4(tower.matrix);
    // À vide, le crochet se balance avec du retard ; chargé, il est sur sa proie.
    this.grip = this.load ? this.grip + dt : 0;
    if (this.load) this.tip.lerp(this.b.copy(this.load), 1 - Math.exp(-(9 + 90 * Math.min(1, this.grip) ** 2) * dt));
    else {
      const [px, pz] = [this.turned * 0.4 + Math.sin(who.time * 1.1) * 0.05, -THREE.MathUtils.clamp(who.speed * 0.02, -0.2, 0.2)];
      this.spin.x += ((px - this.swing.x) * 5 - this.spin.x * 0.7) * dt;
      this.spin.y += ((pz - this.swing.y) * 5 - this.spin.y * 0.7) * dt;
      this.swing.addScaledVector(this.spin, dt);
      const drop = this.top * 0.42 + 1.2 * u;
      this.b.set(this.a.x + this.swing.x * drop, this.a.y - drop, this.a.z + this.swing.y * drop);
      this.tip.lerp(this.b, 1 - Math.exp(-3 * dt));
    }
    this.hook.rotation.y += dt * 0.5;
    this.sling();
  }

  /** La proie vient de bouger : le crochet qui la tient bouge avec elle, dans la même image. */
  clasp() {
    if (!this.load || this.grip < 1) return;
    this.tip.copy(this.load);
    this.sling();
  }

  private sling() {
    const { u } = this;
    this.hook.position.copy(this.tip);
    this.b.set(this.tip.x, this.tip.y + 0.7 * u, this.tip.z);
    aim(this.rope, this.a, this.b);
    const long = this.a.distanceTo(this.b);
    this.rope.scale.set(1, Math.max(0.1, long), 1);
    // Le treuil rend ce que le câble prend.
    this.drum.rotation.x = (long - this.out) / (0.42 * u);
  }
}
