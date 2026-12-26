import * as THREE from 'three';
import { BORE, cock, DRUM, drum, hammer, MUZZLE, revolver } from '../crew/arsenal';
import { faded } from '../crew/dye';
import { FAB, handStuff } from '../crew/fabric';
import { FIST, glove } from '../crew/glove';
import { Sculpt, stuff, type Ring, type Stuff } from '../crew/sculpt';
import type { V3 } from '../parts';

/** Dessinés en vraies cotes, posés réduits tout près de l'œil : la même image, sans jamais traverser un mur. */
const SMALL = 0.6;
/** Le grain des matières garde sa vraie taille malgré la réduction. */
const cloth = handStuff(1 / SMALL);

const COAT = stuff('#4a3c2c', FAB.toile, 0.1);
const LINING = stuff('#2a211a', FAB.laine);
const STRAP = stuff('#2c1d13', FAB.cuir, 0.45);
const GLOVE = stuff('#664730', FAB.cuir, 0.2);
const STEEL = stuff('#77746f', FAB.acier, 0.5);
const BRASS = stuff('#a8782f', FAB.laiton, 0.5);

/** Tout ce qui suit est vu à un bras de distance. */
function near<T>(make: () => T) {
  const [rough, close] = [Sculpt.rough, Sculpt.close];
  Sculpt.rough = false, Sculpt.close = true;
  const out = make();
  Sculpt.rough = rough, Sculpt.close = close;
  return out;
}
const made = new Map<string, THREE.BufferGeometry>();
/** Une main demande un vingtième de seconde à tailler : on ne le fait qu'une fois par partie de jeu. */
const once = (key: string, make: () => Sculpt) => made.get(key) ?? made.set(key, near(() => make().done())).get(key)!;

/** Un tour de cuir plat et sa boucle, autour du bras. */
function buckled(s: Sculpt, y: number, r: number, wide: number, mat: Stuff, a: number) {
  s.loft([[y - wide / 2, r, r], [y - wide / 2 + 0.002, r + 0.002, r + 0.002], [y + wide / 2 - 0.002, r + 0.002, r + 0.002], [y + wide / 2, r, r]], mat, 18);
  s.at([Math.sin(a) * (r + 0.0025), y, Math.cos(a) * (r + 0.0025)], [0, a, 0], () => {
    const [w, h] = [wide * 0.62, wide * 0.74];
    s.run([[-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0]].flatMap(([x, q], i, all): V3[] => { const [x2, q2] = all[(i + 1) % 4]; return [[x * 0.98, q * 0.98, 0], [(x + x2) / 2, (q + q2) / 2, 0.0008]]; }), 0.0017, BRASS, 6, 1, true);
    s.bar([-w, 0, 0.001], [w * 1.05, 0, 0.002], 0.0012, BRASS, 0.001, 6);
    // Le bout de la lanière, passé dans son ardillon.
    s.box(wide * 2.4, wide * 0.86, 0.003, mat, [wide * 1.5, -0.001, 0.0006], [0, 0.32, -0.07]);
  });
}

