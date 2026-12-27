import * as THREE from 'three';
import { brass as laiton, bolt, cast, DARKS, handwheel, plate } from '../boarding/props';
import { Sculpt, type Stuff } from '../crew/sculpt';
import { truss } from '../machinery';
import { air, createGrit, grit } from '../materials';
import { Batch, DARK, IRON, metal, Occlusion, placed, riveted, RUSTY, type Mat, type V3 } from '../parts';
import { seeded, type Rng } from '../random';
import { BURNT, CASTING, catwalk, cylinder, drum, flue, hatch, ladder, porthole, STEEL, TAR, ZINC } from '../relics';
import { wheel } from '../running';
import { HAUT } from './lieu-sol';
import { FOE_GUN, SAND, WALL as X } from './plan';

// L'autre machine, vue par le flanc : elle roule vers ma gauche (−z). De bas en haut : les roues, une ceinture de tôle, une coursive,
// un pont. Au milieu la porte de la forge, et au-dessus le nid du tireur. Rien n'est au même plan, rien n'est tout à fait symétrique.

const T = { coque: metal('#474035', 0.6), sombre: metal('#2f2b26', 0.6), claire: metal('#615846', 0.6), verte: metal('#3b574d', 0.55), ocre: metal('#7c5a2a', 0.66), minium: metal('#5c2719', 0.62), noir: metal('#120f0d', 0.15, 'cast') };
const YEUX: V3 = [0, -Math.PI / 2, 0];
/** Le tour des roues, leur place, et leur essieu. */
export const ROUE = 2.1, ROUES = [-14.6, -10.15, 10.15, 14.6], ESSIEU = SAND + ROUE - 0.14, ROUE_X = X + 0.4;
const MANETON = ROUE * 0.42, PONT = 6.15, BAS = 4.85;

