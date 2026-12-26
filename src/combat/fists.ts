import * as THREE from 'three';
import type { Fighter } from '../arena';
import { BRASS, CHROME } from '../machinery';
import { type Batch, IRON, placed, RUSTY } from '../parts';
import { seeded } from '../random';
import { CASTING, STEEL } from '../relics';
import { Smith } from '../smith';
import { bearing, bulkOf, fromBehind, gapOf, hidden, massOf } from './body';
import { POWER, type Combat } from './combat';
import { NOBODY } from './events';

export type Blow = 'vite' | 'lourd';
/**
 * Les trois gestes du corps à corps, chacun plus fort qu'un autre :
 * le coup rapide coupe le coup lourd, la garde arrête le coup rapide, le coup lourd brise la garde.
 * `force` : en secondes de tir d'une tourelle. `rest` : repos après le coup, selon la taille. Poussées en mètres par seconde.
 */
export const FIST = {
  vite: { force: 1.1, rest: [1.05, 1.2, 1.4], push: 5, lunge: 5 },
  lourd: { force: 2.9, rest: [1.6, 1.8, 2.1], push: 14, lunge: 11 },
  /** Secondes à tenir avant que le coup soit lourd ; après `most`, il part tout seul. Sous `tap`, c'est un coup rapide. */
  wind: [0.75, 0.9, 1.05],
  tap: 0.22,
  most: 3.2,
  /** Ce qui passe à travers la garde : d'un coup rapide, et d'un choc de plein fouet. Elle ne couvre pas le dos. */
  through: 0.1,
  ram: 0.5,
  /** Secondes sans pouvoir frapper : le coup paré, le coup lourd coupé. Secondes sans garde quand elle est brisée. */
  parried: 2,
  cut: 0.9,
  broken: 2.8,
  /** Allure qui reste en garde, et en armant un coup lourd. */
  slow: { garde: 0.5, lourd: 0.7 },
};
/** Le geste, en secondes : quand il touche, jusqu'où il reste planté, quand il est rentré. */
const TIMES = { vite: { lands: 0.24, holds: 0.32, done: 0.7 }, lourd: { lands: 0.24, holds: 0.46, done: 1.15 } };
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
  /** Où en sont ses deux os, et son cap : tout glisse d'une pose à l'autre. */
  first: number;
  second: number;
  bone: number;
}
interface Swing {
  t: number;
  kind: Blow;
  who: Fighter | null;
  yaw: number;
  /** Quel bras : 1 le droit, -1 le gauche. */
  side: 1 | -1;
  landed: boolean;
}
/** Ce que fait une machine de ses deux bras. */
interface Stance {
  rams: Ram[];
  swing: Swing | null;
  /** Secondes avant de pouvoir frapper. */
  rest: number;
  /** Secondes depuis qu'on tient le coup ; null : on ne tient rien. */
  held: number | null;
  /** Un robot lâchera à ce moment-là. */
  until: number;
  /** Secondes avant de pouvoir remonter sa garde. */
  broken: number;
  guard: boolean;
  /** Les bras sortis, de 0 à 1, et leur cap. */
  out: number;
  yaw: number;
  side: 1 | -1;
}

/**
 * Le corps à corps : deux grands bras de grue sortent de la coque dès que quelqu'un est tout près.
 * Celui qui frappe décide s'il a touché ; le geste, lui, se voit chez tout le monde.
 */
