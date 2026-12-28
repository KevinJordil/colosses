import * as THREE from 'three';
import { STACK_ROCKS } from './areas';
import { bake, light } from './baker';
import { ZONES } from './maps';
import { air, OVERLAY } from './materials';
import { EXTENT, GRID, heightAt, heights, SIDE } from './relief';
import { grind } from './grain';
import { soil, soilMaps } from './soil';

/** Cases par côté d'un carreau, à tous les niveaux. */
const CELLS = 16;
/** Niveaux de détail : cases de 2 m, 4 m, 8 m… */
const LEVELS = 7;
/** Au-delà, il n'y a plus que de la poussière. */
const SIGHT = 2700;
const MOST = 1600;
/** Rayon du plus fin des niveaux, en mètres : la qualité d'image le resserre (quality.ts). */
export const finest = { reach: 400 };
/** Hauteurs extrêmes de chaque carreau, à chaque niveau : ce qui est hors champ n'est pas dessiné. */
function bounds() {
  const side = (EXTENT * 2) / (CELLS * GRID);
  const levels: { side: number; low: Float32Array; high: Float32Array }[] = [];
  const first = { side, low: new Float32Array(side * side).fill(Infinity), high: new Float32Array(side * side).fill(-Infinity) };
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) for (let b = 0; b <= CELLS; b++) for (let a = 0; a <= CELLS; a++) {
    const h = heights[(j * CELLS + b) * SIDE + i * CELLS + a];
    const k = j * side + i;
    if (h < first.low[k]) first.low[k] = h;
    if (h > first.high[k]) first.high[k] = h;
  }
  levels.push(first);
  return levels;
}

/**
 * Le sol. Une seule grille de 16 × 16 cases, posée des dizaines de fois en un seul dessin : serrée près de la caméra, lâche au loin.
 * La carte graphique lit les hauteurs du relief. Entre deux niveaux, chaque point glisse doucement vers la grille plus large :
 * ni trou, ni saut, et rien à fabriquer pendant qu'on roule.
 */
export class Ground {
  readonly mesh: THREE.Mesh;
  private patches = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private count = 0;
  private limits = bounds()[0];
  private frustum = new THREE.Frustum();
  /** Ce que l'eau reflète (mirror.ts), quand on la voit. */
  private glass?: THREE.Frustum;
  private m = new THREE.Matrix4();
  private box = new THREE.Box3();

