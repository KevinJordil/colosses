import * as THREE from 'three';
import { FAMILIES, FAMILY_IDS, type Family, type Size } from './evolution';
import { cast, SCALE, type Cast } from './giants/cast';
import { Cords } from './giants/cords';
import { drift } from './giants/drift';
import { Dying } from './giants/dying';
import { SHAPES } from './giants/shapes';
import type { Column } from './particles';
import { seeded, wobble } from './random';
import { openGround } from './roads';
import type { Site } from './sites';
import { heightAt, PLAY_RADIUS, type Obstacle } from './terrain';
import type { Spot } from './match/desert';

/** Un géant mort : un but qu'on voit de très loin, et dont la silhouette dit ce qu'il contient. */
export interface Landmark {
  name: string;
  family: Family;
  /** Taille de machine nécessaire pour lui arracher le cœur. */
  size: Size;
  /** Lequel des deux dessins de sa famille : ses débris en sont les morceaux. */
  kind: number;
  at: THREE.Vector3;
  tall: number;
  /** Rayon au sol, même quand il dort et ne gêne personne. */
  reach: number;
  group: THREE.Group;
  obstacle: Obstacle;
  /** 0 debout, 1 écroulé. */
  fall: number;
  taken: boolean;
  /** Vers où partent ses traînées ; sinon vers le centre, puis au hasard. */
  toward?: Spot['toward'];
  /** Encore sous le sable, jusqu'à cette seconde de la partie. Une tempête le découvrira. */
  rise?: number;
  asleep?: boolean;
  /** L'épave qui est son cœur ; sites.ts le dit ici. Tant qu'on tire dessus, il souffre. */
  heart?: Site;
}

/** Distance au départ, du plus proche au plus loin, selon la taille. */
const RING: Record<Size, [number, number]> = { 1: [190, 420], 2: [340, 640], 3: [480, 790] };
const SIZES: Size[] = [1, 1, 1, 2, 2, 2, 3, 3, 3, 3];
/** Rayon au sol et hauteur, avant agrandissement. Les règles les lisent : les dessins de giants/ s'y tiennent. */
const BULK: Record<Family, { r: number; tall: number }> = { acier: { r: 10, tall: 23 }, moteurs: { r: 11, tall: 24 }, cuivre: { r: 8, tall: 27 }, chimie: { r: 12, tall: 26 } };

/** Ce qu'on voit d'un géant, à part de ce que les règles en savent. */
interface Look {
  cast: Cast;
  lod: THREE.LOD;
  sand: THREE.LOD | null;
  /** Articulé seulement pendant qu'il souffre et qu'il meurt. */
  dying: Dying | null;
  /** Lequel des deux dessins de sa famille. */
  kind: number;
  /** Ses câbles vers son cœur ; `null` : ils ont lâché. */
  cords?: Cords | null;
  strain: number;
  age: number;
  puff: number;
  seed: number;
}

/** Les géants d'une partie. Leurs décombres restent au sol, sans faire obstacle. */
export class Landmarks {
  readonly group = new THREE.Group();
  readonly list: Landmark[] = [];
  private looks = new Map<Landmark, Look>();
  /** Un géant bouge : du sable vole à `at`. `force` : 0,1 pour une bouffée à son pied, davantage pour un morceau qui s'écrase. */
  onCrumble: (l: Landmark, at: THREE.Vector3, force: number) => void = () => {};
  /** Pour le son : il gémit quand on tire sur son cœur, il craque quand il cède, il s'enfonce, et plus rien. */
  onGroan: (l: Landmark, what: 'gemit' | 'craque' | 'coule' | 'fini') => void = () => {};
  private at = new THREE.Vector3();

