import * as THREE from 'three';
import type { DriveId } from './drives';
import type { Evolution, Form, Size } from './evolution';
import type { Feeding } from './feeding';
import type { Machine } from './machine';
import type { PieceId } from './pieces';
import type { ShapeId } from './shapes/kinds';
import type { Obstacle } from './terrain';
import { guard } from './guard';

/**
 * Le socle d'une partie à plusieurs, en ligne ou contre des machines sans pilote.
 *
 * Une seule règle : chacun simule ce qui lui appartient, et prévient les autres.
 * - Ma machine, sa coque et mon équipage vivent chez moi. Les autres n'en voient qu'une copie.
 * - Ce que je fais à un autre part comme un évènement ; c'est lui qui l'encaisse.
 * - Ce qui n'est à personne (épave, géant, ruine) se réclame : le premier arrivé l'a.
 */

/** Une couleur par place, dans l'ordre d'arrivée. */
export const COLORS = ['#17b8ad', '#d9481f', '#d8b02a', '#8a5fd0', '#5fae3a', '#d85c9a'] as const;
export const MOST = COLORS.length;

/** Tout ce qui décrit le corps d'une machine : avec ça, on la redessine à l'identique ailleurs. */
export interface Kit {
  base: DriveId;
  forms: Form[];
  pieces: [PieceId, Size][];
  shapes: [ShapeId, Size][];
  /** Pièces arrachées à l'abordage : elles comptent double. */
  trophies?: PieceId[];
}

/** Ce qu'une machine montre aux autres, plusieurs fois par seconde. */
export interface Pose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  turn: number;
  air: number;
  crouch: number;
  lifting: boolean;
  /** Les ciseaux : ouverture et assiette, puis tangage et train replié en vol. */
  extend: number;
  lean: number;
  tilt: number;
  tuck: number;
  buried: boolean;
  sinking: number;
  stretch: number;
  inhale: number;
  sprinting: boolean;
  /** Vapeur à bloc après une parade ; en train de chauffer. */
  primed: boolean;
  cocked: boolean;
  /** Pleine vapeur, de 0 à 1. */
  steam: number;
  grinding: boolean;
  bounty: number;
  /** Part de coque restante, ferraille en soute, et classement. */
  hull: number;
  purse: number;
  weight: number;
  /** Secondes depuis la dernière nouvelle. Ne voyage pas. */
  old?: number;
}

/** Qui joue, et depuis quelle place. */
export interface Seat {
  id: number;
  name: string;
  color: string;
  base: DriveId;
  /** Conduit par l'ordinateur. */
  bot: boolean;
  /** Simulé sur cet ordinateur. Exactement un joueur local n'est pas un robot : moi. */
  local: boolean;
}

/** Une partie à lancer : la même chez tout le monde. */
export interface Setup {
  seed: number;
  seats: Seat[];
  me: number;
  /** Partie déjà commencée : ce qui a déjà été pris, et par qui. */
  taken?: [string, number][];
}

/**
 * Ce qu'un module garde pour lui et que les évènements passés ne disent plus. Le réseau s'en sert deux fois :
 * `fighter` quand une machine change d'ordinateur (page rechargée, joueur parti et remplacé par un robot),
 * `world` quand quelqu'un arrive en cours de partie. Uniquement des données simples ; `load` peut recevoir n'importe quoi d'ancien.
 */
export interface Memory {
  fighter?: { save(f: Fighter): unknown; load(f: Fighter, data: never): void };
  world?: { save(): unknown; load(data: never): void };
}

/** Une machine engagée dans la partie, avec ce qui la concerne. */
export class Fighter implements Seat {
  readonly id: number;
  readonly name: string;
  readonly color: string;
  readonly base: DriveId;
  /** Ces deux-là changent en route quand un joueur part, revient, ou quand l'hôte change. À relire à chaque fois, voir `owner`. */
  bot: boolean;
  local: boolean;
  /** Son joueur a perdu la connexion : sa machine l'attend, à l'arrêt. */
  away = false;
  /** De 0 à `sturdy`. Seul le propriétaire y touche. */
  hull = 1;
  alive = true;
  /** Ferraille en soute : elle paie l'équipage. */
  purse = 0;
  /** Ce qu'il pèse au classement. */
  weight = 0;
  /** Coque en plus pour la dernière vie, selon sa place au classement (src/match). */
  boon = 1;
  machine!: Machine;
  feeding!: Feeding;
  /** Sa place au sol, pour que les autres le contournent. */
  readonly spot: Obstacle = { x: 0, z: 0, r: 4, top: 0, fighter: true };

