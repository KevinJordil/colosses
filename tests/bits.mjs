import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { stripTypeScriptTypes } from 'node:module'; import { test } from 'node:test';
const p = join(mkdtempSync(join(tmpdir(), 'bits-')), 'b.mjs');
writeFileSync(p, stripTypeScriptTypes(readFileSync(new URL('../src/net/bits.ts', import.meta.url), 'utf8')));
const { toBits, fromBits, toSteps, fromSteps } = await import(pathToFileURL(p));
test('listes : aller-retour', () => {
  for (const n of [0, 1, 7, 8, 5000]) {
    const list = [...new Set(Array.from({ length: n }, () => Math.floor(Math.random() * 274576)))].sort((a, b) => a - b);
    const flags = new Uint8Array(274576); for (const i of list) flags[i] = 1;
    const [a, b] = [[], []];
    fromBits(toBits(flags), (i) => a.push(i)); fromSteps(toSteps(list), (i) => b.push(i));
    assert.deepEqual(a, list); assert.deepEqual(b, list);
  }
});
const { toSparse, fromSparse } = await import(pathToFileURL(p));
test('grille presque vide : aller-retour, et court', () => {
  const size = 851968;
  for (const n of [0, 1, 300, 60000]) {
    const flags = new Uint8Array(size);
    // Des traînées, comme en vrai.
    for (let k = 0; k < n; k++) flags[(Math.floor(k / 40) * 9973 + (k % 40)) % size] = 1;
    const want = []; flags.forEach((f, i) => f && want.push(i));
    const got = []; fromSparse(toSparse(flags), (i) => got.push(i));
    assert.deepEqual(got, want);
    assert.ok(toSparse(flags).length < 60000);
  }
});
