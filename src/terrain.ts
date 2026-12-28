import * as THREE from 'three';
import { groundAngle } from './buildings/fall';
import { gritSown } from './desert';
import { billboard, pylon, wires } from './lines';
import { cable, gear, machinery, plate, tyre } from './machinery';
import { grit } from './materials';
import { PLAY_RADIUS, STACK_ROCKS } from './areas';
import { Ground } from './ground';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, SCRAP, type V3 } from './parts';
import { pick, seeded, wobble, type Rng } from './random';
import { heightAt } from './relief';
import { roadAt } from './roads';
import { ruts } from './ruts';
import { beach } from './ships';

// Le relief, les zones et les routes ont leurs propres fichiers ; on les trouve aussi ici.
export { PLAY_RADIUS } from './areas';
export { noise } from './noise';
export { gradeAt, heightAt } from './relief';

export interface Obstacle {
  x: number;
  z: number;
  r: number;
  /** Altitude du sommet, pour que la caméra reste devant. */
  top?: number;
  /** Une machine, donc ça bouge. */
  fighter?: boolean;
}

/** Une ruine que les plus gros peuvent renverser. */
export interface Topple {
  obstacle: Obstacle;
  /** Taille de machine à partir de laquelle ça tombe. */
  size: number;
  scrap: number;
  object: THREE.Group;
  /** 0 debout, 1 à terre. */
  fall: number;
  toward: number;
}

export interface Terrain {
  ground: THREE.Mesh;
  /** Choisit le détail du sol pour cette vue : juste avant de dessiner, la caméra à sa place. */
  /** `deck` : vu du pont d'une machine. */
  look(camera: THREE.PerspectiveCamera, deck?: boolean, glass?: THREE.Camera): void;
  group: THREE.Group;
  obstacles: Obstacle[];
  topples: Topple[];
  /** Marque le sable. */
  print(at: THREE.Vector3, yaw: number, width: number, length: number): void;
  /** Trace d'un sable qui vient d'être fouillé. */
  furrow(at: THREE.Vector3, yaw: number, width: number, length: number): void;
  /** Efface toutes les traces. */
  wipe(): void;
  /** Relève toutes les ruines : chaque partie part du même désert. */
  restore(): void;
  topple(t: Topple, toward: number): void;
  update(dt: number, impact?: (t: Topple) => void): void;
}

const HOLLOW = matte('#2e2924');
const CONCRETE = [matte('#5f564b'), matte('#6d6253'), matte('#4f483f'), matte('#746552')];

/** Immeuble mort : dalles, poteaux, façade en miettes, sable jusqu'au troisième. */
function ruin(b: Batch, rng: Rng, w: number, d: number, floors: number, far = false) {
  const mat = pick(rng, CONCRETE);
  const step = 5.2;
  const alive = [1, 1, 1, 1].map(() => 0.45 + rng() * 0.55);
  for (let f = 0; f < floors; f++) {
    const y = f * step;
    const t = f / floors;
    const cut = t > 0.62 ? (t - 0.62) * 1.7 * rng() : 0;
    const ww = w * (1 - cut);
    b.at(placed([(-w * cut) / 2, y, wobble(rng) * d * cut * 0.4], [0, 0, t > 0.75 ? wobble(rng) * 0.09 : 0]), () => {
      b.box(ww, 0.7, d, mat, [0, step - 0.35, 0]);
      // De loin, on ne voit pas au travers d'un immeuble : les pièces sont noires.
      if (far) b.box(ww * 0.72, step, d * 0.66, HOLLOW, [0, step / 2, 0]);
      const nx = Math.max(2, Math.round(ww / (far ? 14 : 7)));
      for (let i = 0; i < nx; i++) {
        const x = -ww / 2 + 0.6 + (i * (ww - 1.2)) / (nx - 1);
        for (const s of [-1, 1]) if (rng() < 1.05 - t * 0.3) b.box(1, step, 1, mat, [x, step / 2 - 0.3, s * (d / 2 - 0.6)]);
      }
      // Allèges et meneaux : la grille des fenêtres se lit de loin.
      for (let side = 0; side < 4; side++) {
        const across = side < 2 ? ww : d;
        const reach = side < 2 ? d / 2 : ww / 2;
        const angle = [0, Math.PI, Math.PI / 2, -Math.PI / 2][side];
        const n = Math.max(2, Math.round(across / (far ? 7.5 : 3.6)));
        b.at(placed([Math.sin(angle) * reach, 0, Math.cos(angle) * reach], [0, angle, 0]), () => {
          for (let i = 0; i < n; i++) {
            if (rng() > alive[side] * (1.1 - t * 0.55)) continue;
            const x = -across / 2 + ((i + 0.5) * across) / n;
            // De loin, une allège pour deux fenêtres.
            if (!far || i % 2 === 0) b.box((across / n) * (far ? 2 : 1) + 0.05, far ? 2.3 : 1.9, 0.4, mat, [far ? Math.min(x + across / n / 2, across / 2 - across / n) : x, 0.7, 0]);
            b.box(far ? 1.6 : 0.7, step, 0.55, mat, [x - across / n / 2, step / 2, 0.02]);
            if (rng() < 0.12) b.box(across / n, 3, 0.3, pick(rng, SCRAP), [x, 3, 0.1], [0, 0, wobble(rng) * 0.15]);
          }
        });
      }
    });
  }
  const top = floors * step;
  for (let i = 0; i < 9; i++) {
    const x = wobble(rng) * w * 0.45;
    const z = wobble(rng) * d * 0.45;
    b.beam([x, top - 7, z], [x + wobble(rng) * 2, top + 1 + rng() * 6, z + wobble(rng) * 2], 0.28, RUSTY);
  }
  for (let i = 0; i < 3; i++) if (rng() < 0.5) cable(b, rng, [wobble(rng) * w * 0.4, top - 4, d / 2], [wobble(rng) * w * 0.4, top * 0.4, d / 2 + 2], 3, 0.16);
}

