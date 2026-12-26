import { COLORS, type Fighter } from '../arena';
import { photo } from '../photos';
import { touch } from '../settings';
import type { Stage } from '../stage';
import { Act, KINDS, Mode, type Hired as Kind } from './kinds';
import type { Units } from './units';

/** Un métier en mots simples. La barre, la première embauche et le tutoriel lisent tous ici. */
export interface Job {
  /** Deux à quatre mots, sous son nom. */
  job: string;
  /** Ce qu'il fait, en une phrase. */
  tell: string;
  /** Quand il est utile. */
  when: string;
  /** Ce dont il a peur. */
  fears: string;
  /** La toute première fois : ce qu'il va faire, et où regarder. `[G]` dessine une touche. */
  first: string;
  /** La même chose au doigt, s'il y a une touche dans la phrase. */
  finger?: string;
}

export const JOBS: Record<Kind, Job> = {
  tireur: {
    job: 'Abat leurs hommes',
    tell: 'Il tire tout seul, de loin, sur l’équipage d’en face et sur les intrus.',
    when: 'Quand on t’aborde, ou pour vider un pont avant d’y envoyer tes gens.',
    fears: 'L’abordeur, au corps à corps.',
    first: 'Il tire tout seul sur les gens d’en face et sur les intrus. Cherche son grand chapeau sur ton pont.',
  },
  abordeur: {
    job: 'Saute chez l’ennemi',
    tell: 'Il passe chez l’ennemi avec toi, assomme ceux qu’il trouve et t’ouvre le chemin.',
    when: 'À l’abordage : un ennemi à genoux, ou tout près et sans tireurs.',
    fears: 'Les tireurs, pendant qu’il traverse.',
    first: 'Il attend derrière son bouclier. Près d’un ennemi, [G] lance les grappins : il passe chez lui et casse tout.',
    finger: 'Il attend derrière son bouclier. Près d’un ennemi, touche Aborder : il passe chez lui et casse tout.',
  },
  pillard: {
    job: 'Vole la ferraille',
    tell: 'Il passe chez l’ennemi, remplit son sac dans la soute et te le rapporte.',
    when: 'Quand un ennemi a la soute pleine et des gens occupés ailleurs.',
    fears: 'Tout le monde. S’il tombe, son sac reste par terre.',
    first: 'Il attend, son sac sur le dos. Près d’un ennemi, [G] lance les grappins : il revient avec sa ferraille.',
    finger: 'Il attend, son sac sur le dos. Près d’un ennemi, touche Aborder : il revient avec sa ferraille.',
  },
  mecano: {
    job: 'Répare la coque',
    tell: 'Il ressoude ta coque, même en plein combat, et éteint le feu. À l’abordage, il te soigne.',
    when: 'Dès que ta coque baisse, et entre deux combats.',
    fears: 'Les intrus : il se bat mal.',
    first: 'Dès que ta coque est abîmée, il s’agenouille et la ressoude. Cherche la flamme bleue sur ton pont.',
  },
};

const KEY = 'colosses.metiers';
/** Le conseil reste au moins ce temps, au plus celui-là ; refusé, il se tait un bon moment. */
const LEAST = 6;
const MOST = 18;
const SULK = 50;
const REST = 6;

export interface Advice {
  kind: Kind;
  why: string;
  /** Personne à bord : la rangée bat jusqu'à ce qu'on recrute. */
  urge?: boolean;
}
/** Ce qu'un métier vient de faire pour moi. Tant qu'il continue, ça s'additionne. */
interface Tally {
  sum: number;
  downed: number;
  left: number;
  text: string;
}

/**
 * Ce que les métiers apportent au joueur : qui il a déjà embauché, qui a déjà servi, qui serait utile maintenant.
 * Tout est observé de l'extérieur : rien ici ne change les règles.
 */
export class Trades {
  private had = new Set<string>();
  private did = new Set<string>();
  private queue: Kind[] = [];
  private tally: Record<Kind, Tally>;
  /** Les blessés de mes gens : par qui. Et les sacs, d'un regard à l'autre. */
  private wounds = new Map<number, Kind>();
  private loads = new Map<number, number>();
  private advice: Advice | null = null;
  private age = 0;
  private rest = 8;
  private sulk: Record<Kind, number> = { tireur: 0, abordeur: 0, pillard: 0, mecano: 0 };
  private calm = 9;

