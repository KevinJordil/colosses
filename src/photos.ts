/**
 * Les photos : chaque pièce prise dans le vrai jeu, éclairée à la forge, devant la gravure de la machine qui la porte.
 * Elles sont fabriquées une fois pour toutes par tools/cabine-photo.js ; ici, on ne fait que les ressortir du tiroir.
 */
import type { DriveId } from './drives';
import type { Form } from './evolution';
import type { PieceId } from './pieces';
import type { ShapeId } from './shapes/kinds';

const drawer = import.meta.glob<string>('./assets/photos/*.webp', { eager: true, query: '?url', import: 'default' });

export function photo(name: string, lazy = false) {
  const img = document.createElement('img');
  if (lazy) img.loading = 'lazy';
  img.src = drawer[`./assets/photos/${name}.webp`] ?? '';
  // Le texte à côté dit déjà tout.
  img.alt = '';
  img.className = 'photo';
  img.draggable = false;
  return img;
}
export const piecePhoto = (id: PieceId | ShapeId, base: DriveId, lazy = false) => photo(`${base}-${id}`, lazy);
/** La machine entière, telle que ses tailles l'ont faite. */
export const machinePhoto = (base: DriveId, forms: Form[] = []) => photo(forms.length ? `${base}-${forms.join('')}` : `base-${base}`);
