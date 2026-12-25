import * as THREE from 'three';
import { air, OVERLAY } from './materials';

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  color: THREE.Color;
  size: number;
  grow: number;
  opacity: number;
  /** 0 : fumée opaque, 1 : lumière pure (étincelles, flammes). */
  heat: number;
  gravity: number;
  spin: number;
  age: number;
  life: number;
}

function puffTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 46) * size * 0.27;
    const x = size / 2 + Math.cos(a) * r;
    const y = size / 2 + Math.sin(a) * r;
    const g = c.createRadialGradient(x, y, 0, x, y, size * 0.2);
    g.addColorStop(0, 'rgba(255,255,255,0.17)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/** Fumée, poussière, flammes et étincelles dans un seul appel de dessin. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private pool: Particle[];
  private next = 0;
  private offsets: THREE.InstancedBufferAttribute;
  private data: THREE.InstancedBufferAttribute;
  private colors: THREE.InstancedBufferAttribute;

  constructor(private count = 2000) {
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.offsets = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.colors = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geo.setAttribute('aOffset', this.offsets);
    geo.setAttribute('aData', this.data);
    geo.setAttribute('aColor', this.colors);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { map: { value: puffTexture() }, uDensity: air.uDensity, uHaze: air.uHaze },
      vertexShader: /* glsl */ `
        attribute vec3 aOffset; attribute vec4 aData; attribute vec3 aColor;
        varying vec2 vUv; varying vec3 vColor; varying vec2 vFade; varying float vFar;
        void main() {
          vUv = uv; vColor = aColor; vFade = aData.zw;
          float s = sin(aData.y); float c = cos(aData.y);
          vec4 mv = modelViewMatrix * vec4(aOffset, 1.0);
          mv.xy += mat2(c, s, -s, c) * position.xy * aData.x;
          vFar = length(mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D map; uniform float uDensity; uniform vec3 uHaze; varying vec2 vUv; varying vec3 vColor; varying vec2 vFade; varying float vFar;
        void main() {
          float a = texture2D(map, vUv).a * vFade.x;
          if (a < 0.004) discard;
          float shade = mix(0.55 + 0.6 * vUv.y, 1.0, vFade.y);
          float clear = exp(-vFar * uDensity * 0.8);
          vec3 seen = mix(uHaze, vColor * shade, clear);
          gl_FragColor = vec4(mix(seen, vColor * clear, vFade.y) * a, a * (1.0 - vFade.y));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.layers.set(OVERLAY);
    this.pool = Array.from({ length: count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), color: new THREE.Color(), size: 0, grow: 0, opacity: 0, heat: 0, gravity: 0, spin: 0, age: 1, life: 1 }));
  }

  emit(at: THREE.Vector3, v: [number, number, number], o: { color: string; power?: number; size: number; grow?: number; opacity?: number; heat?: number; gravity?: number; life: number }) {
    const q = this.pool[this.next];
    this.next = (this.next + 1) % this.count;
    q.p.copy(at);
    q.v.set(...v);
    q.color.set(o.color).multiplyScalar(o.power ?? 1);
    q.size = o.size;
    q.grow = o.grow ?? 0;
    q.opacity = o.opacity ?? 1;
    q.heat = o.heat ?? 0;
    q.gravity = o.gravity ?? 0;
    q.spin = Math.random() * 6.28;
    q.age = 0;
    q.life = o.life;
  }

  spark(at: THREE.Vector3, amount: number, color = '#ffb35c', speed = 9) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * speed;
      this.emit(at, [Math.cos(a) * r, Math.random() * speed * 0.9, Math.sin(a) * r], { color, power: 9, size: 0.08 + Math.random() * 0.1, heat: 1, gravity: 16, life: 0.35 + Math.random() * 0.6 });
    }
  }

  update(dt: number) {
    this.pool.forEach((q, i) => {
      if (q.age >= q.life) {
        this.data.setX(i, 0);
        return;
      }
      q.age += dt;
      const t = Math.min(1, q.age / q.life);
      q.v.y -= q.gravity * dt;
      q.p.addScaledVector(q.v, dt);
      q.v.multiplyScalar(Math.exp(-0.7 * dt));
      this.offsets.setXYZ(i, q.p.x, q.p.y, q.p.z);
      const fade = q.heat > 0.5 ? 1 - t : Math.min(1, t * 8) * (1 - t) ** 1.4;
      this.data.setXYZW(i, t >= 1 ? 0 : q.size + q.grow * Math.sqrt(t), q.spin + q.age * 0.25 * (i % 2 ? 1 : -1), q.opacity * fade, q.heat);
      this.colors.setXYZ(i, q.color.r, q.color.g, q.color.b);
    });
    this.offsets.needsUpdate = this.data.needsUpdate = this.colors.needsUpdate = true;
  }
}
