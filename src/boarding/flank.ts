import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FAB } from '../crew/fabric';
import { faded } from '../crew/dye';
import { Sculpt, stuff, type Ring, type Stuff } from '../crew/sculpt';
import { glow, grit, WIND } from '../materials';
import type { V3 } from '../parts';
import { seeded } from '../random';
import type { Stage } from '../stage';
import type { Floor } from './events';
import { FLOOR, layout, type Platform } from './floor';
import { Links } from './links';
import { plating, sheet } from './plating';
import { bare, barrel, bollard, bolt, brass, cagelamp, cast, coil, crate, DARKS, flange, gauge, grating, handwheel, plate, railing, sandbag, screen } from './props';

/** Du cuivre noirci par la suie. */
const PIPE = brass('#4d3022', 0.7);
const clamp = THREE.MathUtils.clamp;
/** Un bonhomme, en mètres : tout est dessiné à cette taille, puis mis à celle de la machine. */
const MAN = 1.7;

/** Le volant : son inclinaison, la racine de sa tige sur la bouteille, sa longueur, son rayon. En mètres, depuis le pied de la vanne. */
const HELM = (() => {
  const [tilt, off, root] = [1.08, 0.62, [0.04, 0.95]];
  return { tilt, off, root, r: 0.31, at: [root[0] + Math.sin(tilt) * off, root[1] + Math.cos(tilt) * off] } as const;
})();
/** Le manomètre de la vanne. */
const DIAL: V3 = [0.02, 1.76, 0.0];
const [q0, q1] = [new THREE.Vector3(), new THREE.Vector3()];

/** Le volant d'une vanne, dans le monde : son centre, l'axe vers celui qui le tient, sa droite, le haut, et de combien il a tourné. */
export interface Rim {
  at: THREE.Vector3;
  out: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  r: number;
  /** Un mètre d'homme, dans le monde. */
  u: number;
  turn: number;
  speed: number;
  /** Où l'on se tient pour le tourner, et d'où on le regarde. */
  stand: THREE.Vector3;
  eye: THREE.Vector3;
}
export const rim = (): Rim => ({ at: new THREE.Vector3(), out: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), r: 1, u: 1, turn: 0, speed: 0, stand: new THREE.Vector3(), eye: new THREE.Vector3() });

/** Une forme taillée, prête à poser. */
function solid(draw: (s: Sculpt) => void, scale: number, cells = 1) {
  const s = new Sculpt();
  draw(s);
  const m = s.mesh(grit, cells);
  m.scale.setScalar(scale);
  return m;
}

/**
 * Le flanc rabattu d'une machine. Deux morceaux : la cloison, poussée hors de la caisse par quatre bras,
 * et le plancher, articulé au pied de la cloison, qui tombe comme un pont-levis au bout de ses chaînes.
 */
export class Flank {
  readonly root = new THREE.Group();
  private frame = new THREE.Group();
  private leaf = new THREE.Group();
  private wheel: THREE.Object3D;
  private helm = new THREE.Group();
  private needle: THREE.Object3D;
  /** Le volant est lourd : il résiste, puis il cède. */
  private turn = { speed: 0, goal: 0, since: 9, at: 0 };
  private dial = { at: 0, speed: 0 };
  private wide = false;
  private chains: { mesh: THREE.Mesh; links: Links }[] = [];
  private deck: THREE.MeshStandardMaterial;
  private nozzle = new THREE.Vector3();
  private down = false;

