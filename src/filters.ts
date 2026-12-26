import * as THREE from 'three';
import { YELLOW } from './chassis';
import { Conveyor } from './conveyor';
import { aim } from './drives';
import { clod, scrap, Sheets, spread, Swarm } from './flow';
import { cog, drawBearing, drawChair, drawFrame, drawHub, drawShoe, Hitch, onLoop, root, thread, type Grip } from './hitch';
import { BRASS, CHROME, RUBBER, TOOTH, truss } from './machinery';
import { Batch, DARK, IRON, metal, placed, riveted, RUSTY, type Mat, type V3 } from './parts';
import type { Plan } from './plans';
import { seeded, wobble } from './random';
import { BURNT, CASTING, MINIUM, pitchOf, STEEL, TAR, ZINC } from './relics';
import { seam } from './shapes/kinds';
import { scissorSpec } from './shapes/scissor';
import { Smith } from './smith';
import { Struts } from './struts';

const TAU = Math.PI * 2;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const wrap = (v: number) => v - Math.floor(v);

export const build = (seed: number, paint: (b: Batch) => void) => {
  // Un boulon a la taille d'un boulon, sur un petit tambour comme sur un gros.
  const b = new Smith(seeded(seed), seed, 3);
  paint(b);
  return b.build();
};

/** Barre de la benne où s'accroche la corde, en u dans son repère. */
const BAR = [0.3, 0.33] as const;

/** Ce qui se passe au ras du sable à cet instant. */
export interface Work {
  dt: number;
  time: number;
  speed: number;
  /** Débit de sable, métal mordu, tambour levé : de 0 à 1. */
  pour: number;
  busy: number;
  up: number;
  /** Repères du tambour et du timon dans celui de la caisse. */
  axle: THREE.Matrix4;
  frame: THREE.Matrix4;
}

/**
 * Ce qui filtre le sable. Même tambour, même largeur, mais chaque base a sa façon :
 * le sable entre, monte, retombe propre ; le métal reste et file au broyeur.
 */
export abstract class Filter {
  /** Débit à chaque sortie, après le temps de transport. */
  discharge = 0;
  metal = 0;
  /** Dans le repère du tambour, et dans celui de la caisse. */
  readonly onAxle = new THREE.Group();
  readonly onBody = new THREE.Group();
  /** Ce qui tient le timon au nez de la caisse : ça reste, même quand un nouveau nez chasse le reste. */
  readonly onNose = new THREE.Group();
  /** Le timon qui pousse et porte le tambour. */
  abstract readonly hitch: Hitch;
  private struts: Struts | null = null;
  /** De combien le tambour bouge quand une épave entre. */
  high = 0;
  /** Ce qui reste libre entre deux gros organes du tambour, et jusqu'où vont ceux-ci. */
  free?: [number, number];
  ends?: [number, number];
  /** Largeur où s'accrochent les bras de la roue à godets, si ce n'est pas celle du tambour. */
  span?: number;
  protected clods: Swarm;
  protected scraps: Swarm;
  /** Tours du rouleau, et avance du reste. */
  protected spun = 0;
  protected run = 0;
  private auxiliarySpeed = 0;

  /** Le moteur auxiliaire tient le régime tant qu'il reste de la matière en route. */
  protected transport(dt: number, speed: number, loaded: boolean) {
    const minimum = loaded ? 8 * Math.sqrt(this.plan.u) : 0;
    this.auxiliarySpeed += (minimum - this.auxiliarySpeed) * (1 - Math.exp(-4 * dt));
    return Math.max(speed, this.auxiliarySpeed);
  }

  /** Tour du rouleau, pour ce qui est soudé dessus. */
  get turned() {
    return this.spun;
  }

  constructor(protected plan: Plan, protected r: number, wide: number, lumps: number, bits: number) {
    const reach = wide / 2 + plan.l + plan.h;
    this.clods = new Swarm(clod(), lumps, reach);
    this.scraps = new Swarm(scrap(), bits, reach);
    this.onBody.add(this.clods.mesh, this.scraps.mesh);
  }

  /** Point où le métal quitte le filtre, et point où retombe le sable : repère de la caisse. */
  abstract exit(axle: THREE.Matrix4, out: THREE.Vector3): THREE.Vector3;
  abstract spill(axle: THREE.Matrix4, out: THREE.Vector3): THREE.Vector3;

  /** Ce que le filtre balaie le long de la caisse, objet par objet. */
  sweep(_note: (o: THREE.Object3D) => void) {}

  protected abstract work(w: Work): void;

  /**
   * Deux vérins entre la caisse et le timon, de `x` en `x` : ils le tiennent et l'aident à remonter.
   * `near` : où chercher la tôle ; `way` : de quel côté elle regarde ; `share` : à quelle part du timon ils poussent.
   */
  protected hoist(grip: Grip, x: number, near: V3, way: V3, share: number) {
    const { u, shapes } = this.plan;
    // Des mâchoires prennent toute la place au-dessus : le timon flotte.
    if (shapes.includes('machoires')) return;
    const { frame, hinge, end } = this.hitch;
    const struts = (this.struts = new Struts(this.onNose, seeded(76)));
    const X = new THREE.Vector3(1, 0, 0);
    for (const s of [-1, 1]) {
      const at: V3 = [s * x, near[1], near[2]];
      const foot = new THREE.Vector3(...(grip(at, 1.2 * u) ?? at)).setX(s * x);
      const high = foot.clone().addScaledVector(new THREE.Vector3(...way), 0.2 * u);
      const base = new THREE.Vector3(s * x, end.y * share + 0.08 * u, end.z * share);
      const eye = base.clone().setY(base.y + 0.18 * u);
      struts.ram({ on: null, at: high, foot, pin: X }, { on: frame, at: eye, foot: base, pin: X }, 0.075 * u, high.distanceTo(eye.clone().add(hinge)) / 1.6);
    }
    frame.add(build(75, (b) => b.box(2 * x + 0.34 * u, 0.13 * u, 0.24 * u, CASTING, [0, end.y * share + 0.02 * u, end.z * share])));
  }

  /** Une fois le timon posé. */
  update(w: Work) {
    this.struts?.update();
    this.clods.begin();
    this.scraps.begin();
    this.work(w);
    this.clods.end();
    this.scraps.end();
  }

