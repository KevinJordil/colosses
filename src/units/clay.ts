import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grit } from '../materials';
import { FINISH, type V3 } from '../parts';
import type { Kind } from './kinds';

/** Couleur fixe, couleur du joueur, lumière, ou couleur du joueur qui luit. */
type Tint = 0 | 1 | 2 | 3;
/** Loin de tout bord : pas d'arête à user. */
const FAR = 1000;

/** Formes simples et épaisses, fusionnées : un bonhomme se lit de loin, pas à la loupe. */
class Clay {
  private parts: THREE.BufferGeometry[] = [];

  /** `plated` : ce qui porte la couleur du joueur est en tôle peinte, pas en toile. */
  constructor(private plated = false) {}

  add(geo: THREE.BufferGeometry, color: string, pos: V3, rot: V3 = [0, 0, 0], tint: Tint = 0, faces?: [number, number][]) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const uv = g.getAttribute('uv');
    const n = g.getAttribute('position').count;
    const edges = new Float32Array(n * 4).fill(FAR);
    for (let i = 0; i < n; i++) {
      const [a, b] = faces?.[Math.floor(i / 6)] ?? [FAR, FAR];
      edges.set(faces ? [uv.getX(i) * a, uv.getY(i) * b, a, b] : [FAR / 2, FAR / 2, FAR, FAR], i * 4);
    }
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...pos));
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    // Tôle peinte qui s'écaille, acier taché, ou toile poussiéreuse : la même matière que les machines.
    const [finish, rust] = tint === 1 ? (this.plated ? [FINISH.painted, 0] : [0, 0]) : METALS[color] ?? [0, 0];
    const surf = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) surf.set([finish, rust, 1, 0], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
    g.setAttribute('aEdge', new THREE.BufferAttribute(edges, 4));
    g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1));
    this.parts.push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: string, pos: V3, rot?: V3, tint?: Tint) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot, tint, [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]);
  }
  cyl(top: number, bottom: number, h: number, color: string, pos: V3, rot?: V3, tint?: Tint, sides = 10) {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), color, pos, rot, tint);
  }
  ball(r: number, color: string, pos: V3, squash: V3 = [1, 1, 1], tint?: Tint) {
    return this.add(new THREE.SphereGeometry(r, 10, 7).scale(...squash), color, pos, undefined, tint);
  }
  done() {
    const geo = mergeGeometries(this.parts);
    // Le bas et le dessous sont sombres : ça pose le bonhomme au lieu de le faire flotter.
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    const [p, n, surf] = [geo.getAttribute('position'), geo.getAttribute('normal'), geo.getAttribute('aSurf') as THREE.BufferAttribute];
    for (let i = 0; i < p.count; i++) surf.setZ(i, (0.5 + 0.5 * Math.min(1, ((p.getY(i) - min.y) / (max.y - min.y)) * 1.5)) * (n.getY(i) < -0.3 ? 0.55 : 1));
    return geo;
  }
}

const SKIN = '#b98560';
const BOOT = '#1d1713';
const STEEL = '#8d8f90';
const DARK = '#2a2522';
const BONE = '#e0cfa6';
const WOOD = '#5c3d22';
const LEATHER = '#6b4526';
const LAMP = '#ffb347';
/** Finition et rouille des métaux ; le reste est de la toile, du cuir ou du bois. */
const METALS: Record<string, [number, number]> = {
  [STEEL]: [FINISH.cast, 0.35],
  '#d9dadb': [FINISH.bare, 0.3],
  '#c4462a': [FINISH.painted, 0.55],
  '#b8873a': [FINISH.brass, 0.4],
};

/** Hauteur du modèle : deux unités, chapeau compris. */
export const MODEL = 2;
export const HIP = 0.68;
export const SHOULDER = 1.3;