/** Places et inclinaisons relevées sur le tirage d'origine : elles servent aux règles, le dessin peut changer sans les bouger. [x, z, lacet et inclinaisons]. */
const BOARDS: [number, number, V3][] = [
  [-770.1996543373203, 759.7142209196297, [3.0299421707219487, 0.7436303576738618, 2.8633261112780355]],
  [669.2104406773246, 283.39487225140203, [0.06423439003992823, 0.8754140627570449, -0.008020195690914984]],
  [-1013.2201862290524, 34.22680957810552, [-3.1046546448539054, -0.5788363929553844, -2.8570869737588844]],
  [34.51491822975322, 135.289119277376, [-0.20913129684049636, -0.5264150782125159, 0.05133648728951811]],
];
const PYLONS: [number, number, V3][] = [
  [-420, 345, [0.11279297031462154, 1.5, -0.1756343936920163]],
  [-310, 370.052512820847, [-0.07152129031717733, 1.5, 0.04438510429114072]],
  [-200, 358.40303566735804, [-0.09847287207841868, 1.5, -0.03125687869265685]],
  [-90, 327.1180798612167, [-0.14420680806040775, 1.5, -0.21357502432540118]],
  [20, 322.030178951276, [0.09451022855937481, 1.5, -0.04452511709183453]],
];

