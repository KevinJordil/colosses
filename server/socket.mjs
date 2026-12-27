// WebSocket côté serveur, à la main (RFC 6455) : poignée de main, trames, ping, fermeture, limites.
import { createHash } from 'node:crypto';

const MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
/** Plus gros message accepté : le désert gratté, envoyé à ceux qui arrivent en cours de partie. */
export const LARGEST = 192 * 1024;
/** Débit d'un client : ce qui se remplit par seconde, et ce qui peut partir d'un coup. */
const RATE = { bytes: 64 * 1024, messages: 90 };
const BURST = { bytes: 400 * 1024, messages: 360 };
/** Au-delà, on saute les positions : la suivante remplace celle qui attend. */
const CLOGGED = 48 * 1024;
/** Au-delà, il ne suit plus du tout : on coupe, il se raccrochera. */
const DROWNED = 4 * 1024 * 1024;
/** Ce que coûte un morceau reçu, en messages : un octet à la fois, ça ne doit pas être gratuit. */
const CRUMB = 0.1;
const PING = 4000;
const DEAD = 11000;

const TEXT = 1;
const BINARY = 2;
const CLOSE = 8;
const utf8 = new TextDecoder('utf-8', { fatal: true });

/** Répond à la demande de passage en WebSocket, ou refuse. */
export function shake(req, raw) {
  const key = req.headers['sec-websocket-key'];
  const asked = String(req.headers.upgrade).toLowerCase() === 'websocket' && String(req.headers.connection).toLowerCase().includes('upgrade');
  if (req.method !== 'GET' || !asked || req.headers['sec-websocket-version'] !== '13' || !/^[A-Za-z0-9+/]{22}==$/.test(key ?? '')) {
    refuse(raw, '400 Bad Request');
    return null;
  }
  const accept = createHash('sha1').update(key + MAGIC).digest('base64');
  raw.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  return new Socket(raw);
}
export function refuse(raw, status) {
  raw.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  // Certains ne raccrochent jamais.
  setTimeout(() => raw.destroy(), 2000).unref();
}

function frame(opcode, body) {
  const n = body.length;
  const head = Buffer.alloc(n < 126 ? 2 : n < 65536 ? 4 : 10);
  head[0] = 0x80 | opcode;
  if (n < 126) head[1] = n;
  else if (n < 65536) {
    head[1] = 126;
    head.writeUInt16BE(n, 2);
  } else {
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, body]);
}

export class Socket {
  /** Texte, ou Buffer pour du binaire. */
  onMessage = () => {};
  onClose = () => {};
  open = true;
  #raw;
  /** Reçu mais pas encore lu, et combien il en faut pour lire la suite. */
  #chunks = [];
  #held = 0;
  #need = 2;
  /** Octets vraiment partis au dernier contrôle. */
  #drained = 0;
  /** Message en plusieurs morceaux. */
  #parts = null;
  #heard = performance.now();
  #left = { ...BURST };
  #filled = performance.now();
  #timer;

