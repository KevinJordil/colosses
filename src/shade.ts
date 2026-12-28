import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { air } from './materials';
import { matter, pass, Shafts, SIGHT, SUNMAP, VEIL } from './shafts';

/**
 * L'ombre fine, celle que la grande carte d'ombres ne voit pas : dans les creux, sous les tôles, au pied de chaque objet.
 * Elle se lit dans la profondeur de l'image, à demi-définition, puis se pose sur l'image finale en respectant les contours.
 * Elle ne cache que la lumière du ciel : là où le soleil frappe en plein, elle s'efface presque.
 * Les rayons dans la poussière (shafts.ts) se posent dans le même geste.
 */
/** Au-delà, en mètres, plus d'occlusion. */
const FADE = 190;

/** La distance de chaque point, en mètres, à demi-définition : tout le reste lit cette petite carte, bien plus vite que la grande. */
const FAR = /* glsl */ `
  uniform highp sampler2D tDepth; uniform vec2 uLine;
  float farOf(float raw) { return raw >= 0.99999 ? 10000.0 : min(uLine.y / (raw * 2.0 - 1.0 + uLine.x), 10000.0); }`;
const SHRINK = /* glsl */ `
  ${FAR}
  void main() { gl_FragColor = vec4(farOf(texelFetch(tDepth, min(ivec2(gl_FragCoord.xy) * 2, textureSize(tDepth, 0) - 1), 0).r), 0.0, 0.0, 1.0); }`;

