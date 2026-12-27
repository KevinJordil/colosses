import type { Instrument } from './instruments';
import { pick, type Rng } from '../random';

/**
 * La partition. Elle s'écrit au fur et à mesure, mesure par mesure, selon ce qui se passe : aucune boucle ne tourne.
 * Ré phrygien, 66 à la noire. Le demi-ton ré – mi bémol fait tout : c'est le motif, le riff, et la dernière cadence.
 * Que du calcul : ni horloge, ni navigateur, donc ça se relit et ça se mesure.
 */
export const TEMPO = 66;
/** Secondes par temps, et temps par mesure. */
export const BEAT = 60 / TEMPO;
export const BEATS = 4;

/** Une note : quand (en temps, depuis le début de la mesure), quoi, à quelle force, combien de temps. */
export interface Hit {
  at: number;
  on: Instrument;
  note: number;
  force: number;
  long: number;
  /** De -1, tout à gauche, à 1. */
  side?: number;
  /** Temps pour monter, quand ça se tient. */
  rise?: number;
}
type Bar = Hit[];

export type Place = 'accueil' | 'calme' | 'danger' | 'combat' | 'abordage' | 'tempete' | 'mort' | 'rien';
/** Ce que le jeu dit à la musique. */
export interface Mood {
  place: Place;
  /** De 0 à 1 : à quel point ça chauffe. */
  heat: number;
  /** De 0 à 1 : où en est le mur de tempête. */
  push: number;
}
export type Cue = 'depart' | 'taille' | 'proie' | 'mort' | 'victoire' | 'defaite' | 'amarre' | 'prise' | 'repousse';

// --- Les notes

const SCALE = [0, 1, 3, 5, 7, 8, 10];
/** Le degré `n` de la gamme, 0 étant le ré du milieu du grave (50). */
const deg = (n: number) => 50 + 12 * Math.floor(n / 7) + SCALE[((n % 7) + 7) % 7];
/** La basse d'un accord, sur la corde la plus grave qui la porte. */
const low = (root: number) => deg(root - 7) - (deg(root - 7) > 46 ? 12 : 0);
/** Un air : degré et durée en croches ; `null` se tait. */
type Air = [number | null, number][];

/** Le thème. La cellule de départ, longue – brève – deux qui balancent, revient partout. */
const THEME: Air[] = [
  [[0, 3], [1, 1], [2, 2], [1, 2]], [[0, 4], [-3, 4]], [[0, 3], [1, 1], [2, 2], [4, 2]], [[3, 2], [2, 2], [1, 4]],
  [[-1, 3], [0, 1], [1, 2], [0, 2]], [[-1, 4], [-4, 4]], [[1, 3], [2, 1], [1, 2], [-1, 2]], [[0, 8]],
];
const REPLY: Air[] = [
  [[2, 4], [1, 2], [0, 2]], [[0, 6], [-2, 2]], [[-2, 3], [-1, 1], [0, 4]], [[3, 6], [1, 2]],
  [[1, 3], [2, 1], [1, 2], [-1, 2]], [[1, 4], [-2, 4]], [[0, 3], [1, 1], [0, 4]], [[null, 8]],
];
const CRY: Air[] = [
  [[4, 3], [5, 1], [4, 2], [2, 2]], [[2, 4], [0, 4]], [[3, 3], [4, 1], [3, 4]], [[1, 6], [2, 2]],
  [[4, 3], [5, 1], [4, 2], [2, 2]], [[2, 3], [4, 1], [6, 4]], [[6, 2], [5, 2], [3, 4]], [[4, 4], [0, 4]],
];
/** Les accords sous chaque air : le degré de leur basse, un par mesure. */
const UNDER = { theme: [0, 0, 0, 1, 6, 6, 1, 0], reply: [5, 5, 3, 3, 6, 1, 0, 0], cry: [0, 5, 3, 1, 0, 2, 6, 0] };
const AIRS = { theme: THEME, reply: REPLY, cry: CRY };
type Strain = keyof typeof AIRS;

// --- Le riff : une lettre par corde grave. Majuscule, ça sonne ; minuscule, étouffé ; le chiffre compte les doubles croches.
const STRING: Record<string, number> = { A: 33, B: 34, C: 36, D: 38, E: 39, F: 41, G: 43 };
const RIFFS = [
  ['D3 d d2 d E3 d d F2 E2', 'D3 d d2 d C3 d B5', 'D3 d d2 d E3 d d F2 E2', 'D3 d d2 d F3 d E5', 'D3 d d2 d E3 d d F2 E2', 'D3 d d2 d C3 d B5', 'E3 e e2 e C3 c c B2 C2', 'D12 d d d2'],
  ['d2 d d d2 d d d2 d d E2 d2', 'd2 d d d2 d d F2 E2 C4', 'd2 d d d2 d d d2 d d E2 d2', 'D4 -2 d d E4 F4', 'c2 c c c2 c c c2 c c E2 c2', 'b2 b b b2 b b B2 C2 E4', 'd2 d d d2 d d d2 d d E2 d2', 'D8 E4 C4'],
  ['D6 d d E6 d2', 'C6 c c B6 b2', 'D6 d d F4 E4', 'D12 d d d d', 'D6 d d E6 d2', 'C6 c c B6 b2', 'E6 e e C6 c2', 'D16'],
];
const KICKS = ['x.....x.x.x.....', 'x..x..x.x.....x.', 'x.....xxx.....x.'];

