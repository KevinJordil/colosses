import { ahead } from '../ahead';
import * as THREE from 'three';
import { BONES, TALL } from '../crew/body';
import { Figure } from '../crew/figure';
import { OVERLAY } from '../materials';
import { heightAt } from '../terrain';
import { createCloth } from './clay';
import { Act, Mode, RAID } from './kinds';
import type { Person } from './person';
import { AT, dress, FLAME, MUZZLE, N, PISTOL, type Trade } from './wardrobe';

// Tous les équipages en quelques dessins. Un homme est une seule forme (wardrobe.ts) ; la carte graphique lit la place de chacun de ses
// morceaux dans une petite texture, remplie à chaque image : une ligne par homme, quatre cases par morceau.
// Debout, il a le squelette et les pieds des gens du bord (crew/figure.ts). En l'air, à terre ou pendu, on plie ses membres
// selon les angles que donne look.ts.

/** Les angles d'un bonhomme, tels que `look.ts` les écrit. */
export interface Bend {
  lean: number;
  roll: number;
  turn: number;
  up: number;
  armL: number;
  armR: number;
  side: number;
  legL: number;
  legR: number;
  spin: number;
}
interface Body {
  figure: Figure;
  /** D'où il part au dernier dessin : sur quel pont, et où. */
  host: number;
  deck: number;
  at: THREE.Vector3;
  seen: number;
  clock: number;
  loose: boolean;
  /** En chute d'une marche : ce qui lui reste à descendre, sa vitesse ; puis l'amorti dans les genoux. */
  lag: number;
  fall: number;
  high: number;
  soft: number;
  /** Passage d'une façon de bouger à l'autre : la pose d'avant s'efface en un clin d'œil. */
  fade: number;
  /** Les quelques pas qui le calent devant un volant : pour l'œil seulement. */
  slide: THREE.Vector3;
  /** Ses morceaux autour de lui : à cette image, et quand il a changé d'allure. */
  now: THREE.Matrix4[];
  from: THREE.Matrix4[];
  /** Bout de ce qu'il tient, et sa main droite, dans le monde. */
  tip: THREE.Vector3;
  fist: THREE.Vector3;
  /** Il est descendu dans le sable ; et la pente sur laquelle il est couché. */
  sand: boolean;
  lie: THREE.Quaternion;
}

/** Au-delà de tant de fois sa taille, plus de coutures ni de rivets ; puis la forme simplifiée suffit. */
const CLOSE = 3.6;
const NEAR = 15;
/** Au-delà, on ne le fait bouger qu'une image sur trois. */
const FAR = 32;
/** Corpulence : l'abordeur dépasse tout le monde, le pillard se faufile. */
const BUILD: Record<Trade, number> = { tireur: 1.04, abordeur: 1.1, pillard: 0.96, mecano: 1, capitaine: 1.06 };
const TRADES: Trade[] = ['tireur', 'abordeur', 'pillard', 'mecano', 'capitaine'];

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const [a, b, c, d, p0, p1, s0, s1, fwd, left] = Array.from({ length: 10 }, () => new THREE.Vector3());
const [q0, q1, q2] = Array.from({ length: 3 }, () => new THREE.Quaternion());
const [root, world, mat, hip, chest, joint, out] = Array.from({ length: 7 }, () => new THREE.Matrix4());
const e = new THREE.Euler();
/** Ce qui couche un homme debout sur la pente qu'il a sous lui ; `far` : de quelle longueur il la sent. */
function slope(x: number, z: number, far: number, to: THREE.Quaternion) {
  up.set(heightAt(x - far, z) - heightAt(x + far, z), 2 * far, heightAt(x, z - far) - heightAt(x, z + far)).normalize();
  return to.setFromUnitVectors(Y, up);
}
const up = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
const UPRIGHT = new Set<Act>([Act.idle, Act.walk, Act.run, Act.shoot, Act.swing, Act.hurl, Act.fix, Act.hit, Act.smash, Act.loot, Act.cheer, Act.rise, Act.lost]);
/** Ces gestes prennent la main droite : l'outil passe à la ceinture ou dans le dos. */
const EMPTY = new Set<Act>([Act.swing, Act.hurl, Act.loot, Act.hang, Act.climb]);
const { clamp, smoothstep } = THREE.MathUtils;

