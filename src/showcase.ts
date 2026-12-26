import * as THREE from 'three';
import { calm } from './chase';
import type { Offer } from './evolution';
import type { Weld } from './forge';
import { Heat } from './heat';
import type { Loom } from './loom';
import type { Machine } from './machine';
import { castLoom, glow, glowLoom, grit, OVERLAY } from './materials';
import { PIECES, type PieceId } from './pieces';
import { pieceColor } from './voies';
import { swivel } from './works';

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Les portes du four s'ouvrent, la pièce tombe, elle refroidit. En secondes. */
const OPEN = 0.34;
const FALL = 0.5;
const COOL = 1.5;
/** Finesse de l'image dans la carte, et angle de vue. */
const SHARP = 1.75;
const FOV = 28;
const MOST_W = 640;
const MOST_H = 360;

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  left: number;
  life: number;
  size: number;
}
interface Slide {
  id: PieceId;
  card: HTMLElement;
  view: HTMLElement;
  canvas: HTMLCanvasElement;
  pen: CanvasRenderingContext2D;
  glow: THREE.Color;
  grand: boolean;
  /** Rien tant que la pièce n'est pas fabriquée. */
  shown: { piece: Weld; hold: THREE.Object3D; node: THREE.Group; heat: Heat; middle: THREE.Vector3; size: number; side: number } | null;
  t: number;
  /** Attente avant d'entrer : les cartes s'ouvrent l'une après l'autre. */
  wait: number;
  struck: boolean;
  embers: Ember[];
  last: number;
}

/**
 * Les cartes vivantes. Dans la fenêtre de chacune : ma machine, telle qu'elle est en ce moment, coulée dans l'ombre,
 * et la vraie pièce qui tombe à la place exacte qu'elle prendrait. Une carte dessinée par image, dans un coin de l'écran
 * que le jeu recouvre aussitôt ; la photo reste dessous pour les petits ordinateurs, ou tant que rien n'est prêt.
 */
