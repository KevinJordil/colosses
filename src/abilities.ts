import { say } from './say';
import { COLORS } from './arena';
import { gapOf } from './combat/body';
import type { Combat } from './combat/combat';
import { reachOf } from './combat/fists';
import { icon } from './icons';
import { photo, piecePhoto } from './photos';
import { pieceName, PIECES, type PieceId } from './pieces';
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
const count = (n: number, one: string) => `${n} ${one}${n > 1 ? 's' : ''}`;

/** Une commande de la barre : la photo de ce qui la donne, la touche, le nom, et une ligne qui dit où elle en est. */
interface Slot {
  root: HTMLElement;
  key: HTMLElement;
  name: HTMLElement;
  line: HTMLElement;
  fill: HTMLElement;
  /** Ce que montre la photo en ce moment. */
  shown: string;
}

/** Les trois gestes de la machine : comment on les fait, et comment on les dit la première fois. */
const GESTURES: Record<Move, { slot: string; how: string; fresh: string; does: string }> = {
  Sprint: { slot: '#sprint', how: 'Tiens pour foncer', fresh: 'tu peux sprinter', does: 'Tiens [Maj] : ta machine s’emballe.' },
  Saut: { slot: '#jump', how: 'Tiens, puis lâche', fresh: 'tu peux sauter', does: 'Tiens [Espace] pour prendre ton élan, lâche pour bondir.' },
  Plongée: { slot: '#dive', how: 'Tiens pour creuser', fresh: 'tu peux plonger sous le sable', does: 'Tiens [KeyX], lâche pour remonter. Dessous, personne ne te touche.' },
};

/** Ce qui agit sans qu'on y touche, et son nom court. Les tourelles y entrent toutes seules : tout ce qui a un tube. */
const ALONE: Partial<Record<PieceId, string>> = {
  canon: 'Canon', boule: 'Boule', flammes: 'Flammes', cracheur: 'Feu arrière', acide: 'Acide', scie: 'Scie', herisson: 'Pics', fumigene: 'Fumée', graisse: 'Graisse',
};
const sight = () => {
  const svg = icon('tourelle');
  svg.classList.add('photo');
  return svg;
};
/** Une nouveauté reste affichée jusqu'à ce qu'on s'en serve, ou ce temps-là. */
const NEWS = 12;

interface Chip {
  root: HTMLElement;
  count: HTMLElement;
  beat: number;
}
interface News {
  id: string;
  picture: HTMLElement;
  title: string;
  line: string;
  used: () => boolean;
}

/**
 * La barre de commandes : à tout moment, ce que ma machine sait faire et avec quelle touche. En petit, à droite, ce qui tire tout seul.
 * Rien n'est écrit d'avance : tout vient des pièces et des transformations qu'elle porte vraiment.
 */
