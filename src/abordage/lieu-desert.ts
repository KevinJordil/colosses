import * as THREE from 'three';
import { groundUniforms, SAND as SABLE } from '../desert';
import { grind } from '../grain';
import { air, COMMON, DUST, OVERLAY, weathered } from '../materials';
import { Batch, IRON, matte, metal, placed, RUSTY, type V3 } from '../parts';
import { seeded } from '../random';
import { ROUE_X, ROUES } from './lieu-machine';
import { SAND } from './plan';

// Le désert qui défile. Les machines vont vers −z : c'est le sable qui avance vers +z, sous un maillage qui ne bouge pas.
// Un couloir plat entre des dunes ; plus loin, des carcasses et des poteaux passent dans la brume.

/** Mètres de sable passés depuis le début. */
const avance = { value: 0 };

/** Hauteur du sable, la même pour le dessin et pour les ombres. Le couloir reste plat : on y roule. */
const RELIEF = /* glsl */ `
  uniform float uAvance;
  float dune(vec2 p) {
    float loin = smoothstep(20.0, 120.0, p.x) + smoothstep(-26.0, -90.0, p.x);
    vec2 q = vec2(p.x, p.y - uAvance);
    float petit = (textureLod(uDetail, q * 0.011, 2.0).r - 0.5) * 0.9 * smoothstep(12.0, 26.0, abs(p.x)) + (textureLod(uDetail, q * 0.035 + 0.4, 2.0).r - 0.5) * 0.28;
    // Des crêtes vives, un versant long et un versant court.
    float n = textureLod(uDetail, q * vec2(0.0019, 0.0011) + 0.21, 3.0).r, m = textureLod(uDetail, q.yx * vec2(0.0034, 0.0047) + 0.63, 3.0).r;
    float crete = pow(1.0 - abs(2.0 * fract(n * 2.3 + m * 0.35) - 1.0), 1.35);
    return petit + loin * (crete * (7.0 + 9.0 * m) - 1.5);
  }`;

function sable() {
  grind();
  // Serré près de nous, large au loin : la même grille pour tout le désert.
  const [nx, nz] = [150, 190], g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.attributes.position, etire = (t: number, pres: number, loin: number) => t * pres + Math.sign(t) * Math.abs(t) ** 3 * loin;
  for (let i = 0; i < p.count; i++) { const [u, v] = [p.getX(i) * 2, p.getY(i) * 2]; p.setXYZ(i, 4 + etire(u, 46, u > 0 ? 640 : 60), 0, -etire(v, 60, 480)); }
  g.deleteAttribute('uv'); g.computeBoundingSphere();
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, groundUniforms, { uAvance: avance, uDetail: air.uDetail });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLp; uniform sampler2D uDetail;\n${RELIEF}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position.x, ${SAND.toFixed(2)} + dune(position.xz), position.z); vLp = transformed;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('uniform vec3 diffuse;', `uniform vec3 diffuse;\n${COMMON.replace('varying vec3 vLn;', '')}\n${SABLE}\n${RELIEF}`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec2 at = vec2(vLp.x, vLp.z - uAvance);
        float away = length(vViewPosition);
        // La pente, relue ici : le maillage est trop large pour la donner.
        float pas = 0.35 + away * 0.012;
        float h0 = dune(vLp.xz);
        vec2 pente = vec2(dune(vLp.xz + vec2(pas, 0.0)) - h0, dune(vLp.xz + vec2(0.0, pas)) - h0) / pas;
        vec2 rides;
        vec3 terre = duneAt(at, vec4(0.0, 0.25, 0.0, 0.0), length(pente), away, rides);
        rides *= 1.0 - smoothstep(60.0, 190.0, away) * 0.7;
        // Les ornières : les nôtres, toutes fraîches, derrière chaque roue ; et de vieilles pistes à côté.
        float use = texture2D(uDetail, at * 0.09).r;
        float voie = 0.0, creux = 0.0;
        { float d = abs(vLp.x - ${ROUE_X.toFixed(2)}); float apres = smoothstep(${(ROUES[0] - 0.3).toFixed(1)}, ${(ROUES[0] + 0.6).toFixed(1)}, vLp.z); voie = max(voie, (1.0 - smoothstep(0.4, 0.62, d + (use - 0.5) * 0.12)) * apres); creux += smoothstep(0.9, 0.55, d) * smoothstep(0.35, 0.5, d) * apres; }
        { float d = abs(vLp.x + 10.5); voie = max(voie, 1.0 - smoothstep(0.4, 0.62, d)); }
        if (away < 90.0) for (int i = 0; i < 4; i++) { float x = i == 0 ? 3.1 : i == 1 ? 17.6 : i == 2 ? 20.4 : 27.0; float d = abs(vLp.x - x - (textureLod(uDetail, vec2(float(i) * 0.3, at.y * 0.0021), 2.0).r - 0.5) * 7.0); voie = max(voie, (1.0 - smoothstep(0.28, 0.5, d + (use - 0.5) * 0.3)) * 0.6 * smoothstep(0.3, 0.55, use)); }
        float dent = smoothstep(0.35, 0.5, abs(fract(at.y / 0.46 + abs(fract(vLp.x * 0.9) - 0.5) * 0.7) - 0.5) * 2.0) * (1.0 - smoothstep(25.0, 60.0, away));
        terre *= 1.0 - voie * (0.2 + 0.24 * dent);
        rides = mix(rides, vec2(0.0, (dent - 0.5) * 0.9), voie * 0.75);
        terre *= 1.0 + creux * 0.18;
        // Le sable en l'air file au ras du sol, plus vite que nous.
        float file = texture2D(uDetail, vec2(vLp.x * 0.11 + sin(at.y * 0.05) * 0.1, (vLp.z - uAvance * 1.9) * 0.012)).r * 0.6 + texture2D(uDetail, vec2(vLp.x * 0.37, (vLp.z - uAvance * 2.3) * 0.03)).r * 0.4;
        terre = mix(terre, vec3(0.6, 0.45, 0.3), smoothstep(0.52, 0.72, file) * 0.34);
        // Sous le plancher et sous la machine, le ciel n'éclaire plus.
        float dessous = smoothstep(7.5, 4.5, length(vec2(vLp.x, vLp.z) * vec2(0.8, 1.0))) * 0.55;
        dessous = max(dessous, smoothstep(9.6, 11.2, vLp.x) * smoothstep(20.0, 17.0, vLp.x) * smoothstep(20.5, 18.5, abs(vLp.z)) * 0.75);
        diffuseColor.rgb = terre * (1.0 - dessous);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(normalize(vec3(-pente.x - rides.x * 0.7, 1.0, -pente.y - rides.y * 0.7)), 0.0)).xyz);');
  };
  const mesh = new THREE.Mesh(g, weathered(m, 'abordage-sable'));
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  return mesh;
}