/** Le corps sans les bras ni les jambes, pieds à zéro. */
const BODIES: Record<Kind, () => THREE.BufferGeometry> = {
  // Un manteau étroit et un immense chapeau plat : un champignon qui tire.
  tireur: () => new Clay()
    .cyl(0.25, 0.46, 0.92, '#ffffff', [0, 0.94, 0], undefined, 1)
    .cyl(0.31, 0.31, 0.12, DARK, [0, 0.92, 0])
    .box(0.24, 0.3, 0.14, LEATHER, [0.2, 0.86, 0.32], [0, 0.4, 0])
    .cyl(0.27, 0.3, 0.16, BONE, [0, 1.4, 0])
    .ball(0.23, SKIN, [0, 1.58, 0.02])
    .box(0.36, 0.1, 0.1, DARK, [0, 1.6, 0.19])
    .cyl(0.06, 0.06, 0.05, LAMP, [0.1, 1.6, 0.25], [Math.PI / 2, 0, 0], 2)
    .cyl(0.72, 0.78, 0.07, BONE, [0, 1.74, 0], [0.08, 0, 0], 0, 14)
    .cyl(0.24, 0.34, 0.24, BONE, [0, 1.86, 0], [0.08, 0, 0])
    .cyl(0.35, 0.36, 0.08, '#ffffff', [0, 1.79, 0], [0.08, 0, 0], 1)
    .done(),
  // Une armoire en tôle, un seau sur la tête, un grand drapeau dans le dos.
  abordeur: () => new Clay(true)
    .box(0.94, 0.72, 0.56, '#ffffff', [0, 1.06, 0], undefined, 1)
    .box(0.98, 0.14, 0.6, DARK, [0, 0.76, 0])
    .box(0.98, 0.1, 0.6, BONE, [0, 1.06, 0])
    .ball(0.31, '#ffffff', [0.52, 1.36, 0], [1, 0.8, 1], 1)
    .ball(0.31, '#ffffff', [-0.52, 1.36, 0], [1, 0.8, 1], 1)
    .cyl(0.25, 0.29, 0.42, STEEL, [0, 1.66, 0])
    .box(0.4, 0.07, 0.1, '#ff5a1c', [0, 1.68, 0.24], undefined, 2)
    .box(0.09, 0.26, 0.56, '#ffffff', [0, 1.94, -0.02], undefined, 1)
    .cyl(0.045, 0.045, 1.9, WOOD, [0.26, 1.9, -0.36], [-0.12, 0, 0], 0, 6)
    .box(0.05, 0.62, 0.86, '#ffffff', [0.26, 2.44, -0.88], [-0.12, 0, 0], 1)
    .box(0.06, 0.2, 0.3, BONE, [0.26, 2.44, -0.84], [-0.12, 0, 0])
    .done(),
  // Plié en deux sous sa capuche ; le sac, dessiné à part, enfle avec le butin.
  pillard: () => new Clay()
    .cyl(0.24, 0.38, 0.66, '#4a3c30', [0, 0.92, 0.08], [0.4, 0, 0])
    .cyl(0.4, 0.4, 0.1, DARK, [0, 0.74, 0])
    .cyl(0.34, 0.46, 0.34, '#ffffff', [0, 1.18, 0.16], [0.5, 0, 0], 1)
    .add(new THREE.ConeGeometry(0.36, 0.66, 9), '#ffffff', [0, 1.5, 0.2], [-0.35, 0, 0], 1)
    .ball(0.22, '#1a1411', [0, 1.4, 0.38])
    .ball(0.05, LAMP, [0.09, 1.43, 0.58], [1, 1, 0.6], 2)
    .ball(0.05, LAMP, [-0.09, 1.43, 0.58], [1, 1, 0.6], 2)
    .done(),
  // Rond comme sa bonbonne, un masque de soudeur trop grand, un tablier clair.
  mecano: () => new Clay(true)
    .ball(0.5, '#ffffff', [0, 1, 0], [1, 1, 0.92], 1)
    .box(0.56, 0.66, 0.12, BONE, [0, 0.92, 0.42], [-0.08, 0, 0])
    .cyl(0.52, 0.52, 0.12, DARK, [0, 0.86, 0])
    .cyl(0.17, 0.17, 0.78, '#c4462a', [0.2, 1.14, -0.46])
    .cyl(0.17, 0.17, 0.78, STEEL, [-0.2, 1.1, -0.46])
    .cyl(0.05, 0.05, 0.3, DARK, [0.2, 1.62, -0.46])
    .ball(0.27, LEATHER, [0, 1.6, -0.03])
    .box(0.5, 0.52, 0.14, DARK, [0, 1.62, 0.25], [-0.1, 0, 0])
    .box(0.36, 0.11, 0.05, '#9fe0ff', [0, 1.68, 0.33], [-0.1, 0, 0], 2)
    .done(),
};

