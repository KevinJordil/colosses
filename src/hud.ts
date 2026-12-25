import * as THREE from 'three';
import type { Fighter } from './arena';
import type { Prize } from './cargo';
import type { Target } from './combat/target';
import type { Harpoon } from './harpoon';
import { fling, offerCard } from './cards';
import { piecePhoto } from './photos';
import { icon, sign, type Sign } from './icons';
import { pieceName, PIECES, RARITIES, RARITY_IDS } from './pieces';
import { places } from './places';
import { calm, touch } from './settings';
import { FAMILIES, TOP_LEVEL, type Evolution, type Family, type Offer } from './evolution';
import type { Landmark } from './landmarks';
import { SHAPE_COLOR, SHAPE_ODDS, SHAPES } from './shapes/kinds';
import type { Site } from './sites';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
/** Étiquettes visibles en même temps. */
const LABELS = 3;
/** Géants d'une partie, au plus ; et combien de noms à la fois tant qu'on n'a pas choisi de but. */
const MARKS = 96;
const CROWD = 3;
/** Au-delà, on ne marque plus les pièces à harponner, en mètres. */
const REACH = 220;
/** Une annonce qui presse se reconnaît à sa couleur. */
const URGENT = /^#ff[68]a4a$/i;

const el = (tag: string, className: string, text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};

/** Un repère posé sur le monde : un signe, un nom, une distance. Le trait qui descend jusqu'à la chose est dans la feuille de style. */
const beacon = (tag: string, kind: string) => {
  const box = el(tag, `label ${kind}`);
  const [key, mark, name, far] = [el('kbd', '', 'E'), el('i', 'sign'), el('b', ''), el('span', '')];
  key.hidden = true;
  box.append(key, mark, name, far);
  box.hidden = true;
  return { box, key, mark, name, far };
};
/** Hauteur du nom au-dessus de ce qu'il nomme, en pixels. */
const LIFT = 34;

/** Tout ce qui s'affiche par-dessus la 3D. Il lit l'évolution, il ne la modifie pas. */
export class Hud {
  onPick: (index: number) => void = () => {};
  onGrab: (site: Site) => void = () => {};
  private shown: Offer[] | null = null;
  private state = '';
  private noteLeft = 0;
  private urgent = false;
  /** Une annonce tranquille attend la fin de celle qui presse. */
  private later: [string, number, string] | null = null;
  /** Ma couleur : ma propre carcasse se reconnaît à elle. */
  mine = '';
  /** Le géant sous la souris : le seul moment où l'on nomme ceux qui sont trop gros. */
  hovered: Landmark | null = null;
  /** Secondes de route jusqu'au but. */
  private eta = 0;
  private labels: (ReturnType<typeof beacon> & { site: Site | null })[];
  onHead: (l: Landmark) => void = () => {};
  private giants: ReturnType<typeof beacon>[];
  private listed: Landmark[] = [];
  private p = new THREE.Vector3();
  /** Le géant rival, au loin : cliquer, c'est le prendre en chasse. */
  onHunt: () => void = () => {};
  private titan = beacon('button', 'mark rival');
  private rival = this.titan.box;
  private pins = new Map<Prize, HTMLElement>();
  private prey: Prize | null | undefined = undefined;
  private stamped = 0;

