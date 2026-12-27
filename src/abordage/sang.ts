import * as THREE from 'three';
import { OVERLAY } from '../materials';
import { niveau, SAND } from './plan';

// Le sang : des gouttes qui volent et qui tachent là où elles tombent, une brume d'un instant à l'impact, une flaque qui s'étale
// lentement sous celui qui ne se relève pas. Sombre et mat en séchant : on le remarque, il n'envahit pas l'image.

const GOUTTES = 260, /** Les petites tournent entre elles, pour ne pas chasser les flaques. */ PETITES = 260, TACHES = PETITES + 90, BRUMES = 24, FORMES = 4;
const any = (n: number) => (Math.random() - 0.5) * n;
const [p, e] = [new THREE.Vector3(), new THREE.Vector3()], q = new THREE.Quaternion(), m = new THREE.Matrix4(), HAUT = new THREE.Vector3(0, 1, 0), NUL = new THREE.Matrix4().makeScale(0, 0, 0);

interface Goutte { p: THREE.Vector3; v: THREE.Vector3; r: number; vif: boolean }
interface Tache { x: number; y: number; z: number; tour: number; large: number; long: number; t: number; dure: number }

/** Quatre formes de tache côte à côte : deux éclaboussures, une giclée, une flaque. */
function planche() {
  const c = document.createElement('canvas'); c.width = 256 * FORMES; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  let graine = 7;
  const h = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
  const rond = (x: number, y: number, r: number, a: number, bosse: number) => {
    g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath();
    const f1 = h() * 6, f2 = h() * 6;
    for (let i = 0; i <= 48; i++) { const w = (i / 48) * Math.PI * 2, k = r * (1 + bosse * (0.6 * Math.sin(w * 3 + f1) + 0.4 * Math.sin(w * 7 + f2))); g.lineTo(x + Math.cos(w) * k, y + Math.sin(w) * k); }
    g.fill();
  };
  for (let n = 0; n < FORMES; n++) {
    g.save(); g.beginPath(); g.rect(n * 256, 0, 256, 256); g.clip(); g.translate(n * 256 + 128, 128);
    if (n === 3) { rond(0, 0, 92, 0.75, 0.13); rond(6, -4, 80, 0.9, 0.15); }
    else if (n === 2) for (let i = 0; i < 46; i++) { const k = i / 46, x = -108 + k * 208; rond(x, (h() - 0.5) * (16 + 70 * k), (1 - k) * 13 * (0.4 + h()) + 2, 0.9, 0.2); }
    else {
      rond(0, 0, 30 + n * 8, 0.92, 0.24);
      for (let i = 0; i < 40; i++) { const w = h() * 6.283, r = 30 + h() ** 0.8 * 84; rond(Math.cos(w) * r, Math.sin(w) * r, (1 - r / 130) * 15 * h() + 1.8, 0.9, 0.2); }
      // Quelques filets, du centre vers le bord.
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineCap = 'round';
      for (let i = 0; i < 9; i++) { const w = h() * 6.283, r = 46 + h() * 56; g.lineWidth = 2 + h() * 4; g.beginPath(); g.moveTo(Math.cos(w) * 18, Math.sin(w) * 18); g.lineTo(Math.cos(w) * r, Math.sin(w) * r); g.stroke(); }
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

export class Sang {
  private gouttes: Goutte[] = Array.from({ length: GOUTTES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, vif: false }));
  private taches: (Tache | null)[] = Array(TACHES).fill(null);
  private brumes = Array.from({ length: BRUMES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 1, dure: 1, r: 0 }));
  private rang = { goutte: 0, petite: 0, grande: 0, brume: 0 };
  private mGouttes: THREE.InstancedMesh; private mTaches: THREE.InstancedMesh; private mBrumes: THREE.InstancedMesh;
  private forme: THREE.InstancedBufferAttribute; private voile: THREE.InstancedBufferAttribute;

  constructor(scene: THREE.Scene, private camera: THREE.Camera) {
    const lot = (g: THREE.BufferGeometry, mat: THREE.Material, n: number) => { const o = new THREE.InstancedMesh(g, mat, n); o.frustumCulled = false; for (let i = 0; i < n; i++) o.setMatrixAt(i, NUL); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.layers.set(OVERLAY); scene.add(o); return o; };
    this.mGouttes = lot(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#780a06', roughness: 0.3 }), GOUTTES);

    const carre = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    carre.setAttribute('aForme', (this.forme = new THREE.InstancedBufferAttribute(new Float32Array(TACHES), 1)));
    const encre = new THREE.MeshStandardMaterial({ color: '#430302', alphaMap: planche(), transparent: true, opacity: 0.95, depthWrite: false, roughness: 0.46, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    encre.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aForme;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvAlphaMapUv.x = (vAlphaMapUv.x + aForme) / ${FORMES}.0;`);
    };
    this.mTaches = lot(carre, encre, TACHES);
    this.mTaches.receiveShadow = true; this.mTaches.renderOrder = -1;

    const face = new THREE.PlaneGeometry(1, 1);
    face.setAttribute('aVoile', (this.voile = new THREE.InstancedBufferAttribute(new Float32Array(BRUMES), 1)));
    const brume = new THREE.MeshBasicMaterial({ color: '#5a0c08', transparent: true, depthWrite: false });
    brume.defines = { USE_UV: '' };
    brume.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aVoile; varying float vVoile;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVoile = aVoile;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vVoile;')
        .replace('#include <opaque_fragment>', `
        vec2 c = vUv * 2.0 - 1.0; float bord = length(c) + 0.22 * sin(atan(c.y, c.x) * 5.0 + vVoile * 9.0);
        diffuseColor.a *= vVoile * smoothstep(1.0, 0.1, bord);
        #include <opaque_fragment>`);
    };
    this.mBrumes = lot(face, brume, BRUMES);
  }

  neuf() {
    this.taches.fill(null);
    for (const g of this.gouttes) g.vif = false;
    for (const b of this.brumes) b.t = b.dure;
    for (let i = 0; i < TACHES; i++) this.mTaches.setMatrixAt(i, NUL);
    this.mTaches.instanceMatrix.needsUpdate = true;
  }

  /** Une blessure en `at`, le sang part dans `vers`. `n` : combien de gouttes. */
  jaillit(at: THREE.Vector3, vers: THREE.Vector3, n: number, fort = 3) {
    for (let i = 0; i < n; i++) {
      const g = this.gouttes[(this.rang.goutte = (this.rang.goutte + 1) % GOUTTES)], k = fort * (0.35 + Math.random() * 0.9);
      g.p.copy(at).add(e.set(any(0.16), any(0.2), any(0.16)));
      g.v.set(vers.x * k + any(fort * 0.55), 0.5 + Math.random() * fort * 0.62, vers.z * k + any(fort * 0.55));
      g.r = 0.016 + Math.random() ** 3 * 0.036; g.vif = true;
    }
    const b = this.brumes[(this.rang.brume = (this.rang.brume + 1) % BRUMES)];
    b.p.copy(at).addScaledVector(vers, 0.12); b.v.copy(vers).multiplyScalar(fort * 0.32); b.t = 0; b.dure = 0.24 + n * 0.008; b.r = 0.16 + Math.min(0.3, n * 0.014);
  }
  /** Une tache au sol. `forme` : 0 et 1 éclaboussures, 2 giclée le long de `tour`, 3 flaque. */
  tache(x: number, z: number, forme: number, large: number, tour = Math.random() * 6.283, dure = 0.05, long = large) {
    const y = niveau(x, z);
    if (y < SAND + 1) return;
    // Au bord d'une marche, elle reste sur la sienne.
    const plat = (r: number) => [[r, 0], [-r, 0], [0, r], [0, -r]].every(([a, b]) => Math.abs(niveau(x + a, z + b) - y) < 0.02);
    while (large > 0.1 && !plat(Math.max(large, long) * 0.42)) large *= 0.7, long *= 0.7;
    if (large <= 0.1 && !plat(0.04)) return;
    const i = large < 0.4 ? (this.rang.petite = (this.rang.petite + 1) % PETITES) : PETITES + (this.rang.grande = (this.rang.grande + 1) % (TACHES - PETITES));
    this.taches[i] = { x, y: y + 0.028 + Math.random() * 0.012, z, tour, large, long, t: 0, dure };
    this.forme.setX(i, forme); this.forme.needsUpdate = true;
  }

  update(dt: number) {
    this.gouttes.forEach((g, i) => {
      if (!g.vif) return void this.mGouttes.setMatrixAt(i, NUL);
      g.v.y -= 9.8 * dt; g.p.addScaledVector(g.v, dt);
      const sol = niveau(g.p.x, g.p.z);
      if (g.p.y < sol + 0.02) {
        g.vif = false;
        if (sol > SAND + 1 && Math.random() < 0.55) { const s = g.r * (6 + Math.random() * 8); this.tache(g.p.x, g.p.z, Math.random() < 0.5 ? 0 : 1, s, Math.atan2(-g.v.z, g.v.x), 0.05, s * 1.5); }
        return void this.mGouttes.setMatrixAt(i, NUL);
      }
      const v = g.v.length();
      this.mGouttes.setMatrixAt(i, m.compose(g.p, q.setFromUnitVectors(HAUT, p.copy(g.v).divideScalar(v || 1)), e.set(g.r, g.r * (1 + v * 0.34), g.r)));
    });
    this.mGouttes.instanceMatrix.needsUpdate = true;
    let bouge = false;
    this.taches.forEach((t, i) => {
      if (!t || t.t >= t.dure) return;
      t.t = Math.min(t.dure, t.t + dt); bouge = true;
      const k = Math.sqrt(t.t / t.dure);
      this.mTaches.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(HAUT, t.tour), e.set(t.long * k, 1, t.large * k)));
    });
    if (bouge) this.mTaches.instanceMatrix.needsUpdate = true;
    this.brumes.forEach((b, i) => {
      if (b.t >= b.dure) return void this.mBrumes.setMatrixAt(i, NUL);
      b.t += dt; b.p.addScaledVector(b.v, dt); b.v.multiplyScalar(Math.exp(-dt * 5));
      const k = Math.min(1, b.t / b.dure);
      this.voile.setX(i, 0.85 * (1 - k));
      this.mBrumes.setMatrixAt(i, m.compose(b.p, this.camera.quaternion, e.setScalar(b.r * (0.7 + 2.1 * Math.sqrt(k)))));
    });
    this.voile.needsUpdate = this.mBrumes.instanceMatrix.needsUpdate = true;
  }
}
