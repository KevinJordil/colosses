import type { DriveId, Gait, LegSpec, Mount, TrackSpec, WheelSpec } from './drives';
import type { Form, Size } from './evolution';
import type { Handling } from './pilot';
import type { V3 } from './parts';
import { reshape, type ShapeId } from './shapes/kinds';

/** Remorque d'un train de la route. */
export interface TrailerPlan {
  w: number;
  h: number;
  l: number;
  specs: WheelSpec[];
  mount: Mount;
  /** De l'attelage à l'essieu, et de l'essieu au centre. */
  drawbar: number;
  axle: number;
}

/** Les cotes d'une machine : tout le reste (corps, train, modules, caméra) s'en déduit. */
export interface Plan {
  base: DriveId;
  forms: Form[];
  size: Size;
  /** Corps, centré sur l'origine. */
  w: number;
  h: number;
  l: number;
  /** Échelle des modules et des détails. */
  u: number;
  mount: Mount;
  specs: (TrackSpec | WheelSpec)[];
  legs: LegSpec[];
  gait: Gait | null;
  trailers: TrailerPlan[];
  handling: Handling;
  /** Par où ça mange : devant, ou par le dessus. */
  intake: { mode: 'front' | 'top'; at: V3; w: number };
  /** Distance d'attrape, depuis le centre. */
  reach: number;
  /** Distance de caméra confortable. */
  view: number;
  /** Transformations montées, et les cotes d'avant : la caisse se découpe dans l'ancienne. */
  shapes: ShapeId[];
  stock?: Plan;
  /** Hauteur de la caisse au-dessus de son châssis, au repos. */
  lift?: number;
  /** Caisse rasée à cette hauteur : il ne reste qu'un pont. */
  deck?: number;
  /** Là où la tôle est coupée, quand un pont-batterie est posé dessus : `deck` est alors son toit. */
  cut?: number;
  /** Longueur du soufflet entre les deux moitiés. */
  gap?: number;
}

/**
 * Vitesse de pointe par taille, en m/s. Règle : la plus lente des petites bat toujours
 * la plus rapide des grosses, même moteur gonflé à fond (+10 %). Seule la pleine vapeur (steam.ts) passe outre :
 * une grosse lancée tout droit rattrape une petite qui tourne en rond.
 */
export const PACE: Record<DriveId, [number, number, number]> = {
  roues: [12.5, 10.7, 9.3],
  pattes: [11.5, 10, 8.8],
  chenilles: [10.8, 9.4, 8.2],
};

/** Cuisse, jambe, pied : aucune paire. */
const LEGS: NonNullable<LegSpec['look']>[] = [
  ['conduit', 'vis', 'tampon'],
  ['colonne', 'bielle', 'cloche'],
  ['rails', 'ressort', 'herse'],
  ['bielle', 'colonne', 'lingots'],
  ['rails', 'conduit', 'cloche'],
  ['conduit', 'rails', 'tampon'],
  ['colonne', 'ressort', 'herse'],
  ['bielle', 'vis', 'lingots'],
];

/** Le corps d'une base et de ses choix de croissance. Fonction pure : tous les joueurs voient la même machine. */
export function planOf(base: DriveId, forms: Form[], shapes: ShapeId[] = []): Plan {
  return reshape(stockPlan(base, forms), shapes);
}

