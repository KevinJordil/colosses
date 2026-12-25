import * as THREE from 'three';
import type { Fighter } from '../arena';
import { calm } from '../settings';
import type { Combat } from './combat';
import { BLOWS, type Entry, type Sort } from './ledger';
import { hidden } from './body';

interface Lane {
  box: HTMLElement;
  sum: number;
  /** Secondes sans rien de neuf. */
  quiet: number;
  foe: Fighter;
  sort: Sort;
}

/** Où va chaque sorte de coup, autour de la machine touchée : en largeurs de machine à l'écran, puis en pixels. */
const SPOT: Record<Sort, [number, number]> = { tir: [-1, -8], salve: [0, -46], choc: [1, -8], feu: [-1, 34], equipage: [1, 34] };
/** Tant que ça tape, le chiffre grimpe ; après ce silence, il s'envole. */
const QUIET = 1.1;
/** Dégâts d'une salve à partir desquels le chiffre pèse. */
const HEAVY = 0.1;

/**
 * Ce que je fais aux autres, écrit sur eux. Un chiffre par sorte de coup, toujours à la même place, qui s'additionne le temps d'une rafale.
 */
export class Hits {
  private lanes = new Map<string, Lane>();
  private p = new THREE.Vector3();
  private room = document.querySelector<HTMLElement>('#labels')!;

  constructor(private combat: Combat) {}

  begin() {
    for (const l of this.lanes.values()) l.box.remove();
    this.lanes.clear();
  }

  /** Un de mes coups vient d'arriver sur `foe`. */
  hit(foe: Fighter, { blow, amount, back }: Entry) {
    const { sort, one } = BLOWS[blow];
    const key = `${foe.id}${sort}`;
    let lane = this.lanes.get(key);
    if (!lane) this.lanes.set(key, (lane = this.open(foe, sort)));
    lane.sum += amount;
    lane.quiet = 0;
    const { box } = lane;
    const total = `−${Math.max(1, Math.round(lane.sum))}`;
    if (box.children[0].textContent !== total) box.children[0].textContent = total;
    // Les tourelles tirent tout le temps : leur chiffre se passe d'étiquette, sauf quand il y a quelque chose à apprendre.
    const said = back ? (sort === 'tir' ? 'dans le dos' : `${one}, dans le dos`) : blow === 'balles' ? '' : one;
    if (box.children[1].textContent !== said) box.children[1].textContent = said;
    box.classList.toggle('back', back);
    box.classList.toggle('heavy', lane.sum > foe.sturdy * HEAVY);
    if (sort !== 'tir' && sort !== 'feu' && !calm()) box.firstElementChild!.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 160, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
  }

  /** Ma salve est tombée dans le sable : on le dit aussi. */
  miss(foe: Fighter) {
    const key = `${foe.id}salve`;
    if (this.lanes.has(key)) return;
    const lane = this.open(foe, 'salve');
    this.lanes.set(key, lane);
    lane.box.classList.add('miss');
    lane.box.children[1].textContent = 'salve à côté';
  }

  private open(foe: Fighter, sort: Sort): Lane {
    const box = document.createElement('div');
    box.className = `dealt ${sort}`;
    box.append(document.createElement('b'), document.createElement('span'));
    box.hidden = true;
    this.room.append(box);
    return { box, sum: 0, quiet: 0, foe, sort };
  }

  update(dt: number) {
    const { camera } = this.combat.stage;
    for (const [key, lane] of this.lanes) {
      const { box, foe, sort } = lane;
      if ((lane.quiet += dt) > QUIET) {
        this.lanes.delete(key);
        box.classList.add('gone');
        setTimeout(() => box.remove(), calm() ? 0 : 500);
        continue;
      }
      const { body, plan } = foe.machine;
      const p = this.p.copy(body.position);
      const far = Math.max(1, p.distanceTo(camera.position));
      p.project(camera);
      // Sous le sable ou hors de l'écran, rien à écrire.
      box.hidden = p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || (foe.alive && hidden(foe));
      if (box.hidden) continue;
      const wide = THREE.MathUtils.clamp((plan.l * 0.42 * innerHeight) / (2 * far * Math.tan((camera.fov * Math.PI) / 360)), 46, 190) + 34;
      const [side, down] = SPOT[sort];
      box.style.transform = `translate(${((p.x * 0.5 + 0.5) * innerWidth + side * wide).toFixed(0)}px, ${((0.5 - p.y * 0.5) * innerHeight + down).toFixed(0)}px) translate(-50%, -50%)`;
    }
  }
}
