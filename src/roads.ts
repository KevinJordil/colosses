import { firmAt, GASH, lieOf, newLie, PLAY_RADIUS, STACK_ROCKS } from './areas';
import { Path, smooth } from './noise';

/** Demi-largeur de l'asphalte, en mètres. */
export const ROAD_HALF = 8;
/** Jusqu'où la route se fait sentir dans le relief. */
export const ROAD_REACH = 34;

/** Ce qu'il reste des routes. Elles relient les zones et se croisent : c'est là qu'on se rencontre. */
const DRAWN: { name: string; points: [number, number][] }[] = [
  // D'un bord à l'autre par le milieu, au ras du Miroir.
  { name: 'La Nationale', points: [[-1322, -137], [-1141, -116], [-924, -90], [-549, 55], [-231, 32], [58, -40], [361, 20], [679, 69], [997, 26], [1156, 43], [1322, 90]] },
  // L'autre traversée ; elle plonge dans la Balafre et en ressort.
  { name: 'La Vieille', points: [[243, 1322], [231, 1156], [170, 924], [55, 621], [90, 311], [29, 0], [-20, -246], [20, -477], [35, -693], [-9, -910], [38, -1086], [58, -1322]] },
  // La boucle au pied des Hautes Dunes.
  { name: 'La Rocade', points: [[-875, -433], [-907, -274], [-916, -90], [-780, 87], [-477, 217], [-283, 477], [-130, 780], [170, 924], [433, 1011], [650, 953], [780, 809]] },
  // L'autre boucle, entre les Cheminées.
  { name: 'La Corniche', points: [[818, 46], [919, -144], [907, -390], [919, -563], [751, -809], [419, -1028], [38, -1086], [-332, -1043], [-621, -924], [-809, -722], [-875, -433]] },
  // Du milieu à la Casse, au ras du Cratère.
  { name: 'La Carrière', points: [[29, 0], [-150, -95], [-240, -235], [-395, -430], [-620, -455], [-875, -433]] },
  // Elle descend dans le Port et passe entre les deux moitiés d'un cargo.
  { name: 'Le Quai', points: [[-130, 780], [-92, 890], [-70, 1010], [-118, 1130], [-150, 1240], [-150, 1325]] },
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

const lie = newLie();
/** Peut-on poser ici quelque chose de rayon `r` sans boucher une route, la faille ou un rocher ? Pour les ruines, les géants, les départs. */
export function openGround(x: number, z: number, r: number): boolean {
  if (Math.hypot(x, z) > PLAY_RADIUS - r - 25) return false;
  if (STACK_ROCKS.some(([rx, rz, rr]) => Math.hypot(rx - x, rz - z) < rr * 1.6 + r)) return false;
  const line = GASH.near(x, z);
  if (line && Math.abs(line.d) < 58 + r) return false;
  if (lieOf(x, z, lie).gash > 0 || (lie.pit > 0 && lie.hole < 0.9)) return false;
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
  if (direct < 300) return null;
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
