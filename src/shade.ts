import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * L'ombre fine, celle que la grande carte d'ombres ne voit pas : dans les creux, sous les tôles, au pied de chaque objet.
 * Elle se lit dans la profondeur de l'image, à demi-définition, puis se pose sur l'image finale en respectant les contours.
 */
const HEAD = /* glsl */ `
  uniform highp sampler2D tDepth; uniform mat4 uProj; uniform mat4 uBack; uniform vec2 uPix; varying vec2 vUv;
  // Par pixels entiers : à demi-définition, une position tombe pile entre deux pixels, et des bandes apparaissent.
  vec3 pixel(ivec2 c) {
    c = clamp(c, ivec2(0), textureSize(tDepth, 0) - 1);
    vec4 p = uBack * vec4(vec3((vec2(c) + 0.5) * uPix, texelFetch(tDepth, c, 0).r) * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  vec3 spot(vec2 uv) { return pixel(ivec2(uv / uPix));
  }`;
const VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FADE = 190;

const GATHER = /* glsl */ `
  ${HEAD}
  uniform vec3 uSunView; uniform float uTick;
  const float PI = 3.14159265;
  float acosish(float x) { float r = (-0.156583 * abs(x) + 1.570796) * sqrt(max(0.0, 1.0 - abs(x))); return x >= 0.0 ? r : PI - r; }
  void main() {
    ivec2 me = ivec2(gl_FragCoord.xy) * 2;
    if (texelFetch(tDepth, me, 0).r >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 p = pixel(me);
    vec2 here = (vec2(me) + 0.5) * uPix;
    float far = -p.z;
    if (far > ${FADE}.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
    // La normale, prise du côté où la surface continue.
    vec3 l = p - pixel(me - ivec2(1, 0)), r = pixel(me + ivec2(1, 0)) - p;
    vec3 b = p - pixel(me - ivec2(0, 1)), t = pixel(me + ivec2(0, 1)) - p;
    vec3 n = normalize(cross(me.x > 0 && abs(l.z) < abs(r.z) ? l : r, me.y > 0 && abs(b.z) < abs(t.z) ? b : t));
    vec3 v = normalize(-p);
    p += n * far * 0.0025;
    vec2 cell = floor(gl_FragCoord.xy);
    float noise = fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
    float noise2 = fract(noise * 7.13 + 0.37 * mod(cell.x + cell.y * 2.0, 5.0));

    float radius = clamp(far * 0.055, 0.35, 5.0);
    float reach = min(radius * uProj[1][1] * 0.5 / far, 0.16);
    vec2 aspect = vec2(uPix.x / uPix.y, 1.0);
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
      for (int i = 0; i < 4; i++) {
        float k = (float(i) + noise2) / 4.0;
        vec2 off = dir * aspect * (k * k * reach + 2.0 * uPix.y);
        vec3 a = spot(here + off) - p, c = spot(here - off) - p;
        float da = length(a), dc = length(c);
        h0 = max(h0, mix(low0, dot(a, v) / da, clamp(1.6 - 1.6 * da / radius, 0.0, 1.0)));
        h1 = max(h1, mix(low1, dot(c, v) / dc, clamp(1.6 - 1.6 * dc / radius, 0.0, 1.0)));
      }
      float a0 = -acosish(h1), a1 = acosish(h0), sinN = sin(turn);
      open += len * (cosN + 2.0 * a0 * sinN - cos(2.0 * a0 - turn) + cosN + 2.0 * a1 * sinN - cos(2.0 * a1 - turn)) * 0.25;
    }
    open = clamp(open * 0.5, 0.0, 1.0);

    // Ombre de contact : quelques pas vers le soleil.
    float hit = 0.0;
    float facing = dot(n, uSunView);
    if (facing > 0.12 && far < 110.0) {
      float span = clamp(far * 0.045, 0.25, 4.0);
      for (int i = 0; i < 9; i++) {
        float k = (float(i) + 0.3 + noise * 0.7) / 9.0;
        vec3 q = p + n * far * 0.002 + uSunView * span * k * k;
        vec4 on = uProj * vec4(q, 1.0);
        vec2 uv = on.xy / on.w * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
        float gap = spot(uv).z - q.z;
        if (gap > far * 0.004 && gap < span * 0.4) { hit = 1.0 - k * k * 0.7; break; }
      }
    }
    gl_FragColor = vec4(open, 1.0 - hit, clamp(far / ${FADE}.0, 0.0, 1.0), 1.0);
  }`;

const SMOOTH = /* glsl */ `
  uniform sampler2D tShade; uniform vec2 uPix; varying vec2 vUv;
  void main() {
    vec4 c = texture2D(tShade, vUv);
    vec2 sum = c.xy; float total = 1.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      if (i == 0 && j == 0) continue;
      vec4 s = texture2D(tShade, vUv + vec2(float(i), float(j)) * uPix);
      float w = max(0.0, 1.0 - abs(s.z - c.z) * 40.0 / (0.02 + c.z));
      sum += s.xy * w; total += w;
    }
    gl_FragColor = vec4(sum / total, c.z, 1.0);
  }`;

