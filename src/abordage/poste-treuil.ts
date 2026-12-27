import * as THREE from 'three';
import type { Particles } from '../particles';
import { grit } from '../materials';
import type { Grappin } from './regle';
import { HAUT, LAMPE, POULIE, RENVOI, TAMBOUR, type Formes } from './poste-formes';

// Le grappin et son treuil. Tout se lit sur l'objet : crochet serré sous sa lampe allumée, il est prêt ; berceau ouvert et vide, il est parti ;
// crochet qui remonte au bout du câble, il revient, et sa hauteur dit combien il reste.

const lisse = THREE.MathUtils.smoothstep, BAS = new THREE.Vector3(0, -1, 0), HAUTE = new THREE.Vector3(0, 1, 0);
const [a, b, c, d, e] = Array.from({ length: 5 }, () => new THREE.Vector3());
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();

/** Tous les câbles de la place en un seul dessin : des bouts de toron mis à la file. */
export class Cables {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(f: Formes, private oeil: THREE.Vector3, private most = 300) {
    this.mesh = new THREE.InstancedMesh(f.toron, grit, most);
    this.mesh.frustumCulled = false;
  }
  debut() { this.n = 0; }
  /** `mou` : de combien il pend ; `jeu` : de combien il vibre, en travers. `fort` : plus épais, pour qu'on voie qu'il tient. */
  tend(from: THREE.Vector3, to: THREE.Vector3, r: number, mou = 0, jeu = 0, temps = 0, fort = 1) {
    const long = from.distanceTo(to), gros = Math.max(r, d.copy(from).lerp(to, 0.6).distanceTo(this.oeil) * 0.0019) * fort, n = Math.min(this.most - this.n, Math.max(1, Math.ceil(long / Math.max(0.12, gros * 10))));
    if (long < 0.004 || n < 1) return;
    c.copy(to).sub(from).cross(HAUTE).normalize();
    a.copy(from);
    for (let i = 1; i <= n; i++) {
      const u = i / n, ventre = Math.sin(u * Math.PI);
      b.copy(from).lerp(to, u);
      b.y += -mou * 4 * u * (1 - u) + jeu * 0.5 * ventre * Math.sin(temps * 71 + u * 9);
      b.addScaledVector(c, jeu * ventre * Math.sin(temps * 93 + u * 14));
      const l = d.copy(b).sub(a).length();
      // De loin, jamais plus fin qu'un trait bien visible.
      const w = Math.max(r, a.distanceTo(this.oeil) * 0.0019) * fort;
      m.compose(a, q.setFromUnitVectors(HAUTE, d.divideScalar(l || 1)), e.set(w, l * 1.02, w));
      this.mesh.setMatrixAt(this.n++, m);
      a.copy(b);
    }
  }
  fin() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}

