import * as THREE from 'three';
import { BONES } from '../crew/body';
import { Chute, habits } from './gens-chute';
import { COUPS, Gestes, type Arme } from './gens-gestes';
import { Squelette } from './gens-squelette';
import { ANNEAU, AT, N, type Tenue } from './gens-tenues';
import { Foule } from './gens-troupe';
import { Sang } from './sang';
import { Tas } from './tas';
import type { Monde, Morceau } from './monde';
import { EYE, FOE_GUN, fut, lieu, M, niveau, SAND, sol, WALL } from './plan';
import { REGLE, type Camp, type Evenement, type Gros, type Homme } from './regle';

// Les deux équipages : qui est où, contre qui il se bat, et comment il tombe. La règle dit la place et la mort de chacun ;
// ici on la suit à moins d'un pas, pour que les balles touchent bien celui qu'on voit.

const ARMES: Record<Tenue, Arme> = { suie0: 'deux', suie1: 'deux', suie2: 'pavois', hauban0: 'sabre', hauban1: 'gaffe', hauban2: 'hache', chaudronnier: 'pilon', scaphandrier: 'ancre', servant: 'sabre' };
/** À quelle distance il se bat, en mètres. */
const PORTEE: Record<Arme, number> = { deux: 1.4, gaffe: 1.95, sabre: 1.3, hache: 1.3, pavois: 1.25, pilon: 1.9, ancre: 1.9 };
/** Le plus loin de sa place dans la règle qu'un homme se tienne : au-delà, on viserait à côté. */
const ECART = 0.5;
const NUL = new THREE.Matrix4().makeScale(0, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const v = () => new THREE.Vector3();
const [a, b, c, d, e, ici] = Array.from({ length: 6 }, v), [q0, q1] = [new THREE.Quaternion(), new THREE.Quaternion()];
const { clamp } = THREE.MathUtils;
const tourne = (de: number, a_: number) => Math.atan2(Math.sin(a_ - de), Math.cos(a_ - de));

class Soldat {
  readonly sq: Squelette;
  readonly now = Array.from({ length: N }, () => new THREE.Matrix4());
  readonly gestes: Gestes;
  readonly p = v(); readonly v = v();
  /** Sa place dans la règle, sa vitesse, et ce qu'il s'en écarte. */
  readonly base = v(); readonly file = v(); private vieux = v();
  readonly ecart = v(); readonly pousse = v();
  yaw = 0; repos = 0; choc = 0; foe: Soldat | null = null; la = false; vif = false; fois = -1;
  /** Il esquive, il se fend : un petit pas que la règle ne compte pas. */
  readonly pas = v();
  prevu: { t: number; quoi: 'pare' | 'recule' | 'encaisse' } | null = null;
  grain = 0; sol = 0; horloge = Math.random() * 20; pieds = [1, 1];
  arme = true;
  /** Comment il a répondu au dernier coup. */
  pare: 'pare' | 'recule' | 'encaisse' | null = null;
  constructor(readonly camp: Camp, readonly tenue: Tenue, taille: number, large = 1) {
    this.sq = new Squelette(taille, large);
    this.sq.vif = large > 1 ? 1.7 : 2.6;
    this.gestes = new Gestes(ARMES[tenue]);
    this.sq.place = (_i, p) => { const h = niveau(p.x, p.z); p.y = h < SAND + 1 ? this.sq.pos.y : h; return true; };
  }
  get dir() { return this.camp ? 1 : -1; }
  nait(x: number, z: number, y = niveau(x, z)) {
    this.p.set(x, y, z); this.sol = y; this.v.set(0, 0, 0); this.ecart.set(0, 0, 0); this.pousse.set(0, 0, 0); this.pas.set(0, 0, 0); this.file.set(0, 0, 0); this.vieux.set(NaN, 0, 0);
    this.yaw = this.camp ? -Math.PI / 2 : Math.PI / 2; this.vif = true; this.la = false; this.foe = null; this.choc = 0; this.prevu = null; this.arme = true;
    this.repos = 0.1 + Math.random() * 0.5; this.grain = this.sq.large > 1 ? 5 : Math.floor(Math.random() * 23);
    this.sq.put(this.p, this.yaw);
    this.gestes.tenir('course', 0.01); this.gestes.pas(0.02); this.gestes.pose(this.sq, 0, 0, 0); this.sq.update(0.001);
  }
  /** La règle a bougé : sa place, et à quelle vitesse elle file. */
  suit(x: number, z: number, dt: number) {
    lieu(x, z, this.base);
    if (dt > 0) { if (!Number.isNaN(this.vieux.x)) this.file.lerp(a.copy(this.base).sub(this.vieux).setY(0).divideScalar(dt).clampLength(0, 5), 1 - Math.exp(-dt * 9)); this.vieux.copy(this.base); }
  }
  /** Marche vers `but` ; puis tout le corps suit. `regard` : ce qu'il a en face, sinon devant lui. */
  bouge(dt: number, but: THREE.Vector3, regard: THREE.Vector3 | null, allure: number, bouge = 1) {
    const { sq, p } = this;
    this.horloge += dt;
    b.copy(but).sub(p).setY(0);
    a.copy(this.file).addScaledVector(b, 5).clampLength(0, allure);
    if (b.lengthSq() < 0.0016 && this.file.lengthSq() < 0.01) a.set(0, 0, 0);
    this.v.lerp(a, 1 - Math.exp(-dt * 9));
    p.addScaledVector(this.v, dt);
    const h = niveau(p.x, p.z); if (h > SAND + 1) this.sol += (h - this.sol) * (1 - Math.exp(-dt * 11));
    p.y = this.sol;
    const vite = this.v.length();
    let cap = this.yaw;
    if (regard) cap = Math.atan2(regard.x - p.x, regard.z - p.z); else if (vite > 0.5) cap = Math.atan2(this.v.x, this.v.z);
    this.yaw += clamp(tourne(this.yaw, cap) * (1 - Math.exp(-dt * 9)), -7 * dt, 7 * dt);
    this.choc = Math.max(0, this.choc - dt * 3.6);
    sq.pos.copy(p); sq.vel.copy(this.v); sq.yaw = this.yaw;
    if (regard) { sq.look = e.copy(regard).setY(regard.y + 1.35); } else sq.look = null;
    this.gestes.pose(sq, this.choc * this.choc, bouge, this.horloge);
    if (dt > 0) sq.update(dt);
    this.habille(vite);
  }
  habille(vite: number) {
    const { now, sq } = this;
    for (let i = 0; i < 16; i++) now[i].copy(sq.mats[i]);
    if (!this.arme) now[AT.tool].copy(NUL);
    if (this.gestes.arme === 'pavois') {
      // Le bouclier fait face, et penche avec le buste.
      a.set(0, -BONES.grip, 0).applyMatrix4(now[AT.handL]);
      now[AT.torso].decompose(b, q0, c);
      now[AT.gear].compose(a, q1.setFromAxisAngle(Y, this.yaw + 0.1).slerp(q0, 0.4), c);
    } else now[AT.gear].copy(NUL);
    habits(now, vite, this.horloge);
  }
}

/** Au plus tant de corps par terre. */
const CORPS = 40;

export class Gens implements Morceau {
  private foule: Foule;
  private hommes: Soldat[][];
  private gros: [Soldat, Soldat];
  /** Celui d'en face, derrière sa sulfateuse. */
  private servant = new Soldat(1, 'servant', 1.02);
  /** Ceux qui sont tombés restent là, et s'entassent. Le plus ancien s'efface quand il y en a trop (`monde.corps`). */
  private tas = new Tas();
  private chutes = Array.from({ length: CORPS + 6 }, () => new Chute(this.tas));
  private sang: Sang;
  private couches = 0;
  /** Ceux qui tombent ce soir-là d'un même souffle : on saura à l'événement suivant d'où il venait. */
  private souffles: { chute: Chute; h: Homme }[] = [];
  private retard: { t: number; fait: () => void }[] = [];
  private envol: { chute: Chute; c: Camp } | null = null;
  private t = 0; private fumeur = 0; private fini: Camp | null = null; private quand = 0; private visee = -Math.PI / 2;

  constructor(private monde: Monde) {
    this.foule = new Foule(monde.scene, CORPS + 26);
    this.sang = new Sang(monde.scene, monde.camera);
    // Jamais deux de la même taille.
    this.hommes = ([0, 1] as const).map((k) => Array.from({ length: REGLE.foule }, (_, i) => new Soldat(k, `${k ? 'hauban' : 'suie'}${i % 3}` as Tenue, (k ? 1.03 : 0.99) + ((i * 0.37) % 1) * 0.07)));
    this.gros = [new Soldat(0, 'chaudronnier', 1.62, 1.36), new Soldat(1, 'scaphandrier', 1.62, 1.36)];
  }
  neuf() {
    for (const s of [...this.hommes.flat(), ...this.gros]) s.vif = false, s.fois = -1;
    for (const k of this.chutes) k.vivant = false;
    this.tas.vide(); this.sang.neuf(); this.couches = 0;
    this.souffles.length = this.retard.length = 0; this.envol = null; this.fini = null;
  }

  // ------------------------------------------------------------ Ce qui arrive

  entend(ev: Evenement) {
    const { monde } = this;
    if (ev.quoi === 'tombe') return this.tombe(ev.h, ev.comment);
    if (ev.quoi === 'touche') {
      const s = this.hommes[ev.h.c][ev.h.i];
      if (!s?.vif) return;
      // Un sursaut net : le buste part en arrière, un pas pour se rattraper, la poussière saute de l'habit.
      s.choc = 1; this.tir(ev.c, s.p, a); s.v.addScaledVector(a, 1.7);
      monde.fumee.emit(b.copy(s.p).setY(s.p.y + 1.25), [a.x * 1.2, 0.4, a.z * 1.2], { color: s.camp ? '#8d8a78' : '#4a423a', size: 0.09, grow: 0.7, opacity: 0.35, life: 0.45 });
      this.sang.jaillit(b, a, 7, 2.6);
    } else if (ev.quoi === 'boum') { fut(ev.b.c, ev.b.cote, c); this.souleve(c); this.souffle(c, 7.2, null); }
    else if (ev.quoi === 'pietine') this.pietine(ev.g, ev.n);
    else if (ev.quoi === 'arrache') this.arrache(ev.c, ev.g);
    else if (ev.quoi === 'costaud') {
      const s = this.gros[ev.c], g = monde.regle.camps[ev.c].gros;
      if (g) { lieu(g.x, g.z, a); s.nait(a.x + s.dir * 1.5, a.z); }
    } else if (ev.quoi === 'fin') this.fin(ev.gagne);
  }
  /** D'où vient la balle, à plat. */
  private tir(c: Camp, p: THREE.Vector3, out: THREE.Vector3) { return out.copy(p).sub(c ? FOE_GUN : EYE).setY(0).normalize(); }
  private chute() { let k = this.chutes.find((q) => !q.vivant); if (!k) k = this.chutes.filter((q) => q !== this.envol?.chute).reduce((p, q) => (q.age > p.age ? q : p)); return k; }
  private lache(s: Soldat, raide: number) {
    const k = this.chute();
    k.part(s.tenue, s.now, s.sq.s, s.sq.large, s.grain, s.v, raide);
    s.vif = false; s.foe = null;
    return k;
  }
  private tombe(h: Homme, comment: 'balle' | 'coup' | 'souffle' | 'pietine') {
    const s = this.hommes[h.c][h.i];
    if (!s?.vif) return;
    const hasard = Math.random() - 0.5;
    if (comment === 'souffle' || comment === 'pietine') return void this.souffles.push({ chute: this.lache(s, 0), h });
    if (comment === 'balle') {
      // Renversé dans l'axe du tir : la poitrine part, les talons restent.
      this.tir(h.c ? 0 : 1, s.p, d).y = 0.12;
      const k = this.lache(s, 0.7 + Math.random() * 0.3), fort = 3.6 + Math.random() * 1.6;
      k.pousse(d, 0.5, fort); k.vrille(a.set(0, hasard * 5, 0));
      this.monde.fumee.emit(b.copy(s.p).setY(s.p.y + 1.2), [d.x * 1.6, 0.6, d.z * 1.6], { color: s.camp ? '#8d8a78' : '#4a423a', size: 0.12, grow: 0.9, opacity: 0.4, life: 0.6 });
      // La balle ressort : une giclée derrière lui, dans l'axe du tir.
      this.sang.jaillit(b, d, 20, 4.2);
      this.sang.tache(s.p.x + d.x * 1.0, s.p.z + d.z * 1.0, 2, 0.8 + Math.random() * 0.4, Math.atan2(-d.z, d.x), 0.25, 1.6 + Math.random() * 0.9);
      return;
    }
    // Un coup : celui d'en face l'abat vraiment, et il s'effondre quand le fer arrive.
    const lui = this.pres(s, 2.9);
    let attend = 0;
    if (lui) {
      if (!(lui.gestes.coup && !lui.gestes.mordu)) lui.gestes.frappe(COUPS[lui.gestes.arme][0], true);
      lui.foe = s; attend = 0.13;
      d.copy(s.p).sub(lui.p).setY(0).normalize();
    } else d.set(s.dir, 0, hasard).normalize();
    const dir = d.clone();
    s.choc = 0.8;
    this.retard.push({ t: attend, fait: () => {
      if (!s.vif) return;
      const k = this.lache(s, 0.12);
      k.pousse(dir, 0.3, 1.9); k.pousse(a.set(-dir.z * hasard, -0.5, dir.x * hasard), 0.2, 2.4); k.vrille(b.set(0, hasard * 4, 0));
      this.eclat(c.copy(s.p).addScaledVector(dir, -0.35).setY(s.p.y + 1.25), 2);
      this.sang.jaillit(c, dir, 15, 3); this.sang.tache(s.p.x + dir.x * 0.4, s.p.z + dir.z * 0.4, Math.random() < 0.5 ? 0 : 1, 0.8 + Math.random() * 0.6, undefined, 0.2);
    } });
  }
  /** Le plus proche d'en face. */
  private pres(s: Soldat, loin: number) {
    let best: Soldat | null = null, near = loin;
    for (const o of this.hommes[s.camp ? 0 : 1]) if (o.vif) { const far = Math.hypot(o.p.x - s.p.x, o.p.z - s.p.z) + (o === s.foe ? -0.6 : 0); if (far < near) near = far, best = o; }
    return best;
  }
  /** Tous ceux que ce souffle a pris volent loin de lui. `vers` : une direction de plus. */
  private souffle(o: THREE.Vector3, fort: number, vers: THREE.Vector3 | null) {
    for (const { chute: k } of this.souffles.splice(0)) {
      const p = k.p[0];
      a.set(p.x - o.x, 0, p.z - o.z); const loin = Math.max(0.5, a.length()); a.divideScalar(loin);
      if (vers) a.multiplyScalar(0.7).addScaledVector(vers, 0.8).normalize();
      const f = fort * (0.75 + 0.35 * Math.random()) / (0.75 + loin * 0.28);
      d.copy(a).multiplyScalar(f).setY(f * (0.62 + 0.3 * Math.random()));
      k.pousse(d, 0.9, 1.05);
      this.sang.jaillit(k.anneau, d.clone().normalize(), 16, 4.5);
      // Il tournoie : la tête part avant les pieds.
      k.vrille(b.set(a.z, (Math.random() - 0.5) * 0.8, -a.x).multiplyScalar((Math.random() < 0.6 ? 1 : -1) * (2.5 + Math.random() * 3.5)));
    }
  }
  /** Le tonneau fait aussi voler ceux qui étaient déjà par terre. */
  private souleve(o: THREE.Vector3) {
    for (const k of this.chutes) {
      if (!k.vivant || !k.dort || k.seule || k.coule) continue;
      const p = k.p[0], loin = Math.hypot(p.x - o.x, p.z - o.z);
      if (loin > 3.4) continue;
      k.reveille();
      const f = 5.6 / (0.8 + loin * 0.5);
      k.pousse(e.set((p.x - o.x) / (loin + 0.1), 0.95, (p.z - o.z) / (loin + 0.1)).multiplyScalar(f), 1, 1);
      k.vrille(b.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(7));
    }
    this.couches = -1;
  }
  /** Le tas a changé : on le refait du plus ancien au plus récent, et chacun saigne une fois là où il s'arrête. */
  private entasse() {
    const la = this.chutes.filter((k) => k.vivant && !k.seule && !k.efface).sort((x, y) => y.age - x.age), max = Math.min(CORPS, this.monde.corps?.() ?? CORPS);
    for (let i = 0; i < la.length - max; i++) la[i].efface = true;
    const n = la.reduce((m, k, i) => (i >= la.length - max && k.dort ? m * 31 + this.chutes.indexOf(k) + 1 : m) | 0, 0);
    if (n === this.couches) return;
    this.couches = n; this.tas.vide();
    for (const k of la) if (!k.efface) {
      k.couche(this.tas);
      if (k.dort && !k.flaque) { k.flaque = true; const p = k.anneau; this.sang.tache(p.x, p.z, 3, 1.25 + Math.random() * 0.75, undefined, 3.5 + Math.random() * 3); }
    }
  }
  private pietine(g: Gros, n: number) {
    const s = this.gros[g.c];
    if (!s.vif) return;
    a.set(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    c.copy(s.p).addScaledVector(a, 0.4);
    const vers = a.clone();
    let rang = 0;
    for (const { chute: k } of this.souffles) {
      if (rang++ % 2 || n < 2) continue;
      // Le premier est écrasé sur place ; l'autre est balayé.
      k.pousse(b.set(vers.x * 1.5, -5, vers.z * 1.5), 0, 1);
      this.sang.tache(k.p[0].x, k.p[0].z, 1, 2 + Math.random() * 0.6, undefined, 0.12);
    }
    this.souffle(c, 7.6, vers);
    this.monde.secoue(n ? 0.34 : 0.2);
    if (n) this.monde.fige(0.035);
    b.copy(s.p).addScaledVector(vers, 1.7); b.y = niveau(b.x, b.z) + 0.05;
    this.poudre(b, 7, 1.6); this.eclat(b, 5);
  }
  private poudre(at: THREE.Vector3, n: number, fort: number) {
    if (at.y < SAND + 1) return;
    for (let i = 0; i < n; i++) { const w = Math.random() * 6.283, r = fort * (0.5 + Math.random() * 0.7); this.monde.fumee.emit(at, [Math.cos(w) * r, 0.25 + Math.random() * 0.5, Math.sin(w) * r], { color: '#6d5c49', size: 0.12, grow: 0.8, opacity: 0.24, life: 0.55 + Math.random() * 0.5, floor: 0 }); }
  }
  private eclat(at: THREE.Vector3, n: number) { this.monde.fumee.spark(at, n, '#ffc27a', 3.2); }
  /** Le treuil l'arrache du sol : il fauche les siens, passe devant celui qui l'a pris, et par-dessus bord. */
  private arrache(par: Camp, g: Gros) {
    const s = this.gros[g.c], { monde } = this;
    if (!s.vif) return;
    const k = this.lache(s, 0.2), de = monde.reperes.buste[g.c].clone(), sens = par ? 1 : -1;
    const cote = par ? Math.sign(de.z) || 1 : Math.sign(monde.reperes.treuil.z) || 1;
    // Pris par moi, il me passe sous le nez avant de plonger ; pris par lui, il file vers son balcon.
    const [p1, p2, p3] = par ? [c.set(de.x + 0.9, de.y + 2.3, de.z), d.set((de.x + 5.6) / 2 + 1, 5.6, cote * 2.6), e.set(5.6, 4.4, cote * 6.2)]
      : [c.set(de.x - 0.5, de.y + 2.6, de.z), d.set(-3.0, 6.3, cote * 1.0), e.set(-5.1, 5.0, cote * 3.3)];
    k.vol = { t: 0, dure: REGLE.arrache, courbe: new THREE.CubicBezierCurve3(de, p1.clone(), p2.clone(), p3.clone()) };
    k.raide = 0;
    k.vrille(a.set(0, cote * sens * 2.2, sens * 3));
    this.envol = { chute: k, c: g.c };
    c.copy(s.p); b.set(sens, 0, cote * 0.4).normalize();
    this.souffle(c, 7.4, b);
    c.y += 0.1; this.poudre(c, 12, 2.4); this.eclat(c, 9);
    monde.secoue(0.75); monde.fige(0.07);
  }
  private fin(gagne: Camp) {
    this.fini = gagne; this.quand = this.t;
    // Ceux qui attendaient derrière la porte des vainqueurs sortent aussi.
    if (!this.monde.regle.camps[gagne].seul) this.hommes[gagne].forEach((s, i) => { if (!s.vif) this.retard.push({ t: 0.3 + i * 0.22, fait: () => { if (this.fini === gagne && !s.vif) s.nait(s.dir * (gagne ? WALL + 0.9 : 7.6), ((i % 3) - 1) * 0.7); } }); });
    // Les vaincus lâchent leur arme.
    for (const s of this.hommes[gagne ? 0 : 1]) if (s.vif) this.retard.push({ t: 0.1 + Math.random() * 0.5, fait: () => {
      if (!s.vif) return;
      const k = this.chute();
      k.part(s.tenue, s.now, s.sq.s, 1, s.grain, s.v, 0); k.seule = true; k.v[14].set(Math.random() - 0.5, 1.5, Math.random() - 0.5);
      s.arme = false;
    } });
  }

  // ------------------------------------------------------------ À chaque image

  update(dt: number) {
    const { monde } = this, { regle, reperes, camera } = monde;
    this.t += dt;
    // La règle les a changés d'homme sans événement (nouvelle partie, essai) : on suit.
    if (this.fini === null) for (const k of regle.camps) for (const h of k.hommes) {
      const s = this.hommes[k.c][h.i];
      if (!s) continue;
      if (h.etat === 'bas') { if (s.vif && !this.retard.length) this.lache(s, 0.3); continue; }
      if (!s.vif || s.fois !== h.fois) {
        lieu(h.x, h.z, ici); s.fois = h.fois;
        // Il vient de derrière sa porte : on ne le voit pas apparaître.
        s.nait(ici.x + (Math.abs(h.x) > 1.1 ? k.dir * 0.95 : 0), ici.z);
      }
      s.la = h.etat === 'la'; s.suit(h.x, h.z, dt);
    }
    for (let i = this.retard.length; i--;) if ((this.retard[i].t -= dt) <= 0) this.retard.splice(i, 1)[0].fait();
    this.souffles.length && this.souffle(c.copy(this.souffles[0].chute.p[0]).setX(c.x - 0.5), 5, null);
    if (this.fini === null && dt > 0) this.duels(dt);
    this.ecartent(dt);
    for (const k of this.hommes) for (const s of k) if (s.vif) this.fini === null ? this.mene(s, dt) : this.apres(s, dt);
    for (const k of regle.camps) this.costaud(k.c, k.gros, dt);
    this.tireur(dt);
    for (const k of this.chutes) { const avant = k.reste; k.pas(dt); if (k.vivant && avant >= 1 && k.reste < 1 && k.roule()) k.reste = 1.6; }
    this.entasse(); this.sang.update(dt);
    if (this.envol) { if (this.envol.chute.vivant) reperes.buste[this.envol.c].copy(this.envol.chute.anneau); if (this.envol.chute.age > 1.2) this.envol = null; }

    // On vise ce qu'on voit, pas ce que pense la règle.
    for (const k of regle.camps) {
      for (const h of k.hommes) { const s = this.hommes[k.c][h.i]; if (s.vif && s.fois === h.fois) reperes.pieds[k.c][h.i].copy(s.p); else lieu(h.x, h.z, reperes.pieds[k.c][h.i]); }
      if (k.gros) { const s = this.gros[k.c]; if (s.vif) reperes.gros[k.c].copy(s.p); else lieu(k.gros.x, k.gros.z, reperes.gros[k.c]); }
    }
    this.foule.vide();
    const oeil = camera.position;
    for (const s of [...this.hommes[0], ...this.hommes[1], ...this.gros]) if (s.vif) this.foule.met(s.tenue, s.now, s.grain, s.sq.s, oeil);
    this.foule.met('servant', this.servant.now, 3, 1, oeil);
    for (const k of this.chutes) if (k.vivant) this.foule.met(k.tenue, k.mats, k.grain, k.s, oeil);
    this.foule.montre();
  }

  /** Qui se bat contre qui : chacun son plus proche, et personne ne frappe au même rythme. */
  private duels(dt: number) {
    for (const s of this.hommes[0]) if (s.foe && (!s.foe.vif || !s.la)) s.foe = null;
    for (const s of this.hommes[1]) if (s.foe && (!s.foe.vif || !s.la)) s.foe = null;
    const loin = (s: Soldat, o: Soldat) => Math.hypot(s.base.x - o.base.x, (s.base.z - o.base.z) * 1.15);
    // Les paires d'abord, de la plus serrée à la plus large ; puis ceux qui restent aident un voisin.
    for (let n = 0; n < 8; n++) {
      let best: [Soldat, Soldat] | null = null, near = 2.7;
      for (const s of this.hommes[0]) if (s.vif && s.la && !s.foe) for (const o of this.hommes[1]) if (o.vif && o.la && !o.foe) { const q = loin(s, o); if (q < near) near = q, best = [s, o]; }
      if (!best) break;
      best[0].foe = best[1]; best[1].foe = best[0];
    }
    for (const k of [0, 1] as const) for (const s of this.hommes[k]) {
      if (!s.vif) continue;
      if (s.la && !s.foe) { let near = 2.6; for (const o of this.hommes[k ? 0 : 1]) if (o.vif && o.la) { const q = loin(s, o); if (q < near) near = q, s.foe = o; } }
      s.repos -= dt;
      const gros = this.gros[k ? 0 : 1], cogne = gros.vif && s.la && Math.hypot(gros.p.x - s.p.x, gros.p.z - s.p.z) < 2.5 && (!s.foe || (s.fois + this.t * 0.3) % 2 < 1);
      const o = cogne ? gros : s.foe;
      if (!o || s.repos > 0 || s.gestes.pris || s.prevu || s.choc > 0.3) continue;
      const q = Math.hypot(o.p.x - s.p.x, o.p.z - s.p.z), portee = PORTEE[s.gestes.arme] + (cogne ? 0.45 : 0);
      if (q > portee + 0.75 || (o !== gros && o.gestes.coup && !o.gestes.mordu)) continue;
      const coups = COUPS[s.gestes.arme], coup = coups[Math.floor(Math.random() * coups.length)];
      s.gestes.frappe(coup, false, 0.9 + Math.random() * 0.3);
      s.repos = 0.3 + Math.random() * 0.95;
      a.copy(o.p).sub(s.p).setY(0).normalize(); s.pas.addScaledVector(a, coup.fente);
      if (o !== gros && o.foe === s) { const r = Math.random(); o.prevu = { t: coup.quand - 0.17, quoi: r < 0.6 ? 'pare' : r < 0.84 ? 'recule' : 'encaisse' }; o.repos = Math.max(o.repos, coup.quand + 0.08 + Math.random() * 0.22); }
    }
  }
  /** Personne dans personne : chacun repousse ses voisins, doucement. */
  private ecartent(dt: number) {
    const tous = [...this.hommes[0], ...this.hommes[1], ...this.gros];
    for (const s of tous) s.pousse.multiplyScalar(Math.exp(-dt * 2.2));
    for (let i = 0; i < tous.length; i++) for (let j = i + 1; j < tous.length; j++) {
      const s = tous[i], o = tous[j];
      if (!s.vif || !o.vif) continue;
      const ri = i > 15 ? 0.62 : 0.34, rj = j > 15 ? 0.62 : 0.34, dx = o.p.x - s.p.x, dz = o.p.z - s.p.z, q = Math.hypot(dx, dz) || 0.01, trop = ri + rj + 0.06 - q;
      if (trop <= 0) continue;
      const f = Math.min(1, dt * 11) * trop, nx = q > 0.02 ? dx / q : 0, nz = q > 0.02 ? dz / q : 1;
      // Le costaud ne s'écarte pour personne.
      const [ki, kj] = i > 15 ? [0, 1] : j > 15 ? [1, 0] : [0.5, 0.5];
      s.pousse.x -= nx * f * ki; s.pousse.z -= nz * f * ki; o.pousse.x += nx * f * kj; o.pousse.z += nz * f * kj;
      s.p.x -= nx * f * ki * 0.5; s.p.z -= nz * f * ki * 0.5; o.p.x += nx * f * kj * 0.5; o.p.z += nz * f * kj * 0.5;
    }
  }
  private mene(s: Soldat, dt: number) {
    const o = s.foe;
    // Sa place, un pas vers celui qu'il affronte, et le recul des coups.
    d.set(0, 0, 0);
    if (o && s.la) {
      a.copy(o.base).sub(s.base).setY(0); const q = a.length() || 1; a.divideScalar(q);
      const veut = Math.max(PORTEE[s.gestes.arme], PORTEE[o.gestes.arme]);
      d.copy(a).multiplyScalar((q - veut) / 2);
      // Ils tournent un peu l'un autour de l'autre.
      const w = 0.16 * Math.sin(s.horloge * 0.7 + s.sq.s * 60); d.x -= a.z * w; d.z += a.x * w;
    }
    s.ecart.lerp(d.clampLength(0, ECART * 0.8), 1 - Math.exp(-dt * 3.5));
    s.pas.multiplyScalar(Math.exp(-dt * 2.6));
    d.copy(s.ecart).add(s.pousse).add(s.pas).clampLength(0, ECART);
    ici.copy(s.base).add(d);
    if (s.prevu && (s.prevu.t -= dt) <= 0) {
      const { quoi } = s.prevu; s.prevu = null;
      if (quoi !== 'encaisse' && !s.gestes.coup) s.gestes.tenir(quoi, 0.13);
      if (quoi === 'recule' && o) { a.copy(s.p).sub(o.p).setY(0).normalize(); s.pas.addScaledVector(a, 0.42); s.repos = Math.max(s.repos, 0.4); }
      s.pare = quoi;
    }
    const mord = s.gestes.pas(dt);
    if (mord && o) this.mord(s);
    if (!s.gestes.coup && !s.prevu && s.repos < 0.35) s.gestes.tenir(s.la || s.v.length() < 0.8 ? 'garde' : 'course', 0.28);
    else if (!s.la && !s.gestes.coup) s.gestes.tenir(s.v.length() < 0.8 ? 'garde' : 'course', 0.28);
    const gros = this.gros[s.camp ? 0 : 1], face = s.la ? (o ? o.p : gros.vif ? gros.p : b.copy(s.p).setX(s.p.x - s.dir * 3)) : s.v.length() < 0.8 ? b.copy(s.p).setX(s.p.x - s.dir * 3) : null;
    s.bouge(dt, ici, face && c.copy(face), s.la ? 3.2 : 5.4);
  }
  /** Le fer arrive : contre un fer, contre un homme, ou contre la fonte du costaud. */
  private mord(s: Soldat) {
    const o = s.foe!, q = Math.hypot(o.p.x - s.p.x, o.p.z - s.p.z), gros = this.gros[s.camp ? 0 : 1];
    a.copy(o.p).sub(s.p).setY(0).normalize();
    if (gros.vif && Math.hypot(gros.p.x - s.p.x, gros.p.z - s.p.z) < 2.2) { b.copy(gros.p).sub(s.p).setY(0).normalize(); this.eclat(c.copy(gros.p).addScaledVector(b, -0.6).setY(s.p.y + 1.4), 4); return; }
    if (q > PORTEE[s.gestes.arme] + 0.6 || !o.vif) return;
    if (o.pare === 'pare') { this.eclat(c.copy(o.p).addScaledVector(a, -0.45).setY(o.p.y + 1.42), 3); o.choc = Math.max(o.choc, 0.35); o.v.addScaledVector(a, 0.7); }
    else if (o.pare === 'encaisse') { o.choc = 0.85; o.v.addScaledVector(a, 1.3); this.monde.fumee.emit(c.copy(o.p).setY(o.p.y + 1.2), [a.x, 0.4, a.z], { color: o.camp ? '#8d8a78' : '#4a423a', size: 0.08, grow: 0.6, opacity: 0.3, life: 0.4 }); }
  }

  /** C'est fini : les uns foncent les bras levés, les autres reculent, puis se sauvent. */
  private apres(s: Soldat, dt: number) {
    const gagne = s.camp === this.fini, i = this.hommes[s.camp].indexOf(s);
    s.file.set(0, 0, 0); s.repos = 1; s.gestes.pas(dt);
    s.pousse.clampLength(0, 0.6);
    if (gagne) {
      const but = -s.dir * (sol(1.18) - 1.2 - (i % 4) * 0.75);
      ici.set(s.camp ? Math.max(but, -9.6) : but, 0, clamp(s.p.z, -2.6, 2.6) * 0.6 + ((i * 0.618) % 1 - 0.5) * 2.2).add(s.pousse);
      s.gestes.tenir('gagne', 0.35);
      // Les bras pompent.
      s.gestes.ici[1] = 1.8 + 0.12 * Math.abs(Math.sin(s.horloge * 6.5 + i));
      if (s.gestes.ici[13] > 0.5 && s.gestes.ici[12] < 0.5) s.gestes.ici[10] = 1.74 + 0.12 * Math.abs(Math.sin(s.horloge * 6.5 + i + 1.3));
      s.bouge(dt, ici, null, 3.4 + (i % 3) * 0.4);
    } else {
      // Il recule face à l'ennemi, puis il tourne le dos.
      const fuit = this.t - this.quand > 1.5 + (i % 4) * 0.3;
      ici.set(s.dir * (fuit ? WALL + 1.1 : Math.max(Math.abs(s.p.x), 0) + 1.4), 0, fuit ? clamp(s.p.z, -1.2, 1.2) : s.p.z).add(s.pousse);
      if (!fuit && s.p.x * s.dir < 0) ici.x = s.p.x + s.dir * 1.4;
      s.gestes.tenir('recule', 0.3);
      s.bouge(dt, ici, fuit ? null : c.copy(s.p).setX(s.p.x - s.dir * 3), fuit ? 4.2 : 1.5);
      if (Math.abs(s.p.x) > WALL + 0.9) s.vif = false, s.fois = this.monde.regle.camps[s.camp].hommes[i]?.fois ?? s.fois;
    }
  }
  private costaud(k: Camp, g: Gros | null, dt: number) {
    const s = this.gros[k], { monde } = this, { buste } = monde.reperes;
    if (!g) { if (s.vif) s.vif = false; if (!this.envol || this.envol.c !== k) lieu(monde.regle.front, 0, buste[k]).y += M * 1.2; return; }
    if (!s.vif) { lieu(g.x, g.z, a); s.nait(a.x + (g.arrive ? 0 : s.dir * 1.5), a.z); }
    s.suit(g.x, g.z, dt);
    ici.copy(s.base);
    a.set(-s.dir, 0, 0);
    let face: THREE.Vector3 | null = c.copy(s.p).setX(s.p.x - s.dir * 4), tremble = 0.6;
    if (g.pris) {
      // Le câble le tire par la poitrine : il se cabre, il cède, il se cabre encore, de plus en plus près.
      const lien = monde.regle.camps[k ? 0 : 1].grappin, u = lien.etat === 'tient' ? clamp(lien.t / lien.dure, 0, 1) : 0, coup = Math.sin(this.t * 13) * 0.5 + Math.sin(this.t * 7.3) * 0.5;
      ici.x -= s.dir * (0.15 + 0.4 * u + 0.12 * coup);
      s.gestes.tenir('pare', 0.16);
      s.choc = 0.25 + 0.3 * u * (0.5 + 0.5 * coup);
      tremble = 3 + 5 * u;
      if (Math.random() < dt * 5) this.poudre(b.copy(s.p).setY(s.sol + 0.04), 1, 1);
      if (dt > 0) s.v.x += -s.dir * coup * 4 * dt;
    } else if (g.arrive && this.fini === null) {
      // Le coup se prépare avant : il tombe pile quand la règle le dit.
      const coup = COUPS[s.gestes.arme][0], vite = 1.25, avant = coup.quand * vite;
      if (!s.gestes.coup && g.t > REGLE.pietine - avant && g.t < REGLE.pietine) s.gestes.frappe(coup, false, vite);
      else if (!s.gestes.coup) s.gestes.tenir('garde', 0.3);
      ici.addScaledVector(a, 0.15);
    } else if (this.fini === k) { s.gestes.tenir('gagne', 0.6); ici.copy(s.p).addScaledVector(a, 0.8); s.file.set(0, 0, 0); }
    else if (this.fini !== null) { s.gestes.tenir('recule', 0.5); s.file.set(0, 0, 0); }
    else { s.gestes.tenir('course', 0.3); face = s.v.length() > 0.8 ? null : face; }
    s.gestes.pas(dt);
    s.bouge(dt, ici, face && d.copy(face), 4, tremble);
    // Chaque pas pèse.
    for (const i of [0, 1] as const) {
      const f = s.sq.feet[i];
      if (f.t >= 1 && s.pieds[i] < 1 && s.v.length() > 0.7) { monde.secoue(0.1); this.poudre(b.copy(f.p).setY(f.p.y + 0.04), 3, 0.9); }
      s.pieds[i] = f.t;
    }
    if (!this.envol || this.envol.c !== k) buste[k].fromArray(ANNEAU).applyMatrix4(s.now[AT.torso]);
    // La cheminée du chaudronnier fume.
    if (!k && (this.fumeur -= dt) < 0) { this.fumeur = 0.16; monde.fumee.emit(b.set(-0.155, 0.8, -0.3).applyMatrix4(s.now[AT.torso]), [0, 0.8, 0], { color: '#2a2420', size: 0.1, grow: 0.45, opacity: 0.34, life: 1.1 }); }
  }

  /** Le tireur d'en face : assis bas derrière ses tubes, il suit sa cible du corps. */
  private tireur(dt: number) {
    const s = this.servant, { sq } = s, k = this.monde.regle.camps[1], vu = k.robot.homme;
    if (!s.vif) { s.nait(FOE_GUN.x + 0.62, 0, SOL_BALCON); s.gestes.arme = 'sabre'; }
    const cible = vu && this.hommes[0][vu.i]?.vif ? this.hommes[0][vu.i].p : a.set(-4, 0, 0);
    const cap = Math.atan2(cible.x - FOE_GUN.x, cible.z - FOE_GUN.z);
    this.visee += tourne(this.visee, cap) * (1 - Math.exp(-dt * 5));
    b.set(Math.sin(this.visee), 0, Math.cos(this.visee));
    const recul = k.tire ? Math.random() * 0.02 : 0;
    sq.pos.copy(FOE_GUN).addScaledVector(b, -0.66 - recul).setY(SOL_BALCON);
    sq.vel.set(0, 0, 0); sq.yaw = this.visee; sq.crouch = 0.72; sq.lean = 0.2 + recul * 2; sq.stance = 1.7; sq.twist = 0;
    sq.look = e.copy(cible).setY(1.2);
    c.set(b.z, 0, -b.x);
    for (const i of [0, 1] as const) sq.grab(i, 'poignees', d.copy(FOE_GUN).addScaledVector(b, -0.36 - recul).addScaledVector(c, i ? -0.13 : 0.13).setY(FOE_GUN.y + 0.1), a.copy(b).multiplyScalar(-1).setY(-0.25), Y);
    sq.place = (_i, p) => { p.y = SOL_BALCON; return true; };
    if (dt > 0) sq.update(dt);
    s.arme = false; s.habille(0);
  }
}
const SOL_BALCON = 5.0;