  /** Ferraille déjà versée en soute. */
  private banked = 0;

  constructor(seat: Seat) {
    ({ id: this.id, name: this.name, color: this.color, base: this.base, bot: this.bot, local: this.local } = seat);
  }

  get evolution(): Evolution {
    return this.machine.evolution;
  }

  /** Coque pleine : elle dépend de la taille, des blindages, et un peu de la base : rapide et mince, ou lente et épaisse. Réglé sur des centaines de duels de robots. */
  get sturdy() {
    const { size, stats, base } = this.evolution;
    return { roues: [1, 1.03, 1.01], chenilles: [1.1, 1.07, 1.07], pattes: [1.05, 1.05, 1.05] }[base][size - 1] * [100, 220, 420][size - 1] * (1 + stats.hull) * this.boon;
  }

  /** Applique ce qu'un autre ordinateur dit de cette machine ; `late` : secondes de trajet, qu'elle a continué de rouler. */
  follow(pose: Pose, late = 0) {
    coast(pose, late);
    pose.old = 0;
    this.machine.puppet = pose;
    this.hull = pose.hull * this.sturdy;
    this.purse = pose.purse;
    this.weight = pose.weight;
  }

  /** Verse en soute ce qui vient d'être gagné, et tient l'obstacle à jour ; `top` permet de sauter par-dessus. */
  settle() {
    const { machine, spot } = this;
    if (this.local) {
      const { earned } = machine.evolution;
      // Un corps tout neuf repart de zéro.
      const won = earned - (earned < this.banked ? 0 : this.banked);
      this.banked = earned;
      this.purse += won;
      this.weight += won;
    }
    // L'équipage court quand la coque souffre.
    machine.crew.feel(this.hull / this.sturdy);
    spot.x = machine.position.x;
    spot.z = machine.position.z;
    // Sous le sable ou détruite, elle ne gêne plus personne.
    spot.r = this.alive && !machine.buried ? machine.plan.handling.girth : -1e4;
    spot.top = machine.body.position.y + machine.plan.h * 0.5;
  }

  pose(): Pose {
    const { position, yaw, speed, turn, air, crouch, lifting, tilt, tuck, buried, sinking, stretch, inhale, sprinting, primed, cocked, steam, bounty } = this.machine;
    const { extend, lean } = this.machine.flight;
    return { x: position.x, z: position.z, yaw, speed, turn, air, crouch, lifting, extend, lean, tilt, tuck, buried, sinking, stretch, inhale, sprinting, primed, cocked, steam, grinding: this.feeding.grinding, bounty, hull: this.hull / this.sturdy, purse: this.purse, weight: this.weight };
  }
}

/**
 * Tout ce qui peut arriver et que les autres doivent savoir. Chaque module y ajoute ses évènements :
 *   declare module './arena' { interface Happenings { tir: { by: number; … } } }
 * Uniquement des données simples (nombres, textes, tableaux) : ça passe par le réseau.
 */
