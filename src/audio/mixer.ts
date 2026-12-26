import type { Bank } from './bank';
import { BOW, BUSES, ECHO, FADERS, gainOf, MIX, ROLL, VOICES, type Bus, type ShotId } from './mix';
import type { SoundId } from './recipes';

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** Un son d'un coup, tant qu'il dure. */
export interface Voice {
  id: ShotId;
  source: AudioBufferSourceNode;
  gain: GainNode;
  nodes: AudioNode[];
  /** Ce qu'il vaut quand il faut en sacrifier un. */
  worth: number;
  ends: number;
}

/** Un bouton qui glisse vers sa valeur. Rien n'est écrit tant qu'on n'a pas bougé pour de vrai : c'est ce qui coûte. */
class Knob {
  private last = NaN;
  constructor(private param: AudioParam, private ease: number, private step: number) {}
  to(v: number, now: number, ease = this.ease) {
    if (Math.abs(v - this.last) <= Math.max(1e-4, Math.abs(this.last) * this.step) && !(v === 0 && this.last !== 0)) return;
    this.last = v;
    this.param.setTargetAtTime(v, now, ease);
  }
}

/** Une boucle qu'on ouvre et qu'on ferme sans couture. Fermée depuis un moment, elle ne coûte plus rien. */
export class Loop {
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private volume!: Knob;
  private pitch!: Knob;
  private id: SoundId | null = null;
  private quiet = 0;

  constructor(private mixer: Mixer, private out: AudioNode, private ease = 0.12) {}

  /** `level` : force, 1 à fond ; `rate` : vitesse de lecture. À appeler à chaque pas. */
  set(id: SoundId, level: number, rate: number, dt: number) {
    const now = this.mixer.now;
    if (this.id !== id && this.id) this.stop();
    if (level < 0.002) {
      if (!this.source) return;
      this.volume.to(0, now);
      if ((this.quiet += dt) > 1) this.stop();
      return;
    }
    this.quiet = 0;
    if (!this.source && !this.start(id)) return;
    this.volume.to(level, now);
    this.pitch.to(rate, now);
  }

  private start(id: SoundId) {
    const { ctx, bank } = this.mixer;
    const buffer = bank.get(id, 0);
    if (!buffer) return false;
    this.id = id;
    this.source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    this.gain = new GainNode(ctx, { gain: 0 });
    this.source.connect(this.gain).connect(this.out);
    this.volume = new Knob(this.gain.gain, this.ease, 0.02);
    this.pitch = new Knob(this.source.playbackRate, 0.09, 0.006);
    this.source.start(this.mixer.now, Math.random() * buffer.duration);
    return true;
  }

  stop() {
    const { source, gain } = this;
    [this.source, this.gain, this.id, this.quiet] = [null, null, null, 0];
    if (!source || !gain) return;
    const { now } = this.mixer;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.05);
    source.stop(now + 0.4);
    source.onended = () => gain.disconnect();
  }
}

/** Une place dans l'espace : étouffée par la distance, à gauche ou à droite. */
export class Spot {
  readonly in: BiquadFilterNode;
  private pan: StereoPannerNode;
  private gain: GainNode;
  private dull: Knob;
  private side: Knob;
  private near: Knob;

  constructor(private mixer: Mixer, bus: Bus) {
    const { ctx } = mixer;
    this.in = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 4000, Q: 0.3 });
    this.pan = new StereoPannerNode(ctx);
    this.gain = new GainNode(ctx, { gain: 0 });
    this.in.connect(this.pan).connect(this.gain).connect(mixer.bus(bus));
    this.dull = new Knob(this.in.frequency, 0.15, 0.04);
    this.side = new Knob(this.pan.pan, 0.12, 0.03);
    this.near = new Knob(this.gain.gain, 0.12, 0.02);
  }

  /** `far` : portée ; `open` : jusqu'où il chante, en Hz, tout près. */
  place(at: Point, far: number, open = 9000, level = 1) {
    const { mixer } = this;
    const { gain, cut, pan } = mixer.hear(at, far);
    this.near.to(gain * level, mixer.now);
    this.dull.to(Math.min(open, cut), mixer.now);
    this.side.to(pan, mixer.now);
  }

  free() {
    for (const n of [this.in, this.pan, this.gain]) n.disconnect();
  }
}

