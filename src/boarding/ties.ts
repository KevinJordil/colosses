import * as THREE from 'three';
import { BRASS, TOOTH } from '../machinery';
import { Batch, DARK, IRON, metal, placed, RUSTY } from '../parts';
import { Line } from '../perch';
import { seeded } from '../random';
import { CASTING, MINIUM, STEEL } from '../relics';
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

const a = new THREE.Vector3();
const b3 = new THREE.Vector3();

interface Rope {
  line: Line;
  winch: ReturnType<typeof winch>;
  tension: number;
}
/** L'abordage vu de dehors : les treuils, les câbles tendus d'une machine à l'autre, et ce qui éclate entre les deux. */
export class Ties {
  readonly group = Object.assign(new THREE.Group(), { name: 'abordage' });
  private ropes = new Map<Tie, Rope>();
  private time = 0;

  constructor(private boarding: Boarding) {}

  begin() {
    for (const r of this.ropes.values()) this.toss(r);
    this.ropes.clear();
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
  update(dt: number) {
    this.time += dt;
    const seen = new Set<Tie>();
    for (const c of this.boarding.casts.values()) for (const tie of c.ties) if (tie) {
      seen.add(tie);
      this.draw(c, tie, dt);
    }
    for (const b of this.boarding.bouts) for (const tie of b.ties) seen.add(tie);
    for (const [tie, r] of this.ropes) if (!seen.has(tie)) {
      this.toss(r);
      this.ropes.delete(tie);
    }
    for (const b of this.boarding.bouts) this.moored(b, dt);
  }

  /** Pose le treuil sur la tôle, face à l'autre machine. */
  private seat(r: Rope, at: THREE.Vector3, to: THREE.Vector3) {
    const { root } = r.winch;
    root.position.copy(at);
    root.rotation.set(0, Math.atan2(to.x - at.x, to.z - at.z), 0);
    at.y += 0.6 * root.scale.x;
  }

  private draw({ by, who }: Cast, tie: Tie, dt: number) {
    const { u } = by.machine.plan;
    let r = this.ropes.get(tie);
    if (!r) this.ropes.set(tie, (r = this.rope(by.color, 0.62 * u ** 0.8)));
    by.machine.body.localToWorld(a.copy(tie.from));
    who.machine.body.localToWorld(b3.copy(tie.to));
    this.seat(r, a, b3);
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

  /** Amarrées : les trois câbles qui l'ont prise restent tendus, et la mêlée se devine entre les deux tôles. */
  private moored(b: Bout, dt: number) {
    const { u } = b.by.machine.plan, pulling = b.t < RIXE.winch;
    for (const tie of b.ties) {
      let r = this.ropes.get(tie);
      if (!r) this.ropes.set(tie, (r = this.rope(b.by.color, 0.62 * u ** 0.8)));
      b.by.machine.body.localToWorld(a.copy(tie.from));
      b.who.machine.body.localToWorld(b3.copy(tie.to));
      this.seat(r, a, b3);
      r.winch.drum.rotation.x -= dt * (pulling ? 9 : 0);
      r.line.stretch(a, b3, pulling ? 0.8 : 0.62, 0.05 + 0.03 * u, this.time);
    }
    if (pulling || b.end) return;
    const { stage } = this.boarding.combat;
    const k = Math.random();
    a.lerpVectors(b.by.machine.body.position, b.who.machine.body.position, 0.25 + 0.5 * Math.random());
    if (a.distanceTo(stage.camera.position) > 420) return;
    a.y += (Math.random() - 0.2) * 1.4 * u;
    a.x += (Math.random() - 0.5) * 4 * u;
    a.z += (Math.random() - 0.5) * 4 * u;
    if (k < dt * 9) stage.particles.spark(a, 14, '#ffc26a', 9);
    else if (k < dt * 13) stage.dust(a, 3, 0.7 * u, 2.4);
  }
}
