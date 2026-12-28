import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Le flou de mouvement, celui d'une vraie caméra : pendant que l'obturateur est ouvert, ce qui bouge s'étale sur la pellicule.
 * D'abord une image des vitesses : le sol et le ciel d'après la caméra, puis par-dessus les machines, morceau par morceau (loom.ts).
 * Ensuite, par carreaux, la plus grande vitesse du coin ; enfin chaque pixel ramasse la lumière le long de cette vitesse,
 * en regardant qui est devant qui : une machine nette garde son bord net, une roue rapide déborde sur ce qu'elle a derrière.
 *
 * La machine que la caméra suit ne file jamais d'un bloc : seul ce qui tourne ou bat dessus laisse une traînée.
 */

/** Temps de pose à 100 %, en secondes. À 50 %, un obturateur ouvert à 180° à 60 images par seconde ; en temps réel, donc pareil à 120. */
const OPEN = 1 / 60;
/** La plus longue traînée, en part de la hauteur de l'image : au-delà, ça donne mal au cœur. */
const LONGEST = 0.028;
/** Au poste de tir, la visée reste nette. */
const AIMING = 0.12;
/** Machines dont le reste (équipage, câbles, drapeaux) suit la caisse. */
const HULLS = 8;
/** Plus vite que tout ce qui roule ou vole ici, en mètres par seconde : c'est une téléportation. */
const LEAP = 220;

const VERTEX = 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';
const shared = {
  tDepth: { value: null as THREE.Texture | null },
  /** Taille d'un pixel de l'image, et pixels de l'image par pixel de vitesse. */
  uPix: { value: new THREE.Vector2(1, 1) },
  uStep: { value: 1 },
  /** De la profondeur lue aux mètres. */
  uLens: { value: new THREE.Vector2() },
  /** De l'écart entre deux images à la traînée, en pixels, et sa longueur la plus grande. */
  uOpen: { value: new THREE.Vector2() },
  uMost: { value: 1 },
};
const STREAK = /* glsl */ `
  uniform highp sampler2D tDepth; uniform vec2 uPix; uniform int uStep; uniform vec2 uLens; uniform vec2 uOpen; uniform float uMost;
  float metres(float raw) { return uLens.y / (raw * 2.0 - 1.0 + uLens.x); }
  vec2 streak(vec2 now, vec2 was) { vec2 v = (now - was) * uOpen; return v * min(1.0, uMost / max(length(v), 1e-4)); }`;

/** Une matière qui n'écrit que sa vitesse. `place` : pose \`here\` (dans le monde) et \`was\` (dans l'image d'avant). */
export function flowing(head: string, place: string, uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared, ...uniforms },
    vertexShader: `${head}\nvarying vec4 vNow; varying vec4 vWas;\nvoid main() { vec4 here; vec4 was; ${place}\n gl_Position = projectionMatrix * viewMatrix * here; vNow = gl_Position; vWas = was; }`,
    fragmentShader: /* glsl */ `
      ${STREAK}
      varying vec4 vNow; varying vec4 vWas;
      void main() {
        // Une dune passe devant : ce n'est pas à nous de parler.
        float seen = metres(texelFetch(tDepth, ivec2(gl_FragCoord.xy) * uStep, 0).r);
        if (vNow.w > seen * 1.012 + 0.06) discard;
        gl_FragColor = vec4(vWas.w > 0.05 ? streak(vNow.xy / vNow.w, vWas.xy / vWas.w) : vec2(0.0), min(seen, 6e4), 1.0);
      }`,
    side: THREE.DoubleSide,
  });
}
/** Un objet qui vole tout seul, ou une série : patins de chenille, tôles, obus. */
const mover = flowing(
  'uniform mat4 uBefore;\n#ifdef USE_INSTANCING\nattribute vec4 aWas0; attribute vec4 aWas1; attribute vec4 aWas2; attribute vec4 aWas3;\n#endif',
  `vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    here = modelMatrix * instanceMatrix * p; was = uBefore * mat4(aWas0, aWas1, aWas2, aWas3) * p;
  #else
    here = modelMatrix * p; was = uBefore * p;
  #endif`,
  { uBefore: { value: new THREE.Matrix4() } },
);

