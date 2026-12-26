import type { Family, Size } from '../evolution';
import { pick, wobble, type Rng } from '../random';
import { BLACK, BRICKS, CONCRETE, girder, GLASS, jag, letters, PAINTS, pane, PAPERS, pile, post, railing, REBAR, rebars, shorn, STEEL, TAR, WOOD, wreck, ZINC } from './bits';
import { place, type Mason } from './mason';
import { stuff, type Stuff } from './matter';

/** Emprise au sol, dans le repère du bâtiment. `from` : hauteur sous laquelle on passe. */
export interface Foot {
  x: number;
  z: number;
  hx: number;
  hz: number;
  from: number;
  top: number;
}

/** Comment il meurt : il s'écrase étage par étage, il se couche d'un bloc, ou il tombe travée après travée. */
export type Style = 'ecrase' | 'couche' | 'travees';

/** Ce qu'il faut savoir d'un bâtiment, en plus de sa géométrie. */
export interface Blueprint {
  /** Taille de machine qui le ronge à pleine vitesse. */
  size: Size;
  /** Secondes pour une machine de cette taille. */
  tough: number;
  family: Family;
  tall: number;
  style: Style;
  feet: Foot[];
  /** Hauteur du tas à la fin, et dunes propres à ce bâtiment : [x, z, rayon x, rayon z, hauteur]. */
  heap: number;
  dunes: [number, number, number, number, number][];
  /** Congère au vent. */
  drift: number;
}

export type KindId = 'immeuble' | 'usine' | 'chateau' | 'citerne' | 'silos' | 'station' | 'pont' | 'parking' | 'cheminee';

