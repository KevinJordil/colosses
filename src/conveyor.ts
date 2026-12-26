/** Historique du chargement, échantillonné en distance parcourue, même à vitesse variable. */
export class Conveyor {
  private resolution = 64;
  private bins = new Float32Array(this.resolution + 2);
  private head = 0;
  private phase = 0;
  private remaining = 0;

  get loaded() { return this.remaining > 0; }

  advance(fraction: number, input: number) {
    // Une case de marge pour la dernière interpolation au bord de sortie.
    this.remaining = input > 0 ? 1 + 1 / this.resolution : Math.max(0, this.remaining - fraction);
    if (fraction * this.resolution >= this.bins.length) {
      this.bins.fill(input);
      this.phase = 0;
      return;
    }
    this.phase += fraction * this.resolution;
    while (this.phase >= 1) {
      this.phase--;
      this.head = (this.head + 1) % this.bins.length;
      this.bins[this.head] = input;
    }
  }

  at(fraction: number) {
    const back = Math.max(0, fraction * this.resolution - this.phase);
    const i = Math.floor(back);
    const n = this.bins.length;
    const a = this.head + n - i;
    const recent = this.bins[a % n];
    return recent + (this.bins[(a - 1) % n] - recent) * (back - i);
  }
}
