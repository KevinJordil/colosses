import * as THREE from 'three';
import type { Machine } from '../machine';
import type { Ore } from '../ore';
import { Batch, matte } from '../parts';
import { seeded } from '../random';
import type { Site, Sites } from '../sites';
import { heightAt, type Obstacle, type Terrain, type Topple } from '../terrain';
import { drillLength, drillRadius, giantRadius, giantWidth } from './kinds';
import { Mark } from './landing';
import { Leap, stompRadius } from './leap';
import type { Scissors } from './under';

const GRAVITY = 26;
/** Secondes sous le sable avec un souffle plein. */
const DIVE = 5.5;

/** À quelle profondeur la caisse disparaît ; seul le siège dépasse, comme un périscope. */
export const depthOf = ({ plan }: Machine) => plan.mount.ride + (plan.deck ?? plan.h * 0.5) + (plan.stock ? drillRadius(plan.stock) * 2.2 : 0) + 0.3 * plan.u;

/** Les trois gestes de la machine, chacun sa touche : ce qui les donne, et comment les faire. */
export type Move = 'Sprint' | 'Saut' | 'Plongée';
export const MOVES: Record<Move, { code: string; wish: 'sprint' | 'jump' | 'dive' }> = {
  Sprint: { code: 'ShiftLeft', wish: 'sprint' },
  Saut: { code: 'Space', wish: 'jump' },
  Plongée: { code: 'KeyX', wish: 'dive' },
};
/** Ceux que cette machine sait faire. */
export function movesOf(who: Machine): Move[] {
  const can: Record<Move, boolean> = { Sprint: who.evolution.stats.sprint > 0, Saut: who.shapes.has('ciseaux'), Plongée: who.shapes.has('foreuse') };
  return (Object.keys(MOVES) as Move[]).filter((m) => can[m]);
}
/** Part du souffle que le saut en charge va prendre, de 0 à 1. */
export const spending = (who: Machine) => (who.flight.leap.phase === 'charge' ? who.flight.leap.cost : 0);

const inside = (who: Machine, o: Obstacle, margin: number) => o.r > 0 && Math.hypot(o.x - who.position.x, o.z - who.position.z) < o.r + margin;

/** Le rival, lui, est partout : on ne passe ni dessus ni dessous. */
const rival = (o: Obstacle) => o.top === undefined && o.r > 20;
/** Hauteur au-dessus du sol `ground`. Le terrain ne donne pas celle des pylônes ni des panneaux. */
const tallOf = (o: Obstacle, ground: number) => (o.top !== undefined ? o.top - ground : rival(o) ? Infinity : o.r < 4.8 ? 36 : 12);

/** Saut et plongée : la seule chose qui décide si la machine touche le sable. */
export class Flight {
  private v = 0;
  /** Vient de quitter ou de toucher le sol, pour les effets. */
  took = false;
  landed = 0;
  /** Le saut des ciseaux : charge, détente, vol, et l'endroit de la retombée. */
  readonly leap = new Leap();
  /** Ce qu'une retombée brutale réduit en miettes : on ne rebondit pas dessus. Écrit par Powers. */
  breaks: (o: Obstacle) => boolean = () => false;

  /** Détente des ciseaux au-delà du repos, en mètres. */
  get extend() {
    return this.leap.extend;
  }
  /** Ce que la tour des ciseaux penche. */
  get lean() {
    return this.leap.lean;
  }
  /** Part du moteur qui agit : en l'air, on garde son élan ; seul le frein mord encore un peu. */
  grip = 1;

