import type { Landmark } from './landmarks';
import { keyline } from './keys';
import { calm, touch } from './settings';
import type { Part, Stage } from './stage';

/** Ce que le guide regarde pour savoir où en est le joueur. */
interface Links {
  readonly goal: Landmark | null;
  readonly seated: boolean;
  readonly map: boolean;
  /** Un bâtiment à ma mesure, tout près. */
  readonly wall: boolean;
  readonly gnawing: boolean;
  readonly crew: number;
  readonly fought: boolean;
  /** Où en est ma salve : `pleine`, `partie`, ou rien. */
  readonly broadside: string;
  /** Quelqu'un tout près a le blindage ouvert. */
  readonly gash: boolean;
  /** Quelqu'un est à portée de bras, et le coup vient de partir. */
  readonly reach: boolean;
  readonly struck: boolean;
  /** Mètres jusqu'au Titan. */
  readonly titan: number;
}
interface Lesson {
  id: string;
  /** Utile en pleine bagarre ; les autres attendent le calme. */
  fight?: boolean;
  /** Le moment où ça sert. */
  when: () => boolean;
  /** Ce que le joueur vient de faire tout seul : plus rien à lui apprendre. */
  done: () => boolean;
  /** Le texte ; `[X]` dessine une touche. */
  say: () => string;
  /** Secondes à l'écran avant de considérer que c'est lu. */
  long?: number;
}

const KEY = 'colosses.appris';
/** Entre deux conseils, on laisse jouer. */
const REST = 5;

/**
 * Le premier match, sans tutoriel : une chose à la fois, quand elle devient utile, et plus jamais une fois sue.
 * Ce qui est appris est gardé dans ce navigateur.
 */
export class Guide implements Part {
  private box = document.querySelector<HTMLElement>('#hint')!;
  private known = new Set<string>();
  private now: Lesson | null = null;
  private shown = 0;
  private rest = 2;
  private since = 0;
  private from = { x: 0, z: 0 };
  private drove = 0;
  private lessons: Lesson[];
  private hadCards = false;
  private look = 0;

  constructor(private stage: Stage, private links: Links) {
    try {
      this.known = new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
    } catch { /* on réapprendra */ }
    const me = () => stage.arena.me;
    const foe = () => {
      const o = stage.arena.foes(me())[0];
      return o ? o.machine.position.distanceTo(me().machine.position) : Infinity;
    };
    const finger = touch();
    this.lessons = [
      {
        id: 'coque', long: 7, fight: true,
        when: () => me().alive && me().hull < me().sturdy * 0.4,
        done: () => false,
        say: () => 'Fuis ! Ta coque se répare seule quand plus personne ne te touche.',
      },
      {
        id: 'siege', long: 9, fight: true,
        when: () => links.seated,
        done: () => false,
        say: () => (finger ? 'Feu : ta mitrailleuse. Harpon : tiens appuyé pour lui arracher une pièce.' : '[Clic gauche] ta mitrailleuse. [Clic droit] tenu : le harpon, pour lui arracher une pièce.'),
      },
      {
        id: 'cartes',
        when: () => stage.hud.dealing,
        done: () => this.hadCards && !stage.hud.dealing,
        say: () => (finger ? 'Touche une carte. Ta machine roule toute seule.' : '[1] [2] [3] prend une carte. [Tab] range et rouvre les cartes.'),
        long: 20,
      },
      {
        id: 'conduire',
        when: () => true,
        done: () => this.drove > 22,
        say: () => (finger ? 'Touche le sable : ta machine y va.' : 'Conduis avec [KeyW][KeyA][KeyS][KeyD]. La souris tourne la caméra. [ClicD] envoie la machine où tu vises.'),
        long: 40,
      },
      {
        id: 'geant',
        when: () => this.known.has('conduire') && !links.goal && stage.hud.offered,
        done: () => !!links.goal,
        say: () => finger ? 'Touche le nom d’un géant : ta machine y va toute seule, en grattant.' : 'Vise un géant et fais [ClicD] : ta machine y va toute seule, en grattant.',
        long: 25,
      },
      {
        id: 'gratter', long: 9,
        when: () => me().machine.bounty > 0.12,
        done: () => false,
        say: () => 'Le sable noir et brillant est plein de ferraille. Reste dessus : ça gratte tout seul.',
      },
      {
        id: 'tourelles', long: 8, fight: true,
        when: () => links.fought && !links.seated,
        done: () => false,
        say: () => 'Tes tourelles tirent toutes seules. Passe derrière lui : dans le dos, tout fait moitié plus mal.',
      },
      {
        id: 'bordee', long: 16, fight: true,
        when: () => links.broadside === 'pleine' && !links.seated,
        done: () => links.broadside === 'partie',
        say: () => (finger ? 'Ta salve est prête. Tiens Salve : le cercle se resserre. Lâche quand il est petit, et tous tes tubes tirent.' : 'Ta salve est prête. Tiens [KeyQ] : le cercle se resserre. Lâche quand il est petit, et tous tes tubes tirent.'),
      },
      {
        id: 'ouverte', long: 8, fight: true,
        when: () => links.gash,
        done: () => false,
        say: () => `Son blindage est cassé ! Pendant quelques secondes, tout lui fait bien plus mal : frappe fort. Quand il tombe à genoux, ${finger ? 'touche Aborder' : '[KeyG] l’aborde'}.`,
      },
      {
        id: 'cogner', long: 12, fight: true,
        when: () => links.reach && !links.seated,
        done: () => links.struck,
        say: () => (finger ? 'Il est tout près. Touche Cogner : coup rapide. Tiens-le : coup lourd, il brise sa garde. Le bouton Garde te protège.' : 'Il est tout près. [Clic] : coup rapide. Tiens-le, puis lâche : coup lourd, il brise sa garde. [ClicD] tenu te protège.'),
      },
      {
        id: 'harponneur', long: 14, fight: true,
        when: () => this.known.has('tourelles') && !links.seated && foe() < 75,
        done: () => links.seated,
        say: () => (finger ? 'Touche Poste de tir : tu vises toi-même, et tu peux lui arracher une pièce.' : '[F] monte au poste de tir : tu vises toi-même, et tu peux lui arracher une pièce.'),
      },
      {
        id: 'equipage', long: 16,
        when: () => me().alive && me().purse >= 20 && this.known.has('cartes') && !stage.hud.dealing,
        done: () => links.crew > 0,
        say: () => (finger ? 'Ta ferraille paie des gens. Touche Tireur pour en recruter un.' : 'Ta ferraille paie des gens. [R] recrute un tireur.'),
      },
      {
        id: 'demolir', long: 14,
        when: () => links.wall && !links.gnawing && foe() > 130,
        done: () => links.gnawing,
        say: () => `${finger ? 'Touche ce bâtiment' : 'Vise ce bâtiment et fais [ClicD]'} pour le ronger. Recule dès qu’il penche !`,
      },
      {
        id: 'carte', long: 14,
        when: () => stage.time > 150 && foe() > 130 && !stage.hud.dealing,
        done: () => links.map,
        say: () => (finger ? 'Touche la carte, en haut à gauche, pour choisir où aller.' : '[M] ouvre la carte. Clique dessus pour choisir où aller.'),
      },
    ];
  }

