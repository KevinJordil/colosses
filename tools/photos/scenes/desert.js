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
  for (let k = 0; k < 9; k++) scenes[`mur${k + 1}`] = () => { const name = house(k)(); const b = J.buildings.list.find((o) => (o.model.name ?? o.name) === name); const x = b.at.x, z = b.at.z; const a = sunAt() + 0.7; eye(V(x + Math.sin(a) * b.r * 0.55, z + Math.cos(a) * b.r * 0.55, 2.2), 11, a + 0.35, 0.4, 52, 0.6); return name; };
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
})();
