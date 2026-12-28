export type Layout = 'qwertz' | 'azerty' | 'qwerty';

/** Ce que le joueur règle une fois pour toutes. Gardé dans ce navigateur. */
export interface Options {
  /** `auto` : le jeu baisse la netteté tout seul si le PC ne suit pas. */
  quality: 'auto' | 'mini' | 'basse' | 'moyenne' | 'haute';
  /** Secousses de caméra, de 0 à 1. */
  shake: number;
  /** Flou de mouvement, de 0 à 1. */
  blur: number;
  /** Vitesse de la souris, 1 au départ. */
  mouse: number;
  /** Les lettres écrites à l'écran. On lit la place des touches : tous les claviers marchent toujours. */
  keys: Layout;
  /** Le joueur a choisi son clavier lui-même : on ne devine plus. */
  mine?: boolean;
}

const KEY = 'colosses.options';
/** Une question au navigateur, posée une fois : la réponse se tient à jour seule. Le studio photo change de navigateur en route. */
const asks = (what: string) => {
  let asked: typeof matchMedia | undefined;
  let answer: MediaQueryList;
  return () => {
    if (asked !== matchMedia) answer = (asked = matchMedia)(what);
    return answer.matches;
  };
};
/** Le système demande de calmer les animations. */
export const calm = asks('(prefers-reduced-motion: reduce)');
/** Pas de souris : on joue au doigt. */
export const touch = asks('(hover: none)');

function load(): Options {
  const base: Options = { quality: 'auto', shake: calm() ? 0 : 1, blur: calm() ? 0 : 0.5, mouse: 1, keys: 'qwertz' };
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Options>;
    // Un clavier deviné, surtout par une vieille version, ne vaut rien : seul le choix du joueur se garde.
    if (!kept.mine) delete kept.keys;
    return { ...base, ...kept };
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
function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify(options));
  } catch { /* navigation privée : le réglage tient jusqu'à la fermeture */ }
}
export function setOptions(some: Partial<Options>) {
  Object.assign(options, some);
  if (some.keys) options.mine = true;
  keep();
  for (const f of watchers) f(options);
}
/** On se croit en Suisse romande tant que rien ne dit le contraire. Une lettre tapée, ou le navigateur, tranche. */
export function spot(code: string, key: string) {
  if (options.mine) return;
  const k = key.toLowerCase();
  const now = options.keys;
  let next: Layout = now;
  if ((code === 'KeyQ' && k === 'a') || (code === 'KeyW' && k === 'z') || (code === 'KeyA' && k === 'q') || (code === 'KeyZ' && k === 'w')) next = 'azerty';
  else if ((code === 'KeyY' && k === 'z') || (code === 'KeyZ' && k === 'y')) next = 'qwertz';
  else if (code === 'KeyZ' && k === 'z') next = 'qwerty';
  // Un Y à la place du Y : ce n'est pas un clavier suisse.
  else if (code === 'KeyY' && k === 'y' && now === 'qwertz') next = 'qwerty';
  // Un Q, un W ou un A à leur place : ce n'est pas un clavier français.
  else if (now === 'azerty' && ['KeyQ', 'KeyW', 'KeyA'].includes(code) && code === `Key${k.toUpperCase()}`) next = 'qwertz';
  if (next === now) return;
  options.keys = next;
  keep();
  for (const f of watchers) f(options);
}
const board = (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
void board?.getLayoutMap?.().then((map) => {
  for (const code of ['KeyW', 'KeyY', 'KeyZ']) spot(code, map.get(code) ?? '');
}).catch(() => {});
