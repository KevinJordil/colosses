import './cards.css';
import type { Fighter } from './arena';
import type { DriveId } from './drives';
import { BASES, type Advice, type Offer, type Size } from './evolution';
import { PATHS, pathOf, STEPS, type PathId } from './paths';
import { machinePhoto, piecePhoto } from './photos';
import { pieceName, PIECES, RARITIES, type PieceId } from './pieces';
import { cap, plain } from './keys';
import { calm, touch } from './settings';
import { SHAPES } from './shapes/kinds';
import { changes, emblem, favours, losses, pieceColor, rivets, type Reading } from './voies';

const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};

/** La couleur du laiton : grandir n'est d'aucune voie. */
export const GROW = '#c9a566';

/** Une phrase où `[Espace]` est dessinée comme une touche ; au doigt, c'est un bouton qui porte un nom. */
export function keyed(raw: string): (string | HTMLElement)[] {
  // Un nombre et son signe ne se quittent pas en bout de ligne.
  const text = raw.replace(/ ([%:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  if (touch()) return [plain(text)];
  return text.split(/(?:la touche )?\[(.+?)\]/).map((bit, i) => (i % 2 ? cap(bit) : bit));
}

/** La plaque nue. Sa bande dit la voie ; le fer est le même pour toutes, sauf l'or d'une légendaire. */
function board(kind: string, path: PathId | null, color: string, label: string, key: number, img: HTMLElement) {
  const card = el('button', `card ${kind}`) as HTMLButtonElement;
  card.style.setProperty('--voie', color);
  const band = el('small');
  band.append(cap(String(key)), ...(path ? [emblem(path)] : []), el('b', '', label));
  const view = el('i', 'view');
  // Les portes du four : elles s'ouvrent sur la pièce.
  view.append(img, el('b', 'door'), el('b', 'door right'));
  card.append(band, view);
  return card;
}

/** L'effet, en très court, puis le nom de la pièce. Les phrases sont dans « Ma machine ». */
function text(card: HTMLElement, big: string, what: string, name: string) {
  const head = el('span', 'head');
  const said = el('span', 'what');
  said.append(...keyed(what));
  head.append(el('strong', big.length > 7 ? 'long' : '', big), said);
  card.append(head, el('em', '', name));
}

/** Des chiffres vrais : avant, après. */
function gauges(card: HTMLElement, list: Reading[]) {
  if (!list.length) return;
  const box = el('span', 'reads');
  for (const [name, from, to] of list) {
    const one = el('span', '', `${name} `);
    if (from) one.append(el('s', '', from), ' → ');
    one.append(el('b', '', to));
    box.append(one);
  }
  card.append(box);
}

/** Ce qu'on y perd, s'il y a quelque chose. */
function cost(card: HTMLElement, lose: string[]) {
  if (lose.length) card.append(el('span', 'cost', lose.join(', ')));
}

/** Où cette carte me mène dans sa voie. */
function progress(card: HTMLElement, { path, from, to, opens }: Advice) {
  const { tiers } = PATHS[path];
  const foot = el('span', `foot${opens ? ' opens' : ''}`);
  const said = el('span');
  const goal = STEPS.find((s) => s >= to);
  if (opens) said.append('Bonus : ', el('b', '', plain(tiers[opens - 1].what)));
  else if (goal) said.append(`Encore ${goal - to} pour un bonus`);
  foot.append(rivets(from, to - from), said);
  card.append(foot);
}

/** Une pièce, seule : son numéro, sa voie, ce qu'elle fait. */
export function pieceCard(id: PieceId, base: DriveId, key: number) {
  const { rarity, big, what } = PIECES[id];
  const path = pathOf(id);
  const gold = rarity === 'legendaire';
  const card = board(gold ? 'legendaire' : '', path, pieceColor(id), path ? PATHS[path].name : 'Sans voie', key, piecePhoto(id, base));
  const rank = el('i', 'kind', RARITIES[rarity].name);
  rank.style.color = `color-mix(in srgb, ${RARITIES[rarity].color} 72%, #fff)`;
  card.querySelector('small')!.append(rank);
  text(card, big, what, pieceName(id, base));
  return card;
}

/** Une carte sur la table, avec tout ce qu'elle change pour moi. */
export function offerCard(offer: Offer, me: Fighter, key: number, advice: Advice | null) {
  const { evolution } = me;
  const { base, forms } = evolution;
  let card: HTMLButtonElement;
  if (offer.kind === 'piece') card = pieceCard(offer.id, base, key);
  else if (offer.kind === 'shape') {
    const { name, big, what, path } = SHAPES[offer.id];
    card = board('shape', path, PATHS[path].color, PATHS[path].name, key, piecePhoto(offer.id, base));
    card.querySelector('small')!.append(el('i', 'kind', 'Transformation'));
    text(card, big, what, name);
  } else {
    const { name } = BASES[base].forms[offer.form];
    card = board('form', null, GROW, `Taille ${(forms.length + 2) as Size}`, key, machinePhoto(base, [...forms, offer.form]));
    const head = el('span', 'head');
    head.append(el('strong', 'long', name));
    card.append(head);
  }
  // Grandir n'a pas d'autre effet que ses chiffres.
  if (offer.kind === 'form') gauges(card, changes(me, offer).filter(([name]) => name !== 'Vitesse').slice(0, 3));
  cost(card, losses(me, offer));
  // Celle-ci est là exprès : on dit contre qui.
  const against = offer.kind === 'piece' ? offer.against : undefined;
  if (against && offer.kind === 'piece') {
    card.classList.add('against');
    card.append(el('span', 'versus', `Contre ${against.name}`));
  }
  if (advice) progress(card, advice);
  let best = !!advice?.best;
  if (offer.kind === 'form') {
    const good = favours(base, forms, offer.form);
    if (good) {
      const foot = el('span', 'foot leans');
      foot.style.setProperty('--voie', PATHS[good.path].color);
      foot.append(emblem(good.path), el('b', '', PATHS[good.path].name));
      card.append(foot);
      const [main] = evolution.leaning;
      if (good.path === main && evolution.tally[main]) best = true;
    }
  }
  if (best) {
    card.classList.add('best');
    const plate = el('span', 'best-why');
    plate.append(el('b', '', 'Conseillée'));
    card.append(plate);
  }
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
