// node abordages.mjs <port du navigateur> <adresse du jeu> <sortie.jsonl> <secondes> <pages> '<cas en JSON>'
import { appendFileSync, readFileSync } from 'node:fs';
const [, , port, url, out, seconds, pages, cases] = process.argv;
const MUTE = "for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements','texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','texStorage3D','generateMipmap','blitFramebuffer','clear','bufferData','bufferSubData','readPixels']) WebGL2RenderingContext.prototype[k] = () => {};";
const list = JSON.parse(cases);
const until = Date.now() + seconds * 1000;
let n = 0;
async function page() {
  const { webSocketDebuggerUrl: ws } = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const s = new WebSocket(ws); await new Promise((r) => (s.onopen = r));
  let id = 0; const wait = new Map();
  s.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d.result ?? d.error); wait.delete(d.id); };
  const ask = (method, params = {}) => new Promise((r) => { wait.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
  await ask('Page.enable'); await ask('Page.addScriptToEvaluateOnNewDocument', { source: MUTE });
  await ask('Page.navigate', { url });
  while (!(await run('!!window.jeu').catch(() => false))) await new Promise((r) => setTimeout(r, 400));
  await run(readFileSync(new URL('./abordages.js', import.meta.url), 'utf8'));
  while (Date.now() < until) {
    const c = list[n++ % list.length];
    try { appendFileSync(out, JSON.stringify({ cas: c.nom, ...(await run(`bout(${JSON.stringify(c)})`)) }) + '\n'); } catch (e) { console.log('raté', c.nom, String(e).slice(0, 300)); }
  }
  s.close();
}
await Promise.all(Array.from({ length: +pages }, page));
