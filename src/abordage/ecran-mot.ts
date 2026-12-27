import { calm } from '../settings';
import { borne, faire, placer, type Point } from './ecran-outils';

export type Ton = 'bon' | 'mal' | 'mat' | 'vif';
/** Un seul mot à la fois sur l'image, et le plus important gagne. Il se pose en haut, ou à côté de ce dont il parle. */
export class Mot {
  readonly root = faire('mot');
  private reste = 0;
  private rang = 0;
  private large = 0;
  private haut = 0;
  private lieu: (() => Point) | null = null;
  constructor(private vue: { w: number; h: number }) { this.root.hidden = true; }

  dis(texte: string, ton: Ton, rang: number, lieu: (() => Point) | null = null, dure = 1.2) {
    if (this.reste > 0 && rang < this.rang) return false;
    const { root } = this;
    root.textContent = texte;
    root.className = `mot ${ton}${lieu ? ' pres' : ''}`;
    root.hidden = false;
    [this.reste, this.rang, this.lieu] = [dure, rang, lieu];
    [this.large, this.haut] = [root.offsetWidth, root.offsetHeight];
    this.pose();
    for (const a of root.getAnimations()) a.cancel();
    root.animate(calm() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, scale: 1.35 }, { opacity: 1, scale: 0.97, offset: 0.7 }, { opacity: 1, scale: 1 }], { duration: 130, easing: 'ease-out' });
    return true;
  }
  /** Le mot s'en va tout de suite, sauf s'il compte plus que `rang`. */
  tais(rang = 9) { if (this.reste > 0 && this.rang <= rang) { this.reste = 0; this.root.hidden = true; } }
  get occupe() { return this.reste > 0 ? this.rang : 0; }

  private pose() {
    const { vue, large, haut, lieu } = this, at = lieu?.();
    const x = at ? borne(at.x, large / 2 + 10, vue.w - large / 2 - 10) : vue.w / 2;
    placer(this.root, x - large / 2, at ? borne(at.y - haut, 74, vue.h - haut - 8) : Math.min(76, vue.h * 0.11));
  }
  update(dt: number) {
    if (this.reste <= 0) return;
    if ((this.reste -= dt) <= 0) { this.root.hidden = true; return; }
    if (this.lieu) this.pose();
    this.root.style.opacity = this.reste < 0.15 ? (this.reste / 0.15).toFixed(2) : '';
  }
}
