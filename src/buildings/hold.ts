import type { Bit } from './mason';

/** Qui tient qui : un morceau reste en l'air tant qu'une chaîne de morceaux le relie au sol. */
export class Hold {
  /** Pour chaque morceau, ceux sur lesquels il repose ; vide : il est posé par terre. */
  private under: number[][];
  private order: number[];
  private never: Set<number>;

  constructor(private bits: Bit[]) {
    const over = (a: Bit, b: Bit, k: 'x' | 'z') => Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k]) + 0.3;
    this.under = bits.map((b, i) => {
      if (b.lo.y < 0.6 || b.role === 'sol') return [];
      const list = b.host >= 0 ? [b.host] : [];
      const area = (c: Bit) => (c.hi.x - c.lo.x + 0.3) * (c.hi.z - c.lo.z + 0.3);
      bits.forEach((c, j) => {
        if (j === i || c.role === 'sol' || c.lo.y > b.lo.y - 0.2 || c.hi.y < b.lo.y - 0.4) return;
        const [x, z] = [over(b, c, 'x'), over(b, c, 'z')];
        if (x > 0 && z > 0 && x * z > Math.min(area(b), area(c)) * 0.12) list.push(j);
      });
      return list.length ? list : [-1];
    });
    this.order = bits.map((_, i) => i).sort((a, b) => bits[a].lo.y - bits[b].lo.y);
    this.never = new Set();
    this.never = new Set(this.loose(new Set()));
  }

  /** Ce qui n'a plus rien dessous une fois `gone` parti. */
  loose(gone: Set<number>): number[] {
    const held = new Set<number>();
    // Un hôte peut être plus haut que ce qu'il porte : deux passages suffisent.
    for (let n = 0; n < 2; n++) for (const i of this.order) {
      if (gone.has(i) || held.has(i)) continue;
      const { under } = this;
      if (!under[i].length || this.never.has(i) || under[i].some((j) => held.has(j))) held.add(i);
    }
    return this.order.filter((i) => !gone.has(i) && !held.has(i));
  }
  /** Les pieds : ce qui touche le sol. */
  get feet() {
    return this.bits.flatMap((b, i) => (b.lo.y < 0.6 && b.role !== 'sol' ? [i] : []));
  }
}
