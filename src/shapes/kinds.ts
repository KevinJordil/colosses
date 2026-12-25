import type { Plan } from '../plans';
import { scissorSpec } from './scissor';

/** Une transformation refait toute une région de la machine. Une seule par région. */
export type Region = 'dessous' | 'corps' | 'ciel' | 'nez' | 'queue';
export type ShapeId = 'geantes' | 'ciseaux' | 'soufflet' | 'voiles' | 'grue' | 'foreuse' | 'machoires' | 'attelage';

export interface ShapeKind {
  name: string;
  region: Region;
  /** Ce qu'on lit en premier sur la carte, puis en petit. */
  big: string;
  what: string;
  /** Mot affiché sur la jauge quand la touche Espace sert à ça. */
  key?: string;
}

export const SHAPES: Record<ShapeId, ShapeKind> = {
  geantes: { name: 'Deux roues géantes', region: 'dessous', big: 'Écrase', what: 'épaves et ruines sous tes roues' },
  ciseaux: { name: 'Ciseaux géants', region: 'dessous', big: 'Bondit', what: 'et écrase en retombant, avec Espace', key: 'Saut' },
  soufflet: { name: 'Grand soufflet', region: 'corps', big: 'Aspire', what: 'les débris tout autour' },
  voiles: { name: 'Voiles de tempête', region: 'ciel', big: 'Vogue', what: 'poussé par la tempête' },
  grue: { name: 'Grue de chantier', region: 'ciel', big: 'Pêche', what: 'les épaves toute seule' },
  foreuse: { name: 'Foreuse géante', region: 'nez', big: 'Plonge', what: 'sous le sable avec Espace', key: 'Plongée' },
  machoires: { name: 'Mâchoires', region: 'nez', big: '+1 taille', what: 'd’épaves, avalées d’un coup' },
  attelage: { name: 'Attelage en V', region: 'queue', big: '×3', what: 'de largeur grattée' },
};
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];
/** Vermillon de chantier : aucune rareté ne l'utilise. */
export const SHAPE_COLOR = '#ff5a3c';

/** Niveaux où le tirage n'est fait que de transformations. */
export const SHAPE_LEVELS = [3, 6, 10];
/** Chance qu'un cœur de géant en glisse une parmi ses cartes. */
export const SHAPE_ODDS = 0.2;

/** Longueur que le soufflet ajoute au milieu de la caisse. */
export const pleats = (plan: Plan) => plan.l * 0.46 + 1.1 * plan.u;
/** Où la caisse est coupée en deux pour le soufflet : jamais dans la trémie. */
export const seam = (plan: Plan) => plan.l * { chenilles: -0.16, roues: 0, pattes: 0.26 }[plan.base];
/** Rayon des deux roues géantes. */
export const giantRadius = (plan: Plan) => Math.max(plan.h * 0.95, Math.min(plan.l * 0.5, Math.max(plan.h * 1.4, plan.w * 0.8))) + 0.7 * plan.u;
export const giantWidth = (plan: Plan) => 0.62 * plan.u + plan.w * 0.1;
/** Hauteur de la caisse au repos sur ses ciseaux. */
export const scissorRest = (plan: Plan) => scissorSpec(plan).lift;

/** La foreuse : rayon du fût, longueur du cône, et où le cône commence. */
export const drillRadius = (plan: Plan) => ((plan.w + plan.h) / 4) * 1.22;
export const drillLength = (plan: Plan) => Math.max(plan.w, plan.h) * 0.95 + plan.l * 0.4;
/** Longueur du museau ajouté devant les mâchoires. */
export const snout = (plan: Plan) => plan.l * 0.3 + 0.9 * plan.u;