  constructor(seed: number, private obstacles: Obstacle[], spots?: Spot[]) {
    const rng = seeded(seed);
    const shuffled = () => [...FAMILY_IDS].map((f) => ({ f, k: rng() })).sort((a, b) => a.k - b.k).map(({ f }) => f);
    // Les quatre familles d'abord, pour qu'aucune voie ne soit fermée au début.
    const families = [...shuffled(), ...shuffled(), ...shuffled()];
    while (spots && families.length < spots.length) families.push(...shuffled());
    const used = new Map<string, number>();
    (spots?.map((s) => s.size) ?? SIZES).forEach((size, i) => {
      const family = families[i];
      const { r, tall } = BULK[family];
      const k = SCALE[size];
      const reach = r * k;
      let [x, z] = spots ? [spots[i].x, spots[i].z] : [0, 0];
      for (let n = 0; n < (spots ? 0 : 400); n++) {
        // Le premier est droit devant.
        const a = i ? rng() * 6.283 : 0.5 + n * 0.02;
        const d = i ? RING[size][0] + rng() * (RING[size][1] - RING[size][0]) : RING[1][0];
        [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
        if (Math.hypot(x, z) > PLAY_RADIUS - reach - 25 || !openGround(x, z, reach + 6)) continue;
        if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + reach + 26)) continue;
        if (this.list.every((l) => Math.hypot(l.at.x - x, l.at.z - z) > (n < 250 ? 190 : 130))) break;
      }
      // Deux dessins par famille : jamais le même que son plus proche parent.
      const kin = this.list.filter((l) => l.family === family).sort((p, q) => Math.hypot(p.at.x - x, p.at.z - z) - Math.hypot(q.at.x - x, q.at.z - z))[0];
      const kind = kin ? 1 - this.looks.get(kin)!.kind : (i + seed) % 2;
      const group = new THREE.Group();
      const ground = heightAt(x, z);
      // Dans une pente, il est assis un peu plus bas que son milieu : ses fondations descendent, mais rien ne flotte.
      const rim = Array.from({ length: 12 }, (_, n) => heightAt(x + Math.sin(n * 0.5236) * reach * 0.7, z + Math.cos(n * 0.5236) * reach * 0.7)).sort((p, q) => p - q)[3];
      group.position.set(x, THREE.MathUtils.lerp(ground, Math.min(ground, rim), 0.6) - 0.8 * k, z);
      group.rotation.set(wobble(rng) * 0.06, rng() * 6.283, wobble(rng) * 0.06);
      this.group.add(group);
      const obstacle: Obstacle = { x, z, r: reach, top: ground + tall * k * 0.8 };
      obstacles.push(obstacle);
      const same = `${family}${kind}`;
      const nth = used.get(same) ?? 0;
      used.set(same, nth + 1);
      const { names } = SHAPES[family][kind];
      const rise = spots?.[i].rise;
      if (rise) {
        group.visible = false;
        obstacle.r = -1e4;
        obstacle.top = undefined;
      }
      const l: Landmark = { toward: spots?.[i].toward, rise, asleep: !!rise, name: names[nth % names.length], family, size, kind, at: new THREE.Vector3(x, ground, z), tall: tall * k, reach, group, obstacle, fall: 0, taken: false };
      this.list.push(l);
      const look: Look = { cast: cast(family, kind, size), lod: new THREE.LOD(), sand: null, dying: null, kind, strain: 0, age: 0, puff: 0, seed: seed + i * 31 };
      this.looks.set(l, look);
      const dress = (geo: THREE.BufferGeometry, near: boolean) => {
        const mesh = new THREE.Mesh(geo, look.cast.material);
        mesh.castShadow = near;
        mesh.receiveShadow = true;
        return mesh;
      };
      look.lod.addLevel(dress(look.cast.near, true), 0);
      look.lod.addLevel(dress(look.cast.far, false), look.cast.swap);
      group.add(look.lod);
      if (!rise) this.heap(l, look);
    });
  }

  /** Le sable à son pied. */
  private heap(l: Landmark, look: Look) {
    if (look.sand) return;
    look.sand = drift(l.at.x, l.at.z, l.reach, 0.7 + 1.5 * SCALE[l.size], 0);
    this.group.add(look.sand);
  }

  get left() {
    return this.list.filter((l) => !l.taken).length;
  }
  /** Ceux qu'on a déjà pu voir, vidés compris. */
  get known() {
    return this.list.filter((l) => !l.asleep).length;
  }

  private columns = new Map<Landmark, Column>();
  /** La fumée de chaque géant encore debout, teintée par ce qu'il contient : un cap qu'on voit de loin. */
  *plumes(): Iterable<Column> {
    for (const l of this.list) {
      if (l.taken || l.asleep) continue;
      let c = this.columns.get(l);
      if (!c) {
        // Une fumée sale où la couleur de la famille se devine, jamais un fumigène.
        const color = new THREE.Color(FAMILIES[l.family].color);
        const grey = color.r * 0.3 + color.g * 0.59 + color.b * 0.11;
        color.lerp(new THREE.Color(grey, grey, grey), 0.85).multiplyScalar(0.23 / Math.max(0.2, grey + 0.12));
        this.columns.set(l, (c = { at: new THREE.Vector3(), color, wide: 0.5 + l.tall * 0.035, tall: 26 + l.tall * 1.5, thick: 0.5 }));
      }
      c.at.copy(l.at).setY(l.at.y + l.tall * 0.82);
      yield c;
    }
  }

  /** La tempête a creusé : il sort du sable, là où il était depuis toujours. `late` : on arrive après, il est déjà debout. */
  wake(l: Landmark, late = false) {
    if (!l.asleep) return;
    l.asleep = false;
    l.group.visible = true;
    this.heap(l, this.looks.get(l)!);
    this.rising.set(l, { t: late ? 1 : 0, y: l.group.position.y });
    this.lift(l, 0);
  }
  private rising = new Map<Landmark, { t: number; y: number }>();
  /** L'obstacle grossit avec lui : il pousse doucement qui se trouve dessus. */
  private lift(l: Landmark, dt: number) {
    const up = this.rising.get(l)!;
    up.t = Math.min(1, up.t + dt / 9);
    const k = 1 - (1 - up.t) ** 2;
    l.group.position.y = up.y - (1 - k) * l.tall * 0.95;
    l.obstacle.r = l.reach * (0.15 + 0.85 * k);
    l.obstacle.top = l.at.y + l.tall * 0.8 * k;
    const { sand } = this.looks.get(l)!;
    if (sand) sand.position.y = l.at.y - (1 - k) * 6;
    if (up.t >= 1) this.rising.delete(l);
    else if (dt) this.smoke(l, dt, 1, (0.2 + 0.5 * Math.random()) * k);
  }

  /** De la poussière à son pied, et du sable qui ruisselle de plus haut. */
  private smoke(l: Landmark, dt: number, force: number, high = 0) {
    const look = this.looks.get(l)!;
    look.puff += dt * (10 + 5 * l.size) * force;
    while (look.puff > 1) {
      look.puff--;
      const a = Math.random() * 6.283;
      const up = Math.random() < 0.35 ? high : 0;
      const d = l.reach * (up ? 0.6 * Math.random() : 0.55 + 0.5 * Math.random());
      const [x, z] = [l.at.x + Math.sin(a) * d, l.at.z + Math.cos(a) * d];
      this.onCrumble(l, this.at.set(x, heightAt(x, z) + up * l.tall, z), 0.1);
    }
  }

  /** On l'articule, le temps qu'il souffre et qu'il meure. */
  private wind(l: Landmark, look: Look) {
    if (look.dying) return look.dying;
    const { cast: model, lod } = look;
    const d = new Dying(model, l.group, l.tall, l.reach, l.size, look.seed);
    const round = new THREE.Sphere(new THREE.Vector3(0, l.tall * 0.4, 0), l.tall + l.reach);
    for (const level of lod.levels) {
      const still = level.object as THREE.Mesh;
      const mesh = new THREE.SkinnedMesh(still.geometry, model.material);
      mesh.bindMode = 'detached';
      mesh.bind(d.bones, new THREE.Matrix4());
      mesh.boundingSphere = round;
      mesh.castShadow = still.castShadow;
      mesh.receiveShadow = true;
      mesh.visible = still.visible;
      still.removeFromParent();
      lod.add((level.object = mesh));
    }
    return (look.dying = d);
  }

  /** Le cœur est parti : plus rien ne le tient. Pour les règles, il n'est déjà plus là ; ce qui suit n'est que du spectacle. */
  empty(l: Landmark) {
    if (l.taken) return;
    l.taken = true;
    l.fall = 1e-4;
    l.obstacle.r = -1e4;
    l.obstacle.top = undefined;
    if (l.asleep) {
      l.fall = 1;
      l.group.visible = false;
    } else this.onGroan(l, 'craque');
  }

  update(dt: number) {
    for (const l of [...this.rising.keys()]) if (l.taken) this.rising.delete(l); else this.lift(l, dt);
    for (const l of this.list) {
      if (l.asleep || l.fall >= 1) continue;
      const look = this.looks.get(l)!;
      this.tie(l, look, dt);
      if (l.taken) this.die(l, look, dt);
      else this.suffer(l, look, dt);
    }
  }

  private tie(l: Landmark, look: Look, dt: number) {
    const { heart } = l;
    if (!heart || look.cords === null || this.rising.has(l)) return;
    if (!look.cords) {
      if (l.taken) return;
      look.cords = new Cords(l.at, l.reach, heart, look.seed);
      this.group.add(look.cords.group);
    }
    // Sorti de son trou, ou déjà avalé : plus rien ne le relie.
    const out = l.taken || (heart.state !== 'free' && heart.sunk < heart.buried * 0.25);
    if ((out || look.cords.loose) && look.cords.snap(dt)) {
      look.cords.free();
      look.cords = null;
    }
  }

  /** On tire sur son cœur : il tremble, sa lumière vacille, du sable en tombe. Si on lâche, il se calme. */
  private suffer(l: Landmark, look: Look, dt: number) {
    const { heart } = l;
    const pull = heart?.state === 'caught' ? 0.15 + 0.85 * (1 - heart.sunk / heart.buried) : 0;
    if (!pull && !look.strain) return;
    if (pull && !look.strain) this.onGroan(l, 'gemit');
    look.strain += (pull - look.strain) * Math.min(1, dt * 1.6);
    if (look.strain < 0.01 && !pull) look.strain = 0;
    this.wind(l, look).suffer(look.strain, dt);
    this.smoke(l, dt, look.strain * 0.35, 0.9 * Math.random());
  }

  private die(l: Landmark, look: Look, dt: number) {
    const d = this.wind(l, look);
    const before = look.age / d.long;
    // Un grand pas d'un coup : on arrive en cours de partie, le spectacle est fini depuis longtemps.
    look.age = dt > 5 ? d.long : look.age + dt;
    l.fall = Math.min(1, look.age / d.long);
    // Écrire également la pose finale en cas d'arrivée tardive ou de saut d'image.
    d.update(look.age, (at, big) => this.onCrumble(l, at, Math.min(1.5, 0.3 + big * 0.07)));
    if (look.sand) {
      const k = THREE.MathUtils.smoothstep(l.fall, 0.38, 0.91);
      look.sand.position.y = l.at.y - k * (0.7 + 1.5 * SCALE[l.size]);
    }
    if (l.fall < 1) {
      const sunk = d.sink(l.fall);
      if (before < 0.3 && l.fall >= 0.3) this.onGroan(l, 'coule');
      else if ([0.06, 0.22, 0.39].some((t) => before < t && l.fall >= t)) this.onGroan(l, 'craque');
      this.smoke(l, dt, 0.35 + 1.5 * Math.sin(Math.PI * Math.min(1, l.fall * 1.05)), 0.7 * (1 - sunk) * Math.random());
      return;
    }
    this.onGroan(l, 'fini');
    // Les os figés gardent le dessin partagé, sans copie de la géométrie.
    // Loin du joueur, les tôles couchées ne dépassent plus d'un pixel.
    look.lod.addLevel(new THREE.Object3D(), look.cast.swap * 1.8, 0.1);
    look.cords?.free();
    look.cords = null;
  }

  /** Rend ce qui n'est qu'à lui ; les dessins, eux, se partagent d'une partie à l'autre. */
  private strip(look: Look) {
    look.dying?.free();
    look.dying = null;
    look.cords?.free();
    look.cords = null;
    if (!look.sand) return;
    look.sand.removeFromParent();
    look.sand.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    look.sand = null;
  }

  free() {
    this.group.removeFromParent();
    for (const look of this.looks.values()) this.strip(look);
    for (const l of this.list) {
      const i = this.obstacles.indexOf(l.obstacle);
      if (i >= 0) this.obstacles.splice(i, 1);
    }
  }
}
