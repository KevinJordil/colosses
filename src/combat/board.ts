import * as THREE from 'three';
import type { Fighter } from '../arena';
import { pieceCard } from '../cards';
import { pieceName, PIECES, type PieceId } from '../pieces';
import { places } from '../places';
import { keyline } from '../keys';
import { calm, touch } from '../settings';
import { PATHS } from '../paths';
import { hidden, turretsOf } from './body';
import type { Combat } from './combat';
import { REVANCHE } from '../revanche';
import { TITAN } from './events';
import { Gunner } from './gunner';
import { Hits } from './hits';
import { BLOWS, Ledger, type Blow } from './ledger';
import { duel, SAID, verdict } from './odds';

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
  /** Ce que la coque vient de perdre : une bande claire qui se vide avec un temps de retard. */
  gone: HTMLElement;
  shown: number;
  /** Qui gagnerait, sa taille, sa voie, sa distance. */
  odds: HTMLElement;
  size: HTMLElement;
  way: HTMLElement;
  far: HTMLElement;
  /** Secondes avant de recalculer ce qui change lentement. */
  look: number;
}

/** Un coup que je prends, au bord de l'écran : d'où, qui, avec quoi, combien. */
interface Sting {
  box: HTMLElement;
  wedge: HTMLElement;
  text: HTMLElement;
  by: number;
  sum: number;
  /** Le plus gros coup de la série, et de quoi il vient. */
  worst: number;
  blow: Blow;
  rest: number;
}
/** Secondes à l'écran après le dernier coup. */
const STING = 2.2;
/** Parts de coque annoncées, une fois chacune, et de combien il faut remonter pour qu'elles se redisent. */
const STEPS = [0.5];
const AGAIN = 0.2;

/** Tout ce que le combat écrit à l'écran : ma coque, celle des autres, qui a détruit qui. */
export class Board {
  private hull = el('div');
  private fill = el('i');
  private lost = el('i', 'lost');
  private crack = el('i', 'crack');
  private count = el('b');
  /** Le bord de l'écran rougit : quand la coque est au plus bas, et un éclat à chaque gros coup. */
  private danger = el('div');
  /** D'où viennent les coups : une flèche au bord de l'écran, et trois mots. */
  private stings: Sting[] = [];
  /** Les seuils de coque déjà annoncés. */
  private told = [false];
  /** Qui a touché qui, et ce que je fais aux autres. */
  readonly ledger: Ledger;
  readonly hits: Hits;
  /** Ma dernière salve : quand son dernier obus tombe, sur qui, et si elle a touché. */
  private volley: { lands: number; foe: Fighter; hit: boolean } | null = null;
  /** Ma salve a touché : à brancher par le son. */
  onSalvo: (at: THREE.Vector3) => void = () => {};
  private why = el('div', 'why');
  private mood = el('span');
  private feed = el('ul');
  private tags = new Map<number, Tag>();
  private alert = el('div');
  private order = el('b');
  private escape = el('span');
  private way = '';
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
    this.ledger = new Ledger(combat);
    this.hits = new Hits(combat);
    const { arena } = combat.stage;
    arena.on('down', ({ cause }) => (this.cause = cause ?? ''));
    arena.on('reborn', ({ who }) => {
      this.ledger.forget(who);
      if (who === arena.me.id) this.told.fill(false);
    });
    arena.on('shell', ({ by, warn, flight }) => {
      if (by !== arena.me.id || warn <= 0) return;
      const foe = this.volley && this.volley.lands > combat.stage.time ? this.volley.foe : combat.salvo.target(arena.me)?.who;
      if (foe) this.volley = { lands: combat.stage.time + warn + flight, foe, hit: false };
    });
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
    this.panel.append(this.title, this.why, this.cards, this.clock);
    $('#note').before(this.alert);
    this.danger.id = 'danger';
    const ring = el('div');
    ring.id = 'struck';
    for (let i = 0; i < 3; i++) {
      const [box, wedge, text] = [el('div'), el('i'), el('span')];
      box.append(wedge, text);
      box.hidden = true;
      ring.append(box);
      this.stings.push({ box, wedge, text, by: -9, sum: 0, worst: 0, blow: 'autre', rest: 0 });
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
    this.dealt = this.volley = null;
    this.told.fill(false);
    this.ledger.begin();
    this.hits.begin();
    for (const s of this.stings) {
      s.rest = 0;
      s.box.hidden = true;
    }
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
    const { last } = this.ledger;
    this.hits.hit(f, last);
    if (last.blow !== 'salve' || !this.volley || this.volley.hit) return;
    this.volley.hit = true;
    this.onSalvo(f.machine.position);
  }

