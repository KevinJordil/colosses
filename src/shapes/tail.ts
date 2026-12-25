import * as THREE from 'three';
import { createTrailer, type Hull } from '../bodies';
import { YELLOW } from '../chassis';
import { aim, Rolling, Walking, type Drive, type LegSpec, type Motion, type Mount, type TrackSpec, type WheelSpec } from '../drives';
import type { Machine } from '../machine';
import { BRASS, CHROME, TOOTH } from '../machinery';
import { IRON, riveted, RUSTY } from '../parts';
import type { Plan, TrailerPlan } from '../plans';
import { CASTING, STEEL, TAR } from '../relics';
import { heightAt } from '../terrain';
import { damp, forged, wrap, type Shape } from './shape';

/** La herse roule à cette distance devant son wagon. */
const REACH = 1.1;

/** Un wagon attelé de travers : il roule tout seul à côté, et gratte sa propre bande. */
export interface Wagon extends Motion {
  plan: TrailerPlan;
  hull: Hull;
  drive: Drive;
  body: THREE.Group;
  height: number;
  pitch: number;
  roll: number;
  side: number;
  /** Largeur grattée, et ligne de contact. */
  wide: number;
  contact: THREE.Vector3;
  rake: THREE.Group;
  /** Le câble qui le remorque, long d'un mètre au repos, et le treuil de la croupe qui l'enroule. */
  rope: THREE.Group;
  winch: THREE.Group;
  drum: THREE.Object3D;
  /** Où le câble s'accroche sur le wagon, et d'où il sort du treuil. */
  eye: THREE.Vector3;
  lead: THREE.Vector3;
  /** Bras rigides qui poussent la herse devant lui, et leur longueur. */
  links: THREE.Group[];
  length: number;
}

/** Des wagons de chaque côté, en vol d'oies : la machine devient trois fois plus large. */
export class Gang implements Shape {
  /** Les wagons vivent dans le monde, pas sur la caisse. */
  readonly world = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly keep: Shape['keep'] = [];
  readonly wagons: Wagon[] = [];
  /** 1 déployé, 0 replié derrière pour passer entre les ruines. */
  spread = 1;
  /** Sur des ciseaux, le timon tient au châssis resté en bas, pas à la caisse. */
  private lifted: boolean;
  private half: number;
  private back: number;
  private train: number;
  private fresh = true;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  onStep: Drive['onStep'] = () => {};

