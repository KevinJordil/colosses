// L'écran entier, interface comprise (studio.mjs, lui, ne rend que la 3D). Mêmes scènes : celles de plateau.js, plus celles d'ecran-scenes.js.
// node ecran.mjs <port du navigateur> <dossier de sortie> <scène> [scène…]     L, H : taille de l'écran. DOIGT=1 : comme un écran tactile.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [, , port, out, ...names] = process.argv;
const { FRAIS, DOIGT, Q = 'haute', JS = '' } = process.env;
const [L, H] = [Number(process.env.L ?? 1366), Number(process.env.H ?? 768)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });

const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.startsWith('http'));
if (!page) throw new Error('pas de navigateur sur ce port');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0;
const waiting = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.method === 'Inspector.targetCrashed') { console.log('  ONGLET PLANTÉ'); process.exit(1); }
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
// Un onglet mort (plus de mémoire là-bas) ne dit rien tout seul : on le relance.
const dead = !!(await call('Runtime.enable')).error;
if (dead) console.log('  onglet planté, relancé');
await call('Inspector.enable');
await call('Emulation.setDeviceMetricsOverride', { width: L, height: H, deviceScaleFactor: 1, mobile: false });
if (FRAIS || dead) await call('Page.reload', { ignoreCache: true }), await sleep(1500), await call('Runtime.enable');
for (const t0 = Date.now(); !(await run('!!window.jeu').catch(() => false)); await sleep(500)) if (Date.now() - t0 > 100000) throw new Error('le jeu ne démarre pas');
const more = readdirSync(new URL('./scenes/', import.meta.url)).filter((n) => n.endsWith('.js')).sort().map((n) => `scenes/${n}`);
for (const file of ['plateau.js', ...more, 'ecran-scenes.js']) await run(readFileSync(new URL(`./${file}`, import.meta.url), 'utf8'));
await run(`studio.finger = ${!!DOIGT}`);
for (const name of names.length ? names : await run('Object.keys(studio.ecrans)')) {
  const t = Date.now();
  try {
    const note = await run(`studio.pose(${JSON.stringify(name)}, ${JSON.stringify(Q)})`);
    if (JS) console.log(' ', JSON.stringify(await run(JS)));
    const { result } = await call('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${out}/${name.replace(/[^\w-]+/g, '_')}_${L}.png`, Buffer.from(result.data, 'base64'));
    console.log(name, `${L}×${H}`, ((Date.now() - t) / 1000).toFixed(1) + ' s', note ?? '');
  } catch (e) {
    console.log(name, 'RATÉ', e.message.slice(0, 600));
  }
}
await call('Emulation.clearDeviceMetricsOverride');
process.exit(0);
