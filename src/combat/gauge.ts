import type { Fighter } from '../arena';
import { PLATES, SPLIT } from './armour';
import { calm } from '../settings';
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
  /** Les trois plaques de blindage, sous la vie. */
  private mail = document.createElement('div');
  private plates = Array.from({ length: PLATES }, () => document.createElement('i'));
  private had = PLATES;
  private share = 1;
  private shown = 1;
  private hot = 0;
  private drawn = '';

  constructor() {
    this.root.className = 'jauge';
    [this.life.className, this.gone.className, this.stake.className, this.glass.className] = ['life', 'gone', 'stake', 'glass'];
    this.mail.className = 'mail';
    this.mail.append(...this.plates);
    this.root.append(this.gone, this.life, this.stake, this.glass, this.mail);
  }

  /** Une autre machine, ou une neuve : rien à faire couler. */
  reset(share = 1) {
    this.share = this.shown = share;
    this.hot = 0;
  }

  /**
   * `share` : ce qui reste. `n` crans de `px` pixels. `stake` : la part qui partirait si ça tape maintenant.
   * `plates` : ses plaques, de 0 à 3. `open` : secondes pendant lesquelles elle reste ouverte ; le temps qui reste brûle à leur place.
   */
  update(dt: number, share: number, n: number, px: number, stake = 0, plates: number = PLATES, open = 0) {
    if (share < this.share - 1e-4) this.hot = EMBER;
    this.share = share;
    if ((this.hot -= dt) <= 0) this.shown = Math.max(share, this.shown - DRAIN * dt);
    if (this.shown < share) this.shown = share;
    const danger = Math.min(stake, share);
    const state = [(share * 1000) | 0, (this.shown * 1000) | 0, n, px, (danger * 500) | 0, (plates * 20) | 0, (open * 20) | 0, this.hot > 0].join();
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
    this.root.classList.toggle('open', open > 0);
    this.mail.style.setProperty('--left', `${((open / SPLIT.lasts) * 100).toFixed(1)}%`);
    this.plates.forEach((p, i) => {
      const k = Math.max(0, Math.min(1, plates - i));
      p.style.setProperty('--k', `${Math.round(k * 100)}%`);
      // Une plaque qui saute se voit partir.
      if (!k && this.had > i && !calm()) p.animate([{ background: '#fff2d0', translate: '0 0', opacity: 1 }, { background: '#ff7a24', translate: '0 9px', opacity: 0 }], { duration: 420, easing: 'ease-in' });
    });
    this.had = plates;
  }
}
