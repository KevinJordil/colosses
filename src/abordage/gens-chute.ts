import * as THREE from 'three';
import { BONES } from '../crew/body';
import { ANNEAU, AT, N, type Tenue } from './gens-tenues';
import { DISC, niveau, SAND, WALL } from './plan';
import type { Tas } from './tas';

// Ceux qui tombent. Quinze points reliés par des distances, lâchés dans la pose et l'élan du dernier instant : chaque chute est différente,
// et le corps se pose vraiment sur le sol, les marches, ou passe par-dessus bord. L'arme quitte la main et tombe à côté.

const [HL, HR, SL, SR, TETE, EL, ER, ML, MR, GL, GR, PL, PR, FER, BOUT] = Array.from({ length: 15 }, (_, i) => i);
const RAYON = [0.12, 0.12, 0.12, 0.12, 0.13, 0.06, 0.06, 0.05, 0.05, 0.075, 0.075, 0.085, 0.085, 0.035, 0.035];
/** Plus c'est grand, plus il se laisse entraîner : les mains suivent le tronc, pas l'inverse. */
const LEGER = [0.5, 0.5, 0.5, 0.5, 0.8, 1, 1, 1.3, 1.3, 0.9, 0.9, 1.1, 1.1, 0.6, 0.6];
const Y = new THREE.Vector3(0, 1, 0), v = () => new THREE.Vector3();
const [a, b, c, x, y, z, xp, yp, zp, zt, o] = Array.from({ length: 11 }, v);
const [q0, q1] = [new THREE.Quaternion(), new THREE.Quaternion()], [p0, p1, s0, s1] = Array.from({ length: 4 }, v);
const NUL = new THREE.Matrix4().makeScale(0, 0, 0);
const { clamp } = THREE.MathUtils;

/** Ce qui suit le corps sans en être : les épaulières à mi-chemin du bras, les pans du manteau derrière les genoux. `vent` : la course. */
export function habits(m: THREE.Matrix4[], vent: number, t: number) {
  for (const i of [0, 1] as const) {
    m[AT.armL + i].decompose(p0, q0, s0); m[AT.torso].decompose(p1, q1, s1);
    m[AT.capL + i].compose(p0, q1.slerp(q0, 0.45), s0);
  }
  m[AT.pelvis].decompose(p0, q0, s0); q1.copy(q0).invert();
  const plie = [0, 0];
  for (const i of [0, 1] as const) {
    a.setFromMatrixPosition(m[AT.shinL + i]).sub(b.setFromMatrixPosition(m[AT.thighL + i])).applyQuaternion(q1);
    plie[i] = Math.atan2(a.z, Math.hypot(a.x, a.y));
    m[AT.tailL + i].copy(m[AT.pelvis]).multiply(tmp.makeRotationX(-clamp(plie[i], -0.25, 1.35) * 0.85));
  }
  m[AT.back].copy(m[AT.pelvis]).multiply(tmp.makeRotationX(Math.max(0, -Math.min(plie[0], plie[1])) * 0.8 + Math.min(0.5, vent * 0.13) + Math.sin(t * 6) * 0.04 * Math.min(1, vent)));
}
const tmp = new THREE.Matrix4();

export class Chute {
  readonly mats = Array.from({ length: N }, () => new THREE.Matrix4());
  readonly p = Array.from({ length: 15 }, v);
  readonly v = Array.from({ length: 15 }, v);
  private avant = Array.from({ length: 15 }, v);
  private depuis = Array.from({ length: N }, () => new THREE.Matrix4());
  private bouclier = new THREE.Matrix4();
  private face = v();
  private liens: [number, number, number][] = [];
  tenue: Tenue = 'suie0';
  s = 1; large = 1; grain = 0; age = 0;
  vivant = false;
  /** Ce qui lui reste de raideur dans les jambes. */
  raide = 0;
  /** Secondes au sol avant de disparaître, puis de combien il s'est enfoncé. */
  reste = 4; coule = 0;
  /** L'arme seule : celle qu'un vaincu a lâchée. */
  seule = false;
  /** Le treuil l'emporte : où est sa poitrine, selon le temps. */
  vol: { courbe: THREE.CubicBezierCurve3; t: number; dure: number } | null = null;
  /** Il a fait son temps : il s'enfonce, un autre prend sa place. */
  efface = false;
  /** Sa flaque est au sol. */
  flaque = false;
  private calme = 0; dort = false;
  /** De combien il doit encore descendre : on a retiré quelqu'un dessous. */
  private creux = 0;
  constructor(private tas: Tas) {}