const GROUND = /* glsl */ `
  ${STREAK}
  uniform mat4 uGo; uniform mat4 uHull[${HULLS}]; uniform mat4 uRide[${HULLS}]; uniform int uHulls;
  void main() {
    ivec2 me = ivec2(gl_FragCoord.xy) * uStep;
    float raw = texelFetch(tDepth, me, 0).r;
    vec4 here = vec4((vec2(me) + 0.5) * uPix * 2.0 - 1.0, raw * 2.0 - 1.0, 1.0);
    vec4 was = uGo * here;
    // Dans la caisse d'une machine, ou juste au-dessus : ses gens, ses cordes et ses drapeaux vont avec elle, pas avec le sable.
    for (int i = 0; i < uHulls; i++) {
      vec4 q = uHull[i] * here;
      vec3 a = abs(q.xyz / q.w);
      if (max(a.x, max(a.y, a.z)) < 1.0) was = uRide[i] * here;
    }
    gl_FragColor = vec4(was.w > 0.0 ? streak(here.xy, was.xy / was.w) : vec2(0.0), min(metres(raw), 6e4), 1.0);
  }`;
/** La plus grande vitesse d'une rangée, puis d'une colonne : deux petites passes au lieu d'une grande. */
const WIDEST = /* glsl */ `
  uniform highp sampler2D tFrom; uniform ivec2 uWay; uniform int uSpan;
  void main() {
    ivec2 last = textureSize(tFrom, 0) - 1;
    ivec2 from = ivec2(gl_FragCoord.xy) * (uWay * (uSpan - 1) + 1);
    vec2 best = vec2(0.0); float most = 0.0;
    for (int i = 0; i < uSpan; i++) {
      vec2 v = texelFetch(tFrom, min(from + uWay * i, last), 0).xy;
      float l = dot(v, v);
      if (l > most) { most = l; best = v; }
    }
    gl_FragColor = vec4(best, 0.0, 1.0);
  }`;
const AROUND = /* glsl */ `
  uniform highp sampler2D tFrom;
  void main() {
    ivec2 last = textureSize(tFrom, 0) - 1, me = ivec2(gl_FragCoord.xy);
    vec2 best = vec2(0.0); float most = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 v = texelFetch(tFrom, clamp(me + ivec2(i, j), ivec2(0), last), 0).xy;
      float l = dot(v, v);
      if (l > most) { most = l; best = v; }
    }
    gl_FragColor = vec4(best, 0.0, 1.0);
  }`;
const GATHER = /* glsl */ `
  uniform highp sampler2D tDiffuse; uniform highp sampler2D tFlow; uniform highp sampler2D tNear; uniform int uStep; uniform float uTile; uniform float uTick;
  float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  // Borné : un éclat de soleil mille fois plus clair que le reste ferait un trait blanc.
  vec3 light(ivec2 at, ivec2 size) { return min(texelFetch(tDiffuse, clamp(at, ivec2(0), size - 1), 0).rgb, vec3(12.0)); }
  // Ce que ce pixel-là verse sur moi : derrière moi, il ne se voit que si c'est moi qui bouge ; devant, que si lui m'atteint.
  float pour(float mine, float his, float me, float him, float away) {
    float behind = clamp(0.5 + (him - me) / (0.02 * me + 0.04), 0.0, 1.0);
    return behind * clamp(mine - away + 1.0, 0.0, 1.0) + (1.0 - behind) * clamp(his - away + 1.0, 0.0, 1.0);
  }
  void main() {
    ivec2 size = textureSize(tDiffuse, 0), last = textureSize(tFlow, 0) - 1, me = ivec2(gl_FragCoord.xy);
    vec4 color = texelFetch(tDiffuse, me, 0);
    float n = grain(gl_FragCoord.xy + uTick), m = grain(gl_FragCoord.yx + 37.0 + uTick);
    vec2 tile = (gl_FragCoord.xy + (vec2(n, m) - 0.5) * uTile * 0.5) / uTile;
    vec2 near = texelFetch(tNear, clamp(ivec2(tile), ivec2(0), textureSize(tNear, 0) - 1), 0).xy;
    if (dot(near, near) < 1.0) { gl_FragColor = color; return; }
    vec3 own = texelFetch(tFlow, min(me / uStep, last), 0).xyz;
    float mine = length(own.xy) * 0.5;
    // Une traînée sur deux suit ma propre vitesse : dans une roue, le voisin ne va pas dans mon sens.
    vec2 mild = mine > 0.4 ? own.xy : near;
    vec3 sum = vec3(0.0); float total = 0.0;
    for (int i = 0; i < PAIRS; i++) {
      vec2 off = ((i & 1) == 0 ? near : mild) * (float(i) + n) * (0.5 / float(PAIRS));
      float away = length(off);
      ivec2 a = ivec2(floor(gl_FragCoord.xy + off)), b = ivec2(floor(gl_FragCoord.xy - off));
      vec3 fa = texelFetch(tFlow, clamp(a / uStep, ivec2(0), last), 0).xyz, fb = texelFetch(tFlow, clamp(b / uStep, ivec2(0), last), 0).xyz;
      float la = length(fa.xy) * 0.5, lb = length(fb.xy) * 0.5;
      float wa = pour(mine, la, own.z, fa.z, away), wb = pour(mine, lb, own.z, fb.z, away);
      // Le fond caché derrière un objet rapide se devine de l'autre côté.
      bool deep = fa.z > fb.z, quick = lb > la;
      wa = deep && quick ? wb : wa;
      wb = deep || quick ? wb : wa;
      if (a.x < 0 || a.y < 0 || a.x >= size.x || a.y >= size.y) wa = 0.0;
      if (b.x < 0 || b.y < 0 || b.x >= size.x || b.y >= size.y) wb = 0.0;
      sum += light(a, size) * wa + light(b, size) * wb;
      total += wa + wb;
    }
    float part = 0.5 / float(PAIRS);
    gl_FragColor = vec4(sum * part + min(color.rgb, vec3(12.0)) * (1.0 - total * part), color.a);
  }`;

