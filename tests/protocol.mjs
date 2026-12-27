// Le serveur face à des clients polis, puis tordus. node --test tests/protocol.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { request } from 'node:http';
import { connect } from 'node:net';
import { Duplex } from 'node:stream';
import { after, before, test } from 'node:test';
import { HOLD, Rooms } from '../server/rooms.mjs';
import { Socket } from '../server/socket.mjs';

const PORT = 18080 + Math.floor(Math.random() * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server;
let out = '';
before(async () => {
  server = spawn(process.execPath, ['server/index.mjs'], { env: { ...process.env, PORT, HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stdout.on('data', (d) => (out += d));
  server.stderr.on('data', (d) => (out += d));
  for (let i = 0; i < 50 && !out; i++) await sleep(100);
});
after(() => {
  server.kill();
  assert.ok(!/Error/.test(out), out);
});

let xff = 0;
/** Un client de test : garde tout ce qu'il reçoit. */
async function client(hello = {}, v = 2) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { 'x-forwarded-for': `10.0.0.${(xff = (xff + 1) % 250)}` } });
  ws.binaryType = 'arraybuffer';
  const c = { ws, all: [], bin: [], code: 0, n: 0, run: 0, say: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)) };
  c.get = async (k, ok = () => true, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) {
      const m = c.all.findLast((m) => m.k === k && ok(m));
      if (m) return m;
    }
    throw new Error(`pas reçu : ${k} ; reçu ${c.all.map((m) => m.k)}`);
  };
  c.tell = (...l) => c.say({ k: 'e', run: c.run, n: ++c.n, l });
  c.events = () => c.all.filter((m) => m.k === 'e').flatMap((m) => m.l.map(([t, d]) => [m.f, t, d]));
  ws.onmessage = ({ data }) => (typeof data === 'string' ? c.all.push(JSON.parse(data)) : c.bin.push(Buffer.from(data)));
  ws.onclose = (e) => (c.code = e.code);
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = () => no(new Error('refusé')); });
  c.say({ k: 'hello', v, name: 'Test', base: 'roues', ...hello });
  return c;
}
async function match(n, bots = 0) {
  const host = await client({ name: 'A' });
  const { code } = await host.get('welcome');
  const all = [host];
  for (let i = 1; i < n; i++) {
    all.push(await client({ room: code, name: `J${i}` }));
    await all[i].get('welcome');
  }
  await host.get('room', (r) => r.seats.length === n);
  host.say({ k: 'bots', n: bots });
  await host.get('room', (r) => r.seats.length === n + bots);
  host.say({ k: 'go' });
  for (const c of all) c.run = (await c.get('begin')).run;
  return { code, all };
}
const pose = (...ids) => Buffer.concat([Buffer.from([1, 32, 0, 0, 0, 0]), ...ids.map((id, i) => Buffer.concat([Buffer.from([id, 20 + i]), Buffer.alloc(18 + i)]))]);

test('places, couleurs, pseudos, robots, lancement, même graine', async () => {
  const host = await client({ name: '  Ké\u202Evin\u0000 le   très très long pseudo ' });
  const w = await host.get('welcome');
  assert.match(w.code, /^[A-HJKMNPR-Z]{5}$/);
  const b = await client({ room: w.code.toLowerCase(), name: '' });
  await b.get('welcome');
  let r = await host.get('room', (r) => r.seats.length === 2);
  assert.equal(r.seats[0].name, 'Kévin le très tr');
  assert.equal(r.seats[1].name, 'Joueur 2');
  assert.equal(r.host, 0);
  b.say({ k: 'go' });
  b.say({ k: 'bots', n: 3 });
  b.say({ k: 'set', ready: true, base: 'pattes' });
  r = await host.get('room', (r) => r.seats[1]?.ready);
  assert.equal(r.phase, 'lobby');
  assert.equal(r.seats.length, 2);
  assert.equal(r.seats[1].base, 'pattes');
  host.say({ k: 'bots', n: 99 });
  r = await host.get('room', (r) => r.seats.length === 6);
  host.say({ k: 'go' });
  const [x, y] = [await host.get('begin'), await b.get('begin')];
  assert.equal(x.seed, y.seed);
  assert.deepEqual(x.seats, y.seats);
});

