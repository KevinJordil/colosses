import { keyline } from '../keys';
import { STEPS } from './goal';

/** La plaque qui dit où l'on en est et quoi faire maintenant : le chemin pour gagner, puis l'étape en cours. */
const box = document.createElement('div');
box.id = 'deck-plate';
box.setAttribute('role', 'status');
box.innerHTML = `<ol>${STEPS.map((s) => `<li>${s}</li>`).join('')}</ol><b></b><span></span>`;
box.hidden = true;
const [list, head, text] = [...box.children] as HTMLElement[];
let written = '';

/** Sans titre, la plaque s'en va. `step` : l'étape en cours, de 1 à 4 ; 0 quand autre chose presse. */
export function plate(title: string, line = '', step = 0, alarm = false) {
  if (!box.isConnected) document.body.append(box);
  box.hidden = !title;
  const said = `${title}|${line}|${step}|${alarm}`;
  if (said === written) return;
  written = said;
  head.textContent = title;
  text.replaceChildren(...keyline(line));
  box.classList.toggle('alarm', alarm);
  [...list.children].forEach((li, i) => (li.className = i + 1 === step ? 'now' : i + 1 < step ? 'done' : ''));
}
