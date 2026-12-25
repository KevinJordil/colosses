import * as THREE from 'three';
import { YELLOW } from '../chassis';
import type { Machine } from '../machine';
import { BRASS } from '../machinery';
import { DARK, IRON, matte, metal, placed, riveted, RUSTY, type Batch, type Mat, type V3 } from '../parts';
import type { Plan } from '../plans';
import { pick, seeded, wobble, type Rng } from '../random';
import { BURNT, CASTING, CREAM, flue, ladder, LAGGING, MINIUM, shack, STEEL, TAR, ZINC, type Flue } from '../relics';
import { barrel, type Moored } from './berths';
import { gumAt, seam } from './kinds';
import { stay, type Stand } from './mounts';
import { damp, forged, type Rise, type Shape } from './shape';

/** Hauteur d'un étage, en u : à peu près la taille d'un membre d'équipage. */
const STOREY = [1.55, 1.4, 1.3];
const PLANK = [matte('#4a3a2b'), matte('#5b4833'), matte('#3b2f25')];
const WALLS: Mat[] = [ZINC, ZINC, RUSTY, MINIUM, CREAM, LAGGING, metal('#5f6f6c', 0.7), metal('#7a5a2c', 0.75), metal('#4f5a66', 0.7)];
const LINEN = [matte('#b9ad93'), matte('#8f9aa0'), matte('#7d3b2c'), matte('#a59a6a'), matte('#4d5b63')];
const LAMPS = ['#ffb25c', '#ffa24e', '#ff8f36', '#ffc98a'];

/** Un quartier : un rectangle de pont où empiler des cabanes. */
interface Site {
  y: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  floors: number;
  /** Le grand quartier : c'est lui qui porte la citerne et la hune. */
  main: boolean;
  /** Hauteur des pilotis dessous. */
  stilts: number;
  /** Ce qui dépasse du pont, derrière ou devant, et qu'il faut reprendre par des jambes de force. */
  hung: number;
  /** Pareil devant. */
  fore: number;
  /** De combien les étages du haut peuvent déborder à droite. */
  wide: number;
  astride: boolean;
}

interface Floor {
  y: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Une fenêtre : où elle est, et qui s'y penche peut-être. */
interface Pane {
  at: THREE.Matrix4;
  w: number;
  h: number;
  floor: number;
  who: boolean;
}

/** Où la ville tient sur cette machine : jamais dans la trémie, le crible, la course du harpon ni le soufflet. */
function sites(plan: Plan): Site[] {
  const stock = plan.stock!;
  const { base, w, h, l, u, size } = stock;
  const has = (id: Plan['shapes'][number]) => plan.shapes.includes(id);
  const deck = plan.deck!;
  const plain = { stilts: 0, hung: 0, fore: 0, wide: 0, astride: false, y: deck };
  if (has('foreuse')) {
    // Sur le dos de la foreuse, une selle de cabanes : elle bascule avec le fût.
    const { r, from, to } = barrel(plan);
    // Avec un soufflet, le fût est court : la selle avance jusqu'à la couronne, et reste assez longue pour un toit.
    const z0 = from + 0.3 * u;
    // Sur des roues, le harpon est vissé au milieu du fût : la ville reste derrière lui.
    const most = base === 'roues' && !plan.gap ? -1.05 * u - barrel(plan).z : Infinity;
    return [{ ...plain, y: r * 1.02, x0: -r * 0.86, x1: r * 0.86, z0, z1: Math.min(most, Math.max(to - 1.9 * u, z0 + 2.3 * u)), floors: [2, 2, 3][size - 1], main: true, astride: true }];
  }
  const { gap = 0 } = plan;
  const cut = seam(stock);
  const [tail, nose] = [cut - gap / 2 - 0.4 * u, cut + gap / 2 + 0.4 * u];
  const end = plan.l / 2 - 0.12 * u;
  // Au-dessus d'une mâchoire, la rue passe par-dessus le museau.
  const stilts = has('machoires') && !has('batterie') ? Math.max(0, gumAt(stock) + h * 0.62 + 0.22 * u - deck) : 0;
  const rear = has('machoires') && !gap ? -l * 0.42 + 0.35 * u : -end;
  const half = has('geantes') ? w * 0.5 + 0.1 * u : base === 'chenilles' ? w * 0.52 : w * 0.5;
  const y = deck + stilts;
  if (base === 'chenilles') {
    const all = { ...plain, y, stilts, x0: -half, x1: half };
    const floors = [3, 3, 4][size - 1];
    if (!gap) return [{ ...all, z0: rear, z1: end, floors, main: true }];
    return [{ ...all, z0: nose, z1: end, floors, main: true }, { ...all, y: deck, stilts: 0, z0: -end, z1: tail, floors: floors - 1, main: false }];
  }
  const { at: [, , hz], w: hole } = stock.intake;
  const pit = { z: hz + (Math.sign(hz - cut) * gap) / 2, r: hole * (base === 'roues' ? 0.72 : 0.78) + 0.12 * u };
  if (base === 'roues') {
    // À gauche il y a le crible et son échelle, au milieu le harpon : la ville monte à droite, à l'avant, et déborde au-dessus des roues.
    // Sous le canon du harpon, il faut la place de sa bouche : la ville commence après, et dépasse devant.
    const z0 = gap ? nose + 0.1 * u : 0.012 * plan.l + 1.75 * u;
    const z1 = Math.max(end + (stilts ? 0 : 0.35 * u), z0 + 2.3 * u);
    return [{ ...plain, y, stilts, x0: -0.46 * u, x1: half, z0, z1, fore: stilts ? 0 : z1 - end, floors: [3, 4, 4][size - 1], main: true, wide: has('geantes') ? 0 : 0.7 * u }];
  }
  // Sur des pattes, la trémie prend tout le milieu : un immeuble pendu derrière elle.
  const back = pit.z - pit.r;
  const z0 = Math.min(back - 1.75 * u, -end);
  // Rien devant la trémie : le tamis passe juste là.
  return [{ ...plain, x0: -half, x1: half, z0, z1: back, floors: [3, 4, 4][size - 1], main: true, hung: Math.max(0, -end - z0) }];
}

/** Une ville debout sur le toit : des étages de cabanes, une citerne, une hune. Plus il y a de monde à bord, plus elle s'éclaire et plus elle déborde. */
export class Town implements Shape {
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly loose: THREE.Object3D[] = [];
  readonly keep: Shape['keep'] = [];
  readonly moored: Moored[] = [];
  readonly sweeps: THREE.Object3D[] = [];
  readonly stands: Stand[] = [];
  readonly nest = new THREE.Vector3();
  /** Fenêtres allumées et leurs habitants, foyer par foyer. */
  readonly homes: THREE.Group[] = [];
  /** Cabanes de fortune : une de plus quand on s'entasse. */
  readonly annexes: { object: THREE.Group; size: number }[] = [];
  /** Part de la ville habitée, de 0 à 1. */
  private life = -1;
  private shown = 0;
  private mast: THREE.Group;

