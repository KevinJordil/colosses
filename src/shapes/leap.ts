import * as THREE from 'three';
import type { Machine } from '../machine';
import { heightAt } from '../terrain';
import { scissorSpec, type ScissorSpec } from './scissor';

/** La montée pend, la chute cogne : on retombe plus vite qu'on ne monte. */
const [RISE, FALL] = [26, 36];
/** Souffle d'un petit bond, et d'un saut chargé à fond en plus. */
const [HOP, FULL] = [0.18, 0.57];
/** Secondes pour charger à fond, par taille. */
const CHARGE = [0.85, 1.05, 1.3];
/** Hauteur gagnée après avoir quitté le sol : petit bond, puis saut chargé. */
const APEX = [[2.4, 15], [3, 17], [3.6, 19]];
/** Raideur des ciseaux, par taille : petit, ça rebondit ; gros, ça s'écrase lentement. */
const STIFF = [13, 9, 6.4];

const { clamp, lerp } = THREE.MathUtils;
/** Rayon écrasé autour de la machine quand elle retombe avec cette force. */
export const stompRadius = ({ plan }: Machine, force: number) => plan.handling.girth * 0.9 + (2.4 + 7 * force) * Math.sqrt(plan.u);
/** Force d'une retombée, de 0 à 1, d'après la vitesse d'impact. */
const forceOf = (v: number) => clamp((-v - 11) / 25, 0, 1);

export type Phase = 'sol' | 'charge' | 'pousse' | 'vol';

/** Le saut des ciseaux : on tasse, on lâche, la caisse part et arrache le châssis du sol. */
export class Leap {
  phase: Phase = 'sol';
  /** Charge accumulée, de 0 à 1, telle que le souffle la permet. */
  load = 0;
  /** Charge du saut en cours. */
  power = 0;
  /** Détente des ciseaux au-delà du repos, en mètres. */
  extend = 0;
  /** Ce que la tour penche, en radians : en arrière quand elle se tasse, en avant quand elle se jette. */
  lean = 0;
  /** Assiette du châssis en l'air : il se cabre, puis pique. */
  tilt = 0;
  /** Train replié (1) ou tendu vers le sol (0). */
  tuck = 0;
  /** Vitesse verticale de la caisse. */
  v = 0;
  /** Où elle va retomber, et les points de sa trajectoire. */
  readonly spot = new THREE.Vector3();
  readonly path = Array.from({ length: 14 }, () => new THREE.Vector3());
  /** Force prévue à la retombée ; 0 quand il n'y a rien à montrer. */
  foreseen = 0;
  private spec: ScissorSpec | null = null;
  private of: unknown = null;
  private rate = 0;
  private leanRate = 0;
  private held = 0;
  private from = 0;
  /** Altitude de la caisse, sans compter les ciseaux. */
  private high = 0;

  /** Ce que coûterait le saut chargé comme maintenant. */
  get cost() {
    return HOP + FULL * this.load;
  }

  /** Souffle gardé pour le saut en charge : l'élan du sprint ne le mange pas. */
  get reserve() {
    return this.phase === 'charge' ? this.cost : 0;
  }

  /** Tenir plus longtemps n'apporterait plus rien. */
  ripe(breath: number) {
    return this.phase === 'charge' && this.load > 0.15 && this.load >= Math.min(0.98, (breath - HOP) / FULL - 0.02);
  }

  reset() {
    this.phase = 'sol';
    this.load = this.power = this.extend = this.lean = this.tilt = this.tuck = this.v = this.rate = this.leanRate = this.foreseen = 0;
  }

  /** Plus personne ne tient la touche : elle se relève sans sauter. */
  cancel(who: Machine) {
    if (this.phase !== 'charge') return;
    this.phase = 'sol';
    this.load = this.foreseen = who.crouch = 0;
  }

  /** Vitesse à donner à la caisse pour monter d'autant. */
  private kick(size: number, load: number) {
    const [low, top] = APEX[size - 1];
    return Math.sqrt(2 * RISE * lerp(low, top, load));
  }

  /** Avance le ressort des ciseaux. */
  private spring(dt: number, want: number, stiff: number, damping: number) {
    // Corps tout juste changé sous terre : le ressort n'est pas encore pris en compte.
    if (!this.spec) return;
    const { low, high } = this.spec;
    // Petits pas : raide, à 20 images par seconde, il exploserait.
    const n = Math.ceil(dt / 0.012);
    for (let i = 0; i < n; i++) {
      this.rate += ((want - this.extend) * stiff * stiff - this.rate * 2 * damping * stiff) * (dt / n);
      this.extend += this.rate * (dt / n);
      if (this.extend < low || this.extend > high) {
        // Butée : la ferraille claque et rend un peu.
        this.extend = clamp(this.extend, low, high);
        this.rate *= -0.12;
      }
    }
  }

