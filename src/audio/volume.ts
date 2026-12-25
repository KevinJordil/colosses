const KEY = 'colosses.son';
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as { level?: unknown; muted?: unknown; music?: unknown; noise?: unknown };
  } catch {
    return {};
  }
};
const kept = read();
const share = (v: unknown, base: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : base);
/** Volume de départ : bas, on monte si on veut. */
const START = 0.5;
let level = share(kept.level, START);
// Réglage d'avant les bruitages, quand tout sortait deux fois plus fort : la même force, sans dépasser le nouveau départ.
if (kept.noise === undefined) level = Math.min(START, level * Math.SQRT2);
let music = share(kept.music, 0.7);
let noise = share(kept.noise, 0.7);
let muted = kept.muted === true;
const watchers = new Set<() => void>();
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ level, muted, music, noise }));
  } catch { /* navigation privée : le réglage ne survivra pas, rien de plus */ }
  for (const w of watchers) w();
};

/** Le volume, gardé d'une fois sur l'autre. Un curseur n'a besoin que de `get`, `set` et `watch`. */
export const volume = {
  /** De 0 à 1. */
  get: () => level,
  /** Bouger le curseur remet le son. */
  set(v: number) {
    level = Math.min(1, Math.max(0, Number.isFinite(v) ? v : level));
    muted = false;
    save();
  },
  /** La musique, à part : de 0 à 1, sous le volume général. */
  music: () => music,
  setMusic(v: number) {
    music = share(v, music);
    save();
  },
  /** Les bruitages, à part aussi : machines, tirs, écran. */
  noise: () => noise,
  setNoise(v: number) {
    noise = share(v, noise);
    save();
  },
  get muted() {
    return muted;
  },
  /** Coupe ou remet. Renvoie vrai si c'est coupé. */
  mute(on = !muted) {
    muted = on;
    if (!on && level < 0.05) level = START;
    save();
    return muted;
  },
  /** Appelé à chaque changement. */
  watch(f: () => void) {
    watchers.add(f);
  },
};
