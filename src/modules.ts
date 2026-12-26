import * as THREE from 'three';
import { SLOTS, type SlotId } from './chassis';
import { BRASS, chain, CHROME, plate, RUBBER, TOOTH, truss } from './machinery';
import { Batch, DARK, IRON, metal, placed, RUSTY, SCRAP } from './parts';
import { pick, seeded, type Rng } from './random';
import { Smith } from './smith';

export type ModuleId = 'canon' | 'mitrailleuse' | 'harpon' | 'triple' | 'lanceflammes' | 'scie';
export const SLOT_IDS = Object.keys(SLOTS) as SlotId[];

const YELLOW = metal('#8a651f', 0.66);

interface Kind {
  name: string;
  role: string;
  price: number;
  /** Introuvable dans le commerce : il faut l'arracher à une épave. */
  salvage?: boolean;
  /** Étapes de montage, posées l'une après l'autre. Avant = +Z, socle à y = 0. */
  stages: ((b: Batch, rng: Rng) => void)[];
  /** Pièce qui tourne sur elle-même. */
  spinner?: { at: [number, number, number]; axis: 'x' | 'z'; speed: number; draw: (b: Batch, rng: Rng) => void };
}

const ring = (b: Batch) => {
  b.cyl(2.2, 2.5, 0.8, IRON, [0, 0.4, 0], 'y', 20);
  // Le moteur qui fait tourner la couronne reste sous ce qui tourne.
  b.cyl(0.55, 0.62, 0.74, BRASS, [2.6, 0.37, -1], 'y', 14);
};

function cabin(b: Batch, rng: Rng, w: number, h: number, d: number) {
  b.box(w, h, d, pick(rng, SCRAP), [0, 0.8 + h / 2, -0.4], [0, 0, 0.03]);
  for (const s of [-1, 1]) plate(b, rng, d * 0.9, h * 1.1, [s * (w / 2 + 0.2), 1 + h / 2, 0], [0, (s * Math.PI) / 2, 0]);
  b.box(w * 0.7, 0.6, d * 0.5, DARK, [0, h + 1, -0.8]);
  b.light(w * 0.4, 0.25, 0.1, '#ffa04a', 2.4, [0, h + 1, -0.8 + d * 0.26]);
  b.light(0.25, 0.25, 0.25, '#ff2412', 5, [w * 0.4, h + 1.1, -1.4]);
}

