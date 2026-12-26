import * as THREE from 'three';
import { YELLOW } from './chassis';
import type { Shape } from './forge';
import { BRASS, CHROME, gear, RUBBER } from './machinery';
import { DARK, IRON, matte, metal, placed, RUSTY, type Batch, type V3 } from './parts';
import type { PieceId } from './pieces';
import { wobble } from './random';
import { outfit } from './smith';
import { anchor, CASTING, CREAM, links, MINIUM, STEEL, ZINC } from './relics';

// Les pièces dont la forme ne disait pas ce qu'elles font, redessinées. Elles remplacent celles du même nom dans forge.ts.

const BRONZE = metal('#6d6644', 0.62);
const SAND = matte('#c79a5e');
const COAL = matte('#1c1916');

/** Un obus debout, pointe vers +Z. */
const shell = (b: Batch, r: number, long: number, at: V3, tip = MINIUM) => b.at(placed(at, [Math.PI / 2, 0, 0]), () => {
  b.cyl(r, r, long * 0.62, BRASS, [0, -long * 0.19, 0], 'y', 14);
  b.cyl(r * 1.12, r * 1.12, long * 0.06, STEEL, [0, -long * 0.47, 0], 'y', 14);
  b.lathe([[r, long * 0.12], [r * 0.92, long * 0.26], [r * 0.6, long * 0.42], [0.001, long * 0.52]], tip, [0, 0, 0], [0, 0, 0], 14);
});

/** Un petit ouvrier de tôle, face vers +Z : un moteur sur un tronc, pas une tête. */
const worker = (b: Batch, team: string, plain: boolean) => {
  b.cyl(0.2, 0.25, 0.5, plain ? MINIUM : metal(team, 0.5), [0, 0.62, 0], 'y', 12);
  for (const s of [-1, 1]) b.beam([s * 0.1, 0.4, 0], [s * 0.12, 0, 0.02], 0.09, IRON);
  b.cyl(0.115, 0.115, 0.34, ZINC, [0, 1, 0], 'x', 14);
  b.cyl(0.035, 0.03, 0.26, RUSTY, [plain ? 0.1 : -0.1, 1.2, -0.05], [-0.25, 0, plain ? -0.2 : 0.2], 10);
  outfit(b, plain ? -1 : 1);
};