// --- L'abordage : la même noire, mais coupée en trois. Une gigue de pont, en ré phrygien, que la vielle ne lâche jamais.
/** Ici les durées sont en tiers de temps. */
const JIGS: Record<'base' | 'haut' | 'cri', Air[]> = {
  base: [
    [[0, 2], [1, 1], [0, 2], [-1, 1], [0, 1], [1, 1], [2, 1], [1, 2], [0, 1]], [[0, 2], [1, 1], [3, 2], [2, 1], [1, 1], [2, 1], [1, 1], [0, 3]],
    [[0, 2], [1, 1], [0, 2], [-1, 1], [0, 1], [1, 1], [2, 1], [4, 2], [3, 1]], [[2, 1], [3, 1], [2, 1], [1, 2], [-1, 1], [0, 3], [0, 1], [0, 1], [0, 1]],
  ],
  haut: [
    [[4, 2], [4, 1], [5, 2], [4, 1], [3, 1], [4, 1], [3, 1], [2, 3]], [[3, 2], [3, 1], [4, 2], [3, 1], [2, 1], [3, 1], [2, 1], [1, 3]],
    [[4, 2], [4, 1], [5, 2], [4, 1], [6, 2], [5, 1], [4, 2], [2, 1]], [[1, 1], [2, 1], [3, 1], [2, 2], [1, 1], [0, 3], [1, 2], [0, 1]],
  ],
  cri: [
    [[7, 3], [8, 2], [7, 1], [5, 2], [4, 1], [5, 3]], [[4, 2], [5, 1], [4, 2], [3, 1], [1, 6]],
    [[7, 3], [8, 2], [7, 1], [6, 2], [5, 1], [4, 3]], [[3, 1], [4, 1], [3, 1], [2, 1], [3, 1], [2, 1], [1, 2], [0, 1], [0, 3]],
  ],
};
/** Où se pose la basse sous chacune : une mesure, une marche. */
const STEPS = { base: [0, 0, 6, 0], haut: [5, 3, 5, 0], cri: [0, 1, 6, 0] };

/** Une main n'est jamais une machine. */
const HUMAN = 0.012;

export class Composer {
  private pages: Bar[] = [];
  private place: Place = 'rien';
  /** Combien de pages écrites à cet endroit. */
  private turn = 0;
  private last = '';
  private voices = [45, 50, 57];

  constructor(private rng: Rng = Math.random) {}

  /** La mesure suivante. */
  bar(mood: Mood): Bar {
    if (mood.place !== this.place) {
      const from = this.place;
      this.place = mood.place;
      [this.pages, this.turn, this.last] = [[], 0, ''];
      // Au combat, la porte tombe ; quand ça se calme, on laisse d'abord respirer.
      if (mood.place === 'calme' && from !== 'rien') this.pages.push([], []);
    }
    if (!this.pages.length) {
      this.write(mood);
      this.turn++;
    }
    return (this.pages.shift() ?? []).map((h) => ({ ...h, at: Math.max(0, h.at + (this.rng() - 0.5) * HUMAN), force: h.force * (0.93 + 0.14 * this.rng()) }));
  }

  /** On repart de zéro : une autre partie commence. */
  reset() {
    [this.pages, this.place, this.turn, this.last] = [[], 'rien', 0, ''];
  }

  private write(mood: Mood) {
    switch (mood.place) {
      case 'accueil': return this.menu();
      case 'calme': return this.calm();
      case 'danger': return this.danger(mood.heat);
      case 'combat': return this.fight(mood);
      case 'abordage': return this.jig(mood.heat);
      case 'tempete': return this.storm(mood.push);
      case 'mort': return this.grave();
      default: this.pages.push([]);
    }
  }

  private odds(p: number) {
    return this.rng() < p;
  }
  /** Au hasard, mais jamais deux fois de suite la même chose. */
  private other<T extends string>(list: readonly T[]): T {
    const left = list.filter((x) => x !== this.last);
    const one = pick(this.rng, left.length ? left : list);
    this.last = one;
    return one;
  }

  // --- Des bouts qui servent partout

  /** Un air sur une mesure. `oct` : octaves au-dessus du ré grave ; `slow` : étiré. */
  private sing(air: Air, on: Instrument, force: number, oct = 0, { side = 0, slow = 1, rise = 0.12, hold = 0.96 } = {}): Bar {
    const out: Bar = [];
    let at = 0;
    for (const [n, eighths] of air) {
      const long = (eighths / 2) * slow;
      // La longue pèse, la brève passe.
      if (n !== null) out.push({ at, on, note: deg(n + 7 * oct), force: force * (eighths > 1 ? 1 : 0.86), long: long * hold, side, rise });
      at += long;
    }
    return out;
  }

  /** Un accord tenu par les cordes : chaque voix va au plus près. */
  private chord(root: number, force: number, long = BEATS, rise = 1): Bar {
    const tones = [root, root + 2, root + 4].map((n) => deg(n) % 12);
    const bass = low(root);
    const nearest = (was: number, among: number[]) => {
      for (let d = 0; d < 12; d++) for (const n of [was - d, was + d]) if (among.includes(n % 12) && n >= 44 && n <= 62) return n;
      return was;
    };
    this.voices = this.voices.map((was) => nearest(was, tones));
    // Sans sa tierce, un accord ne dit pas s'il est triste : la voix du milieu y va.
    if (!this.voices.some((n) => n % 12 === tones[1])) this.voices[1] = nearest(this.voices[1], [tones[1]]);
    const above = [...new Set(this.voices)].filter((n) => n > bass + 2);
    return [
      { at: 0, on: 'cordes', note: bass, force, long: long * 0.99, side: 0.25, rise },
      ...above.map((note, i): Hit => ({ at: 0.02 * i, on: 'cordes', note, force: force * 0.72, long: long * 0.98, side: -0.45 + 0.3 * i, rise })),
    ];
  }

  /** Des coups écrits sur seize cases : `x` fort, `o` léger. */
  private beat(on: Instrument, steps: string, force: number, note = 0, side = 0): Bar {
    return [...steps].flatMap((c, i): Bar => (c === '.' ? [] : [{ at: i / 4, on, note, force: force * (c === 'x' ? 1 : 0.55), long: 1, side }]));
  }