  /** `out` : ce qu'il y a de vide entre le milieu de la machine et la cloison. */
  constructor(private floor: Floor, team: string, private out: number, seed = 0) {
    const u = floor.tall / MAN;
    const [long, deep, gone] = [floor.long / u, floor.deep / u, out / u];
    const { blocks, door, valve, planks } = layout(long, deep, MAN);
    const back = -deep / 2;
    const worn = faded(team, 0.4, 0.4);
    const paint = plate(worn, 0.62);
    // Deux caillebotis, loin des meubles : on voit le vide dessous.
    const holes: [number, number, number, number][] = [[0.45, -0.15 * long, 1.7, -0.035 * long], [back + 1.7, 0.2 * long, back + 2.85, 0.31 * long]];

    // --- La cloison
    this.frame.add(solid((s) => this.wall(s, seeded(311 + seed), long, back, gone, door, valve, paint), u, 3));
    // L'ampoule au-dessus de la porte ; au fond du couloir, la lueur du foyer derrière les fentes de sa porte. Un seul dessin.
    const lights = [bulb(0.055, '#ffb45a', 2.6).translate(back + 0.17, 3.34, door.z)];
    for (let i = 0; i < 4; i++) lights.push(bulb(0.05, '#ff5a1c', 1.1 - i * 0.15).scale(0.2, 0.2, 2.2).translate(back - 0.24 - Math.min(1.5, gone * 0.7) + 0.09, 0.62 + i * 0.075, door.z - 0.12));
    const lamp = new THREE.Mesh(mergeGeometries(lights), glow);
    lamp.scale.setScalar(u);
    this.frame.add(lamp);

    // --- Le plancher. Tout est décalé : l'origine de ce morceau est sur la charnière.
    const tilt = new THREE.Group();
    tilt.position.x = -back * u;
    this.leaf.add(tilt);
    this.deck = plating(long, deep, u, new THREE.Color(faded(team, 0.4, 0.36)), 0.13 + seed * 0.37, blocks, [
      ...planks.map((z): [number, number][] => [[door.x - 0.8, door.z], [door.x + 0.6, door.z * 0.9 + z * 0.1], [deep * 0.12, z * 0.75 + door.z * 0.12], [deep / 2, z]]),
      [[valve.x + 0.9, valve.z + 0.5], [deep * 0.1, planks[0] * 0.8], [deep / 2, planks[0]]],
      [[deep / 2 - 1.9, -0.26 * long], [deep / 2 - 1.8, 0.26 * long]],
    ]);
    const top = new THREE.Mesh(sheet(long, deep, holes), this.deck);
    top.scale.setScalar(u);
    top.receiveShadow = true;
    tilt.add(top);
    tilt.add(solid((s) => {
      const rng = seeded(312 + seed);
      for (const h of holes) grating(s, ...h);
      this.hull(s, long, deep, paint);
      for (const z of planks) for (const e of [-1, 1]) s.at([deep / 2 - 0.16 * MAN, 0, z + e * 0.66 * MAN], [0, rng() * 6, 0], () => bollard(s, rng, 0.62 * MAN, rng() < 0.7));
      for (const e of [-1, 1]) s.at([0, 0, (e * long) / 2 - e * 0.07], [0, Math.PI / 2, 0], () => railing(s, rng, -deep / 2 + 0.55, deep / 2 - 0.7));
      for (const o of blocks) s.at([o.x, 0, o.z], [0, 0, 0], () => {
        if (o.kind === 'ecran') screen(s, rng, o.w, o.h, o.l, paint);
        else if (o.kind === 'caisses') {
          // Une grande caisse, deux petites dessus, une bâche roulée et sanglée.
          crate(s, rng, o.w * 0.98, o.h * 0.58, o.l * 0.98);
          s.at([-o.w * 0.2, o.h * 0.58, o.l * 0.02], [0, 0.05, 0], () => crate(s, rng, o.w * 0.5, o.h * 0.42, o.l * 0.86));
          s.at([o.w * 0.27, o.h * 0.58, -o.l * 0.2], [0, -0.09, 0], () => crate(s, rng, o.w * 0.4, o.h * 0.36, o.l * 0.46, false));
          s.at([o.w * 0.27, o.h * 0.58 + 0.13, o.l * 0.25], [Math.PI / 2, 0, 0.12], () => {
            s.loft([[-0.36, 0.05, 0.05], [-0.34, 0.12, 0.11], [0, 0.135, 0.125], [0.34, 0.12, 0.11], [0.36, 0.05, 0.05]], stuff('#5d5540', FAB.toile, 0.2), 14, 0.035);
            for (const y of [-0.18, 0.17]) s.loft([[y - 0.02, 0.139, 0.129], [y + 0.02, 0.139, 0.129]], stuff('#3a281b', FAB.cuir, 0.4), 14);
          });
        } else if (o.kind === 'futs') {
          s.at([0.01, 0, -0.28 * MAN], [0, 1, 0], () => barrel(s, 0.24 * MAN, o.h * 0.98, plate('#6e2e21', 0.6), 1.3));
          s.at([-0.02, 0, 0.27 * MAN], [0, 2.6, 0], () => barrel(s, 0.24 * MAN, o.h * 0.93, plate('#4c4a45', 0.72), 2.9));
          // Une corde les tient ensemble quand ça tangue.
          const [r, z] = [0.24 * MAN + 0.03, 0.28 * MAN];
          s.run([[r, o.h * 0.52, -z], [r + 0.005, o.h * 0.5, 0], [r, o.h * 0.52, z], [r * 0.7, o.h * 0.53, z + r * 0.72], [0, o.h * 0.53, z + r], [-r * 0.7, o.h * 0.52, z + r * 0.72], [-r, o.h * 0.5, 0], [-r * 0.7, o.h * 0.51, -z - r * 0.72], [0, o.h * 0.52, -z - r], [r * 0.7, o.h * 0.52, -z - r * 0.72]], 0.016, stuff('#7d6742', FAB.corde), 7, 1, true);
        } else this.bottle(s);
      });
      this.mess(s, rng, long, deep, blocks);
    }, u, 3));

    this.nozzle.set(valve.x - back, 1.9 * MAN, valve.z - 0.62 * MAN).multiplyScalar(u);
    // Le volant penche vers celui qui l'empoigne, à hauteur de poitrine.
    this.wheel = solid((s) => handwheel(s, HELM.r, plate('#7a2c1e', 0.55), 0.021), u);
    this.helm.position.set(valve.x - back + HELM.at[0], HELM.at[1], valve.z).multiplyScalar(u);
    this.helm.rotation.z = -HELM.tilt;
    this.helm.add(this.wheel);
    // L'aiguille du manomètre, vraie : elle monte avec la vanne.
    this.needle = solid((s) => {
      s.box(0.004, 0.105, 0.007, stuff('#7c1c10'), [0, 0.032, 0]);
      s.at([0, 0, 0], [0, 0, -Math.PI / 2], () => s.turned([[-0.002, 0.011], [0.004, 0.009]], brass(), 10));
    }, u);
    this.needle.position.set(valve.x - back + DIAL[0] + 0.05, DIAL[1], valve.z + DIAL[2]).multiplyScalar(u);
    this.needle.rotation.order = 'ZXY';
    this.needle.rotation.z = -0.12;
    this.leaf.add(this.helm, this.needle);
    this.leaf.position.x = back * u;
    // Deux chaînes du haut de la cloison au bout du plancher ; elles rentrent dans la cloison quand il se relève.
    const most = Math.hypot(deep * 0.94 + 0.09, FLOOR.wall * 0.88 * MAN);
    for (const e of [-1, 1]) {
      const links = new Links(most);
      links.mesh.scale.setScalar(u);
      links.mesh.position.z = e * floor.long * 0.48;
      this.chains.push({ mesh: links.mesh, links });
    }
    this.root.name = 'flanc';
    this.root.add(this.frame, this.leaf, ...this.chains.map((c) => c.mesh));
  }

