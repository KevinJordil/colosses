import { seeded, wobble, type Rng } from '../random';

/** Échantillons par seconde. Rien d'utile au-dessus de 12 kHz : ce serait surtout fatigant. */
export const SR = 32000;
type Curve = number | ((k: number) => number);
const at = (c: Curve, k: number) => (typeof c === 'number' ? c : c(k));

/** Un mode d'une chose qui vibre : fréquence, secondes pour s'éteindre, force. */
export type Mode = [number, number, number];

/** Rapports des modes d'une tôle : ça sonne ferraille, jamais musique. */
const PLATE = [1, 1.73, 2.33, 2.92, 3.86, 4.72, 5.43, 6.8];

/**
 * Une bande de son qu'on grave point par point. Fonctions pures : aucune horloge, aucun navigateur,
 * donc ça tourne dans un ouvrier et ça se mesure.
 * `loop` : la fin se raccorde au début ; ce qui dépasse revient au départ, et les filtres tournent deux fois pour s'établir.
 */
export class Tape {
  readonly data: Float32Array<ArrayBuffer>;
  readonly rng: Rng;

  constructor(readonly long: number, seed: number, readonly loop = false) {
    // Un nombre pair : on peut en garder un point sur deux sans casser le raccord.
    this.data = new Float32Array(Math.round((long * SR) / 2) * 2);
    this.rng = seeded(seed);
  }

  /** Autour de 1, à `share` près. */
  about(share: number) {
    return 1 + wobble(this.rng) * share;
  }

  private put(i: number, v: number) {
    const { data, loop } = this;
    if (i < data.length) data[i] += v;
    else if (loop) data[i % data.length] += v;
  }

  /** Une note qui s'éteint. `bend` : de combien elle part au-dessus, en parts, avant de se poser. */
  ring(t: number, f: number, amp: number, fade: number, bend = 0) {
    const start = Math.round(t * SR);
    const n = Math.min(Math.round(fade * SR * 1.15), this.loop ? this.data.length : this.data.length - start);
    const drop = Math.exp(-6.9 / (fade * SR));
    let level = amp;
    const ease = Math.exp(-32 / (0.03 * SR));
    let up = bend;
    // Une aiguille qui tourne : bien moins cher que de recalculer son sinus à chaque point.
    let [c, s, dc, ds] = [1, 0, 1, 0];
    for (let i = 0; i < n; i++) {
      if (!(i & 31)) {
        if (up > 1e-4 || !i) {
          const turn = (2 * Math.PI * f * (1 + up)) / SR;
          [dc, ds] = [Math.cos(turn), Math.sin(turn)];
        }
        up *= ease;
      }
      // Deux millièmes de seconde pour monter : sinon, on entendrait un clic.
      const edge = i < 60 ? i / 60 : n - i < 200 ? (n - i) / 200 : 1;
      this.put(start + i, s * level * edge);
      const next = c * dc - s * ds;
      s = s * dc + c * ds;
      c = next;
      level *= drop;
    }
    return this;
  }

  /** Une tôle frappée. Les modes hauts s'éteignent plus vite ; `dull` de 0 (franc) à 1 (sourd). */
  plate(t: number, f: number, amp: number, fade: number, dull = 0.4, modes = 7) {
    for (let i = 0; i < modes; i++) {
      const ratio = PLATE[i] * this.about(0.05);
      if (f * ratio > 9000) break;
      this.ring(t, f * ratio, (amp * this.about(0.3)) / ratio ** (0.35 + dull), fade / ratio ** 0.75);
    }
    return this;
  }

