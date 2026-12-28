/**
 * La finesse de l'image. Le joueur la choisit, ou la laisse sur « auto » : le jeu descend quand l'ordinateur ne suit pas,
 * et ne remonte qu'avec prudence, de plus en plus rarement s'il a dû redescendre.
 */
export const LEVELS = ['auto', 'mini', 'basse', 'moyenne', 'haute'] as const;
export type Level = (typeof LEVELS)[number];

/** Ce que main.ts applique au rendu. */
export interface Grade {
  /** Part de la définition de l'écran, et densité de pixels la plus haute. */
  sharp: number;
  dots: number;
  /** Pas plus de points que ça, en millions : un petit PC peut avoir un très grand écran. */
  most: number;
  /** Lissage des bords. */
  samples: number;
  /** Côté de la carte d'ombres, refaite une image sur `every`. */
  shadow: number;
  every: number;
  /** Matières simplifiées ; 2 : sans rivets, coulures ni petits reliefs. */
  plain: 0 | 1 | 2;
  /** Reflets dans l'eau, rayons dans l'air, fumées douces, flou de mouvement, ombres qui s'adoucissent. */
  film: boolean;
  /** En pixels : ce qui est plus petit à l'écran n'est pas dessiné. */
  fine: number;
  /** Netteté du sol vu de biais. */
  slant: number;
  /** Mètres autour de l'œil où le relief du sol est au plus fin. */
  reach: number;
  /** Les lumières bavent. */
  halo: boolean;
  /** Images par seconde qu'il est inutile de dépasser : un écran à 144 Hz fait travailler la carte pour rien (cadence.ts). */
  rate: number;
}
const ALL = Infinity;
const GRADES: readonly Grade[] = [
  { sharp: 1, dots: 1.5, most: ALL, samples: 4, shadow: 4096, every: 1, plain: 0, film: true, fine: 0.7, slant: 4, reach: 400, halo: true, rate: 120 },
  // D'abord les ombres, qui se remarquent moins que la netteté.
  { sharp: 1, dots: 1.5, most: ALL, samples: 4, shadow: 2048, every: 2, plain: 0, film: true, fine: 1, slant: 4, reach: 400, halo: true, rate: 120 },
  { sharp: 0.85, dots: 1.25, most: ALL, samples: 4, shadow: 2048, every: 2, plain: 0, film: true, fine: 1.3, slant: 2, reach: 400, halo: true, rate: 120 },
  // Les effets de cinéma s'éteignent avant que l'image ne perde sa matière et sa netteté.
  { sharp: 0.9, dots: 1.25, most: ALL, samples: 4, shadow: 2048, every: 2, plain: 0, film: false, fine: 1.3, slant: 2, reach: 400, halo: true, rate: 120 },
  { sharp: 0.8, dots: 1, most: 2, samples: 2, shadow: 2048, every: 2, plain: 1, film: false, fine: 1.8, slant: 2, reach: 400, halo: true, rate: 60 },
  { sharp: 0.75, dots: 1, most: 1.3, samples: 0, shadow: 1024, every: 2, plain: 1, film: false, fine: 2.4, slant: 1, reach: 320, halo: true, rate: 60 },
  // Les puces dessinées dans le processeur. Un petit écran garde plus de sa définition qu'un grand.
  { sharp: 0.72, dots: 1, most: 0.76, samples: 0, shadow: 1024, every: 3, plain: 2, film: false, fine: 3.2, slant: 1, reach: 240, halo: true, rate: 60 },
  { sharp: 0.68, dots: 1, most: 0.56, samples: 0, shadow: 1024, every: 3, plain: 2, film: false, fine: 4.5, slant: 1, reach: 180, halo: true, rate: 60 },
  { sharp: 0.6, dots: 1, most: 0.37, samples: 0, shadow: 1024, every: 4, plain: 2, film: false, fine: 5.5, slant: 1, reach: 140, halo: false, rate: 60 },
];
/** Ce que coûte chaque cran à la carte, mesuré sur la même scène : de quoi sauter droit au bon. */
const COST = [5, 3.9, 3, 2.7, 1.8, 1.1, 0.8, 0.65, 0.47];
const FIXED: Record<Exclude<Level, 'auto'>, number> = { haute: 0, moyenne: 2, basse: 5, mini: 8 };

const KEY = 'jeu.qualite';
const recall = (): { level?: Level; step?: number; patience?: number } => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

