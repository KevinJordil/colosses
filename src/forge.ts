import * as THREE from 'three';
import { stack, type Spinner } from './bodies';
import { YELLOW } from './chassis';
import type { DriveId } from './drives';
import { BRASS, cable, CHROME, gear, RUBBER, TOOTH, truss } from './machinery';
import { createModule } from './modules';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, SCRAP, type V3 } from './parts';
import { PIECES, type PieceId } from './pieces';
import { pick, seeded, wobble, type Rng } from './random';
import { anchor, BRICK, BURNT, CASTING, fangs, hatch, ladder, links, MINIUM, shack, STEEL, ZINC } from './relics';
import { SIGNS } from './signs';
import { Smith, outfit } from './smith';
import type { Berth, Skin } from './skin';
import { Struts, aim } from './struts';
import { ACROSS, belt, lever, pulley, scan, settle, survey, swivel, trim, type Arc } from './works';

const OXIDE = MINIUM;
const ARMOUR = CASTING;
const PALE = ZINC;
const COPPER = metal('#68432a', 0.6, 'brass');
const GREEN = metal('#4d6a5c', 0.72);
const LINT = metal('#5a6146', 0.6);
const COAL = matte('#141210');
const ASH = matte('#5c554c');
/** La peinture mangée par l'acide. */
const ETCHED = metal('#4d5a26', 0.9);
const ACID = metal('#3f4a3a', 0.6);

/** Échelle des pièces à chaque taille de machine. */
export const UNITS = [1, 2, 3.5];

/** Ce qui fait tourner une pièce : le temps qui passe, la route, le sprint, ou le rouleau du tambour auquel elle est soudée. */
type Pace = 'idle' | 'roll' | 'boost' | 'reel';

/** Ce qu'une pièce animée peut savoir de la machine. */
export interface Beat {
  time: number;
  dt: number;
  /** Allure, de 0 à 1,6. */
  pace: number;
  grinding: boolean;
  /** Tours que donne la route, négatifs en marche arrière. */
  road?: number;
  /** Des étincelles, à ce point du monde. */
  spark: (at: THREE.Vector3, big: boolean) => void;
}

/** Une pièce montée. */
export interface Weld {
  id: PieceId;
  group: THREE.Group;
  /** Posée sur le tambour plutôt que sur la caisse. */
  drum: boolean;
  /** Où elle est soudée, dans le repère de son porteur. */
  spot: THREE.Vector3;
  /** Rang du morceau de machine où elle est soudée. */
  owner: number;
  turntables: THREE.Object3D[];
  /** Tourelles qui savent viser. */
  guns: THREE.Object3D[];
  spinners: (Spinner & { pace: Pace })[];
  /** Sorties de flammes ; elles soufflent vers leur +Z. */
  nozzles: THREE.Object3D[];
  /** Gestes propres à la pièce : une cloche qui balance, un marteau qui frappe. */
  moves: ((b: Beat) => void)[];
  /** Ce que ses plateaux balaient : ils s'arrêtent avant de cogner un voisin. */
  arcs: Arc[];
  age: number;
}

/** Fait tourner les plateaux d'une pièce : `want` sert aux tourelles, `sway` à ce qui balaie l'horizon. */
export function turnTables(f: Weld, dt: number, sway: (k: number) => number, want: (g: THREE.Object3D, k: number) => number) {
  f.turntables.forEach((t, k) => scan(t, sway(k), Math.min(1, dt * 3)));
  f.guns.forEach((g, k) => swivel(g, want(g, k), Math.min(1, dt * 9)));
}
/** Une pièce de plus sur la machine : chaque plateau relit ce qui l'entoure. */
export const heed = (f: Weld) => f.arcs.forEach(trim);

const road = ({ road, pace }: Beat) => road ?? pace;

/** Établi d'une pièce : tout s'y dessine en mètres pour une machine de taille 1. */
class Bench {
  readonly turntables: THREE.Object3D[] = [];
  readonly guns: THREE.Object3D[] = [];
  readonly spinners: Weld['spinners'] = [];
  readonly nozzles: THREE.Object3D[] = [];
  readonly moves: Weld['moves'] = [];
  /** Ce que balaie chaque plateau : distance à l'axe, hauteur du dessous. */
  readonly sweeps: { table: THREE.Object3D; probes: [number, number][]; posts?: [number, number, number][] }[] = [];

  constructor(readonly root: THREE.Object3D, readonly rng: Rng, readonly team: string, readonly base: DriveId, private seed: number) {}

  private drawn = 0;
  /** L'avant de la machine est du côté +X sur le flanc gauche, -X sur le droit. */
  get fore() {
    return this.root.rotation.y < 0 ? 1 : -1;
  }

  /** Vérins et barres de la pièce ; à mettre à jour après ce qui les pousse. */
  struts() {
    const group = new THREE.Group();
    group.userData.loose = true;
    this.root.add(group);
    return new Struts(group, this.rng);
  }

  draw(paint: (b: Smith) => void, parent = this.root) {
    const b = new Smith(this.rng, this.seed + this.drawn++);
    paint(b);
    const object = b.build();
    parent.add(object);
    return object;
  }

  spin(p: V3, axis: Spinner['axis'], rate: number, paint: (b: Smith) => void, pace: Pace = 'idle', parent = this.root) {
    const object = this.draw(paint, parent);
    object.position.set(...p);
    // Ce qui bouge tout seul ne porte rien : le relief le sait.
    object.userData.loose = true;
    this.spinners.push({ object, axis, idle: rate, busy: 0, pace });
    return object;
  }

  /** Un plateau qui balaie l'horizon. */
  turn(p: V3 = [0, 0, 0], probes: [number, number][] = []) {
    const g = new THREE.Group();
    g.position.set(...p);
    g.userData.loose = true;
    this.root.add(g);
    this.turntables.push(g);
    if (probes.length) this.sweeps.push({ table: g, probes });
    return g;
  }

  nozzle(p: V3, yaw = 0) {
    const n = new THREE.Object3D();
    n.position.set(...p);
    n.rotation.y = yaw;
    this.root.add(n);
    this.nozzles.push(n);
  }

  /** Affût repris des grands modules, réduit. */
  /** `posts` : ce que son tube doit contourner dans la pièce elle-même, en [x, z, rayon]. */
  turret(p: V3, scale: number, yaw = 0, what: 'mitrailleuse' | 'canon' = 'mitrailleuse', posts: [number, number, number][] = []) {
    const built = createModule(what, this.seed + this.guns.length);
    built.group.scale.setScalar(scale);
    built.group.position.set(...p);
    built.group.rotation.y = yaw;
    built.turntable.userData.loose = true;
    this.root.add(built.group);
    this.guns.push(built.turntable);
    // Le tube, vu de l'axe : il ne doit rien faucher en visant.
    const [low, long] = what === 'canon' ? [1.1, 10.4] : [1.25, 7.3];
    this.sweeps.push({ table: built.turntable, probes: [0.4, 0.55, 0.7, 0.85, 1].map((t) => [t * long * scale, low * scale]), posts: posts.map(([x, z, r]) => [x - p[0], z - p[2], r]) });
    if (built.spinner) this.spinners.push({ object: built.spinner, axis: 'z', idle: 1.2, busy: 0, pace: 'idle' });
  }

  /** Une porte mal fermée sur ses gonds : `hang` donne son angle moyen et son plus grand battement, que la route donne. */
  flap(p: V3, [middle, swing]: [number, number], phase: number, paint: (b: Batch) => void) {
    let [clock, shake] = [phase, 0.2];
    const door = this.move(p, paint, (o, { dt, pace }) => {
      shake += (0.15 + 0.85 * Math.min(1, pace) - shake) * Math.min(1, dt * 2);
      clock += dt * 2.6;
      o.rotation.y = middle + Math.sin(clock) * swing * shake;
    });
    door.rotation.y = middle;
  }

  /** Un morceau qui a son propre geste. */
  move(p: V3, paint: (b: Smith) => void, step: (o: THREE.Object3D, b: Beat) => void, parent = this.root) {
    const object = this.draw(paint, parent);
    object.position.set(...p);
    object.userData.loose = true;
    this.moves.push((b) => step(object, b));
    return object;
  }

  steel = () => pick(this.rng, SCRAP);
}

/** Pièce posée sur la caisse : son encombrement (largeur, profondeur ou hauteur) et son dessin. */
export interface Shape {
  foot: [number, number];
  /** Où les haubans prennent : une vraie ferraille, jamais ce qui tourne. */
  guy?: number;
  /** Sur un flanc, de combien les équerres peuvent avancer sans gêner ce qui bouge. */
  prop?: number;
  draw: (k: Bench) => void;
}

const tank = (b: Batch, r: number, l: number, at: V3, axis: 'x' | 'y' | 'z', mat = OXIDE) => {
  b.cyl(r, r, l, mat, at, axis, 20);
  const turn: V3 = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  b.at(placed(at, turn), () => {
    for (const s of [-1, 1]) {
      b.add(new THREE.SphereGeometry(r, 18, 8).scale(1, 0.42, 1), mat, [0, (s * l) / 2, 0]);
      b.cyl(r * 1.06, r * 1.06, 0.09, IRON, [0, s * l * 0.32, 0], 'y', 20);
    }
  });
};
const wheelOf = (b: Batch, n: number, r: number, draw: (i: number, a: number) => void) => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    b.at(placed([Math.cos(a) * r, Math.sin(a) * r, 0], [0, 0, a]), () => draw(i, a));
  }
};

/**
 * Une petite grue : un mât fixe et haubané, une couronne dentée dessus, et la flèche qui tourne autour en mordant la couronne avec son pignon.
 * Rend ce qui pend au bout, à dessiner autour de l'origine ; la charge se balance quand la flèche démarre ou s'arrête.
 */
function derrick(k: Bench, high: number, reach: number, rise: number, drop: number, low: number, wide: number, load: (b: Batch) => void) {
  const [ring, pinion] = [0.3, 0.3 * (6 / 15)];
  k.draw((b) => {
    b.cyl(0.42, 0.52, 0.2, IRON, [0, 0.12, 0], 'y', 18);
    truss(b, [0, 0.2, 0], [0, high - 0.1, 0], 0.32, YELLOW, 5);
    b.cyl(0.24, 0.24, 0.1, CASTING, [0, high - 0.08, 0], 'y', 16);
    b.at(placed([0, high + 0.02, 0], [0, 0, Math.PI / 2]), () => gear(b, ring, 0.09, 15, BRASS));
  });
  const beam = high + 0.36;
  const probes: [number, number][] = [[reach - wide, low], [reach, low], [reach + wide, low], [reach * 0.4, beam + rise * 0.4 - 0.2], [reach * 0.7, beam + rise * 0.7 - 0.2], [-0.45, high], [-0.72, high]];
  const t = k.turn([0, high, 0], probes);
  k.draw((b) => {
    b.cyl(0.28, 0.28, 0.1, CASTING, [0, 0.14, 0], 'y', 18);
    b.box(0.5, 0.14, 1, IRON, [0, 0.26, -0.2]);
    truss(b, [0, 0.42, 0], [0, 0.36 + rise, reach], 0.24, YELLOW, 7);
    // Un poinçon, et ses tirants : la flèche est tenue par le haut.
    for (const s of [-1, 1]) b.beam([s * 0.2, 0.3, -0.1], [0, 0.95, -0.12], 0.07, RUSTY);
    b.beam([0, 0.95, -0.12], [0, 0.44 + rise, reach * 0.92], 0.025, IRON, true);
    for (const s of [-1, 1]) b.beam([0, 0.95, -0.12], [s * 0.18, 0.4, -0.66], 0.025, IRON, true);
    // Le contrepoids, et le moteur qui descend jusqu'au pignon.
    b.box(0.52, 0.4, 0.3, DARK, [0, 0.46, -0.56]);
    b.cyl(0.13, 0.13, 0.3, MINIUM, [ring + pinion, 0.36, 0], 'y', 14);
    b.cyl(0.04, 0.04, 0.3, CHROME, [ring + pinion, 0.12, 0], 'y', 8);
    b.box(0.3, 0.08, 0.2, IRON, [ring * 0.8, 0.26, 0]);
    // Le câble : du treuil à la poulie de tête, puis la charge.
    b.cyl(0.13, 0.13, 0.3, RUBBER, [0, 0.76, -0.56], 'x', 12);
    for (const s of [-1, 1]) b.box(0.05, 0.26, 0.2, YELLOW, [s * 0.19, 0.72, -0.56]);
    b.beam([0, 0.88, -0.56], [0, 0.5 + rise, reach], 0.02, RUBBER, true);
    for (const s of [-1, 1]) b.box(0.05, 0.3, 0.26, IRON, [s * 0.1, 0.36 + rise, reach + 0.12]);
    b.cyl(0.14, 0.14, 0.1, BRASS, [0, 0.36 + rise, reach + 0.14], 'x', 16);
  }, t);
  k.move([ring + pinion, 0.02, 0], (b) => b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => gear(b, pinion, 0.1, 6, STEEL)), (o) => (o.rotation.y = (t.rotation.y * ring) / pinion), t);
  let [tilt, rate, yaw, spun] = [0, 0, t.rotation.y, 0];
  k.move([0, 0.36 + rise, reach + 0.26], load, (o, { dt }) => {
    if (dt <= 0) return;
    // La charge est un pendule : elle reste en arrière quand la flèche part.
    const w = THREE.MathUtils.clamp((t.rotation.y - yaw) / dt, -2, 2);
    yaw = t.rotation.y;
    const push = THREE.MathUtils.clamp((w - spun) / dt, -6, 6);
    spun = w;
    const h = Math.min(dt, 0.05);
    rate += (-tilt * 7 - rate * 1.1 - ((push * reach) / drop) * 0.4) * h;
    tilt = THREE.MathUtils.clamp(tilt + rate * h, -0.3, 0.3);
    o.rotation.z = tilt;
  }, t);
}

