import * as THREE from 'three';
import type { Fighter, Happenings } from '../arena';
import { hidden } from '../combat/body';
import type { Combat } from '../combat/combat';
import { stealable } from '../combat/target';
import { pathOf } from '../paths';
import { PIECES, type PieceId } from '../pieces';
import type { Part } from '../stage';
import { MIGHT, Mode, type Hired } from '../units/kinds';
import type { Person, Spot } from '../units/person';
import type { Mooring, Plank, Units } from '../units/units';
import type { Berth, Fate, Floor } from './events';
import { fixtures, Platform, settle } from './floor';
import { think } from './mind';
import { CAST, RIXE, SPOILS } from './tuning';

/** Un câble lourd : d'où il part chez l'un, où il mord chez l'autre, et ce qu'il en reste. */
export interface Tie {
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  age: number;
  /** De 0 à 1 : à 1, il lâche. */
  worn: number;
}
/** Les grappins : quelqu'un en veut à quelqu'un. */
export interface Cast {
  by: Fighter;
  who: Fighter;
  ties: (Tie | null)[];
  wait: number;
  throws: number;
  left: number;
}
/** Deux machines amarrées. Le camp 0 est celui qui aborde, le camp 1 celui qui est abordé. */
export interface Bout {
  by: Fighter;
  who: Fighter;
  t: number;
  bold: boolean;
  /** Entre robots, loin de tout le monde : joué aux dés. */
  far: boolean;
  start: [Berth, Berth];
  berths: [Berth, Berth];
  floor: Floor;
  /** Les deux flancs rabattus, une fois qu'on y est ; vide avant, et aux dés. */
  platforms: Platform[];
  /** Les câbles qui l'ont amarrée : ils restent tendus jusqu'au bout. */
  ties: Tie[];
  planks: Plank[];
  valves: [Spot, Spot];
  moral: [number, number];
  /** De 0 à 1 : de combien l'ennemi a ouvert la vanne de ce camp. */
  grip: [number, number];
  leaking: [boolean, boolean];
  /** Le camp le plus faible au départ, et s'il a déjà joué son dernier carré ; `rage` : secondes qu'il dure encore. */
  weak: 0 | 1;
  stood: boolean;
  rage: number;
  /** Équipage au départ, et secondes avant que le capitaine ressorte. */
  crew: [number, number];
  back: [number, number];
  /** Ceux qui sont déjà comptés comme tombés. */
  fallen: Set<number>;
  /** Les miens qui vont ressortir par la trappe, et ceux qui l'ont déjà fait : la deuxième fois est la bonne. */
  dazed: { id: number; kind: Hired; left: number; f: Fighter }[];
  spent: Set<number>;
  roll: number;
  told: number;
  /** Secondes sans nouvelles de l'un des deux joueurs. */
  mute: number;
  end: { won: boolean; why: 'moral' | 'vanne' | 'temps' | 'depart'; t: number; fate: Fate | null; pieces: PieceId[]; stake: number; settled: boolean } | null;
}

export type Cry = 'tour' | 'rate' | 'carre' | 'jet' | 'mord' | 'lache' | 'treuil' | 'passerelle' | 'vanne' | 'chute' | 'capitaine' | 'gagne' | 'perd' | 'releve';

const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const p = new THREE.Vector3();
const q = new THREE.Vector3();
/** Ce que vaut chacun dans une mêlée jouée aux dés. */
const WORTH: Record<Hired, number> = { tireur: 1, abordeur: 1.5, pillard: 0.5, mecano: 0.7 };

/**
 * L'abordage, du premier grappin au sort du vaincu.
 * Qui décide quoi : celui qui aborde lance ses câbles et amarre ; celui qui est abordé dit quand un câble casse,
 * tient le compte du moral et annonce la fin. Chacun simule son capitaine et ses gens. Tout le reste se déduit.
 */
export class Boarding implements Part, Mooring {
  readonly casts = new Map<number, Cast>();
  readonly bouts: Bout[] = [];
  private rest = new Map<number, number>();
  /** Jusqu'à quand les robots épargnent chacune. */
  private mercy = new Map<number, number>();
  /** Ma machine se conduit toute seule (essais) : mon capitaine aussi. */
  auto: () => boolean = () => false;
  /** Le capitaine que je conduis (captain.ts) : à chaque pas. */
  pilot: (u: Person, dt: number, b: Bout) => boolean = () => false;
  /** Pour l'image et le son. */
  cry: (what: Cry, at: THREE.Vector3, b: { by: Fighter; who: Fighter }) => void = () => {};
  /** Mots d'explication, pour moi seulement. */
  say: (text: string, seconds?: number, color?: string) => void;

