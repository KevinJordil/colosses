import * as THREE from 'three';
import { ahead } from '../ahead';
import { OVERLAY } from '../materials';
import { createCloth } from '../units/clay';
import { AT, habille, N, TENUES, type Tenue } from './gens-tenues';

// Tout le monde en quelques dessins. Un homme est une seule forme (gens-tenues.ts) ; la carte graphique lit la place de chacun de ses
// morceaux dans une petite texture, remplie à chaque image : une ligne par homme, quatre cases par morceau.
// Le même procédé que src/units/troupe.ts, en plus simple : ici les places sont déjà connues, dans le monde.

/** Où est chaque morceau de chaque homme : une matrice, quatre cases. */
function tissé<T extends THREE.Material>(material: T, slots: THREE.DataTexture, key: string): T {
  const before = material.onBeforeCompile;
  material.defines = { ...material.defines, USE_BATCHING: '', HERD: '' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uFolk = { value: slots };
    shader.vertexShader = shader.vertexShader
      .replace('#include <batching_pars_vertex>', 'uniform highp sampler2D uFolk; attribute float aPart; attribute float aRow;')
      .replace('#include <batching_vertex>', /* glsl */ `
      ivec2 cell = ivec2(int(aPart + 0.5) * 4, int(aRow + 0.5));
      mat4 batchingMatrix = mat4(texelFetch(uFolk, cell, 0), texelFetch(uFolk, cell + ivec2(1, 0), 0), texelFetch(uFolk, cell + ivec2(2, 0), 0), texelFetch(uFolk, cell + ivec2(3, 0), 0));`)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * (mat3(batchingMatrix) * objectNormal);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

type Vue = 'near' | 'mid' | 'shade';
/** Tous ceux d'une même tenue, vus de la même façon. */
class Rang {
  readonly mesh: THREE.InstancedMesh;
  private lignes: THREE.InstancedBufferAttribute;
  private grains: THREE.InstancedBufferAttribute;
  n = 0;
  constructor(parent: THREE.Object3D, nom: string, private vue: Vue, forme: THREE.BufferGeometry, material: THREE.Material, ombre: THREE.Material, private max: number) {
    const geo = new THREE.BufferGeometry();
    for (const [key, at] of Object.entries(forme.attributes)) geo.setAttribute(key, at);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50);
    geo.setAttribute('aRow', (this.lignes = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)));
    geo.setAttribute('aShift', (this.grains = new THREE.InstancedBufferAttribute(new Float32Array(max), 1)));
    const mesh = (this.mesh = new THREE.InstancedMesh(geo, material, max)), un = new THREE.Matrix4();
    mesh.name = nom;
    for (let i = 0; i < max; i++) mesh.setMatrixAt(i, un);
    for (const at of [this.lignes, this.grains]) at.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = ombre;
    mesh.frustumCulled = mesh.visible = false;
    mesh.receiveShadow = true;
    mesh.castShadow = vue === 'shade';
    // Personne à l'image, tout le monde dans l'ombre : elle se contente de la forme simplifiée.
    if (vue === 'shade') { mesh.onBeforeShadow = () => void (mesh.count = this.n); mesh.onAfterShadow = () => void (mesh.count = 0); }
    mesh.layers.set(OVERLAY);
    parent.add(mesh);
  }
  met(ligne: number, grain: number) {
    if (this.n >= this.max) return;
    this.lignes.setX(this.n, ligne); this.grains.setX(this.n, grain);
    this.n++;
  }
  montre() {
    this.mesh.count = this.vue === 'shade' ? 0 : this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.lignes.needsUpdate = this.grains.needsUpdate = true;
  }
}

/** Plus près que ça (en hauteurs d'homme), on montre tout le détail. */
const PRES = 5.2;
export class Foule {
  private rangs = new Map<string, Rang>();
  private data: Float32Array;
  private slots: THREE.DataTexture;
  private ligne = 0;
  constructor(parent: THREE.Object3D, private max: number) {
    this.data = new Float32Array(max * N * 16);
    this.slots = new THREE.DataTexture(this.data, N * 4, max, THREE.RGBAFormat, THREE.FloatType);
    const drap = tissé(createCloth(), this.slots, 'abordage-tissee'), ombre = tissé(new THREE.MeshDepthMaterial(), this.slots, 'abordage-ombre');
    // Taillés avant la première image (main.ts finit tout avec `flush`).
    for (const t of TENUES) for (const vue of ['mid', 'shade', 'near'] as const)
      ahead(() => habille(t, vue === 'shade' ? 'far' : vue), (geo) => void this.rangs.set(t + vue, new Rang(parent, `${t}-${vue}`, vue, geo, drap, ombre, max)));
  }
  vide() { this.ligne = 0; for (const r of this.rangs.values()) r.n = 0; }
  /** Un homme à cette image : ses morceaux, dans le monde. */
  met(tenue: Tenue, mats: THREE.Matrix4[], grain: number, taille: number, oeil: THREE.Vector3) {
    if (this.ligne >= this.max) return;
    const at = this.ligne * N * 16;
    for (let i = 0; i < N; i++) mats[i].toArray(this.data, at + i * 16);
    const e = mats[AT.torso].elements, loin = Math.hypot(e[12] - oeil.x, e[13] - oeil.y, e[14] - oeil.z);
    (this.rangs.get(tenue + (loin < PRES * taille ? 'near' : 'mid')) ?? this.rangs.get(tenue + 'mid'))?.met(this.ligne, grain);
    this.rangs.get(tenue + 'shade')?.met(this.ligne, grain);
    this.ligne++;
  }
  montre() { for (const r of this.rangs.values()) r.montre(); if (this.ligne) this.slots.needsUpdate = true; }
}