/** Où est chaque morceau de chaque homme : une matrice, quatre cases. */
function woven<T extends THREE.Material>(material: T, slots: THREE.DataTexture, key: string): T {
  const before = material.onBeforeCompile;
  material.defines = { ...material.defines, USE_BATCHING: '', HERD: '' };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uFolk = { value: slots };
    shader.vertexShader = shader.vertexShader
      .replace('#include <batching_pars_vertex>', 'uniform highp sampler2D uFolk; attribute float aPart; attribute float aRow;')
      .replace('#include <batching_vertex>', /* glsl */ `
      ivec2 cell = ivec2(int(aPart + 0.5) * 4, int(aRow + 0.5));
      mat4 batchingMatrix = mat4(texelFetch(uFolk, cell, 0), texelFetch(uFolk, cell + ivec2(1, 0), 0), texelFetch(uFolk, cell + ivec2(2, 0), 0), texelFetch(uFolk, cell + ivec2(3, 0), 0));`)
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalMatrix * (mat3(batchingMatrix) * objectNormal);');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

/** De près, de loin, ou seulement l'ombre : elle se contente de la forme simplifiée. */
type Sight = 'near' | 'mid' | 'far' | 'shade';
/** Tous ceux d'un même métier, vus de la même façon. */
class Rank {
  readonly mesh: THREE.InstancedMesh;
  private rows: THREE.InstancedBufferAttribute;
  private shift: THREE.InstancedBufferAttribute;
  count = 0;
  constructor(parent: THREE.Object3D, name: string, private sight: Sight, from: THREE.BufferGeometry, material: THREE.Material, shadow: THREE.Material, private most: number) {
    const geo = new THREE.BufferGeometry();
    for (const [key, at] of Object.entries(from.attributes)) geo.setAttribute(key, at);
    from.boundingSphere ?? from.computeBoundingSphere();
    geo.boundingSphere = from.boundingSphere;
    geo.setAttribute('aRow', (this.rows = new THREE.InstancedBufferAttribute(new Float32Array(most), 1)));
    geo.setAttribute('aShift', (this.shift = new THREE.InstancedBufferAttribute(new Float32Array(most), 1)));
    const mesh = (this.mesh = new THREE.InstancedMesh(geo, material, most));
    mesh.name = name;
    for (let i = 0; i < most; i++) mesh.setMatrixAt(i, mat.identity());
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    for (const at of [this.rows, this.shift, mesh.instanceColor!]) at.setUsage(THREE.DynamicDrawUsage);
    mesh.customDepthMaterial = shadow;
    mesh.frustumCulled = mesh.visible = false;
    mesh.receiveShadow = true;
    mesh.castShadow = sight === 'shade';
    if (sight === 'shade') {
      // Personne à l'image, tout le monde dans l'ombre.
      mesh.onBeforeShadow = () => {
        mesh.count = this.count;
      };
      mesh.onAfterShadow = () => {
        mesh.count = 0;
      };
    }
    // La passe de profondeur ne sait pas les mettre en pose : elle les dessinerait tout raides au centre du monde.
    mesh.layers.set(OVERLAY);
    parent.add(mesh);
  }
  clear() {
    this.count = 0;
  }
  put(row: number, tint: THREE.Color, grain: number) {
    if (this.count >= this.most) return;
    this.rows.setX(this.count, row);
    this.shift.setX(this.count, grain);
    this.mesh.setColorAt(this.count, tint);
    this.count++;
  }
  show() {
    const { mesh, count } = this;
    mesh.count = this.sight === 'shade' ? 0 : count;
    mesh.visible = count > 0;
    if (!count) return;
    for (const at of [this.rows, this.shift, mesh.instanceColor!]) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, count * at.itemSize);
      at.needsUpdate = true;
    }
  }
}

/** Un volant dans le monde (boarding/flank.ts) : centre, axe, droite, haut, rayon, angle, et où se tenir. */
export interface Helm {
  at: THREE.Vector3;
  out: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  r: number;
  turn: number;
  speed: number;
  stand: THREE.Vector3;
}

export class Troupe {
  /** Mes yeux, quand je suis sur le pont : rien ne passe à moins de quarante centimètres. */
  eye: THREE.Vector3 | null = null;
  /** La boîte de chaque morceau, par métier. */
  private boxes = new Map<Trade, THREE.Box3[]>();
  private ranks = new Map<string, Rank>();
  /** De plus près : taillés pendant qu'on joue. En attendant, la forme de loin fait l'affaire. */
  private fresh: Rank[] = [];
  private data: Float32Array;
  private slots: THREE.DataTexture;
  private row = 0;
  private frame = 0;
  private known = new WeakMap<Person, Body>();

  /** `aim` : où se trouve ce qu'il vise ; faux s'il ne vise rien. */
  constructor(parent: THREE.Object3D, private most: number, private aim: (u: Person, out: THREE.Vector3) => boolean, private helm: (u: Person) => Helm | null) {
    this.data = new Float32Array(most * N * 16);
    this.slots = new THREE.DataTexture(this.data, N * 4, most, THREE.RGBAFormat, THREE.FloatType);
    const cloth = woven(createCloth(), this.slots, 'troupe-tissee');
    const shadow = woven(new THREE.MeshDepthMaterial(), this.slots, 'troupe-ombre');
    for (const kind of TRADES) {
      const { position, aPart } = dress(kind, 'far').attributes;
      const boxes = Array.from({ length: N }, () => new THREE.Box3());
      for (let i = 0; i < position.count; i++) boxes[Math.round(aPart.getX(i))].expandByPoint(a.fromBufferAttribute(position, i));
      this.boxes.set(kind, boxes);
    }
    const rank = (kind: Trade, sight: Sight, geo: THREE.BufferGeometry) => {
      const r = new Rank(parent, `${kind}-${sight}`, sight, geo, cloth, shadow, kind === 'capitaine' ? 12 : most);
      this.ranks.set(kind + sight, r);
      return r;
    };
    for (const kind of TRADES) for (const sight of ['far', 'shade'] as const) rank(kind, sight, dress(kind, 'far'));
    for (const sight of ['mid', 'near'] as const) for (const kind of TRADES) ahead(() => dress(kind, sight), (geo) => void this.fresh.push(rank(kind, sight, geo)));
  }

