import { bollard, bolt, cast, coil, crate, DARKS, plate, sandbag } from '../boarding/props';
import { Sculpt } from '../crew/sculpt';
import { grit } from '../materials';
import { seeded } from '../random';
import { HAUT } from './lieu-sol';
import { WALL } from './plan';

/** Mon côté, au bas de l'image : le seuil de ma porte et ce qu'on a posé dans les coins. Jamais au milieu, on y passe. */
export function monCote() {
  const s = new Sculpt(), rng = seeded(321), X = -WALL;
  // Le mur de ma machine : on ne le voit qu'en hauteur, sur un téléphone tenu droit. Des formes simples suffisent.
  for (const e of [-1, 1]) {
    s.box(0.6, 6.4, 9, plate('#4a4136', 0.65, 0.9), [X - 0.4, 0.3, e * 6.4]);
    s.box(0.5, 3.4, 0.5, cast('#37312b', 0.55), [X + 0.05, HAUT + 1.6, e * 2.0]);
    s.box(0.3, 0.25, 6, cast('#37312b', 0.55), [X + 0.05, HAUT + 0.12, e * 5.1]);
  }
  s.box(0.6, 0.4, 4.6, cast('#37312b', 0.55), [X + 0.05, HAUT + 3.45, 0]);
  s.box(0.5, 0.05, 3.6, cast('#6d665b', 0.4), [X + 0.45, HAUT + 0.03, 0]);
  for (let i = 0; i < 8; i++) bolt(s, [X + 0.6, HAUT + 0.05, -1.6 + i * 0.457], 0.03);
  // À gauche des caisses de munitions, à droite des sacs et une bitte.
  s.at([-7.4, HAUT, -5.2], [0, 0.35, 0], () => { crate(s, rng, 0.8, 0.6, 1.1); s.at([0.05, 0.6, 0.12], [0, -0.3, 0], () => crate(s, rng, 0.55, 0.4, 0.7)); });
  s.at([-6.7, HAUT, 5.35], [0, 0.2, 0], () => { for (let i = 0; i < 9; i++) s.at([(i % 3) * 0.05 - 0.02, Math.floor(i / 4) * 0.15, (i % 4) * 0.5 - 0.8 + (i > 3 ? 0.22 : 0)], [0, (rng() - 0.5) * 0.24, 0], () => sandbag(s, rng, 0.54)); });
  s.at([-8.2, HAUT, 4.7], [0, 0, 0], () => bollard(s, rng, 0.6));
  s.at([-6.3, HAUT, -4.7], [0, 0, 0], () => coil(s, 0.32, 5, 0.032));
  for (const [y, z] of [[1.9, -9.9], [-0.5, 8.5]]) s.box(0.8, 0.5, 0.6, DARKS, [X + 0.3, y, z]);
  return s.mesh(grit);
}
