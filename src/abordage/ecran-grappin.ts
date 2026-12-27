import { cap } from '../keys';
import { calm } from '../settings';
import { allumer, cacher, CROC, faire, placer, projeter, regler, type Point } from './ecran-outils';
import type { Monde } from './monde';
import { M } from './plan';
import { REGLE } from './regle';

const TOUR = '<svg class="tour" viewBox="0 0 100 100" aria-hidden="true"><circle r="46" cx="50" cy="50"/><circle class="monte" r="46" cx="50" cy="50" pathLength="100" stroke-dasharray="0 100"/></svg>';
/** Le grand cercle, en rayons de l'anneau fixe : d'où il part. Il entre dans la bande claire juste quand il faut cliquer. */
const LOIN = 1.9;
const R = 46;
const BANDE = R * (1 + (LOIN * REGLE.pile) / REGLE.cercle);

/**
 * Tout ce qui parle du grappin. Une seule question à chaque instant : puis-je le lancer ? La réponse est au même dessin partout,
 * laiton allumé ou fer éteint : sous le treuil, sur le costaud, et sur le bouton du téléphone.
 */
export class Prises {
  /** Sous le treuil. */
  readonly plaque = faire('treuil', '<span class="calme">Prêt</span><span class="oui">Clic droit</span><span class="non">Il revient</span><i></i>');
  /** Au doigt. */
  readonly bouton = faire('croc', `${TOUR}<span>${CROC}</span>`, 'button') as HTMLButtonElement;
  /** Sur le costaud d'en face. */
  readonly proie = faire('proie', `<div class="tete"><span class="rond">${TOUR}${CROC}</span><span class="dit"><strong>Costaud !</strong><em>Clic droit</em></span></div><svg class="bec" viewBox="0 0 20 12" aria-hidden="true"><path d="M2 1h16l-8 10z"/></svg>`);
  /** Sur le mien, quand il est pris. */
  readonly pris = faire('pris', CROC);
  readonly cercle = faire('cercle', `<svg viewBox="-150 -150 300 300" aria-hidden="true" fill="none"><circle class="bande" r="${((R + BANDE) / 2).toFixed(1)}" stroke-width="${(BANDE - R).toFixed(1)}"/><circle class="bord" r="${R}"/><circle class="bord" r="${BANDE.toFixed(1)}"/><g class="ferme"><circle class="noir" r="${R}"/><circle class="clair" r="${R}"/></g></svg>`);
  private ferme = this.cercle.querySelector<SVGElement>('.ferme')!;
  private montes = [this.bouton, this.proie].map((el) => ({ el: el.querySelector<SVGElement>('.monte')!, vu: '' }));
  private trait = this.plaque.querySelector<HTMLElement>('i')!;
  private at: Point = { x: 0, y: 0 };
  /** Où est le cercle : le mot « Tire ! » s'y accroche. */
  readonly centre: Point = { x: 0, y: 0 };
  readonly sousTreuil: Point = { x: 0, y: 0 };
  /** Secondes pendant lesquelles le repère du costaud parle. */
  private parle = 0;
  /** Le cercle qui finit : réussi, raté. */
  private fin = 0;
  private use = false;
  /** Après un raté, le repère laisse la place au mot. */
  private muet = 0;

