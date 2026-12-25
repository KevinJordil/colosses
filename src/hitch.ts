import * as THREE from 'three';
import { BRASS, CHROME } from './machinery';
import { DARK, IRON, riveted, type Batch, type Mat, type V3 } from './parts';
import { CASTING, STEEL } from './relics';
import { aim } from './struts';

// Le timon qui pousse le filtre, et ce qui coulisse ou s'engrène dessus. Rien ne s'étire : tout pivote autour d'un vrai axe.

const TAU = Math.PI * 2;
const { clamp } = THREE.MathUtils;
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

/**
 * Un cadre rigide, articulé sous le nez de la caisse. À son bout, un pivot dans l'axe de la marche :
 * la poutre du tambour bascule dessus, comme l'essieu avant d'un tracteur. Le sable monte, le cadre monte ; il penche, la poutre penche.
 */
export class Hitch {
  /** Le cadre, dessiné depuis sa charnière, tambour au repos. */
  readonly frame = new THREE.Group();
  /** Angle du cadre (négatif : levé) et bascule de la poutre. */
  tilt = 0;
  lean = 0;
  private arm: THREE.Vector3;
  private c = new THREE.Vector3();
  private q = new THREE.Quaternion();

  /** `rest` : axe du tambour au repos, dans la caisse ; `pin` : le pivot, dans le repère du tambour. `stop` : butées en levant et en baissant ; `rock` : bascule de la poutre. En radians. */
  constructor(readonly hinge: THREE.Vector3, rest: THREE.Vector3, private pin: THREE.Vector3, private stop: readonly [number, number], private rock: number) {
    this.arm = rest.clone().add(pin).sub(hinge);
    this.frame.position.copy(hinge);
  }

  /** Le pivot, vu de la charnière, au repos. */
  get end() {
    return this.arm;
  }

  /** Du haut du monde vu de la caisse (`up`), de la hauteur voulue de l'axe au-dessus du centre de la caisse, et du sinus du dévers. */
  settle(up: THREE.Vector3, want: number, bank: number) {
    const { c, pin, arm, hinge } = this;
    const flat = up.y * Math.cos(this.tilt) + up.z * Math.sin(this.tilt);
    // Plus le cadre est levé, moins la poutre peut basculer : ses coins passeraient dans le nez ou dans les hanches.
    const rock = this.rock * (1 - 0.75 * clamp(-this.tilt / this.stop[0], 0, 1));
    this.lean = clamp(Math.asin(clamp(bank / Math.hypot(up.x, flat), -1, 1)) - Math.atan2(up.x, flat), -rock, rock);
    c.copy(pin).negate().applyAxisAngle(Z, this.lean).add(arm);
    const [a, b] = [up.y * c.y + up.z * c.z, up.z * c.y - up.y * c.z];
    const far = want - up.dot(hinge) - up.x * c.x;
    this.tilt = clamp(Math.atan2(b, a) + Math.acos(clamp(far / Math.hypot(a, b), -1, 1)), -this.stop[0], this.stop[1]);
  }

  /** Pose le cadre, et le tambour au bout. */
  carry(axle: THREE.Object3D) {
    this.frame.quaternion.setFromAxisAngle(X, this.tilt);
    this.frame.updateMatrix();
    axle.position.copy(this.c).applyQuaternion(this.frame.quaternion).add(this.hinge);
    axle.quaternion.copy(this.frame.quaternion).multiply(this.q.setFromAxisAngle(Z, this.lean));
    axle.updateMatrix();
  }
}

/** Le cadre : deux longerons qui se rejoignent sur une traverse, et le pivot qui en sort. `to` : le pivot, vu de la charnière. */
export function drawFrame(b: Batch, half: number, to: THREE.Vector3, u: number, mat: Mat, other: Mat) {
  const head: V3 = [0, to.y, to.z - 0.22 * u];
  for (const s of [-1, 1]) {
    b.cyl(0.15 * u, 0.15 * u, 0.24 * u, CASTING, [s * half, 0, 0], 'x', 9);
    b.beam([s * half, 0, 0], [s * 0.27 * u, head[1], head[2]], 0.19 * u, riveted(s < 0 ? mat : other, -0.12 * u));
  }
  b.box(0.78 * u, 0.28 * u, 0.2 * u, CASTING, head);
  b.cyl(0.1 * u, 0.1 * u, 0.34 * u, CHROME, [0, to.y, to.z - 0.03 * u], 'z', 9);
  b.cyl(0.17 * u, 0.17 * u, 0.08 * u, BRASS, [0, to.y, to.z - 0.36 * u], 'z', 6);
}