  constructor(readonly combat: Combat, readonly units: Units) {
    const { arena, hud } = combat.stage;
    this.say = (text, seconds = 3, color = '') => hud.note(text, seconds, color);
    units.mooring = this;
    units.look.gone = (u) => this.bouts.length > 0 && this.indoors(u);
    combat.moored = (f) => !!this.of(f);
    combat.knees.held = (f) => !!this.of(f) || (this.against(f)?.ties.some(Boolean) ?? false);
    combat.towed = (f) => CAST.drag ** (this.against(f)?.ties.filter((o) => o && o.age > CAST.flight).length ?? 0);

    arena.on('jet', ({ by, who, n, from, to }) => {
      const [f, o] = [arena.fighter(by), arena.fighter(who)];
      if (!f || !o) return;
      let c = this.casts.get(by);
      if (!c || c.who !== o) this.casts.set(by, (c = this.fresh(f, o)));
      c.ties[n] = { from: new THREE.Vector3(...from), to: new THREE.Vector3(...to), age: 0, worn: 0 };
      this.cry('jet', f.machine.body.localToWorld(p.copy(c.ties[n]!.from)), c);
      if (o === arena.me && c.ties.filter(Boolean).length === 1) hud.stamp('On t’agrippe', `${f.name} lance ses grappins. Trois câbles et il monte à bord`, '#ff6a4a', 2.6);
    });
    arena.on('lache', ({ by, n, why }) => {
      const c = this.casts.get(by);
      if (!c) return;
      for (const [i, tie] of c.ties.entries()) if (tie && (n < 0 || n === i)) {
        this.cry('lache', c.who.machine.body.localToWorld(p.copy(tie.to)), c);
        c.ties[i] = null;
      }
      const cause = { scie: 'la scie l’a coupé', sprint: 'il a sprinté', equipage: 'son équipage l’a décroché', tir: 'une balle l’a coupé', loin: 'trop loin', fini: '' }[why];
      if (c.by === arena.me && cause) this.say(`Un câble lâche : ${cause}`, 2);
      if (c.who === arena.me && cause) this.say('Un câble de moins !', 1.6);
      if (n < 0) this.casts.delete(by);
    });
    arena.on('cisaille', ({ by, n, worn }) => {
      const tie = this.casts.get(by)?.ties[n];
      if (tie) tie.worn += worn;
    });
    arena.on('amarre', (data) => this.tieUp(data));
    arena.on('moral', ({ by, moral, grip }) => {
      const b = this.bouts.find((o) => o.by.id === by);
      if (!b || b.who.local) return;
      b.moral = moral;
      for (const i of [0, 1] as const) if (grip[i] >= 1 && !b.leaking[i]) this.open(b, i);
      b.grip = grip;
      b.leaking = [grip[0] >= 1, grip[1] >= 1];
    });
    arena.on('chute', ({ who, unit, captain, how }) => {
      const f = arena.fighter(who);
      const b = f && this.of(f);
      // Tombé pendant que les treuils tirent : c'est un accident, pas la mêlée.
      if (!b || b.end || b.t < RIXE.winch || b.fallen.has(unit)) return;
      b.fallen.add(unit);
      const side = f === b.by ? 0 : 1;
      const fell = units.find(unit);
      if (f.local && fell && fell.kind !== 'capitaine' && !b.spent.has(unit)) b.dazed.push({ id: unit, kind: fell.kind, left: RIXE.again, f });
      if (captain) {
        b.back[side] = RIXE.back;
        const u = units.find(unit);
        this.cry('capitaine', u ? u.p : f.machine.body.position, b);
      }
      const calm = side ? 1 : RIXE.daring.loss[b.bold ? 1 : 0] * Math.min(1, RIXE.daring.crowd / Math.max(1, Math.min(...b.crew))) ** 0.8;
      if (b.who.local) this.lose(b, side, calm * (captain ? RIXE.captain + (b.crew[side] ? 0 : RIXE.alone) : (RIXE.crew / Math.max(RIXE.least, b.crew[side])) * (how === 'bord' ? RIXE.splash : 1)));
    });
    arena.on('tour', ({ by, of, side, much, good }) => {
      const b = this.bouts.find((o) => o.by.id === by);
      if (!b || b.end) return;
      this.cry(good ? 'tour' : 'rate', units.where(b.valves[side], q), b);
      if (!b.who.local) return;
      const f = side ? b.who : b.by;
      const was = b.grip[side];
      b.grip[side] = THREE.MathUtils.clamp(was + (of === f.id ? -much * RIXE.turn.close : much), 0, 1);
      if (b.grip[side] >= 1 && !b.leaking[side]) this.open(b, side);
      if (b.leaking[side] && b.grip[side] < 0.5) b.leaking[side] = false;
      b.told = 0;
    });
    arena.on('carre', ({ by, side }) => {
      const b = this.bouts.find((o) => o.by.id === by);
      if (b && !b.end) this.stand(b, side);
    });
    arena.on('rancon', ({ by, who, purse }) => {
      const f = arena.fighter(who);
      if (!f?.local || !purse) return;
      f.evolution.recover(purse);
      if (f === arena.me) this.say(`Tu l’as retourné ! Il te laisse ${Math.round(purse)} t et s’enfuit`, 4, '#ffb04a');
    });
    arena.on('reddition', ({ by, won, why }) => {
      const b = this.bouts.find((o) => o.by.id === by);
      if (b && !b.end) this.surrender(b, won, why);
    });
    arena.on('sort', ({ by, who, what, pieces, stake }) => {
      const b = this.bouts.find((o) => o.by.id === by || o.who.id === by);
      if (b?.end && !b.end.fate) this.decide(b, arena.fighter(by)!, arena.fighter(who)!, what, pieces, stake);
    });
    arena.on('prise', (d) => this.reward(d));
    // Quelqu'un explose ou s'en va : plus rien ne les tient.
    for (const name of ['down', 'gone', 'reborn'] as const) arena.on(name, ({ who }) => {
      for (const [by, c] of this.casts) if (by === who || c.who.id === who) this.casts.delete(by);
      for (const b of [...this.bouts]) if (b.by.id === who || b.who.id === who) this.close(b, false);
    });
    arena.remember('abordage', {
      world: {
        save: () => this.bouts.filter((b) => !b.end).map((b) => ({ by: b.by.id, who: b.who.id, t: b.t, bold: b.bold, far: b.far, start: b.start, berths: b.berths, floor: b.floor, moral: b.moral, grip: b.grip, crew: b.crew })),
        load: (list: never) => {
          for (const o of (Array.isArray(list) ? list : []) as { by: number; who: number; t: number; bold: boolean; far: boolean; start: [Berth, Berth]; berths: [Berth, Berth]; floor: Floor; moral: [number, number]; grip: [number, number]; crew: [number, number] }[]) {
            this.tieUp(o);
            const b = this.bouts.find((x) => x.by.id === o.by);
            if (b) Object.assign(b, { t: o.t, start: o.start, moral: o.moral, grip: o.grip, leaking: [o.grip[0] >= 1, o.grip[1] >= 1], crew: o.crew });
          }
        },
      },
    });
  }

  begin() {
    for (const b of this.bouts) {
      b.by.machine.berth = b.who.machine.berth = null;
      this.fold(b);
    }
    this.casts.clear();
    this.bouts.length = 0;
    this.rest.clear();
    this.mercy.clear();
  }

  // ------------------------------------------------------------ Ce que les autres demandent

  /** L'abordage où cette machine est prise, s'il y en a un. */
  of(f: Fighter) {
    for (const b of this.bouts) if (b.by === f || b.who === f) return b;
    return null;
  }
  side(b: Bout, f: Fighter): 0 | 1 {
    return f === b.by ? 0 : 1;
  }
  other(b: Bout, f: Fighter) {
    return f === b.by ? b.who : b.by;
  }
  /** Qui lance ses grappins sur elle. */
  against(f: Fighter) {
    for (const c of this.casts.values()) if (c.who === f) return c;
    return null;
  }
  /** Prise dans un abordage, d'un côté ou de l'autre, dès le premier crochet planté. */
  gripped(f: Fighter) {
    if (this.of(f)) return true;
    for (const c of this.casts.values()) if ((c.who === f || c.by === f) && c.ties.some((o) => o && o.age > CAST.flight)) return true;
    return false;
  }
  /** Qui elle veut aborder. */
  hunting(f: Fighter) {
    return this.casts.get(f.id)?.who ?? null;
  }
  /** On se bat vraiment : passerelles posées, personne n'a encore gagné. */
  fighting(b: Bout) {
    return !b.end && b.t > RIXE.winch + RIXE.fall;
  }
  human(f: Fighter) {
    return f === this.combat.stage.arena.me && f.local && !this.auto();
  }
  reach(f: Fighter, o: Fighter) {
    return CAST.reach + CAST.reachByScale * Math.max(f.machine.plan.u, o.machine.plan.u);
  }
  /** Secondes avant de pouvoir relancer. */
  resting(f: Fighter) {
    return Math.max(0, this.rest.get(f.id) ?? 0);
  }

