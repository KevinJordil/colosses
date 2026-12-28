import * as THREE from 'three';
import { OVERLAY } from '../materials';
import { Particles } from '../particles';
import { createSky } from '../sky';
import { soften } from '../soft';
import { Ecran } from './ecran';
import { Gens } from './gens';
import { Lieu } from './lieu';
import type { Monde, Morceau } from './monde';
import { EYE, FOV, LOOK } from './plan';
import { Poste } from './poste';
import { Abordage, REGLE, type Evenement } from './regle';
import { Sons } from './sons';
import { viser } from './visee';

/** Qui n'aime pas que ça bouge n'a qu'un frisson. */
const calme = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.2 : 1;
const v = () => new THREE.Vector3(), rang = () => Array.from({ length: REGLE.foule }, v);

/** Ce que prête la page. `grappin`, `lance` : les gestes ; `son` : le son du jeu, rien si la salle doit s'en faire un. */
export interface Hote extends Pick<Monde, 'renderer' | 'ecran' | 'grappin' | 'lance' | 'son' | 'cartes' | 'auto' | 'corps'> {
  /** Pour regarder un morceau seul. */
  sans?: string[];
}

/**
 * La salle où se joue l'abordage : son décor, ses gens, mon poste, ce qui est écrit et ce qu'on entend. Une scène à part, qu'on dessine à la place du désert.
 * Elle montre une mêlée et ne la fait pas avancer : c'est celui qui l'ouvre qui s'en charge (la page d'essai, ou src/boarding).
 */
