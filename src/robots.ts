import * as THREE from 'three';
import { YELLOW } from './chassis';
import type { Footing } from './crew/footing';
import { BRASS, CHROME, gear, RUBBER, TOOTH } from './machinery';
import { grit } from './materials';
import { DARK, IRON, matte, metal, placed, RUSTY, type Batch, type V3 } from './parts';
import { Pilot, type Handling } from './pilot';
import { BURNT, CASTING, links, MINIUM, STEEL, ZINC } from './relics';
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
    // Un engin de chantier volé : tout y est de travers et rien ne se répond d'un côté à l'autre, sinon on y voit un visage.
    this.hull = new Swarm(this.group, PUPS, 11, (b) => {
      b.box(1, 0.05, 1.9, RUSTY, [0, 0.62, -0.1]);
      b.cyl(0.35, 0.35, 1.3, MINIUM, [-0.2, 1, -0.2], 'z', 18);
      for (const z of [-0.62, 0.16]) b.cyl(0.375, 0.375, 0.07, IRON, [-0.2, 1, z], 'z', 18);
      for (const s of [-1, 1]) {
        b.beam([s * 0.5, 0.5, 0.3], [s * 0.62, 0.42, 1.35], 0.1, s > 0 ? YELLOW : RUSTY);
        b.box(0.1, 0.2, 1.9, CASTING, [s * 0.44, 0.5, -0.1]);
      }
      // Le moteur, à nu, d'un seul côté.
      b.box(0.3, 0.36, 0.72, DARK, [0.34, 0.84, 0.04]);
      for (const z of [-0.16, 0.18]) b.cyl(0.1, 0.11, 0.26, BURNT, [0.34, 1.13, z], 'y', 14);
      // Le tablier blindé, en biais, monté comme on a pu.
      const apron = placed([0.05, 0.98, 0.68], [-0.44, 0.17, 0.08]);
      b.at(apron, () => {
        b.box(1.08, 0.82, 0.05, YELLOW, [0, 0, 0]);
        b.box(0.36, 0.24, 0.03, DARK, [-0.22, -0.17, 0.03]);
        b.light(0.31, 0.19, 0.02, '#ff4a12', 1.8, [-0.22, -0.17, 0.045]);
        // La porte du foyer, entrouverte.
        b.at(placed([-0.41, -0.17, 0.06], [0, -0.62, 0.04]), () => b.box(0.38, 0.27, 0.035, CASTING, [0.19, 0, 0.01]));
      });
      // Un seul phare, au bout d'un bras tordu.
      b.tube([[0.5, 0.72, 0.46], [0.7, 1.08, 0.56], [0.57, 1.42, 0.42], [0.7, 1.66, 0.5]], [0.028], IRON, 14, 7);
      b.at(placed([0.71, 1.7, 0.56], [0.2, 0.42, 0.16]), () => {
        b.cyl(0.125, 0.07, 0.17, DARK, [0, 0, 0], [Math.PI / 2, 0, 0], 16);
        b.shine(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 16), '#ffd28a', 1.8, [0, 0, 0.08], [Math.PI / 2, 0, 0]);
      });
      // La cabine : un poste ouvert, une tôle d'équipe, un toit qui penche.
      b.box(0.05, 0.62, 0.66, worn(team), [0.5, 1.4, -0.64], [0, 0.05, -0.06]);
      b.box(0.72, 0.44, 0.05, worn(team), [0.14, 1.3, -0.98], [0.06, 0, 0.03]);
      b.box(0.6, 0.3, 0.04, RUSTY, [0.18, 1.1, -0.3], [0, 0, -0.07]);
      for (const [x, z, h] of [[-0.18, -0.3, 1.02], [0.46, -0.28, 0.9], [-0.18, -0.94, 0.98], [0.48, -0.96, 0.86]]) b.beam([x, 0.98, z], [x + 0.03, 0.98 + h, z - 0.03], 0.05, IRON);
      b.box(0.92, 0.05, 0.92, RUSTY, [0.14, 1.94, -0.64], [0.13, 0.12, -0.13]);
      // L'échappement coudé, et une potence de levage à l'arrière gauche.
      b.tube([[-0.24, 1.3, 0.24], [-0.27, 1.75, 0.22], [-0.32, 2.12, 0.2], [-0.52, 2.26, 0.14]], [0.085, 0.08, 0.08, 0.1], BURNT, 16, 12);
      b.beam([-0.42, 0.66, -0.98], [-0.66, 2.34, -0.42], 0.09, YELLOW);
      b.beam([0.3, 1.94, -0.95], [0.4, 2.8, -1.06], 0.03, IRON, true);
      b.box(0.02, 0.26, 0.4, worn(team), [0.4, 2.64, -1.26], [0.1, 0, 0]);
      b.trim((k) => {
        k.at(apron, () => {
          // Rapiécé, tordu, mangé au coin.
          k.box(0.5, 0.4, 0.035, { ...RUSTY, p: -0.05 }, [0.26, 0.15, 0.035], [0, 0, -0.09]);
          k.box(0.3, 0.5, 0.03, { ...ZINC, p: -0.04 }, [-0.34, 0.2, 0.03], [0, 0, 0.13]);
          k.box(1.14, 0.07, 0.09, IRON, [0.01, -0.42, 0.02], [0, 0, 0.02]);
          k.box(0.06, 0.8, 0.07, IRON, [0.05, 0, 0.05], [0, 0, 0.05]);
          for (const y of [-0.08, -0.26]) k.cyl(0.02, 0.02, 0.07, STEEL, [-0.41, y, 0.065], 'y', 8);
          links(k, [0.12, -0.36, 0.08], [0.5, -0.3, 0.08], 0.12, 0.055);
        });
        // Les vérins du rouleau, et le radiateur du moteur.
        for (const s of [-1, 1]) {
          k.cyl(0.05, 0.05, 0.36, CASTING, [s * 0.57, 0.68, 0.6], [1.05, 0, 0], 12);
          k.cyl(0.028, 0.028, 0.5, CHROME, [s * 0.59, 0.57, 0.92], [1.2, 0, 0], 10);
        }
        for (let i = 0; i < 7; i++) k.box(0.02, 0.3, 0.05, IRON, [0.22 + i * 0.04, 0.86, 0.43]);
        for (let i = 0; i < 4; i++) for (const z of [-0.16, 0.18]) k.cyl(0.135, 0.135, 0.015, ZINC, [0.34, 1.06 + i * 0.05, z], 'y', 14);
        k.tube([[0.34, 1.26, 0.18], [0.4, 1.42, 0.1], [0.42, 1.34, -0.2], [0.34, 1.26, -0.16]], [0.03], BRASS, 14, 8);
        k.tube([[0.46, 0.94, 0.3], [0.64, 0.9, 0.05], [0.6, 1.04, -0.4], [0.42, 1.1, -0.8]], [0.03], RUBBER, 16, 8);
        k.tube([[-0.5, 1.14, 0.3], [-0.62, 1, 0], [-0.58, 0.86, -0.5], [-0.46, 0.7, -0.9]], [0.034], BURNT, 16, 8);
        // Des tôles sur la chaudière, son dôme, sa soupape.
        for (const [a, z, w] of [[-0.9, 0, 0.36], [-1.9, -0.45, 0.4], [-0.2, -0.36, 0.3]]) k.box(w, 0.025, 0.36, { ...(z ? ZINC : RUSTY), p: -0.045 }, [-0.2 + Math.sin(a) * 0.36, 1 + Math.cos(a) * 0.36, z], [0, 0, -a]);
        k.cyl(0.1, 0.13, 0.16, CASTING, [-0.22, 1.4, -0.14], 'y', 14);
        k.cyl(0.02, 0.02, 0.2, BRASS, [-0.13, 1.5, -0.14], 'y', 8);
        // La grille du phare. Là où était l'autre : un moignon et ses fils.
        k.at(placed([0.71, 1.7, 0.56], [0.2, 0.42, 0.16]), () => { for (const x of [-0.045, 0.045]) k.box(0.012, 0.24, 0.014, IRON, [x, 0, 0.1]); k.box(0.24, 0.012, 0.014, IRON, [0, 0, 0.1]); });
        k.tube([[-0.46, 0.8, 0.42], [-0.56, 1.02, 0.5], [-0.5, 1.12, 0.54]], [0.028], RUSTY, 8, 7);
        for (const [x, y] of [[-0.62, 0.94], [-0.53, 0.88]]) k.tube([[-0.5, 1.12, 0.54], [x, 1.14, 0.58], [x - 0.02, y, 0.6]], [0.008], RUBBER, 8, 5);
        // La lampe tempête, à un crochet de la cabine.
        k.beam([-0.16, 1.8, -0.3], [-0.42, 1.84, -0.26], 0.02, IRON, true);
        for (const y of [1.46, 1.66]) k.cyl(0.055, 0.065, 0.035, BRASS, [-0.42, y, -0.26], 'y', 10);
        for (const a of [0, 2.1, 4.2]) k.beam([-0.42 + Math.cos(a) * 0.055, 1.46, -0.26 + Math.sin(a) * 0.055], [-0.42 + Math.cos(a) * 0.055, 1.66, -0.26 + Math.sin(a) * 0.055], 0.01, IRON, true);
        k.beam([-0.42, 1.68, -0.26], [-0.42, 1.84, -0.26], 0.01, IRON, true);
        // Le siège, deux leviers, un marchepied.
        k.box(0.3, 0.06, 0.28, RUBBER, [0.16, 1.2, -0.7]);
        k.box(0.3, 0.3, 0.05, RUBBER, [0.16, 1.38, -0.86], [-0.16, 0, 0]);
        for (const x of [0.04, 0.16]) k.beam([x, 1.02, -0.42], [x + 0.02, 1.46, -0.46 - x], 0.02, STEEL, true);
        for (let i = 0; i < 2; i++) k.box(0.05, 0.03, 0.3, IRON, [0.6, 0.5 + i * 0.22, -0.62]);
        // Le câble de la potence, sa poulie, son croc.
        k.cyl(0.08, 0.08, 0.05, CASTING, [-0.66, 2.32, -0.4], 'x', 14);
        k.beam([-0.66, 2.32, -0.32], [-0.66, 1.34, -0.32], 0.014, IRON, true);
        k.beam([-0.66, 2.34, -0.46], [-0.4, 0.78, -1.02], 0.014, IRON, true);
        k.add(new THREE.TorusGeometry(0.06, 0.018, 6, 12, 4.4), STEEL, [-0.66, 1.27, -0.32], [0, 1.57, 0.6]);
        // Ce qu'ils ont ramassé : pelle, pioche, bidons sanglés, un rouleau de câble.
        k.beam([-0.6, 0.72, 0.36], [-0.62, 0.86, -0.86], 0.03, matte('#5b432b'), true);
        k.box(0.03, 0.22, 0.26, STEEL, [-0.6, 0.7, 0.46], [0.12, 0, 0]);
        k.beam([-0.56, 0.6, 0.1], [-0.58, 0.68, -0.9], 0.028, matte('#6a5236'), true);
        k.box(0.03, 0.42, 0.05, IRON, [-0.58, 0.69, -0.9], [0.2, 0, 0]);
        k.box(0.13, 0.32, 0.24, MINIUM, [0.6, 1.02, -0.36], [0, 0.06, 0]);
        k.cyl(0.12, 0.12, 0.34, ZINC, [0.18, 0.8, -1.06], 'x', 14);
        k.add(new THREE.TorusGeometry(0.15, 0.04, 7, 16), RUBBER, [-0.3, 1.2, -0.92], [0.2, 0, 0]);
      });
      b.shine(new THREE.CylinderGeometry(0.036, 0.036, 0.15, 8), '#ff9a3a', 1, [-0.42, 1.56, -0.26]);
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
    // Le ferrailleur : un treuil de chantier sur deux jambes. Ni tête ni face : un bloc-moteur, un tambour de câble, deux bras de pelle dépareillés.
    this.body = new Swarm(this.group, 3, 14, (b) => {
      b.cyl(0.13, 0.13, 0.46, CASTING, [0, 0.8, 0], 'x', 14);
      b.box(0.4, 0.44, 0.3, DARK, [0.03, 1.12, -0.02], [0.1, 0, 0.05]);
      b.cyl(0.13, 0.13, 0.5, MINIUM, [-0.02, 1.2, -0.29], 'x', 14);
      // Le tambour, en bas devant, décalé.
      b.cyl(0.1, 0.1, 0.3, IRON, [-0.06, 0.94, 0.25], 'x', 14);
      for (const x of [-0.21, 0.09]) b.cyl(0.16, 0.16, 0.025, RUSTY, [x, 0.94, 0.25], 'x', 18);
      // Une tôle pour tout garde-corps, et une lampe de mineur sur l'épaule.
      b.box(0.34, 0.36, 0.03, YELLOW, [0.1, 1.25, 0.19], [-0.32, 0.22, 0.12]);
      b.at(placed([-0.3, 1.44, 0.14], [0.35, -0.3, 0]), () => {
        b.cyl(0.065, 0.045, 0.1, BRASS, [0, 0, 0], [Math.PI / 2, 0, 0], 14);
        b.shine(new THREE.SphereGeometry(0.036, 8, 6), '#ffc777', 1.7, [0, 0, 0.045]);
      });
      b.tube([[0.14, 1.32, -0.1], [0.17, 1.56, -0.16], [0.12, 1.66, -0.3]], [0.036, 0.034, 0.042], BURNT, 10, 9);
      b.at(placed([0.27, 1.06, -0.04], [0, Math.PI / 2, 0]), () => gear(b, 0.17, 0.05, 11, STEEL, [0, 0, 0]));
      for (const s of [-1, 1]) {
        // Un bras en profilé, l'autre en deux plats jumelés.
        const [p, e, h]: V3[] = [[s * 0.32, 1.16, 0], [s * 0.52, 1.6, 0.14], [s * 0.26, 1.95, 0.1]];
        if (s > 0) {
          b.beam(p, e, 0.1, RUSTY);
          b.beam(e, h, 0.08, YELLOW);
        } else for (const o of [-0.045, 0.045]) {
          b.beam([p[0], p[1], p[2] + o], [e[0], e[1], e[2] + o], 0.045, STEEL);
          b.beam([e[0], e[1], e[2] + o], [h[0], h[1], h[2] + o], 0.04, CASTING);
        }
        b.box(0.12, 0.14, 0.18, s > 0 ? CASTING : RUSTY, [s * 0.25, 2, 0.1], [0, 0, s * 0.3]);
      }
      b.trim((k) => {
        // Les ailettes du bloc, sa culasse, son collecteur.
        for (let i = 0; i < 6; i++) k.box(0.46, 0.014, 0.36, IRON, [0.03, 0.96 + i * 0.055, -0.02], [0.1, 0, 0.05]);
        k.box(0.28, 0.07, 0.2, CASTING, [0.02, 1.37, -0.05], [0.1, 0, 0.05]);
        for (const x of [-0.06, 0.08]) k.cyl(0.016, 0.02, 0.08, BRASS, [x, 1.43, -0.05], 'y', 8);
        k.tube([[-0.16, 1.22, 0.12], [-0.3, 1.1, 0.16], [-0.3, 0.94, 0.02], [-0.18, 0.84, -0.06]], [0.02], RUBBER, 12, 6);
        k.tube([[0.2, 1.28, -0.28], [0.4, 1.34, -0.2], [0.5, 1.5, 0], [0.5, 1.62, 0.1]], [0.018], RUBBER, 14, 6);
        k.tube([[-0.2, 1.28, -0.28], [-0.44, 1.42, -0.16], [-0.6, 1.62, 0.02], [-0.4, 1.86, 0.02]], [0.018], RUBBER, 14, 6);
        // Le câble enroulé, son brin qui remonte vers le bras.
        for (let i = 0; i < 9; i++) k.add(new THREE.TorusGeometry(0.112, 0.014, 5, 16), BURNT, [-0.18 + i * 0.03, 0.94, 0.25], [0, Math.PI / 2, 0]);
        k.beam([-0.1, 1.05, 0.24], [-0.24, 1.9, 0.16], 0.012, IRON, true);
        for (const x of [-0.2, 0.18]) k.cyl(0.14, 0.14, 0.025, IRON, [x, 1.2, -0.29], 'x', 16);
        k.box(0.18, 0.16, 0.03, { ...RUSTY, p: -0.03 }, [0.17, 1.3, 0.2], [-0.32, 0.22, -0.2]);
        // La lampe tient sur un fer plat, sous une visière.
        k.beam([-0.2, 1.3, 0], [-0.3, 1.42, 0.1], 0.03, IRON);
        k.box(0.15, 0.012, 0.13, RUSTY, [-0.3, 1.51, 0.17], [0.4, -0.3, 0]);
        for (const s of [-1, 1]) {
          for (const p of [[0.32, 1.16, 0], [0.52, 1.6, 0.14], [0.26, 1.93, 0.1]] as const) k.cyl(0.062, 0.062, 0.17, CASTING, [s * p[0], p[1], p[2]], 'z', 12), k.cyl(0.026, 0.026, 0.21, CHROME, [s * p[0], p[1], p[2]], 'z', 8);
          // Un vérin par os.
          k.cyl(0.036, 0.036, 0.24, CASTING, [s * 0.5, 1.28, -0.02], [0.16, 0, -s * 0.42], 10);
          k.cyl(0.018, 0.018, 0.44, CHROME, [s * 0.54, 1.38, 0.02], [0.16, 0, -s * 0.42], 8);
        }
        // À droite un grappin à trois griffes, à gauche une cisaille.
        for (const a of [0, 2.1, 4.2]) k.at(placed([0.23, 2.06, 0.1], [0, a, 0]), () => {
          k.box(0.05, 0.16, 0.035, TOOTH, [0, 0.05, 0.1], [0.5, 0, 0]);
          k.box(0.04, 0.13, 0.03, TOOTH, [0, 0.17, 0.1], [-0.6, 0, 0]);
        });
        k.box(0.03, 0.3, 0.1, STEEL, [-0.18, 2.18, 0.1], [0, 0, -0.32]);
        k.box(0.035, 0.24, 0.09, TOOTH, [-0.29, 2.16, 0.1], [0, 0, 0.24]);
        k.box(0.16, 0.2, 0.1, matte('#4a3a28'), [-0.26, 0.86, -0.2], [0, 0.3, 0.1]);
        links(k, [0.2, 0.84, 0.16], [0.24, 0.62, 0.12], 0.03, 0.04);
      });
    });
    this.leg = new Swarm(this.group, 6, 15, (b) => {
      // Deux flasques découpées et un vérin entre elles : une patte de pelleteuse, pas un tuyau.
      for (const x of [-0.055, 0.055]) {
        b.beam([x, 0.02, 0], [x, -0.38, 0.1], 0.1, RUSTY);
        b.beam([x * 0.7, -0.38, 0.1], [x * 0.7, -0.7, 0], 0.075, STEEL);
      }
      b.box(0.2, 0.06, 0.32, CASTING, [0, -0.74, 0.05]);
      b.trim((k) => {
        for (const [y, z, r] of [[0, 0, 0.085], [-0.38, 0.1, 0.075], [-0.69, 0, 0.055]]) {
          k.cyl(r, r, 0.17, CASTING, [0, y, z], 'x', 14);
          k.cyl(r * 0.42, r * 0.42, 0.23, CHROME, [0, y, z], 'x', 8);
        }
        k.cyl(0.036, 0.036, 0.22, CASTING, [0, -0.14, -0.08], [-0.12, 0, 0], 10);
        k.cyl(0.018, 0.018, 0.34, CHROME, [0, -0.34, -0.04], [-0.3, 0, 0], 8);
        k.tube([[0.08, 0, -0.06], [0.13, -0.2, -0.04], [0.11, -0.42, 0.04], [0.06, -0.62, -0.03]], [0.014], RUBBER, 12, 6);
        k.box(0.16, 0.2, 0.025, { ...ZINC, p: -0.03 }, [0.01, -0.53, 0.11], [0.28, 0, 0.06]);
        // Une semelle crantée, un orteil de godet qui manque.
        for (const x of [-0.07, 0.01]) k.box(0.05, 0.045, 0.14, TOOTH, [x, -0.755, 0.26], [0.22, 0, 0]);
        for (const z of [-0.06, 0.06, 0.16]) k.box(0.22, 0.04, 0.03, IRON, [0, -0.78, z]);
        k.box(0.09, 0.04, 0.12, TOOTH, [0, -0.75, -0.14], [-0.2, 0, 0]);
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
    // Un établi qui marche : une plaque, un moteur, une bobine d'aimant, une bouteille. La lampe est au bout d'une perche, sur le côté.
    this.body = new Swarm(this.group, count, 21, (b) => {
      b.cyl(0.35, 0.3, 0.09, RUSTY, [0, 0.4, 0], 'y', 8);
      b.cyl(0.17, 0.17, 0.12, BURNT, [0.02, 0.31, 0], 'y', 16);
      b.box(0.24, 0.17, 0.3, MINIUM, [-0.1, 0.52, -0.06], [0, 0.2, 0]);
      b.cyl(0.055, 0.055, 0.36, ZINC, [0.16, 0.51, -0.08], 'z', 12);
      b.box(0.36, 0.17, 0.025, YELLOW, [0.03, 0.5, 0.3], [-0.5, 0.1, 0.09]);
      b.tube([[0.2, 0.44, 0.16], [0.31, 0.58, 0.2], [0.25, 0.69, 0.28]], [0.014], IRON, 10, 6);
      b.shine(new THREE.SphereGeometry(0.03, 8, 6), '#ffb45a', 1.7, [0.25, 0.68, 0.33]);
      b.trim((k) => {
        k.cyl(0.055, 0.03, 0.08, BRASS, [0.25, 0.69, 0.3], [1.35, 0, 0], 12);
        for (let i = 0; i < 5; i++) k.cyl(0.18, 0.18, 0.01, BRASS, [0.02, 0.265 + i * 0.022, 0], 'y', 16);
        for (let i = 0; i < 5; i++) k.box(0.27, 0.012, 0.33, IRON, [-0.1, 0.46 + i * 0.032, -0.06], [0, 0.2, 0]);
        k.tube([[-0.14, 0.6, -0.16], [-0.17, 0.7, -0.24], [-0.12, 0.7, -0.36]], [0.022], BURNT, 8, 8);
        k.tube([[0.16, 0.52, 0.1], [0.12, 0.62, 0.2], [0.02, 0.56, 0.24], [0, 0.48, 0.26]], [0.013], RUBBER, 12, 6);
        for (const z of [-0.18, 0.02]) k.cyl(0.062, 0.062, 0.02, IRON, [0.16, 0.51, z], 'z', 12);
        for (const [x, r] of [[-0.03, 0.2], [0.03, -0.15]]) k.beam([x, 0.46, -0.3], [x + r * 0.3, 0.72, -0.36], 0.018, x > 0 ? STEEL : matte('#5b432b'), true);
        k.box(0.17, 0.1, 0.02, { ...RUSTY, p: -0.02 }, [0.12, 0.52, 0.315], [-0.5, 0.1, -0.2]);
      });
    });
    this.legs = new Swarm(this.group, count * 2, 22, (b) => {
      // Trois pattes sur six ; l'autre moitié marche à contretemps.
      for (const a of [0.5, 2.6, 4.7]) {
        const [x, z] = [Math.sin(a), Math.cos(a)];
        b.beam([x * 0.26, 0.4, z * 0.26], [x * 0.62, 0.62, z * 0.62], 0.055, a > 4 ? YELLOW : RUSTY);
        b.beam([x * 0.62, 0.62, z * 0.62], [x * 0.78, 0.05, z * 0.78], 0.045, STEEL);
        b.cyl(0.075, 0.1, 0.05, DARK, [x * 0.78, 0.03, z * 0.78], 'y', 12);
        b.trim((k) => {
          k.at(placed([0, 0, 0], [0, a, 0]), () => {
            for (const [y, d] of [[0.4, 0.27], [0.62, 0.62], [0.07, 0.775]]) k.cyl(0.034, 0.034, 0.085, CASTING, [0, y, d], 'x', 10);
            k.cyl(0.018, 0.018, 0.3, CHROME, [0, 0.42, 0.5], [0.9, 0, 0], 8);
          });
        });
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
