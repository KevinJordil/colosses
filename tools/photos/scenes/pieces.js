(() => {
  const { J, THREE, scenes, take, party, run, eye, dress, put, portrait, V, sunAt, KITS, assault } = window.studio;
  // --- Agent « pieces » : le Titan sous toutes les coutures, les pièces de près, les effets de tir
  const titan = (turn, away, up, look, fov = 44) => () => {
    party(['roues', 'pattes']); run(6);
    const t = J.rival.body.position;
    eye(new THREE.Vector3(t.x, t.y + look, t.z), away, sunAt() + turn, up, fov);
  };
  scenes.titan_loin = titan(0.7, 150, -8, 12, 40);
  scenes.titan_face = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 4, t.z), 78, J.rival.yaw + 0.55, -6, 44); };
  scenes.titan_flanc = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 3, t.z), 46, J.rival.yaw + 1.45, 2, 44); };
  scenes.titan_dos = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 6, t.z), 70, J.rival.yaw + 2.7, 14, 44); };
  /** À hauteur d'homme, au pied : c'est là qu'il doit écraser. */
  scenes.titan_pied = () => { party(['roues', 'pattes']); run(6); const t = J.rival.body.position; const a = J.rival.yaw + 0.9; const c = J.camera; const x = t.x + Math.sin(a) * 52, z = t.z + Math.cos(a) * 52; c.clearViewOffset(); c.fov = 58; c.near = 0.1; c.position.set(x, J.heightAt(x, z) + 1.8, z); c.lookAt(t.x, t.y + 4, t.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); };
  /** Les effets, sur un bout de sable nu : `t` secondes après le départ. */
  const show = (draw, t, away = 26, turn = 1.1, up = 4) => () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position;
    const at = V(p.x + 60, p.z + 60, 0.5);
    draw(at);
    for (let k = 0; k < t; k += 1 / 60) J.stage.particles.update(1 / 60);
    eye(at.setY(at.y + 3), away, sunAt() + turn, up, 46);
  };
  const blast = (at) => J.stage.particles.blast?.(at, 7);
  scenes.souffle1 = show(blast, 0.05);
  scenes.souffle2 = show(blast, 0.3);
  scenes.souffle3 = show(blast, 0.8);
  scenes.souffle4 = show(blast, 2);
  scenes.fumees = () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position; const at = V(p.x + 60, p.z + 60, 0.5); const q = at.clone(); const j = (n) => (Math.random() - 0.5) * n;
    for (let k = 0; k < 4; k += 1 / 60) {
      if (Math.random() < 0.13) J.stage.particles.emit(q.copy(at).setX(at.x - 7), [j(1) + 2, 5, j(1)], { color: '#171210', size: 0.7, grow: 4, opacity: 0.8, life: 3 });
      if (Math.random() < 0.13) J.stage.particles.emit(q.copy(at).setX(at.x + 9), [j(1) + 1, 4, j(1)], { color: '#d8cdbd', size: 0.5, grow: 3, opacity: 0.45, life: 2 });
      if (Math.random() < 0.5) J.stage.particles.emit(q.copy(at), [j(4), 1 + Math.random() * 3, j(4)], { color: '#8a6340', size: 0.6, grow: 2.6, opacity: 0.5, life: 1.6 });
      if (Math.random() < 0.6) J.stage.particles.emit(q.copy(at).setZ(at.z + 6), [j(2), 5, j(2)], { color: Math.random() < 0.3 ? '#ffd08a' : '#ff5a14', power: 3, size: 0.5, grow: 0.9, heat: 1, life: 0.6 });
      if (Math.random() < 0.06) J.stage.particles.spark(q.copy(at).setZ(at.z - 6), 14);
      J.stage.particles.update(1 / 60);
    }
    eye(at.setY(at.y + 3), 24, sunAt() + 1.6, 3, 46);
  };
  /** Une pièce seule sur une machine de taille 2, de près. */
  const close = (kit, k, turn, up = 0.1, lift = 0.5) => () => { scenes[kit](); const m = J.arena.me.machine; const c = m.body.position; eye(new THREE.Vector3(c.x, c.y + m.plan.h * lift, c.z), m.plan.view * k, m.yaw + turn, m.plan.view * up, 42); };
  scenes.pres_chenilles3 = close('chenilles3', 0.6, 0.9);
  scenes.pres_chenilles3b = close('chenilles3', 0.6, 2.6);
  scenes.pres_roues3 = close('roues3', 0.6, 2.2);
  scenes.pres_pattes3 = close('pattes3', 0.6, 1.2);
  scenes.pres_roues2 = close('roues2', 0.6, 2);
  scenes.pres_pattes2 = close('pattes2', 0.6, 0.9);
  /** Une machine qui saute, vue par une autre. */
  const wreckage = (t) => () => {
    scenes.duel();
    const [me, foe] = J.arena.fighters;
    const at = foe.machine.position.clone().setY(foe.machine.body.position.y);
    J.combat.destroy?.(foe, me.id, 'tir') ?? (foe.hull = 0);
    for (let k = 0; k < t; k += 1 / 30) J.step(1 / 30);
    eye(at, 34, me.machine.yaw + 0.6, 6, 46);
  };
  scenes.explose1 = wreckage(0.2);
  scenes.explose2 = wreckage(0.8);
  scenes.explose3 = wreckage(6);
  /** Une pièce, montée, de près : `p_canon`, `p_aimant`… et `p2_…` pour l'autre côté. */
  const PIECES = 'mitrailleuse affuts canon fumigene scie flanc etrave coffre wagon herisson boule marteau chaudiere cheminees volant refroidisseur camion reacteur helice graisse alambic enseigne phare longuevue vigie bidonville cloche rafistoleurs ferrailleurs rejeton trieurs bras aimant treuil soufflerie acide harpon flammes cracheur orgue donjon meute grandroue godets machoire avion clocher rateau pics fouets tunnelier moissonneuse arrosage tamis brasero bandit chalut ancre'.split(' ');
  for (const id of PIECES) for (const [tag, more] of [['p_', 0], ['p2_', 1.6]]) scenes[tag + id] = () => {
    party(['chenilles', 'roues']); run(1);
    const f = J.arena.me;
    dress(f, { forms: ['A'], pieces: id === 'mitrailleuse' ? [] : [id] });
    run(1);
    const m = f.machine;
    // Les tôles se coulent par petits bouts : on attend que la pièce soit posée.
    for (let k = 0; k < 40 && (m.busy || !m.fittings.some((x) => x.id === id)); k++) run(0.25);
    run(1);
    const w = m.fittings.find((x) => x.id === id);
    if (!w) return 'pas montée';
    w.group.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    w.group.traverse((o) => { if (o.isMesh) box.union(new THREE.Box3().setFromObject(o)); });
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    const b = m.body.position;
    const out = Math.hypot(c.x - b.x, c.z - b.z) > m.plan.w * 0.3 ? Math.atan2(c.x - b.x, c.z - b.z) : sunAt() + 0.7;
    eye(c, size * 0.95, out + 0.45 + more, size * 0.22, 36);
  };
  /** La gueule fendue, une fois tout retombé : de face, puis dedans. */
  const maw = (turn, k, up) => () => {
    party(['chenilles', 'roues']); run(1);
    const f = J.arena.me, m = f.machine;
    dress(f, { forms: ['A', 'B'], pieces: ['canon', 'wagon', 'chaudiere'], shapes: ['machoires'] });
    for (let n = 0; n < 60 && (n < 12 || m.busy); n++) run(0.25);
    run(4);
    const c = m.body.position;
    eye(new THREE.Vector3(c.x, c.y + m.plan.h * 0.1, c.z), m.plan.view * k, m.yaw + turn, m.plan.view * up, 40);
  };
  scenes.gueule1 = maw(0.55, 0.85, 0.16);
  scenes.gueule2 = maw(-0.9, 0.6, 0.05);
  /** Bouches à feu, à l'instant du coup : une balle, un obus, et l'obus une demi-seconde après. */
  scenes.bouches = () => {
    party(['roues', 'pattes']); run(0.5);
    const p = J.arena.me.machine.position; const at = V(p.x + 60, p.z + 60, 4); const w = new THREE.Vector3(1, 0.15, 0).normalize();
    const { particles } = J.stage;
    particles.muzzle(at.clone().setX(at.x + 2).setZ(at.z - 6), w, 3.5, true);
    for (let k = 0; k < 0.6; k += 1 / 60) particles.update(1 / 60);
    particles.muzzle(at.clone().setX(at.x - 9), w, 1.5);
    particles.muzzle(at.clone().setX(at.x - 2), w, 3.5, true);
    particles.update(0.03);
    eye(at, 24, sunAt() + 1.6, 1, 46);
  };
  /** La couvée et les ferrailleurs, de près. */
  scenes.couvee = () => {
    scenes.roues3(); const m = J.arena.me.machine; m.pack.muster(3, 3, m.lead); run(2);
    const q = m.pack.pups[1].position; eye(q.clone().setY(J.heightAt(q.x, q.z) + 2.4), 11, m.pack.pups[1].yaw + 0.6, 1.6, 42);
  };
  scenes.ferrailleurs = () => {
    scenes.roues3(); const m = J.arena.me.machine; m.pack.muster(1, 3, m.lead); run(2);
    const q = m.pack.scouts[0].at; const y = J.heightAt(q.x, q.z); eye(new THREE.Vector3(q.x, y + 2.6, q.z), 8, m.pack.scouts[0].yaw + 0.5, 1, 42);
  };
})();
