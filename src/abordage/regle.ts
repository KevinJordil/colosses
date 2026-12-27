// La règle de l'abordage, la même pour les deux camps, sans rien d'affiché. Deux idées, pas plus :
// les balles couchent les hommes, le grappin arrache le costaud. Le camp 0, c'est moi.

export type Camp = 0 | 1;
export const REGLE = {
  /** Ce que pousse un homme debout de plus, par seconde ; passé `long` secondes, tout s'accélère. */
  pousse: 0.056, long: 18,
  porte: 1.18, marche: 0.4,
  foule: 8, retour: 1.9, nombre: 0.1, melee: 0.5,
  /** Une machine abordée à genoux : ses hommes, sonnés, mettent ça de plus à revenir. */
  genou: 0.15,
  /** La sulfateuse : balles par seconde, balles par homme, secondes pour chauffer, puis pour refroidir. */
  balles: 11, vie: 3, chauffe: 3.4, froid: 2.1,
  /** Le costaud : un toutes les tant de secondes, chacun son tour. Les balles rebondissent sur lui. */
  costaud: 9, poids: 2.5, pietine: 1.7,
  tonneau: 9, dur: 5, boum: 0.3,
  /** Le grappin : il vole, il tient (le cercle se ferme, `pile` à la fin), il arrache, puis il remonte sur son treuil. */
  vole: 0.38, cercle: 1.15, pile: 0.32, arrache: 0.85, remonte: 3.2, rate: 2.4, bond: 0.2,
  /**
   * Personne à bord : seul à sa sulfateuse, on gagne si la porte tient `tient` secondes. Chaque homme au front la `tape` (par seconde) ;
   * dès que la place est vide, elle se `repare`. Une porte sans équipage se tire aussi dessus : ce que `perce` une balle, et ce que fait son tonneau.
   * Deux machines vides : duel de sulfateuses, porte contre porte (`duel` par balle).
   */
  tient: 40, tape: 0.0115, repare: 0.025, perce: 0.0035, souffle: 0.12, duel: 0.037,
};

export interface Homme { c: Camp; i: number; sorte: 0 | 1 | 2; etat: 'vient' | 'la' | 'bas'; pv: number; x: number; z: number; rang: number; t: number; /** Combien de fois il est revenu : un nouvel homme à chaque fois. */ fois: number }
export interface Gros { c: Camp; /** Son numéro : jamais deux fois le même. */ n: number; x: number; z: number; t: number; arrive: boolean; /** Accroché par le grappin d'en face. */ pris: boolean }
export interface Tonneau { c: Camp; la: boolean; t: number; pv: number; cote: number }
export type PhaseGrappin = 'pret' | 'vole' | 'tient' | 'arrache' | 'remonte';
export interface Grappin { c: Camp; etat: PhaseGrappin; /** Secondes dans cette phase, et sa durée. */ t: number; dure: number; reussi: boolean }
export type Cible = { quoi: 'homme'; h: Homme } | { quoi: 'gros'; g: Gros } | { quoi: 'tonneau'; b: Tonneau } | { quoi: 'porte'; c: Camp };
export interface Cote {
  c: Camp; dir: 1 | -1; /** Personne à bord. */ seul: boolean; hommes: Homme[]; gros: Gros | null; tonneau: Tonneau; grappin: Grappin;
  /** Le doigt sur la détente ; `tire` : elle tire vraiment. `chaud` de 0 à 1 ; `bloque` : surchauffe, il faut attendre zéro. */
  gachette: boolean; tire: boolean; chaud: number; bloque: boolean;
  /** Ce que touche la prochaine balle. */
  vise: (() => Cible | null) | null;
  robot: { homme?: Homme; pause?: number; geste?: number | null; attend?: number };
}
/** Tout ce qui arrive, dit au moment où ça arrive. `c` est toujours celui qui agit, sauf dans `tombe` et `costaud` (à qui il est). */
export type Evenement =
  | { quoi: 'balle'; c: Camp; cible: Cible | null }
  /** Touché mais debout. */
  | { quoi: 'touche'; c: Camp; h: Homme }
  | { quoi: 'tombe'; h: Homme; comment: 'balle' | 'coup' | 'souffle' | 'pietine' }
  /** Une balle rebondit sur le costaud. */
  | { quoi: 'tinte'; c: Camp; g: Gros }
  | { quoi: 'boum'; c: Camp; b: Tonneau; n: number }
  | { quoi: 'tonneau'; c: Camp }
  | { quoi: 'costaud'; c: Camp } | { quoi: 'pietine'; c: Camp; g: Gros; n: number }
  | { quoi: 'surchauffe' | 'froid'; c: Camp }
  /** Le grappin : rien à accrocher, parti, mordu, raté, arraché (`g` s'envole, `n` des siens fauchés), revenu sur son treuil. */
  | { quoi: 'vide' | 'lance' | 'mord' | 'rate' | 'revenu'; c: Camp } | { quoi: 'arrache'; c: Camp; g: Gros; n: number }
  | { quoi: 'fin'; gagne: Camp; /** Il était seul, et sa porte a tenu jusqu'au bout : aucune n'est enfoncée. */ tenu: boolean };