/** L'avant-bras, du poignet (origine) au coude, vers +Y : manchette du gant, manche de manteau, brassard. */
function forearm(e: number, team: string) {
  const s = new Sculpt();
  // La manchette, évasée, au bord roulé ; elle avale la manche.
  const cuff: Ring[] = [[-0.014, 0.0322, 0.0332], [-0.009, 0.0345, 0.0355], [0.014, 0.0348, 0.0358], [0.035, 0.0385, 0.04], [0.07, 0.0465, 0.048], [0.105, 0.0545, 0.0555], [0.116, 0.0565, 0.0575]];
  s.loft(cuff, GLOVE, 20, 0.02, (p) => [0.95, INK, 0.2, 0.2 + 0.5 * Math.max(0, (p[1] - 0.09) / 0.03)]);
  s.loft([[0.112, 0.0572, 0.0582], [0.1155, 0.0592, 0.0602], [0.12, 0.0584, 0.0594], [0.1215, 0.055, 0.056], [0.119, 0.051, 0.052]], { ...GLOVE, r: 0.6 }, 20, 0, undefined, true);
  s.stitch(Array.from({ length: 25 }, (_, i): V3 => { const a = (i / 24) * Math.PI * 2; return [Math.sin(a) * 0.0572, 0.1045, Math.cos(a) * 0.0582]; }), stuff('#a98f62', FAB.corde), 0.0062, 0.0007);
  buckled(s, 0.03, 0.0375, 0.0155, STRAP, e * -1.75);
  // Une plaque de cuir rivée sur le dessus : c'est là que ça brûle.
  for (const [a, y] of [[-0.42, 0.056], [0.42, 0.056], [-0.42, 0.092], [0.42, 0.092]]) {
    const r = 0.034 + (y * 0.19), w = a + e * -1.4;
    s.at([Math.sin(w) * (r + 0.0035), y, Math.cos(w) * (r + 0.0045)], [Math.PI / 2, 0, -w, ] as V3, () => s.loft([[0, 0.0038, 0.0038], [0.0014, 0.0036, 0.0036], [0.0026, 0.0018, 0.0018]], STEEL, 9));
  }
  // La manche : une grosse toile doublée, qui casse au coude.
  s.loft([[0.085, 0.041, 0.0425], [0.1, 0.0465, 0.048], [0.14, 0.0555, 0.057], [0.2, 0.0605, 0.062], [0.27, 0.0655, 0.067], [0.34, 0.072, 0.074], [0.42, 0.08, 0.083], [0.5, 0.086, 0.09]], COAT, 22, 0.05, (p) => 0.9 - 0.25 * Math.max(0, 1 - (p[1] - 0.085) / 0.05));
  s.loft([[0.12, 0.05, 0.051], [0.13, 0.052, 0.053]], LINING, 18);
  // Le brassard à la couleur du bord, noué, avec un pan qui pend.
  const band = stuff(faded(team), FAB.toile, 0.35);
  s.loft([[0.142, 0.0585, 0.06], [0.146, 0.0615, 0.063], [0.163, 0.0635, 0.065], [0.181, 0.0645, 0.066], [0.186, 0.062, 0.0635]], band, 20, 0.022);
  s.at([Math.sin(e * -1.9) * 0.0655, 0.164, Math.cos(e * -1.9) * 0.067], [0, e * -1.9, 0], () => {
    s.loft([[-0.013, 0.007, 0.005], [-0.006, 0.0115, 0.0085], [0.006, 0.0115, 0.0085], [0.013, 0.007, 0.005]], band, 10, 0.05);
    s.at([0, -0.006, 0.004], [0.1, 0, 0.28], () => s.loft([[0, 0.006, 0.004], [-0.025, 0.012, 0.004, 0, 0.002], [-0.06, 0.016, 0.003, 0.003, 0], [-0.075, 0.0165, 0.0022, 0.005, 0.002]], band, 9, 0.07));
    s.at([0, -0.004, 0.004], [0.06, 0, -0.5], () => s.loft([[0, 0.006, 0.004], [-0.02, 0.01, 0.004, 0, 0.002], [-0.048, 0.013, 0.003, -0.002, 0]], band, 9, 0.07));
  });
  return s;
}
const INK = new THREE.Color('#14100c');

/** Un ressort lourd : il traîne, dépasse un peu, et se pose. */
class Spring {
  at = 0;
  private speed = 0;
  constructor(private stiff: number, private calm: number) {}
  step(goal: number, dt: number) {
    // Par petits pas : une image longue ne le fait pas exploser.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.speed += ((goal - this.at) * this.stiff - this.speed * this.calm) * h;
      this.at += this.speed * h;
    }
    return this.at;
  }
  kick(by: number) {
    this.speed += by;
  }
}
const { clamp, smoothstep } = THREE.MathUtils;
const [v, w, y3, x3, z3] = Array.from({ length: 5 }, () => new THREE.Vector3());
const m4 = new THREE.Matrix4();
const e3 = new THREE.Euler();
const q1 = new THREE.Quaternion();
/** Le poing serre un manche vertical et regarde devant : la main du pistolet. */
const AIMED = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

/** Un bras et ce qu'il tient. */
interface Side {
  /** Au creux du poing : c'est lui qu'on place. */
  fist: THREE.Group;
  arm: THREE.Mesh;
  /** Le coude, à peu près fixe hors de l'image. */
  elbow: THREE.Vector3;
  /** Du creux du poing au poignet, dans le repère du poing. */
  wrist: THREE.Vector3;
}

