// ------------------------------------------------------------------ La règle, la même pour les deux camps
const REGLE = {
  /** Un homme de plus en bas pousse d'autant par seconde ; passé `long`, tout s'accélère. */
  pousse: 0.052, long: 35,
  /** De la porte au front : 0 au milieu, 1 au bout de chez soi. */
  porte: 1.3, marche: 0.62,
  /** Monde en bas, et secondes avant qu'un homme tombé ressorte. Le nombre n'y change presque rien : c'est voulu. */
  foule: [8, 8], retour: 1.9, nombre: 0.1, melee: 0.5,
  /** La sulfateuse : balles par seconde, balles par homme, secondes pour chauffer, puis pour refroidir. */
  balles: 11, vie: 3, chauffe: 3.4, froid: 2.1,
  costaud: 9, cuir: 60, poids: 2.5, pietine: 1.7,
  tonneau: 8, boum: 0.3,
  vole: 0.32, cercle: 0.95, pile: 0.26, repos: 4.5, rate: 2.2, panne: 3.6, bond: 0.2,
};
class Abordage {
  constructor({ gens = [6, 6], niveaux = [null, null], hasard = Math.random, dit = () => {} } = {}) {
    Object.assign(this, { gens, front: 0, niveaux, hasard, dit, t: 0, fini: null, tour: 1, prochain: 5, tic: 0, balle: 0 });
    this.camps = [0, 1].map((c) => {
      const dir = c ? 1 : -1, [bas, haut] = REGLE.foule, n = Math.round(Math.max(bas, Math.min(haut, bas + (gens[c] - 4) * 0.35)));
      return { c, dir, gros: null, gachette: false, vise: null, chaud: 0, bloque: false, panne: 0, attend: 0, tonneau: { c, etat: 'la', t: 0, pv: 4, x: dir * 0.62, z: (c ? 1 : -1) * 0.75 },
        hommes: Array.from({ length: n }, (_, i) => ({ c, i, sorte: i % 3, etat: 'vient', pv: REGLE.vie, x: dir * (0.35 + 0.08 * i), z: ((i * 0.618 + 0.2) % 1) * 2 - 1, rang: 0.05 + 0.055 * (i % 3), t: 0 })),
        grappin: { c, etat: 'pret', cible: null, t: 0 }, robot: {} };
    });
  }
  retour(c) { const k = Math.max(-1, Math.min(1, Math.log2(this.gens[c] / this.gens[1 - c]) / 1.8)); return REGLE.retour * (1 - REGLE.nombre * k); }
  tombe(h, how) { if (h.etat === 'bas') return false; h.etat = 'bas'; h.t = this.retour(h.c) * (0.8 + 0.4 * this.hasard()); this.dit('tombe', { h, how }); return true; }
  /** Une balle : sur un homme, le costaud, un tonneau, ou rien. */
  touche(c, sur) {
    if (!sur) return;
    if (sur.gros) { if (--sur.pv <= 0) this.abat(sur, 'balles'); else this.dit('tinte', { c, x: sur.x, z: sur.z }); }
    else if (sur.tonneauDe !== undefined) { const b = this.camps[sur.tonneauDe].tonneau; if (b.etat === 'la' && --b.pv <= 0) this.explose(b, b.x, b.z, 1 - c); }
    else if (sur.etat !== 'bas' && --sur.pv <= 0) this.tombe(sur, 'balle');
  }
  abat(g, how) { const k = this.camps[g.c]; if (k.gros !== g) return; k.gros = null; this.dit('gros-tombe', { c: g.c, x: g.x, z: g.z, how }); }
  /** Un tonneau saute : tous ceux du camp `sur` qui sont autour s'envolent. */
  explose(b, x, z, sur, grand = 1) {
    b.etat = 'parti'; b.t = REGLE.tonneau; b.pv = 4;
    let n = 0;
    for (const h of this.camps[sur].hommes) if (h.etat !== 'bas' && Math.hypot(h.x - x, (h.z - z) * 0.45) < REGLE.boum * grand && this.tombe(h, 'souffle')) n++;
    this.dit('boum', { x, z, n, c: 1 - sur });
  }
  /** Ce que le grappin du camp c peut accrocher. */
  prises(c) {
    const o = this.camps[1 - c], out = [];
    if (o.gros && o.gros.arrive) out.push({ quoi: 'gros' });
    if (o.tonneau.etat === 'la') out.push({ quoi: 'tonneau' });
    if (o.panne <= 0) out.push({ quoi: 'canon' });
    return out;
  }
  lance(c, quoi) {
    const g = this.camps[c].grappin;
    if (this.fini || g.etat !== 'pret' || !this.prises(c).some((p) => p.quoi === quoi)) return false;
    Object.assign(g, { etat: 'vole', cible: quoi, t: 0, coupe: false });
    this.dit('lance', { c, quoi });
    return true;
  }
  reste(c) { const g = this.camps[c].grappin; return g.etat === 'cercle' ? REGLE.cercle - g.t : null; }
  /** Le bon moment. Celui qui a lancé arrache ; celui dont on tient la sulfateuse coupe le câble. Le premier gagne. */
  tire(c) {
    const g = this.camps[c].grappin;
    if (g.etat !== 'cercle') return false;
    this.lache(g, this.reste(c) < REGLE.pile);
    return true;
  }
  coupe(c) {
    const g = this.camps[1 - c].grappin;
    if (g.etat !== 'cercle' || g.cible !== 'canon' || g.coupe) return false;
    if (this.reste(1 - c) < REGLE.pile) { g.etat = 'repos'; g.t = REGLE.repos; this.dit('coupe', { c }); }
    else { g.coupe = true; this.dit('tot', { c }); }
    return true;
  }
  lache(g, bien) {
    const c = g.c, o = this.camps[1 - c];
    g.etat = 'repos'; g.t = bien ? REGLE.repos : REGLE.rate;
    if (!bien) return this.dit('rate', { c, quoi: g.cible });
    this.dit('arrache', { c, quoi: g.cible });
    if (g.cible === 'gros' && o.gros) {
      // Il part à la renverse et fauche les siens.
      const { x, z } = o.gros; this.abat(o.gros, 'grappin');
      for (const h of o.hommes) if (h.etat === 'la' && Math.abs(h.z - z) < 0.8) this.tombe(h, 'souffle');
      this.front += (c ? -1 : 1) * REGLE.bond;
    } else if (g.cible === 'tonneau' && o.tonneau.etat === 'la') this.explose(o.tonneau, this.front + o.dir * 0.12, 0, 1 - c, 2.1);
    else if (g.cible === 'canon') { o.panne = REGLE.panne; o.gachette = false; this.dit('panne', { c: 1 - c }); }
  }
  force(c) { const k = this.camps[c]; return k.hommes.filter((h) => h.etat === 'la').length + (k.gros?.arrive ? REGLE.poids : 0); }
  pas(dt) {
    if (this.fini) return;
    const R = REGLE;
    this.t += dt;
    for (const c of this.pair ? [1, 0] : [0, 1]) if (this.niveaux[c]) this.robot(c, dt);
    this.balle += dt;
    const coup = this.balle >= 1 / R.balles; if (coup) this.balle -= 1 / R.balles;
    // Chacun commence à son tour : sinon le premier servi gagne un peu plus souvent.
    this.pair = !this.pair;
    for (const k of this.pair ? this.camps : [this.camps[1], this.camps[0]]) {
      // La sulfateuse.
      if (k.panne > 0 && (k.panne -= dt) <= 0) this.dit('repare', { c: k.c });
      k.tire = k.gachette && !k.bloque && k.panne <= 0;
      if (k.tire) { if ((k.chaud += dt / R.chauffe) >= 1) { k.chaud = 1; k.bloque = true; this.dit('surchauffe', { c: k.c }); } if (coup) { const sur = k.vise?.() ?? null; this.dit('balle', { c: k.c, sur }); this.touche(k.c, sur); } }
      else if ((k.chaud -= dt / R.froid) <= 0) { k.chaud = 0; if (k.bloque) { k.bloque = false; this.dit('froid', { c: k.c }); } }
      for (const h of k.hommes) {
        const but = this.front + k.dir * h.rang;
        if (h.etat === 'bas') { if ((h.t -= dt) <= 0) { h.etat = 'vient'; h.pv = R.vie; h.x = k.dir * R.porte; h.z = this.hasard() * 2 - 1; } }
        else if (h.etat === 'vient') { h.x -= k.dir * R.marche * dt; if ((h.x - but) * k.dir <= 0) h.etat = 'la'; }
        if (h.etat === 'la') h.x += (but - h.x) * Math.min(1, dt * 6);
      }
      const b = k.tonneau; if (b.etat === 'parti' && (b.t -= dt) <= 0) { b.etat = 'la'; b.z = (this.hasard() < 0.5 ? -1 : 1) * (0.5 + 0.4 * this.hasard()); this.dit('tonneau', { c: k.c }); }
      const g = k.gros;
      if (g) {
        const but = this.front + k.dir * 0.06;
        if (!g.arrive) { g.x -= k.dir * R.marche * 0.8 * dt; if ((g.x - but) * k.dir <= 0) g.arrive = true; }
        else { g.x = but; if ((g.t += dt) > R.pietine) { g.t = 0; let n = 0; for (const h of this.camps[1 - k.c].hommes) if (n < 2 && h.etat === 'la' && Math.abs(h.z - g.z) < 0.9 && this.tombe(h, 'souffle')) n++; this.dit('pietine', { c: k.c, x: g.x, z: g.z }); } }
      }
      const h = k.grappin;
      if (h.etat !== 'pret') {
        if (h.etat === 'repos') { if ((h.t -= dt) <= 0) { h.etat = 'pret'; this.dit('grappin', { c: k.c }); } }
        else if ((h.t += dt) >= (h.etat === 'vole' ? R.vole : R.cercle)) { if (h.etat === 'vole') { h.etat = 'cercle'; h.t = 0; this.dit('mord', { c: k.c, quoi: h.cible }); } else this.lache(h, false); }
        // Ce qu'il tenait n'est plus là.
        if ((h.etat === 'vole' || h.etat === 'cercle') && ((h.cible === 'gros' && !this.camps[1 - k.c].gros) || (h.cible === 'tonneau' && this.camps[1 - k.c].tonneau.etat !== 'la'))) { h.etat = 'repos'; h.t = 0.8; }
      }
    }
    if ((this.tic += dt) > 0.4) {
      this.tic = 0;
      const [a, b] = this.camps.map((k) => k.hommes.filter((h) => h.etat === 'la'));
      for (let i = Math.min(a.length, b.length); i--;) if (this.hasard() < R.melee * 0.4) this.tombe(this.hasard() < 0.5 ? a[i] : b[i], 'coup');
    }
    this.front += R.pousse * (Math.min(1, 0.4 + this.t / 12) + Math.max(0, this.t - R.long) / 12) * (this.force(0) - this.force(1)) * dt;
    if ((this.prochain -= dt) <= 0) {
      const k = this.camps[this.tour];
      if (!k.gros) { k.gros = { gros: true, c: this.tour, x: k.dir * R.porte, z: (this.hasard() - 0.5) * 0.8, pv: R.cuir, t: 0, arrive: false }; this.dit('costaud', { c: this.tour }); }
      this.tour = 1 - this.tour; this.prochain = R.costaud / 2;
    }
    if (Math.abs(this.front) >= 1) { this.front = Math.sign(this.front); this.fini = { gagne: this.front > 0 ? 0 : 1 }; this.dit('fin', this.fini); }
  }
  /** Un capitaine conduit tout seul. `vise` : balles qui portent ; `pile` : gestes réussis ; `lent` : secondes d'hésitation. */
  robot(c, dt) {
    const k = this.camps[c], n = this.niveaux[c], r = k.robot, H = this.hasard, o = this.camps[1 - c];
    k.vise = () => {
      if (H() > n.vise) return null;
      if (!r.homme || r.homme.etat === 'bas' || H() < 0.1) { const v = o.hommes.filter((h) => h.etat !== 'bas'); r.homme = v[Math.floor(H() * v.length)]; }
      return r.homme ?? o.gros;
    };
    k.gachette = !k.bloque && !(r.pause > 0) && k.panne <= 0;
    // Le bon tireur s'arrête juste avant la surchauffe.
    if (r.pause > 0) r.pause -= dt; else if (k.chaud > 0.9 && H() < n.pile * dt * 12) r.pause = 1.2;
    const reste = this.reste(c);
    if (reste === null) r.geste = null;
    else { r.geste ??= H() < n.pile ? 0.05 + 0.18 * H() : 0.3 + 0.2 * H(); if (reste < r.geste) this.tire(c); }
    const sien = o.grappin.cible === 'canon' ? this.reste(1 - c) : null;
    if (sien === null) r.pare = null;
    else { r.pare ??= H() < n.pile * 0.8 ? 0.03 + 0.2 * H() : -1; if (sien < r.pare) this.coupe(c); }
    if (k.grappin.etat === 'pret') {
      if ((r.attend = (r.attend ?? n.lent) - dt) <= 0) { const p = this.prises(c), g = p.find((x) => x.quoi === 'gros'); const v = g ?? p[Math.floor(H() * p.length)]; if (v) this.lance(c, v.quoi); r.attend = n.lent * (0.5 + H()); }
    }
  }
}
const NIVEAUX = { faible: { vise: 0.3, pile: 0.3, lent: 2.5 }, moyen: { vise: 0.48, pile: 0.55, lent: 1.4 }, fort: { vise: 0.69, pile: 0.8, lent: 0.6 } };
