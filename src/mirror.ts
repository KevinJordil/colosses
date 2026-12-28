import * as THREE from 'three';
import { AREAS, lieOf, newLie } from './areas';
import { air } from './materials';
import type { Grade } from './quality';
import type { Particles } from './particles';
import { heightAt } from './relief';

/**
 * L'eau du Miroir : quelques centimètres de saumure dans les creux du lac de sel, comme au salar après la pluie.
 * Le monde est dessiné une fois de plus, vu de sous l'eau, dans une petite image ; le sol la lit là où il est noyé (soil.ts).
 * Rien ici ne touche aux règles : le sable garde sa hauteur, sa vitesse et ses obstacles.
 */

/** Altitude de l'eau. Le fond du lac ondule de 50 cm : à peu près la moitié est sous l'eau, par plaques. */
const LEVEL = -8.73;
/** Au-delà, l'eau ne reflète plus que la carte du ciel. */
const REACH = 900;
/** Côté d'une case d'eau, en mètres, pour savoir ce qu'on en voit. */
const CELL = 14;
/** Regards lancés à chaque image vers l'eau du cadre : une dune la cache peut-être. */
const RAYS = 6;
/** Images sans apercevoir l'eau avant de s'arrêter. */
const DOUBT = 50;
const WAKES = 4;

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;

/** Ce que le sol lit. */
export const mirrorMaps = {
  uMirror: { value: blank as THREE.Texture },
  /** Du monde vers l'image renversée. */
  uMirrorAt: { value: new THREE.Matrix4() },
  /** Altitude de l'eau, présence du reflet, portée, hauteur de l'image en points. */
  uMirrorIs: { value: new THREE.Vector4(LEVEL, 0, REACH, 1) },
  /** Les remous autour des machines : place, rayon, force. */
  uWakes: { value: Array.from({ length: WAKES }, () => new THREE.Vector4(0, 0, 1, 0)) },
};

/** Les cases du lac où il y a de l'eau. */
function pools() {
  const { x, z, r } = AREAS.find((a) => a.id === 'sel')!;
  const lie = newLie();
  const found: number[] = [];
  for (let v = z - r * 1.1; v < z + r * 1.1; v += CELL) for (let u = x - r * 1.1; u < x + r * 1.1; u += CELL) {
    if (heightAt(u, v) < LEVEL + 0.06 && lieOf(u, v, lie).salt > 0.75) found.push(u, v);
  }
  return Float32Array.from(found);
}

const lie = newLie();
/** Y a-t-il de l'eau ici ? Pour les éclaboussures seulement : les règles n'en savent rien. */
export const wetAt = (x: number, z: number) => Math.hypot(x - AREAS[0].x, z - AREAS[0].z) < AREAS[0].r * 1.1 && heightAt(x, z) < LEVEL - 0.03 && lieOf(x, z, lie).salt > 0.85;

const drop = new THREE.Vector3();
/** Un pas ou une roue dans l'eau : une gerbe courte et pâle qui retombe, à la place de la poussière. */
export function splash(particles: Particles, foot: THREE.Vector3, yaw: number, speed: number, width: number, amount: number) {
  const go = Math.min(1, Math.abs(speed) / 9);
  for (let i = Math.random(); i < amount * (0.15 + 0.85 * go); i++) {
    const [side, high] = [Math.random() < 0.5 ? -1 : 1, Math.random() ** 2];
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    const v = width * (0.5 + Math.random()) * (0.4 + go) * side;
    const back = -speed * 0.12;
    drop.set(foot.x + dz * side * width * 0.5, LEVEL + 0.1, foot.z - dx * side * width * 0.5);
    particles.emit(drop, [dz * v + dx * back, (1.2 + 3.4 * high) * (0.35 + go) * Math.sqrt(width), -dx * v + dz * back], { color: '#cdc8ba', size: width * (0.05 + 0.07 * Math.random()), grow: width * (0.35 + 0.4 * Math.random()), opacity: 0.2 + 0.22 * Math.random(), gravity: 11, life: 0.45 + 0.4 * Math.random() });
  }
}

/** Ce qui bouge dans l'eau. */
interface Wader {
  at: THREE.Vector3;
  reach: number;
}

