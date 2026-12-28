import * as THREE from 'three';
import type { Fighter } from '../arena';
import { air, DUST, OVERLAY, weathered, WIND } from '../materials';
import type { Column } from '../particles';
import { seeded } from '../random';
import type { Stage } from '../stage';
import { heightAt } from '../terrain';
import { translucent } from '../translucent';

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

const [LONG, HIGH] = [26, 14];

/** Une vieille bâche cousue, vue de face : lés, coutures, taches de graisse, poussière en bas, trous et bord effiloché. En gris, la teinture vient après. */
function canvas() {
  const [w, h] = [512, 290];
  const el = document.createElement('canvas');
  [el.width, el.height] = [w, h];
  const c = el.getContext('2d')!;
  const rng = seeded(415);
  c.fillStyle = '#ece6da';
  c.fillRect(0, 0, w, h);
  // Des lés de toile qui n'ont pas passé pareil au soleil.
  for (let i = 0; i < 4; i++) {
    c.fillStyle = `rgba(${i % 2 ? '255,250,235' : '70,60,50'},${0.08 + rng() * 0.14})`;
    c.fillRect(0, (i * h) / 4, w, h / 4);
  }
  const blot = (x: number, y: number, r: number, ink: string, a: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${ink},${a})`);
    g.addColorStop(0.6, `rgba(${ink},${a * 0.6})`);
    g.addColorStop(1, `rgba(${ink},0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let i = 0; i < 90; i++) blot(rng() * w, rng() * h, 12 + rng() ** 2 * 90, i % 3 ? '66,50,34' : '225,205,170', 0.08 + rng() * 0.2);
  // Le bas et le bout ont traîné partout.
  const wear = c.createLinearGradient(0, 0, w, h);
  wear.addColorStop(0.3, 'rgba(84,62,40,0)');
  wear.addColorStop(1, 'rgba(84,62,40,0.6)');
  c.fillStyle = wear;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) blot(rng() * w, rng() * h, 6 + rng() * 22, '22,17,13', 0.35 + rng() * 0.35);
  // La crasse coule depuis la hampe et les coutures.
  for (let i = 0; i < 60; i++) {
    const [x, y, long] = [rng() ** 2 * w, Math.floor(rng() * 4) * (h / 4), 20 + rng() * 90];
    const g = c.createLinearGradient(0, y, 0, y + long);
    g.addColorStop(0, `rgba(48,34,22,${0.12 + rng() * 0.2})`);
    g.addColorStop(1, 'rgba(48,34,22,0)');
    c.fillStyle = g;
    c.fillRect(x, y, 1 + rng() * 5, long);
  }
  for (let i = 1; i < 4; i++) for (const d of [-3, 3]) {
    c.strokeStyle = 'rgba(35,26,18,0.55)';
    c.setLineDash([5, 4]);
    c.beginPath();
    c.moveTo(0, (i * h) / 4 + d);
    c.lineTo(w, (i * h) / 4 + d + (rng() - 0.5) * 3);
    c.stroke();
  }
  // Deux pièces recousues.
  for (const [x, y, a, b, t] of [[120, 62, 74, 52, 0.08], [300, 176, 58, 66, -0.12]]) {
    c.save();
    c.translate(x, y);
    c.rotate(t);
    c.fillStyle = 'rgba(96,80,62,0.55)';
    const cut = (m: number) => {
      c.beginPath();
      for (const [px, py] of [[-0.5, -0.42], [0.1, -0.5], [0.52, -0.38], [0.46, 0.3], [0.3, 0.52], [-0.44, 0.46]]) c.lineTo(px * (a - m), py * (b - m));
      c.closePath();
    };
    cut(0);
    c.fill();
    cut(7);
    c.stroke();
    c.restore();
  }
  // Le grain du tissage.
  const px = c.getImageData(0, 0, w, h);
  for (let i = 0; i < px.data.length; i += 4) {
    const k = 0.93 + rng() * 0.1 - ((i >> 2) % 3 ? 0 : 0.04);
    for (let q = 0; q < 3; q++) px.data[i + q] *= k;
  }
  c.putImageData(px, 0, 0);
  // Trous et accrocs : du vide.
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = '#000';
  c.setLineDash([]);
  for (let i = 0; i < 17; i++) {
    const [x, y, r] = [w * (0.18 + rng() * 0.8), rng() * h, 2 + rng() ** 3 * 17];
    c.beginPath();
    for (let k = 0; k < 9; k++) c.lineTo(x + Math.cos(k * 0.7) * r * (0.5 + rng()), y + Math.sin(k * 0.7) * r * (0.5 + rng() * 0.8));
    c.fill();
  }
  for (let y = 0; y < h; y += 2) {
    // De grandes langues : le vent a tiré sur les coutures.
    const deep = 16 + 150 * Math.abs(Math.sin(y * 0.034 + 0.5)) ** 2.2 * (0.45 + 0.55 * Math.sin(y * 0.013 + 1) ** 2) + rng() * 14;
    c.fillRect(w - deep, y, deep, 2);
  }
  for (const [x, y, long, wide] of [[w, 88, 210, 13], [w, 214, 150, 9], [330, h, -14, 60]]) {
    // Deux déchirures franches.
    c.beginPath();
    c.moveTo(x, y - wide);
    c.lineTo(x - long * 0.5, y - wide * 0.2 + 4);
    c.lineTo(x - long, y + 6);
    c.lineTo(x - long * 0.45, y + wide * 0.5);
    c.lineTo(x, y + wide);
    c.fill();
  }
  for (let x = w * 0.2; x < w; x += 2) c.fillRect(x, h - rng() ** 3 * 16 - (x > w * 0.7 ? rng() * 8 : 0), 2, 26);
  const map = new THREE.CanvasTexture(el);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