  /** Du souffle filtré. `amp`, `f` : fixes, ou courbes de 0 à 1 sur la durée. */
  noise(o: { at?: number; long?: number; amp: Curve; kind?: 'low' | 'band' | 'high'; f: Curve; q?: number }) {
    const { at: t = 0, long = this.long, amp, kind = 'band', f, q = 0.8 } = o;
    const [start, n] = [Math.round(t * SR), Math.round(long * SR)];
    const whole = this.loop && n >= this.data.length;
    const [grain, damp] = [new Float32Array(n), 1 / q];
    for (let i = 0; i < n; i++) grain[i] = wobble(this.rng);
    let [s1, s2, g, a1, a2, a3] = [0, 0, 0, 0, 0, 0];
    // La force se lit tous les huit points ; entre deux, on va tout droit.
    let [force, climb] = [0, 0];
    for (let pass = whole ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) {
      if (!(i & 31) && (typeof f !== 'number' || !i)) {
        g = Math.tan((Math.PI * Math.min(at(f, i / n), SR * 0.45)) / SR);
        a1 = 1 / (1 + g * (g + damp));
        a2 = g * a1;
        a3 = g * a2;
      }
      if (!(i & 7)) {
        force = at(amp, i / n);
        climb = (at(amp, Math.min(1, (i + 8) / n)) - force) / 8;
      } else force += climb;
      const v3 = grain[i] - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      if (!pass) continue;
      const out = kind === 'low' ? v2 : kind === 'band' ? v1 * damp : grain[i] - damp * v1 - v2;
      this.put(start + i, out * force * (whole ? 1 : i < 60 ? i / 60 : n - i < 200 ? (n - i) / 200 : 1));
    }
    return this;
  }

  /** Une bouffée : elle monte en `up` secondes, puis tombe. */
  puff(t: number, amp: number, up: number, fade: number, f: number, q = 0.8, kind: 'low' | 'band' | 'high' = 'band') {
    const long = up + fade;
    return this.noise({ at: t, long, f, q, kind, amp: (k) => (k * long < up ? (k * long) / up : Math.exp((-6 * (k * long - up)) / fade)) * amp });
  }

  /**
   * Du métal qui frotte : il colle, il lâche, il colle. Chaque secousse réveille ce qui vibre autour.
   * Lent, ça grince ; rapide, ça hurle.
   */
  rub(o: { at?: number; long?: number; rate: Curve; amp: Curve; modes: Mode[]; rough?: number }) {
    const { at: t = 0, long = this.long, rate, amp, modes, rough = 0.5 } = o;
    const [start, n] = [Math.round(t * SR), Math.round(long * SR)];
    const whole = this.loop && n >= this.data.length;
    const push = new Float32Array(n);
    for (let i = 0, next = 0; i < n; i++) {
      if (i < next) continue;
      const k = i / n;
      push[i] = at(amp, k) * this.about(rough);
      next = i + (SR / Math.max(1, at(rate, k))) * this.about(rough * 0.5);
    }
    // Ce qui vibre encore quand le frottement cesse a le droit de finir.
    const tail = whole ? 0 : Math.round(Math.max(...modes.map(([, fade]) => fade)) * SR);
    for (const [f, fade, force] of modes) {
      const r = Math.exp(-6.9 / (fade * SR));
      const [b1, b2] = [2 * r * Math.cos((2 * Math.PI * f) / SR), -r * r];
      const gain = force * Math.sin((2 * Math.PI * f) / SR) * 1.6;
      let [y1, y2] = [0, 0];
      for (let pass = whole ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n + tail; i++) {
        const y = b1 * y1 + b2 * y2 + (i < n ? push[i] * gain : 0);
        y2 = y1;
        y1 = y;
        if (pass) this.put(start + i, y);
      }
    }
    return this;
  }

  /** Un corps qui répond : le son d'origine, plus ce que chaque creux de la caisse renvoie. `peaks` : fréquence, finesse, force. */
  body(dry: number, peaks: [number, number, number][]) {
    const { data, loop } = this;
    const out = data.map((v) => v * dry);
    for (const [f, q, force] of peaks) {
      const g = Math.tan((Math.PI * f) / SR);
      const a1 = 1 / (1 + g * (g + 1 / q));
      let [s1, s2] = [0, 0];
      for (let pass = loop ? 0 : 1; pass < 2; pass++) for (let i = 0; i < data.length; i++) {
        const v3 = data[i] - s2;
        const v1 = a1 * (s1 + g * v3);
        const v2 = s2 + g * v1;
        s1 = 2 * v1 - s1;
        s2 = 2 * v2 - s2;
        if (pass) out[i] += (v1 / q) * force;
      }
    }
    data.set(out);
    return this;
  }

