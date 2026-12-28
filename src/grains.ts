import * as THREE from 'three';
import { air, DUST, WIND } from './materials';
import type { Particles } from './particles';
import { heightAt } from './relief';
import { light, soft, entrust, SUNLIT, world } from './haze';

/** Ce que l'air du désert porte tout seul : les rideaux de sable que le vent arrache aux crêtes, et la poussière qui brille à contre-jour. */
const MOTES = 420;
/** Côté de la boîte de poussière, qui suit l'œil sans que les grains bougent avec lui. */
const BOX = 22;
const TRIES = 8;

export class Grains {
  readonly mesh: THREE.Mesh;
  private p = new THREE.Vector3();
  private way = new THREE.Vector3();
  private due = 0;
  private geo = new THREE.InstancedBufferGeometry();

  constructor(private particles: Particles) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const at = Float32Array.from({ length: MOTES * 4 }, () => Math.random());
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...air, ...light, ...world },
      vertexShader: /* glsl */ `
        ${DUST} ${SUNLIT}
        uniform vec3 uRay; uniform vec3 uGlare; attribute vec4 aAt; varying vec2 vQ; varying vec3 vInk; varying float vFar;
        void main() {
          vec3 run = vec3(${WIND.x.toFixed(3)}, 0.0, ${WIND.y.toFixed(3)}) * uTime * (0.9 + aAt.w + 5.0 * uStorm);
          vec3 sway = 0.35 * sin(uTime * (0.4 + aAt.wxy) + aAt.xyz * 40.0);
          vec3 at = mod(aAt.xyz * ${BOX}.0 + run + sway - cameraPosition, ${BOX}.0) - ${BOX / 2}.0;
          float far = length(at);
          at += cameraPosition;
          vec4 mv = viewMatrix * vec4(at, 1.0);
          // Un grain est plus petit qu'un pixel : on garde la taille, et c'est sa lumière qui baisse.
          float real = 0.0022 + 0.004 * aAt.w * aAt.w, size = max(real, -mv.z * 0.0007);
          // La poussière renvoie la lumière presque toute vers l'avant : on ne la voit que face au soleil.
          float mu = max(dot(normalize(at - cameraPosition), uRay), 0.0);
          float shine = 0.05 + 0.5 * pow(mu, 4.0) + 2.4 * pow(mu, 22.0);
          float twinkle = 0.45 + 0.55 * sin(uTime * (1.5 + 3.0 * aAt.y) + aAt.x * 50.0);
          vInk = uGlare * shine * twinkle * sunlit(at) * min(1.0, real * real / (size * size) * 1.6) * smoothstep(0.5, 1.6, far) * smoothstep(${BOX / 2}.0, 7.0, far) * (1.0 - 0.6 * uStorm);
          if (max(vInk.r, vInk.g) < 0.02) mv.z = 1.0;
          vQ = position.xy;
          mv.xy += position.xy * size;
          vFar = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform highp sampler2D tBehind; uniform vec2 uLens; varying vec2 vQ; varying vec3 vInk; varying float vFar;
        void main() {
          if (uLens.x * uLens.y / (uLens.y - texelFetch(tBehind, ivec2(gl_FragCoord.xy), 0).r * (uLens.y - uLens.x)) < vFar) discard;
          gl_FragColor = vec4(vInk * exp(-2.5 * dot(vQ, vQ)), 0.0);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    entrust(this.mesh, 'puffs', (on) => void (this.mesh.visible = on));
  }

  update(dt: number, camera: THREE.Camera, storm: number) {
    this.geo.instanceCount = soft.full ? MOTES : 0;
    if (!soft.on) return;
    const { p, way } = this;
    camera.getWorldDirection(way);
    // Une crête : ça monte au vent, ça tombe derrière. On cherche au hasard devant l'œil, quelques points à la fois.
    this.due += dt * (soft.full ? 380 : 190);
    for (let n = 0; this.due > 1 && n < TRIES; n++) {
      this.due--;
      const ahead = 14 + Math.random() ** 1.4 * 130, aside = (Math.random() - 0.5) * (20 + ahead * 1.3);
      const x = camera.position.x + way.x * ahead - way.z * aside, z = camera.position.z + way.z * ahead + way.x * aside;
      const y = heightAt(x, z), [bx, bz] = [WIND.x * 5, WIND.y * 5];
      const drop = y - heightAt(x + bx, z + bz), climb = y - heightAt(x - bx, z - bz);
      if (drop < 0.15 || drop + climb < 0.75) continue;
      // Trois volées le long de la crête : un rideau, pas une bouffée. Plus la crête est vive, plus le vent en arrache.
      const force = Math.min(1, (drop + climb) / 2);
      for (let i = -1; i < 2; i++) {
        const [cx, cz] = [x - WIND.y * i * 1.6, z + WIND.x * i * 1.6];
        const big = 0.5 + Math.random() * 0.8, v = 5 + Math.random() * 4 + storm * 8;
        this.particles.emit(p.set(cx, heightAt(cx, cz) + 0.12, cz), [WIND.x * v, 0.5 + Math.random() * 0.9, WIND.y * v], { color: '#b48a5c', size: 0.5 * big, grow: 3.4 * big, opacity: (0.16 + 0.2 * Math.random()) * force * (1 - ahead / 220), life: 1 + Math.random() * 1.1, along: [WIND.x * 2.2, WIND.y * 2.2, -0.2] });
      }
    }
    this.due = Math.min(this.due, TRIES);
  }
}
