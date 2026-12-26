import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Machine } from '../machine';
import type { PieceId } from '../pieces';
import type { Part, Stage } from '../stage';
import { heightAt } from '../terrain';
import { Bar } from './bar';
import { Deck, decksOf } from './deck';
import { Act, CAST, COST, KINDS, MIGHT, Mode, RAID, ROOM, TALL, TRADES, type Hired, type Kind } from './kinds';
import { Look } from './look';
import { Trades } from './trades';
import { copy, pack, Person, Reader, type Spot } from './person';

declare module '../arena' {
  interface Happenings {
    /** Où en est l'équipage de `who`, où qu'il se trouve. Plusieurs fois par seconde, dit par son propriétaire. */
    troop: { who: number; all: number[] };
    /** Un personnage prend un coup ; seul le propriétaire du personnage l'applique. */
    wound: { unit: number; who: number; by: number; amount: number; push: [number, number]; heavy: boolean; /** Un coup de pied : il recule, ou passe par-dessus bord. */ boot?: boolean };
    /** Une main dans la soute de `who`. Seul `who` retire, et répond. */
    pinch: { who: number; by: number; unit: number; want: number };
    /** La réponse : ce qui a vraiment été pris. Seul `by` ajoute. */
    given: { who: number; by: number; unit: number; got: number };
    /** Les tourelles de `who` sont enrayées. */
    jam: { who: number; by: number; seconds: number };
    /** Un sac de ferraille tombe dans le sable ; le premier qui le réclame l'a. */
    sack: { key: string; from: [number, number, number]; x: number; z: number; amount: number; /** Tombé d'une soute : compte aussi pour le poids et le niveau. */ full?: boolean };
  }
}

/** Un feu à bord : un mécano fait baisser `heat` jusqu'à zéro. `at` est dans le repère de la caisse au repos. */
export interface Blaze {
  at: { x: number; y: number; z: number };
  heat: number;
}

/** Ce que la mitrailleuse du siège demande à qui veut être touché (type `Prey` de combat/gunner.ts). */
export type Prey = (ray: THREE.Ray, reach: number) => { d: number; at: THREE.Vector3; label: string; hit(damage: number): void } | null;

/** Ce dont l'équipage se sert dans le module des combats. `Combat` a exactement cette forme. */
export interface Fray {
  hurt(who: Fighter, by: number, amount: number, at: THREE.Vector3 | null, cause: string, zone?: PieceId): void;
  mend(f: Fighter, amount: number): void;
  of(f: Fighter): { safe: number; broken: ReadonlyMap<string, number> };
  onBlast(at: THREE.Vector3, radius: number, amount: number, by: number): void;
  readonly gunner: { readonly prey: Prey[] };
  readonly cables: { readonly live: ReadonlyMap<number, { who: number; phase: string }> };
}

/** Une passerelle posée entre deux ponts : un bout chez l'un, un bout chez l'autre. */
export interface Plank {
  readonly a: Spot;
  readonly b: Spot;
}

/** Ce que l'abordage (src/boarding) prête aux équipages. Sans lui, ils vivent leur vie. */
export interface Mooring {
  /** Les passerelles entre ces deux machines, une fois posées ; vide tant qu'elles se tendent ; null si rien ne les relie. */
  planks(f: Fighter, o: Fighter): readonly Plank[] | null;
  /** La vanne à garder ou à prendre, sur cette machine, pendant un abordage. */
  valve(f: Fighter): Spot | null;
  /** Le crochet le plus proche à faire sauter, chez soi. */
  hook(u: Person): Spot | null;
  /** Un coup de barre à mine sur ce crochet. */
  pry(u: Person): void;
  /** Un capitaine conduit à la main, à chaque pas. Faux : un robot, qu'on dirige ici. */
  steer(u: Person, dt: number): boolean;
  /** Ce que décide un capitaine robot, quelques fois par seconde. */
  think(u: Person, host: Fighter): void;
  /** Taille des gens de cette machine pendant l'abordage, en mètres ; null : comme d'habitude. */
  stature(f: Fighter): number | null;
  /** Ce qui reste des coups entre bonshommes sur cette machine, et la chance qu'un coup lourd fasse voler ; null hors d'un abordage. */
  melee(f: Fighter, foe?: Person): { soft: number; fling: number } | null;
  /** De combien portent les coups donnés à cet ennemi pendant un abordage ; 1 ailleurs. */
  tilt(foe: Person): number;
  /** Un mécano soigne son capitaine, s'il est près de lui et blessé. Vrai s'il l'a fait. */
  heal(u: Person, dt: number): boolean;
  /** Quelqu'un de chez moi vient de tomber pour de bon. */
  lost(u: Person, how: 'coup' | 'bord'): void;
}

/** Ce qu'on retient de chaque machine. */
class Ship {
  decks: Deck[] = [];
  /** À l'abordage, on se bat sur le flanc rabattu : ses vrais ponts attendent ici. */
  kept: { decks: Deck[]; hatch: number } | null = null;
  machine: Machine | null = null;
  rig: unknown = null;
  fittings = 0;
  stale = 0;
  /** Prochaine ronde, à la recherche de morceaux qui bougent. */
  watch = 1;
  size = 1;
  /** Dimensions d'avant, pour garder chacun à sa place quand elle grandit. */
  w = 1;
  l = 1;
  up = true;
  /** Case de la trappe, et depuis combien de temps elle s'est ouverte. */
  hatch = -1;
  opened = 9;
  readonly queue: { kind: Kind; left: number; wait: number }[] = [];
  target: Fighter | null = null;
  recall = false;
  jammed = 0;
  /** Tous ceux qui se tiennent dessus, et parmi eux les intrus. */
  readonly folk: Person[] = [];
  readonly raiders: Person[] = [];
  buried = false;
  flying = false;
  spoken = 0;
  /** Quelque chose vient de changer : on le dit sans attendre. */
  urgent = false;
  constructor(readonly f: Fighter) {}
}

export interface Sack {
  key: string;
  from: THREE.Vector3;
  at: THREE.Vector3;
  amount: number;
  full?: boolean;
  age: number;
  asked: boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const chance = (p: number) => Math.random() < p;
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c = new THREE.Vector3();
const q = new THREE.Vector3();

/** Places à bord : la taille, et tout ce qui héberge du monde. */
export const roomOf = (f: Fighter) => ROOM[f.evolution.size] + f.evolution.stats.room + f.evolution.quarters;

/** Les petits bonshommes : on les achète, ils défendent, ils abordent, ils volent, ils réparent. */
export class Units implements Part {
  readonly all: Person[] = [];
  readonly sacks: Sack[] = [];
  /** Les feux à bord, si quelqu'un en allume. À brancher par le module des combats. */
  fires: (f: Fighter) => readonly Blaze[] = () => [];
  private fray: Fray | null = null;
  /** Le bouton « À l'abordage » et qui il vise : à brancher par src/boarding. */
  order: (() => void) | null = null;
  hunted: (() => Fighter | null) | null = null;
  /** Secondes avant de pouvoir relancer mes grappins. */
  rewinding: (() => number) | null = null;
  /** L'abordage en cours, s'il y en a un : à brancher par src/boarding. */
  mooring: Mooring | null = null;
  private ships = new Map<number, Ship>();
  private byId = new Map<number, Person>();
  readonly look: Look;
  private bar: Bar;
  /** Les métiers vus par le joueur : le tutoriel et la barre lisent ici. */
  readonly trades: Trades;
  private serial = 0;
  private bags = 0;
  private time = 0;

  /** Une machine arrive ou s'en va en cours de partie ; son équipage la suit d'un ordinateur à l'autre. */
  private keepsake() {
    const { arena } = this.stage;
    arena.on('came', ({ who }) => {
      const ship = new Ship(arena.fighter(who)!);
      this.ships.set(who, ship);
      this.moor(ship, 0);
    });
    arena.on('gone', ({ who }) => {
      this.ships.delete(who);
      for (let i = this.all.length - 1; i >= 0; i--) {
        const u = this.all[i];
        if (u.owner.id !== who && u.at.host !== who) continue;
        this.all.splice(i, 1);
        this.byId.delete(u.id);
      }
    });
    arena.remember('equipage', {
      fighter: {
        save: (f) => [...this.all.filter((u) => u.owner === f && u.alive && u.kind !== 'capitaine').map((u) => u.kind), ...(this.ships.get(f.id)?.queue ?? []).map((q) => q.kind)],
        load: (f, crew: Kind[]) => {
          // S'ils sont déjà là, c'est qu'on les voyait vivre : ils continuent.
          if (!f.alive || this.all.some((u) => u.owner === f && u.kind !== 'capitaine')) return;
          for (const kind of crew.filter((k): k is Hired => (KINDS as Kind[]).includes(k)).slice(0, roomOf(f))) this.ships.get(f.id)?.queue.push({ kind, left: 0.4, wait: 0.4 });
        },
      },
    });
  }

  constructor(private stage: Stage) {
    this.look = new Look(stage, this);
    this.trades = new Trades(stage, this);
    this.bar = new Bar(stage, this);
    this.keepsake();
    const { arena } = stage;
    arena.on('troop', ({ who, all }) => this.hearTroop(who, all));
    arena.on('wound', (hit) => this.takeWound(hit));
    arena.on('pinch', ({ who, by, unit, want }) => {
      const f = arena.fighter(who);
      if (!f?.local) return;
      const got = f.alive ? Math.min(Math.floor(f.purse), want) : 0;
      f.purse -= got;
      // Ce qui part de la soute ne compte plus au classement ; chez le voleur, ça comptera.
      f.weight = Math.max(0, f.weight - got);
      arena.tell('given', { who, by, unit, got });
      if (f === arena.me && got) stage.hud.pop(`-${got}`, '#ff6a4a');
    });
    arena.on('given', ({ by, unit, got }) => {
      const f = arena.fighter(by);
      if (!f?.local) return;
      const u = this.byId.get(unit);
      if (!u) return;
      u.asked = 0;
      if (!got) {
        u.leaving = true;
        return;
      }
      u.load += got;
      // Mort la main dans la soute : la poignée part avec son sac.
      if (!u.alive) this.spill(u);
    });
    arena.on('jam', ({ who, seconds }) => {
      const ship = this.ships.get(who);
      if (!ship) return;
      ship.jammed = Math.max(ship.jammed, seconds);
      if (ship.f === arena.me) stage.hud.note('Tes tourelles sont enrayées !', 3, '#ff6a4a');
    });
    arena.on('sack', ({ key, from, x, z, amount, full }) => {
      if (arena.owner(key) !== undefined) return;
      this.sacks.push({ key, from: new THREE.Vector3(...from), at: new THREE.Vector3(x, heightAt(x, z), z), amount, full, age: 0, asked: false });
    });
    arena.on('taken', ({ key, who }) => {
      const i = this.sacks.findIndex((s) => s.key === key);
      if (i < 0) return;
      const [sack] = this.sacks.splice(i, 1);
      const f = arena.fighter(who);
      this.look.burst(sack.at, 10, '#ffcf7a');
      if (!f?.local) return;
      // Versé tel quel : repris à quelqu'un, ça ne se multiplie pas.
      if (sack.full) f.evolution.recover(sack.amount);
      else f.purse += sack.amount;
      if (f === arena.me) stage.hud.pop(sack.full ? `+${sack.amount}` : `+${sack.amount} en soute`, '#ffcf7a');
    });
  }

