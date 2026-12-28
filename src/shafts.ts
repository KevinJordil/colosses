import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { air } from './materials';

/**
 * La lumière dans l'air. On avance le long du regard et, à chaque pas, on demande à la carte d'ombres du soleil si cet endroit est éclairé.
 * Deux choses en sortent. Là où l'air est à l'ombre, on retire à la brume (`throughDust`) la part de soleil qu'elle croyait avoir.
 * Et une poussière de plus, au ras du sol, renvoie le soleil vers l'œil : très fort face à lui, presque rien dans son dos.
 * Le résultat s'ajoute à l'image, en plus ou en moins ; c'est `shade.ts` qui le pose, avec l'occlusion.
 */

export const QUAD = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }));
export const matter = (q: FullScreenQuad) => q.material as THREE.ShaderMaterial;

/** D'un pixel à demi-définition à sa place devant l'œil. `tFar` : la distance en mètres le long de l'axe. */
export const SIGHT = /* glsl */ `
  uniform highp sampler2D tFar; uniform vec4 uSight; uniform vec2 uPix; varying vec2 vUv;
  float farAt(ivec2 c) { return texelFetch(tFar, clamp(c, ivec2(0), textureSize(tFar, 0) - 1), 0).r; }
  /** Le regard, long de 1 m le long de l'axe. Un pixel de la petite image en vaut un sur deux de la grande : le même, pas une moyenne. */
  vec3 lookAt(ivec2 c) { return vec3((((vec2(c) * 2.0 + 0.5) * uPix * 2.0 - 1.0) + uSight.zw) * uSight.xy, -1.0); }
  /** Les seize premiers entiers, mêlés sur un carré de 4 × 4 : un lissage de la même taille efface le grain sans reste. */
  float weave(ivec2 c) { c &= 3; int k = c.x ^ c.y; return float(((k & 1) << 3) | ((c.y & 1) << 2) | (k & 2) | ((c.y & 2) >> 1)) / 16.0; }`;

/**
 * Lire la carte d'ombres du soleil. three la donne en mode « comparaison » (PCFShadowMap) ou en profondeur simple (les autres) :
 * les deux ne se lisent pas avec le même outil, alors la matière se recompile si la carte change de mode.
 */
export const SUNMAP = /* glsl */ `
  #ifdef COMPARED
    uniform highp sampler2DShadow tSun;
  #else
    uniform highp sampler2D tSun;
  #endif
  uniform mat4 uSunMat; uniform float uSunOn;
  /** 1 : au soleil. Hors de la carte aussi, avec un fondu au bord. */
  float sunny(vec3 s) {
    vec2 b = min(s.xy, 1.0 - s.xy);
    float in0 = smoothstep(0.0, 0.07, min(b.x, b.y)) * step(s.z, 1.0) * uSunOn;
    #ifdef COMPARED
      return mix(1.0, texture(tSun, s), in0);
    #else
      return mix(1.0, step(s.z, texture(tSun, s.xy).r), in0);
    #endif
  }`;

export class SunMap {
  readonly uniforms = { tSun: { value: null as THREE.Texture | null }, uSunMat: { value: new THREE.Matrix4() }, uSunOn: { value: 0 } };
  /** À appeler avant de dessiner : `users` sont les matières qui la lisent. */
  look(light: THREE.DirectionalLight | null, ...users: THREE.ShaderMaterial[]) {
    const map = light?.shadow.map?.depthTexture ?? null, { tSun, uSunMat, uSunOn } = this.uniforms;
    tSun.value = map;
    uSunOn.value = map ? 1 : 0;
    if (light) uSunMat.value.copy(light.shadow.matrix);
    if (!map) return;
    for (const m of users) if ('COMPARED' in m.defines !== !!map.compareFunction) {
      if (map.compareFunction) m.defines.COMPARED = '';
      else delete m.defines.COMPARED;
      m.needsUpdate = true;
    }
  }
}

/** Jusqu'où on avance, en mètres ; et combien de machines soulèvent de la poussière à la fois. */
const REACH = 170, PLUMES = 4;

/**
 * Poser l'air sur l'image. `a` : soleil retiré à la brume, poussière éclairée devant ce point, lueur des lampes.
 * La poussière éclairée couvre autant qu'elle brille : sur le sable déjà clair elle ne se voit pas, devant une tôle à l'ombre elle fait un rai.
 */