class Mirror {
  /** L'œil sous l'eau, son cadre serré sur ce qu'on voit d'elle. */
  readonly camera = new THREE.PerspectiveCamera();
  /** Pour comparer, au studio. */
  enabled = true;
  private target: THREE.WebGLRenderTarget | null = null;
  /** Sous tant de points dans l'image renversée, une forme ne se dessine pas : l'eau la brouillerait. */
  coarse = 3;
  /** Et même tout près, rien de plus petit que ça, en mètres. */
  floor = 0.35;
  private share = 0.5;
  private every = 1;
  private turn = 0;
  private wet: Float32Array | null = null;
  private lost = 0;
  private next = 0;
  /** La dernière case aperçue : on la regarde d'abord. */
  private sure = 0;
  private rect = new THREE.Vector4();
  private size = new THREE.Vector2();
  private view = new THREE.Matrix4();
  private plane = new THREE.Vector4();
  private q = new THREE.Vector4();
  private ink = new THREE.Color();
  private paths = new Map<object, { x: number; z: number; stir: number }>();
  private then = 0;
  private due = false;

  /** Haute : demi-définition. Moyenne : moins, une image sur deux. En dessous : rien. */
  tune(grade: Grade) {
    this.share = grade.plain ? 0 : grade.shadow === 4096 ? 0.5 : 0.36;
    this.every = grade.shadow === 4096 ? 1 : 2;
    if (!this.share) this.free();
  }
  private free() {
    this.target?.dispose();
    this.target = null;
    mirrorMaps.uMirror.value = blank;
    mirrorMaps.uMirrorIs.value.y = 0;
  }

  /** Voit-on de l'eau, et où dans l'image ? Remplit `rect` : gauche, bas, droite, haut, de -1 à 1. */
  private sees(camera: THREE.PerspectiveCamera) {
    const { x: ex, y: ey, z: ez } = camera.position;
    const { x: lx, z: lz, r } = AREAS[0];
    if (ey <= LEVEL + 0.2 || Math.hypot(ex - lx, ez - lz) - r > REACH) return false;
    const wet = (this.wet ??= pools());
    const m = this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const [sx, sy] = [Math.abs(camera.projectionMatrix.elements[0]), Math.abs(camera.projectionMatrix.elements[5])];
    let [x0, y0, x1, y1] = [1, 1, -1, -1];
    const n = wet.length / 2;
    for (let i = 0; i < n; i++) {
      const [x, z] = [wet[i * 2], wet[i * 2 + 1]];
      const w = m[3] * x + m[7] * LEVEL + m[11] * z + m[15];
      if (w > REACH || w < -CELL) continue;
      // Tout près : elle peut remplir le bas de l'image.
      if (w < CELL) {
        if (Math.hypot(x - ex, z - ez) < CELL * 1.5 + (ey - LEVEL)) [x0, y0, x1] = [-1, -1, 1];
        continue;
      }
      const cx = (m[0] * x + m[4] * LEVEL + m[8] * z + m[12]) / w, cy = (m[1] * x + m[5] * LEVEL + m[9] * z + m[13]) / w;
      const [rx, ry] = [(CELL * sx) / w, (CELL * sy) / w];
      if (cx + rx < -1 || cx - rx > 1 || cy + ry < -1 || cy - ry > 1) continue;
      x0 = Math.min(x0, cx - rx);
      x1 = Math.max(x1, cx + rx);
      y0 = Math.min(y0, cy - ry);
      y1 = Math.max(y1, cy + ry);
    }
    if (x1 <= x0 || y1 <= y0) {
      this.lost = 0;
      return false;
    }
    // De la marge : les rides lisent un peu à côté, et le flou aussi.
    this.rect.set(Math.max(-1, x0 - 0.06), Math.max(-1, y0 - 0.1), Math.min(1, x1 + 0.06), Math.min(1, y1 + 0.12));
    // Une dune la cache peut-être : quelques regards par image, au hasard des cases.
    this.lost++;
    for (let k = 0, tries = 0; k < RAYS && tries < 40; tries++) {
      const i = tries ? (this.next = (this.next + 197) % n) : this.sure;
      const [x, z] = [wet[i * 2], wet[i * 2 + 1]];
      const w = m[3] * x + m[7] * LEVEL + m[11] * z + m[15];
      if (w < 1 || Math.abs(m[0] * x + m[4] * LEVEL + m[8] * z + m[12]) > w || Math.abs(m[1] * x + m[5] * LEVEL + m[9] * z + m[13]) > w) continue;
      k++;
      let clear = true;
      for (let step = 1; step < 28 && clear; step++) {
        const t = step / 28;
        clear = heightAt(x + (ex - x) * t, z + (ez - z) * t) < LEVEL + 0.4 + (ey - LEVEL) * t;
      }
      if (!clear) continue;
      [this.lost, this.sure] = [0, i];
      break;
    }
    return this.lost < DOUBT;
  }

