import * as THREE from 'three';
import { cable, gear, machinery, plate, truss, tyre } from './machinery';
import { PLAY_RADIUS, STACK_ROCKS } from './areas';
import { Ground } from './ground';
import { air, DUST, OVERLAY, weathered } from './materials';
import { Batch, DARK, IRON, matte, metal, placed, RUSTY, SCRAP, type V3 } from './parts';
import { pick, seeded, wobble, type Rng } from './random';
import { heightAt } from './relief';
import { openGround, roadAt } from './roads';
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
  object: THREE.Object3D;
  /** 0 debout, 1 à terre. */
  fall: number;
  toward: number;
}

export interface Terrain {
  ground: THREE.Mesh;
  /** Choisit le détail du sol pour cette vue : juste avant de dessiner, la caméra à sa place. */
  look(camera: THREE.PerspectiveCamera): void;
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
  update(dt: number): void;
}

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
            if (!far || i % 2 === f % 2) b.box(across / n + 0.05, far ? 3 : 1.9, 0.4, mat, [x, 0.7, 0]);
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

function billboard(b: Batch, rng: Rng) {
  for (const s of [-1, 1]) b.beam([s * 5, -4, 0], [s * 5, 15, 0], 0.7, RUSTY);
  for (let i = 0; i < 6; i++) if (rng() < 0.75) b.box(3, 7, 0.3, pick(rng, SCRAP), [-7.5 + i * 3, 14 + wobble(rng) * 0.3, 0.3], [0, 0, wobble(rng) * 0.06]);
  b.decal(pick(rng, ['cross', 'NE PAS', 'warning', 'arrow'] as const), 7, 7, [wobble(rng) * 3, 14, 0.6], [0, 0, wobble(rng) * 0.1]);
  for (const y of [10.4, 17.6]) b.beam([-9, y, 0], [9, y + wobble(rng) * 0.5, 0], 0.4, IRON);
}

