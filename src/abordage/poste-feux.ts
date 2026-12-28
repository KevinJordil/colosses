import * as THREE from 'three';
import { grit, OVERLAY } from '../materials';
import type { Particles } from '../particles';
import { soft } from '../haze';
import { niveau, SAND, WALL } from './plan';
import type { Formes } from './poste-formes';

// Ce qui vole et ce qui éclate : traçantes, douilles, impacts, traces au sol, et le tonneau. Tout est instancié et tourne en rond.

export type Touche = 'homme' | 'gros' | 'tonneau' | 'sol' | 'rien';
interface Trait { a: THREE.Vector3; d: THREE.Vector3; long: number; fait: number; vite: number; quoi: Touche; vif: boolean }
interface Bout { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; t: number; k: number }
const TRAITS = 28, DOUILLES = 40, ECLATS = 44, TRACES = 90;
/** Ce que dure le feu après le tonneau. */
const FEU = 4.6;
const any = (n: number) => (Math.random() - 0.5) * n;
const [p, d, e] = Array.from({ length: 3 }, () => new THREE.Vector3()), m = new THREE.Matrix4(), q = new THREE.Quaternion(), HAUTE = new THREE.Vector3(0, 1, 0), BRAISE = new THREE.Vector3(), NUL = new THREE.Matrix4().makeScale(0, 0, 0);

