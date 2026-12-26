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

// Face au soleil, le sel, les Hautes Dunes, une route de près.
(() => {
  const { scenes, party, run, eye, V, J, sunAt } = window.studio;
  const go = (x, z) => { party(['roues', 'pattes']); run(0.5); const m = J.arena.me.machine; m.land(x, z, 0); J.arena.me.settle(); run(0.1); };
  scenes.soleil = () => { go(150, 560); eye(V(150, 560, 3), 40, sunAt() + Math.PI, 5, 55, 9); };
  scenes.miroir = () => { go(722, 498); eye(V(722, 498), 60, sunAt() + 2.5, 5, 50, 3); };
  scenes.hautes_dunes = () => { go(-686, 621); eye(V(-640, 621, 8), 130, 2.4, 14, 50, 6); };
  scenes.route = () => { go(0, 0); eye(V(30, 8, 0), 26, 1.2, 5, 50, 1); };
  scenes.roche = () => { go(-173, -751); const t = V(-173, -751, 6); eye(t, 20, 1.9, 2, 50, 2); };
  scenes.casse = () => { go(-867, -484); eye(V(-867, -484, 2), 45, 0.8, 8, 50, 2); };
  scenes.cheminees = () => { go(903, -300); eye(V(903, -419, 14), 230, 0.1, 12, 50, 12); };
})();
// Le sol vu de haut, en grand : les rides doivent filer, jamais tourner en rond.
(() => { const { scenes, eye, run, THREE, J } = window.studio; const at = (x, z, away, up) => () => { scenes.soleil(); eye(new THREE.Vector3(x, J.heightAt(x, z), z), away, 0.8, up, 45); }; scenes.rides_large = at(-300, 420, 60, 40); scenes.rides_large2 = at(500, -260, 60, 40); })();