  /** Il lâche prise dans cette pose, avec cet élan. */
  part(tenue: Tenue, m: THREE.Matrix4[], s: number, large: number, grain: number, elan: THREE.Vector3, raide: number) {
    Object.assign(this, { tenue, s, large, grain, age: 0, vivant: true, raide, reste: 1.9 + Math.random() * 0.9, coule: 0, seule: false, vol: null, calme: 0, dort: false, efface: false, flaque: false, creux: 0 });
    const de = (i: number, part: number) => this.p[i].setFromMatrixPosition(m[part]);
    for (const i of [0, 1]) { de(HL + i, AT.thighL + i); de(SL + i, AT.armL + i); de(EL + i, AT.foreL + i); de(ML + i, AT.handL + i); de(GL + i, AT.shinL + i); de(PL + i, AT.bootL + i); }
    this.p[TETE].set(0, 0.17, 0).applyMatrix4(m[AT.head]);
    this.p[FER].setFromMatrixPosition(m[AT.tool]); this.p[BOUT].set(0, 0, 0.6).applyMatrix4(m[AT.tool]);
    this.face.setFromMatrixColumn(m[AT.tool], 1).normalize();
    this.bouclier.copy(m[AT.handL]).invert().multiply(m[AT.gear]);
    for (const w of this.v) w.copy(elan);
    const { hipX, shoulderX, shoulder, waist, neck, arm, forearm, thigh, shin } = BONES, hx = hipX * large, sx = shoulderX * large, h = shoulder + waist, d = Math.hypot;
    this.liens = ([[HL, HR, 2 * hx], [SL, SR, 2 * sx], [HL, SL, d(sx - hx, h)], [HR, SR, d(sx - hx, h)], [HL, SR, d(sx + hx, h)], [HR, SL, d(sx + hx, h)],
      [TETE, SL, d(sx, neck + 0.17 - shoulder)], [TETE, SR, d(sx, neck + 0.17 - shoulder)], [SL, EL, arm], [SR, ER, arm], [EL, ML, forearm], [ER, MR, forearm],
      [HL, GL, thigh], [HR, GR, thigh], [GL, PL, shin], [GR, PR, shin], [FER, BOUT, 0.6]] as [number, number, number][]).map(([i, j, l]) => [i, j, l * s]);
    for (let i = 0; i < N; i++) this.depuis[i].copy(m[i]);
  }
  /** Tout le corps d'un coup, ou seulement un point. `haut` : 0 aux pieds, 1 à la tête ; plus d'élan en haut le renverse. */
  pousse(dir: THREE.Vector3, bas: number, haut: number) {
    const sol = Math.min(this.p[PL].y, this.p[PR].y);
    for (let i = 0; i < 13; i++) this.v[i].addScaledVector(dir, bas + (haut - bas) * clamp((this.p[i].y - sol) / (1.5 * this.s), 0, 1));
  }
  /** Il tourne sur lui-même, en radians par seconde. */
  vrille(axe: THREE.Vector3) {
    o.copy(this.p[HL]).add(this.p[SR]).add(this.p[HR]).add(this.p[SL]).multiplyScalar(0.25);
    for (let i = 0; i < 13; i++) this.v[i].add(a.copy(this.p[i]).sub(o).cross(axe).negate());
  }
  get anneau() { return a.fromArray(ANNEAU).applyMatrix4(this.mats[AT.torso]); }

