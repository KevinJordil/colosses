import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { flush, potter } from '../ahead';
import { baked } from '../baker';
import { air } from '../materials';
import { Shade } from '../shade';
import { reflections } from '../sky';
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
composer.addPass(new Shade(camera, cap));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.6));
composer.addPass(new OutputPass());
const film = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
    float rand(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 off = (vUv - 0.5) * dot(vUv - 0.5, vUv - 0.5) * 0.00085;
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      // Le tirage : un contraste de pellicule, des noirs à peine froids, des lumières à peine chaudes.
      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.52);
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(l), c, 1.16);
      c += mix(vec3(-0.006, 0.0, 0.008), vec3(0.008, 0.002, -0.008), smoothstep(0.1, 0.8, l));
      c += (rand(vUv * 900.0 + fract(time) * 17.0) - 0.5) * 0.016 * (1.0 - 0.6 * l);
      c *= 1.0 - dot(vUv - 0.5, vUv - 0.5) * 0.5;
      gl_FragColor = vec4(c, 1.0);
    }`,
});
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
