import * as THREE from 'three';
import type { Monde, Morceau } from './monde';
import { DOOR, EYE, FOE_GUN, fut, lieu, M, niveau, WALL } from './plan';
import { Arme } from './poste-arme';
import { Feux, type Touche } from './poste-feux';
import { formes } from './poste-formes';
import { Lance } from './poste-lance';
import { Monstre } from './poste-monstre';
import { Cables, Treuil } from './poste-treuil';
import type { Camp, Cible, Evenement } from './regle';
import { viser } from './visee';

// Le poste : ma sulfateuse, le grappin et son treuil, ceux d'en face, les balles et les éclats.
// La mienne, je la porte : elle suit mon regard.

const any = (n: number) => (Math.random() - 0.5) * n;
const [a, b, c] = Array.from({ length: 3 }, () => new THREE.Vector3()), ndc = new THREE.Vector2();

export class Poste implements Morceau {
  private armes: [Monstre, Arme]; private lance: Lance; private treuil: Treuil;
  private feux: Feux; private cables: Cables;
  private phare = new THREE.PointLight('#ffb765', 0, 1.6, 2);
  /** Les tubes rouges éclairent la boîte et le bouclier. */
  private fournaise = new THREE.PointLight('#ff3c0c', 0, 2.2, 1.6);
  /** Ce que vise chaque arme. */
  private but: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private vapeur: [number, number] = [0, 0]; private jet: [number, number] = [0, 0]; private rayon = new THREE.Raycaster();
  /** Quand il joue seul, le viseur ne bouge pas : l'arme suit ses balles. */
  constructor(private monde: Monde) {
    const { scene, fumee } = monde, f = formes();
    this.cables = new Cables(f, EYE);
    this.armes = [new Monstre(), new Arme(f)];
    this.lance = new Lance(f, fumee, this.cables); this.treuil = new Treuil(f, fumee, this.cables, true);
    this.feux = new Feux(scene, f, fumee, EYE);
    const lui = this.armes[1].root; lui.position.copy(FOE_GUN); lui.scale.setScalar(1.15); this.armes[1].pose(-Math.PI / 2, -0.35);
    // Le sien est à sa droite, donc à ma gauche ; le mât posé sur le plancher du balcon.
    a.copy(FOE_GUN).add(b.set(0.05, 0.78, -2.35)); this.treuil.place(a, -Math.PI / 2, 1.5, b.copy(a).add(c.set(-0.3, -3.5, 0)));
    scene.add(this.cables.mesh, this.phare, this.fournaise, ...this.armes.map((o) => o.root), this.lance.crochet, this.treuil.root, this.treuil.crochet);
    this.armes[0].bride.add(this.lance.root);
    monde.reperes.bouches[0] = new THREE.Vector3();
    this.cadre(); this.neuf();
  }
  neuf() { this.lance.neuf(); this.treuil.neuf(); this.feux.neuf(); this.but[0].set(4, 0, 0); this.but[1].set(-3, 0.8, 0); }

  /** L'image a changé de forme : elle s'éloigne un peu sur un téléphone, pour garder les deux mains dans l'image. */
  private cadre() {
    const { camera } = this.monde, etroit = THREE.MathUtils.clamp((1.35 - camera.aspect) / 0.75, 0, 1);
    this.armes[0].place.set(0.02 * (1 - etroit), -0.83 - 0.5 * etroit, 0.86 + 0.78 * etroit);
    // Le crochet revient par le bas de l'image, sous son tube.
    this.lance.place(a.set(0.55, -1.5, -1.3).applyQuaternion(camera.quaternion).add(camera.position), b.set(-5, 0, 0.9 - 0.4 * etroit));
  }