  /** Celui qui me tape : une flèche au bord de l'écran, son nom, son arme, et ce que ça m'a coûté. Un gros coup fait rougir les bords. */
  private struck(by: number, rough: number) {
    if (rough > 0.05) this.danger.animate([{ opacity: Math.min(1, 0.4 + rough * 4) }, { opacity: 0 }], { duration: 480, easing: 'ease-out', composite: 'add' });
    if (!this.placed(by)) return;
    const { blow, amount } = this.ledger.last;
    const s = this.stings.find((o) => o.by === by && o.rest > 0) ?? this.stings.reduce((a, b) => (a.rest < b.rest ? a : b));
    if (s.by !== by || s.rest <= 0) Object.assign(s, { by, sum: 0, worst: 0, blow });
    s.sum += amount;
    if (amount >= s.worst) [s.worst, s.blow] = [amount, blow];
    s.rest = STING;
    say(s.text, `${this.combat.nameOf(by)} : ${BLOWS[s.blow].one} −${Math.max(1, Math.round(s.sum))}`);
    s.box.classList.toggle('heavy', s.worst > this.combat.stage.arena.me.sturdy * 0.05);
    if (rough > 0.05 && !calm()) s.box.animate([{ scale: 1.35 }, { scale: 1 }], { duration: 180, easing: 'ease-out' });
  }
  private placed(by: number) {
    return this.combat.stage.arena.fighter(by)?.machine.position ?? (by === TITAN ? this.combat.bench.titan.position : null);
  }

