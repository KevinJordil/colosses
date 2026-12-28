import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Abilities } from './abilities';
import { Dial } from './dial';
import { Adrift } from './adrift';
import { baked } from './baker';
import { Arena, COLORS, Fighter, sameBody, spawnOf, type Seat, type Setup } from './arena';
import type { Building } from './buildings/building';
import { Buildings } from './buildings/buildings';
import { Cargo, discard, type Prize } from './cargo';
import { Chart } from './chart';
import type { Salle } from './abordage/salle';
import { Assault } from './boarding';
import { School } from './school';
import { Chase, Lens, shaking, type Block, type Scene } from './chase';
import { Colossus } from './colossus';
import { hidden } from './combat/body';
import { Combat, LOSS, AMBUSH } from './combat/combat';
import type { Target } from './combat/target';
import type { DriveId } from './drives';
import { BASES, Evolution, FAMILIES } from './evolution';
import { pieceName, PIECES } from './pieces';
import { Choice } from './choice';
import { PATHS } from './paths';
import { pieceColor } from './voies';
import { Feeding } from './feeding';
import { Graze } from './graze';
import { FORCE } from './boarding/tuning';
import { TAPER } from './combat/gunner';
import { REVANCHE } from './revanche';
import { TRAITS } from './figures';
import { machinePhoto } from './photos';
import { Guide } from './guide';
import { faults, guard } from './guard';
import { Harpoon } from './harpoon';
import { Helm } from './helm';
import { Hoist } from './hoist';
import { lieOf, newLie } from './areas';
import { Blur } from './blur';
import { Film } from './grade';
import { Impact } from './impact';
import { Hud } from './hud';
import { warm as castNext } from './giants/cast';
import { Landmarks, type Landmark } from './landmarks';
import { Sound } from './audio';
import { Bots } from './match/bots';
import { sure } from './sure';
import { Match } from './match/match';
import { Menu } from './menu';
import { Table } from './match/table';
import { means, type Means } from './match/means';
import { detour } from './roads';
import { FORGE, Machine } from './machine';
import { Heart } from './net/heart';
import { Names } from './net/names';
import { Online } from './net/online';
import { RoomScreen } from './net/room';
import { slant } from './grain';
import { Herd } from './herd';
import { kiln } from './kiln';
import { Loom } from './loom';
import { air, OVERLAY, WIND } from './materials';
import { mode } from './modes';
import { Mouse } from './mouse';
import { say } from './say';
import { Ore } from './ore';
import { flush, potter } from './ahead';
import { warm } from './warm';
import { Showcase } from './showcase';
import { mirror, splash, wetAt } from './mirror';
import { cardName, startQuality, type Grade } from './quality';
import { Cadence } from './cadence';
import { finest } from './ground';
import { Columns, Particles } from './particles';
import { seeded } from './random';
import { onOptions, options, touch } from './settings';
import { Pack } from './robots';
import { SHAPES } from './shapes/kinds';
import { MOVES, Powers } from './shapes/powers';
import { SPLIT } from './combat/armour';
import { CHARGE } from './combat/charge';
import { letter, plain } from './keys';
import { Chunks, scatterAcross } from './sifter';
import { Rush } from './rush';
import { Scree } from './scree';
import { SITE_SCRAP, Sites, type Site } from './sites';
import './style.css';
import type { Part, Stage } from './stage';
import { stoke } from './steam';
import { Units } from './units/units';
import { createTerrain, heightAt, PLAY_RADIUS, type Obstacle } from './terrain';
import { createSky, reflections, tendSky } from './sky';
import { ruts } from './ruts';
import { soften, steady } from './soft';
import { Shade } from './shade';
import { Haze } from './haze';
import { Grains } from './grains';
import { Nap, settle } from './still';
import { Wayside } from './wayside';
import { applyWeather, stormAt } from './weather';

const TEAM = COLORS[0];

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.info.autoReset = false;
renderer.localClippingEnabled = true;
document.querySelector('#scene')!.append(renderer.domElement);

const scene = new THREE.Scene();
const sky = createSky();

applyWeather(0, 0.35);
scene.environmentIntensity = 0.9;
sky.layers.set(OVERLAY);
scene.add(sky);

const terrain = createTerrain();
scene.add(terrain.group);

// Des ombres un peu bleues : le ciel les éclaire, et le sable renvoie du chaud par-dessous.
scene.add(new THREE.HemisphereLight('#93a6be', '#a87a4e', 0.75));
const SUNLIGHT = 11;
const sun = new THREE.DirectionalLight('#ffcf98', SUNLIGHT);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.left = sun.shadow.camera.bottom = -110;
sun.shadow.camera.right = sun.shadow.camera.top = 110;
sun.shadow.camera.far = 420;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.2;
scene.add(sun, sun.target);
soften(scene, sun);
// Contre-jour froid : détache la silhouette de la suie.
const rim = new THREE.DirectionalLight('#a3bcd2', 1.3);
rim.position.set(-0.8, 0.35, -0.6);
scene.add(rim);

/** Une graine par partie : les filons, les épaves et les cartes ne tombent jamais pareil. */
let gameSeed = Math.floor(Math.random() * 1e9);
/** La partie : tous les combattants, moi compris, et ce qu'ils se disent. */
const arena = new Arena();
const graze = new Graze();
/** Ma machine. Raccourci vers `arena.me.machine`. */
let player!: Machine;
let sites!: Sites;
let feeding!: Feeding;
let ore!: Ore;
let landmarks!: Landmarks;

let cargo!: Cargo;
let harpoon!: Harpoon;

// Le titan qui rôde, chargé de pièces à voler. Il ne cherche personne, mais il rend les coups (combat/titan.ts).
const rival = new Colossus({ seed: 31, team: '#c2401f', name: 'ROUILLE', drive: 'pattes', x: -85, z: 325, yaw: 2.2 });
// Chacun contourne l'autre.
const there: Obstacle = { x: 0, z: 0, r: 24 };
rival.village.setLevel(2);
rival.mounts.install('avant', 'harpon', true);
rival.mounts.install('gauche', 'canon', true);
rival.mounts.install('droite', 'mitrailleuse', true);
scene.add(rival.body);

// --- Lumières embarquées
const furnace = new THREE.PointLight('#ff5a18', 0, 20);
const headlight = new THREE.SpotLight('#ffc987', 0, 100, 0.42, 0.8);

const particles = new Particles();
const columns = new Columns();
scene.add(particles.mesh, columns.mesh);
const grains = new Grains(particles);
scene.add(grains.mesh);
const chunks = new Chunks();
scene.add(chunks.mesh);
/** Les machines, fondues en quelques grands dessins. */
const loom = new Loom();
scene.add(loom.group);
/** Ce qui est semé dans le désert : seul ce qui se voit est dessiné. */
const herd = new Herd(loom.view, renderer);
scene.add(herd.group);

const hud = new Hud();

const camera = new THREE.PerspectiveCamera(42, 1, 0.4, 3200);
camera.layers.enable(OVERLAY);
/** La souris tourne une caméra de travail ; celle qu'on voit la suit en évitant ruines, dunes et machines (chase.ts). */
const rig = new Chase();
const lens = new Lens();
const controls = new OrbitControls(rig.boom, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.maxPolarAngle = 1.55;
// Jamais à pic : on ne verrait plus où l'on va.
controls.minPolarAngle = 0.62;
controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;

// --- Image finale : néons qui bavent, grain, bords sombres
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) }));
/** Images depuis le début, pour ne refaire les ombres que de temps en temps quand le PC est à la peine. */
let painted = 0;
// On pose d'abord la profondeur des machines : leur matière, coûteuse, n'est calculée que pour ce qui se voit.
// Le reste du désert est semé trop clair pour que ça vaille de tout dessiner deux fois.
const depthPass = new RenderPass(loom.depths, camera);
composer.addPass(depthPass);
let refreshShadow = true;
const beauty = new (class extends RenderPass {
  override render(...args: Parameters<RenderPass['render']>) {
    // La passe de profondeur ignore ce qui passe au broyeur.
    renderer.shadowMap.needsUpdate = refreshShadow;
    haze.world = args[2];
    blur.depth = args[2].depthTexture;
    super.render(...args);
  }
})(scene, camera);
beauty.clear = false;
composer.addPass(beauty);
renderer.shadowMap.autoUpdate = false;
const shade = new Shade(camera, air.uSun.value);
composer.addPass(shade);
Object.assign(shade, { light: sun });
Object.assign(shade.shafts, { fire: furnace, beam: headlight });
// Les fumées, une fois le monde et ses ombres finis (haze.ts).
const haze = new Haze(scene, camera);
composer.addPass(haze);
/** Ce qui bouge s'étale (blur.ts). Après tout ce qui se peint dans le monde, avant que les lumières bavent. */
const blur = new Blur(loom);
onOptions((o) => void (blur.force = o.blur));
composer.addPass(blur);
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const film = new Film();
composer.addPass(film);

// --- Vues
/** La caméra suit de trois quarts : on doit voir le tambour travailler. */
const ASIDE = 0.5;
/** `deck` : à l'abordage, à ma sulfateuse : une autre scène (src/abordage), dessinée à la place du désert. */
type View = 'commander' | 'ground' | 'seat' | 'deck';
let view: View = 'commander';
const focus = new THREE.Vector3();
const watcher = new THREE.Vector3();
let shake = 0;
let shownView = 24;
/** Hauteur où la main a mis la caméra : elle y revient après un combat. */
let settled = 1.24;
/** Dernière fois où la main a tourné la caméra ; après, elle se range derrière la machine. */
let turnedAt = -10;
let dragging = false;
controls.addEventListener('start', () => {
  if (view === 'commander') rig.held(controls.target);
  dragging = true;
});
controls.addEventListener('end', () => {
  dragging = false;
  settled = controls.getPolarAngle() - rush.low;
});
// Un simple clic ne compte pas comme un regard : la caméra continue de se ranger derrière.
controls.addEventListener('change', () => dragging && (turnedAt = clockTime));

/** Avance du regard sur la machine : le sable à venir compte plus que celui d'avant. */
let gaze = 0;
/** Ce qu'on regarde : la machine, ou le milieu du convoi quand elle tire des remorques. `fresh` : elle vient d'être posée là, sa caisse n'y est pas encore. */
function centre(out: THREE.Vector3, fresh = false) {
  const back = (player.longest - player.plan.l) * 0.32 - gaze;
  const { ride } = player.plan.mount;
  const deck = fresh ? heightAt(player.position.x, player.position.z) + ride : player.body.position.y;
  return out.set(player.position.x - Math.sin(player.yaw) * back, deck + player.plan.h * 0.2 - (player.plan.lift ?? 0) * 0.6 - Math.min(0, player.air) * 0.72 - Math.max(0, player.air) * 0.3, player.position.z - Math.cos(player.yaw) * back);
}

/** Recul voulu à l'image d'avant. */
let stood = 1;
/** Le zoom du joueur, en part du recul normal. */
let zoomed = 1;
/** La vue d'avant montrait les machines à choisir : son recul n'est pas un zoom. */
let posing = true;
/** Sur un écran étroit, il faut plus de recul pour voir la machine entière. */
const roomy = () => THREE.MathUtils.clamp(1.2 / camera.aspect, 1, 3);
/** Ma machine telle que la caméra doit la cadrer : à la renaissance, celle qui arrive. */
const shape = () => player.coming ?? player.plan;
/** Recul de la caméra : proportionnel, l'angle s'ouvre avec la taille (rush.ts). De loin, un monstre n'avance plus ; de près, le sol défile. */
const standoff = () => roomy() * shape().view * [1, 0.98, 1.02][shape().size - 1];

function setView(next: View) {
  const before = view;
  // Le zoom choisi se garde : on le retrouve en quittant le poste de tir, un pont, ou en revenant après une destruction.
  if (before === 'commander') zoomed = posing ? 1 : THREE.MathUtils.clamp(rig.boom.position.distanceTo(controls.target) / stood, 0.2, 2.6);
  posing = choosing;
  if (view === 'seat' && next !== 'seat') stand();
  view = next;
  gaze = choosing || next === 'ground' ? 0 : shape().view * 0.2;
  centre(focus, true);
  controls.enabled = next === 'commander';
  camera.fov = choosing ? 42 : next === 'commander' ? 47 + rush.wide : next === 'seat' ? SIGHT : 58;
  measure();
  framed = place();
  frame();
  camera.updateProjectionMatrix();
  stood = standoff();
  drawn = 0;
  shownView = shape().view;
  settled = choosing ? 1.2 : 1.24;
  if (next === 'commander') {
    const a = player.yaw + (choosing ? 0.75 : Math.PI + ASIDE);
    const away = choosing ? roomy() * shownView * 1.06 : standoff() * zoomed;
    controls.target.copy(focus);
    rig.boom.position.copy(focus).add(new THREE.Vector3(Math.sin(a) * 0.94, choosing ? 0.17 : 0.34, Math.cos(a) * 0.94).setLength(away));
    rig.cut(focus);
  } else if (next === 'ground') {
    // Un passant, un peu en avant et sur le côté.
    const a = player.yaw + 0.5;
    const away = shownView * 0.75;
    watcher.set(player.position.x + Math.sin(a) * away, 0, player.position.z + Math.cos(a) * away);
    watcher.y = heightAt(watcher.x, watcher.z) + 1.8;
  }
  // Monter au poste de tir ou en descendre, c'est un mouvement, pas une coupe.
  // L'abordage, lui, passe par un battement de noir (src/boarding).
  painted = 0;
  blur.cut();
  if (before !== next && [before, next].includes('seat') && ![before, next].includes('deck') && !choosing) lens.glide(camera, CLIMB);
  else lens.still();
  document.querySelector('#view')!.textContent = next === 'commander' ? 'Vue au sol' : 'Vue de la machine';
}
/** Une nouvelle machine se pose : la vue descend du ciel vers elle. */
function land(height = 1) {
  setView('commander');
  rig.arrive(height);
}

// --- Le poste de tir : on vise, on tire, et la machine continue sans pilote (adrift.ts).
const SIGHT = 60;
/** Au plus bas que la tête se penche. */
const LOW = -0.95;
/** Regard, en angles du monde : la machine peut tourner dessous. */
const look = { yaw: 0, pitch: 0.1 };
/** Ce que faisait la machine quand on a lâché le volant : 1 elle avançait, -1 elle reculait, 0 rien. */
let rolling = 0;
/** Elle roulait quand on a ouvert ses cartes : elle continue. */
let gait = 0;
/** Le doigt sur la détente. */
let pulling = false;
let aimed: Prize | null = null;
/** À qui est cette pièce, et tout ce qui se harponne d'ici. */
let owner: Target | null = null;
let preys: Target[] = [];
let tooFar = false;
let peeking = 0;
/** Depuis quand plus rien n'est à prendre d'ici. */
let blind = 0;
const fireButton = document.querySelector<HTMLButtonElement>('#fire')!;
const hookButton = document.querySelector<HTMLButtonElement>('#hook')!;
/** Ce qu'on regarde en s'asseyant : l'ennemi le plus proche, sinon le titan. */
function foremost() {
  const foe = arena.foes(arena.me).find((f) => !hidden(f) && f.machine.position.distanceTo(player.position) < 120);
  if (foe) return foe.machine;
  return cargo.prizes.length && rival.position.distanceTo(player.position) < 260 ? rival : null;
}
const locked = () => document.pointerLockElement === renderer.domElement;

/** Secondes pour monter au poste, ou en redescendre. Un clic coupe court. */
const CLIMB = 0.8;
const adrift = new Adrift();
const helm = new Helm(document.querySelector('#seat')!);
/** Le joueur lui a donné un but : un point, une épave, un géant, le Titan, un abordage. */
const errand = () => !!wanted || cruising || hunting || !!course || (!!player.destination && player.destination !== adrift.to);
function unmanned(dt: number) {
  const bound = errand();
  if (bound) rolling = 0;
  adrift.steer(dt, player, rolling, bound, Math.min(PLAY_RADIUS * 0.9, match.radius - 30));
  const near = touch() ? null : combat.charge.target(arena.me, look.yaw);
  mode.line('poste', near ? `${near.name} est tout près : tiens ${letter('KeyC')} pour charger` : adrift.doing);
}