  /** Part visible du i-ème bout de métal : plus ça mord, plus il y en a. */
  protected some(i: number, of: number, busy: number, flow: number) {
    return clamp(of * (0.22 + 0.78 * busy) - i, 0, 1) * Math.min(1, flow * 1.5);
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

/**
 * Vis sans fin, enroulée de `from` vers `to`. En tournant vers l'avant (+X), elle pousse de `to` vers `from` ; à l'envers, de `from` vers `to`.
 */
function auger(b: Batch, r: number, from: number, to: number, toothed = true) {
  const s = Math.sign(to - from);
  const pitch = r * 1.7;
  const n = Math.max(6, Math.round((Math.abs(to - from) / pitch) * 11));
  const step = Math.abs(to - from) / n;
  const ring = (rho: number) => Array.from({ length: n + 1 }, (_, i): V3 => {
    const a = ((i * step) / pitch) * TAU;
    return [from + s * i * step, Math.cos(a) * rho, Math.sin(a) * rho];
  });
  b.shell([ring(r * 0.24), ring(r * 0.98)], metal('#77726a', 0.5, 'bare'), true);
  // Dents rapportées sur le filet, dépareillées.
  if (toothed) for (let i = 0; i < n; i += 2) {
    const a = ((i * step) / pitch) * TAU;
    b.box(r * 0.1, r * 0.34, r * 0.26, i % 8 ? TOOTH : YELLOW, [from + s * i * step, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98], [a + 0.35, 0, 0]);
  }
}

const ACROSS = new THREE.Vector3();

/** Couche un crible de `from` à `to`, bien à plat en travers, le grillage dessus. */
function lay(o: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  aim(o, from, to, ACROSS.set(to.z - from.z, 0, from.x - to.x).normalize());
}

/** Où un crible qui vient de `from` se pose au bord de la trémie : un peu en dehors, au-dessus de la lèvre. `side` : plus grand, il arrive plus par le côté. */
function brim({ intake: { at: [x, y, z], w }, u }: Plan, from: THREE.Vector3, side = 1) {
  const way = new THREE.Vector3((from.x - x) * side, 0, from.z - z).setLength(w * 0.8);
  return way.add(new THREE.Vector3(x, y + 1.04 * u, z));
}

/** Sur des ciseaux, la caisse est perchée : le filtre reste en bas, sur le châssis. `deck` : dessus des planches ; `tower` : devant de la tour ; `front` : devant de tout. */
export function chassis({ lift, stock, l, u }: Plan) {
  if (!lift || !stock) return null;
  const { deck, arm } = scissorSpec(stock);
  const tower = arm / 2 + 0.82 * u;
  return { deck, tower, front: Math.max(l * 0.51, tower) };
}

/**
 * Avec un soufflet, les plis montent plus haut que la trémie, juste devant elle ; sur des ciseaux, elle est hors d'atteinte.
 * Le filtre vide alors dans une goulotte plantée sur la moitié avant ou sur le châssis. Rend le plan avec cette bouche-là, centrée en `x`, large de `w`.
 */
function chute(plan: Plan, x: number, z: number, w: number): Plan {
  const { u, gap, stock, intake } = plan;
  const low = chassis(plan);
  if (!stock || (!gap && !low)) return plan;
  const front = low ? (x < -1.2 * u ? low.tower : low.front) : seam(stock) + (gap ?? 0) / 2 + 0.12 * u;
  return { ...plan, intake: { ...intake, w, at: [x, low ? low.deck + 1.1 * u : intake.at[1], Math.max(front + 0.08 * u + w * 0.76, z)] } };
}

/** La goulotte : un entonnoir à huit pans sur son conduit, noir et chaud au fond. */
function drawChute(b: Batch, grip: Grip, { intake: { at: [x, y, z], w }, u }: Plan) {
  const [top, low, h] = [w * 0.74, w * 0.46, 0.7 * u];
  b.band(top, low, h, riveted(ZINC, -pitchOf(w)), [x, y + 0.12 * u, z], 'y', 8);
  b.band(top * 0.95, low * 0.95, h, DARK, [x, y + 0.12 * u, z], 'y', 8, true);
  b.lathe([[top * 0.95, 0], [top * 1.05, 0], [top * 1.05, 0.08 * u], [top * 0.95, 0.08 * u]], CASTING, [x, y + 0.12 * u + h / 2, z], [0, 0, 0], 8);
  b.light(low * 1.3, 0.05 * u, low * 1.3, '#ff3a0a', 1.3, [x, y - 0.1 * u, z]);
  // Le conduit qui plonge dans la caisse : tout droit, ou en coude s'il est accroché au flanc.
  const neck = y - 0.2 * u;
  const to = grip([x * 0.8, y - 0.45 * u, z], 1.6 * u) ?? [x, y - 1.2 * u, z];
  const [dx, dz] = [to[0] - x, to[2] - z];
  const side = Math.hypot(dx, dz) > 0.1 * u;
  b.tube([[x, neck, z], [x, Math.min(neck - 0.1 * u, side ? to[1] : (neck + to[1]) / 2), z], side ? [to[0] + dx * 0.2, to[1], to[2] + dz * 0.2] : [x, Math.min(to[1], neck - 0.3 * u), z]], [low * 1.02], riveted(BURNT, -pitchOf(w)), 12, 12);
  b.cyl(low * 1.2, low * 1.2, 0.12 * u, CASTING, [x, neck, z], 'y', 12);
}

/** Le flanc de la trémie le plus près de `p`, un peu sous la lèvre. */
function wall({ intake: { at: [x, y, z], w }, u }: Plan, p: V3): V3 {
  const k = (w * 0.68) / Math.hypot(p[0] - x, p[2] - z);
  return [x + (p[0] - x) * k, y + 0.12 * u, z + (p[2] - z) * k];
}

/** Un godet boulonné au bord d'une vis, à l'angle `a` : il mord en remontant par devant, donc vers -Z quand il est en haut. */
function scoop(b: Batch, r: number, x: number, a: number, c: number, mat: Mat, skew: number) {
  b.at(placed([x, 0, 0], [a, 0, 0]), () => b.at(placed([0, 0, 0], [0, skew, 0]), () => {
    b.box(c, r * 0.4, r * 0.07, mat, [0, r * 0.92, r * 0.2]);
    b.box(c, r * 0.07, r * 0.44, mat, [0, r * 1.07, 0], [0.2, 0, 0]);
    for (const q of [-1, 1]) b.box(r * 0.05, r * 0.32, r * 0.38, mat, [q * c * 0.5, r * 0.92, 0]);
    for (const q of [-0.26, 0.26]) b.box(c * 0.18, r * 0.07, r * 0.2, TOOTH, [q * c, r * 1.12, -r * 0.27], [0.15, 0, 0]);
  }));
}

/** La cage : cercles, barreaux, godets au bord, ouverts vers -Z en haut, palettes dedans. Le bout de dehors reste ouvert. */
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
      b.box(w, R * 0.24, R * 0.045, mat, [0, R * 1.12, R * 0.17]);
      b.box(w, R * 0.045, R * 0.38, mat, [0, R * 1.23, 0], [0.14, 0, 0]);
      for (const q of [-1, 1]) b.box(R * 0.035, R * 0.22, R * 0.32, mat, [q * w * 0.5, R * 1.12, 0]);
      for (const q of [-0.3, 0, 0.3]) b.box(w * 0.13, R * 0.05, R * 0.16, TOOTH, [q * w, R * 1.25, -R * 0.22], [0.1, 0, 0]);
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
  /** Tours de vis pour un tour de cage, et angle où les dents s'emboîtent. */
  ratio: number;
  set: number;
}

/** Pignon de vis et couronne de cage, dents comptées : à gauche, à droite. */
const TEETH = [[9, 28], [10, 24]] as const;

/** Chenilles : deux grandes cages à godets, une énorme et une petite, chacune engrenée sur la vis. Le sable s'en échappe, la vis ramène le métal à la gueule. */
export class Trommels extends Filter {
  private drumFlow = new Conveyor();
  private beltFlow = new Conveyor();
  private front: Sheets;
  readonly hitch: Hitch;
  private big: number;
  private long: number;
  private cages: Cage[] = [];
  private screw: THREE.Group;
  private sheets: Sheets;
  /** Le tapis : son pied tient au timon, il coulisse entre les galets du seuil. */
  private belt = new THREE.Group();
  private slats: THREE.InstancedMesh;
  private shoe: THREE.Group;
  /** Longueur du tapis, rayon de ses tambours, pied dans le repère du timon, guide sur la caisse, tête du moment. */
  private stretch: number;
  private g: number;
  private heel: THREE.Vector3;
  private guide: THREE.Vector3;
  private sill = new THREE.Vector3();
  private foot = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(plan: Plan, r: number, wide: number, ahead: number, team: string, grip: Grip) {
    super(plan, r, wide, 84, 40);
    const { w, h, l, u, mount } = plan;
    const ride = mount.ride - (plan.lift ?? 0);
    const R = (this.big = r * 1.72);
    const [huge, over] = [1.3, r * 0.75];
    const L = (this.long = Math.min((wide * 0.5 - w * 0.49 + over - r * 0.55) / huge, R * 2.4));
    // Une épave passe par-dessus la vis : il s'enfonce un peu pour lui laisser la place.
    this.high = -0.4 * u;
    const rest = new THREE.Vector3(0, -ride + r * 0.62, ahead);
    const pin = new THREE.Vector3(0, -r * 0.1, -r * 1.62);
    // Chenilles sous la caisse : la charnière passe devant elles, au bout de deux grandes jambes.
    const tall = h / 2 < ride - 1.9 * u;
    const hinge = new THREE.Vector3(0, rest.y - 0.12 * u, tall ? Math.max(l / 2 + 0.4 * u, pin.z + ahead - 0.42 * u) : Math.min(l / 2 - 0.1 * u, ahead - 1.75 * u));
    const half = 0.96 * u;
    const low = chassis(plan);
    this.hitch = new Hitch(hinge, rest, pin, [0.25, 0.42], 0.22);
    // Du timon vers le tambour : ce qui se dessine sur le cadre se compte depuis la charnière.
    const reach = rest.clone().sub(hinge);

    for (const [s, k] of [[-1, huge], [1, 0.8]]) {
      const at: V3 = [s * (wide / 2 + (k > 1 ? over : 0) - (L * k) / 2), r * (-0.62 + 1.8 * k), r * (k > 1 ? 1.25 : 1.05)];
      const [few, many] = TEETH[s < 0 ? 0 : 1];
      const span = Math.hypot(at[1], at[2]);
      const [small, large] = [(span * few) / (few + many), (span * many) / (few + many)];
      const inner = at[0] - (s * L * k) / 2;
      const basket = build(83, (b) => cage(b, R, L, s, team));
      basket.scale.setScalar(k);
      const spin = new THREE.Group();
      spin.add(basket, build(82, (b) => {
        // La couronne, et l'arbre qui porte d'un flasque à l'autre.
        cog(b, large, many, r * 0.16, BRASS, 0, inner - s * r * 0.28 - at[0], true);
        b.cyl(r * 0.13, r * 0.13, L * k + r * 1.1, STEEL, [-s * r * 0.08, 0, 0], 'x', 10);
      }));
      spin.position.set(...at);
      // Le pignon a une dent face à la couronne, qui a un creux face au pignon.
      const face = Math.atan2(at[2], at[1]);
      this.cages.push({ spin, at, k, ratio: few / many, set: face + Math.PI + Math.PI / many });
      this.onAxle.add(spin);
      this.pinions.push({ r: small, teeth: few, x: inner - s * r * 0.28, turn: face });
    }
    const inner = this.cages.map(({ at, k }) => at[0] - Math.sign(at[0]) * L * k * 0.5);
    // Les flasques et la couronne mangent encore un peu de place de chaque côté.
    this.free = [inner[0] + r * 0.75, inner[1] - r * 0.75];
    this.ends = this.cages.map(({ at, k }) => at[0] + Math.sign(at[0]) * (L * k * 0.5 + r * 0.42)) as [number, number];
    this.screw = build(84, (b) => {
      const [from, to] = inner.map((x) => x - Math.sign(x) * r * 0.12);
      b.cyl(r * 0.26, r * 0.26, to - from - r * 0.9, DARK, [(from + to) / 2, 0, 0], 'x', 12);
      b.cyl(r * 0.15, r * 0.15, to - from, STEEL, [(from + to) / 2, 0, 0], 'x', 10);
      for (const x of this.free!) auger(b, r, Math.sign(x) * r * 0.5, x);
      for (const p of this.pinions) cog(b, p.r, p.teeth, r * 0.18, IRON, p.turn, p.x);
      // Au milieu, des palettes jettent le métal sur le tapis.
      for (let i = 0; i < 4; i++) b.box(r * 0.95, r * 0.75, r * 0.09, i % 2 ? RUSTY : MINIUM, [0, Math.cos(i * 1.571) * r * 0.6, Math.sin(i * 1.571) * r * 0.6], [i * 1.571, 0, 0]);
    });
    this.onAxle.add(this.screw, build(85, (b) => {
      const p = pitchOf(r * 2);
      // L'auge derrière la vis, échancrée devant le tapis, et la poutre qui tient tout.
      const mid = 0.72 * u;
      for (const [x0, x1, last] of [[this.free![0], -mid, 4.6], [-mid, mid, 4.05], [mid, this.free![1], 4.6]]) {
        b.shell([2.5, 3, 3.5, 4, last].map((t) => [x0, x1].map((x): V3 => [x, Math.cos(t) * r * 1.16, Math.sin(t) * r * 1.16])), riveted(RUSTY, -p), true);
      }
      b.box(this.ends![1] - this.ends![0], r * 0.24, r * 0.26, riveted(CASTING, -p), [(this.ends![0] + this.ends![1]) / 2, pin.y, pin.z]);
      for (const x of [-0.7, 0.7]) b.beam([x * inner[1], pin.y, pin.z], [x * inner[1], -r * 0.5, -r * 1.02], r * 0.16, IRON);
      drawHub(b, pin, u);
      for (const { at, k } of this.cages) {
        const s = Math.sign(at[0]);
        // Un flasque de chaque côté de la cage, et son palier. Celui de dedans tient aussi la vis.
        const [out, within] = [at[0] + s * (L * k * 0.5 + r * 0.34), at[0] - s * (L * k * 0.5 + r * 0.54)];
        b.beam([out, pin.y, pin.z], [out, at[1], at[2]], r * 0.17, s < 0 ? metal(team, 0.45) : YELLOW);
        b.beam([within, pin.y, pin.z], [within, 0, -r * 0.1], r * 0.17, YELLOW);
        b.beam([within, 0, 0], [within, at[1], at[2]], r * 0.17, YELLOW);
        b.beam([within, pin.y, pin.z], [within, at[1], at[2]], r * 0.13, IRON);
        for (const [x, y, z] of [[out, at[1], at[2]], [within, at[1], at[2]], [within, 0, 0]]) {
          b.cyl(r * 0.28, r * 0.28, r * 0.19, CASTING, [x, y, z], 'x', 14);
          b.cyl(r * 0.19, r * 0.19, r * 0.25, BRASS, [x, y, z], 'x', 10);
        }
      }
    }));

    this.sheets = new Sheets(r);
    this.front = new Sheets(r);
    berm(this.front, r, wide, 86);
    this.onAxle.add(this.front.build());
    for (const c of this.cages) this.cascade(c);
    this.onAxle.add(this.sheets.build());

    // Le tapis, du pied de la vis au seuil de la gueule. Il est raide : quand le timon bouge, sa tête avance ou recule dans la gueule.
    const g = (this.g = 0.13 * u);
    const W = 1.16 * u;
    this.heel = reach.clone().add(new THREE.Vector3(0, r * 0.9, -r * 1.52));
    // Sur des ciseaux, il vide dans une goulotte posée au bord du châssis.
    this.guide = low ? new THREE.Vector3(0, low.deck + 1.3 * u, Math.max(l / 2 + 0.1 * u, low.tower + 1.4 * u)) : new THREE.Vector3(0, -h * 0.32, l / 2 + 0.1 * u);
    const S = (this.stretch = this.heel.clone().add(hinge).distanceTo(this.guide) + 0.2 * u);
    this.hitch.frame.add(build(89, (b) => {
      const to = reach.clone().add(pin);
      drawFrame(b, half, to, u, YELLOW, TAR);
      // Deux montants portent le pied du tapis, derrière la poutre.
      for (const s of [-1, 1]) {
        b.beam([s * 0.32 * u, to.y, to.z - 0.26 * u], [s * 0.76 * u, to.y + 0.02 * u, to.z - 0.3 * u], 0.13 * u, CASTING);
        b.beam([s * 0.76 * u, to.y - 0.06 * u, to.z - 0.3 * u], [s * 0.76 * u, this.heel.y, this.heel.z], 0.12 * u, IRON);
        b.cyl(0.13 * u, 0.13 * u, 0.12 * u, CASTING, [s * 0.76 * u, this.heel.y, this.heel.z], 'x', 12);
      }
      b.cyl(0.06 * u, 0.06 * u, 1.66 * u, CHROME, this.heel.toArray(), 'x', 10);
    }));
    this.belt.add(build(87, (b) => {
      for (const s of [-1, 1]) {
        b.box(0.07 * u, S + 0.1 * u, 0.24 * u, s < 0 ? YELLOW : MINIUM, [s * W * 0.5, -S / 2, 0]);
        b.cyl(0.15 * u, 0.15 * u, 0.1 * u, CASTING, [s * W * 0.51, 0, 0], 'x', 12);
      }
      for (const y of [0, -S]) b.cyl(g * 0.84, g * 0.84, W * 0.9, CASTING, [0, y, 0], 'x', 12);
      b.box(W * 0.9, S - 0.34 * u, 0.05 * u, DARK, [0, -S / 2, 0]);
    }));
    const loop = 2 * S + TAU * g;
    const many = Math.round(loop / (0.17 * u));
    const b = new Batch(seeded(88));
    b.box(W * 0.88, (loop / many) * 0.94, 0.03 * u, DARK, [0, 0, 0]);
    b.box(W * 0.86, 0.045 * u, 0.09 * u, STEEL, [0, 0, 0.05 * u]);
    this.slats = new THREE.InstancedMesh(b.geometry(), this.clods.mesh.material, many);
    this.slats.castShadow = this.slats.receiveShadow = true;
    this.slats.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -S / 2, 0), S);
    this.belt.add(this.slats);
    this.shoe = build(86, (b) => drawShoe(b, W * 0.5, 0.07 * u, 0.24 * u, 0.3 * u, u));
    this.onBody.add(this.belt, this.shoe);
    this.onNose.add(build(81, (b) => {
      drawChair(b, grip, half, hinge, low ? low.deck - 0.32 * u : -h / 2, u, YELLOW, tall ? l / 2 : undefined);
      if (low) drawChute(b, grip, { ...plan, intake: { ...plan.intake, w: 0.72 * u, at: [0, low.deck + 0.45 * u, this.guide.z - 0.78 * u] } });
      // Le guide pivote entre deux paliers boulonnés au seuil.
      const { y, z } = this.guide;
      for (const s of [-1, 1]) {
        const x = s * (W * 0.5 + 0.3 * u);
        drawBearing(b, [x, y, z], u);
        root(b, grip, [x, y - 0.1 * u, z], [x + s * 0.1 * u, low ? low.deck : -h * 0.48, low ? l * 0.45 : z - 0.2 * u], 0.15 * u, CASTING, 0.7 * u);
      }
    }));
  }

  private pinions: { r: number; teeth: number; x: number; turn: number }[] = [];

  /** Le sable d'une cage : il monte devant, retombe dedans, et fuit par les barreaux. */
  private cascade({ at: [cx, cy, cz], k }: Cage) {
    const { sheets, r } = this;
    const [R, L] = [this.big * k, this.long * k * 0.92];
    const cols = [-0.5, -0.25, 0, 0.25, 0.5];
    const row = (turn: number, rho: number) => cols.map((x): V3 => [cx + x * L, cy + Math.cos(turn * TAU) * R * rho, cz + Math.sin(turn * TAU) * R * rho]);
    const [high, low] = [row(0.2, 0.88), row(0.58, 0.9)];
    // L'avalanche intérieure, et le lit que la cage remonte.
    sheets.add([0, 0.25, 0.5, 0.75, 1].map((t) => high.map((p, i): V3 => [p[0], lerp(p[1], low[i][1], t) - Math.sin(t * Math.PI) * R * 0.1, lerp(p[2], low[i][2], t)])), [1.5, 1.7, 1.7, 1.6, 1.4], 0, 1.4, [0, 1, -0.3]);
    sheets.add([0.6, 0.5, 0.4, 0.3, 0.2].map((t) => row(t, 0.93)), [1.6, 1.7, 1.6, 1.3, 0.9], 0, 1, [0, 1, 0.5]);
    // Ce que lâchent les palettes, en haut.
    sheets.curtain(row(0.13, 0.86), cy - R * 0.1, 1, [0, 0, -R * 0.12]);
    sheets.curtain(row(0.05, 0.86), cy - R * 0.35, 0.8, [0, 0, -R * 0.16]);
    // Ce que les godets jettent par-dessus fuit derrière, dehors : c'est ce qu'on voit depuis la machine.
    const ground = -r * 0.75;
    // Le bout ouvert déborde, côté caméra.
    const lip = cx + Math.sign(cx) * L * 0.6;
    for (const [k, dense] of [[0, 1.15], [0.08, 0.8]]) sheets.curtain([-0.85, -0.45, -0.05, 0.35, 0.7].map((z): V3 => [lip + Math.sign(cx) * k * R, cy - R * (0.12 + 0.3 * z), cz + z * R]), ground, dense, [Math.sign(cx) * R * 0.14, 0, 0]);
    sheets.curtain(row(0.83, 1.12), ground, 1.05, [0, 0, -R * 0.12]);
    sheets.curtain(row(0.77, 1.2), ground, 0.95, [0, 0, -R * 0.1]);
    sheets.add([[cy - R * 0.62, -1.12], [ground + r * 0.18, -1.42], [ground, -1.9]].map(([y, z]) => cols.map((x): V3 => [cx + x * L * 1.1, y, cz + z * R])), [1.4, 1.5, 0.6], 0, 0.8);
  }

  protected work({ dt, time, speed, pour, busy, axle, frame }: Work) {
    const { r, big, long, plan, sill, stretch, slats, dummy, g } = this;
    const { u } = plan;
    const idle = 0.5 / u ** 0.4;
    const drive = this.transport(dt, speed, this.drumFlow.loaded || this.beltFlow.loaded);
    const turn = ((drive * 0.8) / r + idle * 2 + busy * 3) * dt;
    this.spun += turn;
    this.run += (turn * TEETH[0][0]) / TEETH[0][1] / TAU;
    // La vis pousse par-dessous, vers le tapis ; les cages, engrenées dessus, tournent à l'envers et relèvent le sable devant elles.
    this.screw.rotation.x = this.spun;
    const rotated = turn * TEETH[0][0] / TEETH[0][1];
    this.drumFlow.advance(rotated / Math.PI, pour);
    this.discharge = this.drumFlow.at(0.78);
    this.front.update(dt, rotated * big, pour);
    this.sheets.update(dt, rotated * big, this.discharge);
    this.cages.forEach(({ spin, at: [cx, cy, cz], k, ratio, set }) => {
      const run = (this.spun * ratio) / TAU;
      spin.rotation.x = set - this.spun * ratio;
      const [R, L] = [big * k, long * k];
      const s = Math.sign(cx);
      // Godets pleins en montant, vidés passé le haut.
      for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) {
        const a = wrap((i + j / 3) / 8 + set / TAU - run);
        const filled = this.drumFlow.at(clamp((0.54 - a) * 2, 0, 1));
        const full = smoothstep(1 - a, 0.42, 0.52) * (1 - smoothstep(1 - a, 0.84, 0.97)) * Math.min(1, filled * 1.6);
        this.clods.put(i + j * 8, cx + (j - 1) * L * 0.32, cy + Math.cos(a * TAU) * R * 1.13, cz + Math.sin(a * TAU) * R * 1.13, a * TAU, j, 0, full * R * 0.36, axle);
      }
      const tumble = (swarm: Swarm, i: number, size: number, x: number, rho: number) => {
        const t = spread(i, run * 1.2);
        size *= Math.min(1, t * 12, (1 - t) * 12);
        if (t < 0.5) {
          const a = lerp(0.48, 0.12, t * 2) * TAU;
          swarm.put(i, cx + x, cy + Math.cos(a) * R * rho, cz + Math.sin(a) * R * rho, a + i, i * 2, 0, size, axle);
          return;
        }
        const q = t * 2 - 1;
        const [a, b] = [0.12 * TAU, 0.54 * TAU];
        swarm.put(i, cx + x, cy + R * rho * lerp(Math.cos(a), Math.cos(b), q * q), cz + R * rho * lerp(Math.sin(a), Math.sin(b), q), a + i - q * 7, i * 2 + q * 3, q * 4, size, axle);
      };
      for (let i = 0; i < 12; i++) tumble(this.clods, i, R * 0.17 * Math.min(1, this.discharge * 1.5), (wrap(i * 0.37) - 0.5) * L * 0.86, 0.8);
      for (let i = 0; i < 9; i++) tumble(this.scraps, i + 40, R * 0.34 * this.some(i, 9, busy, this.discharge), (0.45 - wrap(i * 0.29) * 0.9) * L * s, 0.76);
      // Le métal rejoint le milieu le long de la vis, au pas de son filet.
      const [out, mid] = [this.free![s < 0 ? 0 : 1], s * r * 0.4];
      for (let i = 0; i < 7; i++) {
        const t = spread(i, (this.spun * 1.7 * r) / TAU / Math.abs(out - mid));
        const a = 4.75 + Math.sin(time * 9 + i * 2) * 0.12;
        this.scraps.put(i, lerp(out, mid, t), Math.cos(a) * r * 1.05 + r * 0.15, Math.sin(a) * r * 1.02, i + this.spun * 0.4, i * 2, i, r * 0.5 * this.some(i, 7, busy, this.discharge) * Math.min(1, (1 - t) * 8, t * 8), axle);
      }
    });

    // Le tapis suit le timon par son pied, et glisse sur les galets du seuil.
    thread(this.belt, this.shoe, this.foot.copy(this.heel).applyMatrix4(frame), this.guide, stretch, sill);
    const loop = 2 * stretch + TAU * g;
    const carried = this.spun * r * 0.3;
    this.beltFlow.advance(turn * r * 0.3 / stretch, this.discharge);
    this.metal = this.beltFlow.at(1);
    for (let i = 0; i < slats.count; i++) {
      onLoop(wrap(i / slats.count + carried / loop) * loop, stretch, g, dummy);
      dummy.updateMatrix();
      slats.setMatrixAt(i, dummy.matrix);
    }
    slats.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < 8; i++) {
      const t = wrap(i / 8 + carried / stretch);
      this.scraps.put(i, (wrap(i * 0.618) - 0.5) * 0.7 * u, -stretch * (1 - t), g + 0.14 * u, i, i * 2, 1, 0.42 * u ** 0.85 * this.some(i, 8, busy, this.beltFlow.at(t)) * Math.min(1, t * 9, (1 - t) * 12), this.belt.matrix);
    }
  }

  exit(_axle: THREE.Matrix4, out: THREE.Vector3) {
    return out.copy(this.sill).setY(this.sill.y + 0.3 * this.plan.u);
  }

  spill(axle: THREE.Matrix4, out: THREE.Vector3) {
    const { at: [x, y, z], k } = this.cages[Math.random() < 0.65 ? 0 : 1];
    const R = this.big * k;
    return out.set(x + wobble(Math.random) * this.long * k * 0.45, y + (Math.random() * 1.2 - 0.5) * R, z - R * 1.2).applyMatrix4(axle);
  }
}

