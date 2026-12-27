import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Part, Stage } from '../stage';
import { Board } from './board';
import { desertFor, refuge, type Desert, type Start } from './desert';
import { biteOf, closing, costOf, COUNT, hasteOf, MIRE, momentAt, RULES, spareOf, TAIL, wearAt, type Moment } from './rules';
import { yardDesert } from '../school/yard';
import { bullyOf } from '../revanche';
import { PLAY_RADIUS } from '../terrain';
import { Tally, type Result } from './tally';
import { Banner, Wall } from './wall';

/** Force d'une machine sans pilote. */
export type Level = 0 | 1 | 2;

declare module '../arena' {
  interface Setup {
    /** Durée de la partie. Absente : balade sans fin, sans mur ni tableau. */
    minutes?: number;
    /** Joueurs au lancement, quand d'autres sont arrivés depuis : le désert ne change pas pour eux. */
    places?: number;
  }
  interface Seat {
    level?: Level;
  }
  interface Happenings {
    /** L'hôte a compté : c'est fini. */
    over: { result: Result };
    /** Quelqu'un veut rejouer ; l'hôte répond par `again`. */
    wish: { who: number };
    /** La même tablée, un autre désert. */
    again: { seed: number };
  }
}

const angleTo = (x: number, z: number) => Math.atan2(x, z);

/**
 * La partie : départ, horloge, classement, mur de tempête, fin.
 * Presque tout est une fonction du temps commun. Seuls la fin et le nouveau départ passent par des évènements.
 */
export class Match implements Part {
  readonly board = new Board();
  private wall = new Wall();
  readonly banner = new Banner();
  private tally: Tally;
  private pins = new Map<Fighter, { x: number; z: number; yaw: number }>();
  /** Celles que la tempête épargne : à genoux, ou prises dans un abordage. À brancher par main. */
  spared: (f: Fighter) => boolean = () => false;
  /** Où en est la partie. */
  now: Moment = momentAt(0, 20);
  leader: Fighter | null = null;
  result: Result | null = null;
  private crowned = 0;
  private gauge = 0;
  private urged = false;
  private wear = 0;
  /** Secondes passées dans le mur, pour les machines d'ici. Elles s'oublient vite une fois dehors. */
  private lost = new Map<Fighter, number>();
  /** Prises dans un abordage à l'image d'avant. */
  private held = new Set<Fighter>();
  private told = '';
  private called = false;
  private dir = new THREE.Vector3();
  /** Mon écran dans le mur, de 0 à 1 : la vue se bouche. */
  squall = 0;
  /** Relance avec la même tablée ; main la branche sur `begin`. */
  onReplay: (seed: number) => void = () => {};
  /** En ligne, c'est le serveur qui remet l'horloge à zéro pour tout le monde. */
  onRematch: () => void = () => {};

  constructor(private stage: Stage) {
    const { arena } = stage;
    this.tally = new Tally(stage);
    arena.on('taken', ({ key, who }) => this.tally.took(key, who));
    arena.on('crack', ({ step, by }) => step === 8 && this.tally.razed(by));
    arena.on('down', ({ who, by }) => this.tally.fell(who, by));
    arena.on('over', ({ result }) => this.finish(result));
    arena.on('wish', () => {
      if (arena.host && this.result && !this.called) {
        this.called = true;
        if (arena.wire) return this.onRematch();
        arena.tell('again', { seed: Math.floor(Math.random() * 1e9) });
      }
    });
    // Après l'image en cours : on ne change pas de désert au milieu d'un pas de temps.
    arena.on('again', ({ seed }) => queueMicrotask(() => this.onReplay(seed)));
    this.board.onAgain = () => arena.tell('wish', { who: arena.setup.me });
    stage.scene.add(this.wall.group, this.banner.group);
    arena.remember('partie', { world: { save: () => this.state, load: (state: Match['state']) => this.adopt(state) } });
  }

