import * as THREE from 'three';
import { mimic, type Pose } from './arena';
import { createHull, createTrailer, type Hull } from './bodies';
import { Crew } from './crew';
import { Rolling, Walking, type Drive, type DriveId, type Motion } from './drives';
import type { Evolution } from './evolution';
import { heed, turnTables, UNITS, weld, weldDrum, type Beat, type Host, type Weld } from './forge';
import { createGrabbers, type Grabber } from './grabbers';
import type { Post } from './reach';
import { build } from './filters';
import { WIND } from './materials';
import { IRON } from './parts';
import { Perch } from './perch';
import { Pilot } from './pilot';
import { planOf, type Plan, type TrailerPlan } from './plans';
import { PIECES, type PieceId } from './pieces';
import { kiln } from './kiln';
import { Linkage } from './relics';
import { Pack, Tinkers, type Lead } from './robots';
import { raked, Sifter } from './sifter';
import { LOOSE, Skin } from './skin';
import { Boiler, FULL } from './steam';
import { Battery } from './shapes/battery';
import { moor } from './shapes/berths';
import { Bellows } from './shapes/body';
import { giantRadius, seam, type ShapeId } from './shapes/kinds';
import { chain, consoles, Coupling, Foothold, Rack } from './shapes/mounts';
import { Drill, Jaws } from './shapes/nose';
import { Crane, Sails } from './shapes/sky';
import type { Rise, Shape } from './shapes/shape';
import { Gang } from './shapes/tail';
import { Town } from './shapes/town';
import { Giants, Scissors } from './shapes/under';
import { Flight } from './shapes/powers';
import { settle } from './still';
import { heightAt } from './terrain';

/** Durée d'une croissance, le temps que les morceaux s'assemblent. */
export const FORGE = 2.6;
const DROP = 0.75;

const elastic = (t: number) => 1 - Math.exp(-7 * t) * Math.cos(9 * t);

function dispose(object: THREE.Object3D) {
  object.removeFromParent();
  object.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (o instanceof THREE.Mesh) o.geometry.dispose();
  });
}

/** Une carrosserie posée sur son train : le tracteur, ou une remorque. */
class Rig {
  /** Le châssis : il suit le terrain, et porte le train. */
  readonly body = new THREE.Group();
  /** La caisse. Sans transformation c'est le châssis lui-même ; sinon elle vit sa vie au-dessus. */
  readonly cab: THREE.Group;
  /** Ce que les transformations demandent à la caisse, remis à zéro à chaque image. */
  readonly rise: Rise = { y: 0, z: 0, pitch: 0, roll: 0 };
  /** À genoux, de 0 à 1 : la caisse descend et penche ; des pattes se plient, des roues s'enfoncent à peine. */
  slump = 0;
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  height = 0;
  private up = new THREE.Vector3();
  /** Où le train le voulait à l'image d'avant. */
  private wanted: number | null = null;
  private climb = 0;
  private fall = 0;
  pitch = 0;
  private roll = 0;
  /** Le poids : la caisse s'assoit au départ, plonge au freinage, penche en virage, encaisse les chocs. */
  private sway = { pitch: 0, roll: 0, p: 0, r: 0 };
  private pull = 0;
  private pace: number | null = null;

  constructor(readonly hull: Hull, readonly drive: Drive, readonly ride: number, private size: number, private lift = 0, apart = false) {
    this.cab = apart ? new THREE.Group() : this.body;
    // Sans ciseaux, le train tient à la caisse : quand elle gîte ou se cabre, ses bras la suivent.
    this.base = lift ? this.body : this.cab;
    this.cab.rotation.order = 'YXZ';
    this.base.add(drive.group);
    this.cab.add(hull.group);
    this.rack = new Rack(this.cab, []);
  }
  /** Ce qui porte le train. */
  private base: THREE.Group;
  /** Tout ce qui peut porter une pièce sur cette caisse. */
  rack: Rack;

  /** Où passe le soufflet. */
  split = 0;

  /** La même conduite, vue du châssis : le train ne connaît pas la caisse. */
  private under: Motion | null = null;
  /** Ne gîte presque pas. */
  level = false;
  /** Ses blessures, de 0 à 1, et le côté où elle boite. Pour l'œil seulement : sa conduite n'y change pas. */
  ache = 0;
  lame = 1;
  private gait = 0;
  /** Où ses roues géantes posaient, l'image d'avant. */
  private sol: { height: number; roll: number } | null = null;

  settle(dt: number, who: Motion, shiver: number, time: number) {
    const m = (this.under ??= Object.create(who, { body: { value: this.base } }) as Motion);
    // Petit, ça rebondit ; gros, ça s'écrase lentement.
    const [spring, damping, ease] = [[70, 9, 11], [36, 6, 6], [20, 4.4, 3.4]][this.size - 1];
    const want = this.drive.move(dt, m);
    if (this.level) {
      // Des roues géantes n'ont pas de ressorts : la caisse monte et gîte avec elles, seuls les chocs la font rebondir.
      const { sol } = this;
      if (sol) [this.height, this.roll] = [this.height + want.height - sol.height, this.roll + want.roll - sol.roll];
      this.sol = want;
    }
    if ((m.air ?? 0) > 0) {
      // En vol, le sol défile dessous sans secouer la caisse.
      this.height += (want.height - this.height) * Math.min(1, dt * 14);
      this.fall = 0;
    }
    // L'amorti se mesure sur la pente elle-même : en montée régulière, la caisse ne traîne plus derrière son train.
    // Sur des pattes, chaque pas serait un à-coup : elle garde son balancement.
    if (dt > 0 && this.wanted !== null && this.drive.push) this.climb += (THREE.MathUtils.clamp((want.height - this.wanted) / dt, -9, 9) - this.climb) * Math.min(1, dt * 6);
    this.wanted = want.height;
    this.fall += ((want.height - this.height) * spring - (this.fall - this.climb) * damping) * dt;
    this.height += this.fall * dt;
    // Sur une crête, le corps ne passe jamais sous ses roues.
    this.height = THREE.MathUtils.clamp(this.height, want.height - this.ride * 0.3, want.height + this.ride * 0.5);
    const k = 1 - Math.exp(-ease * dt);
    const { hook } = m;
    let drop = 0;
    if (hook) {
      // Une remorque pend entre son crochet et ses roues : c'est ce qui la fait pencher, pas la bosse sous une roue.
      const middle = this.drive.middle ?? 0;
      const slope = THREE.MathUtils.clamp((this.height + hook.y - hook.level) / (hook.z - middle), -0.7, 0.7);
      this.pitch = Math.asin(slope);
      drop = middle * slope;
    } else this.pitch += (want.pitch - this.pitch) * k;
    this.roll += (want.roll - this.roll) * k;
    // En haut d'une tour de ciseaux, le même tremblement secouerait la caisse de plusieurs dizaines de centimètres.
    const rattle = (Math.sin(time * 41) * 0.0012 + Math.sin(time * 67) * 0.001) * (1 + shiver * 4) * (this.cab === this.body ? 1 : 0.15);
    this.lean(dt, m);
    if (hook) {
      // Tenue par son crochet, une remorque ne bascule pas autour de ses roues.
      this.body.rotation.set(this.pitch, m.yaw, this.roll + this.sway.roll - rattle, 'YXZ');
      this.body.position.set(m.position.x, this.height + drop + (m.air ?? 0), m.position.z);
    } else {
      const [pitch, roll] = [this.pitch + this.sway.pitch, this.roll + this.sway.roll];
      this.body.rotation.set(pitch, m.yaw, roll, 'YXZ');
      // Elle bascule autour du point où elle touche le sol, pas de son milieu : sinon son train et son tambour glisseraient dessous.
      const { up, ride } = this;
      up.set(0, 1, 0).applyQuaternion(this.body.quaternion);
      this.body.position.set(m.position.x + up.x * ride, this.height + (m.air ?? 0) + (up.y - 1) * ride, m.position.z + up.z * ride);
      // En butée, c'est le train qui la soulève : il ne lui rentre jamais dans le ventre.
      // En l'air, elle lâche peu à peu, sans à-coup au décollage ni à l'atterrissage.
      const held = 1 - Math.min(1, Math.abs(m.air ?? 0) / [0.8, 1.6, 2.8][this.size - 1]);
      if (held && this.drive.push) this.body.position.y += this.drive.push(this.body, up) * held;
      // Le moteur fait trembler la tôle, pas la place de la caisse.
      const low = this.slump;
      // Blessée, elle penche d'un côté et boite : à chaque tour, une roue, un galet ou une patte cède un peu.
      const { ache } = this;
      this.gait += (m.speed * dt) / (0.55 * ride);
      const dip = ache * Math.min(1, Math.abs(m.speed) / 3) * Math.max(0, Math.sin(this.gait)) ** 2;
      this.body.position.y -= (low * (this.drive.push ? 0.1 : 0.34) + dip * 0.05) * ride;
      this.body.rotation.set(pitch + rattle + low * 0.07 + dip * 0.02, m.yaw, roll - rattle + low * 0.06 + (ache * 0.05 + dip * 0.035) * this.lame, 'YXZ');
    }
    settle(this.body, false, true);
    if (this.cab !== this.body) {
      const { y, z, pitch } = this.rise;
      // Deux roues géantes ne se penchent pas : un essieu reste posé des deux côtés.
      const roll = this.rise.roll * (this.level ? 0.2 : 1);
      this.cab.position.set(0, this.lift + y, z).applyMatrix4(this.body.matrixWorld);
      this.cab.quaternion.copy(this.body.quaternion).multiply(this.q.setFromEuler(this.e.set(pitch, 0, roll)));
      settle(this.cab, false, true);
    }
    this.drive.pose(dt, m);
  }

