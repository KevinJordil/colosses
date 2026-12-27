import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Part, Stage } from '../stage';
import { Board } from './board';
import { desertFor, refuge, type Desert, type Start } from './desert';
import { biteOf, boonOf, closing, costOf, COUNT, FINALE, hasteOf, MIRE, momentAt, RULES, SPARE, spareOf, TAIL, wearAt, type Moment } from './rules';
import { yardDesert } from '../school/yard';
import { bullyOf } from '../revanche';
import { touch } from '../settings';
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
    /** La sirène : à partir de là, détruit veut dire éliminé. Dite par l'hôte : qui est dans la finale, et sa coque en plus. */
    sirene: { boons: [number, number][] };
    /** L'hôte a compté : c'est fini. */
    over: { result: Result };
    /** Quelqu'un veut rejouer ; l'hôte répond par `again`. */
    wish: { who: number };
    /** La même tablée, un autre désert. */
    again: { seed: number };
  }
}

/** Une élimination, dans l'ordre où elles arrivent. */
interface Out {
  who: number;
  by: number;
}
/** Le dernier coup se voit au ralenti : tant de secondes, à cette allure. */
const FINISH = { lasts: 3.4, pace: 0.24 };
/** Éliminé, on regarde d'abord sa carcasse et ce qui nous a eu. */
const MOURN = 5;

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
  /** Ceux de la dernière vie, une fois la sirène passée. */
  private final: Set<number> | null = null;
  private outs: Out[] = [];
  /** Il n'en reste qu'un : le ralenti, avant le classement. */
  private end: { winner: number; t: number } | null = null;
  /** Secondes avant de dire ce que mon poids me donne : une chose à la fois. */
  private boast = 0;
  /** Secondes depuis mon élimination, et qui je regarde. */
  private gone = 0;
  private watched: Fighter | null = null;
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
    arena.on('down', ({ who, by }) => this.tally.fell(who, by, !this.final));
    // Après tous les autres : ce qu'on dit ici remplace le message d'une destruction ordinaire.
    arena.on('down', ({ who, by }) => this.lose(who, by));
    arena.on('gone', ({ who }) => this.lose(who, -1, true));
    // L'hôte l'avait encore cru en vie au moment de la sirène, mais il était déjà tombé : il revient, comme les autres.
    arena.on('reborn', ({ who }) => void (this.outs = this.outs.filter((o) => o.who !== who)));
    arena.on('sirene', ({ boons }) => this.wail(boons));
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
    return !this.staged || (this.now.phase !== 'compte' && !this.result && !this.end);
  }
  /** Rayon du sable encore calme. */
  get radius() {
    return this.now.wall;
  }

  /** Rayon encore calme dans quelques secondes : pour ne pas s'y laisser prendre. */
  ahead(seconds: number) {
    return this.staged ? momentAt(this.stage.time + seconds, this.stage.arena.setup.minutes!).wall : Infinity;
  }
  /** Peut-elle encore revenir ? */
  worthwhile = (f: Fighter) => !this.staged || this.stage.time < 1 || (!this.result && !this.end && !this.isOut(f.id));
  /** Est-elle prise dans un abordage ? À brancher. */
  engaged: (f: Fighter) => boolean = () => false;
  /** Secondes à l'abri au retour. Fonction du temps commun. */
  shelter = () => (!this.staged || this.now.phase === 'libre' ? 7 : 10);

  // --- La dernière vie

  /** La sirène a sonné : détruit veut dire éliminé. */
  get lastLife() {
    return !!this.final;
  }
  isOut(id: number) {
    return this.outs.some((o) => o.who === id);
  }
  /** Ceux qui peuvent encore gagner. */
  private get standing() {
    return this.stage.arena.fighters.filter((f) => !this.isOut(f.id));
  }
  /** Le temps s'étire sur le dernier coup. */
  get pace() {
    return this.end && !this.result ? FINISH.pace : 1;
  }
  /** Ce qu'on écrit à celui qui est éliminé. */
  outed = (f: Fighter) => {
    if (!this.isOut(f.id)) return null;
    const { watched } = this;
    if (!watched) return `Tu finis ${this.place(f.id)}e${this.end ? '' : '. Regarde la fin'}`;
    return this.end ? `${watched.name} gagne` : this.standing.length > 1 ? `Tu regardes ${watched.name}. ${touch() ? 'Touche l’écran' : 'Clic'} : le suivant` : `Tu regardes ${watched.name}`;
  };
  /** Sa place : le dernier éliminé est deuxième. */
  private place(id: number) {
    const i = this.outs.findIndex((o) => o.who === id);
    return this.standing.length + this.outs.length - i;
  }
  /** Éliminé, je regarde quelqu'un d'autre. Rien tant que je suis dans la partie. */
  get watching(): Fighter | null {
    return this.result ? null : this.watched;
  }
  /** Le suivant, ou le précédent. */
  turn(step: number) {
    if (!this.isOut(this.stage.arena.me.id) || this.end) return;
    const all = this.standing.filter((f) => f.alive);
    if (!all.length) return;
    const i = this.watched ? all.indexOf(this.watched) : -1;
    this.watched = all[(i + step + all.length) % all.length];
    this.gone = Math.max(this.gone, MOURN);
  }

  private wail(boons: [number, number][]) {
    if (this.final || this.result) return;
    const { arena, hud } = this.stage;
    this.final = new Set(boons.map(([who]) => who));
    for (const [who, boon] of boons) {
      const f = arena.fighter(who);
      if (f) f.boon = Number(boon) || 1;
    }
    // Le poids a fini de compter : plus d'étendard, tout le monde se vaut.
    this.leader = null;
    hud.stamp('Dernière vie', 'Détruit, tu es éliminé', '#ff6a3a', 4);
    this.boast = 4.2;
  }

  /** Une machine tombe, ou quelqu'un s'en va. Pendant la dernière vie, elle est éliminée. */
  private lose(who: number, by: number, left = false) {
    if (!this.final || this.result || this.end || this.isOut(who)) return;
    const { arena, hud } = this.stage;
    const f = arena.fighter(who);
    if (!f) return;
    this.outs.push({ who, by });
    const { standing } = this;
    if (standing.length <= 1) return this.last();
    const { me } = arena;
    const killer = arena.fighter(by);
    const rest = `Plus que ${standing.length}`;
    if (f === me) {
      this.gone = 0;
      return;
    }
    const how = left ? `${f.name} est parti` : killer && killer !== me ? `${killer.name} a éliminé ${f.name}` : `${f.name} est éliminé`;
    if (killer === me) hud.stamp('Éliminé', `${f.name}. ${rest}`, '#ffc04d', 3);
    else if (this.isOut(me.id)) hud.stamp(rest, how, '#ff8a3c', 3);
    else hud.note(`${how}. ${rest}`, 4, '#ff8a4a');
  }

  /** Il n'en reste qu'un, ou plus personne : alors c'est le dernier tombé. */
  private last() {
    const { arena, hud } = this.stage;
    const [alone] = this.standing;
    const winner = alone?.id ?? this.outs.pop()?.who ?? arena.me.id;
    // Personne n'a été éliminé : il jouait seul, rien à ralentir.
    this.end = { winner, t: this.outs.length ? 0 : FINISH.lasts };
    const f = arena.fighter(winner);
    if (this.outs.length) hud.stamp('Dernier debout', f === arena.me ? 'Tu gagnes la partie' : `${f?.name ?? 'Personne'} gagne la partie`, '#ffc04d', 9);
  }

  /** Ce qui se passe entre la sirène et le classement. `dt` : temps du jeu, étiré par le ralenti. */
  private finale(dt: number) {
    const { arena, hud } = this.stage;
    const { fighters, me } = arena;
    if (!this.final) {
      // Un abordage commencé avant se finit avant : perdre une seconde après la sirène ne s'expliquerait pas.
      if (this.now.phase === 'dernier' && arena.host && (this.now.late > FINALE.wait || !fighters.some((f) => f.alive && this.engaged(f)))) {
        const order = [...fighters].sort((a, b) => b.weight - a.weight || a.id - b.id);
        arena.tell('sirene', { boons: order.map((f, i) => [f.id, Math.round(boonOf(i, order.length) * 100) / 100]) });
      }
      return;
    }
    // Arrivé après la sirène : il regarde.
    for (const f of fighters) if (!this.final.has(f.id) && (f.alive || !this.isOut(f.id))) {
      if (!this.isOut(f.id)) this.outs.unshift({ who: f.id, by: -1 });
      f.alive = false;
      f.settle();
    }
    if (!this.end && this.standing.length <= 1) this.last();
    // Ils se fuient encore, le cercle fermé : la coque départage.
    if (!this.end && this.now.late > FINALE.most && arena.host) {
      const share = (f: Fighter) => (f.alive ? f.hull / f.sturdy : 0);
      const order = this.standing.sort((a, b) => share(a) - share(b) || a.weight - b.weight);
      for (const f of order.slice(0, -1)) this.outs.push({ who: f.id, by: -1 });
      this.last();
    }
    const more = Math.round((me.boon - 1) * 100);
    if (this.boast > 0 && (this.boast -= dt) <= 0 && more && !this.isOut(me.id)) hud.note(`Ton poids te donne ${more} % de coque en plus`, 4, '#ffcf7a');
    const out = this.isOut(me.id);
    if (out) {
      this.gone += dt / this.pace;
      const lost = this.watched && !this.end && (!this.watched.alive || this.isOut(this.watched.id));
      if (this.end) {
        // Le dernier tombé regarde sa propre fin ; les autres, le vainqueur.
        if (this.watched || this.outs[this.outs.length - 1]?.who !== me.id) this.watched = arena.fighter(this.end.winner) ?? null;
      } else if (lost || (!this.watched && this.gone > MOURN)) {
        const mine = this.outs.find((o) => o.who === (lost ? this.watched!.id : me.id));
        const killer = this.standing.find((f) => f.alive && f.id === mine?.by);
        this.watched = killer ?? this.standing.find((f) => f.alive) ?? null;
      }
    } else this.watched = null;
    document.body.classList.toggle('watching', !!this.watched);
    if (!this.end) return;
    this.end.t += dt / this.pace;
    if (this.end.t < FINISH.lasts || (!arena.host && this.end.t < FINISH.lasts + 5)) return;
    // L'hôte compte ; s'il a disparu, chacun finit avec ce qu'il voit.
    const result = this.tally.result(this.end.winner, this.outs);
    if (arena.host) arena.tell('over', { result });
    else this.finish(result);
  }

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
      if (!this.final) hud.note('Le vent a découvert d’autres géants', 4);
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
    this.final = this.end = this.watched = null;
    this.outs = [];
    this.gone = this.boast = 0;
    document.body.classList.remove('watching');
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
    if (this.result || this.end) this.now.phase = 'fini';
    if (this.now.phase === 'compte' || this.result) this.hold();
    else this.pins.clear();
    if (this.now.phase === 'compte') {
      this.board.counting(COUNT - time, RULES);
    } else this.board.counted();
    this.storm(dt);
    if (this.result) {
      this.banner.update(dt, this.leader, this.stage);
      return;
    }
    if (this.final) this.banner.update(dt, null, this.stage);
    else this.crown(dt);
    this.tally.update(dt, this.leader, (f) => this.outside(f));
    this.board.update(dt, arena, this.leader, this.now.left, this.now.left - closing(minutes), this.final && ((id) => this.isOut(id)));
    this.announce();
    this.finale(dt);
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
    const lost = this.outside(arena.me) && arena.me.alive && !this.result && !this.end && !this.spared(arena.me);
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
      const out = f.alive && !this.result && !this.end && this.outside(f);
      // Un abordage se finit toujours : le mur passe autour. Après, de quoi filer avant qu'il ne morde.
      const was = f.alive ? (this.lost.get(f) ?? 0) : 0;
      const kept = f.alive && this.spared(f);
      if (f === arena.me && f.alive && out && !this.result) {
        if (kept && was >= 0) this.stage.hud.note('La tempête passe autour de vous : finis ton abordage', 4, '#ffcf7a');
        else if (!kept && this.held.has(f)) this.stage.hud.note(`Rentre vers le centre : le vent te pousse, tu as ${Math.ceil(-was)} s`, 5, '#ff8a4a');
      }
      if (kept) this.held.add(f); else this.held.delete(f);
      const since = kept ? (out ? -(this.now.wall > 30 ? this.respite(f) : SPARE) : 0) : out ? was + dt : Math.max(0, was - 3 * dt);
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
    // La sirène parle toute seule (wail). Une minute avant, on la voit venir.
    const said = phase === 'dernier' || phase === 'fini' ? '' : phase === 'referme' ? (left < 60 ? 'derniere' : 'referme') : early < 60 ? 'bientot' : '';
    if (said === this.told || !said) return;
    this.told = said;
    if (said === 'bientot') hud.note('Une énorme tempête arrive des bords. Prépare-toi à rejoindre le centre', 6);
    if (said === 'referme') hud.note('La tempête se referme : reste du côté du centre', 6, '#ff8a4a');
    if (said === 'derniere') hud.note('Dans une minute, dernière vie : après, on ne revient plus', 6, '#ff8a4a');
  }

  private finish(result: Result) {
    if (this.result || !this.staged) return;
    this.result = result;
    document.body.classList.remove('watching');
    const { arena } = this.stage;
    // La caméra va vers lui : le tableau de fin prend la moitié basse.
    this.leader = arena.fighter(result.rank[0]?.who ?? -1) ?? this.leader;
    this.board.end(arena, result, arena.host);
  }

  /** Pour celui qui arrive en cours de route : le temps commun suffit, sauf si c'est déjà fini. */
  get state() {
    const { fighters } = this.stage.arena;
    return { result: this.result, final: this.final && fighters.filter((f) => this.final!.has(f.id)).map((f) => [f.id, f.boon] as [number, number]), outs: this.outs };
  }
  adopt(state: Match['state']) {
    // Ceux-là sont de la dernière vie ; moi, si je n'y étais pas, je regarde.
    if (state.final && !this.final) {
      this.final = new Set(state.final.map(([who]) => who));
      for (const [who, boon] of state.final) {
        const f = this.stage.arena.fighter(who);
        if (f) f.boon = Number(boon) || 1;
      }
      this.outs = (state.outs ?? []).filter((o) => Number.isFinite(o?.who));
      this.leader = null;
    }
    if (state.result) this.finish(state.result);
  }
}
