import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Battery } from '../shapes/battery';
import type { Combat } from './combat';

// Le pont-batterie au combat : quels canons tirent, d'où partent les obus, le recul et la fumée.

const a = new THREE.Vector3();
const way = new THREE.Vector3();

/** Le pont-batterie de ce combattant, s'il en a un en état. */
export const batteryOf = (f: Fighter | null | undefined) => (f && f.machine.shapes.get('batterie') as Battery | undefined) ?? null;

/** Le canon qui tirera cet obus ; les volets se lèvent chez tout le monde. -1 : rien à voir avec une batterie. */
export function load(f: Fighter | null | undefined, from: THREE.Vector3, warn: number) {
  const battery = batteryOf(f);
  if (!battery) return -1;
  battery.brace(warn);
  return battery.nearest(from);
}

/** Le coup part : l'obus sort de la vraie bouche, là où elle est maintenant, le tube recule et crache sa fumée sur le côté. */
export function fire({ stage }: Combat, f: Fighter | null | undefined, tube: number, from: THREE.Vector3) {
  const battery = tube < 0 ? null : batteryOf(f);
  if (!battery) return;
  const { machine } = f!;
  battery.muzzle(tube, from);
  battery.heading(tube, way);
  battery.shoot(tube);
  const { u } = machine.plan;
  const v = 7 * Math.sqrt(u);
  for (let i = 0; i < 12; i++) {
    const k = 0.35 + Math.random();
    stage.particles.emit(a.copy(from).addScaledVector(way, k * 0.5 * u), [way.x * v * k + (Math.random() - 0.5) * 2, 0.6 + Math.random() * 1.6, way.z * v * k + (Math.random() - 0.5) * 2], i % 4 ? { color: i % 2 ? '#b9ae9c' : '#5d5044', size: 0.4 * u, grow: 1.9 * u, opacity: 0.6, life: 1.1 + Math.random() } : { color: '#ff8a2a', power: 5, size: 0.35 * u, grow: 0.7 * u, heat: 1, life: 0.16 });
  }
  machine.rock(-way.x, -way.z, 0.09);
}
