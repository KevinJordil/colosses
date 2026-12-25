import * as THREE from 'three';
import type { Hull } from '../bodies';
import type { Plan } from '../plans';
import { drillRadius, seam } from './kinds';
import type { Rack } from './mounts';

/** Un gros bloc posé sur le pont : il prend le mouvement de ce qui le porte, moitié de soufflet, mâchoire du haut ou fût de foreuse. */
export interface Moored {
  object: THREE.Object3D;
  /** Où il est planté, le long de la caisse au repos. */
  z: number;
  /** Boulonné sur le dos de la foreuse, dans le repère du fût. */
  astride?: boolean;
}

/** Inclinaison du fût au repos : la pointe vers le ciel. */
export const TILT = -0.13;
/** Le fût de la foreuse au repos : son axe, son tourillon, ses deux bouts et son inclinaison. */
export function barrel(plan: Plan) {
  const { l, u, base } = plan.stock!;
  const r = drillRadius(plan.stock!);
  const [back, bow] = [plan.gap ? seam(plan.stock!) + plan.gap / 2 + 0.3 * u : -l * 0.5, plan.l * 0.3];
  const pivot = back + (bow - back) * 0.46;
  // Assez haut pour que ni la culasse ni le collier ne touchent le pont quand elle bascule.
  return { r, y: plan.deck! + r * 1.14 + (base === 'chenilles' ? 0.5 : 0.2) * u, z: pivot, from: back - pivot, to: bow - pivot, tilt: TILT };
}

/** Accroche chaque bloc au morceau qui porte le pont à cet endroit. À appeler tant que rien n'a bougé. */
export function moor(list: readonly Moored[], rack: Rack, { halves, lid }: Hull, head: THREE.Object3D | undefined, { gap = 0, stock }: Plan) {
  const rank = (part: THREE.Object3D | undefined) => Math.max(0, rack.mounts.findIndex((m) => m.part === part));
  for (const { object, z, astride } of list) {
    const front = !halves || z > seam(stock!);
    let on = 0;
    if (astride && head) on = rank(head);
    else if (lid && front && z > lid.position.z + (halves ? gap / 2 : 0)) on = rank(lid);
    else if (halves) on = rank(halves[front ? 0 : 1]);
    rack.at(on).group.add(object);
  }
}
