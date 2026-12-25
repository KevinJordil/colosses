import type { Kit, Wire } from '../arena';
import type { DriveId } from '../drives';
import type { Level } from '../match/match';

/** À changer en même temps que dans server/rooms.mjs, quand les messages changent. */
const PROTOCOL = 2;

export interface Chair {
  id: number;
  /** Change quand quelqu'un d'autre prend la même place. */
  uid: number;
  name: string;
  base: DriveId;
  bot: boolean;
  /** Connecté. */
  on: boolean;
  ready: boolean;
}
/** Ce que le serveur garde d'une machine, pour qui la reprend. `soul` est à nous : voir online.ts. */
export interface Legacy {
  kit: Kit | null;
  soul: unknown;
  down: boolean;
}
export interface RoomState {
  code: string;
  phase: 'lobby' | 'play';
  host: number;
  /** Durée de la partie, et force des robots. */
  minutes: number;
  level: Level;
  seats: Chair[];
  gifts: Record<string, Legacy>;
}
export interface Opening {
  run: number;
  seed: number;
  host: number;
  minutes: number;
  level: Level;
  /** Combien on était au lancement : le désert en dépend. */
  places: number;
  seats: Chair[];
  /** Partie déjà commencée : les champs suivants sont là. */
  late: boolean;
  taken?: [string, number][];
  world?: unknown;
  states?: Record<string, Legacy>;
  /** Dernières positions connues, comme dans pose.ts, en base64. */
  poses?: string | null;
}
/** `lost` : la ligne est coupée, on se raccroche. `over` : c'est fini, `why` dit pourquoi. */
export type Status = 'joining' | 'on' | 'lost' | 'over';
export type Why = 'absent' | 'full' | 'old' | 'busy' | 'elsewhere' | 'closed' | 'stop' | 'unreachable' | '';

export interface Ears {
  onStatus(status: Status, why: Why): void;
  onRoom(room: RoomState): void;
  /** La ligne est revenue. `host` : qui conduit les robots maintenant. */
  onResume(host: number): void;
  onBegin(opening: Opening): void;
  onEvents(from: number, list: [string, unknown][]): void;
  onPoses(buffer: ArrayBuffer): void;
  /** Quelqu'un arrive : l'hôte décrit le désert. */
  onWorld(): unknown;
}

/** Où l'on retrouve sa place après un rechargement de page. */
export interface Ticket {
  code: string;
  token: string;
}

/**
 * Évènements redits plusieurs fois par seconde : le suivant remplace le précédent, on peut en perdre.
 * Ils partent sans numéro ni journal, et sautent si la ligne est encombrée ou coupée. Tout le reste arrive toujours.
 */
export const FLEETING: string[] = ['cable', 'spray', 'titan'];

const WAITS = [300, 700, 1500, 2500, 4000];
/** On insiste un moment : le wifi d'un ami peut mettre du temps à revenir. */
const PATIENCE = 180_000;
const HANGING = 7000;
/** Évènements en attente d'accusé. Au-delà, on redemandera toute la partie. */
const BACKLOG = 3000;

/** La ligne vers le serveur : elle ne perd rien, garde l'ordre, se raccroche seule, et donne l'heure commune. Ni écran ni 3D ici. */
export class Link implements Wire {
  you = -1;
  code = '';
  token = '';
  status: Status = 'joining';
  /** Aller-retour, en secondes. */
  lag = 0;
  private url: string;
  private ears: Ears;
  private me: { name: string; base: string };
  private soft: boolean;
  private socket: WebSocket | null = null;
  private tries = 0;
  private broken = 0;
  private run = -1;
  private last = 0;
  /** Le serveur peut nous parler de la partie : elle est commencée ici aussi. */
  private live = false;
  /** Après une coupure, on attend de savoir ce que le serveur avait déjà reçu. */
  private synced = false;
  private queue: string[] = [];
  private fleeting: string[] = [];
  private outbox: { n: number; text: string }[] = [];
  private sent = 0;
  private flooded = false;
  private timer: ReturnType<typeof setInterval>;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private asked = 0;
  private pings = 0;
  // --- Horloge
  private samples: { rtt: number; offset: number }[] = [];
  private offset = 0;
  private start = 0;
  private read = 0;
  private shown = 0;

