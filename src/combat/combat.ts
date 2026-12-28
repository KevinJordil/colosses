import * as THREE from 'three';
import { stompRadius } from '../shapes/leap';
import type { Fighter, Kit } from '../arena';
import type { Colossus } from '../colossus';
import { Evolution } from '../evolution';
import { Machine } from '../machine';
import { WIND } from '../materials';
import { PIECES, type PieceId } from '../pieces';
import { REVANCHE } from '../revanche';
import type { Site } from '../sites';
import type { Part as Piece, Stage } from '../stage';
import { heightAt, PLAY_RADIUS } from '../terrain';
import { bearing, bulkOf, fromBehind, gapOf, hidden, massOf, REAR, skinPoint, type Part } from './body';
import { Board } from './board';
import { Cables } from './cables';
import { Close } from './close';
import { Charge, CHARGE } from './charge';
import { HEAVY, NOBODY, TITAN } from './events';
import { Dents, flare, Shards, slab, Tracers } from './fx';
import { Gunner } from './gunner';
import { Armour, SPLIT } from './armour';
import { Salvo } from './salvo';
import { Shells } from './shells';
import { FRENZY, Stakes } from './stakes';
import { Titan } from './titan';
import { BREACH, Wounds } from './wounds';
import { Turrets } from './turrets';
import { sink, wreckOf } from './wreck';
import type { Blow as Wound } from './ledger';
import { Knees } from '../boarding/kneel';
import { forceOf, KNEEL } from '../boarding/tuning';
import './combat.css';

/** Coque retirée par seconde par une seule tourelle qui ferait toujours mouche, selon la taille du tireur. */
export const POWER = [3, 5.4, 8.8];
/** Secondes sans prendre de coup avant de se réparer, et part de coque rendue par seconde. */
const CALM = 8;
const MEND = 0.012;
/** Part du poids qui reste dans la carcasse, selon la taille : un gros perd gros, un petit qui vient de renaître presque rien. */
export const LOSS = { shed: [0.1, 0.18, 0.24], purse: 0.5 };
/** Le coup dans le dos d'un Bolide (`ambush`) : entier collé à l'autre, plus rien au-delà. En mètres, bord à bord. Le reste du monde garde le même bonus à toute distance. */
export const AMBUSH = { near: 14, far: 34 };
/** Secondes entre la destruction et le retour. */
export const AWAY = 7;
/** Part de la coque à arracher au même endroit pour que ça lâche. */
const GIVES = { train: 0.07, arme: 0.04 };

/** Une carcasse, en mots : de quoi la refaire ailleurs. */
interface Tale {
  who: number;
  key: string;
  scrap: number;
  loot: PieceId | null;
  x: number;
  z: number;
  yaw: number;
  kit: Kit;
}

/** Tout ce que le combat retient d'une machine, en plus de sa coque. */
export class Vital {
  /** De combien elle boite, à l'image. */
  ache = 0;
  /** Secondes depuis le dernier coup reçu, et qui l'a donné. */
  calm = 99;
  by = NOBODY;
  /** La dernière autre machine à l'avoir touchée : la tempête ou un mur ne l'efface pas. */
  foe = NOBODY;
  /** Secondes depuis le dernier coup venu d'une autre machine. */
  grudge = 99;
  corroded = 0;
  burning = 0;
  slick = 0;
  /** Ce qui ne marche plus, et pour combien de temps. */
  readonly broken = new Map<string, number>();
  readonly strain = new Map<string, number>();
  readonly push = new THREE.Vector3();
  /** Protégée, juste après son retour. */
  safe = 0;
  /** Secondes avant de revenir ; null tant qu'elle roule. */
  back: number | null = null;
  lives = 0;
  sturdy = 0;
  choices: PieceId[] = [];
  /** La pièce restée dans son épave : elle ne revient pas avec elle. */
  left: PieceId | null = null;
  /** Qui l'a détruite, et le poids qu'elle lui reprendra en le mettant à genoux. */
  owed: { by: number; weight: number } | null = null;
  /** Pièces qui pendent. */
  readonly loose = new Map<PieceId, number>();
  /** Fumée en attente. */
  smoke = 0;
}

interface Blow {
  who: Fighter;
  by: number;
  amount: number;
  at: [number, number, number];
  cause: string;
  zone: Part;
  left: number;
}

/** Ce que main prête en plus au combat. */
export interface Bench {
  readonly titan: Colossus;
  readonly prizes: import('../cargo').Cargo;
  readonly harpoon: import('../harpoon').Harpoon;
  readonly seated: boolean;
  /** Ramène la caméra derrière ma machine. */
  recentre(): void;
}

/** Le combat entre machines : il compte les coups, fait tomber les coques, et ramène les perdants. */
export class Combat implements Piece {
  readonly turrets: Turrets;
  readonly shells: Shells;
  readonly salvo: Salvo;
  readonly armour: Armour;
  readonly cables: Cables;
  readonly titan: Titan;
  readonly gunner: Gunner;
  readonly close: Close;
  /** Le corps à corps : la charge et la parade. */
  readonly charge: Charge;
  readonly board: Board;
  readonly stakes: Stakes;
  /** À genoux au lieu de mourir (src/boarding). */
  readonly knees: Knees;
  /** Amarrée à une autre : personne ne touche sa coque. À brancher par src/boarding. */
  moored: (f: Fighter) => boolean = () => false;
  /** Ce qui lui reste d'allure quand des câbles lourds la retiennent. */
  towed: (f: Fighter) => number = () => 1;
  readonly tracers = new Tracers();
  readonly shards = new Shards();
  /** De vrais pans de coque, à la couleur de leur machine. */
  readonly slabs = new Shards(40, slab());
  readonly dents = new Dents();
  readonly wounds = new Wounds();
  /** Zone permise pour revenir en jeu ; la fin de partie peut la resserrer. */
  allowed: (x: number, z: number) => boolean = () => true;
  /** Secondes à l'abri au retour, et si revenir vaut encore le coup. À brancher par la partie : les mêmes chez tous. */
  shelter: () => number = () => 7;
  worthwhile: (f: Fighter) => boolean = () => true;
  /** La dernière vie a commencé : détruit veut dire éliminé. */
  final: () => boolean = () => false;
  /** Éliminé pour de bon : ce qu'on lui dit à la place du compte à rebours. */
  outed: (f: Fighter) => string | null = () => null;
  /** Faux pendant le compte à rebours et après la fin : personne ne blesse personne. */
  running: () => boolean = () => true;
  /** Une explosion ou une onde de choc, dite une seule fois : chez celui qui l'a causée. Pour ce qui n'est pas de la tôle. */
  onBlast: (at: THREE.Vector3, radius: number, amount: number, by: number) => void = () => {};
  /** Les murs qui arrêtent les tirs (src/buildings). */
  cover: { ray(ray: THREE.Ray, far: number): number; between(a: THREE.Vector3, b: THREE.Vector3): boolean } | null = null;
  /** Une carcasse vient de tomber : la carte la note. */
  onWreck: (site: Site) => void = () => {};
  private vitals = new Map<number, Vital>();
  private blows = new Map<string, Blow>();
  private wrecks: Site[] = [];
  /** Comment refaire chaque carcasse chez quelqu'un qui arrive. */
  private tales = new Map<Site, Tale>();
  private stomps = new Map<number, number>();
  private tints = new Map<string, THREE.Color>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private n = new THREE.Vector3();

