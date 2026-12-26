import type { Fighter } from './arena';
import type { DriveId } from './drives';
import { Evolution, type Form, type Offer, type Size } from './evolution';
import { PATHS, pathOf, shapePath, STEPS, tierOf, type PathId } from './paths';
import { PIECES, type PieceId } from './pieces';
import { planOf } from './plans';
import { SHAPES, type ShapeId } from './shapes/kinds';
import { COST, KINDS, ROOM, TRADES } from './units/kinds';
import { roomOf } from './units/units';

/*
 * Ce qu'on dessine d'une voie, partout pareil : son emblème, ses rivets, et ce qu'une carte change pour de vrai.
 * Aucun chiffre écrit à la main ici : ils viennent tous de la machine telle qu'elle serait avec la carte.
 */

/** Cinq emblèmes pleins, dans un carré de 24 : un mur, un engrenage qui file, trois obus, des maisons, une gueule. */
const EMBLEMS: Record<PathId, string> = {
  rempart: 'M2 4h4.5v3h3V4h5v3h3V4H22v7l-2 1v8l-8 2-8-2v-8l-2-1zM7 11v3h4v-3zM13 11v3h4v-3zM9.5 15.5v3h5v-3z',
  bolide: 'M15 4a8 8 0 1 1-6.7 12.4l2.2-1.5A5.3 5.3 0 1 0 10.5 9L8.3 7.6A8 8 0 0 1 15 4zM15 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM1 8.5h6v2H1zM3 11.5h5v2H3zM1 14.5h6v2H1z',
  arsenal: 'M4.5 2C7 4.5 7.5 7 7.5 10v7h-6v-7c0-3 .5-5.5 3-8zM12 2c2.5 2.5 3 5 3 8v7H9v-7c0-3 .5-5.5 3-8zM19.5 2c2.5 2.5 3 5 3 8v7h-6v-7c0-3 .5-5.5 3-8zM1.5 18.5h6V22h-6zM9 18.5h6V22H9zM16.5 18.5h6V22h-6z',
  ville: 'M2 22V11l4-4 4 4v2l3-3V3h2.5v5l1.5-1.5L22 11v11h-4.5v-5h-3v5zM4.5 12.5v3h3v-3zM14 12v2.5h3V12z',
  ogre: 'M1 3h22v4l-3 5-2.5-4-2.7 5L12 8l-2.8 5-2.7-5L4 12 1 7zM1 21v-4l3-4 2.5 3.5L9.2 15 12 17.5l2.8-2.5 2.7 1.5L20 13l3 4v4z',
};

export function emblem(id: PathId) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'emblem');
  svg.innerHTML = `<path fill="currentColor" fill-rule="evenodd" d="${EMBLEMS[id]}"/>`;
  return svg;
}

/** Une pièce qu'on ne propose plus n'a pas de voie : du fer nu. */
const BARE = '#a89c88';
export const pieceColor = (id: PieceId) => {
  const path = pathOf(id);
  return path ? PATHS[path].color : BARE;
};
export const pieceVoie = (id: PieceId) => {
  const path = pathOf(id);
  return path ? `voie ${PATHS[path].name}` : 'sans voie';
};
/** Ce que fait une pièce, en une phrase. */
export const pieceSays = (id: PieceId) => PIECES[id].does ?? `${PIECES[id].big} ${PIECES[id].what}`;

/** Une rangée de rivets jusqu'au prochain palier. Ceux qu'une carte ajouterait brillent. */
export function rivets(have: number, more = 0) {
  const row = document.createElement('i');
  row.className = 'rivets';
  const all = have + more;
  const goal = STEPS.find((s) => s >= all) ?? all;
  for (let i = 0; i < goal; i++) {
    const r = document.createElement('i');
    r.className = i < have ? 'on' : i < all ? 'new' : '';
    row.append(r);
  }
  return row;
}

/** « Ouvre le palier « Bélier » : tes chocs… », ou ce qu'il manque. */
export const lower = (text: string) => (/^[A-ZÉÈÀ][a-zéèà ]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);
export function nextTier(id: PathId, count: number) {
  const n = tierOf(count);
  const tier = PATHS[id].tiers[n];
  return tier ? { ...tier, rank: n + 1, left: STEPS[n] - count } : null;
}

