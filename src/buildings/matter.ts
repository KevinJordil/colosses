import * as THREE from 'three';
import { weathered, WIND } from '../materials';
import { FLOOR, groundUniforms, SAND } from '../desert';

/** Ce que le shader sait distinguer. */
export const FINISH = { beton: 1, enduit: 2, brique: 3, acier: 4, tole: 5, verre: 6, papier: 7, gravats: 8, tissu: 9, goudron: 10, carreaux: 11, sable: 12, bronze: 13, brule: 14, lueur: 15, coque: 16 } as const;

/** Couleur, matière, usure de 0 à 1, et un réglage propre à la matière. */
export interface Stuff {
  c: string;
  f: keyof typeof FINISH;
  wear: number;
  k?: number;
}
export const stuff = (f: Stuff['f'], c: string, wear = 0.5, k = 0): Stuff => ({ c, f, wear, k });

const NOISE = /* glsl */ `
varying vec3 vRest; varying vec3 vRestN; varying vec4 vStuff; varying vec4 vFace; varying vec3 vTint; varying vec2 vHurt; varying float vFade; varying vec4 vLie; varying float vSpark; varying vec3 vStands;
uniform highp sampler3D uHollow; uniform vec3 uHollowMin; uniform vec3 uHollowSize; uniform vec2 uWindward;
float seenFar(float far) { return 1.0 - smoothstep(0.05, 0.4, far); }
vec4 tri(vec3 p, vec3 w) { return texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z; }
${SAND}
${FLOOR}
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
vec3 relief(vec3 pos, vec3 n, float h, float amount) {
  vec3 sx = dFdx(pos); vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) / max(abs(det), 1e-9);
  // Une marche plus fine qu'un pixel donnerait un mur à pic, et des dents noires : la pente est bornée.
  return normalize(n - amount * g / max(1.0, length(g) * 1.35));
}`;

/**
 * Béton, enduit, brique, tôle, verre… tout le bâti dans une seule matière, donc un seul appel de dessin par bâtiment.
 * aStuff = (matière, usure, hasard, réglage) ; aFace = position sur la face puis taille de la face, en mètres.
 * Les fissures et l'état « tombé » arrivent par la quatrième ligne des matrices de morceaux, que la géométrie n'utilise pas.
 */
