import type { Bout } from '../boarding/session';

/** Où en est l'abordage, de 0 (on se jauge) à 1 (une porte va céder). */
export function boil({ regle }: Bout) {
  return regle ? Math.min(1, Math.max(Math.abs(regle.front) ** 1.4, Math.min(1, regle.t / 60) * 0.35)) : 0.1;
}
