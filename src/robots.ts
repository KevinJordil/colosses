import * as THREE from 'three';
import { YELLOW } from './chassis';
import type { Footing } from './crew/footing';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from './machinery';
import { grit } from './materials';
import { DARK, IRON, metal, placed, RUSTY, type Batch } from './parts';
import { Pilot, type Handling } from './pilot';
import { BURNT, CASTING, MINIUM, STEEL, ZINC } from './relics';
import { seeded } from './random';
import { Smith } from './smith';
import { heightAt, type Obstacle } from './terrain';

/** Une troupe d'objets identiques : trois dessins à l'écran, quel que soit leur nombre. */
class Swarm {
  readonly meshes: THREE.InstancedMesh[] = [];

  constructor(parent: THREE.Object3D, max: number, seed: number, paint: (b: Batch) => void) {
    const b = new Smith(seeded(seed), seed, 1.4);
    paint(b);
    for (const { geometry, material } of b.build().children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      const mesh = new THREE.InstancedMesh(geometry, material, max);
      mesh.frustumCulled = false;
      mesh.castShadow = material === grit;
      mesh.count = 0;
      parent.add(mesh);
      this.meshes.push(mesh);
    }
  }

  place(i: number, m: THREE.Matrix4) {
    for (const mesh of this.meshes) mesh.setMatrixAt(i, m);
  }

  show(count: number) {
    for (const mesh of this.meshes) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Ce que les suiveurs doivent savoir de la machine. */
export interface Lead {
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  /** Largeur grattée, demi-longueur, échelle. */
  width: number;
  half: number;
  u: number;
  girth: number;
  obstacles: Obstacle[];
}

/** Une petite forteresse : elle suit comme un caneton, et gratte sa propre bande de sable. */
class Pup extends Pilot {
  roll = 0;
  spin = 0;
  readonly tilt = new THREE.Quaternion();

  follow(dt: number, spec: Handling) {
    this.steer(dt, spec);
    this.roll += this.speed * dt;
    this.spin += (this.speed * 1.4 + 1.2) * dt;
  }
}

interface Scout {
  at: THREE.Vector3;
  yaw: number;
  prey: THREE.Vector3 | null;
  loaded: boolean;
  stride: number;
  /** Vitesse actuelle : il court, freine, repart. */
  pace: number;
  wait: number;
}

/** Au plus : la meute et le rejeton. */
const PUPS = 4;
/** La couleur d'équipe, cuite et ensablée. */
const worn = (team: string) => metal(`#${new THREE.Color(team).lerp(new THREE.Color('#5a4a3a'), 0.38).getHexString()}`, 0.65);
const UP = new THREE.Vector3(0, 1, 0);
const turnTo = (yaw: number, want: number, k: number) => yaw + Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw)) * Math.min(1, k);

/** Tout ce qui accompagne la machine sur le sable : petites forteresses et robots ferrailleurs. */
export class Pack {
  readonly group = new THREE.Group();
  readonly pups: Pup[] = [];
  private scouts: Scout[] = [];
  /** Un robot rapporte un débris à la gueule. */
  onFetch: (at: THREE.Vector3) => void = () => {};
  /** Un robot l'arrache au sable. */
  onSnatch: (at: THREE.Vector3) => void = () => {};
  private hull: Swarm;
  private wheels: Swarm;
  private drum: Swarm;
  private body: Swarm;
  private leg: Swarm;
  private haul: Swarm;
  private m = new THREE.Matrix4();
  private n = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();

