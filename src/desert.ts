import * as THREE from 'three';
import { grainMaps, WAVES } from './grain';
import { createGrit, gritHerd, oreMap, WIND } from './materials';
import { soilMaps } from './soil';

/**
 * Tout ce qui touche le sable s'y enfonce. Chaque point d'un objet sait à quelle hauteur il est au-dessus de la dune :
 * au ras du sol il est noyé, plus haut le sable s'accroche au vent, puis vient la rouille que l'humidité de la nuit a fait monter.
 */

/**
 * Le sable d'ici : mêmes couleurs que le sol (soil.ts), à reprendre de là quand il change.
 * `sandAt` : la teinte seule, pour ce qui s'en saupoudre. `duneAt` : aussi les rides, les cailloux et leur pente (`lean`), pour les talus.
 */
export const SAND = /* glsl */ `
uniform sampler2D uOre; uniform float uOreSpan; uniform sampler2D uRipples; uniform sampler2D uPebbles; uniform sampler2D uLit;
vec3 sandAt(vec2 at, vec4 lie) {
  vec4 far4 = texture2D(uDetail, at * 0.0027); vec4 broad = texture2D(uDetail, at * 0.013 + 0.3); vec4 fine = texture2D(uDetail, at * 0.083);
  vec4 zone = smoothstep(0.32, 0.68, lie + ((broad.r - 0.5) * 0.9 + (fine.r - 0.5) * 0.35) * lie * (1.0 - lie) * 4.0);
  float patches = smoothstep(0.3, 0.75, far4.r * 0.5 + broad.r * 0.5);
  vec3 earth = mix(vec3(0.335, 0.222, 0.128), vec3(0.455, 0.325, 0.2), patches);
  earth *= mix(vec3(1.0), vec3(0.9, 0.94, 1.0), smoothstep(0.35, 0.7, far4.g));
  earth = mix(earth, mix(vec3(0.36, 0.185, 0.085), vec3(0.5, 0.29, 0.145), patches), zone.g);
  vec3 grime = mix(vec3(0.03, 0.025, 0.024), vec3(0.115, 0.066, 0.043), smoothstep(0.35, 0.7, broad.g * 0.35 + fine.a * 0.4 + broad.r * 0.35));
  earth = mix(earth, grime, zone.b * (0.74 + 0.22 * smoothstep(0.3, 0.6, broad.r + fine.g * 0.3)));
  earth = mix(earth, mix(vec3(0.27, 0.142, 0.09), vec3(0.37, 0.215, 0.135), fine.g), zone.a * 0.7);
  earth = mix(earth, mix(vec3(0.5, 0.445, 0.37), vec3(0.76, 0.725, 0.66), smoothstep(0.28, 0.72, broad.r * 0.6 + fine.r * 0.4)) * 0.96, zone.r);
  // Sur une traînée, le sable est déjà noir de rouille.
  float seam = smoothstep(0.14, 0.74, texture2D(uOre, at / uOreSpan + 0.5).r * (0.24 + 0.82 * fine.r + 0.68 * broad.g));
  return mix(earth, mix(vec3(0.062, 0.044, 0.037), vec3(0.165, 0.082, 0.048) * (1.0 - 0.45 * zone.b), smoothstep(0.3, 0.7, fine.a)), seam * (0.55 - 0.23 * zone.b));
}
vec3 duneAt(vec2 at, vec4 lie, float steep, float away, out vec2 lean) {
  vec3 earth = sandAt(at, lie);
  vec4 broad = texture2D(uDetail, at * 0.013 + 0.3); vec4 fine = texture2D(uDetail, at * 0.083); vec4 grain = texture2D(uDetail, at.yx * 0.61);
  vec2 wind = vec2(0.86, 0.51);
  vec2 blow = vec2(dot(at, wind), dot(at, vec2(-wind.y, wind.x)));
  vec2 bend = vec2(broad.r, texture2D(uDetail, at.yx * 0.009 + 0.7).r) - 0.5;
  vec4 small = texture2D(uRipples, (blow + bend * vec2(8.0, 6.0) + (fine.rg - 0.5) * vec2(0.5, 0.3)) / ${(WAVES * 0.42).toFixed(3)});
  float calm = smoothstep(0.62, 0.36, fine.r * 0.35 + broad.g * 0.65);
  // Une croûte de sel ne se ride pas, une pente raide non plus : là, le sable coule en langues.
  float ridged = (1.0 - lie.r * 0.75) * (1.0 - smoothstep(0.36, 0.7, steep)) * mix(0.35, 1.0, calm);
  vec2 tilt = (small.rg * 2.0 - 1.0) * 1.15 * ridged;
  earth *= 1.0 + (small.b - 0.45) * 0.11 * ridged;
  vec4 stones = texture2D(uPebbles, at * 0.25 + bend * 0.3);
  float bit = stones.b * smoothstep(0.0, 0.45, 0.22 + 0.4 * smoothstep(0.5, 0.7, broad.a) - stones.a * 0.55) * (1.0 - smoothstep(26.0, 75.0, away));
  earth = mix(earth, mix(vec3(0.15, 0.105, 0.075), vec3(0.45, 0.35, 0.25), stones.a), bit * 0.85);
  tilt = mix(tilt, (stones.rg * 2.0 - 1.0) * 1.3, bit);
  // Les mêmes éclats que sur la traînée, un peu moins : le sable frais en a recouvert.
  float ore = texture2D(uOre, at / uOreSpan + 0.5).r;
  if (ore > 0.12 && away < 60.0) {
    float plenty = ore * (0.2 + 0.95 * broad.r) * (1.0 - smoothstep(25.0, 60.0, away));
    vec2 q = at * 1.8;
    vec4 h = fract(sin(vec4(dot(floor(q), vec2(127.1, 311.7)), dot(floor(q), vec2(269.5, 183.3)), dot(floor(q), vec2(419.2, 371.9)), dot(floor(q), vec2(53.7, 97.3)))) * 43758.5453);
    vec2 c = fract(q) - 0.5 - (h.xy - 0.5) * 0.36 + (texture2D(uDetail, q * 0.31).rg - 0.5) * 0.2;
    float turn = h.z * 6.2832;
    c = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * c;
    float rim = max(abs(c.x + c.y * (h.w - 0.5)) / (0.1 + 0.2 * h.w), abs(c.y) / (0.045 + 0.13 * h.y * h.y));
    float soft = 0.06 + fwidth(rim);
    float one = (1.0 - smoothstep(1.0 - min(soft, 0.9), 1.0 + soft, rim)) * step(h.x * 0.75 + h.z * 0.3, plenty);
    vec3 scrap = mix(mix(vec3(0.05, 0.038, 0.032), vec3(0.18, 0.092, 0.052), h.y), vec3(0.24, 0.22, 0.185), step(0.72, fract(h.x * 7.0)));
    earth = mix(earth, scrap * (0.75 + 0.5 * fine.g), one * 0.9);
  }
  float close = 1.0 - smoothstep(4.0, 22.0, away);
  vec4 dustGrain = texture2D(uPebbles, at * 1.7), dustGrain2 = texture2D(uPebbles, at.yx * 1.7 + 0.5);
  earth *= 1.0 + (dustGrain.a - 0.5) * 0.34 * close + (grain.g - 0.5) * 0.16 + (fine.g - 0.5) * 0.12;
  tilt += (vec2(dustGrain.a, dustGrain2.a) - 0.5) * (uPlain > 0.5 ? 0.3 : 0.2) * close;
  // Les gros grains, avec leur vraie pente.
  lean = wind * tilt.x + vec2(-wind.y, wind.x) * tilt.y;
  if (uPlain < 0.5) lean += (dustGrain.rg + dustGrain2.gr - 1.0) * 0.15 * close;
  return earth;
}`;