  begin() {
    this.all.length = 0;
    this.sacks.length = 0;
    this.byId.clear();
    this.ships.clear();
    this.time = 0;
    // Page rechargée en pleine partie : ne pas reprendre des numéros déjà connus des autres.
    this.serial = this.stage.arena.wire ? Math.floor(Math.random() * 90000) : 0;
    for (const f of this.stage.arena.fighters) this.ships.set(f.id, new Ship(f));
    for (const s of this.ships.values()) this.moor(s, 0);
    this.look.reset();
    this.bar.reset();
  }

  // ------------------------------------------------------------ Ce que les autres modules appellent

  /** Branche les combats : dégâts, réparations, tourelles, abri, câbles et mitrailleuse. Sans eux, tout marche quand même. */
  link(fray: Fray) {
    this.fray = fray;
    if (!fray.gunner.prey.includes(this.prey)) fray.gunner.prey.push(this.prey);
    fray.onBlast = (at, radius, amount, by) => this.strike(at, radius, amount, by);
  }

  /** Pour la mitrailleuse du siège : le personnage sous le viseur, intrus sur mon pont compris. */
  readonly prey: Prey = (ray, reach) => {
    const { arena } = this.stage;
    const found = this.under(ray, reach, arena.me.id);
    if (!found) return null;
    const { unit: u, distance: d } = found;
    return {
      d,
      at: ray.at(d, new THREE.Vector3()),
      label: `${TRADES[u.kind].name} de ${u.owner.name}`,
      hit: (damage) => arena.tell('wound', { unit: u.id, who: u.owner.id, by: arena.me.id, amount: damage * RAID.handGun, push: [ray.direction.x, ray.direction.z], heavy: chance(0.12) }),
    };
  };

  /** Personne ne touche une machine qui vient de revenir, ni son équipage tant qu'il reste dessus. */
  private safe(f: Fighter) {
    return !!this.fray && this.fray.of(f).safe > 0;
  }
  private sheltered(u: Person) {
    return u.at.host === u.owner.id && u.mode === Mode.deck && this.safe(u.owner);
  }
  /** Le harpon de l'un tient l'autre. */
  private tied(f: Fighter, o: Fighter) {
    const live = this.fray?.cables.live;
    if (!live) return false;
    const [mine, his] = [live.get(f.id), live.get(o.id)];
    return (mine?.phase === 'hooked' && mine.who === o.id) || (his?.phase === 'hooked' && his.who === f.id);
  }
  /** Tourelle déjà muette. */
  private broken(ship: Ship, piece: string) {
    return ship.jammed > 0 || (this.fray?.of(ship.f).broken.get(piece) ?? 0) > 0;
  }
  private batter(who: Fighter, u: Person, amount: number, at: THREE.Vector3, cause: string, zone?: PieceId) {
    if (this.fray) this.fray.hurt(who, u.owner.id, amount, at, cause, zone);
    else this.stage.arena.tell('hurt', { who: who.id, by: u.owner.id, amount, at: [at.x, at.y, at.z], cause });
  }

  /** Le prix d'aujourd'hui, pour cette machine. */
  price(f: Fighter, kind: Hired) {
    return Math.round((TRADES[kind].price * COST[f.evolution.size] * f.evolution.stats.hire) / 5) * 5;
  }

  /** Achète un personnage : il sort de la trappe quelques secondes plus tard. */
  buy(f: Fighter, kind: Hired): boolean {
    const ship = this.ships.get(f.id);
    if (!ship || !f.local || !f.alive) return false;
    const price = this.price(f, kind);
    if (this.aboard(f).free <= 0 || f.purse < price) return false;
    f.purse -= price;
    const { wait } = TRADES[kind];
    ship.queue.push({ kind, left: wait, wait });
    return true;
  }

  /** Combien de chaque, en file, dehors, et combien de places restent. */
  aboard(f: Fighter) {
    const n = { tireur: 0, abordeur: 0, pillard: 0, mecano: 0, capitaine: 0, total: 0, away: 0, queued: 0, room: roomOf(f), free: 0 };
    for (const u of this.all) {
      if (u.owner !== f || !u.alive || u.kind === 'capitaine') continue;
      n[u.kind]++;
      n.total++;
      if (u.at.host !== f.id || u.mode === Mode.sand) n.away++;
    }
    n.queued = this.ships.get(f.id)?.queue.length ?? 0;
    n.free = Math.max(0, n.room - n.total - n.queued);
    return n;
  }

  /** Les ennemis debout sur mes ponts. La liste est refaite à chaque pas : ne pas la garder. */
  raiders(f: Fighter): readonly Person[] {
    return this.ships.get(f.id)?.raiders ?? [];
  }

  /** « À l'abordage ! » : abordeurs et pillards vont au bord, et passent dès que c'est à portée de corde. */
  board(f: Fighter, target?: Fighter | null): boolean {
    const ship = this.ships.get(f.id);
    const prey = target ?? this.stage.arena.foes(f)[0];
    if (!ship || !f.local || !f.alive || !prey?.alive || prey === f || this.safe(prey) || this.safe(f) || this.gap(f, prey) > RAID.forget) return false;
    if (!this.mooring?.planks(f, prey) && !this.all.some((u) => u.owner === f && u.alive && TRADES[u.kind].raids)) return false;
    if (ship.target !== prey) {
      ship.target = prey;
      for (const u of this.all) if (u.owner === f && u.at.host === f.id && u.act === Act.swing) u.play(Act.idle);
    }
    ship.recall = false;
    return true;
  }

  /** « Repli » : tout le monde rentre. */
  retreat(f: Fighter) {
    const ship = this.ships.get(f.id);
    if (!ship || !f.local) return;
    ship.target = null;
    ship.recall = true;
    for (const u of this.all) if (u.owner === f && (u.act === Act.swing || u.act === Act.hurl)) {
      u.play(Act.idle);
      if (u.at.host === f.id) u.roped = false;
    }
  }

  /** Qui il aborde en ce moment. */
  raiding(f: Fighter) {
    return this.ships.get(f.id)?.target ?? null;
  }

  /** Secondes pendant lesquelles ses tourelles restent muettes. */
  jammed(f: Fighter) {
    return this.ships.get(f.id)?.jammed ?? 0;
  }

  /** Coque rendue par seconde par ce mécano-là. */
  mended(u: Person) {
    return RAID.mend * u.might;
  }

  /** File d'attente de la trappe. */
  queue(f: Fighter): readonly { kind: Kind; left: number; wait: number }[] {
    return this.ships.get(f.id)?.queue ?? [];
  }

  /** Une explosion : blesse et projette tous ceux qui sont près, sauf l'équipage de `by`. À appeler une seule fois, chez le tireur. */
  strike(at: THREE.Vector3, radius: number, amount: number, by: number) {
    let touched = 0;
    for (const u of this.all) {
      if (!u.alive || u.owner.id === by || this.sheltered(u)) continue;
      // Depuis le corps, pas depuis son centre : un coup au but fait tous ses dégâts.
      const d = Math.max(0, q.copy(u.p).setY(u.p.y + u.tall * 0.5).distanceTo(at) - u.tall * 0.4);
      if (d > radius) continue;
      const k = 1 - 0.6 * Math.min(1, d / radius);
      this.stage.arena.tell('wound', { unit: u.id, who: u.owner.id, by, amount: amount * k, push: [u.p.x - at.x, u.p.z - at.z], heavy: true });
      touched++;
    }
    return touched;
  }

  /** Ça tombe d'en haut : chacun regarde pour les siens. `share` : part de sa vie perdue à cet endroit, jamais tout. */
  rain(share: (p: THREE.Vector3) => number, by: number) {
    for (const u of this.all) {
      if (!u.owner.local || !u.alive || this.sheltered(u) || this.ships.get(u.at.host)?.f.machine.buried) continue;
      const lost = share(u.p);
      if (lost > 0) this.stage.arena.tell('wound', { unit: u.id, who: u.owner.id, by, amount: Math.round(lost * u.full), push: [Math.random() - 0.5, Math.random() - 0.5], heavy: true });
    }
  }

  /** Le personnage sous une ligne de visée, le plus proche. `not` : le joueur qu'on ne vise pas. */
  under(ray: THREE.Ray, far = Infinity, not = -1, skip: Person | null = null): { unit: Person; distance: number } | null {
    let best: Person | null = null;
    let least = far;
    for (const u of this.all) {
      if (!u.alive || u === skip || u.owner.id === not || this.sheltered(u)) continue;
      a.copy(u.p).setY(u.p.y + u.tall * 0.55);
      const along = b.subVectors(a, ray.origin).dot(ray.direction);
      if (along < 0 || along > least) continue;
      const off = ray.at(along, b).sub(a);
      // Plus haut que large, et un peu de marge au loin.
      const slack = 1 + along * 0.004;
      if (Math.hypot(off.x, off.z) < u.tall * 0.36 * slack && Math.abs(off.y) < u.tall * 0.62 * slack) [best, least] = [u, along];
    }
    return best && { unit: best, distance: least };
  }

  find(id: number) {
    return this.byId.get(id);
  }

  /** Oublie l'équipage de quelqu'un qui a quitté la partie. */
  disown(id: number) {
    for (const u of this.all) if (u.owner.id === id) u.life = -1e3;
    this.sweep();
  }

  /** Distance entre les flancs de deux machines. */
  gap(f: Fighter, o: Fighter) {
    return Math.hypot(f.machine.position.x - o.machine.position.x, f.machine.position.z - o.machine.position.z) - f.machine.plan.handling.girth - o.machine.plan.handling.girth;
  }

  deck(s: Spot): Deck | undefined {
    return this.ships.get(s.host)?.decks[s.deck];
  }
  hatches(): IterableIterator<Ship> {
    return this.ships.values();
  }