  clear() {
    this.row = 0;
    this.frame++;
    for (const r of this.ranks.values()) r.clear();
  }
  show() {
    for (const r of this.ranks.values()) r.show();
    // Tout juste taillé : dessiné une fois sans personne, pour que la carte graphique l'ait déjà quand on en aura besoin.
    const [first] = this.fresh.splice(0, 1);
    if (first) first.mesh.visible = true;
    if (this.row) this.slots.needsUpdate = true;
  }

  /** Bout de son outil : là où brûle le chalumeau, d'où part la balle. */
  tip(u: Person) {
    return this.known.get(u)?.tip;
  }
  /** Sa main droite : la corde en part. */
  fist(u: Person) {
    return this.known.get(u)?.fist;
  }

  draw(u: Person, o: Bend, tint: THREE.Color, close: boolean, away: number, time: number) {
    if (this.row >= this.most) return;
    const kind = u.kind as Trade;
    let body = this.known.get(u);
    if (!body) {
      const blank = () => Array.from({ length: N }, () => new THREE.Matrix4());
      this.known.set(u, (body = { figure: new Figure(1), host: -2, deck: -1, at: new THREE.Vector3(), seen: time - 1, clock: u.id % 7, loose: false, lag: 0, fall: 0, high: 0, soft: 0, fade: 0, slide: new THREE.Vector3(), now: blank(), from: blank(), tip: new THREE.Vector3(), fist: new THREE.Vector3(), sand: false, lie: new THREE.Quaternion() }));
      const mine = body;
      body.figure.place = (_foot, p, q) => {
        // Sur une dune, chaque pied trouve son sable et se couche dessus ; un pont est plat.
        if (!mine.sand) return true;
        p.y = heightAt(p.x, p.z);
        q.premultiply(slope(p.x, p.z, 0.12 * mine.figure.s, q2));
        return true;
      };
      // À la ceinture ou en travers du dos, selon la longueur de l'outil.
      body.figure.tool = kind === 'tireur' || kind === 'mecano' || kind === 'capitaine' ? 'pelle' : 'marteau';
      body.figure.held = 1;
    }
    const { figure: g, now } = body;
    g.s = (u.tall * BUILD[kind]) / TALL;
    // De très loin, une pose sur trois suffit.
    if (away > FAR * u.tall && time - body.seen < 0.045 && (u.id + this.frame) % 3) return this.lay(u, body, kind, tint, close, away);
    const dt = Math.min(0.1, Math.max(0, time - body.seen));
    const gap = time - body.seen > 0.3;
    body.seen = time;
    body.clock += dt;
    const loose = !UPRIGHT.has(u.act) || u.mode === Mode.air || u.mode === Mode.rope;
    if (loose !== body.loose && !gap) {
      body.fade = 1;
      for (let i = 0; i < N; i++) body.from[i].copy(now[i]);
    }
    if (loose) this.limp(u, o, g, kind);
    else {
      this.stand(u, o, body, dt, gap || body.loose, kind);
      // Ses cotes sont prises sur le pont : on les ramène autour de lui.
      for (let i = 0; i < 16; i++) now[i].copy(g.mats[i]).premultiply(mat.makeTranslation(body.slide.x - g.pos.x, body.high - g.pos.y, body.slide.z - g.pos.z));
    }
    if (loose) for (let i = 0; i < 16; i++) now[i].copy(g.mats[i]);
    body.loose = loose;
    // À terre sur une dune, il épouse la pente.
    if (loose && u.mode === Mode.sand && (u.act === Act.dead || u.act === Act.down || u.act === Act.roll)) slope(u.p.x, u.p.z, 0.5 * u.tall, q1);
    else q1.identity();
    body.lie.slerp(q1, gap ? 1 : 1 - Math.exp(-dt * 12));
    this.wear(u, now, body, kind, loose);
    if (body.fade > 0) {
      body.fade = Math.max(0, body.fade - dt / 0.18);
      const w = body.fade * body.fade * (3 - 2 * body.fade);
      if (w > 0) for (let i = 0; i < N; i++) {
        body.from[i].decompose(p0, q0, s0);
        now[i].decompose(p1, q1, s1);
        if (s1.x > 1e-6 && s0.x > 1e-6) now[i].compose(p1.lerp(p0, w * +(p0.distanceTo(p1) < 2 * u.tall)), q1.slerp(q0, w), s1.lerp(s0, w));
      }
    }
    this.lay(u, body, kind, tint, close, away);
  }

  /** Le pose dans le monde, et l'inscrit au dessin. */
  private lay(u: Person, { now, tip, fist, lie }: Body, kind: Trade, tint: THREE.Color, close: boolean, away: number) {
    world.compose(u.p, q2.setFromAxisAngle(Y, u.face - u.yaw).premultiply(lie), ONE);
    const at = this.row * N * 16;
    for (let i = 0; i < N; i++) out.multiplyMatrices(world, now[i]).toArray(this.data, at + i * 16);
    if (this.eye && away < 2.4 * u.tall && this.spare(u, kind, at)) return;
    const flame = kind === 'mecano';
    if (kind === 'capitaine') tip.fromArray(PISTOL).applyMatrix4(now[AT.gear]).applyMatrix4(world);
    else tip.fromArray(flame ? FLAME : MUZZLE).applyMatrix4(now[flame ? AT.gear : AT.tool]).applyMatrix4(world);
    fist.set(0, -BONES.grip, 0).applyMatrix4(now[AT.handR]).applyMatrix4(world);
    const sight = away > NEAR * u.tall ? 'far' : away > CLOSE * u.tall ? 'mid' : 'near';
    const rank = this.ranks.get(kind + sight) ?? this.ranks.get(`${kind}mid`) ?? this.ranks.get(`${kind}far`)!;
    rank.put(this.row, tint, u.id % 23);
    if (close) this.ranks.get(`${kind}shade`)!.put(this.row, tint, u.id % 23);
    this.row++;
  }