  /** « À l'abordage ! » Rend la raison du refus, ou rien si l'ordre est parti. */
  order(f: Fighter, target?: Fighter | null): string {
    const { arena } = this.combat.stage;
    if (!f.local || !f.alive || !this.combat.running()) return 'Pas maintenant';
    if (this.of(f)) return 'Tu es déjà amarré';
    if (this.resting(f) > 0) return `Les tambours se rembobinent encore ${Math.ceil(this.resting(f))} s`;
    if (hidden(f)) return 'Remonte d’abord du sable';
    if (this.combat.of(f).safe > 0) return 'Attends la fin de ton abri';
    const near = arena.foes(f).filter((o) => this.takable(o) && this.units.gap(f, o) < 320);
    // Celle qui est à genoux d'abord : c'est elle qu'on aborde.
    const prey = target ?? near.find((o) => this.combat.knees.of(o) && this.units.gap(f, o) < 160) ?? near[0];
    if (!prey || !this.takable(prey)) return 'Personne à aborder dans les parages';
    if (this.casts.get(f.id)?.who !== prey) {
      this.drop(f);
      this.casts.set(f.id, this.fresh(f, prey));
    }
    return '';
  }
  private takable(o: Fighter) {
    return o.alive && !this.of(o) && !hidden(o) && this.combat.of(o).safe <= 0;
  }
  private fresh(by: Fighter, who: Fighter): Cast {
    return { by, who, ties: [null, null, null], wait: 0.4, throws: 0, left: CAST.patience };
  }
  /** Renonce : les câbles se rembobinent. */
  drop(f: Fighter) {
    const c = this.casts.get(f.id);
    if (!c) return;
    if (c.throws) this.rest.set(f.id, CAST.rest);
    if (c.ties.some(Boolean)) this.combat.stage.arena.tell('lache', { by: f.id, who: c.who.id, n: -1, why: 'fini' });
    this.casts.delete(f.id);
  }

  // ------------------------------------------------------------ Prêté aux équipages

  planks(f: Fighter, o: Fighter) {
    const b = this.of(f);
    if (!b || this.other(b, f) !== o || b.end) return null;
    return b.t > RIXE.winch + RIXE.fall ? b.planks : NONE;
  }
  valve(f: Fighter) {
    const b = this.of(f);
    return b && !b.end && !b.far && b.t > RIXE.winch ? b.valves[this.side(b, f)] : null;
  }
  private hooked: Spot = { host: 0, deck: 0, x: 0, y: 0, z: 0 };
  hook(u: Person) {
    const tie = this.nearTie(u);
    if (!tie) return null;
    const { hooked } = this;
    hooked.host = u.owner.id;
    [hooked.x, hooked.y, hooked.z] = [tie.to.x, tie.to.y, tie.to.z];
    return hooked;
  }
  private nearTie(u: Person) {
    const c = this.against(u.owner);
    if (!c) return null;
    let [best, least]: [Tie | null, number] = [null, Infinity];
    for (const tie of c.ties) {
      if (!tie || tie.age < CAST.flight) continue;
      const d = u.owner.machine.body.localToWorld(p.copy(tie.to)).distanceTo(u.p);
      if (d < least) [best, least] = [tie, d];
    }
    return best;
  }
  pry(u: Person) {
    const tie = this.nearTie(u);
    // À genoux, tout le monde est encore par terre : on tape moins fort.
    if (tie) tie.worn += CAST.pry * (this.combat.knees.of(u.owner) ? 0.5 : 1) * (u.kind === 'abordeur' ? 1.4 : 1);
  }
  steer(u: Person, dt: number) {
    const b = this.of(u.owner);
    if (!b || !this.human(u.owner)) return false;
    return this.pilot(u, dt, b);
  }
  think(u: Person, host: Fighter) {
    const b = this.of(u.owner);
    if (b) think(this, u, host, b);
  }
  stature(f: Fighter) {
    const b = this.of(f);
    return b?.platforms.length ? b.floor.tall : null;
  }
  melee(f: Fighter, foe?: Person) {
    const b = this.of(f);
    if (!b || b.end) return null;
    // Un capitaine conduit à la main se bat bien mieux qu'un robot : en face, on ne le ménage pas.
    return foe?.kind === 'capitaine' && this.vivid(foe.owner) ? HARD : RIXE;
  }
  /** De combien portent les coups donnés à `foe` : le plus faible des deux camps tape plus juste, dos au mur. */
  tilt(foe: Person) {
    const b = this.of(foe.owner);
    if (!b || b.end) return 1;
    const mine = this.other(b, foe.owner);
    const { might, crew, least, most } = RIXE.even;
    const dare = mine === b.by ? RIXE.daring.blow[b.bold ? 1 : 0] : 1;
    const weigh = (f: Fighter) => MIGHT[f.evolution.size] * f.evolution.stats.might;
    let [us, them] = [0, 0];
    for (const u of this.units.all) if (u.alive) {
      if (u.owner === mine) us++;
      else if (u.owner === foe.owner) them++;
    }
    return dare * THREE.MathUtils.clamp((weigh(foe.owner) / weigh(mine)) ** might * (Math.max(1, them) / Math.max(1, us)) ** crew, least, most);
  }
  /** Conduit par quelqu'un, ici ou ailleurs. */
  private vivid(f: Fighter) {
    return f.local ? this.human(f) : !f.bot;
  }
  lost(u: Person, how: 'coup' | 'bord') {
    const b = this.of(u.owner);
    if (!b || b.end || b.far || b.fallen.has(u.id)) return;
    this.combat.stage.arena.tell('chute', { who: u.owner.id, unit: u.id, captain: u.kind === 'capitaine', how });
  }

  /** Le capitaine de ce camp, s'il est debout. */
  /** A-t-il un mécano debout chez lui, pour soigner son capitaine ? */
  medic(f: Fighter) {
    return this.units.all.some((u) => u.owner === f && u.kind === 'mecano' && u.alive && u.at.host === f.id && u.mode !== Mode.sand);
  }