  /** Pour l'abordage : ce dont un capitaine a besoin pour se déplacer, se battre et rentrer. */
  ship(id: number) {
    return this.ships.get(id);
  }
  /** Un robot capitaine marche vers cette case. Vrai quand il y est. */
  walk(u: Person, deckIndex: number, cell: number) {
    const ship = this.ships.get(u.at.host);
    return !ship || this.go(u, ship, deckIndex, cell);
  }
  /** Il va au contact de cet ennemi, et cogne. */
  charge(u: Person, foe: Person) {
    const ship = this.ships.get(u.at.host);
    if (ship) this.brawl(u, ship, foe);
  }
  /** Il passe chez l'autre par une passerelle. */
  over(u: Person, there: Fighter) {
    const ship = this.ships.get(u.at.host);
    if (ship) this.walkOver(u, ship, there);
  }
  /** Tout le monde rentre d'un bond : les passerelles vont se relever. */
  recall(f: Fighter) {
    const home = this.ships.get(f.id);
    if (!home) return;
    home.target = null;
    home.recall = false;
    for (const u of this.all) if (u.owner === f && f.local && u.alive && (u.mode === Mode.rope || (u.mode === Mode.deck && u.at.host !== f.id))) {
      u.plank = u.roped = u.homing = false;
      const { x, y, z } = u.p;
      u.at.host = -1;
      [u.at.x, u.at.y, u.at.z] = [x, y, z];
      const deck = home.decks[0];
      this.hop(u, f.id, 0, deck.nearest(deck.local(u.p, b).x, b.z));
    }
  }
  /** Tout l'équipage passe sur ce plancher, ou revient sur sa machine si `deck` est nul. */
  lodge(f: Fighter, deck: Deck | null, door = -1) {
    const ship = this.ships.get(f.id);
    if (!ship || !!ship.kept === !!deck) return;
    if (deck) {
      ship.kept = { decks: ship.decks, hatch: ship.hatch };
      ship.decks = [deck];
      ship.hatch = door;
    } else {
      [ship.decks, ship.hatch] = [ship.kept!.decks, ship.kept!.hatch];
      ship.kept = null;
    }
    ship.opened = 9;
    let n = 0;
    for (const u of this.all) {
      if (!u.alive) {
        if (u.at.host === f.id) u.life = -1e3;
        continue;
      }
      if (u.owner !== f) {
        // Un intrus sur ce qui disparaît : son maître le rappelle.
        if (u.at.host === f.id) {
          u.at.host = -1;
          [u.at.x, u.at.y, u.at.z] = [u.p.x, u.p.y, u.p.z];
        }
        continue;
      }
      if (u.mode === Mode.sand) continue;
      const on = ship.decks[0];
      // Rangés au fond, de part et d'autre de la trappe ; dans le même ordre sur chaque ordinateur.
      const [x, z] = deck ? [-0.14 * on.nx * on.cell, (((n++ * 0.37 + 0.2) % 1) * 0.5 - 0.42) * on.nz * on.cell] : [(Math.random() - 0.5) * ship.w, (Math.random() - 0.5) * ship.l];
      const cell = on.nearest(x, z);
      if (cell < 0) continue;
      Object.assign(u.at, { host: f.id, deck: 0, x: on.xOf(cell), y: on.height(cell), z: on.zOf(cell) });
      copy(u.told, u.at);
      u.mode = Mode.deck;
      u.t = 0;
      u.tall = this.mooring?.stature(f) ?? u.grown;
      u.plank = u.roped = u.homing = u.leaving = false;
      u.post = -1;
      u.yaw = Math.PI / 2;
      u.halt();
      u.play(Act.idle);
      this.locate(u);
    }
  }
  /** Retire quelqu'un sans bruit. */
  remove(u: Person) {
    u.life = -1e3;
    this.hurry(u);
  }
  /** On le dit aux autres sans attendre. */
  rush(u: Person) {
    this.hurry(u);
  }

  // ------------------------------------------------------------ Les ponts

  /** Un endroit, dans le monde. */
  where(s: Spot, out: THREE.Vector3) {
    if (s.host < 0) return out.set(s.x, s.y, s.z);
    const ship = this.ships.get(s.host);
    const deck = ship?.decks[s.deck];
    if (deck) return deck.place(s.x, s.y, s.z, out);
    return ship ? out.copy(ship.f.machine.body.position) : out.set(s.x, s.y, s.z);
  }

  /** Relève les ponts quand la machine a changé. */
  private moor(ship: Ship, dt: number) {
    if (ship.kept) return;
    const { f } = ship;
    const m = f.machine;
    if (ship.machine !== m || ship.rig !== m.rig) {
      const fresh = !ship.rig;
      const [kx, kz] = [m.plan.w / ship.w, m.plan.l / ship.l];
      ship.machine = m;
      ship.rig = m.rig;
      ship.size = m.plan.size;
      [ship.w, ship.l] = [m.plan.w, m.plan.l];
      ship.fittings = m.fittings.length;
      ship.decks = decksOf(m, TALL[m.plan.size] * 0.6);
      this.pierce(ship);
      // Les morceaux volent encore vers leur place : on relèvera tout quand ce sera fini.
      ship.stale = 1;
      if (fresh) return;
      // Tout le monde saute en l'air pendant que les tôles s'assemblent, et retombe sur le nouveau pont.
      for (const u of this.all) {
        if (u.roped && (u.ra.host === f.id || u.rb.host === f.id)) this.cut(u);
        if (u.mode === Mode.air && u.to.host === f.id) this.nearestSpot(ship, u.to.x * kx, u.to.z * kz, u.to);
        if (u.at.host !== f.id || (u.mode !== Mode.deck && u.mode !== Mode.hatch)) continue;
        this.nearestSpot(ship, u.at.x * kx, u.at.z * kz, u.to);
        u.at.host = -1;
        [u.at.x, u.at.y, u.at.z] = [u.p.x, u.p.y, u.p.z];
        this.fly(u, 1.9, 2.2 * u.tall);
      }
    } else if (ship.fittings !== m.fittings.length) {
      ship.fittings = m.fittings.length;
      ship.stale = 1;
    }
    if (m.busy) return;
    if (ship.stale > 0) {
      if ((ship.stale -= dt) > 0) return;
      for (const d of ship.decks) d.survey();
      ship.watch = 0.6;
    } else {
      // Un balancier, un moulin : on ne le découvre qu'en le voyant bouger.
      if ((ship.watch -= dt) > 0) return;
      ship.watch = 4;
      let moved = false;
      for (const d of ship.decks) if (d.stirred()) {
        d.survey();
        moved = true;
      }
      if (!moved) return;
    }
    this.pierce(ship);
    for (const u of this.all) {
      if (u.owner === f) u.post = -1;
      if (u.at.host === f.id && u.mode === Mode.deck) {
        u.halt();
        const deck = ship.decks[u.at.deck];
        // Il était monté sur quelque chose qui bouge.
        const cell = deck ? deck.at(u.at.x, u.at.z) : -1;
        if (deck && u.alive && u.owner.local && !(deck.zone[cell] >= 0)) {
          const to = deck.nearest(u.at.x, u.at.z);
          if (to >= 0) this.hop(u, f.id, u.at.deck, to);
        }
      }
      if (u.mode !== Mode.air || u.to.host !== f.id) continue;
      const deck = ship.decks[u.to.deck] ?? ship.decks[0];
      const cell = deck.nearest(u.to.x, u.to.z);
      if (cell >= 0) [u.to.x, u.to.y, u.to.z] = [deck.xOf(cell), deck.height(cell), deck.zOf(cell)];
    }
  }

  private nearestSpot(ship: Ship, x: number, z: number, out: Spot) {
    const deck = ship.decks[0];
    const cell = deck.nearest(x, z);
    out.host = ship.f.id;
    out.deck = 0;
    if (cell < 0) return false;
    [out.x, out.y, out.z] = [deck.xOf(cell), deck.height(cell), deck.zOf(cell)];
    return true;
  }

  /** Où percer la trappe : un endroit plat, dégagé, vers l'arrière. */
  private pierce(ship: Ship) {
    const deck = ship.decks[0];
    const { l } = ship.f.machine.plan;
    let least = Infinity;
    ship.hatch = -1;
    const widest = Math.max(...deck.sizes);
    for (const cell of deck.open) {
      if (deck.sizes[deck.zone[cell]] < widest * 0.4) continue;
      let rough = 0;
      for (const o of [1, -1, deck.nx, -deck.nx]) rough += deck.zone[cell + o] === deck.zone[cell] ? Math.abs(deck.height(cell + o) - deck.height(cell)) : 1.5;
      const score = rough * 4 + Math.hypot(deck.xOf(cell), deck.zOf(cell) + l * 0.18) * 0.5;
      if (score < least) [ship.hatch, least] = [cell, score];
    }
  }

  // ------------------------------------------------------------ Le temps qui passe

  update(dt: number) {
    const { arena } = this.stage;
    this.time += dt;
    for (const f of arena.fighters) if (!this.ships.has(f.id)) this.ships.set(f.id, new Ship(f));
    for (const ship of this.ships.values()) {
      const { f } = ship;
      ship.folk.length = ship.raiders.length = 0;
      f.machine.folk = 0;
      // Parti de la partie : son équipage aussi.
      if (arena.fighter(f.id) !== f) {
        for (const u of this.all) if (u.owner === f) u.life = -1e3;
        for (const u of this.all) if (u.at.host === f.id) this.overboard(u, 1, 0);
        this.ships.delete(f.id);
        continue;
      }
      this.moor(ship, dt);
      ship.jammed = Math.max(0, ship.jammed - dt);
      ship.opened += dt;
      if (ship.up !== f.alive) {
        ship.up = f.alive;
        if (!f.alive) this.wreck(ship);
      }
      this.throwOff(ship);
      this.recruit(ship, dt);
      if (ship.target && (!ship.target.alive || arena.fighter(ship.target.id) !== ship.target || this.gap(f, ship.target) > RAID.forget)) {
        ship.target = null;
        ship.recall = true;
      }
    }
    for (const u of this.all) {
      const host = this.ships.get(u.at.host);
      // La ville sur le dos s'éclaire avec ceux qui l'habitent (shapes/town.ts).
      if (u.alive && u.mode !== Mode.sand && (u.mode === Mode.air ? u.to : u.at).host === u.owner.id) u.owner.machine.folk++;
      if (!host || (u.mode !== Mode.deck && u.mode !== Mode.hatch)) continue;
      host.folk.push(u);
      if (u.owner !== host.f && u.alive) host.raiders.push(u);
    }
    for (const u of this.all) {
      u.beat += dt;
      u.flash = Math.max(0, u.flash - dt * 4);
      const small = this.mooring?.stature(u.owner) ?? u.grown;
      if (u.tall !== small) u.tall += THREE.MathUtils.clamp(small - u.tall, -u.grown * 0.4 * dt, u.grown * 0.4 * dt);
      if (u.owner.local) this.live(u, dt);
      else this.echo(u, dt);
      this.locate(u);
    }
    for (const ship of this.ships.values()) this.jostle(ship, dt);
    this.sweep();
    this.gather(dt);
    this.speak(dt);
    this.look.update(dt, this.time);
    this.bar.update(dt);
  }

  /** La trappe s'ouvre pour le premier de la file. */
  private recruit(ship: Ship, dt: number) {
    const { f, queue } = ship;
    if (!f.local || !queue.length || !f.alive) return;
    if (f.machine.busy || f.machine.buried || ship.hatch < 0) return;
    const first = queue[0];
    // Une ville debout a déjà du monde qui attend.
    first.left -= dt * (f.evolution.shapes.has('ville') ? 2 : 1);
    // La trappe se soulève juste avant.
    if (first.left < 0.5) ship.opened = Math.min(ship.opened, 0.5 - Math.max(0, first.left));
    if (first.left > 0) return;
    queue.shift();
    this.hire(f, first.kind);
  }

  /** Fait sortir quelqu'un de la trappe, sans rien payer. */
  hire(f: Fighter, kind: Kind, skill = 1) {
    const ship = this.ships.get(f.id)!;
    const { size } = f.evolution;
    const might = MIGHT[size] * f.evolution.stats.might * skill;
    const life = TRADES[kind].life * might;
    const u = new Person((f.id + 1) * 100000 + ++this.serial, kind, f, life, life, might, TALL[size]);
    u.tall = this.mooring?.stature(f) ?? u.tall;
    const deck = ship.decks[0];
    u.at.host = f.id;
    [u.at.x, u.at.y, u.at.z] = [deck.xOf(ship.hatch), deck.height(ship.hatch), deck.zOf(ship.hatch)];
    u.yaw = Math.random() * 6.28;
    this.add(u);
    ship.opened = 0.5;
    ship.urgent = true;
    return u;
  }