  /** Trop près de mes yeux : on efface l'outil ou le bras qui me passe devant. Vrai si c'est tout son corps. */
  private spare(u: Person, kind: Trade, at: number) {
    const boxes = this.boxes.get(kind)!, least = 0.24 * u.tall;
    const near = (i: number) => {
      out.fromArray(this.data, at + i * 16);
      const k = out.getMaxScaleOnAxis();
      return k > 1e-6 && !boxes[i].isEmpty() && boxes[i].distanceToPoint(a.copy(this.eye!).applyMatrix4(out.invert())) * k < least;
    };
    if ([AT.head, AT.torso, AT.pelvis].some(near)) return true;
    const wipe = (...parts: number[]) => { for (const i of parts) NONE.toArray(this.data, at + i * 16); };
    for (const i of [0, 1]) {
      const arm = [AT.armL, AT.foreL, AT.handL].map((p) => p + i), held = i ? [AT.tool] : kind === 'abordeur' || kind === 'capitaine' ? [AT.gear] : [];
      const first = arm.findIndex(near);
      if (first >= 0) wipe(...arm.slice(first), ...held);
      else if (held.some(near)) wipe(...held);
    }
    for (const i of [AT.gear, AT.tool, AT.back, AT.tailL, AT.tailR, AT.capL, AT.capR]) if (near(i)) wipe(i);
    return false;
  }

  /** Les deux mains sur un volant : il tire d'un côté, pousse de l'autre, et reprend plus loin. */
  private crank(u: Person, g: Figure, body: Body, w: Helm, dt: number) {
    const { s } = g;
    // Du monde au repère de son pont.
    q2.setFromAxisAngle(Y, u.yaw - u.face);
    const home = (p: THREE.Vector3, into: THREE.Vector3) => into.copy(p).sub(u.p).applyQuaternion(q2).add(body.at);
    // Il se cale devant : quelques pas que le jeu ne compte pas.
    home(w.stand, d).sub(body.at).setY(0).clampLength(0, 0.95 * u.tall);
    body.slide.lerp(d, 1 - Math.exp(-dt * 7));
    g.pos.add(body.slide);
    const [out3, right, up, mid] = [w.out, w.right, w.up].map((p) => p.clone().applyQuaternion(q2)).concat(home(w.at, new THREE.Vector3()));
    g.yaw = Math.atan2(-out3.x, -out3.z);
    const load = clamp(w.speed / 5, -1, 1);
    g.stance = 1.9;
    g.lean = 0.2 + 0.12 * Math.abs(load);
    g.twist = load * 0.4;
    g.crouch = Math.max(g.crouch, 0.14 + 0.16 * Math.abs(load));
    g.look = mid;
    for (const i of [0, 1] as const) {
      // Chaque main suit la jante, puis revient en prendre un autre morceau ; jamais les deux ensemble.
      const n = Math.floor(w.turn / 1.4 + i * 0.5), on = w.turn - (n - i * 0.5) * 1.4 - 0.7;
      const at = (i ? -0.1 : Math.PI + 0.1) + on;
      c.copy(mid).addScaledVector(right, Math.cos(at) * w.r).addScaledVector(up, Math.sin(at) * w.r);
      const along = b.copy(right).multiplyScalar(-Math.sin(at)).addScaledVector(up, Math.cos(at)).multiplyScalar(i ? 1 : -1);
      a.copy(out3).addScaledVector(Y, -0.35);
      g.grab(i, `volant${n & 1}`, c.addScaledVector(out3, 0.01 * s), a, along);
    }
  }

