import * as THREE from 'three';
import { Half } from '../half';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grit } from '../materials';
import { FINISH, type V3 } from '../parts';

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
    const edges = new Half(n * 4).fill(FAR);
    for (let i = 0; i < n; i++) {
      const [a, b] = faces?.[Math.floor(i / 6)] ?? [FAR, FAR];
      edges.set(faces ? [uv.getX(i) * a, uv.getY(i) * b, a, b] : [FAR / 2, FAR / 2, FAR, FAR], i * 4);
    }
    g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...pos));
    const c = new THREE.Color(color);
    const colors = new Half(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    // Tôle peinte qui s'écaille, acier taché, ou toile poussiéreuse : la même matière que les machines.
    const [finish, rust] = tint === 1 ? (this.plated ? [FINISH.painted, 0] : [0, 0]) : METALS[color] ?? [0, 0];
    const surf = new Half(n * 4);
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

const STEEL = '#8d8f90';
const DARK = '#2a2522';
/** Finition et rouille des métaux ; le reste est de la toile, du cuir ou du bois. */
const METALS: Record<string, [number, number]> = {
  [STEEL]: [FINISH.cast, 0.35],
  '#d9dadb': [FINISH.bare, 0.3],
  '#c4462a': [FINISH.painted, 0.55],
  '#b8873a': [FINISH.brass, 0.4],
};

/** Hauteur du modèle : deux unités, chapeau compris. */
export const MODEL = 2;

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

/** Au-dessus de ceux qui sont chez l'ennemi : un fil à plomb. La pointe de laiton les montre du doigt, l'émail dit de quel bord ils sont. */
const mark = () => {
  const turn = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  return new Clay(true)
    .add(turn([[0, -0.36], [0.035, -0.32], [0.165, -0.06], [0.175, -0.02]]), '#b8873a', [0, 0, 0])
    .add(turn([[0.175, -0.02], [0.2, -0.01], [0.2, 0.17], [0.175, 0.18]]), '#ffffff', [0, 0, 0], undefined, 1)
    .add(turn([[0.175, 0.18], [0.15, 0.22], [0.06, 0.26], [0.05, 0.31], [0, 0.32]]), '#b8873a', [0, 0, 0])
    .add(new THREE.TorusGeometry(0.055, 0.018, 5, 10), '#b8873a', [0, 0.36, 0])
    .done();
};

export const SCULPT = { mark, sack, hook, rope, frame, lid };

/** La matière des machines, avec en plus la couleur du joueur, les lampes, et l'éclair d'un coup reçu. */
export function createCloth() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader, renderer) => {
    grit.onBeforeCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTint;\nvarying vec3 vHot;')
      .replace('#include <color_vertex>', `vColor = vec4(1.0);
        vColor.rgb = color.rgb;
        vHot = vec3(aTint > 2.5 ? 0.55 : aTint > 1.5 ? 2.6 : 0.0, 0.0, aTint > 0.5 && aTint < 1.5 ? 1.0 : 0.0);
        #ifdef USE_INSTANCING_COLOR
          // Au-dessus de 1, c'est l'éclair d'un coup reçu.
          vHot.y = max(0.0, max(instanceColor.r, max(instanceColor.g, instanceColor.b)) - 1.0);
          if (aTint > 2.5 || (aTint > 0.5 && aTint < 1.5)) {
            // La teinture a pris le soleil : elle garde sa couleur, pas son éclat.
            vec3 dye = min(instanceColor.rgb, vec3(1.0));
            vColor.rgb *= mix(vec3(dot(dye, vec3(0.3, 0.55, 0.15))), dye, 0.85) * 0.72;
          }
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHot;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (vHot.z > 0.5) {
        // De près, la couleur du bord est une vieille teinture, salie par plaques ; de loin elle reste un signal.
        vec3 way = fwidth(vLp);
        float close = 1.0 - smoothstep(0.004, 0.03, max(way.x, max(way.y, way.z)));
        float spot = texture2D(uDetail, vLp.xy * 1.9 + vLp.z * 0.7).g * 0.6 + texture2D(uDetail, vLp.zy * 6.1 + vLp.x).r * 0.4;
        float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        diffuseColor.rgb = mix(diffuseColor.rgb, l * vec3(1.15, 0.94, 0.7) * mix(1.0, 0.62, smoothstep(0.45, 0.7, spot)), close * (0.38 + 0.5 * smoothstep(0.38, 0.66, spot)));
      }
      totalEmissiveRadiance += vColor.rgb * vHot.x + vec3(1.0, 0.34, 0.14) * vHot.y * 0.09;`);
  };
  material.customProgramCacheKey = () => 'troupe';
  return material;
}