/** Le moyeu de la poutre, enfilé sur le pivot et tenu par un écrou. `at` : le pivot, dans le repère du tambour. */
export function drawHub(b: Batch, at: THREE.Vector3, u: number) {
  b.cyl(0.24 * u, 0.24 * u, 0.2 * u, CASTING, [at.x, at.y, at.z], 'z', 10);
}

/** Où il y a vraiment de la tôle près d'un point de la caisse. */
export type Grip = (p: V3, reach: number) => V3 | null;

/** Une poutre qui part d'un point et va mordre dans la tôle, avec sa semelle boulonnée. Sans tôle à portée, elle va jusqu'à `or`. */
export function root(b: Batch, grip: Grip, from: V3, near: V3, size: number, mat: Mat, reach: number, or: V3 = near) {
  const to = grip(near, reach) ?? or;
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const long = Math.hypot(dx, dy, dz) || 1;
  const into = (0.7 * size) / long;
  b.beam(from, [to[0] + dx * into, to[1] + dy * into, to[2] + dz * into], size, mat);
  b.box(size * 1.9, size * 1.9, size * 1.9, CASTING, to);
}

/** La chaise boulonnée sous le nez : deux chapes qui descendent jusqu'à la charnière, avec leur jambe de force. `nose` : bout de la caisse, quand il n'y a pas de place derrière ; `back` : jusqu'où recule la jambe de force. */
export function drawChair(b: Batch, grip: Grip, half: number, hinge: THREE.Vector3, floor: number, u: number, mat: Mat, nose?: number, back = Math.max(0.7 * u, (floor - hinge.y) * 0.9)) {
  const { y, z } = hinge;
  // Les chenilles tournent juste derrière : deux jambes droites, pendues à la barre du seuil, chacune avec son étai en dehors. Le tapis passe entre elles.
  if (nose !== undefined) {
    const high = floor - 0.12 * u;
    for (const s of [-1, 1]) {
      const x = s * half;
      for (const k of [-1, 1]) {
        b.beam([x + k * 0.175 * u, y - 0.12 * u, z], [x + k * 0.175 * u, high, z], 0.1 * u, IRON);
        b.cyl(0.17 * u, 0.17 * u, 0.09 * u, IRON, [x + k * 0.175 * u, y, z], 'x', 8);
      }
      b.box(0.5 * u, 0.36 * u, z - nose + 0.24 * u, CASTING, [x, high + 0.02 * u, (z + nose) / 2]);
      b.cyl(0.075 * u, 0.075 * u, 0.56 * u, CHROME, [x, y, z], 'x', 8);
      b.beam([x + s * 0.175 * u, y + 0.35 * u, z], [x + s * 0.8 * u, high + 0.05 * u, nose + 0.2 * u], 0.1 * u, mat);
    }
    return;
  }
  for (const s of [-1, 1]) {
    const x = s * half;
    const top = grip([x, floor, z - 0.1 * u], 1.1 * u) ?? [x, floor, z - 0.1 * u];
    const high = Math.max(top[1], y + 0.24 * u);
    // Deux joues, l'œil du cadre entre elles.
    for (const k of [-1, 1]) {
      const cheek = x + k * 0.175 * u;
      b.beam([cheek, y - 0.12 * u, z], [cheek, high + 0.06 * u, top[2]], 0.09 * u, IRON);
      b.cyl(0.17 * u, 0.17 * u, 0.09 * u, IRON, [cheek, y, z], 'x', 8);
    }
    b.box(0.5 * u, 0.16 * u, 0.4 * u, CASTING, [x, high + 0.04 * u, top[2]]);
    b.cyl(0.075 * u, 0.075 * u, 0.56 * u, CHROME, [x, y, z], 'x', 8);
    root(b, grip, [x + s * 0.175 * u, y + 0.1 * u, z], [x, floor, z - back], 0.11 * u, mat, 1.2 * u);
  }
  // Longue, elle se tord : une traverse la raidit.
  if (floor - y > 0.6 * u) b.beam([-half, (y + floor) / 2, z - 0.05 * u], [half, (y + floor) / 2, z - 0.05 * u], 0.12 * u, mat);
}