  /** Avant la conduite : rend les obstacles qui comptent encore à cette altitude. */
  update(dt: number, who: Machine): Obstacle[] {
    const { shapes, plan, position } = who;
    const { size, u, handling } = plan;
    const [legs, drill] = [shapes.has('ciseaux'), shapes.has('foreuse')];
    this.took = false;
    this.landed = 0;
    this.grip = 1;
    const { leap } = this;
    if (!legs && leap.phase !== 'sol') {
      // Les ciseaux viennent d'être remplacés, en pleine charge ou en plein vol.
      this.v = leap.v;
      leap.reset();
      who.crouch = 0;
    }
    if (!legs && !drill && !who.air && who.rush === 1) return who.obstacles;
    const ground = heightAt(position.x, position.z);
    // Assez fort pour tout casser : ces ruines-là ne sont plus un toit, ni un mur.
    const smash = legs && leap.phase === 'vol' && leap.foreseen > 0.5;
    const solid = (o: Obstacle) => !smash || !this.breaks(o);
    // Le toit de ce qui est juste dessous : on ne retombe pas dedans.
    const roof = who.obstacles.reduce((s, o) => (!rival(o) && solid(o) && inside(who, o, handling.girth * 0.7) ? Math.max(s, tallOf(o, ground) + 0.6) : s), 0);
    const depth = depthOf(who);

    // On plonge du sol ; avec des ciseaux, aussi en retombant d'un saut : la foreuse s'enfonce d'un trait.
    const falling = legs && leap.phase === 'vol' && leap.v < 0 && who.air < 2.5 * u && !roof;
    const grounded = who.air <= 0 && (!legs || leap.phase === 'sol' || leap.phase === 'charge');
    const wants = drill && who.wish.dive && !who.busy && who.breath > (who.buried ? 0 : falling ? 0.06 : 0.25) && (who.buried || falling || grounded);
    if (who.buried || wants) {
      const trapped = who.air < -depth * 0.4 && roof > 0;
      const goal = wants || trapped ? -depth : 0;
      // Coincée sous une ruine sans plus de souffle : elle creuse toute seule vers le bord le plus proche.
      if (trapped && !wants) for (const o of who.obstacles) {
        if (rival(o) || !inside(who, o, handling.girth * 0.7)) continue;
        const [dx, dz] = [position.x - o.x, position.z - o.z];
        const d = Math.hypot(dx, dz);
        const [nx, nz] = d > 0.5 ? [dx / d, dz / d] : [Math.sin(who.yaw), Math.cos(who.yaw)];
        position.x += nx * (6 + 2 * size) * dt;
        position.z += nz * (6 + 2 * size) * dt;
      }
      if (!who.buried) {
        this.v = Math.min(falling ? leap.v * 0.6 : this.v, -2 * Math.sqrt(u));
        who.crouch = 0;
        this.took = true;
        // Elle s'enfonce, mais le sable prend quand même le choc.
        if (falling) this.landed = leap.foreseen * 0.8;
      }
      who.buried = true;
      if (legs) leap.yield(dt);
      const pull = goal < 0 ? 2.6 : 3.4;
      this.v += ((goal - who.air) * pull * pull * 0.5 - this.v * pull * 1.1) * dt;
      who.air += this.v * dt;
      who.sinking = THREE.MathUtils.clamp(-this.v / (depth * 0.9), -1, 1);
      if (wants && who.air < 0) who.breath = Math.max(0, who.breath - dt / DIVE);
      who.rush += (1.25 - who.rush) * Math.min(1, dt * 2);
      // Près du jour elle s'arrache, sans jamais sauter d'une hauteur à l'autre.
      if (goal === 0 && who.air > -0.12 * depth) this.v = Math.max(this.v, 6.5 * Math.sqrt(u));
      if (goal === 0 && who.air >= 0) {
        // Elle crève la surface et retombe à plat, comme une baleine de tôle.
        who.buried = false;
        this.v = 6.5 * Math.sqrt(u);
        who.air = Math.max(who.air, 0.05);
        this.took = true;
        if (legs) leap.breach(who, this.v * 1.35);
      }
    } else if (legs) {
      this.landed = leap.update(dt, who, !who.busy, roof, this);
      this.v = leap.v;
    } else if (who.air > 0) {
      this.v -= GRAVITY * dt;
      const floor = roof;
      who.air += this.v * dt;
      if (floor && who.air < floor && this.v < 0) {
        // Retombée sur un toit : ça rebondit et ça repart devant.
        who.air = Math.min(floor, who.air - this.v * dt + 4 * dt);
        this.v = Math.max(this.v, 1.5);
        const push = (6 + 2 * size) * dt * (who.speed < -0.5 ? -1 : 1);
        position.x += Math.sin(who.yaw) * push;
        position.z += Math.cos(who.yaw) * push;
      }
      if (who.air <= 0) {
        this.landed = Math.max(0.3, Math.min(1, -this.v / 30));
        who.air = 0;
        this.v = 0;
      }
    }
    if (!who.air && !who.buried && !who.crouch) {
      who.rush += (1 - who.rush) * Math.min(1, dt * (legs ? 2.6 : 5));
      if (Math.abs(who.rush - 1) < 0.01) who.rush = 1;
    }
    who.lifting = legs ? leap.phase === 'pousse' || (leap.phase === 'vol' && leap.v > 8) : who.air > 0 && this.v > 8;
    who.tilt = legs && !who.buried ? leap.tilt : 0;
    who.tuck = legs ? leap.tuck : 0;
    if (who.air > 0) this.grip = (who.manual?.go ?? 0) * Math.sign(who.speed) < 0 ? 1.3 : 0;
    if (!who.buried) who.sinking += ((who.air > 0 && !legs ? THREE.MathUtils.clamp(-this.v / 14, -0.6, 0.6) : 0) - who.sinking) * Math.min(1, dt * 6);
    if (who.air > 0) return who.obstacles.filter((o) => solid(o) && tallOf(o, ground) > who.air + 0.5 && !inside(who, o, handling.girth * 0.7));
    // Assez profond, on passe sous les fondations.
    if (who.air < -depth * 0.4) return who.obstacles.filter(rival);
    return who.obstacles;
  }
}

