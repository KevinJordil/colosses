import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Assault } from '../boarding';
import type { Combat } from '../combat/combat';
import type { Kit } from '../arena';
import { keyline } from '../keys';
import { calm, touch } from '../settings';
import type { Part, Stage } from '../stage';
import { KINDS, type Hired } from '../units/kinds';
import type { Units } from '../units/units';
import { Beacon, fence, outside, spotIn, YARD } from './yard';
import './school.css';

declare module '../arena' {
  interface Setup {
    /** Le tuto : une cour fermée, et un adversaire qui fait ce qu'on lui dit. */
    school?: boolean;
  }
}

/** Ce que main prête en plus au tuto. */
interface Links {
  readonly seated: boolean;
  /** Fin du tuto : contre des robots, ou retour à l'accueil. */
  play: () => void;
  home: () => void;
  /** Ce qu'on vient d'apprendre n'a plus à être redit en partie. */
  learned: () => void;
}

/** Une étape : une seule chose à faire, et elle se termine quand on l'a faite. */
interface Step {
  id: 'conduire' | 'gratter' | 'cartes' | 'equipage' | 'cogner' | 'genoux' | 'aborder' | 'pont';
  title: string;
  /** Une ligne. `[X]` dessine une touche. */
  say: () => string;
  start?: () => void;
  update?: (dt: number) => void;
  done: () => boolean;
  /** De 0 à 1, quand ça se mesure. */
  part?: () => number;
  /** Où aller. */
  spot?: () => { x: number; z: number; r: number } | null;
}

const KEY = 'colosses.ecole';
const CLOU: Omit<Kit, 'base'> = { forms: ['A'], pieces: [['mitrailleuse', 1], ['flanc', 1], ['chaudiere', 1]], shapes: [] };

const el = <T extends keyof HTMLElementTagNameMap>(tag: T, name = '', text = '') => Object.assign(document.createElement(tag), { className: name, textContent: text });

/**
 * La Casse : de quoi commencer, en deux ou trois minutes. On apprend en faisant, sans pouvoir perdre.
 * Le reste s'apprend en partie, quand ça sert (guide.ts, combat/cue.ts).
 */
export class School implements Part {
  private root = el('section');
  private fence: THREE.Group | null = null;
  private beacon = new Beacon();
  private steps: Step[];
  private at = 0;
  private t = 0;
  private shown = '';
  private picks = 0;
  /** Vieux Clou vient au contact au lieu de se promener. */
  private spar = false;
  private base = 0;
  private lap = 0;
  private v = new THREE.Vector3();

  constructor(private stage: Stage, private combat: Combat, private units: Units, private assault: Assault, private links: Links) {
    this.root.id = 'school';
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    document.body.append(this.root);
    stage.scene.add(this.beacon.group);
    const { arena } = stage;
    arena.on('reborn', ({ who }) => this.on && this.back(who));
    this.steps = this.plan();
  }

  get on() {
    return !!this.stage.arena.setup?.school && !this.stage.choosing;
  }
  /** L'a-t-on déjà fini une fois ? */
  static get known() {
    try {
      return localStorage.getItem(KEY) === 'fini';
    } catch {
      return true;
    }
  }

  // ------------------------------------------------------------ Les autres, et moi

  private get me() {
    return this.stage.arena.me;
  }
  private get clou() {
    return this.stage.arena.fighter(1)!;
  }
  /** Qui est en trêve : tout le monde, sauf pendant les leçons de combat. */
  private war = new Set<number>();
  truce = (id: number) => this.on && (id === 0 ? !this.war.size : !this.war.has(id));

