/**
 * La plaque qui dit où l'on est et quoi faire. Une seule porte d'entrée : pour la brancher ailleurs
 * (`mode.say('abordage', title, line, …)` et `mode.clear('abordage')`), il n'y a que cette fonction à changer.
 */
const box = document.createElement('div');
box.id = 'deck-plate';
box.setAttribute('role', 'status');
box.innerHTML = '<b></b><span></span>';
box.hidden = true;

/** Sans titre, la plaque s'en va. */
export function plate(title: string, line = '') {
  if (!box.isConnected) document.body.append(box);
  box.hidden = !title;
  for (const [e, text] of [[box.children[0], title], [box.children[1], line]] as const) if (e.textContent !== text) e.textContent = text;
}
