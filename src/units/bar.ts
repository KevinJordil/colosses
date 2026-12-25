import { COLORS } from '../arena';
import { cap } from '../keys';
import { photo } from '../photos';
import { calm } from '../settings';
import type { Stage } from '../stage';
import { Act, KINDS, RAID, TRADES, type Hired as Kind } from './kinds';
import { JOBS } from './trades';
import type { Units } from './units';
import './units.css';

const CRATE = '<path d="M3 10l15-6 15 6v17l-15 7-15-7z"/><path class="cut" d="M6 13l11 4v13L6 25zM30 13l-11 4v13l11-5z"/>';
const draw = (inner: string) => `<svg viewBox="0 0 42 36" aria-hidden="true">${inner}</svg>`;

/** Appuyer aussi longtemps au doigt ouvre la fiche au lieu d'acheter. */
const PRESS = 420;

/** La rangée du bas : la soute, quatre personnages à acheter, et l'ordre d'aborder. */
export class Bar {
  private root = document.createElement('section');
  private alert = document.createElement('p');
  private hold: HTMLElement;
  private room: HTMLElement;
  private order: HTMLButtonElement;
  private buttons: { kind: Kind; box: HTMLButtonElement; face: HTMLImageElement; price: HTMLElement; count: HTMLElement; wait: HTMLElement; job: HTMLElement }[];
  /** Pourquoi celui-là, maintenant : une étiquette au-dessus de sa case. */
  private why = document.createElement('p');
  private held = 0;
  private since = 1;
  private shown = '';

