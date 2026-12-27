import { cap } from '../keys';
import { CROC, DOIGT, faire, PORTE } from './ecran-outils';

/** Combien on est, de chaque côté. Zéro : seul à sa sulfateuse. */
const NOUS: [number, string][] = [[0, 'personne'], [4, '4'], [6, '6'], [14, '14']], EUX = NOUS;

/** Avant et après : le jeu tourne derrière, les mots se tiennent sur le côté. */
export class Cartes {
  readonly root = faire('cartes');
  private debut = faire('carte', `<h1>À l’abordage</h1><ul>
    <li class="souris" data-cap="Clic"><span>Clic gauche : tirer</span></li><li class="souris" data-cap="ClicD"><span>Clic droit : le grappin, sur le costaud</span></li>
    <li class="pouce"><i>${DOIGT}</i><span>Appuie et glisse : tirer</span></li><li class="pouce"><i>${CROC}</i><span>Le crochet : sur le costaud</span></li>
    <li><i class="porte lui">${PORTE}</i><span>Pousse jusqu’à sa porte</span></li></ul>`);
  private fin = faire('carte', '<h1></h1><p></p>');
  private boutons = ['Attaquer', 'Encore'].map((texte) => { const b = faire('gros', texte, 'button') as HTMLButtonElement; b.type = 'button'; b.onclick = () => this.part(this.nous, this.eux); return b; });
  private choix = faire('choix');
  private nous = 6;
  private eux = 6;
  private depuis = 0;

  constructor(private part: (nous: number, eux: number) => void) {
    for (const li of this.debut.querySelectorAll<HTMLElement>('[data-cap]')) li.prepend(cap(li.dataset.cap!));
    for (const [qui, titre, liste] of [['nous', 'Nous', NOUS], ['eux', 'Eux', EUX]] as const) {
      const rang = faire('eux', `<legend>${titre}</legend>`, 'fieldset');
      for (const [n, texte] of liste) {
        const b = faire('', texte, 'button') as HTMLButtonElement;
        b.type = 'button';
        b.onclick = () => { this[qui] = n; this.coche(); };
        [b.dataset.n, b.dataset.qui] = [String(n), qui];
        rang.append(b);
      }
      this.choix.append(rang);
    }
    this.coche();
    this.boutons[0].id = 'depart';
    this.debut.append(this.choix, this.boutons[0]);
    this.root.append(this.debut, this.fin);
    this.root.hidden = true;
    addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat && !this.root.hidden && performance.now() - this.depuis > 500 && !(e.target instanceof HTMLButtonElement)) this.part(this.nous, this.eux); });
  }
  private coche() { for (const b of this.choix.querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === this[b.dataset.qui as 'nous' | 'eux'])); }
  private montre(carte: HTMLElement) {
    this.debut.hidden = carte !== this.debut; this.fin.hidden = carte !== this.fin;
    this.root.hidden = false; this.depuis = performance.now();
  }
  ouvre() { this.montre(this.debut); }
  /** `tenu` : fini au bout du temps, pas à la porte. */
  finis(gagne: boolean, couches: number, arraches: number, tenu: boolean) {
    this.fin.querySelector('h1')!.textContent = tenu ? (gagne ? 'Tu as tenu !' : 'Il a tenu…') : gagne ? 'Porte enfoncée !' : 'Ta porte a lâché…';
    this.fin.querySelector('p')!.innerHTML = `<b>${couches}</b> ${couches > 1 ? 'hommes couchés' : 'homme couché'} <b>${arraches}</b> ${arraches > 1 ? 'costauds arrachés' : 'costaud arraché'}`;
    this.fin.append(this.choix, this.boutons[1]);
    this.root.classList.toggle('perdu', !gagne);
    this.montre(this.fin);
  }
  ferme() { this.root.hidden = true; }
}