  /** Sur ses pieds, dans le repère du pont : ce que fait la machine ne fait pas glisser ses semelles. */
  private stand(u: Person, o: Bend, body: Body, dt: number, anew: boolean, kind: Trade) {
    const { figure: g, at } = body;
    const { x, y, z } = u.at;
    const { act } = u;
    const T = u.tall;
    const far = Math.hypot(x - at.x, y - at.y, z - at.z);
    // Le jeu le descend d'une marche en deux images ; lui, il tombe, et il amortit.
    const drop = at.y - y;
    const sand = (body.sand = u.mode === Mode.sand);
    if (anew || u.at.host !== body.host || u.at.deck !== body.deck || far > 1.6 * T) {
      g.put(a.set(x, y, z), u.yaw);
      body.lag = body.fall = 0;
      anew = true;
    } else if (drop > 0.08 * T && !sand) body.lag = Math.min(body.lag + drop, 1.5 * T);
    if (body.lag > 0) {
      body.fall += 11 * T * dt;
      body.lag -= body.fall * dt;
      if (body.lag <= 0) body.lag = 0, body.soft = Math.min(1, body.fall / (3 * T)), body.fall = 0;
    } else body.soft = Math.max(0, body.soft - dt * 3);
    if (dt > 0) g.vel.set((x - at.x) / dt, 0, (z - at.z) / dt).clampLength(0, 4 * T);
    if (anew) g.vel.set(0, 0, 0);
    at.set(x, y, z);
    body.host = u.at.host;
    body.deck = u.at.deck;
    g.pos.copy(at);
    // En l'air, sa position est celle du bassin, et les pieds ne tiennent plus à rien.
    g.footwork = body.lag > 0 ? 'vide' : 'sol';
    body.high = body.lag > 0 ? body.lag + 0.5 * T : 0;
    // Le sable reprend ceux qui se sont perdus.
    if (act === Act.lost) body.high = (o.up * T) / 2;
    g.pos.y += body.lag > 0 ? body.high : 0;
    g.yaw = u.yaw;
    g.kneel = g.wipe = g.guard = g.twist = g.glance = g.lean = 0;
    g.stance = 1;
    g.crouch = 0.35 * body.soft;
    g.look = null;
    const armed = !EMPTY.has(act) && !(kind === 'mecano' && act === Act.fix);
    g.held = clamp(g.held + dt * (armed ? 6 : -8), 0, 1);
    fwd.set(Math.sin(u.yaw), 0, Math.cos(u.yaw));
    left.set(Math.cos(u.yaw), 0, -Math.sin(u.yaw));
    const speed = g.vel.length() / T;
    const t = body.clock;
    const { beat } = u;
    // Rien pour les mains tant qu'il n'a pas de corps : les poses du buste se prennent sur l'image d'avant.
    if (anew) g.update(0);
    const wheel = sand || body.lag > 0 ? null : this.helm(u);
    if (wheel) {
      g.held = 0;
      this.crank(u, g, body, wheel, dt);
      g.update(dt);
      return;
    }
    body.slide.multiplyScalar(Math.exp(-dt * 7));
    g.pos.add(body.slide);
    switch (act) {
      case Act.fix:
        // Un genou au sol, il soude la tôle devant lui.
        g.kneel = 1;
        g.lean = 0.16;
        c.copy(at).addScaledVector(fwd, 0.4 * T);
        c.x += Math.sin(t * 1.1) * 0.05 * T;
        g.look = c;
        g.labour('chalumeau', c, Y, t, dt);
        break;
      case Act.shoot:
        this.fire(u, g, kind);
        break;
      case Act.hit:
      case Act.smash:
        this.strike(o, g, kind, act === Act.smash);
        break;
      case Act.loot: {
        // À genoux, il fourre à deux mains tout ce qu'il trouve.
        g.kneel = 1;
        g.lean = 0.5 + 0.1 * Math.sin(t * 9);
        for (const i of [0, 1] as const) {
          const k = Math.sin(t * 9 + i * Math.PI);
          c.copy(at).addScaledVector(fwd, (0.36 + 0.09 * k) * T).addScaledVector(left, (i ? -0.09 : 0.09) * T).addScaledVector(Y, (0.1 + 0.13 * Math.max(0, -k)) * T);
          g.grab(i, 'pille', c, a.copy(Y).addScaledVector(fwd, -0.5), b.copy(left).addScaledVector(fwd, 0.3));
        }
        g.look = c.copy(at).addScaledVector(fwd, 0.45 * T);
        break;
      }
      case Act.swing: {
        // Le grappin tourne au-dessus de la tête : on le voit venir de loin.
        const w = t * 9;
        g.stance = 1.8;
        g.twist = Math.sin(w) * 0.12;
        g.guard = 0.4;
        this.hold(g, 1, 'fronde', -0.3 + Math.cos(w) * 0.07, 0.83, 0.02 + Math.sin(w) * 0.07, [0, -1, -0.2], [1, 0, 0]);
        this.carry(u, g, kind, speed, true);
        break;
      }
      case Act.hurl: {
        const k = smoothstep(beat, 0, 0.16);
        g.lean = 0.1 + 0.35 * k;
        g.stance = 2;
        g.twist = -0.3 + 0.7 * k;
        this.hold(g, 1, 'fronde', -0.3 + 0.12 * k, 0.86 - 0.4 * k, -0.15 + 0.68 * k, [0, -1 + k, -0.2 - 0.8 * k], [1, 0, 0]);
        this.carry(u, g, kind, speed, true);
        break;
      }
      case Act.cheer:
        g.guard = 0.6;
        this.hold(g, 1, 'hourra', -0.3, 0.78 + Math.abs(Math.sin(t * 9)) * 0.06, 0.05, [0, -1, 0], kind === 'abordeur' || kind === 'pillard' ? [0, 0.3, 1] : [0, 1, 0.25]);
        this.carry(u, g, kind, speed, true);
        break;
      case Act.lost:
        // De grands signes à une machine qui ne reviendra pas.
        this.hold(g, 0, 'signe', 0.32 + Math.sin(t * 9) * 0.16, 0.8, 0.05, [0, -1, 0], [0, 0, 1]);
        g.free(1);
        break;
      default:
        this.carry(u, g, kind, speed, false);
        if (act === Act.idle || act === Act.rise) g.glance = Math.sin(t * 0.5) * 0.7;
    }
    g.update(dt);
  }

