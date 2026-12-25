import * as THREE from 'three';
import type { Fighter } from '../arena';
import { pieceCard } from '../cards';
import { pieceName, PIECES, type PieceId } from '../pieces';
import { places } from '../places';
import { broad } from '../settings';
import { hidden, turretsOf } from './body';
import type { Combat } from './combat';
import { TITAN } from './events';
import { Gunner } from './gunner';
import { PREY } from './salvo';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
};
/** N'écrit que ce qui change : la page ne se redessine pas pour rien. */
const say = (e: Element, text: string) => e.textContent !== text && (e.textContent = text);

interface Tag {
  root: HTMLElement;
  name: HTMLElement;
  prize: HTMLElement;
  bar: HTMLElement;
  note: HTMLElement;
  /** Où en est son blindage. */
  crack: HTMLElement;
  /** Secondes depuis le dernier coup vu, et depuis qu'il me tire dessus. */
  hit: number;
  /** Dégâts que je lui fais : le chiffre s'additionne tant que ça tape. */
  dealt: HTMLElement;
  sum: number;
  calm: number;
}

/** Tout ce que le combat écrit à l'écran : ma coque, celle des autres, qui a détruit qui. */
export class Board {
  private hull = el('div');
  private fill = el('i');
  private lost = el('i', 'lost');
  private crack = el('i', 'crack');
  private count = el('b');
  private salvo = $('#salvo');
  private bite = $('#devour');
  /** Le bord de l'écran rougit : quand la coque est au plus bas, et un éclat à chaque gros coup. */
  private danger = el('div');
  /** D'où vient le coup : un arc rouge autour du centre. */
  private arcs: { box: HTMLElement; by: number; rest: number }[] = [];
  private mood = el('span');
  private feed = el('ul');
  private tags = new Map<number, Tag>();
  private alert = el('div');
  private order = el('b');
  private escape = el('span');
  private tear = el('i');
  private panel = el('section');
  private cards = el('div', 'saved');
  private clock = el('strong');
  private title = el('h2', 'enseigne');
  private heat = el('div');
  private zone = el('div');
  private spots: HTMLElement[] = [];
  private shown = 1;
  private p = new THREE.Vector3();
  private dealt: PieceId[] | null = null;

  /** Le dernier coup reçu par celui qui tombe, si sa machine l'a dit. Ce tableau l'écoute avant que le combat ne l'appelle. */
  private cause = '';

  constructor(private combat: Combat) {
    combat.stage.hud.tell = (...bits) => this.tell(...bits);
    combat.stage.arena.on('down', ({ cause }) => (this.cause = cause ?? ''));
    this.hull.id = 'hull';
    const track = el('div');
    track.append(this.lost, this.fill, this.crack, this.mood);
    this.hull.append(el('span', '', 'Coque'), track, this.count);
    $('#level').before(this.hull);
    this.feed.id = 'feed';
    this.feed.setAttribute('role', 'status');
    this.alert.id = 'hooked';
    this.alert.hidden = true;
    const gauge = el('div');
    gauge.append(this.tear);
    this.alert.append(this.order, gauge, this.escape);
    this.panel.id = 'fallen';
    this.panel.hidden = true;
    this.panel.append(this.title, this.cards, this.clock);
    $('#note').before(this.alert);
    this.danger.id = 'danger';
    const ring = el('div');
    ring.id = 'struck';
    for (let i = 0; i < 3; i++) {
      const box = el('i');
      ring.append(box);
      this.arcs.push({ box, by: -9, rest: 0 });
    }
    document.body.append(this.danger, ring, this.feed, this.panel);
    this.heat.id = 'heat';
    this.heat.append(el('i'));
    this.zone.id = 'zone';
    $('#seat').append(this.heat, this.zone);
    for (let i = 0; i < 3; i++) {
      const s = el('div', 'spot');
      s.hidden = true;
      this.spots.push(s);
      $('#seat').append(s);
    }
  }

  begin() {
    this.feed.replaceChildren();
    for (const t of this.tags.values()) t.root.remove();
    this.tags.clear();
    this.panel.hidden = this.alert.hidden = true;
    this.shown = 1;
    this.dealt = null;
    this.combat.stage.hud.begin(this.combat.stage.arena.me.color);
  }