  constructor(readonly stage: Stage, readonly bench: Bench) {
    this.turrets = new Turrets(this);
    this.shells = new Shells(this);
    this.salvo = new Salvo(this);
    this.armour = new Armour(this);
    this.cables = new Cables(this);
    this.titan = new Titan(this);
    this.gunner = new Gunner(this);
    this.close = new Close(this);
    this.charge = new Charge(this);
    this.board = new Board(this);
    this.stakes = new Stakes(this);
    this.knees = new Knees(this);
    stage.scene.add(this.tracers.mesh, this.shards.mesh, this.shells.group, this.salvo.group, this.close.group, this.slabs.mesh, this.cables.group);
    const { arena } = stage;
    this.keepsake();
    arena.on('hurt', ({ who, by, amount, at, cause, zone }) => {
      const f = arena.fighter(who);
      if (f?.alive) this.take(f, by, amount, at, cause, (zone ?? 'coque') as Part);
    });
    arena.on('felt', (d) => {
      const f = arena.fighter(d.who);
      if (!f) return;
      this.armour.settle(f, d.plates);
      this.board.felt(f, d);
    });
    arena.on('broken', ({ who, by, what, seconds }) => {
      const f = arena.fighter(who);
      if (!f) return;
      this.of(f).broken.set(what, seconds);
      if (what === 'train' && f.local) f.machine.jolt(-3);
      this.board.broke(f, by, what);
    });
    arena.on('shove', ({ who, x, z, up }) => {
      const f = arena.fighter(who);
      if (!f?.alive) return;
      f.machine.jolt(up);
      if (f.local) this.of(f).push.add(this.p.set(x, 0, z)).clampLength(0, 26);
    });
    arena.on('down', (data) => {
      const f = arena.fighter(data.who);
      if (f) this.fall(f, data);
    });
    for (const name of ['kneel', 'down'] as const) arena.on(name, ({ who, by }) => this.avenge(who, by));
    arena.on('reborn', ({ who, x, z, yaw, kit }) => {
      const f = arena.fighter(who);
      if (!f) return;
      const { machine } = f;
      const vital = this.of(f);
      if (!f.local) f.evolution.wear(kit);
      machine.position.set(x, 0, z);
      machine.yaw = yaw;
      [machine.speed, machine.turn, machine.air, machine.limp] = [0, 0, 0, 1];
      machine.buried = false;
      machine.puppet = null;
      machine.root.visible = true;
      machine.rebuild(false, true);
      f.feeding.rebase(machine);
      f.alive = true;
      f.hull = f.sturdy;
      Object.assign(vital, { calm: 99, grudge: 99, by: NOBODY, foe: NOBODY, corroded: 0, burning: 0, slick: 0, safe: this.shelter(), back: null, sturdy: f.sturdy, choices: [] });
      for (const m of [vital.broken, vital.strain, vital.loose]) m.clear();
      vital.push.set(0, 0, 0);
      f.settle();
      stage.dust(this.p.set(x, heightAt(x, z), z), 40, 2, 12);
      if (f === arena.me) {
        document.body.classList.remove('fallen');
        bench.recentre();
        const { owed } = vital;
        const foe = owed && arena.fighter(owed.by);
        stage.hud.note(`Te revoilà. Tu regrandis ${REVANCHE.back} fois plus vite, et personne ne te touche pendant ${Math.round(vital.safe)} s.${foe ? ` Mets ${foe.name} à genoux : tu reprends tes ${owed.weight} t` : ''}`, 7);
      }
    });
  }

  begin() {
    this.vitals.clear();
    this.blows.clear();
    this.pains.clear();
    this.stomps.clear();
    this.gulps = [];
    for (const s of this.wrecks) sink(s);
    this.wrecks = [];
    this.tales.clear();
    this.tracers.clear();
    this.shards.clear();
    this.slabs.clear();
    this.dents.clear();
    this.wounds.clear();
    for (const part of [this.turrets, this.shells, this.salvo, this.armour, this.cables, this.titan, this.gunner, this.close, this.charge, this.board, this.stakes, this.knees]) part.begin();
    document.body.classList.remove('fallen');
  }

  /** L'état de combat d'une machine. */
  of(f: Fighter): Vital {
    let v = this.vitals.get(f.id);
    if (!v) this.vitals.set(f.id, (v = new Vital()));
    return v;
  }

  /** Qui tire sur qui, en ce moment, tourelles et siège compris. */
  get firing(): ReadonlyMap<Fighter, Fighter> {
    return this.turrets.aims;
  }

  /** Son nom, ou celui du titan. */
  nameOf(id: number) {
    const f = this.stage.arena.fighter(id);
    return f ? (f === this.stage.arena.me ? 'Toi' : f.name) : id === TITAN ? 'Le Titan' : 'Le désert';
  }

  tint(team: string) {
    let c = this.tints.get(team);
    if (!c) this.tints.set(team, (c = flare(team)));
    return c;
  }

  /** Peut-on lui faire du mal, là ? */
  /** En trêve : ni coups donnés, ni coups reçus. Le tuto s'en sert. */
  truce: (id: number) => boolean = () => false;
  open(f: Fighter) {
    return f.alive && !this.truce(f.id) && this.of(f).safe <= 0 && !this.moored(f);
  }

