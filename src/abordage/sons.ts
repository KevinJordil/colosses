import * as THREE from 'three';
import type { Bank } from '../audio/bank';
import { gainOf, MIX, type ShotId } from '../audio/mix';
import { Loop, Mixer } from '../audio/mixer';
import { volume } from '../audio/volume';
import { surRefus } from './ecran-refus';
import type { Monde, Morceau } from './monde';
import { fut, lieu } from './plan';
import { REGLE, type Evenement } from './regle';
import { Banque } from './sons-banque';

const mele = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, Math.max(0, k));
const hasard = (a: number, b: number) => a + (b - a) * Math.random();
const p = new THREE.Vector3();
interface Facon { /** Où, dans le monde : ça ne règle que gauche et droite. */ la?: THREE.Vector3 | null; /** Ou directement, de −1 à 1. */ cote?: number; force?: number; vite?: number; apres?: number }

/**
 * Ce qu'on entend. Il écoute et ne décide de rien ; une panne le fait taire sans arrêter le jeu.
 * Chaque chose à savoir a son bruit à elle : la chair est mate, le costaud sonne, le treuil cliquette de plus en plus haut et CLAQUE quand il est prêt.
 */
export class Sons implements Morceau {
  /** La sienne, quand le jeu ne prête pas ses sons. */
  readonly banque: Banque | null;
  table: Mixer | null = null;
  pannes = 0;
  private boucles!: Record<'fond' | 'chauffe' | 'vapeur' | 'cable' | 'racle', Loop>;
  private avant = 0;
  // Secondes avant le prochain bruit de chaque sorte.
  private dans = { cliquet: 0, tic: 0, coup: 0, botte: 0, cri: 1, pas: [0, 0], alarme: 0, sec: 0, chaine: 3 };
  private top = false;
  private lui = 0;
  private seuil: 0 | 1 | -1 = -1;

  constructor(private monde: Monde) {
    this.banque = monde.son ? null : new Banque();
    if (this.banque) this.seul();
    volume.watch(() => this.niveaux());
    monde.ecran.addEventListener('click', (e) => { const b = e.target instanceof Element && e.target.closest('button'); if (b && !b.matches('.croc')) this.joue(b.matches('.gros') ? 'levier' : 'clic'); }, true);
    surRefus(monde, () => this.non());
  }
  /** Page d'essai : notre propre sortie, réveillée au premier geste. */
  private seul() {
    const reveille = () => {
      try {
        if (!this.table) this.ouvre(new AudioContext({ latencyHint: 'interactive' }), this.banque!.guichet);
        const { ctx } = this.table!;
        if (ctx instanceof AudioContext && ctx.state !== 'running' && !document.hidden) void ctx.resume().catch(() => {});
      } catch { /* pas de son sur cette machine : on joue sans */ }
    };
    // Rien ne sort avant le premier geste : c'est le navigateur qui l'exige.
    for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(type, reveille, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      const ctx = this.table?.ctx;
      if (ctx instanceof AudioContext) void (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
    });
  }

  /** Branche la table sur ce contexte ; hors ligne aussi, c'est comme ça qu'on mesure. */
  ouvre(ctx: BaseAudioContext, bank: Bank) {
    const t = (this.table = new Mixer(ctx, bank));
    this.boucles = { fond: new Loop(t, t.bus('pont'), 0.5), chauffe: new Loop(t, t.bus('action'), 0.08), vapeur: new Loop(t, t.bus('action'), 0.12), cable: new Loop(t, t.bus('action'), 0.05), racle: new Loop(t, t.bus('action'), 0.06) };
    this.niveaux();
  }
  private niveaux() { this.table?.level(volume.muted ? 0 : volume.get()); this.table?.sounds(volume.noise()); }
  private get vivant() { const c = this.table?.ctx; return !!c && this.pannes < 5 && (c.state === 'running' || !(c instanceof AudioContext)); }
  private essaie(f: () => void) { if (!this.vivant) return; try { f(); } catch (e) { if (++this.pannes === 5) console.warn('Son coupé :', e); } }

