// node a_deux.mjs <port du navigateur> <adresse du jeu> <secondes de jeu> : deux vrais joueurs dans un vrai salon, puis un abordage.
// Dit ce que chaque écran croit savoir ; les deux doivent raconter la même partie.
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
const SEEN = `(() => { const J = jeu; return { t: +J.match.left?.toFixed?.(0), gens: J.arena.fighters.map((f) => ({ nom: f.name, base: f.base, taille: f.evolution.size, coque: +(f.hull / f.sturdy).toFixed(2), x: Math.round(f.machine.position.x), z: Math.round(f.machine.position.z), vivant: f.alive, equipage: J.units.aboard(f).total })), restes: J.landmarks.list.filter((l) => l.state !== 'gone').length, abordages: J.assault.session.bouts.map((b) => ({ moral: b.moral.map(Math.round), prise: b.grip.map((g) => +g.toFixed(2)), fin: b.end?.why ?? null, gagne: b.end?.won ?? null })) }; })()`;
const both = async (when) => { const [x, y] = await Promise.all([a.run(SEEN), b.run(SEEN)]); console.log(`--- ${when}\n  A ${JSON.stringify(x)}\n  B ${JSON.stringify(y)}`); return [x, y]; };

const a = await page('A', url);
await a.run(`document.querySelector('#friends').click()`);
await until(a, `!!jeu.online.link?.code && !!jeu.online.room`, 20, 'le salon');
const code = await a.run('jeu.online.link.code');
const b = await page('B', `${url}#${code}`);
await until(b, `!!jeu.online.room`, 20, 'l’entrée dans le salon');
await b.run(`document.querySelector('#start').click()`); await nap(1);
console.log('salon', code, JSON.stringify(await a.run('jeu.online.room')));
await a.run(`document.querySelector('#start').click()`);
for (const p of [a, b]) await until(p, `jeu.arena.fighters.length > 1 && !!jeu.arena.me`, 30, 'la partie');
await nap(6);
await both('départ');
for (const p of [a, b]) await p.run(`jeu.bots.auto = true; window.fins = []; jeu.arena.on('reddition', (d) => fins.push({ won: d.won, why: d.why })); 1`);
for (let t = 0; t < seconds; t += 20) { await nap(20); await both(`${t + 20} s`); }
// L'abordage : B, à genoux, contre A.
const who = await a.run('jeu.arena.me.id');
await a.run(`jeu.bots.auto = false; for (const k of ['abordeur', 'tireur', 'abordeur', 'mecano']) { jeu.arena.me.purse = 1e6; jeu.units.hire(jeu.arena.me, k); } jeu.arena.me.machine.destination = null; 1`);
await b.run(`(() => { const J = jeu, me = J.arena.me, foe = J.arena.fighters.find((f) => f !== me); J.bots.auto = false; for (const k of ['abordeur', 'tireur', 'mecano']) { me.purse = 1e6; J.units.hire(me, k); } const p = foe.machine.position; me.machine.land(p.x + foe.machine.plan.w + me.machine.plan.w + 5, p.z + 2, foe.machine.yaw); me.settle?.(); me.machine.destination = null; return 1; })()`);
await nap(2);
// Le corps à corps : B charge A de quatre façons, et les deux écrans doivent voir les mêmes gestes, les mêmes dégâts et les mêmes plaques.
for (const p of [a, b]) await p.run(`window.coups = []; for (const f of jeu.arena.fighters) jeu.combat.of(f).safe = 0; jeu.arena.on('rush', (d) => coups.push('élan de ' + d.by + ' sur ' + d.who)); jeu.arena.on('crash', (d) => coups.push((d.fracas ? 'fracas' : 'choc') + ' sur ' + d.who)); jeu.arena.on('parry', (d) => coups.push('paré par ' + d.by)); jeu.arena.on('felt', (d) => ['charge', 'fracas', 'pare'].includes(d.blow) && coups.push(d.blow + ' -' + (100 * d.share).toFixed(1) + ' % à ' + d.who)); 1`);
const plates = (p) => p.run(`jeu.arena.fighters.map((f) => +jeu.combat.armour.plates(f).toFixed(1))`);
// Un clic donné \`left\` secondes avant le contact, tel que ce joueur-là le voit.
const click = (p, left) => p.run(`(() => { const c = jeu.combat.charge, me = jeu.arena.me; const h = setInterval(() => { const r = c.rushing(me) ?? c.incoming(me)?.rush; if (r && r.time - r.t <= ${left}) { clearInterval(h); c.tap(me); coups.push('clic à ' + (r.time - r.t).toFixed(2)); } }, 4); setTimeout(() => clearInterval(h), 15000); return 1; })()`);
for (const [name, fracas, ward] of [['simple', false, false], ['fracas', true, false], ['parée', false, true], ['fracas paré', true, true]]) {
  await a.run(`(() => { const m = jeu.arena.me.machine; m.land(m.position.x, m.position.z, Math.PI / 2); m.speed = 0; return 1; })()`); await nap(1);
  await b.run(`(() => { const { near } = jeu.combat, m = jeu.arena.me.machine, o = jeu.arena.fighters.find((f) => f !== jeu.arena.me).machine; const d = 14 + near.bulkOf(m) + near.bulkOf(o); m.land(o.position.x + d, o.position.z, -Math.PI / 2); m.speed = 0; return 1; })()`);
  await nap(2);
  if (fracas) await click(b, 0.12);
  if (ward) await click(a, 0.12);
  const gone = await b.run(`(() => { const c = jeu.combat.charge, me = jeu.arena.me; const ok = c.press(me); if (ok) setTimeout(() => c.release(me, null), 1100); return ok; })()`);
  for (let i = 0; i < 20 && !(await a.run(`coups.some((c) => c.includes('%'))`)); i++) await nap(1);
  await nap(1.5);
  const apart = (p) => p.run(`(() => { const [x, y] = jeu.arena.fighters; return +jeu.combat.near.gapOf(x.machine, y.machine).toFixed(1); })()`);
  console.log(`charge ${name} :`, gone ? 'partie' : 'refusée', '| A voit', JSON.stringify(await a.run('coups.splice(0)')), '| B voit', JSON.stringify(await b.run('coups.splice(0)')), '| plaques', JSON.stringify([await plates(a), await plates(b)]), '| écart', JSON.stringify([await apart(a), await apart(b)]));
}
await b.run(`(() => { const me = jeu.arena.me; me.hull = me.sturdy * 0.28; jeu.arena.tell('kneel', { who: me.id, by: ${who} }); return 1; })()`);
await nap(1.5);
console.log('ordre :', await a.run(`(() => { const J = jeu, me = J.arena.me; return J.assault.session.order(me, J.arena.fighters.find((f) => f !== me)) || 'accepté'; })()`));
for (let k = 0; k < 7; k++) { await nap(15); const [x] = await both(`abordage, ${(k + 1) * 15} s`); if (k > 1 && !x.abordages.length) break; }
// Le retour : A détruit B, B revient une taille en dessous, puis se venge. Les deux écrans doivent voir le même corps et le même poids.
await b.run(`(() => { const J = jeu, me = J.arena.me, foe = J.arena.fighters.find((f) => f !== me); if (J.assault.session.of(me)) return 0; me.hull = me.sturdy; me.evolution.wear({ base: me.base, forms: ['A', 'B'], shapes: [], pieces: [['mitrailleuse', 1], ...['canon', 'reacteur', 'coffre', 'phare', 'volant', 'chaudiere', 'wagon'].map((p) => [p, 1])] }); me.evolution.level = 9; me.evolution.offers = []; me.weight = 2000; me.machine.rebuild(true); me.feeding.rebase(me.machine); J.stage.changed(me); J.combat.of(me).safe = 0; J.combat.die(me, foe.id, 'obus'); return 1; })()`);
const body = (p) => p.run(`(() => { const f = jeu.arena.fighters.find((f) => f.id !== ${who}); return JSON.stringify([f.alive, f.evolution.size, [...f.evolution.pieces.keys()].sort().join(), Math.round(f.weight)]); })()`);
// Les nouvelles mettent un moment sur une machine chargée : on dit au bout de combien de secondes les deux écrans sont d'accord.
const agree = async () => {
  for (let t = 0; ; t++) {
    const [x, y] = [await body(a), await body(b)];
    if (x === y) return `d'accord après ${t} s : ${x}`;
    if (t > 30) return `PAS D'ACCORD : A voit ${x}, B voit ${y}`;
    await nap(1);
  }
};
for (let i = 0; i < 40 && !(await b.run('jeu.arena.me.alive')); i++) await nap(1);
console.log('retour de B |', await agree());
await a.run(`(() => { const { me, fighters } = jeu.arena; jeu.arena.tell('kneel', { who: me.id, by: fighters.find((f) => f !== me).id }); return 1; })()`);
console.log('vengeance de B |', await agree());
console.log('fins', JSON.stringify([await a.run('fins'), await b.run('fins')]));
console.log('erreurs', JSON.stringify([[...new Set(a.faults)], [...new Set(b.faults)]], null, 1));
process.exit(0);
