// La vanne, les deux mains sur le volant.
(() => {
  const { J, scenes, assault, run } = window.studio;
  const atValve = (whose) => () => {
    const note = assault(4.4)();
    const { captain, session } = J.assault, me = J.arena.me, b = session.of(me);
    if (!b || !captain.body) return note + ' SANS CAPITAINE';
    const side = whose === 'his' ? 1 : 0, v = b.valves[side], u = captain.body;
    for (const o of J.units.all) if (o !== u && o.alive) o.life = 1e6;
    Object.assign(u.at, { host: v.host, deck: v.deck, x: v.x + 1.25 * u.tall, y: v.y, z: v.z + 0.1 * u.tall }); u.life = u.full;
    b.grip[side] = whose === 'his' ? 0.4 : 0.95;
    run(0.1);
    const p = J.units.where(v, u.p.clone()); captain.look.yaw = Math.atan2(p.x - u.p.x, p.z - u.p.z); captain.look.pitch = -0.32;
    captain.wish.turn = true; J.step(1 / 60);
    for (let k = 0; k < 160 && captain.wheel; k++) { const w = captain.wheel; if (k > 40 && k < 150 && captain.needle > w.from && captain.needle < w.to && w.since > 0.6) captain.wish.turn = true; J.step(1 / 60); captain.see(J.camera, 1 / 60); }
    J.assault.show?.(J.camera);
    return `${note} volant ${captain.wheel ? 'tenu, ' + captain.wheel.streak + ' tours' : 'lâché'}, ouverture ${b.grip[side].toFixed(2)}`;
  };
  scenes.vanne = atValve('his');
  scenes.vanne_mienne = atValve('mine');
})();