/** Ce qui passe au loin : des formes basses, à demi ensevelies. Le haut de l'image reste calme. */
function lointains() {
  const rng = seeded(505), b = new Batch(rng), any = (n: number) => (rng() - 0.5) * 2 * n;
  const roche = [matte('#4a3427'), matte('#573e2e'), matte('#3f2d23')];
  // Une coque couchée, ouverte : la quille, les couples.
  const coque = (x: number, z: number, l: number, tour: number) => b.at(placed([x, SAND - 1.5, z], [0, tour, 0.24]), () => {
    b.box(1.6, 5, l, metal('#46352a', 0.9), [4.5, 2.2, 0], [0, 0, 0.16]); b.box(5, 1.2, l * 0.9, IRON, [1, 0.4, 0]);
    for (let i = 0; i < 11; i++) { const zz = (i / 10 - 0.5) * l * 0.94, h = 9 - Math.abs(i - 4) * 0.55 + any(0.6); b.beam([5, 3, zz], [2.6, h, zz + any(0.3)], 0.42, i % 3 ? RUSTY : IRON); if (i % 4 !== 1) b.beam([2.6, h, zz], [-1.5, h + 0.8, zz + any(0.5)], 0.34, RUSTY); }
    b.box(3.4, 4.4, 5, metal('#55483a', 0.85), [0, 5.2, -l * 0.33], [0.05, 0, 0.1]);
  });
  coque(74, -30, 46, 0.35); coque(150, 190, 60, -0.5);
  // Des poteaux de ligne penchés, un par un ; leurs fils sont tombés.
  for (let i = 0; i < 9; i++) { const [x, z] = [58 + any(5), -230 + i * 56 + any(6)]; b.at(placed([x, SAND - 1, z], [any(0.12), 0.2, any(0.16)]), () => { b.beam([0, 0, 0], [0, 10.5, 0], 0.34, matte('#33271f')); b.box(3.4, 0.26, 0.26, matte('#33271f'), [0, 9.4, 0]); if (i % 3) b.box(2.4, 0.22, 0.22, matte('#33271f'), [0, 8.3, 0]); b.beam([0, 5, 0], [2.6, 0, 0.4], 0.12, IRON); }); }
  // Des barres de roche, en marches.
  for (const [x, z, l, h] of [[118, -150, 60, 9], [205, 40, 110, 14], [130, 60, 34, 6], [240, -190, 90, 15], [96, 140, 30, 6], [62, 92, 12, 3], [46, -96, 9, 2.4]]) for (let i = 0; i < 7; i++) { const t = i / 6 - 0.5; b.wedge(l * 0.16 * (1 + rng()), h * (0.5 + 0.7 * Math.cos(t * 2.6) * (0.6 + 0.6 * rng())), l * (0.2 + 0.16 * rng()), 0.72, 0.8, roche[i % 3], [x + any(l * 0.08), SAND + h * 0.12, z + t * l], [any(0.06), any(0.5), any(0.06)]); }
  // Des ferrailles et des cailloux, près : c'est eux qui disent la vitesse.
  for (let i = 0; i < 150; i++) {
    const z = any(258), x = i % 4 ? 17 + rng() ** 1.6 * 60 : 4.4 + rng() * 4 - (rng() < 0.4 ? 4 : 0), k = 0.14 + rng() ** 3 * (x > 18 ? 1.1 : 0.3);
    if (i % 3) b.wedge(k * 2, k * 1.3, k * 1.6, 0.6, 0.6, roche[i % 3], [x, SAND + k * 0.2, z], [any(0.3), rng() * 6, any(0.3)]);
    else b.box(k * 2.6, 0.08, k * 1.7, RUSTY, [x, SAND + 0.05, z], [any(0.35), rng() * 6, any(0.35)] as V3);
  }
  return b.build();
}