test('mauvais code, mauvaise version, septième joueur', async () => {
  const c = await client({ room: 'ZZZZZ' });
  assert.equal((await c.get('err')).code, 'absent');
  assert.equal((await (await client({}, 99)).get('err')).code, 'old');
  const { code, all } = await match(6);
  const seventh = await client({ room: code });
  assert.equal((await seventh.get('err')).code, 'full');
  assert.equal(all.length, 6);
  // Il prend la place d'un robot, s'il y en a un.
  const m = await match(2, 4);
  const late = await client({ room: m.code, name: 'Tard' });
  await m.all[0].get('world?');
  m.all[0].say({ k: 'world', run: m.all[0].run, last: 0, data: { sand: 'x' } });
  const b = await late.get('begin');
  assert.equal(b.late, true);
  assert.equal(b.seats.length, 6);
  assert.deepEqual(b.world, { sand: 'x' });
  late.say({ k: 'in' });
  const r = await m.all[1].get('room', (r) => r.seats.some((s) => s.name === 'Tard'));
  assert.equal(r.seats.length, 6);
  assert.equal(r.seats.filter((s) => s.bot).length, 3);
});

test('deux qui réclament la même chose : un seul gagnant, le même partout', async () => {
  const { all } = await match(4);
  // Chacun commence par un bout différent : personne ne peut tout rafler en étant le plus rapide.
  for (let i = 0; i < 60; i++) for (const [who, c] of all.entries()) c.tell(['claim', { key: `site:${(i + who * 15) % 60}`, who }]);
  await sleep(400);
  const lists = all.map((c) => c.events().filter(([, t]) => t === 'taken').map(([, , d]) => `${d.key}=${d.who}`));
  assert.equal(lists[0].length, 60);
  for (const l of lists) assert.deepEqual(l, lists[0]);
  assert.ok(new Set(lists[0].map((s) => s.split('=')[1])).size > 1);
});

test('chacun ne parle que pour ses machines', async () => {
  const { all: [a, b, c] } = await match(3, 1);
  const kit = { base: 'roues', forms: [], pieces: [], shapes: [] };
  b.tell(['kit', { who: 0, kit }], ['hurt', { who: 0, by: 2, amount: 9 }], ['taken', { key: 'site:1', who: 1 }], ['gone', { who: 0 }], ['constructor()', {}], ['claim', { key: 'site:1', who: 0 }], ['claim', { key: '<b>', who: 1 }]);
  b.tell(['hurt', { who: 0, by: 1, amount: 5 }], ['kit', { who: 1, kit }]);
  // Le robot est à l'hôte.
  b.tell(['hurt', { who: 0, by: 3, amount: 7 }]);
  a.tell(['hurt', { who: 1, by: 3, amount: 8 }]);
  await sleep(200);
  assert.deepEqual(c.events().map(([f, t, d]) => [f, t, d.amount]), [[1, 'hurt', 5], [1, 'kit', undefined], [0, 'hurt', 8]]);
  b.ws.send(pose(1));
  b.ws.send(pose(0));
  b.ws.send(pose(3));
  a.ws.send(pose(0, 3, 200));
  await sleep(200);
  assert.deepEqual(c.bin.map((p) => p[6]), [1, 0]);
});

test('ordre et totalité, malgré une coupure', async () => {
  const { code, all: [a, b] } = await match(2);
  const { token } = await b.get('welcome');
  for (let i = 0; i < 50; i++) a.tell(['x', { i }]);
  await sleep(100);
  const last = Math.max(...b.all.filter((m) => m.k === 'e').map((m) => m.q));
  b.ws.close();
  for (let i = 50; i < 100; i++) a.tell(['x', { i }]);
  await sleep(200);
  const again = await client({ room: code, token, run: b.run, last });
  assert.equal((await again.get('resume')).heard, 0);
  await sleep(100);
  assert.deepEqual([...b.events(), ...again.events()].map(([, , d]) => d.i), Array.from({ length: 100 }, (_, i) => i));
  assert.equal((await again.get('room')).seats.length, 2);
});

test('l’hôte part : le suivant prend la main sur les robots, avec leur héritage', async () => {
  const { all: [a, b, c] } = await match(3, 2);
  a.say({ k: 'soul', d: { 3: { niveau: 5 }, 1: { triche: 1 } } });
  a.tell(['kit', { who: 3, kit: { base: 'roues', forms: ['A'], pieces: [], shapes: [] } }]);
  await sleep(100);
  a.ws.close();
  const r = await b.get('room', (r) => r.host === 1);
  assert.deepEqual(r.gifts[3].soul, { niveau: 5 });
  assert.deepEqual(r.gifts[3].kit.forms, ['A']);
  assert.deepEqual(Object.keys((await c.get('room', (r) => r.host === 1)).gifts), []);
  b.ws.send(pose(1, 3, 4, 200));
  await sleep(100);
  assert.equal(c.bin.length, 1);
});

