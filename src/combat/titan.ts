import * as THREE from 'three';
import type { Fighter } from '../arena';
import type { SlotId } from '../chassis';
import { PIECES, type PieceId } from '../pieces';
import { PLAY_RADIUS } from '../terrain';
import { hidden } from './body';
import type { Combat } from './combat';
import { TITAN } from './events';

/** Trop près de lui, on finit par l'énerver. */
const CLOSE = 46;
const REACH = 190;
/** Il annonce son coup longtemps à l'avance : on a le temps de bouger. */
const WARN = 1.9;
const PATROL = [[390, 607], [693, 101], [310, -238], [-60, -330], [-230, 40], [-693, 60], [-159, 556]].map(([x, z]) => new THREE.Vector3(x, 0, z));
const START = { x: -85, z: 325, yaw: 2.2 };

/** Le titan qui rôde. L'hôte le fait vivre ; les autres suivent. Il ne cherche personne, mais il se venge. */
export class Titan {
  /** Colère envers chacun. À 1, il tire. */
  readonly anger = new Map<number, number>();
  /** Sur qui il pointe. */
  prey: Fighter | null = null;
  private leg = 0;
  private reload = 0;
  private news = 0;
  private side = 0;
  private aim = new THREE.Vector3();
  private p = new THREE.Vector3();
  private warned = false;
  /** Secondes avant que ses canons se rangent. */
  private pointed = 0;

  constructor(private combat: Combat) {
    const { arena } = combat.stage;
    arena.on('titan', ({ panic }) => {
      if (arena.host) return;
      combat.bench.titan.panic = panic;
    });
    arena.on('prick', ({ by, piece, worn }) => {
      const { prizes } = combat.bench.prizes;
      const prize = prizes.find((p) => p.id === piece);
      if (prize) prize.worn = Math.min(1, prize.worn + worn);
      this.provoke(by, 0.05 + worn);
    });
    arena.on('lurch', ({ by, side, torn, x, z }) => {
      const { titan } = combat.bench;
      titan.lurch(side);
      if (torn) {
        titan.panic = 20;
        this.provoke(by, 0.5);
      }
      if (arena.host) titan.destination = new THREE.Vector3(x, 0, z).clampLength(0, PLAY_RADIUS * 0.8);
    });
    // Une seule personne garde chaque pièce : celle que l'arène désigne.
    arena.on('taken', ({ key, who }) => {
      const [kind, i] = key.split(':');
      if (kind !== 'giant') return;
      const cargo = combat.bench.prizes;
      const prize = cargo.prizes.find((p) => p.id === cargo.all[Number(i)]);
      if (!prize) return;
      const thief = arena.fighter(who);
      if (thief) combat.cables.send(cargo.release(prize), thief);
    });
    arena.on('shell', ({ by, to, warn, flight }) => {
      if (by !== TITAN) return;
      this.aim.set(to[0], 0, to[1]);
      this.pointed = warn + flight + 1;
      const me = arena.me.machine.position;
      if (Math.hypot(me.x - to[0], me.z - to[1]) < 26) this.scold();
    });
  }

  begin() {
    const { titan } = this.combat.bench;
    this.anger.clear();
    this.prey = null;
    this.reload = 3;
    this.leg = 0;
    this.warned = false;
    this.pointed = 0;
    titan.puppet = null;
    titan.panic = 0;
    titan.speed = titan.turn = 0;
    titan.position.set(START.x, 0, START.z);
    titan.yaw = START.yaw;
    titan.destination = null;
    titan.mounts.quarry = null;
  }

  private scold() {
    if (this.warned) return;
    this.warned = true;
    this.combat.stage.hud.note('Le Titan te vise. Sors du cercle rouge !', 4, '#ff6a4a');
  }

  /** Quelqu'un vient de l'agacer. */
  provoke(by: number, much: number) {
    this.anger.set(by, Math.min(2, (this.anger.get(by) ?? 0) + much));
  }

  /** La clé de sa pièce, pour la réclamer. */
  key(piece: PieceId) {
    return `giant:${this.combat.bench.prizes.all.indexOf(piece)}`;
  }

  /** Une balle qui touche une de ses pièces : elle prend du jeu. */
  prick(by: number, piece: PieceId, share = 1) {
    const worn = { commun: 0.06, rare: 0.045, epique: 0.035, legendaire: 0.025 }[PIECES[piece].rarity] * share;
    this.combat.stage.arena.tell('prick', { by, piece, worn });
  }

  /** Il se jette de côté, ou détale après un vol. */
  bolt(by: Fighter, side: number, torn: boolean) {
    const { position } = this.combat.bench.titan;
    const from = by.machine.position;
    const a = Math.atan2(position.x - from.x, position.z - from.z) + (torn ? 0 : side * 1.1);
    const far = torn ? 170 : 90;
    this.combat.stage.arena.tell('lurch', { by: by.id, side: torn ? side * 1.4 : side, torn, x: position.x + Math.sin(a) * far, z: position.z + Math.cos(a) * far });
  }

  update(dt: number) {
    const { stage, bench } = this.combat;
    const { arena } = stage;
    const { titan } = bench;
    const { mounts } = titan;
    this.pointed -= dt;
    mounts.quarry = this.pointed > 0 ? this.aim : null;
    if (!arena.host) return;
    titan.puppet = null;
    if (!titan.destination) titan.destination = PATROL[this.leg++ % PATROL.length].clone();
    this.brood(dt);
    if ((this.news -= dt) < 0) {
      this.news = 0.25;
      if (arena.wire) arena.tell('titan', { panic: titan.panic });
    }
  }

  /** Il s'énerve contre qui l'attaque ou lui colle aux pattes, puis tire, lentement. */
  private brood(dt: number) {
    const { stage, bench, cables } = this.combat;
    const { titan } = bench;
    let most = 1;
    this.prey = null;
    for (const f of stage.arena.fighters) {
      let anger = this.anger.get(f.id) ?? 0;
      const d = Math.hypot(f.machine.position.x - titan.position.x, f.machine.position.z - titan.position.z);
      const cable = cables.live.get(f.id);
      if (!this.combat.open(f) || hidden(f) || d > REACH) anger -= dt * 0.35;
      else if (cable?.who === TITAN && cable.phase === 'hooked') anger += dt * 0.35;
      else if (d < CLOSE + f.machine.plan.handling.girth) anger += dt * 0.16;
      else anger -= dt * 0.07;
      this.anger.set(f.id, THREE.MathUtils.clamp(anger, 0, 2));
      if (anger <= most || !this.combat.open(f) || hidden(f) || d > REACH) continue;
      most = anger;
      this.prey = f;
    }
    if ((this.reload -= dt) > 0 || !this.prey) return;
    // Moins il lui reste de pièces, plus il est nerveux.
    this.reload = 8.5 - 0.5 * bench.prizes.scars.length;
    const { machine } = this.prey;
    const slot: SlotId = this.side++ % 2 ? 'gauche' : 'droite';
    const from = titan.mounts.muzzle('gauche', this.p) ?? this.p.copy(titan.body.position);
    if (slot === 'droite') titan.mounts.muzzle('droite', from);
    const flight = 0.9 + from.distanceTo(machine.position) / 70;
    const lead = Math.min(2.2, WARN + flight) * 0.7;
    const [x, z] = [machine.position.x + Math.sin(machine.yaw) * machine.speed * lead, machine.position.z + Math.cos(machine.yaw) * machine.speed * lead];
    stage.arena.tell('shell', { by: TITAN, from: [from.x, from.y, from.z], to: [x, z], warn: WARN, flight, radius: 8.5, amount: 17 });
  }
}
