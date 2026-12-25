/**
 * Le four : les gros travaux (une machine qui change de corps, des tôles à couler) se font par petits bouts,
 * quelques millisecondes par image, au lieu de figer l'écran.
 */

/** Une pièce qui attend d'être coulée ; `melt` ne fait rien si quelqu'un l'a déjà regardée. */
export interface Raw {
  melt(): void;
}
interface Job {
  steps: Iterator<unknown>;
  done: () => void;
  /** Depuis combien de temps il attend, en secondes de jeu. */
  age: number;
}

/** Millisecondes par image, et ce qu'on y ajoute par seconde d'attente : sur un petit ordinateur, mieux vaut finir. */
const SHARE = 4.5;
const HASTE = 7;

const raws = new Set<Raw>();
const jobs: Job[] = [];

export const kiln = {
  /** Met une pièce en attente. */
  wait: (raw: Raw) => void raws.add(raw),
  forget: (raw: Raw) => void raws.delete(raw),

  /** Lance un travail : chaque `yield` est un endroit où souffler. Renvoie de quoi l'annuler. */
  start(steps: Iterator<unknown>, done: () => void) {
    const job: Job = { steps, done, age: 0 };
    jobs.push(job);
    return () => {
      const i = jobs.indexOf(job);
      if (i >= 0) jobs.splice(i, 1);
    };
  },

  /** Coule une pièce en attente, s'il y en a. */
  one() {
    const [raw] = raws;
    if (!raw) return false;
    raws.delete(raw);
    raw.melt();
    return true;
  },

  /** À chaque image. */
  tick(dt: number) {
    if (!raws.size && !jobs.length) return;
    for (const j of jobs) j.age += dt;
    const end = performance.now() + SHARE + HASTE * (jobs[0]?.age ?? 0);
    do {
      // D'abord ce qui est déjà décrit : la suite du travail en a besoin.
      if (kiln.one()) continue;
      const job = jobs[0];
      if (!job) return;
      if (!job.steps.next().done) continue;
      jobs.splice(jobs.indexOf(job), 1);
      job.done();
    } while (performance.now() < end);
  },

  get waiting() {
    return { raws: raws.size, jobs: jobs.length };
  },
};

/** Fait tout le travail d'une traite. */
export function drain<T>(steps: Generator<unknown, T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value as T;
  }
}