  constructor(plan: Plan, private team: string, seed: number, exhausts: THREE.Object3D[]) {
    const { u, size } = plan.stock!;
    const tall = STOREY[size - 1] * u;
    const panes: { pane: Pane; holder: THREE.Object3D }[] = [];
    const smoke: { at: V3; holder: THREE.Object3D }[] = [];
    this.mast = new THREE.Group();
    // Entre le soufflet et l'avant, plus de place pour le harpon à côté de la ville, seulement sous le crible : il monte sur son toit.
    if (plan.gap && plan.base === 'roues' && !plan.shapes.includes('foreuse')) {
      const long = plan.l / 2 + 4.2 * u;
      // Une tôle qu'on ne voit pas : elle prend la place, rien ne s'y soude.
      const taken = forged(seed, (b) => b.box(1.6 * u, 0.04 * u, long, IRON, [0, 0, 0]));
      taken.position.set(-1.27 * u, plan.deck! + 0.3 * u, plan.l / 2 + 0.6 * u - long / 2);
      taken.visible = false;
      this.cab.add(taken);
      this.loose.push(taken);
    }
    sites(plan).forEach((site, n) => {
      const rng = seeded(seed + n * 53);
      const holder = new THREE.Group();
      const saddle = site.astride ? barrel(plan) : null;
      if (saddle) {
        holder.position.set(0, saddle.y, saddle.z);
        holder.rotation.x = saddle.tilt;
      }
      const floors = this.stack(site, tall, u, rng);
      const own: Pane[] = [];
      const tops: V3[] = [];
      const block = forged(seed + n, (b) => {
        this.footing(b, site, u, plan, rng);
        floors.forEach((f, i) => this.storey(b, f, floors[i + 1], i, tall, u, rng, own, floors[i - 1]));
        if (site.main) tops.push(...this.crown(b, floors, tall, u, rng));
        this.washing(b, floors, tall, u, rng, site);
      }, 0.24 * u);
      holder.add(block);
      this.relief.push(block);
      this.moored.push({ object: holder, z: saddle ? saddle.z : plan.cut !== undefined && plan.shapes.includes('machoires') ? 0 : (site.z0 + site.z1) / 2, astride: site.astride });
      this.pieces.push({ object: holder, from: new THREE.Vector3(0, 8 * u, 0) });
      for (const pane of own) panes.push({ pane, holder });
      for (const at of tops) smoke.push({ at, holder });
      this.annex(floors, site, tall, u, holder, seed + n * 53, size);
      if (site.main) this.plant(floors, tall, u, seed, holder);
    });
    if (smoke.length) exhausts.forEach((v, i) => {
      const { at, holder } = smoke[i % smoke.length];
      holder.add(v);
      v.position.set(...at);
    });
    this.settle(panes, u, seed, size);
    this.populate(0.6);
  }

