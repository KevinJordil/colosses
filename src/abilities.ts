import { say } from './say';
import { COLORS } from './arena';
import type { Combat } from './combat/combat';
import { icon } from './icons';
import { photo, piecePhoto } from './photos';
import { PIECES, type PieceId } from './pieces';
import { cap, keyline, plain } from './keys';
import { calm, touch } from './settings';
import { SHAPES, type ShapeId } from './shapes/kinds';
import { MOVES, movesOf, spending, type Move } from './shapes/powers';
import type { Part, Stage } from './stage';
import { RAID } from './units/kinds';
import type { Units } from './units/units';
import './abilities.css';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
};

/** Une commande de la barre : la photo de ce qui la donne, la touche et le nom ; le fond dit où elle en est. */
interface Slot {
  root: HTMLElement;
  key: HTMLElement;
  name: HTMLElement;
  fill: HTMLElement;
  /** Ce que montre la photo en ce moment. */
  shown: string;
}

/** Les trois gestes de la machine : la case de chacun, et comment on les dit la première fois. */
const GESTURES: Record<Move, { slot: string; fresh: string; does: string }> = {
  Sprint: { slot: '#sprint', fresh: 'tu peux sprinter', does: 'Tiens [Maj] : ta machine s’emballe.' },
  Saut: { slot: '#jump', fresh: 'tu peux sauter', does: 'Tiens [Espace] pour prendre ton élan, lâche pour bondir.' },
  Plongée: { slot: '#dive', fresh: 'tu peux plonger sous le sable', does: 'Tiens [KeyX], lâche pour remonter. Dessous, personne ne te touche.' },
};

const sight = () => {
  const svg = icon('tourelle');
  svg.classList.add('photo');
  return svg;
};
/** Une nouveauté reste affichée jusqu'à ce qu'on s'en serve, ou ce temps-là. */
const NEWS = 12;

interface News {
  id: string;
  picture: HTMLElement;
  title: string;
  line: string;
  used: () => boolean;
}

/**
 * La barre de commandes : à tout moment, ce que ma machine sait faire et avec quelle touche. Une case n'est là que quand elle sert.
 * Rien n'est écrit d'avance : tout vient des pièces et des transformations qu'elle porte vraiment.
 */
export class Abilities implements Part {
  private salvo = this.slot('#salvo');
  private punch = this.slot('#punch');
  private ward = this.slot('#ward');
  private moves = (Object.keys(MOVES) as Move[]).map((id) => ({ id, slot: this.slot(GESTURES[id].slot) }));
  private post = this.slot('#harpoon');
  private board = this.slot('#grapple');
  private fresh = $('#fresh');
  private known: Set<string> | null = null;
  private queue: News[] = [];
  private news: News | null = null;
  private left = 0;
  private look = 0;