test('trames cassées et trop grosses : coupées, et le serveur continue', async () => {
  const raw = (bytes, hello = true) => new Promise((done) => {
    const s = connect(PORT, '127.0.0.1');
    const got = [];
    s.on('data', (d) => got.push(d));
    s.on('close', () => done(Buffer.concat(got)));
    s.on('error', () => {});
    s.write(`GET /ws HTTP/1.1\r\nHost: x\r\nX-Forwarded-For: 10.1.0.${(xff = (xff + 1) % 250)}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\n\r\n`);
    setTimeout(() => { if (hello) s.write(mask(1, Buffer.from('{"k":"hello","v":2}'))); s.write(bytes); }, 50);
  });
  const mask = (op, body, fin = true) => {
    const key = randomBytes(4);
    const head = body.length < 126 ? Buffer.from([(fin ? 128 : 0) | op, 128 | body.length]) : Buffer.from([(fin ? 128 : 0) | op, 254, body.length >> 8, body.length & 255]);
    return Buffer.concat([head, key, body.map((b, i) => b ^ key[i & 3])]);
  };
  // Le code de fermeture est dans les deux derniers octets avant le motif.
  const closed = (buf) => { for (let i = buf.length - 4; i >= 0; i--) if (buf[i] === 0x88 && i + 2 + buf[i + 1] === buf.length) return buf.readUInt16BE(i + 2); return 0; };
  const huge = Buffer.alloc(14, 0);
  huge[0] = 0x82; huge[1] = 0xff; huge.writeBigUInt64BE(10n ** 12n, 2);
  const cases = {
    'sans masque': [Buffer.from([0x81, 2, 65, 65]), 1002],
    'bits réservés': [Buffer.from([0xf1, 0x80, 0, 0, 0, 0]), 1002],
    'opcode inconnu': [mask(5, Buffer.from('a')), 1002],
    'ping trop long': [mask(9, Buffer.alloc(200)), 1002],
    'taille annoncée énorme': [huge, 1009],
    'suite sans début': [mask(0, Buffer.from('a')), 1002],
    'morceaux trop gros au total': [Buffer.concat([mask(2, Buffer.alloc(60000), false), mask(0, Buffer.alloc(60000), false), mask(0, Buffer.alloc(60000), false), mask(0, Buffer.alloc(60000), true)]), 1009],
    'utf-8 invalide': [mask(1, Buffer.from([0xc3, 0x28])), 1007],
    'pas du JSON': [mask(1, Buffer.from('{oups')), 1008],
    'JSON inattendu': [mask(1, Buffer.from('[1]')), 1008],
    'message inconnu': [mask(1, Buffer.from('{"k":"zzz"}')), 1008],
    'position tordue': [mask(2, Buffer.from([1, 2, 3])), 0],
  };
  for (const [name, [bytes, code]] of Object.entries(cases)) if (code) assert.equal(closed(await raw(bytes)), code, name);
  assert.equal(closed(await raw(mask(1, Buffer.from('salut')), false)), 1008, 'sans bonjour');
  // Un bonjour en morceaux, avec un ping au milieu : c'est permis.
  const text = Buffer.from('{"k":"hello","v":2}');
  const reply = await raw(Buffer.concat([mask(1, text.subarray(0, 5), false), mask(9, Buffer.from('p')), mask(0, text.subarray(5)), mask(8, Buffer.alloc(0))]), false);
  assert.ok(reply.includes('"welcome"'));
  await (await client()).get('welcome');
});

test('bavard : ralenti sans rien perdre, puis coupé s’il insiste', async () => {
  const { all: [a, b] } = await match(2);
  for (let i = 0; i < 500; i++) a.tell(['x', { i }]);
  for (let i = 0; i < 60 && b.events().length < 500; i++) await sleep(100);
  assert.deepEqual(b.events().map(([, , d]) => d.i), Array.from({ length: 500 }, (_, i) => i));
  for (let i = 0; i < 60000; i++) a.say('{"k":"t","c":1}');
  // Le serveur lit par à-coups avant de couper : une demi-minute au moins, selon la machine.
  for (let i = 0; i < 600 && !a.code; i++) await sleep(100);
  assert.equal(a.code, 1008);
  assert.equal(b.code, 0);
});

