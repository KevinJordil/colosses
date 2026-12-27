import * as THREE from 'three';
import { barrel, bolt, cast, DARKS, plate } from '../boarding/props';
import { Sculpt } from '../crew/sculpt';
import { grit } from '../materials';
import { monCote } from './lieu-chezmoi';
import { Desert } from './lieu-desert';
import { Machine } from './lieu-machine';
import { brules, HAUT, plancher } from './lieu-sol';
import type { Monde, Morceau } from './monde';
import { fut, WALL } from './plan';
import type { Camp, Evenement } from './regle';

// Le lieu : un plancher de fer entre deux machines qui roulent côte à côte, accrochées par deux chaînes, dans un désert qui défile.
// Rien de ce que les gens touchent ne bouge ; tout le reste vit un peu.

/** Allure, en mètres par seconde : lourde. */
const ALLURE = 4.4;
const MAILLONS = 46;

export class Lieu implements Morceau {
  private desert = new Desert();
  private machine = new Machine();
  private chaines: THREE.InstancedMesh;
  private futs: THREE.InstancedMesh;
  /** La forge d'en face ; puis la mienne, qui sert aussi d'éclair quand un tonneau saute. */
  private forge = new THREE.PointLight('#ff7a2c', 0, 15, 1.7);
  private mienne = new THREE.PointLight('#ff5a22', 0, 17, 1.6);
  private danger: [number, number] = [0, 0];
  /** Secondes depuis que ce tonneau est posé, et ce qu'il tremble d'avoir pris une balle. */
  private pose: [number, number] = [9, 9];
  private choc: [number, number] = [0, 0];
  private la: [boolean, boolean] = [true, true];
  private eclair = 0;
  private perdu: Camp | null = null;
  private depuis = 0;
  private dette = { suie: 0, vapeur: 0, porte: 0 };

