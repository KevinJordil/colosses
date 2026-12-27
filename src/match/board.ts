import { say } from '../say';
import type { Arena, Fighter } from '../arena';
import { machinePhoto } from '../photos';
import type { Rank, Result } from './tally';
import './match.css';

const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};
/** Un fanion : le même dessin sur le tableau et sur le mât du premier. */
const flag = () => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 16 16');
  s.setAttribute('class', 'flag');
  s.innerHTML = '<path d="M3 1v14M4 2l10 1.5-3 2.7 3 3L4 10z"/>';
  return s;
};
export const tons = (w: number) => `${Math.round(w).toLocaleString('fr-FR')} t`;
const time = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Tout ce que la partie écrit à l'écran : le tableau, le compte à rebours, l'alerte et la fin. */
export class Board {
  onAgain: () => void = () => {};
  onLeave: () => void = () => {};
  private board = el('aside');
  private clock = el('div', 'clock');
  private hand = el('b');
  private warn = el('span');
  private list = el('ol');
  private count = el('div');
  private alarm = el('div');
  private arrow = el('i', '', '➤');
  private finish = el('section');
  private rows = new Map<number, { row: HTMLElement; name: HTMLElement; size: HTMLElement; weight: HTMLElement; was: number; lost: number }>();
  private wait = 0;

  constructor() {
    this.board.id = 'ranks';
    this.board.setAttribute('aria-label', 'Classement');
    this.clock.append(this.hand, this.warn);
    this.board.append(this.clock, this.list);
    this.count.id = 'count';
    this.count.setAttribute('role', 'status');
    this.alarm.id = 'alarm';
    this.alarm.setAttribute('role', 'alert');
    this.alarm.append(this.arrow, el('b', '', 'Tu es dans le mur, ta coque s’use'), el('span', '', 'Le centre est par là'));
    this.finish.id = 'finish';
    this.finish.className = 'fonte';
    this.finish.setAttribute('aria-labelledby', 'finish-title');
    this.hide();
    document.querySelector('#note')!.before(this.board);
    document.body.append(this.count, this.alarm, this.finish);
  }

  hide() {
    for (const e of [this.board, this.count, this.alarm, this.finish]) e.hidden = true;
    document.body.classList.remove('counting', 'finished', 'matched');
  }

  begin(fighters: Fighter[]) {
    this.hide();
    this.rows.clear();
    this.list.replaceChildren();
    this.wait = 0;
    for (const f of fighters) this.line(f);
    this.board.hidden = false;
    document.body.classList.add('matched');
  }

  /** La ligne de quelqu'un, créée au besoin : on peut arriver en pleine partie. */
  private line(f: Fighter) {
    const known = this.rows.get(f.id);
    if (known) return known;
    const row = el('li');
    row.style.setProperty('--mine', f.color);
    const [name, size, weight] = [el('b', '', f.name), el('i', 'size'), el('span')];
    size.append(el('u'), el('u'), el('u'));
    row.append(flag(), name, size, weight);
    const line = { row, name, size, weight, was: f.weight, lost: 0 };
    this.rows.set(f.id, line);
    return line;
  }

  /** Trois, deux, un, et la règle en deux phrases. */
  counting(left: number, rules: string) {
    this.count.hidden = false;
    document.body.classList.add('counting');
    const said = left > 0.6 ? String(Math.min(3, Math.ceil(left - 0.6))) : 'Roule !';
    if (this.count.dataset.said === said) return;
    this.count.dataset.said = said;
    this.count.replaceChildren(el('strong', left > 0.6 ? '' : 'go', said), ...(left > 0.6 ? [el('p', '', rules)] : []));
  }
  counted() {
    if (this.count.hidden) return;
    this.count.hidden = true;
    this.count.dataset.said = '';
    document.body.classList.remove('counting');
  }

