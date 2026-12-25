import * as THREE from 'three';
import { YELLOW } from '../chassis';
import { aim } from '../drives';
import type { Machine } from '../machine';
import { BRASS, CHROME, gear } from '../machinery';
import { DARK, IRON, matte, metal, placed, riveted, RUSTY, type Batch, type Mat, type V3 } from '../parts';
import type { Plan } from '../plans';
import { BURNT, CASTING, CREAM, flue, MINIUM, pitchOf, porthole, STEEL, TAR } from '../relics';
import { seeded } from '../random';
import type { Moored } from './berths';
import { BATTERY, gumAt } from './kinds';
import { damp, forged, type Shape } from './shape';

/** Obus d'une salve avec un pont-batterie, selon la taille, et secondes entre deux coups. Le reste de l'effet est dans `stats.salvo`. */
export const BROADSIDE = { shells: [5, 7, 8], gap: 0.1 };

/** Volets grands ouverts, en radians. */
const LIFTED = 1.62;
/** D'un canon à l'autre, en u. */
const PITCH = 1.24;

/** Un canon : sa place, de quel côté il tire, et où il en est. */
interface Tube {
  object: THREE.Group;
  /** Repère de la batterie, tube sorti : le bout du canon. */
  mouth: THREE.Vector3;
  side: number;
  /** De 0, rentré, à 1, sorti. Le recul le renvoie dedans d'un coup. */
  out: number;
  kick: number;
}

/** Tête d'un vérin : le bout qui suit le volet. */
interface Ram {
  sleeve: THREE.Group;
  rod: THREE.Group;
  from: THREE.Vector3;
  side: number;
}

/** Un vieux tube en fonte sur son affût, bouche vers +X, axe à l'origine. `long` : de la culasse à la bouche. */
function gun(b: Batch, long: number, u: number) {
  b.at(placed([0, 0, 0], [0, 0, -Math.PI / 2]), () => {
    b.lathe([[0.06 * u, -long], [0.15 * u, -long * 0.97], [0.29 * u, -long * 0.94], [0.3 * u, -long * 0.6], [0.24 * u, -long * 0.56], [0.17 * u, -0.16 * u], [0.24 * u, -0.1 * u], [0.24 * u, 0], [0.13 * u, 0]], CASTING, [0, 0, 0], [0, 0, 0], 18);
    b.band(0.13 * u, 0.13 * u, 0.4 * u, matte('#0a0908'), [0, -0.2 * u, 0], 'y', 14, true);
    b.cyl(0.13 * u, 0.13 * u, 0.02 * u, matte('#050505'), [0, -0.4 * u, 0], 'y', 14);
    for (const t of [0.6, 0.82]) b.cyl(0.32 * u, 0.32 * u, 0.08 * u, BRASS, [0, -long * t, 0], 'y', 18);
  });
  // L'affût : deux flasques et une semelle, qui roule sur les rouleaux.
  for (const z of [-1, 1]) b.box(long * 0.5, 0.3 * u, 0.09 * u, riveted(MINIUM, -0.1 * u), [-long * 0.72, -0.22 * u, z * 0.29 * u]);
  b.box(long * 0.62, 0.08 * u, 0.66 * u, CASTING, [-long * 0.68, -0.4 * u, 0]);
}

/** Les flancs d'un vieux cuirassé, posés sur la caisse rasée : des canons derrière des volets, et un toit où marcher. */
export class Battery implements Shape {
  /** Tout est d'un bloc : murs, volets, canons, monte-charge. */
  readonly cab = new THREE.Group();
  readonly pieces: Shape['pieces'] = [];
  readonly relief: THREE.Object3D[] = [];
  readonly loose: THREE.Object3D[] = [];
  readonly keep: Shape['keep'] = [];
  readonly moored: Moored[];
  /** La course des volets et des canons : rien ne s'y soude. */
  readonly sweeps: THREE.Object3D[] = [];
  readonly tubes: Tube[] = [];
  /** On tient la salve : les volets restent levés. */
  aiming = false;
  private lids: { object: THREE.Group; side: number }[] = [];
  private rams: Ram[] = [];
  private rollers: { object: THREE.Group; side: number; turn: number }[] = [];
  private hoist: THREE.Group;
  /** Secondes pendant lesquelles les volets restent levés, même si on ne vise plus. */
  private busy = 0;
  private open = 0;
  private lift = 0;
  private hinge: V3;
  private a = new THREE.Vector3();
  private u: number;
  private out: number;
  private step: number;

