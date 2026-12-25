import * as THREE from 'three';
import type { Fighter } from './arena';
import type { Ore } from './ore';
import type { Terrain } from './terrain';

const spot = new THREE.Vector3();

/**
 * Gratter le sable, pour toutes les machines sauf la mienne (la mienne a ses étincelles et ses chiffres, dans main).
 * Une copie vide le sable au même endroit que l'original, mais ne gagne rien : c'est son propriétaire qui compte.
 */
export class Graze {
  private furrowed = new WeakMap<Fighter, number>();

  update(dt: number, f: Fighter, ore: Ore, terrain: Terrain) {
    const { machine } = f;
    const { sifter, plan, yaw, speed, evolution } = machine;
    if (!f.alive || machine.busy || machine.air > 0.5 || speed <= 0) return;
    const { stats } = evolution;
    const ds = speed * dt;
    const n = Math.max(2, Math.ceil(sifter.width / 2));
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    ore.mimed = !f.local;
    let metal = 0;
    let family: ReturnType<Ore['dig']>['family'] = null;
    for (let i = 0; i < n; i++) {
      const side = ((i + 0.5) / n - 0.5) * sifter.width;
      const found = ore.dig(sifter.contact.x + cos * side, sifter.contact.z - sin * side, ds, stats.deep);
      metal += found.metal;
      family ??= found.family;
    }
    metal += ore.crush(sifter.contact.x, sifter.contact.z, sifter.width * 0.5 * (1 + stats.vacuum)).length * 0.25;
    ore.mimed = false;
    const length = 1.5 + plan.size * 0.5;
    const furrowed = (this.furrowed.get(f) ?? 0) + ds;
    this.furrowed.set(f, furrowed > length ? 0 : furrowed);
    if (furrowed > length) terrain.furrow(spot.set(sifter.contact.x, 0, sifter.contact.z), yaw, sifter.width / 2, length * 0.625);
    if (!f.local) return;
    const rate = Math.min(1, metal / (ds * sifter.width * 0.065));
    machine.bounty += (rate - machine.bounty) * Math.min(1, dt * 4);
    const got = metal * stats.sift;
    if (got > 0) evolution.gain(got, family && machine.bounty > 0.15 ? family : undefined, got / (14 * plan.size));
  }
}