  /** Les étages, du plus grand au plus petit : chacun laisse une terrasse où marcher, et aucun n'est d'aplomb. */
  private stack(site: Site, tall: number, u: number, rng: Rng) {
    const { x0, x1, z0, z1, floors, wide } = site;
    const [w, l] = [x1 - x0, z1 - z0];
    // Long, il monte en escalier vers l'arrière ; court, il monte droit.
    const step = floors > 1 ? THREE.MathUtils.clamp((l - 2.4 * u) / (floors - 1 + (l > 5 * u ? 1 : 0)), 0.12 * u, 1.45 * u) : 0;
    // En largeur, il recule d'un seul côté à la fois : une vraie terrasse, ou presque rien. Un rebord trop étroit ne sert à personne.
    const most = (w - 2.3 * u) / Math.max(1, floors - 1);
    const pinch = most > 0.75 * u ? Math.min(0.95 * u, most) : Math.max(0, Math.min(0.12 * u, most));
    const start = l > 5 * u ? step * 0.85 : 0;
    const list: Floor[] = [];
    let [left, right] = [0, 0];
    for (let i = 0; i < floors; i++) {
      if (i) i % 2 ? (right += pinch) : (left += pinch);
      const lean = wobble(rng) * 0.09 * u;
      const out = i > 1 ? wide * (i === 2 ? 1 : 0.7) : 0;
      list.push({ y: site.y + i * tall, x0: x0 + left + (i ? lean : 0), x1: x1 - right + (i ? lean : 0) + out, z0, z1: z1 - start - step * i });
    }
    return list;
  }

  /** Ce qui porte la ville : pilotis au-dessus d'un museau, selle sur un fût, jambes de force sous ce qui pend. */
  private footing(b: Batch, { y, x0, x1, z0, z1, stilts, hung, fore, astride }: Site, u: number, plan: Plan, rng: Rng) {
    const { l, w } = plan.stock!;
    b.box(x1 - x0 + 0.24 * u, 0.12 * u, z1 - z0 + 0.1 * u, pick(rng, PLANK), [(x0 + x1) / 2, y + 0.02 * u, (z0 + z1) / 2]);
    for (const x of [x0 - 0.06 * u, x1 + 0.06 * u]) b.box(0.14 * u, 0.2 * u, z1 - z0 + 0.14 * u, riveted(CASTING, -0.14 * u), [x, y - 0.02 * u, (z0 + z1) / 2]);
    if (stilts > 0.1 * u) {
      const n = Math.max(2, Math.round((z1 - z0) / (1.5 * u)));
      const rest = l * 0.26 - 0.2 * u;
      for (const x of [x0 + 0.15 * u, x1 - 0.15 * u]) for (let i = 0; i <= n; i++) {
        const z = z0 + 0.12 * u + (i / n) * (z1 - z0 - 0.24 * u);
        // Devant, les poteaux se rabattent sur le bord du pont, derrière le museau.
        b.beam([x, y, z], [x, y - stilts, Math.min(z, rest)], 0.16 * u, i % 2 ? YELLOW : TAR);
      }
      b.box((x1 - x0) * 0.6, stilts, Math.min(z1, rest) - z0 - 0.4 * u, riveted(TAR, -0.2 * u), [(x0 + x1) / 2, y - stilts / 2, (Math.min(z1, rest) + z0) / 2]);
    }
    if (astride) {
      // Des couples de bateau épousent le fût.
      const r = barrel(plan).r;
      for (let z = z0 + 0.3 * u; z < z1; z += 1.2 * u) for (const s of [-1, 1]) b.beam([s * r * 0.88, y, z], [s * r * 0.86, r * 0.36, z], 0.16 * u, CASTING);
    }
    // Contre un pont-batterie, elles s'arrêtent au mur, de part et d'autre du monte-charge.
    const wall = plan.cut === undefined ? -l * 0.4 : plan.shapes.includes('machoires') ? -l * 0.42 + 0.08 * u : -l * 0.5;
    if (hung > 0.2 * u) for (const s of plan.cut === undefined ? [-1, -0.34, 0.34, 1] : [-1, -0.62, 0.62, 1]) {
      b.beam([s * w * 0.42, y - 0.05 * u, z0 + 0.16 * u], [s * w * (plan.cut === undefined ? 0.24 : 0.36), y - 1.25 * u, wall], 0.18 * u, Math.abs(s) > 0.7 ? YELLOW : MINIUM);
      b.beam([s * w * 0.42, y - 0.12 * u, z0 + 0.05 * u], [s * w * 0.42, y - 0.12 * u, z1], 0.14 * u, CASTING);
    }
    if (fore > 0.4 * u) for (const x of [x0 + 0.2 * u, x1 - 0.3 * u]) b.beam([x, y - 0.05 * u, z1 - 0.16 * u], [x, y - fore - 0.35 * u, plan.l * 0.485], 0.18 * u, x > 0 ? YELLOW : MINIUM);
  }

