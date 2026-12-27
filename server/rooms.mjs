// Les salons. Le serveur ne simule rien : il fait passer les messages dans l'ordre, tranche qui a pris quoi,
// et garde de quoi remettre en jeu quelqu'un qui arrive ou qui revient.
import { randomBytes, randomInt } from 'node:crypto';

/** À changer en même temps que dans src/net/link.ts, quand les messages changent. */
export const PROTOCOL = 2;
export const MOST = 6;
const LENGTHS = [10, 20];
const LEVELS = [0, 1, 2];
const BASES = ['chenilles', 'roues', 'pattes'];
const ROBOTS = ['Boulon', 'Clavette', 'Rivet', 'Goupille', 'Vilebrequin', 'Culasse'];
/** Sans I, L, O ni Q : on se les dicte sans se tromper. */
const LETTERS = 'ABCDEFGHJKMNPRSTUVWXYZ';
const ROOMS = 200;
/** Salons ouverts depuis une même adresse : personne ne doit pouvoir prendre toutes les places. */
const ROOMS_EACH = 20;
/** Le géant qui rôde n'a pas de place à table : c'est l'hôte qui le conduit. */
const GIANT = 200;

const second = 1000;
/** Déconnecté : sa place l'attend. Ensuite un robot conduit sa machine, et il peut encore la reprendre. */
export const HOLD = 30 * second;
/** Un salon sans personne. */
const EMPTY = 120 * second;
const IDLE_LOBBY = 3600 * second;
const LONGEST = 4 * 3600 * second;
/** Un hôte dont la page dort ne fait plus vivre les robots : un autre prend le relais. */
const ASLEEP = 4 * second;
const WORLD_WAIT = 4 * second;
/** Chaque page construit d'abord le désert. Le compte à rebours commence quand toutes sont prêtes, au plus tard au bout de `PATIENCE`. */
const PATIENCE = 10 * second;
const LEAD = 0.6 * second;
/** Un PC lent construit plus longtemps : il ne dort pas, il garde la main. */
const BUILD = 12 * second;

/** Évènements gardés pour ceux qui se raccrochent. */
const LOG = { count: 6000, bytes: 1.5 * 1024 * 1024 };
/** Tous les salons ensemble : au-delà, chacun remonte moins loin, et celui qui revient redemande le désert. */
const LOGS = 40 * 1024 * 1024;
const LIMITS = { bytes: 64 * 1024, batch: 200, taken: 4000, soul: 24 * 1024, kit: 8 * 1024 };
/** Ceux-là ne viennent que du serveur ou de la page elle-même. */
const RESERVED = ['taken', 'came', 'gone', 'owner', 'again'];
/** L'hôte seul les dit, au nom du désert, quel que soit celui qui les a provoqués. */
const DESERT = ['crack', 'titan', 'sirene', 'over'];
/** Ce qui arrive à une machine, dit par celui qui la conduit, jamais par celui d'en face. */
const OWN = ['kit', 'down', 'reborn', 'kneel', 'rise', 'broken', 'split', 'felt', 'frenzy', 'robbed', 'given', 'troop', 'smoke'];
/** Toujours des nombres, ou des listes de nombres. Autre chose abîmerait la machine de celui qui l'entend. */
const NUMBERS = ['who', 'by', 'with', 'x', 'z', 'yaw', 'up', 'at', 'from', 'to', 'tip', 'push', 'berths', 'until', 'n', 'b', 'step', 'unit', 'amount', 'share', 'plates', 'worn', 'seconds', 'time', 'p', 'warn', 'flight', 'radius', 'side', 'panic', 'purse', 'scrap', 'want', 'got', 'stake', 'tension', 'rope'];
/** Ceux-là ne doivent jamais se perdre. */
const LASTING = ['claim', 'kit', 'down', 'reborn'];

const now = () => performance.now();
/** « Personne » et le titan, dans les évènements : ils n'ont pas de place et ne possèdent rien. */
const NEUTRAL = [-1, -2];
const isId = (v) => Number.isInteger(v) && v >= 0 && v < MOST;
/** Des données emboîtées à l'infini feraient tomber le serveur en les redisant. Les nôtres ont moins de dix étages. */
const shallow = (v, left = 24) => typeof v !== 'object' || v === null || (left > 0 && Object.values(v).every((w) => shallow(w, left - 1)));
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v) => (Array.isArray(v) ? v.every(isNumber) : Number.isFinite(v) && Math.abs(v) < 1e7);

