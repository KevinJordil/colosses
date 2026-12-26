import type { Fighter } from './arena';
import type { Hud } from './hud';
import { mine } from './mine';
import { PATHS, PATH_IDS, tierOf, type PathId, type Tally } from './paths';
import { cap } from './keys';
import { touch } from './settings';
import { emblem, nextTier, rivets } from './voies';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const el = (tag: string, className = '', text = '') => {
  const e = document.createElement(tag);
  if (className) e.className = className;
  e.textContent = text;
  return e;
};

/** Ce qu'on a déjà vécu : parties commencées, cartes prises. */
const KEY = 'colosses.choix';
/** Les premières fois, les cartes s'ouvrent toutes seules ; et pendant quelques parties, on rappelle ce qu'est une voie. */
const HELPED = 4;
const NOVICE = 3;
/** Secondes entre la plaque et les cartes, quand elles s'ouvrent seules. */
const HERALD = 1.4;
/** Tab tenu plus longtemps que ça, en ms : on regarde sa machine tant qu'on tient. */
const HOLD = 280;
/** Part de la coque perdue en peu de temps qui replie tout. */
const BLOW = 0.06;
const MEMORY = 3;
/** Répit après avoir rouvert soi-même, en plein combat. */
const GRACE = 5;
/** Vitesse du temps pendant qu'on lit, seul contre des robots. */
const SLOW = 0.25;

interface Links {
  readonly me: Fighter;
  /** D'autres joueurs vivent la même partie : le temps ne ralentit jamais. */
  readonly online: boolean;
  /** Accueil, carte du monde, fin de partie : rien à choisir ici. */
  readonly away: boolean;
  readonly seated: boolean;
  /** On me tire dessus, ou je tire sur quelqu'un de près. */
  readonly fought: boolean;
  /** Un câble tient ma machine. */
  readonly hooked: boolean;
  cue(id: 'ouvre' | 'range' | 'palier'): void;
}

/**
 * Le moment de choisir. Une carte ne saute jamais au visage : une plaque s'allume en bas, et on l'ouvre quand on veut.
 * Pendant qu'on lit, la machine garde son cap ; un coup sérieux range tout, et rien n'est perdu.
 * Le même bouton, quand il n'y a rien à choisir, montre ce que ma machine est devenue.
 */
export class Choice {
  /** Cartes sur la table. */
  open = false;
  private panel = false;
  /** Tab est tenu : le panneau se fermera avec le doigt. */
  private peek = false;
  /** Partie neuve, pas encore comptée : l'écran d'accueil en prépare qu'on ne joue pas. */
  private fresh = true;
  private hold = 0;
  private slow = 1;
  private hits = 0;
  private grace = 0;
  private calm = 0;
  private ready = 0;
  private why = '';
  private whyLeft = 0;
  private offers: unknown = null;
  private past: { games: number; taken: number } = { games: 0, taken: 0 };
  private seen: Tally | null = null;
  private level = 1;
  private rising: { path: PathId; rank: number; t: number }[] = [];
  private stamped = 0;
  private said = '';
  private plate = el('button') as HTMLButtonElement;
  private box = el('section');
  private stamp = el('div');
  private badge = el('button') as HTMLButtonElement;

  constructor(private hud: Hud, private links: Links) {
    try {
      Object.assign(this.past, JSON.parse(localStorage.getItem(KEY) ?? '{}'));
    } catch { /* comme la première fois */ }
    this.plate.id = 'ready';
    this.plate.hidden = true;
    this.plate.addEventListener('click', () => this.show(true));
    $('#offers').before(this.plate);
    this.box.id = 'mine';
    this.box.hidden = true;
    this.box.setAttribute('aria-label', 'Ma machine');
    document.body.append(this.box);
    this.stamp.id = 'tier';
    this.stamp.hidden = true;
    this.stamp.setAttribute('role', 'status');
    document.body.append(this.stamp);
    this.badge.id = 'voie';
    this.badge.hidden = true;
    this.badge.title = 'Ma machine (Tab)';
    this.badge.addEventListener('click', () => (this.badge.blur(), this.look(!this.panel)));
    $('#level').after(this.badge);
    addEventListener('keydown', (e) => this.key(e));
    addEventListener('keyup', (e) => {
      if (e.code !== 'Tab') return;
      clearTimeout(this.hold);
      if (this.peek) this.look(false);
      else if (this.hold) this.tap();
      this.hold = 0;
      this.peek = false;
    });
    addEventListener('blur', () => {
      clearTimeout(this.hold);
      this.hold = 0;
      if (this.peek) this.look(false);
      this.peek = false;
    });
  }

