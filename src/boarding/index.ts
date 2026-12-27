import * as THREE from 'three';
import { Salle } from '../abordage/salle';
import { ahead, flush } from '../ahead';
import type { Bank } from '../audio/bank';
import type { ShotId } from '../audio/mix';
import type { Combat } from '../combat/combat';
import { touch } from '../settings';
import type { Part } from '../stage';
import type { Units } from '../units/units';
import { Panel } from './panel';
import { Boarding, type Bout, type Cry } from './session';
import { Ties } from './ties';
import { CAST, RIXE } from './tuning';

/** Le bruit de chaque moment, vu de dehors : les recettes du jeu, jamais de nouveau son. */
const NOISE: Record<Cry, ShotId[]> = { jet: ['grappin'], mord: ['croc', 'impact'], lache: ['cable_casse'], treuil: ['treuil', 'grince', 'chaine'], gagne: ['corne'], perd: ['alarme'] };
/** Secondes que met l'image à passer au noir, puis à revenir : on quitte le volant pour la sulfateuse. */
const DUSK = 0.3;

/** L'abordage, vu de main : un module de jeu, et une salle qu'on dessine à la place du désert. */
export class Assault implements Part {
  readonly session: Boarding;
  readonly ties: Ties;
  /** Prête un peu après l'ouverture de la page : la tailler prendrait trop de temps d'un coup. */
  salle: Salle | null = null;
  private panel: Panel;
  private glass = Object.assign(document.createElement('div'), { id: 'ecran' });
  private dusk = Object.assign(document.createElement('div'), { id: 'dusk' });
  /** Branchés par main : le son du jeu, et ce que l'acier renvoie. */
  sound: (id: ShotId, options?: { at?: THREE.Vector3; gain?: number; rate?: number }) => void = () => {};
  speaker: () => { ctx: BaseAudioContext; bank: Bank } | null = () => null;
  /** Combien de corps peuvent rester par terre, selon ce que le PC supporte. */
  fallen: () => number = () => 40;
  /** Le regard est-il à moi en ce moment ? Pose `boarding` sur le corps de la page. */
  on = false;
  private bout: Bout | null = null;
  private late = 0;

  constructor(private combat: Combat, units: Units, private renderer: THREE.WebGLRenderer) {
    this.session = new Boarding(combat, units);
    this.ties = new Ties(this.session);
    this.panel = new Panel(this.session);
    this.dusk.hidden = true;
    document.body.append(this.glass, this.dusk);
    combat.stage.scene.add(this.ties.group);
    this.session.cry = (what, at) => {
      for (const id of NOISE[what]) this.sound(id, { at: at.clone() });
    };
    this.session.aim = () => this.salle?.tire() ?? null;
    this.session.heard = (e) => this.on && this.salle?.entend(e);
    this.panel.onFate = (what, pieces) => {
      const b = this.mine;
      if (b) this.session.choose(b, what, pieces);
    };
    units.order = () => this.order();
    units.hunted = () => this.session.hunting(combat.stage.arena.me);
    units.rewinding = () => this.session.resting(combat.stage.arena.me);
    // La mitrailleuse du siège coupe aussi les câbles qui me tiennent.
    combat.gunner.prey.push((ray, reach) => {
      const hit = this.session.shoot(ray, reach);
      return hit && { d: hit.d, at: ray.at(hit.d, ray.origin.clone()), label: 'Câble de grappin', hit: (damage) => combat.stage.arena.tell('cisaille', { by: hit.by, who: combat.stage.arena.me.id, n: hit.n, worn: damage * CAST.shot }) };
    });
    this.listen();
  }

  /** Taille la salle d'avance, par petits morceaux (ahead.ts). `reflets` : ce que l'acier renvoie ; `ready` : une fois tout prêt, pour préparer les matières. */
  build(reflets: THREE.Texture | null, ready: (salle: Salle) => void) {
    const [salle] = ahead(() => new Salle({
      renderer: this.renderer, ecran: this.glass,
      get auto() { return false; },
      son: () => this.speaker(),
      corps: () => this.fallen(),
      grappin: () => this.hook(),
      lance: () => {},
    }), (made) => ready(made));
    this.salle = salle;
    void salle.prepare(reflets);
    this.resize();
  }
  resize() {
    const { width, height } = this.renderer.domElement.getBoundingClientRect();
    if (width && height) this.salle?.taille(width, height);
  }

  begin() {
    this.session.begin();
    this.ties.begin();
    if (this.on) this.leave();
  }

  /** La partie est finie : on quitte la sulfateuse, la souris sert au classement. Branché par main. */
  over: () => boolean = () => false;

  /** L'abordage où je suis. */
  get mine() {
    const { me } = this.combat.stage.arena;
    return me && !this.over() ? this.session.of(me) : null;
  }

  update(dt: number) {
    this.session.update(dt);
    this.ties.update(dt);
    const b = this.mine;
    // On regarde les treuils tirer, puis on descend à la sulfateuse.
    if (b?.regle && this.salle && (!this.on || this.bout !== b)) this.enter(b);
    else if (this.on && !b?.regle) this.leave();
    if (this.on && this.salle!.monde.regle !== b!.regle) this.salle!.suit(b!.regle!);
    const dark = !!b && !b.end && b.t > RIXE.winch - DUSK && b.t < RIXE.winch + 0.05;
    this.dusk.hidden = !b && !this.on;
    this.dusk.classList.toggle('down', dark);
    if (this.on && b?.end && b.end.t > RIXE.bang && this.held) this.release();
    if (this.on) this.late += dt;
  }
  /** Avance l'image de la salle du temps passé depuis la dernière ; reste à la dessiner. */
  see() {
    this.salle!.image(Math.min(0.1, this.late));
    this.late = 0;
  }
  /** Une fois par image, après la caméra : ce qui est écrit. */
  show() {
    const { me } = this.combat.stage.arena;
    document.body.classList.toggle('casting', !!me && !this.on && (!!this.session.against(me)?.ties.some(Boolean) || this.session.casts.has(me.id)));
    this.panel.update(this.mine, this.held);
  }

