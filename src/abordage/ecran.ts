import './ecran.css';
import { Cartes } from './ecran-cartes';
import { Front } from './ecran-front';
import { Prises } from './ecran-grappin';
import { Mot } from './ecran-mot';
import { allumer, faire, projeter, type Point } from './ecran-outils';
import { surRefus } from './ecran-refus';
import { Mire } from './ecran-viseur';
import type { Monde, Morceau } from './monde';
import { fut } from './plan';
import type { Evenement } from './regle';

/** Ce qui passe devant quand deux choses arrivent ensemble. */
const RANG = { boum: 1, vide: 2, chaud: 2, costaud: 3, pris: 4, porte: 5, cercle: 7 };

/**
 * Tout ce qui se pose par-dessus l'image. Cinq questions, une réponse chacune, toujours au même endroit :
 * qui gagne (la réglette), puis-je tirer (l'arc du viseur), puis-je lancer (le laiton du grappin), ai-je touché (les marques), suis-je en danger (le bord de l'image).
 */
export class Ecran implements Morceau {
  private vue = { w: innerWidth, h: innerHeight };
  private jeu = faire('jeu');
  private front = new Front();
  private mire: Mire;
  private prises: Prises;
  private mot = new Mot(this.vue);
  private cartes: Cartes;
  private avant = 0;
  /** Secondes avant l'écran de fin. */
  private attend = 0;
  private bilan = { couches: 0, arraches: 0 };
  /** Combien de fois on a déjà expliqué le costaud, et la surchauffe : deux fois suffisent. */
  private vus = { costaud: 0, chaud: 0, tinte: 0 };
  private lieuBoum: Point = { x: 0, y: 0 };
  private pile = false;
  /** Quand l'un des deux est seul : combien de temps il doit encore tenir. */
  private delai = faire('delai');
  private lu = '';

  constructor(private monde: Monde) {
    const { ecran } = monde;
    this.mire = new Mire(monde);
    this.prises = new Prises(monde, this.vue);
    this.cartes = new Cartes((moi, eux) => monde.lance([moi, eux]));
    const { prises, front, mot, mire, jeu } = this;
    jeu.append(front.voile, prises.proie, prises.pris, prises.cercle, prises.plaque, mire.root, front.root, this.delai, mot.root, prises.bouton);
    jeu.hidden = mire.root.hidden = true;
    ecran.append(jeu, this.cartes.root);
    new ResizeObserver(() => this.taille()).observe(ecran);
    this.taille();
    surRefus(monde, () => { prises.refuse(); if (monde.viseur.doigt) mot.dis('Il revient', 'mat', RANG.vide, this.dessus, 0.8); });
  }
  private taille() {
    this.vue.w = this.monde.ecran.clientWidth || innerWidth; this.vue.h = this.monde.ecran.clientHeight || innerHeight;
    this.front.mesure();
  }
  // Où se posent les mots.
  private at: Point = { x: 0, y: 0 };
  private dessus = () => { const { sousTreuil } = this.prises; this.at.x = sousTreuil.x; this.at.y = sousTreuil.y - (this.monde.viseur.doigt ? 6 : 10); return this.at; };
  private cercle = () => { const { centre } = this.prises; this.at.x = centre.x; this.at.y = centre.y - (this.vue.w >= 1700 ? 106 : 80); return this.at; };
  private sousMire = () => { const { viseur } = this.monde; this.at.x = viseur.x; this.at.y = viseur.y + (viseur.doigt ? -78 : 84); return this.at; };
  private auBoum = () => this.lieuBoum;

  /** Le décor est prêt : on peut demander au joueur. */
  prepare() { allumer(this.monde.ecran, 'doigt', this.monde.viseur.doigt); if (this.monde.cartes && !this.monde.auto) this.cartes.ouvre(); }
  quitte() { this.jeu.hidden = true; }
  neuf() {
    this.cartes.ferme();
    this.jeu.hidden = false;
    this.bilan.couches = this.bilan.arraches = this.attend = 0;
    this.pile = false;
    this.front.nomme(this.monde.noms); this.front.neuf(); this.prises.neuf(); this.mot.tais();
    this.taille();
    const [a, b] = this.monde.regle.camps;
    if (a.seul || b.seul) this.mot.dis(a.seul ? (b.seul ? 'Personne à bord : tire sur sa porte' : 'Tu es seul : tiens ta porte !') : 'Il est seul : enfonce sa porte !', a.seul && !b.seul ? 'mal' : 'bon', RANG.porte, null, 2.6);
  }