export interface Happenings {
  /** Une machine a changé de corps ou de pièces. */
  kit: { who: number; kit: Kit };
  /** Un coup porté. `who` l'encaisse : seul son propriétaire retire de la coque. `at` est dans le repère de sa caisse. */
  hurt: { who: number; by: number; amount: number; at: [number, number, number]; cause: string; /** Ce qui est touché : `coque`, `train`, ou une tourelle. */ zone?: string };
  /** Une machine est détruite ; dit par son propriétaire. */
  down: { who: number; by: number; x: number; z: number; kit: Kit; yaw?: number; /** Nom unique de sa carcasse, ce qu'elle contient, et la pièce qui reste dedans. */ key?: string; scrap?: number; loot?: PieceId | null; /** Le dernier coup : `tempete`, `effondrement`, `obus`, `balles`, `choc`… Avec `by` à -1, c'est lui le seul coupable. */ cause?: string };
  /** Elle repart, petite. */
  reborn: { who: number; x: number; z: number; yaw: number; kit: Kit };
  /** Quelque chose qui n'était à personne vient d'être pris. Clé : `site:3`, `giant:2`, `ruin:5`… */
  taken: { key: string; who: number };
  // --- Les trois suivants sont dits par le réseau, chacun chez soi : ne jamais les envoyer avec `tell`.
  /** Un combattant arrive en cours de partie ; il est déjà dans `fighters`. */
  came: { who: number };
  /** Il s'en va pour de bon ; il est encore dans `fighters` pendant l'appel. */
  gone: { who: number };
  /** Une machine change de mains : `local` et `bot` sont déjà à jour. */
  owner: { who: number; local: boolean; bot: boolean };
}
export type Happening = keyof Happenings;
type Handler<K extends Happening> = (data: Happenings[K], from: number) => void;

/** Ce qui relie l'arène aux autres joueurs. Absent quand on joue seul. */
export interface Wire {
  /** À tous les autres, dans l'ordre, sans perte. */
  send(type: string, data: unknown): void;
  /** Demande au serveur ; la réponse arrive à tous comme un `taken`. */
  claim(key: string, who: number): void;
  /** Horloge commune, en secondes depuis le début de la partie. */
  readonly now: number;
}

/** Une partie : les combattants, et tout ce qu'ils se disent. */
export class Arena {
  readonly fighters: Fighter[] = [];
  me!: Fighter;
  setup!: Setup;
  wire: Wire | null = null;
  /** Celui qui simule ce qui n'est à personne (géant qui rôde, robots). */
  host = true;
  private owned = new Map<string, number>();
  readonly memories = new Map<string, Memory>();
  private handlers = new Map<string, Handler<never>[]>();

  /** S'abonne ; l'abonnement vaut pour toutes les parties. */
  on<K extends Happening>(type: K, handler: Handler<K>) {
    const list = this.handlers.get(type) ?? [];
    list.push(handler as Handler<never>);
    this.handlers.set(type, list);
  }

  /** Ça arrive ici tout de suite, et chez les autres dès que possible. */
  tell<K extends Happening>(type: K, data: Happenings[K]) {
    this.wire?.send(type, data);
    this.hear(type, data, this.setup.me);
  }

  /** Reçu d'ici ou d'ailleurs. Un message inconnu ne casse rien, et un module qui se trompe ne prive pas les autres de la nouvelle. */
  hear(type: string, data: unknown, from: number) {
    if (type === 'taken') {
      const { key, who } = data as Happenings['taken'];
      if (this.owned.has(key)) return;
      this.owned.set(key, who);
    }
    for (const h of this.handlers.get(type) ?? []) guard(`évènement ${type}`, () => (h as (d: unknown, f: number) => void)(data, from));
  }

  /** Réclame une chose. Seul, c'est immédiat ; en ligne, le serveur tranche. */
  claim(key: string, who: number) {
    if (this.owned.has(key)) return;
    if (this.wire) this.wire.claim(key, who);
    else this.hear('taken', { key, who }, who);
  }

  /** Confie au réseau de quoi remettre ce module en état chez quelqu'un d'autre. Vaut pour toutes les parties. */
  remember(name: string, memory: Memory) {
    this.memories.set(name, memory);
  }

  owner(key: string) {
    return this.owned.get(key);
  }

  fighter(id: number) {
    return this.fighters.find((f) => f.id === id);
  }

  /** Les autres encore debout, du plus proche au plus loin. */
  foes(of: Fighter) {
    const d = (f: Fighter) => f.machine.position.distanceToSquared(of.machine.position);
    return this.fighters.filter((f) => f !== of && f.alive).sort((a, b) => d(a) - d(b));
  }

