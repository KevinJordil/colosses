import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cut } from '../src/cut.ts';

test('le centre et les extrémités du rouleau mordent à la même profondeur', () => {
  const edge = cut(20, 1, 0, 0.2, 0);
  assert.ok(edge.touches(9.99, 0.6));
  assert.ok(!edge.touches(0, 4));
  assert.ok(!edge.touches(10.01, 0));
  assert.ok(cut(20, 1, 0, 0.2, 1).touches(19, 0));
});

test('la bande suit le cap et ne saute pas un morceau entre deux images', () => {
  for (const yaw of [0, 0.6, Math.PI / 2, -2.4]) {
    const edge = cut(6, 0.7, yaw, 4, 0);
    const [x, z] = [Math.sin(yaw), Math.cos(yaw)];
    assert.ok(edge.touches(-3.9 * x + 2 * z, -3.9 * z - 2 * x));
    assert.ok(!edge.touches(x, z));
    assert.ok(!edge.touches(-5 * x, -5 * z));
  }
});
