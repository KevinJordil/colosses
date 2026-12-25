import * as THREE from 'three';
import { smooth } from './noise';
import { paceAt } from './roads';
import { gradeAt, PLAY_RADIUS, type Obstacle } from './terrain';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export interface Handling {
  speed: number;
  acceleration: number;
  turn: number;
  /** Virage possible à l'arrêt, en part du maximum. */
  pivot: number;
  /** Vitesse à laquelle le virage s'installe. */
  turnEase: number;
  /** Demi-largeur, train roulant compris. */
  girth: number;
}

/** Conduite commune à toutes les machines, petites ou géantes. */
export class Pilot {
  /** Ruines à contourner. */
  obstacles: Obstacle[] = [];
  /** Position au sol : c'est l'état du jeu, le reste n'est que de l'affichage. */
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  turn = 0;
  destination: THREE.Vector3 | null = null;
  /** Point à regarder une fois à l'arrêt. */
  facing: THREE.Vector3 | null = null;
  /** Conduite au clavier, de -1 à 1. */
  manual: { go: number; turn: number } | null = null;
  protected girth = 1;
  private detour = 0;

  /** Le cap le plus proche de la destination dont la voie est libre. */
  private clearHeading(goal: number, distance: number) {
    const range = Math.min(distance, 110);
    const blocked = (heading: number) => {
      const [hx, hz] = [Math.sin(heading), Math.cos(heading)];
      return this.obstacles.some((o) => {
        const [ox, oz] = [o.x - this.position.x, o.z - this.position.z];
        const ahead = ox * hx + oz * hz;
        if (ahead <= 0 || ahead - o.r - this.girth > range) return false;
        // Déjà au contact, on peut toujours longer.
        const least = Math.min(o.r + this.girth + 1, Math.hypot(ox, oz) - 0.5);
        const reach = Math.min(ahead, range);
        return Math.hypot(ox - hx * reach, oz - hz * reach) < least;
      });
    };
    if (!blocked(goal)) {
      this.detour = 0;
      return goal;
    }
    // On garde le côté choisi, sinon il hésite devant chaque ruine.
    for (let i = 1; i <= 18; i++) {
      for (const side of this.detour ? [this.detour] : [1, -1]) {
        if (blocked(goal + side * i * 0.14)) continue;
        this.detour = side;
        return goal + side * i * 0.14;
      }
    }
    this.detour = 0;
    return goal;
  }

  protected steer(dt: number, spec: Handling) {
    this.girth = spec.girth;
    // La route et le sol dur portent ; une paroi trop raide, on la grimpe au pas.
    const ahead = Math.sign(this.manual?.go || 1);
    const climb = gradeAt(this.position.x, this.position.z, Math.sin(this.yaw) * ahead, Math.cos(this.yaw) * ahead);
    const top = spec.speed * paceAt(this.position.x, this.position.z) * (1 - 0.75 * smooth(climb, 0.5, 1.1));
    const grip = spec.turn * THREE.MathUtils.lerp(spec.pivot, 1, Math.min(1, Math.abs(this.speed) / (spec.speed * 0.5)));
    let wantedSpeed = 0;
    let wantedTurn = 0;
    if (this.manual) {
      this.destination = null;
      wantedSpeed = this.manual.go * top * (this.manual.go < 0 ? 0.5 : 1);
      // En marche arrière, le volant agit à l'envers, comme en voiture.
      wantedTurn = this.manual.turn * grip * (this.speed < -0.5 ? -1 : 1);
    } else if (this.destination) {
      const dx = this.destination.x - this.position.x;
      const dz = this.destination.z - this.position.z;
      const distance = Math.hypot(dx, dz);
      // Si quelque chose occupe la place, s'arrêter à côté plutôt que tourner autour.
      if (distance < 3 || (this.detour && distance < this.girth * 1.35)) {
        this.destination = null;
        this.detour = 0;
      }
      else {
        const error = wrap(this.clearHeading(Math.atan2(dx, dz), distance) - this.yaw);
        wantedTurn = THREE.MathUtils.clamp(error * spec.turnEase * 6, -grip, grip);
        // Ce qui pivote mal tourne en roulant, sauf tout près du but où il ferait des ronds.
        const crawl = distance < this.girth * 2.2 ? 0.1 : 0.12 + (1 - spec.pivot) * 0.45;
        const straight = THREE.MathUtils.clamp(1 - Math.abs(error) / 1.1, crawl, 1);
        wantedSpeed = Math.min(top * straight, Math.sqrt(2 * spec.acceleration * 0.7 * distance));
      }
    } else if (this.facing) {
      const error = wrap(Math.atan2(this.facing.x - this.position.x, this.facing.z - this.position.z) - this.yaw);
      wantedTurn = THREE.MathUtils.clamp(error * spec.turnEase * 6, -grip, grip);
    }
    // On freine plus fort qu'on n'accélère.
    const step = spec.acceleration * dt * (Math.abs(wantedSpeed) < Math.abs(this.speed) ? 1.6 : 1);
    // Tout le couple est en bas : ça répond tout de suite, puis ça peine. Le temps pour arriver à fond ne change pas.
    const punch = Math.abs(wantedSpeed) > Math.abs(this.speed) ? 1.4 - 0.72 * Math.min(1, Math.abs(this.speed) / Math.max(1, top)) : 1;
    this.speed += THREE.MathUtils.clamp(wantedSpeed - this.speed, -step * punch, step * punch);
    // Redresser ou inverser le virage va plus vite que le prendre : la machine s'arrête de tourner quand on lâche.
    const ease = spec.turnEase * dt * (wantedTurn * this.turn < 0 || Math.abs(wantedTurn) < Math.abs(this.turn) ? 1.6 : 1);
    this.turn += THREE.MathUtils.clamp(wantedTurn - this.turn, -ease, ease);
    this.yaw = wrap(this.yaw + this.turn * dt);
    this.position.x += Math.sin(this.yaw) * this.speed * dt;
    this.position.z += Math.cos(this.yaw) * this.speed * dt;
    this.position.clampLength(0, PLAY_RADIUS + 10);
    for (const o of this.obstacles) {
      const [ox, oz] = [this.position.x - o.x, this.position.z - o.z];
      const d = Math.hypot(ox, oz);
      const least = o.r + this.girth;
      if (d >= least || d === 0) continue;
      this.position.x = o.x + (ox / d) * least;
      this.position.z = o.z + (oz / d) * least;
    }
  }
}