  /** L'abri du retour vaut dans les deux sens : on ne le touche pas, il ne touche personne. */
  harmless(by: number) {
    const f = by >= 0 ? this.stage.arena.fighter(by) : undefined;
    return !!f?.alive && (this.of(f).safe > 0 || this.truce(f.id));
  }

  /** À genoux : à bout de coque, elle rampe, et c'est là qu'on l'aborde. */
  kneeling(f: Fighter) {
    return this.knees.of(f);
  }

  /** Cette pièce ne répond plus. */
  jammed(f: Fighter, piece: string) {
    return (this.of(f).broken.get(piece) ?? 0) > 0;
  }

  /**
   * Un coup porté à `who`, décidé ici, par celui qui frappe (`by` : sa place, ou TITAN, ou NOBODY).
   * `at` est dans le repère de sa caisse. Les petits coups répétés partent groupés.
   */
  hurt(who: Fighter, by: number, amount: number, at: THREE.Vector3 | [number, number, number] | null, cause: string, zone: Part = 'coque') {
    if (!(amount > 0) || !this.open(who) || this.harmless(by)) return;
    const hitter = by >= 0 && by !== who.id ? this.stage.arena.fighter(by) : undefined;
    if (hitter) amount *= forceOf(cause, hitter.evolution.size);
    const spot: [number, number, number] = at ? (at instanceof THREE.Vector3 ? [at.x, at.y, at.z] : at) : [0, 0, 0];
    const key = [who.id, by, cause, zone].join();
    const blow = this.blows.get(key);
    if (blow) {
      blow.amount += amount;
      blow.at = spot;
    } else this.blows.set(key, { who, by, amount, at: spot, cause, zone, left: HEAVY.has(cause) ? 0 : 0.28 });
  }

  /** Ce qu'un coup déjà pesé retire vraiment : l'acide, le blindage ouvert, et le genou à terre comptent. */
  bleeds(f: Fighter, amount: number, cause: string) {
    return this.knees.spare(f, amount * (this.of(f).corroded > 0 && cause !== 'acide' ? 1.4 : 1) * this.armour.lets(f, cause), cause);
  }
  /** Des coups déjà pesés, avant qu'ils n'arrivent : la part de sa vie qu'ils coûteraient, l'un après l'autre. */
  foretell(who: Fighter, amounts: number[], cause: string, by: number = NOBODY) {
    const sour = this.of(who).corroded > 0 && cause !== 'acide' ? 1.4 : 1;
    const lets = this.armour.foretell(who, by, amounts.map((a) => a / who.sturdy), cause);
    const down = this.knees.of(who);
    let sum = 0;
    amounts.forEach((a, i) => {
      const real = a * sour * lets[i];
      // À genoux, chaque coup est plafonné ; debout, c'est le total qui s'arrête au plancher.
      sum = down ? sum + this.knees.spare(who, real, cause) : this.knees.spare(who, sum + real, cause);
    });
    return Math.min(Math.max(0, who.hull), sum) / who.sturdy;
  }
  /** Par combien compte un coup de `by` : 0 s'il ne peut rien. */
  weigh(by: number, cause: string) {
    if (this.harmless(by)) return 0;
    const f = by >= 0 ? this.stage.arena.fighter(by) : undefined;
    return f ? forceOf(cause, f.evolution.size) : 1;
  }
  /** La part de sa vie que `n` coups pareils de `by` coûteraient à `who`. */
  toll(who: Fighter, by: Fighter, amount: number, cause: string, n = 1) {
    return this.open(who) ? this.foretell(who, Array<number>(n).fill(amount * this.weigh(by.id, cause)), cause, by.id) : 0;
  }

  /** Pousse une machine ; c'est son propriétaire qui la déplace. Mètres par seconde. */
  shove(who: Fighter, by: number, x: number, z: number, up = 0) {
    if (this.open(who) && !this.harmless(by)) this.stage.arena.tell('shove', { who: who.id, by, x, z, up });
  }

  /** L'onde d'un saut qui retombe. À appeler chez celui qui a sauté ; un doublon dans la foulée ne compte pas. */
  stomp(at: THREE.Vector3, radius: number, force: number, by: Fighter) {
    const { arena, time } = this.stage;
    if (!by.local || time - (this.stomps.get(by.id) ?? -9) < 0.4) return;
    this.stomps.set(by.id, time);
    this.onBlast(at, radius, 40 * force, by.id);
    for (const f of arena.fighters) {
      if (f === by || !this.open(f) || f.machine.air > 3) continue;
      const { position, plan } = f.machine;
      const [dx, dz] = [position.x - at.x, position.z - at.z];
      const d = Math.hypot(dx, dz) || 1;
      const reach = radius + plan.handling.girth;
      if (d > reach) continue;
      // En plein dessus, ça écrase ; au bord, ça bouscule.
      const near = 1 - d / reach;
      const mass = Math.sqrt(massOf(by.machine));
      this.hurt(f, by.id, (9 + 26 * near) * force * mass * (f.machine.buried ? 0.5 : 1), null, 'choc', 'train');
      const push = ((5 + 12 * near) * force * mass) / Math.sqrt(massOf(f.machine));
      this.shove(f, by.id, (dx / d) * push, (dz / d) * push, 5 * force);
    }
  }

  /** Lance le harpon d'une machine sans pilote simulée ici sur une autre. Faux si ce n'est pas possible maintenant. */
  grapple(by: Fighter, who: Fighter) {
    return this.cables.grapple(by, who);
  }

  /** Rend de la coque (équipage). À appeler chez le propriétaire. */
  mend(f: Fighter, amount: number) {
    if (f.local && f.alive) f.hull = Math.min(f.sturdy, f.hull + amount);
  }

  /** Une épave vient d'être avalée par `f`, simulé ici : la pièce restée dans une carcasse se soude. */
  feast(f: Fighter, site: Site) {
    const { hud, arena } = this.stage;
    if (!site.wreck) return;
    const { loot, name } = site.wreck;
    const won = !!loot && f.evolution.steal(loot);
    if (won) {
      f.machine.equip();
      this.stage.changed(f);
    }
    if (f === arena.me) hud.note(won ? `Carcasse de ${name} avalée : ${PIECES[loot].name}` : `Carcasse de ${name} avalée`, 4, '#ffb04a');
  }

