import * as THREE from 'three';
import { Sculpt } from '../crew/sculpt';
import { COMMON, weathered } from '../materials';
import { seeded } from '../random';
import type { Block } from './floor';

// La tôle du plancher : des plaques larmées soudées bout à bout, polies par les pas, tachées d'huile, brûlées, ensablées.
// Tout se calcule ici en mètres de bonhomme (1,70 m) : la larme garde la taille d'un pied, sur une petite machine comme sur une grande.

/** Points par mètre du relevé d'usure. */
const FINE = 10;
const masks = new Map<string, THREE.DataTexture>();

/** Où l'on a marché (R), renversé de l'huile (V), brûlé (B), et laissé du sable (A). */
function traces(long: number, deep: number, blocks: Block[], paths: [number, number][][]) {
  const key = `${long.toFixed(2)} ${deep.toFixed(2)}`;
  const known = masks.get(key);
  if (known) return known;
  const [w, h] = [Math.ceil(deep * FINE), Math.ceil(long * FINE)];
  const field = new Float32Array(w * h * 4);
  const bytes = new Uint8Array(w * h * 4);
  const texture = new THREE.DataTexture(bytes, w, h, THREE.RGBAFormat);
  // C'est long : par bouchées, et la tôle reste propre en attendant.
  Sculpt.later(function* () {
    const rng = seeded(4177);
    /** Une tache ronde aux bords mangés. */
    const splat = (channel: number, x: number, z: number, r: number, amount: number, ragged = 0.35) => {
      const phase = rng() * 9;
      const [cx, cz] = [(x + deep / 2) * FINE, (z + long / 2) * FINE];
      const reach = r * (1 + ragged) * FINE;
      for (let j = Math.max(0, Math.floor(cz - reach)); j < Math.min(h, cz + reach); j++) for (let i = Math.max(0, Math.floor(cx - reach)); i < Math.min(w, cx + reach); i++) {
        const [dx, dz] = [i + 0.5 - cx, j + 0.5 - cz];
        const a = Math.atan2(dz, dx);
        const edge = r * FINE * (1 + ragged * (Math.sin(a * 3 + phase) * 0.5 + Math.sin(a * 7 + phase * 2.3) * 0.3 + Math.sin(a * 2 - phase) * 0.2));
        const d = Math.hypot(dx, dz) / Math.max(edge, 0.5);
        const k = (j * w + i) * 4 + channel;
        field[k] = Math.max(field[k], amount * Math.max(0, Math.min(1, (1 - d) * 2.2)));
      }
    };
    // Les pas : d'une porte à une passerelle, toujours par le même chemin.
    for (const path of paths) for (let k = 1; k < path.length; k++) {
      const [[x0, z0], [x1, z1]] = [path[k - 1], path[k]];
      const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.22);
      for (let i = 0; i <= n; i++) yield, splat(0, x0 + ((x1 - x0) * i) / n + (rng() - 0.5) * 0.3, z0 + ((z1 - z0) * i) / n + (rng() - 0.5) * 0.3, 0.42 + rng() * 0.2, 0.55 + rng() * 0.45);
    }
    for (const o of blocks) {
      // Autour de chaque meuble le sable s'amasse, l'huile coule des fûts et de la vanne.
      for (let i = 0; i < 26; i++) {
        const s = rng() * 4;
        const [u, v] = s < 1 ? [-1, s * 2 - 1] : s < 2 ? [1, s * 2 - 3] : s < 3 ? [s * 2 - 5, -1] : [s * 2 - 7, 1];
        yield;
        splat(3, o.x + (u * o.w) / 2, o.z + (v * o.l) / 2, 0.1 + rng() * 0.22, 0.9);
      }
      if (o.kind === 'futs' || o.kind === 'vanne') for (let i = 0; i < 6; i++) splat(1, o.x + o.w * (0.3 + rng() * 0.8), o.z + (rng() - 0.5) * o.l * 1.2, 0.14 + rng() * 0.42, 0.6 + rng() * 0.4);
    }
    for (let i = 0; i < 16; i++, yield) splat(1, (rng() - 0.5) * deep, (rng() - 0.5) * long, 0.04 + rng() ** 3 * 0.5, 0.4 + rng() * 0.5);
    for (let i = 0; i < 40; i++) splat(1, (rng() - 0.5) * deep, (rng() - 0.5) * long, 0.03 + rng() * 0.05, 0.9, 0.1);
    for (let i = 0; i < 5; i++) {
      const [x, z] = [(rng() - 0.35) * deep * 0.9, (rng() - 0.5) * long * 0.9];
      const r = 0.45 + rng() * 0.75;
      yield;
      splat(2, x, z, r, 1, 0.3);
      for (let j = 0; j < 9; j++) { const a = rng() * 6.3, d = r * (0.8 + rng() * 0.9); splat(2, x + Math.cos(a) * d, z + Math.sin(a) * d, 0.08 + rng() * 0.16, 0.7); }
    }
    // Le vent pousse le sable contre la charnière.
    for (let i = 0; i < 90; i++, i % 8 || (yield)) splat(3, -deep / 2 + rng() ** 2 * 0.5, (rng() - 0.5) * long, 0.15 + rng() * 0.35, 0.5 + rng() * 0.5);
    yield;
    for (let i = 0; i < field.length; i++) bytes[i] = Math.min(1, field[i]) * 255;
    texture.needsUpdate = true;
  });
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  masks.set(key, texture);
  return texture;
}

