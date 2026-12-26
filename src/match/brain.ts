import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Landmark } from '../landmarks';
import { seeded, type Rng } from '../random';
import type { Site } from '../sites';
import type { Stage } from '../stage';
import { PLAY_RADIUS } from '../terrain';
import type { Level, Match } from './match';
import { isWreck, means, type Building } from './means';
import { choose, personaOf, SKILLS, type Persona, type Skill } from './persona';

type Mood = 'cap' | 'epave' | 'gratte' | 'chasse' | 'fuite' | 'abri' | 'ruine';
/** Quelqu'un d'aperçu : où, et quand. On ne sait rien de plus. */
interface Glimpse {
  x: number;
  z: number;
  at: number;
  threat: number;
}

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * La tête d'une machine sans pilote. Elle a les mêmes moyens qu'un joueur : une destination, les mêmes touches,
 * un câble, des cartes. Et les mêmes limites : elle ne voit que ce qui est assez près, elle hésite, elle se trompe.
 */
export class Brain {
  mood: Mood = 'gratte';
  goal: Landmark | null = null;
  prey: Fighter | null = null;
  /** Pour les mesures : l'arrêt le plus long sans raison, et combien de fois il a fallu se dégager. */
  stall = 0;
  rescues = 0;
  readonly persona: Persona;
  private skill: Skill;
  private rng: Rng;
  private route: THREE.Vector3[] = [];
  private snack: Site | null = null;
  /** Bâtiment en vue ou en cours de démolition, et le temps qu'il lui accorde. */
  site: Building | null = null;
  private patience = 0;
  /** Avant la prochaine réflexion, la prochaine carte, la fin d'une pause. */
  private think: number;
  private read = -1;
  private pause = 0;
  private spend = 5;
  private seen = new Map<number, Glimpse>();
  /** Ce qu'il renonce à faire, et jusqu'à quand. */
  private sulk = new Map<object, number>();
  private calm = 0;
  private until = 0;
  private flight: { x: number; z: number } | null = null;
  private anchor = new THREE.Vector3();
  private still = 0;
  private stuck = 0;
  private backing = 0;
  private aside = 0;
  private hop = 0;
  private burst = false;
  /** Secondes à garder la touche enfoncée : un saut se charge, puis se lâche. */
  private press = 0;
  /** Obus déjà repérés ou manqués, et l'écart qu'on fait pour l'éviter. */
  private marked = new WeakSet<object>();
  private duck: { x: number; z: number; left: number } | null = null;
  private bored = 0;
  /** Avant de repenser à la salve, et qui l'a déjà vu ou manqué tirer. */
  private broadside = 3;
  private alert = new Map<number, { until: number; quick: boolean }>();

  constructor(readonly f: Fighter, private stage: Stage, private match: Match, private others: () => Iterable<Brain>, level: Level, seed: number) {
    this.persona = personaOf(f.name, f.id);
    this.skill = SKILLS[level];
    this.rng = seeded(seed + f.id * 997);
    this.think = this.between([0.3, 2.2]);
    this.calm = this.between([45, 110]) * (stage.arena.setup.minutes === 10 ? 0.5 : 1);
    this.anchor.copy(f.machine.position);
  }

  private between([a, b]: [number, number]) {
    return a + this.rng() * (b - a);
  }
  private get time() {
    return this.stage.time;
  }

  update(dt: number) {
    const { f } = this;
    const { machine: m } = f;
    if (!f.alive || !this.match.running) {
      this.forget();
      m.calm();
      return;
    }
    // Amarré, personne n'est au volant : son capitaine se bat (src/boarding/mind.ts).
    if (means.moored(f)) {
      this.shop(dt);
      this.still = 0;
      this.think = 0;
      this.anchor.copy(m.position);
      return;
    }
    this.deal(dt);
    this.shop(dt);
    if (!means.kneeling(f) && this.free(dt)) return;
    if ((this.think -= dt) <= 0) {
      this.think = this.between(this.skill.think);
      this.ponder();
    }
    if (this.dodge(dt)) return;
    if (this.pause > 0 && this.mood !== 'fuite' && this.mood !== 'abri') {
      this.pause -= dt;
      m.destination = null;
      m.calm();
      return;
    }
    this.act(dt);
    this.strike(dt);
    this.space(dt);
  }

  /** Mort, ou partie pas commencée : tout est à refaire. */
  private forget() {
    this.goal = this.prey = this.snack = this.flight = this.duck = this.site = null;
    this.route = [];
    this.burst = false;
    this.press = 0;
    this.mood = 'gratte';
    this.pause = this.still = this.backing = 0;
    this.f.machine.manual = null;
    this.anchor.copy(this.f.machine.position);
  }

  // --- Cartes et bonshommes