test('fichiers : pas de sortie du dossier, bons en-têtes', async () => {
  const get = (path, method = 'GET') => new Promise((done) => request({ port: PORT, host: '127.0.0.1', path, method }, (r) => { let t = ''; r.on('data', (d) => (t += d)); r.on('end', () => done({ status: r.statusCode, type: r.headers['content-type'], text: t, headers: r.headers })); }).end());
  for (const p of ['/../server/index.mjs', '/..%2fserver%2findex.mjs', '/%2e%2e/package.json', '/....//package.json', '/C:/Windows/win.ini', '/server/index.mjs', '/assets/../../package.json', '/%00', '/..\\package.json']) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get('/%zz')).status, 400);
  assert.equal((await get('/', 'POST')).status, 405);
  assert.equal(JSON.parse((await get('/etat')).text).ok, true);
  const home = await get('/');
  if (home.status === 200) assert.match(home.type, /text\/html/);
});

test('retour au salon, puis nouvelle partie', async () => {
  const { all: [a, b] } = await match(2, 1);
  b.say({ k: 'again' });
  a.say({ k: 'again' });
  await b.get('room', (r) => r.phase === 'lobby' && r.seats.length === 3 && !r.seats[1].ready);
  a.all.length = b.all.length = 0;
  a.say({ k: 'go' });
  a.run = (await a.get('begin')).run;
  assert.equal(a.run, 2);
  // Un vieux message de la partie d'avant est ignoré sans couper la ligne.
  b.say({ k: 'e', run: 1, n: 1, l: [['x', {}]] });
  await sleep(100);
  assert.equal(a.events().length, 0);
  assert.equal(b.code, 0);
});

test('ce qui se passe pendant que le retardataire charge ne se perd pas', async () => {
  const { code, all: [a, b] } = await match(2);
  const late = await client({ room: code, name: 'Lent' });
  await a.get('world?');
  a.say({ k: 'world', run: a.run, last: 0, data: { sand: 1 } });
  const begin = await late.get('begin');
  late.run = begin.run;
  // Sa page construit le désert ; les autres jouent.
  for (let i = 0; i < 30; i++) a.tell(['claim', { key: `site:${i}`, who: 0 }], ['sand', { i }]);
  b.tell(['kit', { who: 1, kit: { base: 'pattes', forms: ['B'] } }]);
  await b.get('e', (m) => m.l.some(([, d]) => d.i === 29));
  await a.get('e', (m) => m.l.some(([t]) => t === 'kit'));
  late.say({ k: 'in' });
  await late.get('room', (r) => r.seats.some((s) => s.name === 'Lent' && s.on));
  a.tell(['sand', { i: 30 }]);
  await late.get('e', (m) => m.l.some(([, d]) => d.i === 30));
  const heard = late.events();
  assert.deepEqual(heard.filter(([, t]) => t === 'sand').map(([, , d]) => d.i), Array.from({ length: 31 }, (_, i) => i));
  assert.deepEqual([...begin.taken.map(([k]) => k), ...heard.filter(([, t]) => t === 'taken').map(([, , d]) => d.key)], Array.from({ length: 30 }, (_, i) => `site:${i}`));
  assert.equal(heard.filter(([, t]) => t === 'kit').length, 1);
  const qs = late.all.filter((m) => m.k === 'e').map((m) => m.q);
  assert.deepEqual(qs, [...qs].sort((x, y) => x - y));
});

test('personne (-1) et le titan (-2) passent, sans rien posséder ; clés à plusieurs « : »', async () => {
  const { all: [a, b, c] } = await match(3);
  b.tell(['cable', { by: 1, who: -2 }], ['aim', { by: 1, who: -1 }], ['choc', { who: 1, by: -2 }], ['rien', { by: -1, who: -1 }]);
  b.tell(['triche', { by: -2, who: 0 }], ['triche', { by: 99 }], ['claim', { key: 'giant:4', who: -2 }], ['claim', { key: 'site:carcasse:1:0', who: 1 }]);
  a.tell(['tir', { by: -2, who: 1 }], ['triche', { by: 2, who: -2 }]);
  await c.get('e', (m) => m.l.some(([t]) => t === 'tir'));
  await sleep(100);
  const heard = c.events();
  assert.deepEqual(heard.filter(([f]) => f === 1).map(([, t]) => t), ['cable', 'aim', 'choc', 'rien', 'taken']);
  assert.deepEqual(heard.filter(([f]) => f === 0).map(([, t]) => t), ['tir']);
  assert.equal(heard.find(([, t]) => t === 'taken')[2].key, 'site:carcasse:1:0');
});

