import * as THREE from 'three';
import { BEHIND, entrust, soft, world } from './haze';
import { air, DUST, OVERLAY, WIND } from './materials';
import { seeded } from './random';

/**
 * Le feu qui tient à quelque chose : une plaie, une cheminée, une tuyère. Chaque foyer est une vraie flamme en volume, qu'on traverse du regard :
 * elle reste accrochée à sa tôle, monte en langues, se couche avec la course, et éclaire ce qu'il y a autour.
 */
const MOST = 72;
const TILE = 32;

/** Un bruit en trois dimensions qui se répète sans couture : deux dessins, un par canal. */
let grain: THREE.Data3DTexture | null = null;
function churn() {
  if (grain) return grain;
  const data = new Uint8Array(TILE ** 3 * 2);
  for (const channel of [0, 1]) {
    const rng = seeded(9100 + channel);
    const sum = new Float32Array(TILE ** 3);
    for (const [cells, force] of [[4, 1], [8, 0.55], [16, 0.28]]) {
      const knots = Float32Array.from({ length: cells ** 3 }, () => rng());
      const knot = (x: number, y: number, z: number) => knots[(x % cells) + cells * ((y % cells) + cells * (z % cells))];
      const ease = Array.from({ length: TILE }, (_, i) => {
        const at = (i / TILE) * cells, f = at - Math.floor(at);
        return [Math.floor(at), f * f * (3 - 2 * f)] as const;
      });
      let n = 0;
      for (const [z, fz] of ease) for (const [y, fy] of ease) for (const [x, fx] of ease) {
        const row = (j: number, k: number) => knot(x, y + j, z + k) * (1 - fx) + knot(x + 1, y + j, z + k) * fx;
        sum[n++] += force * ((row(0, 0) * (1 - fy) + row(1, 0) * fy) * (1 - fz) + (row(0, 1) * (1 - fy) + row(1, 1) * fy) * fz);
      }
    }
    const [low, high] = sum.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
    sum.forEach((v, i) => (data[i * 2 + channel] = Math.round((255 * (v - low)) / (high - low))));
  }
  grain = new THREE.Data3DTexture(data, TILE, TILE, TILE);
  grain.format = THREE.RGFormat;
  grain.minFilter = grain.magFilter = THREE.LinearFilter;
  grain.wrapS = grain.wrapT = grain.wrapR = THREE.RepeatWrapping;
  grain.unpackAlignment = 1;
  grain.needsUpdate = true;
  return grain;
}