/** Roues : une drague. La vis du rouleau pousse le sable au pied de l'échelle ; ses godets le montent le long de la coque, un crible secoué le laisse retomber jusqu'à la trémie. */
export class Dredger extends Filter {
  private ladderFlow = new Conveyor();
  private tableFlow = new Conveyor();
  readonly hitch: Hitch;
  /** Le rouleau, et le tourteau du pied de l'échelle : un seul arbre. */
  private reel: THREE.Group;
  /** L'échelle, raide : son pied tourne sur l'arbre du rouleau, elle coulisse dans le chevalement. */
  private ladder = new THREE.Group();
  private shoe: THREE.Group;
  private tumbler: THREE.Group;
  private pinion: THREE.Group;
  private buckets: THREE.InstancedMesh;
  /** Le crible : accroché à la tête de l'échelle, il roule sur un galet au bord de la trémie. */
  private sieve: THREE.Group;
  private front: Sheets;
  private side: Sheets;
  private wet: Sheets;
  private dump: THREE.Mesh;
  private rain: THREE.Mesh;
  private low = new THREE.Vector3();
  private x: number;
  private long: number;
  private table: number;
  private guide: THREE.Vector3;
  /** Tête de l'échelle et du crible, au repos et maintenant. */
  private top0: THREE.Vector3;
  private top = new THREE.Vector3();
  private from0: THREE.Vector3;
  private from = new THREE.Vector3();
  private hang: THREE.Vector3;
  private to: THREE.Vector3;
  private half: number;
  private count: number;
  private foot = new THREE.Vector3();
  /** Où finit le crible en ce moment. */
  private end = new THREE.Vector3();
  private lie = new THREE.Vector3();
  private dummy = new THREE.Object3D();