/** Une image plus longue que ça se sent ; plus courte que ça, tout va bien. En secondes. */
const SLOW = 1 / 45;
const GOOD = 1 / 57;
/** Un écran à 50 Hz ne fera jamais mieux : un rythme bien régulier suffit. */
const EVEN = 1 / 48;
/** Durée d'une mesure, plus courte quand le jeu rame franchement, et du répit après un changement ou une image figée. */
const WINDOW = 2;
const HURRY = 0.8;
const REST = 1;
/** Remontées ratées : on attend trois fois plus à chaque fois, d'une partie à l'autre aussi. */
const PATIENCE = [20, 600];

/**
 * Le cran de départ d'après le nom de la carte ; la première ligne qui convient gagne. Ce qui dessine sur la mémoire de l'ordinateur,
 * ou sans carte du tout, part plus bas, quitte à remonter : mieux vaut une première minute fluide et un peu moins nette que l'inverse.
 */
const CARDS: [RegExp, number][] = [
  [/swiftshader|llvmpipe|softpipe|basic render/i, 8],
  // Les Arc : une vraie carte porte un nom à une lettre et trois chiffres, « Graphics » tout court est dans le processeur.
  [/\barc\b.*\b[ab]\d{3}m?\b/i, 2],
  [/\barc\b/i, 4],
  [/iris.*xe/i, 6],
  [/intel.*(hd|uhd|iris|gma)|\b(uhd|hd) graphics/i, 7],
  [/intel/i, 6],
  [/radeon.*\b[678][4-9]0m\b/i, 5],
  [/radeon.*\b[67][0-3]0m\b/i, 7],
  [/radeon(\(tm\))? r[2-7] graphics/i, 7],
  [/radeon(\(tm\))? (rx )?(vega \d+ )?(mobile )?graphics|vega \d+ mobile/i, 6],
  [/mali|adreno|powervr/i, 5],
  [/geforce (gt\b|mx ?\d|\d{3}m\b)|quadro (k|nvs)/i, 6],
  [/gtx (9[56]0m|[678][5-7]0m?|1050)\b/i, 4],
  [/gtx (1650|1060|9[56]0)\b/i, 3],
  // Safari ne dit pas laquelle : on part au milieu.
  [/\bapple\b/i, 3],
];

/** Où commencer : la carte, puis le nombre de cœurs, puis le doigt à la place de la souris. */
export function guess(card: string, cores = 8, finger = false) {
  const known = CARDS.find(([name]) => name.test(card))?.[1];
  return Math.max(known ?? (cores <= 4 ? 3 : 0), finger ? FIXED.basse : 0);
}

export class Quality {
  private chosen: Level;
  private step: number;
  private frames: number[] = [];
  private spent = 0;
  private rest = 2;
  /** Temps passé sans accroc, et ce qu'il en faut pour tenter de remonter. */
  private calm = 0;
  private patience: number;
  /** Une remontée récente : si elle échoue, on attendra trois fois plus avant la prochaine. */
  private climbing = 0;
  /** Descente en cours : d'où l'on est parti, et la durée d'image là-haut. */
  private fall: { from: number; pace: number } | null = null;
  /** Le frein est ailleurs que dans le dessin : inutile de redescendre avant ce délai. */
  private hopeless = 0;
  private despair = 120;
  private apply: (grade: Grade) => void;

  /** `card` : le nom de la carte graphique, tel que le navigateur le donne. */
  constructor(apply: (grade: Grade) => void, card = '') {
    this.apply = apply;
    const { level, step, patience } = recall();
    this.chosen = LEVELS.includes(level as Level) ? level! : 'auto';
    const first = guess(card, navigator.hardwareConcurrency, matchMedia('(pointer: coarse)').matches);
    this.step = Number.isInteger(step) && GRADES[step!] ? step! : first;
    // Une nouvelle partie redonne un peu sa chance, sans tout oublier. Une carte qu'on sait petite essaie moins souvent.
    this.patience = Math.min(PATIENCE[1], Math.max(PATIENCE[0] * (first > FIXED.basse ? 3 : 1), (Number(patience) || 0) / 2));
  }

  /** Ce que le joueur a choisi. */
  get level() {
    return this.chosen;
  }
  /** Force un niveau, ou rend la main au jeu avec « auto ». Retenu d'une partie à l'autre. */
  set level(level: Level) {
    if (!LEVELS.includes(level) || level === this.chosen) return;
    this.chosen = level;
    this.calm = this.climbing = this.hopeless = 0;
    this.fall = null;
    this.changed();
  }

