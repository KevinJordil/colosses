import type * as THREE from 'three';
import type { Arena, Fighter } from './arena';
import type { Hud } from './hud';
import type { Landmarks } from './landmarks';
import type { Ore } from './ore';
import type { Particles } from './particles';
import type { Chunks } from './sifter';
import type { Sites } from './sites';
import type { Terrain } from './terrain';

/** Ce que main prête aux modules (combat, équipage, robots, réseau). Rien n'y est à garder : tout change à chaque partie. */
export interface Stage {
  readonly arena: Arena;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly terrain: Terrain;
  readonly ore: Ore;
  readonly sites: Sites;
  readonly landmarks: Landmarks;
  readonly particles: Particles;
  readonly chunks: Chunks;
  readonly hud: Hud;
  /** Secondes depuis le début de la partie, les mêmes pour tous. */
  readonly time: number;
  /** De 0 à 1. */
  readonly storm: number;
  /** Écran de choix ouvert : la partie n'a pas commencé. */
  readonly choosing: boolean;
  dust(p: THREE.Vector3, amount: number, size: number, speed: number, color?: string): void;
  /** Secousse d'écran, déjà atténuée avec la distance à la caméra. */
  shake(force: number, at?: THREE.Vector3): void;
  /** À appeler après avoir changé les pièces ou le corps d'une machine simulée ici : écran, obstacles, et les autres joueurs. */
  changed(f: Fighter): void;
}

/** Un module de jeu. `begin` à chaque nouvelle partie, `update` à chaque image de jeu. */
export interface Part {
  begin(): void;
  update(dt: number): void;
}