  /** La pièce à garder, choisie parmi les trois. */
  keep(index: number) {
    const { me } = this.stage.arena;
    const vital = this.of(me);
    if (vital.back === null || !vital.choices[index]) return;
    vital.choices = [vital.choices[index], ...vital.choices.filter((_, i) => i !== index)];
    this.board.chosen(vital.choices[0]);
    vital.back = Math.min(vital.back, 1.2);
  }

  update(dt: number) {
    const { stage } = this;
    const { arena } = stage;
    for (const [key, blow] of this.blows) {
      if ((blow.left -= dt) > 0) continue;
      this.blows.delete(key);
      if (!this.open(blow.who)) continue;
      const { who, by, amount, at, cause, zone } = blow;
      arena.tell('hurt', { who: who.id, by, amount: Math.round(amount * 100) / 100, at: at.map((c) => Math.round(c * 100) / 100) as typeof at, cause, zone });
    }
    for (const [key, p] of this.pains) if ((p.left -= dt) <= 0) this.avow(key);
    this.titan.update(dt);
    this.turrets.update(dt);
    this.gunner.update(dt);
    this.close.update(dt);
    this.charge.update(dt);
    this.shells.update(dt);
    this.salvo.update(dt);
    this.armour.update(dt);
    this.gobble(dt);
    this.cables.update(dt);
    for (const f of arena.fighters) this.live(dt, f);
    this.knees.update(dt);
    this.tracers.update(dt, stage.camera);
    this.shards.update(dt);
    this.slabs.update(dt);
    for (const s of this.wrecks) this.smoulder(dt, s);
    this.board.update(dt);
  }

  /** Le coup est arrivé : tout le monde le voit, seul le propriétaire l'encaisse. */
  private take(f: Fighter, by: number, amount: number, at: [number, number, number], cause: string, zone: Part) {
    const { stage } = this;
    const vital = this.of(f);
    if (vital.safe > 0 || (by !== NOBODY && this.moored(f))) return;
    const rough = amount / f.sturdy;
    if (cause !== 'feu') vital.calm = 0;
    vital.by = by;
    if (by >= 0 && by !== f.id) [vital.grudge, vital.foe] = [0, by];
    if (cause === 'acide') vital.corroded = 8;
    if (cause === 'flammes') vital.burning = 3;
    this.mark(f, by, at, cause, rough);
    this.board.hit(f, by, amount, cause);
    this.armour.strike(f, by, rough, cause, at);
    if (f === stage.arena.me) stage.shake(Math.min(0.5, 0.05 + rough * 3));
    if (!f.local) return;
    const real = this.bleeds(f, amount, cause);
    this.ache(f, by, Math.min(real, Math.max(0, f.hull)) / f.sturdy, HEAVY.has(cause) || f.hull <= real);
    f.hull -= real;
    if (f.hull <= 0) return this.die(f, by, cause);
    this.knees.check(f, by, cause);
    // Au même endroit, coup sur coup, ça finit par lâcher.
    if (zone === 'coque') return;
    const gives = f.sturdy * (zone === 'train' ? GIVES.train : GIVES.arme);
    // Déjà cassé, ou tout juste réparé : un répit de six secondes avant que ça puisse relâcher.
    if ((vital.broken.get(zone) ?? -9) > -6) return;
    const strain = (vital.strain.get(zone) ?? 0) + amount;
    if (strain < gives) {
      vital.strain.set(zone, strain);
      return;
    }
    vital.strain.set(zone, 0);
    stage.arena.tell('broken', { who: f.id, by, what: zone, seconds: zone === 'train' ? 4.5 : 7 });
  }

  /** Ce que mes machines viennent d'encaisser, pas encore dit aux autres. */
  private pains = new Map<string, { who: Fighter; by: number; blow: Wound; share: number; back: boolean; left: number }>();
  /** Un coup a coûté `share` de sa vie à `f` : les gros se disent tout de suite, les balles par paquets. */
  private ache(f: Fighter, by: number, share: number, now: boolean, blow: Wound = this.board.ledger.last.blow, back = this.board.ledger.last.back) {
    const key = [f.id, by, blow].join();
    const p = this.pains.get(key) ?? { who: f, by, blow, share: 0, back, left: 0.25 };
    p.share += share;
    p.back = back;
    this.pains.set(key, p);
    if (now) this.avow(key);
  }
  private avow(key: string) {
    const p = this.pains.get(key)!;
    this.pains.delete(key);
    this.stage.arena.tell('felt', { who: p.who.id, by: p.by, blow: p.blow, share: Math.round(p.share * 1e4) / 1e4, back: p.back, plates: Math.round(this.armour.plates(p.who) * 100) / 100 });
  }

  /** Étincelles, tôle percée, fumée au point d'impact. */
  private mark(f: Fighter, by: number, at: [number, number, number], cause: string, rough: number) {
    if (cause === 'feu') return;
    const { stage, p, q, n } = this;
    const { machine } = f;
    const { u } = machine.plan;
    const from = stage.arena.fighter(by)?.machine.body.position ?? (by === TITAN ? this.bench.titan.body.position : q.copy(machine.position).add(n.set(0, 8, 9)));
    const spot = skinPoint(machine, from, p, n, at[0] || at[1] || at[2] ? at : undefined);
    if (cause !== 'flammes' && cause !== 'acide') this.dents.add(machine, spot, n, (cause === 'balles' ? 0.3 : 0.75) * u ** 0.6);
    machine.body.localToWorld(spot);
    const heavy = HEAVY.has(cause);
    stage.particles.spark(spot, heavy ? 40 : 12, '#ffb35c', (heavy ? 12 : 7) * Math.sqrt(u));
    if (heavy || Math.random() < 0.35) this.shards.throw(spot, heavy ? 4 + Math.round(rough * 20) : 1, heavy ? 9 : 6, 0.34 * u ** 0.7);
    if (heavy) stage.shake(0.3, spot);
  }