  constructor(plan: Plan, r: number, wide: number, ahead: number, team: string, grip: Grip) {
    super(plan, r, wide, 60, 34);
    const { w, h, l, u, mount } = plan;
    const ride = mount.ride - (plan.lift ?? 0);
    const rest = new THREE.Vector3(0, -ride + r * 0.62, ahead);
    const pin = new THREE.Vector3(0, r * 0.15, -r * 1.5);
    const hinge = new THREE.Vector3(0, rest.y + 0.12 * u, l / 2 - 0.1 * u);
    this.hitch = new Hitch(hinge, rest, pin, [0.32, 0.25], 0.22);
    const W = 0.9 * u;
    const g = (this.half = 0.36 * u);
    // Un pont-batterie rehausse le pont : l'échelle monte d'autant, et passe un peu plus au large du mur.
    const [up, off] = plan.cut === undefined ? [0, 0] : [plan.deck! - plan.cut, 0.3 * u];
    const x = (this.x = -(w * 0.52 + 0.82 * u + off));
    // Avec un nouveau nez il n'y a plus d'échelle : la vis ramène tout au milieu.
    const bare = plan.shapes.some((s) => s === 'foreuse' || s === 'machoires');
    const [left, right] = [bare ? -wide * 0.5 : x + 1.0 * u, wide * 0.5];

    // La roue avant gauche braque et rebondit juste derrière : l'échelle passe devant son pivot.
    const low = chassis(plan);
    const near = low ? low.tower + 2.6 * u : Math.max(l * 0.36 + 0.5 * u, ...plan.specs.map((q) => (q.kind === 'wheel' && q.steers && q.x < 0 ? q.z + q.radius * 0.42 + 0.45 * u : 0)));
    if (!bare) {
      // Une pièce soudée au tambour se loge entre l'échelle et le flasque de droite, ou part des flasques du bout.
      this.free = [left + 0.15 * r, right - 0.08 * r];
      this.ends = [x - 1.02 * u + 0.3 * r, right + 0.07 * u - 0.3 * r];
      this.span = (1.02 * u - x) / 0.48;
    }
    const top = (this.top0 = new THREE.Vector3(x, (low ? low.deck + 3.5 * u : h * 0.5 + 2.1 * u) + up, near));
    const foot = new THREE.Vector3(x, rest.y, ahead);
    const S = (this.long = top.distanceTo(foot));
    const guide = (this.guide = top.clone().lerp(foot, (1.95 * u) / S));
    // La tête du crible, en équerre derrière celle de l'échelle.
    this.hang = new THREE.Vector3(0, 0.02 * u, (low ? -1.34 : -1.14) * u);
    thread(this.ladder, new THREE.Group(), foot, guide, S, this.top);
    const from = (this.from0 = this.hang.clone().applyMatrix4(this.ladder.matrix));
    const bin = low || plan.gap;
    const mouth = chute(plan, -w * 0.5 - 0.24 * u, low ? 0 : from.z - 1.5 * u, (low ? 0.7 : 0.8) * u);
    const to = (this.to = brim(mouth, from, bin ? 1 : 2.6));

    this.reel = build(91, (b) => {
      b.cyl(r * 0.17, r * 0.17, wide * 1.04, STEEL, [0, 0, 0], 'x', 8);
      b.cyl(r * 0.26, r * 0.26, right - left - 0.3 * u, DARK, [(left + right) / 2, 0, 0], 'x', 8);
      // Un filet dans le bon sens pousse tout vers l'échelle ; des godets boulonnés au bord mordent le sable en remontant.
      const runs: [number, number][] = bare ? [[left + 0.14 * u, -r * 0.3], [right - 0.14 * u, r * 0.3]] : [[right - 0.14 * u, left + 0.14 * u]];
      for (const [a, c] of runs) {
        auger(b, r * 0.9, a, c, false);
        const n = Math.max(4, Math.round(Math.abs(c - a) / (r * 0.42)));
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n;
          scoop(b, r, lerp(a, c, t), ((Math.abs(c - a) * t) / (r * 0.9 * 1.7)) * TAU, r * 0.52, i % 5 === 0 ? YELLOW : i % 2 ? CASTING : MINIUM, Math.sign(c - a) * 0.3);
        }
      }
      if (bare) return;
      // Le tourteau du bas, claveté sur l'arbre, et les rotules des paliers de l'échelle.
      b.cyl(g * 0.8, g * 0.8, W * 0.8, CASTING, [x, 0, 0], 'x', 6);
      for (const s of [-1, 1]) {
        cog(b, g * 0.92, 9, 0.07 * u, BRASS, 0, x + s * W * 0.32);
        b.add(new THREE.SphereGeometry(0.19 * u, 14, 10), CHROME, [x + s * W * 0.72, 0, 0]);
      }
      b.cyl(0.2 * u, 0.2 * u, 0.08 * u, BRASS, [x - W * 0.72 - 0.19 * u, 0, 0], 'x', 6);
    });
    this.onAxle.add(this.reel, build(92, (b) => {
      // La poutre, derrière, et ses deux flasques : ils tiennent l'arbre du rouleau.
      const [a, c] = [left, right + 0.07 * u];
      if (!bare) {
        // La poutre plonge sous l'échelle : un troisième flasque ferme le bout de l'arbre.
        const e = x - 1.02 * u;
        b.box(a - e + 0.13 * u, r * 0.2, r * 0.24, riveted(CASTING, -pitchOf(r)), [(a + e) / 2, -r * 0.5, pin.z]);
        for (const q of [a, e]) b.beam([q, r * 0.25, pin.z], [q, -r * 0.6, pin.z], 0.13 * u, CASTING);
        b.beam([e, 0, 0], [e, pin.y, pin.z], 0.12 * u, YELLOW);
        b.cyl(r * 0.26, r * 0.26, 0.13 * u, CASTING, [e, 0, 0], 'x', 9);
        // Deux cornes devant les flasques : c'est là que se boulonnent les barres des pièces.
        for (const [q, y, z] of [[a, 0.6, 1.2], [c, 1.04, 0.62]]) {
          b.beam([q, 0, 0], [q, r * y, r * z], 0.1 * u, CASTING);
          b.cyl(r * 0.15, r * 0.15, 0.2 * u, IRON, [q, r * y, r * z], 'x', 8);
        }
      }
      b.box(c - a, r * 0.2, r * 0.24, riveted(CASTING, -pitchOf(r)), [(a + c) / 2, pin.y, pin.z]);
      drawHub(b, pin, u);
      for (const [q, mat] of [[a, YELLOW], [c, metal(team, 0.45)]] as const) {
        b.beam([q, 0, 0], [q, pin.y, pin.z], 0.13 * u, mat);
        b.cyl(r * 0.3, r * 0.3, 0.15 * u, CASTING, [q, 0, 0], 'x', 9);
        b.cyl(r * 0.22, r * 0.22, 0.2 * u, BRASS, [q, 0, 0], 'x', 8);
      }
      // Une auge courte derrière la vis : ce qu'elle pousse ne s'échappe pas.
      const [k0, k1] = [left + 0.12 * u, right - 0.04 * u];
      b.shell([3.7, 4.05, 4.4, 4.72].map((t) => [k0, k1].map((q): V3 => [q, Math.cos(t) * r * 1.32, Math.sin(t) * r * 1.32])), riveted(RUSTY, -pitchOf(r)), true);
    }));

    this.hitch.frame.add(build(90, (b) => drawFrame(b, Math.min(0.25 * w, 0.95 * u), rest.clone().add(pin).sub(hinge), u, YELLOW, TAR)));
    this.onNose.add(build(80, (b) => drawChair(b, grip, Math.min(0.25 * w, 0.95 * u), hinge, low ? low.deck - 0.32 * u : -h / 2, u, YELLOW)));
    this.hoist(grip, 0.42 * u, [0, low ? low.deck - 0.2 * u : -h * 0.34, l / 2 - 0.1 * u], [0, 0, 1], 0.46);

