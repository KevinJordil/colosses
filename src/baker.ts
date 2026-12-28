import type * as THREE from 'three';
import { MAPS, RELIEF, type MapName } from './maps';

/**
 * Les cartes se gravent pendant que la page construit le monde : trois ouvriers, chacun sa liste, à peu près aussi longues l'une que l'autre.
 * `scale` vient juste après `wear` : elle reprend ce qu'il a calculé.
 * La page ne les attend qu'une fois, juste avant sa première image.
 */
const LISTS: MapName[][] = [['wear', 'scale', 'detail', 'plate', 'pebbles'], ['rock', 'salt', 'ripples'], ['volutes', 'zones', 'roads', 'lit']];
const made = new Map<MapName, Uint8Array>();
const waiting = new Map<MapName, THREE.DataTexture>();
/** Ce qu'il faut donner à chaque carte ; `lit` attend le relief. */
const given = new Map<MapName, unknown[]>(LISTS.flat().filter((n) => n !== 'lit').map((n) => [n, []]));
let done = () => {};
const all = new Promise<void>((resolve) => (done = resolve));

function store(name: MapName, data: Uint8Array) {
  if (made.has(name)) return;
  made.set(name, data);
  if (made.size === LISTS.flat().length) done();
}
/** Sans ouvrier, ou s'il a raté, on grave ici. */
function rescue(list: MapName[]) {
  for (const name of list) {
    const args = given.get(name);
    if (args && !made.has(name)) store(name, (MAPS[name] as (...args: unknown[]) => Uint8Array)(...args));
  }
}
const crew: (Worker | null)[] = LISTS.map((list, i) => {
  try {
    const worker = new Worker(new URL('./maps.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: [name, data] }: MessageEvent<[MapName, Uint8Array]>) => {
      store(name, data);
      if (list.every((n) => made.has(n))) worker.terminate();
    };
    worker.onerror = () => {
      worker.terminate();
      crew[i] = null;
      rescue(list);
    };
    for (const name of list) if (given.has(name)) worker.postMessage([name, []]);
    return worker;
  } catch {
    return null;
  }
});

/** Le relief est prêt : le soleil peut l'éclairer. */
export function light(heights: Float32Array, { x, y, z }: THREE.Vector3) {
  given.set('lit', [heights, { x, y, z }]);
  crew[LISTS.findIndex((l) => l.includes('lit'))]?.postMessage(['lit', given.get('lit')]);
}
/** Cette texture recevra cette carte. */
export function bake(name: MapName, texture: THREE.DataTexture) {
  waiting.set(name, texture);
  return texture;
}
/** Attend les dernières cartes, et les donne à leurs textures. */
export async function baked() {
  crew.forEach((worker, i) => worker ?? rescue(LISTS[i]));
  await all;
  for (const [name, texture] of waiting) {
    const data = made.get(name)!;
    texture.image.data = data;
    // Une carte de relief arrive avec ses étages flous, rangés à la suite.
    if (!texture.generateMipmaps) for (let n = RELIEF, at = 0; n; at += n * n * 4, n >>= 1) (texture.mipmaps as unknown[]).push({ data: data.subarray(at, at + n * n * 4), width: n, height: n });
    texture.needsUpdate = true;
  }
  waiting.clear();
  made.clear();
  given.clear();
}
