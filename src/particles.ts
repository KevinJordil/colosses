import * as THREE from 'three';
import { bake } from './baker';
import { Blaze } from './blaze';
import { air, DUST, OVERLAY, WIND } from './materials';
import { seeded } from './random';
import { heightAt } from './relief';
import { BEHIND, gauge, light, soft, entrust, SUNLIT, world } from './haze';
import { Tremor } from './tremor';

/**
 * Fumée, poussière qui rampe, flamme, étincelle, éclair de bouche, boule de feu qui se change en suie.
 * Et, quand la passe des fumées tourne (haze.ts) : gravillon ou éclat de tôle, braise qui monte et tourne avec l'air.
 */
const SMOKE = 0, SAND = 1, FLAME = 2, SPARK = 3, FLASH = 4, BALL = 5, GRIT = 6, EMBER = 7;

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  color: THREE.Color;
  /** Poussière : le sens où elle s'étire, et de combien. */
  along: THREE.Vector3;
  size: number;
  grow: number;
  opacity: number;
  gravity: number;
  spin: number;
  seed: number;
  kind: number;
  /** Hauteur du sable sous elle, relevée au départ. */
  ground: number;
  age: number;
  life: number;
  live: boolean;
  /** Distance à l'œil : on dessine du plus loin au plus près. */
  far: number;
  /** Son plancher, s'il n'est pas le sable. */
  floor: number;
  /** Le cœur du nuage dont elle fait partie, et sa largeur ; 0 : elle est seule. Le côté à l'abri du soleil est plus sombre. */
  heart: THREE.Vector3;
  cloud: number;
  /** Feu qu'elle garde dans ses plis ; pour un éclat, ce qu'il a de métal. De 0 à 1. */
  glow: number;
}

/** Une lueur qui éclaire les fumées autour : explosion, coup de canon. */
interface Fire {
  p: THREE.Vector3;
  color: THREE.Color;
  r: number;
  age: number;
  life: number;
}
/** Un débris en feu, qu'on ne voit que par la fumée qu'il traîne. */
interface Brand {
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  age: number;
  life: number;
  due: number;
}
const FIRES = 6;
const BRANDS = 24;

export interface Puff {
  color: string;
  power?: number;
  size: number;
  grow?: number;
  opacity?: number;
  /** 0 : fumée ou poussière, 1 : lumière (étincelles, flammes). */
  heat?: number;
  gravity?: number;
  life: number;
  /** Une boule d'explosion : le feu rentre dans les plis et la suie gagne. */
  ball?: boolean;
  /** Hauteur d'un plancher, au-dessus du sable : elle s'y pose sans y dessiner un trait. */
  floor?: number;
  /** Poussière ou fumée laissée par une course : le sens et la force de l'étirement, en x, z, et y s'il monte. */
  along?: [number, number, number?];
}

