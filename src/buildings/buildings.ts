import * as THREE from 'three';
import { spawnOf, type Fighter } from '../arena';
import { hidden } from '../combat/body';
import type { Combat } from '../combat/combat';
import { NOBODY } from '../combat/events';
import { WIND } from '../materials';
import { seeded } from '../random';
import type { Part, Stage } from '../stage';
import { openGround } from '../roads';
import { heightAt, PLAY_RADIUS, type Obstacle } from '../terrain';
import { Building, SHARE, STEPS, type Crack } from './building';
import { Bones } from './fall';
import { Mark } from './marks';
import { Mason } from './mason';
import { stuff } from './matter';
import { block, Crumbs } from './rubble';
import { CAST, stock } from './stock';

declare module '../arena' {
  interface Happenings {
    /** `by` ronge le bâtiment `b` : travail fait depuis le dernier message, en secondes d'une machine de la bonne taille. (x, z) : où, dans le repère du bâtiment. */
    chip: { by: number; b: number; amount: number; x: number; z: number };
    /** Une étape de la démolition commence ; dit par l'hôte. */
    crack: Crack;
  }
}

/** Ferraille par seconde de travail, selon la taille du bâtiment : un peu mieux que gratter le sable tranquille. */
export const PAY = [0, 5.6, 4.6, 8.6];
/** Part gagnée en rongeant ; le reste tombe en blocs que n'importe qui peut prendre. */
const TRICKLE = 0.42;
/** Blocs lâchés à ces étapes : nombre, et part de ce qui tombe. */
const SPOILS: Record<number, [number, number]> = { 2: [1, 0.1], 4: [1, 0.2], 6: [1, 0.24], 8: [3, 0.46] };
/** Points de coque d'un obus qui valent une seconde de travail. */
const HARD = [0, 9, 14, 17];
/** Coque d'une machine de la taille du bâtiment : ce qui tombe d'un grand écrase un petit. */
const WEIGHT = [0, 100, 210, 400];
/** Rongé, il ne tient plus tout seul bien longtemps : part du travail par seconde. */
const CREEP = 0.012;
const NEWS = 0.4;

interface Order {
  b: Building;
  to: THREE.Vector3;
  wait: number;
  /** Un robot redit son ordre à chaque pas ; sans nouvelles, il est parti faire autre chose. */
  until: number;
}

/** Les immeubles, usines, silos et ponts morts : on les ronge, ils se défendent en tombant. */
export class Buildings implements Part {
  readonly group = new THREE.Group();
  /** Ce qui est encore debout, ou en train de tomber, ou par terre. */
  readonly list: Building[] = [];
  /** Ce bâtiment vient de lâcher une bouffée de poussière qui se voit de loin. */
  onDust: (building: Building) => void = () => {};
  /** Plus personne n'y travaille. */
  onQuiet: (building: Building) => void = () => {};
  /** Ferraille arrachée en rongeant ; seulement pour une machine simulée ici. */
  onGain: (f: Fighter, scrap: number) => void = (f, scrap) => f.evolution.gain(scrap);
  /** Des morceaux viennent de tomber : quelle part de sa vie perd quelqu'un qui se tient là. */
  onRain: (share: (p: THREE.Vector3) => number, by: number) => void = () => {};
  /** Cette machine n'évite plus les mêmes choses : main refait sa liste. */
  onQuarry: (f: Fighter) => void = () => {};
  /** Un morceau touche le sol, chez moi : pour le bruit. */
  onLand: (at: THREE.Vector3, big: number) => void = () => {};
  private marks: Mark[] = [];
  private crumbs: Crumbs;
  /** À qui on s'attaque : ce bâtiment-là ne se contourne plus. */
  private quarry = new Map<number, Building>();
  private orders = new Map<number, Order>();
  private debts = new Map<string, { by: number; b: Building; amount: number; x: number; z: number }>();
  private news = 0;
  private rams = new Map<number, number>();
  /** Derniers à avoir rongé chaque bâtiment, et quand. */
  private last = new Map<Building, Map<number, number>>();
  private falling: { site: ReturnType<typeof block>; at: number; from: THREE.Vector3; flight: number }[] = [];
  /** Blocs de cette partie : leur géométrie est à eux seuls. */
  private blocks: THREE.Object3D[] = [];
  private frame = 0;
  private fed = new Map<number, number>();
  private blast: Combat['onBlast'];
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(private stage: Stage, private combat: Combat) {
    const { arena } = stage;
    const mason = new Mason(seeded(17));
    mason.piece('sol', () => {
      mason.box(1, 0.5, 0.8, stuff('gravats', '#9a8f7c', 0.6), [0, 0, 0], [0.2, 0, 0.1]);
      mason.box(0.6, 0.45, 0.7, stuff('gravats', '#877c6b', 0.6), [0.35, 0.1, 0.1], [0.5, 0.7, 0.3]);
    });
    this.crumbs = new Crumbs(mason.build().geo);
    this.group.add(this.crumbs.mesh);
    stage.scene.add(this.group);
    arena.on('chip', ({ by, b, amount, x, z }) => {
      const building = this.list[b];
      if (!building || building.down) return;
      building.worn += amount;
      building.idle = 0;
      building.left = Math.max(0, 1 - building.worn / building.tough);
      building.bite = { x, z };
      const who = this.last.get(building) ?? new Map<number, number>();
      who.set(by, this.stage.time);
      this.last.set(building, who);
    });
    arena.on('crack', (d) => this.play(d));
    arena.remember('batiments', {
      world: {
        save: () => this.list.filter((b) => b.worn > 0).map((b) => ({ i: b.index, worn: Math.round(b.worn * 10) / 10, steps: b.steps })),
        load: (data: { i: number; worn: number; steps: Crack[] }[]) => {
          for (const { i, worn, steps } of data ?? []) {
            const b = this.list[i];
            if (!b) continue;
            for (const s of steps ?? []) this.play(s);
            b.worn = Math.max(b.worn, Number(worn) || 0);
            b.left = Math.max(0, 1 - b.worn / b.tough);
          }
        },
      },
    });
    // Les obus et les ondes abîment aussi les murs.
    this.blast = combat.onBlast;
    combat.onBlast = (at, radius, amount, by) => {
      this.blast(at, radius, amount, by);
      this.strike(at, radius, amount, by);
    };
    combat.cover = this;
  }

