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
})();