  constructor(private stage: Stage, private units: Units) {
    this.tally = Object.fromEntries(KINDS.map((k) => [k, { sum: 0, downed: 0, left: 0, text: '' }])) as Record<Kind, Tally>;
    try {
      const { had, did } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { had?: string[]; did?: string[] };
      this.had = new Set(had);
      this.did = new Set(did);
    } catch { /* on réapprendra */ }
    const { arena } = stage;
    arena.on('wound', ({ unit, by }) => {
      if (by !== arena.me?.id) return;
      for (const u of units.all) if (u.owner === arena.me && u.aim === unit && u.kind !== 'capitaine' && (u.act === Act.shoot || u.act === Act.hit)) {
        this.wounds.set(unit, u.kind);
        this.prove(u.kind);
        return;
      }
    });
    arena.on('hurt', ({ who, by, amount, cause }) => {
      if (who === arena.me?.id) this.calm = 0;
      if (by !== arena.me?.id || cause !== 'abordage') return;
      const t = this.count('abordeur');
      t.sum += amount;
      t.text = t.downed ? `${t.downed} assommé${t.downed > 1 ? 's' : ''}, −${Math.round(t.sum)} coque` : `−${Math.round(t.sum)} coque chez eux`;
    });
  }

  // ------------------------------------------------------------ Pour le tutoriel

  /** Le joueur en a-t-il déjà recruté un, dans cette partie ou une autre ? */
  recruited(kind: Kind) {
    return this.had.has(kind);
  }
  /** A-t-il déjà fait son métier au moins une fois : touché quelqu'un, cassé, rapporté un sac, réparé ? */
  proven(kind: Kind) {
    return this.did.has(kind);
  }
  /** Tout reprendre du début. */
  forget() {
    this.had.clear();
    this.did.clear();
    this.save();
  }