export const MODULES: Record<ModuleId, Kind> = {
  canon: {
    name: 'Canon',
    role: 'Abîme la mobilité et les armes',
    price: 80,
    stages: [
      ring,
      (b, rng) => cabin(b, rng, 3.4, 2.4, 3.6),
      (b) => {
        b.cyl(0.75, 0.95, 4, RUSTY, [0, 2.2, 3], 'z', 18);
        b.cyl(0.52, 0.6, 5, DARK, [0, 2.2, 7], 'z', 16);
        b.cyl(0.85, 0.85, 1.3, IRON, [0, 2.2, 9.6], 'z', 16);
        for (const s of [-1, 1]) b.cyl(0.24, 0.24, 3.6, CHROME, [s * 0.9, 1.7, 2.6], 'z', 10);
        for (const z of [2.2, 4.4]) b.cyl(1.05, 1.05, 0.35, YELLOW, [0, 2.2, z], 'z', 16);
      },
    ],
  },
  mitrailleuse: {
    name: 'Mitrailleuse',
    role: "Fauche les unités qui sautent à bord",
    price: 60,
    stages: [
      ring,
      (b, rng) => {
        cabin(b, rng, 2.4, 1.8, 2.8);
        b.cyl(1.2, 1.2, 1.4, YELLOW, [-2.2, 2, -0.6], 'x', 16);
        b.tube([[-1.8, 3, 0], [-1, 3.4, 1.2], [0, 2.4, 2]], [0.3], BRASS, 10, 6);
      },
      (b) => b.cyl(0.9, 0.9, 1, IRON, [0, 2.1, 1.8], 'z', 16),
    ],
    spinner: {
      at: [0, 2.1, 2.2],
      axis: 'z',
      speed: 1.4,
      draw: (b) => {
        for (let i = 0; i < 6; i++) b.cyl(0.17, 0.17, 5, DARK, [Math.cos(i * 1.047) * 0.52, Math.sin(i * 1.047) * 0.52, 2.5], 'z', 8);
        for (const z of [1.6, 3.4, 4.8]) b.cyl(0.78, 0.78, 0.22, RUSTY, [0, 0, z], 'z', 14);
      },
    },
  },
  harpon: {
    name: 'Harpon',
    role: "Accroche l'ennemi et empêche sa fuite",
    price: 100,
    stages: [
      ring,
      (b, rng) => {
        plate(b, rng, 3, 2.4, [0, 2, 1.4]);
        b.cyl(1.7, 1.7, 0.25, YELLOW, [-1.2, 2.6, -1.6], 'x', 20);
        b.cyl(1.7, 1.7, 0.25, YELLOW, [1.2, 2.6, -1.6], 'x', 20);
        for (let i = 0; i < 7; i++) b.add(new THREE.TorusGeometry(1.2, 0.17, 6, 20), RUBBER, [-0.9 + i * 0.3, 2.6, -1.6], [0, Math.PI / 2, 0]);
      },
      (b) => {
        truss(b, [0, 2.6, 0], [0, 3.2, 6], 1.3, IRON, 5);
        for (const s of [-1, 1]) b.tube([[0, 3, 4.6], [s * 2.6, 3, 4.2], [s * 4.4, 3, 2.4]], [0.4, 0.3, 0.16], RUSTY, 12, 8);
        for (const s of [-1, 1]) b.beam([s * 4.4, 3, 2.4], [0, 3.4, 0.4], 0.1, RUBBER, true);
      },
      (b) => {
        b.cyl(0.24, 0.24, 8, CHROME, [0, 3.9, 5], [Math.PI / 2 - 0.1, 0, 0], 12);
        b.cyl(0.02, 0.75, 2.4, TOOTH, [0, 4.4, 10], [Math.PI / 2 - 0.1, 0, 0], 8);
        for (let i = 0; i < 3; i++) b.at(placed([0, 4.2, 8.8], [-0.1, 0, i * 2.09]), () => b.cyl(0.02, 0.3, 2.2, TOOTH, [0, 1, -0.7], [-0.8, 0, 0], 6));
      },
    ],
  },
  triple: {
    name: 'Canon triple',
    role: 'Trois tubes, trois calibres, aucune finesse',
    price: 0,
    salvage: true,
    stages: [
      ring,
      (b, rng) => cabin(b, rng, 4.8, 3, 4),
      (b) => {
        for (const [x, y, r, l, mat] of [[-1.5, 2, 0.6, 8, RUSTY], [0.1, 3.1, 0.8, 9.4, DARK], [1.6, 1.8, 0.45, 6.6, YELLOW]] as const) {
          b.cyl(r, r * 1.15, l, mat, [x, y, 1 + l / 2], 'z', 16);
          b.cyl(r * 1.4, r * 1.4, 1, IRON, [x, y, 1 + l], 'z', 16);
          b.cyl(r * 1.35, r * 1.35, 0.4, IRON, [x, y, 3], 'z', 16);
        }
        b.box(4.6, 0.5, 0.6, IRON, [0, 2.3, 4.2], [0, 0, 0.1]);
        b.decal('cross', 1.6, 1.6, [0, 2.4, 1.75]);
      },
    ],
  },
  lanceflammes: {
    name: 'Lance-flammes',
    role: 'Nettoie un pont en quelques secondes',
    price: 0,
    salvage: true,
    stages: [
      ring,
      (b) => {
        for (const s of [-1, 1]) {
          b.cyl(1.05, 1.05, 3.6, s > 0 ? metal('#6f2219', 0.55) : YELLOW, [s * 1.2, 2.8, -1.4], 'y', 18);
          b.add(new THREE.SphereGeometry(1.05, 16, 6, 0, 6.29, 0, 1.57), IRON, [s * 1.2, 4.6, -1.4]);
          b.tube([[s * 1.2, 5.4, -1.4], [s * 0.9, 5.2, 0.8], [0, 2.8, 1.6]], [0.2], RUBBER, 14, 7);
        }
        b.decal('warning', 1.6, 1.6, [1.2, 2.8, -0.3]);
      },
      (b) => {
        b.cyl(0.5, 0.8, 5, DARK, [0, 2.5, 3.6], 'z', 16);
        b.cyl(1.1, 0.5, 1.6, RUSTY, [0, 2.5, 6.8], [Math.PI / 2, 0, 0], 16);
        b.shine(new THREE.SphereGeometry(0.5, 10, 8), '#ff7a22', 5, [0, 2.5, 7.4]);
        for (let i = 0; i < 4; i++) b.cyl(0.95, 0.95, 0.12, IRON, [0, 2.5, 2.4 + i * 0.7], 'z', 16);
      },
    ],
  },
  scie: {
    name: 'Scie géante',
    role: 'Tranche harpons et passerelles',
    price: 0,
    salvage: true,
    stages: [
      ring,
      (b, rng) => {
        cabin(b, rng, 2.6, 2, 2.8);
        b.cyl(0.9, 0.9, 2.2, YELLOW, [0, 3.6, -0.6], 'x', 16);
      },
      (b) => {
        truss(b, [0.9, 2.6, 0], [0.9, 3, 7], 1, YELLOW, 6);
        b.beam([-0.9, 2.6, 0], [-0.7, 3, 7], 0.5, IRON);
        b.box(2.4, 0.4, 5, RUSTY, [0, 5.6, 6.4], [-0.1, 0, 0]);
        chain(b, 2, [1, 1.8, 2]);
      },
    ],
    spinner: {
      at: [0, 3, 7],
      axis: 'x',
      speed: 7,
      draw: (b) => {
        b.cyl(2.5, 2.5, 0.2, CHROME, [0, 0, 0], 'x', 28);
        b.cyl(0.6, 0.6, 1.6, DARK, [0, 0, 0], 'x', 12);
        for (let i = 0; i < 18; i++) b.box(0.24, 0.75, 0.55, TOOTH, [0, Math.cos(i * 0.349) * 2.6, Math.sin(i * 0.349) * 2.6], [i * 0.349 + 0.5, 0, 0]);
      },
    },
  },
};