  /** Rend la force d'une retombée, ou 0. `took` passe à vrai quand le châssis quitte le sol. */
  update(dt: number, who: Machine, free: boolean, roof: number, flight: { took: boolean }): number {
    if (this.of !== who.plan) {
      this.of = who.plan;
      this.spec = scissorSpec(who.plan.stock!);
      this.reset();
      if (who.air > 0) {
        // Elle a changé de corps en plein vol : elle finit de tomber.
        this.phase = 'vol';
        this.high = who.rig.height + who.air;
      }
    }
    const spec = this.spec!;
    const { size } = who.plan;
    const { sprintPower } = who.evolution.stats;
    const stiff = STIFF[size - 1];
    let landed = 0;
    let lean = 0;

    if (this.phase === 'sol') {
      // Le choc passe d'un coup, puis elle se relève lourdement.
      const rising = this.extend < 0 && this.rate > -0.02 * spec.rest;
      this.spring(dt, 0, stiff * (rising ? 0.5 : 0.78), rising ? 0.62 : 0.2);
      this.tuck += (0 - this.tuck) * Math.min(1, dt * 6);
      lean = clamp(-this.rate / spec.rest, -1, 1) * 0.02;
      // Tenir en retombant recharge aussitôt : le souffle fait la différence.
      if (free && who.wish.jump && who.breath >= HOP && this.extend > spec.low * 0.75) {
        this.phase = 'charge';
        this.held = this.load = 0;
      }
    }
    if (this.phase === 'charge') {
      this.held += dt;
      const t = this.held / CHARGE[size - 1];
      this.load = clamp(Math.min(t, (who.breath - HOP) / FULL), 0, 1);
      const deep = 0.3 + 0.7 * Math.min(1, t);
      // À fond, tout tremble : elle ne demande qu'à partir.
      const strain = Math.max(0, this.load - 0.6) * Math.sin(who.time * 53) * 0.012 * spec.rest;
      this.spring(dt, spec.low * deep + strain, stiff * 0.8, 0.95);
      lean = -0.03 - 0.09 * this.load + Math.sin(who.time * 47) * 0.004 * this.load;
      who.crouch = Math.max(0.01, this.load);
      // Le moteur force pour tasser ; avec un sprint, elle prend son élan au lieu de ralentir.
      who.rush += ((who.sprinting ? 1 : lerp(0.85, 0.55, this.load)) - who.rush) * Math.min(1, dt * 5);
      if (!free) this.cancel(who);
      else if (!who.wish.jump && this.held > 0.13) {
        who.crouch = 0;
        if (who.breath < HOP) this.phase = 'sol';
        else {
          this.phase = 'pousse';
          this.power = this.load;
          who.breath = Math.max(0, who.breath - this.cost);
          this.from = this.extend;
        }
        this.load = 0;
      }
    }
    if (this.phase === 'pousse') {
      const top = this.top(spec, this.power);
      const v = this.kick(size, this.power);
      // La caisse part plus vite que l'ensemble : elle devra encore emporter le châssis.
      const end = v * 1.9;
      const push = (end * end) / (2 * Math.max(0.2, top - this.from));
      this.rate = Math.max(this.rate, 0) + push * dt;
      this.extend += this.rate * dt;
      lean = 0.05 + 0.08 * this.power;
      if (this.extend >= top) {
        this.extend = top;
        this.rate = 0;
        this.phase = 'vol';
        this.v = v;
        this.high = who.rig.height + top;
        flight.took = true;
        // Parti en plein sprint, il va plus loin.
        const run = who.sprinting ? Math.min(1.3, sprintPower) : 1;
        if (!who.puppet) who.sprinting = false;
        // Le bond emporte la machine dans le sens où elle allait.
        who.rush = lerp(1.15, 2.35, this.power) * run;
        if (Math.abs(who.speed) > 1) who.speed = Math.sign(who.speed) * who.pace;
      }
    } else if (this.phase === 'vol') {
      this.v -= (this.v > 0 ? RISE : FALL) * dt;
      this.high += this.v * dt;
      const ground = who.rig.height;
      // Trop haut pour elle, trop solide pour casser : elle glisse du toit, vers l'avant.
      if (roof && this.v < 0 && this.high - this.extend < ground + roof) {
        this.high = Math.min(ground + roof + this.extend, this.high - this.v * dt + 4 * dt);
        this.v = Math.max(this.v, 1.5);
        const push = (6 + 2 * size) * dt * (who.speed < -0.5 ? -1 : 1);
        who.position.x += Math.sin(who.yaw) * push;
        who.position.z += Math.cos(who.yaw) * push;
      }
      const drop = this.high - this.extend - ground;
      const left = this.v < 0 ? drop / Math.max(6, -this.v) : 9;
      const reach = left < [0.4, 0.52, 0.66][size - 1] || (this.power < 0.12 && this.v < 0);
      // En haut, elle ramasse son train sous elle ; en bas, elle tend tout vers le sol.
      this.spring(dt, reach ? spec.high * 0.16 : this.v > this.kick(size, this.power) * 0.72 ? spec.high * 0.8 : spec.low * 0.55, stiff * (reach ? 1.05 : 0.62), 0.75);
      this.tuck += ((reach || this.v > this.kick(size, this.power) * 0.6 ? 0 : 1) - this.tuck) * Math.min(1, dt * [8, 6, 4.5][size - 1]);
      lean = reach ? 0.03 : clamp(-this.v / 40, -1, 1) * 0.05;
      // Le sol peut monter plus vite qu'elle au départ : il la pousse, il ne la rattrape pas.
      if (this.v > 0) this.high = Math.max(this.high, ground + this.extend + 0.05);
      who.air = this.high - this.extend - ground;
      if (who.air <= 0) {
        who.air = 0;
        this.extend = clamp(this.high - ground, spec.low, spec.high);
        landed = Math.max(0.05, forceOf(this.v));
        // Toute la chute passe dans les ciseaux.
        this.rate = this.v;
        this.leanRate += 0.9 * landed;
        this.phase = 'sol';
        this.v = 0;
        who.rush = lerp(0.95, 0.4, landed);
        // Elle s'enfonce et dérape : l'élan reste dans le sable.
        who.speed *= lerp(0.85, 0.35, landed);
      }
    }
    const attitude = this.phase === 'vol' ? clamp(-this.v / 34, -1, 1) * lerp(0.05, 0.2, this.power) : 0;
    this.tilt += (attitude - this.tilt) * Math.min(1, dt * (who.air ? 5 : 9));
    this.leanRate += ((lean - this.lean) * 60 - this.leanRate * 7) * dt;
    this.lean += this.leanRate * dt;
    this.foresee(who, spec);
    return landed;
  }