/** Un immeuble d'habitation : refends, planchers, balcons. Un bout s'est arraché et montre les chambres. */
function immeuble(b: Mason, rng: Rng): Blueprint {
  const bays = 4 + Math.floor(rng() * 2.4);
  const floors = 6 + Math.floor(rng() * 3);
  const [bay, fh, D] = [5.4, 3, 11.6];
  const W = bays * bay;
  const torn = rng() < 0.5 ? 1 : -1;
  const raw = pick(rng, CONCRETE);
  const paint = stuff('enduit', pick(rng, PAINTS), 0.42 + rng() * 0.2);
  const accent = stuff('enduit', pick(rng, PAINTS), 0.55);
  const frame = stuff('tissu', pick(rng, ['#a59c8a', '#5b4a3a', '#7d8580']), 0.6);
  const iron = stuff('acier', pick(rng, ['#59636a', '#6c5a40', '#4a5a50']), 0.7);
  const fromEnd = (i: number) => (torn > 0 ? bays - 1 - i : i);
  // Le haut du bout arraché manque, en escalier.
  const lost = [3 + Math.floor(rng() * 2), 1 + Math.floor(rng() * 2), rng() < 0.5 ? 1 : 0];
  const topOf = (i: number) => floors - (lost[fromEnd(i)] ?? 0);
  const stair = Math.floor(bays / 2);
  const loggia = rng() < 0.5;
  const skinny = rng() < 0.4 ? 1 : 0;
  const cells: number[][] = [];
  const paper = () => stuff('papier', pick(rng, PAPERS), 0.45 + rng() * 0.2, rng() < 0.45 ? 1 : 0);

  for (let i = 0; i < bays; i++) {
    cells[i] = [];
    const x = -W / 2 + (i + 0.5) * bay;
    const end = fromEnd(i) === 0;
    for (let f = 0; f < topOf(i); f++) {
      const y = f * fh;
      const roof = f === topOf(i) - 1;
      const edge = end || f >= topOf(i + torn) || topOf(i + torn) === undefined;
      cells[i][f] = b.piece('plancher', () => b.at(place(x, y, 0), () => {
        const [left, right] = [paper(), paper()];
        const slab = (yy: number, broken: boolean, top: Stuff) => {
          if (!broken) return b.box(bay, 0.22, D, top, [0, yy - 0.11, 0], undefined, 'xX');
          // Bord cassé : une ligne en dents, des fers qui pendent.
          const s = torn;
          const reach = () => s * (bay / 2 - 0.2 - rng() * rng() * (end ? 3.4 : 1.6));
          const cut: [number, number][] = Array.from({ length: 7 }, (_, k) => [reach(), D / 2 - (k / 6) * D]);
          b.slab([[-s * bay / 2, D / 2], ...cut, [-s * bay / 2, -D / 2]], 0.22, top, yy, raw);
          for (const [cx, cz] of cut) rebars(b, [cx, yy - 0.11, cz - 0.4], [cx, yy - 0.11, cz + 0.4], [s, -0.25, 0], 2, 1.3);
        };
        if (f) slab(0, edge, stuff('carreaux', pick(rng, ['#9b8f7c', '#8b7059', '#7f8c88']), 0.6));
        if (roof) slab(fh, edge || fromEnd(i) > 0, TAR);
        // Refend du côté sain ; les pièces ont chacune leur papier.
        const inner = -torn * (bay / 2);
        b.at(place(inner, 0, D / 2, Math.PI / 2), () => b.wall(D, fh - 0.22, 0.18, f % 2 ? [] : [[D * 0.42, 0, 1, 2.1]], left, right));
        // Cloison du couloir, avec sa porte.
        const z = -0.9;
        const long = end ? bay * (0.45 + rng() * 0.3) : bay;
        if (rng() < 0.85) b.at(place(-torn * (bay / 2 - 0.09) + (torn > 0 ? 0 : -long), 0, z), () => {
          const door = 0.5 + rng() * (long - 1.8);
          b.wall(long, fh - 0.24, 0.1, [[door, 0, 0.95, 2.08]], left, right);
          if (rng() < 0.6) b.box(0.05, 2, 0.88, WOOD, [door + 0.05, 1.02, 0.45], [0, 0.3 + rng(), 0]);
        });
        if (rng() < 0.55) b.box(0.1, fh - 0.24, D / 2 + z - 0.3, paper(), [-torn * bay * 0.05, (fh - 0.24) / 2, (D / 2 + z) / 2 + 0.3 - 0.45], undefined, 'yY');
        if (!edge && rng() < 0.6) return;
        // Ce qui reste des gens : lit, armoire, baignoire, table.
        const zone = -torn * bay * 0.22;
        const what = rng();
        if (what < 0.4) {
          const cloth = stuff('tissu', pick(rng, ['#8a7a66', '#7b5a4a', '#66737a']), 0.7);
          b.box(1.4, 0.3, 2, WOOD, [zone, 0.2, 3.4], [0, wobble(rng) * 0.3, 0]);
          b.box(1.3, 0.22, 1.9, cloth, [zone + 0.1, 0.44, 3.35], [0, wobble(rng) * 0.4, wobble(rng) * 0.05]);
          b.box(1.4, 0.8, 0.08, WOOD, [zone, 0.5, 2.36]);
        } else if (what < 0.65) {
          b.box(1.5, 0.52, 0.72, stuff('carreaux', '#b8b0a0', 0.2), [zone, 0.28, -3.6], [0, wobble(rng) * 0.2, 0]);
          b.box(0.4, 0.42, 0.6, stuff('carreaux', '#b8b0a0', 0.2), [zone + torn * 1.5, 0.22, -4]);
          b.beam([zone - 0.6, 0, -4.4], [zone - 0.6, fh - 0.3, -4.4], 0.09, STEEL, 5);
        } else {
          b.box(1.3, 0.06, 0.8, WOOD, [zone, 0.74, 2.6], [0, rng(), rng() < 0.4 ? 0.4 : 0]);
          for (const [lx, lz] of [[-0.5, -0.3], [0.5, 0.3]]) b.box(0.06, 0.72, 0.06, WOOD, [zone + lx, 0.36, 2.6 + lz]);
        }
        if (rng() < 0.6) b.box(0.9, 1.9, 0.5, WOOD, [-torn * (bay / 2 - 0.65), 0.96, 0.4 + rng()], [0, 0, rng() < 0.3 ? 0.12 : 0]);
      }));
    }
  }

  // Façades : des panneaux préfabriqués, un par travée et par étage.
  for (const face of [1, -1]) for (let i = 0; i < bays; i++) for (let f = 0; f < topOf(i); f++) {
    const near = fromEnd(i);
    const high = f / floors;
    if (near === 0 && rng() < 0.62) continue;
    if (near === 1 && rng() < 0.18 + high * 0.2) continue;
    if (near > 1 && rng() < 0.035) continue;
    const x = -W / 2 + (i + 0.5) * bay;
    const host = cells[i][f];
    b.piece('mur', () => b.at(place(x, f * fh, 0, face > 0 ? 0 : Math.PI), () => b.at(place(0, 0, D / 2), () => {
      const inside = paper();
      const stairs = i === stair && face > 0;
      const balcony = !stairs && f > 0 && (face > 0 ? (i + skinny) % 2 === 0 || loggia : (i + f) % 3 === 0);
      const holes: [number, number, number, number][] = stairs
        ? f ? [[1.9, 0.5, 1.5, 0.5], [1.9, 1.25, 1.5, 0.5], [1.9, 2, 1.5, 0.5]] : [[1.5, 0, 2.3, 2.4]]
        : balcony ? [[0.55, 0.02, 2.1, 2.25], [3.6, 0.95, 1.2, 1.3]] : [[0.7, 0.95, 1.6, 1.35], [3.1, 0.95, 1.6, 1.35]];
      // Rien ne reste pareil d'un étage à l'autre : un panneau a brûlé, un autre a été repeint, un troisième pend ou n'a plus que son bas.
      const lot = rng();
      const coat = stairs || (f === 0 && near > 0) ? accent : lot < 0.16 ? { ...paint, wear: 0.95 } : lot < 0.24 ? raw : lot < 0.31 ? { ...paint, k: 0.6 + rng() * 0.4 } : { ...paint, wear: paint.wear + wobble(rng) * 0.24 };
      const hurt = stairs ? 1 : rng();
      const slack = hurt > 0.12 && hurt < 0.19 ? 0.05 + rng() * 0.09 : 0;
      if (hurt < 0.12) {
        // La moitié du panneau est tombée dans la rue.
        const [l, r] = rng() < 0.5 ? [0.5 + rng(), 2.2 + rng()] : [2.2 + rng(), 0.5 + rng()];
        b.at(place(-bay / 2 + 0.02, 0.015, 0), () => shorn(b, bay - 0.04, fh - 0.03, 0.2, coat, l, r));
        rebars(b, [-bay / 2 + 0.3, fh - 0.1, 0], [bay / 2 - 0.3, fh - 0.1, 0], [0, -1, 0.5], 8, 0.8);
      } else b.at(place(-bay / 2 + 0.02, 0.015, 0, 0, slack, slack * wobble(rng)), () => {
        b.wall(bay - 0.04, fh - 0.03, 0.22, holes, coat, inside);
        for (const [hx, hy, hw, hh] of holes) if (hh > 0.6) b.at(place(hx, hy, -0.03), () => pane(b, hw, hh, frame));
        // Appuis de fenêtre : une ligne d'ombre qui donne l'échelle.
        if (!stairs) for (const [hx, hy, hw] of holes) if (hy > 0.5) b.box(hw + 0.24, 0.09, 0.3, raw, [hx + hw / 2, hy - 0.045, 0.14], undefined, 'z');
        if (stairs) return;
        for (const [hx, hy, hw, hh] of holes) {
          const what = rng();
          // Volets : un battant sur deux est resté, souvent par un seul gond.
          if (hy > 0.5 && what < 0.3) for (const s of [-1, 1]) if (rng() < 0.62) {
            const hung = rng() < 0.35 ? wobble(rng) * 0.35 : 0;
            b.at(place(hx + (s < 0 ? 0 : hw), hy + hh, 0.13, s * (0.1 + rng() * 0.5), 0, hung), () => {
              b.box(hw / 2, hh, 0.04, WOOD, [(s * hw) / 4, -hh / 2, 0]);
              for (const y of [0.2, 0.8]) b.box(hw / 2 - 0.04, 0.09, 0.07, WOOD, [(s * hw) / 4, -hh * y, 0], undefined, 'zxX');
            });
          } else if (hy > 0.5 && what < 0.42) {
            // Un climatiseur rouillé, son tuyau.
            b.box(0.75, 0.5, 0.34, stuff('acier', '#8b8475', 0.8), [hx + hw / 2, hy - 0.45, 0.3], [0, 0, wobble(rng) * 0.12]);
            b.tube(0.19, 0.19, 0.02, BLACK, [hx + hw / 2 + 0.12, hy - 0.45, 0.48], [Math.PI / 2, 0, 0], 12);
            b.beam([hx + hw / 2 - 0.3, hy - 0.6, 0.2], [hx + hw / 2 - 0.36, hy - 1.7, 0.14], 0.035, BLACK, 4);
          } else if (what > 0.88) b.beam([hx + hw / 2, hy - 0.05, 0.16], [hx + hw / 2 + wobble(rng) * 0.4, hy - 0.8 - rng(), 0.14], 0.02, BLACK, 3);
        }
        // Le coin d'un panneau a cassé : le vide, et les fers.
        if (rng() < 0.16) rebars(b, [0.1, fh - 0.2, 0.05], [0.9, fh - 0.12, 0.05], [0, -0.6, 1], 5, 0.5);
      });
      if (stairs && rng() < 0.9) {
        // La descente d'eau : un tronçon par étage, avec des manques.
        b.tube(0.07, 0.07, fh + 0.05, ZINC, [bay / 2 - 0.22, fh / 2, 0.2], [0, 0, wobble(rng) * 0.02], 8, false);
        b.box(0.24, 0.05, 0.12, iron, [bay / 2 - 0.22, fh * 0.8, 0.16]);
      }
      if (stairs && !f) {
        b.box(3.4, 0.2, 1.8, raw, [0.1, 2.62, 0.9], [0.05, 0, wobble(rng) * 0.05], 'z');
        for (const s of [-1, 1]) b.beam([0.1 + s * 1.45, 0, 1.6], [0.1 + s * 1.45, 2.55, 1.6], 0.12, iron, 6);
      }
      if (!balcony) return;
      const fate = rng();
      if (fate < 0.08) return rebars(b, [-bay / 2 + 0.4, 0, 0.1], [bay / 2 - 0.4, 0, 0.1], [0, -0.2, 1], 7, 0.8);
      const tilt = fate < 0.18 ? 0.35 : 0;
      b.at(place(0, 0.02, 0.1, 0, tilt), () => {
        const w = loggia ? bay - 0.1 : bay * 0.62;
        b.at(place(loggia ? 0 : -bay * 0.16, 0, 0), () => {
          b.box(w, 0.16, 1.35, raw, [0, -0.08, 0.68], undefined, 'z');
          const style = (i * 7 + (loggia ? 1 : 0)) % 3;
          if (style === 0) {
            b.box(w, 0.86, 0.1, accent, [0, 0.5, 1.3]);
            b.box(w, 0.05, 0.16, raw, [0, 0.98, 1.3]);
            for (const s of [-1, 1]) b.box(0.1, 0.86, 1.2, accent, [s * (w / 2 - 0.05), 0.5, 0.65], undefined, 'zZ');
          } else {
            railing(b, w, [0, 0, 1.3], iron);
            if (style === 2) for (let k = 0; k < 4; k++) if (rng() < 0.8) b.box(w / 4 - 0.04, 0.74, 0.04, stuff('tole', accent.c, 0.6), [-w / 2 + (k + 0.5) * (w / 4), 0.52, 1.34], [wobble(rng) * 0.06, 0, wobble(rng) * 0.05]);
          }
          if (loggia && rng() < 0.6) b.box(0.08, fh - 0.2, 1.1, paint, [w / 2, fh / 2 - 0.1, 0.6], undefined, 'yYz');
          if (rng() < 0.2) b.quad([-w * 0.3, 0.35, 1.38], [w * 0.05, 0.3, 1.4], [w * 0.05, 1.02, 1.37], [-w * 0.3, 1.02, 1.37], stuff('tissu', pick(rng, ['#8a5a48', '#7b7c62', '#a08a5a']), 0.7), true);
        });
      });
    })), host, [0, face]);
  }

  // Pignon aveugle au bout sain, avec sa grande bande peinte.
  const blind = torn > 0 ? 0 : bays - 1;
  for (let f = 0; f < topOf(blind); f++) for (const half of [-1, 1]) b.piece('mur', () => b.at(place(-torn * (W / 2 + 0.11), f * fh + 0.015, (half * D) / 4, (-torn * Math.PI) / 2), () => {
    b.box(D / 2 - 0.03, fh - 0.03, 0.22, half * torn > 0 && f > 0 ? accent : paint, [0, fh / 2, 0]);
  }), cells[blind][f], [-torn, 0]);

  // Le toit : acrotère, édicule d'ascenseur, souches, vieux mât.
  for (let i = 0; i < bays; i++) {
    const f = topOf(i) - 1;
    const x = -W / 2 + (i + 0.5) * bay;
    b.piece('toit', () => b.at(place(x, (f + 1) * fh, 0), () => {
      if (fromEnd(i) > 1) for (const s of [-1, 1]) if (rng() < 0.9) b.box(bay, 0.5, 0.18, raw, [0, 0.25, s * (D / 2 - 0.02)], undefined, 'xXy');
      if (i === stair) {
        b.box(3.4, 2.5, 4.4, paint, [0, 1.25, 0.4], undefined, 'y');
        b.box(3.8, 0.18, 4.8, raw, [0, 2.6, 0.4]);
        b.box(0.95, 2, 0.06, stuff('acier', '#4d463c', 0.8), [1.74, 1, 0.8], [0, 1.57, 0]);
      } else if (fromEnd(i) > 0) {
        for (let k = 0; k < 2; k++) b.box(0.7, 1 + rng() * 0.5, 0.7, raw, [wobble(rng) * 1.8, 0.6, wobble(rng) * 3.6], undefined, 'y');
        if (rng() < 0.6) {
          b.beam([1, 0, 2], [1.3, 3.8, 2.2], 0.06, iron, 4);
          for (const y of [2.6, 3.2, 3.6]) b.beam([0.7, y, 1.6], [1.8, y + 0.1, 2.8], 0.03, iron, 3);
        }
      }
    }), cells[i][f]);
  }

  // Une dalle qui pend encore à ses fers, au bord de la déchirure.
  const hang = 1 + Math.floor(rng() * Math.max(1, topOf(torn > 0 ? bays - 1 : 0) - 1));
  const lip = torn * (W / 2 - 1.2);
  b.piece('mur', () => b.at(place(lip, hang * fh - 0.1, 1.4, 0, 0, -torn * 1.18), () => {
    b.slab([[0, -1.7], [torn * 2.3, -1.4], [torn * 2.9, 0.2], [torn * 2.1, 1.6], [0, 1.3]], 0.22, raw, 0);
    rebars(b, [0, -0.1, -1.6], [0, -0.1, 1.2], [-torn, 0.3, 0], 6, 0.9);
  }), cells[torn > 0 ? bays - 1 : 0][Math.min(hang, topOf(torn > 0 ? bays - 1 : 0) - 1)], [torn, 0]);
  b.piece('sol', () => b.at(place(torn * (W / 2 + 0.6), 0, 0), () => pile(b, 4.6, D * 0.55, 2.4, 46, [raw, raw, paint, stuff('beton', '#8a7f6c', 0.7)])));
  // Fondations : le terrain n'est jamais plat.
  b.piece('sol', () => b.box(W + 0.3, 5, D + 0.3, raw, [0, -2.52, 0], undefined, 'y'));

  return { size: 3, tough: 58 + bays * 2, family: 'acier', tall: floors * fh, style: 'ecrase', feet: [{ x: 0, z: 0, hx: W / 2, hz: D / 2 + 0.1, from: 0, top: floors * fh }], heap: 3.4, dunes: [], drift: 2.6 };
}