  private lean(dt: number, m: Motion) {
    if (dt <= 0) return;
    const { sway } = this;
    const flying = (m.air ?? 0) !== 0;
    const raw = flying || this.pace === null ? 0 : THREE.MathUtils.clamp((m.speed - this.pace) / dt, -14, 14);
    this.pace = m.speed;
    this.pull += (raw - this.pull) * (1 - Math.exp(-9 * dt));
    const pitch = -this.pull * 0.0045;
    const roll = flying ? 0 : THREE.MathUtils.clamp(m.turn * m.speed * 0.006, -0.035, 0.035);
    // Petit, ça se rattrape vite ; gros, ça balance longtemps.
    const beat = [13, 9, 6.2][this.size - 1];
    const n = Math.max(1, Math.ceil(dt / 0.012));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      sway.p += ((pitch - sway.pitch) * beat * beat - sway.p * beat * 0.75) * h;
      sway.r += ((roll - sway.roll) * beat * beat - sway.r * beat * 0.75) * h;
      sway.pitch = THREE.MathUtils.clamp(sway.pitch + sway.p * h, -0.07, 0.07);
      sway.roll = THREE.MathUtils.clamp(sway.roll + sway.r * h, -0.07, 0.07);
    }
  }

  /** Bascule, en radians par seconde : vers l'avant, vers la gauche. */
  rock(front: number, side: number) {
    this.sway.p += front;
    this.sway.r -= side;
  }

  /** Écarte les deux moitiés, puis relit où en est tout ce qui porte. */
  part(slide: number) {
    this.hull.halves?.forEach((g, i) => (g.position.z = i ? -slide : slide));
    this.rack.read();
  }

  jolt(speed: number) {
    this.fall += speed;
  }

  free() {
    dispose(this.body);
    if (this.cab !== this.body) dispose(this.cab);
  }
}

interface Trailer extends Motion {
  /** Vitesse verticale, quand la machine l'arrache du sol. */
  hop: number;
  plan: TrailerPlan;
  rig: Rig;
  axle: THREE.Vector3;
}

/** La machine d'un joueur : elle se reconstruit toute seule d'après son évolution. */
export class Machine extends Pilot {
  readonly root = new THREE.Group();
  plan: Plan;
  rig!: Rig;
  grabbers: Grabber[] = [];
  fittings: Weld[] = [];
  /** Ce que visent les tourelles. */
  quarry: THREE.Vector3 | null = null;
  /** Force de la tempête, de 0 à 1. */
  gale = 0;
  crew!: Crew;
  /** Petites forteresses et robots qui l'accompagnent. */
  readonly pack: Pack;
  private tinkers: Tinkers | null = null;
  sifter!: Sifter;
  /** Le siège du harponneur, toujours monté. */
  perch!: Perch;
  private perched = -1;
  /** Ce qui retient la machine : câble tendu, filon dur. De 0 à 1. */
  drag = 0;
  /** Une épave entre par l'avant, le tambour s'écarte. */
  gaping = false;
  /** Métal sous le tambour, de 0 à 1. */
  bounty = 0;
  time = 0;
  /** Souffle restant pour le sprint, de 0 à 1. */
  breath = 1;
  sprinting = false;
  /** Au corps à corps : vapeur à bloc après une parade, ou pression qui monte (combat/charge.ts). */
  primed = false;
  cocked = false;
  /** Pression de la chaudière, de 0 à 1 : voir steam.ts. */
  steam = 0;
  readonly boiler = new Boiler();
  /** Ce que le joueur, ou le robot, demande en ce moment. Trois gestes, trois touches : ils se font l'un pendant l'autre. */
  readonly wish = { sprint: false, jump: false, dive: false };
  /** Plus personne ne demande rien. */
  calm() {
    this.wish.sprint = this.wish.jump = this.wish.dive = false;
  }
  /** Machine simulée ailleurs : ce qu'on en a reçu en dernier. */
  puppet: Pose | null = null;
  /** Amarrée (src/boarding) : elle est tenue là, ni volant ni réseau n'y changent rien. */
  berth: { x: number; z: number; yaw: number; speed: number } | null = null;
  /** Avancement de la croissance ; à FORGE et au-delà, elle est finie. */
  forged = FORGE;
  // --- Ce que les transformations font vivre ; powers.ts écrit, les formes lisent.
  /** Ce qui est monté sur cette machine, forme par forme. */
  shapes = new Map<ShapeId, Shape>();
  /** Hauteur au-dessus du sable ; négative dessous. */
  air = 0;
  /** En l'air : assiette du châssis, et train replié (1) ou tendu (0). */
  tilt = 0;
  tuck = 0;
  /** Les ciseaux : tassés avant de bondir (0 à 1), puis en pleine détente. */
  crouch = 0;
  lifting = false;
  /** La foreuse : sous le sable, et le sens du mouvement, de -1 (remonte) à 1 (plonge). */
  buried = false;
  sinking = 0;
  /** Le soufflet : écartement en plus, inspiration en cours, et souffle qui part. */
  stretch = 0;
  inhale = 0;
  puff = false;
  /** Quelque chose passe entre les dents. */
  gnawing = false;
  /** Combien des siens sont à bord en ce moment, écrit par units/ ; -1 quand personne ne compte. La ville s'éclaire avec. */
  folk = -1;
  /** Vitesse gagnée ou perdue en l'air et sous le sable. */
  rush = 1;
  /** Train abîmé, graisse sous les roues : ce qu'il reste de vitesse, de 0 à 1. */
  limp = 1;
  /** À genoux, de 0 à 1 : la caisse s'affaisse sur son train (src/boarding/kneel.ts). */
  slump = 0;
  /** Ce que le mur de tempête laisse de vitesse, 1 dehors. */
  mire = 1;
  /** Saut et plongée. */
  readonly flight = new Flight();
  /** Copie de la caisse posée au sol : le filtre ne doit pas croire qu'il vole. */
  private ghost = new THREE.Group();
  onStep: Drive['onStep'] = () => {};
  /** Un morceau vient de se poser, en coordonnées du monde. */
  onClang: (at: THREE.Vector3, big: boolean) => void = () => {};

  /** Étincelles d'une pièce animée, en coordonnées du monde. */
  onSpark: Beat['spark'] = () => {};
  /** Les robots demandent le débris le plus proche. */
  seek: (at: THREE.Vector3, radius: number) => THREE.Vector3 | null = () => null;
  private trailers: Trailer[] = [];
  /** Pièces qui n'ont trouvé aucune place : leur effet compte quand même. */
  private lost = new Set<PieceId>();
  private sinceWeld = 0;
  /** Relief de la caisse et de chaque remorque, pour y souder des pièces. */
  private skins: { skin: Skin; rig: Rig; area: number }[] = [];
  /** L'avant du châssis seul, quand une foreuse cache le reste. */
  private prow: Skin | null = null;
  private landed = 0;
  /** Morceaux de transformation qui arrivent aussi en vol, et où ils se posent. */
  private brought: { object: THREE.Object3D; from: THREE.Vector3; body: THREE.Group; home?: THREE.Vector3 }[] = [];
  private bite = 0;
  private p = new THREE.Vector3();
  private q = new THREE.Quaternion();
  /** Rotule du siège sur la caisse au repos, tôle sous elle, plancher, et rang de ce qui la porte. */
  private seat = new THREE.Vector3();
  private foot = 0;
  private floor = 0;
  private bearer = 0;
  /** Le siège au bout d'un mât, dans le repère du mât. */
  private nest: THREE.Vector3 | null = null;
  /** Mâts et tours, chacun sur ce qui le porte. */
  private holds: Foothold[] = [];
  /** Barres d'attelage, et le point où chacune prend sur la voiture de devant. */
  private ends = [new THREE.Vector3(), new THREE.Vector3()];
  private couplings: { bar: Coupling; at: THREE.Vector3 }[] = [];

