import type * as THREE from 'three';

// La lumière qui entre dans la matière et en ressort, calculée dans le shader de chaque matière, sans passe d'écran.
// - La peau : la lumière s'y étale, le rouge plus loin que le vert et le bleu. Le bord d'ombre rougit doucement, et ce qui est mince
//   (oreilles, narines, doigts) s'allume quand le soleil est derrière.
// - La toile : le soleil de l'autre côté passe au travers, teint par elle, avec l'ombre portée de ce qui la cache.
// Tout ce qui est au soleil relit sa carte d'ombres une fois, d'un peu plus près de lui : la matière ne se fait plus d'ombre à elle-même
// sur son épaisseur, mais une coque de fonte devant elle la cache toujours. En qualité simplifiée (`uPlain`), rien de tout cela.

/** Ajouté à la finition d'un sommet (`aSurf.x`, un entier), dans son sens : cette toile est mince, le jour passe au travers. */
export const THIN = 0.25;
/** 1 : allumé, 0 : éteint, sans rien recompiler. Pour comparer. */
export const soft = { value: 1 };
/** À lire dans le shader. Une finition interpolée tombe à un cheveu de son entier : on vise le quart, pas « plus que zéro ». */
export const isThin = (surf: string) => `abs(fract(abs(${surf})) - ${THIN}) < 0.1`;

const PARS = /* glsl */ `
uniform float uSoft;
/** 0 : rien ne passe ; 1 : peau ; 2 : toile. */
int softKind = 0;
/** Peau : 0 la joue, 1 l'oreille. Toile : l'épaisseur du doute, en mètres, quand on relit la carte d'ombres. */
float softThin = 0.0;
/** Toile : ce qu'il en passe. */
float softFlow = 1.0;
/** Lambert dont le bord s'étale de \`w\` ; il ne rend pas plus de lumière qu'il n'en reçoit. */
vec3 softEdge(float c, vec3 w) {
  vec3 w2 = w * w;
  return 0.5 * (c + sqrt(c * c + w2)) / (1.0 + w2 * (0.5 - log(0.5 * w)));
}
vec3 softSpread() { return mix(vec3(0.17, 0.065, 0.038), vec3(0.3, 0.13, 0.08), softThin); }
void RE_Direct_Soft(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
  vec3 before = reflectedLight.directDiffuse;
  RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  if (softKind != 1) return;
  reflectedLight.directDiffuse = before;
  #if NUM_DIR_LIGHTS > 0
    // Le soleil est repris plus bas, avec son ombre à lui.
    if (dot(directLight.direction, directionalLights[0].direction) > 0.99999) return;
  #endif
  reflectedLight.directDiffuse += directLight.color * softEdge(dot(geometryNormal, directLight.direction), softSpread()) * BRDF_Lambert(material.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Soft
#if NUM_DIR_LIGHTS > 0
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
    /** L'ombre du soleil pour un point avancé de \`by\` mètres vers lui. */
    float sunThrough(float by) {
      mat4 m = directionalShadowMatrix[0];
      DirectionalLightShadow s = directionalLightShadows[0];
      return receiveShadow ? getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, s.shadowBias - by * length(vec3(m[0].z, m[1].z, m[2].z)), s.shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
    }
    #define SOFT_BIAS directionalLightShadows[0].shadowNormalBias
  #else
    float sunThrough(float by) { return 1.0; }
    #define SOFT_BIAS 0.0
  #endif
  vec3 softSun(vec3 n, vec3 view, vec3 ink) {
    vec3 sun = directionalLights[0].direction;
    float c = dot(n, sun);
    bool cloth = softKind == 2;
    // La toile s'allume quand le soleil la frappe de l'autre côté.
    float back = clamp((0.12 - c) / 1.12, 0.0, 1.0);
    vec3 out3 = vec3(0.0);
    if (!cloth || back > 0.0) {
      // Le point a été écarté le long de sa normale, donc loin du soleil : de biais, ça fait vite un demi-mètre pour une voile.
      float lit = sunThrough(cloth ? softThin + min(SOFT_BIAS / max(-c, 0.25), softThin * 4.0) : 0.03);
      if (cloth) {
        float toward = max(dot(-view, sun), 0.0);
        // La lumière traverse la teinture au lieu de rebondir dessus : la couleur sort plus franche, jamais délavée.
        // Et plus on regarde vers le soleil, plus il en vient.
        vec3 dye = mix(ink, ink * ink / max(max(ink.r, ink.g), max(ink.b, 0.02)), 0.15);
        // Le soleil est très jaune : pris tel quel, il ferait d'un étendard sarcelle un drapeau vert. On garde la couleur du camp.
        dye *= mix(vec3(1.0), vec3(max(max(directionalLights[0].color.r, directionalLights[0].color.g), directionalLights[0].color.b)) / max(directionalLights[0].color, vec3(1e-3)), 0.6 * smoothstep(0.0, 0.1, ink.b - ink.r));
        out3 = lit * softFlow * back * dye * (0.4 + 0.22 * toward * toward * toward);
      } else {
        // Dans la pénombre aussi, le rouge va plus loin que le reste.
        vec3 edge = lit + lit * (1.0 - lit) * vec3(0.4, 0.0, -0.1);
        vec3 through = vec3(0.14, 0.055, 0.03) * softThin * softThin * clamp(0.15 - c, 0.0, 1.0);
        out3 = edge * (softEdge(c, softSpread()) * ink + through * (0.04 + 0.8 * ink));
      }
    }
    return out3 * directionalLights[0].color * RECIPROCAL_PI;
  }
#endif
`;

/** Ajoute tout cela à une matière éclairée. `setup` : du shader qui règle `softKind`, `softThin` et `softFlow` ; il n'est lu qu'en belle qualité. */
export function translucent(shader: THREE.WebGLProgramParametersWithUniforms, setup: string) {
  shader.uniforms.uSoft = soft;
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${PARS}`)
    .replace('#include <lights_fragment_begin>', /* glsl */ `if (uPlain < 0.5 && uSoft > 0.5) { ${setup} }
      #include <lights_fragment_begin>
      #if NUM_DIR_LIGHTS > 0
        if (softKind > 0) reflectedLight.directDiffuse += softSun(geometryNormal, geometryViewDir, material.diffuseContribution);
      #endif`);
}