function sit() {
  if (choosing || match.result || !arena.me.alive || player.busy || view === 'seat') return;
  // Elle continue ce qu'elle faisait : on ne touche ni à son allure, ni à ses ordres.
  rolling = Math.abs(player.speed) > 1 ? Math.sign(player.speed) : 0;
  const near = foremost();
  const [dx, dz] = near ? [near.position.x - player.position.x, near.position.z - player.position.z] : [0, 1];
  look.yaw = near ? Math.atan2(dx, dz) : player.yaw;
  // Du haut d'une grue, on regarde vers le bas ; du ras du sol, vers le haut.
  const high = player.perch.eye(at).y;
  look.pitch = near ? THREE.MathUtils.clamp(Math.atan2(near.body.position.y + (near === rival ? 8 : 0) - high, Math.hypot(dx, dz)), LOW, 0.5) : 0.02;
  held.clear();
  // Au siège, plus personne ne tient la touche : le saut en charge est annulé.
  player.flight.leap.cancel(player);
  edge.x = edge.y = 0;
  hud.hideLabels();
  setView('seat');
  document.body.classList.add('seated');
  document.querySelector<HTMLElement>('#seat')!.hidden = false;
  adrift.begin(player);
  mode.say('poste', 'Au poste de tir', 'Ta machine continue ce qu’elle faisait', { key: 'ClicD', text: 'Reprendre le volant', go: toggleSeat });
  // Refusé sur mobile ou dans certains navigateurs : on vise alors en glissant.
  mouse.take();
}
/** Tout ranger en se levant. */
function stand() {
  pulling = combat.gunner.firing = false;
  edge.x = edge.y = 0;
  harpoon.drop();
  player.manual = null;
  // Un but donné tient toujours ; le cap gardé sans personne au volant, non.
  if (player.destination === adrift.to) player.destination = null;
  mode.clear('poste');
  aimed = null;
  document.body.classList.remove('seated');
  document.querySelector<HTMLElement>('#seat')!.hidden = true;
}
function toggleSeat() {
  if (view !== 'seat') return sit();
  setView('commander');
  // On se relève face à l'ennemi, lui derrière la machine et pas devant la caméra.
  const near = foremost();
  if (!near) return;
  const [dx, dz] = [player.position.x - near.position.x, player.position.z - near.position.z];
  const d = Math.hypot(dx, dz);
  if (d > 160) return;
  const { position: boom } = rig.boom;
  const back = Math.hypot(boom.x - controls.target.x, boom.z - controls.target.z);
  boom.x = controls.target.x + (dx / d) * back;
  boom.z = controls.target.z + (dz / d) * back;
  controls.update();
  rig.cut(focus);
  turnedAt = clockTime;
}

function turnHead(dx: number, dy: number) {
  const k = 0.0021 * (camera.fov / SIGHT) * options.mouse;
  look.yaw -= dx * k;
  look.pitch = THREE.MathUtils.clamp(look.pitch - dy * k, LOW, 1.1);
}
const way = new THREE.Vector3();
function trigger() {
  pulling = true;
  if (harpoon.phase !== 'ready') return;
  // Trop loin, il part quand même et retombe : on apprend la portée.
  if (harpoon.fire(player, owner, tooFar ? null : aimed, camera.getWorldDirection(way))) {
    // La fumée part devant, jamais dans l'œil.
    player.perch.muzzle(at).addScaledVector(way, 2.5 * player.plan.u);
    for (let i = 0; i < 6; i++) particles.emit(at, [way.x * (8 + i * 5) + jitter(2), way.y * (8 + i * 5) + jitter(2), way.z * (8 + i * 5) + jitter(2)], { color: '#7d6a55', size: 0.25 * player.plan.u, grow: 1.6 * player.plan.u, opacity: 0.35, life: 0.7 });
    shake = Math.max(shake, 0.05 * player.plan.u);
  }
}
document.addEventListener('pointerlockchange', () => {
  document.body.classList.toggle('locked', locked());
  drop();
});
document.addEventListener('mousemove', (e) => {
  if (!locked()) return;
  // Certains pilotes envoient un saut d'un écran entier : on n'en garde qu'un geste.
  const [dx, dy] = [e.movementX, e.movementY].map((v) => THREE.MathUtils.clamp(v, -250, 250));
  if (view === 'seat') turnHead(dx, dy);
  else if (view === 'commander') turnBoom(dx, dy);
});
/** La souris tourne la caméra autour de la machine, sans rien tenir. */
function turnBoom(dx: number, dy: number) {
  if (!dx && !dy) return;
  const { target } = controls;
  rig.held(target);
  const orbit = rig.open(target);
  const k = 0.0024 * options.mouse;
  orbit.theta -= dx * k;
  orbit.phi = THREE.MathUtils.clamp(orbit.phi - dy * k, controls.minPolarAngle, controls.maxPolarAngle);
  rig.close(target);
  settled = orbit.phi - rush.low;
  turnedAt = clockTime;
}
/** Le jeu tient la souris tant qu'il n'y a rien à cliquer. Sur un pont, l'abordage s'en occupe. */
const mouse = new Mouse(renderer.domElement, () => view === 'deck' && !match.result ? locked() : !choosing && (view === 'commander' || view === 'seat') && !mapScreen.open && !match.result && match.outed(arena.me) === null && !menu.shown && !choice.busy && !choice.takes && !document.querySelector('dialog[open]'), () => view !== 'deck' && menu.open());
/** Le classement est à l'écran, et on a tout rangé pour lui. */
let ranked = false;
/** Le clic est tenu : la vapeur monte dès qu'elle peut. */
let swinging = false;
/** Où l'on regarde, en angle du monde. */
const gazing = () => (view === 'seat' ? look.yaw : rig.heading + Math.PI);
/** On tient : la vapeur monte. On lâche : la machine fonce. Pendant un élan, le même clic sert au fracas ou à la parade (combat/charge.ts). */
function raise() {
  if (!arena.me.alive || view === 'deck' || choosing) return;
  if (combat.charge.tap(arena.me)) return;
  if (combat.harmless(arena.me.id)) return void hud.note('Tu es à l’abri : tu ne peux toucher personne', 1.4);
  swinging = true;
  combat.charge.press(arena.me);
}
function lower() {
  if (!swinging) return;
  swinging = false;
  combat.charge.release(arena.me, facing());
}
const facing = () => (locked() || view === 'seat' ? gazing() : null);
for (const [id, down, up] of [['#punch', raise, lower]] as const) {
  const button = document.querySelector<HTMLElement>(id)!;
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    down();
  });
  for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, up);
}
// Souris prise, le navigateur interdit à OrbitControls de suivre le pointeur : les clics passent par ici, et par personne d'autre.
addEventListener('pointerdown', (e) => {
  if (e.target !== renderer.domElement || e.pointerType !== 'mouse') return;
  // Le clic droit monte au poste de tir, qui prend la souris lui-même.
  if (!locked() && e.button !== 2) {
    // Ce clic-là ne sert qu'à reprendre la souris.
    if (view !== 'commander' || !mouse.idle) return;
    mouse.take();
    if (mouse.granted) e.stopImmediatePropagation();
    return;
  }
  if (view !== 'commander') return;
  e.stopImmediatePropagation();
}, true);
renderer.domElement.addEventListener('mousedown', (e) => {
  // Clic droit : on passe du volant au poste de tir, et retour. Partout pareil, qu'il y ait quelqu'un ou non.
  if (e.button === 2 && view !== 'deck') return toggleSeat();
  if (view === 'seat') {
    lens.hurry();
    // Même au poste, un clic pare la charge qui arrive.
    if (e.button === 0 && !combat.charge.tap(arena.me)) combat.gunner.firing = true;
    return;
  }
  if (view !== 'commander' || !locked() || !commands()) return;
  // Une étiquette sous le viseur se clique comme au curseur.
  const { left, top, width, height } = renderer.domElement.getBoundingClientRect();
  const under = document.elementFromPoint(left + width / 2, top + height / 2)?.closest<HTMLElement>('button.label');
  pointer.set(0, 0);
  ray.setFromCamera(pointer, camera);
  if (e.button !== 0) return;
  // Quelqu'un à portée, là où on regarde, ou un élan en cours : on charge. Sinon on vise quelque chose, et c'est un ordre. Sinon, elle fonce tout droit.
  if (combat.charge.rushing(arena.me) || combat.charge.incoming(arena.me) || combat.charge.target(arena.me, gazing(), 6)) raise();
  else if (under) under.click();
  else if (!order(false)) raise();
});
addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  lower();
  combat.gunner.firing = false;
});
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
let finger: { id: number; x: number; y: number } | null = null;
/** Souris non capturée, collée à un bord : la tête continue de tourner. */
const edge = { x: 0, y: 0 };
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (view !== 'seat' || locked()) return;
  // À la souris, on vise en bougeant et on tire en cliquant ; au doigt, on vise en glissant.
  if (e.pointerType === 'mouse') return;
  e.preventDefault();
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
addEventListener('pointermove', (e) => {
  if (view !== 'seat' || locked()) return;
  if (e.pointerType === 'mouse') {
    // Des cartes sont ouvertes : la souris choisit, elle ne vise plus.
    if (choice.busy) return void (edge.x = edge.y = 0);
    turnHead(e.movementX * 1.3, e.movementY * 1.3);
    const push = (v: number, size: number) => (v < size * 0.06 ? v / (size * 0.06) - 1 : v > size * 0.94 ? (v - size * 0.94) / (size * 0.06) : 0);
    [edge.x, edge.y] = [push(e.clientX, innerWidth), e.clientX > innerWidth * 0.3 && e.clientX < innerWidth * 0.7 ? 0 : push(e.clientY, innerHeight)];
    return;
  }
  // L'autre pouce, sur un bouton, ne tourne pas la tête.
  if (finger?.id !== e.pointerId) return;
  turnHead((e.clientX - finger.x) * -1.6, (e.clientY - finger.y) * -1.6);
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
const letGo = () => {
  pulling = combat.gunner.firing = false;
  finger = null;
};
addEventListener('pointerup', (e) => e.pointerId === finger?.id && (finger = null));
addEventListener('pointercancel', letGo);
addEventListener('blur', letGo);
// Au doigt : un bouton par outil, tenu appuyé, pendant que l'autre main vise.
for (const [button, hold] of [[fireButton, (on: boolean) => (combat.gunner.firing = on)], [hookButton, (on: boolean) => (on ? trigger() : (pulling = false))]] as const) {
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    hold(true);
  });
  for (const end of ['pointerup', 'pointercancel'] as const) button.addEventListener(end, () => hold(false));
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}
document.querySelector('#harpoon')!.addEventListener('click', toggleSeat);

/** Vue depuis le siège, et tout ce qui pend au câble. */
function harpooning(dt: number) {
  const seated = view === 'seat';
  if (!seated) {
    // Personne aux commandes : le harpon balaie l'horizon.
    look.yaw = player.yaw + Math.sin(clockTime * 0.3) * 0.7;
    look.pitch = 0.12;
  }
  const hooked = harpoon.phase === 'hooked';
  const strain = harpoon.tension;
  player.perch.point(look, player.yaw, harpoon.phase === 'ready', hooked && pulling ? 9 : harpoon.phase === 'fly' ? -30 : harpoon.phase === 'back' ? 20 : 0, dt);
  player.perch.group.updateMatrixWorld();
  preys = combat.cables.targets(arena.me);
  harpoon.nerve = cargo.scars.length;
  harpoon.update(dt, player, preys, pulling);
  cargo.update(dt, hooked ? harpoon.prize : null, harpoon.torn, (p, big) => particles.spark(p, big ? 14 : 5, '#ffb35c', big ? 12 : 8));
  for (const scar of cargo.scars) if (Math.random() < dt * 5) {
    at.copy(scar).applyMatrix4(rival.body.matrixWorld);
    particles.emit(at, [WIND.x * 5 + jitter(2), 5, WIND.y * 5 + jitter(2)], { color: Math.random() < 0.2 ? '#ff6a1c' : '#1b1613', size: 1.4, grow: 7, opacity: 0.55, life: 2.6 });
    if (Math.random() < 0.3) particles.spark(at, 5, '#ffb35c', 9);
  }
  if (!seated) return;
  if (!locked()) turnHead(edge.x * 900 * dt, edge.y * 500 * dt);
  const { kick } = combat.gunner;
  look.yaw += kick.yaw;
  look.pitch = THREE.MathUtils.clamp(look.pitch + kick.pitch, LOW, 1.1);
  kick.yaw = kick.pitch = 0;
  if (hooked && pulling) shake = Math.max(shake, 0.012 * player.plan.u + strain * strain * 0.05);
  const fov = hooked ? SIGHT - 12 : SIGHT;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 5);
  camera.updateProjectionMatrix();
  player.perch.eye(camera.position);
  if (hooked) {
    // Le regard suit la prise : les mains sont prises, et le géant bouge.
    const to = at.copy(harpoon.claw).sub(camera.position);
    const off = Math.atan2(to.x, to.z) - look.yaw;
    const k = 1 - Math.exp(-2.6 * dt);
    look.yaw += Math.atan2(Math.sin(off), Math.cos(off)) * k;
    look.pitch += (THREE.MathUtils.clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)) - 0.05, LOW, 1.1) - look.pitch) * k;
  }
  // Le câble tendu fait trembler le siège.
  camera.rotation.set(look.pitch + Math.sin(clockTime * 47) * strain * 0.0025, look.yaw + Math.PI, Math.sin(clockTime * 1.3) * 0.006, 'YXZ');
  camera.updateMatrixWorld();
  if ((peeking -= dt) < 0) {
    peeking = 0.12;
    for (const t of preys) t.peek(camera.position);
    blind = harpoon.phase === 'ready' && cargo.prizes.length > 0 && !cargo.prizes.some((p) => p.clear) ? blind + 0.12 : 0;
    if (blind > 2) {
      blind = -8;
      hud.note('Ses autres pièces sont de l’autre côté : fais le tour', 4);
    }
  }
  ray.setFromCamera(pointer.set(0, 0), camera);
  aimed = owner = null;
  let least = Infinity;
  if (harpoon.phase === 'ready') for (const t of preys) {
    const prize = t.under(ray.ray);
    const d = prize ? t.at(prize, at).distanceTo(camera.position) : Infinity;
    if (d < least) [aimed, owner, least] = [prize, t, d];
  }
  tooFar = !!aimed && least > harpoon.range(player, owner);
}

/** Rallie le rival et s'arrête à bonne distance. */
let hunting = false;
/** Le titan a été présenté une fois. */
let spotted = false;
let chased = 0;
function hunt() {
  hunting = true;
  chased = 0;
  wanted = null;
  cruising = false;
}
hud.onHunt = hunt;
function chase(dt: number) {
  if (!hunting || (chased -= dt) > 0) return;
  chased = 0.6;
  const [dx, dz] = [player.position.x - rival.position.x, player.position.z - rival.position.z];
  const d = Math.hypot(dx, dz);
  const near = 58 + player.plan.handling.girth;
  if (d < near + 12) {
    hunting = false;
    player.destination = null;
    hud.note(view === 'seat' ? 'À portée : harponne-le' : touch() ? 'À portée. Touche Poste de tir pour le harponner' : 'À portée. Clic droit : monte au poste de tir', 5);
    return;
  }
  player.destination = new THREE.Vector3(rival.position.x + (dx / d) * near, 0, rival.position.z + (dz / d) * near);
  marker.position.copy(player.destination).setY(heightAt(player.destination.x, player.destination.z) + 1);
}

/** « À l'abordage ! » : ma machine se met bord à bord toute seule, dès qu'on lâche le volant. Le reprendre, ou cliquer ailleurs, l'arrête. */
let stalked: Fighter | null = null;
let course: THREE.Vector3 | null = null;
let steered = 0;
function board(dt: number) {
  const foe = assault.session.hunting(arena.me);
  if (foe !== stalked) [stalked, course, steered] = [foe, foe && new THREE.Vector3(), 0];
  else if (course && steered > 0 && (player.manual || (player.destination && player.destination !== course))) course = null;
  if (!foe || !course || player.manual || bots.auto || (steered -= dt) > 0) return;
  steered = 0.5;
  const { position, plan } = foe.machine;
  const d = position.distanceTo(player.position) || 1;
  const near = Math.min(d, plan.handling.girth + player.plan.handling.girth + 5);
  wanted = null;
  cruising = hunting = false;
  course = new THREE.Vector3(position.x + ((player.position.x - position.x) / d) * near, 0, position.z + ((player.position.z - position.z) / d) * near);
  player.destination = course;
}

const at = new THREE.Vector3();
/** Tempête provoquée à la main, qui retombe toute seule. */
let gust = 0;
let storm = 0.12;

