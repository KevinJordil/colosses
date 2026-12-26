import * as THREE from 'three';
import { BRASS, cable, chain, gear, machinery, plate, RUBBER, TOOTH, truss, tyre } from './machinery';
import { TAGS } from './materials';
import { Batch, DARK, IRON, matte, metal, onSection, placed, RUSTY, SCRAP, SQUARE, type Section, type V3 } from './parts';
import { pick, seeded, wobble } from './random';
import { ladder } from './relics';
import { cladding, deadlights, Smith } from './smith';

/** Hauteur du centre de la machine au-dessus du sol, en mètres. */
export const BODY_HEIGHT = 21.5;
/** Plan du broyeur : tout ce qui passe derrière est avalé. */
export const MAW_Z = 21;
/** Charnière et longueur de la rampe qui racle le sol. */
const LIP: V3 = [0, -9.4, 23.4];
const LIP_LENGTH = 18;

/** La seule couleur vive : les engins de levage. */
export const YELLOW = metal('#8f6a26', 0.55);
const OXIDE = metal('#52291e', 0.85);
const SOOT = metal('#19181a', 0.55);
/** Le bordé : trois gris de fer et deux vieilles peintures, jamais la même tôle d'un pan à l'autre. */
const HIDE = [metal('#3b3835', 0.75), metal('#4a423a', 0.85), metal('#2f2f31', 0.6), metal('#573024', 0.85), metal('#4c4d45', 0.7)];
/** Un homme du Titan fait deux mètres trente : tout ce qui est à sa main se mesure à ça. */
const MAN = 1.5;

/** Trois volumes : centrale à l'arrière, pont au milieu, fonderie à l'avant. */
const HULL: Section[] = [
  { z: -28, y: 1.5, w: 9.8, h: 9.6 },
  { z: -27, y: 1.5, w: 10.6, h: 10.4 },
  { z: -13.5, y: 1.5, w: 10.6, h: 10.4 },
  { z: -12, y: -0.8, w: 9, h: 7.6 },
  { z: 5, y: -0.8, w: 9, h: 7.6 },
  { z: 6.5, y: 1, w: 11.4, h: 10 },
  { z: 23.4, y: 1, w: 11.4, h: 10 },
];

export function hullAt(z: number, grow = 0): Section {
  let i = 0;
  while (i < HULL.length - 2 && HULL[i + 1].z < z) i++;
  const [a, b] = [HULL[i], HULL[i + 1]];
  const t = THREE.MathUtils.smoothstep(z, a.z, b.z);
  const mix = THREE.MathUtils.lerp;
  return { z, y: mix(a.y, b.y, t), w: mix(a.w, b.w, t) + grow, h: mix(a.h, b.h, t) + grow };
}

export const skinPoint = (z: number, angle: number, out = 0) => onSection(hullAt(z, out), angle);

/** Hauteur du toit à la verticale d'un point, ou null hors de la machine. */
export function backHeight(x: number, z: number): number | null {
  if (z < -28 || z > 24) return null;
  const s = hullAt(z);
  const k = Math.abs(x) / s.w;
  if (k >= 0.97) return null;
  const c = k ** (1 / SQUARE);
  return s.y + Math.sqrt(1 - c * c) ** SQUARE * s.h;
}

export type SlotId = 'avant' | 'arriere' | 'gauche' | 'droite';
/** Emplacements de modules : toujours les mêmes, pour que tout le monde joue à armes égales. */
export const SLOTS: Record<SlotId, { label: string; at: V3; yaw: number }> = {
  avant: { label: 'Avant', at: [0, 13.4, 19], yaw: 0 },
  arriere: { label: 'Arrière', at: [0, 14.4, -24], yaw: Math.PI },
  gauche: { label: 'Flanc gauche', at: [16, 5.4, 11], yaw: Math.PI / 2 },
  droite: { label: 'Flanc droit', at: [-16, 5, 5], yaw: -Math.PI / 2 },
};

export interface Chassis {
  body: THREE.Group;
  torso: Batch;
  /** Mâchoires latérales, charnière verticale. */
  jaws: THREE.Group[];
  /** Rampe qui racle le sol devant la gueule. */
  lip: THREE.Group;
  lipLength: number;
  /** Rouleaux broyeurs : sens de rotation dans userData. */
  rollers: THREE.Group[];
  /** Flèche de la roue-pelle, et la roue elle-même. */
  boom: THREE.Group;
  bucketWheel: THREE.Group;
  /** Tambour tamiseur et goulotte d'où retombe le sable. */
  trommel: THREE.Group;
  chute: THREE.Object3D;
  spinners: { object: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }[];
  /** Grues de pont : elles pivotent très lentement. */
  cranes: THREE.Group[];
  exhausts: THREE.Object3D[];
  dangling: { object: THREE.Group; weight: number }[];
}