  /** Le mécano soigne son capitaine quand celui-ci se tient près de lui. Faux s'il est trop loin, ou indemne. */
  heal(u: Person, dt: number) {
    const chief = this.of(u.owner) && this.captain(u.owner);
    if (!chief || chief.life >= chief.full || chief.p.distanceTo(u.p) > RIXE.care * u.tall) return false;
    chief.life = Math.min(chief.full, chief.life + chief.full * RIXE.heal * dt);
    return true;
  }

  captain(f: Fighter) {
    for (const u of this.units.all) if (u.owner === f && u.kind === 'capitaine' && u.alive) return u;
    return null;
  }

  // ------------------------------------------------------------ Le temps qui passe

  update(dt: number) {
    for (const [id, left] of this.rest) this.rest.set(id, left - dt);
    if (!this.combat.running()) {
      // Partie finie, ou page qui revient dans la sienne : on fige, sans rien rompre.
      for (const c of [...this.casts.values()]) if (c.by.local) this.drop(c.by);
      for (const b of this.bouts) this.hold(b);
      return;
    }
    for (const c of [...this.casts.values()]) this.haul(c, dt);
    for (const b of [...this.bouts]) this.fight(b, dt);
  }

  // ------------------------------------------------------------ Acte 2 : les grappins

  private haul(c: Cast, dt: number) {
    const { by, who, ties } = c;
    const { arena } = this.combat.stage;
    const gap = this.units.gap(by, who);
    const reach = this.reach(by, who);
    let held = 0;
    for (const tie of ties) if (tie) {
      const before = tie.age;
      tie.age += dt;
      if (before < CAST.flight && tie.age >= CAST.flight) {
        this.cry('mord', who.machine.body.localToWorld(p.copy(tie.to)), c);
        who.machine.jolt(-2);
      }
      if (tie.age > CAST.flight) held++;
    }
    // La victime use les câbles : c'est chez elle qu'on compte.
    if (who.local && held) {
      const { machine } = who;
      const saw = machine.evolution.pieces.has('scie') && !this.combat.knees.of(who);
      for (const [n, tie] of ties.entries()) {
        if (!tie || tie.age < CAST.flight) continue;
        // La scie et le sprint s'en prennent à un câble à la fois.
        const first = ties.findIndex((o) => o && o.age > CAST.flight) === n;
        const wear = (machine.sprinting && first ? CAST.sprint : 0) + (saw && first ? CAST.saw : 0);
        tie.worn += wear * dt;
        if (tie.worn >= 1) arena.tell('lache', { by: by.id, who: who.id, n, why: machine.sprinting && first ? 'sprint' : saw && first ? 'scie' : 'equipage' });
      }
      // Les treuils tirent déjà un peu.
      if (gap > 3 && !machine.berth) {
        const [dx, dz] = [by.machine.position.x - machine.position.x, by.machine.position.z - machine.position.z];
        const d = Math.hypot(dx, dz) || 1;
        machine.position.x += (dx / d) * 1.4 * held * dt;
        machine.position.z += (dz / d) * 1.4 * held * dt;
      }
    }
    if (!by.local) return;
    c.left -= dt;
    if (!by.alive || !this.takable(who) || hidden(by) || c.left <= 0 || gap > 330) {
      if (by === arena.me && c.left <= 0) this.say('Tu n’as pas réussi à l’approcher', 2.4);
      return this.drop(by);
    }
    if (held && gap > reach * CAST.snap) {
      arena.tell('lache', { by: by.id, who: who.id, n: ties.findIndex(Boolean), why: 'loin' });
      return;
    }
    const steady = !by.machine.busy && !who.machine.busy && by.machine.air < 1 && who.machine.air < 1;
    if (held >= CAST.need) {
      if (steady && ties.every((o) => o && o.age > CAST.flight + 0.35)) this.lash(c);
      return;
    }
    if (gap > reach || !steady || (c.wait -= dt) > 0) return;
    if (c.throws >= CAST.tries) {
      if (by === arena.me) this.say('Plus de câble : tes tambours se rembobinent', 2.6);
      return this.drop(by);
    }
    const n = ties.findIndex((o) => !o);
    if (n < 0) return;
    c.wait = this.combat.knees.of(who) ? CAST.brisk : CAST.every;
    c.throws++;
    c.left = Math.max(c.left, 12);
    arena.tell('jet', { by: by.id, who: who.id, n, from: this.drum(by, who, n), to: this.bite(by, who, n) });
  }

  /** Le tambour n° `n` : trois, le long du flanc qui regarde l'autre. */
  private drum(f: Fighter, o: Fighter, n: number): [number, number, number] {
    const { machine: m } = f;
    const { w, l, h } = m.plan;
    const side = Math.sign((o.machine.position.x - m.position.x) * Math.cos(m.yaw) - (o.machine.position.z - m.position.z) * Math.sin(m.yaw)) || 1;
    return this.skin(m, side * w * 0.46, (n - 1) * l * 0.28, h);
  }
  /** Où le crochet mord : du vrai fer, au bord du pont d'en face. */
  private bite(f: Fighter, o: Fighter, n: number): [number, number, number] {
    return this.drum(o, f, n);
  }
  /** Le haut de la tôle à cet endroit de la caisse. */
  private skin(m: Fighter['machine'], x: number, z: number, h: number): [number, number, number] {
    let y = 0;
    for (const k of [1, 0.88, 0.76, 0.62]) {
      const top = m.relief?.height('top', x * k, z);
      if (top === undefined || top === null || !Number.isFinite(top)) continue;
      return [round(x * k), round(top), round(z)];
    }
    y = h * 0.4;
    return [round(x), round(y), round(z)];
  }

  // ------------------------------------------------------------ Amarrés

  /** Les trois câbles tiennent : on calcule une fois pour toutes où tout le monde se pose. */
  private lash({ by, who }: Cast) {
    const { arena, terrain } = this.combat.stage;
    // Personne de vivant à moins de tant de mètres : inutile de le jouer pour de vrai.
    const seen = arena.fighters.some((f) => !f.bot && (f === by || f === who || f.machine.position.distanceTo(who.machine.position) < RIXE.far));
    arena.tell('amarre', { by: by.id, who: who.id, bold: !this.combat.knees.of(who), far: !seen, ...settle(by.machine, who.machine, terrain.obstacles) });
  }

