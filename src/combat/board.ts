import { glass, say } from '../say';
import * as THREE from 'three';
import type { Fighter, Happenings } from '../arena';
import { pieceCard } from '../cards';
import { pieceName, PIECES, type PieceId } from '../pieces';
import { places } from '../places';
import { keyline } from '../keys';
import { calm, touch } from '../settings';
import { fromBehind, hidden, turretsOf } from './body';
import type { Combat } from './combat';
import { Cue } from './cue';
import { Foresee, percent, type Ram } from './foresee';
import { Gauge, notches } from './gauge';
import { TITAN } from './events';
import { Gunner } from './gunner';
import { Hits } from './hits';
import { Ring } from './ring';
import { BLOWS, Ledger, type Blow } from './ledger';
import { duel, SAID, verdict, type Verdict } from './odds';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
};
/** N'écrit que ce qui change : la page ne se redessine pas pour rien. */

/** Le nom d'un adversaire, posé sur lui : qui c'est, et sa vie d'un trait. */
interface Tag {
  root: HTMLElement;
  name: HTMLElement;
  prize: HTMLElement;
  gauge: Gauge;
  /** Secondes depuis le dernier coup vu. */
  hit: number;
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

/** Tout ce que le combat écrit à l'écran : ma coque, celle des autres, qui a détruit qui. */
export class Board {
  private hull = el('div');
  private gauge = new Gauge();
  private count = el('b');
  readonly foresee: Foresee;
  /** Le bord de l'écran rougit : quand la coque est au plus bas, et un éclat à chaque gros coup. */
  private danger = el('div');
  /** D'où viennent les coups : une flèche au bord de l'écran, et trois mots. */
  private stings: Sting[] = [];
  /** Qui a touché qui, et ce que je fais aux autres. */
  readonly ledger: Ledger;
  readonly hits: Hits;
  private ring: Ring;
  /** Ma dernière salve : quand son dernier obus tombe, sur qui, et si elle a touché. */
  private volley: { lands: number; foe: Fighter; hit: boolean } | null = null;
  /** Ma salve a touché : à brancher par le son. */
  onSalvo: (at: THREE.Vector3) => void = () => {};
  private why = el('div', 'why');
  private mood = el('span');
  private feed = el('ul');
  private tags = new Map<number, Tag>();
  /** Celui que j'ai en face, tout en haut de l'écran : sa vie ne cache jamais les machines. */
  private rival = el('div');
  private rivalName = el('span', 'who');
  private rivalSize = el('i', 'size');
  private rivalLife = new Gauge();
  private rivalLeft = el('strong');
  private rivalLine = el('p');
  private facing: Fighter | null = null;
  /** Secondes avant de pouvoir en regarder un autre : la barre ne saute pas de l'un à l'autre. */
  private keep = 0;
  /** Qui gagnerait, recalculé deux fois par seconde. */
  private said: Verdict = 'egal';
  private look = 0;
  private cue: Cue;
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
  private p = new THREE.Vector3();
  private dealt: PieceId[] | null = null;

  /** Le dernier coup reçu par celui qui tombe, si sa machine l'a dit. Ce tableau l'écoute avant que le combat ne l'appelle. */
  private cause = '';

