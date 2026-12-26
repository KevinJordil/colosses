import * as THREE from 'three';
import { place } from '../buildings/mason';
import { stuff, type Stuff } from '../buildings/matter';
import type { Hollow } from '../buildings/stock';
import type { V3 } from '../parts';
import { pick, wobble, type Rng } from '../random';
import { GREY, IRON, OCHRE, RUST, SOMBRE, VOID, type Smith } from './tools';

/**
 * Ce que cinquante ans d'abandon ajoutent à un géant, à taille d'homme : tôles qui se décollent, trous, rapiéçages, câbles qui pendent,
 * échelons, bouts de passerelle, sable sur les replats. Semé sur les surfaces que le ciel éclaire, après coup : la forme n'en sait rien.
 * Chaque chose est accrochée au morceau qui la porte et tombe avec lui.
 */
interface Spot {
  p: THREE.Vector3;
  n: THREE.Vector3;
  /** Vers le haut, dans le plan de la surface ; pour un replat, une direction au hasard. */
  up: THREE.Vector3;
  bit: number;
  /** Surface du triangle : un grand pan plat accepte une grande pièce. */
  area: number;
}
const PATCH: Stuff[] = [RUST, RUST, GREY, IRON, OCHRE, stuff('acier', '#6e4438', 0.6), stuff('acier', '#8f8a7e', 0.42), stuff('acier', '#75695a', 0.7)];
const SAND = stuff('sable', '#ffffff', 0.5, 0.1);

