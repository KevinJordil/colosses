import { girder, letters, PAINTS } from '../buildings/bits';
import { place } from '../buildings/mason';
import { stuff } from '../buildings/matter';
import type { Family, Size } from '../evolution';
import type { V3 } from '../parts';
import { pick, wobble, type Rng } from '../random';
import { CEMENT, footing, GREY, IRON, OCHRE, RUST, SHEET, SOMBRE, VOID, WHITE, type Smith } from './tools';

/**
 * Les géants, dessinés dans une vingtaine d'unités, puis agrandis selon leur taille. `m` : un mètre dans ce dessin.
 * Échelles, portes et garde-corps restent à taille d'homme : c'est à ça qu'on voit combien c'est grand.
 * Le nombre de godets, de tuyères, de cloches ou de colonnes suit la taille : on compte de loin.
 * Les morceaux, du premier au dernier parti : `toit`, `mur`, `plancher` (il pend d'abord) ; `socle` s'enfonce avec le reste, `sol` est déjà par terre.
 */
export type Draw = (b: Smith, size: Size, m: number, rng: Rng) => void;

const TAU = Math.PI * 2;
const ring = (n: number, turn = 0) => Array.from({ length: n }, (_, i) => turn + (i / n) * TAU);
const on = (a: number, r: number, y = 0): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];

// --- Acier -----------------------------------------------------------------------

/** Un godet ouvert vers -X, dents devant ; son dos est en x = 0. */
function bucket(b: Smith, w: number, m = OCHRE) {
  const { rng } = b;
  const h = w * 0.86;
  const tip: V3 = [-w * 0.62, -h * 0.5, 0];
  for (const s of [-1, 1]) {
    const z = (s * w) / 2;
    const side: [V3, V3, V3, V3] = [[0, -h * 0.5, z], [0, h * 0.5, z], [-w * 0.3, h * 0.42, z], [tip[0], tip[1], z]];
    b.quad(...side, m, true);
    b.quad(side[0], side[3], [tip[0], tip[1] - 0.12, z * 1.06], [0, -h * 0.62, z * 1.06], IRON, true);
  }
  b.box(0.12, h, w, m, [0.04, 0, 0]);
  b.quad([0, -h * 0.5, -w / 2], [0, -h * 0.5, w / 2], [tip[0], tip[1], w / 2], [tip[0], tip[1], -w / 2], RUST, true);
  b.box(0.2, 0.16, w * 1.08, IRON, [tip[0], tip[1], 0]);
  for (let i = 0; i < 4; i++) if (rng() < 0.85) b.beam([tip[0], tip[1], (i / 3 - 0.5) * w * 0.9], [tip[0] - 0.5, tip[1] + 0.12, (i / 3 - 0.5) * w * 0.94], 0.17, GREY);
}

/** L'excavatrice : une roue-pelle à demi avalée, sa flèche, sa tour, et ce qui reste du contrepoids. */
const excavator: Draw = (b, size, m, rng) => {
  const R = 8.9;
  const buckets = [8, 11, 14][size - 1];
  const wheel = place(0, 9.6, 3.6, 0.1, 0.03, 0.05);
  const lost = Math.floor(rng() * buckets);

  b.piece('socle', () => b.at(wheel, () => {
    for (const s of [-1, 1]) {
      b.hoop(R - 0.75, R, 0.42, RUST, [0, 0, s * 1.05], [Math.PI / 2, 0, 0], 44);
      b.hoop(R * 0.52, R * 0.58, 0.3, IRON, [0, 0, s * 1], [Math.PI / 2, 0, 0], 32);
    }
    // La jante fermée entre les deux flasques : elle a une épaisseur.
    b.hoop(R - 0.42, R - 0.3, 2.1, SOMBRE, [0, 0, 0], [Math.PI / 2, 0, 0], 44);
    const n = 10;
    for (const [i, a] of ring(n, 0.2).entries()) {
      const [x, y] = [Math.sin(a), Math.cos(a)];
      for (const s of [-1, 1]) {
        if (i === 3 && s > 0) {
          // Un rayon cassé, qui pend.
          b.beam([x * 1.6, y * 1.6, s], [x * R * 0.55, y * R * 0.55, s * 1.4], 0.34, IRON, 4, 0.6);
          continue;
        }
        girder(b, [x * 1.5, y * 1.5, s * 1.1], [x * (R - 0.5), y * (R - 0.5), s * 1.02], 0.62, 0.4, i % 3 ? IRON : RUST);
      }
      const c = a + TAU / n / 2;
      b.beam([x * R * 0.55, y * R * 0.55, -0.95], [Math.sin(c) * R * 0.93, Math.cos(c) * R * 0.93, 0.95], 0.16, RUST);
    }
    // Moyeu : tambour, brides, boulons gros comme des têtes.
    b.at(place(0, 0, 0, 0, Math.PI / 2), () => {
      b.shell([[1.9, -1.75], [2.05, -1.6], [2.05, 1.6], [1.9, 1.75], [1.1, 1.8], [1.05, 2.5], [0.01, 2.55]], IRON, 26);
      b.bolts(1.55, 14, 0.24, GREY, 1.8);
      b.hoop(2.05, 2.6, 0.34, RUST, [0, 0.9, 0], [0, 0, 0], 26);
      b.hoop(2.05, 2.6, 0.34, RUST, [0, -0.9, 0], [0, 0, 0], 26);
    });
    // Couronne dentée.
    for (const a of ring(size > 1 ? 40 : 28)) b.box(0.34, 0.3, 0.5, GREY, [Math.sin(a) * R * 0.5, Math.cos(a) * R * 0.5, 1.25], [0, 0, -a]);
  }));
  ring(buckets, 0.35).forEach((a, i) => {
    if (i === lost || i === (lost + 1) % buckets) return;
    const high = Math.cos(a) * R + 9.6;
    b.piece(high > 6 ? (i % 2 ? 'toit' : 'mur') : 'socle', () => b.at(wheel, () => b.at(place(Math.sin(a) * (R + 0.6), Math.cos(a) * (R + 0.6), 0, 0, 0, -a + wobble(rng) * 0.05), () => b.at(place(0, 0, 0, 0, 0, -Math.PI / 2), () => bucket(b, size === 1 ? 2.9 : size === 2 ? 2.5 : 2.2, i % 4 ? OCHRE : RUST)))));
  });

  // La flèche : deux longerons caissonnés, un tapis au milieu.
  b.piece('socle', () => {
    for (const s of [-1, 1]) {
      girder(b, [s * 1.9, 9.4, 5.3], [s * 2.2, 5.6, -6.4], 1.15, 0.62, OCHRE);
      b.lattice([s * 1.9, 10.6, 4.6], [s * 2, 11.8, -5.6], 0.7, OCHRE, 7, 0.9, RUST);
      for (let i = 0; i < 6; i++) b.beam([s * 1.95, 9 - i * 0.62, 4 - i * 2], [s * 1.95, 10.8 + i * 0.18, 3 - i * 1.7], 0.18, IRON);
    }
    for (let i = 0; i < 7; i++) b.beam([-1.9, 9.1 - i * 0.6, 4 - i * 1.7], [1.9, 9.1 - i * 0.6, 4 - i * 1.7], 0.2, IRON);
    b.beam([0, 9.5, 5.6], [0, 9.6, 1.6], 0.7, SOMBRE, 9);
  });
  b.piece('plancher', () => {
    // Le tapis déchiré, qui pend sous la flèche.
    b.quad([-1.1, 9.3, 3.4], [1.1, 9.3, 3.4], [1.1, 6.6, -4.2], [-1.1, 6.6, -4.2], stuff('tissu', '#2c2824', 0.7), true);
    b.quad([1.1, 9.3, 3.4], [-1.1, 9.3, 3.4], [-0.8, 5.2, 3.9], [0.9, 4.4, 3.8], stuff('tissu', '#2c2824', 0.7), true);
  });

  // La tour : couronne d'orientation, salle des machines éventrée, cabine.
  b.piece('socle', () => {
    b.at(place(0, 0, -5.6, 0, 0.04, -0.03), () => {
      b.tube(4.3, 4.1, 9, IRON, [0, -3.6, 0], undefined, 26);
      b.hoop(4.1, 4.7, 0.5, GREY, [0, 1, 0], [0, 0, 0], 30);
      b.bolts(4.4, 26, 0.26, SOMBRE, 1.35);
      b.box(7.6, 0.5, 6.4, RUST, [0, 1.75, 0]);
    });
    // Une chenille à moitié sous le sable.
    b.at(place(-5.4, -0.6, -4.4, 0.16, 0.12), () => {
      b.box(1.7, 1.5, 7, SOMBRE, [0, 0, 0]);
      for (let i = 0; i < 9; i++) b.box(2.3, 0.3, 0.68, i % 3 ? IRON : RUST, [0, 0.95 + wobble(rng) * 0.06, -3.4 + i * 0.84], [wobble(rng) * 0.08, 0, 0]);
      for (const z of [-2.8, -0.9, 1, 2.9]) b.tube(0.72, 0.72, 0.4, GREY, [-1, 0, z], [0, 0, Math.PI / 2], 14);
    });
  });
  const house = place(0, 2, -5.6, 0, 0.04, -0.03);
  const panel = stuff('tole', '#a98a4a', 0.55);
  b.piece('socle', () => b.at(house, () => {
    for (const x of [-3.6, 0, 3.6]) for (const z of [-3, 3]) b.beam([x, 0, z], [x, 5.4, z], 0.34, IRON);
    for (const z of [-3, 3]) b.beam([-3.7, 5.4, z], [3.7, 5.4, z], 0.34, IRON);
    for (const x of [-3.6, 3.6]) b.beam([x, 5.4, -3], [x, 5.4, 3], 0.34, IRON);
    // Dedans : treuils, moteur, noir de graisse.
    b.box(5.2, 2.4, 3.4, SOMBRE, [0.2, 1.3, -0.3]);
    b.tube(1.25, 1.25, 4.4, RUST, [0.4, 3.2, 0.8], [0, 0, Math.PI / 2], 18);
    for (const x of [-1.8, 0.4, 2.6]) b.hoop(1.2, 1.65, 0.2, GREY, [x, 3.2, 0.8], [0, 0, Math.PI / 2], 20);
    b.box(7.4, 5.3, 0.14, panel, [0, 2.7, -3.05]);
    b.box(0.14, 5.3, 6, panel, [-3.66, 2.7, 0]);
    b.box(0.14, 2.3, 2.6, panel, [3.66, 1.2, -1.6]);
    b.ladder(5.6, m, GREY, [3.75, 0, 1.6], Math.PI / 2, false);
  }));
  b.piece('mur', () => b.at(house, () => {
    b.torn(3.4, 3.6, panel, [-1.8, 0, 3.12], [0, 0, 0.02], 0.5);
    b.torn(2.2, 5, panel, [2.5, 0, 3.14], [0.05, 0, -0.03], 0.3);
  }));
  b.piece('toit', () => b.at(house, () => {
    b.box(5, 0.16, 6.4, panel, [-1.4, 5.7, 0], [0.02, 0, 0.05]);
    b.torn(2.4, 3, panel, [2.2, 5.7, 2.6], [-1.35, 0.2, 0], 0.5);
    b.tube(0.42, 0.5, 2.6, SOMBRE, [-2.4, 6.9, -1.4], [0.06, 0, 0.1], 12);
  }));
  b.piece('toit', () => b.at(place(4.7, 6.7, -2.9, 0.1, 0.1, -0.12), () => {
    // La cabine du conducteur, suspendue de travers.
    b.box(2, 0.16, 2.6, IRON, [0, 0, 0]);
    b.box(2, 0.7, 0.1, OCHRE, [0, 0.4, 1.28]);
    b.box(0.1, 0.7, 2.6, OCHRE, [0.98, 0.4, 0]);
    b.box(1.9, 1.7, 2.4, VOID, [0, 1.15, 0]);
    for (const x of [-0.95, 0.95]) for (const z of [-1.25, 0, 1.25]) b.beam([x, 0.1, z], [x, 2.05, z], 0.13, OCHRE);
    b.box(2.3, 0.16, 2.9, OCHRE, [0, 2.1, 0], [0.04, 0, 0.03]);
    b.beam([-1, 1, 0], [-3, 1.3, -0.4], 0.3, IRON);
  }));

  // Le mât et ses haubans : c'est lui qu'on voit derrière une dune.
  b.piece('socle', () => {
    for (const s of [-1, 1]) b.lattice([s * 3.2, 7, -6.6], [s * 0.7, 15.2, -5.2], 0.95, OCHRE, 6, 0.8, RUST);
    b.beam([-1.6, 11.4, -5.9], [1.6, 11.4, -5.9], 0.3, IRON);
  });
  b.piece('mur', () => {
    b.lattice([-0.7, 15.2, -5.2], [-0.5, 20.4, -4.3], 0.8, OCHRE, 4, 0.6, RUST);
    b.lattice([0.7, 15.2, -5.2], [0.4, 21.2, -4.1], 0.8, OCHRE, 4, 0.6, RUST);
    b.beam([-0.9, 20.6, -4.2], [0.9, 20.9, -4.2], 0.42, IRON);
    for (const x of [-0.4, 0.4]) b.hoop(0.3, 0.68, 0.18, GREY, [x, 20.6, -4.2], [0, 0, Math.PI / 2], 14);
  }, -1);
  b.piece('plancher', () => {
    for (const x of [-0.5, 0.5]) b.cable([x, 20.5, -4.2], [x * 3.6, 10.9, 4.4], 0.5, 0.1);
  });
  b.piece('plancher', () => {
    b.cable([0.5, 20.4, -4.4], [1.6, 7.9, -8.6], 0.3, 0.1);
    // Celui-là a lâché : il traîne jusqu'au sable.
    b.sweep([[-0.5, 20.4, -4.4], [-1.6, 15, -7], [-1.9, 7, -8.6], [-3.4, 0.4, -9]], 0.1, SOMBRE, 5, 12);
  });
  b.piece('sol', () => {
    // Le godet perdu, planté devant.
    b.at(place(5.6, 0.5, 6.4, 1.1, 0.5, 0.4), () => bucket(b, 2.5));
    for (let i = 0; i < 7; i++) b.box(0.6 + rng() * 1.3, 0.12, 0.5 + rng(), pick(rng, [RUST, OCHRE, IRON]), [wobble(rng) * 8, 0.1, wobble(rng) * 8], [wobble(rng) * 0.5, rng() * 6, wobble(rng) * 0.4]);
  });
};

