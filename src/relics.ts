import * as THREE from 'three';
import { BRASS, CHROME, TOOTH } from './machinery';
import { Batch, DARK, IRON, matte, metal, placed, riveted, RUSTY, type Mat, type V3 } from './parts';
import { disc, dished, guy, handy, pane, spokes } from './fittings';
import { pick, wobble, type Rng } from './random';

// Les grosses récupérations dont on fait les machines. Chacune a son métal, pour qu'on les distingue de loin.
export const CASTING = metal('#3d4044', 0.42, 'cast');
export const ZINC = metal('#90979a', 0.5, 'zinc');
export const BURNT = metal('#4a4745', 0.5, 'burnt');
export const STEEL = metal('#8b8d8f', 0.45, 'bare');
/** Minium de coque, noir de marine, crème de paquebot. */
export const MINIUM = metal('#6e2e20', 0.56);
export const TAR = metal('#2a2e31', 0.52);
export const CREAM = metal('#a89f86', 0.6);
/** Calorifuge vert-de-gris des chaudières. */
export const LAGGING = metal('#46544d', 0.52);
const SOOT = metal('#151517', 0.5);
export const BRICK = metal('#5e3d30', 0.35);

const smooth = (t: number) => {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
/** Pas des rivets pour une pièce de cette taille. */
export const pitchOf = (size: number) => THREE.MathUtils.clamp(size * 0.1, 0.075, 0.42);

/** Un écrou sur sa rondelle, et le bout du filetage qui dépasse. Vers +Y, posé en 0. */
export function nut(b: Batch, r: number, mat: Mat = IRON) {
  b.cyl(r * 1.55, r * 1.6, r * 0.22, STEEL, [0, r * 0.11, 0], 'y', 12);
  b.cyl(r * 1.02, r * 1.12, r * 0.85, mat, [0, r * 0.62, 0], 'y', 6);
  b.cyl(r * 0.52, r * 0.58, r * 0.5, STEEL, [0, r * 1.2, 0], 'y', 8);
}

/** Un morceau de tôle courbe boulonné sur un corps rond d'axe Y : une réparation. Angles en radians, depuis +Z vers +X. */
export function doubler(b: Batch, r: (y: number) => number, y0: number, y1: number, a0: number, a1: number, thick: number, mat: Mat) {
  const point = (a: number, y: number, out: number): V3 => [Math.sin(a) * (r(y) + out), y, Math.cos(a) * (r(y) + out)];
  const n = Math.max(3, Math.round((a1 - a0) / 0.16));
  b.shell([y0, y1].map((y) => Array.from({ length: n + 1 }, (_, i) => point(a0 + ((a1 - a0) * i) / n, y, thick))), riveted(mat, -pitchOf(r(y0)) * 0.8));
  // La tranche de la tôle, qui accroche la lumière et fait une ombre.
  for (const [y, up] of [[y0, false], [y1, true]] as const) {
    const [low, high] = [0, thick].map((out) => Array.from({ length: n + 1 }, (_, i) => point(a0 + ((a1 - a0) * i) / n, y, out)));
    b.shell(up ? [high, low] : [low, high], mat);
  }
  for (const [a, far] of [[a0, false], [a1, true]] as const) {
    const [low, high] = [0, thick].map((out) => [y0, y1].map((y) => point(a, y, out)));
    b.shell(far ? [low, high] : [high, low], mat);
  }
}

/** Corps de chaudière d'axe Y : viroles emboîtées et rivetées, fonds bombés. */
export function drum(b: Batch, r: number, length: number, mat: Mat, ends: Mat = CASTING, courses = Math.max(2, Math.round(length / (r * 1.1)))) {
  const h = length / courses;
  const p = pitchOf(r);
  for (let i = 0; i < courses; i++) {
    const k = i % 2 ? 0.975 : 1;
    b.band(r * k, r * k, h * 1.04, riveted(mat, -p), [0, -length / 2 + (i + 0.5) * h, 0], 'y', 28);
  }
  b.ghost(() => [-1, 1].forEach((s) => {
    b.lathe([[r * 1.03, -0.05 * r], [r * 1.03, 0.06 * r], [r * 0.9, 0.13 * r], [r * 0.55, 0.23 * r], [0, 0.27 * r]], riveted(ends, 0), [0, (s * length) / 2, 0], s > 0 ? [0, 0, 0] : [Math.PI, 0, 0], 28);
  }));
  b.trim((b, rng) => {
    for (const s of [-1, 1]) b.at(placed([0, (s * length) / 2, 0], s > 0 ? [0, 0, 0] : [Math.PI, 0, 0]), () => dished(b, r, ends, mat));
    const t = THREE.MathUtils.clamp(r * 0.014, 0.006, 0.02);
    // Un couvre-joint à chaque virole, une couture en long décalée d'une virole à l'autre, et des pièces rapportées là où ça a percé.
    for (let i = 0; i < courses; i++) {
      const y = -length / 2 + i * h;
      if (i) b.lathe([[r * 0.97, -r * 0.07], [r + t, -r * 0.07], [r + t, r * 0.07], [r * 0.97, r * 0.07]], riveted(mat, -p), [0, y, 0], [0, 0, 0], 28);
      const a = rng() * 6.28;
      const k = r * (i % 2 ? 0.975 : 1);
      b.box(r * 0.13, h * 0.86, t * 2, riveted(mat, -p), [Math.sin(a) * k, y + h / 2, Math.cos(a) * k], [0, a, 0]);
      if (rng() < 0.75) {
        const [at, wide, low, tall] = [rng() * 6.28, 0.25 + rng() * 0.35, y + h * (0.14 + rng() * 0.3), h * (0.24 + rng() * 0.24)];
        doubler(b, () => k, low, low + tall, at, at + wide, t * 1.4, pick(rng, [mat, mat, RUSTY, ends, ZINC]));
      }
    }
  });
}

/** Porte ronde de foyer, face vers +Y : verrous tout autour, volant au milieu. */
export function hatch(b: Batch, r: number, mat: Mat = CASTING, dogs = 10) {
  b.lathe([[r, 0], [r, 0.1 * r], [r * 0.93, 0.15 * r], [r * 0.6, 0.2 * r], [0, 0.23 * r]], riveted(mat, 0), [0, 0, 0], [0, 0, 0], 26);
  b.ghost(() => {
    b.add(new THREE.TorusGeometry(r * 0.72, r * 0.035, 5, 26), IRON, [0, 0.17 * r, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < dogs; i++) {
      const a = (i / dogs) * Math.PI * 2;
      b.at(placed([Math.sin(a) * r * 0.96, 0.12 * r, Math.cos(a) * r * 0.96], [0, a, 0]), () => {
        b.box(0.1 * r, 0.09 * r, 0.24 * r, IRON, [0, 0.04 * r, 0]);
        b.cyl(0.04 * r, 0.04 * r, 0.16 * r, STEEL, [0, 0.08 * r, 0.03 * r], 'y', 6);
      });
    }
    for (const s of [-1, 1]) b.box(1.15 * r, 0.05 * r, 0.13 * r, IRON, [-0.42 * r, 0.2 * r, s * 0.32 * r]);
    b.add(new THREE.TorusGeometry(r * 0.24, r * 0.03, 6, 18), BRASS, [0, 0.34 * r, 0], [Math.PI / 2, 0, 0]);
    b.cyl(0.05 * r, 0.06 * r, 0.2 * r, STEEL, [0, 0.27 * r, 0], 'y', 8);
    for (let i = 0; i < 3; i++) b.box(0.46 * r, 0.03 * r, 0.03 * r, BRASS, [0, 0.34 * r, 0], [0, i * 1.047, 0]);
  });
  b.trim((b) => {
    const k = handy(r);
    // Des crapauds serrés tout autour, d'autant plus nombreux que la porte est grande : une bride, sa vis, son écrou.
    const n = Math.round(THREE.MathUtils.clamp(dogs * r ** 0.5 * 1.5, 10, 24));
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      b.at(placed([Math.sin(a) * r * 0.965, 0.115 * r, Math.cos(a) * r * 0.965], [0, a + Math.sin(i * 7.3) * 0.12, 0]), () => {
        b.wedge(0.075 * k, 0.05 * k, 0.2 * k, 0.8, 0.86, CASTING, [0, 0.03 * k, -0.02 * k]);
        b.stud(0.036 * k, STEEL, [0, 0.055 * k, 0.01 * k]);
      });
    }
    b.studs(n, r * 0.7, 0.017 * k, 0.178 * r, IRON);
    // Deux pentures forgées, qui s'amincissent, et leur gond.
    for (const s of [-1, 1]) {
      b.at(placed([0, 0, s * 0.34 * r]), () => {
        b.beam([-1.02 * r, 0.14 * r, 0], [-0.5 * r, 0.215 * r, 0], 0.075 * k, IRON);
        b.beam([-0.5 * r, 0.215 * r, 0], [0.3 * r, 0.225 * r, 0], 0.06 * k, IRON);
        for (const x of [-0.82, -0.6, -0.36, -0.1, 0.18]) b.stud(0.026 * k, STEEL, [x * r, (x < -0.5 ? 0.14 + (x + 1.02) * 0.144 : 0.222) * r + 0.03 * k, 0]);
        b.cyl(0.06 * k, 0.06 * k, 0.24 * k, CASTING, [-1.04 * r, 0.13 * r, 0], 'z', 12);
      });
    }
    // Au milieu, le volant et sa manette ; à côté, la plaque du constructeur et une poignée.
    b.lathe([[0.17 * k, 0.21 * r], [0.15 * k, 0.21 * r + 0.05 * k], [0.06 * k, 0.21 * r + 0.08 * k]], CASTING, [0, 0, 0], [0, 0, 0], 18);
    b.cyl(0.035 * k, 0.035 * k, 0.3 * k, STEEL, [0, 0.21 * r + 0.16 * k, 0], 'y', 9);
    spokes(b, 0.22 * k, 0.21 * r + 0.22 * k, BRASS);
    b.beam([0, 0.21 * r + 0.31 * k, 0], [0.26 * k, 0.21 * r + 0.33 * k, 0.12 * k], 0.026 * k, STEEL, true);
    b.box(0.3 * k, 0.02 * k, 0.17 * k, BRASS, [0.46 * r, 0.205 * r, 0], [0, -Math.PI / 2, 0]);
    b.tube([[-0.13 * k, 0.17 * r, 0.62 * r], [-0.12 * k, 0.17 * r + 0.1 * k, 0.63 * r], [0.12 * k, 0.17 * r + 0.1 * k, 0.63 * r], [0.13 * k, 0.17 * r, 0.62 * r]], [0.016 * k], STEEL, 9, 6);
  });
}

export type Flue = 'droit' | 'ballon' | 'coude' | 'couronne' | 'chapeau';
/** Cheminée récupérée quelque part : aucune n'a la même tête. Rend le haut du conduit. */
export function flue(b: Batch, rng: Rng, kind: Flue, r: number, h: number, p: V3, lean: V3 = [0, 0, 0]): V3 {
  const m = placed(p, lean);
  const mat = pick(rng, [BURNT, BURNT, TAR, RUSTY]);
  let top: V3 = [0, h, 0];
  b.at(m, () => {
    b.cyl(r * 1.7, r * 1.9, r * 0.35, CASTING, [0, r * 0.15, 0], 'y', 14);
    for (let i = 0; i < 6; i++) b.cyl(r * 0.16, r * 0.16, r * 0.3, STEEL, [Math.sin(i * 1.047) * r * 1.45, r * 0.38, Math.cos(i * 1.047) * r * 1.45], 'y', 6);
    const n = Math.max(1, Math.round(h / (r * 5)));
    for (let i = 0; i < n; i++) {
      b.band(r, r * 1.04, h / n, riveted(mat, -pitchOf(r * 2)), [0, ((i + 0.5) * h) / n, 0], 'y', 16);
      if (i) b.cyl(r * 1.18, r * 1.18, r * 0.18, IRON, [0, (i * h) / n, 0], 'y', 16);
    }
    b.trim((b, rng) => {
      // Des tronçons bridés, boulonnés l'un sur l'autre ; un cerclage entre deux ; la suie qui a coulé du haut.
      const joints = THREE.MathUtils.clamp(Math.round(h / (r * 4.2)), 2, 5);
      const flare = (y: number) => r * (1.04 - 0.04 * (y / h));
      b.studs(10, r * 1.62, r * 0.075, r * 0.325, STEEL);
      for (let i = 1; i < joints; i++) {
        const y = (i * h) / joints + r * 0.1;
        b.lathe([[r * 0.98, -r * 0.08], [r * 1.24, -r * 0.08], [r * 1.24, r * 0.08], [r * 0.98, r * 0.08]], i % 3 ? CASTING : RUSTY, [0, y, 0], [0, 0, 0], 16);
        b.studs(8, r * 1.13, r * 0.06, y + r * 0.08, STEEL);
      }
      for (let i = 0; i < joints; i++) {
        const y = ((i + 0.55) * h) / joints;
        b.band(flare(y) * 1.03, flare(y) * 1.03, r * 0.13, IRON, [0, y, 0], 'y', 16);
        b.box(r * 0.16, r * 0.12, r * 0.24, IRON, [Math.sin(i * 2.1) * r * 1.1, y, Math.cos(i * 2.1) * r * 1.1], [0, i * 2.1, 0]);
      }
      const side = rng() * 6.28;
      // Une tôle de réparation, là où ça a brûlé.
      doubler(b, flare, h * 0.55, h * 0.55 + r * 1.3, side + 2, side + 3.1, r * 0.03, RUSTY);
      // Des échelons soudés, et trois haubans qui descendent vers le pied.
      if (h > 1.6 && r > 0.2) b.at(placed([0, 0, 0], [0, side, 0]), () => {
        const step = Math.max(0.2, r * 0.62);
        const [w, t] = [Math.min(0.16, r * 0.45), Math.max(0.016, r * 0.06)];
        for (const x of [-w, w]) b.beam([x, r * 0.6, flare(0) + r * 0.31], [x, h - r * 0.3, flare(h) + r * 0.31], t, IRON);
        for (let y = r * 0.9; y < h - r * 0.6; y += step) b.box(w * 2, t * 0.8, t * 0.8, STEEL, [0, y, flare(y) + r * 0.31]);
        for (const y of [0.12, 0.45, 0.8]) b.box(w * 2 + t, t * 1.6, r * 0.34, IRON, [0, h * y, flare(h * y) + r * 0.14]);
      });
      if (h > r * 7) for (let i = 0; i < 3; i++) {
        const a = side + 0.9 + i * 2.094;
        guy(b, [Math.sin(a) * r * 1.1, h * 0.8, Math.cos(a) * r * 1.1], [Math.sin(a) * r * 4.6, r * 0.2, Math.cos(a) * r * 4.6], r * 0.035);
      }
      // Lèvre roulée du haut, bleuie.
      if (kind !== 'ballon' && kind !== 'coude') b.add(new THREE.TorusGeometry(r * 1.0, r * 0.055, 5, 18), BURNT, [0, h + (kind === 'droit' ? r * 0.3 : 0), 0], [Math.PI / 2, 0, 0]);
    });
    if (kind === 'ballon') {
      b.lathe([[r, 0], [r * 2.1, r * 1.5], [r * 2.2, r * 2.1], [r * 1.5, r * 2.8]], riveted(BURNT, 0), [0, h, 0], [0, 0, 0], 18);
      b.cyl(r * 1.4, r * 1.4, 0.05 * r, matte('#050505'), [0, h + r * 2.7, 0], 'y', 16);
      top = [0, h + r * 2.9, 0];
    } else if (kind === 'coude') {
      b.tube([[0, h - r * 0.4, 0], [0, h + r * 0.9, 0], [0, h + r * 2, -r * 0.9], [0, h + r * 2.3, -r * 2.6]], [r, r, r * 1.2, r * 1.45], mat, 10, 16);
      b.cyl(r * 1.3, r * 1.3, 0.05, matte('#050505'), [0, h + r * 2.32, -r * 2.62], [-Math.PI / 2, 0, 0], 14);
      top = [0, h + r * 2.3, -r * 3];
    } else if (kind === 'couronne') {
      b.cyl(r * 1.35, r * 1.1, r * 0.5, IRON, [0, h, 0], 'y', 16);
      for (let i = 0; i < 9; i++) b.box(r * 0.34, r * 1.1, r * 0.1, BURNT, [Math.sin(i * 0.698) * r * 1.25, h + r * 0.7, Math.cos(i * 0.698) * r * 1.25], [0.18, i * 0.698, 0]);
      top = [0, h + r * 0.6, 0];
    } else if (kind === 'chapeau') {
      for (let i = 0; i < 4; i++) b.cyl(r * 0.07, r * 0.07, r * 1.4, IRON, [Math.sin(i * 1.571) * r * 0.9, h + r * 0.6, Math.cos(i * 1.571) * r * 0.9], 'y', 5);
      b.cyl(r * 0.1, r * 2.1, r * 0.9, ZINC, [r * 0.1, h + r * 1.7, 0], [0.12, 0, 0.1], 16);
      top = [0, h + r * 0.8, 0];
    } else {
      b.cyl(r * 1.22, r * 1.05, r * 0.6, BURNT, [0, h, 0], 'y', 16);
      b.cyl(r * 0.95, r * 0.95, 0.04, matte('#050505'), [0, h + r * 0.31, 0], 'y', 14);
      top = [0, h + r * 0.4, 0];
    }
  });
  return new THREE.Vector3(...top).applyMatrix4(m).toArray() as V3;
}

/** Cabane minuscule en tôle, avec sa lumière : c'est elle qui donne l'échelle. */
export function shack(b: Batch, rng: Rng, team: string, p: V3, s: number, rot: V3 = [0, 0, 0]) {
  const wall = pick(rng, [ZINC, metal('#7c8386', 0.8, 'zinc'), CREAM]);
  b.at(placed(p, rot).multiply(new THREE.Matrix4().makeScale(s, s, s)), () => {
    b.box(1.2, 0.09, 1.3, IRON, [0, 0.03, 0]);
    b.box(0.9, 1, 1, SOOT, [0, 0.55, 0]);
    for (const x of [-1, 1]) {
      b.sheet(1.02, 1.02, wall, [x * 0.47, 0.56, 0], [0, (x * Math.PI) / 2, 0], false, 0.068);
      b.sheet(0.94, 1.02, x > 0 ? wall : metal('#5a4438', 0.9), [0, 0.56, x * 0.52], [0, x > 0 ? 0 : Math.PI, 0], false, 0.068);
      for (const z of [-1, 1]) b.box(0.07, 1.12, 0.07, RUSTY, [x * 0.48, 0.56, z * 0.53]);
      b.ghost(() => [-0.13, 0.33].forEach((z) => b.box(0.05, 0.38, 0.045, DARK, [x * 0.53, 0.68, z])));
    }
    b.ghost(() => [-0.26, 0, 0.26].forEach((x) => b.box(0.04, 0.34, 0.05, DARK, [x, 0.72, 0.585])));
    // Toit en appentis, trop grand, tenu par une pierre et un pneu.
    b.at(placed([0, 1.14, 0], [0.16, 0, 0.05]), () => {
      b.sheet(1.45, 1.6, RUSTY, [0, 0.02, 0], [-Math.PI / 2, 0, 0], true, 0.075);
      b.ghost(() => b.box(0.36, 0.05, 1.55, metal(team, 0.45), [0.4, 0.07, 0]));
    });
    b.cyl(0.06, 0.06, 0.7, BURNT, [-0.28, 1.45, -0.3], [0.08, 0, 0.1], 8);
    b.cyl(0.03, 0.15, 0.1, ZINC, [-0.32, 1.82, -0.33], 'y', 9);
    b.trim((b, rng) => {
      for (const x of [-1, 1]) b.at(placed([x * 0.512, 0.68, 0.1], [0, (x * Math.PI) / 2, 0]), () => pane(b, rng, 0.42, 0.32, 3, 2));
      b.at(placed([0.02, 0.73, 0.562]), () => pane(b, rng, 0.5, 0.27, 4, 2));
      // Une porte derrière, sur ses pentures ; le jour passe dessous.
      b.at(placed([0.1, 0.5, -0.548], [0, Math.PI, 0.02]), () => {
        b.box(0.4, 0.82, 0.025, riveted(metal('#4b4a40', 0.75), -0.05), [0, 0, 0]);
        for (const y of [-0.26, 0.26]) b.box(0.36, 0.045, 0.02, IRON, [-0.01, y, 0.018]);
        b.cyl(0.012, 0.012, 0.12, STEEL, [0.15, 0.02, 0.035], 'y', 6);
      });
      b.at(placed([0, 1.14, 0], [0.16, 0, 0.05]), () => {
        // Une seconde nappe de tôle, posée de travers sur la première, à la couleur de l'équipe ; des vis à rondelle ; un faîtage plié.
        b.sheet(0.52, 1.42, metal(team, 0.72), [0.36, 0.045, 0.04], [-Math.PI / 2, 0, 0.035], true, 0.075);
        for (const z of [-0.66, -0.22, 0.22, 0.66]) for (let i = 0; i < 7; i++) b.stud(0.014, STEEL, [(i / 6 - 0.5) * 1.34, i > 3 ? 0.064 : 0.036, z]);
        b.box(1.47, 0.014, 0.12, RUSTY, [0, 0.04, -0.77], [0.35, 0, 0]);
        for (const z of [-0.45, 0.45]) b.box(1.34, 0.05, 0.05, metal('#4d3a2b', 0.4, 'cast'), [0, -0.02, z]);
        b.box(0.2, 0.09, 0.16, BRICK, [-0.44, 0.09, 0.4], [0, 0.4, 0]);
        // Un câble pour que le vent ne prenne pas le toit.
        b.tube([[-0.74, 0.0, 0.12], [-0.7, 0.05, 0.1], [0, 0.07, 0.06], [0.7, 0.08, 0.1], [0.74, 0, 0.12]], [0.008], IRON, 12, 4);
      });
      // Gouttière percée, tuyau de poêle bridé, boîtier et ses fils.
      b.tube([[0.56, 1.02, 0.6], [0.57, 0.9, 0.57], [0.56, 0.3, 0.57], [0.6, 0.12, 0.62]], [0.02], ZINC, 10, 6);
      for (const y of [1.3, 1.55]) b.cyl(0.072, 0.072, 0.025, IRON, [-0.28 - (y - 1.45) * 0.1, y, -0.3 + (y - 1.45) * 0.08], [0.08, 0, 0.1], 10);
      b.box(0.14, 0.2, 0.07, CASTING, [-0.3, 0.42, 0.575]);
      b.tube([[-0.3, 0.52, 0.59], [-0.31, 0.7, 0.6], [-0.42, 0.92, 0.58], [-0.5, 1.08, 0.5]], [0.009], matte('#141312'), 9, 4);
      // Le plancher est tenu par des cornières.
      for (const x of [-1, 1]) b.box(0.03, 0.07, 1.34, riveted(RUSTY, 0.12), [x * 0.6, 0, 0]);
    });
  });
}

/** Volant d'inertie d'axe X : jante lourde, bras courbes. */
export function flywheel(b: Batch, r: number, thick: number, mat: Mat = CASTING, arms = 6) {
  b.at(placed([0, 0, 0], [0, 0, Math.PI / 2]), () => {
    const inner = r * 0.84;
    b.band(r, r, thick, mat, [0, 0, 0], 'y', 36);
    b.band(inner, inner, thick, mat, [0, 0, 0], 'y', 36, true);
    for (const s of [-1, 1]) b.band(s > 0 ? inner : r, s > 0 ? r : inner, 1e-4, mat, [0, (s * thick) / 2, 0], 'y', 36);
    b.cyl(r * 0.17, r * 0.17, thick * 1.7, IRON, [0, 0, 0], 'y', 14);
    b.cyl(r * 0.09, r * 0.09, thick * 2.2, STEEL, [0, 0, 0], 'y', 10);
    b.trim((b) => {
      // Une jante coulée a une gorge, des trous de barre pour la lancer à la main, et une clavette dans le moyeu.
      for (const s of [-1, 1] as const) {
        b.lathe([[r * 0.875, 0], [r * 0.885, r * 0.018], [r * 0.955, r * 0.018], [r * 0.965, 0]], mat, [0, s * thick * 0.5, 0], s > 0 ? [0, 0, 0] : [Math.PI, 0, 0], 32);
        b.studs(6, r * 0.135, r * 0.02, s * thick * 0.85, STEEL, s);
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        b.cyl(r * 0.035, r * 0.035, r * 0.01, matte('#0a0908'), [Math.sin(a) * r, 0, Math.cos(a) * r], [Math.PI / 2, 0, -a], 8);
      }
      b.box(r * 0.05, thick * 1.9, r * 0.05, STEEL, [r * 0.09, 0, 0]);
    });
  });
  for (let i = 0; i < arms; i++) {
    b.at(placed([0, 0, 0], [(i / arms) * Math.PI * 2, 0, 0]), () => {
      b.tube([[0, 0, 0], [0, r * 0.42, r * 0.1], [0, r * 0.88, 0]], [r * 0.09, r * 0.055], mat, 5, 6);
    });
  }
}

/** Une bielle et sa crosse, entraînées pour de vrai par un vilebrequin d'axe X. */
export class Linkage extends THREE.Group {
  constructor(
    private crank: THREE.Object3D,
    private centre: V3,
    private throwing: number,
    private phase: number,
    /** Sens du cylindre, en angle depuis le haut vers l'avant. */
    private toward: number,
    private rod: THREE.Object3D,
    private slide: THREE.Object3D,
    private length: number,
  ) {
    super();
    this.add(rod, slide);
  }

  override updateMatrixWorld(force?: boolean) {
    const { crank, centre, toward, rod, slide, length } = this;
    const a = crank.rotation.x + this.phase;
    const [y, z] = [Math.cos(a) * this.throwing, Math.sin(a) * this.throwing];
    const [dy, dz] = [Math.cos(toward), Math.sin(toward)];
    const along = y * dy + z * dz;
    const reach = along + Math.sqrt(Math.max(0, length ** 2 - y * y - z * z + along * along));
    rod.position.set(centre[0], centre[1] + y, centre[2] + z);
    rod.rotation.x = Math.atan2(z - dz * reach, y - dy * reach);
    slide.position.set(centre[0], centre[1] + dy * reach, centre[2] + dz * reach);
    slide.rotation.x = toward;
    rod.visible = slide.visible = crank.visible;
    super.updateMatrixWorld(force);
  }
}

/** Vilebrequin d'axe X avec ses manetons. L'arbre s'interrompt entre deux bras de manivelle : c'est là que passe la bielle. */
export function crankshaft(b: Batch, length: number, r: number, throwing: number, pins: { x: number; phase: number }[]) {
  // L'arbre s'arrête à chaque coude, sinon la bielle passerait à travers.
  let from = -length / 2;
  for (const x of [...pins.map((pin) => pin.x).sort((a, c) => a - c), Infinity]) {
    const to = Math.min(length / 2, x - r * 1.5);
    b.cyl(r, r, to - from, STEEL, [(from + to) / 2, 0, 0], 'x', 12);
    from = x + r * 1.5;
  }
  for (const { x, phase } of pins) {
    b.at(placed([x, 0, 0], [phase, 0, 0]), () => {
      for (const s of [-1, 1]) {
        b.box(r * 0.8, throwing * 1.5, r * 2.1, CASTING, [s * r * 1.5, throwing * 0.5, 0]);
        b.cyl(throwing * 0.75, throwing * 0.75, r * 0.8, CASTING, [s * r * 1.5, -throwing * 0.42, 0], 'x', 14);
      }
      b.cyl(r * 0.8, r * 0.8, r * 3, STEEL, [0, throwing, 0], 'x', 10);
    });
  }
}

/** Bielle dessinée vers -Y depuis le maneton. */
export function conrod(b: Batch, length: number, r: number) {
  b.cyl(r * 1.7, r * 1.7, r * 1.6, BRASS, [0, 0, 0], 'x', 14);
  b.box(r * 0.9, length, r * 1.5, STEEL, [0, -length / 2, 0]);
  b.cyl(r * 1.2, r * 1.2, r * 1.8, IRON, [0, -length, 0], 'x', 12);
}

/** Crosse et tige de piston, vers +Y. */
export function crosshead(b: Batch, stroke: number, r: number) {
  b.box(r * 3.4, r * 2.2, r * 2.4, CASTING, [0, 0, 0]);
  b.cyl(r * 0.55, r * 0.55, stroke, CHROME, [0, stroke / 2, 0], 'y', 10);
}

/** Cylindre à vapeur d'axe Y, base en 0. */
export function cylinder(b: Batch, r: number, h: number, mat: Mat) {
  b.band(r, r, h, riveted(mat, 0), [0, h / 2, 0], 'y', 20);
  for (const y of [0, h]) {
    b.cyl(r * 1.22, r * 1.22, r * 0.2, CASTING, [0, y, 0], 'y', 20);
    for (let i = 0; i < 8; i++) b.cyl(r * 0.08, r * 0.08, r * 0.34, STEEL, [Math.sin(i * 0.785) * r * 1.1, y, Math.cos(i * 0.785) * r * 1.1], 'y', 6);
  }
  b.cyl(r * 0.4, r * 0.75, r * 0.4, BRASS, [0, h + r * 0.28, 0], 'y', 14);
  b.box(r * 0.8, h * 0.7, r * 0.7, CASTING, [0, h * 0.5, -r * 1.1]);
  b.trim((b) => {
    // Des douves de calorifuge serrées par deux feuillards ; la boîte à tiroir et ses goujons ; un graisseur.
    for (const y of [0.3, 0.7]) b.band(r * 1.03, r * 1.03, r * 0.1, BRASS, [0, h * y, 0], 'y', 18);
    b.box(r * 0.94, h * 0.74, r * 0.1, IRON, [0, h * 0.5, -r * 1.42]);
    for (const x of [-1, 1]) for (const y of [0.2, 0.4, 0.6, 0.8]) b.stud(r * 0.06, STEEL, [x * r * 0.4, h * y, -r * 1.47], [-Math.PI / 2, 0, 0]);
    b.cyl(r * 0.09, r * 0.05, r * 0.22, BRASS, [r * 0.55, h + r * 0.24, r * 0.3], 'y', 8);
  });
}

// --- La coque ---------------------------------------------------------------------

/** Tranche de navire, étrave vers -Z. `t` va de la coupe (0) à l'étrave (1), `s` de la quille (0) au plat-bord (1). */
export interface Slice {
  /** Demi-largeur, creux, longueur, et position de la coupe. */
  beam: number;
  depth: number;
  length: number;
  front: number;
  keel: number;
  /** Sans étrave : une simple tranche du milieu. */
  open?: boolean;
}
export function onHull(c: Slice, side: number, t: number, s: number): V3 {
  const nose = c.open ? 0 : t;
  const fine = 1 - smooth((nose * (1 + (1 - s) * 0.34) - 0.42) / 0.6) ** 1.25;
  const round = THREE.MathUtils.lerp(4.2, 1.2, smooth(nose * 1.15));
  const section = 1 - (1 - s) ** round;
  const x = c.beam * Math.max(0.012, fine * section * (1 + 0.16 * s * nose));
  return [side * x, c.keel + c.depth * (s + 0.3 * nose * nose * s), c.front - c.length * (t + (c.open ? 0 : 0.13 * nose * nose * s))];
}

/** Bordé riveté, en bandes : minium, liston crème, noir. Vu de l'intérieur aussi. */
export function hullPlating(b: Batch, c: Slice, side: number, plate: number, strakes: [number, number, Mat][], cols = 13) {
  for (const [from, to, mat] of strakes) {
    const rows = Math.max(2, Math.round((to - from) * 9) + 1);
    const grid = Array.from({ length: rows }, (_, i) =>
      Array.from({ length: cols }, (_, j) => onHull(c, side, (side > 0 ? j : cols - 1 - j) / (cols - 1), from + ((to - from) * i) / (rows - 1))),
    );
    b.shell(grid, riveted(mat, to - from < 0.1 ? 0 : plate), true);
  }
}

/** Une tôle rapportée sur la coque : `t`, `s` son coin, puis sa taille dans ces mêmes unités. */
export function hullPatch(b: Batch, c: Slice, side: number, t: number, s: number, dt: number, ds: number, thick: number, mat: Mat, pitch: number) {
  const [cols, rows] = [4, 3];
  const grid = (out: number) => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => {
    const p = onHull(c, side, t + (dt * (side > 0 ? j : cols - 1 - j)) / (cols - 1), s + (ds * i) / (rows - 1));
    return [p[0] + side * out, p[1], p[2]] as V3;
  }));
  const [skin, wall] = [grid(thick), grid(-thick)];
  b.shell(skin, riveted(mat, -pitch));
  b.shell([wall[0], skin[0]], mat);
  b.shell([skin[rows - 1], wall[rows - 1]], mat);
  b.shell([skin.map((r) => r[0]), wall.map((r) => r[0])], mat, true);
  b.shell([skin.map((r) => r[cols - 1]), wall.map((r) => r[cols - 1])], mat, true);
}

