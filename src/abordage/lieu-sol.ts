import * as THREE from 'three';
import { bare, bolt, brass, cast, DARKS, grating, plate } from '../boarding/props';
import { Sculpt, type Stuff } from '../crew/sculpt';
import { createGrit, grit } from '../materials';
import type { V3 } from '../parts';
import { seeded, type Rng } from '../random';
import { DISC, M, RISE, STEPS, WALL } from './plan';

// Le plancher : des tôles posées sur des poutres, entre les deux machines. Il ne bouge jamais, les gens y sont posés.
// Tout ce qui s'y est passé est peint dans une carte (huile, passage, sable, suie) que la matière du jeu lit vue de dessus.

/** Le rectangle couvert par la carte, en mètres : coin (x, z) et côté. */
const COIN = [-9, -10.5], COTE = 21, FIN = 1024;
export const HAUT = 3 * RISE;
const ANGLE = 0.92;

type Trait = (c: CanvasRenderingContext2D) => void;
/** Une couche en gris, dessinée en mètres. */
function couche(fond: number, dessin: Trait) {
  const toile = document.createElement('canvas');
  toile.width = toile.height = FIN;
  const c = toile.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = `rgb(${fond},${fond},${fond})`;
  c.fillRect(0, 0, FIN, FIN);
  c.scale(FIN / COTE, FIN / COTE);
  c.translate(-COIN[0], -COIN[1]);
  dessin(c);
  return c.getImageData(0, 0, FIN, FIN).data;
}
/** Une tache aux bords perdus. `v` : gris de 0 à 255. */
function tache(c: CanvasRenderingContext2D, x: number, z: number, rx: number, rz: number, v: number, a: number, tour = 0) {
  c.save();
  c.translate(x, z); c.rotate(tour); c.scale(rx, rz);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(${v},${v},${v},${a})`); g.addColorStop(0.55, `rgba(${v},${v},${v},${a * 0.6})`); g.addColorStop(1, `rgba(${v},${v},${v},0)`);
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}
/** Une paire de semelles : la plante, puis le talon. */
function pas(c: CanvasRenderingContext2D, x: number, z: number, cap: number, style: string) {
  c.save();
  c.translate(x, z); c.rotate(cap); c.fillStyle = style;
  c.beginPath(); c.ellipse(0.05, 0, 0.105, 0.052, 0, 0, 7); c.ellipse(-0.125, 0, 0.045, 0.04, 0, 0, 7); c.fill();
  c.restore();
}

function marques() {
  const rng = seeded(4242), any = (n: number) => (rng() - 0.5) * 2 * n;
  // Huile et graisse : des flaques au bord, des gouttes, une traînée. Presque rien au milieu : on s'y bat.
  const huile = couche(0, (c) => {
    for (const [x, z, r] of [[-3.9, 2.9, 0.75], [-1.2, -4.6, 0.6], [2.6, 4.2, 0.7], [3.9, -3.2, 0.55], [8.7, 5.6, 1.1], [8.9, -4.9, 0.9], [-7.2, -3.6, 0.9], [-0.9, 3.3, 0.35]]) {
      for (let i = 0; i < 9; i++) tache(c, x + any(r * 0.7), z + any(r * 0.7), r * (0.25 + rng() * 0.5), r * (0.2 + rng() * 0.45), 255, 0.75, rng() * 3);
      for (let i = 0; i < 16; i++) tache(c, x + any(r * 2.2), z + any(r * 2.2), 0.02 + rng() * 0.07, 0.02 + rng() * 0.06, 255, 0.95);
    }
    c.lineCap = 'round';
    for (const [x0, z0, x1, z1] of [[-3.9, 2.9, -1.4, 4.4], [8.7, 5.2, 6.2, 3.4]]) for (let i = 0; i < 5; i++) {
      c.strokeStyle = `rgba(255,255,255,${0.12 + rng() * 0.25})`; c.lineWidth = 0.03 + rng() * 0.09;
      c.beginPath(); c.moveTo(x0 + any(0.15), z0 + any(0.15)); c.quadraticCurveTo((x0 + x1) / 2 + any(0.4), (z0 + z1) / 2 + any(0.4), x1 + any(0.3), z1 + any(0.3)); c.stroke();
    }
  });
  // Le passage : d'une porte à l'autre, l'acier est à nu, et des rayures dans le sens où l'on tire les morts et les caisses.
  const passage = couche(0, (c) => {
    for (let i = 0; i < 70; i++) tache(c, -8 + rng() * 18.5, any(1.5) + any(1.2), 0.6 + rng() * 1.8, 0.2 + rng() * 0.7, 255, 0.09 + rng() * 0.08, any(0.3));
    for (const x of [-10, 10]) tache(c, x, 0, 2.6, 1.6, 255, 0.5);
    for (let i = 0; i < 190; i++) {
      const [x, z, a, l] = [-8 + rng() * 18, any(4.2), any(rng() < 0.7 ? 0.35 : 1.5), 0.1 + rng() ** 3 * 1.8];
      c.strokeStyle = `rgba(255,255,255,${0.15 + rng() * 0.45})`; c.lineWidth = 0.012 + rng() * 0.022;
      c.beginPath(); c.moveTo(x, z); c.lineTo(x + Math.cos(a) * l, z + Math.sin(a) * l); c.stroke();
    }
  });
  // Le sable : au bord, au pied des marches, dans les coins ; les semelles y laissent leur trace, et en laissent un peu partout.
  const sable = couche(14, (c) => {
    for (let i = 0; i < 230; i++) {
      const a = rng() * 6.2832, r = DISC - 0.15 - rng() ** 2 * 1.1;
      tache(c, Math.cos(a) * r, Math.sin(a) * r, 0.25 + rng() * 0.8, 0.12 + rng() * 0.3, 255, 0.16 + rng() * 0.2, a + 1.571);
    }
    for (const e of [-1, 1]) for (const r of STEPS) for (let i = 0; i < 60; i++) {
      const t = any(ANGLE), a = e > 0 ? t : Math.PI + t, k = 0.25 + 0.75 * Math.abs(t / ANGLE) ** 1.5;
      tache(c, Math.cos(a) * (r - 0.08), Math.sin(a) * (r - 0.08), 0.35 + rng() * 0.4, 0.07 + rng() * 0.12, 255, 0.4 * k, a + 1.571);
    }
    for (const e of [-1, 1]) for (const x of [-9, 9.2]) for (let i = 0; i < 26; i++) tache(c, x + any(1.4), e * (4.6 + rng() * 3), 0.3 + rng() * 0.9, 0.25 + rng() * 0.6, 255, 0.25);
    // Des langues que le vent a poussées en travers.
    for (let i = 0; i < 16; i++) { const [x, z] = [any(4.6), any(4.6)]; if (Math.abs(z) > 1.6) tache(c, x, z, 0.5 + rng(), 0.1 + rng() * 0.16, 255, 0.28, 0.5 + any(0.15)); }
    for (let i = 0; i < 15; i++) {
      // Un homme qui traverse : une douzaine de pas, de plus en plus pâles.
      const sens = rng() < 0.5 ? 1 : -1;
      let [x, z, a] = [sens * -5.2, any(3.6), (sens > 0 ? 0 : Math.PI) + any(0.3)];
      for (let k = 0; k < 13; k++) {
        a += any(0.12); x += Math.cos(a) * 0.62; z += Math.sin(a) * 0.62;
        const cote = k % 2 ? 0.11 : -0.11, [px, pz] = [x - Math.sin(a) * cote, z + Math.cos(a) * cote], creux = Math.hypot(px, pz) > 4.4;
        pas(c, px, pz, a + cote, creux ? 'rgba(20,20,20,0.75)' : `rgba(210,210,210,${0.5 * (1 - k / 14)})`);
      }
    }
  });
  // La suie : de vieux feux, et le souffle de la forge devant sa porte.
  const suie = couche(0, (c) => {
    tache(c, WALL + 0.4, 0, 2.4, 2.6, 255, 0.55);
    for (const [x, z, r] of [[-2.4, -1.9, 0.62], [3.1, 1.7, 0.5], [1.2, -3.6, 0.8], [-4.3, 0.6, 0.45], [7.9, -2.9, 0.7]]) for (let i = 0; i < 7; i++) tache(c, x + any(r * 0.4), z + any(r * 0.4), r * (0.5 + rng() * 0.6), r * (0.4 + rng() * 0.5), 255, 0.2, rng() * 3);
  });
  const data = new Uint8Array(FIN * FIN * 4);
  [huile, passage, sable, suie].forEach((d, k) => { for (let i = 0; i < FIN * FIN; i++) data[i * 4 + k] = d[i * 4]; });
  const carte = new THREE.DataTexture(data, FIN, FIN, THREE.RGBAFormat);
  carte.magFilter = THREE.LinearFilter; carte.minFilter = THREE.LinearMipmapLinearFilter;
  carte.generateMipmaps = true; carte.anisotropy = 8; carte.needsUpdate = true;
  return carte;
}

/** Les brûlures de la partie : x, z, rayon, force. */
export const brules = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0));
/** La matière des machines, plus ce que raconte la carte. */
function matiere() {
  const m = createGrit(), avant = m.onBeforeCompile, carte = marques();
  m.onBeforeCompile = (shader, renderer) => {
    avant.call(m, shader, renderer);
    Object.assign(shader.uniforms, { uMarques: { value: carte }, uBrules: { value: brules } });
    const change = (de: string, en: string) => { if (!shader.fragmentShader.includes(de)) console.warn('sol : matière changée,', de); shader.fragmentShader = shader.fragmentShader.replace(de, en); };
    change('uniform sampler2D uWear;', 'uniform sampler2D uWear; uniform sampler2D uMarques; uniform vec4 uBrules[4];');
    change('vec3 up3 = normalize(vLn);', `vec3 up3 = normalize(vLn);
      vec4 passe = texture2D(uMarques, (vLp.xz - vec2(${COIN[0].toFixed(2)}, ${COIN[1].toFixed(2)})) / ${COTE.toFixed(1)});`);
    // Le sable ne se pose plus au hasard : là où l'on marche, il n'en reste qu'un voile.
    change('0.36 + (patch2 - 0.5) * 2.0', '-0.2 + passe.b * 1.15 + (patch2 - 0.5) * 1.3');
    change('diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);', /* glsl */ `
      float dessus = smoothstep(0.5, 0.9, up3.y);
      // De mon côté, de la tôle larmée ; les larmes brillent d'avoir été foulées.
      if (dessus > 0.0 && finish == 2 && vLp.x < -0.12 && vLp.x > -5.3 && grainPx < 0.05) {
        vec2 q2 = mat2(0.7071, -0.7071, 0.7071, 0.7071) * vLp.xz / 0.115;
        vec2 id2 = floor(q2), c2 = fract(q2) - 0.5;
        if (mod(id2.x + id2.y, 2.0) > 0.5) c2 = c2.yx;
        float larme = (1.0 - smoothstep(0.75, 1.0, length(c2 / vec2(0.43, 0.13)))) * (1.0 - smoothstep(0.012, 0.045, grainPx)) * (1.0 - sandy) * dessus;
        gritHeight += larme * 0.004;
        coat = mix(coat, steel * 0.5, larme * (0.16 + 0.5 * passe.g));
        gritRough = mix(gritRough, 0.42, larme * 0.6);
      }
      float poli = passe.g * dessus * (0.35 + 0.9 * smoothstep(0.35, 0.65, mid.r * 0.5 + fine.g * 0.5)) * (1.0 - sandy);
      coat = mix(coat, steel * 0.42, clamp(poli, 0.0, 1.0) * 0.45);
      gritRough = mix(gritRough, 0.4, clamp(poli, 0.0, 1.0) * 0.6);
      gritMetal = mix(gritMetal, 0.75, clamp(poli, 0.0, 1.0) * 0.5);
      float gras = smoothstep(0.3, 0.62, passe.r + (mid.g - 0.5) * 0.45 + (fine.r - 0.5) * 0.2) * dessus;
      coat = mix(coat, coat * 0.3 + vec3(0.004, 0.0035, 0.003), gras * 0.85);
      gritRough = mix(gritRough, 0.46, gras * 0.8);
      float brule = passe.a * (0.55 + 0.9 * mid.g) * 0.8, cendre = 0.0;
      for (int i = 0; i < 4; i++) {
        vec4 b = uBrules[i];
        vec2 d = (vLp.xz - b.xy) / b.z;
        float loin = length(d);
        // Le souffle part en langues, chacune plus ou moins longue.
        vec2 sens = d / max(loin, 0.001);
        float langue = textureLod(uDetail, sens * 0.21 + b.xy * 0.37, 0.0).r * 0.75 + textureLod(uDetail, sens * 0.6 + b.xy, 0.0).r * 0.25;
        brule = max(brule, b.w * (1.0 - smoothstep(0.5, 0.8 + langue * 0.8, loin + (mid.g - 0.5) * 0.25)));
        cendre = max(cendre, b.w * exp(-loin * loin * 9.0) * smoothstep(0.4, 0.6, fine.g));
      }
      brule = clamp(brule, 0.0, 1.0);
      coat = mix(coat, vec3(0.009, 0.008, 0.0075) + coat * 0.08, brule * 0.94);
      coat = mix(coat, vec3(0.12, 0.112, 0.105), cendre * 0.5);
      gritRough = mix(gritRough, 0.92, brule); gritMetal *= 1.0 - brule;
      diffuseColor.rgb = coat * mix(0.55, 1.0, vSurf.z);`);
    // Le soleil rase : même noire, une tôle brille. La suie, elle, ne rend rien.
    change('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.93 * brule;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'abordage-sol';
  return m;
}

/** Une tôle à plat : son contour en (x, z), son dessus à `y`. */
export function tole(s: Sculpt, pts: [number, number][], y: number, t: number, mat: Stuff) { s.at([0, y - t / 2, 0], [0, 0, Math.PI / 2], () => s.slab(pts.map(([x, z]): [number, number] => [-x, z]), t, mat)); }
export function arc(s: Sculpt, r0: number, r1: number, a0: number, a1: number, y: number, t: number, mat: Stuff, jeu = 0.008) {
  const n = Math.max(2, Math.ceil(((a1 - a0) * r1) / 0.45)), pts: [number, number][] = [], [g0, g1] = [jeu / Math.max(0.2, r0), jeu / r1];
  for (let i = 0; i <= n; i++) { const a = a0 + g1 + ((a1 - a0 - 2 * g1) * i) / n; pts.push([Math.cos(a) * (r1 - jeu), Math.sin(a) * (r1 - jeu)]); }
  for (let i = n; i >= 0; i--) { const a = a0 + g0 + ((a1 - a0 - 2 * g0) * i) / n; pts.push([Math.cos(a) * (r0 + jeu), Math.sin(a) * (r0 + jeu)]); }
  tole(s, pts, y, t, mat);
}
/** Coupe un contour par un cercle : un polygone de plus, côté après côté. */
function coupe(pts: [number, number][], r: number) {
  const N = 72;
  for (let k = 0; k < N && pts.length; k++) {
    const a = ((k + 0.5) / N) * 6.2832, [nx, nz] = [Math.cos(a), Math.sin(a)], d = r * Math.cos(Math.PI / N), out: [number, number][] = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], dp = p[0] * nx + p[1] * nz - d, dq = q[0] * nx + q[1] * nz - d;
      if (dp <= 0) out.push(p);
      if (dp * dq < 0) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    });
    pts = out;
  }
  return pts;
}

/** Les deux peaux : chez moi, la fonte brune et larmée ; chez lui, la vieille tôle peinte, plus claire. */
const MOI = ['#4a4c4a', '#434544', '#525350', '#474846'], LUI = ['#5d5548', '#554e43', '#665c4c', '#514c44'];
const LAITON = brass('#b0853f', 0.24), ACIER = bare('#7d766b', 0.62), POUTRE = plate('#4b3f34', 0.78, 0);

/** Le plancher et ses deux parvis, d'un seul tenant dans leur matière ; puis ce qui les porte. */
export function plancher() {
  const s = new Sculpt(), d = new Sculpt(), rng = seeded(77), bord = DISC - 0.3;
  const peau = (e: number, sale = 0): Stuff => (e < 0 ? cast(MOI[Math.floor(rng() * 4)], 0.42 + rng() * 0.2 + sale) : plate(LUI[Math.floor(rng() * 4)], 0.56 + rng() * 0.16 + sale));
  const clou = (x: number, z: number, y = 0.012, r = 0.027) => { if (Math.hypot(x, z) < bord - 0.05) bolt(s, [x, y, z], r); };
  /** Une tôle rectangulaire, coupée au bord du disque, boulonnée sur tout son tour. */
  const dalle = (e: number, x0: number, x1: number, z0: number, z1: number) => {
    const g = 0.007, pts = coupe([[x0 + g, z0 + g], [x1 - g, z0 + g], [x1 - g, z1 - g], [x0 + g, z1 - g]], bord - 0.006);
    if (pts.length < 3) return;
    const y = 0.004 + rng() * 0.009;
    // Aucune n'est restée d'aplomb.
    s.at([(x0 + x1) / 2, 0, (z0 + z1) / 2], [(rng() - 0.5) * 0.007, 0, (rng() - 0.5) * 0.009], () => tole(s, pts.map(([x, z]) => [x - (x0 + x1) / 2, z - (z0 + z1) / 2]), y, 0.05, peau(e)));
    const [nx, nz] = [Math.max(1, Math.round((x1 - x0) / 0.4)), Math.max(1, Math.round((z1 - z0) / 0.4))];
    for (const x of [x0 + 0.075, x1 - 0.075]) for (let i = 0; i <= nz; i++) clou(x, z0 + 0.075 + ((z1 - z0 - 0.15) * i) / nz);
    for (const z of [z0 + 0.075, z1 - 0.075]) for (let i = 1; i < nx; i++) clou(x0 + 0.075 + ((x1 - x0 - 0.15) * i) / nx, z);
  };
  // Chez moi, les tôles courent le long de la ligne ; chez lui, vers sa porte. On sait de quel côté on est sans rien d'écrit.
  for (let r = 0; r < 4; r++) for (let k = -3; k < 3; k++) { const z = k * 2.35 + (r % 2) * 1.1; dalle(-1, -0.145 - (r + 1) * 1.36, -0.145 - r * 1.36, z, z + 2.35); }
  for (let r = -4; r < 4; r++) for (let k = 0; k < 3; k++) { const x = 0.145 + k * 2.6 - (r & 1) * 1.2; dalle(1, Math.max(0.145, x), x + 2.6, r * 1.38, (r + 1) * 1.38); }
  // Deux pièces rapportées, posées de travers et soudées.
  for (const [e, x, z, w, l, a] of [[-1, -2.6, 2.5, 1.0, 0.75, 0.13], [1, 3.0, -2.35, 0.85, 1.25, -0.1], [1, 1.5, 3.75, 0.6, 0.7, 0.3]]) s.at([x, 0.03, z], [0, a, 0], () => {
    tole(s, [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]], 0, 0.02, { ...peau(e, 0.12), c: e < 0 ? '#5b4a3b' : '#59524a' });
    for (const i of [-1, 1]) for (const j of [-1, 0, 1]) bolt(s, [i * (w / 2 - 0.06), 0, j * (l / 2 - 0.06)], 0.022);
  });
  // La ligne du milieu : une barre de laiton d'un bord à l'autre, noyée dans deux cornières. Rien d'autre de brillant au sol.
  for (let i = 0; i < 6; i++) { const [a, b] = [i, i + 1].map((q) => -bord + 0.02 + ((2 * bord - 0.04) * q) / 6); s.box(0.19, 0.05, b - a - 0.006, LAITON, [0, 0.006, (a + b) / 2]); for (const q of [0.16, 0.84]) bolt(s, [0, 0.03, a + (b - a) * q], 0.026, [0, 0, 0], ACIER); }
  for (const e of [-1, 1]) s.box(0.045, 0.05, 2 * bord - 0.1, DARKS, [e * 0.122, 0, 0]);
  // La ceinture : une grosse virole boulonnée, qui déborde d'un doigt.
  for (let i = 0; i < 20; i++) {
    const [a, b] = [i, i + 1].map((q) => (q / 20) * 6.2832);
    arc(s, bord, DISC + 0.03, a, b, 0.03, 0.09, cast('#3f3831', 0.55 + rng() * 0.15), 0.005);
    for (const q of [0.1, 0.36, 0.64, 0.9]) { const w = a + (b - a) * q; bolt(s, [Math.cos(w) * (DISC - 0.13), 0.03, Math.sin(w) * (DISC - 0.13)], 0.042); }
  }
  // Les marches et le parvis, des deux côtés.
  for (const e of [1, -1]) s.at([0, 0, 0], [0, e > 0 ? 0 : Math.PI, 0], () => {
    STEPS.forEach((r, i) => {
      const r1 = (STEPS[i + 1] ?? r + 0.42 * M) + 0.12, y = (i + 1) * RISE, n = 5;
      for (let j = 0; j < n; j++) { const [a, b] = [j, j + 1].map((q) => -ANGLE + (2 * ANGLE * q) / n); arc(s, r + 0.04, r1, a, b, y, 0.07, peau(e, 0.05)); }
      // La contremarche, en retrait et noire ; le nez, une cornière que les semelles ont blanchie.
      for (let j = 0; j < n; j++) { const [a, b] = [j, j + 1].map((q) => -ANGLE + (2 * ANGLE * q) / n); arc(s, r + 0.1, r + 0.16, a, b, y - 0.06, RISE + 0.1, cast('#2b2622', 0.6)); arc(s, r, r + 0.075, a, b, y + 0.006, 0.085, ACIER, 0.004); }
      for (let j = 0; j < 14; j++) { const a = -ANGLE + (2 * ANGLE * (j + 0.5)) / 14; bolt(s, [Math.cos(a) * (r + 0.2), y, Math.sin(a) * (r + 0.2)], 0.026); }
    });
    // Le parvis : de grandes tôles qui vont de la dernière marche au mur.
    const r = STEPS[2] + 0.4 * M, n = 8, half = 4.5 * M;
    for (let j = 0; j < n; j++) {
      const [a, b] = [j, j + 1].map((q) => -ANGLE + (2 * ANGLE * q) / n), [za, zb] = [j, j + 1].map((q) => -half + (2 * half * q) / n), g = 0.008;
      const [p, q]: [number, number][] = [[Math.cos(a) * r, Math.sin(a) * r + g], [Math.cos(b) * r, Math.sin(b) * r - g]], xm = 9.1;
      const zz = (x: number, p: [number, number], z: number) => p[1] + ((z - p[1]) * (x - p[0])) / (WALL + 0.5 - p[0]);
      tole(s, [p, q, [xm - g, zz(xm, q, zb - g)], [xm - g, zz(xm, p, za + g)]], HAUT + rng() * 0.008, 0.07, peau(e));
      tole(s, [[xm + g, zz(xm, p, za + g)], [xm + g, zz(xm, q, zb - g)], [WALL + 0.5, zb - g], [WALL + 0.5, za + g]], HAUT + rng() * 0.008, 0.07, peau(e, 0.06));
      for (const f of [0.12, 0.38, 0.62, 0.88]) bolt(s, [xm + 0.09, HAUT, zz(xm, p, za) * (1 - f) + zz(xm, q, zb) * f], 0.026);
    }
  });
  for (const [x, z] of [[2.9, 4.02], [-3.0, -3.95]]) s.at([x, 0.034, z], [0, 0.1, 0], () => { s.box(1.0, 0.02, 0.62, DARKS, [0, -0.026, 0]); grating(s, -0.5, -0.31, 0.5, 0.31); });
  ossature(d, rng);
  const sol = matiere(), group = new THREE.Group();
  group.add(s.mesh(sol, 1), d.mesh(grit, 1));
  return group;
}

/** Ce qui porte le plancher, et ce qui l'entoure : longerons, consoles, garde-corps tordu, taquets. */
function ossature(s: Sculpt, rng: Rng) {
  s.loft([[-1.0, DISC * 0.6, DISC * 0.6], [-0.85, DISC * 0.78, DISC * 0.78], [-0.3, DISC * 0.985, DISC * 0.985], [-0.02, DISC, DISC]], cast('#26221f', 0.7), 40);
  for (const e of [-1, 1]) {
    // Un longeron en treillis d'une machine à l'autre : c'est lui qui tient tout, et l'on voit le sable filer au travers.
    const z = e * 7.0, [bas, haut] = [-1.75, -0.72];
    for (const y of [bas, haut]) { s.box(21.6, 0.05, 0.36, POUTRE, [0, y, z]); s.box(21.6, 0.26, 0.05, POUTRE, [0, y + (y > -1 ? -0.14 : 0.14), z]); }
    for (let i = 0; i < 14; i++) { const x = -10 + i * 1.54, up = i % 2 === 0; s.bar([x, up ? bas : haut, z], [x + 1.54, up ? haut : bas, z], 0.055, POUTRE, 0.055, 6); for (const y of [bas + 0.05, haut + 0.026]) bolt(s, [x, y, z + 0.1], 0.04); }
    // Les consoles qui en partent, sous la virole.
    for (const x of [-3.1, -1.55, 0, 1.55, 3.1]) {
      const zr = Math.sqrt(DISC ** 2 - x * x);
      s.box(0.16, 0.05, 7.2 - zr + 0.5, POUTRE, [x, -0.42, e * (zr + 7.2 - 0.5) / 2]); s.box(0.05, 0.3, 7.2 - zr + 0.5, POUTRE, [x, -0.58, e * (zr + 7.2 - 0.5) / 2]);
      for (const k of [0.25, 0.6]) bolt(s, [x, -0.395, e * (zr + (7.2 - zr) * k)], 0.035);
    }
    // Un bout de passerelle entre les consoles, il en manque la moitié.
    for (const [a, b] of e < 0 ? [[-1.45, 1.4]] : [[-3.0, -1.7], [1.7, 3.0]]) for (let i = 0; i < 3; i++) s.box(b - a, 0.035, 0.3, plate('#5a4a3a', 0.8), [(a + b) / 2 + (rng() - 0.5) * 0.12, -0.375, e * (6.0 + i * 0.34)], [0, (rng() - 0.5) * 0.05, 0]);
    // Le garde-corps : un tube plié là où l'on est passé par-dessus, un tronçon arraché remplacé par une chaîne.
    const n = 7, pied = (i: number): [number, number] => { const a = e * (1.571 + (i - (n - 1) / 2) * 0.195); return [Math.cos(a) * (DISC - 0.1), Math.sin(a) * (DISC - 0.1)]; };
    const tetes: V3[] = [];
    for (let i = 0; i < n; i++) {
      const [x, zz] = pied(i), plie = i === (e < 0 ? 4 : 2) ? 0.42 : 0.03 + rng() * 0.07, tete: V3 = [x * (1 + plie * 0.12) + (rng() - 0.5) * 0.1, 0.96 - plie * 0.45, zz * (1 + plie * 0.17)];
      tetes.push(tete);
      s.box(0.2, 0.025, 0.2, DARKS, [x, 0.045, zz], [0, -Math.atan2(zz, x), 0]);
      s.run([[x, 0.03, zz], [x + (tete[0] - x) * 0.2, 0.5, zz + (tete[2] - zz) * 0.25], tete], 0.034, plate('#4a3c33', 0.7), 8);
    }
    for (const [k, r] of [[1, 0.032], [0.52, 0.02]]) for (let i = 0; i < n - 1; i++) {
      const [p, q] = [tetes[i], tetes[i + 1]], at = (t: number, creux: number): V3 => { const [x0, z0] = pied(i), [x1, z1] = pied(i + 1), px = x0 + (p[0] - x0) * k, pz = z0 + (p[2] - z0) * k, qx = x1 + (q[0] - x1) * k, qz = z1 + (q[2] - z1) * k; return [px + (qx - px) * t, (p[1] + (q[1] - p[1]) * t) * k - creux, pz + (qz - pz) * t]; };
      if (i === (e < 0 ? 2 : 4)) { if (k === 1) { s.run([at(0, 0), at(0.16, 0.02), at(0.27, 0.16)], r, plate('#4a3c33', 0.7), 8); s.run(Array.from({ length: 7 }, (_, j) => at(j / 6, 0.05 + 0.34 * 4 * (j / 6) * (1 - j / 6))), 0.018, DARKS, 6); } continue; }
      s.run([at(0, 0), at(0.35, 0.03 * rng()), at(0.7, 0.05 * rng()), at(1, 0)], r, k === 1 ? cast('#5a5248', 0.45) : plate('#4a3c33', 0.7), 8);
    }
    // Les joues des marches : elles ferment le côté, et l'on y voit l'épaisseur.
    for (const o of [0, Math.PI]) {
      const a = o + (o ? -e : e) * (ANGLE + 0.012);
      s.at([0, 0, 0], [0, Math.PI / 2 - a, 0], () => {
        s.slab([[-0.75, DISC - 0.05], [0.2, DISC - 0.05], [0.24, DISC + 0.1], [HAUT + 0.12, STEPS[2] + 0.12], [HAUT + 0.12, STEPS[2] + 0.42 * M], [-0.75, STEPS[2] + 0.42 * M]], 0.09, plate('#53473a', 0.72));
        for (let i = 0; i < 4; i++) for (const y of [-0.05, -0.5]) bolt(s, [0.045, y, DISC + 0.25 + i * 0.52], 0.034, [0, 0, -Math.PI / 2]);
      });
      // Puis une rive jusqu'au mur, avec sa main courante.
      const [r0, k] = [STEPS[2] + 0.42 * M, o ? -1 : 1], p: V3 = [k * Math.cos(ANGLE) * r0, HAUT, e * Math.sin(ANGLE) * r0], q: V3 = [k * (WALL + 0.1), HAUT, e * 4.52 * M], l = Math.hypot(q[0] - p[0], q[2] - p[2]);
      s.at([(p[0] + q[0]) / 2, HAUT - 0.32, (p[2] + q[2]) / 2], [0, Math.atan2(q[0] - p[0], q[2] - p[2]), 0], () => { s.box(0.09, 0.85, l, plate('#53473a', 0.72, -0.3), [0, 0, 0]); s.box(0.2, 0.05, l, cast('#4a4037', 0.5), [0, 0.44, 0]); });
      const m = 5, haut: V3[] = [];
      for (let i = 0; i <= m; i++) { const t = i / m, x = p[0] + (q[0] - p[0]) * t, zz = p[2] + (q[2] - p[2]) * t, pen = (rng() - 0.3) * 0.12; haut.push([x, HAUT + 1.02, zz + e * pen]); s.run([[x, HAUT + 0.1, zz], [x, HAUT + 0.6, zz + e * pen * 0.4], haut[i]], 0.03, plate('#4a3c33', 0.7), 7); }
      s.run(haut, 0.03, cast('#5a5248', 0.45), 8);
      s.run(haut.map(([x, y, zz]): V3 => [x, y - 0.46, zz]), 0.018, plate('#4a3c33', 0.7), 6);
    }
  }
}
