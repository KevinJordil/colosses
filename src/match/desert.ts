import type { Size } from '../evolution';
import { seeded, wobble } from '../random';
import { openGround } from '../roads';
import { PLAY_RADIUS, type Obstacle } from '../terrain';

/**
 * Le désert d'une partie : des parts égales tournées autour du centre, une par joueur.
 * À trois ou moins, des parts sans personne s'intercalent : moins de petits géants, mais les mêmes gros à se disputer.
 * Deux petits géants devant soi, à la même distance pour tous quelle que soit la carte, et un troisième au milieu
 * de deux voisins, à qui l'aura : c'est la première rencontre. Un moyen à soi, un autre entre deux voisins, les énormes au milieu.
 * À deux, on commence à un quart de tour l'un de l'autre, pas aux deux bouts du monde.
 * D'autres dorment sous le sable : chaque tempête en découvre, de plus en plus gros et de plus en plus près du centre.
 * Ils étaient là depuis le début et ne servent qu'une fois : rien ne revient.
 * Fonction pure de la graine et du nombre de places : le même désert sur tous les ordinateurs.
 */
export interface Spot {
  size: Size;
  x: number;
  z: number;
  /** Vers où partent ses deux traînées. Sans direction : au hasard. */
  toward: ([number, number] | null)[];
  /** Seconde où une tempête le découvre ; absent : debout dès le départ. */
  rise?: number;
}
export interface Start {
  x: number;
  z: number;
  yaw: number;
}
export interface Desert {
  starts: Start[];
  giants: Spot[];
}

/** Encombrement d'un géant, au plus large. */
const REACH: Record<Size, number> = { 1: 11, 2: 18, 3: 29 };
/** Le géant qui rôde commence ici : personne d'autre. */
const PROWLER = { x: -110, z: 385, r: 170 };
/** Rayon laissé vide au centre : c'est là que tout se finit. */
export const HUB = 95;
/** Combien de parts, selon le nombre de joueurs. */
const PARTS = [3, 3, 4, 6, 4, 5, 6];
/** À quelle distance du centre on commence, en part du rayon : moins on est, plus on se rapproche. Entre 680 et 860 m du voisin. */
const HOME = [0.755, 0.755, 0.58, 0.55, 0.67, 0.74, 0.755];
const R = PLAY_RADIUS;

/** Secondes où le sable s'ouvre, sur une partie de vingt minutes : au plus fort de chaque tempête. */
const RISES = [0, 130, 290, 450, 610, 770];