const LAY = /* glsl */ `
  ${HEAD}
  uniform sampler2D tDiffuse; uniform sampler2D tShade; uniform vec2 uHalf; uniform float uForce; uniform bool uShow;
  void main() {
    vec4 color = texture2D(tDiffuse, vUv);
    // Un seul reflet de soleil sur un verre ou un rivet peut valoir mille fois le reste : il ferait une boule de lumière.
    color.rgb = min(color.rgb, vec3(1000.0));
    color.rgb *= min(1.0, 9.0 / max(max(color.r, color.g), max(color.b, 1e-4)));
    float raw = texture2D(tDepth, vUv).r;
    vec2 shade = vec2(1.0);
    float here = -spot(vUv).z / ${FADE}.0;
    if (raw < 0.99999 && here < 1.0) {
      // Les quatre voisins à demi-définition ; on ne garde que ceux de la même surface.
      vec2 g = vUv / uHalf - 0.5;
      vec2 f = fract(g);
      vec2 base = (floor(g) + 0.5) * uHalf;
      vec2 sum = vec2(0.0); float total = 0.0;
      for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
        vec3 s = texture2D(tShade, base + vec2(float(i), float(j)) * uHalf).xyz;
        float w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) / (0.0004 + abs(s.z - here)) + 1e-4;
        sum += s.xy * w; total += w;
      }
      shade = mix(sum / total, vec2(1.0), smoothstep(0.55, 1.0, here));
    }
    // Un creux garde un peu de la couleur de la matière qui l'entoure ; ce qui rayonne ne s'éteint pas.
    float light = dot(color.rgb, vec3(0.3, 0.59, 0.11));
    float keep = smoothstep(1.2, 3.0, light);
    float open = pow(shade.x, 1.45);
    vec3 dim = mix(vec3(1.0), mix(vec3(open), sqrt(vec3(open)), clamp(color.rgb * 0.5, 0.0, 1.0)), uForce);
    dim *= mix(1.0, mix(0.42, 1.0, shade.y), uForce);
    gl_FragColor = vec4(uShow ? vec3(shade.x * (0.5 + 0.5 * shade.y)) : color.rgb * mix(dim, vec3(1.0), keep), color.a);
  }`;

export class Shade extends Pass {
  private half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private soft = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private shared = { tDepth: { value: null as THREE.Texture | null }, uProj: { value: new THREE.Matrix4() }, uBack: { value: new THREE.Matrix4() }, uPix: { value: new THREE.Vector2() } };
  private gather = this.quad(GATHER, { uSunView: { value: new THREE.Vector3() }, uTick: { value: 0 } });
  private smooth = this.quad(SMOOTH, { tShade: { value: null }, uPix: { value: new THREE.Vector2() } });
  readonly lay = this.quad(LAY, { tDiffuse: { value: null }, tShade: { value: null }, uHalf: { value: new THREE.Vector2() }, uForce: { value: 1 }, uShow: { value: false } });

  constructor(private camera: THREE.PerspectiveCamera, private sun: THREE.Vector3) {
    super();
    for (const t of [this.half, this.soft]) t.texture.minFilter = t.texture.magFilter = THREE.NearestFilter;
  }
  private quad(fragmentShader: string, uniforms: Record<string, THREE.IUniform>) {
    return new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { ...this.shared, ...uniforms }, depthTest: false, depthWrite: false }));
  }
  private paint(renderer: THREE.WebGLRenderer, quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }

  override setSize(width: number, height: number) {
    const [w, h] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
    this.half.setSize(w, h);
    this.soft.setSize(w, h);
    this.shared.uPix.value.set(1 / width, 1 / height);
    ((this.smooth.material as THREE.ShaderMaterial).uniforms.uPix.value as THREE.Vector2).set(1 / w, 1 / h);
    ((this.lay.material as THREE.ShaderMaterial).uniforms.uHalf.value as THREE.Vector2).set(1 / w, 1 / h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const { shared, camera } = this;
    shared.tDepth.value = readBuffer.depthTexture;
    shared.uProj.value.copy(camera.projectionMatrix);
    shared.uBack.value.copy(camera.projectionMatrixInverse);
    const of = (q: FullScreenQuad) => (q.material as THREE.ShaderMaterial).uniforms;
    (of(this.gather).uSunView.value as THREE.Vector3).copy(this.sun).transformDirection(camera.matrixWorldInverse);
    this.paint(renderer, this.gather, this.half);
    of(this.smooth).tShade.value = this.half.texture;
    this.paint(renderer, this.smooth, this.soft);
    of(this.lay).tShade.value = this.soft.texture;
    of(this.lay).tDiffuse.value = readBuffer.texture;
    this.paint(renderer, this.lay, this.renderToScreen ? null : writeBuffer);
  }
}
