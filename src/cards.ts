import './cards.css';
import type { Fighter } from './arena';
import type { DriveId } from './drives';
import { BASES, type Advice, type Offer, type Size } from './evolution';
import { PATHS, pathOf, type PathId } from './paths';
import { machinePhoto, piecePhoto } from './photos';
import { pieceName, PIECES, type PieceId } from './pieces';
import { cap } from './keys';
import { COUNTERS, OF } from './revanche';
import { calm, touch } from './settings';
import { SHAPES, type Region } from './shapes/kinds';
import { changes, emblem, favours, losses, lower, nextTier, pieceColor, pieceSays, rivets, type Reading } from './voies';

const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};

/** Ce qu'une transformation remplace. */
const REMAKES: Record<Region, string> = { dessous: 'refait tout le dessous', corps: 'refait le corps', ciel: 'refait le toit', nez: 'refait l’avant', queue: 'refait l’arrière' };
/** La couleur du laiton : grandir n'est d'aucune voie. */
export const GROW = '#c9a566';

/** Une phrase où la barre d'espace est dessinée comme une touche ; au doigt, c'est un bouton qui porte un nom. */
export function keyed(raw: string, word = 'Sprint'): (string | HTMLElement)[] {
  // Un nombre et son signe ne se quittent pas en bout de ligne.
  const text = raw.replace(/ ([%:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  if (touch()) return [text.replace(/(avec|Tiens) (la touche )?Espace/g, `$1 le bouton ${word}`)];
  return text.split(/(?:la touche )?(Espace)/).map((bit, i) => (i % 2 ? cap(bit) : bit));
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

/** Le mot qu'on lit en premier, puis ce qu'il change, son nom, et sa phrase. */
function text(card: HTMLElement, big: string, what: string, name: string, says: string, word?: string) {
  const head = el('span', 'head');
  const said = el('span', 'what');
  said.append(...keyed(what, word));
  head.append(el('strong', big.length > 7 ? 'long' : '', big), said);
  const line = el('span', 'does');
  line.append(...keyed(says, word));
  card.append(head, el('em', '', name), line);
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

/** Ce qu'on y perd, et sa limite : une carte ne cache rien. */
function cost(card: HTMLElement, { lose, but }: ReturnType<typeof losses>) {
  const line = el('span', 'cost');
  line.append(el('b', '', 'Tu perds'), ...keyed(`\u00a0: ${lose}.${but ? ` ${but}` : ''}`));
  card.append(line);
}

/** Où cette carte me mène dans sa voie. */
function progress(card: HTMLElement, { path, from, to, opens }: Advice) {
  const { name, tiers } = PATHS[path];
  const foot = el('span', `foot${opens ? ' opens' : ''}`);
  const said = el('span');
  const next = nextTier(path, to);
  if (opens) said.append('Ouvre le palier ', el('b', '', tiers[opens - 1].name), '\u00a0: ', ...keyed(lower(tiers[opens - 1].what)));
  else if (next) {
    // Au téléphone, la place manque : le nom du palier suffit tant que la carte ne l'ouvre pas.
    const then = el('span', 'then');
    then.append('\u00a0: ', ...keyed(lower(next.what)));
    said.append(`Encore ${next.left} pour le palier `, el('b', '', next.name), then);
  } else said.append(`${name} est au complet : elle te renforce encore`);
  foot.append(rivets(from, to - from), said);
  card.append(foot);
}

/** Une pièce, seule : son numéro, sa voie, ce qu'elle fait. */
export function pieceCard(id: PieceId, base: DriveId, key: number) {
  const { rarity, big, what, combo } = PIECES[id];
  const path = pathOf(id);
  const gold = rarity === 'legendaire';
  const card = board(gold ? 'legendaire' : '', path, pieceColor(id), path ? PATHS[path].name : 'Sans voie', key, piecePhoto(id, base));
  if (gold || combo) card.querySelector('small')!.append(el('i', 'kind', gold ? 'Légendaire' : 'Combinaison'));
  text(card, big, what, pieceName(id, base), pieceSays(id));
  return card;
}

/** Une carte sur la table, avec tout ce qu'elle change pour moi. */
export function offerCard(offer: Offer, me: Fighter, key: number, advice: Advice | null) {
  const { evolution } = me;
  const { base, forms } = evolution;
  let card: HTMLButtonElement;
  if (offer.kind === 'piece') card = pieceCard(offer.id, base, key);
  else if (offer.kind === 'shape') {
    const { name, big, what, does, path, region, key: word } = SHAPES[offer.id];
    card = board('shape', path, PATHS[path].color, PATHS[path].name, key, piecePhoto(offer.id, base));
    card.querySelector('small')!.append(el('i', 'kind', 'Transformation'));
    text(card, big, what, `${name}, ${REMAKES[region]}`, does, word);
  } else {
    const { name, effect } = BASES[base].forms[offer.form];
    card = board('form', null, GROW, `Taille ${(forms.length + 2) as Size}`, key, machinePhoto(base, [...forms, offer.form]));
    const head = el('span', 'head');
    head.append(el('strong', 'long', name));
    card.append(head, el('span', 'does', effect));
  }
  gauges(card, changes(me, offer).slice(0, offer.kind === 'form' ? 3 : 2));
  cost(card, losses(me, offer));
  // Celle-ci est là exprès : on dit contre qui, et pourquoi.
  const against = offer.kind === 'piece' ? offer.against : undefined;
  if (against && offer.kind === 'piece') {
    card.classList.add('against');
    const line = el('span', 'versus');
    line.append(el('b', '', `Contre ${OF[against.path]} ${against.name}`), `\u00a0: ${COUNTERS[against.path][offer.id]}.`);
    card.append(line);
  }
  if (advice) progress(card, advice);
  let why = advice?.best ? advice.why : '';
  if (offer.kind === 'form') {
    const good = favours(base, forms, offer.form);
    if (good) {
      const foot = el('span', 'foot leans');
      foot.style.setProperty('--voie', PATHS[good.path].color);
      const said = el('span', '', `${good.says}. Aide surtout `);
      said.append(el('b', '', PATHS[good.path].name));
      foot.append(emblem(good.path), said);
      card.append(foot);
      const [main] = evolution.leaning;
      if (good.path === main && evolution.tally[main]) why = `Tu es ${PATHS[main].name} : ça va dans ton sens`;
    }
  }
  if (why) {
    card.classList.add('best');
    const plate = el('span', 'best-why');
    plate.append(el('b', '', 'Conseillée'), el('span', '', why));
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