/** La grande roue de foire : deux jantes légères, des nacelles délavées, une patte qui a cédé. */
const fairWheel: Draw = (b, size, m, rng) => {
  const R = 9.4;
  const cabins = [8, 12, 18][size - 1];
  const hub: V3 = [0, 10.6, 0];
  const wheel = place(hub[0], hub[1], hub[2], 0, 0.05, 0.02);
  const spoke = cabins;
  b.piece('socle', () => b.at(wheel, () => {
    for (const s of [-1, 1]) {
      b.hoop(R - 0.24, R, 0.24, WHITE, [0, 0, s * 1.5], [Math.PI / 2, 0, 0], 48);
      b.hoop(R - 1.5, R - 1.3, 0.2, RUST, [0, 0, s * 1.4], [Math.PI / 2, 0, 0], 48);
    }
    ring(spoke * 2).forEach((a, i) => {
      const [x, y, x2, y2] = [Math.sin(a), Math.cos(a), Math.sin(a + TAU / spoke / 2), Math.cos(a + TAU / spoke / 2)];
      for (const s of [-1, 1]) b.beam([x * (R - 0.1), y * (R - 0.1), s * 1.5], [x2 * (R - 1.4), y2 * (R - 1.4), s * 1.4], 0.11, WHITE);
      if (i % 2) return;
      b.beam([x * R, y * R, -1.5], [x * R, y * R, 1.5], 0.2, IRON);
      for (const s of [-1, 1]) if (i !== 6 || s > 0) b.beam([x * 0.9, y * 0.9, s * 0.9], [x * (R - 0.1), y * (R - 0.1), s * 1.5], 0.24, i % 4 ? WHITE : RUST);
    });
    b.at(place(0, 0, 0, 0, Math.PI / 2), () => {
      b.shell([[0.8, -2.6], [0.8, -1.3], [1.25, -1.1], [1.25, 1.1], [0.8, 1.3], [0.8, 2.6], [0.01, 2.65]], IRON, 20);
      for (const y of [-1.2, 1.2]) b.bolts(1, 10, 0.18, GREY, y);
    });
  }));
  const paints = [PAINTS[1], PAINTS[4], PAINTS[2], PAINTS[0]].map((c) => stuff('acier', c, 0.5));
  ring(cabins).forEach((a, i) => {
    const [x, y] = [Math.sin(a) * R, Math.cos(a) * R + hub[1]];
    const w = Math.max(1.35, 2.6 * m);
    // Celles du bas sont sous le sable, quelques-unes sont tombées.
    if (y < 2.4 || rng() < 0.16) return void rng();
    const swing = rng() < 0.25 ? wobble(rng) * 0.9 : wobble(rng) * 0.12;
    b.piece(i % 3 ? 'toit' : 'mur', () => b.at(place(x, y, y * 0.05 * 0.2, 0, 0, swing), () => cabin(b, w, paints[i % 4])));
  });
  // Deux chevalets ; le pied de l'un a plié.
  b.piece('socle', () => {
    for (const s of [-1, 1]) for (const x of [-1, 1]) {
      if (s > 0 && x > 0) {
        b.lattice([0.3, 10.9, 2.7], [3.2, 5.3, 3.7], 0.8, IRON, 5, 1, RUST);
        continue;
      }
      b.lattice([x * 0.3, 10.9, s * 2.7], [x * 6.2, -2, s * 4.6], 0.8, IRON, 10, 1.3, RUST);
      footing(b, x * 5.4, s * 4.4, 2.4, 0.9);
    }
    b.lattice([-4.6, 1.8, -4.2], [4.6, 1.8, -4.2], 0.7, IRON, 8, 0.7, RUST);
    for (const s of [-1, 1]) b.box(1.8, 1.5, 1.2, IRON, [0, 10.7, s * 2.7]);
    footing(b, 5.6, 4.6, 2.4, 0.9);
    // Le quai, l'escalier, le moteur et sa courroie.
    b.box(8.4, 10, 5.4, CEMENT, [0, -4.4, 0], undefined, 'y');
    b.box(8.8, 0.22, 5.8, SHEET, [0, 0.72, 0]);
    for (let i = 0; i < 5; i++) b.box(2.6, 0.24 * m * 1.6, 0.42, GREY, [-2.4, 0.5 - i * 0.32, 3.1 + i * 0.42]);
    b.box(2.6, 1.9, 1.7, SOMBRE, [2.4, 1.7, -1.6]);
    b.tube(0.95, 0.95, 0.4, RUST, [2.4, 2.2, -0.5], [Math.PI / 2, 0, 0], 18);
    b.ladder(9.4, m, GREY, [0.9, 0.9, -3.5], Math.PI);
  });
  b.piece('mur', () => {
    b.lattice([3.2, 5.3, 3.7], [6.4, 2.6, 5.9], 0.95, IRON, 4, 1, RUST);
    for (let i = 0; i < 3; i++) b.bar([6.4, 2.6, 5.9], [0.5 + wobble(rng) * 0.4, -0.5, 0.5], 1.4, RUST, 0.05);
  });
  b.piece('mur', () => {
    // La guérite et l'enseigne.
    b.at(place(-5.4, 0, 2.2, 0.5, 0, 0.09), () => {
      b.box(2, 2.6, 2, stuff('tole', PAINTS[1], 0.6), [0, 0.8, 0]);
      b.box(1.3, 0.9, 0.1, VOID, [0, 1.3, 1]);
      b.box(2.5, 0.18, 2.6, RUST, [0, 2.2, 0], [0.1, 0, 0]);
    });
  });
  b.piece('toit', () => b.at(place(0, 11.9, 3.3, 0, 0.05, -0.1), () => letters(b, 'FOIRE', 1.5, stuff('acier', '#b5553a', 0.5), 0.16)));
  b.piece('plancher', () => {
    b.cable([0.6, 10.4, 2.8], [5.4, 0.2, 7.2], 0.6, 0.08);
    b.cable([-0.6, 10.2, -2.8], [-6.6, 0.2, -5.2], 1, 0.08);
  });
  b.piece('sol', () => {
    b.at(place(6.2, 0.25, 5, 0.7, 0.3, 1.2), () => cabin(b, Math.max(1.35, 2.6 * m), paints[1]));
    if (size > 1) b.at(place(-3.4, 0, 7.2, 2.1, -0.4, 2.4), () => cabin(b, Math.max(1.35, 2.6 * m), paints[2]));
    for (let i = 0; i < 6; i++) b.beam([wobble(rng) * 7, -0.2, wobble(rng) * 7], [wobble(rng) * 8, 0.5, wobble(rng) * 8], 0.14, WHITE);
  });
};
/** Une nacelle, pendue par le haut. */
function cabin(b: Smith, w: number, m: ReturnType<typeof stuff>) {
  const h = w * 1.15;
  b.beam([0, 0, 0], [0, -h * 0.35, 0], w * 0.08, IRON);
  b.box(w * 1.16, w * 0.08, w * 1.1, m, [0, -h * 0.38, 0], [0, 0, 0.03]);
  for (const x of [-0.5, 0.5]) for (const z of [-0.46, 0.46]) b.beam([x * w, -h * 0.38, z * w], [x * w, -h * 1.02, z * w], w * 0.07, WHITE);
  b.box(w, h * 0.32, w * 0.94, m, [0, -h * 1.12, 0]);
  b.box(w * 0.86, h * 0.1, w * 0.8, VOID, [0, -h * 0.96, 0]);
}