  constructor(team: string) {
    this.group.visible = false;
    // Une chaudière, une cabane, une cheminée trop haute : le portrait craché de sa mère.
    this.hull = new Swarm(this.group, PUPS, 11, (b) => {
      b.cyl(0.52, 0.52, 1.7, MINIUM, [0, 0.95, -0.15], 'z', 18);
      for (const z of [-0.8, -0.2, 0.45]) b.cyl(0.55, 0.55, 0.08, IRON, [0, 0.95, z], 'z', 18);
      b.cyl(0.44, 0.44, 0.08, CASTING, [0, 0.95, 0.72], 'z', 16);
      b.shine(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 14), '#ff7a22', 3, [0, 0.9, 0.76], [Math.PI / 2, 0, 0]);
      for (const s of [-1, 1]) {
        b.cyl(0.17, 0.13, 0.16, DARK, [s * 0.36, 1.42, 0.66], [Math.PI / 2, 0, 0], 16);
        b.shine(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 16), '#ffd28a', s > 0 ? 2.2 : 0.5, [s * 0.36, 1.42, 0.76], [Math.PI / 2, 0, 0]);
        b.beam([s * 0.5, 0.5, 0.3], [s * 0.62, 0.42, 1.35], 0.09, YELLOW);
        b.box(0.1, 0.2, 1.9, CASTING, [s * 0.44, 0.5, -0.1]);
      }
      b.box(0.72, 0.66, 0.62, worn(team), [0.04, 1.68, -0.62], [0, 0.12, 0.05]);
      b.box(0.86, 0.07, 0.8, RUSTY, [0.04, 2.05, -0.62], [0.1, 0.12, 0.08]);
      b.light(0.3, 0.2, 0.03, '#ffb45a', 1.8, [0.08, 1.74, -0.29], [0, 0.12, 0]);
      b.cyl(0.1, 0.13, 1.3, BURNT, [-0.2, 1.95, 0.16], [0.05, 0, 0.12], 10);
      b.cyl(0.2, 0.11, 0.2, RUSTY, [-0.28, 2.66, 0.19], [0.05, 0, 0.12], 10);
      b.beam([0.3, 1.98, -0.8], [0.36, 3, -0.86], 0.03, IRON, true);
      b.box(0.02, 0.26, 0.42, worn(team), [0.36, 2.84, -1.07]);
      b.trim((k) => {
        // Tôles rapportées, durites, échelle, bidons sanglés : le bazar de sa mère, en réduction.
        for (const [a, z, w] of [[0.7, -0.5, 0.4], [-0.9, 0.1, 0.5], [2.2, 0.12, 0.34], [-2, -0.45, 0.42]]) k.box(w, 0.03, 0.42, { ...(a > 0 ? RUSTY : ZINC), p: -0.05 }, [Math.sin(a) * 0.535, 0.95 + Math.cos(a) * 0.535, z], [0, 0, -a]);
        for (const s of [-1, 1]) {
          k.tube([[s * 0.5, 1.1, 0.5], [s * 0.68, 0.95, 0.1], [s * 0.62, 1.06, -0.5], [s * 0.4, 1.3, -0.85]], [0.035], s > 0 ? RUBBER : BURNT, 16, 8);
          k.cyl(0.11, 0.11, 0.34, s > 0 ? ZINC : RUSTY, [s * 0.52, 0.72, -0.75], 'z', 14);
          k.beam([s * 0.42, 1.5, 0.4], [s * 0.42, 1.82, 0.4], 0.02, IRON, true);
        }
        k.beam([-0.42, 1.82, 0.4], [0.42, 1.82, 0.4], 0.02, IRON, true);
        for (let i = 0; i < 5; i++) k.box(0.2, 0.018, 0.018, IRON, [0.42, 1.4 + i * 0.13, -0.56], [0, 1.69, 0]);
        k.beam([-0.2, 2.3, 0.16], [0.3, 2.02, -0.5], 0.01, IRON, true);
      });
    });
    this.wheels = new Swarm(this.group, PUPS * 2, 12, (b) => {
      for (const s of [-1, 1]) {
        const r = 0.42;
        b.cyl(r, r, 0.26, RUBBER, [s * 0.66, 0, 0], 'x', 16);
        b.cyl(r * 0.6, r * 0.6, 0.28, s > 0 ? YELLOW : ZINC, [s * 0.66, 0, 0], 'x', 12);
        for (let i = 0; i < 9; i++) b.at(placed([s * 0.66, 0, 0], [i * 0.698, 0, 0]), () => b.box(0.27, 0.09, 0.1, DARK, [0, r, 0]));
      }
      b.cyl(0.07, 0.07, 1.4, IRON, [0, 0, 0], 'x', 8);
    });
    this.drum = new Swarm(this.group, PUPS, 13, (b) => {
      b.cyl(0.2, 0.2, 1.5, CASTING, [0, 0, 0], 'x', 12);
      for (let i = 0; i < 18; i++) {
        const a = i * 2.4;
        b.cyl(0.01, 0.06, 0.22, i % 4 ? TOOTH : YELLOW, [(i / 17 - 0.5) * 1.4, Math.cos(a) * 0.28, Math.sin(a) * 0.28], [a, 0, 0], 5);
      }
    });
    // Le ferrailleur : un bidon sur deux grandes jambes, une pince sur la tête.
    this.body = new Swarm(this.group, 3, 14, (b) => {
      b.cyl(0.3, 0.34, 0.6, MINIUM, [0, 1.02, 0], 'y', 18);
      // Rapiécé, avec sa bouteille, sa sacoche et ses durites : un outil, pas un jouet.
      b.trim((k) => {
        k.box(0.3, 0.26, 0.03, { ...RUSTY, p: -0.05 }, [0.22, 1.06, 0.25], [0, 0.72, 0.08]);
        k.box(0.2, 0.34, 0.03, { ...ZINC, p: -0.04 }, [-0.3, 0.98, -0.12], [0, -1.2, -0.06]);
        k.cyl(0.085, 0.085, 0.46, BURNT, [0.2, 1.04, -0.34], 'y', 14);
        k.cyl(0.03, 0.06, 0.08, BRASS, [0.2, 1.31, -0.34], 'y', 10);
        for (const y of [0.9, 1.16]) k.cyl(0.095, 0.095, 0.03, IRON, [0.2, y, -0.34], 'y', 14);
        k.box(0.2, 0.2, 0.12, CASTING, [-0.36, 0.84, 0.12], [0, 1.2, 0.1]);
        k.tube([[0.2, 1.34, -0.34], [0.42, 1.5, -0.2], [0.4, 1.3, 0.02], [0.34, 1.16, 0.06]], [0.022], RUBBER, 12, 6);
        for (const s of [-1, 1]) {
          k.tube([[s * 0.3, 1.26, -0.1], [s * 0.56, 1.44, 0], [s * 0.5, 1.66, 0.04], [s * 0.36, 1.84, 0.02]], [0.02], RUBBER, 12, 6);
          // Coudes et épaules : des axes boulonnés.
          for (const p of [[0.34, 1.16, 0], [0.5, 1.6, 0.16], [0.26, 1.92, 0.1]] as const) k.cyl(0.075, 0.075, 0.13, STEEL, [s * p[0], p[1], p[2]], 'x', 12);
          k.cyl(0.05, 0.05, 0.36, CHROME, [s * 0.44, 1.4, -0.02], [0.3, 0, -s * 0.4], 10);
          // Les mors : deux doigts d'acier usé.
          for (const f of [-1, 1]) k.box(0.05, 0.24, 0.06, TOOTH, [s * 0.24 - f * 0.06, 2.16, 0.1 + f * 0.05], [0.1, 0, f * 0.22]);
          k.cyl(0.055, 0.07, 0.1, CASTING, [s * 0.18, 0.72, 0], 'y', 10);
        }
      });
      for (const y of [0.78, 1.26]) b.cyl(0.35, 0.35, 0.05, IRON, [0, y, 0], 'y', 14);
      b.cyl(0.1, 0.32, 0.16, ZINC, [0, 1.4, 0], 'y', 14);
      for (const s of [-1, 1]) {
        // Un seul phare qui marche, derrière sa grille ; l'autre est un manomètre crevé.
        const r = s > 0 ? 0.12 : 0.075;
        b.cyl(r, r * 0.8, 0.1, s > 0 ? CASTING : BRASS, [s * 0.12, 1.16, 0.33], [Math.PI / 2, 0, 0], 16);
        if (s > 0) b.shine(new THREE.CylinderGeometry(0.095, 0.095, 0.02, 16), '#ffc777', 2, [0.12, 1.16, 0.375], [Math.PI / 2, 0, 0]);
        b.trim((k) => {
          if (s < 0) k.cyl(0.058, 0.058, 0.02, DARK, [-0.12, 1.16, 0.38], [Math.PI / 2, 0, 0], 14);
          else for (const x of [-0.05, 0, 0.05]) k.box(0.012, 0.21, 0.014, IRON, [0.12 + x, 1.16, 0.4]);
        });
        b.beam([s * 0.34, 1.16, 0], [s * 0.5, 1.6, 0.16], 0.07, IRON, true);
        b.beam([s * 0.5, 1.6, 0.16], [s * 0.26, 1.94, 0.1], 0.06, STEEL, true);
        b.box(0.1, 0.2, 0.2, YELLOW, [s * 0.24, 2, 0.1]);
      }
      b.cyl(0.04, 0.05, 0.4, BURNT, [-0.12, 1.5, -0.24], [-0.3, 0, 0], 8);
      b.at(placed([0, 1, -0.36], [0, 1.57, 0]), () => gear(b, 0.16, 0.06, 8, BRASS, [0, 0, 0]));
    });
    this.leg = new Swarm(this.group, 6, 15, (b) => {
      b.beam([0, 0, 0], [0, -0.38, 0.1], 0.08, IRON, true);
      b.beam([0, -0.38, 0.1], [0, -0.72, 0], 0.07, STEEL, true);
      b.box(0.2, 0.08, 0.36, YELLOW, [0, -0.74, 0.07]);
      b.trim((k) => {
        k.cyl(0.11, 0.11, 0.17, CASTING, [0, -0.38, 0.1], 'x', 14);
        k.cyl(0.045, 0.045, 0.2, CHROME, [0, -0.38, 0.1], 'x', 10);
        k.cyl(0.1, 0.1, 0.18, CASTING, [0, 0, 0], 'x', 14);
        k.cyl(0.035, 0.035, 0.34, CHROME, [0, -0.2, -0.06], [0.2, 0, 0], 10);
        k.box(0.17, 0.2, 0.04, { ...RUSTY, p: -0.035 }, [0, -0.54, 0.13], [0.28, 0, 0]);
        for (const x of [-0.06, 0.06]) k.box(0.06, 0.05, 0.14, TOOTH, [x, -0.75, 0.29], [0.2, 0, 0]);
        k.box(0.1, 0.04, 0.12, TOOTH, [0, -0.75, -0.14], [-0.2, 0, 0]);
      });
    });
    this.haul = new Swarm(this.group, 3, 16, (b) => {
      b.box(0.8, 0.12, 0.55, RUSTY, [0, 0, 0], [0.2, 0.3, 0.1]);
      b.box(0.4, 0.1, 0.5, ZINC, [0.2, 0.12, 0.1], [0.5, 0.3, 0.2]);
      b.at(placed([-0.2, 0.14, 0], [0.7, 0.4, 0]), () => gear(b, 0.26, 0.1, 8, IRON, [0, 0, 0]));
      b.cyl(0.05, 0.05, 1, CHROME, [0, 0.05, -0.2], [0.4, 0, 1.1], 6);
    });
  }

  /** Taille d'un suiveur, pour une machine d'échelle `u` : il grandit, mais reste petit. */
  static scale(u: number) {
    return 0.95 * u ** 0.62;
  }

  /** Demi-largeur de sable que gratte un petit. */
  static swath(u: number) {
    return 0.75 * Pack.scale(u);
  }

  muster(pups: number, scouts: number, lead: Lead) {
    while (this.pups.length < pups) {
      const p = new Pup();
      p.position.copy(this.slot(this.pups.length, lead));
      p.yaw = lead.yaw;
      this.pups.push(p);
    }
    while (this.scouts.length < scouts) this.scouts.push({ at: lead.position.clone(), yaw: lead.yaw, prey: null, loaded: false, stride: this.scouts.length, pace: 0, wait: this.scouts.length * 0.7 });
    this.group.visible = this.pups.length + this.scouts.length > 0;
  }

  /** Chacun a sa place : deux de chaque côté du sillon, les derniers plus au large. */
  private slot(i: number, lead: Lead) {
    const k = Pack.scale(lead.u);
    const side = [-1, 1, -1, 1][i] * (Math.max(lead.width / 2, lead.girth) + [1.5, 1.5, 4.6, 4.6][i] * k);
    const back = -lead.half * 0.2 - [0, 1.2, 2.6, 3.8][i] * k + Math.max(0, lead.speed) * 0.5;
    const [sin, cos] = [Math.sin(lead.yaw), Math.cos(lead.yaw)];
    return this.v.set(lead.position.x + sin * back + cos * side, 0, lead.position.z + cos * back - sin * side);
  }

  update(dt: number, time: number, lead: Lead, seek: (p: THREE.Vector3, r: number) => THREE.Vector3 | null, storm: number) {
    if (!this.group.visible) return;
    const k = Pack.scale(lead.u);
    const spec: Handling = { speed: Math.max(7, Math.abs(lead.speed) * 1.7 + 3), acceleration: 9, turn: 2.6, pivot: 0.8, turnEase: 5, girth: 0.9 * k };
    const mother = { x: lead.position.x, z: lead.position.z, r: lead.girth * 0.92 };
    this.pups.forEach((p, i) => {
      const goal = this.slot(i, lead);
      const gap = Math.hypot(goal.x - p.position.x, goal.z - p.position.z);
      // Semé pour de bon, il réapparaît derrière la dune d'à côté.
      if (gap > 140) p.position.copy(goal);
      if (gap > 3.2) p.destination = (p.destination ?? new THREE.Vector3()).copy(goal);
      p.obstacles = [...lead.obstacles, mother];
      p.follow(dt, spec);
      this.settle(p.position, p.yaw, k);
      // Il se dandine : ses roues ne sont pas d'accord entre elles.
      this.q.multiply(this.r.setFromEuler(this.e.set(Math.sin(p.roll * 2.1) * 0.03, 0, Math.sin(p.roll * 1.6 + i) * 0.05)));
      this.m.compose(this.w, this.q, this.s.setScalar(k));
      this.hull.place(i, this.m);
      for (const a of [0, 1]) this.wheels.place(i * 2 + a, this.n.makeRotationX(p.roll / (0.42 * k)).setPosition(0, 0.4, a ? 0.42 : -0.62).premultiply(this.m));
      this.drum.place(i, this.n.makeRotationX(p.spin / k).setPosition(0, 0.22, 1.42).premultiply(this.m));
    });
    this.hull.show(this.pups.length);
    this.wheels.show(this.pups.length * 2);
    this.drum.show(this.pups.length);

    let hauled = 0;
    this.scouts.forEach((c, i) => {
      const a = lead.yaw + 1.9 + i * 1.25 + Math.sin(time * 0.3 + i) * 0.3;
      const round = lead.girth + 2.2 * k;
      const mouth = lead.half + 1.5 * k;
      const home = this.v.set(lead.position.x + Math.sin(a) * round, 0, lead.position.z + Math.cos(a) * round);
      if (!c.prey && !c.loaded && (c.wait -= dt) < 0) {
        c.wait = 0.4;
        const prey = seek(lead.position, 26 + 12 * lead.u);
        if (prey && !this.scouts.some((o) => o.prey && o.prey.distanceTo(prey) < 1.5)) c.prey = prey;
      }
      if (c.prey && c.prey.distanceTo(lead.position) > 55 + 16 * lead.u) c.prey = null;
      if (c.loaded) home.set(lead.position.x + Math.sin(lead.yaw) * mouth, 0, lead.position.z + Math.cos(lead.yaw) * mouth);
      else if (c.prey) home.copy(c.prey);
      const [dx, dz] = [home.x - c.at.x, home.z - c.at.z];
      const d = Math.hypot(dx, dz);
      if (d > 160) c.at.copy(home);
      const top = Math.max(9, Math.abs(lead.speed) + 6) * (c.loaded ? 0.9 : 1.15) * (1 - storm * 0.2);
      c.pace += (Math.min(top, d * 2.6) - c.pace) * Math.min(1, dt * 5);
      if (d > 0.2) {
        c.yaw = turnTo(c.yaw, Math.atan2(dx, dz), dt * 9);
        c.at.x += (dx / d) * Math.min(d, c.pace * dt);
        c.at.z += (dz / d) * Math.min(d, c.pace * dt);
      }
      // Il contourne la machine au lieu de passer dessous.
      const [ox, oz] = [c.at.x - lead.position.x, c.at.z - lead.position.z];
      const out = Math.hypot(ox, oz) || 1;
      if (out < lead.girth && !c.loaded) c.at.set(lead.position.x + (ox / out) * lead.girth, 0, lead.position.z + (oz / out) * lead.girth);
      if (c.prey && !c.loaded && d < 1.1) {
        c.loaded = true;
        this.onSnatch(c.prey);
        c.prey = null;
      } else if (c.loaded && d < 1.6 * k) {
        c.loaded = false;
        c.wait = 0.15;
        this.onFetch(this.w.set(c.at.x, heightAt(c.at.x, c.at.z) + 2 * k, c.at.z));
      }
      c.stride += (c.pace / k) * 2.3 * dt;
      const run = Math.min(1, c.pace / 5);
      this.w.set(c.at.x, heightAt(c.at.x, c.at.z) + Math.abs(Math.sin(c.stride)) * 0.16 * run * k, c.at.z);
      this.q.setFromAxisAngle(UP, c.yaw).multiply(this.r.setFromEuler(this.e.set(run * 0.22, 0, Math.sin(c.stride) * 0.1 * run + Math.sin(time * 3 + i) * 0.03)));
      this.m.compose(this.w, this.q, this.s.setScalar(k * 0.8));
      this.body.place(i, this.m);
      for (const s of [0, 1]) this.leg.place(i * 2 + s, this.n.makeRotationX(Math.sin(c.stride + s * Math.PI) * 0.95 * run).setPosition(s ? 0.18 : -0.18, 0.78, 0).premultiply(this.m));
      if (c.loaded) this.haul.place(hauled++, this.n.makeRotationY(i * 1.3).setPosition(0, 2.16, 0.1).premultiply(this.m));
    });
    this.body.show(this.scouts.length);
    this.leg.show(this.scouts.length * 2);
    this.haul.show(hauled);
  }

  private r = new THREE.Quaternion();
  private e = new THREE.Euler();
  /** Pose un engin sur la pente : position dans `w`, assiette dans `q`. */
  private settle(p: THREE.Vector3, yaw: number, k: number) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const h = (a: number, b: number) => heightAt(p.x + (sin * a + cos * b) * k, p.z + (cos * a - sin * b) * k);
    const [f, b, r, l] = [h(1, 0), h(-1, 0), h(0, 0.7), h(0, -0.7)];
    this.w.set(p.x, (f + b + r + l) / 4, p.z);
    this.q.setFromAxisAngle(UP, yaw).multiply(this.r.setFromEuler(this.e.set(-Math.atan2(f - b, 2 * k), 0, Math.atan2(r - l, 1.4 * k))));
  }
}

