import { Abordage, REGLE, type Camp, type Cible, type Cote, type Evenement, type Grappin, type Gros, type Homme, type PhaseGrappin } from './regle';

// Le fil entre deux joueurs. Une seule page tient la vraie mêlée ; l'autre en garde une copie, vue de son côté.
// Sur la copie, mes balles et mon grappin répondent tout de suite : ma page en juge, et le dit à l'autre.
// Tout voyage dans le repère de celui qui parle ; celui qui écoute retourne tout : les camps, le front, la gauche et la droite.

const ETATS: Homme['etat'][] = ['vient', 'la', 'bas'];
const PHASES: PhaseGrappin[] = ['pret', 'vole', 'tient', 'arrache', 'remonte'];
const COMMENT = ['balle', 'coup', 'souffle', 'pietine'] as const;
const mil = (n: number) => Math.round(n * 1000);
const autre = (c: Camp): Camp => (c ? 0 : 1);

/** Un camp, serré : cinq nombres par homme, puis le costaud, le tonneau, l'arme et le grappin. */
export interface CoteSerre { h: number[]; g: number[] | null; b: number[]; f: number[]; v: number[] | null; k: number[] }
export interface Etat { t: number; front: number; c: [CoteSerre, CoteSerre] }
/** Un évènement, serré : son nom, le camp, puis ce qu'il faut pour le rejouer. */
export type Dit = [string, ...number[]];

/** Ce que vise une arme : 0 un homme, 1 le costaud, 2 le tonneau, 3 la porte. Toujours chez l'autre. */
export function serre(cible: Cible | null): number[] | null {
  return !cible ? null : cible.quoi === 'homme' ? [0, cible.h.i, cible.h.fois] : cible.quoi === 'gros' ? [1] : cible.quoi === 'tonneau' ? [2] : [3];
}
export function desserre(v: number[] | null | undefined, chez: Cote): Cible | null {
  if (!v) return null;
  if (v[0] === 0) { const h = chez.hommes[v[1]]; return h && h.fois === v[2] && h.etat !== 'bas' ? { quoi: 'homme', h } : null; }
  if (v[0] === 1) return chez.gros ? { quoi: 'gros', g: chez.gros } : null;
  if (v[0] === 2) return chez.tonneau.la ? { quoi: 'tonneau', b: chez.tonneau } : null;
  return chez.seul ? { quoi: 'porte', c: chez.c } : null;
}

const cote = (k: Cote, vise: number[] | null): CoteSerre => ({
  h: k.hommes.flatMap((h) => [ETATS.indexOf(h.etat), h.pv, mil(h.x), mil(h.z), h.fois]),
  g: k.gros && [k.gros.n, mil(k.gros.x), mil(k.gros.z), k.gros.arrive ? 1 : 0, k.gros.pris ? 1 : 0],
  b: [k.tonneau.la ? 1 : 0, k.tonneau.pv, k.tonneau.cote],
  f: [k.tire ? 1 : 0, mil(k.chaud), k.bloque ? 1 : 0], v: vise,
  k: [PHASES.indexOf(k.grappin.etat), mil(k.grappin.t), mil(k.grappin.dure)],
});
/** Où en est la mêlée. `vise` : ce que chaque arme a touché en dernier. */
export const photo = (r: Abordage, vise: [number[] | null, number[] | null] = [null, null]): Etat => ({ t: mil(r.t), front: mil(r.front), c: [cote(r.camps[0], vise[0]), cote(r.camps[1], vise[1])] });

/** Remet une mêlée dans cet état, d'un bloc. `miroir` : la photo vient de l'autre camp. */
export function pose(r: Abordage, e: Etat, miroir: boolean) {
  const s = miroir ? -1 : 1;
  r.t = e.t / 1000;
  r.front = (s * e.front) / 1000;
  for (const c of [0, 1] as const) {
    const k = r.camps[c], p = e.c[miroir ? autre(c) : c];
    k.hommes.forEach((h, i) => {
      const [etat, pv, x, z, fois] = p.h.slice(i * 5, i * 5 + 5);
      if (etat !== undefined) Object.assign(h, { etat: ETATS[etat], pv, x: (s * x) / 1000, z: (s * z) / 1000, fois, t: REGLE.retour });
    });
    k.gros = p.g && { c, n: p.g[0], x: (s * p.g[1]) / 1000, z: (s * p.g[2]) / 1000, t: 0, arrive: !!p.g[3], pris: !!p.g[4] };
    Object.assign(k.tonneau, { la: !!p.b[0], pv: p.b[1], cote: s * p.b[2], t: REGLE.tonneau });
    Object.assign(k, { chaud: p.f[1] / 1000, bloque: !!p.f[2] });
    Object.assign(k.grappin, { etat: PHASES[p.k[0]], t: p.k[1] / 1000, dure: p.k[2] / 1000 });
  }
}

