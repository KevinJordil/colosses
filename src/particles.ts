import * as THREE from 'three';
import { air, DUST, OVERLAY, WIND } from './materials';
import { seeded } from './random';
import { heightAt } from './relief';

/** Fumée, poussière qui rampe, flamme, étincelle, éclair de bouche, boule de feu qui se change en suie. */
const SMOKE = 0, SAND = 1, FLAME = 2, SPARK = 3, FLASH = 4, BALL = 5;

interface Particle {
  p: THREE.Vector3;
  v: THREE.Vector3;
  color: THREE.Color;
  /** Poussière : le sens où elle s'étire, et de combien. */
  along: THREE.Vector3;
  size: number;
  grow: number;
  opacity: number;
  gravity: number;
  spin: number;
  seed: number;
  kind: number;
  /** Hauteur du sable sous elle, relevée au départ. */
  ground: number;
  age: number;
  life: number;
  live: boolean;
  /** Distance à l'œil : on dessine du plus loin au plus près. */
  far: number;
}

export interface Puff {
  color: string;
  power?: number;
  size: number;
  grow?: number;
  opacity?: number;
  /** 0 : fumée ou poussière, 1 : lumière (étincelles, flammes). */
  heat?: number;
  gravity?: number;
  life: number;
  /** Une boule d'explosion : le feu rentre dans les plis et la suie gagne. */
  ball?: boolean;
  /** Hauteur d'un plancher, au-dessus du sable : elle s'y pose sans y dessiner un trait. */
  floor?: number;
  /** Poussière ou fumée laissée par une course : le sens et la force de l'étirement, en x, z, et y s'il monte. */
  along?: [number, number, number?];
}

const TILE = 256;
/**
 * Quatre volutes, sculptées une fois : un tas de boules fondues ensemble, vues de face, puis rongées au bord.
 * R, V : pente de la surface. B : creux où la lumière entre mal. A : épaisseur.
 */
function volutes() {
  const side = TILE * 2;
  const data = new Uint8Array(side * side * 4);
  const rng = seeded(1861);
  const cells = Float32Array.from({ length: 64 * 64 }, () => rng());
  const grain = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
    const c = (a: number, b: number) => cells[((b & 63) << 6) | (a & 63)];
    return (c(i, j) * (1 - u) + c(i + 1, j) * u) * (1 - v) + (c(i, j + 1) * (1 - u) + c(i + 1, j + 1) * u) * v;
  };
  const cloud = (x: number, y: number) => grain(x, y) * 0.5 + grain(x * 2.1 + 9, y * 2.1) * 0.27 + grain(x * 4.3, y * 4.3 + 5) * 0.15 + grain(x * 8.9 + 3, y * 8.9) * 0.08;
  for (let tile = 0; tile < 4; tile++) {
    const high = new Float32Array(TILE * TILE);
    const balls = Array.from({ length: 58 }, (_, i) => {
      const a = i * 2.39996 + rng();
      const d = Math.sqrt(i / 58) * 0.6 * (0.8 + rng() * 0.3);
      return { x: Math.cos(a) * d, y: Math.sin(a) * d, z: (rng() - 0.35) * 0.3 * (1 - d), r: (0.15 + rng() ** 2 * 0.27) * (1.12 - d * 0.75) };
    });
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      // Le bruit tord la grille : les boules ne sont plus rondes.
      const [u, v] = [(x + 0.5) / TILE * 2 - 1, (y + 0.5) / TILE * 2 - 1];
      const px = u + (cloud(u * 5 + tile * 11, v * 5 + 3) - 0.5) * 0.26;
      const py = v + (cloud(u * 5 + 31, v * 5 + tile * 7) - 0.5) * 0.26;
      let top = 0;
      for (const b of balls) {
        const [dx, dy] = [px - b.x, py - b.y];
        const q = b.r * b.r - dx * dx - dy * dy;
        if (q <= 0) continue;
        const z = b.z + 0.22 + Math.sqrt(q);
        // Un maximum adouci : les creux restent nets sans devenir des traits.
        const k = Math.max(0, 0.05 - Math.abs(top - z)) / 0.05;
        top = Math.max(top, z) + k * k * 0.0125;
      }
      high[y * TILE + x] = top * (0.84 + 0.32 * cloud(u * 5 + 5, v * 5 + tile * 3)) * Math.min(1, Math.max(0, (0.985 - Math.hypot(u, v)) * 7));
    }
    const at = (x: number, y: number) => high[Math.min(TILE - 1, Math.max(0, y)) * TILE + Math.min(TILE - 1, Math.max(0, x))];
    // Moyenne large, pour savoir ce qui est en creux.
    const soft = new Float32Array(TILE * TILE);
    const row = new Float32Array(TILE * TILE);
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) for (let k = -4; k <= 4; k++) row[y * TILE + x] += at(x + k * 3, y) / 9;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) for (let k = -4; k <= 4; k++) soft[y * TILE + x] += row[Math.min(TILE - 1, Math.max(0, y + k * 3)) * TILE + x] / 9;
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const h = at(x, y);
      const [gx, gy] = [(at(x + 3, y) - at(x - 3, y)) * 14, (at(x, y + 3) - at(x, y - 3)) * 14];
      const n = Math.hypot(gx, gy, 1);
      const o = ((y + (tile >> 1) * TILE) * side + x + (tile & 1) * TILE) * 4;
      data[o] = (-gx / n) * 127 + 128;
      data[o + 1] = (-gy / n) * 127 + 128;
      data[o + 2] = Math.min(255, Math.max(0, 150 + (h - soft[y * TILE + x]) * 1100));
      data[o + 3] = Math.min(255, h * 430);
    }
  }
  const map = new THREE.DataTexture(data, side, side, THREE.RGBAFormat);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}
