import * as THREE from 'three';
import { grit, IRON_INK, OVERLAY } from './materials';

/** Du métal qui sort du feu : une lueur posée par-dessus la vraie matière, qui passe du blanc au rouge, puis s'éteint. */
export class Heat {
  /** 1 : blanc de forge ; 0 : froid. */
  private hot = { value: 1 };
  private skins: THREE.Mesh[] = [];
  private material: THREE.ShaderMaterial;

  constructor(object: THREE.Object3D) {
    this.material = new THREE.ShaderMaterial({
      uniforms: { uHot: this.hot },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() {
          vP = position;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * normal; vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uHot; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        float wave(vec3 p) { return sin(p.x * 5.1 + sin(p.y * 3.7)) * sin(p.y * 4.3 + sin(p.z * 5.9)) * sin(p.z * 3.9 + p.x * 2.1); }
        void main() {
          // Les bords refroidissent d'abord, et par plaques.
          float face = abs(dot(normalize(vN), normalize(vV)));
          float h = clamp(uHot * 1.35 - 0.3 * (1.0 - face) * (1.0 - uHot) - 0.3 * (0.5 + 0.5 * wave(vP)) * (1.0 - uHot), 0.0, 1.0);
          vec3 c = mix(vec3(0.2, 0.008, 0.0), vec3(0.72, 0.1, 0.006), smoothstep(0.12, 0.62, h));
          c = mix(c, vec3(1.15, 0.3, 0.035), smoothstep(0.66, 1.0, h));
          // Le relief reste lisible : les tranches plus sombres, et des veines plus froides.
          gl_FragColor = vec4(c * smoothstep(0.0, 0.3, h) * (0.25 + 0.75 * face * face) * (0.8 + 0.2 * wave(vP * 1.7)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    });
    const list: THREE.Mesh[] = [];
    object.traverse((o) => o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.material === grit && list.push(o));
    for (const mesh of list) {
      const skin = new THREE.Mesh(mesh.geometry, this.material);
      skin.layers.set(OVERLAY);
      skin.renderOrder = 3;
      mesh.add(skin);
      this.skins.push(skin);
    }
  }

  set(hot: number) {
    this.hot.value = hot;
    for (const s of this.skins) s.visible = hot > 0.02;
  }

  free() {
    // La forme appartient à la pièce : on ne jette que la lueur.
    for (const s of this.skins) s.removeFromParent();
    this.material.dispose();
  }
}

const up = new THREE.Vector3(0, 1, 0);
const quarter = new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2);

/** Une vraie chaîne, maillon par maillon, entre deux points. */
export class Chain {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private r = new THREE.Quaternion();
  private way = new THREE.Vector3();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private most = 60) {
    this.mesh = new THREE.InstancedMesh(new THREE.TorusGeometry(0.5, 0.17, 5, 10).scale(0.62, 1, 1), new THREE.MeshStandardMaterial({ color: IRON_INK, roughness: 0.45, metalness: 0.8 }), most);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** `size` : hauteur d'un maillon. */
  stretch(a: THREE.Vector3, b: THREE.Vector3, size: number, path?: THREE.Vector3[]) {
    const { way, mesh, p, q, r, s, m } = this;
    const points = path ?? [a, b];
    let long = 0;
    for (let j = 1; j < points.length; j++) long += points[j].distanceTo(points[j - 1]);
    const n = Math.min(this.most, Math.max(1, Math.round(long / (size * 0.72))));
    let j = 1, start = 0, end = 0;
    s.setScalar(Math.max(size, long / (n * 0.78)));
    for (let i = 0; i < n; i++) {
      const d = long * (i + 0.5) / n;
      while (j < points.length && (i === 0 || d > end)) {
        start = end;
        way.subVectors(points[j], points[j - 1]);
        end += way.length();
        q.setFromUnitVectors(up, way.normalize());
        j++;
        if (end >= d) break;
      }
      p.copy(points[j - 2]).addScaledVector(way, d - start);
      mesh.setMatrixAt(i, m.compose(p, i % 2 ? r.copy(q).multiply(quarter) : q, s));
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }

  free() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
