import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Assault } from '../boarding';
import type { Combat } from '../combat/combat';
import type { Kit } from '../arena';
import { cap, keyline } from '../keys';
import { PATHS } from '../paths';
import { calm, touch } from '../settings';
import type { Part, Stage } from '../stage';
import { KINDS, type Hired } from '../units/kinds';
import { JOBS } from '../units/trades';
import type { Units } from '../units/units';
import { Beacon, fence, outside, spotIn, YARD } from './yard';
import './school.css';

declare module '../arena' {
  interface Setup {
    /** Le tuto : une cour fermée, et deux adversaires qui font ce qu'on leur dit. */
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
  title: string;
  /** Deux phrases au plus. `[X]` dessine une touche. */
  say: () => string;
  start?: () => void;
  update?: (dt: number) => void;
  done: () => boolean;
  /** De 0 à 1, quand ça se mesure. */
  part?: () => number;
  /** Où aller. */
  spot?: () => { x: number; z: number; r: number } | null;
  /** Rien à faire que lire : un bouton pour continuer. */
  read?: boolean;
}

const KEY = 'colosses.ecole';
const CLOU: Omit<Kit, 'base'> = { forms: ['A'], pieces: [['mitrailleuse', 1], ['flanc', 1], ['chaudiere', 1]], shapes: [] };
const OGRE: Omit<Kit, 'base'> = { forms: ['B', 'A'], pieces: [['mitrailleuse', 1], ['flanc', 1], ['donjon', 1], ['affuts', 1], ['chaudiere', 1]], shapes: [['machoires', 2]] };

const el = <T extends keyof HTMLElementTagNameMap>(tag: T, name = '', text = '') => Object.assign(document.createElement(tag), { className: name, textContent: text });

/**
 * La Casse : tout le jeu en quelques minutes, dans l'ordre où l'on en a besoin. On apprend en faisant, sans pouvoir perdre
 * avant l'étape où l'on perd exprès.
 */
export class School implements Part {
  private root = el('section');
  private fence: THREE.Group | null = null;
  private beacon = new Beacon();
  private steps: Step[];
  private at = 0;
  private t = 0;
  private hold = 0;
  private shown = '';
  private picks = 0;
  private salvos = 0;
  private charge = 0;
  /** Mes coups portés, et ceux que ma garde a arrêtés. */
  private blows = 0;
  private parries = 0;
  /** Vieux Clou vient au contact au lieu de se promener. */
  private spar = false;
  private base = 0;
  private lap = 0;
  private lost = false;
  private v = new THREE.Vector3();