const VERTEX = /* glsl */ `
  // Pied et graine ; axe, aussi long que la flamme ; largeur, défilement, force, jet.
  attribute vec4 aFoot; attribute vec3 aAxis; attribute vec4 aForm;
  varying vec3 vAt; varying vec3 vCam; varying vec4 vForm; varying vec3 vBody; varying vec3 vVeil; varying float vClear; varying float vDeep;
  ${DUST}
  void main() {
    float tall = length(aAxis);
    vec3 up = aAxis / tall;
    // Le repère de la flamme : celui du monde, tourné juste ce qu'il faut pour suivre l'axe.
    vec3 v = vec3(up.z, 0.0, -up.x);
    float k = 1.0 / (1.0 + max(up.y, -0.98));
    vec3 side = vec3(up.y + v.x * v.x * k, -up.x, v.x * v.z * k);
    vec3 deep = cross(side = normalize(side - up * dot(side, up)), up);
    float wide = aForm.x;
    vec3 heart = aFoot.xyz + aAxis * 0.5;
    vec3 look = normalize(cameraPosition - heart);
    float along = dot(up, look);
    vec3 flat3 = up - look * along;
    float lean = length(flat3);
    flat3 = lean > 0.02 ? flat3 / lean : side;
    vec3 across = cross(look, flat3);
    vec3 at = heart + flat3 * position.y * (tall * 0.5 * lean + wide * 1.25) + across * position.x * wide * 1.7;
    vec3 rel = at - aFoot.xyz, eye = cameraPosition - aFoot.xyz;
    vAt = vec3(dot(rel, side), dot(rel, up), dot(rel, deep));
    vCam = vec3(dot(eye, side), dot(eye, up), dot(eye, deep));
    vBody = vec3(wide, tall, tall * 0.5 * abs(along) + wide * 1.35);
    vForm = vec4(aFoot.w, aForm.yzw);
    vVeil = throughDust(vec3(0.0), cameraPosition, heart - cameraPosition);
    vClear = clamp(throughDust(vec3(1.0), cameraPosition, heart - cameraPosition).g - vVeil.g, 0.0, 1.0);
    // L'œil dedans : elle s'efface au lieu de boucher l'écran.
    vForm.z *= smoothstep(0.6, 2.2, distance(cameraPosition, heart) / max(wide, 0.5));
    vec4 mv = viewMatrix * vec4(at, 1.0);
    vDeep = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAGMENT = /* glsl */ `
  uniform highp sampler3D tChurn; uniform int uSteps;
  varying vec3 vAt; varying vec3 vCam; varying vec4 vForm; varying vec3 vBody; varying vec3 vVeil; varying float vClear; varying float vDeep;
  #ifdef RICH
  ${BEHIND}
  #endif
  /** Ce qui brûle en ce point : combien, et à quelle hauteur de la flamme. */
  float burning(vec3 p, out float high) {
    float wide = vBody.x, tall = vBody.y, seed = vForm.x, run = vForm.y, jet = vForm.w;
    high = p.y / tall;
    if (high < -0.12 || high > 1.0) return 0.0;
    float y = max(high, 0.0);
    // Tout le corps ondule, de plus en plus en montant.
    vec2 sway = texture(tChurn, vec3(seed, p.y / wide * 0.09 - run, seed * 3.7)).rg - 0.5;
    vec2 q = p.xz - sway * wide * (1.9 - 1.1 * jet) * smoothstep(0.0, 0.7, y);
    // Une flamme se resserre en montant ; un jet s'ouvre.
    float girth = wide * mix(smoothstep(-0.12, 0.1, high) * (0.35 + 0.65 * pow(1.0 - y, 0.7)), 0.22 + 0.78 * sqrt(y), jet);
    float r = length(q) / girth;
    if (r > 1.9) return 0.0;
    // Des langues : le même air, plus fin et plus rapide à chaque étage, étiré vers le haut.
    vec3 c = vec3(q.x, p.y * 0.42, q.y) / wide;
    float a = texture(tChurn, c * 0.3 + vec3(seed * 5.1, -run * 2.0, seed)).r;
    float b = texture(tChurn, c * 0.72 + vec3(seed, -run * 4.0, seed * 7.3)).g;
    // Tordu par les gros remous : sans ça, le fin glisse dessus comme un papier peint.
    float d = texture(tChurn, c * 1.55 + vec3(a * 0.35, b * 0.3 - run * 7.0, seed * 2.9)).r;
    float torn = (a - 0.5) * 1.55 + (b - 0.5) * 1.1 + (d - 0.5) * 0.7;
    return clamp(0.8 - r * 0.86 + torn * (0.55 + 1.2 * y) - 0.6 * y * y - 0.1 * y, 0.0, 1.0);
  }
  void main() {
    vec3 ray = vAt - vCam;
    float far = length(ray);
    ray /= far;
    // On n'avance que là où elle peut être : un fût autour de son axe, du pied à la pointe.
    float girth = vBody.x * 1.75;
    float qa = max(dot(ray.xz, ray.xz), 1e-4), qb = dot(vAt.xz, ray.xz), qc = dot(vAt.xz, vAt.xz) - girth * girth;
    float root = qb * qb - qa * qc;
    if (root <= 0.0) discard;
    root = sqrt(root);
    float lift = abs(ray.y) < 1e-4 ? 1e-4 : ray.y;
    vec2 ends = (vec2(-0.12, 1.0) * vBody.y - vAt.y) / lift;
    float t = max((-qb - root) / qa, min(ends.x, ends.y));
    float last = min((-qb + root) / qa, max(ends.x, ends.y));
    #ifdef RICH
    last = min(last, (behind() / vDeep - 1.0) * far);
    #endif
    if (last <= t) discard;
    float stride = (last - t) / float(uSteps);
    #ifdef RICH
    t += stride * (0.3 + 0.4 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))));
    #else
    t += stride * 0.5;
    #endif
    #ifdef RICH
    // Ce qu'il y a derrière l'arrête, en douceur.
    float wall = (behind() / vDeep - 1.0) * far;
    #endif
    vec3 glow = vec3(0.0);
    float cover = 0.0;
    for (int i = 0; i < 24; i++) {
      if (i >= uSteps || cover > 0.96) break;
      vec3 p = vAt + ray * t;
      float y;
      float f = burning(p, y) * min(1.0, vForm.z * 1.4);
      #ifdef RICH
      f *= smoothstep(0.0, 0.16 * vBody.x, wall - t);
      #endif
      if (f > 0.004) {
        // Clair et jaune là où ça brûle fort, près du pied ; orange, puis rouge sombre au bord et au bout des langues.
        float heat = clamp(f * (1.5 - 0.95 * max(y, 0.0)), 0.0, 1.0);
        vec3 ink = mix(vec3(0.5, 0.022, 0.001), vec3(1.75, 0.29, 0.003), smoothstep(0.04, 0.36, heat));
        ink = mix(ink, vec3(3.1, 1.08, 0.015), smoothstep(0.34, 0.72, heat));
        ink = mix(ink, vec3(4.6, 2.6, 0.22), smoothstep(0.72, 1.0, heat));
        float d = 1.0 - exp(-smoothstep(0.0, 0.34, f) * stride / vBody.x * 3.4);
        glow += (1.0 - cover) * d * ink;
        cover += (1.0 - cover) * d;
      }
      t += stride;
    }
    if (cover < 0.004) discard;
    gl_FragColor = vec4((glow * vClear + vVeil * cover) , cover * 0.9);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** La lueur du foyer sur la tôle et le sable d'à côté : on relit où ils sont, et de quelle couleur. */