  private tieUp({ by, who, bold, far, berths: to, floor }: { by: number; who: number; bold: boolean; far: boolean; berths: [Berth, Berth]; floor: Floor }) {
    const { arena, hud } = this.combat.stage;
    const [f, o] = [arena.fighter(by), arena.fighter(who)];
    const ties = this.casts.get(by)?.ties.filter((x) => !!x) ?? [];
    this.casts.delete(by);
    if (!f?.alive || !o?.alive || this.of(f) || this.of(o)) return;
    // Celui qui abordait quelqu'un d'autre a d'autres soucis.
    if (o.local) this.drop(o);
    for (const x of [f, o]) for (const c of [...this.casts.values()]) if (c.who === x && c.by.local) this.drop(c.by);
    const pose = ({ machine: m }: Fighter): Berth => [m.position.x, m.position.z, m.yaw];
    const crew = (x: Fighter) => this.units.aboard(x).total + this.units.queue(x).length;
    const { start } = RIXE;
    const b: Bout = {
      by: f, who: o, t: 0, bold, far, start: [pose(f), pose(o)], berths: to, floor, platforms: [], ties,
      ...fixtures(floor, by, who),
      moral: [bold ? start.bold : start.attack, bold ? start.standing : start.kneeling],
      grip: [0, 0], leaking: [false, false], weak: this.force(f) < this.force(o) ? 0 : 1, stood: false, rage: 0, crew: [crew(f), crew(o)], back: [0, 0], fallen: new Set(), dazed: [], spent: new Set(),
      roll: RIXE.dice[0] + Math.random() * (RIXE.dice[1] - RIXE.dice[0]), told: 0, mute: 0, end: null,
    };
    this.bouts.push(b);
    for (const x of [f, o]) {
      const m = x.machine;
      m.manual = m.destination = m.facing = null;
      m.calm();
      if (x.local) this.units.retreat(x);
      this.combat.of(x).push.set(0, 0, 0);
    }
    this.cry('treuil', o.machine.body.position, b);
    if (f === arena.me) hud.stamp('Amarrés', `Les treuils tirent. Prépare-toi à passer chez ${o.name}`, '#ff8a3c', 2.6);
    else if (o === arena.me) hud.stamp('Abordage', `${f.name} s’amarre à toi. Défends ton pont`, '#ff6a4a', 2.6);
    else this.combat.board.tell(f, ' aborde ', o);
  }

  private fight(b: Bout, dt: number) {
    const { by, who } = b;
    const { arena } = this.combat.stage;
    const before = b.t;
    b.t += dt;
    this.hold(b);
    if (arena.fighter(by.id) !== by || arena.fighter(who.id) !== who) return this.close(b, false);
    const { winch, fall } = RIXE;
    if (!b.far && !b.platforms.length && b.t >= winch - 0.6) this.unfold(b);
    if (before < winch && b.t >= winch) this.cry('treuil', who.machine.body.position, b);
    if (before < winch + fall && b.t >= winch + fall) {
      this.cry('passerelle', who.machine.body.position, b);
      if (by.local && !b.far) this.units.board(by, who);
    }
    if (b.end) return this.settle(b, dt);
    b.rage = Math.max(0, b.rage - dt);
    // En face, plus personne au bout du fil : on lui laisse le temps de revenir, puis les câbles lâchent.
    b.mute = by.away || who.away ? b.mute + dt : 0;
    if (b.mute > RIXE.mute || b.t > winch + RIXE.most + 8) {
      const { me } = arena;
      if (b.mute && (by === me || who === me)) this.say(`${this.other(b, me).name} a perdu sa connexion : les câbles lâchent`, 4);
      this.close(b, false);
      return this.apart(by, who, 9);
    }
    if (b.far) {
      if (who.local && b.t > b.roll) this.dice(b);
      return;
    }
    // Chacun fait sortir son capitaine.
    for (const f of [by, who]) {
      const i = this.side(b, f);
      b.back[i] = Math.max(0, b.back[i] - dt);
      if (!f.local || b.t < winch - 0.6 || b.back[i] > 0 || this.units.all.some((u) => u.owner === f && u.kind === 'capitaine' && u.life > -900)) continue;
      const u = this.units.hire(f, 'capitaine', this.human(f) ? 1 : [0.72, 0.9, 1.05][this.level(f)]);
      if (this.human(f)) this.cry('releve', u.p, b);
    }
    // Les assommés reviennent, un peu moins vaillants.
    for (const o of [...b.dazed]) {
      if ((o.left -= dt) > 0) continue;
      b.dazed.splice(b.dazed.indexOf(o), 1);
      // Jeté dans le sable, il est peut-être remonté tout seul.
      if (!o.f.alive || this.units.find(o.id)?.alive) continue;
      const u = this.units.hire(o.f, o.kind);
      u.life = u.full * RIXE.groggy;
      b.spent.add(u.id);
    }
    // Un capitaine dans le sable ne remonte pas en courant : il ressort par sa trappe.
    for (const u of this.units.all) if (u.kind === 'capitaine' && u.owner.local && (u.owner === by || u.owner === who) && u.alive && u.mode === Mode.sand) this.units.remove(u);
    if (who.local) this.count(b, dt);
  }

  level(f: Fighter): 0 | 1 | 2 {
    const seat = this.combat.stage.arena.setup.seats.find((s) => s.id === f.id) as { level?: 0 | 1 | 2 } | undefined;
    return seat?.level ?? 1;
  }

  /** Les treuils, puis une lente dérive : elles restent soudées l'une à l'autre. */
  private hold(b: Bout) {
    const k = smooth(Math.min(1, b.t / RIXE.winch));
    const run = Math.max(0, b.t - RIXE.winch) * 0.06;
    const [, , way] = b.berths[1];
    const [ox, oz] = [Math.sin(way) * run, Math.cos(way) * run];
    for (const [i, f] of [b.by, b.who].entries()) {
      const [from, to] = [b.start[i], b.berths[i]];
      const m = f.machine;
      m.berth ??= { x: 0, z: 0, yaw: 0 };
      m.berth.x = from[0] + (to[0] - from[0]) * k + ox;
      m.berth.z = from[1] + (to[1] - from[1]) * k + oz;
      m.berth.yaw = from[2] + wrap(to[2] - from[2]) * k;
    }
    for (const o of b.platforms) o.move(ox, oz);
  }

  /** Les flancs touchent leurs béquilles : tout le monde passe du fouillis de sa machine au plancher. */
  private unfold(b: Bout) {
    b.platforms = [new Platform(b.floor, 0), new Platform(b.floor, 1)];
    this.hold(b);
    for (const [i, f] of [b.by, b.who].entries()) this.units.lodge(f, b.platforms[i].deck, b.platforms[i].door);
  }
  /** Et chacun retrouve sa machine. */
  /** Les flancs remontent, de 0 à 1 : juste avant que chacun reparte, et pas avant que les gens soient rentrés. */
  lifting(b: Bout) {
    const { end } = b;
    if (!end || (end.won && !end.fate)) return 0;
    return THREE.MathUtils.clamp((end.t - (end.won ? 0 : REPEL - 1.1)) / 1.1, 0, 1);
  }
  /** Rentré par la porte de sa cloison pendant que le plancher remonte. */
  private indoors(u: Person) {
    for (const b of this.bouts) if (b.end && !b.far && (u.owner === b.by || u.owner === b.who) && this.lifting(b) > 0.12) return true;
    return false;
  }
  /** Relâchée il y a peu : les robots la laissent souffler. */
  spared(f: Fighter) {
    return (this.mercy.get(f.id) ?? 0) > this.combat.stage.time;
  }

