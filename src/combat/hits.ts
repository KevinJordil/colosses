import { glass, say } from '../say';
import * as THREE from 'three';
import type { Fighter, Happenings } from '../arena';
import { calm } from '../settings';
import type { Combat } from './combat';
import { percent } from './foresee';
import { places } from '../places';
import { BLOWS } from './ledger';
import { hidden } from './body';

interface Lane {
  box: HTMLElement;
  sum: number;
  /** Secondes sans rien de neuf, et depuis le premier coup. */
  quiet: number;
  age: number;
  foe: Fighter;
  what: 'coup' | 'mot';
  /** Le coup le plus fort de la série : c'est lui qu'on nomme. */
  best: number;
}

/** Au-dessus du milieu de la machine touchée, en pixels : le chiffre, et le mot encore plus haut. */
const SPOT: Record<Lane['what'], number> = { mot: -98, coup: -40 };
/** Tant que ça tape, le chiffre grimpe ; après ce silence, ou au bout d'un moment, il s'envole et on repart de zéro. */
const QUIET = 1.1;
const SPELL = 4;
/** Part de vie à partir de laquelle un chiffre ne peut plus grandir : un quart, c'est énorme. */
const HEAVY = 0.25;

/**
 * Ce que je fais aux autres, écrit sur eux. Un seul chiffre par adversaire : ce que cette série de coups lui a vraiment pris,
 * et dessous avec quoi.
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

  /** `foe` vient de dire ce que mes coups lui ont coûté. */
  hit(foe: Fighter, { blow, share, back }: Happenings['felt']) {
    const { sort, one } = BLOWS[blow];
    const key = `${foe.id}coup`;
    let lane = this.lanes.get(key);
    if (!lane || lane.age > SPELL) {
      if (lane) this.fly(key, lane);
      this.lanes.set(key, (lane = this.open(foe, 'coup')));
    }
    lane.sum += share;
    lane.quiet = 0;
    const { box, sum } = lane;
    const total = sum < 0.005 ? '' : `−${percent(sum)}`;
    say(box.children[0], total);
    if (share >= lane.best * 0.6) {
      lane.best = share;
      // Les tourelles tirent tout le temps : leur chiffre se passe d'étiquette, sauf quand il y a quelque chose à apprendre.
      box.dataset.what = back ? (sort === 'tir' ? 'dans le dos' : `${one}, dans le dos`) : blow === 'balles' ? '' : one;
      box.classList.toggle('back', back);
    }
    say(box.children[1], box.dataset.what ?? '');
    box.classList.toggle('scratch', !total);
    if (blow === 'fracas') box.classList.add('fracas');
    box.classList.toggle('mine', foe === this.combat.stage.arena.me);
    box.style.setProperty('--heat', Math.min(1, Math.sqrt(sum / HEAVY)).toFixed(2));
    if (sort !== 'tir' && sort !== 'feu' && !calm()) box.firstElementChild!.animate([{ scale: blow === 'fracas' ? 2.6 : 1.6 }, { scale: 1 }], { duration: blow === 'fracas' ? 240 : 160, easing: 'cubic-bezier(0.3, 0, 0.6, 1)' });
  }

  /** Un mot en grand sur lui : paré, raté, trop tôt. `good` : c'est bon pour moi. */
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
    if (this.lanes.has(`${foe.id}coup`)) return;
    this.shout(foe, 'À côté', false);
    this.lanes.get(`${foe.id}mot`)!.box.classList.add('miss');
  }

  private open(foe: Fighter, what: Lane['what']): Lane {
    const box = document.createElement('div');
    box.className = `dealt ${what}`;
    box.append(document.createElement('b'), document.createElement('span'));
    box.hidden = true;
    this.room.append(box);
    return { box, sum: 0, quiet: 0, age: 0, foe, what, best: 0 };
  }
  private fly(key: string, { box }: Lane) {
    this.lanes.delete(key);
    box.classList.add('gone');
    setTimeout(() => box.remove(), calm() ? 0 : 500);
  }

  update(dt: number) {
    const { camera } = this.combat.stage;
    for (const [key, lane] of this.lanes) {
      const { box, foe, what } = lane;
      lane.age += dt;
      if ((lane.quiet += dt) > QUIET) {
        this.fly(key, lane);
        continue;
      }
      const { body, plan } = foe.machine;
      const p = this.p.copy(body.position);
      p.y += plan.h * 0.5;
      p.project(camera);
      // Sous le sable ou hors de l'écran, rien à écrire.
      box.hidden = p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || (foe.alive && hidden(foe));
      if (box.hidden) continue;
      const { w, h } = places.size(box);
      const x = (p.x * 0.5 + 0.5) * glass.w;
      const y = places.dodge(x, Math.max(h, (0.5 - p.y * 0.5) * glass.h + SPOT[what]), w, h);
      box.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -50%)`;
    }
  }
}