  private deal(dt: number) {
    const { machine: m, feeding } = this.f;
    const { evolution: e } = m;
    if (!e.offers.length || m.busy) {
      this.read = -1;
      return;
    }
    if (this.read < 0) this.read = this.between(this.skill.card);
    if ((this.read -= dt) > 0) return;
    this.read = -1;
    const offer = e.choose(choose(e, this.persona, this.skill, this.rng));
    if (!offer) return;
    if (offer.kind === 'piece') m.equip();
    else {
      m.rebuild();
      feeding.rebase(m);
      this.anchor.copy(m.position);
      this.still = 0;
    }
    this.stage.changed(this.f);
  }

  private shop(dt: number) {
    if ((this.spend -= dt) > 0) return;
    const { f, persona } = this;
    // La soute pleine, il recrute à la chaîne.
    this.spend = this.between([5, 12]) * (f.purse > 6 * means.price(f, 'tireur') ? 0.3 : 1);
    const kind = persona.crew[Math.floor(this.rng() * persona.crew.length)];
    // Il garde un peu de côté, sauf s'il est attaqué.
    const spare = means.raiders(f) ? 1 : 1.4;
    if (f.purse >= means.price(f, kind) * spare) means.buy(f, kind);
  }

  // --- Ce qu'il voit

  /** À quelle distance on distingue une machine : grosse, de loin ; en pleine tempête, presque rien. */
  private sees(o: Fighter) {
    if (!o.alive || o.machine.buried) return false;
    const { stats } = this.f.evolution;
    const clear = stats.radar > 1000 ? 1 : 1 - 0.75 * this.stage.storm;
    const range = o === this.match.leader ? PLAY_RADIUS * 1.1 : [230, 350, 480][o.evolution.size - 1];
    return flat(this.f.machine.position, o.machine.position) < range * clear;
  }

  private look() {
    const { f, stage, skill } = this;
    for (const o of stage.arena.foes(f)) {
      if (!this.sees(o)) continue;
      // Il jauge à l'œil : la même machine peut lui paraître plus grosse qu'elle n'est.
      const guess = 1 + (this.rng() - 0.5) * skill.blunder * 0.7;
      this.seen.set(o.id, { x: o.machine.position.x, z: o.machine.position.z, at: this.time, threat: means.threat(o) * guess });
    }
    // Qui lui tire dessus, il le sait, même sans l'avoir vu venir.
    for (const o of means.attackers(f)) if (!this.seen.has(o.id)) this.seen.set(o.id, { x: o.machine.position.x, z: o.machine.position.z, at: this.time, threat: means.threat(o) });
    for (const [id, g] of this.seen) if (this.time - g.at > 18) this.seen.delete(id);
  }

  /** Le Titan tire sur qui lui colle aux pattes : il faut être gros et en bon état pour rester à côté. */
  private titanNear(p: { x: number; z: number }, margin = 22) {
    const at = means.titan();
    if (!at) return false;
    const { evolution, hull, sturdy, machine } = this.f;
    if (evolution.size === 3 && hull > sturdy * 0.6) return false;
    return flat(at, p) < 46 + machine.plan.handling.girth + margin;
  }

  private sulking(o: object) {
    return (this.sulk.get(o) ?? -1) > this.time;
  }

  // --- Ce qu'il décide