  constructor(readonly evolution: Evolution, readonly team: string, private seed: number, private luck = seed) {
    super();
    this.plan = planOf(evolution.base, [], []);
    this.pack = new Pack(team);
    this.root.add(this.pack.group);
    this.rebuild(true);
  }

  /** La caisse : c'est elle qu'on suit, qu'on éclaire et où tout se soude. */
  get body() {
    return this.rig.cab;
  }

  /** Une transformation montée, avec son vrai type. */
  shape<T extends Shape>(id: ShapeId) {
    return this.shapes.get(id) as T | undefined;
  }

  get wagons() {
    return this.shape<Gang>('attelage')?.wagons ?? [];
  }

  /** Pour ceux qui marchent dessus : les remorques, et ce qui doit rester libre sur le toit. */
  get hitched() {
    return this.trailers;
  }
  get clear() {
    return this.skins[0]?.skin.kept ?? [];
  }

  /** Part du vent dans le dos, de -1 à 1. */
  get tailwind() {
    return (Math.sin(this.yaw) * WIND.x + Math.cos(this.yaw) * WIND.y) / Math.hypot(WIND.x, WIND.y);
  }

  get exhausts() {
    return this.rig.hull.exhausts;
  }

  /** Occupée à se reconstruire. */
  get busy() {
    return this.draft !== null || this.forged < FORGE * 0.7;
  }
  /** Un corps neuf s'assemble, ou va le faire. */
  get forging() {
    return this.draft !== null || this.forged < FORGE;
  }
  /** Le prochain corps, en train d'être construit à côté, sur plusieurs images. */
  private draft: Machine | null = null;
  /** Le plan du corps qui arrive, quand l'ancien n'existe déjà plus. */
  coming: Plan | null = null;
  private cancel = () => {};
  /** Le nouveau corps vient de remplacer l'ancien, quelques images après `rebuild()`. */
  onBody: () => void = () => {};
  /** Prépare le dessin du corps qui vient d'être construit, avant qu'il prenne sa place. */
  ahead: (root: THREE.Object3D) => Iterable<unknown> = () => [];

  /** Vitesse de pointe actuelle, pièces et tempête comprises. */
  get pace() {
    const { stats } = this.evolution;
    // Sous voiles, la tempête pousse au lieu de freiner ; même contre le vent, on tire des bords.
    const wind = this.shapes.has('voiles') ? 1 + 0.5 * this.gale * (0.6 + 0.4 * this.tailwind) : 1 - 0.3 * this.gale * (1 - stats.shelter);
    return this.plan.handling.speed * stats.speed * (1 + FULL * this.steam * stats.steam + (this.sprinting ? stats.sprintPower - 1 : 0)) * wind * this.rush * this.limp * this.mire;
  }

  private driveFor(base: DriveId, plan: Plan): Drive {
    const seed = this.seed + plan.size;
    if (plan.shapes.includes('geantes')) return new Giants(plan, seed);
    // Sous des ciseaux, le train reste en bas : il garde ses cotes d'avant.
    const mount = plan.lift && base === 'chenilles' ? { ...plan.mount, ride: plan.stock!.mount.ride } : plan.lift ? { ...plan.stock!.mount, piston: [plan.mount.piston[0], Math.min(plan.mount.piston[1], -plan.h * 0.3)] as [number, number] } : plan.mount;
    if (base === 'pattes') return new Walking(seed, plan.legs, mount, plan.gait!);
    return new Rolling(base, seed, plan.specs, { ...mount, gap: plan.gap });
  }

  /** Construit les transformations prises, chacune dans sa région. */
  private dress(plan: Plan) {
    const { team, seed } = this;
    const makers: Record<ShapeId, () => Shape | null> = {
      geantes: () => ({ pieces: [], relief: [], keep: [], update: () => {} }),
      ciseaux: () => new Scissors(plan, team, seed + 301),
      soufflet: () => new Bellows(plan, team, seed + 311),
      voiles: () => new Sails(plan, team, seed + 321),
      grue: () => new Crane(plan, team, seed + 331),
      foreuse: () => new Drill(plan, team, seed + 341),
      machoires: () => new Jaws(plan, team, seed + 351, this.rig.hull.lid!),
      attelage: () => new Gang(plan, team, seed + 361, raked(this.filtering(plan))),
      ville: () => new Town(plan, team, seed + 371, this.rig.hull.exhausts),
      batterie: () => new Battery(plan, team, seed + 381, this.rig.hull.exhausts),
    };
    this.shapes = new Map(plan.shapes.map((id) => [id, makers[id]()!]));
    const { cab, hull } = this.rig;
    for (const s of this.shapes.values()) {
      if (s.cab) cab.add(s.cab);
      if (s.frame) this.rig.body.add(s.frame);
      if (s instanceof Gang) {
        this.root.add(s.world);
        s.onStep = (at, w, l, yaw) => this.onStep(at, w, l, yaw);
      }
    }
    // Un nouveau nez tient à la moitié avant. Puis on recense tout ce qui bouge d'un bloc, avant que rien n'ait bougé.
    const { halves = [], lid } = hull;
    if (halves.length) {
      const front = new Rack(cab, [halves[0]]).at(1).group;
      for (const s of this.shapes.values()) if (s.fore && s.cab) front.add(s.cab);
    }
    const parts = [...halves, lid, ...[...this.shapes.values()].map((s) => s.carrier)].filter((p) => p !== undefined);
    this.rig.rack = new Rack(cab, [...new Set<THREE.Object3D>(parts)]);
    this.rig.rack.read();
    for (const s of this.shapes.values()) if (s.moored) moor(s.moored, this.rig.rack, hull, this.shapes.get('foreuse')?.carrier, plan);
    // Mâts, tour, berceau, soufflet : ils arrivent d'un bloc après la tôle qui les porte, au lieu de l'attendre en l'air. Les ciseaux, eux, sont dessous.
    this.brought = [...this.shapes].flatMap(([id, s]) => [...(s.cab && id !== 'ciseaux' ? [{ object: s.cab, from: new THREE.Vector3(0, 9 * plan.u, 0) }] : []), ...s.pieces].map((p) => ({ ...p, body: this.rig.cab, home: p.object.position.clone() })));
    [this.stretch, this.inhale, this.crouch, this.lifting] = [0, 0, 0, false];
    if (!plan.shapes.includes('foreuse')) this.buried = false;
  }

  /** Le plan vu par le filtre : ni les roues géantes ni les mâchoires ne changent sa largeur. */
  private filtering(plan: Plan): Plan {
    const { stock } = plan;
    if (!stock) return plan;
    const { gap = 0 } = plan;
    const [x, y, z] = stock.intake.at;
    const intake = { ...stock.intake, at: [x, plan.deck !== undefined && stock.intake.mode === 'top' ? plan.deck + 0.5 * stock.u : y, z + Math.sign(z - 0.01) * (gap / 2)] as [number, number, number] };
    return { ...plan, handling: { ...plan.handling, girth: stock.handling.girth }, intake, gait: plan.gait ?? stock.gait };
  }