/** Couples de la coque à un endroit donné. */
export function rib(b: Batch, c: Slice, t: number, size: number, mat: Mat, upTo = 1) {
  const n = 7;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const [a, e] = [i, i + 1].map((k) => {
        const p = onHull(c, side, t, (k / n) * upTo);
        return [p[0] - side * size * 0.4, p[1] + size * 0.3, p[2]] as V3;
      });
      b.beam(a, e, size, mat);
    }
  }
}

/** Tôles déchirées au bord de la coupe. */
export function torn(b: Batch, rng: Rng, c: Slice, t: number, size: number, forward: number, mats: Mat[]) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const s = 0.16 + (i / 6) * 0.84;
      const p = onHull(c, side, t, s);
      const q = onHull(c, side, t, Math.min(1, s + 0.12));
      const tilt = Math.atan2(side * (q[0] - p[0]), q[1] - p[1]);
      const long = size * (0.5 + rng() * 1.3);
      b.at(placed([p[0], p[1], p[2] + forward * long * 0.42], [wobble(rng) * 0.12, side * forward * (0.05 + rng() * 0.3), -side * tilt]), () =>
        b.box(0.035 * size, c.depth * 0.13, long, mats[s < 0.5 ? 0 : 1], [0, 0, 0]),
      );
    }
  }
}