  private ponder() {
    const { f, stage, match, skill, persona, rng } = this;
    const { machine: m } = f;
    this.look();
    const mine = means.threat(f) || 0.01;
    const hurt = f.hull / f.sturdy;

    // La tempête d'abord. Les distraits s'en rendent compte tard.
    const away = Math.hypot(m.position.x, m.position.z);
    // Il regarde où sera le mur, pas où il est : une grosse machine met du temps à rentrer.
    const calmed = match.ahead(8 + 30 * skill.wary);
    // Dans le dernier cercle, il n'y a plus de place pour la prudence.
    const margin = Math.min(20 + 50 * skill.wary, calmed * 0.16);
    if (Number.isFinite(calmed) && away > calmed - margin) {
      if (this.mood !== 'abri' || !this.flight || flat(m.position, this.flight) < 25 || Math.hypot(this.flight.x, this.flight.z) > calmed - margin) {
        const a = Math.atan2(m.position.x, m.position.z) + (rng() - 0.5) * 1.2;
        const d = Math.max(0, calmed - margin) * (0.35 + rng() * 0.5);
        this.flight = { x: Math.sin(a) * d, z: Math.cos(a) * d };
      }
      this.mood = 'abri';
      this.goal = this.prey = this.snack = null;
      return;
    }
    if (this.mood === 'abri') this.mood = 'gratte';

    // Une machine à genoux tout près : plus rien d'autre ne compte, on va la prendre.
    if (!means.kneeling(f) && hurt > 0.18) {
      if (this.mood === 'chasse' && this.prey && this.falls(this.prey)) return;
      const easy = stage.arena.foes(f).find((o) => this.falls(o) && !this.sulking(o));
      if (easy && rng() < 0.3 + 0.4 * persona.hunt + 0.2 * skill.daring) {
        this.mood = 'chasse';
        this.prey = easy;
        this.snack = this.flight = null;
        this.until = this.time + 26;
        return;
      }
      if (easy) this.sulk.set(easy, this.time + 8);
    }

    // Un plus fort trop près ?
    if (this.mood === 'fuite') {
      const near = stage.arena.foes(f)[0];
      if (this.time < this.until && ((near && flat(near.machine.position, m.position) < 170) || this.titanNear(m.position, 60))) return this.escape();
      this.mood = 'gratte';
      this.flight = null;
      this.calm = Math.max(this.calm, this.time + 12);
      // Il ne repasse pas tout de suite au même endroit.
      if (this.goal && rng() < 0.6) this.drop(this.goal, 25);
    }
    const scare = [...stage.arena.foes(f)].find((o) => {
      const g = this.seen.get(o.id);
      if (!g || !this.sees(o)) return false;
      const d = flat(g, m.position) - o.machine.plan.handling.girth;
      const { x, z } = m.position;
      const facing = Math.cos(wrap(Math.atan2(x - g.x, z - g.z) - o.machine.yaw)) > 0.4;
      const ratio = g.threat / mine;
      return (ratio > persona.flees && d < 62 && facing) || (hurt < 0.35 && ratio > 0.6 && d < 105);
    });
    if (scare && rng() < 0.35 + 0.65 * skill.wary) {
      this.mood = 'fuite';
      this.prey = this.snack = null;
      this.until = this.time + this.between([7, 14]);
      if (means.raiders(f) === 0) means.retreat(f);
      return this.escape();
    }

    if (this.titanNear(m.position) && rng() < 0.3 + 0.7 * skill.wary) {
      this.mood = 'fuite';
      this.prey = this.snack = null;
      this.until = this.time + this.between([4, 8]);
      return this.escape();
    }
    // On lui tire dessus : il file, ou il rend les coups. Les distraits mettent du temps à comprendre.
    const bully = means.attackers(f).find((o) => o.alive);
    if (bully && this.mood !== 'chasse' && rng() < 0.25 + 0.5 * skill.wary) {
      const ratio = means.threat(bully) / mine;
      if (ratio > persona.flees * 0.75 || hurt < 0.45) {
        this.mood = 'fuite';
        this.prey = this.snack = null;
        this.until = this.time + this.between([6, 12]);
        return this.escape();
      }
      if (ratio < persona.attacks * 1.2 && !means.sheltered(bully) && !this.sulking(bully) && rng() < 0.3 + 0.5 * persona.hunt) {
        this.mood = 'chasse';
        this.prey = bully;
        this.snack = null;
        this.until = this.time + this.between([28, 50]);
        return;
      }
    }

    if (this.mood === 'chasse' && this.prey) {
      const { prey } = this;
      const g = this.seen.get(prey.id);
      const tired = this.time > this.until || !prey.alive || means.sheltered(prey) || !g || this.time - g.at > 6 || g.threat / mine > persona.attacks * (prey === match.leader ? 2.1 : 1.35);
      if (!tired) return;
      this.mood = 'gratte';
      this.prey = null;
      this.sulk.set(prey, this.time + this.between([35, 70]));
      this.calm = this.time + this.between([25, 60]);
      this.pause = rng() < 0.5 ? this.between([0.4, 1.4]) : 0;
    }
    // Une proie ? Jamais deux chasseurs sur la même, et l'humain compte comme les autres.
    const late = match.staged && match.now.phase !== 'libre' ? 2.2 : stage.arena.setup.minutes === 10 ? 2 : 1.4;
    if (this.mood !== 'chasse' && this.time > this.calm && hurt > 0.5 && rng() < 0.4 * persona.hunt * skill.daring * late) {
      const target = stage.arena.foes(f).find((o) => {
        const g = this.seen.get(o.id);
        if (!g || this.sulking(o) || means.sheltered(o)) return false;
        // Celui qui mène porte une prime et un étendard : on vient de loin pour lui, et à deux s'il le faut.
        const prize = o === match.leader;
        const pack = [...this.others()].filter((b) => b !== this && b.prey === o);
        const might = mine + (prize ? pack.reduce((s, b) => s + means.threat(b.f) * 0.7, 0) : 0);
        if (g.threat / might > persona.attacks * (means.lame(o) ? 1.4 : !prize ? 1 : match.now.phase === 'libre' ? 1.2 : 1.5)) return false;
        // Une plus petite file toujours plus vite : inutile de lui courir après de loin.
        const reach = (o.evolution.size < f.evolution.size ? 85 : prize ? 560 : 270) * late;
        if (flat(g, m.position) > reach) return false;
        return pack.length < (prize ? 2 : 1);
      });
      if (target) {
        this.mood = 'chasse';
        this.prey = target;
        this.snack = null;
        this.until = this.time + flat(target.machine.position, m.position) / m.pace + this.between([38, 70]);
        return;
      }
    }
    if (this.mood === 'chasse') return;

    if (this.mood === 'ruine' && this.site && this.site.left > 0 && this.patience > 0 && this.within(this.site.at)) return;
    if (this.mood === 'ruine' && this.site) this.sulk.set(this.site, this.time + 90);
    this.site = null;
    if (this.mood === 'epave' && this.snack && this.snack.state === 'free') return;
    this.snack = null;
    // Il s'arrête parfois, sans raison : il regarde autour, il hésite.
    if (rng() < skill.dawdle && !f.feeding.meals.length) this.pause = this.between([0.7, 2.6]);
    const { stats } = f.evolution;
    const eye = Math.min(150, Math.max(60, stats.radar)) * (1 - 0.35 * stage.storm);
    // Une carcasse fume : on la voit de loin, et c'est un gros repas pour n'importe qui.
    if (rng() < 0.45 + 0.35 * persona.snack) {
      const wreck = this.nearest(stage.sites.list.filter((s) => isWreck(s) && s.state === 'free' && !this.sulking(s) && this.calmAt(s.at) && Math.hypot(s.at.x, s.at.z) < match.radius - 20), PLAY_RADIUS * 0.45 * (1 - 0.6 * stage.storm));
      if (wreck) {
        this.snack = wreck;
        this.mood = 'epave';
        return;
      }
    }
    if (f.feeding.judge(m, stage.sites.list[0]) !== 'busy' && rng() < 0.55 * persona.snack) {
      const site = this.nearest(stage.sites.list.filter((s) => s.state === 'free' && !s.heart && !isWreck(s) && s.size <= stats.bite && s.size >= f.evolution.size - 1 && !this.sulking(s) && this.calmAt(s.at)), eye * Math.min(1, 0.5 * persona.snack + 0.15));
      if (site) {
        this.snack = site;
        this.mood = 'epave';
        return;
      }
    }
    // Un bâtiment à démolir : le sien, ou celui d'où monte une colonne de poussière. C'est long, et ça se voit de loin.
    if (rng() < 0.12 + 0.18 * persona.hunt) {
      const near = (b: Building) => flat(b.at, m.position) < (b.busy ? 460 * persona.hunt : 155);
      const list = means.buildings().filter((b) => b.left > 0 && b.size <= f.evolution.size && !this.sulking(b) && near(b) && this.calmAt(b.at) && this.within(b.at));
      // Un chantier occupé d'abord : il y a du butin par terre, et quelqu'un à déranger.
      const dusty = list.filter((b) => b.busy);
      const from = dusty.length && rng() < 0.4 + 0.5 * persona.hunt ? dusty : list;
      const site = from[Math.floor(rng() * from.length)];
      if (site) {
        [this.site, this.goal, this.route, this.patience] = [site, null, [], this.between([25, 80])];
        this.mood = 'ruine';
        return;
      }
    }
    // Changer d'avis, ça arrive.
    if (this.goal && (this.goal.taken || !this.reachable(this.goal) || rng() < skill.dawdle * 0.35)) this.goal = null;
    if (!this.goal && this.mood !== 'gratte') this.route = [];
    if (!this.goal) this.aim();
    this.mood = this.goal ? 'cap' : 'gratte';
  }