const SOOTY = new THREE.Color('#5d5147');
const DIRT = new THREE.Color('#6b5b48');

/** L'étendard du premier : une grande bâche teinte, et un fumigène de sa couleur. On le voit de l'autre bout du désert. */
export class Banner {
  readonly group = new THREE.Group();
  private cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private rest: Float32Array;
  private time = 0;
  private plume = { at: new THREE.Vector3(), color: new THREE.Color(), wide: 1, tall: 74, thick: 0.7, lag: new THREE.Vector2() };
  private pull = new THREE.Vector2();
  private shade = '';

  constructor() {
    const iron = new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.8, metalness: 0.6 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 4.2, 7).translate(0, 2.1, 0), iron);
    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6).rotateX(Math.PI / 2).translate(0, 4.05, 0), iron);
    const g = new THREE.PlaneGeometry(3, 1.7, LONG, HIGH).translate(1.55, 3.1, 0);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const far = (p.getX(i) - 0.05) / 3;
      p.setY(i, 3.1 + (p.getY(i) - 3.1) * (1 - far * 0.25));
    }
    this.rest = (p.array as Float32Array).slice();
    const dyed = new THREE.MeshStandardMaterial({ map: canvas(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.8 });
    // À contre-jour, le soleil passe au travers.
    dyed.onBeforeCompile = (shader) => translucent(shader, 'softKind = 2; softThin = 0.16; softFlow = 0.5;');
    this.cloth = new THREE.Mesh(g, weathered(dyed, 'banner'));
    // Hors de la passe de profondeur : elle ne connaît pas les trous.
    this.cloth.layers.set(OVERLAY);
    // La fonte devant elle la cache du soleil.
    this.cloth.receiveShadow = true;
    this.group.add(pole, yard, this.cloth);
    this.group.traverse((o) => o instanceof THREE.Mesh && (o.castShadow = true));
    this.group.visible = false;
  }

  update(dt: number, leader: Fighter | null, { camera }: Stage) {
    this.time += dt;
    const shown = !!leader && leader.alive && !leader.machine.buried;
    this.group.visible = shown;
    if (!shown) return;
    const { body, plan, yaw } = leader.machine;
    if (this.shade !== leader.color) {
      this.shade = leader.color;
      // La teinture a passé : on reconnaît l'équipe, on ne la lit plus en fluo.
      this.cloth.material.color.set(leader.color).offsetHSL(0.02, -0.26, -0.13).lerp(DIRT, 0.25);
    }
    const k = 1.15 * plan.u ** 0.75;
    this.group.position.set(-Math.sin(yaw) * plan.l * 0.36, plan.h * 0.5, -Math.cos(yaw) * plan.l * 0.36).add(body.position);
    this.group.scale.setScalar(k);
    // Il flotte dans le vent, pas dans le sens de la marche.
    this.group.rotation.y = Math.atan2(-WIND.y, WIND.x);
    const p = this.cloth.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [this.rest[i * 3], this.rest[i * 3 + 1]];
      const t = this.time;
      // Lourde : de grandes ondes lentes, des plis en biais qui partent du haut de la hampe, et un claquement au bout.
      const slant = x * 2.1 + (y - 3.1) * 1.3;
      p.setZ(i, (Math.sin(slant - t * 4.3) * 0.2 + Math.sin(slant * 2.3 - t * 6.1 + y * 2) * 0.075) * Math.min(1, x * 0.7) + Math.sin(x * 7 - t * 13 + y * 3) * 0.03 * x);
      p.setY(i, y - x * x * 0.055 - (3.95 - y) * x * 0.02 + Math.sin(slant * 0.9 - t * 3.7) * 0.05 * x);
      p.setX(i, x * (0.955 + 0.03 * Math.cos(slant * 2 - t * 8)));
    }
    p.needsUpdate = true;
    this.cloth.geometry.computeVertexNormals();
    // De loin, c'est la fumée qu'on suit : un fil qui ne s'interrompt jamais, plus gros vu de loin, et qui traîne derrière une machine lancée.
    const { plume } = this;
    plume.at.copy(this.group.position).y += plan.h * 0.3;
    plume.wide = 1.05 * Math.sqrt(plan.u) * Math.min(2.6, 0.9 + plume.at.distanceTo(camera.position) / 240);
    plume.color.set(leader.color).offsetHSL(0, -0.34, 0.02).lerp(SOOTY, 0.6);
    const speed = leader.machine.speed * -1.7;
    plume.lag.lerp(this.pull.set(Math.sin(yaw) * speed, Math.cos(yaw) * speed), 1 - Math.exp(-0.5 * dt));
  }

  /** Son fumigène, tant qu'il flotte. */
  *plumes(): Iterable<Column> {
    if (this.group.visible) yield this.plume;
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