/** Ce que l'autre page a besoin d'entendre : tout, sauf ce qu'elle a déjà jugé elle-même. */
export function raconte(e: Evenement): Dit | null {
  switch (e.quoi) {
    case 'balle': return null;
    case 'tombe': return ['tombe', e.h.c, e.h.i, COMMENT.indexOf(e.comment)];
    case 'boum': return ['boum', e.c, e.n];
    case 'tonneau': return ['tonneau', e.c];
    case 'costaud': return ['costaud', e.c];
    case 'pietine': return ['pietine', e.c, e.n];
    case 'fin': return ['fin', e.gagne, e.tenu ? 1 : 0];
    // Le reste appartient à celui qui agit.
    case 'touche': return e.c ? null : ['touche', 0, e.h.i];
    case 'arrache': return e.c ? null : ['arrache', 0, e.n];
    default: return e.c ? null : [e.quoi, 0];
  }
}

/** La mêlée d'un autre, vue de mon côté. */
export class Copie extends Abordage {
  /** Le dernier costaud que j'ai arraché : une vieille nouvelle peut encore me le montrer debout. */
  private arrache = 0;
  private cap = { front: 0, vite: 0, vieux: 0 };
  /** Ce que vient de décider mon grappin : 1 il part, 2 arraché, 3 raté. Lu puis vidé par celui qui envoie. */
  gestes: number[] = [];
  /** Mes balles qui ont porté, dans l'ordre ; lues puis vidées aussi. */
  tirs: number[][] = [];
  /** Ceux que j'ai couchés avant que l'autre page le confirme : lequel, et depuis quand. */
  private couches = new Map<number, { fois: number; t: number }>();
  /** Ce que vise celui d'en face. */
  private luiVise: number[] | null = null;

  constructor(...a: ConstructorParameters<typeof Abordage>) {
    super(...a);
    this.copie = true;
    this.camps[1].vise = () => desserre(this.luiVise, this.camps[0]);
  }

  override grappin(c: Camp) {
    const avant = this.camps[0].grappin.etat, oui = super.grappin(c);
    if (oui && c === 0 && avant === 'pret') this.gestes.push(1);
    return oui;
  }
  /** Mes balles comptent là où je les tire : je vois l'homme tomber tout de suite. */
  protected override frappe(c: Camp, cible: Cible | null) {
    this.dit({ quoi: 'balle', c, cible });
    if (c || !cible) return;
    if (cible.quoi === 'homme') {
      const { h } = cible;
      if (h.etat === 'bas') return;
      this.tirs.push(serre(cible)!);
      if (--h.pv > 0) return this.dit({ quoi: 'touche', c, h });
      h.etat = 'bas';
      this.couches.set(h.i, { fois: h.fois, t: this.t });
      return this.dit({ quoi: 'tombe', h, comment: 'balle' });
    }
    this.tirs.push(serre(cible)!);
    if (cible.quoi === 'gros') this.dit({ quoi: 'tinte', c, g: cible.g });
  }
  protected override lache(g: Grappin, bien: boolean) {
    const lui = this.camps[1], { gros } = lui;
    g.reussi = bien && !!gros;
    this.gestes.push(g.reussi ? 2 : 3);
    if (gros) gros.pris = false;
    if (!g.reussi || !gros) { this.phase(g, 'remonte', REGLE.rate); return this.dit({ quoi: 'rate', c: 0 }); }
    lui.gros = null;
    this.arrache = gros.n;
    this.phase(g, 'arrache', REGLE.arrache);
    this.dit({ quoi: 'arrache', c: 0, g: gros, n: 0 });
  }

  override pas(dt: number) {
    if (this.fini !== null) return;
    this.t += dt;
    const n = this.niveaux[0];
    if (n) this.robot(this.camps[0], n, dt);
    this.balle += dt;
    const coup = this.balle >= 1 / REGLE.balles;
    if (coup) this.balle -= 1 / REGLE.balles;
    // Personne ne revient de lui-même : on attend de l'apprendre.
    for (const k of this.camps) { for (const h of k.hommes) if (h.etat === 'bas') h.t = 9; k.tonneau.t = 9; this.avance(k, dt, coup); }
    // Le front continue sur sa lancée entre deux nouvelles ; sans nouvelles, il s'arrête.
    const { cap } = this;
    if ((cap.vieux += dt) < 0.4) cap.front += cap.vite * dt;
    this.front += (cap.front - this.front) * Math.min(1, dt * 9);
  }