/** Une machine : sa caisse, ses remorques et ses cotes. */
interface Hulled {
  root: THREE.Object3D;
  body: THREE.Object3D;
  plan?: { w: number; h: number; l: number; view: number };
  hitched?: readonly { body: THREE.Object3D; plan: { w: number; h: number; l: number } }[];
}
/** Ce que main.ts prête à chaque image. */
interface Shot {
  camera: THREE.PerspectiveCamera;
  /** La machine que la caméra suit. */
  held: THREE.Object3D | null;
  aiming: boolean;
  /** Secondes depuis l'image d'avant. */
  gap: number;
}
/** Ce qu'il faut de loom.ts. */
interface Threads {
  readonly flows: THREE.Scene;
  trace(now: THREE.Matrix4, was: THREE.Matrix4, held: THREE.Object3D | null, ride: THREE.Matrix4, most: number): boolean;
  rows(): Iterable<[THREE.InstancedMesh, THREE.Object3D]>;
  forget(): void;
}

/** Un objet qui n'est pas dans une toile : on garde ses places d'avant à côté, et sa forme se redessine en vitesses. */
class Trail {
  readonly twin: THREE.Mesh;
  private many: THREE.InstancedMesh | null;
  private kept: Float32Array | null = null;
  private before = new THREE.Matrix4();
  private world = new THREE.Matrix4();
  private was: THREE.InstancedInterleavedBuffer | null = null;
  private version = -1;
  stamp = 0;