test('détruit, donc sans position : il reste l’hôte et reste connecté', async () => {
  const { all: [a, b] } = await match(2, 1);
  const alive = setInterval(() => b.ws.send(pose(1)), 200);
  const dead = setInterval(() => a.ws.send(Buffer.from([1, 32, 0, 0, 0, 0])), 200);
  await sleep(6500);
  clearInterval(dead);
  assert.equal(b.all.findLast((m) => m.k === 'room').host, 0);
  assert.equal(a.code, 0);
  assert.equal(b.bin.length, 0);
  // Sans même ce signe, la main passe.
  await b.get('room', (r) => r.host === 1, 8000);
  clearInterval(alive);
});

test('évènements fugaces : relayés, vérifiés, jamais rejoués', async () => {
  const { code, all: [a, b] } = await match(2);
  const { token } = await b.get('welcome');
  const f = (c, ...l) => c.say({ k: 'f', run: c.run, l });
  f(a, ['cable', { by: 0, i: 1 }], ['cable', { by: 1, i: 2 }], ['kit', { who: 0, kit: {} }], ['claim', { key: 'x', who: 0 }]);
  const m = await b.get('f');
  assert.deepEqual(m.l, [['cable', { by: 0, i: 1 }]]);
  a.tell(['solide', { by: 0 }]);
  const { q } = await b.get('e');
  b.ws.close();
  await a.get('room', (r) => r.seats[1]?.on === false);
  f(a, ['cable', { by: 0, i: 3 }]);
  a.tell(['solide', { by: 0 }]);
  const again = await client({ room: code, token, run: b.run, last: q });
  await again.get('resume');
  await again.get('e');
  assert.deepEqual(again.events().map(([, t]) => t), ['solide']);
  assert.equal(again.all.some((m) => m.k === 'f'), false);
});

test('un immeuble rongé par un autre : l’hôte le dit, tout le monde l’entend', async () => {
  const { all: [a, b, c] } = await match(3);
  a.tell(['crack', { b: 4, step: 1, by: 1, with: 2, at: 3 }]);
  // Un invité ne parle pas à la place des autres.
  c.tell(['crack', { b: 4, step: 2, by: 1, with: 0, at: 3 }]);
  // Le dernier coup reçu voyage avec la mort.
  b.tell(['down', { who: 1, by: -1, x: 0, z: 0, kit: { base: 'roues' }, cause: 'tempete' }]);
  await a.get('e', (m) => m.l.some(([t]) => t === 'down'));
  await sleep(100);
  assert.deepEqual(b.events().map(([f, t]) => [f, t]), [[0, 'crack']]);
  assert.deepEqual(c.events().map(([f, t, d]) => [f, t, d.cause]), [[0, 'crack', undefined], [1, 'down', 'tempete']]);
});

test('le compte à rebours attend que tout le monde ait construit le désert', async () => {
  const { all: [a, b] } = await match(2);
  const { start, now } = await a.get('begin');
  assert.ok(start - now > 5000);
  a.say({ k: 'in', run: a.run });
  await sleep(300);
  assert.equal(a.all.some((m) => m.k === 'start'), false);
  b.say({ k: 'in', run: b.run });
  const [x, y] = [await a.get('start'), await b.get('start')];
  assert.equal(x.start, y.start);
  assert.ok(x.start < start && x.start > now);
});

test('celui qu’on attendait raccroche : la partie part sans lui', async () => {
  const { all: [a, b] } = await match(2);
  a.say({ k: 'in', run: a.run });
  b.ws.close();
  await a.get('start', undefined, 2000);
});

test('JSON emboîté à l’infini : refusé, et le salon des autres continue', async () => {
  const { all: [a, b] } = await match(2);
  const deep = '['.repeat(20000) + ']'.repeat(20000);
  b.say(`{"k":"soul","d":{"1":${deep}}}`);
  for (let i = 0; i < 40 && !b.code; i++) await sleep(50);
  assert.equal(b.code, 1008);
  const c = await client();
  await c.get('welcome');
  await a.get('room', (r) => r.seats[1].on === false);
});

