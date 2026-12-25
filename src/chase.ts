import * as THREE from 'three';
import { overlook } from './ground';
import { heightAt } from './terrain';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const calmer = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** Le système demande peu de mouvement : ni plongée du ciel, ni coup de zoom. */
export const calm = () => !!calmer?.matches;

const KEPT = 'colosses.secousses';
const saved = () => {
  try {
    const v = localStorage.getItem(KEPT);
    return v === null ? NaN : Number(v);
  } catch {
    return NaN;
  }
};
/** Réglage du joueur : secousses de caméra, de 0 (aucune) à 1 (toutes). À lire et à écrire par le panneau d'options. */
export const shaking = {
  power: Number.isFinite(saved()) ? clamp(saved(), 0, 1) : calm() ? 0 : 1,
  set(v: number) {
    this.power = clamp(v, 0, 1);
    try {
      localStorage.setItem(KEPT, String(this.power));
    } catch { /* navigation privée : le réglage tient jusqu'au rechargement */ }
  },
};

/** Une valeur qui rejoint son but sans jamais changer de vitesse d'un coup. */
class Ease {
  rate = 0;
  constructor(public v = 0) {}

  to(goal: number, time: number, dt: number, most = Infinity) {
    if (!time) {
      this.set(goal);
      return goal;
    }
    const w = 2 / time;
    const x = w * dt;
    const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const off = clamp(this.v - goal, -most * time, most * time);
    const t = (this.rate + w * off) * dt;
    this.rate = (this.rate - w * t) * k;
    this.v = this.v - off + (off + t) * k;
    return this.v;
  }

  set(v: number) {
    this.v = v;
    this.rate = 0;
  }
}

/** Ce qui peut boucher la vue : un cylindre posé sur le sable. */
export interface Block {
  x: number;
  z: number;
  r: number;
  top: number;
  /** Une machine : elle bouge, on regarde plutôt par-dessus. */
  alive?: boolean;
}

/** Au plus haut, la caméra regarde vers le bas d'autant : jamais à pic. */
const STEEP = 0.86;
/** Ce qu'elle accepte de monter pour passer par-dessus une ruine, avant de préférer la contourner. */
const HOP = 0.32;
/** Au plus près de la machine, en part du recul normal. */
const CLOSE = 0.36;
const TRIES = [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.85, -0.85, 1.1, -1.1, 1.4, -1.4, 1.75, -1.75, 2.1, -2.1];

/** Ce que la vue doit montrer à cet instant. */
export interface Scene {
  /** On montre la machine pour elle-même : autour d'un mur plutôt que par-dessus. */
  round: boolean;
  focus: THREE.Vector3;
  /** Demi-taille de la machine, et recul normal. */
  size: number;
  buried: boolean;
  /** Tout ce qui peut boucher la vue autour. */
  blocks: Block[];
  /** Personne ne tient la caméra : elle peut contourner toute seule. */
  free: boolean;
  /** Recul en plus : saut, combat, fin de partie. 1 pour rien. */
  wide: number;
}

/**
 * La caméra derrière la machine. `boom` est la place voulue, celle que la souris tourne ; `shown` est la place où elle va vraiment,
 * une fois les ruines, les dunes et les autres machines évitées. Tout passe par des ressorts : ni saut, ni à-coup.
 */
export class Chase {
  /** Là où la souris l'a mise. OrbitControls ne connaît qu'elle. */
  readonly boom = new THREE.PerspectiveCamera();
  readonly shown = new THREE.Vector3();
  readonly focus = new THREE.Vector3();
  private swing = new Ease();
  private raise = new Ease();
  private near = new Ease(1);
  private far = new Ease(1);
  private grown = new Ease(1);
  private sky = new Ease();
  private fx = new Ease();
  private fy = new Ease();
  private fz = new Ease();
  private pick = 0;
  private look = 0;
  private spin = 0;
  private tip = 0;
  private orbit = new THREE.Spherical();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();