  /** Donne son corps et ses gens à un adversaire. */
  private dress(f: Fighter, kit: Omit<Kit, 'base'>, crew: Hired[]) {
    f.evolution.wear({ base: f.base, ...kit });
    f.evolution.offers = [];
    f.evolution.cost = 1e9;
    f.machine.rebuild(true);
    f.feeding.rebase(f.machine);
    f.hull = f.sturdy;
    f.weight = [30, 420, 6000][f.evolution.size - 1];
    f.purse = 300;
    for (const kind of crew) this.units.hire(f, kind);
    this.stage.changed(f);
  }
  private place(f: Fighter, x: number, z: number, look: { x: number; z: number }) {
    f.machine.land(x, z, Math.atan2(look.x - x, look.z - z));
    f.machine.destination = null;
  }
  private banish(f: Fighter) {
    this.war.delete(f.id);
    this.assault.session.drop(f);
    const { x, z } = outside(f.id - 1);
    this.place(f, x, z, YARD);
  }
  /** Un point de la cour loin de moi, du côté dégagé. */
  private across(far = 0.62) {
    const { x, z } = this.me.machine.position;
    const a = Math.atan2(YARD.x - x, YARD.z - z) / (Math.PI * 2);
    return spotIn(a, far);
  }
  /** Fait entrer un adversaire. */
  private enter(f: Fighter) {
    const { x, z } = this.across();
    this.place(f, x, z, this.me.machine.position);
    this.stage.dust(this.v.set(x, f.machine.position.y, z), 40, 3, 12);
    this.stage.shake(0.6, this.v);
    this.war.add(f.id);
    this.combat.of(f).safe = this.combat.of(this.me).safe = 0;
  }
  /** Détruit, on revient dans la cour. */
  private back(who: number) {
    const f = this.stage.arena.fighter(who)!;
    this.combat.of(f).safe = 0;
    if (f !== this.me) return this.banish(f);
    const home = spotIn(0, 0.6);
    this.place(f, home.x, home.z, YARD);
  }
  /** Il va et vient lentement dans la cour. */
  private stroll(f: Fighter, dt: number, chase: boolean) {
    if (!f.alive || this.combat.kneeling(f) || this.assault.session.of(f)) return;
    if ((this.lap -= dt) > 0) return;
    this.lap = chase ? 0.6 : 5;
    const p = this.me.machine.position;
    if (chase) return void (f.machine.destination = new THREE.Vector3(p.x, 0, p.z));
    const a = Math.atan2(f.machine.position.x - YARD.x, f.machine.position.z - YARD.z) / (Math.PI * 2) + 0.12;
    const { x, z } = spotIn(a, 0.55);
    f.machine.destination = new THREE.Vector3(x, 0, z);
  }
  /** Ceux qui sont à bord, et ceux qui arrivent. */
  private get people() {
    const { total, queued } = this.units.aboard(this.me);
    return total + queued;
  }
  /** Combien j'en ai recruté depuis le début de l'étape. */
  private get hired() {
    return this.people - this.base;
  }
  /** De quoi payer, sans jamais en manquer pendant la leçon. */
  private fund() {
    this.me.purse = Math.max(this.me.purse, ...KINDS.map((k) => this.units.price(this.me, k)));
    // Qui a déjà rempli son pont ne doit pas rester bloqué ici.
    const ship = this.units.aboard(this.me);
    if (this.hired < 2 && ship.free <= 0 && !ship.queued) this.me.evolution.quarters++;
  }
  /** Fait monter d'un niveau, quand rien n'attend. */
  private feed() {
    const { evolution } = this.me;
    if (evolution.cost > 1e6) evolution.cost = 1;
    if (!evolution.offers.length) evolution.gain(evolution.missing / evolution.stats.greed + 0.1);
  }

  // ------------------------------------------------------------ Les étapes

