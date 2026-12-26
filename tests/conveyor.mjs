import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Conveyor } from '../src/conveyor.ts';

test('la terre suit le tapis et ressort après la fin du chargement', () => {
  const belt = new Conveyor();
  assert.equal(belt.loaded, false);
  belt.advance(0.25, 1);
  assert.equal(belt.loaded, true);
  assert.equal(belt.at(0.125), 1);
  assert.equal(belt.at(1), 0);
  belt.advance(0.875, 0);
  assert.equal(belt.loaded, true);
  assert.equal(belt.at(0.5), 0);
  assert.equal(belt.at(1), 1);
  belt.advance(0.25, 0);
  assert.equal(belt.loaded, false);
  assert.equal(belt.at(1), 0);
});

test('une même distance donne le même chargement quel que soit le nombre d’images', () => {
  for (const fps of [15, 30, 60, 144]) {
    const belt = new Conveyor();
    for (let i = 0; i < fps; i++) belt.advance(0.5 / fps, 0.75);
    assert.equal(belt.at(0.45), 0.75);
    assert.equal(belt.at(0.55), 0);
    belt.advance(4, 0);
    assert.equal(belt.at(0.45), 0);
    assert.equal(belt.at(1), 0);
  }
});
