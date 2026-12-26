import * as THREE from 'three';
import { trunnion } from './fittings';
import { BRASS, machinery, RUBBER } from './machinery';
import { Batch, DARK, IRON, metal, placed, riveted, type Mat } from './parts';
import type { Rng } from './random';
import { CASTING, nut, STEEL } from './relics';

// Un train de chenille, dessiné à l'échelle du géant : 8,6 de haut. Et ce qui le tient à la caisse : un arbre, pris dans une traverse qui
// coulisse entre deux glissières, sous deux vérins droits.

/** Une poulie du train : place le long du corps, hauteur, rayon jusqu'au milieu des patins. */
export type Pulley = [z: number, y: number, r: number];
export interface TrackLook {
  length: number;
  width: number;
  /** Côté de la caisse où il roule. */
  side: number;
  /** Tendeur devant, barbotin derrière, rouleau porteur en haut, puis les galets. */
  pulleys: Pulley[];
  /** L'arbre qui le tient à la caisse. */
  pivot: { y: number; z: number; /** Jusqu'où il sort, du milieu vers la caisse. */ reach: number };
}

/** Où passent les guides des patins, les flasques des galets et les longerons, en part de la largeur. */
const [HORN, WHEEL, FRAME] = [0.2, 0.315, 0.39];
/** Du milieu des patins au bout de leurs guides. */
const DEEP = 0.54;
export const PIVOT = 5;