const LIT = {
  vertex: /* glsl */ `
    attribute vec4 aFoot; attribute vec3 aAxis; attribute vec4 aForm;
    varying vec3 vEye; varying vec3 vFrom; varying vec3 vTo; varying vec2 vForce;
    void main() {
      vec3 heart = aFoot.xyz + aAxis * 0.35;
      float reach = aForm.x * 3.2 + length(aAxis) * 0.75;
      vec4 mv = viewMatrix * vec4(heart, 1.0);
      // Un peu vers l'œil : le rond couvre la boule entière.
      vec2 grow = position.xy * reach * 1.1 * clamp(-mv.z / max(-mv.z - reach, 0.5), 1.0, 3.0);
      vFrom = (viewMatrix * vec4(aFoot.xyz, 1.0)).xyz;
      vTo = (viewMatrix * vec4(aFoot.xyz + aAxis * 0.7, 1.0)).xyz;
      mv.xy += grow;
      vEye = mv.xyz;
      vForce = vec2(aForm.z, reach);
      gl_Position = projectionMatrix * mv;
    }`,
  fragment: /* glsl */ `
    uniform sampler2D tScene; varying vec3 vEye; varying vec3 vFrom; varying vec3 vTo; varying vec2 vForce;
    ${BEHIND}
    void main() {
      vec3 at = vEye * (behind() / -vEye.z);
      vec3 axis = vTo - vFrom;
      vec3 way = vFrom + axis * clamp(dot(at - vFrom, axis) / dot(axis, axis), 0.15, 1.0) - at;
      float d = length(way);
      float fall = max(0.0, 1.0 - d / vForce.y);
      if (fall <= 0.0) discard;
      vec3 n = normalize(cross(dFdx(at), dFdy(at)));
      float face = 0.3 + 0.7 * max(0.0, dot(n, way / max(d, 0.01)));
      vec3 seen = texelFetch(tScene, ivec2(gl_FragCoord.xy), 0).rgb;
      float lum = dot(seen, vec3(0.3, 0.5, 0.2));
      // Une tôle noire s'allume moins qu'une tôle claire, mais sa couleur se devine toujours.
      vec3 skin = mix(vec3(0.3), min(seen / (lum + 0.12), vec3(1.6)), 0.65) * (0.3 + 0.7 * smoothstep(0.0, 0.25, lum));
      gl_FragColor = vec4(vec3(1.5, 0.46, 0.08) * skin * face * fall * fall * vForce.x, 0.0);
    }`,
};