  /** Coupe franche : elle est à sa place tout de suite. `boom` et `target` sont déjà posés. */
  cut(focus: THREE.Vector3) {
    this.fx.set(focus.x);
    this.fy.set(focus.y);
    this.fz.set(focus.z);
    this.focus.copy(focus);
    for (const [e, v] of [[this.swing, 0], [this.raise, 0], [this.near, 1], [this.far, 1], [this.grown, 1], [this.sky, 0]] as const) e.set(v);
    this.spin = this.tip = this.pick = this.look = 0;
    this.shown.copy(this.boom.position);
    this.stiff = true;
  }
  /** Juste après une coupe, les évitements se placent d'un coup : ils n'ont pas à se voir. */
  private stiff = false;

  /** Elle descend du ciel vers sa place, en à peu près `seconds`. */
  arrive(height = 1) {
    if (!calm()) this.sky.set(height);
  }

  /** La machine a changé de taille : on recule en douceur. `ratio` : nouveau recul sur l'ancien. */
  grow(ratio: number) {
    this.grown.v /= ratio;
    this.grown.rate /= ratio;
  }

  /** La souris prend la main : ce que la caméra avait contourné devient sa vraie place. */
  held(target: THREE.Vector3) {
    if (Math.abs(this.swing.v) < 1e-3) return;
    this.orbit.setFromVector3(this.p.copy(this.boom.position).sub(target));
    this.orbit.theta += this.swing.v;
    this.boom.position.setFromSpherical(this.orbit).add(target);
    this.swing.set(0);
    this.pick = 0;
  }

  /** Le regard suit la machine avec un rien de retard : on la sent partir, et s'arrêter. */
  track(focus: THREE.Vector3, dt: number) {
    const far = Math.hypot(focus.x - this.focus.x, focus.z - this.focus.z);
    this.focus.set(this.fx.to(focus.x, far > 80 ? 0.02 : 0.2, dt), this.fy.to(focus.y, 0.36, dt), this.fz.to(focus.z, far > 80 ? 0.02 : 0.2, dt));
    return this.focus;
  }

  /** Tourne vers cet angle, sans partir ni s'arrêter d'un coup. `want` nul : on laisse mourir l'élan. */
  align(theta: number | null, phi: number | null, pull: number, dt: number) {
    const { orbit } = this;
    const k = 1 - Math.exp(-4 * pull * dt);
    const off = theta === null ? 0 : clamp(wrap(theta - orbit.theta) * pull, -1, 1);
    this.spin += (off - this.spin) * k;
    this.tip += ((phi === null ? 0 : clamp((phi - orbit.phi) * pull, -0.4, 0.4)) - this.tip) * k;
    orbit.theta += this.spin * dt;
    orbit.phi += this.tip * dt;
  }
  /** Où est la caméra autour de la machine ; à lire et à écrire entre `open` et `close`. */
  open(target: THREE.Vector3) {
    return this.orbit.setFromVector3(this.p.copy(this.boom.position).sub(target));
  }
  close(target: THREE.Vector3) {
    this.boom.position.setFromSpherical(this.orbit).add(target);
  }
  /** Angle réellement montré. */
  get heading() {
    return this.orbit.theta + this.swing.v;
  }

