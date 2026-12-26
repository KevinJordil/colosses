import { COLORS, sameBody, type Fighter, type Kit, type Pose, type Seat, type Setup } from '../arena';
import type { Colossus } from '../colossus';
import { BASES } from '../evolution';
import { guard } from '../guard';
import { PIECES } from '../pieces';
import { SHAPES } from '../shapes/kinds';
import type { Part, Stage } from '../stage';
import { PLAY_RADIUS } from '../terrain';
import { Link, type Chair, type Ears, type Legacy, type Opening, type RoomState, type Status, type Ticket, type Why } from './link';
import { GIANT, pack, unpack } from './pose';

/** Positions envoyées par seconde. */
const PACE = 13;
/** Paquets d'évènements par seconde, au plus : un écran à 144 images ne doit pas inonder le serveur. */
const BEAT = 25;
/** Au-delà, un message en retard n'est plus prolongé : mieux vaut un petit saut. */
const STALEST = 0.6;
const SOUL_EVERY = 2;
const WORLD_EVERY = 20;
/** Le sable gratté se dit par paquets : personne ne remarque quelques secondes de retard. */
const SAND_EVERY = 3;
/** Dits par le réseau, chacun chez soi : personne ne doit pouvoir les envoyer. */
const HOMEMADE = ['came', 'gone', 'owner'];

/** Ce que main sait faire et dont le réseau a besoin. */
export interface Game {
  /** Le rival géant qui rôde : l'hôte le conduit. */
  giant: Colossus;
  /** Quitte l'écran de choix et lance cette partie. */
  launch(setup: Setup): void;
  /** Retour à l'écran de choix. */
  home(): void;
  /** Ajoute une machine en pleine partie, ou l'enlève. */
  enlist(seat: Seat): Fighter;
  dismiss(f: Fighter): void;
  /** Ma machine a pu changer de place et de corps d'un coup : la caméra la rejoint. */
  reframe(): void;
}

/** Ce qu'une machine emporte d'un ordinateur à l'autre, en plus de son corps et de sa position. */
interface Soul {
  path: Fighter['evolution']['progressed'];
  more: Record<string, unknown>;
}

/** Relie une partie aux autres joueurs : qui conduit quoi, où sont les machines, et ce qui se dit. */
export class Online implements Part, Ears {
  link: Link | null = null;
  room: RoomState | null = null;
  /** Pour l'écran du salon. */
  changed: () => void = () => {};
  stated: (status: Status, why: Why) => void = () => {};
  private uids = new Map<number, number>();
  private posed = 0;
  private beat = 0;
  private souls = 0;
  private worlds = 0;
  private sand = 0;
  /** Dernier état envoyé de chaque machine : rien de neuf, rien à dire. */
  private told = new Map<number, string>();
  /** On vient de prendre place dans une partie commencée. */
  private landing = false;

  constructor(private stage: Stage, private game: Game) {
    stage.arena.on('sand', (sand) => this.stage.ore.scar(sand));
    // Page rechargée ou fermée : le serveur garde ce qu'on lui dit ici.
    addEventListener('pagehide', () => {
      if (!this.playing) return;
      this.share(true);
      if (this.alone) this.link!.tellWorld();
    });
  }

  get playing() {
    return !!this.stage.arena.wire;
  }
  get hosting() {
    return !!this.room && this.room.host === this.link?.you;
  }
  private get alone() {
    return !this.room?.seats.some((s) => s.id !== this.link?.you && s.on && !s.bot);
  }