export interface Burn {
  /** Largeur du foyer et hauteur de la flamme, en mètres. */
  wide: number;
  tall: number;
  /** De 0 à 1. */
  force?: number;
  /** Ce que fait la chose qui brûle, en m/s : la flamme reste derrière. */
  going?: { x: number; z: number };
  /** Vers où elle pousse en sortant ; avec `jet`, elle ne fait que ça. */
  out?: THREE.Vector3;
  jet?: number;
  /** Suie et braises qu'elle lâche ; 1 : un feu gras. */
  soot?: number;
}
interface Fire {
  at: THREE.Vector3;
  axis: THREE.Vector3;
  wide: number;
  force: number;
  want: number;
  jet: number;
  soot: number;
  going: { x: number; z: number };
  run: number;
  seed: number;
  /** Nourri à cette image. */
  fed: boolean;
  due: number;
  far: number;
}

/** Ce qu'un foyer lâche dans l'air : particles.ts le dessine. */
export interface Sky {
  smoke(at: THREE.Vector3, axis: THREE.Vector3, wide: number, force: number, going: { x: number; z: number }): void;
  embers(at: THREE.Vector3, amount: number, wide: number, rise: number, push?: readonly [number, number, number]): void;
}

export class Blaze {
  readonly group = new THREE.Group();
  private geo = new THREE.InstancedBufferGeometry();
  private fires = new Map<object, Map<number, Fire>>();
  private list: Fire[] = [];
  private foot = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private axis = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private form = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private steps = { value: 1 };
  private v = new THREE.Vector3();
  private p = new THREE.Vector3();