  entend(e: Evenement) {
    const { mire, mot, prises, front, monde, bilan, vus } = this, moi = 'c' in e && e.c === 0;
    switch (e.quoi) {
      case 'balle': if (moi) { mire.tire(); if (e.cible?.quoi === 'porte') mire.porte(false); } break;
      case 'touche': if (moi) mire.porte(false); break;
      case 'tombe':
        if (e.h.c === 1 && (e.comment === 'balle' || e.comment === 'souffle')) { bilan.couches++; mire.porte(true); }
        break;
      case 'tinte':
        if (!moi) break;
        mire.tinte(); prises.sonne();
        if (!mot.occupe || prises.parlant) prises.invite(0.9);
        break;
      case 'boum': {
        projeter(monde, fut(e.b.c, e.b.cote), 2.6, this.vue, 40, this.lieuBoum);
        if (moi) { if (e.n > 1) mot.dis(`×${e.n}`, 'bon', RANG.boum, this.auBoum, 0.9); }
        else if (e.n) front.encaisse(0.35);
        break;
      }
      case 'costaud':
        if (!moi && vus.costaud < 2 && mot.occupe <= RANG.costaud) { mot.tais(RANG.costaud); if (prises.invite(2.4)) { vus.costaud++; prises.annonce(); } }
        break;
      case 'surchauffe': if (moi && vus.chaud < 2) { vus.chaud++; mot.dis('Trop chaud !', 'mal', RANG.chaud, this.sousMire); } break;
      case 'vide': if (moi) { prises.refuse(); mot.dis('Rien à accrocher', 'mat', RANG.vide, this.dessus); } break;
      case 'lance': if (moi) mot.tais(RANG.costaud); break;
      case 'mord':
        if (!moi) mot.dis('Ton costaud est pris !', 'mal', RANG.pris);
        break;
      case 'arrache':
        if (moi) { bilan.arraches++; prises.finit(true); mot.dis('Arraché !', 'bon', RANG.cercle, this.cercle); }
        else { front.encaisse(0.6); front.cogne(); }
        break;
      case 'rate': if (moi) { prises.finit(false); mot.dis('Raté', 'mat', RANG.cercle, this.cercle, 0.8); } break;
      case 'fin': this.attend = 1.3; mot.tais(); break;
    }
    if (mot.occupe) prises.tait();
  }

  update() {
    const { monde, mot, prises, front, mire } = this, { regle, temps } = monde;
    // L'heure du joueur : un arrêt sur image ne fige pas les mots.
    const dt = Math.min(0.1, temps - this.avant);
    this.avant = temps;
    allumer(monde.ecran, 'doigt', monde.viseur.doigt);
    if (!monde.joue) return;
    const actif = regle.fini === null;
    mire.update(dt, actif);
    const cede = front.update(dt, regle.front, temps);
    if (actif && cede !== null) { mot.dis(cede ? 'Sa porte cède !' : 'Ta porte cède !', cede ? 'bon' : 'mal', RANG.porte); prises.tait(); }
    // Le délai, sous la réglette.
    const { tenir, tenant } = regle, dit = tenir === null || !actif || mot.occupe === RANG.porte ? '' : `${tenant!.c ? 'Plus que' : 'Tiens'} ${Math.ceil(tenir)} s`;
    if (dit !== this.lu) { this.delai.textContent = this.lu = dit; this.delai.hidden = !dit; allumer(this.delai, 'presse', tenir !== null && tenir < 10); }
    const pile = prises.update(dt, actif);
    if (pile && !this.pile) mot.dis('Tire !', 'vif', RANG.cercle, this.cercle, 1);
    this.pile = pile;
    mot.update(dt);
    if (this.attend > 0 && (this.attend -= dt) <= 0) { this.jeu.hidden = true; if (monde.cartes) this.cartes.finis(regle.fini === 0, this.bilan.couches, this.bilan.arraches, regle.tenir === 0); }
  }
}