  /**
   * Une corde pincée : ce que le doigt y a mis tourne en rond et s'use à chaque tour.
   * `fade` : secondes pour s'éteindre ; `dull` de 0 à 0,5 : les aigus meurent plus vite ; `pick` : où on la pince.
   */
  pluck(t: number, f: number, amp: number, { fade = 4, dull = 0.3, pick = 0.17, soft = 2600, long = this.long - t } = {}) {
    const n = Math.min(Math.round(long * SR), this.data.length - Math.round(t * SR));
    const span = SR / f - dull;
    const [whole, part] = [Math.floor(span), span - Math.floor(span)];
    const line = new Float32Array(whole + 1);
    const smooth = 1 - Math.exp((-2 * Math.PI * soft) / SR);
    // Le doigt tire la corde en triangle puis la lâche : un bord raide de chaque côté, et un peu de saleté.
    const edge = Math.max(2, Math.round(pick * line.length));
    let low = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < line.length; i++) {
      low += ((i < edge ? 1 / pick : -1 / (1 - pick)) * (1 + 0.25 * wobble(this.rng)) - low) * smooth;
      if (pass) line[i] = low;
    }
    let mean = 0;
    for (const v of line) mean += v / line.length;
    for (let i = 0; i < line.length; i++) line[i] -= mean;
    let top = 1e-6;
    for (const v of line) top = Math.max(top, Math.abs(v));
    const keep = Math.exp(-6.9 / (fade * f));
    const at0 = Math.round(t * SR);
    let [i, before] = [0, 0];
    for (let k = 0; k < n; k++) {
      const [a, b] = [line[i], line[(i + 1) % line.length]];
      const here = a + (b - a) * (1 - part);
      const v = keep * (here * (1 - dull) + before * dull);
      before = here;
      line[i] = v;
      if (++i === line.length) i = 0;
      this.put(at0 + k, ((v * amp) / top) * Math.min(1, k / 24, (n - k) / 300));
    }
    return this;
  }

  /** Recopie une autre bande ici. */
  mix(o: Tape, t = 0, amp = 1, rate = 1) {
    const start = Math.round(t * SR);
    for (let i = 0; i * rate < o.data.length - 1; i++) {
      const x = i * rate;
      const j = Math.floor(x);
      this.put(start + i, (o.data[j] + (o.data[j + 1] - o.data[j]) * (x - j)) * amp);
    }
    return this;
  }

  /** Écrase les pointes : plus c'est fort, plus ça racle. */
  crunch(drive: number) {
    const { data } = this;
    let top = 1e-6;
    for (const v of data) top = Math.max(top, Math.abs(v));
    const k = drive / top;
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i] * k);
    return this;
  }

  /** Ne garde que ce qui est au-dessous (`low`) ou au-dessus (`high`) de `f`. */
  cut(f: number, kind: 'low' | 'high' = 'low') {
    const { data, loop } = this;
    const g = Math.tan((Math.PI * f) / SR);
    const a1 = 1 / (1 + g * (g + Math.SQRT2));
    let [s1, s2] = [0, 0];
    for (let pass = loop ? 0 : 1; pass < 2; pass++) for (let i = 0; i < data.length; i++) {
      const v3 = data[i] - s2;
      const v1 = a1 * (s1 + g * v3);
      const v2 = s2 + g * v1;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      if (pass) data[i] = kind === 'low' ? v2 : data[i] - Math.SQRT2 * v1 - v2;
    }
    return this;
  }

  /** Dernier geste : pas de souffle continu, pas de clic aux bouts, et une force égale pour tous. */
  finish(peak = 0.92) {
    this.cut(28, 'high');
    const { data, loop } = this;
    if (!loop) {
      const [head, foot] = [40, Math.min(data.length, Math.round(0.06 * SR))];
      for (let i = 0; i < head; i++) data[i] *= i / head;
      for (let i = 0; i < foot; i++) data[data.length - 1 - i] *= i / foot;
    }
    let mean = 0;
    for (const v of data) mean += v / data.length;
    if (loop) for (let i = 0; i < data.length; i++) data[i] -= mean;
    let top = 1e-9;
    for (const v of data) top = Math.max(top, Math.abs(v));
    const k = Math.min(EVEN / Math.max(1e-9, loudness(data, loop)), peak / top);
    for (let i = 0; i < data.length; i++) data[i] *= k;
    return data;
  }
}

