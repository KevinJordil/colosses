import * as THREE from 'three';
import { ahead } from '../ahead';
import type { ShotId } from '../audio/mix';
import type { Combat } from '../combat/combat';
import { Sculpt } from '../crew/sculpt';
import { OVERLAY } from '../materials';
import { touch } from '../settings';
import type { Part } from '../stage';
import type { Units } from '../units/units';
import { sample } from './arms';
import { Captain } from './captain';
import { Panel } from './panel';
import { plate } from './plate';
import { plating, sheet } from './plating';
import { Boarding, type Cry } from './session';
import { Ties } from './ties';
import { CAST } from './tuning';

/** Le bruit de chaque moment : les recettes du jeu, jamais de nouveau son. */
const NOISE: Record<Cry, ShotId[]> = {
  jet: ['grappin'], mord: ['croc', 'impact'], lache: ['cable_casse'], treuil: ['treuil', 'grince', 'chaine'], passerelle: ['passerelle'],
  vanne: ['pression', 'cloche'], chute: ['impact'], capitaine: ['tombe'], gagne: ['corne'], perd: ['alarme'], releve: ['rivet'],
  tour: ['croc', 'grince'], rate: ['pression'], carre: ['corne', 'cloche'],
};

/** Ce que font mes mains, à hauteur d'homme : quel bruit, et à quelle force. */
const HANDS = { verrou: ['verrou', 0.9, 1.1], canon: ['tromblon', 0.9, 1], coup: ['cogne', 1, 1], croc: ['ruade', 1, 1], rivet: ['rivet', 0.9, 1.1] } as const;

/** Les deux matières qu'on ne voit qu'à l'abordage : préparées au chargement (warm.ts), dessinées une fois sous le sable, puis oubliées. */
function rehearsal() {
  const group = Object.assign(new THREE.Group(), { name: 'répétition' });
  group.add(sample(), new THREE.Mesh(sheet(1, 1, []), plating(1, 1, 1, new THREE.Color(), 0, [], [])));
  group.position.y = -60;
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = o.visible = o.frustumCulled = false;
    o.receiveShadow = true;
    // Pas dans la passe de profondeur : elle la cacherait avant qu'on ait vu sa matière.
    o.layers.set(OVERLAY);
    o.onBeforeRender = () => {};
    o.onAfterRender = () => void (o.visible = false);
  });
  ahead(() => Sculpt.later(() => group.traverse((o) => void (o.visible = true))));
  return group;
}

/** L'abordage, vu de main : un module de jeu, plus une vue à prendre et à rendre. */
export class Assault implements Part {
  readonly session: Boarding;
  readonly captain: Captain;
  readonly ties: Ties;
  private panel: Panel;
  /** Branché par main : le son du jeu. */
  sound: (id: ShotId, options?: { at?: THREE.Vector3; gain?: number; rate?: number }) => void = () => {};
  /** Le regard est-il à moi en ce moment ? Pose `boarding` sur le corps de la page. */
  on = false;
  private keys = new Set<string>();
  private finger: { id: number; x: number; y: number } | null = null;
  private thumb = -1;
  private edge = 0;

