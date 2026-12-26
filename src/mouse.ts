import { touch } from './settings';

/**
 * La souris prise par le jeu : on la bouge, on regarde. Elle est rendue dès qu'il y a quelque chose à cliquer (menu, carte, résultat),
 * et reprise toute seule après. Le navigateur a le dernier mot : s'il refuse, tout se joue encore au curseur.
 */
export class Mouse {
  /** C'est nous qui l'avons rendue : on a le droit de la reprendre sans clic. */
  private ours = true;
  private wait = 0;
  /** Le navigateur a déjà dit oui, au moins une fois. */
  granted = false;
  private refused = 0;

  /** `wanted` : le jeu en a besoin maintenant. `lost` : le joueur l'a reprise avec Échap. */
  constructor(private canvas: HTMLCanvasElement, private wanted: () => boolean, lost: () => void) {
    document.addEventListener('pointerlockchange', () => {
      if (this.held) {
        this.granted = true;
        this.refused = 0;
        this.ours = false;
        return;
      }
      // On regarde un instant plus tard : changer de fenêtre la rend aussi, et là on n'ouvre rien.
      if (!this.ours) setTimeout(() => !this.held && document.hasFocus() && this.wanted() && lost());
    });
  }

  get held() {
    return document.pointerLockElement === this.canvas;
  }
  /** Le jeu la voudrait, et il faut un clic du joueur pour l'avoir. */
  get idle() {
    return !this.held && !this.denied && this.wanted();
  }
  /** Ce navigateur ne la donne pas. */
  get denied() {
    return touch() || this.refused > 3;
  }

  take() {
    if (this.held || this.denied) return;
    this.wait = 0.6;
    const asked = this.canvas.requestPointerLock() as Promise<void> | undefined;
    asked?.catch(() => {
      // Juste après Échap, il fait patienter une seconde : ce n'est pas un refus.
      if (!this.granted) this.refused++;
    });
  }
  free() {
    if (!this.held) return;
    this.ours = true;
    document.exitPointerLock();
  }

  update(dt: number) {
    this.wait -= dt;
    if (!this.wanted()) return this.free();
    if (this.held || this.wait > 0 || this.denied || !document.hasFocus()) return;
    // Sans geste récent du joueur, la demande serait refusée : on n'essaie même pas.
    if (this.ours && this.granted || navigator.userActivation?.isActive) this.take();
  }
}
