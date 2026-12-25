import './mine.css';
import type { Fighter } from './arena';
import { keyed } from './cards';
import { PATHS, pathOf, shapePath, STEPS, tierOf, type PathId } from './paths';
import { piecePhoto } from './photos';
import { pieceName, type PieceId } from './pieces';
import { cap } from './keys';
import { touch } from './settings';
import { SHAPES, type ShapeId } from './shapes/kinds';
import { emblem, identity, pieceSays, readings } from './voies';

const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};

/** Une pièce : sa photo, son nom, sa phrase. */
function item(id: PieceId | ShapeId, name: string, says: string, me: Fighter, word?: string) {
  const li = el('li');
  const box = el('div');
  const line = el('p');
  line.append(...keyed(says, word));
  box.append(el('b', '', name), line);
  li.append(piecePhoto(id, me.base, true), box);
  return li;
}

/** Une voie : son mât à trois paliers, puis les pièces qui la font monter. */
function lane(path: PathId, count: number, main: boolean, list: HTMLElement[]) {
  const { name, tag, color, tiers } = PATHS[path];
  const box = el('section', `lane${main ? ' main' : ''}${count ? '' : ' empty'}`);
  box.style.setProperty('--voie', color);
  box.style.setProperty('--grow', String(1 + Math.max(0, list.length - 1) * 0.4));
  const head = el('header');
  const title = el('div');
  title.append(el('b', '', name), el('small', '', tag));
  head.append(emblem(path), title, el('i', 'count', String(count)));
  const mast = el('ol', 'mast');
  const rank = tierOf(count);
  tiers.forEach((tier, i) => {
    const li = el('li', i < rank ? 'open' : i === rank ? 'next' : '');
    const pips = el('i', 'rivets');
    for (let k = STEPS[i] - 1; k <= STEPS[i]; k++) pips.append(el('i', count >= k ? 'on' : ''));
    const said = el('div');
    const top = el('b', '', tier.name);
    if (i === rank) top.append(el('span', '', ` encore ${STEPS[i] - count}`));
    said.append(top);
    // Ce qu'on a, et le suivant ; plus loin, le nom suffit.
    if (i <= rank) {
      const line = el('p');
      line.append(...keyed(tier.what));
      said.append(line);
    } else li.title = tier.what;
    li.append(pips, said);
    mast.append(li);
  });
  box.append(head, mast);
  if (list.length) {
    const parts = el('ul');
    parts.append(...list);
    box.append(parts);
  }
  return box;
}

/** Ce que je peux faire, et avec quelle touche. Au doigt, chaque geste a déjà son bouton. */
function hands(me: Fighter) {
  const { stats, shapes } = me.evolution;
  const list: [string[], string][] = [];
  const space = [...[...shapes.keys()].map((id) => SHAPES[id].key), stats.sprint > 0 && 'Sprint'].filter(Boolean) as string[];
  if (space.length) list.push([['Espace'], space.join(', ')]);
  list.push(
    [['KeyQ'], 'Salve : tiens, vise, lâche'],
    [['F'], 'Poste de tir'],
    [['E'], 'Attraper une épave'],
    [['KeyR', 'KeyT', 'KeyY', 'KeyU'], 'Recruter'],
    [['G'], 'Aborder'],
  );
  const box = el('footer');
  for (const [keys, what] of list) {
    const one = el('span');
    one.append(...keys.map(cap), what);
    box.append(one);
  }
  return box;
}

/** « Ma machine » : ce que je suis devenu, en cinq secondes. Le même panneau en jeu et dans la pause. */
export function mine(me: Fighter) {
  const { evolution: e, base } = me;
  const { main, title } = identity(e);
  const box = el('div', 'mine');
  const head = el('header', 'who');
  const said = el('div');
  said.append(el('h3', '', title));
  const line = el('p');
  if (main) line.append(el('b', '', 'Pour gagner : '), PATHS[main].wins, ' ', el('b', '', 'Méfie-toi : '), PATHS[main].fears);
  else line.append('Prends deux cartes de la même couleur : tu ouvres un palier, et ta machine change de façon de jouer.');
  said.append(line);
  const facts = el('dl');
  for (const [name, value] of readings(me)) {
    const one = el('div');
    one.append(el('dd', '', value), el('dt', '', name));
    facts.append(one);
  }
  if (main) {
    head.style.setProperty('--voie', PATHS[main].color);
    head.append(emblem(main));
  }
  head.append(said, facts);

  const groups = new Map<PathId | null, HTMLElement[]>();
  const put = (path: PathId | null, li: HTMLElement) => groups.set(path, [...(groups.get(path) ?? []), li]);
  for (const id of e.shapes.keys()) put(shapePath(id), item(id, SHAPES[id].name, SHAPES[id].does, me, SHAPES[id].key));
  for (const id of e.pieces.keys()) put(pathOf(id), item(id, id === 'mitrailleuse' ? 'Mitrailleuse du départ' : pieceName(id, base), pieceSays(id), me));
  const lanes = el('div', 'lanes');
  const { tally } = e;
  lanes.append(...e.leaning.map((path) => lane(path, tally[path], path === main, groups.get(path) ?? [])));
  box.append(head);
  // Les touches d'abord : c'est ce qu'on oublie.
  if (!touch()) box.append(hands(me));
  box.append(lanes);
  const bare = groups.get(null);
  if (bare) {
    const rest = el('ul', 'bare');
    rest.append(...bare);
    box.append(rest);
  }
  return box;
}
