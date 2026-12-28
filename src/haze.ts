import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { OVERLAY } from './materials';
import type { Grade } from './quality';

/**
 * La passe des fumées. Elles se dessinent à part, une fois le monde fini : elles lisent alors sa profondeur, et se fondent dans une tôle
 * ou dans le sable au lieu d'y être coupées net. L'ombre fine (shade.ts) ne les salit plus. En basse qualité, rien de tout ça :
 * elles restent dans l'image du monde, comme avant.
 */

/** `on` : la passe tourne. `full` : tout le luxe, réservé à la meilleure qualité. */
export const soft = { on: false, full: false };

/** Les calques d'ici : ce qui se fond, ce qui fait trembler l'image, et les traits fins, posés par-dessus. */
export type Veil = 'puffs' | 'tremor' | 'crisp';
const LAYER: Record<Veil, number> = { puffs: 2, tremor: 3, crisp: 4 };
const flock: { mesh: THREE.Mesh; veil: Veil; turn?: (on: boolean) => void }[] = [];
const apply = ({ mesh, veil, turn }: (typeof flock)[number]) => {
  if (soft.on) mesh.layers.set(LAYER[veil]);
  // Sans la passe, l'air ne tremble pas.
  else if (veil === 'tremor') mesh.layers.mask = 0;
  else mesh.layers.set(OVERLAY);
  turn?.(soft.on);
};
/** Confie un dessin à la passe des fumées. `turn` : prévenu quand elle s'allume ou s'éteint. */
export function entrust(mesh: THREE.Mesh, veil: Veil = 'puffs', turn?: (on: boolean) => void) {
  const one = { mesh, veil, turn };
  flock.push(one);
  apply(one);
}

/** Ce que les bouffées lisent du monde : sa profondeur, et l'ombre du soleil. */
export const world = {
  tBehind: { value: null as THREE.Texture | null },
  /** L'image du monde, avant les fumées : la lueur d'un feu y lit la couleur de ce qu'elle éclaire. */
  tScene: { value: null as THREE.Texture | null },
  /** Plus près et plus loin que voit l'œil. */
  uLens: { value: new THREE.Vector2(0.4, 3200) },
  uShadow: { value: null as THREE.Texture | null },
  uShadowOn: { value: 0 },
  uShadowMat: { value: new THREE.Matrix4() },
  /** Vers le soleil de cette scène : celui de l'abordage n'est pas celui du désert. */
  uRay: { value: new THREE.Vector3(0, 1, 0) },
};
export const BEHIND = /* glsl */ `
  uniform highp sampler2D tBehind; uniform vec2 uLens;
  float behind() { return uLens.x * uLens.y / (uLens.y - texelFetch(tBehind, ivec2(gl_FragCoord.xy), 0).r * (uLens.y - uLens.x)); }`;
/** Un point du monde est-il au soleil ? Se lit au sommet : quatre lectures par bouffée, pas une par pixel. */
export const SUNLIT = /* glsl */ `
  uniform highp sampler2DShadow uShadow; uniform mat4 uShadowMat; uniform float uShadowOn;
  float sunlit(vec3 p) {
    vec4 c = uShadowMat * vec4(p, 1.0);
    vec3 off = abs(c.xyz / c.w - 0.5);
    if (uShadowOn < 0.5 || max(off.x, max(off.y, off.z)) > 0.5) return 1.0;
    return texture(uShadow, vec3(c.xy / c.w, c.z / c.w - 0.0008));
  }`;

