import * as THREE from 'three';
import { seeded } from './random';

/** Calque des objets transparents ou sans relief, ignorés par la pré-passe de profondeur. */
export const OVERLAY = 1;
export const IRON_INK = '#2b2a2c';

const SIZE = 1024;

/** Bruit fractal qui se répète sans couture. */
function tileable(cells: number, octaves: number, seed: number, ridged = false): Float32Array {
  const rng = seeded(seed);
  const out = new Float32Array(SIZE * SIZE);
  let amplitude = 1;
  for (let o = 0; o < octaves; o++) {
    const n = cells * 2 ** o;
    const lattice = Float32Array.from({ length: n * n }, () => rng());
    for (let y = 0; y < SIZE; y++) {
      const fy = (y / SIZE) * n;
      const iy = Math.floor(fy);
      const ty = fy - iy;
      const v = ty * ty * (3 - 2 * ty);
      const row = (iy % n) * n;
      const row2 = ((iy + 1) % n) * n;
      for (let x = 0; x < SIZE; x++) {
        const fx = (x / SIZE) * n;
        const ix = Math.floor(fx);
        const tx = fx - ix;
        const u = tx * tx * (3 - 2 * tx);
        const jx = (ix + 1) % n;
        const a = lattice[row + ix] * (1 - u) + lattice[row + jx] * u;
        const b = lattice[row2 + ix] * (1 - u) + lattice[row2 + jx] * u;
        const value = a * (1 - v) + b * v;
        out[y * SIZE + x] += amplitude * (ridged ? 1 - Math.abs(value * 2 - 1) : value);
      }
    }
    amplitude *= 0.55;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of out) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return out.map((v) => (v - lo) / (hi - lo));
}