  /**
   * Nouveau corps, nouveau train : seule la croissance passe par ici.
   * Avec `instant`, tout est prêt au retour. Sinon le corps se construit à côté, sur plusieurs images, pendant que l'ancien
   * roule encore ; `onBody` dit quand il prend sa place. `bare` : l'ancien n'existe plus, on ne le montre pas en attendant.
   */
  rebuild(instant = false, bare = false) {
    this.drop();
    // Le brouillon lit tout sur la vraie machine, mais n'écrit que sur lui-même.
    const draft = Object.create(this) as Machine;
    Object.assign(draft, { root: new THREE.Group(), trailers: [], couplings: [] });
    const { evolution } = this;
    const plan = planOf(evolution.base, evolution.forms, [...evolution.shapes.keys()]);
    const steps = draft.raise(plan);
    if (instant) {
      while (!steps.next().done);
      return this.adopt(draft, true);
    }
    this.draft = draft;
    const { ahead } = this;
    this.cancel = kiln.start((function* () {
      yield* steps;
      yield* ahead(draft.root);
    })(), () => {
      this.draft = null;
      this.adopt(draft, false);
      this.onBody();
    });
    if (bare) this.coming = plan;
    // En attendant, la vieille tôle tremble.
    this.rig.jolt(3 + this.plan.size);
    if (bare) for (const o of this.root.children) if (o !== this.pack.group) o.visible = false;
  }

  /** Abandonne le corps en cours de construction. */
  private drop() {
    if (!this.draft) return;
    this.cancel();
    this.draft.root.userData.scrapped = true;
    dispose(this.draft.root);
    this.draft = this.coming = null;
  }

  /** Pose la machine ailleurs, telle quelle. */
  land(x: number, z: number, yaw: number) {
    this.position.set(x, 0, z);
    this.yaw = yaw;
    this.park();
    this.rig.height = heightAt(x, z) + this.rig.ride;
  }

  /** Construit tout un corps, étape par étape ; à chaque `yield`, on peut souffler. */
  private *raise(plan: Plan) {
    const { evolution, team, seed } = this;
    this.plan = plan;
    const { stock = plan, lift = 0, gap = 0 } = plan;
    const hull = yield* createHull(plan, team, seed + plan.size * 7);
    yield 'coque';
    this.rig = new Rig(hull, this.driveFor(evolution.base, plan), plan.mount.ride - lift, plan.size, lift, plan.shapes.length > 0);
    this.rig.split = plan.shapes.includes('soufflet') ? seam(stock) : 0;
    this.rig.level = plan.shapes.includes('geantes');
    this.rig.drive.onStep = (at, w, l) => this.onStep(at, w, l);
    this.root.add(this.rig.body, this.rig.cab);
    yield 'train';
    this.dress(plan);
    this.girth = plan.handling.girth;
    yield 'formes';

    for (const [i, tp] of plan.trailers.entries()) {
      const rig = new Rig(createTrailer(tp, plan.u, team, seed + 40 + i + plan.size * 9, i), new Rolling('roues', seed + 60 + i, tp.specs, tp.mount), tp.mount.ride, plan.size);
      const t: (typeof this.trailers)[number] = { plan: tp, rig, axle: new THREE.Vector3(), position: new THREE.Vector3(), yaw: this.yaw, speed: 0, turn: 0, hop: 0, body: rig.body };
      // Chaque voiture laisse ses traces dans son propre sens.
      rig.drive.onStep = (at, w, l) => this.onStep(at, w, l, t.yaw);
      this.root.add(rig.body);
      this.trailers.push(t);
      yield 'remorque';
    }

    yield* this.survey();
    for (const s of this.shapes.values()) for (const o of s.sweeps ?? []) this.skins[0].skin.sweep(o);
    yield* this.brace();
    this.plant();
    // Les bras de ramassage doivent aussi voir les voiles, la grue et les mâts.
    for (const s of this.shapes.values()) for (const o of new Set([...(s.cab ? [s.cab] : []), ...s.pieces.map((p) => p.object)])) {
      if (o.parent && !(s instanceof Gang) && !s.relief.includes(o)) this.skins[0].skin.overhang(o, chain(o, this.rig.cab));
      yield 'gréement';
    }
    yield 'attaches';

    // L'équipage marche sur ce qui couvre le plus de pont : la caisse, une moitié, la mâchoire du haut.
    const { skin } = this.skins[0];
    const front = gap ? Math.min(stock.l * 0.24 - gap / 2, this.rig.split - gap / 2 - 0.3 * plan.u) : stock.l * 0.24;
    const berth = this.rig.rack.at(skin.widest(stock.w * 0.42, -plan.l * 0.44, front));
    const ship = berth.group;
    const { at: [px, , pz], w: wide } = this.filtering(plan).intake;
    // Ici `this` n'est qu'un brouillon : ce qui se relit plus tard se lit sur la vraie machine.
    const m = Object.getPrototypeOf(this) as Machine;
    const { rig } = this;
    this.crew = new Crew({
      roots: [...new Set([rig.body, rig.cab])],
      home: ship,
      deck: berth === this.rig.rack.at(0) ? undefined : berth.part,
      tall: [1.2, 1.75, 2.5][plan.size - 1],
      headcount: [1, 3, 5][plan.size - 1],
      team,
      seed: seed + 300,
      skip: () => [m.pack.group, ...(m.tinkers ? [m.tinkers.group] : [])],
      loose: () => [rig.drive.group, m.sifter.group, ...m.grabbers.map((g) => g.group), ...rig.rack.mounts.slice(1).filter((o) => o.group !== ship).map((o) => o.part), ...rig.hull.spinners.map((o) => o.object), ...m.fittings.flatMap((f) => [...f.guns, ...f.turntables, ...f.spinners.map((o) => o.object)])],
      turning: () => [m.perch.group, ...m.fittings.flatMap((f) => [...f.guns, ...f.turntables])],
      still: () => m.fittings.map((f) => f.group),
      keep: () => m.clear,
      pit: stock.intake.mode === 'top' ? { x: px, z: pz, r: wide * 0.6 } : undefined,
    });
    ship.add(this.crew.works, this.crew.group);

    yield 'équipage';

    this.perch = new Perch(team, plan.u);
    this.perched = -1;
    this.body.add(this.perch.group);
    yield 'siège';
    // Le timon et les guides du filtre se boulonnent dans de la vraie tôle, celle de la moitié avant s'il y a un soufflet. Sur des ciseaux, tout reste sur le châssis.
    this.sifter = new Sifter(this.filtering(plan), team, (p, reach) => (lift ? null : skin.closest(p, reach, gap ? 1 : 0)));
    (lift ? this.rig.body : this.body).add(this.sifter.group);
    // Avec un nouveau nez, l'échelle qui montait devant n'a plus de place : le métal saute tout seul.
    if (plan.base !== 'chenilles' && plan.shapes.some((s) => s === 'foreuse' || s === 'machoires')) this.sifter.group.children[1].visible = false;
    if (plan.base !== 'chenilles') this.fence();
    // Ce que l'équipage escalade, tant qu'on a le temps.
    for (const s of hull.surfaces.slice(1)) {
      void s.data;
      yield;
    }
    // Le toit se lit dans `skin` : son relevé garderait toutes les tôles en mémoire.
    hull.surfaces.length = 0;
  }

  /** Le brouillon devient le corps. */
  private adopt(draft: Machine, instant: boolean) {
    const old = this.rig as Rig | undefined;
    old?.free();
    for (const t of this.trailers) t.rig.free();
    for (const s of this.shapes.values()) if (s instanceof Gang) dispose(s.world);
    for (const { bar } of this.couplings) dispose(bar.group);
    const { root, ...body } = draft;
    Object.assign(this, body);
    this.coming = null;
    this.root.add(...root.children);
    const { plan } = this;
    this.rig.height = old?.height ?? heightAt(this.position.x, this.position.z) + this.rig.ride;
    this.park();
    this.fittings = [];
    this.slung.clear();
    this.grabbers = [];
    this.tinkers = null;
    this.lost.clear();
    this.equip(instant);
    this.lodge();
    this.forged = instant ? FORGE : 0;
    this.landed = 0;
    if (!instant) this.rig.jolt(6 + plan.size * 2);
    this.assemble();
  }

  /** Range les remorques droit derrière. */
  private park() {
    let [x, z, yaw, back] = [this.position.x, this.position.z, this.yaw, this.plan.l / 2];
    for (const t of this.trailers) {
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
      const drop = back + t.plan.drawbar;
      t.axle.set(x - sin * drop, 0, z - cos * drop);
      t.yaw = yaw;
      t.position.set(t.axle.x + sin * t.plan.axle, 0, t.axle.z + cos * t.plan.axle);
      [x, z, back] = [t.position.x, t.position.z, t.plan.l / 2];
      t.rig.height = heightAt(x, z) + t.rig.ride;
    }
  }