export function garnish(b: Smith, hollow: Hollow, rng: Rng, k: number) {
  const { pos, index, bone } = b.made;
  const [a, c, d, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const last = index.length;
  // Chaque triangle pèse sa surface : `sum` sert à tirer au sort sans favoriser les petits détails.
  const list: number[] = [];
  const sum: number[] = [];
  let total = 0;
  for (let i = 0; i < last; i += 3) {
    a.fromArray(pos, index[i] * 3);
    c.fromArray(pos, index[i + 1] * 3).sub(a);
    d.fromArray(pos, index[i + 2] * 3).sub(a);
    const area = n.crossVectors(c, d).length() / 2;
    if (area < 0.25 || a.y < -0.5) continue;
    list.push(i);
    sum.push((total += area));
  }
  if (!list.length) return;
  const spot = (level: boolean): Spot | null => {
    for (let tries = 0; tries < 40; tries++) {
      const want = rng() * total;
      let [lo, hi] = [0, sum.length - 1];
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sum[mid] < want) lo = mid + 1;
        else hi = mid;
      }
      const i = list[lo];
      let [u, v] = [rng(), rng()];
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      a.fromArray(pos, index[i] * 3);
      c.fromArray(pos, index[i + 1] * 3).sub(a);
      d.fromArray(pos, index[i + 2] * 3).sub(a);
      n.crossVectors(c, d);
      const area = n.length() / 2;
      n.normalize();
      if (level ? n.y < 0.94 : Math.abs(n.y) > 0.4) continue;
      const p = a.clone().addScaledVector(c, u).addScaledVector(d, v);
      if (p.y < 0.6) continue;
      const out = k * 1.3;
      if (hollow.open(p.x + n.x * out, p.y + n.y * out, p.z + n.z * out) < (level ? 0.5 : 0.56)) continue;
      const up = level ? new THREE.Vector3(rng() - 0.5, 0, rng() - 0.5).normalize() : new THREE.Vector3(0, 1, 0).addScaledVector(n, -n.y).normalize();
      return { p, n: n.clone(), up, bit: bone[index[i] * 4], area };
    }
    return null;
  };
  const basis = new THREE.Matrix4();
  /** Dessine posé sur la surface : x le long, y vers le haut, z vers le dehors. */
  const put = (s: Spot, draw: () => void, turn = 0) => {
    const x = new THREE.Vector3().crossVectors(s.up, s.n);
    basis.makeBasis(x, s.up, s.n).setPosition(s.p);
    b.onto(s.bit, () => b.at(basis.clone().multiply(place(0, 0, 0, 0, 0, turn)), draw));
  };
  const many = (count: number, level: boolean, draw: (s: Spot) => void) => {
    for (let i = 0; i < count; i++) {
      const s = spot(level);
      if (s) draw(s);
    }
  };
  const big = Math.min(2.7, total / 420);

  // Rapiéçages : des tôles boulonnées par-dessus, jamais d'équerre.
  many(Math.round(20 * big), false, (s) => {
    const w = Math.min(1.5, 0.35 + rng() * Math.sqrt(s.area) * 0.8);
    const h = 0.4 + rng() * Math.min(1.7, Math.sqrt(s.area));
    const m = pick(rng, PATCH);
    put(s, () => {
      b.box(w, h, 0.05, m, [0, 0, 0.03], undefined, 'z');
      for (const x of [-1, 1]) for (const y of [-1, 0, 1]) if (rng() < 0.8) b.box(0.07, 0.07, 0.04, IRON, [x * (w / 2 - 0.07), y * (h / 2 - 0.07), 0.07], undefined, 'z');
    }, wobble(rng) * 0.12);
  });
  // Tôles arrachées : le trou noir, une membrure dedans, et la tôle qui pend encore par un bord.
  many(Math.round(9 * big), false, (s) => {
    const w = Math.min(2.4, 0.7 + rng() * Math.sqrt(s.area));
    const h = 0.8 + rng() * 1.5;
    const [curl, f] = [0.5 + rng() * 1.3, rng() * 6];
    const m = pick(rng, PATCH);
    put(s, () => {
      const ragged = Array.from({ length: 10 }, (_, i): V3 => {
        const t = (i / 10) * 6.2832;
        const r = 0.42 + rng() * 0.14;
        return [Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.5 * r * w, Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.5 * r * h, 0.035];
      });
      ragged.forEach((q, i) => b.tri([0, 0, 0.035], q, ragged[(i + 1) % 10], VOID, false));
      for (const y of [-0.2, 0.22]) if (rng() < 0.8) b.box(w * 0.9, 0.09, 0.05, RUST, [0, y * h, 0.05], [0, 0, wobble(rng) * 0.05]);
      const side = rng() < 0.5 ? 1 : -1;
      const hang = rng() < 0.6;
      // Pendue par le haut, ou battante d'un côté.
      b.skin(Array.from({ length: 6 }, (_, j) => Array.from({ length: 5 }, (_, i): V3 => {
        const [u, v] = [i / 4 - 0.5, j / 5];
        const lift = curl * v ** 1.6 * 0.55 + 0.07 + 0.05 * Math.sin(u * 7 + v * 4 + f) * v;
        const far = h * (0.95 * v - 0.12 * curl * v * v);
        return hang ? [u * w * (1 - 0.12 * v), h / 2 - far, lift + u * side * v * 0.3] : [side * (w / 2 - far * (w / h)), u * h, lift];
      })), m);
    }, wobble(rng) * 0.14);
  });
  // Câbles qui pendent, seuls ou par paquets ; un sur trois porte encore quelque chose.
  many(Math.round(13 * big), false, (s) => {
    const strands = 1 + Math.floor(rng() ** 2 * 4);
    b.onto(s.bit, () => {
      const side = new THREE.Vector3().crossVectors(s.up, s.n);
      b.box(0.22, 0.16, 0.2, IRON, [s.p.x, s.p.y, s.p.z]);
      for (let i = 0; i < strands; i++) {
        const long = Math.min(s.p.y - 0.1, 1 + rng() * 6.5);
        const [out, sway] = [0.1 + rng() * 0.5, wobble(rng) * long * 0.22];
        const at = (t: number, o: number, w: number): V3 => [s.p.x + s.n.x * o + side.x * w, s.p.y - long * t, s.p.z + s.n.z * o + side.z * w];
        const r = 0.018 + rng() * 0.03;
        b.sweep([at(0, 0.08, i * 0.06), at(0.12, out, i * 0.06 + sway * 0.2), at(0.55, out * 0.9, sway * 0.7), at(1, out * 0.6 + wobble(rng) * 0.3, sway)], r, rng() < 0.7 ? SOMBRE : RUST, 4, 7);
        if (!i && rng() < 0.33) b.box(0.16 + rng() * 0.3, 0.2 + rng() * 0.3, 0.16, pick(rng, PATCH), at(1, out * 0.6, sway));
      }
    });
  });
  // Des lignes molles d'un point à l'autre de la bête.
  let from: Spot | null = null;
  many(Math.round(9 * big), false, (s) => {
    const gap = from ? from.p.distanceTo(s.p) : 0;
    if (from && gap > 3 && gap < 11 * k) {
      const one = from;
      // Il tient au plus haut des deux : si l'autre tombe, il part avec.
      b.onto((one.p.y > s.p.y ? s : one).bit, () => b.cable([one.p.x + one.n.x * 0.15, one.p.y, one.p.z + one.n.z * 0.15], [s.p.x + s.n.x * 0.15, s.p.y, s.p.z + s.n.z * 0.15], gap * (0.08 + rng() * 0.22), 0.022 + rng() * 0.025));
      from = null;
    } else from = s;
  });
  // Conduits le long des parois, avec leurs colliers ; et des échelons, de loin en loin tordus ou manquants.
  many(Math.round(10 * big), false, (s) => {
    const long = Math.min(4.5, 0.8 + Math.sqrt(s.area) * 1.4 * rng());
    const r = 0.03 + rng() * 0.05;
    const m = pick(rng, [GREY, RUST, IRON]);
    put(s, () => {
      for (let i = 0; i < 1 + Math.floor(rng() * 2.6); i++) {
        const x = i * r * 3.4;
        b.beam([x, -long / 2, r * 1.6], [x, long / 2, r * 1.6], r * 2, m, 7);
        if (rng() < 0.5) b.sweep([[x, long / 2 - 0.02, r * 1.6], [x, long / 2 + 0.16, r * 2], [x + 0.1, long / 2 + 0.3, 0.3], [x + 0.2 + rng() * 0.3, long / 2 + 0.24, 0.5]], r, m, 6, 8);
      }
      for (let y = -long / 2 + 0.2; y < long / 2; y += 0.9) b.box(0.34, 0.05, r * 4, IRON, [r * 2, y, r], undefined, 'z');
    }, rng() < 0.2 ? Math.PI / 2 : 0);
  });
  many(Math.round(5 * big), false, (s) => {
    const long = Math.min(6, 1.5 + Math.sqrt(s.area) * 1.5);
    put(s, () => {
      for (let y = -long / 2; y < long / 2; y += 0.34) {
        if (rng() < 0.12) continue;
        const slack = rng() < 0.12 ? wobble(rng) * 0.5 : 0;
        b.beam([-0.2, y, 0.2], [0.2, y + slack * 0.4, 0.2], 0.035, RUST, 5);
        for (const x of [-0.2, 0.2]) b.beam([x, y + (x > 0 ? slack * 0.4 : 0), 0], [x, y + (x > 0 ? slack * 0.4 : 0), 0.21], 0.035, RUST, 3);
      }
    });
  });
  // Bouts de passerelle : consoles, caillebotis, garde-corps ; la plupart penchent.
  many(Math.round(3.4 * big), false, (s) => {
    if (s.p.y < 3 || Math.abs(s.n.y) > 0.25) return;
    const [w, deep] = [1.6 + rng() * 2.6, 1];
    const tilt = rng() < 0.55 ? wobble(rng) * 0.3 : 0;
    put(s, () => b.at(place(0, 0, 0, 0, rng() < 0.4 ? 0.12 + rng() * 0.35 : 0, tilt), () => {
      for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.14) b.box(0.03, 0.05, deep, IRON, [x, 0, deep / 2], undefined, 'zZ');
      for (const z of [0.05, 0.5, 0.98]) b.box(w, 0.07, 0.04, RUST, [0, 0, z]);
      for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) b.beam([x, -0.9, 0], [x, -0.03, deep * 0.9], 0.07, RUST);
      for (let i = 0; i <= 3; i++) if (rng() < 0.85) b.beam([-w / 2 + (i / 3) * w, 0, deep], [-w / 2 + (i / 3) * w + wobble(rng) * 0.1, 1.05, deep + wobble(rng) * 0.12], 0.045, GREY, 5);
      for (const y of [0.55, 1.05]) if (rng() < 0.8) b.beam([-w / 2, y, deep], [w / 2, y + wobble(rng) * 0.25, deep + wobble(rng) * 0.2], 0.04, GREY, 5);
      if (rng() < 0.6) b.ladder(Math.min(4, s.p.y - 0.5), 1, GREY, [w / 2 + 0.3, -Math.min(4, s.p.y - 0.5) + 0.9, 0.35], wobble(rng) * 0.3, false);
    }));
  });
  // Trappes et portes d'homme.
  many(Math.round(2.4 * big), false, (s) => {
    if (s.area < 1.2) return;
    put(s, () => {
      b.box(0.86, 1.86, 0.06, IRON, [0, 0, 0.03], undefined, 'z');
      b.box(0.7, 1.7, 0.03, VOID, [0, 0, 0.065], undefined, 'z');
      b.at(place(-0.35, 0, 0.09, -0.5 - rng() * 1.6), () => b.box(0.7, 1.7, 0.05, pick(rng, PATCH), [0.35, 0, 0]));
    });
  });
  // Petites choses boulonnées partout : boîtiers, oreilles de levage, goussets.
  many(Math.round(26 * big), false, (s) => {
    const [w, h, t] = [0.12 + rng() ** 2 * 0.5, 0.12 + rng() ** 2 * 0.6, 0.06 + rng() * 0.22];
    put(s, () => b.box(w, h, t, pick(rng, PATCH), [0, 0, t / 2], undefined, 'z'), rng() < 0.3 ? wobble(rng) * 0.4 : 0);
  });
  // Sur les replats, le sable tient en petits tas.
  many(Math.round(9 * big), true, (s) => {
    const r = Math.min(2, 0.35 + rng() * Math.sqrt(s.area) * 0.8);
    const [h, f] = [r * (0.14 + rng() * 0.14), rng() * 6];
    put(s, () => b.skin(Array.from({ length: 5 }, (_, j) => Array.from({ length: 11 }, (_, i): V3 => {
      const [t, q] = [-(i / 10) * 6.2832, j / 4];
      const e = r * q * (1 + 0.22 * Math.sin(t * 2 + f) + 0.12 * Math.sin(t * 3 + f * 2));
      return [Math.sin(t) * e, Math.cos(t) * e, h * (1 - q * q) ** 1.4 - 0.015 * q];
    })), SAND, false));
  });
}