let atlas: THREE.DataTexture | null = null;
function volutes() {
  const map = new THREE.DataTexture(null, 512, 512, THREE.RGBAFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  return bake('volutes', map);
}

const VARYINGS = /* glsl */ `
  varying vec2 vUv; varying vec3 vColor; varying vec4 vLife; varying vec3 vVeil; varying float vClear;
  varying vec3 vSunView; varying vec3 vUpView; varying vec3 vEye; varying float vAlpha; varying float vAbove; varying vec2 vTurn;
  #ifdef RICH
  // Distance à l'œil, épaisseur, soleil reçu, taille ; lueur des feux voisins, et d'où elle vient.
  varying vec4 vDeep; varying vec3 vFire; varying vec3 vFireWay; varying vec4 vGlow;
  #endif`;

/** Ce que font toutes les bouffées, une fois leur centre, leur taille et leur âge connus. */
const PLACE = /* glsl */ `
  #ifdef RICH
  ${SUNLIT}
  uniform vec3 uRay; uniform vec4 uFires[${FIRES}]; uniform vec3 uFireInks[${FIRES}];
  void bask(vec3 at, vec2 off, float size) {
    vec3 out3 = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x) * off.x + vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y) * off.y;
    vDeep.y = min(size * 0.45, 1.6);
    vDeep.z = (sunlit(at + out3 * 0.4) + sunlit(at + out3 * 0.85) + sunlit(at + out3 * 0.6 + uRay * size * 0.6)) / 3.0;
    vDeep.w = size;
    vSunView = normalize((viewMatrix * vec4(uRay, 0.0)).xyz);
    vFire = vec3(0.0); vFireWay = vec3(0.0, 0.0, 1e-4);
    for (int i = 0; i < ${FIRES}; i++) {
      float r = uFires[i].w;
      if (r <= 0.0) continue;
      vec3 to = uFires[i].xyz - (at + out3 * 0.6);
      float near = r * r / (0.35 * r * r + dot(to, to));
      vFire += uFireInks[i] * near;
      vFireWay += to / max(length(to), 0.01) * near * uFireInks[i].r;
    }
    vFireWay = (viewMatrix * vec4(vFireWay, 0.0)).xyz;
  }
  #endif
  void settle(vec3 at, vec2 off, float size, float ground) {
    vec4 mv = viewMatrix * vec4(at, 1.0);
    vUpView = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vSunView = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
    mv.xy += off;
    vEye = mv.xyz;
    vAbove = (at.y + dot(vUpView.xy, off) - ground) / max(size, 0.01);
    // Le voile de poussière du désert, mesuré au centre de la bouffée : deux couleurs suffisent à le connaître.
    vec3 ray = at - cameraPosition;
    vVeil = throughDust(vec3(0.0), cameraPosition, ray);
    vClear = clamp(throughDust(vec3(1.0), cameraPosition, ray).g - vVeil.g, 0.0, 1.0);
    // Trop près de l'œil, elle s'efface au lieu de boucher l'écran.
    vAlpha *= smoothstep(0.25, 1.1, length(mv.xyz) / max(size, 0.6));
    gl_Position = projectionMatrix * mv;
    #ifdef RICH
    vDeep.x = -mv.z;
    bask(at, off, size);
    #endif
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D map; uniform vec3 uGlare; uniform vec3 uAbove; uniform vec3 uBelow;
  ${DUST}
  ${VARYINGS}
  #ifdef RICH
  ${BEHIND}
  vec4 volute(vec2 c, float tile) { return texture2D(map, (vec2(mod(tile, 2.0), floor(tile * 0.5)) + clamp(c + 0.5, 0.006, 0.994)) * 0.5); }
  // La fumée roule : deux dessins qui gonflent depuis le cœur, l'un prend le relais de l'autre avant qu'on le voie revenir.
  vec4 billow(vec2 uv, float seed, float tile) {
    float p = fract(vGlow.z + seed * 5.3), w = abs(2.0 * p - 1.0);
    // La boule de feu remplit son rond ; la fumée garde son bord déchiré.
    vec2 c = (uv - 0.5) * (vLife.z > 4.5 ? 0.84 : 1.0);
    vec4 a = volute(c * (1.3 - 0.3 * p), tile), b = volute(vec2(-c.x, c.y) * (1.3 - 0.3 * fract(p + 0.5)), mod(tile + 1.0, 4.0));
    b.r = 1.0 - b.r;
    vec4 s = mix(a, b, w);
    s.rgb = (s.rgb - 0.5) * (1.0 + 2.0 * w * (1.0 - w)) + 0.5;
    return s;
  }
  #endif
  void main() {
    float t = vLife.x;
    float seed = vLife.y;
    int kind = int(vLife.z + 0.5);
    vec2 q = vUv * 2.0 - 1.0;
    vec3 rgb = vec3(0.0);
    float cover = 0.0;
    #ifdef RICH
    // Une bouffée a une épaisseur : on ne voit que ce qui en dépasse devant ce qu'il y a derrière.
    float gap = behind() - vDeep.x;
    float veil = 1.0;
    if (kind == ${SPARK} || kind == ${GRIT} || kind == ${EMBER}) {
      if (gap < 0.0) discard;
    } else {
      float bulge = vDeep.y * sqrt(max(0.0, 1.0 - dot(q, q))) + 0.02;
      // Un peu devant la tôle seulement : une machine dans la poussière doit rester lisible.
      veil = smoothstep(-0.12 * bulge, bulge, gap);
      if (veil < 0.004) discard;
    }
    if (kind == ${GRIT}) {
      // Un caillou ou un bout de tôle : cinq pans au hasard, qui tournent et prennent le soleil.
      float d = -1.0;
      for (int i = 0; i < 5; i++) {
        float a = float(i) * 1.2566 + seed * 9.0 * fract(float(i) * 0.37 + seed);
        d = max(d, dot(q, vec2(cos(a), sin(a))) - 0.42 - 0.5 * fract(seed * (17.0 + float(i) * 7.3)));
      }
      cover = (1.0 - smoothstep(-0.12, 0.12, d)) * vAlpha;
      if (cover < 0.004) discard;
      rgb = vColor * (uGlare * (0.12 + 0.88 * vGlow.z) * vDeep.z + mix(uBelow, uAbove, 0.6) + vFire) + uGlare * pow(vGlow.z, 30.0) * vGlow.y * vDeep.z * 0.9;
      rgb = (rgb * vClear + vVeil) * cover;
    } else if (kind == ${EMBER}) {
      // Un point de charbon : jaune quand l'air l'attise, puis rouge, puis plus rien.
      float a = exp(-3.2 * dot(q, q)) * (1.0 - smoothstep(0.8, 1.0, length(q))) * vAlpha;
      if (a < 0.004) discard;
      rgb = mix(vec3(0.8, 0.06, 0.005), vec3(4.6, 1.15, 0.14), vGlow.z * vGlow.z) * a * vClear;
      cover = 0.25 * a;
    } else
    #endif
    if (kind == ${SPARK}) {
      // Une tête blanche, une traîne qui rougit.
      float along = vUv.y;
      float thin = 1.0 - smoothstep(0.1, 1.0, abs(q.x) / (0.25 + 0.75 * along));
      float a = thin * smoothstep(0.0, 0.85, along) * (1.0 - smoothstep(0.93, 1.0, along)) * vAlpha;
      vec3 hot = mix(vColor, vec3(dot(vColor, vec3(0.4))), 0.45 * along * along);
      rgb = mix(hot, vColor * vec3(1.0, 0.5, 0.25), t) * mix(0.35, 1.0, along) * a * vClear;
      if (a < 0.004) discard;
    } else if (kind == ${FLASH}) {
      float r = length(q);
      float a = atan(q.y, q.x);
      float jag = uPlain > 0.5 ? 0.5 : texture2D(uDetail, vec2(cos(a), sin(a)) * 0.11 + seed * 3.7).g;
      float reach = 0.3 + 0.7 * jag;
      float star = pow(max(0.0, 1.0 - r / reach), 2.4);
      float core = exp(-r * r * 26.0);
      float a2 = (star * 0.8 + core) * vAlpha;
      #ifdef RICH
      a2 *= veil;
      #endif
      if (a2 < 0.004) discard;
      rgb = mix(vColor * vec3(1.0, 0.55, 0.28), mix(vColor, vec3(dot(vColor, vec3(0.42))), 0.5), core) * a2 * vClear;
    } else {
      vec4 n = vec4(0.5);
      vec2 uv = vUv;
      if (uPlain < 0.5) {
        n = texture2D(uDetail, vUv * 0.17 + seed * 7.31 + vec2(t * 0.05, -t * 0.11));
        uv += (n.ra - 0.5) * (0.05 + 0.1 * t);
      }
      float tile = floor(seed * 3.999);
      #ifdef RICH
      vec4 s = billow(uv, seed, tile);
      #else
      vec4 s = texture2D(map, (vec2(mod(tile, 2.0), floor(tile * 0.5)) + clamp(uv, 0.006, 0.994)) * 0.5);
      #endif
      float thick = s.a * (0.5 + 0.65 * n.r + 0.35 * n.a);
      // Tout s'éteint dans le cercle inscrit, mesuré avant les remous : le bord du carré ne se voit jamais, même grossi ou tourné.
      float hem = 1.0 - smoothstep(0.42 + 0.4 * n.g, 0.96, length(q));
      if (hem < 0.004) discard;
      #ifdef RICH
      hem *= veil;
      #endif
      if (kind == ${BALL}) {
        // Tout brûle d'abord ; puis la suie gagne sur les bosses et le feu ne luit plus que dans les plis.
        // Du remous fin dans le feu : sans lui, chaque bouffée fait un pétale lisse.
        vec4 m = vec4(0.5);
        if (uPlain < 0.5) m = texture2D(uDetail, uv * 0.62 + seed * 5.7 + vec2(-t * 0.12, -t * 0.3));
        float churn = (m.r - 0.5) + (m.g - 0.5) * 0.7;
        thick *= 1.0 + churn * 1.1;
        thick *= 1.0 - smoothstep(0.55, 1.05, length(q) - churn * 0.35);
        float body = smoothstep(0.02 + t * 0.35, 0.7 + t * 0.25, thick) * vAlpha * hem * smoothstep(-0.12, 0.3, vAbove);
        if (body < 0.004) discard;
        float heat = clamp(1.15 + 0.4 * min(uPlain, 1.0) - t * (0.7 + 2.6 * s.b * (0.4 + n.r)) + (n.a - 0.5) * 0.6 + churn * 1.25 - (1.0 - s.b) * 0.5 - 0.72 * (1.0 - smoothstep(0.08, 0.9, thick)), 0.0, 1.0);
        vec2 g = s.rg * 2.0 - 1.0;
        #ifdef RICH
        g += q * 0.6;
        #endif
        vec3 N = normalize(vec3(g.x * vTurn.x - g.y * vTurn.y, g.x * vTurn.y + g.y * vTurn.x, 0.5));
        #ifdef RICH
        vec3 soot = vColor * (uGlare * smoothstep(-0.25, 1.0, dot(N, vSunView)) * 0.95 * vDeep.z * vGlow.x + uAbove + vFire * 0.8) * mix(0.25, 1.0, s.b);
        #else
        vec3 soot = vColor * (uGlare * smoothstep(-0.4, 1.0, dot(N, vSunView)) * 0.6 + uAbove) * mix(0.3, 1.0, s.b);
        #endif
        vec3 fire = mix(vec3(0.5, 0.05, 0.008), vec3(2.1, 0.62, 0.09), smoothstep(0.15, 0.65, heat));
        fire = mix(fire, vec3(3.0, 1.25, 0.24), smoothstep(0.55, 0.85, heat));
        #ifdef RICH
        fire = mix(fire, vec3(4.4, 2.3, 0.7), smoothstep(0.88, 1.0, heat));
        #else
        fire = mix(fire, vec3(4.2, 2.6, 1.0), smoothstep(0.86, 1.0, heat));
        #endif
        rgb = (mix(soot, fire, smoothstep(0.1, 0.45, heat)) * vClear + vVeil) * body;
        cover = body;
      } else if (kind == ${FLAME}) {
        // Le feu se ronge en montant : des langues, puis des lambeaux.
        float lick = 0.5;
        if (uPlain < 0.5) lick = texture2D(uDetail, vec2(vUv.x * 0.5, vUv.y * 0.19 - t * 0.2) + seed * 3.3).r * 0.62 + texture2D(uDetail, vec2(vUv.x * 0.9, vUv.y * 0.34 - t * 0.35) + seed * 1.7).g * 0.38;
        float core = max(0.0, 1.0 - dot(q, q));
        thick = core * smoothstep(0.24, 0.72, lick + 0.12 * core) * (0.6 + 0.6 * s.a);
        #ifdef RICH
        // Déchirée plus fin, et chaude par veines : une grosse flamme n'est jamais une tache lisse.
        vec4 tear = texture2D(uDetail, vec2(vUv.x * 0.42, vUv.y * 0.2 - t * 0.45) * clamp(vDeep.w, 0.7, 4.0) + seed * 5.1);
        float churn = tear.r * 0.6 + tear.g * 0.4 - 0.5;
        thick *= clamp(1.0 + churn * 3.4, 0.0, 1.6);
        #endif
        float body = smoothstep(0.02 + t * 0.3, 0.42 + t * 0.35, thick) * hem;
        if (body * vAlpha < 0.004) discard;
        float heat = clamp(thick * (1.55 - t * 1.15), 0.0, 1.0);
        // Rouge sombre au bord, orange, puis jaune au cœur ; à peine transparent, sinon dix flammes font une tache blanche.
        float force = max(vColor.r, max(vColor.g, vColor.b));
        vec3 fire = mix(vec3(0.5, 0.035, 0.004), vec3(1.5, 0.33, 0.03), smoothstep(0.06, 0.42, heat));
        fire = mix(fire, vec3(2.3, 1.05, 0.22), smoothstep(0.45, 0.95, heat));
        cover = body * vAlpha;
        rgb = (fire * (0.35 + force * 0.27) * vClear + vVeil) * cover;
        cover *= 0.6;
      } else {
        // Le bord s'effiloche : pas de contour, et jamais deux bouffées aussi denses.
        float rim = 1.0 - smoothstep(mix(0.26, 0.02, smoothstep(0.1, 0.6, t)), 1.0, length(q) + (n.g - 0.5) * 0.62 + (n.r - 0.5) * 0.5);
        // Étirée en panache, elle n'a presque plus de dessin à elle : un flou sans bord, que ses voisines complètent.
        float strung = kind == 0 ? vLife.w : 0.0;
        float blur = exp(-3.6 * dot(q, q));
        rim = mix(rim, blur, strung);
        thick = mix(thick, blur * (0.55 + 0.5 * n.r), 0.85 * strung);
        thick *= mix(0.25, 1.0, rim);
        float eat = mix(0.0, 0.34, t * t);
        float a = smoothstep(eat, eat + 0.72, thick) * vAlpha * mix(0.62 + 0.5 * fract(seed * 13.7), 0.85, strung) * mix(0.4, 1.0, rim);
        a *= 1.5 - 0.5 * a;
        // Elle se pose sur le sable sans y dessiner un trait.
        #ifdef RICH
        a *= smoothstep(-0.6, 0.15, vAbove) * hem;
        #else
        a *= smoothstep(-0.1, 0.55, vAbove) * hem;
        #endif
        // Un panache étiré est une seule matière : ses déchirures tiennent à l'air, pas à chaque bouffée. Sinon on compte les ronds.
        if (strung > 0.01 && uPlain < 0.5) {
          vec3 air = cameraPosition + (vec4(vEye, 0.0) * viewMatrix).xyz;
          vec4 rip = texture2D(uDetail, vec2(air.x * 0.8 + air.z * 0.6, air.y * 1.3) * 0.03 - vec2(uTime * 0.012, uTime * 0.02));
          a *= mix(1.0, smoothstep(0.22 + 0.3 * t, 0.6 + 0.12 * t, rip.r * 0.6 + rip.g * 0.4) * 1.25, strung * smoothstep(0.0, 0.35, t));
        }
        if (a < 0.004) discard;
        // La vapeur et la poudre laissent passer le jour : relief très doux. La suie, elle, l'arrête.
        float pale = smoothstep(0.08, 0.45, vColor.g);
        #ifdef RICH
        pale *= 0.6;
        #endif
        vec2 g = (s.rg * 2.0 - 1.0) * (1.0 - 0.35 * t) * (1.0 - 0.62 * pale) * (1.0 - 0.6 * strung);
        float nook = mix(s.b, 0.72, max(0.6 * pale, 0.7 * strung));
        #ifdef RICH
        // Le dessin donne les bosses, la bouffée donne la rondeur : un côté clair, un côté sombre.
        g += q * mix(0.75, 0.2, strung);
        #endif
        vec3 N = normalize(vec3(g.x * vTurn.x - g.y * vTurn.y, g.x * vTurn.y + g.y * vTurn.x, 0.5));
        // Un nuage n'a pas d'ombre franche : la lumière y rentre et en ressort.
        float lit = dot(N, vSunView);
        float direct = smoothstep(-0.4, 0.95, lit) * mix(0.14, 1.0, nook * nook) * 0.8;
        float through = pow(max(dot(normalize(vEye), vSunView), 0.0), 6.0) * (1.0 - a) * 0.8;
        vec3 ambient = mix(uBelow, uAbove, dot(N, vUpView) * 0.5 + 0.5) * mix(0.5, 1.1, nook);
        // La suie qui se dilue s'éclaircit : c'est l'air qu'on voit à travers.
        vec3 tone = mix(vColor, max(vColor, vec3(0.2, 0.165, 0.135)), strung * smoothstep(0.05, 0.75, t));
        if (kind == 1) {
          // Du sable en l'air prend la couleur du sable au soleil, et s'y perd en vieillissant.
          tone = mix(vColor, vec3(0.62, 0.44, 0.27), 0.35 + 0.45 * t);
          direct = mix(direct, 0.62, 0.55 + 0.3 * t);
        }
        #ifdef RICH
        // Face au soleil, le mince s'allume et le bord fait un liseré ; dans l'ombre d'une machine, il ne reste que le ciel.
        float mu = max(dot(normalize(vEye), vSunView), 0.0);
        float thin = 1.0 - a;
        through = (0.55 * pow(mu, 5.0) + 1.5 * pow(mu, 24.0)) * thin * mix(0.12, 1.3, nook * nook) + 0.45 * pow(mu, 3.0) * smoothstep(0.5, 0.95, length(q)) * thin;
        direct *= mix(1.0, vGlow.x, 0.85);
        // Ce qui traverse blanchit : sans ça, la poussière à contre-jour vire à l'orange.
        vec3 beam = mix(uGlare, vec3(dot(uGlare, vec3(0.4, 0.4, 0.2))), 0.55);
        rgb = tone * ((uGlare * direct + beam * through) * mix(0.1, 1.0, vDeep.z) * (1.0 - 0.55 * uStorm) + ambient * mix(0.72, 1.0, vDeep.z * vGlow.x) * mix(0.62, 1.12, nook));
        rgb += tone * vFire * (0.3 + 0.7 * max(dot(N, normalize(vFireWay)), 0.0)) * mix(0.35, 1.0, nook);
        // Née dans le feu, elle en garde dans ses plis.
        if (vGlow.y > 0.01) rgb += mix(vec3(0.5, 0.045, 0.005), vec3(2.4, 0.62, 0.08), vGlow.y * vGlow.y) * smoothstep(0.62 - 0.12 * vGlow.y, 0.2, s.b + (n.r - 0.5) * 0.9 + (n.a - 0.5) * 0.5) * vGlow.y;
        #else
        rgb = tone * (uGlare * (direct + through) * (1.0 - 0.55 * uStorm) + ambient);
        #endif
        rgb = (rgb * vClear + vVeil) * a;
        cover = a;
      }
    }
    gl_FragColor = vec4(rgb, cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const none = { uFires: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) }, uFireInks: { value: Array.from({ length: FIRES }, () => new THREE.Vector3()) } };
const volume = (vertexShader: string, uniforms: Record<string, THREE.IUniform> = {}, rich = false) => new THREE.ShaderMaterial({
  defines: rich ? { RICH: 1 } : {},
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: { map: { value: (atlas ??= volutes()) }, ...air, ...light, ...(rich && { ...world, ...none }), ...uniforms },
  vertexShader: `${DUST}\n${VARYINGS}\n${PLACE}\n${vertexShader}`,
  fragmentShader: FRAGMENT,
  depthTest: !rich,
});
const card = () => {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  return geo;
};
const floating = (geo: THREE.BufferGeometry, material: THREE.Material) => {
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.layers.set(OVERLAY);
  return mesh;
};
/** Deux matières pour le même dessin : celle d'avant, et celle de la passe des fumées. La seconde ne se fabrique que si on s'en sert. */
const twofold = (geo: THREE.BufferGeometry, make: (rich: boolean) => THREE.Material) => {
  const [plain, mesh] = [make(false), floating(geo, new THREE.Material())];
  let rich: THREE.Material | null = null;
  entrust(mesh, 'puffs', (on) => void (mesh.material = on ? (rich ??= make(true)) : plain));
  return mesh;
};

const FIELDS = { aAt: 4, aShape: 4, aTint: 4, aWay: 4, aGlow: 4 } as const;
type Field = keyof typeof FIELDS;

/** Fumée, poussière, flammes et étincelles dans un seul appel de dessin. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private geo = card();
  private pool: Particle[];
  private live: Particle[] = [];
  private next = 0;
  private data: Record<Field, THREE.InstancedBufferAttribute>;
  /** D'où l'on regardait à l'image d'avant : c'est bien assez pour ranger les bouffées. */
  private eye = new THREE.Vector3();

  private fires: Fire[] = Array.from({ length: FIRES }, () => ({ p: new THREE.Vector3(), color: new THREE.Color(), r: 1, age: 1, life: 0 }));
  private brands: Brand[] = Array.from({ length: BRANDS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), size: 1, age: 1, life: 0, due: 0 }));
  private turn = { fire: 0, brand: 0 };
  private lamps = { uFires: { value: this.fires.map(() => new THREE.Vector4()) }, uFireInks: { value: this.fires.map(() => new THREE.Vector3()) } };
  /** L'air brûlant, qui fait trembler l'image. */
  private tremor = new Tremor();
  /** Les flammes qui tiennent à quelque chose, et ce qu'elles lâchent. */
  readonly blaze = new Blaze({
    embers: (...o) => this.embers(...o),
    smoke: (at, axis, wide, force, going) => {
      const big = 0.7 + 0.6 * Math.random();
      const q = this.emit(at, [axis.x * 0.9 + going.x * 0.45 + WIND.x * 1.4 + (Math.random() - 0.5) * wide, 1.6 + axis.y * 0.9, axis.z * 0.9 + going.z * 0.45 + WIND.y * 1.4 + (Math.random() - 0.5) * wide], {
        color: Math.random() < 0.75 ? '#120e0c' : '#241b15', size: wide * 0.55 * big, grow: wide * 3 * big, opacity: 0.62 * Math.sqrt(force), life: 1.5 + Math.random() * 1.5,
      });
      // Encore du feu dans les plis, le temps de quitter la flamme.
      q.glow = 0.12 + 0.3 * Math.random() ** 2;
      if (soft.full && Math.random() < 0.1) this.tremor.breathe(at, wide * 1.6, wide * 1.4, 2.4, 0.008, 0.8);
    },
  });

  /** `extra` : de la place en plus pour les petits grains, quand la passe des fumées tourne. */
  constructor(private count = 2600, private extra = 1000) {
    const room = count + extra;
    this.data = Object.fromEntries(Object.entries(FIELDS).map(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(room * size), size).setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return [name, a];
    })) as Record<Field, THREE.InstancedBufferAttribute>;
    this.geo.instanceCount = 0;
    const vertex = /* glsl */ `
      // Centre et sol ; taille, tour, opacité, sorte ; couleur et graine ; vitesse et âge.
      attribute vec4 aAt; attribute vec4 aShape; attribute vec4 aTint; attribute vec4 aWay;
      #ifdef RICH
      // Soleil reçu dans son nuage, feu dans les plis, et où en est son remous (ou la face qu'elle montre).
      attribute vec4 aGlow;
      #endif
      void main() {
        #ifdef RICH
        vGlow = aGlow;
        #endif
        vUv = uv; vColor = aTint.rgb; vAlpha = aShape.z;
        vLife = vec4(aWay.w, aTint.w, aShape.w, 0.0);
        int kind = int(aShape.w + 0.5);
        float size = aShape.x;
        float s = sin(aShape.y); float c = cos(aShape.y);
        vTurn = vec2(c, s);
        vec2 off = mat2(c, s, -s, c) * position.xy * size;
        vec3 at = aAt.xyz;
        #ifdef RICH
        // Le plus petit grain garde un pixel et demi à l'écran, et pâlit au lieu de scintiller.
        if (kind == ${GRIT} || kind == ${EMBER}) {
          float least = -(viewMatrix * vec4(at, 1.0)).z * 0.0009;
          vAlpha *= mix(1.0, clamp(size / least, 0.0, 1.0), 0.85);
          float fat = max(1.0, least / size);
          off *= fat;
          if (kind == ${EMBER}) {
            // Elle file pendant la pose : un petit trait, jamais une pastille.
            vec2 run = (viewMatrix * vec4(aWay.xyz, 0.0)).xy;
            float pace = max(length(run), 0.01);
            run /= pace;
            off = vec2(run.y, -run.x) * position.x * size * fat * 0.62 + run * position.y * size * (fat * 0.62 + min(pace * 0.02 / size, 3.5));
          }
          if (kind == ${GRIT}) off *= vec2(1.0, 0.45 + 0.55 * aGlow.z);
        }
        #endif
        if (kind == ${SPARK} || kind == ${FLAME}) {
          vec3 eye = (viewMatrix * vec4(at, 1.0)).xyz;
          vec3 go = (viewMatrix * vec4(aWay.xyz, 0.0)).xyz;
          vec2 run = go.xy - eye.xy * (go.z / min(eye.z, -0.1));
          float pace = length(run);
          vec2 dir = pace > 0.01 ? run / pace : vec2(0.0, 1.0);
          vec2 side = vec2(dir.y, -dir.x);
          if (kind == ${SPARK}) {
            // Un trait aussi long que ce qu'elle parcourt pendant la pose.
            float wide = max(size * 0.2, -eye.z * 0.0011);
            float trail = clamp(pace * 0.03, wide * 1.6, 1.1 + size * 2.0);
            off = side * position.x * wide + dir * (position.y - 1.0) * trail;
          } else {
            float lean = smoothstep(0.5, 5.0, pace);
            vec2 flat2 = position.xy * size;
            off = mix(off, side * flat2.x * 0.72 + dir * flat2.y * 1.45, lean);
          }
        } else if (kind == ${SAND} || kind == ${SMOKE}) {
          // La poussière roule au ras du sol : plus large que haute.
          vec2 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
          if (kind == ${SAND}) off -= up * dot(off, up) * 0.38;
          // Et couchée le long de la course, à surface égale.
          vec2 run = (viewMatrix * vec4(aWay.xyz, 0.0)).xy;
          float drawn = length(run);
          if (kind == ${SMOKE}) vLife.w = min(1.0, length(aWay.xyz) * 0.48);
          if (drawn > 0.01) {
            run /= drawn;
            off = (off + run * dot(off, run) * drawn) / pow(1.0 + drawn, kind == ${SMOKE} ? 0.36 : 0.5);
          }
        }
        settle(at, off, size, aAt.w);
        #ifndef RICH
        // Le dessin simple ne connaît ni les grains ni les braises.
        if (kind > ${BALL}) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
        #endif
      }`;
    this.mesh = twofold(this.geo, (rich) => volume(vertex, rich ? this.lamps : {}, rich));
    this.mesh.add(this.tremor.mesh, this.blaze.group);
    this.mesh.onBeforeRender = (_, scene, camera) => {
      camera.getWorldPosition(this.eye);
      gauge(scene);
    };
    this.pool = Array.from({ length: room }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), color: new THREE.Color(), along: new THREE.Vector3(), size: 0, grow: 0, opacity: 0, gravity: 0, spin: 0, seed: 0, kind: 0, ground: 0, age: 1, life: 1, live: false, far: 0, floor: -Infinity, heart: new THREE.Vector3(), cloud: 0, glow: 0 }));
  }

  /** La place la plus ancienne, prête à resservir. */
  private seat() {
    const q = this.pool[this.next];
    this.next = (this.next + 1) % (this.count + (soft.on ? this.extra : 0));
    if (!q.live) {
      q.live = true;
      this.live.push(q);
    }
    q.cloud = q.glow = 0;
    q.heart.copy(this.core);
    return q;
  }

  /** Rend la bouffée, pour qui veut lui donner un nuage ou du feu dans les plis. */
  emit(at: THREE.Vector3, v: [number, number, number], o: Puff): Particle {
    const q = this.seat();
    const { size, gravity = 0, heat = 0, life } = o;
    q.p.copy(at);
    q.v.set(...v);
    q.color.set(o.color);
    q.along.set(o.along?.[0] ?? 0, o.along?.[2] ?? 0, o.along?.[1] ?? 0);
    q.size = size;
    q.grow = o.grow ?? 0;
    q.opacity = o.opacity ?? 1;
    q.gravity = gravity;
    q.spin = Math.random() * 6.28;
    q.seed = Math.random();
    q.age = 0;
    q.life = life;
    q.floor = o.floor ?? -Infinity;
    q.ground = Math.max(heightAt(at.x, at.z), q.floor);
    if (heat < 0.5) {
      q.color.multiplyScalar(o.power ?? 1);
      // Même la suie renvoie un peu de soleil : sans ça, c'est un trou noir découpé dans l'image.
      q.color.r = Math.max(q.color.r, 0.035);
      q.color.g = Math.max(q.color.g, 0.031);
      q.color.b = Math.max(q.color.b, 0.028);
      // Claire et née près du sol : c'est du sable. Il ne s'envole pas, il roule et retombe lentement.
      const sandy = q.color.r > 0.06 && q.color.r > q.color.b * 1.7;
      q.kind = sandy && at.y - q.ground < 1.2 + size * 1.6 ? SAND : SMOKE;
      if (q.kind === SAND) {
        q.life *= 1.5;
        q.grow *= 1.15;
        q.color.lerp(PALE_SAND, 0.65);
      }
      return q;
    }
    const speed = Math.hypot(...v);
    q.kind = (gravity > 0 && size < 0.6) || speed > 40 ? SPARK : life <= 0.2 && speed < 7 ? FLASH : o.ball ? BALL : FLAME;
    if (q.kind === BALL) {
      q.color.set('#2a221d');
      return q;
    }
    // Au-delà, l'écran n'a plus que du blanc à montrer.
    q.color.multiplyScalar(Math.min(o.power ?? 1, q.kind === SPARK ? 11 : q.kind === FLASH ? 5 : 3.2));
    if (q.kind === FLAME) {
      q.life *= 1.25;
      // Un feu qui dure lâche des braises.
      if (soft.on && life > 0.25 && Math.random() < 0.16) this.embers(at, 1, size * 0.6, 1.2 + size * 1.6, v);
    }
    return q;
  }

  /** Des grains lourds qui retombent, tournent et rebondissent : terre et cailloux, ou, avec `metal`, éclats de tôle qui prennent le soleil. */
  grit(at: THREE.Vector3, v: [number, number, number], size: number, metal = false) {
    if (!soft.on) return;
    const q = this.seat();
    q.kind = GRIT;
    q.p.copy(at);
    q.v.set(...v);
    q.along.setScalar(0);
    q.color.set(metal ? (Math.random() < 0.4 ? '#4a2c1b' : '#4d4a46') : Math.random() < 0.4 ? '#7a5a3a' : '#3d2c1f');
    q.glow = metal ? 1 : 0;
    q.size = size * (0.5 + Math.random() ** 2 * 1.3);
    q.grow = 0;
    q.opacity = 1;
    q.gravity = 13;
    q.spin = Math.random() * 6.28;
    q.seed = Math.random();
    q.age = 0;
    q.life = 1 + Math.random() * 1.1;
    q.floor = -Infinity;
    q.ground = heightAt(at.x, at.z);
  }

  /** Des braises : elles montent, l'air les attise et les fait tourner. `wide` : autour de `at` ; `push` : ce qui les entraîne. */
  embers(at: THREE.Vector3, amount: number, wide: number, rise: number, push: readonly [number, number, number] = [0, 0, 0]) {
    if (!soft.on) return;
    for (let i = 0; i < amount; i++) {
      const q = this.seat();
      const [x, z] = [(Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2];
      q.kind = EMBER;
      q.p.set(at.x + x * wide, at.y + Math.random() * wide, at.z + z * wide);
      q.v.set(push[0] * 0.7 + x * rise * 0.5, push[1] * 0.7 + rise * (0.4 + Math.random()), push[2] * 0.7 + z * rise * 0.5);
      q.along.setScalar(0);
      q.size = Math.min(0.055, 0.014 + 0.018 * Math.sqrt(rise * Math.random()));
      q.grow = q.gravity = 0;
      q.opacity = 1;
      q.spin = 0;
      q.seed = Math.random();
      q.age = 0;
      q.life = 0.9 + Math.random() ** 2 * 2.6;
      q.floor = -Infinity;
      q.ground = -1e4;
    }
  }

  /** Une lueur brève : les fumées et la poussière d'à côté s'allument. `r` : jusqu'où elle porte. */
  private lamp(at: THREE.Vector3, r: number, color: string, power: number, life: number) {
    const f = this.fires[(this.turn.fire = (this.turn.fire + 1) % FIRES)];
    f.p.copy(at);
    f.color.set(color).multiplyScalar(power);
    Object.assign(f, { r, life, age: 0 });
  }

  spark(at: THREE.Vector3, amount: number, color = '#ffb35c', speed = 9) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      // Quelques-unes partent loin, la plupart retombent tout près.
      const r = Math.random() ** 1.5 * speed * 1.25;
      this.emit(at, [Math.cos(a) * r, (0.1 + Math.random()) * speed * 0.85, Math.sin(a) * r], { color, power: 9, size: 0.07 + Math.random() ** 2 * 0.13, heat: 1, gravity: 16, life: 0.25 + Math.random() ** 2 * 1.1 });
    }
    // Un vrai choc arrache aussi de la tôle.
    if (soft.on && amount >= 12) for (let i = Math.min(16, amount * 0.22); i > 0; i--) {
      const a = Math.random() * 6.283, r = Math.random() * speed * 0.8;
      this.grit(at, [Math.cos(a) * r, (0.2 + Math.random()) * speed * 0.7, Math.sin(a) * r], 0.012 + 0.004 * Math.min(12, speed), true);
    }
  }

  /** Le coup part : un dard de feu dans l'axe, deux flammes par les fentes du frein de bouche, et la poudre qui traîne. `way` unitaire, `r` : la longueur du dard. */
  muzzle(at: THREE.Vector3, way: THREE.Vector3, r: number, heavy = false) {
    const { p } = this;
    const any = (n: number) => (Math.random() - 0.5) * n;
    const life = heavy ? 0.13 : 0.055;
    for (let i = 0; i < 4; i++) {
      const k = i / 3;
      this.emit(p.copy(at).addScaledVector(way, r * (0.1 + k * 0.75)), [way.x * r * 5, way.y * r * 5, way.z * r * 5], { color: i ? '#ff9a4a' : '#ffd9a0', power: 5 - k * 2.4, size: r * (0.34 - k * 0.2), grow: r * 0.22, heat: 1, life: life * (0.8 + Math.random() * 0.5) });
    }
    const side = OFF.set(-way.z, 0, way.x).normalize().multiplyScalar(r * 7);
    const [sx, sz] = [side.x, side.z];
    for (const s of [-1, 1]) this.emit(at, [sx * s, any(r * 2), sz * s], { color: '#ff8a3a', power: 3, size: r * 0.12, grow: r * 0.26, heat: 1, life: life * 0.8 });
    for (let i = 0; i < (heavy ? 12 : 1); i++) {
      const v = r * (heavy ? 0.3 + Math.random() ** 1.6 * 7 : 2);
      this.emit(p.copy(at).addScaledVector(way, r * 0.5), [way.x * v + any(r) + WIND.x, way.y * v + any(r) + 0.6, way.z * v + any(r) + WIND.y], { color: i % 3 ? '#cabfae' : '#8d8172', size: r * (0.12 + Math.random() * 0.12), grow: r * (heavy ? 0.4 + Math.random() * 0.7 : 0.6), opacity: heavy ? 0.2 + Math.random() * 0.28 : 0.28, life: (heavy ? 1.6 : 0.7) * (0.5 + Math.random() * 0.8) });
    }
    if (heavy) this.spark(p.copy(at).addScaledVector(way, r * 0.4), 12, '#ffb35c', r * 2.4);
    if (!soft.on || !heavy) return;
    this.lamp(p.copy(at).addScaledVector(way, r * 0.6), r * 1.6, '#ff9a4a', 1.6, 0.16);
    this.tremor.breathe(p, r * 0.5, r * 0.8, 1, 0.012, 0.9);
  }

  /**
   * Fumée d'une machine qui roule : semée sur le chemin fait (`late` : partie depuis combien de temps), couchée le long du panache, et secouée d'un seul
   * bloc : deux bouffées voisines partent presque pareil, et le ruban tient. À l'arrêt, elle monte en désordre.
   */
  plume(at: THREE.Vector3, yaw: number, speed: number, late: number, rise: number, o: { color: string; size: number; grow: number; opacity: number; life: number }) {
    const go = Math.min(1, Math.abs(speed) / 14);
    const [vx, vz] = [Math.sin(yaw) * speed, Math.cos(yaw) * speed];
    const loose = 1.6 * (1 - 0.5 * go);
    const c = this.clock;
    const sway = go * (Math.sin(c * 3.1) + 0.6 * Math.sin(c * 7.3 + 1));
    const up = rise * (1 + 0.16 * go * Math.sin(c * 4.3) + (0.5 - 0.26 * go) * (Math.random() - 0.5));
    const big = Math.random();
    // Du plus jeune au plus vieux : derrière, et plus haut.
    const [ax, ay, az] = [-vx * 0.8, up * 0.7, -vz * 0.8];
    const long = (2.5 * go) / Math.max(0.1, Math.hypot(ax, ay, az));
    if (soft.full && Math.random() < 0.12) this.tremor.breathe(this.p.set(at.x, at.y + o.size, at.z), o.size * 1.6, o.grow * 0.35, up * 0.8, 0.007, 0.7);
    this.emit(this.p.set(at.x - vx * late, at.y, at.z - vz * late), [
      vx * 0.22 + WIND.x * 2.2 + (Math.random() - 0.5) * loose - Math.cos(yaw) * sway * 0.5, up, vz * 0.22 + WIND.y * 2.2 + (Math.random() - 0.5) * loose + Math.sin(yaw) * sway * 0.5,
    ], { color: o.color, size: o.size * (0.75 + 0.5 * big), grow: o.grow * (0.75 + 0.5 * big), opacity: o.opacity * (0.75 + 0.25 * Math.random()), life: o.life * (0.7 + 0.6 * Math.random()), along: [ax * long, az * long, ay * long] });
  }

  /**
   * Le sillage d'une roue ou d'une chenille : beaucoup de petites bouffées pâles et inégales, semées entre deux appuis et couchées
   * dans le sens de la course. Pas plus de surface à l'écran qu'avec trois grosses, mais une traînée au lieu d'une file de boules.
   */
  wake(foot: THREE.Vector3, yaw: number, speed: number, width: number, amount: number) {
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    const go = Math.min(1, Math.abs(speed) / 11);
    const back = -Math.sign(speed || 1);
    const { p } = this;
    // Une part de bouffée se joue au sort.
    for (let i = Math.random(); i < amount; i++) {
      const [far, wide, big] = [Math.random() * width * (0.5 + 1.6 * go) * back, (Math.random() - 0.5) * width * 0.9, Math.random() ** 2];
      const v = (0.3 + Math.random()) * (0.8 + 1.4 * go);
      this.emit(p.set(foot.x + dx * far + dz * wide, foot.y + width * (0.04 + 0.12 * Math.random()), foot.z + dz * far - dx * wide), [
        dx * back * v * go + dz * wide * 0.6 + WIND.x * 1.6, (0.15 + Math.random() * 0.9) * (0.4 + go), dz * back * v * go - dx * wide * 0.6 + WIND.y * 1.6,
      ], { color: '#b48a5c', size: width * (0.12 + Math.random() * 0.16), grow: width * (0.35 + big * 1.1), opacity: 0.16 + 0.24 * Math.random() * (1.2 - big), life: 0.9 + Math.random() * 1.7, along: [dx * (0.3 + go * 1.5), dz * (0.3 + go * 1.5)] });
    }
    if (!soft.on || go < 0.25) return;
    // La roue arrache aussi du lourd, qui part derrière et retombe ; et le vent lève un rideau de sable fin de la trace.
    for (let i = amount * go * 0.8 + Math.random(); i > 1; i--) {
      const wide = (Math.random() - 0.5) * width, v = (0.5 + Math.random()) * (1.5 + 3.5 * go);
      this.grit(p.set(foot.x + dz * wide, foot.y + 0.05 * width, foot.z - dx * wide), [dx * back * v + dz * wide * 1.4, (0.5 + Math.random()) * (1.2 + 2.4 * go), dz * back * v - dx * wide * 1.4], 0.012 + 0.022 * Math.sqrt(width));
    }
    if (Math.random() < go * 0.7) this.emit(p.set(foot.x, foot.y + width * 0.2, foot.z), [WIND.x * 4 + dx * back * go, 0.7 + go * Math.random() * 1.6, WIND.y * 4 + dz * back * go], { color: '#b48a5c', size: width * 0.3, grow: width * (1.6 + Math.random() * 1.4), opacity: 0.1 * go, life: 1.8 + Math.random() * 1.4, along: [WIND.x * 1.4, WIND.y * 1.4] });
  }

  /** Un souffle : éclair, boule de feu qui noircit, sable chassé en couronne, gerbe de terre et de ferraille rouge. `r` : rayon en mètres. */
  blast(at: THREE.Vector3, r: number, earth = true) {
    const { p } = this;
    this.core.copy(at);
    const any = (n: number) => (Math.random() - 0.5) * n;
    this.emit(at, [0, 0.5, 0], { color: '#ffc58a', power: 5, size: r * 1.15, grow: r * 0.5, heat: 1, life: 0.12 });
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.283;
      const v = r * (0.35 + Math.random() * 0.9);
      this.emit(p.copy(at).add(OFF.set(any(r * 0.5), any(r * 0.2), any(r * 0.5))), [Math.cos(a) * v, r * (0.4 + Math.random() * 1.1), Math.sin(a) * v], { color: '#ff6a1c', size: r * 0.24, grow: r * 0.5, heat: 1, ball: true, life: 0.9 + Math.random() * 0.9 }).cloud = r * 1.5;
    }
    // La fumée noire part après le feu, et monte plus longtemps.
    for (let i = 0; i < 13; i++) {
      const a = Math.random() * 6.283;
      const v = r * (0.1 + Math.random() * 0.5);
      const q = this.emit(p.copy(at).add(OFF.set(any(r * 0.6), r * 0.1 * i / 13, any(r * 0.6))), [Math.cos(a) * v + WIND.x, r * (0.35 + Math.random() * 0.85), Math.sin(a) * v + WIND.y], { color: i % 3 ? '#17120f' : '#3a2f27', size: r * 0.2, grow: r * (0.55 + Math.random() * 0.5), opacity: 0.8, life: 1.6 + Math.random() * 2.2 });
      q.cloud = r * 1.5;
      q.glow = 0.3 + Math.random() * 0.6;
    }
    if (earth) {
      const n = 18;
      for (let i = 0; i < n; i++) {
        const a = ((i + Math.random()) / n) * 6.283;
        const v = r * (1.5 + Math.random() * 0.7);
        this.emit(p.set(at.x + Math.cos(a) * r * 0.3, at.y, at.z + Math.sin(a) * r * 0.3), [Math.cos(a) * v, 0.6 + Math.random() * 1.5, Math.sin(a) * v], { color: '#9a7147', size: r * 0.14, grow: r * 0.6, opacity: 0.55, life: 1.4 + Math.random() * 1.3 });
        // La gerbe : des jets étroits de terre, qui retombent.
        if (i % 2) for (let k = 1; k < 4; k++) this.emit(at, [Math.cos(a) * r * 0.35 * k * 0.5, r * (0.75 + Math.random() * 0.5) * (0.6 + k * 0.3), Math.sin(a) * r * 0.35 * k * 0.5], { color: '#4a3524', size: r * 0.07, grow: r * 0.22, opacity: 0.8, gravity: 9, life: 0.9 + Math.random() * 0.5 });
      }
    }
    this.spark(at, 34, '#ffb35c', 7 + r * 2);
    if (soft.on) this.aftermath(at, r, earth);
  }

  /** Ce qui rend un souffle vrai : sa lueur sur la poussière, l'onde au ras du sol, les débris qui traînent leur fumée, les braises, et la suie qui reste. */
  private aftermath(at: THREE.Vector3, r: number, earth: boolean) {
    const { p } = this;
    const ground = heightAt(at.x, at.z);
    this.lamp(at, r * 1.9, '#ff8a3a', 1.7, 1.1);
    this.tremor.breathe(p.copy(at).setY(at.y + r * 0.5), r * 1.2, r * 1.2, r * 0.25, 0.014, 1.6);
    this.tremor.breathe(p.setY(at.y + r * 1.3), r * 0.8, r, r * 0.4, 0.012, 2.4);
    // L'onde : un anneau mince et rapide, qui s'essouffle en quelques mètres.
    if (at.y - ground < r * 1.4) for (let i = 0, n = 22; i < n; i++) {
      const a = ((i + Math.random()) / n) * 6.283, [c, s] = [Math.cos(a), Math.sin(a)];
      const v = r * (3.6 + Math.random() * 1.2);
      p.set(at.x + c * r * 0.4, 0, at.z + s * r * 0.4);
      p.y = heightAt(p.x, p.z) + r * 0.04;
      this.emit(p, [c * v, 0.3 + Math.random() * r * 0.12, s * v], { color: '#b48a5c', size: r * 0.1, grow: r * 0.42, opacity: 0.4, life: 0.6 + Math.random() * 0.7, along: [c * 0.9, s * 0.9] });
    }
    for (let i = 3 + Math.random() * 4; i > 0; i--) {
      const b = this.brands[(this.turn.brand = (this.turn.brand + 1) % BRANDS)];
      const a = Math.random() * 6.283, v = r * (0.7 + Math.random() * 1.3);
      b.p.copy(at);
      b.v.set(Math.cos(a) * v, r * (0.9 + Math.random() * 1.2) + 3, Math.sin(a) * v);
      Object.assign(b, { size: r * (0.014 + Math.random() ** 2 * 0.045), age: 0, life: 0.6 + Math.random() * 1.3, due: 0 });
    }
    this.embers(at, 26, r * 0.4, r * 0.7);
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283, v = r * (0.4 + Math.random() * 1.5);
      this.grit(at, [Math.cos(a) * v, r * (0.5 + Math.random() * 1.3) + 2, Math.sin(a) * v], 0.014 + r * 0.0035, !earth && i % 3 > 0);
    }
    // La suie qui reste : mince, haute, elle part avec le vent. On voit au travers.
    for (let i = 0; i < 6; i++) this.emit(p.set(at.x + (Math.random() - 0.5) * r, at.y + r * (0.5 + i * 0.14), at.z + (Math.random() - 0.5) * r), [WIND.x * 1.6, r * (0.16 + Math.random() * 0.12), WIND.y * 1.6], { color: '#2b231d', size: r * 0.3, grow: r * (0.9 + Math.random() * 0.5), opacity: 0.2, life: 3.6 + Math.random() * 2.4 }).cloud = r * 2;
  }

  /** Les débris en feu volent, et sèment leur traînée à pas égaux. */
  private smoulder(dt: number) {
    for (const b of this.brands) {
      if ((b.age += dt) >= b.life) continue;
      const t = b.age / b.life;
      b.v.y -= 9.8 * dt;
      b.p.addScaledVector(b.v, dt);
      const ground = heightAt(b.p.x, b.p.z);
      if (b.p.y < ground) {
        b.age = b.life;
        for (let i = 0; i < 3; i++) this.emit(this.p.copy(b.p).setY(ground + 0.1), [(Math.random() - 0.5) * 3, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 3], { color: '#9a7147', size: b.size * 1.6, grow: b.size * 7, opacity: 0.4, life: 0.8 + Math.random() * 0.6 });
        continue;
      }
      const pace = b.v.length();
      const step = b.size * 1.5;
      for (b.due += pace * dt; b.due > step; b.due -= step) {
        const back = b.due / pace;
        const q = this.emit(this.p.copy(b.p).addScaledVector(b.v, -back), [b.v.x * 0.06 + WIND.x, 0.5, b.v.z * 0.06 + WIND.y], { color: '#1d1713', size: b.size * (0.7 + Math.random() * 0.8), grow: b.size * (3 + 5 * Math.random()), opacity: (0.25 + 0.4 * Math.random()) * (1 - t) ** 0.7, life: 0.4 + Math.random() ** 2 * 1.3 });
        q.glow = 0.9 * (1 - t) ** 2;
      }
      if (Math.random() < dt * 22 * (1 - t)) this.embers(b.p, 1, b.size, 0.8, [b.v.x * 0.5, b.v.y * 0.5, b.v.z * 0.5]);
    }
  }


  private p = new THREE.Vector3();
  /** Le cœur du souffle en cours : ses fumées s'en souviennent. */
  private core = new THREE.Vector3();
  private clock = 0;

  update(dt: number) {
    const { live, eye, data } = this;
    this.clock += dt;
    this.blaze.update(dt, eye);
    if (soft.on) {
      this.smoulder(dt);
      this.tremor.update(dt);
      this.fires.forEach((f, i) => {
        f.age += dt;
        const left = Math.max(0, 1 - f.age / Math.max(f.life, 1e-3));
        this.lamps.uFires.value[i].set(f.p.x, f.p.y, f.p.z, left > 0 ? f.r : 0);
        this.lamps.uFireInks.value[i].set(f.color.r, f.color.g, f.color.b).multiplyScalar(left * left * (0.85 + 0.3 * Math.random()));
      });
    }
    const [airy, creeping] = [Math.exp(-0.7 * dt), Math.exp(-1.9 * dt)];
    let n = 0;
    for (const q of live) {
      q.age += dt;
      // L'autre dessin ne connaît ni les grains ni les braises : quand la passe s'éteint, ils s'en vont.
      if (q.age >= q.life || (!soft.on && q.kind > BALL)) {
        q.live = false;
        continue;
      }
      live[n++] = q;
      q.v.y -= q.gravity * dt;
      q.p.addScaledVector(q.v, dt);
      if (q.kind === SAND) {
        q.v.multiplyScalar(creeping);
        q.v.x += WIND.x * 1.1 * dt;
        q.v.z += WIND.y * 1.1 * dt;
        const low = q.ground + (q.size + q.grow * Math.sqrt(q.age / q.life)) * 0.22;
        if (q.p.y < low) {
          q.p.y = low;
          q.v.y = Math.max(0, q.v.y);
        }
      } else {
        q.v.multiplyScalar(q.kind === GRIT ? 1 : airy);
        // Chaude, elle continue de monter, et le vent la couche : sinon tout s'arrête à la même hauteur et fait une boule.
        if (q.kind === SMOKE) q.v.set(q.v.x + WIND.x * 0.9 * dt, q.v.y + 1.2 * dt, q.v.z + WIND.y * 0.9 * dt);
        // Une étincelle rebondit une ou deux fois avant de mourir.
        if ((q.kind === SPARK || q.kind === GRIT) && q.p.y < q.ground + 0.03 && q.v.y < 0) {
          // Elle a pu tomber plus bas, ou plus haut, que là d'où elle vient.
          if (soft.on) q.ground = Math.max(heightAt(q.p.x, q.p.z), q.floor);
          if (q.p.y < q.ground + 0.03) {
            q.p.y = q.ground + 0.03;
            q.v.set(q.v.x * 0.5, -q.v.y * 0.32, q.v.z * 0.5);
          }
        }
        // L'air chaud la porte et la fait tourner.
        if (q.kind === EMBER) {
          const w = this.clock * 2.1 + q.seed * 40;
          q.v.x += (Math.sin(w + q.p.y * 1.3) * 5 + WIND.x * 1.6) * dt;
          q.v.z += (Math.cos(w * 1.17 + q.p.y * 1.1) * 5 + WIND.y * 1.6) * dt;
          q.v.y += (1.1 + 2.4 * Math.sin(w * 0.8)) * dt;
        }
      }
      q.far = q.p.distanceToSquared(eye);
      // L'éclair éclaire tout : il passe devant sa propre fumée.
      if (q.kind === FLASH) q.far *= 0.7;
    }
    live.length = n;
    // Presque déjà dans l'ordre d'une image à l'autre : le tri ne coûte rien.
    live.sort((a, b) => b.far - a.far);
    const [at, shape, tint, way, glow] = [data.aAt.array, data.aShape.array, data.aTint.array, data.aWay.array, data.aGlow.array];
    const ray = world.uRay.value;
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      const q = live[i];
      const t = q.age / q.life;
      const fade = q.kind === FLASH ? (1 - t) ** 2  : q.kind === SPARK || q.kind === EMBER ? 1 - t * t : q.kind === GRIT ? Math.min(1, (1 - t) * 4) : q.kind === FLAME || q.kind === BALL ? Math.min(1, t * 12) * (1 - t) ** 0.6 : Math.min(1, t * (q.kind === SMOKE && q.along.x ? 40 : 9)) * (1 - t) ** (q.kind === SAND ? 1.5 : 0.9);
      at[o] = q.p.x;
      at[o + 1] = q.p.y;
      at[o + 2] = q.p.z;
      at[o + 3] = q.ground;
      shape[o] = q.size + q.grow * Math.sqrt(t);
      shape[o + 1] = q.spin + Math.sqrt(q.age) * 0.42 * (q.seed > 0.5 ? 1 : -1);
      shape[o + 2] = q.opacity * fade;
      shape[o + 3] = q.kind;
      tint[o] = q.color.r;
      tint[o + 1] = q.color.g;
      tint[o + 2] = q.color.b;
      tint[o + 3] = q.seed;
      const go = q.kind === SAND || q.kind === SMOKE ? q.along : q.v;
      way[o] = go.x;
      way[o + 1] = go.y;
      way[o + 2] = go.z;
      way[o + 3] = t;
      if (!soft.on) continue;
      const lit = q.cloud ? ((q.p.x - q.heart.x) * ray.x + (q.p.y - q.heart.y) * ray.y + (q.p.z - q.heart.z) * ray.z) / q.cloud : 1;
      glow[o] = q.cloud ? 0.22 + 0.78 * Math.min(1, Math.max(0, 0.5 + lit * 0.6)) : 1;
      if (q.kind === GRIT) {
        glow[o + 1] = q.glow;
        glow[o + 2] = Math.abs(Math.sin(q.spin + q.age * (6 + 14 * q.seed)));
      } else if (q.kind === EMBER) glow[o + 2] = (1 - t) * (0.72 + 0.28 * Math.sin(this.clock * (9 + 14 * q.seed) + q.seed * 60));
      else {
        glow[o + 1] = q.glow * Math.max(0, 1 - q.age * 2.4);
        glow[o + 2] = Math.sqrt(q.age) * 0.75;
      }
    }
    for (const a of Object.values(data)) {
      if (a === data.aGlow && !soft.on) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
    this.geo.instanceCount = n;
  }
}
const OFF = new THREE.Vector3();
/** Le sable en l'air est plus pâle que le sable posé : la lumière le traverse. */
const PALE_SAND = new THREE.Color('#bda685');

/** Une colonne de fumée qui ne s'arrête jamais : d'où elle part, sa couleur, sa grosseur, sa hauteur. `thick` : 0, éteinte. */
export interface Column {
  at: THREE.Vector3;
  color: THREE.Color;
  wide: number;
  tall: number;
  thick: number;
  /** Celle d'une machine qui roule : de combien son haut reste derrière, en x et z. */
  lag?: THREE.Vector2;
}
const MOST = 40;
const EACH = 36;

/**
 * Les colonnes qu'on voit de loin : celles des géants, qui servent de cap, celles du Titan, et celle du premier. Tout se calcule dans la carte graphique,
 * et chacune est un vrai fil continu de volutes, jamais une bulle isolée.
 */
export class Columns {
  readonly mesh: THREE.Mesh;
  private spots = Array.from({ length: MOST }, () => new THREE.Vector4());
  private tints = Array.from({ length: MOST }, () => new THREE.Vector4());
  /** Hauteur, et retard du haut. */
  private talls = Array.from({ length: MOST }, () => new THREE.Vector3());
  private geo = card();

  constructor() {
    const rank = new Float32Array(MOST * EACH * 3);
    const rng = seeded(77);
    // Du haut vers le bas : les plus vieilles bouffées d'abord, derrière les jeunes.
    for (let i = 0; i < MOST * EACH; i++) rank.set([Math.floor(i / EACH), ((i % EACH) + rng() * 0.6) / EACH, rng()], i * 3);
    this.geo.setAttribute('aRank', new THREE.InstancedBufferAttribute(rank, 3));
    this.mesh = twofold(this.geo, (rich) => volume(/* glsl */ `
      attribute vec3 aRank;
      uniform vec4 uSpots[${MOST}]; uniform vec4 uTints[${MOST}]; uniform vec3 uTalls[${MOST}];
      void main() {
        int i = int(aRank.x + 0.5);
        vec4 spot = uSpots[i]; vec4 tint = uTints[i]; float tall = uTalls[i].x;
        float t = fract(aRank.y + uTime * 2.2 / max(tall, 1.0));
        float seed = aRank.z;
        #ifdef RICH
        vGlow = vec4(1.0, 0.0, uTime * 0.07 + seed, 0.0);
        #endif
        vUv = uv; vColor = tint.rgb;
        vLife = vec4(t * 0.86, seed, ${SMOKE.toFixed(1)}, 0.5);
        float size = spot.w * (1.05 + 3.5 * pow(t, 0.75)) * (0.75 + 0.5 * aRank.z);
        vAlpha = min(1.0, tint.w * 1.3) * smoothstep(0.0, 0.03, t) * pow(1.0 - t, 1.05);
        float a = seed * 6.283 + uTime * 0.05 * (seed > 0.5 ? 1.0 : -1.0);
        float s = sin(a); float c = cos(a);
        vTurn = vec2(c, s);
        // Elle monte droit, puis le vent la couche ; elle serpente un peu.
        float high = tall * (1.0 - pow(1.0 - t, 1.5));
        vec3 at = spot.xyz + vec3(0.0, high, 0.0) + vec3(${WIND.x.toFixed(3)}, 0.0, ${WIND.y.toFixed(3)}) * tall * (0.75 * t * t * (1.0 + uStorm) + 0.12 * t);
        at.xz += uTalls[i].yz * t * (1.6 - 0.6 * t);
        at += vec3(sin(t * 7.0 + uTime * 0.21 + aRank.x), 0.0, cos(t * 6.0 + uTime * 0.17 + aRank.x * 2.0)) * spot.w * 1.1 * t + (vec3(seed, fract(seed * 7.0), fract(seed * 13.0)) - 0.5) * size * (0.7 + 0.9 * t);
        vec2 off = mat2(c, s, -s, c) * position.xy * size;
        // Étirée vers le haut à la sortie, où elle file encore : les bouffées se fondent en un seul fil.
        off += normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy + vec2(0.0, 1e-3)) * dot(off, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy + vec2(0.0, 1e-3))) * clamp(tall * ${(5.6 / EACH).toFixed(4)} / size - 0.4, 0.0, 2.0) * (1.0 - 0.5 * t);
        settle(at, off, size, spot.y - 1e4);
        // Tout près, ou dedans, on ne voit plus une fumée mais une vitre teinte : elle s'efface.
        float gap = length(vEye);
        vAlpha *= smoothstep(1.2, 3.6, gap / size) * smoothstep(7.0, 30.0, gap);
        // Un cap doit se voir de loin : le voile l'efface moins que le reste.
        vVeil *= 0.72; vClear = mix(vClear, 1.0, 0.28);
      }`, { uSpots: { value: this.spots }, uTints: { value: this.tints }, uTalls: { value: this.talls } }, rich));
    // Derrière les fumées proches, qui se rangent entre elles.
    this.mesh.renderOrder = 4;
    this.geo.instanceCount = 0;
  }

  update(list: Iterable<Column>) {
    let i = 0;
    for (const c of list) {
      if (i >= MOST) break;
      if (c.thick <= 0) continue;
      this.spots[i].set(c.at.x, c.at.y, c.at.z, c.wide);
      this.tints[i].set(c.color.r, c.color.g, c.color.b, c.thick);
      this.talls[i++].set(c.tall, c.lag?.x ?? 0, c.lag?.y ?? 0);
    }
    this.geo.instanceCount = i * EACH;
  }
}