  /** L'adresse vient de la page : même domaine, même dossier, chiffrée si la page l'est. */
  static get address() {
    if (import.meta.env.DEV) return `ws://${location.hostname}:${import.meta.env.VITE_PORT ?? 8080}/ws`;
    const url = new URL('ws', location.href.split(/[?#]/)[0]);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return url.href;
  }

  open(me: { name: string; base: string }, code = '', ticket: Ticket | null = null, soft = false) {
    this.link?.end('');
    this.link = new Link(Online.address, this, me, code, ticket?.code === code ? ticket.token : '', soft);
    this.stated('joining', '');
  }

  leave() {
    this.link?.leave();
  }

  // --- Ce que dit le serveur

  onStatus(status: Status, why: Why) {
    if (status === 'over') {
      const was = this.playing;
      this.link = null;
      this.room = null;
      this.unplug();
      if (was) this.game.home();
    }
    this.stated(status, why);
    this.changed();
  }

  /** Seul de nouveau : plus rien ne part, et tout ce qui est ici nous appartient. */
  private unplug() {
    const { arena } = this.stage;
    arena.wire = null;
    arena.host = true;
    this.game.giant.puppet = null;
    document.body.classList.remove('online');
    this.stayAwake(false);
  }

  /** Un verrou tenu dit au navigateur de ne pas geler cette page quand son onglet est caché : les autres comptent sur elle. */
  private stayAwake(on: boolean) {
    if (on && !this.asleep) navigator.locks?.request('colosses', { mode: 'shared' }, () => new Promise<void>((done) => (this.asleep = done))).catch(() => {});
    else if (!on) {
      this.asleep?.();
      this.asleep = null;
    }
  }
  private asleep: (() => void) | null = null;

  private seat({ id, name, base, bot }: Chair, host: number): Seat {
    const { you } = this.link!;
    return { id, name, base: base in BASES ? base : 'chenilles', color: COLORS[id], bot, local: bot ? host === you : id === you };
  }

  onBegin({ seed, host, minutes, level, places, seats, late, taken, world, states = {}, poses }: Opening) {
    const { arena } = this.stage;
    arena.wire = this.link;
    arena.host = host === this.link!.you;
    this.game.giant.puppet = null;
    this.told.clear();
    this.posed = this.beat = this.souls = this.worlds = this.sand = 0;
    this.stayAwake(true);
    this.uids = new Map(seats.map((s) => [s.id, s.uid]));
    document.body.classList.add('online');
    this.game.launch({ seed, me: this.link!.you, minutes, places, seats: seats.map((s) => ({ ...this.seat(s, host), level })), taken: late ? taken : [] });
    this.hostess();
    if (!late) {
      // Les premières images coûtent cher : on se dit prêt une fois qu'elles sont passées, pas avant.
      const { link } = this;
      setTimeout(() => setTimeout(() => link!.arrived(), 30), 100);
      return;
    }
    this.landing = true;
    const known = new Map((poses ? unpack(Uint8Array.from(atob(poses), (c) => c.charCodeAt(0)).buffer)?.crowd : [])?.map((g) => [g.id, g.pose]));
    for (const f of arena.fighters) {
      const { kit, soul = null, down = false } = states[f.id] ?? {};
      if (kit) this.wear(f, kit);
      f.alive = !down;
      const pose = known.get(f.id);
      if (pose) this.settle(f, pose);
      else if (f.local) this.berth(f);
      if (down) f.hull = 0;
      if (f.local && soul) this.revive(f, soul);
    }
    this.load(world);
    this.game.reframe();
    this.link!.arrived();
  }

  /** Pose une machine là où on l'a vue pour la dernière fois. */
  private settle(f: Fighter, pose: Pose) {
    const { machine: m } = f;
    f.follow(pose);
    m.position.set(pose.x, 0, pose.z);
    m.yaw = pose.yaw;
    m.speed = pose.speed;
    if (f.local) this.land(f);
    f.settle();
  }

  /** Il arrive petit au milieu des autres : on lui cherche un coin tranquille, tourné vers le large. */
  private berth(f: Fighter) {
    const { arena, terrain } = this.stage;
    const others = arena.fighters.filter((o) => o !== f).map((o) => o.machine.position);
    let best = -Infinity;
    for (let i = 0; i < 48; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = PLAY_RADIUS * (i < 24 ? 0.3 : 0.48);
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      if (terrain.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 14)) continue;
      const room = Math.min(420, ...others.map((p) => Math.hypot(p.x - x, p.z - z))) - r * 0.1;
      if (room <= best) continue;
      best = room;
      f.machine.position.set(x, 0, z);
      f.machine.yaw = a;
    }
    f.settle();
  }

  onRoom(room: RoomState) {
    this.room = room;
    const { arena } = this.stage;
    if (room.phase === 'lobby') {
      if (this.playing) {
        this.unplug();
        this.game.home();
      }
      return this.changed();
    }
    if (!this.playing) return this.changed();
    const { you } = this.link!;
    arena.host = room.host === you;
    this.hostess();
    for (const f of [...arena.fighters]) if (!room.seats.some((s) => s.id === f.id && s.uid === this.uids.get(f.id))) {
      this.hear('gone', { who: f.id }, f.id);
      this.game.dismiss(f);
    }
    for (const chair of room.seats) {
      const seat = { ...this.seat(chair, room.host), level: room.level };
      const gift: Legacy | undefined = room.gifts[chair.id];
      let f = arena.fighter(chair.id);
      if (!f) {
        f = this.game.enlist(seat);
        this.uids.set(chair.id, chair.uid);
        if (gift?.kit) this.wear(f, gift.kit);
        this.hear('came', { who: f.id }, f.id);
      }
      f.away = !chair.on && !chair.bot;
      const mine = f.local;
      // Ce qu'on simulait déjà, on le connaît mieux que le serveur. Sauf en arrivant : un robot conduisait encore il y a un instant.
      if (gift && (!mine || (this.landing && f === arena.me))) {
        if (gift.kit && JSON.stringify(gift.kit) !== JSON.stringify(f.evolution.kit)) this.wear(f, gift.kit);
        f.alive = !gift.down;
      }
      this.hand(f, seat.local, seat.bot, gift?.soul);
    }
    this.landing = false;
    this.changed();
  }

  /** Une machine change de mains : quelqu'un d'autre la conduit, ou c'est nous. */
  private hand(f: Fighter, local: boolean, bot: boolean, soul?: unknown) {
    const mine = f.local;
    if (mine === local && f.bot === bot) return;
    [f.local, f.bot] = [local, bot];
    if (local) this.land(f);
    else f.machine.puppet = f.pose();
    f.feeding.remote = !local;
    if (local && !mine && soul) this.revive(f, soul);
    this.hear('owner', { who: f.id, local, bot }, f.id);
  }

  /** De retour après une coupure, avant d'entendre ce qu'on a manqué. L'hôte a pu changer : les robots ne sont alors plus à nous. */
  onResume(host: number) {
    const { arena } = this.stage;
    if (!this.playing || host === this.link!.you) return;
    arena.host = false;
    this.hostess();
    for (const f of arena.fighters) if (f.bot && f.local) this.hand(f, false, true);
  }

  /** Le géant obéit à l'hôte, chez l'hôte seulement. */
  private hostess() {
    const { giant } = this.game;
    const { arena } = this.stage;
    if (arena.host && giant.puppet) giant.destination = null;
    if (arena.host) giant.puppet = null;
    else giant.puppet ??= { x: giant.position.x, z: giant.position.z, yaw: giant.yaw, speed: 0, turn: 0 };
  }

  /** Reprend le volant d'une machine que quelqu'un d'autre conduisait. */
  private land({ machine: m }: Fighter) {
    m.puppet = m.destination = m.facing = m.manual = null;
    m.calm();
    m.sprinting = m.buried = m.lifting = m.primed = m.cocked = false;
    m.air = m.crouch = m.sinking = 0;
  }

  onEvents(from: number, list: [string, unknown][]) {
    for (const [type, data] of list) {
      if (HOMEMADE.includes(type)) continue;
      if (type === 'kit' || type === 'reborn' || type === 'down') {
        const about = data as { who: number; kit: Kit };
        const f = this.stage.arena.fighter(about.who);
        about.kit = clean(about.kit, f?.base ?? 'chenilles');
        // Plus aucune position ne viendra : sans ça, sa copie continuerait sur sa lancée.
        const { x, z } = data as { x: number; z: number };
        if (type === 'down' && f?.machine.puppet && Number.isFinite(x + z)) Object.assign(f.machine.puppet, { x, z, speed: 0, turn: 0 });
      }
      this.hear(type, data, from);
    }
  }
  private hear(type: string, data: unknown, from: number) {
    this.stage.arena.hear(type, data, from);
  }

  onPoses(buffer: ArrayBuffer) {
    const seen = unpack(buffer);
    if (!seen || !this.playing) return;
    const { arena } = this.stage;
    // Elle a continué de rouler pendant le trajet du message.
    const late = Math.min(STALEST, Math.max(0, this.link!.now - seen.at));
    for (const { id, pose } of seen.crowd) {
      if (id === GIANT) {
        if (arena.host) continue;
        const { x, z, yaw, speed, turn } = pose;
        this.game.giant.puppet = { x, z, yaw, speed, turn };
        continue;
      }
      const f = arena.fighter(id);
      if (f && !f.local) f.follow(pose, late);
    }
  }

  // --- Ce qu'on dit aux autres

  begin() {}

  update() {
    const { link } = this;
    if (!link || !this.playing) return;
    const t = performance.now() / 1000;
    const due = t - this.posed > 1 / PACE;
    // Une position ne doit pas devancer ce qui l'explique : une renaissance, un choc.
    if (due || t - this.beat > 1 / BEAT) {
      this.beat = t;
      link.flush();
    }
    if (due) {
      this.posed = Math.max(this.posed + 1 / PACE, t - 1 / PACE);
      link.glimpse(this.glimpse());
    }
    if (t - this.souls > SOUL_EVERY) {
      this.souls = t;
      this.share();
    }
    if (t - this.sand > SAND_EVERY) {
      this.sand = t;
      const news = this.stage.ore.news();
      // Pas `tell` : chez moi, c'est déjà gratté.
      if (news) link.send('sand', news);
    }
    // Personne d'autre pour s'en souvenir : on confie le désert au serveur, au cas où la page se recharge.
    if (this.hosting && this.alone && t - this.worlds > WORLD_EVERY) {
      this.worlds = t;
      link.tellWorld();
    }
  }

  /** Une machine détruite n'a plus de place à dire. Trame vide : la page vit encore, et l'hôte reste l'hôte. */
  private glimpse() {
    const { arena } = this.stage;
    const crowd: { id: number; pose: Partial<Pose> }[] = arena.fighters.filter((f) => f.local && f.alive).map((f) => ({ id: f.id, pose: f.pose() }));
    if (arena.host) {
      const { position, yaw, speed, turn } = this.game.giant;
      crowd.push({ id: GIANT, pose: { x: position.x, z: position.z, yaw, speed, turn } });
    }
    return pack(this.link!.now, crowd);
  }

  /** Confie au serveur de quoi reprendre nos machines ailleurs. */
  private share(now = false) {
    const { arena } = this.stage;
    if (now) this.link!.glimpse(this.glimpse());
    for (const f of arena.fighters) {
      if (!f.local) continue;
      const more: Record<string, unknown> = {};
      for (const [name, { fighter }] of arena.memories) if (fighter) more[name] = fighter.save(f);
      const soul = JSON.stringify({ path: f.evolution.progressed, more } satisfies Soul);
      if (this.told.get(f.id) === soul) continue;
      this.told.set(f.id, soul);
      this.link!.say({ k: 'soul', d: { [f.id]: JSON.parse(soul) } });
    }
  }

  private revive(f: Fighter, soul: unknown) {
    const { path, more } = soul as Soul;
    if (path) f.evolution.carryOn(path);
    for (const [name, { fighter }] of this.stage.arena.memories) if (fighter && more && name in more) this.attempt(name, () => fighter.load(f, more[name] as never));
  }

  onWorld() {
    const { arena, ore } = this.stage;
    const more: Record<string, unknown> = {};
    for (const [name, { world }] of arena.memories) if (world) more[name] = world.save();
    return { sand: ore.scars, more };
  }
  private load(data: unknown) {
    if (!data) return;
    const { sand, more } = data as ReturnType<Online['onWorld']>;
    const { arena, ore } = this.stage;
    if (sand) this.attempt('sable', () => ore.scar(sand, true));
    for (const [name, { world }] of arena.memories) if (world && more && name in more) this.attempt(name, () => world.load(more[name] as never));
  }
  private attempt(name: string, what: () => void) {
    guard(`reprise de ${name}`, what);
  }

  /** Change le corps d'une machine d'un coup, sans la reconstruire morceau par morceau. */
  private wear(f: Fighter, kit: Kit) {
    const safe = clean(kit, f.base);
    const same = sameBody(f.evolution.kit, safe);
    const lost = [...f.evolution.pieces.keys()].some((id) => !safe.pieces.some(([k]) => k === id));
    f.evolution.wear(safe);
    if (same && !lost) f.machine.equip(true);
    else f.machine.rebuild(true);
    f.feeding.rebase(f.machine);
    if (f.local) this.stage.changed(f);
  }
}

/** Ne garde que des pièces qui existent : un message tordu ne doit pas casser l'affichage. */
function clean(kit: Partial<Kit> | null, base: Kit['base']): Kit {
  const size = (n: unknown) => (n === 2 || n === 3 ? n : 1);
  const known = <T extends string>(list: unknown, all: Record<T, unknown>) => (Array.isArray(list) ? list : []).filter((e) => Array.isArray(e) && Object.hasOwn(all, e[0])).map((e): [T, 1 | 2 | 3] => [e[0], size(e[1])]);
  return {
    base,
    forms: (Array.isArray(kit?.forms) ? kit.forms : []).filter((f) => f === 'A' || f === 'B').slice(0, 2),
    pieces: known(kit?.pieces, PIECES),
    shapes: known(kit?.shapes, SHAPES),
    trophies: (Array.isArray(kit?.trophies) ? kit.trophies : []).filter((id) => Object.hasOwn(PIECES, id)),
  };
}

declare module '../arena' {
  interface Happenings {
    /** Sable gratté et débris broyés par les machines de celui qui parle. */
    sand: { dug: string; shards: string };
  }
}