function flanc(b: Batch, rng: Rng) {
  const teinte = () => [T.coque, T.verte, T.sombre, T.claire, T.verte, T.coque][Math.floor(rng() * 6)];
  const boite = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: Mat) => b.box(x1 - x0, y1 - y0, z1 - z0, m, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
  /** Un tuyau et ses brides. */
  const tuyau = (pts: V3[], r: number, m: Mat, brides: [V3, 'x' | 'y' | 'z'][] = []) => { b.tube(pts, [r], m, pts.length * 5, 9); for (const [p, axe] of brides) { b.cyl(r * 1.55, r * 1.55, r * 0.5, IRON, p, axe, 12); } };
  // Le corps, en retrait de tout ce qui suit.
  for (const e of [-1, 1]) {
    boite(X + 0.7, X + 6.5, -1.2, PONT - 0.1, e < 0 ? -8.4 : 1.95, e < 0 ? -1.95 : 8.4, T.sombre);
    boite(X + 0.75, X + 6.5, 0.4, BAS, e < 0 ? -17 : 8.3, e < 0 ? -8.3 : 17, T.sombre);
    // --- Le mur du parvis : trois travées entre des membrures.
    for (const z of [2.62, 4.5, 6.32, 8.12]) { boite(X - 0.02, X + 0.75, 0.4, 4.3, e * z - 0.05, e * z + 0.05, IRON); boite(X - 0.06, X + 0.02, 0.4, 4.3, e * z - 0.17, e * z + 0.17, riveted(CASTING, -0.2)); }
    [[2.7, 4.42], [4.58, 6.24], [6.4, 8.04]].forEach(([a, c], i) => {
      const [z0, z1] = e < 0 ? [-c, -a] : [a, c], zm = (z0 + z1) / 2, l = z1 - z0;
      if (i === (e < 0 ? 1 : 2)) return niche(b, zm, l, e);
      boite(X + 0.24, X + 0.8, 0.4, 2.42, z0, z1, riveted(teinte(), -0.24));
      boite(X + 0.32, X + 0.8, 2.42, 4.3, z0, z1, riveted(teinte(), -0.24));
      b.box(0.1, 0.14, l, riveted(IRON, 0), [X + 0.22, 2.42, zm]);
      if (e > 0 && i === 1) b.at(placed([X + 0.26, 2.35, zm], [0, 0, Math.PI / 2]), () => hatch(b, 0.6, T.sombre));
      if (e < 0 && i === 0) { for (let k = 0; k < 7; k++) b.box(0.16, 0.05, l * 0.62, IRON, [X + 0.2, 2.75 + k * 0.17, zm], [0, 0, 0.6]); boite(X + 0.28, X + 0.33, 2.65, 3.95, zm - l * 0.34, zm + l * 0.34, T.noir); }
      if (e < 0 && i === 2) porthole(b, 0.24, [X + 0.29, 3.3, zm], YEUX, false);
    });
    boite(X - 0.12, X + 0.8, 0.3, HAUT + 0.28, e < 0 ? -8.2 : 2.55, e < 0 ? -2.55 : 8.2, riveted(CASTING, -0.3));
    // La coursive, et ce qui la porte.
    catwalk(b, 0.85, 5.6, 1.5, [X - 0.12, 4.36, e * 5.42], [0, 0, 0], [-1]);
    for (const z of [2.75, 4.5, 6.32, 8.05]) b.beam([X + 0.1, 3.55, e * z], [X - 0.46, 4.3, e * z], 0.09, IRON);
    tuyau([[X + 0.1, 4.05, e * 2.9], [X + 0.05, 4.05, e * 5], [X + 0.08, 4.02, e * 8.4], [X + 0.3, 4.0, e * 9.2]], 0.1, e < 0 ? RUSTY : BURNT, [[[X + 0.07, 4.05, e * 4.2], 'z'], [[X + 0.07, 4.04, e * 6.6], 'z']]);
    // Au-dessus, le mur est un mètre plus loin : des hublots, presque tous éteints.
    for (let i = 0; i < 4; i++) { const z = e * (3.25 + i * 1.42); boite(X + 0.86 + (i % 2) * 0.05, X + 1.3, 4.4, PONT, z - 0.71, z + 0.71, riveted(teinte(), -0.22)); }
    for (const [z, lit] of e < 0 ? [[-3.3, false], [-4.7, true], [-7.4, false]] as const : [[3.3, true], [6.1, false], [7.5, false]] as const) porthole(b, 0.21, [X + 0.85, 5.35, z], YEUX, lit);
    b.box(0.35, 0.16, 6.5, riveted(IRON, 0), [X + 0.86, PONT, e * 5.25]);
    // Un liston de vieille peinture, presque parti, et des manches à air : le mur haut n'est pas un panneau nu.
    b.box(0.03, 0.3, 5.7, riveted(e < 0 ? T.ocre : T.minium, 0), [X + 0.83, 5.82, e * 5.4]);
    for (const [z, h] of [[e * 5.9, 0.75], [e * 4.0, 0.55]]) { b.cyl(0.17, 0.17, h, T.coque, [X + 1.9, PONT + h / 2, z], 'y', 12); b.tube([[X + 1.9, PONT + h - 0.05, z], [X + 1.88, PONT + h + 0.2, z], [X + 1.62, PONT + h + 0.3, z]], [0.17, 0.21, 0.29], T.minium, 8, 12); }
    for (let i = 0; i < 3; i++) b.beam([X + 0.82, 4.45, e * (2.95 + i * 2.13)], [X + 0.82, PONT - 0.1, e * (2.95 + i * 2.13)], 0.1, IRON);
    // --- Les bouts, au-dessus des roues : garde-boue, murs hauts, persiennes.
    const [a, c] = e < 0 ? [-17, -8.25] : [8.25, 17];
    boite(X - 0.42, X + 1.7, 0.82, 0.98, a, c, riveted(T.sombre, -0.3));
    boite(X - 0.46, X - 0.36, 0.5, 1.02, a, c, riveted(T.minium, -0.2));
    for (let i = 0; i < 5; i++) {
      const w = (c - a) / 5, z = a + w * (i + 0.5);
      boite(X + 0.5 + (i % 2) * 0.06, X + 0.8, 0.98, BAS, z - w / 2 + 0.03, z + w / 2 - 0.03, riveted(teinte(), i % 2 ? 1.25 : -0.26));
      b.box(0.34, BAS - 1, 0.1, IRON, [X + 0.42, (BAS + 1) / 2, a + w * i]);
      b.beam([X + 0.45, 2.2, a + w * i], [X - 0.35, 1.05, a + w * i], 0.08, IRON);
    }
    boite(X + 0.3, X + 0.62, BAS - 0.14, BAS + 0.1, a, c, riveted(IRON, 0));
    boite(X + 1.55, X + 1.8, -3.4, 0.9, a, c, T.noir);
    // Un châssis entre les roues, et leurs boîtes d'essieu.
    boite(X + 0.95, X + 1.5, -1.0, -0.3, a, c, riveted(CASTING, -0.3));
    for (let i = 0; i <= 9; i++) b.box(0.06, 0.95, 0.06, IRON, [X + 0.55 - 0.06, BAS + 0.5, a + ((c - a) * i) / 9], [0, 0, (rng() - 0.5) * 0.1]);
    for (const y of [0.5, 0.95]) tuyau([[X + 0.49, BAS + y, a], [X + 0.46, BAS + y - 0.03, (a + c) / 2], [X + 0.49, BAS + y, c]], 0.03, y > 0.6 ? metal('#8a7f68', 0.6) : IRON);
  }
  // À gauche : des persiennes de radiateur, une échelle. À droite : une bâche de tôle, des tuyaux qui descendent aux cylindres.
  for (const z of [-15.2, -11.7]) { b.box(0.1, 2.0, 1.45, T.noir, [X + 0.44, 2.9, z]); for (let k = 0; k < 10; k++) b.box(0.2, 0.035, 1.42, k % 4 ? IRON : RUSTY, [X + 0.38, 2.0 + k * 0.2, z], [0, 0, 0.7]); for (const s of [-1, 1]) b.box(0.18, 2.2, 0.09, riveted(CASTING, 0), [X + 0.4, 2.9, z + s * 0.75]); }
  ladder(b, 3.9, 1.35, [X + 0.42, 1.0, -9.1], YEUX);
  tuyau([[X + 0.3, 4.4, 9.4], [X + 0.25, 3.0, 9.45], [X + 0.2, 2.2, 9.9], [X + 0.2, 2.1, 13], [X + 0.1, 1.9, 16.6], [X - 0.1, 0.6, 17.6], [X - 0.1, -1.4, 18.4]], 0.17, metal('#5c4a3a', 0.7), [[[X + 0.27, 3.5, 9.42], 'y'], [[X + 0.2, 2.1, 11.2], 'z'], [[X + 0.17, 2.05, 14.4], 'z']]);
  tuyau([[X + 0.35, 4.7, 10.2], [X + 0.3, 3.6, 10.3], [X + 0.3, 3.4, 12], [X + 0.35, 3.4, 16.8]], 0.09, laitonM, [[[X + 0.3, 3.42, 11.6], 'z'], [[X + 0.32, 3.4, 15], 'z']]);
  b.at(placed([X + 0.48, 3.15, 14.0], [0, 0, Math.PI / 2]), () => hatch(b, 0.5, T.ocre));
  b.decal('13', 1.5, 1.5, [X + 0.42, 3.3, 12.6], YEUX);
  // --- L'étrave, à gauche : deux tôles qui se rejoignent, sans rien de pointu.
  const nez: V3[] = [[X + 0.5, 0.9, -17], [X + 3.4, 0.9, -20.2], [X + 6.5, 0.9, -20.2]];
  for (const [y0, y1, m] of [[-1.6, 0.9, T.sombre], [0.9, 3.0, T.coque], [3.0, BAS + 0.75, T.verte]] as [number, number, Mat][]) b.shell([y0, y1].map((y) => nez.map(([x, , z]): V3 => [x + (y < 0 ? 0.9 : 0), y, z + (y < 0 ? 0.7 : 0)])).map((r) => r.reverse()), riveted(m, 1.1), true, true);
  b.shell([[[X + 0.6, BAS, -17], [X + 6.5, BAS, -17]], [[X + 3.4, BAS, -20.1], [X + 6.5, BAS, -20.1]]], riveted(T.sombre, 1.2), true);
  // --- La poupe, à droite : un cylindre couché, un volant qu'on devine.
  boite(X + 1.2, X + 6.5, -1.4, 3.1, 17, 21, T.sombre);
  for (const [z0, z1, m] of [[17.05, 18.9, T.verte], [19.0, 20.95, T.coque]] as [number, number, Mat][]) { boite(X + 1.0, X + 1.25, 0.95, 3.05, z0, z1, riveted(m, -0.24)); boite(X + 1.05, X + 1.25, -1.3, 0.9, z0, z1, riveted(T.sombre, -0.3)); }
  for (const z of [17, 18.95, 20.95]) boite(X + 0.85, X + 1.2, -1.4, 3.1, z - 0.07, z + 0.07, IRON);
  porthole(b, 0.22, [X + 0.98, 2.15, 20], YEUX, false); ladder(b, 3.4, 1.3, [X + 0.95, -0.4, 17.75], YEUX);
  for (let i = 0; i <= 3; i++) b.box(0.05, 0.9, 0.05, IRON, [X + 0.75, 3.75, 17.4 + i * 1.2]);
  tuyau([[X + 0.75, 4.2, 17.2], [X + 0.75, 4.18, 19], [X + 0.75, 4.2, 21.1]], 0.028, IRON);
  boite(X + 0.7, X + 6.5, 3.1, 3.3, 17, 21.2, riveted(T.coque, -0.3));
  b.at(placed([X + 0.05, ESSIEU, 18.35], [Math.PI / 2, 0, 0]), () => cylinder(b, 0.62, 1.7, metal('#5a4f41', 0.5)));
  boite(X + 0.4, X + 1.3, -2.9, -1.0, 17.9, 20.2, riveted(CASTING, -0.3));
  // --- La porte : deux piles de fonte, un linteau, et le tunnel qui va à la forge.
  for (const e of [-1, 1]) {
    boite(X - 0.62, X + 1.3, 0.4, PONT + 0.55, e * 2.2 - 0.33, e * 2.2 + 0.33, riveted(CASTING, -0.26));
    boite(X - 0.74, X - 0.6, 0.9, 1.7, e * 2.2 - 0.42, e * 2.2 + 0.42, riveted(IRON, -0.2));
    boite(X - 0.74, X + 1.3, PONT + 0.5, PONT + 0.68, e * 2.2 - 0.42, e * 2.2 + 0.42, IRON);
    tuyau([[X - 0.35, 0.95, e * 2.68], [X - 0.35, 2.4, e * 2.68], [X - 0.3, 3.9, e * 2.72], [X - 0.1, 4.6, e * 2.9]], 0.075, laitonM, [[[X - 0.35, 1.9, e * 2.68], 'y'], [[X - 0.33, 3.2, e * 2.69], 'y']]);
  }
  b.box(0.75, 0.5, 4.3, riveted(CASTING, -0.24), [X - 0.35, 4.42, 0]);
  b.box(0.1, 0.12, 3.7, laitonM, [X - 0.74, 4.3, 0]);
  // --- Le nid du tireur : un plancher en saillie, un pare-balles bas (la pièce et l'homme passent au-dessus), une niche sombre derrière.
  const [sol, av] = [4.62, FOE_GUN.x - 0.95];
  boite(av, X + 1.3, sol - 0.12, sol, -1.87, 1.87, riveted(T.sombre, -0.3));
  for (const e of [-1, 1]) {
    b.beam([X - 0.6, 3.3, e * 1.95], [av + 0.15, sol - 0.15, e * 1.6], 0.15, CASTING);
    b.box(X - av - 0.55, 0.52, 0.09, riveted(T.coque, -0.16), [(av + X - 0.55) / 2, sol + 0.26, e * 1.84]);
    b.box(0.1, 0.5, 1.02, riveted(T.coque, -0.16), [av + 0.02, sol + 0.24, e * 1.3], [0, 0, 0.08]);
  }
  b.box(0.1, 0.36, 1.62, riveted(T.ocre, -0.16), [av - 0.02, sol + 0.18, 0], [0, 0, 0.08]);
  boite(X + 1.2, X + 1.35, sol, PONT + 0.6, -1.9, 1.9, T.noir);
  for (const z of [-1.3, -0.4, 0.4]) b.box(0.05, 2.0, 0.05, metal('#241f1b', 0.6), [X + 1.1, sol + 1, z]);
  b.box(0.06, 1.75, 0.95, riveted(metal('#241f1b', 0.6), -0.15), [X + 1.12, sol + 0.9, 0.9]);
  boite(X + 0.95, X + 2.6, PONT + 0.55, PONT + 0.7, -2.5, 2.5, riveted(T.coque, -0.3));
  // --- Les ponts. On les voit d'en haut : trappes, manches à air, câbles, une chaudière couchée, un abri de conduite.
  boite(X + 0.75, X + 6.6, PONT - 0.12, PONT, -8.4, 8.4, riveted(metal('#61584a', 0.6), 1.3));
  for (const e of [-1, 1]) boite(X + 0.7, X + 6.6, BAS - 0.1, BAS, e < 0 ? -17 : 8.4, e < 0 ? -8.4 : 17, riveted(metal('#5b5347', 0.6), 1.3));
  b.at(placed([X + 2.5, BAS + 1.42, -12.4], [Math.PI / 2, 0, 0]), () => { drum(b, 1.25, 5.6, metal('#5a2c1e', 0.55)); for (const y of [-1.9, 0.2, 2.1]) b.band(1.29, 1.29, 0.13, IRON, [0, y, 0], 'y', 28); });
  for (const z of [-14.4, -10.4]) b.box(2.0, 0.7, 0.3, riveted(CASTING, 0), [X + 2.5, BAS + 0.3, z]);
  b.lathe([[0.5, 0], [0.5, 0.35], [0.42, 0.55], [0.2, 0.68], [0, 0.72]], laitonM, [X + 2.5, BAS + 2.6, -13.4]);
  tuyau([[X + 2.5, BAS + 2.7, -11.3], [X + 2.3, BAS + 3.2, -11.2], [X + 1.5, BAS + 3.0, -10.4], [X + 1.1, BAS + 1.6, -9.3], [X + 1.1, PONT + 0.35, -8.2], [X + 1.4, PONT + 0.3, -5.2]], 0.15, metal('#6b4a35', 0.6), [[[X + 1.1, BAS + 1.9, -9.45], 'y'], [[X + 1.2, PONT + 0.33, -7], 'z']]);
  flue(b, rng, 'droit', 0.62, 7, [X + 4.4, BAS, -9.6], [0.02, 0, 0.02]);
  b.box(2.6, 1.65, 3.4, riveted(T.coque, -0.24), [X + 3.1, PONT + 0.82, 5.6]); b.box(3.1, 0.12, 3.9, riveted(RUSTY, 0), [X + 3.0, PONT + 1.72, 5.6], [0, 0, 0.05]);
  for (let i = 0; i < 4; i++) { const z = 4.35 + i * 0.83; b.box(0.06, 0.62, 0.6, T.noir, [X + 1.78, PONT + 1.02, z]); b.box(0.09, 0.06, 0.7, IRON, [X + 1.76, PONT + 0.68, z]); b.box(0.09, 0.7, 0.05, IRON, [X + 1.76, PONT + 1.02, z + 0.36]); }
  b.light(0.02, 0.5, 0.5, '#d98a3c', 0.55, [X + 1.74, PONT + 1.02, 5.18]);
  flue(b, rng, 'coude', 0.2, 1.3, [X + 3.6, BAS, 10.2]); flue(b, rng, 'chapeau', 0.16, 1.0, [X + 2.4, PONT, -3.4]);
  for (const [x, z, w] of [[2.2, -5.6, 1.3], [3.9, 1.9, 1.1], [2.6, 14.6, 1.4]]) { const y = Math.abs(z) > 8.4 ? BAS : PONT; b.box(w, 0.22, w * 0.8, riveted(T.sombre, -0.16), [X + x, y + 0.1, z]); b.box(w * 0.5, 0.05, 0.05, STEEL, [X + x, y + 0.26, z]); }
  for (const [z, h] of [[12.1, 1.15], [9.2, 0.8]]) { b.cyl(0.55, 0.55, h, riveted(z > 10 ? T.ocre : ZINC, -0.2), [X + 1.7, BAS + h / 2, z], 'y', 20); b.cyl(0.58, 0.58, 0.06, IRON, [X + 1.7, BAS + h, z], 'y', 20); }
  // Une grue couchée sur le pont, son câble, un mât de hauban.
  truss(b, [X + 4.2, BAS, 13.2], [X + 1.4, BAS + 3.0, 18.4], 0.34, metal('#6a4a2c', 0.75), 7);
  b.beam([X + 1.4, BAS + 3.0, 18.4], [X + 1.35, 1.1, 18.5], 0.022, DARK, true);
  b.box(0.3, 0.42, 0.3, CASTING, [X + 1.35, 1.0, 18.5]);
  b.beam([X + 5.4, PONT, 1.4], [X + 5.5, PONT + 6, 1.4], 0.13, TAR, true);
  for (const p of [[X + 1, PONT, -7.8], [X + 1, BAS, 15.8]] as V3[]) b.beam([X + 5.5, PONT + 5.6, 1.4], p, 0.018, DARK, true);
  // Les bittes où mordent les grosses chaînes.
  for (const [y, z] of [[3.1, -8.75], [1.35, 8.6]]) { b.box(0.7, 0.7, 0.7, riveted(CASTING, 0), [X + 0.2, y, z]); b.cyl(0.16, 0.16, 0.6, STEEL, [X - 0.1, y, z], 'z', 12); }
  // Trois fanaux en tout : un de chaque côté de la porte, un à la poupe.
  for (const [z, y] of [[-2.95, 3.75], [2.95, 3.75], [9.6, 4.0]]) fanal(b, [X - 0.1 - (y > 3.9 ? -0.4 : 0), y, z]);
}
const laitonM = metal('#80613a', 0.45, 'brass');
function fanal(b: Batch, p: V3) {
  b.at(placed(p), () => {
    b.tube([[0.25, 0.15, 0], [-0.1, 0.24, 0], [-0.32, 0.16, 0]], [0.022], IRON, 8, 6);
    b.cyl(0.05, 0.13, 0.1, CASTING, [-0.32, 0.06, 0], 'y', 10); b.cyl(0.11, 0.09, 0.05, CASTING, [-0.32, -0.27, 0], 'y', 10);
    for (let i = 0; i < 5; i++) { const a = i * 1.257; b.box(0.014, 0.28, 0.014, IRON, [-0.32 + Math.cos(a) * 0.11, -0.12, Math.sin(a) * 0.11]); }
    b.shine(new THREE.SphereGeometry(0.07, 10, 8), '#ffb468', 2.1, [-0.32, -0.12, 0]);
  });
}
/** Une niche profonde : la tuyauterie passe là, avec ses vannes. */
function niche(b: Batch, z: number, l: number, e: number) {
  const back = X + 1.15;
  b.box(0.1, 3.9, l, T.noir, [back, 2.35, z]);
  for (const s of [-1, 1]) b.box(1.0, 3.9, 0.06, T.sombre, [X + 0.65, 2.35, z + s * l * 0.49]);
  const tuyaux = e < 0 ? [[-0.5, 0.15, laitonM], [-0.12, 0.09, RUSTY], [0.16, 0.09, metal('#5c4a3a', 0.6)], [0.52, 0.17, metal('#4d5b50', 0.55)]] : [[-0.45, 0.2, metal('#6b4a35', 0.6)], [0.05, 0.1, laitonM], [0.45, 0.13, BURNT]];
  for (const [dz, r, m] of tuyaux as [number, number, Mat][]) { b.cyl(r, r, 3.7, m, [X + 0.75, 2.4, z + dz * l * 0.8], 'y', 12); for (const y of [1.6, 3.1]) b.cyl(r * 1.5, r * 1.5, r * 0.5, IRON, [X + 0.75, y + dz * 0.3, z + dz * l * 0.8], 'y', 12); }
  b.add(new THREE.TorusGeometry(0.24, 0.035, 7, 20), metal('#7a2a1c', 0.5), [X + 0.36, 2.2, z + (e < 0 ? -0.35 : 0.1)], [0, Math.PI / 2, 0]);
  b.cyl(0.04, 0.04, 0.4, STEEL, [X + 0.5, 2.2, z + (e < 0 ? -0.35 : 0.1)], 'x', 8);
  for (let i = 0; i < 3; i++) b.box(0.03, 0.03, 0.46, metal('#7a2a1c', 0.5), [X + 0.36, 2.2, z + (e < 0 ? -0.35 : 0.1)], [i * 1.047, 0, 0]);
  b.box(0.2, 0.16, l, riveted(IRON, 0), [X + 0.12, 4.2, z]);
}

