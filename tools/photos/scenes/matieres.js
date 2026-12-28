// Les cartes de relief, de tout près : la tôle, le sel, la falaise, le gravier.
(() => {
  const { scenes, J, party, run, eye, V, THREE, sunAt } = window.studio;
  const go = (x, z) => { party(['roues', 'pattes']); run(0.5); J.arena.me.machine.land(x, z, 0); J.arena.me.settle(); run(0.1); };
  scenes.sel_pres = () => { go(722, 498); eye(V(700, 470), 5, sunAt() + 2.2, 1.7, 50); };
  scenes.sel_rasant = () => { go(722, 498); eye(V(700, 470), 12, sunAt() + Math.PI, 1.6, 50, 1); };
  scenes.roche_pres = () => { go(-173, -751); eye(V(-191, -757, 3), 11, 1.7, 0.5, 50); };
  scenes.tole_pres = () => { scenes.pres_coque(); const m = J.arena.me.machine, { w, h, l } = m.plan; eye(m.body.localToWorld(new THREE.Vector3(w * 0.4, 0, 0)), m.plan.view * 0.24, sunAt() - 0.6, 0.8, 40); };
  /** L'œil avance d'un rien à chaque image : c'est là que ça scintille, si ça doit scintiller. */
  for (let k = 0; k < 5; k++) scenes[`scintille${k}`] = () => { if (!k) scenes.gros_plan(); else { J.camera.position.x += 0.02; J.camera.updateMatrixWorld(); } };
})();
