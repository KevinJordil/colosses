import * as THREE from 'three';

/** Mètres couverts par la carte des traces. Elle se répète : ce qui sort d'un côté rentre de l'autre, une fois effacé. */
const SPAN = 192;
const SIZE = 2048;
/** Le vent efface une trace en ce nombre de secondes. */
const LASTS = 170;
const MOST = 384;
/** Bande effacée d'un coup quand on avance. */
const STRIP = 8;

export const rutMaps = {
  uRuts: { value: null as THREE.Texture | null },
  /** Milieu de ce que la carte raconte, et son côté. */
  uRutsAt: { value: new THREE.Vector3(0, 0, SPAN) },
};

/**
 * Les ornières. Chaque roue, chenille ou patte enfonce le sable dans une carte qui suit la caméra,
 * et le sol la lit comme un vrai creux : fond tassé, bourrelets sur les bords, crampons.
 * R : creux ; V : bourrelet ; B : crampons et griffes.
 */
class Ruts {
  private target: THREE.WebGLRenderTarget | null = null;
  private scene = new THREE.Scene();
  private wash = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private spots = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
  private shapes = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
  private geometry = new THREE.InstancedBufferGeometry();
  private count = 0;
  private faded = 0;
  private stale = true;
  private fader: THREE.Mesh;
  private centre = new THREE.Vector2(1e6, 1e6);

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('aSpot', this.spots);
    this.geometry.setAttribute('aShape', this.shapes);
    const press = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: /* glsl */ `
        attribute vec4 aSpot; attribute vec3 aShape; varying vec2 vAt; varying vec3 vShape; varying float vRoll; varying vec2 vWorld;
        void main() {
          // Le bourrelet déborde de la marque.
          vec2 half2 = aSpot.zw + vec2(0.55, 0.0);
          vAt = position.xy * half2;
          vShape = vec3(aSpot.zw, aShape.y);
          vRoll = aShape.z;
          float s = sin(aShape.x), c = cos(aShape.x);
          vec2 p = aSpot.xy + vec2(vAt.x * c + vAt.y * s, vAt.y * c - vAt.x * s);
          vWorld = p;
          gl_Position = projectionMatrix * vec4(p / ${SPAN}.0, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vAt; varying vec3 vShape; varying float vRoll; varying vec2 vWorld;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float lump(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          // Le sable s'éboule : aucun bord n'est droit, et la profondeur change sans cesse.
          float crumb = lump(vWorld * 3.1) * 0.6 + lump(vWorld * 7.7) * 0.4;
          float give = 0.62 + 0.55 * lump(vWorld * 0.55 + 9.0);
          float x = abs(vAt.x) + (crumb - 0.5) * 0.22, w = vShape.x;
          float ends = smoothstep(vShape.y, vShape.y * 0.62, abs(vAt.y) + (crumb - 0.5) * 0.15);
          float lip = min(0.32, w * 0.5);
          float hole = 1.0 - smoothstep(w - lip, w + 0.04, x);
          float bank = smoothstep(w - 0.1, w + 0.16, x) * (1.0 - smoothstep(w + 0.16, w + 0.55, x));
          float mark;
          if (vShape.z > 0.5) {
            // Les griffes du tambour : des sillons dans le sens de la marche.
            float tooth = vAt.x * 1.35 + (lump(vWorld * 0.9) - 0.5) * 0.5;
            float claw = abs(fract(tooth) - 0.5) * 2.0 * (0.72 + 0.4 * hash(vec2(floor(tooth), 3.0)));
            mark = smoothstep(0.35, 0.75, claw) * hole;
            hole *= 0.38 + 0.2 * mark;
            bank *= 0.55;
          } else mark = smoothstep(0.25, 0.6, abs(fract((vRoll + vAt.y) * 1.35 + x * 0.35) - 0.5) * 2.0) * hole;
          gl_FragColor = vec4(hole * give, bank * give, mark * (0.45 + 0.75 * crumb) * give, 1.0) * ends;
        }`,
    }));
    press.frustumCulled = false;
    this.scene.add(press);
    this.fader = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.01 / 255, 1.01 / 255, 1.01 / 255), depthTest: false, depthWrite: false, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
    this.fader.frustumCulled = false;
    this.wash.add(this.fader);
  }

  /** `kind` : 0, une roue, une chenille ou un pied ; 1, les griffes d'un filtre. */
  stamp(at: { x: number; z: number }, yaw: number, width: number, length: number, kind: 0 | 1) {
    // Les marques d'un même passage se chevauchent : une seule trace, sans couture.
    if (kind) length *= 1.7;
    if (Math.max(Math.abs(at.x - this.centre.x), Math.abs(at.z - this.centre.y)) > SPAN / 2 - STRIP) return;
    const wrap = (v: number) => ((v % SPAN) + SPAN) % SPAN;
    const [x, z] = [wrap(at.x), wrap(at.z)];
    const reach = Math.max(width, length) + 1;
    const roll = (at.x * Math.sin(yaw) + at.z * Math.cos(yaw)) % 100;
    for (const dx of [0, x < reach ? SPAN : x > SPAN - reach ? -SPAN : 0]) for (const dz of [0, z < reach ? SPAN : z > SPAN - reach ? -SPAN : 0]) {
      if (this.count >= MOST) return;
      this.spots.setXYZW(this.count, x + dx, z + dz, width, length);
      this.shapes.setXYZ(this.count++, yaw, kind, roll);
    }
  }
  wipe() {
    this.stale = true;
    this.count = 0;
  }

  /** À chaque image, avant de dessiner le monde. */
  press(renderer: THREE.WebGLRenderer, eye: THREE.Vector3, time: number) {
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
      rutMaps.uRuts.value = this.target.texture;
    }
    const [x, z] = [Math.round(eye.x / STRIP) * STRIP, Math.round(eye.z / STRIP) * STRIP];
    const moved = x !== this.centre.x || z !== this.centre.y;
    const fading = time - this.faded > LASTS / 255 || time < this.faded;
    if (!moved && !fading && !this.count && !this.stale) return;
    const { autoClear } = renderer;
    const before = renderer.getRenderTarget();
    const ink = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.autoClear = false;
    renderer.setClearColor('#000000', 0);
    if (this.stale || Math.max(Math.abs(x - this.centre.x), Math.abs(z - this.centre.y)) >= SPAN / 2) renderer.clear();
    else if (moved) {
      // Seules les bandes où l'on arrive s'effacent : elles racontaient l'autre bout de la carte.
      const pixels = SIZE / SPAN;
      const band = (from: number, to: number, along: boolean) => {
        for (let v = Math.min(from, to); v < Math.max(from, to); v += STRIP) {
          const edge = (((v + (to > from ? SPAN / 2 : -SPAN / 2)) % SPAN) + SPAN) % SPAN;
          const [a, b] = [edge * pixels, STRIP * pixels];
          this.target!.scissorTest = true;
          this.target!.scissor.set(along ? a : 0, along ? 0 : a, along ? b : SIZE, along ? SIZE : b);
          renderer.setRenderTarget(this.target);
          renderer.clear();
        }
      };
      band(this.centre.x, x, true);
      band(this.centre.y, z, false);
      this.target.scissorTest = false;
      this.target.scissor.set(0, 0, SIZE, SIZE);
      renderer.setRenderTarget(this.target);
    }
    this.stale = false;
    this.centre.set(x, z);
    rutMaps.uRutsAt.value.set(x, z, SPAN);
    if (fading) {
      this.faded = time;
      renderer.render(this.wash, this.camera);
    }
    if (this.count) {
      this.geometry.instanceCount = this.count;
      this.spots.needsUpdate = this.shapes.needsUpdate = true;
      renderer.render(this.scene, this.camera);
      this.count = 0;
    }
    renderer.setRenderTarget(before);
    renderer.autoClear = autoClear;
    renderer.setClearColor(ink, alpha);
  }
}

export const ruts = new Ruts();