  private plan(): Step[] {
    const finger = touch();
    const key = (keys: string, tap: string) => (finger ? tap : keys);
    const me = () => this.me;
    const mark = { ...spotIn(0.12, 0.6), r: 12 };
    const guarded = (floor: number) => {
      const f = me();
      if (f.alive && f.hull < f.sturdy * floor) f.hull = f.sturdy * floor;
    };
    return [
      {
        id: 'conduire', title: 'Prends le volant',
        say: () => key('[KeyW][KeyA][KeyS][KeyD] pour rouler. Rejoins la lumière.', 'Touche le sable pour rouler. Rejoins la lumière.'),
        spot: () => mark,
        done: () => Math.hypot(me().machine.position.x - mark.x, me().machine.position.z - mark.z) < mark.r + me().machine.plan.handling.girth,
      },
      {
        id: 'gratter', title: 'Ramasse de la ferraille',
        say: () => 'Roule sur le sable noir. Plus tu en manges, plus tu grandis.',
        start: () => (this.base = me().evolution.earned),
        part: () => (me().evolution.earned - this.base) / 14,
        done: () => me().evolution.earned - this.base > 14,
      },
      {
        // Une pièce, une transformation, puis la taille d'au-dessus : les trois sortes de cartes.
        id: 'cartes', title: 'Prends trois cartes',
        say: () => key('[Tab] ouvre les cartes. [1] [2] [3] pour choisir.', 'Touche celle que tu veux.'),
        start: () => (this.picks = 0),
        update: () => me().evolution.size < 2 && this.feed(),
        part: () => this.picks / 3,
        done: () => me().evolution.size > 1 && !me().machine.busy,
      },
      {
        id: 'equipage', title: 'Recrute deux personnes',
        say: () => key('[KeyR] tireur, [KeyT] abordeur, [KeyY] pillard, [KeyU] mécano.', 'Touche les portraits que tu veux.'),
        start: () => {
          me().evolution.cost = 1e9;
          this.base = this.people;
        },
        update: () => this.fund(),
        part: () => this.hired / 2,
        done: () => this.hired > 1,
      },
      {
        id: 'cogner', title: 'Charge-le',
        say: () => key('Tiens [Clic], puis lâche : tu fonces. Reclique pile au contact !', 'Tiens Charge, puis lâche : tu fonces. Retouche pile au contact !'),
        start: () => {
          this.dress(this.clou, CLOU, ['abordeur', 'mecano']);
          this.enter(this.clou);
          this.spar = true;
        },
        spot: () => this.near(this.clou),
        // Vieux Clou encaisse sans tomber : ses plaques d'abord.
        update: () => {
          guarded(0.6);
          this.clou.hull = Math.max(this.clou.hull, this.clou.sturdy * 0.6);
          // Il répond de temps en temps, mollement : on apprend à parer.
          const { charge } = this.combat;
          if (this.t % 7 > 6.9 && this.t > 10 && !charge.heating(this.me) && !charge.rushing(this.me) && charge.target(this.clou)) charge.order(this.clou, 0.7);
        },
        part: () => 1 - this.combat.armour.plates(this.clou) / 3,
        done: () => this.combat.armour.open(this.clou) > 0,
      },
      {
        id: 'genoux', title: 'Mets-le à genoux',
        say: () => (this.links.seated
          ? key('[Clic] : mitrailleuse. Tiens [KeyF] : harpon.', 'Feu : mitrailleuse. Tiens Harpon pour tirer sur le câble.')
          : key('Tiens [KeyQ] et lâche : ta salve. [ClicD] : le poste de tir.', 'Tiens Salve et lâche. Ou touche Poste de tir.')),
        start: () => (this.spar = false),
        spot: () => (this.links.seated ? null : this.near(this.clou)),
        update: (dt) => {
          guarded(0.5);
          // Vieux Clou est vieux : il ne tient pas des heures.
          if (this.t > 8) this.soften(dt / 40);
        },
        part: () => (1 - this.clou.hull / this.clou.sturdy) / 0.7,
        done: () => this.combat.kneeling(this.clou),
      },
      {
        id: 'aborder', title: 'Aborde-le',
        say: () => key('[KeyG] lance tes grappins.', 'Touche Aborder.'),
        start: () => {
          this.won = false;
          // On n'y va pas tout seul.
          while (this.people < 2 && this.units.hire(me(), 'abordeur')) { /* le suivant */ }
        },
        spot: () => this.near(this.clou),
        update: () => {
          guarded(0.6);
          this.pin();
        },
        done: () => !!this.assault.session.of(me()),
      },
      {
        id: 'pont', title: 'Enfonce sa porte',
        say: () => key('[Clic] tire sur ses hommes. [ClicD] ton grappin, sur le costaud.', 'Appuie et glisse pour tirer. Le crochet : sur le costaud.'),
        update: () => {
          const { session } = this.assault;
          const b = session.of(me());
          if (b?.end?.won && b.by === me()) this.won = true;
          // Repoussé : il retombe à genoux, et les grappins sont prêts.
          if (!b && !this.won) this.go(this.at - 1);
        },
        done: () => this.won && !this.assault.session.of(me()),
      },
    ];
  }
  private won = false;

