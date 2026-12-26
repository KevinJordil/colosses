import { mix, noise, Path, smooth } from './noise';

/**
 * Rayon dans lequel on peut se déplacer. Deux fois plus de désert qu'au début (900 m), pour des machines moitié plus rapides.
 * Pas davantage : au-delà de 1310 m, une position ne tient plus dans ce que le réseau envoie (net/pose.ts).
 */
export const PLAY_RADIUS = 1300;

export type AreaId = 'sel' | 'dunes' | 'casse' | 'faille' | 'cheminees' | 'port' | 'cratere';
/** Un grand morceau de désert qui se reconnaît de loin, et ce qu'on y gagne. */
export interface Area {
  id: AreaId;
  name: string;
  /** Dit une fois, en y entrant. */
  hint: string;
  x: number;
  z: number;
  r: number;
}
export const AREAS: readonly Area[] = [
  { id: 'sel', name: 'Le Miroir', hint: 'sol dur, on va plus vite, mais on te voit de loin', x: 722, z: 498, r: 350 },
  { id: 'dunes', name: 'Les Hautes Dunes', hint: 'on s’y cache bien', x: -686, z: 621, r: 380 },
  { id: 'casse', name: 'La Casse', hint: 'le sable y est plein de ferraille', x: -867, z: -484, r: 290 },
  { id: 'faille', name: 'La Balafre', hint: 'un raccourci, et un piège', x: 29, z: -693, r: 180 },
  { id: 'cheminees', name: 'Les Cheminées', hint: 'des rochers pour s’abriter', x: 903, z: -419, r: 290 },
  { id: 'port', name: 'Le Port à sec', hint: 'des cargos échoués, et du métal tout autour', x: -130, z: 1040, r: 225 },
  { id: 'cratere', name: 'Le Cratère', hint: 'beaucoup de métal au fond, mais on en sort lentement', x: -470, z: -215, r: 190 },
];
const [SALT, DUNES, SCRAP, , STACKS, PORT, PIT] = AREAS;

/** Le fond de la faille : un chemin direct entre la Casse et les Cheminées. */
export const GASH = new Path([[-650, -571], [-390, -621], [-173, -751], [29, -701], [238, -621], [448, -715], [657, -650]], 14, 150);
/** Profondeur, demi-largeur du fond et largeur de chaque paroi. */
const DEEP = 27;
const FLOOR = 25;
const WALL = 27;

/** Les rochers des Cheminées : position, rayon, hauteur. */
export const STACK_ROCKS: readonly (readonly [number, number, number, number])[] = [
  [820, -311, 17, 46], [998, -336, 23, 58], [770, -470, 12, 30], [1085, -470, 19, 44], [958, -489, 13, 46], [1017, -599, 22, 42], [852, -574, 18, 54], [751, -362, 9, 22], [1113, -362, 11, 27], [958, -232, 10, 25], [740, -600, 14, 38], [1122, -588, 16, 44], [1046, -210, 13, 30],
];

/** Part d'une zone en ce point ; son bord est irrégulier. */
function blob(area: Area, x: number, z: number) {
  const ax = area.x, az = area.z, r = area.r;
  const dx = x - ax, dz = z - az;
  if (dx * dx + dz * dz > r * r * 1.44) return 0;
  const d = Math.sqrt(dx * dx + dz * dz) / r;
  return 1 - smooth(d + (noise(x / 75 + ax, z / 75 + az) - 0.5) * 0.36, 0.76, 1);
}

/** Ce que le sol est, en un point. Tout va de 0 à 1. */
export interface Lie {
  salt: number;
  dunes: number;
  scrap: number;
  stacks: number;
  /** La vase sèche du port. */
  port: number;
  /** Le cratère : ce qui en dépend, son fond, et la hauteur de sa cuvette ici. */
  pit: number;
  hole: number;
  bowl: number;
  /** Fond et parois de la faille, puis ses abords. */
  gash: number;
  bank: number;
  /** Profondeur de la faille ici, en mètres. */
  deep: number;
  /** Un rocher, et sa hauteur. */
  rock: number;
  /** La falaise du bord du monde. */
  rim: number;
}
/** Marches de la roche : des bancs durs et des pentes, comme dans un vrai canyon. */
const ledges = (t: number, n: number) => {
  const k = t * n;
  const f = k - Math.floor(k);
  return mix(t, (Math.floor(k) + smooth(f, 0.35, 0.95)) / n, 0.75);
};

/** Un trou de météore : une couronne ébréchée, une cuvette, un fond plat. */
function crater(px: number, pz: number, x: number, z: number, out: Lie) {
  const d = Math.sqrt(px * px + pz * pz) / PIT.r + (noise(x / 48 + 13, z / 48) - 0.5) * 0.13;
  // Deux brèches où la couronne est presque à terre : par là, une grosse machine entre et sort lancée.
  const way = (px * 0.8 - pz * 0.6) / (Math.sqrt(px * px + pz * pz) || 1);
  const crest = (9 + 11 * noise(x / 95 + 3, z / 95 + 21)) * (1 - 0.8 * smooth(Math.abs(way), 0.82, 0.97));
  out.bowl = d < 0.8 ? mix(-17, crest, smooth(d, 0.36, 0.8)) : crest * (1 - smooth(d, 0.8, 1.22));
  out.hole = 1 - smooth(d, 0.36, 0.5);
  out.pit = 1 - smooth(d, 0.95, 1.22);
}