  /** La main `side` tient quelque chose à cet endroit du buste, en mètres d'un homme de `TALL` : +X à sa gauche, Y depuis la taille, +Z devant. */
  private hold(g: Figure, side: 0 | 1, key: string, x: number, y: number, z: number, wrist: readonly [number, number, number], axis: readonly [number, number, number]) {
    const trunk = g.mats[1];
    c.set(x, y, z).applyMatrix4(trunk).addScaledVector(g.vel, 1 / 60);
    g.grab(side, key, c, a.fromArray(wrist).transformDirection(trunk), b.fromArray(axis).transformDirection(trunk));
  }

  /** Comment il se tient quand il ne fait rien de spécial : sa silhouette de tous les jours. `left` : la main gauche seulement. */
  private carry(u: Person, g: Figure, kind: Trade, speed: number, half: boolean) {
    const hurry = speed > 1.9 || u.act === Act.run;
    if (kind === 'tireur') {
      if (half) return g.free(0);
      if (hurry || u.owner.id !== u.at.host) {
        // Au trot, le fusil en travers du corps.
        this.hold(g, 1, 'trot', -0.17, 0.03, 0.24, [0.1, -0.35, -1], [0.62, 0.76, 0.12]);
        this.hold(g, 0, 'trot', 0.1, 0.36, 0.29, [0.5, -0.5, -0.7], [0.62, 0.76, 0.12]);
      } else {
        // Sur l'épaule, le canon plus haut que le chapeau.
        this.hold(g, 1, 'epaule', -0.19, 0.12, 0.26, [0, -0.6, -0.8], [-0.12, 0.8, -0.6]);
        g.free(0);
      }
    } else if (kind === 'abordeur') {
      // Le bouclier devant l'épaule gauche, prêt.
      const run = hurry ? 0.06 : 0;
      this.hold(g, 0, 'bouclier', 0.27, 0.08 + run, 0.27, [-0.15, -0.35, -1], [0, 1, -0.2]);
      if (!half) {
        if (hurry) this.hold(g, 1, 'charge', -0.32, 0.3, 0.12, [0, -1, -0.3], [-0.1, 0.55, 0.8]);
        else this.hold(g, 1, 'epaule', -0.26, 0.1, 0.25, [0, -0.6, -0.8], [-0.25, 0.8, -0.5]);
      }
    } else if (kind === 'pillard') {
      // Courbé sous le sac, une main sur la sangle.
      const full = Math.min(1, u.load / (RAID.sack * u.might));
      g.lean = 0.26 + 0.24 * full + (hurry ? 0.1 : 0);
      g.crouch = Math.max(g.crouch, 0.1 + 0.16 * full);
      this.hold(g, 0, 'sangle', 0.13, 0.27, 0.2, [0.7, -0.7, -0.3], [-0.2, 0.9, -0.3]);
      if (!half) {
        if (full > 0.3) this.hold(g, 1, 'sangle', -0.13, 0.27, 0.2, [-0.7, -0.7, -0.3], [0.5, -0.4, 0.7]);
        else g.free(1);
      }
    } else if (kind === 'mecano') {
      g.free(0);
      if (half) return;
      // La clé sur l'épaule ; au repos, il s'essuie parfois les mains.
      const rub = u.act === Act.idle && speed < 0.05 && Math.sin(this.time(u) * 0.35 + u.id) > 0.55;
      if (rub) {
        g.free(1);
        g.wipe = 1;
        g.held = Math.max(0, g.held - 0.25);
      } else this.hold(g, 1, 'epaule', -0.24, 0.11, 0.25, [0, -0.6, -0.8], [-0.1, 0.82, -0.55]);
    } else {
      g.free(0);
      if (!half) g.free(1);
    }
  }
  private time(u: Person) {
    return this.known.get(u)!.clock;
  }

  /** Épaulé, de profil : la crosse à la joue, le canon sur ce qu'il vise. Le recul le pousse. */
  private fire(u: Person, g: Figure, kind: Trade) {
    const kick = Math.max(0, 1 - u.beat * 5) ** 2;
    let pitch = 0;
    if (this.aim(u, d)) {
      d.sub(u.p);
      pitch = clamp(Math.atan2(d.y - u.tall * 0.8, Math.hypot(d.x, d.z)), -0.75, 0.6);
    }
    g.lean = 0.1 - kick * 0.14 - pitch * 0.35;
    g.crouch = Math.max(g.crouch, 0.12);
    g.stance = 2.3;
    const [cos, sin] = [Math.cos(pitch + kick * 0.09), Math.sin(pitch + kick * 0.09)];
    const along = b.copy(fwd).multiplyScalar(cos).addScaledVector(Y, sin);
    const down = a.copy(fwd).multiplyScalar(sin).addScaledVector(Y, -cos);
    const k = g.s;
    if (kind === 'capitaine') {
      // Au pistolet, bras gauche tendu.
      g.yaw = u.yaw - 0.35;
      c.copy(g.pos).addScaledVector(Y, (1.34 + kick * 0.1) * k).addScaledVector(fwd, 0.58 * k).addScaledVector(left, 0.12 * k);
      g.grab(0, 'tir', c, along.negate(), down);
      g.free(1);
      return;
    }
    g.yaw = u.yaw - 0.75;
    g.look = d.copy(g.pos).addScaledVector(Y, 1.5 * k).addScaledVector(along, 9 * k);
    c.copy(g.pos).addScaledVector(Y, 1.375 * k).addScaledVector(along, (0.2 - kick * 0.07) * k).addScaledVector(left, -0.1 * k);
    g.grab(1, 'tir', c, down, along);
    g.grab(0, 'tir', c.addScaledVector(along, 0.46 * k), down, along);
  }