interface Tinker {
  at: THREE.Vector3;
  yaw: number;
  stride: number;
  /** Secondes de travail restantes ; il marche sinon. */
  work: number;
  beat: number;
  /** D'une tôle à l'autre, elle se détend et saute : départ, arrivée, avancée (1 : posée). */
  from: THREE.Vector3;
  over: THREE.Vector3;
  hop: number;
  /** Les appuis qui la mènent où elle va, le prochain en tête. */
  way: number[];
  node: number;
}

/** Les rafistoleurs : des araignées de fer aimantées qui courent sur la coque et tapent sur tout. */
export class Tinkers {
  readonly group = new THREE.Group();
  private all: Tinker[];
  private body: Swarm;
  private legs: Swarm;
  private hammer: Swarm;
  private m = new THREE.Matrix4();
  private n = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private v = new THREE.Vector3();

  /** Le relevé qu'elles suivent ; quand il change, elles se reposent au plus près. */
  private map: Footing['nodes'] | null = null;
  /** Appuis assez larges pour leurs six pattes, et la taille qui les y fait tenir. */
  private wide = new Set<number>();
  private berths: number[] = [];
  private k = 1;

  /** Elles courent là où l'équipage tient debout : sur de la vraie tôle, relevée par `Footing`. */
  constructor(private footing: Footing, private full: number, private met: (x: number, y: number, z: number, r: number) => boolean, count = 4) {
    this.body = new Swarm(this.group, count, 21, (b) => {
      b.add(new THREE.SphereGeometry(0.34, 14, 8).scale(1, 0.62, 1.15), MINIUM, [0, 0.42, 0]);
      b.cyl(0.36, 0.36, 0.05, IRON, [0, 0.38, 0], 'y', 14);
      b.shine(new THREE.SphereGeometry(0.1, 10, 8), '#ffb03a', 3.4, [0, 0.46, 0.36]);
      b.cyl(0.13, 0.13, 0.08, BRASS, [0, 0.46, 0.33], 'z', 10);
      // Sa clé de remontage.
      b.cyl(0.03, 0.03, 0.24, STEEL, [0, 0.48, -0.44], 'z', 6);
      for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.09, 0.03, 5, 12), BRASS, [s * 0.09, 0.48, -0.56], [0, 0, 0]);
    });
    this.legs = new Swarm(this.group, count * 2, 22, (b) => {
      // Trois pattes sur six ; l'autre moitié marche à contretemps.
      for (const a of [0.5, 2.6, 4.7]) {
        const [x, z] = [Math.sin(a), Math.cos(a)];
        b.beam([x * 0.26, 0.42, z * 0.26], [x * 0.62, 0.62, z * 0.62], 0.06, YELLOW, true);
        b.beam([x * 0.62, 0.62, z * 0.62], [x * 0.78, 0, z * 0.78], 0.05, IRON, true);
        b.cyl(0.09, 0.1, 0.05, DARK, [x * 0.78, 0.03, z * 0.78], 'y', 8);
      }
    });
    this.hammer = new Swarm(this.group, count, 23, (b) => {
      b.beam([0, 0, 0], [0, 0, 0.5], 0.05, STEEL, true);
      b.box(0.3, 0.14, 0.14, CASTING, [0, 0, 0.52]);
    });
    this.all = Array.from({ length: count }, (_, i) => ({ at: new THREE.Vector3(), yaw: i, stride: i, work: 0, beat: i * 0.13, from: new THREE.Vector3(), over: new THREE.Vector3(), hop: 1, way: [], node: -1 }));
  }

  /** Un appui au hasard, au jour ; -1 s'il n'y en a pas. */
  private spot() {
    const { berths, footing: { nodes } } = this;
    for (let i = 0; i < 12; i++) {
      const n = berths[Math.floor(Math.random() * berths.length)];
      if (nodes[n] && !nodes[n].shut) return n;
    }
    return -1;
  }

  /** De la tôle sous chaque patte, rien contre le ventre. Sur un petit pont, des araignées plus petites. */
  private measure() {
    const { footing: f, wide } = this;
    for (const size of [1, 0.8, 0.62, 0.48]) {
      const k = (this.k = this.full * size);
      wide.clear();
      f.nodes.forEach((o, n) => {
        if (o.shut || !o.open || !f.clear(o.x, o.z, o.y + 0.3 * k, o.y + 0.7 * k, 0.72 * k)) return;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          if (Number.isNaN(f.floor(o.x + Math.sin(a) * 0.72 * k, o.z + Math.cos(a) * 0.72 * k, o.y, 0.12 * k))) return;
        }
        wide.add(n);
      });
      if (wide.size >= 14) break;
    }
    this.berths = [...wide];
  }

  /** Va ailleurs : à pattes s'il y a un chemin, sinon d'un bond si c'est tout près. */
  private roam(t: Tinker) {
    const { footing: f, k } = this;
    for (let i = 0; i < 4; i++) {
      const n = this.spot();
      if (n < 0) return;
      const o = f.nodes[n];
      const path = f.path(t.node, n);
      if (path?.every((q) => this.wide.has(q) || q === t.node)) t.way = path.slice(1);
      else if (Math.hypot(o.x - t.at.x, o.y - t.at.y, o.z - t.at.z) < 5 * k) this.leap(t, n);
      else continue;
      return;
    }
    t.work = 1;
  }

  private leap(t: Tinker, n: number) {
    const o = this.footing.nodes[n];
    t.from.copy(t.at);
    t.over.set(o.x, o.y, o.z);
    t.yaw = Math.atan2(o.x - t.at.x, o.z - t.at.z);
    t.node = n;
    t.hop = 0;
  }

  update(dt: number, busy: boolean, spark: (p: THREE.Vector3) => void) {
    const { footing: f } = this;
    if (f.nodes !== this.map) this.measure();
    const { k } = this;
    this.group.visible = this.berths.length > 0;
    if (f.nodes !== this.map) {
      // Nouveau relevé : chacune retrouve de la tôle sous elle.
      const first = !this.map;
      this.map = f.nodes;
      for (const t of this.all) {
        t.way = [];
        t.node = first ? this.spot() : f.nearest(t.at.x, t.at.y, t.at.z, (n) => this.wide.has(n));
        const o = f.nodes[t.node];
        if (!o) continue;
        if (first || t.hop < 1) t.at.set(o.x, o.y, o.z), (t.hop = 1);
        else if (Math.hypot(o.x - t.at.x, o.y - t.at.y, o.z - t.at.z) > 0.1 * k) this.leap(t, t.node);
      }
    }
    this.all.forEach((t, i) => {
      if (t.hop < 1) {
        // Toujours sur du fer, ou franchement en l'air entre deux.
        const high = Math.abs(t.over.y - t.from.y);
        t.hop = Math.min(1, t.hop + dt / (0.28 + 0.07 * (high / k)));
        t.at.lerpVectors(t.from, t.over, t.hop);
        // Elle passe par-dessus l'arête, jamais à travers.
        t.at.y = Math.max(t.from.y, t.over.y) + 0.45 * k - (0.45 * k + (t.hop < 0.5 ? Math.max(0, t.over.y - t.from.y) : Math.max(0, t.from.y - t.over.y))) * (2 * t.hop - 1) ** 2;
      } else if (t.work > 0) {
        t.work -= dt * (busy ? 0.7 : 1);
        const before = t.beat;
        t.beat += dt * (busy ? 4.4 : 2.6);
        if (Math.floor(before) !== Math.floor(t.beat)) spark(this.v.set(t.at.x + Math.sin(t.yaw) * 0.8 * k, t.at.y + 0.1 * k, t.at.z + Math.cos(t.yaw) * 0.8 * k));
        if (t.work <= 0) this.roam(t);
      } else if (f.nodes[t.node]) {
        const next = f.nodes[t.way[0]];
        if (f.nodes[t.node].shut || next?.shut) {
          // Quelque chose passe par ici : elle saute à côté.
          t.way = [];
          const n = f.nearest(t.at.x, t.at.y, t.at.z, (o) => this.wide.has(o));
          if (n >= 0) this.leap(t, n);
        } else if (!next) t.work = 1.6 + Math.random() * 2.6;
        else if (this.met(next.x, next.y, next.z, 0.75 * k) || this.all.some((o) => o !== t && o.at.distanceTo(t.over.set(next.x, next.y, next.z)) < Math.min(1.5 * k, o.at.distanceTo(t.at)))) {
          // Quelqu'un devant : elle tape là où elle est, puis repart ailleurs.
          t.way = [];
          t.work = 0.8;
        } else if (Math.abs(next.y - t.at.y) > 0.3 * k) this.leap(t, t.way.shift()!);
        else {
          const [dx, dz] = [next.x - t.at.x, next.z - t.at.z];
          const d = Math.hypot(dx, dz);
          t.yaw = turnTo(t.yaw, Math.atan2(dx, dz), dt * 8);
          const go = Math.min(d, 2 * k * dt);
          if (d > 1e-4) t.at.x += (dx / d) * go, t.at.z += (dz / d) * go;
          const y = f.floor(t.at.x, t.at.z, t.at.y, 0.3 * k);
          if (!Number.isNaN(y)) t.at.y += (y - t.at.y) * Math.min(1, dt * 18);
          if (d - go < 1e-3) t.node = t.way.shift()!;
          t.stride += dt * 15;
        }
      }
      this.q.setFromAxisAngle(UP, t.yaw);
      this.m.compose(t.at, this.q, this.s.setScalar(k));
      this.body.place(i, this.n.makeTranslation(0, Math.abs(Math.sin(t.stride)) * 0.05, 0).premultiply(this.m));
      for (const s of [0, 1]) this.legs.place(i * 2 + s, this.n.makeRotationY(s * Math.PI + Math.sin(t.stride + s * Math.PI) * 0.22).setPosition(0, Math.max(0, Math.cos(t.stride + s * Math.PI)) * (t.work > 0 ? 0 : 0.1), 0).premultiply(this.m));
      const lift = t.work > 0 ? (1 - (t.beat % 1)) ** 0.6 : 0.7;
      this.hammer.place(i, this.n.makeRotationX(0.55 - lift * 1.5).setPosition(0, 0.52, 0.28).premultiply(this.m));
    });
    this.body.show(this.all.length);
    this.legs.show(this.all.length * 2);
    this.hammer.show(this.all.length);
  }
}