export class Fists {
  readonly group = new THREE.Group();
  /** Branchés par main : le bruit du bras qui part, et ce qui arrive quand deux gestes se rencontrent. */
  onSwing: (at: THREE.Vector3, size: number) => void = () => {};
  onClash: (at: THREE.Vector3, what: 'pare' | 'brise' | 'coupe') => void = () => {};
  private stances = new Map<number, Stance>();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('swing', ({ by, who, yaw, kind }) => {
      const f = arena.fighter(by);
      if (!f?.alive) return;
      const s = this.of(f);
      // Le coup lourd vient toujours du bras qu'on voyait armé ; les rapides alternent.
      s.side = kind === 'lourd' ? 1 : (-s.side as 1 | -1);
      s.swing = { t: 0, kind, who: who === NOBODY ? null : (arena.fighter(who) ?? null), yaw, side: s.side, landed: false };
      // Elle s'arc-boute avant de cogner.
      f.machine.rock(-Math.sin(yaw), -Math.cos(yaw), kind === 'lourd' ? 0.16 : 0.07);
      this.onSwing(f.machine.body.position, f.machine.plan.size);
    });
    arena.on('clash', ({ by, who, what }) => this.clash(arena.fighter(by), arena.fighter(who), what));
    arena.on('gone', ({ who }) => this.drop(who));
  }

  begin() {
    for (const id of [...this.stances.keys()]) this.drop(id);
  }

  private drop(id: number) {
    const s = this.stances.get(id);
    this.stances.delete(id);
    s?.rams.forEach((ram, i) => {
      ram.root.removeFromParent();
      // Le deuxième bras partage la fonte du premier.
      if (!i) ram.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    });
  }

  private of(f: Fighter): Stance {
    let s = this.stances.get(f.id);
    if (!s) this.stances.set(f.id, (s = { rams: [], swing: null, rest: 0, held: null, until: 0, broken: 0, guard: false, out: 0, yaw: f.machine.yaw, side: 1 }));
    return s;
  }

  // ------------------------------------------------------------ Ce qu'on en lit

  /** De 0 à 1 : prêt à frapper quand c'est plein. */
  charge(f: Fighter) {
    return 1 - Math.min(1, Math.max(0, this.of(f).rest) / FIST.vite.rest[f.machine.plan.size - 1]);
  }
  /** De 0 à 1 : où en est le coup lourd qu'on arme ; 0 si on n'arme rien. */
  winding(f: Fighter) {
    const { held } = this.of(f);
    return held === null || held < FIST.tap ? 0 : Math.min(1, held / FIST.wind[f.machine.plan.size - 1]);
  }
  /** En garde, face à ce point : ce qui vient de là est arrêté. */
  covers(f: Fighter, from: THREE.Vector3) {
    return f.machine.guard && !fromBehind(f.machine, from);
  }
  /** Sa garde vient d'être brisée. */
  bare(f: Fighter) {
    return this.of(f).broken > 0;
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
      // Le bras va vers celui qu'on regarde ; s'il n'y a que lui, il y va quand même.
      const cost = off * 6 + Math.max(0, gap);
      if (cost < least) [best, least] = [o, cost];
    }
    return best;
  }

  // ------------------------------------------------------------ Ce qu'on commande

  /** On appuie : le bras se lève. Faux s'il n'est pas encore rentré. */
  press(f: Fighter) {
    const s = this.of(f);
    if (!f.local || s.rest > 0 || s.held !== null || !this.able(f)) return false;
    s.held = 0;
    s.until = 0;
    return true;
  }

  /** On lâche : un coup rapide si on a à peine appuyé, un coup lourd si on a tenu. `yaw` : où regarde celui qui frappe. */
  release(f: Fighter, yaw: number | null = null) {
    const s = this.of(f);
    const { held } = s;
    s.held = null;
    if (held === null || !this.able(f)) return false;
    this.strike(f, held >= FIST.wind[f.machine.plan.size - 1] ? 'lourd' : 'vite', yaw);
    return true;
  }
  /** On range le bras sans frapper. */
  relax(f: Fighter) {
    this.of(f).held = null;
  }

  /** Un robot décide d'un coup ; le lourd se prépare sous les yeux de l'autre, comme le mien. */
  order(f: Fighter, kind: Blow) {
    if (!this.press(f)) return false;
    this.guard(f, false);
    if (kind === 'vite') return this.release(f);
    this.of(f).until = FIST.wind[f.machine.plan.size - 1] + 0.05;
    return true;
  }

  /** Lève ou baisse la garde. Elle ne tient pas pendant qu'on frappe, ni juste après avoir été brisée. */
  guard(f: Fighter, on: boolean) {
    this.of(f).guard = on;
  }

  private strike(f: Fighter, kind: Blow, yaw: number | null) {
    const s = this.of(f);
    const foe = this.target(f, yaw);
    const { position, plan } = f.machine;
    const way = foe ? Math.atan2(foe.machine.position.x - position.x, foe.machine.position.z - position.z) : (yaw ?? f.machine.yaw);
    s.rest = FIST[kind].rest[plan.size - 1];
    this.combat.stage.arena.tell('swing', { by: f.id, who: foe?.id ?? NOBODY, yaw: Math.round(way * 100) / 100, kind });
    // Tout le poids part avec le coup.
    if (foe) this.combat.of(f).push.add(this.p.set(Math.sin(way), 0, Math.cos(way)).multiplyScalar(FIST[kind].lunge)).clampLength(0, 26);
  }

  /** Ce que vaut un coup, avant ce que la taille et le blindage en gardent. */
  weight(f: Fighter, kind: Blow = 'vite') {
    return POWER[f.machine.plan.size - 1] * FIST[kind].force * Math.sqrt(f.machine.evolution.stats.bash);
  }

  // ------------------------------------------------------------ Le choc

  /** Le poing arrive : contre la tôle, contre une garde, ou contre un bras levé. */
  private land(f: Fighter, s: Swing, tip: THREE.Vector3) {
    const { combat } = this;
    const { stage } = combat;
    const [sin, cos] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const { u } = f.machine.plan;
    const heavy = s.kind === 'lourd';
    f.machine.rock(sin, cos, heavy ? 0.24 : 0.1);
    const foe = s.who;
    const hit = foe && combat.open(foe) && !hidden(foe) && gapOf(f.machine, foe.machine) < reachOf(f) + 2.5;
    if (!hit) {
      // Dans le vide, ou dans un mur : ce qui est là prend le coup.
      if (f.local) combat.onBlast(tip, 2 + 1.2 * u, (heavy ? 16 : 7) * u, f.id);
      return;
    }
    stage.particles.spark(tip, heavy ? 46 : 18, '#ffc27a', (heavy ? 14 : 9) * Math.sqrt(u));
    if (heavy) stage.dust(this.q.copy(foe.machine.position), 14, u, 7);
    if (!f.local) return;
    const covered = this.covers(foe, f.machine.position);
    const what = covered ? (heavy ? 'brise' : 'pare') : foe.machine.cocked ? 'coupe' : null;
    if (what) stage.arena.tell('clash', { by: f.id, who: foe.id, what });
    const force = this.weight(f, s.kind) * (what === 'pare' ? FIST.through : 1);
    combat.hurt(foe, f.id, force * combat.soft(foe.machine, f.machine.position, f.machine), foe.machine.body.worldToLocal(this.q.copy(tip)), what === 'pare' ? 'pare' : heavy ? 'lourd' : 'poing');
    const push = (FIST[s.kind].push * (what === 'pare' ? 0.3 : 1)) / Math.max(0.5, massOf(foe.machine) / massOf(f.machine)) ** 0.7;
    combat.shove(foe, f.id, sin * push, cos * push, heavy ? 4 : 2);
  }

  /** Deux gestes se rencontrent. Dit par celui qui frappe, vécu par les deux. */
  private clash(by: Fighter | undefined, who: Fighter | undefined, what: 'pare' | 'brise' | 'coupe') {
    if (!by || !who) return;
    const { stage, board } = this.combat;
    const [a, b] = [this.of(by), this.of(who)];
    const { u } = who.machine.plan;
    const at = this.p.lerpVectors(by.machine.body.position, who.machine.body.position, bulkOf(by.machine) / (bulkOf(by.machine) + bulkOf(who.machine)));
    if (what === 'pare') {
      // Le poing rebondit : c'est le moment de répondre.
      a.rest = Math.max(a.rest, FIST.parried);
      by.machine.rock(by.machine.position.x - who.machine.position.x, by.machine.position.z - who.machine.position.z, 0.02);
      stage.particles.spark(at, 60, '#fff0cc', 15 * Math.sqrt(u));
    } else if (what === 'brise') {
      b.guard = who.machine.guard = false;
      b.broken = FIST.broken;
      stage.particles.spark(at, 90, '#ff9a4a', 17 * Math.sqrt(u));
      stage.shake(0.6, at);
    } else {
      b.held = null;
      who.machine.cocked = false;
      b.rest = Math.max(b.rest, FIST.cut);
    }
    this.onClash(at, what);
    board.clash(by, who, what);
  }

  // ------------------------------------------------------------ Le temps qui passe

  update(dt: number) {
    const { arena } = this.combat.stage;
    // Une paire de bras forgée par image, avant qu'on en ait besoin : le premier coup ne doit pas figer l'image.
    const bare = arena.fighters.find((f) => !this.of(f).rams.length);
    if (bare) this.arm(bare);
    for (const f of arena.fighters) this.live(dt, f, this.of(f));
  }

  private live(dt: number, f: Fighter, s: Stance) {
    const { machine } = f;
    const { plan } = machine;
    const { u } = plan;
    s.rest = Math.max(0, s.rest - dt);
    s.broken = Math.max(0, s.broken - dt);
    const able = this.able(f);
    if (f.local) {
      if (!able) [s.held, s.guard] = [null, false];
      if (s.held !== null) {
        s.held += dt;
        if (s.held > (s.until || FIST.most)) this.release(f, f === this.combat.stage.arena.me ? s.yaw : null);
      }
      machine.cocked = s.held !== null && s.held >= FIST.tap;
      machine.guard = able && s.guard && s.held === null && s.broken <= 0 && !(s.swing && !s.swing.landed);
    } else s.held = machine.cocked ? (s.held ?? FIST.tap) + dt : null;
    if (s.swing && (s.swing.t += dt) > TIMES[s.swing.kind].done) s.swing = null;
    if (!s.rams.length) return;

    // Les bras sortent dès que quelqu'un approche, et suivent le plus proche.
    const foe = s.swing?.who?.alive ? s.swing.who : able || !f.local ? this.near(f) : null;
    const busy = !!s.swing || machine.cocked || machine.guard;
    const want = f.alive && !hidden(f) && !machine.busy && !this.combat.moored(f) && (busy || (!!foe && !this.combat.knees.of(f))) ? 1 : 0;
    s.out = THREE.MathUtils.clamp(s.out + (want > s.out ? dt / 0.35 : -dt / 0.6), 0, 1);
    for (const r of s.rams) r.root.visible = s.out > 0.02;
    if (s.out <= 0.02) return;
    const to = s.swing ? s.swing.yaw : foe ? Math.atan2(foe.machine.position.x - machine.position.x, foe.machine.position.z - machine.position.z) : machine.yaw;
    s.yaw += wrap(to - s.yaw) * Math.min(1, dt * (s.swing ? 20 : 7));
    s.rams.forEach((ram, i) => this.pose(dt, f, s, ram, i ? -1 : 1));
    if (machine.cocked) {
      // Le poing chauffe et crache : on doit le voir venir de loin.
      const full = this.winding(f) >= 1;
      s.rams[0].head.getWorldPosition(this.p);
      const { particles } = this.combat.stage;
      if (Math.random() < dt * (full ? 70 : 34)) particles.emit(this.p, [(Math.random() - 0.5) * 5, 1 + Math.random() * 4, (Math.random() - 0.5) * 5], { color: full ? '#ff5a14' : '#ffb060', power: full ? 5 : 3, size: 0.42 * u ** 0.8, grow: 0.9 * u ** 0.8, heat: 1, life: 0.35 });
      if (full && Math.random() < dt * 14) particles.spark(this.p, 8, '#ffc27a', 8 * Math.sqrt(u));
    }
  }

  /** Celui vers qui les bras se tendent : juste un peu plus loin que leur allonge. */
  private near(f: Fighter) {
    const foe = this.target(f, null, 12);
    return foe && !this.combat.knees.of(foe) ? foe : null;
  }

  /** Pose un bras. Tout se passe dans un plan debout, tourné vers la cible : devant est +z, le haut +y ; les angles partent de l'horizon. */
  private pose(dt: number, f: Fighter, s: Stance, ram: Ram, side: 1 | -1) {
    const { machine } = f;
    const { h, w, u } = machine.plan;
    const { root, head } = ram;
    const { position } = machine.body;
    const swing = s.swing?.side === side ? s.swing : null;
    // Les épaules sont hautes, une de chaque côté du regard. En garde, les poings se rejoignent devant.
    const beside = side * (w * 0.5 + 0.5 * u);
    const inward = machine.guard ? 0.42 : 0.12;
    let yaw = s.yaw + side * inward;
    root.position.set(position.x - Math.cos(s.yaw) * beside, position.y + h * 0.34, position.z + Math.sin(s.yaw) * beside);

    let bone = Math.max(h * 0.5, (bulkOf(machine) + 1.5 * u) * 0.62);
    // Au repos, en garde de boxeur : le coude en bas, le poing devant.
    let [first, second, speed] = [-0.3, 0.85 + 0.05 * Math.sin(machine.time * 2.3 + side), 9];
    if (machine.guard) [first, second, speed] = [0.05, 1.5, 22];
    else if (this.bare(f)) [first, second, speed] = [-0.9, -0.5, 6];
    else if (machine.cocked && side === 1) {
      const k = this.winding(f);
      // Le bras lourd part loin en arrière et tremble quand il est prêt.
      const shake = k >= 1 ? Math.sin(machine.time * 46) * 0.035 : 0;
      [first, second, speed] = [0.7 + 0.75 * k + shake, 1.5 + 0.75 * k + shake, 12];
    }
    if (swing) {
      const { lands, holds, done } = TIMES[swing.kind];
      const { t } = swing;
      let [far, rise] = [(bulkOf(machine) + reachOf(f)) * 0.95, -h * 0.3];
      const o = swing.who?.alive ? swing.who.machine : null;
      if (o) {
        const [dx, dz] = [o.body.position.x - root.position.x, o.body.position.z - root.position.z];
        const flat = Math.hypot(dx, dz);
        // Il suit la tôle d'en face tant qu'il n'a pas touché.
        if (!swing.landed) swing.yaw = Math.atan2(o.position.x - machine.position.x, o.position.z - machine.position.z);
        yaw = Math.atan2(dx, dz);
        far = THREE.MathUtils.clamp(flat - bulkOf(o) * 0.5, bulkOf(machine) * 0.8, bulkOf(machine) + reachOf(f) + bulkOf(o) * 0.5 + 3);
        rise = o.body.position.y + o.plan.h * (swing.kind === 'lourd' ? 0.3 : 0.1) - root.position.y;
      }
      const down = Math.atan2(rise, far);
      const span = Math.hypot(far, rise);
      if (t < holds) {
        bone = Math.max(bone, span / 1.94);
        const k = Math.min(1, t / lands) ** (swing.kind === 'lourd' ? 2 : 1.4);
        // Le rapide part droit devant, coude en bas ; le lourd s'abat par-dessus.
        const over = swing.kind === 'lourd' ? 1 : -1;
        const reach = Math.min(bone * 1.97, THREE.MathUtils.lerp(bone * 1.15, span, k));
        const bend = Math.acos(reach / (2 * bone)) * over;
        const lift = swing.kind === 'lourd' ? (1 - k) * 1.7 : 0;
        // La fonte rebondit sur la fonte.
        const kick = t > lands ? Math.sin(((t - lands) / (holds - lands)) * Math.PI) * 0.09 : 0;
        [first, second, speed] = [down + bend + lift + kick, down - bend + lift + kick, 60];
      } else speed = 5 + 14 * ((t - holds) / (done - holds));
      if (t >= lands && !swing.landed) {
        // Au contact, le bras est exactement où il doit être.
        [ram.first, ram.second, ram.bone] = [first, second, bone];
        swing.landed = true;
        this.set(ram, yaw, s.out, u);
        head.getWorldPosition(this.p);
        this.land(f, swing, this.p);
        return;
      }
    }
    const k = 1 - Math.exp(-speed * dt);
    ram.first += (first - ram.first) * k;
    ram.second += (second - ram.second) * k;
    ram.bone += (bone - ram.bone) * (swing ? Math.min(1, dt * 30) : k);
    this.set(ram, yaw, s.out, u);
    // La vapeur s'échappe de l'épaule quand il part.
    if (swing && swing.t < TIMES[swing.kind].lands) this.combat.stage.particles.emit(this.q.copy(root.position), [Math.cos(s.yaw) * -side * (3 + Math.random() * 3), 1.5 + Math.random() * 2, Math.sin(s.yaw) * side * (3 + Math.random() * 3)], { color: '#d9d0c0', size: 0.25 * u, grow: 1.1 * u, opacity: 0.25, life: 0.6 });
  }

  /** Met les os en place d'après leurs angles. */
  private set({ root, upper, fore, head, first, second, bone }: Ram, yaw: number, out: number, u: number) {
    root.rotation.set(0, yaw, 0);
    root.scale.setScalar(0.2 + 0.8 * smooth(out));
    const k = 0.4 * u ** 0.85;
    for (const [part, turn] of [[upper, first], [fore, second]] as const) {
      part.rotation.x = -turn;
      part.scale.set(k, k, bone / LONG);
    }
    const [ey, ez] = [Math.sin(first) * bone, Math.cos(first) * bone];
    fore.position.set(0, ey, ez);
    head.position.set(0, ey + Math.sin(second) * bone, ez + Math.cos(second) * bone);
    head.rotation.x = -second;
    head.scale.setScalar(k * 1.6);
    root.updateMatrixWorld(true);
  }

  private arm(f: Fighter) {
    const s = this.of(f);
    const right = forge(f.id);
    const left = { ...right, root: new THREE.Group() };
    for (const part of ['upper', 'fore', 'head'] as const) left.root.add((left[part] = right[part].clone()));
    s.rams = [right, left];
    for (const r of s.rams) {
      r.root.visible = false;
      this.group.add(r.root);
    }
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
  return { root, upper, fore, head, first: 0, second: 1, bone: LONG };
}
