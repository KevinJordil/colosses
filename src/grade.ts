import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

/**
 * L'étalonnage, comme au laboratoire : chaque ambiance est une table de couleurs (32 × 32 × 32) calculée ici, une fois.
 * On mélange les tables quand l'ambiance change, et l'image n'en lit qu'une. Puis le grain, les bords un peu sombres, et le tirage.
 * La même pellicule sert au désert, à l'abordage et à la page d'essai.
 */
export const SIDE = 32;
type V3 = readonly [number, number, number];

type Eight = readonly [number, number, number, number, number, number, number, number];

/** Les réglages d'une ambiance, sur l'image déjà ramenée à l'écran (de 0 à 1). */
export interface Look {
  /** Au-dessus de 1, les milieux montent. */
  gamma: number;
  /** De 0 (plat) à 1 (dur). */
  contrast: number;
  /** Le noir et le blanc de la pellicule. */
  black: number;
  white: number;
  /** Ce qu'on verse dans les ombres, les milieux et les lumières. */
  dark: V3;
  mid: V3;
  light: V3;
  /** Force des couleurs, puis part de chaque teinte : rouge, orange, jaune, vert, turquoise, bleu, violet, rose. */
  strength: number;
  hues: Eight;
  /** De combien chaque teinte vive s'éclaircit ou s'assombrit : c'est ce qui les sépare pour un œil qui confond les couleurs. */
  tones: Eight;
}

const DESERT: Look = {
  gamma: 1, contrast: 0.6, black: -0.004, white: 1,
  dark: [-0.007, 0, 0.011], mid: [0, 0, 0], light: [0.007, 0.002, -0.006],
  strength: 1.1, hues: [1.26, 1, 0.9, 0.9, 1.08, 1.14, 1.24, 1.12], tones: [0.012, 0, 0.012, -0.002, 0.02, 0, 0, 0],
};
export const LOOKS = {
  /** Fin de journée, ciel clair. */
  desert: DESERT,
  /** Ambre sale : les noirs se voilent, tout s'écrase. */
  tempete: { ...DESERT, gamma: 0.97, contrast: 0.36, black: 0.02, white: 0.96, dark: [0.012, 0.001, -0.007], mid: [0.011, -0.001, -0.012], light: [0.01, 0, -0.012], strength: 1.06, hues: [1.6, 0.92, 1.16, 1.5, 1.46, 1.48, 1.56, 1.56], tones: [0.05, 0, -0.036, 0, 0, 0, 0, 0] },
  /** Le Miroir : le sel, des blancs froids. */
  miroir: { ...DESERT, contrast: 0.5, dark: [-0.008, 0, 0.012], mid: [-0.006, 0, 0.01], light: [-0.018, 0.001, 0.02], strength: 1.04, hues: [1.44, 0.95, 0.9, 1.12, 1.16, 1.14, 1.22, 1.04], tones: [-0.002, 0, 0, 0, 0.002, 0, 0, 0.006] },
  /** La Casse : vert de gris, noirs denses. */
  casse: { ...DESERT, gamma: 0.96, contrast: 0.68, black: -0.012, dark: [-0.008, 0.004, 0.002], mid: [-0.013, 0.005, -0.004], light: [-0.004, 0.004, -0.004], strength: 0.98, hues: [1.5, 0.94, 1.24, 1.26, 1.18, 1.14, 1.26, 1.06], tones: [0.042, 0, 0, -0.014, 0, 0, 0.002, 0] },
  /** L'abordage : dur, sans fard. */
  abordage: { ...DESERT, contrast: 0.76, black: -0.008, dark: [-0.004, 0, 0.007], light: [0.006, 0.002, -0.006], strength: 1.04, hues: [1.2, 1, 0.96, 0.96, 1.16, 1.2, 1.18, 0.96], tones: [-0.002, 0, 0, 0.006, 0.012, 0, 0, 0] },
  /** La dernière vie : plus froid, plus tendu. */
  derniere: { ...DESERT, gamma: 0.97, contrast: 0.68, dark: [-0.011, 0, 0.016], mid: [-0.009, 0, 0.012], light: [-0.003, 0.001, 0.004], strength: 1, hues: [1.44, 0.94, 0.98, 1.06, 1.1, 1.2, 1.24, 1.04], tones: [0.002, 0, 0, -0.002, 0, 0, 0, 0] },
  /** La coque presque détruite : les couleurs s'en vont, sauf celles qui disent qui est qui. */
  epave: { ...DESERT, contrast: 0.6, strength: 0.7, hues: [1.56, 0.94, 1.56, 1.2, 1.4, 1.36, 1.56, 1.08], tones: [0.04, 0, 0.04, 0, 0.044, 0, -0.002, 0.05] },
} satisfies Record<string, Look>;
export type Mood = keyof typeof LOOKS;
const MOODS = Object.keys(LOOKS) as Mood[];