/** La lumière du moment, lue dans la scène : la fumée est éclairée par le même soleil que le reste. */
export const light = { uGlare: { value: new THREE.Color(1.2, 0.62, 0.3) }, uAbove: { value: new THREE.Color(0.3, 0.25, 0.2) }, uBelow: { value: new THREE.Color(0.16, 0.1, 0.06) } };
const SKYWARD = new THREE.Color(0.22, 0.26, 0.31);
const SANDWARD = new THREE.Color(0.3, 0.21, 0.13);
export function gauge(scene: THREE.Object3D) {
  for (const o of scene.children) {
    if (o instanceof THREE.DirectionalLight && o.castShadow) {
      light.uGlare.value.copy(o.color).multiplyScalar(o.intensity / Math.PI);
      world.uRay.value.setFromMatrixPosition(o.matrixWorld).sub(SPOT.setFromMatrixPosition(o.target.matrixWorld)).normalize();
      world.uShadow.value = o.shadow.map?.depthTexture ?? null;
      world.uShadowOn.value = world.uShadow.value ? 1 : 0;
      world.uShadowMat.value.copy(o.shadow.matrix);
    } else if (o instanceof THREE.HemisphereLight) {
      // Le ciel et le sable éclairé comptent plus que cette lampe-là : ils sont dans les reflets, qu'on ne lit pas ici.
      light.uAbove.value.copy(o.color).multiplyScalar(o.intensity / Math.PI).add(SKYWARD);
      light.uBelow.value.copy(o.groundColor).multiplyScalar(o.intensity / Math.PI).add(SANDWARD);
    }
  }
}
const SPOT = new THREE.Vector3();

/** Un trait fin, posé après les fumées : il n'a plus la profondeur du monde pour se cacher, il la lit. */
export function tucked<M extends THREE.Material>(material: M): M {
  const on = { value: 0 };
  material.userData.tuck = on;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tBehind: world.tBehind, uTuck: on });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2D tBehind; uniform float uTuck;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uTuck > 0.5 && gl_FragCoord.z > texelFetch(tBehind, ivec2(gl_FragCoord.xy), 0).r) discard;');
  };
  material.customProgramCacheKey = () => 'tucked';
  return material;
}
export const tuck = (material: THREE.Material) => (on: boolean) => {
  material.userData.tuck.value = on ? 1 : 0;
  material.depthTest = !on;
};

/** Pose les bouffées sur l'image, et la fait trembler là où l'air est brûlant. */
const LAY = /* glsl */ `
  uniform sampler2D tDiffuse; uniform sampler2D tPuffs; uniform sampler2D tTremor; uniform bool uTremor; varying vec2 vUv;
  void main() {
    vec2 uv = vUv;
    if (uTremor) uv += texture2D(tTremor, vUv).xy;
    vec4 back = texture2D(tDiffuse, uv);
    vec4 puff = texture2D(tPuffs, uv);
    vec3 c = back.rgb * (1.0 - puff.a) + puff.rgb;
    // La même borne que shade.ts : dix flammes l'une sur l'autre ne font pas une boule de lumière.
    c *= min(1.0, 9.0 / max(max(c.r, c.g), max(c.b, 1e-4)));
    gl_FragColor = vec4(c, back.a);
  }`;