  constructor(private monde: Monde) {
    const { scene } = monde, s = new Sculpt(), l = 0.5;
    s.run(Array.from({ length: 12 }, (_, k): [number, number, number] => { const w = (k / 12) * 6.2832; return [Math.cos(w) * l * 0.5 + Math.sign(Math.cos(w)) * 0.05, 0, Math.sin(w) * l * 0.31]; }), 0.066, cast('#4b4036', 0.55), 7, 1, true);
    this.chaines = new THREE.InstancedMesh(s.done(), grit, MAILLONS * 2);
    const t = new Sculpt();
    // Plus gros qu'un homme n'en roulerait : on doit le voir du balcon. Rouge sombre, une bande claire, deux cales.
    t.at([0, 0.07, 0], [0, 0, 0], () => barrel(t, 0.4, 1.22, plate('#6e0805', 0.2), 1));
    t.loft([[0.6, 0.415, 0.415], [0.605, 0.423, 0.423], [0.79, 0.423, 0.423], [0.795, 0.415, 0.415]], plate('#b9a987', 0.5), 30, 0, undefined, true);
    for (const e of [-1, 1]) { t.box(0.92, 0.09, 0.14, cast('#3a322a', 0.6), [0, 0.03, e * 0.24]); bolt(t, [0.4, 0.07, e * 0.24], 0.025, [0, 0, 0], DARKS); }
    this.futs = new THREE.InstancedMesh(t.done(), grit, 2);
    for (const m of [this.chaines, this.futs]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    this.forge.position.set(WALL + 0.9, HAUT + 1.9, 0);
    // L'ombre du mur : juste ce qu'il faut au pied de la porte. La vraie couvrirait toute la place, et l'on n'y verrait plus personne.
    const ombre = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    const formes: [number, number, number, number, number, number][] = [[WALL + 3.5, -1.2, -12.8, 5, 8, 8.2], [WALL + 3.2, 1.8, -12.4, 2.6, 5, 4.6], [WALL + 4.4, 3.4, -9.6, 1.2, 5, 1.2], [WALL + 3.5, -1.2, 12.6, 5, 7.4, 8.6], [WALL + 3.1, 2.4, 11.2, 1, 4, 1.2], [WALL + 3.5, -1.9, 19, 5, 6, 3.6], [WALL + 3.4, -1, 0, 5, 7.2, 17], [WALL + 5.1, 1.6, -1.6, 0.6, 7.4, 8.4]];
    for (const [x, y, z, w, h, d] of formes) { const o = ombre.clone(); o.position.set(x, y - 1.2, z); o.scale.set(w, h, d); o.castShadow = true; scene.add(o); }
    scene.add(this.desert.root, this.machine.root, plancher(), monCote(), this.chaines, this.futs, this.forge, this.mienne);
    this.neuf();
  }

  neuf() {
    this.perdu = null; this.depuis = 0; this.eclair = 0; this.danger = [0, 0];
    this.machine.neuf();
    for (const b of brules) b.w = 0;
    const { camps } = this.monde.regle;
    this.la = [camps[0].tonneau.la, camps[1].tonneau.la]; this.pose = [9, 9]; this.choc = [0, 0];
  }

  private p = new THREE.Vector3();
  entend(e: Evenement) {
    const { p, monde } = this;
    if (e.quoi === 'balle' && e.cible?.quoi === 'tonneau') this.choc[e.cible.b.c] = 1;
    else if (e.quoi === 'boum') {
      const { c, cote } = e.b;
      fut(c, cote, p);
      brules[c * 2 + (cote > 0 ? 1 : 0)].set(p.x, p.z, 1.75 + Math.random() * 0.25, 1);
      this.mienne.position.set(p.x, p.y + 1.6, p.z); this.eclair = 1;
    } else if (e.quoi === 'fin' && !e.tenu) {
      this.perdu = e.gagne ? 0 : 1; this.depuis = 0;
      if (this.perdu) this.machine.cede = true;
      monde.secoue(0.7);
      // Le souffle de la forge par la porte ouverte.
      const [x, y, d] = this.perdu ? [WALL - 0.4, HAUT, -1] : [-WALL + 1.2, HAUT, 1];
      for (let i = 0; i < 26; i++) monde.fumee.emit(p.set(x, y + 0.2 + Math.random() * 2.6, (Math.random() - 0.5) * 3), [d * (1.5 + Math.random() * 4), 0.4 + Math.random() * 1.4, (Math.random() - 0.5) * 3.4], { color: i % 3 ? '#a08c76' : '#3b3029', size: 0.3 + Math.random() * 0.3, grow: 1.1 + Math.random(), opacity: 0.4, life: 1.2 + Math.random() * 1.6 });
      for (let i = 0; i < 4; i++) monde.fumee.spark(p.set(x + d * 0.3, y + 0.4 + i * 0.8, (i % 2 ? 1 : -1) * 1.6), 12, '#ffa24a', 6);
    }
  }

  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly tour = new THREE.Quaternion();
  private readonly un = new THREE.Vector3(1, 1, 1);
  private readonly long = new THREE.Vector3(1, 0, 0);
  private readonly bout = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

  update(dt: number) {
    const { monde, desert, machine, danger } = this, { regle, temps } = monde;
    desert.roule(ALLURE * dt);
    // Qui perd se voit à sa porte : elle ne dit rien avant que la ligne soit bien entrée chez lui.
    for (const c of [0, 1] as const) {
      const vers = c ? regle.front : -regle.front, but = this.perdu === c ? 1 : THREE.MathUtils.smoothstep(vers, 0.35, 0.95);
      danger[c] += (but - danger[c]) * (1 - Math.exp(-dt * 3));
    }
    this.depuis += dt;
    const bouffee = 0.5 + 0.3 * Math.sin(temps * 5.3) * Math.sin(temps * 3.1) + 0.2 * Math.sin(temps * 11.7);
    const ouvre = this.perdu === 1 ? 1 + 2.6 * Math.exp(-this.depuis * 0.9) : 0;
    machine.update(temps, dt, desert.route, danger[1], 0.72 + 0.12 * bouffee + danger[1] * (0.8 + 0.5 * bouffee) + ouvre);
    this.forge.intensity = 28 + 7 * bouffee + danger[1] * (46 + 40 * bouffee) + ouvre * 70;
    this.forge.position.x = WALL + 0.9 - 1.3 * Math.min(1, ouvre);
    // Ma porte est sous mes pieds : c'est sa lueur sur les marches qui me prévient. Basse et faible : elle ne doit pas teindre les gens.
    if ((this.eclair -= dt * 3.2) > 0) { this.mienne.color.set('#ffb060'); this.mienne.intensity = 420 * this.eclair ** 2; }
    else {
      this.eclair = 0;
      this.mienne.color.set('#ff4a1a'); this.mienne.position.set(-8.3, HAUT + 0.5, 0);
      this.mienne.intensity = danger[0] * (26 + 22 * bouffee) + (this.perdu === 0 ? 70 * Math.exp(-this.depuis * 0.8) : 0);
    }
    this.tends(temps);
    this.tonneaux(dt);
    this.fume(dt, danger);
  }

  /** Les chaînes : elles se tendent quand les machines s'écartent, et battent un peu. */
  private tends(temps: number) {
    const { m, q, tour, un, long, bout: [a, b, p, n], chaines } = this;
    for (const e of [0, 1]) {
      const creux = (e ? 0.8 : 1.15) + 0.22 * Math.sin(temps * 0.83 + e * 2.2) + 0.05 * Math.sin(temps * 5.1 + e);
      a.copy(ATTACHES[e][0]); b.copy(ATTACHES[e][1]);
      const at = (t: number, out: THREE.Vector3) => out.lerpVectors(a, b, t).setY(a.y + (b.y - a.y) * t - 4 * creux * t * (1 - t)).setZ(a.z + (b.z - a.z) * t + 0.05 * Math.sin(temps * 2.3 + t * 7) * Math.sin(t * Math.PI));
      at(0, p);
      for (let i = 0; i < MAILLONS; i++) {
        at((i + 1) / MAILLONS, n);
        q.setFromUnitVectors(long, b.copy(n).sub(p).normalize()).multiply(tour.setFromAxisAngle(long, i % 2 ? 1.45 : -0.12));
        m.compose(a.copy(p).add(n).multiplyScalar(0.5), q, un);
        chaines.setMatrixAt(e * MAILLONS + i, m);
        p.copy(n);
        a.copy(ATTACHES[e][0]); b.copy(ATTACHES[e][1]);
      }
    }
    chaines.instanceMatrix.needsUpdate = true;
  }

  private tonneaux(dt: number) {
    const { m, q, p, futs, monde } = this;
    let n = 0;
    for (const { c, tonneau } of monde.regle.camps) {
      if (tonneau.la && !this.la[c]) this.pose[c] = 0;
      this.la[c] = tonneau.la;
      const avant = this.pose[c];
      this.pose[c] += dt;
      this.choc[c] = Math.max(0, this.choc[c] - dt * 5);
      if (!tonneau.la) continue;
      fut(c, tonneau.cote, p);
      // Il arrive par en haut, au bout d'un filin, et se pose d'un coup.
      const t = Math.min(1, this.pose[c] / 0.55), haut = 5 * (1 - t) ** 1.6, tangue = this.choc[c] * 0.06 * Math.sin(this.pose[c] * 60) + 0.12 * (1 - t) * Math.sin(this.pose[c] * 9);
      if (avant < 0.55 && this.pose[c] >= 0.55) for (let i = 0; i < 9; i++) { const a = i * 0.7; monde.fumee.emit(this.bout[3].set(p.x + Math.cos(a) * 0.4, p.y + 0.06, p.z + Math.sin(a) * 0.4), [Math.cos(a) * 1.2, 0.2, Math.sin(a) * 1.2], { color: '#a08a70', size: 0.12, grow: 0.5, opacity: 0.35, life: 0.7, floor: p.y }); }
      q.setFromEuler(this.angles.set(tangue, c * 2.1 + 0.4, tangue * 0.7));
      futs.setMatrixAt(n++, m.compose(p.setY(p.y + haut), q, this.un));
    }
    futs.count = n;
    futs.instanceMatrix.needsUpdate = true;
  }
  private readonly angles = new THREE.Euler();

  /** Ce qui fume. Peu, et jamais devant la mêlée : le vent de la course emporte tout vers l'arrière, à droite. */
  private fume(dt: number, danger: [number, number]) {
    const { dette, p, monde: { fumee, temps } } = this, any = (n: number) => (Math.random() - 0.5) * n;
    for (dette.suie += dt * 13; dette.suie > 1; dette.suie--) {
      const [x, y, z, r] = Math.random() < 0.5 ? [WALL + 4.5, 12.1, -9.6, 0.5] : [WALL + 3.6, 6.7, 10.8, 0.2];
      fumee.emit(p.set(x + any(r), y, z + any(r)), [0.7 + any(0.5), 1.5 + any(0.6), 3.4 + any(0.7)], { color: '#2b2420', size: r * 1.1, grow: r * 3.4 + 0.5, opacity: 0.34, life: 1.6 + Math.random() * 1.4, along: [0.1, 1.1, 0.4] });
    }
    // Une fuite à la fois, qui change d'endroit.
    const quand = temps * 0.42, n = Math.floor(quand);
    if (quand - n < 0.45) for (dette.vapeur += dt * 20; dette.vapeur > 1; dette.vapeur--) {
      const [x, y, z, vx, vy] = FUITES[(n * 5) % FUITES.length];
      fumee.emit(p.set(x, y, z), [vx + any(0.4), vy + any(0.4), 1.6 + any(0.6)], { color: '#cfc6b8', size: 0.07, grow: 0.75, opacity: 0.26, life: 0.7 + Math.random() * 0.5, along: [0.1, 0.7, 0.3] });
    }
    // Une porte qui lâche crache par ses joints.
    for (const c of [0, 1] as const) if (danger[c] > 0.45) for (dette.porte += dt * 16 * danger[c]; dette.porte > 1; dette.porte--) {
      const e = Math.random() < 0.5 ? -1 : 1, d = c ? -1 : 1;
      fumee.emit(p.set(c ? WALL - 0.55 : -WALL + 1, HAUT + 0.3 + Math.random() * 2.7, e * 1.95), [d * (0.7 + Math.random()), 0.7, e * (0.9 + Math.random())], { color: '#b9a48e', size: 0.08, grow: 0.7, opacity: 0.24, life: 0.8 });
      if (Math.random() < 0.12) fumee.spark(p, 4, '#ff9a42', 3.2);
    }
  }
}
/** Les deux bouts de chaque chaîne. Celle de droite passe bas, contre le plancher : au-dessus, c'est la place de mon grappin. */
const ATTACHES = [[new THREE.Vector3(-10.4, 1.9, -9.9), new THREE.Vector3(WALL - 0.1, 3.1, -8.75)], [new THREE.Vector3(-10.4, -0.5, 8.5), new THREE.Vector3(WALL - 0.1, 1.35, 8.6)]];
/** D'où s'échappe la vapeur : place, puis élan vers nous et vers le haut. */
const FUITES: [number, number, number, number, number][] = [[WALL, 4.1, 6.6, -0.9, 0.8], [WALL + 0.2, 2.1, 11.2, -1.2, 0.5], [WALL - 0.2, -2, 17.4, -1.4, 0.4], [WALL + 1, 7.8, -10.6, -0.4, 1.8], [WALL + 0.3, 1.7, -5.4, -1, 0.7], [WALL, 4.1, -8.6, -0.8, 0.9]];
