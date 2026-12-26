import { cap, keyline } from './keys';
import { calm } from './settings';
import './modes.css';

/** Comment on sort d'un mode : la touche, ce qu'elle fait, et le geste si on touche la plaque du doigt. */
export interface Exit {
  key: string;
  text: string;
  go: () => void;
}

const el = (tag: string, id = '') => Object.assign(document.createElement(tag), id ? { id } : {});

/**
 * La plaque de mode : quand le jeu change de vue ou de règles, elle dit où l'on est, ce que fait la machine pendant ce temps, et par où l'on sort.
 * Une seule à la fois, en bas de l'écran, tant que le mode dure.
 *
 *   mode.say('poste', 'Au poste de tir', 'Ta machine continue toute seule', { key: 'ClicD', text: 'Reprendre le volant', go: () => stand() });
 *   mode.line('poste', 'Ta machine tourne autour de Gros Zinc');
 *   mode.flash('Personne au volant. [ClicD] pour conduire');
 *   mode.clear('poste');
 */
class Mode {
  private box = el('div', 'mode');
  private title = el('b');
  private text = el('span');
  private out = el('button') as HTMLButtonElement;
  private warning = el('p', 'mode-flash');
  private exit: Exit | null = null;
  private timer = 0;
  /** Le mode en cours, ou rien. */
  id = '';

  constructor() {
    const words = el('div');
    words.append(this.title, this.text);
    this.out.type = 'button';
    this.out.addEventListener('click', () => this.exit?.go());
    this.box.append(words, this.out);
    this.box.setAttribute('role', 'status');
    this.box.hidden = this.warning.hidden = true;
    this.warning.setAttribute('role', 'alert');
    document.body.append(this.box, this.warning);
  }

  /** Entre dans un mode, ou change ce que dit sa plaque. */
  say(id: string, title: string, line: string, exit: Exit) {
    const fresh = this.id !== id;
    this.id = id;
    this.exit = exit;
    this.title.textContent = title;
    this.text.textContent = line;
    this.out.replaceChildren(cap(exit.key), exit.text);
    this.box.hidden = false;
    document.body.dataset.mode = id;
    if (fresh && !calm()) this.box.animate([{ translate: '0 40px', opacity: 0 }, {}], { duration: 260, easing: 'ease-out' });
  }

  /** Ne change que la phrase : ce que fait la machine en ce moment. */
  line(id: string, line: string) {
    if (this.id === id && this.text.textContent !== line) this.text.textContent = line;
  }

  /** On vient d'appuyer sur une touche qui ne sert à rien ici : on le dit, au lieu de se taire. `[X]` dessine une touche. */
  flash(line: string) {
    const { warning, box } = this;
    warning.replaceChildren(...keyline(line));
    warning.hidden = false;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (warning.hidden = true), 1800);
    if (calm()) return;
    for (const a of box.getAnimations()) a.cancel();
    box.animate([{ filter: 'brightness(2)' }, { filter: 'none' }], { duration: 320 });
  }

  /** Sort du mode. Sans effet si un autre a pris la place. */
  clear(id: string) {
    if (this.id !== id) return;
    this.id = '';
    this.exit = null;
    this.box.hidden = this.warning.hidden = true;
    delete document.body.dataset.mode;
  }
}
export const mode = new Mode();
