import * as THREE from 'three';
import type { Particles } from '../particles';
import { grit } from '../materials';
import { DISC, niveau } from './plan';
import type { Grappin } from './regle';
import { BERCE, FEU, GUEULE, HAUT, type Formes } from './poste-formes';
import type { Cables } from './poste-treuil';

// Mon lance-grappin, boulonné à côté de la sulfateuse. Le crochet dépasse de la gueule, le fanal brille : il est prêt.
// Gueule vide, câble qui file : il est parti. Ensuite il retombe sur le plancher et revient en raclant, tiré par le tambour : c'est la recharge.

const lisse = THREE.MathUtils.smoothstep, mele = THREE.MathUtils.lerp, BAS = new THREE.Vector3(0, -1, 0), HAUTE = new THREE.Vector3(0, 1, 0);
const [b, d, e, P, T, sol] = Array.from({ length: 6 }, () => new THREE.Vector3()), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const [cx, cy, cz] = Array.from({ length: 3 }, () => new THREE.Vector3()), m = new THREE.Matrix4();
const ETEINT = new THREE.Color('#2a2620'), CHAUDE = new THREE.Color(5.2, 3.1, 1.1);
const any = (n: number) => (Math.random() - 0.5) * n;
/** Part du retour où il racle le plancher ; après, il grimpe jusqu'à la gueule. */
const TRAINE = 0.74, TAILLE = 1.08;

