import * as THREE from 'three';
import { Copie, desserre, photo, pose, raconte, serre, type Dit, type Etat } from '../abordage/fil';
import { Abordage, ROBOTS, type Cible, type Evenement } from '../abordage/regle';
import type { Fighter, Happenings } from '../arena';
import { hidden } from '../combat/body';
import type { Combat } from '../combat/combat';
import { stealable } from '../combat/target';
import { pathOf } from '../paths';
import { PIECES, type PieceId } from '../pieces';
import type { Part } from '../stage';
import { MIGHT, RAID, type Hired } from '../units/kinds';
import type { Person, Spot } from '../units/person';
import type { Mooring, Units } from '../units/units';
import { Route, settle } from './berths';
import type { Berth, End, Fate } from './events';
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
  /** Abordée debout, sans l'avoir mise à genoux. */
  bold: boolean;
  start: [Berth, Berth];
  berths: [Berth, Berth];
  route: Route;
  until: number;
  /** Les câbles qui l'ont amarrée : ils restent tendus jusqu'au bout. */
  ties: Tie[];
  /** Équipage de chacun au départ. */
  crew: [number, number];
  /** La mêlée, une fois les treuils au bout : la vraie, ou sa copie. Rien ici si elle se joue ailleurs, entre d'autres. */
  regle: Abordage | null;
  /** Son camp 0 : moi si j'en suis, sinon l'abordé. */
  mine: Fighter;
  /** Qui la joue, écrit court : dès que ça change, on la reprend où elle en est. */
  cast: string;
  /** Ce qu'il faut raconter à l'autre page, et ce que chaque arme a touché en dernier. */
  news: Dit[];
  aims: [number[] | null, number[] | null];
  /** Ce que vise l'autre joueur, dit par sa page. */
  his: number[] | null;
  told: number;
  sent: string;
  /** Reçue d'une page qui la connaissait, quand j'arrive en cours de route. */
  saved: { e: Etat; mine: number } | null;
  /** Secondes sans nouvelles de l'un des deux joueurs. */
  mute: number;
  /** Ce que mes pillards rapportent. */
  sack?: string;
  end: { won: boolean; why: End; t: number; fate: Fate | null; pieces: PieceId[]; stake: number; settled: boolean } | null;
}

export type Cry = 'jet' | 'mord' | 'lache' | 'treuil' | 'gagne' | 'perd';

const smooth = (t: number) => t * t * (3 - 2 * t);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const p = new THREE.Vector3();
const q = new THREE.Vector3();
const spot = { x: 0, z: 0, yaw: 0, speed: 0 };

/**
 * L'abordage, du premier grappin au sort du vaincu.
 * Qui décide quoi : celui qui aborde lance ses câbles et amarre ; celui qui est abordé dit quand un câble casse.
 * La mêlée se tient chez l'abordé, ou chez le joueur si l'autre est un robot ; à deux joueurs, l'autre page en suit une copie (src/abordage/fil.ts).
 */
export class Boarding implements Part, Mooring {
  readonly casts = new Map<number, Cast>();
  readonly bouts: Bout[] = [];
  private rest = new Map<number, number>();
  /** Jusqu'à quand les robots épargnent chacune. */
  private mercy = new Map<number, number>();
  /** Ma machine se conduit toute seule (essais) : ma sulfateuse aussi. */
  auto: () => boolean = () => false;
  /** Ce que touche ma prochaine balle : prêté par la salle. */
  aim: () => Cible | null = () => null;
  /** Ce qui arrive dans ma mêlée, au moment où ça arrive. */
  heard: (e: Evenement) => void = () => {};
  /** Pour l'image et le son. */
  cry: (what: Cry, at: THREE.Vector3, b: { by: Fighter; who: Fighter }) => void = () => {};
  /** Mots d'explication, pour moi seulement. */
  say: (text: string, seconds?: number, color?: string) => void;