export function cleanName(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  // Ni caractères invisibles, ni retournement de texte, ni piles d'accents.
  const plain = raw.slice(0, 200).normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim();
  return [...plain].slice(0, 16).join('').trim() || fallback;
}

export class Rooms {
  #rooms = new Map();
  #timer = setInterval(() => this.#tick(), second);

  get count() {
    return this.#rooms.size;
  }
  get players() {
    return [...this.#rooms.values()].reduce((n, r) => n + r.humans.length, 0);
  }

  /** Premier message d'un client : il ouvre un salon, en rejoint un, ou revient à sa place. Rend le salon et la place. `who` : son adresse. */
  enter(socket, hello, who = '') {
    const fail = (code) => {
      socket.send(JSON.stringify({ k: 'err', code }));
      return null;
    };
    if (hello.v !== PROTOCOL) return fail('old');
    let room;
    if (hello.room === undefined || hello.room === null) {
      if (this.#rooms.size >= ROOMS || [...this.#rooms.values()].filter((r) => r.by === who).length >= ROOMS_EACH) return fail('busy');
      room = this.#create();
      room.by = who;
    } else room = typeof hello.room === 'string' ? this.#rooms.get(hello.room.toUpperCase()) : null;
    if (!room) return fail('absent');
    const seat = room.join(socket, hello);
    return seat ? { room, seat } : fail('full');
  }

  #create() {
    let code;
    do code = Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    while (this.#rooms.has(code));
    const room = new Room(code);
    this.#rooms.set(code, room);
    return room;
  }

  #tick() {
    for (const [code, room] of this.#rooms) {
      room.memory = Math.min(LOG.bytes, LOGS / this.#rooms.size);
      let alive = false;
      // Un salon abîmé ferme seul : les autres continuent.
      try {
        alive = room.tick();
      } catch (e) {
        console.error(`Salon ${code}`, e);
      }
      if (alive) continue;
      this.#rooms.delete(code);
      room.shut();
    }
  }

  close() {
    clearInterval(this.#timer);
    for (const room of this.#rooms.values()) room.shut('stop');
  }
}

class Room {
  code;
  /** L'adresse de celui qui l'a ouvert. */
  by = '';
  phase = 'lobby';
  /** Les places, robots compris. */
  seats = new Map();
  /** Ceux qui arrivent en pleine partie et n'y sont pas encore. */
  incoming = new Map();
  host = -1;
  run = 0;
  seed = 0;
  start = 0;
  /** Ce que l'hôte a choisi pour la partie, et le nombre de places au lancement : le désert en dépend. */
  minutes = 20;
  level = 1;
  places = 0;
  taken = new Map();
  /** Le désert vu par l'hôte, et le dernier évènement qu'il avait reçu à ce moment-là. Gardé en texte, comme `kit` et `soul` : bien plus léger. */
  world = null;
  /** Taille permise au journal. */
  memory = LOG.bytes;
  #log = [];
  #logged = 0;
  #seq = 0;
  #asked = 0;
  #uid = 0;
  /** L'heure du départ est fixée. */
  #set = false;
  #order = 0;
  /** Version des positions, recopiée telle quelle : seules les pages les lisent. */
  #sign = 0;
  #empty = now();
  #used = now();

  constructor(code) {
    this.code = code;
  }

  get list() {
    return [...this.seats.values()].sort((a, b) => a.id - b.id);
  }
  get here() {
    return [...this.seats.values(), ...this.incoming.values()].filter((s) => s.socket);
  }
  /** Ceux qui occupent vraiment une place, même déconnectés depuis peu. */
  get humans() {
    return [...this.seats.values(), ...this.incoming.values()].filter((s) => !s.bot || s.socket);
  }

  owner(id) {
    if (id === GIANT) return this.host;
    const seat = this.seats.get(id);
    return !seat ? -1 : seat.bot ? this.host : id;
  }

  #seat(id, more) {
    return { id, uid: ++this.#uid, name: '', base: BASES[0], bot: false, token: null, socket: null, ready: false, since: 0, gone: 0, entered: false, waiting: 0, known: 0, heard: 0, posed: 0, pose: null, kit: null, soul: null, down: false, ...more };
  }

  // --- Entrer, revenir, partir

  join(socket, hello) {
    const token = typeof hello.token === 'string' ? hello.token : '';
    let seat = [...this.seats.values(), ...this.incoming.values()].find((s) => s.token && s.token === token);
    // Quelqu'un d'autre arrive déjà à cette place : ils ne la conduiront pas à deux.
    if (seat && this.incoming.has(seat.id) && this.incoming.get(seat.id) !== seat) seat = null;
    // Un jeton retrouvé dans un autre onglet ne chasse personne.
    if (seat?.socket && hello.soft) seat = null;
    if (seat) {
      const old = seat.socket;
      if (old) old.onClose = () => {};
      old?.close(4001, 'ailleurs');
      const kept = !seat.bot && seat.entered && hello.run === this.run && this.#covers(hello.last);
      this.#attach(seat, socket);
      if (this.phase === 'lobby') this.#rename(seat, hello);
      this.#welcome(seat);
      if (this.phase === 'lobby') this.roster();
      else if (kept) this.#resume(seat, hello.last);
      else this.#await(seat);
      return seat;
    }
    const free = this.#free();
    if (free < 0) return null;
    seat = this.#seat(free, { token: randomBytes(18).toString('base64url') });
    this.#rename(seat, hello);
    this.#attach(seat, socket);
    if (this.phase === 'lobby') {
      this.seats.set(free, seat);
      this.#welcome(seat);
      this.roster();
    } else {
      this.incoming.set(free, seat);
      this.#welcome(seat);
      this.#await(seat);
    }
    return seat;
  }

  /** Une place libre, ou celle d'un robot : ceux qui n'ont jamais eu de pilote d'abord. */
  #free() {
    for (let id = 0; id < MOST; id++) if (!this.seats.has(id) && !this.incoming.has(id)) return id;
    const bots = this.list.filter((s) => s.bot && !s.socket && !this.incoming.has(s.id)).sort((a, b) => !!a.token - !!b.token || b.id - a.id);
    return bots[0]?.id ?? -1;
  }

  #attach(seat, socket) {
    Object.assign(seat, { socket, gone: 0, since: ++this.#order, posed: now() });
    this.#used = now();
    socket.onClose = () => seat.socket === socket && this.#lost(seat);
  }

  #lost(seat) {
    Object.assign(seat, { socket: null, gone: now(), waiting: 0 });
    if (this.incoming.get(seat.id) === seat) this.incoming.delete(seat.id);
    if (!this.here.length) this.#empty = now();
    // Celui qu'on attendait vient peut-être de raccrocher.
    this.#ready();
    this.roster();
  }

  #present(s) {
    return !!s?.socket && !s.waiting && !s.bot;
  }
  /** L'hôte est le plus ancien connecté. */
  #elect(awake = () => true) {
    const next = this.list.filter((s) => this.#present(s) && awake(s)).sort((a, b) => a.since - b.since)[0];
    if (!next || next.id === this.host) return false;
    this.host = next.id;
    // On attendait le désert de l'ancien.
    if (this.#asked) this.#ask();
    return true;
  }

  leave(seat) {
    const { socket } = seat;
    seat.socket = null;
    seat.token = null;
    socket?.close(1000);
    if (this.incoming.get(seat.id) === seat) this.incoming.delete(seat.id);
    else if (this.phase === 'lobby') this.seats.delete(seat.id);
    else seat.bot = true;
    if (!this.here.length) this.#empty = now();
    this.roster();
  }

  // --- Dire où on en est

  #welcome(seat) {
    seat.socket.send(JSON.stringify({ k: 'welcome', code: this.code, you: seat.id, token: seat.token, phase: this.phase }));
  }

  #view(s) {
    return { id: s.id, uid: s.uid, name: s.name, base: s.base, bot: s.bot, on: !!s.socket && !s.waiting, ready: s.ready };
  }

  /** La table, à tout le monde. Chacun y lit ce qui lui appartient ; `gifts` : de quoi reprendre une machine où elle en était. */
  roster() {
    if (!this.#present(this.seats.get(this.host))) this.#elect();
    for (const s of this.seats.values()) if (s.socket && !s.waiting) this.#rosterTo(s);
  }
  #rosterTo(to, all = false) {
    const seats = this.list.filter((s) => this.phase === 'lobby' || s.entered).map((s) => this.#view(s));
    const gifts = {};
    if (this.phase === 'play') for (const s of this.seats.values()) {
      const mine = this.owner(s.id) === to.id;
      if (all || (mine && s.given !== to.id)) gifts[s.id] = { kit: JSON.parse(s.kit), soul: mine ? JSON.parse(s.soul) : null, down: s.down };
      if (mine) s.given = to.id;
    }
    to.socket.send(JSON.stringify({ k: 'room', code: this.code, phase: this.phase, host: this.host, minutes: this.minutes, level: this.level, seats, gifts }));
  }

  #rename(seat, { name, base }) {
    if (name !== undefined || !seat.name) seat.name = cleanName(name, `Joueur ${seat.id + 1}`);
    if (BASES.includes(base)) seat.base = base;
  }

  // --- Lancer, rejoindre en route

  #launch() {
    this.phase = 'play';
    this.run++;
    this.seed = randomInt(1e9);
    this.start = now() + PATIENCE;
    this.#set = false;
    this.places = this.seats.size;
    this.taken.clear();
    this.world = null;
    this.#log = [];
    this.#logged = this.#seq = 0;
    for (const s of this.seats.values()) Object.assign(s, { entered: true, built: false, heard: 0, kit: null, soul: null, pose: null, down: false, given: this.owner(s.id), posed: now() + BUILD });
    for (const s of this.seats.values()) if (s.socket) this.#begin(s, false);
    this.roster();
  }