const HEAD = /* glsl */ `
uniform vec3 diffuse;
${COMMON}
varying vec3 vSx; varying vec3 vSz; varying vec3 vSy;
uniform sampler2D uTrace; uniform vec4 uDeck; uniform vec3 uTeam;
float hash21(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.31); }
/** Une larme : hauteur, et sa pente. */
vec3 tear(vec2 p, float pitch) {
  vec2 cell = floor(p / pitch);
  vec2 q = p - (cell + 0.5) * pitch;
  float s = mod(cell.x + cell.y, 2.0) < 0.5 ? 0.7071 : -0.7071;
  vec2 u = vec2(0.7071 * q.x + s * q.y, -s * q.x + 0.7071 * q.y);
  vec2 k = 1.0 / vec2(pitch * 0.62, pitch * 0.17);
  vec2 e = u * k;
  // Deux arcs qui se coupent : pointue aux deux bouts.
  float d = abs(e.y) + e.x * e.x;
  float h = 1.0 - smoothstep(0.55, 1.05, d);
  float slope = -smoothstep(0.55, 0.7, d) * (1.0 - smoothstep(0.92, 1.05, d));
  vec2 g = vec2(2.0 * e.x * k.x, sign(e.y) * k.y) * slope * 0.0022 * 2.0;
  return vec3(h, 0.7071 * g.x - s * g.y, s * g.x + 0.7071 * g.y);
}`;