test('une seule adresse ne prend pas tous les salons', async () => {
  const from = async (ip) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { 'x-forwarded-for': ip } });
    const got = new Promise((r) => { ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.k === 'welcome' || m.k === 'err') r(m.k); }; ws.onerror = () => r('refusé'); ws.onclose = () => r('coupé'); });
    ws.onopen = () => ws.send(JSON.stringify({ k: 'hello', v: 2, name: 'x', base: 'roues' }));
    return [await got, ws];
  };
  // La même maison en IPv6, avec une adresse différente à chaque fois.
  const all = [];
  for (let i = 0; i < 24; i++) all.push(await from(`2001:db8:1:2::${(i + 1).toString(16)}`));
  const kinds = all.map(([k]) => k);
  assert.equal(kinds.filter((k) => k === 'welcome').length, 20, kinds.join());
  const [other, ws] = await from('2001:db8:1:3::1');
  assert.equal(other, 'welcome');
  for (const [, w] of all) w.close();
  ws.close();
});

test('au retour, on apprend qui est l’hôte avant d’entendre ce qu’on a manqué', async () => {
  const { code, all: [a, b] } = await match(2, 1);
  const { token } = await a.get('welcome');
  a.ws.close();
  await b.get('room', (r) => r.host === 1);
  b.tell(['kit', { who: 2, kit: { base: 'roues', forms: ['A'] } }]);
  await sleep(100);
  const again = await client({ room: code, token, run: a.run, last: 0 });
  await again.get('e');
  const order = again.all.map((m) => m.k);
  assert.ok(order.indexOf('resume') < order.indexOf('e'));
  assert.equal(again.all.find((m) => m.k === 'resume').host, 1);
});

test('celui qui ne lit rien est coupé, sans gêner les autres', { timeout: 60000 }, async () => {
  const { code, all: [a, b] } = await match(2);
  const { token } = await b.get('welcome');
  b.ws.close();
  await a.get('room', (r) => r.seats[1]?.on === false);
  a.all = a.all.filter((m) => m.k !== 'room');
  // Il reprend sa place, puis ne vide plus jamais sa ligne.
  const s = connect(PORT, '127.0.0.1');
  let gone = false;
  s.on('error', () => {});
  s.on('close', () => (gone = true));
  s.write(`GET /ws HTTP/1.1\r\nHost: x\r\nX-Forwarded-For: 10.2.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${randomBytes(16).toString('base64')}\r\n\r\n`);
  await sleep(100);
  const hello = Buffer.from(JSON.stringify({ k: 'hello', v: 2, name: 'x', base: 'roues', room: code, token, run: b.run, last: 0 }));
  const key = randomBytes(4);
  s.write(Buffer.concat([Buffer.from([0x81, 254, hello.length >> 8, hello.length & 255]), key, hello.map((x, i) => x ^ key[i & 3])]));
  await a.get('room', (r) => r.seats[1]?.on === true);
  s.pause();
  a.all = a.all.filter((m) => m.k !== 'room');
  const from = Date.now();
  const fat = 'x'.repeat(50000);
  const talk = setInterval(() => a.tell(['x', { fat }]), 900);
  await a.get('room', (r) => r.seats[1]?.on === false, 45000);
  clearInterval(talk);
  // Pas tout de suite : une ligne lente a le droit de se vider.
  assert.ok(Date.now() - from > 2000);
  assert.equal(a.code, 0);
  s.destroy();
});

test('l’hôte ne confie que des machines : le géant n’a pas de place à table', async () => {
  const { all: [a, b] } = await match(2, 1);
  a.say({ k: 'soul', d: { 200: { niveau: 1 }, 99: {}, constructor: {}, 2: { niveau: 4 } } });
  a.say({ k: 't', c: 7 });
  await a.get('t', (m) => m.c === 7);
  a.ws.close();
  assert.deepEqual((await b.get('room', (r) => r.host === 1)).gifts[2].soul, { niveau: 4 });
});