  private nearest<T extends { at: THREE.Vector3 }>(list: T[], range: number): T | null {
    let best: T | null = null;
    let least = range;
    for (const o of list) {
      const d = flat(o.at, this.f.machine.position);
      if (d < least) [best, least] = [o, d];
    }
    return best;
  }

  /** Personne d'effrayant n'a été vu par là. */
  private calmAt(p: { x: number; z: number }) {
    const mine = means.threat(this.f);
    for (const g of this.seen.values()) if (g.threat > mine * this.persona.flees && flat(g, p) < 75) return false;
    return !this.titanNear(p, 12);
  }
  private reachable(l: Landmark) {
    return !this.sulking(l) && Math.hypot(l.at.x, l.at.z) + l.obstacle.r < this.match.radius - 25;
  }
  private within(p: { x: number; z: number }) {
    return Math.hypot(p.x, p.z) < this.match.radius - 30;
  }
  private drop(o: object, seconds: number) {
    this.sulk.set(o, this.time + seconds);
    if (o === this.goal) this.goal = null;
    this.route = [];
  }

  /** Quel géant ? Ce qu'il rapporte, contre la route à faire ; un peu au jugé. */
  private aim() {
    const { f, stage, skill, rng } = this;
    const { evolution: e, position, pace } = f.machine;
    const { stats } = e;
    let best: Landmark | null = null;
    let most = 0;
    // En pleine tempête on ne voit pas l'horizon.
    const horizon = stats.radar > 1000 ? Infinity : PLAY_RADIUS * (2.2 - 1.7 * stage.storm);
    for (const l of stage.landmarks.list) {
      const d = flat(l.at, position);
      if (l.taken || l.asleep || l.size > stats.bite || d > horizon || !this.reachable(l)) continue;
      const worth = [90, 260, 620][l.size - 1] * stats.loot;
      let v = worth / (14 + d / pace);
      // Quelqu'un est déjà plus près : autant aller ailleurs.
      for (const [id, g] of this.seen) {
        const o = stage.arena.fighter(id);
        if (o && this.time - g.at < 8 && flat(g, l.at) < d * 0.6 && flat(g, l.at) < 110) v *= o.evolution.stats.bite >= l.size ? 0.5 : 0.85;
      }
      if (!this.calmAt(l.at)) v *= 0.25;
      v *= Math.exp((rng() - 0.5) * 2 * skill.blunder);
      if (v > most) [best, most] = [l, v];
    }
    this.goal = best;
    const road = best && means.detour(position, best.at);
    if (road) this.route = road.map(({ x, z }) => new THREE.Vector3(x, 0, z));
    else if (best) this.route = rng() < skill.trail ? this.wobbly(stage.ore.route(position, best)) : [];
    else this.graze();
  }

