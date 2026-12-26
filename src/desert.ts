import type * as THREE from 'three';
import { gritHerd, oreMap, WIND } from './materials';
import { soilMaps } from './soil';

/**
 * Tout ce qui touche le sable s'y enfonce. Chaque point d'un objet sait à quelle hauteur il est au-dessus de la dune :
 * au ras du sol il est noyé, plus haut le sable s'accroche au vent, puis vient la rouille que l'humidité de la nuit a fait monter.
 */

/** Le sable d'ici : mêmes couleurs que le sol (soil.ts), à reprendre de là quand il change. `at` : place dans le monde, `lie` : la carte des zones. */
export const SAND = /* glsl */ `
uniform sampler2D uOre; uniform float uOreSpan;
vec3 sandAt(vec2 at, vec4 lie) {
  vec4 broad = texture2D(uDetail, at * 0.013 + 0.3); vec4 fine = texture2D(uDetail, at * 0.083);
  vec4 zone = smoothstep(0.32, 0.68, lie + ((broad.r - 0.5) * 0.9 + (fine.r - 0.5) * 0.35) * lie * (1.0 - lie) * 4.0);
  float patches = smoothstep(0.3, 0.75, texture2D(uDetail, at * 0.0027).r * 0.5 + broad.r * 0.5);
  vec3 earth = mix(vec3(0.255, 0.158, 0.088), vec3(0.4, 0.262, 0.15), patches);
  earth = mix(earth, mix(vec3(0.33, 0.135, 0.052), vec3(0.5, 0.235, 0.095), patches), zone.g);
  vec3 grime = mix(vec3(0.022, 0.019, 0.019), vec3(0.085, 0.043, 0.027), smoothstep(0.35, 0.7, broad.g * 0.35 + fine.a * 0.4 + broad.r * 0.35));
  earth = mix(earth, grime, zone.b * (0.78 + 0.22 * smoothstep(0.3, 0.6, broad.r + fine.g * 0.3)));
  earth = mix(earth, mix(vec3(0.24, 0.105, 0.06), vec3(0.34, 0.165, 0.09), fine.g), zone.a * 0.75);
  float split = smoothstep(0.72, 0.9, texture2D(uDetail, at * 0.031 + 0.17).a) * 0.7 + smoothstep(0.7, 0.92, fine.a) * 0.35;
  earth = mix(earth, mix(vec3(0.66, 0.6, 0.51), vec3(0.88, 0.83, 0.74), smoothstep(0.3, 0.7, broad.r)) * (1.0 - 0.5 * split), zone.r);
  // Sur une traînée, le sable est déjà noir de rouille.
  float seam = smoothstep(0.16, 0.62, texture2D(uOre, at / uOreSpan + 0.5).r * (0.5 + 1.0 * fine.r));
  return mix(earth, mix(vec3(0.052, 0.036, 0.03), vec3(0.138, 0.062, 0.034) * (1.0 - 0.45 * zone.b), smoothstep(0.3, 0.7, fine.a)), seam * (0.8 - 0.3 * zone.b));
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
}`;

export const groundUniforms = { ...oreMap, uHeights: soilMaps.uHeights, uZones: soilMaps.uZones, uGround: soilMaps.uGround };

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
        vStand = (modelMatrix * stand).xyz;
        vZone = texture2D(uZones, vStand.xz / (2.0 * uGround.x) + 0.5);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('varying vec3 vDustView;', 'varying vec3 vDustView; varying vec3 vStand; varying vec4 vZone;')
      .replace('varying vec4 vSurf;', `${FLOOR}\n${SAND}\nvarying vec4 vSurf;`)
      .replace('diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);', /* glsl */ `
      float above = vStand.y - floorAt(vStand.xz);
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
        float flat3 = smoothstep(0.5, 0.86, wn.y) * (1.0 - smoothstep(0.35, 2.2, above + ragged * 1.2)) * 0.88;
        // Le pied noyé : bord franc mais rongé.
        float lip = 0.012 + 0.12 * face + 0.2 * max(0.0, ragged - 0.06);
        float drowned = 1.0 - smoothstep(lip * 0.55, lip + 0.02 + blur * 1.5, above);
        float loose = max(drowned, max(flat3 * smoothstep(0.5, 0.62, g1.r * 0.45 + g2.g * 0.35 + fine.r * 0.2 + 0.1 * smoothstep(0.1, 0.5, above)), cling * smoothstep(0.3, 0.7, g2.g * 0.6 + fine.g * 0.4)));
        coat = mix(coat, here, loose);
        gritRough = mix(gritRough, 0.97, loose);
        gritMetal *= 1.0 - loose;
        gritHeight = mix(gritHeight, g2.g * 0.012 + g1.g * 0.012, loose);
        // Au ras du sol, le ciel ne descend plus : le contact s'assombrit.
        coat *= mix(0.6 + 0.4 * wn.y * wn.y, 1.0, smoothstep(0.0, 0.32, above + 0.05));
      }
      diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);`);
  };
  material.customProgramCacheKey = () => key;
}
sink(gritHerd, 'grit-herd-sunk');
/** Le métal semé dans le désert, pour ce qui se dessine sans passer par herd.ts. */
export const gritSown = gritHerd;
