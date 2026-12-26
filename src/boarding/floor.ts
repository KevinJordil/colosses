import * as THREE from 'three';
import type { Machine } from '../machine';
import { heightAt, type Obstacle } from '../terrain';
import { Deck } from '../units/deck';
import { TALL } from '../units/kinds';
import type { Spot } from '../units/person';
import { MOVING, Relief, VOID } from '../units/relief';
import type { Berth, Floor } from './events';
import { RIXE } from './tuning';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Où l'on se bat. Un vrai pont de machine est un fouillis de tuyaux et de chaudières : on n'y voit personne.
 * Alors chaque machine rabat son flanc, comme un pont-levis : deux planchers de tôle face à face, un vide entre
 * les deux, trois passerelles par-dessus. Tout est en hauteurs de bonhomme : le combat a la même taille pour tous.
 */
export const FLOOR = { deep: 5.4, gap: 1.75, least: 11.5, most: 15, wall: 3, screen: 0.64 } as const;
/** La cloison arrête bien plus haut qu'elle n'est dessinée : d'un tonneau, en sautant, on s'accrochait à son sommet et on passait derrière. */
const BARRED = 12;

/** Ce que chaque propulsion occupe vraiment au sol, en tours de taille : les pattes posent leurs pieds bien plus loin que la caisse. */
const STANCE = { chenilles: 1.3, roues: 1.08, pattes: 1.52 } as const;
/** De la caisse jusqu'à la charnière du plancher : hors des roues, des chenilles et des pieds. */
export const reachOf = ({ plan }: Machine) => Math.max(plan.w / 2 + 0.9 * plan.u, plan.handling.girth * STANCE[plan.base] + 0.3 * plan.u);

/** Un meuble du plancher, qui arrête le pied et les balles : milieu, largeur, longueur, hauteur. */
export interface Block {
  x: number;
  z: number;
  w: number;
  l: number;
  h: number;
  kind: 'ecran' | 'caisses' | 'vanne' | 'futs';
}
/** Le plancher dans son repère : +x va vers l'ennemi, la charnière est à -x. Le même des deux côtés, tête-bêche. */
export function layout(long: number, deep: number, tall: number) {
  const back = -deep / 2;
  const planks = [-0.34 * long, 0, 0.34 * long];
  const blocks: Block[] = [
    ...[-0.17, 0.17].map((k): Block => ({ x: deep / 2 - 0.75 * tall, z: k * long, w: 0.24 * tall, l: 1.7 * tall, h: FLOOR.screen * tall, kind: 'ecran' })),
    { x: -0.1 * deep, z: 0.05 * long, w: 0.95 * tall, l: 0.95 * tall, h: 0.8 * tall, kind: 'caisses' },
    { x: back + 0.55 * tall, z: 0.12 * long, w: 0.6 * tall, l: 1.1 * tall, h: 0.75 * tall, kind: 'futs' },
    { x: back + 0.75 * tall, z: -0.3 * long, w: 0.62 * tall, l: 0.62 * tall, h: 1.5 * tall, kind: 'vanne' },
  ];
  return { planks, blocks, door: { x: back + 0.8 * tall, z: 0.3 * long }, valve: { x: back + 0.75 * tall, z: -0.3 * long } };
}

/** Les cotes du plancher entre ces deux machines : on les connaît dès qu'elles se cherchent. */
export function span(a: Machine, v: Machine) {
  const tall = ((TALL[a.plan.size] + TALL[v.plan.size]) / 2) * RIXE.scale;
  const long = THREE.MathUtils.clamp(1.1 * Math.min(a.plan.l, v.plan.l), FLOOR.least * tall, FLOOR.most * tall);
  return { long, deep: FLOOR.deep * tall, gap: FLOOR.gap * tall, tall };
}