  /** La cloison : des tôles de chaudière rivées entre des montants, une bande à la couleur du bord, des tuyaux, une porte. */
  private wall(s: Sculpt, rng: () => number, long: number, back: number, gone: number, door: { z: number }, valve: { z: number }, paint: Stuff) {
    const high = FLOOR.wall * MAN, x = back - 0.24;
    const [low, top] = [high * 0.62, high * 0.86];
    const half = 0.85;
    // De part et d'autre de la porte, d'une seule traite : les rangs de rivets se suivent.
    for (const [a, b] of [[-long / 2, door.z - half], [door.z + half, long / 2]]) {
      s.box(0.12, low, b - a, { ...plate('#4b433c', 0.74), p: 0.78 }, [x, low / 2, (a + b) / 2]);
      s.box(0.13, top - low, b - a, { ...paint, p: 0.5 }, [x + 0.012, (low + top) / 2, (a + b) / 2]);
    }
    s.box(0.13, top - low * 0.8, half * 2, { ...paint, p: 0.5 }, [x + 0.012, (low * 0.8 + top) / 2, door.z]);
    // Le plat rivé qui cache le joint, et la poutre du haut.
    s.box(0.035, 0.16, long, { ...plate('#37322e', 0.72), p: -0.1 }, [x + 0.09, low, 0]);
    s.box(0.3, 0.2, long + 0.3, { ...cast('#35332f', 0.6), p: -0.12 }, [x, high * 0.88, 0]);
    s.box(0.36, 0.025, long + 0.3, DARKS, [x, high * 0.88 + 0.11, 0]);
    // Les montants : une âme, une semelle, des boulons ; aucun n'est tout à fait droit.
    const ribs = Math.max(6, Math.round(long / 2.6));
    for (let i = 0; i <= ribs; i++) {
      const z = -long / 2 + (i / ribs) * long;
      if (Math.abs(z - door.z) < half + 0.2) continue;
      s.at([x, 0, z], [(rng() - 0.5) * 0.008, 0, 0], () => {
        s.box(0.16, top, 0.022, cast('#3b3733', 0.6), [0.12, top / 2, 0]);
        s.box(0.022, top, 0.17, cast('#3b3733', 0.6), [0.205, top / 2, 0]);
        for (let k = 0; k < 9; k++) for (const e of [-1, 1]) bolt(s, [0.216, 0.2 + (k / 8) * (top - 0.4), e * 0.055], 0.0145, [0, 0, -Math.PI / 2]);
        s.box(0.2, 0.03, 0.3, DARKS, [0.14, 0.015, 0]);
      });
    }
    // Des pièces rapportées, boulonnées de travers sur les trous d'hier.
    for (let i = 0; i < 6; i++) {
      const z = (rng() - 0.5) * long * 0.94, y = 0.7 + rng() * 2;
      if (Math.abs(z - door.z) < 1.6 || Math.abs(z - valve.z) < 1) continue;
      s.box(0.018, 0.5 + rng() * 0.6, 0.5 + rng() * 0.7, { ...plate(['#5b3a28', '#4d5250', '#6a5b45'][i % 3], 0.8), p: -0.11 }, [x + 0.07, y, z], [(rng() - 0.5) * 0.18, 0, 0]);
    }
    // La porte par où sort l'équipage : un trou noir, un cadre de fonte, un battant ouvert contre le mur.
    const tall = low * 0.8;
    // Derrière, un couloir de machine : on devine des tuyaux, une échelle, et la lueur du foyer au fond.
    const far = Math.min(1.5, gone * 0.7);
    s.box(0.04, tall + 0.1, half * 2, { ...plate('#1a1613', 0.8), p: -0.12 }, [x - far, tall / 2, door.z]);
    s.box(far, 0.05, half * 2, { ...plate('#1f1a17', 0.8) }, [x - far / 2, tall + 0.03, door.z]);
    s.box(far, 0.05, half * 2, { ...plate('#2a231e', 0.8) }, [x - far / 2, -0.02, door.z]);
    for (const [dz, r] of [[-0.6, 0.09], [-0.36, 0.05], [0.62, 0.07]]) s.run([[x - far + 0.16, 0, door.z + dz], [x - far + 0.16, tall * 0.6, door.z + dz], [x - far + 0.2, tall, door.z + dz * 0.9]], r, r > 0.06 ? plate('#33271f', 0.8) : PIPE, 10);
    for (let i = 0; i < 9; i++) s.bar([x - far + 0.12, 0.25 + i * 0.3, door.z + 0.02], [x - far + 0.12, 0.25 + i * 0.3, door.z + 0.42], 0.014, DARKS, 0.014, 6);
    for (const dz of [0.02, 0.42]) s.bar([x - far + 0.12, 0, door.z + dz], [x - far + 0.12, tall, door.z + dz], 0.018, DARKS, 0.018, 6);
    s.box(0.1, 0.52, 0.42, { ...cast('#2a2725', 0.6), p: -0.08 }, [x - far + 0.03, 0.74, door.z - 0.12]);
    for (const e of [-1, 1]) {
      s.box(far, tall, 0.03, { ...plate('#231d19', 0.8), p: -0.12 }, [x - far / 2, tall / 2, door.z + e * (half - 0.03)]);
      s.box(0.2, tall, 0.13, { ...cast('#45413c', 0.6), p: -0.12 }, [x + 0.04, tall / 2, door.z + e * half]);
    }
    s.box(0.22, 0.17, half * 2 + 0.26, { ...cast('#45413c', 0.6), p: -0.12 }, [x + 0.04, tall, door.z]);
    s.box(0.3, 0.05, half * 2, bare('#6d6a66', 0.6), [x + 0.05, 0.025, door.z]);
    s.at([x + 0.19, 0, door.z + half + 0.02], [0, 0.16, 0], () => {
      s.box(0.05, tall - 0.14, half * 1.9, { ...plate('#574a3b', 0.72), p: -0.1 }, [0, tall / 2, half * 0.95]);
      for (const y of [0.5, tall - 0.5]) s.box(0.03, 0.1, half * 1.7, DARKS, [0.035, y, half * 0.9]);
      s.at([0.09, tall * 0.52, half], [0, 0, -Math.PI / 2], () => handwheel(s, 0.2, bare('#77736d', 0.55)));
    });
    s.at([back - 0.12, 3.42, door.z], [0, 0, 0], () => cagelamp(s));
    // La vapeur qui nourrit la vanne : un gros tuyau calorifugé, ses brides, ses colliers, et le coude qui descend.
    const y = low + 0.36, px = x + 0.34;
    s.run([[px, y, long / 2 - 0.3], [px, y, valve.z + 0.6], [px, y - 0.1, valve.z + 0.18], [px, y - 0.5, valve.z + 0.02], [px, 1.5, valve.z], [px + 0.04, 1.12, valve.z], [px + 0.32, 1.02, valve.z]], 0.105, plate('#6a4f3a', 0.78), 14);
    for (let z = long / 2 - 0.9; z > valve.z + 1; z -= 2.55) {
      s.at([px, y, z], [Math.PI / 2, 0, 0], () => flange(s, 0, 0.17, cast('#45413c', 0.6), 8));
      s.box(0.24, 0.05, 0.06, DARKS, [px - 0.14, y - 0.12, z - 0.7]);
      s.at([px, y, z - 0.7], [Math.PI / 2, 0, 0], () => s.loft([[-0.03, 0.115, 0.115], [0.03, 0.115, 0.115]], DARKS, 14));
    }
    s.at([px, 1.95, valve.z], [0, 0, 0], () => flange(s, 0, 0.17, cast('#45413c', 0.6), 8));
    // Un tuyau de cuivre plus fin, qui ondule.
    s.run(Array.from({ length: 12 }, (_, i): V3 => [x + 0.27, y + 0.32 + Math.sin(i * 2.3) * 0.025, long / 2 - 0.2 - (i / 11) * (long - 0.4)]), 0.034, PIPE, 9);
    for (const z of [-0.42, -0.12, 0.2]) s.at([x + 0.33, 1.85, z * long], [0, 0, 0], () => { s.run([[-0.24, 0.5, 0], [-0.08, 0.5, 0], [0, 0.42, 0], [0, 0.1, 0]], 0.02, PIPE, 8); gauge(s, 0.13); });
    // Ce qu'on accroche au mur : des cordes, des seaux, une gaffe, une hache.
    const hang = (z: number, draw: () => void) => s.at([x + 0.12, 0, z], [0, 0, 0], () => { s.run([[-0.06, 1.95, 0], [0.09, 1.93, 0], [0.12, 1.99, 0]], 0.012, DARKS, 7); draw(); });
    for (const z of [-0.17, 0.02, 0.43]) hang(z * long, () => {
      for (let i = 0; i < 6; i++) s.run(Array.from({ length: 14 }, (_, k): V3 => { const a = (k / 14) * Math.PI * 2; return [0.04 + (i % 3) * 0.026 + Math.sin(a * 2 + i) * 0.006, 1.6 + Math.cos(a) * (0.33 + i * 0.011) - i * 0.006, Math.sin(a) * (0.17 + (i % 4) * 0.012)]; }), 0.0145, stuff(i % 2 ? '#7d6742' : '#6d5a3a', FAB.corde), 6, 1, true);
    });
    for (const z of [-0.06, -0.045 - 0.42]) hang(z * long, () => s.at([0.12, 1.5, 0], [0.05, 0, 0.04], () => {
      s.loft([[0, 0.1, 0.1], [0.01, 0.11, 0.11], [0.26, 0.15, 0.15], [0.262, 0.158, 0.158], [0.275, 0.158, 0.158], [0.276, 0.142, 0.142], [0.2, 0.13, 0.13], [0.199, 1e-4, 1e-4]], { ...plate('#7a2c1e', 0.7) }, 16, 0, undefined, true);
      s.run([[0, 0.265, -0.15], [0, 0.4, -0.1], [0, 0.46, 0], [0, 0.4, 0.1], [0, 0.265, 0.15]], 0.007, DARKS, 6);
    }));
    // La bannière du bord, passée, effrangée, clouée sous la poutre.
    for (const z of [-0.255, 0.1]) this.banner(s, x + 0.25, top - 0.12, z * long, paint.c);
    // Les quatre bras qui la poussent hors de la caisse : une tige claire dans un fourreau.
    for (const [y1, z] of [[0.42, -0.36], [0.42, 0.36], [3.74, -0.36], [3.74, 0.36]]) s.at([x - 0.06, y1, z * long], [0, 0, Math.PI / 2], () => {
      s.loft([[0, 0.2, 0.2], [gone * 0.62, 0.2, 0.2]], bare('#a3a19c', 0.3), 16);
      s.loft([[gone * 0.36, 0.36, 0.36], [gone * 0.9, 0.36, 0.36]], plate('#4d3c31', 0.8), 18);
      s.at([0, 0, 0], [0, 0, 0], () => flange(s, gone * 0.36, 0.45, cast(), 8));
      flange(s, 0.05, 0.34, cast(), 8);
    });
    // Les écubiers : les chaînes y rentrent.
    for (const e of [-1, 1]) s.at([x + 0.14, high * 0.88, e * long * 0.48], [0, 0, -Math.PI / 2 - 0.5], () => s.loft([[-0.1, 0.2, 0.2], [0.02, 0.2, 0.2], [0.05, 0.24, 0.24], [0.1, 0.24, 0.24], [0.12, 0.2, 0.2], [0.12, 0.14, 0.14], [0, 0.13, 0.13], [-0.01, 1e-4, 1e-4]], cast('#4a4642', 0.6), 18, 0, undefined, true));
    // La plinthe qui ferme le jour entre la cloison et la charnière.
    s.box(0.2, 0.3, long, { ...plate('#3d342e', 0.85), p: -0.12 }, [back - 0.16, -0.14, 0]);
    // La charnière du plancher, d'un bout à l'autre.
    s.bar([back, -0.13, -long / 2 - 0.1], [back, -0.13, long / 2 + 0.1], 0.1, bare('#77736e', 0.6), 0.1, 14);
    const knuckles = Math.round(long / 1.1);
    for (let i = 0; i < knuckles; i++) {
      const z = ((i + 0.5) / knuckles - 0.5) * long;
      s.at([back, -0.13, z], [Math.PI / 2, 0, 0], () => s.loft([[-0.2, 0.145, 0.145], [0.2, 0.145, 0.145]], cast('#4a4540', 0.62), 14));
      s.box(0.3, 0.03, 0.34, cast('#4a4540', 0.62), [back + (i % 2 ? 0.17 : -0.17), 0.006, z]);
      if (i % 2) for (const e of [-1, 1]) bolt(s, [back + 0.24, 0.02, z + e * 0.11], 0.02);
    }
  }