/** Une voile, une grue ou une foreuse rase la caisse à cette hauteur : il ne reste qu'un pont. */
export function deckAt(plan: Plan) {
  const { base, h, u, specs, mount } = plan;
  if (base === 'roues') return h * 0.3;
  if (base === 'pattes') return h * 0.02;
  // Au tiers de la chaudière, qui est posée plus ou moins haut selon les chenilles.
  const shoes = Math.max(...specs.map((s) => (s.kind === 'track' ? s.height : 0))) - mount.ride;
  return Math.max(shoes + 0.16 * u, -h * 0.32) + h * 0.36;
}

/** Où la caisse se fend pour devenir une gueule : tout ce qui est au-dessus se soulève. */
export const gumAt = (plan: Plan) => (plan.base === 'roues' ? plan.h * 0.02 : deckAt(plan));

/** Les cotes d'une machine transformée. Fonction pure, comme le plan de départ. */
export function reshape(stock: Plan, shapes: ShapeId[]): Plan {
  if (!shapes.length) return stock;
  const has = (id: ShapeId) => shapes.includes(id);
  const { u, w, h } = stock;
  const plan: Plan = { ...stock, shapes, stock, mount: { ...stock.mount }, handling: { ...stock.handling }, intake: { ...stock.intake } };
  let wide = 1;
  if (has('soufflet')) {
    const gap = pleats(stock);
    const [cut, half] = [seam(stock), gap / 2];
    plan.gap = gap;
    plan.l += gap;
    const push = (z: number) => z + (z >= cut ? half : -half);
    // Une seule chenille d'un bout à l'autre : on la coupe avec la caisse, sinon une moitié pend dans le vide.
    const lame = ![-1, 1].every((side) => stock.specs.some((s) => (s.z - cut) * side > 0));
    plan.specs = stock.specs.flatMap((s) => {
      if (s.kind !== 'track' || !lame) return [{ ...s, z: push(s.z) }];
      return [-1, 1].map((side) => {
        const end = s.z + (side * s.length) / 2;
        // Le bout reste où il était ; la coupe s'arrête un peu avant le soufflet.
        const length = Math.max(s.height * 1.5, Math.abs(end - cut) - 0.1 * u);
        return { ...s, length, z: end - (side * length) / 2 + side * half, steep: s.steep && side > 0 };
      });
    });
    plan.legs = stock.legs.map((s) => ({ ...s, z: push(s.z) }));
    const [x, y, z] = stock.intake.at;
    plan.intake.at = [x, y, push(z)];
    plan.reach += half;
    wide *= 1.16;
  }
  if (has('geantes')) {
    const r = giantRadius(stock);
    plan.specs = [];
    plan.legs = [];
    plan.gait = null;
    plan.mount.ride = r - h * 0.12;
    plan.handling.girth = w / 2 + 0.5 * u + giantWidth(stock) * 1.1;
    plan.handling.pivot = 1;
    wide *= 1.22;
  }
  if (has('ciseaux')) {
    plan.lift = scissorRest(stock);
    plan.mount.ride += plan.lift;
    wide *= 1.24;
  }
  if (has('foreuse')) {
    // La gueule passe sous la foreuse, devant.
    plan.intake = { mode: 'front', at: [0, -h * 0.16, plan.l * 0.4], w: w * 0.86 };
    wide *= 1.16;
  }
  if (has('machoires')) {
    plan.intake = { mode: 'front', at: [0, gumAt(stock) + h * 0.12, plan.l * 0.36], w: w * 1.02 };
    wide *= 1.14;
  }
  if (has('voiles') || has('grue') || has('foreuse')) {
    // Avec des mâchoires, c'est la mâchoire du haut qu'on rase : il en reste une épaisseur.
    plan.deck = has('machoires') ? Math.max(deckAt(stock), gumAt(stock)) + h * 0.26 : deckAt(stock);
    const [x, , z] = plan.intake.at;
    if (plan.intake.mode === 'top') plan.intake.at = [x, plan.deck + 0.5 * u, z];
    if (has('voiles') || has('grue')) wide *= 1.28;
  }
  if (has('attelage')) wide *= 1.32;
  plan.view *= Math.min(1.6, wide);
  return plan;
}