let atlas: THREE.DataTexture | null = null;

/** La lumière du moment, lue dans la scène : la fumée est éclairée par le même soleil que le reste. */
const light = { uGlare: { value: new THREE.Color(1.2, 0.62, 0.3) }, uAbove: { value: new THREE.Color(0.3, 0.25, 0.2) }, uBelow: { value: new THREE.Color(0.16, 0.1, 0.06) } };
const SKYWARD = new THREE.Color(0.22, 0.26, 0.31);
const SANDWARD = new THREE.Color(0.3, 0.21, 0.13);
function gauge(scene: THREE.Scene) {
  for (const o of scene.children) {
    if (o instanceof THREE.DirectionalLight && o.castShadow) light.uGlare.value.copy(o.color).multiplyScalar(o.intensity / Math.PI);
    else if (o instanceof THREE.HemisphereLight) {
      // Le ciel et le sable éclairé comptent plus que cette lampe-là : ils sont dans les reflets, qu'on ne lit pas ici.
      light.uAbove.value.copy(o.color).multiplyScalar(o.intensity / Math.PI).add(SKYWARD);
      light.uBelow.value.copy(o.groundColor).multiplyScalar(o.intensity / Math.PI).add(SANDWARD);
    }
  }
}

const VARYINGS = /* glsl */ `
  varying vec2 vUv; varying vec3 vColor; varying vec4 vLife; varying vec3 vVeil; varying float vClear;
  varying vec3 vSunView; varying vec3 vUpView; varying vec3 vEye; varying float vAlpha; varying float vAbove; varying vec2 vTurn;`;

