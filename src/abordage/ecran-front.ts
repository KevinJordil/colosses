import { calm } from '../settings';
import { allumer, borne, faire, regler } from './ecran-outils';

/** Où une porte commence à céder, et où elle tient de nouveau. */
const CEDE = [0.65, 0.55];

/** La seule réglette : mon camp à gauche, le sien à droite, et l'aiguille que tout le monde pousse. */
export class Front {
  readonly root = faire('front', '<span class="nom moi"></span><div class="rail"><div class="lui"></div><div class="moi"><i></i></div><div class="grave"></div><b><i class="va"></i><i class="vient"></i></b></div><span class="nom lui"></span>');
  /** Le bord de l'image, quand ça va mal. */
  readonly voile = faire('voile');
  private rail = this.root.querySelector<HTMLElement>('.rail')!;
  private moi = this.root.querySelector<HTMLElement>('.rail .moi i')!;
  private curseur = this.root.querySelector<HTMLElement>('b')!;
  private portes = [...this.root.querySelectorAll<HTMLElement>('.nom')];
  private large = 1;
  private vu = 0;
  private elan = 0;
  private avant = 0;
  private devant = 0;
  private flash = 0;
  /** Quelle porte cède : 0 la mienne, 1 la sienne. */
  cede: 0 | 1 | null = null;

  mesure() { this.large = this.rail.clientWidth; }
  nomme(noms: [string, string]) { this.portes.forEach((p, i) => (p.textContent = noms[i])); }
  neuf() { this.vu = this.elan = this.avant = this.devant = this.flash = 0; this.cede = null; for (const p of this.portes) allumer(p, 'cede', false); }
  /** Un coup dur : le bord de l'image rougeoie un instant. */
  encaisse(force: number) { this.flash = Math.max(this.flash, force); }

  /** Renvoie la porte qui vient de se mettre à céder. */
  update(dt: number, front: number, t: number) {
    // Une vitesse lissée : la flèche dit qui pousse, même quand le curseur bouge à peine.
    if (dt > 0) this.elan += ((front - this.avant) / dt - this.elan) * Math.min(1, dt * 3.5);
    this.avant = front;
    this.vu += (front - this.vu) * Math.min(1, dt * 11);
    const k = borne(this.vu * 0.5 + 0.5, 0.02, 0.98);
    regler(this.curseur, 'transform', `translate3d(${(k * this.large).toFixed(1)}px, 0, 0)`);
    regler(this.moi, 'transform', `translate3d(${((k - 1) * this.large).toFixed(1)}px, 0, 0)`);
    allumer(this.curseur, 'va', this.elan > 0.006);
    allumer(this.curseur, 'vient', this.elan < -0.006);
    // Ça bascule : le curseur donne un coup.
    const devant = Math.abs(front) < 0.05 ? this.devant : Math.sign(front);
    if (devant !== this.devant) { if (this.devant) this.cogne(); this.devant = devant; }

    const loin = Math.abs(front), qui = front < 0 ? 0 : 1;
    let vient: 0 | 1 | null = null;
    if (this.cede === null ? loin > CEDE[0] : qui !== this.cede || loin < CEDE[1]) {
      this.cede = loin > CEDE[0] ? qui : null;
      vient = this.cede;
      allumer(this.portes[0], 'cede', this.cede === 0);
      allumer(this.portes[1], 'cede', this.cede === 1);
    }
    this.flash = Math.max(0, this.flash - dt * 1.7);
    const mal = borne((-front - 0.5) / 0.3);
    const bat = calm() ? 1 : 0.88 + 0.12 * Math.sin(t * (6 + 5 * mal));
    regler(this.voile, 'opacity', Math.max(mal * bat, this.flash).toFixed(2));
    return vient;
  }
  cogne() { if (!calm()) this.curseur.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(2.2)' }, { filter: 'brightness(1)' }], { duration: 320, easing: 'ease-out' }); }
}