  constructor(private combat: Combat) {
    combat.stage.hud.tell = (...bits) => this.tell(...bits);
    this.ledger = new Ledger(combat);
    this.hits = new Hits(combat);
    this.ring = new Ring(combat);
    this.foresee = new Foresee(combat);
    this.cue = new Cue(combat, this.foresee);
    const { arena } = combat.stage;
    arena.on('down', ({ cause }) => (this.cause = cause ?? ''));
    arena.on('reborn', ({ who }) => {
      this.ledger.forget(who);
      if (who !== arena.me.id) return;
      this.gauge.reset();
    });
    arena.on('shell', ({ by, warn, flight }) => {
      if (by !== arena.me.id || warn <= 0) return;
      const foe = this.volley && this.volley.lands > combat.stage.time ? this.volley.foe : combat.salvo.target(arena.me)?.who;
      if (foe) this.volley = { lands: combat.stage.time + warn + flight, foe, hit: false };
    });
    this.hull.id = 'hull';
    // Ma plaque : ma vie, et dessous un filet qui dit où en est la prochaine pièce.
    this.hull.append(this.gauge.root, this.count, $('#level'), this.mood);
    $('#gauges').before(this.hull);
    this.rival.id = 'rival';
    this.rival.hidden = true;
    const rivalHead = el('b');
    rivalHead.append(this.rivalName, this.rivalSize);
    this.rival.append(rivalHead, this.rivalLife.root, this.rivalLeft, this.rivalLine);
    $('#top').prepend(this.rival);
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
    this.gauge.reset();
    this.foresee.begin();
    this.dealt = this.volley = this.facing = null;
    this.keep = this.look = 0;
    this.rival.hidden = true;
    this.cue.begin();
    this.ledger.begin();
    this.hits.begin();
    this.ring.begin();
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
    if (this.ledger.last.blow !== 'salve' || !this.volley || this.volley.hit) return;
    this.volley.hit = true;
    this.onSalvo(f.machine.position);
  }

  /** Quelqu'un dit ce qu'un coup lui a coûté : si c'est le mien, je le lis sur lui. */
  felt(f: Fighter, d: Happenings['felt']) {
    const { me } = this.combat.stage.arena;
    if (d.by === me.id && f !== me) this.hits.hit(f, d);
    // Une charge que je prends se lit aussi en grand, sur moi.
    if (f === me && (d.blow === 'charge' || d.blow === 'fracas')) this.hits.hit(f, d);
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
    const share = s.sum / this.combat.stage.arena.me.sturdy;
    // À deux, on sait qui c'est ; et une égratignure se passe de mots : la flèche suffit.
    const who = this.combat.stage.arena.fighters.length > 2 && glass.h >= 500 ? `${this.combat.nameOf(by)} : ` : '';
    say(s.text, share < 0.015 ? '' : `${who}${BLOWS[s.blow].one} −${percent(share)}`);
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
      const { w, h } = places.size(s.box);
      const left = Math.max(w / 2 + 8, Math.min(glass.w - w / 2 - 8, glass.w * (0.5 + x * 0.4)));
      const top = places.dodge(left, glass.h * (0.5 - y * (y > 0 ? 0.3 : 0.24)), w, h);
      s.box.style.transform = `translate(${(left - glass.w / 2).toFixed(0)}px, ${(top - glass.h / 2).toFixed(0)}px) translate(-50%, -50%)`;
      s.box.style.opacity = String(Math.min(1, s.rest * 2.5));
      s.wedge.style.rotate = `${turn.toFixed(2)}rad`;
    }
  }

  /** Un blindage vient de lâcher. */
  split(f: Fighter, by: number) {
    const { arena, hud } = this.combat.stage;
    if (f === arena.me) hud.note(`Ton blindage est cassé : tout te fait bien plus mal. Recule`, 3.6, '#ff6a4a');
    else if (by === arena.me.id) {
      this.tag(f).hit = 0;
      this.hits.shout(f, 'Blindage cassé', true);
    }
  }

  broke(f: Fighter, by: number, what: string) {
    const { hud, arena } = this.combat.stage;
    const thing = what === 'train' ? 'train' : pieceName(what as PieceId, f.base);
    if (f === arena.me) hud.note(what === 'train' ? 'Ton train roulant est touché : tu ralentis' : `${thing} : enrayée`, 3, '#ff6a4a');
    else if (by === arena.me.id) this.hits.shout(f, what === 'train' ? 'Il ralentit' : 'Tourelle enrayée', true);
  }