const { smoothstep, clamp } = THREE.MathUtils;
/** Teinte de chaque part, en radians : là où tombent ces couleurs dans l'espace où l'œil mesure (Oklab). */
const HUES = [0.5, 0.95, 1.7, 2.45, 3.3, 4.35, 5.25, 5.95];
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const shown = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Une couleur telle que l'œil la range : clarté, puis deux axes de teinte. */
export function oklab(r: number, g: number, b: number): [number, number, number] {
  const [R, G, B] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromOklab(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** Passe une couleur de l'écran dans une ambiance. */
export function develop(r: number, g: number, b: number, look: Look): [number, number, number] {
  const { gamma, contrast, black, white, dark, mid, light, strength, hues, tones } = look;
  // Les courbes, canal par canal.
  const luma = 0.3 * r + 0.59 * g + 0.11 * b;
  const low = 1 - smoothstep(luma, 0, 0.45), high = smoothstep(luma, 0.45, 1), middle = 1 - low - high;
  // Le noir pur et le blanc pur ne prennent presque pas de couleur : c'est ce qui fait propre.
  const body = smoothstep(luma, 0, 0.08) * 0.7 + 0.3;
  const [x, y, z] = [r, g, b].map((c, i) => {
    let v = clamp(c, 0, 1) ** (1 / gamma);
    v += (v * v * (3 - 2 * v) - v) * contrast;
    v = black + v * (white - black);
    return clamp(v + (dark[i] * low + mid[i] * middle + light[i] * high) * body, 0, 1);
  });
  // Les couleurs, teinte par teinte.
  const [L, a, c] = oklab(x, y, z);
  const chroma = Math.hypot(a, c);
  if (chroma < 1e-5) return [x, y, z];
  const hue = (Math.atan2(c, a) + Math.PI * 2) % (Math.PI * 2);
  let i = HUES.findIndex((h) => h > hue);
  if (i < 0) i = 0;
  const [h0, h1] = [HUES[(i + 7) % 8], HUES[i]];
  const span = (h1 - h0 + Math.PI * 2) % (Math.PI * 2), t = smoothstep(((hue - h0 + Math.PI * 2) % (Math.PI * 2)) / span, 0, 1);
  const part = hues[(i + 7) % 8] * (1 - t) + hues[i] * t;
  // Ce qui est déjà vif ne devient pas fluo.
  let k = strength * part;
  if (k > 1) k = 1 + (k - 1) * (1 - smoothstep(chroma, 0.1, 0.24));
  const bright = L + (tones[(i + 7) % 8] * (1 - t) + tones[i] * t) * smoothstep(chroma, 0.02, 0.1) * smoothstep(L, 0, 0.3) * (1 - smoothstep(L, 0.8, 1));
  let out = fromOklab(bright, a * k, c * k);
  // Une couleur que l'écran ne sait pas montrer pâlit, elle ne change pas de teinte.
  for (let n = 0; n < 8 && (Math.min(...out) < -0.0005 || Math.max(...out) > 1.0005); n++) out = fromOklab(bright, a * (k *= 0.94), c * k);
  return out.map((v) => clamp(shown(clamp(v, 0, 1)), 0, 1)) as [number, number, number];
}

/** Du nombre rangé dans les tables (0 à 4095) à celui que lit la carte graphique. */
const HALVES = Uint16Array.from({ length: 4096 }, (_, i) => THREE.DataUtils.toHalfFloat(i / 4095));
const LAYER = SIDE * SIDE * 4;

/** Une ambiance développée tranche par tranche, quand on en a besoin. */
class Table {
  readonly data = new Uint16Array(LAYER * SIDE);
  private done = new Uint8Array(SIDE);
  private look: Look;
  constructor(look: Look) {
    this.look = look;
  }
  /** Vrai si la tranche `z` vient d'être calculée. */
  slice(z: number) {
    if (this.done[z]) return false;
    this.done[z] = 1;
    const { data, look } = this, k = 1 / (SIDE - 1);
    let at = z * LAYER;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, at += 4) {
      const c = develop(x * k, y * k, z * k, look);
      for (let i = 0; i < 3; i++) data[at + i] = Math.round(c[i] * 4095);
    }
    return true;
  }
}

/** Ce qui se passe, vu par l'étalonneur. Tout de 0 à 1. */
export interface Scene {
  storm?: number;
  salt?: number;
  scrap?: number;
  deck?: boolean;
  last?: boolean;
  /** Ce qui reste de ma coque. */
  hull?: number;
}
/** La part de chaque ambiance : on part du désert, et chaque chose qui arrive tire un peu l'image à elle. */
export function blend({ storm = 0, salt = 0, scrap = 0, deck = false, last = false, hull = 1 }: Scene): Record<Mood, number> {
  const out = Object.fromEntries(MOODS.map((m) => [m, 0])) as Record<Mood, number>;
  out.desert = 1;
  const pull = (mood: Mood, k: number) => {
    for (const m of MOODS) out[m] *= 1 - k;
    out[mood] += k;
  };
  if (deck) pull('abordage', 1);
  else {
    pull('miroir', smoothstep(salt, 0.15, 0.75));
    pull('casse', smoothstep(scrap, 0.15, 0.75));
    pull('tempete', smoothstep(storm, 0.3, 0.9));
  }
  if (last) pull('derniere', deck ? 0.3 : 0.5);
  if (!deck) pull('epave', 0.6 * (1 - smoothstep(hull, 0.08, 0.3)));
  return out;
}

const SHADER = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, tLut: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform sampler3D tLut; uniform float time; varying vec2 vUv;
    // Deux hasards d'un coup ; leur somme fait un grain en cloche, plus doux.
    vec2 rand(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.103, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
    void main() {
      vec2 from = vUv - 0.5; float edge = dot(from, from);
      vec2 off = from * edge * 0.0006;
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      c = texture(tLut, clamp(c, 0.0, 1.0) * ${((SIDE - 1) / SIDE).toFixed(6)} + ${(0.5 / SIDE).toFixed(6)}).rgb;
      c *= 1.0 - edge * (0.3 + 0.28 * edge);
      // Le grain se voit surtout dans les milieux ; ailleurs il en reste juste assez pour qu'un ciel ne fasse pas de marches.
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      vec2 grain = rand(gl_FragCoord.xy + fract(vec2(time * 7.31, time * 5.17)) * 173.0);
      gl_FragColor = vec4(c + (grain.x + grain.y - 1.0) * (0.0042 + 0.02 * l * (1.0 - l)), 1.0);
    }`,
};
/** Secondes pour passer d'une ambiance à l'autre. */
const FADE = 1.6;

export class Film extends ShaderPass {
  private tables = Object.fromEntries(MOODS.map((m) => [m, new Table(LOOKS[m])])) as Record<Mood, Table>;
  private pixels = new Uint16Array(LAYER * SIDE).fill(HALVES[4095]);
  private lut = new THREE.Data3DTexture(this.pixels, SIDE, SIDE, SIDE);
  /** L'ambiance du moment, et celle que la table montre déjà. */
  readonly mood = blend({});
  private laid = blend({});
  /** Prochaine tranche à refaire ; au bout, la table part à la carte graphique. */
  private at = SIDE;
  private spare = 0;
  private deck = false;

  constructor() {
    super(SHADER);
    const { lut } = this;
    lut.type = THREE.HalfFloatType;
    lut.minFilter = lut.magFilter = THREE.LinearFilter;
    lut.wrapS = lut.wrapT = lut.wrapR = THREE.ClampToEdgeWrapping;
    lut.unpackAlignment = 1;
    this.uniforms.tLut.value = lut;
    this.lay(SIDE);
  }

  /** Où l'on est et ce qui arrive ; `dt` en secondes, l'infini pour y être tout de suite. */
  feel(dt: number, scene: Scene) {
    // On entre et on sort de l'abordage par un battement de noir : là, pas de fondu.
    const jump = dt === Infinity || !!scene.deck !== this.deck;
    this.deck = !!scene.deck;
    const goal = blend(scene), k = jump ? 1 : 1 - Math.exp(-dt / FADE);
    for (const m of MOODS) this.mood[m] += (goal[m] - this.mood[m]) * k;
    if (this.at === SIDE) {
      if (MOODS.every((m) => Math.abs(this.mood[m] - this.laid[m]) < 0.004)) return this.ahead();
      this.at = 0;
    }
    if (!this.at) Object.assign(this.laid, this.mood);
    if (jump) {
      this.at = 0;
      Object.assign(this.laid, this.mood);
    }
    this.lay(jump ? SIDE : 6);
  }

  /** Mélange quelques tranches de plus. */
  private lay(slices: number) {
    if (this.at === SIDE) this.at = 0;
    const { pixels, laid, tables } = this;
    const used = MOODS.filter((m) => laid[m] > 0.002), all = used.reduce((n, m) => n + laid[m], 0);
    for (const end = Math.min(SIDE, this.at + slices); this.at < end; this.at++) {
      for (const m of used) tables[m].slice(this.at);
      for (let i = this.at * LAYER, last = i + LAYER; i < last; i += 4) {
        let r = 0, g = 0, b = 0;
        for (const m of used) {
          const { data } = tables[m], w = laid[m];
          r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w;
        }
        pixels[i] = HALVES[Math.round(r / all)]; pixels[i + 1] = HALVES[Math.round(g / all)]; pixels[i + 2] = HALVES[Math.round(b / all)];
      }
    }
    if (this.at === SIDE) this.lut.needsUpdate = true;
  }

  /** Rien ne change : on développe d'avance une tranche des autres ambiances, pour que le jour venu elles soient prêtes. */
  private ahead() {
    for (; this.spare < SIDE * MOODS.length; this.spare++) if (this.tables[MOODS[Math.floor(this.spare / SIDE)]].slice(this.spare % SIDE)) return;
  }

  override dispose() {
    this.lut.dispose();
    super.dispose();
  }
}
