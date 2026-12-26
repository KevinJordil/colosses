import { glass, say } from '../say';
import * as THREE from 'three';
import { Gauge } from '../combat/gauge';
import { photo, piecePhoto } from '../photos';
import { PATHS, pathOf } from '../paths';
import { PIECES, type PieceId } from '../pieces';
import { cap, keyline, plain, steering } from '../keys';
import { touch } from '../settings';
import { Mode } from '../units/kinds';
import { PISTOL, type Captain } from './captain';
import type { Fighter } from '../arena';
import type { Fate } from './events';
import { beats, Lives } from './lives';
import { goalOf, paces, type Goal } from './goal';
import { plate } from './plate';
import type { Boarding, Bout } from './session';
import { CAST, RIXE, SPOILS } from './tuning';
import './boarding.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};
/** Mes gestes sur le pont. `when` : ceux qui ne servent que par moments n'apparaissent qu'à ce moment-là. */
const KEYS: { keys: string[]; does: string; when?: (c: Captain) => boolean }[] = [
  { keys: ['marche'], does: 'marcher' },
  { keys: ['Clic'], does: 'pistolet' },
  { keys: ['ClicD'], does: 'marteau' },
  { keys: ['F'], does: 'le pousser dans le vide !', when: (c) => c.ripe() },
  { keys: ['R'], does: 'recharger', when: (c) => c.shots < 2 && !c.loading },
  { keys: ['G'], does: 'tes gens : charge, ou repli' },
];
/** Tout ce que l'abordage écrit à l'écran : les câbles, les deux morals, mes armes, et le sort du vaincu. */
export class Panel {
  readonly root = el('section');
  readonly fire = el('button', '', 'Pistolet');
  readonly club = el('button', '', 'Marteau');
  readonly stick = el('div');
  onFate: (what: Fate, pieces?: PieceId[]) => void = () => {};
  private cast = el('div');
  private bars = el('div');
  private pins: HTMLElement[] = [];
  private foot = el('div');
  private aim = el('div');
  private hurt = el('div');
  private fate = el('div');
  private grab = el('p', '', 'Clique pour prendre les commandes');
  private dial = el('div');
  /** Comment on gagne, pendant que les treuils tirent. */
  private brief = el('div');
  private briefed = '';
  /** Ce que chaque camp vient de perdre, et pourquoi. */
  private lost = [{ was: 100, sum: 0, why: '', since: 9 }, { was: 100, sum: 0, why: '', since: 9 }];
  private peek = 0;
  /** Secondes avant de regarder à nouveau qui est au bout du viseur. */
  private gaze = 0;
  private shown = '';
  private p = new THREE.Vector3();
  private lives: Lives;
  /** Les deux morals, le mien d'abord, et ma vie de capitaine. */
  private morals = [new Gauge(), new Gauge()];
  private heart = new Gauge();
  private bout: Bout | null = null;
  private last = 0;

