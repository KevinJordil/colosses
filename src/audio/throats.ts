import { SR, Tape } from './tape';

/** Une bouche : ses creux, en hertz, finesse et force. */
type Mouth = [number, number, number][];
export const MOUTHS = {
  o: [[410, 5, 1], [760, 6, 0.8], [2350, 7, 0.16], [2950, 7, 0.1]],
  a: [[660, 5, 1], [1120, 6, 0.75], [2450, 7, 0.3], [3200, 7, 0.14]],
  e: [[440, 5, 1], [1680, 7, 0.55], [2450, 7, 0.34], [3300, 7, 0.14]],
  m: [[250, 4, 1], [900, 4, 0.12], [2200, 5, 0.04]],
} satisfies Record<string, Mouth>;
export type Vowel = keyof typeof MOUTHS;

interface Shout {
  /** Combien ils sont, et la hauteur de la voix du milieu. */
  men: number;
  f: number;
  /** Hauteur au fil du cri, de 0 à 1, en parts de `f`. */
  bend: (k: number) => number;
  force: (k: number) => number;
  /** La bouche au départ, et à la fin. */
  from: Vowel;
  to?: Vowel;
  /** Le râpeux : de 0, on chante, à 1, on hurle. */
  rasp: number;
  /** Chacun part quand il peut : le désordre, en secondes. */
  loose?: number;
}

/**
 * Des gorges d'hommes, pas des chanteurs : une bouffée d'air par tour de corde vocale, jamais deux pareilles, et la bouche devant.
 * Rien n'est articulé : c'est un cri entendu par-dessus la vapeur.
 */
export function shout(t: Tape, s: number, long: number, amp: number, { men, f, bend, force, from, to = from, rasp, loose = 0.03 }: Shout) {
  const raw = new Tape(long + loose + 0.05, Math.round(t.rng() * 1e6));
  const { data, rng } = raw;
  for (let m = 0; m < men; m++) {
    const tone = f * 2 ** ((m % 3 === 1 ? 0.45 : m % 3 === 2 ? -0.5 : 0) / 12) * raw.about(0.035);
    const start = Math.round(loose * rng() * (m ? 1 : 0.2) * SR);
    const n = Math.round(long * raw.about(0.08) * SR);
    let [ph, a, wander, last] = [rng(), 1, 0, 0];
    for (let i = 0; i < n && start + i < data.length; i++) {
      const k = i / n;
      ph += (tone * bend(k) * (1 + wander)) / SR;
      if (ph >= 1) {
        ph -= 1;
        // Une voix forcée boite : un tour sur deux est plus faible, et la hauteur accroche.
        a = (1 - rasp * 0.55 * rng()) * (rng() < rasp * 0.25 ? 0.4 : 1);
        wander += (0.02 + 0.03 * rasp) * (rng() - 0.5) - wander * 0.2;
      }
      // Les cordes s'ouvrent doucement et se referment d'un coup.
      const air = ph < 0.62 ? Math.sin((Math.PI * ph) / 1.24) ** 2 : ph < 0.7 ? 1 - (ph - 0.62) / 0.08 : 0;
      const push = (air - last) * 9;
      last = air;
      data[start + i] += (push + (rng() - 0.5) * (0.1 + 0.5 * rasp) * air) * a * force(k);
    }
  }
  const mouth = (v: Vowel, gain: (k: number) => number) => {
    const one = new Tape(raw.long, 1);
    one.data.set(data);
    one.body(0.04, MOUTHS[v]);
    one.data.forEach((x, i) => (one.data[i] = x * gain(i / one.data.length)));
    return one;
  };
  let top = 1e-6;
  const out = to === from ? mouth(from, () => 1) : mouth(from, (k) => Math.max(0, 1 - 1.7 * k)).mix(mouth(to, (k) => Math.min(1, 1.7 * k)));
  for (const v of out.data) top = Math.max(top, Math.abs(v));
  return t.mix(out, s, amp / top);
}