  constructor(private stage: Stage, private combat: Combat, private units: Units, private links: { readonly titan: number }) {
    const { arena } = stage;
    // Au doigt, chaque bouton tient lieu de sa touche, tant qu'on appuie.
    for (const { id, slot: { root } } of this.moves) {
      const press = (type: string) => dispatchEvent(new KeyboardEvent(type, { code: MOVES[id].code, cancelable: true }));
      root.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        root.setPointerCapture(e.pointerId);
        press('keydown');
      });
      for (const type of ['pointerup', 'pointercancel']) root.addEventListener(type, () => press('keyup'));
    }
    // Une seule façon d'aborder : la touche G, que l'équipage écoute déjà.
    this.board.root.addEventListener('click', () => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG', key: 'g' })));
    arena.on('reborn', ({ who }) => who === arena.me?.id && this.begin());
  }

  private slot(id: string): Slot {
    const root = $(id);
    return { root, key: root.querySelector('kbd')!, name: root.querySelector('b')!, fill: root.querySelector('.fill')!, shown: '' };
  }

  /** Une machine neuve : on part de ce qu'elle a, sans rien annoncer. */
  begin() {
    this.known = null;
    this.queue = [];
    this.news = null;
    this.fresh.hidden = true;
    this.look = 0;
  }

  update(dt: number) {
    const { me } = this.stage.arena;
    // Les jauges glissent à chaque image ; les mots, dix fois par seconde.
    this.gauges();
    this.announce(dt);
    if ((this.look -= dt) > 0) return;
    this.look = 0.1;
    if (!me.alive) return;
    this.fire();
    this.jab();
    this.stunts();
    this.crew();
    this.watch();
  }

  /** Change la photo d'une case, si ce n'est plus la bonne. */
  private picture(s: Slot, id: string, make: () => Element) {
    if (s.shown === id) return;
    s.shown = id;
    s.root.querySelector('.photo')?.remove();
    s.root.prepend(make());
  }

  private gauges() {
    const { me } = this.stage.arena;
    const { charge, held, aiming } = this.combat.salvo.mine;
    const { machine } = me;
    const width = (s: Slot, share: number) => {
      const w = `${(share * 100).toFixed(1)}%`;
      if (s.fill.style.width !== w) s.fill.style.width = w;
    };
    width(this.salvo, aiming ? held : charge);
    const { fists } = this.combat;
    width(this.punch, machine.cocked ? fists.winding(me) : fists.charge(me));
    // Les trois gestes puisent dans le même souffle.
    const cost = spending(machine);
    // Le bout clair, c'est ce que le saut en charge va prendre.
    const kept = cost ? (Math.max(0, 1 - cost / Math.max(0.01, machine.breath)) * 100).toFixed(0) : '';
    for (const { id, slot } of this.moves) if (!slot.root.hidden) {
      width(slot, machine.breath);
      const mine = id === 'Saut' ? kept : '';
      if (slot.fill.dataset.kept === mine) continue;
      slot.fill.dataset.kept = mine;
      slot.fill.style.background = mine ? `linear-gradient(90deg, var(--hot) ${mine}%, #ffe9b8 ${mine}%)` : '';
    }
  }

  /** La salve : ce qui part, et si ça peut partir. */
  private fire() {
    const { combat, salvo } = this;
    const { charge, held, aiming, shown } = combat.salvo.mine;
    const { me } = this.stage.arena;
    const { machine } = me;
    let best: PieceId | null = null;
    for (const { id, guns } of machine.fittings) if (guns.length) best = id;
    // Personne à portée : rien à tirer, donc rien à l'écran.
    salvo.root.hidden = !shown && !aiming;
    const full = charge >= 1;
    salvo.root.classList.toggle('ready', full && shown);
    salvo.root.classList.toggle('full', full);
    salvo.root.classList.toggle('aiming', aiming);
    if (best) this.picture(salvo, best, () => piecePhoto(best, me.base));
    say(salvo.name, aiming ? (held >= 1 ? 'Lâche !' : 'Vise…') : 'Salve');
  }

  /** Le coup de poing et la garde. */
  private jab() {
    const { punch, combat } = this;
    const { me } = this.stage.arena;
    this.picture(punch, 'poing', () => {
      const svg = icon('poing');
      svg.classList.add('photo');
      return svg;
    });
    // Souris prise, c'est le clic ; au curseur, la touche.
    const key = document.body.classList.contains('locked') ? 'Clic' : 'KeyC';
    this.key(punch, key);
    const foe = combat.fists.target(me);
    punch.root.hidden = !me.machine.cocked && !combat.fists.target(me, null, 40);
    punch.root.classList.toggle('ready', !!foe && combat.fists.charge(me) >= 1);
    punch.root.classList.toggle('aiming', me.machine.cocked);
    say(punch.name, me.machine.cocked ? (combat.fists.winding(me) >= 1 ? 'Lâche !' : 'Il arme…') : 'Cogner');
    // La garde ne sert que de tout près : sa case attend quelqu'un.
    const { ward } = this;
    ward.root.hidden = !combat.fists.target(me, null, 12);
    if (!ward.root.hidden) {
      this.key(ward, key === 'Clic' ? 'ClicD' : 'KeyZ');
      this.picture(ward, 'garde', () => {
        const svg = icon('garde');
        svg.classList.add('photo');
        return svg;
      });
      const bare = combat.fists.bare(me);
      ward.root.classList.toggle('ready', !bare);
      ward.root.classList.toggle('aiming', me.machine.guard);
    }
  }
  /** Change la touche dessinée sur une case. */
  private key(s: Slot, key: string) {
    if (s.key.dataset.key === key) return;
    const fresh = cap(key);
    s.key.replaceWith(fresh);
    s.key = fresh;
  }

  /** Sprint, saut, plongée : chacun sa case et sa touche. On ne montre que ceux qu'elle sait faire. */
  private stunts() {
    const { me } = this.stage.arena;
    const { machine } = me;
    const can = movesOf(machine);
    const { leap } = machine.flight;
    for (const { id, slot } of this.moves) {
      const { root, name } = slot;
      root.hidden = !can.includes(id);
      if (root.hidden) continue;
      const source = this.source(id);
      if (source) this.picture(slot, source, () => piecePhoto(source, me.base));
      const charging = id === 'Saut' && leap.phase === 'charge';
      const busy = id === 'Sprint' ? machine.sprinting : id === 'Plongée' ? machine.buried : charging || leap.phase === 'vol';
      const tired = !busy && machine.breath < 0.25;
      root.classList.toggle('ready', !tired);
      root.classList.toggle('aiming', busy);
      // Pendant qu'on charge un saut, le titre dit quoi faire maintenant.
      say(name, charging ? (leap.ripe(machine.breath) ? 'Lâche !' : 'Élan…') : id);
    }
  }
  /** La pièce ou la transformation qui donne ce mot-là. */
  private source(skill: Move): PieceId | ShapeId | null {
    const { shapes, evolution } = this.stage.arena.me.machine;
    if (skill !== 'Sprint') return [...shapes.keys()].find((id) => SHAPES[id].key === skill) ?? null;
    let best: PieceId | null = null;
    for (const id of evolution.pieces.keys()) if ((PIECES[id].boost.sprint ?? 0) > (best ? PIECES[best].boost.sprint ?? 0 : 0)) best = id;
    return best;
  }

  /** Le poste de tir, et l'abordage dès qu'il y a quelqu'un pour y aller. */
  private crew() {
    const { units, post, board } = this;
    const { arena } = this.stage;
    const { me } = arena;
    // Le poste n'est pas une pièce, toute machine en a un : pas de photo, le viseur qu'on y trouve.
    this.picture(post, 'viseur', sight);
    const [foe] = arena.foes(me);
    const near = foe && foe.machine.position.distanceTo(me.machine.position) < this.combat.gunner.reach(me.machine.plan.u);
    post.root.classList.toggle('ready', !!near || this.links.titan < 160);
    post.root.hidden = !near && this.links.titan >= 160;

    const n = units.aboard(me);
    const able = n.abordeur + n.pillard;
    // Les grappins sont déjà partis vers quelqu'un.
    const target = units.hunted?.() ?? null;
    // Celle qui est à genoux d'abord, comme la touche.
    const prey = target ?? arena.foes(me).find((f) => this.combat.kneeling(f) && units.gap(me, f) < 160) ?? foe;
    const gap = prey ? units.gap(me, prey) : Infinity;
    const down = !!prey && this.combat.kneeling(prey) && gap < 160;
    // La touche marche de plus loin ; la case ne vient que de près, ou quand il est à genoux.
    board.root.hidden = !target && !down && !(able && gap < 60);
    if (board.root.hidden) return;
    const tone = Math.max(0, (COLORS as readonly string[]).indexOf(me.color));
    this.picture(board, `abordeur-${tone}`, () => photo(`abordeur-${tone}`));
    const wait = Math.ceil(units.rewinding?.() ?? 0);
    board.root.classList.toggle('ready', !target && !wait && gap < RAID.forget);
    board.root.classList.toggle('aiming', !!target || (down && !wait));
    say(board.name, target ? 'Rappeler' : wait ? `Dans ${wait} s` : 'Aborder');
  }

  /** Une capacité qu'on n'avait pas il y a un instant : on l'annonce. */
  private watch() {
    const { me } = this.stage.arena;
    const { machine } = me;
    const now = new Set<string>(movesOf(machine));
    if (!this.board.root.hidden) now.add('Aborder');
    // La première fois qu'on embauche chaque métier : ce qu'il va faire. Il explique déjà la touche G.
    const hired = this.units.trades.news();
    if (hired) this.queue.push(hired);
    const { known } = this;
    this.known = known ? new Set([...known, ...now]) : now;
    if (!known) return;
    const finger = touch();
    for (const id of now) {
      if (known.has(id)) continue;
      if (id === 'Aborder') {
        if (hired || this.queue.some((o) => o.id === 'abordeur' || o.id === 'pillard')) continue;
        this.queue.push({ id, picture: photo(`abordeur-${Math.max(0, (COLORS as readonly string[]).indexOf(me.color))}`), title: 'Nouveau : tu peux aborder', line: finger ? 'Mets un ennemi à genoux, puis touche Aborder : tu passes chez lui avec tes gens.' : 'Mets un ennemi à genoux, puis appuie sur [G] : tu passes chez lui avec tes gens.', used: () => !!this.units.raiding(me) });
        continue;
      }
      const word = GESTURES[id as Move];
      const source = word && this.source(id as Move);
      if (!source) continue;
      this.queue.push({
        id, picture: piecePhoto(source, me.base), title: `Nouveau : ${word.fresh}`,
        line: finger ? plain(word.does) : word.does,
        used: () => (id === 'Sprint' ? machine.sprinting : id === 'Plongée' ? machine.buried : machine.air > 1.5),
      });
    }
  }

  /** Une nouveauté à la fois, quand rien d'autre ne parle : ni cartes, ni plaque frappée, ni combat. */
  private announce(dt: number) {
    // Ce qu'on a trouvé tout seul entre-temps n'est plus une nouvelle.
    if (this.queue.length) this.queue = this.queue.filter((o) => !o.used());
    const { news, fresh } = this;
    const quiet = !/\b(dealing|brawl)\b/.test(document.body.className) && $('#stamp').hidden && this.stage.arena.me.alive;
    if (news) {
      // Les cartes reviennent : elle attend dessous, sans user son temps.
      fresh.hidden = !quiet;
      if (!quiet) return;
      if ((this.left -= dt) > 0 && !news.used()) return;
      this.news = null;
      fresh.hidden = true;
      return;
    }
    if (!quiet || !this.queue.length) return;
    this.news = this.queue.shift()!;
    this.left = NEWS;
    const words = el('div');
    const line = el('span');
    line.append(...keyline(this.news.line));
    words.append(el('b', '', this.news.title), line);
    fresh.replaceChildren(this.news.picture, words);
    fresh.hidden = false;
    if (!calm()) fresh.animate([{ translate: '0 24px', opacity: 0 }, {}], { duration: 240, easing: 'ease-out' });
  }
}
