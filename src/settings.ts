/** Ce que le joueur règle une fois pour toutes. Gardé dans ce navigateur. */
export interface Options {
  /** `auto` : le jeu baisse la netteté tout seul si le PC ne suit pas. */
  quality: 'auto' | 'basse' | 'moyenne' | 'haute';
  /** Secousses de caméra, de 0 à 1. */
  shake: number;
  /** Vitesse de la souris, 1 au départ. */
  mouse: number;
  /** Les lettres écrites à l'écran. On lit la place des touches : les deux claviers marchent toujours. */
  keys: 'azerty' | 'qwerty';
}

const KEY = 'colosses.options';
/** Le système demande de calmer les animations. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Pas de souris : on joue au doigt. */
export const touch = () => matchMedia('(hover: none)').matches;

function load(): Options {
  const base: Options = { quality: 'auto', shake: calm() ? 0 : 1, mouse: 1, keys: /^(fr|br|wo)/i.test(navigator.language) ? 'azerty' : 'qwerty' };
  try {
    return { ...base, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Options>) };
  } catch {
    return base;
  }
}

export const options = load();
const watchers: ((o: Options) => void)[] = [];
/** Appelé tout de suite, puis à chaque réglage. */
export function onOptions(f: (o: Options) => void) {
  watchers.push(f);
  f(options);
}
export function setOptions(some: Partial<Options>) {
  Object.assign(options, some);
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch { /* navigation privée : le réglage tient jusqu'à la fermeture */ }
  for (const f of watchers) f(options);
}
// Le navigateur connaît parfois le vrai clavier : il décide, tant que le joueur n'a rien choisi.
const board = (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
void board?.getLayoutMap?.().then((map) => {
  let kept = false;
  try {
    kept = !!localStorage.getItem(KEY);
  } catch { /* tant pis */ }
  if (kept || !map.get('KeyW')) return;
  options.keys = map.get('KeyW') === 'z' ? 'azerty' : 'qwerty';
  for (const f of watchers) f(options);
}).catch(() => {});

/** Les quatre touches pour conduire, dans l'ordre avant, gauche, arrière, droite. */
/** La touche de la bordée : la même place sur les deux claviers. */
export const broad = () => (options.keys === 'azerty' ? 'A' : 'Q');
export const driving = () => (options.keys === 'azerty' ? 'ZQSD' : 'WASD');