export interface Niveau { vise: number; pile: number; lent: number }
export const NIVEAUX: Record<'faible' | 'moyen' | 'fort', Niveau> = { faible: { vise: 0.3, pile: 0.3, lent: 2 }, moyen: { vise: 0.48, pile: 0.55, lent: 1.1 }, fort: { vise: 0.69, pile: 0.8, lent: 0.5 } };
/** Les robots de la partie, du plus doux au plus dur. Celui du milieu est celui de l'essai qu'on a gardé. */
export const ROBOTS: readonly Niveau[] = [NIVEAUX.faible, { vise: 0.42, pile: 0.42, lent: 1.6 }, { vise: 0.51, pile: 0.58, lent: 1 }];

export class Abordage {
  front = 0;
  t = 0;
  fini: Camp | null = null;
  readonly camps: [Cote, Cote];
  /** Le camp d'un joueur qui joue sur un autre ordinateur : sa page juge elle-même sa chaleur et son grappin. */
  loin: Camp | null = null;
  /** Celui dont la machine est à genoux. */
  genou: Camp | null = null;
  /** Une copie : elle suit ce qu'on lui dit et ne décide de rien (fil.ts). */
  protected copie = false;
  private numero = 0;
  private tour: Camp = 1;
  private prochain = 4;
  private tic = 0;
  protected balle = 0;
  protected pair = false;
  readonly gens: [number, number];
  protected niveaux: [Niveau | null, Niveau | null];
  protected dit: (e: Evenement) => void;
  private hasard: () => number;
  constructor(gens: [number, number], niveaux: [Niveau | null, Niveau | null], dit: (e: Evenement) => void = () => {}, hasard = Math.random) {
    this.gens = gens; this.niveaux = niveaux; this.dit = dit; this.hasard = hasard;
    this.camps = [this.cote(0), this.cote(1)];
  }
  private cote(c: Camp): Cote {
    const dir = c ? 1 : -1;
    return {
      c, dir, seul: !this.gens[c], gros: null, gachette: false, tire: false, chaud: 0, bloque: false, vise: null, robot: {},
      tonneau: { c, la: true, t: 0, pv: REGLE.dur, cote: c ? 1 : -1 },
      grappin: { c, etat: 'pret', t: 0, dure: 0, reussi: false },
      hommes: Array.from({ length: this.gens[c] ? REGLE.foule : 0 }, (_, i) => ({ c, i, sorte: (i % 3) as 0 | 1 | 2, etat: 'vient', pv: REGLE.vie, x: dir * (0.35 + 0.08 * i), z: ((i * 0.618 + 0.2) % 1) * 2 - 1, rang: 0.05 + 0.055 * (i % 3), t: 0, fois: 0 })),
    };
  }
  private retour(c: Camp) { const k = Math.max(-1, Math.min(1, Math.log2(this.gens[c] / this.gens[c ? 0 : 1]) / 1.8)); return REGLE.retour * (1 - REGLE.nombre * k) * (c === this.genou ? 1 + REGLE.genou : 1); }
  private tombe(h: Homme, comment: 'balle' | 'coup' | 'souffle' | 'pietine') {
    if (h.etat === 'bas') return false;
    h.etat = 'bas'; h.t = this.retour(h.c) * (0.8 + 0.4 * this.hasard());
    this.dit({ quoi: 'tombe', h, comment });
    return true;
  }
  /** Celui des deux qui est seul face à un équipage : il lui suffit de tenir. */
  get tenant(): Cote | null { const [a, b] = this.camps; return a.seul === b.seul ? null : a.seul ? a : b; }
  /** Secondes qu'il lui reste à tenir. */
  get tenir() { return this.tenant ? Math.max(0, REGLE.tient - this.t) : null; }
  protected frappe(c: Camp, cible: Cible | null) {
    this.dit({ quoi: 'balle', c, cible });
    // Celles d'un joueur au loin sont déjà parties : elles comptent quand sa page les annonce.
    if (cible && c !== this.loin) this.porte(c, cible);
  }
  /** Une balle qui porte. */
  porte(c: Camp, cible: Cible) {
    if (this.fini !== null) return;
    if (cible.quoi === 'gros') this.dit({ quoi: 'tinte', c, g: cible.g });
    else if (cible.quoi === 'porte') this.front += this.camps[cible.c].dir * (this.tenant ? REGLE.perce : REGLE.duel * (1 + Math.max(0, this.t - REGLE.long) / 12));
    else if (cible.quoi === 'tonneau') { if (cible.b.la && --cible.b.pv <= 0) this.saute(cible.b); }
    else if (cible.h.etat !== 'bas') { if (--cible.h.pv <= 0) this.tombe(cible.h, 'balle'); else this.dit({ quoi: 'touche', c, h: cible.h }); }
  }
  private saute(b: Tonneau) {
    const sur = this.camps[b.c], x = sur.dir * (b.c ? 0.62 : 0.55), z = b.cote * 0.95;
    b.la = false; b.t = REGLE.tonneau;
    let n = 0;
    for (const h of sur.hommes) if (h.etat !== 'bas' && Math.hypot(h.x - x, (h.z - z) * 0.4) < REGLE.boum && this.tombe(h, 'souffle')) n++;
    if (sur.seul) this.front += sur.dir * REGLE.souffle;
    this.dit({ quoi: 'boum', c: b.c ? 0 : 1, b, n });
  }

