import { mix, noise, Path, smooth } from './noise';

/** Rayon dans lequel on peut se déplacer. */
export const PLAY_RADIUS = 900;

export type AreaId = 'sel' | 'dunes' | 'casse' | 'faille' | 'cheminees';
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
  { id: 'sel', name: 'Le Miroir', hint: 'sol dur, on va plus vite, mais on te voit de loin', x: 500, z: 345, r: 285 },
  { id: 'dunes', name: 'Les Hautes Dunes', hint: 'on s’y cache bien', x: -475, z: 430, r: 310 },
  { id: 'casse', name: 'La Casse', hint: 'le sable y est plein de ferraille', x: -600, z: -335, r: 235 },
  { id: 'faille', name: 'La Balafre', hint: 'un raccourci, et un piège', x: 20, z: -480, r: 130 },
  { id: 'cheminees', name: 'Les Cheminées', hint: 'des rochers pour s’abriter', x: 625, z: -290, r: 230 },
];
const [SALT, DUNES, SCRAP, , STACKS] = AREAS;

/** Le fond de la faille : un chemin direct entre la Casse et les Cheminées. */
export const GASH = new Path([[-450, -395], [-270, -430], [-120, -520], [20, -485], [165, -430], [310, -495], [455, -450]], 14, 150);
/** Profondeur, demi-largeur du fond et largeur de chaque paroi. */
const DEEP = 27;
const FLOOR = 23;
const WALL = 27;

/** Les rochers des Cheminées : position, rayon, hauteur. */
export const STACK_ROCKS: readonly (readonly [number, number, number, number])[] = [
  [560, -205, 15, 40], [700, -225, 21, 52], [520, -330, 12, 30], [768, -330, 17, 38], [668, -345, 13, 46],
  [715, -432, 20, 36], [585, -412, 16, 48], [505, -245, 9, 22], [790, -245, 11, 27], [640, -160, 10, 25],
];

/** Part d'une zone en ce point ; son bord est irrégulier. */
function blob({ x: ax, z: az, r }: Area, x: number, z: number) {
  const d = Math.hypot(x - ax, z - az) / r;
  if (d > 1.2) return 0;
  return 1 - smooth(d + (noise(x / 75 + ax, z / 75 + az) - 0.5) * 0.36, 0.76, 1);
}

/** Ce que le sol est, en un point. Tout va de 0 à 1. */
export interface Lie {
  salt: number;
  dunes: number;
  scrap: number;
  stacks: number;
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

/** Lit le sol dans `out`, sans rien allouer : le relief l'appelle un million de fois. */
export function lieOf(x: number, z: number, out: Lie): Lie {
  const r = Math.hypot(x, z);
  out.salt = blob(SALT, x, z);
  out.dunes = blob(DUNES, x, z);
  out.scrap = blob(SCRAP, x, z);
  out.stacks = blob(STACKS, x, z);
  out.gash = out.bank = out.deep = out.rock = out.rim = 0;
  const line = x > -620 && x < 620 && z > -680 && z < -230 ? GASH.near(x, z) : null;
  if (line) {
    const d = Math.abs(line.d) + (noise(x / 24 + 60, z / 24) - 0.5) * 15;
    // Aux deux bouts, on y descend en pente douce.
    const end = smooth(Math.min(line.along, GASH.length - line.along), 4, 125);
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
const lie: Lie = { salt: 0, dunes: 0, scrap: 0, stacks: 0, gash: 0, bank: 0, deep: 0, rock: 0, rim: 0 };

/** La zone où se trouve ce point, ou rien : le reste du désert n'a pas de nom. */
export function areaAt(x: number, z: number): Area | null {
  const l = lieOf(x, z, lie);
  if (l.gash > 0.9 && l.deep > 14) return AREAS[3];
  if (l.salt > 0.55) return SALT;
  if (l.dunes > 0.55) return DUNES;
  if (l.scrap > 0.55) return SCRAP;
  return l.stacks > 0.55 ? STACKS : null;
}

/** Sol dur : le sel, et le fond de la faille. De 0 à 1. */
export function firmAt(x: number, z: number) {
  const l = lieOf(x, z, lie);
  return Math.max(l.salt, l.deep > 14 ? smooth(l.gash, 0.85, 0.98) * 0.75 : 0);
}

/** Métal caché du sable, zone par zone : beaucoup à la Casse, rien dans le sel ni dans la roche. */
export function wealthAt(x: number, z: number) {
  const l = lieOf(x, z, lie);
  return { more: l.scrap, less: Math.max(l.salt, l.gash, Math.min(1, l.rock), l.rim) };
}