    // L'échelle, dessinée vers -Y depuis son sommet.
    const sections = Math.round((S * 0.44) / (0.85 * u));
    this.ladder.add(build(93, (b) => {
      for (const s of [-1, 1]) {
        // En haut, chaque flanc est une fente : l'arbre du guide y coulisse. Plus bas, du treillis.
        const slot = S * 0.56;
        for (const z of [-0.15, 0.15]) b.box(0.13 * u, slot + 0.1 * u, 0.08 * u, s < 0 ? YELLOW : CASTING, [s * W * 0.66, 0.05 * u - slot / 2, z * u]);
        for (const y of [-0.42 * u, -slot]) b.box(0.15 * u, 0.2 * u, 0.4 * u, CASTING, [s * W * 0.66, y, 0]);
        truss(b, [s * W * 0.66, -slot, 0], [s * W * 0.66, -S + 0.16 * u, 0], 0.2 * u, s < 0 ? YELLOW : CASTING, sections);
        b.cyl(0.24 * u, 0.24 * u, 0.16 * u, CASTING, [s * W * 0.7, 0, 0], 'x', 9);
        b.cyl(0.26 * u, 0.26 * u, 0.15 * u, CASTING, [s * W * 0.72, -S, 0], 'x', 9);
        // Deux bras en équerre portent la tête du crible, hors du passage des godets.
        b.beam([s * W * 0.76, 0, 0], [s * W * 0.76, this.hang.y, this.hang.z - 0.1 * u], 0.1 * u, IRON);
        b.beam([s * W * 0.76, -0.62 * u, -0.06 * u], [s * W * 0.76, this.hang.y, this.hang.z * 0.8], 0.07 * u, CASTING);
      }
      // Pas de traverse là où l'arbre du chevalement passe au travers.
      for (const t of [0.42 * u / S, 0.56, 0.72, 0.88]) b.cyl(0.07 * u, 0.07 * u, W * 1.3, IRON, [0, -S * t, 0], 'x', 8);
      b.cyl(0.07 * u, 0.07 * u, W * 1.62, CHROME, [0, this.hang.y, this.hang.z], 'x', 10);
      // Le moteur, boulonné à la tête : son pignon mène la grande roue, qui mène la chaîne, qui mène le rouleau.
      const [my, mz] = [this.drive * u * 0.58, -this.drive * u * 0.815];
      b.beam([-W * 0.78, 0, 0], [-W * 0.78, my * 1.34, mz * 1.34], 0.1 * u, IRON);
      b.box(0.4 * u, 0.1 * u, 0.34 * u, CASTING, [-W * 0.78 - 0.16 * u, my * 1.36, mz * 1.36], [0.95, 0, 0]);
      b.cyl(0.22 * u, 0.22 * u, 0.46 * u, MINIUM, [-W * 0.92 - 0.35 * u, my, mz], 'x', 9);
      b.box(0.3 * u, 0.16 * u, 0.3 * u, CASTING, [-W * 0.92 - 0.3 * u, my * 1.22, mz * 1.22], [0.95, 0, 0]);
      b.cyl(0.13 * u, 0.2 * u, 0.1 * u, BRASS, [-W * 0.92 - 0.62 * u, my, mz], 'x', 10);
    }));
    this.tumbler = build(94, (b) => {
      b.cyl(g * 0.8, g * 0.8, W * 0.86, CASTING, [0, 0, 0], 'x', 6);
      for (const s of [-1, 1]) cog(b, g * 0.92, 9, 0.07 * u, BRASS, 0, s * W * 0.32);
      cog(b, 0.62 * u, 26, 0.1 * u, BRASS, Math.atan2(-0.815, 0.58) + Math.PI / 26, -W * 0.92, true);
      b.cyl(0.08 * u, 0.08 * u, W * 1.96, STEEL, [0, 0, 0], 'x', 8);
    });
    this.pinion = build(79, (b) => {
      cog(b, (0.62 * u * 9) / 26, 9, 0.12 * u, IRON, Math.atan2(-0.815, 0.58) + Math.PI);
      b.cyl(0.05 * u, 0.05 * u, 0.3 * u, STEEL, [-0.08 * u, 0, 0], 'x', 8);
    });
    this.pinion.position.set(-W * 0.92, this.drive * u * 0.58, -this.drive * u * 0.815);
    this.ladder.add(this.tumbler, this.pinion);
    const loop = 2 * S + TAU * g;
    this.count = Math.round(loop / (0.86 * u));
    const chainlink = loop / this.count;
    const b = new Batch(seeded(95));
    const [deep, tall] = [0.46 * u, 0.42 * u];
    b.box(W, tall, 0.045 * u, MINIUM, [0, 0, deep], [-0.16, 0, 0]);
    b.box(W, 0.045 * u, deep, MINIUM, [0, -tall * 0.5, deep * 0.52]);
    b.box(W, tall * 0.8, 0.04 * u, CASTING, [0, 0, 0.06 * u]);
    for (const s of [-1, 1]) {
      b.box(0.04 * u, tall * 0.94, deep, MINIUM, [s * W * 0.5, 0, deep * 0.52]);
      b.box(0.07 * u, chainlink * 1.02, 0.09 * u, IRON, [s * W * 0.32, 0, 0]);
      b.cyl(0.075 * u, 0.075 * u, 0.12 * u, STEEL, [s * W * 0.32, chainlink * 0.5, 0], 'x', 5);
    }
    for (const q of [-0.34, 0, 0.34]) b.box(W * 0.13, 0.18 * u, 0.05 * u, TOOTH, [q * W, tall * 0.56, deep + 0.03 * u], [-0.16, 0, 0]);
    this.buckets = new THREE.InstancedMesh(b.geometry(), this.clods.mesh.material, this.count);
    this.buckets.castShadow = this.buckets.receiveShadow = true;
    this.buckets.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -S / 2, 0), S);
    this.ladder.add(this.buckets);

    const T = (this.table = from.distanceTo(to) + 0.5 * u * (bin ? 0.4 : 1));
    this.sieve = build(96, (b) => sieve(b, W * (bin ? 0.62 : 0.8), T, u));
    this.shoe = build(78, (b) => drawShoe(b, W * 0.66, 0.13 * u, 0.38 * u, 0.62 * u, u));
    this.onBody.add(this.ladder, this.sieve, this.shoe, build(97, (b) => {
      // Le chevalement : un arbre qui passe entre les deux brins de la chaîne et porte le guide, tenu par une chaise plantée dans le bordé.
      const [near, off] = [x + 1.0 * u, x - 0.92 * u];
      const { y, z } = guide;
      b.cyl(0.085 * u, 0.085 * u, near - off + 0.5 * u, CHROME, [(near + off) / 2 + 0.2 * u, y, z], 'x', 8);
      b.cyl(0.17 * u, 0.17 * u, 0.1 * u, BRASS, [off, y, z], 'x', 6);
      for (const q of [near, near + 0.3 * u]) drawBearing(b, [q, y, z], u);
      const side = -w * 0.44;
      const rim = up ? plan.deck! : low ? low.deck : Math.min(h * 0.4, plan.deck ?? Infinity);
      const seat = near + 0.15 * u;
      b.box(0.5 * u, 0.12 * u, 0.42 * u, CASTING, [seat, y - 0.24 * u, z]);
      root(b, grip, [seat, y - 0.2 * u, z], [side, rim, z - 0.5 * u], 0.2 * u, YELLOW, 1.8 * u);
      root(b, grip, [seat, y - 0.2 * u, z], [side, rim, z - (plan.gap ? 1.05 : 1.5) * u], 0.14 * u, IRON, 1.8 * u);
      root(b, grip, [seat, y - 0.2 * u, z], [side + 0.7 * u, rim, z - 0.9 * u], 0.12 * u, CASTING, 1.8 * u);
    }));
    // Le galet du bord de la trémie, sur ses deux chandelles : le crible roule dessus.
    this.onBody.add(build(77, (b) => {
      if (bin) drawChute(b, grip, mouth);
      const way = to.clone().sub(from).setY(0).normalize();
      for (const s of [-1, 1]) {
        const p: V3 = [to.x + s * way.z * 0.62 * u, to.y - 0.2 * u, to.z - s * way.x * 0.62 * u];
        root(b, grip, p, wall(mouth, p), 0.1 * u, s < 0 ? YELLOW : IRON, 0.9 * u, wall(mouth, p));
        b.cyl(0.11 * u, 0.11 * u, 0.1 * u, CASTING, p, [0, Math.atan2(way.x, way.z), Math.PI / 2], 10);
      }
      b.cyl(0.07 * u, 0.07 * u, 1.3 * u, CHROME, [to.x, to.y - 0.2 * u, to.z], [0, Math.atan2(way.x, way.z), Math.PI / 2], 8);
    }));

    this.front = new Sheets(r);
    berm(this.front, r, wide, 98);
    this.onAxle.add(this.front.build());
    const s = (this.side = new Sheets(r));
    const cols = [-0.5, -0.17, 0.17, 0.5];
    // Le godet se vide, le lit s'amincit, le reste tombe au travers.
    s.add([[top.y + 0.62 * u, top.z - g * 0.6], [top.y + 0.5 * u, top.z - g - 0.35 * u], [from.y + 0.08 * u, from.z - 0.12 * u]].map(([y, z]) => cols.map((q): V3 => [x + q * W * 0.9, y, z])), [1, 1.2, 1.1], 0.8, 0);
    const ground = -ride - r * 0.2;
    const wet = (this.wet = new Sheets(r));
    rain(wet, from, to, W * 0.8, u, ground);
    // L'échelle fuit tout du long.
    s.curtain([0.12, 0.35, 0.6, 0.85].map((t): V3 => [x, lerp(top.y, foot.y, t) - 0.2 * u, lerp(top.z, foot.z, t) - 0.3 * u]), ground, 0.62);
    this.onBody.add((this.dump = s.build()), (this.rain = wet.build()));
    this.rain.matrixAutoUpdate = false;
  }

  /** Entraxe du moteur et de la grande roue, en u. */
  private get drive() {
    return 0.62 * (1 + 9 / 26);
  }

  protected work({ dt, time, speed, pour, busy, axle }: Work) {
    const { r, plan, ladder, top, from, top0, from0, long: S, half: g, count, dummy, low, end } = this;
    const { u } = plan;
    const idle = 0.5 / u ** 0.4;
    const drive = this.transport(dt, speed, this.ladderFlow.loaded || this.tableFlow.loaded);
    const turn = ((drive * 0.55) / r + idle * 2 + busy * 2) * dt;
    // Tout remonte par devant. Le rouleau et l'échelle ont le même arbre : la chaîne avance de ce que tourne le tourteau.
    this.spun -= turn;
    const moved = turn * g;
    this.run += moved;
    this.reel.rotation.x = this.tumbler.rotation.x = this.spun;
    this.pinion.rotation.x = (-this.spun * 26) / 9;
    this.front.update(dt, moved * 2.4, pour);
    const climb = S + 1.45 * g;
    this.ladderFlow.advance(moved / climb, pour);
    const tipping = this.ladderFlow.at(1);
    this.tableFlow.advance(moved * 0.55 / this.table, tipping);
    this.discharge = this.tableFlow.at(0.14);
    this.metal = this.tableFlow.at(1);
    this.side.update(dt, moved * 2, tipping);
    this.wet.update(dt, moved * 2, this.discharge);

    thread(ladder, this.shoe, this.foot.set(this.x, 0, 0).applyMatrix4(axle), this.guide, S, top);
    from.copy(this.hang).applyMatrix4(ladder.matrix);
    low.copy(this.to);
    // Le rideau suit la tête, et finit toujours au bord de la trémie.
    this.dump.position.subVectors(top, top0);
    const [deep, tilt] = [(from.z - low.z) / (from0.z - this.to.z), (from.y - from0.y) / (from0.z - this.to.z)];
    this.rain.matrix.set(1, 0, 0, 0, 0, 1, tilt, -tilt * this.to.z, 0, 0, deep, low.z - deep * this.to.z, 0, 0, 0, 1);
    this.rain.matrixWorldNeedsUpdate = true;

    const loop = 2 * S + TAU * g;
    for (let i = 0; i < count; i++) {
      const s = wrap(i / count + this.run / loop) * loop;
      const a = onLoop(s, S, g, dummy);
      const { y, z } = dummy.position;
      dummy.updateMatrix();
      this.buckets.setMatrixAt(i, dummy.matrix);
      if (s > S + 2 * g) continue;
      // Pleins à la montée, vides après le tourteau.
      const full = Math.min(1, this.ladderFlow.at(Math.min(1, s / climb)) * 1.7) * smoothstep(s, 0, 0.5 * u) * (1 - smoothstep(a, 0.9, 2));
      const [oy, oz] = [y + Math.cos(a) * 0.2 * u + Math.sin(a) * 0.27 * u, z - Math.sin(a) * 0.2 * u + Math.cos(a) * 0.27 * u];
      for (const q of [-0.23, 0.23]) this.clods.put(i * 2 + (q > 0 ? 1 : 0), q * u, oy, oz, i, i * 2 + q, 0, full * 0.52 * u, ladder.matrix);
      const iron = smoothstep(0.25 + busy * 0.75 - wrap(i * 0.618), -0.1, 0.1);
      this.scraps.put(i, (wrap(i * 0.37) - 0.5) * 0.5 * u, oy + Math.cos(a) * 0.14 * u, oz - Math.sin(a) * 0.14 * u, i * 2 - a, i, 0.6, full * 0.55 * u * iron, ladder.matrix);
    }
    this.buckets.instanceMatrix.needsUpdate = true;

    // Le crible va et vient dans sa longueur, sur son galet.
    const lie = this.lie.subVectors(low, from).normalize();
    const shake = Math.sin(time * 34) * 0.035 * u;
    lay(this.sieve, from, low);
    this.sieve.position.addScaledVector(lie, shake);
    const T = this.table;
    end.copy(from).addScaledVector(lie, T);
    // La ferraille sautille sur le crible jusqu'à la trémie ; les mottes y fondent.
    for (let i = 0; i < 12; i++) {
      const t = spread(i, (this.run * 0.55) / T);
      const hop = Math.abs(Math.sin(time * 9 + i * 2.1)) * 0.16 * u;
      const size = 0.46 * u * this.some(i, 12, busy, this.tableFlow.at(t)) * Math.min(1, t * 12, (1 - t) * 12);
      this.scraps.put(i, lerp(from.x, end.x, t) + (wrap(i * 0.37) - 0.5) * 0.66 * u, lerp(from.y, end.y, t) + 0.16 * u + hop, lerp(from.z, end.z, t), i + time * 3, i * 2, time * 2 + i, size);
    }
    for (let i = 0; i < 14; i++) {
      const t = spread(i + 30, (this.run * 0.55) / T);
      const size = 0.36 * u * (1 - t) * Math.min(1, t * 14, this.tableFlow.at(t) * 1.5);
      this.clods.put(i, lerp(from.x, end.x, t) + (wrap(i * 0.53) - 0.5) * 0.7 * u, lerp(from.y, end.y, t) + 0.14 * u + Math.abs(Math.sin(time * 11 + i)) * 0.07 * u, lerp(from.z, end.z, t), i, i + time, 0, size);
    }
  }

  sweep(note: (o: THREE.Object3D) => void) {
    const { top0, from0, to, hitch: { hinge }, x, long, foot, plan: { u } } = this;
    const box = (a: THREE.Vector3, b: THREE.Vector3, wide: number, thick: number) => {
      const o = build(99, (batch) => batch.box(wide * u, a.distanceTo(b), thick * u, IRON, [0, -a.distanceTo(b) / 2, 0]));
      aim(o, a, b);
      note(o);
    };
    // L'échelle monte et descend dans son guide ; le crible suit sa tête.
    const way = top0.clone().sub(this.guide).normalize();
    foot.copy(top0).addScaledVector(way, -long).setX(x);
    box(top0.clone().addScaledVector(way, 1.4 * u), foot, 2.1, 2);
    for (const up of [-1, 0, 1.2]) box(from0.clone().addScaledVector(way, up * u), to, 1.2, 0.6);
    // Le timon, sous le nez.
    box(hinge.clone().setY(hinge.y + 0.9 * u), hinge.clone().setY(hinge.y - 0.6 * u), 2.2, 1.2);
  }

  exit(_axle: THREE.Matrix4, out: THREE.Vector3) {
    if (!this.onBody.visible) return out.set(wobble(Math.random) * this.plan.u, this.r, -this.r * 0.4).applyMatrix4(_axle);
    return out.copy(this.end).setY(this.end.y + 0.2 * this.plan.u);
  }

  spill(axle: THREE.Matrix4, out: THREE.Vector3) {
    if (!this.onBody.visible) return out.set(wobble(Math.random) * this.plan.w, this.r * Math.random(), -this.r * 1.2).applyMatrix4(axle);
    out.lerpVectors(this.from, this.end, Math.random() ** 1.5);
    return out.setY(lerp(-this.plan.mount.ride, out.y, Math.random() * 0.8));
  }
}

