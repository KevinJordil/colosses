import { DISC } from './plan';

// Les corps qui s'entassent : une grille des hauteurs. Celui qui tombe se pose sur ceux qui sont déjà là.

const CASE = 0.14, DEMI = DISC + 5.5, N = Math.ceil((DEMI * 2) / CASE);
/** Un tas ne monte pas plus haut que ça : au-delà, on roule à côté. */
const HAUT = 0.62;
export class Tas {
  private h = new Float32Array(N * N);
  private case(v: number) { return Math.floor((v + DEMI) / CASE); }
  vide() { this.h.fill(0); }
  /** Combien de corps dépassent du sol, ici. */
  a(x: number, z: number) {
    const i = this.case(x), j = this.case(z);
    return i < 0 || j < 0 || i >= N || j >= N ? 0 : this.h[j * N + i];
  }
  /** Un membre posé là, dont le dessus est à `haut` du sol. */
  pose(x: number, z: number, r: number, haut: number) {
    haut = Math.min(HAUT, haut);
    for (let j = this.case(z - r); j <= this.case(z + r); j++) for (let i = this.case(x - r); i <= this.case(x + r); i++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const k = j * N + i;
      if (this.h[k] < haut) this.h[k] = haut;
    }
  }
}