/** Le tunnel, de la porte à la forge : presque noir, sauf ce que le feu éclaire. Le jour n'y entre pas. */
function tunnel() {
  const s = new Sculpt(), noir = cast('#2a2521', 0.6), l = 4.9, x = X + 2.15;
  s.box(l, 0.3, 3.9, cast('#241f1b', 0.5), [x, HAUT - 0.135, 0], [0, 0, 0], 0.22);
  s.box(l, 0.25, 3.9, noir, [x, 4.18, 0], [0, 0, 0], 0.12);
  for (const e of [-1, 1]) {
    s.box(0.22, 3.4, l, noir, [x, 2.6, e * 1.98], [0, Math.PI / 2, 0], 0.2);
    for (const dx of [-1.4, -0.2, 1, 2.2]) s.box(0.2, 3.1, 0.2, cast('#3a332c', 0.5), [x + dx, 2.55, e * 1.82], [0, 0, 0], 0.4);
    s.run([[x - 2.2, 3.5, e * 1.7], [x, 3.52, e * 1.7], [x + 2.3, 3.5, e * 1.7]], 0.07, laiton('#8c6a38', 0.5), 8, 0.5);
  }
  // Le fond du nid, noir lui aussi : le tireur s'y découpe.
  s.box(0.06, 2.15, 3.72, noir, [X + 1.14, 5.72, 0], [0, 0, 0], 0.16);
  for (const e of [-1, 1]) s.box(1.5, 2.1, 0.05, noir, [X + 0.45, 5.7, e * 1.85], [0, 0, 0], 0.35);
  return s.done();
}
/** La forge au fond : une seule gueule voûtée, le feu qui remue derrière une grille, et la suie rouge autour. */
function braise() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uDetail: air.uDetail, uTime: air.uTime, uForce: { value: 1 } },
    vertexShader: 'varying vec2 q; void main(){ q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D uDetail; uniform float uTime; uniform float uForce; varying vec2 q;
      void main() {
        vec2 p = q + vec2(0.0, 1.45);
        // La gueule : large, le cintre en haut ; en dehors, la tôle rougie qui s'éteint vite.
        float d = max(abs(p.x) - 1.12, p.y < 1.0 ? -p.y : length(vec2(p.x * 0.72, p.y - 1.0)) - 0.8);
        float n = texture2D(uDetail, vec2(q.x * 0.16, q.y * 0.09 - uTime * 0.11)).r * 0.6 + texture2D(uDetail, vec2(q.x * 0.39 + 0.3, q.y * 0.2 - uTime * 0.23)).r * 0.4;
        float feu = clamp(1.25 - p.y * 0.62 + (n - 0.5) * 2.3, 0.0, 1.0);
        vec3 c = mix(vec3(0.35, 0.03, 0.004), vec3(1.7, 0.42, 0.05), smoothstep(0.1, 0.5, feu));
        c = mix(c, vec3(2.7, 1.35, 0.4), smoothstep(0.55, 1.0, feu));
        float fer = smoothstep(0.045, 0.02, abs(abs(p.x) - 0.36)) + smoothstep(0.045, 0.02, abs(abs(p.x) - 0.98)) + smoothstep(0.05, 0.025, abs(p.y - 0.86));
        c *= 1.0 - 0.93 * clamp(fer, 0.0, 1.0);
        vec3 autour = vec3(0.3, 0.045, 0.008) * exp(-max(d, 0.0) * 2.6) * (0.5 + n);
        gl_FragColor = vec4(mix(c, autour, smoothstep(-0.03, 0.03, d)) * uForce, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.1), mat);
  m.rotation.y = -Math.PI / 2; m.position.set(X + 4.5, HAUT + 1.55, 0);
  return m;
}