  private fold(b: Bout) {
    if (!b.platforms.length) return;
    b.platforms = [];
    for (const f of [b.by, b.who]) this.units.lodge(f, null);
  }

  // ------------------------------------------------------------ Le moral : chez l'abordé

  private lose(b: Bout, side: 0 | 1, much: number) {
    b.moral[side] = Math.max(0, b.moral[side] - much);
    b.told = 0;
  }

  private count(b: Bout, dt: number) {
    const { arena } = this.combat.stage;
    if (!this.fighting(b)) return;
    // Remonté à bord, il peut retomber, et ça coûte encore.
    for (const u of this.units.all) if (u.alive && u.mode === Mode.deck && b.fallen.has(u.id)) b.fallen.delete(u.id);
    for (const i of [0, 1] as const) {
      const f = i ? b.who : b.by;
      const { tall } = b.floor;
      this.units.where(b.valves[i], q);
      let [foes, own] = [0, 0];
      for (const u of this.units.all) {
        if (!u.alive || u.at.host !== f.id || u.mode !== Mode.deck || u.p.distanceTo(q) > 2.1 * tall) continue;
        if (u.owner !== f && u.kind !== 'pillard') foes += u.kind === 'capitaine' ? 1.5 : 1;
        else if (u.owner === f && u.kind !== 'pillard') own += u.kind === 'capitaine' ? 1.5 : 0.7;
      }
      const was = b.grip[i];
      const push = foes - own;
      if (push > 0.2) b.grip[i] = Math.min(1, was + (dt / RIXE.valve) * Math.min(2, 0.5 + push * 0.5));
      else if (!foes) b.grip[i] = Math.max(0, was - (dt / RIXE.valve) * (own ? 0.7 : 0.12));
      if (b.grip[i] >= 1 && !b.leaking[i]) this.open(b, i);
      if (b.leaking[i] && b.grip[i] < 0.5) b.leaking[i] = false;
      if (b.leaking[i]) b.moral[i] -= RIXE.leak * dt;
      if (b.t > RIXE.tired) b.moral[i] -= RIXE.weary * dt;
      b.moral[i] = Math.max(0, b.moral[i]);
    }
    if (!b.stood && b.moral[b.weak] < RIXE.stand.at && b.moral[b.weak] > 0) arena.tell('carre', { by: b.by.id, who: b.who.id, side: b.weak });
    if ((b.told -= dt) <= 0) {
      b.told = 0.25;
      const cut = (n: number) => Math.round(n * 100) / 100;
      arena.tell('moral', { by: b.by.id, who: b.who.id, moral: [cut(b.moral[0]), cut(b.moral[1])], grip: [cut(b.grip[0]), cut(b.grip[1])] });
    }
    const [a, v] = b.moral;
    // À égalité, celui qui est chez lui tient.
    if (a <= 0 || v <= 0 || b.t - RIXE.winch > RIXE.most) arena.tell('reddition', { by: b.by.id, who: b.who.id, won: a > v, why: a > 0 && v > 0 ? 'temps' : b.leaking[a > v ? 1 : 0] ? 'vanne' : 'moral' });
  }

  /** Le va-tout du plus faible : ses assommés ressortent, son capitaine retrouve ses forces. */
  private stand(b: Bout, side: 0 | 1) {
    if (b.stood) return;
    b.stood = true;
    b.rage = RIXE.stand.lasts;
    const f = side ? b.who : b.by;
    if (b.who.local) {
      b.moral[side] = Math.min(100, b.moral[side] + RIXE.stand.heart);
      b.told = 0;
    }
    if (f.local) {
      for (const o of b.dazed) if (o.f === f) o.left = Math.min(o.left, 0.3 + Math.random() * 0.8);
      b.back[side] = Math.min(b.back[side], 0.6);
      const chief = this.captain(f);
      if (chief) chief.life = chief.full;
    }
    this.cry('carre', f.machine.body.position, b);
    const { me } = this.combat.stage.arena;
    if (f === me) this.combat.stage.hud.stamp('Dernier carré', 'Tes gens ressortent tous d’un coup. C’est maintenant ou jamais', '#ffcf7a', 2.8);
    else if (this.other(b, f) === me) this.combat.stage.hud.stamp('Dernier carré', `${f.name} joue son va-tout : tiens bon`, '#ff6a4a', 2.6);
  }
  /** Un coup de volant, à la main. */
  crank(b: Bout, side: 0 | 1, much: number, good: boolean) {
    if (!this.fighting(b)) return;
    this.combat.stage.arena.tell('tour', { by: b.by.id, who: b.who.id, of: this.combat.stage.arena.me.id, side, much, good });
  }

  /** La vanne est grande ouverte : la chaudière se vide. */
  private open(b: Bout, side: 0 | 1) {
    const f = side ? b.who : b.by;
    b.leaking[side] = true;
    if (b.who.local) this.lose(b, side, RIXE.valveCost);
    this.cry('vanne', this.units.where(b.valves[side], q), b);
    const { me } = this.combat.stage.arena;
    if (f === me) this.say('Ta vanne est ouverte : ton moral s’effondre. Va la refermer', 3, '#ff6a4a');
    else if (this.other(b, f) === me) this.say('Sa chaudière se vide : tiens la vanne', 2.6);
  }

  // ------------------------------------------------------------ Aux dés, entre robots

  /** Ce que pèse un camp, équipage et capitaine compris. */
  force(f: Fighter) {
    let sum = 2 * [0.8, 1, 1.2][this.level(f)];
    for (const u of this.units.all) if (u.owner === f && u.alive && u.kind !== 'capitaine') sum += WORTH[u.kind];
    return sum * MIGHT[f.evolution.size] * f.evolution.stats.might;
  }
  private dice(b: Bout) {
    const [a, v] = [this.force(b.by) * b.moral[0], this.force(b.who) * b.moral[1]].map((n) => n ** RIXE.odds);
    this.combat.stage.arena.tell('reddition', { by: b.by.id, who: b.who.id, won: Math.random() < a / (a + v), why: 'moral' });
  }