  constructor(readonly mesh: THREE.Mesh) {
    this.many = (mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh) : null;
    if (this.many) {
      const { array } = this.many.instanceMatrix;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', mesh.geometry.getAttribute('position'));
      geometry.setIndex(mesh.geometry.index);
      this.kept = new Float32Array(array);
      this.was = new THREE.InstancedInterleavedBuffer(new Float32Array(array), 16, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
      for (let i = 0; i < 4; i++) geometry.setAttribute(`aWas${i}`, new THREE.InterleavedBufferAttribute(this.was, 4, i * 4));
      const twin = new THREE.InstancedMesh(geometry, mover, 0);
      twin.instanceMatrix = this.many.instanceMatrix;
      this.twin = twin;
    } else this.twin = new THREE.Mesh(mesh.geometry, mover);
    this.twin.frustumCulled = this.twin.matrixAutoUpdate = this.twin.matrixWorldAutoUpdate = false;
    this.twin.onBeforeRender = () => {
      (mover.uniforms.uBefore.value as THREE.Matrix4).copy(this.before);
      mover.uniformsNeedUpdate = true;
    };
    this.world.copy(mesh.matrixWorld);
  }

  /** `base` : du monde d'avant à l'image d'avant. Vrai s'il faut le dessiner : il a bougé tout seul. */
  step(base: THREE.Matrix4, most: number, first: boolean) {
    const { mesh, many, twin, world, kept, was } = this;
    let moved = false;
    if (many && kept && was) {
      const { version, array } = many.instanceMatrix;
      (twin as THREE.InstancedMesh).count = many.count;
      moved = version !== this.version;
      this.version = version;
      if (moved) {
        const old = was.array as Float32Array, end = many.count * 16;
        old.set(kept.subarray(0, end));
        for (let i = 0; i < end; i += 16) if (Math.abs(old[i + 12] - array[i + 12]) + Math.abs(old[i + 13] - array[i + 13]) + Math.abs(old[i + 14] - array[i + 14]) > most || !old[i + 15]) for (let k = 0; k < 16; k++) old[i + k] = array[i + k];
        kept.set((array as Float32Array).subarray(0, end));
        was.clearUpdateRanges();
        was.addUpdateRange(0, end);
        was.needsUpdate = true;
      }
    } else {
      const [a, b] = [world.elements, mesh.matrixWorld.elements];
      const far = Math.abs(a[12] - b[12]) + Math.abs(a[13] - b[13]) + Math.abs(a[14] - b[14]);
      if (far > most) world.copy(mesh.matrixWorld);
      moved = far > 1e-4 && far <= most;
    }
    this.before.multiplyMatrices(base, world);
    world.copy(mesh.matrixWorld);
    twin.matrixWorld.copy(mesh.matrixWorld);
    twin.visible = moved && !first && (!many || many.count > 0);
    return twin.visible;
  }

  free() {
    this.twin.removeFromParent();
    if (!this.many) return;
    // Les points sont à l'original : on ne rend que ce qui est à nous.
    this.twin.geometry.deleteAttribute('position').setIndex(null);
    this.twin.geometry.dispose();
  }
}

const target = (depthBuffer = false) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: depthBuffer ? THREE.RGBAFormat : THREE.RGFormat, depthBuffer, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });

export class Blur extends Pass {
  /** Le réglage du joueur, de 0 à 1. */
  force = 0.5;
  /** Secondes entre les deux dernières images dessinées. */
  gap = 1 / 60;
  /** La profondeur de l'image du monde, posée par la passe qui la dessine. */
  depth: THREE.Texture | null = null;
  /** Ce qui vole ou roule sans être dans une machine : tôles, obus. */
  readonly movers: THREE.Object3D[] = [];
  private fine = 0;
  private known = false;
  private flow = target(true);
  private rowed = target();
  private tiles = target();
  private near = target();
  private wide = [1, 1];
  private trails = new Map<THREE.Mesh, Trail>();
  private loose = new THREE.Scene();
  private stamp = 0;
  private now = new THREE.Matrix4();
  private back = new THREE.Matrix4();
  private was = new THREE.Matrix4();
  private ride = new THREE.Matrix4();
  private held = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private eye = new THREE.Vector3();
  private nose = new THREE.Vector3();
  private v = new THREE.Vector3();
  private bodies = new Map<THREE.Object3D, { at: THREE.Matrix4; stamp: number }>();
  private ground = quad(GROUND, { ...shared, uGo: { value: new THREE.Matrix4() }, uHull: { value: mats() }, uRide: { value: mats() }, uHulls: { value: 0 } });
  private widest = quad(WIDEST, { tFrom: { value: null }, uWay: { value: new THREE.Vector2() }, uSpan: { value: 1 } });
  private around = quad(AROUND, { tFrom: { value: null } });
  private gather = quad(GATHER, { tDiffuse: { value: null }, tFlow: { value: this.flow.texture }, tNear: { value: this.near.texture }, uStep: shared.uStep, uTile: { value: 16 }, uTick: { value: 0 } }, { PAIRS: 8 });
  private camera!: THREE.PerspectiveCamera;

  constructor(private loom: Threads) {
    super();
    this.enabled = false;
    this.loose.matrixWorldAutoUpdate = false;
  }