export class Showcase {
  private slides: Slide[] = [];
  private turn = 0;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 2, 0.1, 400);
  private ghost = new THREE.Group();
  private stage = new THREE.Group();
  private key = new THREE.DirectionalLight('#ffe2bd', 8.5);
  private forge = new THREE.DirectionalLight('#ff6a1c', 7);
  private edge = new THREE.DirectionalLight('#8fb4d4', 3.2);
  private back: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private target = new THREE.Vector3();
  private readonly spark = () => {};

  /** Ce que reflète le métal. */
  set environment(map: THREE.Texture) {
    this.scene.environment = map;
  }

  constructor(private renderer: THREE.WebGLRenderer, private loom: Loom, private machine: () => Machine) {
    const { scene } = this;
    scene.environmentIntensity = 0.55;
    // Le fond : la gueule du four, plus chaude en bas.
    this.back = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uTint: { value: new THREE.Color() }, uPower: { value: 1 }, uTime: { value: 0 }, uWide: { value: 2 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uTint; uniform float uPower; uniform float uTime; uniform float uWide; varying vec2 vUv;
        float wave(vec2 p) { return sin(p.x * 3.1 + sin(p.y * 2.3 + uTime * 0.7)) * sin(p.y * 2.7 - uTime * 0.9 + p.x); }
        void main() {
          vec2 p = (vUv - vec2(0.5, 0.18)) * vec2(uWide * 0.62, 1.0);
          float d = length(p) + 0.05 * wave(vUv * 4.0);
          vec3 c = mix(vec3(0.02, 0.013, 0.009), mix(uTint, vec3(0.42, 0.2, 0.09), 0.38) * 0.34, exp(-d * d * 5.5) * uPower);
          c += vec3(0.5, 0.13, 0.02) * exp(-d * d * 16.0) * uPower * 0.55;
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.back.frustumCulled = false;
    this.back.renderOrder = -10;
    scene.add(this.back, this.ghost, this.stage, new THREE.HemisphereLight('#a08c78', '#38200f', 0.7), this.key, this.key.target, this.forge, this.forge.target, this.edge, this.edge.target);
    this.camera.layers.enable(OVERLAY);
    scene.matrixWorldAutoUpdate = true;
  }

  /** Prépare les matières pendant le chargement : l'éclairage des cartes n'est pas celui du désert. */
  warm() {
    const { geometry } = this.back;
    const extra = [grit, glow, castLoom, glowLoom].map((m) => new THREE.Mesh(geometry, m));
    this.scene.add(...extra);
    this.renderer.compile(this.scene, this.camera);
    this.scene.remove(...extra);
  }

  /** De nouvelles cartes sont sur la table ; `cards` dans le même ordre que `offers`. */
  deal(offers: readonly Offer[], cards: readonly HTMLElement[]) {
    this.clear();
    if (calm()) return;
    offers.forEach((offer, i) => {
      if (offer.kind !== 'piece') return;
      const card = cards[i];
      const view = card.querySelector<HTMLElement>('.view');
      const canvas = document.createElement('canvas');
      const pen = canvas.getContext('2d', { alpha: false });
      if (!view || !pen) return;
      const { rarity } = PIECES[offer.id];
      const slide: Slide = { id: offer.id, card, view, canvas, pen, glow: new THREE.Color(pieceColor(offer.id)), grand: rarity === 'legendaire', shown: null, t: 0, wait: i * 0.16, struck: false, embers: [], last: 0 };
      // Un survol la fait retomber.
      card.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && slide.t > COOL + 0.6 && this.again(slide));
      card.addEventListener('focus', () => slide.t > COOL + 0.6 && this.again(slide));
      this.slides.push(slide);
    });
  }
  private again(slide: Slide) {
    slide.t = OPEN * 0.6;
    slide.struck = false;
  }

  clear() {
    for (const { shown } of this.slides) if (shown) {
      shown.heat.free();
      shown.node.removeFromParent();
      shown.node.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
    this.slides = [];
    this.ghost.clear();
  }

  /** Fabrique la pièce là où elle irait. */
  private build(slide: Slide, machine: Machine) {
    const found = machine.audition(slide.id);
    if (!found) return void this.slides.splice(this.slides.indexOf(slide), 1);
    const { fitting: piece, hold } = found;
    const node = new THREE.Group();
    node.matrixAutoUpdate = false;
    node.add(piece.group);
    const solid = piece.drum ? piece.group : piece.group.children[0];
    const box = new THREE.Box3().setFromObject(solid);
    const middle = box.getCenter(new THREE.Vector3());
    const size = box.getSize(this.p).length() / 2;
    const { spot } = piece;
    const across = Math.abs(spot.x) > machine.plan.w * 0.3;
    const side = piece.drum ? 0.5 : across ? Math.sign(spot.x) * (spot.z > 0 ? 1.05 : 1.75) : spot.z < -machine.plan.l * 0.36 ? 2.5 : 0.75;
    node.visible = false;
    this.stage.add(node);
    slide.shown = { piece, hold, node, heat: new Heat(solid), middle, size, side };
    slide.last = performance.now();
  }

  /** À chaque image, juste avant celle du jeu. */
  paint(time: number) {
    const { slides } = this;
    if (!slides.length) return;
    const machine = this.machine();
    if (machine.busy) return;
    const next = slides.find((s) => !s.shown);
    if (next) this.build(next, machine);
    if (!slides.length) return;
    this.turn = (this.turn + 1) % slides.length;
    const slide = slides[this.turn];
    if (slide.shown) this.draw(slide, machine, time);
  }

  private draw(slide: Slide, machine: Machine, time: number) {
    const { renderer, scene, camera, back, target, p, q } = this;
    const { canvas, view } = slide;
    const shown = slide.shown!;
    const [w, h] = [view.clientWidth, view.clientHeight];
    const dots = renderer.getPixelRatio();
    const full = renderer.domElement;
    if (!w || !h) return;
    const k = Math.min(SHARP, MOST_W / w, MOST_H / h, full.width / w, full.height / h);
    const [pw, ph] = [Math.round(w * k), Math.round(h * k)];
    if (canvas.width !== pw || canvas.height !== ph) [canvas.width, canvas.height] = [pw, ph];

    // Le temps de la carte est le vrai temps : elle vit même quand le jeu ralentit.
    const now = performance.now();
    const gone = Math.min(0.25, (now - slide.last) / 1000);
    slide.last = now;
    if ((slide.wait -= gone) > 0) return;
    // Pas avant la première image : sinon la carte reste noire, au lieu de montrer la photo du dessous.
    if (!canvas.isConnected) view.append(canvas);
    slide.t += gone;
    const { t } = slide;
    const { u } = machine.plan;

    // La pièce tombe, s'écrase, refroidit.
    const { piece, node, heat, middle, size } = shown;
    const fall = clamp((t - OPEN * 0.6) / FALL, 0, 1);
    const landed = t - OPEN * 0.6 - FALL;
    piece.group.position.y = (1 - fall ** 2.2) * (size * 2.4 + 1.2 * u) + (landed > 0 ? Math.sin(landed * 34) * 0.05 * u * Math.exp(-landed * 11) : 0);
    if (piece.drum) {
      piece.group.position.y = 0;
      piece.group.scale.setScalar(1 + (1 - fall ** 2.2) * 0.9);
    }
    heat.set(landed < 0 ? 1 : 1 - smoothstep(landed, 0.05, COOL));
    const beat = { time: t, dt: gone, pace: 0.4, grinding: false, spark: this.spark };
    if (landed > 0.4) {
      for (const move of piece.moves) move(beat);
      for (const s of piece.spinners) s.object.rotation[s.axis] += s.idle * gone;
    }
    for (const g of piece.guns) swivel(g, Math.sin(t * 0.7) * 0.5, Math.min(1, gone * 4));

    // La caméra tourne autour, du côté où la pièce se voit.
    node.matrix.copy(shown.hold.matrixWorld);
    node.matrixWorldNeedsUpdate = true;
    for (const s of this.slides) if (s.shown) s.shown.node.visible = s === slide;
    target.copy(middle).applyMatrix4(shown.hold.matrixWorld);
    machine.body.getWorldPosition(p);
    target.lerp(p, 0.16);
    const shake = landed > 0 ? Math.exp(-landed * 9) * (slide.grand ? 0.16 : 0.09) * u : 0;
    target.y += Math.sin(landed * 47) * shake;
    const turn = machine.yaw + shown.side + Math.sin(t * 0.42) * 0.42;
    const tall = lerp(0.3, 0.2, smoothstep(t, 0, 2));
    const far = ((size * 1.02 + 0.5 * u) / Math.tan((FOV * Math.PI) / 360)) * lerp(1.28, 1, smoothstep(t, 0.1, 1.5));
    camera.aspect = pw / ph;
    // Rien ne passe devant la pièce : ce qui la cacherait est coupé.
    camera.near = Math.max(0.1, far - size * 1.25 - 0.25 * u);
    camera.updateProjectionMatrix();
    camera.position.set(target.x + Math.sin(turn) * Math.cos(tall) * far, target.y + Math.sin(tall) * far, target.z + Math.cos(turn) * Math.cos(tall) * far);
    camera.lookAt(target);

    // Trois lumières attachées au regard : la forge derrière, un filet froid, et de quoi lire la pièce.
    const aim = (light: THREE.DirectionalLight, x: number, y: number, z: number) => {
      light.position.copy(target).add(q.set(x, y, z).applyQuaternion(camera.quaternion).multiplyScalar(20));
      light.target.position.copy(target);
    };
    aim(this.key, -0.6, 0.7, 0.75);
    aim(this.forge, 0.75, -0.1, -0.8);
    aim(this.edge, -0.8, 0.55, -0.7);
    this.forge.intensity = 5 + 5 * Math.exp(-Math.max(0, landed) * 2.2) + Math.sin(t * 13) * 0.4;
    this.cast(machine);
    const { uniforms } = back.material;
    uniforms.uTint.value.copy(slide.glow);
    uniforms.uPower.value = (slide.grand ? 1.5 : 1) * (1 + (landed > 0 ? 1.6 * Math.exp(-landed * 5) : 0));
    uniforms.uTime.value = time;
    uniforms.uWide.value = pw / ph;

    // Dans un coin de l'écran ; le jeu se dessine par-dessus aussitôt après.
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, pw / dots, ph / dots);
    renderer.setScissor(0, 0, pw / dots, ph / dots);
    renderer.setScissorTest(true);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, full.width / dots, full.height / dots);
    slide.pen.drawImage(full, 0, full.height - ph, pw, ph, 0, 0, pw, ph);
    renderer.setRenderTarget(before);

    if (!slide.struck && landed >= 0) {
      slide.struck = true;
      p.copy(middle);
      p.y -= size * 0.55;
      p.applyMatrix4(shown.hold.matrixWorld).project(camera);
      this.burst(slide, (p.x * 0.5 + 0.5) * pw, (0.5 - p.y * 0.5) * ph, k);
      slide.card.classList.remove('struck');
      void slide.card.offsetWidth;
      slide.card.classList.add('struck');
    }
    this.embers(slide, gone, pw, ph, k);
  }

  /** Ma machine, une seule couleur de fonte : ses toiles, telles que le jeu vient de les tisser. */
  private cast(machine: Machine) {
    const { ghost } = this;
    const sheets = this.loom.sheetsOf(machine.root).filter((s) => s.stuff === grit || s.stuff === glow);
    if (ghost.children.length === sheets.length && sheets.every((s, i) => (ghost.children[i] as THREE.Mesh).geometry === s.geometry)) return;
    ghost.clear();
    for (const { geometry, stuff } of sheets) {
      const mesh = new THREE.Mesh(geometry, stuff === grit ? castLoom : glowLoom);
      mesh.frustumCulled = false;
      // De près, tout compte : le jeu, lui, retaille la toile à chaque image.
      mesh.onBeforeRender = () => geometry.setDrawRange(0, geometry.index!.count);
      ghost.add(mesh);
    }
  }

  private burst(slide: Slide, x: number, y: number, k: number) {
    for (let i = 0; i < (slide.grand ? 70 : 34); i++) {
      const a = -Math.PI * Math.random();
      const v = (60 + Math.random() * 260) * k;
      slide.embers.push({ x: x + (Math.random() - 0.5) * 60 * k, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, left: 0.4 + Math.random() * 0.7, life: 1.1, size: (0.7 + Math.random() * 1.3) * k });
    }
  }
  private embers(slide: Slide, dt: number, w: number, h: number, k: number) {
    const { pen, embers } = slide;
    // Une légendaire n'arrête jamais de cracher des braises.
    if (Math.random() < dt * (slide.grand ? 26 : 5)) embers.push({ x: Math.random() * w, y: h + 4, vx: (Math.random() - 0.5) * 20 * k, vy: -(30 + Math.random() * 60) * k, left: 1.6, life: 1.6, size: (0.6 + Math.random()) * k });
    pen.globalCompositeOperation = 'lighter';
    pen.lineCap = 'round';
    slide.embers = embers.filter((e) => {
      if ((e.left -= dt) <= 0) return false;
      if (e.life < 1.5) e.vy += 420 * k * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      const hot = clamp(e.left / e.life, 0, 1);
      pen.strokeStyle = `rgba(255, ${Math.round(90 + 150 * hot)}, ${Math.round(110 * hot * hot)}, ${Math.min(1, hot * 1.8)})`;
      pen.lineWidth = e.size;
      pen.beginPath();
      pen.moveTo(e.x, e.y);
      pen.lineTo(e.x - e.vx * 0.022, e.y - e.vy * 0.022);
      pen.stroke();
      return true;
    });
    pen.globalCompositeOperation = 'source-over';
  }
}