  constructor(private boarding: Boarding, private captain: Captain) {
    const { root, cast, bars, foot, aim, hurt, fate, grab, stick } = this;
    root.id = 'boarding';
    cast.id = 'casting';
    cast.innerHTML = '<b></b><div><i></i><i></i><i></i></div><span></span>';
    bars.id = 'morale';
    bars.innerHTML = '<p class="mine"><b></b><em></em></p><time></time><p class="his"><b></b><em></em></p>';
    this.morals.forEach((g, i) => bars.querySelectorAll('p')[i].append(g.root));
    foot.id = 'captain';
    foot.innerHTML = '<div class="heart"><span>Ta vie</span><b></b></div><div class="shots"><span>Pistolet</span><q></q></div><small></small>';
    foot.querySelector('.heart span')!.after(this.heart.root);
    this.lives = new Lives(boarding.units);
    aim.id = 'sight';
    aim.innerHTML = '<i></i><b></b>';
    hurt.id = 'hurt';
    fate.id = 'fate';
    grab.id = 'grab';
    stick.id = 'stick';
    stick.innerHTML = '<i></i>';
    this.fire.id = 'gun';
    this.club.id = 'club';
    // Le but du moment d'abord, puis ma vanne quand on y touche.
    for (let i = 0; i < 2; i++) {
      const pin = el('div', 'pin-valve');
      pin.innerHTML = '<b></b><em></em><i><u></u></i>';
      this.pins.push(pin);
    }
    this.brief.id = 'brief';
    boarding.combat.stage.arena.on('chute', ({ who, captain: chief, how }) => {
      const { bout } = this;
      const side = bout?.by.id === who ? 0 : bout?.who.id === who ? 1 : -1;
      if (side >= 0) this.lost[side].why = how === 'bord' ? 'par-dessus bord' : chief ? 'capitaine à terre' : 'homme à terre';
    });
    this.dial.id = 'valve-dial';
    this.dial.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="valve-brass" x2="0.7" y2="1"><stop stop-color="#e9cf95"/><stop offset="0.35" stop-color="#8d6c36"/><stop offset="0.7" stop-color="#4b3518"/><stop offset="1" stop-color="#a5824a"/></linearGradient><radialGradient id="valve-face" cx="0.42" cy="0.36"><stop stop-color="#2d2925"/><stop offset="1" stop-color="#0b0908"/></radialGradient></defs><circle cx="100" cy="100" r="99" fill="#0a0705"/><circle class="rim" cx="100" cy="100" r="97"/><circle cx="100" cy="100" r="91" fill="#0a0705"/><circle cx="100" cy="100" r="89.5" fill="url(#valve-face)"/><path class="rail" d="M28 100A72 72 0 0 1 172 100"/><path class="zone" d=""/><path class="open" d=""/><path class="ticks" d="M11.0 100.0L22.0 100.0M14.0 77.0L20.8 78.8M22.9 55.5L29.0 59.0M37.1 37.1L44.8 44.8M55.5 22.9L59.0 29.0M77.0 14.0L78.8 20.8M100.0 11.0L100.0 22.0M123.0 14.0L121.2 20.8M144.5 22.9L141.0 29.0M162.9 37.1L155.2 44.8M177.1 55.5L171.0 59.0M186.0 77.0L179.2 78.8M189.0 100.0L178.0 100.0"/><line class="needle" x1="100" y1="112" x2="100" y2="17"/><circle class="hub" cx="100" cy="100" r="10"/><text x="100" y="153"></text></svg><b></b><span></span>`;
    this.fin.id = 'boarding-end';
    this.fin.setAttribute('role', 'status');
    root.append(this.fin, hurt, this.lives.root, this.dial, ...this.pins, aim, cast, bars, foot, this.brief, stick, this.fire, this.club, grab, fate);
    document.body.append(root);
    root.hidden = true;
  }

  update(camera: THREE.PerspectiveCamera, held: boolean) {
    const { arena, choosing } = this.boarding.combat.stage;
    const { me } = arena;
    const bout = choosing || !me ? null : this.captain.bout;
    const grip = me && this.boarding.against(me);
    const cast = bout || choosing || !me ? null : ((grip?.ties.some(Boolean) ? grip : null) ?? this.boarding.casts.get(me.id) ?? null);
    // Dès le premier crochet planté, et jusqu'à ce que les passerelles touchent.
    const near = choosing || !me ? null : this.boarding.of(me);
    const soon = near ? (near.end || near.t > RIXE.winch + RIXE.fall ? null : near) : cast?.ties.some(Boolean) ? cast : null;
    const brief = this.explain(soon && this.boarding.human(me!) ? soon : null);
    this.root.hidden = !bout && !cast && !brief;
    if (!bout || bout.end) plate('');
    if (!bout) this.bout = null;
    this.fin.hidden = !bout?.end;
    if (bout?.end) this.ending(bout);
    if (this.root.hidden) return;
    this.cast.hidden = !cast;
    if (cast) this.casting(cast.who === me);
    for (const e of [this.bars, this.foot, this.aim, this.hurt]) e.hidden = !bout;
    for (const e of [this.stick, this.fire, this.club]) e.hidden = !bout || !touch() || !!bout.end;
    this.grab.hidden = !bout || held || touch() || !!bout.end;
    this.fate.hidden = true;
    for (const pin of this.pins) pin.hidden = true;
    this.dial.hidden = true;
    if (bout) this.fight(bout, camera);
  }

  /** Avant que les passerelles tombent : comment on gagne, en trois lignes. Vrai tant que c'est affiché. */
  private explain(b: { by: Fighter; who: Fighter } | null) {
    const { brief } = this;
    const { me } = this.boarding.combat.stage.arena;
    const sign = b ? `${b.by.id}-${b.who.id}` : '';
    if (b && this.briefed !== sign) {
      const foe = b.by === me ? b.who : b.by;
      const finger = touch();
      const row = (title: string, line: string) => {
        const li = el('li');
        const said = el('span');
        said.append(...keyline(line));
        li.append(el('b', '', title), said);
        return li;
      };
      // Avant tout : qui est qui.
      const camps = el('p', 'camps');
      camps.append(el('b', 'enemy', 'En rouge'), ' les ennemis. ', el('b', 'mate', 'En bleu'), ' les tiens.');
      const list = el('ol');
      list.append(
        row('Ouvre sa vanne', 'Au fond de son pont. C’est ce qui lui fait le plus mal'),
        row('Mets ses gens à terre', finger ? 'Pistolet ou marteau. Chacun qui tombe lui coûte du moral' : '[Clic] pistolet, [ClicD] marteau. Chacun qui tombe lui coûte du moral'),
        row('Protège ta vanne', 'Il cherche à faire pareil chez toi'),
      );
      brief.replaceChildren(el('h2', '', b.by === me ? 'Comment gagner l’abordage' : `${foe.name} t’aborde : comment gagner`), el('p', '', 'Celui dont le moral tombe à zéro a perdu.'), camps, list);
    }
    this.briefed = sign;
    brief.hidden = !b;
    return !brief.hidden;
  }

  /** La fin, en trois lignes : gagné ou perdu, pourquoi, et ce qui se passe maintenant. Elle reste tant qu'on n'est pas reparti. */
  private ending(b: Bout) {
    const end = b.end!;
    const { me } = this.boarding.combat.stage.arena;
    const attacker = b.by === me;
    const won = attacker === end.won;
    const foe = this.boarding.other(b, me).name;
    const pct = (n: number) => `${Math.round(n * 100)} %`;
    const why = end.why === 'vanne' ? (won ? 'Tu as vidé sa chaudière' : `${foe} a vidé ta chaudière`)
      : end.why === 'temps' ? (won ? 'Temps écoulé : ton moral est plus haut' : end.won ? 'Temps écoulé : son moral est plus haut' : 'Temps écoulé : il fallait gagner avant')
      : won ? 'Son moral est tombé à zéro' : 'Ton moral est tombé à zéro';
    const torn = end.pieces.map((id) => PIECES[id].name).join(', ');
    let next: string;
    if (!end.won) next = attacker ? `Il te repousse : −${pct(RIXE.repelled)} de vie, −${pct(RIXE.turned.purse)} de ferraille` : `Il s’en va. Ta vie remonte à ${pct(RIXE.turned.hull)}`;
    else if (!end.fate) next = won ? 'Choisis ta récompense' : `${foe} choisit : te dévorer, prendre une pièce, ou ton équipage`;
    else if (won) next = { devorer: `Tu dévores ${foe}`, arracher: torn ? `Tu prends : ${torn}` : 'Il n’avait rien à prendre', enroler: 'Son équipage passe chez toi' }[end.fate];
    else next = end.fate === 'devorer' ? `${foe} te dévore. Tu reviens dans un instant` : `${end.fate === 'arracher' ? `Il te prend : ${torn || 'rien'}` : 'Ton équipage passe chez lui'}. Tu repars avec ${pct(RIXE.spared)} de vie, ${RIXE.shelter} s à l’abri`;
    const box = this.fin;
    const [title, because, then] = box.children;
    box.classList.toggle('won', won);
    say(title, won ? 'Gagné !' : 'Perdu');
    say(because, why);
    say(then, next);
  }
  private fin = (() => {
    const box = el('div');
    box.append(el('b'), el('span'), el('strong'));
    box.hidden = true;
    return box;
  })();

  /** Les trois crochets : combien tiennent, et ce qu'il faut faire. */
  private casting(victim: boolean) {
    const { boarding } = this;
    const { me } = boarding.combat.stage.arena;
    const c = victim ? boarding.against(me)! : boarding.casts.get(me.id)!;
    const [title, , line] = this.cast.children;
    this.cast.classList.toggle('danger', victim);
    const held = c.ties.filter((o) => o && o.age > CAST.flight).length;
    const far = Math.max(0, Math.round(boarding.units.gap(c.by, c.who) - boarding.reach(c.by, c.who)));
    say(title, victim ? `${c.by.name} t’agrippe` : `Abordage de ${c.who.name}`);
    const hooks = this.cast.querySelectorAll('i');
    for (const [i, tie] of c.ties.entries()) {
      hooks[i].className = !tie ? '' : tie.age < CAST.flight ? 'fly' : tie.worn > 0.55 ? 'worn' : 'on';
      hooks[i].style.setProperty('--left', `${tie ? 100 - Math.min(1, tie.worn) * 100 : 0}%`);
    }
    const sprint = me.evolution.stats.sprint > 0;
    const down = boarding.combat.kneeling(me);
    const hands = boarding.units.aboard(me).total > 0;
    say(line, victim
      ? down ? (hands ? 'Tu es à genoux : tes gens arrachent les crochets' : 'Tu es à genoux, et seul à bord : prépare-toi à te battre')
        : `${sprint ? 'Pleine vapeur pour les casser' : 'Éloigne-toi pour les casser'}${hands ? '. Tes gens arrachent les crochets' : ''}`
      : held === 0 && far > 0 ? `Approche encore de ${far} m : tes treuils lancent tout seuls` : held < CAST.need ? `${held} câble${held > 1 ? 's' : ''} sur 3. Reste collé` : 'Les treuils se tendent');
  }

  private measured = { w: 0, of: 0, when: 0 };
  /** La largeur d'une barre de moral, relue quand la fenêtre change et de temps en temps : la lire oblige à finir la mise en page. */
  private breadth(bar: HTMLElement) {
    const m = this.measured;
    if (m.of !== glass.w || this.last - m.when > 1000) this.measured = { w: bar.clientWidth, of: glass.w, when: this.last };
    return this.measured.w;
  }

  private fight(b: Bout, camera: THREE.PerspectiveCamera) {
    const { boarding, captain } = this;
    const { me } = boarding.combat.stage.arena;
    const mine = boarding.side(b, me);
    const his = (1 - mine) as 0 | 1;
    const foe = boarding.other(b, me);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.bout !== b) {
      this.bout = b;
      this.lives.clear();
      for (const g of [...this.morals, this.heart]) g.reset();
      for (const i of [0, 1] as const) this.lost[i] = { was: b.moral[i], sum: 0, why: '', since: 9 };
    }
    const [left, clock, right] = this.bars.children as unknown as HTMLElement[];
    const px = Math.max(8, Math.min(27, Math.floor((this.breadth(left) - 30) / 10)));
    for (const [box, f, i, g] of [[left, me, mine, 0], [right, foe, his, 1]] as const) {
      say(box.children[0], f === me ? 'Ton moral' : `Moral de ${f.name}`);
      this.morals[g].update(dt, Math.max(0, b.moral[i] / 100), 10, px);
      const up = boarding.units.all.filter((u) => u.owner === f && u.alive).length;
      // Chaque perte s'écrit à côté de la jauge : on voit ce qui a fait mal.
      const l = this.lost[i];
      const drop = l.was - b.moral[i];
      l.since += dt;
      if (drop > 1.5) {
        l.sum = l.since < 1 ? l.sum + drop : drop;
        l.since = 0;
        if (b.leaking[i] && drop > 15) l.why = 'vanne ouverte';
      }
      l.was = b.moral[i];
      const fresh = l.since < 1.8;
      box.classList.toggle('lost', fresh);
      say(box.children[1], fresh ? `−${Math.round(l.sum)} ${l.why}`.trim() : b.leaking[i] ? 'vanne ouverte' : b.rage > 0 && b.weak === i ? 'dernier carré' : `${up} debout`);
      box.classList.toggle('leak', b.leaking[i]);
      box.classList.toggle('low', b.moral[i] < 30);
    }
    const u = captain.body;
    const waiting = b.t < RIXE.winch + RIXE.fall;
    say(clock, b.end || waiting ? '' : String(Math.max(0, Math.ceil(RIXE.most + RIXE.winch - b.t))));
    const goal = b.end || waiting ? null : goalOf(boarding, captain, b, touch() ? 'Marteau' : 'E');
    if (goal) plate(goal.title, goal.line, goal.step, goal.alarm);
    else if (!b.end) plate(mine ? 'On t’aborde' : 'À l’abordage', 'Tu es le capitaine. Les passerelles tombent', 0);
    // La vie et le barillet.
    const share = u?.alive ? u.life / u.full : 0;
    this.heart.update(dt, share, u ? beats(u) : 10, 18);
    say(this.foot.querySelector('b')!, String(Math.ceil(share * 100)));
    if (b.end || waiting) this.lives.clear();
    else this.lives.update(dt, me, foe, u ?? null, camera);
    this.foot.classList.toggle('low', share < 0.35);
    say(this.foot.querySelector('q')!, captain.loading > 0 ? 'recharge' : '▮'.repeat(captain.shots) + '▯'.repeat(PISTOL.shots - captain.shots));
    const small = this.foot.querySelector('small')!;
    const known = touch() ? 'doigt' : 'clavier';
    if (small.dataset.keys !== known) {
      small.dataset.keys = known;
      small.replaceChildren(...(touch() ? [] : KEYS).map(({ keys, does }) => {
        const line = el('span');
        line.append(...keys.map((k) => (k === 'marche' ? steering() : cap(k))), does);
        return line;
      }));
    }
    if ((this.peek -= dt) <= 0 && !touch()) {
      this.peek = 0.12;
      KEYS.forEach(({ when }, i) => {
        const line = small.children[i] as HTMLElement;
        line.hidden = !!when && !when(captain);
        line.classList.toggle('now', !!when);
      });
    }
    const down = !u?.alive || u.mode === Mode.hatch;
    this.aim.hidden = down || !!b.end;
    this.foot.hidden = !!b.end;
    // Ce que je viens de faire, écrit là où je regarde.
    const { dealt, taken } = captain;
    const [dot, count] = this.aim.children as unknown as HTMLElement[];
    if ((this.gaze -= dt) <= 0) {
      this.gaze = 0.08;
      const at = down || b.end ? null : captain.facing();
      this.aim.className = at ?? '';
    }
    dot.className = dealt.since < 0.18 ? (dealt.felled ? 'felled' : 'hit') : '';
    say(count, dealt.since > 0.9 ? (this.aim.className === 'enemy' ? 'Ennemi' : this.aim.className === 'mate' ? 'Allié' : '') : dealt.felled ? 'À terre !' : dealt.kick ? 'Dégage !' : `−${dealt.share} %`);
    count.classList.toggle('who', dealt.since > 0.9);
    count.style.opacity = String(dealt.since > 0.9 ? 1 : Math.min(1, (0.9 - dealt.since) * 3));
    this.hurt.style.opacity = String(b.end ? 0 : taken.since < 0.6 ? (0.6 - taken.since) / 0.6 : share && share < 0.3 ? 0.28 : 0);
    this.hurt.style.setProperty('--from', `${-taken.from}rad`);
    if (!b.end && !waiting) {
      if (goal?.spot) this.pin(this.pins[0], goal, camera, goal.sign === 'Sa vanne' ? b.grip[his] : goal.sign === 'Ta vanne' ? b.grip[mine] : 0);
      // On touche à ma vanne pendant que je suis ailleurs.
      if (b.grip[mine] > 0.05 && goal?.spot !== b.valves[mine]) this.pin(this.pins[1], { spot: b.valves[mine], sign: 'Ta vanne', alarm: true }, camera, b.grip[mine]);
    }
    if (!b.end) this.crank(b, mine);
    if (b.end?.won && !b.end.fate && mine === 0) this.sentence(b);
    else this.shown = '';
  }

  /** Le cadran de la vanne : l'aiguille, la plage de laiton, et de combien elle est ouverte. */
  private crank(b: Bout, mine: 0 | 1) {
    const { captain, dial } = this;
    const { wheel } = captain;
    const near = wheel?.side ?? captain.valve();
    // Grande ouverte, il n'y a plus rien à tourner.
    if (near === null || (near !== mine && b.leaking[near])) return;
    dial.hidden = false;
    const own = near === mine;
    const arc = (from: number, to: number, r: number) => {
      const at = (k: number) => `${(100 - Math.cos(k * Math.PI) * r).toFixed(1)} ${(100 - Math.sin(k * Math.PI) * r).toFixed(1)}`;
      return `M${at(from)}A${r} ${r} 0 0 1 ${at(to)}`;
    };
    const [, zone, open] = dial.querySelectorAll('path');
    zone.setAttribute('d', wheel ? arc(wheel.from, wheel.to, 72) : '');
    open.setAttribute('d', b.grip[near] > 0.01 ? arc(0, Math.min(0.999, b.grip[near]), 52) : '');
    const needle = dial.querySelector('line')!;
    needle.setAttribute('transform', `rotate(${(captain.needle - 0.5) * 180} 100 100)`);
    needle.style.opacity = wheel ? '1' : '0.25';
    say(dial.querySelector('text')!, `${Math.round(b.grip[near] * 100)} %`);
    dial.classList.toggle('good', !!wheel && wheel.since < 0.3 && wheel.good);
    dial.classList.toggle('miss', !!wheel && wheel.stall > 0);
    const key = touch() ? 'Marteau' : 'E';
    say(dial.querySelector('b')!, !wheel ? `${key} : ${own ? 'refermer ta vanne' : 'empoigner le volant'}` : wheel.stall > 0 ? 'Bloqué !' : `${key} : pousse dans le laiton`);
    say(dial.querySelector('span')!, !wheel ? (own ? 'Tourne en rythme pour la refermer vite' : 'Seul, tourne en rythme : elle s’ouvre deux fois plus vite') : wheel.streak > 1 ? `${wheel.streak} tours d’affilée` : '');
  }

  /** Un repère dans le décor : ce que c'est, à combien de pas, et de quel côté se tourner s'il est hors de l'image. */
  private pin(pin: HTMLElement, { spot, sign, alarm }: Pick<Goal, 'spot' | 'sign' | 'alarm'>, camera: THREE.PerspectiveCamera, grip: number) {
    const p = this.boarding.units.where(spot!, this.p);
    const tall = this.captain.body?.tall ?? 1.6;
    const far = p.distanceTo(camera.position);
    p.y += 1.5 * tall;
    p.project(camera);
    const behind = p.z > 1;
    let [x, y] = [behind ? -p.x : p.x, behind ? -1 : p.y];
    // Hors de l'image, elle reste au bord : on sait de quel côté tourner.
    const edge = behind || Math.abs(x) > 0.92;
    if (edge) x = Math.sign(x || 1) * 0.92;
    // Jamais sous les plaques du haut : leur hauteur est en pixels, quelle que soit l'image.
    y = THREE.MathUtils.clamp(y, -0.5, 1 - (2 * 226) / glass.h);
    pin.hidden = false;
    pin.style.transform = `translate(${((x + 1) / 2) * glass.w}px, ${((1 - y) / 2) * glass.h}px) translate(-50%, -100%)`;
    say(pin.children[0], sign);
    say(pin.children[1], `${edge && x < 0 ? '◀ ' : ''}${paces(far, tall)} m${edge && x > 0 ? ' ▶' : ''}`);
    (pin.children[2] as HTMLElement).hidden = grip < 0.01;
    (pin.querySelector('u') as HTMLElement).style.width = `${grip * 100}%`;
    pin.classList.toggle('alarm', alarm);
    pin.classList.toggle('near', far < 5 * tall && !edge);
  }

  /** Trois plaques : ce que je fais du vaincu. */
  private sentence(b: Bout) {
    const { boarding, fate } = this;
    fate.hidden = false;
    const key = `${b.by.id}-${b.who.id}`;
    const left = `${Math.max(0, Math.ceil(RIXE.choice - b.end!.t))} s`;
    if (this.shown === key) return say(fate.querySelector('time')!, left);
    this.shown = key;
    const { who, by } = b;
    const { evolution } = by;
    const { stakes } = evolution;
    const head = el('h2');
    head.append(el('span', '', 'Ta récompense'), el('time', '', left));
    const row = el('div', 'row');

    const scrap = Math.round((boarding.combat.worth(who) * SPOILS.feast[stakes.devorer]) / 10) * 10;
    const devour = this.verdict(1, 'Dévorer', `+${scrap} t`, '', () => this.onFate('devorer'), photo(`base-${who.base}`), stakes.devorer);

    const spoils = boarding.spoils(who, by);
    const many = Math.min(spoils.length, SPOILS.pieces[stakes.arracher]);
    const prize = `${many} pièce${many > 1 ? 's' : ''}${stakes.arracher ? ', compte double' : ''}`;
    const tear = this.verdict(2, 'Arracher', spoils.length ? prize : 'Rien à prendre', !spoils.length ? 'Elle n’a que sa mitrailleuse' : '',
      () => (spoils.length > many ? this.pick(spoils, many, []) : this.onFate('arracher', spoils)), spoils.length ? piecePhoto(spoils[0], who.base) : photo('mecano-0'), stakes.arracher);
    tear.disabled = !spoils.length;

    const { crew, places, weld } = boarding.muster(by, stakes.enroler);
    const gains = [crew ? `${crew} vétéran${crew > 1 ? 's' : ''}` : '', weld > 0.05 ? `+${Math.round(weld * 100)} % de vie` : ''].filter(Boolean);
    const enlist = this.verdict(3, 'Enrôler', gains.join(', ') || 'Tu es au complet', places ? `+${places} place${places > 1 ? 's' : ''}` : '', () => this.onFate('enroler'), photo('abordeur-0'), stakes.enroler);
    row.append(devour, tear, enlist);
    fate.replaceChildren(head, row);
  }
  /** `stake` : ce que vaut ce choix en ce moment, de 0 à 3 ; 1, la valeur normale, ne s'écrit pas. Il monte tant qu'on prend les autres. */
  private verdict(n: number, title: string, gain: string, line: string, act: () => void, face: HTMLElement, stake = -1) {
    const box = el('button', 'verdict');
    box.append(face, cap(String(n)), el('b', '', title), el('strong', '', gain), el('span', '', line));
    if (stake >= 0 && stake !== 1) {
      const mark = el('em', ['spent', '', 'up', 'top'][stake], ['Tu viens de le faire', 'Valeur normale', 'A monté', 'Au plus haut'][stake]);
      const rivets = el('i');
      for (let i = 0; i < 3; i++) rivets.append(el('u', i < stake ? 'on' : ''));
      mark.prepend(rivets);
      box.append(mark);
    }
    box.addEventListener('click', act);
    return box;
  }
  /** Lesquelles, parmi les trois qui lui serviraient le plus. */
  private pick(ids: PieceId[], many: number, taken: PieceId[]) {
    const { by, who } = this.captain.bout!;
    const { tally } = by.evolution;
    const left = ids.filter((id) => !taken.includes(id));
    say(this.fate.querySelector('h2 span')!, many === 1 ? 'Laquelle ?' : taken.length ? 'Et la deuxième ?' : 'Laquelle d’abord ?');
    this.fate.querySelector('.row')!.replaceChildren(...left.map((id, i) => {
      const path = pathOf(id);
      const next = () => (taken.length + 1 >= many ? this.onFate('arracher', [...taken, id]) : this.pick(ids, many, [...taken, id]));
      return this.verdict(i + 1, PIECES[id].name, plain(`${PIECES[id].big} ${PIECES[id].what}`), path ? `${PATHS[path].name} : tu en as ${tally[path]}` : '', next, piecePhoto(id, who.base));
    }));
  }
  /** Le clavier choisit comme la souris. */
  press(n: number) {
    if (this.fate.hidden) return false;
    this.fate.querySelectorAll<HTMLButtonElement>('.verdict')[n]?.click();
    return true;
  }
}
