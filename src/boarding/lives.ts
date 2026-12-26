import { glass, say } from '../say';
import * as THREE from 'three';
import type { Fighter } from '../arena';
import { Gauge } from '../combat/gauge';
import { Act, Mode } from '../units/kinds';
import type { Person } from '../units/person';
import type { Units } from '../units/units';

/** Ce que vaut un cran de vie d'un homme : comme pour les machines, le même pour tous. Un tireur en a trois, un capitaine dix. */
const NOTCH = 15;
export const beats = (u: Person) => Math.max(2, Math.round(u.full / (NOTCH * u.might)));
/** Jauges à la fois, et jusqu'où, en hauteurs d'homme. */
const MOST = 10;
const FAR = 24;

interface Tag {
  box: HTMLElement;
  name: HTMLElement;
  gauge: Gauge;
  who: Person | null;
}

/** La vie des gens, pendant un abordage : une petite jauge au-dessus de chaque ennemi ; au-dessus des miens, qu'ils sont des miens. */
export class Lives {
  readonly root = document.createElement('div');
  private tags: Tag[] = [];
  private p = new THREE.Vector3();

  constructor(private units: Units) {
    this.root.id = 'lives';
    for (let i = 0; i < MOST; i++) {
      const box = document.createElement('div');
      const gauge = new Gauge();
      const name = document.createElement('b');
      box.append(name, gauge.root);
      box.hidden = true;
      this.root.append(box);
      this.tags.push({ box, name, gauge, who: null });
    }
  }

  clear() {
    for (const t of this.tags) {
      t.who = null;
      t.box.hidden = true;
    }
  }

  update(dt: number, me: Fighter, foe: Fighter, mine: Person | null, camera: THREE.PerspectiveCamera) {
    const tall = mine?.tall ?? 1;
    const near: { u: Person; d: number }[] = [];
    for (const u of this.units.all) {
      if (u === mine || (u.owner !== me && u.owner !== foe) || u.act === Act.lost || u.mode === Mode.hatch || u.mode === Mode.sand) continue;
      // Un mort garde sa jauge vide un instant : on voit qu'on l'a eu.
      if (!u.alive && u.beat > 0.7) continue;
      const d = u.p.distanceTo(camera.position);
      if (d < FAR * tall) near.push({ u, d });
    }
    // Les ennemis d'abord : s'il manque de la place, ce sont les miens qui se taisent.
    near.sort((a, b) => Number(a.u.owner === me) - Number(b.u.owner === me) || a.d - b.d).splice(MOST);
    // Chacun garde sa jauge d'une image à l'autre : la perte continue de couler.
    for (const t of this.tags) if (t.who && !near.some((o) => o.u === t.who)) t.who = null;
    for (const { u } of near) if (!this.tags.some((t) => t.who === u)) {
      const t = this.tags.find((o) => !o.who)!;
      t.who = u;
      t.gauge.reset(Math.min(1, Math.max(0, u.life / u.full)));
    }
    for (const { box, name, gauge, who: u } of this.tags) {
      if (!u) {
        box.hidden = true;
        continue;
      }
      const d = u.p.distanceTo(camera.position);
      const p = this.p.copy(u.p);
      p.y += 1.32 * u.tall;
      p.project(camera);
      box.hidden = p.z > 1 || Math.abs(p.x) > 1 || p.y > 0.98 || p.y < -1;
      if (box.hidden) continue;
      // De près, elle grandit avec lui, sans cacher sa tête ni le viseur.
      const px = Math.round(THREE.MathUtils.clamp((42 * tall) / Math.max(1e-3, d), 4, 9));
      gauge.update(dt, Math.min(1, Math.max(0, u.life / u.full)), beats(u), px);
      // Un des miens : son mot en bleu, et sa vie seulement s'il est blessé. Un ennemi : du rouge, et sa vie toujours.
      const mate = u.owner === me;
      box.className = mate ? (u.life < u.full * 0.98 ? 'mate hurt' : 'mate') : u.life < u.full * 0.3 ? 'enemy low' : 'enemy';
      say(name, mate ? 'Allié' : u.kind === 'capitaine' ? 'Capitaine' : '');
      box.style.transform = `translate(${((p.x * 0.5 + 0.5) * glass.w).toFixed(1)}px, ${((0.5 - p.y * 0.5) * glass.h).toFixed(1)}px) translate(-50%, -100%)`;
      box.style.opacity = (1.25 - d / (FAR * tall)).toFixed(2);
    }
  }
}
