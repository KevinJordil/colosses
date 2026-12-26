import * as THREE from 'three';
import { BRASS, CHROME, RUBBER } from './machinery';
import { Batch, DARK, IRON, matte, placed, riveted, type Mat, type V3 } from './parts';
import { CASTING, nut, STEEL } from './relics';

// La ferraille d'une jambe d'engin, comme sur une pelle : une fourche sur son pivot, une cuisse, une jambe, un pied à rotule.
// Tout se plie dans un seul plan, celui de la fourche ; c'est elle qui tourne vers le pied. Cotes pour un segment de 13.

/** De l'axe du pivot à la goupille de hanche. */
export const PIN = 1.6;
/** Vérin de levée : pied dans la fourche (depuis l'axe du pivot), chape sous la cuisse (le long, en dessous). */
export const LIFT = { foot: [2.1, -3.1], lug: [7, 3.1], r: 0.8, long: 4.8 };
/** Vérin de genou : chape sur le dos de la cuisse (le long, au-dessus), corne de la jambe (vers la hanche, au-dessus du genou). */
export const BEND = { lug: [5, 3.4], horn: [1, 2.5], r: 0.64, long: 5.4 };
/** Dos et ventre de la cuisse : c'est là que se boulonnent les chapes. */
export const SKIN = 1.45;
/** Écart permis entre la hanche et la cheville : au-delà, les vérins seraient en butée. */
export const SPAN = [10.2, 22.3];
/** Ce qu'une jambe occupe en épaisseur, écrous compris, et le diamètre d'un pied. */
export const BREADTH = 4.4;
export const TREAD = 7.4;

/** Une goupille d'axe Z, avec ses deux écrous. */
function bolt(b: Batch, r: number, long: number, [x, y]: [number, number], mat: Mat = BRASS) {
  b.cyl(r, r, long, CHROME, [x, y, 0], 'z', 10);
  // Une bague qui s'use, puis l'écrou, noir de graisse.
  for (const s of [-1, 1]) {
    b.cyl(r * 1.62, r * 1.62, 0.16, mat, [x, y, s * (long / 2 - 0.19)], 'z', 14);
    b.at(placed([x, y, s * (long / 2 - 0.13)], [(s * Math.PI) / 2, 0, 0]), () => nut(b, Math.min(r * 1.1, 0.5)));
  }
}

/** Une joue découpée dans la tôle, d'un œil à l'autre. */
function cheek(b: Batch, from: [number, number], to: [number, number], r0: number, r1: number, thick: number, z: number, mat: Mat) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dy);
  b.box(r0 + r1, long, thick, riveted(mat, -0.6), [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, z], [0, 0, Math.atan2(-dx, dy)]);
  // Seul le bout qui se voit est rond.
  b.cyl(r1, r1, thick * 1.02, mat, [to[0], to[1], z], 'z', 18);
}

/** Ce qui porte la fourche : une colonne boulonnée au châssis et deux paliers, un dessus, un dessous. Ne bouge jamais. `stub` : longueur de poutre vers l'intérieur. */
export function bracket(b: Batch, side: number, stub: number) {
  const at = (x: number, y: number, z = 0): V3 => [side * x, y, z];
  b.box(0.8, 10.2, 3, riveted(CASTING, -0.6), at(-2.75, -0.85));
  for (const [y, up] of [[3.6, 1], [-5.25, -1]]) {
    b.box(2.9, 0.7, 2.3, riveted(CASTING, -0.5), at(-1.5, y));
    b.cyl(1.4, 1.4, 0.9, CASTING, at(0, y), 'y', 16);
    b.cyl(1.15, 1.15, 0.2, BRASS, at(0, y - up * 0.5), 'y', 14);
    b.ghost(() => b.cyl(0.85, 0.85, 0.4, STEEL, at(0, y + up * 0.62), 'y', 6));
    // Un chapeau de palier : son couvercle bombé, ses goujons, un graisseur et la graisse qui en sort.
    b.trim((b) => b.at(placed(at(0, y + up * 0.45), up > 0 ? [0, 0, 0] : [Math.PI, 0, 0]), () => {
      b.lathe([[1.42, 0], [1.42, 0.16], [1.02, 0.2], [0.98, 0.42], [0.6, 0.56], [0, 0.6]], CASTING, [0, 0, 0], [0, 0, 0], 22);
      for (let i = 0; i < 8; i++) b.at(placed([Math.sin(i * 0.785) * 1.2, 0.15, Math.cos(i * 0.785) * 1.2]), () => nut(b, 0.115));
      b.cyl(0.07, 0.1, 0.26, BRASS, [0, 0.7, 0], 'y', 8);
      b.lathe([[0.42, 0.55], [0.3, 0.64], [0.1, 0.66]], matte('#0d0b09'), [0, 0, 0], [0, 0, 0], 12);
    }));
    // Gousset entre la colonne et le palier.
    b.box(0.34, 1.9, 1.9, CASTING, at(-2, y - up * 0.1), [0, 0, side * up * 0.75]);
  }
  if (stub > 0) {
    b.box(stub, 1.7, 2.2, riveted(CASTING, -0.5), at(-3.1 - stub / 2, 0));
    b.beam(at(-3, -4.8), at(-3.1 - stub, -0.6), 0.9, IRON);
  }
}