function pylon(b: Batch, rng: Rng, h: number) {
  truss(b, [-4, -3, 0], [-0.8, h * 0.7, 0], 1.6, IRON, 7);
  truss(b, [4, -3, 0], [0.8, h * 0.7, 0], 1.6, IRON, 7);
  truss(b, [0, h * 0.62, 0], [wobble(rng) * 2, h, 0], 2, IRON, 4);
  for (const y of [0.74, 0.9]) truss(b, [-9, h * y, 0], [9, h * y + wobble(rng) * 2, 0], 0.9, RUSTY, 8);
}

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
  const free = (x: number, z: number, r: number) => Math.hypot(x, z) > 62 + r && openGround(x, z, r) && obstacles.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r + 90);
  const topples: Topple[] = [];
  /** Un décor à part, qui pourra tomber. */
  const stand = (obstacle: Obstacle, size: number, scrap: number, lean: V3, sunk: number, draw: (b: Batch) => void) => {
    const b = new Batch(rng);
    draw(b);
    const object = b.build();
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
  let boards = 0;
  for (let i = 0; i < 120 && boards < 4; i++) {
    const a = rng() * 6.28;
    const r = 110 + rng() * (PLAY_RADIUS - 190);
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    if (!free(x, z, 6)) continue;
    boards++;
    stand({ x, z, r: 5 }, 2, 14, [wobble(rng) * 0.25, rng() * 6, wobble(rng) * 0.3], -3, (b) => billboard(b, rng));
  }
  const tops: { at: THREE.Vector3; object: THREE.Object3D }[] = [];
  for (let i = 0; i < 5; i++) {
    const [x, z] = [-420 + i * 110, 345 + Math.sin(i * 1.3) * 26];
    if (!openGround(x, z, 5) || obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 8)) continue;
    const object = stand({ x, z, r: 4.5 }, 3, 32, [wobble(rng) * 0.16, 1.5, wobble(rng) * 0.28], -3, (b) => pylon(b, rng, 40));
    object.updateMatrix();
    tops.push({ at: new THREE.Vector3(0, 36, 0).applyMatrix4(object.matrix), object });
  }
  /** Les câbles tombent avec leurs pylônes. */
  const spans = tops.slice(1).map((top, i) => {
    const line = new Batch(rng);
    cable(line, rng, tops[i].at.toArray() as V3, top.at.toArray() as V3, 16, 0.16);
    const object = line.build();
    group.add(object);
    return { object, ends: [tops[i].object, top.object] };
  });
  const skyline = horizon.build();
  skyline.traverse((o) => (o.castShadow = false));
  group.add(skyline);

  // --- Traces dans le sable.
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const wipes: (() => void)[] = [];
  /** Un lot de marques au sol ; les plus vieilles sont remplacées. */
  const stamps = (count: number, color: string, opacity: number, order: number, paint: (ink: CanvasRenderingContext2D) => void) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    paint(canvas.getContext('2d')!);
    const mesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      weathered(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 'prints'),
      count,
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.layers.set(OVERLAY);
    mesh.count = 0;
    group.add(mesh);
    let used = 0;
    wipes.push(() => (used = mesh.count = 0));
    return (at: THREE.Vector3, yaw: number, width: number, length: number) => {
      normal.set(heightAt(at.x - 2, at.z) - heightAt(at.x + 2, at.z), 4, heightAt(at.x, at.z - 2) - heightAt(at.x, at.z + 2)).normalize();
      dummy.position.set(at.x, heightAt(at.x, at.z) + 0.12, at.z);
      dummy.quaternion.setFromUnitVectors(up, normal).multiply(new THREE.Quaternion().setFromAxisAngle(up, yaw));
      dummy.scale.set(width, 1, length);
      dummy.updateMatrix();
      mesh.setMatrixAt(used % count, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = Math.min(count, ++used);
    };
  };
  const furrow = stamps(2200, '#4a2c16', 0.5, 0, (ink) => {
    // Des griffes parallèles, qui se raccordent d'une marque à l'autre.
    for (let i = 0; i < 11; i++) {
      ink.fillStyle = `rgba(0,0,0,${i % 3 ? 0.45 : 0.8})`;
      ink.fillRect(3 + i * 11.4, 0, i % 3 ? 5 : 7, 128);
    }
    // Les bouts se fondent, pour que deux marques qui se chevauchent n'en fassent qu'une.
    const fade = ink.createLinearGradient(0, 0, 0, 128);
    for (const [stop, alpha] of [[0, 1], [0.2, 0], [0.8, 0], [1, 1]]) fade.addColorStop(stop, `rgba(0,0,0,${alpha})`);
    ink.globalCompositeOperation = 'destination-out';
    ink.fillStyle = fade;
    ink.fillRect(0, 0, 128, 128);
  });
  const print = stamps(1100, '#3a2412', 0.4, 1, (ink) => {
    ink.filter = 'blur(5px)';
    ink.fillStyle = 'rgba(0,0,0,0.85)';
    ink.fillRect(30, 28, 68, 76);
    ink.filter = 'blur(2px)';
    for (let i = 0; i < 5; i++) ink.fillRect(26, 32 + i * 15, 76, 6);
  });
  const axis = new THREE.Vector3();
  /** Les ruines comme au premier jour. */
  const stood = topples.map(({ obstacle: { r, top }, object }) => ({ r, top, at: object.position.clone(), turn: object.quaternion.clone() }));

  return {
    ground: soil.mesh,
    look: (camera) => soil.look(camera),
    group,
    obstacles,
    topples,
    print,
    // Sur l'asphalte, le filtre ne laisse pas de sillon.
    furrow: (at, ...how) => roadAt(at.x, at.z) < 0.5 && furrow(at, ...how),
    wipe: () => wipes.forEach((w) => w()),
    restore() {
      topples.forEach((t, i) => {
        const { r, top, at, turn } = stood[i];
        Object.assign(t.obstacle, { r, top });
        t.fall = 0;
        t.object.position.copy(at);
        t.object.quaternion.copy(turn);
      });
      for (const s of spans) s.object.visible = true;
    },
    topple(t, toward) {
      if (t.fall) return;
      t.fall = 1e-3;
      t.toward = toward;
      // Hors du monde : plus rien à contourner.
      t.obstacle.r = -1e4;
      t.obstacle.top = undefined;
      for (const s of spans) if (s.ends.includes(t.object)) s.object.visible = false;
    },
    update(dt) {
      for (const t of topples) {
        if (!t.fall || t.fall >= 1) continue;
        const before = t.fall;
        t.fall = Math.min(1, t.fall + dt * (0.25 + t.fall * 2.4));
        const angle = ((t.fall ** 2 - before ** 2) * Math.PI) / 2;
        t.object.rotateOnWorldAxis(axis.set(Math.cos(t.toward), 0, -Math.sin(t.toward)), angle * 0.94);
      }
    },
  };
}

/** Ciel de poussière : on devine le soleil, jamais l'horizon. */
export function createSky(): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(2900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: air,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 d;
        ${DUST}
        void main() {
          vec3 n = normalize(d);
          float h = max(n.y, 0.0);
          vec2 uv = n.xz / (h + 0.2);
          float c = texture2D(uDetail, uv * 0.06 - uTime * 0.0006).r * 0.65 + texture2D(uDetail, uv * 0.17 - uTime * 0.0011).r * 0.35;
          float toward = max(dot(n, uSun), 0.0);
          vec3 col = mix(vec3(0.27, 0.2, 0.145), vec3(0.075, 0.085, 0.095), smoothstep(0.0, 0.75, h));
          col *= 0.7 + 0.75 * smoothstep(0.28, 0.72, c);
          col += vec3(0.85, 0.42, 0.16) * pow(toward, 6.0) * (0.4 + 0.6 * smoothstep(0.65, 0.3, c));
          col += vec3(5.0, 3.0, 1.5) * smoothstep(0.9965, 0.9985, toward) * (1.0 - 0.8 * uStorm);
          float bank = texture2D(uDetail, vec2(atan(n.x, n.z) * 0.5 - uTime * 0.004, h * 0.8 + uTime * 0.0008)).r;
          float veil = max(smoothstep(0.24 + 0.2 * bank, 0.0, n.y), uStorm * (0.82 + 0.18 * bank));
          col = mix(col, hazeToward(n, bank), veil);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
}