  /** Joue un son. La table compte en mètres : on la place exprès sur le côté, et on lui rend la force que cette distance lui prend. */
  joue(id: ShotId, { la = null, cote = la ? this.cote(la) : 0, force = 1, vite = 1, apres = 0 }: Facon = {}) {
    this.essaie(() => {
      const c = Math.min(0.55, Math.max(-0.55, cote * 0.55)), { far } = MIX[id], s = (22 * Math.abs(c)) / (0.8 - Math.abs(c));
      const at = far && s > 0.5 ? { x: Math.sign(c) * s, y: 0, z: 0 } : null;
      this.table!.play(id, { at, gain: force * (at ? 1 + (s / far) ** 2 : 1), rate: vite, delay: apres });
    });
  }
  /** De −1 à gauche de l'image à 1 à droite. */
  private cote(at: THREE.Vector3) { p.copy(at).project(this.monde.camera); return p.z > 1 ? 0 : p.x; }

  neuf() {
    const son = this.monde.son?.();
    if (son && this.table?.ctx !== son.ctx) this.ouvre(son.ctx, son.bank);
    Object.assign(this.dans, { cliquet: 0, tic: 0, coup: 0.5, botte: 0, cri: 0.6, pas: [0, 0], alarme: 0, sec: 0, chaine: 3 });
    this.top = false; this.lui = 0; this.seuil = -1;
    this.essaie(() => this.table!.clear());
    this.joue('cloche', { force: 0.8 });
  }
  /** Non : un coup sourd, le même pour « rien à accrocher » et « il remonte ». */
  private non() { this.joue('massif', { cote: 0.5, force: 0.55, vite: 0.62 }); }

  quitte() { this.essaie(() => { for (const b of Object.values(this.boucles)) b.stop(); this.table!.clear(); }); }