  /** Un drapeau de toile lourde pendu à une barre. */
  private banner(s: Sculpt, x: number, y: number, z: number, team: string) {
    s.bar([x, y, z - 0.62], [x, y, z + 0.62], 0.017, DARKS);
    const cloth = stuff(team, FAB.toile, 0.6);
    s.at([x, y, z], [0, 0, 0], () => {
      const rows: Ring[] = [];
      for (let k = 0; k <= 18; k++) {
        const t = k / 18;
        rows.push([-t * 1.75, 0.012, 0.52 - 0.05 * Math.sin(t * 3) - (k === 18 ? 0.12 : 0), 0.02 + 0.035 * Math.sin(t * 4.2) + 0.05 * t, 0.03 * Math.sin(t * 5), 3.4]);
      }
      s.loft(rows, cloth, 30, 0.012, (p) => {
        // Les plis tombent droit ; le bas est noir de crasse.
        const hem = Math.max(0, (-p[1] - 1.35) / 0.4);
        return [0.72 + 0.28 * Math.sin(p[2] * 21 + Math.sin(p[1] * 2)), SOOT, 0.6 * hem, 0.6];
      });
      for (let i = 0; i < 5; i++) s.at([0, 0, (i / 4 - 0.5) * 0.96], [Math.PI / 2, 0, 0], () => s.loft([[-0.035, 0.027, 0.027], [0.035, 0.027, 0.027]], cloth, 10));
    });
  }