export function createChassis(seed: number, team: string): Chassis {
  const rng = seeded(seed);
  const body = new THREE.Group();
  const scrap = () => pick(rng, SCRAP);
  // La couleur du clan, cuite et ensablée.
  const paint = metal(`#${new THREE.Color(team).lerp(new THREE.Color('#4a3c30'), 0.5).getHexString()}`, 0.7);
  const own = seeded(seed * 31 + 7);
  let parts = 0;
  const part = (at: V3, draw: (b: Smith) => void, parent: THREE.Object3D = body) => {
    const object = new THREE.Group();
    object.position.set(...at);
    const b = new Smith(rng, seed + 400 + ++parts, 4);
    draw(b);
    object.add(b.build());
    parent.add(object);
    return object;
  };
  const torso = new Smith(rng, seed + 400, 4);
  const t = torso;

  // --- 1. Les grandes masses, lisibles de loin.
  t.loft([-28, -27, -20, -13.5].map((z) => hullAt(z, -1.2)), SOOT, 20);
  t.loft([-14, -6, 0, 7].map((z) => ({ ...hullAt(-5, -1.2), z })), SOOT, 20);
  // Fonderie creuse : on voit jusqu'au four à travers la gueule.
  for (const s of [-1, 1]) t.box(2.2, 19, 18, SOOT, [s * 9.3, 1, 15]);
  t.box(20.6, 6.2, 18, SOOT, [0, 7.4, 15]);
  t.box(18, 1.2, 18, IRON, [0, -9.4, 15]);
  // Longerons : la machine entière repose dessus.
  for (const s of [-1, 1]) {
    t.box(2, 3.6, 55, metal('#3a2a22', 0.85), [s * 8, -9.6, -3]);
    for (const y of [-7.8, -11.4]) t.box(3.2, 0.5, 55.4, IRON, [s * 8, y, -3]);
    for (let z = -29; z < 24; z += 2.4) t.box(0.3, 3.4, 0.3, RUSTY, [s * 9.15, -9.6, z]);
  }
  for (let z = -27; z < 14; z += 6.6) t.box(18, 1.8, 1.4, IRON, [0, -10, z]);

  // --- 2. L'ossature : montants, croix et galeries, pour donner l'échelle.
  for (const s of [-1, 1]) {
    for (let z = -27; z < 24; z += 7.2) {
      const h = hullAt(z);
      t.box(1.2, h.h * 2, 1.2, z % 2 ? IRON : RUSTY, [s * (h.w + 2), h.y, z], [0, 0, wobble(rng) * 0.02]);
      for (let k = 0; k < 7; k++) t.cyl(0.16, 0.16, 0.2, DARK, [s * (h.w + 2.65), h.y - h.h * 0.85 + k * h.h * 0.28, z], 'x', 6);
      if (z < 16) {
        const n = hullAt(z + 7.2);
        t.beam([s * (h.w + 2.1), h.y - h.h * 0.9, z], [s * (n.w + 2.1), n.y + n.h * 0.8, z + 7.2], 0.5, IRON);
      }
    }
    // Coursives, garde-corps compris : un mécano mesure deux mètres.
    for (const [y, z0, z1] of [[-6.4, -27, 22], [3.2, -27, -13], [1.6, 7, 22]]) {
      for (let z = z0; z < z1; z += 1.5) {
        const x = s * (hullAt(z).w + 3.4);
        if (rng() < 0.94) t.box(2, 0.14, 1.44, rng() < 0.6 ? IRON : matte('#3b2c20'), [x, y, z], [0, 0, wobble(rng) * 0.04]);
        if (Math.floor(z / 1.5) % 2 === 0) t.box(0.1, 1.3, 0.1, RUSTY, [x + s * 0.95, y + 0.65, z], [wobble(rng) * 0.08, 0, wobble(rng) * 0.08]);
      }
      const outer = (z: number) => s * (hullAt(z).w + 4.35);
      t.tube([[outer(z0), y + 1.25, z0], [outer((z0 + z1) / 2), y + 1.15, (z0 + z1) / 2], [outer(z1), y + 1.3, z1]], [0.07], RUSTY, 14, 5);
    }
  }

  // --- 3. Les organes, serrés entre les montants.
  for (const s of [-1, 1]) {
    for (let z = -25; z < 23; z += 4.3) {
      const h = hullAt(z);
      const rows = Math.round((h.h * 1.8) / 4.2);
      for (let r = 0; r < rows; r++) {
        const y = h.y - h.h * 0.9 + ((r + 0.5) * h.h * 1.8) / rows;
        if (s > 0 && z > -13 && z < 6 && y > -2.6) continue; // le tamiseur
        if (s < 0 && z > -13 && z < 3 && y > -4 && y < 5) continue; // les engrenages
        if (rng() < 0.1) continue;
        t.at(placed([s * (h.w - 0.1 + rng() * 0.7), y + wobble(rng) * 0.3, z + wobble(rng) * 0.3], [wobble(rng) * 0.04, s > 0 ? 0 : Math.PI, wobble(rng) * 0.06]), () => machinery(t, rng, 2.2 + rng(), (h.h * 1.8) / rows - 0.2, 4));
      }
    }
    // Grandes plaques de blindage, soudées de travers.
    for (const [z, y, w, hh] of [[-20, 6.4, 9, 6], [14, 6.6, 11, 6.6], [11, -4.6, 7, 6], [-24, -3.4, 7, 6.6]]) {
      plate(t, rng, w, hh, [s * (hullAt(z).w + 2.8), y, z], [0, (s * Math.PI) / 2, wobble(rng) * 0.05], pick(rng, [OXIDE, IRON, RUSTY, metal('#3d3b3b', 0.7)]));
      for (let k = 0; k < 3; k++) t.box(0.35, hh * 1.04, 0.5, IRON, [s * (hullAt(z).w + 3), y, z + (k - 1) * w * 0.4]);
    }
    t.trim((kit) => {
      for (const [z, y, w, hh] of [[-20, 6.4, 9, 6], [14, 6.6, 11, 6.6], [11, -4.6, 7, 6], [-24, -3.4, 7, 6.6]]) cladding(kit, own, w - 0.1, hh - 0.1, 1.5, own() < 0.4 ? [OXIDE, HIDE[3], HIDE[1]] : HIDE, [s * (hullAt(z).w + 2.91), y, z], [0, (s * Math.PI) / 2, 0]);
      // Des échelles d'un pont à l'autre, avec leurs arceaux : personne n'en a fait deux au même endroit.
      for (const [z, y0, y1] of [[-23.4, -6.3, 3.2], [-15, 3.3, 11.6], [-9.2, -6.3, 5.4], [4.6, -6.3, 1.6], [9.4, 1.7, 10.4], [19.6, -6.3, 1.6], [21.6, 1.7, 10.6]]) {
        const x = s * (hullAt(z).w + 3.1);
        ladder(kit, y1 - y0 + 1.2, MAN, [x, y0, z], [0, (s * Math.PI) / 2, 0]);
        for (let y = y0 + 2.6; y < y1; y += 1.3) kit.add(new THREE.TorusGeometry(0.46, 0.03, 4, 10, Math.PI), RUSTY, [x + s * 0.12, y, z], [Math.PI / 2, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2]);
      }
      // Garde-corps : lisse basse et plinthe, au fil de chaque coursive.
      for (const [y, z0, z1] of [[-6.4, -27, 22], [3.2, -27, -13], [1.6, 7, 22]]) for (let z = z0; z < z1; z += 1.5) {
        const x = (d: number) => s * (hullAt(z + d).w + 4.35);
        kit.beam([x(0), y + 0.68, z], [x(1.5), y + 0.68, z + 1.5], 0.05, RUSTY);
        kit.beam([x(0), y + 0.14, z], [x(1.5), y + 0.14, z + 1.5], 0.12, IRON);
        // Une console sous le plancher.
        if (Math.round((z - z0) / 1.5) % 2 === 0) kit.beam([x(0) - s * 0.2, y - 0.05, z], [x(0) - s * 2.2, y - 1.5, z], 0.13, RUSTY);
      }
      // Passerelles de service plus haut : planches de caillebotis et rambarde fine.
      for (const [y, z0, z1] of [[-1.6, -26, -14], [7.6, -26, -14], [6, 8, 21], [-3, -11, 4]]) {
        const x = s * (hullAt((z0 + z1) / 2).w + 3.2);
        for (let z = z0; z < z1; z += 1.2) if (own() < 0.93) kit.box(1.3, 0.07, 1.14, own() < 0.7 ? IRON : RUSTY, [x, y, z], [0, 0, (own() - 0.5) * 0.05]);
        for (let z = z0; z <= z1; z += 2) kit.box(0.06, 1.3, 0.06, RUSTY, [x + s * 0.62, y + 0.62, z], [0, 0, (own() - 0.5) * 0.12]);
        for (const e of [0.66, 1.26]) kit.beam([x + s * 0.62, y + e, z0 - 0.6], [x + s * 0.62, y + e + (own() - 0.5) * 0.12, z1], 0.05, RUSTY);
      }
      // Tuyauteries en nappe : vapeur, eau, huile, posées sur les mêmes corbeaux.
      for (let k = 0; k < 9; k++) {
        const y = [-7.7, 4.6, 9.2][k % 3] - Math.floor(k / 3) * 0.44;
        const r = 0.09 + own() * 0.11;
        const pts: V3[] = [-26, -19, -12.6, -4, 5.4, 13, 21.5].map((z) => [s * (hullAt(z).w + 2.35 + Math.floor(k / 3) * 0.12), Math.min(y, hullAt(z).y + hullAt(z).h * 0.86) + (own() - 0.5) * 0.12, z]);
        kit.tube(pts, [r], [RUSTY, IRON, BRASS, HIDE[1]][Math.floor(own() * 3.4)], 40, 7);
        for (const p of pts) kit.cyl(r * 1.5, r * 1.5, 0.12, IRON, [p[0], p[1], p[2] + 0.8], 'z', 8);
      }
    });
    deadlights(t, own, 6, 1.3, 0.2, [s * (hullAt(-20).w + 3.02), 8.6, -20], [0, (s * Math.PI) / 2, 0]);
    deadlights(t, own, 7, 1.35, 0.2, [s * (hullAt(14).w + 3.02), 9, 14], [0, (s * Math.PI) / 2, 0]);
    deadlights(t, own, 5, 1.2, 0.2, [s * (hullAt(11).w + 3.02), -2.4, 11], [0, (s * Math.PI) / 2, 0]);
    deadlights(t, own, 9, 1.1, 0.18, [s * (hullAt(-24).w + 3.02), -0.9, -24], [0, (s * Math.PI) / 2, 0]);
    t.decal(TAGS[s > 0 ? 0 : 2], 6.6, 6.6, [s * (hullAt(14).w + 3.24), 6.6, 14], [0, (s * Math.PI) / 2, s * 0.08]);
    t.decal('crâne', 4.6, 4.6, [s * (hullAt(-20).w + 3.24), 6.5, -20.4], [0, (s * Math.PI) / 2, 0]);
    for (let i = 0; i < 8; i++) {
      const z = -25 + rng() * 44;
      plate(t, rng, 2.4 + rng() * 2.4, 2 + rng() * 2, [s * (hullAt(z).w + 2.2), wobble(rng) * 8, z], [0, (s * Math.PI) / 2, wobble(rng) * 0.2], rng() < 0.3 ? paint : scrap());
    }
    // Pipelines : du four à la centrale.
    t.tube([[s * 11, 9.4, 12], [s * 12.6, 9, 4], [s * 11, 7, -3], [s * 12.8, 9.6, -11], [s * 11, 10, -17]], [0.95], OXIDE, 30, 14);
    for (const [y, z] of [[9.3, 8.4], [7.4, 0], [8, -7.6]]) t.cyl(1.25, 1.25, 0.5, IRON, [s * 11.9, y, z], 'z', 14);
    for (let i = 0; i < 11; i++) {
      const a = skinPoint(-25 + rng() * 44, s * (0.9 + rng() * 0.5), 2.2);
      const c = skinPoint(THREE.MathUtils.clamp(a.z + wobble(rng) * 13, -26, 21), s * (1.4 + rng() * 0.7), 2.4);
      cable(t, rng, a.toArray() as V3, c.toArray() as V3, 1.5 + rng() * 2.5);
    }
  }
  // Ressaut côté pont, et dos de la centrale.
  for (let i = 0; i < 5; i++) t.at(placed([-8 + i * 4, 8.6, 5.6], [0, Math.PI / 2, 0]), () => machinery(t, rng, 2, 4, 3.8));
  for (let i = 0; i < 5; i++) t.at(placed([-8 + i * 4, 9, -12.6], [0, -Math.PI / 2, 0]), () => machinery(t, rng, 2, 4, 3.8));
  // Toits : trappes et tôles.
  for (let i = 0; i < 54; i++) {
    const z = -27 + rng() * 49;
    const x = wobble(rng) * hullAt(z).w * 0.86;
    const y = backHeight(x, z);
    if (y !== null) plate(t, rng, 3 + rng() * 2.4, 2.6 + rng() * 2.4, [x, y + 0.1 - (z > 6.5 ? 0.45 : 1), z], [-Math.PI / 2 + wobble(rng) * 0.08, 0, wobble(rng) * 0.3]);
  }

  // Toits encombrés : garde-corps au bord, manches à air, coffres, treuils. À la taille d'un homme.
  t.trim((kit) => {
    for (const s of [-1, 1]) for (const [z0, z1] of [[-26.5, -14], [7.5, 22]]) {
      const [x, y] = [s * hullAt(z0 + 3).w * 0.93, (backHeight(hullAt(z0 + 3).w * 0.8, z0 + 3) ?? 10) - 0.6];
      for (let z = z0; z <= z1; z += 1.7) kit.box(0.06, 1.5, 0.06, RUSTY, [x, y + 0.7, z], [(own() - 0.5) * 0.1, 0, (own() - 0.5) * 0.14]);
      for (const e of [0.75, 1.42]) kit.beam([x, y + e, z0], [x, y + e, z1], 0.05, e > 1 ? HIDE[4] : RUSTY);
    }
    for (let i = 0; i < 26; i++) {
      const z = own() < 0.5 ? -26 + own() * 11 : 8 + own() * 13;
      const x = (own() * 2 - 1) * hullAt(z).w * 0.8;
      const y = (backHeight(x, z) ?? 9) - (z > 6.5 ? 0.2 : 0.8);
      const k = own();
      if (k < 0.3) {
        // Manche à air, tournée où elle peut.
        kit.at(placed([x, y, z], [0, own() * 6, 0]), () => {
          kit.cyl(0.26, 0.3, 1.5, HIDE[1], [0, 0.75, 0], 'y', 12);
          kit.lathe([[0.27, 0], [0.34, 0.2], [0.52, 0.42], [0.56, 0.5]], HIDE[4], [0, 1.5, -0.05], [1.2, 0, 0], 14);
        });
      } else if (k < 0.55) kit.box(0.7 + own() * 0.9, 0.5 + own() * 0.5, 0.6 + own() * 0.5, HIDE[Math.floor(own() * 5)], [x, y + 0.3, z], [0, own() * 3, 0]);
      else if (k < 0.75) {
        kit.cyl(0.32, 0.32, 0.9, HIDE[Math.floor(own() * 5)], [x, y + 0.45, z], 'y', 14);
        kit.cyl(0.32, 0.32, 0.9, RUSTY, [x + 0.7, y + 0.45, z + 0.1], 'y', 14);
      } else kit.cyl(0.11, 0.13, 1.6 + own() * 1.8, DARK, [x, y + 1, z], [(own() - 0.5) * 0.1, 0, (own() - 0.5) * 0.1], 10);
    }
  });

  // --- 4. La centrale : grosses cuves et cheminées.
  for (const [x, z, r, h] of [[-7.4, -31.4, 3.5, 17], [0.4, -32.4, 4.2, 20], [7.8, -31.2, 3.2, 14]]) {
    const mat = pick(rng, [OXIDE, RUSTY, metal('#5a5348', 0.75)]);
    const y = -9 + h / 2;
    t.cyl(r, r, h, mat, [x, y, z], 'y', 26);
    t.add(new THREE.SphereGeometry(r, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1), mat, [x, y + h / 2, z]);
    t.add(new THREE.SphereGeometry(r, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1), mat, [x, y - h / 2, z], [Math.PI, 0, 0]);
    for (let k = 0; k < 5; k++) t.cyl(r + 0.14, r + 0.14, 0.45, IRON, [x, y - h * 0.42 + k * h * 0.21, z], 'y', 26);
    t.tube([[x, y + h * 0.5 + r * 0.4, z], [x, y + h * 0.5 + r + 1.5, z + 1], [x * 0.8, y + h * 0.4, -27]], [0.6], RUSTY, 14, 10);
    // Échelle à crinoline.
    for (let k = 0; k < h / 0.8; k++) t.box(0.8, 0.08, 0.08, YELLOW, [x, y - h / 2 + k * 0.8, z - r - 0.3]);
    for (const s of [-0.4, 0.4]) t.box(0.08, h, 0.08, YELLOW, [x + s, y, z - r - 0.3]);
  }
  for (const y of [-6, 4]) t.box(23, 0.7, 1, IRON, [0, y, -29], [0, 0, wobble(rng) * 0.02]);
  const exhausts: THREE.Object3D[] = [];
  const stacks: [number, number, number, number, number][] = [
    [-7.6, -19, 27, 1.9, 1], [7.4, -21.5, 22, 1.6, 1], [8.2, -16.4, 13, 0.8, 0], [-8.6, -14.6, 11, 0.7, 0], [9.2, 9, 14, 1, 1], [-9, 20.6, 8, 0.6, 0],
  ];
  for (const [x, z, h, r, smokes] of stacks) {
    const base = (backHeight(x, z) ?? 9) - 1.5;
    const lean = wobble(rng) * 1.1;
    const top: V3 = [x + lean, base + h, z - rng()];
    t.tube([[x, base, z], [x + lean * 0.3, base + h * 0.5, z - 0.3], top], [r * 1.25, r, r * 0.92], rng() < 0.5 ? DARK : RUSTY, 12, 18);
    for (let k = 1; k < 6; k++) t.cyl(r * 1.22, r * 1.22, 0.4, IRON, [x + lean * (k / 6) * 0.8, base + (h * k) / 6, z - k * 0.05], 'y', 18);
    t.cyl(r * 1.3, r * 1.05, 1.2, DARK, top, 'y', 18);
    if (h > 12) for (const a of [0.4, 2.5, 4.6]) t.beam([top[0], base + h * 0.72, top[2]], [x + Math.cos(a) * 7, base + 1.4, z + Math.sin(a) * 6], 0.09, RUBBER, true);
    if (!smokes) continue;
    const vent = new THREE.Object3D();
    vent.position.set(top[0], top[1] + 1, top[2]);
    exhausts.push(vent);
    body.add(vent);
  }

  // --- 5. Plateformes des modules, sur des équerres soudées.
  for (const { at } of Object.values(SLOTS)) {
    const [x, y, z] = at;
    t.cyl(3.4, 3.1, 0.6, IRON, [x, y - 0.3, z], 'y', 22);
    t.add(new THREE.TorusGeometry(3.3, 0.18, 6, 28), YELLOW, [x, y, z], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const [px, pz] = [x + Math.cos(i * 1.57 + 0.78) * 2.6, z + Math.sin(i * 1.57 + 0.78) * 2.6];
      const inward = Math.abs(x) > 5 ? Math.sign(x) * (hullAt(z).w - 1) : px;
      t.beam([px, y - 0.4, pz], [inward, y - (Math.abs(x) > 5 ? 6 : 4), pz], 0.55, i % 2 ? RUSTY : IRON);
    }
  }

  // --- 6. La gueule. Four au fond, rouleaux, visière.
  t.light(15, 10.5, 0.3, '#ff3208', 1.5, [0, -2.6, 6.6]);
  for (let i = 0; i < 9; i++) t.box(0.7, 11, 0.7, DARK, [-6.8 + i * 1.7, -2.6, 7.6 + (i % 2) * 0.5], [0, 0, wobble(rng) * 0.05]);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) t.light(0.2, 7, 0.7, '#ff5a14', 1.8 - k * 0.4, [s * 8.1, -2.6, 10 + k * 3.4]);
  for (let i = 0; i < 6; i++) t.box(16, 0.7, 0.5, RUSTY, [0, -8.6, 8 + i * 2.6]);
  // Encadrement massif.
  for (const s of [-1, 1]) t.box(3.6, 15, 2.4, IRON, [s * 9.8, -2, 23.4], [0, 0, s * 0.03]);
  t.box(23.6, 4.6, 3, OXIDE, [0, 6.4, 23.6], [-0.14, 0, 0.02]);
  t.box(24, 0.8, 4, IRON, [0, 9, 23.4], [-0.1, 0, 0.02]);
  // Le front : du blindage par plaques, des tirants, une rangée de hublots pour la passerelle.
  t.trim((kit) => {
    cladding(kit, own, 23.2, 4.3, 1.4, [OXIDE, HIDE[0], HIDE[3], HIDE[1]], [0, 6.5, 25.14], [-0.14, 0, 0.02]);
    for (let i = 0; i < 8; i++) kit.box(0.34, 4.9, 0.34, IRON, [-11.2 + i * 3.2, 6.5, 25.3], [-0.14, 0, 0.02]);
  });
  deadlights(t, own, 13, 1.6, 0.24, [0.4, 7.7, 25.2], [-0.14, 0, 0.02]);
  for (let i = 0; i < 9; i++) t.cyl(0.7, 0.05, 3 + rng() * 1.8, TOOTH, [-7.6 + i * 1.9, 2.6, 24 + wobble(rng) * 0.4], [0.12, 0, wobble(rng) * 0.1], 6);
  for (const [x, y, r] of [[-9.6, 11, 1], [-7.2, 10.8, 0.7], [7.6, 10.9, 1.1], [10, 11.2, 0.6], [5.2, 10.7, 0.5]]) {
    t.cyl(r + 0.25, r + 0.15, 1.3, DARK, [x, y, 24.4], 'z', 16);
    t.shine(new THREE.CylinderGeometry(r, r, 0.2, 16), '#ffc777', 2.2, [x, y, 25.15], [Math.PI / 2, 0, 0]);
  }
  for (let i = 0; i < 12; i++) t.cyl(0.03, 0.3, 2.6 + rng() * 2.4, IRON, [-10.5 + i * 1.9, 10.4, 22 + rng() * 2], [0.5 + rng() * 0.4, 0, wobble(rng) * 0.4], 6);

  const rollers = [[-0.6, 18.4, 1], [-6, 17.2, -1]].map(([y, z, way]) => {
    const roller = part([0, y, z], (b) => {
      b.cyl(1.7, 1.7, 16, DARK, [0, 0, 0], 'x', 18);
      for (let r = 0; r < 12; r++) for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + r * 0.42;
        b.box(0.75, 1.7, 0.9, r % 3 ? TOOTH : RUSTY, [-7.3 + r * 1.33, Math.cos(a) * 2, Math.sin(a) * 2], [a + 0.35, 0, 0]);
      }
    });
    roller.userData.way = way;
    return roller;
  });

  const jaws = [1, -1].map((s) =>
    part([s * 10.4, -2.4, 24.4], (b) => {
      b.cyl(1.1, 1.1, 13, IRON, [0, 0, 0], 'y', 16);
      const plates: [number, number, number, number][] = [[0.6, 3, 6.4, 0.12], [-0.6, 8.4, 6, -0.35], [-3.6, 12.6, 5, -0.85]];
      plates.forEach(([x, z, w, a], k) => {
        b.at(placed([s * x, wobble(rng) * 0.4, z], [0, s * a, 0]), () => {
          b.box(1.1, 11.6 - k * 1.5, w, k === 1 ? OXIDE : metal('#3d3b3b', 0.7), [0, 0, 0]);
          for (const y of [-4, 0, 4]) b.box(0.5, 0.9, w * 1.04, IRON, [s * 0.75, y * (1 - k * 0.12), 0]);
          for (const z2 of [-0.4, 0.4]) b.box(0.4, 11.8 - k * 1.5, 0.6, RUSTY, [s * 0.75, 0, z2 * w]);
          // Des tôles d'usure, changées une par une : c'est la partie qui prend tout.
          b.trim((kit) => {
            for (const f of [-1, 1]) cladding(kit, own, w * 0.98, 11.3 - k * 1.5, 1.7, k === 1 ? [OXIDE, HIDE[3], HIDE[0]] : HIDE, [f * 0.58, 0, 0], [0, (f * Math.PI) / 2, 0]);
          });
          // Crocs tournés vers l'intérieur.
          for (let i = 0; i < 4 - k; i++) b.cyl(0.05, 0.75, 3.2 + rng(), TOOTH, [-s * 1.6, -4 + i * 2.7, w * 0.3], [0, 0, s * 1.57], 6);
        });
      });
      for (let i = 0; i < 4; i++) b.cyl(0.05, 0.8, 4, TOOTH, [-s * 5.4, -3.4 + i * 2.2, 15], [Math.PI / 2, 0, s * 0.7], 6);
      b.beam([s * 1.6, 4, -1], [s * 1, 3, 8], 0.7, YELLOW);
      chain(b, 4, [-s * 0.6, -5.4, 8]);
    }),
  );

  const lip = part(LIP, (b) => {
    b.trim((kit) => {
      // Semelle d'usure en plaques, et le bord d'attaque recollé vingt fois.
      cladding(kit, own, 16.2, LIP_LENGTH - 1.6, 1.8, [HIDE[0], HIDE[2], RUSTY], [0, -0.06, LIP_LENGTH / 2], [-Math.PI / 2, 0, 0]);
      cladding(kit, own, 16.6, LIP_LENGTH - 1.4, 2, HIDE, [0, -0.94, LIP_LENGTH / 2], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 6; i++) kit.box(0.35, 0.7, LIP_LENGTH - 1.4, IRON, [-7.5 + i * 3, -1.2, LIP_LENGTH / 2]);
      for (const s of [-1, 1]) for (const f of [-1, 1]) cladding(kit, own, LIP_LENGTH - 0.3, 2.9, 1.45, [OXIDE, HIDE[3], HIDE[1]], [s * 8.8 + f * 0.42, 0.7, LIP_LENGTH / 2], [0, (f * Math.PI) / 2, 0]);
    });
    b.box(17, 0.8, LIP_LENGTH - 1, IRON, [0, -0.5, LIP_LENGTH / 2]);
    for (let i = 0; i < 11; i++) b.box(16, 0.5, 0.4, i % 2 ? RUSTY : IRON, [0, 0.1, 1 + i * 1.5]);
    for (const s of [-1, 1]) {
      b.box(0.8, 3, LIP_LENGTH, OXIDE, [s * 8.8, 0.7, LIP_LENGTH / 2]);
      b.beam([s * 9.4, 1, 1], [s * 9.4, -0.6, LIP_LENGTH - 2], 0.6, YELLOW);
    }
    b.box(18.6, 1.3, 1.6, IRON, [0, -0.5, LIP_LENGTH - 0.6]);
    for (let i = 0; i < 9; i++) b.cyl(0.08, 0.85, 3.4, TOOTH, [-8 + i * 2, -0.5, LIP_LENGTH + 1.2], [Math.PI / 2 - 0.1, 0, wobble(rng) * 0.08], 5);
  });

  // --- 7. Roue-pelle : elle creuse, le tamis trie.
  const boom = part([-13.4, -1.6, 20.6], (b) => {
    b.cyl(2, 2.2, 3.4, YELLOW, [0, 0, 0], 'x', 18);
    truss(b, [0, 0, 0.5], [0, 0, 25], 2.4, YELLOW, 11);
    b.box(1.3, 0.3, 23, RUBBER, [0, 0.9, 12.5]);
    truss(b, [0, 0.6, 1], [0, 8, 4], 1.2, YELLOW, 4);
    for (const s of [-0.7, 0.7]) b.beam([s, 7.8, 4], [s, 1, 21], 0.1, RUBBER, true);
    b.box(3, 2.4, 3, scrap(), [0, 1.8, 2.4]);
    b.light(1.4, 0.7, 0.1, '#ffa04a', 2, [0, 2, 3.95]);
    b.cyl(0.8, 0.8, 5, IRON, [0, 0, 25], 'x', 14);
  });
  const bucketWheel = part([0, 0, 25], (b) => {
    b.cyl(2.7, 2.7, 1.5, metal('#3d3b3b', 0.7), [0, 0, 0], 'x', 24);
    b.add(new THREE.TorusGeometry(3.4, 0.35, 8, 28), RUSTY, [0, 0, 0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      b.at(placed([0, Math.cos(a) * 3.9, Math.sin(a) * 3.9], [a, 0, 0]), () => {
        b.box(2.6, 1.3, 1.2, i % 4 ? RUSTY : YELLOW, [0, 0, 0]);
        for (const x of [-0.8, 0, 0.8]) b.cyl(0.02, 0.26, 1, TOOTH, [x, 0.5, 0.9], [1.2, 0, 0], 5);
      });
    }
  }, boom);

  // --- 8. Tambour tamiseur : une cage qui tourne sur le flanc gauche.
  t.box(1, 8, 17, DARK, [9.4, 1.6, -3.6]);
  for (const z of [-11.6, 4.4]) {
    t.add(new THREE.TorusGeometry(3.9, 0.55, 8, 28), IRON, [13.2, 1.8, z]);
    t.box(3, 1.2, 1.2, RUSTY, [10.6, -1.6, z]);
  }
  t.box(4.6, 0.5, 17, RUSTY, [13.4, -3.2, -3.6], [0.05, 0, -0.18]);
  const trommel = part([13.2, 1.8, -3.6], (b) => {
    for (let i = 0; i < 9; i++) b.add(new THREE.TorusGeometry(3.3, 0.16, 6, 26), i % 4 ? RUSTY : YELLOW, [0, 0, -7.4 + i * 1.85]);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      b.box(0.14, 0.3, 15, IRON, [Math.cos(a) * 3.2, Math.sin(a) * 3.2, 0], [0, 0, a]);
    }
    b.cyl(0.7, 0.7, 16, DARK, [0, 0, 0], 'z', 12);
  });
  t.tube([[13.4, 1.4, -11], [14.4, 0, -14], [15, -4, -15.6]], [1.5, 1.3, 1.1], OXIDE, 12, 14);
  const chute = new THREE.Object3D();
  chute.position.set(15, -5, -15.8);
  body.add(chute);

  // --- 9. Ce qui tourne côté droit.
  const spinners: Chassis['spinners'] = [];
  t.box(1, 9, 16, DARK, [-8.8, 0.4, -5]);
  spinners.push(
    { object: part([-10.6, 1.4, -1.6], (b) => gear(b, 4, 1.1, 22, RUSTY)), axis: 'x', speed: 0.5 },
    { object: part([-10.9, -1.4, -7.4], (b) => gear(b, 2.7, 1, 15, IRON)), axis: 'x', speed: -0.74 },
    { object: part([-11, 3.4, -9.6], (b) => gear(b, 2, 1, 11, BRASS)), axis: 'x', speed: 1 },
  );

  // --- 10. Grues de pont.
  const cranes = [[7, -9.4, 15, 21], [-6.4, 9.4, 9, 14]].map(([x, z, mast, reach]) => {
    const base = (backHeight(x, z) ?? 7) - 1;
    truss(t, [x, base, z], [x, base + mast, z], 2.2, YELLOW, Math.round(mast / 2.2));
    return part([x, base + mast, z], (b) => {
      b.cyl(1.6, 1.6, 0.8, IRON, [0, 0.3, 0], 'y', 16);
      truss(b, [0, 1.4, -reach * 0.3], [0, 1.8, reach], 1.5, YELLOW, 10);
      b.box(2.2, 2, 2.6, scrap(), [1.5, 1.4, 0.8]);
      b.light(0.1, 0.8, 1.4, '#ffa04a', 2, [2.62, 1.6, 0.9]);
      b.box(2.4, 2, 2.6, IRON, [0, 1, -reach * 0.3]);
      truss(b, [0, 1.6, 0], [0, 6, 0], 0.9, YELLOW, 3);
      for (const z2 of [reach * 0.9, reach * 0.5, -reach * 0.28]) b.beam([0, 6, 0], [0, 2.2, z2], 0.08, RUBBER, true);
      b.beam([0, 1, reach * 0.86], [0, -5, reach * 0.86], 0.07, RUBBER, true);
      b.box(1.6, 1, 1.6, RUSTY, [0, -5.6, reach * 0.86], [0, 0.4, 0]);
      b.light(0.35, 0.35, 0.35, '#ff2412', 6, [0, 2.8, reach]);
    });
  });

  // --- 11. Ce qui pend.
  const dangling: Chassis['dangling'] = [];
  const hang = (at: V3, weight: number, draw: (b: Smith) => void) => dangling.push({ object: part(at, draw), weight });
  hang([11.6, -9, 14], 0.8, (b) => {
    chain(b, 4, [0, 0, 0]);
    b.add(new THREE.TorusGeometry(1.1, 0.3, 6, 14, 4.4), IRON, [0, -5.4, 0], [0, Math.PI / 2, 0.6]);
  });
  hang([-11.6, -8, -13], 0.6, (b) => {
    chain(b, 2.6, [0, 0, 0]);
    tyre(b, 1.7, [0, -4.4, 0], [0, Math.PI / 2, 0]);
  });
  hang([4, -10, -30], 0.7, (b) => chain(b, 6, [0, 0, 0]));

  return { body, torso, jaws, lip, lipLength: LIP_LENGTH, rollers, boom, bucketWheel, trommel, chute, spinners, cranes, exhausts, dangling };
}