/** Ce que je tiens : à droite le revolver, à gauche le marteau. L'axe +Z part devant, +X est à ma gauche. */
export class Arms {
  readonly group = new THREE.Group();
  private gun: Side;
  private club: Side;
  private wheel: THREE.Mesh;
  private cock: THREE.Mesh;
  private leg = new THREE.Group();
  private nose = new THREE.Object3D();
  /** Secondes depuis le dernier tir, coup de marteau, coup de pied, début de recharge. */
  shot = 9;
  swing = 9;
  kick = 9;
  load = 9;
  private was = { shot: 9, swing: 9 };
  private sway = { x: new Spring(190, 17), y: new Spring(190, 17), roll: new Spring(120, 13) };
  /** Le recul : la main part en arrière, le canon monte, l'épaule encaisse. */
  private push = new Spring(260, 19);
  private rise = new Spring(210, 15);
  private side = new Spring(170, 15);
  /** Le marteau traîne, puis rebondit. */
  private weigh = new Spring(240, 15);
  private time = 0;
  /** Les deux mains sur un volant : de 0 à 1, et le dernier coup donné. */
  private held = 0;
  private grab: { since: number; good: boolean } | null = null;
  private heave = new Spring(150, 13);
  hold(grab: { since: number; good: boolean } | null) {
    this.grab = grab;
  }

  constructor(team: string) {
    const mesh = (key: string, make: () => Sculpt) => {
      const m = new THREE.Mesh(once(key, make), cloth);
      m.castShadow = false;
      m.receiveShadow = true;
      m.frustumCulled = false;
      return m;
    };
    const rag = faded(team);
    const limb = (e: number, held: THREE.Object3D[], grip: THREE.Quaternion, hand: THREE.Mesh, elbow: V3): Side => {
      const fist = new THREE.Group();
      hand.quaternion.copy(grip);
      hand.position.set(0, FIST, 0).applyQuaternion(grip);
      fist.add(hand, ...held);
      const arm = mesh(`bras${e}${team}`, () => forearm(e, team));
      this.group.add(fist, arm);
      return { fist, arm, elbow: new THREE.Vector3(...elbow), wrist: hand.position.clone() };
    };
    this.wheel = mesh('barillet', () => drum(new Sculpt()));
    this.wheel.position.set(...DRUM);
    this.cock = mesh('chien', () => cock(new Sculpt()));
    this.cock.position.set(0, 0.084, -0.006);
    this.gun = limb(-1, [mesh(`revolver${team}`, () => revolver(new Sculpt(), rag)), this.wheel, this.cock], AIMED, mesh('main-revolver', () => glove(new Sculpt(), -1, { thick: 0.0175, trigger: true, leather: GLOVE })), [-0.36, -0.46, -0.06]);
    this.nose.position.set(0, BORE, MUZZLE + 0.01);
    this.gun.fist.add(this.nose);
    this.club = limb(1, [mesh('marteau', () => hammer(new Sculpt()))], new THREE.Quaternion(), mesh('main-marteau', () => glove(new Sculpt(), 1, { thick: 0.0195, leather: GLOVE })), [0.36, -0.42, -0.16]);
    // La jambe, pour le coup de pied : la cheville est à l'origine.
    const boot = mesh('botte', () => leg(new Sculpt()));
    this.leg.add(boot);
    this.leg.visible = false;
    this.group.add(this.leg);
    this.group.scale.setScalar(SMALL);
    this.group.visible = false;
  }

  muzzle(out: THREE.Vector3) {
    return this.nose.getWorldPosition(out);
  }

  /** Tend l'avant-bras du poignet au coude, sans le tordre. */
  private reach({ fist, arm, elbow, wrist }: Side, shift: THREE.Vector3) {
    v.copy(wrist).applyQuaternion(fist.quaternion).add(fist.position);
    arm.position.copy(v);
    y3.copy(elbow).add(shift).sub(v).normalize();
    // Le dessus du bras suit le dos de la main.
    z3.set(0, 0, 1).applyQuaternion(fist.quaternion);
    if (fist === this.gun.fist) z3.set(0, 1, 0).applyQuaternion(fist.quaternion);
    x3.crossVectors(y3, z3).normalize();
    z3.crossVectors(x3, y3);
    arm.quaternion.setFromRotationMatrix(m4.makeBasis(x3, y3, z3));
  }