/** Hauteur de la dune, lue dans la même carte que le sol. */
export const FLOOR = /* glsl */ `
uniform highp sampler2D uHeights; uniform vec3 uGround;
float floorCell(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), ivec2(int(uGround.z))), 0).r; }
float floorAt(vec2 p) {
  vec2 g = (p + uGround.x) / uGround.y;
  ivec2 c = ivec2(floor(g));
  vec2 f = fract(g);
  return mix(mix(floorCell(c), floorCell(c + ivec2(1, 0)), f.x), mix(floorCell(c + ivec2(0, 1)), floorCell(c + ivec2(1, 1)), f.x), f.y);
}
/** Derrière une dune, l'ombre tient jusqu'à l'horizon : la même que celle du sol, qui s'arrête à mi-corps. */
float sunAt(vec2 p, float above) {
  return mix(mix(0.04, 1.0, smoothstep(0.02, 0.98, texture2D(uLit, ((p + uGround.x) / uGround.y + 0.5) / (uGround.z + 1.0)).b)), 1.0, smoothstep(1.0, 9.0, above));
}`;

export const groundUniforms = { ...oreMap, uHeights: soilMaps.uHeights, uZones: soilMaps.uZones, uGround: soilMaps.uGround, ...grainMaps };

/** Ajoute l'enfouissement à la matière du métal, sans toucher à son dessin. */
function sink(material: THREE.MeshStandardMaterial, key: string) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, groundUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('varying vec3 vDustView;', 'varying vec3 vDustView; varying vec3 vStand; varying vec4 vZone; uniform sampler2D uZones; uniform vec3 uGround;')
      .replace('vDustView = mvPosition.xyz;', /* glsl */ `vDustView = mvPosition.xyz;
        vec4 stand = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          stand = instanceMatrix * stand;
        #endif
        #ifdef USE_BATCHING
          stand = batchingMatrix * stand;
        #endif
        vStand = (modelMatrix * stand).xyz;
        vZone = texture2D(uZones, vStand.xz / (2.0 * uGround.x) + 0.5);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('varying vec3 vDustView;', 'varying vec3 vDustView; varying vec3 vStand; varying vec4 vZone;')
      .replace('varying vec4 vSurf;', `${SAND}\n${FLOOR}\nvarying vec4 vSurf;`)
      .replace('diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);', /* glsl */ `
      float above = vStand.y - floorAt(vStand.xz);
      float bed = 0.0;
      if (above < 2.2) {
        vec3 wn = normalize((vec4(vNormal, 0.0) * viewMatrix).xyz);
        vec2 wind = vec2(${WIND.x.toFixed(3)}, ${WIND.y.toFixed(3)});
        // Le bruit vient du monde : il continue d'un objet à l'autre et suit le sol.
        vec4 g1 = texture2D(uDetail, vStand.xz * 0.21 + vStand.y * 0.13);
        vec4 g2 = texture2D(uDetail, (vStand.xz + vStand.y * vec2(0.7, -0.4)) * 0.93);
        float ragged = (g1.r - 0.5) * 0.7 + (g2.g - 0.5) * 0.45;
        float face = max(0.0, -dot(wn.xz, wind));
        vec3 here = sandAt(vStand.xz, vZone) * (0.8 + 0.2 * g1.g + 0.18 * g2.g);
        // L'humidité monte du sol : la peinture lâche, la rouille noircit au pied.
        float damp = (1.0 - smoothstep(0.05, 0.75, above + ragged * 0.5)) * step(0.5, float(isMetal));
        coat = mix(coat, rust * (0.55 + 0.5 * g2.a), damp * 0.55 * (1.0 - 0.5 * settled));
        gritMetal *= 1.0 - 0.6 * damp;
        gritRough = mix(gritRough, 0.92, damp * 0.6);
        // Le sable collé : un voile qui s'éclaircit vers le haut, plus haut face au vent.
        float cling = (1.0 - smoothstep(0.0, 0.5 + 0.9 * face, above + ragged * 0.6)) * (0.16 + 0.42 * face);
        // Le sable posé : tout ce qui regarde le ciel en garde, les creux près du sol sont pleins.
        float flat3 = smoothstep(0.7, 0.95, wn.y + (g2.r - 0.5) * 0.3) * (1.0 - smoothstep(0.35, 2.2, above + ragged * 1.2)) * 0.88;
        // Le pied noyé : bord franc mais rongé.
        float lip = 0.012 + 0.12 * face + 0.2 * max(0.0, ragged - 0.06);
        float drowned = 1.0 - smoothstep(lip * 0.55, lip + 0.02 + blur * 1.5, above);
        float loose = max(drowned, max(flat3 * smoothstep(0.5, 0.62, g1.r * 0.45 + g2.g * 0.35 + fine.r * 0.2 + 0.1 * smoothstep(0.1, 0.5, above)), cling * smoothstep(0.3, 0.7, g2.g * 0.6 + fine.g * 0.4)));
        coat = mix(coat, here, loose);
        bed = drowned;
        gritRough = mix(gritRough, 0.97, loose);
        gritMetal *= 1.0 - loose;
        gritHeight = mix(gritHeight, g2.g * 0.012 + g1.g * 0.012, loose);
        grooves *= 1.0 - loose;
        // Au ras du sol, le ciel ne descend plus : le contact s'assombrit.
        coat *= mix(mix(0.6 + 0.4 * wn.y * wn.y, 1.0, drowned), 1.0, smoothstep(0.0, 0.32, above + 0.05));
      }
      float airy = max(vSurf.z, bed);
      diffuseColor.rgb = coat * mix(0.55, 1.0, airy);`)
      // Noyé, il prend la pente de la dune : sa forme ne se devine plus sous le sable.
      .replace('#include <lights_physical_fragment>', `if (bed > 0.01) {
        vec2 e = vec2(0.6, 0.0);
        vec3 slope = normalize(vec3(floorAt(vStand.xz - e.xy) - floorAt(vStand.xz + e.xy), 1.2, floorAt(vStand.xz - e.yx) - floorAt(vStand.xz + e.yx)));
        normal = normalize(mix(normal, (viewMatrix * vec4(slope, 0.0)).xyz, bed * 0.92));
      }
      #include <lights_physical_fragment>`)
      // Sous le sable, plus de recoin : il reçoit le jour comme la dune autour.
      .replace('indirectDiffuse *= vSurf.z * vSurf.z;', 'indirectDiffuse *= airy * airy;')
      .replace('indirectSpecular *= vSurf.z * vSurf.z;', 'indirectSpecular *= airy * airy;')
      .replace('mix(0.5, 1.0, vSurf.z)', 'mix(0.5, 1.0, airy)')
      .replace('mix(0.35, 1.0, vSurf.z)', 'mix(0.35, 1.0, airy)')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float lit = sunAt(vStand.xz, above);
        reflectedLight.directDiffuse *= lit; reflectedLight.directSpecular *= lit;`);
  };
  material.customProgramCacheKey = () => key;
}
sink(gritHerd, 'grit-herd-sunk');

/** Pour le lot (lot.ts) : le décalage du grain est rangé dans la matrice. */
function inLot<T extends THREE.Material>(material: T, key: string): T {
  const before = material.onBeforeCompile;
  material.defines = { ...material.defines, LOT: '' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <batching_vertex>', `#include <batching_vertex>
      float grainShift = batchingMatrix[0][3];
      batchingMatrix[0][3] = 0.0;`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}
const lot = createGrit();
sink(lot, 'grit-lot');
export const gritLot = inLot(lot, 'grit-lot');
export const lotShadow = inLot(new THREE.MeshDepthMaterial(), 'shadow-lot');
/** Le métal semé dans le désert, pour ce qui se dessine sans passer par herd.ts. */
export const gritSown = gritHerd;
