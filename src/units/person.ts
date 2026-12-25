import * as THREE from 'three';
import type { Fighter } from '../arena';
import { Act, Mode, type Kind } from './kinds';

/** Un endroit : sur le pont `deck` de la machine `host`, ou dans le monde si `host` vaut -1. */
export interface Spot {
  host: number;
  deck: number;
  x: number;
  y: number;
  z: number;
}
export const spot = (): Spot => ({ host: -1, deck: 0, x: 0, y: 0, z: 0 });
export const copy = (to: Spot, from: Spot) => {
  to.host = from.host;
  to.deck = from.deck;
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
};

/** Un petit bonhomme. Il appartient à qui l'a acheté, et vit chez lui, où qu'il se tienne. */
export class Person {
  mode: Mode = Mode.hatch;
  act: Act = Act.rise;
  /** Secondes depuis le début du geste. */
  beat = 0;
  /** Où il est ; en l'air ou sur la corde, d'où il est parti. */
  readonly at = spot();
  /** Où il va, en l'air. */
  readonly to = spot();
  /** Regard, dans le repère du pont, ou du monde hors d'un pont. */
  yaw = 0;
  /** Dans le monde, recalculés à chaque pas. */
  readonly p = new THREE.Vector3();
  face = 0;

  /** Trajet en cours, de 0 à 1, sa durée, et la hauteur du bond. */
  t = 0;
  span = 1;
  arc = 0;
  /** Tombe-t-il, au lieu de sauter ? */
  falling = false;

  /** Sa corde, tendue de chez lui à chez l'autre. */
  roped = false;
  readonly ra = spot();
  readonly rb = spot();
  /** Il revient par la corde. */
  homing = false;
  /** Ce n'est pas une corde mais une passerelle : il court dessus. */
  plank = false;

  /** Ferraille dans son sac. */
  load = 0;
  /** Ce qu'il vise : un personnage (son numéro) ou une machine (-1 - numéro du joueur). 0 : rien. */
  aim = 0;
  /** Éclat du coup reçu. */
  flash = 0;
  stride = 0;

  // --- Ce que seul son propriétaire connaît.
  readonly path = new Int16Array(80);
  steps = 0;
  step = 0;
  goal = -1;
  goalDeck = -1;
  think = Math.random() * 0.4;
  rest = 0;
  reload = 1;
  /** Coups donnés au même endroit. */
  hits = 0;
  /** Case où il casse, pille ou répare. */
  post = -1;
  postDeck = 0;
  astray = 0;
  /** Ordre propre : il rentre, sac plein ou rappelé. */
  leaving = false;
  /** Pincée demandée à la soute d'en face, en attente de réponse. */
  asked = 0;

  /** Sa taille de tous les jours : pendant un abordage, `tall` descend, et la machine redevient immense. */
  readonly grown: number;
  // --- Copie d'un personnage simulé ailleurs.
  readonly told = spot();
  heard = 0;

  constructor(readonly id: number, readonly kind: Kind, readonly owner: Fighter, public life: number, readonly full: number, readonly might: number, public tall: number) {
    this.grown = tall;
    this.stride = id * 1.7;
  }

  get alive() {
    return this.life > 0 && this.act !== Act.lost;
  }
  /** Chez l'ennemi. */
  get abroad() {
    return this.at.host >= 0 && this.at.host !== this.owner.id && (this.mode === Mode.deck);
  }
  play(act: Act) {
    if (this.act === act) return;
    this.act = act;
    this.beat = 0;
  }
  halt() {
    this.steps = this.step = 0;
    this.goal = -1;
  }
}

const cm = (n: number) => Math.round(n * 100);
const put = (out: number[], s: Spot) => out.push(s.host, s.deck, cm(s.x), cm(s.y), cm(s.z));

/** Tout ce que les autres ont besoin de savoir de lui, en quelques entiers. */
export function pack(u: Person, kinds: readonly Kind[], out: number[]) {
  out.push(u.id, kinds.indexOf(u.kind), Math.ceil(u.life), Math.round(u.full), cm(u.might), cm(u.tall), u.mode, u.act, cm(u.yaw), Math.round(u.load), u.aim);
  put(out, u.at);
  const moving = u.mode === Mode.air;
  out.push((moving ? 1 : 0) | (u.roped ? 2 : 0) | (u.falling ? 4 : 0) | (u.homing ? 8 : 0) | (u.plank ? 16 : 0));
  if (moving || u.mode === Mode.rope) out.push(cm(u.t), cm(u.span), cm(u.arc));
  if (moving) put(out, u.to);
  if (u.roped || u.plank) {
    put(out, u.ra);
    put(out, u.rb);
  }
}

/** Lit une ligne écrite par `pack`. */
export class Reader {
  private i = 0;
  constructor(private data: number[]) {}
  get more() {
    return this.i < this.data.length;
  }
  next() {
    return this.data[this.i++];
  }
  real() {
    return this.data[this.i++] / 100;
  }
  spot(into: Spot) {
    into.host = this.next();
    into.deck = this.next();
    into.x = this.real();
    into.y = this.real();
    into.z = this.real();
  }
}
