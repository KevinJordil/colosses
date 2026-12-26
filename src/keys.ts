import { onOptions, options, spot, touch, type Layout } from './settings';
import './keys.css';

/**
 * Les touches dessinées à l'écran. Une touche est nommée par sa place (`KeyY`), comme le navigateur la donne ;
 * la lettre gravée dessus dépend du clavier : `KeyY` s'écrit Z en Suisse.
 */
const ENGRAVED: Record<Layout, Record<string, string>> = {
  qwertz: { KeyY: 'Z', KeyZ: 'Y', Escape: 'Esc' },
  azerty: { KeyQ: 'A', KeyW: 'Z', KeyA: 'Q', KeyZ: 'W' },
  qwerty: {},
};
const NAMED: Record<string, string> = { Space: 'Espace', ShiftLeft: 'Maj', Escape: 'Échap', Enter: 'Entrée' };
const CODES: Record<string, string> = { Espace: 'Space', Maj: 'ShiftLeft', Échap: 'Escape', Entrée: 'Enter' };

export const letter = (code: string) => ENGRAVED[options.keys][code] ?? NAMED[code] ?? code.replace(/^(?:Key|Digit)/, '');

const MOUSE = '<svg viewBox="0 0 14 20" aria-hidden="true"><path class="lit" d="M7 1H6a5 5 0 0 0-5 5v3h6z"/><path d="M1 9h12M7 1v8M6 1h2a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H6a5 5 0 0 1-5-5V6a5 5 0 0 1 5-5z"/></svg>';

function engrave(key: HTMLElement) {
  const code = key.dataset.key!;
  if (code === 'Clic' || code === 'ClicD') {
    key.innerHTML = MOUSE;
    key.classList.toggle('right', code === 'ClicD');
    key.setAttribute('aria-label', code === 'Clic' ? 'Clic' : 'Clic droit');
    return;
  }
  const text = letter(code);
  key.textContent = text;
  // Une lettre tient dans un carré, un mot demande une touche large.
  key.classList.toggle('wide', text.length > 1);
}

/** Une touche. `cap('KeyY')`, `cap('Space')`, `cap('Tab')`, `cap('Clic')`, ou la lettre quand elle ne change jamais : `cap('E')`. */
export function cap(name: string) {
  const key = document.createElement('kbd');
  key.dataset.key = CODES[name] ?? (/^[A-Z]$/.test(name) ? `Key${name}` : /^\d$/.test(name) ? `Digit${name}` : name);
  engrave(key);
  return key;
}

/** Au doigt, ces touches-là sont des boutons qui portent un nom. */
const BUTTONS: Record<string, string> = { ShiftLeft: 'Sprint', Space: 'Saut', KeyX: 'Plongée' };
/** La même phrase, en toutes lettres : là où on ne peut pas dessiner de touche. */
export const plain = (line: string) => line.replace(/(la touche )?\[(.+?)\]/g, (_, the: string | undefined, name: string) => {
  const code = CODES[name] ?? name;
  return touch() ? `le bouton ${BUTTONS[code] ?? name}` : `${the ?? ''}${letter(code)}`;
});
/** Une phrase où `[E]`, `[KeyY]` ou `[Espace]` devient une touche. */
export const keyline = (line: string) => line.split(/\[(.+?)\]/).map((bit, i) => (i % 2 ? cap(bit) : bit));

/** Les quatre touches pour conduire, posées comme sur le clavier. */
export function steering() {
  const box = document.createElement('span');
  box.className = 'steer';
  box.append(...['KeyW', 'KeyA', 'KeyS', 'KeyD'].map(cap));
  return box;
}

// Celles d'index.html, puis toutes, à chaque changement de clavier.
onOptions(() => document.querySelectorAll<HTMLElement>('kbd[data-key]').forEach(engrave));

const each = (code: string, down: boolean) => {
  const name = code.replace('Numpad', 'Digit');
  document.querySelectorAll(`kbd[data-key="${CSS.escape(name)}"]`).forEach((k) => k.classList.toggle('down', down));
};
// La touche s'enfonce à l'écran avec la vraie. Et sa lettre nous apprend quel clavier on a sous les doigts.
addEventListener('keydown', (e) => {
  if (e.isTrusted && !e.ctrlKey && !e.altKey && !e.metaKey) spot(e.code, e.key);
  if (!e.repeat) each(e.code, true);
}, true);
addEventListener('keyup', (e) => each(e.code, false), true);
addEventListener('blur', () => document.querySelectorAll('kbd.down').forEach((k) => k.classList.remove('down')));