interface Built {
  id: ModuleId;
  group: THREE.Group;
  turntable: THREE.Group;
  stages: THREE.Group[];
  spinner: THREE.Group | null;
}

export function createModule(id: ModuleId, seed: number): Built {
  const rng = seeded(seed * 31 + id.length);
  const kind = MODULES[id];
  const group = new THREE.Group();
  const turntable = new THREE.Group();
  const stages = kind.stages.map((draw, i) => {
    const b = new Smith(rng, seed + i, 5);
    draw(b, rng);
    const g = b.build();
    (i === 0 ? group : turntable).add(g);
    return g;
  });
  let spinner: THREE.Group | null = null;
  if (kind.spinner) {
    const b = new Smith(rng, seed + 9, 5);
    kind.spinner.draw(b, rng);
    spinner = b.build();
    spinner.position.set(...kind.spinner.at);
    turntable.add(spinner);
    stages.push(spinner);
  }
  group.add(turntable);
  return { id, group, turntable, stages, spinner };
}

/** Durée de montage d'un module, en secondes. */
export const BUILD_TIME = 5;

interface Mounted extends Built {
  slot: SlotId;
  age: number;
}

/** Les modules posés sur un colosse : on choisit l'emplacement, le reste se monte tout seul. */
export class Mounts {
  readonly group = new THREE.Group();
  /** Étincelle de montage, en coordonnées du corps. */
  onWeld: (at: THREE.Vector3) => void = () => {};
  onChange: () => void = () => {};
  /** Ce que visent toutes les armes montées, dans le monde. */
  quarry: THREE.Vector3 | null = null;
  private mounted = new Map<SlotId, Mounted>();
  private point = new THREE.Vector3();

  get(slot: SlotId): ModuleId | null {
    return this.mounted.get(slot)?.id ?? null;
  }

  /** Bout du tube posé là, dans le monde. */
  muzzle(slot: SlotId, out: THREE.Vector3) {
    return this.mounted.get(slot)?.turntable.localToWorld(out.set(0, 2.2, 10.4)) ?? null;
  }

  building(slot: SlotId) {
    const m = this.mounted.get(slot);
    return !!m && m.age < BUILD_TIME;
  }

  install(slot: SlotId, id: ModuleId, instant = false) {
    this.remove(slot);
    const built = createModule(id, SLOT_IDS.indexOf(slot) + 1);
    built.group.position.set(...SLOTS[slot].at);
    built.turntable.rotation.y = SLOTS[slot].yaw;
    this.group.add(built.group);
    this.mounted.set(slot, { ...built, slot, age: instant ? BUILD_TIME : 0 });
    if (!instant) built.stages.forEach((s) => (s.visible = false));
    this.onChange();
  }

  remove(slot: SlotId) {
    const old = this.mounted.get(slot);
    if (!old) return;
    this.group.remove(old.group);
    old.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.mounted.delete(slot);
    this.onChange();
  }

  update(dt: number, time: number) {
    for (const m of this.mounted.values()) {
      if (m.age < BUILD_TIME) {
        m.age += dt;
        const span = BUILD_TIME / m.stages.length;
        m.stages.forEach((stage, i) => {
          const t = THREE.MathUtils.clamp((m.age - i * span) / (span * 0.45), 0, 1);
          stage.visible = t > 0;
          // La pièce tombe en place et rebondit un peu.
          const k = 1 - t;
          const rest = stage === m.spinner ? MODULES[m.id].spinner!.at[1] : 0;
          stage.position.y = rest + k * k * 9 - Math.sin(t * Math.PI) * k * 1.2;
        });
        if (Math.random() < dt * 14) {
          this.point.set((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4).add(m.group.position);
          this.onWeld(this.point);
        }
        if (m.age >= BUILD_TIME) this.onChange();
        continue;
      }
      // Balayage lent, comme un guetteur.
      const i = SLOT_IDS.indexOf(m.slot);
      const sweep = Math.sin(time * 0.23 + i * 1.9) * 0.45;
      let want = SLOTS[m.slot].yaw + sweep;
      if (this.quarry) {
        m.group.worldToLocal(this.point.copy(this.quarry));
        want = Math.atan2(this.point.x, this.point.z);
      }
      const off = want - m.turntable.rotation.y;
      m.turntable.rotation.y += Math.atan2(Math.sin(off), Math.cos(off)) * Math.min(1, dt * (this.quarry ? 2.2 : 1.2));
      if (m.spinner) m.spinner.rotation[MODULES[m.id].spinner!.axis] += MODULES[m.id].spinner!.speed * dt;
    }
  }
}