/** Ce dont les transformations ont besoin pour agir sur le monde. */
export interface World {
  ore: Ore;
  sites: Sites;
  terrain: Terrain;
  gain(scrap: number, family?: Site['family'], points?: number): void;
  /** Une épave vient d'être prise sans câble : il faut la réclamer aux autres. */
  take(site: Site): void;
  /** Une carcasse vient d'être broyée sans passer par la gueule : la pièce qu'elle gardait est à prendre. */
  feast(site: Site): void;
  /** Ce qui vole encore vers la gueule. */
  readonly aloft: Set<Site>;
  /** Ferraille discrète : elle s'ajoute au compteur du sable. */
  bring(scrap: number): void;
  knock(t: Topple): void;
  pop(text: string, family: Site['family']): void;
  dust(p: THREE.Vector3, amount: number, size: number, speed: number, color?: string): void;
  puff(p: THREE.Vector3, v: [number, number, number], size: number, life: number, color?: string): void;
  spark(p: THREE.Vector3, amount: number, speed: number): void;
  toss(p: THREE.Vector3, size: number): void;
  shake(force: number): void;
}

/** Ce que chaque transformation fait au désert, à chaque pas de temps. */
export class Powers {
  /** Le sable soulevé par la machine enterrée. */
  readonly mound: THREE.Group;
  /** Où elle va retomber. */
  readonly mark = new Mark();
  /** Une retombée vient d'écraser le sable : à qui veut blesser, pousser, couper des câbles ou jeter des gens à terre. */
  onStomp: (at: THREE.Vector3, radius: number, force: number) => void = () => {};
  /** Épaves sorties du sable par le choc, en l'air jusqu'à la gueule. */
  private flung: { site: Site; t: number; from: THREE.Vector3; fit: number; spin: number }[] = [];
  private flat: { site: Site; t: number }[] = [];
  private raked = 0;
  private wave = 0;
  private p = new THREE.Vector3();
  private to = new THREE.Vector3();

