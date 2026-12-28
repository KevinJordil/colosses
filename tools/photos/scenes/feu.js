// Le feu sur les machines : blessée, en flammes, lancée, qui crache le feu, et sa carcasse.
(() => {
  const { J, THREE, scenes, party, run, eye, dress, put, sunAt, KITS } = window.studio;
  /** Le même hasard pour toute la scène : on compare deux feux pareils. */
  const same = (draw) => () => {
    const { random } = Math;
    let a = 1861;
    Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try { return draw(); } finally { Math.random = random; }
  };
  const steps = (s) => { for (let t = 0; t < s; t += 1 / 60) J.step(1 / 60); };
  /** Une machine à cette part de vie, vue de près ou d'où l'on joue. `turn` : par rapport à son avant. */
  const hurt = (kit, share, turn, k = 1, up = 0.25, { burn = 0, drive = 0, extra = 0 } = {}) => same(() => {
    party([KITS[kit].base, 'roues']); run(1);
    const f = J.arena.me; dress(f, KITS[kit]); run(3);
    // Personne ne s'en mêle, le temps de la photo.
    const { truce } = J.combat;
    J.combat.truce = () => true;
    f.hull = f.sturdy * share;
    const m = f.machine, key = (type) => dispatchEvent(new KeyboardEvent(type, { code: 'KeyW', key: 'w', bubbles: true }));
    if (drive) key('keydown');
    for (let t = 0; t < 2.4 + extra; t += 1 / 60) { f.hull = f.sturdy * share; if (burn) J.combat.of(f).burning = 2; J.step(1 / 60); }
    if (drive) key('keyup');
    J.combat.truce = truce;
    const c = m.body.position.clone();
    eye(c.setY(c.y + m.plan.h * 0.35), m.plan.view * k, turn === null ? sunAt() + 0.6 : m.yaw + turn, m.plan.view * k * up, 40);
    return `${J.stage.particles.live.length} bouffées`;
  });
  scenes.feu_quart = hurt('chenilles2', 0.18, 1.35);
  scenes.feu_quart_pres = hurt('chenilles2', 0.18, 1.45, 0.5, 0.12);
  scenes.feu_moitie = hurt('chenilles2', 0.42, 1.35);
  scenes.feu_roues = hurt('roues2', 0.18, 1.7, 0.9);
  scenes.feu_dos = hurt('pattes2', 0.18, 2.5);
  scenes.feu_geant = hurt('chenilles3', 0.18, 1.3);
  scenes.feu_roule = hurt('chenilles2', 0.18, 1.8, 1.1, 0.25, { drive: 1 });
  scenes.feu_brule = hurt('chenilles2', 0.9, 1.35, 1, 0.3, { burn: 1 });
  scenes.feu_loin = hurt('roues2', 0.18, 2.6, 2.4, 0.4);
  for (let i = 0; i < 6; i++) scenes['feu_suite' + i] = hurt('chenilles2', 0.18, 1.45, 0.5, 0.12, { extra: i * 0.08 });
  /** Le lance-flammes sur la machine d'à côté. */
  scenes.feu_jet = same(() => {
    party(['roues', 'chenilles']); run(1);
    const [me, foe] = J.arena.fighters;
    dress(me, KITS.roues2); dress(foe, KITS.chenilles2); run(12);
    const p = me.machine.position;
    const go = () => put(foe, p.x + Math.sin(me.machine.yaw) * (me.machine.plan.l * 0.5 + foe.machine.plan.w * 0.5 + 3), p.z + Math.cos(me.machine.yaw) * (me.machine.plan.l * 0.5 + foe.machine.plan.w * 0.5 + 3), me.machine.yaw + 1.5);
    go(); for (let i = 0; i < 90; i++) { me.hull = me.sturdy; foe.hull = foe.sturdy; J.step(1 / 60); }
    const c = me.machine.body.position.clone().lerp(foe.machine.body.position, 0.5);
    eye(c, me.machine.plan.view * 1.3, me.machine.yaw + 1.6, me.machine.plan.view * 0.3, 42);
  });
  /** Les réacteurs, en plein élan. */
  scenes.feu_reacteur = same(() => {
    party(['roues', 'pattes']); run(1);
    const f = J.arena.me; dress(f, KITS.roues3); run(3);
    const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: '', bubbles: true }));
    key('keydown', 'KeyW'); key('keydown', 'ShiftLeft'); steps(2); key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
    const m = f.machine, c = m.body.position.clone();
    eye(c, m.plan.view * 0.95, m.yaw + 2.3, m.plan.view * 0.2, 42);
    return (m.sprinting ? 'lancée' : 'pas lancée') + ', tuyères ' + ['reacteur', 'avion'].map((id) => [...m.flames(id)].length) + ', foyers ' + J.stage.particles.blaze.list.length;
  });
  /** Les flammes au bout des cheminées, machine saine. */
  scenes.feu_cheminee = same(() => { scenes.chenilles2(); const m = J.arena.me.machine; steps(2.5); const p = new THREE.Vector3(); m.exhausts[0].getWorldPosition(p); eye(p, m.plan.view * 0.6, m.yaw + 1.2, 1, 40); });
  /** Sa carcasse, trois secondes après. */
  scenes.feu_epave = same(() => {
    party(['roues', 'chenilles']); run(1);
    const [me, foe] = J.arena.fighters; dress(foe, KITS.chenilles2); run(2);
    const p = me.machine.position; put(foe, p.x + 34, p.z + 6, 1.2); run(1);
    const at = foe.machine.position.clone(), v = foe.machine.plan.view;
    J.combat.finish(foe, me.id); steps(4);
    eye(at.setY(J.heightAt(at.x, at.z) + 2), v * 1.1, sunAt() + 0.8, v * 0.3, 42);
  });
})();