  constructor(private plan: Plan, team: string, seed: number, raked: number) {
    const { base, u, l, h, w: w0, size } = plan;
    this.half = raked / 2;
    this.back = l / 2;
    this.lifted = !!plan.lift;
    // Derrière un train de route, on se replie derrière la dernière remorque.
    this.train = plan.trailers.reduce((s, t) => s + t.l + t.drawbar, 0);
    // Le treuil est boulonné au coin de la croupe, plus haut que les roues et les hanches.
    // Sur les roues, encore plus haut : le coin de la remorque passe dessous dans les virages.
    const [hx, hy, hz] = [w0 * (base === 'pattes' ? 0.52 : 0.36), base === 'roues' ? 1.15 * u : h * 0.04, -l / 2 - (base === 'roues' ? 0.62 : 1.05) * u];
    // Les pieds d'une machine à pattes se posent loin de la caisse : la herse commence après eux.
    const shy = Math.max(0, (plan.gait?.spread ?? 0) + 1.1 * u - this.half);
    // Un gros wagon de chaque côté : la largeur totale triple.
    const wide = raked;
    for (const side of [-1, 1]) {
      const k = [1, 1.1, 1.3][size - 1];
      const [w, tl, th] = [1.7 * u ** 0.92 * k + wide * 0.12, (2.6 * u ** 0.92 + wide * 0.2) * k, 1.15 * u ** 0.95 * k];
      const { drive, ride } = this.gear(base, w, tl, th, u * k, seed + side * 3);
      const tp: TrailerPlan = { w, h: th, l: tl, specs: [], mount: { ride, k: 1, arm: [0, 0], piston: [0, 0] }, drawbar: 0, axle: 0 };
      const hull = createTrailer(tp, u * 0.72, team, seed + 20 + side, side > 0 ? 1 : 0);
      const body = new THREE.Group();
      const r = 0.42 * u ** 0.9;
      const rake = forged(seed + 60, (b) => {
        // Une herse de labour, large comme toute une bande.
        const [broad, mid] = [wide * 0.98 - shy, (side * shy) / 2];
        b.box(broad, 0.2 * u, 0.24 * u, riveted(YELLOW, -0.16 * u), [mid, r * 1.2, 0]);
        const n = Math.max(6, Math.round(broad / (0.42 * u)));
        for (let i = 0; i < n; i++) {
          const x = mid + ((i + 0.5) / n - 0.5) * broad * 0.98;
          b.box(0.09 * u, r * 1.7, 0.14 * u, i % 4 ? CASTING : RUSTY, [x, r * 0.6, 0.06 * u], [-0.35, 0, 0]);
          b.box(0.2 * u, r * 0.7, 0.07 * u, TOOTH, [x, -r * 0.1, 0.32 * u], [-0.7, 0, 0]);
        }
        for (const s of [-0.3, 0.3]) {
          b.box(0.4 * u, 0.36 * u, 0.4 * u, CASTING, [s * w, r * 1.25, -0.06 * u]);
          b.cyl(0.08 * u, 0.08 * u, 0.62 * u, CHROME, [s * w, r * 1.25, -0.3 * u], 'x', 10);
          for (const k of [-1, 1]) b.box(0.09 * u, 0.3 * u, 0.34 * u, IRON, [s * w + k * 0.2 * u, r * 1.25, -0.3 * u]);
          b.cyl(0.07 * u, 0.07 * u, broad * 0.4, BRASS, [mid + s * broad, r * 1.45, -0.04 * u], 'x', 8);
        }
      });
      body.add(hull.group, drive.group);
      this.world.add(body, rake);
      // Les deux bras de la herse : rigides, une goupille à chaque bout.
      const length = Math.hypot(REACH * u + tl * 0.06 - 0.3 * u, ride - th * 0.3 - r * 1.25);
      const links = [-1, 1].map((s) => forged(seed + 71 + s, (b) => {
        b.box(0.17 * u, length, 0.22 * u, s > 0 ? YELLOW : CASTING, [0, -length / 2, 0]);
        for (const y of [0, -length]) b.cyl(0.2 * u, 0.2 * u, 0.28 * u, STEEL, [0, y, 0], 'x', 14);
      }));
      this.world.add(...links);
      // Le mât d'accroche, sur le flanc du wagon qui regarde la machine.
      const eye = new THREE.Vector3(-side * (w * 0.52 + 0.2 * u), th * 0.5 + 0.35 * u, -tl * 0.45);
      body.add(forged(seed + 72, (b) => {
        b.box(0.24 * u, th * 0.5 + 0.6 * u, 0.34 * u, riveted(TAR, -0.14 * u), [-side * (w * 0.52 + 0.04 * u), eye.y - th * 0.25 - 0.1 * u, eye.z]);
        b.cyl(0.17 * u, 0.17 * u, 0.2 * u, STEEL, eye.toArray(), 'x', 14);
      }));
      const winch = new THREE.Group();
      const lead = new THREE.Vector3(side * hx, hy + 0.34 * u, hz);
      winch.add(forged(seed + 73, (b) => {
        // Deux joues l'une derrière l'autre : le câble sort par le côté, vers son wagon.
        b.box(0.62 * u, 0.16 * u, 1.1 * u, CASTING, [side * hx, hy - 0.5 * u, hz]);
        for (const k of [-1, 1]) b.box(0.56 * u, 0.86 * u, 0.12 * u, riveted(YELLOW, -0.14 * u), [side * hx, hy - 0.1 * u, hz + k * 0.46 * u]);
        b.box(0.8 * u, hy + 0.9 * u, 0.12 * u, CASTING, [side * hx, (hy - 0.1 * u) / 2, hz + 0.57 * u]);
        // Une poutre la relie à la croupe.
        b.box(0.3 * u, 0.34 * u, -l / 2 - hz + 0.2 * u, CASTING, [side * hx, -0.12 * u, (hz - l / 2) / 2 + 0.2 * u]);
      }));
      const drum = forged(seed + 74, (b) => {
        b.cyl(0.26 * u, 0.26 * u, 0.7 * u, RUSTY, [0, 0, 0], 'z', 18);
        for (const k of [-1, 1]) b.cyl(0.36 * u, 0.36 * u, 0.06 * u, STEEL, [0, 0, k * 0.36 * u], 'z', 18);
        b.cyl(0.08 * u, 0.08 * u, 1.12 * u, CHROME, [0, 0, 0], 'z', 10);
        for (let i = 0; i < 4; i++) b.cyl(0.31 * u, 0.31 * u, 0.1 * u, IRON, [0, 0, (i - 1.5) * 0.15 * u], 'z', 16);
      });
      drum.position.set(side * hx, hy, hz);
      winch.add(drum);
      const rope = forged(seed + 70, (b) => b.cyl(0.07 * u, 0.07 * u, 1, IRON, [0, -0.5, 0], 'y', 8));
      this.world.add(winch, rope);
      this.wagons.push({ plan: tp, hull, drive, body, height: 0, pitch: 0, roll: 0, side, wide, contact: new THREE.Vector3(), rake, rope, winch, drum, eye, lead, links, length, position: new THREE.Vector3(), yaw: 0, speed: 0, turn: 0 });
      const o = this.wagons[this.wagons.length - 1];
      drive.onStep = (at, a, b) => this.onStep(at, a, b, o.yaw);
    }
  }