  constructor(private combat: Combat, units: Units, private canvas: HTMLCanvasElement) {
    this.session = new Boarding(combat, units);
    this.captain = new Captain(this.session);
    this.ties = new Ties(this.session);
    this.captain.rim = (b, side, out) => this.ties.rim(b, side, out);
    this.panel = new Panel(this.session, this.captain);
    combat.stage.scene.add(this.ties.group, rehearsal());
    this.session.cry = (what, at) => {
      for (const id of NOISE[what]) this.sound(id, { at: at.clone(), gain: what === 'releve' ? 0.25 : what === 'tour' || what === 'rate' ? 0.6 : 1 });
    };
    this.captain.sound = (id) => {
      const [what, gain, rate] = HANDS[id];
      this.sound(what, { gain, rate });
    };
    this.panel.onFate = (what, pieces) => {
      const b = this.captain.bout;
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

  begin() {
    this.session.begin();
    this.ties.begin();
    if (this.on) this.leave();
    this.captain.ready();
  }

  /** La partie est finie : on quitte le pont, la souris sert au classement. Branché par main. */
  over: () => boolean = () => false;

  update(dt: number) {
    this.session.update(dt);
    this.ties.update(dt);
    const bout = this.over() ? null : this.captain.bout;
    const { me } = this.combat.stage.arena;
    this.session.units.look.camps = bout && me ? { mine: me, foe: this.session.other(bout, me) } : null;
    if (bout && !this.on) this.enter();
    else if (!bout && this.on) this.leave();
    if (this.on && bout?.end && this.held) this.release();
    if (this.on) this.steer(dt);
  }
  /** Une fois par image, après la caméra : l'écran. */
  show(camera: THREE.PerspectiveCamera) {
    const { me } = this.combat.stage.arena;
    document.body.classList.toggle('casting', !!me && !this.on && (!!this.session.against(me)?.ties.some(Boolean) || this.session.casts.has(me.id)));
    this.panel.update(camera, this.held);
  }
  /** Pose la caméra dans les yeux du capitaine. */
  see(camera: THREE.PerspectiveCamera, dt: number) {
    this.captain.see(camera, dt);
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
    return document.pointerLockElement === this.canvas;
  }
  private lock() {
    if (touch()) return;
    (this.canvas.requestPointerLock() as Promise<void> | undefined)?.catch(() => {});
  }
  private enter() {
    this.on = true;
    this.keys.clear();
    this.finger = null;
    this.thumb = -1;
    document.body.classList.add('boarding');
    this.captain.enter(this.captain.bout!);
    this.lock();
  }
  private leave() {
    this.on = false;
    this.keys.clear();
    document.body.classList.remove('boarding');
    plate('');
    this.captain.leave();
  }

  private steer(dt: number) {
    const { wish } = this.captain;
    if (this.thumb < 0) {
      const on = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
      wish.ahead = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
      wish.side = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    }
    if (!this.held && this.edge) this.captain.turn(this.edge * 900 * dt, 0);
  }

  /** On passe avant le reste du jeu : sur le pont, les touches de la machine ne font rien. */
  private listen() {
    const { captain, canvas, panel } = this;
    const { wish } = captain;
    addEventListener('keydown', (e) => {
      if (!this.on || e.ctrlKey || e.metaKey || e.altKey || e.code === 'Escape' || e.code === 'KeyB' || e.target instanceof HTMLInputElement) return;
      e.stopPropagation();
      if (/^(Space|Tab|Arrow)/.test(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      const digit = Number(/^(?:Digit|Numpad)([1-3])$/.exec(e.code)?.[1] ?? 0);
      if (digit && panel.press(digit - 1)) return;
      if (e.code === 'Space') wish.jump = true;
      if (e.code === 'KeyE') wish.turn = true;
      if (e.code === 'KeyF') wish.kick = true;
      if (e.code === 'KeyR') wish.load = true;
      if (digit === 1) wish.fire = true;
      if (digit === 2) wish.hit = true;
      if (e.code === 'KeyG') this.rally();
    }, true);
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (/^(Digit|Numpad)1$/.test(e.code)) wish.fire = false;
      if (/^(Digit|Numpad)2$/.test(e.code)) wish.hit = false;
    }, true);
    addEventListener('blur', () => {
      this.keys.clear();
      captain.hush();
    });
    const mine = (e: Event) => this.on && e.target === canvas;
    addEventListener('mousedown', (e) => {
      if (!mine(e)) return;
      e.stopPropagation();
      if (!this.held && !touch() && !captain.bout?.end) this.lock();
      if (e.button === 0) wish.fire = true;
      if (e.button === 2) wish.hit = true;
    }, true);
    addEventListener('mouseup', (e) => {
      if (e.button === 0) wish.fire = false;
      if (e.button === 2) wish.hit = false;
    }, true);
    addEventListener('mousemove', (e) => {
      if (this.on && this.held) captain.turn(e.movementX, e.movementY);
    }, true);
    addEventListener('pointerdown', (e) => {
      if (!mine(e)) return;
      e.stopPropagation();
      if (e.pointerType !== 'mouse') this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, true);
    addEventListener('pointermove', (e) => {
      if (!this.on || this.held) return void (this.edge = 0);
      if (e.pointerType === 'mouse') {
        // Souris refusée par le navigateur : on regarde en bougeant, et le bord de l'écran fait tourner.
        if (captain.bout?.end) return void (this.edge = 0);
        captain.turn(e.movementX * 1.2, e.movementY * 1.2);
        this.edge = e.clientX < innerWidth * 0.05 ? -1 : e.clientX > innerWidth * 0.95 ? 1 : 0;
        return;
      }
      if (this.finger?.id !== e.pointerId) return;
      captain.turn((e.clientX - this.finger.x) * 2.2, (e.clientY - this.finger.y) * 2.2);
      this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
    }, true);
    // Au doigt : un manche à gauche, deux boutons à droite. Le reste se fait tout seul.
    const { stick, fire, club } = panel;
    const knob = stick.firstElementChild as HTMLElement;
    const lean = (e: PointerEvent) => {
      const box = stick.getBoundingClientRect();
      const [x, y] = [((e.clientX - box.left) / box.width - 0.5) * 2.2, ((e.clientY - box.top) / box.height - 0.5) * 2.2];
      const n = Math.max(1, Math.hypot(x, y));
      [wish.side, wish.ahead] = [x / n, -y / n];
      knob.style.transform = `translate(${(x / n) * 38}px, ${(y / n) * 38}px)`;
    };
    stick.addEventListener('pointerdown', (e) => {
      stick.setPointerCapture(e.pointerId);
      this.thumb = e.pointerId;
      lean(e);
    });
    stick.addEventListener('pointermove', (e) => this.thumb === e.pointerId && lean(e));
    for (const [button, act] of [[fire, 'fire'], [club, 'hit']] as const) {
      button.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        // Dos au vide, la clé laisse sa place à la botte.
        if (act === 'hit' && captain.valve() !== null) wish.turn = true;
        else if (act === 'hit' && captain.ripe()) wish.kick = true;
        else wish[act] = true;
      });
      button.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    for (const end of ['pointerup', 'pointercancel'] as const) {
      addEventListener(end, (e) => {
        if (this.finger?.id === e.pointerId) this.finger = null;
      }, true);
      stick.addEventListener(end, () => {
        this.thumb = -1;
        wish.ahead = wish.side = 0;
        knob.style.transform = '';
      });
      fire.addEventListener(end, () => (wish.fire = false));
      club.addEventListener(end, () => (wish.hit = false));
    }
  }

  /** Mes gens chargent, ou reviennent garder le pont. */
  private rally() {
    const { units, combat } = this.session;
    const { me } = combat.stage.arena;
    const b = this.session.of(me);
    if (!b || !this.session.fighting(b)) return;
    if (units.raiding(me)) {
      units.retreat(me);
      combat.stage.hud.note('Repli : tout le monde garde le pont', 2);
    } else if (units.board(me, this.session.other(b, me))) combat.stage.hud.note('À la charge !', 2);
  }
}