  /** Le dessous et le chant du plancher : des poutrelles, une cornière tout autour, ébréchée. */
  private hull(s: Sculpt, long: number, deep: number, paint: Stuff) {
    const beams = Math.max(4, Math.round(long / 2.4));
    const web = { ...plate('#3d342e', 0.85), p: -0.2 };
    for (let i = 0; i <= beams; i++) {
      const z = ((i / beams) - 0.5) * (long - 0.12);
      s.box(deep - 0.1, 0.36, 0.024, web, [0, -0.21, z]);
      s.box(deep - 0.1, 0.022, 0.16, web, [0, -0.4, z]);
    }
    for (const x of [-0.3, 0.02, 0.33]) s.box(0.024, 0.24, long - 0.1, web, [x * deep, -0.15, 0]);
    s.bar([0.9, -0.3, -long / 2], [0.9, -0.3, long / 2], 0.09, plate('#5a4636', 0.8), 0.09, 12);
    s.bar([-deep / 2 + 2.2, -0.26, -long / 2], [-deep / 2 + 2.2, -0.26, long / 2], 0.05, PIPE, 0.05, 10);
    // La cornière du bord : par tronçons, aucun au même niveau.
    const edge = (n: number, put: (k: number, w: number, dy: number, mat: Stuff) => void) => { for (let i = 0; i < n; i++) put((i + 0.5) / n - 0.5, 0.992 / n, Math.sin(i * 5.3) * 0.004, i % 5 === 2 ? { ...plate('#4a433c', 0.82), p: -0.15 } : { ...paint, r: 0.66 + 0.1 * Math.sin(i * 3.1), p: -0.15 }); };
    edge(Math.round(long / 2.1), (k, w, dy, mat) => {
      s.box(0.022, 0.25, long * w, mat, [deep / 2 + 0.008, -0.108 + dy, k * long]);
      s.box(0.09, 0.016, long * w, { ...cast('#4c4742', 0.72) }, [deep / 2 - 0.034, 0.008 + dy, k * long]);
    });
    for (const e of [-1, 1]) edge(Math.round(deep / 2.1), (k, w, dy, mat) => {
      s.box(deep * w, 0.25, 0.022, mat, [k * deep, -0.108 + dy, e * (long / 2 + 0.008)]);
      s.box(deep * w, 0.016, 0.09, { ...cast('#4c4742', 0.72) }, [k * deep, 0.008 + dy, e * (long / 2 - 0.034)]);
    });
  }

