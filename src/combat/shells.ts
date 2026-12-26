import * as THREE from 'three';
import type { Fighter, Happenings } from '../arena';
import { glow, grit, OVERLAY } from '../materials';
import { Batch, metal, RUSTY } from '../parts';
import { seeded } from '../random';
import { heightAt } from '../terrain';
import { fromBehind, hidden, REAR } from './body';
import type { Combat } from './combat';
import { TITAN } from './events';
import { fire, load } from './broadside';
import { drape, groundDisc } from './fx';

const EMBER = (() => {
  const b = new Batch(seeded(96));
  b.shine(new THREE.CylinderGeometry(0.3, 0.36, 0.12, 12), '#ff6a1c', 4, [0, 0, -0.55], [Math.PI / 2, 0, 0]);
  return b.glowing[0];
})();

type Ring = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

interface Shell {
  data: Happenings['shell'];
  t: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Fin de la trajectoire visée, et part parcourue avant de taper un mur ; `to` est alors sur ce mur. */
  aim: THREE.Vector3;
  stop: number;
  body: THREE.Object3D;
  ring: Ring;
  core: Ring;
  fired: boolean;
  /** Canon du pont-batterie d'où il part, ou -1. */
  tube: number;
}

/** Les obus lourds. Le cercle au sol dit où ça tombe ; il se remplit, et ça tombe. */
export class Shells {
  readonly group = new THREE.Group();
  private live: Shell[] = [];
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private shape: THREE.BufferGeometry;

  constructor(private combat: Combat) {
    const b = new Batch(seeded(95));
    b.cyl(0.02, 0.4, 0.9, metal('#2b2a2a', 0.4, 'cast'), [0, 0, 0.75], [Math.PI / 2, 0, 0], 12);
    b.cyl(0.4, 0.4, 0.8, RUSTY, [0, 0, -0.1], 'z', 12);
    this.shape = b.geometry();
    combat.stage.arena.on('shell', (data) => this.launch(data));
  }

  begin() {
    for (const s of this.live) this.drop(s);
    this.live = [];
  }

  /** Obus en l'air ou annoncés : de quoi les éviter. */
  get threats(): readonly { to: THREE.Vector3; left: number; radius: number; by: number; amount: number }[] {
    return this.live.map((s) => ({ to: s.to, left: s.data.warn + s.data.flight - s.t, radius: s.data.radius, by: s.data.by, amount: s.data.amount }));
  }