  /** Jusqu'où les ciseaux s'ouvrent avant d'arracher le châssis. */
  private top(spec: ScissorSpec, power: number) {
    return spec.high * lerp(0.35, 1, power);
  }

  /** Quand la foreuse reprend la main : les ciseaux se replient. */
  yield(dt: number) {
    this.phase = 'sol';
    this.load = 0;
    this.spring(dt, 0, 7, 0.8);
    this.lean += -this.lean * Math.min(1, dt * 5);
    this.tilt += -this.tilt * Math.min(1, dt * 5);
    this.tuck += (1 - this.tuck) * Math.min(1, dt * 4);
    this.foreseen = 0;
  }

  /** La foreuse vient de crever la surface : c'est un saut comme un autre. */
  breach(who: Machine, v: number) {
    this.phase = 'vol';
    this.power = 0.3;
    this.v = v;
    this.high = who.rig.height + who.air + this.extend;
  }

  /** Déroule la suite du vol, pour montrer où elle retombe avant de lâcher la touche. */
  private foresee(who: Machine, spec: ScissorSpec) {
    this.foreseen = 0;
    if (this.phase === 'sol') return;
    const { size } = who.plan;
    const { position, yaw, evolution: { stats } } = who;
    const flying = this.phase === 'vol';
    const power = this.phase === 'charge' ? this.load : this.power;
    const above = who.rig.height - heightAt(position.x, position.z);
    // Le temps que les ciseaux s'ouvrent, elle avance encore un peu.
    const run = flying ? 0 : ((this.top(spec, power) - this.extend) / (this.kick(size, power) * 0.95)) * who.speed;
    let [x, z] = [position.x + Math.sin(yaw) * run, position.z + Math.cos(yaw) * run];
    let v = flying ? this.v : this.kick(size, power);
    let y = flying ? this.high : who.rig.height + this.top(spec, power);
    let speed = who.speed;
    if (!flying && Math.abs(speed) > 1) speed = (Math.sign(speed) * (who.pace / who.rush) * lerp(1.15, 2.35, power) * (who.sprinting ? Math.min(1.3, stats.sprintPower) : 1)) / (who.sprinting ? stats.sprintPower : 1);
    const [dx, dz] = [Math.sin(yaw) * speed, Math.cos(yaw) * speed];
    const step = 0.05;
    const trail: [number, number, number][] = [];
    for (let t = 0; t < 7; t += step) {
      v -= (v > 0 ? RISE : FALL) * step;
      y += v * step;
      x += dx * step;
      z += dz * step;
      const under = y - spec.high * 0.16 - above;
      const ground = heightAt(x, z);
      if (v < 0 && under <= ground) break;
      trail.push([x, Math.max(ground, under), z]);
    }
    this.spot.set(x, heightAt(x, z), z);
    this.path.forEach((p, i) => {
      const k = ((i + 1) / (this.path.length + 1)) * (trail.length - 1);
      const at = trail[Math.round(k)];
      if (at) p.set(...at);
      else p.copy(this.spot);
    });
    this.foreseen = Math.max(0.05, forceOf(v));
  }
}