/** Un trou dans la tôle, ou une brûlure : dessinés une fois. */
function tache(paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; g.translate(64, 64); paint(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 0.75, metalness: 0.2 });
}
const plan = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export class Feux {
  private traits: Trait[] = Array.from({ length: TRAITS }, () => ({ a: new THREE.Vector3(), d: new THREE.Vector3(), long: 0, fait: 1, vite: 0, quoi: 'rien', vif: false }));
  private douilles: Bout[]; private eclats: Bout[];
  private rang = { trait: 0, douille: 0, eclat: 0, trace: 0, brasier: 0 };
  private mTraits: THREE.InstancedMesh; private mDouilles: THREE.InstancedMesh; private mEclats: THREE.InstancedMesh; private mTraces: THREE.InstancedMesh;
  private brasiers = [0, 1].map(() => ({ p: new THREE.Vector3(), t: 0, reste: 0, pop: false }));
  /** L'éclair des coups de feu et du tonneau. */
  readonly eclair = new THREE.PointLight('#ffa050', 0, 26, 2);
  constructor(scene: THREE.Scene, f: Formes, private fumee: Particles, private oeil: THREE.Vector3) {
    const bout = (): Bout => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), t: 0, k: 1 });
    this.douilles = Array.from({ length: DOUILLES }, bout); this.eclats = Array.from({ length: ECLATS }, bout);
    const lot = (g: THREE.BufferGeometry, mat: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, mat, n); o.frustumCulled = false; for (let i = 0; i < n; i++) o.setMatrixAt(i, NUL); scene.add(o); return o; };
    // Une aiguille de lumière : la tête en Y = 0, la queue derrière.
    const aiguille = new THREE.CylinderGeometry(1, 0.15, 1, 5, 1, true).translate(0, -0.5, 0);
    this.mTraits = lot(aiguille, new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.3, 1.25), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), TRAITS);
    this.mDouilles = lot(f.douille, grit, DOUILLES);
    this.mEclats = lot(f.eclat, grit, ECLATS); this.mEclats.castShadow = true;
    this.mTraces = lot(plan(), tache((g) => {
      const halo = g.createRadialGradient(0, 0, 8, 0, 0, 60); halo.addColorStop(0, 'rgba(18,14,11,.75)'); halo.addColorStop(1, 'rgba(18,14,11,0)'); g.fillStyle = halo; g.fillRect(-64, -64, 128, 128);
      g.strokeStyle = 'rgba(196,186,170,.85)'; g.lineWidth = 5; g.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, r = 17 + (i * 7) % 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.stroke();
      g.fillStyle = '#060504'; g.fill();
    }), TRACES);
    this.mTraits.layers.set(OVERLAY); this.mTraces.layers.set(OVERLAY);
    this.eclair.position.set(0, 60, 0);
    scene.add(this.eclair);
  }
  neuf() { for (const t of this.traits) t.vif = false; for (const b of this.brasiers) b.t = 0; for (let i = 0; i < TRACES; i++) this.mTraces.setMatrixAt(i, NUL); this.mTraces.instanceMatrix.needsUpdate = true; }
  lueur(at: THREE.Vector3, force: number) { if (force >= this.eclair.intensity) { this.eclair.position.copy(at); this.eclair.intensity = force; } }

  /** Une balle, de la bouche au point touché. */
  tire(a: THREE.Vector3, b: THREE.Vector3, quoi: Touche, vite = 230) {
    const t = this.traits[this.rang.trait = (this.rang.trait + 1) % TRAITS];
    if (t.vif) this.frappe(t);
    t.a.copy(a); t.d.copy(b).sub(a); t.long = t.d.length(); t.d.divideScalar(t.long || 1); t.fait = 0; t.vite = vite; t.quoi = quoi; t.vif = true;
  }
  /** Une douille vide, jetée de côté. */
  jette(at: THREE.Vector3, cote: THREE.Vector3, k: number) {
    const b = this.douilles[this.rang.douille = (this.rang.douille + 1) % DOUILLES];
    b.p.copy(at); b.v.copy(cote).multiplyScalar(1.5 + Math.random() * 0.8); b.v.y += 1.3 + Math.random() * 0.7;
    b.r.set(any(6), any(6), any(6)); b.w.set(any(40), any(20), any(40)); b.t = 1.1; b.k = k;
  }
  private frappe(t: Trait) {
    t.vif = false;
    const { fumee } = this;
    p.copy(t.a).addScaledVector(t.d, t.long);
    const { d: way } = t;
    if (t.quoi === 'homme') {
      // De la poussière d'habit et des bouts de toile ; le sang vient de sang.ts.
      for (let i = soft.on ? 2 : 0; i < 5; i++) fumee.emit(p, [way.x * 1.4 + any(soft.on ? 3 : 1.8), 0.3 + Math.random() * 1.1, way.z * 1.4 + any(soft.on ? 3 : 1.8)], { color: i % 2 ? '#4a3d31' : '#6e5c48', size: 0.13, grow: 0.55, opacity: soft.on ? 0.3 : 0.6, life: 0.3 + Math.random() * 0.35 });
      for (let i = 0; i < 4; i++) fumee.emit(p, [way.x * 2 + any(4), 1 + Math.random() * 2.2, any(4)], { color: '#2e251d', size: 0.045, opacity: 1, gravity: 9, life: 0.4 });
    } else if (t.quoi === 'gros' || t.quoi === 'tonneau') {
      const n = t.quoi === 'gros' ? 13 : 9;
      fumee.emit(p, [0, 0, 0], { color: '#ffd9a0', power: 5, size: 0.42, heat: 1, life: 0.07 });
      for (let i = 0; i < n; i++) fumee.emit(p, [-way.x * (1 + Math.random() * 6) + any(6), 0.5 + Math.random() * 6, any(9)], { color: '#ffb35c', power: 9, size: 0.09 + Math.random() * 0.08, heat: 1, gravity: 16, life: 0.2 + Math.random() * 0.45 });
      // Le ricochet : la balle repart, on la voit.
      if (t.quoi === 'gros') { e.set(-way.x * 0.5 + any(0.9), 0.35 + Math.random() * 0.8, any(2.2)).normalize().multiplyScalar(7 + Math.random() * 6).add(p); this.tire(p, e, 'rien', 95); }
    } else if (t.quoi === 'sol') {
      if (p.y < SAND + 0.4) {
        for (let i = 0; i < 6; i++) fumee.emit(p, [any(1.2), 1.5 + i * 0.7 + Math.random(), any(1.2)], { color: '#b08a5c', size: 0.16, grow: 0.8, opacity: 0.6, gravity: 5, life: 0.5 + Math.random() * 0.5 });
        return;
      }
      const mur = p.x > WALL - 0.3 && p.y > niveau(WALL, 0) + 0.12, sol = mur ? -50 : niveau(p.x, p.z);
      for (let i = 0; i < 6; i++) fumee.emit(p, [(mur ? -3 : way.x * 2) + any(3.4), mur ? any(4) : 1.2 + Math.random() * 3.6, any(4.4)], { color: '#ffb866', power: 8, size: 0.075, heat: 1, gravity: 16, life: 0.14 + Math.random() * 0.3, floor: sol });
      for (let i = 0; i < 3; i++) fumee.emit(p, [(mur ? -1.4 : way.x * 0.6) + any(1), mur ? any(0.8) : 0.7 + Math.random() * 1.6, any(1.2)], { color: '#a08b70', size: 0.1, grow: 0.7, opacity: 0.5, life: 0.4 + Math.random() * 0.45 });
      const s = 0.15 + Math.random() * 0.1;
      if (mur) { p.x -= 0.03; q.setFromAxisAngle(d.set(0, 0, 1), Math.PI / 2); } else { p.y = sol + 0.045; q.setFromAxisAngle(HAUTE, Math.random() * 6.28); }
      // Une balle qui rase le plancher l'entaille en long.
      this.mTraces.setMatrixAt(this.rang.trace = (this.rang.trace + 1) % TRACES, m.compose(p, q, e.set(s * (mur ? 1 : 1.3), 1, s)));
      this.mTraces.instanceMatrix.needsUpdate = true;
    }
  }
  /** Le tonneau saute : l'éclair, la boule, l'onde au ras du sol, les ferrailles en feu, puis la colonne noire et les braises. */
  boum(at: THREE.Vector3) {
    const { fumee } = this, sol = at.y;
    p.copy(at).setY(sol + 0.9);
    fumee.blast(p, 3.1, false);
    fumee.emit(p, [0, 1, 0], { color: '#ffd9a8', power: 5, size: 5.2, grow: 1.5, heat: 1, life: 0.09 });
    // La boule : elle s'ouvre d'un coup, puis roule vers le haut.
    for (let i = 0; i < 16; i++) {
      const w = Math.random() * 6.283, v = 1.6 + Math.random() * 3.6, haut = i / 16;
      fumee.emit(d.copy(p).add(e.set(any(1.1), any(0.6), any(1.1))), [Math.cos(w) * v * (1.1 - haut), 1.4 + haut * 6.4, Math.sin(w) * v * (1.1 - haut)], { color: '#ff6a1c', size: 0.5 + 0.35 * haut, grow: 1.5 + 1.1 * haut, heat: 1, ball: true, life: 0.8 + haut * 0.9 + Math.random() * 0.4 });
    }
    // Des langues de feu couchées sur le plancher.
    for (let i = 0; i < 16; i++) { const w = ((i + Math.random()) / 16) * 6.283, v = 5 + Math.random() * 4.5; fumee.emit(d.set(at.x, sol + 0.3, at.z), [Math.cos(w) * v, 0.6 + Math.random() * 1.4, Math.sin(w) * v], { color: '#ff7a2a', power: 2.8, size: 0.34, grow: 0.7, heat: 1, life: 0.28 + Math.random() * 0.25 }); }
    // L'onde : la poussière du plancher, chassée au ras du sol.
    for (let i = 0; i < 46; i++) {
      const a = ((i + Math.random()) / 46) * 6.283, v = 9 + Math.random() * 5;
      fumee.emit(d.set(at.x + Math.cos(a) * 0.7, sol + 0.12, at.z + Math.sin(a) * 0.7), [Math.cos(a) * v, 0.3, Math.sin(a) * v], { color: '#b0946c', size: 0.26, grow: 1.7, opacity: 0.5, life: 0.7 + Math.random() * 0.6, floor: sol, along: [Math.cos(a) * 1.4, Math.sin(a) * 1.4] });
    }
    fumee.spark(p, 70, '#ffb35c', 13);
    this.braises(p, 26, 1.4);
    for (let i = 0; i < 22; i++) {
      const b = this.eclats[this.rang.eclat = (this.rang.eclat + 1) % ECLATS], a = Math.random() * 6.283, v = 2.5 + Math.random() * 7.5;
      b.p.copy(p); b.v.set(Math.cos(a) * v, 5 + Math.random() * 9.5, Math.sin(a) * v); b.r.set(any(6), any(6), any(6)); b.w.set(any(26), any(18), any(26)); b.t = 2.6 + Math.random() * 0.8; b.k = 0.35 + Math.random() * 1.05;
    }
    const b = this.brasiers[this.rang.brasier]; this.rang.brasier ^= 1;
    b.p.copy(at); b.t = FEU; b.reste = 0; b.pop = true;
    this.lueur(p.setY(sol + 1.8), 1100);
  }
  /** Des braises légères, qui montent en tournoyant et s'éteignent. */
  private braises(at: THREE.Vector3, n: number, large: number) {
    for (let i = 0; i < n; i++) this.fumee.emit(e.copy(at).add(BRAISE.set(any(large), any(0.5), any(large))), [any(3.2), 2 + Math.random() * 4, any(3.2)], { color: '#ff9a45', power: 6, size: 0.045 + Math.random() * 0.04, heat: 1, gravity: 0.9, life: 1 + Math.random() * 1.6 });
  }

  update(dt: number) {
    const { fumee, eclair } = this;
    eclair.intensity *= Math.exp(-dt * (eclair.intensity > 60 ? 6.5 : 30)); if (eclair.intensity < 0.05) eclair.intensity = 0;
    this.traits.forEach((t, i) => {
      if (!t.vif) return void this.mTraits.setMatrixAt(i, NUL);
      // La première image la montre déjà hors du tube.
      t.fait += t.vite * Math.max(dt, 1e-4);
      const tete = Math.min(t.long, t.fait), l = Math.min(tete, t.vite > 100 ? 2.6 : 1.5);
      p.copy(t.a).addScaledVector(t.d, tete);
      const r = Math.max(0.009, p.distanceTo(this.oeil) * 0.00105) * (t.quoi === 'rien' ? 0.8 * (1 - tete / t.long) + 0.2 : 1);
      this.mTraits.setMatrixAt(i, m.compose(p, q.setFromUnitVectors(HAUTE, t.d), e.set(r, l, r)));
      if (t.fait >= t.long) this.frappe(t);
    });
    this.mTraits.instanceMatrix.needsUpdate = true;
    const vole = (l: Bout[], mesh: THREE.InstancedMesh, sol: boolean) => {
      l.forEach((b, i) => {
        if (b.t <= 0) return;
        if ((b.t -= dt) <= 0) return void mesh.setMatrixAt(i, NUL);
        b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt);
        b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
        if (sol) {
          const y = niveau(b.p.x, b.p.z) + 0.05;
          if (b.p.y < y && b.v.y < 0 && b.p.y > y - 1) { b.p.y = y; b.v.set(b.v.x * 0.5, -b.v.y * 0.3, b.v.z * 0.5); b.w.multiplyScalar(0.45); }
          // Les gros morceaux tombent en feu, avec leur traînée.
          if (b.t > 1.3 && b.k > 0.75) {
            if (Math.random() < dt * 55) fumee.emit(b.p, [b.v.x * 0.12, 0.5, b.v.z * 0.12], { color: '#241c17', size: 0.12, grow: 0.62, opacity: 0.5, life: 0.8 + Math.random() * 0.5 });
            if (Math.random() < dt * 42) fumee.emit(b.p, [b.v.x * 0.3 + any(1), b.v.y * 0.3 + 0.6, b.v.z * 0.3 + any(1)], { color: '#ff7a2a', power: 2.4, size: 0.07 + Math.random() * 0.14, grow: 0.12, heat: 1, life: 0.2 + Math.random() * 0.12 });
          }
        }
        mesh.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.r), e.setScalar(b.k * Math.min(1, b.t * 3))));
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    vole(this.douilles, this.mDouilles, false); vole(this.eclats, this.mEclats, true);
    // Ce qui reste brûle, et la colonne noire monte, large et lente.
    for (const b of this.brasiers) if (b.t > 0) {
      b.t -= dt;
      const vif = Math.min(1, b.t / 1.6);
      if (b.pop && b.t < FEU - 0.2) {
        // Le reste de l'huile prend à son tour.
        b.pop = false;
        for (let i = 0; i < 6; i++) fumee.emit(d.copy(b.p).add(e.set(any(1.4), 1.1, any(1.4))), [any(2.4), 2.6 + Math.random() * 2.6, any(2.4)], { color: '#ff6a1c', size: 0.45, grow: 1.5, heat: 1, ball: true, life: 0.8 + Math.random() * 0.5 });
        this.lueur(e.copy(b.p).setY(b.p.y + 2), 420);
      }
      if (Math.random() < dt * 9 * vif) this.braises(d.copy(b.p).setY(b.p.y + 0.5), 1, 1);
      for (b.reste += dt * 40 * vif; b.reste > 1; b.reste--) {
        d.copy(b.p).add(e.set(any(1.5), 0.1, any(1.5)));
        if (Math.random() < 0.5) fumee.emit(d, [any(0.5), 1.5 + Math.random() * 1.6, any(0.5)], { color: '#ff7a2a', power: 2.4, size: 0.24 + 0.16 * vif, grow: 0.26, heat: 1, life: 0.35 + Math.random() * 0.3 });
        else fumee.emit(d.setY(b.p.y + 0.9), [any(0.6), 2.1 + Math.random() * 1.2, any(0.6)], { color: Math.random() < 0.7 ? '#191411' : '#332a23', size: 0.5, grow: 1.7, opacity: 0.95 * vif, life: 1.8 + Math.random() * 1.3 });
      }
      this.lueur(e.copy(b.p).setY(b.p.y + 1), (12 + any(7)) * vif);
    }
  }
}
