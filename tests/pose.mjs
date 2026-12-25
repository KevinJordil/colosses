// L'aller-retour des positions, avec la table du jeu puis avec quatre champs rares de plus. node --test tests/pose.mjs
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
const source = readFileSync(new URL('../src/net/pose.ts', import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'pose-'));
const load = async (name, text) => { const p = join(dir, `${name}.mjs`); writeFileSync(p, stripTypeScriptTypes(text)); return import(pathToFileURL(p)); };
const now = await load('now', source);
const more = await load('more', source.replace("  hull: ['u16'", "  extend: ['i16', 1000, 'rare'],\n  lean: ['i16', 1000, 'rare'],\n  tilt: ['i16', 1000, 'rare'],\n  tuck: ['i16', 1000, 'rare'],\n  hull: ['u16'"));
const still = { x: -312.4, z: 88.02, yaw: -3.1, speed: 9.5, turn: -0.4, air: 0, crouch: 0, sinking: 0, stretch: 0, inhale: 0, bounty: 0, hull: 0.75, purse: 1234.5, weight: 99999.9, lifting: false, buried: false, sprinting: true, grinding: false };
const busy = { ...still, air: -6.5, crouch: 0.3, sinking: -0.5, stretch: 1.2, inhale: 0.8, bounty: 0.4, buried: true, grinding: true };
const near = (got, want) => { for (const k in want) typeof want[k] === 'boolean' ? assert.equal(got[k], want[k], k) : assert.ok(Math.abs(got[k] - want[k]) <= 0.06, `${k} ${got[k]} ${want[k]}`); };
const size = (m, p) => m.pack(0, [{ id: 0, pose: p }]).length - 6;
test('au repos court, en action complet, plusieurs de suite, manquants à zéro', () => {
  const g = now.unpack(now.pack(12.345, [{ id: 0, pose: still }, { id: 3, pose: busy }, { id: 200, pose: { x: 1, z: 2, yaw: 0, speed: 0, turn: 0 } }]).buffer);
  assert.equal(g.at, 12.345);
  assert.deepEqual(g.crowd.map((c) => c.id), [0, 3, 200]);
  near(g.crowd[0].pose, still); near(g.crowd[1].pose, busy);
  assert.equal(g.crowd[2].pose.air, 0); assert.equal(g.crowd[2].pose.buried, false);
  console.log(`une machine : ${size(now, still)} octets au repos, ${size(now, busy)} en action`);
});
test('quatre lignes de plus dans la table suffisent, et ne coûtent rien à zéro', () => {
  const jump = { ...busy, extend: 0.5, lean: -0.25, tilt: 0, tuck: 1 };
  near(more.unpack(more.pack(1, [{ id: 1, pose: jump }]).buffer).crowd[0].pose, jump);
  assert.equal(size(more, { ...still, extend: 0, lean: 0, tilt: 0, tuck: 0 }), size(now, still));
  assert.equal(size(more, jump), size(now, busy) + 6);
  // Une page restée sur l'ancienne version ignore, sans se tromper.
  assert.equal(now.unpack(more.pack(1, [{ id: 1, pose: jump }]).buffer), null);
});
test('abîmé : rien, jamais une exception', () => {
  const good = now.pack(1, [{ id: 1, pose: busy }]);
  for (let n = 0; n < good.length; n++) { const g = now.unpack(good.slice(0, n).buffer); assert.ok(g === null || g.crowd.length === 0); }
  for (let i = 0; i < 20000; i++) { const b = good.slice(); for (let k = 0; k < 3; k++) b[2 + Math.floor(Math.random() * (b.length - 2))] = Math.random() * 256; now.unpack(b.buffer); }
  near(now.unpack(now.pack(1, [{ id: 1, pose: { ...still, x: NaN, speed: Infinity } }]).buffer).crowd[0].pose, { x: 0 });
});
