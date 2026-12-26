import * as THREE from 'three';
import { DARK, IRON, matte, metal, placed, RUSTY, type Batch, type Mat, type V3 } from './parts';
import { pick, wobble, type Rng } from './random';
import { heightAt } from './relief';

/** La vieille ligne à haute tension et les grands panneaux au bord des routes. Du dessin : leurs places sont dans terrain.ts. */
const STEEL = metal('#5d5a54', 0.62, 'zinc');
const GLASS = metal('#5e6f68', 0.25, 'zinc');
const CONCRETE = matte('#7f7566');
const TAU = Math.PI * 2;

/** Une membrure de pylône : quatre cornières qui se resserrent, des croix, une ceinture par étage. `half` : demi-largeur à cette hauteur. */
function mast(b: Batch, rng: Rng, y0: number, y1: number, half: (y: number) => number, floors: number, lost = 0.05) {
  const at = (k: number, y: number): V3 => {
    const [x, z] = [[1, 1], [1, -1], [-1, -1], [-1, 1]][k % 4];
    return [x * half(y), y, z * half(y)];
  };
  // Les étages raccourcissent en montant, comme la largeur.
  const cuts = Array.from({ length: floors + 1 }, (_, i) => y0 + (y1 - y0) * (1 - (1 - i / floors) ** 1.35));
  for (let i = 0; i < floors; i++) for (let k = 0; k < 4; k++) {
    const [lo, hi] = [cuts[i], cuts[i + 1]];
    b.beam(at(k, lo), at(k, hi), 0.2, i % 3 ? STEEL : RUSTY);
    for (const [from, to] of [[at(k, lo), at(k + 1, hi)], [at(k + 1, lo), at(k, hi)]]) if (rng() > lost) {
      const slack = rng() < 0.06 ? wobble(rng) * 0.7 : 0;
      if (!slack) b.beam(from, to, 0.075, rng() < 0.4 ? RUSTY : STEEL);
      else b.tube([from, [(from[0] + to[0]) / 2 + slack, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2 + slack], to], [0.045], RUSTY, 6, 4);
    }
    if (rng() > lost) b.beam(at(k, hi), at(k + 1, hi), 0.08, STEEL);
  }
}
/** Une console : deux longerons qui se rejoignent au bout, et leurs montants. */
function arm(b: Batch, rng: Rng, y: number, long: number, root: number, droop = 0) {
  const tip: V3 = [long, y - droop, 0];
  const s = Math.sign(long);
  for (const z of [-1, 1]) {
    b.beam([s * root, y, z * root], tip, 0.12, STEEL);
    b.beam([s * root, y + 1.5, z * root], tip, 0.09, RUSTY);
    for (let i = 1; i < 4; i++) {
      const t = i / 4;
      const low: V3 = [s * root + (tip[0] - s * root) * t, y - droop * t, z * root * (1 - t)];
      if (rng() < 0.92) b.beam(low, [low[0], low[1] + 1.5 * (1 - t), low[2]], 0.055, STEEL);
      if (rng() < 0.85) b.beam(low, [low[0] - s * 1.6, low[1] + 1.5 * (1 - t) + 0.3, low[2] * 1.3], 0.05, STEEL);
      if (z > 0) b.beam(low, [low[0], low[1], -low[2]], 0.05, STEEL);
    }
  }
}
/** Une chaîne d'isolateurs, avec des assiettes cassées. */
function string(b: Batch, rng: Rng, at: V3, lean = 0) {
  b.at(placed(at, [0, 0, lean]), () => {
    b.beam([0, 0, 0], [0, -2, 0], 0.05, DARK);
    for (let i = 0; i < 9; i++) if (rng() < 0.85) b.cyl(0.06, 0.17, 0.11, GLASS, [0, -0.25 - i * 0.18, 0], 'y', 9);
    b.cyl(0.05, 0.05, 0.5, IRON, [0, -1.98, 0], 'z', 6);
  });
}
/** Où s'accrochent les fils, dans le repère du pylône. */
export const HOOKS: V3[] = [[7.2, 26.6, 0], [-7.2, 26.6, 0], [8.6, 31.1, 0], [-8.6, 31.1, 0], [6.4, 35.6, 0], [-6.4, 35.6, 0]];