  /** Ce que vit une machine entre deux coups. */
  private live(dt: number, f: Fighter) {
    const vital = this.of(f);
    const { machine } = f;
    vital.calm += dt;
    vital.grudge += dt;
    vital.safe = this.running() ? Math.max(0, vital.safe - dt) : Math.max(0.3, vital.safe);
    vital.corroded = Math.max(0, vital.corroded - dt);
    vital.slick = Math.max(0, vital.slick - dt);
    // Sous zéro, c'est le répit avant que la même chose puisse relâcher.
    for (const [what, left] of vital.broken) vital.broken.set(what, left - dt);
    for (const [zone, s] of vital.strain) vital.strain.set(zone, Math.max(0, s - f.sturdy * 0.006 * dt));
    if (!f.alive) return this.wait(dt, f, vital);
    if (f.local) {
      const limp = Math.min(this.jammed(f, 'train') ? 0.5 : 1, vital.slick > 0 ? 0.55 : 1, this.armour.open(f) > 0 ? SPLIT.speed : 1, machine.cocked ? CHARGE.slow : 1) * (this.stakes.frenzied(f) ? FRENZY.speed : 1) * (this.knees.of(f) ? KNEEL.crawl / 0.4 : 1) * this.towed(f);
      machine.limp += (limp - machine.limp) * Math.min(1, dt * 4);
      const { sturdy } = f;
      // Une machine qui grandit gagne la coque qu'elle ajoute, sans effacer ses blessures.
      if (vital.sturdy && sturdy > vital.sturdy) f.hull += sturdy - vital.sturdy;
      f.hull = Math.min(sturdy, f.hull);
      vital.sturdy = sturdy;
      const bowed = this.knees.of(f);
      if (vital.calm > CALM && !bowed) f.hull = Math.min(sturdy, f.hull + sturdy * MEND * f.evolution.stats.mend * dt);
      // Ceux-là ressoudent même sous les balles.
      if (f.evolution.stats.patch && f.hull > 0 && !bowed) f.hull = Math.min(sturdy, f.hull + sturdy * f.evolution.stats.patch * dt);
      if (vital.push.lengthSq() > 0.01) {
        machine.position.addScaledVector(vital.push, dt).setY(0).clampLength(0, PLAY_RADIUS + 10);
        vital.push.multiplyScalar(Math.exp(-3.2 * dt));
      }
      if (vital.burning > 0) {
        vital.burning -= machine.buried ? dt * 6 : dt;
        // Ni à l'abri, ni une fois la partie finie.
        if (this.open(f) && !bowed) {
          f.hull -= sturdy * 0.01 * dt;
          this.ache(f, vital.by, 0.01 * dt, false, 'flammes', false);
        }
        this.knees.check(f, vital.by);
        if (f.hull <= 0) return this.die(f, vital.by, 'flammes');
      }
      // Un saut qui retombe : l'onde part toute seule, pour moi comme pour les machines sans pilote.
      const { landed } = machine.flight;
      if (landed) this.stomp(machine.position, machine.shapes.has('ciseaux') ? stompRadius(machine, landed) : 7 + 5 * machine.plan.u, landed, f);
    } else vital.burning = Math.max(0, vital.burning - dt);
    this.stakes.update(dt, f);
    this.suffer(dt, f, vital);
  }

  /** Plus la coque baisse, plus ça se voit : fumée, feu, pièces qui pendent. */
  private suffer(dt: number, f: Fighter, vital: Vital) {
    const { particles } = this.stage;
    const { machine } = f;
    const { plan } = machine;
    const { u } = plan;
    const share = f.hull / f.sturdy;
    if (hidden(f) || machine.busy) return;
    const { p } = this;
    const spot = (seed: number) => {
      const x = Math.sin(seed * 12.9 + f.id) * plan.w * 0.36;
      const z = Math.sin(seed * 7.7 + f.id * 3) * plan.l * 0.38;
      return machine.body.localToWorld(p.set(x, (machine.relief?.height('top', x, z) ?? plan.h / 2) - 0.1 * u, z));
    };
    const puff = (color: string, size: number, rise: number, life: number) => particles.emit(p, [WIND.x * 3 + (Math.random() - 0.5) * 2, rise, WIND.y * 3 + (Math.random() - 0.5) * 2], { color, size, grow: size * 4.5, opacity: 0.8, life });
    const burst = this.wounds.update(dt, machine, share, this.stage.time);
    if (burst) for (let i = 0; i < 3; i++) if (this.wounds.leak(machine, burst, p)) {
      particles.spark(p, 26, '#ffb35c', 9 * Math.sqrt(u));
      this.shards.throw(p, 5, 8, 0.42 * u ** 0.7);
      puff('#1a1512', 0.8 * u ** 0.75, 5 + u, 2.2);
    }
    // Aux trois quarts, un filet gris ; à la moitié, une fumée noire et des flammèches ; au quart, elle brûle. Toujours par les trous.
    const hurt = BREACH.filter((at) => share <= at).length;
    vital.ache += ([0, 0.3, 0.65, 1][hurt] - vital.ache) * Math.min(1, dt * 1.6);
    machine.limpBy(vital.ache, f.id % 2 ? 1 : -1);
    const go = Math.min(1, Math.abs(machine.speed) / 14);
    vital.smoke += dt * [0, 10, 12, 9][hurt] * (1 + 0.8 * go);
    while (vital.smoke > 1) {
      vital.smoke--;
      const from = 1 + Math.floor(Math.random() * hurt);
      if (!this.wounds.leak(machine, from, p)) spot(from);
      const dark = hurt > 1 && from > 1;
      const size = (hurt > 2 ? 0.6 : dark ? 0.5 : 0.42) * u ** 0.75;
      particles.plume(p, machine.yaw, machine.speed, Math.random() * dt, 4 + 2 * u, { color: dark ? '#120e0c' : hurt > 1 ? '#3a322c' : '#574e46', size, grow: size * 4.5, opacity: 0.7, life: 2.4 });
    }
    // Le feu tient à ses plaies : de petites flammes d'abord, puis des grandes. Aspergée, c'est toute la carcasse qui prend.
    const going = { x: Math.sin(machine.yaw) * machine.speed, z: Math.cos(machine.yaw) * machine.speed };
    const doused = Math.min(1, vital.burning / 1.2);
    if (hurt > 1 || doused) for (const { slot, stage, at, out, size, open } of this.wounds.blazing(machine, hurt > 1 ? 2 : 1)) {
      const big = hurt > 2 ? (stage > 2 ? 1 : 0.72) : 0.4;
      particles.blaze.burn(machine, slot, at, { wide: size * (0.5 + 0.3 * big), tall: size * (0.9 + 2.9 * big) * (0.85 + 0.3 * ((slot * 0.37) % 1)), force: open * (0.45 + 0.55 * big), going, out, soot: 0.4 + 0.6 * big });
    }
    if (doused) for (let i = 0; i < 7; i++) {
      spot(i * 1.7 + 0.4);
      particles.blaze.burn(machine, 60 + i, p, { wide: (0.42 + 0.1 * (i % 3)) * u ** 0.8, tall: (1.3 + 0.5 * ((i * 5) % 4)) * u ** 0.8, force: doused, going, soot: 0.6 });
    }
    if (vital.corroded > 0 && Math.random() < dt * 9) {
      spot(Math.random() * 9);
      particles.emit(p, [0, 1.5, 0], { color: '#9dcf3a', size: 0.25 * u, grow: u, opacity: 0.5, life: 1 });
    }
    // Ce qui est enrayé crache des étincelles, et fume blanc.
    for (const [what, left] of vital.broken) {
      if (left <= 0 || Math.random() > dt * 12) continue;
      if (what === 'train') {
        const side = Math.random() < 0.5 ? -1 : 1;
        p.set(machine.position.x + Math.cos(machine.yaw) * side * plan.handling.girth, heightAt(machine.position.x, machine.position.z) + 0.8 * u, machine.position.z - Math.sin(machine.yaw) * side * plan.handling.girth);
      } else {
        const gun = machine.fitted(what as PieceId)?.guns[0];
        if (!gun) continue;
        gun.getWorldPosition(p);
      }
      particles.spark(p, 6, '#ffe2b0', 5);
      puff('#cfc6b8', 0.3 * u, 3, 1.1);
    }
    this.sag(f, vital, share);
    this.dents.keep(machine, Math.min(1, (1 - share) * 1.6));
  }

