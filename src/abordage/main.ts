import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { flush, potter } from '../ahead';
import { baked } from '../baker';
import { Film } from '../grade';
import { air } from '../materials';
import { Shade } from '../shade';
import { reflections, tendSky } from '../sky';
import { createTerrain } from '../terrain';
import { applyWeather } from '../weather';
import { Abordage, NIVEAUX, REGLE, ROBOTS } from './regle';
import { Salle } from './salle';

// L'atelier de l'abordage, à part du jeu : /abordage.html. La même salle que dans la partie, sans avoir à courir après quelqu'un.
// `?auto=moyen` : il joue tout seul. `?sans=ecran,gens` : pour regarder un morceau seul.

const params = new URLSearchParams(location.search);
const boite = document.querySelector<HTMLElement>('#scene')!, ecran = document.querySelector<HTMLElement>('#ecran')!;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.localClippingEnabled = true;
boite.append(renderer.domElement);
applyWeather(0, 0.35);

const auto = params.get('auto') as keyof typeof NIVEAUX | null;
const salle: Salle = new Salle({
  renderer, ecran, cartes: true, auto: !!auto, sans: (params.get('sans') ?? '').split(','),
  grappin: () => void (salle.joue && !auto && salle.monde.regle.grappin(0)),
  lance(gens) {
    const r = new Abordage(gens, [auto ? NIVEAUX[auto] : null, ROBOTS[1]], (e) => salle.entend(e));
    if (!auto) r.camps[0].vise = salle.tire;
    salle.ouvre(r);
  },
});
const { monde, scene, camera, cap } = salle;

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(Object.assign(new Shade(camera, cap), { light: salle.soleil }));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.6));
composer.addPass(new OutputPass());
const film = new Film();
film.feel(Infinity, { deck: true });
composer.addPass(film);

// --- Les gestes
const toile = renderer.domElement;
const feu = (on: boolean) => { if (!auto) monde.regle.camps[0].gachette = on && salle.joue; };
const pointe = (e: PointerEvent) => { monde.viseur.x = e.clientX; monde.viseur.y = e.clientY; monde.viseur.doigt = e.pointerType !== 'mouse'; };
let droit = false;
toile.addEventListener('pointermove', (e) => {
  pointe(e);
  if (e.pointerType !== 'mouse') return;
  // Clic gauche tenu, le clic droit n'arrive pas comme un nouvel appui : on le lit dans les boutons.
  const on = !!(e.buttons & 2);
  if (on && !droit && e.buttons & 1) monde.grappin();
  droit = on;
  feu(!!(e.buttons & 1));
});
toile.addEventListener('pointerdown', (e) => {
  e.preventDefault(); pointe(e);
  if (e.button === 2) { droit = true; monde.grappin(); }
  else if (e.button === 0) { try { toile.setPointerCapture(e.pointerId); } catch { /* déjà relâché */ } feu(true); }
});
for (const type of ['pointerup', 'pointercancel'] as const) toile.addEventListener(type, (e) => { if (e.button !== 2) feu(false); droit = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if ((e.code === 'Space' || e.code === 'KeyF') && !e.repeat && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); monde.grappin(); } });
addEventListener('blur', () => feu(false));

function taille() {
  const { clientWidth: w, clientHeight: h } = boite;
  renderer.setSize(w, h); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
  salle.taille(w, h);
}
addEventListener('resize', taille);

function image(brut: number) {
  // Seul, il vise ce que le robot vise.
  salle.image(brut, (dt) => { if (salle.joue) for (let n = 0; n < 2; n++) monde.regle.pas(dt / 2); });
  air.uTime.value = film.uniforms.time.value = salle.temps;
  tendSky(renderer);
  potter(!salle.joue);
  composer.render(brut);
}

taille();
// Le relief du jeu donne leur grain au sable et aux matières ; rien n'apparaît sans lui.
createTerrain();
await baked();
await salle.prepare(reflections(renderer));
flush();
let avant = performance.now(), main = false;
renderer.setAnimationLoop((now) => { if (main) return; const dt = Math.min(0.05, Math.max(0, (now - avant) / 1000)); avant = now; image(dt); });
if (auto) monde.lance([6, 6]);
// Pour les essais : `essai.pas(1/30, 30)` avance à la main, image par image ; `essai.main(false)` rend la main à l'horloge.
Object.defineProperty(window, 'essai', { value: { monde, THREE, REGLE, pas(dt: number, n = 1) { main = true; for (let i = 0; i < n; i++) image(dt); }, main(on: boolean) { main = on; avant = performance.now(); } } });
document.body.dataset.pret = '1';
