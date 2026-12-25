import * as THREE from 'three';
import type { Fighter } from '../arena';
import { air, DUST, OVERLAY, WIND } from '../materials';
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

const [LONG, HIGH] = [9, 5];
/** L'étendard du premier : un grand drapeau de tôle et de toile, et une fumée à sa couleur. On le voit de l'autre bout du désert. */
export class Banner {
  readonly group = new THREE.Group();
  private cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private rest: Float32Array;
  private smoke = 0;
  private time = 0;
  private at = new THREE.Vector3();
  private tint = new THREE.Color();
  private shade = '';

  constructor() {
    const iron = new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.8, metalness: 0.6 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 4.2, 7).translate(0, 2.1, 0), iron);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6).rotateX(Math.PI / 2).translate(0, 4.05, 0), iron);
    const g = new THREE.PlaneGeometry(3, 1.7, LONG, HIGH).translate(1.55, 3.1, 0);
    const p = g.getAttribute('position');
    // Le bord libre est déchiré, comme tout le reste ici.
    for (let i = 0; i < p.count; i++) {
      const far = (p.getX(i) - 0.05) / 3;
      const j = Math.floor(i / (LONG + 1));
      p.setX(i, p.getX(i) - far * [0.1, 0.75, 0.2, 0.9, 0.35, 0.65][j]);
      p.setY(i, 3.1 + (p.getY(i) - 3.1) * (1 - far * 0.25));
    }
    this.rest = (p.array as Float32Array).slice();
    this.cloth = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.95, emissiveIntensity: 0.35 }));
    this.group.add(pole, yard, this.cloth);
    this.group.traverse((o) => o instanceof THREE.Mesh && (o.castShadow = true));
    this.group.visible = false;
  }

  update(dt: number, leader: Fighter | null, { particles, camera }: Stage) {
    this.time += dt;
    const shown = !!leader && leader.alive && !leader.machine.buried;
    this.group.visible = shown;
    if (!shown) return;
    const { body, plan, yaw } = leader.machine;
    if (this.shade !== leader.color) {
      this.shade = leader.color;
      this.cloth.material.color.set(leader.color);
      this.cloth.material.emissive.set(leader.color);
    }
    const k = 1.15 * plan.u ** 0.75;
    this.group.position.set(-Math.sin(yaw) * plan.l * 0.36, plan.h * 0.5, -Math.cos(yaw) * plan.l * 0.36).add(body.position);
    this.group.scale.setScalar(k);
    // Il flotte dans le vent, pas dans le sens de la marche.
    this.group.rotation.y = Math.atan2(-WIND.y, WIND.x);
    const p = this.cloth.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [this.rest[i * 3], this.rest[i * 3 + 1]];
      p.setZ(i, Math.sin(x * 2.3 - this.time * 6 + y) * 0.17 * x);
      p.setY(i, y - x * x * 0.03 + Math.sin(x * 1.7 - this.time * 5) * 0.05 * x);
    }
    p.needsUpdate = true;
    // De loin, c'est la fumée qu'on suit.
    this.smoke += dt * 8;
    while (this.smoke > 1) {
      this.smoke--;
      this.at.copy(this.group.position);
      this.at.y += plan.h * 0.3;
      const far = Math.min(2.2, 0.8 + this.at.distanceTo(camera.position) / 260);
      this.tint.set(leader.color).multiplyScalar(0.6 + Math.random() * 0.4);
      particles.emit(this.at, [WIND.x * 7 + Math.random() - 0.5, 30 + Math.random() * 8, WIND.y * 7 + Math.random() - 0.5], { color: `#${this.tint.getHexString()}`, size: 0.8 * far * Math.sqrt(plan.u), grow: 6.5 * far, opacity: 0.5, life: 7 });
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
