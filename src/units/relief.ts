import * as THREE from 'three';

/** Le vide. */
export const VOID = -1e6;
/** Ce qui tourne ou pivote : on ne monte pas dessus, on le contourne. */
export const MOVING = 255;

/**
 * Le dessus d'une caisse, relevé triangle par triangle : à chaque point de la grille, la vraie hauteur
 * de la tôle, et le morceau qui la porte. Le relief de `Skin`, lui, arrondit au plus haut de chaque case :
 * parfait pour souder, trop grossier pour y poser des pieds.
 */
export class Relief {
  readonly nx: number;
  readonly nz: number;
  private high: Float32Array;
  private who: Uint8Array;
  /** Où était chaque morceau au moment du relevé, pour repérer ensuite ceux qui bougent. */
  private pinned: { mesh: THREE.Mesh; matrix: THREE.Matrix4 }[] = [];

  constructor(readonly grain: number, half: { x: number; z: number }) {
    // Trois points par case, dont un en plein milieu ; un nombre pair de cases.
    this.nx = Math.ceil(half.x / grain / 3) * 6;
    this.nz = Math.ceil(half.z / grain / 3) * 6;
    this.high = new Float32Array(this.nx * this.nz);
    this.who = new Uint8Array(this.nx * this.nz);
  }

  /**
   * Relève `body`. `skip` : ce qu'on ignore. `moving` : ce qu'on contourne. `still` : ce qui peut être en train d'arriver, et qu'on relève en place.
   * `bearers` : les morceaux qui coulissent ; tout ce qu'ils portent est relevé dans leur propre repère.
   */
  read(body: THREE.Object3D, skip: Set<THREE.Object3D>, still: Set<THREE.Object3D>, moving: Set<THREE.Object3D>, bearers: { object: THREE.Object3D; shift: number }[]) {
    this.high.fill(VOID);
    this.who.fill(0);
    this.pinned.length = 0;
    this.walk(body, skip, still, moving, bearers, (mesh, m, by) => {
      if (by !== MOVING) this.pinned.push({ mesh, matrix: m.clone() });
      this.lay(mesh.geometry, m, by);
    });
  }

  /** Ajoute à `moving` les morceaux qui ont bougé depuis le relevé. Vrai s'il y en a. */
  stirred(body: THREE.Object3D, skip: Set<THREE.Object3D>, still: Set<THREE.Object3D>, moving: Set<THREE.Object3D>, bearers: { object: THREE.Object3D; shift: number }[]) {
    let i = 0;
    const found: THREE.Object3D[] = [];
    this.walk(body, skip, still, moving, bearers, (mesh, m, by) => {
      if (by === MOVING) return;
      while (i < this.pinned.length && this.pinned[i].mesh !== mesh) i++;
      const was = this.pinned[i]?.matrix.elements;
      if (!was) return;
      let off = 0;
      for (let k = 0; k < 16; k++) off = Math.max(off, Math.abs(was[k] - m.elements[k]));
      if (off > 0.04) found.push(mesh);
    });
    for (const o of found) moving.add(o);
    return found.length > 0;
  }