  private near(f: Fighter) {
    if (!f.alive || this.assault.session.of(f)) return null;
    const { x, z } = f.machine.position;
    return { x, z, r: f.machine.plan.handling.girth + 6 };
  }
  private soften(share: number) {
    const f = this.clou;
    if (this.combat.kneeling(f)) return;
    f.hull = Math.max(f.sturdy * 0.25, f.hull - f.sturdy * share);
    this.combat.knees.check(f, this.me.id);
  }
  /** Il reste à genoux tant qu'on n'a pas réussi. */
  private pin() {
    const f = this.clou;
    if (!f.alive || this.combat.kneeling(f) || this.assault.session.of(f)) return;
    this.combat.of(f).safe = this.combat.of(this.me).safe = 0;
    f.hull = f.sturdy * 0.26;
    this.combat.knees.check(f, this.me.id);
  }

  // ------------------------------------------------------------ Le déroulé

  begin() {
    this.fence?.removeFromParent();
    this.beacon.update(0, null, 1);
    this.root.hidden = true;
    this.root.classList.remove('last');
    const on = !!this.stage.arena.setup.school;
    document.body.classList.toggle('schooling', on);
    this.war.clear();
    this.spar = false;
    document.body.classList.remove('no-salvo', 'no-fists');
    if (!on) return;
    this.fence ??= fence();
    this.stage.scene.add(this.fence);
    const { evolution } = this.me;
    // Les cartes arrivent à leur étape, pas avant.
    evolution.cost = 1e9;
    // Un seul géant ici : le vider ne doit pas faire grandir d'office.
    evolution.outgrow = () => {};
    const choose = evolution.choose;
    evolution.choose = (i) => {
      const offer = choose.call(evolution, i);
      if (offer) this.picks++;
      return offer;
    };
    this.go(0);
  }

  private go(n: number) {
    this.at = n;
    this.t = 0;
    this.shown = '';
    this.steps[n]?.start?.();
    this.unveil();
    if (n >= this.steps.length) this.finish();
    else this.draw();
  }
  /** Chaque commande n'apparaît qu'à sa leçon. */
  private unveil() {
    const from = (id: Step['id']) => this.at < this.steps.findIndex((s) => s.id === id);
    const { classList } = document.body;
    classList.toggle('no-crew', from('equipage'));
    classList.toggle('no-fists', from('cogner'));
    classList.toggle('no-salvo', from('genoux'));
    classList.toggle('no-seat', from('genoux'));
  }
  private next() {
    if (this.on && this.at < this.steps.length) this.go(this.at + 1);
  }
  /** Passer une étape : on fait à sa place ce dont la suite a besoin. */
  private pass() {
    const { me, clou } = this;
    const { evolution } = me;
    const { id } = this.steps[this.at];
    if (this.assault.session.of(me)) return;
    if (id === 'cartes') {
      while (evolution.size < 2) {
        this.feed();
        evolution.choose(0);
      }
      me.machine.rebuild(true);
      me.feeding.rebase(me.machine);
      this.stage.changed(me);
    }
    if (id === 'equipage') while (this.hired < 2) this.units.hire(me, 'abordeur');
    if (id === 'genoux') this.soften(1);
    if (id === 'aborder' || id === 'pont') {
      this.banish(clou);
      return this.go(this.steps.length);
    }
    this.next();
  }

