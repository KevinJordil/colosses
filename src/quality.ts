/**
 * La finesse de l'image. Le joueur la choisit, ou la laisse sur « auto » : le jeu descend quand l'ordinateur ne suit pas,
 * et ne remonte qu'avec prudence, de plus en plus rarement s'il a dû redescendre.
 */
export const LEVELS = ['auto', 'basse', 'moyenne', 'haute'] as const;
export type Level = (typeof LEVELS)[number];

/** Ce que main.ts applique au rendu. */
export interface Grade {
  /** Part de la définition de l'écran, et densité de pixels la plus haute. */
  sharp: number;
  dots: number;
  /** Lissage des bords. */
  samples: number;
  /** Côté de la carte d'ombres, refaite une image sur `every`. */
  shadow: number;
  every: number;
  /** Matières simplifiées. */
  plain: boolean;
  /** En pixels : ce qui est plus petit à l'écran n'est pas dessiné. */
  fine: number;
  /** Netteté du sol vu de biais. */
  slant: number;
}
const GRADES: readonly Grade[] = [
  { sharp: 1, dots: 1.5, samples: 4, shadow: 4096, every: 1, plain: false, fine: 0.7, slant: 4 },
  // D'abord les ombres, qui se remarquent moins que la netteté.
  { sharp: 1, dots: 1.5, samples: 4, shadow: 2048, every: 2, plain: false, fine: 1, slant: 4 },
  { sharp: 0.85, dots: 1.25, samples: 4, shadow: 2048, every: 2, plain: false, fine: 1.3, slant: 2 },
  { sharp: 0.8, dots: 1, samples: 2, shadow: 2048, every: 2, plain: true, fine: 1.8, slant: 2 },
  { sharp: 0.75, dots: 1, samples: 0, shadow: 1024, every: 2, plain: true, fine: 2.4, slant: 1 },
  { sharp: 0.6, dots: 1, samples: 0, shadow: 1024, every: 3, plain: true, fine: 3, slant: 1 },
];
const FIXED: Record<Exclude<Level, 'auto'>, number> = { haute: 0, moyenne: 2, basse: 4 };

const KEY = 'jeu.qualite';
const recall = (): { level?: Level; step?: number } => {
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
/** Durée d'une mesure, et du répit après un changement ou une image figée. */
const WINDOW = 2;
const REST = 1;

/**
 * Ce qui dessine sur la mémoire de l'ordinateur, ou sans carte du tout : on part plus bas, quitte à remonter.
 * Mieux vaut une première minute fluide et un peu moins nette que l'inverse.
 */
const MODEST = /intel(?!.*\barc\b)|iris|uhd graphics|mali|adreno|powervr|radeon(\(tm\))? (vega \d+ )?graphics|vega \d+ mobile/i;
const NO_CARD = /swiftshader|llvmpipe|softpipe|basic render/i;

export class Quality {
  private chosen: Level;
  private step: number;
  private frames: number[] = [];
  private spent = 0;
  private rest = 3;
  /** Temps passé sans accroc, et ce qu'il en faut pour tenter de remonter. */
  private calm = 0;
  private patience = 20;
  /** Une remontée récente : si elle échoue, on attendra trois fois plus avant la prochaine. */
  private climbing = 0;
  /** Descente en cours : d'où l'on est parti, et la durée d'image là-haut. */
  private fall: { from: number; pace: number } | null = null;
  /** Le frein est ailleurs que dans le dessin : inutile de redescendre avant ce délai. */
  private hopeless = 0;
  private despair = 120;

  /** `card` : le nom de la carte graphique, tel que le navigateur le donne. */
  constructor(private apply: (grade: Grade) => void, card = '') {
    const { level, step } = recall();
    this.chosen = LEVELS.includes(level as Level) ? level! : 'auto';
    const small = (navigator.hardwareConcurrency ?? 8) <= 4 || MODEST.test(card);
    const guess = matchMedia('(pointer: coarse)').matches || NO_CARD.test(card) ? FIXED.basse : small ? FIXED.moyenne : FIXED.haute;
    this.step = Number.isInteger(step) && GRADES[step!] ? step! : guess;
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
    return rank < FIXED.moyenne ? 'haute' : rank < FIXED.basse ? 'moyenne' : 'basse';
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
    try {
      localStorage.setItem(KEY, JSON.stringify({ level: this.chosen, step: this.step }));
    } catch {
      // Navigation privée : on ne retient rien, tant pis.
    }
    this.apply(this.grade);
  }
  private move(step: number) {
    this.step = step;
    this.calm = 0;
    this.changed();
  }

  /** À chaque image, avec sa durée en secondes. */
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
    if ((this.spent += elapsed) < WINDOW) return;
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
    if (this.climbing > 0) {
      this.climbing = 0;
      this.patience = Math.min(600, this.patience * 3);
    }
    if (this.hopeless > 0) return;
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
    // Deux fois trop lent : un cran à la fois, on y passerait la partie.
    if (this.step < GRADES.length - 1) this.move(Math.min(GRADES.length - 1, this.step + (pace > 2 * SLOW ? 2 : 1)));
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