/** Une flèche rigide, dessinée vers -Y : son pied tient au tambour, et elle coulisse dans un guide de la caisse. Elle ne change jamais de longueur. */
export function thread(boom: THREE.Object3D, shoe: THREE.Object3D, foot: THREE.Vector3, guide: THREE.Vector3, long: number, top: THREE.Vector3) {
  top.subVectors(guide, foot).normalize().multiplyScalar(long).add(foot);
  aim(boom, top, foot, X);
  boom.updateMatrix();
  shoe.position.copy(guide);
  shoe.quaternion.copy(boom.quaternion);
}

/** Le guide : de chaque côté, une joue et deux paires de galets qui serrent la membrure ; il bascule sur deux tourillons. `x` : milieu de la membrure, `thick` : son épaisseur. */
export function drawShoe(b: Batch, x: number, wide: number, thick: number, tall: number, u: number) {
  for (const s of [-1, 1]) {
    const out = s * (x + wide / 2 + 0.06 * u);
    b.box(0.07 * u, tall, thick + 0.4 * u, CASTING, [out, 0, 0]);
    for (const y of [-0.36, 0.36]) for (const z of [-1, 1]) {
      b.cyl(0.075 * u, 0.075 * u, wide + 0.06 * u, STEEL, [s * x, y * tall, z * (thick / 2 + 0.085 * u)], 'x', 10);
    }
    b.cyl(0.11 * u, 0.11 * u, 0.2 * u, CHROME, [out + s * 0.12 * u, 0, 0], 'x', 8);
  }
}

/** Le palier qui porte un tourillon du guide, au point `at`. */
export function drawBearing(b: Batch, at: V3, u: number) {
  b.cyl(0.21 * u, 0.21 * u, 0.13 * u, IRON, at, 'x', 9);
  b.cyl(0.12 * u, 0.12 * u, 0.2 * u, BRASS, at, 'x', 6);
}

/** Roue dentée d'axe X, au bon module : deux roues au même module s'engrènent, dents dans les creux. `turn` : où est sa première dent. */
export function cog(b: Batch, r: number, teeth: number, thick: number, mat: Mat, turn = 0, x = 0, open = false) {
  const m = (2 * r) / teeth;
  const rim = r - 1.05 * m;
  if (open) {
    b.add(new THREE.TorusGeometry(rim - 0.55 * m, 0.62 * m, 4, Math.max(16, Math.round(teeth * 0.75))).scale(1, 1, thick / (1.24 * m)), mat, [x, 0, 0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      b.box(thick * 0.6, rim, 0.9 * m, mat, [x, (Math.cos(a) * rim) / 2, (Math.sin(a) * rim) / 2], [a, 0, 0]);
    }
    b.cyl(r * 0.2, r * 0.2, thick * 1.5, DARK, [x, 0, 0], 'x', 8);
  } else b.cyl(rim, rim, thick, mat, [x, 0, 0], 'x', Math.max(12, teeth));
  for (let i = 0; i < teeth; i++) {
    const a = turn + (i / teeth) * TAU;
    b.box(thick, 2 * m, 1.35 * m, mat, [x, Math.cos(a) * (r - 0.12 * m), Math.sin(a) * (r - 0.12 * m)], [a, 0, 0]);
  }
}

/** Place le `s`-ième mètre d'une chaîne qui tourne autour de deux tambours de rayon `g`, à `long` l'un de l'autre : elle monte devant (+Z), redescend derrière. Rend l'angle déjà tourné. */
export function onLoop(s: number, long: number, g: number, out: { position: THREE.Vector3; rotation: THREE.Euler }) {
  const half = Math.PI * g;
  let [y, z, a] = [-long + s, g, 0];
  if (s > long * 2 + half) {
    a = Math.PI + (s - long * 2 - half) / g;
    [y, z] = [-long + Math.sin(a) * g, Math.cos(a) * g];
  } else if (s > long + half) [y, z, a] = [long + half - s, -g, Math.PI];
  else if (s > long) {
    a = (s - long) / g;
    [y, z] = [Math.sin(a) * g, Math.cos(a) * g];
  }
  out.position.set(0, y, z);
  out.rotation.set(-a, 0, 0);
  return a;
}
