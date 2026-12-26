import { reach, voice, type Instrument } from './instruments';
import { gainOf, ORCHESTRA, ROOMS } from './mix';
import type { Mixer } from './mixer';
import { BEAT, BEATS, Composer, type Cue, type Hit, type Mood, type Place } from './score';

const BAR = BEAT * BEATS;
/** Secondes d'avance : on pose les notes un peu avant l'heure, l'horloge du son fait le reste. */
const AHEAD = 0.32;
/** Notes en même temps, au plus. */
const CROWD = 34;
/** Quand ça se calme, on attend tant de secondes avant de le croire. */
const CLING: Partial<Record<Place, number>> = { combat: 7, danger: 8, tempete: 5 };
/** Ce qui l'emporte quand tout arrive en même temps. */
const RANK: Record<Place, number> = { rien: 9, accueil: 9, mort: 9, abordage: 4, combat: 3, tempete: 2, danger: 1, calme: 0 };
/** Ce qui se tait pendant une phrase courte ; les coups, eux, continuent. */
const TUNE = new Set<Instrument>(['cordes', 'archet', 'orgue', 'corne', 'baryton', 'accord', 'etouffe', 'basse', 'montee', 'fracas', 'vielle', 'chien', 'choeur']);

interface Note {
  gain: GainNode;
  source: AudioBufferSourceNode;
  on: Instrument;
  ends: number;
  force: number;
}

/**
 * L'orchestre joue. Le compositeur écrit une mesure à la fois ; ici on la pose sur l'horloge du son.
 * Un changement d'humeur n'attend que la prochaine barre : ce qui sonne finit de sonner, le reste change.
 */
export class Music {
  private composer = new Composer();
  /** Une entrée par place dans l'oreille et par distance : vingt au plus, jamais refaites. */
  private lanes = new Map<string, StereoPannerNode>();
  private rooms: GainNode[];
  private wet: ConvolverNode | null = null;
  private queue: { t: number; hit: Hit }[] = [];
  private live: Note[] = [];
  /** Début de la prochaine mesure à écrire ; NaN tant qu'on n'a pas commencé. */
  private next = NaN;
  private mood: Mood = { place: 'rien', heat: 0, push: 0 };
  /** Dernière fois qu'on a vu le jeu au moins aussi agité que la musique. */
  private felt = 0;
  /** Une phrase courte passe : les airs se taisent jusque-là. */
  private hushed = 0;
  /** Notes jouées et notes refusées, pour les essais. */
  readonly tally = { played: 0, late: 0, missing: 0, crowded: 0 };