/** Une usine à sheds : murs de brique, toit en dents de scie, verrières crevées. */
function usine(b: Mason, rng: Rng): Blueprint {
  const [sheds, pitch, D, h, rise] = [3 + Math.floor(rng() * 2), 8.6, 21, 6, 3.5];
  const W = sheds * pitch;
  const brick = stuff('brique', pick(rng, BRICKS), 0.5, 0.4);
  const cap = pick(rng, CONCRETE);
  const iron = stuff('acier', pick(rng, ['#5a4a3c', '#4c5650', '#61503a']), 0.75);
  const roof = stuff('tole', pick(rng, ['#8a8478', '#7a5c44', '#76807c']), 0.62);
  const inside = stuff('enduit', '#b0a68f', 0.65);
  const bands = 3;
  const dz = D / bands;
  const flip = rng() < 0.5 ? 1 : -1;
  const cells: number[][] = [];
  b.at(place(0, 0, 0, flip > 0 ? 0 : Math.PI), () => {
    // Poteaux d'acier : ils tiennent jusqu'au bout.
    const posts: number[] = [];
    for (let i = 0; i <= sheds; i++) posts.push(b.piece('socle', () => {
      for (let j = 0; j <= bands; j++) post(b, -W / 2 + i * pitch, -D / 2 + 0.35 + (j * (D - 0.7)) / bands, -0.4, h, 0.32, iron, wobble(rng) * 0.015);
      girder(b, [-W / 2 + i * pitch, h - 0.2, -D / 2 + 0.3], [-W / 2 + i * pitch, h - 0.2, D / 2 - 0.3], 0.42, 0.24, iron);
    }));
    for (let i = 0; i < sheds; i++) {
      cells[i] = [];
      for (let j = 0; j < bands; j++) {
        const gone = rng() < 0.1;
        cells[i][j] = b.piece('plancher', () => b.at(place(-W / 2 + i * pitch, h, -D / 2 + (j + 0.5) * dz), () => {
          const slope = Math.atan2(rise, pitch);
          const long = Math.hypot(pitch, rise);
          // Ferme : arbalétrier, entrait, montants en zigzag.
          for (const z of j === bands - 1 ? [-dz / 2, dz / 2 - 0.2] : [-dz / 2]) {
            b.beam([0, 0.1, z], [pitch, rise, z], 0.14, iron);
            b.beam([0, 0, z], [pitch, 0, z], 0.12, iron);
            for (let k = 1; k < 4; k++) {
              const [x0, x1] = [(k * pitch) / 4, ((k + 0.5) * pitch) / 4];
              b.beam([x0, 0, z], [x0, (x0 / pitch) * rise, z], 0.08, iron, 3);
              b.beam([x0, 0, z], [Math.min(pitch, x1 + pitch / 8), (Math.min(pitch, x1 + pitch / 8) / pitch) * rise, z], 0.07, iron, 3);
            }
          }
          b.at(place(0, 0.12, 0, 0, 0, slope), () => {
            for (let k = 0; k <= 4; k++) b.box(0.1, 0.12, dz, iron, [(k * long) / 4, 0.02, 0], undefined, 'zZ');
            // Tôles une à une : certaines envolées, d'autres qui pendent.
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
              const fate = rng();
              if (gone ? fate < 0.75 : fate < 0.13) continue;
              const loose = fate > 0.92;
              b.box(long / 3 + 0.08, 0.05, dz / 3 + 0.05, { ...roof, k: 0, wear: roof.wear + (fate - 0.5) * 0.25 }, [((r + 0.5) * long) / 3, 0.12 + r * 0.012 - (loose ? 0.3 : 0), -dz / 2 + ((c + 0.5) * dz) / 3], loose ? [wobble(rng) * 0.3, 0, -0.14] : undefined);
            }
          });
          // Verrière : la face raide, tout en petits bois et carreaux cassés.
          b.at(place(pitch, 0, dz / 2, Math.PI / 2), () => {
            for (let k = 0; k <= 6; k++) b.box(0.07, rise, 0.09, iron, [(k * dz) / 6, rise / 2, 0], undefined, 'yY');
            for (const y of [0.05, rise * 0.36, rise * 0.68, rise - 0.03]) b.box(dz, 0.07, 0.09, iron, [dz / 2, y, 0], undefined, 'xX');
            for (let k = 0; k < 6; k++) for (let r = 0; r < 3; r++) {
              const fate = rng();
              if (fate < 0.5) continue;
              const [x0, x1, y0, y1] = [(k * dz) / 6, ((k + 1) * dz) / 6, r * rise * 0.33, (r + 1) * rise * 0.33];
              if (fate > 0.7) b.quad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0], GLASS, true);
              else b.tri([x0, y0, 0], [x1, fate < 0.6 ? y0 : y1, 0], [fate < 0.6 ? x0 : x1, fate < 0.6 ? y1 : y0, 0], GLASS);
            }
          });
        }), posts[i]);
      }
    }
    // Longs murs de brique : pilastres, hautes fenêtres à petits carreaux, une grande porte.
    const gate = Math.floor(rng() * sheds);
    for (const face of [1, -1]) for (let i = 0; i < sheds; i++) for (const part of [0, 1]) {
      const w = pitch / 2;
      b.piece('mur', () => b.at(place(-W / 2 + (i + 0.5) * pitch, -0.3, 0, face > 0 ? 0 : Math.PI), () => b.at(place(-pitch / 2 + part * w, 0, D / 2), () => {
        const door = face > 0 && i === gate;
        const hole: [number, number, number, number][] = door ? [[part ? 0 : 0.9, 0, w - 0.9, 5]] : [[0.95, 1.5, w - 1.9, 3.5]];
        const breach = !door && rng() < 0.12;
        if (breach) hole[0] = [0.7, 0, w - 1.2, 4.4];
        b.wall(w, h + 0.6, 0.34, hole, brick, inside);
        for (const x of part ? [w - 0.28] : [0.28]) b.box(0.56, h + 0.6, 0.62, brick, [x, h / 2 + 0.3, 0.06], undefined, 'y');
        b.box(w, 0.22, 0.6, cap, [w / 2, h + 0.7, 0], undefined, part ? 'x' : 'X');
        b.box(w - 1.2, 0.26, 0.5, cap, [door ? (part ? w / 2 - 0.4 : w / 2 + 0.4) : w / 2, door ? 5.12 : 5.12, 0.02]);
        if (breach) pile(b, 1.7, 1.6, 1.2, 14, [brick, brick, cap]);
        else if (door) {
          if (part) b.at(place(w * 0.35, 2.5, 0.35, 0, 0, 0.05), () => {
            b.box(4, 5, 0.09, stuff('tole', '#6b5a44', 0.7), [0, 0, 0]);
            for (const y of [-2.1, 0, 2.1]) b.box(4, 0.16, 0.14, iron, [0, y, 0.05]);
            b.beam([-1.9, -2.2, 0.08], [1.9, 2.2, 0.08], 0.14, iron);
          });
        } else {
          const [hx, hy, hw, hh] = hole[0];
          b.at(place(hx, hy, 0), () => {
            for (let k = 0; k <= 4; k++) b.box(0.05, hh, 0.06, iron, [(k * hw) / 4, hh / 2, 0], undefined, 'yY');
            for (let r = 0; r <= 5; r++) b.box(hw, 0.05, 0.06, iron, [hw / 2, (r * hh) / 5, 0], undefined, 'xX');
            for (let k = 0; k < 4; k++) for (let r = 0; r < 5; r++) if (rng() < 0.42) b.quad([(k * hw) / 4, (r * hh) / 5, 0], [((k + 1) * hw) / 4, (r * hh) / 5, 0], [((k + 1) * hw) / 4, ((r + 1) * hh) / 5, 0], [(k * hw) / 4, ((r + 1) * hh) / 5, 0], GLASS, true);
          });
        }
      })), posts[i + part], [0, face]);
    }
    // Pignons : le profil de la dent se lit de côté.
    for (const face of [1, -1]) for (let j = 0; j < bands; j++) b.piece('mur', () => b.at(place(face * (W / 2 + 0.05), -0.3, 0, (face * Math.PI) / 2), () => b.at(place(-D / 2 + j * dz, 0, 0), () => {
      const hole: [number, number, number, number][] = j === 1 ? [[1.6, 1.8, dz - 3.2, 2.6]] : rng() < 0.4 ? [[2, 0, 2.6, 3]] : [];
      b.wall(dz, h + 0.6, 0.34, hole, brick, inside);
      b.box(dz, 0.22, 0.6, cap, [dz / 2, h + 0.7, 0]);
      b.box(0.6, h + 0.6, 0.6, brick, [0.3, h / 2 + 0.3, 0.06], undefined, 'y');
    })), posts[face > 0 ? sheds : 0], [face, 0]);
    b.piece('toit', () => b.at(place(-W / 2 + (gate + 0.5) * pitch, h + 0.95, D / 2 + 0.2), () => {
      letters(b, pick(rng, ['FONDERIE', 'FERRATUS', 'TUNSTENE'].filter((t) => [...t].every((c) => 'ACDEFINOPRSTU'.includes(c)))), 1.5, stuff('acier', '#8a3d24', 0.55), 0.22);
      for (let x = -3; x <= 3; x += 2) b.beam([x, 0.3, -0.05], [x, 0.4, -1.2], 0.08, iron, 3);
    }), cells[gate][bands - 1]);
    // Dedans : pont roulant de travers, machines mortes.
    b.piece('toit', () => {
      const x = -W / 2 + pitch * (sheds > 3 ? 2.5 : 1.5);
      for (const s of [-0.8, 0.8]) girder(b, [x + s, h - 0.9, -D / 2 + 0.7], [x + s * 1.2, h - 0.9, D / 2 - 0.7], 0.6, 0.3, stuff('acier', '#a07a2c', 0.65));
      b.box(2.2, 0.8, 1.6, stuff('acier', '#a07a2c', 0.6), [x, h - 0.4, 2]);
      b.beam([x, h - 1, 2], [x + 0.2, 2.6, 2.1], 0.06, BLACK, 4);
      b.box(0.5, 0.6, 0.3, iron, [x + 0.2, 2.3, 2.1]);
    }, posts[Math.min(sheds, 2)]);
    b.piece('sol', () => {
      for (let k = 0; k < 5; k++) b.at(place(-W / 2 + 3 + k * ((W - 6) / 4), 0, wobble(rng) * D * 0.28, rng() * 3), () => {
        b.box(1.4, 1.5, 2.8, stuff('acier', pick(rng, ['#4f5c52', '#5a5148']), 0.75), [0, 0.7, 0]);
        b.tube(0.6, 0.6, 1.6, iron, [0, 1.8, 0.4], [0, 0, 1.57], 12);
        b.box(0.5, 1.2, 0.5, iron, [0.3, 1.9, -0.9]);
      });
      b.box(W + 0.4, 5, D + 0.4, cap, [0, -2.62, 0], undefined, 'y');
    });
  });
  return { size: 2, tough: 40, family: 'moteurs', tall: h + rise, style: 'ecrase', feet: [{ x: 0, z: 0, hx: W / 2 + 0.2, hz: D / 2 + 0.2, from: 0, top: h + rise }], heap: 2.3, dunes: [], drift: 2.2 };
}

