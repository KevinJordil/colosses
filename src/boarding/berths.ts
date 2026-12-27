import * as THREE from 'three';
import type { Machine } from '../machine';
import type { Obstacle } from '../terrain';
import type { Berth } from './events';
import { ROLL, RIXE } from './tuning';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const round = (n: number) => Math.round(n * 1000) / 1000;
/** Ce que chaque propulsion occupe vraiment au sol, en tours de taille : les pattes posent leurs pieds bien plus loin que la caisse. */
const STANCE = { chenilles: 1.3, roues: 1.08, pattes: 1.52 } as const;
/** De la caisse jusqu'au bord de la place : hors des roues, des chenilles et des pieds. */
const reachOf = ({ plan }: Machine) => Math.max(plan.w / 2 + 0.9 * plan.u, plan.handling.girth * STANCE[plan.base] + 0.3 * plan.u);

/** Tout se décide ici, une fois, chez celui qui aborde : où se posent les deux machines, flanc contre flanc, avec la place entre elles. */
export function settle(a: Machine, v: Machine, blocks: readonly Obstacle[]): [Berth, Berth] {
  const { yaw } = v;
  const right = [Math.cos(yaw), -Math.sin(yaw)];
  const side = Math.sign((a.position.x - v.position.x) * right[0] + (a.position.z - v.position.z) * right[1]) || 1;
  // Du vaincu vers l'attaquant.
  const [dx, dz] = [right[0] * side, right[1] * side];
  const across = reachOf(a) + reachOf(v) + RIXE.gap;
  // Chacune fait la moitié du chemin, puis on décale le tout hors des ruines.
  let [vx, vz] = [(a.position.x + v.position.x - dx * across) / 2, (a.position.z + v.position.z - dz * across) / 2];
  for (let i = 0; i < 16; i++) {
    let moved = false;
    for (const o of blocks) {
      if (o.r <= 0 || o.fighter) continue;
      for (const [far, r] of [[0, v.plan.handling.girth], [across / 2, RIXE.gap / 2], [across, a.plan.handling.girth]]) {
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
  // Tête-bêche ou dans le même sens : au plus court.
  const yawA = Math.abs(wrap(a.yaw - yaw)) < Math.PI / 2 ? yaw : wrap(yaw + Math.PI);
  return [[round(vx + dx * across), round(vz + dz * across), round(yawA)], [round(vx), round(vz), round(yaw)]];
}

/** Pas de calcul du trajet, en secondes : le même sur chaque ordinateur. */
const TICK = 0.5;
/**
 * Amarrées, elles roulent ensemble vers le centre : le désert se referme, et personne ne doit finir du mauvais côté du mur.
 * Rend le milieu du couple et de combien il a tourné, à chaque demi-seconde. `until` : elles s'arrêtent là, quelque chose barre la route.
 */
export class Route {
  private path: [number, number, number][] = [];
  constructor(private from: [Berth, Berth], private until = Infinity) {
    const [a, v] = from;
    let [x, z, yaw] = [(a[0] + v[0]) / 2, (a[1] + v[1]) / 2, v[2]];
    // En marche arrière si le centre est derrière : un demi-tour à deux prendrait tout l'abordage.
    const way = Math.sin(yaw) * -x + Math.cos(yaw) * -z < 0 ? -1 : 1;
    for (let t = 0; t <= RIXE.most + 20; t += TICK) {
      this.path.push([x, z, yaw - v[2]]);
      if (Math.hypot(x, z) < ROLL.near) continue;
      const pace = ROLL.pace * Math.min(1, t / 3);
      yaw += THREE.MathUtils.clamp(wrap(Math.atan2(-x * way, -z * way) - yaw), -ROLL.turn, ROLL.turn) * TICK * Math.min(1, t / 3);
      x += Math.sin(yaw) * way * pace * TICK;
      z += Math.cos(yaw) * way * pace * TICK;
    }
  }
  /** Où en est la machine `i`, `t` secondes après l'amarrage. */
  at(i: number, t: number, out: { x: number; z: number; yaw: number; speed: number }) {
    const { path, from } = this, k = Math.min(Math.max(0, Math.min(t, this.until)) / TICK, path.length - 1.001), n = Math.floor(k), s = k - n;
    const [p, q] = [path[n], path[n + 1]], [x, z, turn] = [0, 1, 2].map((j) => p[j] + (q[j] - p[j]) * s);
    const [ox, oz] = [from[i][0] - path[0][0], from[i][1] - path[0][1]], [c, d] = [Math.cos(turn), Math.sin(turn)];
    out.x = x + ox * c + oz * d;
    out.z = z - ox * d + oz * c;
    out.yaw = wrap(from[i][2] + turn);
    out.speed = t < this.until ? ((q[0] - p[0]) * Math.sin(out.yaw) + (q[1] - p[1]) * Math.cos(out.yaw)) / TICK : 0;
    return out;
  }
  /** Jusqu'à quand la route est libre, en secondes. */
  static clear(from: [Berth, Berth], machines: [Machine, Machine], blocks: readonly Obstacle[]) {
    const route = new Route(from), spot = { x: 0, z: 0, yaw: 0, speed: 0 };
    const over = (t: number) => {
      let worst = 0;
      for (const i of [0, 1]) {
        route.at(i, t, spot);
        for (const o of blocks) if (o.r > 0 && !o.fighter) worst = Math.max(worst, o.r + machines[i].plan.handling.girth - Math.hypot(spot.x - o.x, spot.z - o.z));
      }
      return worst;
    };
    const start = over(0) + 0.5;
    for (let t = 1; t <= RIXE.most + 20; t++) if (over(t) > start) return t - 1;
    return Math.floor(RIXE.most + 20);
  }
}