function stockPlan(base: DriveId, forms: Form[]): Plan {
  const size = (1 + forms.length) as Size;
  const i = size - 1;
  const a = forms.filter((f) => f === 'A').length;
  const b = forms.length - a;
  // En plus de changer de forme, tout grossit d'un coup : c'est là qu'est le frisson.
  const g = [1, 1.35, 1.8][i];
  const u = [1, 2, 3.5][i];
  const common = { base, forms, size, u, shapes: [] };
  const pace = (turn: number, pivot: number): Omit<Handling, 'girth'> => ({ speed: PACE[base][i], turn, pivot, acceleration: [7.5, 6, 5][i], turnEase: [4, 2.6, 1.8][i] });

  if (base === 'chenilles') {
    const [w, l, h] = [g * 4.2 * 1.6 ** a * 1.3 ** b, g * 6.8 * 1.4 ** a * 1.85 ** b, g * 2.7 * 1.42 ** i];
    const [th, tw] = [g * 2.4 * 1.3 ** i, g * 1.5 * 1.32 ** i];
    // Large, elle s'assied sur ses chenilles ; étroite, elle est posée entre elles.
    const ride = (a ? th + 0.35 * u : 0.8 * u) + h / 2;
    const specs: TrackSpec[] = [];
    const abreast = 1 + a;
    const along = 1 + b;
    for (const s of [-1, 1]) {
      for (let n = 0; n < abreast; n++) {
        // Trois de front : la dernière est seule au milieu, sous la quille. Entre deux chenilles il reste de quoi loger ce qui les porte.
        if (n === 2 && s > 0) continue;
        const x = n === 2 ? 0 : a ? w / 2 + tw * 0.2 - n * tw * (a > 1 ? 1.13 : 1.2) : w / 2 + tw * 0.62;
        for (let m = 0; m < along; m++) {
          const slot = (l * 1.08) / along;
          // Deux trains qui ne viennent pas du même engin : à gauche il est plus bas, à droite il a le nez relevé.
          specs.push({ kind: 'track', x: s * x, z: -l * 0.54 + slot * (m + 0.5), length: slot * 0.95, height: th * (n || m % 2 ? 0.9 : 1) * (s > 0 ? 0.84 : 1), width: tw * (a ? 0.9 : 1), steep: s < 0 && m === along - 1 });
        }
      }
    }
    return {
      ...common, w, h, l, specs, legs: [], gait: null, trailers: [],
      mount: { ride, k: th / 8.6, arm: [w * 0.4, a ? -h * 0.5 : -h * 0.36], piston: [w * 0.45, th + 0.14 * u - ride], roof: th + 0.16 * u - ride },
      handling: { ...pace([1.1, 0.85, 0.68][i], 0.85), girth: w / 2 + tw * (a ? 0.7 : 1.3) },
      intake: { mode: 'front', at: [0, -h * 0.16, l * 0.4], w: w * 0.8 },
      reach: l * 0.5 + 10 + u * 3.5,
      view: Math.max(l, w * 1.5) * 1.5 + 13,
    };
  }

  if (base === 'roues') {
    const [w, l, h] = [g * 2.7 * 1.38 ** a * 1.62 ** b, g * 6.6 * 1.32 ** a * 1.5 ** b, g * 2.2 * 1.38 ** a * 1.6 ** b];
    const r = g * 1.12 * 1.32 ** a * 1.78 ** b;
    const ww = r * 0.95;
    const x = w / 2 + ww * 0.5;
    const specs: WheelSpec[] = [];
    for (const s of [-1, 1]) {
      // Devant : un rouleau de chaussée à droite, un pneu de mine à gauche. Plus écartés que les autres : ils braquent sans toucher la coque.
      const k = s > 0 ? 0.98 : 0.74;
      specs.push({ kind: 'wheel', x: s * (x + ww * 0.2), z: l * 0.34, radius: r * k, width: ww * (s > 0 ? 0.9 : 0.95), steers: true, look: s > 0 ? 'pneu' : 'rouleau' });
    }
    // Derrière, à droite, une roue de batteuse démesurée ; à gauche, tout ce qu'il faut pour la rattraper.
    const giant = Math.min(r * 1.62, l * 0.27);
    specs.push({ kind: 'wheel', x: -(w / 2 + ww * 0.58), z: -l * 0.24, radius: giant, width: ww * 0.72, steers: false, look: 'batteuse' });
    const gap = l * 0.58 - giant - r * 0.74;
    // La petite tient entre la géante et ce que balaie le rouleau quand il braque.
    const room = l * 0.58 - giant - Math.hypot(r * 0.74, ww * 0.475);
    if (gap > r) specs.push({ kind: 'wheel', x: -x, z: -l * 0.24 + giant + room / 2, radius: room * 0.43, width: ww * 0.8, steers: false, look: 'locomotive' });
    for (let n = 0, z = -l * 0.42; n < 3; n++) {
      const [most, next] = [[0.92, 0.6], [0.6, 0.72], [0.72, 0]][n];
      if (n && z + r * (most + 0.98) > l * 0.34) break;
      const k = Math.min(most, (l * 0.34 - z) / r - 1.12);
      specs.push({ kind: 'wheel', x, z, radius: r * k, width: ww * (n % 2 ? 0.8 : 1), steers: false, look: n % 2 ? 'locomotive' : 'pneu' });
      z += r * (k + next + 0.04);
    }
    const ride = r * 1.35 + h * 0.36;
    const trailers = Array.from({ length: a }, (): TrailerPlan => {
      const [tw, tl, th, tr] = [w * 1.08, l * 1.05, h * 1.02, r * 0.86];
      const wheels: WheelSpec[] = [];
      for (const s of [-1, 1]) for (const n of [0, 1]) wheels.push({ kind: 'wheel', x: s * (tw / 2 + tr * 0.5), z: -tl * 0.32 + n * tr * 2.2, radius: tr * [1, 0.72, 0.8, 1.12][n + (s > 0 ? 2 : 0)], width: tr * 0.85, steers: false, look: (['locomotive', 'pneu', 'rouleau', 'batteuse'] as const)[n + (s > 0 ? 2 : 0)] });
      return { w: tw, h: th, l: tl, specs: wheels, mount: { ride: tr * 1.5 + th * 0.42, k: tr / 7, arm: [tw * 0.5 - tr * 0.43, -th * 0.45], piston: [tw * 0.5, 0] }, drawbar: tl * 0.72 + r * 0.9, axle: tl * 0.18 };
    });
    return {
      ...common, w, h, l, specs, legs: [], gait: null, trailers,
      mount: { ride, k: r / 7, arm: [w * 0.5 - r * 0.43, -h * 0.46], piston: [w * 0.5, 0] },
      handling: { ...pace([1.05, 0.84, 0.68][i], 0.35), girth: w / 2 + ww * 1.1 },
      intake: { mode: 'top', at: [0, h * 0.42, -l * 0.27], w: w * 0.74 },
      reach: l * 0.5 + 15 + u * 5,
      view: (l + a * l * 0.6) * 1.55 + 12,
    };
  }

  const [w, l, h] = [g * 3.5 * 1.32 ** a * 1.28 ** b, g * 4.4 * 1.75 ** a * 1.25 ** b, g * 3.5 * 1.2 ** a * 1.75 ** b];
  const segment = g * 3.3 * 1.4 ** a * 1.62 ** b;
  const pairs = 2 + a;
  const legs: LegSpec[] = [];
  const spread = w * 0.5 + segment;
  // Devant, le tambour (sifter.ts) prend toute la largeur : les pieds passent de chaque côté, jamais dedans.
  const astride = Math.max(spread, w * 1.2 * [1, 1.15, 1.3][i] + segment * 0.36);
  for (let n = 0; n < pairs; n++) {
    const z = l * 0.4 - (n * l * 0.8) / (pairs - 1);
    // L'onde part de l'avant : une patte se lève quand celle de devant vient de se poser.
    const offset = (1 - n * 0.25) % 1;
    legs.push({ side: 1, z, offset, look: LEGS[(n * 2) % LEGS.length], ...(n ? {} : { spread: astride }) }, { side: -1, z, offset: (offset + 0.54) % 1, look: LEGS[(n * 2 + 1) % LEGS.length], ...(n ? {} : { spread: astride }) });
  }
  const hipY = -h / 2 + segment * 0.16;
  const ride = segment * 0.98 - hipY;
  return {
    ...common, w, h, l, specs: [], legs, trailers: [],
    mount: { ride, k: segment / 13, arm: [0, 0], piston: [0, 0] },
    gait: { segment, hip: [w * 0.5 + segment * 0.09, hipY], spread, cycle: [0.72, 1.15, 1.7][i], speed: PACE.pattes[i] },
    handling: { ...pace([1.4, 1.06, 0.82][i], 1), girth: w * 0.5 + segment * 0.8 },
    intake: { mode: 'top', at: [0, h * 0.5 + 0.34 * u, -l * 0.08], w: w * 0.62 },
    reach: l * 0.4 + 8 + u * 3.6,
    view: Math.max(l, h + segment) * 2 + 13,
  };
}