  /** Douze cases par mesure : le pas de la gigue. */
  private trot(on: Instrument, steps: string, force: number, note = 0, side = 0): Bar {
    return [...steps].flatMap((c, i): Bar => (c === '.' ? [] : [{ at: i / 3, on, note, force: force * (c === 'x' ? 1 : 0.55), long: 0.8, side }]));
  }
  private reel(air: Air, on: Instrument, force: number, oct = 0, side = 0): Bar {
    let at = 0;
    return air.flatMap(([n, thirds]): Bar => {
      const from = at;
      at += thirds / 3;
      // La longue s'écrase, la brève saute : c'est ça qui fait danser.
      return n === null ? [] : [{ at: from, on, note: deg(n + 7 * oct), force: force * (thirds > 1 ? 1 : 0.8), long: (thirds / 3) * (thirds > 1 ? 0.95 : 0.8), side, rise: 0.05 }];
    });
  }

  /** Une mesure de riff : deux guitares, une par oreille, jamais tout à fait ensemble, et la basse dessous. */
  private riff(text: string, force: number, bass = true): Bar {
    const out: Bar = [];
    let step = 0;
    for (const word of text.split(' ')) {
      const steps = Number(word.slice(1)) || 1;
      const string = STRING[word[0].toUpperCase()];
      if (string) {
        const open = word[0] === word[0].toUpperCase();
        const long = (steps / 4) * (open ? 0.97 : 0.8);
        const at = step / 4;
        const a = force * (step % 4 ? 0.88 : 1);
        for (const side of [-0.8, 0.8]) out.push({ at: at + (side > 0 ? 0.012 : 0), on: open ? 'accord' : 'etouffe', note: string, force: a, long, side });
        if (bass) out.push({ at, on: 'basse', note: string - 12 < 26 ? string : string - 12, force: a * 0.95, long });
      }
      step += steps;
    }
    return out;
  }

  /** Les fûts qui roulent jusqu'à la mesure d'après. */
  private roll(from: number, force: number, dense = 2): Bar {
    const out: Bar = [];
    const n = Math.round((BEATS - from) * dense);
    for (let i = 0; i < n; i++) out.push({ at: from + i / dense, on: 'fut', note: i > n / 2 ? 36 : 43, force: force * (0.45 + (0.55 * i) / n), long: 1, side: i % 2 ? 0.35 : -0.35 });
    return out;
  }

  private bell(at: number, force: number, note = 50): Hit {
    return { at, on: 'cloche', note, force, long: 6, side: -0.3 };
  }
  private hum(bars: number, force: number, on: 'bourdon' | 'souffle' = 'bourdon'): Hit {
    return { at: 0, on, note: on === 'bourdon' ? 38 : 50, force, long: bars * BEATS, side: on === 'bourdon' ? 0 : 0.4, rise: 2.5 };
  }

  /** La guitare égrène l'accord. */
  private pluck(root: number, force: number, thin = false): Bar {
    const steps: [number, number][] = thin ? [[0, low(root)], [1.5, deg(root - 3)], [2.5, deg(root)]] : [[0, low(root)], [1, deg(root - 3)], [1.5, deg(root)], [2, deg(root + 2)], [3, deg(root)], [3.5, deg(root - 3)]];
    return steps.map(([at, note], i): Hit => ({ at, on: 'baryton', note, force: force * (i ? 0.75 : 1), long: 3.4, side: -0.35 }));
  }

  // --- Les endroits

