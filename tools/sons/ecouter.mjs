// Lance le jeu dans un navigateur caché, joue des scènes et enregistre le son qu'elles font. Voir README.md.
// node ecouter.mjs ouvre <port> <jeu construit>                      reste ouvert
// node ecouter.mjs <port> <dossier de sortie> <scène…>               MUSIQUE=0 ou BRUITS=0 pour n'entendre que l'autre
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { bands, db, integrated, loudness, picture, writeWav } from './oreille.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [, , what, ...rest] = process.argv;
if (what === 'ouvre') await open(Number(rest[0]), rest[1]);
else await listen(Number(what), ...rest);

/** Sert le jeu et garde un navigateur ouvert dessus : le chargement ne se paie qu'une fois. */
async function open(port, game) {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' };
  const server = createServer((req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname;
      let data = readFileSync(join(game, path === '/' ? 'index.html' : path));
      // On n'écoute que : dessiner sans carte graphique prendrait des minutes.
      if (path === '/') data = String(data).replace('<head>', `<head><script>for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'generateMipmap', 'blitFramebuffer']) WebGL2RenderingContext.prototype[k] = () => {};</script>`);
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? (path === '/' ? 'text/html' : 'application/octet-stream') }).end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(port + 1, '127.0.0.1', r));
  const base = '/ms-playwright', dir = readdirSync(base).find((d) => d.startsWith('chromium_headless_shell'));
  const shell = join(base, dir, readdirSync(join(base, dir)).find((d) => d.startsWith('chrome')), 'chrome-headless-shell');
  const chrome = spawn(shell, ['--no-sandbox', `--user-data-dir=/tmp/nav-${port}`, '--mute-audio', '--window-size=320,200', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--js-flags=--max-old-space-size=3500', `--remote-debugging-port=${port}`, `http://127.0.0.1:${port + 1}/`], { stdio: 'ignore' });
  chrome.on('exit', () => process.exit(1));
}

async function listen(port, out, ...names) {
  mkdirSync(out, { recursive: true });
  let page;
  for (let i = 0; i < 100 && !page; i++) {
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((p) => p.type === 'page' && p.url.startsWith('http'))).catch(() => null);
    if (!page) await sleep(200);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const waiting = new Map();
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) return waiting.get(m.id)?.(m);
    if (m.method === 'Runtime.exceptionThrown') console.log('  ERREUR', (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 700));
    if (m.method === 'Runtime.consoleAPICalled' && /error|warn/.test(m.params.type)) console.log('  console', m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 700));
  };
  const call = (method, params = {}) => new Promise((r) => { waiting.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const run = async (expression) => {
    const { result, error } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (error) throw new Error(error.message);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await call('Runtime.enable');
  const t0 = Date.now();
  while (!(await run('!!window.jeu').catch(() => false))) { if (Date.now() - t0 > 200000) throw new Error('le jeu ne démarre pas'); await sleep(400); }
  await run(readFileSync(new URL('./partie.js', import.meta.url), 'utf8'));
  while (!(await run('jeu.sound.bank.full'))) await sleep(300);
  console.log('prêt en', ((Date.now() - t0) / 1000).toFixed(1), 's,', await run('(jeu.sound.bank.weight / 1048576).toFixed(1)'), 'Mo de sons');
  const list = names.length ? names : await run('Object.keys(banc.scenes)');
  for (const name of list) {
    try {
      const { voies, rate, log, note } = await run(`banc.take(${JSON.stringify(name)}, { music: ${process.env.MUSIQUE ?? 0.7}, noise: ${process.env.BRUITS ?? 0.7}, long: ${process.env.LONG ?? 'undefined'} })`);
      const pcm = voies.map((s) => { const b = Buffer.from(s, 'base64'); return Float32Array.from({ length: b.length / 2 }, (_, i) => b.readInt16LE(i * 2) / 32768); });
      const file = `${out}/${name}${process.env.SUFFIXE ?? ''}`;
      writeWav(`${file}.wav`, pcm, rate);
      const mono = pcm[0].map((v, i) => (v + pcm[1][i]) / 2);
      picture(`${file}.png`, mono, rate, { w: 900 });
      writeFileSync(`${file}.txt`, log.map((l) => l.join('  ')).join('\n'));
      let top = 0, hot = 0;
      for (const v of pcm) for (const x of v) { top = Math.max(top, Math.abs(x)); if (Math.abs(x) > 0.6) hot++; }
      const m = loudness(pcm, rate);
      console.log(name.padEnd(14), `moyenne ${integrated(pcm, rate).toFixed(1)} LUFS, instant le plus fort ${Math.max(...m).toFixed(1)}, crête ${db(top).toFixed(1)} dB, points arrondis ${((hot / pcm[0].length / 2) * 100).toFixed(3)} % | bandes ${bands(mono, rate).join(' ')} | ${note}`);
    } catch (e) { console.log(name, 'RATÉ', e.message.slice(0, 700)); }
  }
  process.exit(0);
}