  /** Rien à ouvrir : il reste le métal des traînées, même au pied de plus gros que soi. */
  private graze() {
    if (this.route.length) return;
    const { f, stage, rng, match } = this;
    const { position } = f.machine;
    let most = 0.004;
    for (const { points } of stage.ore.trails) {
      if (rng() < 0.12) continue;
      const kept = points.filter((p) => stage.ore.wealth(p.x, p.z) > 0.22 && Math.hypot(p.x, p.z) < match.radius - 30);
      if (kept.length < 4) continue;
      const [first, last] = [kept[0], kept[kept.length - 1]];
      const near = Math.min(flat(first, position), flat(last, position));
      const v = (kept.length / (30 + near)) * (0.8 + rng() * 0.5) * (this.calmAt(first) ? 1 : 0.3);
      if (v <= most) continue;
      most = v;
      const way = flat(last, position) < flat(first, position) ? [...kept].reverse() : kept;
      this.route = this.wobbly(way.filter((_, i) => i % 3 === 0));
    }
    if (this.route.length) return;
    // Plus rien ne brille : il erre, plutôt vers le milieu.
    const a = rng() * Math.PI * 2;
    const d = Math.min(match.radius - 40, PLAY_RADIUS * 0.66) * Math.sqrt(rng());
    this.route = [new THREE.Vector3(Math.sin(a) * d, 0, Math.cos(a) * d)];
  }

  /** Personne ne suit une ligne au centimètre. */
  private wobbly(points: THREE.Vector3[]) {
    const n = 1.2 + this.skill.blunder * 3;
    return points.map((p) => new THREE.Vector3(p.x + (this.rng() - 0.5) * 2 * n, p.y, p.z + (this.rng() - 0.5) * 2 * n));
  }

  /** De quel côté filer : loin du danger, sans finir contre un bord, une ruine ou un autre. */
  private escape() {
    const { f, stage, match, rng } = this;
    const { position, yaw } = f.machine;
    if (this.flight && flat(position, this.flight) > 30 && rng() < 0.75) return;
    let best = -Infinity;
    for (let n = 0; n < 12; n++) {
      const a = (n / 12) * Math.PI * 2 + rng() * 0.3;
      const p = { x: position.x + Math.sin(a) * 95, z: position.z + Math.cos(a) * 95 };
      const rim = Math.min(match.radius, PLAY_RADIUS) - Math.hypot(p.x, p.z);
      let v = Math.min(0, rim - 40) * 3 + Math.cos(wrap(a - yaw)) * 22 + rng() * 25 * (1 + this.skill.blunder);
      for (const g of this.seen.values()) if (g.threat > means.threat(f) * 0.8) v += Math.min(150, flat(g, p));
      const titan = means.titan();
      if (titan) v += Math.min(120, flat(titan, p));
      for (const o of stage.terrain.obstacles) if (o.r > 0 && flat(o, p) < o.r + 14) v -= 80;
      if (v > best) [best, this.flight] = [v, p];
    }
  }

  // --- Ce qu'il fait

  private go(x: number, z: number) {
    const { machine: m } = this.f;
    m.facing = null;
    if (m.destination) m.destination.set(x, 0, z);
    else m.destination = new THREE.Vector3(x, 0, z);
  }

