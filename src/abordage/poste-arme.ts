import * as THREE from 'three';
import { grit, OVERLAY } from '../materials';
import { BOUCHE, type Formes } from './poste-formes';

// La sulfateuse d'en face, sur son pivot, tenue par leur capitaine. La mienne est dans poste-monstre.ts.

const CADENCE = (11 / 6) * Math.PI * 2, BANDE = 15;
const [v, w] = [new THREE.Vector3(), new THREE.Vector3()], m = new THREE.Matrix4(), q = new THREE.Quaternion(), un = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1);
/** De la caisse à la boîte : la bande pend, puis remonte. */
const chemin = new THREE.CatmullRomCurve3([[0.47, -0.2, -0.05], [0.5, -0.05, -0.05], [0.47, 0.055, -0.04], [0.38, 0.075, -0.035], [0.29, 0.05, -0.03], [0.2, 0.035, -0.03]].map((p) => new THREE.Vector3(...p)));
const PAS = Array.from({ length: 121 }, (_, i) => ({ p: chemin.getPointAt(i / 120), a: Math.atan2(chemin.getTangentAt(i / 120).y, chemin.getTangentAt(i / 120).x) }));

export class Arme {
  readonly root = new THREE.Group();
  /** Le bout du tube qui tire, et le sens du tir, dans le monde. */
  readonly bouche = new THREE.Vector3();
  readonly sens = new THREE.Vector3();
  /** Là où sortent les douilles et la vapeur. */
  readonly flanc = new THREE.Vector3();
  yaw = 0; site = 0;
  private vy = 0; private vs = 0; private recul = 0; private vr = 0; private tour = 0; private vite = 0; private file = 0; private vue = -1; private pend = 0;
  private tourelle = new THREE.Group(); private berce = new THREE.Group(); private glisse = new THREE.Group(); private futs = new THREE.Group();
  private lueur = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  private bande: THREE.InstancedMesh;
  private braise: THREE.Mesh;
  /** En face, le capitaine se tient tout contre le pivot : l'arme est avancée d'autant, et ses poignées tombent dans ses mains. */
  private avant = 0.14;
  constructor(f: Formes) {
    const mesh = (g: THREE.BufferGeometry) => { const o = new THREE.Mesh(g, grit); o.castShadow = o.receiveShadow = true; return o; };
    this.bande = new THREE.InstancedMesh(f.cartouche, grit, BANDE);
    this.bande.frustumCulled = false; this.bande.position.z = this.avant;
    this.braise = new THREE.Mesh(f.braise, this.lueur);
    this.braise.layers.set(OVERLAY);
    this.futs.add(mesh(f.tubes), this.braise);
    this.glisse.add(mesh(f.corps), this.futs);
    this.berce.add(this.glisse, this.bande);
    this.tourelle.add(mesh(f.fourche), this.berce);
    // La fourche est boulonnée au plancher du balcon : pas de pied.
    this.tourelle.add(mesh(f.bouclier)); this.root.add(this.tourelle);
  }
  /** Une balle part. */
  coup() { this.vr -= 2.1; this.file += 1; }
  /** Pointe d'un coup, sans élan. */
  pose(yaw: number, site: number) { this.yaw = yaw; this.site = site; this.vy = this.vs = 0; }
  /** `yaw`, `site` : où l'on veut viser. Elle suit avec son poids. */
  update(dt: number, yaw: number, site: number, tire: boolean, chaud: number, bloque: boolean) {
    // Bloquée, elle pique du nez.
    this.pend += ((bloque ? 0.15 : 0) - this.pend) * (1 - Math.exp(-dt * (bloque ? 7 : 4)));
    const raide = 210, frein = 21, n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
      this.vy += (d * raide - this.vy * frein) * h; this.yaw += this.vy * h;
      this.vs += ((site - this.pend - this.site) * raide - this.vs * frein) * h; this.site += this.vs * h;
      this.vr += (-this.recul * 900 - this.vr * 34) * h; this.recul = THREE.MathUtils.clamp(this.recul + this.vr * h, -0.075, 0.02);
    }
    this.vite += ((tire ? CADENCE : 0) - this.vite) * (1 - Math.exp(-dt * (tire ? 16 : 1.6)));
    this.tour += this.vite * dt;
    this.tourelle.rotation.y = this.yaw;
    this.berce.rotation.x = -this.site;
    this.glisse.position.z = this.avant + this.recul;
    this.futs.rotation.z = this.tour;
    // Du gris au rouge sombre, puis orange.
    const k = Math.max(0, (chaud - 0.16) / 0.84);
    this.lueur.color.setRGB(0.32 + 1.75 * k * k, 0.008 + 0.36 * k ** 3.2, 0.002 + 0.008 * k ** 6); this.lueur.opacity = Math.min(1, k * 1.9);
    this.braise.visible = k > 0.002;
    // La bande avance d'une cartouche par balle.
    if (this.vue !== this.file) {
      this.vue = this.vue < 0 || this.file - this.vue < 0.01 ? this.file : this.vue + (this.file - this.vue) * Math.min(1, dt * 30);
      for (let i = 0; i < BANDE; i++) {
        const u = THREE.MathUtils.clamp((i + (this.vue % 1)) / BANDE, 0, 1), s = PAS[Math.round(u * 120)];
        this.bande.setMatrixAt(i, m.compose(s.p, q.setFromAxisAngle(Z, s.a), un));
      }
      this.bande.instanceMatrix.needsUpdate = true;
    }
    this.root.updateMatrixWorld(true);
    this.glisse.localToWorld(this.bouche.set(0, 0.088, BOUCHE + 0.02));
    this.sens.set(0, 0, 1).transformDirection(this.glisse.matrixWorld);
    this.glisse.localToWorld(this.flanc.set(-0.17, 0.08, -0.08));
  }
  /** Un point au hasard sur les tubes, pour la fumée. */
  tube(out: THREE.Vector3) { return this.glisse.localToWorld(out.set((Math.random() - 0.5) * 0.2, 0.1, 0.45 + Math.random() * 0.6)); }
  /** Le site et le cap pour viser ce point. */
  vers(p: THREE.Vector3): [number, number] { v.copy(p).sub(this.root.getWorldPosition(w)); return [Math.atan2(v.x, v.z), Math.atan2(v.y, Math.hypot(v.x, v.z))]; }
}
