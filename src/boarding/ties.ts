import * as THREE from 'three';
import { BRASS, TOOTH } from '../machinery';
import { faded } from '../crew/dye';
import { FAB } from '../crew/fabric';
import { Sculpt, stuff } from '../crew/sculpt';
import { grit } from '../materials';
import { Batch, DARK, IRON, metal, placed, RUSTY } from '../parts';
import { Line } from '../perch';
import { seeded } from '../random';
import { CASTING, MINIUM, STEEL } from '../relics';
import { ahead, type Job } from '../ahead';
import { Flank, rim, type Rim } from './flank';
import { bare, cast, plate } from './props';
import { reachOf, span } from './floor';
import type { Person } from '../units/person';
import { Act, Mode } from '../units/kinds';
import type { Fighter } from '../arena';
import type { Floor } from './events';
import type { Boarding, Bout, Cast, Tie } from './session';
import { CAST, RIXE } from './tuning';

const build = (seed: number, paint: (b: Batch) => void) => {
  const b = new Batch(seeded(seed));
  paint(b);
  return b.build();
};

/** Un tambour de treuil boulonné au bord du pont : le câble en sort, un cliquet le retient. */
function winch(team: string) {
  const root = build(301, (b) => {
    b.box(1.5, 0.12, 0.9, CASTING, [0, 0.06, 0]);
    for (const s of [-1, 1]) {
      b.box(0.1, 0.86, 0.6, metal(team, 0.55), [s * 0.62, 0.5, 0]);
      b.cyl(0.42, 0.42, 0.07, IRON, [s * 0.5, 0.6, 0], 'x', 18);
      b.beam([s * 0.62, 0.1, -0.4], [s * 0.62, 0.85, 0], 0.09, DARK);
    }
    b.cyl(0.07, 0.07, 1.55, STEEL, [0, 0.6, 0], 'x', 10);
    // Le cliquet, et la manivelle sur le côté.
    b.beam([0.5, 1.12, -0.22], [0.5, 0.95, 0.12], 0.07, MINIUM);
    b.beam([0.8, 0.6, 0], [0.8, 0.98, 0.1], 0.06, BRASS);
    b.cyl(0.045, 0.045, 0.26, DARK, [0.92, 0.98, 0.1], 'x', 8);
  });
  const drum = build(302, (b) => {
    b.cyl(0.24, 0.24, 0.94, RUSTY, [0, 0, 0], 'x', 16);
    // Les tours de câble, serrés.
    for (let i = 0; i < 9; i++) b.cyl(0.28, 0.28, 0.07, i % 2 ? DARK : IRON, [-0.36 + i * 0.09, 0, 0], 'x', 14);
    for (let i = 0; i < 8; i++) b.at(placed([0.44, 0, 0], [i * 0.785, 0, 0]), () => b.box(0.06, 0.12, 0.08, TOOTH, [0, 0.42, 0]));
  });
  drum.position.y = 0.6;
  root.add(drum);
  return { root, drum };
}

const PLANKS = ['#4a3726', '#3b2d21', '#54412f', '#33291f'].map((c) => stuff(c, FAB.bois, 0.45));
/** Une passerelle : deux longerons, de vieilles planches grises de sable, des dents au bout. Charnière à l'origine, elle file vers +Z. */
function gangway(team: string, long: number, wide: number) {
  const s = new Sculpt(), half = wide / 2, rng = seeded(303), rail = plate(faded(team, 0.4, 0.4), 0.8), iron = cast('#3a3734', 0.6);
  // La charnière, sur le pont de celui qui l'a posée.
  s.bar([-wide * 0.62, 0, 0], [wide * 0.62, 0, 0], 0.07 * wide, iron, 0.07 * wide, 10);
  for (const e of [-1, 1]) {
    s.box(0.07 * wide, 0.12 * wide, long, rail, [e * half, 0, long / 2]);
    s.box(0.16 * wide, 0.2 * wide, 0.24 * wide, iron, [e * half * 1.1, 0, 0]);
    // Des dents qui mordent la tôle d'en face.
    for (const [q, d] of [[1, 0.3], [0.4, 0.24]]) s.bar([e * half * q, 0, long], [e * half * q, -d * wide, long + 0.11 * wide], 0.045 * wide, bare('#6d6a66', 0.6), 0.02 * wide, 6);
  }
  const planks = Math.max(3, Math.round(long / (0.24 * wide)));
  for (let i = 0; i < planks; i++) {
    // Il en manque une ou deux : c'est de la récupération.
    if (planks > 6 && i % 7 === 4) continue;
    const z = ((i + 0.5) / planks) * long, skew = (rng() - 0.5) * 0.07;
    s.box(wide * (0.96 + rng() * 0.12), 0.05 * wide, (long / planks) * (0.8 + rng() * 0.12), PLANKS[i % 4], [(rng() - 0.5) * 0.05 * wide, 0.05 * wide + rng() * 0.008 * wide, z], [0, skew, 0]);
    for (const e of [-1, 1]) s.box(0.03 * wide, 0.012 * wide, 0.03 * wide, iron, [e * half * 0.93, 0.082 * wide, z]);
  }
  return s.mesh(grit);
}