  /** Un étage : un cœur sombre, quatre murs de morceaux, un plancher qui déborde, un garde-corps là où il y a une terrasse. */
  private storey(b: Batch, f: Floor, over: Floor | undefined, n: number, tall: number, u: number, rng: Rng, panes: Pane[], under: Floor | undefined) {
    const { x0, x1, z0, z1, y } = f;
    const [w, l, cx, cz] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
    b.box(w - 0.2 * u, tall - 0.06 * u, l - 0.2 * u, DARK, [cx, y + tall / 2, cz]);
    const faces: [number, number, number, number][] = [[0, w, cx, z1], [Math.PI, w, cx, z0], [Math.PI / 2, l, x1, cz], [-Math.PI / 2, l, x0, cz]];
    for (const [turn, span, x, z] of faces) b.at(placed([x, y, z], [0, turn, 0]), () => this.wall(b, span, n, tall, u, rng, panes));
    // Les poteaux d'angle dépassent : rien n'est coupé à la bonne longueur.
    for (const x of [x0, x1]) for (const z of [z0, z1]) b.box(0.13 * u, tall + (0.05 + rng() * 0.2) * u, 0.13 * u, pick(rng, [YELLOW, RUSTY, TAR]), [x, y + tall / 2, z]);
    // Le toit de l'étage : le plancher de celui d'au-dessus, et la terrasse.
    const top = y + tall;
    b.box(w + 0.24 * u, 0.1 * u, l + 0.24 * u, riveted(metal('#4c4d4b', 0.8), 0.7 * u), [cx, top - 0.01 * u, cz]);
    for (const s of [-1, 1]) b.box(w + 0.32 * u, 0.15 * u, 0.09 * u, pick(rng, [RUSTY, CASTING, MINIUM]), [cx, top - 0.02 * u, cz + s * (l / 2 + 0.12 * u)]);
    for (const s of [-1, 1]) b.box(0.09 * u, 0.15 * u, l + 0.32 * u, pick(rng, [RUSTY, CASTING, MINIUM]), [cx + s * (w / 2 + 0.12 * u), top - 0.02 * u, cz]);
    // Ce qui déborde de l'étage d'en dessous est repris par des corbeaux.
    if (under) for (const s of [-1, 1]) {
      const past = s > 0 ? x1 - under.x1 : under.x0 - x0;
      if (past < 0.16 * u) continue;
      for (let q = z0 + 0.3 * u; q < z1; q += 0.95 * u) b.beam([s > 0 ? x1 : x0, y - 0.02 * u, q], [s > 0 ? under.x1 : under.x0, y - Math.min(0.75 * tall, past + 0.35 * u), q], 0.1 * u, IRON);
    }
    // Garde-corps, seulement au bord d'une terrasse assez large pour s'y tenir.
    const rail = (ax: number, az: number, bx: number, bz: number) => {
      const long = Math.hypot(bx - ax, bz - az);
      if (long < 0.5 * u) return;
      const k = Math.max(1, Math.round(long / (0.75 * u)));
      for (let i = 0; i <= k; i++) b.box(0.045 * u, 0.5 * u, 0.045 * u, IRON, [ax + ((bx - ax) * i) / k, top + 0.25 * u, az + ((bz - az) * i) / k]);
      for (const v of [0.28, 0.5]) b.beam([ax, top + v * u, az], [bx, top + v * u, bz], 0.04 * u, v > 0.4 ? CREAM : IRON);
    };
    const [r0, r1, q0, q1] = [x0 - 0.1 * u, x1 + 0.1 * u, z0 - 0.1 * u, z1 + 0.1 * u];
    const free = over ? z1 - over.z1 : l;
    if (free > 0.55 * u) {
      const from = over ? over.z1 + 0.05 * u : q0;
      rail(r0, q1, r1, q1);
      rail(r0, from, r0, q1);
      rail(r1, from, r1, q1);
      if (!over) rail(r0, q0, r1, q0);
      // La terrasse de côté.
      else for (const [past, x] of [[x1 - over.x1, r1], [over.x0 - x0, r0]]) if (past > 0.55 * u) {
        rail(x, q0, x, from);
        rail(x, q0, x > cx ? over.x1 + 0.1 * u : over.x0 - 0.1 * u, q0);
      }
      // Une échelle contre le mur d'au-dessus.
      if (over) ladder(b, tall * 1.02, u, [over.x0 + (over.x1 - over.x0) * (n % 2 ? 0.22 : 0.76), top, over.z1 + 0.22 * u]);
    }
  }