export class Lance {
  readonly root = new THREE.Group();
  readonly crochet: THREE.Mesh;
  readonly oeil = new THREE.Vector3(); readonly tete = new THREE.Vector3(); readonly tambour = new THREE.Vector3(); readonly fanal = new THREE.Vector3();
  feu = 1;
  private fut = new THREE.Group(); private rouleau = new THREE.Group(); private tours: THREE.Mesh; private ampoule = new THREE.MeshBasicMaterial();
  private etat = 'pret'; private depart = new THREE.Vector3(); private pris = new THREE.Vector3(); private chute = new THREE.Vector3(); private bord = new THREE.Vector3(); private dessous = new THREE.Vector3();
  private vu = new THREE.Vector3(); private vif = 0; private pose = new THREE.Quaternion(); private recul = 0; private vr = 0; private yaw = 0; private site = 0; private ici = new THREE.Vector3(); private grain = 0; private pose0 = false; private haut = 0;
  constructor(f: Formes, private fumee: Particles, private cables: Cables) {
    const mesh = (g: THREE.BufferGeometry) => new THREE.Mesh(g, grit);
    this.crochet = mesh(f.crochet);
    this.rouleau.position.set(...BERCE); this.rouleau.add(mesh(f.tambour), (this.tours = mesh(f.tours))); this.rouleau.scale.setScalar(0.74);
    const globe = new THREE.Mesh(f.globe, this.ampoule); globe.position.set(...FEU); globe.scale.setScalar(0.62);
    this.fut.add(mesh(f.affut), this.rouleau, globe);
    this.root.add(this.fut);
  }
  /** `dessous` : sous lui, hors de l'image, par où le crochet remonte. `bord` : où il quitte le plancher. */
  place(dessous: THREE.Vector3, bord: THREE.Vector3) { this.dessous.copy(dessous); this.bord.copy(bord); }
  neuf() { this.etat = 'pret'; this.feu = 1; }
  clac() { this.vr = -2.2; this.feu = 2.4; this.gerbe(this.oeil, 16, 2.2, 0.035); }
  part() {
    this.vr = -7; this.gerbe(this.oeil, 18, 4, 0.04);
    b.set(0, 0, 1).transformDirection(this.fut.matrixWorld);
    for (let i = 0; i < 16; i++) { const v = 1 + Math.random() * 5; this.fumee.emit(this.oeil, [b.x * v + any(1.4), b.y * v + 0.5 + any(1), b.z * v + any(1.4)], { color: '#e2dacb', size: 0.06, grow: 0.55, opacity: 0.32, life: 0.25 + Math.random() * 0.35 }); }
  }
  mord() { this.vr = 3; }
  arrache() { this.vr = 5; this.gerbe(this.tambour, 24, 3, 0.045); }
  private gerbe(at: THREE.Vector3, n: number, v: number, size: number) {
    for (let i = 0; i < n; i++) this.fumee.emit(at, [any(v), (Math.random() - 0.2) * v, any(v)], { color: '#ffb866', power: 8, size: size * (0.6 + Math.random()), heat: 1, gravity: 9, life: 0.16 + Math.random() * 0.4 });
  }
  /** Rend vrai quand le crochet vient de taper le plancher. */
  update(dt: number, temps: number, g: Grappin, proie: boolean, buste: THREE.Vector3): boolean {
    const { root, fut, oeil, crochet } = this, k = root.getWorldScale(b).x, u = g.dure ? Math.min(1, g.t / g.dure) : 0;
    let tape = false;
    this.vif = buste.distanceToSquared(this.vu) > 1e-9 ? 0.15 : this.vif - dt; this.vu.copy(buste);
    if (g.etat !== this.etat) {
      if (g.etat === 'vole') this.depart.copy(oeil);
      if (g.etat === 'arrache') this.pris.copy(oeil);
      if (g.etat === 'remonte') { this.chute.copy(oeil); this.pose0 = false; this.haut = oeil.y; }
      this.etat = g.etat;
    }
    // Il suit la proie des yeux ; quand il tient, le câble tire le nez.
    const vise = g.etat === 'pret' ? proie : g.etat !== 'remonte';
    // Boulonné à la sulfateuse, il ne pivote que d'un rien sur sa bride.
    root.updateWorldMatrix(true, true); root.getWorldPosition(this.ici);
    if (vise) root.parent!.worldToLocal(b.copy(buste)).sub(root.position); else b.set(0, 0, 1);
    const lent = 1 - Math.exp(-dt * 7); this.yaw += (THREE.MathUtils.clamp(Math.atan2(b.x, b.z), -0.2, 0.3) - this.yaw) * lent; this.site += (THREE.MathUtils.clamp(Math.atan2(b.y, Math.hypot(b.x, b.z)), -0.12, 0.1) - this.site) * lent;
    const h = Math.min(dt, 0.04); this.vr += (-this.recul * 420 - this.vr * 19) * h; this.recul = THREE.MathUtils.clamp(this.recul + this.vr * h, -0.22, 0.12);
    const peine = g.etat === 'tient' ? 1 : g.etat === 'arrache' ? 1 - u : 0;
    root.rotation.y = this.yaw + peine * 0.012 * Math.sin(temps * 91);
    fut.rotation.set(-this.site - peine * 0.05 + peine * 0.012 * Math.sin(temps * 77), 0, 0); fut.position.set(0, 0, 0).z = this.recul + peine * 0.03;
    const bat = proie ? 0.5 + 0.5 * Math.sin(temps * 13) : 0, veut = g.etat === 'pret' ? (proie ? 0.45 + 0.95 * bat : 0.95) : 0;
    this.feu += (veut - this.feu) * (1 - Math.exp(-dt * (this.feu > 1.4 ? 5 : 22))); this.ampoule.color.copy(ETEINT).lerp(CHAUDE, this.feu);
    root.updateWorldMatrix(false, true);
    fut.localToWorld(this.tambour.set(...BERCE)); fut.localToWorld(this.fanal.set(...FEU)); fut.localToWorld(P.set(-0.03, 0.05, GUEULE));

    // --- Où est le crochet
    fut.localToWorld(e.set(0, 0, 0.17)); fut.getWorldQuaternion(this.pose).multiply(q2.setFromUnitVectors(BAS, d.set(0, 0, 1))).multiply(q2.setFromAxisAngle(HAUTE, Math.PI));
    let taille = k * TAILLE;
    const loin = () => k * TAILLE * (1 + 1.2 * lisse(oeil.distanceTo(this.ici), 1.5, 8));
    if (g.etat === 'pret') { oeil.copy(e); crochet.quaternion.copy(this.pose); }
    else if (g.etat === 'vole' || g.etat === 'tient') {
      const vers = b.copy(buste).sub(this.depart).normalize();
      d.copy(buste).addScaledVector(vers, -HAUT * 1.6);
      if (g.etat === 'vole') { oeil.copy(this.depart).lerp(d, u ** 0.9); oeil.y += Math.sin(u * Math.PI) * 0.6; }
      else oeil.copy(d).addScaledVector(HAUTE, Math.sin(temps * 57) * 0.02);
      q.setFromUnitVectors(BAS, vers); if (g.etat === 'vole') q.multiply(q2.setFromAxisAngle(HAUTE, u * 6));
      crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 30)); taille = loin();
    } else if (g.etat === 'arrache') {
      // Il emporte le costaud, puis le lâche en l'air et retombe sur le plancher.
      if (this.vif > 0 && u < 0.55) { oeil.lerp(buste, 1 - Math.exp(-dt * 40)); this.chute.copy(oeil); }
      else {
        const w = lisse(u, 0.5, 1); this.pied(this.pris, sol);
        oeil.copy(this.chute).lerp(sol, w); oeil.y += Math.sin(w * Math.PI) * 0.5 + (1 - w) * 0.0 + 0.5 * w;
      }
      q.setFromUnitVectors(BAS, b.copy(oeil).sub(this.tambour).normalize()); crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 14)); taille = loin();
    } else {
      this.pied(this.chute, sol);
      const r = u / TRAINE;
      if (r < 1) {
        // Par terre : il saute sur les rivets, tourne sur lui-même, crache des étincelles.
        const saute = Math.abs(Math.sin(g.t * 11) * Math.sin(g.t * 4.7 + 1)) * 0.13;
        oeil.set(mele(sol.x, this.bord.x, r), 0, mele(sol.z, this.bord.z, r) + 0.16 * Math.sin(g.t * 3.1) * (1 - r));
        const bas = niveau(oeil.x, oeil.z), par = Math.max(bas, -0.1) + 0.42;
        const tombe = this.chute.y - 5.5 * g.t * g.t;
        if (tombe > par && !this.pose0) this.haut = tombe;
        else { if (!this.pose0) { this.pose0 = tape = true; this.gerbe(oeil.setY(par), 16, 5, 0.09); } this.haut += (par + saute - this.haut) * (1 - Math.exp(-dt * 24)); }
        oeil.y = this.haut;
        taille = 1.3 * loin();
        b.copy(oeil).sub(this.bord).setY(0).normalize().setY(-0.16 - saute * 1.5).normalize();
        // Couché sur deux griffes, la troisième en l'air : sa forme se lit d'en haut.
        cy.copy(b).negate(); cx.crossVectors(cy, HAUTE).normalize().negate(); cz.crossVectors(cx, cy);
        q.setFromRotationMatrix(m.makeBasis(cx, cy, cz)).multiply(q2.setFromAxisAngle(HAUTE, 0.32 * Math.sin(g.t * 5.3)));
        crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 13));
        this.tete.set(0, -HAUT * 0.9 * taille, 0).applyQuaternion(crochet.quaternion).add(oeil); this.tete.y = par - 0.34;
        if (this.pose0) for (this.grain += dt * 70; this.grain > 1; this.grain--) {
          d.copy(this.tete).add(b.set(any(0.4), 0.02, any(0.4)));
          if (Math.random() < 0.55) this.fumee.emit(d, [any(3) + 1.6, 0.8 + Math.random() * 2.8, any(3)], { color: '#ffb05a', power: 10, size: 0.2, heat: 1, gravity: 11, life: 0.15 + Math.random() * 0.3 });
          else this.fumee.emit(d, [any(0.5) + 0.4, 0.25, any(0.5)], { color: '#b39a76', size: 0.2, grow: 0.8, opacity: 0.42, life: 0.7 + Math.random() * 0.5, floor: par - 0.2 });
        }
      } else {
        // Il passe le bord, grimpe sous le balcon, et rentre dans la gueule.
        const w = (u - TRAINE) / (1 - TRAINE), m = 0.4;
        d.copy(this.bord).setY(Math.max(niveau(this.bord.x, this.bord.z), 0) + 0.2);
        if (w < m) oeil.copy(d).lerp(this.dessous, lisse(w, 0, m)); else oeil.copy(this.dessous).lerp(e, lisse(w, m, 1));
        const fin = lisse(w, 0.62, 0.95);
        q.setFromAxisAngle(HAUTE, w * 5).slerp(this.pose, fin); crochet.quaternion.slerp(q, 1 - Math.exp(-dt * 14)); if (w > 0.95) crochet.quaternion.copy(this.pose);
        taille = mele(1.3 * loin(), k * TAILLE, lisse(w, 0, 0.5));
      }
    }
    crochet.position.copy(oeil); crochet.scale.setScalar(taille);
    this.tete.set(0, -HAUT * 0.86 * taille, 0).applyQuaternion(crochet.quaternion).add(oeil);

    // --- Le câble : du haut du tambour à la gueule, puis au crochet.
    const tendu = g.etat === 'tient', file = g.etat === 'vole', dehors = g.etat !== 'pret', gros = 0.0115 * k;
    fut.localToWorld(T.set(BERCE[0] + 0.05 * Math.sin(oeil.distanceTo(P) * 1.7), BERCE[1] + 0.082, BERCE[2] + 0.01));
    this.cables.tend(T, P, gros, 0, tendu ? 0.003 : 0, temps);
    if (dehors) this.cables.tend(P, oeil, gros, file ? 0.6 * u : g.etat === 'remonte' && u < TRAINE ? 0.28 : 0, file ? 0.16 * u : tendu ? 0.035 + 0.05 * u : g.etat === 'arrache' ? 0.1 * (1 - u) : 0.012, temps, tendu || g.etat === 'arrache' ? 1.8 : 1.25);
    const l = P.distanceTo(oeil);
    this.rouleau.rotation.x = -l / 0.09; const plein = 1 - 0.3 * lisse(l, 0.5, 14); this.tours.scale.set(1, plein, plein);
    if (tendu || (g.etat === 'arrache' && u < 0.6)) for (this.grain += dt * 46; this.grain > 1; this.grain--) {
      d.copy(Math.random() < 0.5 ? T : P); b.copy(oeil).sub(P).normalize();
      this.fumee.emit(d, [-b.x * 1.4 + any(1.6), 0.5 + Math.random() * 1.6, -b.z * 1.4 + any(1.6)], { color: '#ffb05a', power: 8, size: 0.035, heat: 1, gravity: 9, life: 0.2 + Math.random() * 0.3 });
      if (tendu) this.fumee.emit(this.tete, [any(5), 1 + Math.random() * 4, any(5)], { color: '#ffb05a', power: 9, size: 0.15, heat: 1, gravity: 14, life: 0.25 + Math.random() * 0.4 });
    }
    return tape;
  }
  /** Où il touche le plancher, sous `from` : jamais dehors. */
  private pied(from: THREE.Vector3, out: THREE.Vector3) {
    out.set(THREE.MathUtils.clamp(from.x, -3.2, 9.5), 0, from.z + 0.7);
    if (out.x < DISC) { const r = Math.hypot(out.x, out.z), most = DISC - 0.7; if (r > most) out.multiplyScalar(most / r); }
    else out.z = THREE.MathUtils.clamp(out.z, -3, 3);
    return out.setY(niveau(out.x, out.z));
  }
}
