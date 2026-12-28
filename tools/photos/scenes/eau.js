// L'eau du Miroir : le ciel, les machines et les géants s'y renversent (src/mirror.ts).
(() => {
  const { scenes, party, run, eye, dress, put, V, J, THREE, sunAt } = window.studio;
  const CENTRE = [722, 498];
  const kit = { forms: ['A', 'B'], pieces: ['canon', 'donjon', 'wagon', 'pics', 'chaudiere'], shapes: ['machoires'] };
  /** Une grosse machine sur le lac. */
  const stand = (x, z, yaw = 0, base = 'chenilles') => {
    party([base, 'pattes', 'roues']);
    // Pendant le compte à rebours, personne ne bouge.
    for (let i = 0; i < 40 && J.match.now.phase === 'compte'; i++) run(0.25);
    const f = J.arena.me;
    dress(f, kit);
    run(6);
    put(f, x, z, yaw);
    run(1.5);
    return f.machine;
  };
  const machine = (away, turn, up, fov, look, yaw = 0.4) => () => { const m = stand(...CENTRE, yaw); const p = m.position; eye(V(p.x, p.z, 4), away, sunAt() + turn, up, fov, look); };
  /** Une machine arrêtée au bord de l'eau, dos au soleil, puis à contre-jour. */
  scenes.eau_machine = machine(60, 0.9, 3, 45, 3);
  scenes.eau_contrejour = machine(70, Math.PI + 0.35, 4, 45, 4);
  scenes.eau_pres = machine(34, 1.2, 1.2, 50, 1);
  /** De haut, comme on joue de loin. */
  scenes.eau_haut = machine(90, 2.4, 60, 50, 0);
  /** Elle roule dedans. */
  scenes.eau_roule = () => {
    const m = stand(CENTRE[0] - 60, CENTRE[1] + 90, Math.PI / 2, 'roues');
    m.destination = new THREE.Vector3(CENTRE[0] + 200, 0, CENTRE[1] + 90);
    run(7);
    const p = m.position;
    eye(V(p.x, p.z, 3), 58, m.yaw + 2.5, 9, 48, 0);
  };
  /** Les ronds et les rides, de près : sept images à la suite, `eau_suite0` à `eau_suite6`. */
  for (let k = 0; k < 7; k++) scenes[`eau_suite${k}`] = () => { if (!k) scenes.eau_roule(); else run(0.1); };
  /** En pleine eau, au ras : les ronds autour des roues, et le sillage. */
  scenes.eau_ronds = () => {
    const m = stand(490, 560, Math.PI / 2, 'roues');
    m.destination = new THREE.Vector3(700, 0, 560);
    run(2.5);
    // Les remous se comptent d'une image à l'autre : on dessine en roulant.
    for (let i = 0; i < 40; i++) { run(0.05); J.draw(); }
    const p = m.position;
    eye(V(p.x, p.z, 2), 44, m.yaw + 0.9, 5, 50, 0);
    return `${p.x | 0} ${p.z | 0} ${m.speed.toFixed(1)}`;
  };
  scenes.eau_ronds_derriere = () => { scenes.eau_ronds(); const m = J.arena.me.machine, p = m.position; eye(V(p.x - 20, p.z, 2), 40, m.yaw + 2.7, 6, 50, 0); };
  /** Un géant au loin. */
  scenes.eau_geant = () => {
    party(['roues', 'pattes']);
    for (let i = 0; i < 40 && J.match.now.phase === 'compte'; i++) run(0.25);
    put(J.arena.me, 800, 700);
    const l = J.landmarks.list.filter((o) => !o.asleep).sort((a, b) => Math.hypot(a.at.x - 722, a.at.z - 498) / a.tall - Math.hypot(b.at.x - 722, b.at.z - 498) / b.tall)[0];
    run(0.3);
    const a = Math.atan2(722 - l.at.x, 498 - l.at.z), d = Math.hypot(722 - l.at.x, 498 - l.at.z);
    eye(V(l.at.x, l.at.z, l.tall * 0.4), d + 60, a, 0, 30, 0);
    J.camera.position.y = J.heightAt(J.camera.position.x, J.camera.position.z) + 5;
    J.camera.lookAt(l.at.x, -4, l.at.z);
    J.camera.updateMatrixWorld();
    return `${l.name}, haut de ${Math.round(l.tall)} m, à ${Math.round(d)} m`;
  };
  /** Ce que voit le joueur, arrêté puis lancé. */
  scenes.eau_jeu = () => { stand(...CENTRE, 0.4); J.setView('commander'); run(3); };
  scenes.eau_jeu_roule = () => { const m = stand(CENTRE[0] - 60, CENTRE[1], Math.PI / 2); J.setView('commander'); m.destination = new THREE.Vector3(CENTRE[0] + 200, 0, CENTRE[1]); run(6); };
  /** À l'abordage, au milieu du lac : la salle ne doit rien voir de l'eau. */
  scenes.eau_abordage = () => {
    stand(...CENTRE, 0.4);
    const [me, foe] = J.arena.fighters;
    put(foe, CENTRE[0] + 24, CENTRE[1], 0.4);
    J.draw();
    const { session } = J.assault;
    const no = session.order(me, foe);
    for (let k = 0; k < 900 && !J.assault.on; k++) J.step(1 / 30);
    run(1);
    J.draw();
    return `${no ?? ''} ${J.view}, dans la salle : ${J.assault.on}`;
  };
  /** En pleine tempête. */
  scenes.eau_tempete = () => { const m = stand(...CENTRE, 0.4); run(118, 0.1); put(J.arena.me, ...CENTRE, 0.4); J.setView('commander'); run(3); };
})();