  /** Le même train que la machine, en petit. */
  private gear(base: Plan['base'], w: number, l: number, h: number, u: number, seed: number): { drive: Drive; ride: number } {
    if (base === 'pattes') {
      const segment = 1.5 * u ** 0.95;
      const hipY = -h * 0.4;
      const ride = segment * 1.05 - hipY;
      const legs: LegSpec[] = [[1, 0.36, 0], [-1, 0.36, 0.54], [1, -0.36, 0.75], [-1, -0.36, 0.29]].map(([side, z, offset], i) => ({ side, z: z * l, offset, look: ([['colonne', 'bielle', 'cloche'], ['rails', 'ressort', 'tampon'], ['bielle', 'conduit', 'cloche'], ['vis', 'rails', 'tampon']] as const)[i] as unknown as LegSpec['look'] }));
      return { ride, drive: new Walking(seed, legs, { ride, k: segment / 13, arm: [0, 0], piston: [0, 0] }, { segment, hip: [w * 0.5 + segment * 0.26, hipY], stub: segment * 0.16, spread: w * 0.5 + segment * 1.15, cycle: 0.5 + u * 0.18, speed: 6 }) };
    }
    const r = 0.58 * u ** 0.95;
    const ride = r * 1.7 + h * 0.42;
    const mount: Mount = { ride, k: r / 5, arm: base === 'chenilles' ? [w * 0.24, -h * 0.3] : [w * 0.3, -h * 0.42], piston: base === 'chenilles' ? [w * 0.53, -h * 0.02] : [w * 0.42, -h * 0.2] };
    const specs: (TrackSpec | WheelSpec)[] = base === 'chenilles'
      ? [-1, 1].map((s) => ({ kind: 'track', x: s * (w * 0.53 + r * 0.95), z: 0, length: l * 0.86, height: r * 1.9, width: r * 1.05, steep: s > 0 }))
      : [[-1, 0.28, 1], [1, 0.3, 0.8], [-1, -0.3, 0.8], [1, -0.28, 1.15]].map(([s, z, k], i) => ({ kind: 'wheel', x: s * (w / 2 + r * 0.4), z: z * l, radius: r * k, width: r * 0.8, steers: false, look: (['pneu', 'locomotive', 'rouleau', 'batteuse'] as const)[i] }));
    return { ride, drive: new Rolling(base, seed, specs, mount) };
  }

  /** Où devrait être un wagon, d'après la place de la machine. */
  private place(o: Wagon, who: Machine, spread: number, out: THREE.Vector3) {
    const { u } = this.plan;
    const x = o.side * (o.wide * 0.5 + this.half) * (0.24 + 0.76 * spread);
    // Déployé, le premier rang roule presque à hauteur de la caisse ; replié, tout passe derrière.
    const [near, far] = [-this.back * 0.55, -this.back - this.train - 1.2 * u - o.plan.l * 0.6];
    const z = far + (near - far) * spread ** 2 - (1 - spread) * (o.side > 0 ? o.plan.l * 1.15 : 0);
    const [sin, cos] = [Math.sin(who.yaw), Math.cos(who.yaw)];
    return out.set(who.position.x + x * cos + z * sin, 0, who.position.z - x * sin + z * cos);
  }

  /** Serre les rangs dès qu'une ruine approche d'un des wagons. */
  private room(who: Machine) {
    for (let k = 1; k > 0.05; k -= 0.2) {
      const free = this.wagons.every((o) => {
        const p = this.place(o, who, k, this.to);
        const [ax, az] = [p.x + Math.sin(who.yaw) * 5, p.z + Math.cos(who.yaw) * 5];
        return !who.obstacles.some((b) => b.r > 0 && Math.min(Math.hypot(b.x - p.x, b.z - p.z), Math.hypot(b.x - ax, b.z - az)) < b.r + o.wide * 0.5);
      });
      if (free) return k;
    }
    return 0;
  }