  /** L'accueil : le thème, posé, qui change de mains. Une chanson de chantier, la nuit. */
  private menu() {
    const first = ['ouverture', 'orgue', 'cordes', 'corne', 'braise'] as const;
    const kind = this.turn < first.length ? first[this.turn] : this.other(['ouverture', 'orgue', 'cordes', 'corne', 'braise', 'duo'] as const);
    const strain: Strain = { ouverture: 'theme', orgue: 'theme', cordes: 'reply', corne: 'cry', braise: 'theme', duo: this.odds(0.5) ? 'reply' : 'theme' }[kind] as Strain;
    const [airs, under] = [AIRS[strain], UNDER[strain]];
    for (let i = 0; i < 8; i++) {
      const bar: Bar = [];
      const [air, root] = [airs[i], under[i]];
      if (!i) bar.push(this.hum(8, kind === 'corne' ? 0.4 : 0.62));
      if (kind === 'ouverture') {
        if (i % 4 === 0) bar.push(this.bell(0, 0.7));
        if (i > 1) bar.push(...this.pluck(root, 0.6));
        if (i % 2 === 0) bar.push({ at: 0, on: 'pilon', note: 0, force: 0.5, long: 2 }, { at: 2.5, on: 'soupape', note: 0, force: 0.5, long: 1, side: 0.6 });
        if (i === 6) bar.push(...this.chord(root, 0.45, 8, 4));
      } else if (kind === 'orgue') {
        bar.push(...this.sing(air, 'orgue', 0.72, 0, { side: 0.2 }), ...this.chord(root, 0.5));
        if (i % 2 === 0) bar.push({ at: 0, on: 'pilon', note: 0, force: 0.55, long: 2 }, { at: 0, on: 'basse', note: deg(root - 14), force: 0.6, long: 7 });
        if (i % 2) bar.push({ at: 2, on: 'enclume', note: 0, force: 0.3, long: 2, side: 0.55 }, { at: 3, on: 'soupape', note: 0, force: 0.45, long: 1, side: -0.6 });
      } else if (kind === 'cordes') {
        bar.push(...this.sing(air, 'cordes', 0.85, 0, { side: -0.2, rise: 0.25 }), ...this.pluck(root, 0.5, true), { at: 0, on: 'basse', note: deg(root - 14), force: 0.6, long: 3.8 });
        bar.push(...this.beat('chaine', i % 2 ? '....x.......x...' : '....x.......x.o.', 0.5, 0, 0.5), { at: 0, on: 'pilon', note: 0, force: 0.55, long: 2 });
        if (i === 7) bar.push(...this.roll(2, 0.55, 2));
      } else if (kind === 'corne') {
        // Tout le chantier s'y met.
        bar.push(...this.sing(air, 'corne', 0.72), ...this.sing(air, 'orgue', 0.3, 1, { side: 0.5 }), ...this.chord(root, 0.52));
        bar.push({ at: 0, on: 'basse', note: deg(root - 14), force: 0.75, long: 1.9 }, { at: 2, on: 'basse', note: deg(root - 14), force: 0.65, long: 1.9 });
        bar.push(...this.beat('pilon', i % 2 ? 'x.....x.x.......' : 'x.......x.......', 0.7), ...this.beat('fouet', '....x.......x...', 0.42), ...this.beat('enclume', '....o.......x...', 0.32, 0, 0.5));
        if (!i) bar.push({ at: 0, on: 'fracas', note: 0, force: 0.5, long: 3 });
        if (i % 4 === 3) bar.push(...this.roll(2.5, 0.6, 4));
      } else if (kind === 'braise') {
        if (i % 4 === 0) bar.push(this.bell(0, 0.55, i ? 57 : 50));
        if (i === 0) bar.push(this.hum(8, 0.5, 'souffle'));
        if (i % 2 === 0) bar.push(...this.sing(THEME[i / 2], 'baryton', 0.7, 0, { side: -0.2, hold: 2.5 }));
        if (i === 3 || i === 7) bar.push(...this.sing(THEME[1], 'orgue', 0.3, 0, { side: 0.5 }));
      } else {
        // Deux voix qui se répondent : l'une finit, l'autre reprend.
        bar.push(...this.sing(air, i % 4 < 2 ? 'corne' : 'orgue', i % 4 < 2 ? 0.6 : 0.68, 0, { side: i % 4 < 2 ? -0.4 : 0.4 }), ...this.pluck(root, 0.5), { at: 0, on: 'basse', note: deg(root - 14), force: 0.6, long: 3.8 });
        bar.push(...this.beat('pilon', 'x...............', 0.55), ...this.beat('fut', '......o.x.......', 0.45, 36));
        if (i % 4 === 0) bar.push(this.bell(0, 0.45));
      }
      this.pages.push(bar);
    }
  }

  /** On roule : presque rien. Une phrase, puis le vent reprend la place. */
  private calm() {
    const kind = this.other(['corde', 'cloche', 'orgue', 'cordes', 'coque', 'marteau', 'basse'] as const);
    if (kind === 'corde') {
      const from = this.odds(0.6) ? 0 : 4;
      this.pages.push([...this.sing(THEME[from], 'baryton', 0.62, 0, { hold: 3, side: -0.25 }), { at: 0, on: 'basse', note: deg(UNDER.theme[from] - 14), force: 0.4, long: 7 }], this.sing(THEME[from + 1], 'baryton', 0.55, 0, { hold: 2, side: -0.25 }));
      if (this.odds(0.5)) this.pages.push(this.chord(UNDER.theme[from + 2], 0.3, 8, 3), []);
    } else if (kind === 'cloche') {
      this.pages.push([this.bell(0, 0.5), this.hum(3, 0.32)], [], [...this.chord(this.odds(0.5) ? 1 : 5, 0.3, 4, 2.5)], this.chord(0, 0.28, 5, 1.5));
    } else if (kind === 'orgue') {
      const from = this.odds(0.5) ? 2 : 0;
      this.pages.push([this.hum(4, 0.28, 'souffle')], this.sing(THEME[from], 'orgue', 0.42, 0, { side: 0.45 }), this.sing(THEME[from + 1], 'orgue', 0.36, 0, { side: 0.45 }));
    } else if (kind === 'cordes') {
      const walk = pick(this.rng, [[0, 1, 0], [0, 5, 6, 0], [0, 3, 1], [5, 6, 0]]);
      for (const root of walk) this.pages.push(this.chord(root, 0.36, 4, 1.8));
    } else if (kind === 'coque') {
      this.pages.push([this.hum(5, 0.5)], [{ at: 1, on: 'soupape', note: 0, force: 0.35, long: 1, side: 0.7 }], [{ at: 0, on: 'fut', note: 36, force: 0.35, long: 1 }, { at: 0.5, on: 'fut', note: 36, force: 0.25, long: 1 }], [{ at: 2, on: 'enclume', note: 0, force: 0.18, long: 2, side: -0.7 }]);
    } else if (kind === 'marteau') {
      // Quelqu'un travaille, quelque part.
      for (let i = 0; i < 3; i++) this.pages.push([...this.beat('pilon', 'x.......o.......', 0.34 - 0.05 * i), ...this.beat('enclume', '....x..........o', 0.2, 0, 0.6)]);
      this.pages.push(this.sing([[0, 3], [1, 1], [0, 4]], 'baryton', 0.5, 0, { hold: 3 }));
    } else {
      this.pages.push([{ at: 0, on: 'basse', note: 26, force: 0.5, long: 6 }], [{ at: 2, on: 'basse', note: 27, force: 0.45, long: 2 }], [{ at: 0, on: 'basse', note: 26, force: 0.45, long: 7 }, this.bell(2, 0.3, 57)]);
    }
    // Le silence fait partie du morceau : de onze à trente secondes.
    const rest = 3 + Math.floor(this.rng() * 6);
    for (let i = 0; i < rest; i++) this.pages.push([]);
  }