/** Un château d'eau en béton : une vasque sur une couronne de poteaux. */
function chateau(b: Mason, rng: Rng): Blueprint {
  const [legs, h, r] = [8, 14, 4.3];
  const raw = pick(rng, CONCRETE);
  const paint = stuff('enduit', pick(rng, ['#bdb29c', '#a9a48f', '#b39c7a']), 0.55);
  const levels = 4;
  const lh = h / levels;
  for (let l = 0; l < levels; l++) {
    const [r0, r1] = [r * (1.12 - l * 0.05), r * (1.12 - (l + 1) * 0.05)];
    for (let i = 0; i < legs; i++) {
      const [a, a2] = [(i / legs) * 6.2832, ((i + 1) / legs) * 6.2832];
      b.piece(l < 2 ? 'mur' : 'socle', () => {
        const foot = l ? l * lh : -4;
        const fr = l ? r0 : r * 1.17;
        b.beam([Math.sin(a) * fr, foot, Math.cos(a) * fr], [Math.sin(a) * r1, (l + 1) * lh, Math.cos(a) * r1], 0.62, raw);
        // Une ceinture à chaque niveau ; quelques-unes ont lâché.
        if (rng() < 0.88) b.beam([Math.sin(a) * r1, (l + 1) * lh, Math.cos(a) * r1], [Math.sin(a2) * r1, (l + 1) * lh, Math.cos(a2) * r1], 0.5, raw, 4, 0.36);
        else rebars(b, [Math.sin(a) * r1, (l + 1) * lh, Math.cos(a) * r1], [Math.sin(a) * r1, (l + 1) * lh - 0.3, Math.cos(a) * r1], [Math.cos(a), 0, -Math.sin(a)], 4, 1.2);
      }, -1, [Math.sin(a), Math.cos(a)]);
    }
    b.piece('socle', () => {
      b.tube(1.15, 1.15, lh, paint, [0, (l + 0.5) * lh - (l ? 0 : 0.5), 0], undefined, 14, false);
      for (const a of [0.4, 2.6]) b.box(0.4, 1, 0.1, BLACK, [Math.sin(a) * 1.15, (l + 0.6) * lh, Math.cos(a) * 1.15], [0, a, 0]);
    });
  }
  // La vasque, en quartiers ; il en manque un morceau.
  const R = 6.9;
  const parts = 8;
  const lost = Math.floor(rng() * parts);
  for (let i = 0; i < parts; i++) {
    const arc: [number, number] = [(i / parts) * 6.2832, ((i + 1) / parts) * 6.2832];
    const mid = (arc[0] + arc[1]) / 2;
    b.piece('plancher', () => {
      const bowl: [number, number][] = [[1.1, h], [r * 0.95, h + 0.4], [r + 0.4, h + 0.9], [R, h + 3.6]];
      b.lathe(bowl, paint, [0, 0, 0], 4, arc, true);
      if (i !== lost) b.lathe([[R, h + 3.6], [R + 0.12, h + 6.6]], paint, [0, 0, 0], 4, arc, true);
      else for (let k = 0; k < 4; k++) {
        const a = arc[0] + ((k + 0.5) / 4) * (arc[1] - arc[0]);
        b.tube(R, R + 0.03, 0.5 + rng() * 1.6, paint, [0, h + 4 + 0.2, 0], undefined, 1, false, [a - 0.1, a + 0.1], true);
        rebars(b, [Math.sin(a) * R, h + 4.4, Math.cos(a) * R], [Math.sin(a + 0.1) * R, h + 4.4, Math.cos(a + 0.1) * R], [0, 1, 0], 2, 1.3);
      }
      // Nervures : elles accrochent l'ombre.
      for (const a of [arc[0], mid]) b.beam([Math.sin(a) * (r + 0.4), h + 0.8, Math.cos(a) * (r + 0.4)], [Math.sin(a) * (R + 0.05), h + 3.7, Math.cos(a) * (R + 0.05)], 0.34, raw);
      if (i !== lost) {
        b.tube(R + 0.35, R + 0.35, 0.34, raw, [0, h + 6.7, 0], undefined, 4, false, arc);
        b.lathe([[R + 0.35, h + 6.88], [R * 0.6, h + 7.9], [1.2, h + 8.4]], raw, [0, 0, 0], 4, arc, true);
      }
    }, -1, [Math.sin(mid), Math.cos(mid)]);
  }
  b.piece('toit', () => {
    b.tube(1.3, 1.3, 1.4, paint, [0, h + 8.9, 0], undefined, 12);
    b.tube(1.6, 0.1, 0.5, raw, [0, h + 9.8, 0], undefined, 12);
    b.beam([0.3, h + 9.8, 0], [0.5, h + 12.4, 0.2], 0.08, STEEL, 4);
  });
  b.piece('sol', () => {
    b.tube(r * 1.45, r * 1.4, 4.4, raw, [0, -2, 0], undefined, 20);
    // Conduites et vannes au pied.
    for (const x of [-0.4, 0.5]) b.beam([x, 0.2, 1], [x * 1.4, 0.4, 5.6], 0.42, STEEL, 9);
    b.tube(0.5, 0.5, 0.16, stuff('acier', '#7a3524', 0.7), [0.7, 1.1, 5.4], undefined, 12);
    pile(b, 3.4, 3.4, 0.7, 16, [raw, paint]);
  });
  return { size: 2, tough: 26, family: 'cuivre', tall: h + 9.6, style: 'couche', feet: [{ x: 0, z: 0, hx: r * 1.1, hz: r * 1.1, from: 0, top: h + 8 }], heap: 1.6, dunes: [], drift: 1.4 };
}

/** Une vieille citerne d'acier sur quatre pieds en treillis. */
function citerne(b: Mason, rng: Rng): Blueprint {
  const [h, r, th] = [9.4, 2.9, 4.2];
  const iron = stuff('acier', pick(rng, ['#5f5348', '#6d4a34', '#55605c']), 0.7);
  const tank = stuff('acier', pick(rng, ['#8f887a', '#7f8a86', '#94724c']), 0.6);
  const band = stuff('acier', '#4a3a30', 0.8);
  const levels = 2;
  for (let l = 0; l < levels; l++) for (let i = 0; i < 4; i++) {
    const [y0, y1] = [(l * h) / levels, ((l + 1) * h) / levels];
    const spread = (y: number) => 2.9 - (y / h) * 0.9;
    const at = (k: number, y: number): [number, number, number] => {
      const a = (k / 4) * 6.2832 + 0.785;
      return [Math.sin(a) * spread(y) * 1.25, y, Math.cos(a) * spread(y) * 1.25];
    };
    const a = (i / 4) * 6.2832 + 0.785;
    b.piece('mur', () => {
      b.beam(l ? at(i, y0) : at(i, -1.5), at(i, y1), 0.24, iron);
      b.beam(at(i, y1), at(i + 1, y1), 0.16, iron);
      if (rng() < 0.85) b.beam(at(i, y0 + 0.2), at(i + 1, y1 - 0.1), 0.07, iron, 4);
      if (rng() < 0.75) b.beam(at(i + 1, y0 + 0.2), at(i, y1 - 0.1), 0.07, iron, 4);
      if (!l) b.box(1, 0.8, 1, pick(rng, CONCRETE), [at(i, 0)[0], -0.1, at(i, 0)[2]]);
    }, -1, [Math.sin(a), Math.cos(a)]);
  }
  const parts = 6;
  for (let i = 0; i < parts; i++) {
    const arc: [number, number] = [(i / parts) * 6.2832, ((i + 1) / parts) * 6.2832];
    const mid = (arc[0] + arc[1]) / 2;
    b.piece('plancher', () => {
      b.lathe([[0.3, h - 1.1], [r * 0.7, h - 0.5], [r, h + 0.3]], tank, [0, 0, 0], 3, arc, true);
      for (let k = 0; k < 3; k++) if (rng() < 0.94) b.lathe([[r, h + 0.3 + (k * th) / 3], [r, h + 0.3 + ((k + 1) * th) / 3]], { ...tank, wear: tank.wear + wobble(rng) * 0.12 }, [0, 0, 0], 3, arc, true);
      for (const y of [0.3, 0.3 + th / 3, 0.3 + (2 * th) / 3, 0.3 + th]) b.tube(r + 0.05, r + 0.05, 0.16, band, [0, h + y, 0], undefined, 3, false, arc);
      b.lathe([[r + 0.2, h + th + 0.3], [r * 0.5, h + th + 1.3], [0.1, h + th + 1.8]], stuff('tole', '#7b5a42', 0.75), [0, 0, 0], 3, arc, true);
      // Passerelle et garde-corps.
      b.lathe([[r, h + 0.24], [r + 0.75, h + 0.25]], iron, [0, 0, 0], 3, arc, true);
      b.tube(r + 0.75, r + 0.75, 0.05, iron, [0, h + 1.2, 0], undefined, 3, false, arc, true);
      for (const a of [arc[0], mid]) b.beam([Math.sin(a) * (r + 0.75), h + 0.2, Math.cos(a) * (r + 0.75)], [Math.sin(a) * (r + 0.75), h + 1.2, Math.cos(a) * (r + 0.75)], 0.05, iron, 3);
    }, -1, [Math.sin(mid), Math.cos(mid)]);
  }
  b.piece('socle', () => {
    b.tube(0.3, 0.3, h, tank, [0, h / 2 - 0.8, 0], undefined, 9, false);
    for (const s of [-1, 1]) b.beam([2.3 + s * 0.2, 0, 2.3], [2.2 + s * 0.2, h + 0.3, 2.6], 0.05, iron, 3);
    for (let y = 0.4; y < h; y += 0.55) b.beam([2.06, y, 2.4], [2.5, y, 2.4], 0.035, iron, 3);
  });
  b.piece('sol', () => {
    b.box(1.6, 0.5, 1.6, pick(rng, CONCRETE), [0, 0, 0]);
    pile(b, 2.6, 2.6, 0.4, 9, [iron, tank]);
  });
  return { size: 1, tough: 17, family: 'cuivre', tall: h + th + 1.6, style: 'couche', feet: [{ x: 0, z: 0, hx: 2.7, hz: 2.7, from: 0, top: h + th }], heap: 0.9, dunes: [], drift: 0.9 };
}

