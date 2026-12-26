import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { burial } from '../src/burial.ts';

function instances(x, y, z) {
  const buffer = new THREE.InstancedBufferAttribute(new Float32Array(32), 16);
  new THREE.Matrix4().makeRotationZ(Math.PI / 6).setPosition(x, y, z).toArray(buffer.array, 16);
  return buffer;
}

test('le débris reste rigide, la butte se tasse sur place dans son propre repère', () => {
  const item = instances(100, 7, -42);
  const pile = instances(3, 0.1, -2);
  const original = pile.array.slice();
  const move = burial(item, 1, pile, 1, 0.2, 0.6, 0.25);
  assert.equal(move(0.125), false);
  const m = new THREE.Matrix4().fromArray(item.array, 16);
  assert.ok(Math.abs(m.determinant() - 1) < 1e-6);
  assert.ok(m.elements[13] < 7);
  assert.ok(Math.abs(m.elements[14] + 41.7) < 1e-5);
  assert.deepEqual(pile.array.slice(28), original.slice(28));
  assert.equal(pile.array[21], original[21] / 2);
  assert.deepEqual(pile.array.slice(0, 16), original.slice(0, 16));
  assert.equal(move(0.125), true);
});

test('même trajectoire quel que soit le pas, sans butte ni écriture parasite', () => {
  const pile = instances(3, 0.1, -2);
  function at(steps) {
    const item = instances(1, 2, 3);
    const move = burial(item, 1, pile, -1, -0.5, 0, 0.25);
    for (let i = 0; i < steps; i++) assert.equal(move(0.125 / steps), false);
    assert.equal(move(1), true);
    return item.array;
  }
  assert.deepEqual(at(1), at(12));
  assert.equal(pile.version, 0);
});
