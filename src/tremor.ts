import * as THREE from 'three';
import { air } from './materials';
import { soft, entrust, world } from './haze';

/** L'air brûlant au-dessus d'une cheminée ou d'une explosion : on ne le voit pas, il fait trembler ce qu'il y a derrière. */
const MOST = 40;
interface Breath { p: THREE.Vector3; rise: number; size: number; grow: number; force: number; age: number; life: number; seed: number }

export class Tremor {
  readonly mesh: THREE.Mesh;
  private list: Breath[] = Array.from({ length: MOST }, () => ({ p: new THREE.Vector3(), rise: 0, size: 1, grow: 0, force: 0, age: 1, life: 0, seed: 0 }));
  private next = 0;
  private at = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private how = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(THREE.DynamicDrawUsage);
  private geo = new THREE.InstancedBufferGeometry();

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('aAt', this.at);
    this.geo.setAttribute('aHow', this.how);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      uniforms: { uDetail: air.uDetail, uTime: air.uTime, tBehind: world.tBehind, uLens: world.uLens },
      vertexShader: /* glsl */ `
        attribute vec4 aAt; attribute vec2 aHow; varying vec2 vQ; varying vec3 vHow; varying float vFar;
        void main() {
          vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0);
          vQ = position.xy;
          mv.xy += position.xy * aAt.w * vec2(0.8, 1.25);
          vFar = -mv.z;
          // Un tremblement se compte en part de l'image : de loin, il est plus fin ; collé à l'œil, il s'éteint.
          vHow = vec3(aHow.x * projectionMatrix[1][1] * min(aAt.w, 3.0) / max(vFar, 1.0) * smoothstep(1.0, 3.0, vFar / aAt.w), aHow.y, aAt.w);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDetail; uniform float uTime; varying vec2 vQ; varying vec3 vHow; varying float vFar;
        uniform highp sampler2D tBehind; uniform vec2 uLens;
        void main() {
          float r = dot(vQ, vQ);
          if (r > 1.0) discard;
          // La cible est quatre fois plus petite que l'image.
          float deep = uLens.x * uLens.y / (uLens.y - texelFetch(tBehind, ivec2(gl_FragCoord.xy * 4.0), 0).r * (uLens.y - uLens.x));
          vec2 n = texture2D(uDetail, vQ * vec2(0.09, 0.05) * vHow.z + vec2(vHow.y * 7.0, vHow.y * 3.0 - uTime * 0.21)).rg - 0.5;
          vec2 m = texture2D(uDetail, vQ * vec2(0.21, 0.12) * vHow.z + vec2(vHow.y * 3.0, vHow.y * 9.0 - uTime * 0.37)).gr - 0.5;
          gl_FragColor = vec4((n + 0.6 * m) * vHow.x * (1.0 - r) * (1.0 - r) * step(vFar, deep), 0.0, 0.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    entrust(this.mesh, 'tremor');
  }

  breathe(at: THREE.Vector3, size: number, grow: number, rise: number, force: number, life: number) {
    if (!soft.full) return;
    const b = this.list[(this.next = (this.next + 1) % MOST)];
    b.p.copy(at);
    Object.assign(b, { size, grow, rise, force, life, age: 0, seed: Math.random() });
  }

  update(dt: number) {
    let n = 0;
    for (const b of this.list) {
      b.age += dt;
      if (b.age >= b.life) continue;
      const t = b.age / b.life;
      b.p.y += b.rise * dt;
      this.at.setXYZW(n, b.p.x, b.p.y, b.p.z, b.size + b.grow * Math.sqrt(t));
      this.how.setXY(n++, b.force * Math.min(1, t * 6) * (1 - t) ** 1.4, b.seed);
    }
    if (n) this.at.needsUpdate = this.how.needsUpdate = true;
    this.geo.instanceCount = n;
  }
}