test('la fin, le titan et les murs qui cèdent : l’hôte seul le dit', async () => {
  const { all: [a, b, c] } = await match(3);
  const desert = [['over', { result: { rank: [], awards: [] } }], ['titan', { panic: 1 }], ['sirene', { boons: [[0, 1.13], [1, 1]] }], ['crack', { b: 1, step: 1, by: 1, with: -1, at: 3, x: 0, z: 0 }], ['again', { seed: 1 }]];
  b.tell(...desert, ['fin', { by: 1 }]);
  await c.get('e', (m) => m.l.some(([t]) => t === 'fin'));
  a.tell(...desert);
  await c.get('e', (m) => m.f === 0);
  assert.deepEqual(c.events().map(([f, t]) => [f, t]), [[1, 'fin'], [0, 'over'], [0, 'titan'], [0, 'sirene'], [0, 'crack']]);
});

test('ce qui arrive à une machine, c’est celui qui la conduit qui le dit', async () => {
  const { all: [a, b, c] } = await match(3);
  b.tell(['kneel', { who: 0, by: 1 }], ['broken', { who: 0, by: 1, what: 'train', seconds: 5 }], ['kneel', { who: 1, by: 0 }], ['hurt', { who: 0, by: 1, amount: 3, at: [0, 1, 0] }]);
  await a.get('e');
  await c.get('e');
  assert.deepEqual(c.events().map(([, t, d]) => [t, d.who]), [['kneel', 1], ['hurt', 0]]);
});

test('un nombre est un nombre, un corps a une taille raisonnable', async () => {
  const { all: [, b, c] } = await match(3);
  const blow = { who: 0, by: 1, amount: 3, at: [0, 1, 0] };
  const kit = { base: 'roues', forms: [], pieces: [['mitrailleuse', 1]], shapes: [] };
  b.tell(['hurt', { ...blow, amount: '3' }], ['hurt', { ...blow, amount: {} }], ['hurt', { ...blow, at: [0, null, 0] }], ['shove', { who: 0, by: 1, x: 'a', z: 0, up: 0 }]);
  b.say(`{"k":"e","run":${b.run},"n":${++b.n},"l":[["hurt",{"who":0,"by":1,"amount":1e999}],["hurt",null],["kneel",5]]}`);
  b.tell(['kit', { who: 1, kit: { ...kit, more: 'x'.repeat(9000) } }], ['kit', { who: 1, kit }], ['hurt', blow]);
  await c.get('e', (m) => m.l.some(([t]) => t === 'hurt'));
  assert.deepEqual(c.events().map(([, t, d]) => [t, d]), [['kit', { who: 1, kit }], ['hurt', blow]]);
});

test('une place promise à un nouveau venu ne se conduit pas à deux', () => {
  const clock = performance.now;
  const rooms = new Rooms();
  try {
    const line = () => ({ said: [], open: true, send(m) { this.said.push(JSON.parse(m)); }, glimpse() {}, close() { this.open = false; this.onClose(); }, onClose() {} });
    const enter = (hello) => { const socket = line(); return { socket, ...rooms.enter(socket, { v: 2, ...hello }) }; };
    const host = enter({});
    const { room } = host;
    const all = [host, ...Array.from({ length: 5 }, () => enter({ room: room.code }))];
    room.hear(host.seat, '{"k":"go"}');
    const { token } = all[5].seat;
    all[5].socket.close();
    performance.now = () => clock.call(performance) + HOLD + 100;
    room.tick();
    const late = enter({ room: room.code });
    assert.equal(late.seat.id, 5);
    // L'ancien revient trop tard : il n'y a plus de place.
    assert.equal(enter({ room: room.code, token }).seat, undefined);
    // Le nouveau renonce : la place est de nouveau à lui.
    late.socket.close();
    assert.equal(enter({ room: room.code, token }).seat, all[5].seat);
  } finally {
    performance.now = clock;
    rooms.close();
  }
});

test('un message que le serveur rate coupe sa ligne, et n’est lu qu’une fois', async (t) => {
  const said = t.mock.method(console, 'error', () => {});
  const raw = Object.assign(new Duplex({ read() {}, write: (_chunk, _how, done) => done() }), { setNoDelay() {}, setTimeout() {} });
  const socket = new Socket(raw);
  let read = 0;
  socket.onMessage = () => { read++; throw new Error('raté'); };
  const frame = Buffer.from([0x81, 0x82, 0, 0, 0, 0, 104, 105]);
  for (let i = 0; i < 5; i++) raw.emit('data', frame);
  assert.deepEqual([read, socket.open, said.mock.callCount()], [1, false, 1]);
  raw.destroy();
});
