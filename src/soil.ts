import * as THREE from 'three';
import { COMMON, oreMap, weathered } from './materials';

/** Ce que le sol lit : hauteurs, zones et routes (ground.ts les remplit), et l'œil, qui décide du niveau de détail. */
export const soilMaps = {
  uHeights: { value: null as THREE.Texture | null },
  uZones: { value: null as THREE.Texture | null },
  uRoads: { value: null as THREE.Texture | null },
  /** Demi-côté couvert, pas de la grille, dernier numéro de ligne. */
  uGround: { value: new THREE.Vector3(1, 2, 1) },
  uEye: { value: new THREE.Vector3() },
  uReach: { value: 230 },
};

/** Le sol : rides du vent, croûte sombre dans les creux, voiles qui filent au ras du sable, et une couleur par zone. */
export const soil = new THREE.MeshStandardMaterial();
soil.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, oreMap, soilMaps);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', /* glsl */ `#include <common>
      varying vec3 vLp; varying vec3 vLn; varying vec3 vLay;
      attribute vec3 aPatch;
      uniform highp sampler2D uHeights; uniform vec3 uGround; uniform vec3 uEye; uniform float uReach; uniform vec3 uSun;
      float tall(ivec2 c) { return texelFetch(uHeights, clamp(c, ivec2(0), ivec2(int(uGround.z))), 0).r; }
      float tallAt(vec2 p) {
        vec2 g = (p + uGround.x) / uGround.y;
        ivec2 c = ivec2(floor(g));
        vec2 f = fract(g);
        return mix(mix(tall(c), tall(c + ivec2(1, 0)), f.x), mix(tall(c + ivec2(0, 1)), tall(c + ivec2(1, 1)), f.x), f.y);
      }`)
    .replace('#include <beginnormal_vertex>', /* glsl */ `
      vec2 spot = aPatch.xy + position.xz * aPatch.z;
      // En approchant du niveau suivant, un point sur deux rejoint son voisin : ni couture, ni saut.
      float slide = clamp((distance(uEye.xz, spot) / (uReach * aPatch.z / uGround.y) - 0.8) / 0.18, 0.0, 1.0);
      vec2 mate = spot - fract(position.xz * 0.5) * 2.0 * aPatch.z;
      vec2 at = mix(spot, mate, slide);
      float level = mix(tall(ivec2(floor((spot + uGround.x) / uGround.y + 0.5))), tall(ivec2(floor((mate + uGround.x) / uGround.y + 0.5))), slide);
      float gap = aPatch.z * (1.0 + slide);
      vec3 objectNormal = normalize(vec3(tallAt(at - vec2(gap, 0.0)) - tallAt(at + vec2(gap, 0.0)), 2.0 * gap, tallAt(at - vec2(0.0, gap)) - tallAt(at + vec2(0.0, gap))));
      // Les dunes et les parois portent leur ombre : on regarde si quelque chose cache le soleil.
      vec2 sunward = normalize(uSun.xz);
      float rise = uSun.y / length(uSun.xz);
      float hidden = 0.0;
      float d = 5.0;
      for (int i = 0; i < 9; i++) {
        hidden = max(hidden, (tallAt(at + sunward * d) - level - rise * d) / (0.6 + d * 0.05));
        d *= 1.5;
      }
      float around = (tallAt(at + vec2(28.0, 0.0)) + tallAt(at - vec2(28.0, 0.0)) + tallAt(at + vec2(0.0, 28.0)) + tallAt(at - vec2(0.0, 28.0))) * 0.25;
      vLay = vec3(clamp((around - level) * 0.45, 0.0, 1.0), clamp(length(objectNormal.xz) / objectNormal.y * 2.6, 0.0, 1.0), 1.0 - clamp(hidden, 0.0, 1.0));`)
    .replace('#include <begin_vertex>', 'vec3 transformed = vec3(at.x, level, at.y);\nvLp = transformed; vLn = objectNormal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform vec3 diffuse;', `uniform vec3 diffuse;\nuniform sampler2D uOre; uniform float uOreSpan; uniform sampler2D uZones; uniform sampler2D uRoads; uniform vec3 uGround; varying vec3 vLay;\n${COMMON}`)
    .replace(
      '#include <color_fragment>',
      /* glsl */ `
      // vLay : r = creux, g = pente, b = plein soleil.
      vec4 far = texture2D(uDetail, vLp.xz * 0.0027);
      vec4 broad = texture2D(uDetail, vLp.xz * 0.013 + 0.3);
      vec4 fine = texture2D(uDetail, vLp.xz * 0.083);
      vec4 grain = texture2D(uDetail, vLp.zx * 0.61);
      vec2 wind = vec2(0.86, 0.51);
      float along = dot(vLp.xz, wind);
      float across = dot(vLp.xz, vec2(-wind.y, wind.x));
      // Les zones se mélangent par taches, pas en dégradé.
      vec4 lie = texture2D(uZones, vLp.xz / (2.0 * uGround.x) + 0.5);
      vec4 zone = smoothstep(0.32, 0.68, lie + ((broad.r - 0.5) * 0.9 + (fine.r - 0.5) * 0.35) * lie * (1.0 - lie) * 4.0);
      float salt = zone.r;
      float patches = smoothstep(0.3, 0.75, far.r * 0.5 + broad.r * 0.5);
      vec3 earth = mix(vec3(0.255, 0.158, 0.088), vec3(0.4, 0.262, 0.15), patches);
      // Hautes dunes : un sable plus roux, plus propre.
      earth = mix(earth, mix(vec3(0.33, 0.135, 0.052), vec3(0.5, 0.235, 0.095), patches), zone.g);
      earth = mix(earth, vec3(0.13, 0.085, 0.058), vLay.r * smoothstep(0.3, 0.62, broad.a) * 0.7 * (1.0 - salt));
      // La Casse : sable noir de rouille et d'huile.
      vec3 grime = mix(vec3(0.022, 0.019, 0.019), vec3(0.085, 0.043, 0.027), smoothstep(0.35, 0.7, broad.g * 0.35 + fine.a * 0.4 + broad.r * 0.35));
      earth = mix(earth, grime, zone.b * (0.78 + 0.22 * smoothstep(0.3, 0.6, broad.r + fine.g * 0.3)));
      // La roche : rouge, en bancs. Le sable reste sur les replats.
      float cliff = smoothstep(0.42, 0.85, 1.0 - vLn.y * vLn.y + (fine.r - 0.5) * 0.25) * smoothstep(0.05, 0.4, lie.a);
      float layer = vLp.y * 0.42 + broad.r * 1.6 + fine.r * 0.5;
      vec3 stone = mix(vec3(0.15, 0.062, 0.036), vec3(0.34, 0.155, 0.082), smoothstep(0.25, 0.75, texture2D(uDetail, vec2(layer * 0.11, far.r * 0.2)).g * 0.75 + fine.a * 0.25));
      stone = mix(stone, vec3(0.42, 0.27, 0.17), smoothstep(0.62, 0.72, texture2D(uDetail, vec2(layer * 0.043, 0.7)).r));
      earth = mix(earth, mix(vec3(0.24, 0.105, 0.06), vec3(0.34, 0.165, 0.09), fine.g), zone.a * 0.75);
      earth = mix(earth, stone * (0.75 + 0.5 * fine.g), cliff);
      // Le lac de sel : blanc, craquelé en plaques.
      float split = smoothstep(0.72, 0.9, texture2D(uDetail, vLp.xz * 0.031 + 0.17).a) * 0.7 + smoothstep(0.7, 0.92, fine.a) * 0.35;
      earth = mix(earth, mix(vec3(0.66, 0.6, 0.51), vec3(0.88, 0.83, 0.74), smoothstep(0.3, 0.7, broad.r)) * (1.0 - 0.5 * split), salt);
      // Le métal enfoui : sable noirci de rouille, semé d'éclats qui brillent. Il disparaît là où on a gratté.
      float ore = texture2D(uOre, vLp.xz / uOreSpan + 0.5).r;
      float seam = smoothstep(0.16, 0.62, ore * (0.5 + 1.0 * fine.r));
      earth = mix(earth, mix(vec3(0.052, 0.036, 0.03), vec3(0.138, 0.062, 0.034) * (1.0 - 0.45 * zone.b), smoothstep(0.3, 0.7, fine.a)), seam * (0.8 - 0.3 * zone.b));
      // Des bouts de tôle et des boulons, couchés de travers : ternes, un sur six accroche encore la lumière.
      float fleck = 0.0, glint = 0.0;
      vec3 scrap = vec3(0.0);
      if (ore > 0.12) {
        float plenty = ore * (0.35 + 1.1 * broad.r) * (1.0 - smoothstep(30.0, 95.0, length(vViewPosition)));
        for (int i = 0; i < 2; i++) {
          vec2 q = i == 0 ? vLp.xz * 1.8 : mat2(0.8, -0.6, 0.6, 0.8) * vLp.xz * 3.1;
          vec4 h = fract(sin(vec4(dot(floor(q), vec2(127.1, 311.7)), dot(floor(q), vec2(269.5, 183.3)), dot(floor(q), vec2(419.2, 371.9)), dot(floor(q), vec2(53.7, 97.3)))) * 43758.5453);
          vec2 c = fract(q) - 0.5 - (h.xy - 0.5) * 0.36 + (texture2D(uDetail, q * 0.31).rg - 0.5) * (i == 0 ? 0.2 : 0.12);
          float turn = h.z * 6.2832;
          c = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * c;
          float rim = max(abs(c.x + c.y * (h.w - 0.5)) / (0.1 + 0.2 * h.w), abs(c.y) / (0.045 + 0.13 * h.y * h.y));
          float soft = 0.06 + fwidth(rim);
          float one = (1.0 - smoothstep(1.0 - min(soft, 0.9), 1.0 + soft, rim)) * step(h.x * 0.75 + h.z * 0.3, plenty);
          if (one <= fleck) continue;
          fleck = one;
          glint = one * step(0.84, h.w);
          scrap = mix(mix(vec3(0.045, 0.034, 0.03), vec3(0.17, 0.085, 0.045), h.y), vec3(0.24, 0.22, 0.185), step(0.72, fract(h.x * 7.0)));
        }
      }
      earth = mix(earth, mix(scrap * (0.75 + 0.5 * fine.g), vec3(0.34, 0.33, 0.31), glint), fleck * 0.92);
      earth *= 0.8 + 0.2 * fine.g + 0.18 * grain.g;
      // Les vieilles routes : asphalte fendu, bords rongés, sable qui passe par-dessus.
      vec4 road = texture2D(uRoads, ((vLp.xz + uGround.x) / uGround.y + 0.5) / (uGround.z + 1.0));
      float off = abs(road.r * 2.0 - 1.0) * 16.0;
      float tar = road.g * (1.0 - smoothstep(7.0, 7.6, off + (fine.r - 0.5) * 3.4 + (broad.g - 0.5) * 2.0));
      tar *= 1.0 - 0.93 * smoothstep(0.53, 0.64, broad.r * 0.62 + fine.r * 0.38 + smoothstep(3.0, 9.0, off) * 0.07);
      float rift = min(1.0, smoothstep(0.76, 0.9, texture2D(uDetail, vLp.xz * 0.047 + 0.6).a) + 0.6 * smoothstep(0.8, 0.94, texture2D(uDetail, vLp.zx * 0.13).a));
      vec3 asphalt = mix(vec3(0.047, 0.044, 0.043), vec3(0.1, 0.09, 0.08), fine.g) * (0.8 + 0.5 * broad.g);
      asphalt = mix(asphalt, vec3(0.3, 0.2, 0.115), rift * 0.85);
      float paint = (1.0 - smoothstep(0.28, 0.42, off)) * smoothstep(0.52, 0.56, road.b) + (1.0 - smoothstep(0.2, 0.34, abs(off - 6.2))) * 0.8;
      asphalt = mix(asphalt, vec3(0.36, 0.3, 0.2), paint * smoothstep(0.56, 0.4, grain.r * 0.4 + fine.r * 0.3 + broad.g * 0.3));
      earth = mix(earth, asphalt, tar);
      float loose = (1.0 - salt * 0.94) * (1.0 - tar) * (1.0 - cliff);
      float phase = along * 2.6 + broad.r * 26.0 + fine.r * 3.0;
      float seen = 1.0 - smoothstep(0.35, 1.5, fwidth(phase));
      float ripple = (sin(phase) * 0.5 + 0.5) * seen * (1.0 - vLay.g * 0.6) * loose;
      float phase2 = along * 0.55 + broad.a * 9.0;
      float seen2 = 1.0 - smoothstep(0.35, 1.5, fwidth(phase2));
      float swell = (sin(phase2) * 0.5 + 0.5) * seen2 * loose;
      earth *= 0.93 + 0.12 * ripple;
      float veil = texture2D(uDetail, vec2(along * 0.0065 - uTime * 0.16, across * 0.035)).r * texture2D(uDetail, vec2(along * 0.017 - uTime * 0.31, across * 0.08 + 0.4)).g;
      earth = mix(earth, vec3(0.43, 0.29, 0.175), smoothstep(0.24, 0.5, veil) * (0.22 + 0.5 * uStorm) * (1.0 - 0.6 * max(cliff, zone.b * (1.0 - uStorm))));
      diffuseColor.rgb = earth;
      float sandHeight = ripple * 0.13 + swell * 0.3 + (fine.g * 0.16 + grain.g * 0.05) * (1.0 - salt * 0.75) + broad.a * vLay.r * 0.5 * loose + seam * (fine.a * 0.42 + grain.a * 0.08) + fleck * 0.1
        - split * salt * 0.12 + tar * (0.12 - rift * 0.14) + cliff * (fine.a * 0.9 + broad.a * 0.8);`,
    )
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.96, 0.62 + 0.3 * split, salt), 0.42, glint);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = glint * 0.5;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bumped(-vViewPosition, normal, sandHeight, 0.62);')
    .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.directDiffuse *= mix(0.16, 1.0, vLay.b);\nreflectedLight.directSpecular *= vLay.b;')
    // Tout au loin, le plateau se perd dans la poussière avant que le sol ne s'arrête.
    .replace('#include <premultiplied_alpha_fragment>', /* glsl */ `
      vec3 sight = (vec4(vDustView, 0.0) * viewMatrix).xyz;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeToward(normalize(sight), 0.5), smoothstep(1100.0, 2500.0, length(sight)));`);
};
weathered(soil, 'soil');
