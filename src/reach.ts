/**
 * Ce qu'un bras de grue a autour de lui : la hauteur de la machine dans chaque direction, vue de son pied.
 * Il y lit où passer, à quelle hauteur, et où poser une prise au sol sans rien toucher. Rien ici ne dessine.
 */
const YAWS = 72;
const NONE = -1e6;
const TURN = Math.PI * 2;

/** Ce qui ne se lit pas dans le relief de la caisse : roues, chenilles, jambes, tambour, siège. */
export interface Post {
  x: number;
  z: number;
  /** Demi-largeurs. */
  hx: number;
  hz: number;
  top: number;
}

/** Les longueurs du bras : la flèche, l'avant-bras rentré, et ce qui en sort. */
export interface Boom {
  upper: number;
  fore: number;
  slide: number;
  /** Demi-épaisseur de ce qui passe au-dessus de la tôle. */
  thick: number;
}

export interface Bend {
  /** Angle de la flèche au-dessus de l'horizontale. */
  rise: number;
  /** De combien l'avant-bras est sorti. */
  out: number;
  /** Le coude, dans le plan du bras. */
  r: number;
  y: number;
}

/** Où amener une prise au sol, autour du pied, et à quelle hauteur tenir le bout du bras pendant ce temps. */
export interface Spot {
  yaw: number;
  r: number;
  y: number;
}

export interface Route {
  /** De combien on tourne, dans le bon sens. */
  sweep: number;
  /** À quelle hauteur le dessous de la prise passe au-dessus de la machine. */
  over: number;
}

