import * as THREE from 'three';
import type { Stage } from '../stage';
import { createCloth, MODEL, SCULPT } from './clay';
import { Act, Mode, TALL } from './kinds';
import type { Person } from './person';
import { Troupe, type Helm } from './troupe';
import type { Units } from './units';

/** Les deux camps d'un abordage. Les mêmes que dans boarding.css : --ami et --ennemi. */
export const CAMPS = { mine: '#3aa0cf', foe: '#e8321a' };

/** Six équipages pleins, et ceux qui viennent de tomber. */
const MOST = 110;
/** Bouts par corde. */
const LINKS = 7;
/** Plus loin que ça de la caméra, on ne les dessine plus ; plus loin que `SHADE`, ils n'ont plus d'ombre. */
const SIGHT = 300;
const SHADE = 95;

const UP = new THREE.Vector3(0, 1, 0);
const m = new THREE.Matrix4();
const n = new THREE.Matrix4();
const e = new THREE.Euler();
const quat = new THREE.Quaternion();
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const s = new THREE.Vector3();
const color = new THREE.Color();

/** Une forme répétée. Les plus proches d'abord : seuls ceux-là ont une ombre. */
class Herd {
  readonly mesh: THREE.InstancedMesh;
  private near = 0;
  count = 0;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry, material: THREE.Material, max: number) {
    const mesh = (this.mesh = new THREE.InstancedMesh(geo, material, max));
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, color.set('#ffffff'));
    mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.visible = false;
    let all = 0;
    mesh.onBeforeShadow = () => {
      all = mesh.count;
      mesh.count = this.near;
    };
    mesh.onAfterShadow = () => {
      mesh.count = all;
    };
    parent.add(mesh);
  }
  clear() {
    this.count = this.near = 0;
  }
  put(matrix: THREE.Matrix4, tint: THREE.Color, close: boolean) {
    if (this.count >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.count, matrix);
    this.mesh.setColorAt(this.count, tint);
    this.count++;
    if (close) this.near = this.count;
  }
  show() {
    const { mesh } = this;
    mesh.count = this.count;
    mesh.visible = this.count > 0;
    if (!this.count) return;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, this.count * 16);
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.clearUpdateRanges();
    mesh.instanceColor!.addUpdateRange(0, this.count * 3);
    mesh.instanceColor!.needsUpdate = true;
  }
}

/** Les angles d'un bonhomme à cet instant. */
const pose = { lean: 0, roll: 0, turn: 0, up: 0, armL: 0, armR: 0, side: 0, legL: 0, legR: 0, spin: 0 };

/** Tout ce qu'on voit des équipages : quelques dessins à l'écran, quel que soit leur nombre. */
export class Look {
  private group = Object.assign(new THREE.Group(), { name: 'gens' });
  /** Les bonshommes eux-mêmes. */
  private troupe: Troupe;
  private sack: Herd;
  private hook: Herd;
  private rope: Herd;
  private mark: Herd;
  private frame: Herd;
  private lid: Herd;
  private herds: Herd[] = [];
  private tints = new Map<string, THREE.Color>();
  private order: { u: Person; d: number }[] = [];
  private time = 0;
  private white = new THREE.Color('#ffffff');

  constructor(private stage: Stage, private units: Units) {
    const cloth = createCloth();
    const herd = (geo: THREE.BufferGeometry, max: number) => {
      const h = new Herd(this.group, geo, cloth, max);
      this.herds.push(h);
      return h;
    };
    this.troupe = new Troupe(this.group, MOST, (u, out) => !!u.aim && units.target(u.aim, out), (u) => this.helm(u));
    this.sack = herd(SCULPT.sack(), MOST);
    this.hook = herd(SCULPT.hook(), MOST);
    this.rope = herd(SCULPT.rope(), MOST * LINKS);
    this.mark = herd(SCULPT.mark(), MOST);
    this.frame = herd(SCULPT.frame(), 6);
    this.lid = herd(SCULPT.lid(), 6);
    stage.scene.add(this.group);
  }

