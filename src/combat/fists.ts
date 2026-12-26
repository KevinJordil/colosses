import * as THREE from 'three';
import type { Fighter } from '../arena';
import { BRASS, CHROME } from '../machinery';
import { type Batch, IRON, placed, RUSTY } from '../parts';
import { seeded } from '../random';
import { CASTING, STEEL } from '../relics';
import { Smith } from '../smith';
import { bearing, bulkOf, gapOf, hidden, massOf } from './body';
import { POWER, type Combat } from './combat';
import { NOBODY } from './events';

/** Réglages du coup. Force : en secondes de tir d'une tourelle. Repos : entre deux coups, selon la taille. Poussée : mètres par seconde. */
export const FIST = { force: 2, rest: [2.6, 2.9, 3.2], push: 8, lunge: 7 };
/** Le geste, en secondes : il s'arme, il part, il touche, il rentre. */
const WIND = 0.34;
const LANDS = 0.5;
const HOLDS = 0.68;
const DONE = 1.35;
/** Longueur dessinée d'un segment du bras ; on l'étire ensuite à la taille de la machine. */
const LONG = 6;

/** Allonge, de bord à bord, en mètres. */
export const reachOf = (f: Fighter) => 5 + 2.4 * f.machine.plan.u;

interface Ram {
  root: THREE.Group;
  /** Du pivot au coude, du coude au poing, et le poing. */
  upper: THREE.Object3D;
  fore: THREE.Object3D;
  head: THREE.Object3D;
}
interface Swing {
  t: number;
  who: Fighter | null;
  yaw: number;
  landed: boolean;
}

/**
 * Le corps à corps : un grand bras de grue sort de la coque, se lève, et abat son poing de fonte. On frappe du côté où l'on regarde, même en roulant.
 * Celui qui frappe décide s'il a touché ; le geste, lui, se voit chez tout le monde.
 */