  /** Une vraie partie, avec une fin. Sinon c'est une balade. */
  get staged() {
    return !!this.stage.arena.setup?.minutes;
  }
  /** On peut rouler et se battre. */
  get running() {
    return !this.staged || (this.now.phase !== 'compte' && !this.result);
  }
  /** Rayon du sable encore calme. */
  get radius() {
    return this.now.wall;
  }

  /** Rayon encore calme dans quelques secondes : pour ne pas s'y laisser prendre. */
  ahead(seconds: number) {
    return this.staged ? momentAt(this.stage.time + seconds, this.stage.arena.setup.minutes!).wall : Infinity;
  }
  /** Reste-t-il assez de temps pour qu'un retour en jeu serve à quelque chose ? */
  worthwhile = () => !this.staged || this.stage.time < 1 || (!this.result && this.now.left > 10);
  /** Elle ne reviendra pas : la partie finit avant. */
  tooLate = (back: number) => this.staged && this.stage.time > 1 && this.now.left - back <= 10;
  /** Secondes à l'abri au retour : le cercle est petit à la fin, et les autres sont gros. Fonction du temps commun. */
  shelter = () => (!this.staged || this.now.phase === 'libre' ? 7 : this.now.left > 90 ? 10 : 20);

  /** Le désert de cette partie : à appeler avec les seules ruines, avant de placer les géants. */
  desert(seed: number, seats: number): Desert {
    if (this.stage.arena.setup.school) return yardDesert(seats);
    return desertFor(seed, seats, this.stage.terrain.obstacles, hasteOf(this.stage.arena.setup.minutes ?? 20));
  }

  /** Ce qui dort et doit se découvrir. Fonction du temps commun : tout le monde le voit sortir au même moment. */
  rouse(time: number, late = false) {
    const { landmarks, ore, sites, hud, storm } = this.stage;
    let found = 0;
    for (const l of landmarks.list) {
      if (!l.asleep || time < l.rise!) continue;
      landmarks.wake(l, late || time > l.rise! + 12);
      ore.reveal(l);
      sites.reveal(l);
      found++;
    }
    if (found && !late) this.unveiled = true;
    // On l'annonce quand on peut les voir.
    if (this.unveiled && storm < 0.35) {
      this.unveiled = false;
      hud.note('Le vent a découvert d’autres géants', 4);
    }
  }
  private unveiled = false;

  /** Le prix des niveaux d'un corps neuf. Il ne change pas en cours de vie. */
  private price(f: Fighter) {
    if (!f.local || !this.staged) return;
    f.evolution.cost = costOf(this.stage.arena.setup.minutes!);
  }

  /** Où faire renaître quelqu'un. Au hasard : c'est son propriétaire qui le dit aux autres. */
  refuge(who: Fighter): Start {
    const { arena, terrain } = this.stage;
    const soon = this.staged ? momentAt(this.stage.time + 25, this.stage.arena.setup.minutes!).wall : Infinity;
    return refuge(Math.random, Math.min(PLAY_RADIUS * 0.94, soon), terrain.obstacles, arena.fighters.filter((f) => f !== who && f.alive).map((f) => f.machine.position));
  }

  /** Peut-on revenir en jeu ici ? Le mur ne doit pas y être dans la demi-minute. */
  allows = (x: number, z: number) => {
    const soon = this.staged ? momentAt(this.stage.time + 25, this.stage.arena.setup.minutes!).wall : Infinity;
    return Math.hypot(x, z) < Math.min(PLAY_RADIUS * 0.94, soon) - 12;
  };

  /** Ce qu'il lui faudrait pour rentrer, si elle repartait maintenant. */
  private respite({ machine: { position, plan } }: Fighter) {
    return spareOf(Math.hypot(position.x, position.z), plan.handling.speed, (s) => this.ahead(s));
  }
  /** Elle roule vers le centre : le vent la pousse. */
  private inward({ machine: { position, yaw } }: Fighter) {
    return Math.sin(yaw) * position.x + Math.cos(yaw) * position.z < 0;
  }
  outside(f: Fighter) {
    return Math.hypot(f.machine.position.x, f.machine.position.z) > this.now.wall;
  }

