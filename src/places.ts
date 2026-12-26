/** Ce qui ne doit jamais être recouvert par un nom : les panneaux de l'écran. */
const SOLID = '#hull, #level, #hooked, #raid, #note, #hint, #ranks, #chart, #atlas, #pause, #feed li, #crew, #board, #gauges .slot, #dial, #alone, #fresh, #offers, #alarm, #fallen, #stamp, #mode, #helm, #voie, #ready, #tier, #mine';
const GAP = 6;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Spot extends Box {
  rank: number;
  serial: number;
  /** Écart affiché, qui glisse vers l'écart voulu. */
  shown: number;
}

/**
 * La place de chaque nom posé sur le monde. Un nom évite les panneaux et les noms plus importants que lui ;
 * il se décale un peu de haut en bas, et s'il n'y a pas la place, il se tait.
 */
class Places {
  private spots = new Map<string, Spot>();
  private walls: Box[] = [];
  private looked = -1e9;
  private serial = 0;
  private sizes = new WeakMap<HTMLElement, { said: string; w: number; h: number }>();

  /** Où sont les panneaux. Quelques mesures par seconde suffisent. */
  private look() {
    const now = performance.now();
    if (now - this.looked < 240) return;
    this.looked = now;
    this.walls = [];
    for (const e of document.querySelectorAll<HTMLElement>(SOLID)) {
      const r = e.getBoundingClientRect();
      if (r.width) this.walls.push({ x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height });
    }
  }

  /** La taille d'une étiquette. On ne la remesure que si son texte change vraiment, pas à chaque mètre. */
  private size(e: HTMLElement) {
    const said = e.className + e.textContent!.replace(/\d/g, '0');
    let s = this.sizes.get(e);
    if (s?.said !== said || !s.w) this.sizes.set(e, (s = { said, w: e.offsetWidth, h: e.offsetHeight }));
    return s;
  }

  /**
   * Demande une place centrée en (x, y). `rank` : 0 passe avant tout. `reach` : décalage permis en hauteur.
   * L'étiquette doit être visible (pas `hidden`) pour être mesurée. Rend `null` si elle doit se taire.
   */
  put(id: string, e: HTMLElement, x: number, y: number, rank: number, reach = 70): [number, number] | null {
    this.look();
    const { w, h } = this.size(e);
    x = Math.max(w / 2 + 8, Math.min(innerWidth - w / 2 - 8, x));
    y = Math.max(h / 2 + 8, Math.min(innerHeight - h / 2 - 8, y));
    const old = this.spots.get(id);
    const serial = old?.serial ?? this.serial++;
    const others = [...this.walls];
    for (const [k, s] of this.spots) if (k !== id && (s.rank < rank || (s.rank === rank && s.serial < serial))) others.push(s);
    const block = (at: number) => others.find((o) => Math.abs(o.x - x) < (o.w + w) / 2 + GAP && Math.abs(o.y - at) < (o.h + h) / 2 + GAP);
    let best: number | null = null;
    for (const way of [1, -1]) {
      let at = y;
      for (let i = 0; i < 6; i++) {
        const o = block(at);
        if (!o) break;
        at = o.y + way * ((o.h + h) / 2 + GAP + 1);
      }
      const off = at - y;
      if (Math.abs(off) > reach || at < h / 2 || at > innerHeight - h / 2 || block(at)) continue;
      if (best === null || Math.abs(off) < Math.abs(best)) best = off;
    }
    if (best === null) {
      this.free(id);
      return null;
    }
    const shown = old ? old.shown + (best - old.shown) * 0.22 : best;
    this.spots.set(id, { x, y: y + best, w, h, rank, serial, shown });
    return [x, y + shown];
  }

  /** Ce qui s'écrit sous une étiquette sans jamais mordre dessus. */
  below(id: string, x: number, y: number, w: number, h: number) {
    const o = this.spots.get(id);
    return o && Math.abs(o.x - x) < (o.w + w) / 2 && y - h / 2 < o.y + o.h / 2 + 2 && y + h / 2 > o.y - o.h / 2 ? o.y + (o.h + h) / 2 + 2 : y;
  }

  /** Une plaque de passage, elle, s'écarte des panneaux et des fiches ennemies. Rend la hauteur où elle ne cache rien. */
  dodge(x: number, y: number, w: number, h: number) {
    this.look();
    const hits = (o: Box, at: number) => Math.abs(o.x - x) < (o.w + w) / 2 + GAP && Math.abs(o.y - at) < (o.h + h) / 2 + GAP;
    for (let i = 0; i < 4; i++) {
      let o: Box | undefined = this.walls.find((b) => hits(b, y));
      if (!o) for (const s of this.spots.values()) if (s.rank === 0 && hits(s, y)) o = s;
      if (!o) break;
      // Toujours vers le milieu de la hauteur : au bord, il n'y a plus de place.
      y = o.y + (o.y < innerHeight / 2 ? 1 : -1) * ((o.h + h) / 2 + GAP + 1);
    }
    return y;
  }

  free(id: string) {
    this.spots.delete(id);
  }

  /** Pose ou cache l'étiquette d'un coup. `foot` : la hauteur à l'écran de ce qu'elle nomme ; un trait fin y descend. */
  set(id: string, e: HTMLElement, x: number, y: number, rank: number, reach?: number, foot?: number) {
    e.hidden = false;
    const at = this.put(id, e, x, y, rank, reach);
    e.hidden = !at;
    if (at) {
      e.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px) translate(-50%, -50%)`;
      const { w, h } = this.size(e);
      const drop = foot === undefined || Math.abs(x - at[0]) > w / 2 - 6 ? 0 : Math.min(110, foot - at[1] - h / 2);
      e.style.setProperty('--stem', `${Math.max(0, drop).toFixed(0)}px`);
      e.style.setProperty('--lean', `${(x - at[0]).toFixed(0)}px`);
    }
    return !!at;
  }
  hide(id: string, e: HTMLElement) {
    if (e.hidden) return;
    e.hidden = true;
    this.free(id);
  }
}
export const places = new Places();
