import './cards.css';
import { BASES, type Offer, type Size } from './evolution';
import type { DriveId } from './drives';
import type { Form } from './evolution';
import { machinePhoto, piecePhoto } from './photos';
import { pieceName, PIECES, RARITIES, type PieceId } from './pieces';
import { calm } from './settings';
import { SHAPE_COLOR, SHAPES } from './shapes/kinds';
import { ROOM } from './units/kinds';

const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};

/** La plaque nue : son numéro, sa rareté, sa photo. */
function board(kind: string, color: string, label: string, key: number, img: HTMLElement) {
  const card = el('button', `card ${kind}`) as HTMLButtonElement;
  card.style.setProperty('--rarity', color);
  const mark = el('small', '', label);
  mark.prepend(el('kbd', '', String(key)));
  const view = el('i', 'view');
  // Les portes du four : elles s'ouvrent sur la pièce.
  view.append(img, el('b', 'door'), el('b', 'door right'));
  card.append(view, mark);
  return card;
}

/** Une pièce. On lit dans cet ordre : la photo, le chiffre, ce qu'il change. Le nom vient après. */
export function pieceCard(id: PieceId, base: DriveId, key: number) {
  const { rarity, big, what, combo, fight } = PIECES[id];
  const card = board(rarity, RARITIES[rarity].color, combo ? 'Combinaison' : RARITIES[rarity].name, key, piecePhoto(id, base));
  card.append(el('strong', big.length > 7 ? 'long' : '', big), el('span', '', what), el('em', '', pieceName(id, base)));
  if (fight) card.append(el('em', 'fight', `Au combat : ${fight}`));
  return card;
}

export function offerCard(offer: Offer, base: DriveId, forms: Form[], key: number) {
  if (offer.kind === 'piece') return pieceCard(offer.id, base, key);
  if (offer.kind === 'shape') {
    const { name, big, what } = SHAPES[offer.id];
    const card = board('epique', SHAPE_COLOR, 'Transformation', key, piecePhoto(offer.id, base));
    card.append(el('strong', big.length > 7 ? 'long' : '', big), el('span', '', what), el('em', '', name));
    return card;
  }
  const { name, effect } = BASES[base].forms[offer.form];
  const next = (forms.length + 2) as Size;
  const card = board('form', '#f2a03d', `Taille ${next}`, key, machinePhoto(base, [...forms, offer.form]));
  card.append(el('strong', '', name), el('span', '', effect), el('em', '', `Coque deux fois plus solide, ${ROOM[next]} places à bord`));
  return card;
}

/** La carte choisie file vers la machine : on voit où elle est partie. */
export function fling(card: HTMLElement) {
  const r = card.getBoundingClientRect();
  if (calm() || !r.width) return;
  const ghost = card.cloneNode(true) as HTMLElement;
  ghost.inert = true;
  // Une copie de toile naît vide : on y remet l'image.
  const live = card.querySelector('canvas');
  if (live) ghost.querySelector('canvas')?.getContext('2d')?.drawImage(live, 0, 0);
  ghost.style.cssText += `position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;margin:0;z-index:2;pointer-events:none;animation:none`;
  document.body.append(ghost);
  const [dx, dy] = [innerWidth / 2 - r.x - r.width / 2, innerHeight * 0.42 - r.y - r.height / 2];
  ghost.animate(
    [{ transform: 'none' }, { transform: 'translateY(-16px) scale(1.03)', offset: 0.22 }, { transform: `translate(${dx}px, ${dy}px) scale(0.12)`, opacity: 0.5 }],
    { duration: 420, easing: 'ease-in', fill: 'forwards' },
  );
  // Une minuterie, pas la fin de l'animation : dans un onglet caché, elle n'arrive jamais.
  setTimeout(() => ghost.remove(), 430);
}