  constructor(readonly combat: Combat, readonly units: Units) {
    const { arena, hud } = combat.stage;
    this.say = (text, seconds = 3, color = '') => hud.note(text, seconds, color);
    units.mooring = this;
    combat.moored = (f) => !!this.of(f);
    combat.knees.held = (f) => !!this.of(f) || (this.against(f)?.ties.some(Boolean) ?? false);
    combat.towed = (f) => CAST.drag ** (this.against(f)?.ties.filter((o) => o && o.age > CAST.flight).length ?? 0);

    arena.on('jet', ({ by, who, n, from, to }) => {
      const [f, o] = [arena.fighter(by), arena.fighter(who)];
      if (!f || !o || ![0, 1, 2].includes(n)) return;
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
    arena.on('melee', ({ by, who, e, d }) => {
      const b = this.bouts.find((o) => o.by.id === by && o.who.id === who);
      if (!b || (b.by !== arena.me && b.who !== arena.me)) return;
      // Chez lui, les treuils ont fini un cheveu avant.
      if (!b.regle) this.open(b);
      if (b.regle instanceof Copie) b.regle.recoit(e, d);
    });
    arena.on('geste', ({ by, who, feu, vise, g, tirs }) => {
      const b = this.bouts.find((o) => o.by.id === by && o.who.id === who);
      const { regle } = b ?? {};
      if (!b || !regle || regle.loin !== 1) return;
      regle.camps[1].gachette = !!feu;
      b.his = vise;
      for (const n of g) if (n === 1) regle.grappin(1);
      else regle.juge(1, n === 2);
      for (const o of tirs) {
        const cible = desserre(o, regle.camps[0]);
        if (cible) regle.porte(1, cible);
      }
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
        save: () => this.bouts.filter((b) => !b.end).map((b) => ({ by: b.by.id, who: b.who.id, t: b.t, bold: b.bold, start: b.start, berths: b.berths, until: b.until, crew: b.crew, saved: b.regle ? { e: photo(b.regle), mine: b.mine.id } : null })),
        load: (list: never) => {
          for (const o of (Array.isArray(list) ? list : []) as (Happenings['amarre'] & Pick<Bout, 't' | 'start' | 'crew' | 'saved'>)[]) {
            this.tieUp(o);
            const b = this.bouts.find((x) => x.by.id === o.by);
            if (b) Object.assign(b, { t: o.t, start: o.start, crew: o.crew, saved: o.saved });
          }
        },
      },
    });
  }

  begin() {
    for (const b of this.bouts) b.by.machine.berth = b.who.machine.berth = null;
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

  /** Les trois câbles tiennent : on calcule une fois pour toutes où elles se posent, et la route qu'elles prennent. */
  private lash({ by, who }: Cast) {
    const { arena, terrain } = this.combat.stage;
    const berths = settle(by.machine, who.machine, terrain.obstacles);
    arena.tell('amarre', { by: by.id, who: who.id, bold: !this.combat.knees.of(who), berths, until: arena.setup.school ? 0 : Route.clear(berths, [by.machine, who.machine], terrain.obstacles) });
  }

  private tieUp({ by, who, bold, berths, until }: Happenings['amarre']) {
    const { arena, hud } = this.combat.stage;
    const [f, o] = [arena.fighter(by), arena.fighter(who)];
    const ties = this.casts.get(by)?.ties.filter((x) => !!x) ?? [];
    this.casts.delete(by);
    if (!f?.alive || !o?.alive || this.of(f) || this.of(o)) return;
    // Celui qui abordait quelqu'un d'autre a d'autres soucis.
    if (o.local) this.drop(o);
    for (const x of [f, o]) for (const c of [...this.casts.values()]) if (c.who === x && c.by.local) this.drop(c.by);
    const place = ({ machine: m }: Fighter): Berth => [m.position.x, m.position.z, m.yaw];
    const crew = (x: Fighter) => this.strong(x);
    const b: Bout = {
      by: f, who: o, t: 0, bold, start: [place(f), place(o)], berths, route: new Route(berths, until), until, ties, crew: [crew(f), crew(o)],
      regle: null, mine: f === arena.me ? f : o, cast: '', news: [], aims: [null, null], his: null, told: 0, sent: '', saved: null, mute: 0, end: null,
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
    if (f === arena.me) hud.stamp('Amarrés', 'À ta sulfateuse !', '#ff8a3c', 2.6);
    else if (o === arena.me) hud.stamp('Abordage', `${f.name} s’amarre à toi. À ta sulfateuse !`, '#ff6a4a', 2.6);
    else this.combat.board.tell(f, ' aborde ', o);
  }

  private fight(b: Bout, dt: number) {
    const { by, who } = b;
    const { arena } = this.combat.stage;
    b.t += dt;
    this.hold(b);
    if (arena.fighter(by.id) !== by || arena.fighter(who.id) !== who) return this.close(b, false);
    if (b.end) return this.settle(b, dt);
    // En face, plus personne au bout du fil : on lui laisse le temps de revenir, puis les câbles lâchent.
    b.mute = by.away || who.away ? b.mute + dt : 0;
    if (b.mute > RIXE.mute || b.t > RIXE.winch + RIXE.most + 12) {
      const { me } = arena;
      if (b.mute && (by === me || who === me)) this.say(`${this.other(b, me).name} a perdu sa connexion : les câbles lâchent`, 4);
      this.close(b, false);
      return this.apart(by, who, 9);
    }
    if (b.t >= RIXE.winch) this.melee(b, dt);
  }

  // ------------------------------------------------------------ La mêlée

  /** Qui tient la mêlée : l'abordé, ou le joueur si l'abordé est un robot. */
  private keeper(b: Bout) {
    return b.who.bot && !b.by.bot ? b.by : b.who;
  }
  /** Le robot qui joue ce camp ; rien si c'est quelqu'un, ici ou ailleurs. */
  private hand(f: Fighter) {
    return f.bot || (f.local && !this.human(f)) ? ROBOTS[this.level(f)] : null;
  }
  /** Prépare la mêlée ici, ou la reprend quand quelqu'un arrive, s'en va, ou laisse sa place à un robot. */
  private open(b: Bout) {
    const { me } = this.combat.stage.arena;
    const inside = b.by === me || b.who === me;
    const keeps = this.keeper(b).local;
    const his = this.other(b, b.mine);
    const hands = [this.hand(b.mine), this.hand(his)] as const;
    const cast = [keeps || inside, keeps, ...hands.map((o) => o && ROBOTS.indexOf(o))].join();
    if (cast === b.cast) return;
    b.cast = cast;
    const before = b.regle;
    b.regle = null;
    if (!keeps && !inside) return;
    const crew: [number, number] = b.mine === b.by ? [b.crew[0], b.crew[1]] : [b.crew[1], b.crew[0]];
    const regle = new (keeps ? Abordage : Copie)(crew, [hands[0], keeps ? hands[1] : null], (e) => this.told(b, e));
    if (before) pose(regle, photo(before), false);
    else if (b.saved) pose(regle, b.saved.e, b.saved.mine !== b.mine.id);
    b.saved = null;
    if (!b.bold) regle.genou = b.mine === b.who ? 0 : 1;
    if (!hands[0]) regle.camps[0].vise = () => this.aim();
    if (keeps && !hands[1]) {
      regle.loin = 1;
      regle.camps[1].vise = () => desserre(b.his, regle.camps[0]);
    }
    b.news.length = 0;
    b.regle = regle;
  }
  /** Quelque chose vient d'arriver dans cette mêlée. */
  private told(b: Bout, e: Evenement) {
    const { arena } = this.combat.stage;
    if (e.quoi === 'balle') b.aims[e.c] = serre(e.cible);
    if (b.regle?.loin === 1) {
      const d = raconte(e);
      if (d) b.news.push(d);
    }
    if (b.by === arena.me || b.who === arena.me) this.heard(e);
    if (e.quoi !== 'fin' || !this.keeper(b).local) return;
    this.report(b);
    const won = (e.gagne ? this.other(b, b.mine) : b.mine) === b.by;
    arena.tell('reddition', { by: b.by.id, who: b.who.id, won, why: !e.tenu ? 'porte' : b.regle?.tenant ? 'tenu' : 'temps' });
  }
  /** Où en est la mêlée, pour l'autre joueur. */
  private report(b: Bout) {
    if (b.regle?.loin !== 1) return;
    b.told = 0;
    this.combat.stage.arena.tell('melee', { by: b.by.id, who: b.who.id, e: photo(b.regle, b.aims), d: b.news.splice(0) });
  }

  private melee(b: Bout, dt: number) {
    this.open(b);
    const { regle } = b;
    if (!regle || regle.fini !== null) return;
    // Entre robots, personne ne regarde : ça va plus vite.
    const span = dt * (b.by.bot && b.who.bot ? RIXE.brisk : 1), steps = Math.max(1, Math.ceil(span / 0.02));
    for (let i = 0; i < steps && regle.fini === null; i++) regle.pas(span / steps);
    if (regle.fini !== null) return;
    b.told += dt;
    if (regle instanceof Copie) return this.gesture(b, regle);
    if (b.t > RIXE.winch + RIXE.most) return regle.tranche();
    if (b.told >= 0.1) this.report(b);
  }
  /** Ce que je fais, dit à la page qui tient la mêlée : tout de suite si je lâche la détente ou joue du grappin, sinon dix fois par seconde. */
  private gesture(b: Bout, regle: Copie) {
    const { tire } = regle.camps[0];
    const [feu, vise] = [tire ? 1 : 0, tire ? b.aims[0] : null] as const;
    const sign = `${feu} ${vise}`;
    if (!regle.gestes.length && sign[0] === b.sent[0] && (b.told < 0.09 || (sign === b.sent && !regle.tirs.length))) return;
    b.told = 0;
    b.sent = sign;
    this.combat.stage.arena.tell('geste', { by: b.by.id, who: b.who.id, feu, vise, g: regle.gestes.splice(0), tirs: regle.tirs.splice(0) });
  }

  level(f: Fighter): 0 | 1 | 2 {
    const seat = this.combat.stage.arena.setup.seats.find((s) => s.id === f.id) as { level?: 0 | 1 | 2 } | undefined;
    return seat?.level ?? 1;
  }

  /** Les treuils les collent, puis elles roulent ensemble : elles restent soudées l'une à l'autre. */
  private hold(b: Bout) {
    const k = smooth(Math.min(1, b.t / RIXE.winch));
    for (const [i, f] of [b.by, b.who].entries()) {
      const from = b.start[i];
      b.route.at(i, b.t - RIXE.winch, spot);
      const m = f.machine;
      m.berth ??= { x: 0, z: 0, yaw: 0, speed: 0 };
      m.berth.x = from[0] + (spot.x - from[0]) * k;
      m.berth.z = from[1] + (spot.z - from[1]) * k;
      m.berth.yaw = from[2] + wrap(spot.yaw - from[2]) * k;
      m.berth.speed = b.t > RIXE.winch ? spot.speed : 0;
    }
  }
  /** Relâchée il y a peu : les robots la laissent souffler. */
  spared(f: Fighter) {
    return (this.mercy.get(f.id) ?? 0) > this.combat.stage.time;
  }

  /** Combien se battent pour elle : tout l'équipage, et ceux qui sortent de la trappe ; un abordeur compte pour deux. */
  private strong(f: Fighter) {
    const { total, queued, abordeur } = this.units.aboard(f);
    return total + queued + abordeur;
  }
  /** Ce que vaut un camp : qui le tient d'abord, son nombre un peu, et presque rien sans personne à bord. */
  force(f: Fighter) {
    const n = Math.min(8, this.strong(f));
    return [0.6, 0.9, 1.2][this.level(f)] * (n ? 1 + 0.08 * n : 0.55);
  }

  // ------------------------------------------------------------ Le vaincu, et ce qu'on en fait

  private surrender(b: Bout, won: boolean, why: NonNullable<Bout['end']>['why']) {
    const { arena } = this.combat.stage;
    const [winner, loser] = won ? [b.by, b.who] : [b.who, b.by];
    b.end = { won, why, t: 0, fate: null, pieces: [], stake: 1, settled: false };
    // Chaque pillard du vainqueur remonte avec un sac.
    if (winner.local) {
      const { pillard } = this.units.aboard(winner);
      const loot = Math.round(pillard * Math.max(RAID.sack * MIGHT[winner.evolution.size], loser.purse * RAID.fill));
      if (loot) {
        winner.evolution.recover(loot);
        // Dit en repartant : pour l'instant, on choisit sa récompense.
        if (winner === arena.me) b.sack = `${pillard > 1 ? 'Tes pillards rapportent' : 'Ton pillard rapporte'} ${loot} t`;
      }
    }
    // Tout le monde n'en revient pas.
    for (const f of [winner, loser]) if (f.local) for (const u of [...this.units.all]) if (u.owner === f && u.alive && Math.random() < RIXE.toll[f === loser ? 0 : 1]) this.units.remove(u);
    for (const f of [winner, loser]) {
      const vital = this.combat.of(f);
      vital.safe = Math.max(vital.safe, RIXE.choice + READ.fate + 2);
      if (f.local) this.units.recall(f);
    }
    if (winner === arena.me || loser === arena.me) this.cry(winner === arena.me ? 'gagne' : 'perd', loser.machine.body.position, b);
    // Quand c'est le mien, c'est le panneau de fin qui parle (panel.ts).
    if (winner !== arena.me && loser !== arena.me) this.combat.board.tell(winner, won ? ' enfonce la porte de ' : ' repousse ', loser);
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

  /** Ce qu'un robot préfère : le mieux coté, selon ce qui lui manque. */
  private prefer(b: Bout): [Fate, PieceId[]] {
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
      if (end.t > (this.read(b) ? READ.repel : REPEL)) this.repel(b);
      return;
    }
    if (!end.fate) {
      if (!b.by.local) return void (end.t > RIXE.choice + 6 && this.close(b, true));
      // Dernière vie : pas de butin à choisir, le perdant est éliminé.
      if (this.combat.final()) return void (end.t > 0.2 && this.choose(b, 'devorer'));
      const wait = this.human(b.by) ? RIXE.choice : 1.6;
      if (end.t < wait) return;
      this.choose(b, ...this.prefer(b));
      return;
    }
    if (end.t > (this.read(b) ? READ.fate : 1.1)) this.close(b, true);
  }

  /** Un vrai joueur regarde : on lui laisse le temps de lire. */
  private read(b: Bout) {
    return !(b.by.bot && b.who.bot);
  }

  private decide(b: Bout, winner: Fighter, loser: Fighter, what: Fate, pieces: PieceId[], stake: number) {
    const end = b.end!;
    Object.assign(end, { fate: what, pieces, stake, t: 0 });
    if (winner.local) winner.evolution.settle(what);
    const { arena } = this.combat.stage;
    if (loser !== arena.me && winner !== arena.me) this.combat.board.tell(winner, what === 'devorer' ? ' dévore ' : what === 'arracher' ? ' dépouille ' : ' prend l’équipage de ', loser);
  }

  /** Les câbles lâchent, chacun repart de son côté. */
  private close(b: Bout, done: boolean) {
    const i = this.bouts.indexOf(b);
    if (i < 0) return;
    this.bouts.splice(i, 1);
    if (b.sack) this.say(b.sack, 4, '#ffcf7a');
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
      for (const u of [...this.units.all]) if (u.owner === o && u.alive && gone.length < most) {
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
/** Ceux qu'on trouve dans ses cales quand son pont est déjà vide. */
const HIDDEN: Hired[] = ['abordeur', 'mecano', 'tireur'];
/** Secondes entre la défaite de l'attaquant et le moment où il est rejeté. */
const REPEL = 2.4;
/** Quand un vrai joueur y est : secondes pour lire qu'on est repoussé, et ce que le vainqueur a choisi. */
const READ = { repel: 5, fate: 3 };
const round = (n: number) => Math.round(n * 100) / 100;
