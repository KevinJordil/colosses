import * as THREE from 'three';
import { OVERLAY } from '../materials';
import { heightAt } from '../terrain';
import type { Building, Danger } from './building';

const paint = (opacity: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff1602').multiplyScalar(1.5), transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });

/** Le sol marqué là où ça va tomber : même rouge et même remplissage que les obus, donc rien de nouveau à apprendre. */
export class Mark {
  readonly group = new THREE.Group();
  private frame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private index: number;

  constructor(b: Building, readonly d: Danger) {
    // Le contour : une bande d'un mètre qui épouse la dune. L'intérieur se remplit du mur vers le large.
    const at = (s: number, w: number): [number, number] => (d.disc ? [d.x + Math.sin(w * Math.PI) * s * d.long, d.z + Math.cos(w * Math.PI) * s * d.long] : [d.x + d.dx * s * d.long + d.dz * w * d.wide, d.z + d.dz * s * d.long - d.dx * w * d.wide]);
    const sheet = (ns: number, nw: number, keep: (s: number, w: number) => boolean, opacity: number, lift: number) => {
      const pos: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= ns; i++) for (let j = 0; j <= nw; j++) {
        const [x, z] = b.toWorld(...at(i / ns, (j / nw) * 2 - 1));
        pos.push(x - b.at.x, heightAt(x, z) + lift - b.at.y, z - b.at.z);
      }
      for (let i = 0; i < ns; i++) for (let j = 0; j < nw; j++) if (keep((i + 0.5) / ns, ((j + 0.5) / nw) * 2 - 1)) {
        const k = i * (nw + 1) + j;
        index.push(k, k + 1, k + nw + 1, k + 1, k + nw + 2, k + nw + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(index);
      const mesh = new THREE.Mesh(geo, paint(opacity));
      mesh.layers.set(OVERLAY);
      mesh.renderOrder = 2;
      mesh.position.copy(b.at);
      this.group.add(mesh);
      return mesh;
    };
    const [ns, nw] = d.disc ? [12, 40] : [Math.max(10, Math.round(d.long / 0.8)), Math.max(8, Math.round((d.wide * 2) / 0.8))];
    const [es, ew] = [1 / ns, 2 / nw];
    this.frame = sheet(ns, nw, (s, w) => s > 1 - es || (!d.disc && (s < es || Math.abs(w) > 1 - ew)), 0.85, 0.3);
    this.fill = sheet(ns, nw, () => true, 0.3, 0.24);
    this.index = nw * 6;
    this.rows = ns;
  }
  private rows: number;

  /** Renvoie faux quand c'est tombé. */
  update(t: number): boolean {
    const { from, hit } = this.d;
    const end = Math.max(...hit);
    const k = Math.min(1, (t - from) / (Math.min(...hit) - from));
    this.fill.geometry.setDrawRange(0, Math.max(1, Math.round(k * this.rows)) * this.index);
    this.frame.material.opacity = 0.55 + 0.4 * Math.sin((t - from) * (6 + 14 * k));
    return t < end;
  }

  free() {
    this.group.removeFromParent();
    for (const m of [this.frame, this.fill]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
