import * as THREE from 'three';
import { grit } from '../materials';
import { PARTS, Sculpt, shape, toolShape, type Tool } from './body';
import type { Figure } from './figure';

const white = new THREE.Color(1, 1, 1);

/**
 * Les morceaux d'un homme, en maillages ordinaires : la machine les tisse avec le reste de sa ferraille (loom.ts),
 * ils ne coûtent donc aucun appel de dessin de plus, là où des instances en coûteraient un par morceau.
 */
export class Cast {
  readonly group = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  private tools = new Map<Tool, THREE.Mesh>();

  constructor(look: number, tools: readonly Tool[], team: string) {
    const paint = new THREE.Color(team);
    // Le visage, les lunettes et les plis du buste restent lisibles du pont.
    // Garder la version légère pour les membres et les outils.
    const mid = Sculpt.mid, lean = Sculpt.lean;
    Sculpt.mid = true;
    try {
      for (const part of PARTS) if (part !== 'tool') {
        Sculpt.lean = part !== 'head' && part !== 'torso';
        this.meshes.push(this.mesh(shape(part, look), paint));
      }
      Sculpt.lean = true;
      for (const t of tools) this.tools.set(t, this.mesh(toolShape(t), white));
    } finally {
      Sculpt.mid = mid;
      Sculpt.lean = lean;
    }
  }

  private mesh(from: THREE.BufferGeometry, paint: THREE.Color) {
    // Les tableaux restent partagés ; seul l'habillage est à lui, car le tissage remplace les tableaux de ce qu'il prend.
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(from.attributes)) if (name !== 'aTint') g.setAttribute(name, new THREE.BufferAttribute(name === 'color' ? painted(from, paint) : (a.array as Float32Array), a.itemSize));
    g.userData.counts = from.userData.counts;
    const m = new THREE.Mesh(g, grit);
    m.castShadow = m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    this.group.add(m);
    return m;
  }

  has(tool: Tool) {
    return this.tools.has(tool);
  }

  draw(f: Figure) {
    const { meshes } = this;
    for (let i = 0; i < meshes.length; i++) {
      meshes[i].matrix.copy(f.mats[i]);
      meshes[i].matrixWorldNeedsUpdate = true;
    }
    for (const [name, m] of this.tools) {
      m.visible = name === f.tool;
      if (!m.visible) continue;
      m.matrix.copy(f.mats[meshes.length]);
      m.matrixWorldNeedsUpdate = true;
    }
  }
}

const coats = new WeakMap<THREE.BufferGeometry, Map<number, Float32Array>>();
/** Les couleurs du morceau, avec les pièces à la couleur du joueur teintes et salies. */
function painted(g: THREE.BufferGeometry, paint: THREE.Color) {
  const raw = g.getAttribute('color').array as Float32Array;
  const tint = g.getAttribute('aTint').array;
  if (!tint.includes(1)) return raw;
  let known = coats.get(g);
  if (!known) coats.set(g, (known = new Map()));
  const key = paint.getHex();
  const old = known.get(key);
  if (old) return old;
  const out = raw.slice();
  // La même vieille teinture que ceux qui abordent : passée, jamais fluo.
  const grey = 0.3 * paint.r + 0.55 * paint.g + 0.15 * paint.b;
  const dye = [paint.r, paint.g, paint.b].map((c) => (grey + (c - grey) * 0.78) * 0.5);
  for (let i = 0; i < tint.length; i++) if (tint[i]) for (let k = 0; k < 3; k++) out[i * 3 + k] *= dye[k];
  known.set(key, out);
  return out;
}