/** R : grandes taches. V : grain. B : rayures. A : crevasses. */
function createDetail(): THREE.DataTexture {
  const broad = tileable(4, 6, 1);
  const grain = tileable(24, 4, 2);
  const cracks = tileable(8, 5, 3, true);
  const scratches = new Float32Array(SIZE * SIZE);
  const rng = seeded(4);
  for (let i = 0; i < 1500; i++) {
    let x = rng() * SIZE;
    let y = rng() * SIZE;
    const a = rng() * Math.PI * 2;
    const length = 8 + rng() ** 3 * 130;
    const strength = 0.35 + rng() * 0.65;
    for (let s = 0; s < length; s++) {
      x += Math.cos(a);
      y += Math.sin(a);
      scratches[((Math.floor(y) + SIZE * 4) % SIZE) * SIZE + ((Math.floor(x) + SIZE * 4) % SIZE)] = strength;
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = broad[i] * 255;
    data[i * 4 + 1] = grain[i] * 255;
    data[i * 4 + 2] = scratches[i] * 255;
    data[i * 4 + 3] = cracks[i] * 255;
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export const detail = createDetail();

/** Étale les valeurs : chaque niveau couvre autant de surface. Un seuil à 0,8 laisse alors exactement un cinquième de la tôle. */
function leveled(field: Float32Array): Float32Array {
  const BINS = 4096;
  const [lo, hi] = field.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  const bin = (v: number) => Math.min(BINS - 1, ((v - lo) / (hi - lo)) * BINS) | 0;
  const rank = new Float32Array(BINS);
  for (const v of field) rank[bin(v)]++;
  for (let i = 1; i < BINS; i++) rank[i] += rank[i - 1];
  return field.map((v) => rank[bin(v)] / field.length);
}

/** Pavage d'éclats : chaque cellule a sa valeur, et son bord est franc. Se répète sans couture. */
function shards(out: Float32Array, cells: number, weight: number, seed: number) {
  const rng = seeded(seed);
  const [px, py, value] = [0, 1, 2].map(() => Float32Array.from({ length: cells * cells }, () => rng()));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const [fx, fy] = [(x / SIZE) * cells, (y / SIZE) * cells];
    const [ix, iy] = [fx | 0, fy | 0];
    let near = 9;
    let v = 0;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const k = ((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells);
      const [dx, dy] = [ix + i + px[k] - fx, iy + j + py[k] - fy];
      const d = dx * dx + dy * dy;
      if (d < near) {
        near = d;
        v = value[k];
      }
    }
    out[y * SIZE + x] += v * weight;
  }
}

/** Usure de la tôle, sur trois mètres. R : écailles de peinture, à couper au seuil. V : coulures verticales. B : rayures fines. A : piqûres de rouille. */
function createWear(): THREE.DataTexture {
  const flakes = tileable(10, 6, 21).map((v) => v * 1.5);
  shards(flakes, 44, 0.2, 22);
  shards(flakes, 128, 0.12, 23);
  const chips = leveled(flakes);
  const pits = leveled(tileable(96, 3, 24));
  const rng = seeded(25);
  // Coulures : chaque colonne naît quelque part, file vers le bas et se perd.
  const runs = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < 900; i++) {
    const [x0, y0, long, wide, force] = [rng() * SIZE, rng() * SIZE, SIZE * (0.06 + rng() ** 2 * 0.7), 1 + rng() ** 3 * 9, 0.25 + rng() * 0.75];
    let x = x0;
    for (let s = 0; s < long; s++) {
      x += (rng() - 0.5) * 0.35;
      const t = s / long;
      const half = wide * (1 - 0.55 * t);
      for (let o = -Math.ceil(half); o <= half; o++) {
        const k = ((((y0 - s) | 0) + SIZE) % SIZE) * SIZE + ((((x + o) | 0) + SIZE) % SIZE);
        runs[k] = Math.max(runs[k], force * (1 - t) * (1 - (Math.abs(o) / (half + 1)) ** 2) * Math.min(1, s / 6));
      }
    }
  }
  const lines = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < 520; i++) {
    // Par faisceaux : ce qui a frotté là n'a pas laissé qu'une seule trace.
    const [cx, cy, a, long] = [rng() * SIZE, rng() * SIZE, rng() * Math.PI, 14 + rng() ** 3 * 190];
    for (let n = 1 + rng() ** 2 * 6; n > 0; n--) {
      const t = a + (rng() - 0.5) * 0.12;
      let [x, y] = [cx + (rng() - 0.5) * 22, cy + (rng() - 0.5) * 22];
      const force = 0.3 + rng() * 0.7;
      for (let s = 0; s < long; s++, x += Math.cos(t), y += Math.sin(t)) {
        const [ix, iy] = [Math.floor(x), Math.floor(y)];
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const k = ((iy + j + SIZE * 2) % SIZE) * SIZE + ((ix + i + SIZE * 2) % SIZE);
          lines[k] = Math.max(lines[k], force * (1 - Math.abs(x - ix - i)) * (1 - Math.abs(y - iy - j)) * Math.sin((s / long) * Math.PI));
        }
      }
    }
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = chips[i] * 255;
    data[i * 4 + 1] = Math.min(1, runs[i]) * 255;
    data[i * 4 + 2] = Math.min(1, lines[i]) * 255;
    data[i * 4 + 3] = pits[i] * 255;
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
const wear = { value: createWear() };

/** L'air du désert, partagé par toutes les matières. */
export const WIND = new THREE.Vector2(0.86, 0.51);
export const air = {
  uDetail: { value: detail as THREE.Texture },
  uTime: { value: 0 },
  /** 0 : ciel dégagé, 1 : on n'y voit plus rien. */
  uStorm: { value: 1 },
  uDensity: { value: 0.012 },
  uHaze: { value: new THREE.Color('#8a5f3a') },
  uSun: { value: new THREE.Vector3(0.1, 0.33, 0.86).normalize() },
  /** 1 : matières simplifiées, pour les petits ordinateurs. */
  uPlain: { value: 0 },
};

/** Poussière plus dense au ras du sol, en bancs poussés par le vent. */
export const DUST = /* glsl */ `
uniform sampler2D uDetail;
uniform float uTime;
uniform float uStorm;
uniform float uDensity;
uniform vec3 uHaze;
uniform vec3 uSun;
uniform float uPlain;
vec3 hazeToward(vec3 dir, float n) {
  float toward = dot(dir, uSun);
  // Dos au soleil, l'air est plus froid ; face à lui, la poussière s'allume.
  vec3 air0 = uHaze * (0.82 + 0.36 * n) * mix(vec3(0.74, 0.84, 1.0), vec3(1.0), clamp(smoothstep(-0.9, 0.5, toward) + uStorm, 0.0, 1.0));
  // En pleine tempête, la lumière tombe d'en haut par trouées, et des rideaux plus sombres passent au ras du sol.
  if (uStorm > 0.02) {
    float curtain = textureLod(uDetail, vec2(atan(dir.x, dir.z) * 0.795775 - uTime * 0.05, dir.y * 0.55 + uTime * 0.012), 0.0).r * 0.6 + textureLod(uDetail, vec2(atan(dir.x, dir.z) * 2.069014 - uTime * 0.13, dir.y * 1.3), 1.0).r * 0.4;
    air0 = mix(air0, air0 * mix(vec3(0.5, 0.42, 0.35), vec3(1.42, 1.38, 1.3), clamp(smoothstep(0.3, 0.72, curtain) * 0.6 + dir.y * 0.9 + 0.06, 0.0, 1.0)), uStorm);
  }
  toward = max(toward, 0.0);
  return air0 + vec3(0.62, 0.4, 0.21) * (0.35 * toward * toward * toward + 0.5 * pow(toward, 14.0)) * (1.0 - 0.75 * uStorm);
}
vec3 throughDust(vec3 color, vec3 eye, vec3 ray) {
  float far = length(ray);
  vec3 dir = ray / far;
  float k = 0.02;
  float a = exp(-k * max(eye.y, -14.0));
  float b = exp(-k * max(eye.y + ray.y, -14.0));
  float mean = abs(ray.y) < 0.5 ? a : (a - b) / (k * ray.y);
  float n = 0.0;
  if (uPlain > 0.5) n = texture2D(uDetail, (eye + ray * 0.6).xz * 0.0017 - uTime * vec2(0.0074, 0.0044)).r * 3.0;
  else for (int i = 1; i <= 3; i++) {
    vec3 q = eye + ray * (float(i) / 3.4);
    n += texture2D(uDetail, q.xz * 0.0017 - uTime * vec2(0.0074, 0.0044) + q.y * 0.0012).r;
  }
  n /= 3.0;
  float bank = mix(0.5, 2.1, smoothstep(0.34, 0.68, n));
  return mix(color, hazeToward(dir, n), 1.0 - exp(-far * uDensity * mean * bank));
}
`;

/** Remplace le brouillard de three.js par la poussière du désert. */
export function weathered<T extends THREE.Material>(material: T, key: string): T {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, air);
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDustView;').replace('#include <fog_vertex>', 'vDustView = mvPosition.xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform vec3 diffuse;', `uniform vec3 diffuse;\nvarying vec3 vDustView;\n${DUST}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = throughDust(gl_FragColor.rgb, cameraPosition, (vec4(vDustView, 0.0) * viewMatrix).xyz);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/**
 * Une carte projetée des trois côtés. Une tôle n'en regarde presque toujours qu'un seul : les deux autres ne pèsent rien et ne sont pas lus.
 * Le pas d'un pixel est mesuré avant les branches : dedans, la carte graphique ne saurait plus à quelle distance on lit.
 */
export const FACES = /* glsl */ `
#ifndef FACES
#define FACES
vec4 faces(sampler2D map, vec3 p, vec3 w) {
  if (uPlain > 0.5) return texture2D(map, w.y > 0.5 ? p.xz : w.x > w.z ? p.zy : p.xy);
  vec3 a = dFdx(p), b = dFdy(p);
  w = max(w - 0.03, 0.0);
  w /= w.x + w.y + w.z;
  vec4 seen = vec4(0.0);
  if (w.x > 0.0) seen += textureGrad(map, p.zy, a.zy, b.zy) * w.x;
  if (w.y > 0.0) seen += textureGrad(map, p.xz, a.xz, b.xz) * w.y;
  if (w.z > 0.0) seen += textureGrad(map, p.xy, a.xy, b.xy) * w.z;
  return seen;
}
#endif
`;
export const COMMON = /* glsl */ `
varying vec3 vLp;
varying vec3 vLn;
${FACES}
#define triplanar(p, w) faces(uDetail, p, w)
vec3 bumped(vec3 pos, vec3 n, float h, float amount) {
  vec3 sx = dFdx(pos);
  vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - amount * g);
}
`;

/**
 * La matière de tout ce qui est construit, calculée dans le shader sans dépliage UV.
 * Tout se mesure en mètres réels, pour que le grain ait la même taille sur un petit engin et sur un géant.
 * aSurf = (finition + 8 × côté du haut, usure, lumière ambiante, tôlerie), aEdge = position sur la face puis taille de la face.
 * Chaque marque a sa cause : la peinture saute aux arêtes, la rouille coule des rivets et des joints, le sable se pose sur le dessus
 * et remonte du sol, la suie et la graisse restent dans les creux.
 */
const gritShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.uniforms.uWear = wear;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aSurf; attribute vec4 aEdge;\n#ifdef HERD\nattribute float aShift;\n#endif\nvarying vec4 vSurf; varying vec4 vEdge; varying vec3 vLp; varying vec3 vLn; varying float vHigh;')
    .replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      float real = length(modelMatrix[0].xyz);
      vec3 shift = vec3(0.0);
      vec4 stands = vec4(position, 1.0);
      float floorAt = -1e3;
      #ifdef USE_BATCHING
        real = length(batchingMatrix[0].xyz);
        stands = batchingMatrix * stands;
        #ifdef LOOMED
          floorAt = sandLevel;
        #endif
      #endif
      #ifdef USE_INSTANCING
        #ifndef USE_BATCHING
          real *= length(instanceMatrix[0].xyz);
        #endif
        stands = instanceMatrix * stands;
        #ifdef HERD
          shift = aShift * vec3(0.71, 1.37, 0.43);
        #else
          shift = float(gl_InstanceID % 23) * vec3(0.71, 1.37, 0.43);
        #endif
      #endif
      vHigh = (modelMatrix * stands).y - floorAt;
      vSurf = aSurf; vEdge = aEdge * real; vLp = position * real + shift; vLn = normal;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      'uniform vec3 diffuse;',
      /* glsl */ `uniform vec3 diffuse;\n${COMMON}\nvarying vec4 vSurf; varying vec4 vEdge; varying float vHigh;
      uniform sampler2D uWear;
      float hash21(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
      /** Une coulure par colonne, ou pas : elle naît en haut (away = 0), s'amincit et se perd. */
      float weep(float along, float away, float pitch, float reach, float seed) {
        float id = floor(along / pitch);
        float luck = hash21(vec2(id + 3.0, seed * 91.0));
        float x = (fract(along / pitch) - 0.5) * pitch;
        float t = away / (reach * (0.15 + luck * luck));
        float wide = pitch * (0.1 + 0.16 * fract(luck * 17.0)) * (1.0 - 0.45 * min(t, 1.0));
        return step(0.42, luck) * exp(-t * 1.7) * (1.0 - smoothstep(wide * 0.3, wide, abs(x))) * step(0.0, away);
      }`,
    )
    .replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
      int code = int(vSurf.x + 0.5);
      int finish = code & 7;
      int lay = code >> 3;
      bool isMetal = finish > 0;
      bool turning = lay == 5;
      float decay = vSurf.y;
      float hollow = 1.0 - vSurf.z;
      vec3 up3 = normalize(vLn);
      vec3 gw = pow(abs(up3), vec3(6.0));
      gw /= gw.x + gw.y + gw.z;
      // Trois échelles : grandes taches, dizaine de centimètres, grain du métal. Et l'usure.
      vec4 broad = triplanar(vLp * 0.047, gw);
      vec4 mid = triplanar(vLp * 0.31 + 0.37, gw);
      vec4 fine = triplanar(vLp * 1.55 + 0.11, gw);
      vec4 worn = faces(uWear, vLp * 0.34 + 0.19, gw);
      float wall = turning ? 0.0 : 1.0 - gw.y;
      float run = 0.0;
      vec3 ax = dFdx(vLp);
      vec3 ay = dFdy(vLp);
      if (!turning && wall > 0.02) {
        // Un mur ne regarde que d'un côté ; sur un coin arrondi, les deux se fondent.
        float side = clamp((gw.x / max(gw.x + gw.z, 1e-4) - 0.04) / 0.92, 0.0, 1.0);
        if (uPlain > 0.5) side = step(0.5, side);
        const vec2 FALL = vec2(0.5, 0.15);
        if (side > 0.0) run += textureGrad(uWear, vLp.zy * FALL, ax.zy * FALL, ay.zy * FALL).g * side;
        if (side < 1.0) run += textureGrad(uWear, vLp.xy * FALL + vec2(0.4, 0.0), ax.xy * FALL, ay.xy * FALL).g * (1.0 - side);
        run *= wall * wall;
      }
      /** Taille d'un pixel sur la tôle, en mètres. */
      float grainPx = max(length(ax), length(ay));

      // --- Tôlerie : bords, joints et rivets
      vec2 q = vEdge.xy;
      vec2 span = vEdge.zw;
      vec2 qx = dFdx(q);
      vec2 qy = dFdy(q);
      vec2 px = abs(qx) + abs(qy);
      float blur = max(max(px.x, px.y), 1e-5);
      float small = min(span.x < 0.0 ? 1e3 : span.x, span.y);
      vec2 ends = vec2(span.x < 0.0 ? 1e3 : min(q.x, span.x - q.x), min(q.y, span.y - q.y));
      float edge = min(ends.x, ends.y);
      /** Pente ajoutée à la face, dans son propre plan : chanfreins, têtes de rivet, tôles qui gondolent. */
      vec2 lean = vec2(0.0);
      // Personne ne coupe une tôle à vif : l'arête est cassée, et c'est elle qui prend la lumière.
      float cham = max(clamp(small * 0.05, 0.003, 0.022), blur);
      vec2 bend = clamp(1.0 - ends / cham, 0.0, 1.0) * 0.85 * (1.0 - smoothstep(0.12, 0.34, cham / small));
      lean += vec2(q.x * 2.0 < span.x ? -bend.x : bend.x, q.y * 2.0 < span.y ? -bend.y : bend.y);
      float stud = 0.0;
      float ring = 0.0;
      float seam = 0.0;
      float lap = 0.0;
      float studSize = 0.0;
      float pitch = 0.0;
      float luck = hash21(vec2(floor(decay * 4000.0), 7.0));
      vec2 sheet = q;
      vec2 cell = vec2(span.x < 0.0 ? 1e4 : span.x, span.y);
      if (vSurf.w != 0.0 && blur < 1.0) {
        float s = abs(vSurf.w);
        if (vSurf.w > 0.0) {
          cell = vec2(s * 4.1, s);
          float row = floor(q.y / cell.y);
          float x = q.x + cell.x * (0.37 * row + 0.21 * mod(row, 3.0));
          vec2 id = vec2(floor(x / cell.x), row);
          sheet = vec2(x, q.y) - id * cell;
          luck = hash21(id + floor(decay * 40.0));
        }
        vec2 half2 = cell * 0.5;
        pitch = vSurf.w > 0.0 ? clamp(s * 0.1, 0.055, 0.42) : s * 0.75;
        studSize = pitch * 0.23;
        float inset = pitch * 0.62;
        float fade = 1.0 - smoothstep(0.22, 0.6, blur / pitch);
        // La tête la plus proche : sur la rangée du bord couché, ou sur celle du bord debout.
        vec2 a = vec2((fract(sheet.x / pitch) - 0.5) * pitch, sheet.y < half2.y ? sheet.y - inset : sheet.y - cell.y + inset);
        vec2 b = vec2(sheet.x < half2.x ? sheet.x - inset : sheet.x - cell.x + inset, (fract(sheet.y / pitch) - 0.5) * pitch);
        vec2 o = dot(a, a) < dot(b, b) || span.x < 0.0 && vSurf.w < 0.0 ? a : b;
        float far = length(o) / studSize;
        float soft = max(0.14, blur / studSize * 0.8);
        stud = (1.0 - smoothstep(1.0 - soft, 1.0 + soft, far)) * fade;
        ring = (1.0 - stud) * exp(-max(far - 1.0, 0.0) * 1.3) * fade;
        lean += o / studSize * stud * 0.85;
        if (vSurf.w > 0.0) {
          vec2 away = min(sheet, cell - sheet);
          float near = 1.0 - smoothstep(0.0, 0.3, blur);
          // Le joint à clins se lit à l'horizontale ; les abouts verticaux se devinent.
          seam = max(1.0 - smoothstep(0.002, 0.007 + blur * 0.8, away.y), 0.55 - 0.55 * smoothstep(0.002, 0.006 + blur * 0.7, away.x)) * near;
          lap = exp(-(cell.y - sheet.y) / 0.05) * near;
          lean.y += (1.0 - smoothstep(0.0, 0.012 + blur, sheet.y)) * -0.7 * near;
        }
      }
      // Aucune tôle n'est posée d'aplomb, ni restée plane entre ses rivets.
      float broadside = smoothstep(0.12, 0.6, min(cell.y, cell.x));
      if (isMetal && small < 900.0) {
        lean += (vec2(fract(luck * 31.0), fract(luck * 57.0)) - 0.5) * 0.045 * broadside;
        if (vSurf.w > 0.0) lean += (sheet / cell - 0.5) * vec2(0.03, 0.09) * (fract(luck * 13.0) - 0.25) * 2.0;
      }

      // Là où ça frotte, l'arête est à nu. Pas partout : sans ça, tout est souligné comme un dessin.
      float lip = max(clamp(small * 0.12, 0.005, 0.05), blur * 0.7);
      float rub = isMetal ? 1.0 - smoothstep(0.0, lip, edge + (mid.g - 0.5) * lip * 1.6 + (fine.r - 0.5) * lip * 1.2) : 0.0;
      rub *= smoothstep(0.4, 0.62, mid.r * 0.62 + fine.g * 0.2 + broad.g * 0.2);
      float scratch = worn.b * smoothstep(0.45, 0.65, mid.r * 0.6 + broad.a * 0.4) * (1.0 - smoothstep(0.006, 0.03, grainPx));

      // --- Ce qui coule : de chaque rivet, de chaque joint, du bord du haut. Plus un voile de vieilles pluies.
      float leak = 0.0;
      if (isMetal && lay > 0 && !turning && small < 900.0) {
        vec2 low = lay == 1 ? vec2(q.y, cell.x - sheet.x) : lay == 2 ? vec2(q.y, sheet.x) : lay == 3 ? vec2(q.x, cell.y - sheet.y) : vec2(q.x, sheet.y);
        if (low.y < 9.0) {
          float gap = pitch > 0.0 ? pitch : 0.13;
          float wobble = (mid.g - 0.5) * 0.05 + (fine.r - 0.5) * 0.012;
          leak = weep(low.x + wobble, low.y - gap * 0.6, gap, 0.7, luck) * (1.0 - smoothstep(0.2, 0.7, blur / gap));
          leak = max(leak, weep(low.x + wobble * 2.0 + 0.37, low.y, 0.47, 1.6, luck + 0.3) * 0.8);
          leak *= 0.55 + 0.6 * worn.a;
        }
      }
      leak = max(leak, run * 0.55 * smoothstep(0.35, 0.7, broad.r * 0.6 + mid.r * 0.4));

      // --- La rouille : presque noire quand elle est vieille, orange là où elle travaille
      // Le vieux fer est d'un brun presque uni : les écarts francs se font en grand et en coulées, pas en mouchetis.
      float rustAge = mid.r * 0.42 + broad.g * 0.28 + fine.g * 0.14 + worn.a * 0.16;
      vec3 rust = mix(vec3(0.034, 0.0185, 0.0135), vec3(0.098, 0.047, 0.026), smoothstep(0.32, 0.68, rustAge));
      rust = mix(rust, vec3(0.175, 0.08, 0.035), smoothstep(0.6, 0.78, mid.g * 0.4 + mid.a * 0.3 + fine.r * 0.3) * 0.32);
      rust *= 1.0 - 0.45 * run;
      vec3 steel = vec3(0.4, 0.395, 0.385) * (0.72 + 0.45 * fine.g);
      float chipSoft = 0.018 + fwidth(worn.r) * 0.8;
      float cluster = 0.35 + 1.3 * smoothstep(0.34, 0.66, broad.r * 0.55 + mid.r * 0.45);
      /** Le bord d'une tôle rouille d'abord ; le milieu garde sa peinture. */
      float rim = small < 900.0 ? exp(-min(edge, vSurf.w > 0.0 ? min(min(sheet.x, cell.x - sheet.x), min(sheet.y, cell.y - sheet.y)) : 1e3) / clamp(small * 0.09, 0.02, 0.16)) : 0.2;
      vec3 base = diffuseColor.rgb;
      vec3 coat;
      float gritRough;
      float gritMetal;
      // Bosses de la tôle, de l'ordre du centimètre sur un mètre.
      float gritHeight = isMetal ? mid.r * 0.016 * broadside : 0.0;
      float bright = clamp(rub + scratch * 0.6, 0.0, 1.0);
      if (finish == 1) {
        // Vieille peinture : passée au soleil, farinée ; elle saute par écailles et le fer dessous rouille.
        float cover = (decay * decay * decay * (0.62 + 0.3 * smoothstep(0.7, 1.0, decay)) + 0.008) * cluster + rim * 0.3 * decay * decay;
        cover += rub * (0.18 + 0.55 * decay) + (ring * 0.5 + lap) * 0.22 * decay + seam * 0.3 + hollow * 0.1 * decay + leak * 0.12;
        cover = min(cover, 0.97);
        float flaked = smoothstep(1.0 - cover - chipSoft, 1.0 - cover + chipSoft, worn.r);
        float primer = smoothstep(0.945 - cover - chipSoft, 0.945 - cover + chipSoft, worn.r);
        float shade = dot(base, vec3(0.3, 0.59, 0.11));
        float chalk = clamp(0.1 + 0.22 * broad.a + 0.2 * max(up3.y, 0.0), 0.0, 0.5);
        // Un rouge qui passe tourne au brun de brique, pas au rose : le blanc n'y est pour rien, c'est de l'oxyde.
        float ruddy = smoothstep(0.03, 0.16, base.r - max(base.g, base.b)) * step(base.b, base.g * 1.3);
        base = mix(base, base * vec3(0.8, 0.86, 0.66), ruddy);
        coat = mix(base, mix(vec3(shade * 1.25 + 0.018), vec3(1.5, 0.86, 0.56) * (shade + 0.012), ruddy), chalk);
        // Une tôle sur dix a été changée : elle est restée à l'apprêt, ou vient d'ailleurs.
        if (vSurf.w > 0.0) coat = mix(coat * (0.8 + 0.4 * fract(luck * 7.0)), luck > 0.95 ? vec3(0.13, 0.05, 0.032) : vec3(0.12, 0.118, 0.105), step(0.9, luck) * 0.85);
        else coat *= 0.9 + 0.2 * luck;
        coat *= (0.84 + 0.32 * mid.r) * (0.9 + 0.2 * fine.g);
        coat = mix(coat, luck > 0.5 ? vec3(0.13, 0.05, 0.03) : vec3(0.15, 0.142, 0.125), (primer - flaked) * 0.7);
        float rusted = smoothstep(0.15, 0.6, decay * 0.75 + (worn.a - 0.5) * 0.35 + mid.g * 0.25 - rub * 0.6);
        coat = mix(coat, mix(steel * 0.42, rust, rusted), flaked);
        gritRough = mix(0.5 + 0.3 * mid.g + 0.12 * chalk, mix(0.5, 0.94, rusted), flaked);
        gritMetal = flaked * 0.7 * (1.0 - rusted);
        float shine = clamp(rub * flaked + scratch * 0.4, 0.0, 1.0) * (1.0 - rusted * 0.75);
        coat = mix(coat, steel, shine * 0.8);
        gritRough = mix(gritRough, 0.34, shine * 0.8);
        gritMetal = mix(gritMetal, 0.95, shine * 0.8);
        gritHeight += -0.0022 * primer - 0.002 * flaked + flaked * rusted * worn.a * 0.004;
      } else if (finish == 2) {
        // Fonte : grenue, d'un brun de vieille graisse, piquée ; polie là où ça frotte.
        float cover = min((decay * decay * decay * 0.75 + 0.02) * cluster + rim * 0.2 * decay + ring * 0.2 + hollow * 0.12 + leak * 0.25, 0.95);
        float bloom = smoothstep(1.0 - cover - 0.16, 1.0 - cover + 0.16, worn.r * 0.55 + worn.a * 0.2 + fine.r * 0.25 + 0.06);
        coat = base * (0.84 + 0.32 * fine.g) * (0.66 + 0.68 * mid.r);
        coat = mix(coat, coat * vec3(1.05, 0.9, 0.76) + vec3(0.006, 0.0035, 0.002), smoothstep(0.3, 0.75, mid.a * 0.5 + broad.g * 0.5));
        coat = mix(coat, rust, bloom * 0.85);
        // Graisse au creux des assemblages : noire et luisante.
        float grease = smoothstep(0.42, 0.8, hollow * 0.8 + mid.r * 0.4 + mid.g * 0.15) * (1.0 - bloom);
        coat = mix(coat, vec3(0.012, 0.011, 0.01), grease * 0.7);
        gritRough = mix(0.48 + 0.24 * fine.g, 0.93, bloom) - 0.24 * grease;
        gritMetal = 0.55 * (1.0 - bloom);
        coat = mix(coat, steel * 0.95, bright * 0.8);
        gritRough = mix(gritRough, 0.33, bright * 0.8);
        gritMetal = mix(gritMetal, 0.96, bright * 0.8);
        gritHeight += fine.g * 0.004 + fine.a * 0.002 + worn.a * 0.002;
      } else if (finish == 3) {
        // Galvanisé : fleurs de zinc, sels blancs qui coulent, rouille aux coupes et aux trous.
        float flower = floor(fract(fine.r * 2.6 + mid.a * 3.1) * 5.0) / 5.0;
        coat = base * (0.6 + 0.16 * flower + 0.32 * mid.r) * (0.8 + 0.3 * luck);
        coat = mix(coat, vec3(0.36, 0.355, 0.33), smoothstep(0.35, 0.9, run + mid.r * 0.3) * 0.3);
        float cover = min((decay * decay * decay * 0.75) * cluster + rub * 0.4 * decay + ring * 0.3 + seam * 0.3 + leak * 0.25, 0.95);
        float bloom = smoothstep(1.0 - cover - 0.07, 1.0 - cover + 0.07, worn.r * 0.8 + worn.a * 0.1 + 0.05);
        coat = mix(coat, rust * 1.15, bloom);
        gritRough = mix(0.4 + 0.2 * flower + 0.16 * mid.g, 0.94, bloom);
        gritMetal = mix(0.72, 0.03, bloom);
        gritHeight += fine.r * 0.001 + bloom * worn.a * 0.002;
      } else if (finish == 4) {
        // Laiton : brun de graisse et de main, vert-de-gris dans les creux, or sur les arêtes seulement.
        float tarnish = smoothstep(0.02, 0.55, mid.r * 0.5 + hollow * 0.6 + fine.r * 0.2 + broad.r * 0.14);
        tarnish *= 1.0 - bright * 0.85;
        coat = mix(base * vec3(0.95, 0.98, 1.1), base * vec3(0.32, 0.3, 0.32), tarnish);
        float verdigris = smoothstep(0.55, 0.78, mid.a * 0.34 + hollow * 0.5 + leak * 0.4 + ring * 0.14 + run * 0.2);
        coat = mix(coat, vec3(0.085, 0.15, 0.115), verdigris * 0.6);
        gritRough = mix(0.24 + 0.34 * tarnish, 0.88, verdigris * 0.7) + 0.16 * (fine.g - 0.4);
        gritMetal = mix(1.0 - 0.3 * tarnish, 0.25, verdigris * 0.8);
        gritHeight += fine.g * 0.0012;
      } else if (finish == 5) {
        // Acier brûlé : paille, violet, bleu, puis la suie.
        float heat = (span.y < 500.0 ? clamp(q.y / max(span.y, 0.01), 0.0, 1.0) : 0.7) * 0.72 + mid.r * 0.42 - 0.08;
        vec3 hue = mix(vec3(0.15, 0.13, 0.12), vec3(0.26, 0.155, 0.065), smoothstep(0.1, 0.34, heat));
        hue = mix(hue, vec3(0.13, 0.065, 0.075), smoothstep(0.34, 0.5, heat));
        hue = mix(hue, vec3(0.075, 0.085, 0.125), smoothstep(0.5, 0.68, heat));
        hue = mix(hue, vec3(0.04, 0.038, 0.038), smoothstep(0.72, 0.96, heat));
        coat = mix(base, hue, 0.75) * (0.8 + 0.4 * fine.g);
        float cover = min((decay * decay * 0.8) * cluster + ring * 0.25 + seam * 0.3 + leak * 0.35 + rub * 0.2, 0.95);
        float bloom = smoothstep(1.0 - cover - 0.12, 1.0 - cover + 0.12, worn.r * 0.65 + fine.r * 0.35 + 0.04);
        coat = mix(coat, rust, bloom * 0.85);
        gritRough = mix(0.4 + 0.26 * mid.g, 0.93, bloom);
        gritMetal = 0.8 * (1.0 - bloom);
        gritHeight += fine.g * 0.0015 + bloom * worn.a * 0.002;
      } else if (finish == 6) {
        // Acier nu : poli où ça glisse, sinon gris, gras et taché.
        coat = base * (0.72 + 0.4 * fine.g) * (0.8 + 0.4 * mid.r);
        float cover = min(decay * decay * 1.5 * cluster + ring * 0.2 + hollow * 0.25 * decay + leak * 0.2, 0.95);
        float stain = smoothstep(1.0 - cover - 0.14, 1.0 - cover + 0.14, worn.r * 0.6 + fine.r * 0.4 + 0.03);
        coat = mix(coat, rust * 1.15, stain * smoothstep(0.1, 0.5, decay) * 0.85);
        float oil = smoothstep(0.4, 0.75, mid.a * 0.5 + hollow * 0.7) * (1.0 - stain);
        coat *= 1.0 - 0.6 * oil;
        gritRough = clamp(mix(0.14, 0.5, decay) + 0.22 * (mid.r - 0.4) + stain * 0.35 - oil * 0.12, 0.1, 0.95);
        gritMetal = 1.0 - stain * smoothstep(0.1, 0.5, decay) * 0.8;
        coat = mix(coat, steel * 1.1, rub * 0.6);
        gritHeight += fine.g * 0.0008;
      } else {
        // Caoutchouc, toile, bois : mat, passé, craquelé.
        coat = base * (0.7 + 0.5 * fine.g) * (0.85 + 0.3 * mid.r);
        coat = mix(coat, vec3(dot(coat, vec3(0.33))) * 1.2 + 0.008, 0.25);
        gritRough = 0.86 + 0.1 * fine.g;
        gritMetal = 0.0;
        gritHeight = fine.g * 0.003 + fine.a * 0.002;
      }

      // --- Ce qui se dépose
      if (isMetal) {
        // La rouille coule plus sombre qu'elle ne naît.
        float ooze = smoothstep(0.05, 0.42, leak) * (0.35 + 0.6 * decay) * (finish == 4 || finish == 6 ? 0.35 : 0.85);
        coat = mix(coat, mix(vec3(0.05, 0.022, 0.012), vec3(0.14, 0.06, 0.025), worn.a), ooze);
        gritMetal *= 1.0 - ooze;
        gritRough = mix(gritRough, 0.85, ooze);
        coat *= (1.0 - 0.65 * seam) * (1.0 - 0.3 * lap) * (1.0 - 0.5 * ring);
        coat = mix(coat, coat * 1.2 + 0.003, stud * 0.5);
        gritHeight -= seam * 0.004;
      }
      float soot = smoothstep(0.5, 0.95, run * 0.35 + broad.a * 0.3 + hollow * 0.72 + 0.1 * mid.g);
      coat = mix(coat, coat * 0.3 + vec3(0.004), soot * 0.7);
      gritRough = mix(gritRough, 0.76, soot * 0.6);
      gritMetal *= 1.0 - 0.6 * soot;
      // Le sable : posé en couche mince sur le dessus, chassé des arêtes, ramassé dans les creux ; et tout ce que les roues projettent.
      float lie = turning ? 0.0 : smoothstep(0.35, 0.95, up3.y);
      float patch2 = mid.r * 0.24 + mid.g * 0.24 + fine.g * 0.2 + worn.a * 0.12 + broad.g * 0.2;
      float settled = lie * clamp(0.36 + (patch2 - 0.5) * 2.0 + hollow * 0.6 - bright * 0.35 - stud * 0.25 + (ring + lap) * 0.15, 0.04, 0.88);
      float thrown = exp(-max(vHigh, 0.0) * 0.9);
      float film = (0.045 + 0.22 * thrown + 0.17 * hollow + (turning ? 0.03 : 0.0)) * (0.3 + 1.4 * smoothstep(0.3, 0.7, mid.r * 0.45 + mid.g * 0.2 + fine.g * 0.2 + broad.g * 0.15)) * (1.0 - bright * 0.85);
      float sandy = 1.0 - (1.0 - settled) * (1.0 - clamp(film, 0.0, 0.8));
      // Un pneu garde le sable entre ses crampons ; dessus, il se nettoie en roulant.
      if (!isMetal && turning) sandy = clamp(0.06 + 0.85 * smoothstep(0.34, 0.8, hollow) * (0.3 + 1.1 * mid.r) + 0.5 * (mid.g - 0.5) + 0.3 * (fine.g - 0.5), 0.03, 0.7);
      if (!isMetal && !turning) sandy = clamp(sandy * 1.15 + 0.05, 0.0, 0.85);
      coat = mix(coat, vec3(0.33, 0.238, 0.152) * (0.7 + 0.5 * fine.g), sandy);
      gritHeight = mix(gritHeight, gritHeight * 0.6 + fine.g * 0.003, settled);
      gritRough = mix(gritRough, 0.96, sandy);
      gritMetal *= 1.0 - sandy;
      diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gritRough, 0.1, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(gritMetal, 0.0, 1.0);')
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      // Relief en mètres ; il s'efface quand un pixel devient plus gros que lui.
      normal = bumped(-vViewPosition, normal, gritHeight, 1.0 - smoothstep(0.03, 0.4, grainPx));
      // Le plan de la face, retrouvé par ses propres coordonnées : pas besoin de tangentes dans la géométrie.
      float turnedQ = qx.x * qy.y - qx.y * qy.x;
      if (abs(turnedQ) > 1e-12 && dot(lean, lean) > 1e-7) {
        vec3 vx = dFdx(-vViewPosition);
        vec3 vy = dFdy(-vViewPosition);
        vec3 along = (vx * qy.y - vy * qx.y) / turnedQ;
        vec3 across = (vy * qx.x - vx * qy.x) / turnedQ;
        normal = normalize(normal + along * inversesqrt(max(dot(along, along), 1e-9)) * lean.x + across * inversesqrt(max(dot(across, across), 1e-9)) * lean.y);
      }`)
    .replace(
      '#include <aomap_fragment>',
      '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vSurf.z * vSurf.z;\nreflectedLight.indirectSpecular *= vSurf.z * vSurf.z;\nreflectedLight.directDiffuse *= mix(0.5, 1.0, vSurf.z);\nreflectedLight.directSpecular *= mix(0.35, 1.0, vSurf.z);',
    );
};
function createGrit(planes?: THREE.Plane[]) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, clippingPlanes: planes ?? null, side: planes ? THREE.DoubleSide : THREE.FrontSide });
  material.onBeforeCompile = gritShader;
  return weathered(material, 'grit');
}
export const grit = createGrit();
/** Même matière, coupée net par un plan : c'est ce qui passe au broyeur. */
export const shredded = (plane: THREE.Plane) => createGrit([plane]);

/** Où est chaque morceau tissé par loom.ts : une matrice par morceau, quatre cases de texture. */
export const loomSlots = new THREE.DataTexture(new Float32Array(4096 * 4 * 4), 4096, 4, THREE.RGBAFormat, THREE.FloatType);
loomSlots.needsUpdate = true;
/** La même matière, sur des morceaux fondus en un seul dessin : chaque sommet va chercher la matrice du sien. */
function loomed<T extends THREE.Material>(material: T, key: string): T {
  const before = material.onBeforeCompile;
  material.defines = { ...material.defines, USE_BATCHING: '', LOOMED: '' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uSlots = { value: loomSlots };
    shader.vertexShader = shader.vertexShader
      .replace('#include <batching_pars_vertex>', 'uniform highp sampler2D uSlots; attribute float aPart;')
      .replace('#include <batching_vertex>', /* glsl */ `
      int slot = int(aPart + 0.5);
      ivec2 cell = ivec2((slot % 1024) * 4, slot / 1024);
      mat4 batchingMatrix = mat4(texelFetch(uSlots, cell, 0), texelFetch(uSlots, cell + ivec2(1, 0), 0), texelFetch(uSlots, cell + ivec2(2, 0), 0), texelFetch(uSlots, cell + ivec2(3, 0), 0));
      // La quatrième ligne ne sert à rien dans une matrice : loom.ts y range la hauteur du sable.
      float sandLevel = batchingMatrix[0][3];
      batchingMatrix[0][3] = 0.0;`)
      .replace('#include <defaultnormal_vertex>', /* glsl */ `
      mat3 bm = mat3(batchingMatrix);
      vec3 transformedNormal = normalMatrix * (mat3(cross(bm[1], bm[2]), cross(bm[2], bm[0]), cross(bm[0], bm[1])) * objectNormal);`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}
export const gritLoom = loomed(createGrit(), 'grit-loom');
/** Une machine coulée d'un bloc dans la fonte sombre : ce qu'on voit d'elle dans les cartes, derrière la pièce proposée. */
function createCast() {
  const material = new THREE.MeshStandardMaterial({ color: '#251d17', roughness: 0.55, metalness: 0.55 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSurf;\nvarying float vHollow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHollow = aSurf.z;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHollow;').replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.25, 1.0, vHollow);\n#include <opaque_fragment>');
  };
  return material;
}
export const castLoom = loomed(createCast(), 'cast-loom');
export const loomDepth = loomed(new THREE.MeshBasicMaterial({ colorWrite: false }), 'depth-loom');
loomDepth.allowOverride = false;
export const loomShadow = loomed(new THREE.MeshDepthMaterial(), 'shadow-loom');

/** Pour les objets semés dans le désert (herd.ts) : chacun garde son grain, quel que soit son rang dans le dessin. */
export const gritHerd = createGrit();
gritHerd.defines = { ...gritHerd.defines, HERD: '' };
gritHerd.customProgramCacheKey = () => 'grit-herd';

/** Tout ce qui émet de la lumière ; les couleurs dépassent 1 pour baver à l'écran. */
const createGlow = () => weathered(new THREE.MeshBasicMaterial({ vertexColors: true }), 'glow');
export const glow = createGlow();
export const glowLoom = loomed(createGlow(), 'glow-loom');

/** Carte du métal encore dans le sable, tenue à jour par le jeu ; `uOreSpan` : côté couvert, en mètres. */
export const oreMap = { uOre: { value: null as THREE.Texture | null }, uOreSpan: { value: 1 } };

// --- Pochoirs et bandes de danger ------------------------------------------------
export const DECALS = ['stripes', '07', 'arrow', 'NE PAS', 'cross', '13', 'FERRAILLE', 'warning', 'dents', 'FAIM', 'crâne', 'ON AVALE TOUT'] as const;
/** Peints à la bombe, en gros : à placer avec parcimonie. */
export const TAGS: Decal[] = ['FAIM', 'crâne', 'ON AVALE TOUT'];
export type Decal = (typeof DECALS)[number];

function createDecals() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const c = canvas.getContext('2d')!;
  const rng = seeded(77);
  DECALS.forEach((kind, i) => {
    c.save();
    c.translate((i % 4) * 256, Math.floor(i / 4) * 256);
    c.beginPath();
    c.rect(4, 4, 248, 248);
    c.clip();
    c.fillStyle = c.strokeStyle = ['#b3a88f', '#a3822a', '#8f3524'][i % 3];
    if (kind === 'stripes') {
      c.fillStyle = '#9c7d2c';
      c.fillRect(0, 60, 256, 136);
      c.fillStyle = '#141312';
      for (let k = -2; k < 8; k++) {
        c.beginPath();
        c.moveTo(k * 48, 196);
        c.lineTo(k * 48 + 24, 196);
        c.lineTo(k * 48 + 92, 60);
        c.lineTo(k * 48 + 68, 60);
        c.fill();
      }
    } else if (kind === 'dents') {
      c.fillStyle = '#8f1f14';
      c.fillRect(0, 40, 256, 176);
      c.fillStyle = '#b5a98f';
      for (let k = 0; k < 5; k++) {
        c.beginPath();
        c.moveTo(k * 52, 40);
        c.lineTo(k * 52 + 48, 40);
        c.lineTo(k * 52 + 22 + rng() * 8, 122);
        c.moveTo(k * 52 + 4, 216);
        c.lineTo(k * 52 + 52, 216);
        c.lineTo(k * 52 + 24 + rng() * 8, 136);
        c.fill();
      }
    } else if (kind === 'crâne') {
      c.fillStyle = '#b3a88f';
      c.beginPath();
      c.ellipse(128, 104, 84, 78, 0, 0, 7);
      c.fill();
      c.fillRect(84, 160, 88, 54);
      c.globalCompositeOperation = 'destination-out';
      for (const [x, y, w, h] of [[94, 112, 24, 28], [164, 106, 27, 23]]) {
        c.beginPath();
        c.ellipse(x, y, w, h, 0.2, 0, 7);
        c.fill();
      }
      for (let k = 0; k < 4; k++) c.fillRect(98 + k * 18, 176, 6, 40);
      c.globalCompositeOperation = 'source-over';
    } else if (kind === 'FAIM' || kind === 'ON AVALE TOUT') {
      // À la bombe, avec les coulures.
      c.fillStyle = c.strokeStyle = kind === 'FAIM' ? '#b9b09b' : '#9c3a25';
      const lines = kind === 'FAIM' ? ['FAIM'] : ['ON', 'AVALE', 'TOUT'];
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const size = lines.length > 1 ? 84 : 112;
      lines.forEach((line, k) => {
        c.save();
        c.translate(128, lines.length > 1 ? 48 + k * 76 : 116);
        c.rotate((rng() - 0.5) * 0.16);
        c.font = `700 ${size}px "Ink Free", "Segoe Print", "Comic Sans MS", cursive`;
        c.lineWidth = 9;
        c.strokeText(line, 0, 0, 236);
        c.fillText(line, 0, 0, 236);
        c.restore();
      });
      for (let k = 0; k < 9; k++) c.fillRect(30 + rng() * 196, 90 + rng() * 60, 3, 26 + rng() * 64);
    } else if (kind === 'arrow') {
      c.fillRect(112, 90, 32, 130);
      c.beginPath();
      c.moveTo(128, 24);
      c.lineTo(196, 104);
      c.lineTo(60, 104);
      c.fill();
    } else if (kind === 'cross') {
      c.lineWidth = 30;
      c.beginPath();
      c.moveTo(50, 50);
      c.lineTo(206, 206);
      c.moveTo(206, 50);
      c.lineTo(50, 206);
      c.stroke();
    } else if (kind === 'warning') {
      c.lineWidth = 16;
      c.beginPath();
      c.moveTo(128, 34);
      c.lineTo(226, 208);
      c.lineTo(30, 208);
      c.closePath();
      c.stroke();
      c.fillRect(118, 92, 20, 62);
      c.fillRect(118, 168, 20, 20);
    } else {
      let size = 170;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      do c.font = `900 ${size}px Impact, "Arial Narrow", sans-serif`;
      while (c.measureText(kind).width > 230 && --size > 20);
      c.fillText(kind, 128, 132);
    }
    // Peinture écaillée : des éclats anguleux, serrés par endroits, puis ce que le sable a poncé en longues traînées.
    c.globalCompositeOperation = 'destination-out';
    const nests = Array.from({ length: 7 }, () => [rng() * 256, rng() * 256, 16 + rng() * 34]);
    for (let k = 0; k < 420; k++) {
      const [nx, ny, wide] = nests[k % 7];
      const loose = k % 3 === 0;
      const [x, y] = loose ? [rng() * 256, rng() * 256] : [nx + (rng() + rng() - 1) * wide * 1.6, ny + (rng() + rng() - 1) * wide];
      const r = 1 + rng() ** 3 * (loose ? 6 : 13);
      c.globalAlpha = 0.65 + rng() * 0.35;
      c.beginPath();
      for (let q = 0; q < 6; q++) c.lineTo(x + Math.cos(q * 1.05) * r * (0.45 + rng() * 0.9), y + Math.sin(q * 1.05) * r * (0.35 + rng() * 0.7));
      c.fill();
    }
    for (let k = 0; k < 130; k++) {
      c.globalAlpha = 0.12 + rng() * 0.4;
      c.fillRect(rng() * 256, rng() * 256, 0.6 + rng() * 1.4, 10 + rng() ** 2 * 90);
    }
    // Elle a pâli par grandes plages, sans jamais partir partout pareil.
    for (let k = 0; k < 9; k++) {
      const [x, y, r] = [rng() * 256, rng() * 256, 30 + rng() * 60];
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalAlpha = 1;
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.restore();
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return () => weathered(new THREE.MeshStandardMaterial({ map, transparent: true, opacity: 0.82, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 'decal');
}
const stencil = createDecals();
export const decals = stencil();
export const decalsLoom = loomed(stencil(), 'decal-loom');