// --- Clavier. On lit la position des touches : WASD en Suisse, ZQSD en France.
const held = new Set<string>();
const DRIVING = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'];
/** Sprinter, sauter, plonger : une touche chacun (shapes/powers.ts), et la touche Maj de droite aussi. */
const GESTURES = [...Object.values(MOVES).map((m) => m.code), 'ShiftRight'];
addEventListener('keydown', (e) => {
  // Au classement, il n'y a plus rien à conduire : on lit et on clique.
  if (e.ctrlKey || e.metaKey || e.altKey || choosing || match.result) return;
  // Éliminé : on passe d'une machine à l'autre.
  if (match.outed(arena.me) !== null && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
    const way = ['KeyA', 'ArrowLeft'].includes(e.code) ? -1 : ['KeyD', 'ArrowRight', 'Space'].includes(e.code) ? 1 : 0;
    if (way) return e.preventDefault(), match.turn(way);
  }
  if (view === 'seat') {
    if (e.code === 'KeyC' && !e.repeat) raise();
    // F lance le harpon, et le tient tendu tant qu'on appuie.
    if (e.code === 'KeyF' || e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) trigger();
    }
    const card = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (card && !e.repeat && choice.takes) pick(Number(card[1]) - 1);
    if (DRIVING.includes(e.code) && !e.repeat) {
      e.preventDefault();
      mode.flash('Personne au volant. [ClicD] pour conduire');
    }
    return;
  }
  // Espace sur un bouton garde son rôle normal.
  const onButton = e.target instanceof HTMLButtonElement;
  if (DRIVING.includes(e.code) || (GESTURES.includes(e.code) && !(onButton && e.code === 'Space'))) {
    held.add(e.code);
    e.preventDefault();
  }
  if (e.repeat) return;
  const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
  if (digit && choice.takes) pick(Number(digit[1]) - 1);
  // Au volant, on ne peut pas viser : F monte d'abord au poste, face à l'ennemi. Un deuxième appui lance.
  if (e.code === 'KeyF') sit();
  if (e.code === 'KeyE') grabNearest();
  if (e.code === 'KeyQ') ready();
  if (e.code === 'KeyC') raise();
  if (e.code === 'KeyV') setView(view === 'commander' ? 'ground' : 'commander');
});
addEventListener('keyup', (e) => {
  held.delete(e.code);
  if (e.code === 'Space' || e.code === 'KeyF') pulling = false;
  if (e.code === 'KeyQ') loose();
  if (e.code === 'KeyC') lower();
});
const drop = () => {
  swinging = false;
  combat.charge.relax(arena.me);
};
addEventListener('blur', () => (held.clear(), loose(), drop()));
/** La salve : on tient pour viser, on lâche pour tirer. Si rien ne part, on dit pourquoi. */
function ready() {
  if (combat.salvo.hold(arena.me) || !arena.me.alive) return;
  hud.note(!combat.salvo.mine.shown ? 'Salve : personne à portée' : combat.harmless(arena.me.id) ? 'Tu es à l’abri : tu ne peux toucher personne' : 'Ta salve se charge encore', 1.4);
}
const loose = () => void combat.salvo.release(arena.me);
for (const [id, down, up] of [['#salvo', ready, loose]] as const) {
  const button = document.querySelector<HTMLElement>(id)!;
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    down();
  });
  for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, up);
}
function readKeys(dt: number) {
  if (!arena.me.alive) {
    player.manual = { go: 0, turn: 0 };
    player.calm();
    // Les ordres donnés avant sa mort ne la reprennent pas à la renaissance.
    wanted = null;
    cruising = hunting = false;
    return;
  }
  // En essai, ma machine se conduit toute seule.
  if (bots.auto) return;
  if (swinging) combat.charge.press(arena.me);
  if (view === 'seat') {
    // Plus personne au volant.
    unmanned(dt);
    return;
  }
  const on = (...codes: string[]) => (codes.some((c) => held.has(c)) ? 1 : 0);
  const go = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
  const turn = on('KeyA', 'ArrowLeft') - on('KeyD', 'ArrowRight');
  if (go || turn) {
    player.manual = { go, turn };
    wanted = null;
    cruising = hunting = false;
  }
  // On lit ses cartes : la machine garde son cap toute seule.
  else if (choice.busy && !player.destination && gait && !held.size) player.manual = { go: gait, turn: 0 };
  else if (player.manual) player.manual = null;
  if (!choice.busy || go < 0) gait = go < 0 ? 0 : player.speed > 1 ? 1 : 0;
  for (const { code, wish } of Object.values(MOVES)) player.wish[wish] = held.has(code);
  player.wish.sprint ||= held.has('ShiftRight');
}

// --- Clic au sol : destination
const marker = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(TEAM).multiplyScalar(2), transparent: true, depthTest: false }));
marker.visible = false;
marker.renderOrder = 2;
marker.layers.set(OVERLAY);
scene.add(marker);

const ray = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pressed: { x: number; y: number } | null = null;
/** Doigts posés : à deux, on zoome, on ne donne pas d'ordre. */
const touching = new Set<number>();
/** Au sol, un clic est un ordre : il faut une machine en vie, dans une partie en cours. */
const commands = () => !choosing && view !== 'seat' && view !== 'deck' && arena.me.alive && !match.result;
renderer.domElement.addEventListener('pointerdown', (e) => {
  touching.add(e.pointerId);
  pressed = e.button === 0 && touching.size === 1 && commands() ? { x: e.clientX, y: e.clientY } : null;
});
for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => touching.delete(e.pointerId));
addEventListener('blur', () => touching.clear());
renderer.domElement.addEventListener('pointerup', (e) => {
  const from = pressed;
  pressed = null;
  if (match.outed(arena.me) !== null) return match.turn(1);
  if (!from || locked() || !commands() || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 6) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  order(true);
});
/** Donne l'ordre qui va avec ce que vise le rayon. `ground` : à défaut, y aller. Faux s'il n'y avait rien à ordonner. */
function order(ground: boolean) {
  const prey = aimedAt();
  const giant = prey ? null : giantAt();
  const building = prey || giant ? null : buildings.under(ray.ray);
  if (prey) {
    cruising = hunting = false;
    grab(prey);
  } else if (giant) headTo(giant);
  else if (cargo.prizes.length && ray.ray.distanceToPoint(at.copy(rival.body.position)) < 17) hunt();
  else if (building) demolish(building);
  else {
    const hit = ground ? ray.intersectObject(terrain.ground)[0] : null;
    if (!hit) return false;
    driveTo(hit.point);
  }
  return true;
}
/** Souris prise : le viseur au milieu de l'écran dit ce que ferait un clic. */
const sightline = document.querySelector<HTMLElement>('#aim')!;
let sighted = 0;
function sightUp(dt: number) {
  const free = view === 'commander' && mouse.idle && commands();
  const on = free || (locked() && view === 'commander' && commands());
  if (sightline.hidden === on) sightline.hidden = !on;
  if (!on || (sighted -= dt) > 0) return;
  sighted = 0.08;
  sightline.classList.toggle('free', free);
  if (free) return say(sightline.querySelector('span')!, 'Clique dans l’image : la souris tourne la caméra');
  pointer.set(0, 0);
  ray.setFromCamera(pointer, camera);
  const foe = combat.charge.target(arena.me, gazing());
  const site = foe ? null : aimedAt();
  hud.hovered = foe || site ? null : giantAt();
  const building = foe || site || hud.hovered ? null : buildings.under(ray.ray);
  sightline.classList.toggle('foe', !!foe);
  sightline.classList.toggle('on', !!(site || hud.hovered || building));
  say(sightline.querySelector('span')!, foe ? 'Charge' : site ? 'Attraper' : hud.hovered ? 'Y aller' : building ? 'Ronger' : '');
}
/** Va ronger ce bâtiment. */
function demolish(b: Building) {
  if (!buildings.attack(arena.me, b)) return hud.note(b.down ? 'Il n’en reste rien' : `Trop solide pour toi, il faut la taille ${b.size - 1}`, 2.4);
  wanted = null;
  cruising = hunting = false;
}
/** Met le cap sur un point du sol. */
function driveTo(point: THREE.Vector3) {
  wanted = null;
  cruising = hunting = false;
  const target = point.clone().setY(0).clampLength(0, PLAY_RADIUS);
  // Cliquer sur une ruine, c'est demander à s'en approcher.
  for (let pass = 0; pass < 4; pass++) for (const o of player.obstacles) {
    const least = o.r + player.plan.handling.girth + 1.5;
    const [dx, dz] = [target.x - o.x, target.z - o.z];
    if (Math.hypot(dx, dz) >= least) continue;
    const from = pass ? target : player.position;
    const a = Math.atan2(from.x - o.x, from.z - o.z);
    target.set(o.x + Math.sin(a) * least, 0, o.z + Math.cos(a) * least);
  }
  target.y = heightAt(target.x, target.z);
  player.destination = target;
  marker.position.copy(target).setY(target.y + 1);
}
renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons || view === 'seat' || locked()) return;
  if (!commands()) return void (renderer.domElement.style.cursor = '');
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  ray.setFromCamera(pointer, camera);
  hud.hovered = giantAt();
  renderer.domElement.style.cursor = aimedAt() || hud.hovered || buildings.under(ray.ray) ? 'pointer' : '';
});

/** Épave visée trop tôt : la machine s'approche et lance dès qu'elle peut. */
let wanted: Site | null = null;
/** L'épave sous le pointeur, avec un peu de marge. */
function aimedAt(): Site | null {
  let best: Site | null = null;
  let least = Infinity;
  for (const s of sites.list) {
    if (s.state !== 'free') continue;
    at.copy(s.at).setY(s.at.y + s.tall * 0.3);
    const d = at.distanceTo(ray.ray.origin);
    if (d < least && ray.ray.distanceToPoint(at) < s.half * 1.25 + d * 0.018) [best, least] = [s, d];
  }
  return best;
}
function grab(site: Site) {
  const verdict = feeding.launch(player, site);
  if (verdict === 'ok') {
    wanted = null;
  } else if (verdict === 'big') {
    hud.note(`Trop gros pour toi, il faut la taille ${site.size}`, 2.4);
    if (site.heart) player.destination = site.at.clone();
  }
  else if (verdict === 'busy') hud.note('Le câble est déjà pris', 1.6);
  else {
    wanted = site;
    player.destination = site.at.clone();
    marker.position.copy(site.at).setY(site.at.y + 1);
  }
}
hud.onGrab = (site) => {
  cruising = hunting = false;
  grab(site);
};

/** Le géant choisi, et les étapes qui restent sur sa traînée. */
let goal: Landmark | null = null;
let route: THREE.Vector3[] = [];
/** La machine s'y rend toute seule ; reprendre la main l'arrête sans oublier le but. */
let cruising = false;
/** Le géant sous le pointeur, s'il est assez loin pour que ce soit un cap et pas un pas de côté. */
function giantAt(): Landmark | null {
  let best: Landmark | null = null;
  let least = Infinity;
  for (const l of landmarks.list) {
    const d = l.at.distanceTo(ray.ray.origin);
    if (l.taken || l.asleep || d > least || l.at.distanceTo(player.position) < l.obstacle.r + 45) continue;
    if (ray.ray.distanceToPoint(at.copy(l.at).setY(l.at.y + l.tall * 0.5)) < Math.max(l.obstacle.r * 0.8, l.tall * 0.5)) [best, least] = [l, d];
  }
  return best;
}
function headTo(l: Landmark) {
  goal = l;
  hunting = false;
  route = ore.route(player.position, l);
  wanted = null;
  cruising = true;
  player.destination = null;
  if (l.size > player.evolution.stats.bite) hud.note(`Il faudra la taille ${l.size} pour l’ouvrir`, 3);
}
hud.onHead = headTo;
/** Enchaîne les étapes sans freiner à chacune. */
function cruise() {
  if (!goal || goal.taken) {
    goal = null;
    cruising = false;
    return;
  }
  if (!cruising || wanted) return;
  const { destination, position, plan } = player;
  const heart = sites.list.find((s) => s.heart === goal && s.state === 'free');
  // Le cœur est déjà à portée de câble : inutile de finir la traînée.
  const near = heart && !['far', 'big'].includes(feeding.judge(player, heart));
  if (!near && destination && Math.hypot(destination.x - position.x, destination.z - position.z) > plan.handling.girth + 9) return;
  const next = near ? undefined : route.shift();
  if (next) {
    player.destination = next.clone();
    marker.position.copy(next).setY(next.y + 1);
    return;
  }
  // Dernière étape : le cœur. Câble pris ou machine en l'air : on réessaie juste après.
  if (heart && feeding.judge(player, heart) === 'busy') return;
  cruising = false;
  if (heart) grab(heart);
}
/** Touche E : la plus proche à portée. */
function grabNearest() {
  const near = sites.list.filter((s) => s.state === 'free' && feeding.judge(player, s) === 'ok').sort((a, b) => a.at.distanceTo(player.position) - b.at.distanceTo(player.position))[0];
  if (near) grab(near);
  else hud.note('Rien à portée de câble', 1.6);
}

// --- Poussière, fumée, étincelles
const jitter = (n: number) => (Math.random() - 0.5) * n;
const dust = (p: THREE.Vector3, amount: number, size: number, speed: number, color = '#8a6340') => {
  if (wetAt(p.x, p.z)) return splash(particles, p, Math.random() * 7, speed, size * 1.6, amount * 0.7);
  for (let i = 0; i < amount; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.5 + Math.random() * 0.6);
    particles.emit(point.set(p.x + Math.cos(a) * size, p.y + size * 0.4, p.z + Math.sin(a) * size), [Math.cos(a) * v + WIND.x * 3, speed * Math.random() * 0.4, Math.sin(a) * v + WIND.y * 3], { color, size: size * (0.6 + Math.random() * 0.7), grow: size * (2 + Math.random() * 2.6), opacity: 0.18 + Math.random() * 0.26, life: 1.4 + Math.random() * 1.6 });
  }
};
rival.onStep = (foot, width, length) => {
  terrain.print(foot, rival.yaw, width, length);
  const near = camera.position.distanceTo(foot);
  dust(foot, near > 220 ? 2 : 16, 1.8, 10);
  shake = Math.max(shake, Math.min(1, 40 / near) * 0.4);
};

/** Démarre une partie neuve, seul, avec cette base. */
function start(base: DriveId) {
  begin({ seed: gameSeed, me: 0, seats: [{ id: 0, name: 'Toi', color: TEAM, base, bot: false, local: true }] });
}
/** Démarre une partie neuve. Avec le même `setup`, tout le monde obtient le même désert et les mêmes machines. */
function begin(setup: Setup) {
  for (const f of arena.fighters) f.machine.free();
  gameSeed = setup.seed;
  terrain.restore();
  time = 0;
  if (sites) scene.remove(sites.group);
  furnace.removeFromParent();
  headlight.removeFromParent();
  arena.open(setup);
  // Les géants d'avant s'en vont d'abord : le nouveau désert se dessine entre les seules ruines.
  landmarks?.free();
  buildings.raise(gameSeed + 21);
  const desert = match.desert(gameSeed + 9, setup.places ?? setup.seats.length);
  arena.fighters.forEach((f, i) => {
    const m = (f.machine = new Machine(new Evolution(f.base, seeded(gameSeed + 5 + f.id * 101)), f.color, 12 + f.id, (gameSeed + f.id * 613) % 9973));
    const { x, z, yaw } = desert?.starts[i] ?? spawnOf(i, setup.seats.length);
    m.land(x, z, yaw);
    scene.add(m.root);
    f.hull = f.sturdy;
    f.settle();
  });
  player = arena.me.machine;
  ore?.free();
  terrain.wipe();
  landmarks = new Landmarks(gameSeed + 9, terrain.obstacles, desert?.giants);
  landmarks.onCrumble = crumble;
  landmarks.onGroan = (l, what) => sound.giant(l, what);
  scene.add(landmarks.group);
  rival.obstacles = [...terrain.obstacles, ...arena.fighters.map((f) => f.spot)];
  ore = new Ore(gameSeed + 3, landmarks.list);
  scene.add(ore.group);
  wanted = null;
  volleys = [];
  fetched = [];
  goal = null;
  cruising = false;
  sites = new Sites(terrain, ore, landmarks.list, gameSeed);
  scene.add(sites.group);
  for (const f of arena.fighters) {
    f.feeding = new Feeding(sites);
    f.feeding.remote = !f.local;
    f.feeding.onTake = (site) => arena.claim(`site:${site.key}`, f.id);
    if (f !== arena.me) attend(f);
  }
  feeding = arena.me.feeding;
  cargo?.free();
  harpoon?.free();
  cargo = new Cargo(rival, gameSeed + 17, '#c2401f');
  harpoon = new Harpoon(rival, '#c2401f');
  scene.add(harpoon.group);
  hunting = spotted = false;
  // Le combat de la partie d'avant ne cadre pas celle-ci.
  brawler = null;
  heated = shake = glow = drawn = 0;
  powers.reset();
  for (const p of gifts.values()) discard(p.mound);
  gifts.clear();
  particles.blaze.clear();
  for (const f of arena.fighters) if (f !== arena.me) gift(f);
  connect();
  fight();
  outfit();
  hud.hideLabels();
  // Partie rejointe en route : ce qui a été pris l'est déjà ici, sans refaire le spectacle.
  if (setup.taken) match.rouse(arena.wire?.now ?? 0, true);
  for (const [key] of setup.taken ?? []) bygone(key);
  if (setup.taken) for (const thing of [landmarks, terrain]) thing.update(10);
  for (const p of parts) p.begin();
}
/** Une pièce du rival qu'un autre joueur lui a prise. */
function strip(id: string) {
  const prize = cargo.prizes.find((p) => p.id === id);
  if (!prize) return;
  if (harpoon.prize === prize) harpoon.drop();
  particles.spark(cargo.at(prize, at), 60, '#ffb35c', 20);
  discard(cargo.release(prize));
}
function bygone(key: string) {
  const [kind, id] = key.split(':');
  if (kind === 'giant') strip(cargo.all[Number(id)]);
  if (kind === 'ruin' && terrain.topples[Number(id)]) terrain.topple(terrain.topples[Number(id)], 0);
  const site = kind === 'site' && sites.list[Number(id)];
  if (!site) return;
  sites.swallow(site);
  if (site.heart) landmarks.empty(site.heart);
}