/** Le bras droit et ce qu'il tient : épaule à l'origine, main vers -Y, l'outil dans le prolongement. */
const ARMS: Record<Kind, () => THREE.BufferGeometry> = {
  tireur: () => new Clay()
    .cyl(0.12, 0.1, 0.5, '#ffffff', [0, -0.22, 0], undefined, 1)
    .ball(0.11, SKIN, [0, -0.5, 0])
    .box(0.12, 0.62, 0.2, WOOD, [0.02, -0.34, 0.12])
    .cyl(0.055, 0.055, 1.3, STEEL, [0.02, -1.14, 0.14], undefined, 0, 7)
    .cyl(0.09, 0.09, 0.16, DARK, [0.02, -1.76, 0.14], undefined, 0, 7)
    .cyl(0.06, 0.06, 0.42, '#b8873a', [0.02, -0.74, 0.27], undefined, 0, 7)
    .done(),
  abordeur: () => new Clay(true)
    .cyl(0.17, 0.14, 0.5, '#4a3c30', [0, -0.22, 0])
    .ball(0.15, SKIN, [0, -0.5, 0])
    // Une hache faite d'un croc de grue.
    .cyl(0.06, 0.06, 1.3, WOOD, [0, -0.52, 0.42], [Math.PI / 2, 0, 0], 0, 6)
    .box(0.1, 0.62, 0.36, STEEL, [0, -0.72, 0.92])
    .box(0.12, 0.16, 0.44, '#d9dadb', [0, -1.04, 0.92])
    .add(new THREE.ConeGeometry(0.09, 0.42, 6), STEEL, [0, -0.26, 0.92])
    .done(),
  pillard: () => new Clay()
    .cyl(0.1, 0.09, 0.46, '#4a3c30', [0, -0.2, 0])
    .ball(0.1, SKIN, [0, -0.45, 0])
    .cyl(0.045, 0.045, 0.8, STEEL, [0, -0.46, 0.28], [Math.PI / 2, 0, 0], 0, 6)
    .box(0.09, 0.22, 0.07, STEEL, [0, -0.56, 0.66])
    .done(),
  mecano: () => new Clay(true)
    .cyl(0.14, 0.12, 0.46, '#ffffff', [0, -0.2, 0], undefined, 1)
    .ball(0.15, LEATHER, [0, -0.46, 0])
    // Une clé plus longue que lui.
    .box(0.13, 0.09, 1.2, STEEL, [0, -0.5, 0.42])
    .box(0.42, 0.13, 0.22, STEEL, [0, -0.5, 1.04])
    .box(0.13, 0.13, 0.3, STEEL, [0.15, -0.5, 1.24])
    .box(0.13, 0.13, 0.3, STEEL, [-0.15, -0.5, 1.24])
    .done(),
};

const hand = () => new Clay().cyl(0.12, 0.1, 0.48, '#4a3c30', [0, -0.21, 0]).ball(0.11, SKIN, [0, -0.48, 0]).done();
/** L'abordeur se protège derrière une plaque d'égout. */
const shield = () => new Clay(true)
  .cyl(0.14, 0.12, 0.48, '#4a3c30', [0, -0.21, 0])
  .cyl(0.5, 0.5, 0.09, STEEL, [0.14, -0.42, 0.1], [0, 0, Math.PI / 2], 0, 14)
  .cyl(0.36, 0.36, 0.1, '#ffffff', [0.16, -0.42, 0.1], [0, 0, Math.PI / 2], 1, 14)
  .cyl(0.13, 0.13, 0.14, STEEL, [0.17, -0.42, 0.1], [0, 0, Math.PI / 2])
  .done();