  /** Tout le monde a son désert : on y va. */
  #ready() {
    if (this.#set || this.phase !== 'play' || [...this.seats.values()].some((s) => !s.bot && s.socket && !s.waiting && !s.built)) return;
    this.#set = true;
    this.start = Math.min(this.start, now() + LEAD);
    for (const s of this.seats.values()) if (s.socket && !s.waiting) s.socket.send(JSON.stringify({ k: 'start', run: this.run, start: this.start }));
  }

  #begin(to, late) {
    to.heard = 0;
    to.waiting = late ? to.waiting : 0;
    to.known = this.#seq;
    const seats = this.list.filter((s) => s.entered && s.id !== to.id).concat(to).sort((a, b) => a.id - b.id);
    const { world } = this;
    const message = { k: 'begin', run: this.run, seed: this.seed, host: this.host, start: this.start, now: now(), late, last: this.#seq, minutes: this.minutes, level: this.level, places: this.places, seats: seats.map((s) => this.#view(s)) };
    if (late) {
      Object.assign(message, { taken: [...this.taken], world: world && JSON.parse(world.data), poses: this.#poses(seats)?.toString('base64') ?? null, states: Object.fromEntries(seats.map((s) => [s.id, { kit: JSON.parse(s.kit), soul: s.id === to.id ? JSON.parse(s.soul) : null, down: s.down }])) });
    }
    to.socket.send(JSON.stringify(message));
    // Ce que le désert de l'hôte ne contenait pas encore. Le réentendre deux fois ne gêne personne.
    if (late && world) for (const e of this.#log) if (e.q > (e.from === world.from ? world.at : world.last)) to.socket.send(e.text);
  }

  /** Les dernières positions connues, dans une seule trame. */
  #poses(seats) {
    const list = seats.filter((s) => s.pose).map((s) => s.pose);
    if (!list.length) return null;
    const head = Buffer.alloc(6);
    head[0] = 1;
    head[1] = this.#sign;
    head.writeUInt32LE(Math.max(0, Math.round(now() - this.start)), 2);
    return Buffer.concat([head, ...list]);
  }

  /** Il lui faut le désert tel qu'il est : on le demande à l'hôte. */
  #await(seat) {
    seat.waiting = now();
    this.roster();
    this.#ask();
  }
  #ask() {
    this.#asked = now();
    const host = this.seats.get(this.host);
    if (this.#present(host)) host.socket.send('{"k":"world?"}');
    else this.#admit();
  }
  #admit() {
    this.#asked = 0;
    for (const s of [...this.seats.values(), ...this.incoming.values()]) if (s.socket && s.waiting) this.#begin(s, true);
  }