/** Quelqu'un arrive en cours de partie. */
function enlist(seat: Seat): Fighter {
  const f = new Fighter(seat);
  arena.fighters.push(f);
  // Si un robot prend sa place plus tard, il doit savoir de quelle force il est.
  arena.setup = { ...arena.setup, seats: [...arena.setup.seats.filter((s) => s.id !== seat.id), seat] };
  const m = (f.machine = new Machine(new Evolution(f.base, seeded(gameSeed + 5 + f.id * 101)), f.color, 12 + f.id, (gameSeed + f.id * 613) % 9973));
  const { x, z, yaw } = match.refuge(f);
  m.land(x, z, yaw);
  scene.add(m.root);
  f.hull = f.sturdy;
  f.settle();
  f.feeding = new Feeding(sites);
  f.feeding.remote = !f.local;
  f.feeding.onTake = (site) => arena.claim(`site:${site.key}`, f.id);
  attend(f);
  gift(f);
  regroup();
  return f;
}
/** Quelqu'un s'en va pour de bon. Ce qu'il traînait est perdu. */
function dismiss(f: Fighter) {
  for (const site of f.feeding.held) {
    sites.swallow(site);
    if (site.heart) landmarks.empty(site.heart);
  }
  ungift(f);
  f.machine.free();
  arena.fighters.splice(arena.fighters.indexOf(f), 1);
  regroup();
}
/** Chacun contourne les machines qui sont là, et plus celles qui sont parties. */
function regroup() {
  for (const f of arena.fighters) f.machine.obstacles = around(f);
  rival.obstacles = [...terrain.obstacles, ...arena.fighters.map((f) => f.spot)];
}

/** Les autres machines : de quoi les croire vraies, sans chiffres ni secousses à l'écran. */
function attend(f: Fighter) {
  const { machine: m, feeding: food } = f;
  m.obstacles = around(f);
  m.ahead = (root) => loom.prepare(root);
  crewed(m);
  m.onBody = () => {
    crewed(m);
    food.rebase(m);
    m.obstacles = around(f);
  };
  m.onStep = (foot, width, length, yaw = m.yaw) => {
    terrain.print(foot, yaw, width, length);
    if (camera.position.distanceTo(foot) > 200) return;
    if (m.plan.base === 'pattes') dust(foot, m.plan.size + 1, width * 0.32, 2 + width);
    else if (wetAt(foot.x, foot.z)) splash(particles, foot, yaw, m.speed, width, 1 + 0.4 * m.plan.size);
    else particles.wake(foot, yaw, m.speed, width, 0.8 + 0.4 * m.plan.size);
  };
  m.onClang = (p, big) => particles.spark(p, big ? 14 : 18, '#ffb35c', 6 * m.plan.u);
  m.onSpark = (p, big) => particles.spark(p, big ? 8 : 3, '#ffb35c', 4 * Math.sqrt(m.plan.u));
  m.seek = (p, radius) => ore.nearestShard(p, radius);
  food.onSwallow = (site) => {
    if (site.heart) landmarks.empty(site.heart);
    impact.gulp(m, site, false);
    if (!f.local) return;
    // Une carcasse rend ce qu'elle contient, sans bonus : sinon la ferraille se multiplierait de main en main.
    if (site.wreck) m.evolution.recover(site.scrap);
    else m.evolution.gain(Math.round(site.scrap * m.evolution.stats.loot), site.family, site.size);
    combat.feast(f, site);
    if (!site.heart) return;
    m.evolution.heart(site.family);
    if (!landmarks.list.some((l) => !l.taken && l.size <= m.evolution.size)) m.evolution.outgrow();
  };
}
/** Les gens du bord : vapeur qui fuit, coups de marteau, soudure. Assez près pour qu'on les voie. */
function crewed({ crew, plan }: Machine) {
  const out = new THREE.Vector3(), way = new THREE.Vector3();
  const seen = (p: THREE.Vector3, far: number) => {
    if (!crew.group.visible) return false;
    out.copy(p).applyMatrix4(crew.group.matrixWorld);
    return camera.position.distanceToSquared(out) < far * far;
  };
  const u = plan.u ** 0.6;
  crew.onKnock = (p) => {
    if (seen(p, 70 * u)) particles.spark(out, 5, '#ffb35c', 2.6 * u);
  };
  crew.onWeld = (p) => {
    if (!seen(p, 90 * u)) return;
    particles.spark(out, 3, '#a9d4ff', 3);
    particles.emit(out, [0, 0.3, 0], { color: '#cfe6ff', power: 4, size: 0.16 * u, heat: 1, life: 0.1 });
  };
  crew.onSteam = (p, n, dark, size) => {
    if (!seen(p, 75 * u)) return;
    way.copy(n).transformDirection(crew.group.matrixWorld);
    const v = (dark ? 0.35 : 2.3) * size, r = () => (Math.random() - 0.5) * size * 0.5;
    particles.emit(out, [way.x * v + r(), way.y * v + (dark ? 0.8 : 0.25) * size + r() * 0.4, way.z * v + r()], dark ? { color: '#2b2724', size: 0.09 * size, grow: 0.42 * size, opacity: 0.34, life: 0.8 + Math.random() * 0.7 } : { color: '#e6e1d6', size: 0.06 * size, grow: 0.62 * size, opacity: 0.4, life: 0.35 + Math.random() * 0.35 });
  };
}
/** Ce que cette machine doit contourner : les ruines qu'elle ne renverse pas, et tout ce qui roule. */
function around(f: Fighter): Obstacle[] {
  const { ram } = f.evolution.stats;
  return [...terrain.obstacles.filter((o) => !terrain.topples.some((t) => t.obstacle === o && t.size <= ram) && !buildings.ignores(f, o)), there, ...arena.fighters.filter((o) => o !== f).map((o) => o.spot)];
}
/** Ce que main prête aux modules de jeu. */
const stage: Stage = {
  arena, scene, camera, terrain, particles, chunks, hud,
  get ore() { return ore; },
  get sites() { return sites; },
  get landmarks() { return landmarks; },
  get time() { return time; },
  get storm() { return storm; },
  get choosing() { return choosing; },
  dust: (...args) => dust(...args),
  shake: (force, p) => (shake = Math.max(shake, force * (p ? Math.min(1, Math.max(40, player.plan.view * 1.5) / camera.position.distanceTo(p)) : 1))),
  changed: (f) => {
    if (f === arena.me) outfit();
    showOff(f);
  },
};
/** Les modules de jeu, dans l'ordre où ils avancent. */
const parts: Part[] = [];
/** La pleine vapeur : les chaudières écoutent les coups, rush.ts montre la vitesse, scree.ts sème ce qui défile. */
stoke(arena);
const rush = new Rush(stage);
parts.push(rush, new Scree(stage));
const combat = new Combat(stage, {
  titan: rival,
  get prizes() { return cargo; },
  get harpoon() { return harpoon; },
  get seated() { return view === 'seat'; },
  recentre: () => (arena.me.alive ? land(1) : setView('commander')),
});
parts.push(combat);
/** Les petits bonshommes : achat, abordage, pillage, réparation. */
const units = new Units(stage);
units.link(combat);
parts.push(units);
/** Grappins, passerelles, et la mêlée vue par les yeux du capitaine. */
const assault = new Assault(combat, units, renderer);
assault.session.auto = () => bots.auto;
parts.push(assault);
/** Ce que les coups font aux caisses et au regard. */
const impact = new Impact(stage, lens, rival.body);
parts.push(impact);
/** La grue de bord : elle monte les pièces que je choisis. */
const hoist = new Hoist(stage, lens);
parts.push(hoist);
/** La barre de commandes : ce que ma machine sait faire, avec quelle touche. */
const abilities = new Abilities(stage, combat, units, {
  get titan() { return cargo.prizes.length ? rival.position.distanceTo(player.position) : Infinity; },
});
parts.push(abilities, new Dial(stage));
/** Les bâtiments morts : on les ronge, ils tombent en morceaux, parfois sur toi. */
const buildings = new Buildings(stage, combat);
buildings.onQuarry = (f) => (f.machine.obstacles = around(f));
buildings.onRain = (share, by) => units.rain(share, by);
buildings.onGain = (f, scrap) => {
  f.evolution.gain(scrap);
  if (f === arena.me) sifted += scrap * f.evolution.stats.greed;
};
parts.push(buildings);
// Ma machine est détruite : ses lampes restent dans la scène, éteintes, pour ne pas tout recompiler.
arena.on('down', ({ who }) => {
  (who === arena.me.id ? powers : gifts.get(arena.fighter(who)!))?.rest();
  if (who !== arena.me.id) return;
  scene.add(furnace, headlight, headlight.target);
  headlight.intensity = 0;
  wanted = goal = null;
  cruising = hunting = false;
  player.destination = null;
});
/** Les autres joueurs : la ligne, l'écran du salon, et les noms au-dessus des machines. */
const online = new Online(stage, {
  giant: rival,
  launch: (setup) => {
    choose(false);
    begin(setup);
    land(1.3);
  },
  home: () => choose(true),
  enlist,
  dismiss,
  reframe: () => setView('commander'),
});
parts.push(online);
/** La carte en papier (touche M). Les modules y posent leurs marques avec `mapScreen.mark`. */
const mapScreen = new Chart(stage, {
  get goal() { return goal; },
  get titan() { return cargo.prizes.length ? rival.body.position : null; },
  get moment() { return match.staged ? match.now : null; },
  go: (x, z) => driveTo(at.set(x, 0, z)),
  headTo,
});
const wayside = new Wayside(stage);
parts.push(mapScreen, wayside);
// Une démolition se voit de loin : la carte la note tant qu'on y travaille.
buildings.onDust = (b) => mapScreen.mark(`bati:${b.index}`, b.at.x, b.at.z, 'feu', { radius: b.r });
buildings.onQuiet = (b) => mapScreen.unmark(`bati:${b.index}`);
combat.onWreck = ({ key, at: p, wreck }) => mapScreen.mark(key, p.x, p.z, 'carcasse', { color: wreck?.color });
arena.on('taken', ({ key }) => mapScreen.unmark(key.replace(/^site:/, '')));
const names = new Names(stage, (f) => combat.board.names(f));
const match = new Match(stage);
match.engaged = (f) => !!assault.session.of(f);
match.spared = (f) => combat.kneeling(f) || assault.session.gripped(f);
const bots = new Bots(stage, match);
parts.push(match, bots);
/** Les conseils du premier match, un à la fois. */
const guide = new Guide(stage, {
  get goal() { return goal; },
  get seated() { return view === 'seat'; },
  get map() { return mapScreen.open; },
  get wall() { return buildings.list.some((b) => !b.down && Math.hypot(b.at.x - player.position.x, b.at.z - player.position.z) < b.r + 45 && buildings.bite(arena.me, b) >= 1); },
  get gnawing() { return !!buildings.target(arena.me); },
  get crew() { return units.aboard(arena.me).total; },
  get fought() { return heated > 0; },
  get titan() { return cargo.prizes.length ? rival.position.distanceTo(player.position) : Infinity; },
});
parts.push(guide);
/** Le tuto, à la Casse. */
const school = new School(stage, combat, units, assault, {
  get seated() { return view === 'seat'; },
  play: () => {
    begin(table.setup(Math.floor(Math.random() * 1e9), player.plan.base));
    land(1.3);
  },
  home: () => choose(true),
  learned: () => guide.graduate(),
});
combat.truce = school.truce;
parts.push(school);
/** Le son écoute tout le reste : il passe en dernier. */
const sound = new Sound(combat, units, buildings, match);
parts.push(sound);
assault.sound = (id, options) => sound.shot(id, options);
assault.speaker = () => sound.desk;
assault.fallen = () => [40, 24, 12][quality.grade.plain] ?? 12;
assault.release = () => mouse.free();
assault.over = () => !!match.result;
combat.charge.gaze = facing;
combat.charge.auto = () => bots.auto;
combat.charge.nerve = (f) => bots.nerve(f);
// Elle chauffe : un sifflet, qu'on entend de loin chez les autres. Elle part : la chaudière se vide d'un coup.
combat.charge.onHeat = (f) => f !== arena.me && sound.shot('sifflet', { at: f.machine.position, gain: 0.55, rate: [1.25, 1.05, 0.85][f.machine.plan.size - 1] });
combat.charge.onRush = (f) => sound.shot('jet', { at: f.machine.position, gain: 1.2, rate: [1.1, 0.9, 0.75][f.machine.plan.size - 1] });
combat.charge.onMeet = (by, who, verdict, force) => {
  impact.meet(by, who, verdict, force);
  sound.meet(by, who, verdict, force);
};
combat.armour.onPlate = (where, left) => sound.play('tole', where, 0.7 + 0.12 * left);
sound.boarding = assault.session;
hoist.onSound = (name, at, rate) => sound.play(name, at, rate);
// Ma salve a touché : un coup de masse sur ma propre tôle, pour l'entendre même de loin.
combat.board.onSalvo = () => sound.play('massif', player.position, 1.35);
match.onReplay = (seed) => {
  begin({ ...arena.setup, seed });
  land(1.3);
};
match.board.onLeave = () => (arena.wire ? online.leave() : choose(true));
match.onRematch = () => online.link?.say({ k: 'replay' });
combat.allowed = match.allows;
combat.shelter = match.shelter;
combat.worthwhile = match.worthwhile;
combat.final = () => match.lastLife;
blur.movers.push(combat.shards.mesh, combat.slabs.mesh, combat.shells.group);
combat.outed = match.outed;
combat.running = () => match.running;
combat.stakes.leader = () => match.leader;
/** Ce que les robots savent faire de leurs mains. */
Object.assign(means, {
  price: (f, kind) => units.price(f, kind),
  buy: (f, kind) => units.buy(f, kind),
  board: (f, target) => !assault.session.order(f, target),
  retreat: (f) => assault.session.drop(f),
  aboard: (f) => units.aboard(f).total,
  raiders: (f) => units.raiders(f).length,
  harpoon: (f, target) => combat.grapple(f, target),
  salvo: (f, hold) => combat.salvo.order(f, hold),
  rival: (f) => combat.charge.target(f),
  charge: (f, p) => combat.charge.order(f, p),
  charging: (f) => combat.charge.heating(f) || !!combat.charge.rushing(f),
  reach: (f) => combat.charge.reach(f),
  split: (f) => combat.armour.open(f) > 0,
  kneeling: (f) => combat.kneeling(f),
  moored: (f) => !!assault.session.of(f),
  hooked: (f) => !!assault.session.against(f),
  brawn: (f) => assault.session.force(f),
  fighting: (f) => combat.firing.has(f),
  attackers: (f) => [...combat.firing].filter(([, prey]) => prey === f).map(([o]) => o),
  shells: () => combat.shells.threats,
  feast: (f, s) => combat.feast(f, s),
  sheltered: (f) => combat.of(f).safe > 0 || assault.session.spared(f),
  lame: (f) => combat.jammed(f, 'train'),
  titan: () => (cargo.prizes.length ? rival.body.position : null),
  detour,
  buildings: () => buildings.list,
  gnaw: (f, b) => buildings.work(f, b as Building),
} satisfies Partial<Means>);
/** À appeler après chaque changement de corps ou de pièce d'une machine simulée ici. */
function showOff(f: Fighter) {
  if (f !== arena.me) f.machine.obstacles = around(f);
  arena.tell('kit', { who: f.id, kit: f.evolution.kit });
}
arena.on('kit', ({ who, kit }) => {
  const f = arena.fighter(who);
  if (!f || f.local) return;
  const same = sameBody(f.evolution.kit, kit);
  const lost = [...f.evolution.pieces.keys()].filter((id) => !kit.pieces.some(([k]) => k === id));
  f.evolution.wear(kit);
  if (same) {
    for (const id of lost) f.machine.unfit(id);
    return f.machine.equip();
  }
  f.machine.rebuild();
  f.feeding.rebase(f.machine);
});
arena.on('taken', ({ key, who }) => {
  const [kind, id] = key.split(':');
  const f = arena.fighter(who);
  if (kind === 'ruin') {
    const t = terrain.topples[Number(id)];
    if (f && !t.fall) terrain.topple(t, Math.atan2(t.obstacle.x - f.machine.position.x, t.obstacle.z - f.machine.position.z));
  }
  if (kind !== 'site') return;
  // Une carcasse porte un nom à elle : elle n'existait pas au début de la partie.
  const site = sites.list.find((s) => s.key === key.slice(5));
  if (!f || f.local || !site || site.state === 'gone') return;
  // Un autre a été plus rapide : mon câble revient bredouille.
  for (const o of arena.fighters) if (o !== f) o.feeding.forfeit(site);
  f.feeding.reel(f.machine, site);
});
/** Les autres machines avancent, mangent et grattent. */
function others(dt: number) {
  for (const f of arena.fighters) if (f !== arena.me) guard(`machine ${f.id}`, () => {
    const { machine: m, feeding: food } = f;
    m.gale = player.gale;
    m.update(dt, food.grinding);
    if (choosing || !f.alive) return;
    graze.update(dt, f, ore, terrain);
    food.update(dt, m);
    m.gaping = food.entering && m.plan.intake.mode === 'front';
    m.drag = Math.max(food.load, m.bounty * 0.4);
    gifts.get(f)?.update(dt, m);
    if (!f.local) return;
    for (const [i, t] of terrain.topples.entries()) {
      if (t.fall || t.size > m.evolution.stats.ram || Math.abs(m.air) > 2) continue;
      if (Math.hypot(t.obstacle.x - m.position.x, t.obstacle.z - m.position.z) > t.obstacle.r * 0.8 + Math.max(m.plan.handling.girth, m.plan.l * 0.5)) continue;
      arena.claim(`ruin:${i}`, f.id);
      m.evolution.gain(t.scrap);
    }
  });
}

