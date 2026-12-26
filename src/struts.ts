import * as THREE from 'three';
import { BRASS, CHROME } from './machinery';
import { Batch, IRON, matte, placed, riveted, type Mat } from './parts';
import { pick, type Rng } from './random';
import { CASTING, LAGGING, nut, STEEL, TAR } from './relics';

const GREASE = matte('#0d0b09');

// Bras, vérins et bielles : tout ce qui relie deux morceaux qui bougent l'un par rapport à l'autre.

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const [ax, ay, az] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
const basis = new THREE.Matrix4();
/** Place un membre (dessiné vers -Y) entre deux points. `across` : où garder son axe X, pour ce qui file vers l'avant et vrillerait sinon. */
export function aim(object: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, across?: THREE.Vector3) {
  object.position.copy(from);
  ay.subVectors(from, to).normalize();
  if (across) ax.crossVectors(ay, az.crossVectors(across, ay)).normalize();
  else ax.crossVectors(ay, az.set(0, 0, 1)).normalize();
  az.crossVectors(ax, ay);
  object.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
}

export interface End {
  on: THREE.Object3D | null;
  at: THREE.Vector3;
  /** Où la chape est boulonnée, dans le même repère : il doit y avoir de la vraie ferraille à cet endroit. */
  foot?: THREE.Vector3;
  /** Axe de la goupille, dans le même repère. */
  pin?: THREE.Vector3;
  /** Ancré sur la caisse : à l'avant (1) ou à l'arrière (-1), pour suivre la bonne moitié d'une caisse à soufflet. */
  side?: number;
}

/** Bras et vérins qui relient le châssis à ce qui bouge. */
export class Struts {
  /** `long` et `slide` : longueurs dessinées du fourreau et de la tige. */
  private list: { sleeve: THREE.Group; rod: THREE.Group | null; a: End; b: End; long: number; slide: number }[] = [];
  readonly rams: { sleeve: THREE.Group; knuckle: THREE.Group; stem: THREE.Group; a: End; b: End; r: number; long: number; /** Course vue jusqu'ici. */ lo: number; hi: number }[] = [];
  readonly links: { object: THREE.Group; a: End; b: End; long: number; lo: number; hi: number }[] = [];
  private feet: { object: THREE.Group; end: End }[] = [];
  private pa = v(0, 0, 0);
  private pb = v(0, 0, 0);

  constructor(private group: THREE.Group, private rng: Rng, private k = 1) {}

  /** Dimensions données à l'échelle du géant, réduites par k. */
  piston(a: End, b: End, sleeveLength: number, rodLength: number, size = 1) {
    const sleeve = new Batch(this.rng);
    sleeve.cyl(0.7 * size, 0.7 * size, sleeveLength, pick(this.rng, [CASTING, LAGGING, TAR]), [0, -sleeveLength / 2, 0], 'y', 16);
    for (const y of [0.04, 1]) sleeve.cyl(0.92 * size, 0.92 * size, 0.5, CASTING, [0, -sleeveLength * y, 0], 'y', 16);
    sleeve.tube([[0.6 * size, -0.6, 0.3], [1.05 * size, -sleeveLength * 0.4, 0.4], [0.7 * size, -sleeveLength * 0.92, 0.2]], [0.13 * size], BRASS, 7, 6);
    const rod = new Batch(this.rng);
    rod.cyl(0.4 * size, 0.4 * size, rodLength, CHROME, [0, -rodLength / 2, 0], 'y', 12);
    this.push(sleeve.build(), rod.build(), a, b, sleeveLength, rodLength);
  }

  /** Bras de suspension massif ; il s'allonge un peu pour que sa bague reste sur le moyeu. */
  arm(a: End, b: End, real: number, size: number) {
    const length = real / this.k;
    const beam = new Batch(this.rng);
    // Longeron embouti : deux semelles, une âme percée.
    beam.box(size * 0.24, length, size * 0.8, CASTING, [0, -length / 2, 0]);
    for (const s of [-1, 1]) beam.box(size * 0.62, length * 0.98, size * 0.16, riveted(TAR, -0.7), [0, -length / 2, s * size * 0.42]);
    beam.cyl(size * 0.7, size * 0.7, size * 1.5, IRON, [0, 0, 0], 'z', 16);
    beam.cyl(size * 0.62, size * 0.62, size * 1.5, BRASS, [0, -length, 0], 'z', 16);
    this.push(beam.build(), null, a, b, length, 0);
  }

