import * as THREE from 'three';
import { grit, OVERLAY } from '../materials';
import { BOUT, BRIDE, CADRAN, CERCLE, monstre, PENCHE, POING, POTS, VOLANT } from './poste-monstre-formes';
import { GROS, PAUME } from './poste-poing';

// Ma sulfateuse. Je la porte : elle est fixée à mon regard, mes mains sont fixées à elle, le lance-grappin est boulonné dessus. Tout bouge d'un bloc.

/** Énorme : elle doit manger l'image. */
const TAILLE = 1.2;
const CADENCE = (11 / 6) * Math.PI * 2, BANDE = 17;
const [v, w] = [new THREE.Vector3(), new THREE.Vector3()], m = new THREE.Matrix4(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
const DEMI = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
/** La bande monte du bas de l'image, passe devant ma main gauche, et entre dans le bloc. */
const chemin = new THREE.CatmullRomCurve3([[0.62, -0.62, 0.3], [0.6, -0.36, 0.34], [0.53, -0.13, 0.38], [0.43, -0.02, 0.4], [0.33, -0.03, 0.4], [0.2, -0.055, 0.4]].map((p) => new THREE.Vector3(...p)));
const PAS = Array.from({ length: 161 }, (_, i) => ({ p: chemin.getPointAt(i / 160), a: Math.atan2(chemin.getTangentAt(i / 160).y, chemin.getTangentAt(i / 160).x) }));

export class Monstre {
  readonly root = new THREE.Group();
  readonly bouche = new THREE.Vector3(); readonly sens = new THREE.Vector3(); readonly flanc = new THREE.Vector3();
  /** Où l'on boulonne le lance-grappin. */
  readonly bride = new THREE.Group();
  /** Où elle est dans mon regard : à droite, en haut, devant. */
  readonly place = new THREE.Vector3();
  private tout = new THREE.Group(); private futs = new THREE.Group(); private volant: THREE.Mesh; private aiguille: THREE.Mesh; private bande: THREE.InstancedMesh; private rouges: THREE.Mesh[];
  private lueurs = [0, 1].map(() => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  private yaw = 0; private site = 0; private vy = 0; private vs = 0; private recul = 0; private vr = 0; private tour = 0; private vite = 0; private file = 0; private vue = -1; private pend = 0; private dit = 0; private pot = 0;
  constructor() {
    const f = monstre(), mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, grit); o.frustumCulled = false; return o; }, rouge = (g: THREE.BufferGeometry, i: number) => { const o = new THREE.Mesh(g, this.lueurs[i]); o.layers.set(OVERLAY); return o; };
    this.bande = new THREE.InstancedMesh(f.cartouche, grit, BANDE); this.bande.frustumCulled = false;
    this.rouges = [rouge(f.braise, 0), rouge(f.pots, 1)];
    this.futs.add(mesh(f.tubes), this.rouges[0]);
    this.volant = mesh(f.volant); this.volant.position.set(...VOLANT);
    const cadran = new THREE.Group(); cadran.position.set(...CADRAN); cadran.rotation.set(PENCHE, Math.PI / 2, 0); cadran.add((this.aiguille = mesh(f.aiguille)));
    this.bride.position.set(...BRIDE);
    this.tout.add(mesh(f.corps), this.futs, this.rouges[1], this.volant, cadran, this.bande, this.bride);
    for (const e of [1, -1]) {
      // L'avant-bras part vers moi, en bas, le coude écarté ; le pouce est du côté du bloc.
      const bras = mesh(e > 0 ? f.gauche : f.droite), dedans = v.set(-e, 0, 0), loin = new THREE.Vector3(e * 0.42, -0.5, -0.76); loin.normalize();
      dedans.addScaledVector(loin, -dedans.dot(loin)).normalize();
      bras.quaternion.setFromRotationMatrix(m.makeBasis(w.crossVectors(loin, dedans), loin, dedans));
      bras.position.set(e * POING[0], POING[1], POING[2]).addScaledVector(loin, PAUME * GROS);
      this.tout.add(bras);
    }
    this.tout.scale.setScalar(TAILLE); this.root.add(this.tout);
  }
  coup() { this.vr -= 2.6; this.file += 1; }
  /** Le cap et le site de ce point, vus de l'arme au repos. */
  private vers(p: THREE.Vector3) { this.root.worldToLocal(v.copy(p)); return [Math.atan2(v.x, v.z), Math.atan2(v.y, Math.hypot(v.x, v.z))]; }
  update(dt: number, camera: THREE.Camera, but: THREE.Vector3, tire: boolean, chaud: number, bloque: boolean) {
    this.root.quaternion.copy(camera.quaternion).multiply(DEMI);
    this.root.position.set(this.place.x, this.place.y, -this.place.z).applyQuaternion(camera.quaternion).add(camera.position);
    this.root.updateMatrixWorld(true);
    let [yaw, site] = this.vers(but);
    // Elle suit le regard sans jamais barrer la mêlée : peu vers le haut, et de moins en moins sur les côtés.
    yaw = 0.42 * Math.tanh(yaw / 0.5); site = site > 0 ? 0.1 * Math.tanh(site / 0.4) : 0.3 * Math.tanh(site / 0.45);
    this.pend += ((bloque ? 0.11 : 0) - this.pend) * (1 - Math.exp(-dt * (bloque ? 7 : 4)));
    const raide = 150, frein = 17, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.vy += ((yaw - this.yaw) * raide - this.vy * frein) * h; this.yaw += this.vy * h;
      this.vs += ((site - this.pend - this.site) * raide - this.vs * frein) * h; this.site += this.vs * h;
      this.vr += (-this.recul * 800 - this.vr * 30) * h; this.recul = THREE.MathUtils.clamp(this.recul + this.vr * h, -0.1, 0.03);
    }
    this.vite += ((tire ? CADENCE : 0) - this.vite) * (1 - Math.exp(-dt * (tire ? 16 : 1.6)));
    this.tour += this.vite * dt;
    // Elle me secoue les bras tant qu'elle tire ; bloquée, elle frémit comme une marmite.
    const fremit = tire ? 0.005 + 0.007 * chaud : bloque ? 0.0035 * chaud : 0, x = () => (Math.random() - 0.5) * 2 * fremit;
    this.tout.position.set(x(), x() - this.pend * 0.2, this.recul);
    this.tout.rotation.set(-this.site - this.recul * 0.22, this.yaw, -this.vy * 0.03 - this.yaw * 0.12 + x() * 0.8);
    this.futs.rotation.z = this.tour; this.volant.rotation.z = this.tour * 1.7;
    this.dit += (chaud - this.dit) * (1 - Math.exp(-dt * 14));
    this.aiguille.rotation.x = -(Math.min(1.03, this.dit) - 0.5) * 1.5 * Math.PI + (tire ? x() * 6 : 0);
    // Les tubes rougissent d'abord, les pots ensuite : quand tout est rouge, c'est la fin.
    this.lueurs.forEach((l, i) => {
      const k = Math.max(0, i ? (chaud - 0.42) / 0.58 : (chaud - 0.14) / 0.86);
      l.color.setRGB(0.32 + 1.75 * k * k, 0.008 + 0.36 * k ** 3.2, 0.002 + 0.008 * k ** 6); l.opacity = Math.min(1, k * 1.9); this.rouges[i].visible = k > 0.002;
    });
    if (this.vue !== this.file) {
      this.vue = this.vue < 0 || this.file - this.vue < 0.01 ? this.file : this.vue + (this.file - this.vue) * Math.min(1, dt * 30);
      for (let i = 0; i < BANDE; i++) { const s = PAS[Math.round(THREE.MathUtils.clamp((i + (this.vue % 1)) / BANDE, 0, 1) * 160)]; this.bande.setMatrixAt(i, m.compose(s.p, q.setFromAxisAngle(Z, s.a), un)); }
      this.bande.instanceMatrix.needsUpdate = true;
    }
    this.root.updateMatrixWorld(true);
    this.tout.localToWorld(this.bouche.set(0, CERCLE, BOUT + 0.02));
    this.sens.set(0, 0, 1).transformDirection(this.tout.matrixWorld);
    this.tout.localToWorld(this.flanc.set(-0.2, 0.06, 0.3));
  }
  /** Juste au-dessus des tubes, vers moi : d'où rayonne leur chaleur. */
  milieu(out: THREE.Vector3) { return this.tout.localToWorld(out.set(0, 0.55, 0.7)); }
  tube(out: THREE.Vector3) { return this.tout.localToWorld(out.set((Math.random() - 0.5) * 0.22, 0.2, 0.85 + Math.random() * 0.95)); }
  /** Le bout d'un pot, chacun son tour ; `sens` reçoit la direction du souffle. */
  crache(out: THREE.Vector3, sens: THREE.Vector3) {
    const p = POTS[(this.pot = (this.pot + 1 + Math.floor(Math.random() * 2)) % POTS.length)];
    sens.set(p[4][0] - p[3][0], p[4][1] - p[3][1], p[4][2] - p[3][2]).normalize().transformDirection(this.tout.matrixWorld);
    return this.tout.localToWorld(out.set(...p[4]));
  }
  ejecte(out: THREE.Vector3) { return out.set(-1, 0.35, -0.3).transformDirection(this.tout.matrixWorld); }
}