  /** Relève le relief de la caisse et des remorques, là où les pièces iront se souder. */
  private *survey() {
    const { base, u, w, h, l, specs, mount, gait, lift = 0, stock = this.plan, gap = 0 } = this.plan;
    // Au-dessus des hanches, la cuisse et son vérin de levée balaient tout le flanc : une pièce s'y ferait faucher à chaque pas.
    const knees = gait ? Math.min(gait.hip[1] + (gait.segment / 13) * 7, h * 0.28) : 0;
    const over = (list: Plan['specs'], ride: number) => Math.max(...list.map((s) => (s.kind === 'track' ? s.height : s.radius * 2)), 0) - ride + 0.2 * u;
    const keep = [{ x: 0, z: l * 0.02, r: 0.45 * u }, ...[...this.shapes.values()].flatMap((s) => s.keep)];
    // La trémie d'origine reste sur le toit, même quand la bouche a changé de place.
    if (stock.intake.mode === 'top') keep.push({ x: stock.intake.at[0], z: stock.intake.at[2] + (Math.sign(stock.intake.at[2] - this.rig.split) * gap) / 2, r: stock.intake.w * 0.46 });
    if (base === 'pattes') for (const s of [-1, 1]) keep.push({ x: s * w * 0.4, z: l * 0.3, r: 0.4 * u });
    // Chaque tôle est relevée là où elle est au repos, avec le nom de ce qui la porte.
    const stamp = (skin: Skin, rig: Rig, o: THREE.Object3D, loose = false) => skin.stamp(o, chain(o, rig.cab), loose ? LOOSE : rig.rack.of(o));
    const { shapes, rig: main } = this;
    const relief = function* (rig: Rig, dims: { w: number; h: number; l: number }, limits: ConstructorParameters<typeof Skin>[2]) {
      const skin = new Skin(0.15 * u, Math.max(dims.w, dims.h, dims.l) * 0.8 + 4 * u, limits);
      for (const { object } of rig.hull.pieces) yield stamp(skin, rig, object);
      for (const { object } of rig.hull.spinners) stamp(skin, rig, object, true);
      rig.hull.group.updateMatrixWorld(true);
      rig.hull.group.traverse((o) => o instanceof Linkage && stamp(skin, rig, o, true));
      if (rig === main) for (const s of shapes.values()) {
        for (const o of s.relief) yield stamp(skin, rig, o);
        for (const o of s.loose ?? []) stamp(skin, rig, o, true);
      }
      return { skin, rig, area: dims.w * dims.l + (dims.w + dims.l) * dims.h };
    };
    this.prow = null;
    if (this.shapes.has('foreuse')) {
      // Devant, le cône prend toute la place : ce qui va à l'avant se soude dessous, sur le châssis.
      this.prow = new Skin(0.15 * u, Math.max(w, h, l) * 0.8 + 4 * u, { low: 0, bow: -h * 0.5, keep: [] });
      for (const { object } of this.rig.hull.pieces) yield stamp(this.prow, this.rig, object);
    }
    this.skins = [
      yield* relief(this.rig, this.plan, { low: lift ? -h * 0.4 : this.shapes.has('geantes') ? -h * 0.05 : gait ? knees : Math.min(h * 0.4, over(specs, mount.ride)), bow: base === 'chenilles' ? h * 0.14 : -h * 0.2, keep, tail: this.trailers.length ? -l / 2 : undefined }),
    ];
    for (const [i, t] of this.trailers.entries()) this.skins.push(yield* relief(t.rig, t.plan, { low: Math.min(t.plan.h * 0.4, over(t.plan.specs, t.plan.mount.ride)), bow: -t.plan.h * 0.2, keep: [], nose: t.plan.l / 2, tail: i < this.trailers.length - 1 ? -t.plan.l / 2 : undefined }));
  }

  /** Les pièces ne se soudent ni dans le débattement des roues, ni dans la course de l'échelle et du crible. */
  private fence() {
    if (!this.plan.lift) this.sifter.sweep((o) => {
      this.skins[0].skin.sweep(o);
      dispose(o);
    });
    for (const { skin, rig } of this.skins) {
      if (!(rig.drive instanceof Rolling) || rig.level) continue;
      for (const f of rig.drive.frames) skin.sweep(f);
      for (const { x, z, radius, width } of rig.drive.units) for (const jump of [0, 0.3]) {
        const wheel = build(99, (b) => b.cyl(radius, radius, width, IRON, [0, 0, 0], 'x', 18));
        wheel.position.set(x, radius * (1 + jump) - rig.ride, z);
        skin.sweep(wheel);
        dispose(wheel);
      }
    }
  }

  /** Rattache le train à la caisse là où elle se resserre, et chaque remorque à la voiture de devant. */
  private *brace() {
    const { rig, plan: { u, h, l, mount, lift = 0 } } = this;
    const cars = [{ rig, h, l, ride: mount.ride - lift }, ...this.trailers.map((t) => ({ rig: t.rig, h: t.plan.h, l: t.plan.l, ride: t.plan.mount.ride }))];
    this.couplings = this.trailers.map((t, i) => {
      const bar = new Coupling(u);
      this.root.add(bar.group);
      return { bar, at: new THREE.Vector3(0, t.plan.mount.ride - t.plan.h * 0.42 - cars[i].ride, -cars[i].l / 2) };
    });
    for (const [i, car] of cars.entries()) {
      // Sur des ciseaux, le train tient à son propre châssis.
      if (!i && lift) continue;
      yield* consoles([...(car.rig.drive.anchors ?? [])], this.skins[i].skin, car.rig.rack, !!car.rig.hull.halves, u);
    }
  }

  /** Où la voiture de devant tient le timon de cette remorque, dans le monde. */
  private grip(i: number) {
    const lead = i ? this.trailers[i - 1].rig : this.rig;
    const top = i || !this.plan.lift ? lead.cab : lead.body;
    return lead.rack.at(!i && lead.hull.halves ? 2 : 0).carry(this.couplings[i].at, this.ends[0]).applyMatrix4(top.matrixWorld);
  }

  /** Retend les barres d'attelage, une fois toutes les voitures posées. */
  private couple() {
    this.couplings.forEach(({ bar }, i) => {
      const lead = i ? this.trailers[i - 1].rig : this.rig;
      const { rig } = this.trailers[i];
      const top = i || !this.plan.lift ? lead.cab : lead.body;
      bar.hold(this.grip(i), top.quaternion, rig.body.quaternion);
    });
  }

  /** Plante les mâts et les tours sur ce qui les porte vraiment. */
  private plant() {
    const { rig, plan: { u } } = this;
    const { skin } = this.skins[0];
    this.holds = [...this.shapes.values()].flatMap((s) => (s.stands ?? []).map((stand) => {
      const owner = skin.near('top', stand.foot.x, stand.foot.z, 2 * u)?.owner ?? 0;
      const mount = rig.rack.at(owner);
      const tilts = mount.part === rig.hull.lid;
      // Quand la mâchoire s'ouvre, le mât se couche moins qu'elle : rien ne se soude dans sa course.
      if (tilts) for (const [dz, r] of [[-1.1, 0.95], [1.1, 1.15]]) skin.reserve(stand.foot.x, stand.foot.z + dz * u, r * u);
      // Les haubans prennent dans la vraie tôle du même morceau, pas là où le pont devrait être.
      for (const { to } of stand.stays) {
        const real = skin.near('top', to.x, to.z, 3 * u, owner);
        if (real) to.set(...real.at);
      }
      return new Foothold(stand, mount, rig.cab, u, tilts);
    }));
    const nest = [...this.shapes.values()].find((s) => s.nest)?.nest;
    this.nest = nest ? nest.clone().applyMatrix4(chain(this.holds[0].stand.object, rig.cab).invert()) : null;
  }

  /** Quelqu'un d'autre peut poser la pièce : vrai s'il la prend. Il finit par `settled`. */
  sling: (piece: Weld, hold: THREE.Object3D, relief: Skin | null) => boolean = () => false;
  private slung = new Set<Weld>();
  /** La grue l'a lâchée : elle est à sa place, et elle s'éveille. */
  settled(piece: Weld) {
    if (!this.slung.delete(piece)) return;
    piece.group.position.set(0, 0, 0);
    piece.group.rotation.set(0, 0, 0);
    piece.group.scale.setScalar(1);
    piece.age = DROP;
  }
  /** Toujours soudée ici ? Une pièce peut être arrachée, ou le corps changer, pendant qu'elle pend. */
  wears(piece: Weld) {
    return this.fittings.includes(piece);
  }