  /** Un mur, face vers +Z, pied à l'origine : tôle ondulée, planches, plaques, et une fenêtre par foyer. */
  private wall(b: Batch, span: number, n: number, tall: number, u: number, rng: Rng, panes: Pane[]) {
    const count = Math.max(1, Math.round(span / (1.05 * u)));
    let x = -span / 2;
    for (let i = 0; i < count; i++) {
      const seg = i === count - 1 ? span / 2 - x : (span / count) * (0.84 + rng() * 0.32);
      const mid = x + seg / 2;
      x += seg;
      const mat = rng() < 0.09 ? metal(this.team, 0.55) : pick(rng, WALLS);
      const deep = 0.02 * u + rng() * 0.1 * u;
      const kind = rng();
      let face = deep + 0.05 * u;
      if (kind < 0.42) {
        b.box(seg * 0.99, tall * 0.97, 0.12 * u, RUSTY, [mid, tall / 2, deep - 0.05 * u]);
        b.sheet(seg * 0.97, tall * (0.86 + rng() * 0.1), mat, [mid, tall / 2, deep + 0.02 * u], [0, 0, wobble(rng) * 0.03], false, 0.17 * u);
        face = deep + 0.075 * u;
      } else if (kind < 0.62) {
        const k = Math.max(2, Math.round(seg / (0.26 * u)));
        for (let j = 0; j < k; j++) b.box((seg / k) * 0.94, tall * (0.9 + rng() * 0.09), 0.1 * u, pick(rng, PLANK), [mid - seg / 2 + ((j + 0.5) * seg) / k, tall * 0.48, deep]);
      } else b.box(seg * 0.98, tall * 0.96, 0.1 * u, riveted(mat, -0.16 * u), [mid, tall / 2, deep], [0, 0, wobble(rng) * 0.015]);
      const what = rng();
      if (what < 0.74 || count === 1) {
        const [w, h] = [Math.min(seg * 0.58, (0.36 + rng() * 0.2) * u), (0.38 + rng() * 0.16) * u];
        const at: V3 = [mid + wobble(rng) * 0.08 * u, tall * 0.57, face];
        b.box(w + 0.13 * u, h + 0.13 * u, 0.07 * u, pick(rng, [TAR, CASTING, PLANK[0]]), [at[0], at[1], face - 0.01 * u]);
        b.box(w, h, 0.03 * u, metal('#15191b', 0.15, 'bare'), [at[0], at[1], face + 0.022 * u]);
        b.box(0.035 * u, h, 0.03 * u, CASTING, [at[0], at[1], face + 0.056 * u]);
        b.box(w, 0.03 * u, 0.03 * u, CASTING, [at[0], at[1] + h * 0.12, face + 0.056 * u]);
        const balcony = n > 0 && what < 0.2;
        panes.push({ at: b.frame.clone().multiply(placed([at[0], at[1], face + 0.036 * u])), w, h, floor: n, who: what < 0.42 });
        if (balcony) {
          const [bw, y] = [Math.min(seg * 0.95, w + 0.4 * u), tall * 0.57 - h / 2 - 0.16 * u];
          b.box(bw, 0.05 * u, 0.32 * u, RUSTY, [at[0], y, face + 0.16 * u]);
          for (const v of [0.12, 0.26]) b.box(bw, 0.03 * u, 0.03 * u, v > 0.2 ? CREAM : IRON, [at[0], y + v * u, face + 0.31 * u]);
          for (const s of [-1, 0, 1]) b.box(0.035 * u, 0.27 * u, 0.035 * u, IRON, [at[0] + s * bw * 0.48, y + 0.14 * u, face + 0.31 * u]);
          for (const s of [-1, 1]) b.beam([at[0] + s * bw * 0.4, y, face + 0.28 * u], [at[0] + s * bw * 0.4, y - 0.26 * u, face - 0.02 * u], 0.04 * u, IRON);
        } else if (what > 0.5) b.box(w + 0.26 * u, 0.03 * u, 0.3 * u, pick(rng, [RUSTY, ZINC, MINIUM]), [at[0], at[1] + h / 2 + 0.13 * u, face + 0.13 * u], [0.42, 0, wobble(rng) * 0.08]);
      } else if (what < 0.87) {
        // Une porte, un tuyau de poêle.
        b.box(0.5 * u, tall * 0.72, 0.06 * u, pick(rng, [MINIUM, LAGGING, PLANK[1]]), [mid, tall * 0.38, face + 0.01 * u]);
        b.cyl(0.03 * u, 0.03 * u, 0.03 * u, BRASS, [mid + 0.17 * u, tall * 0.38, face + 0.05 * u], 'z', 8);
      } else {
        b.tube([[mid, tall * 0.3, face - 0.03 * u], [mid, tall * 0.36, face + 0.12 * u], [mid, tall * 0.7, face + 0.14 * u], [mid, tall * 1.12, face + 0.14 * u]], [0.065 * u], BURNT, 7, 7);
        b.cyl(0.11 * u, 0.08 * u, 0.07 * u, BURNT, [mid, tall * 1.14, face + 0.14 * u], 'y', 8);
      }
    }
  }