  /** Ce qui est dessiné en ce moment, même en auto. */
  get shown(): Exclude<Level, 'auto'> {
    const { rank } = this;
    return rank < FIXED.moyenne ? 'haute' : rank < FIXED.basse ? 'moyenne' : rank < 7 ? 'basse' : 'mini';
  }
  private get rank() {
    return this.chosen === 'auto' ? this.step : FIXED[this.chosen];
  }
  get grade() {
    return GRADES[this.rank];
  }

  /** Applique le réglage en cours. */
  renew() {
    this.apply(this.grade);
  }

  private changed() {
    this.frames.length = this.spent = 0;
    this.rest = REST;
    this.keep();
    this.apply(this.grade);
  }
  private keep() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ level: this.chosen, step: this.step, patience: this.patience }));
    } catch {
      // Navigation privée : on ne retient rien, tant pis.
    }
  }
  private move(step: number) {
    this.step = step;
    this.calm = 0;
    this.changed();
  }

  /** On ne dessine plus au rythme de l'écran, exprès (pause, accueil) : ça ne dit rien de l'ordinateur. */
  doze() {
    this.rest = Math.max(this.rest, REST / 2);
    this.frames.length = this.spent = 0;
  }

  /** À chaque image dessinée, avec le temps depuis la précédente, en secondes. */
  watch(elapsed: number) {
    if (this.chosen !== 'auto') return;
    // Onglet caché, chargement : ça ne dit rien de l'ordinateur.
    if (elapsed > 1) {
      this.rest = REST;
      this.frames.length = this.spent = 0;
      return;
    }
    if ((this.rest -= elapsed) > 0) return;
    this.hopeless -= elapsed;
    this.climbing -= elapsed;
    this.frames.push(elapsed);
    this.spent += elapsed;
    // Franchement lent, ou à peine monté et déjà à la peine : on n'attend pas la fin de la mesure.
    if (this.spent < WINDOW && !(this.spent > HURRY && this.frames.length >= 5 && this.spent / this.frames.length > (this.climbing > 0 ? 1.1 : 1.6) * SLOW)) return;
    const sorted = this.frames.sort((a, b) => a - b);
    // Une secousse isolée ne compte pas : c'est le rythme ordinaire qui doit tenir.
    const [pace, rough] = [sorted[sorted.length >> 1], sorted[Math.floor(sorted.length * 0.9)]];
    this.frames = [];
    this.spent = 0;
    if (pace > SLOW) return this.down(pace);
    this.fall = null;
    this.calm = rough < GOOD || (rough < EVEN && rough - pace < 0.001) ? this.calm + WINDOW : 0;
    if (this.calm < this.patience || !this.step) return;
    this.climbing = 12;
    this.move(this.step - 1);
  }

  private down(pace: number) {
    this.calm = 0;
    if (this.hopeless > 0) return;
    // Il vient de monter d'un cran, et c'était trop : on revient exactement où tout allait bien.
    if (this.climbing > 0) {
      this.climbing = 0;
      this.patience = Math.min(PATIENCE[1], this.patience * 3);
      return this.move(Math.min(GRADES.length - 1, this.step + 1));
    }
    this.fall ??= { from: this.step, pace };
    // Trois crans pour rien, ou plus rien à enlever : le frein est ailleurs (page bridée, PC occupé). On rend la netteté.
    const spent = this.step - this.fall.from >= 3 || this.step === GRADES.length - 1;
    if (spent && pace > this.fall.pace * 0.88) {
      const { from } = this.fall;
      this.fall = null;
      this.hopeless = this.despair;
      this.despair = Math.min(900, this.despair * 3);
      if (from !== this.step) this.move(from);
      return;
    }
    if (this.step === GRADES.length - 1) return;
    // Un écran à 60 Hz montre 33 ms dès qu'on en dépasse 17 : là, un cran suffit peut-être. Au-delà, on saute droit à celui qui tiendra.
    let to = this.step + 1;
    if (pace > 1.6 * SLOW) while (to < GRADES.length - 1 && COST[to] > (COST[this.step] * 0.019) / pace) to++;
    this.move(to);
  }
}

/** Le nom de la carte graphique. Certains navigateurs le taisent : on part alors comme avant. */
export function cardName(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const seen = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(seen ? seen.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}

/** Le réglage en cours, posé par main.ts. Pour un panneau d'options : `quality().level`, puis `quality().level = 'basse'`. */
let current: Quality | null = null;
export const quality = () => current!;
export const startQuality = (apply: (grade: Grade) => void, card: string) => (current = new Quality(apply, card));