  private act(dt: number) {
    const { f, stage } = this;
    const { machine: m } = f;
    const { position } = m;
    // Des grappins le tiennent : pleine vapeur pour les casser, s'il y pense.
    if (means.hooked(f) && m.breath > 0.2 && this.rng() < 1.5 * this.skill.wary * dt) this.burst = true;
    if (this.mood === 'abri' || this.mood === 'fuite') {
      if (this.flight) this.go(this.flight.x, this.flight.z);
      return;
    }
    if (this.mood === 'chasse' && this.prey) return this.stalk(dt, this.prey);
    if (this.mood === 'ruine' && this.site) {
      const { at, r } = this.site;
      if (flat(at, position) > r + m.plan.handling.girth + 5) return this.go(at.x, at.z);
      // Collé dessus, il pousse. Rien ne bouge, et c'est normal : il n'est pas coincé.
      this.patience -= dt;
      this.still = 0;
      m.destination = null;
      m.facing = new THREE.Vector3(at.x, 0, at.z);
      means.gnaw(f, this.site, dt);
      return;
    }
    if (this.mood === 'epave' && this.snack) {
      const site = this.snack;
      if (site.state !== 'free') {
        this.snack = null;
        this.mood = 'gratte';
        return;
      }
      if (this.take(site, dt)) {
        this.snack = null;
        this.think = Math.min(this.think, this.between([0.2, 0.9]));
      }
      return;
    }
    // Enchaîne les étapes sans freiner à chacune, comme le cap d'un joueur.
    const heart = this.goal && stage.sites.list.find((s) => s.heart === this.goal);
    if (heart && heart.state !== 'free') {
      // Quelqu'un tire déjà dessus : il ne s'en rend compte que de près.
      if (flat(heart.at, position) < 90 || heart.state === 'gone') {
        const mine = f.feeding.meals.some((o) => o.site === heart);
        if (!mine) this.drop(this.goal!, 60);
        this.goal = null;
        this.route = [];
        if (!mine) this.pause = this.between([0.5, 1.8]);
      }
      return;
    }
    const near = heart && ['ok', 'aside', 'busy'].includes(f.feeding.judge(m, heart));
    if (heart && near) {
      if (this.take(heart, dt)) {
        // Il attend de voir le cœur partir au broyeur, plus ou moins patiemment.
        this.pause = this.between([1.5, 6]);
        this.goal = null;
        this.route = [];
      }
      return;
    }
    const { destination } = m;
    if (destination && flat(destination, position) > m.plan.handling.girth + 9) {
      this.bored = 0;
      return;
    }
    const next = this.route.shift();
    if (next) this.go(next.x, next.z);
    else if (heart) this.go(heart.at.x, heart.at.z);
    else if ((this.bored += dt) > 0.4) {
      this.bored = 0;
      this.aim();
    }
  }

  /** Va jusqu'à l'épave, se tourne s'il faut, lance. Vrai quand le câble est parti. */
  private take(site: Site, dt: number) {
    const { f } = this;
    const { machine: m, feeding } = f;
    const verdict = feeding.judge(m, site);
    if (verdict !== 'aside') this.aside = 0;
    if (verdict === 'far') {
      this.go(site.at.x, site.at.z);
      return false;
    }
    if (verdict === 'big') {
      this.drop(site.heart ?? site, 60);
      return true;
    }
    if (verdict === 'aside') {
      m.destination = null;
      if (m.facing) m.facing.copy(site.at);
      else m.facing = site.at.clone();
      if ((this.aside += dt) > 7) {
        // Coincé de travers : il recule et recommence.
        this.aside = 0;
        this.backing = 1.6;
      }
      return false;
    }
    if (verdict === 'busy') {
      m.destination = null;
      return false;
    }
    m.destination = m.facing = null;
    return feeding.launch(m, site) === 'ok';
  }

