import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearance, needsStep } from '../src/crew/gait.ts';

test('un mécanicien garde sa semelle en avance et lève le pied en retard', () => {
  for (const scale of [0.5, 1, 2]) {
    for (const angle of [0, Math.PI / 3, Math.PI, -1.83]) {
      const x = Math.sin(angle) * scale, z = Math.cos(angle) * scale;
      const step = (front, side) => needsStep(x * front + z * side, z * front - x * side, x, z, scale, 0.24 * scale, scale);
      assert.equal(step(-0.35, 0), false);
      assert.equal(step(0.28, 0), true);
      assert.equal(step(0, 0.12), true);
      assert.equal(step(0.1, 0.015), false);
    }
  }
});

test('deux mécaniciens se croisent seulement si le pont laisse assez de place', () => {
  assert.equal(clearance(0, 1.5, 0, 1, 0.5), 1);
  assert.equal(clearance(0, 0.4, 0, 1, 0.5), 0);
  assert.equal(clearance(0, 0.4, 0, -1, 0.5), Infinity);
  assert.equal(clearance(0.55, 1, 0, 1, 0.5), Infinity);
  assert.ok(Math.abs(clearance(0.3, 1, 0, 1, 0.5) - 0.6) < 1e-9);
});