  constructor(plan: Plan, team: string, seed: number, exhausts: THREE.Object3D[]) {
    const stock = plan.stock!;
    const { w, l, u, base, h } = stock;
    this.u = u;
    const jaws = plan.shapes.includes('machoires');
    const roof = plan.deck!;
    const floor = roof - BATTERY.tall * u;
    const cut = plan.cut!;
    const y = floor + BATTERY.axis * u;
    // Aux flancs, il déborde sur des chenilles ; entre des roues, il reste au ras de la caisse.
    const half = base === 'chenilles' ? w * 0.54 + 0.22 * u : base === 'roues' ? w * 0.5 : w * 0.51 + 0.05 * u;
    // Derrière la plus longue des chenilles, le vilebrequin garde sa place.
    const aft = base === 'chenilles' && stock.forms.join('') === 'BB' ? 0.85 * u : 0;
    const [z0, z1] = [jaws ? -l * 0.42 + 0.12 * u : aft - l * 0.495, l * 0.495];
    // Sur des pattes, la benne du crible monte devant le coin avant gauche : il est coupé en biais.
    const nip = base === 'pattes' ? (plan.size > 1 ? 1 : 0.8) * u : 0;
    const long = Math.min(1.6 * u, half - 0.1 * u);
    this.out = 0.86 * u;
    // Entre des roues, l'amortisseur de devant monte le long du mur.
    // À gauche, l'échelle à godets et l'ascenseur du crible passent devant : les canons restent derrière eux.
    const rows = [1, -1].map((side) => {
      const front = base === 'chenilles' ? z1 : base === 'roues' ? (side > 0 ? l * 0.34 - 0.5 * u : l * 0.13) : side > 0 ? z1 : -l * 0.04;
      const [a, b] = [z0 + 0.32 * u, front - 0.32 * u];
      const n = Math.max(1, Math.floor((b - a) / (PITCH * u)));
      // Serrés vers l'arrière quand l'avant est pris, centrés sinon.
      const from = front === z1 ? (a + b) / 2 - ((n - 1) / 2) * PITCH * u : a + (PITCH / 2) * u;
      return { side, z: Array.from({ length: n }, (_, i) => from + i * PITCH * u) };
    });
    const [sill, lintel] = [floor + 0.44 * u, floor + 1.26 * u];
    const p = pitchOf(u);
    const OCHRE = metal('#a07a3c', 0.66);

    const house = forged(seed, (b) => {
      // Le soubassement : la batterie est posée sur la caisse, jamais en l'air.
      const foot = floor - cut;
      const base0 = jaws ? Math.min(z1, l * 0.26 - 0.15 * u) : z1;
      // Entre les mâchoires, le moteur de l'arrière tourne encore dessous : le soubassement commence après lui.
      const back0 = z0 + (jaws && base === 'chenilles' ? 1.15 : 0.15) * u;
      if (foot > 0.05 * u) b.box(base === 'pattes' ? w * 0.86 : Math.min(w, half * 1.9), foot, base0 - 0.15 * u - back0, riveted(TAR, -p), [0, cut + foot / 2, (back0 + base0 - 0.15 * u) / 2]);
      // Au-dessus du museau, elle est en porte-à-faux : deux jambes de force la reprennent.
      if (jaws) for (const s of [-1, 1]) b.beam([s * w * 0.4, gumAt(stock) + h * 0.3, base0 - 0.2 * u], [s * w * 0.42, floor, z1 - 0.7 * u], 0.24 * u, YELLOW);
      // Une dalle, moins le coin coupé.
      const slab = (wide: number, tall: number, mat: Mat, y: number, more: number) => {
        b.box(half + wide / 2 - nip, tall, z1 - z0 + more, mat, [(wide / 2 + nip - half) / 2, y, (z0 + z1) / 2]);
        if (!nip) return b.box(half, tall, z1 - z0 + more, mat, [-half / 2 - (wide / 2 - half) / 2, y, (z0 + z1) / 2]);
        b.box(nip + 0.02 * u, tall, z1 - z0 - nip + more / 2, mat, [(nip - 0.02 * u) / 2 - half, y, (z0 + z1 - nip) / 2]);
        b.box(nip * 0.7, tall * 0.94, nip * 1.4, mat, [-half + nip * 0.75, y - tall * 0.02, z1 - nip * 0.75], [0, -Math.PI / 4, 0]);
      };
      // Ce qui court le long d'un flanc s'arrête au coin.
      const along = (s: number): [number, number] => [(z1 - z0) * 1.01 - (s < 0 ? nip : 0), (z0 + z1 - (s < 0 ? nip : 0)) / 2];
      slab(half * 2, 0.16 * u, riveted(CASTING, -p), floor, 0);
      for (const s of [-1, 1]) b.box(0.16 * u, 0.24 * u, along(s)[0], riveted(BRASS, 0), [s * half, floor, along(s)[1]]);
      // Le toit : on y marche, et tout s'y soude.
      slab(half * 2.04, 0.1 * u, riveted(metal('#4c4d4b', 0.75), 0.9 * u), roof - 0.05 * u, 0.06 * u);
      for (const s of [-1, 1]) b.box(0.14 * u, 0.26 * u, along(s)[0], riveted(CASTING, -p), [s * half * 1.01, roof - 0.04 * u, along(s)[1]]);
      if (nip) {
        // Le pan coupé : une tôle en biais, un hublot dedans.
        b.at(placed([-half + nip / 2, 0, z1 - nip / 2], [0, -Math.PI / 4, 0]), () => {
          b.box(nip * 1.44, roof - floor, 0.12 * u, riveted(TAR, 0.7 * u), [0, (roof + floor) / 2, -0.06 * u]);
          b.box(nip * 1.4, 0.3 * u, 0.03 * u, OCHRE, [0, y + 0.02 * u, 0.01 * u]);
          b.box(nip * 1.5, 0.26 * u, 0.14 * u, riveted(CASTING, -p), [0, roof - 0.04 * u, 0]);
          b.box(nip * 1.5, 0.24 * u, 0.16 * u, riveted(BRASS, 0), [0, floor, 0]);
          porthole(b, 0.17 * u, [0, y + 0.02 * u, 0.03 * u], [0, 0, 0], true);
        });
      }
      // Bouts : devant, une étrave plate et deux hublots ; derrière, une porte et le monte-charge.
      for (const [z, s] of [[z1, 1], [z0, -1]] as const) {
        const gate = s < 0 ? 0.42 * u : 0;
        for (const x of [-1, 1]) {
          const end = half - (s > 0 && x < 0 ? nip : 0);
          b.box(end - gate, roof - floor, 0.12 * u, riveted(TAR, 0.7 * u), [x * (end + gate) / 2, (roof + floor) / 2, z - s * 0.06 * u]);
          b.box((end - gate) * 0.98, 0.3 * u, 0.03 * u, OCHRE, [x * (end + gate) / 2, y + 0.02 * u, z + s * 0.01 * u]);
          porthole(b, 0.17 * u, [x * end * 0.62, y + 0.02 * u, z + s * 0.03 * u], [0, s > 0 ? 0 : Math.PI, 0], true);
        }
        for (const x of [-1, 1]) if (!nip || s < 0 || x > 0) b.box(0.2 * u, roof - floor, 0.2 * u, riveted(CASTING, -p), [x * half * 0.985, (roof + floor) / 2, z - s * 0.03 * u]);
      }
      // La cage du monte-charge, creusée dans le mur arrière, éclairée par la braise de la soute.
      for (const x of [-1, 1]) {
        b.box(0.08 * u, roof - floor, 0.5 * u, CASTING, [x * 0.38 * u, (roof + floor) / 2, z0 + 0.25 * u]);
        b.box(0.07 * u, roof - floor + 0.06 * u, 0.07 * u, YELLOW, [x * 0.33 * u, (roof + floor) / 2, z0 + 0.02 * u]);
      }
      b.box(0.74 * u, roof - floor, 0.05 * u, DARK, [0, (roof + floor) / 2, z0 + 0.5 * u]);
      b.light(0.5 * u, 0.06 * u, 0.05 * u, '#ff7a22', 2.4, [0, lintel - 0.02 * u, z0 + 0.44 * u]);
      b.light(0.5 * u, 0.06 * u, 0.05 * u, '#ff4a12', 2, [0, floor + 0.5 * u, z0 + 0.44 * u]);
      for (const [low, high] of [[floor - 0.02 * u, floor + 0.42 * u], [roof - 0.44 * u, roof]]) b.box(0.84 * u, high - low, 0.16 * u, riveted(MINIUM, -p), [0, (low + high) / 2, z0 + 0.03 * u]);
      b.box(0.62 * u, 0.03 * u, 0.09 * u, CREAM, [0, floor + 0.24 * u, z0 - 0.07 * u]);
      // Les deux murs, percés de sabords : bandeau d'ocre, comme sur les vieux vaisseaux de ligne.
      for (const { side, z } of rows) {
        const x = side * (half - 0.06 * u);
        const bow = z1 - (side < 0 ? nip : 0);
        const wall = (from: number, to: number, low: number, high: number, mat = TAR) => to - from > 0.01 * u && b.box(0.12 * u, high - low, to - from, riveted(mat, mat === TAR ? 0.8 * u : 0), [x, (low + high) / 2, (from + to) / 2]);
        wall(z0, bow, floor, sill);
        wall(z0, bow, lintel, roof);
        const g = 0.4 * u;
        let from = z0;
        for (const q of z) {
          wall(from, q - g, sill, lintel, OCHRE);
          from = q + g;
          // Cadre du sabord.
          for (const s of [-1, 1]) b.box(0.18 * u, lintel - sill, 0.07 * u, CASTING, [x + side * 0.02 * u, y, q + s * (g + 0.02 * u)]);
          for (const v of [sill, lintel]) b.box(0.18 * u, 0.07 * u, g * 2 + 0.1 * u, CASTING, [x + side * 0.02 * u, v, q]);
          // La semelle du canon roule sur deux rails.
          for (const s of [-1, 1]) b.box(long * 1.02, 0.05 * u, 0.06 * u, STEEL, [side * (half - 0.14 * u - long * 0.51), y - 0.62 * u + 0.02 * u, q + s * 0.36 * u]);
        }
        wall(from, bow, sill, lintel, OCHRE);
        // Dedans, il fait noir et ça rougeoie.
        const [first, last] = [z[0] - g, z[z.length - 1] + g];
        const back = Math.max(first - 0.2 * u, z0 + 0.52 * u);
        b.box(0.05 * u, roof - floor, last + 0.2 * u - back, DARK, [side * 0.05 * u, (roof + floor) / 2, (last + 0.2 * u + back) / 2]);
        b.light(0.04 * u, 0.1 * u, (last - first) * 0.8, '#ff5a1a', 1.6, [side * 0.09 * u, floor + 0.3 * u, (first + last) / 2]);
        // L'arbre des volets, dans ses paliers.
        for (const q of [first - 0.12 * u, last + 0.12 * u]) b.box(0.2 * u, 0.22 * u, 0.14 * u, CASTING, [side * (half + 0.06 * u), lintel + 0.16 * u, q]);
        // Consoles sous le débord.
        if (half > w * 0.53) for (let q = z0 + 0.6 * u; q < z1; q += 1.3 * u) b.beam([side * (half - 0.05 * u), floor - 0.06 * u, q], [side * Math.min(w * 0.47, half - 0.3 * u), Math.min(floor - 0.4 * u, cut), q], 0.14 * u, IRON);
        b.decal('warning', 0.5 * u, 0.5 * u, [side * (half + 0.02 * u), floor + 0.24 * u, z0 + 0.5 * u], [0, (side * Math.PI) / 2, 0]);
      }
      // Rebord peint aux couleurs du joueur.
      for (const s of [-1, 1]) b.box(0.05 * u, 0.12 * u, along(s)[0] * 0.97, metal(team, 0.5), [s * (half * 1.01 + 0.08 * u), roof - 0.05 * u, along(s)[1]]);
    }, 0.22 * u);
    this.cab.add(house);
    this.relief.push(house);

    this.hinge = [half + 0.1 * u, lintel + 0.16 * u, 0];
    for (const { side, z } of rows) {
      const [first, last] = [z[0] - 0.4 * u, z[z.length - 1] + 0.4 * u];
      const mid = (first + last) / 2;
      // Tous les volets d'un bord tiennent au même arbre : ils se lèvent ensemble. Rouges dedans, noirs dehors.
      const lid = forged(seed + 1, (b) => {
        b.cyl(0.055 * u, 0.055 * u, last - first + 0.44 * u, STEEL, [0, 0, 0], 'z', 10);
        for (const q of z) {
          b.box(0.06 * u, 0.98 * u, 0.94 * u, riveted(TAR, -p), [side * 0.05 * u, -0.6 * u, q - mid]);
          b.box(0.03 * u, 0.86 * u, 0.82 * u, metal('#8e2a18', 0.4), [side * 0.006 * u, -0.6 * u, q - mid]);
          for (const s of [-1, 1]) b.box(0.05 * u, 0.98 * u, 0.09 * u, CASTING, [side * 0.09 * u, -0.5 * u, q - mid + s * 0.27 * u]);
          b.add(new THREE.TorusGeometry(0.08 * u, 0.02 * u, 5, 10), BRASS, [side * 0.12 * u, -0.86 * u, q - mid], [0, Math.PI / 2, 0]);
        }
        // Une manivelle à chaque bout : c'est là que poussent les vérins.
        for (const s of [-1, 1]) {
          const q = s * ((last - first) / 2 + 0.12 * u);
          b.box(0.09 * u, 0.44 * u, 0.09 * u, YELLOW, [side * 0.1 * u, -0.2 * u, q + s * 0.12 * u]);
          b.cyl(0.05 * u, 0.05 * u, 0.12 * u, BRASS, [side * 0.1 * u, -0.38 * u, q + s * 0.12 * u], 'z', 8);
        }
      });
      lid.position.set(side * this.hinge[0], this.hinge[1], mid);
      this.cab.add(lid);
      this.loose.push(lid);
      this.lids.push({ object: lid, side });
      for (const s of [-1, 1]) {
        const reach = 0.76 * u;
        const q = mid + s * ((last - first) / 2 + 0.24 * u);
        const sleeve = forged(seed + 3, (b) => {
          b.cyl(0.075 * u, 0.075 * u, reach, s > 0 ? MINIUM : CREAM, [0, -reach / 2, 0], 'y', 10);
          b.cyl(0.095 * u, 0.095 * u, 0.09 * u, CASTING, [0, -reach, 0], 'y', 10);
          b.cyl(0.08 * u, 0.08 * u, 0.14 * u, BRASS, [0, 0, 0], 'z', 10);
        });
        const rod = forged(seed + 4, (b) => b.cyl(0.04 * u, 0.04 * u, reach, CHROME, [0, -reach / 2, 0], 'y', 8));
        house.add(forged(seed + 5, (b) => b.box(0.18 * u, 0.2 * u, 0.2 * u, CASTING, [side * (half + 0.04 * u), floor + 0.2 * u, q])));
        this.cab.add(sleeve, rod);
        this.loose.push(sleeve, rod);
        this.rams.push({ sleeve, rod, side, from: new THREE.Vector3(side * (half + 0.16 * u), floor + 0.2 * u, q) });
      }
      // Le chemin de rouleaux : deux arbres d'un bout à l'autre, qui tournent quand les canons avancent.
      for (const [i, deep] of [0.3 * u, long * 0.74].entries()) {
        const shaft = forged(seed + 6, (b) => {
          b.cyl(0.05 * u, 0.05 * u, last - first + 0.1 * u, STEEL, [0, 0, 0], 'z', 8);
          for (const q of z) {
            b.cyl(0.115 * u, 0.115 * u, 0.6 * u, i ? RUSTY : BRASS, [0, 0, q - mid], 'z', 12);
            b.box(0.03 * u, 0.245 * u, 0.1 * u, DARK, [0, 0, q - mid]);
          }
          b.at(placed([0, 0, (last - first) / 2 + 0.02 * u], [0, Math.PI / 2, 0]), () => gear(b, 0.16 * u, 0.06 * u, 12, BRASS));
        });
        shaft.position.set(side * (half - deep), y - 0.56 * u, mid);
        this.cab.add(shaft);
        this.loose.push(shaft);
        this.rollers.push({ object: shaft, side, turn: 0 });
      }
      const barrel = forged(seed + 7, (b) => gun(b, long, u));
      for (const q of z) {
        const object = barrel.clone();
        if (side < 0) object.rotation.y = Math.PI;
        object.position.set(side * (half - 0.16 * u), y, q);
        this.cab.add(object);
        this.loose.push(object);
        this.tubes.push({ object, side, mouth: new THREE.Vector3(side * (half - 0.16 * u + this.out), y, q), out: 0, kick: 0 });
      }
      const path = forged(seed + 8, (b) => b.box(1.1 * u, roof - floor - 0.2 * u, last - first + 0.7 * u, IRON, [0, 0, 0]));
      path.position.set(side * (half + 0.6 * u), (roof + floor) / 2, mid);
      this.sweeps.push(path);
    }

    // Le monte-charge : une chaîne sans fin d'obus. Un pas de plus, et elle est revenue au même point.
    this.step = 0.4 * u;
    const count = 3;
    this.hoist = forged(seed + 9, (b) => {
      for (let i = 0; i < count; i++) {
        const v = i * this.step;
        b.at(placed([0, v, 0], [0, 0, Math.PI / 2]), () => {
          b.lathe([[0.001, 0.22 * u], [0.06 * u, 0.12 * u], [0.1 * u, -0.02 * u], [0.1 * u, -0.2 * u], [0.001, -0.2 * u]], i % 3 ? BRASS : MINIUM, [0, 0, 0], [0, 0, 0], 12);
          b.cyl(0.108 * u, 0.108 * u, 0.04 * u, STEEL, [0, -0.13 * u, 0], 'y', 12);
        });
        b.box(0.56 * u, 0.05 * u, 0.12 * u, CASTING, [0, v - 0.11 * u, 0.04 * u]);
        for (const s of [-1, 1]) b.box(0.05 * u, this.step * 0.55, 0.05 * u, IRON, [s * 0.24 * u, v + 0.08 * u, 0.08 * u]);
      }
    });
    this.hoist.position.set(0, floor + 0.24 * u, z0 + 0.24 * u);
    this.lift = floor + 0.24 * u;
    this.cab.add(this.hoist);
    this.loose.push(this.hoist);

    // La fumée sort par deux tuyaux plaqués à l'arrière. Une ville posée là-dessus a les siennes.
    if (!plan.shapes.includes('ville')) {
      const tops: V3[] = [];
      const rng = seeded(seed + 10);
      const pipes = forged(seed + 10, (b) => {
        for (const s of [-1, 1]) {
          const x = s * half * 0.88;
          const tall = (s > 0 ? 2.5 : 2.1) * u;
          tops.push(flue(b, rng, s > 0 ? 'couronne' : 'droit', 0.14 * u, tall, [x, floor + 0.1 * u, z0 - 0.2 * u]));
          b.box(0.4 * u, 0.12 * u, 0.42 * u, CASTING, [x, floor + 0.05 * u, z0 - 0.14 * u]);
          b.box(0.36 * u, 0.08 * u, 0.28 * u, BURNT, [x, roof - 0.3 * u, z0 - 0.1 * u]);
        }
      });
      this.cab.add(pipes);
      this.relief.push(pipes);
      exhausts.forEach((v, i) => {
        this.cab.add(v);
        v.position.set(...tops[i % 2]);
      });
    }
    this.moored = [{ object: this.cab, z: jaws ? 0 : (z0 + z1) / 2 }];
    this.pose();
  }