  /**
   * Quatre fois par seconde suffisent. `storm` : secondes avant le mur, négatif une fois levé.
   * `out` : la dernière vie a commencé, et il dit qui est éliminé.
   */
  update(dt: number, { fighters, me }: Arena, leader: Fighter | null, left: number, storm: number, out: ((id: number) => boolean) | null) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.25;
    const alive = out ? fighters.filter((f) => !out(f.id)).length : 0;
    say(this.hand, out ? String(alive) : time(left));
    const soon = out ? 'encore en jeu' : left < 60 ? 'Dernière vie' : storm > 60 ? 'avant la fin' : storm > 0 ? `Mur dans ${Math.ceil(storm)} s` : 'Le mur avance';
    this.board.classList.toggle('final', !!out);
    if (this.warn.textContent !== soon) {
      this.warn.textContent = soon;
      this.warn.classList.toggle('hot', !out && storm <= 60);
    }
    const order = [...fighters].sort((a, b) => (out ? Number(out(a.id)) - Number(out(b.id)) : 0) || b.weight - a.weight || a.id - b.id);
    // Parti pour de bon : sa ligne s'en va aussi.
    if (this.rows.size > order.length) for (const [id, { row }] of this.rows) if (!order.some((f) => f.id === id)) {
      row.remove();
      this.rows.delete(id);
    }
    order.forEach((f, i) => {
      const line = this.line(f);
      const { row, size, weight } = line;
      // Une perte se voit : elle prend un instant la place du poids.
      const drop = line.was - f.weight;
      if (drop >= 1) [line.lost, weight.dataset.lost] = [8, `−${tons(drop)}`];
      line.was = f.weight;
      if (line.lost > 0) line.lost--;
      if (this.list.children[i] !== row) this.list.insertBefore(row, this.list.children[i] ?? null);
      const state = `${f === me ? 'me ' : ''}${f === leader ? 'first ' : ''}${f.alive ? '' : 'down '}${out?.(f.id) ? 'out' : ''}`;
      if (row.className !== state) row.className = state;
      const place = i ? `${i + 1}e` : '1er';
      if (row.dataset.place !== place) row.dataset.place = place;
      if (size.dataset.size !== String(f.evolution.size)) size.dataset.size = String(f.evolution.size);
      // Une fois la sirène passée, le poids ne compte plus : on lit la coque qui reste.
      const now = out?.(f.id) ? 'éliminé' : !f.alive ? (out ? 'revient' : 'détruit') : out ? `${Math.ceil(Math.max(0, f.hull / f.sturdy) * 100)} %` : line.lost ? weight.dataset.lost! : tons(f.weight);
      weight.classList.toggle('lost', !out && !!line.lost && f.alive);
      say(weight, now);
    });
  }

  /** Dans le mur : où est le centre, vu de la caméra. */
  lost(inside: boolean, angle: number) {
    this.alarm.hidden = !inside;
    if (inside) this.arrow.style.transform = `rotate(${(angle * 180) / Math.PI - 90}deg)`;
  }

  end({ fighters, me, wire }: Arena, { rank, awards }: Result, host: boolean) {
    this.hide();
    document.body.classList.add('finished');
    const who = (id: number) => fighters.find((f) => f.id === id);
    const place = rank.findIndex((r) => r.who === me.id) + 1;
    const title = el('h1', '', place === 1 ? 'Tu es le dernier debout !' : `${who(rank[0].who)?.name ?? 'Un autre'} gagne, tu finis ${place}e`);
    title.id = 'finish-title';
    this.finish.classList.toggle('won', place === 1);
    // Pourquoi c'est fini, en une ligne.
    const [first, second] = rank;
    const last = second && who(second.who);
    const by = (r: Rank) => (r.by === undefined || r.by < 0 ? undefined : who(r.by));
    const how = el('p', 'how', !last ? '' : by(second)?.id === first.who
      ? `${first.who === me.id ? 'Tu as' : `${who(first.who)?.name ?? 'Il'} a`} éliminé ${last === me ? 'le dernier en face : toi' : last.name} pour finir`
      : `${last === me ? 'Tu es tombé' : `${last.name} est tombé`} en dernier`);
    const fate = (r: Rank) => (r === first ? 'dernier debout' : by(r) ? `éliminé par ${by(r) === me ? 'toi' : by(r)!.name}` : 'éliminé');
    const podium = el('ol', 'podium');
    rank.slice(0, 3).forEach((r, i) => {
      const { who: id, weight, size } = r;
      const f = who(id);
      const step = el('li', `step${i + 1}${id === me.id ? ' me' : ''}`);
      step.style.setProperty('--mine', f?.color ?? 'var(--dim)');
      const block = el('div', '', String(i + 1));
      step.append(el('b', '', f?.name ?? '?'), el('span', '', fate(r)), el('small', '', `${tons(weight)}, taille ${size}`), ...(f ? [machinePhoto(f.evolution.base, f.evolution.forms)] : []), block);
      podium.append(step);
    });
    const rest = el('ul', 'rest');
    rank.slice(3).forEach((r, i) => {
      const { who: id } = r;
      const f = who(id);
      const li = el('li', id === me.id ? 'me' : '');
      li.style.setProperty('--mine', f?.color ?? 'var(--dim)');
      li.append(el('i', '', `${i + 4}`), el('b', '', f?.name ?? '?'), el('span', '', fate(r)));
      rest.append(li);
    });
    const facts = el('ul', 'facts');
    for (const { who: id, title: t, said } of awards) {
      const li = el('li');
      li.style.setProperty('--mine', who(id)?.color ?? 'var(--dim)');
      const line = el('p');
      line.append(el('b', '', who(id)?.name ?? '?'), ` : ${said}`);
      li.append(el('strong', '', t), line);
      facts.append(li);
    }
    const again = el('button', 'again main', 'Rejouer') as HTMLButtonElement;
    again.addEventListener('click', () => {
      if (!host) {
        again.textContent = 'On relance…';
        again.disabled = true;
        // Personne n'a répondu : on peut réessayer.
        setTimeout(() => {
          again.textContent = 'Rejouer';
          again.disabled = false;
        }, 6000);
      }
      this.onAgain();
    });
    const leave = el('button', '', wire ? 'Quitter le salon' : 'Retour à l’accueil');
    leave.addEventListener('click', () => this.onLeave());
    const doors = el('div', 'doors');
    doors.append(again, leave);
    this.finish.replaceChildren(title, ...(how.textContent ? [how] : []), podium, ...(rank.length > 3 ? [rest] : []), facts, doors);
    this.finish.hidden = false;
    again.focus({ preventScroll: true });
  }
}