  /** Il est prêt, sa machine est posée : les autres le voient. */
  #arrive(seat) {
    if (!seat.waiting) return;
    // Il a mis si longtemps que le journal ne remonte plus assez loin : on lui raconte tout de nouveau.
    if (!this.#covers(seat.known)) return this.#begin(seat, true);
    if (this.incoming.get(seat.id) === seat) {
      this.incoming.delete(seat.id);
      this.seats.set(seat.id, seat);
    }
    // `given` oublié : on lui redonne pièces et niveau, le robot a pu en gagner entre-temps.
    Object.assign(seat, { waiting: 0, entered: true, bot: false, posed: now(), given: undefined });
    // La partie a continué pendant que sa page construisait le désert.
    this.#catchUp(seat, seat.known);
    this.roster();
  }

  #covers(last) {
    return Number.isInteger(last) && last <= this.#seq && last >= (this.#log[0]?.q ?? this.#seq + 1) - 1;
  }
  /** Simple coupure : on lui redonne ce qu'il a manqué, dans l'ordre. */
  #resume(seat, last) {
    seat.waiting = 0;
    // L'hôte d'abord : celui qui ne l'est plus doit savoir que les robots ne sont plus à lui avant d'entendre ce qu'ils ont fait.
    seat.socket.send(JSON.stringify({ k: 'resume', heard: seat.heard, host: this.host }));
    this.#catchUp(seat, last);
    this.roster();
  }
  #catchUp(seat, last) {
    for (const e of this.#log) if (e.q > last && (e.all || e.from !== seat.id)) seat.socket.send(e.text);
    this.#rosterTo(seat, true);
  }

  // --- Écouter

  /** Rend faux si le message n'a aucun sens : on coupe. */
  hear(seat, message) {
    if (typeof message !== 'string') return this.#pose(seat, message);
    let m;
    try {
      m = JSON.parse(message);
    } catch {
      return false;
    }
    if (!isObject(m) || !shallow(m)) return false;
    const host = seat.id === this.host && !seat.waiting;
    const lobby = this.phase === 'lobby';
    if (m.k !== 't') this.#used = now();
    switch (m.k) {
      case 't':
        if (typeof m.c === 'number') seat.socket.send(JSON.stringify({ k: 't', c: m.c, s: now(), n: seat.heard }));
        return true;
      case 'set':
        if (!lobby) return true;
        this.#rename(seat, m);
        if (typeof m.ready === 'boolean') seat.ready = m.ready;
        this.roster();
        return true;
      case 'bots':
        if (host && lobby && Number.isInteger(m.n)) this.#robots(m.n);
        return true;
      case 'rules':
        if (!host || !lobby) return true;
        if (LENGTHS.includes(m.minutes)) this.minutes = m.minutes;
        if (LEVELS.includes(m.level)) this.level = m.level;
        this.roster();
        return true;
      case 'go':
        if (host && lobby) this.#launch();
        return true;
      case 'replay':
        // La même tablée, un autre désert, sans repasser par le salon.
        if (host && !lobby) {
          this.#again(false);
          this.#launch();
        }
        return true;
      case 'again':
        if (host && !lobby) this.#again();
        return true;
      case 'bye':
        this.leave(seat);
        return true;
      case 'in':
        if (lobby) return true;
        this.#arrive(seat);
        if (m.run === this.run) seat.built = true;
        this.#ready();
        return true;
      case 'e':
        return message.length <= LIMITS.bytes && this.#events(seat, m);
      case 'f':
        return message.length <= LIMITS.bytes && this.#fleeting(seat, m);
      case 'soul':
        if (!isObject(m.d) || message.length > LIMITS.soul) return true;
        for (const [id, soul] of Object.entries(m.d)) if (!lobby && isId(Number(id)) && this.owner(Number(id)) === seat.id) this.seats.get(Number(id)).soul = JSON.stringify(soul);
        return true;
      case 'world':
        if (!host || lobby || m.run !== this.run || !Number.isInteger(m.last)) return true;
        this.world = { data: JSON.stringify(m.data ?? null), last: m.last, at: this.#seq, from: seat.id };
        if (this.#asked) this.#admit();
        return true;
    }
    return false;
  }

  #robots(n) {
    const bots = this.list.filter((s) => s.bot);
    const most = MOST - (this.seats.size - bots.length);
    const want = Math.max(0, Math.min(n, most));
    while (bots.length > want) this.seats.delete(bots.pop().id);
    for (let i = bots.length; i < want; i++) {
      const id = this.#free();
      const names = ROBOTS.filter((name) => !this.list.some((s) => s.name === name));
      this.seats.set(id, this.#seat(id, { bot: true, name: names[randomInt(names.length)], base: BASES[randomInt(BASES.length)] }));
    }
    this.roster();
  }

  /** Tout le monde revient à la table, avec ceux qui sont encore là. `said` faux : on relance aussitôt, inutile de montrer le salon. */
  #again(said = true) {
    this.phase = 'lobby';
    this.#asked = 0;
    this.world = null;
    this.#log = [];
    this.#logged = 0;
    for (const [id, s] of this.seats) {
      if (s.bot && s.token && !s.socket) this.seats.delete(id);
      else Object.assign(s, { bot: s.bot && !s.token, ready: false, entered: false, waiting: 0, given: undefined });
    }
    for (const [id, s] of this.incoming) this.seats.set(id, Object.assign(s, { waiting: 0 }));
    this.incoming.clear();
    if (said) this.roster();
  }

  #pose(seat, buf) {
    if (this.phase !== 'play' || seat.waiting) return true;
    // Sans machine, c'est un signe de vie : la sienne est détruite, mais sa page tourne.
    if (buf.length < 6 || buf[0] !== 1) return false;
    // Chaque machine : son numéro, sa longueur, puis ce que seules les pages savent lire.
    const list = [];
    for (let at = 6; at < buf.length; at += buf[at + 1]) {
      if (at + 6 > buf.length || buf[at + 1] < 6 || at + buf[at + 1] > buf.length || list.length > MOST) return false;
      list.push(buf.subarray(at, at + buf[at + 1]));
    }
    // Plus à lui (il vient de perdre la main sur un robot) : on ignore toute la trame, la suivante sera bonne.
    if (list.some(([id]) => this.owner(id) !== seat.id)) return true;
    this.#sign = buf[1];
    for (const one of list) {
      const own = this.seats.get(one[0]);
      if (own) own.pose = Buffer.from(one);
    }
    seat.posed = now();
    if (list.length) for (const s of this.seats.values()) if (s !== seat && s.socket && !s.waiting) s.socket.glimpse(buf);
    return true;
  }

  /**
   * Celui qui parle doit être concerné : `by` agit, `who` subit. Ce qui n'est à personne, c'est l'hôte qui le dit : un tir du titan,
   * ou un immeuble qui cède (`by` l'a rongé, il n'est pas à lui).
   */
  #allowed(seat, type, data) {
    if (typeof type !== 'string' || !/^[a-zA-Z]{1,24}$/.test(type) || RESERVED.includes(type)) return false;
    if (!isObject(data) || NUMBERS.some((key) => data[key] !== undefined && !isNumber(data[key]))) return false;
    const mine = (id) => isId(id) && this.owner(id) === seat.id;
    if (DESERT.includes(type)) return seat.id === this.host;
    if (OWN.includes(type) && !mine(data.who)) return false;
    if (type === 'kit' || type === 'down' || type === 'reborn') return isObject(data.kit) && JSON.stringify(data.kit).length <= LIMITS.kit;
    const named = [data.by, data.who].filter((v) => v !== undefined && !NEUTRAL.includes(v));
    if (!named.length || named.some(mine)) return true;
    return seat.id === this.host && (data.by === undefined || NEUTRAL.includes(data.by));
  }

  #events(seat, m) {
    if (!Array.isArray(m.l) || m.l.length > LIMITS.batch || !Number.isInteger(m.n)) return false;
    if (this.phase !== 'play' || m.run !== this.run || seat.waiting || m.n <= seat.heard) return true;
    if (m.n !== seat.heard + 1) return false;
    seat.heard = m.n;
    let out = [];
    const flush = () => {
      if (out.length) this.#tell(seat.id, out, false);
      out = [];
    };
    for (const e of m.l) {
      if (!Array.isArray(e)) return false;
      const [type, data] = e;
      if (type === 'claim') {
        if (!isObject(data) || typeof data.key !== 'string' || !/^[\w:.-]{1,40}$/.test(data.key) || this.owner(data.who) !== seat.id) continue;
        if (this.taken.has(data.key) || this.taken.size >= LIMITS.taken) continue;
        this.taken.set(data.key, data.who);
        // Le premier arrivé l'a, et tout le monde l'apprend, lui compris.
        flush();
        this.#tell(seat.id, [['taken', { key: data.key, who: data.who }]], true);
        continue;
      }
      if (!this.#allowed(seat, type, data)) continue;
      const own = this.seats.get(data.who);
      if (type === 'kit' || type === 'down' || type === 'reborn') own.kit = JSON.stringify(data.kit);
      if (type === 'down') own.down = true;
      if (type === 'reborn') own.down = false;
      out.push([type, data]);
    }
    flush();
    return true;
  }

  /** Ce qui sera redit dans un instant : ni numéro, ni journal, et perdu si la ligne de quelqu'un est encombrée. */
  #fleeting(seat, m) {
    if (!Array.isArray(m.l) || m.l.length > LIMITS.batch) return false;
    if (this.phase !== 'play' || m.run !== this.run || seat.waiting) return true;
    const list = m.l.filter((e) => Array.isArray(e) && !LASTING.includes(e[0]) && this.#allowed(seat, e[0], e[1])).map(([type, data]) => [type, data]);
    if (!list.length) return true;
    const text = JSON.stringify({ k: 'f', f: seat.id, l: list });
    for (const s of this.seats.values()) if (s !== seat && s.socket && !s.waiting) s.socket.glimpse(text);
    return true;
  }

  #tell(from, list, all) {
    const e = { q: ++this.#seq, from, all, text: JSON.stringify({ k: 'e', q: this.#seq, f: from, l: list }) };
    this.#log.push(e);
    this.#logged += e.text.length;
    this.#forget();
    for (const s of this.seats.values()) if (s.socket && !s.waiting && (all || s.id !== from)) s.socket.send(e.text);
  }

  #forget() {
    while (this.#log.length > LOG.count || this.#logged > this.memory) this.#logged -= this.#log.shift().text.length;
  }

  // --- Le temps qui passe

  /** Chaque seconde. Faux quand le salon doit fermer. */
  tick() {
    const t = now();
    this.#forget();
    if (!this.here.length) return t - this.#empty < EMPTY;
    if (this.phase === 'lobby' ? t - this.#used > IDLE_LOBBY : t - this.start > LONGEST) return false;
    let changed = false;
    for (const [id, s] of this.seats) {
      if (s.socket) {
        // Sa page dort sans avoir raccroché : on libère la ligne, elle se raccrochera au réveil.
        if (this.phase === 'play' && !s.waiting && !s.bot && t - s.posed > HOLD) s.socket.close(4002, 'endormi');
        continue;
      }
      if (s.bot || t - s.gone < HOLD) continue;
      if (this.phase === 'lobby') this.seats.delete(id);
      else s.bot = true;
      changed = true;
    }
    if (this.phase === 'play') {
      const host = this.seats.get(this.host);
      if (!host?.socket || t - host.posed > ASLEEP) changed = this.#elect((s) => t - s.posed < ASLEEP) || changed;
      if (this.#asked && t - this.#asked > WORLD_WAIT) this.#admit();
      // Entré mais jamais prêt : sa page a dû planter.
      for (const s of this.here) if (s.waiting && t - s.waiting > 60 * second) s.socket.close(4002, 'endormi');
    }
    if (changed) this.roster();
    return true;
  }

  shut(why = 'closed') {
    for (const s of this.here) {
      s.socket.onClose = () => {};
      s.socket.send(JSON.stringify({ k: 'err', code: why }));
      s.socket.close(1001, 'fermé');
    }
  }
}
