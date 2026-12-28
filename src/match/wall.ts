import * as THREE from 'three';
import { air, DUST, OVERLAY } from '../materials';
import type { Stage } from '../stage';
import { heightAt } from '../terrain';

const TALL = 150;

/** Le mur de tempête : un rideau de sable qui tourne, opaque en bas, déchiré en haut. */
export class Wall {
  readonly group = new THREE.Group();
  private uniforms = { ...air, uRadius: { value: 1000 } };
  private blown = 0;
  private at = new THREE.Vector3();

  constructor() {
    const drum = new THREE.CylinderGeometry(1, 1, 1, 120, 1, true).translate(0, 0.5, 0);
    // Trois rideaux l'un derrière l'autre : le dernier cache le désert.
    for (const [layer, far] of [[0, 0], [1, 9], [2, 26]]) {
      const curtain = new THREE.Mesh(drum, new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        uniforms: { ...this.uniforms, uLayer: { value: layer } },
        vertexShader: 'varying vec3 w; varying float up; void main(){ up = position.y; vec4 q = modelMatrix * vec4(position, 1.0); w = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
        fragmentShader: /* glsl */ `
          varying vec3 w; varying float up; uniform float uLayer; uniform float uRadius;
          ${DUST}
          void main() {
            float around = atan(w.x, w.z) * floor(uRadius / 45.0 + 2.0) * 0.16;
            float rise = w.y * 0.006;
            float t = uTime * (0.03 + 0.012 * uLayer);
            float big = texture2D(uDetail, vec2(around * 0.5 - t, rise - t * 0.35 + uLayer * 0.37)).r;
            float fine = texture2D(uDetail, vec2(around * 1.7 - t * 2.6, rise * 3.0 - t * 0.7 + uLayer * 0.61)).r;
            float n = big * 0.68 + fine * 0.32;
            float a = smoothstep(1.0, 0.12, up + (0.5 - n) * 0.85) * smoothstep(0.12, 0.5, n + (1.0 - up) * 0.4);
            a *= uLayer > 1.5 ? 0.97 : 0.62;
            // On voit la crête s'enflammer au soleil, et le pied rester noir.
            vec3 dir = normalize(w - cameraPosition);
            vec3 col = mix(vec3(0.075, 0.034, 0.014), vec3(0.4, 0.185, 0.07), smoothstep(0.25, 0.8, n) * (0.25 + 0.75 * up));
            col += vec3(0.5, 0.2, 0.05) * pow(max(dot(dir, uSun), 0.0), 4.0) * n;
            col = mix(col, hazeToward(dir, n), 1.0 - exp(-length(w - cameraPosition) * uDensity * 0.13));
            // Tout contre l'objectif, le rideau s'ouvre au lieu de couper l'image.
            a *= smoothstep(1.0, 14.0, length(w - cameraPosition));
            gl_FragColor = vec4(col, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }));
      curtain.userData.far = far;
      curtain.layers.set(OVERLAY);
      curtain.frustumCulled = false;
      curtain.renderOrder = 4 - layer * 0.1;
      this.group.add(curtain);
    }
    this.group.visible = false;
  }

  update(dt: number, radius: number, { camera, particles }: Stage) {
    this.group.visible = Number.isFinite(radius);
    if (!this.group.visible) return;
    this.uniforms.uRadius.value = radius;
    for (const c of this.group.children) {
      const r = radius + c.userData.far;
      c.scale.set(r, TALL + c.userData.far * 1.4, r);
      c.position.y = -26;
    }
    // Au pied du mur, devant soi, le sable est aspiré.
    this.blown += dt * 26;
    const facing = Math.atan2(camera.position.x, camera.position.z);
    while (this.blown > 1) {
      this.blown--;
      const a = facing + (Math.random() - 0.5) * Math.min(6.28, 420 / radius);
      const r = radius + Math.random() * 6;
      this.at.set(Math.sin(a) * r, 0, Math.cos(a) * r);
      if (this.at.distanceTo(camera.position) > 260) continue;
      this.at.y = heightAt(this.at.x, this.at.z) + Math.random() * 5;
      const v = 13 + Math.random() * 9;
      particles.emit(this.at, [Math.cos(a) * v, 3 + Math.random() * 7, -Math.sin(a) * v], { color: Math.random() < 0.6 ? '#7a4c26' : '#4a2d18', size: 3, grow: 13, opacity: 0.32, life: 1.8 });
    }
  }

  free() {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}