// --- Moteurs ---------------------------------------------------------------------

const EMBER = stuff('lueur', '#ff5210', 0.5, 0.24);
const SKIN = stuff('acier', '#a29b8c', 0.46);
const SKIN2 = stuff('acier', '#3a3a3c', 0.5);

/** Une tuyère d'axe Y, gorge en bas, ouverte en haut. Hauteur 1 pour un rayon de bouche `r`. */
function nozzle(b: Smith, h: number, r: number, hot: boolean) {
  const at = (t: number) => r * (0.3 + 0.7 * Math.sin(Math.min(1, t * 0.98 + 0.02) * 1.5708) ** 0.85);
  const rows: [number, number][] = Array.from({ length: 9 }, (_, i) => [at(i / 8), (i / 8) * h]);
  // Trois bandes de chauffe, du col à la bouche.
  const cut = [0, 3, 6, 8];
  for (let k = 0; k < 3; k++) b.shell(rows.slice(cut[k], cut[k + 1] + 1), stuff('brule', '#6d6962', 0.48, [0.55, 0.3, 0.1][k]), 30, undefined, stuff('brule', '#3a3634', 0.4, 0.95), r * 0.045);
  b.disc(r * 0.95, r * 1.005, h, 1, GREY, 30);
  // Raidisseurs serrés comme sur les vrais, et cerces.
  for (const t of [0.16, 0.36, 0.58, 0.8, 0.985]) b.hoop(at(t) * 0.99, at(t) + r * 0.055, h * 0.03, t > 0.9 ? GREY : IRON, [0, t * h, 0], [0, 0, 0], 30);
  for (const a of ring(16)) for (let i = 1; i < 8; i++) b.beam(on(a, at(i / 8) + r * 0.012, (i / 8) * h), on(a, at((i + 1) / 8) + r * 0.012, ((i + 1) / 8) * h), r * 0.028, SOMBRE);
  // Chambre, injecteur, pompe et ses gros coudes.
  b.shell([[at(0), 0.02 * h], [r * 0.3, -h * 0.05], [r * 0.42, -h * 0.13], [r * 0.42, -h * 0.26], [r * 0.3, -h * 0.31], [0.01, -h * 0.32]].reverse() as [number, number][], stuff('brule', '#6d5f4c', 0.5, 0.35), 20);
  b.hoop(r * 0.4, r * 0.56, h * 0.045, IRON, [0, -h * 0.14, 0], [0, 0, 0], 22);
  if (hot) b.at(place(0, h * 0.2, 0), () => {
    b.disc(0.001, at(0.2) * 0.93, 0, 1, EMBER, 20);
    b.disc(at(0.42) * 0.9, at(0.42) * 0.935, h * 0.22, 1, EMBER, 20);
  });
  b.sweep([[r * 0.36, -h * 0.2, 0], [r * 0.8, -h * 0.16, 0], [r * 0.86, h * 0.1, r * 0.1], [at(0.36) + r * 0.03, h * 0.36, r * 0.1]], r * 0.075, RUST, 8, 12);
  b.sweep([[0, -h * 0.22, r * 0.36], [0, -h * 0.24, r * 0.78], [r * 0.4, -h * 0.3, r * 0.9]], r * 0.1, GREY, 8, 9);
}