  /** La touche du grappin : elle lance, puis elle arrache. Vrai si elle a servi. */
  grappin(c: Camp) {
    const g = this.camps[c].grappin;
    if (this.fini !== null) return false;
    if (g.etat === 'tient') { this.lache(g, g.dure - g.t < REGLE.pile); return true; }
    if (g.etat !== 'pret') return false;
    const gros = this.camps[c ? 0 : 1].gros;
    if (!gros) { this.dit({ quoi: 'vide', c }); return false; }
    this.phase(g, 'vole', REGLE.vole);
    this.dit({ quoi: 'lance', c });
    return true;
  }
  /** Secondes avant que le cercle soit fermé ; rien s'il n'y a pas de cercle. */
  reste(c: Camp) { const g = this.camps[c].grappin; return g.etat === 'tient' ? g.dure - g.t : null; }
  protected phase(g: Grappin, etat: PhaseGrappin, dure: number) { g.etat = etat; g.t = 0; g.dure = dure; }
  /** Le verdict de l'autre page : elle a vu le cercle se fermer avant nous. */
  juge(c: Camp, bien: boolean) {
    const g = this.camps[c].grappin, proie = this.camps[c ? 0 : 1].gros;
    if (this.fini !== null || (g.etat !== 'vole' && g.etat !== 'tient')) return;
    if (g.etat === 'vole' && proie) { proie.pris = true; this.phase(g, 'tient', REGLE.cercle); this.dit({ quoi: 'mord', c }); }
    this.lache(g, bien);
  }
  protected lache(g: Grappin, bien: boolean) {
    const { c } = g, autre = this.camps[c ? 0 : 1], gros = autre.gros;
    g.reussi = bien && !!gros;
    if (gros) gros.pris = false;
    if (!g.reussi || !gros) { this.phase(g, 'remonte', REGLE.rate); return this.dit({ quoi: 'rate', c }); }
    autre.gros = null;
    let n = 0;
    for (const h of autre.hommes) if (h.etat === 'la' && Math.abs(h.z - gros.z) < 0.8 && this.tombe(h, 'souffle')) n++;
    this.front += (c ? -1 : 1) * REGLE.bond;
    this.phase(g, 'arrache', REGLE.arrache);
    this.dit({ quoi: 'arrache', c, g: gros, n });
  }
  private force(k: Cote) { return k.hommes.filter((h) => h.etat === 'la').length + (k.gros?.arrive && !k.gros.pris ? REGLE.poids : 0); }