  /** Quelqu'un rôde. Un cœur de fût, une corde qui râpe, et le motif au ralenti tout en bas. */
  private danger(heat: number) {
    const lick = pick(this.rng, ['0.00..1.', '0.0.1.0.', '0..00.1.', '0.00.0-.']);
    const slow = this.turn % 3;
    for (let i = 0; i < 4; i++) {
      const bar: Bar = [];
      if (!i) bar.push(this.hum(4, 0.7));
      bar.push(...this.beat('fut', heat > 0.6 ? 'x.o.x.o.x.o.x.o.' : heat > 0.3 ? 'x.o.....x.o.....' : 'x.o.............', 0.62 + 0.25 * heat, 36));
      if (this.turn || i > 1) bar.push(...[...lick].flatMap((c, k): Bar => (c === '.' ? [] : [{ at: k / 2, on: 'archet', note: c === '1' ? 39 : c === '-' ? 36 : 38, force: (k % 4 ? 0.5 : 0.68) + 0.2 * heat, long: 0.9, side: 0.3 }])));
      if (slow === 1 && i < 3) bar.push(...([[[0, 4], [1, 4]], [[2, 4], [1, 4]], [[0, 8]]] as Air[])[i].reduce<{ at: number; out: Bar }>((s, [n, d]) => {
        s.out.push({ at: s.at, on: 'cordes', note: deg(n! - 7), force: 0.62, long: d / 2, side: -0.3, rise: 0.5 });
        return { at: s.at + d / 2, out: s.out };
      }, { at: 0, out: [] }).out);
      if (slow === 2 && i % 2 === 0) bar.push({ at: 0, on: 'cordes', note: i ? 58 : 57, force: 0.36, long: 7.6, side: -0.5, rise: 3 }, { at: 0, on: 'cordes', note: 51, force: 0.3, long: 7.6, side: 0.4, rise: 3.5 });
      if (i === 2) bar.push({ at: 2, on: 'enclume', note: 0, force: 0.36, long: 2, side: this.odds(0.5) ? 0.7 : -0.7 });
      if (i === 3) bar.push(...this.beat('chaine', '........o.o.xoxo', 0.5, 0, -0.5), ...(heat > 0.3 ? this.roll(3, 0.5, 4) : []));
      this.pages.push(bar);
    }
  }

  /** On se bat : le motif devient riff. Des pages de huit mesures, et un creux de temps en temps pour que ça retombe plus lourd. */
  private fight({ heat, push }: Mood) {
    const kind = !this.turn ? 'riff' : this.turn % 4 === 3 ? 'creux' : this.other(['riff', 'chaines', 'boiteux', 'cri'] as const);
    this.last = kind;
    if (kind === 'creux') {
      for (let i = 0; i < 4; i++) {
        const bar: Bar = [...this.beat('pilon', 'x...............', 0.85), { at: 0, on: 'basse', note: [26, 27, 24, 26][i], force: 0.8, long: 3.9 }, ...this.beat('fut', i > 1 ? 'x.o.x.o.x.o.x.o.' : 'x.o.....x.o.....', 0.6 + 0.08 * i, 36)];
        if (!i) bar.push(this.hum(4, 0.8), this.bell(0, 0.6));
        if (i === 2) bar.push({ at: 0, on: 'montee', note: 38, force: 0.75, long: 8 });
        if (i === 3) bar.push(...this.roll(2, 0.9, 4));
        this.pages.push(bar);
      }
      return;
    }
    const set = { riff: 0, chaines: 1, boiteux: 2, cri: 0 }[kind];
    for (let i = 0; i < 8; i++) {
      const bar: Bar = [];
      const end = i === 7;
      if (!i) bar.push({ at: 0, on: 'fracas', note: 0, force: 0.85, long: 3 });
      if (i === 4) bar.push({ at: 0, on: 'fracas', note: 0, force: 0.55, long: 3, side: 0.4 });
      if (kind === 'cri') {
        // La corne crie le troisième air ; dessous, on tient et on écrase.
        const root = UNDER.cry[i];
        const string = STRING['DEFGABC'[root]];
        for (const side of [-0.8, 0.8]) bar.push({ at: side > 0 ? 0.012 : 0, on: 'accord', note: string, force: 0.72, long: 2.9, side }, { at: 3 + (side > 0 ? 0.012 : 0), on: 'etouffe', note: string, force: 0.7, long: 0.4, side }, { at: 3.5, on: 'etouffe', note: string, force: 0.8, long: 0.4, side });
        bar.push({ at: 0, on: 'basse', note: string - 12 < 26 ? string : string - 12, force: 0.9, long: 3.8 }, ...this.sing(CRY[i], 'corne', 0.86));
        bar.push(...this.beat('pilon', i % 2 ? 'x.....x.......x.' : 'x..........x....', 0.95), ...this.beat('fouet', '........x.......', 0.9));
      } else {
        bar.push(...this.riff(RIFFS[set][i], 0.88));
        const kick = KICKS[(set + (i >> 2)) % KICKS.length];
        bar.push(...this.beat('pilon', kick, 0.95), ...this.beat('fouet', kind === 'boiteux' ? '........x.......' : '....x.......x...', 0.85));
        if (kind === 'chaines') bar.push(...this.beat('fut', 'o..o..o...o.o...', 0.6, 43, 0.4));
      }
      bar.push(...this.beat('chaine', heat > 0.45 ? 'x.o.x.o.x.o.x.o.' : '....x.......x...', 0.55, 0, 0.55));
      // Plus ma coque baisse, plus ça tape autour.
      if (heat > 0.6) bar.push(...this.beat('enclume', '..o...x...o...x.', 0.45, 0, -0.55));
      if (push > 0.5 && i % 4 === 0) bar.push(this.bell(0, 0.75));
      if (i % 4 === 3) bar.push(...this.roll(end ? 2.5 : 3, 0.85, 4));
      this.pages.push(bar);
    }
  }