/** Tout ce qui ne tourne pas : deux longerons, leurs galets, le tendeur, et l'arbre qui sort vers la caisse. */
export function trackFrame(b: Batch, rng: Rng, { length, width, side, pulleys, pivot }: TrackLook, mat: Mat) {
  const [idler, sprocket, carrier, ...rollers] = pulleys;
  const wheel = WHEEL * width;
  const thick = 0.085 * width;
  // Le longeron va du barbotin jusqu'au tendeur, et s'arrête avant la poulie.
  const [rear, nose] = [sprocket[0], idler[0] - 2.5];
  const beam = 3.9;
  for (const [z, y, r] of [idler, carrier, ...rollers]) {
    for (const s of [-1, 1]) {
      const cheek = () => b.cyl(r - 0.25, r - 0.25, thick, r > 1.2 ? CASTING : STEEL, [s * wheel, y, z], 'x', r > 1.2 ? 20 : 14);
      if (s === side) cheek();
      else {
        // La joue du fond ne se voit qu'en silhouette, entre deux patins.
        b.ghost(cheek);
        b.at(placed([s * (wheel - thick / 2), y, z], [0, 0, (-s * Math.PI) / 2]), () => b.trim((kit) => kit.peg(r - 0.25, r - 0.25, thick, r > 1.2 ? CASTING : STEEL, 0, 12)));
      }
    }
    b.cyl(0.28, 0.28, FRAME * width * 2, IRON, [0, y, z], 'x', 8);
  }
  b.box(FRAME * width * 2, 1.4, nose - rear - sprocket[2] - 0.6, DARK, [0, beam, (nose + rear + sprocket[2] + 0.4) / 2]);
  for (const s of [-1, 1]) {
    const x = s * FRAME * width;
    b.box(0.3, 1.9, nose - rear, riveted(mat, -0.8), [x, beam, (nose + rear) / 2]);
    for (const y of [-1, 1]) b.box(0.34, 0.2, nose - rear, CASTING, [x + s * 0.12, beam + y * 0.95, (nose + rear) / 2]);
    // Réducteur du barbotin, au bout du longeron.
    b.cyl(1.15, 1.15, 0.42, CASTING, [x, sprocket[1], rear], 'x', 18);
    const hub = () => b.cyl(0.62, 0.7, 0.3, BRASS, [x + s * 0.28, sprocket[1], rear], 'x', 12);
    if (s === side) b.ghost(hub); else hub();
    if (s === side) b.at(placed([x + s * 0.21, sprocket[1], rear], [0, 0, (-s * Math.PI) / 2]), () => b.trim((kit) => trunnion(kit, 1.05)));
    // Chaque galet pend sous le longeron par sa chape.
    for (const [z, y] of rollers) {
      b.box(0.26, beam - 0.9 - y + 0.5, 0.62, CASTING, [x, (beam - 0.9 + y - 0.5) / 2, z]);
      b.cyl(0.42, 0.42, 0.26, BRASS, [x + s * 0.2, y, z], 'x', 10);
    }
    b.box(0.26, carrier[1] + 0.45 - beam - 0.9, 0.6, CASTING, [x, (carrier[1] + 0.45 + beam + 0.9) / 2, carrier[0]]);
    // Le tendeur : une vis pousse le palier de la poulie entre deux joues.
    const [dy, dz] = [idler[1] - beam, idler[0] - nose];
    const long = Math.hypot(dy, dz);
    b.at(placed([x, beam, nose], [-Math.atan2(dy, dz), 0, 0]), () => {
      for (const y of [-1, 1]) b.box(0.28, 0.22, long + 0.5, IRON, [0, y * 0.62, long / 2]);
      b.box(0.44, 0.98, 1, CASTING, [0, 0, long]);
      b.cyl(0.24, 0.24, long, STEEL, [0, 0, long / 2], 'z', 10);
      b.cyl(0.52, 0.52, 0.5, BRASS, [0, 0, 0.55], 'z', 6);
      b.cyl(0.4, 0.4, 0.24, STEEL, [s * 0.24, 0, long], 'x', 10);
    });
    // Le palier de l'arbre, à cheval sur le longeron.
    b.box(0.36, pivot.y - beam, 1.9, CASTING, [x, (pivot.y + beam) / 2, pivot.z]);
    b.cyl(0.95, 0.95, 0.52, CASTING, [x, pivot.y, pivot.z], 'x', 18);
    const bush = () => b.cyl(0.66, 0.66, 0.6, BRASS, [x, pivot.y, pivot.z], 'x', 14);
    if (s === side) b.ghost(bush); else bush();
    if (s === side) b.at(placed([x + s * 0.26, pivot.y, pivot.z], [0, 0, (-s * Math.PI) / 2]), () => b.trim((kit) => trunnion(kit, 0.9)));
  }
  b.trim((b) => {
    const gap = nose - rear;
    // Du seul côté qu'on voit : entre deux trains, il fait noir.
    for (const s of [side]) {
      const x = s * (FRAME * width + 0.15);
      const lie = [0, 0, (-s * Math.PI) / 2] as [number, number, number];
      // Goussets, tôle rapportée, écrous des paliers et des galets.
      for (const k of [0.16, 0.5, 0.86]) b.box(0.12, 1.66, 0.14, CASTING, [x + s * 0.06, beam, rear + gap * k]);
      b.box(0.07, 1.1, gap * 0.13, riveted(CASTING, -0.36), [x + s * 0.03, beam - 0.1, rear + gap * 0.62], [0.02, 0, 0]);
      for (const [z, y] of rollers) b.at(placed([x + s * 0.17, y, z], lie), () => nut(b, 0.17));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        b.at(placed([x + s * 0.06, sprocket[1] + Math.cos(a) * 0.95, rear + Math.sin(a) * 0.95], lie), () => nut(b, 0.09));
        b.at(placed([x + s * 0.1, pivot.y + Math.cos(a) * 0.8, pivot.z + Math.sin(a) * 0.8], lie), () => nut(b, 0.08));
      }
      // Le graissage court le long du longeron.
      b.tube([[x + s * 0.1, beam + 0.6, nose - 0.4], [x + s * 0.16, beam + 0.68, rear + gap * 0.6], [x + s * 0.12, beam + 0.6, rear + gap * 0.3], [x + s * 0.2, sprocket[1] + 0.4, rear + 0.4]], [0.05], RUBBER, 12, 5);
    }
  });
  // L'arbre : pris dans les deux longerons, il dépasse vers la caisse.
  const [out, into] = [side * width * 0.45, -side * pivot.reach];
  b.cyl(0.45, 0.45, Math.abs(out - into), STEEL, [(out + into) / 2, pivot.y, pivot.z], 'x', 16);
  // Dehors : un coffre à outils et de la mécanique, à plat contre le longeron.
  const face = side * (FRAME * width + 0.15);
  for (const z of [rear + (nose - rear) * 0.32, rear + (nose - rear) * 0.78]) if (Math.abs(z - pivot.z) > 1.6) b.at(placed([face, beam, z], [0, side > 0 ? 0 : Math.PI, 0]).multiply(new THREE.Matrix4().makeScale(0.22, 0.42, 0.42)), () => machinery(b, rng, 1, 3.4, length * 0.3));
}

