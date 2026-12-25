import type { Plan } from '../plans';

/** Angle des bras : tassés, au repos, détendus à fond. */
const [FLAT, CALM, WIDE] = [0.13, 0.56, 1.08];
/** Deux étages de X : assez pour monter haut, assez peu pour qu'on compte les bras. */
export const STAGES = 2;

/** Les cotes des ciseaux, déduites de la caisse d'origine. Fonction pure : le saut et le dessin lisent les mêmes. */
export function scissorSpec({ w, h, l, u, gait }: Plan) {
  /** Dessus du châssis, dans son repère. */
  const deck = gait ? gait.hip[1] + 0.2 * u : -h * 0.3;
  /** Longueur d'un bras, d'axe à axe : elle ne change jamais. */
  const arm = Math.min(h * 0.8 + 1.25 * u, w * 1.1, l * 0.8);
  const tall = (angle: number) => STAGES * arm * Math.sin(angle);
  const rest = tall(CALM);
  /** L'axe où toute la tour bascule, puis la première ligne d'axes au-dessus. */
  const pivot = deck + 0.62 * u;
  const foot = 0.1 * u;
  /** De la dernière ligne d'axes au ventre de la caisse : berceau et ressorts. */
  const cradle = (gait ? 1.95 : 1.45) * u;
  return { deck, arm, rest, low: tall(FLAT) - rest, high: tall(WIDE) - rest, pivot, foot, cradle, lift: pivot + foot + rest + cradle + h / 2 };
}
export type ScissorSpec = ReturnType<typeof scissorSpec>;