  private launch(data: Happenings['shell']) {
    const paint = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    const { radius } = data;
    const [ring, core] = [groundDisc(0.86, 1, paint('#ff1602', 0.85)), groundDisc(0.02, 5, paint('#ff1602', 0.3))];
    const [from, aim] = [new THREE.Vector3(...data.from), new THREE.Vector3(data.to[0], heightAt(...data.to), data.to[1])];
    const { stop, to } = this.wall(from, aim);
    const { x, z } = to;
    drape(ring, x, z, radius);
    const body = new THREE.Group();
    const mesh = new THREE.Mesh(this.shape, grit);
    mesh.castShadow = true;
    // Le culot encore rouge : c'est lui qu'on suit des yeux.
    const ember = new THREE.Mesh(EMBER, glow);
    ember.layers.set(OVERLAY);
    body.add(mesh, ember);
    body.visible = false;
    body.scale.setScalar(data.by === TITAN ? 2.4 : 0.55 + radius * 0.12);
    this.group.add(ring, core, body);
    this.live.push({ data, t: 0, from, to, aim, stop, ring, core, body, fired: false, tube: load(this.combat.stage.arena.fighter(data.by), from, data.warn) });
  }
  /** Un bâtiment sur la trajectoire arrête l'obus. */
  private wall(from: THREE.Vector3, aim: THREE.Vector3) {
    const { cover } = this.combat;
    const line = new THREE.Ray();
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 1; cover && i < 20; i++) {
      this.along(from, aim, i / 20, a);
      this.along(from, aim, (i + 1) / 20, b);
      const far = a.distanceTo(b);
      line.set(a, b.sub(a).divideScalar(far));
      const d = cover.ray(line, far);
      if (d < far) return { stop: (i + d / far) / 20, to: line.at(d, new THREE.Vector3()) };
    }
    return { stop: 1, to: aim.clone() };
  }
  private along(from: THREE.Vector3, aim: THREE.Vector3, t: number, out: THREE.Vector3) {
    return out.lerpVectors(from, aim, t).setY(THREE.MathUtils.lerp(from.y, aim.y, t) + Math.sin(Math.PI * t) * (5 + from.distanceTo(aim) * 0.2));
  }

  update(dt: number) {
    const { combat, p, q } = this;
    const { particles } = combat.stage;
    this.live = this.live.filter((s) => {
      s.t += dt;
      const { warn, flight, radius } = s.data;
      const share = Math.min(1, s.t / (warn + flight));
      drape(s.core, s.to.x, s.to.z, Math.max(0.05, radius * 0.86 * share), 0.2);
      s.ring.material.opacity = 0.55 + 0.4 * Math.sin(s.t * (6 + 16 * share));
      const k = (s.t - warn) / flight;
      if (k < 0) return true;
      if (!s.fired) {
        s.fired = true;
        fire(combat, combat.stage.arena.fighter(s.data.by), s.tube, s.from);
        particles.emit(s.from, [0, 1, 0], { color: '#ffd08a', power: 9, size: radius * 0.42, grow: radius * 0.3, heat: 1, life: 0.12 });
        for (let i = 0; i < 9; i++) particles.emit(s.from, [(Math.random() - 0.5) * 7, 2 + Math.random() * 3, (Math.random() - 0.5) * 7], { color: '#4a3d32', size: radius * 0.16, grow: radius * 0.6, opacity: 0.5, life: 1.6 });
        combat.stage.shake(0.35, s.from);
      }
      if (k >= s.stop) {
        this.burst(s);
        this.drop(s);
        return false;
      }
      this.along(s.from, s.aim, k, s.body.position);
      s.body.lookAt(this.along(s.from, s.aim, Math.min(1, k + 0.02), q));
      s.body.visible = true;
      if (Math.random() < dt * 60) particles.emit(p.copy(s.body.position), [0, 0.6, 0], { color: '#6b6058', size: radius * 0.05, grow: radius * 0.2, opacity: 0.5, life: 1.4 });
      return true;
    });
  }

  private burst({ data, to }: Shell) {
    const { combat, p } = this;
    const { stage } = combat;
    const { radius } = data;
    p.copy(to).setY(to.y + 0.6);
    stage.particles.blast(p, radius * 0.95);
    combat.shards.throw(p, 5 + Math.round(radius * 0.7), 5 + radius, 0.12 + radius * 0.035);
    stage.dust(to, 8, radius * 0.4, radius * 1.4);
    stage.shake(0.6, p);
    const owner = stage.arena.fighter(data.by);
    if (owner ? owner.local : stage.arena.host) combat.onBlast(p, radius, data.amount * 1.6, data.by);
    // Le Titan ne tombe pas : ses pièces se desserrent.
    const { titan, prizes } = combat.bench;
    if (owner?.local && Math.hypot(titan.position.x - to.x, titan.position.z - to.z) < radius + 13) {
      const loose = prizes.prizes[Math.floor(Math.random() * prizes.prizes.length)];
      if (loose) combat.titan.prick(data.by, loose.id, 1.6);
    }
    // L'obus est tombé au même endroit pour tous ; chacun regarde ce qu'il a pris.
    for (const f of stage.arena.fighters) {
      if (!f.local || f.id === data.by || !combat.open(f) || hidden(f) || f.machine.air > 6) continue;
      const { position } = f.machine;
      const { near, amount } = this.reaches(f, { to, radius, by: data.by, amount: data.amount });
      if (!near) continue;
      const l = f.machine.body.worldToLocal(p.copy(to).setY(f.machine.body.position.y));
      combat.hurt(f, data.by, amount, l, 'obus', 'coque');
      const way = Math.atan2(position.x - to.x, position.z - to.z);
      combat.shove(f, data.by, Math.sin(way) * 4 * near, Math.cos(way) * 4 * near, 4);
    }
  }

  /** Ce que cet obus prend à cette machine, là où elle est maintenant. Dans son dos, plus. */
  reaches(f: Fighter, { to, radius, by, amount }: { to: THREE.Vector3; radius: number; by: number; amount: number }) {
    const { position, plan } = f.machine;
    const d = Math.hypot(position.x - to.x, position.z - to.z) - plan.handling.girth * 0.7;
    const near = d > radius ? 0 : 1 - 0.55 * Math.max(0, d / radius);
    return { near, amount: amount * near * (by === TITAN ? [1, 1.8, 2.8][plan.size - 1] : 1) * (fromBehind(f.machine, to) ? REAR * 0.85 : 1) };
  }

  private drop(s: Shell) {
    s.ring.removeFromParent();
    s.core.removeFromParent();
    s.body.removeFromParent();
    for (const m of [s.ring, s.core]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