  entend(e: Evenement) {
    const { monde } = this, treuils = [this.lance, this.treuil];
    if (e.quoi === 'balle') this.balle(e.c, e.cible);
    else if (e.quoi === 'boum') { this.feux.boum(fut(e.b.c, e.b.cote, a)); monde.secoue(1); monde.fige(0.05); }
    else if (e.quoi === 'lance') { treuils[e.c].part(); if (!e.c) monde.secoue(0.6); }
    else if (e.quoi === 'mord') { treuils[e.c].mord(); monde.secoue(e.c ? 0.12 : 0.25); }
    else if (e.quoi === 'arrache') { treuils[e.c].arrache(); monde.secoue(0.9); monde.fige(0.09); }
    else if (e.quoi === 'revenu') treuils[e.c].clac();
    else if (e.quoi === 'surchauffe') { this.jet[e.c] = 1.1; if (!e.c) monde.secoue(0.8); }
  }
  /** Où finit cette balle, et sur quoi. */
  private touche(camp: Camp, cible: Cible | null, out: THREE.Vector3): Touche {
    const { monde } = this, { regle, viseur, camera } = monde, sur = camp ? 0 : 1;
    if (cible?.quoi === 'homme') { out.copy(monde.reperes.pieds[sur][cible.h.i]); out.y += M * (0.45 + Math.random() * 0.4); out.z += any(0.2); return 'homme'; }
    if (cible?.quoi === 'gros') { out.copy(monde.reperes.gros[sur]); out.y += M * (0.7 + Math.random() * 0.7); out.z += any(0.5); return 'gros'; }
    if (cible?.quoi === 'tonneau') { fut(sur, cible.b.cote, out); out.y += 0.35 + Math.random() * 0.6; return 'tonneau'; }
    if (cible?.quoi === 'porte') { if (sur) out.set(WALL, niveau(WALL, 0) + 0.4 + Math.random() * 2.6, any(DOOR.half * 1.8)); else lieu(-1, any(1.6), out); return 'gros'; }
    if (!camp && !this.monde.auto) {
      // Une marge impossible : la balle ne trouve personne, et finit dans le décor.
      this.rayon.setFromCamera(ndc.set(((viseur.x + any(26)) / innerWidth) * 2 - 1, 1 - ((viseur.y + any(26)) / innerHeight) * 2), camera);
      viser(this.rayon.ray, monde, 1, -99, out);
    } else lieu(regle.front + (camp ? -1 : 1) * (0.1 + Math.random() * 0.5), any(1.9), out);
    return 'sol';
  }
  private balle(camp: Camp, cible: Cible | null) {
    const { monde, feux } = this, arme = this.armes[camp], quoi = this.touche(camp, cible, b);
    if (camp || this.monde.auto) this.but[camp].copy(b);
    arme.coup();
    feux.tire(arme.bouche, b, quoi, camp ? 190 : 230);
    monde.fumee.muzzle(arme.bouche, arme.sens, camp ? 0.95 : 0.85);
    feux.lueur(a.copy(arme.bouche).addScaledVector(arme.sens, camp ? 0.7 : 0.25), camp ? 16 : 13);
    if (camp) return;
    // Elle secoue tout, et de plus en plus quand elle chauffe.
    monde.secoue(0.2 + 0.2 * monde.regle.camps[0].chaud);
    const mien = this.armes[0], { bouche, sens } = mien;
    // La gerbe : une étoile au bout des tubes, des langues par la couronne, puis la poudre qui traîne et monte.
    monde.fumee.emit(b.copy(bouche).addScaledVector(sens, 0.12), [sens.x * 2, sens.y * 2, sens.z * 2], { color: '#ffad52', power: 4.4, size: 0.62 + Math.random() * 0.26, grow: 0.25, heat: 1, life: 0.05 });
    for (let i = 0; i < 3; i++) { const w = Math.random() * 6.283, v = 0.24; monde.fumee.emit(c.copy(bouche).add(b.set(Math.cos(w) * v * sens.z, Math.abs(Math.sin(w)) * v, -Math.cos(w) * v * sens.x)), [sens.x * 2, sens.y * 2 + 1, sens.z * 2], { color: '#ff8420', power: 3, size: 0.2 + Math.random() * 0.14, grow: 0.12, heat: 1, life: 0.045 + Math.random() * 0.03 }); }
    monde.fumee.emit(b.copy(bouche).addScaledVector(sens, 0.4), [sens.x * 1.6 + any(0.8), 0.7 + Math.random() * 0.5, sens.z * 1.6 + any(0.8)], { color: '#8f8577', size: 0.13, grow: 0.85, opacity: 0.15, life: 0.8 + Math.random() * 0.5 });
    feux.jette(mien.flanc, mien.ejecte(c), 1.1);
    // Les pots crachent une flamme à chaque coup.
    mien.crache(a, c);
    for (let i = 0; i < 4; i++) { const v = 0.8 + Math.random() * 1.6; monde.fumee.emit(a, [c.x * v + any(0.25), c.y * v + any(0.25), c.z * v + any(0.25)], { color: i ? '#ff8a3a' : '#ffd08a', power: 1.1, size: 0.016, grow: 0.1, heat: 1, life: 0.05 + Math.random() * 0.07 }); }
    monde.fumee.emit(a, [c.x * 0.9, c.y * 0.9 + 0.3, c.z * 0.9], { color: '#4a443d', size: 0.04, grow: 0.3, opacity: 0.22, life: 0.5 });
  }

