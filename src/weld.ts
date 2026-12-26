import type * as THREE from 'three';

/**
 * Deux triangles d'une même tôle ont deux coins en commun, mais nos formes les écrivent deux fois. On le remarque ici, et la carte graphique
 * ne calcule chaque coin qu'une fois : l'image est la même, avec presque deux fois moins de sommets.
 */

/** Combien de sommets en arrière on regarde : assez pour une plaque, une bande de tube ou un flanc. */
const BACK = 5;

/** Tout ce que porte un sommet, relu bit à bit : comparer des nombres rangés sur deux octets oblige à les déplier un par un. */
export class Welder {
  private p: Uint32Array;
  private rest: { bits: Uint16Array; size: number }[];

  /** `fields` : les positions d'abord. */
  constructor([position, ...fields]: readonly THREE.BufferAttribute[]) {
    const { array: p } = position;
    this.p = new Uint32Array(p.buffer, p.byteOffset, p.byteLength / 4);
    this.rest = fields.map(({ array: a, itemSize }) => ({ bits: new Uint16Array(a.buffer, a.byteOffset, a.byteLength / 2), size: (itemSize * a.BYTES_PER_ELEMENT) / 2 }));
  }

  /** Écrit dans `index`, à partir de `w`, les sommets de `from` à `from + count`. Rend la place suivante. */
  shape(index: Uint32Array, w: number, from: number, count: number) {
    const { p } = this;
    const shift = w - from;
    for (let v = from, end = from + count; v < end; v++) {
      const o = v * 3;
      const x = p[o], y = p[o + 1], z = p[o + 2];
      let same = v;
      for (let u = v - 1, last = v - BACK > from ? v - BACK : from; u >= last; u--) {
        const q = u * 3;
        if (p[q] !== x || p[q + 1] !== y || p[q + 2] !== z || !this.alike(u, v)) continue;
        // Le plus ancien des pareils : c'est lui que la carte a déjà calculé.
        same = index[u + shift];
        break;
      }
      index[v + shift] = same;
    }
    return w + count;
  }

  private alike(u: number, v: number) {
    for (const { bits, size } of this.rest) {
      for (let a = u * size, b = v * size, end = a + size; a < end; a++, b++) if (bits[a] !== bits[b]) return false;
    }
    return true;
  }
}
