// --- Gros plans des machines (agent « machines ») : arrêtées, la poussière retombée, du côté du soleil
(() => {
  const { J, THREE, scenes, run, eye, sunAt } = window.studio;
  /** `turn` : par rapport au soleil. `x`, `y`, `z` : où l'on regarde, en part de la caisse. */
  const near = (kit, { x = 0, y = 0, z = 0, k = 0.4, up = 1, turn = 0.5, fov = 40 } = {}) => () => {
    scenes[kit]();
    J.arena.me.machine.destination = null;
    run(9);
    const m = J.arena.me.machine, { w, h, l, view } = m.plan;
    const at = m.body.localToWorld(new THREE.Vector3(x * w, y * h, z * l));
    eye(at, view * k, sunAt() + turn, up, fov);
  };
  scenes.pres_chaudiere = near('chenilles2', { y: 0.3, k: 0.42, up: 2.5 });
  scenes.pres_chenille = near('chenilles1', { x: 0.55, y: -0.3, k: 0.5, up: 1.2, turn: 1.1 });
  scenes.pres_gueule = near('chenilles1', { z: 0.4, k: 0.6, up: 1.4, turn: 1.7 });
  scenes.pres_roue = near('roues2', { x: 0.6, y: -0.4, z: 0.3, k: 0.45, up: 1.4, turn: -0.9 });
  scenes.pres_coque = near('roues2', { x: 0, y: 0.1, z: -0.2, k: 0.45, up: 1.2, turn: -0.6 });
  scenes.pres_cabane = near('roues1', { y: 0.7, z: 0, k: 0.4, up: 1.4 });
  scenes.pres_patte = near('pattes2', { x: 0.9, y: -0.2, z: 0.2, k: 0.42, up: 1.2 });
  scenes.pres_cuve = near('pattes1', { y: 0.4, k: 0.42, up: 1.5 });
  scenes.pres_geante = near('roues3', { x: 0.7, y: 0, z: 0.2, k: 0.5, up: 2 });
  scenes.pres_machoires = near('chenilles3', { y: 0.4, z: 0.3, k: 0.5, up: 3 });
  // Ce que l'équipage trouve à bord : hommes, places où se tenir, échelles, postes. À comparer quand une forme change.
  for (const kit of ['chenilles1', 'chenilles2', 'roues1', 'roues2', 'pattes1', 'pattes2']) scenes['ponts_' + kit] = () => {
    scenes[kit](); run(12);
    const { crew } = J.arena.me.machine, f = crew.footing;
    for (const _ of f.survey());
    return `${crew.men.length} hommes, ${f.nodes.length} places, ${f.ladders.length} échelles, ${f.posts.length} postes, ${f.hatches.length} trappes`;
  };
  /** Ce que pèse chaque machine montée, tout compris, en milliers de triangles : caisse, train, pièces, équipage. */
  const weight = (root) => { let n = 0; root.traverse((o) => { if (o.isMesh && o.material.visible !== false) { const g = o.geometry; n += (g.index?.count ?? g.attributes.position?.count ?? 0) / 3 * (o.isInstancedMesh ? o.count : 1); } }); return n / 1e3; };
  for (const kit of ['chenilles1', 'chenilles2', 'chenilles3', 'roues1', 'roues2', 'roues3', 'pattes1', 'pattes2', 'pattes3']) scenes['pese_' + kit] = () => {
    scenes[kit](); run(8);
    const m = J.arena.me.machine, k = (n) => n.toFixed(0);
    const parts = [];
    const dig = (o, d) => { for (const c of o.children) { const n = weight(c); if (d < 3 && n > 60 && c.children.length > 1) dig(c, d + 1); else if (n > 4) parts.push([c.name || c.type + d + '.' + o.children.indexOf(c), n]); } };
    dig(m.root, 0);
    return `${k(weight(m.root))}k | pièces ${m.fittings.map((f) => f.id + ' ' + k(weight(f.group))).join(', ')} | équipage ${k(weight(m.crew.group) + weight(m.crew.works))} | ` + parts.sort((a, b) => b[1] - a[1]).slice(0, 12).map(([a, n]) => `${a} ${k(n)}`).join(', ');
  };
})();
// La même machine, montage terminé : plus rien ne doit flotter.
(() => { const { scenes, run } = window.studio; for (const kit of ['chenilles3', 'roues3', 'pattes2', 'pattes3']) scenes['montee_' + kit] = () => { scenes[kit](); run(12); }; })();