/** Un étage de fusée tombé sur le nez : seule la queue dépasse, tuyères au ciel. */
const tail: Draw = (b, size, m, rng) => {
  const R = 6.1;
  const top = 9.6;
  const body = place(0, 0, 0, 0, 0.07, -0.06);
  const inBody = (draw: () => void) => () => b.at(body, draw);
  const gap = 0.9 + rng() * 5;
  // La peau : huit panneaux, dont un arraché ; dessous, les cerces, les lisses et un réservoir.
  b.piece('socle', inBody(() => {
    b.tube(R * 0.8, R * 0.8, 17, stuff('acier', '#7c6f58', 0.55), [0, -0.6, 0], undefined, 28);
    for (let y = -6; y < top; y += 1.7) b.hoop(R * 0.9, R * 0.985, 0.24, IRON, [0, y, 0], [0, 0, 0], 36);
    for (const a of ring(26)) b.beam(on(a, R * 0.95, -8), on(a, R * 0.95, top), 0.17, RUST);
    b.hoop(R * 0.62, R * 1.07, 0.55, GREY, [0, top, 0], [0, 0, 0], 40);
    b.bolts(R * 1.01, 40, 0.24, SOMBRE, top + 0.4);
    b.disc(0.01, R * 0.62, top - 0.15, 1, SOMBRE, 28);
    // Berceau de poussée : de gros I croisés sous les moteurs.
    for (const a of ring(3)) girder(b, on(a, R * 0.98, top + 0.5), on(a + Math.PI, R * 0.98, top + 0.5), 0.9, 0.6, RUST);
  }));
  const plates = 8;
  for (let i = 0; i < plates; i++) {
    const [a0, a1] = [gap + (i / plates) * TAU, gap + ((i + 0.97) / plates) * TAU];
    if (i === 0) continue;
    const low = i === 1 || i === 7 ? 2 + rng() * 2 : -9;
    b.piece(i % 3 === 1 ? 'mur' : 'socle', inBody(() => {
      const paint = i % 4 === 2 ? SKIN2 : SKIN;
      for (const [y0, y1] of [[low, 3.4], [3.45, 6.5], [6.55, top - 0.3]]) if (y1 > y0) b.shell([[R, y0], [R, y1]], { ...paint, wear: paint.wear + wobble(rng) * 0.12 }, 5, [a0, a1], RUST, 0.08);
      for (const y of [3.42, 6.52]) b.hoop(R, R + 0.09, 0.16, GREY, [0, y, 0], [0, 0, 0], 6, [a0, a1]);
    }));
  }
  b.piece('mur', inBody(() => {
    // Lambeaux au bord de la déchirure.
    for (let i = 0; i < 5; i++) {
      const a = gap + (i % 2 ? -0.06 : 0.82) + wobble(rng) * 0.04;
      b.at(place(Math.sin(a) * R, 1 + i * 1.5, Math.cos(a) * R, a, 0, 0), () => b.torn(1.1, 1.5, SKIN, [0, 0, 0.05], [0.35 + rng() * 0.6, 0, 0], 0.6));
    }
  }));
  // Quatre ailerons ; il en manque un, un autre est plié.
  ring(4, gap + 0.4 + TAU / 8).forEach((a, i) => {
    if (i === 3) return;
    b.piece(i === 1 ? 'toit' : 'mur', inBody(() => b.at(place(...on(a, R, 0), a - Math.PI / 2, 0, 0), () => b.at(place(0, 0, 0, 0, i === 1 ? 0.24 : 0), () => {
      const tip = [3.4, 3.1, 2.6][size - 1];
      for (const s of [-1, 1]) {
        const z = s * 0.16;
        const q: [V3, V3, V3, V3] = [[0, 2.6, z], [tip, 7.2, z * 0.5], [tip * 0.94, 12.4, z * 0.5], [0, 9.6, z]];
        b.quad(...(s > 0 ? q : (q.reverse() as [V3, V3, V3, V3])), i % 2 ? SKIN : SKIN2);
      }
      b.beam([0, 2.5, 0], [tip, 7.1, 0], 0.32, GREY);
      b.beam([tip, 7.1, 0], [tip * 0.94, 12.5, 0], 0.26, GREY);
      b.beam([tip * 0.94, 12.5, 0], [0, 9.7, 0], 0.32, GREY);
      for (const t of [0.35, 0.65]) b.beam([0.1, 2.6 + 7 * t, 0], [tip * 0.97, 7.2 + 5.2 * t, 0], 0.4, IRON);
    })))); 
  });
  // Les moteurs : trois, quatre ou cinq.
  const count = size + 2;
  const spots: [number, number, number][] = count === 5
    ? [[0, 0, 1.12], ...ring(4, gap).map((a): [number, number, number] => [Math.sin(a) * 4.1, Math.cos(a) * 4.1, 0.86])]
    : ring(count, gap).map((a, i) => [Math.sin(a) * 3.15, Math.cos(a) * 3.15, i ? (count === 3 ? 1.06 : 0.98) : count === 3 ? 1.24 : 1.18]);
  spots.forEach(([x, z, k], i) => {
    const lean = i === 1 ? 0.24 : 0.05 + rng() * 0.05;
    const a = Math.atan2(x, z);
    b.piece(i === 1 ? 'toit' : i === 2 ? 'mur' : 'socle', inBody(() => b.at(place(x, top + 2.9 * k, z, a, lean), () => b.at(place(0, 0, 0, -a), () => nozzle(b, 8.6 * k, 2.55 * k, true)))));
  });
  b.piece('socle', inBody(() => {
    // La tuyauterie entre les pompes.
    b.sweep([[R * 0.8, top - 1, 1], [R * 1.16, top + 1.2, 1.2], [R * 0.6, top + 2.4, 0.6], [0, top + 2.2, 0]], 0.42, RUST, 10, 16);
    b.sweep([[-R * 0.95, 1, 2], [-R * 1.12, 5, 2.2], [-R * 1.1, top, 1.6], [-R * 0.5, top + 1.8, 0.6]], 0.34, GREY, 10, 16);
    b.ladder(9.5, m, GREY, on(gap + 2.4, R + 0.1, 0.3), gap + 2.4);
  }));
  b.piece('toit', inBody(() => {
    b.sweep([[1, top + 1, R * 0.7], [2, top + 3.4, R * 1.05], [4.4, top + 0.4, R * 1.02], [5.2, 3, R * 1.1], [6, 0.1, R * 1.3]], 0.16, SOMBRE, 6, 18);
  }));
  b.piece('sol', () => {
    for (let i = 0; i < 7; i++) {
      const a = rng() * TAU;
      b.at(place(...on(a, R + 1.6 + rng() * 2.4, 0), rng() * 6, 0.2, 0.2), () => b.torn(1 + rng() * 1.6, 1 + rng() * 1.4, pick(rng, [SKIN, SKIN2, RUST]), [0, -0.3, 0], [-0.7 - rng() * 0.6, 0, 0], 0.7));
    }
  });
};

/** La fusée ratée : couchée, cassée en deux, la queue en l'air avec ses moteurs. */
const rocket: Draw = (b, size, m, rng) => {
  const R = 3.7;
  // L'axe du corps : Y local, de la cassure (enterrée) vers les moteurs. Il monte à 38° vers +X.
  const hull = place(-6.2, -0.2, 0, 0, 0, -0.9);
  const long = 13.2;
  const inHull = (draw: () => void) => () => b.at(hull, draw);
  const torn = 5.4;
  b.piece('socle', inHull(() => {
    b.tube(R * 0.8, R * 0.8, long + 5, stuff('acier', '#8a7a5c', 0.5), [0, long / 2 - 2.5, 0], undefined, 26);
    for (let y = -4; y < long; y += 1.35) b.hoop(R * 0.89, R * 0.985, 0.2, IRON, [0, y, 0], [0, 0, 0], 32);
    for (const a of ring(22)) b.beam(on(a, R * 0.95, -5), on(a, R * 0.95, long), 0.14, RUST);
    b.hoop(R * 0.5, R * 1.08, 0.5, GREY, [0, long, 0], [0, 0, 0], 34);
    b.bolts(R * 1.02, 34, 0.2, SOMBRE, long + 0.32);
    b.disc(0.01, R * 0.55, long - 0.1, 1, SOMBRE, 24);
  }));
  for (let band = 0; band < 4; band++) for (let q = 0; q < 4; q++) {
    const [y0, y1] = [[-6, 1], [1.05, torn], [torn + 0.05, 9.4], [9.45, long - 0.28]][band];
    const [a0, a1] = [q * 1.5708 + 0.4, q * 1.5708 + 0.4 + 1.555];
    // Une fenêtre sur les couples, du côté qu'on voit de loin.
    if (band === 1 && (q === 0 || q === 3)) continue;
    if (band === 2 && q === 0) continue;
    b.piece(band === 2 && q === 3 ? 'mur' : band === 1 ? 'mur' : 'socle', inHull(() => {
      const paint = band === 3 ? SKIN2 : (band + q) % 5 === 2 ? stuff('acier', '#9a4a30', 0.5) : SKIN;
      b.shell([[R, y0], [R, y1]], { ...paint, wear: paint.wear + wobble(rng) * 0.1 }, 8, [a0, a1], RUST, 0.07);
      b.hoop(R, R + 0.08, 0.16, GREY, [0, y1 - 0.1, 0], [0, 0, 0], 8, [a0, a1]);
    }));
  }
  b.piece('toit', inHull(() => {
    for (let i = 0; i < 7; i++) {
      const a = 0.42 + (i % 2) * 1.5 + wobble(rng) * 0.05;
      b.at(place(Math.sin(a) * R, 1.4 + i * 1.05, Math.cos(a) * R, a), () => b.torn(0.9, 1.3, SKIN, [0, 0, 0.04], [0.4 + rng() * 0.8, 0, 0], 0.6));
    }
  }));
  // De grands ailerons : l'un se dresse, c'est lui la silhouette.
  ring(4, 0.12).forEach((a, i) => {
    b.piece(i === 1 ? 'toit' : 'mur', inHull(() => b.at(place(...on(a, R, 0), a - Math.PI / 2, i === 1 ? 0.2 : 0), () => {
      const [w, base] = [i === 2 ? 2.2 : 4.6, long - 5.6];
      for (const s of [-1, 1]) {
        const z = s * 0.15;
        const q: [V3, V3, V3, V3] = [[0, base, z], [w, base + 3.6, z * 0.5], [w, long + 1.6, z * 0.5], [0, long - 0.4, z]];
        b.quad(...(s > 0 ? q : (q.reverse() as [V3, V3, V3, V3])), i % 2 ? stuff('acier', '#9a4a30', 0.52) : SKIN);
      }
      b.beam([0, base, 0], [w, base + 3.6, 0], 0.28, GREY);
      b.beam([w, base + 3.6, 0], [w, long + 1.7, 0], 0.24, GREY);
      b.beam([w, long + 1.7, 0], [0, long - 0.3, 0], 0.28, GREY);
      b.beam([0.1, base + 2.4, 0], [w * 0.98, long - 0.4, 0], 0.34, IRON);
    })));
  });
  const count = size === 1 ? 1 : size === 2 ? 3 : 4;
  const spots: [number, number, number][] = count === 1 ? [[0, 0, 1]] : ring(count, 0.4).map((a) => [Math.sin(a) * 1.95, Math.cos(a) * 1.95, count === 3 ? 0.76 : 0.7]);
  spots.forEach(([x, z, k], i) => b.piece(i === 1 ? 'toit' : 'socle', inHull(() => b.at(place(x, long + 1.9 * k, z, Math.atan2(x, z), i === 1 ? 0.16 : 0.03), () => nozzle(b, 5.6 * k, 2.6 * k, true)))));
  // Le nez, arraché, à moitié enfoui de l'autre côté ; et un support qui la retient.
  b.piece('socle', () => {
    b.at(place(-6.4, 0.6, 5.4, 0.7, 1.25, 0.1), () => {
      b.shell([[2.9, -4], [2.9, 0], [2.5, 1.9], [1.7, 3.6], [0.7, 4.8], [0.01, 5.2]], SKIN, 26);
      b.hoop(2.9, 3, 0.25, GREY, [0, 0, 0], [0, 0, 0], 26);
      b.shell([[2.93, 0.4], [2.72, 1.2]], stuff('acier', '#9a4a30', 0.5), 26);
      b.box(1, 1.5, 0.1, VOID, [0, -1, 2.92]);
    });
    for (const s of [-1, 1]) b.lattice([3.2, 7.4, s * 3], [5.6, -4, s * 5], 0.9, IRON, 8, 1.2, RUST);
    b.lattice([3, 6.4, -3.4], [3, 6.4, 3.4], 0.7, RUST, 5);
    for (const s of [-1, 1]) footing(b, 4.6, s * 4.4, 2.1, 0.8);
    b.ladder(6.6, m, GREY, [4.5, 0.4, 5.1], 0.2);
  });
  b.piece('plancher', () => {
    b.sweep([[-1, 6.6, 3], [0.6, 5, 5], [1.4, 1.4, 5.8], [3, 0.1, 6.8]], 0.2, SOMBRE, 6, 14);
    b.cable([2, 9.6, 3], [6.6, 0.2, 7.2], 1.2, 0.09);
  });
  b.piece('sol', () => {
    for (let i = 0; i < 8; i++) b.at(place(-5 + rng() * 9, 0, (rng() < 0.5 ? -1 : 1) * (4.6 + rng() * 3.4), rng() * 6, 0.2, 0.2), () => b.torn(1 + rng() * 1.5, 1 + rng() * 1.5, pick(rng, [SKIN, SKIN2, RUST]), [0, -0.3, 0], [-0.8 - rng() * 0.5, 0, 0], 0.7));
    b.at(place(-1.4, 0.4, -6.8, 0.4, 1.4, 0), () => b.hoop(R * 0.86, R * 0.98, 0.5, IRON, [0, 0, 0], [0, 0, 0], 24, [0, 3.9]));
  });
};