  pas(dt: number) {
    if (!this.vivant || dt <= 0) return;
    this.age += dt;
    this.raide = Math.max(0, this.raide - dt * 3.2);
    if (this.creux > 0) { const h = Math.min(this.creux, dt * 1.6); this.creux -= h; for (const q of this.p) q.y -= h; }
    if (!this.dort || this.coule || this.creux > 0) {
      const n = Math.max(1, Math.ceil(dt * 110));
      if (!this.dort) for (let k = 0; k < n; k++) this.coup(dt / n);
      this.pose();
    }
    if (this.vol && (this.vol.t += dt) > this.vol.dure) {
      // Le crochet le lâche : il garde sa vitesse, et il tournoie.
      this.vol.courbe.getTangent(1, b).normalize();
      for (let i = 0; i < 13; i++) this.v[i].addScaledVector(b, 2).y += 1.5;
      this.vrille(c.set(b.z, 0.3, -b.x).multiplyScalar(-5.5));
      this.vol = null; this.reste = 9;
    }
    const bassin = this.p[HL];
    if (bassin.y < SAND + 0.9 && this.age > 0.5) this.reste = Math.min(this.reste, 0.3);
    // Il reste là où il est tombé, jusqu'à ce qu'il y ait trop de monde ; dans le sable, ou l'arme seule, ça disparaît.
    if ((this.reste -= dt) < 0 && (this.efface || this.seule || bassin.y < SAND + 0.9)) {
      this.coule += dt * (0.12 + this.coule * 0.5) * this.s;
      if (this.coule > 0.62 * this.s) this.vivant = false;
    }
  }
  private coup(h: number) {
    const { p, v, avant, s, liens } = this;
    let vite = 0;
    for (let i = 0; i < 15; i++) {
      avant[i].copy(p[i]);
      if (!this.vol) v[i].y -= 11.5 * h; else v[i].y -= 6 * h;
      p[i].addScaledVector(v[i], h);
    }
    if (this.vol) {
      // La poitrine suit le câble, le reste traîne derrière.
      const u = clamp((this.vol.t + h) / this.vol.dure, 0, 1);
      this.vol.courbe.getPoint(u ** 1.75, a);
      o.copy(p[SL]).add(p[SR]).multiplyScalar(0.5); a.sub(o).multiplyScalar(0.55);
      p[SL].add(a); p[SR].add(a); p[HL].addScaledVector(a, 0.35); p[HR].addScaledVector(a, 0.35);
    }
    for (let tour = 0; tour < 4; tour++) {
      for (const [i, j, l] of liens) this.tient(i, j, l, 1);
      this.articule();
    }
    for (let i = 0; i < 15; i++) {
      const q = p[i], w = v[i];
      let sol = niveau(q.x, q.z);
      // Déjà plus bas que la place : il tombe le long du bord, on ne le remonte pas.
      if (sol > SAND && q.y < sol - 0.75 * s) sol = SAND;
      // On se pose sur ceux qui sont déjà là ; les mains et l'arme s'y perdent un peu.
      else if (sol > SAND && !this.vol) { const t = this.tas.a(q.x, q.z); if (t > 0 && q.y > sol + t - 0.3) sol += t * (i < 5 ? 0.92 : 0.7); }
      const bas = sol + RAYON[i] * s;
      if (q.x > WALL - 0.15 && q.y > 1.05 && Math.abs(q.z) > 1.7 && avant[i].x <= WALL - 0.1) q.x = WALL - 0.15;
      w.copy(q).sub(avant[i]).divideScalar(h);
      if (q.y < bas) {
        q.y = bas;
        // Le choc s'éteint, la tôle frotte.
        w.y = Math.max(0, -w.y * 0.08);
        const f = Math.exp(-h * (i === PL || i === PR ? 9 : 7)); w.x *= f; w.z *= f;
      } else w.multiplyScalar(1 - 0.25 * h);
      if (w.lengthSq() > 900) w.setLength(30);
      vite = Math.max(vite, w.lengthSq());
    }
    this.calme = vite < 0.05 ? this.calme + h : 0;
    if (this.calme > 0.35 && this.age > 1) this.dort = true;
  }
  private tient(i: number, j: number, l: number, k: number, moins = false) {
    const { p } = this;
    a.copy(p[j]).sub(p[i]);
    const d = a.length();
    if (d < 1e-6 || (moins && d >= l)) return;
    const t = LEGER[i] + LEGER[j];
    a.multiplyScalar(((d - l) / d) * k);
    p[i].addScaledVector(a, LEGER[i] / t); p[j].addScaledVector(a, -LEGER[j] / t);
  }
  /** Un genou ne plie que vers l'avant, un coude que vers l'arrière ; la tête ne rentre pas dans le ventre. */
  private articule() {
    const { p, s, raide } = this, jambe = (BONES.thigh + BONES.shin) * s, bras = (BONES.arm + BONES.forearm) * s;
    x.copy(p[HL]).sub(p[HR]).normalize();
    y.copy(p[SL]).add(p[SR]).sub(p[HL]).sub(p[HR]).normalize();
    zp.crossVectors(x, y).normalize();
    zt.crossVectors(b.copy(p[SL]).sub(p[SR]).normalize(), y).normalize();
    for (const i of [0, 1]) {
      this.tient(HL + i, PL + i, jambe * (0.42 + 0.54 * raide), 0.5, true);
      this.tient(SL + i, ML + i, bras * 0.42, 0.5, true);
      const g = p[GL + i], d = c.copy(p[HL + i]).add(p[PL + i]).multiplyScalar(0.5).sub(g).dot(zp) + 0.02 * s;
      if (d > 0) { g.addScaledVector(zp, d * 0.5); p[PL + i].addScaledVector(zp, -d * 0.35); }
      const e = p[EL + i], f = e.dot(zt) - c.copy(p[SL + i]).add(p[ML + i]).multiplyScalar(0.5).dot(zt) + 0.01 * s;
      if (f > 0) { e.addScaledVector(zt, -f * 0.4); p[ML + i].addScaledVector(zt, f * 0.3); }
      // La cuisse ne passe pas derrière le dos.
      const r = c.copy(g).sub(p[HL + i]).dot(zp) + 0.16 * s;
      if (r < 0) g.addScaledVector(zp, -r * 0.4);
    }
    for (const [i, j, l] of [[GL, GR, 0.2], [PL, PR, 0.24]]) { const d = l * s - c.copy(p[i]).sub(p[j]).dot(x); if (d > 0) { p[i].addScaledVector(x, d * 0.3); p[j].addScaledVector(x, -d * 0.3); } }
    this.tient(TETE, HL, 0.68 * s, 0.4, true); this.tient(TETE, HR, 0.68 * s, 0.4, true);
  }