const a = new THREE.Vector3();
const b3 = new THREE.Vector3();
const at = { x: 0, y: 0, z: 0, yaw: 0 };

interface Rope {
  line: Line;
  winch: ReturnType<typeof winch>;
  tension: number;
}
interface Works {
  gangways: { body: THREE.Group; long: number; dropped: boolean }[];
  flanks: Flank[];
  ropes: { rope: Rope; tie: Tie }[];
}

/** Tout le fer de l'abordage : treuils, câbles, flancs rabattus, passerelles. */
export class Ties {
  readonly group = Object.assign(new THREE.Group(), { name: 'abordage' });
  private ropes = new Map<Tie, Rope>();
  private works = new Map<Bout, Works>();
  /** Les flancs taillés pendant la manœuvre, avant même que les grappins partent. */
  private early = new Map<string, { flank: Flank; job: Job }>();
  private planned = new WeakSet<Cast>();
  private time = 0;

  /** Qui tenait un volant, et quand il l'a poussé pour la dernière fois. */
  private cranked = new Map<number, number>();
  private hold = rim();

  constructor(private boarding: Boarding) {
    const { arena } = boarding.combat.stage;
    arena.on('tour', ({ by, of, side, good }) => {
      this.cranked.set(of, this.time);
      for (const [b, w] of this.works) if (b.by.id === by && !b.end) w.flanks[side]?.shove(boarding.combat.stage, good);
    });
    boarding.units.look.helm = (u) => this.helm(u);
  }

  /** Le volant de cette vanne ; rien si on ne la dessine pas. */
  rim(b: Bout, side: 0 | 1, out: Rim) {
    return this.works.get(b)?.flanks[side]?.rim(out) ?? null;
  }
  /** Le volant que tient cette personne, vue de dehors. Une seule à la fois : la plus proche. */
  private helm(u: Person) {
    if (u.mode !== Mode.deck || !u.alive) return null;
    const turning = (o: Person) => o.act === Act.smash || (o.kind === 'capitaine' && this.time - (this.cranked.get(o.owner.id) ?? -9) < 1.7 && (o.act === Act.hit || o.act === Act.idle));
    if (!turning(u)) return null;
    for (const b of this.boarding.bouts) for (const side of [0, 1] as const) {
      if (b.end || u.at.host !== (side ? b.who : b.by).id) continue;
      const { units } = this.boarding;
      const spot = units.where(b.valves[side], b3), far = u.p.distanceTo(spot);
      if (far > 1.9 * u.tall || !this.rim(b, side, this.hold)) continue;
      const mine = u.kind === 'capitaine' ? 0 : far;
      if (units.all.some((o) => o !== u && o.alive && o.mode === Mode.deck && o.at.host === u.at.host && turning(o) && (o.kind === 'capitaine' ? 0 : o.p.distanceTo(spot)) < mine)) return null;
      return this.hold;
    }
    return null;
  }