/** Ma machine en cinq mots : « Rempart, palier 2, tendance Arsenal ». */
export function identity(e: Evolution) {
  const n = e.tally;
  const [main, second] = e.leaning;
  if (!n[main]) return { main: null, title: 'Pas encore de voie' };
  const rank = tierOf(n[main]);
  return { main, title: `${PATHS[main].name}${rank ? `, palier ${rank}` : ''}${n[second] ? `, tendance ${PATHS[second].name}` : ''}` };
}

/** La machine telle qu'elle serait avec cette carte. Une doublure : la vraie ne bouge pas. */
function after(e: Evolution, offer: Offer) {
  const twin = new Evolution(e.base, Math.random);
  const { base, forms, pieces, shapes } = e.kit;
  const size = Math.min(3, e.size + (offer.kind === 'form' ? 1 : 0)) as Size;
  twin.wear({
    base,
    forms: offer.kind === 'form' ? [...forms, offer.form] : forms,
    pieces: offer.kind === 'piece' ? [...pieces, [offer.id, size]] : pieces,
    shapes: offer.kind === 'shape' ? [...shapes, [offer.id, size]] : shapes,
  });
  return twin;
}

/** Comme `Turrets.force` : chaque tourelle de plus, et chaque hausse de cadence, compte un peu moins que la précédente. */
const barrage = ({ stats }: Evolution) => Math.max(stats.guns, 0.01) ** 0.44 * stats.fireRate ** 0.6;
const paceOf = (e: Evolution, shapes: ShapeId[]) => planOf(e.base, e.forms, shapes).handling.speed * e.stats.speed * 3.6;

/** Une ligne de chiffres : ce que c'est, avant, après. */
export type Reading = [name: string, from: string, to: string];

/** Ce que je vaux en ce moment, en quelques chiffres vrais. */
export function readings(me: Fighter): [string, string][] {
  const { evolution: e } = me;
  const { stats } = e;
  return [
    ['Coque', String(Math.ceil(me.sturdy))],
    ['Vitesse', `${Math.round(paceOf(e, [...e.shapes.keys()]))} km/h`],
    [stats.guns > 1 ? 'Tourelles' : 'Tourelle', String(stats.guns)],
    ['Équipage possible', String(roomOf(me))],
    ['Épaves', stats.bite > 2 ? 'toutes' : `taille ${stats.bite}`],
  ];
}

/** Ce que la carte change, paliers compris : trois lignes au plus, les plus parlantes d'abord. */
export function changes(me: Fighter, offer: Offer): Reading[] {
  const { evolution: e } = me;
  const twin = after(e, offer);
  // La même machine, avec un autre corps : elle fait elle-même le compte de sa coque.
  const ghost = Object.create(me, { evolution: { value: twin } }) as Fighter;
  const out: Reading[] = [];
  const say = (n: number, fine: boolean) => (fine ? Math.round(n * 10) / 10 : Math.round(n)).toLocaleString('fr');
  const add = (name: string, from: number, to: number, unit = '', fine = false) => {
    const [x, y] = [say(from, fine), say(to, fine)];
    if (x !== y) out.push([name, x, y + unit]);
  };
  const [a, b] = [e.stats, twin.stats];
  add('Coque', Math.ceil(me.sturdy), Math.ceil(ghost.sturdy));
  add('Tourelles', a.guns, b.guns);
  const fire = barrage(twin) / barrage(e);
  if (a.guns && fire > 1.005) out.push(['Tir des tourelles', '', `+${Math.round((fire - 1) * 100)} % de dégâts`]);
  const shapes = [...e.shapes.keys()];
  add('Vitesse', paceOf(e, shapes), paceOf(twin, shapes), ' km/h');
  add('Équipage possible', roomOf(me), roomOf(me) - ROOM[e.size] - a.room + ROOM[twin.size] + b.room);
  if (a.sprint && b.sprint < 60) add('Sprint', a.sprint, b.sprint, ' s', true);
  // Au-delà de la taille 3, il n'y a plus rien de plus gros à avaler : autant le dire.
  if (a.bite !== b.bite) out.push(a.bite > 2 ? ['Épaves', '', 'tu avales déjà tout'] : ['Épaves', `taille ${a.bite}`, b.bite > 2 ? 'toutes' : `taille ${b.bite}`]);
  return out;
}

