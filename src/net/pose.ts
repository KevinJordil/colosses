import type { Pose } from '../arena';

/** Le géant qui rôde voyage avec les machines, sous ce numéro. */
export const GIANT = 200;

const BYTES = { i16: 2, u16: 2, u32: 4, u8: 1, i8: 1 };
const LEAST = { i16: -32768, u16: 0, u32: 0, u8: 0, i8: -128 };
const MOST = { i16: 32767, u16: 65535, u32: 4294967295, u8: 255, i8: 127 };
type Kind = keyof typeof BYTES;

/**
 * Comment chaque valeur voyage : son format, et par combien on la multiplie (1000 = au millième près).
 * `rare` : elle ne part que si elle n'est pas nulle. `flag` : oui ou non, un seul bit.
 * C'est le seul endroit à toucher : un champ ajouté à `Pose` doit l'être ici, sinon TypeScript refuse de compiler. Le serveur n'en sait rien.
 */
const TABLE: { [K in keyof Required<Omit<Pose, 'old'>>]: 'flag' | [Kind, number, 'rare'?] } = {
  // À 4 cm près, jusqu'à 1310 m du centre : le désert s'arrête juste là. Plus grand, il faudra une autre échelle.
  x: ['i16', 25],
  z: ['i16', 25],
  yaw: ['i16', 10000],
  speed: ['i16', 400],
  turn: ['i16', 4000],
  air: ['i16', 400, 'rare'],
  crouch: ['u8', 200, 'rare'],
  sinking: ['i8', 120, 'rare'],
  stretch: ['i16', 1000, 'rare'],
  inhale: ['u8', 200, 'rare'],
  bounty: ['u8', 200, 'rare'],
  steam: ['u8', 200, 'rare'],
  hull: ['u16', 50000],
  purse: ['u32', 10],
  weight: ['u32', 10],
  extend: ['i16', 1000, 'rare'],
  lean: ['i16', 1000, 'rare'],
  tilt: ['i16', 1000, 'rare'],
  tuck: ['i16', 1000, 'rare'],
  lifting: 'flag',
  buried: 'flag',
  sprinting: 'flag',
  grinding: 'flag',
  primed: 'flag',
  cocked: 'flag',
};

interface Field {
  key: string;
  kind: Kind;
  scale: number;
  /** Le bit qui dit si elle est là ; 0 : toujours là. */
  bit: number;
}
const FLAGS: { key: string; bit: number }[] = [];
const FIELDS: Field[] = [];
let bits = 0;
for (const [key, how] of Object.entries(TABLE)) {
  const bit = how === 'flag' || how[2] ? 2 ** bits++ : 0;
  if (how === 'flag') FLAGS.push({ key, bit });
  else FIELDS.push({ key, kind: how[0], scale: how[1], bit });
}
if (bits > 32) throw new Error('Trop de champs rares ou de drapeaux dans pose.ts : 32 au plus');
/** Empreinte de la table : deux versions différentes du jeu ne se comprennent pas de travers, elles s'ignorent. */
const SIGN = [...JSON.stringify(TABLE)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 251, 7);

const HEAD = 6;
/** Numéro, longueur, puis les bits. */
const LEAD = 6;
const LARGEST = LEAD + FIELDS.reduce((n, f) => n + BYTES[f.kind], 0);

function put(v: DataView, at: number, kind: Kind, n: number) {
  if (kind === 'i16') v.setInt16(at, n, true);
  else if (kind === 'u16') v.setUint16(at, n, true);
  else if (kind === 'u32') v.setUint32(at, n, true);
  else if (kind === 'u8') v.setUint8(at, n);
  else v.setInt8(at, n);
}
function take(v: DataView, at: number, kind: Kind) {
  return kind === 'i16' ? v.getInt16(at, true) : kind === 'u16' ? v.getUint16(at, true) : kind === 'u32' ? v.getUint32(at, true) : kind === 'u8' ? v.getUint8(at) : v.getInt8(at);
}

/** `at` : horloge commune, en secondes. Ce qui manque dans une pose vaut zéro. */
export function pack(at: number, crowd: { id: number; pose: Partial<Pose> }[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(HEAD + LARGEST * crowd.length);
  const v = new DataView(bytes.buffer);
  bytes[0] = 1;
  bytes[1] = SIGN;
  v.setUint32(2, Math.max(0, Math.round(at * 1000)), true);
  let i = HEAD;
  for (const { id, pose } of crowd) {
    const said = pose as Record<string, number | boolean | undefined>;
    const from = i;
    let here = 0;
    for (const { key, bit } of FLAGS) if (said[key]) here += bit;
    i += LEAD;
    for (const { key, kind, scale, bit } of FIELDS) {
      const n = Math.min(MOST[kind], Math.max(LEAST[kind], Math.round(Number(said[key] ?? 0) * scale) || 0));
      if (bit && !n) continue;
      here += bit;
      put(v, i, kind, n);
      i += BYTES[kind];
    }
    v.setUint8(from, id);
    v.setUint8(from + 1, i - from);
    v.setUint32(from + 2, here, true);
  }
  return bytes.slice(0, i);
}

/** Rien si c'est abîmé, ou si ça vient d'une autre version du jeu. */
export function unpack(buffer: ArrayBuffer): { at: number; crowd: { id: number; pose: Pose }[] } | null {
  const v = new DataView(buffer);
  if (buffer.byteLength < HEAD || v.getUint8(0) !== 1 || v.getUint8(1) !== SIGN) return null;
  const crowd: { id: number; pose: Pose }[] = [];
  for (let i = HEAD; i < buffer.byteLength; ) {
    if (i + LEAD > buffer.byteLength) return null;
    const end = i + v.getUint8(i + 1);
    const here = v.getUint32(i + 2, true);
    const has = (bit: number) => Math.floor(here / bit) % 2 === 1;
    const fields = FIELDS.filter((f) => !f.bit || has(f.bit));
    if (end > buffer.byteLength || end - i !== LEAD + fields.reduce((n, f) => n + BYTES[f.kind], 0)) return null;
    const pose: Record<string, number | boolean> = {};
    for (const { key, bit } of FLAGS) pose[key] = has(bit);
    for (const { key } of FIELDS) pose[key] = 0;
    let at = i + LEAD;
    for (const { key, kind, scale } of fields) {
      pose[key] = take(v, at, kind) / scale;
      at += BYTES[kind];
    }
    crowd.push({ id: v.getUint8(i), pose: pose as unknown as Pose });
    i = end;
  }
  return { at: v.getUint32(2, true) / 1000, crowd };
}