  /** D'après la qualité de l'image : 2 en Haute, 1 en Moyenne, 0 en dessous (rien n'est gardé ni calculé). */
  grade({ plain, shadow }: { plain: number; shadow: number }) {
    const fine = plain ? 0 : shadow === 4096 ? 2 : 1;
    if (fine === this.fine) return;
    this.fine = fine;
    const material = this.gather.material as THREE.ShaderMaterial;
    material.defines.PAIRS = fine === 1 ? 5 : 8;
    material.needsUpdate = true;
    this.fit();
  }

  /** L'image a sauté : autre vue, autre taille, retour de mort, arrêt sur image. La prochaine est nette. */
  cut() {
    if (!this.known) return;
    this.known = this.enabled = false;
    this.loom.forget();
    for (const t of this.trails.values()) t.free();
    this.trails.clear();
    this.bodies.clear();
  }

  override setSize(width: number, height: number) {
    this.wide = [width, height];
    this.cut();
    this.fit();
  }
  private fit() {
    const [w, h] = this.wide, { fine } = this;
    // Éteint, il ne garde pas de mémoire sur la carte.
    if (!fine) for (const t of [this.flow, this.rowed, this.tiles, this.near]) t.setSize(1, 1);
    if (!fine) return;
    const step = 3 - fine, most = Math.max(8, h * LONGEST), tile = Math.ceil(most / 2 / step) * step, span = tile / step;
    const [fw, fh] = [Math.ceil(w / step), Math.ceil(h / step)], [tw, th] = [Math.ceil(fw / span), Math.ceil(fh / span)];
    this.flow.setSize(fw, fh);
    this.rowed.setSize(tw, fh);
    this.tiles.setSize(tw, th);
    this.near.setSize(tw, th);
    shared.uPix.value.set(1 / w, 1 / h);
    shared.uStep.value = step;
    shared.uMost.value = most;
    of(this.gather).uTile.value = tile;
    of(this.widest).uSpan.value = span;
  }

  /** Une fois toutes les places à jour, juste avant de dessiner. `machines` : celles qu'on peut voir. */
  look({ camera, held, aiming, gap }: Shot, machines: Iterable<Hulled>) {
    const force = this.force * (aiming ? AIMING : 1);
    if (!this.fine || force <= 0.01 || gap > 0.12 || gap <= 0) return this.cut();
    const { now, back, was, ride, m, eye, nose, v, bodies } = this;
    now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    back.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    // Une coupe que personne n'a annoncée : trop loin, ou tournée trop fort, pour être un mouvement.
    camera.getWorldDirection(v);
    const turned = Math.acos(Math.min(1, Math.max(-1, v.dot(nose))));
    if (this.known && (eye.distanceTo(camera.position) > 2 + LEAP * gap || turned > 0.12 + 7 * gap)) this.cut();
    eye.copy(camera.position);
    nose.copy(v);
    const first = !this.known, most = 0.5 + LEAP * gap;
    if (first) was.copy(now);
    this.known = true;
    this.camera = camera;
    this.stamp++;

    ride.identity();
    let hulls = 0;
    const { uHull, uRide, uGo, uHulls } = of(this.ground) as { uHull: THREE.IUniform<THREE.Matrix4[]>; uRide: THREE.IUniform<THREE.Matrix4[]>; uGo: THREE.IUniform<THREE.Matrix4>; uHulls: THREE.IUniform<number> };
    for (const machine of machines) {
      const { root, body, plan, hitched = [] } = machine, own = root === held;
      for (const part of [{ body, plan }, ...hitched]) {
        let last = bodies.get(part.body);
        if (!last) bodies.set(part.body, (last = { at: part.body.matrixWorld.clone(), stamp: 0 }));
        last.stamp = this.stamp;
        if (v.setFromMatrixPosition(last.at).distanceTo(this.v2.setFromMatrixPosition(part.body.matrixWorld)) > most) last.at.copy(part.body.matrixWorld);
        // `m` : ce que cette caisse a fait depuis l'image d'avant, à l'envers.
        m.copy(part.body.matrixWorld).invert();
        if (own && part.body === body) ride.multiplyMatrices(body.matrixWorld, this.held.copy(last.at).invert());
        if (hulls < HULLS && part.plan && this.v2.distanceTo(eye) < 260) {
          const { w, h, l } = part.plan;
          // Du bas de la caisse à la pointe des mâts : le sable, lui, reste dessous.
          const [bottom, top] = [-h * 0.5, h * 0.5 + (plan?.view ?? 20) * 0.55];
          this.held.makeTranslation(0, (top + bottom) / 2, 0).scale(v.set(w * 0.5 + 2, (top - bottom) / 2, l * 0.5 + 2)).invert();
          uHull.value[hulls].multiplyMatrices(this.held, m).multiply(back);
          if (own) uRide.value[hulls].identity();
          else uRide.value[hulls].multiplyMatrices(was, last.at).multiply(m).multiply(back);
          hulls++;
        }
        last.at.copy(part.body.matrixWorld);
      }
    }
    for (const [body, last] of bodies) if (last.stamp !== this.stamp) bodies.delete(body);
    uHulls.value = hulls;
    uGo.value.multiplyMatrices(was, back);

    let stirs = this.loom.trace(now, was, held, ride, most);
    m.multiplyMatrices(now, ride);
    for (const [mesh, root] of this.loom.rows()) stirs = this.follow(mesh, root === held ? m : was, most, first) || stirs;
    for (const o of this.movers) this.scan(o, most, first, () => (stirs = true));
    for (const [mesh, t] of this.trails) if (t.stamp !== this.stamp) {
      t.free();
      this.trails.delete(mesh);
    }

    const seen = now.equals(was);
    was.copy(now);
    // Rien n'a bougé : rien à étaler.
    this.enabled = !first && (stirs || !seen);
    if (!this.enabled) return;
    const e = camera.projectionMatrix.elements, open = Math.min(2.5, (OPEN * force) / gap);
    // Un grand coup de tête ne doit pas tout noyer.
    const eased = open * (1 - 0.45 * THREE.MathUtils.smoothstep(turned / gap, 1, 4));
    shared.uLens.value.set(e[10], e[14]);
    shared.uOpen.value.set(this.wide[0] * 0.5 * eased, this.wide[1] * 0.5 * eased);
  }
  private v2 = new THREE.Vector3();