/** Le prix d'une recrue sur cette machine, de la moins chère à la plus chère. */
function wages({ size, stats }: Evolution) {
  const all = KINDS.map((k) => Math.round((TRADES[k].price * COST[size] * stats.hire) / 5) * 5);
  return [Math.min(...all), Math.max(...all)];
}

/** L'autre côté de la carte : ce qu'on y perd, et sa limite. Quand on n'y perd rien, on le dit aussi. */
export function losses(me: Fighter, offer: Offer): { lose: string; but: string } {
  const { evolution: e } = me;
  const twin = after(e, offer);
  const shapes = [...e.shapes.keys()];
  const [slow, fast] = [paceOf(e, shapes), paceOf(twin, [...twin.shapes.keys()])].map(Math.round);
  const [low, high] = wages(twin);
  if (offer.kind === 'form') return {
    lose: slow > fast ? `${slow - fast} km/h de vitesse` : 'pas de vitesse',
    but: `Chaque recrue coûtera de ${low} à ${high} de ferraille, et si on te détruit tu perdras plus de poids.`,
  };
  const kind = offer.kind === 'piece' ? PIECES[offer.id] : SHAPES[offer.id];
  const but = kind.but === '@places' ? `Ces places sont vides : chaque recrue se paie, de ${low} à ${high} de ferraille.` : kind.but ?? '';
  const girth = (x: Evolution) => planOf(x.base, x.forms, [...x.shapes.keys()]).handling.girth;
  const wide = Math.round((girth(twin) / girth(e) - 1) * 100);
  // Une transformation peut élargir la machine : c'est son vrai prix.
  if (wide >= 5) return { lose: `de la place : ta machine est ${wide} % plus large, et passe moins bien entre les ruines`, but };
  // Un sprint ou la pleine vapeur font aller plus vite par moments : dire que la vitesse ne change pas embrouillerait.
  const burst = offer.kind === 'shape' ? offer.id === 'voiles' : !!(PIECES[offer.id].boost.sprint || PIECES[offer.id].boost.steam);
  return { lose: fast === slow && !burst ? 'rien, ta vitesse ne change pas' : fast < slow ? `${slow - fast} km/h de vitesse` : 'rien', but };
}

/** En quoi une façon de grandir est meilleure que l'autre, et la voie que ça sert. Lu dans les cotes de la machine. */
export function favours(base: DriveId, forms: Form[], form: Form): { path: PathId; says: string } | null {
  const [mine, other] = [form, form === 'A' ? 'B' : 'A'].map((f) => planOf(base, [...forms, f as Form]));
  const top = (p: typeof mine) => p.mount.ride;
  const load = (p: typeof mine) => 1 + 0.25 * p.trailers.length;
  // La largeur ratissée suit le même calcul que le tambour (sifter.ts).
  const raked = (p: typeof mine) => (base === 'pattes' ? p.w * 2.4 : p.handling.girth * 2.15);
  const more = (a: number, b: number) => Math.round((a / b - 1) * 100);
  const slim = Math.round((1 - mine.handling.girth / other.handling.girth) * 100);
  const list: { path: PathId; k: number; says: string }[] = [
    { path: 'rempart', k: more(load(mine), load(other)), says: `${more(load(mine), load(other))} % plus lourde que l’autre : tes chocs font plus mal` },
    { path: 'ogre', k: more(raked(mine), raked(other)), says: `Gratte ${more(raked(mine), raked(other))} % plus large que l’autre` },
    { path: 'arsenal', k: more(top(mine), top(other)) * 0.6, says: 'Plus haute que l’autre : tes tourelles tirent par-dessus les ruines basses' },
    { path: 'bolide', k: slim * 0.9, says: `${slim} % plus étroite que l’autre : tu passes mieux entre les ruines` },
  ];
  const [best] = list.sort((a, b) => b.k - a.k);
  return best.k >= 5 ? best : null;
}

/** La voie d'une carte, s'il y en a une. */
export const offerPath = (offer: Offer) => (offer.kind === 'form' ? null : offer.kind === 'shape' ? shapePath(offer.id) : pathOf(offer.id));