  constructor(private stage: Stage, private units: Units) {
    const { root, alert } = this;
    root.id = 'crew';
    root.setAttribute('aria-label', 'Équipage');
    root.innerHTML = `<div id="hold" title="Ferraille en soute : elle paie l’équipage">${draw(CRATE)}<span><b>0</b><i>en soute</i><small>à bord</small></span></div><div id="hire"></div><button id="board" hidden><b></b><small></small></button>`;
    this.hold = root.querySelector('#hold b')!;
    this.room = root.querySelector('#hold small')!;
    this.order = root.querySelector('#board')!;
    this.buttons = KINDS.map((kind) => {
      const { name, key } = TRADES[kind];
      const { job, tell, when, fears } = JOBS[kind];
      const box = document.createElement('button');
      box.className = 'hire';
      box.dataset.kind = kind;
      box.innerHTML = `<i class="wait"></i><em></em><b>${name}</b><strong></strong><span class="job">${job}</span><div class="sheet"><b>${name}</b><p>${tell}</p><dl><dt>Utile</dt><dd>${when}</dd><dt>Craint</dt><dd>${fears}</dd></dl></div>`;
      const face = photo(`${kind}-0`);
      box.querySelector('.wait')!.after(cap(key), face);
      box.addEventListener('click', () => (this.held ? (this.held = 0) : this.buy(kind)));
      this.press(box);
      root.querySelector('#hire')!.append(box);
      return { kind, box, face, price: box.querySelector('strong')!, count: box.querySelector('em')!, wait: box.querySelector('.wait')!, job: box.querySelector('.job')! };
    });
    this.why.id = 'why';
    this.why.hidden = true;
    root.append(this.why);
    this.order.addEventListener('click', () => this.command());
    document.querySelector('#bottom')!.append(root);
    alert.id = 'raid';
    alert.setAttribute('role', 'status');
    alert.hidden = true;
    document.querySelector('#note')!.before(alert);
    addEventListener('pointermove', (e) => (e.movementX || e.movementY) && document.body.classList.remove('still'));
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || stage.choosing || e.target instanceof HTMLInputElement) return;
      const kind = KINDS.find((k) => TRADES[k].key === e.code);
      if (kind) this.buy(kind);
      if (e.code === 'KeyG') this.command();
    });
  }

  /** Au doigt : appui long, la fiche ; elle se ferme quand on touche ailleurs. */
  private press(box: HTMLElement) {
    let timer = 0;
    const shut = () => this.root.querySelector('.hire.open')?.classList.remove('open');
    box.addEventListener('pointerdown', (e) => {
      clearTimeout(timer);
      this.held = 0;
      const open = box.classList.contains('open');
      shut();
      if (e.pointerType === 'mouse' || open) return;
      timer = window.setTimeout(() => {
        this.held = 1;
        box.classList.add('open');
      }, PRESS);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(type, () => clearTimeout(timer));
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointerdown', (e) => !this.root.contains(e.target as Node) && shut());
  }

  reset() {
    this.units.trades.reset();
    this.why.hidden = true;
    this.shown = '';
    this.since = 1;
    this.alert.hidden = true;
    // La souris dormait là où le bouton vient d'apparaître : pas d'info-bulle tant qu'elle n'a pas bougé.
    document.body.classList.add('still');
    // Mon équipage porte ma couleur, sur la photo aussi.
    const { color } = this.stage.arena.me;
    this.root.style.setProperty('--mine', color);
    const tone = Math.max(0, (COLORS as readonly string[]).indexOf(color));
    for (const { kind, face } of this.buttons) face.src = photo(`${kind}-${tone}`).src;
  }

  private buy(kind: Kind) {
    const { units } = this;
    const { hud, arena } = this.stage;
    const f = arena.me;
    if (units.buy(f, kind)) {
      this.since = 1;
      units.trades.heard(kind);
      return;
    }
    const box = this.buttons.find((b) => b.kind === kind)!.box;
    box.classList.remove('no');
    void box.offsetWidth;
    box.classList.add('no');
    if (!f.alive) return;
    if (!units.aboard(f).free) hud.note('Plus de place à bord : grandis pour en prendre plus', 2.4);
    else hud.note(`Il manque ${Math.ceil(units.price(f, kind) - f.purse)} de ferraille`, 2);
  }

  /** Le même bouton lance l'abordage et sonne le repli. */
  private command() {
    const { units } = this;
    if (units.order) return units.order();
    const { hud, arena } = this.stage;
    const f = arena.me;
    this.since = 1;
    if (units.raiding(f)) {
      units.retreat(f);
      hud.note('Repli : tout le monde rentre', 2);
      return;
    }
    const n = units.aboard(f);
    if (n.abordeur + n.pillard === 0) hud.note('Recrute d’abord un abordeur ou un pillard', 2.4);
    else if (units.board(f)) hud.note(`À l’abordage de ${units.raiding(f)!.name} ! Lâche le volant, ta machine s’en approche`, 3.5);
    else hud.note('Personne à aborder dans les parages', 2.2);
  }

  /** Un seul conseil à la fois : la case s'allume, et une ligne dit pourquoi. */
  private advise(dt: number, free: number, purse: number) {
    const { units, why } = this;
    const { me } = this.stage.arena;
    const hint = units.trades.suggest(dt, (kind) => me.alive && free > 0 && purse >= units.price(me, kind));
    const fresh = !!hint && why.dataset.kind !== hint.kind;
    for (const { kind, box } of this.buttons) {
      const on = hint?.kind === kind;
      if (box.classList.contains('now') !== on) box.classList.toggle('now', on);
      if (on && fresh) {
        why.style.left = `${box.offsetLeft + (box.offsetParent === this.root ? 0 : box.parentElement!.offsetLeft)}px`;
        why.classList.toggle('last', kind === 'mecano' || kind === 'pillard');
        why.style.right = `${this.root.clientWidth - box.offsetLeft - box.offsetWidth}px`;
      }
    }
    if (hint && why.textContent !== hint.why) why.textContent = hint.why;
    why.dataset.kind = hint?.kind ?? '';
    why.hidden = !hint;
    if (fresh && !calm()) why.animate([{ translate: '0 6px', opacity: 0 }, {}], { duration: 200, easing: 'ease-out' });
  }

  update(dt: number) {
    if ((this.since += dt) < 0.12) return;
    const lapse = Math.min(0.5, this.since);
    this.since = 0;
    const { units } = this;
    const { arena } = this.stage;
    const f = arena.me;
    const n = units.aboard(f);
    const queue = units.queue(f);
    const purse = Math.floor(f.purse);
    // La barre d'attente avance sans réécrire le reste.
    for (const { kind, wait } of this.buttons) {
      const next = queue.find((o) => o.kind === kind);
      wait.style.width = next ? `${100 * (1 - Math.max(0, next.left) / next.wait)}%` : '0';
    }
    // Le métier s'efface devant ce qu'il vient de rapporter.
    units.trades.update(lapse);
    for (const { kind, box, job } of this.buttons) {
      const got = units.trades.result(kind);
      const said = got || (queue.some((o) => o.kind === kind) ? 'Il arrive…' : JOBS[kind].job);
      if (job.textContent !== said) job.textContent = said;
      box.classList.toggle('did', !!got);
    }
    this.advise(lapse, n.free, purse);
    const target = units.hunted?.() ?? units.raiding(f);
    const foe = target ?? arena.foes(f)[0];
    const far = foe ? Math.max(0, Math.round(units.gap(f, foe) / 5) * 5) : 0;
    const raiders = units.raiders(f);
    // Chez eux : combien de miens à bord, et ce qu'ils portent.
    let [there, taken] = [0, 0];
    for (const u of units.all) if (u.owner === f && u.abroad && u.act !== Act.dead) {
      there++;
      taken += u.load;
    }
    const state = [purse, n.tireur, n.abordeur, n.pillard, n.mecano, n.queued, n.room, n.away, queue.map((o) => o.kind).join(), target?.id, foe?.id, far, raiders.length, raiders[0]?.owner.id, there, Math.round(taken), f.alive].join();
    if (state === this.shown) return;
    this.shown = state;

    this.hold.textContent = String(purse);
    this.room.textContent = `${n.total + n.queued}/${n.room} à bord`;
    this.root.classList.toggle('full', n.free === 0);
    for (const { kind, box, price, count } of this.buttons) {
      const cost = units.price(f, kind);
      const soon = queue.filter((o) => o.kind === kind).length;
      price.textContent = String(cost);
      count.textContent = n[kind] + soon ? String(n[kind] + soon) : '';
      const can = f.alive && n.free > 0 && purse >= cost;
      box.classList.toggle('poor', !can);
      box.setAttribute('aria-disabled', String(!can));
      box.setAttribute('aria-label', `${TRADES[kind].name}, ${cost} de ferraille, ${n[kind]} à bord. ${JOBS[kind].tell}`);
    }
    const able = !!foe && f.alive;
    const ready = able && units.gap(f, foe) < RAID.forget;
    // Rien à aborder : pas de bouton. Il ne se montre que le jour où il sert.
    this.order.hidden = !target && !(able && far < RAID.forget);
    this.order.classList.toggle('ready', ready && !target);
    this.order.classList.toggle('back', !!target);
    const call = target ? 'Repli' : 'À l’abordage !';
    if (this.order.children[0].lastChild?.textContent !== call) this.order.children[0].replaceChildren(cap('G'), call);
    this.order.children[1].textContent = target ? (there ? `${there} chez ${target.name}` : `Approche de ${target.name}, ${far} m`) : foe ? `${foe.name}, à ${far} m` : '';

    const { alert } = this;
    alert.hidden = !raiders.length && !there;
    if (raiders.length) {
      const from = raiders[0].owner;
      alert.style.setProperty('--foe', from.color);
      alert.className = 'danger';
      alert.textContent = `${from.name} t’aborde : ${raiders.length} à bord !`;
    } else if (there) {
      const at = target ?? foe;
      alert.style.setProperty('--foe', f.color);
      alert.className = '';
      alert.textContent = `${there} des tiens chez ${at?.name ?? 'l’ennemi'}${taken >= 1 ? `, ${Math.round(taken)} de ferraille en sac` : ''}`;
    }
  }
}
