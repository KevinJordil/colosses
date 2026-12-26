import * as THREE from 'three';
import { FAMILY_IDS, type Family, type Size } from '../evolution';
import { seeded } from '../random';
import type { Bit } from '../buildings/mason';
import { matter, type Matter } from '../buildings/matter';
import { Hollow } from '../buildings/stock';
import { garnish } from './garnish';
import { SHAPES } from './shapes';
import { Smith } from './tools';

/** Agrandissement selon la taille : les dessins font une vingtaine d'unités. */
export const SCALE: Record<Size, number> = { 1: 0.9, 2: 1.5, 3: 2.4 };

/** Un géant dessiné une fois : tous ceux de la même sorte et de la même taille partagent ces deux géométries et cette matière. */
export interface Cast {
  near: THREE.BufferGeometry;
  /** Le même en gros traits, morceau pour morceau : au loin, et pour tomber au loin. */
  far: THREE.BufferGeometry;
  bits: Bit[];
  material: Matter;
  /** Distance à laquelle le dessin simple suffit. */
  swap: number;
}

const made = new Map<string, Cast>();
const ALL = FAMILY_IDS.flatMap((family) => SHAPES[family].flatMap((_, kind) => ([1, 2, 3] as Size[]).map((size) => [family, kind, size] as const)));

export function cast(family: Family, kind: number, size: Size): Cast {
  const key = `${family}${kind}${size}`;
  let one = made.get(key);
  if (one) return one;
  const k = SCALE[size];
  const seed = 9000 + ALL.findIndex((a) => a[0] === family && a[1] === kind && a[2] === size);
  const { draw, fit = 1 } = SHAPES[family][kind];
  const forge = (far: number) => {
    const b = new Smith(seeded(seed), far);
    b.scaled(k * fit, () => draw(b, size, 1 / (k * fit), b.rng));
    return b;
  };
  const smith = forge(0);
  const bare = smith.build();
  // Une carte des recoins grossière suffit : trente cases de haut, quelle que soit la taille.
  const hollow = new Hollow(bare.geo, bare.bits, k * 0.95);
  // De près seulement : tout ce qui est à taille d'homme. De loin, c'est plus petit qu'un pixel.
  garnish(smith, hollow, seeded(seed + 500), k);
  bare.geo.dispose();
  const { geo: near, bits } = smith.build();
  const { geo: far } = forge(1.3 * k).build();
  const material = matter();
  material.hollow.uHollow.value = hollow.texture;
  material.hollow.uHollowMin.value.copy(hollow.min);
  material.hollow.uHollowSize.value.copy(hollow.size);
  one = { near, far, bits, material, swap: 120 + 95 * k };
  made.set(key, one);
  return one;
}

/** Dessine ce qui manque, un modèle à la fois, pendant qu'on est encore au menu : la partie démarre sans attendre. Renvoie combien il en reste. */
export function warm(): number {
  const next = ALL.find(([family, kind, size]) => !made.has(`${family}${kind}${size}`));
  if (next) cast(...next);
  return ALL.length - made.size;
}