/** Un vantail, son gond à l'origine, fermé le long de −z. Épais, cerclé, un volant au milieu. */
function vantail(e: number) {
  const s = new Sculpt(), [w, h] = [1.7, 2.95], tole = plate('#514739', 0.62, -0.2), fer: Stuff = cast('#3a342e', 0.55), z = -e * w / 2;
  s.box(0.14, h, w, tole, [0, h / 2 + 0.05, z]);
  for (const y of [0.3, h * 0.5, h - 0.2]) { s.box(0.26, 0.2, w + 0.04, fer, [0, y, z]); for (let i = 0; i < 6; i++) for (const c of [-1, 1]) bolt(s, [c * 0.13, y, z + (i / 5 - 0.5) * w * 0.88], 0.034, [0, 0, (-c * Math.PI) / 2]); }
  for (const q of [0.05, 0.95]) s.box(0.24, h, 0.16, fer, [0, h / 2 + 0.05, -e * w * q]);
  for (const y of [0.3, h - 0.2]) s.loft([[y - 0.2, 0.14, 0.14], [y + 0.2, 0.14, 0.14]], cast('#4a4137', 0.5), 14);
  for (const c of [-1, 1]) s.at([c * 0.2, h * 0.5 + 0.38, z], [0, 0, (-c * Math.PI) / 2], () => handwheel(s, 0.27, laiton('#8c6a38', 0.45), 0.026));
  s.bar([0, h * 0.5 + 0.38, z], [0, h * 0.5 + 0.38, -e * w * 0.97], 0.045, DARKS);
  return s.done();
}
/** La même matière, qui rougeoie par en bas et par les bords quand la porte va céder. */
function chauffee() {
  const m = createGrit(), avant = m.onBeforeCompile;
  m.emissive.set('#ff3204'); m.emissiveIntensity = 0;
  m.onBeforeCompile = (sh, r) => {
    avant.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= smoothstep(0.38, 0.95, mid.r * 0.6 + fine.g * 0.35 + 0.5 * (1.0 - clamp(vLp.y / 2.8, 0.0, 1.0))) * (0.12 + 0.88 * smoothstep(0.7, 1.65, abs(vLp.z)));');
  };
  m.customProgramCacheKey = () => 'abordage-porte';
  return m;
}

