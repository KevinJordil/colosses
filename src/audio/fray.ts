import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { Boarding, Bout } from '../boarding/session';
import { Act, Mode } from '../units/kinds';
import type { Units } from '../units/units';
import { gainOf, HUM, type ShotId } from './mix';
import { Loop, Spot, type Mixer, type Point } from './mixer';

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const around = (at: Point, far: number): Point => {
  const [a, d] = [Math.random() * Math.PI * 2, far * (0.4 + 0.6 * Math.random())];
  return { x: at.x + Math.sin(a) * d, y: at.y, z: at.z + Math.cos(a) * d };
};

/** Où en est l'abordage, de 0 (on se jauge) à 1 (la vanne cède). */
export function boil(b: Bout) {
  return clamp(Math.max(b.grip[0], b.grip[1], 1 - Math.min(b.moral[0], b.moral[1]) / 80, b.leaking[0] || b.leaking[1] ? 0.85 : 0));
}

/** Le pont pendant un abordage, à hauteur d'homme : des bottes sur la tôle, des chaînes, des gorges, et la vapeur de la vanne. */
export class Fray {
  private deck: Loop;
  private wheels: { spot: Spot; turn: Loop; leak: Loop; was: number; open: number }[];
  private feet = new Map<number, number>();
  private clink = 2;
  private shout = 1;
  private moan = 4;
  private p = new THREE.Vector3();

  constructor(private mixer: Mixer, private units: Units, private shot: (id: ShotId, options: Parameters<Mixer['play']>[1]) => unknown) {
    this.deck = new Loop(mixer, mixer.bus('pont'), 0.5);
    this.wheels = [0, 1].map(() => {
      const spot = new Spot(mixer, 'pont');
      return { spot, turn: new Loop(mixer, spot.in, 0.12), leak: new Loop(mixer, spot.in, 0.2), was: 0, open: 0 };
    });
  }

  /** `b` : l'abordage où je suis ; `on` : je suis debout sur le pont, dans la peau du capitaine. */
  update(dt: number, boarding: Boarding | null, me: Fighter, on: boolean) {
    const b = on ? (boarding?.of(me) ?? null) : null;
    const { mixer } = this;
    // Les moteurs passent sous les pieds : on les sent, ils ne couvrent plus rien.
    mixer.trim('machine', b ? 0.42 : 1);
    mixer.trim('monde', b ? 0.6 : 1);
    this.deck.set('pont', b ? gainOf(HUM.pont) : 0, 1, dt);
    for (const [i, wheel] of this.wheels.entries()) this.valve(wheel, b, i, dt);
    if (!b) return void this.feet.clear();
    this.walk(b);
    if (b.end) return;
    const heat = boil(b);
    const ear = mixer.where;
    if ((this.clink -= dt) <= 0) {
      this.clink = 2.5 + 5 * Math.random();
      this.shot('chaine', { at: around(ear, 14), gain: 0.6 + 0.5 * Math.random(), rate: 0.8 + 0.35 * Math.random() });
    }
    // Les deux coques travaillent au bout des câbles.
    if ((this.moan -= dt) <= 0) {
      this.moan = 5 + 8 * Math.random();
      this.shot('grince', { at: around(ear, 20), gain: 0.7, rate: 0.62 + 0.3 * Math.random() });
    }
    if ((this.shout -= dt) <= 0) {
      // Plus ça chauffe, plus ça gueule ; et ce n'est jamais près de l'oreille.
      this.shout = (1.6 + 3.4 * Math.random()) * (1.25 - 0.7 * heat);
      this.shot('cri', { at: around(ear, 26), gain: 0.55 + 0.4 * heat, rate: 0.88 + 0.26 * Math.random() });
    }
  }

  /** Chaque pas de chacun, quand son pied touche. */
  private walk(b: Bout) {
    const me = this.mixer.where;
    for (const u of this.units.all) {
      if (!u.alive || u.mode !== Mode.deck || (u.owner !== b.by && u.owner !== b.who)) continue;
      const step = Math.floor(u.stride / Math.PI);
      const was = this.feet.get(u.id);
      this.feet.set(u.id, step);
      if (was === undefined || was === step || (u.act !== Act.walk && u.act !== Act.run && u.kind !== 'capitaine')) continue;
      if (Math.hypot(u.p.x - me.x, u.p.z - me.z) > 30) continue;
      this.shot('botte', { at: { x: u.p.x, y: u.p.y, z: u.p.z }, gain: u.act === Act.run || u.kind === 'capitaine' ? 1 : 0.7, rate: 0.92 + 0.16 * Math.random() });
    }
  }

  /** Le volant qui force, et la chaudière qui se vide derrière. */
  private valve(wheel: Fray['wheels'][number], b: Bout | null, side: number, dt: number) {
    const live = b && !b.end;
    const grip = live ? b.grip[side] : 0;
    // La nouvelle ne tombe que quatre fois par seconde : on lisse.
    const moves = grip > wheel.was + 1e-4 ? 1 : 0;
    wheel.open = clamp(wheel.open + (moves ? dt * 8 : -dt * 1.6));
    wheel.was = grip;
    if (live) wheel.spot.place(this.units.where(b.valves[side], this.p), 16, 6000);
    wheel.turn.set('vanne', live && grip < 1 ? gainOf(HUM.vanne) * wheel.open * (0.5 + 0.5 * grip) : 0, 0.8 + 0.5 * grip, dt);
    wheel.leak.set('vapeur', live ? gainOf(HUM.fuite) * (b.leaking[side] ? 1 : 0.55 * grip ** 2) : 0, b?.leaking[side] ? 0.82 : 1 + 0.35 * grip, dt);
  }

  /** Quelqu'un en prend une. `mine` : c'est moi qui frappe, ça a déjà fait son bruit. */
  wound(at: Point, { boot, heavy, mine }: { boot: boolean; heavy: boolean; mine: boolean }) {
    if (!mine) this.shot(boot ? 'ruade' : 'cogne', { at, gain: heavy ? 0.8 : 0.5, rate: 0.9 + 0.2 * Math.random() });
    if (Math.random() < 0.16) this.shot('cri', { at, gain: 0.8, rate: 0.9 + 0.3 * Math.random(), delay: 0.06 });
  }

  stop() {
    this.deck.stop();
    for (const w of this.wheels) {
      w.turn.stop();
      w.leak.stop();
      [w.was, w.open] = [0, 0];
    }
    this.feet.clear();
  }
  free() {
    this.stop();
    for (const w of this.wheels) w.spot.free();
  }
}