  pas(dt: number) {
    if (this.fini !== null) return;
    this.t += dt;
    // Chacun commence à son tour : sinon le premier servi gagne un peu plus souvent.
    this.pair = !this.pair;
    const ordre = this.pair ? this.camps : [this.camps[1], this.camps[0]];
    for (const k of ordre) { const n = this.niveaux[k.c]; if (n) this.robot(k, n, dt); }
    this.balle += dt;
    const coup = this.balle >= 1 / REGLE.balles;
    if (coup) this.balle -= 1 / REGLE.balles;
    for (const k of ordre) this.avance(k, dt, coup);
    if ((this.tic += dt) > 0.4) {
      this.tic = 0;
      const [a, b] = this.camps.map((k) => k.hommes.filter((h) => h.etat === 'la'));
      for (let i = Math.min(a.length, b.length); i--;) if (this.hasard() < REGLE.melee * 0.4) this.tombe(this.hasard() < 0.5 ? a[i] : b[i], 'coup');
    }
    const seul = this.tenant;
    if (seul) {
      // Ils tapent sur sa porte ; il ne peut que la garder, jamais avancer.
      const n = this.force(this.camps[seul.c ? 0 : 1]);
      this.front = seul.dir * Math.max(0, seul.dir * this.front + (n ? REGLE.tape * n : -REGLE.repare) * dt);
    } else this.front += REGLE.pousse * (Math.min(1, 0.4 + this.t / 12) + Math.max(0, this.t - REGLE.long) / 12) * (this.force(this.camps[0]) - this.force(this.camps[1])) * dt;
    if ((this.prochain -= dt) <= 0) {
      const k = this.camps[this.tour];
      if (!k.gros && !k.seul) { k.gros = { c: k.c, n: ++this.numero, x: k.dir * REGLE.porte, z: (this.hasard() - 0.5) * 0.8, t: 0, arrive: false, pris: false }; this.dit({ quoi: 'costaud', c: k.c }); }
      this.tour = this.tour ? 0 : 1; this.prochain = REGLE.costaud / 2;
    }
    const tenu = seul && this.t >= REGLE.tient && Math.abs(this.front) < 1;
    if (tenu || Math.abs(this.front) >= 1) { if (!tenu) this.front = Math.sign(this.front); this.fini = tenu ? seul.c : this.front > 0 ? 0 : 1; for (const k of this.camps) k.tire = k.gachette = false; this.dit({ quoi: 'fin', gagne: this.fini, tenu: !!tenu }); }
  }
  /** Plus de temps : celui qui a poussé le plus loin gagne, aucune porte ne cède. */
  tranche() {
    if (this.fini !== null) return;
    this.fini = this.front > 0 ? 0 : 1;
    for (const k of this.camps) k.tire = k.gachette = false;
    this.dit({ quoi: 'fin', gagne: this.fini, tenu: true });
  }
  protected avance(k: Cote, dt: number, coup: boolean) {
    const R = REGLE;
    const loin = k.c === this.loin;
    k.tire = k.gachette && (loin || !k.bloque);
    if (k.tire) {
      if ((k.chaud += dt / R.chauffe) >= 1) { k.chaud = 1; if (!loin && !k.bloque) { k.bloque = true; this.dit({ quoi: 'surchauffe', c: k.c }); } }
      if (coup) this.frappe(k.c, k.vise?.() ?? null);
    } else if ((k.chaud -= dt / R.froid) <= 0) { k.chaud = 0; if (k.bloque) { k.bloque = false; this.dit({ quoi: 'froid', c: k.c }); } }
    for (const h of k.hommes) {
      const but = this.front + k.dir * h.rang;
      if (h.etat === 'bas') { if ((h.t -= dt) <= 0) Object.assign(h, { etat: 'vient', pv: R.vie, x: k.dir * R.porte, z: this.hasard() * 2 - 1, fois: h.fois + 1 }); }
      else if (h.etat === 'vient') { h.x -= k.dir * R.marche * dt; if ((h.x - but) * k.dir <= 0) h.etat = 'la'; }
      if (h.etat === 'la') h.x += (but - h.x) * Math.min(1, dt * 4);
    }
    const b = k.tonneau;
    if (!b.la && (b.t -= dt) <= 0) { b.la = true; b.pv = R.dur; b.cote = this.hasard() < 0.5 ? -1 : 1; this.dit({ quoi: 'tonneau', c: k.c }); }
    const g = k.gros;
    if (g && !g.pris) {
      const but = this.front + k.dir * 0.06;
      if (!g.arrive) { g.x -= k.dir * R.marche * 0.8 * dt; if ((g.x - but) * k.dir <= 0) g.arrive = true; }
      else {
        g.x += (but - g.x) * Math.min(1, dt * 4);
        if (!this.copie && (g.t += dt) > R.pietine) {
          g.t = 0;
          let n = 0;
          for (const h of this.camps[k.c ? 0 : 1].hommes) if (n < 2 && h.etat === 'la' && Math.abs(h.z - g.z) < 0.9 && this.tombe(h, 'pietine')) n++;
          this.dit({ quoi: 'pietine', c: k.c, g, n });
        }
      }
    }
    const a = k.grappin;
    if (a.etat === 'pret') return;
    a.t += dt;
    // Sur une copie, le grappin d'en face attend des nouvelles ; et celui d'un joueur au loin a droit au trajet du message.
    if (this.copie && k.c) return;
    if (a.t < a.dure + (k.c === this.loin && a.etat === 'tient' ? 1.2 : 0)) return;
    if (a.etat === 'vole') { const proie = this.camps[k.c ? 0 : 1].gros; if (proie) { proie.pris = true; this.phase(a, 'tient', R.cercle); this.dit({ quoi: 'mord', c: k.c }); } else this.lache(a, false); }
    else if (a.etat === 'tient') this.lache(a, false);
    else if (a.etat === 'arrache') this.phase(a, 'remonte', R.remonte);
    else { this.phase(a, 'pret', 0); this.dit({ quoi: 'revenu', c: k.c }); }
  }
  /** Un capitaine qui joue tout seul. `vise` : part des balles qui portent ; `pile` : gestes réussis ; `lent` : secondes d'hésitation. */
  protected robot(k: Cote, n: Niveau, dt: number) {
    const r = k.robot, H = this.hasard, o = this.camps[k.c ? 0 : 1];
    k.vise ??= () => {
      if (H() > n.vise) return null;
      if (o.tonneau.la && H() < 0.12) return { quoi: 'tonneau', b: o.tonneau };
      if (o.seul) return { quoi: 'porte', c: o.c };
      if (!r.homme || r.homme.etat === 'bas' || H() < 0.1) { const v = o.hommes.filter((h) => h.etat !== 'bas'); r.homme = v[Math.floor(H() * v.length)]; }
      return r.homme ? { quoi: 'homme', h: r.homme } : null;
    };
    k.gachette = !k.bloque && !((r.pause ?? 0) > 0);
    if ((r.pause ?? 0) > 0) r.pause! -= dt; else if (k.chaud > 0.88 && H() < n.pile * dt * 12) r.pause = 1.4;
    const reste = this.reste(k.c);
    if (reste === null) r.geste = null;
    else { r.geste ??= H() < n.pile ? 0.05 + 0.2 * H() : 0.38 + 0.25 * H(); if (reste < r.geste) this.grappin(k.c); }
    if (k.grappin.etat === 'pret' && o.gros) { if ((r.attend = (r.attend ?? n.lent * (0.5 + H())) - dt) <= 0) { this.grappin(k.c); r.attend = undefined; } } else r.attend = undefined;
  }
}