/** Tout se décide ici, une fois, chez celui qui aborde : où se posent les machines, et le plancher entre elles. */
export function settle(a: Machine, v: Machine, blocks: readonly Obstacle[]): { berths: [Berth, Berth]; floor: Floor } {
  const { long, deep, gap, tall } = span(a, v);
  const { yaw } = v;
  const right = [Math.cos(yaw), -Math.sin(yaw)];
  const side = Math.sign((a.position.x - v.position.x) * right[0] + (a.position.z - v.position.z) * right[1]) || 1;
  // Du vaincu vers l'attaquant.
  const [dx, dz] = [right[0] * side, right[1] * side];
  const [ra, rv] = [reachOf(a), reachOf(v)];
  const across = ra + rv + 2 * deep + gap;
  const mid = rv + deep + gap / 2;
  // Chacune fait la moitié du chemin, puis on décale le tout hors des ruines.
  let [vx, vz] = [(a.position.x + v.position.x - dx * across) / 2, (a.position.z + v.position.z - dz * across) / 2];
  const spread = Math.max(long / 2, deep + gap / 2);
  for (let i = 0; i < 16; i++) {
    let moved = false;
    for (const o of blocks) {
      if (o.r <= 0 || o.fighter) continue;
      for (const [far, r] of [[0, v.plan.handling.girth], [mid, spread], [across, a.plan.handling.girth]]) {
        const [ex, ez] = [vx + dx * far - o.x, vz + dz * far - o.z];
        const d = Math.hypot(ex, ez) || 1;
        const over = o.r + r + 1 - d;
        if (over <= 0) continue;
        vx += (ex / d) * over * 0.7;
        vz += (ez / d) * over * 0.7;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const [cx, cz] = [vx + dx * mid, vz + dz * mid];
  // Au-dessus de la plus haute bosse, et au moins à hauteur de caisse.
  let top = -Infinity;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const [s, t] = [(i / 4) * (deep + gap / 2), (j / 4) * (long / 2)];
    top = Math.max(top, heightAt(cx + dx * s - dz * t, cz + dz * s + dx * t));
  }
  const y = Math.max(top + 1.1 * tall, (heightAt(vx, vz) + heightAt(vx + dx * across, vz + dz * across)) / 2 + 0.36 * Math.min(a.plan.h, v.plan.h));
  // Tête-bêche ou dans le même sens : au plus court.
  const yawA = Math.abs(wrap(a.yaw - yaw)) < Math.PI / 2 ? yaw : wrap(yaw + Math.PI);
  return {
    berths: [[round(vx + dx * across), round(vz + dz * across), round(yawA)], [round(vx), round(vz), round(yaw)]],
    // Le cap du plancher : son +x va de l'abordé vers l'attaquant.
    floor: { at: [round(cx), round(y), round(cz)], yaw: round(Math.atan2(-dz, dx)), long: round(long), deep: round(deep), gap: round(gap), tall: round(tall) },
  };
}

/** Le relevé d'un plancher dessiné à la règle : pas de triangles à lire. */
class Drawn extends Relief {
  constructor(floor: Floor) {
    super(0.1 * floor.tall, { x: floor.deep / 2 + 0.5 * floor.tall, z: floor.long / 2 + 0.3 * floor.tall });
    const { deep, long, tall } = floor;
    const { blocks } = layout(long, deep, tall);
    this.fill((x, z) => {
      if (Math.abs(z) > long / 2 || x > deep / 2 || x < -deep / 2 - 0.4 * tall) return VOID;
      if (x < -deep / 2 + 0.12 * tall) return BARRED * tall;
      for (const b of blocks) if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.l / 2) return b.h;
      return 0;
    });
  }
  override read() {}
  /** On marche sur la tôle, jamais sur la cloison ni sur les meubles : seul un capitaine y grimpe. */
  override bearer(x: number, z: number) {
    return this.point(x, z) > 0.1 ? MOVING : 0;
  }
  override stirred() {
    return false;
  }
}

/** Un des deux planchers : un pont comme les autres, pour tout ce qui marche dessus. `side` 0 : celui de l'attaquant. */
export class Platform {
  readonly body = new THREE.Object3D();
  readonly deck: Deck;
  readonly door: number;
  constructor(readonly floor: Floor, readonly side: 0 | 1) {
    this.move(0, 0);
    this.deck = new Deck({ relief: new Drawn(floor), body: this.body, keep: [], skip: () => [], moving: () => [], still: () => [] }, 0.36 * floor.tall, 1, null);
    const { door } = layout(floor.long, floor.deep, floor.tall);
    this.door = this.deck.nearest(door.x, door.z);
  }
  /** Les deux machines dérivent ensemble : le plancher suit. */
  move(x: number, z: number) {
    const { floor, body } = this;
    // L'attaquant est du côté +x du cap commun, et regarde vers -x.
    const far = (floor.gap / 2 + floor.deep / 2) * (this.side ? -1 : 1);
    body.position.set(floor.at[0] + x + Math.cos(floor.yaw) * far, floor.at[1], floor.at[2] + z - Math.sin(floor.yaw) * far);
    body.rotation.y = floor.yaw + (this.side ? 0 : Math.PI);
    body.updateMatrixWorld(true);
  }
}

/** Les bouts des trois passerelles, et les deux vannes. */
export function fixtures(floor: Floor, by: number, who: number) {
  const { long, deep, tall } = floor;
  const { planks, valve } = layout(long, deep, tall);
  const x = deep / 2 - 0.12 * tall;
  const spot = (host: number, at: { x: number; z: number }): Spot => ({ host, deck: 0, x: at.x, y: 0, z: at.z });
  return {
    planks: planks.map((z) => ({ a: spot(by, { x, z: -z }), b: spot(who, { x, z }) })),
    valves: [spot(by, valve), spot(who, valve)] as [Spot, Spot],
  };
}