export const VEIL = /* glsl */ `
  uniform vec3 uHaze; uniform vec3 uSun; uniform float uStorm; uniform vec3 uTo; uniform vec3 uGlare; uniform vec4 uTune;
  float lean(float c, float g) { float k = 1.0 - g * c; return (1.0 - g * g) / (k * k); }
  vec3 airOver(vec3 color, vec3 dir, vec3 a) {
    // La part de soleil que la brume croit avoir partout (la même formule que hazeToward).
    float back = max(dot(dir, uSun), 0.0);
    vec3 owed = uHaze * mix(0.35, 0.62, uStorm) + vec3(0.62, 0.4, 0.21) * (0.35 * back * back * back + 0.5 * pow(back, 14.0)) * (1.0 - 0.75 * uStorm);
    // À l'ombre, l'air perd ce soleil et tire vers une brume éteinte, sans jamais noircir ce qui est déjà sombre ; par une trouée, il en gagne.
    color = mix(color, min(color, uHaze * 0.22), 1.0 - exp(min(a.x, 0.0))) + owed * max(a.x, 0.0);
    // La poussière de plus : Henyey-Greenstein (forme de Schlick), presque toute vers l'avant.
    float ahead = lean(dot(dir, uTo), 0.6);
    vec3 bright = uHaze * 0.6 + uGlare * ahead * 0.03;
    return mix(color, bright, 1.0 - exp(-a.y * min(0.1 + ahead * 0.5, 1.6) * (1.0 - 0.6 * uStorm))) + vec3(1.0, 0.52, 0.22) * a.z;
  }`;

const MARCH = /* glsl */ `
  ${SIGHT}
  ${SUNMAP}
  uniform sampler2D uDetail; uniform float uTime; uniform float uStorm; uniform float uDensity;
  uniform mat4 uCam; uniform vec3 uTo; uniform float uFloor; uniform vec4 uTune;
  uniform int uSteps; uniform vec4 uPlume[${PLUMES}]; uniform int uPlumes;
  uniform vec4 uFire; uniform vec4 uBeam; uniform vec3 uBeamTo; uniform vec2 uLamps;
  void main() {
    ivec2 me = ivec2(gl_FragCoord.xy);
    float far = farAt(me);
    vec3 look = lookAt(me);
    float stretch = length(look);
    vec3 eye = uCam[3].xyz, dir = mat3(uCam) * look / stretch;
    float end = min(far * stretch, ${REACH}.0), noise = weave(me) + 0.03125;
    vec3 s0 = (uSunMat * vec4(eye, 1.0)).xyz, s1 = (uSunMat * vec4(dir, 0.0)).xyz;

    // Deux axes en travers du soleil : les trouées de la tempête s'y lisent comme à travers un rideau percé.
    vec3 side = normalize(cross(uTo, vec3(0.0, 1.0, 0.0))), over = cross(side, uTo);

    float air0 = 0.0, gain = 0.0, loss = 0.0, was = 0.0;
    for (int i = 0; i < uSteps; i++) {
      // Des pas plus serrés près de l'œil.
      float x = (float(i) + 1.0) / float(uSteps), y = (float(i) + noise) / float(uSteps);
      float edge = end * x * sqrt(x), t = end * y * sqrt(y), dt = edge - was;
      was = edge;
      vec3 q = eye + dir * t;
      float lit = sunny(s0 + s1 * t);
      float open = 1.0;
      if (uStorm > 0.05) {
        vec2 g = vec2(dot(q, side), dot(q, over)) + uTime * vec2(5.0, 1.2);
        float n = textureLod(uDetail, g * 0.0052, 1.0).r * 0.65 + textureLod(uDetail, g * 0.0173 + 0.3, 1.0).r * 0.35;
        open = mix(1.0, 0.25 + 1.15 * smoothstep(0.42, 0.68, n), uStorm);
      }
      float thick = uDensity * 1.3 * exp(-0.02 * max(q.y, -14.0));
      float low = exp(-max(q.y - uFloor, 0.0) * uTune.y);
      float puff = textureLod(uDetail, q.xz * 0.011 - uTime * vec2(0.03, 0.018) + q.y * 0.013, 1.0).r;
      float dust = uTune.x * low * (0.35 + 1.5 * smoothstep(0.3, 0.7, puff));
      for (int k = 0; k < uPlumes; k++) {
        vec3 r = (q - uPlume[k].xyz) * vec3(1.0, 2.2, 1.0);
        dust += uTune.z * exp(-dot(r, r) / (uPlume[k].w * uPlume[k].w)) * (0.3 + 1.4 * puff);
      }
      dust *= 1.0 - smoothstep(0.55, 1.0, t / ${REACH}.0);
      float through = exp(-air0 - 0.5 * thick * dt);
      air0 += thick * dt;
      loss += through * dt * (thick * (lit * open - 1.0) + dust * uTune.w * (1.0 - 0.75 * uStorm) * (lit - 1.0));
      gain += through * dust * dt * lit * open;
    }
    float lamps = 0.0;

    // La gueule du four : une lampe nue dans la poussière s'intègre d'un coup, sans avancer pas à pas.
    float murk = uDensity * 1.3 + uTune.x * 0.5;
    if (uFire.w > 0.0) {
      vec3 to = uFire.xyz - eye;
      float at = dot(to, dir), off = sqrt(max(dot(to, to) - at * at, 0.0) + 0.6), full = far * stretch;
      float seen = (atan((full - at) / off) + atan(at / off)) / off;
      lamps += uLamps.x * murk * max(seen - 2.6 / uFire.w, 0.0) * exp(-murk * max(at, 0.0));
    }
    // Le phare : quelques pas répartis selon l'angle vu de la lampe, là où elle éclaire le plus.
    if (uBeam.w > 0.0) {
      vec3 to = uBeam.xyz - eye;
      float at = dot(to, dir), off = sqrt(max(dot(to, to) - at * at, 0.0) + 0.25), full = min(far * stretch, at + uBeam.w);
      float from = atan(-max(min(at, uBeam.w), 0.0) / off), till = atan((full - at) / off), sum = 0.0;
      if (till > from) for (int i = 0; i < 8; i++) {
        float t = at + off * tan(mix(from, till, (float(i) + noise) / 8.0));
        vec3 q = eye + dir * t - uBeam.xyz;
        float d = length(q), c = dot(q, uBeamTo) / max(d, 1e-3);
        sum += smoothstep(0.91, 0.985, c) * (1.0 - smoothstep(0.5, 1.0, d / uBeam.w)) * exp(-murk * (d + max(t, 0.0)));
      }
      lamps += uLamps.y * murk * sum * max(till - from, 0.0) / (8.0 * off);
    }
    gl_FragColor = vec4(loss, gain, lamps, min(far, ${REACH}.0));
  }`;