  update(dt: number) {
    if (!this.on) return;
    const { arena } = this.stage;
    const step = this.steps[this.at];
    // Le mur ne se traverse pas.
    for (const f of arena.fighters) {
      const m = f.machine;
      const [dx, dz] = [m.position.x - YARD.x, m.position.z - YARD.z];
      const d = Math.hypot(dx, dz);
      const most = YARD.r - m.plan.handling.girth * 0.7;
      if (d <= most || (f !== arena.me && !this.war.has(f.id))) continue;
      m.position.x = YARD.x + (dx / d) * most;
      m.position.z = YARD.z + (dz / d) * most;
      m.speed *= 1 - Math.min(1, dt * 4);
    }
    if (!step) return;
    this.t += dt;
    if (this.war.has(1) && this.clou.alive) this.stroll(this.clou, dt, this.spar && !this.combat.charge.target(this.clou));
    if (this.spar && this.combat.charge.target(this.clou)) this.clou.machine.destination = null;
    step.update?.(dt);
    if (this.steps[this.at] !== step) return;
    if (step.done()) {
      this.praise();
      return this.next();
    }
    this.beacon.update(dt, step.spot?.() ?? null, step.spot?.()?.r ?? 1);
    this.draw();
  }

  private praise() {
    if (!calm()) this.root.animate([{ filter: 'brightness(2.2)' }, { filter: 'none' }], { duration: 420, easing: 'ease-out' });
  }

  private draw() {
    const { root, steps, at } = this;
    const step = steps[at];
    const text = step.say();
    if (this.shown !== `${at}${text}`) {
      this.shown = `${at}${text}`;
      const count = el('div', 'count');
      count.setAttribute('aria-label', `Étape ${at + 1} sur ${steps.length}`);
      steps.forEach((_, i) => count.append(el('i', i < at ? 'done' : i === at ? 'now' : '')));
      const line = el('p');
      line.append(...keyline(text));
      const bar = el('div', 'bar');
      bar.append(el('i'));
      const way = el('div', 'way');
      way.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l7 18-7-4-7 4z"/></svg><span></span>';
      const foot = el('footer');
      const pass = el('button', 'quiet', 'Passer cette étape');
      pass.onclick = () => (pass.blur(), this.pass());
      foot.append(pass);
      const leave = el('button', 'quiet', 'Quitter');
      leave.onclick = () => this.links.home();
      foot.append(leave);
      root.replaceChildren(count, el('h2', '', step.title), line, bar, way, foot);
      root.hidden = false;
      root.classList.remove('last');
    }
    const bar = root.querySelector<HTMLElement>('.bar')!;
    bar.hidden = !step.part;
    if (step.part) (bar.firstElementChild as HTMLElement).style.width = `${Math.round(Math.min(1, Math.max(0, step.part())) * 100)}%`;
    const way = root.querySelector<HTMLElement>('.way')!;
    const to = step.spot?.() ?? null;
    way.hidden = !to;
    if (!to) return;
    const { position } = this.me.machine;
    this.stage.camera.getWorldDirection(this.v);
    const off = Math.atan2(to.x - position.x, to.z - position.z) - Math.atan2(this.v.x, this.v.z);
    way.querySelector<SVGElement>('svg')!.style.rotate = `${Math.round((-off * 180) / Math.PI)}deg`;
    way.querySelector('span')!.textContent = `${Math.max(0, Math.round(Math.hypot(to.x - position.x, to.z - position.z) - to.r))} m`;
  }

  /** Tout ce qui reste à savoir tient sur une plaque. */
  private finish() {
    try {
      localStorage.setItem(KEY, 'fini');
    } catch { /* tant pis */ }
    this.links.learned();
    this.beacon.update(0, null, 1);
    this.war.clear();
    const list = el('ul');
    for (const [head, rest] of [
      ['Le dernier debout gagne.', ' À la fin, une seule vie.'],
      ['Détruit avant ?', ' Tu reviens, en plus petit.'],
      ['Trop gros pour toi ?', ' File : les petits vont plus vite.'],
    ]) {
      const li = el('li');
      li.append(el('b', '', head), rest);
      list.append(li);
    }
    const foot = el('footer');
    const play = el('button', 'main', 'Jouer contre des robots');
    play.onclick = () => this.links.play();
    const home = el('button', '', 'Retour à l’accueil');
    home.onclick = () => this.links.home();
    foot.append(play, home);
    this.root.replaceChildren(el('h2', '', 'Tu sais jouer'), list, foot);
    this.root.classList.add('last');
    this.root.hidden = false;
    play.focus();
  }
}