  private push(sleeve: THREE.Group, rod: THREE.Group | null, a: End, b: End, long: number, slide: number) {
    sleeve.scale.setScalar(this.k);
    rod?.scale.setScalar(this.k);
    this.group.add(sleeve);
    if (rod) this.group.add(rod);
    this.list.push({ sleeve, rod, a, b, long, slide });
  }

  /** Une chape : une semelle boulonnée, deux joues, une goupille. Elle suit ce qui la porte. */
  private clevis(end: End, r: number) {
    const { at, foot, pin = new THREE.Vector3(0, 0, 1) } = end;
    if (!foot) return;
    const up = new THREE.Vector3().subVectors(at, foot);
    const tall = up.length();
    if (tall > 1e-4) up.divideScalar(tall);
    else up.set(0, 1, 0);
    const across = pin.clone().addScaledVector(up, -pin.dot(up)).normalize();
    const b = new Batch(this.rng);
    b.at(new THREE.Matrix4().makeBasis(across, up, new THREE.Vector3().crossVectors(across, up)).setPosition(foot), () => {
      b.box(3.7 * r, 0.42 * r, 3.1 * r, CASTING, [0, 0.1 * r, 0]);
      for (const s of [-1, 1]) {
        b.box(0.42 * r, tall + 0.7 * r, 1.7 * r, IRON, [s * 1.38 * r, (tall + 0.7 * r) / 2, 0]);
        for (const k of [-1, 1]) b.at(placed([s * 1.38 * r, 0.3 * r, k * 1.2 * r]), () => nut(b, 0.2 * r));
      }
      b.cyl(0.42 * r, 0.42 * r, 3.7 * r, CHROME, [0, tall, 0], 'x', 12);
      // L'axe tient par une clavette d'un côté, un écrou de l'autre ; les joues sont épaissies là où il porte.
      for (const s of [-1, 1]) b.cyl(0.72 * r, 0.72 * r, 0.14 * r, CASTING, [s * 1.64 * r, tall, 0], 'x', 14);
      b.at(placed([1.72 * r, tall, 0], [0, 0, -Math.PI / 2]), () => nut(b, 0.34 * r));
      b.box(0.1 * r, 1.1 * r, 0.14 * r, STEEL, [-1.78 * r, tall, 0], [0.5, 0, 0]);
    });
    const object = b.build();
    this.group.add(object);
    this.feet.push({ object, end });
  }

  /**
   * Un vrai vérin, en mètres : le tube garde sa longueur `long`, seule la tige sort et rentre. Une chape à chaque bout si `foot` est donné.
   * Pour que ça marche en vrai, la distance entre les deux bouts doit rester entre 1,1 et 1,85 fois `long`.
   */
  ram(a: End, b: End, r: number, long: number, mat: Mat = pick(this.rng, [CASTING, LAGGING, TAR])) {
    const eye = (batch: Batch) => batch.add(new THREE.SphereGeometry(1.02 * r, 14, 10), IRON, [0, 0, 0]);
    const tube = new Batch(this.rng);
    eye(tube);
    tube.cyl(0.62 * r, 0.9 * r, 0.9 * r, CASTING, [0, -1.1 * r, 0], 'y', 14);
    tube.cyl(r, r, long - 1.4 * r, mat, [0, -(long + 1.4 * r) / 2, 0], 'y', 18);
    for (const y of [1.7 * r, long - 0.3 * r]) tube.cyl(1.22 * r, 1.22 * r, 0.6 * r, CASTING, [0, -y, 0], 'y', 18);
    tube.trim((b) => {
      // Le presse-étoupe : une bague boulonnée, un joint racleur, et la graisse noire qu'il pousse devant lui.
      const y = -long + 0.02 * r;
      b.at(placed([0, y, 0], [Math.PI, 0, 0]), () => {
        b.lathe([[1.24 * r, -0.62 * r], [1.24 * r, -0.02 * r], [0.94 * r, 0.05 * r], [0.9 * r, 0.24 * r], [0.6 * r, 0.27 * r]], CASTING, [0, 0, 0], [0, 0, 0], 20);
        b.studs(8, 1.08 * r, 0.09 * r, 0, STEEL);
        b.lathe([[0.74 * r, 0.25 * r], [0.68 * r, 0.38 * r], [0.57 * r, 0.42 * r]], GREASE, [0, 0, 0], [0, 0, 0], 16);
      });
      // Deux colliers, un raccord à chaque bout de tube, et une plaque de constructeur.
      for (const s of [0.4, 0.7]) {
        b.cyl(1.05 * r, 1.05 * r, 0.16 * r, IRON, [0, -long * s, 0], 'y', 18);
        b.box(0.34 * r, 0.24 * r, 0.42 * r, IRON, [0, -long * s, 1.16 * r]);
      }
      for (const s of [1.9 * r, long - 0.7 * r]) b.cyl(0.26 * r, 0.26 * r, 0.34 * r, STEEL, [0, -s, 1.12 * r], 'z', 6);
      b.box(0.5 * r, 0.3 * r, 0.03 * r, BRASS, [0.7 * r, -long * 0.55, 0.72 * r], [0, 0.78, 0]);
    });
    // L'huile arrive par un tuyau couché le long du tube.
    tube.tube([[0, -1.9 * r, 1.1 * r], [0, -2.4 * r, 1.3 * r], [0, -long * 0.6, 1.3 * r], [0, -long + 0.7 * r, 1.1 * r]], [0.16 * r], BRASS, 9, 6);
    const [end, rod] = [new Batch(this.rng), new Batch(this.rng)];
    eye(end);
    end.cyl(0.7 * r, 0.62 * r, 0.8 * r, CASTING, [0, -1.1 * r, 0], 'y', 14);
    rod.cyl(0.56 * r, 0.56 * r, 1, CHROME, [0, -0.5, 0], 'y', 14);
    const [sleeve, knuckle, stem] = [tube.build(), end.build(), rod.build()];
    this.group.add(sleeve, knuckle, stem);
    this.clevis(a, r);
    this.clevis(b, r);
    this.rams.push({ sleeve, knuckle, stem, a, b, r, long, lo: Infinity, hi: 0 });
  }