  /** Une première embauche à annoncer. À prendre une fois. */
  news() {
    const kind = this.queue.shift();
    if (!kind) return null;
    const { units } = this;
    const { me } = this.stage.arena;
    const { first, finger } = JOBS[kind];
    const tone = Math.max(0, (COLORS as readonly string[]).indexOf(me.color));
    const raids = kind === 'abordeur' || kind === 'pillard';
    return {
      id: kind, picture: photo(`${kind}-${tone}`), title: `Ton premier ${{ tireur: 'tireur', abordeur: 'abordeur', pillard: 'pillard', mecano: 'mécano' }[kind]} est à bord`,
      line: (touch() && finger) || first, used: () => raids && !!units.raiding(me),
    };
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ had: [...this.had], did: [...this.did] }));
    } catch { /* tant pis */ }
  }
  private prove(kind: Kind) {
    if (this.did.has(kind)) return;
    this.did.add(kind);
    this.save();
  }

  // ------------------------------------------------------------ Pour la barre

  reset() {
    this.wounds.clear();
    this.loads.clear();
    this.queue.length = 0;
    this.advice = null;
    this.rest = 8;
    this.calm = 9;
    for (const k of KINDS) this.sulk[k] = this.tally[k].left = 0;
  }

  /** Le résultat de son travail, tant qu'il est frais. */
  result(kind: Kind) {
    const { left, text } = this.tally[kind];
    return left > 0 ? text : '';
  }

  private count(kind: Kind, long = 4.5) {
    const t = this.tally[kind];
    if (t.left <= 0) t.sum = t.downed = 0;
    t.left = long;
    this.prove(kind);
    return t;
  }

  update(dt: number) {
    const { units } = this;
    const { arena, hud } = this.stage;
    const { me } = arena;
    this.calm += dt;
    for (const k of KINDS) this.tally[k].left -= dt;
    let [carried, brought, lost] = [0, 0, 0];
    for (const u of units.all) {
      if (u.act === Act.dead && this.wounds.has(u.id)) {
        // Tombé sous les coups des miens.
        const kind = this.wounds.get(u.id)!;
        this.wounds.delete(u.id);
        const t = this.count(kind, 6);
        t.downed++;
        const many = t.downed > 1 ? 's' : '';
        t.text = kind === 'tireur' ? `${t.downed} homme${many} abattu${many}` : `${t.downed} assommé${many}${t.sum >= 1 ? `, −${Math.round(t.sum)} coque` : ''}`;
      }
      if (u.owner !== me || u.kind === 'capitaine') continue;
      if (u.mode !== Mode.hatch && u.alive && !this.had.has(u.kind)) {
        this.had.add(u.kind);
        this.save();
        this.queue.push(u.kind);
      }
      const before = this.loads.get(u.id) ?? 0;
      if (before && !u.load) {
        if (u.alive && u.at.host === me.id) brought += before;
        else lost += before;
      }
      if (u.load !== before) this.loads.set(u.id, u.load);
      carried += u.load;
      if (u.kind === 'mecano' && u.act === Act.fix && me.hull < me.sturdy && !units.fires(me).some((o) => o.heat > 0)) {
        const t = this.count('mecano', 3.5);
        t.sum += units.mended(u) * dt;
        t.text = `+${Math.max(1, Math.round(t.sum))} coque`;
      }
    }
    if (brought) {
      const t = this.count('pillard', 7);
      t.sum += brought;
      t.text = `+${Math.round(t.sum)} rapportés`;
      hud.note(`Ton pillard rapporte ${Math.round(t.sum)} de ferraille`, 2.4, '#ffcf7a');
    } else if (lost) {
      const t = this.tally.pillard;
      [t.text, t.left, t.sum] = ['Sac perdu', 4, 0];
    } else if (carried && this.tally.pillard.left <= 0.2) {
      const t = this.tally.pillard;
      [t.text, t.left, t.sum] = [`${Math.round(carried)} dans le sac`, 0.2, 0];
    }
  }

  /** Celui qui serait utile tout de suite, et pourquoi. Un seul à la fois, et il n'insiste pas. */
  suggest(dt: number, can: (kind: Kind) => boolean): Advice | null {
    for (const k of KINDS) this.sulk[k] -= dt;
    const now = this.think(can);
    const { advice } = this;
    if (advice) {
      this.age += dt;
      if (now?.urge) return (this.advice = now);
      if (this.age > LEAST ? now?.kind !== advice.kind || this.age > MOST : !can(advice.kind)) {
        // Ignoré jusqu'au bout : il a compris, on n'en parle plus de si tôt.
        this.sulk[advice.kind] = this.age > MOST ? SULK : 12;
        this.advice = null;
        this.rest = REST;
      } else if (now?.kind === advice.kind) this.advice = now;
      return this.advice;
    }
    if (((this.rest -= dt) > 0 && !now?.urge) || !now) return null;
    this.age = 0;
    return (this.advice = now);
  }
  /** On vient d'en acheter un : le conseil a servi. */
  heard(kind: Kind) {
    this.sulk[kind] = 20;
    if (this.advice?.kind !== kind) return;
    this.advice = null;
    this.rest = REST;
  }

  private think(can: (kind: Kind) => boolean): Advice | null {
    const { units } = this;
    const { arena } = this.stage;
    const { me } = arena;
    if (!me.alive) return null;
    const n = units.aboard(me);
    for (const o of units.queue(me)) n[o.kind]++;
    const ok = (kind: Kind) => this.sulk[kind] <= 0 && can(kind);
    const raiders = units.raiders(me);
    if (raiders.length && n.tireur < 2 && ok('tireur')) return { kind: 'tireur', why: 'On t’aborde : il tire sur les intrus' };
    const hull = me.hull / me.sturdy;
    if (this.calm > 3 && hull < 0.75 && n.mecano < (hull < 0.45 ? 2 : 1) && ok('mecano')) return { kind: 'mecano', why: `Coque à ${Math.round(hull * 20) * 5} % : il la répare` };
    if (raiders.length) return null;
    // Partir seul, c'est perdre le premier abordage : tant que personne n'est à bord, on le dit et on le redit.
    if (!KINDS.some((k) => n[k]) && can('tireur')) return { kind: 'tireur', why: touch() ? 'Personne à bord ! Touche Tireur' : 'Personne à bord ! Recrute un tireur', urge: true };
    const near = (f: Fighter) => units.gap(me, f);
    const foe = arena.foes(me)[0];
    if (!foe || near(foe) > 110) return null;
    const weak = foe.hull < foe.sturdy * 0.5 && foe.evolution.size <= me.evolution.size;
    if (weak && n.abordeur < 1 && ok('abordeur')) return { kind: 'abordeur', why: `${foe.name} est mal en point : aborde-le` };
    if (foe.purse > units.price(me, 'pillard') * 2 && n.pillard < 1 && ok('pillard')) return { kind: 'pillard', why: `${foe.name} a la soute pleine : vole-le` };
    return null;
  }
}