  constructor(private monde: Monde, private vue: { w: number; h: number }) {
    this.plaque.prepend(cap('ClicD'));
    this.proie.querySelector('em')!.before(cap('ClicD'));
    this.cercle.append(cap('ClicD'));
    this.bouton.type = 'button';
    this.bouton.setAttribute('aria-label', 'Grappin');
    // À l'appui, pas au relâchement ; et l'autre pouce continue de tirer.
    this.bouton.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); monde.grappin(); });
    this.bouton.addEventListener('click', (e) => { if (!e.detail) monde.grappin(); });
    this.neuf();
  }
  neuf() {
    this.parle = this.fin = this.muet = 0;
    for (const el of [this.proie, this.pris, this.cercle]) el.hidden = true;
    this.neufCercle();
  }

  /** Le repère du costaud dit la touche, un instant. */
  invite(dure = 1.2) {
    if (this.monde.regle.camps[0].grappin.etat !== 'pret') return false;
    this.parle = dure;
    return true;
  }
  /** Les premières fois, on le nomme. */
  annonce() { this.proie.classList.add('neuf'); }
  tait() { this.parle = 0; }
  get parlant() { return this.parle > 0; }
  /** Une balle vient de ricocher sur lui. */
  sonne() { if (!calm()) this.proie.firstElementChild!.animate([{ scale: 1.22 }, { scale: 1 }], { duration: 160, easing: 'ease-out' }); }
  /** Non : ça tremble, et rien d'autre. */
  refuse() {
    const el = this.monde.viseur.doigt ? this.bouton : this.plaque;
    allumer(el, 'refus', true);
    el.animate(calm() ? [{ opacity: 0.5 }, { opacity: 1 }] : [0, -7, 7, -5, 5, -2, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 280 }).onfinish = () => allumer(el, 'refus', false);
  }
  finit(bien: boolean) {
    this.fin = bien ? 0.45 : 0.3;
    this.use = true;
    this.muet = 0.8;
    this.cercle.className = `cercle ${bien ? 'bien' : 'rate'}`;
    this.cercle.hidden = false;
    this.cercle.firstElementChild!.animate(bien
      ? [{ opacity: 1, scale: 1 }, { opacity: 0, scale: calm() ? 1 : 1.9 }]
      : [{ opacity: 0.7, translate: '0 0' }, { opacity: 0, translate: calm() ? '0 0' : '0 16px' }], { duration: bien ? 430 : 280, easing: 'ease-out', fill: 'forwards' });
  }

  /** Vrai pendant l'instant où il faut cliquer. */
  update(dt: number, actif: boolean): boolean {
    const { monde, vue, at } = this, { regle, reperes, viseur } = monde;
    const g = regle.camps[0].grappin, gros = regle.camps[1].gros;
    const pret = g.etat === 'pret', monte = g.etat === 'remonte', part = pret ? 1 : monte ? g.t / g.dure : 0;
    const tient = g.etat === 'tient', pile = tient && g.dure - g.t < REGLE.pile;

    // Sous le treuil. Pas encore de treuil dans le décor : en bas à droite.
    // Personne en face : jamais de costaud à prendre, rien à dire.
    const vide = regle.camps[1].seul;
    cacher(this.plaque, !actif || vide || viseur.doigt || tient || g.etat === 'vole' || g.etat === 'arrache');
    if (reperes.treuil.lengthSq()) projeter(monde, reperes.treuil, 0, vue, 0, at), at.x += 60, at.y += 74; else [at.x, at.y] = [vue.w - 120, vue.h - 70];
    this.sousTreuil.x = Math.min(vue.w - 84, Math.max(84, at.x)); this.sousTreuil.y = Math.min(vue.h - 56, at.y);
    if (viseur.doigt) [this.sousTreuil.x, this.sousTreuil.y] = [vue.w - 62, vue.h - 120];
    else placer(this.plaque, this.sousTreuil.x, this.sousTreuil.y);
    allumer(this.plaque, 'pret', pret);
    allumer(this.plaque, 'appelle', pret && !!gros);
    regler(this.trait, 'transform', `scaleX(${part.toFixed(2)})`);

    cacher(this.bouton, !actif || vide || !viseur.doigt);
    allumer(this.bouton, 'pret', pret);
    allumer(this.bouton, 'appelle', pret && !!gros);
    allumer(this.bouton, 'pile', pile);
    const tour = `${(part * 100).toFixed(0)} 100`;
    for (const m of this.montes) if (m.vu !== tour) m.el.setAttribute('stroke-dasharray', (m.vu = tour));

    // Sur le costaud, tant que mon crochet n'est pas parti vers lui.
    this.parle = Math.max(0, this.parle - dt);
    if (!this.parle) allumer(this.proie, 'neuf', false);
    this.muet = Math.max(0, this.muet - dt);
    const vu = actif && !!gros && (pret || monte) && !this.muet;
    cacher(this.proie, !vu);
    if (vu) {
      projeter(monde, reperes.buste[1], M * 0.72, vue, 26, at);
      placer(this.proie, at.x, Math.max(96, at.y));
      allumer(this.proie, 'gauche', at.x > vue.w - 330 && at.x > vue.w / 2);
      allumer(this.proie, 'pret', pret);
      allumer(this.proie, 'parle', pret && this.parle > 0);
    }
    const mien = regle.camps[0].gros;
    cacher(this.pris, !(actif && mien?.pris));
    if (actif && mien?.pris) { projeter(monde, reperes.buste[0], 0.2, vue, 50, at); placer(this.pris, at.x, at.y); }

    this.fin = Math.max(0, this.fin - dt);
    cacher(this.cercle, !actif || !(tient || this.fin));
    if (tient && actif) {
      if (this.use) this.neufCercle();
      projeter(monde, reperes.buste[1], 0, vue, 70, this.centre);
      placer(this.cercle, this.centre.x, this.centre.y);
      regler(this.ferme, 'transform', `scale(${(1 + (LOIN * Math.max(0, g.dure - g.t)) / g.dure).toFixed(3)})`);
      allumer(this.cercle, 'pile', pile);
    }
    return pile;
  }
  private neufCercle() { this.fin = 0; this.use = false; this.cercle.className = 'cercle'; for (const a of this.cercle.firstElementChild!.getAnimations()) a.cancel(); }
}
