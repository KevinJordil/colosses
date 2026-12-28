import * as THREE from 'three';
import { splash, wetAt } from './mirror';
import { calm, shaking } from './chase';
import type { Machine } from './machine';
import type { Part, Stage } from './stage';
import { heightAt } from './terrain';

/**
 * Ce que la vitesse fait voir : les cheminées qui crachent, le sable arraché en longue traîne, l'image qui s'ouvre.
 * Pour toutes les machines proches, pas seulement la mienne : une grosse lancée se voit arriver.
 */

/** Ouverture de l'image en plus, par taille, en degrés : une grosse se filme de plus près, avec un angle plus large. */
const OPEN = [0, 5, 10];
/** Et de combien elle descend, en radians : vu de plus bas, le sol passe plus vite et la masse grandit. */
const LOW = [0, 0.04, 0.09];
/** Au-delà, on ne dessine plus ni jet ni traîne. */
const FAR = 420;

const jitter = (n: number) => (Math.random() - 0.5) * n;

export class Rush implements Part {
  /** Degrés à ajouter à l'image, et recul en plus : la caméra les lit. */
  wide = 0;
  back = 1;
  /** Ce que la caméra descend vers le sol. */
  low = 0;
  private due = new WeakMap<Machine, { jet: number; dust: number }>();
  private full = false;
  private grown = 0;
  private at = new THREE.Vector3();

  constructor(private stage: Stage) {}

  begin() {
    this.full = false;
    this.grown = OPEN[this.stage.arena.me.machine.plan.size - 1];
    this.wide = this.grown;
    this.back = 1;
    this.low = LOW[this.stage.arena.me.machine.plan.size - 1];
  }

  update(dt: number) {
    const { arena, camera } = this.stage;
    const { me } = arena;
    const mine = me.machine;
    const pace = Math.min(1.5, Math.abs(mine.speed) / mine.plan.handling.speed);
    const push = me.alive ? mine.steam * Math.min(1, pace) : 0;
    this.grown += (OPEN[mine.plan.size - 1] - this.grown) * (1 - Math.exp(-1.6 * dt));
    this.wide = this.grown + (calm() ? 0 : push * 9);
    this.back = 1 + 0.03 * push;
    this.low += (LOW[mine.plan.size - 1] + 0.04 * push - this.low) * (1 - Math.exp(-1.6 * dt));
    // Un grondement dans l'image, à peine : la masse qui roule.
    if (push > 0.3 && !mine.air) this.stage.shake((0.012 + 0.016 * mine.plan.size) * push * shaking.power);
    if (mine.steam >= 0.98 && !this.full) {
      this.full = true;
      this.whoosh(mine);
    } else if (mine.steam < 0.6) this.full = false;

    for (const f of arena.fighters) {
      if (!f.alive || f.machine.busy) continue;
      const far = f.machine.position.distanceTo(camera.position);
      if (far < FAR) this.blow(dt, f.machine, far > 180 ? 0.45 : 1);
    }
  }

  private vent = 0;

  /** `share` : de loin, moins de bouffées, mais plus grosses. */
  private blow(dt: number, m: Machine, share: number) {
    let due = this.due.get(m);
    if (!due) this.due.set(m, (due = { jet: 0, dust: 0 }));
    const { particles } = this.stage;
    const { u, size, handling } = m.plan;
    const { at } = this;
    const vents = m.exhausts;
    const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
    // Les cheminées ronflent : du noir qui monte droit, de la vapeur blanche, et des flammes à fond.
    if (m.steam > 0.12 && vents.length && !m.buried) {
      const jets = (4 + 26 * m.steam) * (1 + 0.5 * Math.min(1, Math.abs(m.speed) / 14)) * share;
      due.jet += dt * jets;
      while (due.jet > 1) {
        due.jet--;
        vents[++this.vent % vents.length].getWorldPosition(at);
        const k = (0.3 * u ** 0.8 * (0.6 + 0.6 * m.steam)) / Math.sqrt(share);
        const up = (5 + 9 * m.steam) * (0.7 + 0.3 * u ** 0.5);
        const white = Math.random() < 0.45;
        particles.plume(at, m.yaw, m.speed, due.jet / jets, up, { color: white ? '#cdbfa9' : '#1f1814', size: k, grow: (white ? 5 : 7) * k, opacity: (white ? 0.3 : 0.5) * (0.5 + 0.5 * m.steam), life: white ? 1.1 : 2.6 });
        // Une langue de feu : quatre bouffées de plus en plus fines, l'une au-dessus de l'autre.
        if (m.steam > 0.75 && Math.random() < 0.6) for (let i = 0; i < 4; i++) {
          at.y += 0.42 * k;
          particles.emit(at, [sin * m.speed * 0.8, up * (1 + i * 0.25), cos * m.speed * 0.8], { color: i < 2 ? '#ff8a2a' : '#ff5a14', power: 1.5, size: k * (0.62 - i * 0.12), grow: 0.3 * k, heat: 1, life: 0.1 + Math.random() * 0.1 });
        }
      }
    }
    // La traîne de sable : elle part de la queue, remorques comprises, et reste derrière en long ruban.
    const pace = Math.abs(m.speed) / handling.speed;
    if (pace > 0.55 && Math.abs(m.air) < 0.5) {
      due.dust += dt * (pace - 0.45) * (16 + 44 * m.steam) * share;
      while (due.dust > 1) {
        due.dust--;
        const side = Math.random() < 0.5 ? -1 : 1;
        const back = m.plan.l * 0.5 - m.longest * (0.8 + Math.random() * 0.3);
        const wide = handling.girth * (0.6 + Math.random() * 0.45) * side;
        at.set(m.position.x + sin * back + cos * wide, 0, m.position.z + cos * back - sin * wide);
        at.y = heightAt(at.x, at.z) + 0.3 * u;
        const k = (0.45 + 0.34 * u) * (0.7 + 0.6 * m.steam) / Math.sqrt(share);
        if (wetAt(at.x, at.z)) {
          splash(particles, at, m.yaw, m.speed, 1.6 * k, 1.2);
          continue;
        }
        particles.emit(at, [sin * m.speed * 0.3 + cos * side * (1.5 + u) + jitter(1.5), 1 + Math.random() * (1 + 1.2 * size * (0.4 + m.steam)), cos * m.speed * 0.3 - sin * side * (1.5 + u) + jitter(1.5)], { color: Math.random() < 0.5 ? '#a0744a' : '#8a6340', size: k, grow: 4.6 * k, opacity: 0.28 + 0.16 * m.steam, life: 1.4 + Math.random() * 1.6 + 1.4 * m.steam });
      }
    }
  }

  /** Pleine pression : toutes les soupapes lâchent d'un coup. */
  private whoosh(m: Machine) {
    const { particles } = this.stage;
    const { u } = m.plan;
    for (const vent of m.exhausts) for (let i = 0; i < 5; i++) {
      vent.getWorldPosition(this.at);
      particles.emit(this.at, [jitter(7), 6 + Math.random() * 8, jitter(7)], { color: '#d8ccb6', size: 0.4 * u ** 0.8, grow: 3.4 * u ** 0.8, opacity: 0.4, life: 0.9 + Math.random() * 0.5 });
    }
  }
}
