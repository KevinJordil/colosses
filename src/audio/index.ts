import { areaAt } from '../areas';
import type { Fighter } from '../arena';
import type { Boarding } from '../boarding/session';
import type { Buildings } from '../buildings/buildings';
import type { Verdict } from '../combat/charge';
import type { Combat } from '../combat/combat';
import type { Landmark } from '../landmarks';
import type { Match } from '../match/match';
import type { Offer } from '../evolution';
import type { PathId } from '../paths';
import { PIECES } from '../pieces';
import type { Part } from '../stage';
import type { Units } from '../units/units';
import { Bank } from './bank';
import { Crashes } from './crash';
import { boil, Fray } from './fray';
import { gainOf, HUM, type ShotId } from './mix';
import { Loop, Mixer, Spot, type Point, type Voice } from './mixer';
import { Music } from './music';
import { hardness, Rigs } from './rigs';
import type { Mood } from './score';
import { volume } from './volume';

export { volume };

/** Une voie, un ton : lourd, vif, claquant ; la fanfare est pour les légendaires et ce qui refait la machine. */
const TONES: Record<PathId, number> = { rempart: 0, ville: 0, ogre: 1, bolide: 1, arsenal: 2 };
const toneOf = (o: Offer) => (o.kind !== 'piece' || PIECES[o.id].rarity === 'legendaire' ? 3 : TONES[PIECES[o.id].path ?? 'rempart']);
/** Touche du bruit. */
const MUTE = 'KeyB';
/** Coque sous laquelle l'alarme sonne, et au-dessus de laquelle elle se réarme. */
const HURT = [0.3, 0.45];
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Les coups qui font tinter la tôle ; les autres sont lourds, ou n'ont pas de bruit à eux. */
const LIGHT = new Set(['balles', 'fusil']);
const HEAVY = new Set(['obus', 'souffle', 'effondrement', 'abordage']);

type Hook = (...args: never[]) => void;
/** Ajoute un effet à une fonction de rappel déjà posée, sans la remplacer. */
function also<O extends object, K extends keyof O>(o: O, key: K, extra: O[K] & Hook) {
  const before = o[key] as unknown as (...args: unknown[]) => void;
  (o as Record<K, unknown>)[key] = (...args: unknown[]) => {
    before.apply(o, args);
    (extra as unknown as (...args: unknown[]) => void)(...args);
  };
}

/** Ce qui suit une machine d'un pas à l'autre, pour n'entendre que ce qui change. */
interface Trace {
  machine: unknown;
  evolution: unknown;
  feeding: unknown;
  phase: string;
  air: boolean;
  buried: boolean;
  sprinting: boolean;
  full: boolean;
  busy: boolean;
  raiders: number;
  /** Grappins en l'air, et grappins plantés. */
  thrown: number;
  biting: number;
  /** Épaves décollées du sable, et épaves dans le broyeur. */
  hauled: number;
  ground: number;
  /** Secondes avant que ses tôles se plaignent encore. */
  creak: number;
}

/**
 * Tout le son du jeu. Il écoute, il ne décide de rien : le retirer ne change pas la partie.
 * Rien ne sort avant le premier geste du joueur, et une panne audio le fait taire sans arrêter le jeu.
 */
export class Sound implements Part {
  readonly bank = new Bank();
  mixer: Mixer | null = null;
  rigs: Rigs | null = null;
  private wind!: Loop;
  private storm!: Loop;
  private skim!: Loop;
  private crashes: Crashes | null = null;
  private fray: Fray | null = null;
  /** Les abordages : branché par main. */
  boarding: Boarding | null = null;
  private saw!: Loop;
  private wall!: Loop;
  private dunes!: Loop;
  private aim!: Loop;
  private front!: Spot;
  music: Music | null = null;
  private traces = new Map<number, Trace>();
  private harpoon: unknown = null;
  private hurt = false;
  private offered = '';
  private phase = '';
  private count = 0;
  private swerve = '';
  private jammed = false;
  private map = false;
  private shells = new Map<string, Point & { voice: Voice | null }>();
  private sinking = new Set<Landmark>();
  private faults = 0;
  private primed = false;

  constructor(private combat: Combat, private units: Units, private buildings: Buildings, private match: Match) {
    this.listen();
    this.gestures();
  }

  private get arena() {
    return this.combat.stage.arena;
  }

  // --- Allumer, couper