  constructor() {
    // Au doigt, le bouton du sprint tient lieu de barre d'espace, tant qu'on appuie.
    const press = (type: string) => dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', cancelable: true }));
    const sprint = $('#sprint');
    sprint.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      sprint.setPointerCapture(e.pointerId);
      press('keydown');
    });
    for (const type of ['pointerup', 'pointercancel']) sprint.addEventListener(type, () => press('keyup'));
    this.labels = Array.from({ length: LABELS }, () => {
      const label = { ...beacon('div', 'wreck'), site: null as Site | null };
      const { box } = label;
      $('#labels').append(box);
      box.addEventListener('click', () => label.site && this.onGrab(label.site));
      return label;
    });
    this.giants = Array.from({ length: MARKS }, (_, i) => {
      const giant = beacon('button', 'mark');
      const { box } = giant;
      box.tabIndex = -1;
      box.addEventListener('click', () => {
        box.blur();
        this.onHead(this.listed[i]);
      });
      $('#labels').append(box);
      return giant;
    });
    this.rival.tabIndex = -1;
    this.rival.addEventListener('click', () => {
      this.rival.blur();
      this.onHunt();
    });
    $('#labels').append(this.rival);
  }

  note(text: string, seconds = 2.6, color = '') {
    const urgent = URGENT.test(color);
    if (this.urgent && !urgent && this.noteLeft > 0) {
      this.later = [text, seconds, color];
      return;
    }
    const note = $('#note');
    note.textContent = text;
    if (color) note.style.setProperty('--tone', color);
    else note.style.removeProperty('--tone');
    note.classList.add('shown');
    note.classList.toggle('urgent', urgent);
    this.urgent = urgent;
    // Le temps de lire, même une phrase longue.
    this.noteLeft = Math.max(seconds, 1 + text.length * 0.045);
  }
  /** Un moment fort : une plaque frappée au milieu de l'écran, en gros, et elle s'en va. */
  stamp(title: string, line: string, color: string, seconds = 1.9) {
    const box = $('#stamp');
    box.children[0].textContent = title;
    box.children[1].textContent = line;
    box.style.setProperty('--tone', color);
    box.hidden = false;
    this.stamped = seconds;
    for (const a of box.getAnimations()) a.cancel();
    if (calm()) return;
    // Un coup de presse : elle tombe, elle s'arrête net. Pas de rebond.
    box.animate([{ scale: 1.5, opacity: 0 }, { scale: 1, opacity: 1 }], { duration: 170, easing: 'cubic-bezier(0.6, 0, 1, 0.7)' });
  }
  /** Une partie neuve : rien de l'ancienne ne reste à l'écran. */
  begin(mine: string) {
    $('#stamp').hidden = true;
    this.mine = mine;
    this.noteLeft = 0;
    this.later = this.hovered = null;
    this.urgent = false;
    $('#note').classList.remove('shown');
    for (const l of Object.values(this.lanes)) l.box?.remove();
    this.lanes = {};
  }

  update(dt: number, e: Evolution, breath: number, space = e.stats.sprint ? 'Sprint' : '', cost = 0) {
    this.noteLeft -= dt;
    if (this.stamped > 0 && (this.stamped -= dt) <= 0) $('#stamp').hidden = true;
    if (this.noteLeft < 0) {
      this.urgent = false;
      const { later } = this;
      this.later = null;
      if (later) this.note(...later);
      else $('#note').classList.remove('shown');
    }
    if (this.shown !== e.offers) this.deal(e);
    $('#sprint').hidden = !space;
    // La touche Espace change de métier avec la machine.
    const label = $('#sprint span').firstChild!;
    if (space && label.textContent !== `${space} `) label.textContent = `${space} `;
    const gauge = $<HTMLElement>('#sprint i').style;
    gauge.width = `${breath * 100}%`;
    // Le bout clair, c'est ce que le saut en charge va prendre.
    const kept = cost ? Math.max(0, 1 - cost / Math.max(0.01, breath)) * 100 : 100;
    gauge.background = cost ? `linear-gradient(90deg, #ff7a2a ${kept}%, #ffe9b8 ${kept}%)` : '';

    const state = [Math.round(e.progress * 100), e.level, e.pieces.size, e.shapes.size].join();
    if (state === this.state) return;
    this.state = state;
    const percent = Math.round(e.progress * 100);
    $('#rank').textContent = `Niv. ${e.level}`;
    $<HTMLElement>('#bar i').style.width = `${e.level >= TOP_LEVEL ? 100 : percent}%`;
    $('#bar').setAttribute('aria-valuenow', String(percent));
    $('#tally').textContent = `taille ${e.size}, ${e.pieces.size} ${e.pieces.size > 1 ? 'pièces soudées' : 'pièce soudée'}`;
    const line = (color: string, img: HTMLElement, name: string, gain: string) => {
      const li = el('li', '');
      li.style.setProperty('--rarity', color);
      li.append(img, el('b', '', name), el('span', '', gain));
      return li;
    };
    // Fermé, l'inventaire ne charge aucune photo.
    $('#pieces').replaceChildren(
      ...[...e.shapes.keys()].map((id) => line(SHAPE_COLOR, piecePhoto(id, e.base, true), SHAPES[id].name, `${SHAPES[id].big} ${SHAPES[id].what}`)),
      ...[...e.pieces.keys()].reverse().map((id) => line(RARITIES[PIECES[id].rarity].color, piecePhoto(id, e.base, true), pieceName(id, e.base), `${PIECES[id].big} ${PIECES[id].what}`)),
    );
  }

  /** Le but du moment : dans combien de temps, et combien de géants sont déjà vidés. */
  aim(goal: Landmark | null, from: THREE.Vector3, pace: number, left: number) {
    this.eta = goal ? Math.max(0, Math.hypot(goal.at.x - from.x, goal.at.z - from.z) - goal.obstacle.r) / pace : 0;
    this.emptied = left ? `Il reste ${left} ${left > 1 ? 'géants' : 'géant'} à vider. En gris : trop gros pour toi.` : 'Tous les géants sont vidés';
  }
  emptied = '';
  /** Un géant qu'on peut avaler est nommé à l'écran, prêt à être cliqué. */
  offered = false;
  /** Le journal, à droite : ce qui arrive aux autres. Tenu par le tableau de combat. */
  tell: (...bits: (string | Fighter)[]) => void = () => {};

  /**
   * Le nom des géants au-dessus de leur silhouette. Un but choisi fait taire les autres ; sinon, les plus proches qu'on peut avaler.
   * Hors champ, seul le but garde un repère au bord, ou le plus proche si on n'en a pas.
   */
  marks(list: Landmark[], goal: Landmark | null, from: THREE.Vector3, camera: THREE.Camera, range: number, bite: number, width: number, height: number) {
    this.listed = list;
    const { hovered } = this;
    const order = list.map((l, i) => ({ l, i, d: Math.hypot(l.at.x - from.x, l.at.z - from.z) })).sort((a, b) => (a.l === goal ? -1 : b.l === goal ? 1 : a.d - b.d));
    let shown = 0;
    /** Le plus proche hors champ : il ne se montre que si rien d'autre n'est en vue. */
    let spare: (() => void) | null = null;
    for (const { l, i, d } of order) {
      const { box, mark, name, far } = this.giants[i];
      const id = `giant:${i}`;
      const big = l.size > bite;
      const asked = l === goal || l === hovered;
      if (l.taken || l.asleep || d < l.obstacle.r + 26 || (!asked && (goal || big || shown >= CROWD || (d > range && spare)))) {
        places.hide(id, box);
        continue;
      }
      const p = this.p.copy(l.at).setY(l.at.y + l.tall * 1.08).project(camera);
      const behind = p.z > 1;
      let x = (p.x * 0.5 + 0.5) * width;
      let y = (0.5 - p.y * 0.5) * height;
      const out = behind || x < 0 || x > width;
      if (out) {
        if (behind) x = width - x;
        x = x < width / 2 ? 0 : width;
        y = height * 0.3;
      }
      y = Math.min(y, height * 0.6);
      box.className = `label mark${l === goal ? ' goal' : ''}`;
      box.style.setProperty('--family', FAMILIES[l.family].color);
      name.textContent = l.name;
      sign(mark, out ? (x < width / 2 ? 'gauche' : 'droite') : l.family);
      // Ce qui est loin se fait discret.
      box.style.opacity = asked ? '1' : String(Math.round(10 * Math.max(0.65, 1.1 - d / 900)) / 10);
      const metres = `${Math.round(d / 10) * 10} m`;
      far.textContent = big ? `il faut la taille ${l.size}` : l === goal && this.eta > 4 ? `${metres}, ${Math.round(this.eta / 5) * 5} s` : metres;
      const put = () => places.set(id, box, x, out ? y : y - LIFT, l === goal ? 1 : 3, undefined, out ? undefined : y);
      if (asked || (!out && d <= range)) {
        if (put()) shown++;
      } else {
        spare ??= put;
        places.hide(id, box);
      }
    }
    // On sait toujours où tourner.
    this.offered = shown > 0;
    if (!shown) spare?.();
  }

  /** L'étiquette du Titan : combien de pièces il reste à lui prendre. */
  mark(at: THREE.Vector3, left: number, d: number, hunted: boolean, camera: THREE.Camera, width: number, height: number) {
    const { rival } = this;
    const p = this.p.copy(at).project(camera);
    let x = (p.x * 0.5 + 0.5) * width;
    const out = p.z > 1 || x < 0 || x > width;
    if (!left || (!hunted && (out || d > 340))) return places.hide('titan', rival);
    if (out) x = (p.z > 1 ? width - x : x) < width / 2 ? 0 : width;
    rival.classList.toggle('goal', hunted);
    sign(this.titan.mark, out ? (x < width / 2 ? 'gauche' : 'droite') : 'titan');
    this.titan.name.textContent = 'Le Titan';
    this.titan.far.textContent = `${left} ${left > 1 ? 'pièces' : 'pièce'} à voler, ${Math.round(d / 10) * 10} m`;
    const y = Math.min((0.5 - p.y * 0.5) * height, height * 0.6);
    places.set('titan', rival, x, out ? height * 0.3 : y - LIFT, 1, undefined, out ? undefined : y);
  }

  /** Tout ce que voit le harponneur. */
  seat(targets: Target[], harpoon: Harpoon, aimed: Prize | null, far: boolean, owned: (p: Prize) => boolean, camera: THREE.Camera, width: number, height: number) {
    for (const [prize, pin] of this.pins) if (!targets.some((t) => t.prizes.includes(prize))) {
      pin.remove();
      this.pins.delete(prize);
    }
    const hooked = harpoon.phase === 'hooked';
    for (const target of targets) for (const prize of target.prizes) {
      let pin = this.pins.get(prize);
      if (!pin) {
        pin = el('div', 'pin');
        pin.style.setProperty('--rarity', RARITIES[PIECES[prize.id].rarity].color);
        pin.append(icon(PIECES[prize.id].topic));
        $('#pins').append(pin);
        this.pins.set(prize, pin);
      }
      const away = target.at(prize, this.p).distanceTo(camera.position);
      const p = this.p.project(camera);
      // Trop loin, les pièces s'empileraient à l'horizon.
      pin.hidden = p.z > 1 || !prize.clear || hooked || away > REACH;
      pin.classList.toggle('aimed', prize === aimed);
      pin.classList.toggle('small', !!target.who);
      pin.style.setProperty('--worn', `${prize.worn * 100}%`);
      pin.style.transform = `translate(${((p.x * 0.5 + 0.5) * width).toFixed(0)}px, ${((0.5 - p.y * 0.5) * height).toFixed(0)}px) translate(-50%, -50%)`;
    }
    const shown = hooked ? null : aimed;
    const state = shown ? `${shown.id}${far}${owned(shown)}` : '';
    if (this.prey !== shown || $('#prey').dataset.state !== state) {
      this.prey = shown;
      const box = $('#prey');
      box.dataset.state = state;
      box.hidden = !shown;
      if (shown) {
        const { name, rarity, topic, big, what } = PIECES[shown.id];
        box.style.setProperty('--rarity', RARITIES[rarity].color);
        const gain = el('strong', '');
        gain.append(icon(topic), el('b', '', big), el('span', '', what));
        box.replaceChildren(gain, el('small', '', `${name}, ${RARITIES[rarity].name.toLowerCase()}${owned(shown) ? ' (tu l’as déjà : ferraille)' : ''}`));
        box.append(el('em', far ? 'far' : '', far ? 'Trop loin, approche-toi' : 'Harpon : tiens appuyé pour l’arracher'));
      }
    }
    $('#reticle').className = hooked ? 'hidden' : aimed ? (far ? 'far' : 'on') : '';
    $('#strain').hidden = !hooked;
    if (!hooked) return;
    const { swerve, sawing, tension, torn } = harpoon;
    $('#strain').style.setProperty('--rarity', RARITIES[PIECES[harpoon.prize!.id].rarity].color);
    const danger = swerve !== 'none' || tension > 0.8;
    const order = $('#order');
    order.classList.toggle('danger', danger);
    const said = swerve !== 'none' ? 'Il tire, lâche !' : tension > 0.8 ? 'Lâche, ça va casser !' : sawing !== null ? `Tire ! Ils scient le câble : ${Math.ceil(sawing)} s` : 'Reste appuyé pour tirer';
    if (order.textContent !== said) order.textContent = said;
    $<HTMLElement>('#torn i').style.width = `${Math.min(1, torn) * 100}%`;
    $<HTMLElement>('#tension i').style.width = `${Math.min(1, tension) * 100}%`;
    $('#tension').classList.toggle('danger', danger);
  }

  /** Les cartes viennent de changer. */
  onDeal: (offers: readonly Offer[], cards: readonly HTMLElement[]) => void = () => {};
  /** Une carte vient d'être prise, à la souris ou au clavier. */
  taken(index: number) {
    const card = document.querySelectorAll<HTMLElement>('#offers .card')[index];
    if (card) fling(card);
  }

  /** Pose les cartes sur la table. On continue de rouler pendant qu'on choisit. */
  private deal(e: Evolution) {
    this.shown = e.offers;
    const table = $('#offers');
    table.hidden = !e.offers.length;
    document.body.classList.toggle('dealing', !table.hidden);
    if (!e.offers.length) return this.onDeal([], []);
    const growing = e.offers[0].kind === 'form';
    const wild = e.offers.every((o) => o.kind === 'shape');
    const title = el('h2', '');
    title.append(el('span', 'enseigne', growing ? 'Ta machine grandit : plus forte, plus lente' : wild ? 'Ta machine se transforme' : e.gift ? 'Cœur de géant : choisis une pièce' : `Niveau ${e.level} : choisis une pièce`));
    if (!growing && !wild) {
      const odds = el('span', 'odds');
      for (const r of RARITY_IDS) {
        const chance = Math.round(e.odds[r] * 1000) / 10;
        if (!chance) continue;
        const one = el('i', '', `${RARITIES[r].name} ${String(chance).replace('.', ',')} %${r === 'legendaire' ? ' par tirage' : ''}`);
        one.style.setProperty('--rarity', RARITIES[r].color);
        odds.append(one);
      }
      if (e.gift && e.free.length) {
        const one = el('i', '', `Parfois une transformation, ${Math.round(SHAPE_ODDS * 100)} % par tirage`);
        one.style.setProperty('--rarity', SHAPE_COLOR);
        odds.append(one);
      }
      title.append(odds);
    }
    const cards = e.offers.map((offer, i) => {
      const card = offerCard(offer, e.base, e.forms, i + 1);
      card.style.setProperty('--late', `${i * 0.16}s`);
      card.addEventListener('click', () => this.onPick(i));
      return card;
    });
    table.replaceChildren(title, ...cards);
    this.onDeal(e.offers, cards);
    table.classList.toggle('growing', growing);
    table.classList.toggle('four', cards.length > 3);
  }

  /** Étiquettes accrochées aux épaves repérées ; à portée de câble, elles se cliquent. */
  track(sites: Site[], from: THREE.Vector3, camera: THREE.Camera, range: number, bite: number, ready: (s: Site) => boolean, width: number, height: number) {
    const near = sites
      .filter((s) => s.state === 'free' && s.size <= bite)
      .map((site) => ({ site, d: Math.hypot(site.at.x - from.x, site.at.z - from.z) }))
      .filter(({ d }) => d < range)
      .sort((a, b) => a.d - b.d);
    let used = 0;
    for (const { site, d } of near) {
      if (used === LABELS) break;
      const p = this.p.copy(site.at).setY(site.at.y + site.tall * 1.7).project(camera);
      const behind = p.z > 1;
      let x = (p.x * 0.5 + 0.5) * width;
      let y = (0.5 - p.y * 0.5) * height;
      const off = behind || x < 0 || x > width || y < 0 || y > height;
      if (off) {
        // Hors champ : seule la première garde un repère, collé au bord.
        if (used) continue;
        if (behind) x = width - x;
        x = x < width / 2 ? 0 : width;
        y = height * 0.42;
      }
      const label = this.labels[used];
      const { box, mark, name, far, key } = label;
      label.site = site;
      const now = ready(site);
      box.className = `label wreck${now ? ' ready' : ''}${site.wreck || site.heart ? ' prize' : ''}`;
      box.style.setProperty('--family', FAMILIES[site.family as Family].color);
      const what = site.heart ? 'Cœur du géant' : !site.wreck ? 'Épave' : site.wreck.color === this.mine ? 'Ta carcasse' : `Carcasse de ${site.wreck.name}`;
      // E prend la plus proche : la touche ne se montre que sur celle-là.
      key.hidden = !now || used > 0 || touch();
      // Une épave ordinaire se passe de nom : son signe et sa distance suffisent.
      name.textContent = now ? `Attraper${site.wreck || site.heart ? ` : ${what[0].toLowerCase()}${what.slice(1)}` : ''}` : site.wreck || site.heart ? what : '';
      const kind: Sign = off ? (x < width / 2 ? 'gauche' : 'droite') : site.heart ? 'coeur' : site.wreck ? 'carcasse' : (site.family as Family);
      sign(mark, kind);
      far.textContent = now ? '' : `${Math.round(d)} m`;
      if (places.set(`site:${used}`, box, x, off ? y : y - LIFT, now ? 1 : 4, 40, off ? undefined : y)) used++;
    }
    for (let i = used; i < LABELS; i++) places.hide(`site:${i}`, this.labels[i].box);
  }

  hideLabels() {
    this.labels.forEach(({ box }, i) => places.hide(`site:${i}`, box));
    this.giants.forEach(({ box }, i) => places.hide(`giant:${i}`, box));
    places.hide('titan', this.rival);
  }

  private lanes: { gain?: Lane; loss?: Lane; hold?: Lane } = {};
  /** Un chiffre à côté de la machine. Tant que ça tombe, il s'additionne ; puis il s'envole. */
  pop(text: string, color: string) {
    const amount = Number(/\d+/.exec(text)?.[0] ?? 0);
    const kind = /^[-−]/.test(text) ? 'loss' : /soute/.test(text) ? 'hold' : 'gain';
    let lane = this.lanes[kind];
    if (!lane) {
      const box = el('div', `pop ${kind}`);
      $('#labels').append(box);
      lane = this.lanes[kind] = { box, sum: 0, timer: 0 };
    }
    lane.sum += amount;
    lane.box.textContent = `${kind === 'loss' ? '−' : '+'}${lane.sum}${kind === 'hold' ? ' en soute' : ''}`;
    lane.box.style.setProperty('--tone', color);
    lane.box.classList.toggle('big', lane.sum >= 40);
    clearTimeout(lane.timer);
    const done = lane;
    lane.timer = window.setTimeout(() => {
      delete this.lanes[kind];
      done.box.classList.add('gone');
      setTimeout(() => done.box.remove(), 800);
    }, 1100);
  }
}

interface Lane {
  box: HTMLElement;
  sum: number;
  timer: number;
}
