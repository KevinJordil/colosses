import * as THREE from 'three';
import { seeded, wobble, type Rng } from '../random';
import { heightAt, type Obstacle } from '../terrain';
import { Bones, copy, fallTime, play, pose, still, swing, write, type Act, type Pose } from './fall';
import { Hold } from './hold';
import type { Bit, Role } from './mason';
import { level, raise, type Mound } from './mounds';
import { Skirt } from './skirt';
import { Banks, stonesOf } from './banks';
import type { Model } from './stock';
import { stuff } from './matter';

/** Une étape de la démolition, décidée par l'hôte et rejouée partout à l'identique. */
export interface Crack {
  /** Numéro du bâtiment, puis de l'étape, de 1 à 8. */
  b: number;
  step: number;
  /** Où ça ronge, dans le repère du bâtiment. */
  x: number;
  z: number;
  /** Celui à qui la chute est comptée, et l'autre s'ils étaient deux. */
  by: number;
  with: number;
  /** Heure commune. */
  at: number;
}

/** Un endroit où quelque chose va tomber. Repère du bâtiment : un disque, ou une bande depuis (x, z) vers (dx, dz). */
export interface Danger {
  step: number;
  by: number;
  with: number;
  /** Annonce, et chute au début puis au bout de la bande. */
  from: number;
  hit: [number, number];
  x: number;
  z: number;
  dx: number;
  dz: number;
  long: number;
  wide: number;
  disc: boolean;
  /** Part de coque d'une machine de la bonne taille, au plus fort. */
  force: number;
  /** Plus ça tombe de haut, plus ça cogne : le bout d'une cheminée est pire que son pied. */
  far: boolean;
  judged: Set<number>;
}

/** Un carré d'emprise au sol, tant qu'il n'a pas été mangé. */
interface Cell {
  x: number;
  z: number;
  hx: number;
  hz: number;
  from: number;
  top: number;
  gone: boolean;
}

interface Tilt {
  t0: number;
  from: number;
  to: number;
  long: number;
  /** Vitesse de bascule, quand plus rien ne le retient. */
  k: number;
}

export const STEPS = 8;
/** Part du travail faite au début de chaque étape. */
export const SHARE = [0.06, 0.18, 0.31, 0.45, 0.6, 0.76, 0.91, 1];
const UP = new THREE.Vector3(0, 1, 0);
const clamp = THREE.MathUtils.clamp;

const a1 = pose();
const v = new THREE.Vector3();
const axisOf = (dx: number, dz: number) => new THREE.Vector3().crossVectors(UP, v.set(dx, 0, dz)).normalize();

/** Un bâtiment debout, puis de moins en moins. */
export class Building {
  readonly at = new THREE.Vector3();
  readonly r: number;
  readonly size;
  /** Ce qu'il reste à ronger, de 1 à 0. */
  left = 1;
  /** Secondes depuis le dernier coup de dents. */
  idle = 99;
  /** Quelqu'un y travaille en ce moment. */
  get busy() {
    return this.idle < 2.5;
  }
  /** Dernier endroit rongé, dans son repère. */
  bite = { x: 0, z: 0 };
  /** Travail reçu, en secondes d'une machine de la bonne taille. */
  worn = 0;
  steps: Crack[] = [];
  readonly cells: Cell[] = [];
  readonly circles: Obstacle[] = [];
  readonly dangers: Danger[] = [];
  readonly acts: Act[][];
  /** Tout ce qui est tombé est posé : plus rien à calculer. */
  calm = true;
  readonly tough: number;
  /** Secondes entre l'annonce et la chute : un étage, puis tout le reste. Un grand bâtiment prévient plus longtemps, parce qu'une grosse machine recule lentement. */
  readonly warn: number;
  readonly last: number;
  private tilts: Tilt[] = [];
  private pivot = new THREE.Vector3();
  private axis = new THREE.Vector3(1, 0, 0);
  private crack: Float32Array;
  private bones: Bones | null = null;
  private mesh: THREE.Mesh;
  private mounds: Mound[] = [];
  private heap: { mound: Mound; t0: number; long: number } | null = null;
  private skirt: Skirt;
  private banks: Banks;
  private cos: number;
  private sin: number;
  /** Côté rongé en dernier, vers l'extérieur. */
  readonly side = { x: 0, z: 1 };