export const SIGNS: Partial<Record<PieceId, Shape>> = {
  // Recharge plus vite : un barillet d'obus qui avance d'un cran, et un refouloir qui pousse celui du haut.
  volant: {
    foot: [1.7, 1.7],
    draw(k) {
      k.draw((b) => {
        b.box(0.6, 0.6, 0.34, IRON, [0, 0, 0.12]);
        for (const s of [-1, 1]) b.beam([s * 0.75, -0.75, 0], [0, 0, 0.3], 0.14, YELLOW);
        b.cyl(0.13, 0.13, 1.1, CHROME, [0, 0, 0.56], 'z', 14);
        // Le portique du refouloir, au-dessus du barillet.
        for (const s of [-1, 1]) b.beam([s * 0.34, 0.5, 0], [s * 0.26, 1.12, 0.4], 0.1, MINIUM);
        b.box(0.72, 0.16, 0.34, CASTING, [0, 1.12, 0.38]);
      });
      const cut = Math.PI / 4;
      let turn = 0;
      k.move([0, 0, 0.96], (b) => {
        b.add(new THREE.TorusGeometry(0.8, 0.1, 8, 32), metal('#33363a', 0.35), [0, 0, -0.16]);
        b.add(new THREE.TorusGeometry(0.42, 0.06, 6, 24), CASTING, [0, 0, 0.1]);
        for (let i = 0; i < 8; i++) b.at(placed([0, 0, 0], [0, 0, i * cut]), () => {
          b.box(0.09, 0.7, 0.08, i % 2 ? RUSTY : CREAM, [0, 0.38, -0.16]);
          shell(b, 0.17, 0.86, [0, 0.62, 0.08], i % 4 === 0 ? CREAM : MINIUM);
        });
        b.cyl(0.24, 0.24, 0.34, BRASS, [0, 0, 0.02], 'z', 16);
      }, (o, { dt, pace }) => {
        turn += dt * (0.75 + pace * 0.5);
        // Un tiers du temps pour tourner, le reste à l'arrêt : c'est là que ça charge.
        const t = turn % 1;
        o.rotation.z = -(Math.floor(turn) + THREE.MathUtils.smoothstep(t, 0, 0.34)) * cut;
      });
      k.move([0, 1.02, 0], (b) => {
        b.box(0.16, 0.46, 0.07, STEEL, [0, -0.2, 0]);
        b.cyl(0.05, 0.05, 0.46, CHROME, [0, 0.1, 0.02], 'z', 10);
      }, (o) => {
        const t = turn % 1;
        o.position.z = 0.44 + 0.1 * (THREE.MathUtils.smoothstep(t, 0.45, 0.58) - THREE.MathUtils.smoothstep(t, 0.72, 0.95));
      });
    },
  },

  // Tourne plus court : une vraie grande ancre pendue derrière, avec sa chaîne et son guindeau.
  ancre: {
    foot: [1.6, 1.6],
    draw(k) {
      k.draw((b) => {
        b.box(1.3, 0.5, 0.2, k.steel(), [0, 0.62, 0.06]);
        for (const s of [-1, 1]) {
          b.beam([s * 0.6, 0.35, 0], [s * 0.52, 0.72, 0.62], 0.13, YELLOW);
          b.beam([s * 0.6, 0.85, 0], [s * 0.52, 0.72, 0.62], 0.1, IRON);
          b.cyl(0.36, 0.36, 0.08, MINIUM, [s * 0.4, 0.72, 0.62], 'x', 18);
        }
        b.cyl(0.13, 0.13, 1.24, STEEL, [0, 0.72, 0.62], 'x', 12);
        for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(0.21, 0.07, 6, 14), CASTING, [-0.26 + i * 0.13, 0.72, 0.62], [0, Math.PI / 2, 0]);
      });
      let swing = 0;
      k.move([0, 0.52, 0.86], (b) => {
        links(b, [0, 0.12, 0], [0, -0.28, 0], 0, 0.2);
        anchor(b, 1.12, [0, -0.46, 0]);
        // Les pattes blanchies : on la reconnaît de loin.
        for (const s of [-1, 1]) b.box(0.36, 0.1, 0.09, CREAM, [s * 0.72, -1.42, 0.12], [0, 0, s * 0.5]);
      }, (o, { dt, pace }) => {
        swing += dt * (1.1 + pace * 1.4);
        o.rotation.z = Math.sin(swing) * (0.05 + pace * 0.07);
      });
    },
  },

  // Répare deux fois plus vite au calme : un wagon-atelier, toit bombé, forge allumée, poste à souder.
  wagon: {
    foot: [1.9, 2.4],
    draw(k) {
      const RED = metal('#7a2f22', 0.6);
      k.draw((b) => {
        b.box(2, 0.1, 2.7, CASTING, [0, 0.03, 0]);
        // Le toit, dessus et dessous.
        const arch = (r: number, l: number) => new THREE.CylinderGeometry(r, r, l, 22, 1, true, -0.95, 1.9);
        b.add(arch(1.25, 2.8).rotateX(-Math.PI / 2), RED, [0, 0.3, 0]);
        b.add(arch(1.2, 2.76).scale(-1, 1, 1).rotateX(-Math.PI / 2), DARK, [0, 0.3, 0]);
        for (const z of [-1.36, -0.45, 0.45, 1.36]) b.add(new THREE.TorusGeometry(1.26, 0.05, 6, 22, 1.9), IRON, [0, 0.3, z], [0, 0, Math.PI / 2 - 0.95]);
        b.box(0.5, 0.16, 2.2, RUSTY, [0, 1.6, 0]);
        // Un flanc vitré, l'autre grand ouvert sur l'établi.
        b.box(0.08, 0.94, 2.66, RED, [-1, 0.55, 0]);
        for (let i = 0; i < 3; i++) b.light(0.03, 0.34, 0.5, '#ffb45a', 1.5, [-1.05, 0.68, -0.85 + i * 0.85]);
        for (const z of [-1.3, -0.45, 1.3]) b.beam([1, 0.05, z], [1, 1.04, z], 0.1, YELLOW);
        b.box(1.86, 0.94, 0.08, RED, [0, 0.55, -1.3]);
        // Dedans : la forge, l'enclume, des tôles prêtes à river.
        b.box(0.7, 0.55, 0.6, CASTING, [-0.55, 0.34, -0.85]);
        b.shine(new THREE.BoxGeometry(0.56, 0.08, 0.46), '#ff6a1a', 3, [-0.55, 0.64, -0.85]);
        b.box(0.24, 0.3, 0.24, IRON, [0.5, 0.2, 0.1]);
        b.box(0.62, 0.16, 0.26, STEEL, [0.5, 0.42, 0.1]);
        for (let i = 0; i < 4; i++) b.box(0.07, 0.75, 0.9, i % 2 ? ZINC : k.steel(), [-0.8 + i * 0.12, 0.44, 0.75], [0, 0, -0.16]);
        // Une grande clé, boulonnée au bord du toit.
        b.at(placed([1.12, 0.98, 0.42], [0, Math.PI / 2, 0.5]), () => wrench(b, 1.25));
      });
      const at = new THREE.Vector3();
      let beat = 0;
      k.move([0.5, 0.98, 0.45], (b) => {
        b.beam([0, 0, 0], [0, -0.02, -0.44], 0.07, YELLOW);
        b.box(0.24, 0.18, 0.18, CASTING, [0, -0.04, -0.46]);
      }, (o, { dt, spark }) => {
        // Le marteau retombe sur l'enclume.
        const last = beat;
        beat = (beat + dt * 0.9) % 1;
        o.rotation.x = -(beat < 0.75 ? Math.sin((beat / 0.75) * Math.PI * 0.5) : 1 - ((beat - 0.75) / 0.25) ** 2) * 0.6 - 0.02;
        o.position.y = 0.6 + (beat < 0.75 ? beat / 0.75 : 1 - ((beat - 0.75) / 0.25) ** 2) * 0.2;
        if (beat < last) spark(k.root.localToWorld(at.set(0.5, 0.56, 0.1)), true);
      });
    },
  },

  // Plus de métal du sable : une batée géante que deux ouvriers secouent. L'or des chercheurs, en ferraille.
  trieurs: {
    foot: [2.3, 1.6],
    draw(k) {
      k.draw((b) => {
        for (let i = 0; i < 3; i++) {
          const a = i * 2.094 + 0.5;
          b.beam([Math.cos(a) * 0.7, 0, Math.sin(a) * 0.6], [0, 0.62, 0], 0.11, i ? RUSTY : YELLOW);
        }
        b.add(new THREE.SphereGeometry(0.16, 12, 8), CASTING, [0, 0.66, 0]);
        // Le butin, dans une caisse devant.
        b.box(0.8, 0.36, 0.5, MINIUM, [0, 0.18, 0.95]);
        for (let i = 0; i < 6; i++) b.at(placed([-0.26 + (i % 3) * 0.26, 0.4, 0.86 + Math.floor(i / 3) * 0.2], [k.rng(), k.rng() * 3, k.rng()]), () => gear(b, 0.15, 0.06, 8, i % 2 ? BRASS : CHROME));
      });
      const pan = new THREE.Group();
      pan.position.set(0, 0.74, 0);
      pan.userData.loose = true;
      k.root.add(pan);
      // Le plat vire et tangue, sans tourner sur lui-même.
      k.move([0, 0, 0], (b) => {
        b.lathe([[0.001, 0], [0.5, 0.02], [0.98, 0.34], [1.05, 0.34], [1.04, 0.28], [0.52, -0.06], [0.001, -0.08]], STEEL, [0, 0, 0], [0, 0, 0], 28);
        b.add(new THREE.TorusGeometry(1.02, 0.045, 6, 30), BRASS, [0, 0.34, 0], [Math.PI / 2, 0, 0]);
        b.lathe([[0.8, 0.2], [0.45, 0.24], [0.001, 0.27]], SAND, [0, 0, 0], [0, 0, 0], 24);
      }, (_, { time }) => pan.rotation.set(Math.sin(time * 3.1) * 0.15, 0, Math.cos(time * 3.1) * 0.15), pan);
      for (let i = 0; i < 7; i++) k.move([0, 0.27, 0], (b) => {
        if (i % 2) b.box(0.2, 0.09, 0.15, i % 3 ? CHROME : BRASS, [0, 0, 0], [0.3, i, 0.2]);
        else b.at(placed([0, 0, 0], [0, 0, 1.2]), () => gear(b, 0.16, 0.07, 8, BRASS));
      }, (o, { time }) => {
        const a = time * 1.5 + i * 0.9;
        const r = 0.24 + 0.42 * ((i * 0.618) % 1) + Math.sin(time * 3.1 + i) * 0.05;
        o.position.set(Math.cos(a) * r, 0.26 + Math.abs(Math.sin(time * 6.2 + i * 2)) * 0.09, Math.sin(a) * r);
        o.rotation.y = a * 1.4;
      }, pan);
      for (const s of [-1, 1]) {
        const robot = new THREE.Group();
        robot.position.set(s * 1.3, 0, 0);
        robot.rotation.y = -s * Math.PI / 2;
        k.root.add(robot);
        k.draw((b) => worker(b, k.team, s > 0), robot);
        // Les mains suivent le bord du plat.
        for (const q of [-1, 1]) k.move([q * 0.24, 0.8, 0.02], (b) => {
          b.beam([0, 0, 0], [0, 0, 0.27], 0.07, STEEL, true);
          b.box(0.13, 0.08, 0.12, YELLOW, [0, 0, 0.28]);
        }, (o, { time }) => (o.rotation.x = -Math.asin(THREE.MathUtils.clamp((0.27 + s * Math.sin(Math.cos(time * 3.1) * 0.15)) / 0.34 * 0.7, -0.9, 0.9))), robot);
      }
    },
  },

  // Répare, même sous le feu : une clé et un marteau croisés, un ouvrier au chalumeau.
  rafistoleurs: {
    foot: [1.4, 1.2],
    draw(k) {
      const at = new THREE.Vector3();
      k.draw((b) => {
        b.box(1.3, 0.42, 0.7, MINIUM, [0, 0.22, -0.18]);
        b.box(1.34, 0.08, 0.74, YELLOW, [0, 0.46, -0.18]);
        for (const x of [-0.42, 0, 0.42]) b.box(0.34, 0.12, 0.04, CREAM, [x, 0.24, 0.19]);
        // Les bouteilles du chalumeau.
        for (const [x, m] of [[-0.5, metal('#3f6a72', 0.5)], [-0.24, metal('#8a2f20', 0.5)]] as const) {
          b.cyl(0.12, 0.12, 0.6, m, [x, 0.8, -0.32], 'y', 12);
          b.add(new THREE.SphereGeometry(0.12, 12, 6), m, [x, 1.1, -0.32]);
          b.cyl(0.04, 0.04, 0.12, BRASS, [x, 1.24, -0.32], 'y', 8);
        }
        // L'enseigne : on la voit de loin.
        b.beam([0.3, 0.45, -0.4], [0.3, 1.3, -0.4], 0.1, IRON);
        b.at(placed([0.3, 1.5, -0.32], [0, 0, 0.75]), () => wrench(b, 1.5));
        b.at(placed([0.3, 1.5, -0.22], [0, 0, -0.75]), () => {
          b.cyl(0.055, 0.055, 1.4, metal('#6b4a2c', 0.8), [0, 0, 0], 'y', 8);
          b.box(0.52, 0.22, 0.2, CASTING, [0, 0.66, 0]);
          b.box(0.1, 0.26, 0.24, STEEL, [0.24, 0.66, 0]);
        });
        // La tôle qu'on répare.
        b.box(0.6, 0.05, 0.5, ZINC, [0.42, 0.2, 0.52], [-0.5, 0.2, 0]);
        b.tube([[-0.24, 1.2, -0.3], [-0.5, 0.9, 0.1], [-0.36, 0.7, 0.4], [-0.1, 0.72, 0.52]], [0.03], RUBBER, 12, 5);
      });
      const man = new THREE.Group();
      man.position.set(-0.28, 0, 0.44);
      man.rotation.y = Math.PI / 2;
      k.root.add(man);
      k.draw((b) => {
        b.at(new THREE.Matrix4().makeScale(0.8, 0.8, 0.8), () => worker(b, k.team, false));
        // Masque de soudeur.
        b.box(0.26, 0.22, 0.05, COAL, [0, 0.82, 0.17]);
      }, man);
      let wait = 0;
      k.move([0, 0.58, 0.1], (b) => {
        b.beam([0.14, 0, 0], [0.02, -0.06, 0.3], 0.07, STEEL, true);
        b.beam([0.02, -0.06, 0.26], [0, -0.16, 0.46], 0.05, BRASS, true);
        b.shine(new THREE.SphereGeometry(0.06, 8, 6), '#9fd8ff', 6, [0, -0.19, 0.5]);
      }, (o, { time, dt, spark }) => {
        o.rotation.y = Math.sin(time * 1.3) * 0.22;
        if ((wait -= dt) > 0) return;
        wait = 0.35 + Math.abs(Math.sin(time * 7)) * 0.5;
        spark(o.localToWorld(at.set(0, -0.2, 0.5)), false);
      }, man);
    },
  },

  // De la force pour l'équipage : une grosse cloche de bronze dans un portique léger, et deux tambours de guerre au pied.
  cloche: {
    foot: [1.9, 1.7],
    // Pas de hauban : il passerait dans la cloche.
    draw(k) {
      k.draw((b) => {
        for (const s of [-1, 1]) {
          for (const z of [-0.5, 0.5]) b.beam([s * 1.02, 0, z], [s * 0.94, 2.12, 0], 0.12, z > 0 ? YELLOW : RUSTY);
          b.box(0.2, 0.24, 0.3, CASTING, [s * 0.94, 2.14, 0]);
        }
        b.box(2.2, 0.12, 0.16, MINIUM, [0, 2.32, 0]);
        b.cyl(0.08, 0.08, 1.8, STEEL, [0, 2.12, 0], 'x', 10);
      });
      k.move([0, 2.12, 0], (b) => {
        b.lathe([[0.84, -1.5], [0.8, -1.42], [0.6, -1.12], [0.5, -0.66], [0.38, -0.36], [0.16, -0.22], [0, -0.2]], BRONZE, [0, 0, 0], [0, 0, 0], 28);
        b.lathe([[0, -0.28], [0.34, -0.42], [0.46, -0.7], [0.56, -1.12], [0.8, -1.5]], COAL, [0, 0, 0], [0, 0, 0], 22);
        for (const [y, r] of [[-1.36, 0.77], [-1.22, 0.68], [-0.62, 0.5]]) b.add(new THREE.TorusGeometry(r, 0.03, 6, 26), BRASS, [0, y, 0], [Math.PI / 2, 0, 0]);
        b.cyl(0.05, 0.05, 0.24, STEEL, [0, -0.1, 0], 'y', 8);
        // La fêlure, ressoudée à la va-vite.
        for (let i = 0; i < 5; i++) b.box(0.16, 0.06, 0.06, CHROME, [wobble(k.rng) * 0.04, -1.36 + i * 0.15, 0.77 - i * 0.055], [0, 0, wobble(k.rng)]);
        b.box(0.12, 0.34, 0.03, metal(k.team, 0.5), [0.3, -0.92, 0.5], [-0.18, 0.5, 0]);
      }, (o, { time }) => (o.rotation.x = Math.sin(time * 2.1) * 0.32));
      k.move([0, 2.0, 0], (b) => {
        b.cyl(0.04, 0.04, 1.3, IRON, [0, -0.7, 0], 'y', 8);
        b.add(new THREE.SphereGeometry(0.18, 12, 8), CASTING, [0, -1.42, 0]);
      }, (o, { time }) => (o.rotation.x = Math.sin(time * 2.1 - 0.7) * 0.3));
    },
  },
};

/** Une clé plate de `l` de long, debout, dans le plan XY. */
function wrench(b: Batch, l: number) {
  const r = l * 0.15;
  b.box(l * 0.12, l * 0.74, 0.07, ZINC, [0, 0, 0]);
  for (const s of [-1, 1]) {
    b.cyl(r, r, 0.09, ZINC, [0, s * l * 0.4, 0], 'z', 14);
    // La mâchoire : deux becs de part et d'autre d'un vide.
    for (const q of [-1, 1]) b.box(r * 0.55, r * 1.1, 0.09, ZINC, [q * r * 0.72, s * (l * 0.4 + r * 0.95), 0], [0, 0, -q * s * 0.25]);
  }
}