  update(dt: number, who: Machine) {
    this.spread = damp(this.spread, this.room(who), 2.2, dt);
    const { u } = this.plan;
    const { cab, body } = who.rig;
    for (const o of this.wagons) {
      const want = this.place(o, who, this.spread, this.to);
      const [sin, cos] = [Math.sin(o.yaw), Math.cos(o.yaw)];
      if (this.fresh) {
        o.position.copy(want);
        o.yaw = who.yaw;
      } else if (dt > 0) {
        // Il traîne un peu, puis rattrape : l'attelage a du jeu.
        const lag = 1 - Math.exp(-6 * dt);
        const [mx, mz] = [(want.x - o.position.x) * lag, (want.z - o.position.z) * lag];
        o.speed = (mx * sin + mz * cos) / dt;
        o.position.x += mx;
        o.position.z += mz;
        const drift = Math.hypot(mx, mz) / dt > 1 ? THREE.MathUtils.clamp(wrap(Math.atan2(mx, mz) - who.yaw), -0.4, 0.4) * (who.speed < 0 ? 0 : 1) : 0;
        const turn = wrap(who.yaw + drift - o.yaw) * (1 - Math.exp(-5 * dt));
        o.turn = turn / dt;
        o.yaw = wrap(o.yaw + turn);
      }
      const goal = o.drive.move(dt, o);
      const k = this.fresh ? 1 : 1 - Math.exp(-8 * dt);
      o.height += (goal.height - o.height) * k;
      o.pitch += (goal.pitch - o.pitch) * k;
      o.roll += (goal.roll - o.roll) * k;
      o.air = who.air;
      o.body.rotation.set(o.pitch, o.yaw, o.roll + Math.sin(who.time * 3 + o.side * 2) * 0.012, 'YXZ');
      // Un saut ou une plongée emporte la caisse, ses roues et sa herse d'un seul bloc.
      o.body.position.set(o.position.x, o.height + (who.air ?? 0), o.position.z);
      o.body.updateMatrixWorld();
      o.drive.pose(dt, o);
      const ahead = o.plan.l * 0.5 + REACH * u;
      const [x, z] = [o.position.x + Math.sin(o.yaw) * ahead, o.position.z + Math.cos(o.yaw) * ahead];
      const [c, s] = [Math.cos(o.yaw) * o.wide * 0.4, Math.sin(o.yaw) * o.wide * 0.4];
      const [right, left] = [heightAt(x + c, z - s), heightAt(x - c, z + s)];
      o.contact.set(x, Math.max(heightAt(x, z), (right + left) / 2), z);
      o.rake.position.copy(o.contact);
      o.rake.position.y += (who.air ?? 0) + Math.abs(Math.sin(who.time * 21 + o.side)) * 0.05 * u * Math.min(1, Math.abs(who.speed) / 4);
      o.rake.rotation.set(0, o.yaw, Math.atan2(right - left, o.wide * 0.8), 'YXZ');
      const r = 0.42 * u ** 0.9;
      // Les bras gardent leur longueur : c'est la herse qui recule un peu quand le sol la monte ou la descend.
      this.from.set(0, -o.plan.h * 0.3, o.plan.l * 0.44).applyMatrix4(o.body.matrixWorld);
      const drop = this.from.y - o.rake.position.y - r * 1.25;
      const far = Math.sqrt(Math.max(0.1, o.length ** 2 - drop ** 2)) + 0.3 * u;
      o.rake.position.x = this.from.x + Math.sin(o.yaw) * far;
      o.rake.position.z = this.from.z + Math.cos(o.yaw) * far;
      o.rake.updateMatrix();
      o.links.forEach((link, i) => {
        const s = i ? 0.3 : -0.3;
        this.from.set(s * o.plan.w, -o.plan.h * 0.3, o.plan.l * 0.44).applyMatrix4(o.body.matrixWorld);
        aim(link, this.from, this.to.set(s * o.plan.w, r * 1.25, -0.3 * u).applyMatrix4(o.rake.matrix));
      });
      // Le treuil suit la croupe, même quand le soufflet la recule, et file ou reprend du câble : c'est toujours tendu.
      const seat = this.lifted ? body : cab;
      seat.updateWorldMatrix(true, false);
      seat.matrixWorld.decompose(o.winch.position, o.winch.quaternion, o.winch.scale);
      this.to.set(0, 0, -who.stretch).applyQuaternion(o.winch.quaternion);
      o.winch.position.add(this.to);
      this.from.copy(o.lead).applyQuaternion(o.winch.quaternion).add(o.winch.position);
      this.to.copy(o.eye).applyMatrix4(o.body.matrixWorld);
      aim(o.rope, this.from, this.to);
      const long = this.from.distanceTo(this.to);
      o.rope.scale.y = long;
      o.drum.rotation.z = (o.side * long) / (0.34 * u);
      for (const spin of o.hull.spinners) spin.object.rotation[spin.axis] += spin.idle * dt;
    }
    this.fresh = false;
  }
}