  /** Avec des ciseaux et un réacteur, il saute ou il sprinte : l'un ou l'autre, au jugé. */
  private bounds = false;
  /** Secondes avant le prochain geste au corps à corps, et combien de temps il garde les bras levés. */
  private jab = 1;
  private ward = 0;
  /** En ce moment il cherche le contact, ou il garde ses distances ; et pour combien de temps. */
  private near = true;
  private brawl = 0;
  /** Suit sa proie, se place sur son flanc, et envoie ce qu'il a. */
  private stalk(dt: number, prey: Fighter) {
    const { f } = this;
    const { machine: m } = f;
    const g = this.seen.get(prey.id);
    if (!g) return;
    // Tant qu'il la voit, il la suit ; sinon il va où il l'a vue.
    const p = this.sees(prey) ? prey.machine.position : g;
    const d = flat(p, m.position);
    const close = m.plan.handling.girth + prey.machine.plan.handling.girth;
    const side = this.f.id % 2 ? 1 : -1;
    // À genoux : s'il a de quoi, il l'aborde ; sinon il l'achève de loin, et c'est long.
    if (means.kneeling(prey)) {
      this.until = Math.max(this.until, this.time + 6);
      const bold = this.daring(prey);
      const near = close + (bold ? 3 : 24);
      if (d > near) this.go(p.x, p.z);
      else {
        // Il attend sur place, c'est voulu : il n'est pas coincé.
        m.destination = null;
        this.still = 0;
      }
      if (d > close + 30 && m.breath > 0.4 && !m.shapes.has('ciseaux')) this.burst = true;
      if ((this.hop -= dt) > 0) return;
      this.hop = this.between([0.6, 1.8]);
      if (bold && d < close + 60) means.board(f, prey);
      return;
    }
    // Ouvert : il fonce dedans, plein gaz.
    if (means.split(prey) && this.skill.wary > 0.6) {
      this.go(p.x, p.z);
      if (m.breath > 0.3 && !m.shapes.has('ciseaux')) this.burst = true;
      return;
    }
    const a = Math.atan2(m.position.x - p.x, m.position.z - p.z) + side * (d < close + 45 ? 0.55 : 0.12);
    // Il vient cogner, puis reprend du champ pour sa salve : les prudents restent plus souvent loin.
    if ((this.brawl -= dt) <= 0) {
      this.near = this.rng() < (this.persona.id === 'prudent' ? 0.35 : 0.7);
      this.brawl = this.near ? this.between([7, 13]) : this.between([3, 6]);
    }
    const keep = close + (this.near ? 2 : 24);
    this.go(p.x + Math.sin(a) * keep, p.z + Math.cos(a) * keep);
    if ((this.hop -= dt) > 0) return;
    this.hop = this.between([1.5, 4]);
    // Beaucoup plus de monde qu'en face : il n'attend pas qu'elle tombe à genoux.
    if (d < close + 30 && means.aboard(f) > 3 && means.brawn(f) > 2 * means.brawn(prey) && this.rng() < 0.25) means.board(f, prey);
    else if (d < close + 75) means.harpoon(f, prey);
  }

  /** À genoux, à portée, et prenable. */
  private falls(o: Fighter) {
    return o.alive && means.kneeling(o) && !means.moored(o) && !means.sheltered(o) && flat(o.machine.position, this.f.machine.position) < 150 && this.daring(o);
  }

  /** De quoi l'emporter sur son pont ? Les prudents veulent être sûrs. */
  private daring(prey: Fighter) {
    return means.brawn(this.f) > (this.persona.id === 'prudent' ? 1.2 : 0.75) * means.brawn(prey);
  }

  /**
   * Le corps à corps, avec les mêmes trois gestes que moi : il regarde ce que fait l'autre, et répond.
   * Le plus étourdi se trompe souvent, et réfléchit longtemps entre deux coups.
   */
  private box(dt: number) {
    const { f, rng } = this;
    const { wary } = this.skill;
    const foe = means.rival(f);
    if ((this.ward -= dt) <= 0) means.guard(f, false);
    if (!foe) {
      this.jab = Math.max(this.jab, 0.25);
      return;
    }
    if ((this.jab -= dt) > 0) return;
    this.jab = this.between([0.35, 0.8]) + 0.9 * (1 - wary);
    const does = means.kneeling(foe) ? 'ouvert' : means.stance(foe);
    const sharp = rng() < 0.25 + 0.6 * wary;
    if (sharp && does === 'arme') {
      this.ward = 0;
      return void means.punch(f, 'vite');
    }
    if (sharp && (does === 'garde' || does === 'ouvert')) {
      this.ward = 0;
      return void means.punch(f, 'lourd');
    }
    const roll = rng();
    if (roll < 0.22) {
      this.ward = this.between([0.8, 1.7]);
      this.jab = this.ward + 0.1;
      means.guard(f, true);
    } else {
      this.ward = 0;
      means.punch(f, roll < 0.42 ? 'lourd' : 'vite');
    }
  }

  /** La salve quand elle est prête. */
  private strike(dt: number) {
    this.box(dt);
    if ((this.broadside -= dt) > 0) return;
    const { f, skill, prey, rng } = this;
    this.broadside = 0.35;
    // Il attend souvent que l'autre soit ralenti ou ouvert : c'est là qu'il ne peut plus s'écarter.
    const ripe = prey && (means.split(prey) || means.lame(prey));
    if (rng() < (ripe ? 0.8 : 0.1 + 0.16 * skill.wary) && means.salvo(f, this.between([0.35, 0.9 + 0.6 * skill.wary]))) this.broadside = this.between([2.5, 5]);
  }

