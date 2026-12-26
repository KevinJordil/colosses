import type { Fighter } from '../arena';
import './gauge.css';

/** Ce que vaut un cran, en points de coque : le même pour toutes les machines. Cinq crans, c'est à peu près une petite machine neuve. */
const NOTCH = 20;
/** Le bout de coque qu'on vient de perdre reste rouge tant de secondes, puis se vide à cette vitesse (part de coque par seconde). */
const EMBER = 0.5;
const DRAIN = 0.55;

export const notches = (f: Fighter) => Math.max(3, Math.round(f.sturdy / NOTCH));

/**
 * Une vie, en crans d'émail derrière une vitre. La mienne et celle des autres sont le même objet, et un cran vaut partout pareil :
 * une grosse machine a une longue jauge, une petite une courte. Le rouge peint à gauche, c'est la zone où l'on tombe à genoux.
 */
export class Gauge {
  readonly root = document.createElement('div');
  private life = document.createElement('i');
  private gone = document.createElement('i');
  private stake = document.createElement('i');
  private glass = document.createElement('i');
  private share = 1;
  private shown = 1;
  private hot = 0;
  private drawn = '';

  constructor() {
    this.root.className = 'jauge';
    [this.life.className, this.gone.className, this.stake.className, this.glass.className] = ['life', 'gone', 'stake', 'glass'];
    this.root.append(this.gone, this.life, this.stake, this.glass);
  }

  /** Une autre machine, ou une neuve : rien à faire couler. */
  reset(share = 1) {
    this.share = this.shown = share;
    this.hot = 0;
  }

  /**
   * `share` : ce qui reste. `n` crans de `px` pixels. `stake` : la part qui partirait si ça tape maintenant.
   * `worn` : où en est son blindage, de 0 à 1 ; la vitre se fend, et casse quand il est ouvert.
   */
  update(dt: number, share: number, n: number, px: number, stake = 0, worn = 0, open = false) {
    if (share < this.share - 1e-4) this.hot = EMBER;
    this.share = share;
    if ((this.hot -= dt) <= 0) this.shown = Math.max(share, this.shown - DRAIN * dt);
    if (this.shown < share) this.shown = share;
    const crack = open ? 4 : worn > 0.8 ? 3 : worn > 0.5 ? 2 : worn > 0.22 ? 1 : 0;
    const danger = Math.min(stake, share);
    const state = [(share * 1000) | 0, (this.shown * 1000) | 0, n, px, (danger * 500) | 0, crack, this.hot > 0].join();
    if (state === this.drawn) return;
    this.drawn = state;
    const { style } = this.root;
    const wide = n * px;
    style.setProperty('--c', `${px}px`);
    style.setProperty('--w', `${wide}px`);
    this.life.style.width = `${(share * wide).toFixed(1)}px`;
    this.gone.style.width = `${(this.shown * wide).toFixed(1)}px`;
    this.stake.style.left = `${((share - danger) * wide).toFixed(1)}px`;
    // Même une égratignure annoncée doit se voir.
    this.stake.style.width = danger > 0 ? `${Math.max(3, danger * wide).toFixed(1)}px` : '0';
    this.gone.classList.toggle('hot', this.hot > 0);
    this.glass.dataset.crack = String(crack);
  }
}