  private add(u: Person) {
    this.all.push(u);
    this.byId.set(u.id, u);
    this.locate(u);
  }

  /** Sa place dans le monde, d'après ce qui le porte. */
  private locate(u: Person) {
    const { p } = u;
    if (u.mode === Mode.air) {
      const t = Math.min(1, u.t);
      this.where(u.at, p);
      this.where(u.to, b);
      p.lerp(b, t);
      p.y += u.arc * 4 * t * (1 - t);
      return;
    }
    if (u.mode === Mode.rope && u.plank) {
      this.where(u.ra, p);
      this.where(u.rb, b);
      p.lerp(b, u.t).y += 0.12 * u.tall;
      return;
    }
    if (u.mode === Mode.rope) {
      this.onRope(u, u.t, p);
      // Pendu par les mains au milieu, debout aux deux bouts.
      p.y -= u.tall * (0.5 + 0.55 * Math.min(1, Math.min(u.t, 1 - u.t) * 6));
      p.y = Math.max(p.y, heightAt(p.x, p.z) + 0.1);
      return;
    }
    this.where(u.at, p);
    if (u.mode === Mode.hatch) p.y -= u.tall * Math.max(0, 1 - u.beat / 0.9) ** 1.5;
    u.face = u.yaw + (this.deck(u.at)?.yaw ?? 0);
  }

  /** Un point de sa corde, qui pend un peu. */
  onRope(u: Person, t: number, out: THREE.Vector3) {
    this.where(u.ra, out);
    this.where(u.rb, c);
    const long = out.distanceTo(c);
    out.lerp(c, t);
    out.y += u.tall * 0.5 - long * 0.07 * 4 * t * (1 - t);
    return out;
  }

  /** Longueur utile entre deux endroits : grimper compte moitié moins. */
  private stretch(from: Spot, to: Spot) {
    this.where(from, a);
    this.where(to, b);
    return Math.hypot(a.x - b.x, a.z - b.z, (a.y - b.y) * 0.5);
  }
  private reach(f: Fighter, o: Fighter) {
    // Des pattes ou des roues qui dépassent tiennent les deux caisses à distance : la corde en tient compte.
    const over = ({ plan }: Machine) => Math.max(0, plan.handling.girth - plan.w / 2);
    const rope = RAID.rope + RAID.ropeByScale * Math.max(f.machine.plan.u, o.machine.plan.u) + 0.8 * (over(f.machine) + over(o.machine));
    // Un câble de harpon tendu entre les deux sert de pont. S'il casse, les cordes trop longues cassent avec lui.
    return this.tied(f, o) ? rope * RAID.bridge : rope;
  }

  /** Lance un trajet en l'air, de `at` à `to`. */
  private fly(u: Person, span: number, arc: number, falling = false) {
    u.mode = Mode.air;
    u.t = 0;
    u.span = span;
    u.arc = arc;
    u.falling = falling;
    u.halt();
    u.act = falling ? Act.tumble : Act.leap;
    u.beat = 0;
    this.hurry(u);
  }
  private hurry(u: Person) {
    const ship = this.ships.get(u.owner.id);
    if (ship) ship.urgent = true;
  }

  /** Un bond vers une case d'un pont. */
  private hop(u: Person, host: number, deckIndex: number, cell: number) {
    const deck = this.ships.get(host)!.decks[deckIndex];
    u.to.host = host;
    u.to.deck = deckIndex;
    [u.to.x, u.to.y, u.to.z] = [deck.xOf(cell), deck.height(cell), deck.zOf(cell)];
    this.where(u.at, a);
    this.where(u.to, b);
    const long = a.distanceTo(b);
    u.face = Math.atan2(b.x - a.x, b.z - a.z);
    this.fly(u, 0.4 + long / (6 + u.tall * 2.4), u.tall * 0.45 + long * 0.2);
  }

  /** Passe par-dessus bord, dans cette direction du monde. */
  overboard(u: Person, dx: number, dz: number, falling = true) {
    if (falling && u.owner.local && u.alive) this.mooring?.lost(u, 'bord');
    u.plank = false;
    const m = this.ships.get(u.at.host)?.f.machine;
    const n = Math.hypot(dx, dz) || 1;
    [dx, dz] = [dx / n, dz / n];
    let far = 2 + u.tall;
    if (m) {
      const [rx, rz] = [u.p.x - m.position.x, u.p.z - m.position.z];
      const [sin, cos] = [Math.sin(m.yaw), Math.cos(m.yaw)];
      // Jusqu'au premier sable libre, train roulant compris.
      const wide = m.plan.handling.girth + u.tall * 0.8;
      const long = Math.max(m.plan.l * 0.5, wide) + u.tall;
      for (; far < 40; far++) {
        const [x, z] = [rx + dx * far, rz + dz * far];
        if (Math.abs(x * cos - z * sin) > wide || Math.abs(x * sin + z * cos) > long) break;
      }
    }
    const { x, y, z } = u.p;
    const [gx, gz] = [x + dx * far, z + dz * far];
    const ground = heightAt(gx, gz);
    u.at.host = u.to.host = -1;
    [u.at.x, u.at.y, u.at.z] = [x, y, z];
    [u.to.x, u.to.y, u.to.z] = [gx, ground, gz];
    if (u.roped) this.cut(u, true);
    u.face = Math.atan2(dx, dz);
    this.fly(u, 0.5 + Math.sqrt((2 * Math.max(0.5, y - ground)) / 20) + far * 0.012, u.tall * (falling ? 1 : 0.6), falling);
  }

  /** La corde lâche. S'il était dessus, il tombe. */
  private cut(u: Person, quiet = false) {
    if (!u.roped) return;
    u.roped = false;
    this.hurry(u);
    if (!quiet) this.look.snap(this.onRope(u, 0.5, q));
    if (u.mode === Mode.rope && u.owner.local) {
      this.where(u.ra, a);
      this.where(u.rb, b);
      u.at.host = -1;
      this.overboard(u, (b.x - a.x) * 0.2 + (Math.random() - 0.5), (b.z - a.z) * 0.2 + (Math.random() - 0.5));
    }
  }

  /** La machine explose : son équipage est perdu, les intrus sont soufflés dans le sable. */
  private wreck(ship: Ship) {
    const { f } = ship;
    ship.queue.length = 0;
    ship.target = null;
    ship.recall = true;
    for (const u of this.all) {
      if (!u.owner.local) continue;
      if (u.roped && (u.ra.host === f.id || u.rb.host === f.id)) this.cut(u);
      const on = u.at.host === f.id && (u.mode === Mode.deck || u.mode === Mode.hatch);
      const bound = u.mode === Mode.air && u.to.host === f.id;
      if (!on && !bound) continue;
      if (u.owner === f) u.life = 0;
      if (u.load && !u.alive) this.spill(u);
      const out = q.subVectors(u.p, f.machine.position);
      this.overboard(u, out.x + (Math.random() - 0.5) * 3, out.z + (Math.random() - 0.5) * 3);
    }
  }

  /** Plonger ou sauter fait lâcher prise à une partie des intrus, et casse les cordes. */
  private throwOff(ship: Ship) {
    const { f } = ship;
    const m = f.machine;
    const buried = m.buried;
    const flying = m.air > 0.8;
    const odds = buried && !ship.buried ? RAID.dive : flying && !ship.flying ? RAID.jump : !flying && ship.flying ? RAID.thud : 0;
    if (odds) for (const u of this.all) {
      if (!u.owner.local) continue;
      if (u.roped && (u.ra.host === f.id || u.rb.host === f.id) && (buried || flying)) this.cut(u);
      if (u.at.host !== f.id || u.owner === f || u.mode !== Mode.deck || !u.alive || !chance(odds)) continue;
      const out = q.subVectors(u.p, m.position);
      this.overboard(u, out.x, out.z);
    }
    [ship.buried, ship.flying] = [buried, flying];
  }

  // ------------------------------------------------------------ Vivre : chez son propriétaire seulement

  private live(u: Person, dt: number) {
    u.reload -= dt;
    u.asked = Math.max(0, u.asked - dt);
    const ship = this.ships.get(u.at.host);
    if (u.roped && u.mode !== Mode.rope && u.act !== Act.hurl) {
      const [f, o] = [this.ships.get(u.ra.host), this.ships.get(u.rb.host)];
      if (!u.abroad && u.mode === Mode.deck) u.roped = false;
      else if ((f && o && this.stretch(u.ra, u.rb) > this.reach(f.f, o.f) * RAID.snap)) this.cut(u);
    }
    switch (u.mode) {
      case Mode.hatch:
        if (u.beat > 0.9) this.stand(u);
        return;
      case Mode.air:
        if ((u.t += dt / u.span) >= 1) this.touch(u);
        return;
      case Mode.rope:
        this.climb(u, dt);
        return;
      case Mode.sand:
        this.wander(u, dt);
        return;
    }
    if (!ship) {
      this.overboard(u, 1, 0);
      return;
    }
    // Sous le sable, l'intrus étouffe.
    if (ship.f !== u.owner && ship.f.machine.air < -1 && u.alive && (u.life -= 9 * dt) <= 0) this.die(u);
    if (!u.alive) return;
    if (u.kind === 'capitaine' && this.mooring?.steer(u, dt)) return;
    if (u.act === Act.down) {
      if (u.beat > 1.1) u.play(Act.idle);
      else return;
    }
    const deck = ship.decks[u.at.deck];
    const floor = deck?.floor(u.at.x, u.at.z) ?? null;
    if (floor === null) {
      // Le pont a changé sous ses pieds.
      const to = ship.decks[0].nearest(u.at.x, u.at.z);
      if (to < 0) this.overboard(u, 1, 0);
      else this.hop(u, ship.f.id, 0, to);
      return;
    }
    if (u.act === Act.hurl) {
      if (u.beat > 0.45) this.swingAcross(u);
      return;
    }
    if ((u.think -= dt) <= 0) {
      u.think = 0.25 + Math.random() * 0.15;
      if (u.kind === 'capitaine') this.mooring?.think(u, ship.f);
      else if (u.at.host === u.owner.id) this.atHome(u, ship);
      else this.away(u, ship);
      // Il a pu décider de bondir.
      if ((u.mode as Mode) !== Mode.deck) return;
    }
    if (u.step < u.steps) this.stroll(u, deck, dt);
    else {
      if (u.act === Act.walk || u.act === Act.climb) u.play(Act.idle);
      this.settle(u, deck, dt);
      this.ease(u, floor, dt);
    }
    this.work(u, ship, dt);
  }

  private stand(u: Person) {
    u.mode = Mode.deck;
    u.play(Act.idle);
    u.think = 0;
    this.hurry(u);
  }

  /** Les pieds rejoignent la tôle : vite, mais sans se téléporter. */
  private ease(u: Person, floor: number, dt: number) {
    const off = floor - u.at.y;
    u.at.y += THREE.MathUtils.clamp(off, -9 * u.tall * dt, 5 * u.tall * dt);
  }

  /** Arrêté un pied dans le vide, il se recale au milieu de sa case. */
  private settle(u: Person, deck: Deck, dt: number) {
    if (deck.firm(u.at.x, u.at.z, u.at.y, u.tall * 0.1)) return;
    const cell = this.cellOf(u, deck);
    if (cell < 0) return;
    const [dx, dz] = [deck.xOf(cell) - u.at.x, deck.zOf(cell) - u.at.z];
    const k = Math.min(1, (u.tall * dt) / (Math.hypot(dx, dz) || 1));
    u.at.x += dx * k;
    u.at.z += dz * k;
  }

