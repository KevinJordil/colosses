import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { air, DUST } from './materials';

/**
 * Le ciel d'une fin d'après-midi au désert : bleu passé au zénith, voilé de poussière claire à l'horizon,
 * des cirrus étirés par le vent très haut, et quelques bancs plus bas que le soleil éclaire par la tranche.
 *
 * C'est une image panoramique à haute dynamique, gravée par la carte graphique : le soleil y est vraiment des centaines de fois
 * plus fort que le ciel, et les nuages y sont de vrais volumes. Trois images se relaient : on montre le fondu entre les deux
 * premières pendant que la troisième, un peu plus tard dans la journée, se grave ligne par ligne.
 * L'acier et les flaques reflètent la même image (`reflections`), tempête comprise.
 */

/** Largeur, hauteur et finesse des images : seulement le ciel, du ras du sol (en bas) au zénith (en haut). Pour la qualité basse, la moyenne, la haute. */
const SIZES = [[1536, 384, 32], [2048, 512, 44], [3072, 768, 56]] as const;
/** Secondes entre deux images. Les nuages y avancent de deux ou trois points : le fondu ne se voit pas. */
const STEP = 10;

const HALF_TURN = Math.PI / 2;
/** Des directions vers l'image, et retour. Les lignes se serrent vers l'horizon : c'est là qu'on regarde. */
const PANO = /* glsl */ `
  vec2 panoAt(vec3 n) {
    float e = asin(clamp(n.y, 0.0, 1.0)) / ${HALF_TURN};
    return vec2(atan(n.x, n.z) * 0.15915494, sqrt(0.25 + 2.0 * e) - 0.5);
  }
  vec3 panoRay(vec2 uv) {
    float e = 0.5 * uv.y * (1.0 + uv.y) * ${HALF_TURN}, a = uv.x * 6.2831853;
    return vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e));
  }`;