/** Tout ce que la machine provoque autour d'elle. */
function connect() {
  const stomps = player.plan.base === 'pattes';
  player.onStep = (foot, width, length, yaw = player.yaw) => {
    terrain.print(foot, yaw, width, length);
    const { size } = player.plan;
    if (stomps) dust(foot, 6 + size * 3, width * 0.32, 2 + width);
    else if (wetAt(foot.x, foot.z)) splash(particles, foot, yaw, player.speed, width, 1.6 + 0.45 * size);
    else particles.wake(foot, yaw, player.speed, width, 1.4 + 0.45 * size);
    if (stomps) shake = Math.max(shake, 0.05 * (size - 1));
  };
  player.onClang = (p, big) => {
    const { u } = player.plan;
    particles.spark(p, big ? 18 : 14, '#ffb35c', 6 * u);
    particles.emit(p, [0, 0.4, 0], { color: '#ffb35c', power: 2.5, size: 0.45 * u, heat: 1, life: 0.1 });
    dust(at.set(p.x, heightAt(p.x, p.z), p.z), big ? 4 : 7, 0.9 * u, 5 * u);
    shake = Math.max(shake, big ? 0.22 * u : 0.16 * u);
  };
  player.seek = (p, radius) => ore.nearestShard(p, radius);
  player.onSpark = (p, big) => {
    const { u } = player.plan;
    particles.spark(p, big ? 16 : 5, '#ffb35c', (big ? 6 : 3) * Math.sqrt(u));
    if (big) shake = Math.max(shake, 0.04 * u);
  };
  player.pack.onSnatch = (p) => {
    dust(p, 3, 0.5, 3);
    fetched.push(...ore.crush(p.x, p.z, 0.6));
  };
  player.pack.onFetch = (p) => {
    // Un débris déjà détruit par une tourelle ne rapporte rien.
    if (!fetched.pop()) return;
    chunks.toss(p, 1.1 * Math.sqrt(player.plan.u));
    bring(player.plan.size * 2.5);
  };
  player.crew.onWeld = weld;
  // Le corps neuf arrive quelques images après la carte.
  player.ahead = (root) => loom.prepare(root);
  player.onBody = () => {
    feeding.rebase(player);
    outfit();
  };
  feeding.onSwallow = (site) => {
    const { u } = player.plan;
    const worth = Math.round(site.scrap * (site.wreck ? 1 : player.evolution.stats.loot));
    if (site.wreck) player.evolution.recover(worth);
    else player.evolution.gain(worth, site.family, site.size);
    combat.feast(arena.me, site);
    if (site.heart) {
      landmarks.empty(site.heart);
      player.evolution.heart(site.family);
      if (!landmarks.list.some((l) => !l.taken && l.size <= player.evolution.size)) player.evolution.outgrow();
      hud.note(landmarks.left || arena.setup.school ? `Cœur arraché : ${site.heart.name}` : 'Le désert est vidé. Il est à toi.', 5);
    }
    impact.gulp(player, site, true);
    if (site.heart) lens.punch(5);
    hud.pop(`+${worth}`, FAMILIES[site.family].color);
    shake = Math.max(shake, 0.12 * u);
  };
  feeding.onBite = (site) => {
    particles.spark(at.copy(site.at).setY(site.at.y + site.tall * 0.5), 9, '#efa65c', 5);
    shake = Math.max(shake, 0.12 * player.plan.u);
  };
  feeding.onDrag = (site, force) => {
    if (Math.random() > 0.75) return;
    const k = site.half;
    at.set(site.at.x + jitter(k * 2), site.at.y + 0.2, site.at.z + jitter(k * 2));
    particles.emit(at, [jitter(2) + WIND.x, (0.6 + Math.random() * 1.8) * force * Math.sqrt(k), jitter(2) + WIND.y], { color: '#a87b4c', size: 0.25 * k, grow: 1.15 * k, opacity: 0.3, gravity: 3, life: 0.95 });
    if (force < 1 && Math.random() < 0.3) terrain.furrow(site.at, Math.atan2(player.position.x - site.at.x, player.position.z - site.at.z), k * 0.8, 1);
  };
}
/** Ce que le harpon provoque à l'écran. */
function fight() {
  harpoon.onHook = (p) => {
    particles.spark(p, 46, '#ffb35c', 15);
    dust(p, 8, 1.2, 6, '#5a4634');
    lens.kick(heading.subVectors(p, camera.position).normalize(), 0.7);
    shake = Math.max(shake, 0.12);
    hud.note('Accroché !', 1.4);
  };
  harpoon.onMiss = (p) => {
    dust(p, 10, 0.9, 6);
    particles.spark(p, 8, '#ffb35c', 7);
  };
  harpoon.onSnap = (p, why) => {
    lens.kick(heading.subVectors(camera.position, p).normalize(), 1);
    particles.spark(p, 40, '#ff7a2a', 18);
    shake = Math.max(shake, 0.25);
    hud.note({
      tension: 'Le câble a cassé. Lâche quand il tire.',
      scie: 'Ils ont scié le câble. La pièce a pris du jeu, recommence.',
      plongee: 'Il a plongé, le câble a cassé',
      saut: 'Il a sauté, le câble a cassé',
      loin: 'Trop loin, le câble a cassé',
    }[why], 3.5, '#ff6a4a');
  };
  harpoon.onTear = (prize, p, target) => {
    hud.note(`Arraché : ${PIECES[prize.id].name} !`, 3, pieceColor(prize.id));
    if (target.who) return combat.cables.tore(prize, p, target, arena.me);
    arena.claim(combat.titan.key(prize.id), arena.me.id);
    lens.punch(5);
    particles.spark(p, 90, '#ffb35c', 26);
    for (let i = 0; i < 22; i++) particles.emit(at.copy(p).add(point.set(jitter(8), jitter(8), jitter(8))), [jitter(16), jitter(12) + 4, jitter(16)], { color: i % 3 ? '#2a1d14' : '#ff6a1c', power: i % 3 ? 1 : 3, size: 2.2, grow: 8, opacity: 0.6, life: 1.5 });
    shake = Math.max(shake, 0.5);
    // Il détale à l'opposé : la pièce suivante se mérite.
    combat.titan.bolt(arena.me, Math.random() < 0.5 ? -1 : 1, true);
  };
  harpoon.onLand = (prize, p, target) => {
    const { evolution, plan } = player;
    const { rarity, big, what } = PIECES[prize.id];
    particles.spark(p, 24, '#ffb35c', 7 * plan.u);
    player.rock(-Math.sin(player.yaw), -Math.cos(player.yaw), 0.2);
    lens.punch(-2.5);
    // Une pièce de machine n'est à moi que si son propriétaire l'a vraiment perdue.
    const got = target.who ? combat.cables.landed(prize, target, arena.me) : arena.owner(combat.titan.key(prize.id)) !== arena.me.id || !arena.me.alive ? 'perdue' : evolution.steal(prize.id) ? 'soudee' : 'ferraille';
    if (got === 'perdue') return arena.me.alive ? hud.note('Un autre l’a eue avant toi', 3) : undefined;
    if (got === 'soudee') {
      player.equip();
      outfit();
      if (!target.who) showOff(arena.me);
      hud.note(`${pieceName(prize.id, evolution.base)} : ${big} ${what}`, 5, pieceColor(prize.id));
    } else {
      const worth = { commun: 30, rare: 60, epique: 120, legendaire: 300 }[rarity];
      if (!target.who) evolution.gain(worth);
      hud.pop(`+${worth}`, pieceColor(prize.id));
    }
    if (target.who) return;
    const left = cargo.prizes.length;
    setTimeout(() => cargo.prizes.length === left && hud.note(left ? 'Le Titan s’enfuit. Rattrape-le !' : 'Le Titan n’a plus rien à voler', 4), 4500);
  };
  harpoon.onSwerve = (side) => {
    // Il se jette de côté, et file un moment dans cette direction.
    combat.titan.bolt(arena.me, side, false);
    for (const vent of rival.model.exhausts) {
      vent.getWorldPosition(at);
      for (let i = 0; i < 4; i++) particles.emit(at, [jitter(4), 12 + Math.random() * 8, jitter(4)], { color: '#d8cdbd', size: 1.6, grow: 8, opacity: 0.5, life: 1.3 });
    }
    shake = Math.max(shake, 0.1);
  };
  harpoon.onSaw = (p) => particles.spark(p, 7, '#ffe2b0', 9);
}

/** Un géant bouge, meurt ou sort du sable : de la poussière là où ça se passe, et le sol qui gronde. */
function crumble(l: Landmark, p: THREE.Vector3, force: number) {
  const near = Math.min(1, 45 / p.distanceTo(player.position)) * (0.4 + 0.3 * l.size);
  shake = Math.max(shake, near * (force > 0.2 ? 0.34 * force : 0.07));
  const s = (force > 0.2 ? 1 + force * 2.2 : 1.7) * (0.6 + 0.4 * l.size);
  for (let i = 0; i < (force > 0.2 ? 5 + force * 6 : 1); i++) {
    const a = force > 0.2 ? Math.random() * 6.283 : Math.atan2(p.x - l.at.x, p.z - l.at.z);
    const v = (force > 0.2 ? 5 + force * 7 : 3.5) * (0.5 + Math.random());
    particles.emit(p, [Math.sin(a) * v + WIND.x * 2, 1.2 + Math.random() * 3, Math.cos(a) * v + WIND.y * 2], { color: Math.random() < 0.5 ? '#9a7147' : '#80603f', size: s, grow: s * 2.6, opacity: 0.42, life: 2.4 + Math.random() * 1.6 });
  }
}
const weld = (p: THREE.Vector3) => {
  at.copy(p).applyMatrix4(player.crew.group.matrixWorld);
  particles.spark(at, 3, '#a9d4ff', 3);
  particles.emit(at, [0, 0.3, 0], { color: '#cfe6ff', power: 4, size: 0.16 * player.plan.u ** 0.7, heat: 1, life: 0.1 });
};
/** Après une naissance ou une croissance : lumières, obstacles, caméra. */
function outfit() {
  const { plan, body } = player;
  const { u, w, h, l, intake } = plan;
  // Tant que le corps neuf n'est pas là, elles attendent éteintes dans la scène : une lampe cachée ferait tout recompiler.
  (body.visible ? body : scene).add(furnace, headlight, headlight.target);
  furnace.position.set(intake.at[0], intake.at[1] + (intake.mode === 'top' ? 0.5 * u : 0), intake.at[2]);
  furnace.distance = 9 * u;
  headlight.position.set(w * 0.2, h * 0.9, l * 0.4);
  headlight.target.position.set(0, -h, l * 0.5 + 24 * u);
  headlight.distance = 60 * u;
  headlight.intensity = body.visible ? 260 * u * u : 0;
  controls.minDistance = shape().view * 0.45;
  controls.maxDistance = shape().view * 2.6 * roomy();
  // Un corps neuf vient avec un équipage neuf.
  player.crew.onWeld = weld;
  // Les ruines qu'on peut renverser ne se contournent plus.
  player.obstacles = around(arena.me);
  const reach = THREE.MathUtils.clamp(plan.view * 1.9, 60, 130);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -reach;
  sun.shadow.camera.right = sun.shadow.camera.top = reach;
  sun.shadow.camera.updateProjectionMatrix();
}

/** Une ruine qui ne résiste pas : elle tombe, et elle rapporte. */
function knock(t: (typeof terrain.topples)[number]) {
  const { position, evolution } = player;
  const { x, z } = t.obstacle;
  terrain.topple(t, Math.atan2(x - position.x, z - position.z));
  arena.claim(`ruin:${terrain.topples.indexOf(t)}`, arena.me.id);
  evolution.gain(t.scrap);
  hud.pop(`+${t.scrap}`, '#efe3cd');
  at.set(x, heightAt(x, z), z);
  const ground = at.clone();
  particles.spark(at.setY(at.y + 1), 14, '#ff9a3c', 7);
  dust(ground, 6, 1.4, 4);
  shake = Math.max(shake, 0.4);
}

/** La poussière part sous les traverses à l'impact, perpendiculairement à la chute. */
function strikeSand(t: (typeof terrain.topples)[number]) {
  const long = t.size === 3 ? 36 : 15;
  const dx = Math.cos(t.toward), dz = -Math.sin(t.toward);
  for (let i = 0; i < 9; i++) {
    const reach = (i + 1) / 9;
    at.set(0, 3 + (long - 3) * reach, 0).applyMatrix4(t.object.matrix);
    const floor = heightAt(at.x, at.z);
    if (at.y > floor + 3) continue;
    at.y = floor + 0.2;
    for (const side of [-1, 1]) {
      const speed = side * (1.4 + reach * 4 + Math.random());
      particles.emit(at, [dx * speed + WIND.x, 0.9 + reach * 2, dz * speed + WIND.y], {
        color: '#aa8058', size: 1 + reach, grow: 3 + reach * 3, life: 1.6 + Math.random(), opacity: 0.39, gravity: 1.5,
      });
    }
    if (i % 3 === 2) particles.spark(at, 5, '#d79b68', 3 + reach * 3);
    shake = Math.max(shake, 0.24 * Math.max(0, 1 - player.body.position.distanceTo(at) / 70));
  }
}

/** Ce que les transformations font au désert. */
const powers = new Powers({
  get ore() { return ore; },
  get sites() { return sites; },
  terrain,
  gain: (scrap, family, points) => player.evolution.gain(scrap, family, points),
  take: (site) => feeding.onTake(site),
  feast: (site) => combat.feast(arena.me, site),
  get aloft() { return feeding.aloft; },
  bring: (scrap) => bring(scrap),
  knock,
  pop: (text, family) => hud.pop(text, FAMILIES[family].color),
  dust,
  puff: (p, v, size, life, color = '#a87b4c') => particles.emit(p, v, { color, size, grow: size * 3.4, opacity: 0.45, gravity: 4, life }),
  spark: (p, amount, speed) => particles.spark(p, amount, '#ffb35c', speed),
  toss: (p, size) => chunks.toss(p, size),
  shake: (force) => (shake = Math.max(shake, force)),
});
scene.add(powers.mound, powers.mark.group);
/** Les mêmes pouvoirs pour les autres machines, sans chiffres à l'écran. */
const gifts = new Map<Fighter, Powers>();
function gift(f: Fighter) {
  const earn = (scrap: number, family?: Site['family'], points?: number) => f.local && f.evolution.gain(scrap, family, points);
  const p = new Powers({
    get ore() { return ore; },
    get sites() { return sites; },
    terrain,
    gain: earn,
    bring: (scrap) => earn(scrap),
    take: (site) => f.feeding.onTake(site),
    feast: (site) => f.local && combat.feast(f, site),
    get aloft() { return f.feeding.aloft; },
    knock: (t) => {
      if (t.fall) return;
      arena.claim(`ruin:${terrain.topples.indexOf(t)}`, f.id);
      earn(t.scrap);
    },
    pop: () => {},
    dust,
    puff: (q, v, size, life, color = '#a87b4c') => particles.emit(q, v, { color, size, grow: size * 3.4, opacity: 0.45, gravity: 4, life }),
    spark: (q, amount, speed) => particles.spark(q, amount, '#ffb35c', speed),
    // Les débris projetés filent vers ma gueule : ceux des autres restent chez eux.
    toss: () => {},
    shake: (force) => stage.shake(force, f.machine.position),
  }, false, !f.local);
  p.onStomp = (q, radius, force) => slam(f, q, radius, force);
  scene.add(p.mound);
  gifts.set(f, p);
}
function ungift(f: Fighter) {
  const old = gifts.get(f);
  if (old) discard(old.mound);
  gifts.delete(f);
}
// Une machine change de mains : ses pouvoirs agissent là où elle est simulée, et se montrent seulement ailleurs.
arena.on('owner', ({ who }) => {
  const f = arena.fighter(who);
  if (!f || f === arena.me) return;
  ungift(f);
  gift(f);
});
/** L'onde d'une retombée : les autres machines encaissent, et tout contre le titan, ses pièces prennent du jeu. */
function slam(f: Fighter, p: THREE.Vector3, radius: number, force: number) {
  combat.stomp(p, radius, force, f);
  const [dx, dz] = [rival.position.x - p.x, rival.position.z - p.z];
  const d = Math.hypot(dx, dz) || 1;
  if (!f.local || force < 0.2 || d > radius + 24) return;
  arena.tell('lurch', { by: f.id, side: (Math.sin(rival.yaw) * dz - Math.cos(rival.yaw) * dx > 0 ? -1 : 1) * 1.6 * force, torn: false, x: rival.position.x + (dx / d) * 90, z: rival.position.z + (dz / d) * 90 });
  for (const prize of cargo.prizes) {
    arena.tell('prick', { by: f.id, piece: prize.id, worn: 0.35 * force });
    particles.spark(cargo.at(prize, at), 24, '#ffb35c', 16);
  }
  if (f === arena.me && cargo.prizes.length) hud.note('Le choc desserre les pièces du titan', 3);
}
powers.onStomp = (p, radius, force) => slam(arena.me, p, radius, force);