  open(setup: Setup) {
    this.fighters.length = 0;
    this.owned.clear();
    this.setup = setup;
    for (const [key, who] of setup.taken ?? []) this.owned.set(key, who);
    for (const s of setup.seats) this.fighters.push(new Fighter(s));
    this.me = this.fighter(setup.me)!;
  }
}

/** Où chacun commence : seul au centre, sinon en rond, tourné vers le large. */
export function spawnOf(seat: number, count: number): { x: number; z: number; yaw: number } {
  if (count < 2) return { x: 0, z: 0, yaw: 0.5 };
  const a = 0.5 + (seat / count) * Math.PI * 2;
  const r = 70 + 12 * count;
  return { x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: a };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Ce qu'il faut savoir d'un mouvement au sol pour le prolonger. */
export type Track = Pick<Pose, 'x' | 'z' | 'yaw' | 'speed' | 'turn' | 'old'>;

/** Prolonge un mouvement en attendant la suite. Sans nouvelles, ça ralentit et ça s'arrête. */
export function coast(t: Track, dt: number) {
  t.old = (t.old ?? 0) + dt;
  if (t.old > 0.8) {
    const fade = Math.exp(-3 * dt);
    t.speed *= fade;
    t.turn *= fade;
  }
  const mid = t.yaw + (t.turn * dt) / 2;
  t.x += Math.sin(mid) * t.speed * dt;
  t.z += Math.cos(mid) * t.speed * dt;
  t.yaw = wrap(t.yaw + t.turn * dt);
}

/** Conduit une copie : le même pas que l'original, puis on efface l'écart en douceur. */
export function glide(m: Pick<Machine, 'position' | 'yaw' | 'speed' | 'turn'>, to: Track, dt: number) {
  const { x, z, yaw } = to;
  coast(to, dt);
  m.position.x += to.x - x;
  m.position.z += to.z - z;
  m.yaw += wrap(to.yaw - yaw);
  const off = Math.hypot(to.x - m.position.x, to.z - m.position.z);
  // Trop loin, c'est qu'elle vient de renaître : pas de glissade à travers le désert.
  const k = off > 40 ? 1 : 1 - Math.exp(-7 * dt);
  m.position.x += (to.x - m.position.x) * k;
  m.position.z += (to.z - m.position.z) * k;
  m.yaw = wrap(m.yaw + wrap(to.yaw - m.yaw) * k);
  m.speed += (to.speed - m.speed) * k;
  m.turn += (to.turn - m.turn) * k;
}

/** Fait vivre la copie d'une machine simulée ailleurs. */
export function mimic(m: Machine, pose: Pose, dt: number) {
  glide(m, pose, dt);
  // En l'air, le mouvement est vif : on suit de plus près.
  const [before, near] = [m.air, 1 - Math.exp(-16 * dt)];
  m.air += (pose.air - m.air) * near;
  if (!pose.air && Math.abs(m.air) < 0.05) m.air = 0;
  const { flight } = m;
  // Quitter ou toucher le sol soulève du sable, chez tout le monde.
  flight.took = (before <= 0 && m.air > 0) || (before >= 0 && m.air < 0);
  flight.landed = before > 0 && m.air <= 0 && pose.air <= 0 ? 0.7 : 0;
  flight.leap.extend += (pose.extend - flight.leap.extend) * near;
  flight.leap.lean += (pose.lean - flight.leap.lean) * near;
  m.tilt += (pose.tilt - m.tilt) * near;
  m.tuck += (pose.tuck - m.tuck) * near;
  m.steam += (pose.steam - m.steam) * near;
  const { crouch, lifting, buried, sinking, stretch, inhale, sprinting, primed, cocked, bounty } = pose;
  Object.assign(m, { crouch, lifting, buried, sinking, stretch, inhale, sprinting, primed, cocked, bounty });
}

/** Compare deux corps : faut-il tout refaire, ou juste souder une pièce ? */
export const sameBody = (a: Kit, b: Kit) => a.base === b.base && a.forms.join() === b.forms.join() && a.shapes.map(([id]) => id).join() === b.shapes.map(([id]) => id).join();
export const flat = (v: THREE.Vector3): [number, number, number] => [v.x, v.y, v.z];