const PIVOT = new THREE.Vector3(X, 1, 0);
export class Machine {
  readonly root = new THREE.Group();
  /** Ce qui bouge avec le tangage. */
  private corps = new THREE.Group();
  private feu = braise();
  private portes: THREE.Mesh[];
  private chaude = chauffee();
  private roues: THREE.InstancedMesh;
  private bielles: THREE.InstancedMesh;
  /** 0 : la porte tient ; 1 : elle a cédé, depuis `tombe` secondes. */
  cede = false;
  private tombe = 0;
  private angle = 0;

  constructor() {
    const rng = seeded(911), b = new Batch(rng);
    flanc(b, rng);
    const coque = b.build(new Occlusion([b], 0.36));
    // Son ombre de fin de journée couvrirait toute la place : elle est donnée par des formes simples, plus basses (voir lieu.ts).
    coque.traverse((o) => { o.castShadow = false; });
    this.portes = [-1, 1].map((e) => {
      const m = new THREE.Mesh(vantail(e), this.chaude);
      m.position.set(X - 0.5, HAUT + 0.02, e * 1.83); m.receiveShadow = true;
      return m;
    });
    const fond = new THREE.Mesh(tunnel(), grit);
    fond.receiveShadow = true;
    this.corps.add(coque, fond, this.feu, ...this.portes);
    this.corps.position.copy(PIVOT).negate();
    this.root.position.copy(PIVOT);
    this.root.add(this.corps);
    const jante = new Batch(rng);
    wheel(jante, rng, 'locomotive', ROUE, 0.8, -1);
    this.roues = new THREE.InstancedMesh(jante.geometry(), grit, ROUES.length);
    const s = new Sculpt(), l = ROUES[1] - ROUES[0];
    s.box(0.09, 0.2, l, cast('#6d675e', 0.35), [0, 0, 0]);
    s.box(0.12, 0.08, l * 0.86, cast('#4d463e', 0.4), [0, 0, 0]);
    for (const e of [-1, 1]) s.at([0, 0, (e * l) / 2], [0, 0, Math.PI / 2], () => { s.loft([[-0.1, 0.24, 0.24], [0.1, 0.24, 0.24]], cast('#5a534a', 0.35), 18); s.loft([[0.1, 0.13, 0.13], [0.17, 0.12, 0.12]], laiton('#8c6a38', 0.4), 14); });
    this.bielles = new THREE.InstancedMesh(s.done(), grit, 3);
    for (const m of [this.roues, this.bielles]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.corps.add(m); }
    this.neuf();
  }
  neuf() { this.cede = false; this.tombe = 0; }

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private readonly un = new THREE.Vector3(1, 1, 1);
  private readonly axe = new THREE.Vector3(1, 0, 0);
  /** `avance` : mètres de sable passés sous les roues. `danger` : de 0 à 1, sa porte va lâcher. */
  update(temps: number, dt: number, avance: number, danger: number, lueur: number) {
    const { root, m, q, p, un, axe } = this;
    root.rotation.x = 0.0032 * Math.sin(temps * 0.83) + 0.0011 * Math.sin(temps * 2.9 + 1);
    root.position.y = PIVOT.y + 0.012 * Math.sin(temps * 1.9);
    this.angle = -avance / ROUE;
    q.setFromAxisAngle(axe, this.angle);
    ROUES.forEach((z, i) => this.roues.setMatrixAt(i, m.compose(p.set(ROUE_X, ESSIEU, z), q, un)));
    const [dy, dz] = [Math.cos(this.angle) * MANETON, Math.sin(this.angle) * MANETON];
    q.identity();
    for (const i of [0, 1]) this.bielles.setMatrixAt(i, m.compose(p.set(ROUE_X - 0.47, ESSIEU + dy, (ROUES[i * 2] + ROUES[i * 2 + 1]) / 2 + dz), q, un));
    // La grande bielle, de la roue arrière au cylindre de poupe : son pied glisse à plat, sa tête tourne.
    const l = ROUES[1] - ROUES[0], pied = Math.sqrt(l * l * 0.36 - dy * dy);
    q.setFromAxisAngle(axe, Math.atan2(dy, pied));
    this.bielles.setMatrixAt(2, m.compose(p.set(ROUE_X - 0.6, ESSIEU + dy / 2, ROUES[3] + dz + pied / 2), q, this.court));
    this.roues.instanceMatrix.needsUpdate = this.bielles.instanceMatrix.needsUpdate = true;
    this.feu.material.uniforms.uForce.value = lueur;
    this.chaude.emissiveIntensity = this.cede ? 0.7 * Math.exp(-this.tombe * 0.35) : danger * (0.75 + 0.25 * Math.sin(temps * 9));
    if (this.cede) this.tombe += dt;
    this.portes.forEach((d, i) => {
      const e = i ? 1 : -1, repos = i ? 1.36 : 1.5;
      const bat = danger * danger * 0.07 * (Math.sin(temps * 31 + i) + Math.sin(temps * 47 + i * 2)) * Math.max(0, Math.sin(temps * 2.3 + i * 1.4) + 0.3);
      // Elle cède : un vantail part à la volée contre le mur, l'autre s'arrache et tombe à plat sur le parvis.
      const t = this.tombe, vol = Math.min(1, t / 0.32), chute = i && this.cede ? THREE.MathUtils.clamp((t - 0.12) / 0.62, 0, 1) ** 2 : 0;
      d.rotation.set(0, e * (repos + bat + (this.cede ? (i ? 0.25 : 1.35) * (1 - (1 - vol) ** 3) : 0)), 0);
      d.rotation.z = chute * (Math.PI / 2 - 0.08) + (chute >= 1 ? 0.05 * Math.sin((t - 0.74) * 22) * Math.exp(-(t - 0.74) * 7) : 0);
      d.position.set(X - 0.5 - chute * 0.5, HAUT + 0.02 + chute * 0.13, e * 1.83);
    });
  }
  private readonly court = new THREE.Vector3(1, 1, 0.6);
}
