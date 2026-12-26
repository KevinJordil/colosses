import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import { fallTime, groundAngle, play, pose } from '../src/buildings/fall.ts';

test('la tête du pylône retombe sur la pente, même si le pied est déjà incliné', () => {
  const turn = new Quaternion().setFromEuler(new Euler(0.14, 1.5, -0.18));
  const ground = (x, z) => 13 + x * 0.1 - z * 0.15;
  const foot = new Vector3(8, ground(8, 23), 23);
  for (const yaw of [0, 1.1, 3, 4.5, 5.7]) {
    const axis = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const high = new Vector3(0, 36, 0).applyQuaternion(turn).sub(new Vector3(0, 3, 0));
    const angle = groundAngle(foot, high, axis, ground, 0.8);
    const end = high.clone().applyAxisAngle(axis, angle).add(foot);
    assert.ok(Math.abs(end.y - ground(end.x, end.z) - 0.8) < 0.01);
    assert.ok(angle > 1 && angle < 2.15);
  }
});

test('un fragment accélère, rebondit puis conserve sa pose au sol après une longue pause', () => {
  const from = pose(), to = pose();
  from.p.set(0, 21, 10);
  to.p.set(8, 1, -3);
  to.q.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  const act = { kind: 'drop', from, to, t0: 4, vy: 0, g: 10, heavy: 0.35, long: fallTime(20, 0, 10) };
  assert.equal(play(act, 5, pose()).p.y, 16);
  assert.ok(play(act, 6.17, pose()).p.y > 1);
  for (const stamp of [6.6, 500]) {
    const end = play(act, stamp, pose());
    assert.ok(end.p.distanceTo(to.p) < 1e-8);
    assert.ok(end.q.angleTo(to.q) < 1e-8);
  }
});