/** Une rangée de silos à grain, leur galerie perchée et leur tour. L'un est éventré. */
function silos(b: Mason, rng: Rng): Blueprint {
  const [count, r, h, levels] = [3 + Math.floor(rng() * 2.2), 3.5, 17.5, 4];
  const raw = pick(rng, CONCRETE);
  const wash = stuff('enduit', pick(rng, ['#b9ad95', '#a7a08c', '#b8a07a']), 0.6);
  const iron = stuff('acier', '#5b4a3a', 0.8);
  const pitch = r * 2 - 0.05;
  const W = count * pitch;
  const burst = Math.floor(rng() * count);
  const lh = h / levels;
  for (let s = 0; s < count; s++) {
    const x = -W / 2 + (s + 0.5) * pitch + 2;
    const under: number[] = [];
    for (let l = 0; l < levels; l++) for (let q = 0; q < 4; q++) {
      const a0 = q * (Math.PI / 2) - Math.PI / 4;
      const arc: [number, number] = [a0, a0 + Math.PI / 2];
      const open = s === burst && q === 0 && l > 0 && l < 3;
      under[q] = b.piece(l < 2 ? 'mur' : 'socle', () => {
        if (!open) {
          b.tube(r, r, lh, wash, [x, (l + 0.5) * lh, 0], undefined, 7, false, arc, s === burst);
          for (const y of [0.5, lh * 0.5, lh - 0.5]) b.tube(r + 0.05, r + 0.05, 0.1, iron, [x, l * lh + y, 0], undefined, 7, false, arc);
        } else for (const [side, from] of [[1, a0], [-1, a0 + Math.PI / 2]]) {
          // Le ciment s'est ouvert de haut en bas, les fers sont écartés.
          const w = 0.22 + rng() * 0.2;
          b.tube(r, r, lh, wash, [x, (l + 0.5) * lh, 0], undefined, 2, false, side > 0 ? [from, from + w] : [from - w, from], true);
          const a = from + side * w;
          for (let k = 0; k < 8; k++) b.bar([x + Math.sin(a) * r, (l + (k + 0.5) / 8) * lh, Math.cos(a) * r], [Math.cos(a) * side * 0.8 + Math.sin(a) * 0.6, 0, Math.cos(a) * 0.6 - Math.sin(a) * side * 0.8], 0.7 + rng() * 1.2, REBAR);
        }
        if (!l && q === 0) {
          b.box(1.5, 2.2, 0.5, BLACK, [x, 1.1, r - 0.18], undefined, 'z');
          b.box(1.9, 0.2, 0.9, raw, [x, 2.3, r]);
        }
      }, -1, [Math.sin(q * (Math.PI / 2)), Math.cos(q * (Math.PI / 2))]);
    }
    // La galerie du convoyeur, une travée par silo.
    b.piece('plancher', () => b.at(place(x, h, 0), () => {
      b.tube(r + 0.1, r + 0.1, 0.35, raw, [0, 0.1, 0], undefined, 24);
      const siding = stuff('tole', pick(rng, ['#7f857e', '#8a7358', '#8d8a80']), 0.6);
      for (const s2 of [-1, 1]) for (let k = 0; k < 3; k++) {
        if (rng() < 0.16) continue;
        const wx = -pitch / 2 + ((k + 0.5) * pitch) / 3;
        if (k === 1) {
          b.box(pitch / 3, 1.1, 0.06, siding, [wx, 0.8, s2 * 1.7]);
          b.at(place(wx - pitch / 6, 1.35, s2 * 1.7), () => pane(b, pitch / 3, 1, iron));
        } else b.box(pitch / 3 - 0.02, 2.4, 0.06, siding, [wx, 1.45, s2 * 1.7], [0, 0, wobble(rng) * 0.02]);
      }
      for (const px of [-pitch / 2, 0]) for (const s2 of [-1, 1]) b.box(0.14, 2.5, 0.14, iron, [px, 1.5, s2 * 1.66]);
      for (const s2 of [-1, 1]) if (rng() < 0.88) b.box(pitch, 0.06, 2.05, { ...siding, c: '#7a5038', k: 0 }, [0, 3.05, s2 * 0.96], [s2 * 0.36, 0, 0]);
      b.beam([-pitch / 2, 0.8, 0], [pitch / 2, 0.8, 0], 0.7, iron, 4, 0.3);
    }), under[1]);
  }
  // La tour de l'élévateur, plus haute que tout.
  const tx = -W / 2 - 0.4;
  const tall = h + 7;
  for (let l = 0; l < 6; l++) b.piece(l < 2 ? 'mur' : l === 5 ? 'plancher' : 'socle', () => b.at(place(tx, (l * tall) / 6, 0), () => {
    const lh2 = tall / 6;
    for (const [yaw, w, out] of [[0, 4.4, 2.6], [Math.PI, 4.4, 2.6], [-Math.PI / 2, 5.2, 2.2], [Math.PI / 2, 5.2, 2.2]]) b.at(place(0, 0, 0, yaw), () => b.at(place(-w / 2, 0, out - 0.12), () => {
      const hole: [number, number, number, number][] = yaw === 0 && l < 5 ? [[w / 2 - 0.6, 1.2, 1.2, 1.6]] : l === 5 && yaw !== Math.PI ? [[0.8, 1, w - 1.6, 1.7]] : !l && yaw < 0 ? [[1.6, 0, 1.6, 2.4]] : [];
      b.wall(w, lh2, 0.24, hole, l === 5 ? wash : raw);
      for (const [hx, hy, hw, hh] of hole) b.at(place(hx, hy, 0), () => pane(b, hw, hh, iron));
    }));
    b.box(4.2, 0.2, 5, raw, [0, lh2 - 0.1, 0]);
    if (l === 5) {
      b.box(4.9, 0.3, 5.7, raw, [0, lh2 + 0.1, 0]);
      b.box(2, 1.6, 2, iron, [0.4, lh2 + 0.9, 0]);
    }
  }), -1, [-1, 0]);
  b.piece('toit', () => b.at(place(tx - 2.3, h + 3.4, 0, -Math.PI / 2), () => letters(b, 'COOP', 1.5, stuff('acier', '#6d2f20', 0.5))));
  // Le grain a coulé, le sable a pris sa place.
  b.piece('sol', () => {
    const x = -W / 2 + (burst + 0.5) * pitch + 2;
    b.tube(4.6, 0.3, 3.4, stuff('gravats', '#b99a62', 0.3), [x, 1.2, r + 1], undefined, 18, false);
    pile(b, 5, 4, 1, 12, [raw, wash]);
    b.box(W + 4.6, 4.6, r * 2 + 0.8, raw, [0.2, -2.2, 0]);
  });
  // La descente de grain, en trois tronçons.
  for (let i = 0; i < 3; i++) b.piece('toit', () => b.tube(0.3, 0.3, (h + 2) / 3, iron, [-W / 2 + 2.1, ((i + 0.5) * (h + 2)) / 3 - 1, r * 0.9], undefined, 8, false));
  const hx = (W + 4.6) / 2;
  return { size: 2, tough: 36, family: 'chimie', tall, style: 'ecrase', feet: [{ x: 0, z: 0, hx, hz: r + 0.1, from: 0, top: h + 3 }], heap: 2.6, dunes: [], drift: 2 };
}

