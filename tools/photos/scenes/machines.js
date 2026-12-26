// --- Gros plans des machines (agent « machines ») : arrêtées, la poussière retombée, du côté du soleil
(() => {
  const { J, THREE, scenes, run, eye, sunAt, party, dress, KITS } = window.studio;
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
  /** Les plus gros maillages d'une machine : formes de même poids comptées ensemble, `t` pour le détail, `i` pour les répétés. */
  scenes.lourd = () => {
    scenes.chenilles3(); run(8);
    const list = [];
    J.arena.me.machine.root.traverse((o) => {
      if (!o.isMesh || o.material.visible === false) return;
      const g = o.geometry, one = (g.index?.count ?? g.attributes.position?.count ?? 0) / 3, n = one * (o.isInstancedMesh ? o.count : 1);
      const by = new Map(); for (const c of g.userData.counts ?? []) by.set(c / 3, (by.get(c / 3) ?? 0) + 1);
      const path = []; for (let q = o; q && path.length < 5; q = q.parent) path.push(q.name || (q.parent ? q.parent.children.indexOf(q) : 'racine'));
      list.push([n, `${o.isInstancedMesh ? `i${o.count}x${one}` : g.hasAttribute('aSurf') ? 'p' : 't'} ${path.reverse().join('/')} : ` + [...by].sort((a, b) => b[0] * b[1] - a[0] * a[1]).slice(0, 9).map(([c, k]) => `${c}x${k}`).join(' ')]);
    });
    const every = new Map();
    J.arena.me.machine.root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.material.visible !== false) for (const c of o.geometry.userData.counts ?? []) { const k = (o.geometry.hasAttribute('aSurf') ? 'p' : 't') + c / 3, e = every.get(k) ?? [0, 0]; e[0]++; e[1] += c / 3; every.set(k, e); } });
    const sums = [...every].sort((a, b) => b[1][1] - a[1][1]).slice(0, 40).map(([k, [n, t]]) => `${k}x${n}=${(t / 1e3).toFixed(1)}k`).join(' ');
    const root = J.arena.me.machine.root, branches = [];
    const walk = (o, d, path) => o.children.forEach((c, i) => { const n = weight(c); if (n < 6 || d > 5) return; const kinds = new Map(); c.traverse((q) => { if (q.isMesh && !q.isInstancedMesh && q.material.visible !== false) for (const k of q.geometry.userData.counts ?? []) kinds.set(k / 3, (kinds.get(k / 3) ?? 0) + 1); }); const here = `${path}/${i}${c.name ? '=' + c.name : ''}`; branches.push(`${here} ${n.toFixed(0)}k ${[...kinds].sort((a, b) => b[0] * b[1] - a[0] * a[1]).slice(0, 5).map(([k, m]) => `${k}x${m}`).join(' ')}`); walk(c, d + 1, here); });
    walk(root, 0, '');
    return sums + '\n' + branches.join('\n') + '\n' + list.sort((a, b) => b[0] - a[0]).slice(0, 6).map(([n, t]) => `${(n / 1e3).toFixed(0)}k ${t}`).join('\n');
  };
  for (const kit of ['chenilles1', 'chenilles2', 'chenilles3', 'roues1', 'roues2', 'roues3', 'pattes1', 'pattes2', 'pattes3']) scenes['pese_' + kit] = () => {
    scenes[kit](); run(8);
    const m = J.arena.me.machine, k = (n) => n.toFixed(0);
    // Machine finie, sinon la pesée est trop légère.
    let more = 0; for (; more < 30 && m.busy; more++) run(1);
    const parts = [];
    const dig = (o, d) => { for (const c of o.children) { const n = weight(c); if (d < 3 && n > 60 && c.children.length > 1) dig(c, d + 1); else if (n > 4) parts.push([c.name || c.type + d + '.' + o.children.indexOf(c), n]); } };
    dig(m.root, 0);
    return `${k(weight(m.root))}k${m.busy ? ' PAS FINIE' : ''} (+${more} s) | pièces ${m.fittings.map((f) => f.id + ' ' + k(weight(f.group))).join(', ')} | équipage ${k(weight(m.crew.group) + weight(m.crew.works))} | ` + parts.sort((a, b) => b[1] - a[1]).slice(0, 12).map(([a, n]) => `${a} ${k(n)}`).join(', ');
  };
  // Les caisses coupées en deux : l'accordéon s'ouvre au milieu, les ciseaux soulèvent le haut.
  for (const [name, base, shape] of [['soufflet', 'chenilles', 'soufflet'], ['ciseaux', 'roues', 'ciseaux'], ['soufflet_roues', 'roues', 'soufflet'], ['ciseaux_pattes', 'pattes', 'ciseaux']]) scenes['coupe_' + name] = () => {
    party([base, 'roues']); run(1);
    const f = J.arena.me, kit = KITS[base + '3'] ?? KITS[base + '2'];
    dress(f, { ...kit, shapes: [shape] }); run(8);
    const m = f.machine;
    eye(m.body.position.clone(), m.plan.view * 0.75, m.yaw + 1.5, m.plan.view * 0.12, 42);
    return [...m.shapes.keys?.() ?? m.shapes].join(',');
  };
})();
// La même machine, montage terminé : plus rien ne doit flotter.
(() => { const { scenes, run } = window.studio; for (const kit of ['chenilles3', 'roues3', 'pattes2', 'pattes3']) scenes['montee_' + kit] = () => { scenes[kit](); run(12); }; })();