  private turn(u: Person, want: number, dt: number) {
    u.yaw += wrap(want - u.yaw) * Math.min(1, dt * 9);
  }
  /** Se tourne vers un point du monde. */
  private face(u: Person, p: THREE.Vector3, dt: number) {
    const deck = this.deck(u.at);
    this.turn(u, Math.atan2(p.x - u.p.x, p.z - u.p.z) - (deck?.yaw ?? 0), dt);
  }

  /** Avance d'une case à l'autre, en grimpant ce qui dépasse. */
  private stroll(u: Person, deck: Deck, dt: number) {
    const cell = u.path[u.step];
    const [dx, dz] = [deck.xOf(cell) - u.at.x, deck.zOf(cell) - u.at.z];
    const d = Math.hypot(dx, dz);
    const hurry = u.kind === 'capitaine' ? 1 : u.at.host !== u.owner.id || this.ships.get(u.owner.id)!.raiders.length > 0 || this.ships.get(u.owner.id)!.target ? 1.5 : 1;
    const go = Math.min(d, TRADES[u.kind].pace * u.tall * hurry * dt);
    const [nx, nz] = d > 1e-4 ? [u.at.x + (dx / d) * go, u.at.z + (dz / d) * go] : [u.at.x, u.at.z];
    if (d > 0.02) this.turn(u, Math.atan2(dx, dz), dt);
    const here = deck.floor(u.at.x, u.at.z) ?? u.at.y;
    const next = deck.floor(nx, nz);
    if (next !== null && next > u.at.y + u.tall * 0.12) {
      // Une marche : on monte d'abord.
      u.play(Act.climb);
      u.at.y = Math.min(next, u.at.y + 2.4 * u.tall * dt);
      u.stride += dt * 9;
      if (next > u.at.y + u.tall * 0.12) return;
    } else {
      u.play(Act.walk);
      this.ease(u, next ?? here, dt);
    }
    if (next !== null) [u.at.x, u.at.z] = [nx, nz];
    u.stride += (go / u.tall) * 6.5;
    if (d - go < 0.03 || next === null) u.step++;
  }

  private cellOf(u: Person, deck: Deck) {
    const cell = deck.at(u.at.x, u.at.z);
    return cell >= 0 && deck.zone[cell] >= 0 ? cell : deck.nearest(u.at.x, u.at.z);
  }

  /** Se rend sur une case de n'importe quel pont de la machine où il est. Vrai quand il y est. */
  private go(u: Person, ship: Ship, deckIndex: number, cell: number): boolean {
    const deck = ship.decks[u.at.deck];
    const goal = ship.decks[deckIndex];
    if (!goal || cell < 0) return true;
    const here = this.cellOf(u, deck);
    if (here < 0) return true;
    if (deckIndex === u.at.deck) {
      if (here === cell) {
        if (Math.hypot(deck.xOf(cell) - u.at.x, deck.zOf(cell) - u.at.z) < deck.cell * 0.2 || (u.step >= u.steps && deck.firm(u.at.x, u.at.z, u.at.y, u.tall * 0.1))) return true;
        // Jusqu'au milieu de la case : au bord, il aurait un pied dans le vide.
        if (u.step >= u.steps || u.goal !== cell) {
          u.path[0] = cell;
          u.steps = 1;
          u.step = 0;
          u.goal = cell;
          u.goalDeck = deckIndex;
        }
        return false;
      }
      if (u.goal === cell && u.goalDeck === deckIndex && u.step < u.steps) return false;
      if (deck.zone[here] === deck.zone[cell]) {
        u.steps = deck.path(here, cell, u.path);
        u.step = 0;
        u.goal = cell;
        u.goalDeck = deckIndex;
        if (u.steps) return false;
      }
    }
    // Autre morceau de pont : au bord, puis un bond.
    goal.place(goal.xOf(cell), goal.height(cell), goal.zOf(cell), a);
    deck.local(a, b);
    const edge = deck.nearest(b.x, b.z, deck.zone[here]);
    if (edge !== here) {
      if (u.goal === edge && u.step < u.steps) return false;
      u.steps = deck.path(here, edge, u.path);
      u.step = 0;
      u.goal = edge;
      u.goalDeck = u.at.deck;
      if (u.steps) return false;
    }
    goal.local(u.p, b);
    this.hop(u, ship.f.id, deckIndex, goal.nearest(b.x, b.z, goal.zone[cell]));
    return false;
  }

  /** L'ennemi le plus proche sur la même machine. */
  private nearestFoe(u: Person, ship: Ship, far: number) {
    let best: Person | null = null;
    let least = far;
    for (const o of ship.folk) {
      if (o.owner === u.owner || !o.alive) continue;
      const d = o.p.distanceTo(u.p) + (o.at.deck === u.at.deck ? 0 : 4);
      if (d < least) [best, least] = [o, d];
    }
    return best;
  }

  private brawl(u: Person, ship: Ship, foe: Person) {
    u.aim = foe.id;
    if (foe.p.distanceTo(u.p) < (u.tall + foe.tall) * 0.62) {
      u.halt();
      u.play(Act.hit);
      return;
    }
    if (u.act === Act.hit) u.play(Act.idle);
    const deck = ship.decks[foe.at.deck];
    if (!deck) return;
    const cell = deck.at(foe.at.x, foe.at.z);
    this.go(u, ship, foe.at.deck, cell >= 0 && deck.zone[cell] >= 0 ? cell : deck.nearest(foe.at.x, foe.at.z));
  }

  /** Une case où flâner ou guetter : loin des autres, au bord pour qui surveille. */
  private lookout(u: Person, ship: Ship, rail: boolean) {
    const index = chance(0.6) ? 0 : Math.floor(Math.random() * ship.decks.length);
    const deck = ship.decks[index];
    let [best, most] = [-1, -Infinity];
    for (let i = 0; i < 14 && deck.open.length; i++) {
      const cell = deck.open[Math.floor(Math.random() * deck.open.length)];
      const [x, z] = [deck.xOf(cell), deck.zOf(cell)];
      let score = Math.random() * 2 + deck.height(cell) * 0.25 + (deck.sizes[deck.zone[cell]] < 14 ? -3 : 0);
      if (rail) score += (Math.abs(x) / deck.nx + Math.abs(z) / deck.nz) * 3;
      for (const o of ship.folk) if (o !== u && o.at.deck === index) score -= Math.max(0, 4 * u.tall - Math.hypot(o.at.x - x, o.at.z - z));
      if (score > most) [best, most] = [cell, score];
    }
    u.post = best;
    u.postDeck = index;
  }

  /** Chez lui : défendre, tirer, réparer, ou se préparer à l'abordage. */
  private atHome(u: Person, ship: Ship) {
    u.leaving = false;
    // Un crochet ennemi mord la coque : tout le monde va le faire sauter, sauf les tireurs.
    const hook = u.kind === 'tireur' ? null : this.mooring?.hook(u);
    if (hook) {
      if (this.go(u, ship, hook.deck, ship.decks[hook.deck]?.nearest(hook.x, hook.z) ?? -1)) u.play(Act.smash);
      return;
    }
    if (u.act === Act.smash) u.play(Act.idle);
    const intruder = ship.raiders.length ? this.nearestFoe(u, ship, Infinity) : null;
    if (u.kind === 'tireur') {
      const mark = this.mark(u, ship);
      u.aim = mark;
      if (mark) {
        u.halt();
        u.play(Act.shoot);
        return;
      }
      if (u.act === Act.shoot) u.play(Act.idle);
    } else if (u.kind === 'mecano' && this.guard(u, ship)) {
      return;
    } else if (u.kind === 'mecano') {
      const fire = this.fires(u.owner).find((o) => o.heat > 0);
      const hurt = u.owner.hull < u.owner.sturdy * 0.995;
      if (fire || hurt) {
        if (fire) {
          u.postDeck = 0;
          u.post = ship.decks[0].nearest(fire.at.x, fire.at.z);
        } else if (u.post < 0 || u.hits > 5) {
          this.lookout(u, ship, true);
          u.hits = 0;
        }
        if (this.go(u, ship, u.postDeck, u.post)) u.play(Act.fix);
        return;
      }
      if (u.act === Act.fix) u.play(Act.idle);
    } else if (intruder && (u.kind === 'abordeur' || intruder.p.distanceTo(u.p) < u.tall * 3)) {
      this.brawl(u, ship, intruder);
      return;
    } else if (ship.target) {
      this.muster(u, ship, ship.target);
      return;
    }
    if (u.act === Act.hit || u.act === Act.swing) u.play(Act.idle);
    u.aim = 0;
    // Rien à faire : il change de place de temps en temps.
    if (u.step >= u.steps && (u.rest -= 0.32) <= 0) {
      if (u.post < 0) this.lookout(u, ship, u.kind === 'tireur');
      if (this.go(u, ship, u.postDeck, u.post)) {
        u.post = -1;
        u.rest = 4 + Math.random() * 8;
      }
    }
  }

  /** Pendant un abordage, le mécano garde la vanne et cogne qui s'en approche. */
  private guard(u: Person, ship: Ship) {
    const valve = this.mooring?.valve(ship.f);
    if (!valve) return false;
    this.where(valve, a);
    const thief = ship.raiders.find((o) => o.alive && o.p.distanceTo(a) < 3.2 * u.tall);
    if (thief) this.brawl(u, ship, thief);
    else if (this.go(u, ship, valve.deck, ship.decks[valve.deck]?.nearest(valve.x, valve.z) ?? -1)) u.play(Act.fix);
    return true;
  }

  /** Va au bastingage le plus proche de la cible, fait tourner son grappin, et lance dès que c'est à portée. */
  private muster(u: Person, ship: Ship, foe: Fighter) {
    if (this.walkOver(u, ship, foe)) return;
    const there = this.ships.get(foe.id);
    // Plus de cordes : sans passerelle, on attend au bord que les câbles rapprochent les machines.
    if (this.mooring) return void (u.act === Act.swing && u.play(Act.idle));
    if (!there || foe.machine.buried || !this.landing(u, there)) return;
    // Mon bord le plus proche de cette case, là où personne n'attend déjà.
    this.where(u.rb, c);
    const deck = ship.decks[u.at.deck];
    deck.local(c, b);
    const here = this.cellOf(u, deck);
    const spare = (i: number) => (cx: number, cz: number) => this.crowd(ship.f.id, i, cx, cz, u);
    let index = u.at.deck;
    // Déjà en train de viser, il ne court pas après chaque mètre gagné.
    // En chemin, il garde sa place au bastingage : elle ne change pas à chaque pas des voisins.
    const bound = u.step < u.steps && u.goalDeck === index && deck.zone[u.goal] === deck.zone[here];
    // Arrivé au bord et à portée : il lance de là, même si une meilleure place s'est libérée.
    const set = u.step >= u.steps && u.goal >= 0 && u.goalDeck === index && this.stretch(u.at, u.rb) < this.reach(u.owner, foe) * 0.95;
    let cell = u.act === Act.swing || set ? here : here < 0 ? -1 : bound ? u.goal : deck.nearest(b.x, b.z, deck.zone[here], spare(index));
    let least = cell < 0 ? Infinity : Math.hypot(deck.xOf(cell) - b.x, deck.zOf(cell) - b.z);
    if (cell >= 0) {
      Object.assign(q, { x: deck.xOf(cell), y: deck.height(cell), z: deck.zOf(cell) });
      deck.place(q.x, q.y, q.z, q);
      // Trop court d'ici : il change de perchoir, si l'autre vaut le saut.
      if (q.distanceTo(c) > this.reach(u.owner, foe)) ship.decks.forEach((other, i) => {
        other.local(c, b);
        const [x, z] = [b.x, b.z];
        const k = other.nearest(x, z, -1, spare(i));
        if (k < 0) return;
        const d = Math.hypot(other.xOf(k) - x, other.zOf(k) - z) + 2 * u.tall;
        if (d < least) [index, cell, least] = [i, k, d];
      });
    }
    if (cell < 0) return;
    if (!this.go(u, ship, index, cell)) return;
    u.play(Act.swing);
    u.aim = -1 - foe.id;
    copy(u.ra, u.at);
    this.landing(u, there);
    const far = this.stretch(u.ra, u.rb);
    if (far > this.reach(u.owner, foe) || u.beat < RAID.windup) return;
    const over = there.decks[u.rb.deck];
    // Coque contre coque : pas besoin de corde.
    if (far < u.tall * 2.2) {
      this.hop(u, foe.id, u.rb.deck, over.at(u.rb.x, u.rb.z));
      return;
    }
    u.roped = true;
    u.homing = false;
    u.play(Act.hurl);
    this.hurry(u);
  }