  /** À la moitié, une pièce se décroche ; au quart, deux autres. Elles se redressent quand on répare. */
  private sag(f: Fighter, vital: Vital, share: number) {
    const want = share < 0.15 ? 3 : share < 0.25 ? 2 : share < 0.5 ? 1 : 0;
    const { fittings } = f.machine;
    if (vital.loose.size < want) {
      const next = fittings.find((w) => !w.drum && !vital.loose.has(w.id) && w.age > 0.8);
      if (next) vital.loose.set(next.id, 0);
    }
    let i = 0;
    for (const [id, t] of vital.loose) {
      const w = fittings.find((o) => o.id === id);
      const go = i++ < want ? Math.min(1, t + 0.03) : t - 0.02;
      if (w) w.group.children[0].rotation.x += (go - t) * 0.42;
      if (go <= 0 || !w) vital.loose.delete(id);
      else vital.loose.set(id, go);
    }
  }

  /** La coque est vide. Dit par le propriétaire, une seule fois. */
  private die(f: Fighter, by: number, cause: string, feast = 1) {
    if (!f.local || !f.alive) return;
    const { arena } = this.stage;
    const vital = this.of(f);
    const { machine, evolution } = f;
    f.hull = 0;
    // Tombée dans le sable toute seule, mais après un combat : ça compte pour celui qui l'a abîmée.
    const killer = by >= 0 && by !== f.id ? by : by === TITAN ? TITAN : vital.grudge < 12 ? vital.foe : NOBODY;
    // Ce qu'elle tirait reste dans sa carcasse.
    const hauled = f.feeding.held.reduce((s, site) => s + site.scrap, 0);
    const pieces = evolution.prized().filter((id) => id !== 'mitrailleuse');
    // Trois belles pièces à garder au choix ; une autre reste dans la tôle.
    vital.choices = pieces.filter((id) => !PIECES[id].needs && !PIECES[id].combo).slice(0, 3);
    // Dévorée, elle ne donne que du poids : pour une pièce, il fallait arracher.
    const loot = cause === 'devoree' ? null : (pieces.find((id) => !vital.choices.includes(id)) ?? vital.choices[vital.choices.length - 1] ?? null);
    const [shed, half] = [f.weight * LOSS.shed[evolution.size - 1], f.purse * LOSS.purse];
    // La carcasse contient ce que la machine perd au classement, pas plus : la soute, c'est la même ferraille.
    vital.left = loot;
    // La vengeance : le mettre à genoux rend ce qu'on perd ici. Une seule dette, la dernière ; retomber sous le même l'alourdit.
    if (killer >= 0) {
      const weight = Math.round(shed + (vital.owed?.by === killer ? vital.owed.weight : 0));
      // Au tout début, on ne perd presque rien : rien à venger.
      vital.owed = weight < 5 ? null : { by: killer, weight };
    }
    f.weight -= shed;
    f.purse -= half;
    arena.tell('down', { who: f.id, by: killer, x: machine.position.x, z: machine.position.z, yaw: machine.yaw, kit: evolution.kit, key: `carcasse:${f.id}:${vital.lives}`, scrap: Math.round((20 + shed + hauled + this.stakes.bounty(f)) * feast * (this.knees.of(f) && cause !== 'devoree' ? KNEEL.loot : 1)), loot, cause });
  }

  /** Celui qui l'avait détruite tombe à genoux devant elle : elle reprend son poids. Lui ne perd rien de plus. Chacun compte pour ses propres machines. */
  private avenge(who: number, by: number) {
    const { arena, hud } = this.stage;
    const f = arena.fighter(by);
    if (!f?.local || !f.alive || by === who) return;
    const vital = this.of(f);
    if (vital.owed?.by !== who) return;
    const { weight } = vital.owed;
    vital.owed = null;
    f.evolution.recover(weight);
    if (f === arena.me) hud.note(`Vengeance ! Tu reprends tes ${weight} t à ${arena.fighter(who)?.name ?? 'lui'}`, 5, '#ffcf7a');
  }

  /** Ce que rapporterait sa carcasse, si on la dévorait maintenant. */
  worth(f: Fighter) {
    return 20 + f.weight * LOSS.shed[f.evolution.size - 1] + this.stakes.bounty(f);
  }
  /** Dévorée vivante : elle finit dans la gueule de `by`. Appelé chez son propriétaire. `feast` : ce qu'il sait en tirer. */
  finish(f: Fighter, by: number, feast = 1) {
    this.die(f, by, 'devoree', feast);
  }