  /** Dresse les bâtiments d'une nouvelle partie. À appeler avant de placer les géants, qui les éviteront. */
  raise(seed: number) {
    const { obstacles } = this.stage.terrain;
    for (const b of this.list) {
      b.free();
      for (const c of b.circles) if (obstacles.includes(c)) obstacles.splice(obstacles.indexOf(c), 1);
    }
    for (const m of this.marks) m.free();
    this.marks = [];
    this.list.length = 0;
    for (const m of [this.quarry, this.orders, this.debts, this.rams, this.last, this.fed, this.scares]) m.clear();
    this.falling = [];
    for (const g of this.blocks) g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.blocks = [];
    this.crumbs.clear();
    const rng = seeded(seed);
    const models = stock();
    const wanted = Math.min(CAST.length, Math.round(17 * Math.min(1, PLAY_RADIUS / 900) ** 1.05));
    // Des solitaires, des paires, un ou deux petits groupes : jamais une ville.
    const packs = [1, 2, 1, 3, 1, 2, 1, 4, 1, 2, 1, 1, 1, 1, 1, 1, 1];
    const windward = WIND.clone().negate();
    const flat = (x: number, z: number, r: number) => {
      let [lo, hi] = [Infinity, -Infinity];
      for (let i = 0; i < 9; i++) {
        const [a, d] = [i * 0.785, i < 8 ? r : 0];
        const h = heightAt(x + Math.sin(a) * d, z + Math.cos(a) * d);
        [lo, hi] = [Math.min(lo, h), Math.max(hi, h)];
      }
      return hi - lo;
    };
    let next = 0;
    const anchors: { x: number; z: number }[] = [];
    for (const pack of packs) {
      if (next >= wanted) break;
      let anchor = null as { x: number; z: number } | null;
      for (let k = 0; k < pack && next < wanted; k++) {
        const model = models[next];
        model.hollow.sweep();
        const reach = Math.max(...model.feet.map((f) => Math.hypot(Math.abs(f.x) + f.hx, Math.abs(f.z) + f.hz)));
        let best = null as { x: number; z: number; score: number } | null;
        for (let n = 0; n < 260; n++) {
          const a = rng() * 6.283;
          const d = anchor ? 44 + rng() * 26 : 120 + Math.sqrt(rng()) * (PLAY_RADIUS - 190);
          const [x, z]: [number, number] = [(anchor?.x ?? 0) + Math.sin(a) * d, (anchor?.z ?? 0) + Math.cos(a) * d];
          const far = Math.hypot(x, z);
          if (far > PLAY_RADIUS - reach - 30 || far < 60 + reach) continue;
          // Personne ne naît dans un mur, ni juste derrière.
          if ([2, 3, 4, 5, 6].some((count) => Array.from({ length: count }, (_, i) => spawnOf(i, count)).some((s) => Math.hypot(s.x - x, s.z - z) < reach + 34))) continue;
          if (obstacles.some((o) => o.r > 0 && Math.hypot(o.x - x, o.z - z) < o.r + reach + 20)) continue;
          if (!anchor && anchors.some((o) => Math.hypot(o.x - x, o.z - z) < PLAY_RADIUS * 0.27)) continue;
          if (!openGround(x, z, reach + 4)) continue;
          const slope = flat(x, z, reach * 0.8);
          if (!best || slope < best.score) best = { x, z, score: slope };
          if (n > 60 && best.score < 2.2) break;
        }
        if (!best) continue;
        const b = new Building(this.list.length, model, best.x, best.z, rng() * 6.283, this.group, windward);
        this.list.push(b);
        obstacles.push(...b.circles);
        if (!anchor) anchors.push((anchor = best));
        next++;
      }
      if (!anchor) next++;
    }
  }

  begin() {}