  /** Un cercle rouge au sol, sous lui ou devant lui : il s'écarte, s'il l'a vu à temps. Vrai tant qu'il s'écarte. */
  private dodge(dt: number) {
    const { f, rng, skill } = this;
    const { machine: m } = f;
    const { x, z } = m.position;
    for (const s of means.shells()) {
      if (s.left <= 0.3 || s.by === f.id || this.marked.has(s.to)) continue;
      const t = Math.min(s.left, 2);
      const danger = s.radius + m.plan.handling.girth * 0.8 + 2;
      const ahead = { x: x + Math.sin(m.yaw) * m.speed * t, z: z + Math.cos(m.yaw) * m.speed * t };
      if (Math.min(flat(ahead, s.to), flat(m.position, s.to)) > danger) continue;
      // Une seule chance de le remarquer, la même pour toute une salve.
      this.marked.add(s.to);
      let seen = this.alert.get(s.by);
      if (!seen || seen.until < this.time) this.alert.set(s.by, (seen = { until: this.time + 2, quick: rng() < 0.2 + 0.5 * skill.wary }));
      if (!seen.quick) continue;
      // De côté, par où il est déjà.
      const side = Math.sign((s.to.x - x) * Math.cos(m.yaw) - (s.to.z - z) * Math.sin(m.yaw)) || 1;
      const a = m.yaw - side * (0.9 + rng() * 0.5);
      this.duck = { x: x + Math.sin(a) * (danger + 14), z: z + Math.cos(a) * (danger + 14), left: s.left + 0.2 };
    }
    if (!this.duck) return false;
    if ((this.duck.left -= dt) <= 0) {
      this.duck = null;
      m.destination = null;
      return false;
    }
    this.go(this.duck.x, this.duck.z);
    m.calm();
    return true;
  }

  /** Sprint, saut ou plongée, selon ce qu'il porte. */
  private space(dt: number) {
    const { f, skill, rng } = this;
    const { machine: m } = f;
    const { stats } = f.evolution;
    const [legs, drill] = [m.shapes.has('ciseaux'), m.shapes.has('foreuse')];
    if (!legs && !drill && stats.sprint <= 0) return;
    const urgent = this.mood === 'fuite' || this.mood === 'abri' || (this.mood === 'chasse' && !!this.prey && flat(this.prey.machine.position, m.position) > 60);
    const left = m.destination ? flat(m.destination, m.position) : 0;
    const end = this.goal ? flat(this.goal.at, m.position) - this.goal.obstacle.r : this.snack ? flat(this.snack.at, m.position) : left;
    if (this.burst) {
      // Il lâche avant d'arriver : sous le sable, on n'attrape rien.
      if (m.breath < 0.08 || (!urgent && end < 45) || !m.destination) this.burst = false;
      // Un saut se charge en tenant la touche, et part quand on la lâche.
      if (legs && !drill && (stats.sprint <= 0 || this.bounds) && (this.press -= dt) <= 0) this.burst = false;
    } else if (m.breath > 0.92 && m.speed > 3 && Math.abs(m.turn) < 0.35 && (urgent || end > 95)) {
      // Il n'y pense pas à chaque fois.
      const wish = urgent ? 1.6 : legs && !drill ? 0.05 : 0.22;
      if (rng() < wish * skill.space * dt) {
        this.burst = true;
        this.bounds = rng() < 0.5;
        this.press = this.between([0.25, 1.15]);
      }
    }
    // Le geste qui sert le mieux : dessous pour fuir, d'un bond si on n'a que ça, sinon pleine vapeur.
    m.wish.dive = this.burst && drill;
    const bound = legs && !drill && (stats.sprint <= 0 || this.bounds);
    m.wish.jump = this.burst && bound;
    m.wish.sprint = this.burst && !drill && !bound;
  }

  /** Bloqué ? Marche arrière en braquant, et si ça recommence on change d'idée. Vrai tant qu'il se dégage. */
  private free(dt: number) {
    const { f, rng } = this;
    const { machine: m } = f;
    if (this.backing > 0) {
      this.backing -= dt;
      m.calm();
      if (this.backing <= 0) m.manual = null;
      return true;
    }
    if (flat(this.anchor, m.position) > 3) {
      this.anchor.copy(m.position);
      this.still = 0;
      return false;
    }
    const hauling = f.feeding.meals.some((o) => o.phase !== 'grind' && !o.crane);
    if (m.busy || this.pause > 0) return false;
    this.still += dt;
    this.stall = Math.max(this.stall, this.still);
    if (this.still < (hauling ? 9 : m.facing ? 7 : 3.2)) return false;
    this.still = 0;
    this.anchor.copy(m.position);
    this.rescues++;
    m.destination = m.facing = null;
    m.manual = { go: this.stuck % 3 === 2 ? 1 : -1, turn: rng() < 0.5 ? 1 : -1 };
    this.backing = this.between([1.1, 2]);
    // Deux fois de suite au même endroit : ce but-là, on l'oublie.
    if (++this.stuck % 2 === 0) {
      if (this.goal) this.drop(this.goal, 40);
      if (this.snack) this.sulk.set(this.snack, this.time + 60);
      this.snack = this.flight = null;
      this.route = [];
    }
    return true;
  }
}
