import { firmAt, GASH, lieOf, PLAY_RADIUS, STACK_ROCKS, type Lie } from './areas';
import { Path, smooth } from './noise';

/** Demi-largeur de l'asphalte, en mètres. */
export const ROAD_HALF = 8;
/** Jusqu'où la route se fait sentir dans le relief. */
export const ROAD_REACH = 34;

/** Ce qu'il reste des routes. Elles relient les zones et se croisent : c'est là qu'on se rencontre. */
const DRAWN: { name: string; points: [number, number][] }[] = [
  // D'un bord à l'autre par le milieu, au ras du Miroir.
  { name: 'La Nationale', points: [[-915, -95], [-790, -80], [-640, -62], [-380, 38], [-160, 22], [40, -28], [250, 14], [470, 48], [690, 18], [800, 30], [915, 62]] },
  // L'autre traversée ; elle plonge dans la Balafre et en ressort.
  { name: 'La Vieille', points: [[168, 915], [160, 800], [118, 640], [38, 430], [62, 215], [20, 0], [-14, -170], [14, -330], [24, -480], [-6, -630], [26, -752], [40, -915]] },
  // La boucle au pied des Hautes Dunes.
  { name: 'La Rocade', points: [[-606, -300], [-628, -190], [-634, -62], [-540, 60], [-330, 150], [-196, 330], [-90, 540], [118, 640], [300, 700], [450, 660], [540, 560]] },
  // L'autre boucle, entre les Cheminées.
  { name: 'La Corniche', points: [[566, 32], [636, -100], [628, -270], [636, -390], [520, -560], [290, -712], [26, -752], [-230, -722], [-430, -640], [-560, -500], [-606, -300]] },
];

export interface Road {
  name: string;
  path: Path;
  /** Le tracé, un point tous les huit mètres environ. */
  points: readonly [number, number][];
}
export const ROADS: readonly Road[] = DRAWN.map(({ name, points }) => {
  const path = new Path(points, 8, ROAD_REACH);
  return { name, path, points: path.points };
});

/** 1 sur la route, 0 à côté. */
export function roadAt(x: number, z: number): number {
  let best = 0;
  for (const { path } of ROADS) {
    const near = path.near(x, z);
    if (near) best = Math.max(best, 1 - smooth(Math.abs(near.d), ROAD_HALF, ROAD_HALF + 4));
  }
  // Contre la falaise, le sable a tout repris.
  return best && best * smooth(Math.hypot(x, z), PLAY_RADIUS - 12, PLAY_RADIUS - 40);
}

/** Ce que le sol ajoute à la vitesse de pointe, pour toutes les machines pareil. */
export const ROAD_PACE = 0.35;
export const FIRM_PACE = 0.2;
export const paceAt = (x: number, z: number) => 1 + Math.max(ROAD_PACE * roadAt(x, z), FIRM_PACE * firmAt(x, z));

const lie: Lie = { salt: 0, dunes: 0, scrap: 0, stacks: 0, gash: 0, bank: 0, deep: 0, rock: 0, rim: 0 };
/** Peut-on poser ici quelque chose de rayon `r` sans boucher une route, la faille ou un rocher ? Pour les ruines, les géants, les départs. */
export function openGround(x: number, z: number, r: number): boolean {
  if (Math.hypot(x, z) > PLAY_RADIUS - r - 25) return false;
  if (STACK_ROCKS.some(([rx, rz, rr]) => Math.hypot(rx - x, rz - z) < rr * 1.6 + r)) return false;
  const line = GASH.near(x, z);
  if (line && Math.abs(line.d) < 58 + r) return false;
  if (lieOf(x, z, lie).gash > 0) return false;
  // Les plus gros débordent de la portée des tracés : on tâte aussi leur pourtour.
  for (let ring = 0; ring <= r; ring += 12) for (let i = 0; i < 12; i++) {
    const [px, pz] = [x + Math.sin(i * 0.524) * ring, z + Math.cos(i * 0.524) * ring];
    for (const { path } of ROADS) {
      const near = path.near(px, pz);
      if (near && Math.abs(near.d) < ROAD_HALF + 3) return false;
    }
    if (!ring) break;
  }
  return true;
}

/** Passer par une route vaut-il le détour ? Les points à suivre, ou null si tout droit va aussi vite. */
export function detour(from: { x: number; z: number }, to: { x: number; z: number }): { x: number; z: number }[] | null {
  const direct = Math.hypot(to.x - from.x, to.z - from.z);
  if (direct < 260) return null;
  let least = direct * 0.94;
  let best: { x: number; z: number }[] | null = null;
  for (const { path } of ROADS) {
    const { points, long } = path;
    let [a, b, da, db] = [0, 0, Infinity, Infinity];
    points.forEach(([x, z], i) => {
      if (Math.hypot(x, z) > PLAY_RADIUS - 45) return;
      const [near, far] = [Math.hypot(x - from.x, z - from.z), Math.hypot(x - to.x, z - to.z)];
      if (near < da) [a, da] = [i, near];
      if (far < db) [b, db] = [i, far];
    });
    const cost = da + db + Math.abs(long[b] - long[a]) / (1 + ROAD_PACE);
    if (a === b || cost >= least) continue;
    least = cost;
    best = [];
    for (let i = a, step = Math.sign(b - a) * 5; (b - i) * step > 0; i += step) best.push({ x: points[i][0], z: points[i][1] });
    best.push({ x: points[b][0], z: points[b][1] });
  }
  return best;
}
