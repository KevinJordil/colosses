import * as THREE from 'three';
import { YELLOW } from '../chassis';
import type { Machine } from '../machine';
import { BRASS, CHROME, RUBBER } from '../machinery';
import { grit } from '../materials';
import { Batch, matte, metal, riveted, type V3 } from '../parts';
import type { Plan } from '../plans';
import { BURNT, CASTING, CREAM, MINIUM, TAR } from '../relics';
import { seeded } from '../random';
import { Struts } from '../struts';
import { giantRadius, pleats, seam } from './kinds';
import { forged, type Rise, type Shape } from './shape';

/** Cuir de sellerie, sang-de-bœuf, rapiécé. */
const HIDE = matte('#8a3220');
const DEEP = matte('#4a1c14');
/** Les quatre glissières, au ras du cuir mais dehors : côté, et hauteur en parts de la caisse. Celles du bas passent au-dessus des roues et des hanches. */
const RODS = [[-1, 0.8, YELLOW], [1, 0.84, CHROME], [-1, 0.2, CHROME], [1, 0.16, MINIUM]] as const;
/** Durites tendues d'un cadre à l'autre : écart au-delà des glissières, flèche, épaisseur. Toutes partent de la même hauteur. */
const HOSES = [[0.42, 1, 0.1], [0.64, 0.7, 0.06], [-0.44, 0.85, 0.09]] as const;
/** Le plus gros pli, et ce qu'il gagne quand le soufflet est plein. */
const [FAT, SWELL] = [1.24, 1.06];
const HOOK = 0.52;
const SEGMENTS = 14;
/** Durée d'une respiration, en secondes. */
export const BREATH = 3.4;

/** La caisse coupée en deux, et entre les moitiés un soufflet d'orgue qui respire. */
export class Bellows implements Shape {
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly loose: THREE.Object3D[];
  readonly keep: Shape['keep'];
  private folds: THREE.Group;
  private hoses: THREE.InstancedMesh;
  private ends: THREE.Vector3[];
  private o = new THREE.Object3D();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private gap: number;
  private phase = 0;

  constructor(plan: Plan, _team: string, seed: number) {
    const { w, h, u } = plan.stock!;
    const gap = (this.gap = pleats(plan.stock!));
    const mid = seam(plan.stock!);
    // Entre deux roues géantes, tout se serre : rien ne doit passer dans les rayons.
    const tight = plan.shapes.includes('geantes');
    const side = tight ? w / 2 - 0.32 * u : w * 0.52;
    const rail = side + 0.3 * u;
    const [top, low] = [h * 0.95, plan.base === 'roues' ? -0.2 * h : Math.max(-0.36 * h, -1.15 * u)];
    const mast = Math.min(side, w * 0.5);
    // Dessiné entre -1/2 et 1/2, puis étiré : les plis s'ouvrent et se ferment pour de vrai.
    this.folds = forged(seed, (b) => {
      const n = 7;
      const ring = (z: number, k: number) => Array.from({ length: 25 }, (_, i): V3 => {
        const a = -(i / 24) * Math.PI * 2;
        const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.42;
        return [(soft(Math.sin(a)) * side * k) / (FAT * SWELL), (soft(Math.cos(a)) * (top - low) * k) / (2 * FAT * SWELL) + Math.sin(z * 9) * 0.02 * h, z];
      });
      for (let i = 0; i < n; i++) {
        const [a, m, c] = [i, i + 0.5, i + 1].map((t) => t / n - 0.5);
        // Chaque pli a sa taille : ça se voit qu'on l'a recousu.
        const big = 1.14 + (i % 3) * 0.045;
        b.shell([ring(a, 0.8), ring(m, big)], i === 2 ? matte('#4b4a30') : i === 5 ? matte('#7c5a34') : HIDE, true, false);
        b.shell([ring(m, big), ring(c, 0.8)], i === 4 ? matte('#7c5a34') : DEEP, true, false);
        const hoop = ring(m, big * 1.005);
        for (let j = 1; j < hoop.length; j++) b.beam(hoop[j - 1], hoop[j], 0.022, i % 3 === 1 ? BRASS : CASTING, true);
      }
    });
    this.folds.position.set(0, (top + low) / 2, mid);
    // Un cadre au bord de chaque moitié ; il coulisse avec elle. L'avant tient quatre tiges, l'arrière les quatre
    // fourreaux où elles glissent : ouvertes ou fermées, les deux moitiés restent tenues.
    // Entre deux roues géantes, il n'y a pas la place de laisser pendre des durites.
    const hoses = tight ? [] : HOSES;
    const long = gap * 0.7;
    this.frames = [1, -1].map((s) => {
      const frame = forged(seed + 2, (b) => {
        for (const x of [-1, 1]) b.box(0.24 * u, top - low, 0.3 * u, riveted(s > 0 ? CREAM : TAR, -0.18 * u), [x * mast, (top + low) / 2, 0]);
        for (const y of [top, low]) b.box(mast * 2 + 0.24 * u, 0.24 * u, 0.3 * u, riveted(s > 0 ? CREAM : TAR, -0.18 * u), [0, y, 0]);
        b.box(mast * 2, top - low, 0.08 * u, metal('#2a211c', 0.8), [0, (top + low) / 2, 0]);
        for (const [x, y, mat] of RODS) {
          const [px, py] = [x * rail, y * h];
          b.cyl(0.2 * u, 0.2 * u, 0.46 * u, CASTING, [px, py, 0], 'z', 14);
          b.beam([x * mast, py, 0], [px, py, 0], 0.26 * u, CASTING);
          if (s > 0) b.cyl(0.1 * u, 0.1 * u, long, mat, [px, py, -long / 2], 'z', 12);
          else {
            b.cyl(0.16 * u, 0.16 * u, long, BURNT, [px, py, long / 2], 'z', 14);
            b.cyl(0.21 * u, 0.21 * u, 0.2 * u, BRASS, [px, py, long - 0.1 * u], 'z', 14);
          }
        }
        for (const [x, , r] of hoses) {
          b.beam([Math.sign(x) * mast, HOOK * h, 0], [Math.sign(x) * rail + x * u, HOOK * h, 0], 0.14 * u, CASTING);
          b.cyl(r * 1.9 * u, r * 1.9 * u, 0.4 * u, BRASS, [Math.sign(x) * rail + x * u, HOOK * h, 0], 'z', 10);
        }
      });
      frame.position.z = mid + (s * gap) / 2;
      this.cab.add(frame);
      return frame;
    });
    // Des durites d'une moitié à l'autre : elles pendent quand il se ferme, et se tendent quand il s'ouvre.
    const link = new Batch(seeded(seed + 1));
    link.cyl(1, 1, 1.06, RUBBER, [0, 0, 0], 'z', 8);
    link.cyl(1.22, 1.22, 0.16, CASTING, [0, 0, 0.42], 'z', 8);
    this.hoses = new THREE.InstancedMesh(link.geometry(), grit, hoses.length * SEGMENTS);
    this.hoses.castShadow = this.hoses.receiveShadow = true;
    this.hoses.frustumCulled = false;
    this.ends = hoses.map(([x]) => new THREE.Vector3(Math.sign(x) * rail + x * u, HOOK * h, 0));
    this.cab.add(this.folds, this.hoses);
    this.loose = [this.folds, ...this.frames];
    this.keep = [{ x: 0, z: mid, r: gap * 0.55 }];
    this.mid = mid;
    this.u = u;
    if (tight) {
      // L'essieu des roues géantes passe en plein soufflet : quatre bras télescopiques de chaque côté le poussent contre les cadres.
      const axle = giantRadius(plan.stock!) - plan.mount.ride;
      this.struts = new Struts(this.cab, seeded(seed + 7), u);
      for (const x of [-1, 1]) for (const i of [0, 1]) for (const y of [low / h + 0.08, 0.66]) {
        const hub = new THREE.Vector3(x * (w / 2 + 0.34 * u), axle, 0);
        const foot = new THREE.Vector3(x * (w / 2 + 0.3 * u), y * h, 0);
        const short = Math.hypot(foot.x - hub.x, foot.y - hub.y, Math.max(0, Math.abs(mid + ((i ? -1 : 1) * gap) / 2) - gap * 0.14));
        const lug = forged(seed + 9, (b) => b.box(0.4 * u, 0.5 * u, 0.4 * u, CASTING, [0, 0, 0]));
        this.frames[i].add(lug);
        lug.position.copy(foot);
        this.struts.ram({ on: null, at: hub }, { on: this.frames[i], at: foot }, 0.14 * u, short / 1.12, y > 0 ? CASTING : YELLOW);
      }
    }
    this.pull(0, 0);
  }
  private frames: THREE.Group[];
  private struts?: Struts;
  private mid: number;
  private u: number;