  /** `stride` fait balancer les bras avec les pas ; `turn` les fait traîner derrière le regard. */
  update(dt: number, camera: THREE.Camera, stride: number, moving: number, turn: { x: number; y: number }) {
    this.shot += dt;
    this.swing += dt;
    this.kick += dt;
    this.load += dt;
    this.time += dt;
    const { sway, gun, club, was } = this;
    if (this.shot < was.shot) this.push.kick(-3.4), this.rise.kick(11), this.side.kick((this.time * 997) % 2 > 1 ? 1.6 : -2.2);
    was.shot = this.shot;
    was.swing = this.swing;
    const lag = sway.x.step(clamp(turn.x * 1.2, -0.07, 0.07), dt), drop = sway.y.step(clamp(turn.y * 1.2, -0.05, 0.05), dt);
    const roll = sway.roll.step(clamp(turn.x * 2, -0.12, 0.12), dt);
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    // La caméra regarde vers -Z ; ce qu'on tient est dessiné vers +Z.
    this.group.rotateY(Math.PI);
    // Le pas : un huit couché, les deux mains à contretemps ; à l'arrêt, le souffle.
    const breath = Math.sin(this.time * 1.5) * 0.0022 * (1 - moving);
    const bob = Math.sin(stride) * 0.013 * moving, dip = -Math.abs(Math.cos(stride)) * 0.016 * moving + breath;

    // --- Le revolver
    const back = this.push.step(0, dt), up = this.rise.step(0, dt), twist = this.side.step(0, dt);
    // Il baisse le canon, bascule l'arme, glisse quatre cartouches, et remonte.
    const down = this.load < 2.1 ? smoothstep(this.load, 0, 0.3) * (1 - smoothstep(this.load, 1.72, 2.08)) : 0;
    const poke = down * Math.max(0, Math.sin(this.load * 14)) ** 3;
    gun.fist.position.set(-0.225 + bob + lag + twist * 0.012 + down * 0.05, -0.2 + dip + drop - down * 0.05 + up * 0.028 - poke * 0.006, 0.47 + back * 0.55 - down * 0.06);
    gun.fist.quaternion.setFromEuler(e3.set(-0.045 - up * 0.42 - down * 0.62, 0.1 + twist * 0.05 + lag * 0.8 + down * 0.5, 0.045 + roll * 0.8 + down * 0.95 + twist * 0.05, 'YXZ'));
    // Le barillet tourne d'un cran quand le chien se réarme ; en rechargeant, il file.
    const cocked = smoothstep(this.shot, 0.16, 0.42);
    this.wheel.rotation.z = (Math.PI / 2) * cocked + (down > 0 ? this.load * 7 * down : 0);
    this.cock.rotation.x = this.shot < 0.42 ? 0.06 - 0.62 * cocked : -0.56;
    this.reach(gun, w.set(lag * 0.3, -down * 0.05, back * 0.35));

    // --- Le marteau : il part de derrière l'épaule, tombe de tout son poids, rebondit, et remonte lentement.
    const s = this.swing / 0.56;
    const lift = s < 1 ? smoothstep(s, 0, 0.24) * (1 - smoothstep(s, 0.26, 0.4)) : 0;
    const fall = s < 1 ? (s < 0.24 ? 0 : s < 0.4 ? ((s - 0.24) / 0.16) ** 2 : 1 - smoothstep(s, 0.52, 1)) : 0;
    if (s >= 0.4 && s - dt / 0.56 < 0.4) this.weigh.kick(-2.6);
    const jar = this.weigh.step(0, dt);
    club.fist.position.set(0.25 + bob * 0.8 + lag - fall * 0.16 + lift * 0.05, -0.225 - dip * 0.4 + breath + drop + lift * 0.13 + fall * 0.05 + jar * 0.03, 0.45 + fall * 0.12 - lift * 0.1);
    // Debout, un peu en avant et vers l'intérieur ; le manche passe de la verticale à l'horizontale.
    club.fist.quaternion.setFromEuler(e3.set(-1.42 - lift * 0.6 + fall * 1.42 - jar * 0.35, 0.02 - fall * 0.24 + lag, 0.16 + roll - fall * 0.2 + lift * 0.18, 'YXZ'));
    this.reach(club, w.set(lag * 0.3, lift * 0.16, lift * -0.05 + fall * 0.12));

    // --- Les mains sur le volant : l'arme pend à la ceinture, on tire d'un côté, on pousse de l'autre.
    this.held += ((this.grab ? 1 : 0) - this.held) * (1 - Math.exp(-dt * 11));
    const heave = this.heave.step(this.grab && this.grab.since < 0.32 ? (this.grab.good ? 1 : 0.22) : 0, dt);
    if (this.held > 0.01) {
      const h = this.held * this.held * (3 - 2 * this.held);
      const shiver = this.grab && !this.grab.good && this.grab.since < 0.4 ? Math.sin(this.time * 90) * 0.008 : 0;
      for (const [side, e] of [[gun, -1], [club, 1]] as const) {
        side.fist.position.lerp(v.set(e * (0.19 - heave * 0.05) - heave * 0.13 + shiver, -0.17 + breath + heave * 0.02, 0.5 + e * heave * 0.13), h);
        side.fist.quaternion.slerp(q1.setFromEuler(e3.set(-0.25, e * 0.35 - heave * 0.5, e * -0.9, 'YXZ')), h);
        this.reach(side, w.set(0, 0, e * heave * 0.1));
      }
    }

    // --- La botte
    const k = this.kick / 0.42;
    this.leg.visible = k < 1;
    if (k < 1) {
      const out = Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5) * (1 - smoothstep(k, 0.62, 1));
      this.leg.position.set(-0.03, -0.85 + out * 0.52, 0.3 + out * 0.52);
      this.leg.quaternion.copy(q1.setFromEuler(e3.set(-1.0 - out * 0.86, 0.04, 0.12)));
    }
  }

  dispose() {
    // Les formes restent : le prochain abordage les reprend.
    this.group.removeFromParent();
  }
}

