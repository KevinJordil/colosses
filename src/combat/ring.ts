import * as THREE from 'three';
import { glass } from '../say';
import { CHARGE } from './charge';
import type { Combat } from './combat';
import './ring.css';

/**
 * Le seul viseur du corps à corps. Pendant que je chauffe, il se remplit sur ma cible ; pendant un élan, un cercle se referme :
 * quand il touche l'anneau, on clique. Cuivre quand c'est moi qui fonce, rouge quand on me fonce dessus.
 */
export class Ring {
  private root = document.createElement('div');
  private closing = document.createElement('i');
  private p = new THREE.Vector3();
  /** L'éclat d'un clic réussi, en secondes. */
  private flash = 0;

  constructor(private combat: Combat) {
    this.root.id = 'ring';
    this.root.hidden = true;
    this.root.append(document.createElement('b'), this.closing);
    document.querySelector('#labels')!.append(this.root);
  }

  begin() {
    this.root.hidden = true;
    this.flash = 0;
  }

  update(dt: number) {
    const { root, combat, closing } = this;
    const { charge, stage } = combat;
    const { me } = stage.arena;
    this.flash = Math.max(0, this.flash - dt);
    const mine = charge.rushing(me);
    const his = mine?.who ? null : charge.incoming(me);
    const rush = mine?.who ? mine : (his?.rush ?? null);
    const foe = mine?.who ?? his?.by ?? (charge.heating(me) ? charge.target(me, charge.gaze()) : null);
    if (!me.alive || !foe) {
      if (!this.flash) root.hidden = true;
      return;
    }
    const at = rush ? charge.meeting(me, foe, this.p) : this.p.copy(foe.machine.body.position);
    at.project(stage.camera);
    // Hors de l'image, le cercle reste au bord : on doit toujours pouvoir parer.
    const back = at.z > 1;
    const x = THREE.MathUtils.clamp(back ? -at.x : at.x, -0.8, 0.8);
    const y = THREE.MathUtils.clamp(back ? -0.6 : at.y, -0.6, 0.6);
    root.hidden = false;
    root.style.transform = `translate(${((x * 0.5 + 0.5) * glass.w).toFixed(0)}px, ${((0.5 - y * 0.5) * glass.h).toFixed(0)}px) translate(-50%, -50%)`;
    root.classList.toggle('his', !!his);
    root.classList.toggle('rush', !!rush);
    const heat = charge.heat(me);
    root.classList.toggle('full', !rush && heat >= 1);
    root.style.setProperty('--heat', (rush ? 1 : heat).toFixed(3));
    closing.hidden = !rush;
    if (!rush) return;
    const left = Math.max(0, rush.time - rush.t);
    closing.style.scale = (1 + left * 3.4).toFixed(3);
    const click = mine?.who ? rush.click : rush.ward;
    root.classList.toggle('now', click === null && left <= CHARGE.early);
    root.classList.toggle('good', click !== null && click <= CHARGE.early);
    root.classList.toggle('bad', click !== null && click > CHARGE.early);
    if (click !== null) this.flash = 0.15;
  }
}