/** Une pale d'hélice de navire : large, vrillée du moyeu au bout, le bord d'attaque plus épais. */
function blade(r: number) {
  const [n, m] = [12, 8];
  const [out, index]: [number[], number[]] = [[], []];
  for (const face of [1, -1]) for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    const s = 0.14 + (i / n) * 0.86;
    const wide = r * 0.36 * Math.sin(Math.min(1, s * 0.72 + 0.2) * Math.PI) ** 0.6 * Math.sqrt(Math.max(0, 1 - ((s - 0.55) / 0.46) ** 4 * 0.98)) + r * 0.02;
    const c = j / m - 0.5;
    const pitch = 1.05 - s * 0.62;
    const thick = r * (0.055 - s * 0.042) * Math.sqrt(Math.max(0, 1 - (c * 2) ** 2)) * face;
    const x = (c + 0.12 * s * s) * wide * 2;
    out.push(x * Math.cos(pitch) - thick * Math.sin(pitch), s * r, x * Math.sin(pitch) + thick * Math.cos(pitch));
  }
  const row = m + 1, side = (n + 1) * row;
  for (const f of [0, 1]) for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const [a, b, c, d] = [i * row + j, i * row + j + 1, (i + 1) * row + j + 1, (i + 1) * row + j].map((k) => k + f * side);
    if (f) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const SHAPES: Partial<Record<PieceId, Shape>> = {
  mitrailleuse: { foot: [0.8, 0.8], draw: (k) => k.turret([0, 0, 0], 0.2) },

  affuts: {
    foot: [1.7, 1.2],
    draw(k) {
      k.draw((b) => {
        b.box(1.8, 0.16, 1.2, IRON, [0, 0.1, 0], [0, 0, 0.04]);
        // Un parapet de tôles et de sacs, monté à la va-vite.
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.283;
          b.box(0.62, 0.34 + k.rng() * 0.3, 0.09, k.steel(), [Math.cos(a) * 0.95, 0.34, Math.sin(a) * 0.68], [wobble(k.rng) * 0.2, 1.57 - a, wobble(k.rng) * 0.2]);
        }
        // Deux fûts de hauteurs différentes : aucun tube ne passe à la hauteur de l'autre.
        b.cyl(0.36, 0.4, 0.34, RUSTY, [-0.42, 0.34, 0.12], 'y', 14);
        b.cyl(0.3, 0.34, 0.9, OXIDE, [0.42, 0.6, -0.1], 'y', 14);
        for (const y of [0.4, 0.8]) b.cyl(0.35, 0.35, 0.06, IRON, [0.42, y, -0.1], 'y', 14);
      });
      k.turret([-0.42, 0.5, 0.12], 0.19, 0, 'mitrailleuse', [[0.42, -0.1, 0.5]]);
      k.turret([0.42, 1.04, -0.1], 0.19);
    },
  },

  canon: {
    foot: [1.5, 1.7],
    draw(k) {
      k.draw((b) => {
        // Un affût de marine posé sur des traverses, et ses obus en tas.
        for (const z of [-0.6, 0, 0.6]) b.box(1.7, 0.14, 0.26, RUSTY, [0, 0.08, z], [0, wobble(k.rng) * 0.1, 0]);
        b.cyl(0.62, 0.7, 0.22, MINIUM, [0, 0.24, 0], 'y', 20);
        // Couchés : le tube passe au-dessus.
        for (const x of [-0.92, -0.68, 0.82]) {
          b.cyl(0.11, 0.11, 0.5, BRASS, [x, 0.26, -0.1], 'z', 12);
          b.cyl(0.01, 0.11, 0.22, CASTING, [x, 0.26, 0.26], [Math.PI / 2, 0, 0], 12);
        }
      });
      k.turret([0, 0.26, 0], 0.21, 0, 'canon');
    },
  },

  fumigene: {
    foot: [1.6, 0.9],
    draw(k) {
      k.draw((b) => {
        b.box(1.6, 0.24, 0.5, k.steel(), [0, -0.2, 0.25]);
        // Quatre pots d'échappement dépareillés, bouchés à l'étoupe.
        for (let i = 0; i < 4; i++) {
          const [x, r] = [-0.6 + i * 0.4, 0.15 + (i % 2) * 0.04];
          b.cyl(r, r * 0.85, 0.62, i % 2 ? YELLOW : LINT, [x, 0.12, 0.36], [0.5, 0, wobble(k.rng) * 0.3], 14);
          b.cyl(r * 1.15, r * 1.15, 0.08, IRON, [x, 0.36, 0.5], [0.5, 0, 0], 14);
        }
        b.decal('warning', 0.34, 0.34, [0, -0.2, 0.52]);
      });
      for (let i = 0; i < 4; i++) k.nozzle([-0.6 + i * 0.4, 0.42, 0.55]);
    },
  },

  scie: {
    foot: [1.5, 1.4],
    prop: 0.2,
    draw(k) {
      k.draw((b) => {
        // Le moteur en bas, la courroie, et l'arbre de la lame au bout de son bras.
        b.box(0.8, 0.5, 0.3, YELLOW, [-0.3, -0.3, 0.15]);
        b.cyl(0.18, 0.18, 0.24, DARK, [-0.42, -0.3, 0.38], 'z', 14);
        for (const s of [-1, 1]) b.beam([0.2 + s * 0.3, -0.1, 0.05], [0.2, 0.3, 0.36], 0.14, MINIUM);
        b.box(0.34, 0.34, 0.24, CASTING, [0.2, 0.3, 0.36]);
        b.cyl(0.07, 0.07, 0.5, CHROME, [0.2, 0.3, 0.7], 'z', 12);
        // Le carter couvre le haut de la lame, sans la toucher.
        b.beam([0.2, 0.44, 0.36], [0.2, 1.16, 0.62], 0.12, IRON);
        b.box(1, 0.06, 0.34, RUSTY, [0.2, 1.2, 0.86], [0, 0, 0.06]);
        b.box(1, 0.3, 0.05, RUSTY, [0.2, 1.04, 0.7], [0, 0, 0.06]);
        belt(b, [-0.42, -0.3], 0.1, [0.2, 0.3], 0.15, 0.09, 0.58);
      });
      k.spin([-0.42, -0.3, 0.58], 'z', 13.5, (b) => pulley(b, 0.1, 0.1, STEEL));
      k.spin([0.2, 0.3, 0.88], 'z', 9, (b) => {
        pulley(b, 0.15, 0.1, STEEL, -0.3);
        b.cyl(0.62, 0.62, 0.05, STEEL, [0, 0, 0], 'z', 26);
        b.cyl(0.16, 0.16, 0.14, DARK, [0, 0, 0], 'z', 12);
        for (let i = 0; i < 16; i++) b.at(placed([0, 0, 0], [0, 0, i * 0.3927]), () => b.box(0.08, 0.2, 0.07, TOOTH, [0, 0.66, 0], [0, 0, 0.5]));
      });
    },
  },

  flanc: {
    foot: [1.1, 1],
    draw(k) {
      k.draw((b) => {
        b.cyl(0.62, 0.4, 0.36, ARMOUR, [0, -0.13, 0.55], 'y', 9);
        b.box(0.9, 0.9, 0.12, k.steel(), [0, 0.1, 0.04]);
        for (const s of [-1, 1]) b.beam([s * 0.36, -0.5, 0], [s * 0.3, -0.2, 0.9], 0.1, IRON);
        for (let i = 0; i < 6; i++) b.box(0.44, 0.36, 0.07, i % 2 ? ARMOUR : metal(k.team, 0.5), [Math.cos(i * 0.6 + 0.07) * 0.62, 0.08, 0.55 + Math.sin(i * 0.6 + 0.07) * 0.56], [0, 1.5 - i * 0.6, 0]);
      });
      k.turret([0, 0.05, 0.55], 0.19);
    },
  },

  etrave: {
    foot: [2, 0.8],
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) {
          b.box(1.5, 0.95, 0.13, ARMOUR, [s * 0.62, 0, 0.62], [-0.22, s * 0.72, 0]);
          b.box(1.5, 0.2, 0.2, YELLOW, [s * 0.62, 0.42, 0.55], [-0.22, s * 0.72, 0]);
          for (let i = 0; i < 4; i++) b.cyl(0.01, 0.1, 0.62, TOOTH, [s * (0.16 + i * 0.34), -0.1 + (i % 2) * 0.3, 1.36 - i * 0.3], [Math.PI / 2, 0, -s * 0.35], 6);
          b.beam([s * 0.9, 0.3, 0], [s * 0.7, 0.2, 0.6], 0.14, IRON);
          // Une doublante soudée là où ça cogne, et trois raidisseurs.
          b.extra(() => b.at(placed([s * 0.62, 0, 0.62], [-0.22, s * 0.72, 0]), () => {
            b.box(0.92, 0.5, 0.06, { ...RUSTY, p: -0.09 }, [-s * 0.12, -0.16, 0.09]);
            for (const x of [-0.6, 0.12, 0.62]) b.box(0.07, 0.9, 0.09, IRON, [x, 0, 0.1]);
          }));
        }
        b.beam([0, -0.55, 1.1], [0, 0.7, 1.2], 0.2, RUSTY);
      });
    },
  },

  coffre: {
    foot: [1.7, 1.3],
    draw(k) {
      k.draw((b) => {
        // Une vraie porte ronde, ses pênes et son volant ; une autre, carrée, à demi derrière.
        b.box(1.15, 1.2, 0.2, OXIDE, [-0.42, -0.06, 0.1], [0, 0, 0.09]);
        b.cyl(0.68, 0.68, 0.24, PALE, [0.28, 0.06, 0.24], 'z', 30);
        b.cyl(0.56, 0.6, 0.12, ARMOUR, [0.28, 0.06, 0.4], 'z', 30);
        b.at(placed([0.28, 0.06, 0.24]), () => wheelOf(b, 12, 0.72, () => b.cyl(0.05, 0.05, 0.2, CHROME, [0, 0, 0], 'x', 8)));
        for (let i = 0; i < 5; i++) b.beam([0.28, 0.06, 0.52], [0.28 + Math.cos(i * 1.257) * 0.34, 0.06 + Math.sin(i * 1.257) * 0.34, 0.54], 0.035, BRASS, true);
        b.add(new THREE.TorusGeometry(0.34, 0.035, 7, 26), BRASS, [0.28, 0.06, 0.54]);
        for (const y of [-0.34, 0.4]) b.cyl(0.09, 0.09, 0.32, IRON, [-0.98, y, 0.2], 'y', 12);
      });
    },
  },

  wagon: {
    foot: [1.9, 2.4],
    draw(k) {
      k.draw((b) => {
        // Un toit de wagon bombé, encore avec ses fenêtres.
        b.add(new THREE.CylinderGeometry(1.25, 1.25, 2.7, 22, 1, true, -0.92, 1.84).rotateX(-Math.PI / 2), OXIDE, [0, -0.08, 0]);
        b.add(new THREE.CylinderGeometry(1.2, 1.2, 2.66, 22, 1, true, -0.92, 1.84).scale(-1, 1, 1).rotateX(-Math.PI / 2), DARK, [0, -0.08, 0]);
        for (const z of [-1.2, -0.4, 0.4, 1.2]) b.add(new THREE.TorusGeometry(1.27, 0.045, 6, 22, 1.84), IRON, [0, -0.08, z], [0, 0, Math.PI / 2 - 0.92]);
        for (const s of [-1, 1]) {
          b.box(0.07, 0.62, 2.6, metal('#3f5148', 0.75), [s * 0.99, 0.4, 0], [0, 0, s * 0.04]);
          for (let i = 0; i < 3; i++) b.light(0.02, 0.24, 0.42, '#ffb45a', i === 1 ? 0.25 : 1.3, [s * 1.04, 0.5, -0.8 + i * 0.8]);
          for (const z of [-1.15, 1.15]) b.beam([s * 0.95, 0, z], [s * 0.95, 0.75, z], 0.09, IRON);
        }
        for (let i = 0; i < 3; i++) b.cyl(0.14, 0.1, 0.22, RUSTY, [0, 1.24, -0.8 + i * 0.8], 'y', 12);
      });
    },
  },

  herisson: {
    foot: [1.6, 1.6],
    draw(k) {
      k.draw((b) => {
        b.box(1.7, 0.12, 1.7, RUSTY, [0, 0.1, 0], [0.04, 0, -0.03]);
        for (let i = 0; i < 26; i++) {
          const [x, z, h] = [wobble(k.rng) * 0.78, wobble(k.rng) * 0.78, 0.7 + k.rng() * 1.1];
          b.at(placed([x, 0.12, z], [z * 0.5 + wobble(k.rng) * 0.2, 0, -x * 0.5 + wobble(k.rng) * 0.2]), () => b.cyl(0.008, 0.045 + k.rng() * 0.05, h, pick(k.rng, [TOOTH, IRON, RUSTY]), [0, h / 2, 0], 'y', 6));
        }
        // Un volant et un bidon déjà empalés.
        b.add(new THREE.TorusGeometry(0.28, 0.05, 7, 20), RUBBER, [0.4, 0.8, 0.3], [1.3, 0.3, 0]);
        b.cyl(0.16, 0.16, 0.44, YELLOW, [-0.42, 0.9, -0.2], [0.5, 0, 1.1], 12);
      });
    },
  },

  boule: {
    foot: [1.1, 1.1],
    guy: 1.35,
    draw(k) {
      derrick(k, 1.6, 1.6, 0.62, 1.2, 0.95, 0.4, (b) => {
        for (let i = 0; i < 7; i++) b.add(new THREE.TorusGeometry(0.07, 0.024, 6, 10), IRON, [0, -0.1 - i * 0.12, 0], [0, i * 1.57, 0]);
        b.add(new THREE.SphereGeometry(0.4, 22, 16), metal('#2d2e30', 0.3), [0, -1.24, 0]);
        b.cyl(0.12, 0.18, 0.16, RUSTY, [0, -0.86, 0], 'y', 10);
      });
    },
  },

  ancre: {
    foot: [1.2, 0.9],
    draw(k) {
      k.draw((b) => {
        b.box(1, 0.7, 0.18, k.steel(), [0, 0.1, 0.06]);
        b.cyl(0.3, 0.3, 0.8, RUSTY, [0, 0.2, 0.36], 'x', 16);
        for (let i = 0; i < 6; i++) b.add(new THREE.TorusGeometry(0.33, 0.05, 6, 16), IRON, [-0.3 + i * 0.12, 0.2, 0.36], [0, Math.PI / 2, 0]);
        links(b, [0, 0.4, 0.55], [0.1, 0.05, 0.78], 0.05, 0.12);
        anchor(b, 1.15, [0.1, -0.02, 0.78], [0.1, 0.25, 0.16]);
      });
    },
  },

  harpon: {
    foot: [1.1, 1.1],
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) b.cyl(0.52, 0.52, 0.1, OXIDE, [s * 0.4, 0.56, 0], 'x', 22);
        b.cyl(0.3, 0.3, 0.74, DARK, [0, 0.56, 0], 'x', 16);
        for (let i = 0; i < 8; i++) b.add(new THREE.TorusGeometry(0.35, 0.045, 6, 18), RUBBER, [-0.3 + i * 0.086, 0.56, 0], [0, Math.PI / 2, 0]);
        for (const s of [-1, 1]) b.beam([s * 0.46, 0, 0.4], [s * 0.46, 0.56, 0], 0.1, YELLOW);
        for (const s of [-1, 1]) b.beam([s * 0.46, 0, -0.4], [s * 0.46, 0.56, 0], 0.1, YELLOW);
      });
    },
  },

  camion: {
    foot: [1, 1.4],
    draw(k) {
      k.draw((b) => {
        b.box(0.74, 0.5, 1.2, DARK, [0, 0.3, 0]);
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
          const z = -0.42 + i * 0.28;
          b.cyl(0.12, 0.12, 0.42, IRON, [s * 0.32, 0.56, z], [0, 0, -s * 0.7], 10);
          b.cyl(0.14, 0.14, 0.08, YELLOW, [s * 0.46, 0.71, z], [0, 0, -s * 0.7], 10);
          // Chaque échappement part dans sa propre direction.
          b.tube([[s * 0.36, 0.44, z], [s * 0.7, 0.42, z], [s * (0.78 + k.rng() * 0.2), 0.9 + k.rng() * 0.6, z - 0.2]], [0.06], i % 2 ? CHROME : RUSTY, 9, 7);
        }
        b.box(0.44, 0.24, 0.72, CHROME, [0, 0.8, 0]);
        b.box(0.5, 0.34, 0.44, metal(k.team, 0.4), [0, 1.06, 0.12], [-0.3, 0, 0]);
        b.box(0.42, 0.22, 0.05, DARK, [0, 1.09, 0.36], [-0.3, 0, 0]);
        // Le vilebrequin entraîne le compresseur par une courroie.
        b.cyl(0.05, 0.05, 0.2, STEEL, [0, 0.3, 0.68], 'z', 8);
        b.cyl(0.05, 0.05, 0.42, STEEL, [0, 0.78, 0.55], 'z', 8);
        belt(b, [0, 0.3], 0.19, [0, 0.78], 0.12, 0.1, 0.7);
      });
      k.spin([0, 0.3, 0.7], 'z', 7, (b) => pulley(b, 0.19, 0.12, BRASS));
      k.spin([0, 0.78, 0.7], 'z', (7 * 0.19) / 0.12, (b) => pulley(b, 0.12, 0.12, STEEL));
    },
  },

  chaudiere: {
    foot: [2.3, 1],
    prop: 0.2,
    draw(k) {
      // Les roues, leurs bielles et le cylindre d'une vraie locomotive.
      const [y, z, r, crank, rod] = [-0.36, 1.02, 0.25, 0.14, 0.42];
      const axles = [-0.78, 0.06];
      k.draw((b) => {
        tank(b, 0.52, 2.1, [0, 0.1, 0.42], 'x', metal('#26282a', 0.5));
        for (const x of [-0.8, -0.3, 0.2, 0.7]) b.cyl(0.55, 0.55, 0.07, BRASS, [x, 0.1, 0.42], 'x', 24);
        b.cyl(0.3, 0.2, 0.7, IRON, [0.72, 0.86, 0.42], 'y', 16);
        b.add(new THREE.SphereGeometry(0.2, 14, 8), BRASS, [-0.1, 0.62, 0.42]);
        b.shine(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 18), '#ff6a1a', 3, [-1.24, 0.1, 0.42], [0, 0, Math.PI / 2]);
        for (const s of [-1, 1]) b.beam([s * 0.7, -0.6, 0], [s * 0.7, -0.2, 0.5], 0.13, IRON);
        // Le longeron porte les deux essieux et le cylindre.
        b.box(1.95, 0.14, 0.12, MINIUM, [0, y, 0.84]);
        for (const x of axles) b.cyl(0.06, 0.06, 0.3, STEEL, [x, y, 0.98], 'z', 12);
        b.box(0.34, 0.24, 0.3, CASTING, [0.87, y, 1]);
        b.cyl(0.14, 0.14, 0.42, CASTING, [0.87, y, z + 0.17], 'x', 16);
        for (const x of [0.66, 1.08]) b.cyl(0.165, 0.165, 0.05, BRASS, [x, y, z + 0.17], 'x', 16);
        // La glissière de la crosse.
        for (const s of [-1, 1]) b.box(0.46, 0.035, 0.09, STEEL, [0.45, y + s * 0.095, z + 0.17]);
        b.tube([[0.9, y + 0.1, z + 0.14], [0.9, 0.1, 1.04], [0.72, 0.46, 0.8]], [0.045], COPPER, 9, 7);
      });
      let turn = 0;
      const wheels = axles.map((x) => k.move([x, y, z], (b) => {
        b.add(new THREE.TorusGeometry(r, 0.045, 7, 24), RUSTY);
        for (let i = 0; i < 4; i++) b.box(0.045, r * 1.95, 0.05, IRON, [0, 0, 0], [0, 0, i * 0.785]);
        b.cyl(0.08, 0.08, 0.1, BRASS, [0, 0, 0], 'z', 12);
        b.cyl(0.035, 0.035, 0.24, CHROME, [crank, 0, 0.12], 'z', 10);
      }, () => {}));
      const joined = k.draw((b) => {
        const long = axles[1] - axles[0];
        b.box(long, 0.065, 0.035, STEEL, [-long / 2, 0, 0]);
        for (const x of [0, -long]) b.cyl(0.07, 0.07, 0.05, BRASS, [x, 0, 0], 'z', 12);
      });
      const main = k.draw((b) => {
        b.box(0.06, rod, 0.035, STEEL, [0, -rod / 2, 0]);
        for (const s of [0, -rod]) b.cyl(0.062, 0.062, 0.05, BRASS, [0, s, 0], 'z', 12);
      });
      const piston = k.draw((b) => {
        b.box(0.12, 0.14, 0.11, CASTING, [0, 0, 0]);
        b.cyl(0.035, 0.035, 0.36, CHROME, [0.24, 0, 0], 'x', 10);
      });
      for (const o of [joined, main, piston]) o.userData.loose = true;
      const [pin, cross] = [new THREE.Vector3(), new THREE.Vector3()];
      const pose = () => {
        for (const w of wheels) w.rotation.z = turn;
        pin.set(axles[1] + Math.cos(turn) * crank, y + Math.sin(turn) * crank, z + 0.17);
        cross.set(pin.x + Math.sqrt(rod * rod - (pin.y - y) ** 2), y, pin.z);
        joined.position.set(pin.x, pin.y, z + 0.11);
        aim(main, pin, cross);
        piston.position.copy(cross);
      };
      pose();
      k.moves.push((beat) => {
        turn -= k.fore * 2.8 * road(beat) * beat.dt;
        pose();
      });
    },
  },

  helice: {
    foot: [1.2, 1.2],
    draw(k) {
      k.draw((b) => {
        b.cyl(0.24, 0.4, 0.8, IRON, [0, 0, 0.36], 'z', 20);
        for (let i = 0; i < 3; i++) b.beam([Math.cos(i * 2.1) * 0.7, Math.sin(i * 2.1) * 0.7, 0], [0, 0, 0.6], 0.1, RUSTY);
        b.add(new THREE.TorusGeometry(1.12, 0.045, 8, 44), RUSTY, [0, 0, 0.86]);
        b.extra(() => { for (const z of [0.72, 0.99]) b.add(new THREE.TorusGeometry(1.13, 0.018, 5, 44), IRON, [0, 0, z]); });
        for (let i = 0; i < 4; i++) b.beam([Math.cos(i * 1.57 + 0.8) * 1.12, Math.sin(i * 1.57 + 0.8) * 1.12, 0.86], [Math.cos(i * 1.57 + 0.8) * 0.5, Math.sin(i * 1.57 + 0.8) * 0.5, 0.1], 0.05, IRON);
      });
      k.spin([0, 0, 0.88], 'z', 5, (b) => {
        b.add(new THREE.SphereGeometry(0.2, 14, 10).scale(1, 1, 1.4), BRASS);
        for (let i = 0; i < 4; i++) b.at(placed([0, 0, 0], [0, 0, i * 1.571]), () => b.add(blade(1.02), metal('#5f5136', 0.6, 'brass')));
      }, 'roll');
    },
  },

  reacteur: {
    foot: [2, 0.95],
    draw(k) {
      const [r, y, z] = [0.46, 0.05, 0.62];
      k.draw((b) => {
        b.cyl(r, r * 0.9, 1.8, PALE, [0, y, z], [0, 0, k.root.rotation.y < 0 ? Math.PI / 2 : -Math.PI / 2], 22);
        for (const x of [-0.6, 0, 0.6]) b.cyl(r * 1.05, r * 1.05, 0.08, IRON, [x, y, z], 'x', 22);
        for (const s of [-1, 1]) b.beam([s * 0.5, 0.4, 0], [s * 0.4, y + 0.2, z], 0.14, IRON);
        for (let i = 0; i < 4; i++) b.tube([[-0.5 + i * 0.3, y + r, z], [-0.5 + i * 0.32, y + r * 1.3, z - 0.3], [-0.5 + i * 0.3, y, z - r]], [0.035], BRASS, 8, 5);
        b.decal('warning', 0.5, 0.5, [0.1, y, z + r + 0.02]);
      });
      const { fore } = k;
      k.draw((b) => {
        b.add(new THREE.TorusGeometry(r * 1.02, 0.08, 8, 24), CHROME, [fore, y, z], [0, Math.PI / 2, 0]);
        b.cyl(r * 0.9, r * 0.9, 0.04, DARK, [fore * 0.91, y, z], 'x', 20);
        b.cyl(r * 0.92, r * 0.92, 0.3, RUSTY, [-fore * 0.94, y, z], 'x', 18);
        b.shine(new THREE.CylinderGeometry(r * 0.66, r * 0.66, 0.05, 18), '#ff6a1a', 4, [-fore * 1.1, y, z], [0, 0, Math.PI / 2]);
      });
      k.spin([fore * 1.01, y, z], 'x', 4, (b) => {
        b.cyl(fore > 0 ? 0.01 : 0.09, fore > 0 ? 0.09 : 0.01, 0.16, CHROME, [fore * 0.07, 0, 0], [0, 0, -Math.PI / 2], 12);
        for (let i = 0; i < 9; i++) b.box(0.04, r * 0.8, r * 0.18, TOOTH, [0, Math.cos(i * 0.698) * r * 0.44, Math.sin(i * 0.698) * r * 0.44], [i * 0.698, 0.4, 0]);
      }, 'boost');
      k.nozzle([-fore * 1.16, y, z], (-fore * Math.PI) / 2);
    },
  },

  volant: {
    foot: [1.5, 1.5],
    prop: 0.2,
    draw(k) {
      const motor: [number, number] = [0.8, -0.78];
      k.draw((b) => {
        b.box(0.5, 0.5, 0.36, IRON, [0, 0, 0.16]);
        for (const s of [-1, 1]) b.beam([s * 0.7, -0.6, 0], [0, 0, 0.24], 0.12, OXIDE);
        b.cyl(0.12, 0.12, 0.5, CHROME, [0, 0, 0.45], 'z', 14);
        // Un moteur au coin : sa courroie passe devant le volant.
        b.box(0.42, 0.42, 0.12, IRON, [motor[0] - 0.06, motor[1] + 0.06, 0.04]);
        b.cyl(0.14, 0.14, 0.5, YELLOW, [...motor, 0.34], 'z', 16);
        b.cyl(0.045, 0.045, 0.3, CHROME, [...motor, 0.72], 'z', 10);
        belt(b, [0, 0], 0.17, motor, 0.09, 0.09, 0.8);
      });
      const rate = -2.6 * k.fore;
      k.spin([0, 0, 0.52], 'z', rate, (b) => {
        b.add(new THREE.TorusGeometry(0.78, 0.13, 10, 36), metal('#33363a', 0.35));
        for (let i = 0; i < 6; i++) b.at(placed([0, 0, 0], [0, 0, i * 1.047]), () => b.box(0.11, 0.74, 0.1, i % 3 ? RUSTY : YELLOW, [0, 0.38, 0]));
        b.cyl(0.2, 0.2, 0.26, BRASS, [0, 0, 0], 'z', 16);
        pulley(b, 0.17, 0.11, STEEL, 0.28);
      }, 'roll');
      k.spin([...motor, 0.8], 'z', (rate * 0.17) / 0.09, (b) => pulley(b, 0.09, 0.11, STEEL), 'roll');
    },
  },

  treuil: {
    foot: [1.3, 1.1],
    draw(k) {
      // Le tambour enroule un câble qui passe sur la molette et plonge dans le pont. Un moteur le mène par deux engrenages.
      const [dy, dz, my, mz] = [0.74, -0.42, 0.3, 0.1];
      const mesh = Math.hypot(dy - my, dz - mz);
      const [big, small] = [(mesh * 22) / 30, (mesh * 8) / 30];
      k.draw((b) => {
        // Un petit chevalement de mine : deux jambes de chaque côté, une molette en haut.
        for (const s of [-1, 1]) {
          truss(b, [s * 0.5, 0, 0.46], [s * 0.33, 2, 0.02], 0.15, YELLOW, 5);
          b.beam([s * 0.5, 0, -0.62], [s * 0.33, 1.95, 0], 0.12, RUSTY);
          b.box(0.16, 0.2, 0.22, CASTING, [s * 0.33, 2.05, 0]);
          b.box(0.14, 0.2, 0.24, CASTING, [s * 0.44, dy, dz]);
        }
        b.cyl(0.05, 0.05, 0.84, STEEL, [0, 2.05, 0], 'x', 12);
        b.cyl(0.05, 0.05, 1.3, STEEL, [0.08, dy, dz], 'x', 12);
        b.cyl(0.17, 0.17, 0.6, DARK, [0, my, mz], 'x', 16);
        b.box(0.5, 0.18, 0.3, IRON, [0, 0.09, mz]);
        b.cyl(0.04, 0.04, 0.5, STEEL, [0.45, my, mz], 'x', 10);
        b.beam([0, dy, dz - 0.27], [0, 2.05, -0.41], 0.025, RUBBER, true);
        b.beam([0, 2.05, 0.41], [0, 0.05, 0.41], 0.025, RUBBER, true);
        b.box(0.3, 0.1, 0.24, CASTING, [0, 0.08, 0.41]);
      });
      const rate = 1.6;
      k.spin([0, 2.05, 0], 'x', rate, (b) => {
        b.at(ACROSS, () => {
          b.add(new THREE.TorusGeometry(0.42, 0.04, 7, 24), IRON, [0, 0, 0.04]);
          b.add(new THREE.TorusGeometry(0.42, 0.04, 7, 24), IRON, [0, 0, -0.04]);
          for (let i = 0; i < 4; i++) b.box(0.05, 0.8, 0.05, OXIDE, [0, 0, 0], [0, 0, i * 0.785]);
        });
      }, 'roll');
      const wind = (rate * 0.41) / 0.27;
      k.spin([0, dy, dz], 'x', wind, (b) => {
        b.cyl(0.25, 0.25, 0.56, RUBBER, [0, 0, 0], 'x', 16);
        for (const s of [-1, 1]) b.cyl(0.34, 0.34, 0.05, BRASS, [s * 0.29, 0, 0], 'x', 20);
        b.box(0.03, 0.56, 0.08, YELLOW, [-0.325, 0, 0]);
        b.at(placed([0.64, 0, 0]), () => gear(b, big, 0.08, 22, BRASS));
      }, 'roll');
      k.spin([0.64, my, mz], 'x', (-wind * big) / small, (b) => gear(b, small, 0.1, 8, STEEL), 'roll');
    },
  },

  cheminees: {
    foot: [1.5, 1.2],
    guy: 1.2,
    draw(k) {
      k.draw((b) => {
        b.box(1.4, 0.4, 1, IRON, [0, 0.16, 0]);
        // Une ceinture tient les six fûts ensemble : c'est elle qu'on haubane.
        b.box(1.5, 0.09, 0.7, RUSTY, [0, 1.2, 0]);
        for (let i = 0; i < 6; i++) stack(b, 0.12 + k.rng() * 0.1, 1.3 + k.rng() * 1.5, [-0.55 + (i % 3) * 0.55 + wobble(k.rng) * 0.1, 0.25, i < 3 ? -0.26 : 0.26], wobble(k.rng) * 0.22);
        b.shine(new THREE.BoxGeometry(1.1, 0.12, 0.03), '#ff6a1a', 2.4, [0, 0.16, 0.51]);
      });
    },
  },

  soufflerie: {
    foot: [1.6, 1.3],
    draw(k) {
      k.draw((b) => {
        b.add(new THREE.CylinderGeometry(0.95, 0.72, 0.7, 26, 1, true).rotateX(Math.PI / 2), ZINC, [0, 0.98, 0.45]);
        b.add(new THREE.CylinderGeometry(0.9, 0.68, 0.7, 26, 1, true).scale(-1, 1, 1).rotateX(Math.PI / 2), DARK, [0, 0.98, 0.45]);
        b.cyl(0.72, 0.6, 0.6, OXIDE, [0, 0.98, -0.2], [-Math.PI / 2, 0, 0], 24);
        for (const s of [-1, 1]) b.beam([s * 0.6, 0, 0.3], [s * 0.5, 0.7, 0], 0.13, IRON);
        b.tube([[0, 0.98, -0.45], [0, 1, -0.95], [0.1, 0.3, -0.9]], [0.42, 0.34, 0.3], RUBBER, 12, 14);
        for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(0.16 + i * 0.17, 0.018, 5, 26), IRON, [0, 0.98, 0.8]);
        b.extra(() => {
          // La tôle du pavillon est nervurée, bordée, et tenue par un berceau.
          for (const [z, r] of [[0.79, 0.96], [0.45, 0.85], [0.12, 0.74]]) b.add(new THREE.TorusGeometry(r, 0.03, 6, 34), IRON, [0, 0.98, z]);
          for (let i = 0; i < 12; i++) b.at(placed([0, 0.98, 0.45], [0, 0, i * 0.5236]), () => b.box(0.035, 0.05, 0.68, RUSTY, [0, 0.85, 0], [-0.32, 0, 0]));
          for (let i = 0; i < 4; i++) b.box(1.84, 0.02, 0.025, IRON, [0, 0.98, 0.79], [0, 0, i * 0.785]);
          for (const s of [-1, 1]) b.box(0.05, 0.75, 0.5, { ...RUSTY, p: -0.08 }, [s * 0.62, 0.36, 0.2]);
          b.box(1.3, 0.09, 0.7, IRON, [0, 0.05, 0.15]);
        });
      });
      k.spin([0, 0.98, 0.4], 'z', 9, (b) => {
        for (let i = 0; i < 6; i++) b.at(placed([0, 0, 0], [0, 0, i * 1.047]), () => b.box(0.2, 0.62, 0.04, TOOTH, [0, 0.36, 0], [0, 0.7, 0]));
        b.cyl(0.02, 0.18, 0.3, CHROME, [0, 0, 0.12], 'z', 12);
      });
    },
  },

  aimant: {
    foot: [1, 1],
    guy: 1.2,
    draw(k) {
      derrick(k, 1.45, 1.45, 0.4, 0.8, 0.85, 0.5, (b) => {
        b.cyl(0.05, 0.05, 0.24, IRON, [0, -0.12, 0], 'y', 8);
        for (const a of [0, 2.1, 4.2]) b.beam([0, -0.2, 0], [Math.cos(a) * 0.3, -0.76, Math.sin(a) * 0.3], 0.025, RUBBER, true);
        b.cyl(0.46, 0.54, 0.24, metal('#8c1f1a', 0.4), [0, -0.86, 0], 'y', 22);
        b.cyl(0.48, 0.48, 0.06, CHROME, [0, -1.0, 0], 'y', 22);
        for (let i = 0; i < 9; i++) b.box(0.16, 0.05, 0.3, k.steel(), [Math.cos(i * 2.4) * 0.3, -1.09 - k.rng() * 0.12, Math.sin(i * 2.4) * 0.3], [k.rng(), k.rng() * 3, k.rng()]);
      });
    },
  },

  marteau: {
    foot: [1.3, 1.3],
    draw(k) {
      k.draw((b) => {
        // Un pilon de forge entre deux jambes, et l'enclume qui prend tout.
        for (const s of [-1, 1]) {
          b.box(0.2, 2.5, 0.42, CASTING, [s * 0.55, 1.25, 0], [0, 0, s * 0.05]);
          b.beam([s * 0.9, 0, 0.3], [s * 0.6, 1.5, 0.1], 0.12, YELLOW);
        }
        b.box(1.5, 0.3, 0.7, MINIUM, [0, 2.5, 0]);
        b.cyl(0.3, 0.3, 0.8, BRASS, [0, 2.95, 0], 'y', 16);
        // Deux glissières guident le bloc.
        for (const s of [-1, 1]) b.box(0.05, 1.7, 0.2, STEEL, [s * 0.425, 1.45, 0]);
        b.tube([[0.2, 3.2, 0], [0.8, 3.3, 0], [0.95, 2.2, -0.3], [0.8, 0.3, -0.4]], [0.07], COPPER, 14, 8);
        b.box(0.95, 0.42, 0.75, CASTING, [0, 0.22, 0]);
        b.shine(new THREE.BoxGeometry(0.5, 0.1, 0.34), '#ff6a1a', 2.6, [0, 0.48, 0]);
      });
      const at = new THREE.Vector3();
      let turn = 0;
      k.move([0, 1, 0], (b) => {
        b.box(0.72, 0.6, 0.6, CASTING, [0, 0, 0]);
        b.box(0.78, 0.12, 0.66, YELLOW, [0, 0.2, 0]);
        b.cyl(0.11, 0.11, 1.3, STEEL, [0, 0.95, 0], 'y', 12);
      }, (o, { dt, grinding, spark }) => {
        // Il monte lentement, tombe d'un coup. Son tour s'accumule : quand le broyeur démarre, il accélère sans sauter.
        const last = turn;
        const t = (turn = (turn + dt * (grinding ? 1.5 : 0.75)) % 1);
        // La tige ne quitte jamais son cylindre, et n'en crève jamais le fond.
        o.position.y = 0.84 + (t < 0.8 ? (t / 0.8) ** 0.7 : 1 - ((t - 0.8) / 0.2) ** 2) * 0.86;
        if (t < last) spark(k.root.localToWorld(at.set(0, 0.5, 0.4)), true);
      });
    },
  },

  trieurs: {
    foot: [2.3, 1.4],
    draw(k) {
      const [y, r, end] = [0.62, 0.1, 0.95];
      k.draw((b) => {
        // Un tapis roulant bancal, et trois bidons à bras qui jettent ce qui ne sert à rien.
        belt(b, [-end, y], r, [end, y], r, 0.56, 0, RUBBER);
        for (const z of [-0.35, 0.35]) b.box(2.16, 0.16, 0.08, MINIUM, [0, y, z]);
        for (const [x, z] of [[-1.05, 0.35], [0, 0.35], [1.05, 0.35], [-0.5, -0.35], [0.5, -0.35]]) b.beam([x, 0, z * 1.4], [x * 0.98, y, z], 0.08, z > 0 ? RUSTY : YELLOW);
        // Au départ, une goulotte ; au bout, une trémie où tout tombe.
        for (const z of [-0.27, 0.27]) b.box(0.4, 0.42, 0.05, RUSTY, [-0.95, 1.02, z]);
        b.box(0.05, 0.42, 0.56, RUSTY, [-1.14, 1.02, 0]);
        b.box(0.46, 0.06, 0.62, YELLOW, [-0.95, 1.24, 0], [0, 0, 0.1]);
        b.box(0.7, 0.4, 0.8, CASTING, [1.5, 0.2, 0]);
        for (const z of [-0.38, 0.38]) b.box(0.7, 0.24, 0.06, YELLOW, [1.5, 0.5, z]);
        for (const x of [1.18, 1.82]) b.box(0.06, 0.24, 0.8, YELLOW, [x, 0.5, 0]);
        for (let i = 0; i < 7; i++) b.box(0.2, 0.1, 0.2, k.steel(), [1.5 + wobble(k.rng) * 0.18, 0.41 + k.rng() * 0.05, wobble(k.rng) * 0.24], [0.2 * k.rng(), k.rng() * 3, 0]);
      });
      // Le tapis, les rouleaux et la ferraille vont à la même vitesse.
      const pass = 9;
      const way = end * 2 + 0.55;
      for (const x of [-end, end]) k.spin([x, y, 0], 'z', -way / pass / (r + 0.03), (b) => {
        b.cyl(r * 0.96, r * 0.96, 0.54, STEEL, [0, 0, 0], 'z', 12);
        b.cyl(0.04, 0.04, 0.84, CHROME, [0, 0, 0], 'z', 8);
        for (const s of [-1, 1]) b.box(0.13, 0.04, 0.03, YELLOW, [0, 0, s * 0.42]);
      });
      for (let i = 0; i < 7; i++) k.move([0, 0.8, 0], (b) => {
        if (i % 3 === 0) b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => gear(b, 0.14, 0.06, 8, BRASS));
        else b.box(0.18 + k.rng() * 0.12, 0.08, 0.2, k.steel(), [0, 0, 0], [0, i, 0]);
      }, (o, { time }) => {
        const far = ((time / pass + i / 7) % 1) * way;
        const fall = Math.max(0, far - end * 2) / 0.55;
        o.position.set(far - end, 0.8 - fall * fall * 0.4, 0);
        // Il naît sous la goulotte et finit au fond de la trémie : jamais de retour d'un coup.
        o.scale.setScalar(Math.max(0.01, Math.min(1, far * 7, (1 - fall) * 3)));
      });
      for (let i = 0; i < 3; i++) {
        const [x, side] = [-0.62 + i * 0.62, i % 2 ? -1 : 1];
        const robot = new THREE.Group();
        robot.position.set(x + (i === 1 ? 0 : 0.03 * side), 0, side * 0.72);
        robot.rotation.y = side > 0 ? Math.PI : 0;
        k.root.add(robot);
        k.draw((b) => {
          b.cyl(0.05, 0.05, 0.4, IRON, [0, 0.2, 0], 'y', 8);
          b.cyl(0.2, 0.24, 0.06, IRON, [0, 0.03, 0], 'y', 10);
        }, robot);
        // Tout le haut pivote sur son pied, bras compris.
        const torso = k.move([0, 0, 0], (b) => {
          b.cyl(0.2, 0.22, 0.5, i === 1 ? metal(k.team, 0.5) : MINIUM, [0, 0.62, 0], 'y', 12);
          b.cyl(0.115, 0.115, 0.34, ZINC, [0, 1, 0], 'x', 14);
          b.cyl(0.05, 0.05, 0.56, STEEL, [0, 0.8, 0], 'x', 8);
          outfit(b, i === 1 ? -1 : 1);
        }, (o, { time }) => (o.rotation.y = Math.sin(time * 1.2 + i * 2) * 0.5), robot);
        for (const s of [-1, 1]) k.move([s * 0.26, 0.8, 0], (b) => {
          b.cyl(0.07, 0.07, 0.07, IRON, [0, 0, 0], 'x', 10);
          b.beam([0, 0, 0], [0, -0.02, 0.42], 0.06, STEEL, true);
          b.box(0.12, 0.06, 0.14, YELLOW, [0, -0.02, 0.46]);
        }, (o, { time }) => (o.rotation.x = -0.5 - (0.5 + 0.5 * Math.sin(time * 2.4 + i * 2 + s * 1.2)) * 1.3), torso);
      }
    },
  },

  bras: {
    foot: [1.7, 1.2],
    prop: 0.2,
    draw(k) {
      // Quatre bras de pelle sur un seul vilebrequin : chacun a sa bielle, et une barre qui plie son coude. En [hauteur, avancée].
      const [hip, shaft, throwing] = [[0.3, 0.34], [-0.28, 0.36], 0.12];
      const [ear, elbow, long] = [[-0.1, 0.36], [0.2, 0.95], 0.6];
      const [post, horn, tie] = [[0.62, 0.3], [0.14, -0.04], 0.95];
      const [earFar, earAt] = [Math.hypot(ear[0], ear[1]), Math.atan2(ear[1], ear[0])];
      const [hornFar, hornAt] = [Math.hypot(horn[0], horn[1]), Math.atan2(horn[1], horn[0])];
      const places = [-0.6, -0.2, 0.2, 0.6];
      k.draw((b) => {
        b.box(1.7, 0.9, 0.2, CASTING, [0, 0, 0.08]);
        for (const x of places) {
          for (const s of [-1, 1]) b.box(0.05, 0.22, 0.28, IRON, [x + s * 0.105, hip[0], 0.29]);
          b.beam([x + 0.1, 0.38, 0.1], [x + 0.1, post[0], post[1]], 0.055, RUSTY);
        }
        b.cyl(0.05, 0.05, 1.56, CHROME, [0, hip[0], hip[1]], 'x', 12);
        b.cyl(0.035, 0.035, 1.5, CHROME, [0.06, post[0], post[1]], 'x', 10);
        // Les paliers du vilebrequin, et le moteur en bout d'arbre.
        for (const x of [-0.8, 0, 0.8]) b.box(0.07, 0.18, 0.28, CASTING, [x, shaft[0], 0.3]);
        b.cyl(0.17, 0.17, 0.34, YELLOW, [1.02, shaft[0], shaft[1]], 'x', 16);
        b.box(0.3, 0.3, 0.24, IRON, [0.98, shaft[0], 0.14]);
      });
      const crank = k.draw((b) => {
        b.cyl(0.04, 0.04, 0.12, STEEL, [-0.76, 0, 0], 'x', 10);
        [-0.4, 0, 0.4].forEach((x) => b.cyl(0.04, 0.04, 0.26, STEEL, [x, 0, 0], 'x', 10));
        b.cyl(0.04, 0.04, 0.2, STEEL, [0.77, 0, 0], 'x', 10);
        places.forEach((x, i) => b.at(placed([x, 0, 0], [i * 1.9, 0, 0]), () => {
          for (const s of [-1, 1]) b.box(0.04, throwing + 0.12, 0.09, CASTING, [s * 0.065, throwing / 2, 0]);
          b.cyl(0.035, 0.035, 0.15, CHROME, [0, throwing, 0], 'x', 10);
        }));
      });
      crank.position.set(0, shaft[0], shaft[1]);
      const bar = (far: number, w: number, x: number) => k.draw((b) => {
        b.box(w, far, 0.05, STEEL, [x, far / 2, 0]);
        for (const y of [0, far]) b.cyl(0.05, 0.05, w * 1.3, BRASS, [x, y, 0], 'x', 10);
      });
      const arms = places.map((x, i) => {
        const arm = k.draw((b) => {
          b.beam([0, 0, 0], [0, elbow[0], elbow[1]], 0.12, i % 2 ? YELLOW : MINIUM);
          b.cyl(0.09, 0.09, 0.14, CASTING, [0, 0, 0], 'x', 12);
          for (const s of [-1, 1]) b.box(0.03, 0.24, 0.12, IRON, [s * 0.05, -0.02, ear[1]]);
        });
        arm.position.set(x, hip[0], hip[1]);
        const fore = k.draw((b) => {
          b.cyl(0.1, 0.1, 0.16, STEEL, [0, 0, 0], 'x', 12);
          b.beam([0.1, 0, 0], [0.1, horn[0], horn[1]], 0.05, IRON);
          b.cyl(0.035, 0.035, 0.2, CHROME, [0.06, 0, 0], 'x', 8);
          b.beam([0, 0, 0], [0, -0.75, 0.35], 0.1, IRON);
          // Un petit godet à dents, d'une pièce avec l'avant-bras.
          b.box(0.28, 0.2, 0.2, CASTING, [0, -0.8, 0.36], [0.4, 0, 0]);
          for (const s of [-1, 0, 1]) b.beam([s * 0.1, -0.88, 0.32], [s * 0.1, -1.06, 0.16], 0.05, s ? TOOTH : YELLOW);
        }, arm);
        fore.position.set(0, elbow[0], elbow[1]);
        return { x, arm, fore, rod: bar(long, 0.05, 0), link: bar(tie, 0.04, 0.1) };
      });
      for (const o of [crank, ...arms.flatMap((a) => [a.arm, a.rod, a.link])]) o.userData.loose = true;
      let [turn, haste] = [0, 1.3];
      const pose = () => {
        crank.rotation.x = turn;
        arms.forEach(({ x, arm, fore, rod, link }, i) => {
          const a = turn + i * 1.9;
          const [u, v] = [shaft[0] + Math.cos(a) * throwing, shaft[1] + Math.sin(a) * throwing];
          const t = lever(u - hip[0], v - hip[1], earFar, long, -1) - earAt;
          arm.rotation.x = t;
          rod.position.set(x, u, v);
          rod.rotation.x = Math.atan2(hip[1] + Math.sin(t + earAt) * earFar - v, hip[0] + Math.cos(t + earAt) * earFar - u);
          const [p, q] = [hip[0] + Math.cos(t) * elbow[0] - Math.sin(t) * elbow[1], hip[1] + Math.sin(t) * elbow[0] + Math.cos(t) * elbow[1]];
          const g = lever(post[0] - p, post[1] - q, hornFar, tie, 1);
          fore.rotation.x = g - hornAt - t;
          link.position.set(x, post[0], post[1]);
          link.rotation.x = Math.atan2(q + Math.sin(g) * hornFar - post[1], p + Math.cos(g) * hornFar - post[0]);
        });
      };
      pose();
      // Ils s'énervent quand ça broie, sans jamais sauter d'une pose à l'autre.
      k.moves.push(({ dt, grinding }) => {
        haste += ((grinding ? 3 : 1.3) - haste) * Math.min(1, dt * 3);
        turn += dt * haste;
        pose();
      });
    },
  },

  rafistoleurs: {
    foot: [1.1, 1],
    draw(k) {
      k.draw((b) => {
        // Leur nid : une caisse à outils renversée.
        b.box(1.1, 0.5, 0.8, MINIUM, [0, 0.26, 0]);
        b.box(1.12, 0.08, 0.82, YELLOW, [0, 0.52, -0.1], [-0.6, 0, 0]);
        b.box(0.8, 0.3, 0.05, DARK, [0, 0.24, 0.4]);
        for (let i = 0; i < 5; i++) b.beam([-0.4 + i * 0.2, 0.5, 0.1], [-0.45 + i * 0.22, 0.95 + k.rng() * 0.2, 0.16], 0.05, i % 2 ? STEEL : BRASS, true);
        b.trim((kit) => {
          // Trois tiroirs, tirés chacun à leur guise : une boîte à outils, pas une bouche.
          for (const [i, out] of [0.16, 0.03, 0.26].entries()) {
            const y = 0.12 + i * 0.13;
            kit.box(0.86, 0.11, out, RUSTY, [0.03 * i, y, 0.42 + out / 2]);
            kit.box(0.92, 0.12, 0.025, i === 1 ? ZINC : MINIUM, [0.03 * i, y, 0.43 + out], [0, 0, i ? 0.02 : -0.03]);
            kit.box(0.2, 0.025, 0.04, STEEL, [0.03 * i + 0.12, y, 0.46 + out]);
          }
          // Une baladeuse accrochée au coin.
          kit.tube([[0.5, 0.56, 0.3], [0.66, 0.62, 0.4], [0.68, 0.44, 0.46]], [0.014], RUBBER, 10, 6);
          for (const y of [0.34, 0.43]) kit.cyl(0.045, 0.045, 0.02, BRASS, [0.68, y, 0.46], 'y', 10);
        });
        b.shine(new THREE.SphereGeometry(0.032, 8, 6), '#ffb45a', 1.7, [0.68, 0.385, 0.46]);
      });
    },
  },

  ferrailleurs: {
    foot: [1.7, 1.3],
    draw(k) {
      k.draw((b) => {
        // Trois niches de tôle numérotées, portes battantes.
        b.box(1.8, 1.2, 0.12, CASTING, [0, 0, 0.04]);
        for (let i = 0; i < 3; i++) {
          b.box(0.5, 1, 0.5, i === 1 ? metal(k.team, 0.5) : k.steel(), [-0.58 + i * 0.58, 0, 0.3]);
          b.box(0.36, 0.7, 0.04, DARK, [-0.58 + i * 0.58, -0.08, 0.56]);
          b.light(0.12, 0.06, 0.03, '#ffb03a', 2.6, [-0.58 + i * 0.58, 0.4, 0.57]);
        }
        b.box(2, 0.08, 0.8, RUSTY, [0, 0.58, 0.34], [0.2, 0, 0.03]);
        b.box(1.9, 0.07, 0.5, YELLOW, [0, -0.56, 0.5]);
      });
      // Mal fermées, les portes battent quand la machine roule.
      for (let i = 0; i < 3; i++) k.flap([-0.76 + i * 0.58, -0.08, 0.63], [-1.5 + i * 0.3, 0.3], i * 2, (b) => {
        b.box(0.34, 0.7, 0.04, RUSTY, [0.18, 0, 0]);
        for (const y of [-0.24, 0.24]) b.cyl(0.03, 0.03, 0.1, IRON, [0, y, 0], 'y', 8);
      });
    },
  },

  rejeton: {
    foot: [1.3, 1.1],
    draw(k) {
      k.draw((b) => {
        // La couveuse : une cuve ouverte d'où le petit est sorti.
        b.cyl(0.62, 0.62, 0.9, MINIUM, [0, 0, 0.55], 'z', 20);
        b.cyl(0.52, 0.52, 0.04, DARK, [0, 0, 1.01], 'z', 18);
        b.add(new THREE.TorusGeometry(0.6, 0.07, 7, 24), CASTING, [0, 0, 1]);
        b.shine(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 14), '#ff8a3a', 1.6, [0, -0.1, 1.03], [Math.PI / 2, 0, 0]);
        for (const s of [-1, 1]) links(b, [s * 0.4, -0.4, 1], [s * 0.5, -1, 0.9], 0.1, 0.1);
      });
      k.flap([-0.7, 0, 1.06], [-1.9, 0.25], 0, (b) => {
        b.at(placed([0.7, 0, 0.04], [Math.PI / 2, 0, 0]), () => hatch(b, 0.58));
        b.cyl(0.05, 0.05, 0.3, IRON, [0, 0, 0], 'y', 10);
        b.box(0.2, 0.12, 0.05, IRON, [0.1, 0, 0.02]);
      });
    },
  },

  meute: {
    foot: [2, 1.4],
    draw(k) {
      k.draw((b) => {
        // Trois couveuses empilées, une corne pour rappeler la troupe.
        const nests: V3[] = [[-0.55, -0.3, 0.5], [0.55, -0.3, 0.5], [0, 0.62, 0.45]];
        for (const [x, y, z] of nests) {
          b.cyl(0.5, 0.5, 0.95, y > 0 ? metal(k.team, 0.5) : MINIUM, [x, y, z], 'z', 18);
          b.add(new THREE.TorusGeometry(0.49, 0.06, 7, 22), BRASS, [x, y, z + 0.48]);
          b.cyl(0.43, 0.43, 0.04, DARK, [x, y, z + 0.48], 'z', 16);
          b.shine(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 14), '#ff8a3a', 2.2, [x, y - 0.08, z + 0.51], [Math.PI / 2, 0, 0]);
        }
        b.tube([[0.7, 0.6, 0.2], [0.9, 1.2, 0.2], [0.8, 1.7, 0.5], [0.7, 1.8, 1.1]], [0.05, 0.09, 0.15, 0.42], BRASS, 16, 14);
      });
      // La hampe est plantée dans la couveuse du haut et penche vers le dehors ; seule la toile bouge.
      k.draw((b) => {
        b.box(0.18, 0.14, 0.18, IRON, [0, 1.12, 0.5]);
        b.beam([0, 1.1, 0.5], [0, 2.6, 0.85], 0.05, IRON, true);
        b.cloth(0.9, 0.55, metal(k.team, 0), [0.46, 2.28, 0.78]);
      });
    },
  },

  tamis: {
    foot: [1.6, 1.2],
    prop: 0.2,
    draw(k) {
      // Une caisse grillagée posée de travers sur quatre ressorts, pleine de cailloux. Son moteur à balourd la secoue sans arrêt.
      const [tilt, high, out, rest] = [0.5, 0.1, 0.74, 0.34];
      const lugs = [-1, 1].flatMap((x) => [-0.4, 0.4].map((z) => new THREE.Vector3(x * 0.7, -0.2, z)));
      const turned = lugs.map((l) => l.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt).add(new THREE.Vector3(0, high, out)));
      const feet = turned.map((l) => new THREE.Vector3(l.x, l.y - rest, l.z));
      k.draw((b) => {
        for (const x of [-0.7, 0.7]) b.box(0.14, 0.12, 1.3, IRON, [x, -0.72, 0.62]);
        b.box(1.4, 0.1, 0.12, IRON, [0, -0.72, 1.2]);
        for (const f of feet) {
          b.beam([f.x, -0.7, f.z], [f.x, f.y - 0.03, f.z], 0.11, RUSTY);
          b.cyl(0.12, 0.12, 0.05, CASTING, [f.x, f.y - 0.02, f.z], 'y', 12);
        }
      });
      const springs = feet.map(() => k.draw((b) => {
        for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(0.085, 0.022, 5, 12), STEEL, [0, -(i + 0.5) * (rest / 5), 0], [Math.PI / 2, 0.15, 0]);
      }));
      let turn = 0;
      const tray = k.move([0, high, out], (b) => {
        for (const s of [-1, 1]) {
          b.box(0.08, 0.34, 1.1, MINIUM, [s * 0.78, 0, 0]);
          b.box(1.6, 0.34, 0.08, MINIUM, [0, 0, s * 0.55]);
        }
        for (const l of lugs) b.box(0.18, 0.05, 0.18, IRON, [l.x, l.y + 0.02, l.z]);
        for (let i = 0; i < 13; i++) b.box(0.025, 0.03, 1.1, STEEL, [-0.72 + i * 0.12, -0.1, 0]);
        for (let i = 0; i < 8; i++) b.box(1.5, 0.03, 0.025, STEEL, [0, -0.12, -0.48 + i * 0.137]);
        for (let i = 0; i < 12; i++) b.add(new THREE.IcosahedronGeometry(0.07 + k.rng() * 0.09, 0), k.steel(), [wobble(k.rng) * 0.66, 0, wobble(k.rng) * 0.42], [k.rng() * 3, k.rng() * 3, 0]);
        b.cyl(0.17, 0.17, 0.2, YELLOW, [0.92, 0, 0], 'x', 16);
        b.cyl(0.04, 0.04, 0.2, CHROME, [1.08, 0, 0], 'x', 8);
      }, (o, { dt }) => {
        turn = (turn + Math.min(dt, 0.05) * 27) % (Math.PI * 2);
        o.position.set(0, high + Math.cos(turn) * 0.035, out + Math.sin(turn) * 0.035);
        // Le balourd est du côté où la caisse part.
        weight.rotation.x = turn - tilt;
        springs.forEach((s, i) => {
          top.copy(turned[i]);
          top.y += o.position.y - high;
          top.z += o.position.z - out;
          aim(s, top, feet[i]);
          s.scale.y = top.distanceTo(feet[i]) / rest;
        });
      });
      tray.rotation.x = tilt;
      const top = new THREE.Vector3();
      const weight = k.draw((b) => {
        b.cyl(0.08, 0.08, 0.1, CASTING, [0, 0, 0], 'x', 10);
        for (const a of [-0.7, 0, 0.7]) b.box(0.08, 0.2, 0.15, BRASS, [0, Math.cos(a) * 0.13, Math.sin(a) * 0.13], [a, 0, 0]);
      }, tray);
      weight.position.set(1.12, 0, 0);
      springs.forEach((s, i) => {
        s.userData.loose = true;
        aim(s, turned[i], feet[i]);
      });
    },
  },

  longuevue: {
    foot: [0.9, 0.9],
    draw(k) {
      k.draw((b) => {
        for (let i = 0; i < 3; i++) b.beam([Math.cos(i * 2.09) * 0.5, 0, Math.sin(i * 2.09) * 0.5], [0, 1.05, 0], 0.08, i ? RUSTY : YELLOW);
        b.cyl(0.14, 0.18, 0.24, IRON, [0, 1.08, 0], 'y', 14);
      });
      const t = k.turn([0, 1.36, 0], [[1.5, 0], [1.1, -0.05], [0.7, -0.1], [-0.6, -0.25], [-1.05, -0.35]]);
      k.draw((b) => b.cyl(0.07, 0.07, 0.24, CHROME, [0, -0.14, 0], 'y', 12), t);
      k.draw((b) => b.at(placed([0, 0, 0], [-0.2, 0, 0]), () => {
        // Trois tubes de laiton qui coulissent, et une lentille grosse comme une assiette.
        let z = -1.1;
        for (const [r, l] of [[0.1, 0.7], [0.15, 0.8], [0.21, 0.9]]) {
          b.cyl(r, r, l, COPPER, [0, 0, z + l / 2], 'z', 18);
          b.cyl(r * 1.16, r * 1.16, 0.08, BRASS, [0, 0, z + l], 'z', 18);
          z += l * 0.94;
        }
        b.cyl(0.32, 0.2, 0.26, COPPER, [0, 0, z + 0.1], [Math.PI / 2, 0, 0], 20);
        b.cyl(0.27, 0.27, 0.03, metal('#9fc0bd', 0.05), [0, 0, z + 0.24], 'z', 20);
        b.box(0.12, 0.12, 0.3, DARK, [0, -0.04, 0]);
      }), t);
    },
  },

  phare: {
    foot: [1.1, 1.1],
    guy: 1.2,
    draw(k) {
      k.draw((b) => {
        // Le haut d'un phare de côte, arraché avec sa rambarde.
        for (let i = 0; i < 4; i++) b.cyl(0.5 - i * 0.035, 0.535 - i * 0.035, 0.32, i % 2 ? metal('#877e68', 0.95) : metal('#5b2a1f', 0.95), [0, 0.16 + i * 0.32, 0], 'y', 18);
        b.cyl(0.72, 0.6, 0.1, IRON, [0, 1.34, 0], 'y', 18);
        for (let i = 0; i < 10; i++) b.box(0.03, 0.3, 0.03, IRON, [Math.cos(i * 0.628) * 0.68, 1.52, Math.sin(i * 0.628) * 0.68]);
        b.add(new THREE.TorusGeometry(0.68, 0.022, 5, 26), IRON, [0, 1.67, 0], [Math.PI / 2, 0, 0]);
        for (let i = 0; i < 6; i++) b.box(0.05, 0.7, 0.05, BRASS, [Math.cos(i * 1.047) * 0.44, 1.7, Math.sin(i * 1.047) * 0.44]);
        b.cyl(0.05, 0.58, 0.42, GREEN, [0, 2.26, 0], 'y', 14);
        b.add(new THREE.SphereGeometry(0.09, 10, 8), BRASS, [0, 2.52, 0]);
      });
      k.spin([0, 1.7, 0], 'y', 1.1, (b) => {
        for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(0.28 - Math.abs(i - 2) * 0.04, 0.03, 5, 18), BRASS, [0, -0.22 + i * 0.11, 0], [Math.PI / 2, 0, 0]);
        b.shine(new THREE.SphereGeometry(0.17, 14, 10), '#ffcf7a', 3, [0, 0, 0]);
        b.box(0.03, 0.56, 0.46, DARK, [-0.26, 0, 0]);
      });
    },
  },

  cloche: {
    foot: [1.3, 1.1],
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) {
          for (const z of [-0.45, 0.45]) b.beam([s * 0.72, 0, z], [s * 0.62, 1.75, 0], 0.13, z > 0 ? RUSTY : YELLOW);
          b.box(0.2, 0.2, 0.3, IRON, [s * 0.62, 1.76, 0]);
        }
        b.cyl(0.09, 0.09, 1.4, STEEL, [0, 1.8, 0], 'x', 10);
      });
      // Pendue à deux colliers sur l'arbre : plus la machine roule, plus elle se balance.
      let sway = 0.1;
      k.move([0, 1.8, 0], (b) => b.at(new THREE.Matrix4().makeScale(0.9, 0.95, 0.9), () => {
        b.cyl(0.14, 0.14, 0.34, BRASS, [0, 0, 0], 'x', 14);
        b.box(0.3, 0.2, 0.2, IRON, [0, -0.2, 0]);
        b.lathe([[0.62, -1.35], [0.55, -1.27], [0.42, -0.95], [0.36, -0.55], [0.27, -0.36], [0.1, -0.26], [0, -0.25]], GREEN, [0, 0, 0], [0, 0, 0], 26);
        for (const [y, r] of [[-1.24, 0.55], [-0.6, 0.375]]) b.add(new THREE.TorusGeometry(r, 0.025, 6, 26), COPPER, [0, y, 0], [Math.PI / 2, 0, 0]);
        b.cyl(0.53, 0.53, 0.02, DARK, [0, -1.27, 0], 'y', 22);
        b.add(new THREE.SphereGeometry(0.13, 12, 8), RUSTY, [0.1, -1.42, 0]);
        // La fêlure, ressoudée à la va-vite.
        for (let i = 0; i < 5; i++) b.box(0.13, 0.05, 0.05, STEEL, [wobble(k.rng) * 0.03, -1.15 + i * 0.13, 0.53 - i * 0.035], [0, 0, wobble(k.rng)]);
      }), (o, { time, dt, pace }) => {
        sway += (0.08 + 0.24 * Math.min(1, pace) - sway) * Math.min(1, dt);
        o.rotation.x = Math.sin(time * 2.6) * sway;
      });
    },
  },

  chalut: {
    foot: [1.9, 1],
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) {
          truss(b, [s * 0.7, -0.1, 0], [s * 1.05, 0.75, 1.35], 0.2, YELLOW, 5);
          b.beam([s * 0.7, 0.6, 0], [s * 1.0, 0.7, 1.2], 0.03, RUBBER, true);
        }
        b.cyl(0.13, 0.13, 2.4, RUSTY, [0, 0.8, 1.38], 'x', 12);
        // Le filet : des mailles de chaîne en forme de sac, et la prise du jour.
        const ring = (t: number): [number, number, number][] => Array.from({ length: 9 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          const r = [0.85, 1, 0.92, 0.6, 0.15][t];
          return [Math.cos(a) * r, 0.62 - t * 0.42, 1.4 + Math.sin(a) * r * 0.45];
        });
        const rings = [0, 1, 2, 3, 4].map(ring);
        for (const r of rings) b.tube(r, [0.026], IRON, 22, 5);
        for (let i = 0; i < 8; i++) b.tube(rings.map((r) => r[i]), [0.026], RUSTY, 10, 5);
        for (let i = 0; i < 16; i++) b.box(0.14 + k.rng() * 0.3, 0.08 + k.rng() * 0.2, 0.14 + k.rng() * 0.26, k.steel(), [wobble(k.rng) * 0.55, -0.75 + k.rng() * 0.75, 1.4 + wobble(k.rng) * 0.25], [k.rng() * 3, k.rng() * 3, 0]);
        b.add(new THREE.TorusGeometry(0.26, 0.09, 8, 18), RUBBER, [0.3, 0, 1.6], [0.7, 0.4, 0]);
      });
    },
  },

  vigie: {
    foot: [0.8, 0.8],
    guy: 2.3,
    draw(k) {
      k.draw((b) => {
        b.beam([0, 0, 0], [0.08, 4.4, 0], 0.15, metal('#6b5440', 0.8), true);
        ladder(b, 3.1, 1.2, [0, 0, 0.06]);
        // Un tonneau scié en deux, assez grand pour un guetteur.
        b.add(new THREE.CylinderGeometry(0.56, 0.42, 0.62, 18, 1, true), metal('#6e4f34', 0.8), [0.05, 3.3, 0]);
        b.add(new THREE.CylinderGeometry(0.52, 0.38, 0.62, 18, 1, true).scale(-1, 1, 1), DARK, [0.05, 3.3, 0]);
        b.cyl(0.42, 0.42, 0.06, RUSTY, [0.05, 3.02, 0], 'y', 18);
        for (const y of [3.12, 3.48]) b.add(new THREE.TorusGeometry(y > 3.3 ? 0.545 : 0.47, 0.03, 5, 22), IRON, [0.05, y, 0], [Math.PI / 2, 0, 0]);
        // Le guetteur : un manteau, un casque de soudeur.
        b.cyl(0.1, 0.2, 0.5, metal('#4b3c2c', 1), [0.24, 3.62, 0.1], 'y', 10);
        b.add(new THREE.SphereGeometry(0.13, 12, 9), DARK, [0.24, 3.98, 0.11]);
        b.box(0.17, 0.06, 0.06, BRASS, [0.24, 4, 0.22]);
        for (const [y, s] of [[4.35, 1], [2.5, -1], [1.9, 1]]) b.cloth(0.6, 0.42, y > 4 ? metal(k.team, 0) : k.steel(), [s * 0.34, y, -0.02], [0, 0.2, s * 0.1]);
        b.cyl(0.24, 0.24, 0.03, metal('#b9c4c4', 0.05), [-0.5, 3.75, 0.2], [1.2, 0, 0.3], 16);
      });
    },
  },

  bandit: {
    foot: [1.4, 1.8],
    draw(k) {
      k.draw((b) => {
        // Une machine à sous géante, toute cabossée. Son bras marche encore.
        // Le coffre a une vraie fenêtre : les rouleaux tournent dedans, tous dans le même sens.
        b.at(placed([0, 0, 0.32], [0, 0, 0.05]), () => {
          b.box(1.3, 0.88, 0.62, MINIUM, [0, -0.41, 0]);
          b.box(1.3, 0.29, 0.62, MINIUM, [0, 0.705, 0]);
          b.box(1.3, 0.54, 0.22, DARK, [0, 0.29, -0.2]);
          for (const s of [-1, 1]) b.box(0.13, 0.54, 0.62, MINIUM, [s * 0.585, 0.29, 0]);
        });
        b.cyl(0.04, 0.04, 1.1, STEEL, [-0.015, 0.3, 0.45], [0, 0, Math.PI / 2 + 0.05], 8);
        b.add(new THREE.CylinderGeometry(0.65, 0.65, 0.6, 26, 1, false, Math.PI / 2, Math.PI), COPPER, [-0.04, 0.84, 0.32], [Math.PI / 2, 0, 0]);
        b.box(1.16, 0.09, 0.16, BRASS, [0, 0.6, 0.64], [0, 0, 0.05]);
        b.box(1.16, 0.09, 0.16, BRASS, [0.02, 0, 0.64], [0, 0, 0.05]);
        b.box(0.9, 0.2, 0.34, BRASS, [0.04, -0.62, 0.72], [0.3, 0, 0.05]);
        for (let i = 0; i < 14; i++) b.cyl(0.055, 0.055, 0.02, BRASS, [wobble(k.rng) * 0.4, -0.52 + k.rng() * 0.08, 0.7 + wobble(k.rng) * 0.12], [k.rng(), 0, k.rng()], 10);
        for (let i = 0; i < 11; i++) if (k.rng() < 0.75) b.shine(new THREE.SphereGeometry(0.05, 8, 6), i % 2 ? '#ff5a2a' : '#ffc23a', 2.6, [-0.04 + Math.cos((i / 10) * Math.PI) * 0.55, 0.88 + Math.sin((i / 10) * Math.PI) * 0.53, 0.64]);
        b.decal('crâne', 0.4, 0.4, [-0.04, 1.08, 0.64]);
        b.beam([0.7, 0, 0.34], [1, 0.1, 0.5], 0.09, IRON, true);
        b.beam([1, 0.1, 0.5], [1.05, 0.92, 0.66], 0.07, STEEL, true);
        b.add(new THREE.SphereGeometry(0.15, 14, 10), metal('#b3261a', 0.2), [1.06, 1, 0.68]);
      });
      for (let i = 0; i < 3; i++) k.spin([-0.35 + i * 0.335, 0.3 + (i - 1) * 0.016, 0.45], 'x', [3, 4.4, 6.1][i], (b) => {
        b.cyl(0.155, 0.155, 0.28, metal('#cfc6ae', 0.5), [0, 0, 0], 'x', 20);
        for (let n = 0; n < 6; n++) b.at(placed([0, 0, 0], [n * 1.047, 0, 0]), () => b.box(0.14, 0.02, 0.09, n % 3 === 0 ? metal('#b3261a', 0.4) : n % 2 ? BRASS : DARK, [0, 0.157, 0]));
      });
    },
  },

  bidonville: {
    foot: [2.1, 1.9],
    guy: 1.73,
    draw(k) {
      k.draw((b) => {
        b.box(2.2, 0.12, 2, RUSTY, [0, 0.08, 0], [0.02, 0, -0.03]);
        // Quatre cabanes posées les unes sur les autres, jamais d'aplomb.
        const huts: [number, number, number, number, number][] = [[-0.58, 0.14, 0.3, 0.9, 0.2], [0.55, 0.14, -0.2, 0.96, -0.35], [-0.1, 1.24, 0.02, 0.82, 0.6], [0.72, 1.32, -0.3, 0.6, -0.9]];
        for (const [x, y, z, size, yaw] of huts) shack(b, k.rng, k.team, [x, y, z], size, [wobble(k.rng) * 0.09, yaw, wobble(k.rng) * 0.09]);
        ladder(b, 1.4, 0.9, [-0.62, 0.9, 0.62], [0.2, 0.2, 0.1]);
        for (const [x, z] of [[-1, 0.9], [1, 0.9], [1, -0.9], [-1, -0.9]]) b.beam([x, 0, z], [x * 0.95, 1.3 + k.rng() * 0.8, z], 0.06, RUSTY, true);
        // Le linge qui sèche.
        b.beam([-1, 1.5, 0.9], [1, 1.6, 0.9], 0.015, RUBBER, true);
        for (let i = 0; i < 5; i++) b.cloth(0.26, 0.34, [metal(k.team, 0), metal('#a89f86', 0), metal('#5d6b72', 0)][i % 3], [-0.72 + i * 0.36, 1.36, 0.9]);
      });
    },
  },

  avion: {
    foot: [1.7, 2.3],
    guy: 1.73,
    draw(k) {
      k.draw((b) => b.at(placed([0, 0.75, 0.55], [0.34, 0, 0.12]), () => {
        const [r, l] = [0.72, 3.9];
        // Le fuselage pique vers l'avant : la cabine est quelque part dans la machine.
        for (let i = 0; i < 5; i++) b.band(r * (i > 3 ? 0.72 : 1), r * (i > 2 ? (i > 3 ? 0.46 : 0.99) : 1), l / 5 + 0.02, i % 2 ? ZINC : metal('#b3b4ae', 0.5, 'zinc'), [0, 0.1 * Math.max(0, i - 3), 0.3 - i * (l / 5)], [-Math.PI / 2, 0, 0], 24);
        for (const s of [-1, 1]) {
          for (let i = 0; i < 9; i++) if (i !== 4) b.light(0.02, 0.17, 0.12, i % 4 ? '#ffb45a' : '#3a2c20', i % 4 ? 1.3 : 0.2, [s * r * 0.985, 0.16, 0.35 - i * 0.28], [0, 0, s * 0.2]);
          b.box(0.02, 0.09, 2.7, metal(k.team, 0.4), [s * r * 0.99, -0.06, -0.8]);
          // Moignons d'aile, un réacteur sous chacun.
          b.at(placed([s * 1.05, -0.22, -0.6], [0, s * 0.42, s * 0.16]), () => {
            b.box(1.1, 0.13, 0.95, ZINC, [0, 0, 0]);
            for (let i = 0; i < 4; i++) b.box(0.1 + k.rng() * 0.25, 0.05, 0.12, BURNT, [s * (0.55 + k.rng() * 0.1), wobble(k.rng) * 0.04, -0.36 + i * 0.24], [0, wobble(k.rng) * 0.4, wobble(k.rng) * 0.4]);
          });
          b.cyl(0.32, 0.27, 1, STEEL, [s * 1.2, -0.5, -0.5], [Math.PI / 2, 0, 0], 20);
          b.cyl(0.25, 0.25, 0.05, DARK, [s * 1.2, -0.5, 0.01], 'z', 18);
          b.add(new THREE.TorusGeometry(0.31, 0.05, 7, 20), CHROME, [s * 1.2, -0.5, 0]);
          b.shine(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 16), '#ff6a1a', 3.4, [s * 1.2, -0.5, -1.01], [Math.PI / 2, 0, 0]);
        }
        // La dérive, et les deux petits plans de queue.
        b.at(placed([0, 1.15, -2.95], [0.42, 0, 0]), () => {
          b.box(0.1, 1.7, 0.8, metal(k.team, 0.35), [0, 0.1, 0]);
          b.box(0.12, 0.34, 0.82, ZINC, [0, 0.6, 0]);
        });
        for (const s of [-1, 1]) b.box(1, 0.08, 0.5, ZINC, [s * 0.65, 0.3, -2.95], [0, s * 0.3, s * 0.1]);
        // La déchirure : couples à nu, tôle retroussée.
        for (let i = 0; i < 12; i++) b.box(0.2, 0.36 + k.rng() * 0.3, 0.03, i % 3 ? ZINC : BURNT, [Math.cos(i * 0.524) * r * 1.08, Math.sin(i * 0.524) * r * 1.08, 0.75], [0.3 * Math.sin(i), 0.3 * Math.cos(i), i * 0.524 - 1.571]);
        for (const z of [0.5, -0.4]) b.add(new THREE.TorusGeometry(r * 1.03, 0.05, 6, 28), IRON, [0, 0, z]);
      }));
      for (const s of [-1, 1]) k.nozzle([s * 1.2, 0.62, -0.6], Math.PI);
    },
  },

  machoire: {
    foot: [2.3, 1.2],
    draw(k) {
      k.draw((b) => {
        // Mâchoire du bas : un godet de pelle de carrière.
        b.box(2.3, 0.14, 1.3, MINIUM, [0, -0.42, 0.7], [0.16, 0, 0]);
        for (const s of [-1, 1]) {
          b.box(0.14, 0.72, 1.3, MINIUM, [s * 1.12, -0.1, 0.62], [0.16, s * 0.05, 0]);
          b.cyl(0.24, 0.24, 0.3, CASTING, [s * 1.2, 0.3, 0.16], 'x', 16);
          b.beam([s * 1.02, -0.5, 0], [s * 1.02, -0.4, 0.5], 0.18, IRON);
        }
        for (let i = 0; i < 6; i++) b.at(placed([-0.95 + i * 0.38, -0.5, 1.34], [0.5, 0, 0]), () => {
          b.box(0.25, 0.2, 0.3, CASTING, [0, 0, 0]);
          b.cyl(0.015, 0.12, 0.55, i % 3 ? STEEL : YELLOW, [0, 0.34, 0.02], 'y', 5);
        });
        // Deux montants tiennent les vérins au-dessus de la mâchoire.
        for (const s of [-1, 1]) {
          b.beam([s * 1.06, -0.3, 0], [s * 1.06, 1.8, 0], 0.17, IRON);
          b.beam([s * 0.6, 0.4, -0.02], [s * 1.06, 1.4, -0.02], 0.09, RUSTY);
        }
        b.beam([-1.06, 1.74, -0.02], [1.06, 1.74, -0.02], 0.1, IRON);
        b.cyl(0.09, 0.09, 2.5, CHROME, [0, 0.36, 0.16], 'x', 12);
      });
      // Mâchoire du haut : elle baille en roulant, et mâche quand le broyeur tourne.
      let chew = 0;
      const upper = k.move([0, 0.36, 0.16], (b) => {
        for (const x of [-0.7, 0.05, 0.8]) b.beam([x, 0, 0], [x, 0.2, 0.16], 0.2, CASTING);
        b.box(2.3, 0.18, 1.4, MINIUM, [0, 0.2, 0.8]);
        b.box(2.5, 0.3, 0.2, CASTING, [0, 0.16, 1.5]);
        fangs(b, k.rng, 2.2, 7, 0.13, 0.62, [0, 0.06, 1.5]);
        for (const x of [-0.7, 0.05, 0.8]) b.box(0.16, 0.24, 1.4, CASTING, [x, 0.38, 0.7]);
        // Deux yeux de camion, un crevé.
        for (const s of [-1, 1]) {
          b.cyl(0.24, 0.2, 0.2, DARK, [s * 0.72, 0.5, 1.25], [Math.PI / 2 - 0.2, 0, 0], 18);
          b.shine(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 18), '#ffb03a', s > 0 ? 2.8 : 0.25, [s * 0.72, 0.52, 1.36], [Math.PI / 2 - 0.2, 0, 0]);
        }
      }, (o, { time, dt, grinding }) => {
        chew += ((grinding ? 1 : 0) - chew) * Math.min(1, dt * 7);
        o.rotation.x = THREE.MathUtils.lerp(-0.5 + Math.sin(time * 1.1) * 0.12, -0.42 + Math.sin(time * 9) * 0.26, chew);
      });
      upper.rotation.x = -0.5;
      const rams = k.struts();
      const across = new THREE.Vector3(1, 0, 0);
      for (const s of [-1, 1]) rams.ram(
        { on: null, at: new THREE.Vector3(s * 1.06, 1.65, 0.2), foot: new THREE.Vector3(s * 1.06, 1.65, 0.07), pin: across },
        { on: upper, at: new THREE.Vector3(s * 1.06, 0.4, 0.75), foot: new THREE.Vector3(s * 1.06, 0.28, 0.75), pin: across }, 0.065, 0.565);
      rams.update();
      k.moves.push(() => rams.update());
    },
  },

  grandroue: {
    foot: [1.3, 2],
    draw(k) {
      const [r, y] = [1.85, 2.35];
      k.draw((b) => {
        for (const s of [-1, 1]) for (const z of [-0.95, 0.95]) truss(b, [s * 0.5, 0, z], [s * 0.5, y, 0], 0.16, z > 0 ? YELLOW : MINIUM, 6);
        for (const s of [-1, 1]) b.box(0.18, 0.3, 0.3, CASTING, [s * 0.5, y, 0]);
        b.box(1.3, 0.14, 2.1, IRON, [0, 0.06, 0]);
        // Un moteur au pied, et une longue courroie jusqu'au moyeu.
        b.cyl(0.15, 0.15, 0.22, YELLOW, [0.49, 0.32, 0], 'x', 16);
        b.box(0.24, 0.12, 0.3, IRON, [0.49, 0.16, 0]);
        b.at(ACROSS, () => belt(b, [0, y], 0.3, [0, 0.32], 0.09, 0.08, 0.68));
      });
      k.spin([0, 0.32, 0], 'x', (0.32 * 0.3) / 0.09, (b) => b.at(ACROSS, () => {
        pulley(b, 0.09, 0.1, STEEL, 0.68);
        b.cyl(0.03, 0.03, 0.2, CHROME, [0, 0, 0.64], 'z', 8);
      }));
      k.spin([0, y, 0], 'x', 0.32, (b) => {
        b.cyl(0.09, 0.09, 1.38, STEEL, [0.06, 0, 0], 'x', 12);
        b.at(ACROSS, () => pulley(b, 0.3, 0.1, BRASS, 0.68));
        for (const s of [-1, 1]) {
          b.add(new THREE.TorusGeometry(r, 0.055, 7, 40), MINIUM, [s * 0.24, 0, 0], [0, Math.PI / 2, 0]);
          b.add(new THREE.TorusGeometry(r * 0.6, 0.035, 6, 30), IRON, [s * 0.24, 0, 0], [0, Math.PI / 2, 0]);
          b.cyl(0.24, 0.24, 0.08, BRASS, [s * 0.3, 0, 0], 'x', 16);
        }
        for (let i = 0; i < 10; i++) b.at(placed([0, 0, 0], [i * 0.628, 0, 0]), () => {
          for (const s of [-1, 1]) b.beam([s * 0.24, 0, 0], [s * 0.24, r, 0], 0.045, i % 2 ? YELLOW : RUSTY);
          // Des nacelles taillées dans des bidons : une a disparu.
          if (i !== 3) {
            b.cyl(0.2, 0.2, 0.5, i % 3 === 0 ? metal(k.team, 0.5) : k.steel(), [0, r, 0], 'x', 14);
            for (const x of [-0.14, 0.14]) b.cyl(0.215, 0.215, 0.05, IRON, [x, r, 0], 'x', 14);
          }
          if (k.rng() < 0.8) for (const s of [-1, 1]) b.shine(new THREE.SphereGeometry(0.055, 8, 6), i % 2 ? '#ff5a2a' : '#ffc23a', 2.8, [s * 0.3, r * 0.81, 0.02]);
        });
      });
    },
  },

  clocher: {
    foot: [1.8, 1.8],
    guy: 2,
    draw(k) {
      // Tout penche avec la tour : la cloche et la girouette aussi.
      const tower = new THREE.Group();
      tower.rotation.set(0.05, 0, -0.08);
      k.root.add(tower);
      k.draw((b) => {
        const slate = metal('#38434a', 0.6);
        // La tour de brique, cerclée de fer pour ne pas éclater.
        b.box(1.6, 2.3, 1.6, BRICK, [0, 1.15, 0]);
        for (const y of [0.35, 1.15, 1.95]) b.box(1.7, 0.12, 1.7, IRON, [0, y, 0]);
        for (let f = 0; f < 4; f++) b.at(placed([0, 0, 0], [0, f * 1.571, 0]), () => {
          b.box(0.34, 0.7, 0.05, DARK, [0, 1.55, 0.8]);
          if (f % 2) b.light(0.22, 0.5, 0.03, '#ffa24e', 1.5, [0, 1.52, 0.83]);
          b.box(0.5, 0.42, 0.07, k.steel(), [wobble(k.rng) * 0.5, 0.7, 0.82], [0, 0, wobble(k.rng) * 0.3]);
          // L'étage des cloches : quatre piles d'angle et des arcs.
          b.box(0.32, 1.2, 0.32, BRICK, [0.66, 2.9, 0.66]);
          b.add(new THREE.TorusGeometry(0.44, 0.07, 6, 14, Math.PI), BRICK, [0, 3.12, 0.72]);
        });
        b.box(1.76, 0.16, 1.76, slate, [0, 3.56, 0]);
        b.cyl(0.05, 0.05, 1.36, STEEL, [0, 3.38, 0], 'z', 10);
        for (const s of [-1, 1]) b.box(0.2, 0.26, 0.1, IRON, [0, 3.4, s * 0.62]);
        // La flèche, trouée, son ardoise qui s'en va.
        b.at(placed([0, 3.62, 0], [0, Math.PI / 4, 0]), () => {
          b.cyl(0.03, 1.2, 2.5, slate, [0, 1.25, 0], 'y', 4);
          for (let i = 0; i < 4; i++) b.at(placed([0, 1.25, 0], [0, i * 1.571, 0]), () => b.beam([1.2, -1.22, 0], [0.03, 1.26, 0], 0.07, GREEN));
        });
        for (let i = 0; i < 4; i++) b.box(0.45, 0.32, 0.05, k.steel(), [wobble(k.rng) * 0.2, 4 + i * 0.3, 0.72 - i * 0.12], [-0.33, 0, wobble(k.rng) * 0.3]);
        b.beam([0, 6.05, 0], [0, 6.9, 0], 0.05, IRON, true);
        for (const s of [-1, 1]) links(b, [s * 0.86, 2.5, 0.8], [s * 1.2, 0.1, 1.1], 0.2, 0.1);
      }, tower);
      let sway = 0.1;
      k.move([0, 3.38, 0], (b) => b.at(new THREE.Matrix4().makeScale(0.85, 0.85, 0.85), () => {
        b.cyl(0.1, 0.1, 0.3, BRASS, [0, 0, 0], 'z', 12);
        b.lathe([[0.42, -1], [0.36, -0.93], [0.28, -0.7], [0.22, -0.43], [0.12, -0.31], [0, -0.29]], GREEN, [0, 0, 0], [0, 0, 0], 22);
        b.beam([0, -0.32, 0], [0, 0, 0], 0.06, IRON);
        b.add(new THREE.SphereGeometry(0.1, 10, 8), RUSTY, [0.04, -1.04, 0]);
      }), (o, { time, dt, pace }) => {
        sway += (0.1 + 0.25 * Math.min(1, pace) - sway) * Math.min(1, dt);
        o.rotation.z = Math.sin(time * 2.2) * sway;
      }, tower);
      // La girouette cherche le vent.
      k.move([0, 6.72, 0], (b) => {
        b.cyl(0.06, 0.06, 0.12, IRON, [0, 0, 0], 'y', 10);
        b.beam([-0.4, 0, 0], [0.4, 0, 0], 0.04, BRASS, true);
        b.cyl(0.01, 0.12, 0.26, BRASS, [0.5, 0, 0], [0, 0, -Math.PI / 2], 4);
        b.box(0.24, 0.24, 0.03, BRASS, [-0.42, 0, 0]);
      }, (o, { time }) => (o.rotation.y = Math.sin(time * 0.5) * 0.7 + Math.sin(time * 1.7) * 0.2), tower);
    },
  },

  orgue: {
    foot: [2.2, 1.2],
    guy: 2.16,
    draw(k) {
      k.draw((b) => {
        b.box(2.2, 0.8, 0.9, MINIUM, [0, 0.4, 0]);
        b.box(2.3, 0.1, 1, BRASS, [0, 0.84, 0]);
        b.at(placed([0, 0.42, 0.46], [Math.PI / 2, 0, 0]), () => hatch(b, 0.3));
        // Deux rangs de tuyaux en éventail, chacun avec sa bouche noire.
        for (let row = 0; row < 2; row++) for (let i = 0; i < 9; i++) {
          const t = (i - 4) / 4;
          const [r, h] = [0.1 + (row ? 0.03 : 0), 1.2 + (1 - Math.abs(t)) * 1.3 + (row ? 0.7 : 0) + k.rng() * 0.3];
          b.at(placed([t * 0.95, 0.86, row ? -0.24 : 0.16], [row ? -0.08 : 0.06, 0, -t * 0.22 + wobble(k.rng) * 0.05]), () => {
            const mat = i % 4 === 1 ? GREEN : COPPER;
            b.cyl(r, r, h, mat, [0, h / 2 + 0.2, 0], 'y', 12);
            b.cyl(r, 0.03, 0.22, mat, [0, 0.1, 0], 'y', 12);
            b.cyl(r * 1.15, r, 0.08, BRASS, [0, h + 0.2, 0], 'y', 12);
            b.cyl(r * 0.8, r * 0.8, 0.01, DARK, [0, h + 0.245, 0], 'y', 12);
            b.box(r * 1.4, 0.09, 0.03, DARK, [0, 0.42, r * 0.95]);
          });
        }
        for (let i = 0; i < 16; i++) b.box(0.075, 0.05, 0.3, i % 3 === 1 ? DARK : metal('#cfc6ae', 0.5), [-0.75 + i * 0.1, 0.72, 0.6], [0.1, 0, 0]);
        for (const s of [-1, 1]) b.tube([[s * 1.1, 0.4, 0], [s * 1.45, 0.5, 0.1], [s * 1.4, -0.3, 0.2]], [0.12], COPPER, 12, 10);
      });
    },
  },

  enseigne: {
    foot: [0.7, 0.7],
    guy: 1.87,
    draw(k) {
      k.draw((b) => {
        truss(b, [0, 0, 0], [0, 2.9, 0], 0.26, RUSTY, 8);
        b.at(placed([0.3, 2.5, 0], [0, 0, -0.1]), () => {
          b.box(1.9, 0.85, 0.2, metal('#2b3a44', 0.5), [0.3, 0, 0]);
          b.box(0.6, 0.6, 0.18, metal('#2b3a44', 0.5), [-0.65, 0, 0], [0, 0, 0.785]);
          for (const s of [-1, 1]) {
            b.decal('FAIM', 1.05, 1.05, [0.35, 0, s * 0.12], [0, s < 0 ? Math.PI : 0, 0]);
            for (let i = 0; i < 13; i++) {
              const t = i / 12;
              if (k.rng() < 0.8) for (const y of [-0.38, 0.38]) b.light(0.07, 0.07, 0.05, i % 2 ? '#ff7a3a' : '#ffb85a', (i * 7) % 5 ? 2 : 0.2, [-0.55 + t * 1.75, y, s * 0.13]);
            }
          }
        });
        b.beam([0, 2.9, 0], [1.3, 2.9, 0], 0.07, IRON);
      });
    },
  },

  flammes: {
    foot: [1.6, 0.6],
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) {
          b.cyl(0.1, 0.16, 0.9, DARK, [s * 0.55, 0, 0.45], 'z', 14);
          b.cyl(0.24, 0.12, 0.28, RUSTY, [s * 0.55, 0, 1], [Math.PI / 2, 0, 0], 14);
          // La veilleuse, au fond d'une gueule noire de suie.
          b.shine(new THREE.SphereGeometry(0.035, 8, 6), '#ff8a32', 2.2, [s * 0.55, -0.07, 1.1]);
          b.extra((kit) => {
            kit.cyl(0.215, 0.215, 0.02, matte('#0c0b0a'), [s * 0.55, 0, 1.135], 'z', 16);
            kit.add(new THREE.TorusGeometry(0.235, 0.024, 6, 20), CASTING, [s * 0.55, 0, 1.14]);
            kit.add(new THREE.TorusGeometry(0.11, 0.014, 5, 16), RUSTY, [s * 0.55, 0, 1.15]);
            for (let i = 0; i < 4; i++) kit.box(0.42, 0.016, 0.016, RUSTY, [s * 0.55, 0, 1.15], [0, 0, i * 0.785]);
          });
          b.tube([[s * 0.55, 0.1, 0.2], [s * 0.4, 0.5, 0.3], [s * 0.15, 0.4, 0.2]], [0.05], RUBBER, 10, 6);
        }
        tank(b, 0.24, 0.9, [0, 0.42, 0.25], 'x', metal('#7d2318', 0.5));
        b.decal('warning', 0.3, 0.3, [0, 0.42, 0.5]);
      });
      for (const s of [-1, 1]) k.nozzle([s * 0.55, 0, 1.1], -s * 0.2);
    },
  },

  acide: {
    foot: [1.9, 1.1],
    draw(k) {
      k.draw((b) => {
        const r = 0.54;
        tank(b, r, 1.6, [0, 0.05, 0.55], 'x', ACID);
        // Des regards de verre épais, et ce qui a débordé.
        for (const x of [-0.45, 0.45]) {
          b.shine(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 18), '#7fa03a', 0.6, [x, 0.215, 0.6 + r * 0.98], [Math.PI / 2 - 0.28, 0, 0]);
          b.extra((kit) => {
            kit.cyl(0.19, 0.2, 0.09, CASTING, [x, 0.2, 0.55 + r * 0.98], [Math.PI / 2 - 0.28, 0, 0], 20);
            kit.add(new THREE.TorusGeometry(0.15, 0.03, 7, 20), CASTING, [x, 0.215, 0.6 + r * 0.98], [-0.28, 0, 0]);
            for (let a = 0; a < 8; a++) kit.cyl(0.014, 0.014, 0.03, IRON, [x + Math.cos(a * 0.785) * 0.15, 0.22 + Math.sin(a * 0.785) * 0.15, 0.63 + r * 0.98 - Math.sin(a * 0.785) * 0.04], [Math.PI / 2 - 0.28, 0, 0], 6);
            // Les coulures suivent le ventre de la cuve et la rongent.
            for (const [d, from, long] of [[-0.06, 0.02, 7], [0.02, -0.04, 11], [0.08, 0.04, 5]]) for (let n = 0; n < long; n++) {
              const a = from - n * 0.075;
              kit.box(0.03 - n * 0.0014, r * 0.08, 0.008, n > long - 3 ? RUSTY : ETCHED, [x + d + Math.sin(n + d * 40) * 0.004, 0.05 + Math.sin(a) * r * 1.004, 0.55 + Math.cos(a) * r * 1.004], [-a, 0, 0]);
            }
          });
        }
        for (const s of [-1, 1]) {
          b.tube([[s * 0.6, 0.5, 0.55], [s * 0.9, 1, 0.5], [s * 0.7, 0.8, 0], [s * 0.4, 0.3, -0.1]], [0.08], BRASS, 14, 8);
          b.beam([s * 0.6, -0.55, 0], [s * 0.6, -0.4, 0.8], 0.12, IRON);
        }
        b.decal('crâne', 0.4, 0.4, [0, 0.05, 0.55 + r + 0.01]);
      });
    },
  },

  refroidisseur: {
    foot: [1.4, 1.2],
    draw(k) {
      k.draw((b) => {
        for (let i = 0; i < 3; i++) tank(b, 0.24, 1.1, [-0.48 + i * 0.48, 0.02 + (i % 2) * 0.12, 0.3], 'y', i === 1 ? PALE : metal('#3f6a72', 0.55));
        for (let i = 0; i < 7; i++) b.box(1.35, 0.03, 0.3, CHROME, [0, -0.42 + i * 0.14, 0.62]);
        for (let i = 0; i < 4; i++) b.tube([[-0.5 + i * 0.33, 0.7, 0.3], [-0.4 + i * 0.3, 1, 0.3], [wobble(k.rng) * 0.6, 1.1, -0.2]], [0.045], RUBBER, 9, 6);
      });
    },
  },

  graisse: {
    foot: [1.4, 1.2],
    draw(k) {
      k.draw((b) => {
        b.cyl(0.6, 0.6, 1, YELLOW, [0, 0, 0.6], [0.1, 0, 0.12], 24);
        for (const y of [-0.35, 0, 0.35]) b.cyl(0.63, 0.63, 0.07, IRON, [-y * 0.12, y, 0.6 + y * 0.1], [0.1, 0, 0.12], 24);
        // Ça déborde.
        for (let i = 0; i < 7; i++) b.tube([[Math.cos(i * 0.9) * 0.55, 0.52, 0.6 + Math.sin(i * 0.9) * 0.55], [Math.cos(i * 0.9) * 0.66, 0.4, 0.6 + Math.sin(i * 0.9) * 0.66], [Math.cos(i * 0.9) * 0.64, 0.1 - k.rng() * 0.5, 0.6 + Math.sin(i * 0.9) * 0.64]], [0.07, 0.05, 0.02], metal('#141210', 0), 9, 6);
        b.tube([[0.4, -0.4, 1], [0.9, -0.8, 0.8], [0.7, -1.2, 0.1]], [0.07], RUBBER, 10, 7);
        for (const s of [-1, 1]) b.beam([s * 0.5, -0.6, 0], [s * 0.4, -0.5, 0.8], 0.12, IRON);
      });
    },
  },

  alambic: {
    foot: [1.5, 1.2],
    draw(k) {
      k.draw((b) => {
        const copper = metal('#6f452b', 0.62, 'brass');
        b.add(new THREE.SphereGeometry(0.48, 22, 14), copper, [-0.34, -0.15, 0.52]);
        b.tube([[-0.34, 0.25, 0.52], [-0.3, 0.8, 0.52], [0.1, 0.95, 0.52], [0.45, 0.4, 0.52]], [0.24, 0.12, 0.08, 0.07], copper, 18, 12);
        b.cyl(0.32, 0.32, 0.8, metal('#5a4632', 0.6), [0.48, -0.1, 0.45], 'y', 16);
        for (let i = 0; i < 6; i++) b.add(new THREE.TorusGeometry(0.35, 0.035, 6, 20), copper, [0.48, -0.42 + i * 0.13, 0.45], [Math.PI / 2, 0.08, 0]);
        b.shine(new THREE.CylinderGeometry(0.3, 0.34, 0.08, 18), '#ff6a1a', 3, [-0.34, -0.66, 0.52]);
        b.box(1.4, 0.1, 0.9, IRON, [0.05, -0.74, 0.45]);
      });
    },
  },

  brasero: {
    foot: [1.4, 1.4],
    draw(k) {
      k.draw((b) => {
        b.cyl(0.78, 0.5, 0.42, IRON, [0, 0.3, 0], 'y', 14);
        for (let i = 0; i < 9; i++) {
          const a = i * 0.698;
          b.beam([Math.cos(a) * 0.72, 0.36, Math.sin(a) * 0.72], [Math.cos(a) * 0.9, 1 + (i % 2) * 0.24, Math.sin(a) * 0.9], 0.09, i % 3 ? TOOTH : RUSTY);
        }
        // Un lit de braises, et des charbons à moitié éteints par-dessus.
        b.shine(new THREE.CylinderGeometry(0.7, 0.7, 0.04, 26), '#ff5a1a', 0.9, [0, 0.5, 0]);
        b.extra((kit) => {
          const own = seeded(4127);
          for (let i = 0; i < 46; i++) {
            const [a, q, s] = [own() * 6.28, Math.sqrt(own()) * 0.68, 0.05 + own() * 0.07];
            kit.add(new THREE.IcosahedronGeometry(s, 0).scale(1, 0.7, 1.2), i % 4 ? COAL : ASH, [Math.cos(a) * q, 0.52, Math.sin(a) * q], [own() * 3, own() * 3, 0]);
          }
        });
        for (let i = 0; i < 9; i++) b.shine(new THREE.IcosahedronGeometry(0.14 + k.rng() * 0.1, 0), pick(k.rng, ['#ff6a1a', '#ff3a0a', '#ffb23a']), 3, [wobble(k.rng) * 0.5, 0.52, wobble(k.rng) * 0.5]);
      });
      k.nozzle([0, 0.6, 0]);
      k.nozzles[0].rotation.set(-Math.PI / 2, 0, 0);
    },
  },

  cracheur: {
    foot: [2, 1.2],
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) {
          b.cyl(0.5, 0.42, 1.3, metal('#38332f', 0.6), [s * 0.56, 0, 0.6], 'z', 22);
          b.band(0.62, 0.42, 0.5, BURNT, [s * 0.56, 0, 1.4], [Math.PI / 2, 0, 0], 28);
          b.extra(() => {
            // Une tuyère ouverte : volets, accroche-flammes, et la chambre rouge au fond.
            b.band(0.59, 0.4, 0.5, { ...BURNT, r: 0.9 }, [s * 0.56, 0, 1.4], [Math.PI / 2, 0, 0], 28, true);
            b.add(new THREE.TorusGeometry(0.61, 0.025, 6, 28), IRON, [s * 0.56, 0, 1.64]);
            for (let i = 0; i < 14; i++) b.at(placed([s * 0.56, 0, 1.4], [0, 0, i * 0.4488]), () => b.box(0.05, 0.03, 0.5, IRON, [0, 0.53, 0], [-0.4, 0, 0]));
            for (const r of [0.14, 0.28]) b.add(new THREE.TorusGeometry(r, 0.022, 5, 22), RUSTY, [s * 0.56, 0, 1.3]);
            for (let i = 0; i < 3; i++) b.box(0.8, 0.03, 0.05, RUSTY, [s * 0.56, 0, 1.28], [0, 0, i * 1.047]);
          });
          b.shine(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 24), '#ff5a14', 1.8, [s * 0.56, 0, 1.2], [Math.PI / 2, 0, 0]);
          for (const z of [0.2, 0.6, 1]) b.cyl(0.53, 0.53, 0.08, IRON, [s * 0.56, 0, z], 'z', 22);
        }
        stack(b, 0.16, 1.7, [0, 0.3, 0.3], 0.2);
        b.decal('crâne', 0.34, 0.34, [0, 0.3, 1.02], [-0.7, 0, 0]);
      });
      for (const s of [-1, 1]) k.nozzle([s * 0.56, 0, 1.66]);
    },
  },

  donjon: {
    foot: [1.9, 1.9],
    guy: 2.16,
    draw(k) {
      k.draw((b) => {
        for (let n = 0; n < 3; n++) b.at(placed([wobble(k.rng) * 0.12, n * 0.95, wobble(k.rng) * 0.12], [0, wobble(k.rng) * 0.24, 0]), () => {
          const s = 1.75 - n * 0.16;
          b.box(s * 0.94, 0.95, s * 0.94, DARK, [0, 0.48, 0]);
          for (let f = 0; f < 4; f++) b.at(placed([0, 0.48, 0], [0, f * 1.571, 0]), () => {
            for (let i = 0; i < 2; i++) b.box(s * 0.5, 0.86, 0.1, k.steel(), [(i - 0.5) * s * 0.5, wobble(k.rng) * 0.06, s * 0.5], [wobble(k.rng) * 0.06, 0, wobble(k.rng) * 0.08]);
            if (k.rng() < 0.7) b.light(0.2, 0.3, 0.03, '#ff9a3a', 1.6, [wobble(k.rng) * 0.4, 0.05, s * 0.56]);
          });
        });
        // Les créneaux : des dents de godet.
        for (let f = 0; f < 4; f++) b.at(placed([0, 2.95, 0], [0, f * 1.571, 0]), () => {
          for (let i = 0; i < 4; i++) b.box(0.26, 0.42, 0.12, i % 2 ? ARMOUR : YELLOW, [-0.62 + i * 0.41, 0.16, 0.86], [0.12, 0, 0]);
        });
        b.box(1.8, 0.12, 1.8, IRON, [0, 2.88, 0]);
        // La hampe est au coin, et les deux tourelles à deux hauteurs : aucun tube ne passe à la hauteur de l'autre.
        b.beam([-0.74, 2.9, -0.74], [-0.7, 5, -0.8], 0.05, CHROME, true);
        b.cloth(1.1, 0.8, metal(k.team, 0), [-0.15, 4.9, -0.8]);
        b.cyl(0.3, 0.34, 0.24, RUSTY, [-0.42, 3.04, 0.32], 'y', 14);
        b.cyl(0.27, 0.32, 0.72, OXIDE, [0.45, 3.28, -0.24], 'y', 14);
        for (const y of [3.1, 3.5]) b.cyl(0.32, 0.32, 0.06, IRON, [0.45, y, -0.24], 'y', 14);
      });
      const pole: [number, number, number] = [-0.72, -0.77, 0.2];
      k.turret([-0.42, 3.16, 0.32], 0.18, 0, 'mitrailleuse', [pole, [0.45, -0.24, 0.45]]);
      k.turret([0.45, 3.64, -0.24], 0.18, 0, 'mitrailleuse', [pole]);
    },
  },
  // Celles de signs.ts remplacent les dessins du même nom ci-dessus.
  ...SIGNS,
};