  /** Carcasses à happer tout de suite, sans qu'on ait à les attraper. */
  private gulps: { f: Fighter; site: Site; wait: number }[] = [];
  private gobble(dt: number) {
    this.gulps = this.gulps.filter((g) => {
      if ((g.wait += dt) < 0.45) return true;
      if (g.f.alive) g.f.feeding.claim(g.f.machine, g.site);
      return false;
    });
  }

  /** Elle s'effondre : explosion, tôles en l'air, et la carcasse reste là. */
  private fall(f: Fighter, { by, x, z, yaw = f.machine.yaw, key, scrap = 20, loot = null, cause }: import('../arena').Happenings['down']) {
    if (!f.alive) return;
    const { stage, p } = this;
    const { machine } = f;
    const { plan } = machine;
    const { u } = plan;
    const vital = this.of(f);
    machine.position.set(x, 0, z);
    machine.yaw = yaw;
    machine.speed = 0;
    machine.manual = machine.destination = machine.facing = null;
    machine.calm();
    machine.sprinting = machine.primed = machine.cocked = false;
    machine.quarry = null;
    // Une machine détruite ne donne plus de nouvelles : sa copie fait le même compte.
    if (!f.local) [f.weight, f.purse] = [f.weight * (1 - LOSS.shed[f.evolution.size - 1]), f.purse * (1 - LOSS.purse)];
    f.alive = false;
    f.hull = 0;
    vital.lives++;
    vital.back = AWAY;
    this.turrets.forget(f);
    this.cables.forget(f);
    for (const site of f.feeding.held) {
      stage.sites.swallow(site);
      // Le cœur est parti avec elle : son géant s'effondre, sinon il resterait debout, vide, pour toujours.
      if (site.heart) stage.landmarks.empty(site.heart);
    }
    f.feeding.meals.length = 0;
    f.feeding.aloft.clear();

    const site = this.lay(f, { who: f.id, key: key ?? `carcasse:${f.id}:${vital.lives - 1}`, scrap, loot, x, z, yaw, kit: f.evolution.kit });
    machine.root.visible = false;
    f.settle();

    // Un éclair, une boule de feu qui roule, et une onde de poussière.
    const ground = heightAt(x, z);
    p.set(x, ground + plan.h * 0.6, z);
    const { particles } = stage;
    particles.blast(p, (cause === 'devoree' ? 2.6 : 4.6) * u, false);
    // Dévorée : moins de feu, pour voir la gueule faire son travail.
    for (let i = 0; i < (cause === 'devoree' ? 14 : 34); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = (3 + Math.random() * 9) * Math.sqrt(u);
      const fire = i % 5 < 3;
      particles.emit(p, [Math.cos(a) * r, (3 + Math.random() * 11) * Math.sqrt(u), Math.sin(a) * r], fire
        ? { color: Math.random() < 0.4 ? '#ffc070' : '#ff5a14', power: 2.4, size: 1.1 * u, grow: 2.6 * u, heat: 1, ball: true, life: 0.9 + Math.random() * 1.1 }
        : { color: i % 2 ? '#0f0c0a' : '#2a211a', size: 1.1 * u, grow: 4.4 * u, opacity: 0.75, life: 2.4 + Math.random() * 2.4 });
    }
    particles.spark(p, 120, '#ffb35c', 20 * Math.sqrt(u));
    this.shards.throw(p, 16 + 10 * plan.size, 9 + 4 * Math.sqrt(u), 0.75 * u ** 0.8);
    stage.dust(this.q.set(x, ground, z), 34, 1.6 * u, 15 * Math.sqrt(u), '#6a4a30');
    stage.shake(1.1, p);
    const eater = cause === 'devoree' ? stage.arena.fighter(by) : undefined;
    if (!eater) this.stakes.burst(f);
    else if (eater.local) {
      this.gulps.push({ f: eater, site, wait: 0 });
    }
    // Le souffle bouscule ce qui est collé.
    for (const o of stage.arena.fighters) if (o.local && o !== f && this.open(o)) {
      const gap = gapOf(o.machine, machine);
      if (gap > 10) continue;
      const push = 9 * (1 - gap / 10);
      const [dx, dz] = [o.machine.position.x - x, o.machine.position.z - z];
      const d = Math.hypot(dx, dz) || 1;
      this.of(o).push.add(this.q.set((dx / d) * push, 0, (dz / d) * push));
    }
    this.board.fell(f, by);
    if (f === stage.arena.me) {
      if (this.bench.seated) this.bench.recentre();
      document.body.classList.add('fallen');
    }
  }

  /** Couche la carcasse dans le sable. `f` : la machine, ou une doublure qui a son corps. */
  private lay(f: Pick<Fighter, 'machine' | 'name' | 'color'>, tale: Tale) {
    const { sites } = this.stage;
    const site = wreckOf(f, tale.key, tale.scrap, tale.loot);
    sites.list.push(site);
    sites.group.add(site.group);
    this.wrecks.push(site);
    this.tales.set(site, tale);
    this.onWreck(site);
    return site;
  }

  /** Ce que le réseau garde de nous : l'état d'une machine qui change d'ordinateur, et les carcasses pour qui arrive. */
  private keepsake() {
    const { arena } = this.stage;
    arena.remember('combat', {
      fighter: {
        save: (f) => {
          const { back, safe, lives, choices, left, owed, calm } = this.of(f);
          return { back: back && Math.ceil(back), safe: Math.ceil(safe), lives, choices, left, owed, calm: calm > CALM ? 99 : 0 };
        },
        load: (f, { back, safe, lives, choices, left, owed, calm }: { back: number | null; safe: number; lives: number; choices: PieceId[]; left?: PieceId | null; owed?: Vital['owed']; calm: number }) => {
          Object.assign(this.of(f), { back: f.alive ? null : (back ?? AWAY), safe: Number(safe) || 0, lives: Number(lives) || 0, choices: (choices ?? []).filter((id) => id in PIECES), left: left && left in PIECES ? left : null, owed: owed && Number.isFinite(owed.weight) ? { by: Number(owed.by), weight: owed.weight } : null, calm: Number(calm) || 0 });
        },
      },
      world: {
        save: () => this.wrecks.filter((s) => s.state === 'free').slice(-10).map((s) => this.tales.get(s)),
        load: (tales: Tale[]) => {
          for (const t of tales) {
            const f = arena.fighter(t.who);
            if (!f || arena.owner(`site:${t.key}`) !== undefined || this.wrecks.some((s) => s.key === t.key)) continue;
            // Une doublure le temps de prendre sa tôle.
            const machine = new Machine(new Evolution(t.kit.base, Math.random), f.color, 40, 1);
            machine.evolution.wear(t.kit);
            machine.position.set(t.x, 0, t.z);
            machine.yaw = t.yaw;
            machine.rebuild(true);
            this.lay({ machine, name: f.name, color: f.color }, t).group.userData.age = 1.6 - 1e-3;
            machine.free();
          }
        },
      },
    });
    arena.on('gone', ({ who }) => {
      const f = arena.fighter(who);
      if (!f) return;
      this.turrets.forget(f);
      this.cables.forget(f);
      this.vitals.delete(who);
    });
  }