  /** Choisit où atterrir chez l'autre, et l'écrit dans `rb`. */
  private landing(u: Person, there: Ship) {
    let least = Infinity;
    const { x, y, z } = u.p;
    there.decks.forEach((deck, i) => {
      deck.local(q.set(x, y, z), b);
      const cell = deck.nearest(b.x, b.z, -1, (cx, cz) => this.crowd(there.f.id, i, cx, cz, u));
      if (cell < 0) return;
      const d = Math.hypot(deck.xOf(cell) - b.x, deck.zOf(cell) - b.z) + Math.abs(deck.height(cell) - b.y) * 0.4;
      if (d >= least) return;
      least = d;
      u.rb.host = there.f.id;
      u.rb.deck = i;
      [u.rb.x, u.rb.y, u.rb.z] = [deck.xOf(cell), deck.height(cell), deck.zOf(cell)];
    });
    return least < Infinity;
  }

  /** Combien cette case est déjà prise par d'autres abordeurs, en mètres de détour. */
  private crowd(host: number, deck: number, x: number, z: number, not: Person) {
    let extra = 0;
    for (const o of this.all) {
      if (o === not || !o.alive) continue;
      const s = o.at.host === host ? o.at : o.roped && o.rb.host === host ? o.rb : null;
      if (!s || s.deck !== deck) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < o.tall * 1.1) extra += (o.tall * 1.1 - d) * 2.4;
    }
    return extra;
  }

  /** Le grappin a mordu : il s'élance. */
  private swingAcross(u: Person) {
    u.mode = Mode.rope;
    u.play(Act.hang);
    u.t = u.homing ? 1 : 0;
    this.where(u.ra, a);
    this.where(u.rb, b);
    u.span = Math.max(RAID.least, a.distanceTo(b) / RAID.crawl);
    u.face = Math.atan2(b.x - a.x, b.z - a.z) + (u.homing ? Math.PI : 0);
    this.look.bite(u.homing ? a : b);
    this.hurry(u);
  }

  private climb(u: Person, dt: number) {
    if (u.plank) return this.cross(u, dt);
    const [f, o] = [this.ships.get(u.ra.host)?.f, this.ships.get(u.rb.host)?.f];
    this.where(u.ra, a);
    this.where(u.rb, b);
    u.face = Math.atan2(b.x - a.x, b.z - a.z) + (u.homing ? Math.PI : 0);
    u.stride += dt * 9;
    const free = f && o ? this.stretch(u.ra, u.rb) <= this.reach(f, o) * RAID.snap : true;
    // Une machine qui sprinte secoue la corde.
    const shaken = f !== o && (f?.machine.sprinting || o?.machine.sprinting) && chance(RAID.shake * dt);
    if (!free || shaken || (o && !o.alive) || (f && !f.alive)) {
      this.cut(u);
      return;
    }
    u.t += ((u.homing ? -1 : 1) * dt) / u.span;
    if (u.t > 0 && u.t < 1) return;
    const end = u.homing ? u.ra : u.rb;
    copy(u.at, end);
    u.mode = Mode.deck;
    u.t = 0;
    u.play(Act.idle);
    u.halt();
    u.think = 0.1;
    if (u.homing) u.roped = false;
    this.arrive(u);
    this.hurry(u);
  }

  /** Sur une passerelle, il court. Si elle disparaît sous lui, il finit dans le sable. */
  private cross(u: Person, dt: number) {
    const [f, o] = [this.ships.get(u.ra.host)?.f, this.ships.get(u.rb.host)?.f];
    this.where(u.ra, a);
    this.where(u.rb, b);
    u.face = Math.atan2(b.x - a.x, b.z - a.z) + (u.homing ? Math.PI : 0);
    if (!f?.alive || !o?.alive || !this.mooring?.planks(f, o)) {
      u.plank = false;
      this.overboard(u, Math.random() - 0.5, Math.random() - 0.5);
      return;
    }
    if (u.kind === 'capitaine' && this.mooring.steer(u, dt)) return;
    u.play(Act.run);
    u.stride += (TRADES[u.kind].pace * 1.5 * 6.5 * dt);
    u.t += ((u.homing ? -1 : 1) * dt) / u.span;
    if (u.t > 0 && u.t < 1) return;
    copy(u.at, u.homing ? u.ra : u.rb);
    u.mode = Mode.deck;
    u.plank = u.homing = false;
    u.t = 0;
    u.play(Act.idle);
    u.halt();
    u.think = 0;
    this.arrive(u);
    this.hurry(u);
  }

  /** Prend la passerelle la moins encombrée pour passer chez l'autre. Vrai s'il s'en occupe. */
  walkOver(u: Person, ship: Ship, there: Fighter): boolean {
    const planks = this.mooring?.planks(ship.f, there);
    if (!planks) return false;
    let best: { here: Spot; far: Spot } | null = null;
    let least = Infinity;
    for (const [i, { a: one, b: two }] of planks.entries()) {
      const [here, far] = one.host === ship.f.id ? [one, two] : [two, one];
      const d = this.where(here, c).distanceTo(u.p) + (here.deck === u.at.deck ? 0 : 2 * u.tall) + ((u.id + i) % planks.length) * 1.5 * u.tall;
      if (d < least) [best, least] = [{ here, far }, d];
    }
    if (!best) {
      // Elles tombent encore : il attend au bord, l'arme haute.
      if (u.step >= u.steps) u.play(Act.idle);
      return true;
    }
    const { here, far } = best;
    const deck = ship.decks[here.deck];
    if (!deck) return true;
    if (!this.go(u, ship, here.deck, deck.nearest(here.x, here.z))) return true;
    copy(u.ra, here);
    copy(u.rb, far);
    u.roped = u.homing = false;
    u.plank = true;
    u.mode = Mode.rope;
    u.t = 0;
    u.span = Math.max(0.5, this.where(here, a).distanceTo(this.where(far, b)) / (TRADES[u.kind].pace * 1.6 * u.tall));
    u.play(Act.run);
    this.hurry(u);
    return true;
  }

  /** Il vient de poser le pied sur un pont. */
  private arrive(u: Person) {
    u.post = -1;
    u.hits = 0;
    if (u.at.host !== u.owner.id) {
      this.look.burst(u.p, 6, '#ffb35c');
      return;
    }
    u.leaving = false;
    u.astray = 0;
    if (!u.load) return;
    const { hud, arena } = this.stage;
    if (u.owner.local) u.owner.evolution.recover(u.load);
    if (u.owner === arena.me) hud.pop(`+${Math.round(u.load)} volés`, '#ffcf7a');
    u.load = 0;
    u.play(Act.cheer);
  }

  /** Fin d'un vol : sur un pont, ou dans le sable. */
  private touch(u: Person) {
    copy(u.at, u.to);
    u.t = 0;
    if (u.at.host >= 0) {
      const deck = this.deck(u.at);
      if (!deck || !this.ships.get(u.at.host)!.f.alive) {
        this.locate(u);
        this.overboard(u, 1, 0);
        return;
      }
      u.yaw = wrap(u.face - deck.yaw);
      this.stand(u);
      // Touché à mort pendant son bond : il s'écroule en arrivant, au lieu de rester debout.
      if (u.life <= 0) return this.die(u);
      this.arrive(u);
      return;
    }
    u.mode = Mode.sand;
    u.yaw = u.face;
    u.astray = 0;
    this.locate(u);
    this.look.thud(u.p, u.tall);
    this.hurry(u);
    if (u.falling && u.life > 0) u.life -= 8;
    if (u.life <= 0) this.die(u);
    else u.play(u.falling ? Act.roll : Act.run);
  }

  /** Dans le sable : il roule, se relève, et court après sa machine. */
  private wander(u: Person, dt: number) {
    const { at } = u;
    if (u.act === Act.dead || u.act === Act.lost) {
      at.y = heightAt(at.x, at.z);
      return;
    }
    let pace = 0;
    if (u.act === Act.roll) {
      pace = 5 * Math.max(0, 1 - u.beat / 1.1);
      if (u.beat > 1.4) u.play(Act.run);
    } else {
      const home = this.ships.get(u.owner.id);
      u.astray += dt;
      if (!home || !u.owner.alive || u.astray > RAID.stray) {
        if (u.load) this.spill(u);
        u.play(Act.lost);
        this.hurry(u);
        return;
      }
      const m = u.owner.machine;
      const [dx, dz] = [m.position.x - at.x, m.position.z - at.z];
      const d = Math.hypot(dx, dz);
      u.yaw += wrap(Math.atan2(dx, dz) - u.yaw) * Math.min(1, dt * 7);
      pace = d < m.plan.handling.girth ? 0 : 5.5 + u.tall * 1.2;
      if ((u.think -= dt) <= 0) {
        u.think = 0.25;
        if (!m.buried && !m.busy && d < Math.max(m.plan.handling.girth, m.plan.l * 0.5) + 5 + u.tall && this.landing(u, home)) {
          this.where(u.rb, b);
          const flat = Math.hypot(b.x - u.p.x, b.z - u.p.z);
          if (flat < m.plan.handling.girth + 4 + u.tall) {
            const cell = home.decks[u.rb.deck].at(u.rb.x, u.rb.z);
            if (b.y - u.p.y < u.tall * 2.4) this.hop(u, u.owner.id, u.rb.deck, cell);
            else {
              // Trop haut : les copains lui jettent une corde.
              copy(u.ra, u.at);
              u.roped = true;
              u.homing = false;
              this.swingAcross(u);
            }
            return;
          }
        }
      }
    }
    at.x += Math.sin(u.yaw) * pace * dt;
    at.z += Math.cos(u.yaw) * pace * dt;
    at.y = heightAt(at.x, at.z);
    u.stride += (pace / u.tall) * 3.2 * dt;
  }

