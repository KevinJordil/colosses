import * as THREE from 'three';
import type { Machine } from './machine';

/** Une masse autour de laquelle tourner. */
interface Foe {
  readonly position: THREE.Vector3;
  readonly name: string;
  /** Sa demi-largeur. */
  readonly girth: number;
}

/** Secondes entre deux corrections de cap. */
const THINK = 0.4;

/**
 * Ce que fait la machine quand son conducteur est monté au poste de tir. Elle ne prend aucune initiative :
 * elle garde son cap en évitant les murs, ou tourne autour de celui qu'on combat. Arrêtée, elle reste arrêtée tant que personne ne se bat.
 * Elle ne fait que choisir une destination ; c'est le pilote ordinaire (pilot.ts) qui conduit et qui contourne.
 */
export class Adrift {
  /** Ce qu'elle fait, à écrire sur la plaque. */
  doing = '';
  private to = new THREE.Vector3();
  private wait = 0;
  private side = 1;
  private foe = '';
  private heading = 0;

  /** Le conducteur lâche le volant. */
  begin(machine: Machine) {
    this.wait = 0;
    this.foe = '';
    this.heading = machine.yaw;
  }

  /** `rolling` : elle roulait quand on l'a lâchée. `reach` : à quelle distance se battre. `rim` : rayon à ne pas dépasser. */
  steer(dt: number, machine: Machine, foe: Foe | null, rolling: boolean, reach: number, rim: number) {
    machine.manual = null;
    machine.boost = false;
    if ((this.wait -= dt) > 0) return;
    this.wait = THINK;
    const { position, plan } = machine;
    const { girth } = plan.handling;
    const { to } = this;
    if (foe) {
      const [dx, dz] = [position.x - foe.position.x, position.z - foe.position.z];
      const a = Math.atan2(dx, dz);
      if (this.foe !== foe.name) {
        this.foe = foe.name;
        // Du côté où elle allait déjà : pas de demi-tour pour commencer.
        this.side = Math.sin(machine.yaw - a) >= 0 ? 1 : -1;
      }
      const ring = Math.max(girth + foe.girth + 9, reach);
      const place = (side: number) => to.set(foe.position.x + Math.sin(a + side * 0.75) * ring, 0, foe.position.z + Math.cos(a + side * 0.75) * ring);
      place(this.side);
      // Le bord du désert, la tempête : on repart dans l'autre sens.
      if (Math.hypot(to.x, to.z) > rim && Math.hypot(place(-this.side).x, to.z) < rim) this.side = -this.side;
      else place(this.side);
      machine.destination = to;
      this.doing = `Ta machine tourne toute seule autour de ${foe.name}`;
      return;
    }
    this.foe = '';
    if (!rolling) {
      machine.destination = null;
      this.doing = 'Ta machine attend, à l’arrêt';
      return;
    }
    // Tout droit, sauf au bord : là, elle rentre.
    const far = 60 + girth * 3;
    to.set(position.x + Math.sin(this.heading) * far, 0, position.z + Math.cos(this.heading) * far);
    if (Math.hypot(to.x, to.z) > rim) {
      this.heading = Math.atan2(-position.x, -position.z);
      to.set(position.x + Math.sin(this.heading) * far, 0, position.z + Math.cos(this.heading) * far);
    }
    machine.destination = to;
    this.doing = 'Ta machine garde son cap toute seule';
  }
}