  /**
   * L'abordage : une mesure à la fois, pour que la musique sache tout de suite qu'une porte va céder.
   * Des bottes et des bidons ; puis les guitares et les cris ; puis les gorges, et la basse qui monte d'une marche toutes les deux mesures.
   */
  private jig(heat: number) {
    const bar = this.turn % 4;
    if (!bar) this.strain = this.turn < 4 ? 'base' : heat > 0.65 ? this.other(['cri', 'haut'] as const) : heat > 0.3 ? this.other(['haut', 'base'] as const) : this.odds(0.3) ? 'haut' : 'base';
    const [warm, hot] = [heat > 0.32, heat > 0.65];
    const out: Bar = [];
    // Tout en haut, le bourdon ne reste plus en place : il pousse.
    const climb = hot ? [0, 0, 1, 1, 2, 2, 3, 3][this.turn % 8] : 0;
    const root = STEPS[this.strain][bar];
    const bass = low(root + climb) - 12 < 26 ? low(root + climb) : low(root + climb) - 12;
    // La roue tourne : une quinte qui ne s'arrête jamais, et l'air par-dessus.
    out.push({ at: 0, on: 'vielle', note: 38 + SCALE[climb], force: 0.42, long: 3.96, side: 0.15, rise: 0.08 }, { at: 0, on: 'vielle', note: 45 + (climb ? SCALE[climb] : 0), force: 0.36, long: 3.96, side: 0.15, rise: 0.08 });
    out.push(...this.reel(JIGS[this.strain][bar], 'vielle', 0.92, 0, -0.15));
    out.push(...this.trot('chien', warm ? 'x.xx.xx.xx.x' : 'x..x.xx..x.x', 0.5 + 0.2 * heat, 38, 0.2));
    out.push(...this.trot('pieds', warm ? 'x..x..x..x.o' : 'x..o..x..o..', 0.82), ...this.trot('bidon', ['..x..x..x.xx', '..x..xx.x..x', '..x..x..xxx.', 'x.xx.xx.x.xx'][bar], 0.62, bar % 2 ? 52 : 45, 0.45));
    out.push(...this.trot('chaine', '..o..o..o..o', 0.4, 0, -0.5));
    out.push({ at: 0, on: 'basse', note: bass, force: 0.75, long: 1.8 }, { at: 2, on: 'basse', note: bass, force: 0.68, long: warm ? 0.9 : 1.8 });
    if (warm) out.push({ at: 3, on: 'basse', note: bass, force: 0.6, long: 0.9 });
    // Ho ! Le premier tombe tout de suite : on sait où l'on est avant la fin de la mesure.
    if (!this.turn) out.push({ at: 0, on: 'ho', note: 50, force: 1, long: 1.5 }, { at: 0, on: 'fracas', note: 0, force: 0.55, long: 3 }, { at: 1, on: 'ho', note: 50, force: 0.8, long: 1.5, side: 0.4 });
    else if (bar === 3 || (warm && bar === 1)) out.push({ at: 3, on: 'ho', note: 50, force: warm ? 0.9 : 0.7, long: 1.5, side: bar === 3 ? -0.3 : 0.3 });
    if (warm) {
      const string = { 0: 38, 1: 39, 2: 41, 3: 43, 4: 33, 5: 34, 6: 36 }[(root + climb) % 7]!;
      for (const side of [-0.8, 0.8]) out.push({ at: side > 0 ? 0.012 : 0, on: 'accord', note: string, force: 0.5, long: 1.5, side }, ...this.trot('etouffe', '.....xx.xx.x', 0.55, string, side));
      out.push(...this.trot('pilon', bar === 3 ? 'x.....x..x.x' : 'x.....x.....', 0.8), ...this.trot('enclume', '...x.....x..', 0.34, 0, -0.6));
    }
    if (hot) {
      out.push(...this.trot('fouet', '...x.....x..', 0.62), { at: 1, on: 'ho', note: 50, force: 0.7, long: 1, side: -0.4 });
      // Les gorges tiennent la note qui monte : quand elle retombe, c'est qu'on a repris du terrain.
      for (const [note, side] of [[38, 0], [45, -0.5], [50, 0.5]]) out.push({ at: 0, on: 'choeur', note: note + SCALE[climb], force: note < 40 ? 0.5 : 0.74, long: 3.95, side, rise: 0.25 });
      if (bar === 2) out.push({ at: 0, on: 'montee', note: 38 + SCALE[climb], force: 0.55, long: 7.8 });
      if (bar === 3) out.push(...this.trot('fut', '......o.oxxx', 0.75, 43, 0.3));
    } else if (bar === 3 && warm) out.push(...this.trot('fut', '.........oxx', 0.6, 43, 0.3));
    this.pages.push(out);
  }
  private strain: keyof typeof JIGS = 'base';

  /** Le mur avance : la basse monte d'une marche à chaque page, et plus rien ne se pose. */
  private storm(push: number) {
    const step = [0, 1, 0, 2, 1, 3, 2, 4][this.turn % 8];
    const late = push > 0.85;
    const base = 26 + SCALE[step];
    for (let i = 0; i < 4; i++) {
      const bar: Bar = [{ at: 0, on: 'basse', note: base, force: 0.7, long: 3.8 }];
      if (!i) bar.push(this.hum(4, 0.8), this.hum(4, 0.7, 'souffle'));
      const strokes = push > 0.45 ? 'x.o.x.o.x.o.x.o.' : 'x.o.x...x.o.x...';
      bar.push(...this.beat('archet', strokes, 0.6 + 0.2 * push, 38 + SCALE[step], 0.3));
      if (i === 2) bar.push(...this.beat('archet', '..........o...x.', 0.6, deg(step - 6), -0.3));
      bar.push(...this.beat('fut', late ? 'x.o.x.o.x.o.x.o.' : 'x.......x.o.....', 0.7, 36), ...this.beat('pilon', late ? 'x.......x.......' : 'x...............', 0.75));
      if (this.turn % 2 === 0 && i < 2) bar.push(...this.sing(i ? [[0, 8]] : [[0, 5], [1, 3]], 'corne', 0.62 + 0.2 * push, 0, { rise: 0.5 }));
      if (this.turn % 2 === 1 && i % 2 === 0) bar.push(...this.chord(step, 0.55 + 0.2 * push, 8, 3));
      if (late ? i % 2 === 0 : !i) bar.push(this.bell(0, 0.6 + 0.2 * push));
      if (late) bar.push(...this.beat('fouet', '....o.......x...', 0.6));
      if (i === 2) bar.push({ at: 0, on: 'montee', note: 38 + SCALE[step], force: 0.5 + 0.3 * push, long: 8 });
      if (i === 3) bar.push(...this.roll(late ? 2 : 3, 0.7, 4));
      this.pages.push(bar);
    }
  }