type P = [number, number];
const polar = (a: number, r: number): P => [Math.sin(a) * r, Math.cos(a) * r];
const gap = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function desertFor(seed: number, count: number, obstacles: Obstacle[], haste = 1): Desert {
  const rng = seeded(seed + 77);
  const parts = PARTS[count] ?? count;
  const share = (Math.PI * 2) / parts;
  const flip = rng() < 0.5 ? -1 : 1;
  // Dans une partie courte, on commence un peu plus près : la première rencontre doit venir à temps.
  const home = R * (HOME[count] ?? 0.755) * (haste < 1 ? (count > 4 ? 0.88 : 0.8) : 1) + rng() * 8;
  /** Les parts habitées. */
  const lived = (i: number) => (count === 2 ? i < 2 : i % (parts / count) === 0);
  /** Angle jusqu'au joueur suivant. */
  const apart = count === 2 ? share : (Math.PI * 2) / Math.max(1, count);
  const near = 134 + rng() * 14;
  const lean = wobble(rng) * 0.3;
  const back = home + 74 + rng() * 10;
  // Le milieu exact entre deux voisins : personne n'y est avantagé.
  const frontFar = Math.max(R * 0.33, home * Math.cos(share / 2)) + wobble(rng) * 10;
  const outer = Math.min(share * 0.42, 0.37) * flip;
  const outerFar = R * 0.85 + wobble(rng) * 8;
  const heavy = R * 0.25 + rng() * 10;
  // Angle vu du centre pour que le second petit géant soit à la même distance que le premier.
  const aside = Math.acos((back * back + home * home - near * near) / (2 * back * home)) * flip;

  const lay = (turn: number) => {
    const starts = Array.from({ length: parts }, (_, i): P => polar(turn + i * share, home));
    const next = (i: number) => starts[(i + flip + parts) % parts];
    const groups: { size: Size; owner: number; at: P; toward: (P | null)[]; wave: number }[][] = Array.from({ length: 14 }, () => []);
    for (let i = 0; i < parts; i++) {
      const taken = lived(i);
      const a = turn + i * share;
      const [hx, hz] = starts[i];
      const inward = a + Math.PI + lean;
      const outerAt = polar(a + outer, outerFar);
      const half = (share / 2) * flip;
      const frontAt = polar(a + half, frontFar);
      const add = (group: number, wave: number, size: Size, at: P, toward: (P | null)[]) => groups[group].push({ size, owner: i, at, toward, wave });
      // Chez quelqu'un : de quoi commencer.
      if (taken) add(0, 0, 1, [hx + Math.sin(inward) * near, hz + Math.cos(inward) * near], [starts[i], null]);
      if (taken) add(1, 0, 1, [hx + Math.sin(inward + 1.05 * flip) * near * 1.15, hz + Math.cos(inward + 1.05 * flip) * near * 1.15], [starts[i], outerAt]);
      // Au milieu de deux voisins, aussi loin de l'un que de l'autre.
      if (taken && count > 1 && (count > 2 || !i)) add(1, 0, 1, polar(a + apart / 2, Math.max(R * 0.44, home * Math.cos(apart / 2) + 100)), [starts[i], polar(a + apart, home)]);
      if (taken) add(11, 0, 2, [hx + Math.sin(inward - 0.8 * flip) * 235, hz + Math.cos(inward - 0.8 * flip) * 235], [starts[i], null]);
      add(2, 0, 2, frontAt, [starts[i], next(i)]);
      add(3, 0, 3, polar(a + half, heavy), [polar(a + half, R * 0.6), [0, 0]]);
      // Les dormeurs : d'abord chez soi, puis entre voisins, puis au milieu.
      if (taken) add(4, 1, 1, polar(a - aside * 1.1, home + 50), [starts[i], polar(a - (aside * 1.1 + 0.4 * flip), R * 0.65)]);
      if (taken) add(5, 1, 2, outerAt, [starts[i], next(i)]);
      add(6, 2, 2, polar(a - half * 0.35, R * 0.55), [starts[i], [0, 0]]);
      if (taken) add(12, 2, 3, polar(a + half * 0.45, R * 0.47), [starts[i], [0, 0]]);
      if (taken) add(7, 3, 2, polar(a + half * 0.85, R * 0.78), [frontAt, starts[i]]);
      add(8, 3, 3, polar(a - half * 0.4, R * 0.4), [polar(a, R * 0.7), [0, 0]]);
      if (taken) add(13, 4, 2, polar(a - half * 0.75, R * 0.66), [starts[i], [0, 0]]);
      add(9, 4, 3, polar(a + half, R * 0.36), [frontAt, [0, 0]]);
      add(10, 5, 3, polar(a, R * 0.18), [[0, 0], polar(a, R * 0.6)]);
    }
    return { starts, giants: groups.flat() };
  };

  // Le terrain, lui, ne bouge pas : on tourne le tout jusqu'à gêner le moins possible.
  let best: { cost: number; starts: P[]; giants: ReturnType<typeof lay>['giants'] } | null = null;
  for (let n = 0; n < 14; n++) {
    const { starts, giants } = lay(rng() * share);
    let cost = 0;
    for (const s of starts.filter((_, i) => lived(i))) {
      for (const o of obstacles) cost += Math.max(0, o.r + 24 - gap(s, [o.x, o.z])) * 6;
      if (!openGround(s[0], s[1], 6)) cost += 260;
      cost += Math.max(0, PROWLER.r - gap(s, [PROWLER.x, PROWLER.z])) * 2;
    }
    const placed: { at: P; size: Size; wave: number }[] = [];
    for (const g of giants) {
      const reach = REACH[g.size];
      const free = (at: P) => Math.hypot(...at) < PLAY_RADIUS - reach - 25 && Math.hypot(...at) > HUB + reach
        && openGround(at[0], at[1], reach + 4)
        && obstacles.every((o) => gap(at, [o.x, o.z]) > o.r + reach + 22)
        && placed.every((p) => gap(at, p.at) > REACH[p.size] + reach + (p.wave === g.wave ? 62 : 22))
        && starts.every((s) => gap(at, s) > reach + (g.wave ? 20 : 60));
      const wish = g.at;
      const far = gap(wish, starts[g.owner]);
      // On s'écarte le moins possible, et surtout sans changer la distance au joueur.
      let found: P | null = free(wish) ? wish : null;
      let least = Infinity;
      if (!found) for (let r = 8; r <= 88; r += 8) for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        const at: P = [wish[0] + Math.sin(a) * r, wish[1] + Math.cos(a) * r];
        const price = r + Math.abs(gap(at, starts[g.owner]) - far) * 2.5;
        if (price < least && free(at)) [found, least] = [at, price];
      }
      if (found && found !== wish) cost += least;
      if (!found) cost += 400;
      g.at = found ?? wish;
      placed.push({ at: g.at, size: g.size, wave: g.wave });
    }
    if (!best || cost < best.cost - 1e-6) best = { cost, starts, giants };
  }
  const { starts, giants } = best!;
  return {
    starts: starts.filter((_, i) => lived(i)).map(([x, z]) => ({ x, z, yaw: Math.atan2(-x, -z) + lean + 0.5 * flip })),
    giants: giants.map(({ size, at: [x, z], toward, wave }) => ({ size, x, z, toward, ...(wave ? { rise: Math.round(RISES[wave] * haste) } : {}) })),
  };
}

/** Où revenir après une destruction : dans le cercle, loin des autres, sur du sable libre. */
export function refuge(rng: () => number, radius: number, obstacles: Obstacle[], others: { x: number; z: number }[]): Start {
  let best: Start = { x: 0, z: 0, yaw: 0 };
  let most = -Infinity;
  const rim = Math.min(radius - 25, PLAY_RADIUS * 0.86);
  for (let n = 0; n < 60; n++) {
    const [x, z] = polar(rng() * Math.PI * 2, rim * Math.sqrt(0.1 + 0.9 * rng()));
    if (obstacles.some((o) => o.r > 0 && gap([x, z], [o.x, o.z]) < o.r + 14)) continue;
    const alone = others.reduce((s, o) => Math.min(s, gap([x, z], [o.x, o.z])), R * 0.7);
    if (alone > most) [best, most] = [{ x, z, yaw: Math.atan2(-x, -z) }, alone];
  }
  return best;
}
