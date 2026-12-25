import * as THREE from 'three';
import type { Fighter } from '../arena';
import { WIND } from '../materials';
import { Pack } from '../robots';
import { means } from './means';
import type { Stage } from '../stage';
import { heightAt } from '../terrain';

/**
 * Ce que la machine d'un robot fait sans qu'on lui demande : ses petites forteresses, ses tourelles sur la ferraille, et les petites épaves au passage.
 * Main fait la même chose pour la mienne, avec des chiffres à l'écran en plus. Les effets des transformations
 * sont dans main aussi, pour toutes les machines : les refaire ici les ferait compter deux fois.
 */
export class Chores {
  private fetched = 0;
  private reload = 0;
  private glance = Math.random() * 0.25;
  private nursed = 0;
  private spot = new THREE.Vector3();

  constructor(private f: Fighter, private stage: Stage) {
    const { machine: m } = f;
    m.pack.onSnatch = (p) => {
      this.fetched += stage.ore.crush(p.x, p.z, 0.6).length;
    };
    m.pack.onFetch = () => {
      if (this.fetched < 1) return;
      this.fetched--;
      m.evolution.gain(m.plan.size * 2.5);
    };
  }

  private get near() {
    return this.stage.camera.position.distanceTo(this.f.machine.position) < 220;
  }

  update(dt: number) {
    const { f, stage } = this;
    const { machine: m, feeding } = f;
    const { evolution, plan } = m;
    if (m.busy) return;
    // Ce qui est plus petit que lui s'avale tout seul en passant.
    if ((this.glance += dt) > 0.25) {
      this.glance = 0;
      for (const s of stage.sites.list) if (s.state === 'free' && s.size < evolution.size && feeding.launch(m, s) === 'busy') break;
    }
    this.nurse(dt);
    if ((this.reload -= dt) > 0) return;
    const { stats } = evolution;
    // Une machine ennemie passe avant la ferraille.
    if (means.fighting(f)) return;
    const range = (13 + 7 * plan.u) * stats.fireRange;
    this.spot.set(m.position.x + Math.sin(m.yaw) * range * 0.55, 0, m.position.z + Math.cos(m.yaw) * range * 0.55);
    const prey = stats.guns > 0 ? stage.ore.nearestShard(this.spot, range * 0.7) : null;
    if (!prey) {
      this.reload = 0.3;
      return;
    }
    this.reload = 1.5 / (stats.guns * stats.fireRate);
    for (const p of stage.ore.crush(prey.x, prey.z, 0.6)) {
      if (this.near) stage.particles.spark(p.setY(p.y + 0.5), 8, '#ffb35c', 8);
      evolution.gain(plan.size * 0.8);
    }
  }

  /** Les petites forteresses grattent leur bande. */
  private nurse(dt: number) {
    const { machine: m } = this.f;
    const { ore, terrain, particles } = this.stage;
    const { pack, plan, evolution } = m;
    if (!pack.pups.length) return;
    const [k, half] = [Pack.scale(plan.u), Pack.swath(plan.u)];
    const long = 1.4 * k;
    this.nursed += dt * 5;
    const mark = this.nursed > 1;
    if (mark) this.nursed = 0;
    for (const p of pack.pups) {
      if (p.speed < 0.5) continue;
      const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
      const [x, z] = [p.position.x + sin * long, p.position.z + cos * long];
      let metal = ore.crush(x, z, half + 0.5).length * 0.5;
      for (const side of plan.size > 1 ? [-0.5, 0.5] : [0]) metal += ore.dig(x + cos * side * half * 2, z - sin * side * half * 2, p.speed * dt, evolution.stats.deep).metal;
      if (metal > 0) evolution.gain(metal * evolution.stats.sift);
      if (mark) terrain.furrow(this.spot.set(x - sin, 0, z - cos), p.yaw, half * 0.9, p.speed * 0.15 + 0.6);
      if (this.near && Math.random() < dt * 5) particles.emit(this.spot.set(p.position.x, heightAt(p.position.x, p.position.z) + 2.8 * k, p.position.z), [WIND.x * 2, 2.2, WIND.y * 2], { color: '#2a211b', size: 0.18 * k, grow: 0.9 * k, opacity: 0.45, life: 1.6 });
    }
  }
}