  // ------------------------------------------------------------ Le vaincu, et ce qu'on en fait

  private surrender(b: Bout, won: boolean, why: NonNullable<Bout['end']>['why']) {
    const { arena, hud } = this.combat.stage;
    const [winner, loser] = won ? [b.by, b.who] : [b.who, b.by];
    b.end = { won, why, t: 0, fate: null, pieces: [], stake: 1, settled: false };
    if (b.far) for (const f of [winner, loser]) if (f.local) for (const u of [...this.units.all]) if (u.owner === f && u.alive && Math.random() < (f === loser ? 0.5 : 0.2)) this.units.remove(u);
    for (const f of [winner, loser]) {
      // Plus personne ne frappe personne : on relève les blessés et on compte les sacs.
      const vital = this.combat.of(f);
      vital.safe = Math.max(vital.safe, RIXE.choice + 1);
      if (f.local) this.units.recall(f);
    }
    this.cry(winner === arena.me ? 'gagne' : loser === arena.me ? 'perd' : 'vanne', loser.machine.body.position, b);
    const because = why === 'vanne' ? 'la chaudière est vide' : why === 'temps' ? 'le temps a joué contre lui' : 'plus personne ne veut se battre';
    if (winner === arena.me) hud.stamp(won ? 'Elle se rend' : 'Repoussé', `${loser.name} : ${because}`, '#ffcf7a', 2.6);
    else if (loser === arena.me) hud.stamp(won ? 'Tu te rends' : 'Repoussé', why === 'vanne' ? `${winner.name} a vidé ta chaudière` : why === 'temps' ? `${winner.name} a tenu plus longtemps que toi` : `${winner.name} a brisé le moral de ton équipage`, '#ff6a4a', 3.4);
    else this.combat.board.tell(winner, won ? ' prend le pont de ' : ' repousse ', loser);
  }

  /** Les trois pièces qui serviraient le plus à `by` : une légendaire d'abord, puis celles de sa voie. */
  spoils(loser: Fighter, by: Fighter): PieceId[] {
    const order = by.evolution.leaning;
    const rank = (id: PieceId) => (PIECES[id].rarity === 'legendaire' ? -2 : order.indexOf(pathOf(id) ?? order[4])) + (by.evolution.trophies.has(id) ? 20 : id === 'mitrailleuse' ? 10 : 0);
    return [...loser.evolution.pieces.keys()].filter((id) => stealable(loser, id)).sort((x, y) => rank(x) - rank(y)).slice(0, 3);
  }

  /** Ce que donnerait l'enrôlement : des gens, des places, et de la coque. */
  muster(by: Fighter, stake: number) {
    const places = Math.min(SPOILS.quarters[stake], SPOILS.most - by.evolution.quarters);
    return { places, crew: Math.min(SPOILS.crew[stake], this.units.aboard(by).free + places), weld: Math.min(SPOILS.weld[stake], Math.max(0, 1 - by.hull / by.sturdy)) };
  }

  /** Au tuto, la leçon décide de ce que fait le robot. */
  lesson: Fate | null = null;

  /** Ce qu'un robot préfère : le mieux coté, selon ce qui lui manque. */
  private prefer(b: Bout): [Fate, PieceId[]] {
    if (this.lesson && b.by.bot) return [this.lesson, []];
    const { by, who } = b;
    const { stakes } = by.evolution;
    const spoils = this.spoils(who, by).slice(0, SPOILS.pieces[stakes.arracher]);
    const { crew, weld } = this.muster(by, stakes.enroler);
    const taste: [Fate, number][] = [
      ['devorer', 0.4 + 0.45 * stakes.devorer + (who.evolution.size >= by.evolution.size ? 0.2 : -0.3)],
      ['arracher', spoils.length ? 0.45 + 0.45 * stakes.arracher : -9],
      ['enroler', 0.25 + 0.35 * stakes.enroler + crew * 0.08 + weld * 0.7],
    ];
    const [[what]] = taste.map(([k, v]) => [k, v + Math.random() * 0.8] as const).sort((x, y) => y[1] - x[1]);
    return [what, what === 'arracher' ? spoils : []];
  }

  /** Le vainqueur a choisi. Chez lui seulement. */
  choose(b: Bout, what: Fate, pieces: PieceId[] = []) {
    if (!b.end?.won || b.end.fate || !b.by.local) return;
    this.combat.stage.arena.tell('sort', { by: b.by.id, who: b.who.id, what, pieces, stake: b.by.evolution.stakes[what] });
  }

  private settle(b: Bout, dt: number) {
    const end = b.end!;
    end.t += dt;
    if (!end.won) {
      if (end.t > REPEL) this.repel(b);
      return;
    }
    if (!end.fate) {
      if (!b.by.local) return void (end.t > RIXE.choice + 6 && this.close(b, true));
      const wait = this.human(b.by) ? RIXE.choice : 1.6;
      if (end.t < wait) return;
      this.choose(b, ...this.prefer(b));
      return;
    }
    if (end.t > 1.1) this.close(b, true);
  }

  private decide(b: Bout, winner: Fighter, loser: Fighter, what: Fate, pieces: PieceId[], stake: number) {
    const end = b.end!;
    Object.assign(end, { fate: what, pieces, stake, t: 0 });
    if (winner.local) winner.evolution.settle(what);
    const { arena, hud } = this.combat.stage;
    const name = pieces.map((id) => PIECES[id].name).join(', ');
    if (loser === arena.me) hud.stamp({ devorer: 'Dévoré', arracher: 'Dépouillé', enroler: 'Déserté' }[what], what === 'devorer' ? `${winner.name} mange ta machine` : what === 'arracher' ? `${winner.name} t’arrache : ${name}` : `Ton équipage passe chez ${winner.name}`, '#ff6a4a', 3.2);
    else if (winner !== arena.me) this.combat.board.tell(winner, what === 'devorer' ? ' dévore ' : what === 'arracher' ? ' dépouille ' : ' prend l’équipage de ', loser);
  }