/** `nth` : le quatrième a la tête cassée. */
export function pylon(b: Batch, rng: Rng, nth: number) {
  const half = (y: number) => (y < 27 ? 3.3 - ((y + 3) / 30) * 2.45 : 0.85 - ((y - 27) / 13) * 0.25);
  for (const [x, z] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) b.box(0.9, 3.4, 0.9, CONCRETE, [x * half(0) * 1.02, 1.55, z * half(0) * 1.02], [wobble(rng) * 0.05, rng(), 0]);
  mast(b, rng, -1, 27, half, 7);
  const broken = nth === 3;
  const head = () => {
    mast(b, rng, 27, 38, half, 6, broken ? 0.2 : 0.05);
    for (const k of [0, 1, 2, 3]) b.beam([[1, 1, -1, -1][k] * half(38), 38, [1, -1, -1, 1][k] * half(38)], [0, 40.6, 0], 0.1, STEEL);
    HOOKS.forEach(([x, y], i) => {
      const gone = broken && i === 3;
      arm(b, rng, y + 2, gone ? x * 0.45 : x, half(y + 2), rng() < 0.2 ? 0.9 : 0);
      if (!gone) string(b, rng, [x, y + 2, 0], wobble(rng) * 0.12);
    });
  };
  // La tête cassée pend d'un côté, encore tenue par deux cornières.
  if (broken) b.at(placed([0, 27, 0], [0.5, 0, 1.02]), () => b.at(placed([0, -27, 0]), head));
  else head();
  // Pointes contre les grimpeurs, plaque de danger, échelons.
  for (let k = 0; k < 4; k++) for (let i = 0; i < 7; i++) {
    const a = (k / 4) * TAU;
    b.beam([Math.sin(a) * half(6) + Math.cos(a) * (i / 3 - 1) * half(6), 6, Math.cos(a) * half(6) - Math.sin(a) * (i / 3 - 1) * half(6)], [Math.sin(a) * (half(6) + 0.6) + Math.cos(a) * (i / 3 - 1) * half(6), 5.7, Math.cos(a) * (half(6) + 0.6) - Math.sin(a) * (i / 3 - 1) * half(6)], 0.05, RUSTY);
  }
  b.box(0.9, 0.6, 0.04, metal('#a08a3e', 0.6), [0, 4.6, half(4.6) + 0.06], [0, 0, 0.12]);
  for (let y = 0.8; y < 26; y += 0.42) b.box(0.32, 0.035, 0.035, IRON, [half(y) + 0.2, y, half(y)]);
}

