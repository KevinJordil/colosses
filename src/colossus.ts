import * as THREE from 'three';
import { glide, type Track } from './arena';
import { BODY_HEIGHT, createChassis, type Chassis } from './chassis';
import { Crew } from './crew';
import { createDrive, DRIVES, type Drive, type DriveId } from './drives';
import { Mounts } from './modules';
import type { Column } from './particles';
import type { V3 } from './parts';
import { Pilot } from './pilot';
import { settle } from './still';
import { heightAt } from './terrain';
import { createVillage, type Village } from './village';

/** Elle se baisse d'autant pour poser sa rampe au sol. */
const KNEEL = 3.4;
/** Vitesse maximale en tamisant. */
const SIFT_SPEED = 2.2;

/** Un géant de 75 mètres. Pour l'instant : le rival, et ce que tu peux espérer devenir. */
const FLIGHT_SPEED = 5.2;

export class Colossus extends Pilot {
  readonly model: Chassis;
  readonly village: Village;
  readonly crew: Crew;
  readonly mounts = new Mounts();
  drive!: Drive;
  /** La gueule est ouverte et broie. */
  feeding = false;
  /** La roue-pelle creuse. */
  sifting = false;
  onStep: Drive['onStep'] = () => {};
  /** Secondes de fuite : on vient de le voler. Même affolé, il reste plus lent que n'importe quel petit. */
  panic = 0;
  /** Conduit par un autre ordinateur : ce qu'on en a reçu en dernier. */
  puppet: Track | null = null;

  private height = 0;
  private fall = 0;
  private pitch = 0;
  private roll = 0;
  private time = 0;
  /** Ouverture de la gueule et descente de la roue-pelle, de 0 à 1. */
  maw = 0;
  dig = 0;
  private p = new THREE.Vector3();

  constructor(options: { seed: number; team: string; name: string; drive: DriveId; x: number; z: number; yaw: number }) {
    super();
    this.model = createChassis(options.seed, options.team);
    this.village = createVillage(options.seed + 1, options.team, options.name, this.model.torso);
    this.model.body.add(this.village.group, this.mounts.group);
    // Sur le dos du géant, entre les cabanes.
    const { body } = this.model;
    this.crew = new Crew({
      roots: [body],
      home: body,
      tall: 2.3,
      headcount: [0, 3, 5, 7][this.village.level],
      team: options.team,
      seed: options.seed + 300,
      room: new THREE.Box3(new THREE.Vector3(-8, 4, -17), new THREE.Vector3(8, 22, 14)),
      skip: () => [this.drive.group],
      loose: () => [this.mounts.group],
      turning: () => [],
      still: () => [],
      keep: () => [],
    });
    body.add(this.crew.works, this.crew.group);
    this.position.set(options.x, 0, options.z);
    this.yaw = options.yaw;
    this.height = heightAt(options.x, options.z) + BODY_HEIGHT;
    this.setDrive(options.drive);
    this.pose(0);
  }

  get body() {
    return this.model.body;
  }

  /** Change de train roulant ; le reste de la machine ne bouge pas. */
  setDrive(id: DriveId) {
    if (this.drive) {
      this.body.remove(this.drive.group);
      this.drive.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    }
    this.drive = createDrive(id, 77);
    this.drive.onStep = (at, w, l) => this.onStep(at, w, l);
    this.body.add(this.drive.group);
  }

  update(dt: number) {
    this.time += dt;
    const spec = DRIVES[this.drive.id];
    this.panic = Math.max(0, this.panic - dt);
    const pace = this.panic ? FLIGHT_SPEED : this.sifting ? Math.min(SIFT_SPEED, spec.speed) : spec.speed;
    if (this.puppet) glide(this, this.puppet, dt);
    else this.steer(dt, { ...spec, speed: pace, acceleration: this.panic ? 2.4 : spec.acceleration, turn: this.panic ? spec.turn * 1.6 : spec.turn, girth: 21, turnEase: 0.12 });
    this.pose(dt);
    this.village.update(dt, this.time);
    this.crew.update(dt, this.time);
    this.mounts.update(dt, this.time);
  }