  constructor() {
    const heightMap = new THREE.DataTexture(heights, SIDE, SIDE, THREE.RedFormat, THREE.FloatType);
    heightMap.needsUpdate = true;
    soilMaps.uHeights.value = heightMap;
    const zones = new THREE.DataTexture(null, ZONES, ZONES, THREE.RGBAFormat);
    zones.magFilter = THREE.LinearFilter;
    zones.minFilter = THREE.LinearMipmapLinearFilter;
    zones.generateMipmaps = true;
    soilMaps.uZones.value = bake('zones', zones);
    const roads = new THREE.DataTexture(null, SIDE, SIDE, THREE.RGBAFormat);
    roads.magFilter = roads.minFilter = THREE.LinearFilter;
    soilMaps.uRoads.value = bake('roads', roads);
    grind();
    light(heights, air.uSun.value);
    soilMaps.uGround.value.set(EXTENT, GRID, SIDE - 1);

    const geometry = new THREE.InstancedBufferGeometry();
    const row = CELLS + 1;
    const position = new Float32Array(row * row * 3);
    for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) position.set([i, 0, j], (j * row + i) * 3);
    const index: number[] = [];
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) {
      const a = j * row + i;
      // Même diagonale que `heightAt`.
      index.push(a, a + row + 1, a + 1, a, a + row, a + row + 1);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aPatch', this.patches.setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(index);
    const drawn = new THREE.Mesh(geometry, soil);
    drawn.frustumCulled = false;
    drawn.receiveShadow = true;
    // La pré-passe de profondeur ne connaît pas ce relief : le sol la saute, et se dessine en premier ensuite.
    drawn.layers.set(OVERLAY);
    drawn.renderOrder = -1;

    // Ce que la souris touche : pas des triangles, le relief lui-même.
    this.mesh = new THREE.Mesh();
    this.mesh.geometry = new THREE.BufferGeometry();
    this.mesh.frustumCulled = false;
    this.mesh.raycast = (caster, hits) => {
      const point = strike(caster.ray);
      if (point) hits.push({ point, distance: point.distanceTo(caster.ray.origin), object: this.mesh });
    };
    this.mesh.add(drawn);
  }

  /** Vrai sur le pont d'une machine : il cache presque tout le sable, qui se dessine alors après lui. */
  set hidden(under: boolean) {
    this.mesh.children[0].renderOrder = under ? 1 : -1;
  }

  /** À appeler juste avant de dessiner, une fois la caméra à sa place : choisit les carreaux. */
  look(camera: THREE.PerspectiveCamera, glass?: THREE.Camera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.glass = glass && (this.glass ?? new THREE.Frustum()).setFromProjectionMatrix(this.m.multiplyMatrices(glass.projectionMatrix, glass.matrixWorldInverse));
    const { x, y, z } = camera.position;
    soilMaps.uEye.value.set(x, y, z);
    soilMaps.uReach.value = finest.reach;
    this.count = 0;
    const size = CELLS * GRID * 2 ** (LEVELS - 1);
    const wide = Math.ceil(SIGHT / size);
    const [i0, j0] = [Math.floor(x / size), Math.floor(z / size)];
    for (let ring = 0; ring <= wide; ring++) for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) === ring) this.split(LEVELS - 1, i0 + i, j0 + j, x, z);
    }
    this.patches.clearUpdateRanges();
    this.patches.addUpdateRange(0, this.count * 3);
    this.patches.needsUpdate = true;
    ((this.mesh.children[0] as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount = this.count;
  }

  private split(level: number, i: number, j: number, x: number, z: number) {
    const size = CELLS * GRID * 2 ** level;
    const [x0, z0] = [i * size, j * size];
    const d = Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size));
    if (d > SIGHT) return;
    const { box } = this;
    this.heights(x0, z0, size);
    box.min.x = x0;
    box.min.z = z0;
    box.max.x = x0 + size;
    box.max.z = z0 + size;
    if (!this.frustum.intersectsBox(box) && !this.glass?.intersectsBox(box)) return;
    if (level && d < finest.reach * 2 ** (level - 1)) {
      // Du plus près au plus loin : ce qui est derrière une dune n'est pas calculé pour rien.
      const [a0, b0] = [x < x0 + size / 2 ? 0 : 1, z < z0 + size / 2 ? 0 : 1];
      for (let k = 0; k < 4; k++) this.split(level - 1, i * 2 + (a0 ^ (k & 1)), j * 2 + (b0 ^ (k >> 1)), x, z);
      return;
    }
    if (this.count < MOST) this.patches.setXYZ(this.count++, x0, z0, GRID * 2 ** level);
  }

  /** Hauteurs extrêmes sous un carreau ; les plus grands prennent large. */
  private heights(x0: number, z0: number, size: number) {
    const { side, low, high } = this.limits;
    const unit = CELLS * GRID;
    // L'origine du monde n'est pas au coin d'un petit carreau de la carte : on prend tous ceux qu'il touche.
    const [i0, i1] = [Math.floor((x0 + EXTENT) / unit), Math.ceil((x0 + size + EXTENT) / unit) - 1];
    const [j0, j1] = [Math.floor((z0 + EXTENT) / unit), Math.ceil((z0 + size + EXTENT) / unit) - 1];
    let [min, max] = [Infinity, -Infinity];
    if (size > unit * 4) [min, max] = [-40, 125];
    else for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = i < 0 || j < 0 || i >= side || j >= side ? -1 : j * side + i;
      min = Math.min(min, k < 0 ? 40 : low[k]);
      max = Math.max(max, k < 0 ? 80 : high[k]);
    }
    this.box.min.y = min - 1;
    this.box.max.y = max + 1;
  }
}

/** Où un rayon touche le sable. */
function strike({ origin, direction }: THREE.Ray): THREE.Vector3 | null {
  let before = 0;
  for (let t = 0; t < SIGHT; ) {
    const above = origin.y + direction.y * t - heightAt(origin.x + direction.x * t, origin.z + direction.z * t);
    if (above <= 0) {
      let [a, b] = [before, t];
      for (let k = 0; k < 18; k++) {
        const mid = (a + b) / 2;
        if (origin.y + direction.y * mid > heightAt(origin.x + direction.x * mid, origin.z + direction.z * mid)) a = mid;
        else b = mid;
      }
      return origin.clone().addScaledVector(direction, b);
    }
    before = t;
    t += Math.max(1, above * 0.4);
  }
  return null;
}

/** Devant un rocher, la caméra se rapproche (c'est un obstacle, main s'en charge) ; elle ne passe pas par-dessus. */
const inRock = (x: number, z: number) => STACK_ROCKS.some(([rx, rz, r]) => Math.hypot(rx - x, rz - z) < r * 1.4);

/** De combien relever l'œil pour voir `from` par-dessus les dunes et les bords de la faille ; `least` : au moins hors du sable. */
export function overlook(from: THREE.Vector3, eye: THREE.Vector3, margin: number): { least: number; best: number } {
  const [dx, dz] = [eye.x - from.x, eye.z - from.z];
  const far = Math.hypot(dx, dz);
  const least = inRock(eye.x, eye.z) ? 0 : Math.max(0, heightAt(eye.x, eye.z) + margin - eye.y);
  let need = eye.y + least;
  const steps = Math.min(40, Math.ceil(far / 4));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const [x, z] = [from.x + dx * t, from.z + dz * t];
    if (t < 0.15 || inRock(x, z)) continue;
    need = Math.max(need, from.y + (heightAt(x, z) + margin * t - from.y) / t);
  }
  return { least, best: Math.max(least, Math.min(need, from.y + far * 1.2) - eye.y) };
}
