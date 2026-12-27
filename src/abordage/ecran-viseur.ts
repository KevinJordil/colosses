import { calm } from '../settings';
import { allumer, faire, placer, regler } from './ecran-outils';
import type { Monde } from './monde';

const TRAITS = 'M-17 0H-7M7 0H17M0-17V-7M0 7V17';
const TOUCHE = 'M-6-6L-12-12M6-6L12-12M6 6L12 12M-6 6L-12 12';
/** Deux arcs de part et d'autre, du bas vers le haut. */
const ARCS = ['M-21.2 21.2A30 30 0 0 1 -21.2 -21.2', 'M21.2 21.2A30 30 0 0 0 21.2 -21.2'];

/** Le viseur : quatre traits fins et un point. La chaleur monte de chaque côté, c'est là qu'on regarde. */
export class Mire {
  readonly root = faire('mire', `<svg viewBox="-60 -60 120 120" aria-hidden="true" fill="none">
    <g class="chaleur">${ARCS.map((d) => `<path class="fond" d="${d}"/><path class="feu" d="${d}" pathLength="100" stroke-dasharray="0 200"/>`).join('')}</g>
    <g class="croix"><path d="${TRAITS}"/><circle class="point" r="1.3"/></g>
    <g class="touche"><path d="${TOUCHE}"/></g>
    <g class="bouclier"><path d="M-24-7V7M-28-4V4M24-7V7M28-4V4"/></g></svg>`);
  private feux = [...this.root.querySelectorAll<SVGElement>('.feu')];
  private croix = this.root.querySelector<SVGElement>('.croix')!;
  private touche = this.root.querySelector<SVGElement>('.touche')!;
  private bouclier = this.root.querySelector<SVGElement>('.bouclier')!;
  private recul = 0;
  private arc = '';
  private marque: Animation | null = null;
  private garde: Animation | null = null;
  constructor(private monde: Monde) {}

  tire() { this.recul = 1; }
  /** Une balle a porté ; plus fort quand l'homme tombe. */
  porte(mort: boolean) {
    // La touche d'une balle n'efface pas la marque d'un homme qui tombe.
    if (!mort && this.marque?.playState === 'running' && this.marque.id === 'mort') return;
    this.marque?.cancel();
    allumer(this.touche, 'mort', mort);
    this.marque = this.touche.animate(mort
      ? [{ opacity: 1, scale: calm() ? 1.2 : 1 }, { opacity: 1, scale: 1.25, offset: 0.3 }, { opacity: 0, scale: calm() ? 1.2 : 1.35 }]
      : [{ opacity: 1, scale: 0.92 }, { opacity: 1, scale: 1, offset: 0.55 }, { opacity: 0, scale: 1 }], { duration: mort ? 380 : 130, easing: 'ease-out' });
    this.marque.id = mort ? 'mort' : 'touche';
  }
  /** Ça ricoche : deux barres d'acier de part et d'autre. */
  tinte() { this.garde?.cancel(); this.garde = this.bouclier.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 420 }); }

  update(dt: number, actif: boolean) {
    const { root, monde } = this, { viseur, regle } = monde, k = regle.camps[0];
    if (root.hidden === actif) root.hidden = !actif;
    if (!actif) return;
    // Au doigt, le pouce couvre le viseur : on l'ouvre assez pour le voir autour.
    placer(root, viseur.x, viseur.y, viseur.doigt ? ' scale(1.9)' : '');
    this.recul = Math.max(0, this.recul - dt * 9);
    regler(this.croix, 'transform', `scale(${(1 + (calm() ? 0 : 0.34 * this.recul)).toFixed(2)})`);
    const arc = `${(k.chaud * 100).toFixed(1)} 200`;
    if (arc !== this.arc) { this.arc = arc; for (const f of this.feux) f.setAttribute('stroke-dasharray', arc); }
    allumer(root, 'tiede', k.chaud > 0.02);
    allumer(root, 'chaud', !k.bloque && k.chaud > 0.5);
    allumer(root, 'brule', !k.bloque && k.chaud > 0.78);
    allumer(root, 'bloque', k.bloque);
    // Pendant le cercle, on ne regarde que lui.
    allumer(root, 'efface', k.grappin.etat === 'tient');
    allumer(root, 'sur', !!viseur.cible && viseur.cible.quoi !== 'gros');
    allumer(root, 'dur', viseur.cible?.quoi === 'gros');
  }
}