  /** Des joints qui fuient : la vapeur traîne entre les étages, et on sent l'épaisseur de la machine. */
  private leaks: [V3, Column][] = ([[[12.6, -3, 8], 13, 0.2], [[-12.4, 2.4, -16], 17, 0.24], [[-6, 9.6, 1], 12, 0.2], [[7, 10.4, -9], 15, 0.2], [[3, -10, -26], 11, 0.16]] as [V3, number, number][])
    .map(([p, tall, thick]) => [p, { at: new THREE.Vector3(), color: new THREE.Color('#b3aa9c'), wide: 1.1, tall, thick }]);
  private columns: Column[] = [];
  /** Ses cheminées crachent sans arrêt : c'est à ça qu'on le reconnaît à l'horizon. */
  plumes() {
    const { exhausts } = this.model;
    exhausts.forEach((v, i) => {
      const c = (this.columns[i] ??= { at: new THREE.Vector3(), color: new THREE.Color(i % 2 ? '#2b2420' : '#14100e'), wide: 1.5, tall: 58 - i * 9, thick: 0.72 });
      v.getWorldPosition(c.at);
    });
    for (const [p, c] of this.leaks) c.at.set(...p).applyMatrix4(this.body.matrixWorld);
    return [...this.columns, ...this.leaks.map(([, c]) => c)];
  }

  /** Coup de reins pour casser un câble : la caisse part de côté. */
  lurch(side: number) {
    this.roll += side * 0.055;
    this.fall -= 2.5;
  }

  /** Angle qui amène le bout d'un bras au sol. */
  private reachDown(pivot: THREE.Object3D, length: number, clearance: number) {
    const ahead = pivot.position.z + length * 0.85;
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const ground = heightAt(this.position.x + pivot.position.x * cos + ahead * sin, this.position.z - pivot.position.x * sin + ahead * cos);
    const y = this.p.copy(pivot.position).applyMatrix4(this.body.matrixWorld).y;
    return Math.asin(THREE.MathUtils.clamp((y - ground - clearance) / length, -0.9, 0.9)) - this.pitch;
  }

  private pose(dt: number) {
    const m = this.model;
    const { body } = m;
    const effort = Math.min(1, this.speed / DRIVES[this.drive.id].speed + Math.abs(this.turn) * 2);
    const toward = (now: number, on: boolean, seconds: number) => THREE.MathUtils.clamp(now + ((on ? 1 : -1) * dt) / seconds, 0, 1);
    this.maw = toward(this.maw, this.feeding, 2.6);
    this.dig = toward(this.dig, this.sifting && !this.feeding, 3);
    const open = THREE.MathUtils.smoothstep(this.maw, 0, 1);
    const digging = THREE.MathUtils.smoothstep(this.dig, 0, 1);

    // Un poids sur ressorts : tout arrive en retard et dépasse un peu.
    const want = this.drive.move(dt, this);
    const wantedHeight = want.height - open * KNEEL + Math.sin(this.time * 0.9) * 0.08;
    this.fall += ((wantedHeight - this.height) * 16 - this.fall * 4.6) * dt;
    this.height += this.fall * dt;
    const ease = 1 - Math.exp(-2.2 * dt);
    this.pitch += (want.pitch - this.pitch) * ease;
    this.roll += (want.roll - this.roll) * ease;

    // Des moteurs mal réglés : tout tremble un peu, tout le temps, et davantage quand ça broie.
    const rattle = (Math.sin(this.time * 41) * 0.0009 + Math.sin(this.time * 67) * 0.0007) * (1 + open * 2.5);
    body.rotation.set(this.pitch + rattle, this.yaw, this.roll - rattle, 'YXZ');
    body.position.set(this.position.x, this.height, this.position.z);
    settle(body, false, true);
    this.drive.pose(dt, this);

    m.lip.rotation.x = THREE.MathUtils.lerp(-0.04, this.reachDown(m.lip, m.lipLength, 0.4), open);
    const chew = open * (0.5 + 0.5 * Math.sin(this.time * 2.1)) * 0.22;
    m.jaws.forEach((jaw, i) => (jaw.rotation.y = (i ? -1 : 1) * (0.05 + open * 0.62 - chew)));
    for (const r of m.rollers) r.rotation.x += r.userData.way * dt * (0.25 + open * 5);
    m.boom.rotation.x = THREE.MathUtils.lerp(-0.42 - open * 0.34, this.reachDown(m.boom, 25, 3.6), digging);
    m.boom.rotation.y = -0.06 - digging * (0.16 + Math.sin(this.time * 0.35) * 0.16);
    m.bucketWheel.rotation.x += dt * digging * 1.5;
    m.trommel.rotation.z += dt * (0.12 + digging * 2.2);
    m.cranes.forEach((c, i) => (c.rotation.y = i * 2.4 + Math.sin(this.time * 0.07 + i * 2) * 1.1));
    m.dangling.forEach(({ object, weight }, i) => {
      object.rotation.x = Math.sin(this.time * 1.5 + i * 2) * (0.03 + 0.12 * effort) * weight - this.pitch;
      object.rotation.z = Math.sin(this.time * 1.2 + i) * (0.03 + 0.1 * effort) * weight - this.roll;
    });
    for (const { object, axis, speed } of m.spinners) object.rotation[axis] += speed * dt * (0.35 + effort + open);
  }
}