  /** Les flèches suivent ceux qu'elles montrent, même quand la caméra tourne. */
  private point(dt: number) {
    const { camera, arena } = this.combat.stage;
    const way = camera.getWorldDirection(this.p);
    const look = Math.atan2(way.x, way.z);
    const { position } = arena.me.machine;
    for (const s of this.stings) {
      if (s.rest <= 0) continue;
      s.rest -= dt;
      const from = this.placed(s.by);
      s.box.hidden = s.rest <= 0 || !from;
      if (s.box.hidden || !from) continue;
      const turn = look - Math.atan2(from.x - position.x, from.z - position.z);
      const [x, y] = [Math.sin(turn), Math.cos(turn)];
      // Près du bord, mais jamais sous les panneaux du haut et du bas.
      const { offsetWidth: w, offsetHeight: h } = s.box;
      const left = Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, innerWidth * (0.5 + x * 0.4)));
      const top = places.dodge(left, innerHeight * (0.5 - y * (y > 0 ? 0.3 : 0.24)), w, h);
      s.box.style.transform = `translate(${(left - innerWidth / 2).toFixed(0)}px, ${(top - innerHeight / 2).toFixed(0)}px) translate(-50%, -50%)`;
      s.box.style.opacity = String(Math.min(1, s.rest * 2.5));
      s.wedge.style.rotate = `${turn.toFixed(2)}rad`;
    }
  }

  /** La coque passe un seuil : on le dit une fois, et plus avant d'être remonté. */
  private warn(share: number) {
    const { hud } = this.combat.stage;
    STEPS.forEach((step, i) => {
      if (share > step + AGAIN) this.told[i] = false;
      else if (share <= step && !this.told[i]) {
        this.told[i] = true;
        hud.note('La moitié de ta coque est partie', 2.6);
      }
    });
  }

  /** Un blindage vient de lâcher. */
  split(f: Fighter, by: number) {
    const { arena, hud } = this.combat.stage;
    if (f === arena.me) hud.note('Ton blindage a lâché ! Tu te traînes et tout te fait plus mal. Couvre-toi', 4, '#ff6a4a');
    else if (by === arena.me.id) {
      this.tag(f).hit = 0;
      hud.stamp('Éventrée', `Le blindage de ${f.name} est ouvert : fonce dedans`, '#ff8a3c');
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
    const eaten = this.cause === 'devoree';
    const mine = f === arena.me;
    if (mine || killer === arena.me) {
      // Ce qui a fait tomber l'un de nous se lit en grand au milieu : le journal n'en dit pas plus.
    } else if (killer) this.tell(killer, eaten ? ' a dévoré ' : ' a détruit ', f);
    else if (by === TITAN) this.tell('Le Titan a détruit ', f);
    else this.tell(f, ' est en miettes');
    if (killer === arena.me && !mine) {
      const how = this.ledger.shares(f, arena.me.id).map(({ blow, part }) => `${BLOWS[blow].many.toLowerCase()} ${Math.round(part * 100)} %`).slice(0, 3).join(', ');
      hud.stamp(eaten ? 'Dévorée' : 'Détruite', `${f.name}${how ? ` : ${how}` : ''}. ${eaten ? 'Elle passe au broyeur' : 'Avale sa carcasse'}`, '#ffc04d', 3.4);
    }
    if (mine) {
      this.title.textContent = killer ? `${eaten ? 'Dévoré' : 'Détruit'} par ${killer.name}` : by === TITAN ? 'Détruit par le Titan' : this.cause === 'tempete' ? 'Avalé par la tempête' : this.cause === 'effondrement' ? 'Écrasé par un bâtiment' : 'Ta machine est détruite';
      this.account(f);
    }
  }

  /** Le compte de ma chute : ce qui m'a usé, part par part, et une seule chose à retenir. */
  private account(f: Fighter) {
    const rows = this.ledger.shares(f).map(({ blow, part }) => {
      const li = el('li');
      const bar = el('i');
      bar.style.width = `${(part * 100).toFixed(0)}%`;
      li.append(el('b', '', `${Math.round(part * 100)} %`), el('span', '', BLOWS[blow].many), bar);
      return li;
    });
    const list = el('ul');
    list.append(...rows);
    this.why.replaceChildren(...(rows.length ? [list] : []), el('p', '', this.ledger.advice(f, this.cause)));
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
      const [root, head, name, size, prize, far] = [el('div', 'foe'), el('b'), el('span', 'who', f.name), el('i', 'size'), el('i', 'prize'), el('em')];
      const [track, gone, bar, crack, foot, odds, note, way] = [el('div'), el('i', 'gone'), el('i', 'hull'), el('i', 'crack'), el('p'), el('strong'), el('span', 'state'), el('span', 'way')];
      root.style.setProperty('--team', f.color);
      track.append(gone, bar, crack);
      head.append(name, size, prize);
      foot.append(odds, note, way);
      root.append(head, far, track, foot);
      root.hidden = true;
      $('#labels').append(root);
      this.tags.set(f.id, (t = { root, name, prize, bar, crack, note, gone, odds, size, way, far, shown: 1, look: 0, hit: 99 }));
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
    if (me.alive) this.warn(share);
    this.battery();
    this.point(dt);
    this.others(dt);
    this.hits.update(dt);
    const { volley } = this;
    if (volley && stage.time > volley.lands + 0.4) {
      this.volley = null;
      if (!volley.hit && volley.foe.alive) this.hits.miss(volley.foe);
    }
    this.caught();
    this.reborn(vital.back, vital.choices);
    if (bench.seated) this.sights();
  }

  /** Mon blindage, et l'écran qui rougit quand je vais mourir. */
  private battery() {
    const { armour, stage } = this.combat;
    const { me } = stage.arena;
    const share = me.alive ? me.hull / me.sturdy : 1;
    this.crack.style.width = `${(armour.worn(me) * 100).toFixed(0)}%`;
    this.hull.classList.toggle('split', armour.open(me) > 0);
    this.danger.classList.toggle('dying', me.alive && share < 0.3);
  }

  /** Le nom et la coque au-dessus des autres machines : de près, ou quand ça chauffe. */
  private others(dt: number) {
    const { stage, turrets, bench } = this.combat;
    const { me, fighters } = stage.arena;
    const [w, h] = [innerWidth, innerHeight];
    // Un seul a droit à la fiche complète : celui que visent mes tourelles, sinon le plus proche qui me vise.
    const main = me.alive ? turrets.aims.get(me) ?? this.nearest() : null;
    for (const f of fighters) {
      if (f === me) continue;
      const t = this.tag(f);
      t.hit += dt;
      t.look -= dt;
      const id = `foe:${f.id}`;
      const { machine } = f;
      const far = machine.position.distanceTo(me.machine.position);
      const angry = turrets.aims.get(f) === me || this.combat.cables.live.get(f.id)?.who === me.id;
      if (!f.alive || hidden(f) || !(far < 130 || t.hit < 5 || angry)) {
        places.hide(id, t.root);
        continue;
      }
      // Du poste de tir on regarde de près : l'étiquette monte, pour laisser voir la cible.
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
      const full = f === main || (angry && fighters.length < 4);
      const open = this.combat.armour.open(f) > 0;
      t.crack.style.width = `${(open ? 0 : this.combat.armour.worn(f) * 100).toFixed(0)}%`;
      t.root.classList.toggle('split', open);
      t.root.classList.toggle('angry', angry);
      t.root.classList.toggle('full', full);
      const share = Math.max(0, f.hull / f.sturdy);
      // La part perdue reste claire un instant, puis se vide.
      t.shown = share > t.shown ? share : t.hit > 0.35 ? t.shown + (share - t.shown) * Math.min(1, dt * 3.5) : t.shown;
      t.bar.style.width = `${(share * 100).toFixed(1)}%`;
      t.gone.style.width = `${(t.shown * 100).toFixed(1)}%`;
      t.root.classList.toggle('low', share < 0.3);
      if (t.look <= 0) {
        t.look = 0.4;
        this.study(f, t, far);
      }
      const prize = this.combat.stakes.bounty(f);
      t.root.classList.toggle('wanted', prize > 0);
      say(t.name, `${out ? (x < w / 2 ? '‹ ' : '› ') : ''}${f.name}`);
      say(t.prize, prize ? `prime ${prize}` : '');
      const state = open ? (this.combat.kneeling(f) ? 'à genoux' : 'éventrée') : this.combat.stakes.frenzied(f) ? 's’emballe' : this.combat.of(f).safe > 0 ? 'intouchable' : this.combat.jammed(f, 'train') ? 'ralentie' : this.combat.of(f).burning > 0 ? 'en feu' : '';
      say(t.note, state);
      places.set(id, t.root, x, y, 0, 120);
    }
  }

  /** Le plus proche de ceux qui me visent. */
  private nearest(): Fighter | null {
    const { stage, turrets } = this.combat;
    const { me, fighters } = stage.arena;
    let best: Fighter | null = null;
    let least = 90;
    for (const f of fighters) {
      if (f === me || !f.alive || hidden(f)) continue;
      const d = f.machine.position.distanceTo(me.machine.position) - (turrets.aims.get(f) === me ? 60 : 0);
      if (d < least) [best, least] = [f, d];
    }
    return best;
  }

  /** Ce qu'on lit d'un coup d'œil sur l'autre : sa taille, sa voie, et qui gagnerait. Deux fois par seconde suffisent. */
  private study(f: Fighter, t: Tag, far: number) {
    const { me } = this.combat.stage.arena;
    const { evolution } = f;
    t.size.dataset.size = String(evolution.size);
    say(t.far, `${Math.round(far / 5) * 5} m`);
    const [main] = evolution.leaning;
    const path = evolution.tally[main] ? PATHS[main] : null;
    say(t.way, path?.name ?? '');
    if (path) t.way.style.setProperty('--way', path.color);
    const said = verdict(duel(this.combat, me, f));
    t.odds.className = said;
    say(t.odds, SAID[said]);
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
    // Au poste de tir, Espace ne conduit pas : on dit d'abord comment reprendre le volant.
    const verbs = ways.join(' ou ');
    const seated = document.body.classList.contains('seated');
    const way = !ways.length ? 'Éloigne-toi à fond : le câble finira par casser' : touch() ? `${verbs[0].toUpperCase()}${verbs.slice(1)} pour casser le câble !` : seated ? `[F] reprend le volant, puis ${verbs} avec [Espace]` : `${verbs[0].toUpperCase()}${verbs.slice(1)} avec [Espace] pour casser le câble !`;
    if (this.way !== way) this.escape.replaceChildren(...keyline((this.way = way)));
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
    say(this.clock, `Retour dans ${Math.max(1, Math.ceil(back))} s. Tu gardes la moitié de ta ferraille${choices.length ? ' et cette pièce' : ''}, et ta ferraille te fait grandir ${REVANCHE.back} fois plus vite`);
    if (this.dealt) return;
    this.dealt = choices;
    const { base } = this.combat.stage.arena.me;
    this.cards.replaceChildren(...choices.map((id, i) => {
      const card = pieceCard(id, base, i + 1);
      card.dataset.id = id;
      card.addEventListener('click', () => this.combat.keep(i));
      return card;
    }));
    const said = choices.length > 1 ? 'Sauve une pièce de l’épave' : choices.length ? 'Cette pièce est sauvée' : 'Aucune pièce à sauver';
    const line = el('p');
    line.append(el('span', 'enseigne', said));
    this.cards.prepend(line);
    if (choices[0]) this.chosen(choices[0]);
  }

  /** Au poste de tir : la chauffe, ce qu'on va casser, et deux losanges là où ça fait mal. */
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