  private walk(body: THREE.Object3D, skip: Set<THREE.Object3D>, still: Set<THREE.Object3D>, moving: Set<THREE.Object3D>, bearers: { object: THREE.Object3D; shift: number }[], each: (mesh: THREE.Mesh, m: THREE.Matrix4, by: number) => void) {
    const visit = (o: THREE.Object3D, m: THREE.Matrix4, by: number) => {
      if (skip.has(o)) return;
      if (moving.has(o)) by = MOVING;
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.geometry.hasAttribute('aSurf')) each(o, m, by);
      for (const child of o.children) {
        const k = bearers.findIndex((b, i) => i > 0 && b.object === child);
        if (k > 0) visit(child, new THREE.Matrix4().makeTranslation(0, 0, bearers[k].shift), k);
        else if (still.has(child)) visit(child, m, by);
        else {
          child.updateMatrix();
          visit(child, new THREE.Matrix4().multiplyMatrices(m, child.matrix), by);
        }
      }
    };
    visit(body, new THREE.Matrix4(), 0);
  }

  /** Des centaines de milliers de triangles à chaque relevé : tout est à plat, et chaque ligne de points s'arrête aux bords du triangle. */
  private lay(geo: THREE.BufferGeometry, m: THREE.Matrix4, by: number) {
    const { nx, nz, grain, high, who } = this;
    const at = geo.getAttribute('position').array;
    const index = geo.index?.array;
    const count = index ? index.length : at.length / 3;
    const e = m.elements;
    // En cases : le milieu de la case 0 est à 0.
    const k = 1 / grain;
    const [m0, m4, m8, m12] = [e[0] * k, e[4] * k, e[8] * k, e[12] * k + nx / 2 - 0.5];
    const [m1, m5, m9, m13] = [e[1], e[5], e[9], e[13]];
    const [m2, m6, m10, m14] = [e[2] * k, e[6] * k, e[10] * k, e[14] * k + nz / 2 - 0.5];
    const thin = -1e-7 * k * k;
    for (let i = 0; i < count; i += 3) {
      const p = (index ? index[i] : i) * 3, q = (index ? index[i + 1] : i + 1) * 3, r = (index ? index[i + 2] : i + 2) * 3;
      let x = at[p], y = at[p + 1], z = at[p + 2];
      const ax = m0 * x + m4 * y + m8 * z + m12, az = m2 * x + m6 * y + m10 * z + m14, ay = m1 * x + m5 * y + m9 * z + m13;
      x = at[q]; y = at[q + 1]; z = at[q + 2];
      const ux = m0 * x + m4 * y + m8 * z + m12 - ax, uz = m2 * x + m6 * y + m10 * z + m14 - az, uy = m1 * x + m5 * y + m9 * z + m13 - ay;
      x = at[r]; y = at[r + 1]; z = at[r + 2];
      const vx = m0 * x + m4 * y + m8 * z + m12 - ax, vz = m2 * x + m6 * y + m10 * z + m14 - az, vy = m1 * x + m5 * y + m9 * z + m13 - ay;
      const area = ux * vz - vx * uz;
      // Vu de dessus, un mur n'a pas d'épaisseur, et le dessous d'une tôle ne se voit pas.
      if (area > thin) continue;
      const j0 = Math.max(0, Math.ceil(az + Math.min(0, uz, vz))), j1 = Math.min(nz - 1, Math.floor(az + Math.max(0, uz, vz)));
      if (j0 > j1) continue;
      const i0 = Math.max(0, Math.ceil(ax + Math.min(0, ux, vx))), i1 = Math.min(nx - 1, Math.floor(ax + Math.max(0, ux, vx)));
      if (i0 > i1) continue;
      // s et t avancent d'un pas constant le long d'une ligne.
      const ds = vz / area, dt = -uz / area, dh = uy * ds + vy * dt;
      for (let j = j0; j <= j1; j++) {
        const dz = j - az;
        const s0 = (-ax * vz - vx * dz) / area, t0 = (ux * dz + ax * uz) / area;
        // Où la ligne entre dans le triangle, et où elle en sort.
        let from = i0, to = i1;
        if (ds > 0) from = Math.max(from, Math.ceil((-1e-4 - s0) / ds)); else if (ds < 0) to = Math.min(to, Math.floor((-1e-4 - s0) / ds)); else if (s0 < -1e-4) continue;
        if (dt > 0) from = Math.max(from, Math.ceil((-1e-4 - t0) / dt)); else if (dt < 0) to = Math.min(to, Math.floor((-1e-4 - t0) / dt)); else if (t0 < -1e-4) continue;
        const dw = ds + dt, w0 = s0 + t0;
        if (dw > 0) to = Math.min(to, Math.floor((1.0002 - w0) / dw)); else if (dw < 0) from = Math.max(from, Math.ceil((1.0002 - w0) / dw)); else if (w0 > 1.0002) continue;
        let h = ay + uy * s0 + vy * t0 + dh * from;
        for (let n = j * nx + from, end = j * nx + to; n <= end; n++, h += dh) if (h > high[n]) {
          high[n] = h;
          who[n] = by;
        }
      }
    }
  }

  /** Dessine le relevé à la main, sans rien lire. */
  protected fill(height: (x: number, z: number) => number) {
    const { nx, nz, grain, high } = this;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) high[j * nx + i] = height((i + 0.5 - nx / 2) * grain, (j + 0.5 - nz / 2) * grain);
  }

  private index(x: number, z: number) {
    const [i, j] = [Math.floor(x / this.grain + this.nx / 2), Math.floor(z / this.grain + this.nz / 2)];
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  /** Hauteur au point de grille le plus proche, VOID dans le vide. */
  point(x: number, z: number) {
    const n = this.index(x, z);
    return n < 0 ? VOID : this.high[n];
  }
  bearer(x: number, z: number) {
    const n = this.index(x, z);
    return n < 0 ? 0 : this.who[n];
  }
  /** Hauteur en pente douce entre les points voisins ; une marche de plus de `step` reste une marche. */
  floor(x: number, z: number, step: number): number | null {
    const near = this.point(x, z);
    if (near === VOID) return null;
    const { grain } = this;
    const [u, v] = [x / grain - 0.5, z / grain - 0.5];
    const [fu, fv] = [u - Math.floor(u), v - Math.floor(v)];
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const h = this.point((Math.floor(u) + (k & 1) + 0.5) * grain, (Math.floor(v) + (k >> 1) + 0.5) * grain);
      sum += (Math.abs(h - near) < step ? h : near) * (k & 1 ? fu : 1 - fu) * (k >> 1 ? fv : 1 - fv);
    }
    return sum;
  }
}