  constructor(private mixer: Mixer) {
    const { ctx } = mixer;
    this.rooms = ROOMS.map(() => new GainNode(ctx));
    // Un creux au milieu : c'est là que vivent les tirs et les tôles.
    const dip = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 1700, Q: 0.7, gain: -3 });
    const floor = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 34, Q: 0.5 });
    dip.connect(floor).connect(mixer.bus('musique'));
    this.out = dip;
    for (const room of this.rooms) room.connect(dip);
  }
  private out: AudioNode;

  /** Le hangar, dès que l'ouvrier l'a bâti. */
  private build() {
    const { ctx, bank } = this.mixer;
    const sides = [bank.hall(0), bank.hall(1)];
    if (this.wet || !sides[0] || !sides[1]) return;
    // Le navigateur le veut à sa propre cadence.
    const n = Math.floor(sides[0].duration * ctx.sampleRate);
    const shape = new AudioBuffer({ length: n, sampleRate: ctx.sampleRate, numberOfChannels: 2 });
    sides.forEach((side, c) => {
      const [from, to] = [side!.getChannelData(0), shape.getChannelData(c)];
      const step = side!.sampleRate / ctx.sampleRate;
      const same = Math.sqrt(step);
      for (let i = 0; i < n; i++) {
        const x = i * step;
        const j = Math.floor(x);
        to[i] = (from[j] + ((from[j + 1] ?? 0) - from[j]) * (x - j)) * same;
      }
    });
    this.wet = new ConvolverNode(ctx, { buffer: shape, disableNormalization: true });
    this.wet.connect(this.out);
    this.rooms.forEach((room, i) => room.connect(new GainNode(ctx, { gain: ROOMS[i] })).connect(this.wet!));
  }

  /** À appeler à chaque image. `mood` : ce que fait le jeu ; `on` : faux si personne n'écoute. */
  tick(mood: Mood, on: boolean) {
    const { now, bank } = this.mixer;
    this.feel(mood, now);
    if (!on || !bank.note('bourdon', 0)) {
      this.next = NaN;
      this.queue.length = 0;
      return;
    }
    this.build();
    // L'image est restée figée un moment : on reprend sur une mesure neuve, sans rattraper.
    if (!(this.next > now - 0.6)) {
      this.next = now + 0.12;
      this.queue.length = 0;
    }
    while (this.next < now + AHEAD) {
      for (const hit of this.composer.bar(this.mood)) this.plan(this.next, hit);
      this.next += BAR;
    }
    this.flush(now);
  }

  /** L'humeur monte tout de suite ; elle redescend quand le calme a duré. */
  private feel(mood: Mood, now: number) {
    const { place } = this.mood;
    if (mood.place === place || RANK[mood.place] > RANK[place] || RANK[place] > 5) this.felt = now;
    else if (now - this.felt < (CLING[place] ?? 0)) {
      this.mood = { ...this.mood, push: mood.push };
      return;
    }
    this.mood = mood;
  }

  private plan(bar: number, hit: Hit) {
    const t = bar + hit.at * BEAT;
    if (t < this.hushed && TUNE.has(hit.on)) return;
    this.queue.push({ t, hit: t < this.hushed ? { ...hit, force: hit.force * 0.6 } : hit });
  }

  /** Pose ce qui arrive dans l'instant. */
  private flush(now: number) {
    const later: typeof this.queue = [];
    for (const one of this.queue) {
      if (one.t > now + AHEAD) later.push(one);
      else this.strike(one.t, one.hit, now);
    }
    this.queue = later;
  }

  private strike(t: number, { on, note, force, long, side = 0, rise = 0.1 }: Hit, now: number) {
    const { ctx, bank } = this.mixer;
    const { live, tally } = this;
    const holds = !!voice(on).loop;
    // Un coup en retard fait boiter la mesure : mieux vaut le sauter.
    if (now - t > (holds ? 1 : 0.07)) return void tally.late++;
    const { r, rate } = reach(on, note);
    const buffer = bank.note(on, r);
    if (!buffer) return void tally.missing++;
    for (let i = live.length - 1; i >= 0; i--) if (live[i].ends < now) live.splice(i, 1);
    if (live.length >= CROWD) {
      const least = live.reduce((a, b) => (b.force < a.force ? b : a));
      tally.crowded++;
      if (least.force > force) return;
      this.release(least, now, 0.03);
    }
    const start = Math.max(t, now);
    const { db, room } = ORCHESTRA[on];
    const peak = gainOf(db) * force ** 1.4;
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: holds, playbackRate: rate * (1 + (Math.random() - 0.5) * 0.003) });
    const gain = new GainNode(ctx, { gain: holds ? 0 : peak });
    source.connect(gain).connect(this.lane(side, room));
    const span = buffer.duration / rate;
    const stop = long * BEAT;
    // Que des glissades vers une valeur : on peut couper n'importe quand sans que ça claque.
    if (holds) {
      gain.gain.setValueAtTime(0, start);
      gain.gain.setTargetAtTime(peak, start, (rise * BEAT) / 3 + 0.012);
    }
    const tail = holds ? 0.16 : 0.05;
    if (holds || span > stop) gain.gain.setTargetAtTime(0, start + stop, tail);
    const ends = start + (holds || span > stop ? stop + tail * 7 : span);
    source.start(start, holds ? Math.random() * buffer.duration : 0);
    source.stop(ends);
    source.onended = () => gain.disconnect();
    live.push({ gain, source, on, ends, force });
    tally.played++;
  }

  private release(n: Note, t: number, ease: number) {
    n.gain.gain.cancelScheduledValues(t);
    n.gain.gain.setTargetAtTime(0, t, ease);
    n.source.stop(t + ease * 7);
    n.ends = Math.min(n.ends, t + ease * 7);
  }

  private lane(side: number, room: number) {
    const at = Math.round(Math.max(-1, Math.min(1, side)) * 4) / 4;
    const key = `${at}/${room}`;
    let lane = this.lanes.get(key);
    if (!lane) {
      lane = new StereoPannerNode(this.mixer.ctx, { pan: at });
      lane.connect(this.rooms[room]);
      this.lanes.set(key, lane);
    }
    return lane;
  }

  /** Une phrase courte, sur le temps qui vient. */
  cue(name: Cue) {
    const { now } = this.mixer;
    if (Number.isNaN(this.next)) return;
    const { hits, bars, clean } = this.composer.cue(name);
    // Combien de temps entiers avant la prochaine barre : on tombe sur l'un d'eux.
    const start = this.next - Math.floor((this.next - now - 0.05) / BEAT) * BEAT;
    const long = bars * BAR;
    this.queue = this.queue.filter(({ t, hit }) => t < start - 0.02 || (!clean && !TUNE.has(hit.on)));
    for (const n of this.live) if (voice(n.on).loop || n.on === 'accord') if (clean || TUNE.has(n.on)) this.release(n, start, 0.09);
    // Une phrase remplace l'autre.
    this.hushed = clean ? 0 : start + long - 0.05;
    if (clean) {
      this.next = start + long;
      this.composer.reset();
    }
    for (const hit of hits) this.queue.push({ t: start + hit.at * BEAT, hit });
    this.flush(now);
  }

  /** Une autre partie : ce qui jouait s'éteint, et on repart à la prochaine mesure. */
  clear() {
    const { now } = this.mixer;
    for (const n of this.live) this.release(n, now, 0.25);
    this.queue.length = 0;
    this.composer.reset();
    [this.next, this.hushed, this.mood] = [NaN, 0, { place: 'rien', heat: 0, push: 0 }];
  }

  /** Où elle en est, pour les essais. */
  get where() {
    return { ...this.mood, live: this.live.length, waiting: this.queue.length, next: this.next };
  }
}
