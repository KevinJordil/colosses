import * as THREE from 'three';
import type { Piece } from '../bodies';
import type { Machine } from '../machine';
import { Batch, Occlusion } from '../parts';
import { seeded } from '../random';
import { Smith } from '../smith';
import type { Moored } from './berths';
import type { Stand } from './mounts';

/** Ce qu'une transformation demande à la caisse : elle monte, avance, pique du nez ou gîte. */
export interface Rise {
  y: number;
  z: number;
  pitch: number;
  roll: number;
}

/** Une transformation montée sur une machine : ses morceaux, et ce qui les fait vivre. */
export interface Shape {
  /** Fixé à la caisse, ou resté en bas avec le train. */
  readonly cab?: THREE.Group;
  readonly frame?: THREE.Group;
  /** Morceaux qui arrivent un par un pendant la croissance. */
  readonly pieces: Piece[];
  /** Ce qui compte comme de la tôle où souder des pièces. */
  readonly relief: THREE.Object3D[];
  /** Ce qui bouge tout seul : ça prend de la place, mais rien ne s'y soude. */
  readonly loose?: THREE.Object3D[];
  /** Un morceau qui bouge d'un bloc, et porte ce qu'on y soude. */
  readonly carrier?: THREE.Object3D;
  /** Tout ce qui est dans `cab` tient à l'avant : sur une caisse à soufflet, ça suit la moitié avant. */
  readonly fore?: boolean;
  /** Gros blocs posés sur le pont ; chacun suit le morceau de caisse qui le porte (berths.ts). */
  readonly moored?: Moored[];
  /** La course de ce qui sort des murs : rien ne s'y soude. */
  readonly sweeps?: THREE.Object3D[];
  /** Mâts et tours : chacun suit la tôle où il est planté. Le premier porte le siège, s'il y a un `nest`. */
  readonly stands?: Stand[];
  /** Place prise sur le toit : rien ne s'y soude. */
  readonly keep: { x: number; z: number; r: number }[];
  /** Point le plus haut, où percher le siège du harponneur plutôt que sur le pont. */
  readonly nest?: THREE.Vector3;
  update(dt: number, who: Machine, rise: Rise): void;
  /** Une fois tout en place : tendre ce qui pend. */
  tie?(dt: number, who: Machine): void;
}

/** Dessine un morceau d'un bloc, ombres de contact comprises. */
export function forged(seed: number, draw: (b: Batch) => void, cell = 0) {
  const b = new Smith(seeded(seed), seed);
  draw(b);
  return b.build(cell ? new Occlusion([b], cell) : undefined);
}

export const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
