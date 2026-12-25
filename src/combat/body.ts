import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Machine } from '../machine';
import type { V3 } from '../parts';
import type { PieceId } from '../pieces';
import { giantRadius } from '../shapes/kinds';
import { heightAt } from '../terrain';

/** Ce qu'on peut viser : la coque, le train, ou une tourelle (par le nom de sa pièce). */
export type Part = 'coque' | 'train' | PieceId;

export interface Struck {
  /** Mètres depuis le départ du tir. */
  d: number;
  at: THREE.Vector3;
  /** Dans le repère de la caisse. */
  local: V3;
  part: Part;
}

/** Masse, en « petites machines ». C'est elle qui décide qui traîne qui, et qui écrase qui. */
export const massOf = (m: Machine) => [1, 2.6, 6][m.plan.size - 1] * (1 + 0.25 * m.carts.length);
/** Demi-encombrement moyen au sol. */
export const bulkOf = (m: Machine) => Math.max(m.plan.handling.girth, m.plan.l * 0.42);
/** Mètres entre deux machines, bord à bord. */
export const gapOf = (a: Machine, b: Machine) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) - bulkOf(a) - bulkOf(b);
/** Angle sous lequel `a` voit `b`, 0 droit devant, π derrière. */
export function bearing(a: Machine, to: THREE.Vector3) {
  const off = Math.atan2(to.x - a.position.x, to.z - a.position.z) - a.yaw;
  return Math.atan2(Math.sin(off), Math.cos(off));
}
/** Dans le dos, la tôle est mince. */
export const REAR = 1.5;
export const fromBehind = (victim: Machine, from: THREE.Vector3) => Math.abs(bearing(victim, from)) > 2.1;
/** Sous le sable ou en train d'y entrer : on ne la voit plus. */
export const hidden = (f: Fighter) => f.machine.buried || f.machine.air < -0.5;

const box = new THREE.Box3();
const local = new THREE.Ray();
const inverse = new THREE.Matrix4();
const flat = new THREE.Matrix4();
const p = new THREE.Vector3();
const q = new THREE.Vector3();

/** Hauteur du train, au-dessus du sol. */
function trainOf(m: Machine) {
  const { plan } = m;
  if (m.shapes.has('geantes')) return giantRadius(plan.stock!) * 1.7;
  if (plan.legs.length) return plan.mount.ride - plan.h * 0.35;
  return Math.max(...plan.specs.map((s) => (s.kind === 'track' ? s.height : s.radius * 1.8)), 1) * 0.92;
}
/** Dessus de la caisse, dans son repère. */
const topOf = ({ plan }: Machine) => (plan.deck === undefined ? plan.h * 0.55 : plan.deck + 1.2 * plan.u);

/** Tourelles encore en place, et leur rayon. */
export function* turretsOf(m: Machine): Generator<{ piece: PieceId; gun: THREE.Object3D; k: number }> {
  for (const f of m.fittings) for (const gun of f.guns) yield { piece: f.id, gun, k: f.group.children[0].scale.x };
}

/** Où cette ligne de tir touche-t-elle la machine ? `slack` : la marge, en mètres. */
export function probe(ray: THREE.Ray, m: Machine, slack = 0): Struck | null {
  if (m.buried || !m.root.visible) return null;
  let best = Infinity;
  let part: Part = 'coque';
  const at = new THREE.Vector3();
  const cast = (matrix: THREE.Matrix4, kind: Part) => {
    local.copy(ray).applyMatrix4(inverse.copy(matrix).invert());
    if (!local.intersectBox(box, p)) return;
    p.applyMatrix4(matrix);
    const d = p.distanceTo(ray.origin);
    if (d >= best) return;
    best = d;
    part = kind;
    at.copy(p);
  };
  const { plan } = m;
  const [x, z] = [plan.w / 2 + slack, plan.l / 2 + slack];
  box.min.set(-x, -plan.h / 2 - slack, -z);
  box.max.set(x, topOf(m) + slack, z);
  cast(m.body.matrixWorld, 'coque');
  for (const c of m.carts) {
    box.min.set(-c.plan.w / 2 - slack, -c.plan.h / 2 - slack, -c.plan.l / 2 - slack);
    box.max.copy(box.min).negate();
    cast(c.body.matrixWorld, 'coque');
  }
  const ground = heightAt(m.position.x, m.position.z) + Math.max(0, m.air);
  const wide = plan.handling.girth * (plan.legs.length ? 0.78 : 1) + slack;
  box.min.set(-wide, -0.5, -z);
  box.max.set(wide, trainOf(m), z);
  flat.makeRotationY(m.yaw).setPosition(m.position.x, ground, m.position.z);
  cast(flat, 'train');
  // Une tourelle se vise pour elle-même, même un peu enfoncée dans la tôle.
  for (const { piece, gun, k } of turretsOf(m)) {
    gun.getWorldPosition(p).y += 0.45 * k;
    const r = 0.85 * k + slack;
    if (ray.distanceToPoint(p) > r) continue;
    const d = p.distanceTo(ray.origin) - r * 0.5;
    if (d > best + 2 * k) continue;
    best = d;
    part = piece;
    at.copy(p);
  }
  if (best === Infinity) return null;
  const l = m.body.worldToLocal(q.copy(at));
  return { d: best, at, local: [l.x, l.y, l.z], part };
}

/** Un point de la vraie tôle, du côté d'où vient le coup. `out` : la direction vers l'extérieur. Repère de la caisse. */
export function skinPoint(m: Machine, from: THREE.Vector3, out: THREE.Vector3, normal: THREE.Vector3, near?: V3) {
  const { plan, relief } = m;
  const side = m.body.worldToLocal(q.copy(from));
  const [ax, ay, az] = [side.x / plan.w, side.y / plan.h, side.z / plan.l];
  const face = Math.abs(ax) >= Math.abs(az) ? (ax > 0 ? 'right' : 'left') : az > 0 ? 'front' : 'back';
  const high = ay > Math.max(Math.abs(ax), Math.abs(az)) * 0.9 && Math.random() < 0.6;
  for (let i = 0; i < 8; i++) {
    const roll = (size: number) => (Math.random() - 0.5) * size * 0.86;
    const [x, y, z] = near && !i ? near : near && i < 4 ? [near[0] + roll(plan.u), near[1] + roll(plan.u), near[2] + roll(plan.u)] : [roll(plan.w), roll(plan.h), roll(plan.l)];
    if (high) {
      const h = relief?.height('top', x, z);
      if (h == null) continue;
      normal.set(0, 1, 0);
      return out.set(x, h, z);
    }
    const lengthwise = face === 'left' || face === 'right';
    const h = relief?.height(face, lengthwise ? z : x, y);
    if (h == null || h < (lengthwise ? plan.w : plan.l) * 0.2) continue;
    if (lengthwise) {
      normal.set(face === 'right' ? 1 : -1, 0, 0);
      return out.set(face === 'right' ? h : -h, y, z);
    }
    normal.set(0, 0, face === 'front' ? 1 : -1);
    return out.set(x, y, face === 'front' ? h : -h);
  }
  normal.copy(side).setY(0).normalize();
  return out.set(normal.x * plan.w * 0.5, 0, normal.z * plan.l * 0.5);
}
