import * as THREE from 'three';
import type { Machine } from '../machine';
import { OVERLAY } from '../materials';
import { heightAt } from '../terrain';
import { SHAPE_COLOR } from './kinds';
import { stompRadius } from './leap';

const ROUND = 48;
const HOT = new THREE.Color(SHAPE_COLOR).multiplyScalar(1.15);
const WHITE = new THREE.Color('#fff0d0').multiplyScalar(1.25);

/** Ce qui se lit au sol : où elle retombe, ce qu'elle écrasera, et par où elle passe. */
export class Mark {
  readonly group = new THREE.Group();
  private ring: THREE.BufferGeometry;
  private dots: THREE.InstancedMesh;
  private color = new THREE.Color();
  private o = new THREE.Object3D();
  private shown = 0;

  constructor() {
    // Des couronnes posées sur la dune : ombre au milieu, bord brûlant.
    const rows = 9;
    const geo = (this.ring = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * (ROUND + 1) * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rows * (ROUND + 1) * 4), 4));
    const index: number[] = [];
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < ROUND; j++) {
      const [a, b] = [i * (ROUND + 1) + j, (i + 1) * (ROUND + 1) + j];
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    geo.setIndex(index);
    // Net devant tout, et deviné à travers la dune ou la machine.
    for (const seen of [true, false]) {
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: seen ? 1 : 0.1, depthTest: seen, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      mesh.layers.set(OVERLAY);
      this.group.add(mesh);
    }
    this.dots = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color: WHITE, transparent: true, opacity: 0.85, depthWrite: false }), 14);
    this.dots.frustumCulled = false;
    this.dots.layers.set(OVERLAY);
    this.group.add(this.dots);
    this.group.visible = false;
  }

  hide() {
    this.shown = 0;
    this.group.visible = false;
  }

  update(dt: number, who: Machine) {
    const { leap } = who.flight;
    const { phase, foreseen, spot, path } = leap;
    const live = who.shapes.has('ciseaux') && foreseen > 0 && !who.buried;
    this.shown += ((live ? 1 : 0) - this.shown) * Math.min(1, dt * (live ? 14 : 9));
    this.group.visible = live && this.shown > 0.05;
    if (!this.group.visible) return;
    const { u, handling } = who.plan;
    const full = leap.ripe(who.breath);
    const beat = full ? 0.5 + 0.5 * Math.sin(who.time * 22) : 0;
    const r = stompRadius(who, foreseen);
    // Plus elle est près du sol, plus son ombre est noire.
    const near = phase === 'vol' ? 1 - Math.min(1, who.air / (18 * Math.sqrt(u))) : 0;
    const shade = this.shown * (phase === 'vol' ? 0.3 + 0.45 * near : 0.18);
    const edge = this.shown * (0.35 + 0.6 * foreseen);
    const thick = 0.05 + 0.05 * foreseen;
    this.color.copy(HOT).lerp(WHITE, Math.max(beat, near * 0.4));
    const { r: cr, g: cg, b: cb } = this.color;
    const core = Math.min(handling.girth, r * 0.8);
    // Rayon, teinte (0 ombre, 1 braise), opacité.
    const rows: [number, number, number][] = [
      [0, 0, shade], [core * 0.7, 0, shade * 0.85], [core, 0, 0], [core, 1, 0],
      [r * (0.97 - thick), 1, edge * 0.12], [r * (1 - thick), 1, edge], [r, 1, edge], [r * 1.015, 1, 0], [r * 1.02, 1, 0],
    ];
    const at = this.ring.getAttribute('position') as THREE.BufferAttribute;
    const ink = this.ring.getAttribute('color') as THREE.BufferAttribute;
    let i = 0;
    for (const [radius, hot, alpha] of rows) for (let j = 0; j <= ROUND; j++) {
      const a = (j / ROUND) * Math.PI * 2;
      const [x, z] = [spot.x + Math.sin(a) * radius, spot.z + Math.cos(a) * radius];
      at.setXYZ(i, x, heightAt(x, z) + 0.35, z);
      // Le bord est haché, comme un marquage de chantier.
      const dash = hot && j % 4 === 3 ? 0.25 : 1;
      ink.setXYZW(i++, hot ? cr : 0.02, hot ? cg : 0.012, hot ? cb : 0.008, alpha * dash);
    }
    at.needsUpdate = ink.needsUpdate = true;
    const arc = phase === 'charge' || phase === 'pousse';
    this.dots.visible = arc && leap.load > 0.12;
    if (this.dots.visible) path.forEach((p, k) => {
      this.o.position.copy(p).setY(p.y + 0.4 * u);
      this.o.rotation.set(0, who.time * 2 + k, 0);
      this.o.scale.setScalar(Math.sqrt(u) * (0.7 + 1.2 * leap.load) * (0.8 + 0.3 * Math.sin(who.time * 12 - k)));
      this.o.updateMatrix();
      this.dots.setMatrixAt(k, this.o.matrix);
    });
    this.dots.instanceMatrix.needsUpdate = true;
  }
}