  /** La vanne : une bouteille de fonte sur sa bride, un chapeau penché vers nous, un manomètre, et le sifflet qui crache. */
  private bottle(s: Sculpt) {
    s.loft([[0, 0.5, 0.5], [0.05, 0.5, 0.5], [0.052, 0.45, 0.45], [0.1, 0.42, 0.42]], cast('#38352f', 0.6), 22);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; bolt(s, [Math.cos(a) * 0.45, 0.05, Math.sin(a) * 0.45], 0.026); }
    s.loft([[0.1, 0.27, 0.27], [0.18, 0.225, 0.225], [0.4, 0.22, 0.22], [0.55, 0.255, 0.255], [0.7, 0.32, 0.32], [0.86, 0.345, 0.345], [1.02, 0.325, 0.325], [1.14, 0.25, 0.25], [1.21, 0.16, 0.16]], cast('#4a4036', 0.7), 26);
    flange(s, 0.46, 0.31, cast('#3f3b36', 0.6), 8);
    // Le chapeau : bride boulonnée, presse-étoupe de laiton, étrier, et la tige filetée qui porte le volant.
    s.at([HELM.root[0], HELM.root[1], 0], [0, 0, -HELM.tilt], () => {
      s.loft([[0.12, 0.2, 0.2], [0.3, 0.17, 0.17], [0.34, 0.155, 0.155]], cast('#4a4036', 0.7), 22);
      flange(s, 0.36, 0.22, cast('#3f3b36', 0.6), 8);
      s.loft([[0.38, 0.13, 0.13], [0.42, 0.09, 0.09], [0.45, 0.08, 0.08]], cast('#3f3b36', 0.55), 18);
      s.loft([[0.44, 0.062, 0.062], [0.445, 0.068, 0.068], [0.475, 0.066, 0.066], [0.48, 0.05, 0.05]], brass(), 6);
      for (const e of [-1, 1]) s.run([[0, 0.39, e * 0.13], [0, 0.45, e * 0.15], [0, 0.54, e * 0.13], [0, 0.575, e * 0.04]], 0.021, cast('#3f3b36', 0.55), 9);
      s.loft([[0.55, 0.052, 0.052], [0.592, 0.052, 0.052]], brass(), 12);
      s.loft([[0.42, 0.024, 0.024], [HELM.off + 0.04, 0.024, 0.024]], bare('#8f8b84', 0.4), 12);
      for (let i = 0; i < 9; i++) s.turned([[0.47 + i * 0.0085, 0.024], [0.4735 + i * 0.0085, 0.028], [0.477 + i * 0.0085, 0.024]], bare('#8f8b84', 0.4), 12);
    });
    // Le gros tuyau qui vient de la cloison.
    s.at([-0.33, 0.92, 0], [0, 0, Math.PI / 2], () => { s.loft([[-0.12, 0.17, 0.17], [0.84, 0.17, 0.17]], plate('#5a4636', 0.8), 16); flange(s, 0.12, 0.26, cast('#3f3b36', 0.6), 8); });
    // L'échappement, vers le haut : cuivre bleui, sifflet de laiton.
    s.run([[0, 0.9, -0.28], [0, 0.94, -0.66], [0, 1.12, -0.98], [0, 1.6, -1.05], [0, 2.92, -1.05]], 0.1, { c: '#7a6a58', f: 5, r: 0.4 }, 14);
    s.at([0, 0, -1.05], [0, 0, 0], () => { flange(s, 1.62, 0.17, brass(), 6); s.loft([[2.88, 0.11, 0.11], [2.92, 0.16, 0.16], [3.12, 0.21, 0.21], [3.14, 0.21, 0.21], [3.14, 0.18, 0.18], [2.98, 0.13, 0.13], [2.97, 1e-4, 1e-4]], brass('#a67c3e', 0.4), 18, 0, undefined, true); });
    // Le manomètre, au-dessus du volant : on le lit en tournant.
    s.run([[0, 1.18, DIAL[2]], [-0.01, 1.32, DIAL[2]], [DIAL[0] - 0.05, 1.42, DIAL[2]], [DIAL[0] - 0.05, DIAL[1] - 0.13, DIAL[2]]], 0.021, brass(), 9);
    s.at([DIAL[0], DIAL[1], DIAL[2]], [0, 0, -0.12], () => gauge(s, 0.15, true));
    s.box(0.012, 0.075, 0.2, brass(), [HELM.root[0] + 0.33, 0.8, 0], [0, 0, 0.12]);
  }

  /** Ce qui traîne : cordes lovées, douilles, sacs, une caisse à outils, une planche. */
  private mess(s: Sculpt, rng: () => number, long: number, deep: number, blocks: { kind: string; x: number; z: number; l: number }[]) {
    const back = -deep / 2;
    s.at([deep / 2 - 1.05, 0.005, 0.43 * long], [0, 1, 0], () => coil(s, 0.36, 9));
    s.at([back + 0.62, 0.005, -0.12 * long], [0, 4, 0], () => coil(s, 0.31, 6, 0.026, true));
    s.at([deep / 2 - 0.9, 0.005, -0.455 * long], [0, 2.4, 0], () => coil(s, 0.27, 6, 0.016));
    for (const [z, y, r] of [[0.445, 0, 0.1], [0.468, 0, -0.2], [0.456, 0.13, 0.05]]) s.at([back + 0.5, y, z * long], [0, r, 0], () => sandbag(s, rng));
    // Les douilles, derrière chaque pare-balles.
    for (const o of blocks) if (o.kind === 'ecran') for (let i = 0; i < 15; i++) s.at([o.x - 0.35 - rng() ** 2 * 1.4, 0.012, o.z + (rng() - 0.5) * o.l], [Math.PI / 2, 0, rng() * 6.3], () => s.turned([[0, 0.0105], [0.003, 0.0105], [0.004, 0.009], [0.05, 0.0088]], brass('#a67c3e', 0.3), 7));
    s.at([back + 0.55, 0, -0.205 * long], [0, 0.3, 0], () => {
      s.box(0.26, 0.2, 0.56, plate('#5a2a1f', 0.7), [0, 0.1, 0]);
      s.box(0.28, 0.025, 0.58, plate('#5a2a1f', 0.7), [0, 0.21, 0], [0, 0, 0.03]);
      s.run([[0, 0.22, -0.13], [0, 0.29, -0.11], [0, 0.29, 0.11], [0, 0.22, 0.13]], 0.011, DARKS, 7);
      for (const e of [-1, 1]) s.box(0.012, 0.06, 0.05, brass(), [0.135, 0.18, e * 0.17]);
    });
    s.box(0.24, 0.045, 2.6, { ...stuff('#665544', FAB.bois, 0.2), w: 0 }, [back + 1.25, 0.024, 0.02 * long], [0, 0.12, 0]);
  }

  /**
   * `open` de 0 à 1 : sorti de la caisse, puis rabattu. `grip` : l'ouverture de la vanne.
   * Rend vrai au moment où le plancher claque.
   */
  pose(platform: Platform | null, at: { x: number; y: number; z: number; yaw: number }, open: number, grip: number, dt: number) {
    const { root, leaf, floor, out } = this;
    if (platform) {
      root.position.copy(platform.body.position);
      root.rotation.y = platform.body.rotation.y;
    } else {
      root.position.set(at.x, at.y, at.z);
      root.rotation.y = at.yaw;
    }
    const slide = clamp(open / 0.45, 0, 1);
    const shift = -out * 0.8 * (1 - slide * slide * (3 - 2 * slide));
    const t = clamp((open - 0.4) / 0.6, 0, 1);
    // Il tombe de plus en plus vite, claque sur ses béquilles, et rebondit une fois.
    const fall = t < 0.8 ? (t / 0.8) ** 2.2 : 1 - Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.035;
    this.frame.position.x = shift;
    leaf.position.x = -floor.deep / 2 + shift;
    leaf.rotation.z = (1 - fall) * 1.5;
    const reach = floor.deep * 0.94;
    const [ex, ey] = [leaf.position.x + Math.cos(leaf.rotation.z) * reach, Math.sin(leaf.rotation.z) * reach];
    // Elles partent du bord du plancher, vers l'écubier.
    const [hx, hy] = [shift - floor.deep / 2 - 0.05 * floor.tall, FLOOR.wall * 0.88 * floor.tall];
    for (const { mesh, links } of this.chains) {
      mesh.position.x = ex, mesh.position.y = ey;
      const [dx, dy] = [hx - ex, hy - ey];
      mesh.rotation.set(0, -Math.PI / 2, 0);
      mesh.rotateX(-Math.atan2(dy, -dx));
      links.show((Math.hypot(dx, dy) * MAN) / floor.tall);
    }
    this.weigh(grip, dt);
    const slam = t >= 0.8 && !this.down;
    this.down = t >= 0.8;
    return slam;
  }

  /** Le poids du volant et celui de l'aiguille. */
  private weigh(grip: number, dt: number) {
    const { turn, dial, wheel, needle } = this;
    const goal = grip * 12;
    if (Math.abs(goal - turn.goal) > 0.12) turn.since = 0;
    turn.goal = goal;
    turn.since += dt;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      // Il colle un instant, puis part d'un coup et se pose.
      const give = 0.06 + 0.94 * THREE.MathUtils.smoothstep(turn.since, 0.07, 0.2);
      turn.speed += ((goal - turn.at) * 85 * give - turn.speed * 15) * h;
      turn.at += turn.speed * h;
      // L'aiguille tremble de plus en plus ; grande ouverte, elle bute dans le rouge.
      const want = grip >= 1 ? 1 : grip * 0.8;
      dial.speed += ((want - dial.at) * 160 - dial.speed * 9 + (Math.random() - 0.5) * (grip >= 1 ? 160 : 26 * grip)) * h;
      dial.at = clamp(dial.at + dial.speed * h, -0.02, 1.06);
    }
    wheel.rotation.y = turn.at;
    wheel.position.y = grip * 0.022 * wheel.scale.x;
    needle.rotation.x = 0.75 * Math.PI - dial.at * 1.5 * Math.PI;
  }

  /** Le volant dans le monde, pour les mains de celui qui le tient. */
  rim(out: Rim) {
    const { helm, leaf, wheel, floor } = this;
    const u = floor.tall / MAN;
    helm.updateWorldMatrix(true, false);
    helm.localToWorld(out.at.copy(wheel.position));
    out.out.set(0, 1, 0).transformDirection(helm.matrixWorld);
    out.right.set(0, 0, -1).transformDirection(helm.matrixWorld);
    out.up.crossVectors(out.out, out.right);
    out.r = HELM.r * u;
    out.u = u;
    out.turn = this.turn.at;
    out.speed = this.turn.speed;
    const { x, z } = helm.position;
    leaf.localToWorld(out.stand.set(x - HELM.at[0] * u + 1.24 * u, 0, z));
    leaf.localToWorld(out.eye.set(x - HELM.at[0] * u + 1.4 * u, 1.6 * u, z));
    return out;
  }

  /** Quelqu'un vient de donner un coup au volant : il souffle un peu, ou il se bloque et crache au visage. */
  shove(stage: Stage, good: boolean) {
    const { tall } = this.floor;
    this.helm.updateWorldMatrix(true, false);
    const p = this.helm.localToWorld(q0.set(0, -0.2 * tall / MAN, 0)), n = q1.set(0, 1, 0).transformDirection(this.helm.matrixWorld);
    const any = (k: number) => (Math.random() - 0.5) * k;
    for (let i = 0; i < (good ? 4 : 13); i++) {
      const v = good ? 0.5 : 1.6 + Math.random() * 2.2;
      stage.particles.emit(p, [n.x * v + any(good ? 1.6 : 0.8), n.y * v + (good ? 1.1 : 0.5) + any(0.6), n.z * v + any(good ? 1.6 : 0.8)], { color: '#e6dfd3', size: 0.03 * tall, grow: (good ? 0.45 : 0.55) * tall, opacity: good ? 0.1 : 0.2, life: 0.35 + Math.random() * 0.4, floor: this.floor.at[1] });
    }
    if (!good) stage.particles.spark(p, 6, '#ffcf8a', 3);
  }

  /** Plus la vanne est ouverte, plus elle crache. */
  steam(stage: Stage, rate: number, dt: number, open = false) {
    const { tall } = this.floor;
    const any = (k: number) => (Math.random() - 0.5) * k;
    if (open && !this.wide) {
      // Elle lâche : le sifflet hurle, les joints fusent tout autour.
      const p = this.leaf.localToWorld(this.nozzle.clone());
      for (let i = 0; i < 46; i++) stage.particles.emit(p, [any(5), 5 + Math.random() * 8, any(5)], { color: '#ece6da', size: 0.2 * tall, grow: 2.4 * tall, opacity: 0.5, life: 0.8 + Math.random() * 1.1, floor: this.floor.at[1] });
      this.helm.updateWorldMatrix(true, false);
      const g = this.helm.localToWorld(new THREE.Vector3(0, -0.24 * tall / MAN, 0));
      for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; stage.particles.emit(g, [Math.cos(a) * 3.4, 0.6 + Math.random() * 1.6, Math.sin(a) * 3.4], { color: '#ece6da', size: 0.05 * tall, grow: 0.8 * tall, opacity: 0.32, life: 0.4 + Math.random() * 0.4, floor: this.floor.at[1] }); }
      stage.shake(0.3, p);
    }
    this.wide = open;
    if (Math.random() > dt * rate) return;
    const p = this.leaf.localToWorld(this.nozzle.clone());
    stage.particles.emit(p, [WIND.x * 0.6 + any(1), 4 + Math.random() * 3, WIND.y * 0.6 + any(1)], { color: '#ddd5c8', size: 0.14 * tall, grow: 1.3 * tall, opacity: 0.45, life: 0.9, floor: this.floor.at[1] });
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.deck.dispose();
  }
}

const SOOT = new THREE.Color('#14100c');
/** Une ampoule : une boule qui brûle. */
function bulb(r: number, color: string, power: number) {
  const geo = new THREE.SphereGeometry(r, 10, 8);
  const c = new THREE.Color(color).multiplyScalar(power);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: geo.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  return geo;
}