/** Une machine morte : châssis ouvert, train arraché. Assez étroite pour passer entre les mâchoires. */
export function carcass(b: Batch, rng: Rng) {
  for (const s of [-1, 1]) {
    b.box(1.3, 2.2, 33, metal('#3a2a22', 0.9), [s * 4.6, 0.6, 0], [0, 0, s * 0.03]);
    // Côtes tordues, comme une coque dont on a arraché la peau.
    for (let i = 0; i < 8; i++) {
      const z = -14 + i * 4 + wobble(rng);
      const h = 7.5 + Math.sin(i * 1.1) * 2 + rng();
      b.beam([s * 5, 0, z], [s * (6.6 + rng()), h * 0.6, z + wobble(rng)], 0.65, i % 2 ? IRON : RUSTY);
      if (rng() < 0.75) b.beam([s * 6.8, h * 0.58, z], [s * (3 + rng() * 2), h, z + wobble(rng) * 2], 0.5, RUSTY);
      if (rng() < 0.8) b.at(placed([s * 5.2, 2.2 + rng() * 2.4, z], [0, s > 0 ? 0 : Math.PI, wobble(rng) * 0.2]), () => machinery(b, rng, 1.6, 3.6, 3.6));
      if (rng() < 0.6) plate(b, rng, 3 + rng() * 2.4, 3 + rng() * 2, [s * 7, 2.4 + rng() * 3, z + 1.6], [0, (s * Math.PI) / 2, wobble(rng) * 0.4]);
    }
    // Un reste de chenille d'un côté, des roues de l'autre.
    if (s > 0) for (let i = 0; i < 9; i++) b.box(2.4, 0.4, 1.1, IRON, [6.6, 0.4 + Math.sin(i * 0.9) * 0.5, -13 + i * 1.3], [wobble(rng) * 0.4, 0, wobble(rng) * 0.2]);
    else for (const z of [-11, -5, 9]) tyre(b, 2.1, [-6.6, 1, z], [0, Math.PI / 2 + wobble(rng) * 0.4, wobble(rng) * 0.4]);
  }
  for (let i = 0; i < 7; i++) b.box(10, 1, 1, IRON, [0, 0.4, -14 + i * 4.6]);
  for (let i = 0; i < 7; i++) b.at(placed([wobble(rng) * 2, 2.6 + rng() * 2, -13 + i * 4.2], [0, 0, Math.PI / 2 + wobble(rng) * 0.3]), () => machinery(b, rng, 3, 4.6, 4));
  // Chaudière crevée, cheminée couchée, cabine écrasée.
  b.cyl(2.6, 2.6, 9, metal('#6a2a1c', 0.8), [0.6, 5, -9], [Math.PI / 2 + 0.08, 0, 0.1], 18);
  for (const z of [-12, -9, -6]) b.cyl(2.75, 2.75, 0.4, IRON, [0.6, 5 + (z + 9) * 0.08, z], 'z', 18);
  b.tube([[2, 5, 1], [3, 8.4, 5], [1, 8, 13]], [0.9, 0.8, 0.8], RUSTY, 14, 12);
  b.box(6, 3.4, 5, metal('#5a5348', 0.8), [-0.6, 4.4, 13], [0.14, 0.2, -0.16]);
  b.box(5.2, 1.2, 0.3, DARK, [-0.8, 5, 15.6], [0.14, 0.2, -0.16]);
  gear(b, 3, 0.9, 14, RUSTY, [-6.4, 2.6, 2]);
  for (let i = 0; i < 6; i++) cable(b, rng, [wobble(rng) * 5, 7 + rng() * 2, wobble(rng) * 14], [wobble(rng) * 9, 0.6, wobble(rng) * 15], 1.6);
  for (let i = 0; i < 14; i++) b.box(0.6 + rng() * 2, 0.3 + rng(), 0.6 + rng() * 2, pick(rng, SCRAP), [wobble(rng) * 13, 0.4 + rng() * 0.5, wobble(rng) * 30], [rng(), rng() * 3, rng()]);
}