/** Prend une carte : la pièce se soude, ou la machine entière change de corps. */
function pick(index: number) {
  if (!arena.me.alive) return combat.keep(index);
  if (choosing || player.busy) return;
  const { evolution } = player;
  const offer = evolution.choose(index);
  if (!offer) return;
  hud.taken(index);
  choice.took();
  if (offer.kind === 'piece') {
    const name = pieceName(offer.id, evolution.base);
    const { rarity, big, what } = PIECES[offer.id];
    // La plaque tombe avec la pièce, au moment du choc.
    hoist.expect(player, offer.id, { title: big, line: `${what}. ${name}`, color: pieceColor(offer.id), grand: rarity === 'legendaire' });
    player.equip();
    outfit();
    showOff(arena.me);
    return;
  }
  player.rebuild();
  feeding.rebase(player);
  player.crew.onWeld = weld;
  outfit();
  showOff(arena.me);
  if (offer.kind === 'shape') hoist.forge(player, { title: SHAPES[offer.id].name, line: plain(`${SHAPES[offer.id].big} ${SHAPES[offer.id].what}`), color: PATHS[SHAPES[offer.id].path].color, grand: true });
  else hoist.forge(player, { title: `Taille ${evolution.size}`, line: BASES[evolution.base].forms[offer.form].name, color: '#f2a03d', grand: true });
  impact.changed(arena.me);
  shake = Math.max(shake, 0.45);
}
hud.onPick = pick;
/** Quand choisir : la plaque du bas, le temps qui ralentit, et « Ma machine ». */
const choice = new Choice(hud, {
  get me() { return arena.me; },
  get online() { return online.playing || !!arena.wire; },
  get away() { return choosing || mapScreen.open || !!match.result || menu.shown; },
  get seated() { return view === 'seat'; },
  get fought() { return heated > 0; },
  get hooked() { return [...combat.cables.live.values()].some((c) => c.who === arena.me.id && c.phase === 'hooked'); },
  cue: (id) => void (id === 'palier' ? sound.shot('choix', { v: 3 }) : sound.shot('papier', { rate: id === 'ouvre' ? 1 : 0.86, gain: 0.7 })),
});
parts.push(choice);
arena.on('hurt', ({ who, by, amount }) => who === arena.me.id && by !== who && choice.hurt(amount / arena.me.sturdy));
/** Les cartes vivantes : la pièce proposée, posée sur ma vraie machine. */
const showcase = new Showcase(renderer, loom, () => player);
hud.onDeal = (offers, cards) => showcase.deal(quality.grade.plain ? [] : offers, cards);

const bodyPoint = (p: THREE.Vector3) => at.copy(p).applyMatrix4(player.body.matrixWorld);
let smoke = 0;
let vent = 0;
let blown = 0;
let plumes = 0;
let dredged = 0;
let discharged = 0;
/** Secondes avant qu'une cheminée crache, et laquelle. */
let belch = 2;
let belcher = 0;
const heading = new THREE.Vector3();
const point = new THREE.Vector3();
function exhale(dt: number) {
  const { u } = player.plan;
  const puffs = 7 + Math.abs(player.speed) * 2.4;
  smoke += dt * puffs;
  while (smoke > 1) {
    smoke--;
    const vents = player.exhausts;
    const k = u * 0.32;
    // Chacune son tour : au hasard, une cheminée crache par paquets.
    vents[++vent % vents.length].getWorldPosition(at);
    particles.plume(at, player.yaw, player.speed, smoke / puffs, 4.5 * (0.4 + k), { color: '#231c18', size: 0.9 * k, grow: 5.2 * k, opacity: 0.5 - 0.2 * Math.min(1, Math.abs(player.speed) / 14), life: 2.6 });
  }
  // De temps en temps une cheminée s'enflamme ; à fond, toutes crachent le feu.
  const { exhausts } = player;
  if ((belch -= dt) < -0.45) belch = 1.2 + Math.random() * 3.4, belcher = Math.floor(Math.random() * exhausts.length);
  const going = { x: Math.sin(player.yaw) * player.speed, z: Math.cos(player.yaw) * player.speed };
  exhausts.forEach((o, i) => {
    if (!player.sprinting && (belch > 0 || i !== belcher)) return;
    const k = u * 0.32;
    particles.blaze.burn(player, 70 + i, o.getWorldPosition(at), { wide: 0.75 * k, tall: (player.sprinting ? 3.6 : 2.4) * k, going, soot: 0 });
  });
  // Voiles de sable qui passent au ras du sol, et devant l'objectif quand ça souffle.
  blown += dt * (8 + storm * 46);
  camera.getWorldDirection(heading);
  while (blown > 1) {
    blown--;
    const ahead = 25 + Math.random() * 130;
    at.set(camera.position.x + heading.x * ahead + jitter(130) - WIND.x * 25, 0, camera.position.z + heading.z * ahead + jitter(130) - WIND.y * 25);
    at.y = heightAt(at.x, at.z) + Math.random() ** 2 * (4 + storm * 40);
    const v = 14 + storm * 22 + Math.random() * 8;
    particles.emit(at, [WIND.x * v, jitter(2), WIND.y * v], { color: '#96693e', size: 3 + storm * 5, grow: 9, opacity: 0.07 + storm * 0.13, life: 2 + Math.random() * 1.6 });
  }
  grains.update(dt, camera, storm);
  // Une épave ne trahit sa présence que par un mince filet, et de près.
  plumes += dt * 2.2;
  if (plumes > 1) {
    plumes--;
    for (const s of sites.list) {
      if (s.state !== 'free' || Math.hypot(s.at.x - player.position.x, s.at.z - player.position.z) > 105) continue;
      at.copy(s.at).setY(s.at.y + s.tall * 0.5);
      const k = 0.4 + s.size * 0.3;
      particles.emit(at, [jitter(0.4) + WIND.x, 2 + k, jitter(0.4) + WIND.y], { color: '#3a2c22', size: 0.4 * k, grow: 1.8 * k, opacity: 0.34, life: 3 });
    }
  }
  // Les géants fument de loin : c'est un cap, même derrière une dune. Le Titan, lui, fume par toutes ses cheminées.
  columns.update([...landmarks.plumes(), ...rival.plumes()]);
  // La gueule crache des étincelles, les cheminées des flammes.
  if (feeding.grinding) {
    const [ix, iy, iz] = player.plan.intake.at;
    if (Math.random() < dt * 30) particles.spark(bodyPoint(point.set(ix + jitter(player.plan.intake.w), iy + jitter(u), iz)), 7, Math.random() < 0.7 ? '#ff9a3c' : '#ffe2b0', 7 * u);
    if (Math.random() < dt * 16) particles.emit(bodyPoint(point.set(ix + jitter(player.plan.intake.w), iy, iz + 0.4 * u)), [jitter(4), 2 + Math.random() * 3 * u, jitter(4)], { color: '#2a1d14', size: 0.6 * u, grow: 2.4 * u, opacity: 0.5, life: 1.4 });
    let slot = 80;
    for (const id of ['flammes', 'brasero'] as const) for (const { at: p, way } of player.flames(id)) particles.blaze.burn(player, slot++, p, { wide: 0.42 * u, tall: 2.6 * u, out: way, jet: 0.8, soot: 0.3 });
    shake = Math.max(shake, 0.035 * u);
  }
  let nozzle = 100;
  if (player.sprinting) for (const id of ['reacteur', 'cracheur', 'avion'] as const) for (const { at: p, way } of player.flames(id)) {
    const force = id === 'cracheur' ? 1.8 : 1;
    particles.blaze.burn(player, nozzle++, p, { wide: 0.4 * u * force, tall: 3.4 * u * force, out: way, jet: 0.7, soot: 0.25 });
    if (Math.random() < dt * 30) dust(point.copy(p).setY(heightAt(p.x, p.z)), 1, 0.6 * u, 6 * u);
  }
  // Le front de coupe et les rejets n'ont pas le même débit : le filtre se vide à l'arrêt.
  if (!player.busy && !player.air) {
    const k = player.sifter.radius;
    const back = [-Math.sin(player.yaw), -Math.cos(player.yaw)];
    dredged += dt * 44 * player.sifter.flow;
    while (dredged > 1) {
      dredged--;
      scatterAcross(player.sifter, player.yaw, at);
      const v = (1 + Math.random() * 2.4) * Math.sqrt(k);
      particles.emit(at, [back[0] * v + jitter(1.4), 1.2 + Math.random() * 2.6 * Math.sqrt(k), back[1] * v + jitter(1.4)], { color: wetAt(at.x, at.z) ? '#a39d8d' : Math.random() < 0.5 ? '#a87b4c' : '#8a6340', size: 0.32 * k, grow: 1.5 * k, opacity: 0.5, gravity: 5, life: 0.9 });
    }
    discharged += dt * 32 * player.sifter.discharge;
    while (discharged >= 1) {
      discharged--;
      player.sifter.spill(at);
      const carry = Math.max(0, player.speed) * 0.58;
      particles.emit(at, [jitter(0.5) - back[0] * carry, -0.5, jitter(0.5) - back[1] * carry], { color: '#c79a66', size: 0.2 * k, grow: 0.9 * k, opacity: 0.3, gravity: 4, life: 0.8 });
    }
    if (Math.random() < dt * player.bounty * 6 * player.sifter.flow) particles.spark(scatterAcross(player.sifter, player.yaw, at), 2 + Math.random() * 3, '#efac65', 3 * Math.sqrt(u));
  }
}

/** Baisse la définition quand le PC ne suit pas, plutôt que de laisser le jeu saccader. */
let choosing = false;
/** Ce que la caméra de l'accueil a dû monter, et depuis quand on la regarde. */
let perched = 0;
let shownFor = 0;
/** La place de l'image dans la page, lue quand elle change : la lire à chaque image oblige le navigateur à finir sa mise en page. */
const pane = { clientWidth: 1, clientHeight: 1 };
/** Quand dessiner : pas plus souvent que ça ne se voit. */
const cadence = new Cadence();
const quality = startQuality((grade: Grade) => {
  const { shadow } = sun;
  if (shadow.mapSize.x !== grade.shadow) {
    shadow.mapSize.setScalar(grade.shadow);
    shadow.map?.dispose();
    shadow.map = null;
    painted = 0;
  }
  for (const target of [composer.renderTarget1, composer.renderTarget2]) if (target.samples !== grade.samples) {
    target.samples = grade.samples;
    target.dispose();
  }
  air.uPlain.value = grade.plain;
  shade.enabled = !grade.plain;
  shade.full = grade.shadow === 4096;
  // Sans les effets de cinéma, chacun d'eux se croit sur un petit ordinateur.
  const film = grade.film ? grade : { ...grade, plain: 1 as const };
  soften.on = grade.film;
  shade.rays = grade.film;
  mirror.tune(film);
  haze.tune(film);
  bloom.enabled = grade.halo;
  blur.grade(film);
  finest.reach = grade.reach;
  slant(renderer, grade.slant);
  resize();
}, cardName(renderer.getContext()));
/** Part de l'image dont la machine descend, pour laisser l'horizon et ses géants au-dessus sans passer sous les boutons. */
const LOW_FRAME = -0.045;
/** Place actuelle de la machine dans l'image : au-dessus du panneau pendant le choix et à la fin. */
let framed = LOW_FRAME;
/** Part haute de l'image que les panneaux laissent libre, cartes sur la table et à la fin. */
let clear = 1;
let measured = 0;
function measure() {
  measured = clockTime;
  clear = 1;
  for (const id of match.result ? ['finish'] : ['offers']) {
    const box = document.getElementById(id)?.getBoundingClientRect();
    const top = box?.height ? box.top / innerHeight : 1;
    // Tout en haut, c'est un titre : la machine se montre dessous.
    if (top > 0.2) clear = Math.min(clear, top);
  }
  clear = Math.max(0.34, clear);
}
/** Où la machine doit se tenir dans l'image : au milieu de ce qui reste libre. */
const place = () => (match.result ? 0.5 - clear * 0.54 : clear < 1 ? 0.5 - clear * 0.73 : innerHeight < 500 ? 0.1 : LOW_FRAME);

quality.renew();
onOptions(({ quality: wish, mouse, shake: jolts }) => {
  shaking.set(jolts);
  controls.rotateSpeed = mouse;
  quality.level = wish;
});

function frame() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement.parentElement!;
  // Pendant le choix, la machine remonte au-dessus du panneau.
  if (choosing) {
    // Sur un écran large, le titre et les choix tiennent la gauche : la machine se tient à droite. Sinon, entre les deux.
    const dock = document.querySelector<HTMLElement>('#dock')!.offsetHeight;
    camera.setViewOffset(w, h, w > 900 ? -w * 0.17 : 0, Math.min(h * 0.28, dock * 0.48), w, h);
  }
  else if (view === 'commander') camera.setViewOffset(w, h, 0, h * framed, w, h);
  else camera.clearViewOffset();
}

function resize() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement.parentElement!;
  [pane.clientWidth, pane.clientHeight] = [w, h];
  const { dots, sharp, most } = quality.grade;
  renderer.setPixelRatio(Math.min(Math.min(devicePixelRatio, dots) * sharp, Math.sqrt((most * 1e6) / Math.max(1, w * h))));
  renderer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camera.aspect = w / h;
  assault.resize();
  cadence.hurry();
  frame();
  camera.updateProjectionMatrix();
}
addEventListener('resize', () => {
  const was = camera.aspect;
  resize();
  controls.maxDistance = player.plan.view * 2.6 * roomy();
  if (choosing && Math.abs(camera.aspect - was) > 0.05) setView('commander');
});

