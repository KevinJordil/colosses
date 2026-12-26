import { glass, say } from '../say';
import * as THREE from 'three';
import type { Fighter } from '../arena';
import { calm } from '../settings';
import type { Combat } from './combat';
import { percent } from './foresee';
import { places } from '../places';
import { BLOWS, type Entry, type Sort } from './ledger';
import { hidden } from './body';

interface Lane {
  box: HTMLElement;
  sum: number;
  /** Secondes sans rien de neuf. */
  quiet: number;
  foe: Fighter;
  sort: Sort | 'mot';
}

/** Où va chaque sorte de coup, autour de la machine touchée : en largeurs de machine à l'écran, puis en pixels. */
const SPOT: Record<Lane['sort'], [number, number]> = { mot: [0, -88], tir: [-1, -8], salve: [0, -46], choc: [1, -8], feu: [-1, 34], equipage: [1, 34] };
/** Tant que ça tape, le chiffre grimpe ; après ce silence, il s'envole. */
const QUIET = 1.1;
/** Part de vie à partir de laquelle un chiffre ne peut plus grandir : un quart, c'est énorme. */
const HEAVY = 0.25;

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
    // Un chiffre ne dit rien si on ne sait pas de quoi : c'est la part de SA vie, et plus elle est grosse, plus il est grand et chaud.
    const share = lane.sum / foe.sturdy;
    const total = share < 0.005 ? '' : `−${percent(share)}`;
    say(box.children[0], total);
    // Les tourelles tirent tout le temps : leur chiffre se passe d'étiquette, sauf quand il y a quelque chose à apprendre.
    const said = back ? (sort === 'tir' ? 'dans le dos' : `${one}, dans le dos`) : blow === 'balles' ? (total ? '' : 'égratignure') : one;
    say(box.children[1], said);
    box.classList.toggle('back', back);
    box.classList.toggle('scratch', !total);
    const heat = Math.min(1, Math.sqrt(share / HEAVY));
    box.style.setProperty('--heat', heat.toFixed(2));
    if (sort !== 'tir' && sort !== 'feu' && !calm()) box.firstElementChild!.animate([{ scale: 1.5 }, { scale: 1 }], { duration: 160, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
  }

  /** Un mot en grand sur lui : paré, coupé, garde brisée. `good` : c'est bon pour moi. */
  shout(foe: Fighter, word: string, good: boolean) {
    const key = `${foe.id}mot`;
    this.lanes.get(key)?.box.remove();
    const lane = this.open(foe, 'mot');
    this.lanes.set(key, lane);
    lane.box.classList.add(good ? 'good' : 'bad');
    lane.box.children[0].textContent = word;
    if (!calm()) lane.box.firstElementChild!.animate([{ scale: 1.7 }, { scale: 1 }], { duration: 170, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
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

  private open(foe: Fighter, sort: Lane['sort']): Lane {
    const box = document.createElement('div');
    box.className = `dealt ${sort}`;
    box.append(document.createElement('b'), document.createElement('span'));
    box.hidden = true;
    this.room.append(box);
    return { box, sum: 0, quiet: 0, foe, sort };
  }

  update(dt: number) {
    const { camera } = this.combat.stage;
    const taken: { x: number; y: number; w: number; h: number }[] = [];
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
      const wide = THREE.MathUtils.clamp((plan.l * 0.42 * glass.h) / (2 * far * Math.tan((camera.fov * Math.PI) / 360)), 46, 190) + 34;
      const [side, down] = SPOT[sort];
      const x = (p.x * 0.5 + 0.5) * glass.w + side * wide;
      // Jamais sur sa fiche : c'est là qu'on lit sa vie.
      const { w, h } = places.size(box);
      let y = places.below(`foe:${foe.id}`, x, (0.5 - p.y * 0.5) * glass.h + down, w, h);
      // De loin, la machine est petite et les chiffres se touchent : le suivant descend d'un rang.
      for (const o of taken) if (Math.abs(o.x - x) < (o.w + w) / 2 + 4 && Math.abs(o.y - y) < (o.h + h) / 2 + 2) y = o.y + (o.h + h) / 2 + 2;
      taken.push({ x, y, w, h });
      box.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -50%)`;
    }
  }
}