  begin() {
    for (const r of this.ropes.values()) this.toss(r);
    for (const w of this.works.values()) this.scrap(w);
    this.ropes.clear();
    this.works.clear();
    this.spare(0);
  }
  /** Les flancs qui n'ont pas servi : on n'en garde que `most`. */
  private spare(most: number) {
    for (const [key, { flank, job }] of this.early) {
      if (this.early.size <= most) return;
      if (!job.done) continue;
      flank.dispose();
      this.early.delete(key);
    }
  }
  /** Le flanc de cette machine, taillé d'avance ou commandé à l'instant : dans les deux cas, l'image n'attend pas. */
  private flank(side: number, f: Fighter, floor: Floor) {
    const { long, deep, gap, tall } = floor, out = reachOf(f.machine);
    const key = [side, f.color, long, deep, gap, tall, out].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)).join(' ');
    let made = this.early.get(key);
    if (!made) {
      const [flank, job] = ahead(() => new Flank(floor, f.color, out, side), undefined, true);
      this.early.set(key, (made = { flank, job }));
    }
    return { key, ...made };
  }

  private rope(team: string, scale: number): Rope {
    const rope = { line: new Line(), winch: winch(team), tension: 0 };
    rope.winch.root.scale.setScalar(scale);
    this.group.add(rope.line.group, rope.winch.root);
    return rope;
  }
  private toss(r: Rope) {
    // Le câble partage sa matière avec personne : on libère ce qu'il a créé.
    for (const o of [r.line.group, r.winch.root]) {
      o.removeFromParent();
      o.traverse((m) => m instanceof THREE.Mesh && m.geometry.dispose());
    }
  }
  private scrap(w: Works) {
    for (const { body } of w.gangways) {
      body.removeFromParent();
      body.traverse((m) => m instanceof THREE.Mesh && m.geometry.dispose());
    }
    for (const f of w.flanks) f.dispose();
    for (const { rope } of w.ropes) this.toss(rope);
  }

  update(dt: number) {
    this.time += dt;
    const seen = new Set<Tie>();
    for (const c of this.boarding.casts.values()) for (const tie of c.ties) if (tie) {
      seen.add(tie);
      this.draw(c, tie, dt);
    }
    // On sait déjà avec qui l'on va se battre : l'atelier prend de l'avance.
    const { me } = this.boarding.combat.stage.arena;
    for (const c of this.boarding.casts.values()) if (!this.planned.has(c) && (c.by === me || c.who === me)) {
      this.planned.add(c);
      const floor = { ...span(c.by.machine, c.who.machine), at: [0, 0, 0] as [number, number, number], yaw: 0 };
      [c.by, c.who].forEach((f, i) => this.flank(i, f, floor));
      this.spare(4);
    }
    for (const [tie, r] of this.ropes) if (!seen.has(tie)) {
      this.toss(r);
      this.ropes.delete(tie);
    }
    for (const b of this.boarding.bouts) this.moored(b, dt);
    for (const [b, w] of this.works) if (!this.boarding.bouts.includes(b)) {
      this.scrap(w);
      this.works.delete(b);
    }
  }

  /** Pose le treuil sur la tôle, face à l'autre machine. */
  private seat(r: Rope, m: { position: THREE.Vector3; quaternion: THREE.Quaternion }, at: THREE.Vector3, to: THREE.Vector3) {
    const { root } = r.winch;
    root.position.copy(at);
    void m;
    root.rotation.set(0, Math.atan2(to.x - at.x, to.z - at.z), 0);
    at.y += 0.6 * root.scale.x;
  }

  private draw({ by, who }: Cast, tie: Tie, dt: number) {
    const { u } = by.machine.plan;
    let r = this.ropes.get(tie);
    if (!r) this.ropes.set(tie, (r = this.rope(by.color, 0.62 * u ** 0.8)));
    by.machine.body.localToWorld(a.copy(tie.from));
    who.machine.body.localToWorld(b3.copy(tie.to));
    this.seat(r, by.machine.body, a, b3);
    const t = Math.min(1, tie.age / CAST.flight);
    // Il part en cloche, le câble se déroule derrière.
    if (t < 1) {
      const top = a.distanceTo(b3) * 0.22;
      b3.lerpVectors(a, b3, t).y += Math.sin(Math.PI * t) * top;
    }
    const tight = t < 1 ? 0.1 : THREE.MathUtils.clamp(0.42 + tie.worn * 0.58, 0, 1);
    r.tension += (tight - r.tension) * Math.min(1, dt * 6);
    r.winch.drum.rotation.x += dt * (t < 1 ? 26 : 1.6);
    r.line.stretch(a, b3, r.tension, 0.05 + 0.035 * u, this.time);
    // Ça s'effiloche : on voit lequel va lâcher.
    if (tie.worn > 0.35 && Math.random() < dt * 14 * tie.worn) this.boarding.combat.stage.particles.spark(b3, 4, '#ffe2b0', 6);
  }

  private moored(b: Bout, dt: number) {
    const { units, combat } = this.boarding;
    const { stage } = combat;
    const { floor } = b;
    const k = floor.tall;
    let w = this.works.get(b);
    if (!w) {
      const long = floor.gap + 0.24 * k;
      w = {
        // Aux dés, loin de tout : personne n'est là pour voir le plancher.
        gangways: b.far ? [] : b.planks.map(() => ({ body: ahead(() => gangway(b.by.color, long, 0.95 * k), undefined, true)[0], long, dropped: false })),
        flanks: b.far ? [] : [b.by, b.who].map((f, i) => {
          const { flank, key, job } = this.flank(i, f, floor);
          this.early.delete(key);
          job.first();
          flank.floor = floor;
          return flank;
        }),
        ropes: b.ties.map((tie) => ({ rope: this.rope(b.by.color, 0.62 * b.by.machine.plan.u ** 0.8), tie })),
      };
      for (const g of w.gangways) this.group.add(g.body);
      for (const f of w.flanks) this.group.add(f.root);
      this.works.set(b, w);
    }
    const pulling = b.t < RIXE.winch;
    const lifting = this.boarding.lifting(b);
    // Les trois câbles qui l'ont prise restent tendus d'une caisse à l'autre ; les flancs, en sortant, les plaquent dessous.
    const under = THREE.MathUtils.smoothstep(b.t, RIXE.winch * 0.4, RIXE.winch - 0.6) * (b.far ? 0 : 1);
    for (const { rope: r, tie } of w.ropes) {
      b.by.machine.body.localToWorld(a.copy(tie.from));
      b.who.machine.body.localToWorld(b3.copy(tie.to));
      for (const end of [a, b3]) end.y += (Math.min(end.y, floor.at[1] - 0.9 * k) - end.y) * under;
      this.seat(r, b.by.machine.body, a, b3);
      r.winch.drum.rotation.x -= dt * (pulling ? 9 : 0);
      r.line.stretch(a, b3, pulling ? 0.8 : 0.55, 0.05 + 0.03 * b.by.machine.plan.u, this.time);
    }
    // Les flancs sortent pendant que les treuils tirent, et claquent juste avant la mêlée.
    const open = Math.min(1, b.t / (RIXE.winch - 0.6)) * (1 - lifting);
    for (const [i, flank] of w.flanks.entries()) {
      const far = (floor.gap / 2 + floor.deep / 2) * (i ? -1 : 1);
      at.x = floor.at[0] + Math.cos(floor.yaw) * far;
      at.y = floor.at[1];
      at.z = floor.at[2] - Math.sin(floor.yaw) * far;
      at.yaw = floor.yaw + (i ? 0 : Math.PI);
      if (flank.pose(b.platforms[i] ?? null, at, open, b.grip[i], dt) && !b.end) {
        flank.root.localToWorld(a.set(floor.deep * 0.4, 0, 0));
        stage.dust(a, 12, 0.8 * k, 4);
        stage.particles.spark(a, 30, '#ffb35c', 8);
        stage.shake(0.35, a);
        if (!i) this.boarding.cry('passerelle', a, b);
      }
      if (!b.end) flank.steam(stage, b.leaking[i] ? 60 : b.grip[i] * 24, dt, b.leaking[i]);
    }
    for (const [i, g] of w.gangways.entries()) {
      // Elles se redressent d'abord, et rentrent avec le plancher : jamais de passerelle seule en l'air.
      g.body.visible = b.platforms.length > 0 && lifting < 0.45;
      if (!g.body.visible) continue;
      const { a: from, b: to } = b.planks[i];
      units.where(from, a);
      units.where(to, b3);
      // Dressée contre le bord, puis elle tombe, claque, rebondit et mord.
      const t = THREE.MathUtils.clamp((b.t - RIXE.winch - i * 0.12) / RIXE.fall, 0, 1);
      const fall = t < 0.62 ? (t / 0.62) ** 2 : 1 - Math.sin(((t - 0.62) / 0.38) * Math.PI) * 0.07;
      g.body.position.copy(a).y += 0.03 * k;
      g.body.rotation.set(-THREE.MathUtils.lerp(1.45, 0, fall * (1 - Math.min(1, lifting * 2.4))), Math.atan2(b3.x - a.x, b3.z - a.z), 0, 'YXZ');
      if (t >= 0.62 && !g.dropped) {
        g.dropped = true;
        stage.particles.spark(b3, 40, '#ffb35c', 9);
        stage.dust(b3, 6, 0.4 * k, 3);
        stage.shake(0.25, b3);
      }
    }
  }
}