  /** Un grand coup de haut en bas. Le mécano et le capitaine y mettent les deux mains ; l'abordeur garde son bouclier. */
  private strike(o: Bend, g: Figure, kind: Trade, heavy: boolean) {
    const k = g.s * TALL;
    // 0 : levé derrière l'épaule. 1 : abattu.
    const down = clamp((o.armR + 2.9) / 2.4, 0, 1);
    const both = kind === 'mecano' || kind === 'capitaine' || (heavy && kind === 'pillard');
    const angle = (both ? 2.5 : 2.75) - down * (both ? 2.1 : 2.0);
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    c.copy(g.pos).addScaledVector(fwd, (0.1 + sin * 0.24) * k).addScaledVector(Y, (0.66 - cos * (both ? 0.17 : 0.3)) * k);
    if (!both) c.addScaledVector(left, -0.17 * k);
    const along = a.copy(fwd).multiplyScalar(Math.sin(angle + 0.5)).addScaledVector(Y, -Math.cos(angle + 0.5));
    const back = b.copy(fwd).multiplyScalar(Math.cos(angle + 0.5)).addScaledVector(Y, Math.sin(angle + 0.5));
    g.grab(1, 'coup', c, back, along);
    if (both) g.grab(0, 'coup', c.addScaledVector(along, -0.09 * k), back, along);
    else if (kind === 'abordeur') this.hold(g, 0, 'bouclier', 0.2, 0.16, 0.34, [-0.1, -0.3, -1], [0, 1, -0.1]);
    else this.hold(g, 0, 'garde', 0.2, 0.3, 0.3, [0, -0.6, -0.8], [0, 0.5, 0.5]);
    g.lean = o.lean * (heavy ? 0.8 : 0.6);
    g.twist = both ? 0 : -0.35 + 0.6 * down;
    g.crouch = Math.max(g.crouch, (heavy ? 0.35 : 0.22) * down);
    g.stance = 1.8;
  }

  /** En l'air, à terre, pendu : chaque membre à son angle, coudes et genoux pliés. */
  private limp(u: Person, o: Bend, g: Figure, kind: Trade) {
    const { s, mats } = g;
    root.makeRotationY(u.yaw + o.turn);
    if (o.spin || o.roll) root.multiply(mat.makeRotationFromEuler(e.set(o.spin, 0, o.roll)).setPosition(0, 0.8, 0)).multiply(mat.makeTranslation(0, -0.8, 0));
    root.premultiply(mat.makeScale(s, s, s));
    root.elements[13] += (o.up * u.tall) / 2;
    const flat = u.act === Act.dead || u.act === Act.down;
    if (flat) root.multiply(mat.makeRotationX(o.lean).setPosition(0, 0.12, 0)).multiply(mat.makeTranslation(0, -0.12, 0));
    const lean = flat ? 0 : o.lean;
    mats[0].copy(hip.copy(root).multiply(mat.makeTranslation(0, BONES.hip, 0)).multiply(mat.makeRotationX(lean * 0.4)));
    mats[1].copy(chest.copy(hip).multiply(mat.makeRotationX(lean * 0.6).setPosition(0, BONES.waist, 0)));
    mats[2].copy(chest).multiply(mat.makeRotationX(-lean * 0.5).setPosition(0, BONES.neck, 0.008));
    for (const i of [0, 1] as const) {
      const w = i ? -1 : 1;
      const swing = i ? o.armR : o.armL, bent = 0.35 + 0.35 * Math.max(0, Math.sin(-swing));
      joint.copy(chest).multiply(mat.makeRotationFromEuler(e.set(swing + bent * 0.4, 0, w * (0.1 + Math.abs(o.side)))).setPosition(w * BONES.shoulderX, BONES.shoulder, 0));
      mats[3 + i].copy(joint);
      mats[5 + i].copy(joint.multiply(mat.makeRotationX(-bent).setPosition(0, -BONES.arm, 0)));
      mats[7 + i].copy(joint.multiply(mat.makeTranslation(0, -BONES.forearm, 0)));
      const lift = i ? o.legR : o.legL, knee = 0.2 + 1.1 * Math.max(0, -lift) + 0.4 * Math.max(0, lift);
      joint.copy(hip).multiply(mat.makeRotationX(lift).setPosition(w * BONES.hipX, 0, 0));
      mats[9 + i].copy(joint);
      mats[11 + i].copy(joint.multiply(mat.makeRotationX(knee).setPosition(0, -BONES.thigh, 0)));
      mats[13 + i].copy(joint.multiply(mat.makeRotationX(0.15).setPosition(0, -BONES.shin, 0)));
    }
    // Pendu, il a besoin de ses deux mains : l'outil est dans le dos. Sinon il ne le lâche pas.
    if (EMPTY.has(u.act) || kind === 'mecano') mats[15].copy(chest).multiply(kind === 'pillard' || kind === 'abordeur' ? BELT : BACK);
    else mats[15].copy(mats[8]).multiply(FIST);
    g.held = EMPTY.has(u.act) ? 0 : 1;
  }