  /** Qui roule dans l'eau la trouble, et elle se calme en deux secondes. */
  private stir(waders: Iterable<Wader & { root: object }>) {
    const gone = Math.min(0.1, Math.max(0, air.uTime.value - this.then));
    this.then = air.uTime.value;
    const { value: wakes } = mirrorMaps.uWakes;
    let n = 0;
    for (const { root, at, reach } of waders) {
      let path = this.paths.get(root);
      if (!path) this.paths.set(root, (path = { x: at.x, z: at.z, stir: 0 }));
      if (gone) {
        const pace = Math.hypot(at.x - path.x, at.z - path.z) / gone;
        path.stir += (Math.min(1, pace / 9) - path.stir) * (1 - Math.exp(-gone * (pace > 9 * path.stir ? 5 : 0.7)));
        [path.x, path.z] = [at.x, at.z];
      }
      if (n < WAKES && path.stir > 0.02) wakes[n++].set(at.x, at.z, Math.max(3, (reach - 12) * 0.3), path.stir);
    }
    while (n < WAKES) wakes[n++].w = 0;
    if (this.paths.size > 24) this.paths.clear();
  }

  /** Une fois la caméra en place : l'œil renversé si l'eau se voit et qu'il faut la refaire, sinon rien. */
  aim(camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, waders: Iterable<Wader & { root: object }>): THREE.PerspectiveCamera | undefined {
    const { uMirrorIs: { value: is }, uMirrorAt } = mirrorMaps;
    this.due = false;
    camera.updateMatrixWorld();
    if (!this.share || !this.enabled || !this.sees(camera)) {
      is.y = 0;
      return;
    }
    this.stir(waders);
    if (this.turn++ % this.every && is.y) return;
    this.due = true;
    is.y = 1;
    const { camera: glass, rect } = this;
    // Le même regard, retourné par l'eau. On retourne aussi gauche et droite : les faces gardent leur endroit.
    const e = glass.matrixWorld.copy(camera.matrixWorld).elements;
    e[0] = -e[0]; e[2] = -e[2];
    e[5] = -e[5]; e[9] = -e[9];
    e[13] = 2 * LEVEL - e[13];
    glass.matrixAutoUpdate = glass.matrixWorldAutoUpdate = false;
    glass.matrix.copy(glass.matrixWorld);
    glass.matrixWorldInverse.copy(glass.matrixWorld).invert();
    glass.position.set(e[12], e[13], e[14]);
    glass.quaternion.setFromRotationMatrix(glass.matrixWorld);
    glass.layers.mask = camera.layers.mask;
    [glass.fov, glass.aspect, glass.near, glass.far] = [camera.fov, camera.aspect, camera.near, camera.far];
    const p = glass.projectionMatrix.copy(camera.projectionMatrix).elements;
    p[8] = -p[8];
    uMirrorAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(glass.projectionMatrix).multiply(glass.matrixWorldInverse);

    // Le cadre se serre sur l'eau, calé sur des points entiers : le reste ne se dessine pas.
    renderer.getDrawingBufferSize(this.size).multiplyScalar(this.share).floor();
    const [w, h] = [Math.max(1, this.size.x), Math.max(1, this.size.y)];
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    is.w = h;
    const [a, c] = [Math.floor((0.5 - rect.z * 0.5) * w), Math.ceil((0.5 - rect.x * 0.5) * w)];
    const [b, d] = [Math.floor((0.5 + rect.y * 0.5) * h), Math.ceil((0.5 + rect.w * 0.5) * h)];
    this.target.viewport.set(a, b, c - a, d - b);
    this.target.scissor.copy(this.target.viewport);
    this.target.scissorTest = true;
    const [kx, ky] = [w / (c - a), h / (d - b)];
    const [ox, oy] = [(w - a - c) / (c - a), (h - b - d) / (d - b)];
    p[0] *= kx;
    p[8] = p[8] * kx - ox;
    p[5] *= ky;
    p[9] = p[9] * ky - oy;

    // Rien de ce qui est sous l'eau : le plan proche se couche sur elle (Lengyel, « Oblique View Frustum »).
    const { plane, q } = this;
    const v = glass.matrixWorldInverse.elements;
    // Un peu plus bas que l'eau : le pied des choses touche son reflet.
    plane.set(v[4], v[5], v[6], 0.3 - LEVEL - v[4] * v[12] - v[5] * v[13] - v[6] * v[14]);
    q.set((Math.sign(plane.x) + p[8]) / p[0], (Math.sign(plane.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    plane.multiplyScalar(2 / plane.dot(q));
    p[2] = plane.x;
    p[6] = plane.y;
    p[10] = plane.z + 1;
    p[14] = plane.w;
    glass.projectionMatrixInverse.copy(glass.projectionMatrix).invert();
    return glass;
  }

  /** Juste avant l'image du monde, quand tout est à sa place. `detail` : ce que le métier trouve trop petit. */
  paint(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: THREE.Object3D, detail: { pixel: number; floor: number }) {
    if (!this.due || !this.target) return;
    const { camera, target } = this;
    const { uMirror, uMirrorIs } = mirrorMaps;
    const [{ autoClear }, before, alpha, { pixel }, plain] = [renderer, renderer.getRenderTarget(), renderer.getClearAlpha(), detail, air.uPlain.value];
    renderer.getClearColor(this.ink);
    // On ne lit pas l'image qu'on est en train de peindre.
    uMirror.value = blank;
    uMirrorIs.value.y = 0;
    const { x, y, z } = sky.position;
    sky.position.copy(camera.position);
    sky.updateMatrixWorld(true);
    // Des matières et des ombres simples : l'eau brouille tout. Le soleil est borné aussi (sky.ts), sinon le flou l'étalerait en tache.
    air.uPlain.value = 1;
    detail.pixel = (pixel / this.share) * this.coarse;
    detail.floor = this.floor;
    try {
      renderer.autoClear = true;
      renderer.setClearColor(air.uHaze.value, 1);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    } finally {
      detail.pixel = pixel;
      detail.floor = 0;
      air.uPlain.value = plain;
      sky.position.set(x, y, z);
      sky.updateMatrixWorld(true);
      renderer.setRenderTarget(before);
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.ink, alpha);
      uMirror.value = target.texture;
      uMirrorIs.value.y = 1;
    }
  }
}

export const mirror = new Mirror();

// --- Ce que le sol en fait : trois morceaux glissés dans soil.ts

export const BRINE_HEAD = /* glsl */ `
      uniform sampler2D uMirror; uniform mat4 uMirrorAt; uniform vec4 uMirrorIs; uniform vec4 uWakes[${WAKES}];
      float film = 0.0, damp = 0.0, stirred = 0.0, gust = 0.0;
      vec2 swash = vec2(0.0);`;

/** À la fin de la couleur : où est l'eau, ce qu'elle mouille, et ses rides. */
export const BRINE = /* glsl */ `
      if (salt > 0.6 && vLp.y < uMirrorIs.x + 0.35) {
        float lake = smoothstep(0.75, 0.97, salt) * (1.0 - tar);
        // L'eau remplit ce qui est bas : le fond du lac, les ornières ; les arêtes du sel et les bourrelets dépassent.
        float low = uMirrorIs.x - vLp.y - stoneH * 0.75 + (broad.r - 0.5) * 0.2 + (fine.r - 0.5) * 0.07 + rut.r * 0.03 - rut.g * 0.07;
        damp = smoothstep(-0.14, 0.0, low) * lake;
        film = smoothstep(0.0, 0.034 + away * 0.0002, low) * lake;
        float deep = smoothstep(0.0, 0.22, low);
        // Du sel mouillé est plus sombre et plus gris ; sous l'eau, le fond tire sur l'ardoise.
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.57, 0.54), damp);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.21, 0.205, 0.185), vec3(0.062, 0.082, 0.086), deep), film * (0.55 + 0.35 * deep));
        rough = mix(rough, 0.5, damp * 0.8);
        if (film > 0.003) {
          // Des risées : ici l'eau est lisse, là le vent la fronce.
          gust = smoothstep(0.44, 0.62, AT(uDetail, 0.0052, -wind * uTime * 0.011).r * 0.6 + broad.g * 0.4) * 0.85 + 0.15;
          gust = max(gust, uStorm);
          mat2 along = mat2(wind.x, -wind.y, wind.y, wind.x);
          vec2 bx = along * stepX.xz, bz = along * stepY.xz;
          vec4 w0 = textureGrad(uRipples, blow * vec2(0.33, 0.21) - vec2(uTime * 0.21, 0.0), bx * vec2(0.33, 0.21), bz * vec2(0.33, 0.21));
          vec4 w1 = textureGrad(uRipples, blow.yx * vec2(0.11, 0.14) + vec2(uTime * 0.03, -uTime * 0.06), bx.yx * vec2(0.11, 0.14), bz.yx * vec2(0.11, 0.14));
          vec2 lap = ((w0.rg - 0.5) * 0.05 + (w1.gr - 0.5) * 0.035) * gust * (1.0 + 2.0 * uStorm);
          swash = wind * lap.x + vec2(-wind.y, wind.x) * lap.y;
          // Les remous d'une machine qui passe : des ronds qui s'écartent d'elle.
          for (int i = 0; i < ${WAKES}; i++) {
            vec4 k = uWakes[i];
            vec2 from = xz - k.xy;
            float r = length(from) + 0.01;
            float far1 = max(r - k.z, 0.0);
            float force = k.w * exp(-far1 * 0.075) * (1.0 - smoothstep(60.0, 160.0, away));
            if (force < 0.01) continue;
            swash += from / r * (sin(r * 2.3 - uTime * 7.0) * 0.6 + sin(r * 1.1 - uTime * 4.4 + broad.r * 9.0) * 0.4) * force * 0.075;
            stirred = max(stirred, force * smoothstep(k.z * 0.5 + 9.0, 0.0, far1));
          }
          // Une ornière fraîche remue encore la vase.
          stirred = max(stirred, clamp(rut.r * 0.6 + rut.b * 0.4, 0.0, 1.0) * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.3, 0.24), stirred * film * 0.4);
          tilt *= 1.0 - film;
          cut = mix(cut, swash, film);
          relief = normalize(mix(relief, vec3(0.0, 1.0, 0.0), film));
          stoneH *= 1.0 - film;
          rough = mix(rough, 0.07 + 0.1 * gust + 0.12 * stirred + 0.1 * smoothstep(40.0, 400.0, away), film);
        }
      }`;

/** Après les lumières : la carte du ciel laisse la place au vrai reflet. */
export const BRINE_LIGHT = /* glsl */ `
      float mirrored = film * uMirrorIs.y * (1.0 - smoothstep(uMirrorIs.z * 0.75, uMirrorIs.z, away));
      reflectedLight.indirectSpecular *= 1.0 - mirrored;
      // Le contre-jour est une lampe de studio : sur l'eau, elle ferait un second soleil. Le vrai revient à la fin.
      reflectedLight.directSpecular *= 1.0 - max(film, damp * 0.85);`;

/** Tout à la fin, la brume déjà posée : l'image renversée a la sienne, celle du chemin entier. */
export const BRINE_END = /* glsl */ `
      if (mirrored > 0.003) {
        vec3 look = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
        float facing = max(-look.y, 0.0);
        // Au loin, les rides sont plus fines qu'un point : elles étirent le reflet de haut en bas.
        float spread = (0.0025 + 0.014 * gust + 0.02 * stirred) * (0.6 + smoothstep(10.0, 250.0, away));
        vec2 ahead = normalize(look.xz + 1e-5);
        float lod = log2(1.0 + uMirrorIs.w * spread * 0.55);
        vec3 seen = vec3(0.0);
        for (int i = 0; i < 5; i++) {
          float k = float(i) - 2.0;
          vec3 n = normalize(vec3(-swash.x, 1.0, -swash.y) + vec3(ahead.x, 0.0, ahead.y) * k * spread * 0.7);
          vec3 r = reflect(look, n);
          r.y = max(r.y, 0.003);
          // Le reflet d'un point proche bouge moins que celui du ciel : on suppose une trentaine de mètres.
          vec4 at = uMirrorAt * vec4(vec3(vLp.x, uMirrorIs.x, vLp.z) + r * 30.0, 1.0);
          seen += min(textureLod(uMirror, at.xy / at.w, lod).rgb, vec3(26.0)) * (k == 0.0 ? 0.3 : abs(k) == 1.0 ? 0.22 : 0.13);
        }
        // Rasant, c'est un miroir ; à pic, on voit le fond.
        float fresnel = 0.05 + 0.95 * pow(1.0 - facing, 4.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, seen, mirrored * fresnel * (1.0 - 0.55 * stirred) * (1.0 - 0.8 * veil));
      } else if (film > 0.003) {
        // Sans image renversée, le soleil au moins se voit dans l'eau.
        vec3 look = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);
        float hit = max(dot(reflect(look, normalize(vec3(-swash.x, 1.0, -swash.y))), uSun), 0.0);
        gl_FragColor.rgb += vec3(1.0, 0.72, 0.44) * (pow(hit, 900.0) * 3.0 + pow(hit, 60.0) * 0.25) * film * (1.0 - uStorm) * (1.0 - veil);
      }`;