/** Une station-service : un auvent affaissé, quatre pompes, une boutique pillée. */
function station(b: Mason, rng: Rng): Blueprint {
  const [w, d, h] = [13, 8, 5];
  const livery = pick(rng, ['#a8432c', '#3f6f78', '#b78a2e']);
  const band = stuff('tole', livery, 0.52, 1);
  const white = stuff('enduit', '#b8b0a0', 0.5);
  const iron = stuff('acier', '#6a6054', 0.65);
  const raw = pick(rng, CONCRETE);
  const sag = 0.045 + rng() * 0.05;
  const legs: number[] = [];
  b.at(place(2.5, 0, 3.4), () => {
    for (const [i, x] of [-3.6, 3.6].entries()) legs.push(b.piece('mur', () => {
      if (i) b.tube(0.34, 0.3, h + 2, white, [x, h / 2 - 0.8, 0], undefined, 12);
      else {
        // Celui-ci a plié.
        b.beam([x, -2, 0], [x - 0.3, h * 0.45, 0.1], 0.62, white, 10);
        b.beam([x - 0.3, h * 0.43, 0.1], [x + 0.1, h - 0.3, 0], 0.6, white, 10);
      }
      b.tube(0.62, 0.62, 0.5, raw, [x, 0.1, 0], undefined, 12);
    }, -1, [i ? 1 : -1, 0]));
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.piece('plancher', () => b.at(place(0, h + (i === 3 && s > 0 ? -0.05 : 0), 0, 0, i === 3 && s > 0 ? 0.3 : 0, sag), () => {
      const [cw, x] = [w / 4, -w / 2 + ((i + 0.5) * w) / 4];
      b.box(cw - 0.02, 0.1, d / 2, ZINC, [x, 0.62, (s * d) / 4], undefined, 'xX');
      // Faux plafond : la moitié des lames manque.
      for (let k = 0; k < 4; k++) if (rng() < 0.55) b.box(cw / 4 - 0.03, 0.04, d / 2 - 0.1, white, [x - cw / 2 + ((k + 0.5) * cw) / 4, 0.02, (s * d) / 4]);
      if (rng() < 0.7) b.box(0.4, 0.12, 1.3, stuff('verre', '#b0a890', 0.4), [x, -0.03, (s * d) / 4]);
      for (const z of [0.05, d / 2 - 0.1]) b.box(cw, 0.4, 0.1, iron, [x, 0.36, s * z], undefined, 'xX');
      b.box(0.1, 0.36, d / 2, iron, [x - cw / 2 + 0.06, 0.36, (s * d) / 4], undefined, 'zZ');
      if (rng() < 0.92) b.box(cw - 0.02, 0.85, 0.08, band, [x, 0.36, s * (d / 2 + 0.02)], [0, 0, rng() < 0.2 ? wobble(rng) * 0.1 : 0]);
      if (i === 0 || i === 3) b.box(0.08, 0.85, d / 2, band, [(i ? 1 : -1) * (w / 2 + 0.02), 0.36, (s * d) / 4]);
    }), legs[i < 2 ? 0 : 1], [0, s]);
    b.piece('sol', () => {
      for (const x of [-3.6, 3.6]) b.box(4.6, 0.3, 1.3, raw, [x, -0.02, 0]);
      for (const [x, fell] of [[-5.1, 0], [-2.2, 0.5], [2.2, 0], [5.1, 0]]) b.at(place(x, 0.12, 0, wobble(rng) * 0.1, 0, fell * 1.2 + wobble(rng) * 0.05), () => {
        // Une pompe d'autrefois : épaules rondes, cadran, globe cassé.
        const shoulder = [0, 0.9, 1.35, 1.58, 1.68].map((y, r) => Array.from({ length: 13 }, (_, k): [number, number, number] => {
          const a = (k / 12) * 6.2832;
          const w = [0.41, 0.39, 0.38, 0.3, 0.02][r];
          const soft = (v: number) => Math.sign(v) * Math.abs(v) ** 0.45;
          return [soft(Math.sin(a)) * w, y, soft(Math.cos(a)) * w * 0.66];
        }));
        b.skin(shoulder, stuff('acier', livery, 0.72));
        b.box(0.62, 0.46, 0.03, stuff('acier', '#a59c8a', 0.7), [0, 1.2, 0.255]);
        b.box(0.44, 0.26, 0.04, BLACK, [0, 1.24, 0.262]);
        b.box(0.5, 0.6, 0.02, stuff('acier', '#6b6154', 0.85), [0.02, 0.5, 0.262], [0, 0, wobble(rng) * 0.08]);
        b.tube(0.08, 0.08, 0.1, iron, [0, 1.72, 0], undefined, 10);
        if (rng() < 0.6) b.tube(0.17, 0.12, 0.26, stuff('verre', '#b0a890', 0.4), [0, 1.9, 0], undefined, 12, false, [0.4, 4.6], true);
        const hose: [number, number, number][] = [[0.4, 1.3, 0.05], [0.58, 0.9, 0.1], [0.66, 0.35, 0.2], [0.6, 0.06, 0.34], [0.72, 0.03, 0.7 + rng() * 0.5]];
        for (let k = 1; k < hose.length; k++) b.beam(hose[k - 1], hose[k], 0.045, BLACK, 5);
        b.box(0.05, 0.05, 0.28, iron, [0.72, 0.05, 0.95], [0, rng(), 0]);
      });
      // Bornes au bout des îlots : l'une a été couchée.
      for (const x of [-6.1, -1.2, 1.2, 6.1]) b.tube(0.09, 0.09, 1.1, iron, [x, 0.45, 0], rng() < 0.3 ? [wobble(rng), 0, 0.9] : [wobble(rng) * 0.08, 0, wobble(rng) * 0.08], 9);
      wreck(b, [-3.4, 0.1, 2.2], 1.4, 0.04);
    });
  });
  // La boutique, vitrine éclatée.
  const [sw, sd, sh] = [10, 5.6, 3.5];
  b.at(place(1.4, 0, -4.4), () => {
    const roofs: number[] = [];
    for (let i = 0; i < 3; i++) roofs.push(b.piece('plancher', () => {
      const [cw, x] = [sw / 3, -sw / 2 + ((i + 0.5) * sw) / 3];
      b.box(cw, 0.2, sd, TAR, [x, sh, 0], undefined, 'xX');
      b.box(cw, 0.7, 0.14, band, [x, sh + 0.05, sd / 2 + 0.08], undefined, 'xX');
      b.box(cw, 0.5, 0.14, white, [x, sh + 0.05, -sd / 2 - 0.03], undefined, 'xX');
      if (i === 1) b.box(1.4, 0.7, 1, iron, [x, sh + 0.45, -0.6]);
      // Des rayons vides, renversés.
      b.box(1.8, 1.4, 0.5, iron, [x, 0.7, -0.8], [i === 1 ? 1.1 : 0, wobble(rng) * 0.2, 0]);
    }, -1, [0, 1]));
    for (let i = 0; i < 3; i++) b.piece('mur', () => b.at(place(-sw / 2 + (i * sw) / 3, 0, sd / 2), () => {
      const cw = sw / 3;
      b.wall(cw, sh, 0.18, i === 1 ? [[0.3, 0, cw - 0.6, 2.7]] : [[0.25, 0.5, cw - 0.5, 2.2]], white);
      b.at(place(i === 1 ? 0.3 : 0.25, i === 1 ? 0 : 0.5, 0), () => pane(b, cw - (i === 1 ? 0.6 : 0.5), i === 1 ? 2.7 : 2.2, iron, 0.4 + rng() * 0.3));
    }), roofs[i], [0, 1]);
    for (const s of [-1, 1]) b.piece('mur', () => b.at(place((s * sw) / 2, 0, (s * sd) / 2, (s * Math.PI) / 2), () => {
      // D'un côté l'atelier et son rideau de fer forcé, de l'autre un mur aveugle dont l'enduit a lâché sur la brique.
      const gate = s < 0;
      b.wall(sd, sh, 0.2, gate ? [[1.5, 0, 2.6, 2.7]] : [[3.7, 1.7, 0.9, 0.6]], white);
      if (gate) {
        b.at(place(2.8, 2.7, 0.02, 0, -0.05, 0.03), () => b.box(2.56, 1.15, 0.05, stuff('tole', '#7b7466', 0.8, 1), [0, -0.55, 0]));
        b.box(2.9, 0.34, 0.3, iron, [2.8, 2.86, 0.16]);
        for (const x of [1.46, 4.14]) b.box(0.09, 2.7, 0.12, iron, [x, 1.35, 0.1]);
        b.at(place(4.5, 0.2, 0.32, 0, -0.16, 0.05), () => b.box(1.5, 1.9, 0.05, stuff('tole', livery, 0.85, 1), [0, 0.95, 0]));
      } else {
        b.box(1.9, 1.35, 0.03, stuff('brique', BRICKS[1], 0.6, 0.2), [1.5, 0.75, 0.095], undefined, 'z');
        b.at(place(3.7, 1.7, 0), () => pane(b, 0.9, 0.6, iron));
        b.box(2.6, 0.95, 0.04, stuff('acier', livery, 0.88), [1.9, 2.45, 0.13], [0, 0, 0.05]);
      }
      b.tube(0.055, 0.055, sh, ZINC, [0.25, sh / 2, 0.17], [0, 0, 0.02], 8, false);
      b.box(0.36, 0.05, 0.4, iron, [sd - 0.7, 3, 0.3], [0.3, 0, 0]);
    }), roofs[s > 0 ? 2 : 0], [s, 0]);
    for (const s of [-1, 1]) b.piece('mur', () => b.at(place(s < 0 ? -sw / 2 : 0, 0, -sd / 2), () => b.wall(sw / 2, sh, 0.2, s > 0 ? [[2, 0, 1, 2.1]] : [[2, 1.6, 1.4, 0.8]], white)), roofs[s > 0 ? 2 : 0], [0, -1]);
    b.piece('toit', () => b.at(place(0, sh + 0.45, sd / 2 + 0.2), () => letters(b, 'ESSENCE', 1.05, stuff('acier', '#c0b49c', 0.45), 0.12)), roofs[1]);
    b.piece('sol', () => b.box(sw + 0.2, 3, sd + 0.2, raw, [0, -1.48, 0], undefined, 'y'));
  });
  // Le totem des prix, qu'on voit de loin.
  b.piece('mur', () => b.at(place(-7.6, 0, 5.4, 0.35, 0, 0.07), () => {
    for (const s of [-1, 1]) b.box(0.22, 9, 0.22, iron, [s * 0.95, 3, 0]);
    b.box(2.5, 1.7, 0.4, band, [0, 6.7, 0]);
    b.box(2.3, 2.3, 0.3, white, [0, 4.5, 0]);
    for (let k = 0; k < 3; k++) b.box(1.7, 0.42, 0.34, BLACK, [0.15, 3.8 + k * 0.7, 0]);
    b.at(place(-0.1, 6.15, 0.26), () => letters(b, 'P7', 1.1, white, 0.08));
  }), -1, [-1, 0]);
  b.piece('sol', () => {
    for (let k = 0; k < 6; k++) b.tube(0.42, 0.42, 0.26, BLACK, [7.6 + (k % 2) * 0.95, 0.15 + Math.floor(k / 2) * 0.27, -2.2], [wobble(rng) * 0.1, 0, wobble(rng) * 0.1], 12);
    for (let k = 0; k < 3; k++) b.tube(0.3, 0.3, 0.9, stuff('acier', livery, 0.75), [-4.9 - k * 0.7, 0.3 + (k === 2 ? 0 : 0.15), -3 + wobble(rng)], k === 2 ? [1.57, 0.4, 0] : undefined, 12);
  });
  return {
    size: 1, tough: 19, family: 'chimie', tall: 6, style: 'ecrase', heap: 1.2, dunes: [], drift: 1.1,
    feet: [{ x: 1.4, z: -4.4, hx: sw / 2 + 0.1, hz: sd / 2 + 0.1, from: 0, top: sh + 0.4 }, { x: 2.5, z: 3.4, hx: 4.3, hz: 0.6, from: 0, top: h + 0.8 }, { x: 2.5, z: 3.4, hx: w / 2, hz: d / 2, from: 4.6, top: h + 0.8 }, { x: -7.6, z: 5.4, hx: 1.1, hz: 0.4, from: 0, top: 7.4 }],
  };
}

