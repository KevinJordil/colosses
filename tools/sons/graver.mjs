// Grave les sons du jeu hors du navigateur, et les mesure. Voir README.md.
// node tools/sons/graver.mjs <dossier de sortie> [nom ou début de nom…]     sans nom : tout, en chronométrant seulement
import { rolldown } from 'rolldown';
import { mkdirSync } from 'node:fs';
import { bands, db, integrated, loudness, partials, picture, shape, writeWav } from './oreille.mjs';

const [, , out, ...names] = process.argv;
mkdirSync(out, { recursive: true });
const root = new URL('../../', import.meta.url).pathname;
const file = `${out}/.jeu-${process.pid}.mjs`;
const bundle = await rolldown({ input: `${root}src/audio/orders.ts`, logLevel: 'silent' });
await bundle.write({ file, format: 'esm' });
const { ORDERS } = await import(file);
(await import('node:fs')).unlinkSync(file);

const cost = {};
let [all, weight] = [0, 0];
for (const { key, cut } of ORDERS) {
  const name = key.replace(/^~/, '').replace(/\d*\.?\d+$/, '');
  if (names.length && !names.some((n) => (n.endsWith('*') ? key.replace('~', '').startsWith(n.slice(0, -1)) : name === n || key === n))) continue;
  const t = performance.now();
  const { data, rate } = cut();
  const ms = performance.now() - t;
  cost[name] = (cost[name] ?? 0) + ms;
  all += ms;
  weight += data.byteLength;
  if (!names.length) continue;
  const { attack, d20, d40, crete } = shape(data, rate);
  const file = `${out}/${key.replace(/[~.]/g, '_')}`;
  writeWav(`${file}.wav`, [data], rate);
  picture(`${file}.png`, data, rate);
  console.log(key.padEnd(18), `${(data.length / rate).toFixed(2)} s à ${rate / 1000}k  ${Math.round(ms)} ms | attaque ${attack.toFixed(1)} ms, −20 dB en ${d20.toFixed(2)} s, −40 en ${d40.toFixed(2)} s | crête ${crete.toFixed(1)}, LUFS max ${Math.max(...loudness([data], rate)).toFixed(1)} | bandes <80 80-250 250-1k 1-4k >4k : ${bands(data, rate).join(' ')} | pics ${partials(data, rate).join(' ')}`);
}
if (!names.length) console.log(Object.entries(cost).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([n, ms]) => `${n} ${Math.round(ms)}`).join(', '));
console.log(`en tout ${(all / 1000).toFixed(2)} s, ${(weight / 1048576).toFixed(1)} Mo`);
