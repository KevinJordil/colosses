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
  const run = (seconds, dt = 1 / 20) => { for (let t = 0; t < seconds; t += dt) { J.step(dt); J.ruts?.press(J.renderer, J.arena.me.machine.position, t); } };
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
  scenes.canyon = () => { party(['roues', 'pattes']); run(0.5); eye(V(-173, -751, 14), 62, 1.9, 6, 60, 4); };
  scenes.cargo = () => { party(['roues', 'pattes']); run(0.5); eye(V(-75, 1006, 6), 120, 2.4, 10, 50, 4); };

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
})();

// Les ornières, de près et derrière chaque base.
(() => {
  const { scenes, J, party, run, dress, eye, THREE, V, sunAt } = window.studio;
  for (const base of ['chenilles', 'roues', 'pattes']) scenes[`ornieres_${base}`] = () => {
    party([base, 'roues']);
    run(12);
    const m = J.arena.me.machine;
    const at = m.position.clone();
    J.headTo(J.landmarks.list[2]);
    run(8);
    const back = Math.atan2(at.x - m.position.x, at.z - m.position.z);
    eye(V(m.position.x + Math.sin(back) * 9, m.position.z + Math.cos(back) * 9), 20, back + 0.4, 9, 45);
  };
})();

// Les cheminées de roche, le cratère et le bord du monde.
(() => {
  const { scenes, party, run, eye, V, J } = window.studio;
  const see = (x, z, away, turn, up, fov = 52, look = 4) => () => { party(['roues', 'pattes']); run(0.5); eye(V(x, z, 8), away, turn, up, fov, look); };
  scenes.falaise = see(0, -1330, 140, 0.3, 12);
  scenes.bord = () => { party(['roues', 'pattes']); run(0.5); const p = J.arena.me.machine.position; eye(V(p.x * 1.5, p.z * 1.5, 10), 160, Math.atan2(-p.x, -p.z), 14, 50, 8); };
})();
