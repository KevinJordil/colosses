import { FIST } from './fists';
import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Machine } from '../machine';
import type { PieceId } from '../pieces';
import { heightAt } from '../terrain';
import { bearing, bulkOf, gapOf, hidden, massOf } from './body';
import { POWER, type Combat } from './combat';
import { drape, groundDisc } from './fx';

/** Une flaque glisse longtemps ; une fumée se dissipe vite. */
const GREASE = 16;
const SMOKE = 6.5;
const POOLS = 20;
/** Vitesse à partir de laquelle un choc compte, en mètres par seconde. */
export const RAM_SPEED = 3.2;

/** Tout ce qui se joue au contact : éperon, feu, acide, boulet, scie, graisse et fumée. */
export class Close {
  readonly group = new THREE.Group();
  private clouds: { x: number; z: number; r: number; left: number }[] = [];
  private pools: { mesh: THREE.Mesh; x: number; z: number; r: number; by: number; left: number }[] = [];
  private rams = new Map<string, number>();
  private timers = new Map<string, number>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private tar = new THREE.MeshStandardMaterial({ color: '#0b0908', roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.93, depthWrite: false });
  private time = 0;

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('smoke', ({ who, x, z, radius }) => {
      this.clouds.push({ x, z, r: radius, left: SMOKE });
      const f = arena.fighter(who);
      if (f) this.cover(f, radius);
    });
    arena.on('grease', ({ by, x, z }) => this.spill(by, x, z));
  }

  begin() {
    this.clouds = [];
    this.rams.clear();
    this.timers.clear();
    for (const p of this.pools) this.dry(p.mesh);
    this.pools = [];
    this.time = 0;
  }

  /** Une fumée passe-t-elle entre ces deux points ? */
  veiled(a: THREE.Vector3, b: THREE.Vector3) {
    return this.clouds.some((c) => {
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const t = THREE.MathUtils.clamp(((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < c.r * 0.9;
    });
  }

  /** Vrai une fois toutes les `seconds`. */
  private due(f: Fighter, what: string, seconds: number, dt: number) {
    const key = f.id + what;
    const left = (this.timers.get(key) ?? 0) - dt;
    this.timers.set(key, left > 0 ? left : seconds);
    return left <= 0;
  }

  /** Force d'un éperon : ce qui pointe devant double le choc. */
  private horn(m: Machine) {
    const { pieces } = m.evolution;
    return (['etrave', 'machoire', 'tunnelier'] as PieceId[]).some((id) => pieces.has(id)) || m.shapes.has('foreuse') || m.shapes.has('machoires') ? 2 : 1;
  }

  update(dt: number) {
    this.time += dt;
    const { combat } = this;
    const { stage } = combat;
    const { fighters } = stage.arena;
    this.clouds = this.clouds.filter((c) => (c.left -= dt) > 0);
    this.pools = this.pools.filter((p) => {
      p.left -= dt;
      if (p.left < 1.5) p.mesh.position.y -= dt * 0.25;
      if (p.left > 0) return true;
      this.dry(p.mesh);
      return false;
    });
    for (const f of fighters) {
      if (!f.alive || f.machine.busy || hidden(f)) continue;
      const { machine } = f;
      const { pieces } = machine.evolution;
      const { u, size } = machine.plan;
      for (const foe of fighters) {
        if (foe === f || !combat.open(foe) || hidden(foe)) continue;
        const gap = gapOf(machine, foe.machine);
        if (gap > 14 + 6 * u) continue;
        const side = Math.abs(bearing(machine, foe.machine.position));
        // Les dégâts se décident chez celui qui frappe ; les flammes se voient partout.
        const bite = (rate: number, cause: string) => f.local && combat.hurt(foe, f.id, POWER[size - 1] * rate * dt, null, cause);
        if (pieces.has('flammes') && gap < 6 + 4 * u && side < 0.8) {
          bite(1.5, 'flammes');
          this.flare(dt, machine, 'flammes', foe.machine);
        }
        if (pieces.has('cracheur') && machine.sprinting && gap < 8 + 4 * u && side > 2.3) bite(3, 'flammes');
        if (pieces.has('acide') && gap < 5 + 3.5 * u && side > 1.7) {
          bite(0.5, 'acide');
          this.spit(dt, machine, foe.machine);
        }
        if (pieces.has('scie') && gap < 3 + u) {
          bite(1.1, 'scie');
          if (Math.random() < dt * 20) stage.particles.spark(this.between(machine, foe.machine), 6, '#ffe2b0', 8 * Math.sqrt(u));
        }
        if (pieces.has('boule') && gap < 3 + 2.6 * u && this.due(f, 'boule', 3.2, dt)) {
          if (f.local) combat.hurt(foe, f.id, POWER[size - 1] * 3.6, null, 'choc');
          stage.particles.spark(this.between(machine, foe.machine), 30, '#ffb35c', 11);
          stage.shake(0.25, machine.position);
        }
        if (f.local) this.ram(f, foe, gap);
      }
      if (f.local) this.escape(dt, f);
      const slick = this.pools.find((p) => p.by !== f.id && Math.hypot(p.x - machine.position.x, p.z - machine.position.z) < p.r + machine.plan.handling.girth * 0.7);
      if (slick && machine.air < 0.5) {
        if (combat.of(f).slick <= 0 && f.local) machine.jolt(-2);
        combat.of(f).slick = 1.4;
      }
    }
  }

  /** À quelle vitesse `a` arrive sur `b`, et la part qui vient d'elle. */
  closing(a: Machine, b: Machine) {
    const [dx, dz] = [b.position.x - a.position.x, b.position.z - a.position.z];
    const d = Math.hypot(dx, dz) || 1;
    const [nx, nz] = [dx / d, dz / d];
    const own = (Math.sin(a.yaw) * nx + Math.cos(a.yaw) * nz) * a.speed;
    return { nx, nz, d, own, speed: own - (Math.sin(b.yaw) * nx + Math.cos(b.yaw) * nz) * b.speed * 0.6 };
  }

  /** Secondes avant qu'un nouveau choc de `f` dans `foe` compte. */
  rest(f: Fighter, foe: Fighter) {
    return Math.max(0, 2.4 - (this.time - (this.rams.get(`${f.id}>${foe.id}`) ?? -9)));
  }

  /** Ce que coûte ce choc à cette vitesse : `blow` pour celui d'en face, `back` pour celui qui fonce. L'annonce à l'écran lit la même chose (foresee.ts). */
  crash(f: Fighter, foe: Fighter, speed: number) {
    const { combat } = this;
    const [a, b] = [f.machine, foe.machine];
    const horn = this.horn(a);
    // En garde et de face, on encaisse le choc bien mieux.
    const guarded = combat.fists.covers(foe, a.position);
    // Dans une machine ouverte, l'avant entre comme dans du beurre.
    const blow = 1.25 * speed * massOf(a) ** 0.85 * horn * a.evolution.stats.bash * (combat.armour.open(foe) > 0 ? 1.25 : 1) * (guarded ? FIST.ram : 1);
    const spikes = b.evolution.pieces.has('herisson') ? 0.8 : 0;
    // Le choc se rend à moitié, sauf derrière un éperon.
    return { horn, blow: blow * combat.soft(b, a.position, a), back: 1.05 * speed * massOf(b) ** 0.85 * (0.45 / horn) + blow * spikes };
  }

  /** Foncer dans quelqu'un : la masse et la vitesse décident, et on en prend aussi. */
  private ram(f: Fighter, foe: Fighter, gap: number) {
    const { combat } = this;
    const [a, b] = [f.machine, foe.machine];
    const touch = Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) - a.plan.handling.girth - b.plan.handling.girth;
    if (Math.min(gap, touch) > 1.6 || a.air > 2 || b.air > 2) return;
    if (this.rest(f, foe) > 0) return;
    const { nx, nz, speed, own } = this.closing(a, b);
    // Celui qui recule ne percute personne : c'est l'autre qui s'en charge.
    if (speed < RAM_SPEED || own < 1.5) return;
    this.rams.set(`${f.id}>${foe.id}`, this.time);
    const { horn, blow, back } = this.crash(f, foe, speed);
    const at = b.body.worldToLocal(this.between(a, b).clone());
    combat.hurt(foe, f.id, blow, at, 'choc');
    combat.hurt(f, foe.id, back, a.body.worldToLocal(this.between(a, b).clone()), 'choc');
    const push = (speed * 1.1 * Math.sqrt(horn) * (combat.fists.covers(foe, a.position) ? FIST.ram : 1)) / Math.max(0.5, massOf(b) / massOf(a)) ** 0.7;
    combat.shove(foe, f.id, nx * push, nz * push, 5);
    a.speed *= 0.25;
    a.jolt(4);
    combat.stage.dust(this.q.copy(a.position).setY(heightAt(a.position.x, a.position.z)), 20, 1.4 * a.plan.u, 9);
    combat.stage.shake(0.6, a.position);
  }

  private between(a: Machine, b: Machine) {
    const t = bulkOf(a) / (bulkOf(a) + bulkOf(b));
    return this.p.lerpVectors(a.body.position, b.body.position, t);
  }

  /** Un jet de feu jusqu'à la machine d'en face. */
  private flare(dt: number, m: Machine, id: PieceId, foe: Machine) {
    const { particles } = this.combat.stage;
    const { u } = m.plan;
    for (const { at } of m.flames(id)) for (let n = dt * 70; n > Math.random(); n--) {
      const way = this.q.copy(foe.body.position).sub(at);
      const far = way.length();
      way.divideScalar(far || 1);
      const v = 15 + 7 * u;
      const spread = 3.4;
      particles.emit(at, [way.x * v + (Math.random() - 0.5) * spread, way.y * v + 1.5 + (Math.random() - 0.5) * 2, way.z * v + (Math.random() - 0.5) * spread], { color: Math.random() < 0.3 ? '#ffd08a' : '#ff5a14', power: 3.4, size: 0.24 * u, grow: 1.7 * u ** 0.8, heat: 1, life: Math.min(0.8, far / v) });
    }
  }

  private spit(dt: number, m: Machine, foe: Machine) {
    const tank = m.fitted('acide');
    if (!tank) return;
    const { particles } = this.combat.stage;
    const { u } = m.plan;
    for (let n = dt * 46; n > Math.random(); n--) {
      const at = m.body.localToWorld(this.p.copy(tank.spot));
      const way = this.q.copy(foe.body.position).sub(at);
      const t = 0.7;
      particles.emit(at, [way.x / t + (Math.random() - 0.5) * 3, way.y / t + 6 * t, way.z / t + (Math.random() - 0.5) * 3], { color: Math.random() < 0.5 ? '#a8f03c' : '#6f9a26', power: 1.3, size: 0.22 * u, grow: 0.7 * u, opacity: 0.85, gravity: 12, life: t });
    }
  }

  /** Ce qui aide à fuir : la graisse derrière soi, la fumée quand on se fait tirer dessus. */
  private escape(dt: number, f: Fighter) {
    const { combat } = this;
    const { machine } = f;
    const { pieces } = machine.evolution;
    const { arena } = combat.stage;
    const { u, l } = machine.plan;
    const vital = combat.of(f);
    if (pieces.has('graisse') && machine.speed > 2.5 && !machine.air) {
      const chased = arena.fighters.some((o) => o !== f && o.alive && gapOf(machine, o.machine) < 42 && Math.abs(bearing(machine, o.machine.position)) > 2);
      if (chased && this.due(f, 'graisse', 2.4, dt)) arena.tell('grease', { by: f.id, x: machine.position.x - Math.sin(machine.yaw) * (l / 2 + 1.5 * u), z: machine.position.z - Math.cos(machine.yaw) * (l / 2 + 1.5 * u) });
    }
    if (!pieces.has('fumigene')) return;
    const wait = (this.timers.get(f.id + 'fumee') ?? 0) - dt;
    this.timers.set(f.id + 'fumee', wait);
    if (wait > 0 || vital.grudge > 0.6) return;
    this.timers.set(f.id + 'fumee', 24);
    arena.tell('smoke', { who: f.id, x: machine.position.x, z: machine.position.z, radius: 13 + 4 * u });
  }

  private cover(f: Fighter, radius: number) {
    const { particles } = this.combat.stage;
    const { position } = f.machine;
    const ground = heightAt(position.x, position.z);
    // Un gros rideau gris, qui reste sur place pendant qu'on file.
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius * 0.9;
      this.p.set(position.x + Math.sin(a) * r * 0.35, ground + 1 + Math.random() * radius * 0.25, position.z + Math.cos(a) * r * 0.35);
      particles.emit(this.p, [Math.sin(a) * r * 0.5, 0.6 + Math.random() * 1.2, Math.cos(a) * r * 0.5], { color: i % 3 ? '#8a8178' : '#5f574f', size: radius * 0.22, grow: radius * 0.3, opacity: 0.8, life: SMOKE * (0.7 + Math.random() * 0.4) });
    }
  }

  private spill(by: number, x: number, z: number) {
    if (this.pools.length >= POOLS) this.dry(this.pools.shift()!.mesh);
    const f = this.combat.stage.arena.fighter(by);
    const r = 2.2 + 1.1 * (f?.machine.plan.u ?? 1);
    const mesh = groundDisc(0.01, 4, this.tar);
    drape(mesh, x, z, r, 0.12);
    // Un bord baveux, jamais un rond parfait.
    const at = mesh.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) {
      const a = Math.atan2(at.getZ(i), at.getX(i));
      const k = 1 + 0.2 * Math.sin(a * 3 + x) + 0.12 * Math.sin(a * 7 + z);
      at.setX(i, at.getX(i) * k);
      at.setZ(i, at.getZ(i) * k);
    }
    mesh.geometry.computeVertexNormals();
    this.group.add(mesh);
    this.pools.push({ mesh, x, z, r, by, left: GREASE });
  }

  private dry(mesh: THREE.Mesh) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
}