export class Fists {
  readonly group = new THREE.Group();
  /** Branché par main : le bruit du bras qui part. */
  onSwing: (at: THREE.Vector3, size: number) => void = () => {};
  private rams = new Map<number, Ram>();
  private swings = new Map<number, Swing>();
  private rests = new Map<number, number>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('swing', ({ by, who, yaw }) => {
      const f = arena.fighter(by);
      if (!f?.alive) return;
      const foe = who === NOBODY ? null : (arena.fighter(who) ?? null);
      this.swings.set(by, { t: 0, who: foe, yaw, landed: false });
      // Elle s'arc-boute avant de cogner.
      f.machine.rock(-Math.sin(yaw), -Math.cos(yaw), 0.12);
      this.onSwing(f.machine.body.position, f.machine.plan.size);
    });
    arena.on('gone', ({ who }) => this.drop(who));
  }

  begin() {
    for (const id of [...this.rams.keys()]) this.drop(id);
    this.swings.clear();
    this.rests.clear();
  }

  private drop(id: number) {
    const ram = this.rams.get(id);
    this.rams.delete(id);
    this.swings.delete(id);
    ram?.root.removeFromParent();
    ram?.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }

  /** De 0 à 1 : prêt à frapper quand c'est plein. */
  charge(f: Fighter) {
    return 1 - Math.max(0, this.rests.get(f.id) ?? 0) / FIST.rest[f.machine.plan.size - 1];
  }

  private able(f: Fighter) {
    const { combat } = this;
    return f.alive && !f.machine.busy && !hidden(f) && f.machine.air < 2 && combat.running() && !combat.harmless(f.id) && !combat.knees.of(f) && !combat.moored(f);
  }

  /** Qui prendrait le coup : à portée de bras, au plus près de ce cap. Sans cap, le plus proche. */
  target(f: Fighter, yaw: number | null = null, extra = 0) {
    let [best, least] = [null as Fighter | null, Infinity];
    for (const o of this.combat.stage.arena.fighters) {
      if (o === f || !this.combat.open(o) || hidden(o)) continue;
      const gap = gapOf(f.machine, o.machine);
      if (gap > reachOf(f) + extra) continue;
      const off = yaw === null ? 0 : Math.abs(wrap(bearing(f.machine, o.machine.position) + f.machine.yaw - yaw));
      // Derrière le regard, on ne frappe pas.
      if (off > 1.9) continue;
      const cost = off * 6 + Math.max(0, gap);
      if (cost < least) [best, least] = [o, cost];
    }
    return best;
  }

  /** Frappe. `yaw` : où regarde celui qui frappe. Faux si le bras n'est pas encore rentré. */
  strike(f: Fighter, yaw: number | null = null) {
    if (!f.local || (this.rests.get(f.id) ?? 0) > 0 || !this.able(f)) return false;
    const foe = this.target(f, yaw);
    const { position } = f.machine;
    const way = foe ? Math.atan2(foe.machine.position.x - position.x, foe.machine.position.z - position.z) : (yaw ?? f.machine.yaw);
    this.rests.set(f.id, FIST.rest[f.machine.plan.size - 1]);
    this.combat.stage.arena.tell('swing', { by: f.id, who: foe?.id ?? NOBODY, yaw: Math.round(way * 100) / 100 });
    // Tout le poids part avec le coup.
    if (foe) this.combat.of(f).push.add(this.p.set(Math.sin(way), 0, Math.cos(way)).multiplyScalar(FIST.lunge)).clampLength(0, 26);
    return true;
  }

  /** Ce que vaut un coup, avant ce que la taille et le blindage en gardent. */
  weight(f: Fighter) {
    return POWER[f.machine.plan.size - 1] * FIST.force * Math.sqrt(f.machine.evolution.stats.bash);
  }

  /** Le poing arrive. */
  private land(f: Fighter, s: Swing, tip: THREE.Vector3) {
    const { combat } = this;
    const { stage } = combat;
    const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const { u } = f.machine.plan;
    f.machine.rock(sin, cos, 0.2);
    const foe = s.who;
    const hit = foe && combat.open(foe) && !hidden(foe) && gapOf(f.machine, foe.machine) < reachOf(f) + 2.5;
    if (!hit) {
      // Dans le vide, ou dans un mur : ce qui est là prend le coup.
      if (f.local) combat.onBlast(tip, 2 + 1.2 * u, 14 * u, f.id);
      return;
    }
    stage.particles.spark(tip, 26, '#ffc27a', 11 * Math.sqrt(u));
    stage.dust(this.q.copy(foe.machine.position), 10, u, 6);
    if (!f.local) return;
    combat.hurt(foe, f.id, this.weight(f) * combat.soft(foe.machine, f.machine.position, f.machine), foe.machine.body.worldToLocal(this.q.copy(tip)), 'poing');
    const push = FIST.push / Math.max(0.5, massOf(foe.machine) / massOf(f.machine)) ** 0.7;
    combat.shove(foe, f.id, sin * push, cos * push, 3);
  }

  update(dt: number) {
    // Un bras forgé par image, avant qu'on en ait besoin : le premier coup ne doit pas figer l'image.
    for (const f of this.combat.stage.arena.fighters) if (!this.rams.has(f.id)) {
      this.ram(f).root.visible = false;
      break;
    }
    for (const [id, left] of this.rests) this.rests.set(id, Math.max(0, left - dt));
    for (const [id, s] of this.swings) {
      const f = this.combat.stage.arena.fighter(id);
      s.t += dt;
      if (!f?.alive || s.t > DONE) {
        this.swings.delete(id);
        const ram = this.rams.get(id);
        if (ram) ram.root.visible = false;
        continue;
      }
      this.pose(f, s);
    }
  }

  /** Lève le bras, l'abat, le range. Tout se passe dans un plan debout, tourné vers la cible : devant est +z, le haut +y. */
  private pose(f: Fighter, s: Swing) {
    const { machine } = f;
    const { u, h, w } = machine.plan;
    const { root, upper, fore, head } = this.ram(f);
    const foe = s.who;
    const { position } = machine.body;
    // L'épaule est haute, du côté droit : le bras passe par-dessus la coque, il ne se perd pas entre les deux machines.
    const beside = w * 0.24;
    root.position.set(position.x - Math.cos(s.yaw) * beside, position.y + h * 0.3, position.z + Math.sin(s.yaw) * beside);
    let [far, rise] = [(bulkOf(machine) + reachOf(f)) * 0.95, -h * 0.35];
    if (foe?.alive) {
      const o = foe.machine;
      const [dx, dz] = [o.body.position.x - root.position.x, o.body.position.z - root.position.z];
      const flat = Math.hypot(dx, dz);
      // Il suit la tôle d'en face tant qu'il n'a pas touché.
      if (!s.landed) s.yaw = Math.atan2(dx, dz);
      far = THREE.MathUtils.clamp(flat - bulkOf(o) * 0.5, bulkOf(machine) * 0.8, bulkOf(machine) + reachOf(f) + bulkOf(o) * 0.5 + 3);
      rise = o.body.position.y + o.plan.h * 0.22 - root.position.y;
    }
    const down = Math.atan2(rise, far);
    const span = Math.hypot(far, rise);
    const bone = Math.max(span / 1.86, h * 0.5);
    const { t } = s;
    // Où est le poing : son angle et sa distance autour de l'épaule.
    const up = 1.95;
    let [angle, reach, grown] = [up, bone * 1.5, 1];
    if (t < WIND) {
      const k = smooth(t / WIND);
      [angle, reach, grown] = [0.7 + (up - 0.7) * k, bone * (0.7 + 0.8 * k), 0.25 + 0.75 * Math.min(1, k * 1.6)];
    } else if (t < LANDS) {
      const k = ((t - WIND) / (LANDS - WIND)) ** 2.2;
      [angle, reach] = [up + (down - up) * k, bone * 1.5 + (span - bone * 1.5) * k];
    } else if (t < HOLDS) {
      // La fonte rebondit sur la fonte.
      const k = Math.sin(((t - LANDS) / (HOLDS - LANDS)) * Math.PI);
      [angle, reach] = [down + 0.13 * k, span];
    } else {
      const k = smooth((t - HOLDS) / (DONE - HOLDS));
      [angle, reach, grown] = [down + (1.2 - down) * k, span + (bone * 0.7 - span) * k, 1 - 0.75 * Math.max(0, k * 2 - 1)];
    }
    root.rotation.set(0, s.yaw, 0);
    root.scale.setScalar(grown);
    root.visible = true;
    // Le coude monte toujours.
    reach = Math.min(reach, bone * 1.98);
    const bend = Math.acos(reach / (2 * bone));
    const [first, second] = [angle + bend, angle - bend];
    const k = 0.46 * u ** 0.85;
    const [ey, ez] = [Math.sin(first) * bone, Math.cos(first) * bone];
    for (const [part, turn] of [[upper, first], [fore, second]] as const) {
      part.rotation.x = -turn;
      part.scale.set(k, k, bone / LONG);
    }
    fore.position.set(0, ey, ez);
    head.position.set(0, ey + Math.sin(second) * bone, ez + Math.cos(second) * bone);
    // Le poignet casse vers l'avant au moment de frapper.
    head.rotation.x = -(second - 0.35);
    head.scale.setScalar(k * 1.25);
    root.updateMatrixWorld(true);
    head.getWorldPosition(this.p);
    if (t >= LANDS && !s.landed) {
      s.landed = true;
      this.land(f, s, this.p);
    }
    // La vapeur s'échappe de l'épaule quand il part, et quand il rentre.
    if (t < LANDS || t > HOLDS) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.q.copy(root.position);
      this.combat.stage.particles.emit(this.q, [Math.cos(s.yaw) * side * (3 + Math.random() * 3), 1.5 + Math.random() * 2, -Math.sin(s.yaw) * side * (3 + Math.random() * 3)], { color: '#d9d0c0', size: 0.25 * u, grow: 1.1 * u, opacity: 0.25, life: 0.6 });
    }
  }

  private ram(f: Fighter) {
    let ram = this.rams.get(f.id);
    if (!ram) this.rams.set(f.id, (ram = forge(f.id)));
    if (!ram.root.parent) this.group.add(ram.root);
    return ram;
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Un bras de grue et son poing, dessinés vers +Z, le haut en +Y. */
function forge(seed: number): Ram {
  const root = new THREE.Group();
  const draw = (n: number, paint: (b: Batch) => void) => {
    const b = new Smith(seeded(400 + seed * 9 + n), n, 1);
    paint(b);
    const g = b.build();
    g.traverse((o) => void (o.castShadow = o.receiveShadow = true));
    root.add(g);
    return g;
  };
  /** Un axe : le tambour de fonte, ses joues de laiton. */
  const pivot = (b: Batch, z: number, r: number, wide: number) => {
    b.cyl(r, r, wide, CASTING, [0, 0, z], 'x', 18);
    for (const s of [-1, 1]) {
      b.cyl(r * 0.72, r * 0.72, 0.14, BRASS, [s * (wide / 2 + 0.05), 0, z], 'x', 18);
      b.cyl(r * 0.3, r * 0.3, 0.3, STEEL, [s * (wide / 2 + 0.12), 0, z], 'x', 8);
    }
  };
  const upper = draw(1, (b) => {
    // Deux flasques rivées, entretoisées, et le vérin qui les pousse.
    for (const s of [-1, 1]) {
      b.box(0.2, 1.35, LONG - 0.6, IRON, [s * 0.62, 0, LONG / 2]);
      for (const y of [-1, 1]) b.box(0.42, 0.18, LONG - 0.6, RUSTY, [s * 0.62, y * 0.68, LONG / 2]);
      for (let i = 0; i < 6; i++) b.stud(0.1, STEEL, [s * 0.74, 0.42, 0.7 + i * 0.92], [0, 0, -s * Math.PI / 2]);
    }
    for (let i = 0; i < 4; i++) b.beam([-0.6, i % 2 ? 0.5 : -0.5, 0.9 + i * 1.1], [0.6, i % 2 ? -0.5 : 0.5, 1.9 + i * 1.1], 0.16, IRON);
    b.cyl(0.34, 0.34, 3, CASTING, [0, -0.98, 2], 'z', 16);
    b.cyl(0.18, 0.18, 2.4, CHROME, [0, -0.98, 4.4], 'z', 12);
    pivot(b, 0, 1.05, 1.9);
    pivot(b, LONG, 0.85, 1.7);
  });
  const fore = draw(2, (b) => {
    b.box(1.1, 1.25, LONG * 0.55, CASTING, [0, 0, LONG * 0.36]);
    b.box(0.86, 0.95, LONG * 0.42, IRON, [0, 0, LONG * 0.74]);
    for (const s of [-1, 1]) {
      b.box(0.12, 0.8, LONG * 0.5, RUSTY, [s * 0.6, 0, LONG * 0.36]);
      b.cyl(0.13, 0.13, LONG * 0.62, CHROME, [s * 0.5, 0.78, LONG * 0.62], 'z', 10);
      b.cyl(0.22, 0.22, LONG * 0.34, CASTING, [s * 0.5, 0.78, LONG * 0.3], 'z', 12);
    }
    b.cyl(0.72, 0.72, 0.4, BRASS, [0, 0, LONG * 0.93], 'z', 18);
  });
  const head = draw(3, (b) => {
    // Le poignet, la paume, quatre doigts de fonte repliés, et le pouce en travers.
    b.cyl(0.8, 0.95, 0.7, CASTING, [0, 0, -0.1], 'z', 18);
    b.box(2.5, 2, 1.5, IRON, [0, 0, 0.95]);
    b.box(2.7, 0.3, 1.3, RUSTY, [0, 1.05, 0.9]);
    for (let i = 0; i < 4; i++) {
      const x = -0.99 + i * 0.66;
      b.box(0.58, 1, 1, CASTING, [x, 0.5, 2]);
      b.box(0.58, 0.95, 0.85, CASTING, [x, -0.5, 1.9]);
      b.cyl(0.32, 0.32, 0.56, STEEL, [x, 0.95, 1.72], 'x', 12);
      b.box(0.44, 0.7, 0.12, STEEL, [x, 0.5, 2.54]);
    }
    b.beam([1.35, -0.4, 0.5], [0.5, -0.9, 2.3], 0.6, CASTING);
    for (const s of [-1, 1]) b.at(placed([s * 1.27, 0, 0.95], [0, 0, -s * Math.PI / 2]), () => b.studs(6, 0.62, 0.11, 0, STEEL));
  });
  return { root, upper, fore, head };
}