/** Un pont d'autoroute qui sort d'une dune et s'arrête net. */
function pont(b: Mason, rng: Rng): Blueprint {
  const [spans, long, w, y] = [3, 17, 10.4, 7.4];
  const raw = pick(rng, CONCRETE);
  const rail = stuff('acier', '#8f8d86', 0.5);
  const W = spans * long;
  const parts = 3;
  const line = stuff('enduit', '#b9b2a2', 0.7);
  const deck = (len: number, broken: number) => {
    // Quatre poutres en béton sous une dalle, le bitume dessus.
    for (const z of [-3.9, -1.3, 1.3, 3.9]) {
      b.box(len, 0.95, 0.34, raw, [0, -0.72, z], undefined, 'Y');
      b.box(len, 0.2, 0.62, raw, [0, -1.2, z]);
    }
    if (broken) {
      const s = broken;
      const cut: [number, number][] = Array.from({ length: 8 }, (_, k) => [s * (len / 2 - rng() * 1.9), w / 2 - (k / 7) * w]);
      b.slab([[(-s * len) / 2, w / 2], ...cut, [(-s * len) / 2, -w / 2]], 0.28, TAR, 0, raw);
      for (const [cx, cz] of cut) rebars(b, [cx, -0.14, cz - 0.5], [cx, -0.14, cz + 0.5], [s, -0.2, 0], 3, 1.6);
      for (const z of [-3.9, -1.3, 1.3, 3.9]) rebars(b, [(s * len) / 2, -0.5, z - 0.12], [(s * len) / 2, -1.2, z + 0.12], [s, -0.1, 0], 5, 1.2);
    } else b.box(len, 0.28, w, raw, [0, -0.14, 0]);
    if (!broken) b.box(len, 0.05, w - 1.2, TAR, [0, 0.02, 0], undefined, 'y');
    for (const z of [-0.08, 3.7, -3.7]) for (let x = -len / 2 + 0.6; x < len / 2 - 1; x += z === -0.08 ? 2.8 : 99) if (rng() < 0.85) b.box(z === -0.08 ? 1.5 : len - 0.9, 0.012, 0.14, line, [z === -0.08 ? x + 0.7 : 0, 0.05, z], undefined, 'y');
    for (const s of [-1, 1]) {
      b.box(len, 0.34, 0.5, raw, [0, 0.12, s * (w / 2 - 0.25)]);
      // Glissière : poteaux et lisse, tordue par endroits.
      const bent = rng() < 0.25 ? wobble(rng) * 0.09 : 0;
      b.box(len, 0.3, 0.07, rail, [0, 0.82, s * (w / 2 - 0.16)], [0, bent, 0]);
      for (let x = -len / 2 + 0.7; x < len / 2; x += 1.9) b.box(0.1, 0.8, 0.12, rail, [x, 0.55, s * (w / 2 - 0.22 + bent * x * -s)], [0, 0, wobble(rng) * 0.06], 'y');
    }
  };
  // Les piles : deux fûts et un chevêtre. La première travée sort de la culée, dans la dune.
  const heads: number[] = [];
  for (let i = 1; i <= spans; i++) {
    const x = -W / 2 + i * long;
    for (const z of [-2.6, 2.6]) for (let l = 0; l < 2; l++) b.piece('mur', () => b.tube(0.72, 0.72, l ? 3 : 7, raw, [x, l ? 4.1 : -0.9, z], undefined, 14, false), -1, [0, Math.sign(z)]);
    heads.push(b.piece('socle', () => {
      b.box(1.7, 0.95, w - 1.4, raw, [x, 5.62, 0], [0, 0, i === spans ? 0.03 : 0]);
      for (const z of [-3.9, -1.3, 1.3, 3.9]) b.box(0.5, 0.12, 0.5, BLACK, [x, 6.12, z]);
      b.box(0.24, 1.4, 1.2, raw, [x, 6.5, w / 2 - 1.2]);
    }));
  }
  for (let i = 0; i < spans - 1; i++) for (let k = 0; k < parts; k++) {
    const len = long / parts;
    b.piece('plancher', () => b.at(place(-W / 2 + i * long + (k + 0.5) * len, y, 0, 0, 0, wobble(rng) * 0.004), () => {
      deck(len, 0);
      if (i === 1 && k === 1) wreck(b, [0.6, 0.05, -2], 1.3, 0.02);
      if (i === 0 && k === 2) {
        // Un panneau d'autoroute, encore debout.
        for (const s of [-1, 1]) b.beam([0, 0, s * (w / 2 - 0.3)], [0.15, 6.4, s * (w / 2 - 0.35)], 0.26, rail);
        for (const yy of [5.6, 6.3]) b.beam([0.12, yy, -w / 2 + 0.3], [0.12, yy, w / 2 - 0.3], 0.16, rail);
        for (let zz = -4.4; zz < 4.4; zz += 1.5) b.beam([0.12, 5.6, zz], [0.12, 6.3, zz + 0.75], 0.08, rail, 3);
        b.at(place(0.34, 4.7, 1.9, Math.PI / 2, 0, 0.03), () => {
          b.box(4.4, 2.2, 0.1, stuff('acier', '#3c5a63', 0.5), [0, 0.5, 0]);
          b.at(place(0.2, 0, 0.09), () => letters(b, 'SORTIE', 0.85, stuff('enduit', '#b9b2a2', 0.5), 0.04));
        });
      }
      if ((i + k) % 3 === 0) {
        const s = k % 2 ? 1 : -1;
        b.beam([0, 0, s * (w / 2 - 0.1)], [0.3, 7, s * (w / 2 - 0.4)], 0.16, rail, 6);
        b.beam([0.3, 7, s * (w / 2 - 0.4)], [0.2, 6.7, s * (w / 2 - 2.6)], 0.12, rail, 5);
      }
    }), -1, [0, k % 2 ? 1 : -1]);
  }
  // La dernière travée est tombée : un bout sur sa pile, l'autre dans le sable.
  b.piece('mur', () => b.at(place(-W / 2 + (spans - 1) * long + 1, y - 0.35, 0, 0, 0, -0.4), () => b.at(place(long * 0.44, 0, 0, 0, 0.03), () => deck(long * 0.86, 1))), heads[spans - 2], [1, 0]);
  // Le bout qui restait au-dessus de la dernière pile.
  b.piece('plancher', () => b.at(place(W / 2 + 0.6, y - 0.05, 0, 0, 0, -0.05), () => deck(4.4, -1)), heads[spans - 1], [1, 0]);
  b.piece('sol', () => {
    b.box(5, 13, w + 1.2, raw, [-W / 2 - 1.6, 0.2, 0]);
    for (const s of [-1, 1]) b.box(9, 12.4, 0.5, raw, [-W / 2 - 5, 0, s * (w / 2 + 0.4)], [0, s * 0.22, 0]);
    b.box(6, 0.1, w - 1, TAR, [-W / 2 - 3, y - 0.05, 0]);
    b.at(place(W / 2 - 1, 0, 0), () => pile(b, 5, w * 0.5, 1.4, 26, [raw, TAR, raw]));
  });
  const feet: Foot[] = [];
  for (let i = 1; i <= spans; i++) feet.push({ x: -W / 2 + i * long, z: 0, hx: 0.9, hz: 3.4, from: 0, top: y });
  feet.push({ x: -W / 2 - 3.5, z: 0, hx: 5.5, hz: w / 2 + 0.8, from: 0, top: y }, { x: -W / 2 + (spans - 1) * long * 0.5, z: 0, hx: ((spans - 1) * long) / 2, hz: w / 2, from: 6, top: y + 1 }, { x: W / 2 - long * 0.42, z: 0, hx: long * 0.28, hz: w / 2, from: 0, top: 3 });
  return { size: 3, tough: 56, family: 'acier', tall: y + 1, style: 'travees', heap: 1.9, drift: 0.9, dunes: [[-W / 2 - 8, 0, 15, 14, 7.2], [W / 2 + 1, 2, 9, 9, 1.6]], feet };
}

/** Un parking à étages : des plateaux nus, des voitures mortes, un angle qui s'est assis. */
function parking(b: Mason, rng: Rng): Blueprint {
  const [bays, bay, D, fh, floors] = [5, 5.8, 16, 2.85, 4 + Math.floor(rng() * 2)];
  const W = bays * bay;
  const raw = pick(rng, CONCRETE);
  const band = rng() < 0.6 ? stuff('enduit', pick(rng, PAINTS), 0.55) : raw;
  const sink = rng() < 0.5 ? 1 : -1;
  const decks: number[][] = [];
  const near = (i: number) => (sink > 0 ? bays - 1 - i : i);
  // Affaissement de l'angle : les plateaux du bout penchent et se touchent.
  const drop = (i: number, f: number) => (near(i) === 0 ? 0.24 : near(i) === 1 ? 0.05 : 0) * (f / floors);
  for (let i = 0; i < bays; i++) for (const s of [-1, 1]) {
    const col = i * 2 + (s > 0 ? 1 : 0);
    decks[col] = [];
    const bad = near(i) === 0 && s > 0;
    for (let f = 0; f < floors - (bad ? 1 : 0); f++) decks[col][f] = b.piece('plancher', () => {
      const lean = drop(i, f + 1);
      const low = bad ? (f + 1) * 0.5 : 0;
      b.at(place(-W / 2 + (i + 0.5) * bay, (f + 1) * fh - low, (s * D) / 4, 0, bad ? lean * 0.9 : 0, -sink * lean), () => {
        const top = f === floors - 1 ? TAR : stuff('beton', '#8d8474', 0.6);
        b.box(bay, 0.3, D / 2, top, [0, -0.15, 0], undefined, near(i) > 1 ? 'xX' : '');
        // Retombées de poutres dessous.
        b.box(0.34, 0.42, D / 2, raw, [-bay / 2 + 0.17, -0.5, 0], undefined, 'Y');
        b.box(bay, 0.34, 0.34, raw, [0, -0.46, s * (D / 4 - 0.5)], undefined, 'Y');
        for (const z of [s * (D / 4 - 0.5), -s * (D / 4 - 0.4)]) b.box(0.48, fh - 0.3, 0.48, raw, [-bay / 2 + 0.24, -fh / 2 - 0.15, z], undefined, 'yY');
        if (i === bays - 1) for (const z of [s * (D / 4 - 0.5)]) b.box(0.48, fh - 0.3, 0.48, raw, [bay / 2 - 0.24, -fh / 2 - 0.15, z], undefined, 'yY');
        if (bad) rebars(b, [sink * bay * 0.5, -0.15, -D / 4], [sink * bay * 0.5, -0.15, D / 4], [sink, 0, 0.1], 14, 1.3);
        // Places marquées et voitures.
        for (const x of [-bay / 2 + 0.1, 0.1]) b.box(0.1, 0.012, 4.2, stuff('enduit', '#b9b2a2', 0.75), [x, 0.008, s * 1.4], undefined, 'y');
        if (rng() < 0.34) wreck(b, [wobble(rng) * 0.6 + (rng() < 0.5 ? -1.3 : 1.4), 0, s * 1.5], rng() < 0.5 ? 0 : Math.PI, 0);
      });
    }, -1, [0, s]);
  }
  // Garde-corps pleins : la bande horizontale qui fait reconnaître un parking.
  for (const s of [-1, 1]) for (let i = 0; i < bays; i++) for (let f = 0; f <= floors; f++) {
    const col = i * 2 + (s > 0 ? 1 : 0);
    if (f && decks[col][f - 1] === undefined) continue;
    const bad = near(i) === 0 && s > 0;
    if (rng() < (bad ? 0.5 : 0.05)) continue;
    const gate = f === 0 && i === 2 && s > 0;
    b.piece('mur', () => {
      const lean = f ? drop(i, f) : 0;
      b.at(place(-W / 2 + (i + 0.5) * bay, f * fh - (bad ? f * 0.5 : 0), (s * D) / 4, 0, bad ? lean * 0.9 : 0, -sink * lean), () => b.at(place(0, 0, s * (D / 4), s > 0 ? 0 : Math.PI), () => {
        if (gate) {
          b.beam([-bay / 2 + 0.3, 1, 0.3], [bay / 2 - 1, 2.2, 0.4], 0.12, stuff('acier', '#a8432c', 0.5));
          b.box(0.5, 1.2, 0.5, stuff('acier', '#a8432c', 0.6), [-bay / 2 + 0.3, 0.6, 0.3]);
          return;
        }
        b.box(bay - 0.05, 1.05, 0.16, band, [0, 0.36, 0.06]);
        b.box(bay - 0.05, 0.08, 0.26, raw, [0, 0.92, 0.05]);
        if (rng() < 0.12) b.quad([-1.6, -0.3, 0.17], [1.2, -0.4, 0.17], [1.3, 0.9, 0.16], [-1.6, 0.9, 0.16], stuff('tissu', '#7c5a44', 0.7), true);
      }));
    }, f ? decks[col][f - 1] : -1, [0, s]);
  }
  // Pignons : une rampe en zigzag d'un côté.
  const side = -sink;
  for (let f = 0; f < floors; f++) b.piece(f < 2 ? 'mur' : 'plancher', () => b.at(place(side * (W / 2 + 2.6), f * fh, 0), () => {
    const up = f % 2 ? 1 : -1;
    const run = D * 0.72;
    const tilt = Math.atan2(fh, run) * up;
    b.box(4.8, 0.26, Math.hypot(run, fh), stuff('beton', '#8d8474', 0.6), [0, fh / 2, 0], [-tilt, 0, 0]);
    b.box(0.18, 1.1, Math.hypot(run, fh), band, [side * 2.4, fh / 2 + 0.5, 0], [-tilt, 0, 0]);
    for (const z of [-1, 1]) {
      b.box(4.8, 0.26, D * 0.16, raw, [0, z === up ? fh - 0.1 : -0.1, z * D * 0.42]);
      b.box(4.9, 1.05, 0.16, band, [0, (z === up ? fh : 0) + 0.4, z * D * 0.5]);
      b.box(0.45, fh, 0.45, raw, [side * 2.1, fh / 2, z * D * 0.45], undefined, 'yY');
    }
  }), -1, [side, 0]);
  // La cage d'escalier et son grand P.
  for (let l = 0; l <= floors; l++) b.piece(l < 2 ? 'mur' : 'socle', () => b.at(place(-W / 2 * -side - side * 0.4, l * fh, D / 2 + 1.7), () => {
    for (const [yaw, ww, out] of [[0, 4.4, 1.6], [Math.PI / 2, 3.2, 2.2], [-Math.PI / 2, 3.2, 2.2], [Math.PI, 4.4, 1.6]]) b.at(place(0, 0, 0, yaw), () => b.at(place(-ww / 2, 0, out - 0.1), () => b.wall(ww, fh, 0.2, yaw === 0 && l % 2 === 0 ? [[l ? 0.5 : 1.5, l ? 0.8 : 0, 1.3, l ? 1.3 : 2.2]] : [], band === raw ? raw : band)));
    if (l === floors) {
      b.box(4.8, 0.24, 3.6, raw, [0, fh, 0]);
      b.at(place(-0.1, fh * 0.1 - 1.4, 1.66), () => letters(b, 'P', 2.6, stuff('acier', '#3c5a63', 0.45), 0.14));
    }
  }), -1, [0, 1]);
  b.piece('sol', () => {
    b.box(W + 0.4, 5, D + 0.4, raw, [0, -2.55, 0]);
    b.at(place(sink * (W / 2 + 0.5), 0, D * 0.3), () => pile(b, 4, 5, 1.8, 30, [raw, band, raw]));
  });
  const tall = floors * fh + 1;
  return { size: 3, tough: 50, family: 'moteurs', tall, style: 'ecrase', heap: 2.8, dunes: [], drift: 2, feet: [{ x: side * 2.5, z: 0, hx: W / 2 + 2.6, hz: D / 2 + 0.1, from: 0, top: tall }, { x: -W / 2 * -side - side * 0.4, z: D / 2 + 1.7, hx: 2.2, hz: 1.7, from: 0, top: tall + 2 }] };
}