/** La poussière des roues : une seule nappe de bouffées, tout se calcule dans la carte graphique. */
function poussiere() {
  const N = 230, carre = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4), o = new Float32Array(N * 3), rng = seeded(31);
  g.index = carre.index; g.setAttribute('position', carre.attributes.position);
  for (let i = 0; i < N; i++) {
    const roue = ROUES[i % 4], mienne = i % 9 === 8;
    a.set([rng(), rng(), rng(), rng()], i * 4);
    o.set(mienne ? [-9.6, SAND, (i & 1 ? 1 : -1) * (6 + rng() * 5)] : [ROUE_X - 0.35 + (rng() - 0.5) * 0.9, SAND, roue + 0.7], i * 3);
  }
  g.setAttribute('aSort', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aPied', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...air, uAvance: avance },
    vertexShader: /* glsl */ `
      ${DUST}
      uniform float uAvance; attribute vec4 aSort; attribute vec3 aPied;
      varying vec2 vQ; varying vec4 vVie; varying vec3 vVoile; varying float vClair; varying float vPied;
      void main() {
        // Une vie se compte en mètres de route : à l'arrêt, plus rien ne se lève.
        float trajet = 9.0 + 11.0 * aSort.y, t = fract(uAvance / trajet + aSort.x);
        float size = mix(0.28, 1.7 + aSort.z, sqrt(t));
        vec3 c = aPied + vec3((aSort.w - 0.5) * 1.6 * t - 0.8 * t, 0.12 + size * 0.42 + (0.5 + 1.1 * aSort.z) * sqrt(t), t * trajet * 0.8);
        vec4 mv = viewMatrix * vec4(c, 1.0);
        vec2 q = position.xy * vec2(1.35, 0.85);
        mv.xy += q * size;
        vQ = position.xy; vVie = vec4(t, aSort.w * 17.0, aSort.y * 3.1, 0.0);
        vPied = (c.y + q.y * size - aPied.y) / size;
        vec3 ray = c - cameraPosition;
        vVoile = throughDust(vec3(0.0), cameraPosition, ray);
        vClair = clamp(throughDust(vec3(1.0), cameraPosition, ray).g - vVoile.g, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      ${DUST}
      varying vec2 vQ; varying vec4 vVie; varying vec3 vVoile; varying float vClair; varying float vPied;
      void main() {
        float t = vVie.x;
        vec4 n = texture2D(uDetail, vQ * 0.13 + vVie.yz * 0.31 + vec2(0.0, -t * 0.12));
        vec4 f = texture2D(uDetail, vQ * 0.37 + vVie.zy * 0.17 + vec2(t * 0.1, 0.0));
        float r = length(vQ) + (n.r - 0.5) * 0.7 + (f.r - 0.5) * 0.3;
        float a = (1.0 - smoothstep(0.1, 0.95, r)) * (1.0 - smoothstep(0.7, 1.0, length(vQ)));
        a *= smoothstep(0.0, 0.05, t) * pow(1.0 - t, 1.3) * 0.5 * smoothstep(0.05, 0.6, vPied) * (0.5 + n.g);
        if (a < 0.004) discard;
        vec3 c = mix(vec3(0.42, 0.29, 0.18), vec3(0.86, 0.62, 0.4), clamp(0.5 + vQ.y * 0.5 + (f.g - 0.5) * 0.6, 0.0, 1.0));
        gl_FragColor = vec4((c * vClair + vVoile) * a, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.layers.set(OVERLAY);
  return mesh;
}

/** Tour du décor lointain, en mètres : au-delà de ce que l'image montre. */
const TOUR = 520;
export class Desert {
  readonly root = new THREE.Group();
  private loin: THREE.Group[];
  constructor() {
    const un = lointains();
    un.traverse((o) => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; });
    this.loin = [un, un.clone()];
    this.root.add(sable(), poussiere(), ...this.loin);
  }
  get route() { return avance.value; }
  roule(metres: number) {
    avance.value += metres;
    this.loin.forEach((g, i) => { g.position.z = (((avance.value + i * TOUR) % (TOUR * 2)) + TOUR * 2) % (TOUR * 2) - TOUR; g.visible = Math.abs(g.position.z) < TOUR; });
  }
}