  /** Une ligne à droite, qui s'efface. Les noms gardent leur couleur. */
  tell(...bits: (string | Fighter)[]) {
    const li = el('li');
    for (const b of bits) {
      if (typeof b === 'string') li.append(b);
      else {
        const name = el('b', '', this.combat.nameOf(b.id));
        name.style.color = b.color;
        li.append(name);
      }
    }
    this.feed.prepend(li);
    while (this.feed.children.length > 3) this.feed.lastChild!.remove();
    li.addEventListener('animationend', () => li.remove());
  }

  /** Un coup vient d'arriver quelque part. */
  hit(f: Fighter, by: number, amount: number, cause = '') {
    const { me } = this.combat.stage.arena;
    if (f === me && by !== me.id && cause !== 'feu') this.struck(by, amount / f.sturdy);
    // La tempête use tout le monde : ce n’est pas une raison de montrer ceux qui sont loin.
    if (by >= 0) this.tag(f).hit = 0;
    if (f === me && by >= 0) {
      const foe = this.combat.stage.arena.fighter(by);
      if (foe) this.tag(foe).hit = 0;
    }
    if (by !== me.id || f === me) return;
    const t = this.tag(f);
    t.sum += amount;
    t.calm = 0;
  }

  /** Un arc dit d'où ça vient ; un gros coup fait rougir les bords. */
  private struck(by: number, rough: number) {
    const from = this.combat.stage.arena.fighter(by)?.machine.position ?? (by === TITAN ? this.combat.bench.titan.position : null);
    if (rough > 0.05) this.danger.animate([{ opacity: Math.min(1, 0.4 + rough * 4) }, { opacity: 0 }], { duration: 480, easing: 'ease-out', composite: 'add' });
    if (!from) return;
    const arc = this.arcs.find((a) => a.by === by) ?? this.arcs.reduce((a, b) => (a.rest < b.rest ? a : b));
    if (arc.by === by && arc.rest > 0.75 && rough < 0.05) return;
    const { camera, arena } = this.combat.stage;
    const way = camera.getWorldDirection(this.p);
    const { position } = arena.me.machine;
    const turn = Math.atan2(way.x, way.z) - Math.atan2(from.x - position.x, from.z - position.z);
    Object.assign(arc, { by, rest: 1 });
    arc.box.style.rotate = `${turn.toFixed(3)}rad`;
    arc.box.animate([{ opacity: Math.min(1, 0.45 + rough * 7), scale: rough > 0.05 ? 0.9 : 1 }, { opacity: 0, scale: 1 }], { duration: rough > 0.05 ? 1100 : 600, easing: 'ease-in' });
  }

  /** Un blindage vient de lâcher. */
  split(f: Fighter, by: number) {
    const { arena, hud } = this.combat.stage;
    if (f === arena.me) hud.note('Ton blindage a lâché ! Tu te traînes et tout te fait plus mal. Couvre-toi', 4, '#ff6a4a');
    else if (by === arena.me.id) {
      this.tag(f).hit = 0;
      hud.stamp('Éventrée', `${f.name} est ouverte : fonce dedans`, '#ff8a3c');
    }
  }

  broke(f: Fighter, by: number, what: string) {
    const { hud, arena } = this.combat.stage;
    const thing = what === 'train' ? 'train' : pieceName(what as PieceId, f.base);
    if (f === arena.me) hud.note(what === 'train' ? 'Ton train roulant est touché : tu ralentis' : `${thing} : enrayée`, 3, '#ff6a4a');
    else if (by === arena.me.id) hud.note(what === 'train' ? `Train touché : ${f.name} ralentit` : `Tourelle de ${f.name} enrayée`, 2.6);
  }

  fell(f: Fighter, by: number) {
    const { arena, hud } = this.combat.stage;
    const killer = arena.fighter(by);
    if (killer) f === arena.me ? this.tell(killer, this.cause === 'devoree' ? ' t’a dévoré' : ' t’a détruit') : killer === arena.me ? this.tell(this.cause === 'devoree' ? 'Tu as dévoré ' : 'Tu as détruit ', f) : this.tell(killer, ' a détruit ', f);
    else if (by === TITAN) f === arena.me ? this.tell('Le Titan t’a détruit') : this.tell('Le Titan a détruit ', f);
    else if (f !== arena.me) this.tell(f, ' est en miettes');
    if (killer === arena.me && f !== arena.me) this.cause === 'devoree' ? hud.stamp('Dévorée', `${f.name} passe au broyeur`, '#ffc04d', 2.6) : hud.stamp('Détruite', `Avale la carcasse de ${f.name}`, '#ffc04d', 2.6);
    if (f === arena.me) this.title.textContent = killer ? `${this.cause === 'devoree' ? 'Dévoré' : 'Détruit'} par ${killer.name}` : by === TITAN ? 'Détruit par le Titan' : this.cause === 'tempete' ? 'Avalé par la tempête' : this.cause === 'effondrement' ? 'Écrasé par un bâtiment' : 'Ta machine est détruite';
  }