/** Un patin : semelle, crampon dehors ; dedans, les deux guides où mord le barbotin. */
export function trackShoe(b: Batch, width: number, pitch: number) {
  b.turning = true;
  // Semelle coulée, les bords cassés ; l'arête du crampon est polie par le sable, le reste garde sa crasse.
  const cast = metal('#3a3835', 0.6, 'cast');
  b.box(width, 0.24, pitch * 0.9, riveted(cast, -0.5), [0, 0.03, 0]);
  for (const s of [-1, 1]) b.wedge(width * 0.09, 0.2, pitch * 0.8, 0.5, 0.86, cast, [s * width * 0.45, -0.16, 0], [Math.PI, 0, 0]);
  b.wedge(width * 1.01, 0.5, 0.36, 0.985, 0.42, metal('#85827c', 0.66, 'bare'), [0, -0.33, 0], [Math.PI, 0, 0]);
  // Charnières de part et d'autre, et les quatre têtes qui tiennent la semelle.
  for (const s of [-1, 1]) {
    b.wedge(width * 0.2, 0.28, 0.3, 1, 0.45, IRON, [s * width * 0.3, 0.17, pitch * 0.45]);
    b.wedge(0.44, DEEP - 0.16, pitch * 0.32, 0.8, 0.5, STEEL, [s * HORN * width, (DEEP + 0.16) / 2, 0]);
  }
}

/** Dents du barbotin, et son rayon juste : autant de dents que de patins sur un tour. */
export const teethOf = (r: number, pitch: number) => Math.round((Math.PI * 2 * r) / pitch);

/** Barbotin : deux couronnes, une par rang de guides. Chaque dent tombe entre deux patins. */
export function trackSprocket(b: Batch, r: number, width: number, teeth: number) {
  b.turning = true;
  const root = r - DEEP - 0.12;
  for (const s of [-1, 1]) {
    const x = s * HORN * width;
    b.cyl(root, root, 0.3, CASTING, [x, 0, 0], 'x', 20);
    for (let i = 0; i < teeth; i++) {
      // À zéro, un patin est juste derrière l'essieu.
      const a = -Math.PI / 2 - ((i + 0.5) / teeth) * Math.PI * 2;
      const [low, high] = [root - 0.1, r - 0.29];
      b.box(0.34, high - low, 0.25, STEEL, [x, (Math.cos(a) * (low + high)) / 2, (Math.sin(a) * (low + high)) / 2], [a, 0, 0]);
    }
    for (let i = 0; i < 5; i++) b.at(placed([x, 0, 0], [(i / 5) * Math.PI * 2, 0, 0]), () => b.box(0.44, root * 0.5, 0.36, IRON, [0, root * 0.62, 0]));
  }
  b.cyl(0.75, 0.75, HORN * width * 2 + 0.7, DARK, [0, 0, 0], 'x', 14);
  b.cyl(0.4, 0.4, FRAME * width * 2, STEEL, [0, 0, 0], 'x', 10);
}