  /** `mine` : ma machine, avec son repère au sol. `remote` : copie d'une machine simulée ailleurs, qui ne fait que se montrer. */
  constructor(private world: World, private mine = true, private remote = false) {
    const b = new Batch(seeded(77));
    const n = 28;
    const rng = seeded(78);
    const grid = [0, 0.3, 0.55, 0.78, 1].map((r, i) => Array.from({ length: n + 1 }, (_, j): [number, number, number] => {
      const a = -(j / n) * Math.PI * 2;
      const rough = j === n ? 1 : 1 + (i && i < 4 ? (rng() - 0.5) * 0.22 : 0);
      return [Math.sin(a) * r * rough, [1, 0.86, 0.5, 0.16, -0.12][i] * rough, Math.cos(a) * r * 1.5 * rough];
    }));
    // Le raccord doit être invisible : dernier point égal au premier.
    for (const ring of grid) ring[n] = ring[0];
    b.shell(grid, matte('#a9794a'), true);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      b.box(0.1 + rng() * 0.14, 0.08, 0.12, matte(i % 3 ? '#8d6239' : '#5c4a3a'), [Math.sin(a) * 0.5, 0.62 + rng() * 0.1, Math.cos(a) * 0.72], [rng(), a, rng()]);
    }
    this.mound = b.build();
    this.mound.visible = false;
  }

  update(dt: number, who: Machine) {
    // Même pendant qu'elle grandit : rien ne reste figé en l'air.
    this.carry(dt, who);
    if (who.busy) return;
    const { flight, shapes, position, plan } = who;
    const { u, size } = plan;
    const { world, p } = this;
    const { stats } = who.evolution;
    p.copy(position).setY(heightAt(position.x, position.z));
    if (shapes.has('ciseaux')) flight.breaks = (o) => world.terrain.topples.some((t) => t.obstacle === o && !t.fall && t.size <= stats.ram + 1);
    if (flight.took) {
      const force = shapes.has('ciseaux') && !who.buried ? 0.4 + 0.8 * flight.leap.power : 1;
      world.dust(p, Math.round(34 * force), 1.6 * u, 9 * Math.sqrt(u) * force);
      world.shake((0.22 + 0.06 * size) * force);
    }
    this.strain(dt, who);
    // Lancée à pleine force, elle traverse ce qu'elle peut casser.
    if (!this.remote && who.air > 0 && flight.leap.foreseen > 0.5) for (const t of world.terrain.topples) if (!t.fall && t.size <= stats.ram + 1 && inside(who, t.obstacle, plan.handling.girth * 0.8) && tallOf(t.obstacle, p.y) > who.air) world.knock(t);
    if (flight.landed) this.stomp(who, flight.landed);
    if (this.mine) this.mark.update(dt, who);
    if (shapes.has('foreuse')) this.dive(dt, who);
    else this.mound.visible = false;
    if (this.remote) return;
    if (shapes.has('geantes')) this.crush(who);
    if (shapes.has('soufflet')) this.inhale(dt, who);
    if (who.wagons.length) this.rake(dt, who);
  }

  /** Les épaves prises par un choc : les unes volent vers la gueule, les autres s'enfoncent sous la roue. */
  private carry(dt: number, who: Machine) {
    const { world } = this;
    const { plan } = who;
    const { u } = plan;
    this.flung = this.flung.filter((f) => {
      // Détruite entre-temps : l'épave est restée dans sa carcasse.
      if (f.site.state === 'gone') return false;
      f.t += dt / 0.95;
      const k = Math.min(1, f.t);
      const { group } = f.site;
      who.body.localToWorld(this.to.set(...plan.intake.at));
      group.position.lerpVectors(f.from, this.to, k * k * (1.6 - 0.6 * k));
      group.position.y += Math.sin(Math.PI * Math.min(1, k * 1.05)) * (3 + 5 * Math.sqrt(u));
      group.rotateX(f.spin * dt);
      group.rotateZ(f.spin * 0.6 * dt);
      group.scale.setScalar(1 + (f.fit - 1) * k * k);
      if (Math.random() < dt * 30) world.puff(group.position, [0, -1, 0], 0.5 * f.site.half, 0.9);
      if (k < 1) return true;
      world.aloft.delete(f.site);
      this.reap(f.site, who);
      world.spark(this.to, 40, 9 * Math.sqrt(u));
      world.shake(0.08 * u);
      world.sites.swallow(f.site);
      return false;
    });
    this.flat = this.flat.filter((f) => {
      // L'épave s'aplatit sous la roue, puis disparaît dans le sable.
      f.t += dt;
      const t = Math.min(1, f.t / 0.22);
      f.site.group.scale.set(1 + t * 0.35, 1 - t * 0.9, 1 + t * 0.35);
      f.site.group.position.y -= f.t > 0.6 ? f.site.half * dt * 0.4 : 0;
      if (f.t < 1.6) return true;
      f.site.group.scale.setScalar(1);
      world.sites.swallow(f.site);
      return false;
    });
  }

  /** Détruite : plus de bosse dans le sable, plus de repère au sol. */
  rest() {
    this.mound.visible = false;
    this.mark.hide();
  }

  /** Une partie recommence, ou la machine a changé. */
  reset() {
    this.flat = [];
    this.flung = [];
    this.mound.visible = false;
    this.mark.hide();
  }

  private reap(site: Site, who: Machine) {
    const worth = Math.round(site.scrap * (site.wreck ? 1 : who.evolution.stats.loot));
    if (site.wreck) who.evolution.recover(worth);
    else this.world.gain(worth, site.family, site.size);
    this.world.pop(`+${worth}`, site.family);
    if (site.wreck) this.world.feast(site);
  }

  /** Pendant la charge : de la vapeur sous pression, des étincelles, et le sable qui sautille. */
  private strain(dt: number, who: Machine) {
    const { leap } = who.flight;
    if (leap.phase !== 'charge') return;
    const { world, p } = this;
    const { u, w } = who.plan;
    const { load } = leap;
    const s = who.shape<Scissors>('ciseaux');
    if (!s) return;
    for (let n = dt * (6 + 46 * load); n > Math.random(); n--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      p.set(side * w * 0.5, s.spec.pivot + 0.3 * u, (Math.random() - 0.5) * s.spec.arm).applyMatrix4(who.rig.body.matrixWorld);
      const out = side * (3 + 7 * load) * Math.sqrt(u);
      world.puff(p, [Math.cos(who.yaw) * out, 1 + Math.random() * 2, -Math.sin(who.yaw) * out], 0.16 * u, 0.55, '#d8cdbd');
    }
    if (load > 0.5 && Math.random() < dt * 22 * load) {
      p.set((Math.random() - 0.5) * s.spec.arm, s.spec.pivot + 0.4 * u, (Math.random() < 0.5 ? -1 : 1) * (s.spec.arm / 2 + 0.44 * u)).applyMatrix4(who.rig.body.matrixWorld);
      world.spark(p, 4, 4 * Math.sqrt(u));
    }
    world.shake(0.02 * load * Math.sqrt(u));
  }

  /** Elle retombe : le sable saute, et tout ce qui dormait dessous avec. */
  private stomp(who: Machine, force: number) {
    const { world } = this;
    const { plan, position, evolution: { stats } } = who;
    const { u, handling } = plan;
    const root = Math.sqrt(u);
    const at = new THREE.Vector3(position.x, heightAt(position.x, position.z), position.z);
    const radius = who.shapes.has('ciseaux') ? stompRadius(who, force) : handling.girth + 3 * u * force;
    world.shake(0.12 + 0.75 * force);
    who.jolt(-7 * force * root);
    // Une couronne de sable part au ras du sol, une autre monte droit.
    const n = Math.round(16 + 62 * force);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const [sx, cz] = [Math.sin(a), Math.cos(a)];
      const r = handling.girth * (0.8 + Math.random() * 0.3);
      const v = (radius - r) * (1.5 + Math.random() * 0.5);
      this.p.set(at.x + sx * r, 0, at.z + cz * r);
      this.p.y = heightAt(this.p.x, this.p.z) + 0.4;
      world.puff(this.p, [sx * v, 1.5 + 2 * force, cz * v], (0.7 + 0.9 * force) * root, 1.1 + 0.8 * force, i % 3 ? '#a87b4c' : '#c79a66');
      if (i % 2) world.puff(this.p, [sx * 3, (6 + 12 * force) * root * (0.6 + 0.5 * Math.random()), cz * 3], (0.5 + 0.6 * force) * root, 1.4);
    }
    // Des griffures en étoile restent dans le sable.
    if (force > 0.5 && !this.remote) for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + who.yaw;
      const r = handling.girth * 0.7 + (radius - handling.girth * 0.7) * 0.5;
      this.p.set(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r);
      world.terrain.furrow(this.p, a, 2.2 * root, (radius - handling.girth * 0.7) * 0.5);
    }
    if (this.remote) return;
    this.crunch(at, radius, who);
    if (force < 0.2) return this.onStomp(at, radius, force);
    // Le métal enfoui remonte d'un coup, profond compris, et file au broyeur.
    let [metal, tossed] = [0, 0];
    const step = 2;
    const cells = Math.ceil(radius / step);
    for (let i = -cells; i <= cells; i++) for (let j = -cells; j <= cells; j++) {
      const d = Math.hypot(i, j) * step;
      if (d > radius) continue;
      const [x, z] = [at.x + i * step, at.z + j * step];
      const found = world.ore.dig(x, z, 3 * force * (1.2 - d / radius), 0.8 * force).metal;
      metal += found;
      if (found < 0.04 || tossed > 22 || Math.random() > 0.3) continue;
      tossed++;
      this.p.set(x, heightAt(x, z), z);
      world.toss(this.p, (0.8 + Math.random() * 0.6) * root);
      world.puff(this.p, [0, 6 * root, 0], 0.4 * root, 0.8);
    }
    if (metal > 0) world.bring(metal * 1.5 * stats.sift);
    for (const t of world.terrain.topples) if (!t.fall && t.size <= stats.ram + (force > 0.5 ? 1 : 0) && Math.hypot(t.obstacle.x - at.x, t.obstacle.z - at.z) < t.obstacle.r + radius * 0.75) world.knock(t);
    for (const s of world.sites.list) {
      if (s.state !== 'free' || s.heart) continue;
      const d = Math.hypot(s.at.x - at.x, s.at.z - at.z);
      const under = d < handling.girth + s.half * 0.4;
      if (d > radius * 0.85 + s.half * 0.5 || s.size > stats.bite + (under && force > 0.5 ? 1 : 0)) continue;
      s.state = 'caught';
      world.take(s);
      world.dust(s.at, 10 + s.size * 5, s.half * 0.7, 5 + s.size * 2);
      if (under) {
        // Pile dessous : aplatie.
        this.flat.push({ site: s, t: 0 });
        this.reap(s, who);
        world.spark(s.at, 50, 10 * Math.sqrt(s.size));
        for (let i = 0; i < 4 + s.size * 3; i++) world.toss(s.at, 0.9 * root);
        continue;
      }
      world.aloft.add(s);
      this.flung.push({ site: s, t: 0, from: s.group.position.clone(), fit: Math.min(1, (plan.intake.w * 0.6) / (s.half * 1.9)), spin: (3 + Math.random() * 3) * (Math.random() < 0.5 ? -1 : 1) });
    }
    this.onStomp(at, radius, force);
  }

  /** Les débris d'un rond de sable, avalés d'un coup. */
  private crunch(at: THREE.Vector3, radius: number, who: Machine) {
    const { world } = this;
    const { u, size } = who.plan;
    for (const s of world.ore.crush(at.x, at.z, radius)) {
      world.spark(s, 8, 6 * Math.sqrt(u));
      world.toss(s, 0.8 * Math.sqrt(u));
      world.bring(size * 1.6);
    }
  }

  private dive(dt: number, who: Machine) {
    const { mound, world, p } = this;
    const { plan, position, yaw } = who;
    const { u } = plan;
    const depth = depthOf(who);
    const deep = THREE.MathUtils.clamp(-who.air / depth, 0, 1);
    mound.visible = deep > 0.25;
    if (!mound.visible) return;
    const stock = plan.stock!;
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const half = Math.max(plan.w * 0.7, plan.handling.girth * 0.8);
    const k = Math.min(1, (deep - 0.25) * 2);
    mound.scale.set(half * 1.25, (0.7 * u + plan.h * 0.16) * k, plan.l * 0.44);
    mound.position.set(position.x, heightAt(position.x, position.z) + Math.sin(who.time * 13) * 0.04 * u, position.z);
    mound.rotation.y = yaw;
    if (deep < 0.6) return;
    // Sous le sable, la foreuse mange tout ce qui dort, profond compris.
    const ahead = plan.l * 0.3 + drillLength(stock) * 0.7;
    const [x, z] = [position.x + sin * ahead, position.z + cos * ahead];
    const lanes = Math.max(2, Math.round(half));
    let metal = 0;
    for (let i = 0; i < lanes; i++) {
      const side = ((i + 0.5) / lanes - 0.5) * half * 2;
      metal += world.ore.dig(x + cos * side, z - sin * side, Math.abs(who.speed) * dt, 1).metal;
    }
    if (metal > 0) world.bring(metal * 1.6 * who.evolution.stats.sift);
    p.set(x, heightAt(x, z), z);
    this.crunch(p, half * 0.8, who);
    if (Math.random() < dt * 40) {
      const side = (Math.random() - 0.5) * half * 2;
      p.set(x + cos * side, heightAt(x, z), z - sin * side);
      world.puff(p, [sin * 2 + (Math.random() - 0.5) * 5, (3 + Math.random() * 6) * Math.sqrt(u), cos * 2 + (Math.random() - 0.5) * 5], 0.7 * u, 1.3);
    }
    if ((this.wave += Math.abs(who.speed) * dt) > 1.4 * u) {
      this.wave = 0;
      world.terrain.furrow(p.set(position.x - sin * plan.l * 0.4, 0, position.z - cos * plan.l * 0.4), yaw, half * 0.9, 1.6 * u);
    }
  }

  /** Rouler sur une épave suffit : la roue l'écrase, la machine ramasse. */
  private crush(who: Machine) {
    const { world, p } = this;
    const { plan, position, yaw, evolution } = who;
    if (who.air > 1 || Math.abs(who.speed) < 0.8) return;
    const { stats } = evolution;
    const stock = plan.stock!;
    const [r, wide] = [giantRadius(stock), giantWidth(stock)];
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    for (const s of world.sites.list) {
      if (s.state !== 'free' || s.heart || s.size > stats.bite + 1) continue;
      const [dx, dz] = [s.at.x - position.x, s.at.z - position.z];
      const [side, ahead] = [dx * cos - dz * sin, dx * sin + dz * cos];
      if (Math.abs(side) > plan.handling.girth + wide * 0.4 + s.half * 0.5 || Math.abs(ahead) > r * 0.4 + s.half * 0.5) continue;
      s.state = 'caught';
      world.take(s);
      this.flat.push({ site: s, t: 0 });
      this.reap(s, who);
      p.copy(s.at).setY(s.at.y + s.tall * 0.3);
      world.spark(p, 60, 11 * Math.sqrt(s.size));
      world.dust(s.at, 16 + s.size * 6, s.half * 0.7, 6 + s.size * 2);
      for (let i = 0; i < 4 + s.size * 3; i++) world.toss(p, 0.9 * Math.sqrt(plan.u));
      // La machine monte dessus et retombe.
      who.jolt(3 + s.size * 1.6);
      world.shake(0.14 + 0.1 * s.size);
    }
  }

  /** Il aspire en cercle : tant qu'il se gonfle, les débris viennent de plus en plus loin. */
  private inhale(dt: number, who: Machine) {
    const { world, p } = this;
    const { plan, position } = who;
    const { u } = plan;
    if (who.puff) {
      who.puff = false;
      world.dust(p.copy(position).setY(heightAt(position.x, position.z)), 18, 1.4 * u, 10 * Math.sqrt(u), '#b89468');
      world.shake(0.04 * u);
    }
    if (!who.inhale) return;
    const reach = (12 + 7 * u) * (0.3 + 0.7 * who.inhale);
    this.crunch(p.copy(position), reach, who);
    for (let n = dt * 70; n > Math.random(); n--) {
      // Des filets de sable courent vers le soufflet.
      const a = Math.random() * Math.PI * 2;
      const d = reach * (0.55 + Math.random() * 0.45);
      p.set(position.x + Math.sin(a) * d, 0, position.z + Math.cos(a) * d);
      p.y = heightAt(p.x, p.z) + 0.3;
      const v = d / 0.75;
      world.puff(p, [-Math.sin(a) * v, 1.5 + u, -Math.cos(a) * v], 0.35 * Math.sqrt(u), 0.75, '#c39a68');
    }
  }

  /** Chaque wagon gratte sa bande. */
  private rake(dt: number, who: Machine) {
    if (who.air) return;
    const { world, p } = this;
    const { stats } = who.evolution;
    const { u } = who.plan;
    this.raked += Math.abs(who.speed) * dt;
    const mark = this.raked > 1.8;
    if (mark) this.raked = 0;
    for (const o of who.wagons) {
      const run = Math.max(0, o.speed) * dt;
      if (run <= 0) continue;
      const [sin, cos] = [Math.sin(o.yaw), Math.cos(o.yaw)];
      const n = Math.max(2, Math.ceil(o.wide / 2));
      let metal = 0;
      for (let i = 0; i < n; i++) {
        const side = ((i + 0.5) / n - 0.5) * o.wide;
        metal += world.ore.dig(o.contact.x + cos * side, o.contact.z - sin * side, run, stats.deep).metal;
      }
      for (const s of world.ore.crush(o.contact.x, o.contact.z, o.wide * 0.5)) {
        world.spark(s, 10, 6 * Math.sqrt(u));
        world.toss(s, 0.8 * Math.sqrt(u));
        metal += 0.25;
      }
      if (metal > 0) world.bring(metal * stats.sift);
      if (mark) world.terrain.furrow(p.copy(o.contact), o.yaw, o.wide * 0.48, 1.8);
      if (Math.random() < dt * (6 + 12 * Math.min(1, Math.abs(o.speed) / 5))) {
        const side = (Math.random() - 0.5) * o.wide;
        world.puff(p.set(o.contact.x + cos * side, o.contact.y + 0.2, o.contact.z - sin * side), [-sin * 1.5, 1.5 + Math.random(), -cos * 1.5], 0.4 * Math.sqrt(u), 1);
      }
    }
  }
}
