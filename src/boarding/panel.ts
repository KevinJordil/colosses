import { glass, say } from '../say';
import * as THREE from 'three';
import { Gauge } from '../combat/gauge';
import { photo, piecePhoto } from '../photos';
import { PATHS, pathOf } from '../paths';
import { PIECES, type PieceId } from '../pieces';
import { cap, steering } from '../keys';
import { touch } from '../settings';
import { Mode } from '../units/kinds';
import { PISTOL, type Captain } from './captain';
import type { Fate } from './events';
import { beats, Lives } from './lives';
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
/** Mes gestes sur le pont. */
const KEYS: [keys: string[], does: string][] = [[['marche'], 'marcher'], [['Clic'], 'pistolet'], [['ClicD'], 'marteau'], [['F'], 'coup de botte'], [['E'], 'vanne'], [['Espace'], 'sauter'], [['R'], 'recharger'], [['G'], 'charge']];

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
    for (const text of ['Sa vanne', 'Ta vanne']) {
      const pin = el('div', 'pin-valve');
      pin.innerHTML = `<b>${text}</b><i><u></u></i>`;
      this.pins.push(pin);
    }
    this.dial.id = 'valve-dial';
    this.dial.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="valve-brass" x2="0.7" y2="1"><stop stop-color="#e9cf95"/><stop offset="0.35" stop-color="#8d6c36"/><stop offset="0.7" stop-color="#4b3518"/><stop offset="1" stop-color="#a5824a"/></linearGradient><radialGradient id="valve-face" cx="0.42" cy="0.36"><stop stop-color="#2d2925"/><stop offset="1" stop-color="#0b0908"/></radialGradient></defs><circle cx="100" cy="100" r="99" fill="#0a0705"/><circle class="rim" cx="100" cy="100" r="97"/><circle cx="100" cy="100" r="91" fill="#0a0705"/><circle cx="100" cy="100" r="89.5" fill="url(#valve-face)"/><path class="rail" d="M28 100A72 72 0 0 1 172 100"/><path class="zone" d=""/><path class="open" d=""/><path class="ticks" d="M11.0 100.0L22.0 100.0M14.0 77.0L20.8 78.8M22.9 55.5L29.0 59.0M37.1 37.1L44.8 44.8M55.5 22.9L59.0 29.0M77.0 14.0L78.8 20.8M100.0 11.0L100.0 22.0M123.0 14.0L121.2 20.8M144.5 22.9L141.0 29.0M162.9 37.1L155.2 44.8M177.1 55.5L171.0 59.0M186.0 77.0L179.2 78.8M189.0 100.0L178.0 100.0"/><line class="needle" x1="100" y1="112" x2="100" y2="17"/><circle class="hub" cx="100" cy="100" r="10"/><text x="100" y="153"></text></svg><b></b><span></span>`;
    root.append(hurt, this.lives.root, this.dial, ...this.pins, aim, cast, bars, foot, stick, this.fire, this.club, grab, fate);
    document.body.append(root);
    root.hidden = true;
  }

  update(camera: THREE.PerspectiveCamera, held: boolean) {
    const { arena, choosing } = this.boarding.combat.stage;
    const { me } = arena;
    const bout = choosing || !me ? null : this.captain.bout;
    const grip = me && this.boarding.against(me);
    const cast = bout || choosing || !me ? null : ((grip?.ties.some(Boolean) ? grip : null) ?? this.boarding.casts.get(me.id) ?? null);
    this.root.hidden = !bout && !cast;
    if (!bout || bout.end) plate('');
    if (!bout) this.bout = null;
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
    }
    const [left, clock, right] = this.bars.children as unknown as HTMLElement[];
    const px = Math.max(8, Math.min(27, Math.floor((this.breadth(left) - 30) / 10)));
    for (const [box, f, i, g] of [[left, me, mine, 0], [right, foe, his, 1]] as const) {
      box.style.setProperty('--team', f.color);
      say(box.children[0], f === me ? 'Ton moral' : `Moral de ${f.name}`);
      this.morals[g].update(dt, Math.max(0, b.moral[i] / 100), 10, px);
      const up = boarding.units.all.filter((u) => u.owner === f && u.alive).length;
      say(box.children[1], b.leaking[i] ? 'vanne ouverte' : b.rage > 0 && b.weak === i ? 'dernier carré' : `${up} debout`);
      box.classList.toggle('leak', b.leaking[i]);
      box.classList.toggle('low', b.moral[i] < 30);
    }
    const u = captain.body;
    const waiting = b.t < RIXE.winch + RIXE.fall;
    say(clock, b.end || waiting ? '' : String(Math.max(0, Math.ceil(RIXE.most + RIXE.winch - b.t))));
    const abroad = u?.at.host === foe.id;
    if (!b.end) plate(mine === 0 ? 'À l’abordage' : 'Défends ton pont', waiting ? 'Tu es le capitaine, sur ton pont. Les passerelles tombent'
      : captain.out > 0 ? 'Tu es tombé. Tu ressors par ta trappe'
        : b.grip[mine] > 0.25 && !abroad ? 'On ouvre ta vanne ! Chasse-les'
          : mine === 0 && !(u && !abroad && u.life < u.full * 0.45 && this.boarding.medic(me)) ? (abroad ? 'Va à sa vanne et tourne le volant. Jette ses gens par-dessus bord' : 'Prends une passerelle et va ouvrir sa vanne')
            : abroad ? 'Tu es chez lui : ouvre sa vanne, et tu retournes l’abordage'
              : u && u.life < u.full * 0.45 && this.boarding.medic(me) ? 'Tu es blessé : rejoins ton mécano, près de ta vanne, il te soigne'
                : 'Garde ta vanne, ou passe chez lui ouvrir la sienne');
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
      small.replaceChildren(...(touch() ? [] : KEYS).map(([keys, does]) => {
        const line = el('span');
        line.append(...keys.map((k) => (k === 'marche' ? steering() : cap(k))), does);
        return line;
      }));
    }
    const down = !u?.alive || u.mode === Mode.hatch;
    this.aim.hidden = down || !!b.end;
    this.foot.hidden = !!b.end;
    // Ce que je viens de faire, écrit là où je regarde.
    const { dealt, taken } = captain;
    const [dot, count] = this.aim.children as unknown as HTMLElement[];
    dot.className = dealt.since < 0.18 ? (dealt.felled ? 'felled' : 'hit') : '';
    say(count, dealt.since > 0.9 ? '' : dealt.felled ? 'À terre !' : dealt.kick ? 'Dégage !' : `−${dealt.share} %`);
    count.style.opacity = String(Math.min(1, (0.9 - dealt.since) * 3));
    this.hurt.style.opacity = String(b.end ? 0 : taken.since < 0.6 ? (0.6 - taken.since) / 0.6 : share && share < 0.3 ? 0.28 : 0);
    this.hurt.style.setProperty('--from', `${-taken.from}rad`);
    if (!b.end && !waiting) {
      this.pin(this.pins[0], b, his, camera, b.grip[his]);
      if (b.grip[mine] > 0.05) this.pin(this.pins[1], b, mine, camera, b.grip[mine]);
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
    if (near === null) return;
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

  private pin(pin: HTMLElement, b: Bout, side: 0 | 1, camera: THREE.PerspectiveCamera, grip: number) {
    const p = this.boarding.units.where(b.valves[side], this.p);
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
    y = THREE.MathUtils.clamp(y, -0.5, 1 - (2 * 184) / glass.h);
    pin.hidden = false;
    pin.style.transform = `translate(${((x + 1) / 2) * glass.w}px, ${((1 - y) / 2) * glass.h}px) translate(-50%, -100%)`;
    (pin.querySelector('u') as HTMLElement).style.width = `${grip * 100}%`;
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
    head.append(el('span', '', `${who.name} se rend. Qu’en fais-tu ?`), el('time', '', left));
    const row = el('div', 'row');

    const scrap = Math.round((boarding.combat.worth(who) * SPOILS.feast[stakes.devorer]) / 10) * 10;
    const devour = this.verdict(1, 'Dévorer', `+${scrap} t d’un coup`, 'Pour grossir. Elle repart de zéro', () => this.onFate('devorer'), photo(`base-${who.base}`), stakes.devorer);

    const spoils = boarding.spoils(who, by);
    const many = Math.min(spoils.length, SPOILS.pieces[stakes.arracher]);
    const prize = stakes.arracher ? `${many} trophée${many > 1 ? 's' : ''}` : 'Une pièce ordinaire';
    const tear = this.verdict(2, 'Arracher', spoils.length ? prize : 'Rien à prendre', !spoils.length ? 'Elle n’a que sa mitrailleuse' : stakes.arracher ? 'Compte double, et personne ne te le vole' : 'Pas un trophée cette fois',
      () => (spoils.length > many ? this.pick(spoils, many, []) : this.onFate('arracher', spoils)), spoils.length ? piecePhoto(spoils[0], who.base) : photo('mecano-0'), stakes.arracher);
    tear.disabled = !spoils.length;

    const { crew, places, weld } = boarding.muster(by, stakes.enroler);
    const gains = [crew ? `${crew} vétéran${crew > 1 ? 's' : ''}` : '', weld > 0.05 ? `+${Math.round(weld * 100)} % de coque` : ''].filter(Boolean);
    const enlist = this.verdict(3, 'Enrôler', gains.join(', ') || 'Tu es au complet', places ? `Et ${places} place${places > 1 ? 's' : ''} de plus à bord, pour de bon` : 'Pour te remettre d’aplomb', () => this.onFate('enroler'), photo('abordeur-0'), stakes.enroler);
    row.append(devour, tear, enlist);
    fate.replaceChildren(head, row);
  }
  /** `stake` : ce que vaut ce choix en ce moment, de 0 à 3. Il monte tant qu'on prend les autres. */
  private verdict(n: number, title: string, gain: string, line: string, act: () => void, face: HTMLElement, stake = -1) {
    const box = el('button', 'verdict');
    box.append(face, cap(String(n)), el('b', '', title), el('strong', '', gain), el('span', '', line));
    if (stake >= 0) {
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
      return this.verdict(i + 1, PIECES[id].name, `${PIECES[id].big} ${PIECES[id].what}`, path ? `${PATHS[path].name} : tu en as ${tally[path]}` : '', next, piecePhoto(id, who.base));
    }));
  }
  /** Le clavier choisit comme la souris. */
  press(n: number) {
    if (this.fate.hidden) return false;
    this.fate.querySelectorAll<HTMLButtonElement>('.verdict')[n]?.click();
    return true;
  }
}