  /** Combien ce bloc gêne la vue dans cette direction : hauteur à prendre, part du trajet libre, et de 0 à 1 s'il faut le contourner. */
  private judge(b: Block, theta: number, reach: number, elevation: number, scene: Scene, out: { need: number; free: number; tall: number }) {
    out.need = elevation;
    out.free = 1;
    out.tall = 0;
    const [ox, oz] = [b.x - scene.focus.x, b.z - scene.focus.z];
    const [sin, cos] = [Math.sin(theta), Math.cos(theta)];
    const flat = reach * Math.cos(elevation);
    const mid = ox * sin + oz * cos;
    const miss = Math.abs(ox * cos - oz * sin);
    const r = b.r + 1.2;
    const soft = 2.5 + reach * 0.09;
    if (miss > r + soft) return;
    const half = Math.sqrt(Math.max(0, r * r - miss * miss));
    const [enter, exit] = [(mid - half) / flat, (mid + half) / flat];
    if (exit <= 0 || enter > 1.25) return;
    // Le poids monte petit à petit : on commence à s'écarter avant d'être caché.
    const w = (1 - smoothstep(miss, r, r + soft)) * smoothstep(exit, 0, 0.2) * smoothstep(Math.hypot(ox, oz) / b.r, 0.55, 0.95) * (1 - smoothstep(enter, 1, 1.25));
    if (w <= 0) return;
    const need = Math.atan2(b.top + 1 - scene.focus.y, Math.max(0.18, enter) * flat);
    if (need <= elevation) return;
    const over = need - elevation;
    // On passe par-dessus ce qui est bas, on contourne ce qui est haut ; une machine bouge, on préfère la voir d'en haut.
    const hop = b.alive ? HOP * 1.7 : scene.round ? HOP * 0.3 : HOP;
    const tall = smoothstep(over, hop, hop + 0.2);
    out.need = elevation + Math.min(over, STEEP) * w * (1 - tall);
    out.free = lerp(1, Math.min(1, Math.max(enter, CLOSE)), w * tall);
    out.tall = w * tall;
  }
  private verdict = { need: 0, free: 1, tall: 0 };

  /** Cherche de quel côté la vue est libre, au plus près de là où elle est. */
  private choose(scene: Scene, reach: number, elevation: number) {
    const { theta } = this.orbit;
    let least = Infinity;
    let best = 0;
    for (const t of TRIES) {
      let cost = Math.abs(t) * 0.22 + Math.abs(t - this.pick) * 0.1;
      for (const b of scene.blocks) {
        if (scene.buried) {
          if (b.alive) continue;
          // Enterrée, on voit le sable de loin : il suffit de ne pas être dans un mur.
          const d = Math.hypot(scene.focus.x + Math.sin(theta + t) * reach * Math.cos(elevation) - b.x, scene.focus.z + Math.cos(theta + t) * reach * Math.cos(elevation) - b.z);
          cost += 1 - smoothstep(d, b.r, b.r + 5);
          continue;
        }
        this.judge(b, theta + t, reach, elevation, scene, this.verdict);
        cost += this.verdict.tall * (1.4 - 0.4 * this.verdict.free);
      }
      if (cost < least - 1e-4) [least, best] = [cost, t];
    }
    return best;
  }

  /** Calcule la place montrée. À appeler une fois `boom` à jour. */
  solve(scene: Scene, dt: number) {
    const { orbit, shown, verdict } = this;
    const { focus } = scene;
    const quick = this.stiff ? 0 : 1;
    const wide = this.far.to(scene.wide, 0.55, dt) * this.grown.to(1, 0.75, dt);
    const sky = this.sky.to(0, 1.15, dt);
    const reach = orbit.radius * wide;
    const base = Math.PI / 2 - orbit.phi;
    if ((this.look -= dt) <= 0 || this.stiff) {
      this.look = 0.1;
      this.pick = scene.free || this.stiff ? this.choose(scene, reach, base) : 0;
    }
    if (scene.free || this.stiff) this.swing.to(this.pick, 0.8 * quick, dt, 1.1);
    const theta = orbit.theta + this.swing.v;

    let need = base;
    let free = 1;
    if (!scene.buried) for (const b of scene.blocks) {
      this.judge(b, theta, reach, base, scene, verdict);
      need = Math.max(need, verdict.need);
      free = Math.min(free, verdict.free);
    }
    // Les dunes et le bord de la faille.
    this.place(theta, base, reach, focus, this.p);
    const margin = 1 + scene.size * 0.16;
    const { best } = overlook(focus, this.p, margin);
    if (best > 0) need = Math.max(need, Math.atan2(this.p.y + best - focus.y, Math.hypot(this.p.x - focus.x, this.p.z - focus.z)));
    const goal = Math.max(0, Math.min(need, STEEP) - base);
    this.raise.to(goal, (goal > this.raise.v ? 0.42 : 1.3) * quick, dt);
    this.near.to(free, (free < this.near.v ? 0.3 : 1) * quick, dt);
    this.stiff = false;

    const elevation = Math.min(base + Math.max(0, this.raise.v) + sky * 0.34, Math.max(base, STEEP + 0.06));
    this.place(theta, elevation, reach * clamp(this.near.v, CLOSE, 1) * (1 + sky * 0.75), focus, shown);
    this.guard(scene);
    const floor = heightAt(shown.x, shown.z) + margin * 0.8;
    if (shown.y < floor) shown.y = floor;
  }