  /** `code` vide : ouvre un salon. `soft` : le jeton vient peut-être d'un autre onglet, il ne chasse personne. */
  constructor(url: string, ears: Ears, me: { name: string; base: string }, code = '', token = '', soft = false) {
    this.url = url;
    this.ears = ears;
    this.me = me;
    this.code = code;
    this.token = token;
    this.soft = soft;
    this.timer = setInterval(() => this.beat(), 1000);
    this.dial();
  }

  // --- Ce que l'arène utilise

  /** Partira avec les autres évènements de cette image. */
  send(type: string, data: unknown) {
    (FLEETING.includes(type) ? this.fleeting : this.queue).push(JSON.stringify([type, data]));
  }
  claim(key: string, who: number) {
    this.send('claim', { key, who });
  }

  /** Secondes depuis le début de la partie. Ne recule jamais, et ne saute que si l'écart est énorme. */
  get now() {
    const t = performance.now();
    const best = this.offset + t - this.start;
    const passed = t - this.read;
    this.read = t;
    const guess = this.shown + passed;
    const off = best - guess;
    // Avant le départ, elle est négative : elle avance quand même, et s'affiche à zéro.
    this.shown = Math.abs(off) > 700 ? best : guess + Math.max(-0.1 * passed, Math.min(0.1 * passed, off));
    return Math.max(0, this.shown / 1000);
  }

  /** À chaque image : tout ce qui s'est dit part dans un seul message. */
  flush() {
    if (!this.live) return;
    this.settle();
    // Après le reste : un câble ne doit pas devancer ce qui l'a causé.
    const list = this.fleeting.splice(0).slice(-100);
    if (list.length && this.synced && !this.clogged) this.post(`{"k":"f","run":${this.run},"l":[${list.join()}]}`);
  }

  private get clogged() {
    return this.socket?.readyState !== 1 || this.socket.bufferedAmount >= 32_000;
  }

  private settle() {
    while (this.queue.length) {
      // Assez petit pour que le serveur accepte.
      let size = 0;
      let n = 0;
      while (n < this.queue.length && n < 150 && (size += this.queue[n].length) < 40_000) n++;
      const text = `{"k":"e","run":${this.run},"n":${++this.sent},"l":[${this.queue.splice(0, Math.max(1, n)).join()}]}`;
      this.outbox.push({ n: this.sent, text });
      if (this.synced) this.post(text);
    }
    if (this.outbox.length <= BACKLOG) return;
    this.flooded = true;
    this.outbox.length = 0;
  }

  glimpse(bytes: Uint8Array<ArrayBuffer>) {
    // Ligne encombrée : la position suivante vaudra mieux que celle-ci.
    if (this.live && !this.clogged) this.socket!.send(bytes);
  }

  say(message: object) {
    this.post(JSON.stringify(message));
  }

  set(more: { name?: string; base?: string; ready?: boolean }) {
    const { ready, ...me } = more;
    Object.assign(this.me, me);
    this.say({ k: 'set', ...more });
  }

  /** Le désert est construit ici : au départ, le serveur attend tout le monde ; en route, les autres peuvent nous voir. */
  arrived() {
    this.say({ k: 'in', run: this.run });
  }

  tellWorld() {
    if (this.live) this.say({ k: 'world', run: this.run, last: this.last, data: this.ears.onWorld() });
  }

  leave() {
    this.say({ k: 'bye' });
    this.end('');
  }

  /** Coupe sans prévenir personne. */
  end(why: Why) {
    clearInterval(this.timer);
    clearTimeout(this.retry);
    const { socket } = this;
    this.socket = null;
    socket?.close();
    this.live = false;
    this.tell('over', why);
  }

  // --- La ligne

  private post(text: string) {
    if (this.socket?.readyState === 1) this.socket.send(text);
  }

  private tell(status: Status, why: Why = '') {
    if (this.status === status && status !== 'over') return;
    this.status = status;
    this.ears.onStatus(status, why);
  }

