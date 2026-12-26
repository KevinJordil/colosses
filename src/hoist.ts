import * as THREE from 'three';
import { calm, type Lens } from './chase';
import type { Weld } from './forge';
import type { PieceId } from './pieces';
import { Chain, Heat } from './heat';
import { YELLOW } from './chassis';
import type { Machine } from './machine';
import { truss } from './machinery';
import { DARK, IRON, RUSTY } from './parts';
import { Smith } from './smith';
import { seeded } from './random';
import type { Skin } from './skin';
import type { Part, Stage } from './stage';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const jitter = (k: number) => (Math.random() - 0.5) * k;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Les moments du montage, en secondes : la grue se dresse, tire la pièce du four, la porte, la lâche, on rivette, elle se replie. */
const RISE = 0.42;
const PULL = 0.95;
const SWING = 1.62;
const SHOCK = 1.95;
const HAMMER = 2.12;
const RIVETS = 7;
const RATE = 0.105;
const FOLD = 2.95;
const END = 3.5;

/** Ce que dit la plaque frappée au moment du choc. */
export interface Plate {
  title: string;
  line: string;
  color: string;
  /** Une légendaire prend son temps, et secoue plus fort. */
  grand: boolean;
}
interface Job {
  piece: Weld;
  machine: Machine;
  hold: THREE.Object3D;
  plate: Plate;
  heat: Heat;
  chain: Chain | null;
  /** Étais et câbles : ils apparaissent au choc. */
  props: THREE.Object3D | null;
  /** La grue, dans le repère de ce qui portera la pièce. */
  crane: { group: THREE.Group; mast: THREE.Group; top: THREE.Group; jib: THREE.Group; trolley: THREE.Group; high: number; from: number; to: number; reach: number } | null;
  /** Le crochet : milieu du dessus de la pièce, à sa place finale. */
  hook: THREE.Vector3;
  box: THREE.Box3;
  furnace: THREE.Vector3;
  t: number;
  pace: number;
  struck: boolean;
  rivets: number;
  steam: number;
  clank: number;
}

/**
 * Le montage d'une pièce choisie : une grue sort du pont, tire la pièce blanche de chaud de la fournaise, la balance au-dessus
 * de sa place et la lâche. Le choc, les rivets un par un, la vapeur. On continue de conduire pendant ce temps.
 * Rien ici ne change la partie : la pièce compte dès qu'elle est choisie.
 */
export class Hoist implements Part {
  private job: Job | null = null;
  private waiting: Plate | null = null;
  /** Un corps neuf se monte : la plaque tombe avec sa dernière tôle. */
  private body: { machine: Machine; plate: Plate; was: boolean } | null = null;
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private e = new THREE.Euler();
  /** Pour le son : un bruit, à un endroit. */
  onSound: (name: 'treuil' | 'tole' | 'massif' | 'pression' | 'trempe', at: THREE.Vector3, rate: number) => void = () => {};

  constructor(private stage: Stage, private lens: Lens) {}

  /** À appeler juste avant d'équiper : la prochaine pièce de ma machine passera par la grue. */
  expect(machine: Machine, id: PieceId, plate: Plate) {
    this.finish();
    this.waiting = plate;
    machine.sling = (piece, hold, relief) => {
      const { waiting } = this;
      if (!waiting || piece.id !== id) return false;
      machine.sling = () => false;
      this.waiting = null;
      if (calm()) {
        this.stage.hud.stamp(waiting.title, waiting.line, waiting.color, 2);
        return false;
      }
      this.job = this.rig(machine, piece, hold, relief, waiting);
      return true;
    };
  }
  /** Un corps neuf : il se forge tout seul, on frappe la plaque quand il est fini. */
  forge(machine: Machine, plate: Plate) {
    this.finish();
    this.body = { machine, plate, was: false };
  }

