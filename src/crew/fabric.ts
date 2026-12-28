import * as THREE from 'three';
import { FACES, grit, gritLoom } from '../materials';
import { isThin, translucent } from '../translucent';

// La toile, le cuir, la peau, le bois, la corde : tout ce que les gens portent et tiennent, calculé dans le shader, sans dépliage.
// Ces matières ont un numéro négatif dans `aSurf.x` : la matière des machines (materials.ts) les prend pour de la toile unie si l'on
// n'ajoute rien, et le métal des gens reste exactement celui des machines.

/** Numéros des matières souples, et des deux métaux vus de très près. */
export const FAB = { toile: -1, cuir: -2, peau: -3, bois: -4, corde: -5, laine: -6, verre: -7, acier: -8, laiton: -9 } as const;

/**
 * Ce qui se calcule après la matière des machines, et la remplace.
 * aSurf = (matière, usure de ce point, lumière ambiante, axe du fil du bois), aEdge = (autour, le long) pour la corde.
 * Pour la peau, l'usure dit la finesse : 0 la joue, 1 l'oreille, que le soleil traverse (translucent.ts).
 */
const COLOR = /* glsl */ `
  int fab = int(floor(0.5 - vSurf.x));
  float fabRough = 0.9;
  float fabMetal = 0.0;
  float fabTall = 0.0;
  float fabFar = 1.0;
  if (fab > 0) {
    #ifdef HANDS
      vec3 fp = vLp * float(HANDS);
    #else
      vec3 fp = vLp;
    #endif
    vec3 ink = diffuse * vColor.rgb;
    vec3 fn = normalize(vLn);
    vec3 fw = pow(abs(fn), vec3(4.0));
    fw /= fw.x + fw.y + fw.z;
    // Mètres par pixel : le fil de la toile s'efface avant de grésiller.
    vec3 wide = fwidth(fp);
    float grain = max(wide.x, max(wide.y, wide.z));
    fabFar = 1.0 - smoothstep(0.0012, 0.009, grain);
    vec4 big = weft(fp * 0.61 + 0.23, fw);
    vec4 mid = uPlain > 0.5 ? big : weft(fp * 2.7 + 0.37, fw);
    vec4 tiny = uPlain > 0.5 ? big : weft(fp * 8.3 + 0.11, fw);
    vec2 face = fw.y > max(fw.x, fw.z) ? fp.xz : fw.x > fw.z ? fp.zy : fp.xy;
    float wear = vSurf.y;
    float shade = vSurf.z;
    float rise = normalize(vLn).y;
    #ifdef FLAT_SHADED
      float rim = 0.0;
    #else
      float rim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 3.0);
    #endif
    if (fab == 1 || fab == 6) {
      // Toile forte ou gros drap : le fil, les plis, le soleil qui passe la couleur, le gras et la poussière.
      float pitch = fab == 1 ? 0.0021 : 0.0042;
      vec2 th = face * 6.2832 / pitch;
      float knit = fab == 1 ? sin(th.x + th.y) * 0.65 + sin(th.x - th.y) * 0.35 : sin(th.x) * sin(th.y) * 0.5 + (tiny.g - 0.5) * 1.6;
      knit *= 1.0 - smoothstep(0.22, 0.6, grain / pitch);
      float crease = smoothstep(0.62, 0.95, mid.a) * 0.6 + smoothstep(0.7, 0.98, big.a) * 0.6;
      fabTall = knit * 0.00016 + (mid.r - 0.5) * 0.0038 - crease * 0.0016 + (tiny.g - 0.5) * 0.0007;
      ink *= 0.74 + 0.34 * mid.g + 0.24 * tiny.g + 0.1 * knit;
      float pale = dot(ink, vec3(0.3, 0.5, 0.2));
      ink = mix(ink, vec3(pale) * vec3(1.28, 1.2, 1.06) + 0.012, clamp(0.1 + 0.34 * big.r * smoothstep(-0.2, 0.9, rise) + wear * 0.3, 0.0, 0.5));
      ink = mix(ink, ink * vec3(0.36, 0.33, 0.31), smoothstep(0.56, 0.74, big.g * 0.55 + mid.r * 0.45) * 0.62);
      ink *= 1.0 - 0.3 * crease * fabFar;
      float dust = clamp(smoothstep(0.42, 0.9, mid.r * 0.5 + tiny.g * 0.2 + smoothstep(-0.1, 1.0, rise) * 0.38) * 0.5 + (1.0 - shade) * 0.16, 0.0, 0.6);
      ink = mix(ink, vec3(0.3, 0.215, 0.135) * (0.75 + 0.4 * tiny.g), dust);
      ink *= 1.0 + (fab == 6 ? 0.9 : 0.5) * rim;
      fabRough = 0.94;
    } else if (fab == 2) {
      // Cuir : craquelé dans les plis, poli et clair là où ça frotte, gras ailleurs.
      vec4 pore = uPlain > 0.5 ? big : weft(fp * 19.0 + 0.7, fw);
      float net = smoothstep(0.7, 0.95, mid.a) * 0.8 + smoothstep(0.72, 0.95, tiny.a) * 0.7;
      float rub = smoothstep(0.5, 0.84, wear * 0.8 + mid.r * 0.4 + tiny.r * 0.22);
      fabTall = -net * 0.0009 + (pore.g - 0.5) * 0.0003 - smoothstep(0.7, 0.95, pore.a) * 0.00018 + (mid.r - 0.5) * 0.006 + (tiny.r - 0.5) * 0.0011;
      ink *= 0.55 + 0.62 * mid.g + 0.3 * tiny.r + 0.16 * (pore.g - 0.5);
      ink = mix(ink, ink * 1.55 + vec3(0.05, 0.033, 0.02), rub * 0.7);
      ink *= 1.0 - 0.5 * net * fabFar;
      ink = mix(ink, vec3(0.25, 0.175, 0.11), smoothstep(0.5, 0.92, mid.g * 0.42 + tiny.g * 0.2 + smoothstep(-0.2, 1.0, rise) * 0.36) * 0.36);
      ink = mix(ink, ink + vec3(0.09, 0.065, 0.045), tiny.b * 0.5 * fabFar);
      fabRough = clamp(0.58 - 0.17 * rub + 0.26 * net + 0.25 * (mid.g - 0.4), 0.3, 0.95);
    } else if (fab == 3) {
      // Peau tannée : pores, rougeurs, crasse dans les rides.
      float line = smoothstep(0.74, 0.96, tiny.a);
      fabTall = (tiny.g - 0.5) * 0.0005 - line * 0.0004;
      ink *= 0.84 + 0.34 * tiny.g;
      ink = mix(ink, ink * vec3(1.12, 0.82, 0.74), smoothstep(0.45, 0.75, mid.r) * 0.4);
      // Le hâle : des mois de soleil et de suie, plus sombre là où ça prend le jour.
      ink *= mix(vec3(0.88, 0.86, 0.84), vec3(0.72, 0.68, 0.62), smoothstep(0.3, 0.7, big.r));
      ink = mix(ink, vec3(0.05, 0.036, 0.027), clamp(smoothstep(0.5, 0.78, big.g * 0.4 + mid.r * 0.6) * 0.55 + line * 0.3 * fabFar, 0.0, 0.75));
      ink += vec3(0.05, 0.014, 0.006) * rim;
      fabRough = 0.6 + 0.2 * (mid.g - 0.5);
    } else if (fab == 4) {
      // Bois : le fil suit le manche, les veines, le gris du soleil, le noir des mains.
      vec3 bp = vSurf.w > 1.5 ? fp.yzx : vSurf.w > 0.5 ? fp.xzy : fp.xyz;
      vec4 vein = texture2D(uDetail, vec2((bp.x * 1.3 + bp.y) * 3.4, bp.z * 0.19));
      vec4 fibre = texture2D(uDetail, vec2((bp.x - bp.y * 1.2) * 11.0, bp.z * 0.52));
      float ring = smoothstep(0.4, 0.62, vein.r) * (1.0 - smoothstep(0.62, 0.74, vein.r));
      float split = smoothstep(0.82, 0.97, fibre.a);
      fabTall = fibre.r * 0.0011 - split * 0.0016 - ring * 0.0004;
      ink *= 0.62 + 0.62 * fibre.g + 0.2 * vein.g;
      ink = mix(ink, ink * vec3(0.5, 0.42, 0.36), ring * 0.7);
      ink = mix(ink, vec3(dot(ink, vec3(0.33))) * vec3(1.12, 1.08, 1.0) + 0.02, 0.32 * (1.0 - wear) * smoothstep(0.3, 0.7, big.r));
      ink *= 1.0 - 0.7 * split * fabFar;
      ink = mix(ink, ink * vec3(0.45, 0.4, 0.37), smoothstep(0.55, 0.8, mid.g * 0.5 + big.r * 0.5) * 0.6);
      ink = mix(ink, ink * 1.5 + 0.03, tiny.b * 0.4 * fabFar);
      ink = mix(ink, ink * vec3(0.4, 0.32, 0.27), smoothstep(0.45, 0.85, wear) * (0.45 + 0.5 * mid.r));
      fabRough = mix(0.86, 0.42, wear) + 0.12 * (fibre.g - 0.5);
    } else if (fab == 5) {
      // Corde : trois torons qui tournent, et des brins qui dépassent.
      float girth = max(abs(vEdge.z), 1e-4);
      float turn = vEdge.x / girth;
      float lay = fract(turn * 3.0 + vEdge.y / (girth * 0.62));
      float strand = sqrt(max(0.0, 1.0 - pow(lay * 2.0 - 1.0, 2.0)));
      float seen = 1.0 - smoothstep(0.12, 0.45, grain / girth);
      float hair = sin((turn * 3.0 - vEdge.y / (girth * 0.62) * 0.4) * 44.0) * seen;
      fabTall = (strand * girth * 0.055 + hair * 0.00025) * seen;
      ink *= mix(0.8, 0.3 + 0.75 * strand, seen) * (0.8 + 0.3 * tiny.g + 0.08 * hair);
      ink = mix(ink, vec3(0.05, 0.04, 0.032), smoothstep(0.55, 0.8, mid.r) * 0.6);
      fabRough = 0.95;
    } else if (fab == 7) {
      // Verre fumé, rayé, un voile de poussière : il renvoie le ciel.
      float veil = smoothstep(0.4, 0.9, mid.r * 0.7 + rise * 0.3);
      ink = mix(ink, vec3(0.24, 0.18, 0.12), veil * 0.22) + tiny.b * 0.05 * fabFar;
      fabRough = 0.07 + 0.3 * veil + 0.2 * tiny.b;
      fabMetal = 0.25;
    } else if (fab == 8) {
      // Acier travaillé : bruni, martelé, piqué ; nu et brillant où l'on frotte et où l'on frappe.
      float bare = wear + (mid.r - 0.5) * 0.5 + (tiny.r - 0.5) * 0.45 + tiny.b * 0.16;
      float soft = 0.07 + fwidth(bare);
      bare = smoothstep(0.5 - soft, 0.5 + soft, bare);
      float pit = smoothstep(0.72, 0.95, tiny.a) * (1.0 - bare * 0.6);
      float rust = smoothstep(0.6, 0.78, mid.g * 0.45 + big.r * 0.3 + (1.0 - shade) * 0.5 + tiny.a * 0.12) * (1.0 - bare);
      fabTall = (mid.r - 0.5) * 0.0012 - pit * 0.00045 - tiny.b * 0.0002 + bare * -0.0001;
      ink *= 0.72 + 0.4 * tiny.g + 0.2 * mid.g;
      ink = mix(ink, vec3(0.29, 0.28, 0.27) * (0.7 + 0.45 * tiny.g), bare * 0.92);
      ink = mix(ink, mix(vec3(0.075, 0.032, 0.018), vec3(0.21, 0.095, 0.042), tiny.g), rust * 0.85);
      ink += tiny.b * 0.14 * fabFar;
      fabRough = clamp(mix(0.5, 0.47, bare) + 0.24 * (mid.g - 0.4) + pit * 0.2 + rust * 0.4 - tiny.b * 0.05, 0.34, 0.95);
      fabMetal = mix(0.82, 1.0, bare) * (1.0 - rust * 0.9);
    } else {
      // Laiton tenu en main : brun, l'or sur les arêtes, vert dans les creux.
      float gold = smoothstep(0.35, 0.75, wear * 0.8 + mid.r * 0.4 + (tiny.g - 0.5) * 0.3);
      fabTall = (tiny.g - 0.5) * 0.0003 - tiny.b * 0.00015;
      ink = mix(ink * vec3(0.4, 0.31, 0.22), ink * 1.35, gold) * (0.8 + 0.35 * tiny.g);
      ink = mix(ink, vec3(0.09, 0.15, 0.1), smoothstep(0.55, 0.8, mid.a * 0.4 + (1.0 - shade) * 0.6) * 0.5);
      fabRough = mix(0.58, 0.38, gold) + 0.15 * tiny.b;
      fabMetal = 0.94;
    }
    diffuseColor.rgb = ink * mix(0.5, 1.0, shade);
  }
`;