  /** Le toit : la citerne sur ses quatre pieds, et des cheminées qui ont trouvé leur place toutes seules. Rend le haut des conduits. */
  private crown(b: Batch, floors: Floor[], tall: number, u: number, rng: Rng): V3[] {
    const top = floors[floors.length - 1];
    const y = top.y + tall + 0.04 * u;
    const [tx, tz, r] = [top.x0 + 0.52 * u, top.z0 + 0.52 * u, 0.42 * u];
    // Personne ne se perche sur la citerne.
    this.keep.push({ x: tx, z: tz, r: r * 1.3 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.beam([tx + sx * 0.36 * u, y, tz + sz * 0.36 * u], [tx + sx * 0.28 * u, y + 0.75 * u, tz + sz * 0.28 * u], 0.08 * u, YELLOW);
    for (const s of [-1, 1]) b.beam([tx + s * 0.35 * u, y + 0.08 * u, tz - 0.35 * u], [tx + s * 0.29 * u, y + 0.7 * u, tz + 0.29 * u], 0.045 * u, IRON);
    b.cyl(r * 1.1, r * 1.1, 0.07 * u, PLANK[0], [tx, y + 0.78 * u, tz], 'y', 16);
    b.cyl(r, r * 1.04, 0.85 * u, matte('#6a4f35'), [tx, y + 1.24 * u, tz], 'y', 16);
    for (const v of [0.95, 1.24, 1.54]) b.cyl(r * 1.05, r * 1.05, 0.045 * u, CASTING, [tx, y + v * u, tz], 'y', 16);
    b.cyl(0.03 * u, r * 1.22, 0.34 * u, ZINC, [tx, y + 1.84 * u, tz], 'y', 12);
    b.tube([[tx + r * 0.6, y + 0.8 * u, tz], [tx + r * 0.62, y + 0.4 * u, tz], [tx + r * 0.62, y - 0.02 * u, tz]], [0.05 * u], BRASS, 5, 6);
    const tops: V3[] = [];
    const kinds: Flue[] = ['chapeau', 'coude', 'droit'];
    const spots: V3[] = [[top.x1 - 0.24 * u, y, top.z0 + 0.26 * u], [top.x1 - 0.62 * u, y, top.z0 + 0.22 * u], [top.x0 + 0.24 * u, y, top.z1 - 0.24 * u]];
    spots.forEach((p, i) => tops.push(flue(b, rng, kinds[i], (0.13 - i * 0.015) * u, (1.5 - i * 0.3) * u, p)));
    return tops;
  }

  /** Du linge qui sèche, tendu entre deux perches plantées dans les murs. */
  private washing(b: Batch, floors: Floor[], tall: number, u: number, rng: Rng, site: Site) {
    floors.forEach((f, i) => {
      if (!site.main && i) return;
      // Derrière un étage sur deux ; à droite les autres.
      const behind = i % 2 === 0;
      const [span, turn, x, z] = behind ? [f.x1 - f.x0, Math.PI, (f.x0 + f.x1) / 2, f.z0] as const : [f.z1 - f.z0, Math.PI / 2, f.x1, (f.z0 + f.z1) / 2] as const;
      const long = Math.min(span * 0.8, 3 * u);
      if (long < 0.7 * u) return;
      const off = wobble(rng) * (span - long) * 0.4;
      b.at(placed([x, f.y + tall * 0.96, z], [0, turn, 0]), () => {
        const reach = 0.44 * u;
        for (const s of [-1, 1]) b.beam([off + (s * long) / 2, 0, 0], [off + (s * long) / 2, 0.06 * u, reach + 0.05 * u], 0.055 * u, PLANK[1]);
        const sag = 0.1 * u;
        const line = (t: number) => 0.04 * u - sag * 4 * t * (1 - t);
        b.tube([0, 0.25, 0.5, 0.75, 1].map((t): V3 => [off + (t - 0.5) * long, line(t), reach]), [0.014 * u], CREAM, 8, 4);
        for (let t = 0.1; t < 0.84;) {
          const [w, h] = [(0.2 + rng() * 0.22) * u, (0.26 + rng() * 0.24) * u];
          const k = t + w / long / 2;
          const swing = wobble(rng) * 0.05 * u;
          const px = off + (k - 0.5) * long;
          const mat = rng() < 0.16 ? matte(this.team) : pick(rng, LINEN);
          b.shell([0, 0.5, 1].map((v) => [-1, 0, 1].map((s): V3 => [px + (s * w) / 2 * (1 - 0.06 * v), line(k) - v * h, reach + swing * v * v * (s ? 1 : 1.8)])), mat, true);
          t = k + w / long / 2 + (0.03 + rng() * 0.09);
        }
      });
    });
  }

  /** Les cabanes en plus, une à une : sur des consoles contre un mur, ou posées sur une terrasse. */
  private annex(floors: Floor[], site: Site, tall: number, u: number, holder: THREE.Group, seed: number, size: number) {
    if (!site.main) return;
    const rng = seeded(seed + 7);
    const spots: { p: V3; turn: number; hung: boolean; k: number }[] = [];
    const roof = floors[floors.length - 1];
    // Sur le toit s'il est assez grand : la citerne, la hune et les cheminées y sont déjà.
    if (roof.z1 - roof.z0 > 2.9 * u) spots.push({ p: [roof.x1 - 0.72 * u, roof.y + tall + 0.05 * u, roof.z1 - 0.72 * u], turn: 0.1, hung: false, k: 0.82 });
    else spots.push(...floors.length > 2 ? [{ p: [(roof.x0 + roof.x1) / 2, roof.y + 0.02 * u, roof.z1 + 0.56 * u] as V3, turn: 0, hung: true, k: 0.8 }] : []);
    // Contre le mur de droite, puis derrière : jamais plus bas que le premier étage, les roues passent dessous.
    const lift = Math.min(floors.length - 1, site.wide ? 2 : 1);
    const wall = (f: Floor, side: 'x' | 'z', t: number) => (side === 'x' ? { p: [f.x1 + 0.56 * u, f.y + 0.02 * u, THREE.MathUtils.lerp(f.z0 + 0.65 * u, f.z1 - 0.65 * u, t)] as V3, turn: Math.PI / 2, hung: true, k: 0.8 } : { p: [THREE.MathUtils.lerp(f.x0 + 0.65 * u, f.x1 - 0.65 * u, t), f.y + 0.02 * u, f.z0 - 0.56 * u] as V3, turn: Math.PI, hung: true, k: 0.8 });
    if (!site.astride) spots.push(wall(floors[lift], 'x', 0.7));
    spots.push(wall(floors[Math.min(floors.length - 1, 1)], 'z', 0.82));
    if (size > 1 && !site.astride) spots.push({ ...wall(floors[lift], 'x', 0.7), p: [floors[lift].x0 - 0.56 * u, floors[lift].y + 0.02 * u, floors[lift].z0 + 0.7 * u], turn: -Math.PI / 2 });
    if (size > 2) spots.push(wall(floors[floors.length - 1], 'z', 0.2));
    // Des deux côtés d'une machine à crible, la gauche est prise.
    const taken = site.wide > 0 || site.hung > 0;
    for (const { p, turn, hung, k } of spots) {
      if (turn < 0 && taken) continue;
      const object = forged(seed + 11 + spots.length, (b) => {
        shack(b, rng, this.team, [0, 0, 0], k * u);
        if (hung) for (const s of [-1, 1]) {
          b.beam([s * 0.36 * u, 0, 0.42 * u], [s * 0.36 * u, -0.62 * u, -0.5 * u], 0.08 * u, YELLOW);
          b.beam([s * 0.36 * u, 0, 0.46 * u], [s * 0.36 * u, 0, -0.52 * u], 0.08 * u, CASTING);
        }
      }, 0.2 * u);
      object.position.set(...p);
      object.rotation.y = turn;
      // Celle du toit a sa place réservée : personne ne s'y tient.
      if (!hung) {
        holder.updateMatrix();
        const at = object.position.clone().applyMatrix4(holder.matrix);
        this.keep.push({ x: at.x, z: at.z, r: 0.62 * u });
      }
      holder.add(object);
      this.loose.push(object);
      // -1 : jamais réglée. Au premier passage elle prend sa taille d'un coup, sans repousser à chaque reconstruction.
      this.annexes.push({ object, size: -1 });
      // Aucune pièce ne vient se souder là où une cabane va pousser.
      const room = new THREE.Group();
      room.position.copy(holder.position);
      room.quaternion.copy(holder.quaternion);
      const space = forged(9, (b) => b.box(1.25 * u, 1.7 * u, 1.25 * u, IRON, [0, 0.75 * u, 0]));
      space.position.copy(object.position);
      room.add(space);
      this.sweeps.push(room);
    }
  }

  /** La hune : un fût coupé au bout d'un poteau, haubané aux coins du toit. Le harponneur y est chez lui. */
  private plant(floors: Floor[], tall: number, u: number, seed: number, holder: THREE.Group) {
    const top = floors[floors.length - 1];
    const y = top.y + tall + 0.04 * u;
    const high = 2.7 * u;
    // Assez loin de la citerne, qui est dans le coin arrière gauche.
    const x = Math.max((top.x0 + top.x1) / 2 + 0.12 * u, top.x0 + 1.35 * u);
    const z = Math.max(top.z0 + 0.95 * u, (top.z0 + top.z1) / 2);
    holder.updateMatrix();
    const foot = new THREE.Vector3(x, y, z).applyMatrix4(holder.matrix);
    const { mast } = this;
    mast.position.copy(foot);
    mast.add(forged(seed + 200, (b) => {
      b.cyl(0.09 * u, 0.13 * u, high, riveted(BURNT, -0.2 * u), [0, high / 2, 0], 'y', 10);
      b.cyl(0.24 * u, 0.3 * u, 0.16 * u, CASTING, [0, 0.06 * u, 0], 'y', 12);
      for (let v = 0.35; v < high / u - 0.1; v += 0.26) b.box(0.36 * u, 0.035 * u, 0.035 * u, STEEL, [0, v * u, 0.09 * u]);
      b.cyl(0.62 * u, 0.42 * u, 0.12 * u, PLANK[0], [0, high, 0], 'y', 14);
      b.band(0.72 * u, 0.62 * u, 0.42 * u, riveted(ZINC, -0.16 * u), [0, high + 0.25 * u, 0], 'y', 14);
      b.band(0.71 * u, 0.61 * u, 0.42 * u, RUSTY, [0, high + 0.25 * u, 0], 'y', 14, true);
      b.cyl(0.74 * u, 0.74 * u, 0.05 * u, BRASS, [0, high + 0.08 * u, 0], 'y', 14);
      for (let i = 0; i < 4; i++) b.beam([Math.sin(i * 1.571 + 0.78) * 0.5 * u, high - 0.03 * u, Math.cos(i * 1.571 + 0.78) * 0.5 * u], [0, high - 0.6 * u, 0], 0.06 * u, YELLOW);
      b.beam([-0.62 * u, high + 0.1 * u, 0], [-0.62 * u, high + 1.5 * u, 0], 0.03 * u, IRON, true);
      b.cloth(0.8 * u, 0.5 * u, metal(this.team, 0.4), [-0.62 * u - 0.4 * u, high + 1.46 * u, 0]);
    }));
    const corner = (cx: number, cz: number): V3 => new THREE.Vector3(cx, y, cz).applyMatrix4(holder.matrix).toArray() as V3;
    const stays = [[x, top.z0 + 0.04 * u], [top.x1 - 0.1 * u, top.z1 - 0.06 * u], [top.x0 + 0.5 * u, top.z1 - 0.06 * u]].map(([cx, cz]) => stay(seed + 201, 0.03 * u, IRON, true, [0, high * 0.8, 0], corner(cx, cz)));
    this.cab.add(mast, ...stays.map((s) => s.line));
    this.stands.push({ object: mast, foot: foot.clone(), stays });
    this.nest.copy(foot);
    this.nest.y += high + 0.12 * u;
    this.keep.push({ x: foot.x, z: foot.z, r: 0.42 * u });
  }

  /** Répartit les fenêtres en foyers : chacun s'allume d'un bloc, avec ses habitants. */
  private settle(panes: { pane: Pane; holder: THREE.Object3D }[], u: number, seed: number, size: number) {
    const rng = seeded(seed + 300);
    const order = panes.map((p) => ({ ...p, k: rng() + p.pane.floor * 0.12 })).sort((a, b) => a.k - b.k);
    const count = Math.min(order.length, [7, 9, 11][size - 1]);
    for (let i = 0; i < count; i++) {
      const mine = order.filter((_, n) => n % count === i);
      for (const holder of new Set(mine.map((m) => m.holder))) {
        const home = forged(seed + 310 + i, (b) => {
          for (const { pane } of mine.filter((m) => m.holder === holder)) b.at(pane.at, () => {
            b.light(pane.w * 0.97, pane.h * 0.97, 0.012 * u, pick(rng, LAMPS), 1.2 + rng() * 0.7, [0, 0, 0.006 * u]);
            if (pane.who) this.neighbour(b, pane, u, rng);
          });
        });
        home.userData.rank = i;
        holder.add(home);
        this.homes.push(home);
      }
    }
  }

  /** Quelqu'un accoudé à sa fenêtre, aux couleurs du joueur. */
  private neighbour(b: Batch, { h }: Pane, u: number, rng: Rng) {
    const k = u * (0.9 + rng() * 0.2);
    const [x, y, z] = [wobble(rng) * 0.06 * u, -h / 2, 0.1 * u];
    b.cyl(0.085 * k, 0.12 * k, 0.24 * k, matte(this.team), [x, y + 0.1 * k, z], 'y', 8);
    b.add(new THREE.SphereGeometry(0.085 * k, 8, 6), matte('#8a5b3e'), [x, y + 0.3 * k, z + 0.02 * k]);
    b.cyl(0.05 * k, 0.12 * k, 0.05 * k, pick(rng, [MINIUM, TAR, CREAM]), [x, y + 0.375 * k, z + 0.02 * k], 'y', 8);
    for (const s of [-1, 1]) b.beam([x + s * 0.1 * k, y + 0.16 * k, z], [x + s * 0.07 * k, y + 0.05 * k, z + 0.15 * k], 0.05 * k, matte(this.team), true);
  }

  /** Allume autant de foyers qu'il faut pour cette part de places prises. */
  private populate(share: number) {
    this.life = share;
    const count = 1 + Math.max(...this.homes.map((h) => h.userData.rank as number), 0);
    // Le gardien, lui, ne sort jamais.
    const lit = THREE.MathUtils.clamp(Math.round(share * count), 1, count);
    for (const h of this.homes) h.visible = h.userData.rank < lit;
    this.shown = Math.round(share * this.annexes.length);
  }

  update(dt: number, who: Machine, rise: Rise) {
    // Personne ne compte (photo, menu) : elle est aux trois quarts pleine.
    const share = who.folk < 0 ? 0.75 : Math.min(1, who.folk / Math.max(1, [4, 8, 14][who.plan.size - 1] + who.evolution.stats.room));
    if (share !== this.life) this.populate(share);
    this.annexes.forEach((a, i) => {
      const want = i < this.shown ? 1 : 0;
      if (a.size === want) return;
      a.size = a.size < 0 || Math.abs(a.size - want) < 0.01 ? want : damp(a.size, want, 3, dt);
      a.object.scale.setScalar(Math.max(0.001, a.size));
      a.object.visible = a.size > 0.02;
    });
    // Tout ça balance un peu : c'est haut, et c'est mal cloué.
    rise.roll += Math.sin(who.time * 0.8) * 0.007;
  }
}