/** Ce que font toutes les bouffées, une fois leur centre, leur taille et leur âge connus. */
const PLACE = /* glsl */ `
  void settle(vec3 at, vec2 off, float size, float ground) {
    vec4 mv = viewMatrix * vec4(at, 1.0);
    vUpView = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
    vSunView = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
    mv.xy += off;
    vEye = mv.xyz;
    vAbove = (at.y + dot(vUpView.xy, off) - ground) / max(size, 0.01);
    // Le voile de poussière du désert, mesuré au centre de la bouffée : deux couleurs suffisent à le connaître.
    vec3 ray = at - cameraPosition;
    vVeil = throughDust(vec3(0.0), cameraPosition, ray);
    vClear = clamp(throughDust(vec3(1.0), cameraPosition, ray).g - vVeil.g, 0.0, 1.0);
    // Trop près de l'œil, elle s'efface au lieu de boucher l'écran.
    vAlpha *= smoothstep(0.25, 1.1, length(mv.xyz) / max(size, 0.6));
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D map; uniform vec3 uGlare; uniform vec3 uAbove; uniform vec3 uBelow;
  ${DUST}
  ${VARYINGS}
  void main() {
    float t = vLife.x;
    float seed = vLife.y;
    int kind = int(vLife.z + 0.5);
    vec2 q = vUv * 2.0 - 1.0;
    vec3 rgb = vec3(0.0);
    float cover = 0.0;
    if (kind == ${SPARK}) {
      // Une tête blanche, une traîne qui rougit.
      float along = vUv.y;
      float thin = 1.0 - smoothstep(0.1, 1.0, abs(q.x) / (0.25 + 0.75 * along));
      float a = thin * smoothstep(0.0, 0.85, along) * (1.0 - smoothstep(0.93, 1.0, along)) * vAlpha;
      vec3 hot = mix(vColor, vec3(dot(vColor, vec3(0.4))), 0.45 * along * along);
      rgb = mix(hot, vColor * vec3(1.0, 0.5, 0.25), t) * mix(0.35, 1.0, along) * a * vClear;
      if (a < 0.004) discard;
    } else if (kind == ${FLASH}) {
      float r = length(q);
      float a = atan(q.y, q.x);
      float jag = uPlain > 0.5 ? 0.5 : texture2D(uDetail, vec2(cos(a), sin(a)) * 0.11 + seed * 3.7).g;
      float reach = 0.3 + 0.7 * jag;
      float star = pow(max(0.0, 1.0 - r / reach), 2.4);
      float core = exp(-r * r * 26.0);
      float a2 = (star * 0.8 + core) * vAlpha;
      if (a2 < 0.004) discard;
      rgb = mix(vColor * vec3(1.0, 0.55, 0.28), mix(vColor, vec3(dot(vColor, vec3(0.42))), 0.5), core) * a2 * vClear;
    } else {
      vec4 n = vec4(0.5);
      vec2 uv = vUv;
      if (uPlain < 0.5) {
        n = texture2D(uDetail, vUv * 0.17 + seed * 7.31 + vec2(t * 0.05, -t * 0.11));
        uv += (n.ra - 0.5) * (0.05 + 0.1 * t);
      }
      float tile = floor(seed * 3.999);
      vec4 s = texture2D(map, (vec2(mod(tile, 2.0), floor(tile * 0.5)) + clamp(uv, 0.006, 0.994)) * 0.5);
      float thick = s.a * (0.5 + 0.65 * n.r + 0.35 * n.a);
      // Tout s'éteint dans le cercle inscrit, mesuré avant les remous : le bord du carré ne se voit jamais, même grossi ou tourné.
      float hem = 1.0 - smoothstep(0.42 + 0.4 * n.g, 0.96, length(q));
      if (hem < 0.004) discard;
      if (kind == ${BALL}) {
        // Tout brûle d'abord ; puis la suie gagne sur les bosses et le feu ne luit plus que dans les plis.
        // Du remous fin dans le feu : sans lui, chaque bouffée fait un pétale lisse.
        vec4 m = vec4(0.5);
        if (uPlain < 0.5) m = texture2D(uDetail, uv * 0.62 + seed * 5.7 + vec2(-t * 0.12, -t * 0.3));
        float churn = (m.r - 0.5) + (m.g - 0.5) * 0.7;
        thick *= 1.0 + churn * 1.1;
        thick *= 1.0 - smoothstep(0.55, 1.05, length(q) - churn * 0.35);
        float body = smoothstep(0.02 + t * 0.35, 0.7 + t * 0.25, thick) * vAlpha * hem * smoothstep(-0.12, 0.3, vAbove);
        if (body < 0.004) discard;
        float heat = clamp(1.15 + 0.4 * uPlain - t * (0.7 + 2.6 * s.b * (0.4 + n.r)) + (n.a - 0.5) * 0.6 + churn * 1.25 - (1.0 - s.b) * 0.5 - 0.72 * (1.0 - smoothstep(0.08, 0.9, thick)), 0.0, 1.0);
        vec2 g = s.rg * 2.0 - 1.0;
        vec3 N = normalize(vec3(g.x * vTurn.x - g.y * vTurn.y, g.x * vTurn.y + g.y * vTurn.x, 0.5));
        vec3 soot = vColor * (uGlare * smoothstep(-0.4, 1.0, dot(N, vSunView)) * 0.6 + uAbove) * mix(0.3, 1.0, s.b);
        vec3 fire = mix(vec3(0.5, 0.05, 0.008), vec3(2.1, 0.62, 0.09), smoothstep(0.15, 0.65, heat));
        fire = mix(fire, vec3(3.0, 1.25, 0.24), smoothstep(0.55, 0.85, heat));
        fire = mix(fire, vec3(4.2, 2.6, 1.0), smoothstep(0.86, 1.0, heat));
        rgb = (mix(soot, fire, smoothstep(0.1, 0.45, heat)) * vClear + vVeil) * body;
        cover = body;
      } else if (kind == ${FLAME}) {
        // Le feu se ronge en montant : des langues, puis des lambeaux.
        float lick = 0.5;
        if (uPlain < 0.5) lick = texture2D(uDetail, vec2(vUv.x * 0.5, vUv.y * 0.19 - t * 0.2) + seed * 3.3).r * 0.62 + texture2D(uDetail, vec2(vUv.x * 0.9, vUv.y * 0.34 - t * 0.35) + seed * 1.7).g * 0.38;
        float core = max(0.0, 1.0 - dot(q, q));
        thick = core * smoothstep(0.24, 0.72, lick + 0.12 * core) * (0.6 + 0.6 * s.a);
        float body = smoothstep(0.02 + t * 0.3, 0.42 + t * 0.35, thick) * hem;
        if (body * vAlpha < 0.004) discard;
        float heat = clamp(thick * (1.55 - t * 1.15), 0.0, 1.0);
        // Rouge sombre au bord, orange, puis jaune au cœur ; à peine transparent, sinon dix flammes font une tache blanche.
        float force = max(vColor.r, max(vColor.g, vColor.b));
        vec3 fire = mix(vec3(0.5, 0.035, 0.004), vec3(1.5, 0.33, 0.03), smoothstep(0.06, 0.42, heat));
        fire = mix(fire, vec3(2.3, 1.05, 0.22), smoothstep(0.45, 0.95, heat));
        cover = body * vAlpha;
        rgb = (fire * (0.35 + force * 0.27) * vClear + vVeil) * cover;
        cover *= 0.6;
      } else {
        // Le bord s'effiloche : pas de contour, et jamais deux bouffées aussi denses.
        float rim = 1.0 - smoothstep(mix(0.26, 0.02, smoothstep(0.1, 0.6, t)), 1.0, length(q) + (n.g - 0.5) * 0.62 + (n.r - 0.5) * 0.5);
        // Étirée en panache, elle n'a presque plus de dessin à elle : un flou sans bord, que ses voisines complètent.
        float strung = kind == 0 ? vLife.w : 0.0;
        float blur = exp(-3.6 * dot(q, q));
        rim = mix(rim, blur, strung);
        thick = mix(thick, blur * (0.55 + 0.5 * n.r), 0.85 * strung);
        thick *= mix(0.25, 1.0, rim);
        float eat = mix(0.0, 0.34, t * t);
        float a = smoothstep(eat, eat + 0.72, thick) * vAlpha * mix(0.62 + 0.5 * fract(seed * 13.7), 0.85, strung) * mix(0.4, 1.0, rim);
        a *= 1.5 - 0.5 * a;
        // Elle se pose sur le sable sans y dessiner un trait.
        a *= smoothstep(-0.1, 0.55, vAbove) * hem;
        // Un panache étiré est une seule matière : ses déchirures tiennent à l'air, pas à chaque bouffée. Sinon on compte les ronds.
        if (strung > 0.01 && uPlain < 0.5) {
          vec3 air = cameraPosition + (vec4(vEye, 0.0) * viewMatrix).xyz;
          vec4 rip = texture2D(uDetail, vec2(air.x * 0.8 + air.z * 0.6, air.y * 1.3) * 0.03 - vec2(uTime * 0.012, uTime * 0.02));
          a *= mix(1.0, smoothstep(0.22 + 0.3 * t, 0.6 + 0.12 * t, rip.r * 0.6 + rip.g * 0.4) * 1.25, strung * smoothstep(0.0, 0.35, t));
        }
        if (a < 0.004) discard;
        // La vapeur et la poudre laissent passer le jour : relief très doux. La suie, elle, l'arrête.
        float pale = smoothstep(0.08, 0.45, vColor.g);
        vec2 g = (s.rg * 2.0 - 1.0) * (1.0 - 0.35 * t) * (1.0 - 0.62 * pale) * (1.0 - 0.6 * strung);
        float nook = mix(s.b, 0.72, max(0.6 * pale, 0.7 * strung));
        vec3 N = normalize(vec3(g.x * vTurn.x - g.y * vTurn.y, g.x * vTurn.y + g.y * vTurn.x, 0.5));
        // Un nuage n'a pas d'ombre franche : la lumière y rentre et en ressort.
        float lit = dot(N, vSunView);
        float direct = smoothstep(-0.4, 0.95, lit) * mix(0.14, 1.0, nook * nook) * 0.8;
        float through = pow(max(dot(normalize(vEye), vSunView), 0.0), 6.0) * (1.0 - a) * 0.8;
        vec3 ambient = mix(uBelow, uAbove, dot(N, vUpView) * 0.5 + 0.5) * mix(0.5, 1.1, nook);
        // La suie qui se dilue s'éclaircit : c'est l'air qu'on voit à travers.
        vec3 tone = mix(vColor, max(vColor, vec3(0.2, 0.165, 0.135)), strung * smoothstep(0.05, 0.75, t));
        if (kind == 1) {
          // Du sable en l'air prend la couleur du sable au soleil, et s'y perd en vieillissant.
          tone = mix(vColor, vec3(0.62, 0.44, 0.27), 0.35 + 0.45 * t);
          direct = mix(direct, 0.62, 0.55 + 0.3 * t);
        }
        rgb = tone * (uGlare * (direct + through) * (1.0 - 0.55 * uStorm) + ambient);
        rgb = (rgb * vClear + vVeil) * a;
        cover = a;
      }
    }
    gl_FragColor = vec4(rgb, cover);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const volume = (vertexShader: string, uniforms: Record<string, THREE.IUniform> = {}) => new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  uniforms: { map: { value: (atlas ??= volutes()) }, ...air, ...light, ...uniforms },
  vertexShader: `${DUST}\n${VARYINGS}\n${PLACE}\n${vertexShader}`,
  fragmentShader: FRAGMENT,
});
const card = () => {
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(2, 2);
  geo.index = quad.index;
  geo.setAttribute('position', quad.getAttribute('position'));
  geo.setAttribute('uv', quad.getAttribute('uv'));
  return geo;
};
const floating = (geo: THREE.BufferGeometry, material: THREE.Material) => {
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.layers.set(OVERLAY);
  return mesh;
};

const FIELDS = { aAt: 4, aShape: 4, aTint: 4, aWay: 4 } as const;
type Field = keyof typeof FIELDS;

/** Fumée, poussière, flammes et étincelles dans un seul appel de dessin. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private geo = card();
  private pool: Particle[];
  private live: Particle[] = [];
  private next = 0;
  private data: Record<Field, THREE.InstancedBufferAttribute>;
  /** D'où l'on regardait à l'image d'avant : c'est bien assez pour ranger les bouffées. */
  private eye = new THREE.Vector3();

  constructor(private count = 2600) {
    this.data = Object.fromEntries(Object.entries(FIELDS).map(([name, size]) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      return [name, a];
    })) as Record<Field, THREE.InstancedBufferAttribute>;
    this.geo.instanceCount = 0;
    this.mesh = floating(this.geo, volume(/* glsl */ `
      // Centre et sol ; taille, tour, opacité, sorte ; couleur et graine ; vitesse et âge.
      attribute vec4 aAt; attribute vec4 aShape; attribute vec4 aTint; attribute vec4 aWay;
      void main() {
        vUv = uv; vColor = aTint.rgb; vAlpha = aShape.z;
        vLife = vec4(aWay.w, aTint.w, aShape.w, 0.0);
        int kind = int(aShape.w + 0.5);
        float size = aShape.x;
        float s = sin(aShape.y); float c = cos(aShape.y);
        vTurn = vec2(c, s);
        vec2 off = mat2(c, s, -s, c) * position.xy * size;
        vec3 at = aAt.xyz;
        if (kind == ${SPARK} || kind == ${FLAME}) {
          vec3 eye = (viewMatrix * vec4(at, 1.0)).xyz;
          vec3 go = (viewMatrix * vec4(aWay.xyz, 0.0)).xyz;
          vec2 run = go.xy - eye.xy * (go.z / min(eye.z, -0.1));
          float pace = length(run);
          vec2 dir = pace > 0.01 ? run / pace : vec2(0.0, 1.0);
          vec2 side = vec2(dir.y, -dir.x);
          if (kind == ${SPARK}) {
            // Un trait aussi long que ce qu'elle parcourt pendant la pose.
            float wide = max(size * 0.2, -eye.z * 0.0011);
            float trail = clamp(pace * 0.03, wide * 1.6, 1.1 + size * 2.0);
            off = side * position.x * wide + dir * (position.y - 1.0) * trail;
          } else {
            float lean = smoothstep(0.5, 5.0, pace);
            vec2 flat2 = position.xy * size;
            off = mix(off, side * flat2.x * 0.72 + dir * flat2.y * 1.45, lean);
          }
        } else if (kind == ${SAND} || kind == ${SMOKE}) {
          // La poussière roule au ras du sol : plus large que haute.
          vec2 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
          if (kind == ${SAND}) off -= up * dot(off, up) * 0.38;
          // Et couchée le long de la course, à surface égale.
          vec2 run = (viewMatrix * vec4(aWay.xyz, 0.0)).xy;
          float drawn = length(run);
          if (kind == ${SMOKE}) vLife.w = min(1.0, length(aWay.xyz) * 0.48);
          if (drawn > 0.01) {
            run /= drawn;
            off = (off + run * dot(off, run) * drawn) / pow(1.0 + drawn, kind == ${SMOKE} ? 0.36 : 0.5);
          }
        }
        settle(at, off, size, aAt.w);
      }`));
    this.mesh.onBeforeRender = (_, scene, camera) => {
      camera.getWorldPosition(this.eye);
      gauge(scene);
    };
    this.pool = Array.from({ length: count }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), color: new THREE.Color(), along: new THREE.Vector3(), size: 0, grow: 0, opacity: 0, gravity: 0, spin: 0, seed: 0, kind: 0, ground: 0, age: 1, life: 1, live: false, far: 0 }));
  }

  emit(at: THREE.Vector3, v: [number, number, number], o: Puff) {
    const q = this.pool[this.next];
    this.next = (this.next + 1) % this.count;
    if (!q.live) {
      q.live = true;
      this.live.push(q);
    }
    const { size, gravity = 0, heat = 0, life } = o;
    q.p.copy(at);
    q.v.set(...v);
    q.color.set(o.color);
    q.along.set(o.along?.[0] ?? 0, o.along?.[2] ?? 0, o.along?.[1] ?? 0);
    q.size = size;
    q.grow = o.grow ?? 0;
    q.opacity = o.opacity ?? 1;
    q.gravity = gravity;
    q.spin = Math.random() * 6.28;
    q.seed = Math.random();
    q.age = 0;
    q.life = life;
    q.ground = Math.max(heightAt(at.x, at.z), o.floor ?? -Infinity);
    if (heat < 0.5) {
      q.color.multiplyScalar(o.power ?? 1);
      // Même la suie renvoie un peu de soleil : sans ça, c'est un trou noir découpé dans l'image.
      q.color.r = Math.max(q.color.r, 0.035);
      q.color.g = Math.max(q.color.g, 0.031);
      q.color.b = Math.max(q.color.b, 0.028);
      // Claire et née près du sol : c'est du sable. Il ne s'envole pas, il roule et retombe lentement.
      const sandy = q.color.r > 0.06 && q.color.r > q.color.b * 1.7;
      q.kind = sandy && at.y - q.ground < 1.2 + size * 1.6 ? SAND : SMOKE;
      if (q.kind === SAND) {
        q.life *= 1.5;
        q.grow *= 1.15;
        q.color.lerp(PALE_SAND, 0.65);
      }
      return;
    }
    const speed = Math.hypot(...v);
    q.kind = (gravity > 0 && size < 0.6) || speed > 40 ? SPARK : life <= 0.2 && speed < 7 ? FLASH : o.ball ? BALL : FLAME;
    if (q.kind === BALL) return void q.color.set('#2a221d');
    // Au-delà, l'écran n'a plus que du blanc à montrer.
    q.color.multiplyScalar(Math.min(o.power ?? 1, q.kind === SPARK ? 11 : q.kind === FLASH ? 5 : 3.2));
    if (q.kind === FLAME) q.life *= 1.25;
  }

  spark(at: THREE.Vector3, amount: number, color = '#ffb35c', speed = 9) {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      // Quelques-unes partent loin, la plupart retombent tout près.
      const r = Math.random() ** 1.5 * speed * 1.25;
      this.emit(at, [Math.cos(a) * r, (0.1 + Math.random()) * speed * 0.85, Math.sin(a) * r], { color, power: 9, size: 0.07 + Math.random() ** 2 * 0.13, heat: 1, gravity: 16, life: 0.25 + Math.random() ** 2 * 1.1 });
    }
  }

  /** Le coup part : un dard de feu dans l'axe, deux flammes par les fentes du frein de bouche, et la poudre qui traîne. `way` unitaire, `r` : la longueur du dard. */
  muzzle(at: THREE.Vector3, way: THREE.Vector3, r: number, heavy = false) {
    const { p } = this;
    const any = (n: number) => (Math.random() - 0.5) * n;
    const life = heavy ? 0.13 : 0.055;
    for (let i = 0; i < 4; i++) {
      const k = i / 3;
      this.emit(p.copy(at).addScaledVector(way, r * (0.1 + k * 0.75)), [way.x * r * 5, way.y * r * 5, way.z * r * 5], { color: i ? '#ff9a4a' : '#ffd9a0', power: 5 - k * 2.4, size: r * (0.34 - k * 0.2), grow: r * 0.22, heat: 1, life: life * (0.8 + Math.random() * 0.5) });
    }
    const side = OFF.set(-way.z, 0, way.x).normalize().multiplyScalar(r * 7);
    const [sx, sz] = [side.x, side.z];
    for (const s of [-1, 1]) this.emit(at, [sx * s, any(r * 2), sz * s], { color: '#ff8a3a', power: 3, size: r * 0.12, grow: r * 0.26, heat: 1, life: life * 0.8 });
    for (let i = 0; i < (heavy ? 12 : 1); i++) {
      const v = r * (heavy ? 0.3 + Math.random() ** 1.6 * 7 : 2);
      this.emit(p.copy(at).addScaledVector(way, r * 0.5), [way.x * v + any(r) + WIND.x, way.y * v + any(r) + 0.6, way.z * v + any(r) + WIND.y], { color: i % 3 ? '#cabfae' : '#8d8172', size: r * (0.12 + Math.random() * 0.12), grow: r * (heavy ? 0.4 + Math.random() * 0.7 : 0.6), opacity: heavy ? 0.2 + Math.random() * 0.28 : 0.28, life: (heavy ? 1.6 : 0.7) * (0.5 + Math.random() * 0.8) });
    }
    if (heavy) this.spark(p.copy(at).addScaledVector(way, r * 0.4), 12, '#ffb35c', r * 2.4);
  }

  /**
   * Fumée d'une machine qui roule : semée sur le chemin fait (`late` : partie depuis combien de temps), couchée le long du panache, et secouée d'un seul
   * bloc : deux bouffées voisines partent presque pareil, et le ruban tient. À l'arrêt, elle monte en désordre.
   */
  plume(at: THREE.Vector3, yaw: number, speed: number, late: number, rise: number, o: { color: string; size: number; grow: number; opacity: number; life: number }) {
    const go = Math.min(1, Math.abs(speed) / 14);
    const [vx, vz] = [Math.sin(yaw) * speed, Math.cos(yaw) * speed];
    const loose = 1.6 * (1 - 0.5 * go);
    const c = this.clock;
    const sway = go * (Math.sin(c * 3.1) + 0.6 * Math.sin(c * 7.3 + 1));
    const up = rise * (1 + 0.16 * go * Math.sin(c * 4.3) + (0.5 - 0.26 * go) * (Math.random() - 0.5));
    const big = Math.random();
    // Du plus jeune au plus vieux : derrière, et plus haut.
    const [ax, ay, az] = [-vx * 0.8, up * 0.7, -vz * 0.8];
    const long = (2.5 * go) / Math.max(0.1, Math.hypot(ax, ay, az));
    this.emit(this.p.set(at.x - vx * late, at.y, at.z - vz * late), [
      vx * 0.22 + WIND.x * 2.2 + (Math.random() - 0.5) * loose - Math.cos(yaw) * sway * 0.5, up, vz * 0.22 + WIND.y * 2.2 + (Math.random() - 0.5) * loose + Math.sin(yaw) * sway * 0.5,
    ], { color: o.color, size: o.size * (0.75 + 0.5 * big), grow: o.grow * (0.75 + 0.5 * big), opacity: o.opacity * (0.75 + 0.25 * Math.random()), life: o.life * (0.7 + 0.6 * Math.random()), along: [ax * long, az * long, ay * long] });
  }

  /**
   * Le sillage d'une roue ou d'une chenille : beaucoup de petites bouffées pâles et inégales, semées entre deux appuis et couchées
   * dans le sens de la course. Pas plus de surface à l'écran qu'avec trois grosses, mais une traînée au lieu d'une file de boules.
   */
  wake(foot: THREE.Vector3, yaw: number, speed: number, width: number, amount: number) {
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    const go = Math.min(1, Math.abs(speed) / 11);
    const back = -Math.sign(speed || 1);
    const { p } = this;
    // Une part de bouffée se joue au sort.
    for (let i = Math.random(); i < amount; i++) {
      const [far, wide, big] = [Math.random() * width * (0.5 + 1.6 * go) * back, (Math.random() - 0.5) * width * 0.9, Math.random() ** 2];
      const v = (0.3 + Math.random()) * (0.8 + 1.4 * go);
      this.emit(p.set(foot.x + dx * far + dz * wide, foot.y + width * (0.04 + 0.12 * Math.random()), foot.z + dz * far - dx * wide), [
        dx * back * v * go + dz * wide * 0.6 + WIND.x * 1.6, (0.15 + Math.random() * 0.9) * (0.4 + go), dz * back * v * go - dx * wide * 0.6 + WIND.y * 1.6,
      ], { color: '#b48a5c', size: width * (0.12 + Math.random() * 0.16), grow: width * (0.35 + big * 1.1), opacity: 0.16 + 0.24 * Math.random() * (1.2 - big), life: 0.9 + Math.random() * 1.7, along: [dx * (0.3 + go * 1.5), dz * (0.3 + go * 1.5)] });
    }
  }

  /** Un souffle : éclair, boule de feu qui noircit, sable chassé en couronne, gerbe de terre et de ferraille rouge. `r` : rayon en mètres. */
  blast(at: THREE.Vector3, r: number, earth = true) {
    const { p } = this;
    const any = (n: number) => (Math.random() - 0.5) * n;
    this.emit(at, [0, 0.5, 0], { color: '#ffc58a', power: 5, size: r * 1.15, grow: r * 0.5, heat: 1, life: 0.12 });
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.283;
      const v = r * (0.35 + Math.random() * 0.9);
      this.emit(p.copy(at).add(OFF.set(any(r * 0.5), any(r * 0.2), any(r * 0.5))), [Math.cos(a) * v, r * (0.4 + Math.random() * 1.1), Math.sin(a) * v], { color: '#ff6a1c', size: r * 0.24, grow: r * 0.5, heat: 1, ball: true, life: 0.9 + Math.random() * 0.9 });
    }
    // La fumée noire part après le feu, et monte plus longtemps.
    for (let i = 0; i < 13; i++) {
      const a = Math.random() * 6.283;
      const v = r * (0.1 + Math.random() * 0.5);
      this.emit(p.copy(at).add(OFF.set(any(r * 0.6), r * 0.1 * i / 13, any(r * 0.6))), [Math.cos(a) * v + WIND.x, r * (0.35 + Math.random() * 0.85), Math.sin(a) * v + WIND.y], { color: i % 3 ? '#17120f' : '#3a2f27', size: r * 0.2, grow: r * (0.55 + Math.random() * 0.5), opacity: 0.8, life: 1.6 + Math.random() * 2.2 });
    }
    if (earth) {
      const n = 18;
      for (let i = 0; i < n; i++) {
        const a = ((i + Math.random()) / n) * 6.283;
        const v = r * (1.5 + Math.random() * 0.7);
        this.emit(p.set(at.x + Math.cos(a) * r * 0.3, at.y, at.z + Math.sin(a) * r * 0.3), [Math.cos(a) * v, 0.6 + Math.random() * 1.5, Math.sin(a) * v], { color: '#9a7147', size: r * 0.14, grow: r * 0.6, opacity: 0.55, life: 1.4 + Math.random() * 1.3 });
        // La gerbe : des jets étroits de terre, qui retombent.
        if (i % 2) for (let k = 1; k < 4; k++) this.emit(at, [Math.cos(a) * r * 0.35 * k * 0.5, r * (0.75 + Math.random() * 0.5) * (0.6 + k * 0.3), Math.sin(a) * r * 0.35 * k * 0.5], { color: '#4a3524', size: r * 0.07, grow: r * 0.22, opacity: 0.8, gravity: 9, life: 0.9 + Math.random() * 0.5 });
      }
    }
    this.spark(at, 34, '#ffb35c', 7 + r * 2);
  }

  private p = new THREE.Vector3();
  private clock = 0;

  update(dt: number) {
    const { live, eye, data } = this;
    this.clock += dt;
    const [airy, creeping] = [Math.exp(-0.7 * dt), Math.exp(-1.9 * dt)];
    let n = 0;
    for (const q of live) {
      q.age += dt;
      if (q.age >= q.life) {
        q.live = false;
        continue;
      }
      live[n++] = q;
      q.v.y -= q.gravity * dt;
      q.p.addScaledVector(q.v, dt);
      if (q.kind === SAND) {
        q.v.multiplyScalar(creeping);
        q.v.x += WIND.x * 1.1 * dt;
        q.v.z += WIND.y * 1.1 * dt;
        const low = q.ground + (q.size + q.grow * Math.sqrt(q.age / q.life)) * 0.22;
        if (q.p.y < low) {
          q.p.y = low;
          q.v.y = Math.max(0, q.v.y);
        }
      } else {
        q.v.multiplyScalar(airy);
        // Chaude, elle continue de monter, et le vent la couche : sinon tout s'arrête à la même hauteur et fait une boule.
        if (q.kind === SMOKE) q.v.set(q.v.x + WIND.x * 0.9 * dt, q.v.y + 1.2 * dt, q.v.z + WIND.y * 0.9 * dt);
        // Une étincelle rebondit une ou deux fois avant de mourir.
        if (q.kind === SPARK && q.p.y < q.ground + 0.03 && q.v.y < 0) {
          q.p.y = q.ground + 0.03;
          q.v.set(q.v.x * 0.5, -q.v.y * 0.32, q.v.z * 0.5);
        }
      }
      q.far = q.p.distanceToSquared(eye);
      // L'éclair éclaire tout : il passe devant sa propre fumée.
      if (q.kind === FLASH) q.far *= 0.7;
    }
    live.length = n;
    // Presque déjà dans l'ordre d'une image à l'autre : le tri ne coûte rien.
    live.sort((a, b) => b.far - a.far);
    const [at, shape, tint, way] = [data.aAt.array, data.aShape.array, data.aTint.array, data.aWay.array];
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      const q = live[i];
      const t = q.age / q.life;
      const fade = q.kind === FLASH ? (1 - t) ** 2 : q.kind === SPARK ? 1 - t * t : q.kind === FLAME || q.kind === BALL ? Math.min(1, t * 12) * (1 - t) ** 0.6 : Math.min(1, t * (q.kind === SMOKE && q.along.x ? 40 : 9)) * (1 - t) ** (q.kind === SAND ? 1.5 : 0.9);
      at[o] = q.p.x;
      at[o + 1] = q.p.y;
      at[o + 2] = q.p.z;
      at[o + 3] = q.ground;
      shape[o] = q.size + q.grow * Math.sqrt(t);
      shape[o + 1] = q.spin + Math.sqrt(q.age) * 0.42 * (q.seed > 0.5 ? 1 : -1);
      shape[o + 2] = q.opacity * fade;
      shape[o + 3] = q.kind;
      tint[o] = q.color.r;
      tint[o + 1] = q.color.g;
      tint[o + 2] = q.color.b;
      tint[o + 3] = q.seed;
      const go = q.kind === SAND || q.kind === SMOKE ? q.along : q.v;
      way[o] = go.x;
      way[o + 1] = go.y;
      way[o + 2] = go.z;
      way[o + 3] = t;
    }
    for (const a of Object.values(data)) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * 4);
      a.needsUpdate = true;
    }
    this.geo.instanceCount = n;
  }
}
const OFF = new THREE.Vector3();
/** Le sable en l'air est plus pâle que le sable posé : la lumière le traverse. */
const PALE_SAND = new THREE.Color('#bda685');

/** Une colonne de fumée qui ne s'arrête jamais : d'où elle part, sa couleur, sa grosseur, sa hauteur. `thick` : 0, éteinte. */
export interface Column {
  at: THREE.Vector3;
  color: THREE.Color;
  wide: number;
  tall: number;
  thick: number;
  /** Celle d'une machine qui roule : de combien son haut reste derrière, en x et z. */
  lag?: THREE.Vector2;
}
const MOST = 40;
const EACH = 36;

/**
 * Les colonnes qu'on voit de loin : celles des géants, qui servent de cap, celles du Titan, et celle du premier. Tout se calcule dans la carte graphique,
 * et chacune est un vrai fil continu de volutes, jamais une bulle isolée.
 */
export class Columns {
  readonly mesh: THREE.Mesh;
  private spots = Array.from({ length: MOST }, () => new THREE.Vector4());
  private tints = Array.from({ length: MOST }, () => new THREE.Vector4());
  /** Hauteur, et retard du haut. */
  private talls = Array.from({ length: MOST }, () => new THREE.Vector3());
  private geo = card();

  constructor() {
    const rank = new Float32Array(MOST * EACH * 3);
    const rng = seeded(77);
    // Du haut vers le bas : les plus vieilles bouffées d'abord, derrière les jeunes.
    for (let i = 0; i < MOST * EACH; i++) rank.set([Math.floor(i / EACH), ((i % EACH) + rng() * 0.6) / EACH, rng()], i * 3);
    this.geo.setAttribute('aRank', new THREE.InstancedBufferAttribute(rank, 3));
    this.mesh = floating(this.geo, volume(/* glsl */ `
      attribute vec3 aRank;
      uniform vec4 uSpots[${MOST}]; uniform vec4 uTints[${MOST}]; uniform vec3 uTalls[${MOST}];
      void main() {
        int i = int(aRank.x + 0.5);
        vec4 spot = uSpots[i]; vec4 tint = uTints[i]; float tall = uTalls[i].x;
        float t = fract(aRank.y + uTime * 2.2 / max(tall, 1.0));
        float seed = aRank.z;
        vUv = uv; vColor = tint.rgb;
        vLife = vec4(t * 0.86, seed, ${SMOKE.toFixed(1)}, 0.5);
        float size = spot.w * (1.05 + 3.5 * pow(t, 0.75)) * (0.75 + 0.5 * aRank.z);
        vAlpha = min(1.0, tint.w * 1.3) * smoothstep(0.0, 0.03, t) * pow(1.0 - t, 1.05);
        float a = seed * 6.283 + uTime * 0.05 * (seed > 0.5 ? 1.0 : -1.0);
        float s = sin(a); float c = cos(a);
        vTurn = vec2(c, s);
        // Elle monte droit, puis le vent la couche ; elle serpente un peu.
        float high = tall * (1.0 - pow(1.0 - t, 1.5));
        vec3 at = spot.xyz + vec3(0.0, high, 0.0) + vec3(${WIND.x.toFixed(3)}, 0.0, ${WIND.y.toFixed(3)}) * tall * (0.75 * t * t * (1.0 + uStorm) + 0.12 * t);
        at.xz += uTalls[i].yz * t * (1.6 - 0.6 * t);
        at += vec3(sin(t * 7.0 + uTime * 0.21 + aRank.x), 0.0, cos(t * 6.0 + uTime * 0.17 + aRank.x * 2.0)) * spot.w * 1.1 * t + (vec3(seed, fract(seed * 7.0), fract(seed * 13.0)) - 0.5) * size * (0.7 + 0.9 * t);
        vec2 off = mat2(c, s, -s, c) * position.xy * size;
        // Étirée vers le haut à la sortie, où elle file encore : les bouffées se fondent en un seul fil.
        off += normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy + vec2(0.0, 1e-3)) * dot(off, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy + vec2(0.0, 1e-3))) * max(0.0, tall * ${(5.6 / EACH).toFixed(4)} / size - 0.4) * (1.0 - 0.5 * t);
        settle(at, off, size, spot.y - 1e4);
        // Tout près, ou dedans, on ne voit plus une fumée mais une vitre teinte : elle s'efface.
        float gap = length(vEye);
        vAlpha *= smoothstep(1.2, 3.6, gap / size) * smoothstep(7.0, 30.0, gap);
        // Un cap doit se voir de loin : le voile l'efface moins que le reste.
        vVeil *= 0.72; vClear = mix(vClear, 1.0, 0.28);
      }`, { uSpots: { value: this.spots }, uTints: { value: this.tints }, uTalls: { value: this.talls } }));
    // Derrière les fumées proches, qui se rangent entre elles.
    this.mesh.renderOrder = 4;
    this.geo.instanceCount = 0;
  }

  update(list: Iterable<Column>) {
    let i = 0;
    for (const c of list) {
      if (i >= MOST) break;
      if (c.thick <= 0) continue;
      this.spots[i].set(c.at.x, c.at.y, c.at.z, c.wide);
      this.tints[i].set(c.color.r, c.color.g, c.color.b, c.thick);
      this.talls[i++].set(c.tall, c.lag?.x ?? 0, c.lag?.y ?? 0);
    }
    this.geo.instanceCount = i * EACH;
  }
}