export class Abilities implements Part {
  private salvo = this.slot('#salvo');
  private punch = this.slot('#punch');
  private ward = this.slot('#ward');
  private moves = (Object.keys(MOVES) as Move[]).map((id) => ({ id, slot: this.slot(GESTURES[id].slot) }));
  private post = this.slot('#harpoon');
  private board = this.slot('#grapple');
  private alone = $('#alone');
  private chips = new Map<string, Chip>();
  private fresh = $('#fresh');
  private known: Set<string> | null = null;
  private queue: News[] = [];
  private news: News | null = null;
  private left = 0;
  private look = 0;
  private worn = '';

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
    arena.on('hurt', ({ who, by, cause }) => {
      if (who === arena.me?.id && cause === 'choc') this.beat('herisson');
      if (by !== arena.me?.id) return;
      const { blow } = combat.board.ledger.last;
      if (blow === 'balles') this.beat('tourelles');
      else if (blow === 'flammes') this.beat(arena.me.machine.sprinting ? 'cracheur' : 'flammes');
      else this.beat(blow);
    });
    arena.on('shell', ({ by, warn }) => by === arena.me?.id && warn === 0 && this.beat('canon'));
    arena.on('smoke', ({ who }) => who === arena.me?.id && this.beat('fumigene'));
    arena.on('grease', ({ by }) => by === arena.me?.id && this.beat('graisse'));
    arena.on('reborn', ({ who }) => who === arena.me?.id && this.begin());
  }

  private slot(id: string): Slot {
    const root = $(id);
    return { root, key: root.querySelector('kbd')!, name: root.querySelector('b')!, line: root.querySelector('small')!, fill: root.querySelector('.fill')!, shown: '' };
  }

  /** Une machine neuve : on part de ce qu'elle a, sans rien annoncer. */
  begin() {
    this.known = null;
    this.queue = [];
    this.news = null;
    this.fresh.hidden = true;
    this.look = 0;
    this.worn = '';
  }

  update(dt: number) {
    const { me } = this.stage.arena;
    // Les jauges glissent à chaque image ; les mots, dix fois par seconde.
    this.gauges();
    this.announce(dt);
    for (const c of this.chips.values()) if (c.beat > 0 && (c.beat -= dt) <= 0) c.root.classList.remove('on');
    if ((this.look -= dt) > 0) return;
    this.look = 0.1;
    if (!me.alive) return;
    this.fire();
    this.jab();
    this.stunts();
    this.crew();
    this.watch();
    this.solo();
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
    let [small, big, siege] = [0, 0, 0];
    let best: PieceId | null = null;
    for (const { id, guns } of machine.fittings) if (guns.length) {
      const n = PIECES[id].boost.guns ?? guns.length;
      if (id === 'canon') siege += n;
      else if (/mitrailleuse/i.test(PIECES[id].name)) small += n;
      else big += n;
      best = id;
    }
    const full = charge >= 1;
    salvo.root.classList.toggle('ready', full && shown);
    salvo.root.classList.toggle('full', full);
    salvo.root.classList.toggle('aiming', aiming);
    if (best) this.picture(salvo, best, () => piecePhoto(best, me.base));
    say(salvo.name, aiming ? (held >= 1 ? 'Lâche !' : 'Vise…') : 'Salve');
    const guns = [small && count(small, 'mitrailleuse'), big && count(big, 'tourelle'), siege && count(siege, 'canon')].filter(Boolean).join(', ');
    say(salvo.line, aiming ? 'Le cercle se resserre' : full && shown ? 'Tiens, vise, lâche' : full ? 'Prête, trop loin' : guns || 'Obus de bord');
  }

  /** Le coup de poing : le nom de celui qui prendrait le coup, ou de combien il manque. */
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
    const close = foe ?? combat.fists.target(me, null, 40);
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
      say(ward.line, bare ? 'Brisée, un instant' : 'Tiens : tu pares');
    }
    say(punch.line, foe ? 'Tiens : coup lourd' : close ? `${close.name} : encore ${Math.max(1, Math.round(gapOf(me.machine, close.machine) - reachOf(me)))} m` : 'De tout près');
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
    const { machine, evolution } = me;
    const can = movesOf(machine);
    const { leap } = machine.flight;
    for (const { id, slot } of this.moves) {
      const { root, name, line } = slot;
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
      say(line, tired ? 'Reprend son souffle' : id === 'Plongée' && busy ? 'Lâche pour remonter' : id === 'Plongée' && leap.phase === 'vol' ? 'Tiens : tu plonges en retombant' : id === 'Sprint' && evolution.stats.sprint > 100 ? 'Tiens tant que tu veux' : GESTURES[id].how);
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
    say(post.line, near ? `${foe.name} à portée` : this.links.titan < 160 ? 'Le Titan à portée' : 'Vise et harponne toi-même');

    const n = units.aboard(me);
    const able = n.abordeur + n.pillard;
    // Les grappins sont déjà partis vers quelqu'un.
    const target = units.hunted?.() ?? null;
    // Celle qui est à genoux d'abord, comme la touche.
    const prey = target ?? arena.foes(me).find((f) => this.combat.kneeling(f) && units.gap(me, f) < 160) ?? foe;
    const gap = prey ? units.gap(me, prey) : Infinity;
    const down = !!prey && this.combat.kneeling(prey) && gap < 160;
    board.root.hidden = !able && !target && !down;
    if (board.root.hidden) return;
    const tone = Math.max(0, (COLORS as readonly string[]).indexOf(me.color));
    this.picture(board, `abordeur-${tone}`, () => photo(`abordeur-${tone}`));
    const wait = Math.ceil(units.rewinding?.() ?? 0);
    board.root.classList.toggle('ready', !target && !wait && gap < RAID.forget);
    board.root.classList.toggle('aiming', !!target || (down && !wait));
    say(board.name, target ? 'Rappeler' : 'Aborder');
    say(board.line, target ? `Grappins sur ${target.name}` : wait ? `Grappins prêts dans ${wait} s` : down ? `${prey!.name} est à genoux !`
      : prey && gap < RAID.forget ? `${prey.name} à ${Math.max(0, Math.round(gap / 5) * 5)} m, encore debout` : `${count(able, 'homme')}, personne en vue`);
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

  /** Ce qui agit tout seul, en petit. */
  private solo() {
    const { me } = this.stage.arena;
    const { fittings, evolution } = me.machine;
    const { combat } = this;
    let [guns, stuck] = [0, 0];
    let gun: PieceId | null = null;
    const others: PieceId[] = [];
    for (const f of fittings) {
      if (f.guns.length && f.id !== 'canon') {
        const n = PIECES[f.id].boost.guns ?? f.guns.length;
        guns += n;
        if (combat.jammed(me, f.id)) stuck += n;
        gun ??= f.id;
      }
    }
    for (const id of evolution.pieces.keys()) if (ALONE[id]) others.push(id);
    const sign = [guns, stuck, gun, ...others.map((id) => `${id}${combat.jammed(me, id)}`)].join();
    if (sign === this.worn) return;
    this.worn = sign;
    const wanted = new Set<string>(others);
    if (guns) wanted.add('tourelles');
    for (const [id, c] of this.chips) if (!wanted.has(id)) {
      c.root.remove();
      this.chips.delete(id);
    }
    const list = this.alone.querySelector('ul')!;
    const chip = (id: string, picture: () => HTMLElement, name: string, title: string) => {
      let c = this.chips.get(id);
      if (!c) {
        const root = el('li');
        const n = el('em');
        root.append(picture(), n, el('span', '', name));
        root.title = title;
        list.append(root);
        this.chips.set(id, (c = { root, count: n, beat: 0 }));
      }
      return c;
    };
    if (guns && gun) {
      const c = chip('tourelles', () => piecePhoto(gun!, me.base), 'Tourelles', 'Tes tourelles tirent toutes seules sur l’ennemi le plus proche');
      say(c.count, stuck ? `${guns - stuck}/${guns}` : `×${guns}`);
      c.root.classList.toggle('stuck', stuck > 0);
    }
    for (const id of others) {
      const c = chip(id, () => piecePhoto(id, me.base), ALONE[id]!, `${pieceName(id, me.base)} : ${PIECES[id].what}`);
      const jam = combat.jammed(me, id);
      say(c.count, jam ? 'enrayé' : '');
      c.root.classList.toggle('stuck', jam);
    }
    this.alone.hidden = !this.chips.size;
  }

  /** Ça vient de tirer, de brûler, de cogner : la case s'allume. */
  private beat(id: string) {
    const c = this.chips.get(id);
    if (!c) return;
    c.beat = 0.35;
    c.root.classList.add('on');
  }
}