// --- Cuivre ----------------------------------------------------------------------

const GREEN = stuff('bronze', '#5fa48c', 0.56);
const BROWN = stuff('bronze', '#4f8a74', 0.22);
const AMBER = stuff('lueur', '#ffb04a', 0.5, 0.3);

/** Une cloche d'axe Y, bouche en 0, hauteur ~1,25 `r`. `arc` : une part seulement, pour la fendre. */
function bell(b: Smith, r: number, arc: [number, number] = [0, TAU], sides = 40) {
  const k = r / 7;
  const wall: [number, number][] = [[6.7, 0], [7, 0.35], [6.72, 1.1], [6.1, 2.3], [5.35, 3.9], [4.85, 5.6], [4.55, 7.1], [4.1, 8.2], [3.2, 9], [1.9, 9.45], [0.02, 9.6]].map(([x, y]) => [x * k, y * k]);
  b.shell(wall, GREEN, sides, arc, stuff('bronze', '#3c5e50', 0.3), 0.5 * k);
  b.disc(6.25 * k, 6.72 * k, 0.01, -1, BROWN, sides, arc);
  for (const [x, y, w] of [[6.52, 1.65, 0.16], [6.35, 2, 0.1], [5.05, 5.15, 0.12], [4.62, 6.9, 0.2], [4.45, 7.4, 0.1]]) b.hoop((x - 0.1) * k, (x + 0.12) * k, w * k, BROWN, [0, y * k, 0], [0, 0, 0], sides, arc);
  // Une frise coulée dans le métal.
  if (r > 2) for (const a of ring(20, 0.1)) if (a > arc[0] && a < arc[1] && a - arc[0] < arc[1] - arc[0]) b.box(0.62 * k, 0.75 * k, 0.16 * k, BROWN, [Math.sin(a) * 4.76 * k, 6.2 * k, Math.cos(a) * 4.76 * k], [-0.09, a, 0]);
}
/** Les anses de la couronne, posées à y = 0. */
function crown(b: Smith, k: number) {
  for (const a of ring(3)) b.sweep([on(a, 1.5 * k, -0.2 * k), on(a, 1.35 * k, 1.1 * k), on(a + Math.PI, 0, 1.75 * k), on(a + Math.PI, 1.35 * k, 1.1 * k), on(a + Math.PI, 1.5 * k, -0.2 * k)], 0.36 * k, BROWN, 8, 14);
}
function clapper(b: Smith, r: number) {
  const k = r / 7;
  b.beam([0, 8.8 * k, 0], [0, 0.6 * k, 0], 0.62 * k, RUST, 9);
  b.ball(1.15 * k, IRON, [0, -0.1 * k, 0], 18);
  b.beam([0, -1 * k, 0], [0, -2 * k, 0], 0.5 * k, RUST, 9);
}

/** Le beffroi penché : quatre pattes rivetées, une cloche colossale de travers, un toit de cuivre crevé. */
const belfry: Draw = (b, size, m, rng) => {
  const feet = ring(4, Math.PI / 4);
  const wide = (y: number) => 7.9 - y * 0.165;
  const corner = (i: number, y: number): V3 => on(feet[i % 4], wide(y), y);
  const lift = 9.4;
  b.piece('socle', () => {
    feet.forEach((_, i) => {
      b.lattice(corner(i, -9), corner(i, lift), 1.35, IRON, 11, 1.2, RUST);
      footing(b, corner(i, 0)[0], corner(i, 0)[2], 2.5, 1.2);
      // Ceintures et croix : le bas est encore solide.
      b.lattice(corner(i, lift), corner(i + 1, lift), 1, IRON, 7, 1, RUST);
      if (i !== 1) for (const [p, q] of [[i, i + 1], [i + 1, i]]) b.beam(corner(p, 1.2), corner(q, lift - 0.6), 0.3, RUST);
      b.box(1.7, 1.2, 1.7, GREY, corner(i, lift), [0, feet[i], 0]);
    });
    b.ladder(lift, m, GREY, [corner(0, 0)[0] - 1.6, 0.4, corner(0, 0)[2] + 0.1], 0.1);
    // Un plancher à moitié pourri, vu d'en bas.
    for (let i = 0; i < 9; i++) if (rng() < 0.7) b.box(0.95, 0.12, 6.4 * (0.5 + rng() * 0.5), stuff('tissu', '#6a503a', 0.7), [-4.4 + i * 1.1, lift + 0.6, wobble(rng) * 1.4], [0, wobble(rng) * 0.05, wobble(rng) * 0.04]);
  });
  // L'étage de la cloche : trois montants entiers, un cassé.
  const head = 20.4;
  feet.forEach((_, i) => b.piece(i === 1 ? 'mur' : 'socle', () => {
    b.lattice(corner(i, lift), i === 1 ? [corner(1, 15)[0], 15.4, corner(1, 15)[2] - 0.7] : corner(i, head), 1.2, IRON, i === 1 ? 5 : 9, 1.05, RUST);
  }));
  b.piece('socle', () => {
    for (const i of [2, 3]) b.lattice(corner(i, head), corner(i + 1, head), 1, IRON, 7, 1, RUST);
    b.lattice(on(0, wide(head) * 0.72, head), on(Math.PI, wide(head) * 0.72, head), 1.25, IRON, 7, 1.25, RUST);
    // Le joug : bois ferré, sa grande roue de volée.
    b.box(1.5, 1.7, 7.4, stuff('tissu', '#5a4232', 0.6), [0, 19.5, 0], [0.03, 0, 0.1]);
    for (const z of [-2.7, -0.9, 0.9, 2.7]) b.box(1.72, 1.9, 0.34, IRON, [0, 19.5, z], [0.03, 0, 0.1]);
    b.at(place(0.2, 18.8, -3.7, 0, Math.PI / 2, 0), () => {
      b.hoop(2.5, 2.85, 0.42, RUST, [0, 0, 0], [0, 0, 0], 30);
      for (const a of ring(8)) b.beam([0, 0, 0], on(a, 2.6), 0.2, RUST);
    });
  });
  const hung = place(0.25, 8.7, 0.3, 0.3, 0.13, -0.12);
  b.piece('socle', () => b.at(hung, () => {
    bell(b, 5.5);
    b.at(place(0, 7.5, 0), () => crown(b, 0.92));
    b.at(place(0, 0, 0, 0, 0.12, 0.1), () => clapper(b, 5.5));
    // Au fond de la cloche, quelque chose brûle encore.
    b.disc(0.01, 2.6, 5.6, -1, AMBER, 20);
  }));
  // Le toit : une flèche en écailles de cuivre dont deux pans sont partis.
  const spire = place(-0.7, head + 0.5, 0.1, 0, 0.07, 0.11);
  const eave = 6.1;
  feet.forEach((a, i) => {
    if (i === 1) return;
    b.piece(i === 2 ? 'toit' : 'mur', () => b.at(spire, () => {
      const [p, q] = [on(a, eave), on(a + TAU / 4, eave)];
      const [p2, q2] = [on(a, 0.35, 6.2), on(a + TAU / 4, 0.35, 6.2)];
      const mid = (s: number, t: number): V3 => {
        const [lo, hi] = [[p, q], [p2, q2]].map(([u, w]) => u.map((v, k) => v + (w[k] - v) * s));
        return lo.map((v, k) => v + (hi[k] - v) * t - (k === 1 ? Math.sin(t * Math.PI) * 0.7 : 0)) as V3;
      };
      for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) {
        if (i === 0 && r > 2 && rng() < 0.6) continue;
        const hole = rng() < 0.1;
        if (!hole) b.quad(mid(c / 4, r / 5), mid((c + 1) / 4, r / 5), mid((c + 1) / 4, (r + 1.12) / 5), mid(c / 4, (r + 1.12) / 5), { ...GREEN, wear: 0.4 + rng() * 0.35 }, true);
      }
      b.beam(p, p2, 0.32, BROWN);
      b.beam(p, q, 0.36, IRON);
    }));
  });
  b.piece('mur', () => b.at(spire, () => {
    b.beam(on(feet[1], eave), on(feet[1], 0.3, 6), 0.3, RUST);
    b.beam(on(feet[1], eave), on(feet[2], eave), 0.36, IRON);
    b.beam([0, 5.6, 0], [0.1, 8.1, 0], 0.22, IRON);
    b.ball(0.42, BROWN, [0, 6.6, 0], 12);
  }));
  // Le carillon : de petites cloches en rang sous la ceinture.
  const small = [2, 4, 7][size - 1];
  for (let i = 0; i < small; i++) {
    const t = (i + 0.5) / small;
    const [p, q] = [corner(0, lift), corner(3, lift)];
    b.piece(i % 2 ? 'toit' : 'mur', () => b.at(place(p[0] + (q[0] - p[0]) * t, lift - 0.8, p[2] + (q[2] - p[2]) * t, 0, wobble(rng) * 0.3, wobble(rng) * 0.2), () => {
      const r = 1.25 - 0.55 * t;
      b.beam([0, 0.4, 0], [0, -0.4, 0], 0.16, IRON);
      b.at(place(0, -0.4 - r * 1.37, 0), () => bell(b, r, undefined, 18));
    }));
  }
  b.piece('plancher', () => {
    b.sweep([[0.2, 16.2, -3.9], [0.6, 11, -5], [0.4, 5, -5.4], [1.6, 0.1, -6.6]], 0.13, stuff('tissu', '#7d6a4c', 0.6), 6, 14);
    b.cable([3.4, head, 3], [6.6, 0.2, 5.4], 1.6, 0.1);
  });
  b.piece('sol', () => {
    b.at(place(5.6, 0.7, 3.6, 0.5, 1.95, 0.4), () => bell(b, 1.9, undefined, 22));
    for (let i = 0; i < 8; i++) b.at(place(wobble(rng) * 6.4, 0, wobble(rng) * 6.4, rng() * 6), () => b.torn(1 + rng(), 0.9 + rng(), pick(rng, [GREEN, RUST]), [0, -0.2, 0], [-1 - rng() * 0.4, 0, 0], 0.6));
  });
};

