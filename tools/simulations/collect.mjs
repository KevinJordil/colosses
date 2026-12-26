// Distribue les parties à jouer et range les résultats. Usage : node collect.mjs <dossier du jeu> <jobs.json> <sortie.jsonl> <port>
import { createServer } from 'node:http';
import { appendFileSync, readFileSync, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const [root, jobsFile, out, port] = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(jobsFile, 'utf8'));
const seen = new Set(existsSync(out) ? readFileSync(out, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).job.id) : []);
const left = jobs.filter((j) => !seen.has(j.id)); let done = jobs.length - left.length; const t0 = Date.now(); const given = new Map();
// Rien à montrer, donc rien à dessiner : la carte graphique (ou le processeur qui la remplace) reste au repos.
const MUTE = `<script>for (const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements','texImage2D','texSubImage2D','texImage3D','texSubImage3D','texStorage2D','texStorage3D','generateMipmap','blitFramebuffer','clear','bufferData','bufferSubData','readPixels']) WebGL2RenderingContext.prototype[k] = () => {};</script>`;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
createServer((q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  if (path === '/next') { const j = left.shift() ?? [...given.values()].find((g) => Date.now() - g.at > 900e3)?.j ?? null; if (j) given.set(j.id, { j, at: Date.now() }); return r.end(JSON.stringify(j)); }
  if (path === '/done') { const b = []; q.on('data', (c) => b.push(c)); return q.on('end', () => { const s = Buffer.concat(b).toString(); const id = JSON.parse(s).job.id; if (!seen.has(id)) { seen.add(id); appendFileSync(out, s + '\n'); done++; } given.delete(id); if (done % 20 === 0) console.log(done, '/', jobs.length, Math.round((Date.now() - t0) / 1000) + 's'); if (done >= jobs.length) { console.log('FINI'); setTimeout(() => process.exit(), 1500); } r.end(); }); }
  if (path === '/state') return r.end(JSON.stringify({ done, all: jobs.length, running: given.size }));
  if (path === '/run.js') { r.setHeader('content-type', 'text/javascript'); return r.end(readFileSync(new URL('./run.js', import.meta.url))); }
  const file = join(root, normalize(path === '/' || path === '/sim' ? 'index.html' : path));
  try { let body = readFileSync(file); r.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream'); if (file.endsWith('index.html')) body = body.toString().replace('<head>', '<head>' + MUTE).replace('</body>', '<script src="/run.js"></script></body>'); r.end(body); } catch { r.statusCode = 404; r.end(); }
}).listen(Number(port), '127.0.0.1');