  /** La toute première fois, l'équipage et le poste de tir n'arrivent à l'écran que le jour où ils servent. */
  private unveil() {
    const { arena } = this.stage;
    const { classList } = document.body;
    const crew = this.known.has('voir-equipage');
    const seat = this.known.has('voir-siege');
    if (!crew && (arena.me.purse >= 20 || this.links.crew > 0)) this.learn('voir-equipage');
    if (!seat && (this.links.titan < 260 || this.links.seated || arena.foes(arena.me).some((f) => f.machine.position.distanceTo(arena.me.machine.position) < 160))) this.learn('voir-siege');
    classList.toggle('no-crew', !crew);
    classList.toggle('no-seat', !seat);
  }

  /** Tout reprendre du début. */
  forget() {
    this.known.clear();
    this.save();
    this.drove = this.rest = 0;
  }
  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.known]));
    } catch { /* tant pis */ }
  }
  private learn(id: string) {
    this.known.add(id);
    this.save();
    if (this.now?.id !== id) return;
    this.now = null;
    this.box.hidden = true;
    this.rest = REST;
  }

  begin() {
    this.now = null;
    this.box.hidden = true;
    this.shown = this.drove = this.since = 0;
    this.rest = 2;
    this.hadCards = false;
    const { x, z } = this.stage.arena.me.machine.position;
    this.from = { x, z };
  }

  /** Le tuto a déjà tout montré : plus un mot. */
  graduate() {
    for (const l of this.lessons) this.known.add(l.id);
    this.save();
  }

  update(dt: number) {
    if (this.stage.arena.setup.school) return;
    this.unveil();
    if (this.lessons.every((l) => this.known.has(l.id))) return;
    this.since += dt;
    const { arena } = this.stage;
    // Le compte à rebours n'est pas le moment.
    if ((arena.setup.minutes && this.since < 4.2) || !arena.me.alive) {
      if (this.now) {
        this.box.hidden = true;
        this.now = null;
      }
      return;
    }
    const { x, z } = arena.me.machine.position;
    const step = Math.hypot(x - this.from.x, z - this.from.z);
    if (step < 20) this.drove += step;
    this.from = { x, z };
    if (this.now) this.shown += dt;
    this.rest -= dt;
    if ((this.look -= dt) > 0) return;
    this.look = 0.2;
    const cards = this.stage.hud.dealing;
    if (cards) this.hadCards = true;
    // Des cartes sur la table : plus un mot, sauf la toute première fois, pour dire ce que c'est.
    if (cards && this.now?.id !== 'cartes') {
      if (this.now) this.box.hidden = true;
      this.now = null;
      this.rest = 0;
      if (this.known.has('cartes')) return;
    }
    for (const l of this.lessons) if (!this.known.has(l.id) && l.done()) this.learn(l.id);
    const { now } = this;
    if (now) {
      if (this.shown > (now.long ?? 12)) return this.learn(now.id);
      // On nous tire dessus : la leçon attendra.
      if (!now.fight && this.links.fought) {
        this.now = null;
        this.box.hidden = true;
        this.rest = REST;
        return;
      }
      // Le moment est passé : on y reviendra.
      if ((this.shown > 3 || this.links.seated) && !now.when()) {
        this.now = null;
        this.box.hidden = true;
        this.rest = REST;
      }
      return;
    }
    if (this.rest > 0) return;
    const next = this.lessons.find((l) => !this.known.has(l.id) && (l.fight || !this.links.fought) && (!cards || l.id === 'cartes') && l.when());
    if (!next) return;
    this.now = next;
    this.shown = 0;
    this.box.replaceChildren(...keyline(next.say()));
    this.box.hidden = false;
    if (!calm()) this.box.animate([{ transform: 'translateY(-8px)', opacity: 0 }, {}], { duration: 220, easing: 'ease-out' });
  }
}