  /** Pendant mon abordage, les couleurs des joueurs s'effacent : les miens en bleu, ceux d'en face en rouge. */
  camps: { mine: Person['owner']; foe: Person['owner'] } | null = null;
  /** Celui dont on voit par les yeux : on ne le dessine pas. */
  inside: Person | null = null;
  /** Le volant qu'il est en train de tourner, s'il en tient un. */
  helm: (u: Person) => Helm | null = () => null;
  /** Ceux qui viennent de rentrer par leur porte : on ne les dessine plus. */
  gone: (u: Person) => boolean = () => false;

  reset() {
    this.inside = this.camps = null;
    for (const h of this.herds) {
      h.clear();
      h.show();
    }
    this.troupe.clear();
    this.troupe.show();
    this.inside = null;
    this.order.length = 0;
  }

  /** La couleur du joueur, un peu relevée : sous la poussière, elle s'éteint. */
  private tint(team: string) {
    let c = this.tints.get(team);
    if (!c) {
      const hsl = { h: 0, s: 0, l: 0 };
      c = new THREE.Color(team);
      c.getHSL(hsl);
      c.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.min(0.55, hsl.l * 1.05));
      this.tints.set(team, c);
    }
    return c;
  }

  update(dt: number, time: number) {
    void dt;
    this.time = time;
    const { camera } = this.stage;
    for (const h of this.herds) h.clear();
    this.troupe.clear();
    this.troupe.eye = this.inside ? camera.position : null;
    const { order } = this;
    let shown = 0;
    for (const u of this.units.all) {
      const d = u.p.distanceTo(camera.position);
      if (d > SIGHT || u === this.inside || this.gone(u)) continue;
      const slot = (order[shown] ??= { u, d });
      slot.u = u;
      slot.d = d;
      shown++;
    }
    order.length = shown;
    order.sort((x, y) => x.d - y.d);
    for (const { u, d } of order) this.draw(u, d < SHADE, d);
    for (const sack of this.units.sacks) {
      // Il tombe en cloche, rebondit, et gigote un peu pour qu'on le voie.
      const t = Math.min(1, sack.age / 0.8);
      v.lerpVectors(sack.from, sack.at, t).y += 5 * t * (1 - t) - 0.1;
      const k = 1.1 + Math.min(1.4, sack.amount / 40);
      m.compose(v, quat.setFromEuler(e.set(0.15 * Math.sin(time * 3), sack.at.x, 0.12 * Math.cos(time * 2.3))), s.setScalar(k));
      this.sack.put(m, this.white, true);
    }
    for (const ship of this.units.hatches()) this.hatch(ship);
    for (const h of this.herds) h.show();
    this.troupe.show();
  }

  private hatch({ f, decks, hatch, opened, size, kept }: { kept: unknown; f: Person['owner']; decks: { place(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3; xOf(c: number): number; zOf(c: number): number; height(c: number): number; yaw: number }[]; hatch: number; opened: number; size: number }) {
    if (hatch < 0 || !f.alive || f.machine.busy) return;
    const deck = decks[0];
    deck.place(deck.xOf(hatch), deck.height(hatch), deck.zOf(hatch), v);
    if (v.distanceTo(this.stage.camera.position) > SIGHT) return;
    const k = (this.units.mooring?.stature(f) ?? TALL[size as 1 | 2 | 3]) * 0.62;
    // Sur le flanc rabattu, elle s'ouvre dos à l'ennemi : le capitaine en sort en le voyant.
    quat.setFromAxisAngle(UP, deck.yaw + (kept ? Math.PI / 2 : 0));
    m.compose(v, quat, s.setScalar(k));
    const tint = this.tint(f.color);
    this.frame.put(m, tint, true);
    // Il se lève d'un coup, attend qu'on sorte, et retombe.
    const open = opened < 0.5 ? opened * 2 : opened < 1.5 ? 1 : Math.max(0, 1 - (opened - 1.5) * 3);
    this.lid.put(n.makeRotationX(-open * 1.9).setPosition(0, 0.12, -0.53).premultiply(m), tint, true);
  }

  /** Dix-neuf gestes, écrits à la main. */
  private gesture(u: Person) {
    const o = pose;
    o.lean = o.roll = o.turn = o.up = o.armL = o.armR = o.legL = o.legR = o.spin = 0;
    o.side = 0.14;
    const { beat } = u;
    const t = this.time + u.id * 1.3;
    const step = Math.sin(u.stride);
    const quick = u.act === Act.run || u.owner.id !== u.at.host;
    switch (u.act) {
      case Act.walk:
      case Act.run: {
        const k = quick ? 1.15 : 0.75;
        [o.legL, o.legR] = [step * k, -step * k];
        [o.armL, o.armR] = [-step * k * 0.8, step * k * 0.5 - 0.3];
        o.lean = quick ? 0.3 : 0.1;
        o.up = Math.abs(Math.cos(u.stride)) * 0.09;
        break;
      }
      case Act.climb:
        [o.armL, o.armR] = [-2.5 + step * 0.5, -2.5 - step * 0.5];
        [o.legL, o.legR] = [-0.8 - step * 0.6, -0.8 + step * 0.6];
        break;
      case Act.shoot: {
        if (u.kind === 'capitaine') {
          o.armL = -1.57 - Math.max(0, 1 - beat * 4) * 0.5;
          o.side = -0.1;
          o.armR = -0.25;
          [o.legL, o.legR] = [-0.35, 0.3];
          break;
        }
        // Le recul le pousse en arrière.
        const kick = Math.max(0, 1 - beat * 5);
        o.armR = -1.57 - kick * 0.25;
        o.armL = -1.35;
        o.side = -0.35;
        o.lean = -kick * 0.2;
        [o.legL, o.legR] = [-0.3, 0.3];
        break;
      }
      case Act.swing:
        // Le grappin tourne au-dessus de la tête : on le voit venir de loin.
        o.armL = -2.9;
        o.armR = -0.6;
        o.side = 0.25 + Math.sin(t * 9) * 0.25;
        o.roll = Math.sin(t * 9) * 0.08;
        o.up = Math.abs(Math.sin(t * 4.5)) * 0.06;
        break;
      case Act.hurl:
        o.armL = -3 + Math.min(1, beat * 7) * 1.7;
        o.lean = 0.45;
        [o.legL, o.legR] = [-0.6, 0.5];
        break;
      case Act.hit: {
        // Un grand coup de haut en bas, puis il réarme.
        const k = Math.min(1, beat * 5);
        o.armR = -2.9 + 2.3 * k * (beat < 0.7 ? 1 : Math.max(0, 1 - (beat - 0.7) * 3));
        o.armL = -0.9;
        o.lean = beat < 0.5 ? 0.4 * k : 0.05;
        [o.legL, o.legR] = [-0.45, 0.4];
        break;
      }
      case Act.smash: {
        const k = Math.min(1, beat * 6);
        o.armR = -2.9 + 2.5 * k * (beat < 0.6 ? 1 : Math.max(0, 1 - (beat - 0.6) * 2.4));
        o.armL = o.armR + 0.5;
        o.lean = 0.2 + 0.4 * k * Math.max(0, 1 - beat);
        [o.legL, o.legR] = [-0.35, 0.35];
        break;
      }
      case Act.loot:
        // À genoux, il fourre tout dans son sac.
        o.lean = 0.95 + Math.sin(t * 10) * 0.12;
        [o.armL, o.armR] = [-1.2 + Math.sin(t * 10) * 0.8, -1.2 - Math.sin(t * 10) * 0.8];
        [o.legL, o.legR] = [-0.9, 0.3];
        o.up = -0.1;
        break;
      case Act.fix: {
        const k = Math.max(0, Math.sin(t * 11));
        o.lean = 0.7;
        o.armR = -1.1 - k * 1.2;
        o.armL = -0.8;
        [o.legL, o.legR] = [-0.6, 0.2];
        break;
      }
      case Act.down:
        o.lean = -1.45 * Math.min(1, beat * 5) * (beat > 0.8 ? Math.max(0, 1 - (beat - 0.8) * 4) : 1);
        [o.armL, o.armR] = [-2.4, -2.1];
        o.legL = -0.5;
        break;
      case Act.dead:
        o.lean = -1.5 * Math.min(1, beat * 4);
        [o.armL, o.armR] = [-2.6, -2.3];
        o.side = 0.6;
        [o.legL, o.legR] = [0.2, -0.3];
        // Le sable le reprend.
        o.up = -Math.max(0, beat - 2) * 0.5;
        break;
      case Act.hang:
        [o.armL, o.armR] = [-2.95 + step * 0.35, -2.95 - step * 0.35];
        [o.legL, o.legR] = [-0.7 + Math.sin(t * 5) * 0.4, -0.2 - Math.sin(t * 5) * 0.4];
        o.roll = Math.sin(t * 3.4) * 0.16;
        break;
      case Act.leap:
        [o.armL, o.armR] = [-2.4, -2.7];
        [o.legL, o.legR] = [-1.1, 0.8];
        o.side = 0.5;
        o.lean = 0.3;
        break;
      case Act.tumble:
        o.spin = beat * 8;
        [o.armL, o.armR] = [-2.6 + Math.sin(t * 17), -2.6 + Math.cos(t * 15)];
        [o.legL, o.legR] = [Math.sin(t * 16), Math.cos(t * 14)];
        o.side = 0.8;
        break;
      case Act.roll:
        o.spin = beat < 1 ? beat * 6.28 : 0;
        o.lean = beat < 1 ? 0.6 : 1.2 * Math.max(0, 1 - (beat - 1) * 2.5);
        [o.armL, o.armR] = [-1.6, -1.6];
        [o.legL, o.legR] = [-1.7, -1.7];
        o.up = -0.35 * Math.max(0, 1.4 - beat);
        break;
      case Act.lost:
        // Il fait de grands signes à une machine qui ne reviendra pas.
        o.armL = -2.8;
        o.side = 0.5 + Math.sin(t * 9) * 0.4;
        o.up = -Math.max(0, beat - 1.6) * 0.9;
        break;
      case Act.rise:
        o.armL = o.armR = -2.6 * Math.max(0, 1 - beat);
        break;
      case Act.cheer:
        [o.armL, o.armR] = [-2.8, -2.8];
        o.up = Math.abs(Math.sin(t * 9)) * 0.25;
        break;
      default:
        // Au repos, chacun garde sa silhouette : le fusil sur l'épaule, la hache prête.
        o.turn = Math.sin(t * 0.5) * 0.5;
        o.armL = Math.sin(t) * 0.06;
        o.armR = u.kind === 'tireur' ? -2.85 : u.kind === 'abordeur' ? -0.35 : -0.15;
        o.up = Math.sin(t * 2) * 0.012;
    }
  }

  private draw(u: Person, close: boolean, away: number) {
    this.gesture(u);
    const { camps } = this;
    const foe = u.owner === camps?.foe;
    const tint = this.tint(foe ? CAMPS.foe : u.owner === camps?.mine ? CAMPS.mine : u.owner.color);
    color.copy(tint);
    if (u.flash > 0) color.addScalar(u.flash);
    this.troupe.draw(u, pose, color, close, away, this.time);
    color.copy(tint);
    if (u.alive && (camps ? foe : u.abroad) && u.mode !== Mode.sand) {
      // De près, on voit bien qui c'est : il se fait petit.
      const k = THREE.MathUtils.clamp(away / (16 * u.tall), 0.45, 1);
      v.set(u.p.x, u.p.y + u.tall * 1.55 + Math.sin(this.time * 2 + u.id) * 0.03 * u.tall, u.p.z);
      this.mark.put(m.compose(v, quat.setFromEuler(e.set(0.07 * Math.sin(this.time * 1.7 + u.id), this.time * 0.5, 0.07 * Math.cos(this.time * 1.3 + u.id))), s.setScalar((u.tall / MODEL) * k)), tint, false);
    }
    this.tie(u, close);
  }

  /** La corde et son grappin : au-dessus de la tête, en vol, puis tendue entre les deux machines. */
  private tie(u: Person, close: boolean) {
    const k = u.tall / MODEL;
    if (u.act === Act.swing) {
      const a = this.time * 9 + u.id;
      const r = 1.1 * k;
      w.copy(this.troupe.fist(u) ?? u.p);
      v.set(w.x + Math.cos(a) * r * 1.5, w.y + 0.7 * k, w.z + Math.sin(a) * r * 1.5);
      this.link(w, v, 0.05 * k, close);
      m.compose(v, quat.setFromAxisAngle(UP, a), s.setScalar(k * 1.1));
      this.hook.put(m, this.white, close);
      return;
    }
    if (!u.roped) return;
    // Pendant le lancer, le grappin n'est pas encore arrivé.
    const far = u.mode === Mode.deck && u.act === Act.hurl ? Math.min(1, u.beat / 0.42) : 1;
    const thick = 0.11 * k;
    const [from, dir] = u.homing && far < 1 ? [1, -1] : [0, 1];
    this.units.onRope(u, from, w);
    for (let i = 1; i <= LINKS; i++) {
      const t = (i / LINKS) * far;
      this.units.onRope(u, from + dir * t, v);
      if (far < 1) v.y += Math.sin((i / LINKS) * Math.PI) * 1.2 * k;
      this.link(w, v, thick, close);
      w.copy(v);
    }
    m.compose(w, quat.setFromAxisAngle(UP, u.id), s.setScalar(k * 1.3));
    this.hook.put(m, this.white, close);
  }

  private link(from: THREE.Vector3, to: THREE.Vector3, r: number, close: boolean) {
    const long = from.distanceTo(to);
    if (long < 1e-3) return;
    n.compose(from, quat.setFromUnitVectors(UP, s.subVectors(to, from).divideScalar(long)), s.set(r, long, r));
    this.rope.put(n, color, close);
  }

  // ------------------------------------------------------------ Éclats, poussière, tirs

  private near(p: THREE.Vector3) {
    return p.distanceTo(this.stage.camera.position) < SIGHT;
  }
  burst(p: THREE.Vector3, amount: number, tone: string) {
    if (this.near(p)) this.stage.particles.spark(v.copy(p).setY(p.y + 0.8), amount, tone, 6);
  }
  blood(u: Person, heavy: boolean) {
    if (this.near(u.p)) this.stage.particles.spark(v.copy(u.p).setY(u.p.y + u.tall * 0.6), heavy ? 9 : 4, '#ffe2b0', 4 + u.tall);
  }
  thud(p: THREE.Vector3, tall: number) {
    if (this.near(p)) this.stage.dust(p, 7, 0.35 * tall, 2.6);
  }
  /** Le grappin mord la tôle. */
  bite(p: THREE.Vector3) {
    if (this.near(p)) this.stage.particles.spark(v.copy(p).setY(p.y + 0.6), 14, '#ffb35c', 7);
  }
  snap(p: THREE.Vector3) {
    if (this.near(p)) this.stage.particles.spark(p, 16, '#ffe2b0', 9);
  }
  weld(u: Person) {
    if (!this.near(u.p)) return;
    // Là où brûle son chalumeau.
    const tip = this.troupe.tip(u);
    if (tip) v.copy(tip);
    else v.set(u.p.x + Math.sin(u.face) * u.tall * 0.6, u.p.y + 0.3, u.p.z + Math.cos(u.face) * u.tall * 0.6);
    this.stage.particles.spark(v, 4, '#a9d4ff', 4);
  }
  /** Une flamme au canon, et une balle qui laisse un trait. */
  shot(u: Person, to: THREE.Vector3) {
    if (!this.near(u.p)) return;
    const { particles } = this.stage;
    const from = v.set(u.p.x + Math.sin(u.face) * u.tall * 0.95, u.p.y + u.tall * 0.68, u.p.z + Math.cos(u.face) * u.tall * 0.95);
    // La balle part du bout du fusil, s'il l'a déjà épaulé.
    const tip = this.troupe.tip(u);
    if (tip && tip.distanceTo(from) < u.tall * 0.6) from.copy(tip);
    const long = from.distanceTo(to);
    w.subVectors(to, from).divideScalar(long || 1);
    particles.emit(from, [0, 0.2, 0], { color: '#ffd08a', power: 6, size: 0.17 * u.tall, heat: 1, life: 0.08 });
    for (let i = 0; i < 3; i++) particles.emit(s.copy(from).addScaledVector(w, i * 0.8), [w.x * 95, w.y * 95, w.z * 95], { color: '#ffd9a0', power: 6, size: 0.055 * u.tall, heat: 1, life: Math.min(0.6, long / 95) });
  }
}
