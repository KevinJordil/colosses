import * as THREE from 'three';
import type { Fighter } from '../arena';
import { places } from '../places';
import type { Stage } from '../stage';

/** Le nom des autres au-dessus de leur machine, dans leur couleur, avec la distance. */
export class Names {
  private tags = new Map<number, { box: HTMLElement; name: HTMLElement; far: HTMLElement }>();
  private p = new THREE.Vector3();

  /** `named` : ceux dont le nom est déjà à l'écran, avec leur coque. */
  constructor(private stage: Stage, private named: (f: Fighter) => boolean) {}

  private tag(id: number) {
    let tag = this.tags.get(id);
    if (!tag) {
      const box = document.createElement('div');
      box.className = 'label mate';
      const [name, far] = [document.createElement('b'), document.createElement('span')];
      box.append(name, far);
      document.querySelector('#labels')!.append(box);
      this.tags.set(id, (tag = { box, name, far }));
    }
    return tag;
  }

  private seen(f: Fighter, me: Fighter) {
    if (f === me || !f.alive || f.machine.buried || this.named(f)) return -1;
    const d = f.machine.position.distanceTo(me.machine.position);
    // La tempête cache tout le monde, sauf ceux qu'on touche presque.
    return d < 700 - 580 * this.stage.storm ? d : -1;
  }

  /** À chaque image, une fois la caméra placée. */
  show(width: number, height: number) {
    const { arena, camera, choosing } = this.stage;
    for (const [id, { box }] of this.tags) if (!arena.fighter(id)) places.hide(`mate:${id}`, box);
    for (const f of arena.fighters) {
      if (f === arena.me && !this.tags.has(f.id)) continue;
      const { box, name, far } = this.tag(f.id);
      const d = choosing ? -1 : this.seen(f, arena.me);
      const { body, plan } = f.machine;
      const p = this.p.copy(body.position).setY(body.position.y + plan.h * 0.75 + 2 * plan.u).project(camera);
      if (d < 0 || p.z > 1 || Math.abs(p.x) > 1.02 || Math.abs(p.y) > 1.1) {
        places.hide(`mate:${f.id}`, box);
        continue;
      }
      box.style.setProperty('--family', f.color);
      box.classList.toggle('away', f.away);
      if (name.textContent !== f.name) name.textContent = f.name;
      const said = f.away ? 'connexion perdue' : `${Math.round(d / 10) * 10} m`;
      if (far.textContent !== said) far.textContent = said;
      places.set(`mate:${f.id}`, box, (p.x * 0.5 + 0.5) * width, (0.5 - p.y * 0.5) * height - 14, 2);
    }
  }
}