  private gestures() {
    const wake = () => {
      try {
        if (!this.mixer) this.open(new AudioContext({ latencyHint: 'interactive' }));
        const { ctx } = this.mixer!;
        if (ctx instanceof AudioContext && ctx.state !== 'running' && !document.hidden) void ctx.resume().catch(() => {});
      } catch { /* pas de son sur cette machine : on joue sans */ }
    };
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(type, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      const ctx = this.mixer?.ctx;
      if (!(ctx instanceof AudioContext)) return;
      void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
    });
    addEventListener('keydown', (e) => {
      if (e.code !== MUTE || e.repeat || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest('input, textarea, select'))) return;
      const off = volume.mute();
      this.combat.stage.hud.note(off ? 'Son coupé (B pour le remettre)' : 'Son remis', 1.8);
    });
    volume.watch(() => this.levels());
    // Les boutons de l'écran. Les cartes ont leur propre bruit.
    document.addEventListener('click', (e) => {
      const button = e.target instanceof Element ? e.target.closest('button, summary, [role=button]') : null;
      if (button && !button.closest('#offers')) this.shot(button.matches('.main') ? 'levier' : 'clic');
    }, true);
    document.addEventListener('input', (e) => e.target instanceof HTMLInputElement && e.target.type === 'range' && this.shot('cran'), true);
  }

  /** Branche la table sur ce contexte. Un contexte hors ligne marche aussi : c'est comme ça qu'on mesure. */
  open(ctx: BaseAudioContext) {
    this.rigs?.free();
    this.crashes?.free();
    this.fray?.free();
    const mixer = (this.mixer = new Mixer(ctx, this.bank));
    const shot: Sound['shot'] = (id, options) => this.shot(id, options);
    this.crashes = new Crashes(mixer, this.combat, this.buildings, shot);
    this.fray = new Fray(mixer, this.units, shot);
    this.rigs = new Rigs(mixer, this.combat, this.crashes.lost);
    this.wind = new Loop(mixer, mixer.bus('monde'), 0.6);
    this.storm = new Loop(mixer, mixer.bus('monde'), 0.6);
    this.skim = new Loop(mixer, mixer.bus('monde'), 0.7);
    this.saw = new Loop(mixer, mixer.bus('action'), 0.1);
    // Le mur vient d'un côté : il a sa place dans l'oreille.
    this.front = new Spot(mixer, 'monde');
    this.wall = new Loop(mixer, this.front.in, 0.6);
    this.dunes = new Loop(mixer, mixer.bus('monde'), 1.2);
    this.aim = new Loop(mixer, mixer.bus('action'), 0.08);
    this.music = new Music(mixer);
    this.levels();
  }

  /** Les trois réglages du joueur. */
  private levels() {
    this.mixer?.level(volume.muted ? 0 : volume.get());
    this.mixer?.tune(volume.music());
    this.mixer?.sounds(volume.noise());
  }

  /** Le contexte tourne-t-il ? Sinon on laisse passer, pour que rien ne s'empile. */
  private get live() {
    const ctx = this.mixer?.ctx;
    return !!ctx && this.faults < 5 && (ctx.state === 'running' || !(ctx instanceof AudioContext));
  }

  shot(id: ShotId, options: Parameters<Mixer['play']>[1] = {}) {
    if (!this.live) return null;
    try {
      return this.mixer!.play(id, options);
    } catch (e) {
      this.fail(e);
      return null;
    }
  }

  private fail(e: unknown) {
    if (++this.faults === 5) console.warn('Son coupé après plusieurs erreurs', e);
  }

  // --- La partie

  begin() {
    this.mixer?.clear();
    this.rigs?.stop();
    this.crashes?.stop();
    this.fray?.stop();
    if (this.mixer) for (const loop of [this.storm, this.skim, this.saw, this.wall, this.dunes, this.aim]) loop.stop();
    this.music?.clear();
    this.traces.clear();
    this.shells.clear();
    this.sinking.clear();
    [this.hurt, this.offered, this.phase, this.count, this.swerve, this.jammed, this.primed] = [false, '', '', 0, '', false, false];
    [this.size, this.judged, this.locked, this.gorge, this.far, this.old, this.flap] = [0, false, false, null, 9, 6, 3];
  }

  /** À dire à chaque image : le jeu est-il en pause ? */
  hold(paused: boolean) {
    if (!this.mixer) return;
    // La musique ne s'arrête jamais, pas même en pause : elle se joue ici, à chaque image.
    if (this.live) try {
      this.music!.tick(this.mood(), !volume.muted && volume.get() > 0 && volume.music() > 0);
    } catch (e) {
      this.fail(e);
    }
    if (paused === this.held) return;
    this.held = paused;
    this.mixer.still(paused);
  }
  private held = false;

  // --- La musique : ce que la partie lui dit

  /** L'humeur du moment. On ne la relit que quelques fois par seconde. */
  private mood(): Mood {
    const { now } = this.mixer!;
    if (Math.abs(now - this.sensed) < 0.22) return this.feeling;
    this.sensed = now;
    const { stage, bench, firing } = this.combat;
    const { me } = this.arena;
    const { now: { phase, left }, result, staged } = this.match;
    const push = !staged || phase === 'compte' || phase === 'libre' ? 0 : clamp(1 - left / 300);
    const place = (where: Mood['place'], heat = 0) => (this.feeling = { place: where, heat, push });
    if (stage.choosing || result) return place('accueil');
    if (phase === 'compte') return place('rien');
    if (!me.alive) return place('mort');
    // Sur le pont, c'est un autre morceau ; il retombe dès que quelqu'un se rend.
    const b = this.bout(me);
    if (b) return b.end ? place('calme') : place('abordage', boil(b));
    const low = 1 - clamp(me.hull / me.sturdy);
    const at = me.machine.position;
    let [near, foes] = [Infinity, 0];
    for (const o of this.arena.foes(me)) {
      // Sous le sable, on ne la trahit pas.
      if (o.machine.buried) continue;
      const d = o.machine.position.distanceTo(at);
      if (firing.get(o) === me) foes++;
      near = Math.min(near, d);
    }
    if (document.body.classList.contains('brawl') || bench.harpoon.phase === 'hooked') return place('combat', clamp(0.2 + 0.7 * low + 0.2 * (foes - 1)));
    if (phase === 'referme' || phase === 'dernier' || this.match.squall > 0.3) return place('tempete', low);
    // De loin on ne le sent pas venir, et encore moins dans la tempête.
    const reach = (110 + me.machine.plan.view) * (1 - 0.45 * stage.storm);
    const titan = bench.prizes.prizes.length ? bench.titan.position.distanceTo(at) : Infinity;
    if (near < reach || titan < 90 || foes || low > 0.7) return place('danger', clamp(1 - near / reach + 0.5 * low + (foes ? 0.3 : 0)));
    return place('calme');
  }
  /** L'abordage où je suis, s'il se joue pour de vrai. */
  private bout(me: Fighter) {
    const b = this.boarding?.of(me);
    return b && !b.far ? b : null;
  }

  private feeling: Mood = { place: 'rien', heat: 0, push: 0 };
  private sensed = -9;

  /** Les grands moments : une taille, la fin. Les autres viennent des évènements. */
  private milestones(me: Fighter, quiet: boolean) {
    const { size } = me.evolution;
    if (size > this.size && this.size && !quiet && me.alive) this.music?.cue('taille');
    this.size = size;
    const { result } = this.match;
    if (result && !this.judged && !quiet) this.music?.cue(result.rank[0]?.who === me.id ? 'victoire' : 'defaite');
    this.judged = !!result;
  }
  private size = 0;
  private judged = false;

  update(dt: number) {
    if (this.faults >= 5) return;
    try {
      this.bank.tend();
      // On s'accroche aux machines même en silence : elles changent d'une partie à l'autre.
      this.attach();
      if (!this.live) return;
      this.follow(dt);
    } catch (e) {
      this.fail(e);
    }
  }

  private follow(dt: number) {
    const { stage } = this.combat;
    const { choosing } = stage;
    const me = this.arena.me;
    this.ear(me);
    // Les chocs d'abord : le moteur veut savoir contre quoi il pousse.
    if (!choosing) this.crashes!.update(dt, !this.primed);
    this.rigs!.update(dt, choosing);
    this.air(dt, choosing);
    if (choosing) return;
    const quiet = !this.primed;
    this.primed = true;
    for (const f of this.arena.fighters) this.moves(f, dt, quiet);
    this.mine(me, dt, quiet);
    this.broadside(me, dt);
    this.milestones(me, quiet);
    this.clock(quiet);
    this.incoming();
    this.desert(me, dt);
    this.fray!.update(dt, this.boarding, me, this.aboard);
  }

  /** Suis-je debout sur un pont, dans la peau de mon capitaine ? */
  private get aboard() {
    return document.body.classList.contains('boarding');
  }

  /** L'oreille est près de ma machine, un peu en retrait vers la caméra. Détruit, ou debout sur un pont, on écoute d'où l'on regarde. */
  private ear(me: Fighter) {
    const { camera } = this.combat.stage;
    const { x, y, z } = camera.position;
    const p = me.machine.position;
    const k = me.alive && !this.aboard ? 0.7 : 0;
    const q = camera.quaternion;
    // La droite de l'image, à plat.
    const [rx, rz] = [1 - 2 * (q.y * q.y + q.z * q.z), 2 * (q.x * q.z - q.w * q.y)];
    const long = Math.hypot(rx, rz) || 1;
    this.mixer!.listen(x + (p.x - x) * k, y + (p.y - y) * k, z + (p.z - z) * k, rx / long, rz / long);
    this.mixer!.muffle(!me.alive ? 0.45 : me.machine.buried ? 0.15 : 1);
  }

  /** Ma bordée : prête, puis la pression qui monte tant qu'on vise, et les culasses qui se bloquent. */
  private broadside(me: Fighter, dt: number) {
    const { charge, shown, held, aiming } = this.combat.salvo.mine;
    if (shown && charge >= 1 && !this.loaded) this.shot('pression');
    this.loaded = shown && charge >= 1;
    this.aim.set('chauffe', aiming && me.alive ? gainOf(HUM.chauffe) * (0.4 + 0.6 * held) : 0, 0.72 + 0.55 * held, dt);
    if (aiming && held >= 1 && !this.locked) this.shot('verrou');
    this.locked = aiming && held >= 1;
  }
  private loaded = false;
  private locked = false;

  private air(dt: number, choosing: boolean) {
    const { storm } = this.combat.stage;
    const wall = choosing ? 0 : this.match.squall;
    const force = clamp(storm * 0.75 + wall * 0.5);
    // Le vent a ses sautes : il force, il tombe, il repart, jamais au même rythme.
    if ((this.shift -= dt) <= 0) [this.shift, this.gust] = [2 + 5 * Math.random(), Math.random()];
    this.blow += (this.gust - this.blow) * Math.min(1, dt * 0.7);
    // Entre deux parois, il siffle ; sur le lac de sel, rien ne l'arrête.
    const zone = this.zone === 'faille' || this.zone === 'cheminees' ? 1.3 : this.zone === 'sel' ? 1.12 : 1;
    this.wind.set('vent', gainOf(HUM.vent) * (0.55 + 0.5 * this.blow + 0.5 * storm) * (choosing ? 0.7 : 1) * (zone > 1 ? 1.2 : 1), (0.86 + 0.16 * this.blow + 0.2 * storm) * zone, dt);
    // Le sable qui file au ras du sol, par bouffées : seulement quand le vent force.
    const bare = this.zone === 'casse' || this.zone === 'port' ? 0.6 : 1;
    this.skim.set('file', choosing ? 0 : gainOf(HUM.file) * bare * (0.1 + 1.6 * this.blow ** 2) * (1 + 3 * storm), 0.8 + 0.3 * this.blow + 0.15 * storm, dt);
    this.storm.set('tempete', force > 0.04 ? gainOf(HUM.tempete) * force ** 1.3 : 0, 0.86 + 0.24 * force, dt);
  }

  private shift = 0;
  private gust = 0.5;
  private blow = 0.5;
  private zone = '';

  /** Le désert, quand on ne fait rien d'autre : le mur au loin, les dunes qui chantent, et des ferrailles qu'on ne voit pas. */
  private desert(me: Fighter, dt: number) {
    const { position } = me.machine;
    const { wall } = this.match.now;
    const from = Math.hypot(position.x, position.z);
    // On l'entend à trois cents mètres, du côté le plus proche. Dedans, il est partout.
    const gap = wall - from;
    const k = from > 1 ? wall / from : 0;
    const loud = Number.isFinite(wall) ? clamp(1 - gap / 320) : 0;
    if (loud > 0) this.front.place(gap > 0 ? { x: position.x * k, y: position.y, z: position.z * k } : position, 230, 4000);
    this.wall.set('mur', gainOf(HUM.mur) * loud ** 1.4, 0.9 + 0.12 * loud, dt);
    if ((this.look -= dt) < 0) {
      this.look = 0.8;
      this.zone = areaAt(position.x, position.z)?.id ?? '';
      this.mixer!.around(this.zone);
    }
    const calm = !document.body.classList.contains('brawl');
    const still = clamp(1 - Math.abs(me.machine.speed) / 9);
    this.dunes.set('chant', this.zone === 'dunes' ? gainOf(HUM.chant) * (0.5 + 0.5 * still) * (0.5 + this.blow) : 0, 0.94 + 0.1 * this.blow, dt);
    // Dans la tempête, il y a toujours une tôle mal tenue.
    const { storm } = this.combat.stage;
    if (storm > 0.25 && (this.flap -= dt * storm) <= 0) {
      this.flap = 1 + 3 * Math.random();
      this.shot('bat', { at: { x: position.x + 8 * (Math.random() - 0.5), y: position.y + 4, z: position.z + 8 * (Math.random() - 0.5) }, gain: 0.5 + 0.7 * storm, rate: 0.8 + 0.4 * Math.random() });
    }
    // Les géants ne sont pas tout à fait morts : de près, on les entend travailler.
    if ((this.old -= dt) <= 0) {
      this.old = 5 + 9 * Math.random();
      const ear = this.mixer!;
      const near = this.combat.stage.landmarks.list.filter((l) => !l.taken && !l.asleep && ear.distance(l.at) < l.reach + 90);
      const l = near[Math.floor(Math.random() * near.length)];
      if (l && calm) this.shot('geant_dort', { at: { x: l.at.x, y: l.at.y + l.tall * 0.3, z: l.at.z }, gain: 0.55 + 0.15 * l.size, rate: [1.18, 1, 0.84][l.size - 1] * (0.94 + 0.12 * Math.random()) });
    }
    if ((this.far -= dt) > 0) return;
    // À la Casse, il y en a partout.
    this.far = (this.zone === 'casse' ? 7 : 15) + 20 * Math.random();
    if (!calm) return;
    const [a, d] = [Math.random() * Math.PI * 2, 70 + 70 * Math.random()];
    this.shot('lointain', { at: { x: position.x + Math.sin(a) * d, y: position.y, z: position.z + Math.cos(a) * d }, rate: 0.82 + 0.3 * Math.random(), gain: 0.7 + 0.5 * Math.random() });
  }
  private look = 0;
  private far = 9;
  private old = 6;
  private flap = 3;

  /** Ce que fait chacun, du moment qu'on est à portée. */
  private moves(f: Fighter, dt: number, quiet: boolean) {
    const t = this.traces.get(f.id);
    if (!t) return;
    const { machine } = f;
    const at = machine.position;
    const heavy = 0.7 + 0.2 * machine.plan.size;
    const rate = [1.14, 0.98, 0.86][machine.plan.size - 1];
    const mine = f === this.arena.me;
    const count = (...phases: string[]) => f.feeding.meals.filter((m) => phases.includes(m.phase)).length;
    const now = { air: machine.air > 0.5, buried: machine.buried, sprinting: machine.sprinting, full: machine.steam > (t.full ? 0.6 : 0.97), busy: machine.busy, thrown: count('fly'), biting: count('pull', 'haul'), hauled: count('haul'), ground: count('grind') };
    const phase = (mine ? this.combat.bench.harpoon : this.combat.cables.live.get(f.id))?.phase ?? 'ready';
    if (!quiet && f.alive) {
      if (now.air && !t.air) this.shot('ressort', { at, gain: heavy, rate });
      if (!now.air && t.air) this.shot('retombee', { at, gain: heavy, rate });
      if (now.buried !== t.buried) this.shot('plongee', { at, gain: heavy, rate: now.buried ? rate : rate * 1.2 });
      if (now.sprinting && !t.sprinting) this.shot('jet', { at, gain: heavy, rate });
      // Pleine vapeur : les soupapes lâchent.
      if (now.full && !t.full) this.shot('jet', { at, gain: heavy * 0.9, rate: rate * 0.78 });
      // Le corps change : la forge s'ouvre, et ce sont les vraies tôles du jeu qui claquent ensuite.
      if (now.busy && !t.busy) this.shot('forge', { at, gain: heavy, rate });
      if (now.thrown > t.thrown) this.shot('grappin', { at, rate });
      if (now.biting > t.biting) this.shot('morsure', { at, gain: 0.8, rate });
      // Ce qu'il tire ou ce qu'il broie : plus c'est gros, plus c'est grave.
      const prize = (phase: string) => f.feeding.meals.find((m) => m.phase === phase)?.site;
      if (now.hauled > t.hauled) this.shot('decolle', { at: prize('haul')?.at ?? at, gain: 0.55 + 0.2 * (prize('haul')?.size ?? 1), rate: 1.25 - 0.12 * (prize('haul')?.size ?? 1) });
      if (now.ground > t.ground) this.shot('croc', { at, gain: 0.55 + 0.2 * (prize('grind')?.size ?? 1), rate: 1.28 - 0.13 * (prize('grind')?.size ?? 1) });
      // Un virage serré, lancé : la caisse se tord. Plus elle est lourde, plus ça dure entre deux plaintes.
      const twist = machine.air > 0.5 || machine.buried ? 0 : Math.abs(machine.turn) * clamp(Math.abs(machine.speed) / 6);
      if ((t.creak -= dt * clamp(twist * 3)) <= 0) {
        t.creak = (0.7 + 1.3 * Math.random()) * (0.7 + 0.25 * machine.plan.size);
        this.shot('grince', { at, gain: heavy * clamp(0.45 + twist), rate: rate * (0.88 + 0.24 * Math.random()) });
      }
      if (phase !== t.phase && phase === 'fly') this.shot('tir_harpon', { at });
      if (phase !== t.phase && phase === 'hooked') this.shot('morsure', { at });
    }
    if (mine) {
      const { length } = this.units.raiders(f);
      if (length && !t.raiders && !quiet) this.shot('cloche');
      t.raiders = length;
    }
    Object.assign(t, now, { phase });
  }

  /** Ce qui ne regarde que moi. */
  private mine(me: Fighter, dt: number, quiet: boolean) {
    const { harpoon } = this.combat.bench;
    const { evolution } = me;
    const hull = me.hull / me.sturdy;
    if (me.alive && hull < HURT[0] && !this.hurt) {
      this.hurt = true;
      if (!quiet) this.shot('alarme');
    } else if (hull > HURT[1]) this.hurt = false;
    this.saw.set('scie', harpoon.sawing === null ? 0 : gainOf(HUM.scie), 1, dt);
    if (harpoon.swerve === 'soon' && this.swerve !== 'soon' && harpoon.phase === 'hooked') this.shot('sifflet', { at: this.combat.bench.titan.position });
    this.swerve = harpoon.swerve;
    const { jammed } = this.combat.gunner;
    if (jammed && !this.jammed) this.shot('casse', { gain: 0.6 });
    this.jammed = jammed;
    // Des cartes : la plus belle donne le ton.
    const offered = evolution.offers.map((o) => (o.kind === 'piece' ? o.id : o.kind === 'form' ? o.form : o.id)).join();
    if (offered && offered !== this.offered && !quiet) this.shot('cartes', { v: Math.max(...evolution.offers.map(toneOf)) });
    this.offered = offered;
    const map = !!document.querySelector('#atlas:not([hidden])');
    if (map !== this.map && !quiet) this.shot('papier', { rate: map ? 1 : 0.86 });
    this.map = map;
  }

  /** Départ, dernier cercle, fin. */
  private clock(quiet: boolean) {
    const { phase, left } = this.match.now;
    const count = phase === 'compte' ? Math.ceil(left) : 0;
    if (count !== this.count && count > 0 && count <= 3) this.shot('rail');
    this.count = count;
    if (phase !== this.phase && !quiet) {
      if (phase === 'libre' && this.phase === 'compte') {
        this.shot('rail', { rate: 1.5 });
        this.music?.cue('depart');
      }
      else if (phase === 'referme' || phase === 'dernier' || phase === 'fini') {
        this.shot('corne', { rate: phase === 'referme' ? 1 : phase === 'dernier' ? 1.12 : 0.84 });
        this.mixer!.duck(0.6, 2.4, 'machine', 'monde');
      }
    }
    this.phase = phase;
  }

  /** Les obus : on les entend arriver, et ça éclate quand ils éclatent, même arrêtés par un mur. */
  private incoming() {
    const now = new Set<string>();
    for (const { to, left, by } of this.combat.shells.threats) {
      const key = `${by}:${Math.round(to.x)}:${Math.round(to.z)}`;
      now.add(key);
      const known = this.shells.get(key);
      if (!known) this.shells.set(key, { x: to.x, y: to.y, z: to.z, voice: null });
      // Le sifflement dure 1,3 s et finit au choc.
      else if (left < 1.3 && !known.voice) known.voice = this.shot('obus', { at: known, rate: 1.3 / Math.max(0.6, left) });
    }
    for (const [key, shell] of this.shells) if (!now.has(key)) {
      this.shells.delete(key);
      if (shell.voice) this.mixer!.hush(shell.voice, 0.02);
      this.shot('explosion', { at: shell });
    }
  }

  // --- S'accrocher

  /** Chaque partie, chaque retour, chaque arrivant : une machine neuve. On la repère à ce que ce n'est plus la même. */
  private attach() {
    const { bench } = this.combat;
    for (const f of this.arena.fighters) {
      let t = this.traces.get(f.id);
      if (!t) this.traces.set(f.id, (t = { machine: null, evolution: null, feeding: null, phase: 'ready', air: false, buried: false, sprinting: false, full: false, busy: false, raiders: 0, thrown: 0, biting: 0, hauled: 0, ground: 0, creak: 0.5 }));
      const { machine, feeding } = f;
      if (t.machine !== machine && machine) {
        t.machine = machine;
        also(machine, 'onStep', (at) => {
          const { base, size } = machine.plan;
          if (base === 'pattes') this.shot(hardness(at) > 0.5 ? 'pas_dur' : 'pas', { at, gain: 0.5 + 0.22 * size, rate: [1.2, 1, 0.82][size - 1] });
        });
        also(machine, 'onClang', (at, big) => this.shot(big ? 'massif' : 'tole', { at, rate: 0.95 + 0.1 * Math.random() }));
      }
      if (machine && t.evolution !== machine.evolution) {
        const e = (t.evolution = machine.evolution);
        const { choose } = e;
        // Ce qu'on vient de prendre, selon sa valeur. Les robots choisissent en silence.
        e.choose = (index) => {
          const offer = choose.call(e, index);
          if (offer && e === this.arena.me.evolution) this.shot('choix', { v: toneOf(offer) });
          return offer;
        };
      }
      if (t.feeding !== feeding && feeding) {
        t.feeding = feeding;
        also(feeding, 'onSwallow', (site) => this.shot('gorgee', { at: machine.position, gain: 0.7 + 0.15 * site.size, rate: [1.12, 1, 0.88][site.size - 1] ?? 1 }));
        also(feeding, 'onBite', () => this.shot('morsure', { at: machine.position, gain: 0.7 }));
      }
    }
    const { ore, landmarks } = this.combat.stage;
    if (this.ore !== ore && ore) {
      this.ore = ore;
      // La ferraille qui traîne, écrasée au passage : la mienne et celle des autres.
      const { crush } = ore;
      ore.crush = (x, z, radius) => {
        const found = crush.call(ore, x, z, radius);
        if (found.length) this.shot('ecrase', { at: found[0], gain: 0.7 + 0.1 * Math.min(4, found.length), rate: 1.15 - 0.04 * Math.min(6, radius) });
        return found;
      };
    }
    if (this.giants !== landmarks && landmarks) {
      this.giants = landmarks;
      also(landmarks, 'onCrumble', (l, at, force) => force >= 0.3 && this.primed && this.shot('bloc', { at, gain: clamp(0.4 + 0.6 * force, 0, 1.3), rate: 1.2 - 0.09 * l.size - 0.1 * Math.min(1, force) }));
    }
    if (this.harpoon !== bench.harpoon && bench.harpoon) {
      const h = (this.harpoon = bench.harpoon);
      also(h, 'onSnap', (at, why) => why !== 'loin' && this.shot('cable_casse', { at }));
      also(h, 'onTear', (_, at) => this.shot('arrache', { at }));
      also(h, 'onLand', (_, at) => this.shot('massif', { at }));
      also(h, 'onMiss', (at) => this.shot('gravat', { at, gain: 0.45, rate: 1.2 }));
    }
  }
  private ore: unknown = null;
  private giants: unknown = null;

  /** Un bruit demandé par un autre module. */
  play(name: 'treuil' | 'tole' | 'massif' | 'pression' | 'trempe', at: Point, rate: number) {
    const where = { x: at.x, y: at.y, z: at.z };
    // Les coups de masse de la grue ont leur bruit à eux ; et quand le fer trempe, c'est que la pièce vient de tomber en place.
    if (name === 'tole') return void this.shot('rivet', { at: where, rate: 0.9 + (rate - 1.25) * 0.5 });
    if (name === 'trempe') this.shot('pose', { at: where, rate: 0.5 + rate * 0.5 });
    this.shot(name, { at: where, rate });
  }

  /** Une balle de mes tourelles sur la ferraille. */
  pop(at: Point) {
    this.shot('balle', { at: this.arena.me.machine.position, gain: 0.75 });
    this.shot('bribe', { at, delay: 0.12 });
  }

  /** Un géant qu'on vide : à brancher sur `landmarks.onGroan`. */
  giant(l: Landmark, what: 'gemit' | 'craque' | 'coule' | 'fini') {
    // Un arrivant apprend d'un coup tous les géants déjà morts : ceux-là se taisent.
    if (!this.primed) return;
    if (what === 'coule') this.sinking.add(l);
    if (what === 'fini' && !this.sinking.delete(l)) return;
    this.shot(`geant_${what}`, { at: { x: l.at.x, y: l.at.y + l.tall * 0.3, z: l.at.z }, gain: 0.7 + 0.15 * l.size, rate: [1.14, 1, 0.88][l.size - 1] });
  }

  /** Qui vient d'être happé, et quand. */
  private gorge: { who: number; at: number } | null = null;

  /** Un morceau d'immeuble touche le sol. */
  private debris(at: Point, big: number) {
    this.shot('gravat', { at, gain: clamp(0.35 + big * 0.16, 0.35, 1.3), rate: clamp(1.25 - big * 0.07, 0.7, 1.25) });
  }

  /** Une charge arrive : un choc de fonte ; au fracas, toute la coque répond ; parée, une cloche. */
  meet(by: Fighter, who: Fighter, verdict: Verdict, force: number) {
    this.crashes?.charge(by, who, verdict, force);
  }

  private listen() {
    const { arena, tracers, bench } = { arena: this.arena, tracers: this.combat.tracers, bench: this.combat.bench };
    const spot = (id: number) => arena.fighter(id)?.machine?.position ?? null;
    // Une rafale de tourelle : trois balles, un seul son. Celle du siège part coup par coup.
    this.buildings.onLand = (at, big) => this.debris(at, big);
    also(tracers, 'fire', (from, _to, _color, _size, _land, late = 0, speed = 130) => {
      if (late === 0) this.shot(speed > 200 ? 'balle' : 'rafale', { at: from, rate: 0.94 + 0.12 * Math.random() });
    });
    also(bench.titan, 'onStep', (at) => this.shot('pas', { at, gain: 1.35, rate: 0.66 + 0.06 * Math.random() }));
    arena.on('hurt', ({ who, by, amount, cause, zone }) => {
      // Une charge fait son propre bruit (meet).
      if (cause === 'charge' || cause === 'fracas' || cause === 'pare') return;
      if (cause === 'choc') return this.crashes?.hurt(who, by, amount, zone === 'train');
      const at = spot(who);
      if (!at) return;
      const mine = who === arena.me.id;
      if (LIGHT.has(cause)) this.shot('impact', { at, gain: mine ? 1 : 0.7, rate: 0.9 + 0.2 * Math.random() });
      else if (HEAVY.has(cause)) {
        this.shot('coup', { at, gain: clamp(0.55 + amount / 60, 0.55, 1.3) });
        if (mine && amount > 25) this.mixer?.duck(0.55, 0.35, 'machine', 'monde');
      }
    });
    arena.on('sort', ({ who, what }) => void (what === 'devorer' && (this.gorge = { who, at: this.mixer?.now ?? 0 })));
    arena.on('down', ({ who, by, x, z }) => {
      const f = arena.fighter(who);
      if (!f) return;
      const rate = [1.12, 1, 0.88][f.machine.plan.size - 1];
      const where = { x, y: f.machine.position.y, z };
      // Avalée vivante : elle n'explose pas pareil, on l'entend descendre.
      const eaten = this.gorge?.who === who && (this.mixer?.now ?? 0) - this.gorge.at < 2.5;
      this.shot('destruction', { at: where, rate, gain: eaten ? 0.6 : 1 });
      if (eaten) this.shot('devore', { at: where, rate, delay: 0.12 });
      if (who === arena.me.id) {
        this.mixer?.duck(0.25, 2.5, 'machine', 'monde');
        this.music?.cue('mort');
      } else if (by === arena.me.id) this.music?.cue('proie');
    });
    // Annoncé d'abord : le coup part quand l'obus part.
    arena.on('shell', ({ from: [x, y, z], warn, radius }) => {
      const at = { x, y, z };
      this.shot('canon', { at, delay: warn, rate: clamp(1.25 - radius * 0.03, 0.7, 1.15) });
      // Le premier obus d'une bordée part presque sans prévenir : c'est à ça qu'on la reconnaît.
      if (warn > 0 && warn < 0.1) this.shot('bordee', { at, delay: warn, rate: clamp(1.22 - radius * 0.035, 0.75, 1.15) });
    });
    // L'abordage : on s'amarre, on se bat, quelqu'un se rend.
    const mine = (by: number, who: number) => by === arena.me.id || who === arena.me.id;
    arena.on('amarre', ({ by, who, far }) => void (mine(by, who) && !far && this.music?.cue('amarre')));
    arena.on('reddition', ({ by, who, won }) => void (mine(by, who) && this.music?.cue(won === (by === arena.me.id) ? 'prise' : 'repousse')));
    arena.on('wound', ({ unit, by, heavy, boot }) => {
      const u = this.aboard && this.units.find(unit);
      if (u) this.fray?.wound({ x: u.p.x, y: u.p.y, z: u.p.z }, { boot: !!boot, heavy, mine: by === arena.me.id });
    });
    arena.on('chute', ({ unit }) => {
      const u = this.aboard && this.units.find(unit);
      if (u) this.shot('tombe', { at: { x: u.p.x, y: u.p.y, z: u.p.z }, delay: 0.25 });
    });
    arena.on('reborn', ({ who }) => who === arena.me.id && this.shot('allumage'));
    arena.on('split', ({ who }) => this.shot('fente', { at: spot(who) }));
    arena.on('broken', ({ who }) => this.shot('casse', { at: spot(who) }));
    arena.on('frenzy', ({ who }) => this.shot('emballement', { at: spot(who) }));
    arena.on('robbed', ({ who }) => this.shot('arrache', { at: spot(who) }));
    arena.on('taken', ({ key }) => {
      if (!key.startsWith('ruin:')) return;
      const ruin = this.combat.stage.terrain.topples[Number(key.slice(5))]?.obstacle;
      if (ruin && this.primed) this.shot('ecroulement', { at: { x: ruin.x, y: 0, z: ruin.z }, gain: 0.8, rate: 1.15 });
    });
    arena.on('crack', ({ b, step, at }) => {
      const building = this.buildings.list[b];
      const { time } = this.combat.stage;
      // Ce qu'un arrivant apprend du passé ne fait pas de bruit.
      if (!building || Math.abs(time - at) > 1.5) return;
      const where = { x: building.at.x, y: building.at.y + building.model.tall * 0.4, z: building.at.z };
      this.shot('fissure', { at: where, gain: 0.7 + 0.1 * step });
      const last = step >= 8;
      if (step !== 4 && step !== 6 && !last) return;
      // Le grincement tient pile jusqu'à la chute : quand il se tait, il est trop tard.
      const wait = Math.max(0.6, (last ? building.last : building.warn) - (time - at));
      this.shot('grincement', { at: where, gain: last ? 1.25 : 1, rate: 3.2 / wait });
      this.mixer?.duck(0.6, wait, 'machine');
      if (last) this.shot('ecroulement', { at: where, delay: wait, gain: 0.8 + 0.15 * building.size });
    });
  }
}
