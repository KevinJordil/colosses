// Le ciel gravé et les ombres douces : quatre côtés du ciel, et des ombres du pied d'une roue au haut d'une tour.
(() => {
  const { J, THREE, scenes, party, run, eye, V, sunAt, dress, put, KITS, assault } = window.studio;
  const side = (turn, up = 22) => () => { party(['roues', 'pattes']); run(0.5); eye(V(150, 560, 3), 40, sunAt() + Math.PI + turn, 5, 60, up); };
  scenes.ciel_face = side(0.45);
  scenes.ciel_gauche = side(1.7);
  scenes.ciel_dos = side(3.1);
  scenes.ciel_droite = side(-1.5);
  const parked = (kit, base) => { party([base, 'pattes']); run(1); const f = J.arena.me; dress(f, KITS[kit]); run(1); put(f, f.machine.position.x, f.machine.position.z, sunAt() + 1.2); run(12); return f.machine; };
  /** L'ombre d'une machine et de sa tour, vue de haut et de côté. */
  scenes.ombre_machine = () => { const c = parked('chenilles3', 'chenilles').body.position, a = sunAt(); eye(V(c.x - Math.sin(a) * 22, c.z - Math.cos(a) * 22), 62, a + 1.9, 34, 46); };
  /** Au ras d'une roue : là, l'ombre doit rester nette et toucher le caoutchouc. */
  scenes.ombre_roue = () => { const m = parked('roues2', 'roues'), c = m.body.position, a = sunAt(); eye(V(c.x - Math.sin(a) * 5, c.z - Math.cos(a) * 5, 0.5), 17, a + 2.1, 5, 40); };
  /** Sans rien bouger, la scène d'avant avec l'ombre simple de three : pour comparer. `meme` : telle quelle. */
  scenes.meme = () => {};
  scenes.meme_dur = async () => {
    const { dial } = await import('/src/soft.ts');
    const deck = J.view === 'deck' && J.assault.on, at = deck ? J.assault.salle.scene : J.scene, light = deck ? J.assault.salle.soleil : J.sun, soft = at.onBeforeRender;
    let left = 2;
    at.onBeforeRender = (...a) => { soft(...a); dial[0] = 0; light.shadow.normalBias = deck ? 0.05 : 0.2; if (!--left) at.onBeforeRender = soft; };
  };
  /** La tempête qui monte, vue du même endroit, dessinée image par image comme en jeu. */
  const live = (seconds) => { for (let t = 0; t < seconds; t += 0.1) { J.step(0.1); J.draw(); } };
  const look = () => eye(V(150, 560, 3), 40, sunAt() + Math.PI + 1.7, 5, 60, 14);
  for (const at of [100, 105, 112]) scenes['orage' + at] = () => { party(['roues', 'pattes']); run(at - 14, 0.1); live(14); look(); };
  /** Les nuages qui avancent : `nuages0`, puis `nuages5` et `nuages10` à la suite, sans repartir de zéro. */
  scenes.nuages0 = () => { party(['roues', 'pattes']); run(0.5); look(); };
  scenes.nuages5 = scenes.nuages10 = () => { live(5); look(); };
  scenes.melee_debut = assault(4.5);
  scenes.melee_pleine = assault(12);
})();