  /** La pièce montée pour voir, là où elle irait pour de vrai. Rien ne change sur la machine. */
  audition(id: PieceId) {
    return this.busy ? null : this.place(id, this.evolution.size, true);
  }

  /** Trouve sa place à une pièce, et la fabrique ; `hold` est ce qui la portera. */
  private place(id: PieceId, born: number, trial: boolean): { fitting: Weld; hold: THREE.Object3D; relief: Skin | null } | null {
    const { base } = this.evolution;
    const { u } = this.plan;
    const host: Host = { base, team: this.team, seed: this.luck, u, born: UNITS[born - 1] };
    const { zone } = PIECES[id];
    if (zone === 'drum') return { fitting: weldDrum(id, host, { r: this.sifter.radius, u, ...this.sifter.room }), hold: this.sifter.axle, relief: null };
    // La caisse ou la remorque la moins chargée, sauf pour ce qui doit être tout devant.
    // Derrière, c'est toujours la dernière voiture : entre deux, ça frotterait.
    const order = zone === 'front' ? this.skins.slice(0, 1) : zone === 'back' ? this.skins.slice(-1) : [...this.skins].sort((a, b) => a.skin.crowd / a.area - b.skin.crowd / b.area);
    // D'abord loin de tout ce qui bouge, sur n'importe quelle voiture ; faute de place, tant pis.
    for (const wary of [true, false]) for (const { skin, rig } of order) {
      const relief = zone === 'front' && this.prow ? this.prow : skin;
      relief.wary = wary;
      const fitting = weld(id, host, trial ? relief.copy() : relief);
      // Elle suit la tôle sur laquelle elle est soudée, quoi que fasse le reste de la caisse.
      if (fitting) return { fitting, hold: rig.rack.at(fitting.owner).group, relief };
    }
    return null;
  }

  /** Soude une pièce qui manque, s'il y en a. Elle cherche sa place toute seule, au besoin sur les autres. */
  private fit(instant: boolean) {
    for (const [id, born] of this.evolution.pieces) {
      if (this.fittings.some((f) => f.id === id) || this.lost.has(id)) continue;
      const found = this.place(id, born, false);
      if (!found) {
        this.lost.add(id);
        continue;
      }
      const { fitting, hold, relief } = found;
      hold.add(fitting.group);
      fitting.age = instant ? DROP : 0;
      this.fittings.push(fitting);
      // Une grue s'en charge peut-être ; sinon elle tombe du ciel.
      if (!instant && this.forged >= FORGE && this.sling(fitting, hold, relief)) this.slung.add(fitting);
      return true;
    }
    return false;
  }

  /** Le siège reste au-dessus des pièces : il monte quand elles s'entassent. */
  private lodge() {
    if (this.perched === this.fittings.length) return;
    this.perched = this.fittings.length;
    this.crew.shuffle();
    this.shape<Sails>('voiles')?.trim(this.skins[0].skin);
    this.fittings.forEach(heed);
    this.enthrone();
    for (const g of this.grabbers) g.heed(this.around(g));
  }

  private enthrone() {
    if (this.nest) {
      this.perch.settle(0, 0, 0, 0.3 * this.plan.u);
      return this.sit();
    }
    const spot = this.skins[0].skin.perch(this.plan.w, this.plan.l, this.grabbers.map((g) => g.foot), 3.4 * this.plan.u);
    if (!spot) return;
    const [x, y, z] = spot.foot;
    // Entre deux roues géantes, il faut voir par-dessus.
    const { stock, mount } = this.plan;
    const over = this.shapes.has('geantes') ? giantRadius(stock!) * 1.8 - mount.ride : -Infinity;
    // Le siège ne bascule jamais : il suit seulement ce qui le porte.
    const { u } = this.plan;
    this.bearer = spot.owner;
    this.foot = y;
    this.floor = Math.max(y, spot.high, over) + 0.5 * this.plan.u;
    const feet = [0.5, 2.6, 4.7].flatMap((a) => this.skins[0].skin.near('top', x + Math.sin(a) * 0.75 * u, z + Math.cos(a) * 0.75 * u, 0.7 * u, spot.owner) ?? []);
    this.perch.settle(x, y, z, this.floor, feet.map((f) => f.at));
    this.seat.set(x, y + this.perch.knee, z);
    this.sit();
  }

  /** Le siège suit la tôle sous son pied, ou le mât qui le porte ; il ne penche jamais. */
  private sit() {
    if (this.nest) {
      this.perch.group.position.copy(this.nest).applyMatrix4(this.holds[0].stand.object.matrix).y += 0.3 * this.plan.u;
      return;
    }
    const mount = this.rig.rack.at(this.bearer);
    this.perch.ride(mount.carry(this.seat, this.p), this.foot, this.floor, mount.turned(this.q));
  }

  /** Tout ce qu'un bras peut heurter et qui n'est pas dans le relief de la caisse. */
  private around(arm: Grabber): Post[] {
    const { plan: { specs, legs, gait, mount, h, l, u, size }, sifter, trailers } = this;
    const ground = -mount.ride;
    const posts: Post[] = [];
    for (const s of specs) {
      const [hz, top] = s.kind === 'track' ? [s.length / 2, s.height] : [s.radius, s.radius * 2.2];
      posts.push({ x: s.x, z: s.z, hx: s.width * 0.55, hz: hz * 1.04, top: ground + top });
    }
    // La cuisse, de la hanche au genou ; et le pied, plus large mais tout en bas.
    if (gait) for (const { side, z, spread = gait.spread } of legs) {
      const { hip, segment } = gait;
      const knee = Math.min(hip[1] + segment * 0.54, h * 0.28) + 0.3 * u;
      posts.push({ x: side * (hip[0] + spread + 0.2 * segment) * 0.5, z, hx: (spread + 0.2 * segment - hip[0]) * 0.5, hz: 0.2 * segment, top: knee });
      posts.push({ x: side * spread, z, hx: 0.34 * segment, hz: 0.32 * segment, top: ground + 0.35 * segment });
    }
    posts.push({ x: 0, z: sifter.ahead, hx: sifter.width * 0.5 + 0.3 * u, hz: sifter.radius * 1.3, top: ground + sifter.radius * 2.4 });
    let back = -l / 2;
    for (const { plan: t } of trailers) {
      const mid = back - t.drawbar + t.axle;
      posts.push({ x: 0, z: mid, hx: t.w * 0.75, hz: t.l * 0.55, top: ground + t.mount.ride + t.h * 0.8 });
      back = mid - t.l / 2;
    }
    // Le siège et son tireur, tout en haut de leur mât.
    if (this.perched >= 0) {
      const { x, y, z } = this.perch.group.position;
      // Son canon tourne tout autour de lui.
      posts.push({ x, z, hx: 1.5 * u, hz: 1.5 * u, top: y + (size > 1 ? 2.1 : 1.9) * u });
    }
    for (const g of this.grabbers) if (g !== arm) posts.push({ x: g.foot.x, z: g.foot.z, hx: 0.7 * u, hz: 0.7 * u, top: g.reach.y + 0.3 * u });
    return posts;
  }

  /** Met à jour le tambour et les grappins ; les pièces, elles, tombent une par une. */
  equip(instant = false) {
    const { base, stats } = this.evolution;
    const { u } = this.plan;
    this.sifter.extra = stats.wide;
    while (instant && this.fit(true));
    this.pack.muster(stats.pups, stats.scouts, this.lead);
    if (this.grabbers.length !== stats.meals) {
      for (const g of this.grabbers) dispose(g.group);
      const { skin } = this.skins[0];
      this.grabbers = createGrabbers(base, this.plan, stats.meals, (x, z) => skin.near('top', x, z, this.plan.l * 0.5, -1, true) ?? { at: [x, this.plan.h / 2, z], owner: 0 }, skin);
      for (const g of this.grabbers) {
        const mount = this.rig.rack.at(g.owner);
        mount.group.add(g.group);
        skin.reserve(g.foot.x, g.foot.z, 0.7 * u);
        // On lui montre sa prise dans le repère de la caisse ; il la veut dans celui de la tôle qui le porte.
        const reach = g.update.bind(g);
        const [pin, plumb, turned] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
        g.update = (dt, task, up, time) => reach(dt, task && (mount.group === this.body ? task : { ...task, pin: mount.group.worldToLocal(this.body.localToWorld(pin.copy(task.pin))) }), mount.group === this.body ? up : plumb.copy(up).transformDirection(this.body.matrixWorld).applyQuaternion(mount.group.getWorldQuaternion(turned).invert()), time);
        g.heed(this.around(g));
      }
      // Le siège s'écarte des nouveaux bras.
      if (this.perched >= 0) {
        this.perched = -1;
        this.lodge();
      }
    }
  }