/** Pièces du tambour : dessinées dans son repère, en vrais mètres. `w` : largeur du rouleau, `r` : son rayon. */
interface Drum {
  w: number;
  wide: number;
  r: number;
  u: number;
  /** Entre les deux cages des chenilles, et leurs bouts du dehors. */
  free?: [number, number];
  ends?: [number, number];
}
/** Ce qui barrerait les cages : ça se loge entre elles. */
const BETWEEN = new Set<PieceId>(['tunnelier', 'arrosage', 'fouets', 'moissonneuse', 'pics']);
/** La barre où s'accroche ce qui travaille devant le tambour : [hauteur, avancée], en rayons. */
const BAR: [number, number] = [0.6, 1.42];
/** Deux bras partent des bouts du châssis et passent devant le tambour, au large de ce qui tourne. Rend l'écart du milieu à un bras. */
function outrig(b: Batch, { w, r, free }: Drum, [y, z]: [number, number], thick: number) {
  const x = free ? w * 0.56 + r * 0.15 : w * 0.52 + r * 0.12;
  for (const s of [-1, 1]) {
    // Entre les cages, ils partent des chevalets, au-dessus de la vis.
    const [ry, rz] = !free ? [0, 0] : s < 0 ? [0.6, 1.2] : [1.04, 0.62];
    b.beam([s * x, r * ry, r * rz], [s * x, r * y, r * z], r * thick, YELLOW);
    b.cyl(r * 0.2, r * 0.2, r * 0.26, CASTING, [s * x, r * y, r * z], 'x', 12);
  }
  return x;
}
const DRUM: Partial<Record<PieceId, (k: Bench, d: Drum) => void>> = {
  pics(k, drum) {
    const { w, r } = drum;
    k.draw((b) => {
      const reach = outrig(b, drum, BAR, 0.2);
      b.box(reach * 2, r * 0.3, r * 0.26, OXIDE, [0, r * BAR[0], r * BAR[1]]);
      const n = Math.max(4, Math.round(w / (r * 1.5)));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * w * 0.96;
        // Un croc de défonceuse : il dépasse au-dessus, et plonge devant le tambour pour ouvrir le sol.
        b.tube([[x, r * 1.25, r * 1.2], [x, r * 0.7, r * 1.4], [x, 0, r * 1.4], [x, -r * 0.85, r * 1.5]], [r * 0.08, r * 0.14, r * 0.12, r * 0.03], i % 3 ? TOOTH : YELLOW, 14, 7);
        b.box(r * 0.42, r * 0.4, r * 0.34, IRON, [x, r * BAR[0], r * BAR[1]]);
      }
    });
  },
  rateau(k, { w, wide, r, u, ends }) {
    k.draw((b) => {
      for (const s of [-1, 1]) {
        // Sur les chenilles, l'aile part du chevalet, pas du milieu de la cage.
        const from = ends ? ends[s < 0 ? 0 : 1] + s * r * 0.34 : s * (w * 0.52 + r * 0.3);
        // Sinon il passe devant les pattes et les roues.
        const ahead = ends ? 0 : r * 0.8;
        const to = s * Math.max(wide / 2, Math.abs(from) + r * 1.6);
        truss(b, [from, r * 0.55, ahead - r * 0.8], [to, r * 0.5, ahead + r * 0.2], r * 0.34, YELLOW, 6);
        b.box(r * 0.46, r * 0.6, r * 0.4, IRON, [from - s * r * 0.02, r * 0.35, ahead - r * 0.8]);
        const n = Math.max(3, Math.round(Math.abs(to - from) / (r * 0.42)));
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          const [x, y, z] = [THREE.MathUtils.lerp(from, to, t), r * (0.9 - 0.4 * t), ahead + r * (-0.8 + t)];
          b.tube([[x, y + r * 0.5, z], [x, y, z - r * 0.2], [x, -r * 0.2, z], [x, -r * 0.7, z + r * 0.45]], [r * 0.07, r * 0.08, r * 0.07, r * 0.015], TOOTH, 10, 6);
        }
        b.box(0.14 * u, r * 1.3, r * 1.5, metal(k.team, 0.5), [to, r * 0.1, ahead + r * 0.1], [0.3, 0, s * 0.1]);
      }
    });
  },
  fouets(k, drum) {
    const { r } = drum;
    // Un arbre à lui, devant et au-dessus du tambour, avec son moteur au bout : les chaînes battent le sable sans toucher le reste.
    const [y, z] = [1.5, 1.4];
    let reach = 0;
    k.draw((b) => {
      reach = outrig(b, drum, [y, z], 0.2);
      b.cyl(r * 0.24, r * 0.24, r * 0.5, OXIDE, [reach - r * 0.38, r * y, r * z], 'x', 14);
    });
    k.spin([-r * 0.25, r * y, r * z], 'x', 4, (b) => {
      const span = (reach - r * 0.5) * 2;
      b.cyl(r * 0.11, r * 0.11, reach * 2 - r * 0.6, DARK, [0, 0, 0], 'x', 12);
      const n = Math.max(6, Math.round(span / (r * 0.4)));
      for (let i = 0; i < n; i++) {
        const [x, a] = [((i + 0.5) / n - 0.5) * span, i * 2.4];
        b.at(placed([x, 0, 0], [a, 0, 0]), () => {
          for (let c = 0; c < 3; c++) b.add(new THREE.TorusGeometry(r * 0.09, r * 0.032, 5, 9), IRON, [0, r * (0.16 + c * 0.12), 0], [0, c * 1.571, 0]);
          b.add(new THREE.IcosahedronGeometry(r * 0.13, 0), RUSTY, [0, r * 0.51, 0]);
        });
      }
    }, 'roll');
  },
  tunnelier(k, drum) {
    const { w, r } = drum;
    k.draw((b) => {
      const reach = outrig(b, drum, BAR, 0.24);
      b.cyl(r * 0.16, r * 0.16, reach * 2, OXIDE, [0, r * BAR[0], r * BAR[1]], 'x', 12);
    });
    for (const s of [-1, 1]) {
      const x = s * w * 0.44;
      k.draw((b) => {
        // Son moteur, et le tuyau qui l'alimente depuis la barre.
        b.cyl(r * 0.42, r * 0.46, r * 0.55, DARK, [x, r * 0.4, r * 1.65], 'z', 18);
        b.cyl(r * 0.52, r * 0.52, r * 0.1, BRASS, [x, r * 0.4, r * 1.6], 'z', 18);
        b.tube([[x - s * r * 0.7, r * 0.7, r * 1.42], [x - s * r * 0.6, r * 1.2, r * 1.5], [x - s * r * 0.15, r * 1.15, r * 1.6], [x, r * 0.75, r * 1.7]], [r * 0.09], OXIDE, 14, 8);
      });
      const cone = k.spin([x, r * 0.4, r * 2.04], 'z', 4 * s, (b) => {
        b.cyl(r * 0.16, r * 0.16, r * 0.3, CHROME, [0, 0, -r * 0.08], 'z', 12);
        b.cyl(r * 0.02, r * 0.64, r * 1.8, PALE, [0, 0, r * 0.95], [Math.PI / 2, 0, 0], 18);
        for (let i = 0; i < 26; i++) {
          const t = i / 26;
          const [a, q] = [t * 15, r * 0.64 * (1 - t)];
          b.box(r * 0.26, r * 0.12, r * 0.2, i % 4 ? TOOTH : YELLOW, [Math.cos(a) * q, Math.sin(a) * q, r * (0.12 + 1.75 * t)], [0, 0, a]);
        }
      }, 'roll');
      cone.rotation.order = 'YXZ';
      cone.rotation.x = 0.14;
    }
  },
  arrosage(k, drum) {
    const { w, r } = drum;
    const [y, z] = [2.35, 1.1];
    k.draw((b) => {
      const reach = outrig(b, drum, [y, z], 0.14);
      b.cyl(r * 0.13, r * 0.13, reach * 2, BRASS, [0, r * y, r * z], 'x', 12);
      const n = Math.max(5, Math.round(w / (r * 0.8)));
      for (let i = 0; i < n; i++) {
        // Les buses crachent devant.
        const x = ((i + 0.5) / n - 0.5) * w * 0.96;
        b.cyl(r * 0.05, r * 0.11, r * 0.36, IRON, [x, r * (y - 0.03), r * (z + 0.26)], [Math.PI / 2 + 0.2, 0, 0], 8);
        // Une goutte qui pend et ce qui a déjà rongé la buse.
        b.shine(new THREE.SphereGeometry(r * 0.035, 8, 6).scale(1, 1.7, 1), '#8fae35', 0.7, [x, r * (y - 0.13), r * (z + 0.45)]);
        b.extra((kit) => {
          kit.cyl(r * 0.075, r * 0.06, r * 0.07, BRASS, [x, r * (y - 0.065), r * (z + 0.43)], [Math.PI / 2 + 0.2, 0, 0], 10);
          kit.cyl(r * 0.125, r * 0.1, r * 0.1, ETCHED, [x, r * (y - 0.02), r * (z + 0.2)], [Math.PI / 2 + 0.2, 0, 0], 10);
        });
      }
      for (const s of [-1, 1]) {
        tank(b, r * 0.36, r * 0.9, [s * w * 0.36, r * (y + 0.46), r * z], 'x', ACID);
        for (const q of [-0.3, 0.3]) b.box(r * 0.08, r * 0.2, r * 0.4, IRON, [s * w * 0.36 + q * r, r * (y + 0.12), r * z]);
      }
    });
  },
  godets(k, { w, wide, r, ends }) {
    // Une roue de mine à ciel ouvert, bien plus haute que le filtre, au bout de son bras.
    // Sur les chenilles, elle passe à l'extérieur de la grande cage, qui déborde déjà.
    const edge = ends && -Math.max(-ends[0], wide > w ? Math.max(wide * 0.5, r * 1.6 - ends[0]) : 0);
    const x = edge ? edge - r * 1.7 : -w * 0.52 - r * 1.4;
    const [y, z, big] = [r * 1.75, r * (edge ? 1.3 : 2.4), r * 2.75];
    // Le pied des bras.
    const foot = (s: number): V3 => edge ? [x + s * r * 0.85 + r * 0.7, r * 1.6, -r * 2] : [x + s * r * 0.85, r * 1.3, -r * 1.1];
    k.draw((b) => {
      // Ses deux bras partent de la poutre du tambour, derrière la cage.
      if (edge) for (const s of [-1, 1]) b.beam([-w * 0.48, r * 0.2, -r * 1.62], foot(s), r * 0.24, CASTING);
      else {
        b.beam([-w * 0.52 - r * 0.1, 0, 0], foot(1), r * 0.26, CASTING);
        b.beam([-w * 0.52 - r * 0.1, r * 0.2, -r * 0.6], foot(-1), r * 0.24, CASTING);
        b.beam(foot(-1), foot(1), r * 0.24, CASTING);
      }
      for (const s of [-1, 1]) truss(b, foot(s), [x + s * r * 0.85, y, z], r * 0.34, YELLOW, 6);
      b.cyl(r * 0.24, r * 0.24, r * 2.3, STEEL, [x, y, z], 'x', 14);
      b.box(r * 0.6, r * 0.8, r * 0.8, CASTING, [x + r * 1.2, y, z]);
    });
    k.spin([x, y, z], 'x', 2.2, (b) => {
      for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(big * 0.78, r * 0.11, 7, 34), MINIUM, [s * r * 0.36, 0, 0], [0, Math.PI / 2, 0]);
      b.cyl(big * 0.72, big * 0.72, r * 0.1, CASTING, [0, 0, 0], 'x', 30);
      for (let i = 0; i < 9; i++) b.at(placed([0, 0, 0], [(i * Math.PI * 2) / 9, 0, 0]), () => {
        b.beam([0, 0, r * 0.08], [0, big * 0.76, r * 0.08], r * 0.16, YELLOW);
        b.at(placed([0, big * 0.9, 0], [0.25, 0, 0]), () => {
          b.box(r * 0.95, r * 0.6, r * 0.1, i % 4 ? MINIUM : YELLOW, [0, 0, -r * 0.26]);
          b.box(r * 0.95, r * 0.1, r * 0.56, CASTING, [0, -r * 0.26, 0]);
          for (const s of [-1, 1]) b.box(r * 0.09, r * 0.56, r * 0.5, MINIUM, [s * r * 0.45, 0, 0]);
          for (const q of [-0.3, 0, 0.3]) b.cyl(0.005, r * 0.1, r * 0.4, STEEL, [q * r, r * 0.42, -r * 0.26], 'y', 5);
        });
      });
    }, 'roll');
  },
  moissonneuse(k, drum) {
    const { w, r, u } = drum;
    // Le rouleau passe entre les deux têtes de forage, si elles y sont.
    const [y, z, half] = [0.1, 2.5, w * 0.44 - r * 0.85];
    k.draw((b) => {
      const reach = outrig(b, drum, BAR, 0.24);
      b.box(reach * 2, r * 0.24, r * 0.24, OXIDE, [0, r * BAR[0], r * BAR[1]]);
      for (const s of [-1, 1]) {
        const x = s * (half - r * 0.12);
        b.beam([x, r * BAR[0], r * BAR[1]], [x, r * y, r * z], r * 0.18, YELLOW);
        b.beam([x, r * BAR[0], r * BAR[1]], [x, r * 1.42, r * 2.3], r * 0.12, RUSTY);
        b.beam([x, r * y, r * z], [x, r * 1.42, r * 2.3], r * 0.12, RUSTY);
        b.cyl(r * 0.26, r * 0.26, r * 0.22, BRASS, [x, r * y, r * z], 'x', 14);
      }
      // Le moteur sur la barre, et le carter de sa chaîne.
      b.cyl(r * 0.24, r * 0.24, r * 0.5, MINIUM, [half - r * 0.4, r * 0.95, r * BAR[1]], 'x', 14);
      b.beam([half + r * 0.04, r * 0.95, r * BAR[1]], [half + r * 0.04, r * y, r * z], r * 0.14, DARK);
      b.box(half * 2, 0.12 * u, r * 0.9, metal(k.team, 0.45), [0, r * 1.38, r * 2.4], [-0.35, 0, 0]);
      b.decal('ON AVALE TOUT', r * 1.6, r * 1.6, [0, r * 1.38 + 0.08 * u, r * 2.43], [-Math.PI / 2 - 0.35, 0, 0]);
    });
    k.spin([0, r * y, r * z], 'x', 3.5, (b) => {
      const span = half * 2 - r * 0.6;
      b.cyl(r * 0.36, r * 0.36, span, DARK, [0, 0, 0], 'x', 14);
      b.cyl(r * 0.13, r * 0.13, half * 2, CHROME, [0, 0, 0], 'x', 10);
      const n = Math.max(8, Math.round(w / (r * 0.5)));
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
        const a = c * 2.094 + i * 0.4;
        b.cyl(0.02, r * 0.13, r * 0.65, i % 4 ? TOOTH : YELLOW, [((i + 0.5) / n - 0.5) * span * 0.96, Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6], [a, 0, 0], 5);
      }
    }, 'roll');
  },
};

