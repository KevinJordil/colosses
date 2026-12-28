// La qualité automatique et le rythme des images, sur des ordinateurs simulés. node --test tests/quality.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
globalThis.matchMedia = () => ({ matches: false });
const { Quality, guess } = await import('../src/quality.ts');
const { Cadence } = await import('../src/cadence.ts');

/** Ce que chaque cran coûte à la carte, comme dans quality.ts. */
const COST = [5, 3.9, 3, 2.7, 1.8, 1.1, 0.8, 0.65, 0.47];
/** Une partie. `slow` : combien de fois la carte est plus lente que celle des mesures ; `cpu` : millisecondes hors dessin. */
function play({ slow, cpu = 5, hz = 60, card = '', minutes = 5, start, change }) {
  kept.clear();
  if (start !== undefined) kept.set('jeu.qualite', JSON.stringify({ level: 'auto', step: start }));
  const beat = 1000 / hz, moves = [], cadence = new Cadence();
  let now = 1000, ready = 0, drawn = 0, seed = 1;
  const luck = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const q = new Quality(() => moves.push([now / 1000, q.step]), card);
  const late = [];
  while (now < minutes * 60000) {
    // Le navigateur attend la carte, puis le prochain battement.
    now = Math.max(now + beat, Math.ceil(ready / beat - 1e-6) * beat);
    if (!cadence.due(now, q.grade.rate)) continue;
    q.watch(cadence.gap);
    drawn++;
    if (now > 20000) late.push(cadence.gap * 1000);
    ready = now + Math.max(cpu, COST[q.step] * slow * (change?.(now / 1000) ?? 1)) * (0.94 + luck() * 0.12);
  }
  late.sort((a, b) => a - b);
  return { step: q.step, moves, fps: 1000 / late[late.length >> 1], drawn };
}

test('chaque carte commence au bon cran', () => {
  const at = {
    'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)': 7,
    'ANGLE (Intel, Intel(R) HD Graphics 520 (0x00001916) Direct3D11 vs_5_0 ps_5_0, D3D11)': 7,
    'Intel(R) HD Graphics, or similar': 7,
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)': 6,
    'ANGLE (Intel, Intel(R) Arc(TM) 140V GPU (16GB) (0x000064A0) Direct3D11 vs_5_0 ps_5_0, D3D11)': 4,
    'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)': 2,
    'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)': 6,
    'ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics (0x000015D8) Direct3D11 vs_5_0 ps_5_0, D3D11)': 6,
    'ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)': 5,
    'ANGLE (AMD, AMD Radeon RX 6800 XT (0x000073BF) Direct3D11 vs_5_0 ps_5_0, D3D11)': 0,
    'ANGLE (NVIDIA, NVIDIA GeForce MX450 (0x00001F97) Direct3D11 vs_5_0 ps_5_0, D3D11)': 6,
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 2080 Ti (0x00001E07) Direct3D11 vs_5_0 ps_5_0, D3D11)': 0,
    'GeForce GTX 980, or similar': 0,
    'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)': 8,
    'Apple GPU': 3,
    '': 0,
  };
  for (const [name, step] of Object.entries(at)) assert.equal(guess(name), step, name);
  assert.equal(guess('', 4), 3);
  assert.equal(guess('', 8, true), 5);
});

test('une bonne carte reste en haut', () => {
  for (const hz of [60, 75, 144]) assert.equal(play({ slow: 1.5, hz }).moves.length, 0);
});

test('une puce lente et inconnue descend vite, tient quarante images par seconde, et n’oscille pas', () => {
  for (const slow of [12, 18, 26, 34]) {
    const { moves, fps } = play({ slow, minutes: 20 });
    const settled = moves.findIndex(([, step]) => COST[step] * slow < 22);
    assert.ok(moves[settled][0] < 14, `${slow} : ${JSON.stringify(moves.slice(0, 6))}`);
    assert.ok(fps >= 40, `${slow} : ${fps}`);
    assert.ok(moves.filter(([t]) => t > 60).length <= 14, `${slow} : ${moves.length} changements`);
  }
});

test('partie du cran de sa carte, elle n’a presque rien à chercher', () => {
  const { moves, fps } = play({ slow: 26, card: 'Intel(R) UHD Graphics 620' });
  assert.ok(fps >= 40);
  // Un seul saut au début, puis de rares essais plus haut, chacun de deux secondes : un aller, un retour.
  const [early, later] = [moves.filter(([t]) => t < 10), moves.filter(([t]) => t >= 10)];
  assert.ok(early.length <= 1 && later.length <= 4, JSON.stringify(moves));
  for (let i = 0; i + 1 < later.length; i += 2) assert.ok(later[i + 1][0] - later[i][0] < 4, JSON.stringify(moves));
});

test('un coup de chaud passe, et la netteté revient', () => {
  const { step } = play({ slow: 3, minutes: 6, change: (t) => (t > 40 && t < 70 ? 4 : 1) });
  assert.ok(step <= 1, String(step));
});

test('quand le frein est le processeur, on rend la netteté', () => {
  assert.equal(play({ slow: 1, cpu: 40, minutes: 1 }).step, 0);
});

test('un écran rapide ne fait pas travailler la carte pour rien', () => {
  const rate = (hz, most) => { const c = new Cadence(); let n = 0; for (let i = 0; i < hz * 10; i++) if (c.due((i * 1000) / hz, most) && i >= hz * 2) n++; return n / 8; };
  assert.equal(rate(60, 60), 60);
  assert.equal(rate(75, 60), 75);
  assert.equal(rate(59.94, 60) > 59, true);
  assert.ok(Math.abs(rate(144, 60) - 72) < 1);
  assert.ok(Math.abs(rate(120, 60) - 60) < 1);
  assert.ok(Math.abs(rate(240, 120) - 120) < 1);
  assert.ok(Math.abs(rate(144, 120) - 144) < 1);
  assert.ok(Math.abs(rate(60, 30) - 30) < 1);
  assert.ok(rate(60, 5) <= 6);
});