  /** Les passerelles se relèvent, chacun repart de son côté. */
  private close(b: Bout, done: boolean) {
    const i = this.bouts.indexOf(b);
    if (i < 0) return;
    this.fold(b);
    this.bouts.splice(i, 1);
    const { arena } = this.combat.stage;
    const [f, o] = [b.by, b.who];
    this.rest.set(f.id, CAST.rest);
    for (const x of [f, o]) {
      const { machine: m } = x;
      if (m.berth) {
        m.position.set(m.berth.x, 0, m.berth.z);
        if (m.puppet) Object.assign(m.puppet, { x: m.berth.x, z: m.berth.z, yaw: m.berth.yaw, speed: 0, turn: 0 });
      }
      m.berth = null;
      m.speed = 0;
      const vital = this.combat.of(x);
      vital.safe = Math.min(vital.safe, x === f ? 2 : RIXE.shelter);
      if (!x.local) continue;
      for (const u of this.units.all) if (u.owner === x && u.kind === 'capitaine') this.units.remove(u);
      if (x.alive) this.units.recall(x);
    }
    if (!done || !b.end || !f.alive || !o.alive) return;
    const { won, fate, pieces, stake } = b.end;
    if (!won) return;
    if (fate === 'devorer') {
      if (o.local) this.combat.finish(o, f.id, SPOILS.feast[stake]);
      return;
    }
    this.apart(f, o, 9);
    if (!o.local) return;
    // Il a perdu, mais il vit : à lui de dire ce qu'il lâche.
    const gone: Hired[] = [];
    let purse = 0;
    const torn: PieceId[] = [];
    if (fate === 'arracher') {
      for (const id of pieces.length ? pieces : this.spoils(o, f).slice(0, 1)) if (stealable(o, id)) {
        o.evolution.lose(id);
        o.machine.unfit(id);
        torn.push(id);
      }
      if (torn.length) this.combat.stage.changed(o);
    } else if (fate === 'enroler') {
      const most = SPOILS.crew[stake];
      for (const u of [...this.units.all]) if (u.owner === o && u.alive && u.kind !== 'capitaine' && gone.length < most) {
        gone.push(u.kind);
        this.units.remove(u);
      }
      purse = Math.floor(o.purse * SPOILS.purse[stake]);
      o.purse -= purse;
      o.weight = Math.max(0, o.weight - purse);
    }
    if (this.combat.knees.of(o)) this.combat.knees.lift(o, RIXE.spared);
    o.hull = o.sturdy * RIXE.spared;
    this.combat.of(o).calm = 0;
    arena.tell('prise', { by: f.id, who: o.id, crew: gone, purse, pieces: torn, what: fate!, stake });
  }

  /** Le défenseur a tenu : il coupe les câbles et rejette l'autre. */
  private repel(b: Bout) {
    const { by, who } = b;
    this.close(b, true);
    this.apart(by, who, 20);
    this.combat.of(by).safe = 0;
    this.combat.of(who).safe = 4;
    this.cry('lache', by.machine.body.position, b);
    if (by.local && by.alive) {
      by.hull = Math.max(by.sturdy * 0.06, by.hull - by.sturdy * RIXE.repelled);
      this.combat.of(by).calm = 0;
      by.machine.jolt(-6);
      this.combat.knees.check(by, who.id);
    }
    if (by.local && by.alive) {
      const purse = Math.floor(by.purse * RIXE.turned.purse);
      by.purse -= purse;
      by.weight = Math.max(0, by.weight - purse);
      this.combat.stage.arena.tell('rancon', { by: by.id, who: who.id, purse });
    }
    if (who.local) {
      this.combat.knees.lift(who, RIXE.turned.hull);
      who.hull = Math.max(who.hull, who.sturdy * RIXE.turned.hull);
    }
  }

  private apart(f: Fighter, o: Fighter, force: number) {
    p.subVectors(f.machine.position, o.machine.position).setY(0).normalize();
    if (f.local) this.combat.of(f).push.addScaledVector(p, force);
    if (o.local) this.combat.of(o).push.addScaledVector(p, -force * 0.6);
  }

  private reward({ by, who, crew, purse, pieces, what, stake }: Happenings['prise']) {
    const { arena } = this.combat.stage;
    const [f, o] = [arena.fighter(by), arena.fighter(who)];
    if (!f || !o) return;
    const vital = this.combat.of(o);
    vital.safe = RIXE.shelter;
    this.mercy.set(who, this.combat.stage.time + RIXE.mercy);
    vital.foe = by;
    if (o === arena.me) this.say(`Tu es libre. Personne ne te touche pendant ${RIXE.shelter} s : file`, 4);
    if (!f.local) return;
    const mine = f === arena.me;
    if (what === 'arracher') {
      for (const id of pieces) if (stake) f.evolution.honour(id);
      else f.evolution.steal(id);
      if (pieces.length) {
        f.machine.equip();
        this.combat.stage.changed(f);
      }
      if (mine) this.say(!pieces.length ? 'Il ne restait rien à prendre' : `${pieces.map((id) => PIECES[id].name).join(', ')} : ${stake ? 'trophée' : 'à toi'}${pieces.length > 1 ? 's' : ''}`, 3.4, '#ffb04a');
      return;
    }
    // Ses gens d'abord, puis ceux qui se cachaient en bas : on ne repart jamais les mains vides.
    const { places, crew: count, weld } = this.muster(f, stake);
    f.evolution.quarters += places;
    for (let i = 0; i < count; i++) this.units.hire(f, crew[i] ?? HIDDEN[i % HIDDEN.length], SPOILS.veteran);
    f.hull = Math.min(f.sturdy, f.hull + f.sturdy * weld);
    if (purse) f.evolution.recover(purse);
    if (mine) this.say(`${count} vétéran${count > 1 ? 's' : ''} de plus à bord${weld > 0.05 ? ', et ta coque est ressoudée' : ''}`, 3.4, '#ffb04a');
  }

  /** Ce qu'une balle fait à un câble : la mitrailleuse du siège peut les couper. */
  shoot(ray: THREE.Ray, far: number) {
    const { me } = this.combat.stage.arena;
    const c = this.against(me);
    if (!c) return null;
    let best: { d: number; n: number } | null = null;
    for (const [n, tie] of c.ties.entries()) {
      if (!tie || tie.age < CAST.flight) continue;
      c.by.machine.body.localToWorld(p.copy(tie.from));
      me.machine.body.localToWorld(q.copy(tie.to));
      const off = Math.sqrt(ray.distanceSqToSegment(p, q, hitA));
      const d = hitA.distanceTo(ray.origin);
      if (off < 0.35 + d * 0.012 && d < far && (!best || d < best.d)) best = { d, n };
    }
    return best && { ...best, by: c.by.id };
  }
}
const hitA = new THREE.Vector3();
const NONE: readonly Plank[] = [];
/** Ceux qu'on trouve dans ses cales quand son pont est déjà vide. */
const HIDDEN: Hired[] = ['abordeur', 'mecano', 'tireur'];
/** Secondes entre la défaite de l'attaquant et le moment où il est rejeté. */
const REPEL = 2.4;
const HARD = { soft: RIXE.hard, fling: RIXE.fling };
const round = (n: number) => Math.round(n * 100) / 100;