  robbed(victim: Fighter, thief: Fighter, piece: PieceId) {
    const { arena, hud } = this.combat.stage;
    const name = PIECES[piece].name;
    if (victim === arena.me) hud.note(`${thief.name} t’a arraché : ${name}`, 4.5, '#ff6a4a');
    else if (thief !== arena.me) this.tell(thief, ` a volé ${name} à `, victim);
  }

  /** Un harpon vient de mordre chez moi. */
  hooked() {
    this.combat.stage.shake(0.3);
  }

  chosen(id: PieceId) {
    for (const c of this.cards.children) c.classList.toggle('picked', (c as HTMLElement).dataset.id === id);
  }

  /** Son étiquette est-elle à l'écran ? */
  names(f: Fighter) {
    return this.tags.get(f.id)?.root.hidden === false;
  }

  private tag(f: Fighter) {
    let t = this.tags.get(f.id);
    if (!t) {
      const [root, label, name, prize, dealt, track, bar, crack, note] = [el('div', 'foe'), el('b'), el('span', 'who', f.name), el('i'), el('em'), el('div'), el('i'), el('i', 'crack'), el('span')];
      root.style.setProperty('--team', f.color);
      track.append(bar, crack);
      label.append(name, prize);
      root.append(label, dealt, track, note);
      root.hidden = true;
      $('#labels').append(root);
      this.tags.set(f.id, (t = { root, name, prize, bar, crack, note, dealt, hit: 99, sum: 0, calm: 9 }));
    }
    return t;
  }

  update(dt: number) {
    const { stage, bench } = this.combat;
    const { me } = stage.arena;
    const vital = this.combat.of(me);
    const share = THREE.MathUtils.clamp(me.hull / me.sturdy, 0, 1);
    this.shown += (share - this.shown) * Math.min(1, dt * (share < this.shown ? 1.6 : 9));
    this.fill.style.width = `${(share * 100).toFixed(1)}%`;
    this.lost.style.width = `${(Math.max(share, this.shown) * 100).toFixed(1)}%`;
    this.hull.classList.toggle('low', share < 0.35);
    this.hull.classList.toggle('safe', vital.safe > 0);
    say(this.count, String(Math.ceil(Math.max(0, me.hull))));
    say(this.mood, vital.safe > 0 ? `Intouchable ${Math.ceil(vital.safe)} s` : this.combat.armour.open(me) > 0 ? 'Éventrée' : vital.burning > 0 ? 'En feu' : vital.corroded > 0 ? 'Rongée par l’acide' : vital.slick > 0 ? 'Ça glisse' : vital.calm > 8 && share < 1 ? 'Se répare' : '');
    this.battery(dt);
    this.others(dt);
    this.caught();
    this.reborn(vital.back, vital.choices);
    if (bench.seated) this.sights();
  }

  /** Ma bordée, mon blindage, et la proie à portée de gueule. */
  private battery(dt: number) {
    const { salvo, armour, stage } = this.combat;
    const { me } = stage.arena;
    const share = me.alive ? me.hull / me.sturdy : 1;
    for (const a of this.arcs) a.rest -= dt;
    this.crack.style.width = `${(armour.worn(me) * 100).toFixed(0)}%`;
    this.hull.classList.toggle('split', armour.open(me) > 0);
    this.danger.classList.toggle('dying', me.alive && share < 0.3);
    const { charge, held, aiming, shown } = salvo.mine;
    this.salvo.hidden = !shown;
    if (shown) {
      this.salvo.classList.toggle('full', charge >= 1);
      this.salvo.classList.toggle('aiming', aiming);
      this.salvo.style.setProperty('--full', `${((aiming ? held : charge) * 100).toFixed(0)}%`);
      say(this.salvo.querySelector('kbd')!, broad());
      say(this.salvo.querySelector('b')!, aiming ? (held >= 1 ? 'Lâche !' : 'Tiens…') : 'Bordée');
    }
    const prey = armour.prey(me);
    this.bite.hidden = !prey;
  }