/** La cloche noyée : énorme, tombée de sa charpente, plantée de travers dans le sable et fendue. */
const sunken: Draw = (b, size, m, rng) => {
  const lie = place(0.4, -2.6, 0.5, 0.4, 0.34, -0.2);
  const split = 0.55;
  b.piece('socle', () => b.at(lie, () => {
    bell(b, 7.1, [split, split + TAU - 0.36], 44);
    b.at(place(0, 9.6, 0), () => crown(b, 1.15));
    // Elle continue sous le sable : dans une pente, on ne voit jamais dessous.
    b.tube(6.9, 6.75, 9, GREEN, [0, -4.5, 0], undefined, 32, false);
    // Dans la fente, la nuit et une lueur.
    b.tube(3.4, 3, 7, AMBER, [0, 4.2, 0], undefined, 18, false);
    b.shell([[6, 0.5], [4.7, 4], [4.1, 7.2], [2.6, 8.8]], VOID, 20, [split - 1.2, split + 0.8]);
    // Une porte que des ferrailleurs ont ouverte dans le bronze, et leur échelle.
    b.at(place(Math.sin(4.2) * 5.3, 4.6, Math.cos(4.2) * 5.3, 4.2, -0.2), () => {
      b.box(1.5 * m, 2.5 * m, 0.24, VOID, [0, 0, 0.2]);
      for (const s of [-1, 1]) b.box(0.2 * m, 2.7 * m, 0.4, RUST, [s * 0.85 * m, 0, 0.2]);
      b.box(1.9 * m, 0.2 * m, 0.4, RUST, [0, 1.35 * m, 0.2]);
      b.box(0.9 * m, 0.4 * m, 0.1, AMBER, [0, 0.7 * m, 0.33]);
    });
  }));
  b.piece('mur', () => b.at(lie, () => {
    // Un éclat de la lèvre s'est ouvert vers l'extérieur.
    b.at(place(...on(split - 0.18, 0.5), 0, 0.05), () => bell(b, 7.2, [split - 0.33, split - 0.05], 44));
  }));
  // La charpente qui la portait : deux chevalets, le joug cassé.
  const top = 21.5;
  for (const s of [-1, 1]) b.piece(s > 0 ? 'mur' : 'socle', () => {
    const tilt = s > 0 ? 0.13 : -0.05;
    b.at(place(0, 0, s * 6.3, 0, tilt * 0.8, 0), () => {
      for (const x of [-1, 1]) {
        if (s > 0 && x > 0) {
          b.lattice([0.6, top - 5, 0], [3.7, 7.4, 0], 1.05, IRON, 6, 1.1, RUST);
          continue;
        }
        b.lattice([x * 0.6, top, 0], [x * 5.4, -6, 0], 1.05, IRON, 15, 1.35, RUST);
      }
      for (const y of [5, 11, 16]) b.beam([-(5.4 - (y + 6) * 0.17), y, 0], [s > 0 ? 0.6 : 5.4 - (y + 6) * 0.17, y + (s > 0 ? 1 : 0), 0], 0.42, RUST);
      b.box(2.3, 1.4, 1.5, GREY, [0, top + 0.2, 0]);
      b.hoop(0.7, 1.3, 1, IRON, [0, top + 1.4, 0], [Math.PI / 2, 0, 0], 20);
    });
  });
  b.piece('socle', () => {
    for (const [x, z] of [[-5, -6], [5, -6], [-5, 6.2]]) footing(b, x, z, 2.3, 1.1);
    b.ladder(17, m, GREY, [-0.4, 2.4, -7.4], Math.PI);
  });
  b.piece('mur', () => {
    // La moitié du joug tient encore à un palier.
    b.at(place(0, top + 0.9, -4.4, 0, 0.2, 0.05), () => {
      b.box(1.7, 1.9, 5.4, stuff('tissu', '#5a4232', 0.6), [0, 0, 0]);
      for (const z of [-1.9, 0, 1.9]) b.box(1.95, 2.1, 0.36, IRON, [0, 0, z]);
      for (let i = 0; i < 4; i++) b.beam([-0.6 + i * 0.4, wobble(rng) * 0.5, 2.6], [-0.6 + i * 0.4, wobble(rng) * 0.9, 3.4 + rng()], 0.3, stuff('tissu', '#7a5c44', 0.4));
    });
    b.at(place(2.1, top - 0.6, -5.4, 0, Math.PI / 2, 0), () => b.hoop(2.6, 3, 0.45, RUST, [0, 0, 0], [0, 0, 0], 28, [0.4, 5.6]));
  });
  b.piece('plancher', () => {
    // La chaîne cassée pend au-dessus d'elle.
    const n = size === 1 ? 7 : 10;
    for (let i = 0; i < n; i++) b.hoop(0.3, 0.52, 0.2, IRON, [0.1 * i, top - 1.2 - i * 0.78, -3 + 0.12 * i], [Math.PI / 2, (i % 2) * 1.57, 0], 9);
    b.cable([0.4, top - 1, -3.4], [6, 0.4, 3], 1.4, 0.1);
  });
  const small = [1, 2, 4][size - 1];
  b.piece('sol', () => {
    for (let i = 0; i < small; i++) {
      const a = 2.1 + i * 1.15;
      b.at(place(...on(a, 6.7, 0.5), a, 1.9 + wobble(rng) * 0.3, wobble(rng) * 0.4), () => bell(b, 1.5 - i * 0.16, undefined, 20));
    }
    for (let i = 0; i < 6; i++) b.beam([wobble(rng) * 5, -0.3, 4 + rng() * 3], [wobble(rng) * 7, 0.5 + rng(), 4 + rng() * 3.6], 0.36, i % 2 ? RUST : stuff('tissu', '#5a4232', 0.6));
  });
};

// --- Chimie ----------------------------------------------------------------------

const LIME = stuff('lueur', '#8a8f2c', 0.6, 0.05);
const ACID = stuff('acier', '#66704a', 0.56);
const LAGGED = stuff('tole', '#a39c84', 0.5);