  private follow(mesh: THREE.Mesh, base: THREE.Matrix4, most: number, first: boolean) {
    let t = this.trails.get(mesh);
    const fresh = !t;
    if (!t) {
      this.trails.set(mesh, (t = new Trail(mesh)));
      this.loose.add(t.twin);
    }
    t.stamp = this.stamp;
    return t.step(base, most, first || fresh);
  }
  private scan(o: THREE.Object3D, most: number, first: boolean, stirs: () => void) {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.castShadow && this.follow(mesh, this.was, most, first)) stirs();
    for (const child of o.children) this.scan(child, most, first, stirs);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const { flow, rowed, tiles, near, camera } = this;
    const { autoClear } = renderer, shadows = renderer.shadowMap.needsUpdate;
    shared.tDepth.value = this.depth;
    renderer.autoClear = renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(flow);
    renderer.clearDepth();
    this.ground.render(renderer);
    // Au moins les calques de tout le monde : les toiles de vitesse n'en ont pas d'autre.
    renderer.render(this.loom.flows, camera);
    if (this.loose.children.length) renderer.render(this.loose, camera);
    const { tFrom, uWay } = of(this.widest);
    tFrom.value = flow.texture;
    uWay.value.set(1, 0);
    renderer.setRenderTarget(rowed);
    this.widest.render(renderer);
    tFrom.value = rowed.texture;
    uWay.value.set(0, 1);
    renderer.setRenderTarget(tiles);
    this.widest.render(renderer);
    of(this.around).tFrom.value = tiles.texture;
    renderer.setRenderTarget(near);
    this.around.render(renderer);
    const { tDiffuse, uTick } = of(this.gather);
    tDiffuse.value = readBuffer.texture;
    uTick.value = (this.stamp % 8) * 5.588238;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.gather.render(renderer);
    shared.tDepth.value = null;
    renderer.autoClear = autoClear;
    renderer.shadowMap.needsUpdate = shadows;
  }

  override dispose() {
    this.cut();
    for (const t of [this.flow, this.rowed, this.tiles, this.near]) t.dispose();
    for (const q of [this.ground, this.widest, this.around, this.gather]) q.material.dispose(), q.dispose();
  }
}

const mats = () => Array.from({ length: HULLS }, () => new THREE.Matrix4());
const of = (q: FullScreenQuad) => (q.material as THREE.ShaderMaterial).uniforms;
function quad(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines: Record<string, number> = {}) {
  return new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }));
}