  /** Le nom et la coque au-dessus des autres machines : de près, ou quand ça chauffe. */
  private others(dt: number) {
    const { stage, turrets, bench } = this.combat;
    const { me, fighters } = stage.arena;
    const [w, h] = [innerWidth, innerHeight];
    for (const f of fighters) {
      if (f === me) continue;
      const t = this.tag(f);
      t.hit += dt;
      if ((t.calm += dt) > 1.6) t.sum = 0;
      const id = `foe:${f.id}`;
      const { machine } = f;
      const far = machine.position.distanceTo(me.machine.position);
      const angry = turrets.aims.get(f) === me || this.combat.cables.live.get(f.id)?.who === me.id;
      if (!f.alive || hidden(f) || !(far < 130 || t.hit < 5 || angry)) {
        places.hide(id, t.root);
        continue;
      }
      // Depuis le siège on regarde de près : l'étiquette monte, pour laisser voir la cible.
      const lift = machine.plan.h * 0.6 + (bench.seated ? 6 : 3.6) * machine.plan.u;
      const p = this.p.copy(machine.body.position).setY(machine.body.position.y + lift).project(stage.camera);
      let [x, y] = [(p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h];
      const out = p.z > 1 || x < 0 || x > w || y < 0 || y > h;
      // Hors de l'écran, seul celui qui me tire dessus garde une flèche au bord.
      if (out && !angry && t.hit > 3) {
        places.hide(id, t.root);
        continue;
      }
      if (out) {
        if (p.z > 1) x = w - x;
        x = x < w / 2 ? 0 : w;
        y = h * 0.4;
      }
      y = Math.min(y, h * 0.72);
      // Jamais sur le viseur.
      if (bench.seated && Math.abs(x - w / 2) < 150) y = Math.min(y, h / 2 - 110);
      const open = this.combat.armour.open(f) > 0;
      t.crack.style.width = `${(open ? 0 : this.combat.armour.worn(f) * 100).toFixed(0)}%`;
      t.root.classList.toggle('split', open);
      t.root.classList.toggle('angry', angry);
      t.root.classList.toggle('fresh', t.hit < 0.15);
      t.bar.style.width = `${((100 * f.hull) / f.sturdy).toFixed(0)}%`;
      const prize = this.combat.stakes.bounty(f);
      t.root.classList.toggle('wanted', prize > 0);
      say(t.name, `${out ? (x < w / 2 ? '‹ ' : '› ') : ''}${f.name}`);
      say(t.prize, prize ? `prime ${prize}` : '');
      say(t.dealt, t.sum >= 1 ? `−${Math.round(t.sum)}` : '');
      say(t.note, open ? (f.hull < f.sturdy * PREY ? 'à dévorer' : 'éventrée') : this.combat.stakes.frenzied(f) ? 's’emballe' : this.combat.of(f).safe > 0 ? 'intouchable' : angry ? 'te tire dessus' : this.combat.jammed(f, 'train') ? 'ralenti' : '');
      places.set(id, t.root, x, y, 0, 120);
    }
  }

  /** On me tient au bout d'un câble : qui, quoi, et comment s'en sortir. */
  private caught() {
    const { stage, cables } = this.combat;
    const { me } = stage.arena;
    const [c] = cables.holding(me);
    this.alert.hidden = !c || !me.alive;
    if (!c?.piece) return;
    const { shapes, evolution } = me.machine;
    const ways = [shapes.has('foreuse') && 'plonge', shapes.has('ciseaux') && 'saute', evolution.stats.sprint > 0 && 'sprinte'].filter(Boolean) as string[];
    say(this.order, `${this.combat.nameOf(c.by)} t’arrache : ${PIECES[c.piece].name}`);
    say(this.escape, ways.length ? `${ways[0][0].toUpperCase()}${ways.join(' ou ').slice(1)} avec Espace pour casser le câble !` : 'Éloigne-toi à fond : le câble finira par casser');
    this.tear.style.width = `${Math.min(1, c.torn) * 100}%`;
  }

  /** Mon retour : trois pièces, une seule à garder. */
  private reborn(back: number | null, choices: PieceId[]) {
    this.panel.hidden = back === null;
    if (back === null) {
      this.dealt = null;
      return;
    }
    // Trop tard pour revenir : on le dit, et il n'y a rien à choisir.
    if (this.combat.tooLate(back)) {
      say(this.clock, 'La partie finit avant ton retour. Ton poids compte quand même.');
      this.cards.replaceChildren();
      this.dealt = [];
      return;
    }
    say(this.clock, `Retour dans ${Math.max(1, Math.ceil(back))} s`);
    if (this.dealt) return;
    this.dealt = choices;
    const { base } = this.combat.stage.arena.me;
    this.cards.replaceChildren(...choices.map((id, i) => {
      const card = pieceCard(id, base, i + 1);
      card.dataset.id = id;
      card.addEventListener('click', () => this.combat.keep(i));
      return card;
    }));
    const said = choices.length > 1 ? 'Sauve une pièce de l’épave' : choices.length ? 'Cette pièce est sauvée' : 'Rien à sauver : tu repars de zéro';
    const line = el('p');
    line.append(el('span', 'enseigne', said));
    this.cards.prepend(line);
    if (choices[0]) this.chosen(choices[0]);
  }

  /** Dans le siège : la chauffe, ce qu'on va casser, et deux losanges là où ça fait mal. */
  private sights() {
    const { stage, gunner } = this.combat;
    const { heat, jammed, aim, bite, small } = gunner;
    this.heat.classList.toggle('jammed', jammed);
    this.heat.classList.toggle('cold', heat < 0.02);
    $('#seat').classList.toggle('shooting', gunner.firing);
    (this.heat.firstChild as HTMLElement).style.height = `${heat * 100}%`;
    $('#reticle').classList.toggle('biting', bite > 0.3);
    const says = aim ? Gunner.says(aim.hit.part) : null;
    this.zone.hidden = !says && !small && !jammed;
    this.zone.classList.toggle('jammed', jammed);
    if (jammed) say(this.zone, 'Trop chaud, laisse refroidir');
    else if (small) say(this.zone, small);
    else if (says) say(this.zone, says.what ? `${says.name} : ${says.what}` : says.name);

    // Deux endroits qui valent le coup, sur la machine qu'on regarde.
    const spots: { at: THREE.Vector3; on: boolean }[] = [];
    const foe = this.watched();
    if (foe) {
      const { machine } = foe;
      const { camera } = stage;
      const across = Math.sign(Math.cos(machine.yaw) * (camera.position.x - machine.position.x) - Math.sin(machine.yaw) * (camera.position.z - machine.position.z)) || 1;
      const { girth } = machine.plan.handling;
      const low = machine.body.position.y - machine.plan.h * 0.5 - 0.3 * machine.plan.u;
      if (!this.combat.jammed(foe, 'train')) spots.push({ at: new THREE.Vector3(machine.position.x + Math.cos(machine.yaw) * across * girth * 0.8, low, machine.position.z - Math.sin(machine.yaw) * across * girth * 0.8), on: aim?.hit.part === 'train' });
      const seen = new Set<string>();
      for (const { piece, gun, k } of turretsOf(machine)) {
        if (seen.size > 1 || seen.has(piece) || this.combat.jammed(foe, piece)) continue;
        seen.add(piece);
        const at = gun.getWorldPosition(new THREE.Vector3());
        spots.push({ at: at.setY(at.y + 1.1 * k), on: aim?.hit.part === piece });
      }
    }
    this.spots.forEach((s, i) => {
      const spot = spots[i];
      s.hidden = !spot;
      if (!spot) return;
      const p = spot.at.project(stage.camera);
      s.hidden = p.z > 1 || Math.abs(p.x) > 1;
      s.classList.toggle('on', spot.on);
      s.style.transform = `translate(${((p.x * 0.5 + 0.5) * innerWidth).toFixed(0)}px, ${((0.5 - p.y * 0.5) * innerHeight).toFixed(0)}px) translate(-50%, -50%) rotate(45deg)`;
    });
  }

  /** L'ennemi le plus près du viseur, à portée de mitrailleuse. */
  private watched(): Fighter | null {
    const { stage, gunner } = this.combat;
    const { me, fighters } = stage.arena;
    const way = stage.camera.getWorldDirection(new THREE.Vector3());
    let best: Fighter | null = null;
    let least = 0.3;
    for (const f of fighters) {
      if (f === me || !this.combat.open(f) || hidden(f)) continue;
      const to = this.p.copy(f.machine.body.position).sub(stage.camera.position);
      if (to.length() > gunner.reach(me.machine.plan.u)) continue;
      const off = way.angleTo(to);
      if (off < least) [best, least] = [f, off];
    }
    return best;
  }
}