/** La trémie : on y descend, ses bords ne comptent pas ; ce qui dépasse de `y`, si. */
export interface Hatch {
  x: number;
  y: number;
  z: number;
  r: number;
}

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Reach {
  private bins: number;
  private high: Float32Array;
  /** Le même relief, épaissi de la largeur du bras. */
  private wide: Float32Array;
  /** Jusqu'où va la machine dans chaque direction. */
  private rim = new Float32Array(YAWS);
  /** Ce que le bras replié mord encore dans chaque direction : là, c'est trop haut pour lui, il fait le tour. */
  private wall = new Float32Array(YAWS);
  /** Ce que mordait encore la dernière hauteur rendue par `floor`. */
  stuck = 0;
  x = 0;
  z = 0;
  /** Hauteur de l'épaule. */
  y = 0;

  constructor(private step: number, far: number, readonly boom: Boom) {
    this.bins = Math.ceil(far / step);
    this.high = new Float32Array(YAWS * this.bins).fill(NONE);
    this.wide = this.high.slice();
  }

  get far() {
    const { upper, fore, slide } = this.boom;
    return (upper + fore + slide) * 0.99;
  }

  /** Relève tout ce qu'il y a autour. `peak` : la hauteur de la tôle à un endroit. */
  read(x: number, z: number, peak: (x: number, z: number) => number | null, posts: Post[]) {
    const { step, bins, high, wide, rim, boom } = this;
    [this.x, this.z] = [x, z];
    rim.fill(0);
    for (let i = 0; i < YAWS; i++) for (let k = 0; k < bins; k++) {
      const r = (k + 0.5) * step;
      const n = Math.max(1, Math.ceil((r * TURN) / YAWS / (step * 0.8)));
      let top = NONE;
      for (let j = 0; j < n; j++) {
        const a = ((i + (j + 0.5) / n - 0.5) / YAWS) * TURN;
        const [px, pz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
        top = Math.max(top, peak(px, pz) ?? NONE);
        for (const p of posts) if (p.top > top && Math.abs(px - p.x) < p.hx && Math.abs(pz - p.z) < p.hz) top = p.top;
      }
      high[i * bins + k] = top;
      if (top > NONE) rim[i] = r + step * 0.5;
    }
    for (let k = 0; k < bins; k++) {
      const n = Math.min(YAWS >> 2, Math.ceil((Math.asin(Math.min(1, boom.thick / ((k + 0.5) * step))) / TURN) * YAWS));
      for (let i = 0; i < YAWS; i++) {
        let top = NONE;
        for (let j = -n; j <= n; j++) top = Math.max(top, high[((i + j + YAWS) % YAWS) * bins + k]);
        wide[i * bins + k] = top;
      }
    }
  }

  /** Met l'épaule à cette hauteur ; rend ce qui le gêne encore, tout autour, replié puis déployé. */
  stand(y: number) {
    this.y = y;
    let sum = 0;
    for (let i = 0; i < YAWS; i++) {
      const yaw = (i / YAWS) * TURN;
      this.floor(yaw, this.fold);
      this.wall[i] = this.stuck;
      sum += Math.min(this.boom.upper, this.stuck) * 2;
      if (i % 3) continue;
      this.floor(yaw, this.far * 0.8);
      sum += Math.min(this.boom.upper, this.stuck) * 3;
    }
    return sum / (3 * YAWS);
  }

  /** Longueur du bras replié, celle où il tourne. */
  get fold() {
    return this.boom.upper * 0.72;
  }

  /** De combien tourner pour aller là, du côté où rien ne barre le passage. */
  turn(from: number, to: number) {
    const short = wrap(to - from);
    if (Math.abs(short) < TURN / YAWS) return short;
    const long = short - Math.sign(short) * TURN;
    const cost = (sweep: number) => {
      const n = Math.ceil((Math.abs(sweep) / TURN) * YAWS);
      let sum = Math.abs(sweep) * this.boom.upper * 0.5;
      for (let j = 0; j < n; j++) sum += Math.min(this.boom.upper, this.wall[this.slot(from + (sweep * j) / n)]) * 3;
      return sum;
    };
    return cost(long) < cost(short) ? long : short;
  }

  private slot(yaw: number) {
    return ((Math.round((yaw / TURN) * YAWS) % YAWS) + YAWS) % YAWS;
  }

  /** Où est le coude quand le bout est là, coude en l'air. */
  bend(r: number, y: number): Bend {
    const { upper, fore, slide } = this.boom;
    const dy = y - this.y;
    const d = Math.min(this.far, Math.max(0.05 * upper, Math.hypot(r, dy)));
    // L'avant-bras ne sort que quand il le faut : replié, il est plus beau et plus fort.
    const out = Math.min(slide, Math.max(0, d - (upper + fore) * 0.93));
    const lower = fore + out;
    const lift = Math.acos(Math.min(1, Math.max(-1, (upper * upper + d * d - lower * lower) / (2 * upper * d))));
    const rise = Math.atan2(dy, r) + lift;
    return { rise, out, r: Math.cos(rise) * upper, y: this.y + Math.sin(rise) * upper };
  }

  /** De combien le bras mord dans la machine, son bout étant là. */
  private bite(i: number, r: number, y: number) {
    const { step, bins, wide, boom: { thick, upper } } = this;
    const e = this.bend(r, y);
    let worst = NONE;
    const last = Math.min(bins, Math.ceil((r + thick) / step));
    for (let k = Math.ceil((thick * 1.4) / step); k < last; k++) {
      const top = wide[i * bins + k];
      if (top === NONE) continue;
      const at = Math.min(r, (k + 0.5) * step);
      const line = at < e.r ? this.y + ((e.y - this.y) * at) / Math.max(e.r, 0.01 * upper) : r - e.r < 0.01 * upper ? Math.min(y, e.y) : e.y + ((y - e.y) * (at - Math.max(0, e.r))) / (r - Math.max(0, e.r));
      worst = Math.max(worst, top + thick - line);
    }
    return worst;
  }

  /** Le plus bas où le bout du bras peut être, dans cette direction et à cette distance, sans rien toucher. */
  floor(yaw: number, r: number, from = NONE) {
    const i = this.slot(yaw);
    const span = this.far;
    const roof = this.y + Math.sqrt(Math.max(0, span * span - r * r));
    const hop = this.boom.thick * 0.7;
    let y = Math.min(roof, Math.max(from, this.y - span * 0.35));
    let [best, least] = [y, Infinity];
    for (; ; y += hop) {
      const bad = this.bite(i, r, Math.min(y, roof));
      if (bad < least - 1e-3) [best, least] = [Math.min(y, roof), bad];
      if (bad <= 0 || y >= roof) {
        this.stuck = Math.max(0, least);
        return best;
      }
    }
  }

  /** La hauteur de la machine sous un disque ; `skip` : là où elle doit entrer, ça ne compte pas. */
  under(yaw: number, r: number, half: number, skip?: Hatch) {
    const { step, bins, high } = this;
    const c = this.slot(yaw);
    const n = r <= half ? YAWS >> 1 : Math.min(YAWS >> 1, Math.ceil((Math.asin(half / r) / TURN) * YAWS));
    const [low, top] = [Math.max(0, Math.floor((r - half) / step)), Math.min(bins - 1, Math.ceil((r + half) / step))];
    const [px, pz] = [Math.sin(yaw) * r, Math.cos(yaw) * r];
    let most = NONE;
    for (let j = -n; j <= n; j++) {
      const i = (c + j + YAWS) % YAWS;
      const a = (i / YAWS) * TURN;
      for (let k = low; k <= top; k++) {
        const h = high[i * bins + k];
        if (h <= most) continue;
        const [x, z] = [Math.sin(a) * (k + 0.5) * step, Math.cos(a) * (k + 0.5) * step];
        if ((x - px) ** 2 + (z - pz) ** 2 > half * half) continue;
        if (skip && h < skip.y && (x + this.x - skip.x) ** 2 + (z + this.z - skip.z) ** 2 < skip.r * skip.r) continue;
        most = h;
      }
    }
    return most;
  }

  /** À quelle distance du pied une prise de cette taille est dégagée de tout, posée au sol dans cette direction. */
  clear(yaw: number, half: number) {
    let best = half;
    for (let i = 0; i < YAWS; i++) {
      const gap = wrap((i / YAWS) * TURN - yaw);
      const side = this.rim[i] * Math.sin(gap);
      if (!this.rim[i] || Math.cos(gap) <= 0 || Math.abs(side) >= half) continue;
      best = Math.max(best, this.rim[i] * Math.cos(gap) + Math.sqrt(half * half - side * side));
    }
    return best;
  }

  /** Ce que coupe un câble tendu entre deux points, de 0 (rien) à 1. */
  private crossed(yaw: number, r: number, y: number, x: number, h: number, z: number) {
    const { step, bins, high } = this;
    const [ax, az] = [Math.sin(yaw) * r, Math.cos(yaw) * r];
    const n = 40;
    let hits = 0;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const [px, pz] = [ax + (x - ax) * t, az + (z - az) * t];
      const k = Math.floor(Math.hypot(px, pz) / step);
      if (k < bins && high[this.slot(Math.atan2(px, pz)) * bins + k] > y + (h - y) * t) hits++;
    }
    return hits / n;
  }

  /** Où amener au sol une prise qui est là (autour du pied), pour la lever ensuite tout droit. `now` : la place déjà choisie. */
  spot(x: number, h: number, z: number, half: number, now?: Spot): Spot {
    const { far, y } = this;
    const toward = Math.atan2(x, z);
    let [best, least]: [Spot, number] = [{ yaw: toward, r: Math.min(far, this.clear(toward, half)), y }, Infinity];
    for (let i = 0; i < YAWS; i++) {
      const yaw = (i / YAWS) * TURN;
      const turn = Math.abs(wrap(yaw - toward));
      if (turn > 2.4) continue;
      const r = this.clear(yaw, half);
      const tip = Math.min(r, far * 0.97);
      // Hors de portée du bras, ou derrière quelque chose de trop haut : ailleurs, si on peut.
      const top = this.floor(yaw, tip);
      const high = top - y;
      const jam = 8 * Math.min(this.boom.upper, this.stuck);
      // Un câble qui couperait un coin de la machine : mieux vaut se mettre plus loin sur le côté.
      let [tall, cut] = [top, this.crossed(yaw, tip, top, x, h, z)];
      // Ou lever le bras : le câble tombe plus droit, et passe au-dessus.
      const roof = y + Math.sqrt(Math.max(0, far * far - tip * tip)) * 0.97;
      for (let n = 1; cut && n <= 3; n++) {
        const up = Math.min(roof, top + n * 0.5 * this.boom.upper);
        const less = up > tall ? this.crossed(yaw, tip, up, x, h, z) : cut;
        if (less < cut - 0.02) [tall, cut] = [up, less];
      }
      const cost = turn + (cut ? 2 + 6 * cut : 0) + (jam + 2.5 * Math.max(0, r - far * 0.95) + 0.25 * Math.max(0, high)) / this.boom.upper - (now && Math.abs(wrap(yaw - now.yaw)) < TURN / YAWS ? 0.35 : 0);
      if (cost < least) [best, least] = [{ yaw, r, y: tall }, cost];
    }
    return best;
  }

  /** Par où passer au-dessus de la machine, d'un côté ou de l'autre. `tall` : du dessous de la prise au bout du bras. */
  route(from: { yaw: number; r: number }, to: { yaw: number; r: number }, half: number, fit: number, tall: number, skip: Hatch): Route {
    const short = wrap(to.yaw - from.yaw);
    let best: Route | null = null, least = Infinity;
    for (const sweep of [short, short - Math.sign(short || 1) * TURN]) {
      let [over, jam] = [NONE, 0];
      for (let n = 0; n <= 24; n++) {
        const t = n / 24;
        const yaw = from.yaw + sweep * t;
        const r = from.r + (to.r - from.r) * t;
        const k = 1 + (fit - 1) * t;
        over = Math.max(over, this.under(yaw, r, half * k, skip) + this.boom.thick * 0.6, this.floor(yaw, Math.min(r, this.far * 0.97)) - tall * k);
        jam += this.stuck;
      }
      // Un demi-tour de plus ne vaut le coup que s'il évite vraiment de grimper.
      const cost = over + jam * 5 + Math.abs(sweep) * this.boom.upper * 0.55;
      if (cost < least) [best, least] = [{ sweep, over }, cost];
    }
    return best!;
  }
}
