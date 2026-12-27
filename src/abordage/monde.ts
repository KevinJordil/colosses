import type * as THREE from 'three';
import type { Bank } from '../audio/bank';
import type { Particles } from '../particles';
import type { Abordage, Cible, Evenement } from './regle';

/** Ce que main.ts prête à chaque morceau. `regle` change à chaque partie : toujours la relire ici, ne jamais la garder. */
export interface Monde {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly soleil: THREE.DirectionalLight;
  /** Fumée, poussière, étincelles, flammes : le moteur de particules du jeu. */
  readonly fumee: Particles;
  /** Où écrire par-dessus l'image (sans prendre la souris ; un bouton remet `pointer-events: auto`). */
  readonly ecran: HTMLElement;
  readonly regle: Abordage;
  /** Secondes depuis l'ouverture de la page ; et secondes de jeu, ralenties quand on fige l'image. */
  readonly temps: number;
  readonly joue: boolean;
  /** Il joue tout seul : personne ne tient l'arme. */
  readonly auto?: boolean;
  /** La page d'essai demande combien on est, et dit qui a gagné. Dans la partie, le jeu s'en charge. */
  readonly cartes?: boolean;
  /** Le son du jeu : son contexte et ses sons gravés ; rien tant qu'il se tait. */
  readonly son?: () => { ctx: BaseAudioContext; bank: Bank } | null;
  /** Combien de corps peuvent rester par terre : moins sur un petit PC. */
  readonly corps?: () => number;
  /** Mon nom et le sien, au bout de la réglette. */
  readonly noms: [string, string];
  readonly viseur: Viseur;
  /** Les endroits que les morceaux se donnent entre eux, dans le monde. Chacun remplit les siens à chaque image. */
  readonly reperes: Reperes;
  /** Secousse de la caméra (0,1 : une balle ; 1 : une explosion). */
  secoue(force: number): void;
  /** Arrêt sur image, en secondes (0,03 à 0,12) : le coup porte. */
  fige(secondes: number): void;
  /** Les gestes, pour les boutons du téléphone. */
  grappin(): void;
  /** Nouvelle partie, depuis la page d'essai. */
  lance(gens: [number, number]): void;
}
export interface Viseur {
  /** En pixels dans la page. */
  x: number;
  y: number;
  /** Ce que la balle toucherait dans l'axe, et le point du monde visé. */
  cible: Cible | null;
  point: THREE.Vector3;
  doigt: boolean;
}
export interface Reperes {
  /** gens.ts : la poitrine du costaud de chaque camp, là où mord le crochet. */
  buste: [THREE.Vector3, THREE.Vector3];
  /** gens.ts : les pieds de chacun, là où on le voit (`Homme.i`), et ceux du costaud. C'est là qu'on vise. */
  pieds: [THREE.Vector3[], THREE.Vector3[]];
  gros: [THREE.Vector3, THREE.Vector3];
  /** poste.ts : le bout de mes tubes, le crochet de chaque camp, et le treuil à ma droite. */
  bouches: THREE.Vector3[];
  crochet: [THREE.Vector3, THREE.Vector3];
  treuil: THREE.Vector3;
}
export interface Morceau {
  /** Avant la première image. */
  prepare?(): Promise<void> | void;
  /** Nouvelle partie. */
  neuf?(): void;
  /** On n'est plus dans la salle. */
  quitte?(): void;
  /** À chaque image, après la règle. `dt` : secondes de jeu. Toujours avant le dessin. */
  update(dt: number): void;
  /** Ce qui vient d'arriver, dans l'ordre, juste avant `update`. */
  entend?(e: Evenement): void;
}