const COLOR = /* glsl */ `#include <color_fragment>
  // uDeck = (profondeur, longueur, mètres du monde par mètre de bonhomme, graine)
  vec2 p = vLp.xz;
  float px = max(length(dFdx(p)), length(dFdy(p)));
  vec4 trace = texture2D(uTrace, p / uDeck.xy + 0.5);
  vec4 broad = texture2D(uDetail, p * 0.043 + uDeck.w);
  vec4 mid = texture2D(uDetail, p * 0.29 + 0.37 + uDeck.w);
  vec4 fine = uPlain > 0.5 ? mid : texture2D(uDetail, p * 1.37 + 0.11);
  vec4 tiny = uPlain > 0.5 ? mid : texture2D(uDetail, p * 6.1 + 0.53);

  // --- Les plaques : des bandes en travers, décalées comme des briques
  float wide = uDeck.x / 5.0, longish = 2.75;
  float band = floor((p.x + uDeck.x * 0.5) / wide);
  float slide = hash21(vec2(band, uDeck.w * 17.0 + 3.0)) * longish;
  float rank = floor((p.y + slide) / longish);
  vec2 inside = vec2(p.x + uDeck.x * 0.5 - band * wide, p.y + slide - rank * longish);
  vec2 away = min(inside, vec2(wide, longish) - inside);
  float gap = min(away.x, away.y);
  float id = hash21(vec2(band * 3.0 + 1.0, rank + uDeck.w * 9.0)), id2 = hash21(vec2(rank + 5.0, band * 7.0 + 2.0));
  bool plain = id < 0.2;
  vec2 g = (vec2(id, id2) - 0.5) * 0.03;

  // --- Le relief
  float pitch = 0.058;
  float seen = 1.0 - smoothstep(0.16, 0.5, px / pitch);
  vec3 lens = plain || seen <= 0.0 ? vec3(0.0) : tear(id2 > 0.5 ? p : p.yx, pitch);
  if (id2 <= 0.5) lens = lens.xzy;
  float walked = clamp(trace.r * (0.55 + 0.75 * mid.r) + smoothstep(0.55, 0.75, broad.g) * 0.2, 0.0, 1.0);
  float weld = 1.0 - smoothstep(0.004, 0.011 + px * 0.6, abs(gap - 0.004));
  float along = away.x < away.y ? p.y : p.x;
  float bead = weld * (0.75 + 0.25 * sin(along * 520.0 + sin(along * 90.0) * 2.0) * (1.0 - smoothstep(0.002, 0.006, px)));
  float near = 1.0 - smoothstep(0.01, 0.075, gap);
  // Rivets sur les plaques de réparation.
  float rivet = 0.0;
  if (plain) {
    float line = away.x < away.y ? p.y : p.x;
    vec2 r = vec2((fract(line / 0.13) - 0.5) * 0.13, gap - 0.055);
    float d = length(r) / 0.017;
    rivet = (1.0 - smoothstep(0.8, 1.05, d)) * (1.0 - smoothstep(0.01, 0.04, px));
    vec2 w = away.x < away.y ? vec2((inside.x < wide * 0.5 ? r.y : -r.y), r.x) : vec2(r.x, (inside.y < longish * 0.5 ? r.y : -r.y));
    g -= w / 0.017 * rivet * 0.75;
  }
  lens *= seen * (1.0 - bead) * step(0.014, gap);
  g += lens.yz * (1.0 - 0.35 * walked);

  // --- La couleur : de l'acier sombre, rouillé où l'on ne passe pas
  float decay = mid.r * 0.5 + fine.r * 0.24 + broad.r * 0.26 + (id - 0.5) * 0.2 + near * 0.05 - walked * 0.2;
  float soft = 0.02 + fwidth(decay) * 0.7;
  float rusty = smoothstep(0.5 - soft, 0.56 + soft, decay);
  float eaten = smoothstep(0.62, 0.86, decay + (fine.a - 0.5) * 0.2);
  vec3 steel = vec3(0.105, 0.1, 0.096) * (0.75 + 0.5 * id2) * (0.7 + 0.45 * fine.g + 0.25 * mid.g);
  vec3 rust = mix(vec3(0.04, 0.02, 0.014), vec3(0.15, 0.066, 0.031), smoothstep(0.25, 0.8, fine.a * 0.4 + fine.g * 0.35 + mid.a * 0.25));
  rust = mix(rust, vec3(0.23, 0.115, 0.055), smoothstep(0.6, 0.8, fine.r * 0.6 + tiny.g * 0.4) * 0.5);
  vec3 coat = mix(steel, rust, rusty * 0.9);
  float metal = mix(0.8, 0.12, rusty);
  float rough = mix(0.52 + 0.2 * (mid.g - 0.4), 0.9, rusty);
  float tall = fine.g * 0.0012 + eaten * (fine.a - 0.5) * 0.003;

  // La peinture du bord, au ras du vide : il en reste la moitié.
  float brink = min(uDeck.x * 0.5 - p.x, uDeck.y * 0.5 - abs(p.y));
  float stripe = 1.0 - smoothstep(0.29, 0.3 + px, brink);
  float chip = mid.r * 0.45 + fine.r * 0.35 + broad.a * 0.2 + walked * 0.32 + near * 0.1;
  float kept = stripe * (1.0 - smoothstep(0.5 - soft, 0.53 + soft, chip));
  coat = mix(coat, uTeam * (0.62 + 0.4 * fine.g + 0.25 * mid.g), kept * 0.92);
  metal *= 1.0 - kept;
  rough = mix(rough, 0.62, kept);

  // Polie par les semelles : d'abord la tête des larmes.
  float shine = clamp(walked * (0.25 + 1.0 * lens.x + 0.25 * (1.0 - seen)) + tiny.b * 0.35 * (0.3 + walked) + rivet * 0.3 + lens.x * 0.14, 0.0, 1.0);
  coat = mix(coat, vec3(0.31, 0.3, 0.285) * (0.75 + 0.4 * tiny.g), shine * 0.85);
  metal = mix(metal, 0.96, shine * 0.9);
  rough = mix(rough, 0.36 + 0.14 * tiny.g, shine * 0.85);

  // Les soudures : un cordon gris, l'acier bleui et la rouille tout autour.
  coat = mix(coat, mix(rust * 0.9, vec3(0.05, 0.052, 0.075), step(0.55, id2)), near * 0.5);
  coat = mix(coat, vec3(0.15, 0.143, 0.135) * (0.6 + 0.6 * bead), weld * 0.8);
  coat *= 1.0 - 0.45 * smoothstep(0.02, 0.012, gap) * (1.0 - weld);

  // Le feu : la suie au milieu, l'acier bleui au bord.
  float fire = trace.b + (mid.r - 0.5) * 0.35 * step(0.01, trace.b);
  float soot = smoothstep(0.3, 0.8, fire);
  coat = mix(coat, coat * vec3(0.55, 0.5, 0.72) + vec3(0.012, 0.01, 0.02), smoothstep(0.05, 0.3, fire) * (1.0 - soot) * 0.7);
  coat = mix(coat, vec3(0.014, 0.0125, 0.0115) + lens.x * 0.012, soot * 0.93);
  metal *= 1.0 - 0.85 * soot;
  rough = mix(rough, 0.84, soot);

  // Le sable : dans les creux, le long des soudures, contre les meubles.
  float drift = trace.a * 0.62 + mid.g * 0.3 + fine.r * 0.24 + broad.g * 0.2 + near * 0.14 - walked * 0.3;
  float sandy = smoothstep(0.5, 0.78, drift);
  float cover = sandy * mix(1.0, 0.3, lens.x * (1.0 - smoothstep(0.7, 1.1, drift)));
  float veil = clamp(cover * 0.95 + 0.1 + 0.12 * mid.g, 0.0, 1.0);
  coat = mix(coat, vec3(0.3, 0.2, 0.12) * (0.62 + 0.5 * tiny.g + 0.2 * fine.g), veil);
  metal *= 1.0 - veil;
  rough = mix(rough, 0.96, veil);
  g *= 1.0 - 0.75 * cover;
  tall = mix(tall, tiny.g * 0.003 + mid.g * 0.02, cover);

  // L'huile, par-dessus tout : elle noircit, comble les creux, et renvoie le ciel.
  float spill = trace.g + (mid.r - 0.5) * 0.3 * step(0.01, trace.g);
  float wet = smoothstep(0.42, 0.62, spill), damp = smoothstep(0.08, 0.5, spill);
  coat *= mix(vec3(1.0), vec3(0.34, 0.3, 0.27), damp * 0.85);
  rough = mix(mix(rough, 0.55, damp * 0.6), 0.14 + 0.12 * fine.g, wet * 0.9);
  metal *= 1.0 - 0.7 * wet;
  g *= 1.0 - 0.5 * wet;
  tall *= 1.0 - wet;
  // Les tôles ont gondolé sous le soleil et les coups : le reflet ondule.
  if (uPlain < 0.5) {
    const float E = 0.05;
    vec2 a = p * 0.19 + 0.7 + uDeck.w, b = p * 0.63 + 0.2;
    float h0 = texture2D(uDetail, a).r * 0.05 + texture2D(uDetail, b).r * 0.012;
    g += vec2(texture2D(uDetail, a + vec2(E * 0.19, 0.0)).r * 0.05 + texture2D(uDetail, b + vec2(E * 0.63, 0.0)).r * 0.012 - h0, texture2D(uDetail, a + vec2(0.0, E * 0.19)).r * 0.05 + texture2D(uDetail, b + vec2(0.0, E * 0.63)).r * 0.012 - h0) / E * (1.0 - cover);
  }
  // De loin, les larmes et les bosses tiennent dans un pixel : ce qu'elles dispersaient, c'est la rugosité qui doit le disperser.
  // Sans ça, la tôle devient un miroir et le soleil la brûle.
  float lost = smoothstep(0.012, 0.05, px);
  rough = mix(rough, max(rough, 0.78 + 0.14 * mid.g), lost * (1.0 - 0.4 * wet));
  metal *= 1.0 - 0.72 * lost;
  coat *= 1.0 - 0.18 * lost;
  // Un creux entre deux larmes voit moins de ciel.
  float open = 1.0 - (1.0 - lens.x) * seen * (plain ? 0.0 : 0.16) - 0.3 * near * (1.0 - weld) * step(px, 0.02);
  diffuseColor.rgb = coat * open;`;

