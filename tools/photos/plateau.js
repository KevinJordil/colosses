// Injecté dans la page : arrête l'horloge du jeu et sait mettre en place chaque scène, toujours pareille.
(() => {
  const J = window.jeu, { THREE } = J;
  J.renderer.setAnimationLoop(null);
  const COLORS = ['#17b8ad', '#d9481f', '#d8b02a', '#6a4bbd'];
  const SIZE = { L: 1280, H: 720 };
  const seats = (bases) => bases.map((base, id) => ({ id, name: ['Toi', 'Rouille', 'Suie', 'Clou'][id], color: COLORS[id], base, bot: id > 0, local: true, level: 1 }));
  const party = (bases, seed = 4242, minutes = 20) => {
    J.choose(false);
    J.begin({ seed, me: 0, minutes, seats: seats(bases) });
  };
  const run = (seconds, dt = 1 / 20) => { for (let t = 0; t < seconds; t += dt) J.step(dt); };
  /** Place l'œil à la main : distance, angle autour de la cible, hauteur, champ. */
  const eye = (target, away, turn, up, fov = 40, lookUp = 0) => {
    const c = J.camera;
    c.clearViewOffset();
    c.fov = fov;
    c.near = 0.1;
    c.position.set(target.x + Math.sin(turn) * away, 0, target.z + Math.cos(turn) * away);
    c.position.y = Math.max(J.heightAt(c.position.x, c.position.z) + 0.6, target.y + up);
    c.lookAt(target.x, target.y + lookUp, target.z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    follow(target);
  };
  /** Le soleil et son ombre suivent ce qu'on photographie, le ciel suit l'œil : dans le jeu, c'est la machine du joueur qui les mène. */
  const follow = (target) => {
    const sun = J.scene.children.find((o) => o.isDirectionalLight && o.castShadow);
    const way = sun.position.clone().sub(sun.target.position);
    sun.target.position.copy(target);
    sun.position.copy(target).add(way);
    for (const o of J.scene.children) if (o.isMesh && o.material.side === THREE.BackSide) o.position.copy(J.camera.position);
    // La jonchée suit la machine du joueur, ou l'œil s'il est parti loin.
    J.parts.find((o) => o.constructor.name === 'Scree' || o.fields)?.update(0);
  };
  /** Habille une machine : formes, pièces, transformations. */
  const dress = (f, { forms = [], pieces = [], shapes = [] } = {}) => {
    const size = Math.min(3, forms.length + 1);
    f.evolution.wear({ base: f.base, forms, pieces: [['mitrailleuse', 1], ...pieces.map((p) => [p, size])], shapes: shapes.map((p) => [p, size]) });
    f.evolution.offers = [];
    f.machine.rebuild();
    if (f === J.arena.me) J.outfit();
    f.hull = f.sturdy;
  };
  const put = (f, x, z, yaw = 0) => { f.machine.land(x, z, yaw); f.machine.destination = null; f.settle(); };
  const V = (x, z, up = 0) => new THREE.Vector3(x, J.heightAt(x, z) + up, z);
  /** Le soleil éclaire de ce côté-là : pour se mettre à contre-jour ou non. */
  const sunAt = () => { const l = J.scene.children.find((o) => o.isDirectionalLight && o.castShadow); return Math.atan2(l.position.x - l.target.position.x, l.position.z - l.target.position.z); };
  /** Cadre une machine comme le ferait un photographe. `turn` : par rapport à son avant. */
  const portrait = (f, turn = 0.8, k = 1.35, up = 0.35, fov = 36) => {
    const m = f.machine, { h } = m.plan;
    const c = m.body.position.clone();
    eye(new THREE.Vector3(c.x, c.y + h * 0.3, c.z), m.plan.view * k, m.yaw + turn, m.plan.view * k * up * 0.6, fov);
  };
  const scenes = {};
  const take = async (name, L, H, q) => {
    if (!scenes[name]) throw new Error('scène inconnue ; il y a : ' + Object.keys(scenes).join(', '));
    const parent = J.renderer.domElement.parentElement;
    if (SIZE.L !== L || SIZE.H !== H || parent.clientWidth !== L) {
      Object.assign(parent.style, { width: L + 'px', height: H + 'px', right: 'auto', bottom: 'auto' });
      Object.assign(SIZE, { L, H });
    }
    if (J.quality.level !== q) J.quality.level = q;
    dispatchEvent(new Event('resize'));
    const note = (await scenes[name]()) ?? '';
    // Deux images : la première prépare ce qui se fait en différé.
    J.draw();
    const t = performance.now();
    J.draw();
    const png = J.renderer.domElement.toDataURL('image/png');
    const { calls, triangles } = J.renderer.info.render;
    return { png, note: `${note} | image ${Math.round(performance.now() - t)} ms, ${calls} dessins, ${(triangles / 1e6).toFixed(2)} M triangles` };
  };
  window.studio = { J, THREE, scenes, take, party, run, eye, dress, put, portrait, V, sunAt };

  // --- Les machines : trois bases, trois tailles, avec des pièces de voies différentes
  const KITS = {
    chenilles1: { base: 'chenilles', forms: [], pieces: ['coffre'] },
    chenilles2: { base: 'chenilles', forms: ['A'], pieces: ['canon', 'cheminees', 'pics'] },
    chenilles3: { base: 'chenilles', forms: ['A', 'B'], pieces: ['canon', 'donjon', 'wagon', 'pics', 'chaudiere'], shapes: ['machoires'] },
    roues1: { base: 'roues', forms: [], pieces: ['camion'] },
    roues2: { base: 'roues', forms: ['B'], pieces: ['reacteur', 'flammes', 'enseigne'] },
    roues3: { base: 'roues', forms: ['A', 'A'], pieces: ['reacteur', 'avion', 'bidonville', 'canon'], shapes: ['geantes'] },
    pattes1: { base: 'pattes', forms: [], pieces: ['bidonville'] },
    pattes2: { base: 'pattes', forms: ['A'], pieces: ['cloche', 'vigie', 'acide'] },
    pattes3: { base: 'pattes', forms: ['B', 'B'], pieces: ['bidonville', 'grandroue', 'canon', 'orgue'], shapes: ['ville'] },
  };
  for (const [name, kit] of Object.entries(KITS)) scenes[name] = () => {
    party([kit.base, 'roues']);
    run(1);
    const f = J.arena.me;
    dress(f, kit);
    run(4);
    portrait(f, 0.75);
  };
  /** De tout près : c'est là que la matière se juge. */
  scenes.gros_plan = () => { scenes.chenilles2(); const m = J.arena.me.machine; const c = m.body.position; eye(new THREE.Vector3(c.x, c.y + m.plan.h * 0.2, c.z), m.plan.view * 0.42, m.yaw + 1.3, 1.6, 42); };
  scenes.gros_plan_roues = () => { scenes.roues2(); const m = J.arena.me.machine; const c = m.body.position; eye(new THREE.Vector3(c.x, c.y, c.z), m.plan.view * 0.42, m.yaw + 1.1, 1.2, 42); };
  /** Ce que voit vraiment le joueur. */
  scenes.jeu1 = () => { party(['roues', 'chenilles', 'pattes']); const p = J.arena.me.machine; J.headTo?.(J.landmarks.list[0]); run(9); };
  scenes.jeu3 = () => { party(['chenilles', 'roues', 'pattes']); run(1); dress(J.arena.me, KITS.chenilles3); run(3); J.setView('commander'); J.headTo?.(J.landmarks.list[2]); run(7); };
  scenes.accueil = () => { J.choose(true); run(2); };

  // --- Le désert
  const bare = (x, z, away, turn, up, fov = 45, lookUp = 0) => () => { party(['roues', 'pattes']); put(J.arena.me, x + 400, z + 400); run(0.5); eye(V(x, z), away, turn, up, fov, lookUp); };
  scenes.sable = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 24, p.z + 24), 7, sunAt() + 2.2, 1.7, 50); };
  scenes.dunes = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 90, p.z + 60), 70, sunAt() + 2.4, 9, 50, 2); };
  scenes.contrejour = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x + 60, p.z + 60), 60, sunAt() + Math.PI + 0.25, 8, 50, 4); };
  scenes.vue_large = () => { party(['roues', 'pattes']); run(0.5); eye(V(0, 0), 420, 0.6, 60, 50, 0); };
  scenes.sel = bare(-420, 260, 60, 1, 5);
  scenes.tempete = () => { party(['chenilles', 'roues']); run(1); dress(J.arena.me, KITS.chenilles2); run(118, 0.1); J.setView('commander'); run(3); };
  const ZONES = {};
  scenes.canyon = () => { party(['roues', 'pattes']); run(0.5); eye(V(-200, -690), 90, 1.2, 14, 55, 6); };
  scenes.cargo = () => { party(['roues', 'pattes']); run(0.5); const g = J.terrain.group; const s = studio.ships?.[0]; eye(V(s?.x ?? 0, s?.z ?? 0), 90, 1, 14, 50, 8); };

  // --- Les objets du désert
  const giant = (family, k) => () => {
    party(['roues', 'pattes']);
    run(0.5);
    const list = J.landmarks.list.filter((l) => l.family === family && !l.asleep);
    const l = list[k % list.length];
    const s = l.scale ?? l.size;
    eye(V(l.at.x, l.at.z, 9 * (l.size ** 0.6)), 46 * l.size ** 0.7, sunAt() + 1, 3, 46, 1);
    return `${l.name} taille ${l.size} (${list.length} de cette famille)`;
  };
  for (const family of ['acier', 'moteurs', 'cuivre', 'chimie']) for (const k of [0, 1]) scenes[`geant_${family}${k + 1}`] = giant(family, k);
  /** Une traînée de débris, à hauteur d'homme. */
  scenes.debris = () => {
    party(['roues', 'pattes']); run(0.5);
    const l = J.landmarks.list.find((o) => o.size === 2 && !o.asleep) ?? J.landmarks.list[0];
    const a = Math.atan2(-l.at.x, -l.at.z);
    eye(V(l.at.x + Math.sin(a) * 34, l.at.z + Math.cos(a) * 34), 15, sunAt() + 1.2, 2.6, 48);
  };
  const wreck = (k) => () => {
    party(['roues', 'pattes']); run(0.5);
    const list = J.sites.list.filter((s) => !s.heart && s.group.visible);
    const s = list[Math.floor((list.length * k) / 4) % list.length];
    const p = s.group.position;
    eye(V(p.x, p.z, 1), 6 + 5 * s.size, sunAt() + 0.9, 2.2, 44);
    return `${s.family} taille ${s.size}`;
  };
  for (const k of [0, 1, 2, 3]) scenes[`epave${k + 1}`] = wreck(k);
  const house = (k) => () => {
    party(['roues', 'pattes']); run(0.5);
    const seen = [...new Set(J.buildings.list.map((b) => b.model.name ?? b.name))];
    const b = J.buildings.list.find((o) => (o.model.name ?? o.name) === seen[k % seen.length]);
    const x = b.x ?? b.at?.x ?? b.group.position.x, z = b.z ?? b.at?.z ?? b.group.position.z;
    eye(V(x, z, b.model.tall * 0.4), Math.max(24, b.model.tall * 1.9), sunAt() + 0.9, 3, 46);
    return seen[k % seen.length];
  };
  for (let k = 0; k < 9; k++) scenes[`batiment${k + 1}`] = house(k);
  scenes.titan = () => { party(['roues', 'pattes']); run(1); const t = J.rival.body.position; eye(new THREE.Vector3(t.x, t.y + 6, t.z), 62, sunAt() + 0.9, 4, 44); };

  // --- Les gens
  const TRADES = ['tireur', 'abordeur', 'pillard', 'mecano'];
  scenes.equipage = () => {
    party(['pattes', 'roues']); run(1);
    const f = J.arena.me;
    dress(f, KITS.pattes2); run(3);
    f.purse = 1e5;
    for (const t of [...TRADES, ...TRADES]) J.units.buy(f, t);
    run(14);
    const crew = J.units.people?.filter?.((u) => u.owner === f) ?? [];
    const at = new THREE.Vector3();
    const u = crew.find((o) => !o.gone) ?? crew[0];
    if (u) J.units.where(u, at); else at.copy(f.machine.body.position);
    eye(at.setY(at.y + 0.8), 5, f.machine.yaw + 0.9, 1.1, 40);
    return `${crew.length} à bord`;
  };
  // --- L'abordage, dans les yeux du capitaine
  const assault = (t, kits = [KITS.chenilles2, KITS.roues2]) => () => {
    party([kits[0].base, kits[1].base]);
    run(1);
    const [me, foe] = J.arena.fighters;
    dress(me, kits[0]); dress(foe, kits[1]);
    run(3);
    const p = me.machine.position;
    put(foe, p.x + me.machine.plan.w + foe.machine.plan.w + 5, p.z + 2, me.machine.yaw);
    for (const f of [me, foe]) { f.purse = 1e5; for (const k of ['abordeur', 'abordeur', 'tireur', 'mecano']) J.units.buy(f, k); }
    run(6);
    foe.hull = foe.sturdy * 0.28;
    J.assault.session.order(me, foe);
    let waited = 0;
    while (!J.assault.on && waited < 40) { J.step(1 / 20); waited += 1 / 20; }
    run(t);
    return J.assault.on ? `à bord après ${waited.toFixed(1)} s` : 'PAS D’ABORDAGE';
  };
  scenes.abordage1 = assault(4.5);
  scenes.abordage2 = assault(12);
  /** Le même, vu de l'extérieur. */
  scenes.abordage_dehors = () => { const note = assault(8)(); const [a, b] = J.arena.fighters; const m = a.machine.position.clone().lerp(b.machine.position, 0.5); eye(m.setY(a.machine.body.position.y + 2), 34, a.machine.yaw + 0.5, 9, 42); return note; };
  scenes.duel = () => {
    party(['chenilles', 'roues']); run(1);
    const [me, foe] = J.arena.fighters;
    dress(me, KITS.chenilles3); dress(foe, KITS.roues2); run(3);
    const p = me.machine.position;
    put(foe, p.x + 38, p.z + 16, 2.4); J.setView('commander'); run(5);
  };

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