  /** Détruite : elle attend, puis revient loin des autres. */
  private wait(dt: number, f: Fighter, vital: Vital) {
    f.machine.speed = 0;
    // Quelqu'un qui arrive en cours de partie n'a pas vu la chute.
    f.machine.root.visible = false;
    if (f === this.stage.arena.me) document.body.classList.add('fallen');
    vital.back ??= AWAY;
    if (!f.local) return;
    vital.back -= dt;
    // Après la dernière sirène, on ne revient plus.
    if (vital.back > 0 || !this.worthwhile(f)) return;
    const { evolution } = f;
    evolution.restart(vital.choices[0] ?? null, vital.left);
    const at = this.haven(f);
    vital.back = null;
    this.stage.arena.tell('reborn', { who: f.id, ...at, kit: evolution.kit });
    this.stage.changed(f);
  }

  /** L'endroit libre le plus loin des ennemis, et encore plus des gros. Toujours dans le cercle calme. */
  private haven(f: Fighter) {
    const { arena, terrain } = this.stage;
    const foes = arena.foes(f);
    let best = { x: 0, z: 0, yaw: 0 };
    let most = -Infinity;
    // On cherche dans ce qui reste du cercle : à la fin il n'en reste presque rien.
    let rim = PLAY_RADIUS * 0.72;
    while (rim > 30 && !this.allowed(rim, 0)) rim -= 10;
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * rim;
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      if (terrain.obstacles.some((o) => o.r > 0 && Math.hypot(o.x - x, o.z - z) < o.r + 12)) continue;
      const far = Math.min(420, ...foes.map((o) => Math.hypot(o.machine.position.x - x, o.machine.position.z - z) / [1, 1.2, 1.4][o.evolution.size - 1]), Math.hypot(this.bench.titan.position.x - x, this.bench.titan.position.z - z) * 1.3);
      const score = far - r * 0.05 + (this.allowed(x, z) ? 0 : -1e3);
      if (score > most) [best, most] = [{ x, z, yaw: Math.atan2(-x, -z) }, score];
    }
    return best;
  }

  /** Une carcasse s'affaisse, puis fume noir, longtemps : ça se voit de l'autre bout du désert. */
  private smoulder(dt: number, s: Site) {
    const data = s.group.userData as { age: number; body: THREE.Object3D; tall: number };
    data.age += dt;
    const { age, body } = data;
    if (age < 1.6) {
      const t = Math.min(1, age / 1.1);
      const down = t * t;
      body.position.y = (1 - down) * data.tall * 0.55 - Math.sin(Math.min(1, Math.max(0, (age - 1.1) / 0.4)) * Math.PI) * -0.12 * s.half;
      body.rotation.set(down * 0.07, 0, down * 0.16);
      if (age - dt < 1.1 && age >= 1.1) {
        this.stage.dust(s.at, 26, s.half * 0.5, 9);
        this.stage.shake(0.5, s.at);
      }
    }
    if (s.state === 'gone' || age > 150) return;
    const k = Math.sqrt(s.half);
    // Par bouffées serrées, plus ou moins fournies : un fil continu, jamais une boule.
    const puffs = Math.random() < dt * 9 * (0.65 + 0.35 * Math.sin(age * 1.7) * Math.sin(age * 0.61));
    if (puffs) this.stage.particles.emit(this.p.copy(s.at).add(this.q.set((Math.random() - 0.5) * s.half * 0.5, s.tall * 0.55, (Math.random() - 0.5) * s.half * 0.5)), [WIND.x * 2, 3 + (1 + Math.random()) * k, WIND.y * 2], { color: Math.random() < 0.3 ? '#3a2d24' : '#14100d', size: (0.4 + Math.random() * 0.35) * k, grow: (2.4 + Math.random() * 1.6) * k, opacity: 0.55, gravity: -1.6, life: 6 + Math.random() * 3 });
    // Elle brûle encore un moment, en trois foyers qui baissent l'un après l'autre.
    for (let i = 0; i < 3; i++) {
      const left = Math.min(1, (16 + 9 * i - age) / 8);
      if (left <= 0) continue;
      this.p.set(s.at.x + Math.sin(i * 2.3 + s.half) * s.half * 0.42, 0, s.at.z + Math.cos(i * 2.3 + s.half) * s.half * 0.42);
      this.p.y = heightAt(this.p.x, this.p.z) + s.tall * (0.5 - 0.1 * i);
      this.stage.particles.blaze.burn(s, i, this.p, { wide: (0.85 - 0.12 * i) * k, tall: (3.6 - 0.6 * i) * k, force: left, soot: 0.8 });
    }
  }

  /** Coup d'un tireur : le dos est fragile. Renvoie le multiplicateur. */
  soft(victim: Machine, from: THREE.Vector3, by?: Machine) {
    if (!fromBehind(victim, from)) return 1;
    const close = by ? THREE.MathUtils.clamp((AMBUSH.far - gapOf(by, victim)) / (AMBUSH.far - AMBUSH.near), 0, 1) : 0;
    return REAR * (1 + (by?.evolution.stats.ambush ?? 0) * close);
  }

  /** Pour les modules qui veulent savoir qui est à portée de bras. */
  readonly near = { gapOf, bearing, bulkOf };
}