  entend(e: Evenement) {
    const { monde } = this, { buste, treuil } = monde.reperes, moi = 'c' in e && e.c === 0;
    const place = (h: { x: number; z: number }) => lieu(h.x, h.z);
    const droite = treuil.lengthSq() ? treuil : null, d = droite ? { la: droite } : { cote: 0.7 };
    switch (e.quoi) {
      case 'balle':
        if (moi && e.cible?.quoi === 'porte' && this.lui % 3 === 0) this.joue('impact', { cote: 0, force: 0.8, vite: 0.8 });
        if (moi) this.joue('balle', { force: 1.1, vite: 0.88 + 0.2 * monde.regle.camps[0].chaud });
        // La sienne tire au même tic : on l'entend par trois, plus loin, plus grave.
        else if (this.lui++ % 4 === 0) this.joue('rafale', { force: 0.3, vite: 0.74, apres: 0.03 });
        break;
      case 'touche': if (moi) this.joue('cogne', { la: place(e.h), force: 0.95, vite: 1.35 }); break;
      case 'tombe':
        if (e.comment === 'balle') { this.joue('ruade', { la: place(e.h), force: e.h.c ? 0.95 : 0.4, vite: 1.05 }); if (e.h.c) this.joue('rivet', { la: place(e.h), force: 0.55, vite: 0.8 }); }
        this.joue('tombe', { la: place(e.h), force: e.h.c ? 0.6 : 0.35, vite: hasard(0.95, 1.1), apres: 0.12 });
        break;
      case 'tinte': if (moi) { this.joue('impact', { la: place(e.g), force: 1.5, vite: 1.75 }); if (Math.random() < 0.4) this.joue('bribe', { la: place(e.g), force: 1.6, vite: 1.5, apres: 0.05 }); } break;
      case 'boum': { const la = fut(e.b.c, e.b.cote); this.joue('explosion', { la, force: moi ? 0.9 : 0.75 }); this.joue('tole', { la, force: 0.7, vite: 0.8, apres: 0.18 }); break; }
      case 'costaud': this.joue('cri', { la: buste[e.c], force: e.c ? 1.9 : 1, vite: 0.6 }); if (e.c) this.joue('massif', { force: 0.8, vite: 0.85 }); break;
      case 'pietine': this.joue('retombee', { la: place(e.g), force: e.n ? 0.5 : 0.28, vite: 1.1 }); break;
      case 'surchauffe': this.joue(moi ? 'casse' : 'trempe', { force: moi ? 0.75 : 0.22, vite: moi ? 1.35 : 0.8 }); if (moi) this.joue('trempe', { force: 1 }); break;
      case 'froid': if (moi) { this.joue('verrou', { force: 1.6, vite: 1.15 }); } break;
      case 'vide': if (moi) this.non(); break;
      case 'lance': this.joue('tir_harpon', { ...(moi ? d : { cote: 0 }), force: moi ? 0.95 : 0.4, vite: moi ? 1 : 0.85 }); if (moi) this.joue('grappin', { cote: 0.3, force: 0.8, vite: 1.25, apres: 0.05 }); break;
      case 'mord': this.joue('morsure', { la: buste[moi ? 1 : 0], force: moi ? 1.1 : 0.8 }); if (!moi) this.joue('cable_casse', { la: buste[0], force: 0.5, vite: 0.8 }); break;
      case 'arrache': this.joue('coup', { la: buste[moi ? 1 : 0], force: moi ? 1 : 0.7 }); this.joue('arrache', { force: moi ? 1 : 0.55, vite: 1.25 }); this.joue('cri', { la: buste[moi ? 1 : 0], force: moi ? 1.8 : 1, vite: 0.75, apres: 0.12 }); break;
      case 'rate': this.joue('massif', { ...(moi ? { la: buste[1] } : { la: buste[0] }), force: moi ? 0.95 : 0.4, vite: 0.8 }); if (moi) this.joue('cable_casse', { force: 0.4, vite: 0.9, apres: 0.04 }); break;
      // CLAC : le crochet est rentré dans son logement.
      case 'revenu': if (moi) { this.joue('verrou', { force: 1.5 }); this.joue('rivet', { ...d, force: 1.5, vite: 0.95 }); this.joue('coup', { ...d, force: 0.4, vite: 1.5 }); } break;
      case 'fin':
        if (!e.tenu) this.joue('ecroulement', { force: e.gagne ? 0.65 : 0.9, vite: e.gagne ? 0.8 : 1.05 });
        if (e.gagne) { this.joue('corne', { force: 1, vite: 0.82, apres: 0.55 }); this.joue('grincement', { force: 0.35, vite: 0.8, apres: 0.3 }); }
        else { this.joue('cloche', { force: 1.3, apres: 0.45 }); for (let i = 0; i < 7; i++) this.joue('cri', { cote: hasard(-1, 1), force: 1.4, vite: hasard(0.9, 1.25), apres: 0.5 + 0.28 * i }); }
        break;
    }
  }