const FRAME = /* glsl */ `
${FACES}
vec4 weft(vec3 p, vec3 w) { return faces(uDetail, p, w); }
vec3 embossed(vec3 pos, vec3 n, float h, float amount) {
  vec3 sx = dFdx(pos);
  vec3 sy = dFdy(pos);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - amount * g);
}
`;

/** Ajoute ces matières à celle des machines. */
export function clothed<T extends THREE.Material>(material: T, key: string): T {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    // Avant elle : ses morceaux de shader remplacent les mêmes repères, les nôtres doivent rester juste après.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `${COLOR}\n#include <roughnessmap_fragment>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (fab > 0) {
        #ifdef HANDS
          fabTall /= float(HANDS);
        #endif
        normal = uPlain > 0.5 ? nonPerturbedNormal : embossed(-vViewPosition, nonPerturbedNormal, fabTall, fabFar);
      }`)
      .replace('#include <lights_physical_fragment>', 'if (fab > 0) { roughnessFactor = fabRough; metalnessFactor = fabMetal; }\n#include <lights_physical_fragment>');
    before.call(material, shader, renderer);
    // Un vêtement a un corps derrière lui : on ne lui passe que sa propre épaisseur. Une voile est seule dans le vent, et immense.
    translucent(shader, `if (fab == 3) { softKind = 1; softThin = clamp(vSurf.y, 0.0, 1.0); }
      else if (${isThin('vSurf.x')}) { softKind = 2; softThin = fab > 0 ? 0.015 : 0.16; softFlow = fab > 0 ? 0.65 : 0.75; }`);
    if (!shader.fragmentShader.includes('vec4 weft(')) shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${FRAME}\nvoid main() {`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// Les gens du bord sont tissés avec la ferraille de leur machine (loom.ts) : sa matière doit connaître la leur.
clothed(grit, 'grit-etoffe');
clothed(gritLoom, 'grit-loom-etoffe');

/** Celle des mains, vues à la première personne : `grain` rend aux mètres leur vraie taille, car on les dessine petites, près de l'œil. */
export function handStuff(grain: number) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  m.onBeforeCompile = grit.onBeforeCompile;
  m.defines = { ...m.defines, HANDS: grain.toFixed(2) };
  m.customProgramCacheKey = () => `mains-${grain}`;
  return m;
}