  /** Un choc qui pousse dans cette direction du monde : la caisse bascule et revient. */
  rock(x: number, z: number, force: number) {
    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    this.rig.rock((x * sin + z * cos) * force, (x * cos - z * sin) * force);
    this.crew?.shock(x * cos - z * sin, x * sin + z * cos, force);
  }

  /** Un choc vertical sur toute la caisse. */
  jolt(speed: number) {
    this.rig.jolt(speed);
  }

  private get lead(): Lead {
    const { position, yaw, speed, sifter, longest, obstacles } = this;
    const { u, handling } = this.plan;
    return { position, yaw, speed, width: sifter.width * (this.wagons.length ? 3 : 1), half: Math.max(this.plan.l, longest * 0.6) / 2, u, girth: handling.girth, obstacles };
  }

  /** Bout du canon d'une tourelle, dans le monde. */
  muzzle(shot: number, out: THREE.Vector3) {
    // Le canon de siège a son propre rythme : combat/guns.ts s'en charge.
    const guns = this.fittings.flatMap((f) => (f.id === 'canon' ? [] : f.guns));
    const gun = guns[shot % guns.length];
    return gun ? gun.localToWorld(out.set(0, 3, 6)) : null;
  }

  /** Une pièce arrachée quitte la machine ; le reste du corps ne bouge pas. */
  unfit(id: PieceId) {
    const i = this.fittings.findIndex((f) => f.id === id);
    if (i >= 0) dispose(this.fittings.splice(i, 1)[0].group);
    this.lost.delete(id);
    this.equip();
  }

  /** Relief de la caisse au repos, pour savoir où un coup la touche vraiment. */
  get relief() {
    return this.skins[0]?.skin ?? null;
  }

  /** Le même, pour la remorque `i`. */
  cartRelief(i: number) {
    return this.skins[i + 1]?.skin ?? null;
  }
  /** Montre ses blessures dans son allure, de 0 à 1. */
  limpBy(ache: number, side: number) {
    this.rig.ache = ache;
    this.rig.lame = side;
  }

  /** Les remorques, telles qu'elles roulent. */
  get carts(): readonly { plan: TrailerPlan; body: THREE.Object3D; position: THREE.Vector3 }[] {
    return this.trailers;
  }

  fitted(id: PieceId) {
    return this.fittings.find((f) => f.id === id);
  }

  update(dt: number, grinding: boolean) {
    this.time += dt;
    const { stats } = this.evolution;
    // En l'air et sous le sable, le moteur d'appoint ne pousse sur rien.
    const wants = this.wish.sprint && stats.sprint > 0 && Math.abs(this.speed) > 1 && !this.buried && !this.air;
    // Une fois à bout de souffle, il faut en reprendre un peu.
    if (!this.puppet) this.sprinting = wants && this.breath > Math.max(this.flight.leap.reserve, this.sprinting ? 0 : 0.25);
    this.breath = THREE.MathUtils.clamp(this.breath + (this.sprinting ? -dt / stats.sprint : this.air || this.crouch ? 0 : dt / 4), 0, 1);
    const { handling } = this.plan;
    // En l'air ou sous le sable, certaines ruines ne gênent plus.
    const around = this.obstacles;
    if (!this.puppet) this.boiler.update(dt, this);
    const { berth } = this;
    if (berth) {
      this.position.set(berth.x, 0, berth.z);
      this.yaw = berth.yaw;
      this.speed = berth.speed;
      this.turn = this.air = this.crouch = 0;
      this.sprinting = this.buried = false;
    } else if (this.puppet) mimic(this, this.puppet, dt);
    else this.obstacles = this.flight.update(dt, this);
    if (!this.puppet && !berth) this.steer(dt, {
      ...handling,
      speed: this.pace * (1 - [0.55, 0.42, 0.3][this.plan.size - 1] * this.drag * (1 - stats.grip)),
      acceleration: handling.acceleration * stats.agility * (this.sprinting ? 2.4 : 1) * this.flight.grip,
      turn: handling.turn * stats.agility,
      pivot: Math.min(1, handling.pivot * stats.agility),
    });
    this.obstacles = around;
    this.bite += ((grinding ? 1 : 0) - this.bite) * Math.min(1, dt * 9);
    const { rise } = this.rig;
    rise.y = rise.z = rise.pitch = rise.roll = 0;
    this.gnawing = grinding;
    for (const s of this.shapes.values()) if (!(s instanceof Gang)) s.update(dt, this, rise);
    this.shape<Scissors>('ciseaux')?.stand(rise);
    // Les moitiés s'écartent, puis les mâts et les haubans suivent.
    this.rig.part(this.stretch);
    for (const f of this.holds) f.follow();
    for (const s of this.shapes.values()) s.tie?.(dt, this);
    if (this.shapes.size) this.sit();
    this.rig.slump = this.slump;
    this.rig.settle(dt, this, this.bite + (this.sprinting ? 0.6 : 0), this.time);
    const under = this.plan.lift ? this.rig.body : this.body;
    let filtering = under;
    if (this.air) {
      // Le filtre croit rouler au sol : en l'air ou dessous, il reste à sa place devant la caisse.
      filtering = this.ghost;
      this.ghost.position.copy(under.position).setY(under.position.y - this.air);
      if (this.air > 0 && this.shapes.has('ciseaux')) {
        // En vol, il pend au bout de ses bras au lieu de suivre les dunes d'en bas.
        const { contact } = this.sifter;
        const level = heightAt(contact.x, contact.z) + this.plan.mount.ride - (this.plan.lift ?? 0) + 0.25 * this.plan.u;
        this.ghost.position.y += (level - this.ghost.position.y) * Math.min(1, this.air / (2 * this.plan.u));
      }
      this.ghost.quaternion.copy(under.quaternion);
      this.ghost.updateMatrixWorld();
    }
    this.sifter.slide = this.plan.lift ? 0 : this.stretch;
    // Les mâchoires passent au-dessus du tambour : il n'a plus à s'écarter.
    const cutting = !this.busy && !this.air && this.speed > 0;
    this.sifter.update(dt, filtering, this.position, this.yaw, cutting ? this.speed : 0, this.gaping && !this.shapes.has('machoires'), this.time, cutting ? this.bounty : 0);
    for (const s of this.shapes.values()) if (s instanceof Gang) s.update(dt, this);
    this.tow(dt);

    if (this.forged < FORGE) {
      this.forged += dt;
      this.assemble();
    }
    // Après une croissance, tout ce qu'on possédait retombe en cascade sur le nouveau corps.
    if (this.forged >= FORGE && (this.sinceWeld += dt) > 0.13) {
      this.sinceWeld = 0;
      if (!this.fit(false)) this.lodge();
    }
    const pace = Math.min(1.6, Math.abs(this.speed) / handling.speed);
    const spin = (hull: Hull) => {
      for (const s of hull.spinners) s.object.rotation[s.axis] += (s.idle * (0.4 + pace) + s.busy * this.bite) * dt;
    };
    spin(this.rig.hull);
    for (const t of this.trailers) spin(t.rig.hull);
    this.animate(dt, pace, grinding);
    this.crew.update(dt, this.time);
    this.pack.update(dt, this.time, this.lead, this.seek, this.gale);
    if (this.fitted('rafistoleurs')) {
      if (!this.tinkers) {
        this.tinkers = new Tinkers(this.crew.footing, 0.62 * this.plan.u ** 0.8, (x, y, z, r) => this.crew.meets(x, y, z, r));
        this.crew.home.home.add(this.tinkers.group);
      }
      this.tinkers.update(dt, grinding, (p) => this.onSpark(this.tinkers!.group.localToWorld(p), false));
    }
  }