  constructor(readonly index: number, readonly model: Model, x: number, z: number, readonly yaw: number, readonly group: THREE.Group, private windward: THREE.Vector2) {
    this.size = model.size;
    this.tough = model.tough;
    this.warn = 2.2 + 0.4 * this.size;
    this.last = 3.2 + 0.4 * this.size;
    [this.cos, this.sin] = [Math.cos(yaw), Math.sin(yaw)];
    const main = model.feet;
    this.r = Math.max(...main.map((f) => Math.hypot(Math.abs(f.x) + f.hx, Math.abs(f.z) + f.hz)));
    this.at.set(x, 0, z);
    // Assis dans la pente : les fondations rattrapent le bas, le haut disparaît dans le sable.
    const corners = main.flatMap((f) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => {
      const [wx, wz] = this.toWorld(f.x + i * f.hx, f.z + j * f.hz);
      return heightAt(wx, wz);
    }))).sort((a, b) => a - b);
    this.at.y = corners[Math.floor(corners.length * 0.4)];
    this.acts = model.bits.map(() => []);
    this.crack = new Float32Array(model.bits.length);
    this.mesh = new THREE.Mesh(model.geo, model.material);
    this.dress(this.mesh);
    for (const f of main) this.divide(f);
    this.drift();
    this.skirt = new Skirt(this.mounds, null, (wx, wz) => this.gap(wx, wz), index, []);
    group.add(this.skirt.mesh);
    this.banks = new Banks({ feet: main, at: this.at, cos: this.cos, sin: this.sin, windward, seed: index, stones: stonesOf(model.kind, index) });
    group.add(this.banks.group);
    for (const c of this.circles) c.top = this.at.y + model.tall * 0.9;
  }

  private dress(mesh: THREE.Mesh) {
    mesh.position.copy(this.at);
    mesh.rotation.y = this.yaw;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  toWorld(x: number, z: number): [number, number] {
    return [this.at.x + this.cos * x + this.sin * z, this.at.z - this.sin * x + this.cos * z];
  }
  toLocal(x: number, z: number): [number, number] {
    const [dx, dz] = [x - this.at.x, z - this.at.z];
    return [this.cos * dx - this.sin * dz, this.sin * dx + this.cos * dz];
  }

  /** L'emprise en carreaux, et des cercles inscrits pour ceux qui le contournent. */
  private divide(f: Model['feet'][number]) {
    const [nx, nz] = [Math.max(1, Math.round((f.hx * 2) / 3)), Math.max(1, Math.round((f.hz * 2) / 3))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) this.cells.push({ x: f.x - f.hx + ((i + 0.5) * 2 * f.hx) / nx, z: f.z - f.hz + ((j + 0.5) * 2 * f.hz) / nz, hx: f.hx / nx, hz: f.hz / nz, from: f.from, top: f.top, gone: false });
    if (f.hx < 0.1) return;
    // Sous un pont, on passe : ses piles ont leurs propres cercles.
    if (f.from > 0) return;
    const [long, wide] = f.hx > f.hz ? [f.hx, f.hz] : [f.hz, f.hx];
    const count = Math.min(4, Math.max(1, Math.ceil(long / wide - 0.2)));
    for (let i = 0; i < count; i++) {
      const s = count > 1 ? -1 + (2 * i) / (count - 1) : 0;
      const off = s * (long - wide);
      const [x, z] = this.toWorld(f.x + (f.hx > f.hz ? off : 0), f.z + (f.hx > f.hz ? 0 : off));
      this.circles.push({ x, z, r: Math.max(0.6, wide) });
    }
  }

  /** Le sable s'est entassé contre le mur exposé, et il est entré. */
  private drift() {
    const { model } = this;
    for (const f of model.feet) {
      if (f.from > 0 || f.hx < 0.1 || f.hx + f.hz < 3) continue;
      const [x, z] = this.toWorld(f.x, f.z);
      const push = Math.min(f.hx, f.hz) * 0.55 + 1.5;
      const k = clamp((f.hx + f.hz) / 14, 0.55, 1);
      this.mounds.push(raise(x + this.windward.x * push, z + this.windward.y * push, this.yaw, f.hx + 4.5 * k + 1, f.hz + 6.5 * k + 1, model.drift * k));
    }
    for (const [x, z, rx, rz, h] of model.dunes) this.mounds.push(raise(...this.toWorld(x, z), this.yaw, rx, rz, h));
  }

  /** Mètres jusqu'au mur le plus proche encore debout ; 0 dedans. */
  gap(x: number, z: number, high = 0) {
    return this.nearest(...this.toLocal(x, z), high).d;
  }
  /** Point du mur le plus proche, dans le repère du bâtiment. */
  nearest(x: number, z: number, high = 0) {
    let best = { d: Infinity, x: 0, z: 0 };
    for (const c of this.cells) {
      if (c.gone || c.from > high) continue;
      const [px, pz] = [clamp(x, c.x - c.hx, c.x + c.hx), clamp(z, c.z - c.hz, c.z + c.hz)];
      const d = Math.hypot(x - px, z - pz);
      if (d < best.d) best = { d, x: px, z: pz };
    }
    return best;
  }

  get step() {
    return this.steps.length;
  }
  /** Il ne tient plus, ou il est déjà par terre. */
  get down() {
    return this.steps.length >= STEPS;
  }

  // --- La démolition

  private standing(role?: Role) {
    return this.model.bits.map((_, i) => i).filter((i) => !this.acts[i].length && (!role || this.model.bits[i].role === role) && this.model.bits[i].role !== 'sol');
  }
  private hold: Hold | null = null;
  private lost = new Set<number>();
  /** Retire ces morceaux de ce qui tient ; renvoie tout ce qui perd son appui, ou rien si ça en ferait trop d'un coup. */
  private take(id: number, most: number): number[] | null {
    this.hold ??= new Hold(this.model.bits);
    const kin = this.kin(id).filter((k) => !this.lost.has(k));
    const gone = new Set([...this.lost, ...kin]);
    const { feet } = this.hold;
    if (feet.includes(id) && feet.filter((k) => gone.has(k)).length > feet.length * 0.55) return null;
    // Une tour ou un château d'eau : à chaque hauteur, les deux tiers doivent rester, sinon ça ne tient plus debout.
    if (this.model.style === 'couche' && this.model.bits[id].role !== 'toit' && this.tower(id)) {
      const { bits } = this.model;
      const beside = bits.flatMap((b, i) => (b.role !== 'sol' && b.role !== 'toit' && this.tower(i) && Math.abs(b.mid.y - bits[id].mid.y) < 0.8 ? [i] : []));
      if (beside.filter((k) => gone.has(k)).length > beside.length * 0.36) return null;
    }
    const loose = this.hold.loose(gone);
    if (loose.length > most) return null;
    for (const k of [...kin, ...loose]) this.lost.add(k);
    return [...kin, ...loose];
  }
  /** Ce morceau et tout ce qu'il porte encore. */
  private kin(id: number): number[] {
    return [id, ...this.model.bits.flatMap((b, i) => (b.host === id && !this.acts[i].length ? this.kin(i) : []))];
  }

  tilt(t: number): number {
    let angle = 0;
    for (const s of this.tilts) {
      if (t < s.t0) break;
      const age = t - s.t0;
      const k = Math.min(1, age / s.long);
      angle = s.k ? s.from * Math.cosh(s.k * Math.min(age, s.long)) : s.from + (s.to - s.from) * k * k * (3 - 2 * k);
    }
    return angle;
  }
  /** Une tour bascule seule : l'annexe à son pied reste où elle est. */
  private tower(id: number) {
    if (this.model.style !== 'couche') return true;
    const [f] = this.model.feet;
    const { mid } = this.model.bits[id];
    return Math.abs(mid.x - f.x) < f.hx + 0.8 && Math.abs(mid.z - f.z) < f.hz + 0.8;
  }
  /** Où est ce morceau, à cette heure ; tout se rejoue. */
  poseAt(id: number, t: number, out: Pose): Pose {
    const acts = this.acts[id];
    for (let i = acts.length - 1; i >= 0; i--) if (acts[i].t0 <= t) return play(acts[i], t, out);
    out.p.copy(this.model.bits[id].mid);
    out.q.identity();
    out.s = 1;
    const angle = this.model.bits[id].role === 'sol' || !this.tower(id) ? 0 : this.tilt(t);
    return angle ? swing(out, this.pivot, this.axis, angle) : out;
  }
  private ground(x: number, z: number) {
    return heightAt(...this.toWorld(x, z)) - this.at.y;
  }

  /** Lâche un morceau. `vx, vz` : sa vitesse de côté. `lie` : il continue de basculer au lieu de se poser à plat. */
  private drop(id: number, t0: number, rng: Rng, o: { vx?: number; vz?: number; vy?: number; g?: number; pile?: (x: number, z: number) => number; lie?: THREE.Vector3 }) {
    const bit = this.model.bits[id];
    const from = this.poseAt(id, t0, pose());
    const { vx = 0, vz = 0, vy = 0, g = 9.8, pile, lie } = o;
    const { half, out } = bit;
    const sizes = [half.x, half.y, half.z];
    const thin = sizes.indexOf(Math.min(...sizes));
    const to = pose();
    // Une pièce entière s'écrase sous son propre poids ; un panneau se couche à plat.
    const bulky = !lie && half.y > 0.9 && sizes[thin] > 0.8;
    to.s = bulky ? 0.24 : 1;
    let flat = half.y * to.s;
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, wobble(rng) * (bulky ? 0.25 : 0.7));
    if (lie) {
      to.q.setFromAxisAngle(lie, Math.PI / 2 + wobble(rng) * 0.14).premultiply(yaw.setFromAxisAngle(UP, wobble(rng) * 0.12));
      flat = Math.min(sizes[0], sizes[2]) * 0.55;
    } else if (!bulky && thin !== 1) {
      const way = thin === 0 ? [Math.sign(out?.[0] || vx || 1), 0] : [0, Math.sign(out?.[1] || vz || 1)];
      to.q.setFromAxisAngle(axisOf(way[0], way[1]), Math.PI / 2 + wobble(rng) * 0.16).premultiply(yaw);
      flat = sizes[thin];
    } else to.q.setFromAxisAngle(v.set(wobble(rng), 0, wobble(rng)).normalize(), wobble(rng) * 0.16).premultiply(yaw);
    const over = (x: number, z: number) => this.ground(x, z) + (pile?.(x, z) ?? 0) + flat * 0.8;
    const guess = fallTime(Math.max(0, from.p.y - over(from.p.x, from.p.z)), vy, g);
    to.p.set(from.p.x + vx * guess, 0, from.p.z + vz * guess);
    to.p.y = over(to.p.x, to.p.z);
    const long = Math.max(0.35, fallTime(from.p.y - to.p.y, vy, g));
    this.acts[id].push({ kind: 'drop', t0, long, from, to, vy, g, heavy: Math.min(0.35, half.length() * 0.05), landed: false });
  }
  private crush(id: number, t0: number, ix: number, iz: number) {
    const { half } = this.model.bits[id];
    const from = this.poseAt(id, t0, pose());
    const to = copy(pose(), from);
    to.s = 0.12;
    to.p.set(from.p.x + ix * 0.6, from.p.y - half.y * 0.88 - 0.1, from.p.z + iz * 0.6);
    this.acts[id].push({ kind: 'crush', t0, long: 0.7, from, to });
  }

  /** Joue une étape. Même appel chez tous : le hasard vient du numéro de l'étape. */
  advance(d: Crack) {
    const { model } = this;
    const { bits } = model;
    this.steps.push(d);
    const { step, at: t } = d;
    const rng = seeded(this.index * 977 + step * 131 + 5);
    if (!this.bones) this.awaken();
    this.calm = false;
    // De quel côté, et jusqu'où le trou s'enfonce.
    const foot = model.feet.filter((f) => f.from === 0 && f.hx > 0.1).sort((p, q) => Math.hypot(Math.max(0, Math.abs(d.x - p.x) - p.hx), Math.max(0, Math.abs(d.z - p.z) - p.hz)) - Math.hypot(Math.max(0, Math.abs(d.x - q.x) - q.hx), Math.max(0, Math.abs(d.z - q.z) - q.hz)))[0];
    const [ux, uz] = [(d.x - foot.x) / foot.hx, (d.z - foot.z) / foot.hz];
    const [ox, oz] = Math.abs(ux) > Math.abs(uz) ? [Math.sign(ux), 0] : [0, Math.sign(uz) || 1];
    [this.side.x, this.side.z] = [ox, oz];
    const depth = (ox ? foot.hx : foot.hz) * 2 * 0.46 * (step / 7);
    const [bx, bz] = [ox ? foot.x + ox * foot.hx : d.x, oz ? foot.z + oz * foot.hz : d.z];
    const room = 1.2 + Math.min(foot.hx, foot.hz) * 0.12 * step + step * 0.25;
    const reach = (x: number, z: number, hx = 0, hz = 0) => {
      let best = Infinity;
      for (const k of [0, 0.5, 1]) best = Math.min(best, Math.hypot(Math.max(0, Math.abs(x - bx + ox * depth * k) - hx), Math.max(0, Math.abs(z - bz + oz * depth * k) - hz)));
      return best;
    };
    const near = (id: number) => reach(bits[id].mid.x, bits[id].mid.z, bits[id].half.x, bits[id].half.z);
    // Il reste toujours de quoi mordre jusqu'à la chute : au moins un tiers de l'emprise, la moitié pour une tour.
    if (step < STEPS) {
      const spare = Math.ceil(this.cells.length * (model.style === 'couche' ? 0.5 : 0.34));
      let left = this.cells.filter((c) => !c.gone).length;
      for (const c of this.cells.filter((c) => !c.gone && reach(c.x, c.z) < room).sort((p, q) => reach(p.x, p.z) - reach(q.x, q.z))) if (left > spare) (left--, (c.gone = true));
    }
    this.shrink();
    bits.forEach((_, i) => (this.crack[i] = Math.max(this.crack[i], clamp(0.16 + step * 0.13 - near(i) * (0.035 - step * 0.003), 0, 1))));

    /** Broie ce que la machine a sous les dents. */
    const eat = () => {
      for (const i of this.standing().sort((p, q) => near(p) - near(q))) if (bits[i].lo.y < 1.2 && bits[i].mid.y < 4.2 && near(i) < room * 0.55 && !(bits[i].role === 'socle' && step < 5) && !this.lost.has(i)) for (const k of this.take(i, 2 + step) ?? []) {
        if (bits[k].lo.y < 1.2) this.crush(k, t + rng() * 0.4, -ox, -oz);
        else this.drop(k, t + 0.2 + rng() * 0.3, rng, { vx: ox * 1.5, vz: oz * 1.5 });
      }
    };
    const walls = (share: number, high: number) => {
      const list = this.standing('mur').sort((p, q) => near(p) + Math.abs(bits[p].mid.y - high) * 0.3 - near(q) - Math.abs(bits[q].mid.y - high) * 0.3);
      let left = Math.max(1, Math.round(share * bits.filter((b) => b.role === 'mur').length));
      let n = 0;
      for (const id of list) {
        if (left <= 0) break;
        if (this.lost.has(id)) continue;
        const all = this.take(id, 3 + step);
        if (!all) continue;
        left -= Math.max(1, all.length * 0.5);
        n++;
        for (const i of all) {
        const out = bits[i].out ?? [ox, oz];
        const push = 0.8 + rng() * 1.8;
        this.drop(i, t + 0.1 + n * 0.16 + rng() * 0.2, rng, { vx: out[0] * push + wobble(rng) * 0.4, vz: out[1] * push + wobble(rng) * 0.4, vy: 0.4 });
        }
      }
    };
    const hang = (share: number) => {
      const all = bits.filter((b) => b.role === 'plancher').length;
      let list = this.standing('plancher').filter((i) => bits[i].mid.y > 3.4);
      if (!list.length) list = this.standing('socle').filter((i) => bits[i].mid.y > 3);
      list.sort((p, q) => Math.round(near(p) / 2.5) - Math.round(near(q) / 2.5) || bits[q].mid.y - bits[p].mid.y);
      const wanted = clamp(Math.round(share * all), 1, 5);
      const chosen: number[] = [];
      const kids = new Map<number, number[]>();
      for (const id of list) {
        if (chosen.length >= wanted) break;
        if (this.lost.has(id)) continue;
        const all = this.take(id, 6 + step);
        if (all) (chosen.push(id), kids.set(id, all));
      }
      // Plus rien ne pend : c'est un pan de mur qui se penche.
      if (!chosen.length) for (const id of this.standing('mur').filter((i) => !this.lost.has(i)).sort((p, q) => near(p) - near(q))) {
        const all = this.take(id, 14);
        if (!all) continue;
        chosen.push(id);
        kids.set(id, all);
        break;
      }
      const axis = axisOf(ox, oz);
      let [cx, cz, wide] = [0, 0, 0];
      const fall = t + this.warn;
      let land = fall;
      chosen.forEach((i, n) => {
        const { mid, half, hi } = bits[i];
        cx += mid.x / chosen.length;
        cz += mid.z / chosen.length;
        wide = Math.max(wide, Math.max(half.x, half.z));
        const pivot = new THREE.Vector3(mid.x - ox * half.x, hi.y, mid.z - oz * half.z);
        const angle = clamp(1.1 / (Math.abs(ox) * half.x + Math.abs(oz) * half.z), 0.1, 0.34);
        for (const k of kids.get(i)!) {
          this.acts[k].push({ kind: 'hang', t0: t, from: this.poseAt(k, t, pose()), pivot, axis, angle, warn: this.warn });
          const kid = k !== i;
          const out = kid ? (bits[k].out ?? [ox, oz]) : [ox, oz];
          const push = kid ? 0.6 + rng() * 1.6 : 1.3 + rng() * 1.2;
          this.drop(k, fall + n * 0.13 + (kid ? rng() * 0.12 : 0), rng, { vx: out[0] * push + ox, vz: out[1] * push + oz });
        }
        const act = this.acts[i][this.acts[i].length - 1] as Extract<Act, { kind: 'drop' }>;
        land = Math.max(land, act.t0 + act.long - 0.15);
      });
      this.dangers.push({ step, by: d.by, with: d.with, from: t, hit: [land, land], x: cx + ox * 2.6, z: cz + oz * 2.6, dx: ox, dz: oz, long: clamp(wide + 2.6, 5, 8), wide: 0, disc: true, force: 0.15, far: false, judged: new Set() });
    };
    const lean = (to: number, long: number) => {
      // L'axe ne change plus une fois qu'il penche.
      if (!this.tilts.length) {
        this.axis.copy(axisOf(ox, oz));
        const base = model.style === 'couche' ? model.feet[0] : foot;
        this.pivot.set(base.x + ox * base.hx * 0.75, 0, base.z + oz * base.hz * 0.75);
      }
      this.tilts.push({ t0: t, from: this.tilt(t), to, long, k: 0 });
    };

    if (step === 1) eat();
    if (step === 2) (eat(), walls(0.09, 4));
    if (step === 3) (eat(), walls(0.13, 7));
    if (step === 4) hang(0.12);
    if (step === 5) {
      eat();
      walls(0.15, model.tall * 0.7);
      const props = this.standing('toit').sort((p, q) => near(p) - near(q));
      for (const i of props.slice(0, Math.ceil(props.length / 2)).flatMap((i) => (this.lost.has(i) ? [] : (this.take(i, 4) ?? [])))) this.drop(i, t + 0.5 + rng() * 0.6, rng, { vx: ox * 3, vz: oz * 3, vy: 1 });
    }
    if (step === 6) hang(0.17);
    if (step === 7) (eat(), walls(0.09, model.tall * 0.4), lean(model.style === 'couche' ? 0.075 : model.style === 'ecrase' ? clamp(0.7 / model.tall, 0.03, 0.06) : 0.012, 2.6));
    if (step === STEPS) this.collapse(d, rng, t, lean);
    // La lumière entre par les trous.
    if (step < STEPS && step !== 1) model.hollow.ease(new Set(this.acts.flatMap((a, i) => (a.length ? [i] : []))));
    this.settle();
  }

  /** Les cercles suivent ce qui reste debout. */
  private shrink() {
    for (const c of this.circles) {
      if (c.r < 0) continue;
      const [x, z] = this.toLocal(c.x, c.z);
      const mine = this.cells.filter((k) => Math.hypot(k.x - x, k.z - z) < c.r + 1);
      if (mine.filter((k) => k.gone).length > mine.length * 0.45) Object.assign(c, { r: -1e4, top: undefined });
    }
  }

  private collapse(d: Crack, rng: Rng, t: number, lean: (to: number, long: number) => void) {
    const { model } = this;
    const { bits, tall, style } = model;
    const start = t + this.last;
    const main = style === 'couche' ? model.feet[0] : model.feet.reduce((p, q) => (p.hx * p.hz > q.hx * q.hz ? p : q));
    // Une fois penché, il tombe de ce côté-là, même si quelqu'un vient ronger l'autre.
    const [ox, oz] = this.tilts.length ? [Math.round(-this.axis.z), Math.round(this.axis.x)] : [this.side.x, this.side.z];
    const E = Math.abs(ox) * main.hx + Math.abs(oz) * main.hz;
    const S = Math.abs(oz) * main.hx + Math.abs(ox) * main.hz;
    const share = { by: d.by, with: d.with, step: d.step, from: t, dx: ox, dz: oz, disc: false, judged: new Set<number>() };
    const all = this.standing();
    if (style === 'couche') {
      lean(0.11, this.last);
      const [k, from] = [Math.sqrt(14.7 / tall), 0.11];
      const when = (angle: number) => start + Math.acosh(angle / from) / k;
      this.tilts.push({ t0: start, from, to: 0, long: when(1.5) - start, k });
      const way = new THREE.Vector3();
      for (const i of all) {
        if (!this.tower(i)) {
          this.drop(i, start + 0.5 + rng() * 0.9, rng, { vx: (bits[i].out?.[0] ?? 0) * 1.2, vz: (bits[i].out?.[1] ?? 0) * 1.2 });
          continue;
        }
        const high = bits[i].mid.y / tall;
        const at = when(high < 0.16 ? 0.3 : (high > 0.55 ? 0.82 : 1.05) + rng() * 0.1);
        const p = this.poseAt(i, at, a1).p;
        const spin = from * k * Math.sinh(k * (at - start));
        way.copy(p).sub(this.pivot);
        const speed = new THREE.Vector3().crossVectors(this.axis, way).multiplyScalar(spin);
        this.drop(i, at, rng, { vx: speed.x * 0.85, vz: speed.z * 0.85, vy: Math.min(0, speed.y), lie: high < 0.16 ? undefined : this.axis });
      }
      const long = tall * 1.02;
      const land = when(1.25);
      this.dangers.push({ ...share, hit: [land - 0.7, land + 0.2], x: main.x, z: main.z, long, wide: S + 1.6, force: 0.6, far: true });
      this.pour(main.x + ox * long * 0.42, main.z + oz * long * 0.42, S + 3.2, long * 0.6, Math.atan2(ox, oz), start + 1.6, land - start);
    } else {
      const spans = style === 'travees';
      if (!spans) lean(clamp(1.5 / tall, 0.06, 0.12), this.last);
      const spread = Math.max(0.5, (2 * E) / (spans ? 16 : 13));
      const [px, pz] = [main.hx + 4, main.hz + 4];
      const heap = (x: number, z: number) => model.heap * Math.max(0, 1 - ((x - main.x) / px) ** 2 - ((z - main.z) / pz) ** 2);
      let last = start;
      for (const i of all) {
        const { mid, role, out } = bits[i];
        const s = clamp((E - ((mid.x - main.x) * ox + (mid.z - main.z) * oz)) / (2 * E), 0, 1);
        const at = start + s * spread + rng() * 0.16 + (role === 'socle' ? 0.12 : 0);
        const push = (mid.y / tall) * (0.6 + rng() * 1.6);
        const burst = role === 'mur' ? 0.7 + rng() * 1.3 : 0;
        const layer = 0.1 + 0.75 * clamp(mid.y / tall, 0, 1);
        this.drop(i, at, rng, { vx: ox * push + (out?.[0] ?? 0) * burst, vz: oz * push + (out?.[1] ?? 0) * burst, g: 6.8, pile: (x, z) => heap(x, z) * layer });
        const act = this.acts[i][this.acts[i].length - 1] as Extract<Act, { kind: 'drop' }>;
        last = Math.max(last, act.t0 + act.long);
      }
      const margin = clamp(tall * 0.2, 2, 4);
      const long = 2 * E + 3 + margin;
      this.dangers.push({ ...share, hit: [start + spread + 1.2, start + 0.8], x: main.x - ox * (E + 3), z: main.z - oz * (E + 3), long, wide: S + 3, force: 0.55, far: false });
      this.pour(main.x + ox, main.z + oz, px, pz, 0, start + 0.7, last - start - 0.4);
    }
    this.over = start + 0.6;
  }
  private later: (() => void) | null = null;
  /** Quand plus rien ne tient debout. */
  private over = Infinity;

  /** Le tas de gravats qui restera. */
  private pour(x: number, z: number, rx: number, rz: number, turn: number, t0: number, long: number) {
    const mound = raise(...this.toWorld(x, z), this.yaw + turn, rx, rz, this.model.heap, 0);
    this.heap = { mound, t0, long: Math.max(1.4, long) };
    this.mounds.push(mound);
    const stone = this.model.kind === 'cheminee' || this.model.kind === 'usine' ? ['#8a4a34', '#7d6a58', '#93806a'] : this.model.kind === 'citerne' ? ['#6d5a48', '#7a6a58'] : ['#94897a', '#a3967f', '#80766a'];
    // Fabriquer le tas prend quelques millisecondes : on attend l'image d'après, il ne se voit pas encore.
    this.later = () => {
      this.skirt.free();
      this.skirt = new Skirt(this.mounds.slice(0, -1), mound, () => 9, this.index, stone.map((c) => stuff('gravats', c, 0.5, 0.35)));
      this.group.add(this.skirt.mesh);
    };
  }

  private awaken() {
    const { geo, material, bits } = this.model;
    const mesh = new THREE.SkinnedMesh(geo, material);
    mesh.bindMode = 'detached';
    this.bones = new Bones(bits.length);
    this.bones.computeBoneTexture();
    mesh.bind(this.bones, new THREE.Matrix4());
    // Large : un morceau peut tomber loin de son bâtiment.
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.model.tall / 2, 0), this.r + this.model.tall + 6);
    this.mesh.removeFromParent();
    this.mesh = mesh;
    this.dress(mesh);
    this.pose(-1e9);
  }

  private pose(t: number) {
    const { bits } = this.model;
    const { boneMatrices } = this.bones!;
    for (let i = 0; i < bits.length; i++) write(boneMatrices as Float32Array, i * 16, this.poseAt(i, t, a1), bits[i].mid, this.crack[i], this.acts[i].length && this.acts[i][0].t0 <= t ? 1 : 0);
    this.bones!.touched();
  }
  /** Une dernière image à écrire, même si plus rien ne bouge. */
  private settle() {
    this.calm = false;
  }

  /** Avance l'image ; `land` est appelé pour chaque morceau qui touche terre. */
  update(t: number, land: (at: THREE.Vector3, big: number, late: number) => void) {
    this.model.hollow.tick(1);
    if (this.later) {
      this.later();
      this.later = null;
    } else if (this.heap) {
      const { mound, t0, long } = this.heap;
      const k = clamp((t - t0) / long, 0, 1);
      mound.grow = k * k * (3 - 2 * k);
      this.skirt.rise(mound.grow);
      if (k === 1) this.heap = null;
    }
    if (t > this.over) {
      this.over = Infinity;
      for (const c of this.cells) c.gone = true;
      for (const c of this.circles) Object.assign(c, { r: -1e4, top: undefined });
    }
    if (this.calm || !this.bones) return;
    let moving = this.over < Infinity || !!this.heap;
    const end = this.tilts[this.tilts.length - 1];
    if (end && t < end.t0 + end.long + 0.1) moving = true;
    this.acts.forEach((acts) => {
      const act = acts[acts.length - 1];
      if (!act) return;
      if (!still(act, t)) moving = true;
      if (act.kind !== 'drop' || act.landed || t < act.t0 + act.long) return;
      act.landed = true;
      const i = this.acts.indexOf(acts);
      const { half } = this.model.bits[i];
      const [x, z] = this.toWorld(act.to.p.x, act.to.p.z);
      land(v.set(x, act.to.p.y + this.at.y, z), half.length(), t - act.t0 - act.long);
    });
    this.pose(t);
    if (!moving) this.calm = true;
  }

  /** Gravité d'un danger en ce point du monde, de 0 (à l'abri) à 1, et l'heure où ça tombe là. `girth` : largeur de la machine. */
  peril(d: Danger, wx: number, wz: number, girth = 0): { force: number; at: number } {
    const [x, z] = this.toLocal(wx, wz);
    const [rx, rz] = [x - d.x, z - d.z];
    if (d.disc) {
      const off = Math.hypot(rx, rz) - girth;
      return { force: off > d.long ? 0 : 1 - 0.45 * clamp(off / d.long, 0, 1), at: d.hit[0] };
    }
    const [s, w] = [rx * d.dx + rz * d.dz, Math.abs(rx * d.dz - rz * d.dx)];
    const k = clamp(s / d.long, 0, 1);
    if (s < -girth || s > d.long + girth || w > d.wide + girth) return { force: 0, at: d.hit[0] };
    return { force: (d.far ? 0.3 + 0.7 * k : 1) * (w > d.wide || s > d.long ? 0.6 : 1), at: d.hit[0] + (d.hit[1] - d.hit[0]) * k };
  }

  free() {
    this.mesh.removeFromParent();
    this.bones?.dispose();
    this.skirt.free();
    this.banks.free();
    for (const m of this.mounds) level(m);
  }
  readonly bitOf = (id: number): Bit => this.model.bits[id];
}
