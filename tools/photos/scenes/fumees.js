// Les fumées dans leur propre passe : suites d'images, contre-jour, ombre d'une machine, salle de l'abordage.
(() => {
  const { J, THREE, scenes, party, run, eye, dress, put, V, sunAt, KITS, assault } = window.studio;
  /** Le même hasard pour toute la scène : on compare deux rendus de la même fumée. */
  const same = (draw) => () => {
    const { random } = Math;
    let a = 1861;
    Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try { return draw(); } finally { Math.random = random; }
  };
  const blow = (r, t, turn, away, up, earth) => same(() => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position, at = V(p.x + 60, p.z + 60, earth ? 0.5 : 3);
    J.stage.particles.blast(at, r, earth);
    for (let k = 0; k < t; k += 1 / 60) J.stage.particles.update(1 / 60);
    eye(at.setY(at.y + 3), away, sunAt() + turn, up, 46);
  });
  for (let k = 0; k < 12; k++) scenes['suite' + k] = blow(7, 0.05 + k * 0.1, 1.1, 26, 4, true);
  for (const k of [1, 3, 6, 15, 30, 50]) scenes['contre' + k] = blow(6, k / 10, Math.PI + 0.2, 28, 2, true);
  /** Une machine à l'arrêt, le nez au soleil, dans une bouffée de poussière et de suie : l'ombre doit y entrer, et la tôle ne pas la couper. */
  scenes.nuage = same(() => {
    scenes.chenilles2();
    const m = J.arena.me.machine, c = m.body.position.clone(), q = c.clone(), j = (n) => (Math.random() - 0.5) * n;
    for (let k = 0; k < 2.5; k += 1 / 60) {
      for (let i = 0; i < 2; i++) J.stage.particles.emit(q.set(c.x + j(16), J.heightAt(c.x, c.z) + 0.5, c.z + j(16)), [j(2), 1 + Math.random(), j(2)], { color: i ? '#8a6340' : '#2a211a', size: 0.9, grow: 3, opacity: 0.4, life: 2 });
      J.stage.particles.update(1 / 60);
    }
    eye(c, m.plan.view * 1.3, m.yaw + 1.1, 4, 40);
  });
  /** Pleine course à contre-jour, puis de côté. */
  const dash = (kit, turn, k) => same(() => {
    scenes[kit](); for (let n = 0; n < 200; n++) J.step(1 / 30);
    const m = J.arena.me.machine, key = (type) => dispatchEvent(new KeyboardEvent(type, { code: 'KeyW', key: 'w', bubbles: true }));
    key('keydown'); for (let n = 0; n < 150; n++) J.step(1 / 30); key('keyup');
    const c = m.position.clone(); c.x -= Math.sin(m.yaw) * m.plan.view * 0.3; c.z -= Math.cos(m.yaw) * m.plan.view * 0.3;
    eye(c.setY(m.body.position.y), m.plan.view * k, turn === null ? sunAt() + Math.PI + 0.3 : m.yaw + turn, m.plan.view * 0.14, 44);
    return `${J.stage.particles.live.length} bouffées`;
  });
  scenes.course_contre = dash('roues1', null, 1.2);
  scenes.course_contre2 = dash('chenilles2', null, 1.2);
  scenes.crete = same(() => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position; let best = null, top = 0;
    for (let i = 0; i < 4000; i++) { const x = p.x + (Math.random() - 0.5) * 500, z = p.z + (Math.random() - 0.5) * 500, h = J.heightAt(x, z), d = Math.min(h - J.heightAt(x + 9, z + 5), h - J.heightAt(x - 9, z - 5) + 1) * 2 + h * 0.1; if (d > top) top = d, best = [x, z]; }
    const at = V(best[0], best[1], 1), c = J.camera;
    eye(at, 40, 1.04 + Math.PI / 2, 1, 44, 1);
    const far = c.position.clone(), q = c.quaternion.clone();
    for (let k = 0; k < 90; k++) { J.grains.update(1 / 30, c, 0); J.stage.particles.update(1 / 30); }
    eye(at, 40, 1.04 + Math.PI / 2, 1, 44, 1);
  });
  const mean = (t) => () => { const note = assault(t)(); J.caption(); return note + ' vue ' + J.view; };
  scenes.salle1 = mean(3);
  scenes.salle2 = mean(8);
  scenes.salle_boum = () => { const note = mean(3)(), { salle } = J.assault; salle.fumee.blast(new THREE.Vector3(2, 1.5, -1), 3.1, false); for (let k = 0; k < 16; k++) salle.fumee.update(1 / 60); return note; };
})();