// --- Choix de la machine : on la voit en vrai derrière les boutons.
for (const id of Object.keys(BASES) as DriveId[]) {
  const b = document.createElement('button');
  b.dataset.base = id;
  b.innerHTML = `<strong>${BASES[id].name}</strong><span>${TRAITS[id]}</span>`;
  b.prepend(machinePhoto(id));
  b.addEventListener('click', () => setBase(id));
  document.querySelector('#bases')!.append(b);
}
function setBase(id: DriveId) {
  start(id);
  document.querySelectorAll<HTMLButtonElement>('[data-base]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.base === id)));
  room.base = id;
  const { position } = rig.boom;
  // Même angle d'une machine à l'autre.
  const away = position.clone().sub(controls.target);
  setView('commander');
  const far = position.distanceTo(controls.target);
  if (choosing && away.lengthSq() > 1) position.copy(controls.target).add(away.setLength(far));
  rig.cut(focus);
}
function choose(open: boolean) {
  choosing = open;
  perched = shownFor = 0;
  document.body.classList.toggle('choosing', open);
  controls.autoRotate = open;
  resize();
  held.clear();
  if (open) {
    gameSeed = Math.floor(Math.random() * 1e9);
    setBase(player?.plan.base ?? 'chenilles');
  }
  setView('commander');
}
controls.autoRotateSpeed = 1.2;
const table = new Table(document.querySelector('#versus')!);
document.querySelector('#go')!.addEventListener('click', () => {
  // Tout de suite, pendant que ce clic compte encore pour le navigateur.
  mouse.take();
  // Seul, la partie est déjà prête derrière les boutons.
  if (table.count) begin(table.setup(gameSeed, player.plan.base));
  choose(false);
  land(1.3);
});
document.querySelector('#learn')!.addEventListener('click', () => {
  mouse.take();
  const { base } = player.plan;
  begin({ seed: 20, me: 0, school: true, seats: [
    { id: 0, name: 'Toi', color: COLORS[0], base, bot: false, local: true },
    { id: 1, name: 'Vieux Clou', color: COLORS[1], base: 'chenilles', bot: true, local: true, level: 0 },
  ] });
  choose(false);
  land(1.3);
});
document.querySelector('#learn')!.classList.toggle('fresh', !School.known);
/** La pause, les options, et tout ce qui fait quitter la partie. */
const menu = new Menu({
  get home() { return choosing; },
  get online() { return !!arena.wire; },
  get busy() { return choice.busy || mapScreen.open || view === 'deck' || !!match.result; },
  release: () => (held.clear(), choice.list(document.querySelector('#menu-pieces')!)),
  relearn: () => (guide.forget(), choice.forget(), units.trades.forget()),
});
// Les boutons d'essai, rangés dans la pause, ne se montrent qu'à celui qui teste : en développement, ou avec ?test dans l'adresse.
document.querySelector<HTMLElement>('#trials')!.hidden = !import.meta.env.DEV && !new URLSearchParams(location.search).has('test');
document.querySelector<HTMLElement>('#restart')!.addEventListener('click', (e) => {
  if (!sure(e.currentTarget as HTMLElement)) return;
  menu.close();
  choose(true);
});
// Le tableau de ma machine est en bas de la pause : on y descend.
document.querySelector('#see')!.addEventListener('click', () => document.querySelector('#menu-pieces')!.scrollIntoView({ block: 'start' }));
document.querySelector('#storm')!.addEventListener('click', () => (gust = gust > 0 ? 0 : 1));
document.querySelector('#view')!.addEventListener('click', () => setView(view === 'commander' ? 'ground' : 'commander'));
document.querySelector('#next')!.addEventListener('click', () => {
  const { evolution } = player;
  // On fait comme si la machine avait bien mangé, sans favoriser une famille.
  if (evolution.offers.length) return;
  const share = evolution.missing / 4 + 0.01;
  for (const f of Object.keys(FAMILIES) as (keyof typeof FAMILIES)[]) evolution.gain(share, f, 1);
});
// Après un clic, le clavier revient à la conduite.
document.querySelector('#bottom')!.addEventListener('click', (e) => (e.target as HTMLElement).closest('button')?.blur());

/** Métal sorti du sable, pas encore annoncé à l'écran. */
let sifted = 0;
let announce = 0;
let unearthed = 0;
/** Mètres parcourus depuis la dernière trace. */
let furrowed = 0;
const mouth = new THREE.Vector3();

/** Gratter le sable, tout le temps : c'est le cœur du jeu. */
function sift(dt: number) {
  const { evolution, sifter, speed, yaw, plan } = player;
  const { stats } = evolution;
  const ds = player.busy || player.air > 0.5 ? 0 : Math.max(0, speed) * dt;
  let metal = 0;
  let family: Site['family'] | null = null;
  if (ds > 0) {
    const n = Math.max(2, Math.ceil(sifter.width / 2));
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    for (let i = 0; i < n; i++) {
      const side = ((i + 0.5) / n - 0.5) * sifter.width;
      const found = ore.dig(sifter.contact.x + cos * side, sifter.contact.z - sin * side, ds, stats.deep);
      metal += found.metal;
      family ??= found.family;
    }
    furrowed += ds;
    const length = 1.5 + plan.size * 0.5;
    if (furrowed > length) {
      furrowed = 0;
      const lanes = Math.ceil(sifter.width / 3.4);
      const lane = sifter.width / lanes;
      for (let i = 0; i < lanes; i++) {
        const side = (i - (lanes - 1) / 2) * lane;
        terrain.furrow(point.set(sifter.contact.x + cos * side, 0, sifter.contact.z - sin * side), yaw, lane / 2, length * 0.625);
      }
    }
    for (const p of ore.sweep(sifter, yaw, ds, stats.vacuum)) {
      dust(p, 2, sifter.radius * 0.38, 1.5);
      particles.spark(at.copy(p).setY(p.y + 0.22), 4, '#dda76c', 3 * Math.sqrt(plan.u));
      shake = Math.max(shake, 0.05 * plan.u);
      metal += 0.25;
    }
  }
  // Teneur ressentie : elle commande le bruit de la ferraille, les étincelles et le freinage.
  const rate = ds > 0 ? Math.min(1, metal / (ds * sifter.width * 0.065)) : 0;
  player.bounty += (rate - player.bounty) * Math.min(1, dt * 4);
  const got = metal * stats.sift;
  if (got > 0) {
    evolution.gain(got, family && player.bounty > 0.15 ? family : undefined, got / (14 * plan.size));
    sifted += got;
  }
  unearthed += dt * sifter.metal * (0.8 + player.bounty * 7);
  while (unearthed > 1) {
    unearthed--;
    if (!player.busy) chunks.toss(sifter.exit(at), (0.26 + player.bounty * 0.18) * Math.sqrt(plan.u), player.body);
  }
  bodyPoint(point.set(...plan.intake.at));
  chunks.update(dt, mouth.copy(at), plan.u, (p) => Math.random() < 0.5 && particles.spark(at.copy(p), 3, '#ff9a3c', 4 * Math.sqrt(plan.u)));
  announce += dt;
  if (announce > 1.6 && sifted >= 2) {
    hud.pop(`+${Math.floor(sifted)}`, family ? FAMILIES[family].color : '#efe3cd');
    sifted -= Math.floor(sifted);
    announce = 0;
  }
}

/** Débris en route sur le dos des robots. */
let fetched: THREE.Vector3[] = [];
const bring = (scrap: number) => {
  player.evolution.gain(scrap);
  sifted += scrap * player.evolution.stats.greed;
};
/** Les petites forteresses grattent leur propre bande, à côté de la tienne. */
let nursed = 0;
function nurse(dt: number) {
  const { pack, plan, evolution, busy } = player;
  if (!pack.pups.length || busy) return;
  const [k, half] = [Pack.scale(plan.u), Pack.swath(plan.u)];
  const long = 1.4 * k;
  nursed += dt * 5;
  const mark = nursed > 1;
  if (mark) nursed = 0;
  for (const p of pack.pups) {
    if (p.speed < 0.5) continue;
    const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const [x, z] = [p.position.x + sin * long, p.position.z + cos * long];
    let metal = 0;
    for (const side of plan.size > 1 ? [-0.5, 0.5] : [0]) {
      const found = ore.dig(x + cos * side * half * 2, z - sin * side * half * 2, p.speed * dt, evolution.stats.deep);
      metal += found.metal;
    }
    for (const s of ore.crush(x, z, half + 0.5)) {
      particles.spark(at.copy(s).setY(s.y + 0.4), 10, '#ffb35c', 5);
      metal += 0.5;
    }
    if (metal > 0) bring(metal * evolution.stats.sift);
    at.set(x, heightAt(x, z), z);
    if (mark) terrain.furrow(point.set(x - sin, 0, z - cos), p.yaw, half * 0.9, p.speed * 0.15 + 0.6);
    if (Math.random() < dt * 14) dust(at, 1, 0.35 * k, 1.6);
    if (Math.random() < dt * 5) particles.emit(point.set(p.position.x, heightAt(p.position.x, p.position.z) + 2.8 * k, p.position.z), [WIND.x * 2, 2.2, WIND.y * 2], { color: '#2a211b', size: 0.18 * k, grow: 0.9 * k, opacity: 0.45, life: 1.6 });
  }
}

/** Balles en l'air : où elles vont, et dans combien de temps. */
let volleys: { at: THREE.Vector3; left: number; prize?: Prize }[] = [];
let reload = 0;
let shot = 0;
const muzzle = new THREE.Vector3();
/** Les tourelles font sauter la ferraille qui dépasse, sur la route de la machine. */
function shoot(dt: number) {
  const { evolution, plan, position, yaw } = player;
  const { stats } = evolution;
  volleys = volleys.filter((v) => {
    if ((v.left -= dt) > 0) return true;
    if (v.prize) {
      // Sur le rival, chaque balle fait sauter un boulon : la pièce s'arrachera plus vite.
      if (cargo.prizes.includes(v.prize)) combat.titan.prick(arena.me.id, v.prize.id);
      if (cargo.prizes.includes(v.prize)) particles.spark(cargo.at(v.prize, at), 12, '#ffb35c', 10);
      return false;
    }
    for (const p of ore.crush(v.at.x, v.at.z, 0.6)) {
      at.copy(p).setY(p.y + 0.5);
      particles.spark(at, 18, '#ffb35c', 8);
      dust(p, 3, 0.7, 3.5);
      for (let k = 0; k < 2; k++) chunks.toss(at, 0.8 * Math.sqrt(plan.u));
      evolution.gain(plan.size * 0.8);
      sifted += plan.size * 0.8;
    }
    return false;
  });
  // Une machine ennemie à portée passe avant la ferraille (combat/turrets.ts).
  if ((reload -= dt) > 0 || player.busy || combat.firing.has(arena.me)) return;
  const range = (13 + 7 * plan.u) * stats.fireRange;
  point.set(position.x + Math.sin(yaw) * range * 0.55, 0, position.z + Math.cos(yaw) * range * 0.55);
  const mark = harpoon.prize ?? aimed ?? cargo.nearest(position, Infinity);
  const foe = mark && cargo.prizes.includes(mark) && cargo.at(mark, at).distanceTo(position) < (72 + 8 * plan.u) * stats.fireRange ? mark : null;
  const prey = foe ? at.clone() : ore.nearestShard(point, range * 0.7);
  player.quarry = prey;
  if (!prey || !player.muzzle(shot, muzzle)) {
    reload = 0.3;
    return;
  }
  shot++;
  reload = 1.5 / (stats.guns * stats.fireRate);
  const far = muzzle.distanceTo(prey);
  volleys.push({ at: prey, left: far / 90, prize: foe ?? undefined });
  sound.pop(prey);
  particles.emit(muzzle, [0, 0.3, 0], { color: '#ffd08a', power: 6, size: 0.3 * Math.sqrt(plan.u), heat: 1, life: 0.07 });
  // Traînée de la balle.
  const way = heading.subVectors(prey, muzzle).divideScalar(far);
  for (let i = 0; i < 4; i++) particles.emit(at.copy(muzzle).addScaledVector(way, i * 0.7), [way.x * 90, way.y * 90, way.z * 90], { color: '#ffc46a', power: 7, size: 0.12, heat: 1, life: far / 90 });
}

/** Tirer les épaves, gratter, renverser. */
let glance = 0;
function forage(dt: number) {
  const { evolution, position, plan } = player;
  const { stats } = evolution;
  if (wanted) {
    const verdict = wanted.state === 'free' ? feeding.launch(player, wanted) : 'ok';
    // Arrivé sans pouvoir l'atteindre : on laisse tomber. Câble pris ou machine en l'air : on attend.
    const lost = (verdict === 'far' || verdict === 'big') && !player.destination && !player.facing;
    if (verdict === 'ok' || lost) {
      wanted = null;
      player.destination = null;
    } else if (verdict === 'aside') {
      // À portée mais de travers : on s'arrête et on pivote, plutôt que de tourner autour.
      player.destination = null;
      player.facing = wanted.at.clone();
    } else if (verdict === 'far' && player.facing) {
      // Un saut l'a sortie de portée pendant qu'elle pivotait : elle se rapproche.
      player.facing = null;
      player.destination = wanted.at.clone();
    }
  }
  if (!wanted) player.facing = null;
  cruise();
  chase(dt);
  board(dt);
  // Ce qui est plus petit que toi s'avale tout seul en passant ; à ta taille, c'est toi qui lances.
  if ((glance += dt) > 0.25) {
    glance = 0;
    for (const s of sites.list) if (s.state === 'free' && s.size < evolution.size && feeding.launch(player, s) === 'busy') break;
  }
  shoot(dt);
  powers.update(dt, player);
  nurse(dt);
  feeding.update(dt, player);
  player.gaping = feeding.entering && plan.intake.mode === 'front';
  sift(dt);
  player.drag = Math.max(feeding.load, player.bounty * 0.4);
  for (const t of terrain.topples) {
    if (t.fall || t.size > stats.ram || Math.abs(player.air) > 2) continue;
    const { x, z, r } = t.obstacle;
    if (Math.hypot(x - position.x, z - position.z) <= r * 0.8 + Math.max(plan.handling.girth, plan.l * 0.5)) knock(t);
  }
}

/** Encore combien de temps on se considère en plein combat. */
let heated = 0;
let brawler: Fighter | null = null;
/** Où est l'adversaire si on se bat de près, sinon null. L'écran se vide alors de tout ce qui ne sert pas au combat. */
function brawl(dt: number): THREE.Vector3 | null {
  heated -= dt;
  const { me } = arena;
  if (!choosing && me.alive) for (const o of arena.foes(me)) {
    if (o.machine.position.distanceTo(player.position) > 60 + player.plan.view) break;
    const close = combat.firing.get(o) === me || combat.firing.get(me) === o || units.raiders(me).some((u) => u.owner === o) || units.raiders(o).some((u) => u.owner === me);
    if (!close) continue;
    [brawler, heated] = [o, 4];
    break;
  }
  const hot = heated > 0 && !!brawler?.alive && me.alive;
  document.body.classList.toggle('brawl', hot);
  return hot ? brawler!.machine.position : null;
}
/** Tout ce qui peut boucher la vue autour de la machine, sans rien allouer à chaque image. */
const blocks: Block[] = [];
const spare: Block[] = [];
function around360(reach: number) {
  blocks.length = 0;
  const add = (x: number, z: number, r: number, top: number, alive: boolean) => {
    if (r <= 0 || Math.hypot(x - focus.x, z - focus.z) > reach + r + 12) return;
    const b = (spare[blocks.length] ??= { x: 0, z: 0, r: 0, top: 0 });
    [b.x, b.z, b.r, b.top, b.alive] = [x, z, r, top, alive];
    blocks.push(b);
  };
  for (const o of terrain.obstacles) if (o.top !== undefined) add(o.x, o.z, o.r, o.top, false);
  add(rival.position.x, rival.position.z, 20, rival.body.position.y + 14, true);
  for (const { machine: m, alive } of arena.fighters) if (m !== player && alive && !m.buried) add(m.position.x, m.position.z, Math.max(m.plan.handling.girth, m.plan.l * 0.45), m.body.position.y + m.plan.h * 0.75, true);
}
const scenery: Scene = { round: false, focus: controls.target, size: 1, buried: false, blocks, free: true, wide: 1 };
/** De quel côté on se met pour regarder un combat. */
let flank = 1;
/** Où est l'adversaire qu'on garde dans l'image, et combien il attire le regard. */
const duel = new THREE.Vector3();
let drawn = 0;
/** Recul en combat : lancée, une grosse machine se filme de près ; à deux, il faut la place des deux. */
const duelling = (apart: number) => {
  const i = player.plan.size - 1;
  return THREE.MathUtils.clamp((apart * 0.62 + player.plan.view * 0.25) / Math.max(1, rig.boom.position.distanceTo(controls.target) * 0.72 * [1, 1.22, 1.42][i]), 1, 1.35) * [1.08, 1.32, 1.4][i];
};
let close = 1;
let lift = 0;
/** Range la caméra derrière la machine quand on roule, de côté quand on se bat, et lui fait éviter tout le reste. */
/** La fournaise s'emballe pendant que ça broie. */
let glow = 0;
let ordered: THREE.Vector3 | null = null;
let orderedAt = -9;
function follow(dt: number) {
  const { target } = controls;
  // En fin de partie, on regarde le vainqueur ; éliminé, ceux qui se battent encore.
  const star = (match.result ? match.leader : match.watching)?.machine ?? null;
  const foe = star ? null : brawl(dt);
  if (star) focus.copy(star.body.position);
  else {
    centre(focus);
    // À deux dans l'image : le regard glisse un peu vers l'adversaire.
    if (foe) duel.copy(foe);
    drawn += ((foe ? 1 : 0) - drawn) * (1 - Math.exp(-1.6 * dt));
    if (drawn > 0.01) focus.lerp(at.copy(duel).setY(focus.y), drawn * Math.min(0.24, (player.plan.view * 0.3) / Math.max(1, duel.distanceTo(player.position))));
  }
  if (star && focus.distanceTo(target) > 120) {
    rig.boom.position.add(focus).sub(target);
    target.copy(focus);
    rig.cut(focus);
  }
  focus.y += lift;
  rig.boom.position.sub(target);
  target.copy(rig.track(focus, dt));
  rig.boom.position.add(target);

  const orbit = rig.open(target);
  // Quelle que soit la raison du changement de taille : une carte, un vol, une renaissance.
  const wide = star ? (roomy() * star.plan.view * (match.result ? 0.82 : 1.2)) / clear : standoff();
  if (!choosing && stood !== wide) {
    orbit.radius *= wide / stood;
    rig.grow(wide / stood);
  }
  stood = wide;
  // Souris prise, on regarde où l'on veut plus longtemps : la caméra ne se range derrière que si l'on n'y touche vraiment plus.
  const mine = !star && (dragging || clockTime - turnedAt < (locked() ? 5 : 2.2));
  const shown = star || foe || !arena.me.alive ? null : hoist.shot;
  scenery.free = !mine && !choosing;
  // Le vainqueur se filme tout seul : la souris ne sert plus qu'aux boutons.
  if (controls.enabled === !!star) controls.enabled = !star;
  if (choosing || mine) rig.align(null, null, 1.5, dt);
  else if (star) rig.align(orbit.theta + 0.12, 1.2, 1, dt);
  // Détruite : on tourne lentement autour de ce qu'il en reste.
  else if (!arena.me.alive) rig.align(orbit.theta + 0.12, 1.12, 1, dt);
  else if (foe) {
    // En plein combat, on se met de côté : l'adversaire ne doit jamais être caché par sa propre machine.
    const to = Math.atan2(foe.x - player.position.x, foe.z - player.position.z) + Math.PI;
    const side = Math.sin(rig.heading - to);
    if (Math.abs(side) > 0.4) flank = side < 0 ? -1 : 1;
    rig.align(to + flank * 0.95, 1.12, 1, dt);
  } else if (shown) rig.align(player.yaw + Math.PI - shown.side, 1.16, 1.5, dt);
  else if (Math.abs(player.speed) > 1.5) rig.align(player.yaw + Math.PI + ASIDE, Math.min(1.5, settled + rush.low), player.manual ? 1.4 : 0.7, dt);
  else rig.align(null, null, 1.5, dt);
  rig.close(target);
  controls.update(dt);
  rig.open(target);

  scenery.size = (star ?? player).plan.w;
  scenery.buried = !star && player.buried;
  scenery.round = !!star;
  // Une pièce se monte : on s'approche pour la voir tomber à sa place.
  lift += ((shown?.lift ?? 0) - lift) * (1 - Math.exp(-2.4 * dt));
  close += ((shown?.close ?? 1) - close) * (1 - Math.exp(-(shown ? 3.2 : 1.6) * dt));
  const apart = foe ? foe.distanceTo(player.position) : 0;
  // Un saut se regarde de plus loin, avec l'endroit où l'on retombe ; un combat, avec les deux machines entières.
  scenery.wide = (1 + Math.min(0.3, (Math.max(0, player.air) / player.plan.view) * 0.6)) * (foe ? duelling(apart) : 1) * (arena.me.alive || star ? 1 : 1.12) * close * rush.back;
  if (choosing) {
    camera.position.copy(rig.boom.position);
    // Une dune passe devant : on monte juste assez pour voir par-dessus.
    let need = 0;
    for (let k = 0; k < 0.8; k += 0.05) {
      const x = camera.position.x + (target.x - camera.position.x) * k;
      const z = camera.position.z + (target.z - camera.position.z) * k;
      need = Math.max(need, (heightAt(x, z) + 1.6 - camera.position.y - (target.y - camera.position.y) * k) / (1 - k));
    }
    perched = need > perched && shownFor < 0.5 ? need : perched + (need - perched) * (1 - Math.exp(-3 * dt));
    shownFor += dt;
    camera.position.y += perched;
  }
  else {
    around360(orbit.radius * scenery.wide);
    rig.solve(scenery, dt);
    camera.position.copy(rig.shown);
  }
  camera.lookAt(target);
  if (clockTime - measured > 0.5) measure();
  if (Math.abs(framed - place()) > 1e-4) {
    framed += (place() - framed) * (1 - Math.exp(-2.4 * dt));
    frame();
  }
}

let time = 0;
let clockTime = 0;
const here = newLie();
function step(real: number) {
  // Le dernier coup se voit au ralenti, chez tout le monde.
  const dt = real * match.pace;
  // Tant qu'on choisit sa première machine, la partie n'a pas commencé.
  // En ligne, l'horloge est commune : la tempête tombe sur tout le monde en même temps.
  if (!choosing) time = arena.wire ? arena.wire.now : time + dt;
  clockTime += dt;
  gust = Math.max(0, gust - dt / 26);
  const blow = time === 0 || arena.setup.school ? 0.12 : Math.max(stormAt(time) * (match.staged ? 1 - match.now.gathered : 1), Math.min(1, gust * 1.6));
  storm += (blow - storm) * Math.min(1, dt * 0.9);
  // Dans le mur, c'est ma vue qui se bouche, pas la météo des autres.
  applyWeather(clockTime, Math.max(storm, match.squall));
  sun.intensity = SUNLIGHT * (1 - storm * 0.82);
  lieOf(controls.target.x, controls.target.z, here);
  film.feel(real, { storm: Math.max(storm, match.squall), salt: here.salt, scrap: here.scrap, deck: view === 'deck', last: match.lastLife, hull: choosing ? 1 : arena.me.hull / arena.me.sturdy });
  [there.x, there.z] = [rival.position.x, rival.position.z];
  for (const f of arena.fighters) f.settle();
  kiln.tick(dt);
  readKeys(dt);
  player.gale = Math.max(0, (storm - 0.2) / 0.8);
  // Une erreur dans un module ne doit figer ni l'image, ni les autres joueurs (guard.ts).
  guard('ma machine', () => player.update(dt, feeding.grinding));
  others(dt);
  if (!choosing) for (const p of parts) guard(p.constructor.name, () => p.update(dt));
  else {
    sound.update(dt);
    // Au menu, on dessine d'avance les géants qui manquent, un par demi-seconde.
    if (Math.floor(clockTime * 2) !== Math.floor((clockTime - dt) * 2)) castNext();
  }
  if (!choosing || !rival.destination) guard('titan', () => rival.update(dt));
  terrain.update(dt, strikeSand);
  if (!choosing && arena.me.alive) guard('récolte', () => forage(dt));
  ore.update(dt);
  sites.settle(dt);
  guard('géants', () => landmarks.update(dt));
  guard('écran', () => hud.update(dt, player.evolution));
  if (arena.me.alive) guard('fumées', () => exhale(dt));
  particles.update(dt);
  const { u } = player.plan;
  glow += ((feeding.grinding ? 0.8 : 0) - glow) * Math.min(1, dt * 6);
  furnace.intensity = (14 + Math.sin(clockTime * 17) * 2 + Math.sin(clockTime * 41) * 2) * u * u * (1 + glow);

  marker.visible = player.destination !== null && view !== 'seat';
  // Un ordre donné à la souris : l'anneau se referme dessus d'un coup.
  if (player.destination !== ordered) {
    ordered = player.destination;
    if (!hunting && !cruising) orderedAt = clockTime;
  }
  marker.scale.setScalar(player.plan.handling.girth * (0.45 + Math.sin(clockTime * 5) * 0.06 + 1.1 * Math.exp((orderedAt - clockTime) * 9)));

  if (!choosing && view === 'commander') gaze += (shape().view * 0.2 - gaze) * Math.min(1, dt);
  if (assault.on !== (view === 'deck')) setView(assault.on ? 'deck' : 'commander');
  // Classement : quelle que soit la place où l'on était, on lâche tout, et la caméra va filmer le vainqueur.
  if (match.result && !ranked) {
    held.clear();
    loose();
    pulling = false;
    drop();
    if (mapScreen.open) mapScreen.toggle(false);
    if (choice.busy) choice.fold();
  }
  ranked = !!match.result;
  if (ranked && view !== 'commander') setView('commander');
  if (view === 'commander') {
    follow(dt);
    if (!choosing && Math.abs(camera.fov - 47 - rush.wide) > 0.02) {
      camera.fov = 47 + rush.wide;
      camera.updateProjectionMatrix();
    }
  }
  else if (view === 'ground') {
    centre(focus);
    // Le passant recule quand la machine s'éloigne trop.
    if (Math.hypot(watcher.x - focus.x, watcher.z - focus.z) > player.plan.view * 2) setView('ground');
    camera.position.copy(watcher);
    camera.lookAt(at.copy(focus).setY(focus.y + player.plan.h * 0.3));
  }
  guard('harpon', () => harpooning(dt));
  shake *= Math.exp(-5 * dt);
  lens.update(dt, shake, player.plan.size);

  const lit = view === 'commander' && match.watching ? match.watching.machine.position : player.position;
  sun.position.copy(lit).addScaledVector(air.uSun.value, 190);
  sun.target.position.copy(lit);
  steady(sun);
}

function* woven() {
  // `position` reste au niveau zéro : sur une dune ou en plein saut, seule la caisse dit où est la machine.
  yield { root: rival.body, at: rival.body.position, reach: 60 };
  for (const { machine: m } of arena.fighters) yield { root: m.root, at: m.body.position, reach: m.longest + m.plan.handling.girth * 3 + 12 };
}
/** Les mêmes, pour le flou : leur caisse et ses cotes. */
function* bodied() {
  for (const { machine } of arena.fighters) yield machine;
  yield { root: rival.body, body: rival.body, plan: { w: 16, h: 20, l: 34, view: 30 } };
}
scene.matrixWorldAutoUpdate = false;
const nap = new Nap();
/** L'abordage : la même chaîne d'images, donc les mêmes réglages, mais sur l'autre scène. */
function melee(salle: Salle) {
  blur.cut();
  const { uTime, uStorm } = air, [then, veil] = [uTime.value, uStorm.value], { soleil } = salle;
  assault.see();
  applyWeather(salle.temps, 0.35);
  tendSky(renderer, quality.grade.every === 1);
  refreshShadow = painted++ % quality.grade.every === 0 || !soleil.shadow.map;
  paint(salle, () => composer.render());
  applyWeather(then, veil);
}
/** Le temps de `draw`, la chaîne regarde cette salle. */
function paint(salle: Salle, draw: () => void) {
  if (salle.soleil.shadow.mapSize.x !== quality.grade.shadow) {
    salle.soleil.shadow.mapSize.setScalar(quality.grade.shadow);
    salle.soleil.shadow.map?.dispose();
    salle.soleil.shadow.map = null;
    refreshShadow = true;
  }
  depthPass.enabled = false;
  Object.assign(beauty, { scene: salle.scene, camera: salle.camera, clear: true });
  Object.assign(shade, { camera: salle.camera, sun: salle.cap, light: salle.soleil });
  shade.shafts.stir([]);
  Object.assign(haze, { scene: salle.scene, camera: salle.camera });
  try {
    draw();
  } finally {
    depthPass.enabled = true;
    Object.assign(beauty, { scene, camera, clear: false });
    Object.assign(shade, { camera, sun: air.uSun.value, light: sun });
    Object.assign(haze, { scene, camera });
  }
}
function draw() {
  renderer.info.reset();
  // Les gens, les gants et les planchers de l'abordage se taillent d'avance, par petits morceaux.
  potter(choosing);
  film.uniforms.time.value = time;
  if (view === 'deck' && assault.salle && assault.on) return melee(assault.salle);
  lens.on(camera, view === 'seat' ? 8 : camera.position.distanceTo(controls.target));
  sky.position.copy(camera.position);
  tendSky(renderer, quality.grade.every === 1);
  /** L'œil renversé, quand l'eau du Miroir est à l'image. */
  const glass = mirror.aim(camera, renderer, woven());
  terrain.look(camera, false, glass);
  ruts.press(renderer, camera.position, clockTime);
  // Les places de tout le monde, une fois pour toutes les passes.
  settle(scene);
  camera.updateMatrixWorld();
  loom.view.eye.copy(camera.position);
  loom.view.pixel = (quality.grade.fine * 2 * Math.tan((camera.fov * Math.PI) / 360)) / renderer.domElement.height;
  loom.view.shade = (sun.shadow.camera.right * 2) / sun.shadow.mapSize.x;
  // Garder ensemble la carte et sa projection. Déplacer seulement la projection
  // faisait glisser l'ombre sur le sable entre deux calculs en qualité réduite.
  refreshShadow = painted++ % quality.grade.every === 0 || !sun.shadow.map;
  if (refreshShadow) sun.shadow.updateMatrices(sun);
  loom.weave(woven(), camera, sun.shadow.camera, glass);
  if (choosing) blur.cut();
  else blur.look({ camera, held: view === 'ground' ? null : (view === 'commander' && (match.result ? match.leader : match.watching)?.machine || player).root, aiming: view === 'seat', gap: blur.gap }, bodied());
  herd.gather([landmarks.group, sites.group, ore.group, wayside.group], camera, sun.shadow.camera, glass);
  if (shade.enabled) shade.shafts.stir(arena.fighters.map((f) => f.machine));
  if (!choosing) guard('cartes', () => showcase.paint(clockTime));
  nap.begin(scene, camera.layers);
  try {
    if (glass) haze.aside(() => mirror.paint(renderer, scene, sky, loom.view));
    composer.render();
  } finally {
    nap.end();
  }
  lens.off(camera);
}

const clock = new THREE.Timer();
const room = new RoomScreen(online, () => table);
choose(true);
await baked();
// Le ciel sert aussi de reflet sur l'acier et les flaques : la même image pour toutes les scènes, tenue à jour par `tendSky`.
scene.environment = showcase.environment = reflections(renderer, quality.grade.every === 1);
// Tout ce qu'on verra pour la première fois en pleine partie se prépare derrière l'écran de chargement.
loom.hurry = true;
warm(renderer, scene, camera, composer.renderTarget1, player.position, () => {
  // Leur forme simple aussi : la première flaque à l'écran en a besoin. Elle se peint dans une texture, comme tout le reste :
  // sans le dire, three préparerait une deuxième fois chaque matière, pour un dessin direct à l'écran qu'on ne fait jamais.
  renderer.setRenderTarget(composer.renderTarget1);
  haze.aside(() => renderer.compile(scene, camera));
  renderer.setRenderTarget(null);
  for (let i = 0; i < 6; i++) draw();
});
loom.hurry = false;
showcase.warm();
document.querySelector('#loading')!.remove();
// La salle de l'abordage se taille pendant qu'on choisit sa machine ; ses matières se préparent dès qu'elle est finie.
assault.build(scene.environment, (salle) => void salle.prime(renderer, composer.renderTarget1));
room.arrive();
const heart = new Heart(() => online.playing, step);
renderer.setAnimationLoop((now) => {
  clock.update(now);
  sound.hold(menu.paused);
  // Le temps passe aussi en pause : sinon tout sauterait d'un coup en reprenant.
  const gone = Math.max(0, clock.getDelta());
  if (!menu.paused) guard('pas de jeu', () => heart.frame(online.playing ? gone : impact.drag(gone) * choice.pace));
  mouse.update(gone);
  sightUp(gone);
  if (impact.still(gone)) return blur.cut();
  // En pause rien ne bouge ; sur l'accueil, un petit PC attend ses amis sans souffler comme un four.
  const slow = menu.paused ? 5 : choosing && quality.grade.plain ? 30 : 0;
  if (!cadence.due(now, slow || (choosing ? 60 : quality.grade.rate))) return;
  if (slow) quality.doze();
  else quality.watch(cadence.gap);
  blur.gap = cadence.gap;
  draw();
  caption();
});
/** Les noms, les fiches et les viseurs, une fois l'image faite. À part, pour que le studio photo puisse l'appeler. */
function caption() {
  if (!choosing) {
    const { clientWidth, clientHeight } = pane;
    const { stats } = player.evolution;
    assault.show();
    if (view === 'deck') return;
    names.show(clientWidth, clientHeight);
    if (view === 'seat') {
      hud.seat(combat.gunner.shown(preys), harpoon, aimed, tooFar, (p) => player.evolution.pieces.has(p.id), camera, clientWidth, clientHeight);
      helm.update(arena.me, look.yaw, arena.fighters);
      return;
    }
    hud.aim(goal, player.position, player.pace, landmarks.list.filter((l) => !l.taken && !l.asleep).length);
    hud.marks(landmarks.list, goal, player.position, camera, stats.radar > 1000 ? 2700 : 1400 - 1240 * storm, stats.bite, clientWidth, clientHeight);
    const away = Math.hypot(rival.position.x - player.position.x, rival.position.z - player.position.z);
    if (away < 200 && !spotted && heated <= 0 && cargo.prizes.length) {
      spotted = true;
      hud.note('Le Titan porte des pièces à voler. Il se défend : approche-toi sur le côté', 6);
    }
    if (away < 850 - 640 * storm || hunting) hud.mark(at.copy(rival.body.position).setY(rival.body.position.y + 32), cargo.prizes.length, away, hunting, camera, clientWidth, clientHeight);
    else hud.mark(at, 0, 0, false, camera, clientWidth, clientHeight);
    // En pleine tempête, seul un bon radar voit encore loin.
    hud.track(sites.list, player.position, camera, stats.radar * (stats.radar > 1000 ? 1 : 1 - storm * 0.35), stats.bite, (s) => feeding.judge(player, s) === 'ok', clientWidth, clientHeight);
  }
}

if (import.meta.env.DEV) Object.defineProperty(window, 'jeu', { value: { blur, flush, composer, haze, grains, depthPass, beauty, loom, herd, rules: { REVANCHE, LOSS, AMBUSH, TAPER, PATHS, PIECES, FORCE, SPLIT, CHARGE }, ruts, shade, mirror, caption, film, bloom, sun, school, assault, choice, faults, online, sound, rig, lens, hoist, showcase, shaking, mapScreen, menu, guide, THREE, BASES, arena, stage, parts, combat, units, buildings, heightAt, match, bots, table, begin, draw, showOff, terrain, hud, rival, camera, controls, renderer, scene, step, setView, setBase, choose, pick, outfit, FORGE, SITE_SCRAP, get player() { return player; }, get sites() { return sites; }, get feeding() { return feeding; }, get ore() { return ore; }, get landmarks() { return landmarks; }, get goal() { return goal; }, get cargo() { return cargo; }, get harpoon() { return harpoon; }, get aimed() { return aimed; }, get view() { return view; }, look, sit, hunt, trigger, letGo, headTo, grab, chunks, get quality() { return quality; } } });

