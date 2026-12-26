import * as THREE from 'three';
import { seeded } from './random';

/** Calque des objets transparents ou sans relief, ignorés par la pré-passe de profondeur. */
export const OVERLAY = 1;
/** Calque de ce qui ne se dessine que dans la pré-passe de profondeur. */
export const PRE = 2;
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

/** L'air du désert, partagé par toutes les matières. */
export const WIND = new THREE.Vector2(0.86, 0.51);
export const air = {
  uDetail: { value: detail as THREE.Texture },
  uTime: { value: 0 },
  /** 0 : ciel dégagé, 1 : on n'y voit plus rien. */
  uStorm: { value: 1 },
  uDensity: { value: 0.012 },
  uHaze: { value: new THREE.Color('#8a5f3a') },
  uSun: { value: new THREE.Vector3(0.1, 0.38, 0.86).normalize() },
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

export const COMMON = /* glsl */ `
varying vec3 vLp;
varying vec3 vLn;
vec4 triplanar(vec3 p, vec3 w) {
  // Une seule face, la plus visible : trois fois moins de lectures.
  vec4 seen = vec4(0.0);
  if (uPlain > 0.5) seen = texture2D(uDetail, w.y > 0.5 ? p.xz : w.x > w.z ? p.zy : p.xy);
  else seen = texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z;
  return seen;
}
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
 * aSurf = (finition, usure, lumière ambiante, tôlerie), aEdge = position sur la face puis taille de la face.
 */
const gritShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aSurf; attribute vec4 aEdge;\n#ifdef HERD\nattribute float aShift;\n#endif\nvarying vec4 vSurf; varying vec4 vEdge; varying vec3 vLp; varying vec3 vLn;')
    .replace(
      '#include <begin_vertex>',
      /* glsl */ `#include <begin_vertex>
      float real = length(modelMatrix[0].xyz);
      vec3 shift = vec3(0.0);
      #ifdef USE_INSTANCING
        real *= length(instanceMatrix[0].xyz);
        #ifdef HERD
          shift = aShift * vec3(0.71, 1.37, 0.43);
        #else
          shift = float(gl_InstanceID % 23) * vec3(0.71, 1.37, 0.43);
        #endif
      #endif
      #ifdef USE_BATCHING
        real = length(batchingMatrix[0].xyz);
      #endif
      vSurf = aSurf; vEdge = aEdge * real; vLp = position * real + shift; vLn = normal;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      'uniform vec3 diffuse;',
      /* glsl */ `uniform vec3 diffuse;\n${COMMON}\nvarying vec4 vSurf; varying vec4 vEdge;
      float hash21(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
      /** Rangée de têtes de rivets le long d'un bord : 1 au sommet de la tête. */
      float studs(float along, float away, float pitch, float r, float soft) {
        float d = length(vec2((fract(along / pitch) - 0.5) * pitch, away));
        return 1.0 - smoothstep(r - soft, r + soft, d);
      }`,
    )
    .replace(
      '#include <color_fragment>',
      /* glsl */ `#include <color_fragment>
      int finish = int(vSurf.x + 0.5);
      bool isMetal = finish > 0;
      float decay = vSurf.y;
      float hollow = 1.0 - vSurf.z;
      vec3 up3 = normalize(vLn);
      vec3 gw = pow(abs(up3), vec3(6.0));
      gw /= gw.x + gw.y + gw.z;
      // Trois échelles : grandes taches, cloques et éclats, grain du métal.
      vec4 broad = triplanar(vLp * 0.047, gw);
      vec4 mid = triplanar(vLp * 0.31 + 0.37, gw);
      vec4 fine = triplanar(vLp * 1.55 + 0.11, gw);
      float wall = 1.0 - gw.y;
      // Coulures : très étirées vers le bas.
      vec4 run = texture2D(uDetail, vec2(vLp.z * 0.62, vLp.y * 0.021)) * gw.x + texture2D(uDetail, vec2(vLp.x * 0.62 + 0.4, vLp.y * 0.021)) * gw.z;
      float drip = smoothstep(0.42, 0.78, run.r * 0.62 + run.g * 0.38) * wall;

      // --- Tôlerie : bords, joints et rivets
      vec2 q = vEdge.xy;
      vec2 span = vEdge.zw;
      vec2 border = vec2(span.x < 0.0 ? 99.0 : min(q.x, span.x - q.x), min(q.y, span.y - q.y));
      float edge = min(border.x, border.y);
      float lip = clamp(min(abs(span.x), span.y) * 0.1, 0.01, 0.17);
      vec2 px = max(fwidth(q), vec2(1e-5));
      float blur = max(px.x, px.y);
      float stud = 0.0;
      float ring = 0.0;
      float seam = 0.0;
      float sheetTint = 0.5;
      float underSeam = 0.0;
      float studSize = 0.0;
      if (vSurf.w != 0.0 && blur < 1.0) {
        float s = abs(vSurf.w);
        vec2 cell = vec2(s * 4.1, s);
        vec2 inside = q;
        if (vSurf.w > 0.0) {
          float row = floor(q.y / cell.y);
          float x = q.x + cell.x * (0.37 * row + 0.21 * mod(row, 3.0));
          vec2 id = vec2(floor(x / cell.x), row);
          inside = vec2(x, q.y) - id * cell;
          sheetTint = hash21(id + floor(vSurf.y * 40.0));
        } else cell = span.x < 0.0 ? vec2(1e4, span.y) : span;
        vec2 away = min(inside, cell - inside);
        if (span.x < 0.0 && vSurf.w < 0.0) away.x = 99.0;
        float pitch = vSurf.w > 0.0 ? clamp(s * 0.13, 0.07, 0.6) : s;
        float r = pitch * 0.25;
        studSize = r;
        float inset = pitch * 0.62;
        float fade = 1.0 - smoothstep(0.3, 0.75, blur / pitch);
        stud = max(studs(inside.x, away.y - inset, pitch, r, max(r * 0.4, blur * 0.7)), studs(inside.y, away.x - inset, pitch, r, max(r * 0.4, blur * 0.7))) * fade;
        ring = max(studs(inside.x, away.y - inset, pitch, r * 1.55, r * 0.5 + blur), studs(inside.y, away.x - inset, pitch, r * 1.55, r * 0.5 + blur)) * fade;
        if (vSurf.w > 0.0) {
          float gap = min(away.x, away.y);
          // Le joint à clins se lit à l'horizontale ; les abouts verticaux se devinent.
          seam = max(1.0 - smoothstep(0.003, 0.009 + blur * 0.8, away.y), 0.55 - 0.55 * smoothstep(0.002, 0.007 + blur * 0.7, away.x)) * (1.0 - smoothstep(0.0, 0.3, blur));
          underSeam = exp(-(cell.y - inside.y) / (s * 0.45)) * (1.0 - smoothstep(0.1, 0.6, blur));
        }
      }
      float rub = isMetal ? 1.0 - smoothstep(0.0, lip, edge + (mid.g - 0.5) * lip * 1.5 + (fine.r - 0.45) * lip) : 0.0;
      // Une arête ne frotte pas partout : sans ça, tout est souligné comme un dessin.
      rub *= 0.12 + 0.88 * smoothstep(0.38, 0.66, mid.r * 0.6 + broad.g * 0.2 + fine.g * 0.24);
      float scratch = mid.b * smoothstep(0.5, 0.72, broad.a * 0.5 + mid.r * 0.5) * (1.0 - smoothstep(0.004, 0.03, blur));

      // --- Usure : un seul champ, lu par seuils nets, donne des écailles plutôt qu'un nuage
      float decayField = mid.r * 0.5 + fine.r * 0.26 + broad.r * 0.24;
      float hurt = decayField + (decay - 0.5) * 0.42 + rub * 0.22 + ring * 0.05 + seam * 0.16 + (sheetTint - 0.5) * 0.16 + hollow * 0.06 + drip * 0.06;
      float soft = 0.012 + fwidth(hurt) * 0.7;
      float primer = smoothstep(0.6 - soft, 0.6 + soft, hurt);
      float flaked = smoothstep(0.655 - soft, 0.655 + soft, hurt);
      float eaten = smoothstep(0.7, 0.92, hurt + (fine.a - 0.5) * 0.2);
      vec3 rustDeep = vec3(0.034, 0.016, 0.011);
      vec3 rustWarm = vec3(0.15, 0.062, 0.028);
      vec3 rust = mix(rustDeep, rustWarm, smoothstep(0.25, 0.8, fine.a * 0.45 + fine.g * 0.35 + mid.a * 0.2));
      rust = mix(rust, vec3(0.27, 0.125, 0.05), smoothstep(0.62, 0.8, fine.r * 0.6 + mid.g * 0.4) * 0.6);
      vec3 steel = vec3(0.36, 0.37, 0.385) * (0.7 + 0.5 * fine.g);
      vec3 base = diffuseColor.rgb * (0.86 + 0.28 * sheetTint);
      vec3 coat;
      float gritRough;
      float gritMetal;
      float gritHeight = 0.0;
      float bright = clamp(rub * 0.9 + scratch * 0.55, 0.0, 1.0);
      if (finish == 1) {
        // Peinture passée, apprêt, puis acier rouillé ; l'arête frottée reste nue.
        float faded = 0.74 + 0.42 * broad.g + 0.22 * (mid.r - 0.5);
        coat = mix(base * faded, vec3(dot(base, vec3(0.33))) * 1.35 + 0.012, 0.16 + 0.2 * broad.a);
        coat = mix(coat, mix(vec3(0.16, 0.075, 0.05), vec3(0.17, 0.165, 0.15), step(0.5, fract(decay * 7.0))), primer * 0.85);
        vec3 raw = mix(steel * 0.5, rust, smoothstep(0.1, 0.6, eaten + decay * 0.5 - rub * 0.45));
        coat = mix(coat, raw, flaked);
        gritRough = mix(0.5 + 0.22 * mid.g, mix(0.56, 0.93, eaten), flaked);
        gritMetal = flaked * 0.75 * (1.0 - eaten);
        float shine = bright * (1.0 - eaten * 0.6);
        coat = mix(coat, steel, shine * 0.8);
        gritRough = mix(gritRough, 0.36, shine * 0.8);
        gritMetal = mix(gritMetal, 0.95, shine * 0.8);
        gritHeight = -0.004 * primer - 0.005 * flaked + eaten * (fine.a - 0.5) * 0.014 + mid.g * 0.002;
      } else if (finish == 2) {
        // Fonte : grenue, presque noire, à peine piquée ; polie là où ça frotte.
        float bloom = smoothstep(0.62, 0.86, hurt);
        coat = base * (0.72 + 0.5 * fine.g) * (0.8 + 0.4 * mid.r);
        coat = mix(coat, rust * 0.85, bloom * 0.75);
        gritRough = mix(0.52 + 0.24 * fine.g, 0.9, bloom);
        gritMetal = 0.62 * (1.0 - bloom * 0.85);
        coat = mix(coat, steel * 0.92, bright * 0.75);
        gritRough = mix(gritRough, 0.34, bright * 0.75);
        gritMetal = mix(gritMetal, 0.96, bright * 0.75);
        gritHeight = fine.g * 0.007 + fine.a * 0.004;
      } else if (finish == 3) {
        // Galvanisé : fleurs de zinc, coulures blanches, rouille aux coupes.
        float flower = floor(fract(fine.r * 2.6 + mid.a * 3.1) * 5.0) / 5.0;
        coat = base * (0.72 + 0.3 * flower + 0.26 * mid.r);
        coat = mix(coat, vec3(0.42, 0.42, 0.4), smoothstep(0.5, 0.95, drip * 0.8 + mid.r * 0.35) * 0.45);
        float bloom = smoothstep(0.68, 0.8, hurt);
        coat = mix(coat, rust * 1.15, bloom);
        gritRough = mix(0.36 + 0.26 * flower + 0.12 * mid.g, 0.92, bloom);
        gritMetal = mix(0.8, 0.05, bloom);
        gritHeight = fine.r * 0.002 - bloom * 0.003;
      } else if (finish == 4) {
        // Laiton : brun de graisse, vert-de-gris dans les creux, or sur les arêtes.
        float tarnish = smoothstep(0.3, 0.75, mid.r * 0.6 + hollow * 0.55 + fine.r * 0.2);
        coat = mix(base * 1.9, base * vec3(0.55, 0.44, 0.34), tarnish * (1.0 - rub * 0.8));
        float verdigris = smoothstep(0.62, 0.78, mid.a * 0.4 + hollow * 0.42 + drip * 0.22 + ring * 0.12);
        coat = mix(coat, vec3(0.12, 0.23, 0.17), verdigris * 0.6);
        gritRough = mix(0.2 + 0.32 * tarnish, 0.85, verdigris * 0.7) + 0.1 * (fine.g - 0.5);
        gritMetal = mix(1.0, 0.3, verdigris * 0.8);
        gritHeight = fine.g * 0.0015;
      } else if (finish == 5) {
        // Acier brûlé : paille, violet, bleu, puis la suie.
        float heat = clamp(q.y / max(span.y, 0.01), 0.0, 1.0) * 0.72 + mid.r * 0.42 - 0.08;
        vec3 hue = mix(vec3(0.17, 0.155, 0.15), vec3(0.34, 0.2, 0.075), smoothstep(0.1, 0.34, heat));
        hue = mix(hue, vec3(0.17, 0.07, 0.1), smoothstep(0.34, 0.5, heat));
        hue = mix(hue, vec3(0.075, 0.1, 0.19), smoothstep(0.5, 0.68, heat));
        hue = mix(hue, vec3(0.05, 0.05, 0.055), smoothstep(0.72, 0.96, heat));
        coat = mix(base, hue, 0.8) * (0.8 + 0.4 * fine.g);
        float bloom = smoothstep(0.66, 0.84, hurt);
        coat = mix(coat, rust, bloom * 0.8);
        gritRough = mix(0.34 + 0.24 * mid.g, 0.9, bloom);
        gritMetal = 0.86 * (1.0 - bloom);
        gritHeight = fine.g * 0.002;
      } else if (finish == 6) {
        // Acier nu : poli s'il est neuf, brossé et taché sinon.
        coat = base * (0.8 + 0.4 * fine.g);
        float stain = smoothstep(0.55, 0.85, hurt);
        coat = mix(coat, rust * 1.2, stain * decay);
        gritRough = clamp(mix(0.12, 0.5, decay) + 0.16 * (mid.r - 0.4) + stain * 0.35, 0.1, 0.95);
        gritMetal = 1.0 - stain * decay * 0.8;
        coat = mix(coat, steel * 1.15, rub * 0.6);
        gritHeight = fine.g * 0.001;
      } else {
        // Caoutchouc, toile : mat, poudré.
        coat = diffuseColor.rgb * (0.7 + 0.5 * fine.g);
        coat = mix(coat, vec3(0.17, 0.125, 0.085), smoothstep(0.42, 0.85, mid.r * 0.6 + fine.g * 0.45) * 0.42);
        gritRough = 0.93;
        gritMetal = 0.0;
        gritHeight = fine.g * 0.003;
      }

      // --- Ce qui se dépose : coulures sous les joints, graisse et suie dans les creux, sable sur les plats
      if (isMetal) {
        float leak = drip * clamp(0.22 + underSeam * 0.95 + decay * 0.25, 0.0, 1.0);
        float ooze = smoothstep(0.3, 0.8, leak) * (finish == 1 || finish == 3 ? 0.62 : 0.28) * smoothstep(0.2, 0.7, decay);
        coat = mix(coat, vec3(0.115, 0.05, 0.024), ooze);
        gritMetal *= 1.0 - ooze;
        coat *= 1.0 - 0.6 * seam;
        coat *= 1.0 - 0.42 * max(0.0, ring - stud);
        coat = mix(coat, coat * 1.25 + 0.004, stud * 0.45);
        gritRough = mix(gritRough, max(gritRough, 0.5), stud);
        gritHeight += stud * studSize * 0.75 - seam * 0.01;
      }
      float soot = smoothstep(0.5, 0.95, run.a * wall * 0.42 + broad.a * 0.3 + hollow * 0.62);
      coat = mix(coat, coat * 0.24 + vec3(0.004), soot * 0.8);
      gritRough = mix(gritRough, 0.74, soot * 0.6);
      gritMetal *= 1.0 - 0.6 * soot;
      float lie = smoothstep(0.45, 0.95, up3.y);
      float settled = lie * smoothstep(0.42, 0.66, mid.g * 0.34 + mid.r * 0.36 + hollow * 0.5 + fine.r * 0.2 + broad.r * 0.1 - rub * 0.14 - stud * 0.2);
      float film = smoothstep(0.46, 0.9, mid.r * 0.5 + fine.g * 0.25 + hollow * 0.42) * 0.3 * (1.0 - bright);
      float sandy = max(settled * 0.9, film);
      coat = mix(coat, vec3(0.31, 0.2, 0.115) * (0.72 + 0.5 * fine.g), sandy);
      gritHeight = mix(gritHeight, fine.g * 0.004, settled);
      gritRough = mix(gritRough, 0.97, sandy);
      gritMetal *= 1.0 - sandy;
      diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gritRough, 0.1, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(gritMetal, 0.0, 1.0);')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      // Relief en mètres ; il s'efface quand un pixel devient plus gros que lui.
      normal = bumped(-vViewPosition, normal, gritHeight, 1.0 - smoothstep(0.03, 0.4, blur));`)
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
  material.defines = { ...material.defines, USE_BATCHING: '' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uSlots = { value: loomSlots };
    shader.vertexShader = shader.vertexShader
      .replace('#include <batching_pars_vertex>', 'uniform highp sampler2D uSlots; attribute float aPart;')
      .replace('#include <batching_vertex>', /* glsl */ `
      int slot = int(aPart + 0.5);
      ivec2 cell = ivec2((slot % 1024) * 4, slot / 1024);
      mat4 batchingMatrix = mat4(texelFetch(uSlots, cell, 0), texelFetch(uSlots, cell + ivec2(1, 0), 0), texelFetch(uSlots, cell + ivec2(2, 0), 0), texelFetch(uSlots, cell + ivec2(3, 0), 0));`)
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
    c.fillStyle = c.strokeStyle = ['#d8cdb8', '#c9a227', '#b8381f'][i % 3];
    if (kind === 'stripes') {
      c.fillStyle = '#c9a227';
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
      c.fillStyle = '#d8cdb8';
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
      c.fillStyle = '#d8cdb8';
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
      c.fillStyle = c.strokeStyle = kind === 'FAIM' ? '#e8e0d0' : '#d9482a';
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
    // Peinture écaillée.
    c.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 260; k++) {
      c.globalAlpha = 0.4 + rng() * 0.6;
      c.fillRect(rng() * 256, rng() * 256, 1 + rng() ** 3 * 26, 1 + rng() ** 2 * 9);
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