/**
 * La table de mélange. Elle ne sait rien du jeu : une oreille, des voix, des tranches, un plafond.
 * Marche sur n'importe quel contexte, même hors ligne : c'est comme ça qu'on la mesure.
 */
export class Mixer {
  readonly live: Voice[] = [];
  private buses = new Map<Bus, GainNode>();
  private ducks = new Map<Bus, number>();
  /** Ce que la situation laisse à chaque tranche : sur un pont, on est loin des moteurs. */
  private trims = new Map<Bus, number>();
  private echo!: { send: Knob; again: Knob; cut: Knob };
  private master: GainNode;
  /** Le réglage « Musique » du joueur. */
  private tunes: GainNode;
  /** Le réglage « Bruitages » : tout sauf la musique. */
  private noises: GainNode;
  private veil: BiquadFilterNode;
  private veiled: Knob;
  private last = new Map<ShotId, number>();
  /** L'oreille, et sa droite. */
  private ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  /** Sons refusés ou coupés faute de place, pour les essais. */
  dropped = 0;

  constructor(readonly ctx: BaseAudioContext, readonly bank: Bank) {
    this.veil = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 16000, Q: 0.4 });
    this.veiled = new Knob(this.veil.frequency, 0.12, 0.03);
    this.master = new GainNode(ctx, { gain: 0 });
    // Le limiteur retient les pics ; l'arrondi derrière lui garantit que rien ne dépasse, quoi qu'il arrive.
    const limit = new DynamicsCompressorNode(ctx, { threshold: -9, knee: 8, ratio: 14, attack: 0.003, release: 0.18 });
    const round = new WaveShaperNode(ctx, { curve: ceiling() });
    this.noises = new GainNode(ctx, { gain: 0 });
    this.veil.connect(this.noises).connect(this.master).connect(limit).connect(round).connect(ctx.destination);
    this.tunes = new GainNode(ctx, { gain: 0 });
    this.tunes.connect(this.master);
    for (const name of BUSES) {
      const node = new GainNode(ctx, { gain: gainOf(FADERS[name]) });
      // Sous le sable, le monde s'étouffe ; l'écran et les alertes restent nets.
      node.connect(name === 'musique' ? this.tunes : name === 'ecran' || name === 'alerte' ? this.noises : this.veil);
      this.buses.set(name, node);
    }
    this.hills();
  }

  /**
   * Ce que le relief renvoie des gros coups. Trois retours à des distances sans rapport, qui se renvoient la balle :
   * dans le sable on n'en entend qu'une rumeur, dans la faille on compte les coups.
   */
  private hills() {
    const { ctx } = this;
    const send = new GainNode(ctx, { gain: 0 });
    const cut = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 850, Q: 0.3 });
    // Le grave ne revient pas : sinon tout devient boue.
    const thin = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 110, Q: 0.4 });
    const again = new GainNode(ctx, { gain: 0 });
    for (const name of ['combat', 'choc'] as const) this.bus(name).connect(send);
    send.connect(cut).connect(thin);
    for (const [time, side, k] of [[0.29, -0.7, 0.8], [0.47, 0.75, 0.65], [0.71, -0.15, 0.5]]) {
      const delay = new DelayNode(ctx, { delayTime: time, maxDelayTime: 1 });
      thin.connect(delay);
      delay.connect(new GainNode(ctx, { gain: k })).connect(new StereoPannerNode(ctx, { pan: side })).connect(this.veil);
      delay.connect(again);
    }
    again.connect(cut);
    // Trois chemins se rajoutent : ensemble, ils ne rendent jamais plus de la moitié, sinon la faille chante toute seule.
    this.echo = { send: new Knob(send.gain, 0.8, 0.02), again: new Knob(again.gain, 0.8, 0.02), cut: new Knob(cut.frequency, 0.8, 0.02) };
    this.around('');
  }

  /** L'endroit où l'on est, pour l'écho. */
  around(zone: string) {
    const [send, again, cut] = ECHO[zone] ?? ECHO[''];
    this.echo.send.to(send, this.now);
    this.echo.again.to(again / 3, this.now);
    this.echo.cut.to(cut, this.now);
  }

  /** Ce qu'une tranche vaut en ce moment, hors des coups. */
  private full(name: Bus) {
    return gainOf(FADERS[name]) * (this.trims.get(name) ?? 1);
  }
  /** Éloigne ou rapproche toute une tranche, tant que dure la situation. */
  trim(name: Bus, share: number) {
    if ((this.trims.get(name) ?? 1) === share) return;
    this.trims.set(name, share);
    if (!this.held && (this.ducks.get(name) ?? 0) < this.now) this.bus(name).gain.setTargetAtTime(this.full(name), this.now, 0.4);
  }
  private held = false;

  get now() {
    return this.ctx.currentTime;
  }

  bus(name: Bus) {
    return this.buses.get(name)!;
  }

  /** Volume général, de 0 à 1. Au carré : c'est comme ça que l'oreille compte. */
  level(v: number) {
    this.master.gain.setTargetAtTime(v * v * 0.75, this.now, 0.03);
  }

  /** Le volume de la musique, à part, de 0 à 1. */
  tune(v: number) {
    this.tunes.gain.setTargetAtTime(v * v * 2, this.now, 0.05);
  }

  /** Les bruitages, à part, de 0 à 1. */
  sounds(v: number) {
    this.noises.gain.setTargetAtTime(v * v * 2, this.now, 0.05);
  }

  /** En pause, tout se tait sauf l'écran et un fond de musique : on entend encore ses deux réglages. */
  still(on: boolean) {
    this.held = on;
    for (const [name, node] of this.buses) if (name !== 'ecran') node.gain.setTargetAtTime(on ? (name === 'musique' ? 0.55 : 0) : this.full(name), this.now, 0.08);
  }

  /** Étouffe le monde ; 1 : grand ouvert, 0 : sous terre. */
  muffle(open: number) {
    this.veiled.to(500 * 32 ** open, this.now);
  }

  listen(x: number, y: number, z: number, rx: number, rz: number) {
    Object.assign(this.ear, { x, y, z, rx, rz });
  }

  /** D'où l'on écoute. */
  get where(): Point {
    return this.ear;
  }

  distance(at: Point) {
    const { ear } = this;
    return Math.hypot(at.x - ear.x, (at.y - ear.y) * 0.6, at.z - ear.z);
  }

  /** Ce que l'oreille reçoit d'ici. Sans portée, le son est dans la tête. */
  hear(at: Point | null, far: number) {
    if (!at || !far) return { gain: 1, cut: 12000, pan: 0, d: 0 };
    const { ear } = this;
    const d = this.distance(at);
    // Tout près, on ne passe pas brutalement d'une oreille à l'autre.
    const pan = (((at.x - ear.x) * ear.rx + (at.z - ear.z) * ear.rz) / (d + 22)) * 0.8;
    return { gain: 1 / (1 + (d / far) ** 2), cut: Math.max(450, 12000 / (1 + (d / 95) ** 1.7)), pan, d };
  }

  /** Joue un son une fois. `at` : où ; `gain` : force en plus ; `delay` : secondes d'attente. */
  play(id: ShotId, { at = null as Point | null, gain = 1, rate = 1, delay = 0, v = undefined as number | undefined } = {}): Voice | null {
    const { bus, db, far, rank, most, gap } = MIX[id];
    const { ctx, live, now } = this;
    const ear = this.hear(at, far);
    // De loin, l'air a mangé ce qui claque : il reste une poussée, et le sol qui la fait rouler.
    const roll = ROLL[id];
    if (roll && ear.d > 60) this.play('tonnerre', { at, gain: roll * gain * Math.min(1, (ear.d - 60) / 110), rate: 0.86 + 0.3 * Math.random(), delay });
    const level = gainOf(db) * gain * ear.gain;
    // Trop loin pour qu'on l'entende : autant ne rien allumer.
    if (level < 0.018 || now + delay - (this.last.get(id) ?? -9) < gap) return null;
    const buffer = this.bank.get(id, v);
    if (!buffer) return null;
    this.tidy();
    const worth = rank + Math.min(0.99, level * 0.5);
    const same = live.filter((o) => o.id === id);
    const spare = same.length >= most ? same : live.length >= VOICES ? live : null;
    if (spare) {
      const least = spare.reduce((a, b) => (b.worth < a.worth ? b : a));
      this.dropped++;
      if (least.worth > worth) return null;
      this.hush(least);
    }
    this.last.set(id, now + delay);
    // Un gros coup tout près : la musique s'efface, puis revient.
    const bow = BOW[id];
    if (bow && ear.gain * gain > 0.3) this.duck(bow[0], bow[1] + Math.min(1, delay), 'musique');
    // Le bruit met du temps à venir de loin : l'éclair d'abord, le coup ensuite.
    const start = now + delay + (ear.d > 60 ? Math.min(1.5, (ear.d - 60) / 340) : 0);
    // Jamais deux fois le même : un cheveu plus haut ou plus fort. Sauf à l'écran et pour les alertes, qui ont leur note.
    const loose = bus === 'ecran' || bus === 'alerte' ? 0 : 1;
    const speed = rate * (1 + loose * (Math.random() - 0.5) * 0.07);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: speed });
    const node = new GainNode(ctx, { gain: level * (1 + loose * (Math.random() - 0.5) * 0.24) });
    const nodes: AudioNode[] = [source, node];
    let head: AudioNode = source;
    if (ear.d) {
      const [cut, pan] = [new BiquadFilterNode(ctx, { type: 'lowpass', frequency: ear.cut, Q: 0.3 }), new StereoPannerNode(ctx, { pan: ear.pan })];
      head = source.connect(cut).connect(pan);
      nodes.push(cut, pan);
    }
    head.connect(node).connect(this.bus(bus));
    source.start(start);
    const voice: Voice = { id, source, gain: node, nodes, worth, ends: start + buffer.duration / speed + 0.05 };
    live.push(voice);
    source.onended = () => {
      for (const n of nodes) n.disconnect();
    };
    return voice;
  }

  /** Range les voix finies. */
  private tidy() {
    const { live, now } = this;
    for (let i = live.length - 1; i >= 0; i--) if (live[i].ends < now) live.splice(i, 1);
  }

  /** Fait taire un son, sans clic. */
  hush(v: Voice, fade = 0.012) {
    const i = this.live.indexOf(v);
    if (i >= 0) this.live.splice(i, 1);
    v.gain.gain.setTargetAtTime(0, this.now, fade);
    v.source.stop(this.now + fade * 7);
  }

  /** Baisse les autres tranches un instant, pour qu'un son important passe devant. `share` : ce qu'il en reste. */
  duck(share: number, seconds: number, ...names: Bus[]) {
    this.hollow(share, seconds, 0.04, 0.35, ...names);
  }

  /** Pareil, mais on choisit en combien de temps ça tombe et en combien ça revient : un choc veut un trou net. */
  hollow(share: number, seconds: number, fall: number, back: number, ...names: Bus[]) {
    const { now } = this;
    for (const name of names) {
      const until = this.ducks.get(name) ?? 0;
      // Déjà baissé pour plus longtemps : seul un trou bien plus profond passe devant, et il ne rend rien avant l'heure.
      if (until > now + seconds && fall > 0.02) continue;
      const end = Math.max(until, now + seconds);
      this.ducks.set(name, end);
      const { gain } = this.bus(name);
      const full = this.full(name);
      gain.cancelScheduledValues(now);
      gain.setTargetAtTime(full * share, now, fall);
      gain.setTargetAtTime(full, end, back);
    }
  }

  /** Tout s'arrête : la partie recommence. */
  clear() {
    for (const v of [...this.live]) this.hush(v, 0.04);
    this.last.clear();
  }
}

/** Droit jusqu'à 0,6, puis ça s'arrondit sans jamais dépasser 0,97. */
function ceiling() {
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024 - 1);
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.37 * Math.tanh((a - 0.6) / 0.37));
  }
  return curve;
}
