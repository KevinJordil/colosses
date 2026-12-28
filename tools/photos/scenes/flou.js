// Le flou de mouvement et les ambiances : le jeu avance vraiment d'une image entre deux dessins, sinon rien ne file.
(() => {
  const { scenes, J, run, sunAt, eye, V, THREE } = window.studio;
  const still = J.draw, key = (type, code = 'KeyW') => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  /** Chaque dessin avance le jeu de `gap` secondes. `place` : où remettre l'œil après chaque pas (sinon, la caméra du jeu). */
  const roll = (place, gap = 1 / 60) => { J.draw = () => { J.step(gap); place?.(); J.blur.gap = gap; still(); }; };
  // Toute autre scène se photographie comme avant.
  const take = window.studio.take;
  window.studio.take = (...a) => { J.draw = still; key('keyup'); key('keyup', 'ShiftLeft'); return take(...a); };
  /** Pleine course avec la caméra du jeu. */
  const race = (kit, gap = 1 / 60, turn = 0) => () => {
    scenes[kit](); for (let n = 0; n < 90; n++) J.step(1 / 30);
    J.setView('commander'); key('keydown'); key('keydown', 'ShiftLeft');
    for (let n = 0; n < 110; n++) J.step(1 / 30);
    if (turn) { J.controls.enableDamping = false; const o = J.controls.object, step = J.step; roll(() => {}, gap); const d = J.draw; J.draw = () => { o.position.sub(J.controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn * gap).add(J.controls.target); d(); }; }
    else roll(null, gap);
    for (let n = 0; n < 4; n++) J.draw();
    return `${(J.arena.me.machine.speed * 3.6).toFixed(0)} km/h`;
  };
  scenes.flou_roues = race('roues1');
  scenes.flou_roues120 = race('roues1', 1 / 120);
  scenes.flou_roues2 = race('roues2');
  scenes.flou_chenilles = race('chenilles2');
  scenes.flou_pattes = race('pattes1');
  scenes.flou_regard = race('chenilles2', 1 / 60, 2.5);
  /** De flanc, l'œil suit la machine : elle reste nette, ses roues et le sable filent. */
  const beside = (kit, k = 0.5, up = 0.02, turn = 1.5) => () => {
    race(kit)();
    const m = J.arena.me.machine, c = J.camera;
    const place = () => { const b = m.body.position; c.clearViewOffset(); c.fov = 44; const a = m.yaw + turn, d = m.plan.view * k; c.position.set(b.x + Math.sin(a) * d, b.y + d * up, b.z + Math.cos(a) * d); c.lookAt(b.x, b.y - m.plan.h * 0.2, b.z); c.updateProjectionMatrix(); c.updateMatrixWorld(); };
    roll(place); for (let n = 0; n < 4; n++) J.draw();
    return `${(m.speed * 3.6).toFixed(0)} km/h`;
  };
  scenes.flanc_roues = beside('roues1');
  scenes.flanc_chenilles = beside('chenilles2');
  /** L'œil ne bouge pas, un adversaire passe : c'est lui qui file. */
  scenes.passe = () => {
    beside('roues2', 0.8)();
    const c = J.camera, at = c.position.clone(), q = c.quaternion.clone();
    J.setView('ground');
    roll(() => { c.position.copy(at); c.quaternion.copy(q); c.updateMatrixWorld(); }); for (let n = 0; n < 4; n++) J.draw();
    return `${(J.arena.me.machine.speed * 3.6).toFixed(0)} km/h, vue ${J.view}`;
  };
  /** Le Miroir et la Casse, une fois le fondu fini. */
  scenes.etal_miroir = () => { scenes.desert_calme(); scenes.miroir(); J.film.feel(Infinity, { salt: 1 }); };
  scenes.etal_casse = () => { scenes.desert_calme(); scenes.casse(); J.film.feel(Infinity, { scrap: 1 }); };
  scenes.desert_calme = () => { window.studio.party(['roues', 'pattes']); run(8); J.film.feel(Infinity, {}); };
  /** Les ambiances, à la même place : `mood` mélange à la main. */
  for (const [name, scene] of Object.entries({ desert: {}, sel: { salt: 1 }, ferraille: { scrap: 1 }, orage: { storm: 1 }, derniere: { last: true }, coque: { hull: 0.05 }, pont: { deck: true } })) scenes[`teinte_${name}`] = () => { scenes.jeu3(); J.film.feel(Infinity, scene); return JSON.stringify(scene); };
})();