  /** Un obus vient d'être annoncé : les volets se lèvent, ou restent levés. */
  brace(seconds: number) {
    this.busy = Math.max(this.busy, seconds + 0.7);
  }

  /** Le canon dont la bouche est la plus proche de ce point du monde. */
  nearest(at: THREE.Vector3) {
    let [best, least] = [0, Infinity];
    this.tubes.forEach((_, i) => {
      const d = this.muzzle(i, this.a).distanceToSquared(at);
      if (d < least) [best, least] = [i, d];
    });
    return best;
  }

  /** Bout de ce canon sorti, dans le monde. */
  muzzle(i: number, out: THREE.Vector3) {
    return this.cab.localToWorld(out.copy(this.tubes[i % this.tubes.length].mouth));
  }
  /** Vers où il tire, dans le monde. */
  heading(i: number, out: THREE.Vector3) {
    return out.set(this.tubes[i % this.tubes.length].side, 0, 0).transformDirection(this.cab.matrixWorld);
  }

  /** L'ordre de tir vers cette cible : le bord qui la regarde, de l'avant vers l'arrière, puis l'autre. */
  order(to: THREE.Vector3) {
    this.a.copy(to);
    const right = this.cab.worldToLocal(this.a).x >= 0 ? 1 : -1;
    return this.tubes.map((_, i) => i).sort((i, j) => (this.tubes[j].side - this.tubes[i].side) * right || this.tubes[j].mouth.z - this.tubes[i].mouth.z);
  }