/** Une cheminée de brique et ce qui reste de sa chaufferie. */
function cheminee(b: Mason, rng: Rng): Blueprint {
  const h = 24 + rng() * 5;
  const brick = stuff('brique', pick(rng, BRICKS), 0.5, 0.75);
  const dark = stuff('brique', '#5e3527', 0.5, 0.8);
  const iron = stuff('acier', '#4a3a2e', 0.85);
  const raw = pick(rng, CONCRETE);
  const levels = 9;
  const base = 3.4;
  const radius = (t: number) => 2.05 - 0.75 * t;
  const lh = (h - base) / levels;
  const turn = rng() * 0.45;
  const rungs: number[] = [];
  b.at(place(0, 0, 0, turn), () => {
    // Le socle carré, avec son arche.
    for (const [q, yaw] of [0, Math.PI / 2, Math.PI, -Math.PI / 2].entries()) b.piece('mur', () => b.at(place(0, 0, 0, yaw), () => b.at(place(-2.6, -1.4, 2.4), () => {
      b.wall(5.2, base + 1.4, 0.5, q === 0 ? [[1.7, 1.4, 1.8, 2]] : [], dark);
      b.box(5.5, 0.3, 0.8, raw, [2.6, base + 1.4, 0]);
    })), -1, [Math.sin(yaw), Math.cos(yaw)]);
    for (let l = 0; l < levels; l++) for (let q = 0; q < 3; q++) {
      const arc: [number, number] = [q * 2.0944 + l * 0.7, (q + 1) * 2.0944 + l * 0.7];
      const mid = (arc[0] + arc[1]) / 2;
      const [r0, r1] = [radius(l / levels), radius((l + 1) / levels)];
      const last = l === levels - 1;
      if (last && q === 0) continue;
      const ring = b.piece(l < 2 ? 'mur' : last ? 'toit' : 'socle', () => {
        // Le haut est entamé : chaque tranche s'arrête où elle veut.
        const cut = last ? 0.45 + rng() * 0.5 : 1;
        const strips = last ? 5 : 1;
        for (let k = 0; k < strips; k++) {
          const high = lh * (last ? cut * (0.6 + rng() * 0.5) : 1);
          const a: [number, number] = [arc[0] + ((arc[1] - arc[0]) * k) / strips, arc[0] + ((arc[1] - arc[0]) * (k + 1)) / strips];
          b.tube(r0, last ? r0 - 0.02 : r1, high, l % 4 === 3 ? dark : brick, [0, base + l * lh + high / 2, 0], undefined, last ? 2 : 8, false, a, true);
          if (last) b.tube(r0 + 0.26, r0 + 0.3, 0.5, dark, [0, base + l * lh + 0.5, 0], undefined, 2, true, a);
        }
        for (const y of [0.3, lh * 0.62]) b.tube(r0 - (y / lh) * (r0 - r1) + 0.04, r0 - (y / lh) * (r0 - r1) + 0.03, 0.1, iron, [0, base + l * lh + y, 0], undefined, 8, false, arc);
      }, -1, [Math.sin(mid), Math.cos(mid)]);
      if (Math.cos(mid) > 0.5) rungs[l] = ring;
    }
    // L'échelle, accrochée tranche par tranche.
    for (let l = 0; l < levels - 1; l++) b.piece('toit', () => {
      for (let n = Math.ceil((l * lh) / 0.62); base + n * 0.62 < Math.min(h - 2.5, base + (l + 1) * lh); n++) {
        const y = base + n * 0.62;
        const r = radius((y - base) / (h - base)) + 0.24;
        b.beam([-0.24, y, r], [0.24, y, r], 0.035, iron, 3);
        if (Math.round(y / 0.62) % 5 === 0) for (const s of [-1, 1]) b.beam([s * 0.24, y - 0.3, r + 0.02], [s * 0.24, y + 2.9, r - 0.09], 0.05, iron, 3);
      }
    }, rungs[l] ?? -1, [0, 1]);
    // La chaufferie : trois murs, des chevrons, une chaudière.
    b.at(place(6.6, 0, -0.4), () => {
      const [w, d, wh] = [7.6, 6.6, 4.2];
      const walls: number[] = [];
      for (const s of [1, -1]) for (const part of [0, 1]) walls.push(b.piece('mur', () => b.at(place(0, -0.4, 0, s > 0 ? 0 : Math.PI), () => b.at(place(-w / 2 + (part * w) / 2, 0, d / 2), () => {
        const top = wh + 0.4 - (part ? rng() * 1.8 : 0);
        b.wall(w / 2, top, 0.36, [[1.1, 1.6, 1.5, 1.9]], brick);
        b.at(place(1.1, 1.6, 0), () => pane(b, 1.5, 1.9, iron));
        b.box(1.9, 0.25, 0.44, raw, [1.85, 3.62, 0]);
      })), -1, [0, s]));
      b.piece('mur', () => b.at(place(w / 2, -0.4, d / 2, Math.PI / 2), () => {
        b.wall(d, wh + 0.4, 0.36, [[2, 0, 2.6, 3.2]], brick);
      }), -1, [1, 0]);
      for (let i = 0; i < 4; i++) b.piece('plancher', () => {
        const x = -w / 2 + 0.6 + (i * (w - 1.2)) / 3;
        for (const s of [-1, 1]) if (rng() < 0.85) b.beam([x, wh, s * (d / 2)], [x + wobble(rng) * 0.2, wh + 1.9, 0], 0.18, WOOD);
        b.beam([x, wh, -d / 2], [x, wh, d / 2], 0.2, WOOD);
        for (const s of [-1, 1]) if (i < 3 && rng() < 0.45) b.box((w - 1.2) / 3, 0.06, 2.2, stuff('tole', '#7a5038', 0.75), [x + (w - 1.2) / 6, wh + 0.9 + rng() * 0.2, s * 1.9], [s * 0.52, 0, 0]);
      }, walls[i < 2 ? 0 : 1], [0, i % 2 ? 1 : -1]);
      b.piece('sol', () => {
        b.tube(1.3, 1.3, 4.2, stuff('acier', '#5a3a2a', 0.8), [-0.6, 1.4, 0], [0, 0, 1.57], 18);
        for (const x of [-2, -0.6, 0.9]) b.tube(1.36, 1.36, 0.14, iron, [x, 1.4, 0], [0, 0, 1.57], 18);
        b.beam([-2.7, 1.8, 0], [-4.6, 1.6, 0.2], 0.9, iron, 10);
        pile(b, 3.4, 3, 0.8, 20, [brick, brick, dark, WOOD]);
      });
    });
    b.piece('sol', () => pile(b, 3.8, 3.8, 0.7, 16, [brick, dark, brick]));
  });
  return { size: 1, tough: 22, family: 'chimie', tall: h, style: 'couche', heap: 1.3, dunes: [], drift: 1.3, feet: [{ x: 0, z: 0, hx: 2.7, hz: 2.7, from: 0, top: h }, { x: Math.cos(turn) * 6.6 - Math.sin(turn) * 0.4, z: -Math.sin(turn) * 6.6 - Math.cos(turn) * 0.4, hx: 3.7, hz: 3.4, from: 0, top: 4.2 }] };
}

export const KINDS: Record<KindId, { name: string; draw: (b: Mason, rng: Rng) => Blueprint }> = {
  immeuble: { name: 'Immeuble', draw: immeuble },
  usine: { name: 'Usine', draw: usine },
  chateau: { name: 'Château d’eau', draw: chateau },
  citerne: { name: 'Citerne', draw: citerne },
  silos: { name: 'Silos', draw: silos },
  station: { name: 'Station-service', draw: station },
  pont: { name: 'Pont d’autoroute', draw: pont },
  parking: { name: 'Parking', draw: parking },
  cheminee: { name: 'Cheminée', draw: cheminee },
};
export { jag };