const ETEINT = new THREE.Color('#2a2620'), CHAUDE = new THREE.Color(5.2, 3.3, 1.35);
export class Treuil {
  readonly root = new THREE.Group();
  readonly crochet: THREE.Mesh;
  /** L'œil du crochet, sa tête, le tambour et la lampe, dans le monde. */
  readonly oeil = new THREE.Vector3(); readonly tete = new THREE.Vector3(); readonly tambour = new THREE.Vector3(); readonly lampe = new THREE.Vector3();
  /** Le bout du câble, tout en bas, avant de remonter. */
  readonly bas = new THREE.Vector3();
  /** Force de la lampe, de 0 à 1 et un peu plus. */
  feu = 1;
  private rouleau = new THREE.Group(); private tours: THREE.Mesh; private poulies: THREE.Mesh[]; private berceau = new THREE.Group(); private pinces: THREE.Group[];
  private ampoule = new THREE.MeshBasicMaterial();
  private etat = 'pret'; private depart = new THREE.Vector3(); private pris = new THREE.Vector3(); private ecart = new THREE.Vector3(); private avant = new THREE.Vector3(); private vu = new THREE.Vector3(); private vif = 0;
  private pose = new THREE.Quaternion(); private serre = 1; private avance = 0; private choc = 0; private vchoc = 0; private long = 0; private grain = 0; private yaw = 0;
  constructor(private f: Formes, private fumee: Particles, private cables: Cables, ombre: boolean) {
    const mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, grit); o.castShadow = o.receiveShadow = ombre; return o; };
    this.crochet = mesh(f.crochet);
    this.rouleau.position.set(...TAMBOUR);
    this.rouleau.add(mesh(f.tambour), (this.tours = mesh(f.tours)));
    this.poulies = [POULIE, RENVOI].map((p) => { const o = mesh(f.poulie); o.position.set(...p); return o; });
    this.pinces = [1, -1].map((s) => { const g = new THREE.Group(), o = mesh(f.machoire); g.position.set(s * 0.012, 0.035, 0); if (s < 0) o.rotation.y = Math.PI; g.add(o); return g; });
    this.berceau.add(...this.pinces);
    const globe = new THREE.Mesh(this.f.globe, this.ampoule);
    globe.position.set(LAMPE[0], LAMPE[1] - 0.015, LAMPE[2]);
    this.root.add(mesh(f.potenceCourte), this.rouleau, ...this.poulies, this.berceau, globe);
  }
  get k() { return this.root.scale.x; }
  /** Le pose : le berceau en `ici`, tourné de `yaw`, à l'échelle `k`, et le crochet qui descend jusqu'en `bas`. */
  place(ici: THREE.Vector3, yaw: number, k: number, bas: THREE.Vector3) {
    this.root.position.copy(ici); this.root.rotation.set(0, (this.yaw = yaw), 0); this.root.scale.setScalar(k); this.crochet.scale.setScalar(k);
    this.bas.copy(bas);
  }
  neuf() { this.etat = 'pret'; this.serre = 1; this.ecart.set(0, 0, 0); this.feu = 1; }
  /** Il s'enclenche : la potence sonne, une petite gerbe. */
  clac() { this.vchoc = 2.4; this.feu = 2.2; this.serre = 0.4; this.gerbe(this.oeil, 14, 2.2, 0.05); }
  /** Il part : la potence recule d'un coup. */
  part() { this.vchoc = -4.2; this.gerbe(this.oeil, 10, 3, 0.05); for (let i = 0; i < 7; i++) this.fumee.emit(this.oeil, [(Math.random() - 0.2) * 1.6, 0.4 + Math.random(), (Math.random() - 0.5) * 1.6], { color: '#cfc6b8', size: 0.09, grow: 0.5, opacity: 0.4, life: 0.5 + Math.random() * 0.4 }); }
  mord() { this.vchoc = 3; }
  arrache() { this.vchoc = 6; this.gerbe(this.tambour, 22, 4, 0.06); }
  private gerbe(at: THREE.Vector3, n: number, v: number, size: number) {
    for (let i = 0; i < n; i++) this.fumee.emit(at, [(Math.random() - 0.5) * v, (Math.random() - 0.2) * v, (Math.random() - 0.5) * v], { color: '#ffb866', power: 8, size: size * (0.6 + Math.random()), heat: 1, gravity: 9, life: 0.16 + Math.random() * 0.4 });
  }
  /** `proie` : il y a quelqu'un à accrocher. `buste` : sa poitrine, tenue à jour tant qu'on le voit. */
  update(dt: number, temps: number, g: Grappin, proie: boolean, buste: THREE.Vector3) {
    const { root, berceau, k } = this, u = g.dure ? Math.min(1, g.t / g.dure) : 0;
    this.vif = buste.distanceToSquared(this.vu) > 1e-9 ? 0.15 : this.vif - dt; this.vu.copy(buste);
    if (g.etat !== this.etat) {
      if (g.etat === 'vole') this.depart.copy(this.oeil);
      if (g.etat === 'arrache') this.pris.copy(this.oeil);
      if (g.etat === 'remonte') { this.monte(0); this.ecart.copy(this.oeil).sub(this.avant); }
      this.etat = g.etat;
    }
    // La potence encaisse, le bras tire vers la proie quand il tient.
    const h = Math.min(dt, 0.04);
    this.vchoc += (-this.choc * 520 - this.vchoc * 17) * h; this.choc += this.vchoc * h;
    const peine = g.etat === 'tient' ? 1 : g.etat === 'arrache' ? 1 - u : 0;
    root.rotation.set(-this.choc * 0.35 - peine * (0.045 + 0.007 * Math.sin(temps * 83)), this.yaw, this.choc * 0.2 + peine * 0.005 * Math.sin(temps * 97));
    // Une proie : le berceau s'avance et baisse le nez vers la mêlée.
    this.avance += ((g.etat === 'pret' && proie ? 1 : 0) - this.avance) * (1 - Math.exp(-dt * 7));
    const s = lisse(this.avance, 0, 1), bat = proie ? 0.5 + 0.5 * Math.sin(temps * 13) : 0;
    berceau.position.set(-0.07 * s, -0.01 - 0.02 * s, -0.05 * s); berceau.rotation.set(0.16 + 0.42 * s, 0, -0.1 * s);
    const ferme = g.etat === 'pret' ? 1 : 0;
    this.serre += (ferme - this.serre) * (1 - Math.exp(-dt * (ferme ? 26 : 34)));
    this.pinces[0].rotation.z = 0.78 * (1 - this.serre); this.pinces[1].rotation.z = -0.78 * (1 - this.serre);
    const veut = g.etat === 'pret' ? (proie ? 0.55 + 0.85 * bat : 0.95) : 0;
    this.feu += (veut - this.feu) * (1 - Math.exp(-dt * (this.feu > 1.4 ? 5 : 22)));
    this.ampoule.color.copy(ETEINT).lerp(CHAUDE, this.feu);
    root.updateMatrixWorld(true);
    root.localToWorld(this.tambour.set(...TAMBOUR)); root.localToWorld(this.lampe.set(...LAMPE));

    // --- Où est le crochet
    const { oeil, crochet } = this;
    if (g.etat === 'pret') { this.repos(oeil, this.pose); crochet.quaternion.copy(this.pose); }
    else if (g.etat === 'vole' || g.etat === 'tient') {
      // La tête mord dans la poitrine : l'œil est une longueur en deçà.
      const from = this.depart, vers = e.copy(buste).sub(from).normalize();
      d.copy(buste).addScaledVector(vers, -HAUT * k * 1.5);
      if (g.etat === 'vole') { oeil.copy(from).lerp(d, u ** 0.9); oeil.y += Math.sin(u * Math.PI) * 0.7; vers.y += Math.cos(u * Math.PI) * 0.12; }
      else oeil.copy(d).addScaledVector(HAUTE, Math.sin(temps * 57) * 0.02);
      q.setFromUnitVectors(BAS, vers.normalize());
      if (g.etat === 'vole') q.multiply(q2.setFromAxisAngle(HAUTE, u * 5));
      crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 30));
    } else if (g.etat === 'arrache') {
      if (this.vif > 0) oeil.lerp(d.copy(buste), 1 - Math.exp(-dt * 40));
      else {
        // Une grande courbe : il décolle, passe au-dessus de la mêlée, et tombe sous mon bord.
        const w = u * u * (1.6 - 0.6 * u), n = 1 - w;
        a.copy(this.pris).lerp(this.bas, 0.42); a.y = Math.max(this.pris.y, root.position.y) + 1.5;
        oeil.copy(this.pris).multiplyScalar(n * n).addScaledVector(a, 2 * n * w).addScaledVector(this.bas, w * w);
      }
      q.setFromUnitVectors(BAS, e.copy(oeil).sub(this.tambour).normalize());
      crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 14));
    } else {
      this.monte(u);
      // Le bout qui revient de loin fouette, puis pend.
      const loin = 1 - lisse(g.t, 0, 0.42), t = g.t;
      root.localToWorld(b.set(0, 0, 0));
      const pend = Math.exp(-t * 0.8) * Math.sin(t * 4.3) * 0.13 * (1 - lisse(u, 0.8, 1)), l = b.y - this.avant.y;
      e.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      oeil.copy(this.avant).addScaledVector(e, l * pend).addScaledVector(this.ecart, loin * loin);
      this.repos(d, this.pose);
      const fin = lisse(u, 0.86, 1);
      q.setFromAxisAngle(e.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), pend).multiply(q2.setFromAxisAngle(HAUTE, this.yaw + (1 - u) * 1.6 * Math.sin(t * 1.1)));
      q.slerp(this.pose, fin);
      crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 12));
      if (u > 0.97) crochet.quaternion.copy(q);
    }
    // De loin il grossit un peu : on doit le voir mordre.
    const taille = k * (1.08 + 0.95 * lisse(oeil.distanceTo(root.position), 1.5 * k, 13));
    crochet.position.copy(oeil); crochet.scale.setScalar(taille);
    this.tete.set(0, -HAUT * 0.86 * taille, 0).applyQuaternion(crochet.quaternion).add(oeil);

    // --- Le câble : du tambour au renvoi, au bout du bras, puis au crochet.
    const r = 0.0135 * k, tendu = g.etat === 'tient', file = g.etat === 'vole';
    const P = root.localToWorld(poulieA.set(POULIE[0] - 0.062, POULIE[1] + 0.012, 0)), R = root.localToWorld(poulieB.set(RENVOI[0], RENVOI[1] + 0.066, RENVOI[2])), H = root.localToWorld(poulieC.set(POULIE[0], POULIE[1] + 0.066, 0));
    const T = root.localToWorld(poulieD.set(TAMBOUR[0] + 0.07 * Math.sin(this.long * 1.7), TAMBOUR[1] + 0.105, TAMBOUR[2] - 0.01)), D = root.localToWorld(poulieE.set(RENVOI[0] + 0.05, RENVOI[1] + 0.03, RENVOI[2] + 0.055));
    const { cables } = this;
    cables.tend(T, D, r, 0, tendu ? 0.004 : 0, temps); cables.tend(D, R, r); cables.tend(R, H, r, 0, tendu ? 0.003 : 0, temps); cables.tend(H, P, r);
    cables.tend(P, oeil, r, file ? 0.5 * u : 0, file ? 0.16 * u : tendu ? 0.035 + 0.05 * u : g.etat === 'arrache' ? 0.1 * (1 - u) : 0, temps, tendu || g.etat === 'arrache' ? 1.8 : 1.1);
    const l = (this.long = P.distanceTo(oeil) / k);
    this.rouleau.rotation.x = l / 0.11; this.rouleau.position.y = TAMBOUR[1] + peine * 0.004 * Math.sin(temps * 120);
    for (const o of this.poulies) o.rotation.z = -l / 0.07;
    const plein = 1 - 0.26 * lisse(l, 0, 14); this.tours.scale.set(1, plein, plein);
    // --- Ce qui frotte fait feu.
    if (tendu || (g.etat === 'arrache' && u < 0.6)) for (this.grain += dt * 46; this.grain > 1; this.grain--) {
      const la = Math.random() < 0.5;
      d.copy(la ? this.tambour : P); if (la) d.y += 0.1 * k;
      b.copy(oeil).sub(P).normalize();
      this.fumee.emit(d, [-b.x * 1.4 + (Math.random() - 0.5) * 1.6, 0.5 + Math.random() * 1.6, -b.z * 1.4 + (Math.random() - 0.5) * 1.6], { color: '#ffb05a', power: 8, size: 0.05 * k, heat: 1, gravity: 9, life: 0.2 + Math.random() * 0.35 });
      if (tendu) this.fumee.emit(this.tete, [(Math.random() - 0.5) * 5, 1 + Math.random() * 4, (Math.random() - 0.5) * 5], { color: '#ffb05a', power: 9, size: 0.15, heat: 1, gravity: 14, life: 0.25 + Math.random() * 0.4 });
      if (la && Math.random() < 0.3) this.fumee.emit(this.tambour, [(Math.random() - 0.5) * 0.4, 0.5, (Math.random() - 0.5) * 0.4], { color: '#b9b0a2', size: 0.06 * k, grow: 0.3 * k, opacity: 0.22, life: 0.7 });
    }
  }
  /** La place du crochet serré dans le berceau. */
  private repos(p: THREE.Vector3, r: THREE.Quaternion) { this.berceau.localToWorld(p.set(0, -0.015, 0)); this.berceau.getWorldQuaternion(r); }
  /** Pendu au câble, à `u` du chemin : à vitesse égale, c'est la jauge. */
  private monte(u: number) { this.repos(this.avant, q2); this.avant.lerpVectors(this.bas, this.avant, u); }
}
const [poulieA, poulieB, poulieC, poulieD, poulieE] = Array.from({ length: 5 }, () => new THREE.Vector3());
