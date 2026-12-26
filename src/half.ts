/**
 * Nombres sur deux octets au lieu de quatre : pour une couleur, une orientation ou une usure, l'œil n'y voit rien, et une partie
 * pleine de machines tient dans presque deux fois moins de mémoire. Les vieux navigateurs, qui ne les connaissent pas, gardent les grands.
 */
interface Halves {
  new (length: number): Float32Array;
  new (from: ArrayLike<number>): Float32Array;
}
export const Half = ((globalThis as { Float16Array?: unknown }).Float16Array ?? Float32Array) as Halves;
/** Comment se range chaque mesure d'un sommet : la place demande toute la précision, le reste non. */
export const packed = (name: string) => (name === 'position' ? Float32Array : Half);
