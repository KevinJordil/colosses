import * as THREE from 'three';
import { OVERLAY, grit, weathered } from './materials';
import { Batch, matte, metal, type V3 } from './parts';
import { seeded } from './random';

const wrap = (v: number) => v - Math.floor(v);

/** Le sable qui coule d'une machine : débit, chute et défilement lui sont propres. */
function pouring() {
  const flow = { uFall: { value: 0 }, uRoll: { value: 0 }, uPour: { value: 0 } };
  const material = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, flow);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFlow; attribute float aDense; varying vec4 vFlow; varying float vDense; varying vec2 vSheet;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow; vDense = aDense; vSheet = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform vec3 diffuse;', 'uniform vec3 diffuse;\nuniform float uFall; uniform float uRoll; uniform float uPour; varying vec4 vFlow; varying float vDense; varying vec2 vSheet;')
      // Un voile de grains n'a pas d'envers.
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        // Filets étirés dans le sens de la chute, paquets plus gros, grain fin.
        float down = vFlow.y - uFall * vFlow.z - uRoll * vFlow.w;
        float threads = texture2D(uDetail, vec2(vFlow.x * 0.29, down * 0.045)).g;
        float lumps = texture2D(uDetail, vec2(vFlow.x * 0.17 + 0.3, down * 0.11)).r;
        float grains = texture2D(uDetail, vec2(vFlow.x * 0.9, down * 0.42)).g;
        float body = threads * 0.5 + lumps * 0.32 + grains * 0.18;
        float density = clamp(vDense * uPour, 0.0, 1.0);
        // L'air passe entre les filets. Les nappes superposées ne doivent
        // pas dessiner le contour rectangulaire de leur support.
        vec2 edge = min(vSheet, 1.0 - vSheet);
        float fringe = smoothstep(0.0, 0.08 + 0.14 * lumps, edge.x)
                     * smoothstep(0.0, 0.05 + 0.12 * grains, edge.y);
        float falling = clamp(vFlow.z, 0.0, 1.0);
        float hole = mix(0.66, 0.39, density) + 0.08 * falling;
        diffuseColor.a = fringe * smoothstep(0.0, 0.52, density)
                       * smoothstep(hole - 0.08, hole + 0.14, body)
                       * mix(0.82, 0.52, falling);
        if (diffuseColor.a < 0.01) discard;
        // Plus clair que le désert : c'est du sable propre.
        diffuseColor.rgb = mix(vec3(0.18, 0.10, 0.045), vec3(0.45, 0.29, 0.15), smoothstep(0.25, 0.75, threads * 0.45 + grains * 0.55));`,
      );
  };
  return { flow, material: weathered(material, 'flow') };
}

/** Nappes de sable en mouvement, fondues en un seul maillage. */
export class Sheets {
  readonly flow: { uFall: { value: number }; uRoll: { value: number }; uPour: { value: number } };
  private material: THREE.Material;
  private p: number[] = [];
  private n: number[] = [];
  private f: number[] = [];
  private d: number[] = [];
  private uv: number[] = [];

  /** `r` : rayon du tambour, qui donne la taille du grain. */
  constructor(private r: number) {
    const { flow, material } = pouring();
    [this.flow, this.material] = [flow, material];
  }

  /**
   * Une nappe : des rangées de points, d'amont en aval, avec la densité de chacune.
   * `fall` et `roll` : part de chute libre et de défilement du tapis.
   */
  add(rows: V3[][], dense: number[], fall: number, roll: number, up: V3 = [0, 1, -0.25], ballistic = false) {
    const k = (this.r / 0.7) ** 0.6;
    const p = rows.map((row) => row.map((q) => new THREE.Vector3(...q)));
    const cols = p[0].length;
    const mid = Math.floor(cols / 2);
    const [along, down] = [[0], [0]];
    for (let j = 1; j < cols; j++) along.push(along[j - 1] + p[0][j].distanceTo(p[0][j - 1]) / k);
    for (let i = 1; i < p.length; i++) down.push(down[i - 1] + p[i][mid].distanceTo(p[i - 1][mid]) / k);
    if (ballistic) {
      const last = down.length - 1;
      const travel = Math.sqrt(down[last] * 2);
      for (let i = 0; i <= last; i++) down[i] = travel * i / last;
    }
    const shift = this.p.length * 0.0137;
    const normal = new THREE.Vector3(...up).normalize();
    for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < cols - 1; j++) {
      for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) {
        this.p.push(...p[a][b].toArray());
        this.n.push(...normal.toArray());
        this.f.push(along[b] + shift, down[a], fall / k, roll / k);
        this.uv.push(b / (cols - 1), a / (p.length - 1));
        // Les bords s'effilochent.
        this.d.push(dense[a] * (cols > 2 && (b === 0 || b === cols - 1) ? 0.55 : 1));
      }
    }
  }

  /** Rideau qui tombe d'une ligne brisée jusqu'à `floor`, en s'écartant un peu. */
  curtain(top: V3[], floor: number, dense: number, drift: V3 = [0, 0, 0], end = 0.75) {
    // Temps de vol uniforme entre rangées : la chute accélère, le jet se disperse.
    const steps = 6;
    this.add(
      Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return top.map(([x, y, z]): V3 => [x + drift[0] * t, y + (floor - y) * t * t, z + drift[2] * t]);
      }),
      Array.from({ length: steps + 1 }, (_, i) => dense * (1 - (1 - end) * (i / steps))),
      1,
      0,
      [0, 1, -0.25],
      true,
    );
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(this.f, 4));
    geo.setAttribute('aDense', new THREE.Float32BufferAttribute(this.d, 1));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.addEventListener('dispose', () => this.material.dispose());
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.receiveShadow = true;
    mesh.layers.set(OVERLAY);
    mesh.renderOrder = 1;
    return mesh;
  }

  update(dt: number, roll: number, pour: number) {
    this.flow.uFall.value += dt * 5.2 * Math.sqrt(this.r / 0.7);
    this.flow.uRoll.value += roll;
    this.flow.uPour.value = pour;
    this.material.visible = pour > 0.001;
  }
}

/** Mottes de sable, d'une unité de large. */
export function clod() {
  const b = new Batch(seeded(81));
  const mat = matte('#98744e');
  b.add(new THREE.IcosahedronGeometry(0.42, 0).scale(1.1, 0.72, 1), mat, [0, 0, 0], [0.3, 0.4, 0]);
  b.add(new THREE.IcosahedronGeometry(0.24, 0), mat, [0.34, 0.1, 0.2], [1, 0.2, 0.6]);
  b.add(new THREE.IcosahedronGeometry(0.2, 0), mat, [-0.3, 0.12, -0.24], [0.2, 1.3, 0.6]);
  return b.geometry();
}

/** Tôle déchirée et raidisseur, polis uniquement au niveau de la cassure. */
export function scrap() {
  const b = new Batch(seeded(82));
  b.shell([
    [[-0.43, 0.16, -0.17], [-0.22, -0.04, -0.24], [0.13, 0, -0.18], [0.46, -0.07, -0.23]],
    [[-0.38, 0.12, 0], [-0.16, -0.07, 0], [0.12, 0.03, 0], [0.34, -0.04, 0]],
    [[-0.28, 0.09, 0.17], [-0.12, -0.09, 0.25], [0.14, 0.07, 0.18], [0.49, 0, 0.13]],
  ], metal('#675143', 0.77), true, true);
  b.beam([-0.21, -0.06, -0.22], [-0.11, -0.11, 0.22], 0.065, metal('#443733', 0.84));
  b.beam([0.14, 0.07, 0.18], [0.49, 0, 0.13], 0.025, metal('#938677', 0.42, 'bare'));
  return b.geometry();
}

/** Une foule de petites choses qui bougent chacune à son rythme, en un seul appel de dessin. */
export class Swarm {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private next = 0;

  constructor(geo: THREE.BufferGeometry, most: number, reach: number) {
    this.mesh = new THREE.InstancedMesh(geo, grit, most);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), reach);
  }

  begin() {
    this.next = 0;
  }

  /** `frame` : repère où sont donnés la position et l'angle. */
  put(id: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, size: number, frame?: THREE.Matrix4) {
    if (size < 0.01 || this.next >= this.mesh.instanceMatrix.count) return;
    const { dummy } = this;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    // L'identité suit la pièce, même si les voisines sont sorties du crible.
    const k = size * (0.56 + 0.43 * wrap(id * 0.618 + 0.24));
    dummy.scale.set(k, k * (0.66 + 0.55 * wrap(id * 0.73)), k * (0.45 + 0.72 * wrap(id * 0.37)));
    dummy.updateMatrix();
    if (frame) dummy.matrix.premultiply(frame);
    this.mesh.setMatrixAt(this.next++, dummy.matrix);
  }

  end() {
    this.mesh.count = this.next;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Phase d'un élément parmi d'autres, bien étalée et reproductible. */
export const spread = (i: number, run: number) => wrap(i * 0.61803 + run);
