import * as THREE from 'three';
import { weathered, WIND } from './materials';
import { seeded, wobble, type Rng } from './random';

/**
 * Ce qui pousse encore : des touffes d'herbe cassante, des arbustes gris, des buissons morts.
 * Rien que des brins : une lame fine, courbée, large d'un ou deux centimètres au pied et finie en pointe.
 */
const TAU = Math.PI * 2;
type RGB = [number, number, number];
const STRAW: RGB = [0.45, 0.345, 0.19];
const PALE: RGB = [0.56, 0.47, 0.31];
const ROOT: RGB = [0.13, 0.085, 0.045];
const GREY: RGB = [0.225, 0.18, 0.14];
const BARK: RGB = [0.12, 0.088, 0.065];
const SAGE: RGB = [0.2, 0.195, 0.115];
const mix = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as RGB;

/** Une botte de brins : tout en un seul dessin. */
class Sheaf {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  /** Travers du brin (pour l'épaissir au loin), et sa souplesse. */
  private way: number[] = [];

  /** `thin` : de loin, un brin sur tant, plus large d'autant. */
  constructor(readonly rng: Rng, private thin = 1) {}
  private nth = 0;

  /** `path` : du pied à la pointe. `soft` : de combien il plie au vent. */
  blade(path: THREE.Vector3[], wide: number, twist: number, from: RGB, to: RGB, soft: number) {
    if (this.nth++ % this.thin) return;
    wide *= this.thin ** 0.8;
    if (this.thin > 1 && path.length > 3) path = [path[0], path[2], path[path.length - 1]];
    const n = path.length;
    const [side, along, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const rows = path.map((p, i) => {
      along.copy(path[Math.min(n - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
      side.set(Math.cos(twist), 0, Math.sin(twist)).addScaledVector(along, -(Math.cos(twist) * along.x + Math.sin(twist) * along.z)).normalize();
      const t = i / (n - 1);
      const w = (wide / 2) * (1 - t ** 1.6);
      // Éclairé comme le sol sous lui, à peine tourné : une touffe est un volume, pas mille miroirs.
      up.crossVectors(side, along).multiplyScalar(0.35).add(new THREE.Vector3(p.x * 0.5, 1, p.z * 0.5)).normalize();
      return { a: p.clone().addScaledVector(side, -w), b: p.clone().addScaledVector(side, w), s: side.clone(), n: up.clone(), c: mix(from, to, t ** 0.7), t };
    });
    const put = (r: (typeof rows)[number], q: THREE.Vector3, sign: number) => {
      this.pos.push(q.x, q.y, q.z);
      this.nor.push(r.n.x, r.n.y, r.n.z);
      this.col.push(...r.c);
      this.way.push(r.s.x * sign, r.s.y * sign, r.s.z * sign, r.t * r.t * soft);
    };
    for (let i = 1; i < n; i++) {
      const [r, q] = [rows[i - 1], rows[i]];
      put(r, r.a, -1); put(r, r.b, 1); put(q, q.b, 1);
      if (i < n - 1) { put(r, r.a, -1); put(q, q.b, 1); put(q, q.a, -1); }
    }
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('aWay', new THREE.Float32BufferAttribute(this.way, 4));
    return geo;
  }
}

/** Une gerbe : des brins qui partent d'un même pied, s'écartent et retombent. */
function spray(s: Sheaf, x: number, z: number, count: number, tall: number, open: number, wide: number) {
  const { rng } = s;
  for (let i = 0; i < count; i++) {
    const a = rng() * TAU;
    // Le vent a couché toute la touffe du même côté.
    const lean = open * (0.15 + rng() ** 1.4) ;
    const [dx, dz] = [Math.sin(a) * lean + WIND.x * 0.16, Math.cos(a) * lean + WIND.y * 0.16];
    const long = tall * (0.45 + rng() * 0.65);
    const droop = 0.25 + rng() * 0.75 * Math.min(1, lean + 0.35);
    const [rx, rz] = [x + Math.sin(a) * rng() * 0.09 * tall * 1.6, z + Math.cos(a) * rng() * 0.09 * tall * 1.6];
    const broken = rng() < 0.12;
    const path = [0, 0.3, 0.62, 1].map((t) => new THREE.Vector3(rx + dx * long * (t + droop * t * t * 0.7), long * (t - droop * t * t * (broken ? 0.95 : 0.52)) - 0.03, rz + dz * long * (t + droop * t * t * 0.7)));
    const dead = rng();
    s.blade(path, wide * (0.7 + rng() * 0.7), rng() * TAU, mix(ROOT, STRAW, 0.25), dead < 0.25 ? GREY : mix(STRAW, PALE, rng()), 1);
  }
}

/** Une branche et ses rameaux : deux lames croisées, pour qu'elle garde son épaisseur de partout. */
function branch(s: Sheaf, from: THREE.Vector3, way: THREE.Vector3, long: number, thick: number, depth: number, bark: RGB, leaf: RGB | null, soft: number) {
  const { rng } = s;
  const path = [from.clone()];
  const dir = way.clone();
  for (let i = 0; i < 3; i++) {
    dir.add(new THREE.Vector3(wobble(rng) * 0.34, wobble(rng) * 0.26 + 0.06, wobble(rng) * 0.34)).normalize();
    path.push(path[i].clone().addScaledVector(dir, long / 3));
  }
  const turn = rng() * TAU;
  s.blade(path, thick, turn, bark, mix(bark, GREY, 0.6), soft);
  if (thick > 0.012) s.blade(path, thick, turn + Math.PI / 2, bark, mix(bark, GREY, 0.6), soft);
  if (depth > 0) for (let i = 0; i < 3 + (depth > 1 ? 1 : 0); i++) {
    const at = path[1 + (i % 3)].clone().lerp(path[Math.min(3, 2 + (i % 3))], rng());
    const next = dir.clone().add(new THREE.Vector3(wobble(rng) * 1.1, wobble(rng) * 0.7 + 0.2, wobble(rng) * 1.1)).normalize();
    branch(s, at, next, long * (0.45 + rng() * 0.25), thick * 0.55, depth - 1, bark, leaf, soft);
  }
  else if (leaf) for (let i = 0; i < 5; i++) {
    const at = path[1 + Math.floor(rng() * 3)];
    const out = new THREE.Vector3(wobble(rng), rng() * 0.8, wobble(rng)).normalize();
    s.blade([at, at.clone().addScaledVector(out, 0.03 + rng() * 0.03), at.clone().addScaledVector(out, 0.07 + rng() * 0.05)], 0.02, rng() * TAU, leaf, mix(leaf, PALE, rng() * 0.5), soft);
  }
}
const shrub = (s: Sheaf, stems: number, tall: number, open: number, depth: number, leaf: RGB | null) => {
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * TAU + wobble(s.rng) * 0.5;
    const o = open * (0.4 + s.rng() * 0.8);
    branch(s, new THREE.Vector3(Math.sin(a) * 0.05, -0.05, Math.cos(a) * 0.05), new THREE.Vector3(Math.sin(a) * o + WIND.x * 0.15, 1, Math.cos(a) * o + WIND.y * 0.15).normalize(), tall * (0.7 + s.rng() * 0.5), 0.03, depth, leaf ? BARK : mix(BARK, GREY, 0.7), leaf, 0.35);
  }
};

/** Les espèces, chacune large d'un mètre et demi environ. */
const KINDS = {
  /** L'herbe raide des dunes, en grosse touffe. */
  drinn: (s: Sheaf) => { spray(s, 0, 0, 74, 0.95, 0.62, 0.014); spray(s, 0.22, 0.14, 26, 0.6, 0.8, 0.012); },
  /** La même, presque morte : couchée, trouée. */
  chaume: (s: Sheaf) => { spray(s, 0, 0, 30, 0.62, 1.25, 0.014); spray(s, -0.18, 0.1, 14, 0.8, 0.45, 0.012); },
  /** Trois brins ici et là. */
  brins: (s: Sheaf) => { for (let i = 0; i < 5; i++) spray(s, wobble(s.rng) * 0.6, wobble(s.rng) * 0.6, 7, 0.32 + s.rng() * 0.2, 0.7, 0.011); },
  /** Un arbuste gris-vert, en boule. */
  armoise: (s: Sheaf) => shrub(s, 9, 0.5, 1.15, 2, SAGE),
  /** Le même, sec : rien que le bois. */
  mort: (s: Sheaf) => shrub(s, 7, 0.68, 0.95, 2, null),
} as const;
export type Species = keyof typeof KINDS;
export const SPECIES = Object.keys(KINDS) as Species[];

/** Plus un brin est loin, plus il est dessiné large : sinon il clignote. */
const leafage = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.86, metalness: 0 });
leafage.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aWay; uniform float uTime; uniform float uStorm; varying float vRoot; varying float vLot;')
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vec3 foot = instanceMatrix[3].xyz;
      float size = length(instanceMatrix[0].xyz);
      vRoot = clamp(position.y * 3.2 + 0.25, 0.0, 1.0);
      vLot = fract(sin(dot(foot.xz, vec2(12.99, 78.23))) * 437.58);
      vec3 stand = (instanceMatrix * vec4(position, 1.0)).xyz;
      float gust = sin(uTime * 1.3 - dot(stand.xz, vec2(${WIND.x}, ${WIND.y})) * 0.22) * 0.5 + 0.5;
      float shiver = sin(uTime * (6.0 + vLot * 3.0) + position.x * 9.0 + position.z * 7.0);
      float bend = aWay.w * (0.05 + 0.09 * gust + 0.03 * shiver) * (1.0 + 2.2 * uStorm);
      vec3 pushed = vec3(${WIND.x}, -0.25, ${WIND.y}) * bend;
      transformed += transpose(mat3(instanceMatrix)) * pushed / (size * size);
      transformed += aWay.xyz * distance(stand, cameraPosition) * 0.00042 / size;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform vec3 diffuse;', 'uniform vec3 diffuse; varying float vRoot; varying float vLot;')
    // Vu de dos, un brin reste éclairé : le soleil passe au travers.
    .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.82, 0.8, 0.78), vec3(1.16, 1.08, 0.94), vLot) * mix(0.42, 1.0, vRoot);');
};
export const tuftMaterial = weathered(leafage, 'tufts');

const made = new Map<string, THREE.BufferGeometry>();
export function tuft(kind: Species, thin = 1) {
  const key = kind + thin;
  let geo = made.get(key);
  if (!geo) {
    const sheaf = new Sheaf(seeded(700 + SPECIES.indexOf(kind)), thin);
    KINDS[kind](sheaf);
    made.set(key, (geo = sheaf.build()));
  }
  return geo;
}
