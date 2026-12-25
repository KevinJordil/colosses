// Le serveur du jeu : il donne les fichiers de dist/ et relie les joueurs. Rien à installer, Node suffit.
//   node server/index.mjs            (réglages : PORT, HOST, DIST, PROXY)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Rooms } from './rooms.mjs';
import { refuse, shake } from './socket.mjs';

const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '0.0.0.0';
const DIST = process.env.DIST ?? fileURLToPath(new URL('../dist/', import.meta.url));
/** PROXY=1 : on n'arrive ici que par un proxy, même s'il est sur une autre machine ou dans un autre conteneur. */
const PROXY = /^(1|true|oui)$/i.test(process.env.PROXY ?? '');
/** Connexions en tout, par adresse, et tentatives par minute et par adresse. */
const CROWD = { all: 800, each: 24, tries: 60 };

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const ARMOUR = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; media-src 'self' data: blob:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'",
};

/** Tout dist/ est lu une fois au démarrage : aucune demande ne touche au disque, donc aucun chemin à piéger. */
function shelve(root) {
  const shelf = new Map();
  if (!existsSync(root)) return shelf;
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const url = `/${relative(root, path).split(sep).join('/')}`;
    const body = readFileSync(path);
    const type = TYPES[extname(path)] ?? 'application/octet-stream';
    const zipped = /text|json|svg|javascript|wasm/.test(type) ? gzipSync(body) : null;
    // Vite met une empreinte dans le nom : ces fichiers ne changent jamais.
    shelf.set(url, { body, zipped, type, cache: url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
  }
  return shelf;
}
const shelf = shelve(DIST);
const rooms = new Rooms();

const server = createServer((req, res) => {
  const { method, url } = req;
  const reply = (status, headers, body) => {
    res.writeHead(status, { ...ARMOUR, ...headers });
    res.end(method === 'HEAD' ? undefined : body);
  };
  if (method !== 'GET' && method !== 'HEAD') return reply(405, { Allow: 'GET, HEAD' });
  let path;
  try {
    path = decodeURIComponent(url.split('?')[0]);
  } catch {
    return reply(400, {});
  }
  if (path === '/etat') return reply(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, JSON.stringify({ ok: true, salons: rooms.count, joueurs: rooms.players }));
  const file = shelf.get(path.endsWith('/') ? `${path}index.html` : path);
  if (!file) return reply(404, { 'Content-Type': 'text/plain; charset=utf-8' }, shelf.size ? 'Introuvable' : 'Le jeu n’est pas construit : lance « npm run build », puis redémarre le serveur.');
  const zip = file.zipped && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
  const body = zip ? file.zipped : file.body;
  reply(200, { 'Content-Type': file.type, 'Content-Length': body.length, 'Cache-Control': file.cache, Vary: 'Accept-Encoding', ...(zip && { 'Content-Encoding': 'gzip' }) }, body);
});
server.headersTimeout = 10_000;
server.requestTimeout = 20_000;
// Une ligne qui ne dit et ne lit plus rien ; les parties, elles, ont leur propre veille (socket.mjs).
server.timeout = 60_000;
server.maxConnections = 2 * CROWD.all;

/** Combien de lignes par adresse, en mémoire seulement : rien n'est écrit nulle part. */
const callers = new Map();
let lines = 0;
setInterval(() => {
  for (const [who, c] of callers) c.lines ? (c.tries = 0) : callers.delete(who);
}, 60_000).unref();
/** Une maison en IPv6 a des milliards d'adresses, qui commencent toutes pareil : on ne garde que ce début. */
function house(address) {
  const ip = address.replace(/^::ffff:(?=\d+\.)/i, '').slice(0, 64);
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::').map((part) => part.split(':').filter(Boolean));
  const all = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return all.slice(0, 4).join(':').toLowerCase();
}
function callerOf(req) {
  const near = req.socket.remoteAddress ?? '';
  // Derrière un proxy, la vraie adresse est la dernière qu'il a ajoutée. Sans PROXY=1, on ne le croit que s'il est sur cette machine.
  const local = PROXY || /^(::1|(::ffff:)?127\.)/.test(near);
  return house((local && String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || near);
}

server.on('upgrade', (req, raw, head) => {
  raw.on('error', () => raw.destroy());
  if (!req.url.split('?')[0].endsWith('/ws')) return refuse(raw, '404 Not Found');
  const who = callerOf(req);
  const caller = callers.get(who) ?? { lines: 0, tries: 0 };
  callers.set(who, caller);
  if (lines >= CROWD.all || caller.lines >= CROWD.each || ++caller.tries > CROWD.tries) return refuse(raw, '429 Too Many Requests');
  const socket = shake(req, raw);
  if (!socket) return;
  // Ce qu'il a envoyé sans attendre la réponse.
  if (head.length) raw.unshift(head);
  caller.lines++;
  lines++;
  raw.once('close', () => {
    caller.lines--;
    lines--;
  });
  // Celui qui se connecte sans rien dire ne garde pas la ligne.
  const mute = setTimeout(() => socket.close(1008, 'muet'), 8000);
  socket.onMessage = (message) => {
    clearTimeout(mute);
    let hello;
    try {
      hello = JSON.parse(message);
    } catch {}
    if (typeof message !== 'string' || hello?.k !== 'hello') return socket.close(1008, 'message invalide');
    const place = rooms.enter(socket, hello, who);
    // Mauvais code ou salon plein : on le lui a dit, on raccroche.
    if (!place) return socket.close(1000);
    socket.onMessage = (m) => {
      if (!place.room.hear(place.seat, m)) socket.close(1008, 'message invalide');
    };
  };
});

server.listen(PORT, HOST, () => {
  console.log(`Colosses : http://localhost:${PORT}`);
  // Dans un conteneur, ces adresses ne mènent nulle part.
  if (HOST === '0.0.0.0' && !existsSync('/.dockerenv')) for (const list of Object.values(networkInterfaces())) for (const { family, internal, address } of list) if (family === 'IPv4' && !internal) console.log(`Sur le même wifi : http://${address}:${PORT}`);
  if (!shelf.size) console.log('dist/ est vide : lance « npm run build » puis redémarre.');
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Le port ${PORT} est déjà pris. Choisis-en un autre : PORT=8081 node server/index.mjs` : e.message);
  process.exit(1);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  rooms.close();
  server.close();
  setTimeout(() => process.exit(0), 300);
});
// Un message tordu ne doit jamais faire tomber la partie des autres.
process.on('uncaughtException', (e) => console.error(e));