/** Une colonne de distillation d'axe Y : viroles, brides, passerelles, échelle, coulure. */
function column(b: Smith, r: number, h: number, m: number, skin: ReturnType<typeof stuff>, turn: number, leaky: boolean) {
  const { rng } = b;
  const n = Math.max(4, Math.round(h / 3.4));
  b.tube(r * 1.08, r * 1.02, 11, IRON, [0, -4.4, 0], undefined, 24, false);
  for (let i = 0; i < n; i++) {
    const [y0, y1] = [1 + (i / n) * (h - 1), 1 + ((i + 1) / n) * (h - 1)];
    // Le calorifuge est parti par endroits : dessous, l'acier rouillé.
    const bare = rng() < 0.3;
    b.tube(bare ? r * 0.94 : r, bare ? r * 0.94 : r, y1 - y0, bare ? RUST : { ...skin, wear: skin.wear + wobble(rng) * 0.12 }, [0, (y0 + y1) / 2, 0], undefined, 24, false);
    b.hoop(r * 0.9, r * 1.08, 0.24, i % 2 ? GREY : IRON, [0, y0, 0], [0, 0, 0], 24);
    if (bare) for (const y of [0.3, 0.6]) b.hoop(r * 0.93, r * 0.98, 0.1, SOMBRE, [0, y0 + (y1 - y0) * y, 0], [0, 0, 0], 20);
  }
  b.shell([[r, h], [r * 0.9, h + r * 0.35], [r * 0.5, h + r * 0.62], [r * 0.22, h + r * 0.7], [r * 0.22, h + r * 1.2], [0.01, h + r * 1.21]], skin, 22);
  b.ladder(h * 0.94, m, GREY, on(turn, r * 1.02, 1), turn);
  if (leaky) b.leak(() => r * 1.02, turn + 2.4, h * 0.72, h * 0.34, 0.34, LIME);
}
/** Une sphère sur ses poteaux, avec un trou qui luit. */
function sphere(b: Smith, r: number, m: number, crack: number) {
  const y = r * 1.08;
  const gap = 0.62;
  // Deux calottes et une ceinture ouverte.
  b.ball(r, ACID, [0, y, 0], 30, -1, -0.15);
  b.ball(r, { ...ACID, wear: 0.66 }, [0, y, 0], 30, -0.15, 0.62, [crack + gap / 2, crack + TAU - gap / 2], RUST, 0.1);
  b.ball(r, ACID, [0, y, 0], 30, 0.62, 1);
  b.ball(r * 0.82, LIME, [0, y, 0], 18, -0.6, 0.5, [crack - 0.8, crack + 0.8]);
  b.leak((q) => Math.sqrt(Math.max(0.05, r * r - (q - y) ** 2)) * 1.012, crack, y - r * 0.12, r * 0.82, 0.42, LIME);
  // Les membrures à nu dans la brèche, et la tôle repliée au bord.
  for (const t of [-0.16, 0.02, 0.17]) b.sweep(Array.from({ length: 5 }, (_, i) => { const p = -0.2 + i * 0.22; return on(crack + t, r * 0.95 * Math.cos(p), y + r * 0.95 * Math.sin(p)); }), r * 0.022, RUST, 5, 7);
  for (const [s, p] of [[-1, 0], [1, 0.25], [-1, 0.45], [1, -0.05]]) b.at(place(...on(crack + s * gap * 0.46, r * 1.0 * Math.cos(p), y + r * Math.sin(p)), crack + s * gap * 0.46, -p), () => b.torn(r * 0.3, r * 0.34, RUST, [0, -r * 0.12, 0.03], [0.35, s * 0.7, 0], 0.7));
  b.hoop(r * 0.99, r * 1.04, 0.2, GREY, [0, y - 0.05 * r, 0], [0, 0, 0], 32);
  for (const a of ring(8, crack + 0.39)) {
    b.beam(on(a, r * 0.99, y), on(a, r * 1.05, -8), 0.34, IRON, 7);
    b.beam(on(a, r * 1.04, 0.4), on(a + TAU / 8, r, y * 0.8), 0.12, RUST);
  }
  b.gallery(r * 0.5, r * 0.22, m, GREY, y + r * 0.86, [0, TAU]);
}

/** La raffinerie : des colonnes de travers, une torchère, des sphères percées. */
const refinery: Draw = (b, size, m, rng) => {
  const plan: [number, number, number, number, number, 'socle' | 'mur'][] = [
    [-1.4, -5, 23.6, 2.05, -0.05, 'socle'], [-7, -3.2, 15.4, 1.75, 0.11, 'mur'], [4, -4.6, 18.6, 1.6, 0.05, 'socle'],
    [7.9, -2.2, 12.4, 1.45, -0.13, 'mur'], [-3.9, -8.2, 14, 1.25, 0.03, 'socle'],
  ];
  const mine = plan.slice(0, size + 2);
  b.piece('socle', () => {
    b.box(17, 10, 8.4, CEMENT, [0, -4.75, -4.6], undefined, 'y');
    b.box(17.6, 9, 9, CEMENT, [0, -4.6, -4.6], undefined, 'y');
  });
  mine.forEach(([x, z, h, r, lean, role], i) => {
    const base = place(x, 0, z, 0, lean * 0.6, lean);
    const [turn, high] = [0.3 + i * 0.5, h * (0.5 + 0.1 * (i % 3))];
    b.piece(role, () => b.at(base, () => column(b, r, h, m, [LAGGED, stuff('acier', '#7d5a3c', 0.62), ACID, LAGGED, ACID][i], turn, i !== 2)));
    b.piece(i % 2 ? 'toit' : 'mur', () => b.at(base, () => {
      b.gallery(r, Math.max(0.8, 1.1 * m), m, GREY, high, [turn + 0.5, turn + 5]);
      b.gallery(r, Math.max(0.8, 1.1 * m), m, GREY, h - 0.6, [turn + 0.3, turn + (i ? 4.2 : 6.1)]);
    }));
    if (!i) b.piece('toit', () => b.at(base, () => {
      // Le chapeau de la plus haute, à demi décollé.
      b.at(place(0.7, h + 0.7, 0, 0, 0.1, -0.35), () => b.hoop(r * 0.9, r * 1.25, 0.4, IRON, [0, 0, 0], [0, 0, 0], 22));
      b.beam([0, h + 1, 0], [0.3, h + 3.2, 0], 0.3, GREY, 7);
    }));
  });
  const spheres: [number, number, number][] = size === 1 ? [[2.6, 5, 4.6]] : [[-5.6, 5, 4.1], [5, 5, 4.6]];
  spheres.forEach(([x, z, r], i) => b.piece('socle', () => b.at(place(x, 0, z, 0, i ? 0.05 : -0.09, i ? -0.04 : 0.07), () => sphere(b, r, m, i ? 0.5 : -0.3))));
  // Le rack de tuyaux.
  b.piece('socle', () => {
    for (const x of [-7.4, -2.4, 2.6, 7.6]) {
      b.beam([x, -7, -0.4], [x, 5.2, -0.5], 0.36, IRON);
      b.beam([x, 5.2, -0.5], [x, 5.4, -3.4], 0.32, IRON);
    }
    for (const [y, z, r, c] of [[5.6, -0.7, 0.36, GREY], [5.6, -1.6, 0.42, RUST], [5.6, -2.6, 0.3, ACID]] as const) b.sweep([[-8.6, y, z], [-3, y + 0.06, z], [3, y - 0.05, z], [8.8, y - (r > 0.4 ? 1.4 : 0), z]], r, c, 9, 9);
  });
  b.piece('mur', () => {
    b.sweep([[-1.4, 17.4, -3.2], [-1.2, 18.2, -1.4], [1.2, 17.6, -1.6], [3.6, 15.4, -3.2]], 0.42, RUST, 10, 14);
    b.sweep([[-6.4, 11.4, -1.8], [-5.6, 11.8, -0.4], [-4.6, 9, 0.6], [-3.4, 5.7, -0.8]], 0.36, GREY, 9, 14);
  });
  b.piece('plancher', () => {
    // Celui-ci est rompu et goutte.
    b.sweep([[3.8, 12.6, -3.2], [4.4, 13, -1.4], [5.4, 11, 0.2], [5.7, 9.4, 0.6]], 0.34, RUST, 9, 12);
    b.box(0.4, 1.7, 0.4, LIME, [5.75, 8.5, 0.65]);
  });
  // La torchère, en treillis, plus fine que tout le reste.
  if (size > 1) b.piece('toit', () => {
    b.at(place(-9.4, 0, 1.2, 0, 0.02, -0.06), () => {
      b.lattice([0, 11, 0], [0, 21.4, 0], 0.95, RUST, 9, 0.7);
      b.beam([0, 10, 0], [0, 23.2, 0], 0.32, GREY, 7);
      b.tube(0.42, 0.62, 1, SOMBRE, [0, 23.4, 0], undefined, 12, false);
    });
  });
  if (size > 1) b.piece('socle', () => b.at(place(-9.4, 0, 1.2, 0, 0.02, -0.06), () => {
    b.lattice([0, -7, 0], [0, 11, 0], 1.2, RUST, 14, 0.95);
    b.beam([0, -2, 0], [0, 10, 0], 0.32, GREY, 7);
  }));
  b.piece('sol', () => {
    puddle(b, 1, 8.2, 2.6);
    drums(b, 6 + size * 3, m);
  });
};
/** Une flaque qui luit. */
function puddle(b: Smith, x: number, z: number, r: number) {
  const { rng } = b;
  const edge: [number, number][] = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * TAU;
    const k = r * (0.6 + rng() * 0.5);
    return [x + Math.sin(a) * k * 1.4, z + Math.cos(a) * k * 0.7];
  });
  b.slab(edge, 0.5, LIME, 0.16, SOMBRE);
}
/** Des fûts, gros comme un homme. */
function drums(b: Smith, count: number, m: number) {
  const { rng } = b;
  for (let i = 0; i < count; i++) {
    const [a, lying] = [rng() * TAU, rng() < 0.5];
    const [r, paint] = [0.42 * m, pick(rng, [ACID, RUST, stuff('acier', '#a8862e', 0.6)])];
    b.at(place(...on(a, 7.6 + rng() * 3.6, lying ? r * 0.8 : 0.5 * m), rng() * 6, lying ? 1.5 : wobble(rng) * 0.12), () => {
      b.tube(r, r, 1.2 * m, paint, [0, 0, 0], undefined, 12);
      for (const y of [-0.3, 0.3]) b.hoop(r * 0.98, r * 1.07, 0.07 * m, IRON, [0, y * m, 0], [0, 0, 0], 12);
    });
  }
}

