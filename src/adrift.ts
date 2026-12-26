import * as THREE from 'three';
import type { Machine } from './machine';

/** Secondes entre deux corrections de cap. */
const THINK = 0.4;

/**
 * Ce que fait la machine quand son conducteur est monté au poste de tir : exactement ce qu'elle faisait.
 * Elle avançait, elle avance ; elle reculait, elle recule ; elle allait quelque part, elle y va ; arrêtée, elle attend.
 * Elle ne prend qu'une liberté : contourner les murs et ne pas sortir du désert.
 */
export class Adrift {
  /** Ce qu'elle fait, à écrire sur la plaque. */
  doing = '';
  /** Le point qu'elle vise pour garder son cap : ce n'est pas un ordre du joueur. */
  readonly to = new THREE.Vector3();
  private wait = 0;
  private heading = 0;

  /** Le conducteur lâche le volant. */
  begin(machine: Machine) {
    this.wait = 0;
    this.heading = machine.yaw;
  }

  /** `gait` : 1 elle avançait, -1 elle reculait, 0 elle était arrêtée. `bound` : le joueur lui a donné un but. `rim` : rayon à ne pas dépasser. */
  steer(dt: number, machine: Machine, gait: number, bound: boolean, rim: number) {
    machine.manual = null;
    machine.boost = false;
    if (bound) {
      // Le but atteint, elle s'arrête ; d'ici là, son cap est celui de la route.
      this.heading = machine.yaw;
      this.doing = 'Ta machine continue sa route toute seule';
      return;
    }
    const { position, plan } = machine;
    if (gait < 0) {
      machine.destination = null;
      // Contre le bord, reculer ne mène nulle part.
      const out = Math.hypot(position.x, position.z) > rim && Math.sin(machine.yaw) * position.x + Math.cos(machine.yaw) * position.z < 0;
      if (!out) machine.manual = { go: -1, turn: 0 };
      this.doing = out ? 'Ta machine est au bord : elle attend' : 'Ta machine continue de reculer toute seule';
      return;
    }
    if (!gait) {
      machine.destination = null;
      this.doing = 'Ta machine attend, à l’arrêt';
      return;
    }
    this.doing = 'Ta machine continue d’avancer toute seule';
    if ((this.wait -= dt) > 0 && machine.destination) return;
    this.wait = THINK;
    // Tout droit, sauf au bord : là, elle rentre.
    const far = 60 + plan.handling.girth * 3;
    const { to } = this;
    to.set(position.x + Math.sin(this.heading) * far, 0, position.z + Math.cos(this.heading) * far);
    if (Math.hypot(to.x, to.z) > rim) {
      this.heading = Math.atan2(-position.x, -position.z);
      to.set(position.x + Math.sin(this.heading) * far, 0, position.z + Math.cos(this.heading) * far);
    }
    machine.destination = to;
  }
}
