// node chiffres.mjs <port du navigateur> <adresse du jeu> <secondes de bagarre> : trois vrais joueurs dans un salon, tous contre tous.
// Pour chacun : ce que son écran annonce avoir pris aux autres, ce que l'ancien calcul de loin annonçait, et ce qu'ils ont vraiment perdu.
const [, , port, url, seconds = 40] = process.argv;
const MUTE = "for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements','texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','texStorage3D','generateMipmap','blitFramebuffer','clear','bufferData','bufferSubData','readPixels']) WebGL2RenderingContext.prototype[k] = () => {};"
  // Construit en mode development, le jeu cherche son serveur sur le port 8080 : ici, c'est celui qui a donné la page.
  + "{ const W = WebSocket; window.WebSocket = class extends W { constructor(u, p) { super(String(u).replace(':8080/', ':' + location.port + '/'), p); } }; }";
const nap = (s) => new Promise((r) => setTimeout(r, s * 1000));
async function page(name, at) {
  const { webSocketDebuggerUrl: ws } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const s = new WebSocket(ws); await new Promise((r) => (s.onopen = r));
  let id = 0; const wait = new Map(), faults = [];
  s.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { wait.get(d.id)?.(d.result ?? d.error); wait.delete(d.id); }
    else if (d.method === 'Runtime.exceptionThrown') faults.push(d.params.exceptionDetails.exception?.description?.slice(0, 400));
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') faults.push(d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
  };
  const ask = (method, params = {}) => new Promise((r) => { wait.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(`${name} : ${r.exceptionDetails.exception?.description}`); return r.result?.value; };
  await ask('Runtime.enable'); await ask('Page.enable'); await ask('Page.addScriptToEvaluateOnNewDocument', { source: MUTE });
  await ask('Page.navigate', { url: at });
  while (!(await run('!!window.jeu').catch(() => false))) await nap(0.4);
  return { name, run, faults };
}
const until = async (p, test, most, what) => { for (let t = 0; t < most; t += 0.5) { if (await p.run(test)) return true; await nap(0.5); } console.log(await p.run(`JSON.stringify({ligne: jeu.online.link?.status, code: jeu.online.link?.code, pourquoi: document.querySelector('#why')?.textContent, corps: document.body.className, salon: jeu.online.room})`), p.faults); console.log(`${p.name} : ${what} n'arrive pas`); process.exit(1); };
const début = Date.now();
const étape = (quoi) => console.log(`[${((Date.now() - début) / 1000).toFixed(0)} s] ${quoi}`);
const a = await page('A', url);
étape('A chargé');
await a.run(`document.querySelector('#friends').click()`);
await until(a, `!!jeu.online.link?.code && !!jeu.online.room`, 20, 'le salon');
const code = await a.run('jeu.online.link.code');
const [b, c] = await Promise.all(['B', 'C'].map((n) => page(n, `${url}#${code}`)));
const all = [a, b, c];
étape('B et C chargés');
for (const p of [b, c]) { await until(p, `!!jeu.online.room`, 20, 'l’entrée dans le salon'); await p.run(`document.querySelector('#start').click()`); }
await nap(1);
await a.run(`document.querySelector('#start').click()`);
await Promise.all(all.map((p) => until(p, `jeu.arena.fighters.length > 2 && !!jeu.arena.me`, 30, 'la partie')));
étape('partie lancée');
await nap(6);
// Tous au même endroit, une machine de taille deux chacun, et on se tape dessus. Personne ne meurt : la vie est remontée par petits bouts, hors du compte.
await Promise.all(all.map((p, i) => p.run(`(() => {
  const J = jeu, { arena, combat } = J, me = arena.me;
  me.evolution.wear({ base: me.base, forms: ['A'], shapes: [], pieces: [['mitrailleuse', 1], ['canon', 1], ['chaudiere', 1]] }); me.machine.rebuild(true); J.stage.changed(me);
  me.machine.land(${[0, 26, 13][i]}, ${[0, 0, 22][i]}, ${[1.57, -1.57, 3.14][i]}); me.hull = me.sturdy;
  window.annonce = {}; window.devine = {}; window.perdu = {}; window.ouverts = 0;
  const add = (o, k, v) => (o[k] = (o[k] ?? 0) + v);
  arena.on('felt', (d) => d.by === me.id && d.who !== me.id && add(annonce, d.who, d.share));
  arena.on('hurt', (d) => { if (d.by === me.id && d.who !== me.id) { const e = combat.board.ledger.last; add(devine, d.who, e.amount / arena.fighter(d.who).sturdy); } });
  arena.on('split', (d) => d.who === me.id && ouverts++);
  const take = combat.take;
  const hear = arena.hear;
  // Ma vraie perte, mesurée sur ma vie elle-même, autour de chaque coup.
  arena.hear = function (type, data, from) { const was = me.hull; const r = hear.call(this, type, data, from); if (type === 'hurt' && data.who === me.id && me.hull < was) add(perdu, data.by, (was - me.hull) / me.sturdy); return r; };
  setInterval(() => { for (const f of arena.fighters) combat.of(f).safe = 0; if (me.hull < me.sturdy * 0.55) me.hull = me.sturdy; const foes = arena.fighters.filter((f) => f !== me); const foe = foes[Math.floor(performance.now() / 6000) % 2]; const m = me.machine, o = foe.machine; m.destination = null; const { near } = combat; const d = 4 + near.bulkOf(m) + near.bulkOf(o); if (Math.hypot(o.position.x - m.position.x, o.position.z - m.position.z) > d + 6) { const w = Math.atan2(m.position.x - o.position.x, m.position.z - o.position.z); m.land(o.position.x + Math.sin(w) * d, o.position.z + Math.cos(w) * d, w + Math.PI); } combat.fists.order(me, Math.random() < 0.4 ? 'lourd' : 'vite'); combat.salvo.of(me).charge = 1; combat.salvo.order(me, 0.8); }, 1500);
  return 1; })()`)));
await nap(+seconds);
await nap(2);
const said = await Promise.all(all.map((p) => p.run(`JSON.stringify({ moi: jeu.arena.me.id, annonce, devine, perdu, ouverts, vus: jeu.arena.fighters.map((f) => [f.id, +(f.hull / f.sturdy).toFixed(2), +jeu.combat.armour.plates(f).toFixed(2)]) })`).then(JSON.parse)));
const pc = (v) => `${(100 * (v ?? 0)).toFixed(0)} %`;
for (const x of said) for (const y of said) if (x !== y) console.log(`${x.moi} tape ${y.moi} : affiché ${pc(x.annonce[y.moi])}, vraiment perdu ${pc(y.perdu[x.moi])}, ancien calcul ${pc(x.devine[y.moi])}`);
console.log('blindages cassés', said.map((x) => x.ouverts).join(' '), '| vie et plaques vues par chacun', JSON.stringify(said.map((x) => x.vus)));
console.log('erreurs', JSON.stringify(all.map((p) => [...new Set(p.faults)])));
process.exit(0);