  /** Ce qui n'est pas son corps : le bouclier, le sac, le chalumeau, et la toile qui suit les jambes. */
  private wear(u: Person, now: THREE.Matrix4[], body: Body, kind: Trade, loose: boolean) {
    const gear = now[AT.gear], [tailL, tailR, back] = [now[AT.tailL], now[AT.tailR], now[AT.back]];
    gear.copy(NONE), tailL.copy(NONE), tailR.copy(NONE), back.copy(NONE);
    // Les épaulières ne suivent les bras qu'à moitié.
    for (const i of [0, 1] as const) {
      now[AT.armL + i].decompose(p0, q0, s0);
      now[AT.torso].decompose(p1, q1, s1);
      now[AT.capL + i].compose(p0, q1.slerp(q0, 0.4), s0);
    }
    const { figure: g } = body;
    const pelvis = now[AT.pelvis], trunk = now[AT.torso];
    if (kind === 'mecano') {
      // Le chalumeau sort quand la clé rentre.
      if (u.act === Act.fix && !loose && g.held < 0.5) {
        gear.copy(now[AT.handR]).multiply(FIST);
        now[AT.tool].copy(trunk).multiply(BACK);
      } else if (u.act === Act.fix) now[AT.tool].copy(trunk).multiply(BACK);
      return;
    }
    if (kind === 'capitaine') gear.copy(now[AT.handL]).multiply(FIST);
    if (kind === 'pillard') {
      // Plat à l'aller, énorme au retour.
      const full = Math.min(1.5, u.load / (RAID.sack * u.might));
      const big = 0.62 + 0.42 * Math.sqrt(full);
      gear.copy(trunk).multiply(mat.makeRotationFromEuler(e.set(-0.1, 0, 0)).scale(s0.set(big, big * (0.86 + 0.14 * Math.min(1, full)), big)).setPosition(0, 0.0, -0.1));
      return;
    }
    if (kind === 'abordeur') {
      if (loose && u.act !== Act.down && u.act !== Act.dead) gear.copy(trunk).multiply(SLUNG);
      else if (loose) gear.copy(now[AT.foreL]).multiply(STRAPPED);
      else {
        // Debout devant lui, face à l'ennemi, penché avec le buste.
        a.set(0, -BONES.grip, 0).applyMatrix4(now[AT.handL]);
        now[AT.torso].decompose(p0, q0, s0);
        q1.setFromAxisAngle(Y, u.yaw + (u.act === Act.hit || u.act === Act.smash ? 0.12 : 0.42));
        gear.compose(a, q1.slerp(q0, 0.35), s0);
      }
      // La cape pend, et vole quand il court ou qu'il saute.
      const speed = loose ? (u.act === Act.dead || u.act === Act.down ? 0 : 1.4) : g.vel.length() / u.tall;
      trunk.decompose(p0, q0, s0);
      b.set(0, 0, 1).applyQuaternion(q0);
      const lean = Math.asin(clamp(-b.y, -1, 1));
      const swing = loose && !speed ? 0.06 : 0.08 + Math.min(1.1, speed * 0.36) + Math.sin(body.clock * (3 + speed * 3)) * (0.03 + speed * 0.05);
      back.copy(trunk).multiply(mat.makeRotationX(Math.max(0.04, swing + (loose ? 0 : -lean) * 0.9)).setPosition(0, 0.4, -0.13));
      return;
    }
    // Les pans du manteau suivent chacun leur genou ; derrière, il flotte.
    pelvis.decompose(p0, q0, s0);
    q2.copy(q0).invert();
    const turn = [0, 0];
    for (const i of [0, 1] as const) {
      a.setFromMatrixPosition(now[AT.shinL + i]).sub(b.setFromMatrixPosition(now[AT.thighL + i])).applyQuaternion(q2);
      turn[i] = Math.atan2(a.z, Math.hypot(a.x, a.y));
    }
    const speed = loose ? 0.6 : g.vel.length() / u.tall;
    tailL.copy(pelvis).multiply(mat.makeRotationFromQuaternion(q1.setFromAxisAngle(X, -clamp(turn[0], -0.25, 1.35) * 0.8)));
    tailR.copy(pelvis).multiply(mat.makeRotationFromQuaternion(q1.setFromAxisAngle(X, -clamp(turn[1], -0.25, 1.35) * 0.8)));
    const behind = Math.max(0, -Math.min(turn[0], turn[1])) * 0.75 + Math.min(0.35, speed * 0.1) + Math.sin(body.clock * 5) * 0.03 * Math.min(1, speed);
    back.copy(pelvis).multiply(mat.makeRotationX(behind));
  }
}

/** L'outil dans un poing fermé, en travers du dos, à la ceinture ; le bouclier dans le dos, ou sanglé au bras. */
const FIST = new THREE.Matrix4().makeTranslation(0, -BONES.grip, 0);
const BACK = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.45, 'ZXY')).setPosition(-0.13, 0.08, -0.24);
const BELT = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI / 2 + 0.1, 0, 0)).setPosition(-0.25, 0, 0);
const SLUNG = new THREE.Matrix4().makeRotationY(Math.PI).setPosition(0, 0.12, -0.22);
const STRAPPED = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, Math.PI / 2, 0)).setPosition(0.12, -0.18, 0);
