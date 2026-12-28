// La lumière dans l'air : à contre-jour, de côté, sous un géant, en pleine tempête, et une machine qui soulève sa poussière.
(() => {
  const { J, THREE, scenes, party, run, eye, dress, put, V, sunAt, KITS } = window.studio;
  const face = Math.PI;
  const alone = (kit, turn, away, up, look = 0, fov = 46) => () => {
    party([kit.base, 'roues']); run(1);
    const me = J.arena.me;
    dress(me, kit); run(3);
    const c = me.machine.body.position, { h, view } = me.machine.plan;
    eye(new THREE.Vector3(c.x, c.y + h * 0.35, c.z), view * away, sunAt() + turn, up, fov, look);
  };
  scenes.rayons_machine = alone(KITS.pattes3, face + 0.22, 1.1, 1);
  scenes.rayons_chenilles = alone(KITS.chenilles3, face - 0.35, 0.95, 2);
  scenes.rayons_jeu = alone(KITS.pattes2, face + 0.45, 1.3, 14);
  scenes.rayons_cote = alone(KITS.pattes3, 1.5, 1.2, 4);
  const under = (family, k, turn) => () => {
    party(['roues', 'pattes']); run(0.5);
    const l = J.landmarks.list.filter((o) => o.family === family && !o.asleep).sort((p, q) => q.size - p.size)[k];
    eye(V(l.at.x, l.at.z, l.tall * 0.3), (l.reach ?? 10) * 1.9, sunAt() + turn, 1.5, 56, l.tall * 0.12);
    return `${l.name} taille ${l.size}`;
  };
  scenes.rayons_geant = under('acier', 0, face + 0.3);
  scenes.rayons_geant2 = under('moteurs', 0, face - 0.4);
  scenes.rayons_geant3 = under('chimie', 0, face + 0.5);
  /** Le soleil juste derrière la roue ou la tour, l'œil dans son ombre. */
  scenes.rayons_roue = () => {
    party(['roues', 'pattes']); run(0.5);
    const l = J.landmarks.list.filter((o) => o.family === 'acier' && !o.asleep).sort((p, q) => q.size - p.size)[0];
    const s = J.sun.position.clone().sub(J.sun.target.position).normalize(), top = V(l.at.x, l.at.z, l.tall * 0.62), away = (l.reach ?? 10) * 1.7;
    const y = top.y - (s.y / Math.hypot(s.x, s.z)) * away;
    eye(top, away, sunAt() + face, y - top.y, 62, -l.tall * 0.1);
  };
  scenes.rayons_pylone = () => { party(['roues', 'pattes']); run(0.5); const t = J.terrain.topples[5], p = t.object.position; eye(V(p.x, p.z, 14), 40, sunAt() + face + 0.25, -6, 50); };
  /** En route, plein gaz, vu de côté : l'ombre de la machine dans sa poussière. */
  scenes.rayons_route = () => {
    party(['chenilles', 'roues']); run(1);
    const me = J.arena.me; dress(me, KITS.chenilles2); run(2);
    J.headTo?.(J.landmarks.list[2]); run(6);
    const c = me.machine.body.position; eye(new THREE.Vector3(c.x, c.y + 4, c.z), me.machine.plan.view * 1.3, sunAt() + 2.4, 5, 46);
  };
  /** La tempête à mi-force, puis pleine, sur deux machines. */
  const storm = (seconds, turn, up) => () => {
    party(['chenilles', 'roues']); run(1);
    const [me, foe] = J.arena.fighters;
    dress(me, KITS.chenilles3); dress(foe, KITS.roues2); run(seconds, 0.1);
    const p = me.machine.position; put(foe, p.x + 30, p.z + 12, 2.4); run(1);
    const c = me.machine.body.position; eye(new THREE.Vector3(c.x, c.y + 5, c.z), me.machine.plan.view * 1.2, sunAt() + turn, up, 46);
  };
  scenes.rayons_vent = storm(103, face + 0.5, 6);
  scenes.rayons_tempete = storm(120, face + 0.6, 6);
  /** De nuit ou presque : le phare et la gueule du four dans la poussière, vus de côté. */
  scenes.rayons_phare = () => {
    scenes.rayons_tempete(); const m = J.arena.me.machine, c = m.body.position, { view } = m.plan;
    eye(new THREE.Vector3(c.x + Math.sin(m.yaw) * view * 0.5, c.y + 2, c.z + Math.cos(m.yaw) * view * 0.5), view * 1.1, m.yaw + 1.9, 5, 52);
  };
  scenes.rayons_tempete_dos = storm(120, 0.7, 10);
})();