  begin() {
    this.urged = false;
    const { fighters } = this.stage.arena;
    this.now = momentAt(this.stage.time, this.stage.arena.setup.minutes ?? 20);
    this.leader = this.result = null;
    this.crowned = this.wear = this.squall = 0;
    this.told = '';
    this.called = false;
    this.pins.clear();
    this.lost.clear();
    this.held.clear();
    for (const f of fighters) f.machine.mire = 1;
    this.tally.begin(fighters);
    this.unveiled = false;
    fighters.forEach((f) => this.price(f));
    this.rouse(this.stage.arena.wire?.now ?? 0, true);
    this.wall.group.visible = this.banner.group.visible = false;
    if (this.staged) this.board.begin(fighters);
    else this.board.hide();
  }

  update(dt: number) {
    this.rouse(this.stage.time);
    if (!this.staged) return;
    const { arena, time } = this.stage;
    const minutes = arena.setup.minutes!;
    this.now = momentAt(time, minutes);
    if (this.now.phase === 'compte' || this.result) this.hold();
    else this.pins.clear();
    if (this.now.phase === 'compte') {
      this.board.counting(COUNT - time, RULES(minutes));
    } else this.board.counted();
    this.storm(dt);
    if (this.result) {
      this.banner.update(dt, this.leader, this.stage);
      return;
    }
    this.crown(dt);
    this.tally.update(dt, this.leader, (f) => this.outside(f));
    this.board.update(dt, arena, this.leader, this.now.left, this.now.left - closing(minutes));
    this.announce();
    // L'hôte compte ; s'il a disparu, chacun finit avec ce qu'il voit.
    if (this.now.phase === 'fini' && (arena.host || time > COUNT + minutes * 60 + 5)) {
      const result = this.tally.result();
      if (arena.host) arena.tell('over', { result });
      else this.finish(result);
    }
  }

  /** Personne ne bouge : avant le départ et après la fin. */
  private hold() {
    for (const f of this.stage.arena.fighters) {
      if (!f.local) continue;
      const m = f.machine;
      const pin = this.pins.get(f) ?? { x: m.position.x, z: m.position.z, yaw: m.yaw };
      this.pins.set(f, pin);
      m.position.set(pin.x, m.position.y, pin.z);
      m.yaw = pin.yaw;
      m.speed = m.turn = 0;
      m.destination = m.facing = null;
      m.calm();
    }
  }

  /** Le mur : on ralentit dedans, et la coque s'use. */
  private storm(dt: number) {
    const { arena, camera } = this.stage;
    const { wall } = this.now;
    this.wall.update(dt, wall, this.stage);
    const lost = this.outside(arena.me) && arena.me.alive && !this.result && !this.spared(arena.me);
    this.squall += ((lost ? 0.85 : 0) - this.squall) * Math.min(1, dt * 1.6);
    if (lost) {
      const { position } = arena.me.machine;
      camera.getWorldDirection(this.dir);
      const off = angleTo(this.dir.x, this.dir.z) - angleTo(-position.x, -position.z);
      this.board.lost(true, Math.atan2(Math.sin(off), Math.cos(off)));
    } else this.board.lost(false, 0);
    this.wear += dt;
    const tick = this.wear >= 1;
    if (tick) this.wear -= 1;
    for (const f of arena.fighters) {
      if (!f.local) continue;
      const out = f.alive && !this.result && this.outside(f);
      // Un abordage se finit toujours : le mur passe autour. Après, de quoi filer avant qu'il ne morde.
      const was = f.alive ? (this.lost.get(f) ?? 0) : 0;
      const kept = f.alive && this.spared(f);
      if (f === arena.me && f.alive && out && !this.result) {
        if (kept && was >= 0) this.stage.hud.note('La tempête passe autour de vous : finis ton abordage', 4, '#ffcf7a');
        else if (!kept && this.held.has(f)) this.stage.hud.note(`Rentre vers le centre : le vent te pousse, tu as ${Math.ceil(-was)} s`, 5, '#ff8a4a');
      }
      if (kept) this.held.add(f); else this.held.delete(f);
      const since = kept ? (out ? -this.respite(f) : 0) : out ? was + dt : Math.max(0, was - 3 * dt);
      // Sous voiles, on file même là-dedans ; sous le sable, on ne sent rien.
      f.machine.mire = !out || kept ? 1 : since < 0 && this.inward(f) ? TAIL : since >= 0 && !f.machine.shapes.has('voiles') ? MIRE : 1;
      this.lost.set(f, since);
      const bite = biteOf(since);
      if (!out || !tick || !bite || f.machine.buried) continue;
      const shelter = 1 - 0.4 * f.evolution.stats.shelter;
      arena.tell('hurt', { who: f.id, by: -1, amount: f.sturdy * wearAt(this.now) * bite * shelter, at: [0, f.machine.plan.h * 0.5, 0], cause: 'tempete' });
    }
  }