export class Haze extends Pass {
  /** Là où le monde vient d'être dessiné : sa profondeur est dedans. Donné par la passe du monde. */
  world: THREE.WebGLRenderTarget | null = null;
  private puffs = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private tremor = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private uniforms = { tDiffuse: { value: null as THREE.Texture | null }, tPuffs: { value: this.puffs.texture }, tTremor: { value: this.tremor.texture }, uTremor: { value: false } };
  private quad = new FullScreenQuad(new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: LAY, uniforms: this.uniforms, depthTest: false, depthWrite: false,
  }));
  /** Une scène d'emprunt : les dessins restent dans la leur. */
  private room = new THREE.Scene();
  private ink = new THREE.Color();
  private seen: boolean[] = [];
  private woken: THREE.Mesh[] = [];

  constructor(public scene: THREE.Scene, public camera: THREE.PerspectiveCamera) {
    super();
    this.enabled = false;
    this.room.matrixWorldAutoUpdate = false;
  }

  tune(grade: Grade) {
    this.turn(!grade.plain, grade.shadow === 4096);
  }
  turn(on: boolean, full = on) {
    soft.full = on && full;
    if (on === soft.on) return;
    this.enabled = soft.on = on;
    flock.forEach(apply);
    if (!on) for (const t of [this.puffs, this.tremor]) t.dispose();
  }

  override setSize(width: number, height: number) {
    this.puffs.setSize(width, height);
    this.tremor.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2));
  }

  /**
   * Le temps d'un autre dessin de la même scène, le reflet dans l'eau (mirror.ts) : les bouffées y reprennent leur forme simple.
   * La profondeur de l'écran n'a pas de sens vue de sous l'eau, et elles sont de toute façon brouillées.
   */
  aside(draw: () => void) {
    if (!soft.on) return draw();
    const { seen } = this;
    seen.length = 0;
    for (const { mesh, veil, turn } of flock) {
      seen.push(mesh.visible);
      if (veil === 'tremor') continue;
      mesh.visible = true;
      mesh.layers.set(OVERLAY);
      turn?.(false);
    }
    try {
      draw();
    } finally {
      flock.forEach((one, i) => {
        apply(one);
        one.mesh.visible = seen[i];
      });
    }
  }

  /** Ce qui, de ce calque, est à dessiner dans cette scène. */
  private gather(veil: Veil) {
    const { children } = this.room;
    children.length = 0;
    for (const { mesh, veil: v } of flock) {
      if (v !== veil || !((mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).count : (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount)) continue;
      let root: THREE.Object3D = mesh;
      while (root.parent) root = root.parent;
      if (root !== this.scene) continue;
      children.push(mesh);
      // Le monde ne les voit pas : il les a mises de côté avec ce qui dort (still.ts).
      if (!mesh.visible) this.woken.push(mesh);
      mesh.visible = true;
    }
    this.camera.layers.set(LAYER[veil]);
    return children.length;
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const { camera, room, uniforms, ink } = this;
    const { mask } = camera.layers;
    const { autoClear } = renderer;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(ink);
    gauge(this.scene);
    world.tBehind.value = this.world!.depthTexture;
    world.tScene.value = readBuffer.texture;
    world.uLens.value.set(camera.near, camera.far);
    renderer.autoClear = false;
    renderer.setClearColor(0, 0);
    const paint = (veil: Veil, target: THREE.WebGLRenderTarget) => {
      const any = this.gather(veil);
      if (any) {
        renderer.setRenderTarget(target);
        renderer.clear(true, false, false);
        renderer.render(room, camera);
      }
      return !!any;
    };
    const smoky = paint('puffs', this.puffs);
    uniforms.uTremor.value = paint('tremor', this.tremor);
    const crisp = this.gather('crisp');
    this.needsSwap = smoky || uniforms.uTremor.value || !!crisp;
    if (this.needsSwap) {
      if (!smoky) {
        renderer.setRenderTarget(this.puffs);
        renderer.clear(true, false, false);
      }
      uniforms.tDiffuse.value = readBuffer.texture;
      // Cette cible n'a pas de profondeur à garder : la recopier coûterait autant que l'image.
      const { resolveDepthBuffer } = writeBuffer;
      writeBuffer.resolveDepthBuffer = false;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      this.quad.render(renderer);
      if (crisp) renderer.render(room, camera);
      writeBuffer.resolveDepthBuffer = resolveDepthBuffer;
    }
    room.children.length = 0;
    for (const mesh of this.woken) mesh.visible = false;
    this.woken.length = 0;
    // Le monde va y être redessiné : on ne garde pas la main dessus.
    world.tBehind.value = world.tScene.value = null;
    camera.layers.mask = mask;
    renderer.autoClear = autoClear;
    renderer.setClearColor(ink, alpha);
  }

  override dispose() {
    this.puffs.dispose();
    this.tremor.dispose();
    this.quad.material.dispose();
    this.quad.dispose();
  }
}