  update() {
    const { monde } = this, dt = Math.min(0.1, monde.temps - this.avant);
    this.avant = monde.temps;
    this.essaie(() => { this.banque?.veille(); this.tient(dt); });
  }
  /** Ce qui dure, et ce qui revient. */
  private tient(dt: number) {
    const { monde, dans, boucles } = this, { regle, reperes } = monde, actif = monde.joue && regle.fini === null, [a, b] = regle.camps;
    const { chaud, bloque, grappin: g } = a;
    boucles.fond.set('pont', gainOf(-12), 1, dt);
    // La pression monte dans les tubes avant de lâcher, puis la vapeur sort tant que c'est bloqué.
    boucles.chauffe.set('chauffe', actif && !bloque && chaud > 0.55 ? gainOf(-5) * ((chaud - 0.55) / 0.45) : 0, 0.8 + 0.9 * chaud, dt);
    boucles.vapeur.set('vapeur', actif && bloque ? gainOf(-6) * (0.25 + 0.75 * chaud) : 0, 0.85 + 0.35 * chaud, dt);
    boucles.cable.set('tension', actif && g.etat === 'tient' ? gainOf(-3) : 0, 0.85 + 0.7 * (g.dure ? g.t / g.dure : 0), dt);
    // Le crochet racle la tôle tant qu'il est par terre.
    const traine = g.etat === 'remonte' ? g.t / g.dure : 0;
    boucles.racle.set('racle', actif && traine > 0.1 && traine < 0.74 ? gainOf(-4) : 0, 0.85 + 0.3 * traine, dt);
    if (!actif) return;
    // La gâchette sèche.
    if (a.gachette && bloque && (dans.sec -= dt) <= 0) { dans.sec = 0.3; this.joue('clic', { force: 1.6, vite: 0.8 }); }

    // Le treuil : le cliquet accélère et monte jusqu'au CLAC.
    if (g.etat === 'remonte') {
      const k = g.t / g.dure;
      if ((dans.cliquet -= dt) <= 0) { dans.cliquet = mele(0.25, 0.075, k); this.joue('treuil', { ...(reperes.treuil.lengthSq() ? { la: reperes.treuil } : { cote: 0.7 }), force: mele(0.9, 1.7, k), vite: mele(0.8, 1.45, k) }); }
    } else dans.cliquet = 0;
    // Le cercle : des tics de plus en plus serrés, puis un coup franc quand il faut cliquer.
    if (g.etat === 'tient') {
      const reste = g.dure - g.t, k = g.t / (g.dure - REGLE.pile);
      if (reste < REGLE.pile) { if (!this.top) { this.top = true; this.joue('rail', { force: 1.25, vite: 1.5 }); } }
      else if ((dans.tic -= dt) <= 0) { dans.tic = mele(0.2, 0.06, k); this.joue('cran', { force: 4, vite: mele(0.8, 1.5, k) }); }
    } else { this.top = false; dans.tic = 0; }

    // La mêlée, en fond, selon combien ils sont au front.
    let la = 0, vient = 0;
    for (const k of regle.camps) for (const h of k.hommes) if (h.etat === 'la') la++; else if (h.etat === 'vient') vient++;
    const x = () => Math.random() * 1.4 - 0.7;
    if (la > 1 && (dans.coup -= dt) <= 0) { dans.coup = hasard(0.6, 1.4) * (2.6 / (la + 1)); this.joue('cogne', { cote: x(), force: hasard(0.16, 0.34), vite: hasard(0.8, 1.05) }); }
    if (vient && (dans.botte -= dt) <= 0) { dans.botte = hasard(0.7, 1.3) * (0.5 / Math.sqrt(vient)); this.joue('botte', { cote: x(), force: hasard(0.35, 0.7), vite: hasard(0.9, 1.1) }); }
    if (la > 2 && (dans.cri -= dt) <= 0) { dans.cri = hasard(1, 2.4) * (8 / (la + 3)); this.joue('cri', { cote: x(), force: hasard(0.35, 0.65), vite: hasard(0.88, 1.15) }); }
    if ((dans.chaine -= dt) <= 0) { dans.chaine = hasard(4, 8); this.joue('chaine', { cote: Math.random() < 0.5 ? -0.9 : 0.9, force: 0.6, vite: hasard(0.8, 1.1) }); }
    // Le pas du costaud : lourd, on le sent venir.
    for (const k of [a, b]) if (k.gros && !k.gros.arrive && !k.gros.pris && (dans.pas[k.c] -= dt) <= 0) { dans.pas[k.c] = 0.52; this.joue('pas', { la: reperes.buste[k.c], force: k.c ? 0.75 : 0.45, vite: 1.12 }); }

    // Une porte cède. La mienne : la corne, encore et encore. La sienne : la cloche, une fois.
    const f = regle.front, seuil = Math.abs(f) > 0.65 ? (f < 0 ? 0 : 1) : Math.abs(f) < 0.55 ? -1 : this.seuil;
    if (seuil !== this.seuil) { this.seuil = seuil; dans.alarme = 0; if (seuil === 1) this.joue('cloche', { force: 0.9, vite: 1.1 }); }
    if (seuil === 0 && (dans.alarme -= dt) <= 0) { dans.alarme = 3.05; this.joue('alarme', { force: 2.4, vite: f < -0.85 ? 1.15 : 1 }); }
  }
}