const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** La gravure. Les longueurs sont en kilomètres. */
const ENGRAVE = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uSun; uniform float uWhen; uniform float uHeavy; uniform int uFine;
  ${PANO}
  const float LOW = 2.3, TOP = 3.5, HIGH = 8.5, EARTH = 6371.0;
  const vec3 LIGHT = vec3(1.0, 0.77, 0.52);
  float hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  const mat3 TURN = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
  float fbm(vec3 p, int octaves) {
    float sum = 0.0, a = 0.5, all = 0.0;
    for (int i = 0; i < 6; i++) {
      if (i >= octaves) break;
      sum += a * noise(p); all += a;
      p = TURN * p * 2.03 + 7.1; a *= 0.5;
    }
    return sum / all;
  }
  /** Distance à une couche : la Terre est ronde, au loin les nuages descendent sur l'horizon. */
  float reach(float high, float up) { float b = EARTH * up; return sqrt(b * b + 2.0 * EARTH * high + high * high) - b; }
  /** Où il y a des bancs, vu de dessus : de grandes plages vides entre eux. */
  float cover(vec2 p) {
    vec2 w = vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6);
    float n = fbm(vec3(w * vec2(0.075, 0.16), 3.7), 4);
    float c = smoothstep(0.575 - 0.22 * uHeavy, 0.735 - 0.14 * uHeavy, n);
    // Le soleil éclaire la plaine d'un jour franc : aucun banc ne reste devant lui.
    vec2 hole = (p + uWhen * vec2(0.0038, 0.0022) - uSun.xz / uSun.y * 2.9) * vec2(1.0, 0.45);
    return c * smoothstep(1.2, 3.4, length(hole) + 1.6 * (n - 0.5));
  }
  float density(vec3 p, float h, float c, bool fine) {
    if (c <= 0.0 || h <= 0.0 || h >= 1.0) return 0.0;
    p.xz -= uWhen * vec2(0.0038, 0.0022);
    // Un dessous presque plat, un dessus qui bourgeonne plus haut là où le banc est épais.
    float shape = smoothstep(0.0, 0.14, h) * (1.0 - smoothstep(0.25 + 0.45 * c, 0.45 + 0.55 * c, h));
    vec3 q = p * vec3(1.0, 1.35, 1.0) + vec3(0.0, uWhen * 0.0004, 0.0);
    float n = fbm(q * 1.15, fine ? 5 : 2);
    float d = n - mix(0.86, 0.4, c * shape);
    if (d <= 0.0 || !fine) return max(d, 0.0);
    // Les bords s'effilochent.
    float frayed = abs(noise(q * 6.1) * 2.0 - 1.0) * 0.55 + abs(noise(q * 13.7) * 2.0 - 1.0) * 0.3 + noise(q * 29.0) * 0.15;
    return max(0.0, d - frayed * 0.16 * (1.0 - smoothstep(0.02, 0.26, d))) * 1.35;
  }
  float lobe(float c, float g) { return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
  void main() {
    vec3 n = panoRay(vUv);
    float h = max(n.y, 0.0), toward = dot(n, uSun), front = max(toward, 0.0);
    // L'air lui-même : profond en haut, plus clair et plus chaud à mesure que le regard traverse la poussière.
    vec3 sky = mix(vec3(0.096, 0.146, 0.218), vec3(0.4, 0.4, 0.37), exp(-h * 3.2));
    sky *= 0.86 + 0.3 * smoothstep(-0.8, 0.9, toward);
    // L'auréole : large et douce, puis serrée autour du disque.
    sky += vec3(0.62, 0.42, 0.24) * (0.5 * pow(front, 5.0) + 0.9 * pow(front, 40.0));
    vec3 col = sky;
    float clear = 1.0, seen = 1.0;

    // Les cirrus : de la glace, sans épaisseur, peignée par le vent.
    float away = reach(HIGH, h);
    vec2 p = n.xz * away - uWhen * vec2(0.007, 0.004);
    // Vers l'horizon la perspective les écrase : leurs fils y feraient des lignes d'écran, ils fondent avant.
    vec2 w = vec2(dot(p, vec2(0.86, 0.51)), dot(p, vec2(-0.51, 0.86)));
    w.y += 3.2 * (fbm(vec3(w * 0.022, 1.0), 2) - 0.5) + 0.9 * (fbm(vec3(w * vec2(0.13, 0.3), 5.0), 4) - 0.5);
    float comb = mix(0.5, fbm(vec3(w * vec2(0.05, 0.3), 2.0), 6), 0.35 + 0.65 * exp(-away / 40.0)) * 0.6 + mix(0.5, fbm(vec3(w * vec2(0.28, 1.5), 8.0), 5), exp(-away / 26.0)) * 0.4;
    float field = fbm(vec3(w * vec2(0.026, 0.05), 11.0), 4);
    float ice = smoothstep(0.44, 0.92, comb * 0.6 + field * 0.58) * exp(-away / 40.0) * 1.25;
    vec3 frost = vec3(0.78, 0.71, 0.62) * (0.7 + 0.32 * min(lobe(toward, 0.62), 5.0));
    col = mix(col, frost, min(ice * 0.75, 0.8));
    clear *= 1.0 - 0.6 * ice;

    // Les bancs : un vrai volume, traversé pas à pas. Au ras de l'horizon il se perd dans la poussière.
    if (h > 0.02) {
      float from = reach(LOW, h), to = reach(TOP, h), haze = exp(-from / 26.0);
      int steps = uFine;
      float stride = (to - from) / float(steps);
      vec3 glow = vec3(0.0);
      // Trois rebonds de lumière dans le nuage : les suivants vont plus loin et n'ont presque plus de direction.
      float first = 0.62 * lobe(toward, 0.72) + 0.62 * lobe(toward, -0.35), second = 0.5 * lobe(toward, 0.4) + 0.4 * lobe(toward, -0.2) + 0.25, third = 1.0;
      for (int i = 0; i < 96; i++) {
        if (i >= steps || seen < 0.015) break;
        float t = from + stride * (float(i) + 0.5);
        float high = t * h + (t * t * (1.0 - h * h)) / (2.0 * EARTH);
        float k = (high - LOW) / (TOP - LOW);
        vec3 at = vec3(n.x * t, high, n.z * t);
        float c = cover(at.xz - uWhen * vec2(0.0038, 0.0022));
        float d = density(at, k, c, true);
        if (d <= 0.0) continue;
        // Ce qui se trouve entre ce point et le soleil lui fait de l'ombre.
        float thick = 0.0, last = 0.0;
        for (int j = 0; j < 5; j++) {
          float s = 0.07 * float((j + 1) * (j + 1));
          vec3 q = at + uSun * (s + last) * 0.5;
          // Si près, c'est encore le même banc : inutile de le rechercher.
          thick += density(q, (q.y - LOW) / (TOP - LOW), c, false) * (s - last);
          last = s;
        }
        thick *= 34.0;
        float edge = 1.0 - 0.55 * exp(-d * 26.0);
        vec3 lit = LIGHT * (0.36 * min(first, 9.0) * exp(-thick) * edge + 0.34 * second * exp(-0.34 * thick) + 0.2 * third * exp(-0.1 * thick));
        // Dessus, le bleu du ciel ; dessous, le sable renvoie du chaud.
        lit += mix(vec3(0.17, 0.145, 0.12), vec3(0.16, 0.185, 0.225), clamp(k, 0.0, 1.0)) * (0.75 + 0.5 * k);
        lit *= 1.0 - 0.35 * uHeavy;
        float gone = 1.0 - exp(-d * 34.0 * min(stride, 0.35));
        glow += lit * gone * seen;
        seen *= 1.0 - gone;
      }
      float full = 1.0 - seen;
      if (full > 0.0) col = mix(col, glow / full, full * haze);
      clear *= 1.0 - full * (0.4 + 0.6 * haze);
    }
    // Le disque, tel quel : quatre ou cinq cents fois le bleu d'à côté.
    col += vec3(186.0, 136.0, 86.0) * smoothstep(0.99955, 0.99975, toward) * clear * clear;
    gl_FragColor = vec4(col, 1.0 - clear);
  }`;

/** L'image gravée, puis ce qui change à chaque instant : la poussière de l'horizon et la tempête, les mêmes que sur le sol (`hazeToward`). */
const LOOK = /* glsl */ `
  ${DUST}
  ${PANO}
  uniform sampler2D uSkyA; uniform sampler2D uSkyB; uniform float uSkyMix;
  vec3 skyToward(vec3 n, float most) {
    vec2 at = panoAt(n);
    vec3 col = textureLod(uSkyA, at, 0.0).rgb;
    if (uSkyMix > 0.0) col = mix(col, textureLod(uSkyB, at, 0.0).rgb, uSkyMix);
    // Le soleil perce mal la poussière : il s'éteint avant le reste du ciel.
    vec3 hot = max(col - 5.0, 0.0);
    col -= hot;
    float h = max(n.y, 0.0);
    float bank = textureLod(uDetail, vec2(atan(n.x, n.z) * 0.477465 - uTime * 0.002, h * 0.8 + uTime * 0.0004), 0.0).r;
    // Une tempête qui vient ou qui tombe remplit d'abord le bas du ciel : une tour au loin n'y est jamais plus claire que lui.
    float veil = max(smoothstep(0.2 + 0.1 * bank, -0.02, n.y), min(1.0, uStorm * mix(4.0, 1.0, smoothstep(0.0, 0.65, n.y))) * mix(1.0, 0.82 + 0.18 * bank, smoothstep(0.0, 0.3, n.y)));
    veil *= veil * (3.0 - 2.0 * veil);
    float left = (1.0 - veil) * (1.0 - 0.97 * uStorm);
    return min(mix(col, hazeToward(n, bank), veil) + hot * left * left, vec3(most));
  }`;

const blank = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1);
blank.needsUpdate = true;
const shown = { ...air, uSkyA: { value: blank as THREE.Texture }, uSkyB: { value: blank as THREE.Texture }, uSkyMix: { value: 0 } };

export function createSky(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(2900, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: shown,
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // Les petits ordinateurs n'ont pas la passe qui borne les éclats avant le halo (shade.ts).
      fragmentShader: `varying vec3 d;\n${LOOK}\nvoid main() { gl_FragColor = vec4(skyToward(normalize(d), uPlain > 0.5 ? 26.0 : 1000.0), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    }),
  );
  // En dernier des objets pleins : on ne calcule que le ciel qui se voit.
  mesh.renderOrder = 100;
  return mesh;
}

