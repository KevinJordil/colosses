import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL } from 'node:url'; import { stripTypeScriptTypes } from 'node:module'; import { test } from 'node:test';
const lire = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const rayon = +lire('areas.ts').match(/PLAY_RADIUS = (\d+)/)[1];
const p = join(mkdtempSync(join(tmpdir(), 'storm-')), 'r.mjs');
writeFileSync(p, stripTypeScriptTypes(lire('match/rules.ts').replace(/^import \{ PLAY_RADIUS \}.*$/m, `const PLAY_RADIUS = ${rayon};`)));
const { spareOf, SPARE, TAIL, MIRE, COUNT, closing, momentAt, biteOf, wearAt } = await import(pathToFileURL(p));

test('au calme, le répit reste court', () => {
  assert.equal(spareOf(100, 10, () => 500), SPARE);
  assert.ok(spareOf(1e6, 8, () => 100) <= 75);
});
test('abordé au bord du mur, on a toujours le temps de rentrer', () => {
  for (const minutes of [10, 20]) for (const pace of [8.2, 12.5]) for (const abordage of [45, 94]) {
    const fin = COUNT + minutes * 60, mur = (t) => momentAt(t, minutes).wall;
    for (let pris = fin - closing(minutes); pris < fin - abordage - 20; pris += 5) {
      const part = pris + abordage;
      let loin = mur(pris), t = part, perdu = -spareOf(loin, pace, (s) => mur(part + s)), coque = 1;
      // Trois secondes pour faire demi-tour, puis tout droit vers le centre.
      while (loin > mur(t) && t < fin) {
        t += 0.1; perdu += 0.1;
        if (t - part > 3) loin -= pace * 0.1 * (perdu < 0 ? TAIL : MIRE);
        coque -= biteOf(perdu) * wearAt(momentAt(t, minutes)) * 0.1;
      }
      assert.ok(coque > 0.9, `${minutes} min, ${pace} m/s, abordage de ${abordage} s à ${pris} s : coque ${coque.toFixed(2)}`);
    }
  }
});