  /** Une barre rigide d'un bout à l'autre, dessinée vers -Y sur `long`. Elle ne s'étire pas : c'est à ses deux bouts de rester à la bonne distance. */
  link(a: End, b: End, r: number, long: number, draw: (b: Batch) => void) {
    const bar = new Batch(this.rng);
    draw(bar);
    const object = bar.build();
    this.group.add(object);
    this.clevis(a, r);
    this.clevis(b, r);
    this.links.push({ object, a, b, long, lo: Infinity, hi: 0 });
  }

  /** Les bouts tenus par la caisse et qui n'ont pas de chape. */
  get anchors() {
    return this.list.flatMap((s) => [s.a, s.b]).filter((e) => !e.on);
  }

  update(stretch = 0) {
    const place = (end: End, out: THREE.Vector3) => {
      out.copy(end.at);
      if (end.on) out.applyQuaternion(end.on.quaternion).add(end.on.position);
      else out.z += (end.side ?? 0) * stretch;
    };
    for (const { object, end } of this.feet) {
      if (end.on) object.quaternion.copy(end.on.quaternion), object.position.copy(end.on.position);
      else object.position.set(0, 0, (end.side ?? 0) * stretch);
    }
    for (const s of this.rams) {
      place(s.a, this.pa);
      place(s.b, this.pb);
      const far = this.pa.distanceTo(this.pb);
      s.lo = Math.min(s.lo, far);
      s.hi = Math.max(s.hi, far);
      aim(s.sleeve, this.pa, this.pb);
      aim(s.knuckle, this.pb, this.pa);
      aim(s.stem, this.pb, this.pa);
      // Le bout caché de la tige reste dans le tube.
      s.stem.scale.y = Math.max(0.01, far - Math.min(far, s.long) * 0.5);
    }
    for (const s of this.links) {
      place(s.a, this.pa);
      place(s.b, this.pb);
      const far = this.pa.distanceTo(this.pb);
      s.lo = Math.min(s.lo, far);
      s.hi = Math.max(s.hi, far);
      aim(s.object, this.pa, this.pb);
    }
    for (const s of this.list) {
      place(s.a, this.pa);
      place(s.b, this.pb);
      aim(s.sleeve, this.pa, this.pb);
      const far = Math.max(0.05, this.pa.distanceTo(this.pb) / this.k);
      if (!s.rod) {
        // Un bras s'allonge un peu, pour que sa bague reste sur le moyeu.
        s.sleeve.scale.y = (this.k * far) / s.long;
        continue;
      }
      // La tige rentre et sort : elle finit toujours dans le fourreau, et rien ne dépasse d'un bout ni de l'autre.
      const sleeve = Math.min(s.long, far * 0.86);
      aim(s.rod, this.pb, this.pa);
      s.sleeve.scale.y = (this.k * sleeve) / s.long;
      s.rod.scale.y = (this.k * (far - sleeve * 0.6)) / s.slide;
    }
  }
}