  /** Détruit : on regarde les autres. */
  private grave() {
    const roots = pick(this.rng, [[0, 5], [0, 3], [5, 1]]);
    this.pages.push([this.bell(0, 0.55), this.hum(4, 0.5), ...this.chord(roots[0], 0.36, 8, 3)], [], this.chord(roots[1], 0.34, 8, 3), this.sing([[0, 3], [1, 1], [0, 4]], 'baryton', 0.42, 0, { hold: 3 }));
  }

  // --- Les phrases courtes, posées sur le temps qui vient

  /** `bars` : la musique d'ambiance se tait aussi longtemps. `clean` : elle s'efface tout à fait, et reprend sur une mesure neuve. */
  cue(name: Cue): { hits: Bar; bars: number; clean: boolean } {
    const hits: Bar = [];
    const put = (bar: number, ...some: Bar) => hits.push(...some.map((h) => ({ ...h, at: h.at + bar * BEATS })));
    const strum = (at: number, note: number, long: number, force = 0.85): Bar => [...[-0.8, 0.8].map((side): Hit => ({ at: at + (side > 0 ? 0.012 : 0), on: 'accord', note, force, long, side })), { at, on: 'basse', note: note - 12 < 26 ? note : note - 12, force, long }];
    const pound = (at: number, force = 0.9): Hit => ({ at, on: 'pilon', note: 0, force, long: 2 });
    const crash = (at: number, force = 0.8): Hit => ({ at, on: 'fracas', note: 0, force, long: 3 });
    switch (name) {
      case 'depart':
        put(0, pound(0, 0.8), crash(0, 0.55), ...this.sing([[0, 3], [1, 1], [0, 4]], 'corne', 0.7), this.bell(2, 0.5));
        return { hits, bars: 2, clean: true };
      case 'taille':
        // Si bémol, do, ré : trois marches, et le toit tombe sur la troisième.
        put(0, pound(0, 0.75), ...strum(0, 34, 0.95), pound(1, 0.8), ...strum(1, 36, 0.95), pound(2, 1), crash(2, 0.9), ...strum(2, 38, 4.6, 0.95));
        put(0, ...this.sing([[2, 2], [3, 2], [4, 8]], 'corne', 0.88), ...this.sing([[2, 2], [3, 2], [7, 8]], 'orgue', 0.5, 0, { side: 0.4 }), this.bell(2, 0.7, 62), this.bell(3, 0.5, 57), ...this.beat('fut', '..x...xx', 0.7, 43));
        return { hits, bars: 2, clean: false };
      case 'proie':
        put(0, pound(0), ...strum(0, 39, 0.72, 0.95), pound(0.75, 1), crash(0.75, 0.8), ...strum(0.75, 38, 3, 1), { at: 1.5, on: 'enclume', note: 0, force: 0.6, long: 1, side: 0.5 }, { at: 1.75, on: 'enclume', note: 0, force: 0.45, long: 1, side: -0.5 }, { at: 2, on: 'soupape', note: 0, force: 0.8, long: 1 });
        put(0, ...this.sing([[1, 1.5], [0, 4.5]], 'corne', 0.8));
        return { hits, bars: 1, clean: false };
      case 'mort':
        put(0, pound(0, 1), crash(0, 0.9), ...strum(0, 38, 3.8, 0.9), this.hum(3, 0.7));
        for (const [i, note] of [50, 48, 46, 45, 43, 41, 39].entries()) put(0, { at: 1 + i, on: 'cordes', note, force: 0.75 - 0.05 * i, long: i === 6 ? 4 : 1.05, side: 0, rise: 0.2 });
        put(1, this.bell(3, 0.7));
        return { hits, bars: 3, clean: true };
      case 'amarre': {
        // Les treuils tirent : quatre secondes, le cliquet s'emballe, la vielle monte, et les passerelles tombent sur le premier temps d'après.
        const click = [0, 0.67, 1.27, 1.8, 2.27, 2.67, 3, 3.25, 3.46, 3.63, 3.78, 3.9];
        put(0, pound(0, 0.85), this.hum(1, 0.6), ...click.map((at, i): Hit => ({ at, on: i % 2 ? 'chaine' : 'bidon', note: i % 2 ? 0 : 45, force: 0.45 + 0.04 * i, long: 0.5, side: i % 2 ? 0.4 : -0.3 })));
        for (const [i, note] of [38, 39, 41, 43, 45, 46, 48, 49].entries()) put(0, { at: i / 2, on: 'vielle', note, force: 0.5 + 0.06 * i, long: 0.52, side: 0, rise: 0.12 });
        put(0, { at: 0, on: 'basse', note: 26, force: 0.7, long: 3.8 }, { at: 2.5, on: 'ho', note: 50, force: 0.6, long: 1, side: 0.5 }, ...this.trot('pieds', '......x..xxx', 0.7));
        return { hits, bars: 1, clean: true };
      }
      case 'prise':
        // Trois cris, l'air qui se pose, et tout le pont qui tape du pied.
        for (const [i, at] of [0, 1, 2].entries()) put(0, { at, on: 'ho', note: 50, force: 0.85 + 0.07 * i, long: 1.5, side: [-0.4, 0.4, 0][i] }, pound(at, 0.8 + 0.1 * i));
        put(0, ...strum(0, 34, 0.95, 0.7), ...strum(1, 36, 0.95, 0.75), ...strum(2, 38, 5.6, 0.9), crash(2, 0.85), ...this.trot('pieds', 'x..x..x..x.x', 0.9));
        put(0, ...this.reel([[2, 2], [2, 1], [3, 2], [3, 1], [4, 6]], 'vielle', 0.9), ...this.reel([[2, 2], [2, 1], [3, 2], [3, 1], [4, 6]], 'corne', 0.7));
        put(1, ...this.reel([[4, 1], [3, 1], [2, 1], [1, 2], [-1, 1], [0, 6]], 'vielle', 0.85), ...this.trot('bidon', 'x.xx.xx.....', 0.6, 45, 0.4), { at: 2, on: 'ho', note: 50, force: 1, long: 1.5 }, pound(2, 1), crash(2, 0.6));
        put(1, ...[38, 45, 50].map((note, i): Hit => ({ at: 2, on: 'choeur', note, force: 0.6, long: 3.2, side: i / 2 - 0.5, rise: 0.2 })));
        return { hits, bars: 3, clean: true };
      case 'repousse':
        // La roue ralentit : l'air descend, trébuche, et le bourdon s'éteint tout seul.
        put(0, pound(0, 0.8), ...strum(0, 39, 3.6, 0.7), { at: 0, on: 'ho', note: 50, force: 0.45, long: 1 });
        for (const [at, note, long] of [[0, 51, 0.7], [0.7, 50, 0.7], [1.4, 48, 0.8], [2.2, 46, 0.9], [3.1, 45, 1.1], [4.2, 43, 1.3], [5.5, 39, 1.9], [7.4, 38, 3.2]]) put(0, { at, on: 'vielle', note, force: 0.85 - 0.06 * at, long, side: 0, rise: 0.1 });
        for (const [i, at] of [0.9, 2, 3.4, 5.2, 7.4].entries()) put(0, { at, on: 'pieds', note: 0, force: 0.7 - 0.1 * i, long: 1 }, { at: at + 0.1, on: 'chaine', note: 0, force: 0.4 - 0.05 * i, long: 1, side: 0.4 });
        put(1, this.hum(2, 0.5), this.bell(3.4, 0.5));
        return { hits, bars: 3, clean: true };
      case 'victoire': {
        const airs: Air[] = [[[2, 3], [3, 1], [2, 2], [0, 2]], [[3, 3], [4, 1], [3, 2], [6, 2]], [[4, 3], [5, 1], [4, 4]], [[4, 2], [2, 2], [1, 4]], [[0, 3], [1, 1], [2, 2], [1, 2]], [[3, 3], [4, 1], [6, 4]], [[7, 8]], [[7, 6]]];
        const roots = [5, 6, 0, 1, 5, 6, 0, 0];
        airs.forEach((air, i) => {
          const end = i > 5;
          put(i, ...this.sing(air, 'corne', 0.85), ...this.sing(air, 'orgue', 0.45, i < 6 ? 1 : 0, { side: 0.45 }));
          if (i < 7) put(i, ...strum(0, STRING['DEFGABC'[roots[i]]], end ? 7 : 3.9, end ? 0.9 : 0.66));
          if (i < 6) put(i, ...this.chord(roots[i], 0.55), ...this.beat('pilon', i % 2 ? 'x.....x.x.....x.' : 'x.......x.x.....', 0.85), ...this.beat('fouet', '....x.......x...', 0.7), ...this.beat('chaine', 'x.o.x.o.x.o.x.o.', 0.45, 0, 0.5));
          if (i === 2 || i === 5) put(i, ...this.roll(2, 0.8, 4));
        });
        // La seule tierce majeure de toute la partie.
        put(6, ...[38, 45, 54, 57].map((note, i): Hit => ({ at: 0, on: 'cordes', note, force: 0.72, long: 7.5, side: -0.5 + 0.33 * i, rise: 0.3 })), pound(0, 1), this.bell(0, 0.8), this.bell(2, 0.65), this.bell(4, 0.55), pound(4, 0.8));
        for (const i of [0, 3, 6]) put(i, crash(0, i === 6 ? 0.95 : 0.65));
        return { hits, bars: 9, clean: true };
      }
      case 'defaite':
        put(0, pound(0, 0.8), this.bell(0, 0.7), this.hum(6, 0.7), ...this.chord(0, 0.55, 4, 0.6), ...this.sing(THEME[0], 'orgue', 0.62));
        put(1, ...this.chord(0, 0.5), ...this.sing(THEME[1], 'orgue', 0.58), pound(0, 0.6));
        put(2, ...this.chord(5, 0.5), ...this.sing([[2, 4], [1, 2], [0, 2]], 'orgue', 0.55), pound(0, 0.55));
        put(3, ...this.chord(3, 0.48), ...this.sing([[0, 3], [-1, 1], [-2, 4]], 'orgue', 0.5), pound(0, 0.5));
        // Elle ne se pose pas : il manque la dernière marche.
        put(4, ...this.chord(1, 0.5, 7, 0.8), ...this.sing([[-3, 3], [-2, 1], [-3, 8]], 'baryton', 0.6, 0, { hold: 2 }), this.bell(2, 0.6), { at: 0, on: 'basse', note: 27, force: 0.6, long: 6 });
        return { hits, bars: 6, clean: true };
    }
  }
}
