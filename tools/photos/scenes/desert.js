(() => {
  const { J, THREE, scenes, take, party, run, eye, dress, put, portrait, V, sunAt, KITS, assault } = window.studio;
  // --- Agent « desert » : les mêmes objets, d'assez près pour juger la matière et le pied
  const near = (l) => { const a = sunAt() + 0.7; return [a, l.reach ?? 10]; };
  const giants = () => { party(['roues', 'pattes']); run(0.5); return J.landmarks.list.filter((l) => !l.asleep); };
  for (const family of ['acier', 'moteurs', 'cuivre', 'chimie']) for (const kind of [0, 1]) {
    const find = () => { const all = giants().filter((l) => l.family === family); return all.filter((l) => l.kind === kind).sort((p, q) => q.size - p.size)[0] ?? all[0]; };
    /** À hauteur d'homme, au pied du géant. */
    scenes[`pied_${family}${kind + 1}`] = () => { const l = find(); const [a, r] = near(l); eye(V(l.at.x, l.at.z, l.tall * 0.16), r * 1.75, a, 2.2, 48, 0); return `${l.name} taille ${l.size}`; };
    scenes[`haut_${family}${kind + 1}`] = () => { const l = find(); const [a, r] = near(l); eye(V(l.at.x, l.at.z, l.tall * 0.55), r * 2.1, a + 0.5, 0, 36, 0); return `${l.name} taille ${l.size}`; };
  }
  /** La traînée, à quelques pas : `t` le long, de loin en loin jusqu'au géant. */
  const trail = (n, t, away = 9, up = 2) => () => {
    party(['roues', 'pattes']); run(0.5);
    const all = J.ore.trails.filter((o) => !o.landmark.asleep && o.points.length > 12);
    const { points, family } = all[n % all.length];
    const p = points[Math.floor((points.length - 1) * t)];
    eye(V(p.x, p.z), away, sunAt() + 1.1, up, 50);
    return family;
  };
  [[0, 0.75], [3, 0.6], [6, 0.85], [9, 0.5]].forEach(([n, t], i) => (scenes[`trainee${i + 1}`] = trail(n, t)));
  scenes.trainee_large = trail(2, 0.55, 34, 7);
  for (const k of [0, 1, 2, 3]) scenes[`epave_pres${k + 1}`] = () => { const note = scenes[`epave${k + 1}`](); const list = J.sites.list.filter((s) => !s.heart && s.group.visible); const s = list[Math.floor((list.length * k) / 4) % list.length]; const p = s.group.position; eye(V(p.x, p.z, 0.5 * s.size), 2.5 + 2.6 * s.half, sunAt() + 1.3, 1, 46); return note; };
  scenes.coeur = () => { const l = giants()[0]; const p = l.heart.at; eye(V(p.x, p.z, 1), 4 + l.heart.half * 2.6, sunAt() + 0.9, 1.2, 46); };
  /** Le pied d'un bâtiment, à hauteur d'homme ; `rue` : du côté du vent, `rasant` : tout contre. */
  const wallOf = (k, turn, off, up) => () => {
    scenes[`batiment${k + 1}`]();
    const c = J.camera.position;
    const b = J.buildings.list.slice().sort((p, q) => Math.abs(Math.hypot(p.at.x - c.x, p.at.z - c.z) - 0) - Math.abs(Math.hypot(q.at.x - c.x, q.at.z - c.z)))[0];
    const a = sunAt() + turn;
    eye(V(b.at.x + Math.sin(a) * b.r * 0.6, b.at.z + Math.cos(a) * b.r * 0.6, 2), off, a, up, 52);
    return b.model.name;
  };
  for (let k = 0; k < 9; k++) { scenes[`mur${k + 1}`] = wallOf(k, 0.7, 12, 1.2); scenes[`rue${k + 1}`] = wallOf(k, -0.9, 9, 0.8); }
  const tall = (n, away, up) => () => { party(['roues', 'pattes']); run(0.5); const list = J.terrain.topples; const t = list[n % list.length]; const p = t.object.position; eye(V(p.x, p.z, up), away, sunAt() + 1, 1, 48); return `${list.length} ruines`; };
  scenes.panneau = tall(0, 30, 8);
  scenes.pylone = tall(5, 52, 17);
  scenes.pylone_pied = tall(5, 14, 3);
  scenes.touffe = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 40, p.z + 40, 0.3), 7, sunAt() + 1, 1.1, 48); };
  const zone = (id, away, up) => () => { party(['roues', 'pattes']); const [x, z] = { casse: [CASSE.x, CASSE.z] }[id]; put(J.arena.me, x + 40, z + 40); run(0.5); eye(V(x, z), away, sunAt() + 1, up, 50); };
  const CASSE = { x: -850, z: -520 };
  scenes.casse = zone('casse', 26, 4);
  scenes.route = () => { party(['roues', 'pattes']); run(0.5); eye(V(-231, 40), 40, 1.2, 4, 50); };
  /** L'étalage : les débris d'un géant, ou le menu fretin, rangés sur le sel pour juger leur dessin. */
  const etalage = (make, step, back, perRow = 3) => async () => {
    party(['roues', 'pattes']);
    put(J.arena.me, -500, 620);
    run(0.5);
    const { grit } = await import('/src/materials.ts');
    const { Batch } = await import('/src/parts.ts');
    const { seeded } = await import('/src/random.ts');
    const at = V(-330, 640);
    J.ore.group.children.filter((o) => o.name === 'étalage').forEach((o) => o.removeFromParent());
    const list = await make(Batch, seeded);
    const a = sunAt() + 0.9;
    list.forEach((geo, i) => {
      const mesh = new THREE.InstancedMesh(geo, grit, 1);
      const [u, v] = [((i % perRow) - (perRow - 1) / 2) * step, -Math.floor(i / perRow) * step];
      const [x, z] = [at.x + u * Math.cos(a) + v * Math.sin(a), at.z - u * Math.sin(a) + v * Math.cos(a)];
      mesh.setMatrixAt(0, new THREE.Matrix4().makeRotationY(a + 0.4).setPosition(x, J.heightAt(x, z), z));
      mesh.name = 'étalage';
      mesh.castShadow = mesh.receiveShadow = true;
      J.ore.group.add(mesh);
    });
    eye(at.clone().add(new THREE.Vector3(-Math.sin(a) * step * 0.5, 0, -Math.cos(a) * step * 0.5)), back * 0.72, a, back * 0.26, 44);
    return list.map((g) => (g.attributes.position.count / 3) | 0).join(' ');
  };
  const drawn = (list) => async (Batch, seeded) => (await list()).map((draw, i) => { const rng = seeded(40 + i); const b = new Batch(rng); draw(b, rng); return b.geometry(); });
  for (const [family, kind] of [['acier', 0], ['acier', 1], ['moteurs', 0], ['cuivre', 0], ['chimie', 0]]) scenes[`etal_${family}${kind + 1}`] = etalage(async () => (await import('/src/debris.ts')).debrisOf(family, kind), 3.6, 11);
  scenes.etal_petits = etalage(drawn(async () => (await import('/src/litter.ts')).SMALL), 2.2, 7.5, 4);
  scenes.etal_moyens = etalage(drawn(async () => (await import('/src/litter.ts')).MIDDLE), 2.3, 8.5, 4);
  scenes.etal_pierres = etalage(drawn(async () => { const l = await import('/src/litter.ts'); return [...l.ROCKS, l.PEBBLES, l.DEADWOOD]; }), 3.6, 9);
  scenes.etal_autos = etalage(async (Batch, seeded) => (await import('/src/wayside.ts')).CARS.map((draw, i) => { const rng = seeded(60 + i); const b = new Batch(rng); draw(b, rng); return b.geometry(); }), 5.4, 15);
  /** Une voiture au bord de la route, la `n`-ième. */
  const auto = (n, away = 7) => () => {
    party(['roues', 'pattes']); run(0.5);
    const cars = J.parts.find((o) => o.things).things.filter((t) => t.r === 1.5 && !t.down);
    const t = cars[(n * 17) % cars.length];
    eye(V(t.x, t.z, 0.4), away, sunAt() + 0.8, 1.6, 46);
    return `${cars.length} voitures`;
  };
  for (const n of [1, 2, 3]) scenes[`auto${n}`] = auto(n);
  /** Les cargos échoués de près : [x, z, hauteur visée], recul, direction depuis la cible, hauteur de l'œil, angle. */
  const ship = (x, z, h, away, turn, up, fov = 50) => () => { party(['roues', 'pattes']); run(0.5); eye(V(x, z, h), away, turn, up, fov, 0); };
  scenes.cargo_flanc = ship(-20, 998, 6, 34, sunAt() + 0.5, 1, 52);
  scenes.cargo_casse = ship(-44, 1001, 7, 24, -1.2, 0, 62);
  scenes.cargo_proue = ship(-172, 1004, 7, 34, -0.9, 1, 56);
  scenes.cargo_chateau = ship(6, 996, 18, 44, 0.3, 3, 50);
  scenes.cargo_loin = ship(-262, 1112, 8, 90, sunAt() + 0.3, 6, 46);
  scenes.cargo_petit = ship(62, 1132, 3, 34, sunAt() + 0.2, 1, 50);
  /** Un bâtiment qu'on abat : pendant la chute, puis le tas. `k` : comme les scènes batiment. */
  const razed = (k, wait) => () => {
    const name = scenes[`batiment${k}`]();
    const c = J.camera.position.clone();
    const b = J.buildings.list.slice().sort((p, q) => Math.hypot(p.at.x - c.x, p.at.z - c.z) - Math.hypot(q.at.x - c.x, q.at.z - c.z))[0];
    for (let i = 0; i < 60 && !b.down; i++) { J.buildings.strike(b.at.clone().setY(b.at.y + 3), b.r + 5, 1e4, J.arena.me.index ?? 0); run(0.1); }
    run(wait);
    eye(V(b.at.x, b.at.z, 5), Math.max(42, b.r * 3), sunAt() + 0.7, 8, 50);
    return `${name} à terre : ${b.down}`;
  };
  scenes.demoli1 = razed(1, 1.4);
  scenes.demoli1b = razed(1, 12);
  scenes.demoli3 = razed(3, 12);
  scenes.pylone_couche = () => {
    party(['roues', 'pattes']); run(0.5);
    const t = J.terrain.topples[6];
    J.terrain.topple(t, 0);
    for (let i = 0; i < 70; i++) J.terrain.update(0.05);
    eye(V(t.obstacle.x, t.obstacle.z + 16, 2), 52, 1.3, 12, 45);
  };
  for (const family of ['acier', 'moteurs', 'chimie', 'cuivre']) scenes[`vestiges_${family}`] = () => {
    const l = giants().filter((g) => g.family === family && !g.taken).sort((p, q) => q.size - p.size)[0];
    J.landmarks.empty(l);
    J.landmarks.update(30);
    eye(V(l.at.x, l.at.z, 1), l.reach * 2.4, sunAt() + 0.7, l.reach, 45);
    return l.name;
  };
  /** Un géant dont on a pris le cœur, à mi-chute. */
  ['acier', 'moteurs', 'chimie'].forEach((family) => (scenes[`chute_${family}`] = () => {
    const l = giants().filter((g) => g.family === family && !g.taken).sort((p, q) => q.size - p.size)[0];
    J.landmarks.empty(l);
    for (let i = 0; i < 4000 && l.fall < 0.45; i++) J.landmarks.update(0.05);
    eye(V(l.at.x, l.at.z, l.tall * 0.4), l.reach * 2 + l.tall * 1.6, sunAt() + 0.7, 4, 50);
    return `${l.name} chute ${l.fall.toFixed(2)}`;
  }));
})();