const GATHER = /* glsl */ `
  ${SIGHT}
  ${FAR}
  ${SUNMAP}
  uniform vec3 uSunView; uniform vec2 uLens; uniform mat4 uCam; uniform float uPower; uniform int uReaches;
  const float PI = 3.14159265;
  float acosish(float x) { float r = (-0.156583 * abs(x) + 1.570796) * sqrt(max(0.0, 1.0 - abs(x))); return x >= 0.0 ? r : PI - r; }
  vec3 spot(ivec2 c) { c = clamp(c, ivec2(0), textureSize(tFar, 0) - 1); return lookAt(c) * farAt(c); }
  /** Le même point sur la grande image : la normale s'y lit plus fin. */
  vec3 fine(ivec2 c) {
    c = clamp(c, ivec2(0), textureSize(tDepth, 0) - 1);
    return vec3((((vec2(c) + 0.5) * uPix * 2.0 - 1.0) + uSight.zw) * uSight.xy, -1.0) * farOf(texelFetch(tDepth, c, 0).r);
  }
  void main() {
    ivec2 cell = ivec2(gl_FragCoord.xy), me = cell * 2;
    float far = farAt(cell);
    if (far > ${FADE}.0) { gl_FragColor = vec4(1.0, 1.0, 1.0, far); return; }
    vec3 p = lookAt(cell) * far;
    // La normale, prise du côté où la surface continue.
    vec3 l = p - fine(me - ivec2(1, 0)), r = fine(me + ivec2(1, 0)) - p;
    vec3 b = p - fine(me - ivec2(0, 1)), t = fine(me + ivec2(0, 1)) - p;
    vec3 n = normalize(cross(me.x > 0 && abs(l.z) < abs(r.z) ? l : r, me.y > 0 && abs(b.z) < abs(t.z) ? b : t));
    vec3 v = normalize(-p);

    // Combien de soleil reçoit ce point : c'est la part que l'occlusion ne touche pas.
    float facing = dot(n, uSunView);
    float sun = 0.0;
    if (facing > 0.0) {
      vec3 w = (uCam * vec4(p + n * (0.12 + far * 0.002), 1.0)).xyz;
      vec3 s = (uSunMat * vec4(w, 1.0)).xyz;
      sun = sunny(vec3(s.xy, s.z - 0.0006));
    }

    p += n * far * 0.0025;
    float noise = weave(cell), noise2 = fract(noise * 5.0 + 0.5 * float((cell.x ^ (cell.y >> 1)) & 1) + 0.03);
    // Deux échelles dans la même marche : des pas serrés tout contre le point, puis de plus en plus longs, jusque sous la caisse d'une machine.
    float wide = clamp(far * 0.2, 1.5, 11.0);
    vec2 span = vec2(uLens.x, uLens.y) * min(wide / far, 0.1 / (uLens.y * uPix.y));
    float open = 0.0;
    for (int s = 0; s < 2; s++) {
      float phi = (float(s) + noise) * PI * 0.5;
      vec2 dir = vec2(cos(phi), sin(phi));
      vec3 flat3 = vec3(dir, 0.0);
      vec3 ortho = flat3 - dot(flat3, v) * v;
      vec3 axis = normalize(cross(ortho, v));
      vec3 pn = n - axis * dot(n, axis);
      float len = max(length(pn), 1e-4);
      float cosN = clamp(dot(pn, v) / len, 0.0, 1.0);
      float turn = sign(dot(ortho, pn)) * acosish(cosN);
      float low0 = cos(turn + PI * 0.5), low1 = cos(turn - PI * 0.5);
      float h0 = low0, h1 = low1;
      for (int i = 0; i < uReaches; i++) {
        float k = (float(i) + noise2) / float(uReaches);
        vec2 off = dir * (span * k * k + 1.3 + float(i) * 0.5);
        vec3 a = spot(ivec2(floor(gl_FragCoord.xy + off))) - p, c = spot(ivec2(floor(gl_FragCoord.xy - off))) - p;
        // Ce qui est surtout DEVANT, et pas à côté, n'est qu'une silhouette au loin : sans ça, chaque machine porterait un halo sombre.
        float da = length(a), dc = length(c), fa = length(vec3(a.xy, a.z * 1.3)), fc = length(vec3(c.xy, c.z * 1.3));
        float wa = clamp(1.4 - 1.4 * fa / wide, 0.0, 1.0), wc = clamp(1.4 - 1.4 * fc / wide, 0.0, 1.0);
        h0 = max(h0, mix(low0, dot(a, v) / da, wa));
        h1 = max(h1, mix(low1, dot(c, v) / dc, wc));
      }
      float a0 = -acosish(h1), a1 = acosish(h0), sinN = sin(turn);
      open += len * (cosN + 2.0 * a0 * sinN - cos(2.0 * a0 - turn) + cosN + 2.0 * a1 * sinN - cos(2.0 * a1 - turn)) * 0.25;
    }
    open = clamp(open * 0.5, 0.0, 1.0);

    // Ombre de contact : quelques pas vers le soleil. Déjà à l'ombre, il n'y a plus rien à cacher.
    float hit = 0.0;
    if (facing > 0.12 && far < 110.0 && sun > 0.02) {
      float reach = clamp(far * 0.045, 0.25, 4.0);
      for (int i = 0; i < 9; i++) {
        float k = (float(i) + 0.3 + noise * 0.7) / 9.0;
        vec3 q = p + n * far * 0.002 + uSunView * reach * k * k;
        vec2 uv = (q.xy / (-q.z * uSight.xy) - uSight.zw) * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
        float gap = -farAt(ivec2(uv / uPix) / 2) - q.z;
        if (gap > far * 0.004 && gap < reach * 0.4) { hit = 1.0 - k * k * 0.7; break; }
      }
    }
    // Part de la lumière qui vient du ciel, et que le creux peut donc cacher.
    float direct = sun * max(facing, 0.0) * uPower;
    gl_FragColor = vec4(open, 1.0 - hit, 3.0 / (3.0 + direct), far);
  }`;

/** Un carré de 5 × 5 dont les bords comptent pour moitié : exactement la période du grain, qui disparaît. On suit la pente de la surface. */
const SMOOTH = /* glsl */ `
  uniform highp sampler2D tRough; uniform float uTight;
  void main() {
    ivec2 me = ivec2(gl_FragCoord.xy), most = textureSize(tRough, 0) - 1;
    vec4 c = texelFetch(tRough, me, 0);
    // L'inverse de la distance est droit sur une surface plate, même rasante.
    float here = 1.0 / c.w;
    float l = here - 1.0 / texelFetch(tRough, max(me - ivec2(1, 0), ivec2(0)), 0).w, r = 1.0 / texelFetch(tRough, min(me + ivec2(1, 0), most), 0).w - here;
    float b = here - 1.0 / texelFetch(tRough, max(me - ivec2(0, 1), ivec2(0)), 0).w, t = 1.0 / texelFetch(tRough, min(me + ivec2(0, 1), most), 0).w - here;
    vec2 slope = vec2(abs(l) < abs(r) ? l : r, abs(b) < abs(t) ? b : t);
    vec3 sum = c.xyz; float total = 1.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      if (i == 0 && j == 0) continue;
      vec4 s = texelFetch(tRough, clamp(me + ivec2(i, j), ivec2(0), most), 0);
      float w = (abs(i) == 2 ? 0.5 : 1.0) * (abs(j) == 2 ? 0.5 : 1.0);
      w *= clamp(1.5 - abs(1.0 / s.w - here - dot(slope, vec2(i, j))) * c.w * uTight, 0.05, 1.0);
      sum += s.xyz * w; total += w;
    }
    gl_FragColor = vec4(sum / total, c.w);
  }`;