  /** Chez l'ennemi : se battre, casser, voler, rentrer. */
  private away(u: Person, ship: Ship) {
    const home = this.ships.get(u.owner.id);
    if (!home || !u.owner.alive) {
      this.overboard(u, 1, 0, false);
      return;
    }
    const cap = Math.max(RAID.sack * u.might, ship.f.purse * RAID.fill);
    if (home.recall || u.load >= cap || (u.kind === 'pillard' && u.life < u.full * 0.45 && u.load > 0)) u.leaving = true;
    const foe = this.nearestFoe(u, ship, u.kind === 'abordeur' && !u.leaving ? 9 * u.tall : 1.6 * u.tall);
    if (foe && u.kind === 'abordeur') {
      this.brawl(u, ship, foe);
      return;
    }
    if (u.act === Act.hit) u.play(Act.idle);
    u.aim = -1 - ship.f.id;
    if (u.leaving) {
      this.goHome(u, ship, home);
      return;
    }
    if (u.post < 0) this.choosePost(u, ship);
    if (u.post < 0 || !this.go(u, ship, u.postDeck, u.post)) return;
    u.play(u.kind === 'pillard' ? Act.loot : Act.smash);
  }

  /** Le pillard va à la trémie ; l'abordeur va casser une tourelle, sinon n'importe quoi. */
  private choosePost(u: Person, ship: Ship) {
    const m = ship.f.machine;
    u.hits = 0;
    const valve = u.kind === 'pillard' ? null : this.mooring?.valve(ship.f);
    if (valve) {
      u.postDeck = valve.deck;
      u.post = ship.decks[valve.deck]?.nearest(valve.x, valve.z, -1, (cx, cz) => this.crowd(ship.f.id, valve.deck, cx, cz, u)) ?? -1;
      return;
    }
    if (u.kind === 'pillard') {
      const [x, , z] = m.plan.intake.at;
      u.postDeck = 0;
      u.post = ship.decks[0].nearest(x, z, -1, (cx, cz) => this.crowd(ship.f.id, 0, cx, cz, u));
      return;
    }
    const guns = m.fittings.find((f) => f.guns.length && !this.broken(ship, f.id));
    if (guns) {
      guns.guns[0].getWorldPosition(a);
      let least = Infinity;
      ship.decks.forEach((deck, i) => {
        deck.local(a, b);
        const cell = deck.nearest(b.x, b.z, -1, (cx, cz) => this.crowd(ship.f.id, i, cx, cz, u));
        if (cell < 0) return;
        const d = Math.hypot(deck.xOf(cell) - b.x, deck.zOf(cell) - b.z);
        if (d < least) [u.postDeck, u.post, least] = [i, cell, d];
      });
    } else this.lookout(u, ship, false);
  }

  private goHome(u: Person, ship: Ship, home: Ship) {
    if (this.walkOver(u, ship, home.f)) return;
    if (u.roped && u.rb.host === ship.f.id) {
      const deck = ship.decks[u.rb.deck];
      if (!this.go(u, ship, u.rb.deck, deck.at(u.rb.x, u.rb.z))) return;
      u.homing = true;
      this.swingAcross(u);
      return;
    }
    // Plus de corde : le bord le plus proche de chez soi, et on en relance une.
    const from = u.at.deck;
    if (!this.landing(u, home)) return;
    copy(u.ra, u.rb);
    this.where(u.ra, c);
    const deck = ship.decks[from];
    deck.local(c, b);
    if (!this.go(u, ship, from, deck.nearest(b.x, b.z, deck.zone[this.cellOf(u, deck)]))) return;
    copy(u.rb, u.at);
    if (this.stretch(u.ra, u.rb) <= this.reach(u.owner, ship.f)) {
      u.homing = true;
      u.roped = true;
      u.play(Act.hurl);
      this.hurry(u);
      return;
    }
    u.play(Act.idle);
    // Trop loin : après un moment, il se jette dans le sable.
    if ((u.astray += 0.32) > 4) this.overboard(u, c.x - u.p.x, c.z - u.p.z, false);
  }

  /** Ce que fait le geste en cours : coups, tirs, vols, réparations. */
  private work(u: Person, ship: Ship, dt: number) {
    const { arena } = this.stage;
    const trade = TRADES[u.kind];
    switch (u.act) {
      case Act.hit: {
        const foe = this.byId.get(u.aim);
        if (!foe?.alive || foe.at.host !== u.at.host || foe.p.distanceTo(u.p) > (u.tall + foe.tall) * 0.8) {
          u.play(Act.idle);
          return;
        }
        this.face(u, foe.p, dt);
        if (u.reload > 0) return;
        u.reload = trade.pause * (0.85 + Math.random() * 0.3);
        u.beat = 0;
        const brute = u.kind === 'abordeur' || u.kind === 'capitaine';
        const melee = this.mooring?.melee(ship.f, foe);
        arena.tell('wound', { unit: foe.id, who: foe.owner.id, by: u.owner.id, amount: trade.blow * u.might * (0.8 + Math.random() * 0.4) * (melee?.soft ?? 1) * (this.mooring?.tilt(foe) ?? 1), push: [foe.p.x - u.p.x, foe.p.z - u.p.z], heavy: brute && chance(melee?.fling ?? 0.55) });
        return;
      }
      case Act.shoot: {
        if (!this.target(u.aim, a)) return;
        this.face(u, a, dt);
        if (u.reload > 0) return;
        u.reload = trade.pause * (u.kind === 'capitaine' ? 2.2 : 1) * (0.85 + Math.random() * 0.3);
        u.beat = 0;
        this.fire(u, a);
        return;
      }
      case Act.smash: {
        if (u.reload > 0) return;
        u.reload = RAID.beat;
        u.beat = 0;
        this.look.burst(u.p, 5, '#ffb35c');
        // Chez lui, il tape sur un crochet ennemi ; amarré, sur la vanne d'en face.
        if (ship.f === u.owner) return this.mooring?.pry(u);
        if (this.mooring?.valve(ship.f)) return;
        ship.f.machine.body.worldToLocal(b.copy(u.p));
        this.batter(ship.f, u, RAID.smash * u.might, b, 'abordage', this.nearGun(ship, u));
        if (++u.hits < RAID.jamHits) return;
        // Avec les combats, c'est la tourelle frappée qui lâche, et son propriétaire le dit.
        if (!this.fray && ship.jammed <= 0 && ship.f.machine.fittings.some((f) => f.guns.length)) arena.tell('jam', { who: ship.f.id, by: u.owner.id, seconds: RAID.jamFor });
        u.post = -1;
        return;
      }
      case Act.loot: {
        if (u.reload > 0 || u.asked > 0) return;
        u.reload = RAID.grabBeat;
        u.beat = 0;
        // Sans réponse au bout d'un moment, on redemande : celui d'en face est peut-être parti.
        u.asked = 3;
        arena.tell('pinch', { who: ship.f.id, by: u.owner.id, unit: u.id, want: Math.round(Math.max(RAID.grab * u.might, ship.f.purse * RAID.share)) });
        return;
      }
      case Act.fix: {
        const f = u.owner;
        const fire = this.fires(f).find((o) => o.heat > 0);
        const healing = this.mooring?.heal(u, dt);
        if (healing) u.aim = 0;
        else if (fire) fire.heat = Math.max(0, fire.heat - dt * 0.35 * u.might);
        else if (this.fray) this.fray.mend(f, RAID.mend * u.might * dt);
        else f.hull = Math.min(f.sturdy, f.hull + RAID.mend * u.might * dt);
        if (u.reload > 0) return;
        u.reload = 0.55;
        u.hits++;
        this.look.weld(u);
        return;
      }
      case Act.cheer:
        if (u.beat > 1.2) u.play(Act.idle);
    }
  }

  /** La tourelle à portée de barre à mine, s'il y en a une qui marche encore. */
  private nearGun(ship: Ship, u: Person): PieceId | undefined {
    let best: PieceId | undefined;
    let least = u.tall * 2.2;
    for (const f of ship.f.machine.fittings) for (const gun of f.guns) {
      const d = gun.getWorldPosition(c).distanceTo(u.p);
      if (d < least && !this.broken(ship, f.id)) [best, least] = [f.id, d];
    }
    return best;
  }

  /** Où se trouve ce qu'il vise. */
  target(aim: number, out: THREE.Vector3) {
    if (!aim) return false;
    if (aim > 0) {
      const foe = this.byId.get(aim);
      if (!foe) return false;
      out.copy(foe.p).y += foe.tall * 0.6;
      return true;
    }
    const f = this.stage.arena.fighter(-1 - aim);
    if (!f) return false;
    out.copy(f.machine.body.position).y += f.machine.plan.h * 0.1;
    return true;
  }

  /** D'abord les intrus, puis ceux qui arrivent ou s'enfuient avec un sac, puis l'équipage, puis la machine. */
  private mark(u: Person, ship: Ship) {
    const range = 20 + 5.5 * ship.f.machine.plan.u;
    if (ship.f.machine.air < -1) return 0;
    let [best, least] = [0, Infinity];
    for (const o of this.all) {
      if (o.owner === u.owner || !o.alive || o.mode === Mode.hatch || this.sheltered(o)) continue;
      const d = o.p.distanceTo(u.p);
      if (d > range) continue;
      const aboard = o.at.host === u.owner.id && o.mode === Mode.deck;
      const coming = (o.mode === Mode.rope || o.act === Act.hurl) && o.rb.host === u.owner.id;
      const score = d + (aboard ? 0 : coming ? 100 : o.load > 0 ? 200 : 300);
      if (score < least) [best, least] = [o.id, score];
    }
    if (best) return best;
    for (const f of this.stage.arena.fighters) {
      if (f === u.owner || !f.alive || f.machine.buried || this.safe(f)) continue;
      const d = f.machine.position.distanceTo(u.p) - f.machine.plan.handling.girth;
      if (d < range && d < least) [best, least] = [-1 - f.id, d];
    }
    return best;
  }

  private fire(u: Person, at: THREE.Vector3) {
    const { arena } = this.stage;
    const blow = TRADES.tireur.blow * (u.kind === 'capitaine' ? 3 : 1);
    this.look.shot(u, at);
    if (u.aim > 0) {
      const foe = this.byId.get(u.aim)!;
      const d = foe.p.distanceTo(u.p);
      const range = 20 + 5.5 * u.owner.machine.plan.u;
      if (!chance(0.85 - 0.45 * (d / range))) return;
      arena.tell('wound', { unit: foe.id, who: foe.owner.id, by: u.owner.id, amount: blow * u.might * (this.mooring?.melee(u.owner)?.soft ?? 1) * (this.mooring?.tilt(foe) ?? 1), push: [foe.p.x - u.p.x, foe.p.z - u.p.z], heavy: chance(0.15) });
      return;
    }
    const f = arena.fighter(-1 - u.aim);
    if (!f) return;
    // Sur la tôle, une balle de fusil ne fait presque rien.
    f.machine.body.worldToLocal(b.copy(at));
    this.batter(f, u, 0.5 * u.might, b, 'fusil');
  }

  // ------------------------------------------------------------ Coups, chutes, sacs

