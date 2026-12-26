// node duels.mjs <port du navigateur> <adresse du jeu> <duels par paire> [onglets] : les duels de duels.js, partagés entre plusieurs onglets.
import { readFileSync } from 'node:fs';
const [, , port, url, times = 6, tabs = 5] = process.argv;
const here = new URL('.', import.meta.url);
const code = ['../photos/plateau.js', '../photos/ecran-scenes.js', 'duels.js'].map((f) => readFileSync(new URL(f, here), 'utf8'));
const MUTE = "for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements','texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','texStorage3D','generateMipmap','blitFramebuffer','clear','bufferData','bufferSubData','readPixels']) WebGL2RenderingContext.prototype[k] = () => {};";
const SIDES = ['chenilles', 'roues', 'pattes'];
const pairs = [1, 2, 3].flatMap((n) => SIDES.flatMap((a, i) => SIDES.slice(i).map((b) => [a + n, b + n]))).concat([['roues1', 'chenilles2'], ['roues2', 'pattes3'], ['roues1', 'chenilles3']]);
const left = pairs.slice();
await Promise.all(Array.from({ length: +tabs }, async () => {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const s = new WebSocket(webSocketDebuggerUrl); await new Promise((r) => (s.onopen = r));
  let id = 0; const wait = new Map();
  s.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result ?? d.error); wait.delete(d.id); };
  const ask = (method, params = {}) => new Promise((r) => { wait.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  await ask('Page.enable'); await ask('Page.addScriptToEvaluateOnNewDocument', { source: MUTE }); await ask('Page.navigate', { url });
  while (!(await run('!!window.jeu').catch(() => false))) await new Promise((r) => setTimeout(r, 300));
  for (const c of code) await run(`${c}\n;1`);
  for (let p; (p = left.shift()); ) console.log((await run(`duels({ pairs: [${JSON.stringify(p)}], times: ${times} })`)).join('\n'));
}));
process.exit(0);