  /** La touche G, et rien d'autre : on lance les grappins, ou on les rappelle. */
  private order() {
    const { hud, arena } = this.combat.stage;
    const { me } = arena;
    if (this.session.hunting(me)) {
      // Au tuto, appuyer deux fois ne doit pas tout annuler.
      if (arena.setup.school) return;
      this.session.drop(me);
      hud.note('Grappins rappelés', 2);
      return;
    }
    const no = this.session.order(me);
    if (no) return hud.note(no, 2.4);
    const prey = this.session.hunting(me)!;
    hud.note(this.combat.kneeling(prey) ? `${prey.name} est à genoux : c’est le moment. Lâche le volant, ta machine s’en approche` : `${prey.name} tient debout : son équipage sera au complet. Lâche le volant, ta machine s’en approche`, 4);
  }

  /** Branché par main : rend la souris pour qu'on puisse choisir. En partant, on la garde : le volant s'en sert aussi. */
  release: () => void = () => document.exitPointerLock();

  private get held() {
    return document.pointerLockElement === this.renderer.domElement;
  }
  private enter(b: Bout) {
    // Pas encore finie de tailler : on finit d'un trait, plutôt que de se battre dans le vide.
    flush();
    const { arena } = this.combat.stage;
    this.on = true;
    this.bout = b;
    this.late = 0;
    document.body.classList.add('boarding');
    const { viseur } = this.salle!.monde;
    Object.assign(viseur, { x: innerWidth / 2, y: innerHeight * 0.45, doigt: touch() });
    this.salle!.ouvre(b.regle!, ['Toi', this.session.other(b, arena.me).name]);
  }
  private leave() {
    this.on = false;
    this.bout = null;
    document.body.classList.remove('boarding');
    this.glass.style.transform = '';
    this.salle!.ferme();
  }

  // ------------------------------------------------------------ Mes gestes

  private get playing() {
    const b = this.on ? this.bout : null;
    return b?.regle && b.regle.fini === null && !b.end && !this.session.auto() ? b.regle : null;
  }
  private hook() {
    this.playing?.grappin(0);
  }
  private trigger(on: boolean) {
    const { playing } = this;
    if (playing) playing.camps[0].gachette = on;
  }
  /** Où je vise. Souris prise par le jeu : on la suit nous-mêmes, sans sortir de l'image. */
  private point(e: PointerEvent) {
    const { viseur } = this.salle!.monde, mouse = e.pointerType === 'mouse';
    if (mouse && this.held) {
      viseur.x = THREE.MathUtils.clamp(viseur.x + e.movementX, 0, innerWidth);
      viseur.y = THREE.MathUtils.clamp(viseur.y + e.movementY, 0, innerHeight);
    } else [viseur.x, viseur.y] = [e.clientX, e.clientY];
    viseur.doigt = !mouse;
  }

  /** On passe avant le reste du jeu : à la sulfateuse, les touches de la machine ne font rien. */
  private listen() {
    const canvas = this.renderer.domElement;
    let right = false;
    addEventListener('keydown', (e) => {
      if (!this.on || e.ctrlKey || e.metaKey || e.altKey || e.code === 'Escape' || e.code === 'KeyB' || e.target instanceof HTMLInputElement) return;
      e.stopPropagation();
      if (/^(Space|Tab|Arrow)/.test(e.code)) e.preventDefault();
      if (e.repeat) return;
      const digit = Number(/^(?:Digit|Numpad)([1-3])$/.exec(e.code)?.[1] ?? 0);
      if (digit) this.panel.press(digit - 1);
      if (e.code === 'Space' || e.code === 'KeyF') this.hook();
    }, true);
    addEventListener('blur', () => this.trigger(false));
    const mine = (e: Event) => this.on && e.target === canvas;
    for (const type of ['mousedown', 'mouseup', 'click', 'wheel'] as const) addEventListener(type, (e) => mine(e) && e.stopPropagation(), { capture: true, passive: true });
    addEventListener('pointerdown', (e) => {
      if (!mine(e)) return;
      e.stopPropagation();
      this.point(e);
      if (e.button === 2) {
        right = true;
        this.hook();
      } else if (e.button === 0) this.trigger(true);
    }, true);
    addEventListener('pointermove', (e) => {
      if (!this.on) return;
      // Un doigt sur le bouton du grappin ne vise pas.
      if (e.pointerType !== 'mouse' && !mine(e)) return;
      this.point(e);
      if (e.pointerType !== 'mouse') return;
      // Clic gauche tenu, le clic droit n'arrive pas comme un nouvel appui : on le lit dans les boutons.
      const now = !!(e.buttons & 2);
      if (now && !right && e.buttons & 1) this.hook();
      right = now;
      this.trigger(!!(e.buttons & 1) && mine(e));
    }, true);
    for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => {
      if (!this.on || (e.pointerType !== 'mouse' && !mine(e))) return;
      if (e.button !== 2) this.trigger(false);
      right = false;
    }, true);
  }
}