export function createTerrain(): Terrain {
  const rng = seeded(41);
  const group = new THREE.Group();
  const obstacles: Obstacle[] = [];

  // Le sol : relief.ts dit où il est, ground.ts le dessine.
  const soil = new Ground();
  group.add(soil.mesh);
  for (const [x, z, r] of STACK_ROCKS) obstacles.push({ x, z, r: r * 1.05, top: heightAt(x, z) + 3 });
  beach(group, obstacles);

  const spot = (x: number, z: number, y = 0): V3 => [x, heightAt(x, z) + y, z];

  // --- Le désert. Panneaux et pylônes ; les bâtiments sont dans buildings/.
  const topples: Topple[] = [];
  const own = seeded(4100);
  /** Le métal d'ici s'enfonce dans le sable comme le reste. */
  const sown = (object: THREE.Group) => {
    object.traverse((o) => { if (o instanceof THREE.Mesh && o.material === grit) o.material = gritSown; });
    return object;
  };
  /** Un décor à part, qui pourra tomber. */
  const stand = (obstacle: Obstacle, size: number, scrap: number, lean: V3, sunk: number, draw: (b: Batch) => void) => {
    const b = new Batch(own);
    draw(b);
    const object = sown(b.build());
    object.position.set(...spot(obstacle.x, obstacle.z, sunk));
    object.rotation.set(...lean);
    group.add(object);
    obstacles.push(obstacle);
    topples.push({ obstacle, size, scrap, object, fall: 0, toward: 0 });
    return object;
  };
  const horizon = new Batch(rng);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + wobble(rng) * 0.3;
    const r = PLAY_RADIUS + 170 + rng() * 260;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    horizon.at(placed(spot(x, z, -12 - rng() * 10), [wobble(rng) * 0.12, rng() * 3, wobble(rng) * 0.12]), () => ruin(horizon, rng, 20 + rng() * 20, 18 + rng() * 14, 8 + Math.floor(rng() ** 1.5 * 24), true));
  }
  for (const [x, z, lean] of BOARDS) stand({ x, z, r: 5 }, 2, 14, lean, -3, (b) => billboard(b, own));
  const towers = PYLONS.map(([x, z, lean], i) => {
    const object = stand({ x, z, r: 4.5 }, 3, 32, lean, -3, (b) => pylon(b, own, i));
    object.updateMatrix();
    return object;
  });
  /** Les câbles tombent avec leurs pylônes. */
  const spans = towers.slice(1).map((top, i) => {
    const line = new Batch(own);
    const follow = wires(line, own, towers[i].matrix, top.matrix, [[1], [], [0, 3, 5], [2, 3, 4, 5]][i]);
    const object = sown(line.build());
    object.traverse((o) => (o.castShadow = false));
    group.add(object);
    const geometry = (object.children[0] as THREE.Mesh).geometry;
    return { move: (reset = false) => follow(geometry, reset), ends: [towers[i], top] };
  });
  const skyline = horizon.build();
  skyline.traverse((o) => (o.castShadow = false));
  group.add(skyline);

  const axis = new THREE.Vector3();
  /** Les ruines comme au premier jour. */
  const stood = topples.map(({ obstacle: { r, top }, object }) => ({ r, top, at: object.position.clone(), turn: object.quaternion.clone(), angle: 0 }));

  return {
    ground: soil.mesh,
    look: (camera, deck = false, glass) => {
      soil.hidden = deck;
      soil.look(camera, glass);
    },
    group,
    obstacles,
    topples,
    print: (at, yaw, width, length) => ruts.stamp(at, yaw, width, length, 0),
    // Sur l'asphalte, le filtre ne laisse pas de sillon.
    furrow: (at, ...how) => roadAt(at.x, at.z) < 0.5 && ruts.stamp(at, ...how, 1),
    wipe: () => ruts.wipe(),
    restore() {
      topples.forEach((t, i) => {
        const { r, top, at, turn } = stood[i];
        Object.assign(t.obstacle, { r, top });
        t.fall = 0;
        t.object.position.copy(at);
        t.object.quaternion.copy(turn);
        t.object.updateMatrix();
      });
      for (const s of spans) s.move(true);
    },
    topple(t, toward) {
      if (t.fall) return;
      t.fall = 1e-3;
      t.toward = toward;
      const rest = stood[topples.indexOf(t)];
      const foot = rest.at.clone().add(new THREE.Vector3(0, 3, 0));
      const high = new THREE.Vector3(0, t.size === 3 ? 36 : 15, 0).applyQuaternion(rest.turn);
      high.y -= 3;
      rest.angle = groundAngle(foot, high, axis.set(Math.cos(toward), 0, -Math.sin(toward)), heightAt, 0.8);
      // Hors du monde : plus rien à contourner.
      t.obstacle.r = -1e4;
      t.obstacle.top = undefined;
    },
    update(dt, impact) {
      for (const [i, t] of topples.entries()) {
        if (!t.fall || t.fall >= 1) continue;
        const { turn, at } = stood[i];
        const before = t.fall;
        t.fall = Math.min(1, t.fall + dt / (t.size === 3 ? 2.85 : 2.05));
        const k = Math.min(1, t.fall / 0.79);
        const press = THREE.MathUtils.smoothstep(t.fall, 0.76, 1);
        const after = (t.fall - 0.79) / 0.21;
        const angle = k ** 2 * stood[i].angle - (after > 0 ? 0.055 * Math.sin(Math.PI * after) * (1 - after) : 0);
        // Le pivot est à la surface et non trois mètres sous le sable.
        axis.set(Math.cos(t.toward), 0, -Math.sin(t.toward));
        t.object.quaternion.copy(turn);
        t.object.rotateOnWorldAxis(axis, angle);
        t.object.position.set(0, -3, 0).applyAxisAngle(axis, angle).add(at);
        t.object.position.y += 3 - press * 0.35;
        t.object.updateMatrix();
        if (before < 0.79 && t.fall >= 0.79 && dt < 1) impact?.(t);
        for (const s of spans) if (s.ends.includes(t.object)) s.move();
      }
    },
  };
}
