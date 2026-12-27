import { say } from '../say';
import { photo, piecePhoto } from '../photos';
import { PATHS, pathOf } from '../paths';
import { PIECES, type PieceId } from '../pieces';
import { cap, keyline, plain } from '../keys';
import { touch } from '../settings';
import type { Fate } from './events';
import type { Boarding, Bout } from './session';
import { CAST, RIXE, SPOILS } from './tuning';
import './boarding.css';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
};
/** Autour de la mêlée : les câbles, comment on se bat, qui a gagné, et le sort du vaincu. Pendant, c'est src/abordage/ecran.ts qui écrit. */
export class Panel {
  readonly root = el('section');
  onFate: (what: Fate, pieces?: PieceId[]) => void = () => {};
  private cast = el('div');
  private fate = el('div');
  /** Comment on se bat, pendant que les treuils tirent. */
  private brief = el('div');
  private briefed = '';
  private shown = '';
  private bout: Bout | null = null;

  constructor(private boarding: Boarding) {
    const { root, cast, fate, brief } = this;
    root.id = 'boarding';
    cast.id = 'casting';
    cast.innerHTML = '<b></b><div><i></i><i></i><i></i></div><span></span>';
    fate.id = 'fate';
    brief.id = 'brief';
    this.fin.id = 'boarding-end';
    this.fin.setAttribute('role', 'status');
    root.append(this.fin, cast, brief, fate);
    document.body.append(root);
    root.hidden = true;
  }

  /** `bout` : l'abordage où je suis. */
  update(bout: Bout | null, held: boolean) {
    const { arena, choosing } = this.boarding.combat.stage;
    const { me } = arena;
    const b = choosing || !me ? null : (this.bout = bout);
    const grip = me && this.boarding.against(me);
    const cast = b || choosing || !me ? null : ((grip?.ties.some(Boolean) ? grip : null) ?? this.boarding.casts.get(me.id) ?? null);
    const brief = this.explain(b && !b.end && b.t < RIXE.winch && this.boarding.human(me) ? b : null);
    // La porte vole d'abord ; on lit ensuite.
    const end = b?.end && b.end.t > RIXE.bang ? b : null;
    this.root.hidden = !cast && !brief && !end;
    this.root.classList.toggle('free', !held);
    this.fin.hidden = !end;
    this.cast.hidden = !cast;
    this.fate.hidden = !(end?.end?.won && !end.end.fate && end.by === me);
    if (end) this.ending(end);
    if (cast) this.casting(cast.who === me);
    if (!this.fate.hidden) this.sentence(end!);
    else this.shown = '';
  }

  /** Avant la mêlée : trois lignes, pas une de plus. Vrai tant que c'est affiché. */
  private explain(b: Bout | null) {
    const { brief } = this;
    const { me } = this.boarding.combat.stage.arena;
    const sign = b ? `${b.by.id}-${b.who.id}` : '';
    if (b && this.briefed !== sign) {
      const finger = touch();
      const row = (line: string) => {
        const li = el('li');
        li.append(...keyline(line));
        return li;
      };
      const list = el('ol');
      list.append(
        row(finger ? 'Appuie et glisse : tirer' : '[Clic] tirer'),
        row(finger ? 'Le crochet : sur le costaud' : '[ClicD] le grappin, sur le costaud'),
        row('Pousse jusqu’à sa porte'),
      );
      brief.replaceChildren(el('h2', '', b.by === me ? 'À l’abordage' : `${b.by.name} t’aborde`), list);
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
    const why = end.why === 'porte' ? (won ? 'Tu as enfoncé sa porte' : `${foe} a enfoncé ta porte`)
      : end.why === 'tenu' ? (won ? 'Seul, tu as tenu ta porte' : `Seul, ${foe} a tenu sa porte`)
      : won ? 'Temps écoulé : tu as poussé plus loin' : `Temps écoulé : ${foe} a poussé plus loin`;
    const torn = end.pieces.map((id) => PIECES[id].name).join(', ');
    let next: string;
    if (!end.won) next = attacker ? `Il te repousse : −${pct(RIXE.repelled)} de vie, −${pct(RIXE.turned.purse)} de ferraille` : `Il s’en va. Ta vie remonte à ${pct(RIXE.turned.hull)}`;
    else if (!end.fate) next = won ? 'Choisis ta récompense' : `${foe} choisit : te dévorer, prendre une pièce, ou ton équipage`;
    else if (won) next = { devorer: `Tu dévores ${foe}`, arracher: torn ? `Tu prends : ${torn}` : 'Il n’avait rien à prendre', enroler: 'Son équipage passe chez toi' }[end.fate];
    else next = end.fate === 'devorer' ? `${foe} te dévore. ${this.boarding.combat.final() ? 'Tu es éliminé' : 'Tu reviens dans un instant'}` : `${end.fate === 'arracher' ? `Il te prend : ${torn || 'rien'}` : 'Ton équipage passe chez lui'}. Tu repars avec ${pct(RIXE.spared)} de vie, ${RIXE.shelter} s à l’abri`;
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

  /** Trois plaques : ce que je fais du vaincu. */
  private sentence(b: Bout) {
    const { boarding, fate } = this;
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
    const { by, who } = this.bout!;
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