  private place(theta: number, elevation: number, reach: number, focus: THREE.Vector3, out: THREE.Vector3) {
    const flat = Math.cos(elevation) * reach;
    return out.set(focus.x + Math.sin(theta) * flat, focus.y + Math.sin(elevation) * reach, focus.z + Math.cos(theta) * flat);
  }

  /** Dernier recours : jamais dans une ruine ni dans une machine. */
  private guard({ blocks, focus, buried }: Scene) {
    const { shown, q } = this;
    let free = 1;
    q.copy(shown).sub(focus);
    const span = q.x * q.x + q.z * q.z;
    for (const b of blocks) {
      const r = b.r * (b.alive ? 0.8 : 0.96);
      const [ox, oz] = [b.x - focus.x, b.z - focus.z];
      if (Math.hypot(shown.x - b.x, shown.z - b.z) >= r || shown.y > b.top + 0.6) continue;
      const mid = (ox * q.x + oz * q.z) / span;
      const miss = (ox - q.x * mid) ** 2 + (oz - q.z * mid) ** 2;
      const enter = mid - Math.sqrt(Math.max(0, r * r - miss) / span);
      if (enter > 0.12 && !buried) free = Math.min(free, enter);
      // La machine elle-même est dessous : la seule issue est par le haut.
      else shown.y = Math.min(b.top + 0.6, focus.y + Math.sqrt(span) * 1.1);
    }
    if (free >= 1) return;
    shown.copy(focus).addScaledVector(q, free);
    // Le ressort repart d'ici, pour ne pas revenir dans le mur à l'image suivante.
    this.near.v = Math.max(CLOSE, this.near.v * free);
    this.near.rate = Math.min(0, this.near.rate);
  }
}

/**
 * Ce qui bouge l'image sans déplacer la caméra : secousses, recul, coup de zoom, passage d'une vue à l'autre.
 * Rien de tout ça ne touche à la visée ni à la simulation : on l'ajoute juste avant de dessiner, on le retire juste après.
 */
export class Lens {
  private t = 0;
  /** Secousse qui dure : l'œil s'y fait, elle s'efface. */
  private worn = 0;
  private strength = 0;
  private push = new THREE.Vector3();
  private back = new THREE.Vector3();
  private zoom = 0;
  private zooming = 0;
  private pace = 8;
  private from = new THREE.Vector3();
  private turned = new THREE.Quaternion();
  private lens = 0;
  private left = 0;
  private span = 1;
  private eye = new THREE.Vector3();
  private aim = new THREE.Quaternion();
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private fov = 0;

  /** Un coup : la caméra recule dans ce sens et revient. `force` de 0 à 1. */
  kick(way: THREE.Vector3, force: number) {
    this.back.addScaledVector(way, force * shaking.power * 9);
    if (this.back.length() > 14) this.back.setLength(14);
  }

  /** Un moment qui compte : l'image s'ouvre (positif) ou se resserre (négatif), puis revient. En degrés. */
  punch(degrees: number) {
    if (!calm()) this.zooming += degrees * 17 * Math.min(1, shaking.power * 2);
  }

