/** Ce qui a déjà raté, et combien de fois. */
export const faults = new Map<string, number>();

/**
 * Fait une chose, et si elle rate, le reste continue : une erreur dans un coin du jeu ne doit jamais figer l'image,
 * ni couper la parole aux autres joueurs. Elle est écrite dans la console la 1re fois, puis à la 10e, à la 100e…
 */
export function guard(name: string, what: () => void) {
  try {
    what();
  } catch (e) {
    const n = (faults.get(name) ?? 0) + 1;
    faults.set(name, n);
    if (Number.isInteger(Math.log10(n))) console.error(`Raté ${n} fois : « ${name} »`, e);
  }
}
