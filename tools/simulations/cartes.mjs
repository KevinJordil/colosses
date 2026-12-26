// Vraie souris, vrai clavier : prendre une carte au volant ou au poste de tir (« poste »), sauver une pièce après une destruction (« mort »). Voir cartes.sh.
import { readFileSync } from 'node:fs';
const [, , port, url, moment] = process.argv;
const src = readFileSync(new URL('./a_deux.mjs', import.meta.url), 'utf8');
const MUTE = eval(src.match(/const MUTE = ([\s\S]*?);\nconst nap/)[1]);
const nap = (s) => new Promise((r) => setTimeout(r, s * 1000));
const { webSocketDebuggerUrl: ws } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const s = new WebSocket(ws); await new Promise((r) => (s.onopen = r));
let id = 0; const wait = new Map(), faults = [];
s.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { wait.get(d.id)?.(d.result ?? d.error); wait.delete(d.id); }
  else if (d.method === 'Runtime.exceptionThrown') faults.push(d.params.exceptionDetails.exception?.description?.slice(0, 300));
  else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') faults.push(d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
const ask = (method, params = {}) => new Promise((r) => { wait.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
const run = async (e) => { const r = await ask('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description + '\n' + e); return r.result?.value; };
await ask('Runtime.enable'); await ask('Page.enable'); await ask('Page.addScriptToEvaluateOnNewDocument', { source: MUTE + ';{ const mm = matchMedia.bind(window); window.matchMedia = (q) => /hover: none/.test(q) ? { matches: false, addEventListener() {}, addListener() {} } : mm(q); }' }); await ask('Page.bringToFront'); await ask('Emulation.setFocusEmulationEnabled', { enabled: true });
await ask('Page.navigate', { url });
while (!(await run('!!window.jeu').catch(() => false))) await nap(0.4);
let [mx, my] = [400, 300];
const mouse = (type, x, y, button = 'none', buttons = 0) => ask('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
const click = async (x, y, button = 'left') => { await mouse('mousePressed', x, y, button, button === 'left' ? 1 : 2); await nap(0.05); await mouse('mouseReleased', x, y, button); };
const key = async (code, k, hold = 0.05) => { await ask('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }); await nap(hold); await ask('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) }); };
const st = () => run(`(() => { const m = jeu.arena.me.machine; return { pris: !!document.pointerLockElement, assis: document.body.classList.contains('seated'), menu: document.querySelector('#menu').open, viseur: !document.querySelector('#aim').hidden, v: +m.speed.toFixed(1), but: m.destination ? [Math.round(m.destination.x), Math.round(m.destination.z)] : null, pos: [Math.round(m.position.x), Math.round(m.position.z)], cap: +Math.atan2(jeu.camera.position.x - m.position.x, jeu.camera.position.z - m.position.z).toFixed(2), plaque: document.querySelector('#mode span')?.textContent }; })()`);
const say = async (t) => console.log(t.padEnd(44), JSON.stringify(await st()));
const go = JSON.parse(await run(`(() => { const r = document.querySelector('#go').getBoundingClientRect(); return JSON.stringify([r.x + r.width / 2, r.y + r.height / 2]); })()`));
await click(...go); while (await run(`/choosing|counting/.test(document.body.className)`)) await nap(0.3); if (!(await st()).pris) { await click(400, 200); await nap(0.8); } await say('après « Jouer seul »');

const cards = (sel) => run(`(() => { const J = jeu, e = J.arena.me.evolution; const r = document.querySelector('${sel}'); const b = r && r.getBoundingClientRect(); return JSON.stringify({ souris: document.pointerLockElement ? 'prise' : 'rendue', cartes: !document.querySelector('#offers').hidden, attend: e.waiting, vivant: J.arena.me.alive, centre: b && b.width ? [b.x + b.width / 2, b.y + b.height / 2] : null }); })()`).then(JSON.parse);
const show = async (t, sel) => { const c = await cards(sel); console.log(t.padEnd(40), JSON.stringify(c)); return c; };
const upto = async (test, most = 12) => { for (let t = 0; t < most; t += 0.4) { if (await run(test)) return true; await nap(0.4); } return false; };
await run(`jeu.bots.update = () => {}; jeu.arena.me.evolution.gain(200); 1`); await nap(1);
const OPEN = `!document.querySelector('#offers').hidden`;
const table = async (t) => {
  if (!(await run(OPEN))) await key('Tab', 'Tab'); await upto(OPEN); await nap(2.5);
  const c = await show(t + ' : cartes ouvertes', '#offers > button:nth-of-type(2), #offers .card:nth-of-type(2)');
  if (c.souris === 'rendue' && c.centre) { await mouse('mouseMoved', c.centre[0], c.centre[1]); await nap(0.4); }
  if (c.centre) await click(c.centre[0], c.centre[1]);
  await nap(3); const d = await show(t + ' : après le clic', '#offers .card'); console.log('   =>', d.attend < c.attend ? 'CARTE PRISE' : 'RIEN PRIS');
};
if (moment === 'poste') { await key('KeyF', 'f'); await nap(1.5); await table('au poste de tir'); }
else {
await run(`(() => { const e = jeu.arena.me.evolution; e.gain(900); for (let i = 0; i < 6 && e.waiting; i++) e.choose(0); return 1; })()`); await nap(1);
await run(`(() => { const J = jeu, me = J.arena.me; for (const f of J.arena.fighters) J.combat.of(f).safe = 0; J.combat.die(me, 1, 'choc'); return 1; })()`); await nap(2.5);
const pieces = await run(`jeu.combat.of(jeu.arena.me).choices.length`);
const k = await run(`(() => { const all = [...document.querySelectorAll('button[data-id]')].filter((c) => c.getBoundingClientRect().width); const c = all[1] ?? all[0]; if (!c) return null; const b = c.getBoundingClientRect(); return JSON.stringify([b.x + b.width / 2, b.y + b.height / 2, c.dataset.id]); })()`);
await show('détruit, ' + pieces + ' pièces à sauver', 'button[data-id]');
if (k) { const [x, y, id] = JSON.parse(k); await mouse('mouseMoved', x, y); await click(x, y); await nap(0.8); console.log('   =>', (await run(`jeu.combat.of(jeu.arena.me).choices[0]`)) === id ? 'PIÈCE SAUVÉE' : 'RIEN PRIS'); }
await upto('jeu.arena.me.alive', 14); await nap(2); await show('de retour', '#offers .card');
}
console.log('erreurs', JSON.stringify([...new Set(faults)], null, 1)); process.exit(0);