  update(dt: number) {
    const { regle, temps, reperes, viseur } = this.monde;
    this.cadre();
    // --- Les armes
    if (!this.monde.auto) this.but[0].copy(viseur.point);
    const [mien, sien] = this.armes, [k, l] = regle.camps, [yaw, site] = sien.vers(this.but[1]);
    mien.update(dt, this.monde.camera, this.but[0], k.tire, k.chaud, k.bloque);
    sien.update(dt, yaw, site, l.tire, l.chaud, l.bloque);
    this.souffle(0, mien, dt, k.chaud, k.bloque, k.tire); this.souffle(1, sien, dt, l.chaud, l.bloque, l.tire);
    reperes.bouches[0].copy(this.armes[0].bouche);
    // --- Les grappins
    this.cables.debut();
    const [moi, lui] = regle.camps, va = regle.fini === null;
    if (this.lance.update(dt, temps, moi.grappin, !!lui.gros && va, reperes.buste[1])) this.monde.secoue(0.25);
    this.treuil.update(dt, temps, lui.grappin, !!moi.gros && va, reperes.buste[0]);
    reperes.crochet[0].copy(this.lance.tete); reperes.crochet[1].copy(this.treuil.tete);
    this.cables.fin();
    reperes.treuil.copy(this.lance.tambour);
    // Le fanal éclaire vraiment le tube et les griffes.
    this.phare.position.copy(this.lance.fanal).lerp(EYE, 0.12); this.phare.intensity = 0.55 * this.lance.feu;
    this.armes[0].milieu(this.fournaise.position); this.fournaise.intensity = 5 * Math.max(0, moi.chaud - 0.25) ** 1.6 * (1 + 0.12 * Math.sin(temps * 37));
    this.feux.update(dt);
  }
  /** La fumée des tubes chauds, et le jet de vapeur quand elle se bloque. */
  private souffle(i: Camp, arme: Arme | Monstre, dt: number, chaud: number, bloque: boolean, tire: boolean) {
    const { fumee } = this.monde, gros = i ? 1.5 : 1.6;
    this.jet[i] = Math.max(0, this.jet[i] - dt);
    const fort = this.jet[i] > 0;
    // Brûlante, de petites flammes courent sur les tubes.
    if (!i && chaud > 0.72 && Math.random() < dt * 60 * (chaud - 0.6)) { arme.tube(c); c.y += 0.05; fumee.emit(c, [any(0.25), 0.9 + Math.random() * 0.7, any(0.25)], { color: '#ff8a3a', power: 1.6, size: 0.05, grow: 0.07, heat: 1, life: 0.14 + Math.random() * 0.14 }); }
    this.vapeur[i] += dt * (fort ? 60 : bloque ? 16 : !tire && chaud > 0.3 ? 9 * chaud : 0);
    for (; this.vapeur[i] > 1; this.vapeur[i]--) {
      if (bloque) {
        // Des deux côtés du manchon, en sifflant.
        const cote = Math.random() < 0.5 ? -1 : 1;
        a.set(cote, 0.12, -0.1).transformDirection(arme.root.matrixWorld);
        arme.tube(c); const v = (fort ? 2.6 : 0.8) * gros * (0.7 + Math.random() * 0.6);
        fumee.emit(c, [a.x * v, a.y * v + 0.5, a.z * v], { color: '#e9e4da', size: 0.035 * gros, grow: (fort ? 0.3 : 0.16) * gros, opacity: fort ? 0.55 : 0.36, life: (fort ? 0.26 : 0.34) + Math.random() * 0.2 });
      } else { arme.tube(c); fumee.emit(c, [any(0.1), 0.5, any(0.1)], { color: '#b9b2a8', size: 0.03 * gros, grow: 0.2 * gros, opacity: 0.22, life: 0.8 }); }
    }
  }
}