/** Ce que three ne montre pas : de quoi étaler le flou des reflets sur plusieurs images. */
type Internals = { _cubeMapGenerator?: { render: (...a: unknown[]) => void } };

class Heaven {
  private skies: THREE.WebGLRenderTarget[] = [];
  private graver = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uSun: air.uSun, uWhen: { value: 0 }, uHeavy: { value: 0 }, uFine: { value: 64 } },
    vertexShader: FLAT, fragmentShader: ENGRAVE, depthTest: false, depthWrite: false,
  }));
  /** Tout autour, sol compris : ce que voit une tôle. Le soleil y est borné, il éclaire déjà comme une lampe : sinon il compterait deux fois. */
  private around = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: shown, vertexShader: FLAT, depthTest: false, depthWrite: false,
    fragmentShader: /* glsl */ `varying vec2 vUv;\n${LOOK}
      void main() {
        float a = (vUv.x - 0.5) * 6.2831853, e = (vUv.y - 0.5) * 3.14159265;
        vec3 n = vec3(cos(e) * cos(a), sin(e), cos(e) * sin(a));
        // Le sable éclairé renvoie une lueur chaude dans les ombres ; en tempête il s'éteint avec le soleil.
        vec3 sand = vec3(0.3, 0.205, 0.125) * (1.0 - 0.5 * uStorm);
        gl_FragColor = vec4(mix(sand, skyToward(n, 2.6), smoothstep(-0.056, -0.04, n.y)), 1.0);
      }`,
  }));
  private world: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private mirror: THREE.WebGLCubeRenderTarget | null = null;
  /** L'heure des nuages, à part de celle du jeu : ni saut ni retour en arrière. */
  private now = 0;
  private last = 0;
  private born = 0;
  private rows = 0;
  private heavy = 0;
  /** Étape du reflet en cours (0 : rien à faire), et ce qu'il montrait la dernière fois. */
  private stage = 0;
  private storm = -1;
  private when = -1;
  /** Rang dans SIZES. */
  private size = -1;

  /** Grave les lignes `start` à `end` de cette image, telle que sera le ciel à l'instant `when`. */
  private engrave(renderer: THREE.WebGLRenderer, sky: THREE.WebGLRenderTarget, when: number, start: number, end: number) {
    const { uniforms } = this.graver.material as THREE.ShaderMaterial;
    uniforms.uWhen.value = when;
    uniforms.uHeavy.value = this.heavy;
    uniforms.uFine.value = SIZES[this.size][2];
    sky.scissorTest = true;
    sky.scissor.set(0, start, sky.width, end - start);
    renderer.setRenderTarget(sky);
    this.graver.render(renderer);
  }

  /** Tout refaire d'un coup : au chargement, ou quand la qualité change. */
  private start(renderer: THREE.WebGLRenderer, size: number) {
    for (const s of this.skies) s.dispose();
    this.size = size;
    const [w, h] = SIZES[size];
    // Un petit ordinateur garde la même image : rien à regraver.
    this.skies = Array.from({ length: size ? 3 : 1 }, () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping }));
    this.heavy = air.uStorm.value;
    this.born = this.now;
    this.rows = 0;
    // Par tranches : une petite carte graphique qui resterait trop longtemps sur un seul dessin serait coupée par le système.
    this.skies.slice(0, 2).forEach((s, i) => { for (let y = 0; y < h; y += 48) this.engrave(renderer, s, this.born + i * STEP, y, y + 48); });
    this.show();
  }
  private show() {
    shown.uSkyA.value = this.skies[0].texture;
    shown.uSkyB.value = (this.skies[1] ?? this.skies[0]).texture;
    shown.uSkyMix.value = !this.size ? 0 : THREE.MathUtils.clamp((this.now - this.born) / STEP, 0, 1);
  }

  /** Une étape du reflet : l'image du tour, puis un étage de flou à la fois. `all` : toutes. */
  private reflect(renderer: THREE.WebGLRenderer, all: boolean) {
    this.world ??= new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    this.pmrem ??= new THREE.PMREMGenerator(renderer);
    if (all || this.stage === 1) {
      this.storm = air.uStorm.value;
      this.when = this.now;
      renderer.setRenderTarget(this.world);
      this.around.render(renderer);
    }
    const maker = (this.pmrem as unknown as Internals)._cubeMapGenerator;
    if (all || !this.mirror || !maker) {
      this.mirror = this.pmrem.fromEquirectangular(this.world.texture, this.mirror);
      this.stage = 0;
      return;
    }
    // three fait tous les étages d'affilée ; on n'en laisse passer qu'un par image.
    const { render } = maker, wanted = this.stage - 1;
    let k = 0;
    maker.render = (...a) => void (k++ === wanted && render.apply(maker, a));
    try {
      this.pmrem.fromEquirectangular(this.world.texture, this.mirror);
    } finally {
      maker.render = render;
    }
    this.stage = this.stage >= k ? 0 : this.stage + 1;
  }

  /** Le reflet de l'instant, entier. C'est toujours la même texture : elle suit le ciel sans qu'on y touche. */
  whole(renderer: THREE.WebGLRenderer, fine: boolean) {
    this.keep(renderer, () => {
      if (!this.skies.length) this.start(renderer, air.uPlain.value > 0.5 ? 0 : fine ? 2 : 1);
      this.reflect(renderer, true);
    });
    return this.mirror!.texture;
  }

  /** À chaque image dessinée, une fois `air` réglé : le temps passe, une bande de l'image suivante se grave, le reflet suit. */
  tend(renderer: THREE.WebGLRenderer, fine: boolean) {
    if (!this.skies.length) return;
    const gone = THREE.MathUtils.clamp(air.uTime.value - this.last, 0, 0.1);
    this.last = air.uTime.value;
    const size = air.uPlain.value > 0.5 ? 0 : fine ? 2 : 1;
    if (!size && !this.size) return;
    this.keep(renderer, () => {
      if (size !== this.size) this.start(renderer, size);
      if (!size) return;
      this.now += gone;
      const [, , next] = this.skies;
      if (!this.rows) this.heavy = air.uStorm.value;
      const due = Math.min(next.height, Math.ceil((next.height * (this.now - this.born)) / STEP));
      if (due > this.rows) {
        this.engrave(renderer, next, this.born + 2 * STEP, this.rows, due);
        this.rows = due;
      }
      if (this.now - this.born >= STEP) {
        this.skies.push(this.skies.shift()!);
        this.born += STEP;
        this.rows = 0;
      }
      this.show();
      // On passe d'une scène à l'autre, ou l'horloge a sauté : le reflet suit tout de suite. Sinon, un étage par image.
      const off = Math.abs(air.uStorm.value - this.storm);
      if (off > 0.2) this.reflect(renderer, true);
      else if (this.stage) this.reflect(renderer, false);
      else if (off > 0.012 || this.now - this.when > 1.5) this.stage = 1;
    });
  }
  /** Rend la carte graphique comme on l'a trouvée. */
  private keep(renderer: THREE.WebGLRenderer, work: () => void) {
    const { autoClear } = renderer, target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    renderer.autoClear = false;
    try {
      work();
    } finally {
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target, face, mip);
    }
  }
}
const heaven = new Heaven();

/** Ce que reflète l'acier : ce ciel, et le sable éclairé dessous. Une seule texture pour toutes les scènes, tenue à jour par `tendSky`. */
export const reflections = (renderer: THREE.WebGLRenderer, fine = true): THREE.Texture => heaven.whole(renderer, fine);
/** À appeler avant de dessiner une image. `fine` : la qualité haute. */
export const tendSky = (renderer: THREE.WebGLRenderer, fine = true) => heaven.tend(renderer, fine);