/** La matière d'un plancher, ses taches et sa couleur. Une géométrie plate suffit : tout le relief est dans la lumière. */
export function plating(long: number, deep: number, scale: number, team: THREE.Color, seed: number, blocks: Block[], paths: [number, number][][]) {
  const m = new THREE.MeshStandardMaterial();
  const mine = {
    uTrace: { value: traces(long, deep, blocks, paths) },
    uDeck: { value: new THREE.Vector4(deep, long, scale, seed) },
    uTeam: { value: team },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mine);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn; varying vec3 vSx; varying vec3 vSz; varying vec3 vSy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLp = position; vLn = normal; vSx = normalMatrix * vec3(1.0, 0.0, 0.0); vSz = normalMatrix * vec3(0.0, 0.0, 1.0); vSy = normalMatrix * vec3(0.0, 1.0, 0.0);');
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform vec3 diffuse;', HEAD)
      .replace('#include <color_fragment>', COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(metal, 0.0, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normalize(vSy) - normalize(vSx) * g.x - normalize(vSz) * g.y);
        if (uPlain < 0.5) normal = bumped(-vViewPosition, normal, tall * uDeck.z, 1.0 - smoothstep(0.006, 0.05, px));`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= open;\nreflectedLight.indirectSpecular *= open * open;');
  };
  return weathered(m, 'pont-larme');
}

/** Le dessus du plancher, troué là où il y a un caillebotis. `holes` : [x0, z0, x1, z1]. */
export function sheet(long: number, deep: number, holes: [number, number, number, number][]) {
  const cuts = (lo: number, hi: number, at: number[]) => [lo, ...at.filter((v) => v > lo && v < hi), hi].sort((a, b) => a - b);
  const xs = cuts(-deep / 2, deep / 2, holes.flatMap((h) => [h[0], h[2]]));
  const zs = cuts(-long / 2, long / 2, holes.flatMap((h) => [h[1], h[3]]));
  const out: number[] = [];
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const [x0, x1, z0, z1] = [xs[i - 1], xs[i], zs[j - 1], zs[j]];
    const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    if (holes.some((h) => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3])) continue;
    out.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(out.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geo;
}