  private rig(machine: Machine, piece: Weld, hold: THREE.Object3D, relief: Skin | null, plate: Plate): Job {
    const { u, h, intake } = machine.plan;
    hold.updateWorldMatrix(true, false);
    piece.group.updateWorldMatrix(false, true);
    const box = new THREE.Box3();
    const back = new THREE.Matrix4().copy(piece.group.matrixWorld).invert();
    const m = new THREE.Matrix4();
    const one = new THREE.Box3();
    // Les étais et les câbles ne comptent pas : ils se soudent après.
    const [solid, props] = piece.drum ? [piece.group, null] : (piece.group.children as [THREE.Object3D, THREE.Object3D]);
    solid.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(one.copy(o.geometry.boundingBox!).applyMatrix4(m.multiplyMatrices(back, o.matrixWorld)));
    });
    const middle = box.getCenter(new THREE.Vector3());
    const hook = new THREE.Vector3(middle.x, box.max.y, middle.z);
    const furnace = new THREE.Vector3(...intake.at);
    if (relief) hold.worldToLocal(machine.body.localToWorld(furnace));
    const heat = new Heat(solid);
    if (props) props.visible = false;
    const { fighting } = this;
    const job: Job = { piece, machine, hold, plate, heat, props, chain: null, crane: null, hook, box, furnace, t: 0, pace: fighting ? 1.7 : plate.grand ? 0.85 : 1, struck: false, rivets: 0, steam: 0, clank: 0 };
    if (relief) {
      const size = box.getSize(new THREE.Vector3());
      const wide = Math.max(size.x, size.z) / 2;
      const foot = this.footing(relief, hook, wide + 0.55 * u, u, h);
      const reach = Math.max(0.8 * u, Math.hypot(hook.x - foot.x, hook.z - foot.z));
      // Juste assez haut pour que la pièce passe au-dessus du pont.
      const high = Math.max(box.max.y - foot.y + 1.4 * u, size.y + 1.7 * u);
      const to = Math.atan2(hook.x - foot.x, hook.z - foot.z);
      // Toujours un vrai balancement : la grue part du côté du four, jamais déjà en place.
      const toward = wrap(Math.atan2(furnace.x - foot.x, furnace.z - foot.z) - to);
      const from = to + (Math.sign(toward) || 1) * clamp(Math.abs(toward), 1.3, 2.2);
      job.crane = { ...this.derrick(high, reach * 1.18, u), high, from, to, reach };
      job.crane.group.position.copy(foot);
      const holder = new THREE.Group();
      holder.matrixAutoUpdate = false;
      holder.add(job.crane.group);
      job.chain = new Chain();
      holder.add(job.chain.mesh);
      this.stage.scene.add(holder);
    }
    this.pose(job);
    return job;
  }
  private get fighting() {
    return document.body.classList.contains('brawl');
  }

  /** Un bout de tôle à côté de la pièce, plutôt vers le milieu de la machine. */
  private footing(relief: Skin, hook: THREE.Vector3, away: number, u: number, h: number) {
    let least = Infinity;
    const best = new THREE.Vector3(hook.x * 0.3, h / 2, hook.z * 0.5);
    for (const k of [1, 1.4, 1.9]) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const [x, z] = [hook.x + Math.sin(a) * away * k, hook.z + Math.cos(a) * away * k];
      const y = relief.height('top', x, z);
      if (y === null) continue;
      const cost = (Math.abs(x) * 0.7 + Math.abs(z) * 0.25 + Math.abs(y - h * 0.5) * 0.8) / u + k;
      if (cost < least) {
        least = cost;
        best.set(x, y, z);
      }
    }
    return best;
  }

  /** Mât en treillis, flèche, contrepoids, chariot : tout sort du pont. */
  private derrick(high: number, reach: number, u: number) {
    const rng = seeded(7);
    const s = 0.3 * u;
    const make = (draw: (b: Smith) => void) => {
      const b = new Smith(rng, 71, u);
      draw(b);
      const g = b.build();
      g.traverse((o) => (o.receiveShadow = o.castShadow));
      return g;
    };
    const mast = make((b) => {
      truss(b, [0, -0.6 * u, 0], [0, high, 0], s, YELLOW, Math.max(3, Math.round(high / (s * 1.3))));
      b.cyl(s * 1.1, s * 1.25, 0.16 * u, IRON, [0, 0.05 * u, 0], 'y', 10);
    });
    const top = new THREE.Group();
    const jib = make((b) => {
      truss(b, [0, 0, -reach * 0.3], [0, 0, reach], s * 0.72, YELLOW, Math.max(4, Math.round(reach / s)));
      b.box(s * 1.7, s * 1.3, s * 1.5, RUSTY, [0, -s * 0.1, -reach * 0.3]);
      b.cyl(s * 0.75, s * 0.75, s * 0.7, DARK, [0, 0, 0], 'y', 10);
      b.beam([0, s * 2.2, 0], [0, s * 0.3, reach * 0.86], s * 0.09, IRON, true);
      b.beam([0, s * 2.2, 0], [0, s * 0.3, -reach * 0.28], s * 0.09, IRON, true);
      b.beam([0, 0, 0], [0, s * 2.3, 0], s * 0.3, IRON);
    });
    const trolley = make((b) => {
      b.box(s * 0.9, s * 0.3, s * 0.9, IRON, [0, -s * 0.45, 0]);
      b.cyl(s * 0.42, s * 0.42, s * 0.26, RUSTY, [0, -s * 0.72, 0], 'x', 12);
    });
    const group = new THREE.Group();
    jib.add(trolley);
    top.add(jib);
    group.add(mast, top);
    return { group, mast, top, jib, trolley };
  }

  /** Place la grue, la chaîne et la pièce pour cet instant. */
  private pose(job: Job) {
    const { piece, crane, chain, hook, furnace, t, heat, machine } = job;
    const { u } = machine.plan;
    const { group } = piece;
    if (!crane) {
      // Une pièce du tambour : deux mors la serrent, elle rougeoie et rapetisse sur l'axe.
      const k = clamp(t / SHOCK, 0, 1);
      group.scale.setScalar(1 + 0.6 * (1 - k * k * k) * (t < SHOCK ? 1 : 0));
      heat.set(t < SHOCK ? 1 : 1 - smoothstep(t, SHOCK, END));
      return;
    }
    const up = smoothstep(t, 0, RISE) * (1 - smoothstep(t, FOLD, END));
    const grow = up + Math.sin(clamp(t / RISE, 0, 1) * Math.PI) * 0.06;
    crane.mast.scale.y = Math.max(0.02, grow);
    crane.group.visible = up > 0.01;
    crane.top.position.y = crane.high * grow - (1 - grow) * 0.5 * u;
    crane.jib.rotation.x = -1.35 * (1 - smoothstep(up, 0.4, 1));
    // La flèche s'ébranle, arrive, dépasse un peu, revient.
    const s = clamp((t - PULL) / (SWING - PULL), 0, 1) ** 1.4;
    const swing = 1 - (1 - s) ** 3;
    const settle = t > SWING ? Math.sin((t - SWING) * 16) * 0.035 * Math.exp((SWING - t) * 7) : 0;
    crane.top.rotation.y = lerp(crane.from, crane.to, swing) + settle;
    const angle = crane.top.rotation.y;
    crane.trolley.position.z = crane.reach * lerp(0.72, 1, swing);

    // D'où pend la chaîne.
    const beam = this.p.set(Math.sin(angle) * crane.trolley.position.z, crane.top.position.y, Math.cos(angle) * crane.trolley.position.z).add(crane.group.position);
    const hang = beam.y - 0.75 * u;
    const pull = smoothstep(t, RISE * 0.6, PULL);
    const at = this.q;
    if (t < PULL) at.set(lerp(furnace.x, beam.x, pull ** 1.6), lerp(furnace.y, hang, pull), lerp(furnace.z, beam.z, pull ** 1.6));
    else if (t < SHOCK) {
      const fall = clamp((t - SWING - 0.06) / (SHOCK - SWING - 0.06), 0, 1) ** 2.4;
      at.set(lerp(beam.x, hook.x, fall), lerp(hang, hook.y, fall), lerp(beam.z, hook.z, fall));
    } else at.copy(hook);
    // Elle balance au bout de sa chaîne, en retard sur la flèche.
    const loose = t < SHOCK ? smoothstep(t, RISE, PULL) * (1 - smoothstep(t, SWING, SHOCK - 0.06)) : 0;
    const lag = Math.sin((t - PULL) * 7) * 0.3 * loose;
    const side = Math.sign(wrap(crane.to - crane.from));
    this.e.set(Math.sin(angle) * lag * side, (1 - swing) * 1.4 * -side, -Math.cos(angle) * lag * side * 0.8);
    const size = t < SHOCK ? lerp(0.2, 1, smoothstep(t, RISE * 0.6, PULL + 0.25)) : 1;
    group.rotation.copy(this.e);
    group.scale.setScalar(size);
    const pivot = hook.clone().multiplyScalar(size).applyEuler(this.e);
    group.position.copy(at).sub(pivot);
    group.visible = t > RISE * 0.6;
    // Blanche au sortir du four, encore rouge quand on la rivette.
    heat.set(t < SHOCK ? lerp(1, 0.72, smoothstep(t, PULL, SHOCK)) : 0.72 * (1 - smoothstep(t, SHOCK, END - 0.2)));

    if (!chain) return;
    const free = t > SHOCK + 0.1;
    chain.mesh.visible = up > 0.3 && t > RISE * 0.6;
    if (free) at.y = lerp(hook.y, hang, smoothstep(t, SHOCK + 0.1, SHOCK + 0.6));
    chain.stretch(beam.setY(beam.y - 0.25 * u), at, 0.2 * u);
  }

  /** Le milieu de la pièce, dans le monde. */
  private world(job: Job, p: THREE.Vector3) {
    return job.hold.localToWorld(p);
  }

  private strike(job: Job) {
    const { machine, box, plate, piece } = job;
    const { particles, hud } = this.stage;
    const { u } = machine.plan;
    const strong = plate.grand ? 1.7 : 1;
    job.struck = true;
    if (job.props) job.props.visible = true;
    hud.stamp(plate.title, plate.line, plate.color, plate.grand ? 2.8 : 2.1);
    machine.jolt(-4 * Math.sqrt(u) * strong);
    this.lens.punch(-3.5 * strong);
    const foot = this.world(job, new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
    this.lens.kick(new THREE.Vector3(0, -1, 0), 0.7 * strong);
    this.stage.shake(0.3 * strong, foot);
    machine.onClang(this.world(job, this.p.copy(piece.spot)), true);
    // Une couronne d'étincelles au pied de la pièce.
    const n = Math.round(44 * strong);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      this.q.set(lerp(box.min.x, box.max.x, 0.5 + x * 0.5), box.min.y, lerp(box.min.z, box.max.z, 0.5 + z * 0.5));
      this.world(job, this.q);
      const v = (4 + Math.random() * 6) * Math.sqrt(u) * strong;
      particles.emit(this.q, [x * v, (2 + Math.random() * 5) * Math.sqrt(u), z * v], { color: i % 4 ? '#ff9a3c' : '#ffe2a8', power: 9, size: (0.05 + Math.random() * 0.07) * Math.sqrt(u), heat: 1, gravity: 15, life: 0.5 + Math.random() * 0.7 });
    }
    particles.emit(foot, [0, 0, 0], { color: '#ffb35c', power: 3, size: 1.1 * u * strong, heat: 1, life: 0.14 });
    this.stage.dust(this.p.copy(foot), 8, 0.5 * u, 3.4 * u, '#6b5a48');
  }

  /** Un coup de masse sur un rivet, au pied de la pièce. */
  private rivet(job: Job) {
    const { machine, box } = job;
    const { u } = machine.plan;
    const a = job.rivets * 2.4;
    this.q.set(lerp(box.min.x, box.max.x, 0.5 + Math.cos(a) * 0.46), lerp(box.min.y, box.max.y, 0.12), lerp(box.min.z, box.max.z, 0.5 + Math.sin(a) * 0.46));
    this.world(job, this.q);
    this.stage.particles.spark(this.q, 7, '#ffd9a0', 4.5 * Math.sqrt(u));
    this.stage.particles.emit(this.q, [0, 0, 0], { color: '#fff0cc', power: 5, size: 0.3 * u, heat: 1, life: 0.07 });
    machine.jolt(-0.35 * Math.sqrt(u));
    this.onSound('tole', this.q, 1.25 + job.rivets * 0.06);
    job.rivets++;
  }

  private smoke(job: Job, dt: number) {
    const { machine, box, t } = job;
    const { particles } = this.stage;
    const { u } = machine.plan;
    const rate = t < RISE ? 26 : t < SHOCK ? 34 : t < FOLD ? 30 : 0;
    job.steam += dt * rate;
    while (job.steam > 1) {
      job.steam--;
      if (t < RISE) {
        // Le four s'emballe avant de cracher la pièce.
        this.world(job, this.q.copy(job.furnace));
        particles.emit(this.q, [jitter(2 * u), (2 + Math.random() * 3) * u, jitter(2 * u)], { color: '#ff8a2c', power: 5, size: 0.25 * u, grow: 0.5 * u, heat: 1, life: 0.35 });
        continue;
      }
      this.q.set(lerp(box.min.x, box.max.x, Math.random()), lerp(box.min.y, box.max.y, Math.random() * 0.5), lerp(box.min.z, box.max.z, Math.random())).applyMatrix4(job.piece.group.matrix);
      this.world(job, this.q);
      if (t < SHOCK) particles.emit(this.q, [jitter(1), -0.5, jitter(1)], { color: '#ffae4a', power: 7, size: 0.05 * Math.sqrt(u) + Math.random() * 0.05, heat: 1, gravity: 9, life: 0.5 + Math.random() * 0.5 });
      else particles.emit(this.q, [jitter(1.6 * u), (1 + Math.random() * 1.4) * u, jitter(1.6 * u)], { color: '#d8cfc2', size: 0.22 * u, grow: 1.1 * u, opacity: 0.26, life: 0.8 + Math.random() * 0.6 });
    }
  }

  /** Ce que la caméra doit montrer : de quel côté, et à quel point s'approcher. Rien en plein combat. */
  get shot(): { side: number; close: number; lift: number } | null {
    const { job } = this;
    if (this.fighting) return null;
    if (this.body) return { side: 0.75, close: 0.92, lift: 0 };
    if (!job || job.t > FOLD) return null;
    const { machine, hook } = job;
    // De trois quarts, du côté de la pièce ; jamais tout à fait devant : on conduit encore.
    const at = job.crane ? hook : job.furnace;
    const side = clamp(Math.abs(at.x) < 0.12 * machine.plan.w ? 0.7 : Math.sign(at.x) * (at.z > 0 ? 1.35 : 0.95), -1.35, 1.35);
    // Une pièce haute demande du recul, et un regard plus haut.
    const { h, view } = machine.plan;
    const over = job.crane ? Math.max(0, job.crane.group.position.y + job.crane.high - h * 0.9) : 0;
    return { side, close: 0.84 + Math.min(0.4, (over / view) * 0.8), lift: over * 0.35 };
  }

  begin() {
    this.waiting = this.body = null;
    this.clear();
  }

  /** Le montage en cours se termine d'un coup : une autre pièce attend. */
  private finish() {
    const { job } = this;
    if (job && !job.struck && job.machine.wears(job.piece)) this.stage.hud.stamp(job.plate.title, job.plate.line, job.plate.color, 1.6);
    this.clear();
  }
  private clear() {
    const { job } = this;
    this.job = null;
    if (!job) return;
    job.machine.settled(job.piece);
    if (job.props) job.props.visible = true;
    job.heat.free();
    job.chain?.free();
    const holder = job.crane?.group.parent;
    if (!holder) return;
    holder.removeFromParent();
    holder.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }

  update(dt: number) {
    const { body } = this;
    if (body) {
      const { forging } = body.machine;
      if (forging) body.was = true;
      else if (body.was) {
        this.body = null;
        this.crown(body.machine, body.plate);
      }
    }
    const { job } = this;
    if (!job) return;
    // Arrachée, ou le corps a changé : la grue remballe.
    if (!job.machine.wears(job.piece) || !job.hold.parent) return this.clear();
    const before = job.t;
    job.t += dt * job.pace;
    const { t } = job;
    job.hold.updateWorldMatrix(true, false);
    // Le four n'est pas toujours sur la voiture qui reçoit la pièce : en virage, il bouge par rapport à elle.
    if (job.crane && t < PULL) job.hold.worldToLocal(job.machine.body.localToWorld(job.furnace.set(...job.machine.plan.intake.at)));
    this.pose(job);
    job.piece.group.updateMatrix();
    const holder = job.crane?.group.parent;
    if (holder) {
      holder.matrix.copy(job.hold.matrixWorld);
      holder.matrixWorldNeedsUpdate = true;
    }
    this.smoke(job, dt);
    if (before === 0) this.onSound('pression', this.world(job, this.q.copy(job.furnace)), 0.8);
    if (t < SWING && t > RISE * 0.5 && (job.clank += dt * job.pace) > 0.13) {
      job.clank = 0;
      this.onSound('treuil', this.world(job, this.q.copy(job.hook)), 0.9 + Math.random() * 0.2);
    }
    if (!job.struck && t >= SHOCK) {
      this.strike(job);
      this.onSound('trempe', this.world(job, this.q.copy(job.hook)), 1);
    }
    while (job.rivets < RIVETS && t >= HAMMER + job.rivets * RATE) this.rivet(job);
    if (t >= END) this.clear();
  }

  /** Le dernier coup sur un corps neuf. */
  private crown(machine: Machine, plate: Plate) {
    const { hud, particles } = this.stage;
    const { u, w, h, l } = machine.plan;
    hud.stamp(plate.title, plate.line, plate.color, 2.8);
    this.lens.punch(-6);
    machine.jolt(-5 * Math.sqrt(u));
    machine.body.localToWorld(this.p.set(0, h * 0.5, 0));
    machine.onClang(this.p, true);
    this.onSound('massif', this.p, 0.75);
    this.onSound('trempe', this.p, 0.8);
    this.stage.shake(0.5, this.p);
    for (let i = 0; i < 70; i++) {
      this.q.set(jitter(w), (Math.random() - 0.3) * h, jitter(l));
      machine.body.localToWorld(this.q);
      if (i % 2) particles.spark(this.q, 1, '#ff9a3c', 8 * Math.sqrt(u));
      else particles.emit(this.q, [jitter(3 * u), (1 + Math.random() * 2) * u, jitter(3 * u)], { color: '#d8cfc2', size: 0.4 * u, grow: 1.8 * u, opacity: 0.3, life: 1.1 + Math.random() * 0.7 });
    }
  }
}