  /** Des points aux morceaux. */
  private pose() {
    const { p, mats: m, s } = this;
    const haut = this.coule;
    xp.copy(p[HL]).sub(p[HR]).normalize();
    o.copy(p[HL]).add(p[HR]).multiplyScalar(0.5);
    y.copy(p[SL]).add(p[SR]).multiplyScalar(0.5).sub(o).normalize();
    // Le bassin suit un peu les cuisses, la poitrine un peu les épaules : le dos se plie.
    c.copy(o).multiplyScalar(2).sub(p[GL]).sub(p[GR]).normalize();
    yp.copy(y).multiplyScalar(1).addScaledVector(c, 0.4).addScaledVector(xp, -yp.dot(xp));
    this.met(AT.pelvis, o, xp, yp);
    b.copy(p[SL]).sub(p[SR]).normalize();
    zt.crossVectors(b, y).normalize(); zp.crossVectors(xp, y).normalize();
    a.copy(o).addScaledVector(yp.normalize(), BONES.waist * s);
    yp.copy(p[SL]).add(p[SR]).multiplyScalar(0.5).sub(a);
    this.met(AT.torso, a, b, yp);
    a.set(0, BONES.neck, 0.008).applyMatrix4(m[AT.torso]);
    yp.copy(p[TETE]).sub(a).normalize().addScaledVector(y, 0.5);
    this.met(AT.head, a, b, yp);
    for (const i of [0, 1]) {
      this.os(AT.armL + i, p[SL + i], p[EL + i], zt, x.copy(p[EL + i]).sub(p[SL + i]).add(p[EL + i]).sub(p[ML + i]).negate().addScaledVector(zt, 0.02));
      this.os(AT.foreL + i, p[EL + i], p[ML + i], zt, x.copy(zt).addScaledVector(b, i ? 0.4 : -0.4));
      yp.copy(p[EL + i]).sub(p[ML + i]).normalize();
      this.met(AT.handL + i, p[ML + i], z.setFromMatrixColumn(m[AT.foreL + i], 0), yp);
      x.copy(p[GL + i]).multiplyScalar(2).sub(p[HL + i]).sub(p[PL + i]).addScaledVector(zp, 0.1 * s);
      this.os(AT.thighL + i, p[HL + i], p[GL + i], zp, x);
      this.os(AT.shinL + i, p[GL + i], p[PL + i], zp, x);
      // Le pied pend un peu, sauf s'il porte.
      yp.copy(p[GL + i]).sub(p[PL + i]).normalize().addScaledVector(z.setFromMatrixColumn(m[AT.shinL + i], 2).normalize(), 0.35);
      if (this.raide > 0.05) yp.lerp(Y, Math.min(0.9, this.raide * 2));
      this.met(AT.bootL + i, p[PL + i], z.setFromMatrixColumn(m[AT.shinL + i], 0), yp);
    }
    // L'arme, à plat quand elle touche.
    z.copy(p[BOUT]).sub(p[FER]).normalize();
    b.crossVectors(Y, z); if (b.lengthSq() < 0.01) b.copy(this.face);
    yp.copy(this.face).lerp(b, clamp(this.age * 1.6, 0, 1)); if (yp.lengthSq() < 0.01) yp.copy(b);
    xp.crossVectors(yp, z).normalize(); yp.crossVectors(z, xp);
    m[AT.tool].makeBasis(xp, yp, z).scale(c.setScalar(s)).setPosition(p[FER]);
    m[AT.gear].multiplyMatrices(m[AT.handL], this.bouclier);
    habits(m, this.dort ? 0 : 0.6, this.age);
    // De la pose debout à la chute, sans saut.
    const w = clamp(1 - this.age / 0.09, 0, 1);
    if (w > 0) for (let i = 0; i < N; i++) {
      this.depuis[i].decompose(p0, q0, s0); m[i].decompose(p1, q1, s1);
      if (s0.x > 1e-6 && s1.x > 1e-6) m[i].compose(p1, q1.slerp(q0, w), s1);
    }
    if (haut) for (let i = 0; i < N; i++) m[i].elements[13] -= haut;
    if (this.seule) for (let i = 0; i < N; i++) if (i !== AT.tool) m[i].copy(NUL);
  }
  /** Un repère d'après son axe x et son haut. */
  private met(part: number, at: THREE.Vector3, cote: THREE.Vector3, haut: THREE.Vector3) {
    const Yv = f1.copy(haut).normalize(), X = f2.copy(cote).addScaledVector(Yv, -cote.dot(Yv)).normalize();
    this.mats[part].makeBasis(X, Yv, f3.crossVectors(X, Yv)).scale(f4.setScalar(this.s)).setPosition(at);
  }
  /** Un os, sa face avant tournée vers `devant`. */
  private os(part: number, de: THREE.Vector3, a_: THREE.Vector3, secours: THREE.Vector3, devant: THREE.Vector3) {
    const Yv = f1.copy(de).sub(a_).normalize(), Z = f2.copy(devant).addScaledVector(Yv, -devant.dot(Yv));
    if (Z.lengthSq() < 1e-5) Z.copy(secours).addScaledVector(Yv, -secours.dot(Yv));
    Z.normalize();
    this.mats[part].makeBasis(f3.crossVectors(Yv, Z), Yv, Z).scale(f4.setScalar(this.s)).setPosition(de);
  }
  /** Couché pour de bon : il descend s'il n'a plus rien dessous, puis il devient du sol pour les suivants. */
  couche(tas: Tas) {
    if (!this.dort || this.seule || this.coule) return;
    let vide = 9;
    for (let i = 0; i < 13; i++) { const q = this.p[i], sol = niveau(q.x, q.z); if (sol > SAND) vide = Math.min(vide, q.y - this.creux - RAYON[i] * this.s - sol - tas.a(q.x, q.z) * (i < 5 ? 0.92 : 0.7)); }
    if (vide > 0.03 && vide < 2) this.creux += vide;
    for (let i = 0; i < 13; i++) { const q = this.p[i]; tas.pose(q.x, q.z, RAYON[i] * this.s * 0.9, q.y - this.creux + RAYON[i] * this.s * 0.75 - niveau(q.x, q.z)); }
  }
  /** Une explosion le soulève de nouveau. */
  reveille() { this.dort = false; this.calme = 0; this.age = 0.6; this.creux = 0; }
  /** Près du bord, on le fait rouler dans le vide au lieu de l'enfoncer. */
  roule() {
    const q = this.p[HL], r = Math.hypot(q.x, q.z);
    if (this.seule || r < DISC - 1.5 || Math.abs(q.z) < 3.4 || Math.abs(q.x) > 3) return false;
    this.dort = false; this.calme = 0;
    a.set(q.x / r, 0.25, q.z / r); this.pousse(a, 2.6, 2.6);
    return true;
  }
}
const [f1, f2, f3, f4] = Array.from({ length: 4 }, v);