const LAY = /* glsl */ `
  ${FAR}
  uniform sampler2D tDiffuse; uniform highp sampler2D tShade; uniform highp sampler2D tAir; uniform float uForce; uniform float uAir; uniform bool uShow; uniform float uDensity;
  uniform vec4 uSight; uniform mat4 uCam; varying vec2 vUv;
  ${VEIL}
  void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    // Un seul reflet de soleil sur un verre ou un rivet peut valoir mille fois le reste : il ferait une boule de lumière.
    color.rgb = min(color.rgb, vec3(1000.0));
    color.rgb *= min(1.0, 9.0 / max(max(color.r, color.g), max(color.b, 1e-4)));
    ivec2 me = ivec2(gl_FragCoord.xy), most = textureSize(tShade, 0) - 1;
    float here = farOf(texelFetch(tDepth, me, 0).r), near0 = min(here, 170.0);
    // Un pixel sur deux a sa valeur juste ; les autres prennent celles de leurs voisins de la même surface.
    ivec2 base = me >> 1, odd = me & 1;
    vec4 s = vec4(0.0); vec3 glow = vec3(0.0); float total = 0.0, lit = 0.0;
    for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
      if (i > odd.x || j > odd.y) continue;
      ivec2 c = min(base + ivec2(i, j), most);
      vec4 a = texelFetch(tShade, c, 0), g = texelFetch(tAir, c, 0);
      float w = 1.0 / (0.002 + abs(a.w - here) / here), k = 1.0 / (0.01 + abs(g.w - near0) / near0);
      s += vec4(a.xyz, 1.0) * w; glow += g.rgb * k; lit += k;
    }
    s.xyz /= s.w; glow /= lit;
    // Ce qui rayonne ne s'éteint pas, et la brume devant un creux n'est pas dans le creux.
    float light = dot(color.rgb, vec3(0.3, 0.59, 0.11));
    float keep = max(smoothstep(1.2, 3.0, light), 1.0 - exp(-here * uDensity * 0.9) * (1.0 - smoothstep(0.55, 1.0, here / ${FADE}.0)));
    // Une matière claire se renvoie la lumière d'une paroi à l'autre : son creux reste plus clair, et prend sa couleur (Jimenez 2016).
    vec3 paint = clamp(mix(vec3(light), color.rgb, 0.55) * mix(0.34, 1.3, smoothstep(0.35, 1.0, s.z)), 0.0, 0.7);
    float open = s.x;
    vec3 dim = max(vec3(open), ((open * (2.0404 * paint - 0.3324) + (-4.7951 * paint + 0.6417)) * open + (2.7552 * paint + 0.6903)) * open);
    // Sur une tôle presque noire, le même creux ferait une tache : il y est retenu.
    dim = mix(vec3(1.0), pow(dim, vec3(mix(1.25, 2.0, smoothstep(0.03, 0.2, light)))), s.z);
    dim *= mix(mix(0.7, 0.42, smoothstep(0.03, 0.2, light)), 1.0, s.y);
    color.rgb *= mix(vec3(1.0), dim, uForce * (1.0 - keep));
    if (uShow) color.rgb = vec3(s.x * (0.5 + 0.5 * s.y));
    else color.rgb = airOver(color.rgb, normalize(mat3(uCam) * vec3((vUv * 2.0 - 1.0 + uSight.zw) * uSight.xy, -1.0)), glow * uAir);
    gl_FragColor = color;
  }`;

const small = (type: THREE.TextureDataType, format: THREE.PixelFormat = THREE.RGBAFormat) =>
  new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type, format, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });

export class Shade extends Pass {
  private far = small(THREE.FloatType, THREE.RedFormat);
  /** Deux paires, brute et lissée : l'occlusion, puis l'air. */
  private rough = small(THREE.HalfFloatType);
  private soft = small(THREE.HalfFloatType);
  private mist = small(THREE.HalfFloatType);
  private veil = small(THREE.HalfFloatType);
  private shared = {
    tDepth: { value: null as THREE.Texture | null }, tFar: { value: this.far.texture }, uLine: { value: new THREE.Vector2() },
    uSight: { value: new THREE.Vector4() }, uPix: { value: new THREE.Vector2() }, uCam: { value: new THREE.Matrix4() },
  };
  readonly shafts = new Shafts(this.shared);
  private shrink = pass(SHRINK, this.shared);
  private gather = pass(GATHER, { ...this.shared, ...this.shafts.sun.uniforms, uSunView: { value: new THREE.Vector3() }, uLens: { value: new THREE.Vector2() }, uPower: { value: 0 }, uReaches: { value: 6 } });
  private smooth = pass(SMOOTH, { tRough: { value: null }, uTight: { value: 40 } });
  readonly lay = pass(LAY, { ...air, ...this.shared, ...this.shafts.tune, uTo: this.shafts.own.uTo, uGlare: this.shafts.own.uGlare, tDiffuse: { value: null }, tShade: { value: this.soft.texture }, tAir: { value: this.veil.texture }, uForce: { value: 1 }, uAir: { value: 1 }, uShow: { value: false } });
  /** Le soleil et sa carte d'ombres. Sans lui, l'occlusion marche quand même, et il n'y a pas de rayons. */
  light: THREE.DirectionalLight | null = null;
  /** La taille de l'image : les petites cibles ne prennent de place que si la passe sert. */
  private size = new THREE.Vector2(1, 1);

  constructor(public camera: THREE.PerspectiveCamera, public sun: THREE.Vector3) {
    super();
  }
  /** Les rayons dans la poussière ; sans eux, il reste l'occlusion. */
  rays = true;
  /** Qualité pleine ou réduite : le nombre de pas, dans l'air et autour de chaque point. */
  set full(yes: boolean) {
    this.shafts.steps = yes ? 16 : 9;
    matter(this.gather).uniforms.uReaches.value = yes ? 6 : 4;
  }
  private get targets() { return [this.far, this.rough, this.soft, this.mist, this.veil]; }
  private paint(renderer: THREE.WebGLRenderer, quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  override setSize(width: number, height: number) {
    this.size.set(width, height);
    this.shared.uPix.value.set(1 / width, 1 / height);
    // Éteinte, elle rend sa mémoire ; rallumée, les cibles se refont toutes seules.
    for (const t of this.targets) if (this.enabled) t.setSize(Math.max(1, (width + 1) >> 1), Math.max(1, (height + 1) >> 1));
    else t.dispose();
  }
  override dispose() {
    for (const t of this.targets) t.dispose();
    for (const q of [this.shrink, this.gather, this.smooth, this.lay]) { q.material.dispose(); q.dispose(); }
    this.shafts.dispose();
  }

  private soften(renderer: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget, tight: number) {
    const { uniforms } = matter(this.smooth);
    uniforms.tRough.value = from.texture;
    uniforms.uTight.value = tight;
    this.paint(renderer, this.smooth, to);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const { shared, camera, shafts, light, size } = this, P = camera.projectionMatrix.elements;
    shared.tDepth.value = readBuffer.depthTexture;
    shared.uLine.value.set(P[10], P[14]);
    shared.uSight.value.set(1 / P[0], 1 / P[5], P[8], P[9]);
    shared.uCam.value.copy(camera.matrixWorld);
    const around = matter(this.gather), end = matter(this.lay).uniforms;
    (around.uniforms.uSunView.value as THREE.Vector3).copy(this.sun).transformDirection(camera.matrixWorldInverse);
    // Pixels de la petite image pour un mètre vu à un mètre.
    (around.uniforms.uLens.value as THREE.Vector2).set(P[0] * size.x, P[5] * size.y).multiplyScalar(0.25);
    around.uniforms.uPower.value = light?.intensity ?? 11 * (1 - 0.82 * air.uStorm.value);
    const rays = this.rays && !!light && end.uAir.value > 0;
    shafts.sun.look(light, around, shafts.material);
    this.paint(renderer, this.shrink, this.far);
    this.paint(renderer, this.gather, this.rough);
    this.soften(renderer, this.rough, this.soft, 40);
    if (rays) {
      shafts.render(renderer, camera, light, this.mist);
      this.soften(renderer, this.mist, this.veil, 8);
    }
    end.tAir.value = rays ? this.veil.texture : null;
    end.tDiffuse.value = readBuffer.texture;
    this.paint(renderer, this.lay, this.renderToScreen ? null : writeBuffer);
  }
}