/** Lit le sol dans `out`, sans rien allouer : le relief l'appelle un million de fois. */
export function lieOf(x: number, z: number, out: Lie): Lie {
  const r = Math.sqrt(x * x + z * z);
  out.salt = blob(SALT, x, z);
  out.dunes = blob(DUNES, x, z);
  out.scrap = blob(SCRAP, x, z);
  out.stacks = blob(STACKS, x, z);
  out.port = blob(PORT, x, z);
  out.pit = out.hole = out.bowl = 0;
  const px = x - PIT.x, pz = z - PIT.z;
  if (px * px + pz * pz < PIT.r * PIT.r * 1.7) crater(px, pz, x, z, out);
  out.gash = out.bank = out.deep = out.rock = out.rim = 0;
  const line = x > -810 && x < 810 && z > -910 && z < -460 ? GASH.near(x, z) : null;
  if (line) {
    const d = Math.abs(line.d) + (noise(x / 24 + 60, z / 24) - 0.5) * 15;
    // Aux deux bouts, on y descend en pente douce.
    const end = smooth(Math.min(line.along, GASH.length - line.along), 4, 150);
    out.deep = DEEP * end;
    out.gash = ledges(1 - smooth(d, FLOOR, FLOOR + WALL), 3);
    out.bank = (1 - smooth(Math.abs(line.d), 60, 148)) * smooth(Math.min(line.along, GASH.length - line.along), 0, 60);
  }
  if (out.stacks > 0) for (const [rx, rz, rr, tall] of STACK_ROCKS) {
    const d = Math.hypot(x - rx, z - rz) / rr;
    if (d > 2.4) continue;
    const wild = d + (noise(x / 9 + rx, z / 9) - 0.5) * 0.5;
    out.rock = Math.max(out.rock, ledges(1 - smooth(wild, 0.62, 1.12), 3) * tall + (1 - smooth(d, 0.9, 2.3)) * 5);
  }
  if (r > PLAY_RADIUS - 40) {
    // Des contreforts et des ravines, plutôt qu'un mur rond.
    const wild = r + (noise(x / 70 + 40, z / 70) - 0.5) * 26 + (noise(x / 21, z / 21 + 9) - 0.5) * 12;
    out.rim = ledges(smooth(wild, PLAY_RADIUS + 18, PLAY_RADIUS + 62), 4);
  }
  return out;
}
/** Un cargo échoué. La longueur est selon `yaw`, étrave devant ; `part` : ce qu'il en reste, de la poupe (0) à l'étrave (1). */
export interface Ship {
  x: number;
  z: number;
  yaw: number;
  long: number;
  wide: number;
  tall: number;
  roll: number;
  pitch?: number;
  /** Enfoncé dans la vase d'autant. */
  sunk: number;
  part?: [number, number];
}
/** Le premier est cassé en deux : la route du Quai passe entre ses moitiés. */
export const SHIPS: readonly Ship[] = [
  { x: -51, z: 1000, yaw: -1.5, long: 150, wide: 23, tall: 17, roll: 0.07, sunk: 3, part: [0, 0.48] },
  { x: -98, z: 1012, yaw: -1.68, long: 150, wide: 23, tall: 17, roll: -0.16, pitch: 0.03, sunk: 4.5, part: [0.5, 1] },
  { x: -262, z: 1112, yaw: 0.62, long: 118, wide: 19, tall: 14, roll: 0.24, sunk: 3.4 },
  { x: 62, z: 1132, yaw: 2.5, long: 44, wide: 11, tall: 7.5, roll: -0.3, sunk: 1.8 },
];

export const newLie = (): Lie => ({ salt: 0, dunes: 0, scrap: 0, stacks: 0, port: 0, pit: 0, hole: 0, bowl: 0, gash: 0, bank: 0, deep: 0, rock: 0, rim: 0 });
const lie = newLie();

/** La zone où se trouve ce point, ou rien : le reste du désert n'a pas de nom. */
export function areaAt(x: number, z: number): Area | null {
  const l = lieOf(x, z, lie);
  if (l.gash > 0.9 && l.deep > 14) return AREAS[3];
  if (l.salt > 0.55) return SALT;
  if (l.dunes > 0.55) return DUNES;
  if (l.scrap > 0.55) return SCRAP;
  if (l.port > 0.55) return PORT;
  if (l.pit > 0.55) return PIT;
  return l.stacks > 0.55 ? STACKS : null;
}

/** Sol dur : le sel, la vase sèche du port, et le fond de la faille. De 0 à 1. */
export function firmAt(x: number, z: number) {
  const l = lieOf(x, z, lie);
  return Math.max(l.salt, l.port * 0.6, l.deep > 14 ? smooth(l.gash, 0.85, 0.98) * 0.75 : 0);
}

/** Métal caché du sable, zone par zone : beaucoup à la Casse, au fond du cratère et autour des cargos, rien dans le sel ni dans la roche. */
export function wealthAt(x: number, z: number) {
  const l = lieOf(x, z, lie);
  return { more: Math.max(l.scrap, l.hole, l.port * 0.55), less: Math.max(l.salt, l.gash, Math.min(1, l.rock), l.rim) };
}
