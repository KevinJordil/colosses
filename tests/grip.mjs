import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, Vector3 } from 'three';
import { gripPoint } from '../src/grip.ts';

const wreck = () => {
  const group = new Group();
  const steel = new Mesh(new BoxGeometry(2, 1.5, 2));
  steel.layers.test = () => false; // L'original est dessiné dans le lot de Herd.
  steel.position.y = 0.75;
  const invisible = new Mesh(new BoxGeometry(3, 3, 3));
  invisible.material.visible = false;
  group.add(invisible, steel);
  return group;
};

test('les chaînes mordent en deux points distincts sur la première face visible', () => {
  const group = wreck();
  const from = new Vector3(0, 1, -12);
  const a = gripPoint(group, 1, 1.5, from, -0.35);
  const b = gripPoint(group, 1, 1.5, from, 0.35);
  assert.ok(a.x < 0 && b.x > 0);
  for (const p of [a, b]) assert.ok(Math.abs(p.z + 1) < 1e-6);
});

test('la pince touche le dessus réel et garde son ancrage au changement de repère', () => {
  const group = wreck();
  group.position.set(34, -0.6, 9);
  group.rotation.z = 0.19;
  const pin = gripPoint(group, 1, 1.2, null);
  assert.ok(Math.abs(pin.y - 1.5) < 1e-6);
  group.rotation.set(0.5, 0.2, -0.8);
  group.scale.setScalar(0.35);
  group.position.set(10, 7, -4);
  const onSteel = group.children[1].worldToLocal(group.localToWorld(pin.clone()));
  assert.ok(Math.abs(onSteel.y - 0.75) < 1e-6);
});
