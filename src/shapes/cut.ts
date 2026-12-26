import * as THREE from 'three';
import type { Batch } from '../parts';

/** Garde ce qui est du bon côté du plan z = `at` (ou y = `at`) ; les triangles à cheval sont vraiment coupés. */
function clip(geo: THREE.BufferGeometry, at: number, side: 1 | -1, axis: 'y' | 'z'): THREE.BufferGeometry | null {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const [near, far] = side > 0 ? [min[axis] - at, max[axis] - at] : [at - max[axis], at - min[axis]];
  if (near >= 0) return geo;
  if (far <= 0) return null;
  const names = Object.keys(geo.attributes);
  const lists = names.map((n) => geo.getAttribute(n) as THREE.BufferAttribute);
  const out: number[][] = names.map(() => []);
  const p = geo.getAttribute('position');
  const inside = (i: number) => (p.getComponent(i, axis === 'z' ? 2 : 1) - at) * side;
  /** Un sommet : un mélange de deux sommets d'origine. */
  const put = (a: number, b: number, t: number) => lists.forEach((list, k) => {
    for (let c = 0; c < list.itemSize; c++) {
      const v = list.getComponent(a, c);
      out[k].push(v + (list.getComponent(b, c) - v) * t);
    }
  });
  for (let i = 0; i < p.count; i += 3) {
    const poly: [number, number, number][] = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i + k, i + ((k + 1) % 3)];
      const [da, db] = [inside(a), inside(b)];
      if (da >= 0) poly.push([a, a, 0]);
      if (da >= 0 !== db >= 0) poly.push([a, b, da / (da - db)]);
    }
    for (let k = 1; k < poly.length - 1; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) put(...v);
  }
  if (!out[0].length) return null;
  const kept = new THREE.BufferGeometry();
  names.forEach((n, k) => kept.setAttribute(n, new THREE.BufferAttribute(new (lists[k].array.constructor as Float32ArrayConstructor)(out[k]), lists[k].itemSize)));
  return kept;
}

/** Une moitié d'un lot de tôles, coupé net à z = `at`, ou à y = `at`. */
export function half(batch: Batch, at: number, side: 1 | -1, axis: 'y' | 'z' = 'z'): Batch {
  const copy: Batch = Object.create(batch);
  const cut = (list: THREE.BufferGeometry[]) => list.map((g) => clip(g, at, side, axis)).filter((g) => g !== null);
  // Les pochoirs ne se coupent pas : celui qui dépasse reste du côté de son milieu.
  const from = batch['stencils'];
  const kept: typeof from = Object.create(Object.getPrototypeOf(from));
  const [positions, normals, uvs]: number[][] = [[], [], []];
  for (let q = 0; q < from['positions'].length / 18; q++) {
    const c = axis === 'z' ? 2 : 1;
    const mid = (from['positions'][q * 18 + c] + from['positions'][q * 18 + 6 + c]) / 2;
    if ((mid - at) * side < 0) continue;
    positions.push(...from['positions'].slice(q * 18, q * 18 + 18));
    normals.push(...from['normals'].slice(q * 18, q * 18 + 18));
    uvs.push(...from['uvs'].slice(q * 12, q * 12 + 12));
  }
  Object.assign(kept, { positions, normals, uvs });
  Object.assign(copy, { solid: cut(batch.solid), glowing: cut(batch.glowing), stencils: kept, fringe: batch['fringe'] && half(batch['fringe'], at, side, axis), phantom: batch['phantom'] && half(batch['phantom'], at, side, axis) });
  return copy;
}