  /** Un grain de béton articulé, dessiné sous le sable pendant les premières images : la carte graphique prépare ce qu'il faut, et le premier coup de dents ne fait pas d'à-coup. */
  private warm: THREE.SkinnedMesh | null = null;
  private warming = 0;
  private heat() {
    const model = stock()[0];
    const geo = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(model.geo.attributes)) geo.setAttribute(name, a);
    geo.setIndex([0, 1, 2]);
    this.warm = new THREE.SkinnedMesh(geo, model.material);
    this.warm.bindMode = 'detached';
    const bones = new Bones(model.bits.length);
    bones.computeBoneTexture();
    this.warm.bind(bones, new THREE.Matrix4());
    this.warm.frustumCulled = false;
    this.warm.castShadow = this.warm.receiveShadow = true;
    this.warm.position.y = -60;
    this.group.add(this.warm);
  }

  // --- Ce que les autres modules demandent

  /** Vitesse à laquelle cette machine le ronge, 0 si elle n'y arrive pas. */
  bite(f: Fighter, b: Building) {
    const { evolution } = f;
    const over = evolution.stats.ram - b.size;
    if (over < -1 || b.down) return 0;
    const tools = (['tunnelier', 'machoire', 'boule', 'marteau'] as const).some((id) => evolution.pieces.has(id)) || f.machine.shapes.has('foreuse') || f.machine.shapes.has('machoires');
    return [0.4, 1, 1.6, 2.2, 2.6][Math.min(4, over + 1)] * (tools ? 1.4 : 1);
  }

  /** Va le ronger, et insiste ; `null` : laisse tomber. Pour un clic ou pour un robot. */
  attack(f: Fighter, b: Building | null) {
    if (!b || !this.bite(f, b)) {
      this.orders.delete(f.id);
      return false;
    }
    // Redire le même ordre ne change rien : un robot peut le répéter à chaque pas.
    if (this.orders.get(f.id)?.b === b) return true;
    f.machine.destination = null;
    this.orders.set(f.id, { b, to: new THREE.Vector3(), wait: 0, until: Infinity });
    this.chase(f, b);
    return true;
  }
  /** Pour un robot, à chaque pas : il pousse contre le mur, et il recule quand ça va tomber, avec un temps de réaction. */
  work(f: Fighter, b: Building) {
    const { machine: m } = f;
    const soon = this.threat(m.position.x, m.position.z, m.plan.handling.girth * 0.5);
    const back = this.scares.get(f.id);
    if (soon !== null && !back) {
      const { time } = this.stage;
      // Certains voient venir, d'autres un peu tard : c'est tiré au sort, comme pour un joueur distrait.
      this.scares.set(f.id, { at: time + 0.35 + Math.random() * 1.1, until: time + soon + 0.4 });
    }
    if (back && this.stage.time > back.at) {
      this.orders.delete(f.id);
      m.facing = null;
      m.destination = null;
      m.manual = { go: -1, turn: 0 };
      return;
    }
    if (!this.attack(f, b)) return;
    const order = this.orders.get(f.id)!;
    order.until = this.stage.time + 0.3;
    m.facing = null;
    m.destination = order.to;
  }
  private scares = new Map<number, { at: number; until: number }>();
  /** Ce qu'elle est en train de ronger ou d'aller ronger. */
  target(f: Fighter) {
    return this.orders.get(f.id)?.b ?? this.quarry.get(f.id) ?? null;
  }
  /** Jusqu'où elle dépasse, au-dessus du pied du bâtiment. */
  private reach(f: Fighter, b: Building) {
    return f.machine.body.position.y + f.machine.plan.h * 0.5 - b.at.y;
  }
  private chase(f: Fighter, b: Building | null) {
    if ((this.quarry.get(f.id) ?? null) === b) return;
    if (b) this.quarry.set(f.id, b);
    else this.quarry.delete(f.id);
    this.onQuarry(f);
  }
  /** Cet obstacle-là ne se contourne plus : c'est le repas. */
  ignores(f: Fighter, o: Obstacle) {
    return this.quarry.get(f.id)?.circles.includes(o) ?? false;
  }

  /** Un tour de broyeur contre un mur. Une fois par image suffit ; plus, ça ne compte pas. Renvoie faux si elle ne touche rien. */
  gnaw(f: Fighter, b: Building, dt: number, at?: { x: number; z: number }) {
    const rate = this.bite(f, b);
    const { machine: m } = f;
    if (!rate || !f.alive || m.busy || m.air > 0.5 || !this.combat.running()) return false;
    const spot = at ?? b.nearest(...b.toLocal(m.position.x, m.position.z), this.reach(f, b));
    if (!at && 'd' in spot && (spot as { d: number }).d > m.plan.l * 0.5 + 3) return false;
    if (this.fed.get(f.id) === this.frame) return true;
    this.fed.set(f.id, this.frame);
    this.chip(f.id, b, rate * (m.buried ? 1.5 : 1) * dt, spot);
    // Mordre dans du béton occupe toute la machine : elle colle au mur.
    m.limp = Math.min(m.limp, 0.55);
    if (m.speed > 1.6) m.speed += (1.6 - m.speed) * Math.min(1, dt * 6);
    this.onGain(f, Math.min(rate * dt, Math.max(0, b.tough - b.worn)) * PAY[b.size] * TRICKLE);
    return true;
  }

  /** Un choc : obus, onde, coup de bélier. `amount` en points de coque. */
  strike(at: THREE.Vector3, radius: number, amount: number, by: number) {
    for (const b of this.list) {
      if (b.down) continue;
      const [x, z] = b.toLocal(at.x, at.z);
      const near = b.nearest(x, z, 99);
      if (near.d > radius) continue;
      this.chip(by, b, (amount / HARD[b.size]) * (1 - 0.5 * (near.d / radius)), near);
      this.crumbs.throw(this.p.set(...this.spot(b, near.x, near.z, 3)), 10, 3, 8, 0.9);
    }
  }

  private spot(b: Building, x: number, z: number, high: number): [number, number, number] {
    const [wx, wz] = b.toWorld(x, z);
    return [wx, Math.max(heightAt(wx, wz), b.at.y) + high, wz];
  }

  private chip(by: number, b: Building, amount: number, { x, z }: { x: number; z: number }) {
    const key = `${by}:${b.index}`;
    const debt = this.debts.get(key);
    if (debt) Object.assign(debt, { amount: debt.amount + amount, x, z });
    else this.debts.set(key, { by, b, amount, x, z });
  }

  /** Distance à laquelle ce rayon tape un mur debout, ou `far`. Sert d'abri contre tous les tirs. */
  ray(ray: THREE.Ray, far: number): number {
    let best = far;
    const { origin: o, direction: d } = ray;
    for (const b of this.list) {
      // D'abord grossièrement : passe-t-il seulement près de lui ?
      const [ax, az] = [b.at.x - o.x, b.at.z - o.z];
      const flat = Math.hypot(d.x, d.z) || 1e-6;
      const along = Math.min(best * flat, Math.max(0, (ax * d.x + az * d.z) / flat));
      if (Math.hypot(ax - (d.x / flat) * along, az - (d.z / flat) * along) > b.r) continue;
      const [x, z] = b.toLocal(o.x, o.z);
      const [ex, ez] = b.toLocal(o.x + d.x, o.z + d.z);
      const [dx, dz] = [ex - x, ez - z];
      const y = o.y - b.at.y;
      for (const c of b.cells) {
        if (c.gone) continue;
        let [t0, t1] = [0, best];
        for (const [p, v, lo, hi] of [[x, dx, c.x - c.hx, c.x + c.hx], [y, d.y, c.from || -5, c.top], [z, dz, c.z - c.hz, c.z + c.hz]]) {
          if (Math.abs(v) < 1e-7) {
            if (p < lo || p > hi) t1 = -1;
            continue;
          }
          const [a, e] = [(lo - p) / v, (hi - p) / v];
          t0 = Math.max(t0, Math.min(a, e));
          t1 = Math.min(t1, Math.max(a, e));
        }
        if (t0 <= t1 && t0 < best) best = t0;
      }
    }
    return best;
  }
  /** Un mur entre ces deux points ? */
  between(a: THREE.Vector3, b: THREE.Vector3) {
    const way = this.sight.direction.subVectors(b, a);
    const far = way.length();
    if (far < 1) return false;
    way.divideScalar(far);
    this.sight.origin.copy(a);
    return this.ray(this.sight, far) < far - 0.5;
  }
  private sight = new THREE.Ray();

  /** Le bâtiment sous ce rayon, pour le montrer du doigt. */
  under(ray: THREE.Ray): Building | null {
    let best: Building | null = null;
    let least = 1500;
    for (const b of this.list) {
      if (b.down) continue;
      this.p.copy(b.at).setY(b.at.y + b.model.tall * 0.45);
      const d = this.p.distanceTo(ray.origin);
      if (d < least && ray.distanceToPoint(this.p) < Math.max(b.r * 0.62, b.model.tall * 0.42) && ray.direction.dot(this.q.subVectors(this.p, ray.origin)) > 0) [best, least] = [b, d];
    }
    return best;
  }

  /** Dans combien de secondes ça tombe sur cet endroit ; `null` : rien d'annoncé. Pour les robots. */
  threat(x: number, z: number, girth = 0): number | null {
    let soon: number | null = null;
    for (const b of this.list) for (const d of b.dangers) {
      const { force, at } = b.peril(d, x, z, girth);
      const left = at - this.stage.time;
      if (force && left > -0.2 && (soon === null || left < soon)) soon = left;
    }
    return soon;
  }

  // --- La vie du bâtiment

  private play(d: Crack) {
    const b = this.list[d.b];
    // Une étape déjà jouée, ou un message en double : rien à refaire.
    if (!b || d.step !== b.step + 1) return;
    const { stage } = this;
    const marks = b.dangers.length;
    b.advance(d);
    const age = stage.time - d.at;
    for (const danger of b.dangers.slice(marks)) if (age < 6) {
      const mark = new Mark(b, danger);
      this.marks.push(mark);
      this.group.add(mark.group);
    } else danger.judged.add(-9);
    this.spoil(b, d, age);
    if (d.step < 8 || age > 9) b.idle = Math.min(b.idle, age);
    if (d.step === STEPS) b.left = 0;
    if (d.step === STEPS) for (const f of stage.arena.fighters) if (this.quarry.get(f.id) === b) {
      this.orders.delete(f.id);
      if (f.local && f.machine.destination) f.machine.destination = null;
    }
    if (age > 4) return;
    // Un craquement, et la poussière qui saute de toute la façade.
    const [sx, sy, sz] = this.spot(b, d.x, d.z, 2);
    stage.shake(d.step === STEPS ? 0.5 : 0.22, this.p.set(sx, sy, sz));
    for (let i = 0; i < 10 + d.step * 2; i++) {
      const [x, y, z] = this.spot(b, d.x + (Math.random() - 0.5) * 9, d.z + (Math.random() - 0.5) * 9, Math.random() * b.model.tall * 0.8);
      stage.particles.emit(this.p.set(x, y, z), [(Math.random() - 0.5) * 3 + WIND.x * 2, -1 - Math.random() * 3, (Math.random() - 0.5) * 3 + WIND.y * 2], { color: DUST, size: 1.1, grow: 4, opacity: 0.5, life: 2.2 });
    }
    const { me } = stage.arena;
    const danger = b.dangers[marks];
    if (!danger || !me.alive || stage.choosing) return;
    const { x, z } = me.machine.position;
    if (b.peril(danger, x, z, me.machine.plan.handling.girth * 0.5).force) stage.hud.note(d.step === STEPS ? 'Tout s’écroule ! Dégage' : 'Un étage lâche au-dessus de toi. Recule !', d.step === STEPS ? b.last : b.warn, '#ff6a4a');
  }

  /** La ferraille qui tombe avec les murs : des blocs à prendre au grappin. */
  private spoil(b: Building, d: Crack, age: number) {
    const spoils = SPOILS[d.step];
    if (!spoils) return;
    const [count, share] = spoils;
    const { arena, time } = this.stage;
    const rng = seeded(b.index * 311 + d.step * 17 + 3);
    const whole = b.tough * PAY[b.size] * (1 - TRICKLE) * share;
    const size = Math.max(1, b.size - 1) as 1 | 2;
    const [ox, oz] = [b.side.x, b.side.z];
    for (let i = 0; i < count; i++) {
      const key = `gravats:${b.index}:${d.step}:${i}`;
      if (arena.owner(`site:${key}`) !== undefined) continue;
      const danger = b.dangers[b.dangers.length - 1];
      const slide = (rng() - 0.5) * 9 + (i - (count - 1) / 2) * 7;
      const out = d.step === STEPS ? (danger.far ? danger.long * (0.25 + 0.25 * i) : 1 + rng() * 5) : 5 + rng() * 3;
      const [bx, bz] = d.step === STEPS ? [danger.far ? danger.x : b.model.feet[0].x, danger.far ? danger.z : b.model.feet[0].z] : [d.x, d.z];
      const [x, z] = b.toWorld(bx + ox * out + (danger?.far && d.step === STEPS ? 0 : oz * slide), bz + oz * out + (danger?.far && d.step === STEPS ? 0 : ox * slide));
      const site = block(key, size, b.model.family, Math.max(2, Math.round(whole / count)), x, z, rng() * 6.283);
      const at = d.at + (d.step === STEPS ? b.last + 3.4 + i * 0.3 : d.step === 2 ? 1.1 : b.warn + 1.4);
      this.blocks.push(site.group);
      // Le bon bloc suit le même effondrement que la façade, jusqu'à sa place dans le tas.
      const [sx, sz] = b.toWorld(bx, bz);
      const from = site.at.clone().lerp(this.p.set(sx, site.at.y, sz), 0.42);
      const high = d.step === STEPS ? Math.min(14, b.model.tall * 0.45) : 5;
      from.y = heightAt(from.x, from.z) + high;
      this.falling.push({ site, at, from, flight: Math.min(at - d.at, Math.sqrt(2 * high / 9.8)) });
      if (age > 8) this.falling[this.falling.length - 1].at = time;
    }
  }
  /** Les blocs arrivent au sol : à partir de là, le premier câble les a. */
  private shed() {
    const { stage } = this;
    const now = stage.time;
    this.falling = this.falling.filter(({ site, at, from, flight }) => {
      const left = at - now;
      if (stage.arena.owner(`site:${site.key}`) !== undefined) {
        site.group.removeFromParent();
        return false;
      }
      if (left > 0) {
        if (left > flight) return true;
        if (!site.group.parent) stage.sites.group.add(site.group);
        const t = 1 - left / flight;
        const y = heightAt(site.at.x, site.at.z) - site.half * 0.08 - site.buried;
        site.group.position.lerpVectors(from, site.at, t);
        site.group.position.y = THREE.MathUtils.lerp(from.y, y, t * t);
        site.group.rotation.x = (1 - t) * 1.8;
        site.group.rotation.z = Math.sin(site.yaw) * (1 - t);
        return true;
      }
      site.at.y = heightAt(site.at.x, site.at.z);
      site.group.position.copy(site.at).setY(site.at.y - site.half * 0.08 - site.buried);
      site.group.rotation.set(0, site.yaw, 0);
      stage.sites.group.add(site.group);
      stage.sites.list.push(site);
      if (left > -1) stage.dust(site.at, 8, site.half * 0.6, 5, DUST);
      return false;
    });
  }

  update(dt: number) {
    const { stage } = this;
    const { arena, time } = stage;
    this.frame++;
    if (!this.warm) this.heat();
    else if (++this.warming === 90) this.warm.visible = false;
    for (const b of this.list) {
      const was = b.busy;
      b.idle += dt;
      if (was && !b.busy) this.onQuiet(b);
      b.update(time, this.land);
      if (b.busy && !b.down) this.plume(dt, b);
      this.judge(b, time);
      if (b.step === STEPS && !b.calm) this.billow(dt, b, time);
      if (arena.host) this.decide(b, dt, time);
    }
    this.shed();
    this.marks = this.marks.filter((m) => {
      if (m.update(time)) return true;
      m.free();
      return false;
    });
    for (const f of arena.fighters) if (f.local && f.alive) this.drive(f, dt);
    this.crumbs.update(dt);
    if ((this.news += dt) < NEWS) return;
    this.news = 0;
    const cut = (n: number) => Math.round(n * 100) / 100;
    for (const { by, b, amount, x, z } of this.debts.values()) arena.tell('chip', { by, b: b.index, amount: cut(amount), x: cut(x), z: cut(z) });
    this.debts.clear();
  }

  /** L'hôte seul dit quand ça lâche. Une étape à la fois, avec le temps de la voir. */
  private decide(b: Building, dt: number, time: number) {
    if (b.down || !b.worn) return;
    // Trop rongé, il finit par tomber sans aide.
    if (b.step === STEPS - 1) {
      b.worn += b.tough * CREEP * dt;
      b.left = Math.max(0, 1 - b.worn / b.tough);
    }
    if (b.worn < b.tough * SHARE[b.step]) return;
    const before = b.steps[b.step - 1];
    if (before && time < before.at + (before.step === 4 || before.step === 6 ? b.warn + 1.6 : before.step === 7 ? 2.6 : 1.3)) return;
    const who = [...(this.last.get(b) ?? [])].filter(([id, at]) => id >= 0 && time - at < 12).sort((p, q) => q[1] - p[1]).map(([id]) => id);
    this.stage.arena.tell('crack', { b: b.index, step: b.step + 1, x: b.bite.x, z: b.bite.z, by: who[0] ?? NOBODY, with: who[1] ?? NOBODY, at: Math.round(time * 100) / 100 });
  }

  /** Ce qui tombe tombe sur tout le monde ; chacun regarde s'il est dessous. */
  private judge(b: Building, time: number) {
    for (const d of b.dangers) {
      if (d.judged.has(-9)) continue;
      if (time > Math.max(...d.hit) + 0.5) d.judged.add(-9);
      if (time > Math.max(...d.hit) && !d.judged.has(-8)) {
        // L'équipage à découvert prend aussi, et pas seulement chez les autres. Ça vient d'en haut : être perché n'abrite pas.
        d.judged.add(-8);
        this.onRain((p) => Math.min(0.85, d.force * b.peril(d, p.x, p.z).force * 1.2), d.by);
      }
      for (const f of this.stage.arena.fighters) {
        if (!f.local || !f.alive || d.judged.has(f.id)) continue;
        const { machine: m } = f;
        const { force, at } = b.peril(d, m.position.x, m.position.z, m.plan.handling.girth * 0.5);
        if (time < at) continue;
        d.judged.add(f.id);
        if (!force || !this.combat.open(f) || hidden(f) || m.air > 6) continue;
        const by = d.by !== f.id ? d.by : d.with !== f.id ? d.with : NOBODY;
        // Jamais mortel pour une coque intacte : on meurt d'être resté alors qu'on était déjà abîmé.
        this.combat.hurt(f, by, Math.min(WEIGHT[b.size] * d.force * force, f.sturdy * 0.85), [0, m.plan.h * 0.5, 0], 'effondrement');
        const [x, z] = b.toWorld(d.disc ? d.x - d.dx * 6 : d.x, d.disc ? d.z - d.dz * 6 : d.z);
        const [dx, dz] = [m.position.x - x, m.position.z - z];
        const far = Math.hypot(dx, dz) || 1;
        const push = (d.disc ? 7 : 11) * (0.5 + 0.5 * force);
        this.combat.shove(f, by, (dx / far) * push, (dz / far) * push, d.disc ? 4 : 7);
        this.stage.particles.spark(m.body.position, 40, '#ffb35c', 12);
        if (f === this.stage.arena.me) this.stage.shake(d.disc ? 0.5 : 1);
      }
    }
  }

  private land = (at: THREE.Vector3, big: number, late: number) => {
    if (late > 0.5) return;
    const { stage } = this;
    const near = stage.camera.position.distanceTo(at);
    if (near > 420) return;
    this.onLand(at, big);
    at.y += 0.4;
    stage.dust(at, near > 180 ? 2 : Math.min(9, 2 + Math.round(big * 1.1)), 0.5 + big * 0.28, 3 + big * 1.1, DUST);
    this.crumbs.throw(at, Math.min(6, Math.round(big)), big, 3 + big * 0.5, 0.35 + big * 0.12);
    if (big > 2.5) stage.shake(0.12 + big * 0.03, at);
  };

  /** Une colonne pâle au-dessus des dunes : quelqu'un mange ici. */
  private plumes = 0;
  private plume(dt: number, b: Building) {
    const { particles } = this.stage;
    const [x, y, z] = this.spot(b, b.bite.x, b.bite.z, 0);
    const near = Math.hypot(x - this.stage.camera.position.x, z - this.stage.camera.position.z);
    if ((this.plumes += dt * 3) > 1) {
      this.plumes = 0;
      const k = 0.8 + b.size * 0.35;
      particles.emit(this.p.set(x, y + b.model.tall * 0.55, z), [WIND.x * 3.5 + (Math.random() - 0.5), 6.5 * k, WIND.y * 3.5 + (Math.random() - 0.5)], { color: DUST, size: 1.8 * k, grow: 9 * k, opacity: 0.5, life: 7 });
      this.onDust(b);
    }
    if (near > 160) return;
    // Au contact : ça crache de la poussière et des morceaux.
    if (Math.random() < dt * 22) particles.emit(this.p.set(x + (Math.random() - 0.5) * 5, y + Math.random() * 4, z + (Math.random() - 0.5) * 5), [(Math.random() - 0.5) * 6, 1 + Math.random() * 3, (Math.random() - 0.5) * 6], { color: DUST, size: 0.8, grow: 3.4, opacity: 0.5, life: 1.6 });
    if (Math.random() < dt * 9) {
      const [ox, oz] = b.toWorld(b.side.x, b.side.z);
      this.crumbs.throw(this.p.set(x, y + 1 + Math.random() * 4, z), 2, 4, 5, 0.6, [ox - b.at.x, oz - b.at.z]);
    }
    if (Math.random() < dt * 6) particles.spark(this.p.set(x, y + 1 + Math.random() * 2, z), 8, '#ffb35c', 7);
    // Tout là-haut, ça s'effrite : on voit que ça travaille.
    if (Math.random() < dt * (1 + b.step * 1.6)) {
      const [hx, hy, hz] = this.spot(b, b.bite.x + (Math.random() - 0.5) * 8, b.bite.z + (Math.random() - 0.5) * 8, b.model.tall * (0.4 + Math.random() * 0.5));
      particles.emit(this.p.set(hx, hy, hz), [WIND.x, -3, WIND.y], { color: DUST, size: 0.4, grow: 2, opacity: 0.5, gravity: 6, life: 1.6 });
    }
  }

  /** Le nuage qui roule au ras du sol quand tout descend. */
  private billow(dt: number, b: Building, time: number) {
    const start = b.steps[STEPS - 1].at + b.last;
    const age = time - start;
    if (age < 0.2 || age > 4.6) {
      // Avant : ça coule de partout.
      if (age < 0.2 && Math.random() < dt * 40) {
        const f = b.model.feet[0];
        const [x, y, z] = this.spot(b, f.x + (Math.random() - 0.5) * 2 * f.hx, f.z + (Math.random() - 0.5) * 2 * f.hz, Math.random() * b.model.tall);
        this.stage.particles.emit(this.p.set(x, y, z), [0, -2, 0], { color: DUST, size: 0.7, grow: 2.6, opacity: 0.55, gravity: 5, life: 1.5 });
      }
      return;
    }
    const d = b.dangers[b.dangers.length - 1];
    const k = 0.7 + b.size * 0.3;
    this.rolled += dt * 30;
    while (this.rolled > 1) {
      this.rolled--;
      const s = Math.random();
      const side = Math.random() < 0.5 ? -1 : 1;
      const [lx, lz] = [d.x + d.dx * d.long * s + d.dz * d.wide * side * Math.random(), d.z + d.dz * d.long * s - d.dx * d.wide * side * Math.random()];
      const [x, z] = b.toWorld(lx, lz);
      const [vx, vz] = b.toWorld(d.dz * side + d.dx * (s - 0.3), -d.dx * side + d.dz * (s - 0.3));
      const speed = (9 + Math.random() * 9) * k;
      this.stage.particles.emit(this.p.set(x, heightAt(x, z) + 1 + Math.random() * 3 * k, z), [(vx - b.at.x) * speed + WIND.x * 2, 1 + Math.random() * 5 * k, (vz - b.at.z) * speed + WIND.y * 2], { color: Math.random() < 0.3 ? '#8f7d66' : DUST, size: 2 * k, grow: 8.5 * k, opacity: 0.5, life: 2.6 + Math.random() * 2.6 });
    }
    if (age < 3 && Math.random() < dt * 12) this.stage.shake(0.35 * b.size * 0.5, b.at);
  }
  private rolled = 0;

  // --- Les machines contre les murs

  private drive(f: Fighter, dt: number) {
    const { machine: m } = f;
    const scare = this.scares.get(f.id);
    if (scare && this.stage.time > scare.until) {
      this.scares.delete(f.id);
      m.manual = null;
    }
    const order = this.orders.get(f.id);
    if (order && this.stage.time > order.until) this.orders.delete(f.id);
    else if (order) {
      // Reprendre le volant ou cliquer ailleurs, c'est changer d'avis.
      if (m.manual || (m.destination && m.destination !== order.to) || order.b.down) this.orders.delete(f.id);
      else if ((order.wait -= dt) < 0 || !m.destination) {
        order.wait = 0.4;
        const [x, z] = order.b.toLocal(m.position.x, m.position.z);
        // Ce qui passe au-dessus d'elle ne l'arrête pas : elle va vers un mur à sa hauteur, tant qu'il y en a un.
        let near = order.b.nearest(x, z, this.reach(f, order.b));
        if (near.d === Infinity) near = order.b.nearest(x, z, 99);
        const d = near.d || 1;
        // Un peu derrière le mur : elle pousse au lieu de s'arrêter devant.
        const [wx, wz] = order.b.toWorld(near.x + ((near.x - x) / d) * (m.plan.l * 0.5 + 6), near.z + ((near.z - z) / d) * (m.plan.l * 0.5 + 6));
        order.to.set(wx, 0, wz);
        m.destination = order.to;
      }
    }
    let touched: Building | null = null;
    for (const b of this.list) {
      if (b.cells.every((c) => c.gone)) continue;
      const far = Math.hypot(b.at.x - m.position.x, b.at.z - m.position.z);
      if (far > b.r + m.plan.l + 6) continue;
      if (this.touch(f, b, dt)) touched = b;
    }
    const now = this.quarry.get(f.id);
    if (touched) this.chase(f, touched);
    else if (now && this.orders.get(f.id)?.b !== now && (now.down || now.circles.every((c) => c.r < 0 || Math.hypot(c.x - m.position.x, c.z - m.position.z) > c.r + m.plan.handling.girth + 1))) this.chase(f, null);
  }

  /** Repousse la machine hors des murs encore debout, et ronge si elle insiste. Renvoie vrai si elle ronge. */
  private touch(f: Fighter, b: Building, dt: number): boolean {
    const { machine: m } = f;
    const { plan, position } = m;
    const ground = heightAt(position.x, position.z);
    if (m.buried) {
      // Par-dessous : personne ne la voit, et les fondations n'aiment pas ça.
      if (!m.shapes.has('foreuse') || b.gap(position.x, position.z, 99) > 1) return false;
      const [x, z] = b.toLocal(position.x, position.z);
      return this.gnaw(f, b, dt, { x, z });
    }
    const top = this.reach(f, b);
    const low = Math.max(0, m.air) + ground - b.at.y;
    const r = plan.w * 0.5;
    const nose = Math.max(0, plan.l * 0.5 - r * 0.85);
    let [px, pz] = [0, 0];
    let front: { x: number; z: number; d: number } | null = null;
    for (const s of nose > 1 ? [nose, 0, -nose] : [0]) {
      const [wx, wz] = [position.x + Math.sin(m.yaw) * s + px, position.z + Math.cos(m.yaw) * s + pz];
      const [x, z] = b.toLocal(wx, wz);
      let best = { d: Infinity, x: 0, z: 0 };
      for (const c of b.cells) {
        if (c.gone || c.from > top || c.top < low + 0.5) continue;
        const [cx, cz] = [Math.min(c.x + c.hx, Math.max(c.x - c.hx, x)), Math.min(c.z + c.hz, Math.max(c.z - c.hz, z))];
        const d = Math.hypot(x - cx, z - cz);
        if (d < best.d) best = { d, x: cx, z: cz };
      }
      if (s === nose || nose <= 1) front = best;
      if (best.d >= r) continue;
      let [dx, dz] = [x - best.x, z - best.z];
      // Déjà dedans : dehors, par le côté rongé.
      if (best.d < 0.05) [dx, dz] = b.steps.length ? [b.side.x, b.side.z] : [x, z];
      const long = Math.hypot(dx, dz) || 1;
      const push = Math.min(r - best.d, 16 * dt);
      const [ox, oz] = b.toWorld((dx / long) * push, (dz / long) * push);
      px += ox - b.at.x;
      pz += oz - b.at.z;
    }
    position.x += px;
    position.z += pz;
    if (!front || front.d > r + 0.8 || !this.bite(f, b)) return false;
    // Il faut pousser : passer le long d'un mur ne l'abîme pas.
    const [fx, fz] = b.toWorld(front.x, front.z);
    const off = Math.atan2(fx - position.x, fz - position.z) - m.yaw;
    if (Math.cos(off) < 0.5 || !((m.manual?.go ?? 0) > 0 || (m.destination && this.orders.get(f.id)?.b === b))) return false;
    if (m.speed > 4 && (this.rams.get(f.id) ?? -9) < this.stage.time - 2.5) this.ram(f, b, front);
    return this.gnaw(f, b, dt, front);
  }

  /** Arriver lancé compte : un grand coup d'un seul. */
  private ram(f: Fighter, b: Building, at: { x: number; z: number }) {
    const { machine: m } = f;
    this.rams.set(f.id, this.stage.time);
    const work = this.bite(f, b) * (0.5 + m.speed * 0.12) * (f.evolution.pieces.has('etrave') || f.evolution.pieces.has('machoire') ? 1.6 : 1);
    this.chip(f.id, b, work, at);
    this.onGain(f, work * PAY[b.size] * TRICKLE);
    const p = this.p.set(...this.spot(b, at.x, at.z, 1.5));
    this.stage.dust(p, 12, 1.3, 7, DUST);
    this.stage.particles.spark(p, 30, '#ffb35c', 10);
    this.crumbs.throw(p, 14, 4, 7, 0.9);
    this.stage.shake(0.12 + 0.02 * m.speed * m.plan.size, p);
    m.speed *= 0.25;
    m.jolt(-2);
  }
}

/** Poussière de béton : plus pâle que le sable, donc on sait de loin ce que c'est. */
const DUST = '#a4937a';