export class Salle {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 3200);
  /** D'où vient la lumière : de côté et assez haut, des ombres courtes, chaque homme se détache sur le plancher. */
  readonly cap = new THREE.Vector3(0.62, 0.62, -0.5).normalize();
  readonly soleil = new THREE.DirectionalLight('#ffcf98', 11);
  readonly monde: Monde;
  /** Arrêt sur image, en secondes. */
  fixe = 0;
  temps = 0;
  joue = false;
  private noms: [string, string] = ['Toi', 'Lui'];
  private regle = new Abordage([6, 6], [null, null]);
  private pile: Evenement[] = [];
  private sky = createSky();
  private fumee = new Particles();
  private secousse = 0;
  private morceaux: Morceau[];
  /** La même vue, sans la secousse : on vise avec elle. L'écran tremble, la balle va droit. */
  private stable = new THREE.PerspectiveCamera();
  private rayon = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private bout = v();

  constructor(private hote: Hote) {
    const { scene, camera, soleil, sky, fumee, cap } = this, moi = this;
    scene.environmentIntensity = 0.9;
    sky.layers.set(OVERLAY);
    soleil.castShadow = true;
    soleil.shadow.mapSize.set(4096, 4096);
    Object.assign(soleil.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, far: 160 });
    soleil.shadow.bias = -0.0004;
    soleil.shadow.normalBias = 0.05;
    soleil.position.copy(cap).multiplyScalar(80);
    soften(scene, soleil);
    const contre = new THREE.DirectionalLight('#a3bcd2', 2);
    contre.position.set(-0.8, 0.35, -0.6);
    scene.add(sky, new THREE.HemisphereLight('#93a6be', '#a87a4e', 0.75), soleil, soleil.target, contre, fumee.mesh);
    camera.layers.enable(OVERLAY);
    this.monde = {
      ...hote, scene, camera, soleil, fumee,
      get regle() { return moi.regle; }, get temps() { return moi.temps; }, get joue() { return moi.joue; }, get noms() { return moi.noms; },
      viseur: { x: innerWidth / 2, y: innerHeight * 0.45, cible: null, point: v(), doigt: matchMedia('(pointer: coarse)').matches },
      reperes: { buste: [v(), v()], pieds: [rang(), rang()], gros: [v(), v()], bouches: [], crochet: [v(), v()], treuil: v() },
      secoue: (force) => void (this.secousse = Math.min(1.4, Math.max(this.secousse, force))),
      fige: (s) => void (this.fixe = Math.max(this.fixe, s)),
    };
    this.morceaux = Object.entries({ lieu: Lieu, gens: Gens, poste: Poste, ecran: Ecran, sons: Sons }).filter(([nom]) => !hote.sans?.includes(nom)).map(([, Nom]) => new Nom(this.monde));
  }

  /** `reflets` : ce que l'acier renvoie. */
  async prepare(reflets: THREE.Texture | null) {
    this.scene.environment = reflets;
    for (const m of this.morceaux) await m.prepare?.();
    this.regard(0);
  }
  /** Fait apprendre les matières à la carte graphique avant qu'on en ait besoin. */
  async prime(renderer: THREE.WebGLRenderer, cible: THREE.WebGLRenderTarget) {
    const avant = renderer.getRenderTarget();
    renderer.setRenderTarget(cible);
    const pret = renderer.compileAsync(this.scene, this.camera);
    renderer.setRenderTarget(avant);
    await pret;
  }
  taille(w: number, h: number) {
    const { camera } = this;
    camera.aspect = w / h;
    // En hauteur, on ouvre pour garder tout le disque dans l'image.
    camera.fov = w / h > 1.45 ? FOV : Math.min(84, (2 * Math.atan(Math.tan((FOV * Math.PI) / 360) * (1.45 / (w / h)) ** 0.8) * 180) / Math.PI);
    camera.updateProjectionMatrix();
  }

  /** Une mêlée commence. */
  ouvre(regle: Abordage, noms: [string, string] = ['Toi', 'Lui']) {
    Object.assign(this, { regle, noms, joue: true, fixe: 0 });
    this.pile.length = 0;
    this.secousse = 0;
    for (const m of this.morceaux) m.neuf?.();
  }
  /** On n'y est plus : tout se tait. */
  ferme() { this.joue = false; for (const m of this.morceaux) m.quitte?.(); }
  entend(e: Evenement) { this.pile.push(e); }
  /** La même mêlée continue, tenue par quelqu'un d'autre. */
  suit(regle: Abordage) { this.regle = regle; }

  private vers(x: number, y: number) {
    const { left, top, width, height } = this.hote.renderer.domElement.getBoundingClientRect();
    this.rayon.setFromCamera(this.ndc.set(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2), this.stable);
    return this.rayon.ray;
  }
  /** Ce que touche ma prochaine balle. Un peu de dispersion : une sulfateuse arrose. */
  tire = () => {
    const { viseur } = this.monde;
    return viser(this.vers(viseur.x + (Math.random() - 0.5) * 26, viseur.y + (Math.random() - 0.5) * 26), this.monde, 1, viseur.doigt ? 0.35 : 0.12, this.bout);
  };

  private penche = new THREE.Vector2();
  private arriere = v();
  private tremble = '';
  private pousse = 0;
  /** De combien la vue plonge quand on se bat à ma porte : sinon mon arme cache mes hommes. */
  private plonge = 0;
  /** Un balcon solide : la vue ne suit la main que d'un cheveu. */
  private regard(dt: number) {
    const { camera, regle, temps, penche, ndc } = this, { viseur, ecran } = this.monde;
    penche.lerp(ndc.set((viseur.x / innerWidth) * 2 - 1, (viseur.y / innerHeight) * 2 - 1), 1 - Math.exp(-dt * 6));
    this.secousse *= Math.exp(-dt * 7);
    camera.position.copy(EYE);
    camera.lookAt(LOOK);
    this.plonge += (THREE.MathUtils.smoothstep(-regle.front, 0.3, 0.95) - this.plonge) * (1 - Math.exp(-dt * 1.6));
    camera.rotateX(-0.12 * this.plonge);
    camera.rotateY(-penche.x * 0.035); camera.rotateX(-penche.y * 0.018);
    camera.updateMatrixWorld(); this.stable.copy(camera, false); this.vers(viseur.x, viseur.y);
    const s = this.secousse * 0.028 * calme;
    camera.rotateX(Math.sin(temps * 61) * s); camera.rotateY(Math.sin(temps * 47 + 1) * s); camera.rotateZ(Math.sin(temps * 53 + 2) * s * 0.7);
    // L'arme fait tout trembler, même ce qui est écrit : on la sent dans les mains.
    const k = this.secousse > 0.12 ? this.secousse * 7 * calme : 0, bouge = k ? `translate(${((Math.random() - 0.5) * k).toFixed(1)}px, ${((Math.random() - 0.5) * k).toFixed(1)}px)` : '';
    if (bouge !== this.tremble) ecran.style.transform = this.tremble = bouge;
    // Le recul pousse la tête en arrière.
    this.pousse += ((regle.camps[0].tire ? 1 : 0) - this.pousse) * (1 - Math.exp(-dt * 10));
    camera.position.addScaledVector(this.arriere.set(0, 0, 1).applyQuaternion(camera.quaternion), 0.035 * this.pousse * calme + 0.02 * s * 30 * Math.sin(temps * 71));
    camera.updateMatrixWorld();
  }

  /** Une image : `brut` secondes ont passé. `avance` : à qui de faire avancer la mêlée, avec le temps d'ici (ralenti quand un coup fige l'image). Reste à dessiner. */
  image(brut: number, avance?: (dt: number) => void) {
    this.temps += brut;
    this.fixe -= brut;
    const dt = this.fixe > 0 ? brut * 0.04 : brut, { viseur } = this.monde;
    this.regard(brut);
    viseur.cible = viser(this.rayon.ray, this.monde, 1, viseur.doigt ? 0.35 : 0.12, viseur.point);
    avance?.(dt);
    for (const e of this.pile.splice(0)) for (const m of this.morceaux) m.entend?.(e);
    for (const m of this.morceaux) m.update(dt);
    this.fumee.update(dt);
    this.sky.position.copy(this.camera.position);
  }
}