  private takeWound({ unit, who, by, amount, push, heavy, boot }: { unit: number; who: number; by: number; amount: number; push: [number, number]; heavy: boolean; boot?: boolean }) {
    const u = this.byId.get(unit);
    if (!u?.alive || u.mode === Mode.hatch) return;
    u.flash = 1;
    this.look.blood(u, heavy);
    if (!this.stage.arena.fighter(who)?.local) return;
    void by;
    u.life -= amount;
    const n = Math.hypot(push[0], push[1]) || 1;
    const [dx, dz] = [push[0] / n, push[1] / n];
    const done = u.life <= 0;
    if (u.mode === Mode.rope && u.plank) {
      // Sur une passerelle, un coup de pied ne pardonne pas.
      if (!done && !boot) return;
      u.plank = false;
      if (u.load) this.spill(u);
      this.overboard(u, dx, dz);
      return;
    }
    if (u.mode === Mode.rope) {
      if (done || chance(heavy ? 0.6 : 0.2)) this.cut(u);
      return;
    }
    if (u.mode === Mode.deck) {
      const deck = this.deck(u.at);
      if (!deck) return;
      const { yaw } = deck;
      const [lx, lz] = [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
      const edge = deck.brink(u.at.x, u.at.z, lx, lz, u.tall * (boot ? 3.4 : done ? 2.6 : 1.5));
      // Un capitaine tient mieux debout : il n'y a qu'un coup de pied pour le jeter.
      if (edge && (boot || done || (heavy && u.kind !== 'capitaine' && chance(0.7)))) {
        if (done && u.load) this.spill(u);
        this.overboard(u, dx, dz);
        return;
      }
      if (boot && !done) this.reel(u, deck, lx, lz);
      if (!done && u.kind !== 'capitaine' && (boot || (heavy && chance(0.45)))) {
        u.halt();
        u.play(Act.down);
        if (u.at.host === u.owner.id) u.roped = false;
        this.hurry(u);
      }
    }
    if (done) this.die(u);
  }

  /** Le coup de pied le fait reculer d'un ou deux pas, tant qu'il y a du pont. */
  private reel(u: Person, deck: Deck, dx: number, dz: number) {
    for (let i = 0; i < 8; i++) {
      const [x, z] = [u.at.x + dx * u.tall * 0.2, u.at.z + dz * u.tall * 0.2];
      const h = deck.floor(x, z);
      if (h === null || Math.abs(h - u.at.y) > u.tall * 0.5) return;
      [u.at.x, u.at.y, u.at.z] = [x, h, z];
    }
  }

  private die(u: Person) {
    if (u.owner.local) this.mooring?.lost(u, 'coup');
    u.life = Math.min(u.life, 0);
    if (u.load) this.spill(u);
    u.halt();
    if (u.roped && u.mode !== Mode.rope) u.roped = false;
    u.play(Act.dead);
    this.hurry(u);
  }

  /** Le sac roule dans le sable. */
  private spill(u: Person) {
    const amount = Math.round(u.load);
    u.load = 0;
    if (!amount) return;
    const m = this.ships.get(u.at.host)?.f.machine;
    let { x, z } = u.p;
    if (m) {
      // D'un pont, il tombe du côté le plus proche.
      const [dx, dz] = [x - m.position.x, z - m.position.z];
      const n = Math.hypot(dx, dz) || 1;
      const out = Math.max(0, m.plan.handling.girth + 1 + u.tall - n);
      x += (dx / n) * out;
      z += (dz / n) * out;
    }
    const { x: fx, y: fy, z: fz } = u.p;
    this.stage.arena.tell('sack', { key: `sack:${u.id}:${++this.bags}`, from: [fx, fy + u.tall * 0.6, fz], x, z, amount, full: true });
  }

  /** Un sac par terre : la première machine qui passe, ou le premier pillard à pied, le prend. */
  private gather(dt: number) {
    const { arena } = this.stage;
    for (const s of this.sacks) {
      s.age += dt;
      if (s.asked || s.age < 1.6) continue;
      for (const f of arena.fighters) {
        if (!f.local || !f.alive || f.machine.air) continue;
        const m = f.machine;
        if (Math.hypot(m.position.x - s.at.x, m.position.z - s.at.z) > Math.max(m.plan.handling.girth, m.plan.l * 0.5) + 1.2) continue;
        s.asked = true;
        arena.claim(s.key, f.id);
        // Pris sur-le-champ quand on joue seul : la liste vient de changer.
        return;
      }
    }
  }

  /** Ils ne se marchent pas dessus. */
  private jostle(ship: Ship, dt: number) {
    const { folk } = ship;
    for (let i = 1; i < folk.length; i++) for (let j = 0; j < i; j++) {
      const [u, o] = [folk[i], folk[j]];
      if (u.at.deck !== o.at.deck || u.mode !== Mode.deck || o.mode !== Mode.deck) continue;
      const [dx, dz] = [u.at.x - o.at.x, u.at.z - o.at.z];
      const least = (u.tall + o.tall) * 0.27;
      const d = Math.hypot(dx, dz);
      if (d >= least) continue;
      const k = ((least - d) / (d || 1)) * Math.min(1, dt * 6) * 0.5;
      const deck = ship.decks[u.at.deck];
      this.nudge(u, deck, d ? dx * k : 0.05, d ? dz * k : 0.03);
      this.nudge(o, deck, d ? -dx * k : -0.05, d ? -dz * k : -0.03);
    }
  }
  private nudge(u: Person, deck: Deck, dx: number, dz: number) {
    if (!u.owner.local || !u.alive || !deck) return;
    const cell = deck.at(u.at.x + dx, u.at.z + dz);
    if (cell < 0 || deck.zone[cell] < 0 || Math.abs((deck.floor(u.at.x + dx, u.at.z + dz) ?? 1e3) - u.at.y) > u.tall * 0.3) return;
    u.at.x += dx;
    u.at.z += dz;
  }

  /** Retire ceux qui ont fini. */
  private sweep() {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const u = this.all[i];
      const over = u.life < -900 || ((u.act === Act.dead || u.act === Act.lost) && u.beat > 3.2) || (!u.owner.local && this.time - u.heard > 6);
      if (!over) continue;
      if (u.life > -900) this.look.thud(u.p, u.tall * 0.7);
      this.all.splice(i, 1);
      this.byId.delete(u.id);
    }
  }

  // ------------------------------------------------------------ Réseau

  /** Raconte mes équipages aux autres : 5 fois par seconde, tout de suite quand quelqu'un saute ou tombe. */
  private speak(dt: number) {
    const { arena } = this.stage;
    for (const ship of this.ships.values()) {
      ship.spoken += dt;
      if (!arena.wire || !ship.f.local) continue;
      // En plein abordage, on se vise à l'œil : les nouvelles vont deux fois plus vite.
      if (ship.spoken < (ship.urgent ? 0.05 : this.mooring?.valve(ship.f) ? 0.1 : 0.2)) continue;
      const all: number[] = [];
      for (const u of this.all) if (u.owner === ship.f) pack(u, CAST, all);
      // Personne à bord : inutile de le répéter.
      if (!all.length && !ship.urgent && ship.spoken < 2) continue;
      ship.spoken = 0;
      ship.urgent = false;
      arena.tell('troop', { who: ship.f.id, all });
    }
  }

  private hearTroop(who: number, all: number[]) {
    const f = this.stage.arena.fighter(who);
    if (!f || f.local) return;
    const r = new Reader(all);
    while (r.more) {
      const [id, kind, life, full, might, tall] = [r.next(), CAST[r.next()], r.next(), r.next(), r.real(), r.real()];
      let u = this.byId.get(id);
      const fresh = !u;
      if (!u) u = new Person(id, kind, f, life, full, might, tall);
      u.heard = this.time;
      u.life = life;
      const mode = r.next() as Mode;
      const act = r.next() as Act;
      const yaw = r.real();
      u.load = r.next();
      u.aim = r.next();
      r.spot(u.told);
      const flags = r.next();
      const jumped = fresh || mode !== u.mode || u.told.host !== u.at.host || u.told.deck !== u.at.deck;
      if (flags & 1 || mode === Mode.rope) {
        const [t, span, arc] = [r.real(), r.real(), r.real()];
        if (jumped || Math.abs(t - u.t) > 0.35) u.t = t;
        u.span = span;
        u.arc = arc;
      }
      if (flags & 1) r.spot(u.to);
      const had = u.roped;
      u.roped = (flags & 2) > 0;
      u.plank = (flags & 16) > 0;
      if (u.roped || u.plank) {
        r.spot(u.ra);
        r.spot(u.rb);
      } else if (had) this.look.snap(this.onRope(u, 0.5, q));
      u.falling = (flags & 4) > 0;
      u.homing = (flags & 8) > 0;
      if (fresh && act === Act.rise) this.ships.get(who)!.opened = 0.5;
      if (jumped) copy(u.at, u.told);
      if (mode === Mode.air) {
        if (u.mode !== Mode.air) {
          this.where(u.at, a);
          this.where(u.to, b);
          u.face = Math.atan2(b.x - a.x, b.z - a.z);
        }
        copy(u.at, u.told);
      }
      if (u.mode === Mode.air && mode === Mode.sand) this.look.thud(this.where(u.told, q), u.tall);
      u.mode = mode;
      u.play(act);
      u.yaw = jumped ? yaw : u.yaw + wrap(yaw - u.yaw) * 0.6;
      if (fresh) this.add(u);
    }
    // Ceux dont il ne parle plus n'existent plus.
    for (const u of this.all) if (u.owner === f && u.heard !== this.time) u.life = -1e3;
  }

  /** La copie d'un personnage simulé ailleurs : elle rejoint ce qu'on en a dit. */
  private echo(u: Person, dt: number) {
    const { at, told } = u;
    u.reload -= dt;
    if (u.mode === Mode.air) {
      u.t = Math.min(1, u.t + dt / u.span);
      return;
    }
    if (u.mode === Mode.rope) {
      u.t = THREE.MathUtils.clamp(u.t + ((u.homing ? -1 : 1) * dt) / u.span, 0, 1);
      u.stride += dt * 9;
      this.where(u.ra, a);
      this.where(u.rb, b);
      u.face = Math.atan2(b.x - a.x, b.z - a.z) + (u.homing ? Math.PI : 0);
      return;
    }
    const [dx, dz] = [told.x - at.x, told.z - at.z];
    const d = Math.hypot(dx, dz);
    if (d > 6 * u.tall) copy(at, told);
    else if (d > 0.01) {
      const go = Math.min(d, Math.max(d * 5, 1.2 * u.tall) * dt);
      at.x += (dx / d) * go;
      at.z += (dz / d) * go;
      u.stride += (go / u.tall) * 6.5;
    }
    if (u.mode === Mode.sand) {
      at.y = heightAt(at.x, at.z);
      return;
    }
    // Les pieds suivent la tôle d'ici, pas celle qu'on nous a décrite.
    const floor = this.deck(at)?.floor(at.x, at.z);
    this.ease(u, u.kind === 'capitaine' ? told.y : (floor ?? told.y), dt);
    if (u.reload > 0) return;
    if (u.act === Act.shoot && this.target(u.aim, a)) {
      u.reload = TRADES.tireur.pause;
      u.beat = 0;
      this.look.shot(u, a);
    } else if (u.act === Act.smash || u.act === Act.hit) {
      u.reload = RAID.beat;
      u.beat = 0;
      if (u.act === Act.smash) this.look.burst(u.p, 5, '#ffb35c');
    } else if (u.act === Act.fix) {
      u.reload = 0.55;
      this.look.weld(u);
    }
  }
}