  constructor(private stage: Stage, private combat: Combat, private units: Units, private assault: Assault, private links: Links) {
    this.root.id = 'school';
    this.root.hidden = true;
    this.root.setAttribute('role', 'status');
    document.body.append(this.root);
    stage.scene.add(this.beacon.group);
    const { arena } = stage;
    arena.on('reborn', ({ who }) => this.on && this.back(who));
    arena.on('down', ({ who }) => { if (this.on && who === arena.me.id) this.lost = true; });
    arena.on('hurt', ({ by, cause }) => { if (this.on && by === arena.me.id && (cause === 'poing' || cause === 'lourd')) this.blows++; });
    arena.on('clash', ({ who, what }) => { if (this.on && who === arena.me.id && what === 'pare') this.parries++; });
    this.steps = this.plan();
    addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && this.on && this.steps[this.at]?.read && !document.querySelector('dialog[open]')) this.next();
    });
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
  private get ogre() {
    return this.stage.arena.fighter(2)!;
  }
  /** Qui est en trêve : tout le monde, sauf pendant les leçons de combat. */
  private war = new Set<number>();
  truce = (id: number) => this.on && (id === 0 ? !this.war.size : !this.war.has(id));

  /** Donne son corps et ses gens à un adversaire. */
  private dress(f: Fighter, kit: Omit<Kit, 'base'>, crew: Hired[], skill = 1) {
    f.evolution.wear({ base: f.base, ...kit });
    f.evolution.offers = [];
    f.evolution.cost = 1e9;
    f.machine.rebuild(true);
    f.feeding.rebase(f.machine);
    f.hull = f.sturdy;
    f.weight = [30, 420, 6000][f.evolution.size - 1];
    f.purse = 300;
    for (const kind of crew) this.units.hire(f, kind, skill);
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
  private crew(kind: Hired) {
    return this.units.aboard(this.me)[kind];
  }
  /** De quoi payer, sans jamais en manquer pendant la leçon. */
  private fund(kinds: Hired[]) {
    const need = kinds.reduce((sum, k) => sum + (this.crew(k) ? 0 : this.units.price(this.me, k)), 0);
    this.me.purse = Math.max(this.me.purse, need);
    // Qui a déjà rempli son pont ne doit pas rester bloqué ici.
    const ship = this.units.aboard(this.me);
    if (need && ship.free <= 0 && !ship.queued) this.me.evolution.quarters++;
  }
  private get best() {
    return Math.max(...Object.values(this.me.evolution.tally));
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
    const recruit = (kind: Hired, title: string, more: string, extra: Partial<Step> = {}): Step => ({
      title,
      say: () => `${JOBS[kind].tell} ${key(`[${{ tireur: 'KeyR', abordeur: 'KeyT', pillard: 'KeyY', mecano: 'KeyU' }[kind]}] en recrute un`, 'Touche son portrait pour en recruter un')}${more}`,
      start: () => (this.fund([kind]), (this.hold = 0)),
      update: (dt) => {
        this.fund([kind]);
        if (this.crew(kind)) this.hold += dt;
      },
      part: () => (this.crew(kind) ? 0.4 + this.hold / 10 : 0),
      done: () => this.hold > 6,
      ...extra,
    });
    const marks = [spotIn(0.12, 0.6), spotIn(0.4, 0.75), spotIn(0.62, 0.7), spotIn(0.88, 0.75)];
    const leg = () => ({ ...marks[Math.floor(this.base) % marks.length], r: 12 });
    const reach = (p: { x: number; z: number; r: number }) => Math.hypot(me().machine.position.x - p.x, me().machine.position.z - p.z) < p.r + me().machine.plan.handling.girth;
    const guarded = (floor: number) => () => {
      const f = me();
      if (f.alive && f.hull < f.sturdy * floor) f.hull = f.sturdy * floor;
    };
    // Vieux Clou apprend : il encaisse sans tomber.
    const tough = () => {
      guarded(0.6)();
      this.clou.hull = Math.max(this.clou.hull, this.clou.sturdy * 0.6);
    };
    return [
      {
        title: 'Prends le volant',
        say: () => key('Conduis avec [KeyW][KeyA][KeyS][KeyD]. La souris tourne la caméra. Rejoins la colonne de lumière.', 'Touche le sable : ta machine y va. Rejoins la colonne de lumière.'),
        start: () => (this.base = 0),
        spot: leg,
        done: () => reach(leg()),
      },
      {
        title: 'Gratte le sable noir',
        say: () => 'Le sable noir et brillant est plein de ferraille. Roule dessus : ta machine gratte toute seule. Ton poids, c’est ton score.',
        start: () => (this.base = me().evolution.earned),
        part: () => (me().evolution.earned - this.base) / 14,
        done: () => me().evolution.earned - this.base > 14,
      },
      {
        title: 'Vide un géant',
        say: () => `${key('Vise le géant et fais [ClicD].', 'Touche le nom du géant.')} Tes treuils le démontent morceau par morceau. Son cœur vaut une carte.`,
        spot: () => {
          const g = this.stage.landmarks.list[0];
          return g && !g.taken ? { x: g.at.x, z: g.at.z, r: g.reach + 5 } : null;
        },
        done: () => !!this.stage.landmarks.list[0]?.taken,
      },
      {
        title: 'Choisis une carte',
        say: () => `Chaque carte ajoute une vraie pièce, et suit une voie : ${Object.values(PATHS).map((p) => p.name).join(', ')}. ${key('[Tab] ouvre tes cartes, [1] [2] [3] en prend une.', 'Touche celle que tu veux.')}`,
        start: () => (this.picks = 0),
        update: () => this.feed(),
        done: () => this.picks > 0,
      },
      {
        title: 'Tiens une voie',
        say: () => 'Deux pièces de la même voie ouvrent un palier : un vrai pouvoir en plus. La carte conseillée te dit pourquoi elle l’est.',
        start: () => (this.picks = 0),
        update: () => this.best < 2 && this.feed(),
        part: () => this.best / 2,
        done: () => this.best >= 2 || this.picks > 3,
      },
      {
        title: 'Fais monter la pression',
        say: () => 'Roule loin sans t’arrêter ni te battre : l’aiguille monte, et tu vas bien plus vite. Suis la lumière.',
        start: () => (this.base = 1),
        update: () => {
          if (reach(leg())) this.base++;
        },
        spot: leg,
        part: () => me().machine.steam / 0.7,
        done: () => me().machine.steam > 0.7,
      },
      {
        title: 'Grandis',
        say: () => 'À certains niveaux, toute la machine change. Deux formes : regarde bien, tu gardes ton choix jusqu’à ta mort.',
        update: () => me().evolution.size < 2 && this.feed(),
        done: () => me().evolution.size > 1 && !me().machine.busy,
      },
      {
        ...recruit('mecano', 'Recrute un mécano', '. Il commence tout de suite : regarde la flamme bleue.'),
        start: () => {
          me().evolution.cost = 1e9;
          me().hull = Math.min(me().hull, me().sturdy * 0.55);
          this.fund(['mecano']);
          this.hold = 0;
        },
        update: (dt: number) => {
          this.fund(['mecano']);
          // Sans lui, la coque ne remonte pas : c'est bien lui qu'on voit travailler.
          if (!this.crew('mecano')) me().hull = Math.min(me().hull, me().sturdy * 0.55);
          else this.hold += dt;
        },
      },
      recruit('tireur', 'Recrute un tireur', '.'),
      recruit('abordeur', 'Recrute un abordeur', '. Il attend l’abordage.'),
      recruit('pillard', 'Recrute un pillard', '. Lui aussi attend l’abordage.'),
      {
        title: 'Lâche une salve',
        say: () => `Voilà Vieux Clou. Tes tourelles tirent toutes seules ; la salve, c’est toi. ${key('Tiens [KeyQ]', 'Tiens Salve')}, vise-le, et lâche quand le cercle est petit.`,
        start: () => {
          this.dress(this.clou, CLOU, ['tireur', 'tireur', 'mecano']);
          this.enter(this.clou);
          this.salvos = 0;
        },
        spot: () => this.near(this.clou),
        update: guarded(0.5),
        done: () => this.salvos > 0 || this.combat.kneeling(this.clou),
      },
      {
        title: 'Cogne de près',
        say: () => key('Colle-toi à lui. Un petit [Clic] : un coup rapide. Donnes-en deux.', 'Colle-toi à lui. Touche Cogner : un coup rapide. Donnes-en deux.'),
        start: () => {
          this.blows = 0;
          this.spar = true;
          this.enter(this.clou);
        },
        spot: () => this.near(this.clou),
        update: tough,
        part: () => this.blows / 2,
        done: () => this.blows > 1,
      },
      {
        title: 'Casse son blindage',
        say: () => key('Il a trois plaques, sous sa vie. Tiens [Clic] jusqu’à ce que le bras fume, puis lâche : le coup lourd en arrache deux fois plus.', 'Il a trois plaques, sous sa vie. Tiens Cogner jusqu’à ce que le bras fume, puis lâche : le coup lourd en arrache deux fois plus.'),
        start: () => (this.spar = true),
        spot: () => this.near(this.clou),
        update: tough,
        part: () => 1 - this.combat.armour.plates(this.clou) / 3,
        done: () => this.combat.armour.open(this.clou) > 0,
      },
      {
        title: 'Protège-toi',
        say: () => key('Sans plaques, tout fait bien plus mal. À son tour : tiens [ClicD] quand il cogne, tu arrêtes ses coups rapides. Un coup lourd, lui, casse ta garde.', 'Sans plaques, tout fait bien plus mal. À son tour : tiens Garde quand il cogne, tu arrêtes ses coups rapides. Un coup lourd, lui, casse ta garde.'),
        start: () => {
          this.parries = 0;
          this.hold = 0;
          this.spar = true;
        },
        spot: () => this.near(this.clou),
        update: (dt) => {
          tough();
          if ((this.hold += dt) < 2 || !this.combat.fists.target(this.clou)) return;
          this.hold = 0;
          this.combat.fists.order(this.clou, 'vite');
        },
        done: () => this.parries > 0,
      },
      {
        title: 'Monte au poste de tir',
        say: () => (this.links.seated
          ? key('[Clic gauche] ta mitrailleuse. Tiens [Clic droit] : le harpon lui arrache une pièce. Mets-le à genoux !', 'Feu : ta mitrailleuse. Tiens Harpon pour lui arracher une pièce. Mets-le à genoux !')
          : key('[KeyF] te met derrière la mitrailleuse. Ta machine continue ce qu’elle faisait.', 'Touche Poste de tir. Ta machine continue ce qu’elle faisait.')),
        start: () => {
          this.hold = 0;
          this.spar = false;
        },
        spot: () => (this.links.seated ? null : this.near(this.clou)),
        update: (dt) => {
          guarded(0.5)();
          if (this.links.seated) this.hold += dt;
          // Vieux Clou est vieux : il ne tient pas des heures.
          if (this.hold > 4) this.soften(dt / 40);
        },
        part: () => (1 - this.clou.hull / this.clou.sturdy) / 0.7,
        done: () => this.combat.kneeling(this.clou),
      },
      {
        title: 'Aborde-le',
        say: () => `À genoux, il ne peut plus fuir. ${key('[KeyG]', 'Touche Aborder :')} lance tes grappins : ta machine se colle à lui, et tu passes sur son pont avec tes gens.`,
        spot: () => this.near(this.clou),
        update: () => {
          guarded(0.6)();
          this.pin();
        },
        done: () => !!this.assault.session.of(this.me),
      },
      {
        title: 'Prends son pont',
        say: () => 'Suis le repère : traverse la passerelle, va à sa vanne, ouvre-la. Son moral tombe à zéro, tu gagnes. S’il te repousse, on recommence.',
        update: () => {
          const { session } = this.assault;
          // Repoussé : il retombe à genoux, et les grappins sont prêts.
          if (!session.of(this.me) && this.clou.alive && !this.won) {
            guarded(0.7)();
            this.pin();
            this.go(this.at - 1);
          }
          const b = session.of(this.me);
          if (b?.end?.won && b.by === this.me) this.won = true;
        },
        start: () => (this.won = false),
        done: () => this.won && !this.assault.session.of(this.me),
      },
      {
        title: 'Son sort',
        say: () => 'Dévorer fait grossir. Arracher donne un trophée. Enrôler te remet d’aplomb. Le choix que tu viens de faire vaut moins la prochaine fois, les deux autres plus.',
        start: () => this.war.clear(),
        read: true,
        done: () => false,
      },
      {
        title: 'Maintenant, perds',
        say: () => 'La Mâchoire est bien trop grosse pour toi. En vraie partie, on fuit. Ici, reste : il faut l’avoir vécu une fois.',
        start: () => {
          this.lost = this.held = false;
          if (this.clou.alive) this.banish(this.clou);
          this.dress(this.ogre, OGRE, ['abordeur', 'abordeur', 'abordeur', 'abordeur', 'tireur', 'tireur', 'tireur', 'mecano'], 1.6);
          this.enter(this.ogre);
          this.assault.session.lesson = 'devorer';
          this.lap = 0;
        },
        update: (dt) => {
          this.stroll(this.ogre, dt, true);
          const { session } = this.assault;
          if (!session.of(this.me) && this.combat.kneeling(me()) && !session.casts.has(this.ogre.id)) session.order(this.ogre, me());
          const b = session.of(me());
          if (b?.end && b.who === me() && !b.end.won) this.held = true;
          // On ne la fait pas attendre toute la journée.
          if (!b && me().alive && !this.held && this.t > 30 && !this.combat.kneeling(me())) me().hull = Math.max(me().sturdy * 0.25, me().hull - me().sturdy * dt * 0.05), this.combat.knees.check(me(), this.ogre.id);
        },
        done: () => this.lost || (this.held && !this.assault.session.of(this.me)),
      },
      {
        title: 'Ce que tu perds, ce que tu gardes',
        say: () => `${this.held && !this.lost ? 'Repoussée ! Peu de gens y arrivent. D’habitude, tu serais détruit : ' : ''}${this.held && !this.lost ? 'tu' : 'Tu'} reviens une taille en dessous, avec une partie de ton poids et de tes pièces. Au début, tu regrandis bien plus vite. Et mettre ton vainqueur à genoux te rend le poids perdu.`,
        start: () => {
          this.war.clear();
          if (this.ogre.alive) this.banish(this.ogre);
        },
        done: () => me().alive && !me().machine.busy && this.t > 9,
      },
    ];
  }
  private won = false;
  /** J'ai repoussé La Mâchoire. */
  private held = false;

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
    this.assault.session.lesson = null;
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
    const from = (title: string) => this.at < this.steps.findIndex((s) => s.title === title);
    const { classList } = document.body;
    classList.toggle('no-crew', from('Recrute un mécano'));
    classList.toggle('no-salvo', from('Lâche une salve'));
    classList.toggle('no-fists', from('Cogne de près'));
    classList.toggle('no-seat', from('Monte au poste de tir'));
  }
  private next() {
    if (this.on && this.at < this.steps.length) this.go(this.at + 1);
  }
  /** Passer une étape : on fait à sa place ce dont la suite a besoin. */
  private pass() {
    const { me, clou } = this;
    const { evolution } = me;
    const { title } = this.steps[this.at];
    if (this.assault.session.of(me)) return;
    if (title === 'Grandis') while (evolution.size < 2) {
      this.feed();
      evolution.choose(0);
    }
    if (title === 'Grandis') {
      me.machine.rebuild(true);
      me.feeding.rebase(me.machine);
      this.stage.changed(me);
    }
    for (const kind of KINDS) if (title === `Recrute un ${kind === 'mecano' ? 'mécano' : kind}` && !this.crew(kind)) this.units.hire(me, kind);
    if (title === 'Monte au poste de tir') this.soften(1);
    if (title === 'Aborde-le' || title === 'Prends son pont') {
      this.banish(clou);
      return this.go(this.steps.findIndex((s) => s.title === 'Son sort'));
    }
    if (title === 'Maintenant, perds' || title === 'Ce que tu perds, ce que tu gardes') {
      this.banish(this.ogre);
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
    const { charge } = this.combat.salvo.of(arena.me);
    if (this.charge >= 0.9 && charge < 0.3) this.salvos++;
    this.charge = charge;
    if (this.war.has(1) && this.clou.alive) this.stroll(this.clou, dt, this.spar && !this.combat.fists.target(this.clou));
    if (this.spar && this.combat.fists.target(this.clou)) this.clou.machine.destination = null;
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
      if (step.read) {
        const go = el('button', 'main', 'Continuer');
        if (!touch()) go.prepend(cap('Entrée'));
        go.onclick = () => this.next();
        foot.append(go);
      } else {
        const pass = el('button', 'quiet', 'Passer cette étape');
        pass.onclick = () => (pass.blur(), this.pass());
        foot.append(pass);
      }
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
      ['Le plus lourd à la fin gagne.', ' Détruit, tu perds du poids, jamais la partie.'],
      ['La tempête se referme.', ' À la fin, tout le monde se retrouve au centre.'],
      ['Tout le monde voit celui qui mène.', ' L’abattre rapporte une prime.'],
      ['Les petites machines vont plus vite que les grosses.', ' Trop gros pour toi ? File.'],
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