  constructor(private sky: Sky) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('aFoot', this.foot);
    this.geo.setAttribute('aAxis', this.axis);
    this.geo.setAttribute('aForm', this.form);
    this.geo.instanceCount = 0;
    const inks = { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const make = (rich: boolean) => new THREE.ShaderMaterial({
      ...inks, depthTest: !rich, defines: rich ? { RICH: 1 } : {}, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: { ...air, tChurn: { value: churn() }, uSteps: rich ? this.steps : { value: 7 }, ...(rich && { tBehind: world.tBehind, uLens: world.uLens }) },
    });
    const float = (material: THREE.Material, order: number) => {
      const mesh = new THREE.Mesh(this.geo, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.layers.set(OVERLAY);
      this.group.add(mesh);
      return mesh;
    };
    const plain = make(false);
    let rich: THREE.Material | null = null;
    const flames = float(plain, 6);
    entrust(flames, 'puffs', (on) => void (flames.material = on ? (rich ??= make(true)) : plain));
    // Elle relit l'image du monde : sans la passe des fumées, pas de lueur.
    const lit = float(new THREE.ShaderMaterial({
      ...inks, depthTest: false, vertexShader: LIT.vertex, fragmentShader: LIT.fragment,
      uniforms: { tScene: world.tScene, tBehind: world.tBehind, uLens: world.uLens },
    }), 3);
    entrust(lit, 'puffs', (on) => void (on || (lit.layers.mask = 0)));
  }

  /** Nourrit un foyer pour cette image. `owner` et `slot` le désignent : tant qu'on le nourrit, c'est la même flamme. */
  burn(owner: object, slot: number, at: THREE.Vector3, { wide, tall, force = 1, going = STILL, out, jet = 0, soot = 1 }: Burn) {
    let mine = this.fires.get(owner);
    if (!mine) this.fires.set(owner, (mine = new Map()));
    let f = mine.get(slot);
    const { v } = this;
    const [ax, az] = [WIND.x * 1.6 - going.x, WIND.y * 1.6 - going.z];
    if (jet > 0.5 && out) v.copy(out).multiplyScalar(tall);
    else {
      // L'air chaud monte d'autant plus vite que la flamme est grande ; la course la couche, et l'étire un peu.
      const rise = 2.2 + 2.6 * Math.sqrt(tall);
      v.set(ax * 0.55, rise, az * 0.55);
      if (out) v.addScaledVector(out, rise * 0.22);
      v.setLength(tall * Math.min(1.45, 0.75 + (0.25 * v.length()) / rise));
    }
    if (!f) {
      const seed = Math.random();
      mine.set(slot, (f = { at: at.clone(), axis: v.clone(), wide, force: 0, want: 0, jet, soot, going, run: seed, seed, fed: true, due: Math.random(), far: 0 }));
      this.list.push(f);
    }
    f.at.copy(at);
    f.axis.lerp(v, jet ? 1 : 0.16);
    Object.assign(f, { wide, want: force, jet, soot, fed: true });
    f.going = { x: going.x, z: going.z };
  }

  /** Tout s'éteint d'un coup : une autre partie commence. */
  clear() {
    this.fires.clear();
    this.list.length = 0;
  }

  update(dt: number, eye: THREE.Vector3) {
    const { list, sky, p } = this;
    this.steps.value = soft.full ? 18 : 11;
    let n = 0;
    for (const f of list) {
      const want = f.fed ? f.want : 0;
      f.fed = false;
      f.force += (want - f.force) * (1 - Math.exp(-dt * (f.jet ? 22 : want > f.force ? 4.5 : 3)));
      if (want === 0 && f.force < 0.03) {
        for (const [owner, mine] of this.fires) {
          for (const [slot, g] of mine) if (g === f) mine.delete(slot);
          if (!mine.size) this.fires.delete(owner);
        }
        continue;
      }
      list[n++] = f;
      const tall = f.axis.length();
      // Le défilement se compte en tours du bruit, et revient à zéro sans couture.
      f.run = (f.run + (dt * (f.jet ? 9 : 1.5 + 1.7 * Math.sqrt(tall)) * 0.063) / Math.max(0.25, f.wide)) % 1;
      f.far = f.at.distanceToSquared(eye);
      if (!f.soot) continue;
      f.due += dt * f.force * f.soot * 7;
      for (; f.due > 1; f.due--) {
        sky.smoke(p.copy(f.at).addScaledVector(f.axis, 0.62 + Math.random() * 0.3), f.axis, f.wide, f.force, f.going);
        if (Math.random() < 0.5) sky.embers(p.copy(f.at).addScaledVector(f.axis, Math.random() * 0.7), 1, f.wide * 0.6, 1.4 + tall * 0.6, [f.axis.x + f.going.x * 0.5, f.axis.y * 0.8, f.axis.z + f.going.z * 0.5]);
      }
    }
    list.length = n;
    // De la plus proche à la plus lointaine pour garder celles qui comptent, dessinées dans l'autre sens.
    list.sort((a, b) => a.far - b.far);
    const shown = Math.min(n, MOST);
    for (let i = 0; i < shown; i++) {
      const f = list[shown - 1 - i];
      const lively = 0.88 + 0.12 * Math.sin(f.run * 6.283 * 9 + f.seed * 40);
      const grown = 0.35 + 0.65 * f.force;
      this.foot.setXYZW(i, f.at.x, f.at.y, f.at.z, f.seed);
      this.axis.setXYZ(i, f.axis.x * grown * lively, f.axis.y * grown * lively, f.axis.z * grown * lively);
      this.form.setXYZW(i, f.wide * (0.6 + 0.4 * f.force), f.run, f.force * lively, f.jet);
    }
    for (const a of [this.foot, this.axis, this.form]) a.needsUpdate = true;
    this.geo.instanceCount = shown;
  }
}
const STILL = { x: 0, z: 0 };