  /** Chaque remorque suit son attelage, sans jamais se plier en deux. */
  private tow(dt: number) {
    let leader: Motion = this;
    // La croupe recule quand le soufflet s'ouvre : l'attelage avec elle.
    let back = this.plan.l / 2 + this.stretch;
    for (const [i, t] of this.trailers.entries()) {
      const ahead = i ? this.trailers[i - 1].rig : this.rig;
      // Vu de dessus, une voiture qui penche est plus courte : sans ça, l'attelage s'écarterait dans les pentes.
      const [near, far] = [ahead.pitch, t.rig.pitch];
      back = back * Math.cos(near) - this.couplings[i].at.y * Math.sin(near);
      const low = t.plan.h * 0.42;
      const drawbar = t.plan.drawbar * Math.cos(far) - low * Math.sin(far);
      const axle = t.plan.axle * Math.cos(far);
      const hitch = this.p.set(leader.position.x - Math.sin(leader.yaw) * back, 0, leader.position.z - Math.cos(leader.yaw) * back);
      const off = Math.atan2(hitch.x - t.axle.x, hitch.z - t.axle.z) - leader.yaw;
      // Le coin de la première remorque ne mord pas dans les roues arrière du tracteur ; entre deux remorques, rien ne dépasse.
      const most = leader === this ? Math.min(0.95, Math.atan2(t.plan.drawbar - t.plan.axle - t.plan.l / 2, t.plan.w / 2)) : 0.95;
      // En marche arrière, une remorque qu'on pousse part en travers : le conducteur la garde dans l'axe.
      const straighten = Math.exp((Math.min(0, leader.speed) * dt * 2.5) / drawbar);
      const bend = THREE.MathUtils.clamp(Math.atan2(Math.sin(off), Math.cos(off)) * straighten, -most, most);
      const yaw = leader.yaw + bend;
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
      const [x, z] = [hitch.x - sin * drawbar, hitch.z - cos * drawbar];
      if (dt > 0) {
        t.speed = ((x - t.axle.x) * sin + (z - t.axle.z) * cos) / dt;
        const spun = yaw - t.yaw;
        t.turn = Math.atan2(Math.sin(spun), Math.cos(spun)) / dt;
      }
      t.axle.set(x, 0, z);
      t.yaw = yaw;
      t.position.set(x + sin * axle, 0, z + cos * axle);
      const lead = ahead.height - ahead.ride + (leader.air ?? 0);
      const own = t.rig.height - t.rig.ride;
      if (this.air < 0 || (t.air ?? 0) < 0) {
        // Il s'enterre avec la machine, avec un temps de retard.
        t.air = THREE.MathUtils.lerp(t.air ?? 0, this.air, Math.min(1, dt * 7));
        if (Math.abs(t.air) < 0.02) t.air = 0;
        t.hop = 0;
      } else if ((leader.air ?? 0) > 0 || t.air) {
        // Le timon l'arrache du sol quand il est assez raide ; après, il retombe tout seul.
        const slack = (t.plan.drawbar - t.plan.axle) * 0.5;
        const before = own + (t.air ?? 0);
        t.hop -= 34 * dt;
        // Quand la machine crève le sable devant elle, elle est tirée vite, mais jamais d'un seul coup.
        const level = Math.min(THREE.MathUtils.clamp(before + t.hop * dt, lead - slack, Math.max(own, lead + slack)), Math.max(own, before + 45 * dt));
        t.hop = dt > 0 ? THREE.MathUtils.clamp((level - before) / dt, -45, 45) : t.hop;
        t.air = Math.max(0, level - own);
        if (!t.air) t.hop = 0;
        t.tilt = -Math.atan2(lead - own - t.air, t.plan.drawbar - t.plan.axle);
      }
      t.hook = t.air || leader.air ? undefined : { level: this.grip(i).y, y: -low, z: t.plan.drawbar - t.plan.axle };
      t.rig.settle(dt, t, this.bite * 0.5, this.time + back);
      leader = t;
      back = t.plan.l / 2;
    }
    this.couple();
  }

  /** Les morceaux du nouveau corps arrivent un par un et claquent en place. */
  private assemble() {
    const hulls = [this.rig, ...this.trailers.map((t) => t.rig)];
    const pieces: typeof this.brought = [...hulls.flatMap((r) => r.hull.pieces.map((piece) => ({ ...piece, body: r.cab }))), ...this.brought];
    const gap = (FORGE * 0.62) / pieces.length;
    let done = 0;
    pieces.forEach(({ object, from, body, home }, i) => {
      const t = THREE.MathUtils.clamp((this.forged - i * gap) / (FORGE * 0.34), 0, 1);
      object.visible = t > 0;
      const away = (1 - t) ** 3;
      // Les morceaux des transformations ont leur propre place, et leur propre mouvement.
      if (home) object.position.copy(home).addScaledVector(from, away);
      else {
        object.position.copy(from).multiplyScalar(away);
        object.rotation.set(away * from.z * 0.06, away * 0.5, -away * from.x * 0.08);
      }
      if (t < 1) return;
      done++;
      if (done > this.landed) {
        this.landed = done;
        if (this.forged < FORGE) this.onClang(body.localToWorld(this.p.copy(from).multiplyScalar(0.3)), true);
      }
    });
    // Le train se déplie sous la caisse.
    const grow = this.forged >= FORGE ? 1 : THREE.MathUtils.lerp(0.55, 1, elastic(Math.min(1, this.forged / 0.9)));
    for (const r of hulls) r.drive.group.scale.setScalar(grow);
    const ready = this.forged >= FORGE * 0.72;
    for (const f of this.fittings) f.group.visible = ready;
    for (const g of this.grabbers) g.group.visible = ready;
    this.crew.group.visible = this.crew.works.visible = ready;
    this.sifter.group.visible = ready;
    // En haut d'un mât, le siège attend que le mât soit posé.
    this.perch.group.visible = this.nest ? this.forged >= FORGE * 0.96 : ready;
    for (const r of hulls) for (const s of r.hull.spinners) s.object.visible = ready;
  }

  private animate(dt: number, pace: number, grinding: boolean) {
    // Ce que la route entraîne repart en arrière avec elle.
    const road = Math.sign(this.speed) * pace * 1.6 + 0.1;
    const beat: Beat = { time: this.time, dt, pace, grinding, road, spark: this.onSpark };
    this.fittings.forEach((f, i) => {
      if (f.age < DROP && this.forged >= FORGE && !this.slung.has(f)) {
        const first = f.age === 0;
        f.age += dt;
        const t = Math.min(1, f.age / DROP);
        // Il tombe du ciel, rebondit, et tout le monde le sent.
        const drop = t < 0.55 ? 1 - (t / 0.55) ** 2 : Math.sin(((t - 0.55) / 0.45) * Math.PI) * 0.07;
        f.group.position.y = drop * 9 * this.plan.u;
        if (!first && t >= 0.55 && t - dt / DROP < 0.55) {
          this.rig.jolt(-2.5 * Math.sqrt(this.plan.u));
          this.p.copy(f.spot);
          this.onClang(f.group.localToWorld(this.p), false);
        }
        if (t >= 1) f.group.position.y = 0;
      }
      if (f.age > 0) for (const move of f.moves) move(beat);
      turnTables(f, dt, (k) => Math.sin(this.time * 0.4 + i * 1.9 + k * 2.4), (g, k) => {
        if (!this.quarry) return Math.sin(this.time * 0.5 + i * 1.9 + k * 2.4) * 0.9;
        g.parent!.worldToLocal(this.p.copy(this.quarry));
        return Math.atan2(this.p.x, this.p.z);
      });
      for (const s of f.spinners) if (s.pace === 'reel') s.object.rotation[s.axis] = this.sifter.filter.turned; else s.object.rotation[s.axis] += s.idle * (s.pace === 'boost' ? (this.sprinting ? 7 : 1) : s.pace === 'roll' ? road : 1) * dt;
    });
  }

  /** Points du monde où soufflent les réacteurs, avec leur direction. */
  *flames(id: PieceId): Generator<{ at: THREE.Vector3; way: THREE.Vector3 }> {
    for (const n of this.fitted(id)?.nozzles ?? []) yield { at: n.getWorldPosition(new THREE.Vector3()), way: n.getWorldDirection(new THREE.Vector3()) };
  }

  /** Longueur totale, remorques comprises. */
  get longest() {
    return this.trailers.reduce((s, t) => s + t.plan.l + t.plan.drawbar * 0.4, this.plan.l);
  }

  free() {
    this.drop();
    // Les wagons, le châssis et la caisse sont tous sous la même racine.
    dispose(this.root);
  }
}