  constructor(raw) {
    this.#raw = raw;
    raw.setNoDelay(true);
    raw.setTimeout(0);
    raw.on('data', (chunk) => {
      // Un message qui fait rater le serveur coupe sa ligne : sinon il resterait là, relu à chaque morceau suivant.
      try {
        this.#read(chunk);
      } catch (e) {
        console.error(e);
        this.close(1011, 'erreur');
      }
    });
    raw.on('error', () => this.#gone());
    raw.on('close', () => this.#gone());
    raw.on('end', () => raw.destroy());
    this.#timer = setInterval(() => {
      if (performance.now() - this.#heard > DEAD) return raw.destroy();
      // Il ne lit plus rien depuis le dernier contrôle, alors qu'on lui parle : on ne garde pas des mégaoctets pour lui.
      const drained = raw.bytesWritten - raw.writableLength;
      if (raw.writableLength > CLOGGED && drained === this.#drained) return raw.destroy();
      this.#drained = drained;
      this.#write(9, Buffer.alloc(0));
    }, PING);
  }

  send(message) {
    if (typeof message === 'string') this.#write(TEXT, Buffer.from(message));
    else this.#write(BINARY, message);
  }

  /** Une position, un câble qui bouge : perdu sans regret si la ligne est encombrée. */
  glimpse(message) {
    if (this.#raw.writableLength < CLOGGED) this.send(message);
  }

  close(code = 1000, reason = '') {
    if (!this.open) return;
    const body = Buffer.alloc(2 + Buffer.byteLength(reason));
    body.writeUInt16BE(code, 0);
    body.write(reason, 2);
    this.#write(CLOSE, body);
    this.#raw.end();
    // Certains ne raccrochent jamais.
    setTimeout(() => this.#raw.destroy(), 2000).unref();
    this.#gone();
  }

  #gone() {
    if (!this.open) return;
    this.open = false;
    clearInterval(this.#timer);
    this.onClose();
  }

  #write(opcode, body) {
    if (!this.open || !this.#raw.writable) return;
    this.#raw.write(frame(opcode, body));
    if (this.#raw.writableLength > DROWNED) this.#raw.destroy();
  }

  /** Trop bavard : on arrête de lire un moment, le client ralentit tout seul et rien ne se perd. */
  #spend(bytes, messages) {
    const now = performance.now();
    const dt = (now - this.#filled) / 1000;
    this.#filled = now;
    let wait = 0;
    for (const [what, cost] of [['bytes', bytes], ['messages', messages]]) {
      this.#left[what] = Math.min(BURST[what], this.#left[what] + RATE[what] * dt) - cost;
      wait = Math.max(wait, -this.#left[what] / RATE[what]);
    }
    if (wait > 6) return this.close(1008, 'trop de messages');
    if (wait <= 0 || this.#raw.isPaused()) return;
    this.#raw.pause();
    setTimeout(() => {
      this.#heard = performance.now();
      this.#raw.resume();
    }, wait * 1000).unref();
  }

  #read(chunk) {
    // On a raccroché : ce qui arrive encore ne compte plus.
    if (!this.open) return;
    this.#heard = performance.now();
    this.#chunks.push(chunk);
    this.#held += chunk.length;
    // Un gros message arrive en miettes : on ne recolle qu'une fois, quand tout est là.
    if (this.#held < this.#need) return this.#spend(chunk.length, CRUMB);
    let buf = this.#chunks.length > 1 ? Buffer.concat(this.#chunks) : chunk;
    let messages = CRUMB;
    this.#need = 2;
    while (this.open && buf.length >= 2) {
      const [a, b] = buf;
      const [fin, opcode, masked] = [a & 0x80, a & 0x0f, b & 0x80];
      let n = b & 0x7f;
      let head = 2;
      // Un navigateur masque toujours, et n'utilise aucune extension.
      if (a & 0x70 || !masked) return this.close(1002, 'trame invalide');
      const control = opcode >= 8;
      if (control ? !fin || n > 125 || opcode > 10 : opcode > 2) return this.close(1002, 'trame invalide');
      if (n === 126) {
        if (buf.length < (this.#need = 4)) break;
        n = buf.readUInt16BE(2);
        head = 4;
      } else if (n === 127) {
        if (buf.length < (this.#need = 10)) break;
        const big = buf.readBigUInt64BE(2);
        if (big > LARGEST) return this.close(1009, 'message trop gros');
        n = Number(big);
        head = 10;
      }
      const held = this.#parts?.size ?? 0;
      if (!control && held + n > LARGEST) return this.close(1009, 'message trop gros');
      if (buf.length < (this.#need = head + 4 + n)) break;
      const body = Buffer.from(buf.subarray(head + 4, head + 4 + n));
      for (let i = 0; i < n; i++) body[i] ^= buf[head + (i & 3)];
      buf = buf.subarray(head + 4 + n);
      this.#need = 2;
      messages++;
      if (opcode === 9) this.#write(10, body);
      else if (opcode === CLOSE) return this.close(1000);
      else if (!control) this.#piece(opcode, body, !!fin);
    }
    // Une copie : sinon le petit reste garderait en mémoire tout le gros morceau reçu.
    this.#chunks = buf.length ? [Buffer.from(buf)] : [];
    this.#held = buf.length;
    if (this.open) this.#spend(chunk.length, messages);
  }

  #piece(opcode, body, fin) {
    // Une suite sans début, ou un début au milieu d'une suite.
    if ((opcode === 0) !== !!this.#parts) return this.close(1002, 'trame invalide');
    const parts = (this.#parts ??= { opcode, list: [], size: 0 });
    parts.list.push(body);
    parts.size += body.length;
    if (parts.list.length > 1000) return this.close(1009, 'trop de morceaux');
    if (!fin) return;
    this.#parts = null;
    const whole = parts.list.length > 1 ? Buffer.concat(parts.list) : body;
    if (parts.opcode === BINARY) return this.onMessage(whole);
    let text;
    try {
      text = utf8.decode(whole);
    } catch {
      return this.close(1007, 'texte invalide');
    }
    this.onMessage(text);
  }
}