/** Les fils d'un pylône au suivant : ils pendent bas, deux ont lâché et traînent dans le sable. */
export function wires(b: Batch, rng: Rng, from: THREE.Matrix4, to: THREE.Matrix4, cut: number[]) {
  const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
  const cables: { hook: V3; a: THREE.Vector3; b: THREE.Vector3; loose: number }[] = [];
  HOOKS.forEach((hook, i) => {
    p.set(...hook).applyMatrix4(from);
    q.set(...hook).applyMatrix4(to);
    const sag = 6.5 + rng() * 2.5;
    const r = 0.055;
    if (!cut.includes(i)) {
      cables.push({ hook, a: p.clone(), b: q.clone(), loose: -1 });
      b.tube(Array.from({ length: 9 }, (_, k): V3 => {
        const t = k / 8;
        return [p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t - sag * 4 * t * (1 - t), p.z + (q.z - p.z) * t];
      }), [r], DARK, 22, 4);
      return;
    }
    // Rompu : chaque bout tombe droit, puis serpente au sol.
    for (const [end, way] of [[p, q], [q, p]]) {
      cables.push({ hook, a: p.clone(), b: q.clone(), loose: end === p ? 0 : 1 });
      const reach = 5 + rng() * 14;
      const [dx, dz] = [way.x - end.x, way.z - end.z].map((v) => v / Math.hypot(way.x - end.x, way.z - end.z));
      const f = rng() * 6;
      const low = heightAt(end.x, end.z);
      const points: V3[] = [[end.x, end.y, end.z], [end.x + dx * 0.5, end.y * 0.5 + low * 0.5, end.z + dz * 0.5], [end.x + dx * 0.8, low + 3, end.z + dz * 0.8], [end.x + dx * 1.2, low + 0.8, end.z + dz * 1.2]];
      for (let k = 0; k <= 7; k++) {
        const s = 2 + (reach * k) / 7;
        const side = Math.sin(k * 1.3 + f) * 1.4;
        const [x, z] = [end.x + dx * s - dz * side, end.z + dz * s + dx * side];
        points.push([x, heightAt(x, z) + (k % 3 === 2 ? -0.12 : 0.04), z]);
      }
      b.tube(points, [r], DARK, 44, 4);
    }
  });
  // Chaque tube est une forme du lot. On ne touche aux sommets qu'en cas de chute.
  let rest: Float32Array | undefined;
  const da = new THREE.Vector3(), db = new THREE.Vector3();
  return (geometry: THREE.BufferGeometry, restore = false) => {
    if (!rest && restore) return;
    const points = geometry.getAttribute('position');
    if (restore) points.array.set(rest!);
    else {
      const xyz = rest ??= new Float32Array(points.array);
      let start = 0;
      for (const [i, { hook, a, b, loose }] of cables.entries()) {
        da.set(...hook).applyMatrix4(from).sub(a);
        db.set(...hook).applyMatrix4(to).sub(b);
        const dx = b.x - a.x, dz = b.z - a.z;
        const end = start + geometry.userData.counts[i];
        const fixed = loose === 0 ? a : b;
        const floor = heightAt(fixed.x, fixed.z);
        for (let j = start; j < end; j++) {
          const x = xyz[j * 3], y = xyz[j * 3 + 1], z = xyz[j * 3 + 2];
          const t = loose === -1 ? THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1) : loose;
          // Un bout rompu garde sa queue dans le sable.
          const weight = loose === -1 ? 1 : THREE.MathUtils.clamp((y - floor) / Math.max(1, fixed.y - floor), 0, 1);
          const px = x + weight * THREE.MathUtils.lerp(da.x, db.x, t);
          const pz = z + weight * THREE.MathUtils.lerp(da.z, db.z, t);
          const py = y + weight * THREE.MathUtils.lerp(da.y, db.y, t);
          points.setXYZ(j, px, weight ? Math.max(heightAt(px, pz) + 0.035, py) : py, pz);
        }
        start = end;
      }
    }
    points.needsUpdate = true;
    geometry.computeBoundingSphere();
  };
}

/** Un tronçon de pylône couché, à moitié bu par le sable. */
export function fallen(b: Batch, rng: Rng, nth: number) {
  b.at(placed([0, 0.35, 0], [Math.PI / 2 - 0.03, 0, 0.35 + nth * 0.3]), () => {
    const wide = [2.1, 1.35, 0.8][nth];
    b.at(placed([0, -6, 0]), () => {
      mast(b, rng, 0, 12, (y) => wide - (y / 12) * wide * 0.32, 4, 0.16);
      if (nth === 2) for (const [y, x] of [[3, 6.5], [7, -7]]) {
        arm(b, rng, y, x, 0.6, 1.4);
        string(b, rng, [x, y - 1.4, 0], 1.1);
      }
    });
  });
  for (let i = 0; i < 5; i++) b.beam([wobble(rng) * 3, 0.05, wobble(rng) * 7], [wobble(rng) * 3.4, 0.2 + rng() * 0.4, wobble(rng) * 7], 0.08, RUSTY);
}