/** Le guidage d'un train, en mètres, dans le repère de la caisse : tout est donné autour du milieu de l'arbre. */
export interface Guide {
  /** Échelle du train, rayon des vérins. */
  k: number;
  r: number;
  /** Milieu et épaisseur, en travers. */
  x: number;
  thick: number;
  /** Écart des vérins, et des glissières. */
  ram: number;
  post: number;
  /** Hauteur de l'arbre au repos, sa course vers le haut et vers le bas, et dessous de la tête. */
  rest: number;
  up: number;
  down: number;
  head: number;
  /** Où ça se boulonne : hauteur, et jusqu'où en travers. Sous le ventre, les montants montent jusque-là. */
  hold: number;
  into: number;
  hung: boolean;
}
/** Du milieu de l'arbre au plateau où posent les vérins, et l'épaisseur du plateau. */
export const [SHELF, SLAB] = [0.95, 0.45];
const POST = 0.75;

/** Deux glissières boulonnées à la caisse, leur tête et leur semelle. */
export function guideFrame(b: Batch, g: Guide) {
  const { k, x, thick, post, rest, down, head, hold, into, hung } = g;
  const low = rest - down - (SHELF + SLAB + 0.25) * k;
  const top = hung ? hold : Math.max(head + 0.55 * k, hold + 1.3 * k);
  for (const s of [-1, 1]) {
    const z = s * (post + (POST / 2) * k);
    b.box(thick, top - low, POST * k, riveted(CASTING, -0.5 * k), [x, (top + low) / 2, z]);
    // La face où ça glisse, polie.
    b.box(thick * 0.8, head - low, 0.08 * k, STEEL, [x, (head + low) / 2, s * (post - 0.03 * k)]);
    if (hung) {
      b.box(thick * 1.1, 0.3 * k, 2.1 * k, IRON, [x, hold - 0.15 * k, z + s * 0.4 * k]);
      b.beam([x, THREE.MathUtils.lerp(hold, low, 0.45), z + s * 0.3 * k], [x, hold - 0.1 * k, z + s * 1.7 * k], Math.min(thick * 0.6, 0.5 * k), IRON);
    } else for (const y of [-0.8, 0.8]) {
      const from = x - Math.sign(x) * thick * 0.45;
      b.box(Math.abs(from - into), 0.5 * k, POST * 0.9 * k, IRON, [(from + into) / 2, hold + y * k, z]);
    }
  }
  const wide = 2 * (post + POST * k);
  b.box(thick, 0.55 * k, wide, riveted(CASTING, -0.5 * k), [x, head + 0.275 * k, 0]);
  b.box(thick * 0.9, 0.35 * k, wide * 0.98, CASTING, [x, low - 0.1 * k, 0]);
  // La butée en caoutchouc, au-dessus du palier.
  b.box(thick * 0.7, Math.max(0.1 * k, head - rest - g.up - 0.9 * k), 0.9 * k, DARK, [x, (head + rest + g.up + 0.9 * k) / 2, 0]);
}

/** La traverse : le palier de l'arbre au milieu, un vérin posé de chaque côté, un patin contre chaque glissière. Origine sur l'arbre. */
export function guideSlide(b: Batch, { k, thick, post }: Guide, mat: Mat) {
  const deep = thick * 0.86;
  b.box(deep, SLAB * k, 2 * post - 0.16 * k, riveted(mat, -0.5 * k), [0, -(SHELF + SLAB / 2) * k, 0]);
  b.box(deep * 0.9, SHELF * k, 1.3 * k, CASTING, [0, (-SHELF / 2) * k, 0]);
  b.cyl(0.85 * k, 0.85 * k, deep, CASTING, [0, 0, 0], 'x', 18);
  b.cyl(0.62 * k, 0.62 * k, deep * 1.1, BRASS, [0, 0, 0], 'x', 14);
  for (const s of [-1, 1]) b.box(deep, 1.7 * k, 0.22 * k, BRASS, [0, -(SHELF + SLAB - 0.85) * k, s * (post - 0.19 * k)]);
}