  /** Des nouvelles : d'abord ce qui s'est passé, puis où l'on en est. */
  recoit(e: Etat, dits: Dit[]) {
    if (this.fini !== null) return;
    for (const d of dits) this.rejoue(d);
    if (this.fini !== null) return;
    const { cap } = this, front = -e.front / 1000, ecart = Math.max(0.05, e.t / 1000 - this.recu);
    if (this.recu) cap.vite = Math.max(-0.5, Math.min(0.5, (front - this.dernier) / ecart)); else this.front = front;
    this.recu = e.t / 1000; this.dernier = cap.front = front; cap.vieux = 0;
    this.t = Math.max(this.t, e.t / 1000);
    for (const c of [0, 1] as const) {
      const k = this.camps[c], p = e.c[autre(c)];
      k.hommes.forEach((h, i) => {
        const [n, pv, x0, z0, fois] = p.h.slice(i * 5, i * 5 + 5);
        if (n === undefined) return;
        const x = -x0 / 1000, z = -z0 / 1000, change = fois !== h.fois, neuf = change || Math.abs(x - h.x) > 0.3;
        // Je viens de le coucher : ces nouvelles-là sont plus vieilles que ma balle.
        const mien = c ? this.couches.get(i) : undefined;
        if (mien && fois === mien.fois && this.t - mien.t < 0.7) return;
        // Chez lui, il n'y a que mes balles qui usent : c'est moi qui les compte.
        Object.assign(h, { etat: ETATS[n], pv: c && !change ? h.pv : pv, fois, z, x: neuf ? x : h.x + (x - h.x) * 0.35 });
      });
      const g = p.g && !(c && p.g[0] <= this.arrache) ? p.g : null;
      if (!g) { if (!k.gros?.pris || !c) k.gros = null; }
      else {
        const x = -g[1] / 1000;
        if (k.gros?.n !== g[0]) k.gros = { c, n: g[0], x, z: -g[2] / 1000, t: 0, arrive: false, pris: false };
        k.gros.x += (x - k.gros.x) * 0.35;
        k.gros.arrive = !!g[3];
        // Pris par mon grappin : j'en suis le seul juge. Pris par le sien : on me le dit.
        if (!c) k.gros.pris = !!g[4];
      }
      Object.assign(k.tonneau, { la: !!p.b[0], pv: p.b[1], cote: -p.b[2] });
    }
    const lui = this.camps[1], p = e.c[0];
    lui.gachette = !!p.f[0]; lui.chaud = p.f[1] / 1000; lui.bloque = !!p.f[2];
    this.luiVise = p.v;
    const etat = PHASES[p.k[0]];
    if (etat !== lui.grappin.etat) this.phase(lui.grappin, etat, p.k[2] / 1000);
    lui.grappin.t = p.k[1] / 1000;
  }
  private recu = 0;
  private dernier = 0;

  private rejoue([quoi, de, a = 0, b = 0]: Dit) {
    const c = autre(de as Camp), k = this.camps[c], chez = this.camps[autre(c)], g = k.grappin;
    switch (quoi) {
      case 'tombe': { const h = k.hommes[a]; if (!h || h.etat === 'bas') return; h.etat = 'bas'; return this.dit({ quoi, h, comment: COMMENT[b] ?? 'coup' }); }
      case 'touche': { const h = chez.hommes[a]; return h && this.dit({ quoi, c, h }); }
      case 'boum': chez.tonneau.la = false; return this.dit({ quoi, c, b: chez.tonneau, n: a });
      case 'tonneau': k.tonneau.la = true; return this.dit({ quoi, c });
      case 'costaud': k.gros ??= { c, n: 0, x: k.dir * REGLE.porte, z: 0, t: 0, arrive: false, pris: false }; return this.dit({ quoi, c });
      case 'pietine': return void (k.gros && this.dit({ quoi, c, g: k.gros, n: a }));
      case 'tinte': return void (chez.gros && this.dit({ quoi, c, g: chez.gros }));
      case 'surchauffe': case 'froid': k.bloque = quoi === 'surchauffe'; return this.dit({ quoi, c });
      case 'lance': this.phase(g, 'vole', REGLE.vole); return this.dit({ quoi, c });
      case 'mord': this.phase(g, 'tient', REGLE.cercle); if (chez.gros) chez.gros.pris = true; return this.dit({ quoi, c });
      case 'rate': this.phase(g, 'remonte', REGLE.rate); if (chez.gros) chez.gros.pris = false; return this.dit({ quoi, c });
      case 'revenu': this.phase(g, 'pret', 0); return this.dit({ quoi, c });
      case 'arrache': {
        const proie: Gros | null = chez.gros;
        chez.gros = null;
        this.phase(g, 'arrache', REGLE.arrache);
        return void (proie && this.dit({ quoi, c, g: proie, n: a }));
      }
      case 'fin': {
        const gagne = autre(de as Camp);
        this.fini = gagne;
        if (!a) this.front = gagne ? -1 : 1;
        for (const o of this.camps) o.tire = o.gachette = false;
        return this.dit({ quoi, gagne, tenu: !!a });
      }
    }
  }
}