export function porthole(b: Batch, r: number, p: V3, rot: V3, lit: boolean) {
  b.at(placed(p, rot), () => {
    b.add(new THREE.TorusGeometry(r, r * 0.24, 6, 16), BRASS);
    if (!lit) b.cyl(r, r, 0.03, matte('#08090a'), [0, 0, 0], 'z', 14);
    b.trim((b, rng) => {
      // Une contre-bride rivée au bordé, le verre au fond, et la lampe d'une coursive, jamais au milieu.
      b.at(placed([0, 0, 0], [Math.PI / 2, 0, 0]), () => {
        b.lathe([[r * 1.62, -r * 0.12], [r * 1.62, r * 0.06], [r * 1.05, r * 0.1]], IRON, [0, 0, 0], [0, 0, 0], 18);
        b.studs(8, r * 1.42, r * 0.09, r * 0.07, STEEL);
      });
      if (!lit) return;
      const [x, y, power] = [(rng() - 0.5) * 1.1, 0.1 + rng() * 0.4, 0.5 + rng() * 0.8];
      disc(b, r, (px, py) => {
        const g = power * (0.05 + 1.5 / (1 + 5 * ((px - x) ** 2 + (py - y) ** 2))) * (1 - 0.6 * Math.hypot(px, py));
        return [g, g * 0.5, g * 0.17];
      }, 0.02);
      // Le contre-hublot à demi rabattu.
      if (rng() < 0.3) b.cyl(r * 0.96, r * 0.96, r * 0.12, RUSTY, [0, r * 1.5, r * 0.7], [0.5, 0, 0], 16);
      else if (rng() < 0.4) b.box(r * 2, r * 0.12, r * 0.1, IRON, [0, 0, r * 0.12], [0, 0, 0.8]);
    });
  });
}