/** La jambe jusqu'au genou ; semelle vers -Y, pointe vers +Z. */
function leg(s: Sculpt) {
  const boot = stuff('#33241a', FAB.cuir, 0.4), sole = stuff('#15110e', FAB.cuir, 0.2);
  s.at([0, 0, 0], [Math.PI / 2, 0, 0], () => {
    s.loft([[-0.086, 0.022, 0.03, 0, 0.045], [-0.078, 0.034, 0.046, 0, 0.038], [-0.04, 0.041, 0.062, 0, 0.022], [0.0, 0.043, 0.066, 0, 0.018], [0.05, 0.046, 0.05, 0, 0.036], [0.1, 0.051, 0.039, 0, 0.048], [0.15, 0.05, 0.034, 0, 0.054], [0.185, 0.041, 0.029, 0, 0.058], [0.203, 0.022, 0.018, 0, 0.064]], boot, 20, 0.022);
    s.loft([[0.125, 0.0525, 0.0375, 0, 0.0505, 2.2], [0.16, 0.0515, 0.0352, 0, 0.0535, 2.2], [0.193, 0.037, 0.0272, 0, 0.0595], [0.207, 0.018, 0.0155, 0, 0.065]], stuff('#4a4640', FAB.acier, 0.45), 18);
  });
  s.loft([[-0.104, 0.046, 0.142, 0, 0.06, 2.6], [-0.1, 0.0515, 0.149, 0, 0.06, 2.6], [-0.086, 0.0525, 0.15, 0, 0.06, 2.6]], sole, 26);
  for (let i = 0; i < 9; i++) s.box(0.088 - Math.abs(i - 4) * 0.006, 0.009, 0.011, sole, [0, -0.107, -0.065 + i * 0.0315]);
  s.loft([[-0.005, 0.044, 0.052, 0, -0.004], [0.06, 0.0475, 0.054, 0, -0.008], [0.14, 0.054, 0.062, 0, -0.012], [0.23, 0.06, 0.068, 0, -0.014], [0.262, 0.0615, 0.0695, 0, -0.014]], boot, 22, 0.035);
  s.loft([[0.256, 0.0635, 0.0715, 0, -0.014], [0.262, 0.0655, 0.0735, 0, -0.014], [0.27, 0.064, 0.072, 0, -0.014]], { ...boot, r: 0.7 }, 22);
  s.loft([[0.235, 0.055, 0.064, 0, -0.012], [0.3, 0.066, 0.074, 0, -0.008], [0.38, 0.07, 0.078], [0.45, 0.074, 0.084]], stuff('#3a342c', FAB.toile, 0.1), 22, 0.06);
  for (const [q, r] of [[0.052, 0.0545], [0.125, 0.0605], [0.198, 0.066]]) s.at([0, q, -0.008], [0, 0, 0], () => buckled(s, 0, r, 0.018, STRAP, -1.2));
  // Les lacets, croisés sur le cou-de-pied.
  for (let i = 0; i < 5; i++) for (const e of [-1, 1]) s.bar([e * 0.02, 0.028 - i * 0.017, 0.049 + i * 0.016], [-e * 0.02, 0.014 - i * 0.017, 0.062 + i * 0.016], 0.0021, stuff('#80694a', FAB.corde), 0.0021, 6);
  return s;
}