const leg = () => new Clay().cyl(0.15, 0.13, 0.56, '#33291f', [0, -0.27, 0], undefined, 0, 8).box(0.26, 0.17, 0.42, BOOT, [0, -0.59, 0.06]).done();
/** Un sac bourré de ferraille, d'une taille d'une unité, posé sur son fond. */
const sack = () => new Clay()
  .ball(0.5, '#8a6a3e', [0, 0.46, 0], [1, 0.94, 0.95])
  .cyl(0.2, 0.12, 0.18, '#75572f', [0, 0.95, 0])
  .cyl(0.15, 0.15, 0.07, '#3a2a18', [0, 0.88, 0])
  .box(0.12, 0.4, 0.3, STEEL, [0.16, 1.02, 0.04], [0.4, 0.3, 0.3])
  .cyl(0.05, 0.05, 0.5, '#b8873a', [-0.12, 1.06, 0], [0.3, 0, 0.4], 0, 6)
  .done();
/** Un grappin à trois crocs, pointe vers -Y. */
const hook = () => {
  const clay = new Clay().cyl(0.08, 0.08, 0.5, STEEL, [0, 0.1, 0], undefined, 0, 7);
  for (let i = 0; i < 3; i++) {
    const s = i * 2.094;
    clay.box(0.09, 0.09, 0.46, STEEL, [Math.sin(s) * 0.2, -0.16, Math.cos(s) * 0.2], [0, s, 0]);
    clay.box(0.09, 0.34, 0.1, '#d9dadb', [Math.sin(s) * 0.4, -0.02, Math.cos(s) * 0.4], [0, s, 0]);
  }
  return clay.done();
};
/** Un bout de corde d'un mètre le long de Y. Elle est teinte aux couleurs de l'abordeur : on voit qui tire dessus. */
const rope = () => new Clay().add(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0), '#ffffff', [0, 0, 0], undefined, 3).done();
/** Le cadre de la trappe, puis son couvercle, charnière à l'origine. */
const frame = () => {
  const clay = new Clay().box(1, 0.05, 1, '#0c0908', [0, 0.05, 0]);
  for (const s of [-1, 1]) clay.box(0.14, 0.16, 1.2, STEEL, [s * 0.55, 0.07, 0]).box(1.2, 0.16, 0.14, STEEL, [0, 0.07, s * 0.55]);
  return clay.done();
};
const lid = () => new Clay(true).box(1.06, 0.08, 1.06, '#ffffff', [0, 0.05, 0.53], undefined, 1).box(0.3, 0.1, 0.12, DARK, [0, 0.12, 0.9]).done();

/** Le fanion au-dessus de ceux qui sont chez l'ennemi : une pointe qui les montre du doigt. */
const mark = () => new Clay().add(new THREE.ConeGeometry(0.34, 0.6, 4), '#ffffff', [0, 0, 0], [Math.PI, 0, 0], 3).done();

export const SCULPT = { mark, BODIES, ARMS, hand, shield, leg, sack, hook, rope, frame, lid };

/** La matière des machines, avec en plus la couleur du joueur, les lampes, et l'éclair d'un coup reçu. */
export function createCloth() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader, renderer) => {
    grit.onBeforeCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;\nvarying vec2 vHot;')
      .replace('#include <color_vertex>', `vColor = vec4(1.0);
        vColor.rgb = color.rgb;
        vHot = vec2(aTint > 2.5 ? 0.55 : aTint > 1.5 ? 2.6 : 0.0, 0.0);
        #ifdef USE_INSTANCING_COLOR
          // Au-dessus de 1, c'est l'éclair d'un coup reçu.
          vHot.y = max(0.0, max(instanceColor.r, max(instanceColor.g, instanceColor.b)) - 1.0);
          if (aTint > 2.5 || (aTint > 0.5 && aTint < 1.5)) vColor.rgb *= instanceColor.rgb;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHot;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vHot.x + vec3(1.0, 0.75, 0.45) * vHot.y * 0.22;');
  };
  material.customProgramCacheKey = () => 'troupe';
  return material;
}