/** Ancre pendue à sa chaîne, bras vers le bas. */
export function anchor(b: Batch, s: number, p: V3, rot: V3 = [0, 0, 0]) {
  b.at(placed(p, rot), () => {
    b.box(0.16 * s, 1.5 * s, 0.16 * s, CASTING, [0, -0.75 * s, 0]);
    b.box(1.05 * s, 0.13 * s, 0.13 * s, CASTING, [0, -0.2 * s, 0]);
    b.add(new THREE.TorusGeometry(0.14 * s, 0.045 * s, 6, 12), CASTING, [0, 0.12 * s, 0]);
    for (const x of [-1, 1]) {
      b.tube([[0, -1.5 * s, 0], [x * 0.38 * s, -1.42 * s, 0.05 * s], [x * 0.66 * s, -1.02 * s, 0.1 * s]], [0.12 * s, 0.07 * s], CASTING, 6, 7);
      b.box(0.3 * s, 0.34 * s, 0.06 * s, CASTING, [x * 0.62 * s, -1.02 * s, 0.1 * s], [0, 0, x * 0.5]);
    }
  });
}

/** Gros maillons qui pendent d'un point à l'autre. */
export function links(b: Batch, a: V3, c: V3, sag: number, size: number) {
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(...a), new THREE.Vector3((a[0] + c[0]) / 2, (a[1] + c[1]) / 2 - sag, (a[2] + c[2]) / 2), new THREE.Vector3(...c)]);
  const n = Math.max(3, Math.round(curve.getLength() / (size * 1.5)));
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    q.setFromUnitVectors(up, curve.getTangentAt(t));
    b.at(new THREE.Matrix4().compose(curve.getPointAt(t), q, new THREE.Vector3(1, 1, 1)), () => b.add(new THREE.TorusGeometry(size * 0.5, size * 0.17, 5, 8).scale(0.72, 1.45, 1), CASTING, [0, 0, 0], [0, (i % 2) * 1.57, 0]));
  }
}

