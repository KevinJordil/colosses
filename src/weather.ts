import * as THREE from 'three';
import { air } from './materials';

const smooth = THREE.MathUtils.smoothstep;
const CYCLE = 160;

/**
 * Force de la tempête à un instant donné. Fonction pure du temps :
 * tous les joueurs verront la même au même moment.
 */
export function stormAt(time: number): number {
  const t = time % CYCLE;
  // La partie commence par temps clair : on apprend d'abord à lire le sable.
  return smooth(t, 95, 116) - smooth(t, 136, CYCLE);
}

const CALM = new THREE.Color('#8d6f50');
const STORM = new THREE.Color('#8c5a30');

export function applyWeather(time: number, storm: number) {
  air.uTime.value = time;
  air.uStorm.value = storm;
  air.uDensity.value = THREE.MathUtils.lerp(0.00066, 0.0105, storm);
  air.uHaze.value.lerpColors(CALM, STORM, storm);
}