  private dial() {
    const socket = (this.socket = new WebSocket(this.url));
    socket.binaryType = 'arraybuffer';
    this.asked = performance.now();
    socket.onopen = () => {
      this.pings = this.asked = 0;
      this.samples = [];
      this.synced = false;
      const { code, token, soft, me, run, last, live } = this;
      socket.send(JSON.stringify({ k: 'hello', v: PROTOCOL, room: code || null, token, soft, ...me, run, last: live && !this.flooded ? last : -1 }));
      this.ping();
    };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      if (typeof data !== 'string') return this.live && this.ears.onPoses(data as ArrayBuffer);
      this.hear(JSON.parse(data));
    };
    socket.onclose = ({ code }) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.asked = 0;
      if (code === 4001) return this.end('elsewhere');
      this.broken ||= performance.now();
      if (performance.now() - this.broken > PATIENCE || (!this.token && this.tries > 1)) return this.end('unreachable');
      if (this.token) this.tell('lost');
      this.retry = setTimeout(() => this.dial(), WAITS[Math.min(this.tries++, WAITS.length - 1)]);
    };
  }

  private beat() {
    const { socket, asked } = this;
    if (!socket) return;
    // Plus de réponse : la ligne est morte même si le navigateur ne le sait pas encore.
    if (asked && performance.now() - asked > HANGING) {
      const { onclose } = socket;
      socket.onclose = null;
      socket.close();
      onclose?.call(socket, { code: 1006 } as CloseEvent);
    } else if (socket.readyState === 1 && !asked && (this.pings < 6 || this.pings++ % 2)) this.ping();
  }
  private ping() {
    this.pings++;
    this.asked = performance.now();
    this.say({ k: 't', c: this.asked });
  }

  private pong({ c, s, n }: { c: number; s: number; n: number }) {
    const t = performance.now();
    this.asked = 0;
    const rtt = t - c;
    this.lag = rtt / 1000;
    this.samples.push({ rtt, offset: s + rtt / 2 - t });
    if (this.samples.length > 12) this.samples.shift();
    // L'aller-retour le plus court est le plus honnête.
    this.offset = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).offset;
    while (this.outbox.length && this.outbox[0].n <= n) this.outbox.shift();
    // Les premières mesures s'enchaînent, pour tomber juste dès le début.
    if (this.pings < 5) this.ping();
  }

  private hear(m: { k: string }) {
    switch (m.k) {
      case 't':
        return this.pong(m as never);
      case 'e': {
        const { q, f, l } = m as unknown as { q: number; f: number; l: [string, unknown][] };
        this.last = Math.max(this.last, q);
        return this.live && this.ears.onEvents(f, l);
      }
      case 'f': {
        const { f, l } = m as unknown as { f: number; l: [string, unknown][] };
        return this.live && this.ears.onEvents(f, l);
      }
      case 'room': {
        const room = m as unknown as RoomState;
        if (room.phase === 'lobby') this.live = false;
        return this.ears.onRoom(room);
      }
      case 'welcome': {
        const { code, you, token } = m as unknown as { code: string; you: number; token: string };
        Object.assign(this, { code, you, token, soft: false, tries: 0, broken: 0 });
        return this.tell('on');
      }
      case 'begin': {
        const { run, start, now, last, ...rest } = m as unknown as Opening & { start: number; now: number; last: number };
        Object.assign(this, { run, start, last, queue: [], fleeting: [], outbox: [], sent: 0, flooded: false, live: true, synced: true });
        // Première idée de l'heure, si aucune mesure n'est encore revenue.
        if (!this.samples.length) this.offset = now - performance.now();
        this.read = performance.now();
        this.shown = this.offset + this.read - start;
        return this.ears.onBegin({ run, ...rest });
      }
      case 'start': {
        // Tout le monde est prêt : le compte à rebours part maintenant.
        const { run, start } = m as unknown as { run: number; start: number };
        if (run !== this.run) return;
        this.start = start;
        this.read = performance.now();
        this.shown = this.offset + this.read - start;
        return;
      }
      case 'resume': {
        const { heard, host } = m as unknown as { heard: number; host: number };
        for (const { n, text } of this.outbox) if (n > heard) this.post(text);
        this.synced = true;
        return this.ears.onResume(host);
      }
      case 'world?':
        return this.tellWorld();
      case 'err':
        return this.end((m as unknown as { code: Why }).code);
    }
  }
}