/** Passerelle en caillebotis avec garde-corps d'un côté ou des deux. */
export function catwalk(b: Batch, w: number, l: number, u: number, p: V3, rot: V3 = [0, 0, 0], rails: number[] = [-1, 1]) {
  b.at(placed(p, rot), () => {
    b.box(w, 0.05 * u, l, metal('#3c3f42', 0.7), [0, 0, 0]);
    for (const s of [-1, 1]) b.box(0.06 * u, 0.12 * u, l, IRON, [s * w * 0.5, 0, 0]);
    const n = Math.max(2, Math.round(l / (0.8 * u)));
    for (const s of rails) {
      for (let i = 0; i <= n; i++) b.box(0.035 * u, 0.62 * u, 0.035 * u, IRON, [s * w * 0.5, 0.31 * u, -l / 2 + (i * l) / n]);
      for (const y of [0.34, 0.62]) b.box(0.035 * u, 0.035 * u, l, y > 0.5 ? CREAM : IRON, [s * w * 0.5, y * u, 0]);
    }
  });
}

/** Échelle plaquée, face vers +Z. */
export function ladder(b: Batch, h: number, u: number, p: V3, rot: V3 = [0, 0, 0]) {
  b.at(placed(p, rot), () => {
    for (const x of [-1, 1]) b.box(0.04 * u, h, 0.04 * u, IRON, [x * 0.17 * u, h / 2, 0.08 * u]);
    const n = Math.max(2, Math.round(h / (0.24 * u)));
    for (let i = 0; i < n; i++) b.box(0.34 * u, 0.03 * u, 0.03 * u, STEEL, [0, ((i + 0.5) * h) / n, 0.08 * u]);
  });
}

/** Rangée de crocs, le long de X, pointes vers -Y. */
export function fangs(b: Batch, rng: Rng, w: number, n: number, r: number, h: number, p: V3, rot: V3 = [0, 0, 0]) {
  b.at(placed(p, rot), () => {
    for (let i = 0; i < n; i++) {
      const long = h * (0.7 + rng() * 0.6);
      b.cyl(r, r * 0.08, long, TOOTH, [((i + 0.5) / n - 0.5) * w, -long / 2, 0], [0, 0, wobble(rng) * 0.1], 6);
    }
  });
}
