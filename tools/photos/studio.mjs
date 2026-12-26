// Le studio : ouvre le jeu dans un navigateur caché, met une scène en place, et rend l'image exacte du rendu.
// node studio.mjs <port du navigateur> <dossier de sortie> <scène> [scène…]     (voir README.md)
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [, , port, out, ...names] = process.argv;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });

let page;
for (let i = 0; i < 80 && !page; i++) {
  try {
    page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.startsWith('http'));
  } catch {}
  if (!page) await sleep(250);
}
if (!page) throw new Error('pas de navigateur sur ce port');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const waiting = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) return waiting.get(m.id)?.(m);
  if (m.method === 'Runtime.exceptionThrown') console.log('  ERREUR', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 700));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('  console', m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 1500));
};
const call = (method, params = {}) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const run = async (expression) => {
  const { result, error } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (error) throw new Error(error.message);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
await call('Runtime.enable');
if (process.env.FRAIS) await call('Page.reload', { ignoreCache: true }), await sleep(1500);
const t0 = Date.now();
for (;;) {
  if (await run('!!window.jeu').catch(() => false)) break;
  if (Date.now() - t0 > 240000) throw new Error('le jeu ne démarre pas');
  await sleep(500);
}
console.log('jeu prêt', Math.round((Date.now() - t0) / 1000), 's');
await run(readFileSync(new URL('./plateau.js', import.meta.url), 'utf8'));
// Une famille de scènes par fichier : chacun ajoute les siennes sans gêner les autres.
for (const f of readdirSync(new URL('./scenes/', import.meta.url)).filter((n) => n.endsWith('.js')).sort()) await run(readFileSync(new URL(`./scenes/${f}`, import.meta.url), 'utf8'));
const all = names.length ? names : await run('Object.keys(studio.scenes)');
for (const name of all) {
  const t = Date.now();
  try {
    const { png, note } = await run(`studio.take(${JSON.stringify(name)}, ${Number(process.env.L ?? 1280)}, ${Number(process.env.H ?? 720)}, ${JSON.stringify(process.env.Q ?? 'haute')})`);
    writeFileSync(`${out}/${name.replace(/[^\w-]+/g, '_')}.png`, Buffer.from(png.split(',')[1], 'base64'));
    console.log(name, ((Date.now() - t) / 1000).toFixed(1) + ' s', note);
  } catch (e) {
    console.log(name, 'RATÉ', e.message.slice(0, 600));
  }
}
process.exit(0);