const SKINS: Mat[] = [metal('#8f8671', 0.6), metal('#8b7a58', 0.66), metal('#7f8178', 0.6, 'zinc'), metal('#7a5846', 0.75), metal('#97907f', 0.5)];
const PLANK = matte('#5e4a36');
/** Un grand panneau : poteaux en treillis, contrefiches, lisses, tôles dont la moitié est partie, une passerelle d'afficheur. */
export function billboard(b: Batch, rng: Rng) {
  for (const s of [-1, 1]) {
    for (const z of [-0.45, 0.45]) b.beam([s * 5, -4, z], [s * 5, 18.2, z], 0.2, RUSTY);
    for (let y = -1; y < 17.5; y += 1.15) b.beam([s * 5, y, (Math.round(y / 1.15) % 2 ? 1 : -1) * 0.45], [s * 5, y + 1.15, (Math.round(y / 1.15) % 2 ? -1 : 1) * 0.45], 0.09, IRON);
    b.beam([s * 5, 12.5, -0.4], [s * 5.2, -1.5, -6.2], 0.18, IRON);
    b.beam([s * 5, 6.5, -0.4], [s * 5.1, 5.4, -3.2], 0.12, IRON);
    b.box(1.5, 3, 1.5, CONCRETE, [s * 5, 2.2, 0], [0, 0.1, 0]);
  }
  for (const y of [10.4, 12.2, 14, 15.8, 17.6]) b.beam([-9, y + wobble(rng) * 0.08, 0.5], [9, y + wobble(rng) * 0.3, 0.5], 0.13, y === 14 ? RUSTY : IRON);
  // L'image se lit encore : des bandes de couleur passées, tôle par tôle.
  const back = pick(rng, SKINS);
  const [cols, rows] = [12, 3];
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const fate = rng();
    if (fate < 0.2 + (j === 2 ? 0.14 : 0)) continue;
    const [x, y] = [-8.25 + i * 1.5, 11.6 + j * 2.42];
    const mat = rng() < 0.62 ? back : pick(rng, SKINS);
    if (fate < 0.34) {
      // Décollée par le bas : elle bat.
      const curl = 0.5 + rng() * 1.1;
      b.shell(Array.from({ length: 5 }, (_, v) => Array.from({ length: 4 }, (_, u): V3 => [x + (u / 3 - 0.5) * 1.46, y + 1.2 - (v / 4) * (2.4 - curl * 0.35), 0.62 + curl * (v / 4) ** 1.8 + Math.sin(u * 2 + v) * 0.04])), mat, true);
    } else b.box(1.46, 2.38, 0.05, mat, [x, y, 0.62], [0, 0, wobble(rng) * 0.018]);
  }
  b.decal(pick(rng, ['cross', 'NE PAS', 'warning', 'arrow'] as const), 6.4, 6.4, [wobble(rng) * 3, 14, 0.72], [0, 0, wobble(rng) * 0.06]);
  // La passerelle de l'afficheur, planches en moins, et ses rampes de lampes.
  for (let x = -8.6; x < 8.7; x += 0.62) if (rng() < 0.8) b.box(0.55, 0.06, 1, PLANK, [x, 9.9, 1.1], [wobble(rng) * 0.05, wobble(rng) * 0.05, 0]);
  for (const x of [-8, -4, 0, 4, 8]) {
    b.beam([x, 9.8, 0.45], [x, 9.8, 1.65], 0.09, IRON);
    b.beam([x, 9.85, 1.6], [x + wobble(rng) * 0.2, 10.9, 1.62], 0.05, RUSTY);
    if (rng() < 0.7) {
      b.tube([[x, 17.7, 0.5], [x, 18.5, 1], [x, 18.4, 2]], [0.04], IRON, 7, 5);
      b.cyl(0.08, 0.24, 0.26, RUSTY, [x, 18.25, 2.05], 'y', 10);
    }
  }
  b.tube([[-8, 10.9, 1.62], [-3, 10.55, 1.66], [1, 10.8, 1.6]], [0.03], RUSTY, 10, 4);
  for (const s of [-0.2, 0.2]) b.beam([5.6 + s, -1, 0.55], [5.6 + s, 9.9, 0.62], 0.05, IRON);
  for (let y = 1; y < 9.8; y += 0.4) b.box(0.4, 0.035, 0.035, IRON, [5.6, y, 0.58]);
  b.tube([[-6, 10.5, 0.4], [-6.3, 6, 0.9], [-5.6, 2.6, 0.7]], [0.035], DARK, 9, 4);
}