const shade = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute vec4 aStuff; attribute vec4 aFace; attribute vec4 aTint; uniform sampler2D uZones; uniform vec3 uGround; uniform float uOnGround;
      varying vec3 vRest; varying vec3 vRestN; varying vec4 vStuff; varying vec4 vFace; varying vec3 vTint; varying vec2 vHurt; varying float vFade; varying vec4 vLie; varying float vSpark; varying vec3 vStands;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vStuff = vec4(aStuff.x * 255.0, aStuff.yzw); vFace = aFace; vTint = aTint.rgb * aTint.rgb;
      vRest = position; vRestN = normal; vHurt = vec2(0.0); vFade = aTint.w; vSpark = 1.0;
      vec3 stands = (modelMatrix * vec4(position, 1.0)).xyz;
      #ifdef USE_INSTANCING
        float real = length(instanceMatrix[0].xyz);
        vRest = position * real + float(gl_InstanceID % 29) * vec3(0.71, 1.37, 0.43); vFace *= real; vHurt.y = 1.0;
        #ifdef USE_INSTANCING_COLOR
          vTint *= instanceColor;
        #endif
      #endif
      #ifdef USE_SKINNING
        vHurt = vec2(boneMatX[0][3], boneMatX[1][3]); vSpark = 1.0 - boneMatX[2][3];
      #endif
      #ifdef USE_INSTANCING
        stands = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
      #endif
      vLie = texture2D(uZones, stands.xz / (2.0 * uGround.x) + 0.5);
      // Une congère se dessine à sa place dans le monde : ses taches continuent celles du sol.
      if (uOnGround > 0.5) vRest = stands;`);
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vStands = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #ifdef USE_INSTANCING
        vStands = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
  shader.fragmentShader = shader.fragmentShader
    .replace('uniform vec3 diffuse;', `uniform vec3 diffuse;\n${NOISE}`)
    .replace('#include <color_fragment>', /* glsl */ `
      int kind = int(vStuff.x + 0.5);
      float wear = vStuff.y; float luck = vStuff.z; float knob = vStuff.w;
      vec3 up3 = normalize(vRestN);
      vec3 gw = pow(abs(up3), vec3(6.0)); gw /= gw.x + gw.y + gw.z;
      vec3 shifted = vRest + luck * vec3(3.1, 0.0, 5.7);
      vec4 broad = tri(vRest * 0.037, gw);
      vec4 mid = tri(vRest * 0.23 + 0.37, gw);
      vec4 fine = tri(shifted * 1.25 + 0.11, gw);
      float wall = 1.0 - smoothstep(0.55, 0.85, abs(up3.y));
      bool turned = vFace.z < 0.0;
      // Le long du mur, et la hauteur ; à plat, simplement x et z.
      vec2 on = mix(vRest.xz, vec2(turned ? vFace.x : dot(vRest.xz, normalize(vec2(-up3.z, up3.x) + 1e-5)), vRest.y), step(0.5, wall));
      float far = max(length(dFdx(vRest)), length(dFdy(vRest)));
      vec2 span = abs(vFace.zw);
      float edge = turned ? min(vFace.y, span.y - vFace.y) : min(min(vFace.x, span.x - vFace.x), min(vFace.y, span.y - vFace.y));
      float below = span.y - vFace.y;
      vec2 run = texture2D(uDetail, vec2(on.x * 0.31, on.y * 0.013)).rg * 0.6 + texture2D(uDetail, vec2(on.x * 0.93 + 0.4, on.y * 0.03)).rg * 0.4;
      float drip = smoothstep(0.42, 0.72, run.x) * wall;
      float hollow = texture(uHollow, (vRest + up3 * 0.75 - uHollowMin) / uHollowSize).r;
      hollow = mix(hollow, 0.9, vHurt.y);
      float open = clamp(hollow, 0.0, 1.0);
      // Le sable posé dessus vient d'ici : blanc sur le sel, roux dans les hautes dunes, noir à la Casse.
      vec3 loose = sandAt(vStands.xz, vLie) * 0.92;

      vec3 base = vTint * (0.9 + 0.2 * luck);
      vec3 coat = base; float rough = 0.92; float metal = 0.0; float high = 0.0; vec2 lean = vec2(0.0);
      // Rouille d'années de désert : calamine violette, brun terne, et l'orange seulement là où elle vient de se faire.
      vec3 rust = mix(vec3(0.046, 0.03, 0.026), vec3(0.108, 0.06, 0.039), smoothstep(0.24, 0.6, fine.a * 0.42 + fine.g * 0.3 + mid.a * 0.28));
      rust = mix(rust, vec3(0.195, 0.1, 0.05), smoothstep(0.52, 0.78, fine.r * 0.45 + mid.g * 0.35 + broad.g * 0.2) * 0.7);
      rust *= 0.82 + 0.4 * broad.r;
      vec3 raw = vec3(0.285, 0.262, 0.232) * (0.72 + 0.35 * fine.g + 0.25 * mid.r);

      if (kind <= 2) {
        // --- Béton coffré : panneaux de 2,5 m sur 1,25, joints, trous de banche ; l'enduit peint s'écaille par-dessus.
        vec2 cell = vec2(2.5, 1.25);
        vec2 panel = on;
        vec2 id = floor(panel / cell);
        vec2 q = panel - id * cell;
        float tone = hash(id + 7.0);
        vec2 off = min(q, cell - q);
        float seen = 1.0 - smoothstep(0.05, 0.4, far);
        float joint = (1.0 - smoothstep(0.012, 0.03 + far, min(off.x, off.y))) * seen * wall;
        vec2 t = abs(abs(q - cell * 0.5) - cell * 0.29);
        float hole = (1.0 - smoothstep(0.028, 0.045 + far * 0.7, length(t))) * (1.0 - smoothstep(0.02, 0.12, far)) * wall;
        float grainy = 0.78 + 0.3 * fine.g + 0.22 * (mid.r - 0.5) + 0.3 * (broad.r - 0.5);
        coat = base * grainy * (0.9 + 0.2 * tone * wall);
        hole *= smoothstep(1.0, 1.6, min(span.x, span.y));
        high = fine.g * 0.004 + fine.a * 0.003 - joint * 0.008 - hole * 0.012;
        coat *= 1.0 - 0.35 * joint - 0.6 * hole;
        float field = mid.r * 0.5 + fine.r * 0.24 + broad.g * 0.26;
        if (kind == 2) {
          // Peinture passée, cloques, plaques tombées : le béton gris dessous.
          float peel = field + (fine.g - 0.5) * 0.09 + (wear - 0.5) * 0.34 + drip * 0.03 + (1.0 - smoothstep(0.0, 0.35, edge)) * 0.07;
          float soft = 0.008 + fwidth(peel) * 0.7;
          float gone = smoothstep(0.585 - soft, 0.585 + soft, peel);
          float lip = smoothstep(0.55, 0.585, peel) * (1.0 - gone);
          vec3 paint = mix(base, vec3(dot(base, vec3(0.33))), 0.18 + 0.25 * broad.a) * (0.8 + 0.3 * mid.g + 0.12 * fine.g);
          paint *= 1.0 - 0.3 * lip;
          coat = mix(paint, raw * (0.82 + 0.3 * tone), gone);
          high = mix(0.006 + fine.g * 0.0015, fine.g * 0.005, gone);
          rough = mix(0.8, 0.95, gone);
        }
        // La pièce a brûlé : la suie est montée du dessous de chaque ouverture, en langues.
        if (kind == 2 && knob > 0.05) {
          float soot = smoothstep(0.25, 0.75, vFace.y / max(span.y, 0.1) * 0.5 + 0.3 * mid.g + 0.35 * run.x) * knob * wall;
          coat = mix(coat, vec3(0.026, 0.023, 0.021) + 0.03 * fine.g, soot * 0.9);
          rough = mix(rough, 0.97, soot);
        }
        // Éclats : l'enrobage a sauté, les aciers dessous rouillent.
        float spall = field + (wear - 0.5) * 0.3 + (1.0 - smoothstep(0.0, 0.3, edge)) * 0.12;
        float bare = smoothstep(0.715, 0.735 + fwidth(spall), spall) * (1.0 - 0.6 * smoothstep(0.5, 0.95, up3.y));
        vec3 stone = mix(vec3(0.36, 0.31, 0.25), vec3(0.17, 0.15, 0.13), smoothstep(0.35, 0.65, fine.a)) * (0.8 + 0.5 * fine.g);
        // Un fer sur deux a disparu, les autres ne suivent pas tout à fait la règle.
        vec2 rods = on / vec2(0.19, 0.42) + (mid.rg - 0.5) * 0.25;
        vec2 kept = step(vec2(0.45), vec2(hash(vec2(floor(rods.x), 3.0 + luck)), hash(vec2(floor(rods.y), 11.0 + luck))));
        vec2 gapTo = abs(fract(rods) - 0.5) * vec2(0.19, 0.42);
        vec2 rod = (1.0 - smoothstep(vec2(0.007), vec2(0.012 + far), gapTo)) * kept;
        float bar = max(rod.x, rod.y) * (1.0 - smoothstep(0.02, 0.1, far));
        coat = mix(coat, mix(stone, rust * 1.2, bar * 0.9), bare);
        high -= smoothstep(0.69, 0.79, spall) * 0.02 * (1.0 - bar * 0.6 * bare);
        // L'eau ne coule que là où elle trouve un passage : une coulure ici, rien sur trois mètres, puis deux ensemble.
        float way = smoothstep(0.5, 0.74, texture2D(uDetail, vec2(on.x * 0.057 + luck * 1.7, on.y * 0.004)).r);
        float thin = smoothstep(0.46, 0.74, texture2D(uDetail, vec2(on.x * 0.72, on.y * 0.011 + luck)).g);
        float weep = way * (0.35 + 0.65 * thin) * exp(-below / (0.7 + 3.2 * way * broad.g));
        coat = mix(coat, coat * vec3(0.4, 0.385, 0.37), weep * 0.8 * wall);
        // Crasse générale : plus sombre en bas des grandes faces, lavée sous les appuis.
        coat *= 0.86 + 0.22 * smoothstep(0.3, 0.7, broad.g * 0.6 + mid.g * 0.4);
        float tear = way * smoothstep(0.62, 0.8, texture2D(uDetail, vec2(on.x * 1.3 + 0.7, on.y * 0.02 + 0.37)).g) * wall;
        coat = mix(coat, vec3(0.17, 0.085, 0.045), max(tear * 0.5 * smoothstep(0.2, 0.6, wear), 0.3 * bare * (1.0 - bar)));
        // Arête ébréchée, plus claire.
        float nick = (1.0 - smoothstep(0.0, 0.05 + 0.1 * mid.g, edge)) * smoothstep(0.45, 0.6, fine.r * 0.6 + mid.r * 0.4);
        coat = mix(coat, vec3(0.42, 0.37, 0.31), nick * 0.55);
      } else if (kind == 3) {
        // --- Brique : 22 cm sur 7, joints creux ; de loin, il n'en reste que la teinte. Un rang sur six est posé en bout.
        vec2 brick = vec2(0.235, 0.078);
        vec2 laid = on + (mid.rg - 0.5) * vec2(0.012, 0.016);
        float row = floor(laid.y / brick.y);
        if (mod(row, 6.0) < 0.5) brick.x *= 0.5;
        vec2 p = vec2(laid.x + mod(row, 2.0) * brick.x * 0.5, laid.y);
        vec2 id = floor(p / brick);
        vec2 q = p - id * brick;
        float close = 1.0 - smoothstep(0.012, 0.05, far);
        float apart = 1.0 - smoothstep(0.03, 0.1, far);
        float tone = mix(0.5, hash(id), apart);
        float hue = mix(0.5, hash(id + 41.0), apart);
        float plenty = (wear - 0.5) * 0.3;
        vec2 off = min(q, brick - q);
        // Coins mangés : le bord de chaque brique ondule, et le sable a creusé le joint.
        float bitten = min(off.x, off.y) - (fine.r - 0.45) * 0.007;
        float mortar = 1.0 - smoothstep(0.003, 0.0085 + far * 0.5, bitten);
        float scoured = smoothstep(0.42, 0.66, mid.a * 0.5 + broad.r * 0.5);
        // La terre n'est jamais deux fois la même : brun violet, rouge éteint, jaune sale, et des briques trop cuites, presque noires.
        vec3 clay = mix(base * vec3(0.72, 0.68, 0.84), base * vec3(1.12, 1.22, 1.22), smoothstep(0.15, 0.85, hue));
        clay = mix(clay, vec3(0.27, 0.2, 0.135), step(0.86, hue) * 0.6);
        clay = mix(clay, vec3(0.062, 0.048, 0.046), step(0.9, tone) * 0.8);
        clay = mix(clay, vec3(dot(clay, vec3(0.33))), 0.2);
        clay *= (0.58 + 0.55 * fract(tone * 5.7)) * (0.74 + 0.5 * fine.g);
        // Des briques parties : un trou noir, le sable au fond.
        float out3 = step(0.986 - 0.05 * smoothstep(0.5, 0.75, broad.g) - 0.03 * wear, hash(id + 17.0)) * apart;
        vec3 lime = mix(vec3(0.255, 0.22, 0.18), vec3(0.085, 0.07, 0.06), scoured * 0.75) * (0.8 + 0.3 * fine.g);
        coat = mix(clay, lime, mix(0.17, mortar, close));
        coat = mix(coat, vec3(0.022, 0.018, 0.016) + loose * 0.3 * (1.0 - smoothstep(0.0, 0.03, q.y)), out3 * (1.0 - mortar));
        // Face éclatée par le gel et le sel : terre pâle, sans relief de joint.
        float lost = smoothstep(0.61, 0.66, mid.r * 0.6 + broad.g * 0.4 + plenty);
        coat = mix(coat, base * vec3(1.0, 1.08, 1.1) * (0.7 + 0.5 * fine.g), lost * 0.45);
        // L'enduit : il en reste des plaques, avec leur bord épais et l'ombre dessous.
        float coatLine = broad.r * 0.48 + mid.g * 0.34 + fine.r * 0.12;
        float edgeSoft = 0.004 + fwidth(coatLine) * 0.7;
        float plaster = smoothstep(0.575 - edgeSoft, 0.575 + edgeSoft, coatLine) * wall;
        float lipShade = smoothstep(0.545, 0.575, coatLine) * (1.0 - plaster) * wall;
        vec3 render = mix(vec3(0.22, 0.195, 0.16), vec3(0.315, 0.28, 0.23), broad.a) * (0.72 + 0.3 * fine.g + 0.25 * (mid.r - 0.5));
        coat *= 1.0 - 0.4 * lipShade;
        coat = mix(coat, render, plaster);
        // Salpêtre blanc, suie noire, et la rouille des fers et des appuis qui pleure dessous.
        coat = mix(coat, vec3(0.4, 0.37, 0.33), smoothstep(0.6, 0.78, broad.r * 0.5 + mid.g * 0.5) * 0.28 * wall * (1.0 - plaster));
        float way = smoothstep(0.45, 0.68, texture2D(uDetail, vec2(on.x * 0.11 + luck, on.y * 0.004)).r);
        float thin = smoothstep(0.46, 0.72, texture2D(uDetail, vec2(on.x * 0.9, on.y * 0.012 + luck)).g);
        float weep = way * (0.3 + 0.7 * thin) * exp(-below / (0.5 + 2.6 * way * broad.g)) * wall;
        coat = mix(coat, vec3(0.1, 0.05, 0.028), weep * 0.72);
        coat *= 1.0 - 0.44 * smoothstep(0.35, 0.9, drip * exp(-below / 3.5) + knob * smoothstep(0.35, 0.7, run.x));
        coat *= 0.84 + 0.26 * smoothstep(0.3, 0.7, broad.g * 0.6 + mid.g * 0.4);
        high = (-mortar * (0.007 + 0.011 * scoured) + (tone - 0.5) * 0.006 - out3 * (1.0 - mortar) * 0.045) * close + fine.g * 0.003 - lost * 0.012;
        high = mix(high, 0.02 + fine.g * 0.003, plaster);
      } else if (kind == 4 || kind == 5) {
        // --- Acier et tôle : peinture partie par plaques, rouille franche ; la tôle est ondulée.
        // Une grande face, c'est toujours plusieurs tôles : joints décalés, rivets de part et d'autre, chacune sa teinte.
        vec2 sheet = kind == 5 ? vec2(1.1, 2.2) : vec2(2.6, 1.3);
        vec2 on2 = vFace.xy;
        float row = floor(on2.y / sheet.y);
        on2.x += mod(row, 2.0) * sheet.x * 0.43;
        vec2 id = vec2(floor(on2.x / sheet.x), row);
        vec2 q = on2 - id * sheet;
        vec2 off = min(q, sheet - q);
        float large = smoothstep(1.0, 1.7, min(span.x, span.y));
        float tone = mix(0.5, hash(id + floor(luck * 60.0)), large);
        float seen = large * (1.0 - smoothstep(0.03, 0.3, far));
        float seam = (1.0 - smoothstep(0.004, 0.012 + far * 0.8, min(off.x, off.y))) * seen;
        float stud = 0.0;
        if (kind == 4 && far < 0.03 && large > 0.0) {
          vec2 a = vec2((fract(q.x / 0.13) - 0.5) * 0.13, off.y - 0.05), b = vec2((fract(q.y / 0.13) - 0.5) * 0.13, off.x - 0.05);
          stud = (1.0 - smoothstep(0.011, 0.019 + far, min(length(a), length(b)))) * large * (1.0 - smoothstep(0.012, 0.03, far));
        }
        // La peinture part d'abord des bords, des joints et de ce que l'eau suit ; au milieu des tôles il en reste.
        float lipEdge = 1.0 - smoothstep(0.0, 0.05 + 0.22 * mid.g, edge);
        float lipSeam = (1.0 - smoothstep(0.0, 0.16, min(off.x, off.y))) * large;
        float under = exp(-(sheet.y - q.y) / 0.5) * large;
        float trail = smoothstep(0.42, 0.72, texture2D(uDetail, vec2(on.x * 0.83, on.y * 0.017 + luck)).g) * wall;
        float field = mid.r * 0.36 + fine.r * 0.28 + fine.g * 0.14 + broad.r * 0.22 + (wear - 0.5) * 0.46 + (tone - 0.5) * 0.12 + lipEdge * 0.05 + lipSeam * 0.045 + trail * (0.02 + 0.05 * under);
        float soft = 0.01 + fwidth(field) * 0.7;
        float gone = smoothstep(0.52 - soft, 0.52 + soft, field);
        float primer = smoothstep(0.49 - soft, 0.49 + soft, field) * (1.0 - gone);
        float chalk = 0.2 + 0.35 * broad.a + 0.15 * tone;
        coat = mix(base, vec3(dot(base, vec3(0.33))) * 1.1 + 0.015, chalk) * (0.72 + 0.34 * broad.g + 0.18 * fine.g) * (0.88 + 0.24 * tone);
        coat = mix(coat, vec3(0.15, 0.085, 0.062), primer * 0.7);
        // Ce que les écailles pleurent plus bas.
        coat = mix(coat, vec3(0.13, 0.066, 0.036), trail * smoothstep(0.38, 0.52, field) * 0.6);
        coat = mix(coat, rust * (0.85 + 0.3 * tone), gone);
        coat *= 1.0 - 0.6 * seam;
        coat *= 1.0 - 0.3 * smoothstep(0.0, 1.0, stud) * (1.0 - stud) * 4.0;
        // L'arête polie par le sable accroche la lumière.
        float worn = (1.0 - smoothstep(0.0, 0.012 + 0.02 * mid.g, edge)) * smoothstep(0.4, 0.62, fine.r * 0.5 + mid.r * 0.5) * (1.0 - smoothstep(0.01, 0.06, far));
        coat = mix(coat, vec3(0.3, 0.26, 0.225), worn * 0.55);
        rough = mix(mix(0.52 + 0.22 * mid.g, 0.94, gone), 0.45, worn * 0.6);
        metal = mix(mix(0.05, 0.12, gone), 0.7, worn * 0.6);
        high = -gone * 0.003 - primer * 0.0015 + fine.a * gone * 0.005 - seam * 0.01 + stud * 0.012 + (mid.g - 0.5) * 0.006 * large;
        if (kind == 5) {
          float wave = fract((wall > 0.5 || knob < 0.5 ? on.x : on.y) / 0.24);
          float close = 1.0 - smoothstep(0.05, 0.16, far);
          float ridge = 0.5 - 0.5 * cos(wave * 6.2832);
          high += ridge * 0.04 * close;
          coat *= mix(0.9, 0.78 + 0.22 * ridge, close);
        }
      } else if (kind == 6) {
        // --- Verre d'atelier, gris-vert et sale. On ne voit pas vraiment au travers (tout le bâti est opaque) : la matière peint ce qu'on
        // devinerait derrière, l'ombre de la halle pour l'un, un bout de ciel ou de sable clair pour l'autre.
        vec2 at = vFace.xy; vec2 size = max(span, vec2(0.05));
        float behind = smoothstep(0.55, 1.0, luck + (mid.r - 0.5) * 0.5);
        vec3 seen = mix(vec3(0.014, 0.019, 0.017), mix(loose * 0.5, vec3(0.2, 0.235, 0.24), at.y / size.y), behind * 0.55);
        seen = mix(seen, base * 0.3, 0.45);
        // La poussière : épaisse au bas de chaque carreau et dans ses coins, un voile ailleurs, lavée en rigoles par les rares pluies.
        float heap = at.y / min(size.y, 0.9) + (fine.g - 0.5) * 0.55 + (mid.a - 0.5) * 0.4;
        float dirt = exp(-max(heap, 0.0) * 6.5) * 0.95;
        dirt = max(dirt, (1.0 - smoothstep(0.0, 0.05 + 0.07 * fine.r, edge)) * 0.5);
        float streak = smoothstep(0.42, 0.7, texture2D(uDetail, vec2(at.x * 1.7 + luck * 3.0, at.y * 0.07 + luck)).g);
        dirt = max(dirt, (0.02 + 0.16 * wear + 0.42 * luck * smoothstep(0.42, 0.7, mid.r * 0.6 + broad.g * 0.4)) * (0.5 + 0.8 * fine.g) * (1.0 - 0.5 * streak));
        dirt = clamp(dirt, 0.0, 1.0);
        coat = mix(seen, mix(loose, vec3(0.2, 0.19, 0.15), 0.45) * (0.4 + 0.3 * fine.g), dirt * 0.78);
        rough = mix(0.07 + 0.08 * mid.g, 0.88, smoothstep(0.1, 0.75, dirt)); metal = 0.0;
        // Étoilé : des rayons partis d'un choc, qui accrochent la lumière.
        if (knob > 0.5 && far < 0.05) {
          vec2 from = at - size * vec2(0.3 + 0.4 * fract(luck * 7.3), 0.3 + 0.4 * fract(luck * 13.7));
          float ray = atan(from.y, from.x) * 1.4324 + (mid.g - 0.5) * 0.8 + luck * 9.0;
          float split = abs(fract(ray) - 0.5) * length(from) / 1.4324;
          float star = (1.0 - smoothstep(0.0006, 0.002 + far * 0.8, split)) * step(0.45, hash(vec2(floor(ray), luck * 31.0)));
          coat = mix(coat, vec3(0.25, 0.27, 0.24), star * 0.55); rough = mix(rough, 0.5, star);
        }
      } else if (kind == 16) {
        // --- Coque de cargo après trente ans d'échouage. vFace : mètres depuis la poupe, hauteur sur quille, puis longueur et creux.
        float x = vFace.x; float y = vFace.y; float down = span.y - y;
        // Tôles de bordé : des virures de 2,1 m, des joints décalés, un cordon de soudure.
        float strake = floor(y / 2.1);
        float along = x + mod(strake, 3.0) * 3.1;
        vec2 id = vec2(floor(along / 8.6), strake);
        vec2 q = vec2(along - id.x * 8.6, y - strake * 2.1);
        vec2 off = min(q, vec2(8.6, 2.1) - q);
        float tone = hash(id + 3.0);
        float weld = 1.0 - smoothstep(0.02, 0.05 + far, min(off.x, off.y));
        // La peau de cheval maigre : la tôle s'est creusée entre les membrures, plus ou moins selon la tôle.
        float rib = 0.5 - 0.5 * cos(x / 0.87 * 6.2832);
        float sag = rib * (0.45 + 0.55 * sin(min(1.0, q.y / 2.1) * 3.1416)) * (0.45 + 0.9 * tone) * (0.5 + 0.9 * mid.g);
        // Peinture : bleue ou verte autrefois, farineuse ; sous la flottaison, l'antirouille rouge, pâle et cloqué.
        float line = 0.34 * span.y + (mid.r - 0.5) * 0.25;
        float under = 1.0 - smoothstep(-0.05 - far, 0.05 + far, y - line);
        vec3 top = mix(base, vec3(dot(base, vec3(0.33))) * 1.15 + vec3(0.03, 0.026, 0.02), 0.25 + 0.45 * broad.a + 0.15 * tone) * (0.72 + 0.34 * mid.g + 0.16 * fine.g) * (0.84 + 0.3 * tone);
        vec3 foul = mix(vec3(0.1, 0.034, 0.026), vec3(0.17, 0.078, 0.06), smoothstep(0.3, 0.75, broad.r * 0.5 + mid.g * 0.5)) * (0.7 + 0.5 * fine.g);
        coat = mix(top, foul, under);
        // La mer montait et descendait : trois lignes d'algues sèches et de sel, qui bavent.
        float tide = y - line;
        float bands = exp(-pow((tide - 0.35 + (mid.a - 0.5) * 0.5) / 0.34, 2.0)) + 0.6 * exp(-pow((tide + 0.8 + (mid.a - 0.5) * 0.4) / 0.2, 2.0)) + 0.45 * exp(-pow((tide + 1.7) / 0.16, 2.0));
        coat = mix(coat, mix(vec3(0.255, 0.245, 0.2), vec3(0.1, 0.105, 0.075), step(0.0, tide) * 0.6), clamp(bands, 0.0, 1.0) * (0.3 + 0.55 * fine.g));
        // Coulures : sous chaque dalot, tous les 6,5 m, une langue qui s'élargit ; d'autres au hasard, sous le plat-bord et les soudures.
        float bay = floor(x / 6.5);
        float mouth = (bay + 0.5) * 6.5;
        float strength = hash(vec2(bay, 5.0 + floor(span.x)));
        float from = max(0.0, down - 1.1);
        float wander = (texture2D(uDetail, vec2(x * 0.09, y * 0.05)).r - 0.5) * 0.5 * min(1.0, from * 0.4);
        float wide = 0.3 + 0.085 * from;
        float tongue = exp(-pow((x - mouth + wander) / wide, 2.0)) * step(1.1, down) * exp(-from / (3.5 + 11.0 * strength)) * (0.75 + 0.6 * strength);
        float threads = texture2D(uDetail, vec2(x * 0.75, y * 0.014)).g * 0.6 + texture2D(uDetail, vec2(x * 2.3, y * 0.03 + 0.4)).r * 0.4;
        float spread = smoothstep(0.42, 0.7, texture2D(uDetail, vec2(x * 0.043, y * 0.006)).r);
        float weep = spread * smoothstep(0.4, 0.66, threads) * exp(-down / (3.0 + 9.0 * broad.g));
        float seamRun = smoothstep(0.52, 0.72, threads) * exp(-(2.1 - q.y) / 0.7) * smoothstep(0.35, 0.8, tone);
        float runs = clamp(tongue * (0.55 + 1.0 * smoothstep(0.32, 0.6, threads)) + weep * 0.8 + seamRun * 0.6, 0.0, 1.0);
        // La peinture part par plaques : aux soudures, sur les membrures saillantes, sous les coulures, à la flottaison.
        float field = mid.r * 0.34 + fine.r * 0.2 + broad.r * 0.34 + fine.g * 0.12 + (wear - 0.5) * 0.3 + (tone - 0.5) * 0.12 + weld * 0.07 + (1.0 - rib) * 0.035 + runs * 0.16 + exp(-abs(tide) / 0.8) * 0.05 + 0.05 * smoothstep(0.6, 0.0, down);
        float soft = 0.006 + fwidth(field) * 0.7;
        float gone = smoothstep(0.605 - soft, 0.605 + soft, field);
        float lip = smoothstep(0.565, 0.605, field) * (1.0 - gone);
        vec3 fresh = mix(vec3(0.062, 0.03, 0.018), vec3(0.125, 0.062, 0.032), fine.g);
        coat = mix(coat, coat * 0.6 + vec3(0.05, 0.022, 0.012), lip * 0.7);
        coat = mix(coat, mix(rust * vec3(0.44, 0.5, 0.6), fresh * vec3(0.72, 0.8, 0.95), 0.2 * broad.g + 0.3 * runs), gone);
        coat = mix(coat, fresh * vec3(0.8, 0.86, 1.0) * (0.5 + 0.6 * threads), runs * 0.88);
        coat *= 1.0 - 0.3 * weld * seenFar(far) * (0.4 + 0.6 * hash(id + 9.0));
        rough = mix(0.62 + 0.2 * mid.g, 0.95, max(gone, runs)); metal = 0.06;
        high = (-sag * 0.085 + weld * 0.012 - gone * 0.004 + fine.a * gone * 0.006);
      } else if (kind == 7) {
        // --- Papier peint ou peinture de chambre : rayures, lés décollés, traces de meubles.
        float strip = floor(on.x / 0.53);
        float line = knob > 0.5 ? smoothstep(0.35, 0.4, abs(fract(on.x / 0.177) - 0.5)) : 0.0;
        coat = base * (1.0 - 0.22 * line * (1.0 - smoothstep(0.05, 0.2, far)));
        coat *= 0.75 + 0.35 * mid.g;
        float torn = smoothstep(0.56, 0.58, mid.r * 0.5 + fine.r * 0.15 + hash(vec2(strip, luck * 9.0)) * 0.22 + (wear - 0.5) * 0.3 + 0.08 * drip);
        coat = mix(coat, vec3(0.34, 0.3, 0.25) * (0.75 + 0.4 * fine.g), torn);
        coat *= 1.0 - 0.45 * smoothstep(0.5, 0.9, broad.a * 0.5 + drip * 0.6);
        high = -torn * 0.006;
      } else if (kind == 8) {
        // --- Gravats : béton pilé, plâtre, brique, sable entre les cailloux.
        vec4 lumps = tri(vRest * 0.55, gw);
        float stone = smoothstep(0.42, 0.62, lumps.a * 0.6 + fine.a * 0.5);
        coat = mix(base * 1.05, loose * 0.95, smoothstep(0.35, 0.7, broad.r * 0.5 + mid.r * 0.5));
        coat *= 0.6 + 0.35 * fine.g + 0.45 * stone;
        coat = mix(coat, vec3(0.23, 0.085, 0.05), smoothstep(0.7, 0.74, lumps.g) * knob);
        high = lumps.a * 0.22 + fine.a * 0.07 + fine.g * 0.02;
      } else if (kind == 9) {
        coat = base * (0.65 + 0.5 * fine.g + 0.2 * (mid.r - 0.5));
        coat = mix(coat, vec3(0.2, 0.15, 0.1), smoothstep(0.45, 0.8, mid.g * 0.6 + broad.a * 0.4) * wear);
        high = fine.g * 0.004;
      } else if (kind == 10) {
        // --- Bitume craquelé, bandes blanches passées.
        coat = base * (0.7 + 0.5 * fine.g + 0.25 * (mid.r - 0.5));
        float veins = smoothstep(0.7, 0.76, mid.a);
        coat = mix(coat, vec3(0.03), veins * 0.7);
        high = fine.g * 0.006 - veins * 0.02;
      } else if (kind == 12) {
        // --- Congère : le même sable que la dune, plus sombre au ras des murs.
        vec4 near2 = texture2D(uDetail, vRest.xz * 0.083);
        vec4 grain2 = texture2D(uDetail, vRest.zx * 0.61);
        coat = duneAt(vRest.xz, vLie, length(up3.xz) / max(up3.y, 0.2), length(vViewPosition), lean);
        // Autour d'un métal, la rouille descend dans le sable avec la rosée ; luck dit combien.
        float stain = smoothstep(0.4, 1.0, luck) * smoothstep(0.35, 0.6, near2.r * 0.5 + grain2.g * 0.3 + broad.g * 0.2);
        coat = mix(coat, vec3(0.17, 0.078, 0.04), stain * 0.5);
        // knob : à l’abri d'un mur ou d'un toit.
        coat *= 1.0 - 0.6 * knob;
        rough = 0.96;
      } else if (kind == 13) {
        // --- Bronze et cuivre : brun sombre, mangé de vert-de-gris qui coule, doré sur les arêtes. La teinte donnée est celle du vert.
        // Le bronze reste brun, presque noir ; le vert ne vient que là où l'eau a coulé et sous les moulures, et il est terne.
        float way = smoothstep(0.38, 0.66, texture2D(uDetail, vec2(on.x * 0.11 + luck, on.y * 0.006)).r);
        float thread = smoothstep(0.4, 0.75, texture2D(uDetail, vec2(on.x * 1.1, on.y * 0.022 + luck)).g) * wall;
        float field = mid.r * 0.3 + fine.r * 0.2 + broad.g * 0.2 + fine.g * 0.1 + (wear - 0.5) * 0.5 + way * 0.14 + thread * way * 0.12 + (1.0 - smoothstep(0.0, 0.3, below)) * 0.08;
        float green = smoothstep(0.47, 0.62, field);
        vec3 brown = mix(vec3(0.05, 0.036, 0.026), vec3(0.135, 0.082, 0.046), smoothstep(0.3, 0.7, mid.g * 0.5 + fine.g * 0.5));
        vec3 dull = mix(base * 0.55, mix(base, vec3(0.27, 0.31, 0.265), 0.45), smoothstep(0.35, 0.75, fine.g * 0.5 + mid.a * 0.5));
        coat = mix(brown, dull, green * 0.92);
        // Au bout des coulures, un sel pâle ; dans les creux, la crasse.
        coat = mix(coat, vec3(0.34, 0.37, 0.32), thread * way * smoothstep(0.55, 0.7, field) * 0.35);
        coat = mix(coat, vec3(0.035, 0.03, 0.026), smoothstep(0.58, 0.8, run.x * 0.5 + fine.a * 0.5) * 0.55);
        float worn = (1.0 - smoothstep(0.0, 0.02 + 0.06 * mid.g, edge)) * smoothstep(0.42, 0.62, fine.r * 0.5 + mid.r * 0.5);
        coat = mix(coat, vec3(0.36, 0.215, 0.105), worn * 0.6);
        rough = mix(mix(0.46, 0.92, green), 0.36, worn * 0.6); metal = mix(mix(0.7, 0.04, green), 0.85, worn * 0.6);
        high = green * 0.002 + fine.a * 0.003 + (mid.g - 0.5) * 0.004;
      } else if (kind == 14) {
        // --- Acier passé au feu : paille, violet, bleu, puis la suie ; knob dit jusqu'où.
        float heat = clamp(knob + (mid.r - 0.5) * 0.55 + (fine.r - 0.5) * 0.2, 0.0, 1.0);
        vec3 hue = mix(base, vec3(0.3, 0.175, 0.07), smoothstep(0.08, 0.32, heat));
        hue = mix(hue, vec3(0.16, 0.07, 0.085), smoothstep(0.34, 0.5, heat));
        hue = mix(hue, vec3(0.08, 0.092, 0.15), smoothstep(0.5, 0.68, heat));
        hue = mix(hue, vec3(0.03, 0.028, 0.028), smoothstep(0.74, 0.95, heat));
        coat = hue * (0.65 + 0.6 * fine.g + 0.2 * (broad.g - 0.5));
        float gone = smoothstep(0.55, 0.6, mid.r * 0.5 + fine.r * 0.3 + broad.a * 0.2 + (wear - 0.5) * 0.5 + drip * 0.08);
        coat = mix(coat, rust * 1.1, gone);
        rough = mix(0.42 + 0.25 * mid.g, 0.92, gone); metal = mix(0.7, 0.1, gone);
        high = fine.a * gone * 0.006;
      } else if (kind == 15) {
        // --- Ce qui luit encore au fond : ça respire lentement, et ça s'éteint quand le cœur s'en va.
        float breath = 0.82 + 0.18 * sin(uTime * 1.4 + luck * 6.3) * sin(uTime * 0.53 + vRest.x * 0.2);
        if (knob < 0.12) {
          // L'acide a séché : une croûte de soufre, épaisse, qui ne luit plus que dans ses fentes.
          float crust = smoothstep(0.35, 0.65, mid.r * 0.45 + fine.g * 0.35 + broad.g * 0.2);
          coat = mix(vec3(0.055, 0.05, 0.026), mix(vTint * 0.75, vec3(0.42, 0.37, 0.17), 0.45 * fine.r + 0.3 * mid.g), crust);
          coat = mix(coat, vec3(0.05, 0.036, 0.026), smoothstep(0.5, 0.75, run.x * 0.6 + fine.a * 0.4) * 0.6);
          totalEmissiveRadiance += vTint * 0.5 * breath * vSpark * smoothstep(0.62, 0.8, mid.a) * (1.0 - crust);
          rough = mix(0.35, 0.9, crust); high = crust * 0.03 + fine.a * 0.012;
        } else {
          coat = vec3(0.01);
          totalEmissiveRadiance += vTint * (0.6 + 4.4 * knob) * breath * vSpark * (0.55 + 0.75 * mid.r);
          rough = 0.6;
        }
      } else {
        // --- Carrelage : carreaux de 15 cm, beaucoup de manquants.
        vec2 p = on / 0.15; vec2 id = floor(p); vec2 q = abs(fract(p) - 0.5);
        float gap = smoothstep(0.44, 0.48, max(q.x, q.y)) * (1.0 - smoothstep(0.02, 0.08, far));
        float gone = step(0.62, mid.r * 0.6 + hash(id) * 0.3 + (wear - 0.5) * 0.3);
        coat = mix(base * (0.82 + 0.2 * hash(id + 3.0)), vec3(0.3, 0.27, 0.23), max(gap * 0.6, gone));
        rough = mix(0.3, 0.9, gone); high = -max(gap, gone) * 0.006;
      }

      // --- Fissures : le même réseau partout, qui s'ouvre quand le bâtiment souffre.
      if (vHurt.x > 0.01 && kind != 6 && kind != 8 && kind != 12 && kind != 15) {
        float net = tri(vRest * 0.085 + 0.21, gw).a * 0.72 + mid.a * 0.28;
        // Des éclats partent d'abord : la cassure est fraîche, donc plus claire que la peau du mur.
        if (kind <= 3 || kind == 11) {
          float chipped = broad.a * 0.45 + mid.r * 0.35 + fine.g * 0.2;
          float bared = smoothstep(0.0, 0.05, chipped - 0.86 + 0.24 * vHurt.x);
          coat = mix(coat, kind == 3 ? base * 1.35 + 0.02 : raw * 1.25, bared * 0.85);
          high -= bared * 0.03;
        }
        float reach = 0.9 - 0.11 * vHurt.x;
        float w = 0.02 + fwidth(net) * 0.6;
        float crack = smoothstep(reach, reach + w, net) * smoothstep(0.02, 0.3, vHurt.x);
        coat = mix(coat, coat * 0.16, crack * 0.9);
        high -= crack * 0.05;
      }

      // --- Le sable : sur les plats, au pied des murs, et poussé du côté du vent.
      float lie = smoothstep(0.5, 0.95, up3.y);
      float settled = lie * smoothstep(0.36, 0.62, mid.r * 0.4 + mid.g * 0.3 + broad.r * 0.2 + (1.0 - open) * 0.12 + 0.12 * fine.g);
      float film = smoothstep(0.4, 0.8, mid.r * 0.55 + fine.g * 0.25 + broad.g * 0.2) * 0.16;
      bool still = kind == 12 || kind == 15;
      float sandy = still ? 0.0 : kind == 6 ? 0.0 : max(settled * 0.88, film);
      coat = mix(coat, loose * (0.74 + 0.5 * fine.g), sandy);
      rough = mix(rough, 0.97, sandy); metal *= 1.0 - sandy;
      high = mix(high, fine.g * 0.004, settled * 0.8);
      float over = vStands.y - floorAt(vStands.xz);
      float above = still ? 99.0 : over;
      if (above < 5.0) {
        // Le pied : noyé, puis fouetté par le sable, plus haut du côté du vent.
        vec4 g1 = texture2D(uDetail, vStands.xz * 0.17 + vStands.y * 0.11);
        vec4 g2 = texture2D(uDetail, (vStands.xz + vStands.y * vec2(0.7, -0.4)) * 0.8);
        float ragged = (g1.r - 0.5) * 1.1 + (g2.g - 0.5) * 0.5;
        float face = max(0.0, dot(up3.xz, uWindward));
        vec3 here = loose * 1.087 * (0.8 + 0.2 * g1.g + 0.18 * g2.g);
        float lash = (1.0 - smoothstep(0.0, 1.1 + 2.6 * face, above + ragged * 1.4)) * (0.3 + 0.45 * face) * smoothstep(0.3, 0.62, fine.g * 0.6 + g2.r * 0.4);
        float lip = 0.05 + 0.3 * face + 0.45 * max(0.0, ragged);
        float drowned = 1.0 - smoothstep(lip * 0.5, lip + 0.03 + far, above);
        // L'humidité remonte : le bas des murs est taché.
        coat *= 1.0 - 0.3 * (1.0 - smoothstep(0.1, 1.3, above + ragged)) * wall;
        float cover = max(lash, drowned);
        coat = mix(coat, here, cover);
        rough = mix(rough, 0.97, cover); metal *= 1.0 - cover;
        high = mix(high, g2.g * 0.02 + g1.g * 0.02, drowned);
        coat *= mix(0.62 + 0.38 * up3.y * up3.y, 1.0, smoothstep(0.0, 0.55, above + 0.08));
      }
      diffuseColor.rgb = coat; diffuseColor.a = vFade;
      // Une petite butte (usure nulle) se fond d'après sa vraie hauteur sur la dune : en pente, son bord ne se découpe plus.
      if (kind == 12 && wear < 0.1) diffuseColor.a *= smoothstep(0.0, 0.085, over + (texture2D(uDetail, vStands.xz * 0.7).g - 0.5) * 0.09);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.08, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(metal, 0.0, 1.0);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = relief(-vViewPosition, normal, high, 1.0 - smoothstep(0.04, 0.5, far));\nnormal = normalize(normal - (viewMatrix * vec4(lean.x, 0.0, lean.y, 0.0)).xyz * max(up3.y, 0.0));')
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      float dim = mix(0.07, 1.0, open * open);
      reflectedLight.indirectDiffuse *= dim;
      // Un carreau renvoie le ciel, même devant une halle noire.
      reflectedLight.indirectSpecular *= kind == 6 ? 0.6 + 1.6 * dim : dim;
      float reachable = smoothstep(0.1, 0.42, open) * sunAt(vStands.xz, over);
      reflectedLight.directDiffuse *= reachable; reflectedLight.directSpecular *= reachable;`);
};

/** Un volume uniforme : tout est à l'air libre. */
export function openAir() {
  const t = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
  t.format = THREE.RedFormat;
  t.needsUpdate = true;
  return t;
}

export interface Matter extends THREE.MeshStandardMaterial {
  hollow: { uHollow: { value: THREE.Data3DTexture }; uHollowMin: { value: THREE.Vector3 }; uHollowSize: { value: THREE.Vector3 }; uWindward: { value: THREE.Vector2 }; /** 1 : dessiné à même le sol, comme une congère. */ uOnGround: { value: number } };
}

/** Une matière par bâtiment : même programme, mais chacun sa carte des recoins sombres. */
export function matter(): Matter {
  const material = new THREE.MeshStandardMaterial() as Matter;
  material.hollow = { uHollow: { value: openAir() }, uHollowMin: { value: new THREE.Vector3() }, uHollowSize: { value: new THREE.Vector3(1, 1, 1) }, uWindward: { value: WIND.clone().negate() }, uOnGround: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, material.hollow, groundUniforms);
    shade(shader);
  };
  return weathered(material, 'bati');
}