/** Pattes : des roues à palettes jettent le sable sur deux cribles en V ; une benne monte le reste
 * tout en haut, sur un dernier crible : le sable retombe devant le fourneau, le métal finit dedans. */
export class Cribles extends Filter {
  readonly hitch: Hitch;
  private reel: THREE.Group;
  private tables: THREE.Group[];
  private skip: THREE.Group;
  /** Le treuil, en haut de la voie : son tambour enroule la corde de la benne. */
  private sheave: THREE.Group;
  private rope: THREE.Group;
  /** La voie : raide, posée sur le timon, elle coulisse dans un guide au nez de la caisse. */
  private ramp = new THREE.Group();
  private shoe: THREE.Group;
  private sheets: Sheets;
  private sieve: THREE.Group;
  private tall: Sheets;
  private rain: THREE.Mesh;
  /** Pied de la voie dans le repère du timon, guide sur la caisse, tête du moment. */
  private heel: THREE.Vector3;
  private guide: THREE.Vector3;
  private top = new THREE.Vector3();
  private top0 = new THREE.Vector3();
  private long: number;
  private table: number;
  private hang: THREE.Vector3;
  private from0: THREE.Vector3;
  private from = new THREE.Vector3();
  private to: THREE.Vector3;
  private low = new THREE.Vector3();
  private end = new THREE.Vector3();
  private lie = new THREE.Vector3();
  private foot = new THREE.Vector3();
  /** Sable encore sur le crible du haut. */
  private heap = 0;
  private stock = 0;
  private cargo = 0;
  private delivered = 0;
  private lowerFlow = 0;
  private skipBody = new THREE.Matrix4();
  private near: number;
  private far: number;
  private hx: number;
  private base: number;
  /** Bords avant et arrière des cribles. */
  private rim: [number, number];
  private cycle = 0.1;
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(plan: Plan, r: number, wide: number, ahead: number, team: string, grip: Grip) {
    super(plan, r, wide, 62, 48);
    const { h, l, u, mount } = plan;
    const ride = mount.ride - (plan.lift ?? 0);
    const rest = new THREE.Vector3(0, -ride + r * 0.62, ahead);
    const pin = new THREE.Vector3(0, -r * 0.2, -r * 1.5);
    // Sous le ventre il y a de la place : le timon part de loin, le tambour reste presque à plat.
    const hinge = new THREE.Vector3(0, Math.max(-h / 2 - 0.72 * u, rest.y + 0.3 * u), plan.gap && plan.stock ? seam(plan.stock) + plan.gap / 2 + 0.78 * u : Math.min(ahead - 3.7 * u, l / 2 - 1.2 * u));
    const low = chassis(plan);
    const bin = low || plan.gap;
    const belly = low ? low.deck - 0.32 * u : -h / 2;
    // Pied de la voie : devant la goulotte.
    const step = low ? low.front + 1.3 * u : l / 2 + (plan.gap ? 0.65 : 0.2) * u;
    this.hitch = new Hitch(hinge, rest, pin, [0.22, 0.3], 0.22);
    const reach = rest.clone().sub(hinge);
    // La voie passe entre les hanches : les fourches des pattes avant tournent juste à côté.
    const hx = (this.hx = -0.42 * u);
    const near = (this.near = 0.68 * u);
    const far = (this.far = wide * 0.47);
    const [z0, z1] = (this.rim = [-0.95 * r, -2.15 * r]);
    const D = z0 - z1;
    this.base = 1.12 * u;

    this.reel = build(101, (b) => {
      b.cyl(r * 0.18, r * 0.18, wide * 1.03, STEEL, [0, 0, 0], 'x', 10);
      const n = Math.max(4, Math.round(wide / (r * 1.6)));
      const pitch = (wide * 0.96) / n;
      for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * wide * 0.96;
        b.add(new THREE.TorusGeometry(r * 0.86, r * 0.07, 5, 20), i % 4 === 1 ? YELLOW : CASTING, [x, 0, 0], [0, Math.PI / 2, 0]);
        for (let k = 0; k < 3; k++) b.box(r * 0.09, r * 1.7, r * 0.12, RUSTY, [x, 0, 0], [(k * Math.PI) / 3 + i * 0.35, 0, 0]);
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) b.at(placed([((i + 0.5) / n - 0.5) * wide * 0.96, 0, 0], [(k * Math.PI) / 3 + i * 0.35, 0, 0]), () => {
        // Palette courbe, dentée au bout, creuse du côté où elle avance.
        b.box(pitch * 0.94, r * 0.36, r * 0.07, (i + k) % 4 ? RUSTY : MINIUM, [0, r * 0.76, 0]);
        b.box(pitch * 0.94, r * 0.26, r * 0.07, (i + k) % 4 ? CASTING : MINIUM, [0, r * 0.98, -r * 0.07], [-0.5, 0, 0]);
        for (const q of [-0.36, -0.12, 0.12, 0.36]) b.box(pitch * 0.09, r * 0.22, r * 0.08, TOOTH, [q * pitch, r * 1.14, -r * 0.17], [-0.7, 0, 0]);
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
        // Les coupelles qui coiffent les ressorts.
        for (const t of [0.14, 0.86]) for (const z of [-0.5, 0.5]) b.cyl(0.19 * r, 0.19 * r, 0.09 * r, BRASS, [(t - 0.5) * L * s, -0.14 * r, z * D], 'y', 10);
      }));
      table.position.set((a + c) / 2, 0, (z0 + z1) / 2);
      return table;
    });

    this.onAxle.add(this.reel, ...this.tables, build(104, (b) => {
      const { y, z: back } = pin;
      b.box(wide * 1.04, r * 0.2, r * 0.24, riveted(CASTING, -pitchOf(r)), [0, y, back]);
      drawHub(b, pin, u);
      for (const s of [-1, 1]) {
        b.beam([s * wide * 0.51, 0, 0], [s * wide * 0.51, y, back], r * 0.17, s > 0 ? metal(team, 0.45) : YELLOW);
        b.cyl(r * 0.28, r * 0.28, 0.14 * u, CASTING, [s * wide * 0.51, 0, 0], 'x', 14);
        b.cyl(r * 0.22, r * 0.22, 0.2 * u, BRASS, [s * wide * 0.51, 0, 0], 'x', 8);
        // Des potences sur la poutre, un ressort à chaque bout : le crible danse dessus.
        const [a, c] = [hx + s * near, s * far];
        for (const t of [0.14, 0.86]) {
          const x = lerp(a, c, t);
          const seat = this.height(x) - r * 0.58;
          b.beam([x, y, back], [x, seat - r * 0.3, back], r * 0.17, t > 0.5 ? YELLOW : IRON);
          for (const z of [z0, z1]) {
            b.beam([x, seat - r * 0.42, back], [x, seat, z], r * 0.11, CASTING);
            b.cyl(r * 0.2, r * 0.2, r * 0.07, CASTING, [x, seat, z], 'y', 10);
            for (let k = 0; k < 4; k++) b.add(new THREE.TorusGeometry(r * 0.13, r * 0.03, 4, 9), STEEL, [x, seat + r * (0.07 + k * 0.095), z], [Math.PI / 2 + 0.15, 0, 0]);
          }
        }
      }
    }));

    // La voie : deux rails tout droits, puis une crosse vers l'arrière où la benne bascule.
    this.heel = reach.clone().add(new THREE.Vector3(hx, -0.02 * u, step - ahead));
    const foot = this.heel.clone().add(hinge);
    const mouth = chute(plan, hx, foot.z - 0.85 * u, 0.5 * u);
    // Sur un soufflet, la benne vide droit dans la goulotte : pas de crible en haut.
    const to = (this.to = bin ? new THREE.Vector3(...mouth.intake.at) : brim(mouth, new THREE.Vector3(hx, 0, foot.z - 0.72 * u)));
    to.y += bin ? 0.5 * u : 0.1 * u;
    this.guide = new THREE.Vector3(hx, Math.max(low ? low.deck + 0.2 * u : 0.12 * h, foot.y + 2.6 * u), foot.z);
    this.top0.set(hx, to.y + 0.8 * u, foot.z);
    const S = (this.long = this.top0.y - foot.y);
    this.hang = new THREE.Vector3(0, -0.1 * u, -0.72 * u);
    const from = (this.from0 = this.hang.clone().add(this.top0));
    const [rail, bend] = [0.37 * u, this.bend * u];
    const crest = 1.75;
    // La cornière n'est là que où le guide la pince.
    const fin = this.top0.y - this.guide.y + 1.4 * u;

    this.hitch.frame.add(build(100, (b) => {
      const at = reach.clone().add(pin);
      drawFrame(b, 0.5 * u, at, u, YELLOW, TAR);
      // La potence qui porte la voie, à côté du pivot.
      const { x, y, z } = this.heel;
      b.beam([0, at.y, at.z - 0.22 * u], [x, y - 0.14 * u, z], 0.18 * u, CASTING);
      b.box(1.06 * u, 0.12 * u, 0.2 * u, CASTING, [x, y - 0.14 * u, z]);
      for (const s of [-1, 1]) b.cyl(0.13 * u, 0.13 * u, 0.1 * u, IRON, [x + s * 0.52 * u, y, z], 'x', 12);
      b.cyl(0.06 * u, 0.06 * u, 1.2 * u, CHROME, [x, y, z], 'x', 10);
    }));
    this.onNose.add(build(80, (b) => drawChair(b, grip, 0.5 * u, hinge, belly, u, YELLOW, undefined, plan.gap ? 0.2 * u : undefined)));
    // Avec un soufflet, le timon est trop court pour des vérins.
    if (!plan.gap) this.hoist(grip, 0.3 * u, [0, belly, hinge.z + 1.7 * u], [0, -1, 0], 0.36);

    this.ramp.add(build(105, (b) => {
      for (const s of [-1, 1]) {
        const mat = s < 0 ? YELLOW : CASTING;
        b.box(0.12 * u, S + 0.12 * u, 0.12 * u, mat, [s * rail, -S / 2, 0]);
        // Une cornière en dehors, que les galets du guide pincent.
        b.box(0.14 * u, fin, 0.05 * u, IRON, [s * (rail + 0.12 * u), -fin / 2, 0]);
        const n = 6;
        const arc = (i: number): V3 => [s * rail, bend * Math.sin((i / n) * crest), bend * (Math.cos((i / n) * crest) - 1)];
        for (let i = 0; i < n; i++) b.beam(arc(i), arc(i + 1), 0.12 * u, mat);
        // Le crible tient à deux bras de chaque côté.
        if (!bin) for (const [y, size] of [[-0.7, 0.1], [-0.1, 0.09]]) b.beam([s * 0.62 * u, y * u, 0], [s * 0.62 * u, this.hang.y, this.hang.z - 0.1 * u], size * u, IRON);
        // Le portique du treuil.
        b.beam([s * 0.62 * u, -0.8 * u, 0], [s * 0.62 * u, bend + 1.1 * u, 0], 0.12 * u, YELLOW);
        for (const y of [-0.75, -0.08]) b.beam([s * rail, y * u, 0], [s * 0.66 * u, y * u, 0], 0.1 * u, CASTING);
        b.cyl(0.14 * u, 0.14 * u, 0.16 * u, CASTING, [s * 0.62 * u, bend + 1.1 * u, 0], 'x', 12);
      }
      if (!bin) b.cyl(0.06 * u, 0.06 * u, 1.4 * u, CHROME, [0, this.hang.y, this.hang.z], 'x', 10);
      const n = Math.round(S / (0.44 * u));
      for (let i = 0; i < n; i++) b.box(2 * rail, 0.07 * u, 0.05 * u, i % 3 ? RUSTY : IRON, [0, (-S * (i + 0.5)) / n, -0.09 * u]);
      // Le moteur du treuil, au bout de son arbre.
      b.cyl(0.2 * u, 0.2 * u, 0.42 * u, MINIUM, [0.95 * u, bend + 1.1 * u, 0], 'x', 14);
      b.cyl(0.24 * u, 0.24 * u, 0.08 * u, CASTING, [0.75 * u, bend + 1.1 * u, 0], 'x', 14);
    }));
    this.skip = build(106, (b) => {
      // Ouverte vers le haut de la voie. Ses quatre galets roulent sur les rails.
      const [a, t, d] = [0.55 * u, 0.72 * u, 0.46 * u];
      const z = 0.1 * u;
      b.box(a, t, 0.06 * u, riveted(MINIUM, -0.12 * u), [0, 0, z + d]);
      b.box(a, t * 0.9, 0.06 * u, CASTING, [0, -0.03 * u, z]);
      b.box(a, 0.06 * u, d, CASTING, [0, -t / 2, z + d / 2]);
      for (const s of [-1, 1]) {
        b.box(0.05 * u, t * 0.95, d * 0.98, MINIUM, [s * a * 0.5, 0, z + d / 2]);
        for (const y of [-this.step, this.step]) b.cyl(0.11 * u, 0.11 * u, 0.09 * u, STEEL, [s * rail, y * u, 0.175 * u], 'x', 12);
      }
      for (const y of [-this.step, this.step]) b.cyl(0.04 * u, 0.04 * u, rail * 2, IRON, [0, y * u, 0.175 * u], 'x', 6);
      // La barre où s'accroche la corde.
      b.cyl(0.04 * u, 0.04 * u, a, CHROME, [0, this.bar[0] * u, this.bar[1] * u], 'x', 8);
      b.box(a * 1.05, 0.08 * u, 0.08 * u, metal(team, 0.4), [0, t * 0.5, z + d]);
    });
    this.sheave = build(107, (b) => {
      const g = this.drum * u;
      b.cyl(g, g, 0.5 * u, RUBBER, [0, 0, 0], 'x', 16);
      for (const s of [-1, 1]) {
        b.cyl(g * 1.42, g * 1.42, 0.05 * u, s < 0 ? BURNT : BRASS, [s * 0.27 * u, 0, 0], 'x', 20);
        for (let i = 0; i < 3; i++) b.box(0.05 * u, g * 2.7, 0.07 * u, CASTING, [s * 0.31 * u, 0, 0], [i * 1.047, 0, 0]);
      }
      b.cyl(0.07 * u, 0.07 * u, 1.5 * u, CHROME, [0, 0, 0], 'x', 8);
    });
    this.sheave.position.set(0, bend + 1.1 * u, 0);
    this.rope = build(108, (b) => b.cyl(0.035 * u, 0.035 * u, 1, RUBBER, [0, -0.5, 0], 'y', 5));
    this.ramp.add(this.sheave, this.skip, this.rope);
    this.shoe = build(109, (b) => drawShoe(b, rail + 0.155 * u, 0.12 * u, 0.05 * u, 0.6 * u, u));
    this.onBody.add(this.ramp, this.shoe, build(103, (b) => {
      // La console du guide, au nez de la caisse : elle passe derrière la voie.
      const { x, y, z } = this.guide;
      const back = z - 0.42 * u;
      for (const s of [-1, 1]) {
        const q = x + s * 0.82 * u;
        drawBearing(b, [q, y, z], u);
        b.beam([q, y, z + 0.04 * u], [q, y, back - 0.06 * u], 0.15 * u, s < 0 ? YELLOW : CASTING);
        root(b, grip, [q, y, back], [q * 0.8, y - 0.5 * u, back - 0.8 * u], 0.13 * u, IRON, 2 * u, [q * 0.6, y - 0.4 * u, l * 0.3]);
        root(b, grip, [q, y, back], [q * 0.8, y + 0.4 * u, back - 0.8 * u], 0.11 * u, CASTING, 2 * u, [q * 0.6, y, l * 0.3]);
      }
      b.beam([x - 0.9 * u, y, back], [x + 0.9 * u, y, back], 0.16 * u, riveted(YELLOW, -0.12 * u));
    }));
    const W = 0.72 * u;
    const T = (this.table = from.distanceTo(to) + (bin ? 0 : 0.3 * u));
    this.sieve = build(110, (b) => sieve(b, W, T, u));
    this.sieve.visible = !bin;
    this.onBody.add(this.sieve);
    this.onBody.add(build(111, (b) => {
      if (bin) return drawChute(b, grip, mouth);
      const way = to.clone().sub(from).setY(0).normalize();
      const turn: V3 = [0, Math.atan2(way.x, way.z), Math.PI / 2];
      for (const s of [-1, 1]) {
        const p: V3 = [to.x + s * way.z * 0.6 * u, to.y - 0.2 * u, to.z - s * way.x * 0.6 * u];
        root(b, grip, p, wall(mouth, p), 0.1 * u, s < 0 ? YELLOW : IRON, 0.9 * u, wall(mouth, p));
        b.cyl(0.11 * u, 0.11 * u, 0.1 * u, CASTING, p, turn, 10);
      }
      b.cyl(0.07 * u, 0.07 * u, 1.25 * u, CHROME, [to.x, to.y - 0.2 * u, to.z], turn, 12);
    }));
    this.tall = new Sheets(r);
    const [roof, lip] = [(plan.cut === undefined ? Math.min(h * 0.5, plan.deck ?? Infinity) : plan.deck!) + 0.15 * u, l / 2 + 0.02 * u];
    rain(this.tall, from, to, W, u, roof);
    // Le sable propre glisse du toit et tombe devant le nez, derrière la voie.
    for (const [z, dense] of [[lip, 1.1], [lip - 0.1 * u, 0.8]]) this.tall.curtain([-0.5, -0.17, 0.17, 0.5].map((q): V3 => [hx + q * 0.75 * u, roof, z - 0.3 * u]), -ride - r * 0.2, dense, [-0.2 * u, 0, 0.3 * u], 0.62);
    this.onBody.add((this.rain = this.tall.build()));
    this.rain.visible = !bin;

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

  /** En u : rayon de la crosse, du tambour du treuil, demi-écart des galets de la benne, et place de sa barre. */
  private get bend() { return 0.46; }
  private get drum() { return 0.26; }
  private get step() { return 0.24; }
  private get bar(): readonly [number, number] { return BAR; }

  /** Hauteur des cribles : en V, le creux au-dessus de la benne. */
  private height(x: number) {
    return this.base + Math.max(0, Math.abs(x - this.hx) - this.near) * 0.27;
  }

  /** Un point de la voie, à `d` mètres du pied, dans le repère de la voie. */
  private rail(d: number, out: THREE.Vector3) {
    const bend = this.bend * this.plan.u;
    const over = d - this.long;
    if (over <= 0) return out.set(0, over, 0);
    const a = over / bend;
    return out.set(0, bend * Math.sin(a), bend * (Math.cos(a) - 1));
  }

  protected work({ dt, time, speed, pour, busy, axle, frame }: Work) {
    const { r, plan, hx, skip, near, far, rim: [z0, z1], from, from0, low, p, q, ramp } = this;
    const { u } = plan;
    const idle = 0.5 / u ** 0.4;
    const turn = ((speed * 0.6) / r + idle * 2 + busy * 2) * dt;
    // Les palettes remontent par devant et jettent par-dessus, vers les cribles.
    this.spun -= turn;
    this.run += (speed * 0.12 + (0.5 + busy * 0.8) * Math.sqrt(u)) * dt;
    this.reel.rotation.x = this.spun;
    this.sheets.update(dt, turn * r * 0.5, pour);
    this.tables.forEach((t, i) => {
      const a = time * 27 + i * Math.PI;
      const s = i ? 1 : -1;
      t.rotation.z = Math.sin(a) * 0.006;
      t.position.y = (this.height(hx + s * near) + this.height(s * far)) / 2 + Math.sin(a) * 0.04 * r;
    });

    for (let i = 0; i < 30; i++) {
      // Mottes jetées par-dessus le rouleau.
      const t = wrap(i * 0.61803 - this.spun * 0.16);
      const side = i % 2 ? 1 : -1;
      const x = lerp(hx + side * near, side * far * 0.96, wrap(i * 0.37));
      this.clods.put(i, x, lerp(0.7 * r, this.height(x) + 0.2 * r, t) + Math.sin(Math.PI * t) * 0.8 * r, lerp(0.4 * r, z1 * 0.8, t), i - t * 6, i * 2, t * 3, 0.36 * r * Math.min(1, pour * 1.4) * Math.min(1, t * 6, (1 - t) * 5), axle);
    }
    for (let i = 0; i < 22; i++) {
      // Le métal descend les cribles par petits bonds, et saute dans la benne.
      const side = i % 2 ? 1 : -1;
      const t = spread(i, (this.run * 0.6) / far);
      const x = lerp(side * far * 0.92, hx + side * 0.12 * u, t);
      const fall = Math.max(0, near - Math.abs(x - hx)) / near;
      this.scraps.put(i, x, this.height(x) + (0.2 + 0.35 * Math.abs(Math.sin(time * 9 + i * 2.3))) * r - fall * fall * 0.6 * u, lerp(lerp(z0, z1, 0.15 + 0.7 * wrap(i * 0.53)), -1.35 * u, fall), i + time * 3, i * 2, time * 2 + i, 0.58 * r * this.some(i, 22, busy, pour) * Math.min(1, t * 8, (1 - t) * 10), axle);
    }

    // La voie suit le timon et monte ou descend dans son guide.
    thread(ramp, this.shoe, this.foot.copy(this.heel).applyMatrix4(frame), this.guide, this.long, this.top);

    // La benne : elle se remplit, grimpe, bascule sur la crosse, redescend.
    const step = (dt * (0.2 + 0.16 * busy + Math.min(0.08, speed * 0.02))) / u ** 0.3;
    this.stock = Math.min(1, this.stock + pour * step * 1.6);
    this.cycle = wrap(this.cycle + step);
    const c = this.cycle;
    if (c < step) this.cargo = 0;
    if (c < 0.18) {
      this.cargo = Math.min(1, this.cargo + this.stock);
      this.stock = 0;
    }
    const t = smoothstep(c, 0.18, 0.58) - smoothstep(c, 0.72, 0.98);
    const [start, stop] = [(plan.gap || plan.lift ? 1.35 : 0.8) * u, this.long + 1.45 * this.bend * u];
    const d = lerp(start, stop, t);
    this.rail(d - this.step * u, p);
    this.rail(d + this.step * u, q);
    // Ses deux essieux restent sur les rails : c'est la voie qui la fait basculer.
    skip.rotation.x = Math.atan2(q.z - p.z, q.y - p.y);
    skip.position.addVectors(p, q).multiplyScalar(0.5);
    skip.updateMatrix();
    // La corde part du tambour en le frôlant, et finit sur la barre.
    const g = this.drum * u;
    p.set(0, BAR[0] * u, BAR[1] * u).applyMatrix4(skip.matrix);
    const { position: hub } = this.sheave;
    const [dy, dz] = [p.y - hub.y, p.z - hub.z];
    const span = Math.hypot(dy, dz);
    const at = Math.atan2(dz, dy) - Math.acos(Math.min(1, g / span));
    q.set(0, hub.y + Math.cos(at) * g, hub.z + Math.sin(at) * g);
    aim(this.rope, q, p);
    const out = q.distanceTo(p);
    this.rope.scale.y = Math.max(0.01, out);
    this.sheave.rotation.x = out / g + at;
    // Le reste se compte depuis la caisse.
    this.skipBody.multiplyMatrices(ramp.matrix, skip.matrix);
    from.copy(this.hang).applyMatrix4(ramp.matrix);
    // Chaque motte sort par la lèvre de la benne, puis tombe sur le crible.
    const load = this.cargo * smoothstep(c, 0.02, 0.16);
    for (let i = 0; i < 11; i++) {
      const drop = clamp((c - 0.55 - i * 0.006) / 0.08, 0, 1);
      if (drop >= 1 || load === 0) continue;
      const x = (wrap(i * 0.618) - 0.5) * 0.36 * u;
      const slide = smoothstep(drop, 0, 0.4);
      p.set(x, lerp(-0.1 + wrap(i * 0.37) * 0.38, 0.43, slide) * u, (0.22 + wrap(i * 0.77) * 0.24) * u).applyMatrix4(this.skipBody);
      const fall = Math.max(0, (drop - 0.4) / 0.6);
      p.x = lerp(p.x, from.x + x, fall);
      p.y = lerp(p.y, from.y + 0.1 * u, fall * fall);
      p.z = lerp(p.z, from.z, fall);
      const swarm = i % 2 ? this.scraps : this.clods;
      swarm.put(i, p.x, p.y, p.z, i * 2 + skip.rotation.x - drop * 3, i, i * 3, load * 0.36 * u * Math.min(1, (1 - drop) * 6));
    }
    this.heap *= Math.exp(-dt * 1.5);
    if (c > 0.61 && c < 0.7) this.heap = Math.min(1, this.heap + this.cargo * step / 0.09);
    this.tall.update(dt, 0.5 * u * dt, this.heap);
    this.lowerFlow = pour;
    this.discharge = Math.max(pour, this.rain.visible ? this.heap : 0);
    this.rain.position.y = (from.y - from0.y) * 0.5;
    low.copy(this.to);
    const lie = this.lie.subVectors(low, from).normalize();
    const shake = Math.sin(time * 31) * 0.035 * u;
    lay(this.sieve, from, low);
    this.sieve.position.addScaledVector(lie, shake);
    const end = this.end.copy(from).addScaledVector(lie, this.table);
    const since = wrap(c - 0.62);
    if (since < step) this.delivered = this.cargo;
    this.metal = this.delivered * smoothstep(since, 0.29, 0.36) * (1 - smoothstep(since, 0.54, 0.61));
    for (let i = 0; i < 9; i++) {
      // Le métal sautille jusqu'au bord et bascule dans le gueulard.
      const q = (since - i * 0.022) / 0.42;
      if (q <= 0 || q >= 1) continue;
      const [along, drop] = [Math.min(1, q / 0.85), clamp((q - 0.85) / 0.15, 0, 1)];
      this.scraps.put(i, lerp(from.x, end.x, along) + (wrap(i * 0.37) - 0.5) * 0.5 * u, lerp(from.y, end.y, along) + (0.16 + 0.18 * Math.abs(Math.sin(time * 9 + i * 2)) - drop * drop * 0.9) * u, lerp(from.z, end.z, along) - drop * 0.4 * u, i + time * 3, i * 2, time * 2 + i, 0.5 * u * this.delivered * Math.min(1, q * 12, (1 - q) * 12));
    }
  }

  sweep(note: (o: THREE.Object3D) => void) {
    const { top0, from0, to, long, hitch: { hinge }, plan: { u } } = this;
    const box = (a: THREE.Vector3, b: THREE.Vector3, wide: number, thick: number) => {
      const o = build(99, (batch) => batch.box(wide * u, a.distanceTo(b), thick * u, IRON, [0, -a.distanceTo(b) / 2, 0]));
      aim(o, a, b);
      note(o);
    };
    const foot = top0.clone().setY(top0.y - long);
    box(top0.clone().setY(top0.y + 2.6 * u), foot, 2.2, 1.9);
    for (const up of [-0.7, 0, 0.8]) box(from0.clone().setY(from0.y + up * u), to, 1.2, 0.6);
    box(hinge.clone().setY(hinge.y + 0.8 * u), hinge.clone().setY(hinge.y - 0.5 * u), 1.6, 1);
  }

  exit(axle: THREE.Matrix4, out: THREE.Vector3) {
    const { u } = this.plan;
    if (!this.onBody.visible) return out.set(this.hx + wobble(Math.random) * 0.4 * u, this.base, -1.2 * u).applyMatrix4(axle);
    return out.copy(this.end).add(this.p.set(0, 0.2 * u, wobble(Math.random) * 0.3 * u));
  }

  spill(axle: THREE.Matrix4, out: THREE.Vector3) {
    if (this.onBody.visible && this.rain.visible && Math.random() * (this.lowerFlow + 0.65 * this.heap) < 0.65 * this.heap) {
      const { h, l, u } = this.plan;
      return out.set(this.hx + wobble(Math.random) * 0.35 * u, lerp(-this.plan.mount.ride, h * 0.5, Math.random()), l / 2 + 0.05 * u);
    }
    const side = Math.random() < 0.5 ? 1 : -1;
    const x = lerp(this.hx + side * this.near, side * this.far, Math.random());
    return out.set(x, lerp(-0.6 * this.r, this.height(x), Math.random() * 0.8), lerp(this.rim[0], this.rim[1], Math.random())).applyMatrix4(axle);
  }
}