/** Force commune à tous les sons finis : −20 dB. Le mélange se règle ensuite dans une seule table (mix.ts). */
const EVEN = 0.1;

/** Un son sourd n'a pas besoin de tous ses points : un sur deux, et il pèse moitié moins. Rend le son et sa cadence. */
export function thin(data: Float32Array<ArrayBuffer>, loop = false): { data: Float32Array<ArrayBuffer>; rate: number } {
  const [n, half] = [data.length, HALF.length];
  const out = new Float32Array(n >> 1);
  let [lost, all, low] = [0, 1e-12, 0];
  for (let i = 0; i < out.length; i++) {
    const at = 2 * i;
    let sum = data[at] * 0.5;
    if (at >= 2 * half && at < n - 2 * half) for (let j = 0; j < half; j++) sum += HALF[j] * (data[at - 2 * j - 1] + data[at + 2 * j + 1]);
    else for (let j = 0; j < half; j++) {
      const [a, b] = [at - 2 * j - 1, at + 2 * j + 1];
      sum += HALF[j] * ((loop ? data[(a + n) % n] : a < 0 ? 0 : data[a]) + (loop ? data[b % n] : b < n ? data[b] : 0));
    }
    out[i] = sum;
    // Ce que le tri fait perdre, face à ce que l'oreille retient : pas les graves.
    lost += (data[at] - sum) ** 2;
    low += (sum - low) * 0.12;
    all += (sum - low) ** 2;
  }
  return n % 2 || lost > all * DULL ? { data, rate: SR } : { data: out, rate: SR / 2 };
}
/** Part d'aigu, en énergie, sous laquelle personne n'entend la différence. */
const DULL = 0.001;
/** Le filtre qui précède le tri : tout passe jusqu'à 7 kHz, plus rien après 9. */
const HALF = Array.from({ length: 14 }, (_, j) => {
  const k = 2 * j + 1;
  return (Math.sin((Math.PI * k) / 2) / (Math.PI * k)) * (0.42 + 0.5 * Math.cos((Math.PI * k) / 29) + 0.08 * Math.cos((2 * Math.PI * k) / 29));
});

/** Ce que l'oreille entend : les basses comptent peu, le milieu davantage. Le plus fort dixième de seconde, ou la moyenne d'une boucle. */
export function loudness(data: Float32Array, whole = false, rate = SR) {
  const [low, high] = [1 - Math.exp((-2 * Math.PI * 180) / rate), 1 - Math.exp((-2 * Math.PI * 1500) / rate)];
  let [a, b, c, sum, top, n, total] = [0, 0, 0, 0, 0, 0, 0];
  const span = Math.min(data.length, Math.round(rate * 0.1));
  for (let i = 0; i < data.length; i++) {
    a += (data[i] - a) * low;
    const x = data[i] - a;
    b += (x - b) * low;
    const y = x - b;
    c += (y - c) * high;
    const z = y + (y - c) * 0.6;
    sum += z * z;
    total += z * z;
    if (++n < span) continue;
    top = Math.max(top, sum / n);
    [sum, n] = [0, 0];
  }
  return Math.sqrt(whole ? total / data.length : top);
}