  /** Il part : le tube saute en arrière. */
  shoot(i: number) {
    const t = this.tubes[i % this.tubes.length];
    [t.out, t.kick] = [0.12, 0.5];
    this.brace(0.2);
  }

  update(dt: number, _who: Machine) {
    this.busy = Math.max(0, this.busy - dt);
    const up = this.aiming || this.busy > 0;
    this.open = damp(this.open, up ? 1 : 0, up ? 12 : 5, dt);
    if (Math.abs(this.open - (up ? 1 : 0)) < 0.002) this.open = up ? 1 : 0;
    for (const t of this.tubes) {
      t.kick = Math.max(0, t.kick - dt);
      // Les canons ne sortent que derrière un volet déjà haut, et ne traînent pas dessous quand il retombe.
      const want = up && !t.kick && this.open > 0.55 ? 1 : 0;
      t.out = damp(t.out, t.kick ? 0 : want, t.kick ? 9 : want ? 11 : 16, dt);
    }
    // Les volets attendent que le dernier tube soit rentré.
    if (!up && this.tubes.some((t) => t.out > 0.06)) this.open = Math.max(this.open, 0.8);
    // Les munitions montent, plus vite quand ça tire.
    const { hoist, step } = this;
    hoist.position.y = this.lift + ((hoist.position.y - this.lift + dt * (up ? 1.5 : 0.22) * this.u) % step);
    this.pose();
  }

  private pose() {
    const { hinge, u } = this;
    // La course du volet part et arrive en douceur.
    const turn = this.open * this.open * (3 - 2 * this.open) * LIFTED;
    for (const { object, side } of this.lids) object.rotation.z = side * turn;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    // L'axe de la manivelle : 0,38 u sous la charnière et 0,1 u devant elle, volet fermé.
    const [x, y] = [0.1 * u * cos + 0.38 * u * sin, 0.1 * u * sin - 0.38 * u * cos];
    for (const { sleeve, rod, from, side } of this.rams) {
      this.a.set(side * (hinge[0] + x), hinge[1] + y, from.z);
      aim(sleeve, from, this.a);
      aim(rod, this.a, from);
    }
    let far = [0, 0];
    for (const t of this.tubes) {
      t.object.position.x = t.mouth.x - t.side * this.out * (1 - t.out);
      far[t.side > 0 ? 0 : 1] = Math.max(far[t.side > 0 ? 0 : 1], t.out);
    }
    for (const r of this.rollers) r.object.rotation.z = (-r.side * far[r.side > 0 ? 0 : 1] * this.out) / (0.115 * u);
  }
}
