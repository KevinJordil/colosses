import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Combat } from '../combat/combat';
import { NOBODY, TITAN } from '../combat/events';
import { WIND } from '../materials';
import { KNEEL } from './tuning';

declare module '../arena' {
  interface Happenings {
    /** `who` tombe à genoux ; dit par son propriétaire. */
    kneel: { who: number; by: number };
    /** Elle se relève, avec cette part de coque. */
    rise: { who: number; share: number };
  }
}

interface Down {
  /** Secondes avant de se relever, et depuis la chute. */
  left: number;
  since: number;
  by: number;
}

/** À genoux : à bout de coque, une machine s'affaisse et fume au lieu d'exploser. C'est le moment de l'aborder. */
export class Knees {
  private down = new Map<number, Down>();
  /** Pendant la dernière vie, on ne se relève qu'une fois : celles-ci l'ont déjà fait. Après, un coup de trop détruit. */
  private spent = new Set<number>();
  /** De combien chacune est affaissée, de 0 à 1 : la caisse descend et remonte en douceur. */
  private bent = new Map<number, number>();
  /** Tant que c'est vrai, son compte à rebours attend : on est en train de l'aborder. */
  held: (f: Fighter) => boolean = () => false;
  private p = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('kneel', ({ who, by }) => {
      const f = arena.fighter(who);
      if (!f?.alive || this.down.has(who)) return;
      this.down.set(who, { left: KNEEL.lasts, since: 0, by });
      if (combat.final()) this.spent.add(who);
      this.collapse(f, by);
    });
    arena.on('rise', ({ who, share }) => {
      const f = arena.fighter(who);
      this.down.delete(who);
      if (!f?.alive) return;
      if (f.local) f.hull = Math.max(f.hull, f.sturdy * share);
      f.machine.jolt(4);
      if (f === arena.me) combat.stage.hud.note(this.spent.has(who) ? 'Ta machine se relève. La prochaine fois, c’est fini' : 'Ta machine se relève. File, ou rends les coups', 3.5);
    });
    for (const name of ['down', 'reborn', 'gone'] as const) arena.on(name, ({ who }) => void this.down.delete(who));
    arena.remember('genoux', {
      fighter: {
        save: (f) => [this.down.get(f.id)?.left ?? 0, this.spent.has(f.id)],
        load: (f, data: [number, boolean] | number) => {
          const [left, spent] = Array.isArray(data) ? data : [data, false];
          if (Number(left) > 0 && f.alive) this.down.set(f.id, { left: Number(left), since: 9, by: NOBODY });
          if (spent) this.spent.add(f.id);
        },
      },
    });
  }

  begin() {
    this.down.clear();
    this.spent.clear();
    this.bent.clear();
  }

  /** Est-elle à genoux ? */
  of(f: Fighter) {
    return this.down.has(f.id);
  }
  /** Secondes avant qu'elle se relève ; 0 si elle est debout. */
  left(f: Fighter) {
    return this.down.get(f.id)?.left ?? 0;
  }
  /** Qui l'a mise à genoux. */
  by(f: Fighter) {
    return this.down.get(f.id)?.by ?? NOBODY;
  }

  /**
   * Ce qu'un coup retire vraiment, chez son propriétaire. À genoux, on ne l'achève pas par accident ;
   * et le coup qui la met à genoux ne la tue jamais.
   */
  spare(f: Fighter, real: number, cause: string) {
    // Perdue toute seule dans la tempête, elle y reste. En plein duel, elle tombe à genoux comme sous un coup : l'autre a sa chance, et elle aussi.
    if (cause === 'tempete' && !this.duelling(f)) return real;
    if (this.doomed(f)) return real;
    if (this.of(f)) return Math.min(real * KNEEL.soft, f.sturdy * KNEEL.most);
    return Math.min(real, Math.max(0, f.hull - f.sturdy * KNEEL.floor));
  }

  /** Après un coup : tombe-t-elle à genoux ? Chez son propriétaire. */
  check(f: Fighter, by: number, cause = '') {
    if (this.of(f) || this.doomed(f) || f.hull <= 0 || f.hull > f.sturdy * KNEEL.at) return;
    const storm = cause === 'tempete';
    if (storm && !this.duelling(f)) return;
    this.combat.stage.arena.tell('kneel', { who: f.id, by: storm ? this.combat.of(f).foe : by });
  }
  /** Elle s'est déjà relevée une fois pendant la dernière vie, et elle est debout : plus rien ne la retient. */
  doomed(f: Fighter) {
    return this.spent.has(f.id) && !this.of(f);
  }
  /** Quelqu'un vient-il de la toucher ? */
  private duelling(f: Fighter) {
    const { grudge, foe } = this.combat.of(f);
    return grudge < KNEEL.feud && foe !== NOBODY;
  }

  /** La remet debout. Chez son propriétaire. */
  lift(f: Fighter, share: number = KNEEL.back) {
    if (f.local && this.of(f)) this.combat.stage.arena.tell('rise', { who: f.id, share });
  }

  private collapse(f: Fighter, by: number) {
    const { stage, shards, board } = this.combat;
    const { machine } = f;
    const { u, h, size } = machine.plan;
    const { arena, hud } = stage;
    machine.jolt(-7);
    machine.rock(Math.sin(machine.yaw), Math.cos(machine.yaw), 0.3);
    machine.calm();
    const at = this.p.set(machine.position.x, machine.body.position.y - h * 0.4, machine.position.z);
    stage.dust(at, 40, 1.5 * u, 11 * Math.sqrt(u), '#6a4a30');
    stage.particles.spark(at, 60, '#ffb35c', 12 * Math.sqrt(u));
    shards.throw(at, 8 + 4 * size, 9, 0.5 * u ** 0.8);
    stage.shake(0.7, at);
    const who = arena.fighter(by);
    if (f === arena.me) hud.stamp('À genoux', 'Ta coque ne tient plus. Rampe, et garde ton pont', '#ff6a4a', 3);
    else if (who === arena.me) hud.stamp('À genoux', `${f.name} ne peut plus fuir : va te coller à elle`, '#ff8a3c', 3);
    else if (who) board.tell(who, ' met à genoux ', f);
    else if (by === TITAN) board.tell('Le Titan met à genoux ', f);
  }

  update(dt: number) {
    const { arena, particles } = this.combat.stage;
    for (const f of arena.fighters) {
      const d = this.down.get(f.id);
      const bent = this.bent.get(f.id) ?? 0;
      const want = d && f.alive ? 1 : 0;
      // Elle tombe d'un coup, et se relève lentement.
      const next = THREE.MathUtils.clamp(bent + (want > bent ? dt / 0.5 : -dt / 1.6), 0, 1);
      this.bent.set(f.id, next);
      f.machine.slump = next * next * (3 - 2 * next);
      if (!d || !f.alive) continue;
      d.since += dt;
      if (!this.held(f) && (d.left -= dt) <= 0 && f.local) this.lift(f);
      // De la vapeur blanche fuse des deux flancs : ça se voit de loin, et ça ne ressemble pas à une avarie.
      const { machine } = f;
      const { u, w, l } = machine.plan;
      if (machine.position.distanceTo(this.combat.stage.camera.position) > 420) continue;
      if (Math.random() < dt * 26) {
        const side = Math.random() < 0.5 ? -1 : 1;
        machine.body.localToWorld(this.p.set(side * w * 0.42, -machine.plan.h * 0.2, (Math.random() - 0.5) * l * 0.7));
        const [cos, sin] = [Math.cos(machine.yaw), Math.sin(machine.yaw)];
        const v = side * (5 + Math.random() * 5) * Math.sqrt(u);
        particles.emit(this.p, [cos * v + WIND.x, 1 + Math.random() * 2, -sin * v + WIND.y], { color: '#cfc6b8', size: 0.3 * u, grow: 2.2 * u, opacity: 0.45, life: 1.1 });
      }
    }
  }
}