export interface Host {
  base: DriveId;
  team: string;
  seed: number;
  /** Échelle des pièces de la machine, et celle qu'elle avait quand la pièce a été trouvée. */
  u: number;
  born: number;
}

/** Une pièce trouvée petite reste plus petite que les suivantes : on lit l'histoire de la machine. */
const scaleOf = ({ u, born }: Host) => u * (born / u) ** 0.42;

const pack = (id: PieceId, group: THREE.Group, k: Bench, drum: boolean, spot: THREE.Vector3): Weld => ({ id, group, drum, spot, owner: 0, turntables: k.turntables, guns: k.guns, spinners: k.spinners, nozzles: k.nozzles, moves: k.moves, arcs: [], age: 0 });

/** Soude une pièce là où elle trouve de la place, l'étaye et la câble à ses voisines. */
export function weld(id: PieceId, host: Host, skin: Skin): Weld | null {
  const shape = SHAPES[id]!;
  const rng = seeded(host.seed * 131 + [...id].reduce((s, c) => s * 7 + c.charCodeAt(0), 0) % 100000);
  const k = scaleOf(host);
  const { zone } = PIECES[id];
  const berth = skin.seek(zone, shape.foot[0] * k, shape.foot[1] * k, rng);
  if (!berth) return null;
  const group = new THREE.Group();
  const holder = new THREE.Group();
  const top = berth.face === 'top';
  holder.position.set(...berth.at);
  // Jamais d'équerre : tout est un peu de travers.
  holder.rotation.set(top ? wobble(rng) * 0.05 : 0, berth.yaw + (top ? wobble(rng) * 0.35 : 0), wobble(rng) * (top ? 0.05 : 0.1), 'YXZ');
  holder.scale.setScalar(k);
  group.add(holder);
  const bench = new Bench(holder, rng, host.team, host.base, host.seed);
  shape.draw(bench);
  const props = new Smith(rng, host.seed + 7, k);
  brace(props, rng, skin, berth, k, shape.guy ?? 0, shape.prop ?? 0.42);
  group.add(props.build());
  // Chaque plateau relève ce qui l'entoure avant que la pièce ne s'y inscrive : il ne se gêne pas lui-même.
  group.updateMatrixWorld(true);
  const arcs = bench.sweeps.map(({ table, probes, posts }) => {
    const turned = new THREE.Vector3(0, 0, 1).transformDirection(table.parent!.matrixWorld);
    return survey(table, skin, table.getWorldPosition(new THREE.Vector3()), Math.atan2(turned.x, turned.z), probes.map(([r, low]) => [r * k, low * k]), posts?.map(([x, z, r]) => [x * k, z * k, r * k]));
  });
  skin.stamp(group, new THREE.Matrix4(), berth.owner);
  arcs.forEach(settle);
  return { ...pack(id, group, bench, false, holder.position.clone()), arcs, owner: berth.owner };
}