  /** Le plus lourd porte l'étendard. Il faut une vraie avance pour le lui prendre, sinon il clignote. */
  private crown(dt: number) {
    // Qui domine qui : une fois par seconde suffit, et chacun ne compte que pour ses machines.
    if ((this.gauge -= dt) <= 0) {
      this.gauge = 1;
      const { fighters } = this.stage.arena;
      for (const f of fighters) if (f.local) f.evolution.bully = bullyOf(f, fighters);
      // Dit une seule fois par partie, et pas juste après une mort : le retour a déjà son message.
      const { me } = this.stage.arena;
      if (!this.urged && me?.alive && me.evolution.windfall > 1 && this.stage.time > 60) {
        this.urged = true;
        this.stage.hud.note(`${me.evolution.bully!.name} est loin devant : le sable et les épaves te rapportent le double, le temps de revenir`, 5);
      }
    }
    const { arena, hud, time } = this.stage;
    const top = arena.fighters.reduce<Fighter | null>((a, b) => (b.weight > (a?.weight ?? 0) ? b : a), null);
    if (top && top !== this.leader && top.weight > 40) {
      const clear = !this.leader || !this.leader.alive || top.weight > this.leader.weight * 1.03;
      this.crowned = clear ? this.crowned + dt : 0;
      if (this.crowned > 1.5) {
        this.leader = top;
        this.crowned = 0;
        if (time > 60 && top === arena.me) hud.note('Tu passes en tête : tout le monde te voit', 3, top.color);
        else if (time > 60) hud.tell(top, ' passe en tête');
      }
    } else this.crowned = 0;
    this.banner.update(dt, this.leader, this.stage);
  }

  private announce() {
    const { hud } = this.stage;
    const { phase, left } = this.now;
    const early = left - closing(this.stage.arena.setup.minutes!);
    const said = phase === 'dernier' ? 'dernier' : phase === 'referme' ? 'referme' : early < 60 ? 'bientot' : '';
    if (said === this.told || !said) return;
    this.told = said;
    if (said === 'bientot') hud.note('Une énorme tempête arrive des bords. Prépare-toi à rejoindre le centre', 6);
    if (said === 'referme') hud.note('La tempête se referme : reste du côté du centre', 6, '#ff8a4a');
    if (said === 'dernier') hud.note('Dernier cercle. Le plus lourd gagne !', 5, '#ff8a4a');
  }

  private finish(result: Result) {
    if (this.result || !this.staged) return;
    this.result = result;
    const { arena } = this.stage;
    // La caméra va vers lui : le tableau de fin prend la moitié basse.
    this.leader = arena.fighter(result.rank[0]?.who ?? -1) ?? this.leader;
    this.board.end(arena, result, arena.host);
  }

  /** Pour celui qui arrive en cours de route : le temps commun suffit, sauf si c'est déjà fini. */
  get state() {
    return { result: this.result };
  }
  adopt(state: Match['state']) {
    if (state.result) this.finish(state.result);
  }
}
