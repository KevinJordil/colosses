import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three';
import { aim, aimRam, loopAround, steering } from '../src/kinematics.ts';

test('les roues visent le même centre de rotation en marche avant et arrière', () => {
  for (const speed of [-6, 6]) for (const turn of [-0.2, 0.2]) for (const x of [-4, 4]) {
    const angle = steering(speed, turn, x, 7);
    assert.ok(Math.abs(x + 7 / Math.tan(angle) - speed / turn) < 1e-8);
  }
  assert.ok(Math.abs(steering(0.001, 1, 4, 7)) < 0.002);
  assert.ok(Math.abs(steering(-0.001, 1, 4, 7)) < 0.002);
});

test('bras parallèle au repère ou replié sur son ancrage', () => {
  const arm = new Object3D(), base = new Vector3();
  for (const tip of [new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1)]) {
    aim(arm, base, tip, tip);
    assert.ok(Math.abs(arm.quaternion.length() - 1) < 1e-10);
    assert.ok(new Vector3(0, -1, 0).applyQuaternion(arm.quaternion).distanceTo(tip) < 1e-10);
    const before = arm.quaternion.clone();
    aim(arm, base, base);
    assert.ok(before.equals(arm.quaternion));
  }
});

test('le vérin traverse l’axe de sa goupille sans faire un demi-tour', () => {
  const tube = new Object3D(), end = new Object3D(), base = new Vector3(), pin = new Vector3(0, 0, 1);
  for (let i = -100; i <= 100; i++) {
    const tip = new Vector3(0, i / 100, 1);
    const previous = tube.quaternion.clone();
    aimRam(tube, end, base, tip, pin);
    assert.ok(end.position.equals(tip));
    assert.ok(new Vector3(0, -1, 0).applyQuaternion(tube.quaternion).distanceTo(tip.clone().normalize()) < 1e-10);
    assert.ok(new Vector3(0, 1, 0).applyQuaternion(end.quaternion).distanceTo(tip.clone().normalize()) < 1e-10);
    if (i > -100) assert.ok(previous.angleTo(tube.quaternion) < 0.011);
  }
});

test('les patins franchissent les galets et la jonction de boucle sans saut', () => {
  const loop = loopAround([[-8, 3, 2.4], [8, 3, 1.9], [0, 7, 0.9], [0, 1.35, 1]], 40);
  const matrix = new Matrix4(), previous = new Quaternion(), current = new Quaternion();
  const distance = loop.pitch * 40;
  for (let i = -5000; i <= 5000; i++) {
    loop.at(distance * i / 5000, matrix);
    current.setFromRotationMatrix(matrix);
    if (i > -5000) assert.ok(current.angleTo(previous) < 0.02);
    previous.copy(current);
  }
  const first = new Matrix4();
  loop.at(0, first);
  assert.ok(matrix.elements.every((n, i) => Math.abs(n - first.elements[i]) < 1e-10));
});