  update(dt: number, who: Machine, rise: Rise) {
    const before = this.phase;
    this.phase = (this.phase + dt / BREATH) % 1;
    // Il inspire lentement, puis se vide d'un coup.
    const t = this.phase;
    const full = t < 0.62 ? Math.sin((t / 0.62) * Math.PI * 0.5) ** 2 : Math.max(0, 1 - ((t - 0.62) / 0.2) ** 0.7);
    if (before < 0.62 && t >= 0.62) who.puff = true;
    who.inhale = t < 0.62 ? full : 0;
    const slide = (full - 0.45) * this.gap * 0.3;
    who.stretch = slide;
    this.pull(full, slide);
    // À chaque souffle la caisse se cabre un peu, comme une péniche sur une vague.
    rise.pitch += (full - 0.5) * 0.025;
    rise.y += full * 0.02 * this.gap;
  }

  /** Écarte les cadres, et tend tout ce qui va de l'un à l'autre. */
  private pull(full: number, slide: number) {
    const span = this.gap + slide * 2;
    const fat = 1 + full * (SWELL - 1);
    this.folds.scale.set(fat, fat, span - 0.2 * this.u);
    this.frames.forEach((f, i) => (f.position.z = this.mid + ((i ? -1 : 1) * span) / 2));
    this.struts?.update();
    // Une durite garde sa longueur : la flèche suit l'écart.
    const sag = Math.sqrt(Math.max(0.01, 0.375 * span * (this.gap * 1.45 - span)));
    const { a, b, o, u } = this;
    this.ends.forEach((end, k) => {
      const [, deep, r] = HOSES[k];
      const at = (i: number, out: THREE.Vector3) => {
        const t = i / SEGMENTS;
        return out.set(end.x, end.y - 4 * t * (1 - t) * sag * deep, this.mid + (t - 0.5) * span);
      };
      for (let i = 0; i < SEGMENTS; i++) {
        at(i, a);
        at(i + 1, b);
        o.position.copy(a).add(b).multiplyScalar(0.5);
        o.lookAt(b);
        o.scale.set(r * u, r * u, a.distanceTo(b));
        o.updateMatrix();
        this.hoses.setMatrixAt(k * SEGMENTS + i, o.matrix);
      }
    });
    this.hoses.instanceMatrix.needsUpdate = true;
  }
}