/** Le vieil alambic : un pot ventru à col de cygne, sa colonne de refroidissement, et des cuves. */
const still: Draw = (b, size, m, rng) => {
  const pot = place(-3.2, 0, -1.4, 0, 0.05, 0.06);
  const copper = stuff('bronze', '#7f8f5a', 0.42);
  const belly: [number, number][] = [[4.6, -5], [5.5, -1], [6.1, 1.6], [6.2, 3.4], [5.7, 5.4], [4.6, 7.2], [3.2, 8.7], [2.3, 10]];
  const crack = 0.75;
  b.piece('socle', () => b.at(pot, () => {
    const low = belly.slice(0, 4);
    const up = belly.slice(3);
    b.shell(low, copper, 34);
    b.shell(up, copper, 34, [crack + 0.34, crack + TAU - 0.34], RUST, 0.12);
    b.shell([[4.4, 3.2], [4.2, 5.6], [2.6, 8.2]], LIME, 18, [crack - 0.9, crack + 0.9]);
    for (const t of [-0.2, 0, 0.2]) b.sweep([[6.05, 3.5], [5.6, 5.4], [4.5, 7.2], [3.1, 8.7]].map(([q, y]) => on(crack + t, q, y)), 0.13, RUST, 5, 8);
    for (const [q, y] of [[5.85, 4.6], [4.95, 6.6]]) b.hoop(q - 0.12, q + 0.04, 0.2, RUST, [0, y, 0], [0, 0, 0], 8, [crack - 0.4, crack + 0.4]);
    b.leak((y) => (y > 1.6 ? 6.24 : 6.24 - (1.6 - y) * 0.2), crack, 3.4, 4.2, 0.36, LIME);
    for (const y of [-0.6, 3.4]) b.hoop(y > 0 ? 6.15 : 5.5, y > 0 ? 6.42 : 5.82, 0.42, IRON, [0, y, 0], [0, 0, 0], 36);
    b.bolts(6.3, 30, 0.26, GREY, 3.7);
    b.flange(2.2, 0.34, GREY, [0, 10, 0], 16);
    // La trappe du foyer, et ses verrous.
    b.at(place(...on(crack + 1.7, 5.75, 1), crack + 1.7, Math.PI / 2 - 0.1), () => {
      b.hoop(1, 1.45, 0.4, IRON, [0, 0, 0], [0, 0, 0], 22);
      b.tube(1.02, 1.02, 0.24, VOID, [0, 0, 0], undefined, 18);
      b.bolts(1.24, 10, 0.2, GREY, 0.28);
    });
    b.gallery(6.3, Math.max(0.9, 1.2 * m), m, GREY, 3.2, [crack + 0.7, crack + 4.6]);
    b.ladder(4, m, GREY, on(crack + 3.6, 6.4 + Math.max(0.9, 1.2 * m), -0.6), crack + 3.6, false);
  }));
  // Le col de cygne : c'est lui qu'on reconnaît de loin.
  const neck: V3[] = [[0, 10, 0], [0.1, 14, 0], [0.4, 18.2, 0], [2.6, 22, 0], [6.2, 22.3, 0], [8.8, 19, 0.2], [9.6, 14.4, 0.4]];
  b.piece('mur', () => b.at(pot, () => {
    b.sweep(neck.slice(0, 5), [2.15, 1.75, 1.5, 1.25, 1.1], copper, 18, 18);
    for (const [y, r] of [[12, 1.98], [15, 1.7], [18, 1.52]]) b.hoop(r * 0.98, r + 0.22, 0.3, IRON, [0.05 + (y - 10) * 0.04, y, 0], [0, 0, 0], 22);
  }));
  b.piece('toit', () => b.at(pot, () => {
    b.sweep([[5, 22.45, 0], [6.6, 22.1, 0], [8.8, 19, 0.2], [9.6, 14.4, 0.4]], [1.1, 1.08, 0.95, 0.8], copper, 16, 12);
    b.hoop(1.05, 1.42, 0.34, GREY, [6.3, 22.25, 0], [0, 0, 1.32], 20);
  }));
  // La colonne de refroidissement et son serpentin, dehors parce que la tôle est partie.
  const cool = place(6.4, 0, -0.9, 0, 0.03, -0.07);
  b.piece('socle', () => b.at(cool, () => {
    b.box(6, 9, 6, CEMENT, [0, -4.1, 0], undefined, 'y');
    b.tube(1.1, 1.1, 13.4, SOMBRE, [0, 6.4, 0], undefined, 14);
    const turns = 6;
    b.sweep(Array.from({ length: turns * 6 + 1 }, (_, i) => on((i / 6) * TAU, 1.95, 1.6 + (i / (turns * 6)) * 10.6)), 0.3, copper, 8, turns * 14);
    for (const a of ring(6, 0.3)) b.beam(on(a, 2.5, 0.2), on(a, 2.5, 13), 0.24, IRON);
    for (const y of [0.6, 4.7, 8.8, 13]) b.hoop(2.38, 2.7, 0.3, IRON, [0, y, 0], [0, 0, 0], 26);
    b.ladder(12.6, m, GREY, on(2.2, 2.75, 0.4), 2.2);
  }));
  for (const [i, arc] of ([[1.4, 3.1], [3.2, 4.8], [4.9, 6.1]] as [number, number][]).entries()) b.piece(i === 1 ? 'toit' : 'mur', () => b.at(cool, () => {
    for (const [y0, y1] of [[0.8, 4.6], [4.8, 8.7], [8.9, 12.9]]) if (rng() < 0.8) b.shell([[2.62, y0], [2.62, y1]], ACID, 8, arc, RUST, 0.06);
  }));
  const tanks: [number, number, number][] = ([[2.2, 6.9, 3], [-4.4, 7.4, 2.4], [7.6, 6, 2.1], [2.4, -7.8, 2.6]] as [number, number, number][]).slice(0, size + 1);
  tanks.forEach(([x, z, r], i) => b.piece('socle', () => b.at(place(x, 0, z, i, wobble(rng) * 0.1, wobble(rng) * 0.1), () => sphere(b, r, m, 0.2 - i))));
  b.piece('mur', () => {
    b.sweep([[-3.2, 1.6, 4.4], [-2.4, 2.4, 6], [-0.4, 2.6, 6.8], [1, 3.2, 6.8]], 0.36, GREY, 9, 12);
    b.sweep([[6.4, 1.4, 1.6], [6.6, 2, 4], [5.4, 2.4, 5.6], [4, 3, 6.4]], 0.34, RUST, 9, 12);
  });
  b.piece('plancher', () => b.cable([5.8, 21, -1.4], [9.6, 0.2, 4.6], 1.8, 0.1));
  b.piece('sol', () => {
    puddle(b, -1.6, 6.8, 2.2);
    drums(b, 5 + size * 3, m);
  });
};

/** `fit` ramène le dessin dans le cercle où l'on ne roule pas.
 * Deux silhouettes par famille : la même matière, le même contenu, et on ne croise pas deux fois la même d'affilée. */
export const SHAPES: Record<Family, { names: string[]; draw: Draw; fit?: number }[]> = {
  acier: [
    { names: ['Excavatrice morte', 'Pelle rouillée', 'Mâchoire de mine', 'Dents de fer', 'Godets perdus', 'Dernier creux'], draw: excavator, fit: 0.86 },
    { names: ['Grande roue', 'Dernier tour', 'Roue voilée', 'Fête finie', 'Manège mort', 'Dimanche perdu'], draw: fairWheel },
  ],
  moteurs: [
    { names: ['Réacteurs échoués', 'Tuyères noires', 'Grands souffleurs', 'Vieux propulseurs', 'Bouches froides', 'Tonnerre éteint'], draw: tail },
    { names: ['Fusée ratée', 'Poussée finale', 'Moteurs perdus', 'Vol annulé', 'Retour manqué', 'Étage perdu'], draw: rocket, fit: 0.95 },
  ],
  cuivre: [
    { names: ['Beffroi penché', 'Carillon muet', 'Clocher vert', 'Grand bourdon', 'Vieille charpente', 'Tour sans heures'], draw: belfry, fit: 0.9 },
    { names: ['Cloche noyée', 'Tocsin cassé', 'Glas de fer', 'Dernière heure', 'Vieux glas', 'Bronze fendu'], draw: sunken, fit: 0.88 },
  ],
  chimie: [
    { names: ['Raffinerie engloutie', 'Colonnes à acide', 'Usine à poison', 'Tours vertes', 'Vieille torchère', 'Longs tuyaux'], draw: refinery, fit: 0.97 },
    { names: ['Vieil alambic', 'Distillerie crevée', 'Cuves amères', 'Sphères qui fuient', 'Col de cygne', 'Dernière goutte'], draw: still },
  ],
};
