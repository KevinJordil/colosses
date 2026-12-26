// Les ornières, de près et derrière chaque base.
(() => {
  const { scenes, J, party, run, dress, eye, THREE, V, sunAt } = window.studio;
  for (const base of ['chenilles', 'roues', 'pattes']) scenes[`ornieres_${base}`] = () => {
    party([base, 'roues']);
    run(12);
    const m = J.arena.me.machine;
    const at = m.position.clone();
    J.headTo(J.landmarks.list[2]);
    run(8);
    const back = Math.atan2(at.x - m.position.x, at.z - m.position.z);
    eye(V(m.position.x + Math.sin(back) * 9, m.position.z + Math.cos(back) * 9), 20, back + 0.4, 9, 45);
  };
})();

// Les cheminées de roche, le cratère et le bord du monde.
(() => {
  const { scenes, party, run, eye, V, J } = window.studio;
  const see = (x, z, away, turn, up, fov = 52, look = 4) => () => { party(['roues', 'pattes']); run(0.5); eye(V(x, z, 8), away, turn, up, fov, look); };
  scenes.falaise = see(0, -1330, 140, 0.3, 12);
  scenes.bord = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x * 1.5, p.z * 1.5, 10), 160, Math.atan2(-p.x, -p.z), 14, 50, 8); };
})();

