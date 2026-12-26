import type { Fighter } from '../arena';
import { bearing, gapOf, hidden } from './body';
import { RAM_SPEED } from './close';
import type { Combat } from './combat';
import { KNEEL } from '../boarding/tuning';

/** On annonce un choc tant de secondes avant, et jamais de plus loin. */
const AHEAD = 2.6;
const FAR = 55;
/** Une annonce tient au moins ce temps : elle ne clignote pas au moindre coup de volant. */
const HOLD = 0.35;

/** Un choc qui se prépare entre moi et lui. Des parts de vie, de 0 à 1. */
export interface Ram {
  foe: Fighter;
  /** C'est moi qui fonce ; sinon, c'est lui. */
  mine: boolean;
  /** Ce qu'il perdrait, et ce que je perdrais. */
  his: number;
  me: number;
  /** Il tomberait à genoux. */
  fells: boolean;
  /** Collé à lui sans élan : ça ne fait rien. */
  slow: boolean;
}

/**
 * Ce qui va se passer si rien ne change : le choc vers lequel on roule, la salve qu'on tient, l'obus sous lequel on est.
 * Les mêmes calculs que les vrais coups (close.ts, salvo.ts, shells.ts), faits un peu avant.
 */
export class Foresee {
  private rams = new Map<Fighter, { ram: Ram; left: number }>();
  /** Part de ma vie que prendraient les obus qui tombent là où je suis. */
  shells = 0;
  /** Secondes avant le premier d'entre eux. */
  falls = 0;
  /** Ma salve, si on la tient : sur qui, et la part de sa vie si tout touche. */
  salvo: { foe: Fighter; share: number } | null = null;

  constructor(private combat: Combat) {}

  begin() {
    this.rams.clear();
    this.shells = 0;
    this.salvo = null;
  }

  /** Le choc annoncé avec lui, s'il y en a un. */
  ram(foe: Fighter) {
    return this.rams.get(foe)?.ram ?? null;
  }
  /** Celui qui me coûterait le plus. */
  get worst(): Ram | null {
    let worst: Ram | null = null;
    for (const { ram } of this.rams.values()) if (!ram.slow && (!worst || ram.me > worst.me)) worst = ram;
    return worst;
  }

  /** `a` va-t-elle percuter `b` à ce cap et à cette allure ? */
  private course(a: Fighter, b: Fighter) {
    const [m, o] = [a.machine, b.machine];
    if (m.air > 2 || o.air > 2 || m.busy) return null;
    const { d, own, speed } = this.combat.close.closing(m, o);
    const gap = Math.max(0, gapOf(m, o));
    const off = Math.abs(bearing(m, o.position));
    // Elle passerait à côté.
    if (own < 0.6 || off > 1.3 || Math.sin(off) * d > (m.plan.handling.girth + o.plan.handling.girth) * 1.05) return null;
    if (gap > Math.min(FAR, 6 + speed * AHEAD)) return null;
    // On vient de se cogner : le suivant ne comptera pas encore.
    if (gap / Math.max(1, speed) < this.combat.close.rest(a, b) - 0.2) return null;
    return { speed, own, gap };
  }

  private meet(me: Fighter, foe: Fighter): Ram | null {
    const { combat } = this;
    if (combat.charge.rushing(me) || combat.charge.rushing(foe)) return null;
    const [to, from] = [this.course(me, foe), this.course(foe, me)];
    const mine = !!to && (!from || to.own >= from.own);
    const c = mine ? to : from;
    if (!c) return null;
    if (c.speed < RAM_SPEED || c.own < 1.5) return mine && c.gap < 5 && me.machine.manual && me.machine.manual.go > 0 ? { foe, mine, his: 0, me: 0, fells: false, slow: true } : null;
    const [a, b] = mine ? [me, foe] : [foe, me];
    const { blow, back } = combat.close.crash(a, b, c.speed);
    const [hit, hurt] = [combat.toll(b, a, blow, 'choc'), combat.toll(a, b, back, 'choc')];
    const [his, my] = mine ? [hit, hurt] : [hurt, hit];
    return { foe, mine, his, me: my, fells: !combat.kneeling(foe) && foe.hull / foe.sturdy - his <= KNEEL.at, slow: false };
  }

  update(dt: number) {
    const { combat } = this;
    const { arena } = combat.stage;
    const { me } = arena;
    for (const [f, r] of this.rams) if ((r.left -= dt) <= 0 || !f.alive || !me.alive) this.rams.delete(f);
    this.salvo = null;
    this.shells = 0;
    if (!me.alive || !combat.open(me) || hidden(me)) return;
    for (const foe of arena.fighters) {
      if (foe === me || !combat.open(foe) || hidden(foe)) continue;
      const ram = this.meet(me, foe);
      if (ram) this.rams.set(foe, { ram, left: HOLD });
    }
    if (combat.salvo.of(me).held !== null) {
      const foe = combat.salvo.target(me)?.who;
      const { n, amount } = combat.salvo.weight(me);
      if (foe) this.salvo = { foe, share: combat.toll(foe, me, amount, 'obus', n) };
    }
    const falling: number[] = [];
    for (const s of combat.shells.threats) {
      if (s.by === me.id) continue;
      const { near, amount } = combat.shells.reaches(me, s);
      if (!near) continue;
      this.falls = falling.length ? Math.min(this.falls, s.left) : s.left;
      falling.push(amount * combat.weigh(s.by, 'obus'));
    }
    this.shells = combat.foretell(me, falling, 'obus');
  }
}

/** « 12 % », sans jamais dire zéro pour un coup qui compte. */
export const percent = (share: number) => `${Math.max(1, Math.round(share * 100))} %`;