  private key(e: KeyboardEvent) {
    if (this.links.away || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape' && this.busy) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.fold();
      return;
    }
    if (e.code !== 'Tab') return;
    // Sinon le navigateur promène son cadre de bouton en bouton.
    e.preventDefault();
    if (e.repeat || this.hold) return;
    this.hold = window.setTimeout(() => {
      if (this.panel) return;
      this.peek = true;
      this.look(true);
    }, HOLD);
  }
  private tap() {
    if (this.busy) this.fold();
    else if (this.waiting) this.show(true);
    else this.look(true);
  }

  /** Quelque chose est ouvert : Échap le referme d'abord. */
  get busy() {
    return this.open || this.panel;
  }
  /** Les chiffres prennent une carte : table ouverte, ou machine détruite dont on sauve une pièce. */
  get takes() {
    return this.open || !this.links.me.alive;
  }
  /** Combien de choix attendent. */
  private get waiting() {
    const { me } = this.links;
    return me.alive ? me.evolution.waiting : 0;
  }
  /** Vitesse du temps. Jamais en ligne, jamais en combat. */
  get pace() {
    return this.links.online ? 1 : this.slow;
  }
  /** Encore débutant : on rappelle ce qu'est une voie. */
  private get novice() {
    return this.past.games <= NOVICE;
  }

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.past));
    } catch { /* tant pis */ }
  }
  /** « Revoir les conseils ». */
  forget() {
    this.past = { games: 1, taken: 0 };
    this.save();
  }

  begin() {
    this.fold();
    this.fresh = true;
    this.slow = 1;
    this.hits = this.grace = this.calm = this.ready = this.whyLeft = this.stamped = 0;
    this.seen = null;
    this.rising = [];
    this.stamp.hidden = true;
  }

  /** Une carte vient d'être prise. */
  took() {
    this.past.taken++;
    this.save();
    this.whyLeft = 0;
    this.fold();
  }

  /** Range tout. Les cartes attendent sur la plaque. */
  fold(why = '') {
    if (this.open || this.panel) this.links.cue('range');
    if (this.open && why) [this.why, this.whyLeft] = [why, 4];
    this.look(false);
    this.show(false);
  }

  private show(open: boolean, mine = true) {
    if (open && (this.links.away || !this.waiting || this.links.me.machine.busy)) return;
    if (open === this.open) return;
    if (open) {
      this.look(false);
      this.links.cue('ouvre');
      this.grace = mine ? GRACE : 0;
      this.hits = 0;
    }
    this.open = open;
    this.offers = open ? this.links.me.evolution.offers : null;
    this.hud.deal(open ? this.links.me : null, this.line);
  }
  /** La petite phrase à côté du titre. */
  private get line() {
    if (this.novice) return 'Chaque couleur est une voie. Deux pièces de la même voie ouvrent un palier.';
    if (this.links.fought || this.links.hooked) return 'En plein combat : un gros coup range les cartes.';
    if (this.links.online) return 'La partie continue : ta machine garde son cap.';
    return 'Le temps ralentit : lis tranquillement.';
  }

  /** Le tableau de ma machine est grand ouvert : la souris sert à le lire. */
  get reading() {
    return this.panel;
  }

  private look(open: boolean) {
    if (open && this.links.away) return;
    if (open === this.panel) return;
    if (open) {
      this.show(false);
      this.links.cue('ouvre');
      this.grace = GRACE;
      this.hits = 0;
      this.box.replaceChildren(mine(this.links.me));
      if (touch()) {
        const close = el('button', 'close', 'Fermer');
        close.addEventListener('click', () => this.look(false));
        this.box.append(close);
      }
    }
    this.panel = open;
    this.box.hidden = !open;
    document.body.classList.toggle('mining', open);
  }

  /** Le même panneau, dans la pause. */
  list(place: HTMLElement) {
    place.replaceChildren(mine(this.links.me));
  }

  /** Un coup vient de tomber sur moi ; `part` : ce qu'il enlève de ma coque. */
  hurt(part: number) {
    this.hits += part;
    if (this.hits >= BLOW && this.grace <= 0) this.fold('Rangées : tu prends des coups');
  }

  /** À chaque pas. `dt` est le temps du jeu ; les minuteries d'ici suivent la montre. */
  update(dt: number) {
    const { links } = this;
    const { me } = links;
    const real = dt / this.pace;
    if (this.fresh && !links.away) {
      this.fresh = false;
      this.past.games++;
      this.save();
    }
    const danger = links.fought || links.hooked;
    this.grace -= real;
    this.hits = Math.max(0, this.hits - (BLOW / MEMORY) * real);
    this.calm = danger || this.hits > 0 ? 0 : this.calm + real;
    if ((links.away || !me.alive) && this.busy) this.fold();
    if (links.hooked && this.grace <= 0 && this.busy) this.fold('Rangées : on t’arrache une pièce');

    const { waiting } = this;
    if (this.open && (!waiting || me.evolution.offers !== this.offers)) {
      // Une pièce volée a changé le tirage : on redonne, sans fermer.
      if (!waiting) this.show(false);
      else {
        this.offers = me.evolution.offers;
        this.hud.deal(me, this.line);
      }
    }
    this.ready = waiting && !this.open ? this.ready + real : 0;
    const quiet = !!$('#stamp').hidden && !!this.stamp.hidden;
    if (!this.busy && this.ready > HERALD && this.past.taken < HELPED && this.calm > 2 && !links.seated && quiet) this.show(true, false);

    // La phrase dit toujours ce qui se passe vraiment.
    const aside = this.open && document.querySelector('#offers .aside');
    if (aside && aside.textContent !== this.line) aside.textContent = this.line;

    const goal = this.busy && !links.online && !danger && this.calm > 1 ? SLOW : 1;
    this.slow += (goal - this.slow) * Math.min(1, real * 7);
    if (Math.abs(goal - this.slow) < 0.01) this.slow = goal;

    this.announce(real, waiting);
    this.climb(real, quiet);
  }

  /** La plaque du bas, et le rappel sous le niveau. */
  private announce(dt: number, waiting: number) {
    this.whyLeft -= dt;
    const { me } = this.links;
    const { evolution: e } = me;
    const [main] = e.leaning;
    const n = e.tally[main];
    const [first] = e.offers;
    const why = this.whyLeft > 0 ? this.why : '';
    const state = `${this.busy}${waiting}${first?.kind}${e.gift}${why}${main}${n}${me.alive}${touch()}`;
    if (state === this.said) return;
    this.said = state;
    this.plate.hidden = !waiting || this.busy;
    if (!this.plate.hidden) {
      const what = first.kind === 'form' ? 'Ta machine peut grandir' : e.offers.some((o) => o.kind === 'shape') ? 'Transformation prête' : e.gift ? 'Cœur de géant : une pièce t’attend' : 'Amélioration prête';
      const text = el('span');
      text.append(el('b', '', what));
      const more = waiting > 1 ? `${waiting} choix t’attendent` : '';
      if (why || more) text.append(el('small', '', why || more));
      this.plate.replaceChildren(text, touch() ? el('em', '', 'Choisir') : cap('Tab'));
    }
    this.badge.hidden = !n;
    if (n) {
      const next = nextTier(main, n);
      this.badge.style.setProperty('--voie', PATHS[main].color);
      this.badge.replaceChildren(emblem(main), el('b', '', PATHS[main].name), rivets(n), el('span', '', next ? `${next.name} dans ${next.left}` : 'au complet'));
    }
  }

  /** Un palier qui s'ouvre est un moment : sa plaque passe après celle de la pièce. */
  private climb(dt: number, quiet: boolean) {
    const { evolution: e, alive } = this.links.me;
    const now = e.tally;
    const { seen } = this;
    if (!seen || !alive || e.level < this.level) this.rising = [];
    else for (const id of PATH_IDS) {
      if (now[id] === seen[id]) continue;
      const [was, is] = [tierOf(seen[id]), tierOf(now[id])];
      if (is > was) this.rising.push({ path: id, rank: is, t: 0 });
      else if (is < was) this.hud.note(`Palier perdu : ${PATHS[id].tiers[was - 1].name}. Il te manque une pièce ${PATHS[id].name}.`, 4, '#ff6a4a');
    }
    this.seen = now;
    this.level = e.level;
    if (this.stamped > 0 && (this.stamped -= dt) <= 0) this.stamp.hidden = true;
    const [first] = this.rising;
    if (!first) return;
    // On ne couvre pas ce que le joueur est en train de lire.
    if (this.busy) return;
    first.t += dt;
    // La grue met deux secondes à poser la pièce, et sa plaque tombe avec elle.
    if (this.stamped > 0 || first.t < 2.4 || (!quiet && first.t < 8)) return;
    this.rising.shift();
    const { name, color, tiers } = PATHS[first.path];
    const tier = tiers[first.rank - 1];
    this.stamp.style.setProperty('--voie', color);
    const head = el('small');
    head.append(emblem(first.path), `${name}, palier ${first.rank}`);
    this.stamp.replaceChildren(head, el('b', '', tier.name), el('span', '', tier.what));
    this.stamp.hidden = false;
    this.stamped = 3.8;
    this.links.cue('palier');
  }
}