export class Shafts {
  /** Le soleil lu dans sa carte, partagé avec l'occlusion. */
  readonly sun = new SunMap();
  readonly tune = {
    /** Poussière au ras du sol (par mètre), son amincissement avec la hauteur, celle des machines, et ce que l'ombre y pèse. */
    uTune: { value: new THREE.Vector4(0.00038, 0.022, 0.002, 38) },
  };
  readonly own = {
    uSteps: { value: 16 },
    uCam: { value: new THREE.Matrix4() }, uTo: { value: new THREE.Vector3() }, uGlare: { value: new THREE.Color() }, uFloor: { value: 0 },
    uPlume: { value: Array.from({ length: PLUMES }, () => new THREE.Vector4()) }, uPlumes: { value: 0 },
    uFire: { value: new THREE.Vector4() }, uBeam: { value: new THREE.Vector4() }, uBeamTo: { value: new THREE.Vector3() }, uLamps: { value: new THREE.Vector2() },
  };
  private march: FullScreenQuad;
  /** Les lumières de ma machine : la gueule du four et le phare. */
  fire: THREE.PointLight | null = null;
  beam: THREE.SpotLight | null = null;
  private at = new THREE.Vector3();

  constructor(shared: Record<string, THREE.IUniform>) {
    this.march = pass(MARCH, { ...air, ...shared, ...this.sun.uniforms, ...this.tune, ...this.own }, {});
  }
  get material() { return matter(this.march); }
  /** Combien de pas. Une valeur, et non une matière à refaire : la qualité change en pleine partie sans à-coup. */
  set steps(n: number) { this.own.uSteps.value = n; }

  dispose() {
    this.march.material.dispose();
    this.march.dispose();
  }

  /** Les machines qui roulent soulèvent de la poussière : on la sait là où elles sont, pour que leur ombre y tombe. */
  stir(list: Iterable<{ position: THREE.Vector3; body: THREE.Object3D; yaw: number; pace: number; plan: { l: number } }>) {
    const { uPlume, uPlumes } = this.own;
    let n = 0;
    for (const m of list) {
      const force = THREE.MathUtils.clamp(Math.abs(m.pace) / 5, 0, 1);
      if (n === PLUMES || force < 0.05) continue;
      const reach = m.plan.l * 0.9, back = -Math.sign(m.pace) * reach;
      uPlume.value[n++].set(m.position.x + Math.sin(m.yaw) * back, m.body.position.y, m.position.z + Math.cos(m.yaw) * back, reach * (0.5 + 0.5 * force));
    }
    uPlumes.value = n;
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, light: THREE.DirectionalLight, target: THREE.WebGLRenderTarget) {
    const { own, fire, beam, at } = this;
    own.uCam.value.copy(camera.matrixWorld);
    own.uTo.value.copy(light.position).sub(light.target.position).normalize();
    own.uGlare.value.copy(light.color).multiplyScalar(light.intensity);
    own.uFloor.value = light.target.position.y;
    const inside = (o: THREE.Object3D | null) => { while (o?.parent) o = o.parent; return !!o && light.parent === o; };
    own.uFire.value.w = own.uBeam.value.w = 0;
    if (fire && fire.intensity > 0 && inside(fire)) {
      at.setFromMatrixPosition(fire.matrixWorld);
      own.uFire.value.set(at.x, at.y, at.z, fire.distance);
      own.uLamps.value.x = fire.intensity / (4 * Math.PI);
    }
    // En plein jour, un phare ne se voit pas dans l'air.
    const dark = THREE.MathUtils.smoothstep(air.uStorm.value, 0.25, 0.7);
    if (beam && beam.intensity > 0 && dark > 0 && inside(beam)) {
      at.setFromMatrixPosition(beam.matrixWorld);
      own.uBeam.value.set(at.x, at.y, at.z, beam.distance);
      own.uBeamTo.value.setFromMatrixPosition(beam.target.matrixWorld).sub(at).normalize();
      own.uLamps.value.y = (beam.intensity * dark) / 1.8;
    }
    renderer.setRenderTarget(target);
    this.march.render(renderer);
  }
}