/** La fourche : deux joues entre deux tourillons. Elle tient la goupille de hanche, et le pied du vérin de levée. */
export function yoke(b: Batch, side: number) {
  const x = side * PIN;
  for (const z of [-1.55, 1.55]) {
    b.box(1.9, 7.3, 0.44, riveted(IRON, -0.6), [0, -0.85, z]);
    cheek(b, [side * 0.5, 0], [x, 0], 1.4, 1.7, 0.46, z, IRON);
    cheek(b, [side * 0.1, -3.5], [side * LIFT.foot[0], LIFT.foot[1]], 1, 0.95, 0.46, z, IRON);
  }
  for (const [y, up] of [[2.45, 1], [-4.1, -1]]) {
    b.box(1.9, 0.8, 3.5, CASTING, [0, y, 0]);
    b.cyl(0.8, 0.8, 1.6, CHROME, [0, y + up * 1, 0], 'y', 10);
  }
  bolt(b, 0.62, 4.1, [x, 0]);
  bolt(b, 0.4, 4, [side * LIFT.foot[0], LIFT.foot[1]]);
}

/** La cuisse, vers -Y : un œil dans la fourche, une chape au genou, peinte de sa couleur d'origine. `body` dessine le longeron, sur la longueur donnée. */
export function thigh(b: Batch, paint: Mat, body: (long: number) => void) {
  b.cyl(1.7, 1.7, 2.4, riveted(CASTING, -0.6), [0, 0, 0], 'z', 18);
  b.box(2.3, 1.8, 2.2, CASTING, [0, -2, 0]);
  b.box(2.9, 0.5, 3, riveted(CASTING, -0.5), [0, -2.95, 0]);
  b.at(placed([0, -3.1, 0]), () => body(5.7));
  b.box(2.9, 0.9, 3.5, riveted(CASTING, -0.5), [0, -8.95, 0]);
  // Selles soudées, où se boulonnent les deux vérins.
  for (const s of [-1, 1]) for (const y of [-LIFT.lug[0], -BEND.lug[0]]) b.box(0.9, 1.7, 2.5, CASTING, [s * (SKIN - 0.45), y, 0]);
  for (const z of [-1.55, 1.55]) cheek(b, [0, -9.2], [0, -13], 1.35, 1.75, 0.42, z, paint);
  b.trim((b) => {
    // L'huile passe d'un vérin à l'autre par des durites bridées sur la cuisse.
    for (const [z, o] of [[1.42, 0], [1.42, 0.3], [-1.42, 0.1]]) {
      b.tube([[-1.2 + o, -2.4, z * 0.8], [-0.9 + o, -3.6, z * 1.16], [-0.8 + o, -6, z * 1.2], [-0.5 + o, -8.3, z * 1.24], [0.6 + o, -9.4, z * 0.85]], [0.11], RUBBER, 14, 6);
      for (const y of [-4.2, -7.6]) b.box(0.62, 0.22, 0.34, IRON, [-0.75 + o * 0.5, y, z * 1.1]);
    }
    for (const [y, x] of [[-2.95, 1.2], [-8.95, 1.2]]) for (const s of [-1, 1]) for (const z of [-1, 0, 1]) b.at(placed([s * x, y + (y > -5 ? -0.25 : 0.45), z], y > -5 ? [Math.PI, 0, 0] : [0, 0, 0]), () => nut(b, 0.17));
  });
  bolt(b, 0.62, 4.1, [0, -13]);
}

/** La jambe, vers -Y : un œil dans la chape du genou, une corne derrière pour le vérin, une rotule en bas. */
export function shin(b: Batch, side: number, body: (long: number) => void) {
  b.cyl(1.6, 1.6, 2.4, riveted(CASTING, -0.6), [0, 0, 0], 'z', 18);
  b.box(2.1, 2.4, 2.1, CASTING, [0, -2.5, 0]);
  b.box(2.8, 0.5, 2.9, riveted(CASTING, -0.5), [0, -3.85, 0]);
  const horn: [number, number] = [-side * BEND.horn[0], BEND.horn[1]];
  for (const z of [-0.9, 0.9]) cheek(b, [0, 0], horn, 1.1, 0.72, 0.36, z, STEEL);
  bolt(b, 0.34, 2.4, horn);
  b.at(placed([0, -4.05, 0]), () => body(6.6));
  b.cyl(1.5, 1.5, 0.5, riveted(CASTING, -0.5), [0, -10.8, 0], 'y', 14);
  b.cyl(1.05, 0.6, 1.5, CASTING, [0, -11.7, 0], 'y', 10);
  b.add(new THREE.SphereGeometry(1.05, 12, 8), CHROME, [0, -13, 0]);
}

/** Le godet d'un pied : la rotule de la jambe y tourne librement. */
export function socket(b: Batch) {
  b.cyl(1.45, 1.6, 1.3, CASTING, [0, -0.7, 0], 'y', 16);
  b.add(new THREE.TorusGeometry(1.22, 0.18, 5, 16), BRASS, [0, 0, 0], [Math.PI / 2, 0, 0]);
  b.cyl(1.9, 1.9, 0.22, DARK, [0, -1.3, 0], 'y', 16);
}