/** Pieds, équerres, haubans et câbles : ce qui rend l'ensemble crédible, et de plus en plus fouillis. */
function brace(b: Batch, rng: Rng, skin: Skin, berth: Berth, k: number, guy: number, prop: number) {
  const [x, y, z] = berth.at;
  const { face, a, b: d, owner } = berth;
  if (face === 'top') {
    b.box(a * 0.8, 0.08 * k, d * 0.8, pick(rng, SCRAP), [x, y + 0.02 * k, z], [0, wobble(rng) * 0.3, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const [px, pz] = [x + sx * a * 0.42, z + sz * d * 0.42];
      const under = skin.height('top', px, pz, owner);
      const mat = pick(rng, [IRON, RUSTY, YELLOW]);
      if (under !== null && y - under <= 0.12 * k) continue;
      if (under !== null && y - under < a + d) b.beam([px, under - 0.1 * k, pz], [px, y, pz], 0.1 * k, mat);
      else {
        // Ce coin dépasse dans le vide : une jambe de force le ramène à la tôle.
        const hold = skin.near('top', x + sx * a * 0.2, z + sz * d * 0.2, (a + d) * 0.4, owner);
        if (hold) b.beam([hold.at[0], hold.at[1] - 0.1 * k, hold.at[2]], [px, y, pz], 0.1 * k, mat);
      }
    }
    if (guy) for (let i = 0; i < 3; i++) {
      const t = rng() * 6.283;
      const [px, pz] = [x + Math.cos(t) * a * 1.2, z + Math.sin(t) * d * 1.2];
      const under = skin.height('top', px, pz, owner);
      if (under !== null && under < y + guy * k * 0.7) b.beam([px, under, pz], [x, y + guy * k, z], 0.02 * k, RUBBER, true);
    }
  } else {
    const yaw = berth.yaw;
    b.at(placed([x, y, z], [0, yaw, 0]), () => {
      b.box(a * 0.86, d * 0.8, 0.1 * k, pick(rng, SCRAP), [0, 0, -0.02 * k], [0, 0, wobble(rng) * 0.14]);
      for (const s of [-1, 1]) {
        for (const v of [-1, 1]) b.cyl(0.05 * k, 0.06 * k, 0.08 * k, IRON, [s * a * 0.38, v * d * 0.34, 0.05 * k], 'z', 6);
      }
    });
    // Des équerres dessous, et des entretoises derrière chaque coin : elles vont chercher la vraie tôle, même en creux.
    const [out, along]: [V3, V3] = [[Math.sin(yaw), 0, Math.cos(yaw)], [Math.cos(yaw), 0, -Math.sin(yaw)]];
    const flank = face === 'left' || face === 'right';
    const spot = (s: number, v: number, o: number): V3 => [0, 1, 2].map((i) => berth.at[i] + along[i] * s + out[i] * o + (i === 1 ? v : 0)) as V3;
    const grip = (p: V3) => skin.near(face, flank ? p[2] : p[0], p[1], (a + d) * 0.4, owner);
    for (const s of [-1, 1]) {
      const low = grip(spot(s * a * 0.36, -d * 0.66, 0));
      const mat = pick(rng, [IRON, YELLOW, RUSTY]);
      if (low) b.beam(spot(s * a * 0.3, -d * 0.3, prop * k), low.at, 0.09 * k, mat);
      for (const v of [-1, 1]) {
        const back = grip(spot(s * a * 0.34, v * d * 0.3, 0));
        const from = spot(s * a * 0.34, v * d * 0.3, -0.05 * k);
        if (back && Math.hypot(back.at[0] - from[0], back.at[1] - from[1], back.at[2] - from[2]) > 0.14 * k) b.beam(from, back.at, 0.1 * k, IRON);
      }
    }
  }
  const near = skin.neighbour(berth, rng);
  const lift = (o: Berth): V3 => {
    const out = o.face === 'top' ? 0 : 0.3 * k;
    return [o.at[0] + (o.face === 'right' ? out : o.face === 'left' ? -out : 0), o.at[1] + 0.35 * k, o.at[2] + (o.face === 'front' ? out : o.face === 'back' ? -out : 0)];
  };
  if (near) for (let i = 0; i < 1 + Math.floor(rng() * 2.4); i++) cable(b, rng, lift(berth), lift(near), -(0.1 + rng() * 0.5) * k, (0.03 + rng() * 0.035) * k);
}

/** Monte une pièce sur le tambour. */
export function weldDrum(id: PieceId, host: Host, drum: Drum): Weld {
  const group = new THREE.Group();
  const holder = new THREE.Group();
  group.add(holder);
  const { free } = drum;
  const w = free && BETWEEN.has(id) ? (free[1] - free[0]) / 1.12 : drum.w;
  if (w !== drum.w) holder.position.x = (free![0] + free![1]) / 2;
  const bench = new Bench(holder, seeded(host.seed + id.length), host.team, host.base, host.seed);
  DRUM[id]!(bench, { ...drum, w });
  return pack(id, group, bench, true, new THREE.Vector3(holder.position.x, drum.r, 0));
}