  /** Glisse de ce qu'on voit vers la vue suivante, au lieu de couper. */
  glide(camera: THREE.PerspectiveCamera, seconds: number) {
    if (calm()) return;
    // Demi-tour au milieu d'une glissade : on repart de ce qu'on voyait vraiment.
    const t = this.left > 0 ? 1 - this.left / this.span : 1;
    const k = t * t * (3 - 2 * t);
    this.from.lerp(camera.position, k);
    this.turned.slerp(camera.quaternion, k);
    this.lens += (camera.fov - this.lens) * k;
    this.left = this.span = seconds;
  }
  /** On est pressé : la glissade en cours finit tout de suite. */
  hurry() {
    this.left = Math.min(this.left, 0.08);
  }
  /** Coupe franche. */
  still() {
    this.left = this.zoom = this.zooming = this.worn = this.strength = 0;
    this.push.set(0, 0, 0);
    this.back.set(0, 0, 0);
  }

  /** `shake` : force du moment, 0,1 pour un frisson, 1 pour une explosion ; `heavy` de 1 à 3 : plus c'est gros, plus c'est lent. */
  update(dt: number, shake: number, heavy: number) {
    this.t += dt;
    this.left = Math.max(0, this.left - dt);
    this.worn += (Math.min(shake, 0.6) - this.worn) * (1 - Math.exp(-dt / (shake > this.worn ? 0.7 : 0.35)));
    // Un ronron permanent fatigue : il n'en reste qu'un quart. Un vrai choc, lui, passe entier.
    const felt = Math.max(0, shake - this.worn) + Math.min(shake, this.worn) * 0.25;
    this.strength = (1 - Math.exp(-2.1 * felt)) * shaking.power;
    this.pace += ([9.5, 7.5, 6][heavy - 1] - this.pace) * Math.min(1, dt);
    // Ressort de recul : il part vite, dépasse à peine, revient.
    const n = Math.max(1, Math.ceil(dt / 0.01));
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      this.back.addScaledVector(this.push, -170 * h).multiplyScalar(Math.exp(-17 * h));
      this.push.addScaledVector(this.back, h);
      this.zooming = (this.zooming - this.zoom * 60 * h) * Math.exp(-11 * h);
      this.zoom += this.zooming * h;
    }
  }

  /** Pose l'image. `far` : recul de la caméra, pour qu'une secousse se lise pareil de près et de loin. */
  on(camera: THREE.PerspectiveCamera, far: number) {
    this.eye.copy(camera.position);
    this.aim.copy(camera.quaternion);
    this.fov = camera.fov;
    let fov = this.fov + this.zoom;
    if (this.left > 0) {
      const t = 1 - this.left / this.span;
      const k = t * t * (3 - 2 * t);
      camera.position.lerpVectors(this.from, this.eye, k);
      camera.quaternion.slerpQuaternions(this.turned, this.aim, k);
      fov += (this.lens - this.fov) * (1 - k);
    }
    const s = this.strength;
    if (s > 0.004) {
      const w = this.t * this.pace * Math.PI * 2;
      // Trois ondes qui ne se répètent pas : ça secoue, ça ne vibre pas.
      const wave = (a: number, b: number) => Math.sin(w * a + b) * 0.65 + Math.sin(w * a * 1.63 + b * 2.7) * 0.35;
      camera.position.add(this.p.set(wave(0.83, 1), wave(1, 0), 0).multiplyScalar(s * Math.min(0.9, far * 0.007)).applyQuaternion(camera.quaternion));
      camera.quaternion.multiply(this.q.setFromEuler(this.e.set(wave(0.91, 4) * s * 0.0055, wave(0.74, 2) * s * 0.004, wave(0.62, 5) * s * 0.009)));
    }
    if (this.push.lengthSq() > 1e-6) camera.position.addScaledVector(this.push, Math.min(2.4, far * 0.035));
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  off(camera: THREE.PerspectiveCamera) {
    camera.position.copy(this.eye);
    camera.quaternion.copy(this.aim);
    if (camera.fov !== this.fov) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
  }
}