  fell(f: Fighter, by: number) {
    const { arena, hud } = this.combat.stage;
    const killer = arena.fighter(by);
    const eaten = this.cause === 'devoree';
    const mine = f === arena.me;
    if (mine || killer === arena.me) {
      // Ce qui a fait tomber l'un de nous se lit en grand au milieu : le journal n'en dit pas plus.
    } else if (this.combat.final()) {
      // Pendant la dernière vie, l'élimination s'annonce en grand (src/match).
    } else if (killer) this.tell(killer, eaten ? ' a dévoré ' : ' a détruit ', f);
    else if (by === TITAN) this.tell('Le Titan a détruit ', f);
    else this.tell(f, ' est en miettes');
    if (killer === arena.me && !mine) {
      const how = this.ledger.shares(f, arena.me.id).map(({ blow, part }) => `${BLOWS[blow].many.toLowerCase()} ${Math.round(part * 100)} %`).slice(0, 3).join(', ');
      hud.stamp(eaten ? 'Dévorée' : 'Détruite', `${f.name}${how ? ` : ${how}` : ''}. ${eaten ? 'Elle passe au broyeur' : 'Avale sa carcasse'}`, '#ffc04d', 3.4);
    }
    if (mine) {
      this.title.textContent = killer ? `${this.combat.final() ? 'Éliminé' : eaten ? 'Dévoré' : 'Détruit'} par ${killer.name}` : by === TITAN ? 'Détruit par le Titan' : this.cause === 'tempete' ? 'Avalé par la tempête' : this.cause === 'effondrement' ? 'Écrasé par un bâtiment' : 'Ta machine est détruite';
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

  /** Je suis dans son dos : ce que j'y gagne. */
  private back(me: Fighter, foe: Fighter) {
    const k = this.combat.soft(foe.machine, me.machine.position, me.machine);
    return k > 1.01 ? `dans son dos : +${Math.round((k - 1) * 100)} %` : '';
  }
  /** Quelqu'un me tire dans le dos. */
  private bare(me: Fighter) {
    for (const [f, who] of this.combat.turrets.aims) if (who === me && f.alive && fromBehind(me.machine, f.machine.position)) return `${f.name} est dans ton dos`;
    return '';
  }

  /** Son étiquette est-elle à l'écran ? */
  names(f: Fighter) {
    return this.tags.get(f.id)?.root.hidden === false;
  }

  private tag(f: Fighter) {
    let t = this.tags.get(f.id);
    if (!t) {
      const [root, name, prize, gauge] = [el('div', 'foe'), el('span', 'who', f.name), el('i', 'prize'), new Gauge()];
      const head = el('b');
      root.style.setProperty('--team', f.color);
      head.append(name, prize);
      root.append(head, gauge.root);
      root.hidden = true;
      $('#labels').append(root);
      this.tags.set(f.id, (t = { root, name, prize, gauge, hit: 99 }));
    }
    return t;
  }

  update(dt: number) {
    const { stage, bench } = this.combat;
    const { me } = stage.arena;
    const vital = this.combat.of(me);
    const share = THREE.MathUtils.clamp(me.hull / me.sturdy, 0, 1);
    this.foresee.update(dt);
    this.hull.classList.toggle('low', share < 0.3);
    this.hull.classList.toggle('safe', vital.safe > 0);
    say(this.count, String(Math.ceil(share * 100)));
    say(this.mood, vital.safe > 0 ? `Intouchable ${Math.ceil(vital.safe)} s` : this.combat.armour.open(me) > 0 ? 'Blindage cassé' : me.machine.primed ? 'Vapeur à bloc' : vital.burning > 0 ? 'En feu' : vital.corroded > 0 ? 'Rongée par l’acide' : vital.slick > 0 ? 'Ça glisse' : vital.calm > 8 && share < 1 ? 'Se répare' : this.bare(me));
    this.mine(dt, share);
    this.point(dt);
    this.others(dt);
    this.across(dt);
    this.cue.update(dt, me.alive ? this.facing : null);
    this.hits.update(dt);
    this.ring.update(dt);
    const { volley } = this;
    if (volley && stage.time > volley.lands + 0.4) {
      this.volley = null;
      if (!volley.hit && volley.foe.alive) this.hits.miss(volley.foe);
    }
    this.caught();
    this.reborn(vital.back, vital.choices);
    if (bench.seated) this.sights();
  }

  /** Ma vie, en grand : ce qui reste, ce qui part, et ce qui partirait. */
  private mine(dt: number, share: number) {
    const { armour, stage } = this.combat;
    const { me } = stage.arena;
    const { worst, shells } = this.foresee;
    const ram = worst && worst.me > 0.004 ? worst : null;
    const n = notches(me);
    this.gauge.update(dt, share, n, Math.max(5, Math.min(30, Math.floor(Math.min(this.room(), glass.w >= 1900 ? 460 : 380) / n))), Math.max(ram?.me ?? 0, shells), armour.plates(me), armour.open(me));
    this.danger.classList.toggle('dying', me.alive && share < 0.3);
  }
  /** Place pour ma jauge, en pixels. */
  private room() {
    return glass.h < 500 ? Math.min(230, glass.w * 0.3) : Math.min(500, glass.w * 0.42);
  }

  /** Le nom au-dessus des autres machines : de près, ou quand ça chauffe. */
  private others(dt: number) {
    const { stage, turrets, bench } = this.combat;
    const { me, fighters } = stage.arena;
    const [w, h] = [glass.w, glass.h];
    this.face(dt);
    const { facing } = this;
    for (const f of fighters) {
      if (f === me) continue;
      const t = this.tag(f);
      t.hit += dt;
      const id = `foe:${f.id}`;
      const { machine } = f;
      const far = machine.position.distanceTo(me.machine.position);
      const angry = turrets.aims.get(f) === me || this.combat.cables.live.get(f.id)?.who === me.id;
      // Sa vie est déjà en haut : à deux et de près, son nom ne ferait que cacher sa machine.
      const plain = f === facing && fighters.length < 3 && far < 70;
      if (!f.alive || hidden(f) || !(far < 130 || t.hit < 5 || angry)) {
        places.hide(id, t.root);
        continue;
      }
      // Du poste de tir on regarde de près : l'étiquette monte, pour laisser voir la cible.
      const lift = machine.plan.h * 0.6 + (bench.seated ? 6 : 4.2) * machine.plan.u;
      const p = this.p.copy(machine.body.position).setY(machine.body.position.y + lift).project(stage.camera);
      let [x, y] = [(p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h];
      const out = p.z > 1 || x < 0 || x > w || y < 0 || y > h;
      // Hors de l'écran, seul celui qui me tire dessus garde une flèche au bord.
      if (out ? !angry && t.hit > 3 : plain) {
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
      const share = Math.max(0, f.hull / f.sturdy);
      t.root.classList.toggle('main', f === facing);
      t.root.classList.toggle('split', this.combat.armour.open(f) > 0);
      t.root.classList.toggle('angry', angry);
      t.root.classList.toggle('low', share < 0.3);
      if (f !== facing) t.gauge.update(dt, share, 6, 15);
      const prize = this.owed(f);
      t.root.classList.toggle('wanted', !!prize);
      say(t.name, `${out ? (x < w / 2 ? '‹ ' : '› ') : ''}${f.name}`);
      say(t.prize, prize);
      places.set(id, t.root, x, y, 0, 120);
    }
  }

  /** Ce qu'on gagne à le faire tomber, au-delà de sa carcasse. */
  private owed(f: Fighter) {
    const { owed } = this.combat.of(this.combat.stage.arena.me);
    // Dernière vie : le butin ne sert plus à rien.
    if (this.combat.final()) return '';
    const prize = this.combat.stakes.bounty(f);
    return owed?.by === f.id && owed.weight ? `vengeance ${owed.weight} t` : prize ? `prime ${prize}` : '';
  }

  /** Celui que j'ai en face : ma cible, sinon le plus proche. On n'en change pas au moindre coup de tourelle. */
  private face(dt: number) {
    const { stage, turrets } = this.combat;
    const { me } = stage.arena;
    this.keep -= dt;
    const old = this.facing;
    const near = (f: Fighter) => f.machine.position.distanceTo(me.machine.position);
    const there = !!old && old.alive && me.alive && !hidden(old) && stage.arena.fighters.includes(old) && near(old) < 140;
    if (there && this.keep > 0) return;
    const next = me.alive ? this.combat.charge.target(me) ?? turrets.aims.get(me) ?? this.nearest() : null;
    if (next === old) return;
    this.facing = next;
    this.keep = 2.5;
    this.look = 0;
    this.rivalLife.reset(next ? Math.max(0, next.hull / next.sturdy) : 1);
  }

  /** Sa vie, en haut de l'écran, et une seule ligne dessous quand il y a quelque chose à savoir. */
  private across(dt: number) {
    const { facing: f, rival, combat } = this;
    if (rival.hidden === !!f) rival.hidden = !f;
    if (!f) return;
    const { me } = combat.stage.arena;
    const n = notches(f);
    const share = Math.max(0, f.hull / f.sturdy);
    const open = combat.armour.open(f);
    const ram = this.foresee.ram(f);
    const salvo = this.foresee.salvo?.foe === f ? this.foresee.salvo.share : 0;
    rival.style.setProperty('--team', f.color);
    rival.classList.toggle('low', share < 0.3);
    rival.classList.toggle('split', open > 0);
    say(this.rivalName, f.name);
    const size = String(f.evolution.size);
    if (this.rivalSize.dataset.size !== size) this.rivalSize.dataset.size = size;
    const wide = glass.h < 500 ? Math.min(210, glass.w * 0.26) : Math.min(glass.w >= 1900 ? 620 : 480, glass.w * 0.34);
    this.rivalLife.update(dt, share, n, Math.max(4, Math.min(22, Math.floor(wide / n))), Math.max(salvo, ram?.his ?? 0), combat.armour.plates(f), open);
    say(this.rivalLeft, `${Math.ceil(share * 100)} %`);
    if ((this.look -= dt) <= 0) {
      this.look = 0.5;
      this.said = verdict(duel(combat, me, f));
    }
    const [tone, text] = this.tidings(f, ram, salvo, open);
    if (this.rivalLine.className !== tone) this.rivalLine.className = tone;
    say(this.rivalLine, text);
  }

  /** Ce qui va se passer si je ne change rien, sinon ce qui lui arrive, sinon qui gagnerait, tant qu'on n'y est pas encore. */
  private tidings(f: Fighter, ram: Ram | null, salvo: number, open: number): [string, string] {
    const { combat } = this;
    const { me } = combat.stage.arena;
    if (salvo) return ['tape', `Ta salve : jusqu’à −${percent(salvo)}`];
    if (ram?.slow) return ['egal', 'Trop lent : recule et prends de l’élan'];
    if (ram) {
      const good = ram.fells || ram.his > ram.me * 1.25;
      return [good ? 'gagne' : ram.me > ram.his * 1.25 ? 'perd' : 'egal', ram.fells ? 'Ce choc le met à genoux !' : `Choc : lui −${percent(ram.his)}, toi −${percent(ram.me)}`];
    }
    if (combat.kneeling(f)) return ['tape', `À genoux. Il se relève dans ${Math.ceil(combat.knees.left(f))} s`];
    if (open) return ['tape', 'Blindage cassé : ça fait bien plus mal'];
    const { safe, burning } = combat.of(f);
    if (safe > 0) return ['egal', `Intouchable encore ${Math.ceil(safe)} s`];
    if (combat.stakes.frenzied(f)) return ['perd', 'Il s’emballe'];
    const back = this.back(me, f);
    if (back) return ['gagne', `Tu es ${back}`];
    if (combat.jammed(f, 'train')) return ['gagne', 'Il est ralenti'];
    if (burning > 0) return ['gagne', 'Il brûle'];
    return f.machine.position.distanceTo(me.machine.position) > 45 ? [this.said, SAID[this.said]] : ['', ''];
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

  /** `who` pare la charge de `by`, et j'en suis : le mot s'écrit sur l'autre. */
  parry(by: Fighter, who: Fighter) {
    const { me } = this.combat.stage.arena;
    if (by === me) this.hits.shout(who, 'Il a paré', false);
    else if (who === me) this.hits.shout(by, 'Paré !', true);
  }

  /** On me tient au bout d'un câble : qui, quoi, et comment s'en sortir. */
  private caught() {
    const { stage, cables } = this.combat;
    const { me } = stage.arena;
    const [c] = cables.holding(me);
    this.alert.hidden = !c || !me.alive;
    if (!c?.piece) return;
    const { shapes, evolution } = me.machine;
    const finger = touch();
    const ways = [[shapes.has('foreuse'), 'plonge', '[KeyX]'], [shapes.has('ciseaux'), 'saute', '[Espace]'], [evolution.stats.sprint > 0, 'sprinte', '[Maj]']].filter(([can]) => can).map(([, verb, key]) => (finger ? verb : `${verb} ${key}`) as string);
    say(this.order, `${this.combat.nameOf(c.by)} t’arrache : ${PIECES[c.piece].name}`);
    // Au poste de tir, ces touches ne conduisent pas : on dit d'abord comment reprendre le volant.
    const verbs = ways.join(' ou ');
    const seated = document.body.classList.contains('seated');
    const way = !ways.length ? 'Éloigne-toi à fond : le câble finira par casser' : !finger && seated ? `[ClicD] reprend le volant, puis ${verbs}` : `${verbs[0].toUpperCase()}${verbs.slice(1)} : ça casse le câble !`;
    if (this.way !== way) this.escape.replaceChildren(...keyline((this.way = way)));
    this.tear.style.width = `${Math.min(1, c.torn) * 100}%`;
  }

  /** Ce que je retrouve : la taille, et combien de mes pièces. */
  private comeback(first: PieceId | null) {
    const { evolution } = this.combat.stage.arena.me;
    const { size } = evolution.fallback;
    const n = evolution.spared(first, this.combat.of(this.combat.stage.arena.me).left).length;
    const body = size < evolution.size ? 'Tu reviens une taille en dessous' : 'Tu reviens';
    return `${body}${n > 1 ? `, avec ${n} de tes pièces` : n ? ', avec cette pièce' : ''}`;
  }

  /** Mon retour : trois pièces, une à garder à coup sûr. */
  private reborn(back: number | null, choices: PieceId[]) {
    this.panel.hidden = back === null;
    if (back === null) {
      this.dealt = null;
      return;
    }
    // Éliminé : on le dit, et il n'y a rien à choisir.
    const outed = this.combat.outed(this.combat.stage.arena.me);
    if (outed !== null) {
      say(this.clock, outed);
      this.cards.replaceChildren();
      this.dealt = [];
      return;
    }
    say(this.clock, `Retour dans ${Math.max(1, Math.ceil(back))} s. ${this.comeback(choices[0] ?? null)}`);
    if (this.dealt) return;
    this.dealt = choices;
    const { base } = this.combat.stage.arena.me;
    this.cards.replaceChildren(...choices.map((id, i) => {
      const card = pieceCard(id, base, i + 1);
      card.dataset.id = id;
      card.addEventListener('click', () => this.combat.keep(i));
      return card;
    }));
    const said = choices.length > 1 ? 'Choisis la pièce que tu gardes à coup sûr' : choices.length ? 'Cette pièce est sauvée' : 'Aucune pièce à sauver';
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
      s.style.transform = `translate(${((p.x * 0.5 + 0.5) * glass.w).toFixed(0)}px, ${((0.5 - p.y * 0.5) * glass.h).toFixed(0)}px) translate(-50%, -50%) rotate(45deg)`;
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
